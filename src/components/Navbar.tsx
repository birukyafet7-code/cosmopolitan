import {Menu, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Link, NavLink, useLocation} from 'react-router-dom';
import type {LangCode} from '../config/clinic';
import {ClinicLogo} from './ClinicLogo';

interface NavbarProps {
  lang: LangCode;
  onToggleLang: (next: LangCode) => void;
}

const LANG_OPTIONS: {code: LangCode; label: string; ariaLabel: string}[] = [
  {code: 'en', label: 'EN', ariaLabel: 'English'},
  {code: 'am', label: 'አማ', ariaLabel: 'Amharic'},
  {code: 'om', label: 'OM', ariaLabel: 'Afaan Oromoo'},
];

export function Navbar({lang, onToggleLang}: NavbarProps) {
  const {t} = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const navLinks = [
    {to: '/', label: t('nav.home'), end: true},
    {to: '/about', label: t('nav.about'), end: false},
    {to: '/services', label: t('nav.services'), end: false},
    {to: '/contact', label: t('nav.contact'), end: false},
  ];

  return (
    <header
      className={`sticky top-0 z-40 transition-all duration-200 border-b ${
        scrolled
          ? 'bg-white/95 backdrop-blur-md shadow-sm border-[#DCE7F3]'
          : 'bg-white/90 backdrop-blur-sm border-[#DCE7F3]/70'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 md:h-18 flex items-center justify-between gap-8">
        {/* Zone 1: Brand lockup (single clean element) */}
        <Link
          to="/"
          aria-label="Cosmopolitan Internal Medicine Speciality Clinic"
          className="inline-flex items-center shrink-0 whitespace-nowrap"
        >
          <ClinicLogo className="h-9 sm:h-10 w-auto object-contain" />
        </Link>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-6">
          {navLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({isActive}) =>
                `text-sm font-medium transition-colors whitespace-nowrap shrink-0 underline-offset-4 ${
                  isActive
                    ? 'text-[#1172B0] underline'
                    : 'text-[#575758] hover:text-[#1172B0] hover:underline'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Zone 3: Language selector + 1 primary CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <div
            role="group"
            aria-label="Language switch"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F7FA] border border-[#DCE7F3]"
          >
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => onToggleLang(opt.code)}
                aria-pressed={lang === opt.code}
                aria-label={opt.ariaLabel}
                className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === opt.code
                    ? 'bg-[#1172B0] text-white'
                    : 'text-[#575758] hover:text-[#0F2544]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Link
            to="/booking"
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#1172B0] hover:bg-[#0D5D91] text-white transition-colors whitespace-nowrap shrink-0"
          >
            {t('nav.bookAppointment')}
          </Link>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-label="Toggle navigation menu"
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#DCE7F3] text-[#1172B0] hover:bg-[#F4F7FA] cursor-pointer"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden border-t border-[#DCE7F3] bg-white px-4 py-3 space-y-1"
        >
          {navLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({isActive}) =>
                `block py-2.5 px-3 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#EAF3FA] text-[#1172B0]'
                    : 'text-[#0F2544] hover:bg-[#F4F7FA]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          <Link
            to="/manage-booking"
            className="block py-2.5 px-3 rounded-lg text-sm font-medium text-[#575758] hover:bg-[#F4F7FA]"
          >
            {t('nav.manageBooking')}
          </Link>
        </nav>
      )}
    </header>
  );
}
