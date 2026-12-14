"""Security helpers: at-rest passport encryption, token hashing, and CAPTCHA verification."""

import base64
import hashlib
import json
import os
import secrets
import urllib.parse
import urllib.request
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from cryptography.fernet import Fernet, InvalidToken


def _get_fernet() -> Fernet:
    key = getattr(settings, "FIELD_ENCRYPTION_KEY", "") or os.getenv("FIELD_ENCRYPTION_KEY", "")
    if key:
        return Fernet(key.encode("utf-8"))

    if settings.DEBUG or os.getenv("DJANGO_USE_SQLITE", "0") == "1":
        digest = hashlib.sha256(settings.SECRET_KEY.encode("utf-8")).digest()
        dev_key = base64.urlsafe_b64encode(digest)
        return Fernet(dev_key)

    raise ImproperlyConfigured("FIELD_ENCRYPTION_KEY must be set in production.")


def encrypt_passport_number(plaintext: str) -> str:
    cleaned = (plaintext or "").strip().upper()
    if not cleaned:
        return ""
    return _get_fernet().encrypt(cleaned.encode("utf-8")).decode("utf-8")


def decrypt_passport_number(ciphertext: str) -> str:
    if not ciphertext:
        return ""
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken:
        return ""


def mask_passport_number(plaintext: str) -> str:
    cleaned = (plaintext or "").strip()
    if not cleaned:
        return ""
    if len(cleaned) <= 4:
        return "*" * len(cleaned)
    return f"{'*' * (len(cleaned) - 4)}{cleaned[-4:]}"


def generate_manage_token() -> tuple[str, str]:
    """Return (raw_token, sha256_hex_hash) so only the hash is persisted."""
    raw = secrets.token_urlsafe(32)
    return raw, hash_manage_token(raw)


def hash_manage_token(raw_token: str) -> str:
    return hashlib.sha256((raw_token or "").encode("utf-8")).hexdigest()


def verify_captcha_token(token: str, remote_ip: str = "") -> bool:
    """Verify Cloudflare Turnstile or hCaptcha token when configured."""
    provider = getattr(settings, "CAPTCHA_PROVIDER", "disabled").lower()
    secret = getattr(settings, "CAPTCHA_SECRET_KEY", "")

    if provider == "disabled" or not secret:
        return True

    if not token:
        return False

    endpoint = (
        "https://challenges.cloudflare.com/turnstile/v0/siteverify"
        if provider == "turnstile"
        else "https://hcaptcha.com/siteverify"
    )
    payload = urllib.parse.urlencode(
        {"secret": secret, "response": token, "remoteip": remote_ip}
    ).encode("utf-8")
    req = urllib.request.Request(endpoint, data=payload, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return bool(data.get("success"))
    except Exception:
        return False
