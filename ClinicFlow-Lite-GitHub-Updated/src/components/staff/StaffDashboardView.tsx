import React, { useState } from 'react';
import {
  Users,
  Stethoscope,
  CalendarClock,
  Clock,
  Play,
  UserPlus,
  SlidersHorizontal,
  CheckCircle2,
  XCircle,
  ArrowRight,
  AlertTriangle,
  ArrowRightLeft,
  Send,
  CalendarPlus,
  Calendar,
  Check,
  X,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { translateDayLabel, translateTerm } from '../../i18n/translations';
import { ManageHoursModal } from '../modals/ManageHoursModal';
import { StaffAppointmentModal, StaffModalMode } from '../modals/StaffAppointmentModal';
import type { Appointment, ReferralRecord } from '../../types/clinic';
import {
  getLocalTodayDateString,
  getLocalTomorrowDateString,
  parseSlotStartMinutes,
} from '../../utils/appointmentProximity';

export const StaffDashboardView: React.FC = () => {
  const {
    language,
    t,
    currentUser,
    activeClinic,
    appointments,
    queue,
    waitlist,
    referrals,
    frontDeskHelpRequested,
    dismissFrontDeskHelp,
    updateAppointmentStatus,
    updateReferralStatus,
    advanceQueueStep,
    addWalkInToQueue,
    setActiveTab,
    searchQuery,
    siteConfig,
    doctors,
    assignDoctorToAppointment,
    requestPatientIntakeMeeting,
  } = useClinic();

  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const clinicId = currentUser.clinicId || activeClinic.id;
  const clinicDoctors = doctors.filter((d) => !d.clinicId || d.clinicId === clinicId);
  const selfDoctorMatch = clinicDoctors.find(
    (d) =>
      d.id === currentUser.id ||
      d.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase()
  );

  const todayStr = getLocalTodayDateString(currentUser.timezone);
  const tomorrowStr = getLocalTomorrowDateString(currentUser.timezone);

  const [statusFilter, setStatusFilter] = useState<'all' | 'upcoming' | 'checked-in' | 'in-progress' | 'completed'>('all');
  const [hoursModalOpen, setHoursModalOpen] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInName, setWalkInName] = useState('');
  const [walkInReason, setWalkInReason] = useState('');
  const [assignSelections, setAssignSelections] = useState<Record<string, string>>({});
  const [intakeComposerAptId, setIntakeComposerAptId] = useState<string | null>(null);
  const [intakeMessage, setIntakeMessage] = useState(() =>
    language === 'FR'
      ? 'Veuillez rencontrer brièvement notre équipe de réception ou partager plus de détails personnels afin que nous puissions vous jumeler au médecin le plus adapté.'
      : 'Please meet with our front desk team briefly or share more personal details so we can match you with the most suitable doctor.'
  );
  const [intakePreference, setIntakePreference] = useState('15 min early at Front Desk');
  const [staffMatchBanner, setStaffMatchBanner] = useState<string | null>(null);

  // Physician Morning Schedule state
  const [dayScope, setDayScope] = useState<'mine' | 'all'>(() =>
    selfDoctorMatch || currentUser.role === 'doctor' ? 'mine' : 'all'
  );
  const [dayRangeMode, setDayRangeMode] = useState<'today' | 'tomorrow' | 'upcoming' | 'custom'>('upcoming');
  const [customScheduleDate, setCustomScheduleDate] = useState<string>(todayStr);

  // Staff Book / Move / Refer modal state
  const [staffModal, setStaffModal] = useState<{
    open: boolean;
    mode: StaffModalMode;
    appointment?: Appointment | null;
    referral?: ReferralRecord | null;
    preselectedDoctorId?: string;
    preselectedDate?: string;
    preselectedTime?: string;
  }>({
    open: false,
    mode: 'book',
  });
  const [staffActionBanner, setStaffActionBanner] = useState<string | null>(null);

  const openStaffModal = (
    mode: StaffModalMode,
    options?: {
      appointment?: Appointment | null;
      referral?: ReferralRecord | null;
      preselectedDoctorId?: string;
      preselectedDate?: string;
      preselectedTime?: string;
    }
  ) => {
    setStaffModal({
      open: true,
      mode,
      appointment: options?.appointment || null,
      referral: options?.referral || null,
      preselectedDoctorId: options?.preselectedDoctorId,
      preselectedDate: options?.preselectedDate,
      preselectedTime: options?.preselectedTime,
    });
  };

  const handleStaffModalSuccess = (message: string) => {
    setStaffActionBanner(message);
    setTimeout(() => setStaffActionBanner(null), 5000);
  };

  const activeDayDate =
    dayRangeMode === 'today'
      ? todayStr
      : dayRangeMode === 'tomorrow'
      ? tomorrowStr
      : customScheduleDate;

  const morningScheduleAppointments = appointments
    .filter((apt) => {
      if (apt.status === 'cancelled') return false;
      if (dayScope === 'mine') {
        const matchesSelf =
          (selfDoctorMatch && apt.doctorId === selfDoctorMatch.id) ||
          apt.doctorId === currentUser.id ||
          apt.doctorName.trim().toLowerCase() === currentUser.name.trim().toLowerCase();
        if (!matchesSelf) return false;
      }
      if (dayRangeMode === 'upcoming') {
        return apt.date >= todayStr;
      }
      return apt.date === activeDayDate;
    })
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      const aMin = parseSlotStartMinutes(a.time) ?? 9999;
      const bMin = parseSlotStartMinutes(b.time) ?? 9999;
      return aMin - bMin;
    });

  const pendingReferrals = referrals.filter((r) => r.status === 'pending');

  const unassignedAppointments = appointments.filter(
    (apt) =>
      apt.status !== 'cancelled' &&
      (apt.unassigned ||
        apt.doctorId === 'unassigned' ||
        apt.intakeStatus === 'pending-assignment' ||
        apt.intakeStatus === 'intake-requested')
  );

  const inExamItem = queue.find((q) => q.status === 'in-exam') || queue[0];
  const nextInQueueItem = queue.find((q) => q.id !== inExamItem?.id);
  const activeWaitlistCount = waitlist.filter((w) => w.status === 'active').length;
  const avgWait =
    queue.length > 0
      ? Math.round(queue.reduce((acc, q) => acc + q.estWaitMinutes, 0) / queue.length)
      : 0;

  const filteredAppointments = appointments.filter((apt) => {
    const matchesStatus = statusFilter === 'all' || apt.status === statusFilter;
    if (!matchesStatus) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      apt.patientName.toLowerCase().includes(q) ||
      apt.type.toLowerCase().includes(q) ||
      apt.doctorName.toLowerCase().includes(q) ||
      (apt.bookedByName && apt.bookedByName.toLowerCase().includes(q)) ||
      (apt.patientRelationship && apt.patientRelationship.toLowerCase().includes(q)) ||
      (apt.reason && apt.reason.toLowerCase().includes(q))
    );
  });

  const getStatusBadgeStyle = (status: string) => {
    switch (status) {
      case 'upcoming':
        return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'checked-in':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'in-progress':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'completed':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'cancelled':
        return 'bg-slate-100 text-slate-500 border-slate-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const handleWalkInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!walkInName.trim()) return;
    addWalkInToQueue({
      patientName: walkInName,
      reasonForVisit: walkInReason || tr('Walk-in clinical assessment', 'Évaluation clinique sans rendez-vous'),
      assignedDoctor: currentUser.name,
      room: currentUser.assignedRoom || 'Room 1',
    });
    setWalkInName('');
    setWalkInReason('');
    setWalkInOpen(false);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Clinician Command Header Banner */}
      <div
        className="text-white rounded-2xl p-6 sm:p-7 border border-white/10 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-5"
        style={{ backgroundColor: siteConfig.theme.bannerColor || '#204070' }}
      >
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#7ee0ee] font-semibold">
            <Stethoscope className="w-4 h-4" />
            <span>{translateTerm(currentUser.staffTitle || 'Attending Physician', language)}</span>
            {currentUser.doctorId && (
              <span className="font-mono bg-white/10 border border-white/20 px-2 py-0.5 rounded text-white">
                {currentUser.doctorId}
              </span>
            )}
            {currentUser.assignedRoom && (
              <span className="bg-[#58c4d4]/20 border border-[#58c4d4]/40 px-2 py-0.5 rounded text-[#c7f4fa]">
                {translateTerm(currentUser.assignedRoom, language)}
              </span>
            )}
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
            {t.staff.dashboard.bannerTitle}
          </h2>
          <p className="text-xs sm:text-sm text-slate-100/90 leading-relaxed">
            {t.staff.dashboard.bannerSub}
          </p>
        </div>

        {/* Quick Clinical Action Bar */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={advanceQueueStep}
            disabled={queue.length <= 1}
            className="px-3.5 py-2 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] disabled:opacity-40 text-white text-xs font-bold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{t.staff.dashboard.callNextPatient}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              openStaffModal('book', {
                preselectedDoctorId: selfDoctorMatch?.id,
                preselectedDate: dayRangeMode === 'upcoming' ? todayStr : activeDayDate,
              })
            }
            className="px-3.5 py-2 bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <CalendarPlus className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
            <span>{tr('Book Patient', 'Inscrire un patient')}</span>
          </button>
          <button
            type="button"
            onClick={() => openStaffModal('refer')}
            className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg border border-white/20 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{tr('Refer Patient', 'Référer un patient')}</span>
          </button>
          <button
            type="button"
            onClick={() => setWalkInOpen(true)}
            className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg border border-white/20 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{t.staff.dashboard.addWalkIn}</span>
          </button>
          <button
            type="button"
            onClick={() => setHoursModalOpen(true)}
            className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg border border-white/20 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{t.staff.dashboard.manageClinicHours}</span>
          </button>
        </div>
      </div>

      {staffActionBanner && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{staffActionBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStaffActionBanner(null)}
            className="text-emerald-700 hover:text-emerald-900 p-1 rounded"
            aria-label={tr('Dismiss notification', 'Fermer la notification')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>{t.staff.dashboard.kpiActiveQueue}</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {queue.length}
            </span>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              ~{avgWait} {t.common.minutesShort} {t.staff.dashboard.kpiWaitMinutes}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>{t.staff.dashboard.kpiInExam}</span>
            <Stethoscope className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2">
            <p className="text-sm font-bold text-slate-900 truncate">
              {inExamItem ? translateTerm(inExamItem.patientName, language) : t.common.none}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {inExamItem ? translateTerm(inExamItem.room, language) : translateTerm(currentUser.assignedRoom || 'Room 1', language)}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>{t.staff.dashboard.kpiTodayAppointments}</span>
            <CalendarClock className="w-4 h-4 text-[var(--cf-primary)]" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {appointments.filter((a) => a.status !== 'cancelled').length}
            </span>
            <span className="text-[11px] text-emerald-600 font-semibold font-mono tabular-nums">
              {appointments.filter((a) => a.status === 'completed').length} {translateTerm('completed', language)}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>{t.staff.dashboard.kpiWaitlistDemand}</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {activeWaitlistCount}
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              className="text-[11px] font-semibold text-blue-600 hover:underline"
            >
              {t.nav.staffSchedule} →
            </button>
          </div>
        </div>
      </div>

      {/* Physician Morning / Daily Schedule */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
              <span>
                {dayScope === 'mine'
                  ? tr('My Day Schedule', 'Mon horaire du jour')
                  : tr('Clinic Daily Schedule', 'Horaire quotidien de la clinique')}
              </span>
              <span className="text-xs font-mono tabular-nums font-semibold text-slate-500">
                ({morningScheduleAppointments.length})
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {dayScope === 'mine'
                ? tr(
                    `Patients booked with ${selfDoctorMatch?.name || currentUser.name}`,
                    `Patients inscrits avec ${selfDoctorMatch?.name || currentUser.name}`
                  )
                : tr(
                    `All scheduled clinicians at ${activeClinic.name}`,
                    `Tous les cliniciens planifiés à ${activeClinic.name}`
                  )}
              {' · '}
              <span className="font-mono tabular-nums">
                {dayRangeMode === 'upcoming'
                  ? tr(`Upcoming from ${todayStr}`, `À venir dès le ${todayStr}`)
                  : activeDayDate === todayStr
                  ? tr(`Today (${todayStr})`, `Aujourd'hui (${todayStr})`)
                  : activeDayDate === tomorrowStr
                  ? tr(`Tomorrow (${tomorrowStr})`, `Demain (${tomorrowStr})`)
                  : activeDayDate}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Scope Switch: My Schedule vs All Clinic */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setDayScope('mine')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  dayScope === 'mine'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tr('My Schedule', 'Mon horaire')}
              </button>
              <button
                type="button"
                onClick={() => setDayScope('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  dayScope === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tr('All Clinic Staff', 'Toute l’équipe')}
              </button>
            </div>

            {/* Day Range Switch */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'upcoming', label: tr('All Upcoming', 'Tous à venir') },
                  { id: 'today', label: tr('Today', "Aujourd'hui") },
                  { id: 'tomorrow', label: tr('Tomorrow', 'Demain') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDayRangeMode(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    dayRangeMode === tab.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <input
              type="date"
              value={dayRangeMode === 'upcoming' ? todayStr : activeDayDate}
              onChange={(e) => {
                if (!e.target.value) return;
                setCustomScheduleDate(e.target.value);
                setDayRangeMode('custom');
              }}
              aria-label={tr('Pick schedule date', 'Choisir une date d’horaire')}
              className="px-2.5 py-1 text-xs font-mono tabular-nums rounded-lg border border-slate-200 bg-white text-slate-700"
            />
            <button
              type="button"
              onClick={() => setActiveTab('myday')}
              className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[var(--cf-primary)] transition whitespace-nowrap"
            >
              {tr('Open My Day →', 'Ouvrir Ma journée →')}
            </button>
          </div>
        </div>

        {morningScheduleAppointments.length === 0 ? (
          <div className="p-6 text-center space-y-2.5">
            <p className="text-xs text-slate-500">
              {language === 'FR' ? (
                <>
                  Aucune visite prévue pour{' '}
                  {dayScope === 'mine' ? selfDoctorMatch?.name || currentUser.name : 'la clinique'} —{' '}
                  <span className="font-mono font-semibold">
                    {dayRangeMode === 'upcoming' ? `dates à venir (${todayStr}+)` : activeDayDate}
                  </span>
                  .
                </>
              ) : (
                <>
                  No visits scheduled for{' '}
                  {dayScope === 'mine' ? selfDoctorMatch?.name || currentUser.name : 'the clinic'} on{' '}
                  <span className="font-mono font-semibold">
                    {dayRangeMode === 'upcoming' ? `upcoming dates (${todayStr}+)` : activeDayDate}
                  </span>
                  .
                </>
              )}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  openStaffModal('book', {
                    preselectedDoctorId: selfDoctorMatch?.id,
                    preselectedDate: dayRangeMode === 'upcoming' ? todayStr : activeDayDate,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-semibold transition whitespace-nowrap"
              >
                {tr('Book Into Open Slot', 'Réserver un créneau libre')}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('calendar')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition whitespace-nowrap"
              >
                {tr('Manage Open Slots', 'Gérer les créneaux libres')}
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {morningScheduleAppointments.map((apt) => (
              <div
                key={apt.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
              >
                <div className="flex items-start sm:items-center gap-4 min-w-0">
                  <div className="w-28 shrink-0 font-mono tabular-nums">
                    <p className="text-xs font-bold text-slate-900">
                      {apt.time.split(' - ')[0]}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {dayRangeMode === 'upcoming' ? apt.date : translateTerm(apt.room || 'Room 1', language)}
                    </p>
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-900 text-sm">
                        {apt.patientName}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${getStatusBadgeStyle(
                          apt.status
                        )}`}
                      >
                        {translateTerm(apt.status, language)}
                      </span>
                      {apt.referredByDoctorName && (
                        <span className="text-[11px] font-semibold text-blue-700">
                          {tr('Referred by', 'Référé par')} {apt.referredByDoctorName}
                        </span>
                      )}
                      {apt.bookedForOther && apt.bookedByName && (
                        <span className="text-[11px] text-slate-500">
                          {tr('Booked by', 'Réservé par')} {apt.bookedByName}
                          {apt.patientRelationship
                            ? ` (${translateTerm(apt.patientRelationship, language)})`
                            : ''}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 truncate">
                      {translateTerm(apt.type, language)} · {translateTerm(apt.doctorName, language)}
                      {apt.reason ? ` · ${apt.reason}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                  {apt.status === 'upcoming' && (
                    <button
                      type="button"
                      onClick={() => updateAppointmentStatus(apt.id, 'checked-in')}
                      className="px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold text-[11px] transition whitespace-nowrap"
                    >
                      {t.staff.dashboard.checkInAction}
                    </button>
                  )}
                  {(apt.status === 'upcoming' || apt.status === 'checked-in') && (
                    <button
                      type="button"
                      onClick={() => updateAppointmentStatus(apt.id, 'in-progress')}
                      className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px] transition whitespace-nowrap"
                    >
                      {t.staff.dashboard.startExamAction}
                    </button>
                  )}
                  {apt.status === 'in-progress' && (
                    <button
                      type="button"
                      onClick={() => updateAppointmentStatus(apt.id, 'completed')}
                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] transition whitespace-nowrap"
                    >
                      {t.staff.dashboard.completeAction}
                    </button>
                  )}
                  {apt.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => openStaffModal('move', { appointment: apt })}
                      className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-[11px] transition inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <ArrowRightLeft className="w-3 h-3" />
                      <span>{tr('Move', 'Déplacer')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openStaffModal('refer', { appointment: apt })}
                    className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-[11px] transition inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Send className="w-3 h-3" />
                    <span>{tr('Refer', 'Référer')}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Unassigned Patient Matching & Front Desk Intake Queue */}
      {(unassignedAppointments.length > 0 || staffMatchBanner) && (
        <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#204070]/25 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {tr(
                  `Unassigned Patient Bookings — Doctor Matching & Intake (${unassignedAppointments.length})`,
                  `Rendez-vous non assignés — Jumelage et accueil (${unassignedAppointments.length})`
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  'Patients below booked without choosing a specific doctor. Assign a suitable clinician or request a brief intake meeting for more personal details.',
                  'Les patients ci-dessous ont réservé sans choisir de médecin précis. Assignez un clinicien ou demandez un bref accueil pour plus de précisions.'
                )}
              </p>
            </div>
          </div>

          {staffMatchBanner && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              {staffMatchBanner}
            </div>
          )}

          <div className="space-y-3">
            {unassignedAppointments.map((apt) => {
              const chosenDocId = assignSelections[apt.id] || doctors[0]?.id || '';
              const isIntakeOpen = intakeComposerAptId === apt.id;
              return (
                <div
                  key={apt.id}
                  className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-slate-900 text-sm">{apt.patientName}</span>
                        {apt.bookedForOther && apt.bookedByName && (
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-semibold">
                            {tr('Booked by', 'Réservé par')} {apt.bookedByName}
                            {apt.patientRelationship
                              ? ` (${translateTerm(apt.patientRelationship, language)})`
                              : ''}
                          </span>
                        )}
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-700 tabular-nums">
                          {apt.date} ({apt.time})
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-semibold text-[#204070]">
                          {apt.intakeStatus === 'intake-requested'
                            ? tr('Intake Meeting Requested', 'Rencontre d’accueil demandée')
                            : tr('Awaiting Doctor Assignment', 'En attente d’assignation')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        <strong>{tr('Visit Type:', 'Type de visite :')}</strong>{' '}
                        {translateTerm(apt.type, language)}
                        {apt.reason ? ` — ${apt.reason}` : ''}
                      </p>
                      {apt.intakeRequestMessage && (
                        <p className="text-[11px] text-[#204070] bg-white border border-[#204070]/20 rounded-lg px-2.5 py-1.5">
                          <strong>
                            {tr('Sent Intake Request', 'Demande d’accueil envoyée')} (
                            {translateTerm(apt.intakeMeetingPreference || '', language)}):
                          </strong>{' '}
                          {apt.intakeRequestMessage}
                        </p>
                      )}
                      {apt.patientIntakeReply && (
                        <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                          <strong>{tr('Patient Reply:', 'Réponse du patient :')}</strong>{' '}
                          {apt.patientIntakeReply}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={chosenDocId}
                        onChange={(e) =>
                          setAssignSelections((prev) => ({ ...prev, [apt.id]: e.target.value }))
                        }
                        aria-label={tr(
                          `Assign doctor for ${apt.patientName}`,
                          `Assigner un médecin pour ${apt.patientName}`
                        )}
                        className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white font-medium text-slate-800"
                      >
                        {doctors.map((doc) => (
                          <option key={doc.id} value={doc.id}>
                            {doc.name} ({translateTerm(doc.specialty, language)})
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          if (!chosenDocId) return;
                          const doc = doctors.find((d) => d.id === chosenDocId);
                          assignDoctorToAppointment(apt.id, chosenDocId);
                          setStaffMatchBanner(
                            tr(
                              `Assigned ${doc?.name || 'clinician'} to ${apt.patientName}'s ${apt.date} appointment and notified the patient.`,
                              `${doc?.name || 'Le clinicien'} assigné au rendez-vous de ${apt.patientName} du ${apt.date} et patient avisé.`
                            )
                          );
                          setTimeout(() => setStaffMatchBanner(null), 4500);
                        }}
                        className="px-3.5 py-2 rounded-lg bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold transition whitespace-nowrap"
                      >
                        {tr('Assign Doctor', 'Assigner médecin')}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setIntakeComposerAptId(isIntakeOpen ? null : apt.id)
                        }
                        className="px-3.5 py-2 rounded-lg border border-[#204070] text-[#204070] hover:bg-[#edf2f9] text-xs font-bold transition whitespace-nowrap"
                      >
                        {isIntakeOpen
                          ? tr('Close Intake Form', 'Fermer le formulaire')
                          : tr('Request Meeting / More Info', 'Demander accueil / infos')}
                      </button>
                    </div>
                  </div>

                  {isIntakeOpen && (
                    <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5 text-xs">
                      <p className="font-bold text-slate-900">
                        {tr(
                          `Request Personal Information or Pre-Visit Intake Meeting with ${apt.patientName}`,
                          `Demander des informations personnelles ou une rencontre pré-visite avec ${apt.patientName}`
                        )}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            {tr('Message to Patient', 'Message au patient')}
                          </label>
                          <textarea
                            rows={2}
                            value={intakeMessage}
                            onChange={(e) => setIntakeMessage(e.target.value)}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            {tr('Preferred Intake Format', 'Format d’accueil préféré')}
                          </label>
                          <select
                            value={intakePreference}
                            onChange={(e) => setIntakePreference(e.target.value)}
                            className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                          >
                            <option value="15 min early at Front Desk">
                              {tr('15 min early at Front Desk', '15 min d’avance à la réception')}
                            </option>
                            <option value="Brief pre-visit phone call">
                              {tr('Brief pre-visit phone call', 'Bref appel avant la visite')}
                            </option>
                            <option value="Portal follow-up message">
                              {tr('Portal follow-up message', 'Message de suivi sur le portail')}
                            </option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              requestPatientIntakeMeeting(apt.id, intakeMessage, intakePreference);
                              setIntakeComposerAptId(null);
                              setStaffMatchBanner(
                                tr(
                                  `Intake meeting / personal info request sent to ${apt.patientName}.`,
                                  `Demande de rencontre d’accueil envoyée à ${apt.patientName}.`
                                )
                              );
                              setTimeout(() => setStaffMatchBanner(null), 4500);
                            }}
                            className="mt-2 w-full py-2 px-3 rounded-lg bg-[#204070] hover:bg-[#173056] text-white text-xs font-bold transition"
                          >
                            {tr('Send Request to Patient', 'Envoyer la demande')}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content Split: Left Roster (8 cols), Right Live Exam + Alerts + Recent Charts (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Appointment Roster Table */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-base font-bold text-slate-900">
              {t.staff.dashboard.scheduleTitle}
            </h3>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: t.staff.dashboard.filterAll },
                  { id: 'upcoming', label: t.staff.dashboard.filterUpcoming },
                  { id: 'checked-in', label: t.staff.dashboard.filterCheckedIn },
                  { id: 'in-progress', label: t.staff.dashboard.filterInProgress },
                  { id: 'completed', label: t.staff.dashboard.filterCompleted },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredAppointments.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              {t.staff.dashboard.noAppointments}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">{t.staff.dashboard.patientCol}</th>
                    <th className="py-3 px-4">{t.staff.dashboard.visitCol}</th>
                    <th className="py-3 px-4">{t.staff.dashboard.timeCol}</th>
                    <th className="py-3 px-4">{t.staff.dashboard.statusCol}</th>
                    <th className="py-3 px-4 text-right">{t.staff.dashboard.actionsCol}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredAppointments.map((apt) => (
                    <tr key={apt.id} className="hover:bg-slate-50/70 transition">
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900">{apt.patientName}</p>
                        {apt.bookedForOther && apt.bookedByName && (
                          <p className="text-[11px] font-semibold text-blue-700">
                            {tr('Booked by', 'Réservé par')} {apt.bookedByName}
                            {apt.patientRelationship
                              ? ` (${translateTerm(apt.patientRelationship, language)})`
                              : ''}
                            {apt.patientDateOfBirth
                              ? ` · ${tr('DOB', 'DDN')} ${apt.patientDateOfBirth}`
                              : ''}
                          </p>
                        )}
                        {apt.referredByDoctorName && (
                          <p className="text-[11px] font-semibold text-slate-600">
                            {tr('Referred by', 'Référé par')} {apt.referredByDoctorName}
                          </p>
                        )}
                        {apt.reason && (
                          <p className="text-[11px] text-slate-500 truncate max-w-[190px]">
                            {apt.reason}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-800">
                          {translateTerm(apt.type, language)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {apt.unassigned
                            ? tr('Unassigned · Front Desk Match Pending', 'Non assigné · Jumelage en attente')
                            : `${translateTerm(apt.doctorName, language)} · ${translateTerm(apt.room || 'Room 1', language)}`}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums">
                        <p className="font-semibold text-slate-800">
                          {translateDayLabel(apt.dayLabel, language)}
                        </p>
                        <p className="text-[11px] text-slate-500">{apt.time}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getStatusBadgeStyle(
                            apt.status
                          )}`}
                        >
                          {translateTerm(apt.status, language)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {apt.status === 'upcoming' && (
                            <button
                              type="button"
                              onClick={() => updateAppointmentStatus(apt.id, 'checked-in')}
                              className="px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold text-[11px] transition whitespace-nowrap"
                            >
                              {t.staff.dashboard.checkInAction}
                            </button>
                          )}
                          {(apt.status === 'upcoming' || apt.status === 'checked-in') && (
                            <button
                              type="button"
                              onClick={() => updateAppointmentStatus(apt.id, 'in-progress')}
                              className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px] transition whitespace-nowrap"
                            >
                              {t.staff.dashboard.startExamAction}
                            </button>
                          )}
                          {apt.status === 'in-progress' && (
                            <button
                              type="button"
                              onClick={() => updateAppointmentStatus(apt.id, 'completed')}
                              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] transition flex items-center gap-1 whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{t.staff.dashboard.completeAction}</span>
                            </button>
                          )}
                          {apt.status !== 'completed' && apt.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => openStaffModal('move', { appointment: apt })}
                              className="px-2 py-1 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-[11px] transition whitespace-nowrap"
                              title={tr('Move to another open slot or clinician', 'Déplacer vers un autre créneau ou clinicien')}
                            >
                              {tr('Move', 'Déplacer')}
                            </button>
                          )}
                          {apt.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => openStaffModal('refer', { appointment: apt })}
                              className="px-2 py-1 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-[11px] transition whitespace-nowrap"
                              title={tr('Refer patient to another specialist', 'Référer le patient à un autre spécialiste')}
                            >
                              {tr('Refer', 'Référer')}
                            </button>
                          )}
                          {apt.status !== 'completed' && apt.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => updateAppointmentStatus(apt.id, 'cancelled')}
                              className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                              title={t.staff.dashboard.cancelAction}
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Active Clinic Referrals */}
          <div className="border-t border-slate-200 p-5 space-y-3 bg-slate-50/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {tr(
                    `Patient Referrals (${pendingReferrals.length} pending)`,
                    `Références de patients (${pendingReferrals.length} en attente)`
                  )}
                </h4>
                <p className="text-[11px] text-slate-500">
                  {tr(
                    'Referrals created by clinicians based on specialist availability',
                    'Références créées par les cliniciens selon la disponibilité des spécialistes'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openStaffModal('refer')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
                <span>{tr('New Referral', 'Nouvelle référence')}</span>
              </button>
            </div>

            {referrals.length === 0 ? (
              <p className="text-xs text-slate-400 py-1">
                {tr(
                  'No clinic referrals yet. Use Refer on any patient or New Referral above.',
                  'Aucune référence clinique pour le moment. Utilisez Référer sur un patient ou Nouvelle référence ci-dessus.'
                )}
              </p>
            ) : (
              <div className="space-y-2">
                {referrals.slice(0, 6).map((ref) => (
                  <div
                    key={ref.id}
                    className="p-3.5 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{ref.patientName}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            ref.priority === 'urgent'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {translateTerm(ref.priority, language)}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold capitalize ${
                            ref.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : ref.status === 'cancelled'
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {translateTerm(ref.status, language)}
                        </span>
                      </div>
                      <p className="text-slate-600">
                        {ref.fromDoctorName} → <strong>{ref.toDoctorName}</strong> (
                        {translateTerm(ref.toDoctorSpecialty, language)})
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {ref.reason}
                        {ref.notes ? ` · ${ref.notes}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {ref.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              openStaffModal('book', {
                                referral: ref,
                                preselectedDoctorId: ref.toDoctorId,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-[11px] font-bold transition whitespace-nowrap"
                          >
                            {tr('Schedule Open Slot', 'Planifier un créneau')}
                          </button>
                          <button
                            type="button"
                            onClick={() => updateReferralStatus(ref.id, 'cancelled')}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-[11px] font-semibold transition whitespace-nowrap"
                          >
                            {t.common.cancel}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live Room Snapshot, Front Desk Alerts & Recent Charts */}
        <div className="lg:col-span-4 space-y-5">
          {/* Active Exam Room Card */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {t.staff.dashboard.liveRoomTitle}
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('queue')}
                className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1"
              >
                <span>{t.staff.dashboard.openFullConsole}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {inExamItem ? (
              <div className="p-3.5 rounded-xl bg-blue-50/80 border border-blue-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                    {translateTerm(inExamItem.room, language)} · {translateTerm(inExamItem.status, language)}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {inExamItem.checkedInTime}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900">
                  {translateTerm(inExamItem.patientName, language)}
                </p>
                {inExamItem.bookedForOther && inExamItem.bookedByName && (
                  <p className="text-[11px] font-semibold text-blue-800">
                    {tr('Booked by', 'Réservé par')} {inExamItem.bookedByName}
                    {inExamItem.patientRelationship
                      ? ` (${translateTerm(inExamItem.patientRelationship, language)})`
                      : ''}
                  </p>
                )}
                <p className="text-xs text-slate-600">
                  {translateTerm(inExamItem.reasonForVisit, language)}
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-2">{t.staff.dashboard.noActiveExam}</p>
            )}

            <div className="pt-2 border-t border-slate-100">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                {t.staff.dashboard.nextUpLabel}
              </p>
              {nextInQueueItem ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 truncate">
                      {nextInQueueItem.patientName}
                    </p>
                    {nextInQueueItem.bookedForOther && nextInQueueItem.bookedByName && (
                      <p className="text-[10px] font-semibold text-blue-700 truncate">
                        {tr('Booked by', 'Réservé par')} {nextInQueueItem.bookedByName}
                        {nextInQueueItem.patientRelationship
                          ? ` (${translateTerm(nextInQueueItem.patientRelationship, language)})`
                          : ''}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 truncate">
                      {translateTerm(nextInQueueItem.reasonForVisit, language)}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded shrink-0">
                    #{nextInQueueItem.position}
                  </span>
                </div>
              ) : (
                <p className="text-xs text-slate-400">{t.staff.dashboard.noNextPatient}</p>
              )}
            </div>
          </div>

          {/* Front Desk Alerts Card */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {t.staff.dashboard.frontDeskAlertsTitle}
              </h3>
              {frontDeskHelpRequested && (
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              )}
            </div>

            {frontDeskHelpRequested ? (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-rose-800 font-medium">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{t.staff.dashboard.frontDeskActiveAlert}</span>
                </div>
                <button
                  type="button"
                  onClick={dismissFrontDeskHelp}
                  className="w-full py-1.5 px-3 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg transition"
                >
                  {t.staff.dashboard.resolveAlert}
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-400">{t.staff.dashboard.noFrontDeskAlerts}</p>
            )}
          </div>
        </div>
      </div>

      {/* Walk-In Quick Modal */}
      {walkInOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900">{t.staff.queue.walkInModalTitle}</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">{t.staff.queue.walkInModalSub}</p>
            <form onSubmit={handleWalkInSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.staff.queue.walkInNameLabel}
                </label>
                <input
                  type="text"
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  placeholder={t.staff.queue.walkInNamePlaceholder}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.staff.queue.walkInReasonLabel}
                </label>
                <input
                  type="text"
                  value={walkInReason}
                  onChange={(e) => setWalkInReason(e.target.value)}
                  placeholder={t.staff.queue.walkInReasonPlaceholder}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setWalkInOpen(false)}
                  className="flex-1 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition"
                >
                  {t.staff.queue.addToQueueBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ManageHoursModal isOpen={hoursModalOpen} onClose={() => setHoursModalOpen(false)} />
      <StaffAppointmentModal
        isOpen={staffModal.open}
        mode={staffModal.mode}
        onClose={() => setStaffModal((prev) => ({ ...prev, open: false }))}
        appointment={staffModal.appointment}
        referral={staffModal.referral}
        preselectedDoctorId={staffModal.preselectedDoctorId}
        preselectedDate={staffModal.preselectedDate}
        preselectedTime={staffModal.preselectedTime}
        onSuccess={handleStaffModalSuccess}
      />
    </div>
  );
};
