import {Calendar, ListChecks, MapPin, Phone} from 'lucide-react';
import {useEffect, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {
  type AppointmentDetail,
  ApiUnavailableError,
  cancelMiniAppAppointmentApi,
  rescheduleMiniAppAppointmentApi,
  verifyMiniAppAuthApi,
} from '../api/clinicApi';
import {CLINIC_INFO, type LangCode} from '../config/clinic';
import {BookingWizard} from '../pages/BookingPage';
import {
  getTelegramInitData,
  getTelegramUser,
  initTelegramMiniApp,
  triggerTelegramHaptic,
} from '../utils/telegramWebApp';
import {ClinicLogo} from './ClinicLogo';

interface MiniAppShellProps {
  lang: LangCode;
  onToggleLang: (next: LangCode) => void;
  onOpenManage: (token?: string) => void;
  onExitMiniApp?: () => void;
}

type MiniTab = 'book' | 'bookings';

export function MiniAppShell({
  lang,
  onToggleLang,
  onOpenManage,
  onExitMiniApp,
}: MiniAppShellProps) {
  const {t} = useTranslation();
  const [tab, setTab] = useState<MiniTab>('book');
  const [appointments, setAppointments] = useState<AppointmentDetail[]>([]);
  const [verifiedName, setVerifiedName] = useState<string>('');
  const [authStatus, setAuthStatus] = useState<'idle' | 'verified' | 'guest' | 'offline'>('idle');
  const [actionMsg, setActionMsg] = useState<string>('');

  useEffect(() => {
    initTelegramMiniApp();
    const initData = getTelegramInitData();
    const unsafeUser = getTelegramUser();
    if (unsafeUser?.first_name) {
      setVerifiedName(unsafeUser.first_name);
    }

    if (!initData) {
      setAuthStatus('guest');
      return;
    }

    verifyMiniAppAuthApi(initData)
      .then((res) => {
        setAuthStatus('verified');
        setVerifiedName(res.user.first_name || res.user.username || '');
        setAppointments(res.appointments || []);
      })
      .catch((err) => {
        if (err instanceof ApiUnavailableError) {
          setAuthStatus('offline');
        } else {
          setAuthStatus('guest');
        }
      });
  }, []);

  const handleQuickCancel = async (refCode: string) => {
    try {
      const updated = await cancelMiniAppAppointmentApi(refCode, 'Cancelled in Telegram Mini App');
      setAppointments((prev) => prev.map((a) => (a.reference_code === refCode ? updated : a)));
      triggerTelegramHaptic('success');
      setActionMsg(`Cancelled ${refCode}`);
    } catch (err) {
      triggerTelegramHaptic('error');
      setActionMsg(err instanceof Error ? err.message : 'Unable to cancel booking.');
    }
  };

  const handleQuickShiftTomorrow = async (appt: AppointmentDetail) => {
    const dt = new Date(`${appt.appointment_date}T12:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + 1);
    const nextIso = dt.toISOString().slice(0, 10);
    try {
      const updated = await rescheduleMiniAppAppointmentApi(
        appt.reference_code,
        nextIso,
        appt.start_time.slice(0, 5),
      );
      setAppointments((prev) =>
        prev.map((a) => (a.reference_code === appt.reference_code ? updated : a)),
      );
      triggerTelegramHaptic('success');
      setActionMsg(`Moved ${appt.reference_code} to ${nextIso}`);
    } catch (err) {
      triggerTelegramHaptic('error');
      setActionMsg(err instanceof Error ? err.message : 'Unable to reschedule.');
    }
  };

  const tabLabels: Record<MiniTab, string> = {
    book: lang === 'am' ? 'ቀጠሮ' : lang === 'om' ? 'Beellama' : 'Book Visit',
    bookings: lang === 'am' ? 'ቀጠሮዎቼ' : lang === 'om' ? 'Beellama Koo' : 'My Bookings',
  };

  return (
    <div className="min-h-screen bg-[#F3F8FC] text-[#0F2544] pb-20">
      <header className="sticky top-0 z-30 bg-white border-b border-[#DCE7F3] px-4 py-2.5">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ClinicLogo className="h-8 w-auto object-contain shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0F2544] truncate">
                {verifiedName ? `Hello, ${verifiedName}` : CLINIC_INFO.officialNameEn}
              </p>
              <p className="text-[11px] text-[#1172B0] truncate">{CLINIC_INFO.taglineAm}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex rounded-lg border border-[#DCE7F3] bg-[#F3F8FC] p-0.5 text-[11px] font-semibold">
              {(['en', 'am', 'om'] as LangCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onToggleLang(code)}
                  className={`px-2 py-1 rounded-md uppercase cursor-pointer ${
                    lang === code ? 'bg-[#1172B0] text-white' : 'text-[#575758]'
                  }`}
                >
                  {code === 'am' ? 'አማ' : code}
                </button>
              ))}
            </div>
            {onExitMiniApp && (
              <button
                type="button"
                onClick={onExitMiniApp}
                className="text-[11px] font-semibold text-[#1172B0] px-2 py-1 rounded-lg border border-[#DCE7F3] bg-white cursor-pointer"
              >
                Web
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-3.5 py-4 space-y-4">
        <div className="rounded-xl bg-white border border-[#DCE7F3] px-3.5 py-2.5 flex items-center justify-between gap-3">
          <p className="text-[11px] text-[#575758] leading-snug">{t('hero.emergencyNotice')}</p>
          <a
            href={CLINIC_INFO.phones.primaryHref}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#145596] text-white text-[11px] font-semibold whitespace-nowrap tabular-nums"
          >
            <Phone className="w-3 h-3" aria-hidden="true" />
            <span>{t('mobileBar.call')}</span>
          </a>
        </div>

        {tab === 'book' && (
          <BookingWizard lang={lang} source="mini_app" onOpenManage={onOpenManage} compact />
        )}

        {tab === 'bookings' && (
          <section className="bg-white rounded-2xl border border-[#DCE7F3] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#0F2544]">{tabLabels.bookings}</h2>
              <button
                type="button"
                onClick={() => onOpenManage('')}
                className="text-xs font-semibold text-[#1172B0] hover:underline cursor-pointer"
              >
                {t('bookingCard.manageBtn')}
              </button>
            </div>

            {actionMsg && (
              <p className="text-xs text-[#145596] bg-[#EAF3FA] border border-[#DCE7F3] rounded-lg px-3 py-2">
                {actionMsg}
              </p>
            )}

            {appointments.length > 0 ? (
              <ul className="space-y-3">
                {appointments.map((appt) => (
                  <li
                    key={appt.reference_code}
                    className="rounded-xl border border-[#DCE7F3] bg-[#F3F8FC] p-3.5 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#0F2544]">{appt.reference_code}</span>
                      <span className="uppercase font-semibold text-[#1172B0]">{appt.status}</span>
                    </div>
                    {(appt.doctor_name || appt.doctor_name_en) && (
                      <div className="font-medium text-[#0F2544]">
                        {t('bookingCard.assignedDoctorLabel')}:{' '}
                        {lang === 'am'
                          ? appt.doctor_name_am || appt.doctor_name || appt.doctor_name_en
                          : lang === 'om'
                            ? appt.doctor_name_om || appt.doctor_name || appt.doctor_name_en
                            : appt.doctor_name_en || appt.doctor_name}
                      </div>
                    )}
                    <div className="text-[#575758] tabular-nums">
                      {appt.appointment_date} · {appt.start_time.slice(0, 5)} (
                      {lang === 'am'
                        ? appt.ethiopian_date?.display_am
                        : appt.ethiopian_date?.display_en}
                      )
                    </div>
                    {appt.status !== 'cancelled' && appt.status !== 'completed' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleQuickShiftTomorrow(appt)}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-[#DCE7F3] text-[#1172B0] font-semibold cursor-pointer"
                        >
                          +1 Day
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickCancel(appt.reference_code)}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-red-200 text-red-700 font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-xs text-[#575758] space-y-2">
                <p>
                  {authStatus === 'verified'
                    ? 'No bookings linked to your Telegram account yet.'
                    : 'Open this Mini App inside @cosmopolitanmedical to auto-load your bookings, or enter a manage token.'}
                </p>
                <div className="pt-2 flex items-center gap-2 text-[#0F2544]">
                  <MapPin className="w-4 h-4 text-[#1172B0] shrink-0" aria-hidden="true" />
                  <span>{CLINIC_INFO.address[lang]}</span>
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      <nav
        aria-label="Mini App navigation"
        className="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#DCE7F3] px-3 py-2 grid grid-cols-2 gap-2"
      >
        <button
          type="button"
          onClick={() => setTab('book')}
          className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'book' ? 'bg-[#1172B0] text-white' : 'text-[#575758] bg-[#F3F8FC]'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{tabLabels.book}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('bookings')}
          className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'bookings' ? 'bg-[#1172B0] text-white' : 'text-[#575758] bg-[#F3F8FC]'
          }`}
        >
          <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{tabLabels.bookings}</span>
        </button>
      </nav>
    </div>
  );
}
