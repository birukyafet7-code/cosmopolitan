"""Notification and reminder dispatchers with strict PII minimization."""

import json
import logging
import urllib.error
import urllib.request
from django.conf import settings
from django.core.mail import send_mail
from clinic.calendar_utils import gregorian_to_ethiopian
from clinic.models import Appointment, Reminder

logger = logging.getLogger(__name__)

CLINIC_ADDRESS_BY_LANG = {
    "en": "Bulgaria area, next to St. Michael Church, Kirkos Sub-city, Woreda 06, Addis Ababa (Plus Code: XPWV+HPF)",
    "am": "ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን፣ ቂርቆስ ክፍለ ከተማ ወረዳ 06፣ አዲስ አበባ (XPWV+HPF)",
    "om": "Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el, Qirqoos Aanaa 06, Finfinnee (XPWV+HPF)",
}


def build_reminder_message(appointment: Appointment, reminder_type: str) -> tuple[str, str]:
    """Build (subject, body) in patient's preferred language. Never includes passport numbers or results."""
    lang = appointment.patient.preferred_language or "en"
    eth = gregorian_to_ethiopian(appointment.appointment_date)
    eth_display = eth["display_am"] if lang == "am" else eth["display_en"]
    time_str = appointment.start_time.strftime("%H:%M")
    date_str = f"{appointment.appointment_date.isoformat()} ({eth_display})"
    address = CLINIC_ADDRESS_BY_LANG.get(lang, CLINIC_ADDRESS_BY_LANG["en"])

    service_label = (
        appointment.specialty.name_am
        if lang == "am" and appointment.specialty
        else appointment.specialty.name_en
        if appointment.specialty
        else appointment.service.title_am
        if lang == "am" and appointment.service
        else appointment.service.title_en
        if appointment.service
        else appointment.get_booking_type_display()
    )

    visa_line = ""
    if appointment.booking_type == "visa":
        if lang == "am":
            visa_line = "\nማሳሰቢያ፡ ዋናውን ፓስፖርት፣ የታተመ የዋፊድ ወረቀት እና የፓስፖርት ፎቶ ይዘው ይምጡ።"
        elif lang == "om":
            visa_line = "\nYaadachiisa: Paaspoortii orijinaalaa, waraqaa Wafid maxxanfamee fi suuraa paaspoortii qabadhaa koottaa."
        else:
            visa_line = "\nVisa checklist: Please bring your original passport, printed Wafid slip, and passport photos."

    if lang == "am":
        headers = {
            "confirmation": "የቀጠሮ ማረጋገጫ — ኮዝሞፖሊታን የውስጥ ደዌ ስፔሻሊቲ ክሊኒክ",
            "24h": "የነገ የቀጠሮ ማስታወሻ (24 ሰዓት) — ኮዝሞፖሊታን ክሊኒክ",
            "2h": "የዛሬ የቀጠሮ ማስታወሻ (2 ሰዓት) — ኮዝሞፖሊታን ክሊኒክ",
        }
        subject = headers.get(reminder_type, headers["confirmation"])
        body = (
            f"{subject}\n"
            f"መለያ ቁጥር: {appointment.reference_code}\n"
            f"አገልግሎት: {service_label}\n"
            f"ቀንና ሰዓት: {date_str} · {time_str}\n"
            f"አድራሻ: {address}"
            f"{visa_line}\n"
            "ለድንገተኛ ጉዳይ በአካል ይምጡ ወይም ወደ +251 91 127 7655 ይደውሉ።"
        )
        return subject, body

    if lang == "om":
        headers = {
            "confirmation": "Mirkaneessa Beellamaa — Kilinika Kozmopolitaan",
            "24h": "Yaadachiisa Beellamaa (Sa’aatii 24) — Kilinika Kozmopolitaan",
            "2h": "Yaadachiisa Beellamaa (Sa’aatii 2) — Kilinika Kozmopolitaan",
        }
        subject = headers.get(reminder_type, headers["confirmation"])
        body = (
            f"{subject}\n"
            f"Lakkoofsa Wabii: {appointment.reference_code}\n"
            f"Tajaajila: {service_label}\n"
            f"Guyyaa fi Sa’aatii: {date_str} · {time_str}\n"
            f"Teessoo: {address}"
            f"{visa_line}\n"
            "Dhimma ariifachiisaaf qaamaan koottaa ykn +251 91 127 7655 irratti bilbilaa."
        )
        return subject, body

    headers = {
        "confirmation": "Appointment Confirmation — Cosmopolitan Internal Medicine Speciality Clinic",
        "24h": "24-Hour Appointment Reminder — Cosmopolitan Clinic",
        "2h": "2-Hour Appointment Reminder — Cosmopolitan Clinic",
    }
    subject = headers.get(reminder_type, headers["confirmation"])
    body = (
        f"{subject}\n"
        f"Reference: {appointment.reference_code}\n"
        f"Service: {service_label}\n"
        f"Date & Time: {date_str} at {time_str} EAT\n"
        f"Address: {address}"
        f"{visa_line}\n"
        "For emergencies, come in or call +251 91 127 7655 immediately."
    )
    return subject, body


def send_telegram_text(chat_id: int | str, text: str) -> tuple[bool, str]:
    token = getattr(settings, "TELEGRAM_BOT_TOKEN", "")
    if not token:
        return False, "TELEGRAM_BOT_TOKEN not configured"

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = json.dumps({"chat_id": chat_id, "text": text}).encode("utf-8")
    req = urllib.request.Request(
        url, data=payload, headers={"Content-Type": "application/json"}, method="POST"
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            if body.get("ok"):
                return True, ""
            return False, str(body.get("description", "Telegram API returned error"))
    except urllib.error.URLError as exc:
        return False, str(exc)


def send_sms_text(phone_e164: str, text: str) -> tuple[bool, str]:
    provider = getattr(settings, "SMS_PROVIDER", "disabled").lower()
    if provider == "disabled":
        # [CONFIRM: integrate Ethio Telecom / AfroMessage / Geezsms local SMS provider]
        logger.info("SMS provider disabled; reminder for %s skipped cleanly.", phone_e164)
        return False, "[CONFIRM: local Ethiopian SMS gateway provider not yet configured]"
    return False, f"Unsupported SMS_PROVIDER: {provider}"


def dispatch_single_reminder(reminder: Reminder) -> tuple[bool, str]:
    appointment = reminder.appointment
    subject, body = build_reminder_message(appointment, reminder.reminder_type)

    if reminder.channel == "telegram":
        chat_id = appointment.patient.telegram_user_id
        if not chat_id:
            return False, "Patient has no Telegram user ID linked"
        return send_telegram_text(chat_id, body)

    if reminder.channel == "email":
        recipient = appointment.patient.email
        if not recipient:
            return False, "Patient has no email address"
        try:
            send_mail(
                subject=subject,
                message=body,
                from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "cosmopolitan.addis.01@gmail.com"),
                recipient_list=[recipient],
                fail_silently=False,
            )
            return True, ""
        except Exception as exc:
            return False, str(exc)

    if reminder.channel == "sms":
        return send_sms_text(appointment.patient.phone_e164, body)

    return False, f"Unknown channel: {reminder.channel}"


def notify_staff_booking_event(appointment: Appointment, event_label: str) -> None:
    """Send non-sensitive reception alert to TELEGRAM_STAFF_CHAT_ID when configured."""
    staff_chat_id = getattr(settings, "TELEGRAM_STAFF_CHAT_ID", "")
    if not staff_chat_id:
        return
    msg = (
        f"[Reception Alert: {event_label}]\n"
        f"Ref: {appointment.reference_code}\n"
        f"Type: {appointment.booking_type} ({appointment.source})\n"
        f"Date: {appointment.appointment_date.isoformat()} {appointment.start_time.strftime('%H:%M')} EAT\n"
        f"Status: {appointment.status}"
    )
    ok, err = send_telegram_text(staff_chat_id, msg)
    if not ok:
        logger.warning("Staff Telegram notification failed: %s", err)
