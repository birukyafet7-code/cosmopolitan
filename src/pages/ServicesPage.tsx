import {
  Activity,
  ArrowRight,
  Check,
  FlaskConical,
  Phone,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {Link} from 'react-router-dom';
import {ClinicImage} from '../components/ClinicImage';
import {
  CLINIC_INFO,
  CORE_SERVICES,
  type LangCode,
  SPECIALIST_CLINICS,
} from '../config/clinic';

const SERVICE_ICONS = [FlaskConical, Stethoscope, ShieldCheck, Activity];

export function ServicesPage({lang}: {lang: LangCode}) {
  const {t} = useTranslation();

  return (
    <>
      {/* Page Hero */}
      <section className="relative bg-[#0F2544] text-white overflow-hidden">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <div className="absolute -top-32 -right-32 w-[480px] h-[480px] rounded-full bg-[#1172B0]/20" />
          <div className="absolute bottom-0 -left-20 w-72 h-72 rounded-full bg-[#1172B0]/10" />
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18 relative">
          <p className="text-xs font-semibold text-[#7CC4F2] mb-2">
            {CLINIC_INFO.officialNameEn}
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight max-w-2xl">
            {t('services.sectionTitle')}
          </h1>
          <p className="text-sm sm:text-base text-white/80 mt-3 max-w-2xl leading-relaxed">
            {t('services.sectionLead')}
          </p>
        </div>
      </section>

      {/* Core Services Detailed Grid (includes Wafid & Visa Medical Exams inside Services) */}
      <section className="bg-white py-16 border-b border-[#DCE7F3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-2 gap-8">
          {CORE_SERVICES.map((service, idx) => {
            const IconComponent = SERVICE_ICONS[idx] || Activity;
            return (
              <article
                key={service.id}
                className="rounded-2xl border border-[#DCE7F3] bg-white overflow-hidden flex flex-col justify-between hover:border-[#1172B0]/50 hover:shadow-md transition-all"
              >
                <div>
                  {service.image && (
                    <div className="aspect-[16/9] bg-[#F4F7FA] overflow-hidden border-b border-[#DCE7F3]">
                      <ClinicImage
                        src={service.image}
                        alt={service.imageAlt?.[lang] || service.title[lang]}
                        fallbackTitle={service.title[lang]}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-6 sm:p-7 space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#EAF3FA] text-[#1172B0] flex items-center justify-center shrink-0">
                        <IconComponent className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-[#1172B0] tabular-nums">
                          {service.code}
                        </span>
                        <h2 className="text-lg font-bold text-[#0F2544] leading-snug">
                          {service.title[lang]}
                        </h2>
                      </div>
                    </div>

                    <p className="text-sm text-[#575758] leading-relaxed">
                      {service.summary[lang]}
                    </p>

                    <ul className="space-y-2 pt-1">
                      {service.highlights.map((hl) => (
                        <li
                          key={hl.en}
                          className="flex items-start gap-2 text-xs sm:text-sm text-[#0F2544]"
                        >
                          <Check
                            className="w-4 h-4 text-[#1172B0] mt-0.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{hl[lang]}</span>
                        </li>
                      ))}
                    </ul>

                    {service.confirmNote && (
                      <p className="text-xs text-[#575758]">{service.confirmNote}</p>
                    )}
                  </div>
                </div>

                <div className="px-6 sm:px-7 py-4 bg-[#F4F7FA] border-t border-[#DCE7F3] flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#575758]">
                    {t('services.pricingLabel')}
                  </span>
                  <div className="flex items-center gap-3">
                    <a
                      href={CLINIC_INFO.phones.primaryHref}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#575758] hover:text-[#1172B0]"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('services.callForPrice')}</span>
                    </a>
                    <Link
                      to={`/booking?service=${encodeURIComponent(service.id)}&type=${service.bookingType}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1172B0] hover:bg-[#0D5D91] text-white text-xs font-semibold transition-colors"
                    >
                      <span>{t('services.bookService')}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Specialist Clinics */}
      <section className="bg-[#F4F7FA] py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2544] tracking-tight">
              {t('specialists.sectionTitle')}
            </h2>
            <p className="text-sm text-[#575758] mt-1.5">{t('specialists.sectionLead')}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SPECIALIST_CLINICS.map((spec) => (
              <div
                key={spec.id}
                className="rounded-xl border border-[#DCE7F3] bg-white p-5 flex flex-col justify-between"
              >
                <div>
                  <h3 className="text-base font-bold text-[#0F2544]">
                    {lang === 'am' ? spec.nameAm : lang === 'om' ? spec.nameOm : spec.nameEn}
                  </h3>
                  <p className="text-xs text-[#575758] mt-1">
                    {lang === 'en' ? spec.nameAm : spec.nameEn}
                  </p>
                  <p className="text-xs text-[#575758] mt-2 leading-relaxed">
                    {lang === 'am' ? spec.focusAm : lang === 'om' ? spec.focusOm : spec.focusEn}
                  </p>
                </div>
                <Link
                  to={`/booking?specialty=${encodeURIComponent(spec.id)}&type=consultation`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1172B0] mt-4 hover:underline"
                >
                  <span>{t('specialists.bookSpecialist')}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
