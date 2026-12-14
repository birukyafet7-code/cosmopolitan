"""DRF serializers for clinic catalog, visa requirements, and appointments."""

from rest_framework import serializers
from clinic.calendar_utils import gregorian_to_ethiopian
from clinic.models import (
    Appointment,
    ClinicProfile,
    DestinationRequirement,
    Doctor,
    Service,
    Specialty,
)


class ClinicProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClinicProfile
        exclude = ["id", "updated_at", "data_retention_days"]


class ServiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Service
        fields = [
            "id",
            "slug",
            "category",
            "title_en",
            "title_am",
            "title_om",
            "summary_en",
            "summary_am",
            "summary_om",
            "duration_minutes",
            "confirm_note",
        ]


class SpecialtySerializer(serializers.ModelSerializer):
    class Meta:
        model = Specialty
        fields = [
            "id",
            "slug",
            "name_en",
            "name_am",
            "name_om",
            "focus_en",
            "focus_am",
            "focus_om",
        ]


class DoctorSerializer(serializers.ModelSerializer):
    specialty_slug = serializers.CharField(source="specialty.slug", read_only=True, default=None)

    class Meta:
        model = Doctor
        fields = [
            "id",
            "slug",
            "full_name_en",
            "full_name_am",
            "full_name_om",
            "role_en",
            "role_am",
            "role_om",
            "specialty_slug",
            "languages_en",
            "languages_am",
            "languages_om",
            "photo_url",
            "is_placeholder",
        ]


class DestinationRequirementSerializer(serializers.ModelSerializer):
    class Meta:
        model = DestinationRequirement
        fields = [
            "country_code",
            "country_name_en",
            "country_name_am",
            "country_name_om",
            "passport_validity_note_en",
            "passport_validity_note_am",
            "passport_validity_note_om",
            "photo_spec_en",
            "photo_spec_am",
            "photo_spec_om",
            "extra_documents_en",
            "extra_documents_am",
            "extra_documents_om",
            "notes_en",
            "notes_am",
            "notes_om",
            "last_verified",
        ]


class AppointmentCreateSerializer(serializers.Serializer):
    booking_type = serializers.ChoiceField(choices=["consultation", "lab", "visa"])
    service_slug = serializers.SlugField(required=False, allow_blank=True)
    specialty_slug = serializers.SlugField(required=False, allow_blank=True)
    doctor_slug = serializers.SlugField(required=False, allow_blank=True)
    appointment_date = serializers.DateField()
    start_time = serializers.TimeField(format="%H:%M", input_formats=["%H:%M", "%H:%M:%S"])
    full_name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=32)
    email = serializers.EmailField(required=False, allow_blank=True)
    telegram_username = serializers.CharField(max_length=80, required=False, allow_blank=True)
    preferred_language = serializers.ChoiceField(choices=["en", "am", "om"], default="en")
    notes = serializers.CharField(max_length=1000, required=False, allow_blank=True)
    consent_given = serializers.BooleanField()
    destination_code = serializers.CharField(max_length=4, required=False, allow_blank=True)
    passport_number = serializers.CharField(max_length=64, required=False, allow_blank=True)
    wafid_slip_number = serializers.CharField(max_length=80, required=False, allow_blank=True)
    captcha_token = serializers.CharField(max_length=2048, required=False, allow_blank=True)
    source = serializers.ChoiceField(
        choices=["website", "telegram_bot", "mini_app"], default="website", required=False
    )


class AppointmentDetailSerializer(serializers.ModelSerializer):
    patient_name = serializers.CharField(source="patient.full_name", read_only=True)
    patient_phone = serializers.CharField(source="patient.phone_e164", read_only=True)
    service_slug = serializers.CharField(source="service.slug", read_only=True, default=None)
    specialty_slug = serializers.CharField(source="specialty.slug", read_only=True, default=None)
    doctor_slug = serializers.CharField(source="doctor.slug", read_only=True, default=None)
    destination_code = serializers.CharField(
        source="destination_country.country_code", read_only=True, default=None
    )
    passport_masked = serializers.CharField(read_only=True)
    ethiopian_date = serializers.SerializerMethodField()

    class Meta:
        model = Appointment
        fields = [
            "reference_code",
            "booking_type",
            "status",
            "appointment_date",
            "ethiopian_date",
            "start_time",
            "end_time",
            "patient_name",
            "patient_phone",
            "service_slug",
            "specialty_slug",
            "doctor_slug",
            "destination_code",
            "passport_masked",
            "wafid_slip_number",
            "notes",
            "created_at",
        ]

    def get_ethiopian_date(self, obj: Appointment) -> dict:
        return gregorian_to_ethiopian(obj.appointment_date)


class RescheduleSerializer(serializers.Serializer):
    appointment_date = serializers.DateField()
    start_time = serializers.TimeField(format="%H:%M", input_formats=["%H:%M", "%H:%M:%S"])
