import {
  addMinutesToTime,
  computeAvailability,
  isValidIsoDate,
  isValidTimeSlot,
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

      const {data: rows} = await supabase
        .from('clinic_appointments')
        .select('*')
        .eq('telegram_chat_id', String(tgUser.user_id))
        .order('appointment_date', {ascending: false})
        .limit(20);

      return res.status(200).json({
        verified: true,
        user: tgUser,
        appointments: (rows || []).map((r) => serializeAppointment(r as Record<string, unknown>)),
      });
    }

    const initData = getHeader(req, 'x-telegram-init-data');
    const tgUser = verifyTelegramInitData(initData);
    if (!tgUser) {
      return res.status(401).json({detail: 'Telegram Mini App authentication required.'});
    }

    if (req.method === 'GET') {
      const {data: rows, error} = await supabase
        .from('clinic_appointments')
        .select('*')
        .eq('telegram_chat_id', String(tgUser.user_id))
        .order('appointment_date', {ascending: false})
        .limit(20);
      if (error) return res.status(400).json({detail: error.message});
      return res.status(200).json({
        appointments: (rows || []).map((r) => serializeAppointment(r as Record<string, unknown>)),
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

    if (req.method === 'PATCH') {
      const body = parseJsonBody<{appointment_date?: string; start_time?: string}>(req);
      const nextDate = String(body.appointment_date || '').trim();
      const nextTime = String(body.start_time || '').trim().slice(0, 5);
      if (!isValidIsoDate(nextDate) || !isValidTimeSlot(nextTime)) {
        return res.status(400).json({detail: 'Invalid date or time slot.'});
      }

      const availability = await computeAvailability(
        supabase,
        nextDate,
        String(appointment.doctor_slug || 'any'),
      );
      const slot = availability.slots.find((s) => s.time === nextTime);
      if (availability.is_closed || !slot || !slot.available) {
        return res.status(409).json({detail: 'Selected slot is unavailable.'});
      }

      const {data: updated, error} = await supabase
        .from('clinic_appointments')
        .update({
          appointment_date: nextDate,
          start_time: nextTime,
          end_time: addMinutesToTime(nextTime, 30),
        })
        .eq('id', appointment.id)
        .select('*')
        .single();
      if (error) return res.status(400).json({detail: error.message});
      return res.status(200).json(serializeAppointment(updated as Record<string, unknown>));
    }

    if (req.method === 'POST' && mode === 'cancel') {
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
      return res.status(200).json(serializeAppointment(updated as Record<string, unknown>));
    }

    return res.status(405).json({detail: 'Method not allowed'});
  } catch (err) {
    return res.status(503).json({
      detail: err instanceof Error ? err.message : 'Mini App service unavailable',
    });
  }
}
