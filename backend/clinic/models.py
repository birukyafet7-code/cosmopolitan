"""Core Django models for Cosmopolitan Internal Medicine Speciality Clinic."""

from django.conf import settings
from django.db import models
from django.db.models import Q
from .security import decrypt_passport_number, encrypt_passport_number, mask_passport_number
from .validators import normalize_ethiopian_phone


class ClinicProfile(models.Model):
    """Single-source-of-truth NAP and clinic configuration."""

    official_name_en = models.CharField(
        max_length=200, default="Cosmopolitan Internal Medicine Speciality Clinic"
    )
    official_name_am = models.CharField(
        max_length=200,
        default="ኮዝሞፖሊታን የውስጥ ደዌ ስፔሻሊቲ ክሊኒክ [CONFIRM]",
    )
    official_name_om = models.CharField(
        max_length=200,
        default="Kilinika Ispeeshaalistii Yaala Keessoo Kozmopolitaan [CONFIRM]",
    )
    alternate_name_seo = models.CharField(
        max_length=200,
        default="Cosmopolitan Medical Center",
        help_text="Legacy name used ONLY in JSON-LD alternateName for search continuity.",
    )
    tagline_am = models.CharField(max_length=200, default="ለእርሶ እና ለቤተሰቦ ጤና!")
    address_en = models.TextField(
        default="Bulgaria area, next to St. Michael Church, Kirkos Sub-city, Woreda 06, Addis Ababa, Ethiopia"
    )
    address_am = models.TextField(
        default="ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን፣ ቂርቆስ ክፍለ ከተማ ወረዳ 06፣ አዲስ አበባ፣ ኢትዮጵያ"
    )
    address_om = models.TextField(
        default="Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el, Kutaa Magaalaa Qirqoos, Aanaa 06, Finfinnee, Itoophiyaa"
    )
    plus_code = models.CharField(max_length=32, default="XPWV+HPF")
    phone_primary = models.CharField(max_length=20, default="+251911277655")
    phone_secondary = models.CharField(max_length=20, default="+251977887755")
    telegram_handle = models.CharField(max_length=64, default="@cosmopolitanmedical")
    telegram_url = models.URLField(default="https://t.me/cosmopolitanmedical")
    facebook_url = models.URLField(blank=True, null=True)
    email = models.EmailField(default="cosmopolitan.addis.01@gmail.com")
    hours_summary_en = models.CharField(max_length=200, default="Open 24/7. Appointments recommended.")
    hours_summary_am = models.CharField(
        max_length=200, default="በቀን 24 ሰዓት በሳምንት 7 ቀን ክፍት ነን። ቀጠሮ አስቀድመው እንዲይዙ ይመከራል።"
    )
    hours_summary_om = models.CharField(
        max_length=200, default="Guyyaa fi halkan sa’aatii 24/7 banaadha. Beellama duraan qabachuun ni gorfama."
    )
    announcement_active = models.BooleanField(default=False)
    announcement_en = models.CharField(max_length=280, blank=True)
    announcement_am = models.CharField(max_length=280, blank=True)
    announcement_om = models.CharField(max_length=280, blank=True)
    data_retention_days = models.PositiveIntegerField(default=365)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Clinic Profile"
        verbose_name_plural = "Clinic Profile"

    def __str__(self) -> str:
        return self.official_name_en


class Service(models.Model):
    CATEGORY_CHOICES = [
        ("consultation", "Consultation"),
        ("lab", "Diagnostic Laboratory"),
        ("visa", "Wafid & Visa Medical"),
        ("imaging", "Imaging & Screening"),
    ]

    slug = models.SlugField(unique=True)
    category = models.CharField(max_length=24, choices=CATEGORY_CHOICES)
    title_en = models.CharField(max_length=160)
    title_am = models.CharField(max_length=160)
    title_om = models.CharField(max_length=160, blank=True)
    summary_en = models.TextField()
    summary_am = models.TextField()
    summary_om = models.TextField(blank=True)
    duration_minutes = models.PositiveSmallIntegerField(default=30)
    confirm_note = models.CharField(max_length=200, blank=True)
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "title_en"]

    def __str__(self) -> str:
        return self.title_en


class Specialty(models.Model):
    slug = models.SlugField(unique=True)
    name_en = models.CharField(max_length=160)
    name_am = models.CharField(max_length=160)
    name_om = models.CharField(max_length=160, blank=True)
    focus_en = models.TextField(blank=True)
    focus_am = models.TextField(blank=True)
    focus_om = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "name_en"]
        verbose_name_plural = "Specialties"

    def __str__(self) -> str:
        return self.name_en


class Doctor(models.Model):
    slug = models.SlugField(unique=True)
    full_name_en = models.CharField(max_length=180)
    full_name_am = models.CharField(max_length=180)
    full_name_om = models.CharField(max_length=180, blank=True)
    role_en = models.CharField(max_length=180)
    role_am = models.CharField(max_length=180)
    role_om = models.CharField(max_length=180, blank=True)
    specialty = models.ForeignKey(
        Specialty, on_delete=models.SET_NULL, null=True, blank=True, related_name="doctors"
    )
    services = models.ManyToManyField(Service, blank=True, related_name="doctors")
    languages_en = models.CharField(max_length=180, default="Amharic · English")
    languages_am = models.CharField(max_length=180, default="አማርኛ · እንግሊዝኛ")
    languages_om = models.CharField(max_length=180, default="Afaan Oromoo · Amaariffa · Ingiliffa")
    photo_url = models.URLField(blank=True)
    is_placeholder = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "full_name_en"]

    def __str__(self) -> str:
        return self.full_name_en


class AvailabilityRule(models.Model):
    WEEKDAYS = [
        (0, "Monday"),
        (1, "Tuesday"),
        (2, "Wednesday"),
        (3, "Thursday"),
        (4, "Friday"),
        (5, "Saturday"),
        (6, "Sunday"),
    ]

    doctor = models.ForeignKey(
        Doctor,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="availability_rules",
        help_text="Leave blank for clinic-wide general booking slot capacity.",
    )
    weekday = models.PositiveSmallIntegerField(choices=WEEKDAYS)
    start_time = models.TimeField()
    end_time = models.TimeField()
    slot_minutes = models.PositiveSmallIntegerField(default=30)
    max_concurrent = models.PositiveSmallIntegerField(default=3)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["weekday", "start_time"]

    def __str__(self) -> str:
        target = self.doctor.full_name_en if self.doctor else "Clinic-wide"
        return f"{target} ({self.get_weekday_display()} {self.start_time}-{self.end_time})"


class ClosedDate(models.Model):
    date = models.DateField(unique=True)
    reason_en = models.CharField(max_length=200)
    reason_am = models.CharField(max_length=200, blank=True)
    reason_om = models.CharField(max_length=200, blank=True)
    is_full_day = models.BooleanField(default=True)
    start_time = models.TimeField(null=True, blank=True)
    end_time = models.TimeField(null=True, blank=True)

    class Meta:
        ordering = ["date"]

    def __str__(self) -> str:
        return f"{self.date} ({self.reason_en})"


class PatientContact(models.Model):
    LANG_CHOICES = [
        ("en", "English"),
        ("am", "Amharic"),
        ("om", "Afaan Oromoo"),
    ]

    full_name = models.CharField(max_length=160)
    phone_e164 = models.CharField(max_length=20, db_index=True)
    email = models.EmailField(blank=True)
    telegram_user_id = models.BigIntegerField(null=True, blank=True, unique=True)
    telegram_username = models.CharField(max_length=80, blank=True)
    preferred_language = models.CharField(max_length=5, choices=LANG_CHOICES, default="en")
    consent_given = models.BooleanField(default=False)
    consent_timestamp = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        if self.phone_e164:
            self.phone_e164 = normalize_ethiopian_phone(self.phone_e164)
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.full_name} ({self.phone_e164})"


class DestinationRequirement(models.Model):
    """Editable by staff in Django Admin without developer changes."""

    country_code = models.CharField(max_length=4, unique=True)
    country_name_en = models.CharField(max_length=120)
    country_name_am = models.CharField(max_length=120)
    country_name_om = models.CharField(max_length=120, blank=True)
    passport_validity_note_en = models.TextField(default="[CONFIRM: clinic to approve]")
    passport_validity_note_am = models.TextField(default="[CONFIRM: ክሊኒኩ የሚያረጋግጠው]")
    passport_validity_note_om = models.TextField(default="[CONFIRM: kilinikni kan mirkaneessu]")
    photo_spec_en = models.TextField(default="[CONFIRM: clinic to approve]")
    photo_spec_am = models.TextField(default="[CONFIRM: ክሊኒኩ የሚያረጋግጠው]")
    photo_spec_om = models.TextField(default="[CONFIRM: kilinikni kan mirkaneessu]")
    extra_documents_en = models.JSONField(default=list, blank=True)
    extra_documents_am = models.JSONField(default=list, blank=True)
    extra_documents_om = models.JSONField(default=list, blank=True)
    notes_en = models.TextField(default="[CONFIRM: clinic to approve]")
    notes_am = models.TextField(default="[CONFIRM: ክሊኒኩ የሚያረጋግጠው]")
    notes_om = models.TextField(default="[CONFIRM: kilinikni kan mirkaneessu]")
    is_active = models.BooleanField(default=True)
    last_verified = models.DateField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["country_name_en"]

    def __str__(self) -> str:
        return f"{self.country_name_en} ({self.country_code})"


class Appointment(models.Model):
    BOOKING_TYPES = [
        ("consultation", "Consultation"),
        ("lab", "Lab Test"),
        ("visa", "Visa Medical"),
    ]
    SOURCE_CHOICES = [
        ("website", "Website"),
        ("telegram_bot", "Telegram Bot"),
        ("mini_app", "Telegram Mini App"),
        ("staff", "Staff Admin"),
    ]
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("confirmed", "Confirmed"),
        ("completed", "Completed"),
        ("cancelled", "Cancelled"),
        ("no_show", "No-Show"),
    ]

    reference_code = models.CharField(max_length=24, unique=True, db_index=True)
    booking_type = models.CharField(max_length=16, choices=BOOKING_TYPES)
    source = models.CharField(max_length=20, choices=SOURCE_CHOICES, default="website")
    patient = models.ForeignKey(PatientContact, on_delete=models.PROTECT, related_name="appointments")
    service = models.ForeignKey(Service, on_delete=models.SET_NULL, null=True, blank=True)
    specialty = models.ForeignKey(Specialty, on_delete=models.SET_NULL, null=True, blank=True)
    doctor = models.ForeignKey(Doctor, on_delete=models.SET_NULL, null=True, blank=True)
    appointment_date = models.DateField(db_index=True)
    start_time = models.TimeField()
    end_time = models.TimeField()
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="pending", db_index=True)
    notes = models.TextField(blank=True)

    # Visa medical fields
    destination_country = models.ForeignKey(
        DestinationRequirement, on_delete=models.SET_NULL, null=True, blank=True
    )
    passport_number_encrypted = models.TextField(blank=True)
    wafid_slip_number = models.CharField(max_length=80, blank=True)

    # Expiring self-service reschedule/cancel token hash
    manage_token_hash = models.CharField(max_length=64, unique=True, null=True, blank=True)
    manage_token_expires_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-appointment_date", "-start_time"]
        constraints = [
            models.UniqueConstraint(
                fields=["doctor", "appointment_date", "start_time"],
                condition=Q(doctor__isnull=False) & ~Q(status="cancelled"),
                name="uniq_active_doctor_slot",
            )
        ]

    def set_passport_number(self, plaintext: str) -> None:
        self.passport_number_encrypted = encrypt_passport_number(plaintext)

    def get_passport_number(self) -> str:
        return decrypt_passport_number(self.passport_number_encrypted)

    @property
    def passport_masked(self) -> str:
        return mask_passport_number(self.get_passport_number())

    def __str__(self) -> str:
        return f"{self.reference_code} · {self.appointment_date} {self.start_time}"


class Reminder(models.Model):
    CHANNEL_CHOICES = [
        ("telegram", "Telegram"),
        ("email", "Email"),
        ("sms", "SMS"),
    ]
    TYPE_CHOICES = [
        ("confirmation", "Instant Confirmation"),
        ("24h", "24-Hour Reminder"),
        ("2h", "2-Hour Reminder"),
    ]
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("sent", "Sent"),
        ("failed", "Failed"),
        ("skipped", "Skipped"),
    ]

    appointment = models.ForeignKey(Appointment, on_delete=models.CASCADE, related_name="reminders")
    channel = models.CharField(max_length=16, choices=CHANNEL_CHOICES)
    reminder_type = models.CharField(max_length=16, choices=TYPE_CHOICES)
    scheduled_for = models.DateTimeField(db_index=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="pending")
    error_message = models.TextField(blank=True)

    class Meta:
        ordering = ["scheduled_for"]

    def __str__(self) -> str:
        return f"{self.appointment.reference_code} [{self.channel}:{self.reminder_type}]"


class Result(models.Model):
    """V2 HOOK ONLY — Patient result delivery is NOT implemented in V1."""

    RELEASE_STATUS_CHOICES = [
        ("draft", "Draft"),
        ("doctor_reviewed", "Doctor Reviewed"),
        ("released", "Released"),
        ("revoked", "Revoked"),
    ]

    appointment = models.OneToOneField(Appointment, on_delete=models.CASCADE, related_name="result_hook")
    release_status = models.CharField(
        max_length=20, choices=RELEASE_STATUS_CHOICES, default="draft"
    )
    patient_release_consent = models.BooleanField(default=False)
    released_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )
    released_at = models.DateTimeField(null=True, blank=True)
    summary_notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"Result hook for {self.appointment.reference_code} ({self.release_status})"


class AccessAuditLog(models.Model):
    """Audit trail for staff actions, booking mutations, and future V2 result access."""

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )
    action = models.CharField(max_length=80)
    target_model = models.CharField(max_length=80)
    target_id = models.CharField(max_length=80)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.action} on {self.target_model}:{self.target_id}"
