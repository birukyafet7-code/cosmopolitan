import {
  reassignAppointmentDoctor,
  SlotConflictError,
} from '../_lib/assignmentService.js';
import {
  notifyTelegramReassignment,
  serializeAppointment,
} from '../_lib/clinicLogic.js';
import {
  type ApiRequest,
  type ApiResponse,
  getHeader,
  getSupabaseAdmin,
  parseJsonBody,
} from '../_lib/supabaseAdmin.js';

interface AdminActionBody {
  action?: string;
  appointment_id?: string;
  target_doctor_slug?: string;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({detail: 'Method not allowed'});
  }

  const authHeader = getHeader(req, 'authorization');
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!jwt) {
    return res.status(401).json({detail: 'Staff authentication required.'});
  }

  try {
    const supabase = getSupabaseAdmin();
    const {
      data: {user},
      error: authErr,
    } = await supabase.auth.getUser(jwt);

    if (authErr || !user) {
      return res.status(401).json({detail: 'Invalid or expired staff session.'});
    }

    const {data: staffRow} = await supabase
      .from('clinic_staff_users')
      .select('user_id, role')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!staffRow) {
      return res.status(403).json({detail: 'Staff authorization required.'});
    }

    const body = parseJsonBody<AdminActionBody>(req);
    if (body.action !== 'reassign' || !body.appointment_id) {
      return res.status(400).json({detail: 'Unsupported admin action or missing appointment_id.'});
    }

    const {appointment, assignedDoctor} = await reassignAppointmentDoctor(supabase, {
      appointmentId: String(body.appointment_id),
      targetDoctorSlug: body.target_doctor_slug ? String(body.target_doctor_slug) : null,
    });

    const notified = await notifyTelegramReassignment(appointment, assignedDoctor);

    return res.status(200).json({
      appointment: serializeAppointment(appointment, undefined, assignedDoctor),
      assigned_doctor_name: assignedDoctor.full_name_en,
      notified,
    });
  } catch (err) {
    if (err instanceof SlotConflictError) {
      return res.status(409).json({
        detail: err.message,
        code: err.code,
      });
    }
    return res.status(503).json({
      detail: err instanceof Error ? err.message : 'Unable to process admin action.',
    });
  }
}
