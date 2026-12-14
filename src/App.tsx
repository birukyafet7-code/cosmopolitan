import {Calendar, Phone, Send} from 'lucide-react';
import {useEffect, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Link, Route, Routes, useLocation} from 'react-router-dom';
import {Footer} from './components/Footer';
import {ManageAppointmentModal} from './components/ManageAppointmentModal';
import {MiniAppShell} from './components/MiniAppShell';
import {Navbar} from './components/Navbar';
import {PrivacyModal} from './components/PrivacyModal';
import {CLINIC_INFO, type LangCode} from './config/clinic';
import i18n, {getInitialLanguage, persistLanguage} from './i18n';
import {AboutPage} from './pages/AboutPage';
import {AdminPage} from './pages/AdminPage';
import {BookingPage} from './pages/BookingPage';
import {ContactPage} from './pages/ContactPage';
import {HomePage} from './pages/HomePage';
import {ManageBookingPage} from './pages/ManageBookingPage';
import {ServicesPage} from './pages/ServicesPage';
import {isTelegramMiniAppMode} from './utils/telegramWebApp';

export default function App() {
  const {t} = useTranslation();
  const location = useLocation();
  const [lang, setLang] = useState<LangCode>('en');
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [manageModalOpen, setManageModalOpen] = useState(false);
  const [manageToken, setManageToken] = useState('');
  const [miniAppMode, setMiniAppMode] = useState(false);

  useEffect(() => {
    const initial = getInitialLanguage();
    if (initial !== i18n.language) {
      i18n.changeLanguage(initial);
    }
    setLang(initial);
    persistLanguage(initial);

    if (typeof window !== 'undefined') {
      if (isTelegramMiniAppMode() || location.pathname === '/mini-app') {
        setMiniAppMode(true);
      }
      const params = new URLSearchParams(window.location.search);
      const tokenParam = params.get('manage');
      if (tokenParam && tokenParam.trim()) {
        setManageToken(tokenParam.trim());
        setManageModalOpen(true);
      }
    }
  }, [location.pathname]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({top: 0, behavior: 'auto'});
    }
  }, [location.pathname]);

  const openManageModal = (token = '') => {
    setManageToken(token);
    setManageModalOpen(true);
  };

  const handleToggleLang = (next: LangCode) => {
    i18n.changeLanguage(next);
    setLang(next);
    persistLanguage(next);
  };

  if (miniAppMode || location.pathname === '/mini-app') {
    return (
      <>
        <MiniAppShell
          lang={lang}
          onToggleLang={handleToggleLang}
          onOpenManage={openManageModal}
          onExitMiniApp={() => setMiniAppMode(false)}
        />
        <ManageAppointmentModal
          open={manageModalOpen}
          initialToken={manageToken}
          lang={lang}
          onClose={() => setManageModalOpen(false)}
        />
      </>
    );
  }

  const isAdminRoute = location.pathname.startsWith('/admin');

  if (isAdminRoute) {
    return (
      <Routes>
        <Route path="/admin/*" element={<AdminPage />} />
      </Routes>
    );
  }

  return (
    <div id="top" className="min-h-screen flex flex-col bg-white text-[#0F2544] pb-16 md:pb-0">
      <Navbar lang={lang} onToggleLang={handleToggleLang} />

      <main className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage lang={lang} />} />
          <Route path="/about" element={<AboutPage lang={lang} />} />
          <Route path="/services" element={<ServicesPage lang={lang} />} />
          <Route path="/booking" element={<BookingPage lang={lang} />} />
          <Route path="/manage-booking" element={<ManageBookingPage lang={lang} />} />
          <Route path="/contact" element={<ContactPage lang={lang} />} />
          <Route path="/admin/*" element={<AdminPage />} />
          <Route path="*" element={<HomePage lang={lang} />} />
        </Routes>
      </main>

      <Footer
        lang={lang}
        onOpenPrivacy={() => setPrivacyOpen(true)}
        onOpenMiniApp={() => setMiniAppMode(true)}
      />

      {/* Mobile Sticky Bottom Bar */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#DCE7F3] px-3 py-2 grid grid-cols-3 gap-2">
        <Link
          to="/booking"
          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg bg-[#1172B0] text-white font-semibold text-xs whitespace-nowrap truncate"
        >
          <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{t('mobileBar.book')}</span>
        </Link>
        <a
          href={CLINIC_INFO.telegram.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg bg-[#F3F8FC] border border-[#DCE7F3] text-[#1172B0] font-semibold text-xs whitespace-nowrap"
        >
          <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('mobileBar.telegram')}</span>
        </a>
        <a
          href={CLINIC_INFO.phones.primaryHref}
          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg bg-[#145596] text-white font-semibold text-xs whitespace-nowrap"
        >
          <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('mobileBar.call')}</span>
        </a>
      </div>

      <PrivacyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      <ManageAppointmentModal
        open={manageModalOpen}
        initialToken={manageToken}
        lang={lang}
        onClose={() => setManageModalOpen(false)}
      />
    </div>
  );
}
