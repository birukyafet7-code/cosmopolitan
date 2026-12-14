"""Template tags providing live reception schedule metrics for Django Admin dashboard."""

from datetime import datetime
from zoneinfo import ZoneInfo
from django import template

from clinic.calendar_utils import gregorian_to_ethiopian
from clinic.models import Appointment, DestinationRequirement, Doctor, Reminder

register = template.Library()
ADDIS_TZ = ZoneInfo("Africa/Addis_Ababa")


@register.simple_tag
def get_reception_dashboard_metrics() -> dict:
    today = datetime.now(ADDIS_TZ).date()
    today_qs = Appointment.objects.filter(appointment_date=today).exclude(status="cancelled")

    return {
        "today_iso": today.isoformat(),
        "today_ethiopian": gregorian_to_ethiopian(today)["display_en"],
        "today_total": today_qs.count(),
        "today_pending": today_qs.filter(status="pending").count(),
        "today_confirmed": today_qs.filter(status="confirmed").count(),
        "today_visa": today_qs.filter(booking_type="visa").count(),
        "upcoming_pending_all": Appointment.objects.filter(
            appointment_date__gte=today, status="pending"
        ).count(),
        "failed_reminders": Reminder.objects.filter(status="failed").count(),
        "placeholder_doctors": Doctor.objects.filter(is_placeholder=True, is_active=True).count(),
        "unverified_destinations": DestinationRequirement.objects.filter(
            is_active=True, last_verified__isnull=True
        ).count(),
    }
