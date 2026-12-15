import crypto from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';

const ETHIOPIAN_EPOCH = 1724221; // JDN of Meskerem 1, 1 E.C.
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

  const etYear = Math.floor((4 * (jdn - ETHIOPIAN_EPOCH) + 1463) / 1461);
  const yearStartJdn = ETHIOPIAN_EPOCH + 365 * (etYear - 1) + Math.floor(etYear / 4);
  const dayOfYear = jdn - yearStartJdn;
  const etMonth = Math.floor(dayOfYear / 30) + 1;
  const etDay = (dayOfYear % 30) + 1;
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

export interface DoctorDisplayInfo {
  slug: string;
  full_name_en: string;
  full_name_am: string;
  full_name_om: string;
}

export async function fetchDoctorDisplayMap(
  supabase: SupabaseClient,
  slugs: Array<string | null | undefined>,
): Promise<Map<string, DoctorDisplayInfo>> {
  const uniqueSlugs = Array.from(
    new Set(slugs.map((s) => String(s || '').trim()).filter(Boolean)),
  );
  const map = new Map<string, DoctorDisplayInfo>();
  if (uniqueSlugs.length === 0) return map;

  const {data} = await supabase
    .from('clinic_doctors')
    .select('slug, full_name_en, full_name_am, full_name_om')
    .in('slug', uniqueSlugs);

  for (const doc of (data || []) as DoctorDisplayInfo[]) {
    map.set(doc.slug, doc);
  }
  return map;
}

function pickLocalizedDoctorName(
  doctorInfo: Partial<DoctorDisplayInfo> | null | undefined,
  lang: string,
): string | null {
  if (!doctorInfo) return null;
  if (lang === 'am') return doctorInfo.full_name_am || doctorInfo.full_name_en || null;
  if (lang === 'om') return doctorInfo.full_name_om || doctorInfo.full_name_en || null;
  return doctorInfo.full_name_en || null;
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
  doctorInfo?: Partial<DoctorDisplayInfo> | null,
): Record<string, unknown> {
  const dateStr = String(row.appointment_date || '');
  const lang = String(row.preferred_language || 'en');
  const doctorName = pickLocalizedDoctorName(doctorInfo, lang);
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
    doctor_name: doctorName,
    doctor_name_en: doctorInfo?.full_name_en || null,
    doctor_name_am: doctorInfo?.full_name_am || null,
    doctor_name_om: doctorInfo?.full_name_om || null,
    notes: row.notes || '',
    created_at: row.created_at,
    ...(manageToken ? {manage_token: manageToken} : {}),
  };
}

export async function notifyTelegramBooking(
  row: Record<string, unknown>,
  doctorInfo?: Partial<DoctorDisplayInfo> | null,
): Promise<void> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!botToken) return;

  const staffChatId = (process.env.TELEGRAM_STAFF_CHAT_ID || '').trim();
  const patientChatId = String(row.telegram_chat_id || '').trim();
  const lang = String(row.preferred_language || 'en');
  const startTime = String(row.start_time || '').slice(0, 5);
  const doctorDisplay =
    pickLocalizedDoctorName(doctorInfo, lang) ||
    doctorInfo?.full_name_en ||
    (row.doctor_slug ? String(row.doctor_slug) : '');

  const tasks: Promise<unknown>[] = [];

  if (patientChatId) {
    const doctorLineAm = doctorDisplay ? `\n👨‍⚕️ ሀኪም: ${doctorDisplay}` : '';
    const doctorLineOm = doctorDisplay ? `\n👨‍⚕️ Hakiima: ${doctorDisplay}` : '';
    const doctorLineEn = doctorDisplay ? `\n👨‍⚕️ Doctor: ${doctorDisplay}` : '';
    const msg =
      lang === 'am'
        ? `✅ *ቀጠሮዎ ተረጋግጧል*\nመለያ: \`${row.reference_code}\`${doctorLineAm}\n📅 ቀን: ${row.appointment_date} · ${startTime}\n📍 ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን`
        : lang === 'om'
          ? `✅ *Beellamni Keessan Mirkanaa’eera*\nWabii: \`${row.reference_code}\`${doctorLineOm}\n📅 Guyyaa: ${row.appointment_date} · ${startTime}\n📍 Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el`
          : `✅ *Appointment Confirmed*\nRef: \`${row.reference_code}\`${doctorLineEn}\n📅 Date: ${row.appointment_date} · ${startTime}\n📍 Bulgaria area, next to St. Michael Church`;
    tasks.push(
      fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: patientChatId, text: msg, parse_mode: 'Markdown'}),
      }).catch(() => null),
    );
  }

  if (staffChatId) {
    const staffDoctorLine = doctorInfo?.full_name_en
      ? `\nDoctor: ${doctorInfo.full_name_en}`
      : row.doctor_slug
        ? `\nDoctor: ${row.doctor_slug}`
        : '';
    const alert =
      `📅 *Confirmed Online Booking*\n` +
      `Ref: \`${row.reference_code}\`\n` +
      `Patient: ${row.patient_name} (${row.patient_phone})\n` +
      `Type: ${row.booking_type} · ${row.appointment_date} at ${startTime}` +
      staffDoctorLine;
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

export async function notifyTelegramReassignment(
  row: Record<string, unknown>,
  doctorInfo?: Partial<DoctorDisplayInfo> | null,
): Promise<boolean> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const patientChatId = String(row.telegram_chat_id || '').trim();
  if (!botToken || !patientChatId) return false;

  const lang = String(row.preferred_language || 'en');
  const startTime = String(row.start_time || '').slice(0, 5);
  const doctorDisplay =
    pickLocalizedDoctorName(doctorInfo, lang) ||
    doctorInfo?.full_name_en ||
    (row.doctor_slug ? String(row.doctor_slug) : '');

  const doctorLineAm = doctorDisplay ? `\n👨‍⚕️ አዲስ ሀኪም: ${doctorDisplay}` : '';
  const doctorLineOm = doctorDisplay ? `\n👨‍⚕️ Hakiima Haaraa: ${doctorDisplay}` : '';
  const doctorLineEn = doctorDisplay ? `\n👨‍⚕️ Assigned Doctor: ${doctorDisplay}` : '';

  const msg =
    lang === 'am'
      ? `ℹ️ *የቀጠሮ ሀኪም ተዘምኗል*\nመለያ: \`${row.reference_code}\`${doctorLineAm}\n📅 ቀን: ${row.appointment_date} · ${startTime}\n📍 ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን`
      : lang === 'om'
        ? `ℹ️ *Hakiimni Beellamaa Haaromfameera*\nWabii: \`${row.reference_code}\`${doctorLineOm}\n📅 Guyyaa: ${row.appointment_date} · ${startTime}\n📍 Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el`
        : `ℹ️ *Doctor Assignment Updated*\nRef: \`${row.reference_code}\`${doctorLineEn}\n📅 Date: ${row.appointment_date} · ${startTime}\n📍 Bulgaria area, next to St. Michael Church`;

  try {
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({chat_id: patientChatId, text: msg, parse_mode: 'Markdown'}),
    });
    const data = (await resp.json()) as {ok?: boolean};
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

export async function notifyTelegramCancellation(
  row: Record<string, unknown>,
  reason?: string,
): Promise<boolean> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const patientChatId = String(row.telegram_chat_id || '').trim();
  if (!botToken || !patientChatId) return false;

  const lang = String(row.preferred_language || 'en');
  const startTime = String(row.start_time || '').slice(0, 5);
  const cleanReason = (reason || '').trim();
  const reasonLineEn = cleanReason ? `\nReason: ${cleanReason}` : '';
  const reasonLineAm = cleanReason ? `\nምክንያት: ${cleanReason}` : '';
  const reasonLineOm = cleanReason ? `\nSababa: ${cleanReason}` : '';

  const msg =
    lang === 'am'
      ? `❌ *ቀጠሮዎ ተሰርዟል*\nመለያ: \`${row.reference_code}\`\n📅 ቀን: ${row.appointment_date} · ${startTime}${reasonLineAm}\nአዲስ ቀጠሮ ለመያዝ /book ይጠቀሙ ወይም +251 91 127 7655 ይደውሉ።`
      : lang === 'om'
        ? `❌ *Beellamni Keessan Haqameera*\nWabii: \`${row.reference_code}\`\n📅 Guyyaa: ${row.appointment_date} · ${startTime}${reasonLineOm}\nBeellama haaraa qabachuuf /book fayyadamaa ykn +251 91 127 7655 irratti bilbilaa.`
        : `❌ *Appointment Cancelled*\nRef: \`${row.reference_code}\`\n📅 Date: ${row.appointment_date} · ${startTime}${reasonLineEn}\nPlease book another time via /book or call reception at +251 91 127 7655.`;

  try {
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({chat_id: patientChatId, text: msg, parse_mode: 'Markdown'}),
    });
    const data = (await resp.json()) as {ok?: boolean};
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

