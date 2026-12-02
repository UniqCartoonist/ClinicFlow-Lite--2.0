import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  Clock,
  ArrowRightLeft,
  Send,
  Check,
  X,
  Stethoscope,
} from 'lucide-react';
import { useClinic, normalizeSlotKey } from '../../context/ClinicContext';
import { translateTerm } from '../../i18n/translations';
import { StaffAppointmentModal, StaffModalMode } from '../modals/StaffAppointmentModal';
import type { Appointment } from '../../types/clinic';
import {
  getLocalTodayDateString,
  getLocalTomorrowDateString,
  parseSlotStartMinutes,
} from '../../utils/appointmentProximity';
import { SLOT_TO_RANGE_MAP } from '../../data/initialData';

export const StaffMyDayView: React.FC = () => {
  const {
    language,
    t,
    currentUser,
    activeClinic,
    appointments,
    doctors,
    clinicBookedSlots,
    getDoctorMonthAvailability,
    updateAppointmentStatus,
    setActiveTab,
    setSelectedDate,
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

  const todayStr = getLocalTodayDateString(currentUser.timezone);
  const tomorrowStr = getLocalTomorrowDateString(currentUser.timezone);

  const [selectedDoctorScope, setSelectedDoctorScope] = useState<string>(
    () => selfDoctorMatch?.id || clinicDoctors[0]?.id || 'all'
  );
  const [dayRangeMode, setDayRangeMode] = useState<'today' | 'tomorrow' | 'upcoming' | 'custom'>('upcoming');
  const [customDate, setCustomDate] = useState<string>(todayStr);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const [staffModal, setStaffModal] = useState<{
    open: boolean;
    mode: StaffModalMode;
    appointment?: Appointment | null;
    preselectedDoctorId?: string;
    preselectedDate?: string;
    preselectedTime?: string;
  }>({
    open: false,
    mode: 'book',
  });

  const openStaffModal = (
    mode: StaffModalMode,
    options?: {
      appointment?: Appointment | null;
      preselectedDoctorId?: string;
      preselectedDate?: string;
      preselectedTime?: string;
    }
  ) => {
    setStaffModal({
      open: true,
      mode,
      appointment: options?.appointment || null,
      preselectedDoctorId: options?.preselectedDoctorId,
      preselectedDate: options?.preselectedDate,
      preselectedTime: options?.preselectedTime,
    });
  };

  const activeDate =
    dayRangeMode === 'today'
      ? todayStr
      : dayRangeMode === 'tomorrow'
      ? tomorrowStr
      : customDate;

  const focusedDoctor =
    selectedDoctorScope === 'all'
      ? null
      : clinicDoctors.find((d) => d.id === selectedDoctorScope) || null;

  const dayAppointments = useMemo(() => {
    return appointments
      .filter((apt) => {
        if (apt.status === 'cancelled') return false;
        if (focusedDoctor) {
          const matchesDoc =
            apt.doctorId === focusedDoctor.id ||
            apt.doctorName.trim().toLowerCase() === focusedDoctor.name.trim().toLowerCase();
          if (!matchesDoc) return false;
        }
        if (dayRangeMode === 'upcoming') {
          return apt.date >= todayStr;
        }
        return apt.date === activeDate;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        const aMin = parseSlotStartMinutes(a.time) ?? 9999;
        const bMin = parseSlotStartMinutes(b.time) ?? 9999;
        return aMin - bMin;
      });
  }, [appointments, focusedDoctor, dayRangeMode, todayStr, activeDate]);

  // Open slots remaining for the focused clinician on the active date (or today in All Upcoming mode)
  const targetSlotDoctorId = focusedDoctor?.id || selfDoctorMatch?.id || clinicDoctors[0]?.id || '';
  const targetSlotDoctor = clinicDoctors.find((d) => d.id === targetSlotDoctorId) || null;
  const slotLookupDate = dayRangeMode === 'upcoming' ? todayStr : activeDate;
  const openSlotsForDate = useMemo(() => {
    if (!targetSlotDoctor) return [];
    const [y, m] = slotLookupDate.split('-').map(Number);
    if (!y || !m) return [];
    const dayAvail = getDoctorMonthAvailability(targetSlotDoctor.id, y, m - 1, clinicId).find(
      (d) => d.date === slotLookupDate
    );
    if (!dayAvail || dayAvail.status === 'closed') return [];
    const bookedKeys = new Set([
      ...(clinicBookedSlots[targetSlotDoctor.id]?.[slotLookupDate] || []),
      ...appointments
        .filter(
          (a) =>
            a.date === slotLookupDate &&
            a.status !== 'cancelled' &&
            a.doctorId === targetSlotDoctor.id
        )
        .map((a) => normalizeSlotKey(a.time)),
    ]);
    return dayAvail.slots.filter((slot) => !bookedKeys.has(normalizeSlotKey(slot)));
  }, [
    targetSlotDoctor,
    slotLookupDate,
    getDoctorMonthAvailability,
    clinicId,
    clinicBookedSlots,
    appointments,
  ]);

  const groupedUpcomingVisits = useMemo(() => {
    if (dayRangeMode !== 'upcoming') return null;
    const groups = new Map<string, Appointment[]>();
    dayAppointments.forEach((apt) => {
      const existing = groups.get(apt.date) || [];
      existing.push(apt);
      groups.set(apt.date, existing);
    });
    return Array.from(groups.entries());
  }, [dayRangeMode, dayAppointments]);

  const checkedInOrActiveCount = dayAppointments.filter(
    (a) => a.status === 'checked-in' || a.status === 'in-progress'
  ).length;
  const completedCount = dayAppointments.filter((a) => a.status === 'completed').length;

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
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Day Header & Controls */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-semibold">
              <Stethoscope className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
              <span>
                {focusedDoctor
                  ? `${focusedDoctor.name} · ${translateTerm(focusedDoctor.specialty, language)} · ${translateTerm(focusedDoctor.room, language)}`
                  : `${tr('All Clinicians', 'Tous les cliniciens')} · ${activeClinic.name}`}
              </span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 mt-1 flex items-center gap-2">
              <span>
                {focusedDoctor?.id === selfDoctorMatch?.id
                  ? tr('My Day Schedule', 'Mon horaire du jour')
                  : tr('Daily Schedule', 'Horaire du jour')}
              </span>
              <span className="text-sm font-mono tabular-nums font-semibold text-slate-500">
                ({dayAppointments.length})
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {tr(
                'Morning overview of scheduled patients, exam rooms, and remaining open slots.',
                'Aperçu du matin des patients prévus, salles d’examen et créneaux encore disponibles.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                openStaffModal('book', {
                  preselectedDoctorId: targetSlotDoctor?.id,
                  preselectedDate: dayRangeMode === 'upcoming' ? todayStr : activeDate,
                })
              }
              className="px-3.5 py-2 rounded-lg bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>{tr('Book Patient', 'Réserver un patient')}</span>
            </button>
            <button
              type="button"
              onClick={() => openStaffModal('refer')}
              className="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
              <span>{tr('Refer Patient', 'Référer un patient')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (dayRangeMode !== 'upcoming') setSelectedDate(activeDate);
                setActiveTab('calendar');
              }}
              className="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition whitespace-nowrap shrink-0"
            >
              {tr('Manage Slots', 'Gérer les créneaux')}
            </button>
          </div>
        </div>

        {/* Filters Row: Clinician Scope + Day Range */}
        <div className="pt-3 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {clinicDoctors.map((doc) => {
              const isSelf = selfDoctorMatch?.id === doc.id;
              const isSelected = selectedDoctorScope === doc.id;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setSelectedDoctorScope(doc.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-[#204070] text-white border-[#204070]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {isSelf ? `${tr('My Day', 'Ma journée')} (${doc.name})` : doc.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSelectedDoctorScope('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap shrink-0 ${
                selectedDoctorScope === 'all'
                  ? 'bg-[#204070] text-white border-[#204070]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {tr('All Clinic Staff', 'Tout le personnel')}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <input
              type="date"
              value={dayRangeMode === 'upcoming' ? todayStr : activeDate}
              onChange={(e) => {
                if (!e.target.value) return;
                setCustomDate(e.target.value);
                setDayRangeMode('custom');
              }}
              aria-label={tr('Select date', 'Sélectionner une date')}
              className="px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 bg-white text-slate-700"
            />
          </div>
        </div>
      </div>

      {actionBanner && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{actionBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-emerald-700 hover:text-emerald-900 p-1 rounded"
            aria-label={tr('Dismiss notification', 'Fermer la notification')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Day Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-xs">
          <p className="text-xs font-medium text-slate-500">{tr('Scheduled Visits', 'Visites prévues')}</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {dayAppointments.length}
          </p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-xs">
          <p className="text-xs font-medium text-slate-500">{tr('Checked-In / In Exam', 'Enregistrés / En salle')}</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {checkedInOrActiveCount}
            <span className="text-xs font-normal text-slate-500 ml-2">
              · {completedCount} {tr('completed', 'terminée(s)')}
            </span>
          </p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-xs">
          <p className="text-xs font-medium text-slate-500">
            {tr('Open Slots', 'Créneaux libres')} ({targetSlotDoctor?.name || tr('Clinician', 'Clinicien')})
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {openSlotsForDate.length}
            {dayRangeMode === 'upcoming' && (
              <span className="text-xs font-normal text-slate-500 ml-2">
                · {tr('Today', "Aujourd'hui")}
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Main Split: Chronological Day Agenda + Remaining Open Slots */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
              <span>
                {dayRangeMode === 'upcoming'
                  ? `${tr('Upcoming Visits', 'Prochaines visites')} (${todayStr}+)`
                  : activeDate === todayStr
                  ? `${tr("Today's Agenda", "Agenda d'aujourd'hui")} (${activeDate})`
                  : activeDate === tomorrowStr
                  ? `${tr("Tomorrow's Agenda", 'Agenda de demain')} (${activeDate})`
                  : `${tr('Schedule for', 'Horaire du')} ${activeDate}`}
              </span>
            </h3>
          </div>

          {dayAppointments.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-xs text-slate-500">
                {tr('No appointments scheduled for', 'Aucun rendez-vous prévu pour')}{' '}
                <strong>{focusedDoctor ? focusedDoctor.name : tr('the clinic', 'la clinique')}</strong>{' '}
                {tr('on', 'pour')}{' '}
                <span className="font-mono font-semibold">
                  {dayRangeMode === 'upcoming' ? tr('upcoming dates', 'les dates à venir') : activeDate}
                </span>
                .
              </p>
              <button
                type="button"
                onClick={() =>
                  openStaffModal('book', {
                    preselectedDoctorId: targetSlotDoctor?.id,
                    preselectedDate: dayRangeMode === 'upcoming' ? todayStr : activeDate,
                  })
                }
                className="px-4 py-2 rounded-lg bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold transition whitespace-nowrap"
              >
                {tr('Book Patient Into Open Slot', 'Réserver dans un créneau libre')}
              </button>
            </div>
          ) : groupedUpcomingVisits ? (
            <div>
              {groupedUpcomingVisits.map(([dateStr, dateAppointments]) => {
                const dateLabel =
                  dateStr === todayStr
                    ? `${tr('Today', "Aujourd'hui")} · ${dateStr}`
                    : dateStr === tomorrowStr
                    ? `${tr('Tomorrow', 'Demain')} · ${dateStr}`
                    : dateStr;
                return (
                  <div key={dateStr} className="border-b border-slate-100 last:border-b-0">
                    <div className="px-5 py-2.5 bg-slate-50/90 border-b border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700 font-mono tabular-nums">
                        {dateLabel}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 font-mono tabular-nums">
                        {dateAppointments.length} {dateAppointments.length === 1 ? tr('visit', 'visite') : tr('visits', 'visites')}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {dateAppointments.map((apt) => (
                        <div
                          key={apt.id}
                          className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                        >
                          <div className="flex items-start sm:items-center gap-4 min-w-0">
                            <div className="w-28 shrink-0 font-mono tabular-nums">
                              <p className="text-sm font-bold text-slate-900">
                                {apt.time.split(' - ')[0]}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {translateTerm(apt.room || 'Room 1', language)}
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
                                    {apt.patientRelationship ? ` (${translateTerm(apt.patientRelationship, language)})` : ''}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600">
                                {translateTerm(apt.type, language)} · {apt.doctorName}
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
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dayAppointments.map((apt) => (
                <div
                  key={apt.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                >
                  <div className="flex items-start sm:items-center gap-4 min-w-0">
                    <div className="w-28 shrink-0 font-mono tabular-nums">
                      <p className="text-sm font-bold text-slate-900">
                        {apt.time.split(' - ')[0]}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {translateTerm(apt.room || 'Room 1', language)}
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
                            {apt.patientRelationship ? ` (${translateTerm(apt.patientRelationship, language)})` : ''}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600">
                        {translateTerm(apt.type, language)} · {apt.doctorName}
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

        {/* Right Column: Remaining Open Slots for Selected Day */}
        <div className="lg:col-span-4 bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {tr('Open Slots on', 'Créneaux libres le')} {slotLookupDate}
              </h3>
              <p className="text-[11px] text-slate-500">
                {targetSlotDoctor
                  ? `${targetSlotDoctor.name} (${translateTerm(targetSlotDoctor.specialty, language)})`
                  : tr('Select a clinician', 'Sélectionner un clinicien')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedDate(slotLookupDate);
                setActiveTab('calendar');
              }}
              className="text-xs font-semibold text-[var(--cf-primary)] hover:underline whitespace-nowrap"
            >
              {tr('Edit Slots →', 'Modifier les créneaux →')}
            </button>
          </div>

          {openSlotsForDate.length === 0 ? (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
              {tr(
                `No open slots remaining for ${targetSlotDoctor?.name} on ${slotLookupDate}.`,
                `Aucun créneau libre restant pour ${targetSlotDoctor?.name} le ${slotLookupDate}.`
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-500">
                {tr(
                  `Click any open slot below to book a patient directly with ${targetSlotDoctor?.name}:`,
                  `Cliquez sur un créneau libre ci-dessous pour réserver un patient avec ${targetSlotDoctor?.name} :`
                )}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {openSlotsForDate.map((slot) => {
                  const key = normalizeSlotKey(slot);
                  const rangeValue = SLOT_TO_RANGE_MAP[key] || slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() =>
                        openStaffModal('book', {
                          preselectedDoctorId: targetSlotDoctor?.id,
                          preselectedDate: slotLookupDate,
                          preselectedTime: rangeValue,
                        })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-[var(--cf-primary-light)] hover:border-[var(--cf-primary)] text-xs font-mono tabular-nums font-semibold text-slate-800 transition flex items-center justify-between gap-1.5"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3 h-3 text-[var(--cf-primary)]" />
                        {slot}
                      </span>
                      <span className="font-sans text-[10px] font-bold text-[var(--cf-primary)]">
                        {tr('Book', 'Réserver')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <StaffAppointmentModal
        isOpen={staffModal.open}
        mode={staffModal.mode}
        onClose={() => setStaffModal((prev) => ({ ...prev, open: false }))}
        appointment={staffModal.appointment}
        preselectedDoctorId={staffModal.preselectedDoctorId}
        preselectedDate={staffModal.preselectedDate}
        preselectedTime={staffModal.preselectedTime}
        onSuccess={(msg) => {
          setActionBanner(msg);
          setTimeout(() => setActionBanner(null), 5000);
        }}
      />
    </div>
  );
};
