-- Cosmopolitan Internal Medicine Speciality Clinic — Supabase PostgreSQL Schema
-- Run this script once in Supabase Dashboard -> SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Core Clinic Catalog
CREATE TABLE IF NOT EXISTS public.clinic_services (
  slug text PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('consultation', 'lab', 'visa', 'imaging')),
  title_en text NOT NULL,
  title_am text NOT NULL,
  title_om text NOT NULL,
  summary_en text NOT NULL,
  summary_am text NOT NULL,
  summary_om text NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 30,
  confirm_note text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.clinic_specialties (
  slug text PRIMARY KEY,
  name_en text NOT NULL,
  name_am text NOT NULL,
  name_om text NOT NULL,
  focus_en text NOT NULL,
  focus_am text NOT NULL,
  focus_om text NOT NULL,
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.clinic_doctors (
  slug text PRIMARY KEY,
  full_name_en text NOT NULL,
  full_name_am text NOT NULL,
  full_name_om text NOT NULL,
  role_en text NOT NULL,
  role_am text NOT NULL,
  role_om text NOT NULL,
  specialty_slug text REFERENCES public.clinic_specialties(slug) ON DELETE SET NULL,
  languages_en text NOT NULL DEFAULT 'Amharic · English',
  is_placeholder boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.clinic_availability_rules (
  id bigserial PRIMARY KEY,
  doctor_slug text REFERENCES public.clinic_doctors(slug) ON DELETE CASCADE,
  weekday integer NOT NULL CHECK (weekday >= 0 AND weekday <= 6), -- 0 = Monday ... 6 = Sunday
  start_time time NOT NULL,
  end_time time NOT NULL,
  slot_minutes integer NOT NULL DEFAULT 30,
  max_concurrent integer NOT NULL DEFAULT 4,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (doctor_slug, weekday, start_time, end_time)
);

CREATE TABLE IF NOT EXISTS public.clinic_closed_dates (
  date date PRIMARY KEY,
  reason text NOT NULL DEFAULT 'Clinic Holiday / Closed',
  is_closed boolean NOT NULL DEFAULT true
);

-- 2. Staff Accounts (linked to Supabase Auth users)
CREATE TABLE IF NOT EXISTS public.clinic_staff_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT 'Reception Staff',
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'reception', 'doctor')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Appointments
CREATE TABLE IF NOT EXISTS public.clinic_appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL UNIQUE,
  booking_type text NOT NULL DEFAULT 'consultation' CHECK (booking_type IN ('consultation', 'lab', 'visa')),
  service_slug text REFERENCES public.clinic_services(slug) ON DELETE SET NULL,
  specialty_slug text REFERENCES public.clinic_specialties(slug) ON DELETE SET NULL,
  doctor_slug text REFERENCES public.clinic_doctors(slug) ON DELETE SET NULL,
  appointment_date date NOT NULL,
  start_time text NOT NULL,
  end_time text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled', 'no_show')),
  patient_name text NOT NULL,
  patient_phone text NOT NULL,
  patient_email text NOT NULL DEFAULT '',
  telegram_username text NOT NULL DEFAULT '',
  telegram_chat_id text NOT NULL DEFAULT '',
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'am', 'om')),
  notes text NOT NULL DEFAULT '',
  consent_given boolean NOT NULL DEFAULT false,
  manage_token_hash text NOT NULL DEFAULT '',
  manage_token_expires_at timestamptz,
  reminder_24h_sent boolean NOT NULL DEFAULT false,
  reminder_2h_sent boolean NOT NULL DEFAULT false,
  source text NOT NULL DEFAULT 'website' CHECK (source IN ('website', 'mini_app', 'telegram_bot', 'staff')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clinic_appointments_date_status
  ON public.clinic_appointments (appointment_date, status);

CREATE INDEX IF NOT EXISTS idx_clinic_appointments_manage_hash
  ON public.clinic_appointments (manage_token_hash)
  WHERE manage_token_hash <> '';

CREATE INDEX IF NOT EXISTS idx_clinic_appointments_telegram
  ON public.clinic_appointments (telegram_chat_id, appointment_date)
  WHERE telegram_chat_id <> '';

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION public.touch_clinic_appointment_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clinic_appointments_updated_at ON public.clinic_appointments;
CREATE TRIGGER trg_clinic_appointments_updated_at
  BEFORE UPDATE ON public.clinic_appointments
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_clinic_appointment_updated_at();

-- Atomic booking helper (prevents race-condition double booking via advisory transaction lock)
CREATE OR REPLACE FUNCTION public.create_clinic_appointment(
  p_reference_code text,
  p_booking_type text,
  p_service_slug text,
  p_specialty_slug text,
  p_doctor_slug text,
  p_appointment_date date,
  p_start_time text,
  p_end_time text,
  p_patient_name text,
  p_patient_phone text,
  p_patient_email text,
  p_telegram_username text,
  p_telegram_chat_id text,
  p_preferred_language text,
  p_notes text,
  p_consent_given boolean,
  p_manage_token_hash text,
  p_manage_token_expires_at timestamptz,
  p_source text,
  p_max_concurrent integer DEFAULT 4
)
RETURNS public.clinic_appointments
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_active_count integer;
  v_row public.clinic_appointments;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_appointment_date::text || '|' || p_start_time || '|' || COALESCE(p_doctor_slug, 'any')));

  SELECT count(*) INTO v_active_count
  FROM public.clinic_appointments
  WHERE appointment_date = p_appointment_date
    AND start_time = p_start_time
    AND status IN ('pending', 'confirmed', 'completed')
    AND (p_doctor_slug IS NULL OR doctor_slug = p_doctor_slug);

  IF v_active_count >= p_max_concurrent THEN
    RAISE EXCEPTION 'SLOT_UNAVAILABLE';
  END IF;

  INSERT INTO public.clinic_appointments (
    reference_code,
    booking_type,
    service_slug,
    specialty_slug,
    doctor_slug,
    appointment_date,
    start_time,
    end_time,
    status,
    patient_name,
    patient_phone,
    patient_email,
    telegram_username,
    telegram_chat_id,
    preferred_language,
    notes,
    consent_given,
    manage_token_hash,
    manage_token_expires_at,
    source
  ) VALUES (
    p_reference_code,
    p_booking_type,
    p_service_slug,
    p_specialty_slug,
    p_doctor_slug,
    p_appointment_date,
    p_start_time,
    p_end_time,
    'pending',
    p_patient_name,
    p_patient_phone,
    COALESCE(p_patient_email, ''),
    COALESCE(p_telegram_username, ''),
    COALESCE(p_telegram_chat_id, ''),
    p_preferred_language,
    COALESCE(p_notes, ''),
    p_consent_given,
    COALESCE(p_manage_token_hash, ''),
    p_manage_token_expires_at,
    p_source
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- 4. Row-Level Security (RLS)
ALTER TABLE public.clinic_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_specialties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_availability_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_closed_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_staff_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_appointments ENABLE ROW LEVEL SECURITY;

-- Public catalog read-only
DROP POLICY IF EXISTS "Public read active services" ON public.clinic_services;
CREATE POLICY "Public read active services" ON public.clinic_services
  FOR SELECT USING (is_active = true);

DROP POLICY IF EXISTS "Public read active specialties" ON public.clinic_specialties;
CREATE POLICY "Public read active specialties" ON public.clinic_specialties
  FOR SELECT USING (is_active = true);

DROP POLICY IF EXISTS "Public read active doctors" ON public.clinic_doctors;
CREATE POLICY "Public read active doctors" ON public.clinic_doctors
  FOR SELECT USING (is_active = true);

DROP POLICY IF EXISTS "Public read active rules" ON public.clinic_availability_rules;
CREATE POLICY "Public read active rules" ON public.clinic_availability_rules
  FOR SELECT USING (is_active = true);

DROP POLICY IF EXISTS "Public read closed dates" ON public.clinic_closed_dates;
CREATE POLICY "Public read closed dates" ON public.clinic_closed_dates
  FOR SELECT USING (true);

-- Staff management policies (authenticated Supabase Auth users listed in clinic_staff_users)
DROP POLICY IF EXISTS "Staff self read" ON public.clinic_staff_users;
CREATE POLICY "Staff self read" ON public.clinic_staff_users
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Staff full access services" ON public.clinic_services;
CREATE POLICY "Staff full access services" ON public.clinic_services
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()));

DROP POLICY IF EXISTS "Staff full access specialties" ON public.clinic_specialties;
CREATE POLICY "Staff full access specialties" ON public.clinic_specialties
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()));

DROP POLICY IF EXISTS "Staff full access doctors" ON public.clinic_doctors;
CREATE POLICY "Staff full access doctors" ON public.clinic_doctors
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()));

DROP POLICY IF EXISTS "Staff full access rules" ON public.clinic_availability_rules;
CREATE POLICY "Staff full access rules" ON public.clinic_availability_rules
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()));

DROP POLICY IF EXISTS "Staff full access closed dates" ON public.clinic_closed_dates;
CREATE POLICY "Staff full access closed dates" ON public.clinic_closed_dates
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()));

-- Appointments: strict RLS — anon cannot read/write directly; only staff + Vercel server (service_role)
DROP POLICY IF EXISTS "Staff manage appointments" ON public.clinic_appointments;
CREATE POLICY "Staff manage appointments" ON public.clinic_appointments
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.clinic_staff_users s WHERE s.user_id = auth.uid()));

-- 5. Seed Initial Clinic Data (Idempotent)
INSERT INTO public.clinic_services (slug, category, title_en, title_am, title_om, summary_en, summary_am, summary_om, duration_minutes, confirm_note, display_order)
VALUES
  ('diagnostic-lab', 'lab', 'Diagnostic Laboratory', 'የምርመራ ላቦራቶሪ', 'Laaboraatoorii Qorannoo', 'Automated hematology, clinical chemistry, serology, microbiology, and metabolic panels with rapid turnaround.', 'ፈጣን እና ትክክለኛ የደም፣ የኬሚስትሪ፣ የሆርሞን እና የማይክሮባዮሎጂ የላቦራቶሪ ምርመራዎች።', 'Qorannoo dhiigaa, keemistirii kilinikaa, heemaatooloojii fi dhibee daddarboo bu’aa saffisaa fi sirrii ta’een.', 30, '', 1),
  ('internal-medicine', 'consultation', 'Internal Medicine', 'የውስጥ ደዌ ህክምና', 'Yaala Keessoo (Internal Medicine)', 'Comprehensive adult medicine covering chronic disease management, hypertension, diabetes follow-up, and preventive checkups.', 'ለአዋቂዎች የተሟላ የውስጥ ደዌ ምርመራ፣ የደም ግፊት፣ የስኳር ህመም ክትትል እና የጠቅላላ ጤና ምክር።', 'Marii ogeessa yaala keessoo, hordoffii dhiibbaa dhiigaa, dhukkuba sukkaaraa fi qorannoo fayyaa waliigalaa.', 30, '', 2),
  ('visa-medical', 'visa', 'Wafid & Visa Medical Exams', 'የዋፊድ እና የቪዛ ህክምና ምርመራ', 'Qorannoo Fayyaa Wafid & Viizaa', 'Authorized pre-employment and residency medical screening for GCC countries and Kingdom of Bahrain LMRA.', 'ለሳውዲ አረቢያ፣ ዩኤኢ፣ ባህሬን (LMRA)፣ ኳታር፣ ኩዌት እና ኦማን ጉዞ የተፈቀደ የቪዛ ህክምና ምርመራ።', 'Qorannoo fayyaa imala hojii biyyoota GCC fi LMRA Bahireeniif eeyyamame.', 45, '', 3),
  ('imaging-screening', 'imaging', 'Imaging & Screening', 'የምስል እና የጤና ፍተሻ ምርመራ', 'Suuraa Keessoo fi Sakatta’iinsa', 'Diagnostic imaging and cardiac screening integrated into internal medicine and specialist care.', 'ከውስጥ ደዌ ጋር የተቀናጀ የምስል እና የልብ ፍተሻ አገልግሎት።', 'Suuraa fayyaa fi sakatta’iinsa onnee yaala keessoo waliin qindaa’e.', 30, '[CONFIRM: ultrasound, ECG, X-ray]', 4)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.clinic_specialties (slug, name_en, name_am, name_om, focus_en, focus_am, focus_om, display_order)
VALUES
  ('cardiology', 'Cardiology', 'የልብ ህክምና', 'Yaala Onnee (Cardiology)', 'Hypertension, chest pain evaluation, heart rhythm & vascular risk care.', 'የደም ግፊት፣ የልብ ምት መዛባት እና የልብ ጤና ምርመራ።', 'Dhiibbaa dhiigaa, dhukkubbii laphee fi qorannoo fayyaa onnee.', 1),
  ('diabetes-endocrinology', 'Diabetes & Endocrinology', 'የስኳር እና ኢንዶክሪኖሎጂ ህክምና', 'Dhukkuba Sukkaaraa & Hormoonii', 'Diabetes care, thyroid disorders, hormonal and metabolic balance.', 'የስኳር ህመም፣ የታይሮይድ እና የሆርሞን መዛባት ክትትል።', 'Hordoffii dhukkuba sukkaaraa, taayirooyidii fi madaallii hormoonii.', 2),
  ('hematology', 'Hematology', 'የደም ህክምና', 'Yaala Dhiigaa (Hematology)', 'Anemia, clotting disorders, blood count abnormalities and marrow evaluation.', 'የደም ማነስ፣ የደም መርጋት ችግሮች እና የደም ሴል ምርመራ።', 'Hir’ina dhiigaa, rakkoo dhiigni itituu fi qorannoo seelii dhiigaa.', 3),
  ('infectious-diseases', 'Infectious Diseases', 'የተላላፊ በሽታዎች ህክምና', 'Dhukkuboota Daddarboo', 'Complex fevers, viral hepatitis, TB screening, travel & tropical infections.', 'የተላላፊ በሽታዎች፣ የጉበት ቫይረስ እና የጉዞ ጤና ምርመራ።', 'Qorannoo dhukkuboota daddarboo, vaayirasii tiruu fi fayyaa imalaa.', 4),
  ('nephrology', 'Nephrology / Kidney', 'የኩላሊት ህመም ህክምና', 'Yaala Kalee (Nephrology)', 'Chronic kidney disease, electrolyte balance, and renal hypertension.', 'የኩላሊት ተግባር ምርመራ፣ የኩላሊት ህመም እና የግፊት ክትትል።', 'Qorannoo hojii kalee, dhukkuba kalee yeroo dheeraa fi dhiibbaa dhiigaa.', 5),
  ('oncology', 'Oncology', 'የካንሰር ህክምና', 'Yaala Kaansarii (Oncology)', 'Early diagnostic workup, specialist consultation, and supportive care.', 'የቅድመ ምርመራ ግምገማ፣ ስፔሻሊስት ምክክር እና ደጋፊ ክትትል።', 'Sakatta’iinsa duraa, marii ispeeshaalistii fi kunuunsa deeggarsaa.', 6),
  ('neurology', 'Neurology', 'የነርቭ ህክምና', 'Yaala Narvii (Neurology)', 'Headaches, stroke follow-up, seizure evaluation, and peripheral nerve care.', 'የራስ ምታት፣ የስትሮክ ክትትል እና የነርቭ ህመም ምርመራ።', 'Dhukkubbii mataa, hordoffii istirookii fi qorannoo sirna narvii.', 7)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.clinic_doctors (slug, full_name_en, full_name_am, full_name_om, role_en, role_am, role_om, specialty_slug, languages_en, is_placeholder, display_order)
VALUES
  ('doc-internal-1', '[CONFIRM: Lead Internal Medicine Physician]', '[CONFIRM: ዋና የውስጥ ደዌ ስፔሻሊስት ሀኪም]', '[CONFIRM: Hakiima Ispeeshaalistii Yaala Keessoo]', 'Consultant Internist & Medical Director', 'የውስጥ ደዌ ስፔሻሊስት እና የህክምና ዳይሬክተር', 'Ispeeshaalistii Yaala Keessoo fi Daarektara Yaalaa', NULL, 'Amharic · Afaan Oromoo · English [CONFIRM]', true, 1),
  ('doc-cardio-1', '[CONFIRM: Consultant Cardiologist]', '[CONFIRM: የልብ ህክምና ስፔሻሊስት ሀኪም]', '[CONFIRM: Ispeeshaalistii Yaala Onnee]', 'Cardiology & Hypertension Specialist', 'የልብ እና የደም ግፊት ስፔሻሊስት', 'Ispeeshaalistii Onnee fi Dhiibbaa Dhiigaa', 'cardiology', 'Amharic · English [CONFIRM]', true, 2),
  ('doc-endo-1', '[CONFIRM: Endocrinologist / Internal Medicine Physician]', '[CONFIRM: የስኳር እና የውስጥ ደዌ ስፔሻሊስት ሀኪም]', '[CONFIRM: Hakiima Sukkaaraa fi Yaala Keessoo]', 'Diabetes & Endocrinology Specialist', 'የስኳር እና የሆርሞን ህክምና ስፔሻሊስት', 'Ogeessa Dhukkuba Sukkaaraa fi Hormoonii', 'diabetes-endocrinology', 'Amharic · Afaan Oromoo · English [CONFIRM]', true, 3)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.clinic_availability_rules (doctor_slug, weekday, start_time, end_time, slot_minutes, max_concurrent, is_active)
SELECT NULL, w, '09:00'::time, '16:30'::time, 30, 4, true
FROM generate_series(0, 6) AS w
WHERE NOT EXISTS (
  SELECT 1 FROM public.clinic_availability_rules
  WHERE doctor_slug IS NULL AND weekday = w AND start_time = '09:00'::time
);

-- AFTER creating your admin user in Supabase Authentication -> Users, run:
-- INSERT INTO public.clinic_staff_users (user_id, email, full_name, role)
-- SELECT id, email, 'Clinic Admin', 'admin'
-- FROM auth.users
-- WHERE email = 'your-admin@example.com'
-- ON CONFLICT (user_id) DO NOTHING;
