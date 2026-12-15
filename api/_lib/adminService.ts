import type {SupabaseClient} from '@supabase/supabase-js';
import {
  eatTimestampMs,
  reassignAppointmentDoctor,
  SlotConflictError,
} from './assignmentService.js';
import {
  fetchDoctorDisplayMap,
  notifyTelegramCancellation,
  notifyTelegramReassignment,
  notifyTelegramStatusChange,
  resolvePatientChatId,
  serializeAppointment,
} from './clinicLogic.js';

export class AdminAuthError extends Error {
  readonly status: 401 | 403;
  constructor(status: 401 | 403, message: string) {
    super(message);
    this.name = 'AdminAuthError';
    this.status = status;
  }
}

export interface AffectedAppointmentSummary {
  id: string;
  reference_code: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  status: string;
  patient_name: string;
  patient_phone: string;
  service_slug: string | null;
  specialty_slug: string | null;
  doctor_slug: string | null;
}

export class AdminBlockConflictError extends Error {
  readonly status = 409;
  readonly code = 'AFFECTED_APPOINTMENTS';
  readonly affectedCount: number;
  readonly affectedAppointments: AffectedAppointmentSummary[];
  readonly targetType: 'service' | 'doctor' | 'assignment';
  constructor(params: {
    message: string;
    targetType: 'service' | 'doctor' | 'assignment';
    affectedAppointments: AffectedAppointmentSummary[];
  }) {
    super(params.message);
    this.name = 'AdminBlockConflictError';
    this.targetType = params.targetType;
    this.affectedAppointments = params.affectedAppointments;
    this.affectedCount = params.affectedAppointments.length;
  }
}

export interface StaffCaller {
  user_id: string;
  role: string;
  email?: string;
}

const ACTIVE_STATUSES = ['pending', 'confirmed', 'checked_in'];

function slugifyBase(raw: string, fallback: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || fallback;
}

async function generateUniqueSlug(
  supabase: SupabaseClient,
  table: 'clinic_services' | 'clinic_doctors',
  rawName: string,
  prefix = '',
): Promise<string> {
  const base = `${prefix}${slugifyBase(rawName, table === 'clinic_doctors' ? 'physician' : 'service')}`;
  const {data: existingRows} = await supabase.from(table).select('slug');
  const existing = new Set(
    ((existingRows || []) as Array<{slug: string}>).map((r) => String(r.slug)),
  );
  if (!existing.has(base)) return base;
  let counter = 2;
  while (existing.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

export async function verifyStaffCaller(
  supabase: SupabaseClient,
  authHeader: string,
): Promise<StaffCaller> {
  const cleanHeader = String(authHeader || '').trim();
  const jwt = cleanHeader.startsWith('Bearer ') ? cleanHeader.slice(7).trim() : '';
  if (!jwt) {
    throw new AdminAuthError(401, 'Staff authentication required.');
  }

  const {
    data: {user},
    error: authErr,
  } = await supabase.auth.getUser(jwt);

  if (authErr || !user) {
    throw new AdminAuthError(401, 'Invalid or expired staff session.');
  }

  const {data: staffRow} = await supabase
    .from('clinic_staff_users')
    .select('user_id, role, email')
    .eq('user_id', user.id)
    .maybeSingle();

  if (!staffRow) {
    throw new AdminAuthError(403, 'Staff authorization required.');
  }

  return staffRow as StaffCaller;
}

async function findUpcomingAffectedAppointments(
  supabase: SupabaseClient,
  filter: {doctorSlug?: string; serviceSlug?: string},
  nowUtcMs = Date.now(),
): Promise<AffectedAppointmentSummary[]> {
  const {todayIso} = eatTimestampMs(nowUtcMs);
  let query = supabase
    .from('clinic_appointments')
    .select(
      'id, reference_code, appointment_date, start_time, end_time, status, patient_name, patient_phone, service_slug, specialty_slug, doctor_slug',
    )
    .in('status', ACTIVE_STATUSES);

  if (filter.doctorSlug) {
    query = query.eq('doctor_slug', filter.doctorSlug);
  }
  if (filter.serviceSlug) {
    query = query.eq('service_slug', filter.serviceSlug);
  }

  const {data, error} = await query;
  if (error) throw new Error(error.message);

  return ((data || []) as AffectedAppointmentSummary[])
    .filter((a) => String(a.appointment_date) >= todayIso)
    .sort((a, b) =>
      `${a.appointment_date}T${a.start_time}`.localeCompare(`${b.appointment_date}T${b.start_time}`),
    );
}

export interface AdminActionPayload {
  action?: string;
  appointment_id?: string;
  target_doctor_slug?: string;
  reason?: string;
  status?: string;
  // Service payload
  slug?: string;
  mode?: 'create' | 'update';
  category?: string;
  title_en?: string;
  title_am?: string;
  title_om?: string;
  summary_en?: string;
  summary_am?: string;
  summary_om?: string;
  duration_minutes?: number;
  price?: number | string | null;
  confirm_note?: string;
  doctor_slugs?: string[];
  // Doctor payload
  full_name_en?: string;
  full_name_am?: string;
  full_name_om?: string;
  role_en?: string;
  role_am?: string;
  role_om?: string;
  specialty_slug?: string | null;
  languages_en?: string;
  service_slugs?: string[];
  // Toggle / assignment payload
  is_active?: boolean;
  doctor_slug?: string;
  service_slug?: string;
  assigned?: boolean;
}

export async function handleAdminAction(
  supabase: SupabaseClient,
  authHeader: string,
  body: AdminActionPayload,
  nowUtcMs = Date.now(),
): Promise<Record<string, unknown>> {
  await verifyStaffCaller(supabase, authHeader);

  const action = String(body.action || '').trim();

  if (action === 'reassign') {
    if (!body.appointment_id) {
      throw new Error('Missing appointment_id for reassignment.');
    }
    const {appointment, assignedDoctor} = await reassignAppointmentDoctor(supabase, {
      appointmentId: String(body.appointment_id),
      targetDoctorSlug: body.target_doctor_slug ? String(body.target_doctor_slug) : null,
      nowUtcMs,
    });
    const resolvedChatId = await resolvePatientChatId(appointment, supabase);
    const enrichedRow =
      resolvedChatId && !appointment.telegram_chat_id
        ? {...appointment, telegram_chat_id: resolvedChatId}
        : appointment;
    const notified = await notifyTelegramReassignment(enrichedRow, assignedDoctor);
    return {
      appointment: serializeAppointment(enrichedRow, undefined, assignedDoctor),
      assigned_doctor_name: assignedDoctor.full_name_en,
      notified,
    };
  }

  if (action === 'cancel_and_notify') {
    if (!body.appointment_id) {
      throw new Error('Missing appointment_id for cancellation.');
    }
    const {data: current, error: fetchErr} = await supabase
      .from('clinic_appointments')
      .select('*')
      .eq('id', String(body.appointment_id))
      .maybeSingle();
    if (fetchErr) throw new Error(fetchErr.message);
    if (!current) throw new Error('Appointment not found.');

    const reason = String(body.reason || '').trim().slice(0, 240);
    const existingNotes = String(current.notes || '').trim();
    const nextNotes = reason
      ? [existingNotes, `Staff cancel: ${reason}`].filter(Boolean).join(' | ')
      : existingNotes;
    const resolvedChatId = await resolvePatientChatId(current as Record<string, unknown>, supabase);

    const {data: updated, error: updErr} = await supabase
      .from('clinic_appointments')
      .update({
        status: 'cancelled',
        notes: nextNotes,
        ...(resolvedChatId && !current.telegram_chat_id ? {telegram_chat_id: resolvedChatId} : {}),
      })
      .eq('id', String(body.appointment_id))
      .select('*')
      .single();

    if (updErr) throw new Error(updErr.message);
    const notified = await notifyTelegramCancellation(updated as Record<string, unknown>, reason, {
      actor: 'staff',
      notifyStaff: true,
    });
    return {
      appointment: serializeAppointment(updated as Record<string, unknown>),
      notified,
    };
  }

  if (action === 'update_appointment_status') {
    if (!body.appointment_id || !body.status) {
      throw new Error('Missing appointment_id or status.');
    }
    const allowed = ['pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'];
    if (!allowed.includes(body.status)) {
      throw new Error('Invalid appointment status.');
    }
    const {data: updated, error: updErr} = await supabase
      .from('clinic_appointments')
      .update({status: body.status})
      .eq('id', String(body.appointment_id))
      .select('*')
      .single();
    if (updErr) throw new Error(updErr.message);

    const updatedRow = updated as Record<string, unknown>;
    const resolvedChatId = await resolvePatientChatId(updatedRow, supabase);
    if (resolvedChatId && !updatedRow.telegram_chat_id) {
      updatedRow.telegram_chat_id = resolvedChatId;
      await supabase
        .from('clinic_appointments')
        .update({telegram_chat_id: resolvedChatId})
        .eq('id', String(body.appointment_id));
    }

    const doctorSlug = updatedRow.doctor_slug ? String(updatedRow.doctor_slug) : null;
    const doctorMap = await fetchDoctorDisplayMap(supabase, [doctorSlug]);
    const doctorInfo = doctorSlug ? doctorMap.get(doctorSlug) || null : null;
    const notified = await notifyTelegramStatusChange(updatedRow, body.status, doctorInfo);

    return {appointment: updatedRow, notified};
  }

  if (action === 'upsert_service') {
    const titleEn = String(body.title_en || '').trim();
    if (titleEn.length < 2) {
      throw new Error('Service name in English is required.');
    }
    const titleAm = String(body.title_am || '').trim() || titleEn;
    const titleOm = String(body.title_om || '').trim() || titleEn;
    const summaryEn = String(body.summary_en || '').trim() || titleEn;
    const summaryAm = String(body.summary_am || '').trim() || summaryEn;
    const summaryOm = String(body.summary_om || '').trim() || summaryEn;
    const category = ['consultation', 'lab', 'visa', 'imaging'].includes(String(body.category))
      ? String(body.category)
      : 'consultation';
    const durationMinutes = Math.max(5, Math.min(240, Number(body.duration_minutes) || 30));

    let parsedPrice: number | null = null;
    if (body.price !== undefined && body.price !== null && String(body.price).trim() !== '') {
      const n = Number(body.price);
      if (!Number.isFinite(n) || n < 0) {
        throw new Error('Service price must be a non-negative number.');
      }
      parsedPrice = Math.round(n * 100) / 100;
    }

    const isUpdate = body.mode === 'update' && Boolean(body.slug);
    if (isUpdate) {
      const slug = String(body.slug).trim();
      const {data: updated, error: updErr} = await supabase
        .from('clinic_services')
        .update({
          category,
          title_en: titleEn,
          title_am: titleAm,
          title_om: titleOm,
          summary_en: summaryEn,
          summary_am: summaryAm,
          summary_om: summaryOm,
          duration_minutes: durationMinutes,
          price: parsedPrice,
          confirm_note: String(body.confirm_note || '').trim(),
        })
        .eq('slug', slug)
        .select('*')
        .single();
      if (updErr) throw new Error(updErr.message);
      return {service: updated};
    }

    const slug = await generateUniqueSlug(supabase, 'clinic_services', titleEn);
    const {data: existingRows} = await supabase.from('clinic_services').select('display_order');
    const nextOrder =
      ((existingRows || []) as Array<{display_order?: number}>).reduce(
        (m, r) => Math.max(m, Number(r.display_order) || 0),
        0,
      ) + 1;

    const {data: inserted, error: insErr} = await supabase
      .from('clinic_services')
      .insert({
        slug,
        category,
        title_en: titleEn,
        title_am: titleAm,
        title_om: titleOm,
        summary_en: summaryEn,
        summary_am: summaryAm,
        summary_om: summaryOm,
        duration_minutes: durationMinutes,
        price: parsedPrice,
        confirm_note: String(body.confirm_note || '').trim(),
        display_order: nextOrder,
        is_active: true,
      })
      .select('*')
      .single();
    if (insErr) throw new Error(insErr.message);

    const assignedDoctorSlugs = Array.isArray(body.doctor_slugs)
      ? Array.from(new Set(body.doctor_slugs.map((s) => String(s).trim()).filter(Boolean)))
      : [];
    if (assignedDoctorSlugs.length > 0) {
      const {error: dsErr} = await supabase.from('clinic_doctor_services').insert(
        assignedDoctorSlugs.map((doctor_slug) => ({doctor_slug, service_slug: slug})),
      );
      if (dsErr) throw new Error(dsErr.message);
    }

    return {service: inserted, assigned_doctor_slugs: assignedDoctorSlugs};
  }

  if (action === 'toggle_service') {
    const slug = String(body.slug || '').trim();
    const nextActive = Boolean(body.is_active);
    if (!slug) throw new Error('Service slug is required.');

    if (!nextActive) {
      const affected = await findUpcomingAffectedAppointments(
        supabase,
        {serviceSlug: slug},
        nowUtcMs,
      );
      if (affected.length > 0) {
        throw new AdminBlockConflictError({
          targetType: 'service',
          affectedAppointments: affected,
          message: `Cannot block service "${slug}": ${affected.length} upcoming appointment(s) are scheduled for it. Reassign or cancel & notify patients first.`,
        });
      }
    }

    const {data: updated, error: updErr} = await supabase
      .from('clinic_services')
      .update({is_active: nextActive})
      .eq('slug', slug)
      .select('*')
      .single();
    if (updErr) throw new Error(updErr.message);
    return {service: updated};
  }

  if (action === 'upsert_doctor') {
    const nameEn = String(body.full_name_en || '').trim();
    if (nameEn.length < 2) {
      throw new Error('Doctor name in English is required.');
    }
    const nameAm = String(body.full_name_am || '').trim() || nameEn;
    const nameOm = String(body.full_name_om || '').trim() || nameEn;
    const roleEn = String(body.role_en || '').trim() || 'Internal Medicine Specialist';
    const roleAm = String(body.role_am || '').trim() || roleEn;
    const roleOm = String(body.role_om || '').trim() || roleEn;
    const specialtySlug = body.specialty_slug ? String(body.specialty_slug).trim() : null;
    const languagesEn = String(body.languages_en || '').trim() || 'Amharic · English';

    const isUpdate = body.mode === 'update' && Boolean(body.slug);
    if (isUpdate) {
      const slug = String(body.slug).trim();
      const {data: updated, error: updErr} = await supabase
        .from('clinic_doctors')
        .update({
          full_name_en: nameEn,
          full_name_am: nameAm,
          full_name_om: nameOm,
          role_en: roleEn,
          role_am: roleAm,
          role_om: roleOm,
          specialty_slug: specialtySlug,
          languages_en: languagesEn,
          is_placeholder: nameEn.includes('[CONFIRM]'),
        })
        .eq('slug', slug)
        .select('*')
        .single();
      if (updErr) throw new Error(updErr.message);
      return {doctor: updated};
    }

    const slug = await generateUniqueSlug(supabase, 'clinic_doctors', nameEn, 'doc-');
    const {data: existingRows} = await supabase.from('clinic_doctors').select('display_order');
    const nextOrder =
      ((existingRows || []) as Array<{display_order?: number}>).reduce(
        (m, r) => Math.max(m, Number(r.display_order) || 0),
        0,
      ) + 1;

    const {data: inserted, error: insErr} = await supabase
      .from('clinic_doctors')
      .insert({
        slug,
        full_name_en: nameEn,
        full_name_am: nameAm,
        full_name_om: nameOm,
        role_en: roleEn,
        role_am: roleAm,
        role_om: roleOm,
        specialty_slug: specialtySlug,
        languages_en: languagesEn,
        is_placeholder: false,
        display_order: nextOrder,
        is_active: true,
      })
      .select('*')
      .single();
    if (insErr) throw new Error(insErr.message);

    const assignedServiceSlugs = Array.isArray(body.service_slugs)
      ? Array.from(new Set(body.service_slugs.map((s) => String(s).trim()).filter(Boolean)))
      : [];
    if (assignedServiceSlugs.length > 0) {
      const {error: dsErr} = await supabase.from('clinic_doctor_services').insert(
        assignedServiceSlugs.map((service_slug) => ({doctor_slug: slug, service_slug})),
      );
      if (dsErr) throw new Error(dsErr.message);
    }

    return {doctor: inserted, assigned_service_slugs: assignedServiceSlugs};
  }

  if (action === 'toggle_doctor') {
    const slug = String(body.slug || '').trim();
    const nextActive = Boolean(body.is_active);
    if (!slug) throw new Error('Doctor slug is required.');

    if (!nextActive) {
      const affected = await findUpcomingAffectedAppointments(
        supabase,
        {doctorSlug: slug},
        nowUtcMs,
      );
      if (affected.length > 0) {
        throw new AdminBlockConflictError({
          targetType: 'doctor',
          affectedAppointments: affected,
          message: `Cannot block doctor "${slug}": ${affected.length} upcoming appointment(s) are assigned to them. Reassign or cancel & notify patients first.`,
        });
      }
    }

    const {data: updated, error: updErr} = await supabase
      .from('clinic_doctors')
      .update({is_active: nextActive})
      .eq('slug', slug)
      .select('*')
      .single();
    if (updErr) throw new Error(updErr.message);
    return {doctor: updated};
  }

  if (action === 'set_doctor_service') {
    const doctorSlug = String(body.doctor_slug || '').trim();
    const serviceSlug = String(body.service_slug || '').trim();
    const assigned = Boolean(body.assigned);
    if (!doctorSlug || !serviceSlug) {
      throw new Error('doctor_slug and service_slug are required.');
    }

    if (!assigned) {
      const affected = await findUpcomingAffectedAppointments(
        supabase,
        {doctorSlug, serviceSlug},
        nowUtcMs,
      );
      if (affected.length > 0) {
        throw new AdminBlockConflictError({
          targetType: 'assignment',
          affectedAppointments: affected,
          message: `Cannot remove "${serviceSlug}" from doctor "${doctorSlug}": ${affected.length} upcoming appointment(s) rely on this assignment. Reassign or cancel & notify patients first.`,
        });
      }

      const {error: delErr} = await supabase
        .from('clinic_doctor_services')
        .delete()
        .eq('doctor_slug', doctorSlug)
        .eq('service_slug', serviceSlug);
      if (delErr) throw new Error(delErr.message);
      return {doctor_slug: doctorSlug, service_slug: serviceSlug, assigned: false};
    }

    const {error: upErr} = await supabase
      .from('clinic_doctor_services')
      .upsert(
        {doctor_slug: doctorSlug, service_slug: serviceSlug},
        {onConflict: 'doctor_slug,service_slug'},
      );
    if (upErr) throw new Error(upErr.message);
    return {doctor_slug: doctorSlug, service_slug: serviceSlug, assigned: true};
  }

  throw new Error('Unsupported admin action.');
}

export {SlotConflictError};
