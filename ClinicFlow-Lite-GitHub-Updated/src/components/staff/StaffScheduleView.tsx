import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Plus,
  Trash2,
  Zap,
  Users,
  Clock,
  ChevronLeft,
  ChevronRight,
  ArrowRightLeft,
  Send,
  UserPlus,
  Check,
  X,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { Appointment, DayAvailability } from '../../types/clinic';
import { translateTerm } from '../../i18n/translations';
import { StaffAppointmentModal, StaffModalMode } from '../modals/StaffAppointmentModal';
import { getLocalTodayDateString } from '../../utils/appointmentProximity';

export const StaffScheduleView: React.FC = () => {
  const {
    language,
    t,
    getMonthAvailability,
    getDoctorMonthAvailability,
    selectedDate,
    setSelectedDate,
    appointments,
    waitlist,
    doctors,
    activeClinic,
    toggleDayStatus,
    addSlotToDay,
    removeSlotFromDay,
    simulateSlotOpeningAndAutoEnroll,
    currentUser,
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

  const [viewedMonth, setViewedMonth] = useState<{ year: number; month: number }>(() => {
    const parts = (selectedDate || todayStr).split('-').map(Number);
    if (parts[0] && parts[1]) {
      return { year: parts[0], month: parts[1] - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const [selectedScheduleDoctorId, setSelectedScheduleDoctorId] = useState<string>(
    () => selfDoctorMatch?.id || clinicDoctors[0]?.id || 'clinic'
  );
  const [newSlotInput, setNewSlotInput] = useState('04:00 PM');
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

  const selectedScheduleDoctor =
    clinicDoctors.find((d) => d.id === selectedScheduleDoctorId) || null;
  const activeDoctorIdParam = selectedScheduleDoctor?.id;

  const monthDays = useMemo(() => {
    if (selectedScheduleDoctor) {
      return getDoctorMonthAvailability(
        selectedScheduleDoctor.id,
        viewedMonth.year,
        viewedMonth.month,
        clinicId
      );
    }
    return getMonthAvailability(viewedMonth.year, viewedMonth.month, clinicId);
  }, [
    selectedScheduleDoctor,
    getDoctorMonthAvailability,
    getMonthAvailability,
    viewedMonth.year,
    viewedMonth.month,
    clinicId,
  ]);

  const firstDayOfWeek = new Date(viewedMonth.year, viewedMonth.month, 1).getDay();
  const leadingFillersCount = (firstDayOfWeek + 6) % 7;
  const prevMonthTotalDays = new Date(viewedMonth.year, viewedMonth.month, 0).getDate();
  const leadingDays = Array.from(
    { length: leadingFillersCount },
    (_, i) => prevMonthTotalDays - leadingFillersCount + 1 + i
  );
  const totalGridCells = Math.ceil((leadingFillersCount + monthDays.length) / 7) * 7;
  const trailingCount = totalGridCells - (leadingFillersCount + monthDays.length);
  const trailingDays = Array.from({ length: trailingCount }, (_, i) => i + 1);

  const monthLabel = new Date(viewedMonth.year, viewedMonth.month, 1).toLocaleDateString(
    language === 'FR' ? 'fr-CA' : 'en-US',
    { month: 'long', year: 'numeric' }
  );

  const handlePrevMonth = () => {
    setViewedMonth((prev) =>
      prev.month === 0
        ? { year: prev.year - 1, month: 11 }
        : { year: prev.year, month: prev.month - 1 }
    );
  };

  const handleNextMonth = () => {
    setViewedMonth((prev) =>
      prev.month === 11
        ? { year: prev.year + 1, month: 0 }
        : { year: prev.year, month: prev.month + 1 }
    );
  };

  const handleJumpToday = () => {
    const [y, m] = todayStr.split('-').map(Number);
    if (y && m) {
      setViewedMonth({ year: y, month: m - 1 });
    }
    setSelectedDate(todayStr);
  };

  const selectedDayObj =
    monthDays.find((d) => d.date === selectedDate) ||
    monthDays.find((d) => d.date === todayStr) ||
    monthDays[0];

  const dayAppointments = appointments.filter(
    (a) =>
      a.date === selectedDayObj.date &&
      a.status !== 'cancelled' &&
      (!selectedScheduleDoctor || a.doctorId === selectedScheduleDoctor.id)
  );
  const dayWaitlist = waitlist.filter(
    (w) =>
      (w.date === selectedDayObj.date || !w.date) &&
      w.status === 'active' &&
      (!selectedScheduleDoctor || !w.doctorId || w.doctorId === selectedScheduleDoctor.id)
  );

  const getStatusCellStyle = (status: DayAvailability['status'], isSelected: boolean) => {
    const ring = isSelected ? 'ring-2 ring-blue-600 border-blue-600' : 'border-slate-200/80';
    switch (status) {
      case 'available':
        return `bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-900 ${ring}`;
      case 'limited':
        return `bg-amber-50/80 hover:bg-amber-100/70 text-amber-900 ${ring}`;
      case 'unavailable':
        return `bg-rose-50/70 hover:bg-rose-100/70 text-rose-900 ${ring}`;
      case 'closed':
        return `bg-slate-100 hover:bg-slate-200/70 text-slate-500 ${ring}`;
    }
  };

  const handleAddSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSlotInput.trim()) return;
    addSlotToDay(selectedDayObj.date, newSlotInput, activeDoctorIdParam);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header & Clinician Schedule Switcher */}
      <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <CalendarIcon className="w-5 h-5 text-blue-600 shrink-0" />
              <span>{t.staff.schedule.title}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {tr(
                'Inspect and manage individual clinician open slots, book patients, or move/refer visits across schedules.',
                'Consultez et gérez les créneaux libres de chaque clinicien, réservez des patients ou déplacez/référez des visites entre horaires.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition"
              aria-label={tr('Previous month', 'Mois précédent')}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-bold text-slate-800 bg-slate-100 px-3 py-1.5 rounded-lg min-w-[130px] text-center capitalize">
              {monthLabel}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition"
              aria-label={tr('Next month', 'Mois suivant')}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleJumpToday}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition whitespace-nowrap"
            >
              {tr('Today', "Aujourd'hui")}
            </button>
          </div>
        </div>

        {/* Separate Clinician Schedules Switcher */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
            {tr('Clinician Schedule:', 'Horaire du clinicien :')}
          </span>
          {clinicDoctors.map((doc) => {
            const isActive = selectedScheduleDoctorId === doc.id;
            const isSelf = selfDoctorMatch?.id === doc.id;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => setSelectedScheduleDoctorId(doc.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[var(--cf-primary)] text-white border-[var(--cf-primary)]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {doc.name}
                {isSelf ? tr(' (Me)', ' (Moi)') : ''} · {translateTerm(doc.specialty, language)}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setSelectedScheduleDoctorId('clinic')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap shrink-0 ${
              selectedScheduleDoctorId === 'clinic'
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tr('Clinic Default Template', 'Modèle par défaut de la clinique')}
          </button>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Month Matrix */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-3.5 sm:p-6 border border-slate-200/80 shadow-xs">
          <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2 text-center text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {t.calendar.weekdays.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {leadingDays.map((dayNum) => (
              <div
                key={`lead-${dayNum}`}
                className="p-1.5 sm:p-2 rounded-lg sm:rounded-xl border border-slate-100 bg-slate-50/60 text-slate-300 text-xs font-mono text-center min-h-[52px] sm:min-h-[72px] flex flex-col justify-between"
              >
                <span>{dayNum}</span>
              </div>
            ))}

            {monthDays.map((day) => {
              const isSelected = day.date === selectedDayObj.date;
              const isToday = day.date === todayStr;
              const bookedCount = appointments.filter(
                (a) =>
                  a.date === day.date &&
                  a.status !== 'cancelled' &&
                  (!selectedScheduleDoctor || a.doctorId === selectedScheduleDoctor.id)
              ).length;
              const wlCount = waitlist.filter(
                (w) =>
                  w.date === day.date &&
                  w.status === 'active' &&
                  (!selectedScheduleDoctor || !w.doctorId || w.doctorId === selectedScheduleDoctor.id)
              ).length;

              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDate(day.date)}
                  className={`p-1.5 sm:p-2 rounded-lg sm:rounded-xl border text-left transition min-h-[52px] sm:min-h-[72px] flex flex-col justify-between ${getStatusCellStyle(
                    day.status,
                    isSelected
                  )}`}
                >
                  <div className="flex items-center justify-between w-full gap-0.5">
                    <span
                      className={`text-[11px] sm:text-xs font-bold font-mono tabular-nums ${
                        isToday ? 'underline decoration-2 underline-offset-2' : ''
                      }`}
                    >
                      {String(day.dayNumber).padStart(2, '0')}
                    </span>
                    {wlCount > 0 && (
                      <span className="text-[9px] sm:text-[10px] font-bold bg-amber-500 text-white px-1 rounded">
                        WL
                      </span>
                    )}
                  </div>

                  <div className="space-y-0.5 w-full">
                    <p className="text-[9px] sm:text-[10px] font-semibold font-mono tabular-nums truncate">
                      {day.status === 'closed' ? (
                        <span>{t.calendar.closed}</span>
                      ) : (
                        <>
                          {day.slots.length}
                          <span className="hidden sm:inline"> {t.calendar.slots}</span>
                          <span className="sm:hidden">s</span>
                        </>
                      )}
                    </p>
                    {bookedCount > 0 && (
                      <p className="text-[9px] sm:text-[10px] font-bold text-blue-700 font-mono tabular-nums truncate">
                        {bookedCount}
                        <span className="hidden sm:inline"> {tr('apt', 'rdv')}</span>
                      </p>
                    )}
                  </div>
                </button>
              );
            })}

            {trailingDays.map((dayNum) => (
              <div
                key={`trail-${dayNum}`}
                className="p-1.5 sm:p-2 rounded-lg sm:rounded-xl border border-slate-100 bg-slate-50/60 text-slate-300 text-xs font-mono text-center min-h-[52px] sm:min-h-[72px] flex flex-col justify-between"
              >
                <span>{dayNum}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Selected Day Control Panel */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs text-slate-500 font-semibold">
                {selectedScheduleDoctor
                  ? `${selectedScheduleDoctor.name} (${translateTerm(selectedScheduleDoctor.specialty, language)})`
                  : tr('Clinic Default Template', 'Modèle par défaut de la clinique')}
              </p>
              <h3 className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                {selectedDayObj.date}
              </h3>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold font-mono tabular-nums">
              {t.staff.schedule.openSlotsCount.replace('{count}', String(selectedDayObj.slots.length))}
            </span>
          </div>

          {/* Toggle Day Status */}
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'available', label: t.staff.schedule.statusOptions.available },
                { id: 'limited', label: t.staff.schedule.statusOptions.limited },
                { id: 'unavailable', label: t.staff.schedule.statusOptions.unavailable },
                { id: 'closed', label: t.staff.schedule.statusOptions.closed },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => toggleDayStatus(selectedDayObj.date, opt.id, activeDoctorIdParam)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition text-left ${
                  selectedDayObj.status === opt.id
                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Add Time Slot */}
          <form onSubmit={handleAddSlot} className="space-y-2 pt-2 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-700">
              {t.staff.schedule.addSlotLabel}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newSlotInput}
                onChange={(e) => setNewSlotInput(e.target.value)}
                placeholder={t.staff.schedule.addSlotPlaceholder}
                className="flex-1 min-w-0 px-3 py-2 min-h-[40px] text-xs rounded-lg border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                className="px-3.5 py-2 min-h-[40px] bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1 transition whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.staff.schedule.addSlotBtn}</span>
              </button>
            </div>
          </form>

          {/* Current Open Slots List — Click Book to schedule a patient directly */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-700">{t.staff.schedule.currentSlotsTitle}</p>
              <span className="text-[11px] text-slate-400">{tr('Click Book to fill a slot', 'Cliquez sur Réserver pour remplir un créneau')}</span>
            </div>
            {selectedDayObj.slots.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">{t.staff.schedule.noSlotsTitle}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {selectedDayObj.slots.map((slot) => (
                  <div
                    key={slot}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono font-semibold text-slate-800"
                  >
                    <Clock className="w-3 h-3 text-blue-600 shrink-0" />
                    <span>{slot}</span>
                    <button
                      type="button"
                      onClick={() =>
                        openStaffModal('book', {
                          preselectedDoctorId: selectedScheduleDoctor?.id,
                          preselectedDate: selectedDayObj.date,
                          preselectedTime: slot,
                        })
                      }
                      className="px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 font-sans text-[10px] font-bold transition whitespace-nowrap"
                    >
                      {tr('Book', 'Réserver')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        removeSlotFromDay(selectedDayObj.date, slot, activeDoctorIdParam)
                      }
                      className="text-slate-400 hover:text-rose-600 transition p-0.5"
                      title={t.common.close}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Booked Patients for Selected Date with Move / Refer */}
          <div className="space-y-2 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-700">
                {t.staff.schedule.bookedPatientsTitle.replace('{date}', selectedDayObj.date)}
              </p>
              <button
                type="button"
                onClick={() =>
                  openStaffModal('book', {
                    preselectedDoctorId: selectedScheduleDoctor?.id,
                    preselectedDate: selectedDayObj.date,
                  })
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition whitespace-nowrap"
              >
                <UserPlus className="w-3 h-3" />
                <span>{tr('Book Patient', 'Réserver')}</span>
              </button>
            </div>
            {dayAppointments.length === 0 ? (
              <p className="text-xs text-slate-400">{t.staff.schedule.noBookedPatients}</p>
            ) : (
              <div className="space-y-2">
                {dayAppointments.map((apt) => (
                  <div
                    key={apt.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col gap-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">{apt.patientName}</p>
                        {apt.bookedForOther && apt.bookedByName && (
                          <p className="text-[11px] font-semibold text-blue-700">
                            {tr('Booked by', 'Réservé par')} {apt.bookedByName}
                            {apt.patientRelationship ? ` (${translateTerm(apt.patientRelationship, language)})` : ''}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500">
                          {translateTerm(apt.type, language)} · {apt.time}
                          {!selectedScheduleDoctor ? ` · ${apt.doctorName}` : ''}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-700 shrink-0">
                        {translateTerm(apt.status, language)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200/70">
                      {apt.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => openStaffModal('move', { appointment: apt })}
                          className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold transition inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <ArrowRightLeft className="w-3 h-3" />
                          <span>{tr('Move', 'Déplacer')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openStaffModal('refer', { appointment: apt })}
                        className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold transition inline-flex items-center gap-1 whitespace-nowrap"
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

          {/* Waitlist Demand & Auto-Enroll Trigger */}
          <div className="space-y-2 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-amber-600" />
                <span>{t.staff.schedule.waitlistDemandTitle}</span>
              </p>
              <span className="text-[11px] font-mono font-bold text-amber-700">
                {dayWaitlist.length}
              </span>
            </div>

            {dayWaitlist.length === 0 ? (
              <p className="text-xs text-slate-400">{t.staff.schedule.noWaitlistDemand}</p>
            ) : (
              <div className="space-y-2">
                {dayWaitlist.map((w) => (
                  <div
                    key={w.id}
                    className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">{w.patientName}</p>
                      <p className="text-[11px] text-slate-600">
                        {translateTerm(w.doctorSpecialty, language)} · {w.phone}
                      </p>
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    simulateSlotOpeningAndAutoEnroll(
                      selectedDayObj.date,
                      '10:30 AM',
                      selectedScheduleDoctor?.id || currentUser.id
                    )
                  }
                  className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition flex items-center justify-center gap-1.5"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{t.staff.schedule.releaseAndAutoEnroll}</span>
                </button>
              </div>
            )}
          </div>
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
