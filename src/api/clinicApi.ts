import type {LangCode} from '../config/clinic';
import type {EthiopianDateInfo} from '../utils/ethiopianDate';
import {getTelegramInitData} from '../utils/telegramWebApp';

export type {EthiopianDateInfo};

export interface AvailabilitySlot {
  time: string;
  available: boolean;
  remaining: number;
}

export interface AvailabilityResponse {
  date: string;
  ethiopian_date: EthiopianDateInfo;
  is_closed: boolean;
  closed_reason: string;
  service_slug?: string | null;
  duration_minutes?: number;
  min_notice_minutes?: number;
  slots: AvailabilitySlot[];
}

export interface BookableServiceItem {
  slug: string;
  category: 'consultation' | 'lab' | 'visa' | 'imaging' | string;
  title_en: string;
  title_am: string;
  title_om: string;
  summary_en: string;
  summary_am: string;
  summary_om: string;
  duration_minutes: number;
  price?: number | null;
  confirm_note?: string;
  display_order: number;
  is_active: boolean;
  bookable_doctor_count?: number;
}

export interface BookableCatalogResponse {
  services: BookableServiceItem[];
  specialties: Array<{
    slug: string;
    name_en: string;
    name_am: string;
    name_om: string;
    focus_en: string;
    focus_am: string;
    focus_om: string;
  }>;
}

export interface CreateAppointmentPayload {
  booking_type: 'consultation' | 'lab' | 'visa';
  service_slug?: string;
  specialty_slug?: string;
  doctor_slug?: string;
  appointment_date: string;
  start_time: string;
  full_name: string;
  phone: string;
  email?: string;
  telegram_username?: string;
  preferred_language: LangCode;
  notes?: string;
  consent_given: boolean;
  source?: 'website' | 'mini_app';
}

export interface AppointmentDetail {
  reference_code: string;
  booking_type: 'consultation' | 'lab' | 'visa';
  status: 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled' | 'no_show';
  appointment_date: string;
  ethiopian_date: EthiopianDateInfo | null;
  start_time: string;
  end_time: string;
  patient_name: string;
  patient_phone: string;
  service_slug: string | null;
  specialty_slug: string | null;
  doctor_slug: string | null;
  doctor_name?: string | null;
  doctor_name_en?: string | null;
  doctor_name_am?: string | null;
  doctor_name_om?: string | null;
  telegram_linked?: boolean;
  notes: string;
  created_at: string;
  manage_token?: string;
}

export interface MiniAppAuthResponse {
  verified: boolean;
  user: {
    user_id: number;
    first_name: string;
    last_name: string;
    username: string;
    language_code: string;
    start_param: string;
  };
  appointments: AppointmentDetail[];
}

export class ApiUnavailableError extends Error {
  constructor(message = 'Booking API unreachable') {
    super(message);
    this.name = 'ApiUnavailableError';
  }
}

export class ApiValidationError extends Error {
  status: number;
  data?: Record<string, unknown> | null;
  constructor(message: string, status: number, data?: Record<string, unknown> | null) {
    super(message);
    this.name = 'ApiValidationError';
    this.status = status;
    this.data = data;
  }
}

export interface AffectedAppointmentItem {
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
  readonly targetType: 'service' | 'doctor' | 'assignment';
  readonly affectedCount: number;
  readonly affectedAppointments: AffectedAppointmentItem[];
  constructor(
    message: string,
    targetType: 'service' | 'doctor' | 'assignment',
    affectedAppointments: AffectedAppointmentItem[],
  ) {
    super(message);
    this.name = 'AdminBlockConflictError';
    this.targetType = targetType;
    this.affectedAppointments = affectedAppointments;
    this.affectedCount = affectedAppointments.length;
  }
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const initData = getTelegramInitData();
  const extraHeaders: Record<string, string> = {};
  if (initData) {
    extraHeaders['X-Telegram-Init-Data'] = initData;
  }

  let resp: Response;
  try {
    resp = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...extraHeaders,
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new ApiUnavailableError();
  }

  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (resp.status === 404 || resp.status >= 500) {
      throw new ApiUnavailableError();
    }
  }

  const data = contentType.includes('application/json') ? await resp.json() : null;

  if (!resp.ok) {
    const detail =
      (data && (data.detail || data.message)) || `Request failed (${resp.status})`;
    if (resp.status === 503 && String(detail).includes('SUPABASE_')) {
      throw new ApiUnavailableError(String(detail));
    }
    if (
      resp.status === 409 &&
      data &&
      data.code === 'AFFECTED_APPOINTMENTS' &&
      Array.isArray(data.affected_appointments)
    ) {
      throw new AdminBlockConflictError(
        typeof detail === 'string' ? detail : 'Upcoming appointments are affected.',
        (data.target_type as 'service' | 'doctor' | 'assignment') || 'doctor',
        data.affected_appointments as AffectedAppointmentItem[],
      );
    }
    throw new ApiValidationError(
      typeof detail === 'string' ? detail : JSON.stringify(detail),
      resp.status,
      (data as Record<string, unknown> | null) || null,
    );
  }

  return data as T;
}

export async function fetchAvailability(
  dateIso: string,
  options?: {
    serviceSlug?: string | null;
    specialtySlug?: string | null;
    doctorSlug?: string | null;
  },
): Promise<AvailabilityResponse> {
  const params = new URLSearchParams({date: dateIso});
  if (options?.serviceSlug) {
    params.set('service_slug', options.serviceSlug);
  }
  if (options?.specialtySlug) {
    params.set('specialty_slug', options.specialtySlug);
  }
  if (options?.doctorSlug && options.doctorSlug !== 'any') {
    params.set('doctor_slug', options.doctorSlug);
  }
  return apiFetch<AvailabilityResponse>(`/api/v1/availability?${params.toString()}`);
}

export async function fetchBookableCatalog(): Promise<BookableCatalogResponse> {
  return apiFetch<BookableCatalogResponse>('/api/v1/availability?mode=catalog');
}

export async function callAdminActionApi<T = Record<string, unknown>>(
  accessToken: string,
  payload: Record<string, unknown>,
): Promise<T> {
  return apiFetch<T>('/api/v1/admin-actions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
}

export async function reassignAppointmentStaffApi(
  accessToken: string,
  appointmentId: string,
  targetDoctorSlug?: string,
): Promise<{
  appointment: AppointmentDetail;
  assigned_doctor_name: string;
  notified: boolean;
}> {
  return callAdminActionApi(accessToken, {
    action: 'reassign',
    appointment_id: appointmentId,
    ...(targetDoctorSlug ? {target_doctor_slug: targetDoctorSlug} : {}),
  });
}

export async function createAppointmentApi(
  payload: CreateAppointmentPayload,
): Promise<AppointmentDetail> {
  return apiFetch<AppointmentDetail>('/api/v1/appointments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getManageAppointmentApi(token: string): Promise<AppointmentDetail> {
  return apiFetch<AppointmentDetail>(`/api/v1/manage?token=${encodeURIComponent(token)}`);
}

export async function lookupManageAppointmentApi(
  ref: string,
  phone: string,
): Promise<AppointmentDetail> {
  const params = new URLSearchParams({ref: ref.trim(), phone: phone.trim()});
  return apiFetch<AppointmentDetail>(`/api/v1/manage?${params.toString()}`);
}

export async function rescheduleAppointmentApi(
  tokenOrRef: {token?: string; ref?: string; phone?: string},
  appointmentDate: string,
  startTime: string,
): Promise<AppointmentDetail> {
  const params = new URLSearchParams();
  if (tokenOrRef.token) params.set('token', tokenOrRef.token);
  if (tokenOrRef.ref) params.set('ref', tokenOrRef.ref);
  if (tokenOrRef.phone) params.set('phone', tokenOrRef.phone);
  return apiFetch<AppointmentDetail>(`/api/v1/manage?${params.toString()}`, {
    method: 'PATCH',
    body: JSON.stringify({appointment_date: appointmentDate, start_time: startTime}),
  });
}

export async function cancelAppointmentApi(
  tokenOrRef: {token?: string; ref?: string; phone?: string},
  reason: string,
): Promise<AppointmentDetail> {
  const params = new URLSearchParams({action: 'cancel'});
  if (tokenOrRef.token) params.set('token', tokenOrRef.token);
  if (tokenOrRef.ref) params.set('ref', tokenOrRef.ref);
  if (tokenOrRef.phone) params.set('phone', tokenOrRef.phone);
  return apiFetch<AppointmentDetail>(`/api/v1/manage?${params.toString()}`, {
    method: 'POST',
    body: JSON.stringify({reason}),
  });
}

export async function verifyMiniAppAuthApi(initData: string): Promise<MiniAppAuthResponse> {
  return apiFetch<MiniAppAuthResponse>('/api/v1/mini-app?mode=auth', {
    method: 'POST',
    body: JSON.stringify({init_data: initData}),
  });
}

export async function fetchMiniAppAppointmentsApi(): Promise<{appointments: AppointmentDetail[]}> {
  return apiFetch<{appointments: AppointmentDetail[]}>('/api/v1/mini-app');
}

export async function rescheduleMiniAppAppointmentApi(
  referenceCode: string,
  appointmentDate: string,
  startTime: string,
): Promise<AppointmentDetail> {
  return apiFetch<AppointmentDetail>(
    `/api/v1/mini-app?ref=${encodeURIComponent(referenceCode)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({appointment_date: appointmentDate, start_time: startTime}),
    },
  );
}

export async function cancelMiniAppAppointmentApi(
  referenceCode: string,
  reason: string,
): Promise<AppointmentDetail> {
  return apiFetch<AppointmentDetail>(
    `/api/v1/mini-app?ref=${encodeURIComponent(referenceCode)}&mode=cancel`,
    {
      method: 'POST',
      body: JSON.stringify({reason}),
    },
  );
}
