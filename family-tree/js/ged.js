// Reading and writing GEDCOM (.ged).
//
// A file is kept as the lines it was made of. Edits touch only the lines they need,
// so anything this app doesn't show (dates, notes, sources, custom tags) is written
// back exactly as it was read.

/* ---------- bytes to text ---------- */
const ANSEL_CHARS = {
  0xa1: 'Ł', 0xa2: 'Ø', 0xa3: 'Đ', 0xa4: 'Þ', 0xa5: 'Æ', 0xa6: 'Œ', 0xa7: 'ʹ', 0xa8: '·', 0xa9: '♭', 0xaa: '®', 0xab: '±', 0xac: 'Ơ', 0xad: 'Ư', 0xae: 'ʼ',
  0xb0: 'ʻ', 0xb1: 'ł', 0xb2: 'ø', 0xb3: 'đ', 0xb4: 'þ', 0xb5: 'æ', 0xb6: 'œ', 0xb7: 'ʺ', 0xb8: 'ı', 0xb9: '£', 0xba: 'ð', 0xbc: 'ơ', 0xbd: 'ư',
  0xc0: '°', 0xc1: 'ℓ', 0xc2: '℗', 0xc3: '©', 0xc4: '♯', 0xc5: '¿', 0xc6: '¡', 0xc7: 'ß', 0xc8: '€', 0xcf: 'ß'
};
// ANSEL puts an accent before its letter; Unicode puts it after.
const ANSEL_ACCENTS = {
  0xe0: 0x309, 0xe1: 0x300, 0xe2: 0x301, 0xe3: 0x302, 0xe4: 0x303, 0xe5: 0x304, 0xe6: 0x306, 0xe7: 0x307, 0xe8: 0x308, 0xe9: 0x30c, 0xea: 0x30a, 0xeb: 0xfe20, 0xec: 0xfe21,
  0xed: 0x315, 0xee: 0x30b, 0xef: 0x310, 0xf0: 0x327, 0xf1: 0x328, 0xf2: 0x323, 0xf3: 0x324, 0xf4: 0x325, 0xf5: 0x333, 0xf6: 0x332, 0xf7: 0x326, 0xf8: 0x31c, 0xf9: 0x32e, 0xfa: 0xfe22, 0xfb: 0xfe23, 0xfe: 0x313
};
function fromAnsel(bytes) {
  let out = '', accents = '';
  for (const b of bytes) {
    if (ANSEL_ACCENTS[b]) { accents = String.fromCharCode(ANSEL_ACCENTS[b]) + accents; continue; }
    out += (b < 0x80 ? String.fromCharCode(b) : ANSEL_CHARS[b] || '\ufffd') + accents; accents = '';
  }
  return out.normalize('NFC');
}

export function decode(buffer) {
  const b = new Uint8Array(buffer);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  if (b[0] === 0x30 && b[1] === 0 && b[2] === 0x20) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0 && b[1] === 0x30 && b[2] === 0) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { /* an older encoding */ }
  const head = new TextDecoder('windows-1252').decode(b.subarray(0, 4000));
  const charset = (/^\s*1\s+CHAR\s+(\S+)/m.exec(head) || [])[1] || '';
  return /ansel/i.test(charset) ? fromAnsel(b) : new TextDecoder('windows-1252').decode(b);
}

/* ---------- text to lines and back ---------- */
const LINE = /^\s*(\d{1,2})[ \t]+(?:(@[^@\s][^@]*@)[ \t]+)?([A-Za-z0-9_]+)(?: (.*))?$/;

export class NotGedcom extends Error {}

export function parse(text) {
  text = text.replace(/^\ufeff/, '');
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const roots = [], stack = [];
  for (const raw of text.split(/\r\n|\n|\r/)) {
    const m = LINE.exec(raw);
    if (!m) { // a stray line: some programs break long notes without a tag. Keep it with the line above.
      if (raw.trim() && stack.length) (stack[stack.length - 1].stray ||= []).push(raw);
      continue;
    }
    const level = Math.min(+m[1], stack.length);
    const line = { raw, level, xref: m[2] || '', tag: m[3].toUpperCase(), value: m[4] ?? '', kids: [] };
    stack.length = level;
    (level ? stack[level - 1].kids : roots).push(line);
    stack.push(line);
  }
  if (!roots.length || roots[0].tag !== 'HEAD') throw new NotGedcom('This isn’t a .ged family tree file');
  return { roots, eol };
}

const write = (l) => l.raw ?? `${l.level} ${l.xref ? l.xref + ' ' : ''}${l.tag}${l.value !== '' ? ' ' + l.value : ''}`;
export function serialize(doc) {
  const out = [];
  const walk = (l) => { out.push(write(l)); if (l.stray) out.push(...l.stray); l.kids.forEach(walk); };
  // Always saved as UTF-8, so the header has to say so.
  const head = doc.roots[0], charset = head.kids.find((k) => k.tag === 'CHAR');
  if (charset && !/^utf-?8$/i.test(charset.value)) { set(charset, 'UTF-8'); charset.kids = []; }
  doc.roots.forEach(walk);
  return out.join(doc.eol) + doc.eol;
}

const make = (level, tag, value = '', xref = '') => ({ level, xref, tag, value, kids: [] });
const set = (line, value) => { if (line.value !== value) { line.value = value; delete line.raw; } };
const all = (rec, tag) => rec.kids.filter((k) => k.tag === tag);
const record = (doc, id, tag) => doc.roots.find((r) => r.xref === id && r.tag === tag);
const clean = (s) => (s || '').replace(/[/@\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------- names ---------- */
// "Boon Teck /Lim/" or "/Lim/ Boon Teck": the order in the file is the order shown.
function readName(indi) {
  const line = all(indi, 'NAME')[0];
  if (!line) return { given: '', surname: '', surnameFirst: false, suffix: '' };
  const m = /^([^/]*)\/([^/]*)\/?(.*)$/.exec(line.value), tidy = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const sub = (tag) => tidy((all(line, tag)[0] || {}).value);
  if (!m) {
    const surname = sub('SURN'), whole = tidy(line.value);
    if (surname && whole.endsWith(' ' + surname)) return { given: whole.slice(0, -surname.length - 1), surname, surnameFirst: false, suffix: '' };
    if (surname && whole.startsWith(surname + ' ')) return { given: whole.slice(surname.length + 1), surname, surnameFirst: true, suffix: '' };
    return { given: whole || sub('GIVN'), surname: whole ? '' : surname, surnameFirst: false, suffix: '' };
  }
  const before = tidy(m[1]), after = tidy(m[3]), surname = tidy(m[2]);
  if (!before && after && surname) return { given: after, surname, surnameFirst: true, suffix: '' };
  return { given: before, surname, surnameFirst: false, suffix: after };
}
function writeName(indi, { given, surname, surnameFirst }) {
  const old = readName(indi), g = clean(given), s = clean(surname);
  if (all(indi, 'NAME').length && old.given === g && old.surname === s && (old.surnameFirst === !!surnameFirst || !g || !s)) return;
  const value = !s ? g : !g ? `/${s}/` : surnameFirst ? `/${s}/ ${g}` : `${g} /${s}/${old.suffix ? ' ' + old.suffix : ''}`;
  let line = all(indi, 'NAME')[0];
  if (!line) { line = make(1, 'NAME'); indi.kids.unshift(line); }
  set(line, value); delete line.stray;
  // Some programs repeat the name in parts. Keep the parts telling the same story.
  [['GIVN', g], ['SURN', s]].forEach(([tag, v]) => { const sub = all(line, tag)[0]; if (sub) { if (v) set(sub, v); else line.kids = line.kids.filter((k) => k !== sub); } });
}
export const fullName = (p) => ((p.surnameFirst ? [p.surname, p.given] : [p.given, p.surname, p.suffix]).filter(Boolean).join(' ') || 'No name');
export const shortName = (p) => p.given || p.surname || 'No name';

/* ---------- lines to people and families ---------- */
export function read(doc) {
  const people = new Map(), fams = new Map();
  doc.roots.forEach((r) => {
    if (r.tag === 'INDI' && r.xref) people.set(r.xref, { id: r.xref, ...readName(r), sex: ((all(r, 'SEX')[0] || {}).value || '').trim().toUpperCase() });
  });
  doc.roots.forEach((r) => {
    if (r.tag !== 'FAM' || !r.xref) return;
    const pick = (test) => [...new Set(r.kids.filter((k) => test(k.tag)).map((k) => k.value.trim()))].filter((id) => people.has(id));
    fams.set(r.xref, { id: r.xref, parents: pick((t) => t === 'HUSB' || t === 'WIFE').slice(0, 2), kids: pick((t) => t === 'CHIL') });
  });
  // Some files only point one way, from the person to the family.
  doc.roots.forEach((r) => {
    if (!people.has(r.xref)) return;
    all(r, 'FAMC').forEach((k) => { const f = fams.get(k.value.trim()); if (f && !f.kids.includes(r.xref) && !f.parents.includes(r.xref)) f.kids.push(r.xref); });
    all(r, 'FAMS').forEach((k) => { const f = fams.get(k.value.trim()); if (f && !f.parents.includes(r.xref) && f.parents.length < 2 && !f.kids.includes(r.xref)) f.parents.push(r.xref); });
  });
  fams.forEach((f) => { f.kids = f.kids.filter((k) => !f.parents.includes(k)); });
  return { people, fams: [...fams.values()].filter((f) => f.parents.length + f.kids.length > 1) };
}

/* ---------- edits ----------
   Each edit is plain data that names people by id. That way an edit can be kept until it has
   been saved, and replayed on top of a newer copy if someone else changed the file meanwhile. */
export const newId = (letter) => {
  const n = crypto.getRandomValues(new Uint32Array(2));
  return `@${letter}${(n[0].toString(36) + n[1].toString(36)).toUpperCase().slice(0, 11)}@`;
};
export const ROLES = ['parent', 'partner', 'sibling', 'child'];

// Where a new relative would go: an existing family with room, or a new one.
export function placeFor(tree, id, role) {
  const own = tree.fams.filter((f) => f.parents.includes(id)), from = tree.fams.find((f) => f.kids.includes(id));
  if (role === 'child') return own[0] ? { fam: own[0].id } : {};
  if (role === 'partner') { const f = own.find((x) => x.parents.length < 2); return f ? { fam: f.id } : {}; }
  if (role === 'parent') return from ? (from.parents.length < 2 ? { fam: from.id } : null) : {};
  if (role === 'sibling') return from ? { fam: from.id } : null;
  return null;
}

function link(doc, fam, id, as) {
  const person = record(doc, id, 'INDI'), child = as === 'CHIL'; if (!person) return;
  const at = fam.kids.reduce((n, k, i) => (['HUSB', 'WIFE', ...(child ? ['CHIL'] : [])].includes(k.tag) ? i + 1 : n), 0);
  fam.kids.splice(at, 0, make(1, as, id));
  const back = child ? 'FAMC' : 'FAMS';
  if (!all(person, back).some((k) => k.value.trim() === fam.xref)) person.kids.push(make(1, back, fam.xref));
}
function addRecord(doc, rec) { const end = doc.roots.findIndex((r) => r.tag === 'TRLR'); doc.roots.splice(end < 0 ? doc.roots.length : end, 0, rec); return rec; }
function slot(doc, fam, id) { // HUSB or WIFE: by sex where the file says, otherwise whichever is free
  const sex = ((all(record(doc, id, 'INDI') || { kids: [] }, 'SEX')[0] || {}).value || '').trim().toUpperCase();
  const free = ['HUSB', 'WIFE'].filter((t) => !all(fam, t).length), want = sex === 'F' ? 'WIFE' : 'HUSB';
  return free.includes(want) ? want : free[0] || want;
}

// Returns false when the person it is about is no longer in the file.
export function apply(doc, op) {
  if (op.type === 'add') {
    const near = record(doc, op.to, 'INDI'); if (!near) return false;
    if (record(doc, op.id, 'INDI')) return true;
    const place = placeFor(read(doc), op.to, op.role); if (!place) return false;
    const indi = addRecord(doc, make(0, 'INDI', '', op.id)); writeName(indi, op.name);
    let fam = place.fam && record(doc, place.fam, 'FAM');
    if (!fam) {
      fam = addRecord(doc, make(0, 'FAM', '', op.fam));
      if (op.role === 'parent') link(doc, fam, op.to, 'CHIL'); else link(doc, fam, op.to, slot(doc, fam, op.to));
    }
    link(doc, fam, op.id, op.role === 'child' || op.role === 'sibling' ? 'CHIL' : slot(doc, fam, op.id));
    return true;
  }
  const indi = record(doc, op.id, 'INDI'); if (!indi) return op.type === 'remove'; // already gone is as good as removed
  if (op.type === 'rename') { writeName(indi, op.name); return true; }
  if (op.type === 'remove') {
    doc.roots = doc.roots.filter((r) => r !== indi);
    const gone = new Set([op.id]);
    const drop = (l) => { l.kids = l.kids.filter((k) => !gone.has(k.value.trim())); l.kids.forEach(drop); };
    doc.roots.forEach(drop);
    // A family with one person left and nothing else recorded in it says nothing any more.
    const empty = doc.roots.filter((r) => r.tag === 'FAM' && r.kids.filter((k) => ['HUSB', 'WIFE', 'CHIL'].includes(k.tag)).length < 2 && r.kids.every((k) => ['HUSB', 'WIFE', 'CHIL', 'CHAN'].includes(k.tag)));
    if (empty.length) { gone.clear(); empty.forEach((r) => gone.add(r.xref)); doc.roots = doc.roots.filter((r) => !empty.includes(r)); doc.roots.forEach(drop); }
    return true;
  }
  throw new Error('Unknown edit ' + op.type);
}

export function blank(name, id = newId('I')) {
  const doc = parse(['0 HEAD', '1 SOUR FAMILY_TREE', '2 NAME Family tree', '1 SUBM @U1@', '1 GEDC', '2 VERS 5.5.1', '2 FORM LINEAGE-LINKED', '1 CHAR UTF-8', '0 @U1@ SUBM', '1 NAME Family tree', '0 TRLR'].join('\n'));
  writeName(addRecord(doc, make(0, 'INDI', '', id)), name);
  return { doc, id };
}
