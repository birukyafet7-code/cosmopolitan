import {
  addMinutesToTime,
  computeAvailability,
  generateManageToken,
  generateReferenceCode,
  isValidIsoDate,
  isValidTimeSlot,
  normalizeEthiopianPhone,
  notifyTelegramBooking,
  serializeAppointment,
  verifyTelegramInitData,
} from '../_lib/clinicLogic.js';
import {
  type ApiRequest,
  type ApiResponse,
  getHeader,
  getSupabaseAdmin,
  parseJsonBody,
} from '../_lib/supabaseAdmin.js';

interface CreateAppointmentBody {
  booking_type?: string;
  service_slug?: string;
  specialty_slug?: string;
  doctor_slug?: string;
  appointment_date?: string;
  start_time?: string;
  full_name?: string;
  phone?: string;
  email?: string;
  telegram_username?: string;
  preferred_language?: string;
  notes?: string;
  consent_given?: boolean;
  source?: string;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({detail: 'Method not allowed'});
  }

  const body = parseJsonBody<CreateAppointmentBody>(req);
  const fullName = String(body.full_name || '').trim();
  const appointmentDate = String(body.appointment_date || '').trim();
  const startTime = String(body.start_time || '').trim().slice(0, 5);
  const bookingType = ['consultation', 'lab', 'visa'].includes(String(body.booking_type))
    ? String(body.booking_type)
    : 'consultation';
  const preferredLang = ['en', 'am', 'om'].includes(String(body.preferred_language))
    ? String(body.preferred_language)
    : 'en';
  const source = ['website', 'mini_app', 'telegram_bot'].includes(String(body.source))
    ? String(body.source)
    : 'website';

  if (!body.consent_given) {
    return res.status(400).json({detail: 'Consent is required to book an appointment.'});
  }
  if (fullName.length < 2 || fullName.length > 120) {
    return res.status(400).json({detail: 'Please provide your full name.'});
  }
  if (!isValidIsoDate(appointmentDate)) {
    return res.status(400).json({detail: 'Invalid appointment date.'});
  }
  if (!isValidTimeSlot(startTime)) {
    return res.status(400).json({detail: 'Invalid appointment time slot.'});
  }

  let normalizedPhone = '';
  try {
    normalizedPhone = normalizeEthiopianPhone(String(body.phone || ''));
  } catch (err) {
    return res.status(400).json({
      detail: err instanceof Error ? err.message : 'Invalid Ethiopian phone number.',
    });
  }

  const doctorSlug =
    body.doctor_slug && body.doctor_slug !== 'any' ? String(body.doctor_slug).trim() : null;
  const serviceSlug = body.service_slug ? String(body.service_slug).trim() : null;
  const specialtySlug = body.specialty_slug ? String(body.specialty_slug).trim() : null;

  const initData = getHeader(req, 'x-telegram-init-data');
  const tgUser = initData ? verifyTelegramInitData(initData) : null;

  try {
    const supabase = getSupabaseAdmin();
    const availability = await computeAvailability(
      supabase,
      appointmentDate,
      doctorSlug || 'any',
    );

    if (availability.is_closed) {
      return res.status(409).json({detail: availability.closed_reason || 'Clinic closed on date.'});
    }

    const slot = availability.slots.find((s) => s.time === startTime);
    if (!slot || !slot.available) {
      return res.status(409).json({
        detail: 'That time slot is no longer available. Please pick another time.',
      });
    }

    const endTime = addMinutesToTime(startTime, 30);
    const referenceCode = generateReferenceCode(appointmentDate);
    const {raw: rawToken, hash: tokenHash} = generateManageToken();
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

    const {data, error} = await supabase.rpc('create_clinic_appointment', {
      p_reference_code: referenceCode,
      p_booking_type: bookingType,
      p_service_slug: serviceSlug,
      p_specialty_slug: specialtySlug,
      p_doctor_slug: doctorSlug,
      p_appointment_date: appointmentDate,
      p_start_time: startTime,
      p_end_time: endTime,
      p_patient_name: fullName,
      p_patient_phone: normalizedPhone,
      p_patient_email: String(body.email || '').trim().slice(0, 120),
      p_telegram_username: String(body.telegram_username || tgUser?.username || '')
        .trim()
        .slice(0, 64),
      p_telegram_chat_id: tgUser ? String(tgUser.user_id) : '',
      p_preferred_language: preferredLang,
      p_notes: String(body.notes || '').trim().slice(0, 500),
      p_consent_given: true,
      p_manage_token_hash: tokenHash,
      p_manage_token_expires_at: expiresAt,
      p_source: tgUser ? 'mini_app' : source,
      p_max_concurrent: 4,
    });

    if (error) {
      if (String(error.message).includes('SLOT_UNAVAILABLE')) {
        return res.status(409).json({
          detail: 'That time slot was just filled. Please choose another open window.',
        });
      }
      return res.status(400).json({detail: error.message});
    }

    const row = Array.isArray(data) ? data[0] : data;
    await notifyTelegramBooking(row as Record<string, unknown>);
    return res.status(201).json(serializeAppointment(row as Record<string, unknown>, rawToken));
  } catch (err) {
    return res.status(503).json({
      detail: err instanceof Error ? err.message : 'Booking service temporarily unavailable.',
    });
  }
}
