import {
  Activity,
  ArrowRight,
  CalendarCheck,
  Clock,
  FlaskConical,
  Plus,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import {useEffect, useRef, useState, type ReactNode} from 'react';
import {useTranslation} from 'react-i18next';
import {Link} from 'react-router-dom';
import {
  CLINIC_INFO,
  CORE_SERVICES,
  type LangCode,
  SPECIALIST_CLINICS,
} from '../config/clinic';
import {ClinicImage} from '../components/ClinicImage';
import {FaqAccordion} from '../components/FaqAccordion';

function useInViewOnce(threshold = 0.15) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          obs.disconnect();
        }
      },
      {threshold},
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold]);

  return {ref, inView};
}

function StatCounter({value, label, started}: {value: string; label: string; started: boolean}) {
  const [displayNum, setDisplayNum] = useState<number | null>(null);
  const numeric = parseInt(value.replace(/\D/g, ''), 10);
  const hasSlash = value.includes('/');

  useEffect(() => {
    if (!started || hasSlash || Number.isNaN(numeric)) return;
    let startTs: number | null = null;
    let rafId = 0;
    const step = (ts: number) => {
      if (startTs === null) startTs = ts;
      const progress = Math.min((ts - startTs) / 1100, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayNum(Math.max(1, Math.round(eased * numeric)));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [started, hasSlash, numeric]);

  const rendered = hasSlash || displayNum === null ? value : String(displayNum);

  return (
    <div className="text-left">
      <div className="text-2xl sm:text-3xl font-bold text-[#0F2544] tabular-nums">{rendered}</div>
      <div className="text-xs text-[#575758] font-medium mt-0.5">{label}</div>
    </div>
  );
}

function HighlightCard({
  icon,
  title,
  desc,
  delay = 0,
}: {
  icon: ReactNode;
  title: string;
  desc: string;
  delay?: number;
}) {
  const {ref, inView} = useInViewOnce();
  const [hovered, setHovered] = useState(false);

  return (
    <div
      ref={ref}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        transitionDelay: inView ? `${delay}ms` : '0ms',
        opacity: inView ? 1 : 0,
        transform: inView ? 'translateY(0)' : 'translateY(18px)',
        transition: 'opacity 0.45s ease, transform 0.45s ease, border-color 0.2s ease',
      }}
      className="rounded-2xl border border-[#DCE7F3] bg-white p-6 text-center hover:border-[#1172B0]/45 hover:shadow-md transition-all"
    >
      <div
        style={{
          transform: hovered ? 'scale(1.08) translateY(-2px)' : 'scale(1) translateY(0)',
          transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="w-13 h-13 bg-[#EAF3FA] text-[#1172B0] rounded-xl flex items-center justify-center mx-auto mb-4"
      >
        {icon}
      </div>
      <h3 className="font-bold text-[#0F2544] text-base mb-2">{title}</h3>
      <p className="text-xs sm:text-sm text-[#575758] leading-relaxed">{desc}</p>
    </div>
  );
}

const SERVICE_ICONS = [FlaskConical, Stethoscope, ShieldCheck, Activity];

export function HomePage({lang}: {lang: LangCode}) {
  const {t} = useTranslation();
  const [heroVisible, setHeroVisible] = useState(false);
  const {ref: statsRef, inView: statsInView} = useInViewOnce(0.1);

  useEffect(() => {
    const id = setTimeout(() => setHeroVisible(true), 40);
    return () => clearTimeout(id);
  }, []);

  const highlights = t('home.highlights', {returnObjects: true}) as {
    title: string;
    desc: string;
  }[];
  const highlightIcons = [
    <Clock key="clock" className="w-6 h-6" aria-hidden="true" />,
    <FlaskConical key="lab" className="w-6 h-6" aria-hidden="true" />,
    <Plus key="spec" className="w-6 h-6" aria-hidden="true" />,
    <CalendarCheck key="cal" className="w-6 h-6" aria-hidden="true" />,
  ];

  const howItWorksSteps = t('howItWorks.steps', {returnObjects: true}) as {
    num: string;
    title: string;
    desc: string;
  }[];

  return (
    <>
      {/* 1. HERO (Sun Optical-inspired crisp white + subtle grid + entrance motion) */}
      <section className="relative bg-white overflow-hidden border-b border-[#DCE7F3]">
        <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
          <div className="absolute -top-36 -right-36 w-[560px] h-[560px] rounded-full bg-[#1172B0]/6" />
          <div className="absolute top-1/2 -left-40 w-80 h-80 rounded-full bg-[#1172B0]/4" />
          <svg className="absolute inset-0 w-full h-full opacity-[0.04]" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <pattern id="clinic-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1172B0" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#clinic-grid)" />
          </svg>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20 relative">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Left Copy */}
            <div
              className="lg:col-span-6 space-y-6"
              style={{
                opacity: heroVisible ? 1 : 0,
                transform: heroVisible ? 'translateX(0)' : 'translateX(-24px)',
                transition: 'opacity 0.6s ease, transform 0.6s ease',
              }}
            >
              <div className="text-xs font-semibold text-[#1172B0]">
                {t('hero.clinicOfficialName')} · 24/7 · {CLINIC_INFO.address.plusCode}
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[3.35rem] font-bold text-[#0F2544] tracking-tight leading-[1.08]">
                {t('hero.headline')}
                <span className="block text-[#1172B0] mt-1">{t('hero.headlineHighlight')}</span>
              </h1>

              <p className="text-base sm:text-lg text-[#575758] leading-relaxed max-w-xl">
                {t('hero.subtitle')}
              </p>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <Link
                  to="/booking"
                  className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white font-semibold text-sm sm:text-base transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#1172B0]/20 whitespace-nowrap"
                >
                  <span>{t('hero.bookAppointment')}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/services"
                  className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl border-2 border-[#1172B0] text-[#1172B0] hover:bg-[#EAF3FA] font-semibold text-sm sm:text-base transition-all whitespace-nowrap"
                >
                  {t('hero.exploreServices')}
                </Link>
              </div>

              <p className="text-xs text-[#575758]">{t('hero.emergencyNotice')}</p>

              {/* Count-up stats row */}
              <div
                ref={statsRef}
                className="pt-4 border-t border-[#DCE7F3] grid grid-cols-2 sm:grid-cols-4 gap-6 max-w-lg"
              >
                <StatCounter value="24/7" label="Clinic Access" started={statsInView} />
                <StatCounter value="7" label="Sub-Specialties" started={statsInView} />
                <StatCounter value="4" label="Core Units" started={statsInView} />
                <StatCounter value="3" label="Languages" started={statsInView} />
              </div>
            </div>

            {/* Right Visual Showcase */}
            <div
              className="lg:col-span-6"
              style={{
                opacity: heroVisible ? 1 : 0,
                transform: heroVisible ? 'translateX(0)' : 'translateX(24px)',
                transition: 'opacity 0.6s ease 0.12s, transform 0.6s ease 0.12s',
              }}
            >
              <div className="relative rounded-3xl bg-gradient-to-br from-[#F4F7FA] to-[#EAF3FA] p-4 sm:p-6 border border-[#DCE7F3]">
                <div className="rounded-2xl overflow-hidden bg-white shadow-sm">
                  <ClinicImage
                    src="/src/assets/images/clinic_reception_hero_1796225812889.jpg"
                    alt={t('hero.imageAlt')}
                    fallbackTitle={CLINIC_INFO.officialNameEn}
                    className="w-full aspect-[4/3] object-cover"
                  />
                </div>

                {/* Subtle floating callouts */}
                <div className="hidden sm:block absolute -top-3 right-6 bg-white rounded-xl shadow-md border border-[#DCE7F3] px-4 py-2.5 text-xs font-semibold text-[#0F2544] animate-float-slow">
                  {CLINIC_INFO.taglineAm}
                </div>
                <div className="hidden sm:block absolute -bottom-3 left-6 bg-[#1172B0] text-white rounded-xl shadow-md px-4 py-2.5 text-xs font-semibold animate-float-slow-delayed">
                  {CLINIC_INFO.phones.primaryDisplay} · 24/7
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. INTRO STRIP */}
      <section className="bg-[#F4F7FA] border-b border-[#DCE7F3]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 text-center">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2544] tracking-tight mb-4">
            {t('home.introTitle')}
          </h2>
          <p className="text-sm sm:text-base text-[#575758] leading-relaxed">
            {t('home.introBody')}
          </p>
        </div>
      </section>

      {/* 3. HIGHLIGHTS GRID (4 columns, lift on hover) */}
      <section className="bg-white py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2544] text-center tracking-tight mb-10">
            {t('home.highlightsTitle')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {Array.isArray(highlights) &&
              highlights.map((item, idx) => (
                <HighlightCard
                  key={item.title}
                  icon={highlightIcons[idx] || <Activity className="w-6 h-6" />}
                  title={item.title}
                  desc={item.desc}
                  delay={idx * 70}
                />
              ))}
          </div>
        </div>
      </section>

      {/* 4. CORE SERVICES (Wafid/Visa Medical stays nested cleanly inside Services) */}
      <section className="bg-[#F4F7FA] py-16 sm:py-20 border-y border-[#DCE7F3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2544] tracking-tight">
                {t('services.sectionTitle')}
              </h2>
              <p className="text-sm sm:text-base text-[#575758] mt-1.5 max-w-2xl">
                {t('services.sectionLead')}
              </p>
            </div>
            <Link
              to="/services"
              className="text-sm font-semibold text-[#1172B0] hover:underline underline-offset-4 whitespace-nowrap"
            >
              {t('hero.exploreServices')} →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {CORE_SERVICES.map((service, index) => {
              const IconComponent = SERVICE_ICONS[index] || Activity;
              return (
                <article
                  key={service.id}
                  className="rounded-2xl border border-[#DCE7F3] bg-white p-6 flex flex-col justify-between hover:border-[#1172B0]/50 hover:shadow-md transition-all"
                >
                  <div>
                    <div className="w-11 h-11 rounded-xl bg-[#EAF3FA] text-[#1172B0] flex items-center justify-center mb-4">
                      <IconComponent className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h3 className="text-base font-bold text-[#0F2544]">
                      {service.title[lang]}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#575758] mt-2 leading-relaxed">
                      {service.summary[lang]}
                    </p>
                    {service.confirmNote && (
                      <p className="text-[11px] text-[#575758] mt-2">{service.confirmNote}</p>
                    )}
                  </div>

                  <div className="mt-5 pt-3 border-t border-[#DCE7F3]">
                    <Link
                      to={`/booking?service=${encodeURIComponent(service.id)}&type=${service.bookingType}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1172B0] hover:underline"
                    >
                      <span>{t('services.bookService')}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. 7 SPECIALIST CLINICS BAND */}
      <section className="py-16 sm:py-20 bg-[#145596] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t('specialists.sectionTitle')}
            </h2>
            <p className="text-sm sm:text-base text-white/80 mt-1.5 max-w-2xl">
              {t('specialists.sectionLead')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SPECIALIST_CLINICS.map((spec) => (
              <Link
                key={spec.id}
                to={`/booking?specialty=${encodeURIComponent(spec.id)}&type=consultation`}
                className="rounded-xl bg-[#1D62A6] border border-white/20 hover:border-white/60 p-5 text-left transition-colors"
              >
                <h3 className="text-base font-bold text-white">
                  {lang === 'am' ? spec.nameAm : lang === 'om' ? spec.nameOm : spec.nameEn}
                </h3>
                <p className="text-xs text-[#DCEAFB] mt-1">
                  {lang === 'en' ? spec.nameAm : spec.nameEn}
                </p>
              </Link>
            ))}

            <Link
              to="/booking?type=consultation"
              className="rounded-xl bg-white hover:bg-[#EAF3FA] p-5 flex items-center justify-center text-center font-bold text-sm text-[#1172B0] transition-colors"
            >
              {t('specialists.bookSpecialist')} →
            </Link>
          </div>
        </div>
      </section>

      {/* 6. HOW BOOKING WORKS + FAQ */}
      <section className="py-16 sm:py-20 bg-white border-b border-[#DCE7F3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2544] tracking-tight">
              {t('howItWorks.sectionTitle')}
            </h2>
            <p className="text-sm text-[#575758] mt-1.5">{t('howItWorks.sectionLead')}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-16">
            {Array.isArray(howItWorksSteps) &&
              howItWorksSteps.map((step) => (
                <div
                  key={step.num}
                  className="rounded-2xl border border-[#DCE7F3] bg-[#F4F7FA] p-6"
                >
                  <span className="text-xs font-bold text-[#1172B0] tabular-nums">{step.num}</span>
                  <h3 className="text-base font-bold text-[#0F2544] mt-1">{step.title}</h3>
                  <p className="text-xs sm:text-sm text-[#575758] mt-2 leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              ))}
          </div>

          <div className="max-w-3xl mx-auto">
            <div className="mb-6">
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2544] tracking-tight">
                {t('faq.sectionTitle')}
              </h2>
              <p className="text-sm text-[#575758] mt-1.5">{t('faq.sectionLead')}</p>
            </div>
            <FaqAccordion lang={lang} />
          </div>
        </div>
      </section>

      {/* 7. BOLD PRIMARY CTA BANNER */}
      <section className="bg-[#1172B0] text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 text-center">
          <h2 className="text-2xl sm:text-3xl font-bold mb-3">{t('home.ctaBannerTitle')}</h2>
          <p className="text-white/85 text-sm sm:text-base mb-8 max-w-xl mx-auto">
            {t('home.ctaBannerSubtitle')}
          </p>
          <Link
            to="/booking"
            className="inline-flex items-center gap-2 bg-white text-[#1172B0] hover:bg-[#EAF3FA] font-bold px-8 py-4 rounded-xl text-base transition-all hover:-translate-y-0.5 hover:shadow-xl"
          >
            <span>{t('home.ctaBannerButton')}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </>
  );
}
