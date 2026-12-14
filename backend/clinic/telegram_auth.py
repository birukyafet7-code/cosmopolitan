"""Server-side Telegram webhook secret and Mini App initData HMAC-SHA256 verification."""

import hashlib
import hmac
import json
import time
import urllib.parse
from django.conf import settings


def verify_telegram_webhook_secret(header_secret: str) -> bool:
    """Verify X-Telegram-Bot-Api-Secret-Token in constant time."""
    expected = getattr(settings, "TELEGRAM_WEBHOOK_SECRET", "") or ""
    if not expected:
        return bool(getattr(settings, "DEBUG", False))
    if not header_secret:
        return False
    return hmac.compare_digest(expected.encode("utf-8"), header_secret.encode("utf-8"))


def verify_mini_app_init_data(
    init_data: str, *, max_age_seconds: int = 86400, bot_token_override: str | None = None
) -> dict | None:
    """Verify Telegram WebApp.initData HMAC-SHA256 signature and return verified user payload."""
    bot_token = (
        bot_token_override
        if bot_token_override is not None
        else getattr(settings, "TELEGRAM_BOT_TOKEN", "")
    )
    if not bot_token or not init_data:
        return None

    try:
        parsed_pairs = urllib.parse.parse_qsl(init_data, keep_blank_values=True, strict_parsing=True)
    except ValueError:
        return None

    data_map = dict(parsed_pairs)
    received_hash = data_map.pop("hash", "")
    if not received_hash:
        return None

    data_check_string = "\n".join(
        f"{key}={value}" for key, value in sorted(data_map.items(), key=lambda item: item[0])
    )
    secret_key = hmac.new(b"WebAppData", bot_token.encode("utf-8"), hashlib.sha256).digest()
    expected_hash = hmac.new(
        secret_key, data_check_string.encode("utf-8"), hashlib.sha256
    ).hexdigest()

    if not hmac.compare_digest(expected_hash, received_hash):
        return None

    try:
        auth_date = int(data_map.get("auth_date", "0"))
    except ValueError:
        return None

    now_ts = int(time.time())
    if auth_date <= 0 or (now_ts - auth_date) > max_age_seconds:
        return None

    user_raw = data_map.get("user", "")
    if not user_raw:
        return None

    try:
        user_obj = json.loads(user_raw)
    except json.JSONDecodeError:
        return None

    user_id = user_obj.get("id")
    if not isinstance(user_id, int):
        return None

    return {
        "user_id": user_id,
        "first_name": str(user_obj.get("first_name", "")),
        "last_name": str(user_obj.get("last_name", "")),
        "username": str(user_obj.get("username", "")),
        "language_code": str(user_obj.get("language_code", "en")),
        "start_param": str(data_map.get("start_param", "")),
        "auth_date": auth_date,
    }
