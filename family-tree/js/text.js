// Names are fitted to their circle by estimated width, so the layout never has to wait for,
// or measure, anything on the page.
const em = (c) => (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c) ? 1 : /\p{M}/u.test(c) ? 0 : /[iljtfrI.,'’ -]/.test(c) ? 0.34 : /[mwMW]/.test(c) ? 0.9 : /\p{Lu}/u.test(c) ? 0.7 : 0.58);
export const width = (s, size) => { let n = 0; for (const c of s) n += em(c); return n * size; };

// The words on one line of width w, or two if they need it.
export function wrap(text, w, size) {
  const lines = [];
  text.split(/\s+/).filter(Boolean).forEach((x) => { const last = lines[lines.length - 1]; if (last && width(last + ' ' + x, size) <= w) lines[lines.length - 1] = last + ' ' + x; else lines.push(x); });
  return lines.length > 2 ? [lines[0], lines.slice(1).join(' ')] : lines;
}

// The largest size, from max down to min, at which the words fit in width w: on one line
// down to three quarters of max, and only below that on two.
export function fit(text, w, max, min) {
  const one = Math.min(max, Math.floor(w / width(text.trim(), 1)));
  if (one >= max * 0.75) return { size: one, lines: wrap(text, w, one) };
  for (let size = max; ; size--) { const lines = wrap(text, w, size); if (size <= min || lines.every((l) => width(l, size) <= w)) return { size, lines }; }
}

const first = (s) => [...s][0] || '';
export function initials(p) {
  const cjk = /[\u2e80-\u9fff\uac00-\ud7af]/;
  if (cjk.test(p.given + p.surname)) return first(p.surname) + first(p.given) || '?';
  const words = p.surname ? [p.given, p.surname] : p.given.split(/\s+/), a = first(words[0] || ''), b = words.length > 1 ? first(words[words.length - 1]) : '';
  return ((p.surname ? b + a : a + b) || '?').toUpperCase();
}
