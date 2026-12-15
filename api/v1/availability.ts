import {getBookableCatalog, getServiceAvailability} from '../_lib/assignmentService.js';
import {addisNowParts, isValidIsoDate} from '../_lib/clinicLogic.js';
import {
  type ApiRequest,
  type ApiResponse,
  getQueryParam,
  getSupabaseAdmin,
} from '../_lib/supabaseAdmin.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({detail: 'Method not allowed'});
  }

  const mode = getQueryParam(req, 'mode');
  if (mode === 'catalog') {
    try {
      const supabase = getSupabaseAdmin();
      const catalog = await getBookableCatalog(supabase);
      return res.status(200).json(catalog);
    } catch (err) {
      return res.status(503).json({
        detail: err instanceof Error ? err.message : 'Unable to fetch clinic catalog',
      });
    }
  }

  const rawDate = getQueryParam(req, 'date');
  const serviceSlug = getQueryParam(req, 'service_slug') || null;
  const specialtySlug = getQueryParam(req, 'specialty_slug') || null;
  const doctorParam = getQueryParam(req, 'doctor_slug');
  const preferredDoctorSlug = doctorParam && doctorParam !== 'any' ? doctorParam : null;
  const dateIso = rawDate || addisNowParts().dateIso;

  if (!isValidIsoDate(dateIso)) {
    return res.status(400).json({detail: 'Invalid date format. Expected YYYY-MM-DD.'});
  }

  try {
    const supabase = getSupabaseAdmin();
    const availability = await getServiceAvailability(supabase, {
      dateIso,
      serviceSlug,
      specialtySlug,
      preferredDoctorSlug,
    });

    return res.status(200).json({
      date: availability.date,
      ethiopian_date: availability.ethiopian_date,
      is_closed: availability.is_closed,
      closed_reason: availability.closed_reason,
      service_slug: availability.service_slug,
      duration_minutes: availability.duration_minutes,
      min_notice_minutes: availability.min_notice_minutes,
      slots: availability.slots,
    });
  } catch (err) {
    return res.status(503).json({
      detail: err instanceof Error ? err.message : 'Unable to fetch availability',
    });
  }
}
