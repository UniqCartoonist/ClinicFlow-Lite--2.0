import React, { useState } from 'react';
import { X, Building2 } from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';

interface ManageHoursModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ManageHoursModal: React.FC<ManageHoursModalProps> = ({ isOpen, onClose }) => {
  const { currentUser, updateProfile, t, language } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [clinicName, setClinicName] = useState(currentUser.clinicName || 'Medical Center (Main Clinic)');
  const [clinicHours, setClinicHours] = useState(currentUser.clinicHours || 'Mon to Fri • 8:00 AM – 4:00 PM');
  const [isSchedulingActive, setIsSchedulingActive] = useState(currentUser.isSchedulingActive ?? true);
  const [slotDuration, setSlotDuration] = useState('30 minutes');
  const [lunchBuffer, setLunchBuffer] = useState('12:30 PM – 1:30 PM');

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({
      clinicName,
      clinicHours,
      isSchedulingActive,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl relative border border-slate-200">
        <button
          onClick={onClose}
          aria-label={tr('Close', 'Fermer')}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-[var(--cf-primary-light)] text-[var(--cf-primary)] flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">{t.modals.manageHours.title}</h3>
            <p className="text-xs text-slate-500">{t.modals.manageHours.subtitle}</p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t.modals.manageHours.clinicName}
            </label>
            <input
              type="text"
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-[var(--cf-primary)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t.modals.manageHours.operatingHours}
            </label>
            <input
              type="text"
              value={clinicHours}
              onChange={(e) => setClinicHours(e.target.value)}
              placeholder={tr('e.g. Mon to Fri • 8:00 AM – 4:00 PM', 'ex. Lun à Ven • 8 h 00 – 16 h 00')}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-[var(--cf-primary)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.modals.manageHours.slotDuration}
              </label>
              <select
                value={slotDuration}
                onChange={(e) => setSlotDuration(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
              >
                <option value="15 minutes">15 {t.modals.manageHours.minutesSuffix}</option>
                <option value="30 minutes">30 {t.modals.manageHours.minutesSuffix}</option>
                <option value="45 minutes">45 {t.modals.manageHours.minutesSuffix}</option>
                <option value="60 minutes">60 {t.modals.manageHours.minutesSuffix}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.modals.manageHours.lunchBuffer}
              </label>
              <input
                type="text"
                value={lunchBuffer}
                onChange={(e) => setLunchBuffer(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-800">
                {t.modals.manageHours.selfSchedulingTitle}
              </p>
              <p className="text-[11px] text-slate-500">
                {t.modals.manageHours.selfSchedulingDesc}
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isSchedulingActive}
                onChange={(e) => setIsSchedulingActive(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--cf-primary)]"></div>
            </label>
          </div>

          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="flex-1 py-2 px-4 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-sm transition active:scale-[0.99]"
            >
              {t.modals.manageHours.updateHours}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
