/**
 * Utilities for evaluating appointment date/time proximity so that:
 * - Virtual Check-In is only permitted close to the day of the visit (same-day / imminent).
 * - Automatic Live Queue activation upon booking only triggers when the visit is today
 *   and soon to be called up / in line (e.g. within 90 minutes before up to 30 minutes after start).
 */

export const getLocalTodayDateString = (timezone?: string): string => {
  try {
    if (timezone) {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      if (/^\d{4}-\d{2}-\d{2}$/.test(parts)) return parts;
    }
  } catch {
    // Fallback to host local date
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const getLocalTomorrowDateString = (timezone?: string): string => {
  const todayStr = getLocalTodayDateString(timezone);
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

export const getNowMinutesInTimezone = (timezone?: string): number => {
  try {
    if (timezone) {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(new Date());
      const hh = Number(parts.find((p) => p.type === 'hour')?.value);
      const mm = Number(parts.find((p) => p.type === 'minute')?.value);
      if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
        return (hh === 24 ? 0 : hh) * 60 + mm;
      }
    }
  } catch {
    // Fallback to host local time
  }
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};

/**
 * Parses slot strings like "09:00 AM", "10:00am - 11:00am", "02:30 PM", "14:00"
 * into minutes since midnight (0..1439). Returns null if unparseable.
 */
export const parseSlotStartMinutes = (timeStr?: string): number | null => {
  if (!timeStr) return null;
  const startPart = timeStr.split('-')[0].trim();
  const ampmMatch = startPart.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (ampmMatch) {
    let hh = parseInt(ampmMatch[1], 10);
    const mm = parseInt(ampmMatch[2], 10);
    const period = ampmMatch[3].toLowerCase();
    if (period === 'pm' && hh < 12) hh += 12;
    if (period === 'am' && hh === 12) hh = 0;
    return hh * 60 + mm;
  }
  const match24 = startPart.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const hh = parseInt(match24[1], 10);
    const mm = parseInt(match24[2], 10);
    return hh * 60 + mm;
  }
  return null;
};

export interface AppointmentProximityInfo {
  todayStr: string;
  daysUntil: number;
  isToday: boolean;
  isPastDay: boolean;
  isFutureDay: boolean;
  minutesUntilStart: number | null;
  /** True when the visit is today and within [-30 min, +90 min] of start time (soon to be called up). */
  isSoonToBeCalled: boolean;
  /** True when the patient may check in to join the live queue (on visit day, not long past). */
  canCheckIn: boolean;
  reasonText: string;
}

export const getAppointmentProximity = (
  dateStr: string,
  timeStr: string,
  timezone?: string,
  lang: 'EN' | 'FR' = 'EN'
): AppointmentProximityInfo => {
  const todayStr = getLocalTodayDateString(timezone);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [ay, am, ad] = dateStr.split('-').map(Number);

  const todayUtc = Date.UTC(ty, tm - 1, td);
  const aptUtc = Date.UTC(ay, am - 1, ad);
  const daysUntil = Number.isNaN(aptUtc) ? 999 : Math.round((aptUtc - todayUtc) / 86_400_000);

  const isToday = daysUntil === 0;
  const isPastDay = daysUntil < 0;
  const isFutureDay = daysUntil > 0;

  const startMinutes = parseSlotStartMinutes(timeStr);
  const nowMinutes = getNowMinutesInTimezone(timezone);
  const minutesUntilStart =
    isToday && startMinutes !== null ? startMinutes - nowMinutes : null;

  const isSoonToBeCalled =
    isToday &&
    minutesUntilStart !== null &&
    minutesUntilStart >= -30 &&
    minutesUntilStart <= 90;

  // Check-in is allowed on the day of the appointment (as long as the slot didn't end hours ago)
  const notLongPast = minutesUntilStart === null || minutesUntilStart >= -120;
  const canCheckIn = isToday && notLongPast;

  let reasonText = '';
  if (lang === 'FR') {
    if (isPastDay) {
      reasonText = `La date de ce rendez-vous (${dateStr}) est déjà passée.`;
    } else if (isFutureDay) {
      reasonText =
        daysUntil === 1
          ? `Votre visite est demain (${dateStr}). La file en direct et l'enregistrement ouvrent le jour de votre visite.`
          : `Votre visite est dans ${daysUntil} jours (${dateStr}). La file en direct et l'enregistrement ouvrent le jour de votre visite.`;
    } else if (!notLongPast) {
      reasonText = "Ce créneau est déjà passé aujourd'hui. Veuillez contacter l'accueil ou replanifier.";
    } else if (isSoonToBeCalled) {
      reasonText = 'Votre rendez-vous approche — la file en direct est active.';
    } else {
      reasonText = "Votre rendez-vous est aujourd'hui. Enregistrez-vous à votre arrivée ou peu avant votre créneau.";
    }
  } else {
    if (isPastDay) {
      reasonText = `This appointment date (${dateStr}) has already passed.`;
    } else if (isFutureDay) {
      reasonText =
        daysUntil === 1
          ? `Your visit is tomorrow (${dateStr}). Live queue and check-in open on the day of your visit.`
          : `Your visit is ${daysUntil} days away (${dateStr}). Live queue and check-in open on the day of your visit.`;
    } else if (!notLongPast) {
      reasonText = 'This time slot has already passed today. Please contact reception or reschedule.';
    } else if (isSoonToBeCalled) {
      reasonText = 'Your appointment is coming up soon — live queue is active.';
    } else {
      reasonText = 'Your appointment is today. Check in when you arrive or shortly before your time slot.';
    }
  }

  return {
    todayStr,
    daysUntil,
    isToday,
    isPastDay,
    isFutureDay,
    minutesUntilStart,
    isSoonToBeCalled,
    canCheckIn,
    reasonText,
  };
};
