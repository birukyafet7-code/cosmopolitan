# Cosmopolitan Internal Medicine Speciality Clinic — Architecture & Graphify Rules

## Cross-Cutting Invariants
1. **Single Source of Truth**: Website, Telegram Bot, and Telegram Mini App share the same clinic configuration (`src/config/clinic.ts` in Phase 1; Django models/API in Phases 2–4). Never duplicate booking or availability logic.
2. **NAP Consistency**: Official name (`Cosmopolitan Internal Medicine Speciality Clinic`), address (`Bulgaria area, next to St. Michael Church, Kirkos Sub-city, Woreda 06, Addis Ababa, Ethiopia`, Plus Code `XPWV+HPF`), phones (`+251 91 127 7655` / `+251 97 788 7755`), Telegram (`@cosmopolitanmedical`), and email (`cosmopolitan.addis.01@gmail.com`) are defined in one central config (`src/config/clinic.ts`) and matched in JSON-LD (`index.html`). Former name (`Cosmopolitan Medical Center`) appears ONLY in JSON-LD `alternateName`.
3. **`[CONFIRM]` Traceability**: Every `[CONFIRM]` placeholder is registered in `CONFIRM_REGISTRY` inside `src/config/clinic.ts`.
4. **V2 Hooks Isolation**: Result model, doctor-release status, patient consent flag, and access audit log are designed in Phase 2 data models with zero result-delivery code paths in V1.
5. **Security & Privacy**: Never place secrets, real patient data, or passport numbers in tracked files or graphify-indexed directories.

## Graphify Workflow
- Install: `uv tool install graphifyy && graphify install --project`
- Rebuild at the end of each phase: `/graphify .`
