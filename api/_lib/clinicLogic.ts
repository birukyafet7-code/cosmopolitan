import crypto from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {getSiteUrl} from '../../src/config/siteMeta.js';

export const DEFAULT_TELEGRAM_BOT_USERNAME = 'cosmopolitanmedical';

export function getTelegramBotUsername(override?: string): string {
  const raw =
    override ||
    (typeof process !== 'undefined' ? process.env?.TELEGRAM_BOT_USERNAME : '') ||
    DEFAULT_TELEGRAM_BOT_USERNAME;
  const cleaned = String(raw || '').trim().replace(/^@+/, '');
  return cleaned || DEFAULT_TELEGRAM_BOT_USERNAME;
}

export function getTelegramBotHandle(override?: string): string {
  return `@${getTelegramBotUsername(override)}`;
}

export function getTelegramBotUrl(startParam?: string, override?: string): string {
  const base = `https://t.me/${getTelegramBotUsername(override)}`;
  const cleanStart = String(startParam || '').trim();
  return cleanStart ? `${base}?start=${encodeURIComponent(cleanStart)}` : base;
}

export function getMiniAppUrl(): string {
  const siteUrl = getSiteUrl();
  return (process.env.MINI_APP_URL || `${siteUrl}/mini-app`).trim();
}

export function normalizeTelegramUsername(raw?: string | null): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
  if (!cleaned || !/^[a-z0-9_]{3,64}$/.test(cleaned)) {
    return cleaned.slice(0, 64);
  }
  return cleaned.slice(0, 64);
}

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

export async function findKnownTelegramChatId(
  supabase: SupabaseClient,
  rawUsername?: string | null,
): Promise<string> {
  const normalized = normalizeTelegramUsername(rawUsername);
  const safe = normalized.replace(/[^a-z0-9_]/g, '');
  if (!safe) return '';

  const {data} = await supabase
    .from('clinic_appointments')
    .select('telegram_chat_id, created_at')
    .or(`telegram_username.ilike.${safe},telegram_username.ilike.@${safe}`)
    .order('created_at', {ascending: false})
    .limit(10);

  const match = ((data || []) as Array<{telegram_chat_id?: string}>).find(
    (r) => String(r.telegram_chat_id || '').trim() !== '',
  );
  return match ? String(match.telegram_chat_id).trim() : '';
}

export async function linkTelegramChatToUsername(
  supabase: SupabaseClient,
  rawUsername?: string | null,
  rawChatId?: string | number | null,
): Promise<number> {
  const normalized = normalizeTelegramUsername(rawUsername);
  const safe = normalized.replace(/[^a-z0-9_]/g, '');
  const chatId = String(rawChatId || '').trim();
  if (!safe || !chatId) return 0;

  const {data: rows} = await supabase
    .from('clinic_appointments')
    .select('id, telegram_chat_id, telegram_username')
    .or(`telegram_username.ilike.${safe},telegram_username.ilike.@${safe}`);

  const toUpdate = ((rows || []) as Array<{
    id: string;
    telegram_chat_id?: string;
    telegram_username?: string;
  }>).filter((r) => !String(r.telegram_chat_id || '').trim());

  if (toUpdate.length === 0) return 0;

  const {error} = await supabase
    .from('clinic_appointments')
    .update({
      telegram_chat_id: chatId,
      telegram_username: normalized,
    })
    .in(
      'id',
      toUpdate.map((r) => r.id),
    );

  return error ? 0 : toUpdate.length;
}

export async function resolvePatientChatId(
  row: Record<string, unknown>,
  supabase?: SupabaseClient,
): Promise<string> {
  const direct = String(row.telegram_chat_id || '').trim();
  if (direct) return direct;
  const username = normalizeTelegramUsername(String(row.telegram_username || ''));
  if (!username || !supabase) return '';
  return findKnownTelegramChatId(supabase, username);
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
    telegram_linked: Boolean(String(row.telegram_chat_id || '').trim()),
    notes: row.notes || '',
    created_at: row.created_at,
    ...(manageToken ? {manage_token: manageToken} : {}),
  };
}

function formatDateWithEth(dateIso: string, lang: string): string {
  if (!isValidIsoDate(dateIso)) return dateIso;
  const eth = gregorianIsoToEthiopian(dateIso);
  return `${dateIso} (${lang === 'am' ? eth.display_am : eth.display_en})`;
}

export async function sendTelegramBotMessage(
  chatId: string | number,
  text: string,
  options?: {
    miniAppButtonLabel?: string;
    parseMode?: 'Markdown' | 'HTML';
  },
): Promise<boolean> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const cleanChatId = String(chatId || '').trim();
  if (!botToken || !cleanChatId) return false;

  const payload: Record<string, unknown> = {
    chat_id: cleanChatId,
    text,
    parse_mode: options?.parseMode || 'Markdown',
  };

  if (options?.miniAppButtonLabel) {
    payload.reply_markup = {
      inline_keyboard: [
        [
          {
            text: options.miniAppButtonLabel,
            web_app: {url: getMiniAppUrl()},
          },
        ],
      ],
    };
  }

  try {
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    });
    const data = (await resp.json()) as {ok?: boolean};
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

function miniAppButtonForLang(lang: string, mode: 'manage' | 'book' = 'manage'): string {
  if (mode === 'book') {
    if (lang === 'am') return '📅 አዲስ ቀጠሮ ይያዙ';
    if (lang === 'om') return '📅 Beellama Haaraa Qabadhaa';
    return '📅 Book Another Visit';
  }
  if (lang === 'am') return '📱 ቀጠሮን በMini App ይመልከቱ';
  if (lang === 'om') return '📱 Mini App Keessatti Ilaalaa';
  return '📱 Open in Mini App';
}

function formatStaffTelegramTag(row: Record<string, unknown>): string {
  const uname = normalizeTelegramUsername(String(row.telegram_username || ''));
  return uname ? ` · @${uname}` : '';
}

export async function notifyTelegramBooking(
  row: Record<string, unknown>,
  doctorInfo?: Partial<DoctorDisplayInfo> | null,
): Promise<boolean> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!botToken) return false;

  const staffChatId = (process.env.TELEGRAM_STAFF_CHAT_ID || '').trim();
  const patientChatId = String(row.telegram_chat_id || '').trim();
  const lang = String(row.preferred_language || 'en');
  const startTime = String(row.start_time || '').slice(0, 5);
  const dateDisplay = formatDateWithEth(String(row.appointment_date || ''), lang);
  const doctorDisplay =
    pickLocalizedDoctorName(doctorInfo, lang) ||
    doctorInfo?.full_name_en ||
    (row.doctor_slug ? String(row.doctor_slug) : '');

  let patientNotified = false;
  const tasks: Promise<unknown>[] = [];

  if (patientChatId) {
    const doctorLineAm = doctorDisplay ? `\n👨‍⚕️ ሀኪም: ${doctorDisplay}` : '';
    const doctorLineOm = doctorDisplay ? `\n👨‍⚕️ Hakiima: ${doctorDisplay}` : '';
    const doctorLineEn = doctorDisplay ? `\n👨‍⚕️ Doctor: ${doctorDisplay}` : '';
    const msg =
      lang === 'am'
        ? `✅ *ቀጠሮዎ ተረጋግጧል*\nመለያ: \`${row.reference_code}\`${doctorLineAm}\n📅 ቀን: ${dateDisplay} · ${startTime}\n📍 ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን`
        : lang === 'om'
          ? `✅ *Beellamni Keessan Mirkanaa’eera*\nWabii: \`${row.reference_code}\`${doctorLineOm}\n📅 Guyyaa: ${dateDisplay} · ${startTime}\n📍 Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el`
          : `✅ *Appointment Confirmed*\nRef: \`${row.reference_code}\`${doctorLineEn}\n📅 Date: ${dateDisplay} · ${startTime}\n📍 Bulgaria area, next to St. Michael Church`;
    tasks.push(
      sendTelegramBotMessage(patientChatId, msg, {
        miniAppButtonLabel: miniAppButtonForLang(lang, 'manage'),
      }).then((ok) => {
        patientNotified = ok;
      }),
    );
  }

  if (staffChatId) {
    const staffDoctorLine = doctorInfo?.full_name_en
      ? `\nDoctor: ${doctorInfo.full_name_en}`
      : row.doctor_slug
        ? `\nDoctor: ${row.doctor_slug}`
        : '';
    const alert =
      `📅 *Confirmed Online Booking* (${row.source || 'website'})\n` +
      `Ref: \`${row.reference_code}\`\n` +
      `Patient: ${row.patient_name} (${row.patient_phone}${formatStaffTelegramTag(row)})\n` +
      `Type: ${row.booking_type} · ${row.appointment_date} at ${startTime}` +
      staffDoctorLine;
    tasks.push(sendTelegramBotMessage(staffChatId, alert));
  }

  await Promise.allSettled(tasks);
  return patientNotified;
}

export async function notifyTelegramReschedule(
  row: Record<string, unknown>,
  doctorInfo?: Partial<DoctorDisplayInfo> | null,
  actor: 'patient' | 'staff' = 'patient',
): Promise<boolean> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!botToken) return false;

  const staffChatId = (process.env.TELEGRAM_STAFF_CHAT_ID || '').trim();
  const patientChatId = String(row.telegram_chat_id || '').trim();
  const lang = String(row.preferred_language || 'en');
  const startTime = String(row.start_time || '').slice(0, 5);
  const dateDisplay = formatDateWithEth(String(row.appointment_date || ''), lang);
  const doctorDisplay =
    pickLocalizedDoctorName(doctorInfo, lang) ||
    doctorInfo?.full_name_en ||
    (row.doctor_slug ? String(row.doctor_slug) : '');

  let patientNotified = false;
  const tasks: Promise<unknown>[] = [];

  if (patientChatId) {
    const doctorLineAm = doctorDisplay ? `\n👨‍⚕️ ሀኪም: ${doctorDisplay}` : '';
    const doctorLineOm = doctorDisplay ? `\n👨‍⚕️ Hakiima: ${doctorDisplay}` : '';
    const doctorLineEn = doctorDisplay ? `\n👨‍⚕️ Doctor: ${doctorDisplay}` : '';
    const msg =
      lang === 'am'
        ? `🔄 *ቀጠሮዎ ተቀይሯል*\nመለያ: \`${row.reference_code}\`${doctorLineAm}\n📅 አዲስ ቀን: ${dateDisplay} · ${startTime}\n📍 ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን`
        : lang === 'om'
          ? `🔄 *Beellamni Keessan Jijjiirameera*\nWabii: \`${row.reference_code}\`${doctorLineOm}\n📅 Guyyaa Haaraa: ${dateDisplay} · ${startTime}\n📍 Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el`
          : `🔄 *Appointment Rescheduled*\nRef: \`${row.reference_code}\`${doctorLineEn}\n📅 New Date: ${dateDisplay} · ${startTime}\n📍 Bulgaria area, next to St. Michael Church`;
    tasks.push(
      sendTelegramBotMessage(patientChatId, msg, {
        miniAppButtonLabel: miniAppButtonForLang(lang, 'manage'),
      }).then((ok) => {
        patientNotified = ok;
      }),
    );
  }

  if (staffChatId) {
    const staffDoctorLine = doctorInfo?.full_name_en
      ? `\nDoctor: ${doctorInfo.full_name_en}`
      : row.doctor_slug
        ? `\nDoctor: ${row.doctor_slug}`
        : '';
    const alert =
      `🔄 *Appointment Rescheduled* (by ${actor})\n` +
      `Ref: \`${row.reference_code}\`\n` +
      `Patient: ${row.patient_name} (${row.patient_phone}${formatStaffTelegramTag(row)})\n` +
      `New Slot: ${row.appointment_date} at ${startTime}` +
      staffDoctorLine;
    tasks.push(sendTelegramBotMessage(staffChatId, alert));
  }

  await Promise.allSettled(tasks);
  return patientNotified;
}

export async function notifyTelegramReassignment(
  row: Record<string, unknown>,
  doctorInfo?: Partial<DoctorDisplayInfo> | null,
): Promise<boolean> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!botToken) return false;

  const staffChatId = (process.env.TELEGRAM_STAFF_CHAT_ID || '').trim();
  const patientChatId = String(row.telegram_chat_id || '').trim();
  const lang = String(row.preferred_language || 'en');
  const startTime = String(row.start_time || '').slice(0, 5);
  const dateDisplay = formatDateWithEth(String(row.appointment_date || ''), lang);
  const doctorDisplay =
    pickLocalizedDoctorName(doctorInfo, lang) ||
    doctorInfo?.full_name_en ||
    (row.doctor_slug ? String(row.doctor_slug) : '');

  let patientNotified = false;
  const tasks: Promise<unknown>[] = [];

  if (patientChatId) {
    const doctorLineAm = doctorDisplay ? `\n👨‍⚕️ አዲስ ሀኪም: ${doctorDisplay}` : '';
    const doctorLineOm = doctorDisplay ? `\n👨‍⚕️ Hakiima Haaraa: ${doctorDisplay}` : '';
    const doctorLineEn = doctorDisplay ? `\n👨‍⚕️ Assigned Doctor: ${doctorDisplay}` : '';

    const msg =
      lang === 'am'
        ? `ℹ️ *የቀጠሮ ሀኪም ተዘምኗል*\nመለያ: \`${row.reference_code}\`${doctorLineAm}\n📅 ቀን: ${dateDisplay} · ${startTime}\n📍 ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን`
        : lang === 'om'
          ? `ℹ️ *Hakiimni Beellamaa Haaromfameera*\nWabii: \`${row.reference_code}\`${doctorLineOm}\n📅 Guyyaa: ${dateDisplay} · ${startTime}\n📍 Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el`
          : `ℹ️ *Doctor Assignment Updated*\nRef: \`${row.reference_code}\`${doctorLineEn}\n📅 Date: ${dateDisplay} · ${startTime}\n📍 Bulgaria area, next to St. Michael Church`;

    tasks.push(
      sendTelegramBotMessage(patientChatId, msg, {
        miniAppButtonLabel: miniAppButtonForLang(lang, 'manage'),
      }).then((ok) => {
        patientNotified = ok;
      }),
    );
  }

  if (staffChatId) {
    const alert =
      `🩺 *Doctor Reassigned*\n` +
      `Ref: \`${row.reference_code}\`\n` +
      `Patient: ${row.patient_name} (${row.patient_phone}${formatStaffTelegramTag(row)})\n` +
      `Doctor: ${doctorInfo?.full_name_en || row.doctor_slug || 'Updated'}\n` +
      `Slot: ${row.appointment_date} at ${startTime}`;
    tasks.push(sendTelegramBotMessage(staffChatId, alert));
  }

  await Promise.allSettled(tasks);
  return patientNotified;
}

export async function notifyTelegramCancellation(
  row: Record<string, unknown>,
  reason?: string,
  options?: {actor?: 'patient' | 'staff'; notifyStaff?: boolean},
): Promise<boolean> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!botToken) return false;

  const staffChatId = (process.env.TELEGRAM_STAFF_CHAT_ID || '').trim();
  const patientChatId = String(row.telegram_chat_id || '').trim();
  const lang = String(row.preferred_language || 'en');
  const startTime = String(row.start_time || '').slice(0, 5);
  const dateDisplay = formatDateWithEth(String(row.appointment_date || ''), lang);
  const cleanReason = (reason || '').trim();
  const reasonLineEn = cleanReason ? `\nReason: ${cleanReason}` : '';
  const reasonLineAm = cleanReason ? `\nምክንያት: ${cleanReason}` : '';
  const reasonLineOm = cleanReason ? `\nSababa: ${cleanReason}` : '';

  let patientNotified = false;
  const tasks: Promise<unknown>[] = [];

  if (patientChatId) {
    const msg =
      lang === 'am'
        ? `❌ *ቀጠሮዎ ተሰርዟል*\nመለያ: \`${row.reference_code}\`\n📅 ቀን: ${dateDisplay} · ${startTime}${reasonLineAm}\nአዲስ ቀጠሮ ለመያዝ /book ይጠቀሙ ወይም +251 91 127 7655 ይደውሉ።`
        : lang === 'om'
          ? `❌ *Beellamni Keessan Haqameera*\nWabii: \`${row.reference_code}\`\n📅 Guyyaa: ${dateDisplay} · ${startTime}${reasonLineOm}\nBeellama haaraa qabachuuf /book fayyadamaa ykn +251 91 127 7655 irratti bilbilaa.`
          : `❌ *Appointment Cancelled*\nRef: \`${row.reference_code}\`\n📅 Date: ${dateDisplay} · ${startTime}${reasonLineEn}\nPlease book another time via /book or call reception at +251 91 127 7655.`;

    tasks.push(
      sendTelegramBotMessage(patientChatId, msg, {
        miniAppButtonLabel: miniAppButtonForLang(lang, 'book'),
      }).then((ok) => {
        patientNotified = ok;
      }),
    );
  }

  const shouldNotifyStaff = options?.notifyStaff !== false;
  if (staffChatId && shouldNotifyStaff) {
    const actor = options?.actor || 'staff';
    const alert =
      `❌ *Appointment Cancelled* (by ${actor})\n` +
      `Ref: \`${row.reference_code}\`\n` +
      `Patient: ${row.patient_name} (${row.patient_phone}${formatStaffTelegramTag(row)})\n` +
      `Slot: ${row.appointment_date} at ${startTime}` +
      (cleanReason ? `\nReason: ${cleanReason}` : '');
    tasks.push(sendTelegramBotMessage(staffChatId, alert));
  }

  await Promise.allSettled(tasks);
  return patientNotified;
}

export async function notifyTelegramStatusChange(
  row: Record<string, unknown>,
  nextStatus: string,
  doctorInfo?: Partial<DoctorDisplayInfo> | null,
  reason?: string,
): Promise<boolean> {
  if (nextStatus === 'confirmed') {
    return notifyTelegramBooking(row, doctorInfo);
  }
  if (nextStatus === 'cancelled') {
    return notifyTelegramCancellation(row, reason, {actor: 'staff', notifyStaff: true});
  }

  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const patientChatId = String(row.telegram_chat_id || '').trim();
  if (!botToken || !patientChatId) return false;

  const lang = String(row.preferred_language || 'en');
  const startTime = String(row.start_time || '').slice(0, 5);
  const dateDisplay = formatDateWithEth(String(row.appointment_date || ''), lang);
  const doctorDisplay =
    pickLocalizedDoctorName(doctorInfo, lang) ||
    doctorInfo?.full_name_en ||
    (row.doctor_slug ? String(row.doctor_slug) : '');

  const docEn = doctorDisplay ? `\n👨‍⚕️ Doctor: ${doctorDisplay}` : '';
  const docAm = doctorDisplay ? `\n👨‍⚕️ ሀኪም: ${doctorDisplay}` : '';
  const docOm = doctorDisplay ? `\n👨‍⚕️ Hakiima: ${doctorDisplay}` : '';

  if (nextStatus === 'checked_in') {
    const msg =
      lang === 'am'
        ? `🏥 *ክሊኒክ ደርሰዋል (Checked In)*\nመለያ: \`${row.reference_code}\`${docAm}\n📅 ቀን: ${dateDisplay} · ${startTime}\nእንኳን በደህና መጡ — ሀኪሙ በቅርቡ ይጠሩዎታል።`
        : lang === 'om'
          ? `🏥 *Galmeeffamtanii Jirtu (Checked In)*\nWabii: \`${row.reference_code}\`${docOm}\n📅 Guyyaa: ${dateDisplay} · ${startTime}\nBaga nagaan dhuftan — yeroo dhiyootti isin waamu.`
          : `🏥 *Checked In at Clinic*\nRef: \`${row.reference_code}\`${docEn}\n📅 Date: ${dateDisplay} · ${startTime}\nWelcome to Cosmopolitan Clinic — reception has checked you in.`;
    return sendTelegramBotMessage(patientChatId, msg);
  }

  if (nextStatus === 'completed') {
    const msg =
      lang === 'am'
        ? `🙏 *ስለ ጉብኝትዎ እናመሰግናለን*\nመለያ: \`${row.reference_code}\`${docAm}\nየክትትል ቀጠሮ ለመያዝ /book ይጠቀሙ ወይም ${getTelegramBotHandle()} ይጠቀሙ።`
        : lang === 'om'
          ? `🙏 *Daawwannaa Keessaniif Galatoomaa*\nWabii: \`${row.reference_code}\`${docOm}\nBeellama itti aanu qabachuuf /book fayyadamaa.`
          : `🙏 *Visit Completed — Thank You*\nRef: \`${row.reference_code}\`${docEn}\nNeed a follow-up visit? Tap below or message ${getTelegramBotHandle()}.`;
    return sendTelegramBotMessage(patientChatId, msg, {
      miniAppButtonLabel: miniAppButtonForLang(lang, 'book'),
    });
  }

  if (nextStatus === 'no_show') {
    const msg =
      lang === 'am'
        ? `⏰ *ቀጠሮዎ አልተገኙም (Missed Visit)*\nመለያ: \`${row.reference_code}\`\n📅 ቀን: ${dateDisplay} · ${startTime}\nአዲስ ቀጠሮ ለመያዝ ከታች ይጫኑ ወይም +251 91 127 7655 ይደውሉ።`
        : lang === 'om'
          ? `⏰ *Beellama Irra Dabartan*\nWabii: \`${row.reference_code}\`\n📅 Guyyaa: ${dateDisplay} · ${startTime}\nBeellama haaraa qabachuuf armaan gadi tuqaa ykn +251 91 127 7655 irratti bilbilaa.`
          : `⏰ *Missed Appointment Notice*\nRef: \`${row.reference_code}\`\n📅 Scheduled: ${dateDisplay} · ${startTime}\nWould you like to rebook? Tap below or call reception at +251 91 127 7655.`;
    return sendTelegramBotMessage(patientChatId, msg, {
      miniAppButtonLabel: miniAppButtonForLang(lang, 'book'),
    });
  }

  return false;
}


