import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, weekStart } from '../js/dates.js';
import { dailyStreaks, weeklyStreaks, summarize, versionAt, doneSet, yearStats } from '../js/stats.js';

const days = (from, n) => Array.from({ length: n }, (_, i) => addDays(from, i));
const entries = (habitId, keys) => keys.map((date) => ({ id: `${habitId}|${date}`, habitId, date, done: true }));
const v = (name, targetPerWeek, effectiveFrom, createdAt = 0) => ({ id: name, habitId: 'h', name, targetPerWeek, effectiveFrom, createdAt });

test('daily streak counts consecutive days and tolerates today not done yet', () => {
  const done = new Set(days('2026-12-10', 5)); // Dec 10–14
  assert.deepEqual(dailyStreaks(done, '2026-12-15'), { current: 5, longest: 5, unit: 'days' });
  assert.equal(dailyStreaks(done, '2026-12-16').current, 0); // missed the 15th
});

test('longest daily streak survives a later break', () => {
  const done = new Set([...days('2026-01-01', 10), ...days('2026-02-01', 3)]);
  const s = dailyStreaks(done, '2026-02-03');
  assert.equal(s.current, 3);
  assert.equal(s.longest, 10);
});

test('3x/week streak counts consecutive weeks across week boundaries', () => {
  // Weeks starting Mon Nov 30, Dec 7: Mon/Wed/Fri each. Today = Tue Dec 15 with nothing yet.
  const done = new Set(['2026-11-30', '2026-12-02', '2026-12-04', '2026-12-07', '2026-12-09', '2026-12-11']);
  const vs = [v('Run', 3, '2026-11-30')];
  const s = weeklyStreaks(done, vs, '2026-11-30', '2026-12-15', 1);
  assert.equal(s.current, 2); // current week still achievable, so not broken
  assert.equal(s.longest, 2);
});

test('weekly streak breaks once the current week target is unreachable', () => {
  const done = new Set(['2026-12-07', '2026-12-09', '2026-12-11']);
  const vs = [v('Run', 7, '2026-12-07')]; // 7x/week but already missed Mon Dec 14
  const s = weeklyStreaks(done, vs, '2026-12-07', '2026-12-15', 1);
  assert.equal(s.current, 0);
});

test('renaming a habit keeps its streak and history', () => {
  const habit = { id: 'h', startDate: '2026-12-01' };
  const vs = [v('No Reddit', 7, '2026-12-01', 1), v('Reddit ≤ 1 hr/day', 7, '2026-12-08', 2)];
  const es = entries('h', days('2026-12-01', 15));
  const s = summarize({ habit, versions: vs, entries: es, today: '2026-12-15' });
  assert.equal(s.streak.current, 15);
  assert.equal(s.total, 15);
  assert.equal(s.version.name, 'Reddit ≤ 1 hr/day');
  assert.equal(versionAt(vs, '2026-12-03').name, 'No Reddit');
});

test('changing the weekly target is not retroactive', () => {
  // Week 1 (Nov 30): daily rule, only 3 done → missed. Week 2 (Dec 7): rule now 3x → met.
  const vs = [v('Gym', 7, '2026-11-30', 1), v('Gym', 3, '2026-12-07', 2)];
  const done = new Set(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-07', '2026-12-08', '2026-12-09']);
  const s = weeklyStreaks(done, vs, '2026-11-30', '2026-12-13', 1);
  assert.equal(s.weeks[0].met, false);
  assert.equal(s.weeks[1].met, true);
  assert.equal(s.current, 1);
});

test('partial first week only needs the days available', () => {
  // Starts Sat Dec 12 with a 3x/week rule; Sat + Sun done = met.
  const vs = [v('Read', 3, '2026-12-12')];
  const done = new Set(['2026-12-12', '2026-12-13']);
  const s = weeklyStreaks(done, vs, '2026-12-12', '2026-12-14', 1);
  assert.equal(s.weeks[0].met, true);
});

test('year stats count days done out of days elapsed', () => {
  const habit = { id: 'h', startDate: '2026-01-01' };
  const vs = [v('Meditate', 7, '2026-01-01')];
  const es = [...entries('h', days('2025-12-25', 7)), ...entries('h', days('2026-03-01', 20))];
  const s = summarize({ habit, versions: vs, entries: es, today: '2026-12-31' });
  assert.equal(s.yearDone, 20);
  assert.equal(s.yearElapsed, 365);
  assert.equal(s.daysInYear, 365);
  assert.equal(s.total, 27);
});

test('week start respects Sunday vs Monday', () => {
  assert.equal(weekStart('2026-12-16', 1), '2026-12-14'); // Wed → Mon
  assert.equal(weekStart('2026-12-16', 0), '2026-12-13'); // Wed → Sun
});

test('doneSet ignores not-done entries that only carry a note', () => {
  const s = doneSet([{ date: '2026-12-01', done: false, note: 'sick' }, { date: '2026-12-02', done: true }]);
  assert.deepEqual([...s], ['2026-12-02']);
});

test('yearStats counts only that year, from the habit start, with the longest streak inside the year', () => {
  const habit = { id: 'h', startDate: '2025-12-20' };
  // Dec 20 2025 – Jan 10 2026 straight (22 days), then Mar 1–5 2026
  const es = entries('h', [...days('2025-12-20', 22), ...days('2026-03-01', 5)]);
  const versions = [v('Daily', 7, '2025-12-20')];
  const y26 = yearStats({ habit, versions, entries: es, year: 2026, today: '2026-03-31' });
  assert.deepEqual(y26, { done: 15, elapsed: 90, longest: 10, unit: 'days' }); // Jan 1–10 is the longest run inside 2026
  const y25 = yearStats({ habit, versions, entries: es, year: 2025, today: '2026-03-31' });
  assert.deepEqual(y25, { done: 12, elapsed: 12, longest: 12, unit: 'days' }); // started Dec 20
});

test('yearStats uses weeks for X-per-week habits', () => {
  const habit = { id: 'h', startDate: '2026-01-05' }; // a Monday
  const es = entries('h', ['2026-01-05', '2026-01-06', '2026-01-12', '2026-01-13', '2026-01-19']);
  const st = yearStats({ habit, versions: [v('Gym', 2, '2026-01-05')], entries: es, year: 2026, today: '2026-02-01' });
  assert.equal(st.unit, 'weeks');
  assert.equal(st.longest, 2);
});
