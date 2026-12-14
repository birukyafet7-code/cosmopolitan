import {MapPin} from 'lucide-react';
import {useState} from 'react';
import {useTranslation} from 'react-i18next';
import {CLINIC_INFO, type LangCode} from '../config/clinic';

export function LocationSection({lang}: {lang: LangCode}) {
  const {t} = useTranslation();
  const [mapLoaded, setMapLoaded] = useState(false);
  const [message, setMessage] = useState('');

  const mapQuery = encodeURIComponent(
    `${CLINIC_INFO.address.plusCode}, Addis Ababa, Ethiopia`,
  );
  const googleMapsExternalUrl = `https://www.google.com/maps/search/?api=1&query=${mapQuery}`;
  const googleMapsEmbedUrl = `https://www.google.com/maps?q=${CLINIC_INFO.address.geo.lat},${CLINIC_INFO.address.geo.lng}&z=16&output=embed`;

  const inquiryBody = message.trim() || 'Hello Cosmopolitan Clinic, I have a question.';
  const telegramHref = `${CLINIC_INFO.telegram.url}?text=${encodeURIComponent(inquiryBody)}`;
  const mailtoHref = `mailto:${CLINIC_INFO.email}?subject=${encodeURIComponent(
    'Clinic Inquiry — Cosmopolitan Internal Medicine Speciality Clinic',
  )}&body=${encodeURIComponent(inquiryBody)}`;

  return (
    <section id="contact" className="py-16 sm:py-20 bg-[#F4F7FA] border-t border-[#DCE7F3]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left: Location & contact + Quick inquiry */}
          <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2544] tracking-tight">
                {t('location.sectionTitle')}
              </h2>
              <p className="text-sm text-[#575758] mt-2 leading-relaxed max-w-md">
                {CLINIC_INFO.address[lang]}
              </p>
              <p className="text-xs text-[#575758] mt-1">{CLINIC_INFO.address.confirmWording}</p>

              <div className="mt-5 space-y-1.5 text-sm tabular-nums">
                <div>
                  <a
                    href={CLINIC_INFO.phones.primaryHref}
                    className="text-[#1172B0] underline underline-offset-2 hover:text-[#0F2544]"
                  >
                    {CLINIC_INFO.phones.primaryDisplay}
                  </a>
                </div>
                <div>
                  <a
                    href={CLINIC_INFO.phones.secondaryHref}
                    className="text-[#1172B0] underline underline-offset-2 hover:text-[#0F2544]"
                  >
                    {CLINIC_INFO.phones.secondaryDisplay}
                  </a>
                </div>
                <div>
                  <a
                    href={CLINIC_INFO.telegram.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#1172B0] underline underline-offset-2 hover:text-[#0F2544]"
                  >
                    Telegram {CLINIC_INFO.telegram.handle}
                  </a>
                </div>
                <div>
                  <a
                    href={`mailto:${CLINIC_INFO.email}`}
                    className="text-[#1172B0] underline underline-offset-2 hover:text-[#0F2544]"
                  >
                    {CLINIC_INFO.email}
                  </a>
                </div>
                <p className="text-xs text-[#575758] pt-1">
                  {CLINIC_INFO.accessibility[lang]} · {CLINIC_INFO.hoursSummary[lang]}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#DCE7F3] p-5">
              <label
                htmlFor="quick-inquiry-message"
                className="block text-xs font-semibold text-[#0F2544] mb-2"
              >
                {t('location.inquiryTitle')}
              </label>
              <textarea
                id="quick-inquiry-message"
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={t('location.inquiryMessagePlaceholder')}
                className="w-full rounded-lg border border-[#DCE7F3] px-3 py-2 text-sm text-[#0F2544] resize-y"
              />
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <a
                  href={telegramHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#1172B0] hover:bg-[#0D5D91] text-white font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap"
                >
                  {t('location.sendInquiryTelegram')}
                </a>
                <a
                  href={mailtoHref}
                  className="inline-flex items-center justify-center px-4 py-2 rounded-lg border border-[#1172B0] bg-white hover:bg-[#F3F8FC] text-[#1172B0] font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap"
                >
                  {t('location.sendInquiryEmail')}
                </a>
              </div>
            </div>
          </div>

          {/* Right: Tap-to-load Map card */}
          <div className="lg:col-span-6 flex">
            {mapLoaded ? (
              <div className="w-full rounded-2xl border border-[#DCE7F3] overflow-hidden bg-white min-h-[340px]">
                <iframe
                  title={t('location.mapTitle')}
                  src={googleMapsEmbedUrl}
                  className="w-full h-full min-h-[340px] border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setMapLoaded(true)}
                className="w-full rounded-2xl border border-[#DCE7F3] bg-[#EAF3FA] hover:bg-[#DFECF7] transition-colors p-8 flex flex-col items-center justify-center text-center min-h-[340px] cursor-pointer"
              >
                <MapPin className="w-8 h-8 text-[#1172B0] mb-3" aria-hidden="true" />
                <span className="text-sm font-bold text-[#145596]">
                  Google Map · {CLINIC_INFO.address.plusCode}
                </span>
                <span className="text-xs text-[#575758] mt-1">{t('location.loadMapHint')}</span>
                <a
                  href={googleMapsExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="mt-4 text-xs font-medium text-[#1172B0] underline underline-offset-4 hover:text-[#0F2544]"
                >
                  {t('location.openExternalMap')}
                </a>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
