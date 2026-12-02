import React, { useState } from 'react';
import {
  ChevronRight,
  ChevronLeft,
  Smartphone,
  Sparkles,
  BellRing,
  Tv,
  CalendarPlus,
  MapPin,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Download,
  X,
  Send,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { CheckInModal } from '../modals/CheckInModal';
import { WaitlistModal } from '../modals/WaitlistModal';
import { RemindersModal } from '../modals/RemindersModal';
import { PWAInstallButton } from '../pwa/PWAInstallBanner';
import { translateDayLabel, translateTerm } from '../../i18n/translations';
import { getAppointmentProximity } from '../../utils/appointmentProximity';

export const DashboardView: React.FC = () => {
  const {
    language,
    t,
    currentUser,
    userRole,
    appointments,
    referrals,
    personalReminders,
    setActiveTab,
    setSelectedDate,
    openBookingModal,
    searchQuery,
    highlightedAppointmentId,
    siteConfig,
    activeClinic,
    savedClinic,
    queueState,
    myQueueItem,
    submitPatientIntakeResponse,
    latestBookingConfirmation,
    dismissBookingConfirmation,
  } = useClinic();

  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const showClinicContext = userRole !== 'patient' || Boolean(savedClinic);
  const pendingReferrals = referrals.filter((r) => r.status === 'pending');

  const [checkInModalOpen, setCheckInModalOpen] = useState(false);
  const [waitlistModalOpen, setWaitlistModalOpen] = useState(false);
  const [remindersModalOpen, setRemindersModalOpen] = useState(false);
  const [aptPage, setAptPage] = useState(0);
  const [intakeReplyMap, setIntakeReplyMap] = useState<Record<string, string>>({});
  const [intakeSentId, setIntakeSentId] = useState<string | null>(null);

  const filteredAppointments = appointments.filter((apt) => {
    if (apt.status === 'cancelled') return false;
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      apt.doctorName.toLowerCase().includes(q) ||
      apt.doctorSpecialty.toLowerCase().includes(q) ||
      apt.type.toLowerCase().includes(q) ||
      apt.dayLabel.toLowerCase().includes(q) ||
      apt.patientName.toLowerCase().includes(q) ||
      (apt.patientRelationship ? apt.patientRelationship.toLowerCase().includes(q) : false)
    );
  });

  const activeRemindersCount = personalReminders.filter((r) => r.enabled).length;

  const pageSize = 3;
  const totalPages = Math.max(1, Math.ceil(filteredAppointments.length / pageSize));
  const safePage = Math.min(aptPage, totalPages - 1);
  const visibleAppointments = filteredAppointments.slice(
    safePage * pageSize,
    safePage * pageSize + pageSize
  );

  const enabledFeatureCards = [
    siteConfig.features.enableSmartWaitlist && {
      key: 'waitlist',
      icon: Sparkles,
      title: t.dashboard.smartWaitlist,
      desc: t.dashboard.smartWaitlistDesc,
      cta: t.dashboard.joinWaitlist,
      onClick: () => setWaitlistModalOpen(true),
    },
    siteConfig.features.enableVirtualCheckIn && {
      key: 'checkin',
      icon: Smartphone,
      title: t.dashboard.virtualCheckIn,
      desc: t.dashboard.virtualCheckInDesc,
      cta: t.dashboard.checkInNow,
      onClick: () => setCheckInModalOpen(true),
    },
    siteConfig.features.enableReminders && {
      key: 'reminders',
      icon: BellRing,
      title: tr('Notification Settings & Tester', 'Paramètres et test de notifications'),
      desc: tr(
        'Test email/SMS alerts right away and check scheduled messages.',
        'Testez les alertes courriel/SMS immédiatement et consultez les envois planifiés.'
      ),
      cta: tr('Open Notification Tester', 'Ouvrir le testeur de notifications'),
      onClick: () => setRemindersModalOpen(true),
    },
  ].filter(Boolean) as {
    key: string;
    icon: React.ComponentType<{ className?: string }>;
    title: string;
    desc: string;
    cta: string;
    onClick: () => void;
  }[];

  const handleDownloadBookedICS = () => {
    if (!latestBookingConfirmation) return;
    const apt = latestBookingConfirmation.appointment;
    const cleanDate = apt.date.replace(/-/g, '');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ClinicFlow//Appointment//EN',
      'BEGIN:VEVENT',
      `SUMMARY:${apt.type}${apt.bookedForOther ? ` for ${apt.patientName}` : ''} with ${apt.doctorName}`,
      `DTSTART;VALUE=DATE:${cleanDate}`,
      `LOCATION:${apt.clinicName || (savedClinic ? savedClinic.name : 'Clinic')}${
        apt.clinicAddress || savedClinic?.address ? ` - ${apt.clinicAddress || savedClinic?.address}` : ''
      }`,
      `DESCRIPTION:${
        apt.bookedForOther
          ? `Patient: ${apt.patientName}${apt.patientRelationship ? ` (${apt.patientRelationship})` : ''}. Booked by ${apt.bookedByName || currentUser.name}. `
          : ''
      }Appointment confirmed on ${apt.date} at ${apt.time}.`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `appointment-${apt.date}.ics`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {latestBookingConfirmation && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-bold text-emerald-950">
                {tr('Appointment Confirmed', 'Rendez-vous confirmé')}
                {latestBookingConfirmation.appointment.bookedForOther
                  ? ` ${tr('for', 'pour')} ${latestBookingConfirmation.appointment.patientName}`
                  : ''}
                !
              </p>
              <p className="text-xs sm:text-sm text-emerald-900 mt-0.5 leading-snug">
                {translateTerm(
                  latestBookingConfirmation.appointment.clinicName ||
                    (savedClinic ? savedClinic.name : tr('Clinic', 'Clinique')),
                  language
                )}{' '}
                ·{' '}
                <span className="font-semibold tabular-nums">
                  {latestBookingConfirmation.appointment.date} {tr('at', 'à')}{' '}
                  {latestBookingConfirmation.appointment.time}
                </span>{' '}
                {tr('with', 'avec')}{' '}
                {translateTerm(latestBookingConfirmation.appointment.doctorName, language)}
                {latestBookingConfirmation.appointment.bookedForOther &&
                  latestBookingConfirmation.appointment.patientRelationship && (
                    <span className="ml-1.5 text-xs font-semibold text-emerald-800">
                      (
                      {translateTerm(
                        latestBookingConfirmation.appointment.patientRelationship,
                        language
                      )}
                      )
                    </span>
                  )}
              </p>
              {latestBookingConfirmation.deliveryDetail && (
                <p className="text-[11px] text-emerald-800 mt-1 break-words">
                  {latestBookingConfirmation.deliveryDetail}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
            <button
              type="button"
              onClick={handleDownloadBookedICS}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100/60 text-emerald-900 text-xs font-bold transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{tr('Add to Calendar', 'Ajouter au calendrier')}</span>
            </button>
            <button
              type="button"
              onClick={dismissBookingConfirmation}
              className="p-2 rounded-lg text-emerald-700 hover:bg-emerald-100 transition"
              aria-label={tr('Dismiss confirmation', 'Fermer la confirmation')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {siteConfig.features.showHeroBanner && (
        <div
          className="relative rounded-2xl text-white p-5 sm:p-7 overflow-hidden shadow-sm min-h-[144px] flex flex-col justify-center border border-white/15"
          style={{ backgroundColor: siteConfig.theme.bannerColor || '#204070' }}
        >
          <div className="absolute right-0 top-0 bottom-0 w-2/3 pointer-events-none opacity-30">
            <svg viewBox="0 0 400 300" className="w-full h-full object-cover">
              <circle cx="350" cy="150" r="95" fill="none" stroke="#58c4d4" strokeWidth="2" />
              <circle cx="350" cy="150" r="155" fill="none" stroke="#58c4d4" strokeWidth="1.2" opacity="0.65" />
              <circle cx="350" cy="150" r="215" fill="none" stroke="#f0604c" strokeWidth="1.2" opacity="0.45" />
            </svg>
          </div>

          <div className="relative z-10 max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-[#7ee0ee] mb-1.5">
              {showClinicContext
                ? `${translateTerm(activeClinic.name, language)} · ${activeClinic.city}`
                : tr('ClinicFlow Lite · Multi-Clinic Care', 'ClinicFlow Lite · Soins multicliniques')}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight mb-1.5">
              {translateTerm(siteConfig.heroTitle, language)}
            </h2>
            <p className="text-xs sm:text-sm text-slate-100/95 leading-relaxed">
              {translateTerm(siteConfig.heroSubtitle, language)}
            </p>
          </div>
        </div>
      )}

      {/* Two Simple Primary Actions for Older Adults & Mobile Users */}
      <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--cf-primary)] break-words">
              {showClinicContext
                ? `${translateTerm(activeClinic.name, language)} · ${activeClinic.city}`
                : tr('ClinicFlow Lite · Patient Portal', 'ClinicFlow Lite · Portail patient')}
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5 leading-snug">
              {tr('What would you like to do today?', "Que souhaitez-vous faire aujourd'hui ?")}
            </h2>
          </div>
          <div className="self-start sm:self-auto shrink-0">
            <PWAInstallButton compact />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => openBookingModal()}
            className="w-full min-h-[64px] p-3.5 sm:p-5 rounded-2xl bg-[var(--cf-button)] hover:brightness-95 text-white shadow-sm transition active:scale-[0.99] flex items-center justify-between gap-3 sm:gap-4 text-left"
          >
            <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <CalendarPlus className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
              </div>
              <div className="min-w-0">
                <span className="block text-base sm:text-lg font-extrabold leading-tight">
                  1. {t.dashboard.bookAppointment}
                </span>
                <span className="block text-xs sm:text-sm text-white/90 mt-0.5 leading-snug">
                  {tr(
                    'Pick a date, time, and reminder alerts',
                    'Choisissez une date, une heure et des rappels'
                  )}
                </span>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 shrink-0 text-white/90" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reminders')}
            className="w-full min-h-[64px] p-3.5 sm:p-5 rounded-2xl bg-[var(--cf-secondary)] hover:brightness-110 text-white shadow-sm transition active:scale-[0.99] flex items-center justify-between gap-3 sm:gap-4 text-left"
          >
            <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5 sm:w-6 sm:h-6 text-[#7ee0ee]" />
              </div>
              <div className="min-w-0">
                <span className="block text-base sm:text-lg font-extrabold leading-tight">
                  2. {tr('Set a Reminder', 'Créer un rappel')}
                </span>
                <span className="block text-xs sm:text-sm text-white/90 mt-0.5 leading-snug">
                  {activeRemindersCount > 0
                    ? language === 'FR'
                      ? `${activeRemindersCount} rappel${activeRemindersCount === 1 ? '' : 's'} courriel/SMS actif${activeRemindersCount === 1 ? '' : 's'}`
                      : `${activeRemindersCount} active email/SMS reminder${activeRemindersCount === 1 ? '' : 's'}`
                    : tr(
                        'One-time, daily, or weekly email/SMS alerts',
                        'Alertes courriel/SMS uniques, quotidiennes ou hebdo'
                      )}
                </span>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 shrink-0 text-white/90" />
          </button>
        </div>

        {showClinicContext ? (
          <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-slate-600">
            <span className="inline-flex items-start gap-1.5">
              <MapPin className="w-4 h-4 text-[var(--cf-primary)] shrink-0 mt-0.5" />
              <span className="leading-snug">{activeClinic.address}</span>
            </span>
            <span className="inline-flex items-start gap-1.5">
              <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{translateTerm(activeClinic.hours, language)}</span>
            </span>
          </div>
        ) : (
          <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
            <span className="inline-flex items-start gap-1.5">
              <MapPin className="w-4 h-4 text-[var(--cf-primary)] shrink-0 mt-0.5" />
              <span className="leading-snug">
                {tr(
                  'No usual clinic saved yet — you will be prompted to pick a clinic when you book an appointment.',
                  'Aucune clinique habituelle enregistrée — vous pourrez choisir une clinique lors de votre réservation.'
                )}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="text-xs font-bold text-[var(--cf-primary)] hover:underline self-start sm:self-auto shrink-0"
            >
              {tr('Set Usual Clinic', 'Définir la clinique habituelle')}
            </button>
          </div>
        )}
      </div>

      {/* Specialist Referrals (shown when clinician sends a referral for this patient) */}
      {pendingReferrals.length > 0 && (
        <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Send className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
                <span>
                  {tr('Specialist Referrals', 'Références vers spécialistes')} ({pendingReferrals.length})
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  'A clinician referred you to see a specialist. Pick an open slot on their schedule below.',
                  'Un clinicien vous a référé à un spécialiste. Choisissez un créneau libre dans son horaire ci-dessous.'
                )}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {pendingReferrals.map((ref) => (
              <div
                key={ref.id}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-slate-900">
                      {translateTerm(ref.toDoctorName, language)} ({translateTerm(ref.toDoctorSpecialty, language)})
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        ref.priority === 'urgent'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-white text-slate-600 border border-slate-200'
                      }`}
                    >
                      {translateTerm(ref.priority, language)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {tr('Referred by', 'Référé par')} {translateTerm(ref.fromDoctorName, language)} · {ref.reason}
                  </p>
                  {ref.notes && (
                    <p className="text-[11px] text-slate-500">{ref.notes}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    openBookingModal({
                      doctor: ref.toDoctorId,
                      referralId: ref.id,
                    })
                  }
                  className="px-4 py-2 min-h-[40px] rounded-xl bg-[var(--cf-button)] hover:brightness-95 text-white text-xs font-bold transition whitespace-nowrap shrink-0"
                >
                  {tr('Book Referred Visit', 'Réserver la consultation référée')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols): Clinic Availabilities & Queue Estimate Summary */}
        <div className="lg:col-span-7 space-y-6">
          {/* Clinic Availabilities & Live Queue Strip */}
          <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">{t.dashboard.availabilities}</h3>
              <button
                type="button"
                onClick={() => setActiveTab('calendar')}
                className="min-h-[44px] px-2 text-xs sm:text-sm font-bold text-[var(--cf-primary)] hover:underline flex items-center gap-1 whitespace-nowrap shrink-0 transition"
              >
                <span>{tr('View Full Calendar', 'Voir le calendrier complet')}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {siteConfig.features.enableLiveQueue && (() => {
              const readyTodayApt = appointments.find(
                (a) =>
                  a.status === 'upcoming' &&
                  getAppointmentProximity(a.date, a.time, a.timezone || currentUser.timezone, language).canCheckIn
              );
              const futureApt = appointments.find(
                (a) =>
                  a.status === 'upcoming' &&
                  getAppointmentProximity(a.date, a.time, a.timezone || currentUser.timezone, language).isFutureDay
              );
              return (
                <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-start sm:items-center gap-2 text-sm font-bold text-slate-900">
                      <Tv className="w-4 h-4 text-[var(--cf-primary)] shrink-0 mt-0.5 sm:mt-0" />
                      <span className="leading-snug">
                        {myQueueItem
                          ? `${tr('Queue Estimate', 'Estimation de file')}${myQueueItem.bookedForOther ? ` (${myQueueItem.patientName})` : ''}: #${myQueueItem.position} (~${myQueueItem.estWaitMinutes ?? myQueueItem.position * 5} ${tr('min est.', 'min est.')})`
                          : readyTodayApt
                          ? `${tr('Live Queue: Visit Today', "File en direct : visite aujourd'hui")}${readyTodayApt.bookedForOther ? ` ${tr('for', 'pour')} ${readyTodayApt.patientName}` : ''} — ${tr('Ready to Check In', "Prêt pour l'enregistrement")}`
                          : tr('Live Queue: Not Currently In Line', "File en direct : pas encore en file")}
                      </span>
                    </div>
                    {myQueueItem ? (
                      queueState.scheduleStatus === 'delayed' ? (
                        <p className="text-xs font-semibold text-amber-800 flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>
                            {language === 'FR'
                              ? `Retard estimé d'environ ${queueState.delayMinutes} min`
                              : `Running ~${queueState.delayMinutes} min behind schedule`}
                            {queueState.delayNote ? ` — ${queueState.delayNote}` : ''}
                          </span>
                        </p>
                      ) : (
                        <p className="text-xs text-emerald-700 font-semibold leading-snug">
                          {tr(
                            'Clinic schedule is currently on time (Live auto-updating)',
                            "L'horaire de la clinique est à l'heure (mise à jour en direct)"
                          )}
                        </p>
                      )
                    ) : (
                      <p className="text-xs text-slate-500 leading-snug">
                        {readyTodayApt
                          ? language === 'FR'
                            ? `Enregistrez-vous pour le rendez-vous de ${readyTodayApt.bookedForOther ? readyTodayApt.patientName : 'votre visite'} à ${readyTodayApt.time} lorsque vous êtes prêt.`
                            : `Check in for ${readyTodayApt.bookedForOther ? `${readyTodayApt.patientName}'s` : 'your'} ${readyTodayApt.time} visit when you are ready to join the line.`
                          : futureApt
                          ? language === 'FR'
                            ? `S'active le ${futureApt.date} peu avant la visite${futureApt.bookedForOther ? ` de ${futureApt.patientName}` : ''}.`
                            : `Activates near ${futureApt.bookedForOther ? `${futureApt.patientName}'s` : 'your'} ${futureApt.date} visit when soon to be called up.`
                          : tr(
                              'Blank until you book a visit close to today and are soon to be called up.',
                              "Reste vide jusqu'à ce qu'un rendez-vous du jour approche de l'appel."
                            )}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('queue')}
                    className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs sm:text-sm font-bold text-slate-800 shrink-0 transition text-center"
                  >
                    {tr('Open Live Tracker', 'Ouvrir le suivi en direct')}
                  </button>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Right Column (5 cols): Upcoming Appointments */}
        <div className="lg:col-span-5">
          <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-base font-bold text-slate-900">{t.dashboard.upcomingAppointments}</h3>
              <button
                type="button"
                onClick={() => setActiveTab('calendar')}
                className="min-h-[44px] px-2 text-xs sm:text-sm font-bold text-slate-600 hover:text-[var(--cf-primary)] flex items-center gap-1 whitespace-nowrap shrink-0 transition"
              >
                <span>{t.common.viewAll}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Real Appointment List Pagination Controls */}
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 py-2 border-b border-slate-100 mb-3">
              <span>{tr('Scheduled Visits', 'Visites planifiées')} ({filteredAppointments.length})</span>
              <div className="flex items-center gap-1 text-slate-500">
                <button
                  type="button"
                  onClick={() => setAptPage((p) => Math.max(0, p - 1))}
                  disabled={safePage === 0}
                  className="p-2 hover:text-slate-800 rounded hover:bg-slate-100 disabled:opacity-35"
                  aria-label={tr('Previous appointments', 'Rendez-vous précédents')}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs tabular-nums px-1">
                  {safePage + 1}/{totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setAptPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={safePage >= totalPages - 1}
                  className="p-2 hover:text-slate-800 rounded hover:bg-slate-100 disabled:opacity-35"
                  aria-label={tr('Next appointments', 'Rendez-vous suivants')}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {visibleAppointments.length === 0 ? (
                <div className="text-center py-6 space-y-3">
                  <p className="text-xs sm:text-sm text-slate-500">
                    {searchQuery
                      ? `${t.dashboard.noAppointmentsMatching} "${searchQuery}"`
                      : tr(
                          'You have no upcoming appointments yet.',
                          "Vous n'avez pas encore de rendez-vous à venir."
                        )}
                  </p>
                  {!searchQuery && (
                    <button
                      type="button"
                      onClick={() => openBookingModal()}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--cf-button)] text-white text-xs sm:text-sm font-bold"
                    >
                      {tr('Book Your First Visit', 'Réserver votre première visite')}
                    </button>
                  )}
                </div>
              ) : (
                visibleAppointments.map((apt, idx) => {
                  const dayLabelLocalized = translateDayLabel(apt.dayLabel, language);
                  const needsIntakeAction = apt.intakeStatus === 'intake-requested';
                  return (
                    <div
                      key={apt.id}
                      className={`rounded-xl border text-xs transition ${
                        apt.id === highlightedAppointmentId
                          ? 'bg-[var(--cf-primary-light)] border-[var(--cf-primary)] ring-2 ring-[var(--cf-primary)] shadow-md'
                          : needsIntakeAction
                          ? 'bg-[#edf2f9] border-[#204070]/30'
                          : idx === 0
                          ? 'bg-rose-50/40 border-rose-100'
                          : 'bg-white border-slate-100 shadow-2xs'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(apt.date);
                          setActiveTab('calendar');
                        }}
                        className="w-full text-left flex items-center justify-between p-3.5 min-h-[56px] cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-14 text-center py-1.5 px-1.5 rounded-lg bg-slate-50 border border-slate-200/60 shrink-0">
                            <span className="block text-[10px] text-slate-500 font-medium">
                              {dayLabelLocalized.split(' ')[0]}
                            </span>
                            <span className="block text-sm font-bold text-slate-800 leading-none tabular-nums">
                              {dayLabelLocalized.split(' ')[1] || apt.date.slice(-2)}
                            </span>
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-bold text-slate-900 text-xs sm:text-sm truncate">
                                {apt.unassigned
                                  ? tr(
                                      'Unassigned (Front Desk Matching)',
                                      "Non assigné (Attribution à l'accueil)"
                                    )
                                  : translateTerm(apt.doctorName, language)}
                              </p>
                              {apt.bookedForOther && (
                                <span className="px-1.5 py-0.5 rounded bg-[var(--cf-primary-light)] text-[var(--cf-primary-dark)] text-[10px] font-bold shrink-0">
                                  {tr('For', 'Pour')} {apt.patientName}
                                  {apt.patientRelationship
                                    ? ` · ${translateTerm(apt.patientRelationship, language)}`
                                    : ''}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 font-mono mt-0.5 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span>{apt.date}</span>
                              <span aria-hidden="true">·</span>
                              <span className="whitespace-nowrap">{apt.time}</span>
                            </p>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {translateTerm(
                                apt.clinicName ||
                                  (savedClinic ? savedClinic.name : tr('Clinic Visit', 'Visite en clinique')),
                                language
                              )}
                              {apt.clinicAddress ? ` — ${apt.clinicAddress}` : ''}
                            </p>
                          </div>
                        </div>

                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>

                      {needsIntakeAction && (
                        <div className="px-3.5 pb-3.5 pt-2 border-t border-[#204070]/15 space-y-2">
                          <p className="text-xs text-[#204070] leading-relaxed">
                            <strong>
                              {tr('Front Desk Request', "Demande de l'accueil")} (
                              {apt.intakeMeetingPreference}):
                            </strong>{' '}
                            {apt.intakeRequestMessage}
                          </p>
                          {apt.patientIntakeReply ? (
                            <p className="text-xs text-emerald-700 font-semibold">
                              {tr('Your response sent:', 'Votre réponse envoyée :')} "{apt.patientIntakeReply}"
                            </p>
                          ) : (
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={intakeReplyMap[apt.id] || ''}
                                onChange={(e) =>
                                  setIntakeReplyMap((prev) => ({ ...prev, [apt.id]: e.target.value }))
                                }
                                placeholder={tr(
                                  'Share brief info or confirm meeting time...',
                                  "Partagez une brève info ou confirmez l'heure..."
                                )}
                                className="min-w-0 flex-1 min-h-[42px] px-3 py-2 text-sm sm:text-xs rounded-lg border border-slate-300 bg-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const txt = (intakeReplyMap[apt.id] || '').trim();
                                  if (!txt) return;
                                  submitPatientIntakeResponse(apt.id, txt);
                                  setIntakeSentId(apt.id);
                                }}
                                className="px-4 py-2 min-h-[42px] rounded-lg bg-[#204070] hover:bg-[#173056] text-white text-xs font-bold shrink-0"
                              >
                                {tr('Send', 'Envoyer')}
                              </button>
                            </div>
                          )}
                          {intakeSentId === apt.id && (
                            <p className="text-xs font-semibold text-emerald-700">
                              {tr(
                                'Sent to front desk for doctor matching.',
                                "Envoyé à l'accueil pour l'attribution du médecin."
                              )}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Helpful Tools & Secondary Features Section */}
      {enabledFeatureCards.length > 0 && (
        <div className="bg-white rounded-2xl p-4 sm:p-7 border border-slate-200/80 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-5">
            <h3 className="text-base font-bold text-slate-900">
              {tr('Helpful Clinic Tools', 'Outils cliniques utiles')}
            </h3>
            <button
              type="button"
              onClick={() =>
                setActiveTab(siteConfig.features.enableLiveQueue ? 'queue' : 'calendar')
              }
              className="min-h-[44px] px-2 text-xs sm:text-sm font-bold text-slate-600 hover:text-[var(--cf-primary)] flex items-center gap-1 whitespace-nowrap shrink-0 transition"
            >
              <span>
                {siteConfig.features.enableLiveQueue ? t.nav.queue : t.header.availability}
              </span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div
            className={`grid grid-cols-1 gap-5 ${
              enabledFeatureCards.length === 1
                ? 'md:grid-cols-1'
                : enabledFeatureCards.length === 2
                ? 'md:grid-cols-2'
                : 'md:grid-cols-3'
            }`}
          >
            {enabledFeatureCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.key}
                  className="p-5 rounded-2xl bg-slate-50/70 border border-slate-100 flex flex-col justify-between hover:border-slate-200 transition"
                >
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-[var(--cf-primary-light)] text-[var(--cf-primary)] flex items-center justify-center mb-3">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 mb-1">{card.title}</h4>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{card.desc}</p>
                  </div>
                  <div className="pt-5">
                    <button
                      type="button"
                      onClick={card.onClick}
                      className="w-full min-h-[44px] py-2.5 px-4 bg-[var(--cf-button)] hover:brightness-95 text-white text-xs sm:text-sm font-bold rounded-xl shadow-2xs transition active:scale-[0.98]"
                    >
                      {card.cta}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modals */}
      <CheckInModal isOpen={checkInModalOpen} onClose={() => setCheckInModalOpen(false)} />
      <WaitlistModal isOpen={waitlistModalOpen} onClose={() => setWaitlistModalOpen(false)} />
      <RemindersModal isOpen={remindersModalOpen} onClose={() => setRemindersModalOpen(false)} />
    </div>
  );
};
