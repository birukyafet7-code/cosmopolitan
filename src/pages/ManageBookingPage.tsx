import {AlertCircle, Calendar, CheckCircle2, Search} from 'lucide-react';
import {type FormEvent, useEffect, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Link, useSearchParams} from 'react-router-dom';
import {
  type AppointmentDetail,
  ApiUnavailableError,
  ApiValidationError,
  type AvailabilitySlot,
  cancelAppointmentApi,
  fetchAvailability,
  getManageAppointmentApi,
  lookupManageAppointmentApi,
  rescheduleAppointmentApi,
} from '../api/clinicApi';
import {CLINIC_INFO, type LangCode} from '../config/clinic';

export function ManageBookingPage({lang}: {lang: LangCode}) {
  const {t} = useTranslation();
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token') || '';

  const [lookupMode, setLookupMode] = useState<'ref' | 'token'>(initialToken ? 'token' : 'ref');
  const [token, setToken] = useState(initialToken);
  const [refCode, setRefCode] = useState('');
  const [phone, setPhone] = useState('');

  const [appointment, setAppointment] = useState<AppointmentDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('10:00');
  const [slotsRefreshTick, setSlotsRefreshTick] = useState(0);
  const [availabilitySlots, setAvailabilitySlots] = useState<AvailabilitySlot[]>([
    {time: '09:00', available: true, remaining: 1},
    {time: '10:00', available: true, remaining: 1},
    {time: '10:30', available: true, remaining: 1},
    {time: '11:30', available: true, remaining: 1},
    {time: '14:00', available: true, remaining: 1},
    {time: '15:00', available: true, remaining: 1},
  ]);
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (!initialToken) return;
    setLoading(true);
    getManageAppointmentApi(initialToken)
      .then((data) => {
        setAppointment(data);
        setNewDate(data.appointment_date);
        setNewTime(data.start_time.slice(0, 5));
      })
      .catch((err) => {
        setError(
          err instanceof ApiUnavailableError
            ? `API offline. Call ${CLINIC_INFO.phones.primaryDisplay} to manage your booking.`
            : err instanceof Error
              ? err.message
              : 'Unable to load booking.',
        );
      })
      .finally(() => setLoading(false));
  }, [initialToken]);

  useEffect(() => {
    if (!newDate || !appointment) return;
    fetchAvailability(newDate, {
      serviceSlug: appointment.service_slug,
      specialtySlug: appointment.specialty_slug,
    })
      .then((res) => {
        setAvailabilitySlots(res.slots);
        const firstOpen = res.slots.find((s) => s.available);
        setNewTime((prev) => {
          if (res.slots.some((s) => s.time === prev && s.available)) return prev;
          return firstOpen ? firstOpen.time : '';
        });
      })
      .catch(() => {
        // Keep fallback slots
      });
  }, [newDate, appointment, slotsRefreshTick]);

  const authCriteria = () =>
    lookupMode === 'token' && token.trim()
      ? {token: token.trim()}
      : {
          ref: appointment?.reference_code || refCode.trim(),
          phone: phone.trim() || appointment?.patient_phone || '',
        };

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');
    setLoading(true);
    try {
      const data =
        lookupMode === 'token'
          ? await getManageAppointmentApi(token.trim())
          : await lookupManageAppointmentApi(refCode.trim(), phone.trim());
      setAppointment(data);
      setNewDate(data.appointment_date);
      setNewTime(data.start_time.slice(0, 5));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Appointment not found.');
    } finally {
      setLoading(false);
    }
  };

  const handleReschedule = async () => {
    if (!appointment || !newDate || !newTime) return;
    setLoading(true);
    setError('');
    setStatusMessage('');
    try {
      const updated = await rescheduleAppointmentApi(authCriteria(), newDate, newTime);
      setAppointment(updated);
      setStatusMessage(
        lang === 'am'
          ? 'ቀጠሮዎ በተሳካ ሁኔታ ተቀይሯል።'
          : lang === 'om'
            ? 'Beellamni keessan milkaa’inaan jijjiirameera.'
            : 'Appointment rescheduled successfully.',
      );
    } catch (err) {
      if (err instanceof ApiValidationError && err.status === 409) {
        setError(t('bookingCard.slotTakenError'));
        setSlotsRefreshTick((n) => n + 1);
      } else {
        setError(err instanceof Error ? err.message : 'Could not reschedule.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!appointment) return;
    setLoading(true);
    setError('');
    setStatusMessage('');
    try {
      const updated = await cancelAppointmentApi(authCriteria(), cancelReason);
      setAppointment(updated);
      setStatusMessage(
        lang === 'am'
          ? 'ቀጠሮው ተሰርዟል።'
          : lang === 'om'
            ? 'Beellamni haqameera.'
            : 'Appointment cancelled.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[#F4F7FA] min-h-[75vh] py-12 sm:py-16">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-[#0F2544] tracking-tight">
            {t('nav.manageBooking')}
          </h1>
          <p className="text-sm text-[#575758] mt-1.5">
            Look up your appointment using your reference code & phone number, or your self-service
            manage token.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE7F3] p-6 sm:p-8 shadow-sm space-y-6">
          {!appointment && (
            <>
              <div className="inline-flex rounded-xl border border-[#DCE7F3] bg-[#F4F7FA] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setLookupMode('ref')}
                  className={`px-3.5 py-1.5 rounded-lg cursor-pointer ${
                    lookupMode === 'ref' ? 'bg-[#1172B0] text-white' : 'text-[#575758]'
                  }`}
                >
                  Reference + Phone
                </button>
                <button
                  type="button"
                  onClick={() => setLookupMode('token')}
                  className={`px-3.5 py-1.5 rounded-lg cursor-pointer ${
                    lookupMode === 'token' ? 'bg-[#1172B0] text-white' : 'text-[#575758]'
                  }`}
                >
                  Manage Token
                </button>
              </div>

              <form onSubmit={handleLookup} className="space-y-4">
                {lookupMode === 'ref' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="manage-ref"
                        className="block text-xs font-semibold text-[#0F2544] mb-1.5"
                      >
                        Reference Code
                      </label>
                      <input
                        id="manage-ref"
                        type="text"
                        required
                        value={refCode}
                        onChange={(e) => setRefCode(e.target.value)}
                        placeholder="CSMC-20261215-XXXX"
                        className="w-full rounded-xl border border-[#DCE7F3] px-3.5 py-2.5 text-sm uppercase tabular-nums"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="manage-phone"
                        className="block text-xs font-semibold text-[#0F2544] mb-1.5"
                      >
                        Phone Number
                      </label>
                      <input
                        id="manage-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+251 91 ..."
                        className="w-full rounded-xl border border-[#DCE7F3] px-3.5 py-2.5 text-sm tabular-nums"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="manage-token"
                      className="block text-xs font-semibold text-[#0F2544] mb-1.5"
                    >
                      Self-Service Manage Token
                    </label>
                    <input
                      id="manage-token"
                      type="text"
                      required
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                      placeholder="Paste your booking token..."
                      className="w-full rounded-xl border border-[#DCE7F3] px-3.5 py-2.5 text-sm"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  <span>{loading ? 'Searching...' : 'Find Appointment'}</span>
                </button>
              </form>
            </>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {statusMessage && (
            <div className="flex items-center gap-2 rounded-xl bg-[#EAF3FA] border border-[#DCE7F3] px-4 py-3 text-xs sm:text-sm font-medium text-[#145596]">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          {appointment && (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4 border-b border-[#DCE7F3] pb-4">
                <div className="flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-[#1172B0]" aria-hidden="true" />
                  <h2 className="text-lg font-bold text-[#0F2544]">{appointment.reference_code}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAppointment(null);
                    setStatusMessage('');
                    setError('');
                  }}
                  className="text-xs font-semibold text-[#1172B0] hover:underline cursor-pointer"
                >
                  Look up another
                </button>
              </div>

              <div className="rounded-xl bg-[#F4F7FA] border border-[#DCE7F3] p-4 space-y-2 text-sm tabular-nums">
                <div className="flex justify-between gap-4">
                  <span className="text-[#575758]">
                    {lang === 'am' ? 'ታካሚ' : lang === 'om' ? 'Dhukkubsataa' : 'Patient'}
                  </span>
                  <span className="font-semibold text-[#0F2544]">{appointment.patient_name}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#575758]">
                    {lang === 'am' ? 'ሁኔታ' : lang === 'om' ? 'Haala' : 'Status'}
                  </span>
                  <span className="font-bold uppercase text-[#1172B0]">{appointment.status}</span>
                </div>
                {(appointment.doctor_name || appointment.doctor_name_en) && (
                  <div className="flex justify-between gap-4">
                    <span className="text-[#575758]">{t('bookingCard.assignedDoctorLabel')}</span>
                    <span className="font-semibold text-[#0F2544] text-right">
                      {lang === 'am'
                        ? appointment.doctor_name_am ||
                          appointment.doctor_name ||
                          appointment.doctor_name_en
                        : lang === 'om'
                          ? appointment.doctor_name_om ||
                            appointment.doctor_name ||
                            appointment.doctor_name_en
                          : appointment.doctor_name_en || appointment.doctor_name}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-4">
                  <span className="text-[#575758]">{t('bookingCard.visitWindowLabel')}</span>
                  <span className="font-semibold text-[#0F2544] text-right">
                    {appointment.appointment_date} · {appointment.start_time.slice(0, 5)} (
                    {lang === 'am'
                      ? appointment.ethiopian_date?.display_am
                      : appointment.ethiopian_date?.display_en}
                    )
                  </span>
                </div>
              </div>

              {appointment.status !== 'cancelled' && appointment.status !== 'completed' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-[#0F2544]">
                      {lang === 'am'
                        ? 'ቀን እና ሰዓት ቀይር'
                        : lang === 'om'
                          ? 'Guyyaa fi Sa’aatii Jijjiiri'
                          : 'Reschedule Visit'}
                    </h3>
                    <input
                      type="date"
                      value={newDate}
                      onChange={(e) => setNewDate(e.target.value)}
                      className="w-full rounded-xl border border-[#DCE7F3] px-3 py-2 text-sm tabular-nums"
                    />
                    <select
                      value={newTime}
                      onChange={(e) => setNewTime(e.target.value)}
                      className="w-full rounded-xl border border-[#DCE7F3] px-3 py-2 text-sm tabular-nums bg-white"
                    >
                      {availabilitySlots.length === 0 && (
                        <option value="">
                          {lang === 'am'
                            ? 'ክፍት ሰዓት የለም'
                            : lang === 'om'
                              ? 'Sa’aatiin banaa hin jiru'
                              : 'No open times'}
                        </option>
                      )}
                      {availabilitySlots.map((slot) => (
                        <option key={slot.time} value={slot.time} disabled={!slot.available}>
                          {slot.time}
                          {!slot.available
                            ? lang === 'am'
                              ? ' (ተይዟል)'
                              : lang === 'om'
                                ? ' (Qabame)'
                                : ' (Full)'
                            : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleReschedule}
                      disabled={loading || !newTime}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {lang === 'am'
                        ? 'አዲሱን ሰዓት አረጋግጥ'
                        : lang === 'om'
                          ? 'Sa’aatii Haaraa Mirkaneessi'
                          : 'Save New Date & Time'}
                    </button>
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-[#0F2544]">Cancel Appointment</h3>
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Cancellation reason (optional)"
                      className="w-full rounded-xl border border-[#DCE7F3] px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={handleCancel}
                      disabled={loading}
                      className="w-full py-2.5 px-4 rounded-xl border border-red-300 text-red-700 hover:bg-red-50 text-sm font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {t('bookingCard.manageBtn').includes('/') ? 'Cancel Appointment' : 'Cancel'}
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-[#DCE7F3] text-xs text-[#575758]">
                Need reception assistance? Call{' '}
                <a href={CLINIC_INFO.phones.primaryHref} className="text-[#1172B0] font-semibold">
                  {CLINIC_INFO.phones.primaryDisplay}
                </a>{' '}
                or{' '}
                <Link to="/booking" className="text-[#1172B0] font-semibold hover:underline">
                  book a new visit
                </Link>
                .
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
