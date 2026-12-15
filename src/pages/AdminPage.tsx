import type {User} from '@supabase/supabase-js';
import {
  AlertCircle,
  BarChart3,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Stethoscope,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {type FormEvent, useCallback, useEffect, useMemo, useState} from 'react';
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
import {ClinicLogo} from '../components/ClinicLogo';
import {isSupabaseClientConfigured, supabase} from '../lib/supabase';

type AdminTab = 'overview' | 'appointments' | 'catalog' | 'schedule';
type AppointmentStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'no_show';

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
  duration_minutes: number;
  confirm_note: string;
  display_order: number;
  is_active: boolean;
}

interface DoctorRow {
  slug: string;
  full_name_en: string;
  role_en: string;
  specialty_slug: string | null;
  languages_en: string;
  is_placeholder: boolean;
  is_active: boolean;
}

interface AvailabilityRuleRow {
  id: number;
  doctor_slug: string | null;
  weekday: number;
  start_time: string;
  end_time: string;
  slot_minutes: number;
  max_concurrent: number;
  is_active: boolean;
}

interface ClosedDateRow {
  date: string;
  reason: string;
  is_closed: boolean;
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const STATUS_COLORS: Record<AppointmentStatus, string> = {
  pending: '#D97706',
  confirmed: '#1172B0',
  completed: '#15803D',
  cancelled: '#DC2626',
  no_show: '#64748B',
};

function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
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

  const [tab, setTab] = useState<AdminTab>('overview');
  const [dataLoading, setDataLoading] = useState(false);
  const [feedback, setFeedback] = useState('');

  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [doctors, setDoctors] = useState<DoctorRow[]>([]);
  const [rules, setRules] = useState<AvailabilityRuleRow[]>([]);
  const [closedDates, setClosedDates] = useState<ClosedDateRow[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');

  const [newClosedDate, setNewClosedDate] = useState('');
  const [newClosedReason, setNewClosedReason] = useState('Public Holiday / Closed');
  const [editingDoctorSlug, setEditingDoctorSlug] = useState<string | null>(null);
  const [editingDoctorName, setEditingDoctorName] = useState('');
  const [editingDoctorLangs, setEditingDoctorLangs] = useState('');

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
    setFeedback('');
    try {
      const [apptRes, svcRes, docRes, ruleRes, closedRes] = await Promise.all([
        supabase
          .from('clinic_appointments')
          .select('*')
          .order('appointment_date', {ascending: false})
          .order('start_time', {ascending: true})
          .limit(300),
        supabase.from('clinic_services').select('*').order('display_order', {ascending: true}),
        supabase.from('clinic_doctors').select('*').order('display_order', {ascending: true}),
        supabase
          .from('clinic_availability_rules')
          .select('*')
          .order('weekday', {ascending: true}),
        supabase.from('clinic_closed_dates').select('*').order('date', {ascending: true}),
      ]);

      if (apptRes.error) throw apptRes.error;
      setAppointments((apptRes.data || []) as AppointmentRow[]);
      setServices((svcRes.data || []) as ServiceRow[]);
      setDoctors((docRes.data || []) as DoctorRow[]);
      setRules((ruleRes.data || []) as AvailabilityRuleRow[]);
      setClosedDates((closedRes.data || []) as ClosedDateRow[]);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load clinic records.');
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseClientConfigured) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({data, error}) => {
      if (!mounted) return;
      if (error) {
        setAuthError(error.message);
      }
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    });

    const {data: listener} = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      // Keep callback purely synchronous (no Supabase queries inside onAuthStateChange)
      if (event === 'SIGNED_OUT') {
        setUser(null);
        setStaffProfile(null);
        setStaffLookupError('');
        setAppointments([]);
        setAuthLoading(false);
        return;
      }
      setUser(session?.user ?? null);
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

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setStaffLookupError('');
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
    await supabase.auth.signOut();
    setUser(null);
    setStaffProfile(null);
    setStaffLookupError('');
    setAppointments([]);
  };

  const handleStatusChange = async (id: string, nextStatus: AppointmentStatus) => {
    setFeedback('');
    const {error} = await supabase
      .from('clinic_appointments')
      .update({status: nextStatus})
      .eq('id', id);
    if (error) {
      setFeedback(error.message);
      return;
    }
    setAppointments((prev) => prev.map((a) => (a.id === id ? {...a, status: nextStatus} : a)));
    setFeedback(`Updated status to ${nextStatus}.`);
  };

  const handleToggleService = async (svc: ServiceRow) => {
    const {error} = await supabase
      .from('clinic_services')
      .update({is_active: !svc.is_active})
      .eq('slug', svc.slug);
    if (error) {
      setFeedback(error.message);
      return;
    }
    setServices((prev) =>
      prev.map((s) => (s.slug === svc.slug ? {...s, is_active: !svc.is_active} : s)),
    );
  };

  const handleSaveDoctor = async (slug: string) => {
    const {error} = await supabase
      .from('clinic_doctors')
      .update({
        full_name_en: editingDoctorName.trim(),
        languages_en: editingDoctorLangs.trim(),
        is_placeholder: editingDoctorName.includes('[CONFIRM]'),
      })
      .eq('slug', slug);
    if (error) {
      setFeedback(error.message);
      return;
    }
    setDoctors((prev) =>
      prev.map((d) =>
        d.slug === slug
          ? {
              ...d,
              full_name_en: editingDoctorName.trim(),
              languages_en: editingDoctorLangs.trim(),
              is_placeholder: editingDoctorName.includes('[CONFIRM]'),
            }
          : d,
      ),
    );
    setEditingDoctorSlug(null);
    setFeedback('Physician profile saved.');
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
      setFeedback(error.message);
      return;
    }
    setClosedDates((prev) =>
      [...prev.filter((d) => d.date !== newClosedDate), data as ClosedDateRow].sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    );
    setNewClosedDate('');
  };

  const handleDeleteClosedDate = async (date: string) => {
    const {error} = await supabase.from('clinic_closed_dates').delete().eq('date', date);
    if (error) {
      setFeedback(error.message);
      return;
    }
    setClosedDates((prev) => prev.filter((d) => d.date !== date));
  };

  const handleToggleRule = async (rule: AvailabilityRuleRow) => {
    const {error} = await supabase
      .from('clinic_availability_rules')
      .update({is_active: !rule.is_active})
      .eq('id', rule.id);
    if (error) {
      setFeedback(error.message);
      return;
    }
    setRules((prev) =>
      prev.map((r) => (r.id === rule.id ? {...r, is_active: !rule.is_active} : r)),
    );
  };

  const filteredAppointments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appointments.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (dateFilter && a.appointment_date !== dateFilter) return false;
      if (q) {
        const hay = `${a.reference_code} ${a.patient_name} ${a.patient_phone} ${
          a.service_slug || ''
        } ${a.specialty_slug || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [appointments, searchQuery, statusFilter, dateFilter]);

  const handleExportCsv = () => {
    const headers = [
      'Reference',
      'Date',
      'Time',
      'Patient',
      'Phone',
      'Service',
      'Specialty',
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
    const todayIso = new Date().toISOString().slice(0, 10);
    return {
      total: appointments.length,
      pending: appointments.filter((a) => a.status === 'pending').length,
      confirmed: appointments.filter((a) => a.status === 'confirmed').length,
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
              Sign in with your Supabase staff account to manage clinic appointments, schedules,
              and analytics.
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
              {id: 'schedule', label: 'Hours & Closed Dates', icon: CalendarDays},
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
        {feedback && (
          <div className="flex items-center justify-between rounded-xl bg-[#EAF3FA] dark:bg-[#1A2942] border border-[#DCE7F3] dark:border-[#24344D] px-4 py-3 text-xs font-medium text-[#145596] dark:text-[#93C5FD]">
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
                {label: 'Pending Queue', value: kpis.pending},
                {label: 'Confirmed Visits', value: kpis.confirmed},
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
                    placeholder="Search reference, name, or phone..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] text-sm"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-sm"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="no_show">No Show</option>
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
                        <span
                          className="font-semibold uppercase text-xs"
                          style={{color: STATUS_COLORS[appt.status]}}
                        >
                          {appt.status}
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
                              onClick={() => void handleStatusChange(appt.id, 'completed')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Complete
                            </button>
                          )}
                          {appt.status !== 'cancelled' && appt.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(appt.id, 'cancelled')}
                              className="px-2.5 py-1 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredAppointments.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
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
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-6 space-y-4">
              <h2 className="text-base font-bold">Core Clinical Services</h2>
              <div className="space-y-3">
                {services.map((svc) => (
                  <div
                    key={svc.slug}
                    className="flex items-center justify-between gap-4 rounded-xl border border-[#DCE7F3] dark:border-[#24344D] p-3.5"
                  >
                    <div>
                      <p className="text-sm font-bold">{svc.title_en}</p>
                      <p className="text-xs text-[#575758] dark:text-[#94A3B8] tabular-nums">
                        {svc.category} · {svc.duration_minutes} mins
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleService(svc)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        svc.is_active
                          ? 'bg-[#EAF3FA] dark:bg-[#1A2942] text-[#1172B0] dark:text-[#60A5FA]'
                          : 'bg-gray-100 dark:bg-slate-800 text-[#575758] dark:text-[#94A3B8]'
                      }`}
                    >
                      {svc.is_active ? 'Active' : 'Hidden'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-6 space-y-4">
              <h2 className="text-base font-bold">Physician Directory ([CONFIRM] Updates)</h2>
              <div className="space-y-3">
                {doctors.map((doc) => (
                  <div
                    key={doc.slug}
                    className="rounded-xl border border-[#DCE7F3] dark:border-[#24344D] p-4 space-y-2"
                  >
                    {editingDoctorSlug === doc.slug ? (
                      <div className="space-y-2.5">
                        <input
                          type="text"
                          value={editingDoctorName}
                          onChange={(e) => setEditingDoctorName(e.target.value)}
                          className="w-full rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          value={editingDoctorLangs}
                          onChange={(e) => setEditingDoctorLangs(e.target.value)}
                          className="w-full rounded-lg border border-[#DCE7F3] dark:border-[#24344D] bg-white dark:bg-[#1A2942] px-3 py-2 text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleSaveDoctor(doc.slug)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1172B0] text-white text-xs font-semibold cursor-pointer"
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
                        <div>
                          <p className="text-sm font-bold">{doc.full_name_en}</p>
                          <p className="text-xs text-[#575758] dark:text-[#94A3B8]">
                            {doc.role_en} · {doc.languages_en}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDoctorSlug(doc.slug);
                            setEditingDoctorName(doc.full_name_en);
                            setEditingDoctorLangs(doc.languages_en);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-[#DCE7F3] dark:border-[#24344D] text-xs font-semibold hover:border-[#1172B0] cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'schedule' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-6 space-y-4">
              <h2 className="text-base font-bold">Weekly Slot Rules (EAT)</h2>
              <div className="space-y-2.5">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE7F3] dark:border-[#24344D] p-3.5 text-sm tabular-nums"
                  >
                    <div>
                      <p className="font-semibold">{WEEKDAYS[rule.weekday] || 'Day'}</p>
                      <p className="text-xs text-[#575758] dark:text-[#94A3B8]">
                        {String(rule.start_time).slice(0, 5)} – {String(rule.end_time).slice(0, 5)}{' '}
                        · {rule.slot_minutes}m slots · max {rule.max_concurrent}/slot
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleRule(rule)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        rule.is_active
                          ? 'bg-[#EAF3FA] dark:bg-[#1A2942] text-[#1172B0] dark:text-[#60A5FA]'
                          : 'bg-gray-100 dark:bg-slate-800 text-[#575758] dark:text-[#94A3B8]'
                      }`}
                    >
                      {rule.is_active ? 'Open' : 'Paused'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#131F33] border border-[#DCE7F3] dark:border-[#24344D] p-6 space-y-4">
              <h2 className="text-base font-bold">Holidays & Closed Booking Dates</h2>
              <form onSubmit={handleAddClosedDate} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
          </div>
        )}
      </main>
    </div>
  );
}
