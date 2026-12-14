// Supabase Edge Function (Deno): send-reminder
// Triggered every 5 minutes by pg_cron via pg_net HTTP POST.
// Sends privacy-safe 24h and 2h Telegram appointment reminders (never sends medical results or sensitive PII).

import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') || '';

function addisNow(): Date {
  // Africa/Addis_Ababa is UTC+3 year-round (no DST)
  return new Date(Date.now() + 3 * 60 * 60 * 1000);
}

function buildReminderMessage(
  lang: string,
  windowLabel: '24h' | '2h',
  row: {
    reference_code: string;
    patient_name: string;
    appointment_date: string;
    start_time: string;
  },
): string {
  if (lang === 'am') {
    const lead =
      windowLabel === '24h'
        ? 'ቀጠሮዎ ነገ መሆኑን እናስታውሳለን።'
        : 'ቀጠሮዎ በ2 ሰዓት ውስጥ መሆኑን እናስታውሳለን።';
    return (
      `🏥 *ኮዝሞፖሊታን የውስጥ ደዌ ስፔሻሊቲ ክሊኒክ*\n\n` +
      `ሰላም ${row.patient_name}፣ ${lead}\n` +
      `📋 መለያ: \`${row.reference_code}\`\n` +
      `📅 ቀን: ${row.appointment_date}\n` +
      `🕐 ሰዓት: ${row.start_time} (EAT)\n` +
      `📍 ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን\n` +
      `📞 +251 91 127 7655`
    );
  }
  if (lang === 'om') {
    const lead =
      windowLabel === '24h'
        ? 'Beellamni keessan boru ta’uu isin yaadachiisna.'
        : 'Beellamni keessan sa’aatii 2 keessatti ta’uu isin yaadachiisna.';
    return (
      `🏥 *Kilinika Ispeeshaalistii Yaala Keessoo Kozmopolitaan*\n\n` +
      `Akkam ${row.patient_name}, ${lead}\n` +
      `📋 Wabii: \`${row.reference_code}\`\n` +
      `📅 Guyyaa: ${row.appointment_date}\n` +
      `🕐 Sa’aatii: ${row.start_time} (EAT)\n` +
      `📍 Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el\n` +
      `📞 +251 91 127 7655`
    );
  }
  const lead =
    windowLabel === '24h'
      ? 'This is a reminder for your appointment tomorrow.'
      : 'Your clinic appointment is in about 2 hours.';
  return (
    `🏥 *Cosmopolitan Internal Medicine Speciality Clinic*\n\n` +
    `Hello ${row.patient_name}, ${lead}\n` +
    `📋 Ref: \`${row.reference_code}\`\n` +
    `📅 Date: ${row.appointment_date}\n` +
    `🕐 Time: ${row.start_time} (EAT)\n` +
    `📍 Bulgaria area, next to St. Michael Church, Addis Ababa\n` +
    `📞 +251 91 127 7655`
  );
}

async function sendTelegram(chatId: string, text: string): Promise<boolean> {
  if (!TELEGRAM_BOT_TOKEN || !chatId) return false;
  try {
    const resp = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({chat_id: chatId, text, parse_mode: 'Markdown'}),
    });
    const data = await resp.json();
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({error: 'Method not allowed'}), {
      status: 405,
      headers: {'Content-Type': 'application/json'},
    });
  }

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !TELEGRAM_BOT_TOKEN) {
    return new Response(JSON.stringify({error: 'Missing environment configuration'}), {
      status: 500,
      headers: {'Content-Type': 'application/json'},
    });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const nowEat = addisNow();
  const todayIso = nowEat.toISOString().slice(0, 10);
  const tomorrowIso = new Date(nowEat.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const {data: rows, error} = await supabase
    .from('clinic_appointments')
    .select(
      'id, reference_code, patient_name, appointment_date, start_time, preferred_language, telegram_chat_id, reminder_24h_sent, reminder_2h_sent',
    )
    .in('status', ['pending', 'confirmed'])
    .neq('telegram_chat_id', '')
    .gte('appointment_date', todayIso)
    .lte('appointment_date', tomorrowIso);

  if (error) {
    return new Response(JSON.stringify({error: error.message}), {
      status: 500,
      headers: {'Content-Type': 'application/json'},
    });
  }

  let sent24 = 0;
  let sent2 = 0;

  for (const row of rows || []) {
    const apptMs = Date.parse(`${row.appointment_date}T${row.start_time}:00Z`);
    const diffHours = (apptMs - nowEat.getTime()) / (1000 * 60 * 60);

    if (!row.reminder_2h_sent && diffHours > 0 && diffHours <= 2.25) {
      const ok = await sendTelegram(
        row.telegram_chat_id,
        buildReminderMessage(row.preferred_language, '2h', row),
      );
      if (ok) {
        await supabase
          .from('clinic_appointments')
          .update({reminder_2h_sent: true})
          .eq('id', row.id);
        sent2 += 1;
      }
    } else if (!row.reminder_24h_sent && diffHours > 2.25 && diffHours <= 24.5) {
      const ok = await sendTelegram(
        row.telegram_chat_id,
        buildReminderMessage(row.preferred_language, '24h', row),
      );
      if (ok) {
        await supabase
          .from('clinic_appointments')
          .update({reminder_24h_sent: true})
          .eq('id', row.id);
        sent24 += 1;
      }
    }
  }

  return new Response(JSON.stringify({ok: true, sent24, sent2}), {
    status: 200,
    headers: {'Content-Type': 'application/json'},
  });
});
