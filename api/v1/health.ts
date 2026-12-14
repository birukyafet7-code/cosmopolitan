import {type ApiRequest, type ApiResponse, getSupabaseAdmin} from '../_lib/supabaseAdmin.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({detail: 'Method not allowed'});
  }

  try {
    const supabase = getSupabaseAdmin();
    const {error} = await supabase.from('clinic_services').select('slug').limit(1);
    if (error) {
      return res.status(503).json({status: 'error', detail: error.message});
    }
    return res.status(200).json({status: 'ok', database: 'supabase'});
  } catch (err) {
    return res.status(503).json({
      status: 'error',
      detail: err instanceof Error ? err.message : 'Database unavailable',
    });
  }
}
