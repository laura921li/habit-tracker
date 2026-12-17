import * as S from './store.js';
import { state } from './store.js';
import { todayKey, addDays, addMonths, fromKey, fmtDay, fmtLong, fmtShort, MONTHS, weekStart, weekdayLetters } from './dates.js';
import { summarize, yearStats } from './stats.js';
import { monthGrid, yearGrid, pixelYear, weekStrip } from './components.js';
import { esc, targetLabel, frequencyOptions, colorPicker, pct, plural, COLORS } from './ui.js';

const app = document.getElementById('app');
const modal = document.getElementById('modal');

const ui = {
  date: todayKey(),          // day shown on Today
  tab: 'month',              // habit detail tab
  cursor: todayKey(),        // month/year/week being viewed in detail
  habitId: null,
  ovYear: new Date().getFullYear(),
  ovMonth: todayKey().slice(0, 8) + '01',  // month shown on the Month tab
  notesQuery: '',
  collapsed: JSON.parse(localStorage.getItem('collapsed') || '{}'),
};

const route = () => (location.hash.slice(2) || 'today').split('/');
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
const ws = () => state.settings.weekStart;

function ctxFor(h) {
  const changes = new Set(S.versionsOf(h.id).slice(1).map((v) => v.effectiveFrom));
  return { habitId: h.id, em: S.entryMap(h.id), changes, today: todayKey(), ws: ws() };
}

const summaryFor = (h) => summarize({
  habit: h, versions: S.versionsOf(h.id), entries: S.entriesOf(h.id), today: todayKey(), weekStart: ws(),
});

/** Sections to display, plus a synthetic "Other" bucket for orphaned habits. */
function groups(archived = false) {
  const out = S.sectionsSorted().map((s) => ({ s, habits: S.habitsIn(s.id, archived) }));
  const orphans = S.habitsIn(null, archived);
  if (orphans.length) out.push({ s: { id: '_other', name: 'Other', color: '#9b9a97' }, habits: orphans });
  return out;
}

// ======================================================================= Today

function viewToday() {
  const today = todayKey(), d = ui.date;
  const body = groups().filter((g) => g.habits.length).map(({ s, habits }) => {
    const done = habits.filter((h) => S.getEntry(h.id, d)?.done).length;
    return `<section class="sec ${ui.collapsed[s.id] ? 'collapsed' : ''}" style="--c:${s.color}">
      <button class="sec-head" data-action="toggle-section" data-id="${s.id}">
        <span class="chev">▾</span><span class="sec-name">${esc(s.name)}</span>
        <span class="sec-count">${done}/${habits.length}</span>
      </button>
      <div class="sec-body grid">${habits.map((h) => habitRow(h, d)).join('')}</div>
    </section>`;
  }).join('');

  const since = state.settings.lastBackup || Math.min(...state.habits.map((h) => h.createdAt));
  const stale = Date.now() - since > 14 * 864e5;
  const hasData = [...state.byHabit.values()].some((m) => m.size);

  return `
    <header class="top">
      <button class="icon" data-action="day" data-n="-1" aria-label="Previous day">‹</button>
      <div class="title">
        <h1>${d === today ? 'Today' : esc(fmtDay(d))}</h1>
        ${d === today ? `<span class="sub">${esc(fmtLong(d))}</span>`
          : '<button class="link" data-action="go-today">Back to today</button>'}
      </div>
      <button class="icon" data-action="day" data-n="1" ${d >= today ? 'disabled' : ''} aria-label="Next day">›</button>
    </header>
    ${stale && hasData ? '<a class="banner" href="#/settings">💾 Back up your habits — it’s been a while</a>' : ''}
    ${body || `<div class="empty"><p>No habits yet.</p><a class="btn primary" href="#/manage/habit/new">Add your first habit</a></div>`}`;
}

const FLAME = '<svg class="flame" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.6 3.2-1.2 4.9-2.8 6.6C7.6 10.8 6 12.6 6 15.3 6 18.7 8.7 21.5 12 21.5s6-2.8 6-6.2c0-2.3-1-4-2.2-5.3-.2 1.6-.9 2.7-2 3.3.4-3.6-.6-7-1.8-10.8Z"/></svg>';

/** Evoday-style card: streak, check button, name, this week's strip. */
function habitRow(h, d) {
  const v = S.versionOn(h.id, d);
  const e = S.getEntry(h.id, d);
  const { streak } = summaryFor(h);
  const ws0 = weekStart(d, ws()), today = todayKey();
  const days = weekdayLetters(ws()).map((letter, i) => {
    const k = addDays(ws0, i);
    const done = S.getEntry(h.id, k)?.done;
    return `<i class="${done ? 'on' : ''} ${k === d ? 'sel' : ''} ${k > today ? 'later' : ''}">${letter}</i>`;
  });
  const count = days.filter((x) => x.includes('"on')).length;
  const unit = plural(streak.current, streak.unit).split(' ')[1];
  return `<div class="hcard ${e?.done ? 'is-done' : ''}" style="--c:${h.color}">
    <a class="hcard-link" href="#/habit/${h.id}" aria-label="${esc(v.name)} details"></a>
    <div class="hcard-top">
      <div class="streak"><span class="streak-n">${streak.current}</span>${FLAME}<span class="streak-u">${unit}</span></div>
      <button class="check" data-action="check" data-id="${h.id}" data-date="${d}"
        aria-pressed="${!!e?.done}" aria-label="Mark ${esc(v.name)} done">✓</button>
    </div>
    <div class="hcard-name">${h.emoji ? `<span class="emoji">${esc(h.emoji)}</span>` : ''}${esc(v.name)}</div>
    ${e?.note || h.noteEnabled ? `<button class="hcard-note ${e?.note ? 'on' : ''}" data-action="note" data-id="${h.id}" data-date="${d}" aria-label="Note for ${esc(v.name)}">${e?.note ? esc(e.note) : '+ add note'}</button>` : ''}
    <div class="hcard-week"><span class="wk">${days.join('')}</span><span class="wk-n">${count}/${v.targetPerWeek}</span></div>
  </div>`;
}

// ================================================================ Habit detail

function viewHabit(id) {
  const h = S.habitById(id);
  if (!h) return notFound();
  if (ui.habitId !== id) Object.assign(ui, { habitId: id, cursor: todayKey(), notesQuery: '' });

  const vs = S.versionsOf(id);
  const sum = summaryFor(h);
  const v = sum.version;
  const ctx = ctxFor(h);
  const unit = sum.streak.unit;
  const previous = [...new Set(vs.map((x) => x.name))].filter((n) => n !== v.name);
  const dom = Number(todayKey().slice(8));

  const tiles = [
    ['Current streak', sum.streak.current, plural(sum.streak.current, unit).split(' ')[1]],
    ['Longest streak', sum.streak.longest, plural(sum.streak.longest, unit).split(' ')[1]],
    [`Done in ${sum.year}`, sum.yearDone, `of ${sum.yearElapsed} days · ${pct(sum.yearDone, sum.yearElapsed)}%`],
    ['This month', sum.monthDone, `of ${dom} days`],
    ['This week', `${sum.thisWeekCount}/${sum.target}`, sum.target === 7 ? 'days' : 'goal'],
    ['All time', sum.total, `since ${fmtShort(sum.start)}`],
  ];
  if (sum.target < 7 && sum.weekRate !== null) {
    tiles.push(['Weekly goal hit', `${Math.round(sum.weekRate * 100)}%`, `${sum.metWeeks} of ${sum.pastWeeks} weeks`]);
  }

  const c = fromKey(ui.cursor);
  const navLabel = {
    week: `Week of ${fmtDay(weekStart(ui.cursor, ws()))}`,
    month: `${MONTHS[c.getMonth()]} ${c.getFullYear()}`,
    year: c.getFullYear(),
    pixels: c.getFullYear(),
  }[ui.tab];
  const nameOn = (k) => S.versionOn(id, k).name;
  const cal = {
    week: () => weekStrip(ctx, ui.cursor, nameOn),
    month: () => monthGrid(ctx, c.getFullYear(), c.getMonth()),
    year: () => yearGrid(ctx, c.getFullYear()),
    pixels: () => pixelYear(ctx, c.getFullYear()),
  }[ui.tab]();

  return `
    <header class="top">
      <a class="icon" href="#/today" aria-label="Back">‹</a>
      <div class="title">
        <h1>${esc(h.emoji)} ${esc(v.name)}</h1>
        <span class="sub">${targetLabel(v.targetPerWeek)}${previous.length ? ` · formerly ${previous.map(esc).join(', ')}` : ''}</span>
      </div>
      <a class="icon" href="#/manage/habit/${id}" aria-label="Edit">⚙︎</a>
    </header>
    ${v.description ? `<p class="desc">${esc(v.description)}</p>` : ''}
    <div class="tiles" style="--c:${h.color}">${tiles.map(([label, val, sub]) => `
      <div class="tile"><span class="t-label">${label}</span><span class="t-val">${val}</span><span class="t-sub">${sub}</span></div>`).join('')}
    </div>

    <div class="tabs">${['week', 'month', 'year', 'pixels'].map((t) =>
      `<button class="${ui.tab === t ? 'on' : ''}" data-action="tab" data-tab="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}
    </div>
    <div class="cal-nav">
      <button class="icon" data-action="cursor" data-n="-1" aria-label="Previous">‹</button>
      <span>${navLabel}</span>
      <button class="icon" data-action="cursor" data-n="1" aria-label="Next">›</button>
    </div>
    <div class="cal" style="--c:${h.color}">${cal}</div>
    <p class="legend"><i class="lg done" style="--c:${h.color}"></i> done <i class="lg has-note"></i> has note <i class="lg vchange"></i> renamed / rule changed</p>

    <h2>History</h2>
    ${historyTimeline(vs)}

    <h2>Notes</h2>
    <input class="search" type="search" placeholder="Search notes…" value="${esc(ui.notesQuery)}" data-input="notes-search">
    <div id="notes-log">${notesLog(h)}</div>`;
}

function historyTimeline(vs) {
  return `<ol class="timeline">${[...vs].reverse().map((v, i) => `
    <li>
      <div class="tl-head"><strong>${esc(v.name)}</strong> <span class="muted">${targetLabel(v.targetPerWeek)}</span></div>
      <div class="muted">${i === vs.length - 1 ? 'Started' : 'Changed'} ${fmtShort(v.effectiveFrom)}</div>
      ${v.changeNote ? `<div class="tl-note">“${esc(v.changeNote)}”</div>` : ''}
      ${v.description ? `<div class="tl-desc">${esc(v.description)}</div>` : ''}
      ${vs.length > 1 && i < vs.length - 1 ? `<button class="link danger" data-action="delete-version" data-id="${v.id}">Remove this change</button>` : ''}
    </li>`).join('')}</ol>`;
}

function notesLog(h) {
  const q = ui.notesQuery.trim().toLowerCase();
  const notes = S.entriesOf(h.id)
    .filter((e) => e.note && (!q || e.note.toLowerCase().includes(q)))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  if (!notes.length) return `<p class="muted">${q ? 'No matching notes.' : 'No notes yet. Tap ✎ on the Today screen to add one.'}</p>`;
  return `<ul class="notes">${notes.map((e) => `
    <li><button data-action="cell" data-id="${h.id}" data-date="${e.date}">
      <span class="muted">${fmtDay(e.date)}${e.done ? ' ✓' : ''}</span><span>${esc(e.note)}</span></button></li>`).join('')}</ul>`;
}

// ==================================================================== Overview

function sectionCards(card) {
  return groups().filter((g) => g.habits.length).map(({ s, habits }) => `
    <h2 style="--c:${s.color}" class="ov-sec">${esc(s.name)}</h2>
    ${habits.map(card).join('')}`).join('') || '<div class="empty"><p>No habits yet.</p></div>';
}

const habitTitle = (h, v) => `<a class="ov-name" href="#/habit/${h.id}">${h.emoji ? `<span class="emoji">${esc(h.emoji)}</span>` : ''}${esc(v.name)}</a>`;

function viewMonth() {
  const c = fromKey(ui.ovMonth), y = c.getFullYear(), m = c.getMonth();
  const prefix = ui.ovMonth.slice(0, 7), today = todayKey();
  const isThis = prefix === today.slice(0, 7);
  const body = sectionCards((h) => {
    const v = S.versionOn(h.id, prefix < today.slice(0, 7) ? addDays(addMonths(ui.ovMonth, 1), -1) : today);
    const done = [...S.entryMap(h.id).values()].filter((e) => e.done && e.date.startsWith(prefix)).length;
    return `<div class="ov-card" style="--c:${h.color}">
      <div class="ov-head">${habitTitle(h, v)}<span class="muted">${done} ${done === 1 ? 'day' : 'days'}</span></div>
      ${monthGrid(ctxFor(h), y, m)}
    </div>`;
  });
  return `
    <header class="top">
      <button class="icon" data-action="ov-month" data-n="-1" aria-label="Previous month">‹</button>
      <div class="title"><h1>${MONTHS[m]}</h1><span class="sub">${y}</span></div>
      <button class="icon" data-action="ov-month" data-n="1" ${isThis ? 'disabled' : ''} aria-label="Next month">›</button>
    </header>
    ${body}`;
}

function viewYear() {
  const y = ui.ovYear, today = todayKey();
  const body = sectionCards((h) => {
    const versions = S.versionsOf(h.id);
    const st = yearStats({ habit: h, versions, entries: S.entriesOf(h.id), year: y, today, weekStart: ws() });
    const v = S.versionOn(h.id, String(y) < today.slice(0, 4) ? `${y}-12-31` : today);
    return `<div class="ov-card" style="--c:${h.color}">
      <div class="ov-head year">
        <div>${habitTitle(h, v)}<span class="ov-year">${y}</span></div>
        <div class="ov-stats">${st.done} of ${plural(st.elapsed, 'days')} · ${pct(st.done, st.elapsed)}%<br>${plural(st.longest, st.unit)}: longest streak</div>
      </div>
      ${yearGrid(ctxFor(h), y)}
    </div>`;
  });
  return `
    <header class="top">
      <button class="icon" data-action="ov-year" data-n="-1" aria-label="Previous year">‹</button>
      <div class="title"><h1>${y}</h1><span class="sub">All habits</span></div>
      <button class="icon" data-action="ov-year" data-n="1" ${y >= Number(today.slice(0, 4)) ? 'disabled' : ''} aria-label="Next year">›</button>
    </header>
    ${body}`;
}

// ====================================================================== Manage

function viewManage() {
  const sections = S.sectionsSorted();
  const list = groups().map(({ s, habits }) => `
    <div class="m-sec" style="--c:${s.color}">
      <div class="m-sec-head">
        <span class="dot"></span><strong>${esc(s.name)}</strong>
        ${s.id === '_other' ? '' : `
          <button class="icon sm" data-action="move-section" data-id="${s.id}" data-n="-1" aria-label="Move up">↑</button>
          <button class="icon sm" data-action="move-section" data-id="${s.id}" data-n="1" aria-label="Move down">↓</button>
          <a class="icon sm" href="#/manage/section/${s.id}" aria-label="Edit section">✎</a>`}
      </div>
      ${habits.map((h) => `
        <div class="m-habit">
          <a href="#/manage/habit/${h.id}">${esc(h.emoji)} ${esc(S.versionOn(h.id).name)}
            <span class="muted">${targetLabel(S.versionOn(h.id).targetPerWeek)}</span></a>
          <button class="icon sm" data-action="move-habit" data-id="${h.id}" data-section="${s.id}" data-n="-1" aria-label="Move up">↑</button>
          <button class="icon sm" data-action="move-habit" data-id="${h.id}" data-section="${s.id}" data-n="1" aria-label="Move down">↓</button>
        </div>`).join('') || '<p class="muted small">No habits in this section.</p>'}
      ${s.id === '_other' ? '' : `<a class="link" href="#/manage/habit/new?section=${s.id}">+ Add habit</a>`}
    </div>`).join('');

  const archived = state.habits.filter((h) => h.archivedAt);
  return `
    <header class="top"><div class="title"><h1>Habits</h1><span class="sub">Sections, habits & renames</span></div></header>
    <div class="actions-row">
      <a class="btn primary" href="#/manage/habit/new">+ New habit</a>
      <a class="btn" href="#/manage/section/new">+ New section</a>
    </div>
    ${list || (sections.length ? '' : '<p class="muted">Create a section to group your habits.</p>')}
    ${archived.length ? `<h2>Archived</h2>${archived.map((h) =>
      `<div class="m-habit"><a href="#/manage/habit/${h.id}">${esc(h.emoji)} ${esc(S.versionOn(h.id).name)}</a></div>`).join('')}` : ''}`;
}

function viewSectionForm(id) {
  const s = id === 'new' ? null : S.sectionById(id);
  if (id !== 'new' && !s) return notFound();
  return `
    <header class="top"><a class="icon" href="#/manage" aria-label="Back">‹</a>
      <div class="title"><h1>${s ? 'Edit section' : 'New section'}</h1></div><span class="icon"></span></header>
    <form class="form" data-form="section" data-id="${s?.id || ''}">
      <label>Name<input name="name" required value="${esc(s?.name)}" placeholder="e.g. Sickness Prevention"></label>
      <fieldset><legend>Color</legend>${colorPicker(s?.color || COLORS[state.sections.length % COLORS.length])}</fieldset>
      <button class="btn primary">Save</button>
      ${s ? `<button type="button" class="btn danger" data-action="delete-section" data-id="${s.id}">Delete section</button>
        <p class="muted small">Habits in a deleted section move to “Other” — nothing is lost.</p>` : ''}
    </form>`;
}

function viewHabitForm(id) {
  const isNew = id.startsWith('new');
  const h = isNew ? null : S.habitById(id);
  if (!isNew && !h) return notFound();
  const v = h && S.versionOn(h.id);
  const presetSection = new URLSearchParams(location.hash.split('?')[1]).get('section');
  const sectionId = h ? h.sectionId : presetSection || S.sectionsSorted()[0]?.id;

  return `
    <header class="top"><a class="icon" href="${h ? `#/habit/${h.id}` : '#/manage'}" aria-label="Back">‹</a>
      <div class="title"><h1>${h ? 'Edit habit' : 'New habit'}</h1></div><span class="icon"></span></header>
    <form class="form" data-form="habit" data-id="${h?.id || ''}">
      ${h ? `
        <div class="card">
          <div class="muted small">Name & rule</div>
          <strong>${esc(v.name)}</strong> <span class="muted">${targetLabel(v.targetPerWeek)}</span>
          <a class="btn" href="#/manage/version/${h.id}">Rename or change rule…</a>
          <p class="muted small">Your streak and history carry over; the old name is kept in History.</p>
        </div>` : `
        <label>Name<input name="name" required placeholder="e.g. Mental health activity"></label>
        <label>Description<input name="description" placeholder="Optional — what counts?"></label>
        <label>How often?<select name="targetPerWeek">${frequencyOptions(7)}</select></label>
        <label>Start date<input type="date" name="startDate" value="${todayKey()}" max="${todayKey()}"></label>`}
      <label>Emoji<input name="emoji" maxlength="4" value="${esc(h?.emoji || '✅')}" class="emoji-input"></label>
      <label>Section<select name="sectionId">
        ${S.sectionsSorted().map((s) => `<option value="${s.id}" ${s.id === sectionId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        <option value="" ${!S.sectionById(sectionId) ? 'selected' : ''}>Other (no section)</option>
      </select></label>
      <fieldset><legend>Color</legend>${colorPicker(h?.color || S.sectionById(sectionId)?.color || COLORS[0])}</fieldset>
      <label class="check-label"><input type="checkbox" name="noteEnabled" ${h?.noteEnabled ? 'checked' : ''}>
        Ask for a note when I check this off</label>
      <label>Note prompt<input name="notePrompt" value="${esc(h?.notePrompt)}" placeholder="Optional — e.g. Which activity did you do?"></label>
      <button class="btn primary">Save</button>
      ${h ? `
        <button type="button" class="btn" data-action="archive" data-id="${h.id}">${h.archivedAt ? 'Unarchive' : 'Archive (hide, keep history)'}</button>
        <button type="button" class="btn danger" data-action="delete-habit" data-id="${h.id}">Delete habit and all history</button>` : ''}
    </form>`;
}

function viewVersionForm(habitId) {
  const h = S.habitById(habitId);
  if (!h) return notFound();
  const v = S.versionOn(habitId);
  return `
    <header class="top"><a class="icon" href="#/manage/habit/${habitId}" aria-label="Back">‹</a>
      <div class="title"><h1>Rename</h1><span class="sub">or change the rule</span></div><span class="icon"></span></header>
    <form class="form" data-form="version" data-id="${habitId}">
      <div class="card"><div class="muted small">Currently</div><strong>${esc(v.name)}</strong>
        <span class="muted">${targetLabel(v.targetPerWeek)}</span></div>
      <label>New name<input name="name" required value="${esc(v.name)}"></label>
      <label>Description<input name="description" value="${esc(v.description)}" placeholder="Optional"></label>
      <label>How often?<select name="targetPerWeek">${frequencyOptions(v.targetPerWeek)}</select></label>
      <label>Starting from<input type="date" name="effectiveFrom" value="${todayKey()}"></label>
      <label>Why the change?<input name="changeNote" placeholder="Optional — e.g. zero Reddit was too strict"></label>
      <label class="check-label"><input type="checkbox" name="typo"> Just fixing a typo — don’t record it in History</label>
      <button class="btn primary">Save</button>
    </form>`;
}

// ==================================================================== Settings

function viewSettings() {
  const last = state.settings.lastBackup;
  return `
    <header class="top"><div class="title"><h1>Settings</h1></div></header>
    <div class="card">
      <strong>Backup</strong>
      <p class="muted small">Your data lives only on this device. Export a backup now and then (save it to Files / iCloud Drive).
        Last backup: ${last ? new Date(last).toLocaleDateString() : 'never'}.</p>
      <button class="btn primary" data-action="export">Export backup</button>
      <button class="btn" data-action="import">Import…</button>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
    </div>
    <div class="card">
      <label>Week starts on
        <select data-change="weekStart">
          <option value="1" ${ws() === 1 ? 'selected' : ''}>Monday</option>
          <option value="0" ${ws() === 0 ? 'selected' : ''}>Sunday</option>
        </select></label>
    </div>
    <div class="card muted small">
      <strong>Install on iPhone:</strong> open this page in Safari → Share → <em>Add to Home Screen</em>.
      It then opens full-screen and works offline.
    </div>`;
}

const notFound = () => '<div class="empty"><p>Not found.</p><a class="btn" href="#/today">Go to Today</a></div>';

// ====================================================================== Render

// Month/Year tabs are labelled with the current month and year, like Evoday.
const tabs = () => [['today', 'Today', '☑︎'], ['month', MONTHS[new Date().getMonth()], '▦'], ['year', String(new Date().getFullYear()), '▩'],
  ['manage', 'Habits', '☰'], ['settings', 'Settings', '⚙︎']];

function render() {
  const [page, a, b] = route();
  const views = {
    today: viewToday,
    habit: () => viewHabit(a),
    month: viewMonth,
    year: viewYear,
    overview: viewYear,  // old link
    manage: () => (a === 'section' ? viewSectionForm(b) : a === 'habit' ? viewHabitForm(b.split('?')[0] === 'new' ? 'new' : b)
      : a === 'version' ? viewVersionForm(b) : viewManage()),
    settings: viewSettings,
  };
  const active = page === 'habit' ? 'today' : page;
  app.innerHTML = `<main>${(views[page] || viewToday)()}</main>
    <nav class="tabbar">${tabs().map(([id, label, icon]) =>
      `<a href="#/${id}" class="${active === id ? 'on' : ''}"><span>${icon}</span>${label}</a>`).join('')}</nav>`;
}

// ================================================================= Note sheet

function openSheet(habitId, date, { done } = {}) {
  const h = S.habitById(habitId);
  const v = S.versionOn(habitId, date);
  const e = S.getEntry(habitId, date);
  const isDone = done ?? (e ? e.done : true);
  const recent = [...new Set(S.entriesOf(habitId).filter((x) => x.note)
    .sort((a, b) => (a.date < b.date ? 1 : -1)).map((x) => x.note))].slice(0, 8);

  modal.innerHTML = `
    <div class="backdrop" data-action="sheet-close"></div>
    <form class="sheet" data-form="sheet" data-id="${habitId}" data-date="${date}" style="--c:${h.color}">
      <div class="sheet-head"><strong>${esc(h.emoji)} ${esc(v.name)}</strong><span class="muted">${esc(fmtLong(date))}</span></div>
      <label class="check-label big"><input type="checkbox" name="done" ${isDone ? 'checked' : ''}> Completed</label>
      <label>${esc(h.notePrompt || 'Note')}
        <textarea name="note" rows="3" placeholder="What did you do?">${esc(e?.note)}</textarea></label>
      ${recent.length ? `<div class="chips">${recent.map((n) =>
        `<button type="button" class="chip" data-action="chip" data-text="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
      <div class="sheet-actions">
        <button type="button" class="btn" data-action="sheet-close">Cancel</button>
        <button class="btn primary">Save</button>
      </div>
    </form>`;
  modal.hidden = false;
  modal.querySelector('textarea').focus();
}

const closeSheet = () => { modal.hidden = true; modal.innerHTML = ''; };

// ===================================================================== Actions

const actions = {
  async check({ id, date }) {
    const h = S.habitById(id);
    const e = S.getEntry(id, date);
    if (e?.done) await S.setEntry(id, date, { done: false, note: e.note });
    else if (h.noteEnabled) return openSheet(id, date, { done: true });
    else await S.setEntry(id, date, { done: true, note: e?.note });
    render();
  },
  note: ({ id, date }) => openSheet(id, date),
  cell: ({ id, date }) => openSheet(id, date),
  chip({ text }, el) {
    const ta = el.closest('form').querySelector('textarea');
    ta.value = text;
    ta.focus();
  },
  'sheet-close': closeSheet,
  day({ n }) {
    const next = addDays(ui.date, Number(n));
    if (next <= todayKey()) ui.date = next;
    render();
  },
  'go-today': () => { ui.date = todayKey(); render(); },
  'toggle-section'({ id }) {
    ui.collapsed[id] = !ui.collapsed[id];
    localStorage.setItem('collapsed', JSON.stringify(ui.collapsed));
    render();
  },
  tab: ({ tab }) => { ui.tab = tab; render(); },
  cursor({ n }) {
    n = Number(n);
    ui.cursor = ui.tab === 'week' ? addDays(ui.cursor, 7 * n)
      : ui.tab === 'month' ? addMonths(ui.cursor, n) : addMonths(ui.cursor, 12 * n);
    render();
  },
  'open-month'({ month, year }) {
    if (['year', 'overview'].includes(route()[0])) {  // from the Year tab → that month on the Month tab
      ui.ovMonth = `${year}-${String(Number(month) + 1).padStart(2, '0')}-01`;
      return go('#/month');
    }
    ui.tab = 'month';
    ui.cursor = `${year}-${String(Number(month) + 1).padStart(2, '0')}-01`;
    render();
    scrollTo({ top: 0 });
  },
  'ov-year': ({ n }) => { ui.ovYear += Number(n); render(); },
  'ov-month': ({ n }) => { ui.ovMonth = addMonths(ui.ovMonth, Number(n)); render(); },
  async 'move-section'({ id, n }) { await S.move('sections', S.sectionsSorted(), id, Number(n)); render(); },
  async 'move-habit'({ id, section, n }) {
    await S.move('habits', S.habitsIn(section === '_other' ? null : section), id, Number(n));
    render();
  },
  async 'delete-section'({ id }) {
    if (!confirm('Delete this section? Its habits move to “Other”.')) return;
    await S.deleteSection(id);
    go('#/manage');
  },
  async archive({ id }) {
    const h = S.habitById(id);
    await S.updateHabit(h, { archivedAt: h.archivedAt ? null : Date.now() });
    go('#/manage');
  },
  async 'delete-habit'({ id }) {
    if (!confirm('Delete this habit and ALL of its history? Consider archiving instead.')) return;
    await S.deleteHabit(id);
    go('#/manage');
  },
  async 'delete-version'({ id }) {
    if (!confirm('Remove this rename / rule change from history?')) return;
    await S.deleteVersion(id);
    render();
  },
  async export() {
    const data = JSON.stringify(S.exportData(), null, 1);
    const name = `habits-backup-${todayKey()}.json`;
    const file = new File([data], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: name });
      else {
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
      await S.saveSettings({ lastBackup: Date.now() });
      render();
    } catch (err) {
      if (err.name !== 'AbortError') alert(`Export failed: ${err.message}`);
    }
  },
  import: () => document.getElementById('import-file').click(),
};

const forms = {
  async sheet(f, form) {
    await S.setEntry(form.dataset.id, form.dataset.date, { done: f.has('done'), note: f.get('note') });
    closeSheet();
    render();
  },
  async section(f, form) {
    await S.saveSection({ id: form.dataset.id || null, name: f.get('name').trim(), color: f.get('color') || COLORS[0] });
    go('#/manage');
  },
  async habit(f, form) {
    const common = {
      emoji: f.get('emoji').trim() || '•',
      sectionId: f.get('sectionId') || null,
      color: f.get('color') || COLORS[0],
      noteEnabled: f.has('noteEnabled'),
      notePrompt: f.get('notePrompt').trim(),
    };
    if (form.dataset.id) {
      const h = S.habitById(form.dataset.id);
      await S.updateHabit(h, common);
      go(`#/habit/${h.id}`);
    } else {
      const h = await S.createHabit({
        ...common,
        name: f.get('name').trim(),
        description: f.get('description').trim(),
        targetPerWeek: Number(f.get('targetPerWeek')),
        startDate: f.get('startDate') || todayKey(),
      });
      go(`#/habit/${h.id}`);
    }
  },
  async version(f, form) {
    const habitId = form.dataset.id;
    const fields = {
      name: f.get('name').trim(),
      description: f.get('description').trim(),
      targetPerWeek: Number(f.get('targetPerWeek')),
    };
    if (f.has('typo')) await S.updateVersion(S.versionOn(habitId), fields);
    else await S.addVersion(habitId, { ...fields, effectiveFrom: f.get('effectiveFrom') || todayKey(), changeNote: f.get('changeNote').trim() });
    go(`#/habit/${habitId}`);
  },
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el || el.disabled) return;
  ev.preventDefault();
  Promise.resolve(actions[el.dataset.action]?.(el.dataset, el)).catch(showError);
});

document.addEventListener('submit', (ev) => {
  const form = ev.target.closest('[data-form]');
  if (!form) return;
  ev.preventDefault();
  Promise.resolve(forms[form.dataset.form]?.(new FormData(form), form)).catch(showError);
});

document.addEventListener('input', (ev) => {
  if (ev.target.dataset.input === 'notes-search') {
    ui.notesQuery = ev.target.value;
    document.getElementById('notes-log').innerHTML = notesLog(S.habitById(ui.habitId));
  }
});

document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.dataset.change === 'weekStart') { await S.saveSettings({ weekStart: Number(t.value) }); render(); }
  if (t.id === 'import-file' && t.files[0]) {
    try {
      const data = JSON.parse(await t.files[0].text());
      if (data?.merge) {
        if (!confirm(`Add ${data.habits?.length ?? 0} habits from this file? Your current habits stay as they are.`)) return;
        const added = await S.mergeData(data);
        alert(added.length ? `Added: ${added.join(', ')}` : 'Those habits are already here — nothing added.');
        go('#/today');
        render();
        return;
      }
      if (!confirm('Replace ALL current habits and history with this backup?')) return;
      await S.importData(data);
      alert('Backup restored.');
      go('#/today');
      render();
    } catch (err) { showError(err); } finally { t.value = ''; }
  }
});

document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !modal.hidden) closeSheet(); });

function showError(err) {
  console.error(err);
  alert(err.message || String(err));
}

window.addEventListener('hashchange', () => { render(); scrollTo({ top: 0 }); });

// Roll "Today" over if the app is left open (or suspended) past midnight.
let lastToday = todayKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || todayKey() === lastToday) return;
  if (ui.date === lastToday) ui.date = todayKey();
  lastToday = todayKey();
  render();
});

await S.load();
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
