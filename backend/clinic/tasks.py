"""Celery background tasks for reminders, staff notifications, and data retention hygiene."""

import logging
from datetime import timedelta
from celery import shared_task
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from clinic.models import AccessAuditLog, Appointment, Reminder
from clinic.services.notifications import dispatch_single_reminder, notify_staff_booking_event

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=2, default_retry_delay=30)
def dispatch_due_reminders(self) -> dict:
    """Process all pending reminders whose scheduled_for <= now."""
    now = timezone.now()
    processed = 0
    sent_count = 0
    skipped_count = 0
    failed_count = 0

    with transaction.atomic():
        due_ids = list(
            Reminder.objects.filter(status="pending", scheduled_for__lte=now)
            .order_by("scheduled_for")
            .values_list("id", flat=True)[:100]
        )

    for reminder_id in due_ids:
        with transaction.atomic():
            reminder = (
                Reminder.objects.select_for_update()
                .select_related(
                    "appointment",
                    "appointment__patient",
                    "appointment__service",
                    "appointment__specialty",
                )
                .filter(id=reminder_id, status="pending")
                .first()
            )
            if reminder is None:
                continue

            processed += 1
            if reminder.appointment.status in {"cancelled", "completed", "no_show"}:
                reminder.status = "skipped"
                reminder.error_message = f"Appointment status is {reminder.appointment.status}"
                reminder.save(update_fields=["status", "error_message"])
                skipped_count += 1
                continue

            ok, err = dispatch_single_reminder(reminder)
            if ok:
                reminder.status = "sent"
                reminder.sent_at = timezone.now()
                reminder.error_message = ""
                sent_count += 1
            elif err.startswith("[CONFIRM:"):
                reminder.status = "skipped"
                reminder.error_message = err[:500]
                skipped_count += 1
            else:
                reminder.status = "failed"
                reminder.error_message = err[:500]
                failed_count += 1
            reminder.save(update_fields=["status", "sent_at", "error_message"])

    return {
        "processed": processed,
        "sent": sent_count,
        "skipped": skipped_count,
        "failed": failed_count,
    }


@shared_task
def send_immediate_booking_confirmation(appointment_id: int, event_label: str = "New Booking") -> dict:
    """Immediately dispatch pending confirmation reminders for an appointment and alert staff."""
    appt = (
        Appointment.objects.select_related("patient", "service", "specialty")
        .filter(id=appointment_id)
        .first()
    )
    if appt is None:
        return {"ok": False, "reason": "Appointment not found"}

    notify_staff_booking_event(appt, event_label)

    sent = 0
    for reminder in appt.reminders.filter(status="pending", reminder_type="confirmation"):
        ok, err = dispatch_single_reminder(reminder)
        if ok:
            reminder.status = "sent"
            reminder.sent_at = timezone.now()
            reminder.error_message = ""
            sent += 1
        elif err.startswith("[CONFIRM:"):
            reminder.status = "skipped"
            reminder.error_message = err[:500]
        else:
            reminder.status = "failed"
            reminder.error_message = err[:500]
        reminder.save(update_fields=["status", "sent_at", "error_message"])

    return {"ok": True, "sent": sent}


@shared_task
def purge_expired_data() -> dict:
    """Clear expired manage tokens and prune audit logs older than DATA_RETENTION_DAYS."""
    now = timezone.now()
    retention_days = max(30, int(getattr(settings, "DATA_RETENTION_DAYS", 365)))
    cutoff = now - timedelta(days=retention_days)

    cleared_tokens = Appointment.objects.filter(
        manage_token_expires_at__lt=now, manage_token_hash__isnull=False
    ).update(manage_token_hash=None)

    deleted_logs, _ = AccessAuditLog.objects.filter(created_at__lt=cutoff).delete()
    logger.info("Data hygiene: cleared %s manage tokens, deleted %s audit logs.", cleared_tokens, deleted_logs)
    return {"cleared_tokens": cleared_tokens, "deleted_logs": deleted_logs}
