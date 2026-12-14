import {Accessibility, ArrowRight, Clock, ShieldCheck} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {Link} from 'react-router-dom';
import {ClinicImage} from '../components/ClinicImage';
import {
  CLINIC_INFO,
  type LangCode,
  PLACEHOLDER_DOCTORS,
  SPECIALIST_CLINICS,
} from '../config/clinic';

export function AboutPage({lang}: {lang: LangCode}) {
  const {t} = useTranslation();

  const facilityPhotos = [
    {
      src: '/src/assets/images/clinic_reception_hero_1796225812889.jpg',
      title:
        lang === 'am'
          ? 'የአቀባበል እና የመቆያ ክፍል'
          : lang === 'om'
            ? 'Kutaa Keessummeessaa fi Eegumsaa'
            : 'Reception & Waiting Lounge',
    },
    {
      src: '/src/assets/images/clinic_diagnostic_lab_1796225813169.jpg',
      title:
        lang === 'am'
          ? 'የምርመራ ላቦራቶሪ'
          : lang === 'om'
            ? 'Laaboraatoorii Qorannoo'
            : 'Diagnostic Laboratory',
    },
    {
      src: '/src/assets/images/clinic_consultation_suite_1796225813100.jpg',
      title:
        lang === 'am'
          ? 'የውስጥ ደዌ ምክክር ክፍል'
          : lang === 'om'
            ? 'Kutaa Marii Yaala Keessoo'
            : 'Consultation Suite',
    },
  ];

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
            {t('about.title')}
          </h1>
          <p className="text-sm sm:text-base text-white/80 mt-3 max-w-2xl leading-relaxed">
            {t('about.subtitle')}
          </p>
        </div>
      </section>

      {/* Story & Accreditations */}
      <section className="bg-white py-16 border-b border-[#DCE7F3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-2xl font-bold text-[#0F2544]">{t('about.storyTitle')}</h2>
            <p className="text-sm sm:text-base text-[#575758] leading-relaxed">
              {t('about.storyBody1')}
            </p>
            <p className="text-sm sm:text-base text-[#575758] leading-relaxed">
              {t('about.storyBody2')}
            </p>
            <p className="text-xs text-[#575758] pt-1">
              {CLINIC_INFO.officialNameAm} · {CLINIC_INFO.officialNameAmConfirmNote}
            </p>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#DCE7F3] bg-[#F4F7FA] p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#0F2544]">{t('about.accreditationsTitle')}</h2>
            <ul className="space-y-3 text-sm text-[#0F2544]">
              <li className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-[#1172B0] mt-0.5 shrink-0" aria-hidden="true" />
                <span>{CLINIC_INFO.hoursSummary[lang]}</span>
              </li>
              <li className="flex items-start gap-3">
                <Accessibility className="w-4 h-4 text-[#1172B0] mt-0.5 shrink-0" aria-hidden="true" />
                <span>{CLINIC_INFO.accessibility[lang]}</span>
              </li>
              {CLINIC_INFO.accreditations.map((acc) => (
                <li key={acc.en} className="flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-[#1172B0] mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{acc[lang]}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Facility Gallery */}
      <section className="bg-[#F4F7FA] py-16 border-b border-[#DCE7F3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold text-[#0F2544] mb-8">{t('about.facilityTitle')}</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {facilityPhotos.map((photo) => (
              <figure
                key={photo.src}
                className="rounded-2xl border border-[#DCE7F3] overflow-hidden bg-white"
              >
                <ClinicImage
                  src={photo.src}
                  alt={photo.title}
                  fallbackTitle={photo.title}
                  className="w-full aspect-[16/10] object-cover"
                />
                <figcaption className="px-4 py-3 text-xs font-semibold text-[#0F2544] border-t border-[#DCE7F3]">
                  {photo.title}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* 7 Specialist Clinics & Doctors */}
      <section className="bg-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
          <div>
            <h2 className="text-2xl font-bold text-[#0F2544]">{t('about.specialistsTitle')}</h2>
            <p className="text-sm text-[#575758] mt-1.5 mb-6">{t('about.specialistsLead')}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {SPECIALIST_CLINICS.map((spec) => (
                <div
                  key={spec.id}
                  className="rounded-xl border border-[#DCE7F3] bg-[#F4F7FA] p-5 flex flex-col justify-between"
                >
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2544]">
                      {lang === 'am' ? spec.nameAm : lang === 'om' ? spec.nameOm : spec.nameEn}
                    </h3>
                    <p className="text-xs text-[#575758] mt-1.5 leading-relaxed">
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

          <div>
            <h2 className="text-2xl font-bold text-[#0F2544]">{t('about.doctorsTitle')}</h2>
            <p className="text-sm text-[#575758] mt-1.5 mb-6">{t('about.doctorsLead')}</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {PLACEHOLDER_DOCTORS.map((doc, idx) => (
                <div
                  key={doc.id}
                  className="rounded-2xl border border-[#DCE7F3] bg-white p-5 flex items-center gap-4"
                >
                  <div className="w-12 h-12 rounded-full bg-[#EAF3FA] text-[#1172B0] flex items-center justify-center font-bold text-sm shrink-0 tabular-nums">
                    0{idx + 1}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#0F2544] truncate">
                      {doc.name[lang]}
                    </h3>
                    <p className="text-xs text-[#575758] mt-0.5 truncate">{doc.role[lang]}</p>
                    <p className="text-[11px] text-[#575758] mt-0.5 truncate">
                      {doc.languages[lang]}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
