"""Register Telegram Bot webhook URL and secret token with Telegram Bot API."""

import json
import urllib.request
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Register Telegram webhook for @cosmopolitanmedical bot."

    def add_arguments(self, parser):
        parser.add_argument(
            "--url",
            type=str,
            default="",
            help="Full HTTPS webhook URL (defaults to PUBLIC_SITE_URL + /api/v1/telegram/webhook/)",
        )

    def handle(self, *args, **options):
        token = getattr(settings, "TELEGRAM_BOT_TOKEN", "")
        secret = getattr(settings, "TELEGRAM_WEBHOOK_SECRET", "")
        if not token:
            raise CommandError("TELEGRAM_BOT_TOKEN is required.")

        base = getattr(settings, "PUBLIC_SITE_URL", "").rstrip("/")
        webhook_url = options["url"].strip() or f"{base}/api/v1/telegram/webhook/"
        if not webhook_url.startswith("https://"):
            raise CommandError(f"Telegram webhooks require HTTPS: {webhook_url}")

        payload = {"url": webhook_url}
        if secret:
            payload["secret_token"] = secret

        req = urllib.request.Request(
            f"https://api.telegram.org/bot{token}/setWebhook",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            result = json.loads(resp.read().decode("utf-8"))
        self.stdout.write(self.style.SUCCESS(f"Webhook response: {result}"))
