// Pure stats functions (no DOM, no storage) so they can be unit-tested in Node.
//
// A habit's identity is its id. Its name / rule (targetPerWeek) live in
// "versions" with an effectiveFrom date. Renaming adds a version; entries are
// keyed by habit id, so history and streaks carry across renames.

import { addDays, weekStart, diffDays, daysInYear } from './dates.js';

export function sortVersions(vs) {
  return [...vs].sort((a, b) =>
    a.effectiveFrom < b.effectiveFrom ? -1
      : a.effectiveFrom > b.effectiveFrom ? 1
        : (a.createdAt || 0) - (b.createdAt || 0));
}

/** The version in effect on a date (falls back to the earliest one). */
export function versionAt(vs, date) {
  const sorted = sortVersions(vs);
  let cur = sorted[0];
  for (const v of sorted) {
    if (v.effectiveFrom <= date) cur = v;
    else break;
  }
  return cur;
}

export const doneSet = (entries) => new Set(entries.filter((e) => e.done).map((e) => e.date));

/** Earliest of the first version date and any backfilled completion. */
export function habitStart(habit, versions, entries) {
  let s = versions.length ? sortVersions(versions)[0].effectiveFrom : habit.startDate;
  for (const e of entries) if (e.done && e.date < s) s = e.date;
  return s;
}

/** Consecutive-day streaks. Today not being done yet doesn't break the streak. */
export function dailyStreaks(done, today) {
  let current = 0;
  let d = done.has(today) ? today : addDays(today, -1);
  while (done.has(d)) { current++; d = addDays(d, -1); }

  let longest = 0, run = 0, prev = null;
  for (const k of [...done].sort()) {
    if (k > today) continue;
    run = prev && diffDays(prev, k) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = k;
  }
  return { current, longest: Math.max(longest, current), unit: 'days' };
}

/**
 * One row per week from the habit's start through the current week.
 * The weekly target comes from the version in effect at the end of that week
 * (or today, for the current week), so changing the rule isn't retroactive.
 * A partial first week only needs as many days as it had.
 */
export function weeklyHistory(done, versions, start, today, ws = 1) {
  const weeks = [];
  const thisWeek = weekStart(today, ws);
  for (let w = weekStart(start, ws); w <= thisWeek; w = addDays(w, 7)) {
    let count = 0, inRange = 0;
    for (let i = 0; i < 7; i++) {
      const k = addDays(w, i);
      if (k >= start) inRange++;
      if (k >= start && k <= today && done.has(k)) count++;
    }
    const end = addDays(w, 6);
    const v = versionAt(versions, end < today ? end : today);
    const fullTarget = v ? v.targetPerWeek : 7;
    const target = Math.min(fullTarget, inRange);
    weeks.push({ week: w, count, target, fullTarget, met: count >= target, isCurrent: w === thisWeek });
  }
  return weeks;
}

/** Consecutive weeks meeting the target. The current week only counts once met,
 *  and only breaks the streak once the target can no longer be reached. */
export function weeklyStreaks(done, versions, start, today, ws = 1) {
  const weeks = weeklyHistory(done, versions, start, today, ws);
  let longest = 0, run = 0;
  for (const w of weeks) { run = w.met ? run + 1 : 0; longest = Math.max(longest, run); }

  let i = weeks.length - 1, current = 0;
  if (i >= 0 && !weeks[i].met) {
    const daysLeft = diffDays(today, addDays(weeks[i].week, 6)) + (done.has(today) ? 0 : 1);
    if (weeks[i].count + daysLeft >= weeks[i].target) i--;
    else i = -1;
  }
  while (i >= 0 && weeks[i].met) { current++; i--; }
  return { current, longest, unit: 'weeks', weeks };
}

export function countInYear(done, year) {
  const y = String(year);
  let n = 0;
  for (const k of done) if (k.startsWith(y)) n++;
  return n;
}

/** Stats for one calendar year: days done, days elapsed (from habit start, up to today), longest streak inside the year. */
export function yearStats({ habit, versions, entries, year, today, weekStart: ws = 1 }) {
  const jan1 = `${year}-01-01`, dec31 = `${year}-12-31`;
  const end = today < dec31 ? today : dec31;
  const start = habitStart(habit, versions, entries);
  const from = start > jan1 ? start : jan1;
  const done = doneSet(entries.filter((e) => e.date >= jan1 && e.date <= end));
  const elapsed = end < from ? 0 : diffDays(from, end) + 1;
  const target = versionAt(versions, end)?.targetPerWeek ?? 7;
  let longest, unit;
  if (target === 7) ({ longest, unit } = dailyStreaks(done, end));
  else {
    unit = 'weeks'; longest = 0; let run = 0;
    if (end >= from) {
      for (const w of weeklyHistory(done, versions, from, end, ws)) { run = w.met ? run + 1 : 0; longest = Math.max(longest, run); }
    }
  }
  return { done: done.size, elapsed, longest, unit };
}

export function summarize({ habit, versions, entries, today, weekStart: ws = 1 }) {
  const done = doneSet(entries.filter((e) => e.date <= today));
  const version = versionAt(versions, today);
  const target = version?.targetPerWeek ?? 7;
  const start = habitStart(habit, versions, entries);

  const weekly = weeklyStreaks(done, versions, start, today, ws);
  const daily = dailyStreaks(done, today);
  const streak = target === 7 ? daily : weekly;

  const year = Number(today.slice(0, 4));
  const jan1 = `${year}-01-01`;
  const yearFrom = start > jan1 ? start : jan1;
  const month = today.slice(0, 7);

  const pastWeeks = weekly.weeks.filter((w) => !w.isCurrent);
  const metWeeks = pastWeeks.filter((w) => w.met).length;

  return {
    version,
    target,
    start,
    streak,
    total: done.size,
    year,
    yearDone: countInYear(done, year),
    yearElapsed: Math.max(0, diffDays(yearFrom, today) + 1),
    daysInYear: daysInYear(year),
    monthDone: [...done].filter((k) => k.startsWith(month)).length,
    thisWeekCount: weekly.weeks.at(-1)?.count ?? 0,
    weekRate: pastWeeks.length ? metWeeks / pastWeeks.length : null,
    metWeeks,
    pastWeeks: pastWeeks.length,
  };
}
