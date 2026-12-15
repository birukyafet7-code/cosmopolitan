import type {SupabaseClient} from '@supabase/supabase-js';
import {getSiteUrl} from '../src/config/siteMeta.js';
import {AdminAuthError, verifyStaffCaller} from './_lib/adminService.js';
import {
  fetchDoctorDisplayMap,
  getMiniAppUrl,
  getTelegramBotHandle,
  getTelegramBotUsername,
  gregorianIsoToEthiopian,
  isValidIsoDate,
  linkTelegramChatToUsername,
  normalizeTelegramUsername,
} from './_lib/clinicLogic.js';
import {
  type ApiRequest,
  type ApiResponse,
  getHeader,
  getQueryParam,
  getSupabaseAdmin,
  parseJsonBody,
} from './_lib/supabaseAdmin.js';

export interface TelegramUpdate {
  message?: {
    chat: {id: number};
    text?: string;
    from?: {id?: number; username?: string; first_name?: string; language_code?: string};
  };
  callback_query?: {
    id: string;
    data?: string;
    from?: {id?: number; username?: string; first_name?: string; language_code?: string};
    message?: {chat: {id: number}};
  };
}

async function callTelegramApi<T = unknown>(
  botToken: string,
  method: string,
  payload?: Record<string, unknown>,
): Promise<{ok: boolean; result?: T; description?: string}> {
  const resp = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: payload ? 'POST' : 'GET',
    headers: payload ? {'Content-Type': 'application/json'} : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });
  return (await resp.json()) as {ok: boolean; result?: T; description?: string};
}

async function sendTelegramReply(
  botToken: string,
  chatId: number | string,
  text: string,
  miniAppUrl: string,
  buttonLabel: string,
) {
  await callTelegramApi(botToken, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [[{text: buttonLabel, web_app: {url: miniAppUrl}}]],
    },
  }).catch(() => null);
}

export async function configureTelegramBot(params: {
  botToken: string;
  siteUrl: string;
  miniAppUrl: string;
  webhookSecret?: string;
}) {
  const {botToken, siteUrl, miniAppUrl, webhookSecret} = params;
  const webhookUrl = `${siteUrl}/api/telegram`;
  const configuredUsername = getTelegramBotUsername();

  const meRes = await callTelegramApi<{id: number; username?: string; first_name?: string}>(
    botToken,
    'getMe',
  );

  const webhookPayload: Record<string, unknown> = {
    url: webhookUrl,
    allowed_updates: ['message', 'callback_query'],
  };
  if (webhookSecret) {
    webhookPayload.secret_token = webhookSecret;
  }
  const webhookRes = await callTelegramApi(botToken, 'setWebhook', webhookPayload);

  const commandsRes = await callTelegramApi(botToken, 'setMyCommands', {
    commands: [
      {command: 'start', description: 'Open clinic booking & link alerts'},
      {command: 'book', description: 'Book an appointment in Mini App'},
      {command: 'appointments', description: 'View my clinic appointments'},
      {command: 'contact', description: 'Hours, address & reception phone'},
    ],
  });

  const menuRes = await callTelegramApi(botToken, 'setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text: 'Book Visit',
      web_app: {url: miniAppUrl},
    },
  });

  const actualUsername = meRes.result?.username || '';
  const usernameMatches =
    !actualUsername || actualUsername.toLowerCase() === configuredUsername.toLowerCase();

  return {
    ok: Boolean(meRes.ok && webhookRes.ok && commandsRes.ok && menuRes.ok),
    configured_handle: getTelegramBotHandle(),
    bot_username: actualUsername || configuredUsername,
    username_matches_config: usernameMatches,
    webhook_url: webhookUrl,
    mini_app_url: miniAppUrl,
    steps: {
      getMe: meRes.ok,
      setWebhook: webhookRes.ok,
      setMyCommands: commandsRes.ok,
      setChatMenuButton: menuRes.ok,
    },
    ...(usernameMatches
      ? {}
      : {
          warning: `Bot token belongs to @${actualUsername}, which differs from configured ${getTelegramBotHandle()}. Set TELEGRAM_BOT_USERNAME=${actualUsername} or use the bot token for ${getTelegramBotHandle()}.`,
        }),
  };
}

function formatBookingSummaryLine(
  row: Record<string, unknown>,
  doctorName: string | null,
  isAmharic: boolean,
): string {
  const dateStr = String(row.appointment_date || '');
  const timeStr = String(row.start_time || '').slice(0, 5);
  const eth = isValidIsoDate(dateStr) ? gregorianIsoToEthiopian(dateStr) : null;
  const ethDisplay = eth ? (isAmharic ? eth.display_am : eth.display_en) : '';
  const docPart = doctorName ? ` · ${doctorName}` : '';
  return `• \`${row.reference_code}\` (${row.status})\n  📅 ${dateStr} · ${timeStr}${ethDisplay ? ` (${ethDisplay})` : ''}${docPart}`;
}

export async function processTelegramUpdate(params: {
  update: TelegramUpdate;
  botToken: string;
  miniAppUrl: string;
  supabase?: SupabaseClient | null;
}) {
  const {update, botToken, miniAppUrl, supabase} = params;
  const message = update?.message;
  const callbackMsg = update?.callback_query?.message;
  const chatId = message?.chat?.id ?? callbackMsg?.chat?.id;
  if (!chatId) return {ok: true, linked: 0};

  const from = message?.from || update?.callback_query?.from;
  const text = (message?.text || '').trim();
  const firstName = from?.first_name || 'there';
  const username = normalizeTelegramUsername(from?.username);
  const isAmharic = (from?.language_code || '').startsWith('am');
  const botHandle = getTelegramBotHandle();

  let linkedCount = 0;
  let linkedRefRow: Record<string, unknown> | null = null;

  if (supabase) {
    try {
      if (username) {
        linkedCount = await linkTelegramChatToUsername(supabase, username, String(chatId));
      }

      if (text.startsWith('/start')) {
        const startArg = text.split(/\s+/)[1]?.trim().toUpperCase() || '';
        if (startArg.startsWith('CSMC-')) {
          const {data: matchRow} = await supabase
            .from('clinic_appointments')
            .select('*')
            .eq('reference_code', startArg)
            .maybeSingle();

          if (matchRow) {
            const rowUsername = normalizeTelegramUsername(String(matchRow.telegram_username || ''));
            const existingChat = String(matchRow.telegram_chat_id || '').trim();
            const canLink =
              existingChat === String(chatId) ||
              (!existingChat && (!rowUsername || !username || rowUsername === username));

            if (canLink) {
              if (!existingChat) {
                await supabase
                  .from('clinic_appointments')
                  .update({
                    telegram_chat_id: String(chatId),
                    ...(username ? {telegram_username: username} : {}),
                  })
                  .eq('id', matchRow.id);
                linkedCount += 1;
              }
              linkedRefRow = matchRow as Record<string, unknown>;
            }
          }
        }
      }
    } catch {
      // Non-fatal: still respond cleanly to user
    }
  }

  if (text.startsWith('/appointments') || text.startsWith('/mybookings')) {
    let listText = '';
    if (supabase) {
      try {
        const {data: rows} = await supabase
          .from('clinic_appointments')
          .select('*')
          .eq('telegram_chat_id', String(chatId))
          .order('appointment_date', {ascending: false})
          .limit(5);
        const apptList = (rows || []) as Array<Record<string, unknown>>;
        if (apptList.length > 0) {
          const docMap = await fetchDoctorDisplayMap(
            supabase,
            apptList.map((r) => (r.doctor_slug ? String(r.doctor_slug) : null)),
          );
          const lines = apptList.map((r) => {
            const docInfo = r.doctor_slug ? docMap.get(String(r.doctor_slug)) : null;
            const docName = docInfo
              ? isAmharic
                ? docInfo.full_name_am || docInfo.full_name_en
                : docInfo.full_name_en
              : null;
            return formatBookingSummaryLine(r, docName, isAmharic);
          });
          listText =
            (isAmharic ? `📋 *የቅርብ ቀጠሮዎችዎ*\n\n` : `📋 *Your Appointments*\n\n`) +
            lines.join('\n\n');
        }
      } catch {
        // Fallback below
      }
    }

    const reply =
      listText ||
      (isAmharic
        ? `📋 ከቴሌግራም መለያዎ ጋር የተያያዘ ቀጠሮ አልተገኘም። አዲስ ቀጠሮ ለመያዝ ከታች ያለውን ቁልፍ ይጫኑ።`
        : `📋 No appointments linked to your Telegram account yet. Tap below to book or enter your manage token.`);

    await sendTelegramReply(
      botToken,
      chatId,
      reply,
      miniAppUrl,
      isAmharic ? '📱 Mini App ክፈት' : '📱 Open Booking App',
    );
    return {ok: true, linked: linkedCount};
  }

  if (text.startsWith('/start') || text.startsWith('/book')) {
    let refSummary = '';
    if (linkedRefRow && supabase) {
      try {
        const docMap = await fetchDoctorDisplayMap(supabase, [
          linkedRefRow.doctor_slug ? String(linkedRefRow.doctor_slug) : null,
        ]);
        const docInfo = linkedRefRow.doctor_slug
          ? docMap.get(String(linkedRefRow.doctor_slug))
          : null;
        const docName = docInfo
          ? isAmharic
            ? docInfo.full_name_am || docInfo.full_name_en
            : docInfo.full_name_en
          : null;
        refSummary = `\n\n✅ *Linked Booking:*\n${formatBookingSummaryLine(
          linkedRefRow,
          docName,
          isAmharic,
        )}`;
      } catch {
        refSummary = '';
      }
    } else if (linkedCount > 0) {
      refSummary = isAmharic
        ? `\n\n✅ ${linkedCount} ቀጠሮ(ዎች) ከዚህ ቴሌግራም መለያ ጋር ተገናኝተዋል። ማንኛውም ለውጥ እዚህ ይደርስዎታል።`
        : `\n\n✅ Linked ${linkedCount} appointment(s) from ${username ? `@${username}` : 'your account'}. All confirmations and schedule updates will arrive here.`;
    }

    const reply = isAmharic
      ? `🏥 *ኮዝሞፖሊታን የውስጥ ደዌ ስፔሻሊቲ ክሊኒክ* (${botHandle})\n\nሰላም ${firstName}! በ24/7 አገልግሎታችን የሀኪም ምክክር ወይም የላቦራቶሪ ቀጠሮ ለመያዝ ከታች ያለውን ቁልፍ ይጫኑ።\n📍 ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን\n📞 +251 91 127 7655${refSummary}`
      : `🏥 *Cosmopolitan Internal Medicine Speciality Clinic* (${botHandle})\n\nWelcome, ${firstName}! Open 24/7 in Kirkos, Addis Ababa.\nTap below to schedule a visit or manage your bookings:\n\n📍 Bulgaria area, next to St. Michael Church\n📞 +251 91 127 7655${refSummary}`;
    await sendTelegramReply(
      botToken,
      chatId,
      reply,
      miniAppUrl,
      isAmharic ? '📅 ቀጠሮ ይያዙ' : '📅 Book / Manage Visit',
    );
    return {ok: true, linked: linkedCount};
  }

  if (text.startsWith('/contact') || text.startsWith('/help')) {
    const reply =
      `*Cosmopolitan Clinic — Contact & Hours*\n\n` +
      `🕒 Open 24/7 (Appointments recommended)\n` +
      `📍 Bulgaria area, next to St. Michael Church, Kirkos Sub-city, Addis Ababa (Plus Code: XPWV+HPF)\n` +
      `📞 +251 91 127 7655 / +251 97 788 7755\n` +
      `💬 Telegram: ${botHandle}\n` +
      `📧 cosmopolitan.addis.01@gmail.com`;
    await sendTelegramReply(botToken, chatId, reply, miniAppUrl, '📅 Book Appointment');
    return {ok: true, linked: linkedCount};
  }

  await sendTelegramReply(
    botToken,
    chatId,
    `Hello ${firstName}! Tap below to book or manage your Cosmopolitan Clinic appointment via ${botHandle}:`,
    miniAppUrl,
    '📅 Open Booking App',
  );
  return {ok: true, linked: linkedCount};
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const mode = getQueryParam(req, 'mode');
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const webhookSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  const siteUrl = getSiteUrl();
  const miniAppUrl = getMiniAppUrl();

  if (mode === 'setup') {
    if (req.method !== 'POST' && req.method !== 'GET') {
      return res.status(405).json({detail: 'Method not allowed'});
    }
    if (!botToken) {
      return res.status(500).json({detail: 'TELEGRAM_BOT_TOKEN not configured'});
    }

    const headerSecret = getHeader(req, 'x-telegram-bot-api-secret-token');
    const querySecret = getQueryParam(req, 'secret');
    const authHeader = getHeader(req, 'authorization');
    const secretAuthorized = Boolean(
      webhookSecret && (headerSecret === webhookSecret || querySecret === webhookSecret),
    );

    if (!secretAuthorized) {
      try {
        const supabase = getSupabaseAdmin();
        await verifyStaffCaller(supabase, authHeader);
      } catch (err) {
        if (err instanceof AdminAuthError) {
          return res.status(err.status).json({detail: err.message});
        }
        return res.status(401).json({detail: 'Staff auth or webhook secret required.'});
      }
    }

    try {
      const setupResult = await configureTelegramBot({
        botToken,
        siteUrl,
        miniAppUrl,
        webhookSecret: webhookSecret || undefined,
      });
      return res.status(200).json(setupResult);
    } catch (err) {
      return res.status(502).json({
        detail: err instanceof Error ? err.message : 'Failed to configure Telegram bot.',
      });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({detail: 'Method not allowed'});
  }

  if (webhookSecret) {
    const receivedSecret = getHeader(req, 'x-telegram-bot-api-secret-token');
    if (receivedSecret !== webhookSecret) {
      return res.status(403).json({detail: 'Forbidden'});
    }
  }

  if (!botToken) {
    return res.status(500).json({detail: 'TELEGRAM_BOT_TOKEN not configured'});
  }

  let supabase: SupabaseClient | null = null;
  try {
    supabase = getSupabaseAdmin();
  } catch {
    supabase = null;
  }

  try {
    const update = parseJsonBody<TelegramUpdate>(req);
    await processTelegramUpdate({update, botToken, miniAppUrl, supabase});
    return res.status(200).json({ok: true});
  } catch {
    return res.status(200).json({ok: true});
  }
}
