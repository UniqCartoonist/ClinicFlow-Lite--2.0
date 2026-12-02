import React, { useState } from 'react';
import { X, HelpCircle, CheckCircle2 } from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';

interface FrontDeskAssistanceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const FrontDeskAssistanceModal: React.FC<FrontDeskAssistanceModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { requestFrontDeskHelp, t, language } = useClinic();
  const [selectedOptionIdx, setSelectedOptionIdx] = useState(0);
  const [additionalNote, setAdditionalNote] = useState('');
  const [sent, setSent] = useState(false);

  if (!isOpen) return null;

  const selectedLabel = t.modals.frontDesk.options[selectedOptionIdx] || t.modals.frontDesk.options[0];

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    requestFrontDeskHelp(`${selectedLabel}${additionalNote ? `: ${additionalNote}` : ''}`);
    setSent(true);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl relative border border-slate-200">
        <button
          onClick={onClose}
          aria-label={language === 'FR' ? 'Fermer' : 'Close'}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition"
        >
          <X className="w-5 h-5" />
        </button>

        {sent ? (
          <div className="text-center py-6">
            <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">
              {t.modals.frontDesk.sentTitle}
            </h3>
            <p className="text-xs text-slate-600 max-w-xs mx-auto mb-6">
              {t.modals.frontDesk.sentBody}
            </p>
            <button
              onClick={() => {
                setSent(false);
                onClose();
              }}
              className="w-full py-2.5 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg transition"
            >
              {t.modals.frontDesk.backToQueue}
            </button>
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-[#fef1ef] text-[#f0604c] flex items-center justify-center">
                <HelpCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">{t.modals.frontDesk.title}</h3>
                <p className="text-xs text-slate-500">{t.modals.frontDesk.subtitle}</p>
              </div>
            </div>

            <form onSubmit={handleSend} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.modals.frontDesk.howCanWeAssist}
                </label>
                <div className="space-y-2 text-xs">
                  {t.modals.frontDesk.options.map((option, idx) => (
                    <label
                      key={idx}
                      className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer transition ${
                        selectedOptionIdx === idx
                          ? 'border-[var(--cf-primary)] bg-[var(--cf-primary-light)] text-[var(--cf-primary-dark)] font-semibold'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="assistanceOption"
                        checked={selectedOptionIdx === idx}
                        onChange={() => setSelectedOptionIdx(idx)}
                        className="text-[var(--cf-primary)] focus:ring-[var(--cf-primary)]"
                      />
                      <span>{option}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.modals.frontDesk.additionalNote}
                </label>
                <textarea
                  value={additionalNote}
                  onChange={(e) => setAdditionalNote(e.target.value)}
                  placeholder={t.modals.frontDesk.notePlaceholder}
                  rows={2}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-[var(--cf-primary)]"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 px-4 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-sm transition active:scale-[0.99]"
                >
                  {t.modals.frontDesk.sendRequest}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
