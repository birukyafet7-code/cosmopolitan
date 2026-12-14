"""Tests for booking concurrency, double-booking prevention, passport encryption, Ethiopian phone validation, and readiness checker."""

from datetime import date, time, timedelta
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient
from clinic.models import Appointment, DestinationRequirement, Doctor, Result
from clinic.services.booking import (
    SlotUnavailableError,
    cancel_appointment,
    create_appointment,
    reschedule_appointment,
)


class BookingEngineTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_clinic")

    def test_visa_booking_encrypts_passport_and_prevents_double_booking(self):
        target_date = date.today() + timedelta(days=2)
        doctor = Doctor.objects.first()
        dest = DestinationRequirement.objects.get(country_code="SA")

        appt, token = create_appointment(
            booking_type="visa",
            full_name="Abebe Kebede",
            phone="0911277655",
            appointment_date=target_date,
            start_time=time(10, 30),
            consent_given=True,
            doctor=doctor,
            destination_country=dest,
            passport_number="EP1234567",
            wafid_slip_number="WAF-99881",
        )

        self.assertEqual(appt.patient.phone_e164, "+251911277655")
        self.assertNotIn("EP1234567", appt.passport_number_encrypted)
        self.assertEqual(appt.get_passport_number(), "EP1234567")
        self.assertEqual(appt.passport_masked, "*****4567")
        self.assertTrue(len(token) > 20)

        with self.assertRaises(SlotUnavailableError):
            create_appointment(
                booking_type="consultation",
                full_name="Tigist Alemu",
                phone="+251977887755",
                appointment_date=target_date,
                start_time=time(10, 30),
                consent_given=True,
                doctor=doctor,
            )

    def test_reschedule_and_cancel_via_token(self):
        d1 = date.today() + timedelta(days=3)
        d2 = date.today() + timedelta(days=4)
        doctor = Doctor.objects.first()

        appt, token = create_appointment(
            booking_type="consultation",
            full_name="Beka Tadesse",
            phone="+251912345678",
            appointment_date=d1,
            start_time=time(9, 0),
            consent_given=True,
            doctor=doctor,
        )

        updated = reschedule_appointment(token, new_date=d2, new_time=time(11, 30))
        self.assertEqual(updated.appointment_date, d2)
        self.assertEqual(updated.start_time, time(11, 30))

        cancelled = cancel_appointment(token, reason="Travel delayed")
        self.assertEqual(cancelled.status, "cancelled")

    def test_api_endpoints_and_v2_result_hook_isolated(self):
        client = APIClient()
        target_date = (date.today() + timedelta(days=2)).isoformat()

        resp_avail = client.get(reverse("api-availability"), {"date": target_date})
        self.assertEqual(resp_avail.status_code, 200)
        self.assertGreater(len(resp_avail.json()["slots"]), 0)

        resp_visa = client.get(reverse("api-visa-requirements"))
        self.assertEqual(resp_visa.status_code, 200)
        self.assertEqual(len(resp_visa.json()["destinations"]), 6)

        resp_create = client.post(
            reverse("api-appointment-create"),
            {
                "booking_type": "lab",
                "service_slug": "diagnostic-lab",
                "appointment_date": target_date,
                "start_time": "10:30",
                "full_name": "Hanna Tesfaye",
                "phone": "0911223344",
                "consent_given": True,
                "preferred_language": "am",
            },
            format="json",
        )
        self.assertEqual(resp_create.status_code, 201)
        body = resp_create.json()
        self.assertTrue(body["reference_code"].startswith("COS-"))
        self.assertIn("manage_token", body)

        # V2 Result hook exists on model with zero delivery endpoints in V1
        appt_obj = Appointment.objects.get(reference_code=body["reference_code"])
        hook = Result.objects.create(appointment=appt_obj)
        self.assertEqual(hook.release_status, "draft")
        self.assertFalse(hook.patient_release_consent)


class Phase3TelegramAndReminderTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_clinic")

    @staticmethod
    def _build_signed_init_data(bot_token: str, user_id: int = 99887766) -> str:
        import hashlib
        import hmac
        import json
        import time
        import urllib.parse

        user_json = json.dumps(
            {"id": user_id, "first_name": "Dawit", "username": "dawit_et", "language_code": "am"},
            separators=(",", ":"),
        )
        pairs = {
            "auth_date": str(int(time.time())),
            "query_id": "AAHdF6IQAAAAAN0XohDhrOrc",
            "user": user_json,
        }
        check_string = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
        secret = hmac.new(b"WebAppData", bot_token.encode("utf-8"), hashlib.sha256).digest()
        sig = hmac.new(secret, check_string.encode("utf-8"), hashlib.sha256).hexdigest()
        return urllib.parse.urlencode({**pairs, "hash": sig})

    def test_mini_app_hmac_verification_and_pii_safe_reminders(self):
        from django.test import override_settings
        from clinic.services.notifications import build_reminder_message
        from clinic.telegram_auth import verify_mini_app_init_data

        token = "123456:TEST_BOT_TOKEN_ONLY"
        init_data = self._build_signed_init_data(token, user_id=55443322)

        verified = verify_mini_app_init_data(init_data, bot_token_override=token)
        self.assertIsNotNone(verified)
        self.assertEqual(verified["user_id"], 55443322)
        self.assertIsNone(verify_mini_app_init_data(init_data + "tampered", bot_token_override=token))

        dest = DestinationRequirement.objects.get(country_code="SA")
        target_date = (date.today() + timedelta(days=3)).isoformat()

        with override_settings(TELEGRAM_BOT_TOKEN=token, TELEGRAM_WEBHOOK_SECRET="sec123"):
            client = APIClient()
            resp = client.post(
                reverse("api-appointment-create"),
                {
                    "booking_type": "visa",
                    "service_slug": "visa-medical",
                    "destination_code": "SA",
                    "passport_number": "EP7654321",
                    "appointment_date": target_date,
                    "start_time": "10:30",
                    "full_name": "DawitBekele",
                    "phone": "0911998877",
                    "consent_given": True,
                    "preferred_language": "en",
                },
                format="json",
                HTTP_X_TELEGRAM_INIT_DATA=init_data,
            )
            self.assertEqual(resp.status_code, 201)
            ref = resp.json()["reference_code"]
            appt = Appointment.objects.get(reference_code=ref)
            self.assertEqual(appt.source, "mini_app")
            self.assertEqual(appt.patient.telegram_user_id, 55443322)
            self.assertTrue(appt.reminders.filter(channel="telegram").exists())

            # Ensure passport number NEVER appears in reminder copy
            _subject, body = build_reminder_message(appt, "24h")
            self.assertNotIn("EP7654321", body)
            self.assertIn(ref, body)

            # Webhook rejects invalid secret
            bad_wh = client.post(
                reverse("api-telegram-webhook"),
                {"update_id": 1},
                format="json",
                HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN="wrong",
            )
            self.assertEqual(bad_wh.status_code, 403)


class Phase4AdminAndHealthTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_clinic")

    def test_health_endpoint_and_admin_csv_export_masks_passport(self):
        from django.contrib.auth import get_user_model

        client = APIClient()
        health = client.get(reverse("api-health"))
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["status"], "ok")

        dest = DestinationRequirement.objects.get(country_code="SA")
        appt, _ = create_appointment(
            booking_type="visa",
            full_name="Mekdes Tadesse",
            phone="0911554433",
            appointment_date=date.today() + timedelta(days=1),
            start_time=time(10, 30),
            consent_given=True,
            destination_country=dest,
            passport_number="EP8899001",
        )

        User = get_user_model()
        staff = User.objects.create_superuser("reception", "reception@example.com", "StrongPass123!")
        self.client.force_login(staff)

        dashboard_resp = self.client.get("/admin/")
        self.assertEqual(dashboard_resp.status_code, 200)
        self.assertContains(dashboard_resp, "Reception Daily Overview")

        csv_resp = self.client.post(
            reverse("admin:clinic_appointment_changelist"),
            {"action": "action_export_csv", "_selected_action": [str(appt.pk)]},
        )
        self.assertEqual(csv_resp.status_code, 200)
        csv_text = csv_resp.content.decode("utf-8")
        self.assertIn("*****9001", csv_text)
        self.assertNotIn("EP8899001", csv_text)
