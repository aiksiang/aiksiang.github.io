// Ages, worked out from the birth and death dates in the file.
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const OLDEST = 110; // past this, with no death recorded, the file most likely just doesn't say

// "14 FEB 1934", "ABT 1934", "BET 1930 AND 1935", and what other programs write, like 1934-02-14.
// Returns { y, m, d, rough }, with 0 for a month or day that isn't known, or null.
export function readDate(text) {
  let s = (text || '').toUpperCase().replace(/@#D(GREGORIAN|JULIAN)@/g, ' ').trim();
  if (!s || /@#|B\.?\s?C\.?/.test(s) || /^(BEF|AFT|TO)\b/.test(s)) return null; // another calendar, or no date to count from
  const rough = /^(ABT|ABOUT|EST|CAL|CIRCA|CA?\.?|BET|FROM)\b/.test(s) || undefined, date = (y, m = 0, d = 0) => ({ y: +y, m: m <= 12 ? +m : 0, d: m <= 12 && d <= 31 ? +d : 0, rough: !!rough || !+m });
  s = s.split(/\b(?:AND|TO)\b/)[0];
  let m = /\b(\d{4})-(\d{1,2})(?:-(\d{1,2}))?\b/.exec(s); if (m) return date(m[1], m[2], m[3]);
  m = /(?:\b(\d{1,2})\s+)?\b([A-Z]{3})[A-Z]*\.?,?\s+(?:(\d{1,2}),?\s+)?(\d{3,4})\b/.exec(s); if (m && MONTHS.includes(m[2])) return date(m[4], MONTHS.indexOf(m[2]) + 1, m[1] || m[3] || 0);
  m = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/.exec(s); if (m) return +m[1] > 12 ? date(m[3], m[2], m[1]) : +m[2] > 12 ? date(m[3], m[1], m[2]) : date(m[3]); // 3/4/1950 could be either way round
  m = /\b(\d{4})\b/.exec(s) || /^\D*(\d{3})\D*$/.exec(s); return m ? date(m[1]) : null;
}

// Whole months between two dates, and whether missing parts could make the answer a year out.
function between(a, b) {
  const sure = !a.rough && !b.rough && (a.m !== b.m || (a.d && b.d));
  return { months: a.m && b.m ? (b.y - a.y) * 12 + b.m - a.m - (a.d && b.d && b.d < a.d ? 1 : 0) : (b.y - a.y) * 12, sure, fine: !!(a.m && b.m) };
}

// `short` goes in the circle, `long` in the details. Null when the file doesn't say enough.
export function ageOf({ born, died, dead }, now = new Date()) {
  const today = { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate(), rough: false };
  if (dead) {
    if (!born && !died) return null;
    const years = `${born ? born.y : '?'}–${died ? died.y : '?'}`; if (!born || !died) return { short: years, long: born ? `Born ${born.y}, has passed` : `Passed in ${died.y}` };
    const { months, sure } = between(born, died); if (months < 0) return { short: years, long: years };
    return { short: years, long: `${years}, passed at ${months < 12 ? 'under 1' : (sure ? '' : 'about ') + Math.floor(months / 12)}` };
  }
  if (!born) return null;
  const { months, sure, fine } = between(born, today), n = Math.floor(months / 12); if (months < 0) return null;
  if (n > OLDEST) return { short: `b. ${born.y}`, long: `Born ${born.y}` };
  if (n < 1) return fine && sure && months ? { short: `${months} mo`, long: `${months} ${months === 1 ? 'month' : 'months'}` } : { short: '<1 yr', long: 'Under 1 yr' };
  const age = `${n} ${n === 1 ? 'yr' : 'yrs'}`; return { short: age, long: sure ? age : `About ${age}` };
}
