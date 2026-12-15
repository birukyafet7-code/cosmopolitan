import type {User} from '@supabase/supabase-js';
import {AlertTriangle, BarChart3, CalendarDays, Check, CheckCircle2, Copy, Download, Lock, LogOut, Moon, Plus, RefreshCw, Search, Settings, Stethoscope, Sun, Trash2, UserCheck, X, AlertCircle} from 'lucide-react';
import {type FormEvent, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AdminBlockConflictError,
  type AffectedAppointmentItem,
  callAdminActionApi,
  reassignAppointmentStaffApi,
} from '../api/clinicApi';
import {ClinicLogo} from '../components/ClinicLogo';
import {SPECIALIST_CLINICS} from '../config/clinic';
import {isSupabaseClientConfigured, supabase} from '../lib/supabase';

type AdminTab = 'overview' | 'appointments' | 'catalog' | 'schedule';
type AppointmentStatus =
  | 'pending'
  | 'confirmed'
  | 'checked_in'
  | 'completed'
  | 'cancelled'
  | 'no_show';
type AssignmentStrategy = 'least_busy' | 'round_robin' | 'earliest_free';

interface StaffRow {
  user_id: string;
  email: string;
  full_name: string;
  role: 'admin' | 'reception' | 'doctor';
}

interface AppointmentRow {
  id: string;
  reference_code: string;
  booking_type: string;
  service_slug: string | null;
  specialty_slug: string | null;
  doctor_slug: string | null;
  appointment_date: string;
  start_time: string;
  end_time: string;
  status: AppointmentStatus;
  patient_name: string;
  patient_phone: string;
  patient_email: string;
  telegram_username: string;
  preferred_language: string;
  notes: string;
  source: string;
  created_at: string;
}

interface ServiceRow {
  slug: string;
  category: string;
  title_en: string;
  title_am?: string;
  title_om?: string;
  summary_en?: string;
  summary_am?: string;
  summary_om?: string;
  duration_minutes: number;
  price?: number | null;
  confirm_note: string;
  display_order: number;
  is_active: boolean;
}

interface BlockingConflictState {
  targetType: 'service' | 'doctor' | 'assignment';
  targetLabel: string;
  message: string;
  affectedAppointments: AffectedAppointmentItem[];
  retryAction: () => Promise<void>;
}

interface DoctorRow {
  slug: string;
  full_name_en: string;
  full_name_am: string;
  full_name_om: string;
  role_en: string;
  role_am: string;
  role_om: string;
  specialty_slug: string | null;
  languages_en: string;
  is_placeholder: boolean;
  display_order: number;
  is_active: boolean;
}

interface DoctorServiceRow {
  doctor_slug: string;
  service_slug: string;
}

interface AvailabilityRuleRow {
  id: number;
  doctor_slug: string | null;
  weekday: number;
  start_time: string;
  end_time: string;
  slot_minutes: number;
  is_active: boolean;
}

interface DoctorBreakRow {
  id: number;
  doctor_slug: string | null;
  weekday: number;
  start_time: string;
  end_time: string;
  label: string;
  is_active: boolean;
}

interface DoctorTimeOffRow {
  id: number;
  doctor_slug: string;
  off_date: string;
  start_time: string | null;
  end_time: string | null;
  reason: string;
}

interface ClosedDateRow {
  date: string;
  reason: string;
  is_closed: boolean;
}

interface ClinicSettingsState {
  assignment_strategy: AssignmentStrategy;
  min_notice_minutes: number;
  cancel_cutoff_minutes: number;
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ACTIVE_BOOKING_STATUSES: AppointmentStatus[] = ['pending', 'confirmed', 'checked_in'];

const STATUS_COLORS: Record<AppointmentStatus, string> = {
  pending: '#D97706',
  confirmed: '#1172B0',
  checked_in: '#0D9488',
  completed: '#15803D',
  cancelled: '#DC2626',
  no_show: '#64748B',
};

function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function addisTodayIso(): string {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function timeToMinutes(t: string): number {
  const [h, m] = String(t || '00:00')
    .slice(0, 5)
    .split(':')
    .map((n) => parseInt(n, 10));
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function slugPreview(name: string, fallback: string, prefix = ''): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${prefix}${cleaned || fallback}`;
}

export function AdminPage() {
  const [darkMode, setDarkMode] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffLookupError, setStaffLookupError] = useState('');
  const [staffRefreshTick, setStaffRefreshTick] = useState(0);
  const [user, setUser] = useState<User | null>(null);
  const [staffProfile, setStaffProfile] = useState<StaffRow | null>(null);
  const [authError, setAuthError] = useState('');

  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const manualSignOutRef = useRef(false);
  const activeUserIdRef = useRef<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [dataLoading, setDataLoading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [doctors, setDoctors] = useState<DoctorRow[]>([]);
  const [doctorServices, setDoctorServices] = useState<DoctorServiceRow[]>([]);
  const [rules, setRules] = useState<AvailabilityRuleRow[]>([]);
  const [breaks, setBreaks] = useState<DoctorBreakRow[]>([]);
  const [timeOffList, setTimeOffList] = useState<DoctorTimeOffRow[]>([]);
  const [closedDates, setClosedDates] = useState<ClosedDateRow[]>([]);
  const [settings, setSettings] = useState<ClinicSettingsState>({
    assignment_strategy: 'least_busy',
    min_notice_minutes: 120,
    cancel_cutoff_minutes: 120,
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');

  // Service add & edit state
  const [showAddService, setShowAddService] = useState(false);
  const [newSvcTitleEn, setNewSvcTitleEn] = useState('');
  const [newSvcTitleAm, setNewSvcTitleAm] = useState('');
  const [newSvcTitleOm, setNewSvcTitleOm] = useState('');
  const [newSvcCategory, setNewSvcCategory] = useState<'consultation' | 'lab' | 'visa' | 'imaging'>('consultation');
  const [newSvcDuration, setNewSvcDuration] = useState<number>(30);
  const [newSvcPrice, setNewSvcPrice] = useState<string>('');
  const [newSvcSummaryEn, setNewSvcSummaryEn] = useState('');
  const [newSvcDoctorSlugs, setNewSvcDoctorSlugs] = useState<string[]>([]);

  const [editingServiceSlug, setEditingServiceSlug] = useState<string | null>(null);
  const [editingSvcTitleEn, setEditingSvcTitleEn] = useState('');
  const [editingSvcTitleAm, setEditingSvcTitleAm] = useState('');
  const [editingSvcTitleOm, setEditingSvcTitleOm] = useState('');
  const [editingSvcCategory, setEditingSvcCategory] = useState<'consultation' | 'lab' | 'visa' | 'imaging'>('consultation');
  const [editingSvcDuration, setEditingSvcDuration] = useState<number>(30);
  const [editingSvcPrice, setEditingSvcPrice] = useState<string>('');
  const [editingSvcSummaryEn, setEditingSvcSummaryEn] = useState('');

  // Doctor add & edit state
  const [showAddDoctor, setShowAddDoctor] = useState(false);
  const [newDocNameEn, setNewDocNameEn] = useState('');
  const [newDocNameAm, setNewDocNameAm] = useState('');
  const [newDocNameOm, setNewDocNameOm] = useState('');
  const [newDocRoleEn, setNewDocRoleEn] = useState('Internal Medicine Specialist');
  const [newDocSpecialty, setNewDocSpecialty] = useState('');
  const [newDocLangs, setNewDocLangs] = useState('Amharic · English');
  const [newDocServices, setNewDocServices] = useState<string[]>(['internal-medicine']);

  const [editingDoctorSlug, setEditingDoctorSlug] = useState<string | null>(null);
  const [editingDoctorName, setEditingDoctorName] = useState('');
  const [editingDoctorNameAm, setEditingDoctorNameAm] = useState('');
  const [editingDoctorNameOm, setEditingDoctorNameOm] = useState('');
  const [editingDoctorRole, setEditingDoctorRole] = useState('');
  const [editingDoctorSpecialty, setEditingDoctorSpecialty] = useState('');
  const [editingDoctorLangs, setEditingDoctorLangs] = useState('');

  // Blocking / assignment conflict resolution banner
  const [blockingConflict, setBlockingConflict] = useState<BlockingConflictState | null>(null);
  const [resolvingConflictId, setResolvingConflictId] = useState<string | null>(null);
  const [savingCatalog, setSavingCatalog] = useState(false);

  // Schedule, Breaks, Time Off, Closed Dates & Settings state
  const [scheduleScopeDoctor, setScheduleScopeDoctor] = useState<string>('global');
  const [newRuleWeekday, setNewRuleWeekday] = useState<number>(0);
  const [newRuleStart, setNewRuleStart] = useState('09:00');
  const [newRuleEnd, setNewRuleEnd] = useState('16:30');
  const [newRuleSlotMins, setNewRuleSlotMins] = useState<number>(30);

  const [newBreakDoctor, setNewBreakDoctor] = useState<string>('global');
  const [newBreakWeekday, setNewBreakWeekday] = useState<number>(0);
  const [newBreakStart, setNewBreakStart] = useState('12:30');
  const [newBreakEnd, setNewBreakEnd] = useState('13:30');
  const [newBreakLabel, setNewBreakLabel] = useState('Lunch Break');

  const [newOffDoctor, setNewOffDoctor] = useState<string>('');
  const [newOffDate, setNewOffDate] = useState<string>('');
  const [newOffFullDay, setNewOffFullDay] = useState(true);
  const [newOffStart, setNewOffStart] = useState('09:00');
  const [newOffEnd, setNewOffEnd] = useState('13:00');
  const [newOffReason, setNewOffReason] = useState('Doctor Leave / Time Off');
  const [affectedAppts, setAffectedAppts] = useState<AppointmentRow[]>([]);
  const [reassigningId, setReassigningId] = useState<string | null>(null);

  const [newClosedDate, setNewClosedDate] = useState('');
  const [newClosedReason, setNewClosedReason] = useState('Public Holiday / Closed');
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    return () => {
      document.documentElement.classList.remove('dark');
    };
  }, [darkMode]);

  const loadAllData = useCallback(async () => {
    setDataLoading(true);
    setErrorBanner('');
    try {
      const [
        apptRes,
        svcRes,
        docRes,
        docSvcRes,
        ruleRes,
        breakRes,
        offRes,
        closedRes,
        settingsRes,
      ] = await Promise.all([
        supabase
          .from('clinic_appointments')
          .select('*')
          .order('appointment_date', {ascending: false})
          .order('start_time', {ascending: true})
          .limit(300),
        supabase.from('clinic_services').select('*').order('display_order', {ascending: true}),
        supabase.from('clinic_doctors').select('*').order('display_order', {ascending: true}),
        supabase.from('clinic_doctor_services').select('doctor_slug, service_slug'),
        supabase
          .from('clinic_availability_rules')
          .select('id, doctor_slug, weekday, start_time, end_time, slot_minutes, is_active')
          .order('weekday', {ascending: true}),
        supabase
          .from('clinic_doctor_breaks')
          .select('*')
          .order('weekday', {ascending: true}),
        supabase
          .from('clinic_doctor_time_off')
          .select('*')
          .order('off_date', {ascending: true}),
        supabase.from('clinic_closed_dates').select('*').order('date', {ascending: true}),
        supabase
          .from('clinic_settings')
          .select('assignment_strategy, min_notice_minutes, cancel_cutoff_minutes')
          .eq('id', 1)
          .maybeSingle(),
      ]);

      if (apptRes.error) throw apptRes.error;
      const loadedDoctors = (docRes.data || []) as DoctorRow[];
      setAppointments((apptRes.data || []) as AppointmentRow[]);
      setServices((svcRes.data || []) as ServiceRow[]);
      setDoctors(loadedDoctors);
      setDoctorServices((docSvcRes.data || []) as DoctorServiceRow[]);
      setRules((ruleRes.data || []) as AvailabilityRuleRow[]);
      setBreaks((breakRes.data || []) as DoctorBreakRow[]);
      setTimeOffList((offRes.data || []) as DoctorTimeOffRow[]);
      setClosedDates((closedRes.data || []) as ClosedDateRow[]);
      if (settingsRes.data) {
        setSettings({
          assignment_strategy: (settingsRes.data.assignment_strategy ||
            'least_busy') as AssignmentStrategy,
          min_notice_minutes: Number(settingsRes.data.min_notice_minutes ?? 120),
          cancel_cutoff_minutes: Number(settingsRes.data.cancel_cutoff_minutes ?? 120),
        });
      }
      if (loadedDoctors.length > 0) {
        setNewOffDoctor((prev) => prev || loadedDoctors[0].slug);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load clinic records.');
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    activeUserIdRef.current = user?.id ?? null;
  }, [user]);

  useEffect(() => {
    if (!isSupabaseClientConfigured) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({data, error}) => {
      if (!mounted) return;
      if (error) setAuthError(error.message);
      const nextUser = data.session?.user ?? null;
      if (nextUser) {
        setUser((prev) => (prev?.id === nextUser.id ? prev : nextUser));
      } else if (!activeUserIdRef.current) {
        setUser(null);
      }
      setAuthLoading(false);
    });

    const {data: listener} = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT') {
        const wasManual = manualSignOutRef.current;
        manualSignOutRef.current = false;
        setUser(null);
        setStaffProfile(null);
        setStaffLookupError('');
        setAppointments([]);
        setAuthLoading(false);
        if (!wasManual) {
          setAuthError('Your staff session expired or was cleared. Please sign in again.');
        }
        return;
      }

      if (event === 'INITIAL_SESSION' && !session?.user && activeUserIdRef.current) {
        return;
      }

      const nextUser = session?.user ?? null;
      if (nextUser) {
        setAuthError('');
        setUser((prev) => (prev?.id === nextUser.id ? prev : nextUser));
      } else if (!activeUserIdRef.current) {
        setUser(null);
      }
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setStaffProfile(null);
      setStaffLookupError('');
      setStaffLoading(false);
      return;
    }

    let cancelled = false;
    async function verifyStaff() {
      setStaffLoading(true);
      setStaffLookupError('');
      try {
        const {data, error} = await supabase
          .from('clinic_staff_users')
          .select('*')
          .eq('user_id', user!.id)
          .maybeSingle();

        if (cancelled) return;
        if (error) {
          setStaffLookupError(error.message);
          setStaffProfile(null);
        } else if (!data) {
          setStaffProfile(null);
        } else {
          setStaffProfile(data as StaffRow);
          void loadAllData();
        }
      } catch (err) {
        if (!cancelled) {
          setStaffLookupError(err instanceof Error ? err.message : 'Unable to verify staff role.');
        }
      } finally {
        if (!cancelled) setStaffLoading(false);
      }
    }

    void verifyStaff();

    return () => {
      cancelled = true;
    };
  }, [user?.id, staffRefreshTick, loadAllData]);

  const doctorNameBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of doctors) {
      map.set(d.slug, d.full_name_en);
    }
    return map;
  }, [doctors]);

  const servicesByDoctor = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const ds of doctorServices) {
      if (!map.has(ds.doctor_slug)) map.set(ds.doctor_slug, new Set());
      map.get(ds.doctor_slug)!.add(ds.service_slug);
    }
    return map;
  }, [doctorServices]);

  const doctorsByService = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const ds of doctorServices) {
      if (!map.has(ds.service_slug)) map.set(ds.service_slug, new Set());
      map.get(ds.service_slug)!.add(ds.doctor_slug);
    }
    return map;
  }, [doctorServices]);

  const hasActiveGlobalRule = useMemo(
    () => rules.some((r) => r.doctor_slug === null && r.is_active),
    [rules],
  );

  const doctorHasSchedule = useCallback(
    (doctorSlug: string) => {
      const customRules = rules.filter((r) => r.doctor_slug === doctorSlug);
      if (customRules.length > 0) {
        return customRules.some((r) => r.is_active);
      }
      return hasActiveGlobalRule;
    },
    [rules, hasActiveGlobalRule],
  );

  const activeDoctorMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const d of doctors) {
      map.set(d.slug, Boolean(d.is_active));
    }
    return map;
  }, [doctors]);

  const getStaffAccessToken = useCallback(async (): Promise<string> => {
    const {data} = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      throw new Error('Staff session missing or expired. Please sign in again.');
    }
    return token;
  }, []);

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setStaffLookupError('');
    manualSignOutRef.current = false;
    setSigningIn(true);
    try {
      const {data, error} = await supabase.auth.signInWithPassword({
        email: emailInput.trim(),
        password: passwordInput,
      });
      if (error) {
        setAuthError(error.message);
      } else if (data.user) {
        setUser(data.user);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    manualSignOutRef.current = true;
    await supabase.auth.signOut();
    setUser(null);
    setStaffProfile(null);
    setStaffLookupError('');
    setAppointments([]);
  };

  const handleStatusChange = async (id: string, nextStatus: AppointmentStatus) => {
    setFeedback('');
    setErrorBanner('');
    try {
      const token = await getStaffAccessToken();
      await callAdminActionApi(token, {
        action: 'update_appointment_status',
        appointment_id: id,
        status: nextStatus,
      });
      setAppointments((prev) => prev.map((a) => (a.id === id ? {...a, status: nextStatus} : a)));
      setAffectedAppts((prev) => prev.filter((a) => a.id !== id));
      setFeedback(`Updated status to ${nextStatus.replace('_', ' ')}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const handleCreateService = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner('');
    setFeedback('');
    setSavingCatalog(true);
    try {
      const token = await getStaffAccessToken();
      const res = await callAdminActionApi<{
        service: ServiceRow;
        assigned_doctor_slugs?: string[];
      }>(token, {
        action: 'upsert_service',
        mode: 'create',
        category: newSvcCategory,
        title_en: newSvcTitleEn.trim(),
        title_am: newSvcTitleAm.trim(),
        title_om: newSvcTitleOm.trim(),
        summary_en: newSvcSummaryEn.trim(),
        duration_minutes: Math.max(5, Number(newSvcDuration) || 30),
        price: newSvcPrice.trim() === '' ? null : Number(newSvcPrice),
        doctor_slugs: newSvcDoctorSlugs,
      });

      setServices((prev) => [...prev, res.service]);
      if (res.assigned_doctor_slugs && res.assigned_doctor_slugs.length > 0) {
        setDoctorServices((prev) => [
          ...prev,
          ...res.assigned_doctor_slugs!.map((doctor_slug) => ({
            doctor_slug,
            service_slug: res.service.slug,
          })),
        ]);
      }
      setNewSvcTitleEn('');
      setNewSvcTitleAm('');
      setNewSvcTitleOm('');
      setNewSvcDuration(30);
      setNewSvcPrice('');
      setNewSvcSummaryEn('');
      setNewSvcDoctorSlugs([]);
      setShowAddService(false);
      setFeedback(`Added service "${res.service.title_en}" (${res.service.slug}).`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to create service.');
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleSaveService = async (slug: string) => {
    setErrorBanner('');
    setFeedback('');
    setSavingCatalog(true);
    try {
      const token = await getStaffAccessToken();
      const res = await callAdminActionApi<{service: ServiceRow}>(token, {
        action: 'upsert_service',
        mode: 'update',
        slug,
        category: editingSvcCategory,
        title_en: editingSvcTitleEn.trim(),
        title_am: editingSvcTitleAm.trim(),
        title_om: editingSvcTitleOm.trim(),
        summary_en: editingSvcSummaryEn.trim(),
        duration_minutes: Math.max(5, Number(editingSvcDuration) || 30),
        price: editingSvcPrice.trim() === '' ? null : Number(editingSvcPrice),
      });

      setServices((prev) => prev.map((s) => (s.slug === slug ? res.service : s)));
      setEditingServiceSlug(null);
      setFeedback(`Saved changes to "${res.service.title_en}".`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to save service.');
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleToggleService = async (svc: ServiceRow) => {
    setErrorBanner('');
    setFeedback('');
    setBlockingConflict(null);
    const nextActive = !svc.is_active;

    const executeToggle = async () => {
      const token = await getStaffAccessToken();
      await callAdminActionApi(token, {
        action: 'toggle_service',
        slug: svc.slug,
        is_active: nextActive,
      });
      setServices((prev) =>
        prev.map((s) => (s.slug === svc.slug ? {...s, is_active: nextActive} : s)),
      );
      setBlockingConflict(null);
      setFeedback(
        `${svc.title_en} is now ${nextActive ? 'active and visible to patients' : 'blocked from patient booking'}.`,
      );
    };

    try {
      await executeToggle();
    } catch (err) {
      if (err instanceof AdminBlockConflictError) {
        setBlockingConflict({
          targetType: 'service',
          targetLabel: svc.title_en,
          message: err.message,
          affectedAppointments: err.affectedAppointments,
          retryAction: executeToggle,
        });
        return;
      }
      setErrorBanner(err instanceof Error ? err.message : 'Unable to update service status.');
    }
  };

  const handleCreateDoctor = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner('');
    setFeedback('');
    const nameEn = newDocNameEn.trim();
    if (nameEn.length < 2) {
      setErrorBanner('Enter the doctor full name in English.');
      return;
    }
    setSavingCatalog(true);
    try {
      const token = await getStaffAccessToken();
      const res = await callAdminActionApi<{
        doctor: DoctorRow;
        assigned_service_slugs?: string[];
      }>(token, {
        action: 'upsert_doctor',
        mode: 'create',
        full_name_en: nameEn,
        full_name_am: newDocNameAm.trim() || nameEn,
        full_name_om: newDocNameOm.trim() || nameEn,
        role_en: newDocRoleEn.trim() || 'Internal Medicine Specialist',
        specialty_slug: newDocSpecialty || null,
        languages_en: newDocLangs.trim() || 'Amharic · English',
        service_slugs: newDocServices,
      });

      setDoctors((prev) => [...prev, res.doctor]);
      if (res.assigned_service_slugs && res.assigned_service_slugs.length > 0) {
        setDoctorServices((prev) => [
          ...prev,
          ...res.assigned_service_slugs!.map((service_slug) => ({
            doctor_slug: res.doctor.slug,
            service_slug,
          })),
        ]);
      }
      setNewDocNameEn('');
      setNewDocNameAm('');
      setNewDocNameOm('');
      setNewDocSpecialty('');
      setShowAddDoctor(false);
      setFeedback(`Added ${res.doctor.full_name_en} (${res.doctor.slug}).`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to add doctor.');
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleSaveDoctor = async (slug: string) => {
    setErrorBanner('');
    setFeedback('');
    setSavingCatalog(true);
    try {
      const token = await getStaffAccessToken();
      const res = await callAdminActionApi<{doctor: DoctorRow}>(token, {
        action: 'upsert_doctor',
        mode: 'update',
        slug,
        full_name_en: editingDoctorName.trim(),
        full_name_am: editingDoctorNameAm.trim() || editingDoctorName.trim(),
        full_name_om: editingDoctorNameOm.trim() || editingDoctorName.trim(),
        role_en: editingDoctorRole.trim(),
        specialty_slug: editingDoctorSpecialty || null,
        languages_en: editingDoctorLangs.trim(),
      });

      setDoctors((prev) => prev.map((d) => (d.slug === slug ? res.doctor : d)));
      setEditingDoctorSlug(null);
      setFeedback('Physician profile saved.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to update doctor.');
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleToggleDoctorActive = async (doc: DoctorRow) => {
    setErrorBanner('');
    setFeedback('');
    setBlockingConflict(null);
    const nextActive = !doc.is_active;

    const executeToggle = async () => {
      const token = await getStaffAccessToken();
      await callAdminActionApi(token, {
        action: 'toggle_doctor',
        slug: doc.slug,
        is_active: nextActive,
      });
      setDoctors((prev) => prev.map((d) => (d.slug === doc.slug ? {...d, is_active: nextActive} : d)));
      setBlockingConflict(null);
      setFeedback(
        `${doc.full_name_en} is now ${nextActive ? 'active' : 'blocked from new bookings'}.`,
      );
    };

    try {
      await executeToggle();
    } catch (err) {
      if (err instanceof AdminBlockConflictError) {
        setBlockingConflict({
          targetType: 'doctor',
          targetLabel: doc.full_name_en,
          message: err.message,
          affectedAppointments: err.affectedAppointments,
          retryAction: executeToggle,
        });
        return;
      }
      setErrorBanner(err instanceof Error ? err.message : 'Unable to toggle doctor status.');
    }
  };

  const handleSetDoctorService = async (
    doctorSlug: string,
    serviceSlug: string,
    nextAssigned: boolean,
  ) => {
    setErrorBanner('');
    setFeedback('');
    setBlockingConflict(null);

    const executeSet = async () => {
      const token = await getStaffAccessToken();
      await callAdminActionApi(token, {
        action: 'set_doctor_service',
        doctor_slug: doctorSlug,
        service_slug: serviceSlug,
        assigned: nextAssigned,
      });

      setDoctorServices((prev) => {
        const filtered = prev.filter(
          (ds) => !(ds.doctor_slug === doctorSlug && ds.service_slug === serviceSlug),
        );
        return nextAssigned ? [...filtered, {doctor_slug: doctorSlug, service_slug: serviceSlug}] : filtered;
      });
      setBlockingConflict(null);
      const docLabel = doctorNameBySlug.get(doctorSlug) || doctorSlug;
      setFeedback(
        nextAssigned
          ? `Assigned ${serviceSlug} to ${docLabel}.`
          : `Removed ${serviceSlug} from ${docLabel}.`,
      );
    };

    try {
      await executeSet();
    } catch (err) {
      if (err instanceof AdminBlockConflictError) {
        setBlockingConflict({
          targetType: 'assignment',
          targetLabel: `${doctorNameBySlug.get(doctorSlug) || doctorSlug} · ${serviceSlug}`,
          message: err.message,
          affectedAppointments: err.affectedAppointments,
          retryAction: executeSet,
        });
        return;
      }
      setErrorBanner(err instanceof Error ? err.message : 'Unable to update assignment.');
    }
  };

  const handleReassignConflictAppointment = async (appt: AffectedAppointmentItem) => {
    setErrorBanner('');
    setFeedback('');
    setResolvingConflictId(appt.id);
    try {
      const token = await getStaffAccessToken();
      const result = await reassignAppointmentStaffApi(token, appt.id);
      const nextDocSlug = result.appointment.doctor_slug;

      setAppointments((prev) =>
        prev.map((a) => (a.id === appt.id ? {...a, doctor_slug: nextDocSlug} : a)),
      );
      setBlockingConflict((prev) =>
        prev
          ? {
              ...prev,
              affectedAppointments: prev.affectedAppointments.filter((a) => a.id !== appt.id),
            }
          : null,
      );
      setFeedback(
        `Reassigned ${appt.reference_code} to ${result.assigned_doctor_name}. ${
          result.notified ? 'Telegram notification sent.' : 'No Telegram linked — notify by phone.'
        }`,
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'No free qualified doctor available for this slot — cancel & notify instead.',
      );
    } finally {
      setResolvingConflictId(null);
    }
  };

  const handleCancelConflictAppointment = async (appt: AffectedAppointmentItem) => {
    setErrorBanner('');
    setFeedback('');
    setResolvingConflictId(appt.id);
    try {
      const token = await getStaffAccessToken();
      const res = await callAdminActionApi<{notified: boolean}>(token, {
        action: 'cancel_and_notify',
        appointment_id: appt.id,
        reason: `Schedule / catalog update (${blockingConflict?.targetLabel || 'clinic update'})`,
      });
      setAppointments((prev) =>
        prev.map((a) => (a.id === appt.id ? {...a, status: 'cancelled'} : a)),
      );
      setBlockingConflict((prev) =>
        prev
          ? {
              ...prev,
              affectedAppointments: prev.affectedAppointments.filter((a) => a.id !== appt.id),
            }
          : null,
      );
      setFeedback(
        `Cancelled ${appt.reference_code}. ${
          res.notified
            ? 'Cancellation message sent on Telegram.'
            : 'No Telegram chat linked — notify patient by phone.'
        }`,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to cancel appointment.');
    } finally {
      setResolvingConflictId(null);
    }
  };

  const handleAddRule = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner('');
    setFeedback('');
    if (newRuleEnd <= newRuleStart) {
      setErrorBanner('End time must be after start time.');
      return;
    }

    const docSlug = scheduleScopeDoctor === 'global' ? null : scheduleScopeDoctor;
    const {data, error} = await supabase
      .from('clinic_availability_rules')
      .insert({
        doctor_slug: docSlug,
        weekday: newRuleWeekday,
        start_time: `${newRuleStart}:00`,
        end_time: `${newRuleEnd}:00`,
        slot_minutes: Math.max(15, Number(newRuleSlotMins) || 30),
        is_active: true,
      })
      .select('id, doctor_slug, weekday, start_time, end_time, slot_minutes, is_active')
      .single();

    if (error) {
      setErrorBanner(error.message);
      return;
    }
    setRules((prev) =>
      [...prev, data as AvailabilityRuleRow].sort((a, b) => a.weekday - b.weekday),
    );
    setFeedback('Weekly schedule rule added.');
  };

  const handleToggleRule = async (rule: AvailabilityRuleRow) => {
    const {error} = await supabase
      .from('clinic_availability_rules')
      .update({is_active: !rule.is_active})
      .eq('id', rule.id);
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    setRules((prev) =>
      prev.map((r) => (r.id === rule.id ? {...r, is_active: !rule.is_active} : r)),
    );
  };

  const handleDeleteRule = async (ruleId: number) => {
    const {error} = await supabase.from('clinic_availability_rules').delete().eq('id', ruleId);
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    setRules((prev) => prev.filter((r) => r.id !== ruleId));
    setFeedback('Schedule rule removed.');
  };

  const handleAddBreak = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner('');
    setFeedback('');
    if (newBreakEnd <= newBreakStart) {
      setErrorBanner('Break end time must be after start time.');
      return;
    }
    const docSlug = newBreakDoctor === 'global' ? null : newBreakDoctor;
    const {data, error} = await supabase
      .from('clinic_doctor_breaks')
      .insert({
        doctor_slug: docSlug,
        weekday: newBreakWeekday,
        start_time: `${newBreakStart}:00`,
        end_time: `${newBreakEnd}:00`,
        label: newBreakLabel.trim() || 'Break',
        is_active: true,
      })
      .select('*')
      .single();
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    setBreaks((prev) => [...prev, data as DoctorBreakRow].sort((a, b) => a.weekday - b.weekday));
    setFeedback('Weekly break added.');
  };

  const handleDeleteBreak = async (id: number) => {
    const {error} = await supabase.from('clinic_doctor_breaks').delete().eq('id', id);
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    setBreaks((prev) => prev.filter((b) => b.id !== id));
  };

  const handleAddTimeOff = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner('');
    setFeedback('');
    if (!newOffDoctor || !newOffDate) return;
    if (!newOffFullDay && newOffEnd <= newOffStart) {
      setErrorBanner('Time-off end time must be after start time.');
      return;
    }

    const {data: insertedOff, error} = await supabase
      .from('clinic_doctor_time_off')
      .insert({
        doctor_slug: newOffDoctor,
        off_date: newOffDate,
        start_time: newOffFullDay ? null : `${newOffStart}:00`,
        end_time: newOffFullDay ? null : `${newOffEnd}:00`,
        reason: newOffReason.trim() || 'Time Off',
      })
      .select('*')
      .single();

    if (error) {
      setErrorBanner(error.message);
      return;
    }

    setTimeOffList((prev) =>
      [...prev, insertedOff as DoctorTimeOffRow].sort((a, b) =>
        a.off_date.localeCompare(b.off_date),
      ),
    );

    // Detect overlapping active appointments for this doctor on off_date
    const {data: dayAppts} = await supabase
      .from('clinic_appointments')
      .select('*')
      .eq('doctor_slug', newOffDoctor)
      .eq('appointment_date', newOffDate)
      .in('status', ACTIVE_BOOKING_STATUSES);

    const offStartMin = newOffFullDay ? 0 : timeToMinutes(newOffStart);
    const offEndMin = newOffFullDay ? 24 * 60 : timeToMinutes(newOffEnd);

    const overlapping = ((dayAppts || []) as AppointmentRow[]).filter((appt) => {
      if (newOffFullDay) return true;
      const aStart = timeToMinutes(appt.start_time);
      const aEnd = Math.max(aStart + 30, timeToMinutes(appt.end_time));
      return aStart < offEndMin && aEnd > offStartMin;
    });

    setAffectedAppts(overlapping);
    if (overlapping.length > 0) {
      setFeedback(
        `Time off saved. Found ${overlapping.length} overlapping appointment(s) below ready for reassignment.`,
      );
    } else {
      setFeedback('Doctor time off added with no conflicting appointments.');
    }
  };

  const handleDeleteTimeOff = async (id: number) => {
    const {error} = await supabase.from('clinic_doctor_time_off').delete().eq('id', id);
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    setTimeOffList((prev) => prev.filter((item) => item.id !== id));
  };

  const handleReassignAffected = async (appt: AppointmentRow) => {
    setErrorBanner('');
    setFeedback('');
    setReassigningId(appt.id);
    try {
      const {data: sessionData} = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) {
        throw new Error('Staff session token missing. Please sign in again.');
      }

      const result = await reassignAppointmentStaffApi(accessToken, appt.id);
      const nextDocSlug = result.appointment.doctor_slug;

      setAppointments((prev) =>
        prev.map((a) => (a.id === appt.id ? {...a, doctor_slug: nextDocSlug} : a)),
      );
      setAffectedAppts((prev) => prev.filter((a) => a.id !== appt.id));
      setFeedback(
        `Reassigned ${appt.reference_code} to ${result.assigned_doctor_name}. ${
          result.notified
            ? 'Telegram confirmation sent to patient.'
            : 'No Telegram chat linked — please notify patient by phone.'
        }`,
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'No free qualified doctor available to reassign this slot.',
      );
    } finally {
      setReassigningId(null);
    }
  };

  const handleAddClosedDate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newClosedDate) return;
    const {data, error} = await supabase
      .from('clinic_closed_dates')
      .upsert({
        date: newClosedDate,
        reason: newClosedReason.trim() || 'Clinic Holiday / Closed',
        is_closed: true,
      })
      .select('*')
      .single();
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    setClosedDates((prev) =>
      [...prev.filter((d) => d.date !== newClosedDate), data as ClosedDateRow].sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    );
    setNewClosedDate('');
    setFeedback('Closed date added.');
  };

  const handleDeleteClosedDate = async (date: string) => {
    const {error} = await supabase.from('clinic_closed_dates').delete().eq('date', date);
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    setClosedDates((prev) => prev.filter((d) => d.date !== date));
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner('');
    setFeedback('');
    setSavingSettings(true);
    try {
      const {error} = await supabase.from('clinic_settings').upsert({
        id: 1,
        assignment_strategy: settings.assignment_strategy,
        min_notice_minutes: Math.max(0, Number(settings.min_notice_minutes) || 0),
        cancel_cutoff_minutes: Math.max(0, Number(settings.cancel_cutoff_minutes) || 0),
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      setFeedback('Booking & assignment settings saved.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const scopedRules = useMemo(() => {
    if (scheduleScopeDoctor === 'global') {
      return rules.filter((r) => r.doctor_slug === null);
    }
    return rules.filter((r) => r.doctor_slug === scheduleScopeDoctor);
  }, [rules, scheduleScopeDoctor]);

  const filteredAppointments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appointments.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (dateFilter && a.appointment_date !== dateFilter) return false;
      if (q) {
        const docName = a.doctor_slug ? doctorNameBySlug.get(a.doctor_slug) || a.doctor_slug : '';
        const hay = `${a.reference_code} ${a.patient_name} ${a.patient_phone} ${
          a.service_slug || ''
        } ${a.specialty_slug || ''} ${docName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [appointments, searchQuery, statusFilter, dateFilter, doctorNameBySlug]);

  const handleExportCsv = () => {
    const headers = [
      'Reference',
      'Date',
      'Time',
      'Patient',
      'Phone',
      'Service',
      'Specialty',
      'Doctor',
      'Status',
      'Source',
    ];
    const rows = filteredAppointments.map((a) =>
      [
        a.reference_code,
        a.appointment_date,
        a.start_time.slice(0, 5),
        a.patient_name,
        a.patient_phone,
        a.service_slug || a.booking_type,
        a.specialty_slug || '',
        a.doctor_slug ? doctorNameBySlug.get(a.doctor_slug) || a.doctor_slug : 'Unassigned',
        a.status,
        a.source,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cosmopolitan-appointments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const kpis = useMemo(() => {
    const todayIso = addisTodayIso();
    return {
      total: appointments.length,
      pending: appointments.filter((a) => a.status === 'pending').length,
      confirmed: appointments.filter(
        (a) => a.status === 'confirmed' || a.status === 'checked_in',
      ).length,
      today: appointments.filter((a) => a.appointment_date === todayIso).length,
    };
  }, [appointments]);

  const serviceChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const a of appointments) {
      const key = a.service_slug || a.booking_type || 'consultation';
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts).map(([name, count]) => ({name, count}));
  }, [appointments]);

  const trendChartData = useMemo(() => {
    const days: {date: string; bookings: number}[] = [];
    for (let offset = -3; offset <= 3; offset++) {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      const iso = d.toISOString().slice(0, 10);
      days.push({
        date: iso.slice(5),
        bookings: appointments.filter((a) => a.appointment_date === iso).length,
      });
    }
    return days;
  }, [appointments]);

  const statusChartData = useMemo(() => {
    const statuses: AppointmentStatus[] = [
      'pending',
      'confirmed',
      'checked_in',
      'completed',
      'cancelled',
      'no_show',
    ];
    return statuses
      .map((s) => ({
        name: s,
        value: appointments.filter((a) => a.status === s).length,
        color: STATUS_COLORS[s],
      }))
      .filter((item) => item.value > 0);
  }, [appointments]);

  if (!isSupabaseClientConfigured) {
    return (
      <div className="min-h-screen bg-[#F4F7FA] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-[#DCE7F3] max-w-lg w-full p-8 space-y-4">
          <div className="flex items-center gap-3">
            <Lock className="w-6 h-6 text-[#1172B0]" aria-hidden="true" />
            <h1 className="text-xl font-bold text-[#0F2544]">Staff Portal Configuration Needed</h1>
          </div>
          <p className="text-sm text-[#575758] leading-relaxed">
            Set <code className="bg-[#F4F7FA] px-1.5 py-0.5 rounded">VITE_SUPABASE_URL</code> and{' '}
            <code className="bg-[#F4F7FA] px-1.5 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code> in
            Vercel Environment Variables and redeploy to activate Supabase Auth login.
          </p>
          <Link
            to="/"
            className="inline-block px-4 py-2 rounded-xl bg-[#1172B0] text-white text-sm font-semibold"
          >
            Back to Clinic Website
          </Link>
        </div>
      </div>
    );
  }

  if (authLoading || (user && staffLoading && !staffProfile)) {
    return (
      <div className="min-h-screen bg-[#F4F7FA] flex items-center justify-center text-sm text-[#575758]">
        Checking staff session...
      </div>
    );
  }

  if (!user || !staffProfile) {
    return (
      <div className="min-h-screen bg-[#F4F7FA] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-[#DCE7F3] max-w-md w-full p-7 sm:p-8 shadow-sm space-y-6">
          <div className="space-y-2">
            <ClinicLogo className="h-9 w-auto object-contain" />
            <h1 className="text-xl font-bold text-[#0F2544] pt-2">
              Cosmopolitan Reception & Admin Portal
            </h1>
            <p className="text-xs text-[#575758]">
              Sign in with your Supabase staff account to manage clinic appointments, doctors,
              schedules, and analytics.
            </p>
          </div>

          {user && staffLookupError && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-xs text-red-800 space-y-2">
              <p className="font-semibold">Unable to verify staff permissions: {staffLookupError}</p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setStaffRefreshTick((n) => n + 1)}
                  className="px-3 py-1.5 rounded-lg bg-red-700 text-white font-semibold cursor-pointer"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="underline font-semibold cursor-pointer"
                >
                  Sign out
                </button>
              </div>
            </div>
          )}

          {user && !staffProfile && !staffLookupError && (() => {
            const staffSql = `INSERT INTO public.clinic_staff_users (user_id, email, full_name, role)\nVALUES ('${user.id}', '${user.email}', 'Clinic Admin', 'admin')\nON CONFLICT (user_id) DO NOTHING;`;
            return (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 space-y-2.5">
                <p className="font-semibold">
                  Signed in as {user.email}, but not registered in clinic_staff_users.
                </p>
                <p>Run this SQL in Supabase SQL Editor to grant staff access:</p>
                <pre className="bg-white border border-amber-200 rounded p-2.5 whitespace-pre-wrap break-all text-[11px] leading-relaxed">
                  {staffSql}
                </pre>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(staffSql).then(() => {
                        setCopiedSql(true);
                        setTimeout(() => setCopiedSql(false), 2000);
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-900 text-white font-semibold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copiedSql ? 'Copied!' : 'Copy SQL'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStaffRefreshTick((n) => n + 1)}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 font-semibold cursor-pointer"
                  >
                    Re-check Access
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="underline font-semibold cursor-pointer"
                  >
                    Sign out
                  </button>
                </div>
              </div>
            );
          })()}

          {authError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{authError}</span>
            </div>
          )}

          {!user && (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-email"
                  className="block text-xs font-semibold text-[#0F2544] mb-1.5"
                >
                  Staff Email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="reception@cosmopolitanclinic.et"
                  className="w-full rounded-xl border border-[#DCE7F3] px-3.5 py-2.5 text-sm text-[#0F2544]"
                />
              </div>
              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-semibold text-[#0F2544] mb-1.5"
                >
                  Password
                </label>
                <input
                  id="admin-password"
                  type="password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full rounded-xl border border-[#DCE7F3] px-3.5 py-2.5 text-sm text-[#0F2544]"
                />
              </div>
              <button
                type="submit"
                disabled={signingIn}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {signingIn ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-[#DCE7F3] text-xs text-[#575758]">
            <Link to="/" className="text-[#1172B0] font-semibold hover:underline">
              ← Back to Clinic Website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F7FA] dark:bg-[#0B1220] text-[#0F2544] dark:text-[#F1F5F9] transition-colors">
      <header className="sticky top-0 z-30 bg-white dark:bg-[#131F33] border-b border-[#DCE7F3] dark:border-[#24344D]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <ClinicLogo variant={darkMode ? 'dark' : 'light'} className="h-8 w-auto object-contain" />
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">Reception Portal</p>
              <p className="text-[11px] text-[#575758] dark:text-[#94A3B8] truncate">
                {staffProfile.full_name} · {staffProfile.role}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAllData()}
              disabled={dataLoading}
              aria-label="Refresh data"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] text-xs font-semibold hover:border-[#1172B0] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="Toggle dark mode"
              className="p-2 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              to="/"
              className="hidden md:inline-flex px-3 py-2 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] text-xs font-semibold hover:border-[#1172B0]"
            >
              Public Site
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F2544] dark:bg-[#1172B0] text-white text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 border-t border-[#DCE7F3]/70 dark:border-[#24344D] flex items-center gap-1 overflow-x-auto">
          {(
            [
              {id: 'overview', label: 'Overview & Analytics', icon: BarChart3},
              {id: 'appointments', label: 'Appointments', icon: CalendarDays},
              {id: 'catalog', label: 'Services & Doctors', icon: Stethoscope},
              {id: 'schedule', label: 'Schedules, Time Off & Settings', icon: Settings},
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-[#1172B0] text-[#1172B0] dark:text-[#60A5FA]'
                    : 'border-transparent text-[#575758] dark:text-[#94A3B8] hover:text-[#0F2544] dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {errorBanner && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-4 py-3 text-xs font-medium text-red-800 dark:text-red-300"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{errorBanner}</span>
            </div>
            <button type="button" onClick={() => setErrorBanner('')} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {feedback && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[#EAF3FA] dark:bg-[#1A2942] border border-[#DCE7F3] dark:border-[#24344D] px-4 py-3 text-xs font-medium text-[#145596] dark:text-[#93C5FD]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{feedback}</span>
            </div>
            <button type="button" onClick={() => setFeedback('')} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {label: 'Total Appointments', value: kpis.total},
                {label: 'Legacy Pending', value: kpis.pending},
                {label: 'Confirmed / Checked In', value: kpis.confirmed},
                {label: 'Scheduled Today', value: kpis.today},
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-5"
                >
                  <p className="text-xs font-medium text-[#575758] dark:text-[#94A3B8]">
                    {card.label}
                  </p>
                  <p className="text-3xl font-bold mt-2 tabular-nums">{card.value}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-5">
                <h2 className="text-sm font-bold mb-4">Bookings by Service</h2>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={serviceChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94A3B830" />
                      <XAxis dataKey="name" tick={{fontSize: 11, fill: '#64748B'}} />
                      <YAxis allowDecimals={false} tick={{fontSize: 11, fill: '#64748B'}} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#1172B0" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-5">
                <h2 className="text-sm font-bold mb-4">7-Day Visit Volume</h2>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94A3B830" />
                      <XAxis dataKey="date" tick={{fontSize: 11, fill: '#64748B'}} />
                      <YAxis allowDecimals={false} tick={{fontSize: 11, fill: '#64748B'}} />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="bookings"
                        stroke="#1172B0"
                        strokeWidth={2.5}
                        dot={{r: 4, fill: '#1172B0'}}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-5">
                <h2 className="text-sm font-bold mb-4">Status Breakdown</h2>
                <div className="h-60">
                  {statusChartData.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-[#575758] dark:text-[#94A3B8]">
                      No appointment records yet.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={statusChartData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={45}
                          outerRadius={75}
                          paddingAngle={3}
                        >
                          {statusChartData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'appointments' && (
          <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[200px]">
                  <Search
                    className="w-4 h-4 text-[#575758] dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search reference, patient, phone, or doctor..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] text-sm"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-sm"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending (Legacy)</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="checked_in">Checked In</option>
                  <option value="completed">Completed</option>
                  <option value="no_show">No Show</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-sm tabular-nums"
                />
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Export CSV ({filteredAppointments.length})</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#DCE7F3] dark:border-[#24344D] text-[#575758] dark:text-[#94A3B8]">
                    <th className="py-3 pr-4 font-semibold">Ref</th>
                    <th className="py-3 pr-4 font-semibold">Date & Time</th>
                    <th className="py-3 pr-4 font-semibold">Patient</th>
                    <th className="py-3 pr-4 font-semibold">Service / Clinic</th>
                    <th className="py-3 pr-4 font-semibold">Assigned Doctor</th>
                    <th className="py-3 pr-4 font-semibold">Status</th>
                    <th className="py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE7F3]/70 dark:divide-[#24344D]">
                  {filteredAppointments.map((appt) => (
                    <tr key={appt.id} className="hover:bg-[#F4F7FA]/60 dark:hover:bg-[#1A2942]/60">
                      <td className="py-3 pr-4 font-bold tabular-nums whitespace-nowrap">
                        {appt.reference_code}
                      </td>
                      <td className="py-3 pr-4 tabular-nums whitespace-nowrap">
                        {appt.appointment_date} · {appt.start_time.slice(0, 5)}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-semibold">{appt.patient_name}</div>
                        <div className="text-xs text-[#575758] dark:text-[#94A3B8] tabular-nums">
                          {appt.patient_phone}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <div>{appt.specialty_slug || appt.service_slug || appt.booking_type}</div>
                        {appt.notes && (
                          <div className="text-xs text-[#575758] dark:text-[#94A3B8] max-w-xs truncate">
                            {appt.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        {appt.doctor_slug ? (
                          <span className="font-medium">
                            {doctorNameBySlug.get(appt.doctor_slug) || appt.doctor_slug}
                          </span>
                        ) : (
                          <span className="text-xs text-[#575758] dark:text-[#94A3B8]">
                            Unassigned
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span
                          className="font-semibold uppercase text-xs"
                          style={{color: STATUS_COLORS[appt.status]}}
                        >
                          {appt.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {appt.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(appt.id, 'confirmed')}
                              className="px-2.5 py-1 rounded-lg bg-[#1172B0] text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirm
                            </button>
                          )}
                          {(appt.status === 'pending' || appt.status === 'confirmed') && (
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(appt.id, 'checked_in')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              <UserCheck className="w-3 h-3" aria-hidden="true" />
                              <span>Check In</span>
                            </button>
                          )}
                          {(appt.status === 'pending' ||
                            appt.status === 'confirmed' ||
                            appt.status === 'checked_in') && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleStatusChange(appt.id, 'completed')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                              >
                                Complete
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleStatusChange(appt.id, 'no_show')}
                                className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[#575758] dark:text-[#CBD5E1] text-xs font-semibold cursor-pointer"
                              >
                                No Show
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleStatusChange(appt.id, 'cancelled')}
                                className="px-2.5 py-1 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredAppointments.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-8 text-center text-xs text-[#575758] dark:text-[#94A3B8]"
                      >
                        No appointments match the current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'catalog' && (
          <div className="space-y-6">
            {blockingConflict && (
              <div
                role="alert"
                className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-amber-950 dark:text-amber-200">
                        Action Blocked — {blockingConflict.affectedAppointments.length} Upcoming
                        Appointment(s) Affected ({blockingConflict.targetLabel})
                      </p>
                      <p className="text-xs text-amber-900 dark:text-amber-300">
                        {blockingConflict.message}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBlockingConflict(null)}
                    aria-label="Dismiss conflict alert"
                    className="p-1 text-amber-900 dark:text-amber-300 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {blockingConflict.affectedAppointments.length > 0 ? (
                  <div className="space-y-2">
                    {blockingConflict.affectedAppointments.map((appt) => (
                      <div
                        key={appt.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#131F33] border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-xs"
                      >
                        <div className="space-y-0.5">
                          <p className="font-bold tabular-nums">
                            {appt.reference_code} · {appt.appointment_date}{' '}
                            {String(appt.start_time).slice(0, 5)} · {appt.patient_name}
                          </p>
                          <p className="text-[#575758] dark:text-[#94A3B8] tabular-nums">
                            {appt.patient_phone} · {appt.service_slug || appt.specialty_slug || 'visit'} ·{' '}
                            {appt.status}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {blockingConflict.targetType !== 'service' && (
                            <button
                              type="button"
                              disabled={resolvingConflictId === appt.id}
                              onClick={() => void handleReassignConflictAppointment(appt)}
                              className="px-3 py-1.5 rounded-lg bg-[#1172B0] hover:bg-[#0D5D91] text-white font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {resolvingConflictId === appt.id ? 'Working...' : 'Reassign Doctor'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={resolvingConflictId === appt.id}
                            onClick={() => void handleCancelConflictAppointment(appt)}
                            className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Cancel & Notify Patient
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                      All conflicting appointments resolved. Click to complete your change now.
                    </span>
                    <button
                      type="button"
                      onClick={() => void blockingConflict.retryAction()}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
                    >
                      Complete Action Now
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* LEFT COLUMN: CLINICAL SERVICES */}
              <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold">Clinical Services</h2>
                    <p className="text-xs text-[#575758] dark:text-[#94A3B8]">
                      Services with 0 active assigned doctors or blocked status are hidden from
                      patients.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddService((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Service</span>
                  </button>
                </div>

                {showAddService && (
                  <form
                    onSubmit={handleCreateService}
                    className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-[#F4F7FA] dark:bg-[#1A2942] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold">New Clinical Service</p>
                      {newSvcTitleEn.trim() && (
                        <span className="text-[11px] text-[#575758] dark:text-[#94A3B8]">
                          Slug: <code>{slugPreview(newSvcTitleEn, 'service')}</code>
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        required
                        value={newSvcTitleEn}
                        onChange={(e) => setNewSvcTitleEn(e.target.value)}
                        placeholder="Name (English) *"
                        className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={newSvcTitleAm}
                        onChange={(e) => setNewSvcTitleAm(e.target.value)}
                        placeholder="Name (Amharic)"
                        className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={newSvcTitleOm}
                        onChange={(e) => setNewSvcTitleOm(e.target.value)}
                        placeholder="Name (Oromo)"
                        className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <select
                        value={newSvcCategory}
                        onChange={(e) =>
                          setNewSvcCategory(
                            e.target.value as 'consultation' | 'lab' | 'visa' | 'imaging',
                          )
                        }
                        className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs"
                      >
                        <option value="consultation">Consultation</option>
                        <option value="lab">Laboratory</option>
                        <option value="visa">Visa Medical</option>
                        <option value="imaging">Imaging / Ultrasound</option>
                      </select>
                      <input
                        type="number"
                        min={5}
                        max={240}
                        step={5}
                        required
                        value={newSvcDuration}
                        onChange={(e) => setNewSvcDuration(Number(e.target.value))}
                        placeholder="Duration (mins) *"
                        className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={newSvcPrice}
                        onChange={(e) => setNewSvcPrice(e.target.value)}
                        placeholder="Price ETB (optional)"
                        className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs tabular-nums"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={newSvcSummaryEn}
                      onChange={(e) => setNewSvcSummaryEn(e.target.value)}
                      placeholder="Short patient description (optional)"
                      className="w-full rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs"
                    />
                    <div>
                      <p className="text-[11px] font-semibold mb-1.5">Assign Qualified Doctors:</p>
                      <div className="flex flex-wrap gap-3">
                        {doctors.map((doc) => {
                          const checked = newSvcDoctorSlugs.includes(doc.slug);
                          return (
                            <label
                              key={doc.slug}
                              className="inline-flex items-center gap-1.5 text-xs cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setNewSvcDoctorSlugs((prev) => [...prev, doc.slug]);
                                  } else {
                                    setNewSvcDoctorSlugs((prev) =>
                                      prev.filter((d) => d !== doc.slug),
                                    );
                                  }
                                }}
                                className="rounded border-[#DCE7F3] text-[#1172B0]"
                              />
                              <span>{doc.full_name_en}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={savingCatalog}
                        className="px-3.5 py-1.5 rounded-lg bg-[#1172B0] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {savingCatalog ? 'Saving...' : 'Create Service'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAddService(false)}
                        className="px-3 py-1.5 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                <div className="space-y-3">
                  {services.map((svc) => {
                    const assignedDocSet = doctorsByService.get(svc.slug) || new Set<string>();
                    const bookableDocCount = Array.from(assignedDocSet).filter(
                      (docSlug) => activeDoctorMap.get(docSlug) && doctorHasSchedule(docSlug),
                    ).length;

                    return (
                      <div
                        key={svc.slug}
                        className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] p-4 space-y-3"
                      >
                        {editingServiceSlug === svc.slug ? (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="text"
                                value={editingSvcTitleEn}
                                onChange={(e) => setEditingSvcTitleEn(e.target.value)}
                                placeholder="English Name *"
                                className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2.5 py-1.5 text-xs"
                              />
                              <input
                                type="text"
                                value={editingSvcTitleAm}
                                onChange={(e) => setEditingSvcTitleAm(e.target.value)}
                                placeholder="Amharic Name"
                                className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2.5 py-1.5 text-xs"
                              />
                              <input
                                type="text"
                                value={editingSvcTitleOm}
                                onChange={(e) => setEditingSvcTitleOm(e.target.value)}
                                placeholder="Oromo Name"
                                className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2.5 py-1.5 text-xs"
                              />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <select
                                value={editingSvcCategory}
                                onChange={(e) =>
                                  setEditingSvcCategory(
                                    e.target.value as 'consultation' | 'lab' | 'visa' | 'imaging',
                                  )
                                }
                                className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2.5 py-1.5 text-xs"
                              >
                                <option value="consultation">Consultation</option>
                                <option value="lab">Laboratory</option>
                                <option value="visa">Visa Medical</option>
                                <option value="imaging">Imaging / Ultrasound</option>
                              </select>
                              <input
                                type="number"
                                min={5}
                                max={240}
                                value={editingSvcDuration}
                                onChange={(e) => setEditingSvcDuration(Number(e.target.value))}
                                placeholder="Minutes"
                                className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2.5 py-1.5 text-xs tabular-nums"
                              />
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={editingSvcPrice}
                                onChange={(e) => setEditingSvcPrice(e.target.value)}
                                placeholder="Price ETB"
                                className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2.5 py-1.5 text-xs tabular-nums"
                              />
                            </div>
                            <textarea
                              rows={2}
                              value={editingSvcSummaryEn}
                              onChange={(e) => setEditingSvcSummaryEn(e.target.value)}
                              placeholder="Service description"
                              className="w-full rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2.5 py-1.5 text-xs"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={savingCatalog}
                                onClick={() => void handleSaveService(svc.slug)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1172B0] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Save</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingServiceSlug(null)}
                                className="px-3 py-1.5 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] text-xs cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-bold">{svc.title_en}</p>
                                {bookableDocCount === 0 && (
                                  <span className="inline-flex items-center gap-1 rounded bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                    <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                    No bookable doctor
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#575758] dark:text-[#94A3B8] tabular-nums">
                                {svc.category} · {svc.duration_minutes} mins
                                {svc.price !== null && svc.price !== undefined
                                  ? ` · ${svc.price} ETB`
                                  : ''}{' '}
                                · {assignedDocSet.size}{' '}
                                {assignedDocSet.size === 1 ? 'doctor' : 'doctors'} assigned
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleToggleService(svc)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                                  svc.is_active
                                    ? 'bg-[#EAF3FA] dark:bg-[#1A2942] text-[#1172B0] dark:text-[#60A5FA]'
                                    : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                                }`}
                              >
                                {svc.is_active ? 'Active' : 'Blocked'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingServiceSlug(svc.slug);
                                  setEditingSvcTitleEn(svc.title_en);
                                  setEditingSvcTitleAm(svc.title_am || '');
                                  setEditingSvcTitleOm(svc.title_om || '');
                                  setEditingSvcCategory(
                                    (['consultation', 'lab', 'visa', 'imaging'].includes(svc.category)
                                      ? svc.category
                                      : 'consultation') as
                                      | 'consultation'
                                      | 'lab'
                                      | 'visa'
                                      | 'imaging',
                                  );
                                  setEditingSvcDuration(svc.duration_minutes);
                                  setEditingSvcPrice(
                                    svc.price !== null && svc.price !== undefined
                                      ? String(svc.price)
                                      : '',
                                  );
                                  setEditingSvcSummaryEn(svc.summary_en || '');
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] text-xs font-semibold hover:border-[#1172B0] cursor-pointer"
                              >
                                Edit
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="pt-2 border-t border-[#DCE7F3]/70 dark:border-[#24344D]">
                          <p className="text-[11px] font-semibold text-[#575758] dark:text-[#94A3B8] mb-1.5">
                            Assigned Doctors ({assignedDocSet.size}):
                          </p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                            {doctors.map((doc) => {
                              const checked = assignedDocSet.has(doc.slug);
                              return (
                                <label
                                  key={doc.slug}
                                  className="inline-flex items-center gap-1.5 text-xs cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      void handleSetDoctorService(doc.slug, svc.slug, !checked)
                                    }
                                    className="rounded border-[#DCE7F3] text-[#1172B0]"
                                  />
                                  <span className={!doc.is_active ? 'line-through opacity-60' : ''}>
                                    {doc.full_name_en}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* RIGHT COLUMN: DOCTORS & SERVICE ASSIGNMENTS */}
              <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-6 space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold">Doctors & Service Assignments</h2>
                    <p className="text-xs text-[#575758] dark:text-[#94A3B8]">
                      A doctor is bookable online only when active, scheduled, and assigned to at
                      least one service.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddDoctor((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Doctor</span>
                  </button>
                </div>

                {showAddDoctor && (
                  <form
                    onSubmit={handleCreateDoctor}
                    className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-[#F4F7FA] dark:bg-[#1A2942] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold">New Physician Profile</p>
                      {newDocNameEn.trim() && (
                        <span className="text-[11px] text-[#575758] dark:text-[#94A3B8]">
                          Slug: <code>{slugPreview(newDocNameEn, 'physician', 'doc-')}</code>
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        required
                        value={newDocNameEn}
                        onChange={(e) => setNewDocNameEn(e.target.value)}
                        placeholder="Full Name (English) *"
                        className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={newDocNameAm}
                        onChange={(e) => setNewDocNameAm(e.target.value)}
                        placeholder="Full Name (Amharic)"
                        className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={newDocNameOm}
                        onChange={(e) => setNewDocNameOm(e.target.value)}
                        placeholder="Full Name (Oromo)"
                        className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={newDocRoleEn}
                        onChange={(e) => setNewDocRoleEn(e.target.value)}
                        placeholder="Role / Title"
                        className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs"
                      />
                      <select
                        value={newDocSpecialty}
                        onChange={(e) => setNewDocSpecialty(e.target.value)}
                        className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs"
                      >
                        <option value="">General Internal Medicine</option>
                        {SPECIALIST_CLINICS.map((sp) => (
                          <option key={sp.slug} value={sp.slug}>
                            {sp.nameEn}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={newDocLangs}
                        onChange={(e) => setNewDocLangs(e.target.value)}
                        placeholder="Languages (e.g. Amharic · English)"
                        className="sm:col-span-2 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#131F33] px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold mb-1.5">Assign Services:</p>
                      <div className="flex flex-wrap gap-3">
                        {services.map((svc) => {
                          const checked = newDocServices.includes(svc.slug);
                          return (
                            <label
                              key={svc.slug}
                              className="inline-flex items-center gap-1.5 text-xs cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setNewDocServices((prev) => [...prev, svc.slug]);
                                  } else {
                                    setNewDocServices((prev) =>
                                      prev.filter((s) => s !== svc.slug),
                                    );
                                  }
                                }}
                                className="rounded border-[#DCE7F3] text-[#1172B0]"
                              />
                              <span>{svc.title_en}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={savingCatalog}
                        className="px-3.5 py-1.5 rounded-lg bg-[#1172B0] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {savingCatalog ? 'Saving...' : 'Create Doctor'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAddDoctor(false)}
                        className="px-3 py-1.5 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                <div className="space-y-3">
                  {doctors.map((doc) => {
                    const assignedSet = servicesByDoctor.get(doc.slug) || new Set<string>();
                    const hasSched = doctorHasSchedule(doc.slug);

                    return (
                      <div
                        key={doc.slug}
                        className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] p-4 space-y-3"
                      >
                        {editingDoctorSlug === doc.slug ? (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="text"
                                value={editingDoctorName}
                                onChange={(e) => setEditingDoctorName(e.target.value)}
                                placeholder="Name (English)"
                                className="w-full rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-xs"
                              />
                              <input
                                type="text"
                                value={editingDoctorNameAm}
                                onChange={(e) => setEditingDoctorNameAm(e.target.value)}
                                placeholder="Name (Amharic)"
                                className="w-full rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-xs"
                              />
                              <input
                                type="text"
                                value={editingDoctorNameOm}
                                onChange={(e) => setEditingDoctorNameOm(e.target.value)}
                                placeholder="Name (Oromo)"
                                className="w-full rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-xs"
                              />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={editingDoctorRole}
                                onChange={(e) => setEditingDoctorRole(e.target.value)}
                                placeholder="Role / Title"
                                className="w-full rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-xs"
                              />
                              <select
                                value={editingDoctorSpecialty}
                                onChange={(e) => setEditingDoctorSpecialty(e.target.value)}
                                className="w-full rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-xs"
                              >
                                <option value="">General Internal Medicine</option>
                                {SPECIALIST_CLINICS.map((sp) => (
                                  <option key={sp.slug} value={sp.slug}>
                                    {sp.nameEn}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <input
                              type="text"
                              value={editingDoctorLangs}
                              onChange={(e) => setEditingDoctorLangs(e.target.value)}
                              placeholder="Languages"
                              className="w-full rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-xs"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={savingCatalog}
                                onClick={() => void handleSaveDoctor(doc.slug)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1172B0] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Save</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDoctorSlug(null)}
                                className="px-3 py-1.5 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] text-xs cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-sm font-bold">{doc.full_name_en}</p>
                                {assignedSet.size === 0 && (
                                  <span className="inline-flex items-center gap-1 rounded bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                    <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                    No service
                                  </span>
                                )}
                                {!hasSched && (
                                  <span className="inline-flex items-center gap-1 rounded bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                    <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                    No schedule
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#575758] dark:text-[#94A3B8]">
                                {doc.role_en}
                                {doc.specialty_slug ? ` · ${doc.specialty_slug}` : ''} ·{' '}
                                {doc.languages_en}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleToggleDoctorActive(doc)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                                  doc.is_active
                                    ? 'bg-[#EAF3FA] dark:bg-[#1A2942] text-[#1172B0] dark:text-[#60A5FA]'
                                    : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                                }`}
                              >
                                {doc.is_active ? 'Active' : 'Blocked'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDoctorSlug(doc.slug);
                                  setEditingDoctorName(doc.full_name_en);
                                  setEditingDoctorNameAm(doc.full_name_am || '');
                                  setEditingDoctorNameOm(doc.full_name_om || '');
                                  setEditingDoctorRole(doc.role_en);
                                  setEditingDoctorSpecialty(doc.specialty_slug || '');
                                  setEditingDoctorLangs(doc.languages_en);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] text-xs font-semibold hover:border-[#1172B0] cursor-pointer"
                              >
                                Edit
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="pt-2 border-t border-[#DCE7F3]/70 dark:border-[#24344D]">
                          <p className="text-[11px] font-semibold text-[#575758] dark:text-[#94A3B8] mb-1.5">
                            Assigned Services ({assignedSet.size}):
                          </p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                            {services.map((svc) => {
                              const checked = assignedSet.has(svc.slug);
                              return (
                                <label
                                  key={svc.slug}
                                  className="inline-flex items-center gap-1.5 text-xs cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      void handleSetDoctorService(doc.slug, svc.slug, !checked)
                                    }
                                    className="rounded border-[#DCE7F3] text-[#1172B0]"
                                  />
                                  <span className={!svc.is_active ? 'line-through opacity-60' : ''}>
                                    {svc.title_en}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'schedule' && (
          <div className="space-y-6">
            {/* ROW 1: Weekly Hours + Weekly Breaks */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="text-base font-bold">Weekly Working Hours (EAT)</h2>
                  <select
                    value={scheduleScopeDoctor}
                    onChange={(e) => setScheduleScopeDoctor(e.target.value)}
                    className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="global">Global Clinic Hours (Default)</option>
                    {doctors.map((d) => (
                      <option key={d.slug} value={d.slug}>
                        {d.full_name_en}
                      </option>
                    ))}
                  </select>
                </div>

                {scheduleScopeDoctor !== 'global' && scopedRules.length === 0 && (
                  <p className="text-xs text-[#575758] dark:text-[#94A3B8] bg-[#F4F7FA] dark:bg-[#1A2942] rounded-xl p-3">
                    No custom schedule rows for this doctor — currently inheriting Global Clinic
                    Hours. Add a rule below to set a custom schedule.
                  </p>
                )}

                <form onSubmit={handleAddRule} className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <select
                    value={newRuleWeekday}
                    onChange={(e) => setNewRuleWeekday(Number(e.target.value))}
                    className="col-span-2 sm:col-span-1 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2 py-2 text-xs"
                  >
                    {WEEKDAYS.map((day, idx) => (
                      <option key={day} value={idx}>
                        {day.slice(0, 3)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    value={newRuleStart}
                    onChange={(e) => setNewRuleStart(e.target.value)}
                    className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2 py-2 text-xs tabular-nums"
                  />
                  <input
                    type="time"
                    value={newRuleEnd}
                    onChange={(e) => setNewRuleEnd(e.target.value)}
                    className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2 py-2 text-xs tabular-nums"
                  />
                  <select
                    value={newRuleSlotMins}
                    onChange={(e) => setNewRuleSlotMins(Number(e.target.value))}
                    className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2 py-2 text-xs tabular-nums"
                  >
                    <option value={15}>15m</option>
                    <option value={30}>30m</option>
                    <option value={45}>45m</option>
                    <option value={60}>60m</option>
                  </select>
                  <button
                    type="submit"
                    className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[#1172B0] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                </form>

                <div className="space-y-2">
                  {scopedRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE7F3] dark:border-[#24344D] p-3 text-sm tabular-nums"
                    >
                      <div>
                        <p className="font-semibold text-xs sm:text-sm">
                          {WEEKDAYS[rule.weekday] || 'Day'}
                        </p>
                        <p className="text-xs text-[#575758] dark:text-[#94A3B8]">
                          {String(rule.start_time).slice(0, 5)} –{' '}
                          {String(rule.end_time).slice(0, 5)} · {rule.slot_minutes}m step
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleRule(rule)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                            rule.is_active
                              ? 'bg-[#EAF3FA] dark:bg-[#1A2942] text-[#1172B0] dark:text-[#60A5FA]'
                              : 'bg-gray-100 dark:bg-slate-800 text-[#575758] dark:text-[#94A3B8]'
                          }`}
                        >
                          {rule.is_active ? 'Open' : 'Paused'}
                        </button>
                        {rule.doctor_slug !== null && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteRule(rule.id)}
                            aria-label="Delete doctor rule"
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-6 space-y-4">
                <h2 className="text-base font-bold">Weekly Breaks (Lunch / Rounds)</h2>
                <form onSubmit={handleAddBreak} className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                  <select
                    value={newBreakDoctor}
                    onChange={(e) => setNewBreakDoctor(e.target.value)}
                    className="col-span-2 sm:col-span-2 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2 py-2 text-xs"
                  >
                    <option value="global">All Doctors</option>
                    {doctors.map((d) => (
                      <option key={d.slug} value={d.slug}>
                        {d.full_name_en}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newBreakWeekday}
                    onChange={(e) => setNewBreakWeekday(Number(e.target.value))}
                    className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2 py-2 text-xs"
                  >
                    {WEEKDAYS.map((day, idx) => (
                      <option key={day} value={idx}>
                        {day.slice(0, 3)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    value={newBreakStart}
                    onChange={(e) => setNewBreakStart(e.target.value)}
                    className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2 py-2 text-xs tabular-nums"
                  />
                  <input
                    type="time"
                    value={newBreakEnd}
                    onChange={(e) => setNewBreakEnd(e.target.value)}
                    className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2 py-2 text-xs tabular-nums"
                  />
                  <button
                    type="submit"
                    className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[#1172B0] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                  <input
                    type="text"
                    value={newBreakLabel}
                    onChange={(e) => setNewBreakLabel(e.target.value)}
                    placeholder="Break label (e.g. Lunch)"
                    className="col-span-2 sm:col-span-6 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-1.5 text-xs"
                  />
                </form>

                <div className="space-y-2">
                  {breaks.map((br) => (
                    <div
                      key={br.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE7F3] dark:border-[#24344D] p-3 text-xs tabular-nums"
                    >
                      <div>
                        <p className="font-semibold">
                          {WEEKDAYS[br.weekday]} · {String(br.start_time).slice(0, 5)}–
                          {String(br.end_time).slice(0, 5)}
                        </p>
                        <p className="text-[#575758] dark:text-[#94A3B8]">
                          {br.doctor_slug
                            ? doctorNameBySlug.get(br.doctor_slug) || br.doctor_slug
                            : 'All Doctors'}{' '}
                          · {br.label}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBreak(br.id)}
                        aria-label="Delete break"
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  {breaks.length === 0 && (
                    <p className="text-xs text-[#575758] dark:text-[#94A3B8]">
                      No recurring weekly breaks configured.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* ROW 2: Doctor Time Off (+ Affected Appointments Reassignment) & Closed Dates */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-6 space-y-4">
                <h2 className="text-base font-bold">Doctor Time Off (Full Day or Partial)</h2>
                <form onSubmit={handleAddTimeOff} className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select
                      required
                      value={newOffDoctor}
                      onChange={(e) => setNewOffDoctor(e.target.value)}
                      className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-xs"
                    >
                      {doctors.map((d) => (
                        <option key={d.slug} value={d.slug}>
                          {d.full_name_en}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      required
                      value={newOffDate}
                      onChange={(e) => setNewOffDate(e.target.value)}
                      className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newOffFullDay}
                        onChange={(e) => setNewOffFullDay(e.target.checked)}
                        className="rounded border-[#DCE7F3] text-[#1172B0]"
                      />
                      <span>Full Day Off</span>
                    </label>
                    {!newOffFullDay && (
                      <div className="flex items-center gap-2">
                        <input
                          type="time"
                          value={newOffStart}
                          onChange={(e) => setNewOffStart(e.target.value)}
                          className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2.5 py-1.5 text-xs tabular-nums"
                        />
                        <span className="text-xs">to</span>
                        <input
                          type="time"
                          value={newOffEnd}
                          onChange={(e) => setNewOffEnd(e.target.value)}
                          className="rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-2.5 py-1.5 text-xs tabular-nums"
                        />
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newOffReason}
                      onChange={(e) => setNewOffReason(e.target.value)}
                      placeholder="Reason (e.g. Conference / Leave)"
                      className="flex-1 rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Time Off</span>
                    </button>
                  </div>
                </form>

                {affectedAppts.length > 0 && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 p-4 space-y-2.5">
                    <p className="text-xs font-bold text-amber-900 dark:text-amber-300">
                      Overlapping Appointments Affected ({affectedAppts.length})
                    </p>
                    <p className="text-[11px] text-amber-800 dark:text-amber-400">
                      Reassign each appointment to another free qualified doctor (notifies patient on
                      Telegram if connected), or cancel it.
                    </p>
                    <div className="space-y-2">
                      {affectedAppts.map((appt) => (
                        <div
                          key={appt.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#131F33] border border-amber-200 dark:border-amber-800 p-2.5 text-xs"
                        >
                          <div>
                            <span className="font-bold tabular-nums">{appt.reference_code}</span> ·{' '}
                            <span>{appt.patient_name}</span> ({appt.start_time.slice(0, 5)})
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={reassigningId === appt.id}
                              onClick={() => void handleReassignAffected(appt)}
                              className="px-2.5 py-1 rounded-lg bg-[#1172B0] text-white font-semibold cursor-pointer disabled:opacity-60"
                            >
                              {reassigningId === appt.id
                                ? 'Reassigning...'
                                : 'Reassign & Notify'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(appt.id, 'cancelled')}
                              className="px-2 py-1 rounded-lg border border-red-300 text-red-700 font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {timeOffList.map((off) => (
                    <div
                      key={off.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE7F3] dark:border-[#24344D] p-3 text-xs tabular-nums"
                    >
                      <div>
                        <p className="font-bold">
                          {off.off_date} ·{' '}
                          {off.start_time && off.end_time
                            ? `${String(off.start_time).slice(0, 5)}–${String(off.end_time).slice(0, 5)}`
                            : 'Full Day'}
                        </p>
                        <p className="text-[#575758] dark:text-[#94A3B8]">
                          {doctorNameBySlug.get(off.doctor_slug) || off.doctor_slug} · {off.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTimeOff(off.id)}
                        aria-label="Remove time off"
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  {timeOffList.length === 0 && (
                    <p className="text-xs text-[#575758] dark:text-[#94A3B8]">
                      No doctor time-off entries scheduled.
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-6">
                <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-6 space-y-4">
                  <h2 className="text-base font-bold">Holidays & Closed Booking Dates</h2>
                  <form
                    onSubmit={handleAddClosedDate}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                  >
                    <input
                      type="date"
                      required
                      value={newClosedDate}
                      onChange={(e) => setNewClosedDate(e.target.value)}
                      className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-sm tabular-nums"
                    />
                    <input
                      type="text"
                      value={newClosedReason}
                      onChange={(e) => setNewClosedReason(e.target.value)}
                      placeholder="Holiday reason"
                      className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>Block Date</span>
                    </button>
                  </form>

                  <div className="space-y-2">
                    {closedDates.map((d) => (
                      <div
                        key={d.date}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE7F3] dark:border-[#24344D] p-3 text-sm tabular-nums"
                      >
                        <div>
                          <span className="font-bold">{d.date}</span>
                          <span className="text-xs text-[#575758] dark:text-[#94A3B8] ml-2">
                            {d.reason}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteClosedDate(d.date)}
                          aria-label={`Remove closed date ${d.date}`}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    {closedDates.length === 0 && (
                      <p className="text-xs text-[#575758] dark:text-[#94A3B8]">
                        No closed dates scheduled.
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-6 space-y-4">
                  <h2 className="text-base font-bold">Auto-Assignment & Cutoff Settings</h2>
                  <form onSubmit={handleSaveSettings} className="space-y-3.5">
                    <div>
                      <label
                        htmlFor="settings-strategy"
                        className="block text-xs font-semibold mb-1"
                      >
                        Doctor Assignment Strategy
                      </label>
                      <select
                        id="settings-strategy"
                        value={settings.assignment_strategy}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            assignment_strategy: e.target.value as AssignmentStrategy,
                          }))
                        }
                        className="w-full rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-sm"
                      >
                        <option value="least_busy">Least Busy (Fewest bookings today)</option>
                        <option value="round_robin">Round Robin (Rotate across doctors)</option>
                        <option value="earliest_free">Earliest Free (Longest idle window)</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="settings-min-notice"
                          className="block text-xs font-semibold mb-1"
                        >
                          Minimum Notice (mins)
                        </label>
                        <input
                          id="settings-min-notice"
                          type="number"
                          min={0}
                          value={settings.min_notice_minutes}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              min_notice_minutes: Number(e.target.value),
                            }))
                          }
                          className="w-full rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="settings-cancel-cutoff"
                          className="block text-xs font-semibold mb-1"
                        >
                          Cancel Cutoff (mins)
                        </label>
                        <input
                          id="settings-cancel-cutoff"
                          type="number"
                          min={0}
                          value={settings.cancel_cutoff_minutes}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              cancel_cutoff_minutes: Number(e.target.value),
                            }))
                          }
                          className="w-full rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-sm tabular-nums"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="px-5 py-2.5 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {savingSettings ? 'Saving...' : 'Save Settings'}
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
