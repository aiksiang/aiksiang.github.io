// Taking an edit back.
//
// What an edit did is noted as the text of each record it touched, before and after. Undoing puts
// back only those parts, so data the app never shows returns too, and anything someone else has
// changed meanwhile stays. Like other edits it is plain data, and can be replayed on a newer copy.
import { parse, apply, recordText } from './ged.js';

const LINKS = ['HUSB', 'WIFE', 'CHIL', 'FAMC', 'FAMS'], isLink = (k) => LINKS.includes(k.tag);
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const revive = (text) => parse('0 HEAD\n' + text).roots[1];
const texts = (rec, tag) => rec.kids.filter((k) => k.tag === tag).map(recordText);
const matches = (link) => (k) => k.tag === link.tag && k.value.trim() === link.value.trim();

export const snapshot = (doc) => new Map(doc.roots.map((r) => [r, recordText(r)]));
export function changesBetween(before, after) { // `next` is the record it came after, so it can go back in its place
  const out = []; let next = '';
  before.forEach((was, r) => { const now = after.get(r) ?? null; if (now !== was) out.push({ tag: r.tag, xref: r.xref, was, now, next }); if (r.xref) next = r.xref; });
  after.forEach((now, r) => { if (!before.has(r)) out.push({ tag: r.tag, xref: r.xref, was: null, now }); });
  return out;
}

function find(doc, c) { // a record without an id can only be known by what it says
  const like = doc.roots.filter((r) => r.tag === c.tag && r.xref === c.xref), exact = like.find((r) => recordText(r) === (c.now ?? c.was));
  return exact || (c.xref ? like[0] : like.find((r) => recordText(r) === c.was));
}
function putBack(kids, line, order) { // after whatever it used to follow
  const seen = order.slice(0, order.findIndex((k) => k === line)).map(recordText).reverse(); let at = 0;
  for (const text of seen) { const i = kids.findIndex((k) => recordText(k) === text); if (i >= 0) { at = i + 1; break; } }
  kids.splice(at, 0, line);
}
// The record's lines with this edit taken out, or null when someone else has changed the same part.
function without(rec, was, now, gone) {
  let kids = [...rec.kids];
  for (const tag of new Set([...was.kids, ...now.kids].map((k) => k.tag))) {
    const old = texts(was, tag), made = texts(now, tag), here = texts(rec, tag); if (LINKS.includes(tag) || same(old, made) || same(here, old)) continue;
    if (!same(here, made)) return null;
    kids = kids.filter((k) => k.tag !== tag); was.kids.filter((k) => k.tag === tag).forEach((k) => putBack(kids, k, was.kids));
  }
  now.kids.filter(isLink).forEach((l) => { if (!was.kids.some(matches(l))) kids = kids.filter((k) => !matches(l)(k)); });
  was.kids.filter(isLink).forEach((l) => { if (!now.kids.some(matches(l)) && !kids.some(matches(l)) && !gone.has(l.value.trim())) putBack(kids, l, was.kids); });
  const parents = (list) => list.filter((k) => k.tag === 'HUSB' || k.tag === 'WIFE').length;
  return rec.tag === 'FAM' && parents(kids) > Math.max(2, parents(was.kids), parents(rec.kids)) ? null : kids; // their place has been taken
}

function restore(doc, changes) { // all of it or nothing
  const found = changes.map((c) => ({ ...c, rec: find(doc, c) })), gone = new Set(), steps = [];
  for (const c of found) if (c.was !== null && c.now !== null && !c.rec) { // removed by someone else since
    const was = revive(c.was), now = revive(c.now), other = (r) => r.kids.filter((k) => !isLink(k)).map(recordText);
    if (!same(other(was), other(now))) return false; gone.add(c.xref);
  }
  for (const { rec, was, now, next } of found) {
    const text = rec && recordText(rec);
    if (was === null) { if (!rec) continue; if (text !== now) return false; steps.push(() => { doc.roots = doc.roots.filter((r) => r !== rec); }); continue; }
    if (now !== null && !rec) continue;
    if (rec && text === was) continue;
    const old = revive(was);
    if (now === null) {
      if (rec) return false; old.kids = old.kids.filter((k) => !isLink(k) || !gone.has(k.value.trim()));
      steps.push(() => { const before = next ? doc.roots.findIndex((r) => r.xref === next) : 0, end = doc.roots.findIndex((r) => r.tag === 'TRLR'); doc.roots.splice(before >= 0 ? before + 1 : end < 0 ? doc.roots.length : end, 0, old); });
      continue;
    }
    const kids = text === now && !gone.size ? old.kids : without(rec, old, revive(now), gone); if (!kids) return false;
    steps.push(() => { rec.kids = kids; });
  }
  steps.forEach((f) => f()); return true;
}

// Returns false, changing nothing, when someone else has changed the same thing since.
export function undo(doc, { changes }) {
  if (restore(doc, changes)) return true;
  const added = changes.find((c) => c.tag === 'INDI' && c.was === null); if (!added) return false;
  // Someone else has built on the family they were added to. Take out just the person, if nobody has touched them.
  const rec = find(doc, added); return !rec || (recordText(rec) === added.now && apply(doc, { type: 'remove', id: added.xref }));
}
