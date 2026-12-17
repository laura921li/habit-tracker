export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Soft, muted palette (lavender, dusty blue, teal, sage, moss, ochre, terracotta, rose, mauve, gray).
export const COLORS = ['#a08cc4', '#7d9cc0', '#79a8a9', '#7fa58a', '#a3b07a', '#d1a95e',
  '#cf8f6e', '#c98a9b', '#b88bb0', '#9b9a97'];
// Original bright palette, same order — used to migrate saved colors.
export const OLD_COLORS = ['#7c5cff', '#4f7cff', '#1fa2d6', '#22a06b', '#8bc34a', '#f5b400',
  '#ff8a3d', '#ef4f6e', '#e04fd0', '#8d8d99'];

export const targetLabel = (t) => (t === 7 ? 'Every day' : `${t}× per week`);

export const frequencyOptions = (selected) =>
  [7, 6, 5, 4, 3, 2, 1].map((t) => `<option value="${t}" ${t === selected ? 'selected' : ''}>${targetLabel(t)}</option>`).join('');

export const colorPicker = (selected, name = 'color') => `<div class="swatches">${COLORS.map((c) => `
  <label class="swatch" style="--c:${c}"><input type="radio" name="${name}" value="${c}" ${c === selected ? 'checked' : ''}><span></span></label>`).join('')}</div>`;

export const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);

/** plural(1, 'days') → '1 day'; plural(3, 'weeks') → '3 weeks' */
export const plural = (n, unit) => `${n} ${n === 1 ? unit.replace(/s$/, '') : unit}`;
