import {X} from 'lucide-react';
import {useTranslation} from 'react-i18next';

export function PrivacyModal({open, onClose}: {open: boolean; onClose: () => void}) {
  const {t} = useTranslation();
  if (!open) return null;

  const paragraphs = t('privacyModal.body', {returnObjects: true}) as string[];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B234D]/60 backdrop-blur-xs"
    >
      <div className="bg-white rounded-2xl border border-[#DCE6F5] max-w-lg w-full p-6 sm:p-7 shadow-xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#DCE6F5]">
          <h2 id="privacy-modal-title" className="text-lg font-bold text-[#16428B]">
            {t('privacyModal.title')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('privacyModal.close')}
            className="p-1.5 rounded-lg text-[#475A78] hover:bg-[#F4F8FD] hover:text-[#16428B] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm text-[#475A78] leading-relaxed">
          {Array.isArray(paragraphs) &&
            paragraphs.map((p, idx) => <p key={idx}>{p}</p>)}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#16428B] text-white text-sm font-semibold hover:bg-[#1E56B3] transition-colors cursor-pointer"
          >
            {t('privacyModal.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
