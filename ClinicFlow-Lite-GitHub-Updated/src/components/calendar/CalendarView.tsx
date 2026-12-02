import React, { useState, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Sparkles,
  Zap,
  CheckCircle2,
  BellRing,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { SLOT_TO_RANGE_MAP } from '../../data/initialData';
import { CheckInModal } from '../modals/CheckInModal';
import { WaitlistModal } from '../modals/WaitlistModal';
import { translateTerm } from '../../i18n/translations';
import { playConfirmChime, playSoftNotice } from '../../utils/soundEffects';
import { getLocalTodayDateString, getLocalTomorrowDateString } from '../../utils/appointmentProximity';

export const CalendarView: React.FC = () => {
  const {
    language,
    t,
    getMonthAvailability,
    selectedDate,
    setSelectedDate,
    appointments,
    cancelAppointment,
    rescheduleAppointment,
    highlightedAppointmentId,
    waitlist,
    joinWaitlist,
    leaveWaitlist,
    simulateSlotOpeningAndAutoEnroll,
    currentUser,
    doctors,
    siteConfig,
    activeClinic,
    openBookingModal,
  } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [viewedMonth, setViewedMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return {
      year: now.getFullYear(),
      month: now.getMonth(),
    };
  });

  const [checkInModalOpen, setCheckInModalOpen] = useState(false);
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [dayWaitlistModalOpen, setDayWaitlistModalOpen] = useState(false);
  const [targetAptId, setTargetAptId] = useState<string>('');
  const [newRescheduleTime, setNewRescheduleTime] = useState<string>('02:30pm - 03:30pm');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  const monthDays = useMemo(
    () => getMonthAvailability(viewedMonth.year, viewedMonth.month),
    [getMonthAvailability, viewedMonth]
  );

  // Compute Monday-first leading filler days
  const firstDayOfWeek = new Date(viewedMonth.year, viewedMonth.month, 1).getDay(); // 0=Sun..6=Sat
  const leadingFillersCount = (firstDayOfWeek + 6) % 7; // Mon=0..Sun=6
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
      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
    );
  };

  const handleNextMonth = () => {
    setViewedMonth((prev) =>
      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
    );
  };

  const selectedDayData =
    monthDays.find((d) => d.date === selectedDate) ||
    getMonthAvailability(
      Number(selectedDate.split('-')[0]) || 2026,
      (Number(selectedDate.split('-')[1]) || 11) - 1
    ).find((d) => d.date === selectedDate);

  const isUnavailableDay = selectedDayData?.status === 'unavailable';
  const isClosedDay = selectedDayData?.status === 'closed';

  const activeDateWaitlist = waitlist.find(
    (w) => w.date === selectedDate && w.status === 'active'
  );
  const isCurrentDateWaitlisted = !!activeDateWaitlist;

  const enrolledDateWaitlist = waitlist.find(
    (w) => w.date === selectedDate && w.status === 'enrolled'
  );

  const enrolledAppointmentForDate = appointments.find(
    (a) =>
      a.date === selectedDate &&
      a.status === 'upcoming' &&
      (a.reason?.includes('Waitlist') ||
        a.type?.includes('Waitlist') ||
        a.notes?.includes('Waitlist') ||
        a.id === enrolledDateWaitlist?.enrolledAppointmentId)
  );

  const isAutoEnrolledOnDate = !!enrolledAppointmentForDate;
  const activeDayWaitlists = waitlist.filter((w) => w.status === 'active' && w.date);

  const getStatusBgColor = (status: string, isSelected: boolean) => {
    if (isSelected) {
      return 'ring-2 ring-[var(--cf-primary)] ring-offset-2 bg-[var(--cf-primary-light)]/50';
    }
    switch (status) {
      case 'available':
        return 'bg-[#bfe3b4] text-slate-800 hover:bg-[#b0dba3]';
      case 'limited':
        return 'bg-[#fae392] text-slate-800 hover:bg-[#f6da76]';
      case 'unavailable':
        return 'bg-[#c5cbd3] text-slate-700 hover:bg-[#bac1ca]';
      case 'closed':
        return 'bg-slate-100 text-slate-400 cursor-not-allowed';
      default:
        return 'bg-white text-slate-700';
    }
  };

  const handleDayClick = (dayDate: string, status: string) => {
    if (status !== 'closed') {
      setSelectedDate(dayDate);
    }
  };

  const handleFastJoinWaitlist = () => {
    const primaryDoc = doctors[0];
    joinWaitlist({
      doctorSpecialty: primaryDoc ? `${primaryDoc.specialty} (${primaryDoc.name})` : 'General Practice',
      preferredTime: 'Any Available Slot',
      phone: currentUser.phone || '',
      email: currentUser.email,
      date: selectedDate,
      autoEnroll: true,
      doctorId: primaryDoc?.id || 'amanda-clara',
      doctorName: primaryDoc?.name || 'Dr. Amanda Clara',
    });
    playConfirmChime();
  };

  const todayDateStr = getLocalTodayDateString(currentUser.timezone);
  const tomorrowDateStr = getLocalTomorrowDateString(currentUser.timezone);
  const activeUpcoming = appointments.filter((a) => a.status !== 'cancelled');
  const selectedDayBookings = activeUpcoming.filter((a) => a.date === selectedDate);
  const upcomingToday = activeUpcoming.filter((a) => a.date === todayDateStr);
  const upcomingTomorrow = activeUpcoming.filter((a) => a.date === tomorrowDateStr);
  const upcomingOther = activeUpcoming.filter(
    (a) => a.date !== todayDateStr && a.date !== tomorrowDateStr
  );

  const handleOpenReschedule = (aptId: string) => {
    const fallback = aptId || activeUpcoming[0]?.id || '';
    if (!fallback) return;
    setTargetAptId(fallback);
    setRescheduleError(null);
    setRescheduleModalOpen(true);
  };

  const confirmReschedule = async () => {
    if (targetAptId) {
      setRescheduleError(null);
      const res = await rescheduleAppointment(targetAptId, selectedDate, newRescheduleTime);
      if (!res.ok) {
        setRescheduleError(
          res.error
            ? translateTerm(res.error, language)
            : tr('That time slot is already booked.', 'Ce créneau est déjà réservé.')
        );
        playSoftNotice();
        return;
      }
      playConfirmChime();
      setRescheduleModalOpen(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Full Monthly Calendar Matrix (8 cols) */}
        <div className="lg:col-span-8 bg-white rounded-2xl p-4 sm:p-7 border border-slate-200/80 shadow-xs">
          {/* Calendar Header with working prev/next controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-5 sm:mb-6">
            <div className="flex items-center justify-between sm:justify-start gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 capitalize">{monthLabel}</h2>
              <div className="flex items-center text-slate-500 ml-1">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center hover:text-slate-900 rounded-lg hover:bg-slate-100 transition"
                  aria-label={tr('Previous month', 'Mois précédent')}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center hover:text-slate-900 rounded-lg hover:bg-slate-100 transition"
                  aria-label={tr('Next month', 'Mois suivant')}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-x-3 gap-y-1.5 text-[11px] sm:text-xs text-slate-600">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-sm bg-[#bfe3b4] shrink-0" />
                <span>{t.calendar.available}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-sm bg-[#fae392] shrink-0" />
                <span>{t.calendar.limitedSpots}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-sm bg-[#c5cbd3] shrink-0" />
                <span>{t.calendar.unavailableWaitlist}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-sm bg-slate-200 shrink-0" />
                <span>{t.calendar.closed}</span>
              </div>
            </div>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2 text-center text-[11px] sm:text-xs font-semibold text-slate-500">
            {t.calendar.weekdays.map((wd) => (
              <div key={wd} className="truncate">{wd}</div>
            ))}
          </div>

          {/* Month Days Grid */}
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {leadingDays.map((d) => (
              <div
                key={`prev-${d}`}
                className="h-12 sm:h-20 p-1.5 sm:p-2 rounded-lg bg-slate-50 text-slate-300 text-xs font-medium border border-slate-100 flex items-center justify-center sm:items-start sm:justify-start tabular-nums"
              >
                <span>{d}</span>
              </div>
            ))}

            {monthDays.map((day) => {
              const isSelected = day.date === selectedDate;
              const hasActiveWaitlist = waitlist.some(
                (w) => w.date === day.date && w.status === 'active'
              );
              const hasAutoEnrollment = appointments.some(
                (a) =>
                  a.date === day.date &&
                  a.status === 'upcoming' &&
                  (a.reason?.includes('Waitlist') || a.type?.includes('Waitlist'))
              );

              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => handleDayClick(day.date, day.status)}
                  className={`h-12 sm:h-20 p-1.5 sm:p-2 rounded-lg text-left text-xs font-medium transition flex flex-col items-center justify-center sm:items-stretch sm:justify-between group relative ${getStatusBgColor(
                    day.status,
                    isSelected
                  )}`}
                >
                  <div className="flex items-center justify-center sm:justify-between w-full">
                    <span className="font-semibold text-xs tabular-nums">
                      {day.dayNumber < 10 ? `0${day.dayNumber}` : day.dayNumber}
                    </span>
                    {hasActiveWaitlist && (
                      <span
                        className="w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white absolute top-1 right-1 sm:static"
                        title={t.calendar.smartWaitlistAvailable}
                      />
                    )}
                    {hasAutoEnrollment && (
                      <span
                        className="w-2 h-2 rounded-full bg-emerald-600 ring-2 ring-white absolute top-1 right-1 sm:static"
                        title={t.calendar.autoEnrolledBadge}
                      />
                    )}
                  </div>

                  {day.status === 'available' && (
                    <span className="text-[10px] text-emerald-800 font-semibold truncate hidden sm:inline tabular-nums">
                      {day.slotsRemaining} {t.calendar.slots}
                      {appointments.some((a) => a.date === day.date && a.status !== 'cancelled')
                        ? ` · ${
                            appointments.filter((a) => a.date === day.date && a.status !== 'cancelled')
                              .length
                          } ${tr('booked', 'réservé(s)')}`
                        : ''}
                    </span>
                  )}
                  {day.status === 'limited' && (
                    <span className="text-[10px] text-amber-900 font-semibold truncate hidden sm:inline tabular-nums">
                      {day.slotsRemaining} {t.calendar.left}
                    </span>
                  )}
                  {day.status === 'closed' && (
                    <span className="text-[10px] text-slate-400 font-semibold truncate hidden sm:inline">
                      {t.calendar.closed}
                    </span>
                  )}
                  {day.status === 'unavailable' && (
                    <div className="hidden sm:flex items-center justify-between w-full">
                      <span className="text-[10px] text-slate-700 font-semibold truncate">
                        {t.calendar.full}
                      </span>
                      {hasActiveWaitlist ? (
                        <span className="text-[9px] font-bold text-amber-900 bg-amber-200/90 px-1 py-0.2 rounded border border-amber-300 hidden sm:inline">
                          {t.calendar.waitlisted}
                        </span>
                      ) : hasAutoEnrollment ? (
                        <span className="text-[9px] font-bold text-emerald-800 bg-emerald-100 px-1 py-0.2 rounded border border-emerald-300 hidden sm:inline">
                          {t.calendar.enrolled}
                        </span>
                      ) : siteConfig.features.enableSmartWaitlist ? (
                        <span className="text-[9px] text-[var(--cf-primary-dark)] font-bold hidden sm:inline group-hover:underline">
                          {t.calendar.addWaitlist}
                        </span>
                      ) : null}
                    </div>
                  )}
                </button>
              );
            })}

            {trailingDays.map((d) => (
              <div
                key={`next-${d}`}
                className="h-12 sm:h-20 p-1.5 sm:p-2 rounded-lg bg-slate-50 text-slate-300 text-xs font-medium border border-slate-100 flex items-center justify-center sm:items-start sm:justify-start tabular-nums"
              >
                <span>{d < 10 ? `0${d}` : d}</span>
              </div>
            ))}
          </div>

          {/* Selected Date Detail Area */}
          {selectedDayData && (
            <div className="mt-6 pt-5 border-t border-slate-100">
              {selectedDayData.status === 'closed' ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 tabular-nums">
                      {selectedDayData.date} — {t.calendar.closed}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-600">
                      {translateTerm(siteConfig.receptionHours || activeClinic.hours, language)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {tr(
                      'The clinic is closed on this day. Please select an open day on the calendar to view available appointment slots.',
                      'La clinique est fermée ce jour-là. Veuillez choisir un jour ouvrable dans le calendrier pour voir les créneaux disponibles.'
                    )}
                  </p>
                </div>
              ) : selectedDayData.status === 'unavailable' ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 tabular-nums">
                        {selectedDayData.date} — {t.calendar.fullyBookedDay}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                        {t.calendar.zeroStandardSlots}
                      </span>
                    </div>
                    {siteConfig.features.enableSmartWaitlist && (
                      <span className="text-[11px] text-[var(--cf-primary)] font-medium flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        {t.calendar.smartWaitlistAvailable}
                      </span>
                    )}
                  </div>

                  {isAutoEnrolledOnDate && enrolledAppointmentForDate ? (
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 shadow-2xs">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <div className="p-2 rounded-lg bg-emerald-600 text-white shrink-0 mt-0.5">
                            <CheckCircle2 className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-emerald-950">
                              {t.calendar.autoEnrolledTitle}
                            </h4>
                            <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                              {t.calendar.autoEnrolledBody1}{' '}
                              <span className="font-semibold text-slate-900">
                                {translateTerm(enrolledAppointmentForDate.doctorName, language)}
                              </span>{' '}
                              {t.calendar.autoEnrolledBody2}{' '}
                              <span className="font-semibold text-slate-900">
                                {enrolledAppointmentForDate.time}
                              </span>
                              .
                            </p>
                          </div>
                        </div>

                        {siteConfig.features.enableVirtualCheckIn && (
                          <button
                            onClick={() => setCheckInModalOpen(true)}
                            className="w-full sm:w-auto min-h-[42px] px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition shrink-0"
                          >
                            {t.calendar.checkInNow}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : isCurrentDateWaitlisted ? (
                    <div className="p-4 rounded-xl bg-[var(--cf-primary-light)] border border-[var(--cf-primary)]/40 shadow-2xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <div className="p-2 rounded-lg bg-[var(--cf-primary)] text-white shrink-0 mt-0.5">
                            <BellRing className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-slate-900">
                              {t.calendar.waitlistPosTitle}
                            </h4>
                            <p className="text-xs text-slate-600 mt-1">
                              {t.calendar.waitlistPosBody.replace('{date}', selectedDayData.date)}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                          <button
                            type="button"
                            onClick={() => simulateSlotOpeningAndAutoEnroll(selectedDate)}
                            className="flex-1 sm:flex-initial min-h-[42px] px-3.5 py-2 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-sm transition flex items-center justify-center gap-1.5"
                          >
                            <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                            <span>{t.calendar.simulateSlotOpening}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => leaveWaitlist(selectedDate)}
                            className="min-h-[42px] px-3 py-2 text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                          >
                            {t.calendar.leave}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : siteConfig.features.enableSmartWaitlist ? (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 shadow-2xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                            <Sparkles className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
                            <span>{t.calendar.joinAutoEnrollTitle} {selectedDayData.date}</span>
                          </h4>
                          <p className="text-xs text-slate-600 mt-1 max-w-xl leading-relaxed">
                            {t.calendar.joinAutoEnrollBody}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                          <button
                            type="button"
                            onClick={() => setDayWaitlistModalOpen(true)}
                            className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-sm transition flex items-center justify-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5 shrink-0" />
                            <span>{t.calendar.joinWaitlistAutoEnroll}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleFastJoinWaitlist}
                            className="min-h-[44px] px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg border border-slate-200 transition"
                          >
                            {t.calendar.fastJoin}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">{t.calendar.noSlotsMsg}</p>
                  )}
                </div>
              ) : (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-bold text-slate-800 tabular-nums">
                      {t.calendar.openTimeSlotsFor} {selectedDayData.date}
                    </span>
                    <span className="text-[11px] text-[var(--cf-primary)] font-semibold tabular-nums">
                      {selectedDayData.slotsRemaining} {t.calendar.slotsAvailable}
                    </span>
                  </div>
                  {selectedDayData.slots.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {selectedDayData.slots.map((slot) => (
                        <button
                          key={slot}
                          onClick={() => {
                            openBookingModal({
                              date: selectedDate,
                              time: SLOT_TO_RANGE_MAP[slot] || slot,
                            });
                          }}
                          className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 hover:bg-[var(--cf-primary-light)] hover:border-[var(--cf-primary)] hover:text-[var(--cf-primary-dark)] transition flex items-center gap-1.5 tabular-nums"
                        >
                          <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{slot}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">{t.calendar.noSlotsMsg}</p>
                  )}

                  {selectedDayBookings.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-500">
                        {tr('Booked Appointments on', 'Rendez-vous réservés le')} {selectedDayData.date}
                      </p>
                      <div className="space-y-1.5">
                        {selectedDayBookings.map((apt) => (
                          <div
                            key={apt.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2 px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                              <span className="font-mono font-semibold text-slate-800 tabular-nums whitespace-nowrap shrink-0">
                                {apt.time}
                              </span>
                              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
                              <span className="text-slate-700 truncate">
                                {apt.unassigned
                                  ? tr(
                                      'Unassigned (Front Desk Matching)',
                                      "Non assigné (Attribution à l'accueil)"
                                    )
                                  : translateTerm(apt.doctorName, language)}
                              </span>
                              {apt.bookedForOther && (
                                <span className="px-1.5 py-0.5 rounded bg-[var(--cf-primary-light)] text-[var(--cf-primary-dark)] text-[10px] font-bold shrink-0">
                                  {tr('For', 'Pour')} {apt.patientName}
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500 shrink-0">
                              {translateTerm(apt.type, language)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Primary Action Row */}
          <div className="mt-6 flex justify-end gap-2">
            {isUnavailableDay ? (
              isAutoEnrolledOnDate && siteConfig.features.enableVirtualCheckIn ? (
                <button
                  onClick={() => setCheckInModalOpen(true)}
                  className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-sm transition text-center"
                >
                  {t.calendar.checkInAutoEnrolledSlot}
                </button>
              ) : isCurrentDateWaitlisted ? (
                <button
                  onClick={() => simulateSlotOpeningAndAutoEnroll(selectedDate)}
                  className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-sm transition flex items-center justify-center gap-1.5"
                >
                  <Zap className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{t.calendar.simulateAndAutoEnroll}</span>
                </button>
              ) : siteConfig.features.enableSmartWaitlist ? (
                <button
                  onClick={() => setDayWaitlistModalOpen(true)}
                  className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-sm transition text-center"
                >
                  {t.calendar.joinWaitlistForDay}
                </button>
              ) : null
            ) : isClosedDay ? null : (
              <button
                onClick={() => {
                  const firstOpen = selectedDayData?.slots[0];
                  openBookingModal({
                    date: selectedDate,
                    time: firstOpen ? SLOT_TO_RANGE_MAP[firstOpen] || firstOpen : '09:00am - 10:00am',
                  });
                }}
                className="w-full sm:w-auto min-h-[46px] px-6 py-3 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs sm:text-sm font-bold rounded-lg shadow-sm transition text-center"
              >
                {t.calendar.confirmBooking}
              </button>
            )}
          </div>
        </div>

        {/* Right: Upcoming Consultations Rail (4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs">
            <h3 className="text-base font-bold text-slate-900 mb-4">{t.calendar.upcoming}</h3>

            {activeDayWaitlists.length > 0 && (
              <div className="mb-5 p-3 rounded-xl bg-[var(--cf-primary-light)]/70 border border-[var(--cf-primary)]/30">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold text-[var(--cf-primary-dark)] uppercase tracking-wider flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    {t.calendar.armedDayWaitlists} ({activeDayWaitlists.length})
                  </span>
                </div>
                <div className="space-y-2">
                  {activeDayWaitlists.map((wl) => (
                    <div
                      key={wl.id}
                      className="p-2 bg-white rounded-lg border border-slate-200 text-xs flex items-center justify-between gap-2 shadow-2xs"
                    >
                      <div>
                        <p className="font-bold text-slate-900 tabular-nums">{wl.date}</p>
                        <p className="text-[10px] text-slate-500 truncate">
                          {translateTerm(wl.doctorName || wl.doctorSpecialty, language)} · {t.calendar.autoEnrollActive}
                        </p>
                      </div>
                      <button
                        onClick={() => simulateSlotOpeningAndAutoEnroll(wl.date || selectedDate)}
                        className="px-2 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded text-[10px] font-bold flex items-center gap-1 shrink-0"
                      >
                        <Zap className="w-3 h-3 text-amber-300" />
                        <span>{t.calendar.openSlot}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Today Group */}
            <div className="mb-4">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                {t.calendar.today}
              </p>
              {upcomingToday.length === 0 ? (
                <p className="text-xs text-slate-400 italic">{t.calendar.noAppointmentsToday}</p>
              ) : (
                upcomingToday.map((apt) => (
                  <div
                    key={apt.id}
                    onClick={() => handleOpenReschedule(apt.id)}
                    className={`p-3.5 rounded-xl border mb-2 text-xs cursor-pointer transition ${
                      apt.id === highlightedAppointmentId
                        ? 'border-[var(--cf-primary)] bg-[var(--cf-primary-light)] ring-2 ring-[var(--cf-primary)]'
                        : 'border-slate-100 bg-slate-50/50 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2 mb-1">
                      <p className="font-bold text-slate-900">{translateTerm(apt.type, language)}</p>
                      <span className="text-[10px] text-slate-400 tabular-nums shrink-0">{apt.date}</span>
                    </div>
                    {apt.bookedForOther && (
                      <p className="text-[11px] font-bold text-[var(--cf-primary-dark)] mb-0.5">
                        {tr('For', 'Pour')} {apt.patientName}
                        {apt.patientRelationship ? ` (${translateTerm(apt.patientRelationship, language)})` : ''}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">{apt.time}</p>
                    <p className="text-[11px] text-[var(--cf-primary-dark)] font-medium mt-1">
                      {apt.unassigned
                        ? tr('Unassigned · Front Desk Matching', "Non assigné · Attribution à l'accueil")
                        : translateTerm(apt.doctorName, language)}
                    </p>
                    {apt.intakeStatus === 'intake-requested' && (
                      <p className="text-[10px] text-[#204070] font-semibold mt-1">
                        {tr('Intake info requested', "Infos d'admission demandées")} ({apt.intakeMeetingPreference})
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Tomorrow Group */}
            <div className="mb-4">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                {t.calendar.tomorrow}
              </p>
              {upcomingTomorrow.length === 0 ? (
                <p className="text-xs text-slate-400 italic">{t.calendar.noAppointmentsTomorrow}</p>
              ) : (
                upcomingTomorrow.map((apt) => (
                  <div
                    key={apt.id}
                    onClick={() => handleOpenReschedule(apt.id)}
                    className={`p-3.5 rounded-xl border mb-2 text-xs cursor-pointer transition ${
                      apt.id === highlightedAppointmentId
                        ? 'border-[var(--cf-primary)] bg-[var(--cf-primary-light)] ring-2 ring-[var(--cf-primary)]'
                        : 'border-slate-100 bg-slate-50/50 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2 mb-1">
                      <p className="font-bold text-slate-900">{translateTerm(apt.type, language)}</p>
                      <span className="text-[10px] text-slate-400 tabular-nums shrink-0">{apt.date}</span>
                    </div>
                    {apt.bookedForOther && (
                      <p className="text-[11px] font-bold text-[var(--cf-primary-dark)] mb-0.5">
                        {tr('For', 'Pour')} {apt.patientName}
                        {apt.patientRelationship ? ` (${translateTerm(apt.patientRelationship, language)})` : ''}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">{apt.time}</p>
                    <p className="text-[11px] text-[var(--cf-primary-dark)] font-medium mt-1">
                      {apt.unassigned
                        ? tr('Unassigned · Front Desk Matching', "Non assigné · Attribution à l'accueil")
                        : translateTerm(apt.doctorName, language)}
                    </p>
                    {apt.intakeStatus === 'intake-requested' && (
                      <p className="text-[10px] text-[#204070] font-semibold mt-1">
                        {tr('Intake info requested', "Infos d'admission demandées")} ({apt.intakeMeetingPreference})
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Other Upcoming Dates */}
            {upcomingOther.length > 0 && (
              <div className="mb-5 pt-3 border-t border-slate-100">
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  {tr('Scheduled Later', 'Planifiés plus tard')}
                </p>
                {upcomingOther.map((apt) => (
                  <div
                    key={apt.id}
                    onClick={() => handleOpenReschedule(apt.id)}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/40 mb-2 text-xs cursor-pointer hover:border-slate-300"
                  >
                    <div className="flex justify-between items-start gap-2 mb-1">
                      <p className="font-bold text-slate-900">{translateTerm(apt.type, language)}</p>
                      <span className="text-[10px] font-bold text-slate-500 tabular-nums shrink-0">{apt.date}</span>
                    </div>
                    {apt.bookedForOther && (
                      <p className="text-[11px] font-bold text-[var(--cf-primary-dark)] mb-0.5">
                        {tr('For', 'Pour')} {apt.patientName}
                        {apt.patientRelationship ? ` (${translateTerm(apt.patientRelationship, language)})` : ''}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-600 font-mono tabular-nums">{apt.time}</p>
                    <p className="text-[11px] text-[var(--cf-primary-dark)] font-medium mt-0.5">
                      {apt.unassigned
                        ? tr('Unassigned · Front Desk Matching', "Non assigné · Attribution à l'accueil")
                        : translateTerm(apt.doctorName, language)}
                    </p>
                    {apt.intakeStatus === 'intake-requested' && (
                      <p className="text-[10px] text-[#204070] font-semibold mt-1">
                        {tr('Intake info requested', "Infos d'admission demandées")} ({apt.intakeMeetingPreference})
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Upcoming Actions */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              {siteConfig.features.enableVirtualCheckIn && (
                <button
                  onClick={() => setCheckInModalOpen(true)}
                  className="w-full py-2.5 px-4 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-2xs transition"
                >
                  {t.calendar.checkInNow}
                </button>
              )}
              <button
                onClick={() => handleOpenReschedule(activeUpcoming[0]?.id || '')}
                disabled={activeUpcoming.length === 0}
                className="w-full py-2.5 px-4 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-lg border border-slate-200 transition disabled:opacity-40"
              >
                {t.calendar.cancelReschedule}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modals */}
      <WaitlistModal
        isOpen={dayWaitlistModalOpen}
        onClose={() => setDayWaitlistModalOpen(false)}
        preselectedDate={selectedDate}
      />

      <CheckInModal
        isOpen={checkInModalOpen}
        onClose={() => setCheckInModalOpen(false)}
      />

      {/* Reschedule Modal */}
      {rescheduleModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl relative border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-2">{t.calendar.cancelOrReschedule}</h3>
            <p className="text-xs text-slate-500 mb-4">
              {t.calendar.chooseNewSlot.replace('{date}', selectedDate)}
            </p>

            <div className="space-y-3 mb-5">
              {activeUpcoming.length > 1 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {tr('Select Appointment', 'Sélectionner le rendez-vous')}
                  </label>
                  <select
                    value={targetAptId}
                    onChange={(e) => setTargetAptId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                  >
                    {activeUpcoming.map((apt) => (
                      <option key={apt.id} value={apt.id}>
                        {apt.date} · {apt.bookedForOther ? `${tr('For', 'Pour')} ${apt.patientName} · ` : ''}
                        {translateTerm(apt.doctorName, language)} ({apt.time})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.calendar.newTimeSlot}
                </label>
                <select
                  value={newRescheduleTime}
                  onChange={(e) => setNewRescheduleTime(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                >
                  {Object.values(SLOT_TO_RANGE_MAP).map((slotRange) => (
                    <option key={slotRange} value={slotRange}>
                      {slotRange}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {isClosedDay ? (
              <p className="mb-3 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                {tr(
                  `${selectedDate} is a closed clinic day. Select an open weekday on the calendar to reschedule to a new date.`,
                  `Le ${selectedDate} est un jour de fermeture. Sélectionnez un jour ouvrable dans le calendrier pour reporter le rendez-vous.`
                )}
              </p>
            ) : null}

            {rescheduleError && (
              <p className="mb-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {rescheduleError}
              </p>
            )}

            <div className="flex flex-col gap-2">
              <button
                data-sound="confirm"
                disabled={isClosedDay}
                onClick={confirmReschedule}
                className="w-full py-2.5 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {t.calendar.saveReschedule}
              </button>
              <button
                data-sound="confirm"
                onClick={async () => {
                  if (targetAptId) {
                    await cancelAppointment(targetAptId);
                    playSoftNotice();
                  }
                  setRescheduleModalOpen(false);
                }}
                className="w-full py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200"
              >
                {t.calendar.cancelAppointment}
              </button>
              <button
                onClick={() => setRescheduleModalOpen(false)}
                className="w-full py-2 text-xs text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
