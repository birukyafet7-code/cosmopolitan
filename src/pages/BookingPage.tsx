import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FlaskConical,
  Phone,
  Send,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Link, useSearchParams} from 'react-router-dom';
import {
  type AppointmentDetail,
  ApiUnavailableError,
  ApiValidationError,
  type AvailabilitySlot,
  type BookableServiceItem,
  createAppointmentApi,
  fetchAvailability,
  fetchBookableCatalog,
} from '../api/clinicApi';
import {
  CLINIC_INFO,
  CORE_SERVICES,
  type LangCode,
  SPECIALIST_CLINICS,
} from '../config/clinic';
import {toEthiopianDate} from '../utils/ethiopianDate';

const FALLBACK_SLOTS: AvailabilitySlot[] = [
  {time: '09:00', available: true, remaining: 4},
  {time: '09:30', available: true, remaining: 4},
  {time: '10:00', available: true, remaining: 4},
  {time: '10:30', available: true, remaining: 4},
  {time: '11:00', available: true, remaining: 4},
  {time: '11:30', available: true, remaining: 4},
  {time: '14:00', available: true, remaining: 4},
  {time: '14:30', available: true, remaining: 4},
  {time: '15:00', available: true, remaining: 4},
  {time: '15:30', available: true, remaining: 4},
  {time: '16:00', available: true, remaining: 4},
];

function getTomorrowIso(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + 1);
  return dt.toISOString().slice(0, 10);
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function isValidEthiopianPhone(raw: string): boolean {
  const cleaned = raw.replace(/[\s()-]/g, '');
  if (!cleaned) return false;
  if (cleaned.startsWith('+251')) {
    const rest = cleaned.slice(4);
    return rest.length === 9 && (rest.startsWith('9') || rest.startsWith('7'));
  }
  if (cleaned.startsWith('251')) {
    const rest = cleaned.slice(3);
    return rest.length === 9 && (rest.startsWith('9') || rest.startsWith('7'));
  }
  if (cleaned.startsWith('0')) {
    const rest = cleaned.slice(1);
    return rest.length === 9 && (rest.startsWith('9') || rest.startsWith('7'));
  }
  return cleaned.length === 9 && (cleaned.startsWith('9') || cleaned.startsWith('7'));
}

function StepBar({step, labels}: {step: number; labels: string[]}) {
  return (
    <div className="mb-8" aria-label="Booking progress">
      <div className="flex items-center justify-between gap-1">
        {labels.map((label, idx) => {
          const num = idx + 1;
          const active = num === step;
          const done = num < step;
          return (
            <div key={label} className="flex-1 flex flex-col items-center relative">
              {idx > 0 && (
                <div
                  className={`hidden sm:block absolute top-4 -left-1/2 w-full h-0.5 transition-colors ${
                    done || active ? 'bg-[#1172B0]' : 'bg-[#DCE7F3]'
                  }`}
                />
              )}
              <div
                className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-colors tabular-nums ${
                  done
                    ? 'bg-[#1172B0] text-white'
                    : active
                      ? 'bg-[#1172B0] text-white ring-4 ring-[#1172B0]/15'
                      : 'bg-[#F4F7FA] border border-[#DCE7F3] text-[#575758]'
                }`}
              >
                {done ? <Check className="w-4 h-4" aria-hidden="true" /> : num}
              </div>
              <span
                className={`text-[11px] sm:text-xs font-medium mt-1.5 text-center leading-tight ${
                  active ? 'text-[#1172B0] font-semibold' : 'text-[#575758]'
                }`}
              >
                {label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface BookingWizardProps {
  lang: LangCode;
  source?: 'website' | 'mini_app';
  onOpenManage?: (token?: string) => void;
  compact?: boolean;
}

export function BookingWizard({
  lang,
  source = 'website',
  onOpenManage,
  compact = false,
}: BookingWizardProps) {
  const {t} = useTranslation();
  const [searchParams] = useSearchParams();

  const initialTypeParam = searchParams.get('type');
  const initialServiceParam = searchParams.get('service');
  const initialSpecialtyParam = searchParams.get('specialty');

  const [step, setStep] = useState(1);
  const [dynamicServices, setDynamicServices] = useState<BookableServiceItem[] | null>(null);

  const [bookingType, setBookingType] = useState<'consultation' | 'lab' | 'visa'>(() => {
    if (initialTypeParam === 'lab' || initialTypeParam === 'visa') return initialTypeParam;
    if (initialServiceParam === 'diagnostic-lab' || initialServiceParam === 'imaging-screening') {
      return 'lab';
    }
    if (initialServiceParam === 'visa-medical') return 'visa';
    return 'consultation';
  });

  const [serviceSlug, setServiceSlug] = useState<string>(() => {
    if (initialServiceParam && CORE_SERVICES.some((s) => s.id === initialServiceParam)) {
      return initialServiceParam;
    }
    if (initialTypeParam === 'lab') return 'diagnostic-lab';
    if (initialTypeParam === 'visa') return 'visa-medical';
    return 'internal-medicine';
  });

  const [specialtySlug, setSpecialtySlug] = useState<string>(() => {
    if (initialSpecialtyParam && SPECIALIST_CLINICS.some((sp) => sp.slug === initialSpecialtyParam)) {
      return initialSpecialtyParam;
    }
    return '';
  });

  const [appointmentDate, setAppointmentDate] = useState<string>(() => getTomorrowIso());
  const [slots, setSlots] = useState<AvailabilitySlot[]>(FALLBACK_SLOTS);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsRefreshTick, setSlotsRefreshTick] = useState(0);
  const [isClosed, setIsClosed] = useState(false);
  const [closedReason, setClosedReason] = useState('');
  const [startTime, setStartTime] = useState('10:00');
  const [ethDateLabel, setEthDateLabel] = useState('');

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [telegramUsername, setTelegramUsername] = useState('');
  const [notes, setNotes] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmed, setConfirmed] = useState<AppointmentDetail | null>(null);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchBookableCatalog()
      .then((catalog) => {
        if (cancelled) return;
        setDynamicServices(catalog.services || []);
      })
      .catch(() => {
        // Offline / static fallback uses CORE_SERVICES
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const bookableServices = useMemo(() => {
    if (dynamicServices !== null) {
      return dynamicServices.map((svc) => ({
        id: svc.slug,
        bookingType: (svc.category === 'visa'
          ? 'visa'
          : svc.category === 'lab' || svc.category === 'imaging'
            ? 'lab'
            : 'consultation') as 'consultation' | 'lab' | 'visa',
        durationMinutes: svc.duration_minutes || 30,
        price: svc.price ?? null,
        title: {
          en: svc.title_en,
          am: svc.title_am || svc.title_en,
          om: svc.title_om || svc.title_en,
        },
        summary: {
          en: svc.summary_en,
          am: svc.summary_am || svc.summary_en,
          om: svc.summary_om || svc.summary_en,
        },
      }));
    }
    return CORE_SERVICES.map((svc) => ({
      id: svc.id,
      bookingType: svc.bookingType,
      durationMinutes: svc.id === 'visa-medical' ? 45 : 30,
      price: null as number | null,
      title: svc.title,
      summary: svc.summary,
    }));
  }, [dynamicServices]);

  useEffect(() => {
    if (dynamicServices === null) return;
    if (bookableServices.length === 0) {
      setServiceSlug('');
      return;
    }
    if (!bookableServices.some((s) => s.id === serviceSlug)) {
      const first = bookableServices[0];
      setServiceSlug(first.id);
      setBookingType(first.bookingType);
      if (first.id !== 'internal-medicine') {
        setSpecialtySlug('');
      }
    }
  }, [dynamicServices, bookableServices, serviceSlug]);

  useEffect(() => {
    if (!serviceSlug) {
      setSlots([]);
      return;
    }
    const localEth = toEthiopianDate(appointmentDate);
    if (localEth) {
      setEthDateLabel(lang === 'am' ? localEth.display_am : localEth.display_en);
    }

    let cancelled = false;
    setSlotsLoading(true);
    setIsClosed(false);
    setClosedReason('');

    fetchAvailability(appointmentDate, {
      serviceSlug,
      specialtySlug: specialtySlug || null,
    })
      .then((res) => {
        if (cancelled) return;
        setIsClosed(res.is_closed);
        setClosedReason(res.closed_reason);
        setSlots(res.slots);
        if (res.ethiopian_date) {
          setEthDateLabel(
            lang === 'am' ? res.ethiopian_date.display_am : res.ethiopian_date.display_en,
          );
        }
        const openFirst = res.slots.find((s) => s.available);
        setStartTime((prev) => {
          if (res.slots.some((s) => s.time === prev && s.available)) return prev;
          return openFirst ? openFirst.time : '';
        });
      })
      .catch(() => {
        if (cancelled) return;
        setSlots(FALLBACK_SLOTS);
      })
      .finally(() => {
        if (!cancelled) setSlotsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [appointmentDate, serviceSlug, specialtySlug, lang, slotsRefreshTick]);

  const stepLabels = [
    t('bookingCard.steps.service'),
    t('bookingCard.steps.datetime'),
    t('bookingCard.steps.details'),
    t('bookingCard.steps.review'),
    t('bookingCard.steps.confirm'),
  ];

  const selectedService = useMemo(
    () =>
      bookableServices.find((s) => s.id === serviceSlug) ||
      bookableServices[0] || {
        id: 'internal-medicine',
        bookingType: 'consultation' as const,
        durationMinutes: 30,
        price: null as number | null,
        title: CORE_SERVICES[1].title,
        summary: CORE_SERVICES[1].summary,
      },
    [bookableServices, serviceSlug],
  );
  const selectedSpecialty = useMemo(
    () => SPECIALIST_CLINICS.find((sp) => sp.slug === specialtySlug) || null,
    [specialtySlug],
  );

  const handleSelectCoreService = (svcId: string) => {
    const svc = bookableServices.find((s) => s.id === svcId);
    setServiceSlug(svcId);
    if (svc) {
      setBookingType(svc.bookingType);
    }
    if (svcId !== 'internal-medicine') {
      setSpecialtySlug('');
    }
  };

  const handleSelectSpecialty = (specSlug: string) => {
    setSpecialtySlug(specSlug);
    if (specSlug) {
      setBookingType('consultation');
      const consultSvc =
        bookableServices.find((s) => s.id === 'internal-medicine') ||
        bookableServices.find((s) => s.bookingType === 'consultation');
      if (consultSvc) {
        setServiceSlug(consultSvc.id);
      }
    }
  };

  const handleContinueFromDetails = () => {
    setErrorMsg('');
    if (fullName.trim().length < 2 || !isValidEthiopianPhone(phone) || !consentGiven) {
      setErrorMsg(t('bookingCard.validationError'));
      return;
    }
    setStep(4);
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    if (fullName.trim().length < 2 || !isValidEthiopianPhone(phone) || !consentGiven) {
      setErrorMsg(t('bookingCard.validationError'));
      setStep(3);
      return;
    }

    setSubmitting(true);
    try {
      const created = await createAppointmentApi({
        booking_type: bookingType,
        service_slug: serviceSlug,
        specialty_slug: specialtySlug || undefined,
        appointment_date: appointmentDate,
        start_time: startTime,
        full_name: fullName.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        telegram_username: telegramUsername.trim() || undefined,
        preferred_language: lang,
        notes: notes.trim() || undefined,
        consent_given: true,
        source,
      });
      setConfirmed(created);
      setOfflineFallback(false);
      setStep(5);
    } catch (err) {
      if (err instanceof ApiUnavailableError) {
        setOfflineFallback(true);
        setStep(5);
      } else if (err instanceof ApiValidationError && err.status === 409) {
        setErrorMsg(t('bookingCard.slotTakenError'));
        setSlotsRefreshTick((n) => n + 1);
        setStep(2);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to submit booking.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const buildTelegramPrefillUrl = () => {
    const label = selectedSpecialty
      ? lang === 'am'
        ? selectedSpecialty.nameAm
        : selectedSpecialty.nameEn
      : selectedService.title[lang];
    const msg = [
      'Hello Cosmopolitan Clinic Reception,',
      `I would like to book: ${label}`,
      `Date: ${appointmentDate} (${ethDateLabel || ''}) at ${startTime}`,
      `Name: ${fullName.trim()}`,
      `Phone: ${phone.trim()}`,
      notes.trim() ? `Notes: ${notes.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    return `${CLINIC_INFO.telegram.url}?text=${encodeURIComponent(msg)}`;
  };

  const resetWizard = () => {
    setStep(1);
    setConfirmed(null);
    setOfflineFallback(false);
    setErrorMsg('');
    setNotes('');
    setConsentGiven(false);
  };

  const copyManageToken = async () => {
    if (!confirmed?.manage_token || typeof navigator === 'undefined') return;
    try {
      await navigator.clipboard.writeText(confirmed.manage_token);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      className={`bg-white rounded-2xl border border-[#DCE7F3] shadow-sm ${
        compact ? 'p-5' : 'p-6 sm:p-8'
      }`}
    >
      <StepBar step={step} labels={stepLabels} />

      {errorMsg && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-800"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* STEP 1: SERVICE & SPECIALTY */}
      {step === 1 && (
        <div className="space-y-6">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#0F2544] mb-1">
              {t('bookingCard.serviceOrSpecialtyLabel')}
            </h2>
            <p className="text-xs sm:text-sm text-[#575758]">
              {t('bookingCard.pricingNotice')} · {CLINIC_INFO.hoursSummary[lang]}
            </p>
          </div>

          {bookableServices.length === 0 ? (
            <div className="rounded-xl bg-[#F4F7FA] border border-[#DCE7F3] p-5 text-sm text-[#0F2544]">
              No clinical services are currently open for online booking. Please call reception at{' '}
              <a href={CLINIC_INFO.phones.primaryHref} className="font-semibold text-[#1172B0]">
                {CLINIC_INFO.phones.primaryDisplay}
              </a>
              .
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {bookableServices.map((svc) => {
                const selected = serviceSlug === svc.id && !specialtySlug;
                const Icon =
                  svc.bookingType === 'lab'
                    ? FlaskConical
                    : svc.bookingType === 'visa'
                      ? ShieldCheck
                      : Stethoscope;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => handleSelectCoreService(svc.id)}
                    className={`rounded-xl border p-4 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-[#1172B0] bg-[#EAF3FA]/60 ring-2 ring-[#1172B0]/20'
                        : 'border-[#DCE7F3] bg-white hover:border-[#1172B0]/45'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-9 h-9 rounded-lg bg-[#EAF3FA] text-[#1172B0] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="flex items-center gap-2">
                        {svc.price != null && (
                          <span className="text-[11px] font-semibold text-[#1172B0] tabular-nums">
                            {Number(svc.price).toLocaleString()} ETB
                          </span>
                        )}
                        {selected && <CheckCircle2 className="w-5 h-5 text-[#1172B0]" />}
                      </div>
                    </div>
                    <h3 className="font-bold text-sm text-[#0F2544] mt-3">{svc.title[lang]}</h3>
                    <p className="text-xs text-[#575758] mt-1 line-clamp-2">{svc.summary[lang]}</p>
                  </button>
                );
              })}
            </div>
          )}

          <div className="pt-2 border-t border-[#DCE7F3]">
            <label
              htmlFor="booking-specialty-select"
              className="block text-xs font-semibold text-[#0F2544] mb-2"
            >
              {t('specialists.sectionTitle')} (optional)
            </label>
            <select
              id="booking-specialty-select"
              value={specialtySlug}
              onChange={(e) => handleSelectSpecialty(e.target.value)}
              className="w-full rounded-xl border border-[#DCE7F3] bg-white px-3.5 py-2.5 text-sm text-[#0F2544]"
            >
              <option value="">— {selectedService.title[lang]} (General) —</option>
              {SPECIALIST_CLINICS.map((sp) => (
                <option key={sp.slug} value={sp.slug}>
                  {lang === 'am' ? sp.nameAm : lang === 'om' ? sp.nameOm : sp.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <Link
              to="/manage-booking"
              className="text-xs font-medium text-[#1172B0] hover:underline"
            >
              {t('bookingCard.manageExistingLink')}
            </Link>
            <button
              type="button"
              disabled={!serviceSlug || bookableServices.length === 0}
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              <span>{t('bookingCard.nextBtn')}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: DATE, ETHIOPIAN CALENDAR & OPEN SLOTS */}
      {step === 2 && (
        <div className="space-y-6">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#0F2544]">
              {t('bookingCard.preferredDateLabel')} & {t('bookingCard.preferredTimeLabel')}
            </h2>
            <p className="text-xs text-[#575758] mt-1">
              Addis Ababa (EAT) · {ethDateLabel || 'Ethiopian Calendar'}
            </p>
          </div>

          <div>
            <label
              htmlFor="booking-date-input"
              className="block text-xs font-semibold text-[#0F2544] mb-1.5"
            >
              {t('bookingCard.preferredDateLabel')}
            </label>
            <input
              id="booking-date-input"
              type="date"
              min={getTodayIso()}
              value={appointmentDate}
              onChange={(e) => {
                setErrorMsg('');
                setAppointmentDate(e.target.value);
              }}
              className="w-full sm:max-w-xs rounded-xl border border-[#DCE7F3] px-3.5 py-2.5 text-sm text-[#0F2544] tabular-nums"
            />
            {ethDateLabel && (
              <p className="text-xs text-[#1172B0] font-medium mt-1.5">{ethDateLabel}</p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#0F2544]">
                {t('bookingCard.preferredTimeLabel')}
              </span>
              {slotsLoading && (
                <span className="text-xs text-[#575758]">{t('bookingCard.slotsLoading')}</span>
              )}
            </div>

            {isClosed || slots.length === 0 ? (
              <div className="rounded-xl bg-[#F4F7FA] border border-[#DCE7F3] p-4 text-xs sm:text-sm text-[#0F2544]">
                {closedReason || t('bookingCard.closedSlotNotice')}
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                {slots.map((slot) => {
                  const active = startTime === slot.time && slot.available;
                  return (
                    <button
                      key={slot.time}
                      type="button"
                      disabled={!slot.available}
                      title={!slot.available ? 'Unavailable' : undefined}
                      onClick={() => {
                        setErrorMsg('');
                        setStartTime(slot.time);
                      }}
                      className={`py-2.5 px-2 rounded-xl border text-xs font-semibold tabular-nums transition-all cursor-pointer disabled:opacity-40 disabled:bg-[#F4F7FA] disabled:line-through disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[#1172B0] border-[#1172B0] text-white'
                          : 'bg-white border-[#DCE7F3] text-[#0F2544] hover:border-[#1172B0]'
                      }`}
                    >
                      {slot.time}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#DCE7F3] text-sm font-semibold text-[#575758] hover:text-[#0F2544] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>{t('bookingCard.backBtn')}</span>
            </button>
            <button
              type="button"
              disabled={isClosed || !slots.some((s) => s.time === startTime && s.available)}
              onClick={() => {
                setErrorMsg('');
                setStep(3);
              }}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              <span>{t('bookingCard.nextBtn')}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: PATIENT DETAILS */}
      {step === 3 && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#0F2544]">
              {t('bookingCard.steps.details')}
            </h2>
            <p className="text-xs text-[#575758] mt-1">{t('bookingCard.subtitle')}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="booking-fullname"
                className="block text-xs font-semibold text-[#0F2544] mb-1.5"
              >
                {t('bookingCard.fullNameLabel')} *
              </label>
              <input
                id="booking-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={t('bookingCard.fullNamePlaceholder')}
                className="w-full rounded-xl border border-[#DCE7F3] px-3.5 py-2.5 text-sm text-[#0F2544]"
              />
            </div>

            <div>
              <label
                htmlFor="booking-phone"
                className="block text-xs font-semibold text-[#0F2544] mb-1.5"
              >
                {t('bookingCard.phoneLabel')} *
              </label>
              <input
                id="booking-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={t('bookingCard.phonePlaceholder')}
                className="w-full rounded-xl border border-[#DCE7F3] px-3.5 py-2.5 text-sm text-[#0F2544] tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="booking-telegram"
                className="block text-xs font-semibold text-[#0F2544] mb-1.5"
              >
                {t('bookingCard.telegramLabel')}
              </label>
              <input
                id="booking-telegram"
                type="text"
                value={telegramUsername}
                onChange={(e) => setTelegramUsername(e.target.value)}
                placeholder={t('bookingCard.telegramPlaceholder')}
                className="w-full rounded-xl border border-[#DCE7F3] px-3.5 py-2.5 text-sm text-[#0F2544]"
              />
            </div>

            <div>
              <label
                htmlFor="booking-email"
                className="block text-xs font-semibold text-[#0F2544] mb-1.5"
              >
                {t('bookingCard.emailLabel')}
              </label>
              <input
                id="booking-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('bookingCard.emailPlaceholder')}
                className="w-full rounded-xl border border-[#DCE7F3] px-3.5 py-2.5 text-sm text-[#0F2544]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="booking-notes"
              className="block text-xs font-semibold text-[#0F2544] mb-1.5"
            >
              {t('bookingCard.notesLabel')}
            </label>
            <textarea
              id="booking-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('bookingCard.notesPlaceholder')}
              className="w-full rounded-xl border border-[#DCE7F3] px-3.5 py-2.5 text-sm text-[#0F2544]"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#575758] cursor-pointer">
            <input
              type="checkbox"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="mt-0.5 rounded border-[#DCE7F3] text-[#1172B0]"
            />
            <span>{t('bookingCard.consentLabel')}</span>
          </label>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#DCE7F3] text-sm font-semibold text-[#575758] hover:text-[#0F2544] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>{t('bookingCard.backBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handleContinueFromDetails}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold cursor-pointer"
            >
              <span>{t('bookingCard.nextBtn')}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: REVIEW & SUBMIT */}
      {step === 4 && (
        <div className="space-y-6">
          <h2 className="text-lg sm:text-xl font-bold text-[#0F2544]">
            {t('bookingCard.steps.review')}
          </h2>

          <div className="rounded-xl bg-[#F4F7FA] border border-[#DCE7F3] p-5 space-y-3 text-sm tabular-nums">
            <div className="flex justify-between gap-4">
              <span className="text-[#575758]">{t('bookingCard.serviceOrSpecialtyLabel')}</span>
              <span className="font-semibold text-[#0F2544] text-right">
                {selectedSpecialty
                  ? lang === 'am'
                    ? selectedSpecialty.nameAm
                    : selectedSpecialty.nameEn
                  : selectedService.title[lang]}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#575758]">{t('bookingCard.preferredDateLabel')}</span>
              <span className="font-semibold text-[#0F2544] text-right">
                {appointmentDate} ({ethDateLabel})
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#575758]">{t('bookingCard.preferredTimeLabel')}</span>
              <span className="font-semibold text-[#0F2544]">{startTime} EAT</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#575758]">{t('bookingCard.fullNameLabel')}</span>
              <span className="font-semibold text-[#0F2544]">{fullName}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#575758]">{t('bookingCard.phoneLabel')}</span>
              <span className="font-semibold text-[#0F2544]">{phone}</span>
            </div>
            <div className="pt-2 border-t border-[#DCE7F3] flex justify-between gap-4 text-xs">
              <span className="text-[#575758]">Pricing</span>
              <span className="font-semibold text-[#1172B0]">
                {selectedService.price != null
                  ? `${Number(selectedService.price).toLocaleString()} ETB`
                  : t('bookingCard.pricingNotice')}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#DCE7F3] text-sm font-semibold text-[#575758] hover:text-[#0F2544] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>{t('bookingCard.backBtn')}</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>
                {submitting ? t('bookingCard.submittingBtn') : t('bookingCard.submitBtn')}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: CONFIRMED OR OFFLINE TELEGRAM FALLBACK */}
      {step === 5 && confirmed && (
        <div className="space-y-6">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-full bg-[#EAF3FA] text-[#1172B0] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#0F2544]">{t('bookingCard.confirmedTitle')}</h2>
              <p className="text-sm text-[#575758] mt-1">
                {t('bookingCard.confirmedBody', {
                  ref: confirmed.reference_code,
                  name: confirmed.patient_name,
                })}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#F4F7FA] border border-[#DCE7F3] p-5 space-y-2.5 text-sm tabular-nums">
            <div className="flex justify-between gap-4">
              <span className="text-[#575758]">Reference Code</span>
              <span className="font-bold text-[#0F2544]">{confirmed.reference_code}</span>
            </div>
            {(confirmed.doctor_name || confirmed.doctor_name_en) && (
              <div className="flex justify-between gap-4">
                <span className="text-[#575758]">{t('bookingCard.assignedDoctorLabel')}</span>
                <span className="font-semibold text-[#0F2544] text-right">
                  {lang === 'am'
                    ? confirmed.doctor_name_am || confirmed.doctor_name || confirmed.doctor_name_en
                    : lang === 'om'
                      ? confirmed.doctor_name_om || confirmed.doctor_name || confirmed.doctor_name_en
                      : confirmed.doctor_name_en || confirmed.doctor_name}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <span className="text-[#575758]">{t('bookingCard.visitWindowLabel')}</span>
              <span className="font-semibold text-[#0F2544] text-right">
                {confirmed.appointment_date} · {confirmed.start_time.slice(0, 5)} (
                {lang === 'am'
                  ? confirmed.ethiopian_date?.display_am
                  : confirmed.ethiopian_date?.display_en}
                )
              </span>
            </div>
            {confirmed.manage_token && (
              <div className="pt-2 border-t border-[#DCE7F3]">
                <p className="text-xs text-[#575758] mb-1.5">{t('bookingCard.manageTokenLabel')}</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 bg-white border border-[#DCE7F3] rounded-lg px-3 py-2 text-xs text-[#0F2544] break-all">
                    {confirmed.manage_token}
                  </code>
                  <button
                    type="button"
                    onClick={copyManageToken}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#DCE7F3] bg-white text-xs font-semibold text-[#1172B0] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copiedToken ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {onOpenManage ? (
              <button
                type="button"
                onClick={() => onOpenManage(confirmed.manage_token || '')}
                className="px-5 py-2.5 rounded-xl bg-[#1172B0] text-white text-sm font-semibold cursor-pointer"
              >
                {t('bookingCard.manageBtn')}
              </button>
            ) : (
              <Link
                to={`/manage-booking${
                  confirmed.manage_token ? `?token=${encodeURIComponent(confirmed.manage_token)}` : ''
                }`}
                className="px-5 py-2.5 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold"
              >
                {t('bookingCard.manageBtn')}
              </Link>
            )}
            {source !== 'mini_app' && (
              <a
                href={`${CLINIC_INFO.telegram.url}?start=${encodeURIComponent(confirmed.reference_code)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#1172B0] text-[#1172B0] hover:bg-[#EAF3FA] text-sm font-semibold"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>
                  {lang === 'am'
                    ? `በቴሌግራም ማረጋገጫ ያግኙ (${CLINIC_INFO.telegram.handle})`
                    : lang === 'om'
                      ? `Mirkaneessa Telegram (${CLINIC_INFO.telegram.handle})`
                      : confirmed.telegram_linked
                        ? `Open on Telegram (${CLINIC_INFO.telegram.handle})`
                        : `Get Telegram Updates (${CLINIC_INFO.telegram.handle})`}
                </span>
              </a>
            )}
            <button
              type="button"
              onClick={resetWizard}
              className="px-5 py-2.5 rounded-xl border border-[#DCE7F3] text-sm font-semibold text-[#575758] hover:text-[#0F2544] cursor-pointer"
            >
              {t('bookingCard.resetBtn')}
            </button>
          </div>
        </div>
      )}

      {step === 5 && offlineFallback && (
        <div className="space-y-5">
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-[#0F2544]">{t('bookingCard.offlineTitle')}</h2>
            <p className="text-sm text-[#575758] leading-relaxed">{t('bookingCard.offlineBody')}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              href={buildTelegramPrefillUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>{t('bookingCard.sendToTelegramBtn')}</span>
            </a>
            <a
              href={CLINIC_INFO.phones.primaryHref}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#1172B0] text-[#1172B0] text-sm font-semibold tabular-nums"
            >
              <Phone className="w-4 h-4" aria-hidden="true" />
              <span>{CLINIC_INFO.phones.primaryDisplay}</span>
            </a>
            <button
              type="button"
              onClick={resetWizard}
              className="px-4 py-3 rounded-xl border border-[#DCE7F3] text-sm font-semibold text-[#575758] cursor-pointer"
            >
              {t('bookingCard.resetBtn')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function BookingPage({lang}: {lang: LangCode}) {
  const {t} = useTranslation();

  return (
    <div className="bg-[#F4F7FA] min-h-[75vh] py-12 sm:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl sm:text-4xl font-bold text-[#0F2544] tracking-tight">
              {t('bookingCard.title')}
            </h1>
            <p className="text-sm sm:text-base text-[#575758] mt-1.5">{t('bookingCard.subtitle')}</p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#575758]">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#1172B0]" aria-hidden="true" />
              24/7 Clinic
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#1172B0]" aria-hidden="true" />
              Ethiopian Calendar
            </span>
          </div>
        </div>

        <BookingWizard lang={lang} />

        <p className="text-xs text-[#575758] mt-6 text-center">{t('hero.emergencyNotice')}</p>
      </div>
    </div>
  );
}
