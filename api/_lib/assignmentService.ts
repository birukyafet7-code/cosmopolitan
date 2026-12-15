import type {SupabaseClient} from '@supabase/supabase-js';
import {
  addMinutesToTime,
  type AvailabilitySlotItem,
  type EthiopianDateInfo,
  gregorianIsoToEthiopian,
  isoWeekdayMondayZero,
} from './clinicLogic.js';

export type AssignmentStrategy = 'least_busy' | 'round_robin' | 'earliest_free';

export const DEFAULT_ASSIGNMENT_STRATEGY: AssignmentStrategy = 'least_busy';
export const DEFAULT_MIN_NOTICE_MINUTES = 120;
export const DEFAULT_CANCEL_CUTOFF_MINUTES = 120;
export const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;

export interface ClinicSettingsRow {
  assignment_strategy: AssignmentStrategy;
  min_notice_minutes: number;
  cancel_cutoff_minutes: number;
  last_assigned_doctor_slug: string | null;
}

export interface DoctorRecord {
  slug: string;
  full_name_en: string;
  full_name_am: string;
  full_name_om: string;
  role_en: string;
  specialty_slug: string | null;
  display_order: number;
  is_active: boolean;
}

export interface DoctorServiceRow {
  doctor_slug: string;
  service_slug: string;
}

export interface ServiceRecord {
  slug: string;
  category: string;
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
}

export interface AvailabilityRuleRow {
  doctor_slug: string | null;
  weekday: number;
  start_time: string;
  end_time: string;
  slot_minutes: number;
  is_active: boolean;
}

export interface DoctorBreakRow {
  doctor_slug: string | null;
  weekday: number;
  start_time: string;
  end_time: string;
  label?: string;
  is_active: boolean;
}

export interface DoctorTimeOffRow {
  doctor_slug: string;
  off_date: string;
  start_time: string | null;
  end_time: string | null;
  reason?: string;
}

export interface ActiveAppointmentRow {
  id?: string;
  doctor_slug: string | null;
  appointment_date: string;
  start_time: string;
  end_time: string;
  status: string;
}

export interface AvailabilityDataset {
  dateIso: string;
  serviceSlug: string | null;
  specialtySlug: string | null;
  preferredDoctorSlug: string | null;
  durationMinutes: number;
  isClosed: boolean;
  closedReason: string;
  settings: ClinicSettingsRow;
  doctors: DoctorRecord[];
  doctorServices: DoctorServiceRow[];
  rules: AvailabilityRuleRow[];
  breaks: DoctorBreakRow[];
  timeOff: DoctorTimeOffRow[];
  appointments: ActiveAppointmentRow[];
  excludeAppointmentId?: string;
  strategyOverride?: AssignmentStrategy;
  ignoreMinNotice?: boolean;
  nowUtcMs?: number;
}

export interface EvaluatedSlot extends AvailabilitySlotItem {
  free_doctor_slugs: string[];
}

export interface EvaluatedAvailabilityResult {
  date: string;
  ethiopian_date: EthiopianDateInfo;
  is_closed: boolean;
  closed_reason: string;
  service_slug: string | null;
  duration_minutes: number;
  min_notice_minutes: number;
  assignment_strategy: AssignmentStrategy;
  slots: AvailabilitySlotItem[];
  evaluated_slots: EvaluatedSlot[];
  qualified_doctors: DoctorRecord[];
}

export class SlotConflictError extends Error {
  readonly code = 'SLOT_UNAVAILABLE';
  constructor(message = 'That time slot was just filled. Please choose another open window.') {
    super(message);
    this.name = 'SlotConflictError';
  }
}

export class CancellationCutoffError extends Error {
  readonly code = 'CANCEL_CUTOFF_PASSED';
  readonly cutoffMinutes: number;
  readonly minutesUntilAppointment: number;
  constructor(message: string, cutoffMinutes: number, minutesUntilAppointment: number) {
    super(message);
    this.name = 'CancellationCutoffError';
    this.cutoffMinutes = cutoffMinutes;
    this.minutesUntilAppointment = minutesUntilAppointment;
  }
}

export function timeToMinutes(timeStr: string): number {
  const [h, m] = String(timeStr || '00:00')
    .slice(0, 5)
    .split(':')
    .map((n) => parseInt(n, 10));
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function minutesToTime(totalMinutes: number): string {
  const normalized = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const hh = String(Math.floor(normalized / 60)).padStart(2, '0');
  const mm = String(normalized % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && aEnd > bStart;
}

export function eatTimestampMs(utcMs = Date.now()): {
  nowEatMs: number;
  todayIso: string;
} {
  const nowEatMs = utcMs + EAT_OFFSET_MS;
  return {
    nowEatMs,
    todayIso: new Date(nowEatMs).toISOString().slice(0, 10),
  };
}

export function slotEatMs(dateIso: string, timeStr: string): number {
  const cleanTime = timeStr.slice(0, 5);
  return Date.parse(`${dateIso}T${cleanTime}:00Z`);
}

function normalizeStrategy(raw?: string | null): AssignmentStrategy {
  const candidate = String(raw || process.env.ASSIGNMENT_STRATEGY || DEFAULT_ASSIGNMENT_STRATEGY)
    .trim()
    .toLowerCase();
  if (candidate === 'round_robin' || candidate === 'earliest_free' || candidate === 'least_busy') {
    return candidate;
  }
  return DEFAULT_ASSIGNMENT_STRATEGY;
}

interface DoctorDayContext {
  doctor: DoctorRecord;
  activeRuleRanges: Array<{startMin: number; endMin: number; slotMinutes: number}>;
  busyIntervals: Array<{startMin: number; endMin: number}>;
  apptCount: number;
  apptMinutes: number;
}

type StrategyRanker = (
  freeDoctors: DoctorDayContext[],
  allQualifiedDoctors: DoctorRecord[],
  settings: ClinicSettingsRow,
  slotStartMin: number,
) => DoctorRecord[];

/**
 * Extensible strategy registry: add new assignment strategies here without touching API handlers.
 */
export const ASSIGNMENT_STRATEGIES: Record<AssignmentStrategy, StrategyRanker> = {
  least_busy: (freeDoctors) => {
    return [...freeDoctors]
      .sort((a, b) => {
        if (a.apptCount !== b.apptCount) return a.apptCount - b.apptCount;
        if (a.apptMinutes !== b.apptMinutes) return a.apptMinutes - b.apptMinutes;
        if (a.doctor.display_order !== b.doctor.display_order) {
          return a.doctor.display_order - b.doctor.display_order;
        }
        return a.doctor.slug.localeCompare(b.doctor.slug);
      })
      .map((ctx) => ctx.doctor);
  },

  round_robin: (freeDoctors, allQualifiedDoctors, settings) => {
    const orderedRoster = [...allQualifiedDoctors].sort((a, b) => {
      if (a.display_order !== b.display_order) return a.display_order - b.display_order;
      return a.slug.localeCompare(b.slug);
    });
    const freeBySlug = new Map(freeDoctors.map((ctx) => [ctx.doctor.slug, ctx.doctor]));
    if (orderedRoster.length === 0) return [];

    const lastIdx = settings.last_assigned_doctor_slug
      ? orderedRoster.findIndex((d) => d.slug === settings.last_assigned_doctor_slug)
      : -1;

    const ranked: DoctorRecord[] = [];
    for (let offset = 1; offset <= orderedRoster.length; offset += 1) {
      const idx = (lastIdx + offset) % orderedRoster.length;
      const doc = orderedRoster[idx];
      if (freeBySlug.has(doc.slug)) {
        ranked.push(doc);
      }
    }
    return ranked;
  },

  earliest_free: (freeDoctors, _allQualifiedDoctors, _settings, slotStartMin) => {
    const computeFreeSinceMin = (ctx: DoctorDayContext): {freeSince: number; shiftStart: number} => {
      const containingRule =
        ctx.activeRuleRanges
          .filter((r) => r.startMin <= slotStartMin && slotStartMin < r.endMin)
          .sort((a, b) => a.startMin - b.startMin)[0] || ctx.activeRuleRanges[0];

      const shiftStart = containingRule ? containingRule.startMin : 0;
      let freeSince = shiftStart;

      for (const busy of ctx.busyIntervals) {
        if (busy.endMin <= slotStartMin && busy.endMin > freeSince) {
          freeSince = busy.endMin;
        }
      }
      return {freeSince, shiftStart};
    };

    return [...freeDoctors]
      .sort((a, b) => {
        const aMetric = computeFreeSinceMin(a);
        const bMetric = computeFreeSinceMin(b);
        if (aMetric.freeSince !== bMetric.freeSince) return aMetric.freeSince - bMetric.freeSince;
        if (aMetric.shiftStart !== bMetric.shiftStart) {
          return aMetric.shiftStart - bMetric.shiftStart;
        }
        if (a.apptCount !== b.apptCount) return a.apptCount - b.apptCount;
        if (a.doctor.display_order !== b.doctor.display_order) {
          return a.doctor.display_order - b.doctor.display_order;
        }
        return a.doctor.slug.localeCompare(b.doctor.slug);
      })
      .map((ctx) => ctx.doctor);
  },
};

export function filterQualifiedDoctors(params: {
  doctors: DoctorRecord[];
  doctorServices: DoctorServiceRow[];
  serviceSlug: string | null;
  specialtySlug: string | null;
  preferredDoctorSlug: string | null;
}): DoctorRecord[] {
  const servicesByDoctor = new Map<string, Set<string>>();
  for (const ds of params.doctorServices) {
    if (!servicesByDoctor.has(ds.doctor_slug)) {
      servicesByDoctor.set(ds.doctor_slug, new Set());
    }
    servicesByDoctor.get(ds.doctor_slug)!.add(ds.service_slug);
  }

  // Bookable rule: doctor must be active AND assigned to at least one service
  let eligible = params.doctors.filter((doc) => {
    if (!doc.is_active) return false;
    const assigned = servicesByDoctor.get(doc.slug);
    if (!assigned || assigned.size === 0) return false;
    if (params.serviceSlug && !assigned.has(params.serviceSlug)) return false;
    return true;
  });

  if (params.preferredDoctorSlug && params.preferredDoctorSlug !== 'any') {
    return eligible.filter((doc) => doc.slug === params.preferredDoctorSlug);
  }

  if (params.specialtySlug) {
    const exactSpecialists = eligible.filter((doc) => doc.specialty_slug === params.specialtySlug);
    if (exactSpecialists.length > 0) {
      eligible = exactSpecialists;
    } else {
      const generalInternists = eligible.filter((doc) => !doc.specialty_slug);
      eligible = generalInternists;
    }
  }

  return eligible.sort((a, b) => {
    if (a.display_order !== b.display_order) return a.display_order - b.display_order;
    return a.slug.localeCompare(b.slug);
  });
}

export function evaluateServiceAvailability(dataset: AvailabilityDataset): EvaluatedAvailabilityResult {
  const ethDate = gregorianIsoToEthiopian(dataset.dateIso);
  const strategy = dataset.strategyOverride || normalizeStrategy(dataset.settings.assignment_strategy);
  const minNoticeMinutes = Math.max(0, Number(dataset.settings.min_notice_minutes ?? DEFAULT_MIN_NOTICE_MINUTES));
  const durationMinutes = Math.max(15, Number(dataset.durationMinutes) || 30);

  const {nowEatMs, todayIso} = eatTimestampMs(dataset.nowUtcMs);

  if (dataset.dateIso < todayIso) {
    return {
      date: dataset.dateIso,
      ethiopian_date: ethDate,
      is_closed: true,
      closed_reason: 'Selected date is in the past.',
      service_slug: dataset.serviceSlug,
      duration_minutes: durationMinutes,
      min_notice_minutes: minNoticeMinutes,
      assignment_strategy: strategy,
      slots: [],
      evaluated_slots: [],
      qualified_doctors: [],
    };
  }

  if (dataset.isClosed) {
    return {
      date: dataset.dateIso,
      ethiopian_date: ethDate,
      is_closed: true,
      closed_reason: dataset.closedReason || 'Clinic closed for this date.',
      service_slug: dataset.serviceSlug,
      duration_minutes: durationMinutes,
      min_notice_minutes: minNoticeMinutes,
      assignment_strategy: strategy,
      slots: [],
      evaluated_slots: [],
      qualified_doctors: [],
    };
  }

  const qualifiedDoctors = filterQualifiedDoctors({
    doctors: dataset.doctors,
    doctorServices: dataset.doctorServices,
    serviceSlug: dataset.serviceSlug,
    specialtySlug: dataset.specialtySlug,
    preferredDoctorSlug: dataset.preferredDoctorSlug,
  });

  if (qualifiedDoctors.length === 0) {
    return {
      date: dataset.dateIso,
      ethiopian_date: ethDate,
      is_closed: false,
      closed_reason: '',
      service_slug: dataset.serviceSlug,
      duration_minutes: durationMinutes,
      min_notice_minutes: minNoticeMinutes,
      assignment_strategy: strategy,
      slots: [],
      evaluated_slots: [],
      qualified_doctors: [],
    };
  }

  const weekday = isoWeekdayMondayZero(dataset.dateIso);

  // Track which doctors have ANY custom schedule row across any weekday
  const doctorsWithOwnRules = new Set<string>();
  for (const r of dataset.rules) {
    if (r.doctor_slug) doctorsWithOwnRules.add(r.doctor_slug);
  }

  const globalDayRules = dataset.rules.filter(
    (r) => r.doctor_slug === null && r.weekday === weekday && r.is_active,
  );

  const doctorContexts: DoctorDayContext[] = qualifiedDoctors.map((doc) => {
    const hasOwnSchedule = doctorsWithOwnRules.has(doc.slug);
    const matchingRules = hasOwnSchedule
      ? dataset.rules.filter((r) => r.doctor_slug === doc.slug && r.weekday === weekday && r.is_active)
      : globalDayRules;

    const activeRuleRanges = matchingRules
      .map((r) => ({
        startMin: timeToMinutes(r.start_time),
        endMin: timeToMinutes(r.end_time),
        slotMinutes: Math.max(15, Number(r.slot_minutes) || 30),
      }))
      .filter((r) => r.endMin > r.startMin);

    const busyIntervals: Array<{startMin: number; endMin: number}> = [];

    // Recurring breaks (global + doctor-specific active breaks on this weekday)
    for (const br of dataset.breaks) {
      if (!br.is_active || br.weekday !== weekday) continue;
      if (br.doctor_slug !== null && br.doctor_slug !== doc.slug) continue;
      const bStart = timeToMinutes(br.start_time);
      const bEnd = timeToMinutes(br.end_time);
      if (bEnd > bStart) busyIntervals.push({startMin: bStart, endMin: bEnd});
    }

    // Specific-date time off
    let isFullDayOff = false;
    for (const off of dataset.timeOff) {
      if (off.doctor_slug !== doc.slug || off.off_date !== dataset.dateIso) continue;
      if (!off.start_time || !off.end_time) {
        isFullDayOff = true;
        busyIntervals.push({startMin: 0, endMin: 24 * 60});
        break;
      }
      const oStart = timeToMinutes(off.start_time);
      const oEnd = timeToMinutes(off.end_time);
      if (oEnd > oStart) busyIntervals.push({startMin: oStart, endMin: oEnd});
    }

    // Active appointments for this doctor on this date
    let apptCount = 0;
    let apptMinutes = 0;
    for (const appt of dataset.appointments) {
      if (dataset.excludeAppointmentId && appt.id === dataset.excludeAppointmentId) continue;
      if (appt.appointment_date !== dataset.dateIso) continue;
      if (appt.doctor_slug !== doc.slug) continue;
      if (appt.status !== 'pending' && appt.status !== 'confirmed' && appt.status !== 'checked_in') {
        continue;
      }
      const aStart = timeToMinutes(appt.start_time);
      let aEnd = timeToMinutes(appt.end_time);
      if (aEnd <= aStart) aEnd = aStart + 30;
      apptCount += 1;
      apptMinutes += aEnd - aStart;
      busyIntervals.push({startMin: aStart, endMin: aEnd});
    }

    return {
      doctor: doc,
      activeRuleRanges: isFullDayOff ? activeRuleRanges : activeRuleRanges,
      busyIntervals,
      apptCount,
      apptMinutes,
    };
  });

  // Build candidate slot start grid across active schedules of qualified doctors (or global schedule if doctors are off today)
  const candidateStarts = new Set<number>();
  for (const ctx of doctorContexts) {
    for (const rule of ctx.activeRuleRanges) {
      for (let cursor = rule.startMin; cursor + durationMinutes <= rule.endMin; cursor += rule.slotMinutes) {
        candidateStarts.add(cursor);
      }
    }
  }

  // If all qualified doctors had custom off days today with 0 active rules, fall back to global hours purely for showing disabled slots
  if (candidateStarts.size === 0) {
    for (const rule of globalDayRules) {
      const startMin = timeToMinutes(rule.start_time);
      const endMin = timeToMinutes(rule.end_time);
      const step = Math.max(15, Number(rule.slot_minutes) || 30);
      for (let cursor = startMin; cursor + durationMinutes <= endMin; cursor += step) {
        candidateStarts.add(cursor);
      }
    }
  }

  const sortedStarts = Array.from(candidateStarts).sort((a, b) => a - b);
  const ranker = ASSIGNMENT_STRATEGIES[strategy] || ASSIGNMENT_STRATEGIES[DEFAULT_ASSIGNMENT_STRATEGY];
  const minAllowedEatMs = dataset.ignoreMinNotice ? 0 : nowEatMs + minNoticeMinutes * 60_000;

  const evaluatedSlots: EvaluatedSlot[] = [];

  for (const slotStartMin of sortedStarts) {
    const slotStr = minutesToTime(slotStartMin);
    const slotMs = slotEatMs(dataset.dateIso, slotStr);

    // Hide past times and times inside minimum notice window (unless staff reassignment explicitly bypasses)
    if (!dataset.ignoreMinNotice && slotMs < minAllowedEatMs) {
      continue;
    }

    const slotEndMin = slotStartMin + durationMinutes;
    const freeDoctorContexts = doctorContexts.filter((ctx) => {
      const insideRule = ctx.activeRuleRanges.some(
        (r) => r.startMin <= slotStartMin && slotEndMin <= r.endMin,
      );
      if (!insideRule) return false;
      const blocked = ctx.busyIntervals.some((b) =>
        intervalsOverlap(slotStartMin, slotEndMin, b.startMin, b.endMin),
      );
      return !blocked;
    });

    const rankedFree = ranker(freeDoctorContexts, qualifiedDoctors, dataset.settings, slotStartMin);
    evaluatedSlots.push({
      time: slotStr,
      available: rankedFree.length > 0,
      remaining: rankedFree.length,
      free_doctor_slugs: rankedFree.map((d) => d.slug),
    });
  }

  return {
    date: dataset.dateIso,
    ethiopian_date: ethDate,
    is_closed: false,
    closed_reason: '',
    service_slug: dataset.serviceSlug,
    duration_minutes: durationMinutes,
    min_notice_minutes: minNoticeMinutes,
    assignment_strategy: strategy,
    slots: evaluatedSlots.map(({time, available, remaining}) => ({
      time,
      available,
      remaining,
    })),
    evaluated_slots: evaluatedSlots,
    qualified_doctors: qualifiedDoctors,
  };
}

export async function getClinicSettings(supabase: SupabaseClient): Promise<ClinicSettingsRow> {
  const {data} = await supabase
    .from('clinic_settings')
    .select('assignment_strategy, min_notice_minutes, cancel_cutoff_minutes, last_assigned_doctor_slug')
    .eq('id', 1)
    .maybeSingle();

  return {
    assignment_strategy: normalizeStrategy(data?.assignment_strategy as string | undefined),
    min_notice_minutes:
      data?.min_notice_minutes != null
        ? Math.max(0, Number(data.min_notice_minutes))
        : DEFAULT_MIN_NOTICE_MINUTES,
    cancel_cutoff_minutes:
      data?.cancel_cutoff_minutes != null
        ? Math.max(0, Number(data.cancel_cutoff_minutes))
        : DEFAULT_CANCEL_CUTOFF_MINUTES,
    last_assigned_doctor_slug: (data?.last_assigned_doctor_slug as string | null) || null,
  };
}

export async function loadAvailabilityDataset(
  supabase: SupabaseClient,
  options: {
    dateIso: string;
    serviceSlug?: string | null;
    specialtySlug?: string | null;
    preferredDoctorSlug?: string | null;
    excludeAppointmentId?: string;
    strategyOverride?: AssignmentStrategy;
    ignoreMinNotice?: boolean;
    nowUtcMs?: number;
  },
): Promise<AvailabilityDataset> {
  const serviceSlug =
    options.serviceSlug && options.serviceSlug.trim() ? options.serviceSlug.trim() : null;
  const specialtySlug =
    options.specialtySlug && options.specialtySlug.trim() ? options.specialtySlug.trim() : null;
  const preferredDoctorSlug =
    options.preferredDoctorSlug &&
    options.preferredDoctorSlug.trim() &&
    options.preferredDoctorSlug.trim() !== 'any'
      ? options.preferredDoctorSlug.trim()
      : null;

  const [
    settings,
    closedRes,
    serviceRes,
    doctorsRes,
    doctorServicesRes,
    rulesRes,
    breaksRes,
    timeOffRes,
    appointmentsRes,
  ] = await Promise.all([
    getClinicSettings(supabase),
    supabase
      .from('clinic_closed_dates')
      .select('reason, is_closed')
      .eq('date', options.dateIso)
      .maybeSingle(),
    serviceSlug
      ? supabase
          .from('clinic_services')
          .select('slug, duration_minutes, is_active')
          .eq('slug', serviceSlug)
          .maybeSingle()
      : Promise.resolve({data: null}),
    supabase
      .from('clinic_doctors')
      .select('slug, full_name_en, full_name_am, full_name_om, role_en, specialty_slug, display_order, is_active')
      .eq('is_active', true),
    supabase.from('clinic_doctor_services').select('doctor_slug, service_slug'),
    supabase
      .from('clinic_availability_rules')
      .select('doctor_slug, weekday, start_time, end_time, slot_minutes, is_active'),
    supabase
      .from('clinic_doctor_breaks')
      .select('doctor_slug, weekday, start_time, end_time, label, is_active')
      .eq('is_active', true),
    supabase
      .from('clinic_doctor_time_off')
      .select('doctor_slug, off_date, start_time, end_time, reason')
      .eq('off_date', options.dateIso),
    supabase
      .from('clinic_appointments')
      .select('id, doctor_slug, appointment_date, start_time, end_time, status')
      .eq('appointment_date', options.dateIso)
      .in('status', ['pending', 'confirmed', 'checked_in']),
  ]);

  const serviceData = serviceRes.data as {duration_minutes?: number; is_active?: boolean} | null;
  const serviceBlocked = Boolean(serviceSlug && serviceData && serviceData.is_active === false);
  const durationMinutes = Math.max(15, Number(serviceData?.duration_minutes) || 30);
  const clinicClosed = Boolean(closedRes.data?.is_closed);

  return {
    dateIso: options.dateIso,
    serviceSlug,
    specialtySlug,
    preferredDoctorSlug,
    durationMinutes,
    isClosed: clinicClosed || serviceBlocked,
    closedReason: serviceBlocked
      ? 'This service is currently unavailable for booking.'
      : String(closedRes.data?.reason || 'Clinic closed for this date.'),
    settings,
    doctors: (doctorsRes.data || []) as DoctorRecord[],
    doctorServices: (doctorServicesRes.data || []) as DoctorServiceRow[],
    rules: (rulesRes.data || []) as AvailabilityRuleRow[],
    breaks: (breaksRes.data || []) as DoctorBreakRow[],
    timeOff: (timeOffRes.data || []) as DoctorTimeOffRow[],
    appointments: (appointmentsRes.data || []) as ActiveAppointmentRow[],
    excludeAppointmentId: options.excludeAppointmentId,
    strategyOverride: options.strategyOverride,
    ignoreMinNotice: options.ignoreMinNotice,
    nowUtcMs: options.nowUtcMs,
  };
}

/**
 * Returns only services that are active AND have at least one active assigned doctor
 * with an active working schedule (doctor-specific or global fallback).
 * Ensures blocked services and services with zero bookable doctors are hidden from patients.
 */
export function filterBookableServicesForPatients(params: {
  services: ServiceRecord[];
  doctors: DoctorRecord[];
  doctorServices: DoctorServiceRow[];
  rules?: AvailabilityRuleRow[];
}): Array<ServiceRecord & {bookable_doctor_count: number}> {
  const activeDoctorsBySlug = new Map(
    params.doctors.filter((d) => d.is_active).map((d) => [d.slug, d]),
  );

  const rulesProvided = Array.isArray(params.rules);
  const hasGlobalActiveRule = rulesProvided
    ? params.rules!.some((r) => r.doctor_slug === null && r.is_active)
    : true;
  const doctorSpecificActiveRules = new Set<string>();
  if (rulesProvided) {
    for (const r of params.rules!) {
      if (r.doctor_slug && r.is_active) {
        doctorSpecificActiveRules.add(r.doctor_slug);
      }
    }
  }

  const bookableDoctorsPerService = new Map<string, Set<string>>();
  for (const ds of params.doctorServices) {
    if (!activeDoctorsBySlug.has(ds.doctor_slug)) continue;
    const hasSchedule = hasGlobalActiveRule || doctorSpecificActiveRules.has(ds.doctor_slug);
    if (!hasSchedule) continue;
    if (!bookableDoctorsPerService.has(ds.service_slug)) {
      bookableDoctorsPerService.set(ds.service_slug, new Set());
    }
    bookableDoctorsPerService.get(ds.service_slug)!.add(ds.doctor_slug);
  }

  return [...params.services]
    .filter((svc) => {
      if (!svc.is_active) return false;
      const docs = bookableDoctorsPerService.get(svc.slug);
      return Boolean(docs && docs.size > 0);
    })
    .sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
    .map((svc) => ({
      ...svc,
      bookable_doctor_count: bookableDoctorsPerService.get(svc.slug)?.size || 0,
    }));
}

export async function getBookableCatalog(supabase: SupabaseClient): Promise<{
  services: Array<ServiceRecord & {bookable_doctor_count: number}>;
  specialties: Array<Record<string, unknown>>;
}> {
  const [svcRes, docRes, dsRes, rulesRes, specRes] = await Promise.all([
    supabase
      .from('clinic_services')
      .select('*')
      .eq('is_active', true)
      .order('display_order', {ascending: true}),
    supabase
      .from('clinic_doctors')
      .select('slug, full_name_en, full_name_am, full_name_om, role_en, specialty_slug, display_order, is_active')
      .eq('is_active', true),
    supabase.from('clinic_doctor_services').select('doctor_slug, service_slug'),
    supabase
      .from('clinic_availability_rules')
      .select('doctor_slug, weekday, start_time, end_time, slot_minutes, is_active'),
    supabase
      .from('clinic_specialties')
      .select('*')
      .eq('is_active', true)
      .order('display_order', {ascending: true}),
  ]);

  const services = filterBookableServicesForPatients({
    services: (svcRes.data || []) as ServiceRecord[],
    doctors: (docRes.data || []) as DoctorRecord[],
    doctorServices: (dsRes.data || []) as DoctorServiceRow[],
    rules: (rulesRes.data || []) as AvailabilityRuleRow[],
  });

  return {
    services,
    specialties: (specRes.data || []) as Array<Record<string, unknown>>,
  };
}

export async function getServiceAvailability(
  supabase: SupabaseClient,
  options: {
    dateIso: string;
    serviceSlug?: string | null;
    specialtySlug?: string | null;
    preferredDoctorSlug?: string | null;
    excludeAppointmentId?: string;
    strategyOverride?: AssignmentStrategy;
    ignoreMinNotice?: boolean;
    nowUtcMs?: number;
  },
): Promise<EvaluatedAvailabilityResult> {
  const dataset = await loadAvailabilityDataset(supabase, options);
  return evaluateServiceAvailability(dataset);
}

export interface CreateAssignedAppointmentInput {
  referenceCode: string;
  bookingType: string;
  serviceSlug: string | null;
  specialtySlug: string | null;
  preferredDoctorSlug: string | null;
  appointmentDate: string;
  startTime: string;
  patientName: string;
  patientPhone: string;
  patientEmail: string;
  telegramUsername: string;
  telegramChatId: string;
  preferredLanguage: string;
  notes: string;
  consentGiven: boolean;
  manageTokenHash: string;
  manageTokenExpiresAt: string;
  source: string;
  strategyOverride?: AssignmentStrategy;
  nowUtcMs?: number;
}

export async function assignDoctorAndCreateAppointment(
  supabase: SupabaseClient,
  input: CreateAssignedAppointmentInput,
): Promise<{
  appointment: Record<string, unknown>;
  assignedDoctor: DoctorRecord;
}> {
  const availability = await getServiceAvailability(supabase, {
    dateIso: input.appointmentDate,
    serviceSlug: input.serviceSlug,
    specialtySlug: input.specialtySlug,
    preferredDoctorSlug: input.preferredDoctorSlug,
    strategyOverride: input.strategyOverride,
    nowUtcMs: input.nowUtcMs,
  });

  if (availability.is_closed) {
    throw new SlotConflictError(availability.closed_reason || 'Clinic closed on selected date.');
  }

  const slot = availability.evaluated_slots.find((s) => s.time === input.startTime);
  if (!slot || !slot.available || slot.free_doctor_slugs.length === 0) {
    throw new SlotConflictError('That time slot is no longer available. Please pick another time.');
  }

  const endTime = addMinutesToTime(input.startTime, availability.duration_minutes);
  const doctorBySlug = new Map(availability.qualified_doctors.map((d) => [d.slug, d]));

  for (const candidateSlug of slot.free_doctor_slugs) {
    const {data, error} = await supabase.rpc('create_clinic_appointment', {
      p_reference_code: input.referenceCode,
      p_booking_type: input.bookingType,
      p_service_slug: input.serviceSlug,
      p_specialty_slug: input.specialtySlug,
      p_doctor_slug: candidateSlug,
      p_appointment_date: input.appointmentDate,
      p_start_time: input.startTime,
      p_end_time: endTime,
      p_patient_name: input.patientName,
      p_patient_phone: input.patientPhone,
      p_patient_email: input.patientEmail,
      p_telegram_username: input.telegramUsername,
      p_telegram_chat_id: input.telegramChatId,
      p_preferred_language: input.preferredLanguage,
      p_notes: input.notes,
      p_consent_given: input.consentGiven,
      p_manage_token_hash: input.manageTokenHash,
      p_manage_token_expires_at: input.manageTokenExpiresAt,
      p_source: input.source,
    });

    if (error) {
      const msg = String(error.message || '');
      if (msg.includes('SLOT_UNAVAILABLE') || msg.includes('DOCTOR_NOT_BOOKABLE')) {
        continue;
      }
      throw new Error(msg);
    }

    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown>;
    const assignedDoctor = doctorBySlug.get(candidateSlug) || {
      slug: candidateSlug,
      full_name_en: candidateSlug,
      full_name_am: candidateSlug,
      full_name_om: candidateSlug,
      role_en: 'Physician',
      specialty_slug: input.specialtySlug,
      display_order: 0,
      is_active: true,
    };

    return {appointment: row, assignedDoctor};
  }

  throw new SlotConflictError('That time slot was just filled. Please choose another open window.');
}

export async function pickDoctorForReschedule(
  supabase: SupabaseClient,
  options: {
    appointmentId: string;
    serviceSlug: string | null;
    specialtySlug: string | null;
    currentDoctorSlug: string | null;
    nextDate: string;
    nextTime: string;
    nowUtcMs?: number;
  },
): Promise<{
  doctorSlug: string;
  endTime: string;
  assignedDoctor: DoctorRecord;
}> {
  const availability = await getServiceAvailability(supabase, {
    dateIso: options.nextDate,
    serviceSlug: options.serviceSlug,
    specialtySlug: options.specialtySlug,
    excludeAppointmentId: options.appointmentId,
    nowUtcMs: options.nowUtcMs,
  });

  if (availability.is_closed) {
    throw new SlotConflictError(availability.closed_reason || 'Clinic closed.');
  }

  const slot = availability.evaluated_slots.find((s) => s.time === options.nextTime);
  if (!slot || !slot.available || slot.free_doctor_slugs.length === 0) {
    throw new SlotConflictError('Selected slot is no longer available.');
  }

  // Keep current doctor if they are still qualified and free at the new time; otherwise pick ranked replacement
  const chosenSlug =
    options.currentDoctorSlug && slot.free_doctor_slugs.includes(options.currentDoctorSlug)
      ? options.currentDoctorSlug
      : slot.free_doctor_slugs[0];

  const doctorBySlug = new Map(availability.qualified_doctors.map((d) => [d.slug, d]));
  const assignedDoctor = doctorBySlug.get(chosenSlug) || {
    slug: chosenSlug,
    full_name_en: chosenSlug,
    full_name_am: chosenSlug,
    full_name_om: chosenSlug,
    role_en: 'Physician',
    specialty_slug: options.specialtySlug,
    display_order: 0,
    is_active: true,
  };

  return {
    doctorSlug: chosenSlug,
    endTime: addMinutesToTime(options.nextTime, availability.duration_minutes),
    assignedDoctor,
  };
}

export async function reassignAppointmentDoctor(
  supabase: SupabaseClient,
  options: {
    appointmentId: string;
    targetDoctorSlug?: string | null;
    nowUtcMs?: number;
  },
): Promise<{
  appointment: Record<string, unknown>;
  assignedDoctor: DoctorRecord;
}> {
  const {data: current, error: fetchErr} = await supabase
    .from('clinic_appointments')
    .select('*')
    .eq('id', options.appointmentId)
    .maybeSingle();

  if (fetchErr) throw new Error(fetchErr.message);
  if (!current) throw new Error('Appointment not found.');

  const dateIso = String(current.appointment_date);
  const startTime = String(current.start_time).slice(0, 5);
  const serviceSlug = current.service_slug ? String(current.service_slug) : null;
  const specialtySlug = current.specialty_slug ? String(current.specialty_slug) : null;

  const availability = await getServiceAvailability(supabase, {
    dateIso,
    serviceSlug,
    specialtySlug,
    preferredDoctorSlug: options.targetDoctorSlug || null,
    excludeAppointmentId: String(current.id),
    ignoreMinNotice: true,
    nowUtcMs: options.nowUtcMs,
  });

  if (availability.is_closed) {
    throw new SlotConflictError(availability.closed_reason || 'Clinic is closed on this date.');
  }

  const slot = availability.evaluated_slots.find((s) => s.time === startTime);
  const currentDocSlug = current.doctor_slug ? String(current.doctor_slug) : null;
  const freeDoctors = (slot?.free_doctor_slugs || []).filter((slug) => slug !== currentDocSlug);

  if (freeDoctors.length === 0) {
    throw new SlotConflictError(
      'No other free qualified doctor is available at that time to take this appointment.',
    );
  }

  const doctorBySlug = new Map(availability.qualified_doctors.map((d) => [d.slug, d]));

  for (const candidateSlug of freeDoctors) {
    const {data: updated, error: updateErr} = await supabase
      .from('clinic_appointments')
      .update({doctor_slug: candidateSlug})
      .eq('id', current.id)
      .select('*')
      .single();

    if (updateErr) {
      if (
        updateErr.code === '23P01' ||
        String(updateErr.message).includes('excl_clinic_appointments')
      ) {
        continue;
      }
      throw new Error(updateErr.message);
    }

    const assignedDoctor = doctorBySlug.get(candidateSlug) || {
      slug: candidateSlug,
      full_name_en: candidateSlug,
      full_name_am: candidateSlug,
      full_name_om: candidateSlug,
      role_en: 'Physician',
      specialty_slug: specialtySlug,
      display_order: 0,
      is_active: true,
    };

    return {
      appointment: updated as Record<string, unknown>,
      assignedDoctor,
    };
  }

  throw new SlotConflictError(
    'No other free qualified doctor could be assigned without overlapping.',
  );
}

export async function checkCancellationCutoff(
  supabase: SupabaseClient,
  appointment: {
    appointment_date: string;
    start_time: string;
  },
  nowUtcMs = Date.now(),
): Promise<{
  allowed: boolean;
  cutoffMinutes: number;
  minutesUntilAppointment: number;
  message: string;
}> {
  const settings = await getClinicSettings(supabase);
  const cutoffMinutes = settings.cancel_cutoff_minutes;
  const {nowEatMs} = eatTimestampMs(nowUtcMs);
  const apptMs = slotEatMs(String(appointment.appointment_date), String(appointment.start_time));
  const minutesUntilAppointment = Math.floor((apptMs - nowEatMs) / 60_000);

  if (minutesUntilAppointment < cutoffMinutes) {
    const hoursText =
      cutoffMinutes % 60 === 0
        ? `${cutoffMinutes / 60} hour${cutoffMinutes === 60 ? '' : 's'}`
        : `${cutoffMinutes} minutes`;
    return {
      allowed: false,
      cutoffMinutes,
      minutesUntilAppointment,
      message: `Online cancellation closes ${hoursText} before your appointment. Please call reception at +251 91 127 7655.`,
    };
  }

  return {
    allowed: true,
    cutoffMinutes,
    minutesUntilAppointment,
    message: '',
  };
}
