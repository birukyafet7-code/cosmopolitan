import {
  checkCancellationCutoff,
  pickDoctorForReschedule,
  SlotConflictError,
} from '../_lib/assignmentService.js';
import {
  fetchDoctorDisplayMap,
  hashManageToken,
  isValidIsoDate,
  isValidTimeSlot,
  normalizeEthiopianPhone,
  notifyTelegramCancellation,
  notifyTelegramReschedule,
  resolvePatientChatId,
  serializeAppointment,
} from '../_lib/clinicLogic.js';
import {
  type ApiRequest,
  type ApiResponse,
  getQueryParam,
  getSupabaseAdmin,
  parseJsonBody,
} from '../_lib/supabaseAdmin.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const token = getQueryParam(req, 'token');
  const ref = getQueryParam(req, 'ref').toUpperCase();
  const phoneParam = getQueryParam(req, 'phone');
  const action = getQueryParam(req, 'action');

  try {
    const supabase = getSupabaseAdmin();

    let appointment: Record<string, unknown> | null = null;

    if (token) {
      const tokenHash = hashManageToken(token);
      const {data, error} = await supabase
        .from('clinic_appointments')
        .select('*')
        .eq('manage_token_hash', tokenHash)
        .maybeSingle();
      if (error) return res.status(400).json({detail: error.message});
      appointment = data;
      if (
        appointment &&
        appointment.manage_token_expires_at &&
        Date.parse(String(appointment.manage_token_expires_at)) < Date.now()
      ) {
        return res.status(404).json({detail: 'This manage token has expired.'});
      }
    } else if (ref && phoneParam) {
      let normalizedPhone = '';
      try {
        normalizedPhone = normalizeEthiopianPhone(phoneParam);
      } catch (err) {
        return res.status(400).json({
          detail: err instanceof Error ? err.message : 'Invalid Ethiopian phone number.',
        });
      }
      const {data, error} = await supabase
        .from('clinic_appointments')
        .select('*')
        .eq('reference_code', ref)
        .eq('patient_phone', normalizedPhone)
        .maybeSingle();
      if (error) return res.status(400).json({detail: error.message});
      appointment = data;
    } else {
      return res
        .status(400)
        .json({detail: 'Provide your manage token or both reference code and phone number.'});
    }

    if (!appointment) {
      return res.status(404).json({detail: 'Appointment not found. Check your code and phone.'});
    }

    const doctorSlug = appointment.doctor_slug ? String(appointment.doctor_slug) : null;
    const doctorMap = await fetchDoctorDisplayMap(supabase, [doctorSlug]);
    const currentDoctorInfo = doctorSlug ? doctorMap.get(doctorSlug) || null : null;

    if (req.method === 'GET') {
      return res.status(200).json(serializeAppointment(appointment, undefined, currentDoctorInfo));
    }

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
        return res.status(400).json({detail: 'Invalid appointment date or time slot.'});
      }

      const {
        doctorSlug: nextDoctorSlug,
        endTime,
        assignedDoctor,
      } = await pickDoctorForReschedule(supabase, {
        appointmentId: String(appointment.id),
        serviceSlug: appointment.service_slug ? String(appointment.service_slug) : null,
        specialtySlug: appointment.specialty_slug ? String(appointment.specialty_slug) : null,
        currentDoctorSlug: doctorSlug,
        nextDate,
        nextTime,
      });

      const resolvedChatId = await resolvePatientChatId(appointment, supabase);

      const {data: updated, error: updateErr} = await supabase
        .from('clinic_appointments')
        .update({
          doctor_slug: nextDoctorSlug,
          appointment_date: nextDate,
          start_time: nextTime,
          end_time: endTime,
          reminder_24h_sent: false,
          reminder_2h_sent: false,
          ...(resolvedChatId && !appointment.telegram_chat_id
            ? {telegram_chat_id: resolvedChatId}
            : {}),
        })
        .eq('id', appointment.id)
        .select('*')
        .single();

      if (updateErr) {
        if (updateErr.code === '23P01' || String(updateErr.message).includes('excl_clinic_appointments')) {
          return res.status(409).json({
            detail: 'Selected slot was just taken. Please pick another time.',
            code: 'SLOT_UNAVAILABLE',
          });
        }
        return res.status(400).json({detail: updateErr.message});
      }

      await notifyTelegramReschedule(updated as Record<string, unknown>, assignedDoctor, 'patient');

      return res
        .status(200)
        .json(serializeAppointment(updated as Record<string, unknown>, undefined, assignedDoctor));
    }

    if (req.method === 'POST' && action === 'cancel') {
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
      const reason = String(body.reason || '').trim().slice(0, 240);
      const existingNotes = String(appointment.notes || '').trim();
      const nextNotes = reason
        ? [existingNotes, `Cancel reason: ${reason}`].filter(Boolean).join(' | ')
        : existingNotes;
      const resolvedChatId = await resolvePatientChatId(appointment, supabase);

      const {data: updated, error: cancelErr} = await supabase
        .from('clinic_appointments')
        .update({
          status: 'cancelled',
          notes: nextNotes,
          ...(resolvedChatId && !appointment.telegram_chat_id
            ? {telegram_chat_id: resolvedChatId}
            : {}),
        })
        .eq('id', appointment.id)
        .select('*')
        .single();

      if (cancelErr) return res.status(400).json({detail: cancelErr.message});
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
      detail: err instanceof Error ? err.message : 'Unable to process request',
    });
  }
}
