import React, { useState } from 'react';
import {
  X,
  FileText,
  Printer,
  Download,
  Stethoscope,
} from 'lucide-react';
import { ConsultationHistoryItem } from '../../types/clinic';
import { useClinic } from '../../context/ClinicContext';
import { translateTerm } from '../../i18n/translations';

interface ConsultationDetailModalProps {
  item: ConsultationHistoryItem | null;
  isOpen: boolean;
  onClose: () => void;
}

export const ConsultationDetailModal: React.FC<ConsultationDetailModalProps> = ({
  item,
  isOpen,
  onClose,
}) => {
  const { t, language, siteConfig } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);
  const [downloaded, setDownloaded] = useState(false);

  if (!isOpen || !item) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = () => {
    const summaryText = [
      `${siteConfig.clinicBrandName} — ${tr('Visit Summary Record', 'Résumé de visite')} #${item.id}`,
      `${tr('Patient:', 'Patient :')} ${item.patientName}`,
      `${tr('Physician:', 'Médecin :')} ${item.doctorName} (${translateTerm(item.doctorSpecialty, language)})`,
      `${tr('Date & Time:', 'Date et heure :')} ${item.date} ${tr('at', 'à')} ${item.time}`,
      '',
      `${tr('Visit Summary:', 'Résumé :')} ${item.diagnosis}`,
      `${tr('Visit Focus:', 'Motif :')} ${item.symptoms}`,
      `${tr('Follow-up Plan:', 'Plan de suivi :')} ${item.followUp}`,
    ].join('\n');

    const blob = new Blob([summaryText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `consultation-${item.id}.txt`;
    link.click();
    URL.revokeObjectURL(url);

    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-xl w-full p-6 sm:p-8 shadow-2xl relative border border-slate-200 max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          aria-label={tr('Close', 'Fermer')}
          className="absolute top-5 right-5 text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 pb-5 mb-5 border-b border-slate-100">
          <div className="w-12 h-12 rounded-xl bg-[var(--cf-primary-light)] text-[var(--cf-primary)] flex items-center justify-center">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--cf-primary)]">
                {t.modals.consultation.headerTag}
              </span>
              <span className="text-[11px] text-slate-400">#{item.id}</span>
            </div>
            <h3 className="text-xl font-bold text-slate-900">{item.patientName}</h3>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-100 text-xs mb-5">
          <div>
            <span className="text-slate-400 block text-[11px]">{t.modals.consultation.doctor}</span>
            <span className="font-semibold text-slate-800">
              {translateTerm(item.doctorName, language)}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[11px]">{t.modals.consultation.date}</span>
            <span className="font-semibold text-slate-800 tabular-nums">{item.date}</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[11px]">{t.modals.consultation.slot}</span>
            <span className="font-semibold text-slate-800 tabular-nums">{item.time}</span>
          </div>
        </div>

        <div className="space-y-4 mb-6">
          <div className="p-3.5 rounded-xl border border-teal-100 bg-[var(--cf-primary-light)]/50">
            <h4 className="text-xs font-bold text-[var(--cf-primary-dark)] uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Stethoscope className="w-4 h-4" />
              {t.modals.consultation.primaryDiagnosis}
            </h4>
            <p className="text-sm font-semibold text-slate-900">{item.diagnosis}</p>
            <p className="text-xs text-slate-600 mt-1">
              {item.symptoms}
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <div>
              <span className="font-bold text-slate-700 uppercase tracking-wider text-[11px] block mb-1">
                {t.modals.consultation.followUpPlan}
              </span>
              <p className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-200/60 text-amber-900">
                {item.followUp}
              </p>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t.modals.consultation.print}</span>
            </button>
            <button
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {downloaded
                  ? tr('Downloaded!', 'Téléchargé !')
                  : tr('Download Summary', 'Télécharger le résumé')}
              </span>
            </button>
          </div>

          <button
            onClick={onClose}
            className="py-2 px-5 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg transition"
          >
            {t.common.close}
          </button>
        </div>
      </div>
    </div>
  );
};
