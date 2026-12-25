// Names are fitted to their circle by estimated width, so the layout never has to wait for,
// or measure, anything on the page.
const em = (c) => (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c) ? 1 : /\p{M}/u.test(c) ? 0 : /[iljtfrI.,'’ -]/.test(c) ? 0.34 : /[mwMW]/.test(c) ? 0.9 : /\p{Lu}/u.test(c) ? 0.7 : 0.58);
export const width = (s, size) => { let n = 0; for (const c of s) n += em(c); return n * size; };

// The largest size, from max down to min, at which the words fit in width w: on one line
// down to the size `single`, and only below that on two.
export function fit(text, w, max, min, single = Math.ceil(max * 0.75)) {
  const words = text.split(/\s+/).filter(Boolean), one = Math.min(max, Math.floor(w / width(words.join(' '), 1)));
  if (one >= single) return { size: one, lines: words.length ? [words.join(' ')] : [] };
  for (let size = max; ; size--) {
    const lines = [];
    words.forEach((x) => { const last = lines[lines.length - 1]; if (last && width(last + ' ' + x, size) <= w) lines[lines.length - 1] = last + ' ' + x; else lines.push(x); });
    const ok = lines.length <= 2 && lines.every((l) => width(l, size) <= w);
    if (ok || size <= min) return { size, lines: lines.length > 2 ? [lines[0], lines.slice(1).join(' ')] : lines };
  }
}

const first = (s) => [...s][0] || '';
export function initials(p) {
  const cjk = /[\u2e80-\u9fff\uac00-\ud7af]/;
  if (cjk.test(p.given + p.surname)) return first(p.surname) + first(p.given) || '?';
  const words = p.surname ? [p.given, p.surname] : p.given.split(/\s+/), a = first(words[0] || ''), b = words.length > 1 ? first(words[words.length - 1]) : '';
  return ((p.surnameFirst ? b + a : a + b) || '?').toUpperCase();
}
