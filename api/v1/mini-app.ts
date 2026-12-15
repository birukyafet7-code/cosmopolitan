import {
  checkCancellationCutoff,
  pickDoctorForReschedule,
  SlotConflictError,
} from '../_lib/assignmentService.js';
import {
  fetchDoctorDisplayMap,
  isValidIsoDate,
  isValidTimeSlot,
  linkTelegramChatToUsername,
  notifyTelegramCancellation,
  notifyTelegramReschedule,
  serializeAppointment,
  verifyTelegramInitData,
} from '../_lib/clinicLogic.js';
import {
  type ApiRequest,
  type ApiResponse,
  getHeader,
  getQueryParam,
  getSupabaseAdmin,
  parseJsonBody,
} from '../_lib/supabaseAdmin.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const mode = getQueryParam(req, 'mode');
  const referenceCode = getQueryParam(req, 'ref').toUpperCase();

  try {
    const supabase = getSupabaseAdmin();

    if (mode === 'auth' && req.method === 'POST') {
      const body = parseJsonBody<{init_data?: string}>(req);
      const initData = String(body.init_data || getHeader(req, 'x-telegram-init-data') || '');
      const tgUser = verifyTelegramInitData(initData);
      if (!tgUser) {
        return res.status(401).json({detail: 'Invalid Telegram Mini App authentication data.'});
      }

      if (tgUser.username) {
        await linkTelegramChatToUsername(supabase, tgUser.username, String(tgUser.user_id));
      }

      const {data: rows} = await supabase
        .from('clinic_appointments')
        .select('*')
        .eq('telegram_chat_id', String(tgUser.user_id))
        .order('appointment_date', {ascending: false})
        .limit(20);

      const apptList = (rows || []) as Array<Record<string, unknown>>;
      const doctorMap = await fetchDoctorDisplayMap(
        supabase,
        apptList.map((r) => (r.doctor_slug ? String(r.doctor_slug) : null)),
      );

      return res.status(200).json({
        verified: true,
        user: tgUser,
        appointments: apptList.map((r) =>
          serializeAppointment(
            r,
            undefined,
            r.doctor_slug ? doctorMap.get(String(r.doctor_slug)) || null : null,
          ),
        ),
      });
    }

    const initData = getHeader(req, 'x-telegram-init-data');
    const tgUser = verifyTelegramInitData(initData);
    if (!tgUser) {
      return res.status(401).json({detail: 'Telegram Mini App authentication required.'});
    }

    if (tgUser.username) {
      await linkTelegramChatToUsername(supabase, tgUser.username, String(tgUser.user_id));
    }

    if (req.method === 'GET') {
      const {data: rows, error} = await supabase
        .from('clinic_appointments')
        .select('*')
        .eq('telegram_chat_id', String(tgUser.user_id))
        .order('appointment_date', {ascending: false})
        .limit(20);
      if (error) return res.status(400).json({detail: error.message});
      const apptList = (rows || []) as Array<Record<string, unknown>>;
      const doctorMap = await fetchDoctorDisplayMap(
        supabase,
        apptList.map((r) => (r.doctor_slug ? String(r.doctor_slug) : null)),
      );
      return res.status(200).json({
        appointments: apptList.map((r) =>
          serializeAppointment(
            r,
            undefined,
            r.doctor_slug ? doctorMap.get(String(r.doctor_slug)) || null : null,
          ),
        ),
      });
    }

    if (!referenceCode) {
      return res.status(400).json({detail: 'Missing appointment reference code.'});
    }

    const {data: appointment} = await supabase
      .from('clinic_appointments')
      .select('*')
      .eq('reference_code', referenceCode)
      .eq('telegram_chat_id', String(tgUser.user_id))
      .maybeSingle();

    if (!appointment) {
      return res.status(404).json({detail: 'Appointment not found for this Telegram account.'});
    }

    const currentDoctorSlug = appointment.doctor_slug ? String(appointment.doctor_slug) : null;
    const doctorMap = await fetchDoctorDisplayMap(supabase, [currentDoctorSlug]);
    const currentDoctorInfo = currentDoctorSlug ? doctorMap.get(currentDoctorSlug) || null : null;

    if (req.method === 'PATCH') {
      if (appointment.status === 'cancelled' || appointment.status === 'completed') {
        return res
          .status(400)
          .json({detail: `Cannot reschedule an appointment that is ${appointment.status}.`});
      }

      const body = parseJsonBody<{appointment_date?: string; start_time?: string}>(req);
      const nextDate = String(body.appointment_date || '').trim();
      const nextTime = String(body.start_time || '').trim().slice(0, 5);
      if (!isValidIsoDate(nextDate) || !isValidTimeSlot(nextTime)) {
        return res.status(400).json({detail: 'Invalid date or time slot.'});
      }

      const {
        doctorSlug: nextDoctorSlug,
        endTime,
        assignedDoctor,
      } = await pickDoctorForReschedule(supabase, {
        appointmentId: String(appointment.id),
        serviceSlug: appointment.service_slug ? String(appointment.service_slug) : null,
        specialtySlug: appointment.specialty_slug ? String(appointment.specialty_slug) : null,
        currentDoctorSlug,
        nextDate,
        nextTime,
      });

      const {data: updated, error} = await supabase
        .from('clinic_appointments')
        .update({
          doctor_slug: nextDoctorSlug,
          appointment_date: nextDate,
          start_time: nextTime,
          end_time: endTime,
          reminder_24h_sent: false,
          reminder_2h_sent: false,
        })
        .eq('id', appointment.id)
        .select('*')
        .single();

      if (error) {
        if (error.code === '23P01' || String(error.message).includes('excl_clinic_appointments')) {
          return res.status(409).json({
            detail: 'Selected slot was just taken. Please pick another time.',
            code: 'SLOT_UNAVAILABLE',
          });
        }
        return res.status(400).json({detail: error.message});
      }

      await notifyTelegramReschedule(updated as Record<string, unknown>, assignedDoctor, 'patient');

      return res
        .status(200)
        .json(serializeAppointment(updated as Record<string, unknown>, undefined, assignedDoctor));
    }

    if (req.method === 'POST' && mode === 'cancel') {
      if (appointment.status === 'cancelled') {
        return res.status(200).json(serializeAppointment(appointment, undefined, currentDoctorInfo));
      }
      if (appointment.status === 'completed') {
        return res.status(400).json({detail: 'Completed appointments cannot be cancelled.'});
      }

      const cutoff = await checkCancellationCutoff(supabase, {
        appointment_date: String(appointment.appointment_date),
        start_time: String(appointment.start_time),
      });
      if (!cutoff.allowed) {
        return res.status(409).json({
          detail: cutoff.message,
          code: 'CANCEL_CUTOFF_PASSED',
          cutoff_minutes: cutoff.cutoffMinutes,
        });
      }

      const body = parseJsonBody<{reason?: string}>(req);
      const reason = String(body.reason || '').trim().slice(0, 200);
      const {data: updated, error} = await supabase
        .from('clinic_appointments')
        .update({
          status: 'cancelled',
          notes: reason ? `Telegram cancel: ${reason}` : appointment.notes,
        })
        .eq('id', appointment.id)
        .select('*')
        .single();
      if (error) return res.status(400).json({detail: error.message});

      await notifyTelegramCancellation(updated as Record<string, unknown>, reason, {
        actor: 'patient',
        notifyStaff: true,
      });

      return res
        .status(200)
        .json(serializeAppointment(updated as Record<string, unknown>, undefined, currentDoctorInfo));
    }

    return res.status(405).json({detail: 'Method not allowed'});
  } catch (err) {
    if (err instanceof SlotConflictError) {
      return res.status(409).json({
        detail: err.message,
        code: err.code,
      });
    }
    return res.status(503).json({
      detail: err instanceof Error ? err.message : 'Mini App service unavailable',
    });
  }
}
