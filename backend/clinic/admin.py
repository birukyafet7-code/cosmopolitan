"""Customized Django Admin staff & reception dashboard for Cosmopolitan Clinic."""

import csv
from datetime import datetime
from zoneinfo import ZoneInfo

from django.contrib import admin, messages
from django.http import HttpResponse
from django.utils import timezone
from django.utils.html import format_html

from clinic.calendar_utils import gregorian_to_ethiopian
from clinic.models import (
    AccessAuditLog,
    Appointment,
    AvailabilityRule,
    ClinicProfile,
    ClosedDate,
    DestinationRequirement,
    Doctor,
    PatientContact,
    Reminder,
    Result,
    Service,
    Specialty,
)

ADDIS_TZ = ZoneInfo("Africa/Addis_Ababa")

admin.site.site_header = "Cosmopolitan Internal Medicine Speciality Clinic — Reception Portal"
admin.site.site_title = "Cosmopolitan Clinic Staff Admin"
admin.site.index_title = "Reception Schedule, Visa Medical Readiness & Directory"


def _log_admin_action(request, action: str, target_model: str, target_id: str, metadata: dict | None = None):
    xff = request.META.get("HTTP_X_FORWARDED_FOR", "")
    ip = xff.split(",")[0].strip() if xff else request.META.get("REMOTE_ADDR")
    AccessAuditLog.objects.create(
        actor=request.user if request.user.is_authenticated else None,
        action=action,
        target_model=target_model,
        target_id=target_id,
        ip_address=ip,
        metadata=metadata or {},
    )


class AvailabilityRuleInline(admin.TabularInline):
    model = AvailabilityRule
    extra = 1
    fields = ("weekday", "start_time", "end_time", "slot_minutes", "max_concurrent", "is_active")


class ReminderInline(admin.TabularInline):
    model = Reminder
    extra = 0
    can_delete = False
    readonly_fields = ("channel", "reminder_type", "scheduled_for", "sent_at", "status", "error_message")
    fields = readonly_fields

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(ClinicProfile)
class ClinicProfileAdmin(admin.ModelAdmin):
    list_display = ("official_name_en", "phone_primary", "telegram_handle", "announcement_active", "updated_at")
    readonly_fields = ("updated_at",)
    fieldsets = (
        (
            "Official Identity & NAP",
            {
                "fields": (
                    "official_name_en",
                    "official_name_am",
                    "official_name_om",
                    "alternate_name_seo",
                    "tagline_am",
                )
            },
        ),
        (
            "Address & Contact",
            {
                "fields": (
                    "address_en",
                    "address_am",
                    "address_om",
                    "plus_code",
                    "phone_primary",
                    "phone_secondary",
                    "email",
                    "telegram_handle",
                    "telegram_url",
                    "facebook_url",
                )
            },
        ),
        (
            "Hours, Announcements & Retention",
            {
                "fields": (
                    "hours_summary_en",
                    "hours_summary_am",
                    "hours_summary_om",
                    "announcement_active",
                    "announcement_en",
                    "announcement_am",
                    "announcement_om",
                    "data_retention_days",
                    "updated_at",
                )
            },
        ),
    )

    def has_add_permission(self, request):
        return not ClinicProfile.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Service)
class ServiceAdmin(admin.ModelAdmin):
    list_display = ("title_en", "title_am", "category", "duration_minutes", "is_active", "display_order")
    list_filter = ("category", "is_active")
    list_editable = ("is_active", "display_order")
    search_fields = ("title_en", "title_am", "title_om", "slug")
    prepopulated_fields = {"slug": ("title_en",)}


@admin.register(Specialty)
class SpecialtyAdmin(admin.ModelAdmin):
    list_display = ("name_en", "name_am", "name_om", "is_active", "display_order")
    list_filter = ("is_active",)
    list_editable = ("is_active", "display_order")
    search_fields = ("name_en", "name_am", "name_om", "slug")
    prepopulated_fields = {"slug": ("name_en",)}


@admin.register(Doctor)
class DoctorAdmin(admin.ModelAdmin):
    list_display = ("full_name_en", "specialty", "role_en", "is_placeholder", "is_active", "display_order")
    list_filter = ("is_placeholder", "is_active", "specialty")
    list_editable = ("is_placeholder", "is_active", "display_order")
    search_fields = ("full_name_en", "full_name_am", "full_name_om", "role_en")
    prepopulated_fields = {"slug": ("full_name_en",)}
    inlines = [AvailabilityRuleInline]


@admin.register(AvailabilityRule)
class AvailabilityRuleAdmin(admin.ModelAdmin):
    list_display = ("target_label", "weekday", "start_time", "end_time", "slot_minutes", "max_concurrent", "is_active")
    list_filter = ("weekday", "is_active", "doctor")
    list_editable = ("max_concurrent", "is_active")

    @admin.display(description="Scope")
    def target_label(self, obj: AvailabilityRule) -> str:
        return obj.doctor.full_name_en if obj.doctor else "Clinic-wide"


@admin.register(ClosedDate)
class ClosedDateAdmin(admin.ModelAdmin):
    list_display = ("date", "reason_en", "is_full_day", "start_time", "end_time")
    list_filter = ("is_full_day",)
    search_fields = ("reason_en", "reason_am", "reason_om")


@admin.register(PatientContact)
class PatientContactAdmin(admin.ModelAdmin):
    list_display = ("full_name", "phone_e164", "preferred_language", "telegram_username", "consent_given", "updated_at")
    list_filter = ("preferred_language", "consent_given")
    search_fields = ("full_name", "phone_e164", "telegram_username", "email")
    readonly_fields = ("created_at", "updated_at", "consent_timestamp")


@admin.register(DestinationRequirement)
class DestinationRequirementAdmin(admin.ModelAdmin):
    list_display = ("country_code", "country_name_en", "country_name_am", "last_verified", "is_active", "updated_at")
    list_filter = ("is_active",)
    list_editable = ("is_active",)
    search_fields = ("country_code", "country_name_en", "country_name_am", "country_name_om")
    actions = ("mark_verified_today",)

    @admin.action(description="Mark selected countries as verified today")
    def mark_verified_today(self, request, queryset):
        today = datetime.now(ADDIS_TZ).date()
        updated = queryset.update(last_verified=today)
        _log_admin_action(request, "visa_requirements.verified", "DestinationRequirement", f"count:{updated}")
        self.message_user(request, f"Updated last_verified to {today} for {updated} countries.", messages.SUCCESS)


@admin.register(Appointment)
class AppointmentAdmin(admin.ModelAdmin):
    list_display = (
        "reference_code",
        "appointment_date",
        "ethiopian_date_col",
        "start_time",
        "booking_type",
        "patient_name",
        "patient_phone",
        "destination_country",
        "passport_masked_col",
        "status_badge",
        "source",
    )
    list_filter = ("status", "booking_type", "source", "appointment_date", "destination_country", "specialty")
    search_fields = (
        "reference_code",
        "patient__full_name",
        "patient__phone_e164",
        "patient__telegram_username",
        "wafid_slip_number",
    )
    date_hierarchy = "appointment_date"
    readonly_fields = (
        "reference_code",
        "passport_masked_col",
        "created_at",
        "updated_at",
        "manage_token_expires_at",
    )
    exclude = ("passport_number_encrypted", "manage_token_hash")
    inlines = [ReminderInline]
    actions = (
        "action_mark_confirmed",
        "action_mark_completed",
        "action_mark_no_show",
        "action_mark_cancelled",
        "action_resend_confirmation",
        "action_export_csv",
    )

    @admin.display(description="Ethiopian Date")
    def ethiopian_date_col(self, obj: Appointment) -> str:
        return gregorian_to_ethiopian(obj.appointment_date)["display_en"]

    @admin.display(description="Patient")
    def patient_name(self, obj: Appointment) -> str:
        return obj.patient.full_name

    @admin.display(description="Phone")
    def patient_phone(self, obj: Appointment) -> str:
        return obj.patient.phone_e164

    @admin.display(description="Passport (Masked)")
    def passport_masked_col(self, obj: Appointment) -> str:
        return obj.passport_masked or "—"

    @admin.display(description="Status", ordering="status")
    def status_badge(self, obj: Appointment) -> str:
        colors = {
            "pending": "#b45309",
            "confirmed": "#1172B0",
            "completed": "#15803d",
            "cancelled": "#b91c1c",
            "no_show": "#6b7280",
        }
        color = colors.get(obj.status, "#0F2544")
        return format_html('<strong style="color:{};">{}</strong>', color, obj.get_status_display())

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        _log_admin_action(
            request,
            "appointment.admin_updated" if change else "appointment.admin_created",
            "Appointment",
            obj.reference_code,
            {"status": obj.status},
        )

    def _bulk_status(self, request, queryset, status_val: str, label: str):
        refs = list(queryset.values_list("reference_code", flat=True))
        updated = queryset.update(status=status_val, updated_at=timezone.now())
        if status_val == "cancelled":
            Reminder.objects.filter(appointment__in=queryset, status="pending").update(status="skipped")
        _log_admin_action(request, f"appointment.bulk_{status_val}", "Appointment", ",".join(refs[:20]))
        self.message_user(request, f"Marked {updated} appointments as {label}.", messages.SUCCESS)

    @admin.action(description="Mark selected as Confirmed")
    def action_mark_confirmed(self, request, queryset):
        self._bulk_status(request, queryset, "confirmed", "Confirmed")

    @admin.action(description="Mark selected as Completed")
    def action_mark_completed(self, request, queryset):
        self._bulk_status(request, queryset, "completed", "Completed")

    @admin.action(description="Mark selected as No-Show")
    def action_mark_no_show(self, request, queryset):
        self._bulk_status(request, queryset, "no_show", "No-Show")

    @admin.action(description="Cancel selected appointments")
    def action_mark_cancelled(self, request, queryset):
        self._bulk_status(request, queryset, "cancelled", "Cancelled")

    @admin.action(description="Resend confirmation notification")
    def action_resend_confirmation(self, request, queryset):
        from clinic.tasks import send_immediate_booking_confirmation

        count = 0
        for appt in queryset.exclude(status="cancelled"):
            try:
                send_immediate_booking_confirmation.delay(appt.id, "Reception Confirmation")
            except Exception:
                send_immediate_booking_confirmation(appt.id, "Reception Confirmation")
            count += 1
        _log_admin_action(request, "appointment.resend_confirmation", "Appointment", f"count:{count}")
        self.message_user(request, f"Queued confirmation notifications for {count} appointments.", messages.INFO)

    @admin.action(description="Export selected schedule to CSV (masked passport)")
    def action_export_csv(self, request, queryset):
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = 'attachment; filename="cosmopolitan-appointments.csv"'
        writer = csv.writer(response)
        writer.writerow(
            [
                "Reference",
                "Date (Gregorian)",
                "Date (Ethiopian)",
                "Time",
                "Type",
                "Status",
                "Patient Name",
                "Phone",
                "Destination",
                "Passport (Masked)",
                "Wafid Slip",
                "Source",
            ]
        )
        for appt in queryset.select_related("patient", "destination_country").order_by("appointment_date", "start_time"):
            writer.writerow(
                [
                    appt.reference_code,
                    appt.appointment_date.isoformat(),
                    gregorian_to_ethiopian(appt.appointment_date)["display_en"],
                    appt.start_time.strftime("%H:%M"),
                    appt.booking_type,
                    appt.status,
                    appt.patient.full_name,
                    appt.patient.phone_e164,
                    appt.destination_country.country_code if appt.destination_country else "",
                    appt.passport_masked,
                    appt.wafid_slip_number,
                    appt.source,
                ]
            )
        _log_admin_action(request, "appointment.csv_export", "Appointment", f"count:{queryset.count()}")
        return response


@admin.register(Reminder)
class ReminderAdmin(admin.ModelAdmin):
    list_display = ("appointment", "channel", "reminder_type", "scheduled_for", "status", "sent_at")
    list_filter = ("status", "channel", "reminder_type")
    search_fields = ("appointment__reference_code", "appointment__patient__phone_e164")
    readonly_fields = ("appointment", "channel", "reminder_type", "scheduled_for", "sent_at", "error_message")
    actions = ("retry_failed_reminders",)

    @admin.action(description="Re-queue failed reminders")
    def retry_failed_reminders(self, request, queryset):
        updated = queryset.filter(status="failed").update(status="pending", error_message="")
        self.message_user(request, f"Re-queued {updated} failed reminders.", messages.SUCCESS)


@admin.register(Result)
class ResultAdmin(admin.ModelAdmin):
    list_display = ("appointment", "release_status", "patient_release_consent", "updated_at")
    list_filter = ("release_status",)
    readonly_fields = ("appointment", "release_status", "patient_release_consent", "released_by", "released_at", "summary_notes", "created_at", "updated_at")

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(AccessAuditLog)
class AccessAuditLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "action", "target_model", "target_id", "actor", "ip_address")
    list_filter = ("action", "target_model")
    search_fields = ("target_id", "action", "actor__username")
    readonly_fields = ("created_at", "actor", "action", "target_model", "target_id", "ip_address", "metadata")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
