# Cosmopolitan Internal Medicine Speciality Clinic — Vercel + Supabase Platform

Multi-page web application, 5-step appointment booking wizard, self-service booking management, Telegram booking bot & Mini App (`@cosmopolitanmedical`), and Reception Staff Portal (`/admin`) for **Cosmopolitan Internal Medicine Speciality Clinic** in Addis Ababa, Ethiopia.

## Architecture (Pure Vercel + Supabase — No Render)

- **Frontend (`src/`, `index.html`, `scripts/prerender.mjs`)**:
  - React 19 + TypeScript + Tailwind CSS v4 + `react-router-dom` + `react-i18next` (**English**, **አማርኛ**, **Afaan Oromoo**).
  - Routes: `/` (Home), `/about` (About Us), `/services` (Core Services including Wafid & Visa Medical Exams + 7 Sub-Specialties), `/booking` (5-step Booking Wizard), `/manage-booking` (Reschedule / Cancel), `/contact` (Contact & Map), `/admin` (Supabase Auth Staff Portal with light/dark mode + Recharts analytics), and `/mini-app` (Telegram Mini App).
- **Vercel Serverless API (`api/`)**:
  - `api/v1/health.ts` — Supabase database health check.
  - `api/v1/availability.ts` — Addis Ababa time slot generator + Ethiopian calendar conversion (`toEthiopianDate`).
  - `api/v1/appointments.ts` — Atomic booking creation via Postgres `create_clinic_appointment` RPC (`pg_advisory_xact_lock`).
  - `api/v1/manage.ts` — Lookup, reschedule, and cancel via SHA-256 `manage_token` or `reference_code + phone`.
  - `api/v1/mini-app.ts` & `api/telegram.ts` — HMAC-SHA256 `initData` authentication & webhook commands.
- **Supabase (`supabase/`)**:
  - `supabase/schema.sql` — PostgreSQL schema, atomic RPC, RLS policies, and seed data.
  - `supabase/functions/send-reminder/index.ts` & `supabase/cron_setup.sql` — Automated 24h & 2h Telegram reminders.

## Deployment Setup

1. **Supabase Setup**:
   - Open Supabase Dashboard → **SQL Editor** and run `supabase/schema.sql`.
   - Go to **Authentication → Users** → **Add user** to create your reception admin email & password.
   - Insert that user into `public.clinic_staff_users`:
     ```sql
     INSERT INTO public.clinic_staff_users (user_id, email, full_name, role)
     SELECT id, email, 'Clinic Admin', 'admin'
     FROM auth.users
     WHERE email = 'your-admin@example.com'
     ON CONFLICT (user_id) DO NOTHING;
     ```
2. **Vercel Environment Variables**:
   - `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` (browser client for `/admin` Auth)
   - `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` (server-side only in `/api/*`)
   - Optional Telegram variables: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_STAFF_CHAT_ID`, `PUBLIC_SITE_URL`, `MINI_APP_URL`
3. **Deploy to Vercel**:
   - Connect your GitHub repo to Vercel and trigger a deployment (`vercel.json` handles SPA routing and `/api/*` functions automatically).
