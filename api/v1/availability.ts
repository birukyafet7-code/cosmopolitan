import {
  addisNowParts,
  computeAvailability,
  isValidIsoDate,
} from '../_lib/clinicLogic.js';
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

  const rawDate = getQueryParam(req, 'date');
  const doctorSlug = getQueryParam(req, 'doctor_slug') || 'any';
  const dateIso = rawDate || addisNowParts().dateIso;

  if (!isValidIsoDate(dateIso)) {
    return res.status(400).json({detail: 'Invalid date format. Expected YYYY-MM-DD.'});
  }

  try {
    const supabase = getSupabaseAdmin();
    const availability = await computeAvailability(supabase, dateIso, doctorSlug);
    return res.status(200).json(availability);
  } catch (err) {
    return res.status(503).json({
      detail: err instanceof Error ? err.message : 'Unable to fetch availability',
    });
  }
}
