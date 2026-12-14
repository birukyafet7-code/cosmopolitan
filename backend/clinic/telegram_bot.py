"""Telegram booking bot (@cosmopolitanmedical) running in webhook mode against Django models."""

from datetime import date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import Command, CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.fsm.storage.base import BaseStorage, StorageKey
from aiogram.types import CallbackQuery, InlineKeyboardButton, Message, Update, WebAppInfo
from aiogram.utils.keyboard import InlineKeyboardBuilder
from asgiref.sync import async_to_sync, sync_to_async
from django.conf import settings
from django.core.cache import cache
from django.core.exceptions import ValidationError

from clinic.calendar_utils import gregorian_to_ethiopian
from clinic.models import Appointment, DestinationRequirement, PatientContact, Service, Specialty
from clinic.services.booking import SlotUnavailableError, create_appointment, get_available_slots

ADDIS_TZ = ZoneInfo("Africa/Addis_Ababa")


class DjangoCacheFSMStorage(BaseStorage):
    """Multi-worker safe aiogram FSM storage backed by Django cache."""

    def __init__(self, ttl_seconds: int = 3600) -> None:
        self.ttl_seconds = ttl_seconds

    def _key(self, key: StorageKey, suffix: str) -> str:
        return f"tg_fsm:{key.bot_id}:{key.chat_id}:{key.user_id}:{suffix}"

    async def set_state(self, key: StorageKey, state: State | str | None = None) -> None:
        state_val = state.state if isinstance(state, State) else state
        cache_key = self._key(key, "state")
        if state_val is None:
            await sync_to_async(cache.delete)(cache_key)
        else:
            await sync_to_async(cache.set)(cache_key, state_val, self.ttl_seconds)

    async def get_state(self, key: StorageKey) -> str | None:
        return await sync_to_async(cache.get)(self._key(key, "state"))

    async def set_data(self, key: StorageKey, data: dict[str, Any]) -> None:
        await sync_to_async(cache.set)(self._key(key, "data"), data, self.ttl_seconds)

    async def get_data(self, key: StorageKey) -> dict[str, Any]:
        return (await sync_to_async(cache.get)(self._key(key, "data"))) or {}

    async def close(self) -> None:
        return None


class BookingFlow(StatesGroup):
    choosing_type = State()
    choosing_detail = State()
    choosing_date = State()
    choosing_slot = State()
    entering_name = State()
    entering_phone = State()
    confirming = State()


TEXTS = {
    "en": {
        "welcome": (
            "Welcome to Cosmopolitan Internal Medicine Speciality Clinic (Addis Ababa).\n"
            "Open 24/7 · Wafid (GCC) Approved · Bahrain LMRA Authorized.\n\n"
            "For emergencies, come in or call +251 91 127 7655 immediately. "
            "Bot booking is for non-urgent visits.\n"
            "Pricing: Contact us for pricing."
        ),
        "choose_type": "Select the type of non-urgent visit:",
        "choose_specialty": "Select internal medicine or specialist clinic:",
        "choose_dest": "Select your destination country for Wafid / LMRA medical:",
        "choose_date": "Choose a preferred date (Addis Ababa time):",
        "choose_slot": "Select an available time slot:",
        "no_slots": "No online slots left on that date. Please choose another day or call +251 91 127 7655.",
        "ask_name": "Please send the patient's full name:",
        "ask_phone": "Please send an Ethiopian phone number (e.g. +251 91 127 7655 or 0911277655):",
        "confirm_prompt": "Confirm booking request?\n{summary}\n\nConsent: Clinic uses these details solely to schedule and confirm your appointment.",
        "booked": (
            "Appointment confirmed!\n"
            "Reference: {ref}\n"
            "Date: {date} ({eth})\n"
            "Time: {time} EAT\n"
            "Address: Bulgaria area, next to St. Michael Church, Kirkos, Addis Ababa (XPWV+HPF)\n"
            "{visa_note}"
        ),
        "location": (
            "Cosmopolitan Internal Medicine Speciality Clinic\n"
            "Address: Bulgaria area, next to St. Michael Church, Kirkos Sub-city, Woreda 06, Addis Ababa\n"
            "Plus Code: XPWV+HPF\n"
            "Hours: Open 24/7. Appointments recommended.\n"
            "Phones: +251 91 127 7655 / +251 97 788 7755\n"
            "Email: cosmopolitan.addis.01@gmail.com\n"
            "Accessibility: Wheelchair-accessible entrance and restroom\n"
            "Pricing: Contact us for pricing.\n"
            "Google Maps: https://maps.google.com/?q=XPWV%2BHPF+Addis+Ababa"
        ),
    },
    "am": {
        "welcome": (
            "እንኳን ወደ ኮዝሞፖሊታን የውስጥ ደዌ ስፔሻሊቲ ክሊኒክ (አዲስ አበባ) በደህና መጡ።\n"
            "24/7 ክፍት · የዋፊድ (GCC) እውቅና ያለው · የባህሬን LMRA የተፈቀደ።\n\n"
            "ለድንገተኛ ጉዳይ በአካል ይምጡ ወይም ወዲያውኑ ወደ +251 91 127 7655 ይደውሉ።\n"
            "ዋጋ ለማወቅ ያነጋግሩን።"
        ),
        "choose_type": "የጉብኝት ዓይነት ይምረጡ፡",
        "choose_specialty": "የውስጥ ደዌ ወይም ስፔሻሊስት ክሊኒክ ይምረጡ፡",
        "choose_dest": "የመድረሻ ሀገር ይምረጡ፡",
        "choose_date": "ቀን ይምረጡ (የአዲስ አበባ ሰዓት)፡",
        "choose_slot": "ክፍት ሰዓት ይምረጡ፡",
        "no_slots": "በዚህ ቀን ክፍት ሰዓት የለም። ሌላ ቀን ይምረጡ ወይም በ+251 91 127 7655 ይደውሉ።",
        "ask_name": "እባክዎ የታካሚውን ሙሉ ስም ይላኩ፡",
        "ask_phone": "የኢትዮጵያ ስልክ ቁጥር ይላኩ (ለምሳሌ 0911277655 ወይም +251911277655)፡",
        "confirm_prompt": "ቀጠሮውን ያረጋግጡ?\n{summary}\n\nመረጃው ቀጠሮ ለማስያዝ ብቻ ይውላል።",
        "booked": (
            "ቀጠሮዎ ተመዝግቧል!\n"
            "መለያ ቁጥር: {ref}\n"
            "ቀን: {date} ({eth})\n"
            "ሰዓት: {time}\n"
            "አድራሻ: ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን፣ ቂርቆስ (XPWV+HPF)\n"
            "{visa_note}"
        ),
        "location": (
            "ኮዝሞፖሊታን የውስጥ ደዌ ስፔሻሊቲ ክሊኒክ\n"
            "አድራሻ: ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን፣ ቂርቆስ ወረዳ 06\n"
            "Plus Code: XPWV+HPF\n"
            "ሰዓት: 24/7 ክፍት (ቀጠሮ ይመከራል)\n"
            "ስልክ: +251 91 127 7655 / +251 97 788 7755\n"
            "ዋጋ ለማወቅ ያነጋግሩን።\n"
            "ካርታ: https://maps.google.com/?q=XPWV%2BHPF+Addis+Ababa"
        ),
    },
    "om": {
        "welcome": (
            "Baga gara Kilinika Ispeeshaalistii Yaala Keessoo Kozmopolitaan (Finfinnee) nagaan dhuftan.\n"
            "24/7 Banaadha · Wafid (GCC) Ragga’e · LMRA Bahireen Eeyyamame.\n\n"
            "Dhimma ariifachiisaaf qaamaan koottaa ykn +251 91 127 7655 irratti bilbilaa.\n"
            "Gatii baruuf nu qunnamaa."
        ),
        "choose_type": "Gosa daawwannaa filadhaa:",
        "choose_specialty": "Yaala keessoo ykn ispeeshaalistii filadhaa:",
        "choose_dest": "Biyya imalaa filadhaa:",
        "choose_date": "Guyyaa filadhaa:",
        "choose_slot": "Sa’aatii banaa filadhaa:",
        "no_slots": "Guyyaa kana sa’aatiin banaa hin jiru. Guyyaa biraa filadhaa ykn +251 91 127 7655 bilbilaa.",
        "ask_name": "Maaloo maqaa guutuu dhukkubsataa barreessaa:",
        "ask_phone": "Lakkoofsa bilbilaa Itoophiyaa galchaa (fkn 0911277655 ykn +251911277655):",
        "confirm_prompt": "Beellama mirkaneessituu?\n{summary}",
        "booked": (
            "Beellamni keessan mirkanaa’eera!\n"
            "Lakkoofsa Wabii: {ref}\n"
            "Guyyaa: {date} ({eth})\n"
            "Sa’aatii: {time}\n"
            "Teessoo: Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el (XPWV+HPF)\n"
            "{visa_note}"
        ),
        "location": (
            "Kilinika Ispeeshaalistii Yaala Keessoo Kozmopolitaan\n"
            "Teessoo: Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el, Qirqoos Aanaa 06\n"
            "Plus Code: XPWV+HPF\n"
            "Sa’aatii: 24/7 Banaadha\n"
            "Bilbila: +251 91 127 7655 / +251 97 788 7755\n"
            "Gatii baruuf nu qunnamaa.\n"
            "Kaartaa: https://maps.google.com/?q=XPWV%2BHPF+Addis+Ababa"
        ),
    },
}

router = Router()


async def _get_user_lang(telegram_user_id: int | None, state: FSMContext) -> str:
    data = await state.get_data()
    if data.get("lang") in {"en", "am", "om"}:
        return data["lang"]
    if telegram_user_id:
        patient = await sync_to_async(
            lambda: PatientContact.objects.filter(telegram_user_id=telegram_user_id).first()
        )()
        if patient and patient.preferred_language in {"en", "am", "om"}:
            return patient.preferred_language
    return "en"


def _main_menu_keyboard(lang: str) -> InlineKeyboardBuilder:
    kb = InlineKeyboardBuilder()
    mini_app_url = getattr(settings, "MINI_APP_URL", "https://cosmopolitanclinic.et/?miniapp=1")

    labels = {
        "en": ("Book Appointment", "Visa Medical Checklist", "My Bookings", "Open Mini App", "Location & Hours"),
        "am": ("ቀጠሮ ይያዙ", "የቪዛ ሰነድ መመሪያ", "የኔ ቀጠሮዎች", "Mini App ክፈት", "አድራሻ እና ሰዓት"),
        "om": ("Beellama Qabadhaa", "Tarree Viizaa", "Beellama Koo", "Mini App Bani", "Teessoo & Sa’aatii"),
    }[lang]

    kb.button(text=labels[0], callback_data="menu:book")
    kb.button(text=labels[1], callback_data="menu:visa")
    kb.button(text=labels[2], callback_data="menu:mybookings")
    if mini_app_url.startswith("https://"):
        kb.row(InlineKeyboardButton(text=labels[3], web_app=WebAppInfo(url=mini_app_url)))
    kb.button(text=labels[4], callback_data="menu:location")
    kb.row(
        InlineKeyboardButton(text="EN", callback_data="lang:en"),
        InlineKeyboardButton(text="አማርኛ", callback_data="lang:am"),
        InlineKeyboardButton(text="Afaan Oromoo", callback_data="lang:om"),
    )
    kb.adjust(2, 2, 1, 3)
    return kb


def _format_visa_checklist(dest: DestinationRequirement, lang: str) -> str:
    country = (
        dest.country_name_am
        if lang == "am"
        else dest.country_name_om or dest.country_name_en
        if lang == "om"
        else dest.country_name_en
    )
    validity = (
        dest.passport_validity_note_am
        if lang == "am"
        else dest.passport_validity_note_om or dest.passport_validity_note_en
        if lang == "om"
        else dest.passport_validity_note_en
    )
    photo = (
        dest.photo_spec_am
        if lang == "am"
        else dest.photo_spec_om or dest.photo_spec_en
        if lang == "om"
        else dest.photo_spec_en
    )
    extras = (
        dest.extra_documents_am
        if lang == "am"
        else dest.extra_documents_om or dest.extra_documents_en
        if lang == "om"
        else dest.extra_documents_en
    )
    notes = (
        dest.notes_am
        if lang == "am"
        else dest.notes_om or dest.notes_en
        if lang == "om"
        else dest.notes_en
    )
    verified = dest.last_verified.isoformat() if dest.last_verified else "[CONFIRM]"
    extras_text = "\n".join(f"• {item}" for item in (extras or []))
    return (
        f"Wafid / Visa Checklist — {country}\n\n"
        "Core items:\n"
        "• Printed Wafid appointment slip (time-limited; complete within slip validity [CONFIRM wording])\n"
        "• Original valid passport\n"
        "• Clear passport bio-data photocopies\n"
        "• Recent passport photographs\n\n"
        f"Passport validity: {validity}\n"
        f"Photo spec: {photo}\n"
        f"Extras:\n{extras_text}\n"
        f"Notes: {notes}\n\n"
        f"Last verified: {verified}\n"
        "Requirements can change. Confirm with the clinic: +251 91 127 7655."
    )


async def _send_visa_country(target: Message, code: str, lang: str) -> None:
    dest = await sync_to_async(
        lambda: DestinationRequirement.objects.filter(country_code=code.upper(), is_active=True).first()
    )()
    if dest is None:
        dest = await sync_to_async(lambda: DestinationRequirement.objects.filter(is_active=True).first())()
    if dest is None:
        await target.answer("No destination checklists configured yet.")
        return

    kb = InlineKeyboardBuilder()
    kb.button(text="Book Visa Medical", callback_data=f"start_visa:{dest.country_code}")
    kb.button(text="All Countries", callback_data="menu:visa")
    kb.adjust(2)
    await target.answer(_format_visa_checklist(dest, lang), reply_markup=kb.as_markup())


@router.message(CommandStart())
async def cmd_start(message: Message, state: FSMContext) -> None:
    await state.clear()
    lang = await _get_user_lang(message.from_user.id if message.from_user else None, state)
    parts = (message.text or "").split(maxsplit=1)
    payload = parts[1].strip() if len(parts) > 1 else ""

    if payload.startswith("visa_"):
        code = payload.replace("visa_", "", 1).strip().upper()
        await _send_visa_country(message, code, lang)
        return

    if payload == "book":
        await state.set_state(BookingFlow.choosing_type)
        kb = InlineKeyboardBuilder()
        kb.button(text="Internal Medicine / Specialist", callback_data="btype:consultation")
        kb.button(text="Diagnostic Lab", callback_data="btype:lab")
        kb.button(text="Wafid / Visa Medical", callback_data="btype:visa")
        kb.adjust(1)
        await message.answer(TEXTS[lang]["choose_type"], reply_markup=kb.as_markup())
        return

    await message.answer(TEXTS[lang]["welcome"], reply_markup=_main_menu_keyboard(lang).as_markup())


@router.message(Command("visa"))
async def cmd_visa(message: Message, state: FSMContext) -> None:
    lang = await _get_user_lang(message.from_user.id if message.from_user else None, state)
    await _show_visa_countries(message, lang)


@router.message(Command("location", "hours", "pricing"))
async def cmd_location(message: Message, state: FSMContext) -> None:
    lang = await _get_user_lang(message.from_user.id if message.from_user else None, state)
    await message.answer(TEXTS[lang]["location"])


@router.message(Command("mybookings"))
async def cmd_mybookings(message: Message, state: FSMContext) -> None:
    user_id = message.from_user.id if message.from_user else None
    await _show_my_bookings(message, user_id)


@router.message(Command("book"))
async def cmd_book(message: Message, state: FSMContext) -> None:
    lang = await _get_user_lang(message.from_user.id if message.from_user else None, state)
    await state.set_state(BookingFlow.choosing_type)
    kb = InlineKeyboardBuilder()
    kb.button(text="Internal Medicine / Specialist", callback_data="btype:consultation")
    kb.button(text="Diagnostic Lab", callback_data="btype:lab")
    kb.button(text="Wafid / Visa Medical", callback_data="btype:visa")
    kb.adjust(1)
    await message.answer(TEXTS[lang]["choose_type"], reply_markup=kb.as_markup())


async def _show_visa_countries(message: Message, lang: str) -> None:
    countries = await sync_to_async(
        lambda: list(DestinationRequirement.objects.filter(is_active=True).order_by("country_name_en"))
    )()
    kb = InlineKeyboardBuilder()
    for c in countries:
        name = c.country_name_am if lang == "am" else c.country_name_en
        kb.button(text=name, callback_data=f"visacountry:{c.country_code}")
    kb.adjust(2)
    await message.answer(TEXTS[lang]["choose_dest"], reply_markup=kb.as_markup())


async def _show_my_bookings(message: Message, telegram_user_id: int | None) -> None:
    if not telegram_user_id:
        await message.answer("No Telegram user ID found.")
        return
    appts = await sync_to_async(
        lambda: list(
            Appointment.objects.filter(patient__telegram_user_id=telegram_user_id)
            .exclude(status="cancelled")
            .order_by("appointment_date", "start_time")[:5]
        )
    )()
    if not appts:
        await message.answer("You have no active bookings linked to this Telegram account yet.")
        return
    lines = ["Your Active Bookings:"]
    for a in appts:
        eth = gregorian_to_ethiopian(a.appointment_date)
        lines.append(
            f"• {a.reference_code} — {a.appointment_date.isoformat()} ({eth['display_en']}) at {a.start_time.strftime('%H:%M')} [{a.status}]"
        )
    lines.append("\nTo reschedule or cancel, open the Mini App or call +251 91 127 7655.")
    await message.answer("\n".join(lines))


@router.callback_query(F.data.startswith("lang:"))
async def cb_lang(call: CallbackQuery, state: FSMContext) -> None:
    lang = call.data.split(":", 1)[1]
    if lang not in {"en", "am", "om"}:
        lang = "en"
    await state.update_data(lang=lang)
    if call.from_user:
        await sync_to_async(
            lambda: PatientContact.objects.filter(telegram_user_id=call.from_user.id).update(
                preferred_language=lang
            )
        )()
    await call.message.answer(TEXTS[lang]["welcome"], reply_markup=_main_menu_keyboard(lang).as_markup())
    await call.answer()


@router.callback_query(F.data == "menu:location")
async def cb_location(call: CallbackQuery, state: FSMContext) -> None:
    lang = await _get_user_lang(call.from_user.id if call.from_user else None, state)
    await call.message.answer(TEXTS[lang]["location"])
    await call.answer()


@router.callback_query(F.data == "menu:visa")
async def cb_visa_menu(call: CallbackQuery, state: FSMContext) -> None:
    lang = await _get_user_lang(call.from_user.id if call.from_user else None, state)
    await _show_visa_countries(call.message, lang)
    await call.answer()


@router.callback_query(F.data.startswith("visacountry:"))
async def cb_visa_country(call: CallbackQuery, state: FSMContext) -> None:
    lang = await _get_user_lang(call.from_user.id if call.from_user else None, state)
    code = call.data.split(":", 1)[1]
    await _send_visa_country(call.message, code, lang)
    await call.answer()


@router.callback_query(F.data == "menu:mybookings")
async def cb_mybookings(call: CallbackQuery) -> None:
    await _show_my_bookings(call.message, call.from_user.id if call.from_user else None)
    await call.answer()


@router.callback_query(F.data == "menu:book")
async def cb_book_menu(call: CallbackQuery, state: FSMContext) -> None:
    lang = await _get_user_lang(call.from_user.id if call.from_user else None, state)
    await state.set_state(BookingFlow.choosing_type)
    kb = InlineKeyboardBuilder()
    kb.button(text="Internal Medicine / Specialist", callback_data="btype:consultation")
    kb.button(text="Diagnostic Lab", callback_data="btype:lab")
    kb.button(text="Wafid / Visa Medical", callback_data="btype:visa")
    kb.adjust(1)
    await call.message.answer(TEXTS[lang]["choose_type"], reply_markup=kb.as_markup())
    await call.answer()


@router.callback_query(F.data.startswith("start_visa:"))
async def cb_start_visa(call: CallbackQuery, state: FSMContext) -> None:
    lang = await _get_user_lang(call.from_user.id if call.from_user else None, state)
    code = call.data.split(":", 1)[1]
    await state.update_data(booking_type="visa", service_slug="visa-medical", destination_code=code)
    await _send_date_picker(call.message, lang, state)
    await call.answer()


@router.callback_query(BookingFlow.choosing_type, F.data.startswith("btype:"))
async def cb_booking_type(call: CallbackQuery, state: FSMContext) -> None:
    lang = await _get_user_lang(call.from_user.id if call.from_user else None, state)
    btype = call.data.split(":", 1)[1]
    await state.update_data(booking_type=btype)

    if btype == "lab":
        await state.update_data(service_slug="diagnostic-lab", specialty_slug="", destination_code="")
        await _send_date_picker(call.message, lang, state)
    elif btype == "visa":
        await state.set_state(BookingFlow.choosing_detail)
        countries = await sync_to_async(
            lambda: list(DestinationRequirement.objects.filter(is_active=True).order_by("country_name_en"))
        )()
        kb = InlineKeyboardBuilder()
        for c in countries:
            kb.button(text=c.country_name_en, callback_data=f"bdetail:dest:{c.country_code}")
        kb.adjust(2)
        await call.message.answer(TEXTS[lang]["choose_dest"], reply_markup=kb.as_markup())
    else:
        await state.set_state(BookingFlow.choosing_detail)
        specs = await sync_to_async(
            lambda: list(Specialty.objects.filter(is_active=True).order_by("display_order"))
        )()
        kb = InlineKeyboardBuilder()
        kb.button(text="General Internal Medicine", callback_data="bdetail:spec:general")
        for sp in specs:
            kb.button(text=sp.name_en, callback_data=f"bdetail:spec:{sp.slug}")
        kb.adjust(1)
        await call.message.answer(TEXTS[lang]["choose_specialty"], reply_markup=kb.as_markup())
    await call.answer()


@router.callback_query(BookingFlow.choosing_detail, F.data.startswith("bdetail:"))
async def cb_booking_detail(call: CallbackQuery, state: FSMContext) -> None:
    lang = await _get_user_lang(call.from_user.id if call.from_user else None, state)
    _, kind, val = call.data.split(":", 2)
    if kind == "dest":
        await state.update_data(service_slug="visa-medical", destination_code=val, specialty_slug="")
    else:
        await state.update_data(
            service_slug="internal-medicine",
            specialty_slug="" if val == "general" else val,
            destination_code="",
        )
    await _send_date_picker(call.message, lang, state)
    await call.answer()


async def _send_date_picker(message: Message, lang: str, state: FSMContext) -> None:
    await state.set_state(BookingFlow.choosing_date)
    today = datetime.now(ADDIS_TZ).date()
    kb = InlineKeyboardBuilder()
    for offset in range(4):
        d = today + timedelta(days=offset)
        eth = gregorian_to_ethiopian(d)
        kb.button(text=f"{d.isoformat()} ({eth['display_en']})", callback_data=f"bdate:{d.isoformat()}")
    kb.adjust(1)
    await message.answer(TEXTS[lang]["choose_date"], reply_markup=kb.as_markup())


@router.callback_query(BookingFlow.choosing_date, F.data.startswith("bdate:"))
async def cb_booking_date(call: CallbackQuery, state: FSMContext) -> None:
    lang = await _get_user_lang(call.from_user.id if call.from_user else None, state)
    date_iso = call.data.split(":", 1)[1]
    target_date = date.fromisoformat(date_iso)
    availability = await sync_to_async(get_available_slots)(target_date)
    open_slots = [s["time"] for s in availability.get("slots", []) if s.get("available")]
    if availability.get("is_closed") or not open_slots:
        await call.message.answer(TEXTS[lang]["no_slots"])
        await call.answer()
        return

    await state.update_data(appointment_date=date_iso)
    await state.set_state(BookingFlow.choosing_slot)
    kb = InlineKeyboardBuilder()
    for slot in open_slots[:12]:
        kb.button(text=slot, callback_data=f"bslot:{slot}")
    kb.adjust(3)
    await call.message.answer(TEXTS[lang]["choose_slot"], reply_markup=kb.as_markup())
    await call.answer()


@router.callback_query(BookingFlow.choosing_slot, F.data.startswith("bslot:"))
async def cb_booking_slot(call: CallbackQuery, state: FSMContext) -> None:
    lang = await _get_user_lang(call.from_user.id if call.from_user else None, state)
    slot_str = call.data.split(":", 1)[1]
    await state.update_data(start_time=slot_str)
    await state.set_state(BookingFlow.entering_name)
    await call.message.answer(TEXTS[lang]["ask_name"])
    await call.answer()


@router.message(BookingFlow.entering_name)
async def msg_enter_name(message: Message, state: FSMContext) -> None:
    lang = await _get_user_lang(message.from_user.id if message.from_user else None, state)
    name = (message.text or "").strip()
    if len(name) < 2:
        await message.answer(TEXTS[lang]["ask_name"])
        return
    await state.update_data(full_name=name[:160])
    await state.set_state(BookingFlow.entering_phone)
    await message.answer(TEXTS[lang]["ask_phone"])


@router.message(BookingFlow.entering_phone)
async def msg_enter_phone(message: Message, state: FSMContext) -> None:
    lang = await _get_user_lang(message.from_user.id if message.from_user else None, state)
    phone_raw = (message.contact.phone_number if message.contact else message.text or "").strip()
    await state.update_data(phone=phone_raw)
    data = await state.get_data()
    summary = (
        f"Type: {data.get('booking_type')}\n"
        f"Date: {data.get('appointment_date')} {data.get('start_time')} EAT\n"
        f"Name: {data.get('full_name')}\n"
        f"Phone: {phone_raw}"
    )
    await state.set_state(BookingFlow.confirming)
    kb = InlineKeyboardBuilder()
    kb.button(text="Confirm Booking", callback_data="bconfirm:yes")
    kb.button(text="Cancel", callback_data="bconfirm:no")
    kb.adjust(2)
    await message.answer(TEXTS[lang]["confirm_prompt"].format(summary=summary), reply_markup=kb.as_markup())


@router.callback_query(BookingFlow.confirming, F.data.startswith("bconfirm:"))
async def cb_confirm_booking(call: CallbackQuery, state: FSMContext) -> None:
    lang = await _get_user_lang(call.from_user.id if call.from_user else None, state)
    choice = call.data.split(":", 1)[1]
    if choice != "yes":
        await state.clear()
        await call.message.answer("Booking cancelled.", reply_markup=_main_menu_keyboard(lang).as_markup())
        await call.answer()
        return

    data = await state.get_data()
    user = call.from_user

    def _create_sync():
        service = (
            Service.objects.filter(slug=data.get("service_slug")).first()
            if data.get("service_slug")
            else None
        )
        specialty = (
            Specialty.objects.filter(slug=data.get("specialty_slug")).first()
            if data.get("specialty_slug")
            else None
        )
        dest = (
            DestinationRequirement.objects.filter(country_code=data.get("destination_code")).first()
            if data.get("destination_code")
            else None
        )
        hh, mm = map(int, data["start_time"].split(":"))
        return create_appointment(
            booking_type=data["booking_type"],
            full_name=data["full_name"],
            phone=data["phone"],
            appointment_date=date.fromisoformat(data["appointment_date"]),
            start_time=time(hh, mm),
            consent_given=True,
            source="telegram_bot",
            telegram_user_id=user.id if user else None,
            telegram_username=user.username or "" if user else "",
            preferred_language=lang,
            service=service,
            specialty=specialty,
            destination_country=dest,
        )

    try:
        appt, _raw_token = await sync_to_async(_create_sync)()
    except (ValidationError, SlotUnavailableError) as exc:
        await state.set_state(BookingFlow.entering_phone)
        await call.message.answer(f"Could not complete booking: {exc}\nPlease re-enter phone or use /book.")
        await call.answer()
        return

    await state.clear()
    eth = gregorian_to_ethiopian(appt.appointment_date)
    visa_note = (
        "Bring your original valid passport, printed Wafid slip, and passport photos."
        if appt.booking_type == "visa"
        else ""
    )
    await call.message.answer(
        TEXTS[lang]["booked"].format(
            ref=appt.reference_code,
            date=appt.appointment_date.isoformat(),
            eth=eth["display_en"],
            time=appt.start_time.strftime("%H:%M"),
            visa_note=visa_note,
        ),
        reply_markup=_main_menu_keyboard(lang).as_markup(),
    )
    await call.answer()


async def _feed_update(raw_update: dict) -> None:
    token = getattr(settings, "TELEGRAM_BOT_TOKEN", "")
    if not token:
        return
    bot = Bot(token=token)
    dp = Dispatcher(storage=DjangoCacheFSMStorage())
    dp.include_router(router)
    try:
        update = Update.model_validate(raw_update)
        await dp.feed_update(bot, update)
    finally:
        await bot.session.close()


def process_telegram_webhook_update(raw_update: dict) -> None:
    """Synchronous entrypoint invoked by Django webhook view."""
    async_to_sync(_feed_update)(raw_update)
