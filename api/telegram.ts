import {
  type ApiRequest,
  type ApiResponse,
  getHeader,
  parseJsonBody,
} from './_lib/supabaseAdmin.js';

interface TelegramUpdate {
  message?: {
    chat: {id: number};
    text?: string;
    from?: {first_name?: string; language_code?: string};
  };
}

async function sendTelegramMessage(
  botToken: string,
  chatId: number,
  text: string,
  miniAppUrl: string,
  buttonLabel: string,
) {
  await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[{text: buttonLabel, web_app: {url: miniAppUrl}}]],
      },
    }),
  });
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({detail: 'Method not allowed'});
  }

  const expectedSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  if (expectedSecret) {
    const receivedSecret = getHeader(req, 'x-telegram-bot-api-secret-token');
    if (receivedSecret !== expectedSecret) {
      return res.status(403).json({detail: 'Forbidden'});
    }
  }

  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!botToken) {
    return res.status(500).json({detail: 'TELEGRAM_BOT_TOKEN not configured'});
  }

  const siteUrl = (process.env.PUBLIC_SITE_URL || 'https://cosmopolitanclinic.et').replace(/\/+$/, '');
  const miniAppUrl = (process.env.MINI_APP_URL || `${siteUrl}/?miniapp=1`).trim();

  try {
    const update = parseJsonBody<TelegramUpdate>(req);
    const message = update?.message;
    if (!message) {
      return res.status(200).json({ok: true});
    }

    const chatId = message.chat.id;
    const text = (message.text || '').trim();
    const firstName = message.from?.first_name || 'there';
    const isAmharic = (message.from?.language_code || '').startsWith('am');

    if (text.startsWith('/start') || text.startsWith('/book')) {
      const reply = isAmharic
        ? `🏥 *ኮዝሞፖሊታን የውስጥ ደዌ ስፔሻሊቲ ክሊኒክ*\n\nሰላም ${firstName}! በ24/7 አገልግሎታችን የሀኪም ምክክር ወይም የላቦራቶሪ ቀጠሮ ለመያዝ ከታች ያለውን ቁልፍ ይጫኑ።\n📍 ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን\n📞 +251 91 127 7655`
        : `🏥 *Cosmopolitan Internal Medicine Speciality Clinic*\n\nWelcome, ${firstName}! Open 24/7 in Kirkos, Addis Ababa.\nTap below to schedule a consultation or diagnostic lab visit:\n\n📍 Bulgaria area, next to St. Michael Church\n📞 +251 91 127 7655`;
      await sendTelegramMessage(
        botToken,
        chatId,
        reply,
        miniAppUrl,
        isAmharic ? '📅 ቀጠሮ ይያዙ' : '📅 Book Appointment',
      );
      return res.status(200).json({ok: true});
    }

    if (text.startsWith('/contact') || text.startsWith('/help')) {
      const reply =
        `*Cosmopolitan Clinic — Contact & Hours*\n\n` +
        `🕒 Open 24/7 (Appointments recommended)\n` +
        `📍 Bulgaria area, next to St. Michael Church, Kirkos Sub-city, Addis Ababa (Plus Code: XPWV+HPF)\n` +
        `📞 +251 91 127 7655 / +251 97 788 7755\n` +
        `📧 cosmopolitan.addis.01@gmail.com`;
      await sendTelegramMessage(botToken, chatId, reply, miniAppUrl, '📅 Book Appointment');
      return res.status(200).json({ok: true});
    }

    await sendTelegramMessage(
      botToken,
      chatId,
      `Hello ${firstName}! Tap below to book or manage your Cosmopolitan Clinic appointment:`,
      miniAppUrl,
      '📅 Open Booking App',
    );
    return res.status(200).json({ok: true});
  } catch {
    return res.status(200).json({ok: true});
  }
}
