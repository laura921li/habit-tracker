// Calendar renderers that return HTML strings.
// ctx = { habitId, em: Map(date -> entry), changes: Set(dates a new version started), today, ws }

import { pad, addDays, daysInMonth, weekStart, weekdayLetters, MONTHS, fmtDay } from './dates.js';
import { esc } from './ui.js';

function cellClass(ctx, k) {
  const e = ctx.em.get(k);
  return [
    e?.done && 'done',
    e?.note && 'has-note',
    ctx.changes.has(k) && 'vchange',
    k === ctx.today && 'today',
    k > ctx.today && 'future',
  ].filter(Boolean).join(' ');
}

const dayKey = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const firstOffset = (y, m, ws) => (new Date(y, m, 1).getDay() - ws + 7) % 7;

/** Big tappable month calendar. */
export function monthGrid(ctx, year, month) {
  let html = weekdayLetters(ctx.ws).map((l) => `<div class="wd">${l}</div>`).join('');
  html += '<div></div>'.repeat(firstOffset(year, month, ctx.ws));
  for (let d = 1; d <= daysInMonth(year, month); d++) {
    const k = dayKey(year, month, d);
    html += `<button class="cell ${cellClass(ctx, k)}" data-action="cell" data-id="${ctx.habitId}"
      data-date="${k}" ${k > ctx.today ? 'disabled' : ''} aria-label="${fmtDay(k)}">${d}</button>`;
  }
  return `<div class="mgrid">${html}</div>`;
}

/** 12 mini months (tap one to open it in the Month tab). */
export function yearGrid(ctx, year) {
  return `<div class="ygrid">${MONTHS.map((name, m) => {
    let cells = '<i></i>'.repeat(firstOffset(year, m, ctx.ws));
    for (let d = 1; d <= daysInMonth(year, m); d++) cells += `<i class="${cellClass(ctx, dayKey(year, m, d))}"></i>`;
    return `<button class="mini" data-action="open-month" data-month="${m}" data-year="${year}">
      <span>${name.slice(0, 3)}</span><div class="mini-grid">${cells}</div></button>`;
  }).join('')}</div>`;
}

/** "Year in pixels": one row of dots per month. */
export function pixelYear(ctx, year) {
  return `<div class="pixels">${MONTHS.map((name, m) => {
    let dots = '';
    for (let d = 1; d <= 31; d++) {
      dots += d > daysInMonth(year, m) ? '<i class="blank"></i>' : `<i class="${cellClass(ctx, dayKey(year, m, d))}"></i>`;
    }
    return `<div class="prow"><span>${name[0]}</span>${dots}</div>`;
  }).join('')}</div>`;
}

/** 7 days with notes, for the Week tab. */
export function weekStrip(ctx, anyDay, name) {
  const start = weekStart(anyDay, ctx.ws);
  let html = '';
  for (let i = 0; i < 7; i++) {
    const k = addDays(start, i);
    const e = ctx.em.get(k);
    html += `<button class="wrow ${cellClass(ctx, k)}" data-action="cell" data-id="${ctx.habitId}" data-date="${k}"
      ${k > ctx.today ? 'disabled' : ''}>
      <span class="wcheck">${e?.done ? '✓' : ''}</span>
      <span class="wday">${fmtDay(k)}</span>
      <span class="wnote">${e?.note ? esc(e.note) : ctx.changes.has(k) ? `<em>Renamed → ${esc(name(k))}</em>` : ''}</span>
    </button>`;
  }
  return `<div class="wstrip">${html}</div>`;
}

/** GitHub-style year heatmap (columns = weeks) for the Overview page. */
export function heatmap(ctx, year) {
  const jan1 = `${year}-01-01`, dec31 = `${year}-12-31`;
  let html = '';
  for (let k = weekStart(jan1, ctx.ws); k <= dec31 || weekStart(k, ctx.ws) !== k; k = addDays(k, 1)) {
    html += k < jan1 || k > dec31 ? '<i class="blank"></i>' : `<i class="${cellClass(ctx, k)}"></i>`;
  }
  return `<div class="heat">${html}</div>`;
}
