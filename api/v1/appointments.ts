import {
  assignDoctorAndCreateAppointment,
  SlotConflictError,
} from '../_lib/assignmentService.js';
import {
  findKnownTelegramChatId,
  generateManageToken,
  generateReferenceCode,
  isValidIsoDate,
  isValidTimeSlot,
  normalizeEthiopianPhone,
  normalizeTelegramUsername,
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

function defaultServiceSlugForType(bookingType: string): string {
  if (bookingType === 'visa') return 'visa-medical';
  if (bookingType === 'lab') return 'diagnostic-lab';
  return 'internal-medicine';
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

  const preferredDoctorSlug =
    body.doctor_slug && body.doctor_slug !== 'any' ? String(body.doctor_slug).trim() : null;
  const serviceSlug = body.service_slug
    ? String(body.service_slug).trim()
    : defaultServiceSlugForType(bookingType);
  const specialtySlug = body.specialty_slug ? String(body.specialty_slug).trim() : null;

  const initData = getHeader(req, 'x-telegram-init-data');
  const tgUser = initData ? verifyTelegramInitData(initData) : null;
  const normalizedUsername = normalizeTelegramUsername(
    String(body.telegram_username || tgUser?.username || ''),
  );

  try {
    const supabase = getSupabaseAdmin();
    const resolvedChatId = tgUser
      ? String(tgUser.user_id)
      : await findKnownTelegramChatId(supabase, normalizedUsername);
    const referenceCode = generateReferenceCode(appointmentDate);
    const {raw: rawToken, hash: tokenHash} = generateManageToken();
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

    const {appointment, assignedDoctor} = await assignDoctorAndCreateAppointment(supabase, {
      referenceCode,
      bookingType,
      serviceSlug,
      specialtySlug,
      preferredDoctorSlug,
      appointmentDate,
      startTime,
      patientName: fullName,
      patientPhone: normalizedPhone,
      patientEmail: String(body.email || '').trim().slice(0, 120),
      telegramUsername: normalizedUsername,
      telegramChatId: resolvedChatId,
      preferredLanguage: preferredLang,
      notes: String(body.notes || '').trim().slice(0, 500),
      consentGiven: true,
      manageTokenHash: tokenHash,
      manageTokenExpiresAt: expiresAt,
      source: tgUser ? 'mini_app' : source,
    });

    await notifyTelegramBooking(appointment, assignedDoctor);
    return res.status(201).json(serializeAppointment(appointment, rawToken, assignedDoctor));
  } catch (err) {
    if (err instanceof SlotConflictError) {
      return res.status(409).json({
        detail: err.message,
        code: err.code,
      });
    }
    return res.status(503).json({
      detail: err instanceof Error ? err.message : 'Booking service temporarily unavailable.',
    });
  }
}
