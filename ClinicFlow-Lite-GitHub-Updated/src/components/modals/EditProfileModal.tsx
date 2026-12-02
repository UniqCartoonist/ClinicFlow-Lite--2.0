import React, { useState } from 'react';
import { X, User } from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  section?: 'personal' | 'bio';
}

export const EditProfileModal: React.FC<EditProfileModalProps> = ({ isOpen, onClose }) => {
  const { currentUser, updateProfile, t, language } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [name, setName] = useState(currentUser.name);
  const [email, setEmail] = useState(currentUser.email);
  const [phone, setPhone] = useState(currentUser.phone);
  const [dateOfBirth, setDateOfBirth] = useState(currentUser.dateOfBirth);
  const [specialty, setSpecialty] = useState(currentUser.specialty || 'ENT');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({
      name,
      email,
      phone,
      dateOfBirth,
      specialty: currentUser.role === 'doctor' ? specialty : undefined,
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
            <User className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">{t.modals.editProfile.title}</h3>
            <p className="text-xs text-slate-500">{t.modals.editProfile.subtitle}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t.modals.editProfile.fullName}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-[var(--cf-primary)]"
              required
            />
          </div>

          {currentUser.role === 'doctor' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.modals.editProfile.medicalSpecialty}
              </label>
              <input
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder={t.modals.editProfile.specialtyPlaceholder}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t.modals.editProfile.dob}{' '}
              <span className="text-[11px] font-normal text-slate-400">
                {tr('(18+ verification)', '(vérification 18+)')}
              </span>
            </label>
            <input
              type="text"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              placeholder={tr('YYYY-MM-DD', 'AAAA-MM-JJ')}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.modals.editProfile.phone}{' '}
                <span className="font-normal text-slate-400">{tr('(Optional)', '(Optionnel)')}</span>
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.modals.editProfile.email}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
              />
            </div>
          </div>

          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 px-4 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="flex-1 py-2 px-4 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-sm transition"
            >
              {t.common.saveChanges}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
