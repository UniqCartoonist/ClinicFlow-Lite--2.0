import type { DayAvailability } from '../types/clinic';

const DAY_TOKEN_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  dim: 0,
  dimanche: 0,
  mon: 1,
  monday: 1,
  lun: 1,
  lundi: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  mar: 2,
  mardi: 2,
  wed: 3,
  wednesday: 3,
  mer: 3,
  mercredi: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  jeu: 4,
  jeudi: 4,
  fri: 5,
  friday: 5,
  ven: 5,
  vendredi: 5,
  sat: 6,
  saturday: 6,
  sam: 6,
  samedi: 6,
};

const DAY_PATTERN =
  '(sun(?:day)?|dim(?:anche)?|mon(?:day)?|lun(?:di)?|tue(?:s(?:day)?)?|mar(?:di)?|wed(?:nesday)?|mer(?:credi)?|thu(?:r(?:s(?:day)?)?)?|jeu(?:di)?|fri(?:day)?|ven(?:dredi)?|sat(?:urday)?|sam(?:edi)?)';

const RANGE_REGEX = new RegExp(
  `\\b${DAY_PATTERN}\\s*(?:-|–|—|\\bto\\b|\\bthrough\\b|\\bthru\\b|\\bau\\b|\\ba\\b)\\s*${DAY_PATTERN}\\b`,
  'gi'
);

const SINGLE_DAY_REGEX = new RegExp(`\\b${DAY_PATTERN}\\b`, 'gi');

const normalizeScheduleText = (input: string): string =>
  input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const expandDayRange = (startDay: number, endDay: number): number[] => {
  const days: number[] = [];
  let current = startDay;
  for (let i = 0; i < 7; i++) {
    days.push(current);
    if (current === endDay) break;
    current = (current + 1) % 7;
  }
  return days;
};

/**
 * Parses clinic operating hours strings (e.g. "Mon to Fri • 8:00 AM – 6:00 PM",
 * "8:00 AM – 6:00 PM Mon-Fri", "Mon to Sat • 9:00 AM – 5:00 PM",
 * "Monday: 9 AM – 5 PM | Saturday: Closed | Sunday: Closed")
 * into a Set of JS day-of-week numbers (0 = Sun ... 6 = Sat).
 * Defaults to Mon-Fri ([1, 2, 3, 4, 5]) when no day specification is present.
 */
export const parseOpenWeekdaysFromHours = (hours?: string): Set<number> => {
  const defaultWeekdays = new Set<number>([1, 2, 3, 4, 5]);
  if (!hours || !hours.trim()) return defaultWeekdays;

  const text = normalizeScheduleText(hours);

  if (/\b(24\/7|7\s*days|7\s*jours|every\s*day|daily|tous\s*les\s*jours)\b/i.test(text)) {
    return new Set<number>([0, 1, 2, 3, 4, 5, 6]);
  }

  const openDays = new Set<number>();
  const closedDays = new Set<number>();

  // Split into segments so "Saturday: Closed | Sunday: Closed" doesn't taint open days
  const segments = text.split(/[|;\n•,]+/).map((s) => s.trim()).filter(Boolean);

  for (const seg of segments) {
    const isClosedSeg = /\b(closed|ferme|fermee)\b/i.test(seg);
    if (isClosedSeg) {
      if (/\bweekends?\b/i.test(seg)) {
        closedDays.add(0);
        closedDays.add(6);
      }
      RANGE_REGEX.lastIndex = 0;
      let rm: RegExpExecArray | null;
      while ((rm = RANGE_REGEX.exec(seg)) !== null) {
        const s = DAY_TOKEN_MAP[rm[1]];
        const e = DAY_TOKEN_MAP[rm[2]];
        if (s !== undefined && e !== undefined) {
          expandDayRange(s, e).forEach((d) => closedDays.add(d));
        }
      }
      SINGLE_DAY_REGEX.lastIndex = 0;
      let dm: RegExpExecArray | null;
      while ((dm = SINGLE_DAY_REGEX.exec(seg)) !== null) {
        const idx = DAY_TOKEN_MAP[dm[1]];
        if (idx !== undefined) closedDays.add(idx);
      }
      continue;
    }

    if (/\b(weekdays?|jours\s+de\s+semaine)\b/i.test(seg)) {
      [1, 2, 3, 4, 5].forEach((d) => openDays.add(d));
    }

    let segMatchedRange = false;
    RANGE_REGEX.lastIndex = 0;
    let rm: RegExpExecArray | null;
    while ((rm = RANGE_REGEX.exec(seg)) !== null) {
      const s = DAY_TOKEN_MAP[rm[1]];
      const e = DAY_TOKEN_MAP[rm[2]];
      if (s !== undefined && e !== undefined) {
        expandDayRange(s, e).forEach((d) => openDays.add(d));
        segMatchedRange = true;
      }
    }

    if (!segMatchedRange) {
      SINGLE_DAY_REGEX.lastIndex = 0;
      let dm: RegExpExecArray | null;
      while ((dm = SINGLE_DAY_REGEX.exec(seg)) !== null) {
        const idx = DAY_TOKEN_MAP[dm[1]];
        if (idx !== undefined) openDays.add(idx);
      }
    }
  }

  if (openDays.size === 0 && closedDays.size > 0) {
    [0, 1, 2, 3, 4, 5, 6].forEach((d) => {
      if (!closedDays.has(d)) openDays.add(d);
    });
  } else {
    closedDays.forEach((d) => openDays.delete(d));
  }

  return openDays.size > 0 ? openDays : defaultWeekdays;
};

/**
 * Returns the UTC/calendar day of week (0 = Sun ... 6 = Sat) for a YYYY-MM-DD date string,
 * or null if invalid.
 */
export const getDayOfWeekFromDateString = (dateStr: string): number | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt.getUTCDay();
};

export const isDateOpenByClinicHours = (dateStr: string, hours?: string): boolean => {
  const dow = getDayOfWeekFromDateString(dateStr);
  if (dow === null) return true;
  return parseOpenWeekdaysFromHours(hours).has(dow);
};

export const findNextOpenDateString = (
  startDateStr: string,
  hours?: string,
  maxLookaheadDays = 14
): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startDateStr || '').trim());
  if (!match) return startDateStr;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const openDays = parseOpenWeekdaysFromHours(hours);
  for (let offset = 0; offset <= maxLookaheadDays; offset++) {
    const dt = new Date(Date.UTC(year, month - 1, day + offset));
    if (openDays.has(dt.getUTCDay())) {
      const yy = dt.getUTCFullYear();
      const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(dt.getUTCDate()).padStart(2, '0');
      return `${yy}-${mm}-${dd}`;
    }
  }
  return startDateStr;
};

export const buildMonthAvailabilityForSchedule = (
  year: number,
  monthIndexZeroBased: number,
  slots: string[],
  hours?: string
): DayAvailability[] => {
  const daysInMonth = new Date(year, monthIndexZeroBased + 1, 0).getDate();
  const mm = String(monthIndexZeroBased + 1).padStart(2, '0');
  const openWeekdays = parseOpenWeekdaysFromHours(hours);

  return Array.from({ length: daysInMonth }, (_, idx) => {
    const dayNumber = idx + 1;
    const dd = String(dayNumber).padStart(2, '0');
    const date = `${year}-${mm}-${dd}`;
    const dow = new Date(Date.UTC(year, monthIndexZeroBased, dayNumber)).getUTCDay();
    if (!openWeekdays.has(dow)) {
      return {
        date,
        dayNumber,
        status: 'closed' as const,
        slotsRemaining: 0,
        slots: [],
      };
    }
    return {
      date,
      dayNumber,
      status: 'available' as const,
      slotsRemaining: slots.length,
      slots: [...slots],
    };
  });
};
