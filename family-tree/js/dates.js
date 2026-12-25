// Dates as people type and read them, to and from how a .ged file writes them.
//   "14 Feb 1934" = 14 FEB 1934,  "about 1934" = ABT 1934,  "between 1930 and 1935" = BET 1930 AND 1935
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const FULL = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const BEFORE = [ // the word in the file, what it is shown as, and what else may be typed for it
  ['ABT', 'about', /^(?:ABT|ABOUT|AROUND|CIRCA|CA|C)\b\.?\s*|^~\s*/], ['EST', 'estimated', /^(?:EST|ESTIMATED)\b\.?\s*/], ['CAL', 'calculated', /^(?:CAL|CALCULATED)\b\.?\s*/],
  ['BEF', 'before', /^(?:BEF|BEFORE)\b\.?\s*/], ['AFT', 'after', /^(?:AFT|AFTER)\b\.?\s*/]
];
const month = (s) => (s.length < 3 ? 0 : FULL.findIndex((m) => m.startsWith(s) || (s === 'SEPT' && m === 'SEPTEMBER')) + 1);

function plain(s) { // one date: a year, a month and year, or a full date
  let y, m = 0, d = 0, x;
  if ((x = /^(\d{3,4})$/.exec(s))) y = x[1];
  else if ((x = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(s))) { [, y, m, d = 0] = x; if (+m < 1 || (x[3] && +d < 1)) return null; }
  else if ((x = /^(?:(\d{1,2})(?:ST|ND|RD|TH)?[\s-]+)?([A-Z]+)\.?,?[\s-]+(\d{3,4})$/.exec(s))) { y = x[3]; m = month(x[2]); d = x[1] ?? 0; if (!m || (x[1] && !+d)) return null; }
  else if ((x = /^([A-Z]+)\.?\s+(\d{1,2})(?:ST|ND|RD|TH)?,?\s+(\d{3,4})$/.exec(s))) { y = x[3]; m = month(x[1]); d = x[2]; if (!m || !+d) return null; }
  else if ((x = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s))) { // 3/4/1950 could be either way round, so it isn't guessed
    y = x[3]; if (+x[1] > 12) [d, m] = [x[1], x[2]]; else if (+x[2] > 12 || x[1] === x[2]) [m, d] = [x[1], x[2]]; else return null;
    if (!+m || !+d) return null;
  } else return null;
  if (!+y || +m > 12 || (+d && +d > new Date(Date.UTC(2000 + (+y % 400), +m, 0)).getUTCDate())) return null;
  return [+d || '', +m ? MONTHS[m - 1] : '', y].filter((v) => v !== '').join(' ');
}

// What to write in the file, '' for nothing typed, or null when it can't be read as a date.
export function toGed(typed) {
  const s = (typed || '').toUpperCase().replace(/\s+/g, ' ').trim(); if (!s) return '';
  const range = /^BET(?:WEEN)?\.? (.+) AND (.+)$/.exec(s) || /^FROM (.+) TO (.+)$/.exec(s);
  if (range) { const a = plain(range[1]), b = plain(range[2]); return a && b ? (s[0] === 'B' ? `BET ${a} AND ${b}` : `FROM ${a} TO ${b}`) : null; }
  for (const [tag, , words] of BEFORE) if (words.test(s)) { const d = plain(s.replace(words, '')); return d && `${tag} ${d}`; }
  return plain(s);
}

// The file's date in plain words. One this app couldn't write itself is shown as it stands.
export function fromGed(value) {
  const raw = (value || '').trim(), ged = toGed(raw); if (!ged || ged !== raw.toUpperCase().replace(/\s+/g, ' ')) return raw;
  const words = { BET: 'between', AND: 'and', FROM: 'from', TO: 'to', ...Object.fromEntries(BEFORE) };
  return ged.split(' ').map((w) => words[w] || (MONTHS.includes(w) ? w[0] + w.slice(1).toLowerCase() : w)).join(' ');
}
