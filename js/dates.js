// Date helpers. All dates are local-time keys in 'YYYY-MM-DD' form,
// which also sort correctly as strings.

export const pad = (n) => String(n).padStart(2, '0');

export function toKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const todayKey = () => toKey(new Date());

export function addDays(k, n) {
  const d = fromKey(k);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export function addMonths(k, n) {
  const d = fromKey(k);
  return toKey(new Date(d.getFullYear(), d.getMonth() + n, 1));
}

/** Days from a to b (b - a). Rounded to absorb DST shifts. */
export function diffDays(a, b) {
  return Math.round((fromKey(b) - fromKey(a)) / 86400000);
}

/** First day of the week containing k. ws: 0 = Sunday, 1 = Monday. */
export function weekStart(k, ws = 1) {
  const d = fromKey(k);
  d.setDate(d.getDate() - ((d.getDay() - ws + 7) % 7));
  return toKey(d);
}

export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate(); // m is 0-based
export const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysInYear = (y) => (isLeap(y) ? 366 : 365);

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

export function weekdayLetters(ws = 1) {
  const l = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  return [...l.slice(ws), ...l.slice(0, ws)];
}

const fmt = (k, opts) => fromKey(k).toLocaleDateString(undefined, opts);
export const fmtDay = (k) => fmt(k, { weekday: 'short', month: 'short', day: 'numeric' });
export const fmtLong = (k) => fmt(k, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
export const fmtShort = (k) => fmt(k, { month: 'short', day: 'numeric', year: 'numeric' });
