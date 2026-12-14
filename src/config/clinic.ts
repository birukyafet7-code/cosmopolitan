export type LangCode = 'en' | 'am' | 'om';

export interface LocalizedText {
  en: string;
  am: string;
  om: string;
}

export interface CoreServiceItem {
  id: string;
  code: string;
  bookingType: 'lab' | 'consultation' | 'visa';
  title: LocalizedText;
  summary: LocalizedText;
  highlights: LocalizedText[];
  image?: string;
  imageAlt?: LocalizedText;
  confirmNote?: string;
}

export interface SpecialistClinicItem {
  id: string;
  slug: string;
  nameEn: string;
  nameAm: string;
  nameOm: string;
  focusEn: string;
  focusAm: string;
  focusOm: string;
}

export interface DoctorProfile {
  id: string;
  name: LocalizedText;
  role: LocalizedText;
  specialtyId: string;
  languages: LocalizedText;
  availabilityNote: LocalizedText;
  isPlaceholder: boolean;
}

export interface DestinationRequirementSeed {
  code: string;
  country: LocalizedText;
  passportValidityNote: LocalizedText;
  photoSpec: LocalizedText;
  extraDocuments: LocalizedText[];
  notes: LocalizedText;
  lastVerified: string;
  isActive: boolean;
}

export interface FaqEntry {
  id: string;
  question: LocalizedText;
  answer: LocalizedText;
}

export interface ConfirmItem {
  id: string;
  field: string;
  currentValue: string;
  location: string;
}

export const CLINIC_INFO = {
  officialNameEn: 'Cosmopolitan Internal Medicine Speciality Clinic',
  officialNameAm: 'ኮዝሞፖሊታን የውስጥ ደዌ ስፔሻሊቲ ክሊኒክ',
  officialNameOm: 'Kilinika Ispeeshaalistii Yaala Keessoo Kozmopolitaan [CONFIRM]',
  officialNameAmConfirmNote: '[CONFIRM: official Amharic name; the previous Amharic name was ኮዝሞፖሊታን የህክምና ማዕከል]',
  alternateNameSeoOnly: 'Cosmopolitan Medical Center',
  taglineAm: 'ለእርሶ እና ለቤተሰቦ ጤና!',
  taglineEn: 'Health for you and your family',
  taglineOm: 'Fayyaa keessanii fi maatii keessaniif!',
  hoursSummary: {
    en: 'Open 24/7. Appointments recommended.',
    am: 'በቀን 24 ሰዓት በሳምንት 7 ቀን ክፍት ነን። ቀጠሮ አስቀድመው እንዲይዙ ይመከራል።',
    om: 'Guyyaa fi halkan sa’aatii 24/7 banaadha. Beellama duraan qabachuun ni gorfama.',
  },
  appointmentSlotHoursNote: '[CONFIRM: appointment slot hours]',
  address: {
    en: 'Bulgaria area, next to St. Michael Church, Kirkos Sub-city, Woreda 06, Addis Ababa, Ethiopia',
    am: 'ቡልጋሪያ አካባቢ፣ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን፣ ቂርቆስ ክፍለ ከተማ ወረዳ 06፣ አዲስ አበባ፣ ኢትዮጵያ',
    om: 'Naannoo Bulgaariyaa, cinaa Bataskaana Qiddus Mikaa’el, Kutaa Magaalaa Qirqoos, Aanaa 06, Finfinnee, Itoophiyaa',
    plusCode: 'XPWV+HPF',
    confirmWording: '[CONFIRM: final address wording — clinic flyer says "behind African Union, next to St. Michael Church"]',
    directionsEn:
      'Located in the Bulgaria area next to St. Michael Church (near the African Union corridor), Kirkos Sub-city, Woreda 06. Wheelchair-accessible entrance and ground-level patient access.',
    directionsAm:
      'በቡልጋሪያ አካባቢ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን (ከአፍሪካ ህብረት ጀርባ መስመር)፣ ቂርቆስ ክፍለ ከተማ ወረዳ 06 እንገኛለን። ለዊልቸር ምቹ መግቢያና መጸዳጃ አለን።',
    directionsOm:
      'Naannoo Bulgaariyaa cinaa Bataskaana Qiddus Mikaa’el (sarara duuba Gamtaa Afrikaa), Kutaa Magaalaa Qirqoos, Aanaa 06tti argamna. Seensa fi mana fincaanii wiilcheeriif mijatu qabna.',
    geo: {
      lat: 8.9964,
      lng: 38.7443,
    },
  },
  phones: {
    primaryDisplay: '+251 91 127 7655',
    primaryHref: 'tel:+251911277655',
    secondaryDisplay: '+251 97 788 7755',
    secondaryHref: 'tel:+251977887755',
  },
  telegram: {
    handle: '@cosmopolitanmedical',
    url: 'https://t.me/cosmopolitanmedical',
  },
  // Hidden in UI and schema until an official URL is configured
  facebookUrl: null as string | null,
  email: 'cosmopolitan.addis.01@gmail.com',
  accreditations: [
    {
      en: 'Wafid (GCC) Approved Medical Center',
      am: 'በዋፊድ (GCC) እውቅና የተሰጠው የህክምና ማዕከል',
      om: 'Giddugala Yaalaa Wafid (GCC)tiin Ragga’e',
    },
    {
      en: 'Kingdom of Bahrain LMRA Authorized Health Centre',
      am: 'የባህሬን LMRA እውቅና ያለው የጤና ማዕከል',
      om: 'Giddugala Fayyaa LMRA Bahireeniin Eeyyamame',
    },
  ],
  accessibility: {
    en: 'Wheelchair-accessible entrance and restroom',
    am: 'ለዊልቸር ምቹ መግቢያ እና መጸዳጃ ቤት',
    om: 'Seensa fi mana fincaanii wiilcheeriif mijatu',
  },
  pricingPolicy: {
    en: 'Contact us for pricing',
    am: 'ዋጋ ለማወቅ ያነጋግሩን',
    om: 'Gatii baruuf nu qunnamaa',
  },
  emergencyNotice: {
    en: 'For emergencies, come in or call immediately. Online booking is for non-urgent visits.',
    am: 'ለድንገተኛ የጤና እክል በአካል ይምጡ ወይም ወዲያውኑ ይደውሉ። የኦንላይን ቀጠሮ ለድንገተኛ ያልሆኑ ጉብኝቶች ብቻ ነው።',
    om: 'Dhimmoota ariifachiisaaf qaamaan koottaa ykn battalumatti bilbilaa. Beellamni toora interneetii daawwannaa ariifachiisaa hin taaneef qofa.',
  },
  imagingConfirmNote: '[CONFIRM: ultrasound, ECG, X-ray]',
  wafidSlipConfirmNote: '[CONFIRM wording: Wafid slips are time-limited: complete your medical within the validity shown on your slip]',
  smsProviderConfirmNote: '[CONFIRM: local Ethiopian SMS gateway provider for Phase 3 reminders]',
} as const;

export const CORE_SERVICES: CoreServiceItem[] = [
  {
    id: 'diagnostic-lab',
    code: '01',
    bookingType: 'lab',
    title: {
      en: 'Diagnostic Laboratory',
      am: 'የምርመራ ላቦራቶሪ',
      om: 'Laaboraatoorii Qorannoo',
    },
    summary: {
      en: 'Automated hematology, clinical chemistry, serology, microbiology, and metabolic panels with rapid turnaround for outpatient and specialist care.',
      am: 'ፈጣን እና ትክክለኛ የደም፣ የኬሚስትሪ፣ የሆርሞን እና የማይክሮባዮሎጂ የላቦራቶሪ ምርመራዎች።',
      om: 'Qorannoo dhiigaa, keemistirii kilinikaa, heemaatooloojii fi dhibee daddarboo bu’aa saffisaa fi sirrii ta’een.',
    },
    highlights: [
      {
        en: 'Same-day routine results',
        am: 'ፈጣን የዕለት ውጤት',
        om: 'Bu’aa qorannoo guyyaa sanatti',
      },
      {
        en: 'Walk-in or scheduled sample collection',
        am: 'ያለ ቀጠሮ ወይም በቀጠሮ ምርመራ',
        om: 'Beellamaan ykn beellama malee',
      },
    ],
    image: '/src/assets/images/clinic_diagnostic_lab_1796225813169.jpg',
    imageAlt: {
      en: 'Automated hematology and clinical chemistry analyzers inside Cosmopolitan diagnostic laboratory',
      am: 'በኮዝሞፖሊታን የምርመራ ላቦራቶሪ ውስጥ ያሉ ዘመናዊ የደም እና የኬሚስትሪ መመርመሪያ መሳሪያዎች',
      om: 'Meeshaalee qorannoo ammayyaa laaboraatoorii Kozmopolitaan keessatti argaman',
    },
  },
  {
    id: 'internal-medicine',
    code: '02',
    bookingType: 'consultation',
    title: {
      en: 'Internal Medicine',
      am: 'የውስጥ ደዌ ህክምና',
      om: 'Yaala Keessoo (Internal Medicine)',
    },
    summary: {
      en: 'Comprehensive adult medicine covering chronic disease management, hypertension, diabetes follow-up, acute febrile illness, and preventive checkups.',
      am: 'ለአዋቂዎች የተሟላ የውስጥ ደዌ ምርመራ፣ የደም ግፊት፣ የስኳር ህመም ክትትል እና የጠቅላላ ጤና ምክር።',
      om: 'Marii ogeessa yaala keessoo, hordoffii dhiibbaa dhiigaa, dhukkuba sukkaaraa fi qorannoo fayyaa waliigalaa.',
    },
    highlights: [
      {
        en: '24/7 clinical physician coverage',
        am: '24/7 የሀኪም አገልግሎት',
        om: 'Tajaajila hakiimaa sa’aatii 24/7',
      },
      {
        en: 'Coordinated sub-specialty referrals',
        am: 'ከስፔሻሊስቶች ጋር የተቀናጀ ክትትል',
        om: 'Qindoomina ispeeshaalistoota waliin',
      },
    ],
    image: '/src/assets/images/clinic_consultation_suite_1796225813100.jpg',
    imageAlt: {
      en: 'Internal medicine specialist consulting with a patient in a calm sunlit clinical room',
      am: 'የውስጥ ደዌ ስፔሻሊስት ሀኪም ከታካሚ ጋር በተረጋጋ ክፍል ውስጥ ምክክር ሲያደርጉ',
      om: 'Ogeessa yaala keessoo dhukkubsataa waliin marii yaalaa taasisaa jiru',
    },
  },
  {
    id: 'visa-medical',
    code: '03',
    bookingType: 'visa',
    title: {
      en: 'Wafid & Visa Medical Exams',
      am: 'የዋፊድ እና የቪዛ ህክምና ምርመራ',
      om: 'Qorannoo Fayyaa Wafid & Viizaa',
    },
    summary: {
      en: 'Authorized pre-employment and residency medical screening for Saudi Arabia, UAE, Bahrain (LMRA), Qatar, Kuwait, and Oman.',
      am: 'ለሳውዲ አረቢያ፣ ዩኤኢ፣ ባህሬን (LMRA)፣ ኳታር፣ ኩዌት እና ኦማን ጉዞ የተፈቀደ የቪዛ ህክምና ምርመራ።',
      om: 'Qorannoo fayyaa imala hojii biyyoota Sa’uudii Arabiyaa, UAE, Bahireen (LMRA), Qaxar, Kuweet fi Omaanii eeyyamame.',
    },
    highlights: [
      {
        en: 'Wafid (GCC) Approved Medical Center',
        am: 'የዋፊድ (GCC) እውቅና ያለው',
        om: 'Wafid (GCC)tiin kan ragga’e',
      },
      {
        en: 'Bahrain LMRA Authorized Health Centre',
        am: 'የባህሬን LMRA እውቅና ያለው',
        om: 'LMRA Bahireeniin kan eeyyamame',
      },
    ],
    image: '/src/assets/images/clinic_visa_medical_center_1796225814548.jpg',
    imageAlt: {
      en: 'Dedicated visa medical registration and screening area at Cosmopolitan clinic',
      am: 'ለውጭ ሀገር የቪዛ ህክምና ምርመራ የተዘጋጀ የምዝገባ እና የአቀባበል ክፍል',
      om: 'Kutaa galmee fi qorannoo fayyaa viizaa kilinika Kozmopolitaan',
    },
  },
  {
    id: 'imaging-screening',
    code: '04',
    bookingType: 'lab',
    title: {
      en: 'Imaging & Screening',
      am: 'የምስል እና የጤና ፍተሻ ምርመራ',
      om: 'Suuraa Keessoo fi Sakatta’iinsa',
    },
    summary: {
      en: 'Diagnostic imaging and cardiac screening integrated into internal medicine and overseas fitness assessments.',
      am: 'ከውስጥ ደዌ እና ከቪዛ ምርመራ ጋር የተቀናጀ የምስል እና የልብ ፍተሻ አገልግሎት።',
      om: 'Suuraa fayyaa fi sakatta’iinsa onnee yaala keessoo fi qorannoo viizaa waliin qindaa’e.',
    },
    highlights: [
      {
        en: 'Diagnostic modalities [CONFIRM: ultrasound, ECG, X-ray]',
        am: 'ምርመራዎች [CONFIRM: ultrasound, ECG, X-ray]',
        om: 'Qorannoo [CONFIRM: ultrasound, ECG, X-ray]',
      },
      {
        en: 'Integrated electronic physician review',
        am: 'በሀኪም የተረጋገጠ ፈጣን ሪፖርት',
        om: 'Gabaasa ogeessaan mirkanaa’e',
      },
    ],
    confirmNote: '[CONFIRM: ultrasound, ECG, X-ray]',
  },
];

export const SPECIALIST_CLINICS: SpecialistClinicItem[] = [
  {
    id: 'cardiology',
    slug: 'cardiology',
    nameEn: 'Cardiology',
    nameAm: 'የልብ ህክምና',
    nameOm: 'Yaala Onnee (Cardiology)',
    focusEn: 'Hypertension, chest pain evaluation, heart rhythm & vascular risk care.',
    focusAm: 'የደም ግፊት፣ የልብ ምት መዛባት እና የልብ ጤና ምርመራ።',
    focusOm: 'Dhiibbaa dhiigaa, dhukkubbii laphee fi qorannoo fayyaa onnee.',
  },
  {
    id: 'diabetes-endocrinology',
    slug: 'diabetes-endocrinology',
    nameEn: 'Diabetes & Endocrinology',
    nameAm: 'የስኳር እና ኢንዶክሪኖሎጂ ህክምና',
    nameOm: 'Dhukkuba Sukkaaraa & Hormoonii',
    focusEn: 'Diabetes care, thyroid disorders, hormonal and metabolic balance.',
    focusAm: 'የስኳር ህመም፣ የታይሮይድ እና የሆርሞን መዛባት ክትትል።',
    focusOm: 'Hordoffii dhukkuba sukkaaraa, taayirooyidii fi madaallii hormoonii.',
  },
  {
    id: 'hematology',
    slug: 'hematology',
    nameEn: 'Hematology',
    nameAm: 'የደም ህክምና',
    nameOm: 'Yaala Dhiigaa (Hematology)',
    focusEn: 'Anemia, clotting disorders, blood count abnormalities and marrow evaluation.',
    focusAm: 'የደም ማነስ፣ የደም መርጋት ችግሮች እና የደም ሴል ምርመራ።',
    focusOm: 'Hir’ina dhiigaa, rakkoo dhiigni itituu fi qorannoo seelii dhiigaa.',
  },
  {
    id: 'infectious-diseases',
    slug: 'infectious-diseases',
    nameEn: 'Infectious Diseases',
    nameAm: 'የተላላፊ በሽታዎች ህክምና',
    nameOm: 'Dhukkuboota Daddarboo',
    focusEn: 'Complex fevers, viral hepatitis, TB screening, travel & tropical infections.',
    focusAm: 'የተላላፊ በሽታዎች፣ የጉበት ቫይረስ እና የጉዞ ጤና ምርመራ።',
    focusOm: 'Qorannoo dhukkuboota daddarboo, vaayirasii tiruu fi fayyaa imalaa.',
  },
  {
    id: 'nephrology',
    slug: 'nephrology',
    nameEn: 'Nephrology / Kidney',
    nameAm: 'የኩላሊት ህመም ህክምና',
    nameOm: 'Yaala Kalee (Nephrology)',
    focusEn: 'Chronic kidney disease, electrolyte balance, and renal hypertension.',
    focusAm: 'የኩላሊት ተግባር ምርመራ፣ የኩላሊት ህመም እና የግፊት ክትትል።',
    focusOm: 'Qorannoo hojii kalee, dhukkuba kalee yeroo dheeraa fi dhiibbaa dhiigaa.',
  },
  {
    id: 'oncology',
    slug: 'oncology',
    nameEn: 'Oncology',
    nameAm: 'የካንሰር ህክምና',
    nameOm: 'Yaala Kaansarii (Oncology)',
    focusEn: 'Early diagnostic workup, specialist consultation, and supportive care.',
    focusAm: 'የቅድመ ምርመራ ግምገማ፣ ስፔሻሊስት ምክክር እና ደጋፊ ክትትል።',
    focusOm: 'Sakatta’iinsa duraa, marii ispeeshaalistii fi kunuunsa deeggarsaa.',
  },
  {
    id: 'neurology',
    slug: 'neurology',
    nameEn: 'Neurology',
    nameAm: 'የነርቭ ህክምና',
    nameOm: 'Yaala Narvii (Neurology)',
    focusEn: 'Headaches, stroke follow-up, seizure evaluation, and peripheral nerve care.',
    focusAm: 'የራስ ምታት፣ የስትሮክ ክትትል እና የነርቭ ህመም ምርመራ።',
    focusOm: 'Dhukkubbii mataa, hordoffii istirookii fi qorannoo sirna narvii.',
  },
];

export const PLACEHOLDER_DOCTORS: DoctorProfile[] = [
  {
    id: 'doc-internal-1',
    name: {
      en: '[CONFIRM: Lead Internal Medicine Physician]',
      am: '[CONFIRM: ዋና የውስጥ ደዌ ስፔሻሊስት ሀኪም]',
      om: '[CONFIRM: Hakiima Ispeeshaalistii Yaala Keessoo]',
    },
    role: {
      en: 'Consultant Internist & Medical Director',
      am: 'የውስጥ ደዌ ስፔሻሊስት እና የህክምና ዳይሬክተር',
      om: 'Ispeeshaalistii Yaala Keessoo fi Daarektara Yaalaa',
    },
    specialtyId: 'internal-medicine',
    languages: {
      en: 'Amharic · Afaan Oromoo · English [CONFIRM]',
      am: 'አማርኛ · አፋን ኦሮሞ · እንግሊዝኛ [CONFIRM]',
      om: 'Afaan Oromoo · Amaariffa · Ingiliffa [CONFIRM]',
    },
    availabilityNote: {
      en: '[CONFIRM: clinic consultation schedule]',
      am: '[CONFIRM: የምክክር ሰዓት]',
      om: '[CONFIRM: sagantaa marii kilinikaa]',
    },
    isPlaceholder: true,
  },
  {
    id: 'doc-cardio-1',
    name: {
      en: '[CONFIRM: Consultant Cardiologist]',
      am: '[CONFIRM: የልብ ህክምና ስፔሻሊስት ሀኪም]',
      om: '[CONFIRM: Ispeeshaalistii Yaala Onnee]',
    },
    role: {
      en: 'Cardiology & Hypertension Specialist',
      am: 'የልብ እና የደም ግፊት ስፔሻሊስት',
      om: 'Ispeeshaalistii Onnee fi Dhiibbaa Dhiigaa',
    },
    specialtyId: 'cardiology',
    languages: {
      en: 'Amharic · English [CONFIRM]',
      am: 'አማርኛ · እንግሊዝኛ [CONFIRM]',
      om: 'Amaariffa · Ingiliffa [CONFIRM]',
    },
    availabilityNote: {
      en: '[CONFIRM: clinic consultation schedule]',
      am: '[CONFIRM: የምክክር ሰዓት]',
      om: '[CONFIRM: sagantaa marii kilinikaa]',
    },
    isPlaceholder: true,
  },
  {
    id: 'doc-endo-1',
    name: {
      en: '[CONFIRM: Endocrinologist / Visa Medical Officer]',
      am: '[CONFIRM: የስኳር ህክምና / የቪዛ ህክምና ሀኪም]',
      om: '[CONFIRM: Hakiima Sukkaaraa / Qorannoo Viizaa]',
    },
    role: {
      en: 'Diabetes, Endocrinology & Wafid Examiner',
      am: 'የስኳር ህክምና እና የዋፊድ ቪዛ መርማሪ ሀኪም',
      om: 'Ogeessa Dhukkuba Sukkaaraa fi Qorannoo Wafid',
    },
    specialtyId: 'diabetes-endocrinology',
    languages: {
      en: 'Amharic · Afaan Oromoo · English [CONFIRM]',
      am: 'አማርኛ · አፋን ኦሮሞ · እንግሊዝኛ [CONFIRM]',
      om: 'Afaan Oromoo · Amaariffa · Ingiliffa [CONFIRM]',
    },
    availabilityNote: {
      en: '[CONFIRM: clinic consultation schedule]',
      am: '[CONFIRM: የምክክር ሰዓት]',
      om: '[CONFIRM: sagantaa marii kilinikaa]',
    },
    isPlaceholder: true,
  },
];

export const CORE_VISA_CHECKLIST: {id: string; label: LocalizedText}[] = [
  {
    id: 'wafid-slip',
    label: {
      en: 'Printed Wafid appointment slip (valid and legible)',
      am: 'የታተመ የዋፊድ (Wafid) ቀጠሮ ወረቀት',
      om: 'Waraqaa beellama Wafid maxxanfame (kan yeroon isaa hin dabarre)',
    },
  },
  {
    id: 'original-passport',
    label: {
      en: 'Original valid passport',
      am: 'ዋናው (ኦሪጅናል) የፀና ፓስፖርት',
      om: 'Paaspoortii orijinaala yeroon isaa hin dabarre',
    },
  },
  {
    id: 'passport-copies',
    label: {
      en: 'Clear photocopies of passport bio-data page',
      am: 'የፓስፖርት ፎቶ ኮፒ',
      om: 'Footokoppii fuula odeeffannoo paaspoortii qulqulluu',
    },
  },
  {
    id: 'passport-photos',
    label: {
      en: 'Recent passport-size photographs (quantity & background per country below)',
      am: 'የቅርብ ጊዜ የፓስፖርት መጠን ፎቶግራፎች (ከታች በተመረጠው ሀገር መሰረት)',
      om: 'Suuraa paaspoortii dhiheenyaa (baay’inaa fi halluu duubaa akka biyya armaan gadiitti)',
    },
  },
];

export const DESTINATION_REQUIREMENTS_SEED: DestinationRequirementSeed[] = [
  {
    code: 'SA',
    country: {en: 'Saudi Arabia', am: 'ሳውዲ አረቢያ', om: 'Sa’uudii Arabiyaa'},
    passportValidityNote: {
      en: '[CONFIRM: clinic to approve minimum passport validity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፓስፖርት ቆይታ ጊዜ]',
      om: '[CONFIRM: yeroo tursaa paaspoortii kilinikni mirkaneessu]',
    },
    photoSpec: {
      en: '[CONFIRM: clinic to approve photo background & quantity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፎቶ ብዛት እና መደብ ቀለም]',
      om: '[CONFIRM: baay’inaa fi halluu duubaa suuraa kilinikni mirkaneessu]',
    },
    extraDocuments: [
      {
        en: '[CONFIRM: clinic to approve any Saudi visa-specific extra documents]',
        am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው ተጨማሪ የሳውዲ ሰነድ]',
        om: '[CONFIRM: sanadoota dabalataa Sa’uudii kilinikni mirkaneessu]',
      },
    ],
    notes: {
      en: '[CONFIRM: clinic to approve Saudi Arabia Wafid medical notes]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የሳውዲ አረቢያ ማሳሰቢያ]',
      om: '[CONFIRM: hubachiisa Wafid Sa’uudii Arabiyaa kilinikni mirkaneessu]',
    },
    lastVerified: '[CONFIRM]',
    isActive: true,
  },
  {
    code: 'AE',
    country: {
      en: 'United Arab Emirates (UAE)',
      am: 'የተባበሩት አረብ ኤምሬቶች (UAE)',
      om: 'Emireetota Arabaa Gamtooman (UAE)',
    },
    passportValidityNote: {
      en: '[CONFIRM: clinic to approve minimum passport validity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፓስፖርት ቆይታ ጊዜ]',
      om: '[CONFIRM: yeroo tursaa paaspoortii kilinikni mirkaneessu]',
    },
    photoSpec: {
      en: '[CONFIRM: clinic to approve photo background & quantity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፎቶ ብዛት እና መደብ ቀለም]',
      om: '[CONFIRM: baay’inaa fi halluu duubaa suuraa kilinikni mirkaneessu]',
    },
    extraDocuments: [
      {
        en: '[CONFIRM: clinic to approve any UAE extra documents]',
        am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው ተጨማሪ የUAE ሰነድ]',
        om: '[CONFIRM: sanadoota dabalataa UAE kilinikni mirkaneessu]',
      },
    ],
    notes: {
      en: '[CONFIRM: clinic to approve UAE Wafid medical notes]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የUAE ማሳሰቢያ]',
      om: '[CONFIRM: hubachiisa Wafid UAE kilinikni mirkaneessu]',
    },
    lastVerified: '[CONFIRM]',
    isActive: true,
  },
  {
    code: 'BH',
    country: {
      en: 'Bahrain (LMRA & Wafid)',
      am: 'ባህሬን (LMRA እና ዋፊድ)',
      om: 'Bahireen (LMRA & Wafid)',
    },
    passportValidityNote: {
      en: '[CONFIRM: clinic to approve minimum passport validity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፓስፖርት ቆይታ ጊዜ]',
      om: '[CONFIRM: yeroo tursaa paaspoortii kilinikni mirkaneessu]',
    },
    photoSpec: {
      en: '[CONFIRM: clinic to approve photo background & quantity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፎቶ ብዛት እና መደብ ቀለም]',
      om: '[CONFIRM: baay’inaa fi halluu duubaa suuraa kilinikni mirkaneessu]',
    },
    extraDocuments: [
      {
        en: '[CONFIRM: clinic to approve Bahrain LMRA authorization slip / extra documents]',
        am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የባህሬን LMRA ተጨማሪ ሰነድ]',
        om: '[CONFIRM: waraqaa eeyyamaa LMRA Bahireen / sanadoota dabalataa]',
      },
    ],
    notes: {
      en: 'Cosmopolitan is a Kingdom of Bahrain LMRA Authorized Health Centre. [CONFIRM: specific LMRA arrival notes]',
      am: 'ክሊኒካችን የባህሬን LMRA እውቅና ያለው የጤና ማዕከል ነው። [CONFIRM: ተጨማሪ የLMRA መመሪያ]',
      om: 'Kilinikni keenya Giddugala Fayyaa LMRA Bahireeniin Eeyyamamedha. [CONFIRM: qajeelfama LMRA dabalataa]',
    },
    lastVerified: '[CONFIRM]',
    isActive: true,
  },
  {
    code: 'QA',
    country: {en: 'Qatar', am: 'ኳታር', om: 'Qaxar'},
    passportValidityNote: {
      en: '[CONFIRM: clinic to approve minimum passport validity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፓስፖርት ቆይታ ጊዜ]',
      om: '[CONFIRM: yeroo tursaa paaspoortii kilinikni mirkaneessu]',
    },
    photoSpec: {
      en: '[CONFIRM: clinic to approve photo background & quantity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፎቶ ብዛት እና መደብ ቀለም]',
      om: '[CONFIRM: baay’inaa fi halluu duubaa suuraa kilinikni mirkaneessu]',
    },
    extraDocuments: [
      {
        en: '[CONFIRM: clinic to approve any Qatar extra documents]',
        am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው ተጨማሪ የኳታር ሰነድ]',
        om: '[CONFIRM: sanadoota dabalataa Qaxar kilinikni mirkaneessu]',
      },
    ],
    notes: {
      en: '[CONFIRM: clinic to approve Qatar Wafid medical notes]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የኳታር ማሳሰቢያ]',
      om: '[CONFIRM: hubachiisa Wafid Qaxar kilinikni mirkaneessu]',
    },
    lastVerified: '[CONFIRM]',
    isActive: true,
  },
  {
    code: 'KW',
    country: {en: 'Kuwait', am: 'ኩዌት', om: 'Kuweet'},
    passportValidityNote: {
      en: '[CONFIRM: clinic to approve minimum passport validity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፓስፖርት ቆይታ ጊዜ]',
      om: '[CONFIRM: yeroo tursaa paaspoortii kilinikni mirkaneessu]',
    },
    photoSpec: {
      en: '[CONFIRM: clinic to approve photo background & quantity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፎቶ ብዛት እና መደብ ቀለም]',
      om: '[CONFIRM: baay’inaa fi halluu duubaa suuraa kilinikni mirkaneessu]',
    },
    extraDocuments: [
      {
        en: '[CONFIRM: clinic to approve any Kuwait extra documents]',
        am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው ተጨማሪ የኩዌት ሰነድ]',
        om: '[CONFIRM: sanadoota dabalataa Kuweet kilinikni mirkaneessu]',
      },
    ],
    notes: {
      en: '[CONFIRM: clinic to approve Kuwait Wafid medical notes]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የኩዌት ማሳሰቢያ]',
      om: '[CONFIRM: hubachiisa Wafid Kuweet kilinikni mirkaneessu]',
    },
    lastVerified: '[CONFIRM]',
    isActive: true,
  },
  {
    code: 'OM',
    country: {en: 'Oman', am: 'ኦማን', om: 'Omaan'},
    passportValidityNote: {
      en: '[CONFIRM: clinic to approve minimum passport validity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፓስፖርት ቆይታ ጊዜ]',
      om: '[CONFIRM: yeroo tursaa paaspoortii kilinikni mirkaneessu]',
    },
    photoSpec: {
      en: '[CONFIRM: clinic to approve photo background & quantity]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የፎቶ ብዛት እና መደብ ቀለም]',
      om: '[CONFIRM: baay’inaa fi halluu duubaa suuraa kilinikni mirkaneessu]',
    },
    extraDocuments: [
      {
        en: '[CONFIRM: clinic to approve any Oman extra documents]',
        am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው ተጨማሪ የኦማን ሰነድ]',
        om: '[CONFIRM: sanadoota dabalataa Omaan kilinikni mirkaneessu]',
      },
    ],
    notes: {
      en: '[CONFIRM: clinic to approve Oman Wafid medical notes]',
      am: '[CONFIRM: ክሊኒኩ የሚያረጋግጠው የኦማን ማሳሰቢያ]',
      om: '[CONFIRM: hubachiisa Wafid Omaan kilinikni mirkaneessu]',
    },
    lastVerified: '[CONFIRM]',
    isActive: true,
  },
];

export const FAQ_ITEMS: FaqEntry[] = [
  {
    id: 'location',
    question: {
      en: 'Where is Cosmopolitan Internal Medicine Speciality Clinic located?',
      am: 'ኮዝሞፖሊታን የውስጥ ደዌ ስፔሻሊቲ ክሊኒክ የት ይገኛል?',
      om: 'Kilinikni Ispeeshaalistii Yaala Keessoo Kozmopolitaan eessatti argama?',
    },
    answer: {
      en: 'We are located in the Bulgaria area, next to St. Michael Church, Kirkos Sub-city, Woreda 06, Addis Ababa (Plus Code: XPWV+HPF). Wheelchair-accessible entrance and restroom are available.',
      am: 'አዲስ አበባ፣ ቂርቆስ ክፍለ ከተማ ወረዳ 06፣ ቡልጋሪያ አካባቢ ከቅዱስ ሚካኤል ቤተክርስቲያን ጎን (Plus Code: XPWV+HPF) እንገኛለን። ለዊልቸር ምቹ መግቢያ እና መጸዳጃ አለን።',
      om: 'Finfinnee, Kutaa Magaalaa Qirqoos, Aanaa 06, naannoo Bulgaariyaa cinaa Bataskaana Qiddus Mikaa’el (Plus Code: XPWV+HPF)tti argamna. Seensa fi mana fincaanii wiilcheeriif mijatu qabna.',
    },
  },
  {
    id: 'accreditation',
    question: {
      en: 'Is the clinic approved for Wafid (GCC) and Kingdom of Bahrain LMRA medical exams?',
      am: 'ክሊኒኩ ለዋፊድ (GCC) እና ለባህሬን LMRA የቪዛ ህክምና ምርመራ እውቅና አለው?',
      om: 'Kilinikni qorannoo fayyaa viizaa Wafid (GCC) fi LMRA Bahireeniif eeyyama qabaa?',
    },
    answer: {
      en: 'Yes. Cosmopolitan Internal Medicine Speciality Clinic is both a Wafid (GCC) Approved Medical Center and a Kingdom of Bahrain LMRA Authorized Health Centre.',
      am: 'አዎ። ክሊኒካችን የዋፊድ (GCC) እውቅና ያለው የህክምና ማዕከል እንዲሁም የባህሬን መንግስት LMRA እውቅና ያለው የጤና ማዕከል ነው።',
      om: 'Eeyyee. Kilinikni keenya Giddugala Yaalaa Wafid (GCC)tiin ragga’ee fi Giddugala Fayyaa Mootummaa Bahireen LMRAtiin eeyyamamedha.',
    },
  },
  {
    id: 'visa-documents',
    question: {
      en: 'What documents do I need to bring for a Gulf employment visa medical?',
      am: 'ለባህረ ሰላጤ ሀገራት የስራ ቪዛ ህክምና ምርመራ ምን ሰነዶች ይዤ መምጣት አለብኝ?',
      om: 'Qorannoo fayyaa viizaa hojii biyyoota Galoo Galaanaatiif sanadoota akkamii qabadhee dhufuu qaba?',
    },
    answer: {
      en: 'Always bring your original valid passport, your printed Wafid slip, passport photocopies, and passport-size photographs. Confirm photo quantity and any country-specific requirements before visiting by calling +251 91 127 7655 or messaging @cosmopolitanmedical.',
      am: 'ሁልጊዜ ዋናውን የፀና ፓስፖርትዎን፣ የታተመ የዋፊድ ቀጠሮ ወረቀት፣ የፓስፖርት ኮፒ እና የፓስፖርት መጠን ፎቶዎችን ይዘው ይምጡ። የፎቶ ብዛት እና ዝርዝር መስፈርቶችን ለማረጋገጥ በ+251 91 127 7655 ይደውሉ ወይም @cosmopolitanmedical ያነጋግሩ።',
      om: 'Yeroo hunda paaspoortii keessan orijinaala yeroon isaa hin dabarre, waraqaa beellama Wafid maxxanfame, footokoppii paaspoortii fi suuraa paaspoortii qabadhaa koottaa. Baay’ina suuraa fi ulaagaa dabalataa mirkaneessuuf +251 91 127 7655 irratti bilbilaa ykn @cosmopolitanmedical qunnamaa.',
    },
  },
  {
    id: 'appointment-needed',
    question: {
      en: 'Do I need an appointment for diagnostic lab tests or internal medicine consultations?',
      am: 'ለላቦራቶሪ ምርመራ ወይም ለውስጥ ደዌ ህክምና ቀጠሮ ያስፈልጋል?',
      om: 'Qorannoo laaboraatoorii ykn marii yaala keessootiif beellama qabachuun dirqamaa?',
    },
    answer: {
      en: 'We are open 24/7 and welcome walk-in patients, especially for urgent needs. However, booking an appointment online or via Telegram is recommended for specialist consultations and visa medicals to minimize waiting time.',
      am: 'በቀን 24 ሰዓት ክፍት ነን፤ ያለ ቀጠሮ መምጣትም ይቻላል። ነገር ግን የጥበቃ ጊዜን ለመቀነስ ለስፔሻሊስት ምክክር እና ለቪዛ ምርመራ በድረ-ገጻችን ወይም በቴሌግራም አስቀድመው ቀጠሮ እንዲይዙ እንመክራለን።',
      om: 'Sa’aatii 24/7 banaadha; beellama malees dhufuun ni danda’ama. Haa ta’u malee, yeroo eegumsaa hir’isuuf marii ispeeshaalistii fi qorannoo viizaatiif toora interneetii ykn Telegramiin duraan beellama qabachuun ni gorfama.',
    },
  },
  {
    id: 'open-24-7',
    question: {
      en: 'Are you open 24/7, including nights, weekends, and holidays?',
      am: 'በሳምንት 7 ቀን እና በቀን 24 ሰዓት (ሌሊት፣ ቅዳሜና እሁድ እንዲሁም በዓላት) ክፍት ናችሁ?',
      om: 'Halkan, Sanbataa fi Dilbata akkasumas ayyaanota dabalatee sa’aatii 24/7 banaadha?',
    },
    answer: {
      en: 'Yes, the clinic is open 24/7. Scheduled specialist and visa-medical appointment slots operate within confirmed clinic hours [CONFIRM: appointment slot hours]. For emergencies, come in or call +251 91 127 7655 immediately.',
      am: 'አዎ፣ ክሊኒኩ 24/7 ክፍት ነው። ለድንገተኛ ህክምና በማንኛውም ሰዓት መምጣት ወይም ወደ +251 91 127 7655 መደወል ይችላሉ። የቀጠሮ ሰዓቶችን ለማረጋገጥ ያነጋግሩን [CONFIRM: appointment slot hours]።',
      om: 'Eeyyee, kilinikni sa’aatii 24/7 banaadha. Beellamni ispeeshaalistii fi qorannoo viizaa sa’aatii kilinikaa mirkanaa’e keessatti gaggeeffama [CONFIRM: appointment slot hours]. Dhimma ariifachiisaaf koottaa ykn +251 91 127 7655 irratti bilbilaa.',
    },
  },
  {
    id: 'get-results',
    question: {
      en: 'How do I receive my laboratory or visa medical results?',
      am: 'የላቦራቶሪ ወይም የቪዛ ምርመራ ውጤቴን እንዴት ነው የማገኘው?',
      om: 'Bu’aa qorannoo laaboraatoorii ykn viizaa koo akkamittan argadha?',
    },
    answer: {
      en: 'Results are reviewed by our clinical team and collected in person at the clinic (or transmitted directly through the official Wafid/LMRA portal for visa medicals). We never send confidential medical diagnoses over unverified messaging.',
      am: 'የምርመራ ውጤቶች በሀኪሞቻችን ተረጋግጠው በአካል በክሊኒኩ ይሰጣሉ፤ የቪዛ ምርመራ ውጤቶች ደግሞ በዋፊድ/LMRA ስርዓት በቀጥታ ይላካሉ። የታካሚ ሚስጥርን ለመጠበቅ ውጤት በሜሴጅ አይላክም።',
      om: 'Bu’aan qorannoo garee hakiimota keenyaatiin ilaalamee qaamaan kilinikatti kennama (qorannoon viizaa kallattiin sirna Wafid/LMRAtiin ergama). Iccitii dhukkubsataa eeguuf bu’aan qorannoo ergaa hin mirkanoofneen hin ergamu.',
    },
  },
  {
    id: 'privacy',
    question: {
      en: 'Is my personal and medical information kept private?',
      am: 'የግል እና የህክምና መረጃዬ ሚስጥራዊነቱ የተጠበቀ ነው?',
      om: 'Odeeffannoon dhuunfaa fi fayyaa koo iccitiidhaan ni eegamaa?',
    },
    answer: {
      en: 'Yes. We collect only the minimum details needed to schedule your visit, protect sensitive identifiers such as passport numbers with encryption at rest, and never share patient records without explicit legal or clinical authorization.',
      am: 'አዎ። ለቀጠሮ የሚያስፈልጉ መሰረታዊ መረጃዎችን ብቻ እንሰበስባለን፤ እንደ ፓስፖርት ቁጥር ያሉ መረጃዎች በጥብቅ ይጠበቃሉ። ያለ ታካሚው ፈቃድ ለሶስተኛ ወገን አይሰጥም።',
      om: 'Eeyyee. Odeeffannoo beellama qabachuuf barbaachisu qofa sassaabna; lakkoofsi paaspoortii fi ragaan iccitii ciminaan ni eegama, eeyyama seeraa ykn yaalaa malee qaama sadaffaatti hin qoodamu.',
    },
  },
  {
    id: 'telegram-booking',
    question: {
      en: 'Can I book, check requirements, or manage my appointment through Telegram?',
      am: 'በቴሌግራም ቀጠሮ መያዝ፣ የቪዛ መስፈርቶችን ማየት ወይም ቀጠሮዬን ማስተካከል እችላለሁ?',
      om: 'Telegramiin beellama qabachuu, ulaagaa viizaa ilaaluu ykn beellama koo fooyyessuu nan danda’aa?',
    },
    answer: {
      en: 'Yes. Message @cosmopolitanmedical on Telegram to launch our bilingual booking bot and Mini App, check Wafid readiness checklists, receive visit reminders, or speak with reception.',
      am: 'አዎ። በቴሌግራም @cosmopolitanmedical ላይ በመግባት በአማርኛ ወይም በእንግሊዝኛ ቀጠሮ መያዝ፣ የቪዛ ምርመራ ዝግጁነት ማረጋገጥ እና የቀጠሮ ማስታወሻ ማግኘት ይችላሉ።',
      om: 'Eeyyee. Telegram irratti @cosmopolitanmedicaltti erguun beellama qabachuu, tarree qophii Wafid ilaaluu, yaadachiisa argachuu fi keessummeessituu waliin dubbachuu dandeessu.',
    },
  },
];

// Centralized registry so every [CONFIRM] item is traceable to one place
export const CONFIRM_REGISTRY: ConfirmItem[] = [
  {
    id: 'confirm-amharic-name',
    field: 'Official Amharic Clinic Name',
    currentValue: CLINIC_INFO.officialNameAmConfirmNote,
    location: 'src/config/clinic.ts -> CLINIC_INFO.officialNameAm',
  },
  {
    id: 'confirm-oromo-medical-copy',
    field: 'Afaan Oromoo Clinic Name & Medical Copy Review',
    currentValue: '[CONFIRM: native Afaan Oromoo review of official clinic name and medical terms]',
    location: 'src/config/clinic.ts & src/i18n/om.ts',
  },
  {
    id: 'confirm-slot-hours',
    field: 'Appointment Slot Hours',
    currentValue: CLINIC_INFO.appointmentSlotHoursNote,
    location: 'src/config/clinic.ts -> CLINIC_INFO.appointmentSlotHoursNote',
  },
  {
    id: 'confirm-address-wording',
    field: 'Final Address Wording (behind African Union vs Bulgaria area)',
    currentValue: CLINIC_INFO.address.confirmWording,
    location: 'src/config/clinic.ts -> CLINIC_INFO.address.confirmWording',
  },
  {
    id: 'confirm-imaging',
    field: 'Imaging & Screening Modalities',
    currentValue: CLINIC_INFO.imagingConfirmNote,
    location: 'src/config/clinic.ts -> CORE_SERVICES[3]',
  },
  {
    id: 'confirm-wafid-validity-wording',
    field: 'Wafid Slip Time-Limited Validity Notice Wording',
    currentValue: CLINIC_INFO.wafidSlipConfirmNote,
    location: 'src/config/clinic.ts -> CLINIC_INFO.wafidSlipConfirmNote',
  },
  {
    id: 'confirm-doctors',
    field: 'Real Doctor Profiles (names, photos, languages, schedules)',
    currentValue: '[CONFIRM: placeholder doctor names and schedules]',
    location: 'src/config/clinic.ts -> PLACEHOLDER_DOCTORS',
  },
  {
    id: 'confirm-destination-reqs',
    field: 'Wafid / LMRA Country Requirements (SA, AE, BH, QA, KW, OM)',
    currentValue: '[CONFIRM: clinic to approve all 6 country requirement fields]',
    location: 'src/config/clinic.ts -> DESTINATION_REQUIREMENTS_SEED',
  },
  {
    id: 'confirm-facebook-url',
    field: 'Official Facebook Page URL',
    currentValue: 'null (hidden until URL is provided)',
    location: 'src/config/clinic.ts -> CLINIC_INFO.facebookUrl',
  },
  {
    id: 'confirm-sms-provider',
    field: 'Ethiopian SMS Gateway Provider (for Phase 3 reminders)',
    currentValue: CLINIC_INFO.smsProviderConfirmNote,
    location: 'src/config/clinic.ts -> CLINIC_INFO.smsProviderConfirmNote',
  },
];
