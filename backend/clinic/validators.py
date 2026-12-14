"""Validation helpers for Ethiopian phone numbers and patient inputs."""

import re
from django.core.exceptions import ValidationError

ETHIOPIAN_PHONE_REGEX = re.compile(r"^(?:\+251|251|0)?([79]\d{8})$")


def normalize_ethiopian_phone(raw_phone: str) -> str:
    """Normalize valid Ethiopian mobile numbers (+2519..., +2517..., 09..., 07...) to E.164."""
    cleaned = re.sub(r"[\s\-().]", "", raw_phone or "")
    match = ETHIOPIAN_PHONE_REGEX.match(cleaned)
    if not match:
        raise ValidationError(
            "Enter a valid Ethiopian phone number (e.g. +251911277655 or 0911277655)."
        )
    return f"+251{match.group(1)}"
