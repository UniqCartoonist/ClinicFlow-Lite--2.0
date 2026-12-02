import React, { useState, useEffect } from 'react';
import { X, Smartphone, Clock, MapPin, AlertCircle } from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { translateDayLabel, translateTerm } from '../../i18n/translations';
import { playConfirmChime, playSoftNotice } from '../../utils/soundEffects';
import { getAppointmentProximity } from '../../utils/appointmentProximity';

interface CheckInModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CheckInModal: React.FC<CheckInModalProps> = ({ isOpen, onClose }) => {
  const { appointments, checkInAppointment, activeClinic, currentUser, t, language } = useClinic();
  const [selectedAptId, setSelectedAptId] = useState<string>('');
  const [symptomConfirmation, setSymptomConfirmation] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const upcomingAppointments = appointments.filter((a) => a.status === 'upcoming');

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      const firstReady =
        upcomingAppointments.find(
          (a) =>
            getAppointmentProximity(
              a.date,
              a.time,
              a.timezone || currentUser.timezone,
              language
            ).canCheckIn
        ) || upcomingAppointments[0];
      setSelectedAptId(firstReady?.id || '');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const activeAppointment =
    upcomingAppointments.find((a) => a.id === selectedAptId) || upcomingAppointments[0];
  const activeProximity = activeAppointment
    ? getAppointmentProximity(
        activeAppointment.date,
        activeAppointment.time,
        activeAppointment.timezone || currentUser.timezone,
        language
      )
    : null;

  const handleConfirmCheckIn = async () => {
    if (!activeAppointment || !activeProximity?.canCheckIn) return;
    setSubmitting(true);
    setErrorMsg(null);
    const res = await checkInAppointment(activeAppointment.id);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(
        res.error
          ? translateTerm(res.error, language)
          : tr('Unable to check in right now.', 'Impossible d’effectuer l’enregistrement pour le moment.')
      );
      playSoftNotice();
      return;
    }
    playConfirmChime();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-2xl relative border border-slate-200">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition"
          aria-label={tr('Close', 'Fermer')}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-[var(--cf-primary-light)] text-[var(--cf-primary)] flex items-center justify-center">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl font-bold text-slate-900">{t.modals.checkIn.title}</h3>
            <p className="text-xs text-slate-500">{t.modals.checkIn.subtitle}</p>
          </div>
        </div>

        {upcomingAppointments.length === 0 ? (
          <div className="py-6 text-center text-slate-600">
            <AlertCircle className="w-10 h-10 text-amber-500 mx-auto mb-2" />
            <p className="text-sm font-semibold">{t.modals.checkIn.noEligible}</p>
            <p className="text-xs text-slate-400 mt-1">{t.modals.checkIn.noEligibleHint}</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                {t.modals.checkIn.selectAppointment}
              </label>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {upcomingAppointments.map((apt) => {
                  const prox = getAppointmentProximity(
                    apt.date,
                    apt.time,
                    apt.timezone || currentUser.timezone,
                    language
                  );
                  const isSelected = activeAppointment?.id === apt.id;
                  return (
                    <div
                      key={apt.id}
                      onClick={() => {
                        setSelectedAptId(apt.id);
                        setErrorMsg(null);
                      }}
                      className={`p-3 rounded-xl border text-xs cursor-pointer transition ${
                        isSelected
                          ? 'border-[var(--cf-primary)] bg-[var(--cf-primary-light)] ring-1 ring-[var(--cf-primary)]'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex justify-between items-start gap-2 mb-1">
                        <div>
                          <span className="font-bold text-slate-900 block">
                            {translateTerm(apt.doctorName, language)}
                          </span>
                          <span className="text-[11px] font-semibold text-[var(--cf-primary-dark)]">
                            {tr('Patient:', 'Patient :')} {apt.patientName}
                            {apt.bookedForOther && apt.patientRelationship
                              ? ` (${translateTerm(apt.patientRelationship, language)})`
                              : ''}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${
                            prox.canCheckIn
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {prox.canCheckIn
                            ? tr('Ready Today', 'Prêt aujourd’hui')
                            : tr(`Opens ${apt.date}`, `Ouvre le ${apt.date}`)}
                        </span>
                      </div>
                      <div className="text-slate-600 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span>{translateTerm(apt.type, language)}</span>
                        <span>•</span>
                        <span>{translateDayLabel(apt.dayLabel, language)} ({apt.date})</span>
                        <span>•</span>
                        <span className="flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3 text-slate-400" />
                          {apt.time}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {activeProximity && !activeProximity.canCheckIn && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                <strong>{tr('Not Open Yet:', 'Pas encore ouvert :')}</strong> {activeProximity.reasonText}
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                {errorMsg}
              </div>
            )}

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <MapPin className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
                <span>
                  {activeAppointment?.clinicName || activeClinic.name} —{' '}
                  {activeAppointment?.clinicAddress || activeClinic.address}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">{t.modals.checkIn.disclaimer}</p>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={symptomConfirmation}
                onChange={(e) => setSymptomConfirmation(e.target.checked)}
                className="w-4 h-4 rounded text-[var(--cf-primary)] focus:ring-[var(--cf-primary)] border-slate-300"
              />
              <span>{t.modals.checkIn.confirmPresent}</span>
            </label>

            <div className="pt-2 flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                data-sound="confirm"
                onClick={handleConfirmCheckIn}
                disabled={!symptomConfirmation || !activeProximity?.canCheckIn || submitting}
                className="flex-1 py-2.5 px-4 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] disabled:opacity-50 text-white text-xs font-bold rounded-lg shadow-sm transition active:scale-[0.99]"
              >
                {submitting
                  ? tr('Checking In...', 'Enregistrement...')
                  : t.modals.checkIn.completeCheckIn}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
