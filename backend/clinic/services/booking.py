"""Single source of truth for availability, booking, rescheduling, and cancellation."""

import secrets
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone
from clinic.calendar_utils import gregorian_to_ethiopian
from clinic.models import (
    AccessAuditLog,
    Appointment,
    AvailabilityRule,
    ClosedDate,
    DestinationRequirement,
    Doctor,
    PatientContact,
    Reminder,
    Service,
    Specialty,
)
from clinic.security import generate_manage_token, hash_manage_token
from clinic.validators import normalize_ethiopian_phone

ADDIS_TZ = ZoneInfo("Africa/Addis_Ababa")


def _enqueue_booking_notification(appointment_id: int, event_label: str) -> None:
    def _dispatch():
        try:
            from clinic.tasks import send_immediate_booking_confirmation

            send_immediate_booking_confirmation.delay(appointment_id, event_label)
        except Exception:
            # Never fail a committed booking if Redis/Celery broker is unavailable in dev
            pass

    transaction.on_commit(_dispatch)


class BookingError(Exception):
    """Base domain error for booking operations."""


class SlotUnavailableError(BookingError):
    """Raised when a requested slot is full, closed, or in the past."""


class InvalidManageTokenError(BookingError):
    """Raised when a self-service manage token is missing, invalid, or expired."""


def _generate_reference_code() -> str:
    alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
    suffix = "".join(secrets.choice(alphabet) for _ in range(6))
    return f"COS-{suffix}"


def _slot_end_time(start: time, minutes: int) -> time:
    dt = datetime.combine(date.today(), start) + timedelta(minutes=minutes)
    return dt.time()


def get_available_slots(target_date: date, doctor: Doctor | None = None) -> dict:
    """Compute open slots in Africa/Addis_Ababa for a given date and optional doctor."""
    now_addis = timezone.now().astimezone(ADDIS_TZ)
    ethiopian = gregorian_to_ethiopian(target_date)

    if target_date < now_addis.date():
        return {
            "date": target_date.isoformat(),
            "ethiopian_date": ethiopian,
            "is_closed": True,
            "closed_reason": "Past date",
            "slots": [],
        }

    closed = ClosedDate.objects.filter(date=target_date).first()
    if closed and closed.is_full_day:
        return {
            "date": target_date.isoformat(),
            "ethiopian_date": ethiopian,
            "is_closed": True,
            "closed_reason": closed.reason_en,
            "slots": [],
        }

    weekday = target_date.weekday()
    rules = AvailabilityRule.objects.filter(weekday=weekday, is_active=True)
    if doctor is not None:
        doctor_rules = rules.filter(doctor=doctor)
        rules = doctor_rules if doctor_rules.exists() else rules.filter(doctor__isnull=True)
    else:
        rules = rules.filter(doctor__isnull=True)

    active_appointments = Appointment.objects.filter(
        appointment_date=target_date
    ).exclude(status="cancelled")

    if doctor is not None:
        active_appointments = active_appointments.filter(doctor=doctor)

    booked_counts: dict[time, int] = {}
    for appt_time in active_appointments.values_list("start_time", flat=True):
        booked_counts[appt_time] = booked_counts.get(appt_time, 0) + 1

    slots = []
    seen_starts: set[time] = set()
    for rule in rules:
        cursor = datetime.combine(target_date, rule.start_time, tzinfo=ADDIS_TZ)
        limit = datetime.combine(target_date, rule.end_time, tzinfo=ADDIS_TZ)
        capacity = 1 if doctor is not None else rule.max_concurrent

        while cursor + timedelta(minutes=rule.slot_minutes) <= limit:
            slot_start = cursor.time()
            if slot_start not in seen_starts:
                seen_starts.add(slot_start)
                is_past_today = target_date == now_addis.date() and cursor <= now_addis + timedelta(minutes=15)
                is_partial_closed = bool(
                    closed
                    and not closed.is_full_day
                    and closed.start_time
                    and closed.end_time
                    and closed.start_time <= slot_start < closed.end_time
                )
                used = booked_counts.get(slot_start, 0)
                remaining = max(0, capacity - used)
                if not is_past_today and not is_partial_closed:
                    slots.append(
                        {
                            "time": slot_start.strftime("%H:%M"),
                            "available": remaining > 0,
                            "remaining": remaining,
                        }
                    )
            cursor += timedelta(minutes=rule.slot_minutes)

    slots.sort(key=lambda s: s["time"])
    return {
        "date": target_date.isoformat(),
        "ethiopian_date": ethiopian,
        "is_closed": False,
        "closed_reason": "",
        "slots": slots,
    }


def _schedule_reminders(appointment: Appointment) -> None:
    visit_dt = datetime.combine(
        appointment.appointment_date, appointment.start_time, tzinfo=ADDIS_TZ
    )
    now = timezone.now()

    channels = []
    if appointment.patient.telegram_user_id:
        channels.append("telegram")
    if appointment.patient.email:
        channels.append("email")
    if not channels:
        channels.append("sms")

    for ch in channels:
        Reminder.objects.create(
            appointment=appointment,
            channel=ch,
            reminder_type="confirmation",
            scheduled_for=now,
            status="pending",
        )
        for r_type, delta in [("24h", timedelta(hours=24)), ("2h", timedelta(hours=2))]:
            target_dt = visit_dt - delta
            if target_dt > now:
                Reminder.objects.create(
                    appointment=appointment,
                    channel=ch,
                    reminder_type=r_type,
                    scheduled_for=target_dt,
                    status="pending",
                )


def _assert_slot_available_locked(
    target_date: date, start_time: time, doctor: Doctor | None, exclude_appointment_id: int | None = None
) -> int:
    availability = get_available_slots(target_date, doctor=doctor)
    if availability["is_closed"]:
        raise SlotUnavailableError(availability["closed_reason"] or "Clinic is closed on this date.")

    slot_str = start_time.strftime("%H:%M")
    matching = [s for s in availability["slots"] if s["time"] == slot_str]
    if not matching or not matching[0]["available"]:
        raise SlotUnavailableError("Selected time slot is unavailable or already full.")

    # Row-level lock on active appointments for this date/time
    qs = Appointment.objects.select_for_update().filter(
        appointment_date=target_date,
        start_time=start_time,
    ).exclude(status="cancelled")
    if exclude_appointment_id:
        qs = qs.exclude(id=exclude_appointment_id)

    if doctor is not None:
        if qs.filter(doctor=doctor).exists():
            raise SlotUnavailableError("This doctor is already booked for that time slot.")
    else:
        rule = AvailabilityRule.objects.filter(
            doctor__isnull=True, weekday=target_date.weekday(), is_active=True
        ).first()
        cap = rule.max_concurrent if rule else 3
        if qs.count() >= cap:
            raise SlotUnavailableError("This time slot has reached clinic capacity.")

    return 30


@transaction.atomic
def create_appointment(
    *,
    booking_type: str,
    full_name: str,
    phone: str,
    appointment_date: date,
    start_time: time,
    consent_given: bool,
    source: str = "website",
    email: str = "",
    telegram_username: str = "",
    telegram_user_id: int | None = None,
    preferred_language: str = "en",
    service: Service | None = None,
    specialty: Specialty | None = None,
    doctor: Doctor | None = None,
    notes: str = "",
    destination_country: DestinationRequirement | None = None,
    passport_number: str = "",
    wafid_slip_number: str = "",
    actor_ip: str | None = None,
) -> tuple[Appointment, str]:
    """Atomically validate, reserve slot, persist patient/appointment, and return (appointment, raw_manage_token)."""
    if not consent_given:
        raise ValidationError("Patient consent is required to book an appointment.")

    if booking_type == "visa" and destination_country is None:
        raise ValidationError("Destination country is required for visa medical appointments.")

    phone_e164 = normalize_ethiopian_phone(phone)
    duration = service.duration_minutes if service else 30

    _assert_slot_available_locked(appointment_date, start_time, doctor)

    patient = None
    if telegram_user_id is not None:
        patient = PatientContact.objects.filter(telegram_user_id=telegram_user_id).first()
    if patient is None:
        patient = PatientContact.objects.filter(phone_e164=phone_e164).order_by("-updated_at").first()

    if patient is None:
        patient = PatientContact.objects.create(
            full_name=full_name.strip() or phone_e164,
            phone_e164=phone_e164,
            email=email.strip(),
            telegram_user_id=telegram_user_id,
            telegram_username=telegram_username.strip().lstrip("@"),
            preferred_language=preferred_language if preferred_language in {"en", "am", "om"} else "en",
            consent_given=True,
            consent_timestamp=timezone.now(),
        )
    else:
        patient.full_name = full_name.strip() or patient.full_name
        if email.strip():
            patient.email = email.strip()
        if telegram_username.strip():
            patient.telegram_username = telegram_username.strip().lstrip("@")
        if telegram_user_id is not None and patient.telegram_user_id is None:
            patient.telegram_user_id = telegram_user_id
        if preferred_language in {"en", "am", "om"}:
            patient.preferred_language = preferred_language
        patient.consent_given = True
        patient.consent_timestamp = patient.consent_timestamp or timezone.now()
        patient.save()

    raw_token, token_hash = generate_manage_token()
    expires_at = datetime.combine(appointment_date, start_time, tzinfo=ADDIS_TZ) + timedelta(hours=24)

    ref_code = _generate_reference_code()
    while Appointment.objects.filter(reference_code=ref_code).exists():
        ref_code = _generate_reference_code()

    appointment = Appointment(
        reference_code=ref_code,
        booking_type=booking_type,
        source=source,
        patient=patient,
        service=service,
        specialty=specialty,
        doctor=doctor,
        appointment_date=appointment_date,
        start_time=start_time,
        end_time=_slot_end_time(start_time, duration),
        status="pending",
        notes=notes.strip(),
        destination_country=destination_country,
        wafid_slip_number=wafid_slip_number.strip(),
        manage_token_hash=token_hash,
        manage_token_expires_at=expires_at,
    )
    if passport_number:
        appointment.set_passport_number(passport_number)

    try:
        appointment.save()
    except IntegrityError as exc:
        raise SlotUnavailableError("Selected slot was just reserved by another patient.") from exc

    _schedule_reminders(appointment)
    AccessAuditLog.objects.create(
        action="appointment.created",
        target_model="Appointment",
        target_id=appointment.reference_code,
        ip_address=actor_ip,
        metadata={"source": source, "booking_type": booking_type},
    )
    _enqueue_booking_notification(appointment.id, "New Booking")
    return appointment, raw_token


def get_appointment_by_manage_token(raw_token: str) -> Appointment:
    token_hash = hash_manage_token(raw_token)
    appt = (
        Appointment.objects.select_related(
            "patient", "service", "specialty", "doctor", "destination_country"
        )
        .filter(manage_token_hash=token_hash)
        .first()
    )
    if appt is None:
        raise InvalidManageTokenError("Invalid booking management token.")
    if appt.manage_token_expires_at and appt.manage_token_expires_at < timezone.now():
        raise InvalidManageTokenError("This booking management link has expired.")
    return appt


@transaction.atomic
def _reschedule_record(
    appt: Appointment, new_date: date, new_time: time, actor_ip: str | None = None
) -> Appointment:
    if appt.status in {"cancelled", "completed"}:
        raise BookingError(f"Cannot reschedule an appointment that is already {appt.status}.")

    _assert_slot_available_locked(new_date, new_time, appt.doctor, exclude_appointment_id=appt.id)

    duration = appt.service.duration_minutes if appt.service else 30
    appt.appointment_date = new_date
    appt.start_time = new_time
    appt.end_time = _slot_end_time(new_time, duration)
    appt.manage_token_expires_at = datetime.combine(new_date, new_time, tzinfo=ADDIS_TZ) + timedelta(
        hours=24
    )
    try:
        appt.save()
    except IntegrityError as exc:
        raise SlotUnavailableError("The requested new slot is already taken.") from exc

    appt.reminders.filter(status="pending").update(status="skipped")
    _schedule_reminders(appt)
    AccessAuditLog.objects.create(
        action="appointment.rescheduled",
        target_model="Appointment",
        target_id=appt.reference_code,
        ip_address=actor_ip,
        metadata={"new_date": new_date.isoformat(), "new_time": new_time.strftime("%H:%M")},
    )
    _enqueue_booking_notification(appt.id, "Rescheduled")
    return appt


@transaction.atomic
def reschedule_appointment(
    raw_token: str, new_date: date, new_time: time, actor_ip: str | None = None
) -> Appointment:
    appt = get_appointment_by_manage_token(raw_token)
    return _reschedule_record(appt, new_date, new_time, actor_ip=actor_ip)


@transaction.atomic
def reschedule_appointment_by_telegram(
    reference_code: str,
    telegram_user_id: int,
    new_date: date,
    new_time: time,
    actor_ip: str | None = None,
) -> Appointment:
    appt = (
        Appointment.objects.select_related("patient", "service")
        .filter(reference_code=reference_code, patient__telegram_user_id=telegram_user_id)
        .first()
    )
    if appt is None:
        raise InvalidManageTokenError("Appointment not found for this Telegram account.")
    return _reschedule_record(appt, new_date, new_time, actor_ip=actor_ip)


@transaction.atomic
def _cancel_record(
    appt: Appointment, reason: str = "", actor_ip: str | None = None
) -> Appointment:
    if appt.status == "cancelled":
        return appt
    if appt.status == "completed":
        raise BookingError("Completed appointments cannot be cancelled.")

    appt.status = "cancelled"
    if reason:
        appt.notes = f"{appt.notes}\n[Cancelled by patient]: {reason}".strip()
    appt.save(update_fields=["status", "notes", "updated_at"])
    appt.reminders.filter(status="pending").update(status="skipped")

    AccessAuditLog.objects.create(
        action="appointment.cancelled",
        target_model="Appointment",
        target_id=appt.reference_code,
        ip_address=actor_ip,
        metadata={"reason": reason[:200]},
    )
    _enqueue_booking_notification(appt.id, "Cancelled")
    return appt


@transaction.atomic
def cancel_appointment(
    raw_token: str, reason: str = "", actor_ip: str | None = None
) -> Appointment:
    appt = get_appointment_by_manage_token(raw_token)
    return _cancel_record(appt, reason=reason, actor_ip=actor_ip)


@transaction.atomic
def cancel_appointment_by_telegram(
    reference_code: str, telegram_user_id: int, reason: str = "", actor_ip: str | None = None
) -> Appointment:
    appt = (
        Appointment.objects.select_related("patient")
        .filter(reference_code=reference_code, patient__telegram_user_id=telegram_user_id)
        .first()
    )
    if appt is None:
        raise InvalidManageTokenError("Appointment not found for this Telegram account.")
    return _cancel_record(appt, reason=reason, actor_ip=actor_ip)
