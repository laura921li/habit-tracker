// In-memory app state mirrored to IndexedDB. The data set is small (even years
// of daily entries are only tens of thousands of rows), so we load it all once.

import * as db from './db.js';
import { todayKey } from './dates.js';
import { sortVersions, versionAt } from './stats.js';
import { COLORS, OLD_COLORS } from './ui.js';

export const state = {
  sections: [],
  habits: [],
  versions: [],
  byHabit: new Map(), // habitId -> Map(date -> entry)
  settings: { weekStart: 1, lastBackup: null, seeded: false },
};

export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);

function indexEntry(e) {
  let m = state.byHabit.get(e.habitId);
  if (!m) state.byHabit.set(e.habitId, (m = new Map()));
  m.set(e.date, e);
}

export async function load() {
  const [sections, habits, versions, entries, meta] = await Promise.all(
    ['sections', 'habits', 'versions', 'entries', 'meta'].map(db.getAll));
  Object.assign(state, { sections, habits, versions, byHabit: new Map() });
  entries.forEach(indexEntry);
  const settings = meta.find((m) => m.key === 'settings');
  if (settings) Object.assign(state.settings, settings.value);

  if (!state.settings.seeded && !sections.length && !habits.length) {
    await saveSection({ name: 'Sickness Prevention', color: '#7fa58a' });
    await saveSection({ name: 'Stress Management', color: '#a08cc4' });
    await saveSettings({ seeded: true });
  }
  await migrateColors();
  navigator.storage?.persist?.();
}

/** Map colors from the old bright palette onto the soft one (runs once per item, idempotent). */
async function migrateColors() {
  for (const [store, list] of [['sections', state.sections], ['habits', state.habits]]) {
    const changed = list.filter((x) => OLD_COLORS.includes(x.color));
    changed.forEach((x) => { x.color = COLORS[OLD_COLORS.indexOf(x.color)]; });
    if (changed.length) await db.putMany(store, changed);
  }
}

export async function saveSettings(patch) {
  Object.assign(state.settings, patch);
  await db.put('meta', { key: 'settings', value: state.settings });
}

// ---------- getters

const byOrder = (a, b) => a.order - b.order;
export const sectionsSorted = () => [...state.sections].sort(byOrder);
export const sectionById = (id) => state.sections.find((s) => s.id === id);
export const habitById = (id) => state.habits.find((h) => h.id === id);

/** Habits in a section; pass null for habits whose section no longer exists. */
export function habitsIn(sectionId, archived = false) {
  return state.habits
    .filter((h) => !!h.archivedAt === archived)
    .filter((h) => (sectionId === null ? !sectionById(h.sectionId) : h.sectionId === sectionId))
    .sort(byOrder);
}

export const versionsOf = (habitId) => sortVersions(state.versions.filter((v) => v.habitId === habitId));
export const versionOn = (habitId, date = todayKey()) => versionAt(versionsOf(habitId), date);
export const entryMap = (habitId) => state.byHabit.get(habitId) ?? new Map();
export const entriesOf = (habitId) => [...entryMap(habitId).values()];
export const getEntry = (habitId, date) => entryMap(habitId).get(date);

// ---------- entries

export async function setEntry(habitId, date, { done, note = '' }) {
  const id = `${habitId}|${date}`;
  note = note.trim();
  if (!done && !note) {
    await db.del('entries', id);
    entryMap(habitId).delete(date);
    return;
  }
  const e = { id, habitId, date, done: !!done, note, updatedAt: Date.now() };
  await db.put('entries', e);
  indexEntry(e);
}

// ---------- sections

export async function saveSection({ id, name, color }) {
  let s = id && sectionById(id);
  if (s) Object.assign(s, { name, color });
  else {
    s = { id: uid(), name, color, order: Math.max(0, ...state.sections.map((x) => x.order + 1)) };
    state.sections.push(s);
  }
  await db.put('sections', s);
  return s;
}

/** Habits in a deleted section fall into "Other" rather than being lost. */
export async function deleteSection(id) {
  const moved = state.habits.filter((h) => h.sectionId === id);
  moved.forEach((h) => (h.sectionId = null));
  await db.putMany('habits', moved);
  await db.del('sections', id);
  state.sections = state.sections.filter((s) => s.id !== id);
}

/** Swap an item's order with its neighbour in `list` (dir = -1 up, +1 down). */
export async function move(store, list, id, dir) {
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  list.forEach((x, k) => (x.order = k)); // normalise first
  [list[i].order, list[j].order] = [list[j].order, list[i].order];
  await db.putMany(store, list);
}

// ---------- habits & versions

export async function createHabit(f) {
  const now = Date.now();
  const h = {
    id: uid(), sectionId: f.sectionId || null, emoji: f.emoji, color: f.color,
    order: Math.max(0, ...state.habits.map((x) => x.order + 1)),
    noteEnabled: f.noteEnabled, notePrompt: f.notePrompt,
    startDate: f.startDate, createdAt: now, archivedAt: null,
  };
  const v = {
    id: uid(), habitId: h.id, name: f.name, description: f.description,
    targetPerWeek: f.targetPerWeek, effectiveFrom: f.startDate, changeNote: '', createdAt: now,
  };
  state.habits.push(h);
  state.versions.push(v);
  await db.put('habits', h);
  await db.put('versions', v);
  return h;
}

export async function updateHabit(h, patch) {
  Object.assign(h, patch);
  await db.put('habits', h);
}

/** Record a rename / rule change. History and streaks stay with the habit id. */
export async function addVersion(habitId, f) {
  const v = { id: uid(), habitId, createdAt: Date.now(), ...f };
  state.versions.push(v);
  await db.put('versions', v);
}

export async function updateVersion(v, patch) {
  Object.assign(v, patch);
  await db.put('versions', v);
}

export async function deleteVersion(id) {
  const v = state.versions.find((x) => x.id === id);
  if (!v || versionsOf(v.habitId).length < 2) return;
  state.versions = state.versions.filter((x) => x.id !== id);
  await db.del('versions', id);
}

export async function deleteHabit(id) {
  const vIds = state.versions.filter((v) => v.habitId === id).map((v) => v.id);
  const eIds = entriesOf(id).map((e) => e.id);
  await db.delMany('versions', vIds);
  await db.delMany('entries', eIds);
  await db.del('habits', id);
  state.versions = state.versions.filter((v) => v.habitId !== id);
  state.habits = state.habits.filter((h) => h.id !== id);
  state.byHabit.delete(id);
}

// ---------- backup

export function exportData() {
  return {
    app: 'habit-tracker',
    format: 1,
    exportedAt: new Date().toISOString(),
    sections: state.sections,
    habits: state.habits,
    versions: state.versions,
    entries: [...state.byHabit.values()].flatMap((m) => [...m.values()]),
    meta: [{ key: 'settings', value: state.settings }],
  };
}

export async function importData(data) {
  if (data?.app !== 'habit-tracker' || !Array.isArray(data.habits) || !Array.isArray(data.entries)) {
    throw new Error("That file isn't a habit tracker backup.");
  }
  await db.replaceAll(data);
  await load();
}

/**
 * Add habits from a file marked { merge: true } without touching existing data.
 * Sections are matched by name (case-insensitive); habits whose id already exists are skipped,
 * so importing the same file twice is harmless. Returns the names of habits added.
 */
export async function mergeData(data) {
  if (data?.app !== 'habit-tracker' || !data.merge || !Array.isArray(data.habits)) {
    throw new Error("That file isn't a habit import file.");
  }
  const sectionIds = new Map();
  for (const s of data.sections || []) {
    const existing = state.sections.find((x) => x.name.toLowerCase() === s.name.toLowerCase());
    sectionIds.set(s.id, (existing || (await saveSection({ name: s.name, color: s.color }))).id);
  }
  const known = new Set(state.habits.map((h) => h.id));
  const habits = data.habits.filter((h) => !known.has(h.id));
  const ids = new Set(habits.map((h) => h.id));
  let order = Math.max(0, ...state.habits.map((x) => x.order + 1));
  habits.forEach((h) => Object.assign(h, { sectionId: sectionIds.get(h.sectionId) ?? null, order: order++ }));
  const versions = (data.versions || []).filter((v) => ids.has(v.habitId));
  const entries = (data.entries || []).filter((e) => ids.has(e.habitId));
  await db.putMany('habits', habits);
  await db.putMany('versions', versions);
  await db.putMany('entries', entries);
  await load();
  return habits.map((h) => versions.find((v) => v.habitId === h.id)?.name);
}
