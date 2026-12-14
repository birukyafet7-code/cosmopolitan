"""Ethiopian calendar conversion helper using Julian Day Number (JDN)."""

from datetime import date

ETHIOPIAN_EPOCH = 1724220

ETHIOPIAN_MONTHS_EN = [
    "Meskerem",
    "Tikimt",
    "Hidar",
    "Tahsas",
    "Tir",
    "Yekatit",
    "Megabit",
    "Miazia",
    "Ginbot",
    "Sene",
    "Hamle",
    "Nehase",
    "Pagume",
]

ETHIOPIAN_MONTHS_AM = [
    "መስከረም",
    "ጥቅምት",
    "ኅዳር",
    "ታኅሣሥ",
    "ጥር",
    "የካቲት",
    "መጋቢት",
    "ሚያዝያ",
    "ግንቦት",
    "ሰኔ",
    "ሐምሌ",
    "ነሐሴ",
    "ጳጉሜ",
]


def _gregorian_to_jdn(y: int, m: int, d: int) -> int:
    a = (14 - m) // 12
    y_adj = y + 4800 - a
    m_adj = m + 12 * a - 3
    return d + ((153 * m_adj + 2) // 5) + 365 * y_adj + (y_adj // 4) - (y_adj // 100) + (y_adj // 400) - 32045


def gregorian_to_ethiopian(g_date: date) -> dict:
    """Convert Gregorian date to Ethiopian calendar parts and formatted display strings."""
    jdn = _gregorian_to_jdn(g_date.year, g_date.month, g_date.day)
    r = (jdn - ETHIOPIAN_EPOCH) % 1461
    n = (r % 365) + 365 * (r // 1460)
    et_year = 4 * ((jdn - ETHIOPIAN_EPOCH) // 1461) + (r // 365) - (r // 1460)
    et_month = (n // 30) + 1
    et_day = (n % 30) + 1

    idx = max(0, min(et_month - 1, len(ETHIOPIAN_MONTHS_EN) - 1))
    return {
        "year": et_year,
        "month": et_month,
        "day": et_day,
        "month_name_en": ETHIOPIAN_MONTHS_EN[idx],
        "month_name_am": ETHIOPIAN_MONTHS_AM[idx],
        "display_en": f"{ETHIOPIAN_MONTHS_EN[idx]} {et_day}, {et_year} E.C.",
        "display_am": f"{ETHIOPIAN_MONTHS_AM[idx]} {et_day}፣ {et_year} ዓ.ም.",
    }
