import {useState} from 'react';
import {FAQ_ITEMS, type LangCode} from '../config/clinic';

export function FaqAccordion({lang}: {lang: LangCode}) {
  const [openId, setOpenId] = useState<string>(FAQ_ITEMS[0].id);

  return (
    <div className="space-y-3">
      {FAQ_ITEMS.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div
            key={item.id}
            className="rounded-xl border border-[#DCE7F3] bg-white overflow-hidden"
          >
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`faq-panel-${item.id}`}
                onClick={() => setOpenId(isOpen ? '' : item.id)}
                className="w-full px-5 py-4 flex items-center gap-3 text-left cursor-pointer hover:bg-[#F3F8FC]/60 transition-colors"
              >
                <span
                  aria-hidden="true"
                  className="text-xs text-[#0F2544] shrink-0 w-3 inline-flex justify-center"
                >
                  {isOpen ? '▾' : '▸'}
                </span>
                <span className="text-sm sm:text-[15px] font-semibold text-[#0F2544]">
                  {item.question[lang]}
                </span>
              </button>
            </h3>
            {isOpen && (
              <div
                id={`faq-panel-${item.id}`}
                className="px-5 pb-4 pl-11 text-sm text-[#575758] leading-relaxed"
              >
                {item.answer[lang]}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
