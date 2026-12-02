import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Calendar,
  Clock,
  ArrowRightLeft,
  Send,
  UserPlus,
  AlertCircle,
  Check,
} from 'lucide-react';
import { useClinic, normalizeSlotKey } from '../../context/ClinicContext';
import { DEFAULT_CLINIC_SLOTS, SLOT_TO_RANGE_MAP } from '../../data/initialData';
import type { Appointment, ReferralRecord } from '../../types/clinic';
import { getLocalTodayDateString } from '../../utils/appointmentProximity';
import { playConfirmChime, playSoftNotice } from '../../utils/soundEffects';
import { translateTerm } from '../../i18n/translations';

export type StaffModalMode = 'book' | 'move' | 'refer';

interface StaffAppointmentModalProps {
  isOpen: boolean;
  mode: StaffModalMode;
  onClose: () => void;
  appointment?: Appointment | null;
  referral?: ReferralRecord | null;
  preselectedDoctorId?: string;
  preselectedDate?: string;
  preselectedTime?: string;
  onSuccess?: (message: string) => void;
}

export const StaffAppointmentModal: React.FC<StaffAppointmentModalProps> = ({
  isOpen,
  mode,
  onClose,
  appointment,
  referral,
  preselectedDoctorId,
  preselectedDate,
  preselectedTime,
  onSuccess,
}) => {
  const {
    currentUser,
    activeClinic,
    siteConfig,
    doctors,
    clinicPatients,
    appointments,
    clinicBookedSlots,
    getDoctorMonthAvailability,
    staffBookAppointment,
    moveAppointment,
    createReferral,
    language,
  } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const clinicId = currentUser.clinicId || activeClinic.id;
  const clinicDoctors = useMemo(
    () => doctors.filter((d) => !d.clinicId || d.clinicId === clinicId),
    [doctors, clinicId]
  );

  const selfDoctorMatch = useMemo(
    () =>
      clinicDoctors.find(
        (d) =>
          d.id === currentUser.id ||
          d.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase()
      ),
    [clinicDoctors, currentUser.id, currentUser.name]
  );

  const todayStr = getLocalTodayDateString();

  // Shared state
  const [doctorId, setDoctorId] = useState<string>('');
  const [date, setDate] = useState<string>(todayStr);
  const [time, setTime] = useState<string>('');
  const [visitType, setVisitType] = useState<string>(
    siteConfig.bookingConfig.appointmentTypes[0] || 'General Consultation'
  );
  const [reason, setReason] = useState<string>('');
  const [note, setNote] = useState<string>('');

  // Patient selector (for 'book' & 'refer')
  const [patientMode, setPatientMode] = useState<'existing' | 'manual'>('existing');
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [manualPatientName, setManualPatientName] = useState<string>('');
  const [manualEmail, setManualEmail] = useState<string>('');
  const [manualPhone, setManualPhone] = useState<string>('');

  // Referral-specific state
  const [priority, setPriority] = useState<'routine' | 'urgent'>('routine');
  const [referScheduleNow, setReferScheduleNow] = useState<boolean>(true);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const wasOpenRef = useRef<boolean>(false);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!isOpen || !justOpened) return;
    setError(null);
    setSubmitting(false);

    if (mode === 'move' && appointment) {
      const initialDoc =
        clinicDoctors.find((d) => d.id === appointment.doctorId)?.id ||
        clinicDoctors[0]?.id ||
        '';
      setDoctorId(initialDoc);
      setDate(appointment.date || todayStr);
      setTime(appointment.time || '');
      setNote('');
      return;
    }

    if (mode === 'refer') {
      const defaultColleague =
        clinicDoctors.find((d) => d.id !== selfDoctorMatch?.id)?.id ||
        clinicDoctors[0]?.id ||
        '';
      setDoctorId(preselectedDoctorId || defaultColleague);
      setDate(preselectedDate || todayStr);
      setTime(preselectedTime || '');
      setPriority('routine');
      setReferScheduleNow(true);
      setNote('');

      if (appointment) {
        setPatientMode('manual');
        setSelectedPatientId(appointment.patientId);
        setManualPatientName(appointment.patientName);
        setManualEmail(appointment.notificationEmail || '');
        setManualPhone(appointment.notificationPhone || '');
        setReason(appointment.reason || '');
      } else if (clinicPatients.length > 0) {
        setPatientMode('existing');
        setSelectedPatientId(clinicPatients[0].id);
        setManualPatientName('');
        setManualEmail('');
        setManualPhone('');
        setReason('');
      } else {
        setPatientMode('manual');
        setSelectedPatientId('');
        setManualPatientName('');
        setManualEmail('');
        setManualPhone('');
        setReason('');
      }
      return;
    }

    // mode === 'book'
    if (referral) {
      setDoctorId(referral.toDoctorId || clinicDoctors[0]?.id || '');
      setDate(preselectedDate || todayStr);
      setTime(preselectedTime || '');
      setVisitType('Specialist Consultation');
      setReason(`${tr('Referral', 'Référence')} : ${referral.reason}`);
      setPatientMode('manual');
      setSelectedPatientId(referral.patientId);
      setManualPatientName(referral.patientName);
      setManualEmail(referral.patientEmail || '');
      setManualPhone(referral.patientPhone || '');
      return;
    }

    setDoctorId(preselectedDoctorId || selfDoctorMatch?.id || clinicDoctors[0]?.id || '');
    setDate(preselectedDate || todayStr);
    setTime(preselectedTime || '');
    setVisitType(siteConfig.bookingConfig.appointmentTypes[0] || 'General Consultation');
    setReason('');
    if (clinicPatients.length > 0) {
      setPatientMode('existing');
      setSelectedPatientId(clinicPatients[0].id);
    } else {
      setPatientMode('manual');
      setSelectedPatientId('');
    }
    setManualPatientName('');
    setManualEmail('');
    setManualPhone('');
  }, [
    isOpen,
    mode,
    appointment,
    referral,
    preselectedDoctorId,
    preselectedDate,
    preselectedTime,
    clinicDoctors,
    clinicPatients,
    selfDoctorMatch,
    siteConfig.bookingConfig.appointmentTypes,
    todayStr,
  ]);

  // Compute open slots for the chosen doctor + date
  const slotOptions = useMemo(() => {
    if (!doctorId || !date) return [];
    const [y, m] = date.split('-').map(Number);
    if (!y || !m) return [];
    const dayAvail = getDoctorMonthAvailability(doctorId, y, m - 1, clinicId).find(
      (d) => d.date === date
    );

    const configuredSlots =
      siteConfig.availableTimeSlots?.length > 0
        ? siteConfig.availableTimeSlots
        : DEFAULT_CLINIC_SLOTS;

    const candidateLabels = Array.from(
      new Set([...configuredSlots, ...(dayAvail?.slots || [])])
    );

    const openKeySet = new Set((dayAvail?.slots || []).map((s) => normalizeSlotKey(s)));
    const bookedKeys = new Set([
      ...(clinicBookedSlots[doctorId]?.[date] || []),
      ...appointments
        .filter(
          (a) =>
            a.date === date &&
            a.status !== 'cancelled' &&
            a.doctorId === doctorId &&
            (!appointment || a.id !== appointment.id) &&
            (!a.clinicId || a.clinicId === clinicId)
        )
        .map((a) => normalizeSlotKey(a.time)),
    ]);

    return candidateLabels.map((label) => {
      const key = normalizeSlotKey(label);
      const rangeValue = SLOT_TO_RANGE_MAP[key] || label;
      const isBooked = bookedKeys.has(key);
      const isOpen = dayAvail
        ? dayAvail.status !== 'closed' && openKeySet.has(key) && !isBooked
        : !isBooked;
      return { key, rangeValue, isOpen, isBooked };
    });
  }, [
    doctorId,
    date,
    clinicId,
    getDoctorMonthAvailability,
    siteConfig.availableTimeSlots,
    clinicBookedSlots,
    appointments,
    appointment,
  ]);

  const openSlots = useMemo(() => slotOptions.filter((s) => s.isOpen), [slotOptions]);

  // Keep selected time synced to an available open slot
  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'refer' && !referScheduleNow) return;
    const currentKey = time ? normalizeSlotKey(time) : '';
    const stillOpen = openSlots.some((s) => s.key === currentKey);
    if (!stillOpen) {
      setTime(openSlots[0]?.rangeValue || '');
    }
  }, [isOpen, mode, referScheduleNow, openSlots, time]);

  // Helper: Next open availability summary for each clinician (used in referral specialist picker)
  const doctorAvailabilitySummary = useMemo(() => {
    const map: Record<string, { nextDate: string; nextSlot: string; countToday: number }> = {};
    const [y, m] = (date || todayStr).split('-').map(Number);
    if (!y || !m) return map;
    for (const doc of clinicDoctors) {
      const monthDays = getDoctorMonthAvailability(doc.id, y, m - 1, clinicId);
      const todayDay = monthDays.find((d) => d.date === todayStr);
      const upcomingOpen = monthDays.find(
        (d) => d.date >= todayStr && d.status !== 'closed' && d.slots.length > 0
      );
      map[doc.id] = {
        nextDate: upcomingOpen?.date || '',
        nextSlot: upcomingOpen?.slots[0] || '',
        countToday: todayDay?.slots.length || 0,
      };
    }
    return map;
  }, [clinicDoctors, date, todayStr, clinicId, getDoctorMonthAvailability]);

  if (!isOpen) return null;

  const selectedDoctor = clinicDoctors.find((d) => d.id === doctorId) || clinicDoctors[0];
  const selectedPatientObj = clinicPatients.find((p) => p.id === selectedPatientId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedDoctor) {
      setError(tr('Please choose a clinician.', 'Veuillez choisir un clinicien.'));
      return;
    }

    if (mode === 'move' && appointment) {
      if (!date || !time) {
        setError(tr('Please choose an available date and time slot.', 'Veuillez choisir une date et un créneau disponibles.'));
        return;
      }
      setSubmitting(true);
      try {
        const res = await moveAppointment(appointment.id, {
          date,
          time,
          doctorId: selectedDoctor.id,
          note: note.trim() || undefined,
        });
        if (!res.ok) {
          setError(
            res.error
              ? translateTerm(res.error, language)
              : tr('Could not move appointment.', 'Impossible de déplacer le rendez-vous.')
          );
          playSoftNotice();
          return;
        }
        playConfirmChime();
        onSuccess?.(
          tr(
            `Moved ${appointment.patientName} to ${selectedDoctor.name} on ${date} at ${time}.`,
            `${appointment.patientName} déplacé vers ${selectedDoctor.name} le ${date} à ${time}.`
          )
        );
        onClose();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const resolvedPatientId =
      patientMode === 'existing' && selectedPatientObj
        ? selectedPatientObj.id
        : appointment?.patientId || referral?.patientId || undefined;
    const resolvedPatientName =
      patientMode === 'existing' && selectedPatientObj
        ? selectedPatientObj.name
        : manualPatientName.trim();
    const resolvedEmail =
      patientMode === 'existing' && selectedPatientObj
        ? selectedPatientObj.email
        : manualEmail.trim();
    const resolvedPhone =
      patientMode === 'existing' && selectedPatientObj
        ? selectedPatientObj.phone
        : manualPhone.trim();

    if (resolvedPatientName.length < 2) {
      setError(tr('Please select a patient or enter the patient name.', 'Veuillez sélectionner un patient ou saisir son nom.'));
      return;
    }

    if (mode === 'refer') {
      if (!reason.trim()) {
        setError(tr('Please enter a clinical reason for the referral.', 'Veuillez saisir le motif clinique de la référence.'));
        return;
      }
      if (referScheduleNow && (!date || !time)) {
        setError(
          tr(
            'No open slot is selected for the receiving clinician. Pick an open slot or switch to "Send Open Referral".',
            'Aucun créneau libre sélectionné pour le médecin destinataire. Choisissez un créneau ou passez à « Référence ouverte ».'
          )
        );
        return;
      }
      setSubmitting(true);
      try {
        const res = await createReferral({
          clinicId,
          patientId: resolvedPatientId,
          patientName: resolvedPatientName,
          patientEmail: resolvedEmail || undefined,
          patientPhone: resolvedPhone || undefined,
          fromDoctorId: selfDoctorMatch?.id || currentUser.id,
          fromDoctorName: currentUser.name,
          toDoctorId: selectedDoctor.id,
          priority,
          reason: reason.trim(),
          notes: note.trim() || undefined,
          ...(referScheduleNow ? { bookDate: date, bookTime: time } : {}),
        });
        if (!res.ok) {
          setError(
            res.error
              ? translateTerm(res.error, language)
              : tr('Could not send referral.', 'Impossible d’envoyer la référence.')
          );
          playSoftNotice();
          return;
        }
        playConfirmChime();
        onSuccess?.(
          referScheduleNow
            ? tr(
                `Referred ${resolvedPatientName} to ${selectedDoctor.name} and booked ${date} at ${time}.`,
                `${resolvedPatientName} référé(e) à ${selectedDoctor.name} et réservé(e) le ${date} à ${time}.`
              )
            : tr(
                `Sent ${priority} referral for ${resolvedPatientName} to ${selectedDoctor.name}.`,
                `Référence (${translateTerm(priority, language)}) envoyée pour ${resolvedPatientName} à ${selectedDoctor.name}.`
              )
        );
        onClose();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // mode === 'book'
    if (!date || !time) {
      setError(tr('Please select an open date and time slot.', 'Veuillez sélectionner une date et un créneau disponibles.'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await staffBookAppointment({
        clinicId,
        doctorId: selectedDoctor.id,
        date,
        time,
        patientId: resolvedPatientId,
        patientName: resolvedPatientName,
        notificationEmail: resolvedEmail || undefined,
        notificationPhone: resolvedPhone || undefined,
        type: visitType,
        reason: reason.trim() || `${visitType} (${tr('Booked by', 'Réservé par')} ${currentUser.name})`,
        ...(referral ? { referralId: referral.id } : {}),
      });
      if (!res.ok) {
        setError(
          res.error
            ? translateTerm(res.error, language)
            : tr('Could not schedule appointment.', 'Impossible de planifier le rendez-vous.')
        );
        playSoftNotice();
        return;
      }
      playConfirmChime();
      onSuccess?.(
        tr(
          `Booked ${resolvedPatientName} with ${selectedDoctor.name} on ${date} at ${time}.`,
          `Rendez-vous réservé pour ${resolvedPatientName} avec ${selectedDoctor.name} le ${date} à ${time}.`
        )
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const modalTitle =
    mode === 'move'
      ? tr('Move / Reassign Appointment', 'Déplacer / Réaffecter le rendez-vous')
      : mode === 'refer'
      ? tr('Refer Patient by Doctor Availability', 'Référer un patient selon les disponibilités')
      : referral
      ? tr('Schedule Referred Visit', 'Planifier la visite référée')
      : tr('Book Patient Appointment', 'Réserver un rendez-vous patient');

  const modalSubtitle =
    mode === 'move' && appointment
      ? tr(
          `Reassign ${appointment.patientName} to another open slot or colleague at ${activeClinic.name}`,
          `Réaffecter ${appointment.patientName} à un autre créneau libre ou collègue à ${activeClinic.name}`
        )
      : mode === 'refer'
      ? tr(
          'Check specialist availability and either book an open slot right away or send an open referral',
          'Consultez les disponibilités du spécialiste et réservez un créneau tout de suite ou envoyez une référence ouverte'
        )
      : tr(
          'Schedule a patient into an open slot with yourself or another clinician',
          'Planifiez un patient dans un créneau libre avec vous ou un autre clinicien'
        );

  const ModalIcon =
    mode === 'move' ? ArrowRightLeft : mode === 'refer' ? Send : UserPlus;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-xl border border-slate-200 relative my-auto max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 p-2 rounded-lg hover:bg-slate-100 transition"
          aria-label={tr('Close modal', 'Fermer la fenêtre')}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-3 pr-8 mb-5 pb-4 border-b border-slate-100">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
            <ModalIcon className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">{modalTitle}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{modalSubtitle}</p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Current appointment summary when moving */}
          {mode === 'move' && appointment && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="font-bold text-slate-900 text-sm">{appointment.patientName}</div>
              <div className="text-slate-600 tabular-nums">
                {tr('Currently:', 'Actuellement :')} {appointment.doctorName} · {appointment.date} · {appointment.time}
              </div>
            </div>
          )}

          {/* Patient selection for Book & Refer (when not locked to an existing appointment/referral) */}
          {mode !== 'move' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">{tr('Patient', 'Patient')}</label>
                {!appointment && !referral && clinicPatients.length > 0 && (
                  <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setPatientMode('existing')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition whitespace-nowrap ${
                        patientMode === 'existing'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tr('Registered Patient', 'Patient inscrit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPatientMode('manual')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition whitespace-nowrap ${
                        patientMode === 'manual'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tr('Enter Name', 'Saisir le nom')}
                    </button>
                  </div>
                )}
              </div>

              {appointment || referral ? (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <span className="font-bold text-slate-900">{manualPatientName}</span>
                  {(manualEmail || manualPhone) && (
                    <span className="text-slate-500 ml-2">
                      {[manualEmail, manualPhone].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>
              ) : patientMode === 'existing' && clinicPatients.length > 0 ? (
                <select
                  value={selectedPatientId}
                  onChange={(e) => setSelectedPatientId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-medium text-slate-800"
                >
                  {clinicPatients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.email}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={manualPatientName}
                    onChange={(e) => setManualPatientName(e.target.value)}
                    placeholder={tr('Patient full name *', 'Nom complet du patient *')}
                    className="sm:col-span-3 min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300"
                    required
                  />
                  <input
                    type="email"
                    value={manualEmail}
                    onChange={(e) => setManualEmail(e.target.value)}
                    placeholder={tr('Email (optional, for alerts)', 'Courriel (facultatif, pour alertes)')}
                    className="sm:col-span-2 min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300"
                  />
                  <input
                    type="tel"
                    value={manualPhone}
                    onChange={(e) => setManualPhone(e.target.value)}
                    placeholder={tr('Phone (optional)', 'Téléphone (facultatif)')}
                    className="min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300"
                  />
                </div>
              )}
            </div>
          )}

          {/* Clinician Selector with Live Availability Preview */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-800">
              {mode === 'refer'
                ? tr('Refer to Specialist / Clinician', 'Référer au spécialiste / clinicien')
                : mode === 'move'
                ? tr('Target Clinician', 'Clinicien destinataire')
                : tr('Assign Clinician', 'Assigner un clinicien')}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {clinicDoctors.map((doc) => {
                const isSelected = doc.id === doctorId;
                const isSelf = selfDoctorMatch?.id === doc.id;
                const summary = doctorAvailabilitySummary[doc.id];
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setDoctorId(doc.id)}
                    className={`p-3 rounded-xl border text-left transition ${
                      isSelected
                        ? 'border-[var(--cf-primary)] bg-[var(--cf-primary-light)]/60 text-slate-900'
                        : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">
                        {doc.name}
                        {isSelf ? tr(' (Me)', ' (Moi)') : ''}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[var(--cf-primary)] shrink-0" />}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {translateTerm(doc.specialty, language)} · {translateTerm(doc.room, language)}
                    </div>
                    {summary && (
                      <div className="text-[11px] font-mono tabular-nums text-slate-600 mt-1">
                        {summary.nextDate
                          ? `${tr('Next open:', 'Prochain libre :')} ${summary.nextDate === todayStr ? tr('Today', "Aujourd'hui") : summary.nextDate} · ${summary.nextSlot}`
                          : tr('No open slots this month', 'Aucun créneau libre ce mois-ci')}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Referral options */}
          {mode === 'refer' && (
            <div className="space-y-3 pt-1 border-t border-slate-100">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{tr('Priority', 'Priorité')}</label>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(['routine', 'urgent'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        className={`flex-1 py-1.5 text-xs font-semibold rounded-md capitalize transition whitespace-nowrap ${
                          priority === p
                            ? p === 'urgent'
                              ? 'bg-rose-600 text-white'
                              : 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600'
                        }`}
                      >
                        {translateTerm(p, language)}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{tr('Scheduling Action', 'Action de planification')}</label>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setReferScheduleNow(true)}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                        referScheduleNow ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                      }`}
                    >
                      {tr('Book Open Slot', 'Réserver un créneau')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReferScheduleNow(false)}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                        !referScheduleNow ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                      }`}
                    >
                      {tr('Open Referral', 'Référence ouverte')}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {tr('Referral Reason *', 'Motif de la référence *')}
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={tr('e.g., Persistent dizziness — ENT evaluation requested', 'ex., Étourdissements persistants — évaluation ORL demandée')}
                  className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300"
                  required
                />
              </div>
            </div>
          )}

          {/* Date & Per-Doctor Open Time Slots */}
          {(mode !== 'refer' || referScheduleNow) && (
            <div className="space-y-3 pt-1 border-t border-slate-100">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    <Calendar className="w-3.5 h-3.5 inline mr-1 text-slate-500" />
                    {tr('Date', 'Date')}
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-xs font-mono tabular-nums rounded-xl border border-slate-300"
                    required
                  />
                </div>
                {mode === 'book' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">{tr('Visit Type', 'Type de visite')}</label>
                    <select
                      value={visitType}
                      onChange={(e) => setVisitType(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                    >
                      {(siteConfig.bookingConfig.appointmentTypes.length > 0
                        ? siteConfig.bookingConfig.appointmentTypes
                        : ['General Consultation', 'Follow-up']
                      ).map((opt) => (
                        <option key={opt} value={opt}>
                          {translateTerm(opt, language)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    <Clock className="w-3.5 h-3.5 inline mr-1 text-slate-500" />
                    {tr('Open Slots for', 'Créneaux libres pour')} {selectedDoctor?.name || tr('Clinician', 'Clinicien')}
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {openSlots.length} {tr('open', 'libre(s)')}
                  </span>
                </div>
                {openSlots.length === 0 ? (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
                    {tr(
                      `No open slots left for ${selectedDoctor?.name} on ${date}. Choose another date or add slots in Staff Schedule.`,
                      `Aucun créneau libre restant pour ${selectedDoctor?.name} le ${date}. Choisissez une autre date ou ajoutez des créneaux dans l'horaire du personnel.`
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {slotOptions.map((opt) => {
                      const active = opt.rangeValue === time && opt.isOpen;
                      return (
                        <button
                          key={opt.rangeValue}
                          type="button"
                          disabled={!opt.isOpen}
                          onClick={() => setTime(opt.rangeValue)}
                          className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-mono tabular-nums font-semibold transition ${
                            !opt.isOpen
                              ? 'bg-slate-100 border-slate-200 text-slate-400 line-through cursor-not-allowed'
                              : active
                              ? 'bg-[var(--cf-primary)] border-[var(--cf-primary)] text-white'
                              : 'bg-white border-slate-200 text-slate-800 hover:border-[var(--cf-primary)]'
                          }`}
                        >
                          {opt.rangeValue.split(' - ')[0]}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Optional clinical/scheduling note */}
          {mode === 'book' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {tr('Visit Reason / Notes (Optional)', 'Motif / Notes de visite (Facultatif)')}
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={tr('e.g., Follow-up requested by attending physician', 'ex., Suivi demandé par le médecin traitant')}
                className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
          )}

          {(mode === 'move' || mode === 'refer') && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {mode === 'move'
                  ? tr('Move / Handoff Note (Optional)', 'Note de déplacement / transfert (Facultatif)')
                  : tr('Clinical Referral Note (Optional)', 'Note clinique de référence (Facultatif)')}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  mode === 'move'
                    ? tr('e.g., Patient requested earlier slot or colleague coverage', 'ex., Le patient a demandé un créneau plus tôt ou un remplacement')
                    : tr('e.g., Please review recent lab results before visit', 'ex., Veuillez consulter les derniers résultats avant la visite')
                }
                className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition whitespace-nowrap"
            >
              {tr('Cancel', 'Annuler')}
            </button>
            <button
              type="submit"
              disabled={submitting || ((mode !== 'refer' || referScheduleNow) && openSlots.length === 0)}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[var(--cf-button)] hover:brightness-95 disabled:opacity-50 text-white text-xs font-bold transition whitespace-nowrap"
            >
              {submitting
                ? tr('Saving...', 'Enregistrement...')
                : mode === 'move'
                ? tr('Confirm Move', 'Confirmer le déplacement')
                : mode === 'refer'
                ? referScheduleNow
                  ? tr('Refer & Book Slot', 'Référer et réserver')
                  : tr('Send Open Referral', 'Envoyer référence ouverte')
                : tr('Confirm Booking', 'Confirmer le rendez-vous')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
