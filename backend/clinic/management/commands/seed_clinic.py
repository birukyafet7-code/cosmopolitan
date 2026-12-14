"""Idempotent seed command for initial clinic profile, services, specialties, doctors, rules, and visa requirements."""

from datetime import time
from django.core.management.base import BaseCommand
from clinic.models import (
    AvailabilityRule,
    ClinicProfile,
    DestinationRequirement,
    Doctor,
    Service,
    Specialty,
)


class Command(BaseCommand):
    help = "Seed Cosmopolitan Clinic catalog, doctors, availability rules, and Wafid/LMRA requirements."

    def handle(self, *args, **options):
        ClinicProfile.objects.get_or_create(pk=1)

        services_data = [
            {
                "slug": "diagnostic-lab",
                "category": "lab",
                "title_en": "Diagnostic Laboratory",
                "title_am": "የምርመራ ላቦራቶሪ",
                "title_om": "Laaboraatoorii Qorannoo",
                "summary_en": "Automated hematology, clinical chemistry, serology, microbiology, and metabolic panels.",
                "summary_am": "ፈጣን እና ትክክለኛ የደም፣ የኬሚስትሪ፣ የሆርሞን እና የማይክሮባዮሎጂ የላቦራቶሪ ምርመራዎች።",
                "summary_om": "Qorannoo dhiigaa, keemistirii kilinikaa, heemaatooloojii fi dhibee daddarboo.",
                "duration_minutes": 30,
                "display_order": 1,
            },
            {
                "slug": "internal-medicine",
                "category": "consultation",
                "title_en": "Internal Medicine",
                "title_am": "የውስጥ ደዌ ህክምና",
                "title_om": "Yaala Keessoo (Internal Medicine)",
                "summary_en": "Comprehensive adult medicine covering chronic disease management, hypertension, and diabetes.",
                "summary_am": "ለአዋቂዎች የተሟላ የውስጥ ደዌ ምርመራ፣ የደም ግፊት እና የስኳር ህመም ክትትል።",
                "summary_om": "Marii ogeessa yaala keessoo, hordoffii dhiibbaa dhiigaa fi dhukkuba sukkaaraa.",
                "duration_minutes": 30,
                "display_order": 2,
            },
            {
                "slug": "visa-medical",
                "category": "visa",
                "title_en": "Wafid & Visa Medical Exams",
                "title_am": "የዋፊድ እና የቪዛ ህክምና ምርመራ",
                "title_om": "Qorannoo Fayyaa Wafid & Viizaa",
                "summary_en": "Authorized medical screening for Saudi Arabia, UAE, Bahrain (LMRA), Qatar, Kuwait, and Oman.",
                "summary_am": "ለሳውዲ አረቢያ፣ ዩኤኢ፣ ባህሬን (LMRA)፣ ኳታር፣ ኩዌት እና ኦማን የቪዛ ህክምና ምርመራ።",
                "summary_om": "Qorannoo fayyaa imala hojii Sa’uudii, UAE, Bahireen (LMRA), Qaxar, Kuweet fi Omaan.",
                "duration_minutes": 45,
                "display_order": 3,
            },
            {
                "slug": "imaging-screening",
                "category": "imaging",
                "title_en": "Imaging & Screening",
                "title_am": "የምስል እና የጤና ፍተሻ ምርመራ",
                "title_om": "Suuraa Keessoo fi Sakatta’iinsa",
                "summary_en": "Diagnostic imaging and cardiac screening integrated into internal medicine and visa care.",
                "summary_am": "ከውስጥ ደዌ እና ከቪዛ ምርመራ ጋር የተቀናጀ የምስል እና የልብ ፍተሻ አገልግሎት።",
                "summary_om": "Suuraa fayyaa fi sakatta’iinsa onnee yaala keessoo fi qorannoo viizaa waliin.",
                "duration_minutes": 30,
                "confirm_note": "[CONFIRM: ultrasound, ECG, X-ray]",
                "display_order": 4,
            },
        ]
        for s in services_data:
            Service.objects.update_or_create(slug=s["slug"], defaults=s)

        specialties_data = [
            ("cardiology", "Cardiology", "የልብ ህክምና", "Yaala Onnee (Cardiology)", 1),
            ("diabetes-endocrinology", "Diabetes & Endocrinology", "የስኳር እና ኢንዶክሪኖሎጂ ህክምና", "Dhukkuba Sukkaaraa & Hormoonii", 2),
            ("hematology", "Hematology", "የደም ህክምና", "Yaala Dhiigaa (Hematology)", 3),
            ("infectious-diseases", "Infectious Diseases", "የተላላፊ በሽታዎች ህክምና", "Dhukkuboota Daddarboo", 4),
            ("nephrology", "Nephrology / Kidney", "የኩላሊት ህመም ህክምና", "Yaala Kalee (Nephrology)", 5),
            ("oncology", "Oncology", "የካንሰር ህክምና", "Yaala Kaansarii (Oncology)", 6),
            ("neurology", "Neurology", "የነርቭ ህክምና", "Yaala Narvii (Neurology)", 7),
        ]
        specialty_map = {}
        for slug, en, am, om, order in specialties_data:
            obj, _ = Specialty.objects.update_or_create(
                slug=slug,
                defaults={"name_en": en, "name_am": am, "name_om": om, "display_order": order},
            )
            specialty_map[slug] = obj

        doctors_data = [
            {
                "slug": "doc-internal-1",
                "full_name_en": "[CONFIRM: Lead Internal Medicine Physician]",
                "full_name_am": "[CONFIRM: ዋና የውስጥ ደዌ ስፔሻሊስት ሀኪም]",
                "full_name_om": "[CONFIRM: Hakiima Ispeeshaalistii Yaala Keessoo]",
                "role_en": "Consultant Internist & Medical Director",
                "role_am": "የውስጥ ደዌ ስፔሻሊስት እና የህክምና ዳይሬክተር",
                "role_om": "Ispeeshaalistii Yaala Keessoo fi Daarektara Yaalaa",
                "specialty": None,
                "is_placeholder": True,
                "display_order": 1,
            },
            {
                "slug": "doc-cardio-1",
                "full_name_en": "[CONFIRM: Consultant Cardiologist]",
                "full_name_am": "[CONFIRM: የልብ ህክምና ስፔሻሊስት ሀኪም]",
                "full_name_om": "[CONFIRM: Ispeeshaalistii Yaala Onnee]",
                "role_en": "Cardiology & Hypertension Specialist",
                "role_am": "የልብ እና የደም ግፊት ስፔሻሊስት",
                "role_om": "Ispeeshaalistii Onnee fi Dhiibbaa Dhiigaa",
                "specialty": specialty_map["cardiology"],
                "is_placeholder": True,
                "display_order": 2,
            },
            {
                "slug": "doc-endo-1",
                "full_name_en": "[CONFIRM: Endocrinologist / Visa Medical Officer]",
                "full_name_am": "[CONFIRM: የስኳር ህክምና / የቪዛ ህክምና ሀኪም]",
                "full_name_om": "[CONFIRM: Hakiima Sukkaaraa / Qorannoo Viizaa]",
                "role_en": "Diabetes, Endocrinology & Wafid Examiner",
                "role_am": "የስኳር ህክምና እና የዋፊድ ቪዛ መርማሪ ሀኪም",
                "role_om": "Ogeessa Dhukkuba Sukkaaraa fi Qorannoo Wafid",
                "specialty": specialty_map["diabetes-endocrinology"],
                "is_placeholder": True,
                "display_order": 3,
            },
        ]
        for d in doctors_data:
            Doctor.objects.update_or_create(slug=d["slug"], defaults=d)

        # Clinic-wide appointment availability rules (Mon-Sun 09:00-16:30 EAT, [CONFIRM] hours)
        for weekday in range(7):
            AvailabilityRule.objects.get_or_create(
                doctor=None,
                weekday=weekday,
                start_time=time(9, 0),
                end_time=time(16, 30),
                defaults={"slot_minutes": 30, "max_concurrent": 4, "is_active": True},
            )

        countries = [
            ("SA", "Saudi Arabia", "ሳውዲ አረቢያ", "Sa’uudii Arabiyaa"),
            ("AE", "United Arab Emirates (UAE)", "የተባበሩት አረብ ኤምሬቶች (UAE)", "Emireetota Arabaa Gamtooman (UAE)"),
            ("BH", "Bahrain (LMRA & Wafid)", "ባህሬን (LMRA እና ዋፊድ)", "Bahireen (LMRA & Wafid)"),
            ("QA", "Qatar", "ኳታር", "Qaxar"),
            ("KW", "Kuwait", "ኩዌት", "Kuweet"),
            ("OM", "Oman", "ኦማን", "Omaan"),
        ]
        for code, en, am, om in countries:
            DestinationRequirement.objects.update_or_create(
                country_code=code,
                defaults={
                    "country_name_en": en,
                    "country_name_am": am,
                    "country_name_om": om,
                    "passport_validity_note_en": "[CONFIRM: clinic to approve minimum passport validity]",
                    "passport_validity_note_am": "[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፓስፖርት ቆይታ ጊዜ]",
                    "passport_validity_note_om": "[CONFIRM: yeroo tursaa paaspoortii kilinikni mirkaneessu]",
                    "photo_spec_en": "[CONFIRM: clinic to approve photo background & quantity]",
                    "photo_spec_am": "[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፎቶ ብዛት እና መደብ ቀለም]",
                    "photo_spec_om": "[CONFIRM: baay’inaa fi halluu duubaa suuraa kilinikni mirkaneessu]",
                    "extra_documents_en": ["[CONFIRM: clinic to approve country-specific extra documents]"],
                    "extra_documents_am": ["[CONFIRM: ክሊኒኩ የሚያረጋግጠው ተጨማሪ ሰነድ]"],
                    "extra_documents_om": ["[CONFIRM: sanadoota dabalataa biyyaa kilinikni mirkaneessu]"],
                    "notes_en": "[CONFIRM: clinic to approve visa medical notes]",
                    "notes_am": "[CONFIRM: ክሊኒኩ የሚያረጋግጠው ማሳሰቢያ]",
                    "notes_om": "[CONFIRM: hubachiisa kilinikni mirkaneessu]",
                    "is_active": True,
                },
            )

        self.stdout.write(self.style.SUCCESS("Seeded Cosmopolitan Clinic data successfully."))
