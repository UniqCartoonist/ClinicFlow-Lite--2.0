import React from 'react';
import { X, Phone, MapPin, Clock, ShieldCheck, Info } from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { translateTerm } from '../../i18n/translations';
import { BrandLogo } from '../common/BrandLogo';

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ isOpen, onClose }) => {
  const { t, language, siteConfig, activeClinic, savedClinic, userRole, goToHomeOrDashboard } = useClinic();
  if (!isOpen) return null;

  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);
  const showClinicDetails = userRole !== 'patient' || Boolean(savedClinic);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 sm:p-7 shadow-2xl relative border border-slate-200 my-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition"
          aria-label={tr('Close', 'Fermer')}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5 pr-8">
          <BrandLogo
            variant="modal"
            language={language}
            alt={showClinicDetails ? siteConfig.clinicBrandName : 'ClinicFlow'}
            clinicLogo={showClinicDetails ? siteConfig.clinicLogo || activeClinic?.clinicLogo : undefined}
            clinicName={showClinicDetails ? activeClinic?.name : undefined}
            onClick={() => {
              onClose();
              goToHomeOrDashboard();
            }}
            title={tr('Go to Dashboard', 'Aller au tableau de bord')}
          />
          <div>
            <h3 className="text-xl font-bold text-slate-900">
              {showClinicDetails ? siteConfig.clinicBrandName : 'ClinicFlow'} — {t.modals.help.title}
            </h3>
            <p className="text-xs text-slate-500">
              {showClinicDetails
                ? `${activeClinic.name} (${activeClinic.city})`
                : tr('ClinicFlow Patient Support', 'Soutien aux patients ClinicFlow')}
            </p>
          </div>
        </div>

        <div className="space-y-4 text-xs">
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2">
            <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[var(--cf-primary)]" />
              {t.modals.help.howItWorksTitle}
            </h4>
            <div className="text-slate-600 leading-relaxed text-[11px] space-y-1">
              <p>{t.modals.help.step1}</p>
              <p>{t.modals.help.step2}</p>
              <p>{t.modals.help.step3}</p>
              <p>{t.modals.help.step4}</p>
            </div>
          </div>

          <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200/80 text-[11px] text-amber-900 flex items-start gap-2">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{translateTerm(siteConfig.queueDisclaimer, language)}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-slate-200 bg-white">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider font-bold block mb-1">
                {t.modals.help.emergencyLine}
              </span>
              <div className="flex items-center gap-1.5 font-bold text-slate-800 tabular-nums">
                <Phone className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span>
                  {siteConfig.emergencyPhone ||
                    (showClinicDetails ? activeClinic.phone : tr('911 / Local Emergency', '911 / Urgences locales'))}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">{t.modals.help.triageHotline}</p>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 bg-white">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider font-bold block mb-1">
                {t.modals.help.mainReception}
              </span>
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <MapPin className="w-3.5 h-3.5 text-[var(--cf-primary)] shrink-0" />
                <span>{translateTerm(siteConfig.receptionStation, language)}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {siteConfig.receptionHours
                  ? translateTerm(siteConfig.receptionHours, language)
                  : showClinicDetails
                  ? translateTerm(activeClinic.hours, language)
                  : tr('Hours vary by clinic location', 'Les heures varient selon la clinique')}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                {showClinicDetails
                  ? activeClinic.address
                  : tr('Select your clinic when booking an appointment', 'Sélectionnez votre clinique lors de la réservation')}
              </p>
            </div>
          </div>

          <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-emerald-800 text-[11px] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{translateTerm(siteConfig.privacyNotice, language)}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white font-bold rounded-lg text-xs transition"
          >
            {t.modals.help.gotIt}
          </button>
        </div>
      </div>
    </div>
  );
};
