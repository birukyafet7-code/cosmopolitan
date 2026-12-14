import crypto from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';

const ETHIOPIAN_EPOCH = 1724220;
const ETHIOPIAN_MONTHS_EN = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miazia',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume',
];
const ETHIOPIAN_MONTHS_AM = [
  'መስከረም',
  'ጥቅምት',
  'ኅዳር',
  'ታኅሣሥ',
  'ጥር',
  'የካቲት',
  'መጋቢት',
  'ሚያዝያ',
  'ግንቦት',
  'ሰኔ',
  'ሐምሌ',
  'ነሐሴ',
  'ጳጉሜ',
];

export interface EthiopianDateInfo {
  year: number;
  month: number;
  day: number;
  month_name_en: string;
  month_name_am: string;
  display_en: string;
  display_am: string;
}

export function gregorianIsoToEthiopian(dateIso: string): EthiopianDateInfo {
  const [y, m, d] = dateIso.split('-').map((n) => parseInt(n, 10));
  const a = Math.floor((14 - m) / 12);
  const yAdj = y + 4800 - a;
  const mAdj = m + 12 * a - 3;
  const jdn =
    d +
    Math.floor((153 * mAdj + 2) / 5) +
    365 * yAdj +
    Math.floor(yAdj / 4) -
    Math.floor(yAdj / 100) +
    Math.floor(yAdj / 400) -
    32045;

  const r = (jdn - ETHIOPIAN_EPOCH) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const etYear =
    4 * Math.floor((jdn - ETHIOPIAN_EPOCH) / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460);
  const etMonth = Math.floor(n / 30) + 1;
  const etDay = (n % 30) + 1;
  const idx = Math.max(0, Math.min(etMonth - 1, ETHIOPIAN_MONTHS_EN.length - 1));

  return {
    year: etYear,
    month: etMonth,
    day: etDay,
    month_name_en: ETHIOPIAN_MONTHS_EN[idx],
    month_name_am: ETHIOPIAN_MONTHS_AM[idx],
    display_en: `${ETHIOPIAN_MONTHS_EN[idx]} ${etDay}, ${etYear} E.C.`,
    display_am: `${ETHIOPIAN_MONTHS_AM[idx]} ${etDay}፣ ${etYear} ዓ.ም.`,
  };
}

export function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const dt = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === val;
}

export function isValidTimeSlot(val: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(val);
}

export function addisNowParts(): {dateIso: string; timeStr: string} {
  // Africa/Addis_Ababa is UTC+3 year-round
  const eat = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return {
    dateIso: eat.toISOString().slice(0, 10),
    timeStr: eat.toISOString().slice(11, 16),
  };
}

export function isoWeekdayMondayZero(dateIso: string): number {
  const daySunZero = new Date(`${dateIso}T12:00:00Z`).getUTCDay();
  return (daySunZero + 6) % 7; // 0 = Monday ... 6 = Sunday
}

export function normalizeEthiopianPhone(rawPhone: string): string {
  const cleaned = (rawPhone || '').replace(/[\s\-().]/g, '');
  const match = cleaned.match(/^(?:\+251|251|0)?([79]\d{8})$/);
  if (!match) {
    throw new Error('Enter a valid Ethiopian phone number (e.g. +251911277655 or 0911277655).');
  }
  return `+251${match[1]}`;
}

export function generateReferenceCode(dateIso: string): string {
  const year = dateIso.slice(0, 4);
  const token = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `CSMC-${year}-${token}`;
}

export function generateManageToken(): {raw: string; hash: string} {
  const raw = crypto.randomBytes(24).toString('base64url');
  return {raw, hash: hashManageToken(raw)};
}

export function hashManageToken(rawToken: string): string {
  return crypto
    .createHash('sha256')
    .update(rawToken || '', 'utf8')
    .digest('hex');
}

export function addMinutesToTime(timeStr: string, minutes: number): string {
  const [h, m] = timeStr.split(':').map((n) => parseInt(n, 10));
  const total = (h * 60 + m + minutes) % (24 * 60);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

function toMinutes(timeStr: string): number {
  const [h, m] = timeStr.slice(0, 5).split(':').map((n) => parseInt(n, 10));
  return h * 60 + m;
}

export interface AvailabilitySlotItem {
  time: string;
  available: boolean;
  remaining: number;
}

export async function computeAvailability(
  supabase: SupabaseClient,
  dateIso: string,
  doctorSlug?: string,
): Promise<{
  date: string;
  ethiopian_date: EthiopianDateInfo;
  is_closed: boolean;
  closed_reason: string;
  slots: AvailabilitySlotItem[];
}> {
  const ethDate = gregorianIsoToEthiopian(dateIso);
  const {dateIso: todayIso, timeStr: nowTime} = addisNowParts();

  if (dateIso < todayIso) {
    return {
      date: dateIso,
      ethiopian_date: ethDate,
      is_closed: true,
      closed_reason: 'Selected date is in the past.',
      slots: [],
    };
  }

  const {data: closedRow} = await supabase
    .from('clinic_closed_dates')
    .select('reason, is_closed')
    .eq('date', dateIso)
    .maybeSingle();

  if (closedRow?.is_closed) {
    return {
      date: dateIso,
      ethiopian_date: ethDate,
      is_closed: true,
      closed_reason: closedRow.reason || 'Clinic closed for this date.',
      slots: [],
    };
  }

  const weekday = isoWeekdayMondayZero(dateIso);
  let rulesQuery = supabase
    .from('clinic_availability_rules')
    .select('doctor_slug, start_time, end_time, slot_minutes, max_concurrent')
    .eq('weekday', weekday)
    .eq('is_active', true);

  if (doctorSlug && doctorSlug !== 'any') {
    rulesQuery = rulesQuery.or(`doctor_slug.eq.${doctorSlug},doctor_slug.is.null`);
  } else {
    rulesQuery = rulesQuery.is('doctor_slug', null);
  }

  const {data: rulesData} = await rulesQuery;
  const rules =
    doctorSlug && doctorSlug !== 'any'
      ? (rulesData || []).filter((r) => r.doctor_slug === doctorSlug).length > 0
        ? (rulesData || []).filter((r) => r.doctor_slug === doctorSlug)
        : (rulesData || []).filter((r) => r.doctor_slug === null)
      : rulesData || [];

  const effectiveRules =
    rules.length > 0
      ? rules
      : [{start_time: '09:00:00', end_time: '16:30:00', slot_minutes: 30, max_concurrent: 4}];

  let apptsQuery = supabase
    .from('clinic_appointments')
    .select('start_time')
    .eq('appointment_date', dateIso)
    .in('status', ['pending', 'confirmed', 'completed']);

  if (doctorSlug && doctorSlug !== 'any') {
    apptsQuery = apptsQuery.eq('doctor_slug', doctorSlug);
  }

  const {data: bookedRows} = await apptsQuery;
  const bookedCounts = new Map<string, number>();
  for (const row of bookedRows || []) {
    const t = String(row.start_time).slice(0, 5);
    bookedCounts.set(t, (bookedCounts.get(t) || 0) + 1);
  }

  const slotsMap = new Map<string, AvailabilitySlotItem>();

  for (const rule of effectiveRules) {
    const startMin = toMinutes(String(rule.start_time));
    const endMin = toMinutes(String(rule.end_time));
    const step = Math.max(15, Number(rule.slot_minutes) || 30);
    const maxCap = Math.max(1, Number(rule.max_concurrent) || 4);

    for (let cursor = startMin; cursor + step <= endMin; cursor += step) {
      const hh = String(Math.floor(cursor / 60)).padStart(2, '0');
      const mm = String(cursor % 60).padStart(2, '0');
      const slotStr = `${hh}:${mm}`;
      if (dateIso === todayIso && slotStr <= nowTime) continue;

      const used = bookedCounts.get(slotStr) || 0;
      const remaining = Math.max(0, maxCap - used);
      const existing = slotsMap.get(slotStr);
      if (!existing || remaining > existing.remaining) {
        slotsMap.set(slotStr, {
          time: slotStr,
          available: remaining > 0,
          remaining,
        });
      }
    }
  }

  const slots = Array.from(slotsMap.values()).sort((a, b) => a.time.localeCompare(b.time));
  return {
    date: dateIso,
    ethiopian_date: ethDate,
    is_closed: false,
    closed_reason: '',
    slots,
  };
}

export interface VerifiedTelegramUser {
  user_id: number;
  first_name: string;
  last_name: string;
  username: string;
  language_code: string;
  start_param: string;
}

export function verifyTelegramInitData(initData: string): VerifiedTelegramUser | null {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!botToken || !initData) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') pairs.push(`${key}=${value}`);
  });
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  if (computedHash.length !== hash.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(computedHash), Buffer.from(hash))) {
    return null;
  }

  const userJson = params.get('user');
  if (!userJson) return null;
  try {
    const u = JSON.parse(userJson) as {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    };
    return {
      user_id: Number(u.id),
      first_name: u.first_name || '',
      last_name: u.last_name || '',
      username: u.username || '',
      language_code: u.language_code || 'en',
      start_param: params.get('start_param') || '',
    };
  } catch {
    return null;
  }
}

export function serializeAppointment(
  row: Record<string, unknown>,
  manageToken?: string,
): Record<string, unknown> {
  const dateStr = String(row.appointment_date || '');
  return {
    reference_code: row.reference_code,
    booking_type: row.booking_type,
    status: row.status,
    appointment_date: dateStr,
    ethiopian_date: dateStr ? gregorianIsoToEthiopian(dateStr) : null,
    start_time: String(row.start_time || '').slice(0, 5),
    end_time: String(row.end_time || '').slice(0, 5),
    patient_name: row.patient_name,
    patient_phone: row.patient_phone,
    service_slug: row.service_slug || null,
    specialty_slug: row.specialty_slug || null,
    doctor_slug: row.doctor_slug || null,
    notes: row.notes || '',
    created_at: row.created_at,
    ...(manageToken ? {manage_token: manageToken} : {}),
  };
}

export async function notifyTelegramBooking(row: Record<string, unknown>): Promise<void> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!botToken) return;

  const staffChatId = (process.env.TELEGRAM_STAFF_CHAT_ID || '').trim();
  const patientChatId = String(row.telegram_chat_id || '').trim();

  const tasks: Promise<unknown>[] = [];

  if (patientChatId) {
    const lang = String(row.preferred_language || 'en');
    const msg =
      lang === 'am'
        ? `✅ *ቀጠሮዎ ተመዝግቧል*\nመለያ: \`${row.reference_code}\`\nቀን: ${row.appointment_date} · ${row.start_time}\n📍 ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን`
        : lang === 'om'
          ? `✅ *Beellamni Keessan Galmaa’eera*\nWabii: \`${row.reference_code}\`\nGuyyaa: ${row.appointment_date} · ${row.start_time}\n📍 Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el`
          : `✅ *Appointment Confirmed*\nRef: \`${row.reference_code}\`\nDate: ${row.appointment_date} · ${row.start_time}\n📍 Bulgaria area, next to St. Michael Church`;
    tasks.push(
      fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: patientChatId, text: msg, parse_mode: 'Markdown'}),
      }).catch(() => null),
    );
  }

  if (staffChatId) {
    const alert =
      `📅 *New Online Booking*\n` +
      `Ref: \`${row.reference_code}\`\n` +
      `Patient: ${row.patient_name} (${row.patient_phone})\n` +
      `Type: ${row.booking_type} · ${row.appointment_date} at ${row.start_time}`;
    tasks.push(
      fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: staffChatId, text: alert, parse_mode: 'Markdown'}),
      }).catch(() => null),
    );
  }

  await Promise.allSettled(tasks);
}
