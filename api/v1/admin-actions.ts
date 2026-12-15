import {
  AdminAuthError,
  type AdminActionPayload,
  AdminBlockConflictError,
  handleAdminAction,
} from '../_lib/adminService.js';
import {SlotConflictError} from '../_lib/assignmentService.js';
import {
  type ApiRequest,
  type ApiResponse,
  getHeader,
  getSupabaseAdmin,
  parseJsonBody,
} from '../_lib/supabaseAdmin.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({detail: 'Method not allowed'});
  }

  const authHeader = getHeader(req, 'authorization');

  try {
    const supabase = getSupabaseAdmin();
    const body = parseJsonBody<AdminActionPayload>(req);
    const result = await handleAdminAction(supabase, authHeader, body);
    return res.status(200).json(result);
  } catch (err) {
    if (err instanceof AdminAuthError) {
      return res.status(err.status).json({detail: err.message});
    }
    if (err instanceof AdminBlockConflictError) {
      return res.status(409).json({
        detail: err.message,
        code: err.code,
        target_type: err.targetType,
        affected_count: err.affectedCount,
        affected_appointments: err.affectedAppointments,
      });
    }
    if (err instanceof SlotConflictError) {
      return res.status(409).json({
        detail: err.message,
        code: err.code,
      });
    }
    if (err instanceof Error && err.message.includes('SUPABASE_')) {
      return res.status(503).json({detail: err.message});
    }
    return res.status(400).json({
      detail: err instanceof Error ? err.message : 'Unable to process admin action.',
    });
  }
}
