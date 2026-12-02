import React, { useState } from 'react';
import {
  CheckCircle2,
  Info,
  Clock,
  AlertTriangle,
  RefreshCw,
  CalendarPlus,
  Smartphone,
  Tv,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { FrontDeskAssistanceModal } from '../modals/FrontDeskAssistanceModal';
import { translateTerm } from '../../i18n/translations';
import { getAppointmentProximity } from '../../utils/appointmentProximity';

export const QueueTrackerView: React.FC = () => {
  const {
    language,
    t,
    currentUser,
    appointments,
    queue,
    queueState,
    myQueueItem,
    myQueueItems,
    siteConfig,
    checkInAppointment,
    openBookingModal,
  } = useClinic();

  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [assistanceModalOpen, setAssistanceModalOpen] = useState(false);
  const [displayMode, setDisplayMode] = useState<'stepper' | 'detailed'>('stepper');
  const [selectedQueueItemId, setSelectedQueueItemId] = useState<string>('');
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [checkInError, setCheckInError] = useState<string | null>(null);

  const lastUpdatedMs = queueState.lastUpdatedAt
    ? new Date(queueState.lastUpdatedAt).getTime()
    : Date.now();
  const minutesSinceUpdate = Math.max(0, Math.round((Date.now() - lastUpdatedMs) / 60000));
  const isStale = minutesSinceUpdate > 15;
  const formattedUpdatedTime = queueState.lastUpdatedAt
    ? new Date(queueState.lastUpdatedAt).toLocaleTimeString(
        language === 'FR' ? 'fr-CA' : [],
        { hour: '2-digit', minute: '2-digit' }
      )
    : tr('Just now', "À l'instant");

  const formatPositionText = (pos: number) => {
    if (pos === 1) return t.queue.pos1st;
    if (pos === 2) return t.queue.pos2nd;
    if (pos === 3) return t.queue.pos3rd;
    return t.queue.posNth.replace('{n}', String(pos));
  };

  // Find upcoming appointments for empty-queue context
  const upcomingAppointments = appointments
    .filter((a) => a.status === 'upcoming')
    .sort((a, b) => a.date.localeCompare(b.date));

  const readyTodayAppointment = upcomingAppointments.find(
    (a) => getAppointmentProximity(a.date, a.time, a.timezone || currentUser.timezone, language).canCheckIn
  );
  const nextFutureAppointment = upcomingAppointments.find(
    (a) => getAppointmentProximity(a.date, a.time, a.timezone || currentUser.timezone, language).isFutureDay
  );

  const handleQuickCheckIn = async (appointmentId: string) => {
    setCheckInBusy(true);
    setCheckInError(null);
    const res = await checkInAppointment(appointmentId);
    setCheckInBusy(false);
    if (!res.ok) {
      setCheckInError(
        res.error
          ? translateTerm(res.error, language)
          : tr(
              'Check-in is not open for this appointment yet.',
              "L'enregistrement n'est pas encore ouvert pour ce rendez-vous."
            )
      );
    }
  };

  // Clean Standby State when the patient is NOT in any active live queue
  if (!myQueueItem) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto">
        <div className="bg-white rounded-2xl p-6 sm:p-8 border border-slate-200/80 shadow-xs text-center space-y-5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold tracking-wide">
            <Tv className="w-3.5 h-3.5 text-slate-500" />
            <span>
              {tr('LIVE QUEUE STANDBY · NOT IN LINE', 'FILE EN ATTENTE · HORS FILE')}
            </span>
          </div>

          <div className="max-w-lg mx-auto space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
              {tr(
                'You are not currently in a live queue',
                "Vous n'êtes actuellement dans aucune file en direct"
              )}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {tr(
                'Your live queue tracker stays clear until you have an appointment close to the day and time of your visit and are checked in or soon to be called up.',
                "Votre suivi de file reste vide tant que vous n'avez pas de rendez-vous le jour même et que vous n'êtes pas enregistré ou près d'être appelé."
              )}
            </p>
          </div>

          {checkInError && (
            <div className="max-w-md mx-auto p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {checkInError}
            </div>
          )}

          {readyTodayAppointment ? (
            <div className="max-w-md mx-auto p-4 rounded-2xl bg-[var(--cf-primary-light)]/60 border border-[var(--cf-primary)]/30 text-left space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--cf-primary-dark)]">
                  {tr('Visit Scheduled Today', "Visite prévue aujourd'hui")}
                </span>
                <span className="text-xs font-mono font-bold text-slate-800 tabular-nums">
                  {readyTodayAppointment.time}
                </span>
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {translateTerm(readyTodayAppointment.doctorName, language)}
                  {readyTodayAppointment.bookedForOther && (
                    <span className="ml-2 text-xs font-bold text-[var(--cf-primary-dark)]">
                      ({tr('For', 'Pour')} {readyTodayAppointment.patientName})
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  {translateTerm(readyTodayAppointment.clinicName || '', language)} ·{' '}
                  {translateTerm(readyTodayAppointment.type, language)}
                </p>
              </div>
              <button
                type="button"
                disabled={checkInBusy}
                onClick={() => handleQuickCheckIn(readyTodayAppointment.id)}
                className="w-full min-h-[46px] py-2.5 px-4 bg-[var(--cf-button)] hover:brightness-95 disabled:opacity-50 text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs inline-flex items-center justify-center gap-2 transition"
              >
                <Smartphone className="w-4 h-4" />
                <span>
                  {checkInBusy
                    ? tr('Checking In...', 'Enregistrement...')
                    : tr('Check In & Enter Live Queue', "S'enregistrer et rejoindre la file")}
                </span>
              </button>
            </div>
          ) : nextFutureAppointment ? (
            <div className="max-w-md mx-auto p-4 rounded-2xl bg-slate-50 border border-slate-200 text-left space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {tr('Next Scheduled Visit', 'Prochaine visite planifiée')}
              </p>
              <p className="text-sm font-bold text-slate-900">
                {translateTerm(nextFutureAppointment.doctorName, language)} ·{' '}
                <span className="font-mono tabular-nums">{nextFutureAppointment.date}</span>
              </p>
              {nextFutureAppointment.bookedForOther && (
                <p className="text-xs font-semibold text-[var(--cf-primary-dark)]">
                  {tr('Patient:', 'Patient :')} {nextFutureAppointment.patientName}
                  {nextFutureAppointment.patientRelationship
                    ? ` (${translateTerm(nextFutureAppointment.patientRelationship, language)})`
                    : ''}
                </p>
              )}
              <p className="text-xs text-slate-600">
                {tr('Time slot:', 'Créneau :')}{' '}
                <strong className="font-mono">{nextFutureAppointment.time}</strong>
              </p>
              <p className="text-xs text-slate-500 pt-1 leading-relaxed">
                {language === 'FR' ? (
                  <>
                    La position dans la file et l'enregistrement s'activeront automatiquement le{' '}
                    <strong>{nextFutureAppointment.date}</strong> peu avant votre rendez-vous.
                  </>
                ) : (
                  <>
                    Live queue position and check-in will activate automatically on{' '}
                    <strong>{nextFutureAppointment.date}</strong> shortly before the appointment.
                  </>
                )}
              </p>
            </div>
          ) : (
            <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => openBookingModal()}
                className="min-h-[46px] px-5 py-2.5 bg-[var(--cf-button)] hover:brightness-95 text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs inline-flex items-center gap-2 transition"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>{tr('Book an Appointment', 'Prendre un rendez-vous')}</span>
              </button>
            </div>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-[var(--cf-primary-light)]/60 border border-[var(--cf-primary)]/25 flex items-start gap-3">
          <Info className="w-5 h-5 text-[var(--cf-primary-dark)] shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            <p className="font-bold text-slate-900 mb-0.5">
              {tr('How Live Queue Works', 'Comment fonctionne la file en direct')}
            </p>
            <p>{translateTerm(siteConfig.queueDisclaimer, language)}</p>
          </div>
        </div>

        <FrontDeskAssistanceModal
          isOpen={assistanceModalOpen}
          onClose={() => setAssistanceModalOpen(false)}
        />
      </div>
    );
  }

  const userQueue =
    myQueueItems.find((q) => q.id === selectedQueueItemId) || myQueueItem;
  const userPosition = userQueue.position;
  const estWait = userQueue.estWaitMinutes ?? userPosition * 5;
  const assignedDoc = translateTerm(userQueue.assignedDoctor || 'Clinic Physician', language);
  const reason = translateTerm(userQueue.reasonForVisit || 'Consultation', language);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {myQueueItems.length > 1 && (
        <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700">
            {tr('Active Queue Entries', 'Inscriptions actives en file')} ({myQueueItems.length}):
          </span>
          <div className="flex flex-wrap gap-2">
            {myQueueItems.map((entry) => {
              const active = entry.id === userQueue.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSelectedQueueItemId(entry.id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition ${
                    active
                      ? 'bg-[var(--cf-primary)] border-[var(--cf-primary)] text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[var(--cf-primary)]'
                  }`}
                >
                  {entry.patientName} (#{entry.position})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {userQueue.bookedForOther && (
        <div className="p-3.5 rounded-2xl bg-[var(--cf-primary-light)] border border-[var(--cf-primary)]/30 text-xs sm:text-sm font-semibold text-[var(--cf-primary-dark)]">
          {tr('Tracking Live Queue for', 'Suivi de la file en direct pour')}{' '}
          <strong>{userQueue.patientName}</strong>
          {userQueue.patientRelationship
            ? ` (${translateTerm(userQueue.patientRelationship, language)})`
            : ''}
        </div>
      )}

      {/* Delay / On-Time Schedule Alert Banner */}
      {queueState.scheduleStatus === 'delayed' ? (
        <div
          role="status"
          className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-3 shadow-2xs"
        >
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm space-y-0.5">
            <p className="font-bold">
              {language === 'FR'
                ? `Mise à jour de l'horaire : retard d'environ ${queueState.delayMinutes} minutes`
                : `Clinic Schedule Update: Running ~${queueState.delayMinutes} Minutes Behind`}
            </p>
            <p className="text-amber-900">
              {queueState.delayNote ||
                tr(
                  'Thank you for your patience — your wait time estimate reflects this delay.',
                  "Merci pour votre patience — l'estimation de votre attente tient compte de ce délai."
                )}
            </p>
          </div>
        </div>
      ) : (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3 text-xs sm:text-sm font-semibold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              {tr("Clinic Schedule: Running On Time", "Horaire clinique : à l'heure")}
            </span>
          </div>
          <span className="text-xs text-emerald-800 inline-flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            {tr('Auto-updating live', 'Mise à jour automatique en direct')}
          </span>
        </div>
      )}

      {/* Explicit Queue Explanation & Estimate Disclaimer */}
      <div className="p-4 rounded-2xl bg-[var(--cf-primary-light)]/75 border border-[var(--cf-primary)]/30 flex items-start gap-3">
        <Info className="w-5 h-5 text-[var(--cf-primary-dark)] shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
          <p className="font-bold text-slate-900 mb-0.5">
            {tr(
              'What is the Live Queue Tracker? (Estimate Only)',
              "Qu'est-ce que le suivi de file en direct ? (Estimation seulement)"
            )}
          </p>
          <p>{translateTerm(siteConfig.queueDisclaimer, language)}</p>
        </div>
      </div>

      {/* View Switcher & Freshness Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-sm font-bold text-slate-800">{t.queue.engineTitle}</span>
          </div>
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>
              {tr('Last updated at', 'Dernière mise à jour à')}{' '}
              <strong>{formattedUpdatedTime}</strong>
              {isStale
                ? tr(
                    ' (Waiting on latest front-desk update — please check with reception)',
                    " (En attente de mise à jour — veuillez vérifier auprès de l'accueil)"
                  )
                : ''}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-medium w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setDisplayMode('stepper')}
              className={`flex-1 sm:flex-initial min-h-[40px] px-3.5 py-1.5 rounded-lg transition ${
                displayMode === 'stepper'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.queue.progressView}
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('detailed')}
              className={`flex-1 sm:flex-initial min-h-[40px] px-3.5 py-1.5 rounded-lg transition ${
                displayMode === 'detailed'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.queue.detailedCard}
            </button>
          </div>
        </div>
      </div>

      {displayMode === 'stepper' ? (
        <div className="space-y-6">
          {/* Top Metric Card */}
          <div className="bg-white rounded-2xl p-4 sm:p-7 border border-slate-200/80 shadow-xs">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] sm:text-xs font-bold tracking-wide mb-5 sm:mb-6">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span>
                {t.queue.liveQueueBadge} · {tr('ESTIMATE', 'ESTIMATION')}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:gap-8 divide-x divide-slate-100">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  {t.queue.yourPosition}
                </p>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-3xl sm:text-5xl font-extrabold text-slate-900 font-mono tabular-nums">
                    {userPosition}
                  </span>
                  {userPosition === 1 && (
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                      {t.queue.nowCalling}
                    </span>
                  )}
                  {userPosition === 2 && (
                    <span className="text-xs font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded">
                      {t.queue.youreNext}
                    </span>
                  )}
                </div>
              </div>

              <div className="pl-4 sm:pl-8 min-w-0">
                <p className="text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  {tr('Est. Wait Time', 'Attente est.')}
                </p>
                <div className="flex items-baseline gap-1 flex-wrap">
                  <span className="text-3xl sm:text-5xl font-extrabold text-slate-900 font-mono tabular-nums">
                    ~{estWait}
                  </span>
                  <span className="text-base sm:text-2xl font-bold text-slate-600">
                    {t.common.minutesShort}
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1 leading-snug">
                  {tr(
                    'Estimate only — varies with consultation length',
                    'Estimation seulement — varie selon les consultations'
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Visit Progress Stepper Card */}
          <div className="bg-white rounded-2xl p-4 sm:p-7 border border-slate-200/80 shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-5 sm:mb-6">
              {t.queue.visitProgress}
            </p>

            <div className="relative flex items-start justify-between max-w-xl mx-auto px-1 sm:px-4">
              <div className="absolute left-10 right-10 sm:left-12 sm:right-12 top-4 h-0.5 bg-slate-200 z-0">
                <div
                  className="h-full bg-emerald-500 transition-all duration-500"
                  style={{ width: userPosition <= 1 ? '100%' : '50%' }}
                />
              </div>

              <div className="relative z-10 flex flex-col items-center w-20 sm:w-24 text-center">
                <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <span className="text-[11px] sm:text-xs font-semibold text-slate-800 mt-2 leading-tight">
                  {t.queue.checkedIn}
                </span>
              </div>

              <div className="relative z-10 flex flex-col items-center w-20 sm:w-24 text-center">
                <div className="w-8 h-8 rounded-full flex items-center justify-center bg-emerald-500 text-white ring-4 ring-emerald-100">
                  <span className="w-2.5 h-2.5 rounded-full bg-white" />
                </div>
                <span className="text-[11px] sm:text-xs font-semibold text-emerald-700 mt-2 leading-tight">
                  {t.queue.inQueue}
                </span>
              </div>

              <div className="relative z-10 flex flex-col items-center w-20 sm:w-24 text-center">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                    userPosition <= 1
                      ? 'bg-emerald-500 text-white ring-4 ring-emerald-100'
                      : 'bg-slate-200 text-slate-400'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                </div>
                <span
                  className={`text-[11px] sm:text-xs font-semibold mt-2 leading-tight ${
                    userPosition <= 1 ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {t.queue.examRoom}
                </span>
              </div>
            </div>
          </div>

          {/* Privacy-Protected Live Status Card (Other patients are anonymized) */}
          <div className="bg-white rounded-2xl p-4 sm:p-7 border border-slate-200/80 shadow-xs max-w-xl">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-4">
              {t.queue.liveStatus}
            </h3>

            <div className="space-y-3">
              {queue.slice(0, Math.max(3, userPosition)).map((qItem) => {
                const isOwn = qItem.isCurrentUser || qItem.patientId === currentUser.id;
                const isFocused = qItem.id === userQueue.id;
                return (
                  <div
                    key={qItem.id}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                      isFocused
                        ? 'border-[var(--cf-primary)] bg-[var(--cf-primary-light)]/75 ring-1 ring-[var(--cf-primary)]/40'
                        : isOwn
                        ? 'border-[var(--cf-primary)]/40 bg-[var(--cf-primary-light)]/40'
                        : 'border-slate-200/80 bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          qItem.status === 'in-exam' ? 'bg-emerald-500' : 'bg-[var(--cf-primary)]'
                        }`}
                      />
                      <div>
                        <p className="text-xs sm:text-sm font-bold text-slate-900">
                          {isOwn
                            ? qItem.bookedForOther
                              ? `${qItem.patientName} (${qItem.patientRelationship ? translateTerm(qItem.patientRelationship, language) : tr('Booked by you', 'Réservé par vous')})`
                              : `${qItem.patientName || currentUser.name} (${tr('Your Turn', 'Votre tour')})`
                            : `Patient #${qItem.position}`}
                        </p>
                        <p className="text-xs text-slate-600">
                          {translateTerm(qItem.room || '', language)} ·{' '}
                          {qItem.status === 'in-exam'
                            ? tr('In Exam Room Now', "En salle d'examen maintenant")
                            : `${tr('Est.', 'Est.')} ~${qItem.estWaitMinutes} min`}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5">
              <button
                type="button"
                onClick={() => setAssistanceModalOpen(true)}
                className="w-full min-h-[48px] py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-bold rounded-xl transition"
              >
                {t.queue.needFrontDesk}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-2 sm:py-4">
          <div className="w-full max-w-xl bg-white rounded-2xl p-4 sm:p-8 border border-slate-200 shadow-sm space-y-4 sm:space-y-5">
            <div className="flex justify-between items-start gap-4 py-2 border-b border-slate-100">
              <span className="text-xs sm:text-sm font-semibold text-slate-500 shrink-0">
                {tr('Patient', 'Patient')}
              </span>
              <span className="text-sm sm:text-base font-bold text-slate-900 text-right">
                {userQueue.patientName || currentUser.name}
                {userQueue.bookedForOther && userQueue.patientRelationship
                  ? ` (${translateTerm(userQueue.patientRelationship, language)})`
                  : ''}
              </span>
            </div>

            <div className="flex justify-between items-start gap-4 py-2 border-b border-slate-100">
              <span className="text-xs sm:text-sm font-semibold text-slate-500 shrink-0">
                {t.queue.assignedDoctor}
              </span>
              <span className="text-sm sm:text-base font-bold text-slate-900 text-right">
                {assignedDoc}
              </span>
            </div>

            <div className="flex justify-between items-start gap-4 py-2 border-b border-slate-100">
              <span className="text-xs sm:text-sm font-semibold text-slate-500 shrink-0">
                {t.queue.currentPositionInLine}
              </span>
              <span className="text-sm sm:text-base font-bold text-slate-900 font-mono tabular-nums text-right">
                {formatPositionText(userPosition)}
              </span>
            </div>

            <div className="flex justify-between items-start gap-4 py-2 border-b border-slate-100">
              <span className="text-xs sm:text-sm font-semibold text-slate-500">
                {tr('Est. Wait Time (Estimate Only)', "Temps d'attente est. (Estimation)")}
              </span>
              <span className="text-sm sm:text-base font-bold text-slate-900 font-mono tabular-nums text-right whitespace-nowrap shrink-0">
                ~{estWait} {t.common.min}
              </span>
            </div>

            <div className="flex justify-between items-start gap-4 py-2">
              <span className="text-xs sm:text-sm font-semibold text-slate-500 shrink-0">
                {t.queue.reasonForVisit}
              </span>
              <span className="text-sm sm:text-base font-bold text-slate-900 text-right">
                {reason}
              </span>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setAssistanceModalOpen(true)}
                className="w-full min-h-[48px] py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold rounded-xl transition"
              >
                {t.queue.needFrontDesk}
              </button>
            </div>
          </div>
        </div>
      )}

      <FrontDeskAssistanceModal
        isOpen={assistanceModalOpen}
        onClose={() => setAssistanceModalOpen(false)}
      />
    </div>
  );
};
