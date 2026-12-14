"""DRF API views for Cosmopolitan Clinic website, Mini App, and bot integrations."""

from datetime import date
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import connection
from rest_framework import status
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from clinic.models import (
    Appointment,
    ClinicProfile,
    DestinationRequirement,
    Doctor,
    Service,
    Specialty,
)
from clinic.security import verify_captcha_token
from clinic.serializers import (
    AppointmentCreateSerializer,
    AppointmentDetailSerializer,
    ClinicProfileSerializer,
    DestinationRequirementSerializer,
    DoctorSerializer,
    RescheduleSerializer,
    ServiceSerializer,
    SpecialtySerializer,
)
from clinic.services.booking import (
    BookingError,
    InvalidManageTokenError,
    SlotUnavailableError,
    cancel_appointment,
    cancel_appointment_by_telegram,
    create_appointment,
    get_appointment_by_manage_token,
    get_available_slots,
    reschedule_appointment,
    reschedule_appointment_by_telegram,
)
from clinic.telegram_auth import verify_mini_app_init_data, verify_telegram_webhook_secret
from clinic.telegram_bot import process_telegram_webhook_update


class BookingCreateThrottle(AnonRateThrottle):
    scope = "booking_create"


def _client_ip(request) -> str:
    xff = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if xff:
        return xff.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR", "")


@api_view(["GET"])
def health_view(request):
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
    return Response({"status": "ok"})


@api_view(["GET"])
def bootstrap_view(request):
    profile, _ = ClinicProfile.objects.get_or_create(pk=1)
    services = Service.objects.filter(is_active=True)
    specialties = Specialty.objects.filter(is_active=True)
    doctors = Doctor.objects.filter(is_active=True).select_related("specialty")
    destinations = DestinationRequirement.objects.filter(is_active=True)

    return Response(
        {
            "clinic": ClinicProfileSerializer(profile).data,
            "services": ServiceSerializer(services, many=True).data,
            "specialties": SpecialtySerializer(specialties, many=True).data,
            "doctors": DoctorSerializer(doctors, many=True).data,
            "destination_requirements": DestinationRequirementSerializer(destinations, many=True).data,
        }
    )


@api_view(["GET"])
def availability_view(request):
    raw_date = request.query_params.get("date", "")
    try:
        target_date = date.fromisoformat(raw_date)
    except ValueError:
        return Response(
            {"detail": "Invalid or missing 'date' query parameter (YYYY-MM-DD)."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    doctor = None
    doctor_slug = request.query_params.get("doctor_slug", "").strip()
    if doctor_slug and doctor_slug != "any":
        doctor = Doctor.objects.filter(slug=doctor_slug, is_active=True).first()
        if doctor is None:
            return Response({"detail": "Doctor not found."}, status=status.HTTP_404_NOT_FOUND)

    return Response(get_available_slots(target_date, doctor=doctor))


@api_view(["GET"])
def visa_requirements_view(request):
    destinations = DestinationRequirement.objects.filter(is_active=True)
    return Response(
        {
            "core_checklist": [
                {
                    "id": "wafid-slip",
                    "en": "Printed Wafid appointment slip (valid and legible)",
                    "am": "የታተመ የዋፊድ (Wafid) ቀጠሮ ወረቀት",
                    "om": "Waraqaa beellama Wafid maxxanfame (kan yeroon isaa hin dabarre)",
                },
                {
                    "id": "original-passport",
                    "en": "Original valid passport",
                    "am": "ዋናው (ኦሪጅናል) የፀና ፓስፖርት",
                    "om": "Paaspoortii orijinaala yeroon isaa hin dabarre",
                },
                {
                    "id": "passport-copies",
                    "en": "Clear photocopies of passport bio-data page",
                    "am": "የፓስፖርት ፎቶ ኮፒ",
                    "om": "Footokoppii fuula odeeffannoo paaspoortii qulqulluu",
                },
                {
                    "id": "passport-photos",
                    "en": "Recent passport-size photographs",
                    "am": "የቅርብ ጊዜ የፓስፖርት መጠን ፎቶግራፎች",
                    "om": "Suuraa paaspoortii dhiheenyaa",
                },
            ],
            "validity_notice": {
                "en": "Wafid slips are time-limited: complete your medical within the validity shown on your slip [CONFIRM wording].",
                "am": "የዋፊድ ወረቀቶች የጊዜ ገደብ አላቸው፤ ወረቀቱ ላይ በተገለጸው ጊዜ ውስጥ ምርመራዎን ያጠናቅቁ [CONFIRM wording]።",
                "om": "Waraqaan Wafid yeroo murtaa’aa qaba: yeroo waraqaa irratti agarsiifame keessatti qorannoo xumuraa [CONFIRM wording].",
            },
            "confirm_phone": "+251 91 127 7655",
            "destinations": DestinationRequirementSerializer(destinations, many=True).data,
        }
    )


@api_view(["POST"])
@throttle_classes([BookingCreateThrottle])
def appointment_create_view(request):
    serializer = AppointmentCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data

    ip = _client_ip(request)
    if not verify_captcha_token(data.get("captcha_token", ""), remote_ip=ip):
        return Response(
            {"detail": "Security verification failed. Please retry."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    service = None
    if data.get("service_slug"):
        service = Service.objects.filter(slug=data["service_slug"], is_active=True).first()

    specialty = None
    if data.get("specialty_slug"):
        specialty = Specialty.objects.filter(slug=data["specialty_slug"], is_active=True).first()

    doctor = None
    if data.get("doctor_slug") and data["doctor_slug"] != "any":
        doctor = Doctor.objects.filter(slug=data["doctor_slug"], is_active=True).first()

    destination = None
    if data.get("destination_code"):
        destination = DestinationRequirement.objects.filter(
            country_code=data["destination_code"].upper(), is_active=True
        ).first()

    init_data = request.META.get("HTTP_X_TELEGRAM_INIT_DATA", "")
    verified_tg = verify_mini_app_init_data(init_data) if init_data else None
    source = "mini_app" if verified_tg else data.get("source", "website")
    if source == "mini_app" and not verified_tg:
        source = "website"

    try:
        appointment, raw_token = create_appointment(
            booking_type=data["booking_type"],
            full_name=data.get("full_name", ""),
            phone=data["phone"],
            appointment_date=data["appointment_date"],
            start_time=data["start_time"],
            consent_given=data["consent_given"],
            source=source,
            email=data.get("email", ""),
            telegram_username=(
                verified_tg["username"] if verified_tg and verified_tg.get("username") else data.get("telegram_username", "")
            ),
            telegram_user_id=verified_tg["user_id"] if verified_tg else None,
            preferred_language=data.get("preferred_language", "en"),
            service=service,
            specialty=specialty,
            doctor=doctor,
            notes=data.get("notes", ""),
            destination_country=destination,
            passport_number=data.get("passport_number", ""),
            wafid_slip_number=data.get("wafid_slip_number", ""),
            actor_ip=ip,
        )
    except DjangoValidationError as exc:
        return Response({"detail": str(exc.message if hasattr(exc, "message") else exc)}, status=status.HTTP_400_BAD_REQUEST)
    except SlotUnavailableError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)

    payload = AppointmentDetailSerializer(appointment).data
    payload["manage_token"] = raw_token
    payload["visa_reminder"] = (
        "Bring your original valid passport and printed Wafid slip."
        if appointment.booking_type == "visa"
        else ""
    )
    return Response(payload, status=status.HTTP_201_CREATED)


@api_view(["GET", "PATCH"])
def appointment_manage_view(request, token: str):
    ip = _client_ip(request)
    if request.method == "GET":
        try:
            appt = get_appointment_by_manage_token(token)
        except InvalidManageTokenError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        return Response(AppointmentDetailSerializer(appt).data)

    serializer = RescheduleSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        appt = reschedule_appointment(
            token,
            new_date=serializer.validated_data["appointment_date"],
            new_time=serializer.validated_data["start_time"],
            actor_ip=ip,
        )
    except InvalidManageTokenError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
    except SlotUnavailableError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
    except BookingError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    return Response(AppointmentDetailSerializer(appt).data)


@api_view(["POST"])
def appointment_cancel_view(request, token: str):
    reason = str(request.data.get("reason", ""))[:200]
    try:
        appt = cancel_appointment(token, reason=reason, actor_ip=_client_ip(request))
    except InvalidManageTokenError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
    except BookingError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    return Response(AppointmentDetailSerializer(appt).data)


@api_view(["POST"])
def telegram_webhook_view(request):
    """Webhook entrypoint for @cosmopolitanmedical aiogram bot."""
    header_secret = request.META.get("HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN", "")
    if not verify_telegram_webhook_secret(header_secret):
        return Response({"detail": "Invalid webhook secret."}, status=status.HTTP_403_FORBIDDEN)

    if not isinstance(request.data, dict) or "update_id" not in request.data:
        return Response({"detail": "Invalid Telegram update payload."}, status=status.HTTP_400_BAD_REQUEST)

    process_telegram_webhook_update(request.data)
    return Response({"ok": True})


def _get_verified_mini_app_user(request):
    init_data = (
        request.META.get("HTTP_X_TELEGRAM_INIT_DATA", "")
        or (request.data.get("init_data", "") if isinstance(request.data, dict) else "")
    )
    return verify_mini_app_init_data(init_data)


@api_view(["POST"])
def mini_app_auth_view(request):
    """Verify Telegram WebApp initData HMAC-SHA256 and return verified user & appointments."""
    verified = _get_verified_mini_app_user(request)
    if verified is None:
        return Response(
            {"detail": "Invalid or expired Telegram Mini App session."},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    appts = (
        Appointment.objects.select_related("patient", "service", "specialty", "doctor", "destination_country")
        .filter(patient__telegram_user_id=verified["user_id"])
        .order_by("-appointment_date", "-start_time")[:10]
    )
    return Response(
        {
            "verified": True,
            "user": verified,
            "appointments": AppointmentDetailSerializer(appts, many=True).data,
        }
    )


@api_view(["GET"])
def mini_app_appointments_view(request):
    """Return appointments belonging exclusively to the HMAC-verified Telegram user."""
    verified = _get_verified_mini_app_user(request)
    if verified is None:
        return Response(
            {"detail": "Telegram Mini App authentication required."},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    appts = (
        Appointment.objects.select_related("patient", "service", "specialty", "doctor", "destination_country")
        .filter(patient__telegram_user_id=verified["user_id"])
        .order_by("-appointment_date", "-start_time")[:15]
    )
    return Response({"appointments": AppointmentDetailSerializer(appts, many=True).data})


@api_view(["PATCH"])
def mini_app_reschedule_view(request, reference_code: str):
    verified = _get_verified_mini_app_user(request)
    if verified is None:
        return Response(
            {"detail": "Telegram Mini App authentication required."},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    serializer = RescheduleSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        appt = reschedule_appointment_by_telegram(
            reference_code,
            verified["user_id"],
            new_date=serializer.validated_data["appointment_date"],
            new_time=serializer.validated_data["start_time"],
            actor_ip=_client_ip(request),
        )
    except InvalidManageTokenError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
    except SlotUnavailableError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
    except BookingError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    return Response(AppointmentDetailSerializer(appt).data)


@api_view(["POST"])
def mini_app_cancel_view(request, reference_code: str):
    verified = _get_verified_mini_app_user(request)
    if verified is None:
        return Response(
            {"detail": "Telegram Mini App authentication required."},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    reason = str(request.data.get("reason", ""))[:200]
    try:
        appt = cancel_appointment_by_telegram(
            reference_code,
            verified["user_id"],
            reason=reason,
            actor_ip=_client_ip(request),
        )
    except InvalidManageTokenError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
    except BookingError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    return Response(AppointmentDetailSerializer(appt).data)
