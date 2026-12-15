import {Calendar, CheckCircle2, X} from 'lucide-react';
import {type FormEvent, useEffect, useState} from 'react';
import {
  type AppointmentDetail,
  ApiUnavailableError,
  ApiValidationError,
  type AvailabilitySlot,
  cancelAppointmentApi,
  fetchAvailability,
  getManageAppointmentApi,
  rescheduleAppointmentApi,
} from '../api/clinicApi';
import type {LangCode} from '../config/clinic';

interface ManageAppointmentModalProps {
  open: boolean;
  initialToken: string;
  lang: LangCode;
  onClose: () => void;
}

export function ManageAppointmentModal({
  open,
  initialToken,
  lang,
  onClose,
}: ManageAppointmentModalProps) {
  const [token, setToken] = useState(initialToken);
  const [appointment, setAppointment] = useState<AppointmentDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('10:30');
  const [slotsRefreshTick, setSlotsRefreshTick] = useState(0);
  const [availabilitySlots, setAvailabilitySlots] = useState<AvailabilitySlot[]>([
    {time: '09:00', available: true, remaining: 1},
    {time: '10:30', available: true, remaining: 1},
    {time: '11:30', available: true, remaining: 1},
    {time: '14:00', available: true, remaining: 1},
  ]);
  const [cancelReason, setCancelReason] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    setToken(initialToken);
    setAppointment(null);
    setError('');
    setStatusMessage('');
  }, [initialToken, open]);

  useEffect(() => {
    if (!open || !initialToken) return;
    setLoading(true);
    getManageAppointmentApi(initialToken)
      .then((data) => {
        setAppointment(data);
        setNewDate(data.appointment_date);
        setNewTime(data.start_time.slice(0, 5));
      })
      .catch((err) => {
        if (err instanceof ApiUnavailableError) {
          setError(
            lang === 'am'
              ? 'የቀጠሮ አገልግሎቱ በዚህ ቅድመ-እይታ አካባቢ ስላልተገናኘ ቀጠሮ ለማስተካከል በ+251 91 127 7655 ይደውሉ።'
              : lang === 'om'
                ? 'Tajaajilli beellamaa naannoo kanatti waan hin banamneef +251 91 127 7655 irratti bilbilaa.'
                : 'Booking API is offline in static preview. Call +251 91 127 7655 or @cosmopolitanmedical to manage your booking.',
          );
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load booking.');
        }
      })
      .finally(() => setLoading(false));
  }, [open, initialToken, lang]);

  useEffect(() => {
    if (!newDate || !open || !appointment) return;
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
        // Keep default slots when offline
      });
  }, [newDate, open, appointment, slotsRefreshTick]);

  if (!open) return null;

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    if (!token.trim()) return;
    setLoading(true);
    setError('');
    setStatusMessage('');
    try {
      const data = await getManageAppointmentApi(token.trim());
      setAppointment(data);
      setNewDate(data.appointment_date);
      setNewTime(data.start_time.slice(0, 5));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking token not found.');
    } finally {
      setLoading(false);
    }
  };

  const handleReschedule = async () => {
    if (!token.trim() || !newDate || !newTime) return;
    setLoading(true);
    setError('');
    try {
      const updated = await rescheduleAppointmentApi({token: token.trim()}, newDate, newTime);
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
        setError(
          lang === 'am'
            ? 'ይህ ሰዓት አሁን ተይዟል። እባክዎ ሌላ ክፍት ሰዓት ይምረጡ።'
            : lang === 'om'
              ? 'Sa’aatiin kun amma qabameera. Maaloo sa’aatii banaa biraa filadhaa.'
              : 'That time was just taken. Please pick another available time.',
        );
        setSlotsRefreshTick((n) => n + 1);
      } else {
        setError(err instanceof Error ? err.message : 'Could not reschedule.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!token.trim()) return;
    setLoading(true);
    setError('');
    try {
      const updated = await cancelAppointmentApi({token: token.trim()}, cancelReason);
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

  const title =
    lang === 'am'
      ? 'ቀጠሮዎን ያስተዳድሩ'
      : lang === 'om'
        ? 'Beellama Keessan Bulchaa'
        : 'Manage Your Appointment';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-booking-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B2240]/60 backdrop-blur-xs"
    >
      <div className="bg-white rounded-2xl border border-[#DCE7F3] max-w-lg w-full p-6 sm:p-7 shadow-xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#DCE7F3]">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-[#1172B0]" aria-hidden="true" />
            <h2 id="manage-booking-title" className="text-lg font-bold text-[#0F2544]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-[#575758] hover:bg-[#F3F8FC] hover:text-[#1172B0] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {!appointment && (
            <form onSubmit={handleLookup} className="space-y-3">
              <label
                htmlFor="manage-token-input"
                className="block text-xs font-medium text-[#575758]"
              >
                {lang === 'am'
                  ? 'የቀጠሮ ማስተካከያ ኮድ (Token)'
                  : lang === 'om'
                    ? 'Koodii bulchiinsa beellamaa (Token)'
                    : 'Booking Management Token'}
              </label>
              <div className="flex gap-2">
                <input
                  id="manage-token-input"
                  type="text"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste manage token..."
                  className="flex-1 rounded-lg border border-[#DCE7F3] px-3 py-2 text-sm text-[#0F2544]"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 rounded-lg bg-[#1172B0] hover:bg-[#0D5D91] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {loading ? '...' : 'Load'}
                </button>
              </div>
            </form>
          )}

          {error && (
            <p
              role="alert"
              className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
            >
              {error}
            </p>
          )}

          {statusMessage && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#145596] bg-[#EAF3FA] border border-[#DCE7F3] rounded-lg px-3 py-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          {appointment && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#F3F8FC] border border-[#DCE7F3] p-4 text-xs space-y-1.5 tabular-nums">
                <div className="flex justify-between gap-3">
                  <span className="text-[#575758]">Reference:</span>
                  <span className="font-bold text-[#0F2544]">{appointment.reference_code}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#575758]">Status:</span>
                  <span className="font-semibold uppercase text-[#1172B0]">
                    {appointment.status}
                  </span>
                </div>
                {(appointment.doctor_name || appointment.doctor_name_en) && (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#575758]">
                      {lang === 'am'
                        ? 'የተመደበ ሀኪም:'
                        : lang === 'om'
                          ? 'Hakiima Ramadame:'
                          : 'Assigned Doctor:'}
                    </span>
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
                <div className="flex justify-between gap-3">
                  <span className="text-[#575758]">
                    {lang === 'am'
                      ? 'ቀን እና ሰዓት:'
                      : lang === 'om'
                        ? 'Guyyaa fi Sa’aatii:'
                        : 'Date & Time:'}
                  </span>
                  <span className="text-[#0F2544] text-right">
                    {appointment.appointment_date} · {appointment.start_time.slice(0, 5)} (
                    {lang === 'am'
                      ? appointment.ethiopian_date?.display_am
                      : appointment.ethiopian_date?.display_en}
                    )
                  </span>
                </div>
              </div>

              {appointment.status !== 'cancelled' && appointment.status !== 'completed' && (
                <>
                  <div className="space-y-2.5 pt-2 border-t border-[#DCE7F3]">
                    <h3 className="text-xs font-bold text-[#0F2544]">
                      {lang === 'am'
                        ? 'ቀን እና ሰዓት ቀይር'
                        : lang === 'om'
                          ? 'Guyyaa fi Sa’aatii Jijjiiri'
                          : 'Reschedule Visit'}
                    </h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="date"
                        value={newDate}
                        onChange={(e) => setNewDate(e.target.value)}
                        className="rounded-lg border border-[#DCE7F3] px-3 py-2 text-sm tabular-nums"
                      />
                      <select
                        value={newTime}
                        onChange={(e) => setNewTime(e.target.value)}
                        className="rounded-lg border border-[#DCE7F3] px-3 py-2 text-sm tabular-nums bg-white"
                      >
                        {availabilitySlots.map((slot) => (
                          <option key={slot.time} value={slot.time} disabled={!slot.available}>
                            {slot.time}
                            {!slot.available ? ' (Full)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={handleReschedule}
                      disabled={loading || !newTime}
                      className="w-full py-2 px-4 rounded-lg bg-[#1172B0] hover:bg-[#0D5D91] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {lang === 'am'
                        ? 'አዲሱን ሰዓት አረጋግጥ'
                        : lang === 'om'
                          ? 'Sa’aatii Haaraa Mirkaneessi'
                          : 'Save New Date & Time'}
                    </button>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-[#DCE7F3]">
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder={
                        lang === 'am'
                          ? 'የመሰረዝ ምክንያት (አማራጭ)'
                          : 'Cancellation reason (optional)'
                      }
                      className="w-full rounded-lg border border-[#DCE7F3] px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleCancel}
                      disabled={loading}
                      className="w-full py-2 px-4 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {lang === 'am'
                        ? 'ቀጠሮውን ሰርዝ'
                        : lang === 'om'
                          ? 'Beellama Haqi'
                          : 'Cancel Appointment'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
