import {
  addMinutesToTime,
  computeAvailability,
  hashManageToken,
  isValidIsoDate,
  isValidTimeSlot,
  normalizeEthiopianPhone,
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

    if (req.method === 'GET') {
      return res.status(200).json(serializeAppointment(appointment));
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

      const availability = await computeAvailability(
        supabase,
        nextDate,
        String(appointment.doctor_slug || 'any'),
      );
      if (availability.is_closed) {
        return res.status(409).json({detail: availability.closed_reason || 'Clinic closed.'});
      }
      const slot = availability.slots.find((s) => s.time === nextTime);
      if (!slot || !slot.available) {
        return res.status(409).json({detail: 'Selected slot is no longer available.'});
      }

      const {data: updated, error: updateErr} = await supabase
        .from('clinic_appointments')
        .update({
          appointment_date: nextDate,
          start_time: nextTime,
          end_time: addMinutesToTime(nextTime, 30),
          reminder_24h_sent: false,
          reminder_2h_sent: false,
        })
        .eq('id', appointment.id)
        .select('*')
        .single();

      if (updateErr) return res.status(400).json({detail: updateErr.message});
      return res.status(200).json(serializeAppointment(updated as Record<string, unknown>));
    }

    if (req.method === 'POST' && action === 'cancel') {
      if (appointment.status === 'cancelled') {
        return res.status(200).json(serializeAppointment(appointment));
      }
      const body = parseJsonBody<{reason?: string}>(req);
      const reason = String(body.reason || '').trim().slice(0, 240);
      const existingNotes = String(appointment.notes || '').trim();
      const nextNotes = reason
        ? [existingNotes, `Cancel reason: ${reason}`].filter(Boolean).join(' | ')
        : existingNotes;

      const {data: updated, error: cancelErr} = await supabase
        .from('clinic_appointments')
        .update({
          status: 'cancelled',
          notes: nextNotes,
        })
        .eq('id', appointment.id)
        .select('*')
        .single();

      if (cancelErr) return res.status(400).json({detail: cancelErr.message});
      return res.status(200).json(serializeAppointment(updated as Record<string, unknown>));
    }

    return res.status(405).json({detail: 'Method not allowed'});
  } catch (err) {
    return res.status(503).json({
      detail: err instanceof Error ? err.message : 'Unable to process request',
    });
  }
}
