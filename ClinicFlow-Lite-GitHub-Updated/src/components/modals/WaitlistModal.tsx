import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  CheckCircle2,
  Phone,
  Mail,
  ShieldCheck,
  Calendar as CalendarIcon,
  Zap,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { translateTerm } from '../../i18n/translations';
import { playConfirmChime } from '../../utils/soundEffects';

interface WaitlistModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedDate?: string;
  preselectedDoctor?: string;
}

export const WaitlistModal: React.FC<WaitlistModalProps> = ({
  isOpen,
  onClose,
  preselectedDate,
  preselectedDoctor,
}) => {
  const {
    joinWaitlist,
    currentUser,
    doctors,
    simulateSlotOpeningAndAutoEnroll,
    dispatchRealNotification,
    t,
    language,
  } = useClinic();

  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const doctorOptions = doctors.map((doc) => ({
    id: doc.id,
    name: doc.name,
    specialty: doc.specialty,
    label: `${doc.specialty} (${doc.name})`,
  }));

  const defaultSelectedId =
    doctors.find(
      (d) =>
        preselectedDoctor &&
        (d.name === preselectedDoctor ||
          d.id === preselectedDoctor ||
          `${d.specialty} (${d.name})` === preselectedDoctor)
    )?.id ||
    doctors[0]?.id ||
    '';

  const [selectedDoctorId, setSelectedDoctorId] = useState(defaultSelectedId);
  const [preferredTime, setPreferredTime] = useState('Morning (8:00 AM – 12:00 PM)');
  const [email, setEmail] = useState(currentUser.email || '');
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [autoEnroll, setAutoEnroll] = useState(true);
  const [joined, setJoined] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!isOpen || !justOpened) return;
    setEmail(currentUser.email || '');
    setPhone(currentUser.phone || '');
    if (preselectedDoctor) {
      const match = doctors.find(
        (d) =>
          d.name === preselectedDoctor ||
          d.id === preselectedDoctor ||
          `${d.specialty} (${d.name})` === preselectedDoctor
      );
      if (match) setSelectedDoctorId(match.id);
    } else if (!selectedDoctorId && doctors[0]) {
      setSelectedDoctorId(doctors[0].id);
    }
  }, [isOpen, currentUser, preselectedDoctor, doctors, selectedDoctorId]);

  if (!isOpen) return null;

  const selectedDoctor =
    doctors.find((d) => d.id === selectedDoctorId) || doctors[0];

  const selectedSpecialtyLabel = selectedDoctor
    ? `${selectedDoctor.specialty} (${selectedDoctor.name})`
    : tr('Primary Clinic Consultation', 'Consultation clinique principale');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    const cleanPhone = phone.trim();

    joinWaitlist({
      doctorSpecialty: selectedSpecialtyLabel,
      preferredTime,
      phone: cleanPhone,
      email: cleanEmail,
      date: preselectedDate,
      autoEnroll,
      doctorId: selectedDoctor?.id,
      doctorName: selectedDoctor?.name,
    });

    const channel: 'email' | 'sms' | 'both' | 'push' =
      cleanEmail && cleanPhone ? 'both' : cleanEmail ? 'email' : cleanPhone ? 'sms' : 'push';

    void dispatchRealNotification({
      channel,
      recipientEmail: cleanEmail || undefined,
      recipientPhone: cleanPhone || undefined,
      subject: tr(
        `Waitlist Joined: ${selectedDoctor?.name || 'Clinic Specialist'}`,
        `Liste d’attente confirmée : ${selectedDoctor?.name || 'Spécialiste de la clinique'}`
      ),
      message: tr(
        `You are on the priority waitlist for ${selectedSpecialtyLabel} (${preferredTime})${
          preselectedDate ? ` on ${preselectedDate}` : ''
        }.`,
        `Vous êtes sur la liste d’attente prioritaire pour ${translateTerm(selectedSpecialtyLabel, 'FR')} (${translateTerm(preferredTime, 'FR')})${
          preselectedDate ? ` le ${preselectedDate}` : ''
        }.`
      ),
    });

    playConfirmChime();
    setJoined(true);
  };

  const handleSimulateOpening = () => {
    const targetDate = preselectedDate || '2026-11-05';
    simulateSlotOpeningAndAutoEnroll(targetDate, undefined, selectedDoctor?.id);
    playConfirmChime();
    setJoined(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-7 shadow-2xl relative border border-slate-200 my-auto max-h-[92vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-3 right-3 sm:top-4 sm:right-4 text-slate-400 hover:text-slate-600 p-2 rounded-full hover:bg-slate-100 transition"
          aria-label={tr('Close', 'Fermer')}
        >
          <X className="w-5 h-5" />
        </button>

        {joined ? (
          <div className="text-center py-5">
            <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">
              {t.modals.waitlist.joinedTitle}
            </h3>
            <p className="text-xs text-slate-600 max-w-xs mx-auto mb-5 leading-relaxed">
              {autoEnroll ? t.modals.waitlist.joinedAutoMsg : t.modals.waitlist.joinedAlertMsg}
            </p>

            <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5 text-xs text-left mb-5 space-y-2">
              {preselectedDate && (
                <div className="flex justify-between items-center pb-1.5 border-b border-slate-200/60">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <CalendarIcon className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
                    {t.modals.waitlist.targetDate}
                  </span>
                  <span className="font-bold text-slate-900 tabular-nums">{preselectedDate}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">{t.modals.waitlist.autoEnrollLabel}</span>
                <span className="font-semibold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded text-[11px]">
                  {autoEnroll
                    ? t.modals.waitlist.enabledAutoBook
                    : t.modals.waitlist.notificationOnly}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 shrink-0">{t.modals.waitlist.specialty}</span>
                <span className="font-semibold text-slate-800 text-right">
                  {translateTerm(selectedSpecialtyLabel, language)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 shrink-0">{t.modals.waitlist.timeWindow}</span>
                <span className="font-semibold text-slate-800 text-right">
                  {translateTerm(preferredTime, language)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 shrink-0">{tr('Alert Email', 'Courriel d’alerte')}</span>
                <span className="font-semibold text-slate-800 truncate">{email}</span>
              </div>
              {phone.trim() && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">{t.modals.waitlist.alertPhone}</span>
                  <span className="font-semibold text-slate-800 tabular-nums">{phone}</span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={handleSimulateOpening}
                className="w-full py-2.5 px-4 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-sm transition flex items-center justify-center gap-1.5 active:scale-[0.99]"
              >
                <Zap className="w-4 h-4 text-amber-200" />
                <span>{t.modals.waitlist.testNow}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setJoined(false);
                  onClose();
                }}
                className="w-full py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition"
              >
                {t.modals.waitlist.closeReturn}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-[var(--cf-primary-light)] text-[var(--cf-primary)] flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900">
                  {preselectedDate
                    ? t.modals.waitlist.joinDayTitle
                    : t.modals.waitlist.smartWaitlistTitle}
                </h3>
                <p className="text-xs text-slate-500">
                  {preselectedDate
                    ? t.modals.waitlist.joinDaySub.replace('{date}', preselectedDate)
                    : t.modals.waitlist.smartWaitlistSub}
                </p>
              </div>
            </div>

            {preselectedDate && (
              <div className="mb-4 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-700 font-semibold">
                  <CalendarIcon className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
                  <span className="tabular-nums">
                    {t.modals.waitlist.datePrefix} {preselectedDate}
                  </span>
                </div>
                <span className="text-[11px] font-bold text-rose-600 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                  {t.modals.waitlist.fullyBookedDay}
                </span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.modals.waitlist.deptLabel}
                </label>
                <select
                  value={selectedDoctorId}
                  onChange={(e) => setSelectedDoctorId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-[var(--cf-primary)] bg-white"
                >
                  {doctorOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {translateTerm(opt.label, language)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.modals.waitlist.timeWindowLabel}
                </label>
                <select
                  value={preferredTime}
                  onChange={(e) => setPreferredTime(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-[var(--cf-primary)] bg-white"
                >
                  {t.modals.waitlist.timeOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {tr('Email for Opening Alerts *', 'Courriel pour les alertes d’ouverture *')}
                </label>
                <div className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg focus-within:ring-1 focus-within:ring-[var(--cf-primary)]">
                  <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={tr('you@example.com', 'vous@exemple.com')}
                    className="flex-1 min-w-0 text-xs focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.modals.waitlist.phoneLabel}{' '}
                  <span className="font-normal text-slate-500">
                    {tr('(Optional for SMS alerts)', '(Optionnel pour les alertes SMS)')}
                  </span>
                </label>
                <div className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg focus-within:ring-1 focus-within:ring-[var(--cf-primary)]">
                  <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={tr('+1 (555) 000-0000 (optional)', '+1 (555) 000-0000 (optionnel)')}
                    className="flex-1 min-w-0 text-xs focus:outline-none"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[var(--cf-primary-light)] border border-[var(--cf-primary)]/25 flex items-start gap-2.5">
                <input
                  type="checkbox"
                  id="autoEnrollCheck"
                  checked={autoEnroll}
                  onChange={(e) => setAutoEnroll(e.target.checked)}
                  className="mt-0.5 rounded text-[var(--cf-primary)] focus:ring-[var(--cf-primary)] w-4 h-4 cursor-pointer"
                />
                <label htmlFor="autoEnrollCheck" className="text-xs cursor-pointer select-none">
                  <span className="font-bold text-slate-900 block">
                    {t.modals.waitlist.autoEnrollTitle}
                  </span>
                  <span className="text-slate-600 text-[11px] block mt-0.5">
                    {t.modals.waitlist.autoEnrollDesc}
                  </span>
                </label>
              </div>

              <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-800 text-[11px] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{t.modals.waitlist.zeroSpam}</span>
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
                  data-sound="confirm"
                  className="flex-1 py-2.5 px-4 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-sm transition active:scale-[0.99]"
                >
                  {t.modals.waitlist.joinWaitlistBtn}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
