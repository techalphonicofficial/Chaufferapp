export type LocalTime = {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
};

export const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(
  ' ',
);
const WEEKDAYS = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ');

/** The API sends money as integer cents. */
export const formatMoney = (cents: number): string => {
  const [whole, fraction] = (Math.abs(cents) / 100).toFixed(2).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return `${cents < 0 ? '-' : ''}$${grouped}.${fraction}`;
};

const formatters: Record<string, Intl.DateTimeFormat> = {};

/** Wall-clock time of an instant in the business timezone (not the phone's). */
export const toLocalTime = (date: Date, timeZone: string): LocalTime => {
  formatters[timeZone] ??= new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  });
  const parts: Record<string, number> = {};
  formatters[timeZone].formatToParts(date).forEach(part => {
    parts[part.type] = Number(part.value);
  });
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour % 24,
    minute: parts.minute,
  };
};

const asUtcMs = (t: LocalTime) =>
  Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute);

/** Wall-clock time in the business timezone -> instant (handles DST). */
export const fromLocalTime = (local: LocalTime, timeZone: string): Date => {
  const wanted = asUtcMs(local);
  const offsetAt = (ms: number) =>
    asUtcMs(toLocalTime(new Date(ms), timeZone)) - ms;
  const firstGuess = wanted - offsetAt(wanted);
  return new Date(wanted - offsetAt(firstGuess));
};

export const formatTime = (hour: number, minute: number): string =>
  `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${
    hour < 12 ? 'AM' : 'PM'
  }`;

export const formatDateTime = (iso: string, timeZone: string): string => {
  const t = toLocalTime(new Date(iso), timeZone);
  const weekday =
    WEEKDAYS[new Date(Date.UTC(t.year, t.month - 1, t.day)).getUTCDay()];
  return `${weekday}, ${MONTHS[t.month - 1]} ${t.day} • ${formatTime(
    t.hour,
    t.minute,
  )}`;
};

/** "2027-05-31" (a calendar date, no time zone) -> "May 31, 2027". */
export const formatDay = (ymd: string): string => {
  const [year, month, day] = ymd.split('-').map(Number);
  if (!year || !month || !day) {
    return ymd;
  }
  return `${MONTHS[month - 1]} ${day}, ${year}`;
};

/** Only the clock time of an instant, in the business timezone. */
export const formatClock = (iso: string, timeZone: string): string => {
  const t = toLocalTime(new Date(iso), timeZone);
  return formatTime(t.hour, t.minute);
};

/** "Today", "Tomorrow" or "Mon, Dec 14" in the business timezone. */
export const formatDayLabel = (iso: string, timeZone: string): string => {
  const t = toLocalTime(new Date(iso), timeZone);
  const now = toLocalTime(new Date(), timeZone);
  const days = Math.round(
    (Date.UTC(t.year, t.month - 1, t.day) -
      Date.UTC(now.year, now.month - 1, now.day)) /
      86400000,
  );
  if (days === 0) {
    return 'Today';
  }
  if (days === 1) {
    return 'Tomorrow';
  }
  if (days === -1) {
    return 'Yesterday';
  }
  const weekday =
    WEEKDAYS[new Date(Date.UTC(t.year, t.month - 1, t.day)).getUTCDay()];
  return `${weekday}, ${MONTHS[t.month - 1]} ${t.day}`;
};

/** "12.50" or "12" (dollars typed by the user) -> 1250 cents; null if not a number. */
export const dollarsToCents = (text: string): number | null => {
  const clean = text.replace(/[^\d.]/g, '');
  if (!clean) {
    return 0;
  }
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) {
    return null;
  }
  return Math.round(Number(clean) * 100);
};

/** "in 2 h 5 min" / "5 min ago" from now. */
export const formatFromNow = (iso: string): string => {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  const size = Math.abs(minutes);
  const text =
    size >= 60
      ? `${Math.floor(size / 60)} h${size % 60 ? ` ${size % 60} min` : ''}`
      : `${size} min`;
  return minutes >= 0 ? `in ${text}` : `${text} ago`;
};

/** Today's date in the business timezone as YYYY-MM-DD. */
export const todayYmd = (timeZone: string): string => {
  const t = toLocalTime(new Date(), timeZone);
  return `${t.year}-${String(t.month).padStart(2, '0')}-${String(
    t.day,
  ).padStart(2, '0')}`;
};
