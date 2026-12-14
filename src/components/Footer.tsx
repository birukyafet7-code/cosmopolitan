import {useTranslation} from 'react-i18next';
import {Link} from 'react-router-dom';
import {CLINIC_INFO, type LangCode} from '../config/clinic';
import {ClinicLogo} from './ClinicLogo';

interface FooterProps {
  lang: LangCode;
  onOpenPrivacy: () => void;
  onOpenMiniApp: () => void;
}

export function Footer({lang, onOpenPrivacy, onOpenMiniApp}: FooterProps) {
  const {t} = useTranslation();

  return (
    <footer className="bg-[#0B2240] text-white py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8 border-b border-white/15">
          <div className="md:col-span-5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <ClinicLogo variant="dark" className="h-9 w-auto object-contain" />
              <span className="font-bold text-sm sm:text-base">
                {CLINIC_INFO.officialNameEn}
              </span>
            </div>
            <p className="text-xs text-white/75">
              {CLINIC_INFO.officialNameAm} · {CLINIC_INFO.officialNameAmConfirmNote}
            </p>
            <p className="text-xs text-white/75 leading-relaxed pt-1">
              {CLINIC_INFO.address[lang]}
            </p>
            <p className="text-xs text-white/80 tabular-nums">
              <a href={CLINIC_INFO.phones.primaryHref} className="hover:underline">
                {CLINIC_INFO.phones.primaryDisplay}
              </a>
              {' · '}
              <a href={CLINIC_INFO.phones.secondaryHref} className="hover:underline">
                {CLINIC_INFO.phones.secondaryDisplay}
              </a>
            </p>
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <h3 className="text-xs font-semibold text-white/90">{t('footer.quickLinks')}</h3>
            <ul className="space-y-2 text-xs text-white/75">
              <li>
                <Link to="/" className="hover:text-white hover:underline underline-offset-4">
                  {t('nav.home')}
                </Link>
              </li>
              <li>
                <Link to="/about" className="hover:text-white hover:underline underline-offset-4">
                  {t('nav.about')}
                </Link>
              </li>
              <li>
                <Link to="/services" className="hover:text-white hover:underline underline-offset-4">
                  {t('nav.services')}
                </Link>
              </li>
              <li>
                <Link to="/booking" className="hover:text-white hover:underline underline-offset-4">
                  {t('nav.bookAppointment')}
                </Link>
              </li>
              <li>
                <Link to="/contact" className="hover:text-white hover:underline underline-offset-4">
                  {t('nav.contact')}
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-2.5">
            <h3 className="text-xs font-semibold text-white/90">
              {t('footer.accreditationsHeading')}
            </h3>
            <ul className="space-y-2 text-xs text-white/75">
              <li>{CLINIC_INFO.hoursSummary[lang]}</li>
              <li>{CLINIC_INFO.accessibility[lang]}</li>
              <li>
                <a
                  href={CLINIC_INFO.telegram.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white hover:underline underline-offset-4"
                >
                  Telegram {CLINIC_INFO.telegram.handle}
                </a>
              </li>
              <li className="flex flex-wrap items-center gap-4 pt-1">
                <Link
                  to="/manage-booking"
                  className="underline underline-offset-4 hover:text-white"
                >
                  {t('nav.manageBooking')}
                </Link>
                <button
                  type="button"
                  onClick={onOpenMiniApp}
                  className="underline underline-offset-4 hover:text-white cursor-pointer"
                >
                  Telegram Mini App
                </button>
                <button
                  type="button"
                  onClick={onOpenPrivacy}
                  className="underline underline-offset-4 hover:text-white cursor-pointer"
                >
                  {t('footer.privacyPolicy')}
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-white/65">
          <span>{t('footer.copyright', {year: new Date().getFullYear()})}</span>
          <Link to="/admin" className="hover:text-white/90 underline underline-offset-4">
            Staff Portal
          </Link>
        </div>
      </div>
    </footer>
  );
}
