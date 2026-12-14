import {useTranslation} from 'react-i18next';
import {FaqAccordion} from '../components/FaqAccordion';
import {LocationSection} from '../components/LocationSection';
import {CLINIC_INFO, type LangCode} from '../config/clinic';

export function ContactPage({lang}: {lang: LangCode}) {
  const {t} = useTranslation();

  return (
    <>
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
            {t('location.sectionTitle')}
          </h1>
          <p className="text-sm sm:text-base text-white/80 mt-3 max-w-2xl leading-relaxed">
            {t('location.sectionLead')}
          </p>
        </div>
      </section>

      <LocationSection lang={lang} />

      <section className="py-16 bg-white border-t border-[#DCE7F3]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2544] tracking-tight">
              {t('faq.sectionTitle')}
            </h2>
            <p className="text-sm text-[#575758] mt-1.5">{t('faq.sectionLead')}</p>
          </div>
          <FaqAccordion lang={lang} />
        </div>
      </section>
    </>
  );
}
