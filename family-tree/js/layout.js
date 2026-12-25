// Where everyone goes. Generations are rows; couples sit side by side with their children below.
//
// The tree is laid out from the ancestor with the most descendants downwards. Families that join through a
// partner are then added around it, each in the nearest free space. People who aren't
// connected to them at all follow to the right, and anyone with no relatives goes underneath.
import { index } from './relate.js';

export const CELL = 104, PAIR = 28, GAP = 22, COUSIN = 40, ROW = 80, LANE = 10, STEM = 28, NEAR = 16;

// Far past any real family. Beyond these a broken or hostile file could freeze or crash the page.
const MOST = 10000, DEEPEST = 500;
export class TooBig extends Error { constructor() { super('That tree is too big to open here'); this.kind = 'big'; } }

export function layout(tree, { size = () => ({ w: CELL, h: CELL }) } = {}) {
  if (tree.people.size > MOST || tree.fams.length > MOST) throw new TooBig();
  const ix = index(tree), at = new Map(), taken = new Set(), done = new Set(), side = new Map();
  const famsOf = (id) => ix.famsOf.get(id) || [], from = (id) => (ix.from.get(id) || [])[0];
  const w = (id) => size(id).w;

  /* ---------- blocks: a couple and everything below them, with its outline row by row ---------- */
  const widen = (ext, r, a, b) => { const e = ext.get(r); if (e) { e[0] = Math.min(e[0], a); e[1] = Math.max(e[1], b); } else ext.set(r, [a, b]); };
  function beside(blocks) { // packs blocks left to right, as close as their outlines allow
    const items = [], ext = new Map(), mids = [];
    blocks.forEach((b) => {
      let dx = 0;
      if (items.length) { dx = -Infinity; b.ext.forEach(([a], r) => { const e = ext.get(r); if (e) dx = Math.max(dx, e[1] - a + (r === 0 ? GAP : COUSIN)); }); }
      b.items.forEach((i) => items.push({ ...i, x: i.x + dx })); b.ext.forEach(([a, c], r) => widen(ext, r, a + dx, c + dx)); mids.push(b.mid + dx);
    });
    return { items, ext, mids };
  }
  const row = (kids, deep) => beside(kids.map((k, i) => build(k, i === 0 && kids.length > 1, deep)));
  function build(p, first = false, deep = 0) { // p must already be in `taken`; `first` is the leftmost of several siblings
    if (deep > DEEPEST) throw new TooBig();
    const mates = [], mine = famsOf(p).filter((f) => !done.has(f.id));
    mine.forEach((f) => { done.add(f.id); const q = f.parents.find((x) => x !== p); if (q && !taken.has(q)) { taken.add(q); mates.push([q, f]); } });
    // Two partners or more: the first goes on the left, so each couple has its own space between them.
    // One partner goes on the right, or on the left of a first child when their own parents are here too:
    // that side is free for their family, and the two families' lines don't cross.
    const left = mates.length > 1 || (first && mates.length && from(mates[0][0])) ? [mates[0][0]] : [], members = [...left, p, ...mates.map((m) => m[0]).filter((q) => !left.includes(q))];
    const items = [], ext = new Map(); let x = 0;
    members.forEach((i) => { items.push({ id: i, x, r: 0 }); x += w(i) + PAIR; });
    x -= PAIR; widen(ext, 0, 0, x);
    const px = items.find((i) => i.id === p).x, mid = px + w(p) / 2;
    const kids = mine.flatMap((f) => f.kids.filter((k) => !taken.has(k) && taken.add(k)));
    if (kids.length) {
      const g = row(kids, deep + 1), centre = mates.length === 1 ? (left.length ? px - PAIR / 2 : px + w(p) + PAIR / 2) : mates.length ? x / 2 : mid, dx = centre - (g.mids[0] + g.mids[g.mids.length - 1]) / 2;
      g.items.forEach((i) => items.push({ id: i.id, x: i.x + dx, r: i.r + 1 })); g.ext.forEach(([a, b], r) => widen(ext, r + 1, a + dx, b + dx));
    }
    return { items, ext, mid };
  }

  /* ---------- placing blocks: as near as possible to where they'd like to be, never overlapping ---------- */
  const used = new Map(); let edge = 0; // how far right anything reaches
  function place(block, want, row, gap = COUSIN, wantLeft = want) {
    const slide = (dir) => {
      let x = dir > 0 ? want : wantLeft;
      for (let moved = true; moved;) {
        moved = false;
        block.ext.forEach(([a, b], r) => (used.get(row + r) || []).forEach(([c, d]) => {
          if (x + a < d + gap - 0.01 && x + b > c - gap + 0.01) { x = dir > 0 ? d + gap - a : c - gap - b; moved = true; }
        }));
      }
      return x;
    };
    const right = slide(1), left = slide(-1), x = Math.abs(right - want) <= Math.abs(left - wantLeft) ? right : left;
    block.items.forEach((i) => at.set(i.id, { x: x + i.x, row: row + i.r, ...size(i.id) }));
    block.ext.forEach(([a, b], r) => { if (!used.has(row + r)) used.set(row + r, []); used.get(row + r).push([x + a, x + b]); edge = Math.max(edge, x + b); });
  }
  const mid = (id) => at.get(id).x + at.get(id).w / 2;
  const middle = (ids) => { const m = ids.map(mid); return (Math.min(...m) + Math.max(...m)) / 2; };
  const single = (ids) => { const items = [], ext = new Map(); let x = 0; ids.forEach((id) => { items.push({ id, x, r: 0 }); x += w(id) + PAIR; }); widen(ext, 0, 0, x - PAIR); return { items, ext, w: x - PAIR }; };
  function join(f) { // a family that touches the tree but isn't fully on it yet
    done.add(f.id);
    const here = f.parents.filter((p) => at.has(p)), kids = f.kids.filter((k) => at.has(k)), level = here.length ? at.get(here[0]).row : Math.min(...kids.map((k) => at.get(k).row)) - 1;
    const rest = f.kids.filter((k) => !taken.has(k)); rest.forEach((k) => taken.add(k));
    if (kids.length) rest.forEach((k) => { const b = build(k), last = Math.max(...f.kids.filter((i) => at.has(i)).map((i) => at.get(i).x + at.get(i).w)); place(b, last + GAP - b.ext.get(0)[0], level + 1); });
    else if (rest.length) { const g = row(rest); place(g, middle(here) - (g.mids[0] + g.mids[g.mids.length - 1]) / 2, level + 1); }
    const missing = f.parents.filter((p) => !taken.has(p)); if (!missing.length) return;
    missing.forEach((p) => taken.add(p));
    // Bring their other partners along, so every couple stands together. Those children follow in a later turn.
    const others = (p) => famsOf(p).filter((g) => g !== f).flatMap((g) => g.parents).filter((q) => !taken.has(q) && taken.add(q));
    const left = missing.length > 1 ? others(missing[0]).reverse() : [], right = others(missing[missing.length - 1]);
    const b = single([...left, ...missing, ...right]), below = f.kids.filter((k) => at.has(k)), x = (id) => b.items.find((i) => i.id === id).x;
    if (here.length) { const h = at.get(here[0]), alone = !right.length; place(b, h.x + h.w + PAIR, level, PAIR, alone ? h.x - PAIR - b.w : -1e9); }
    else place(b, (below.length ? middle(below) : 0) - (x(missing[0]) + x(missing[missing.length - 1]) + w(missing[missing.length - 1])) / 2, level);
  }

  /* ---------- everyone ---------- */
  const count = new Map(); // descendants, roughly: enough to tell a founder from a leaf
  const below = (id, path = new Set()) => { if (count.has(id)) return count.get(id); if (path.has(id)) return 0; if (path.size > DEEPEST) throw new TooBig(); path.add(id); let n = 0; famsOf(id).forEach((f) => f.kids.forEach((k) => { n += 1 + below(k, path); })); path.delete(id); count.set(id, n); return n; };
  const founder = (id) => { const seen = new Set([id]); for (;;) { const f = from(id), up = f && (f.parents.find((p) => !seen.has(p) && from(p)) || f.parents.find((p) => !seen.has(p))); if (!up) return id; seen.add(up); id = up; } };
  const ids = [...tree.people.keys()], linked = ids.filter((i) => famsOf(i).length || from(i)), alone = ids.filter((i) => !famsOf(i).length && !from(i));
  const orphanSibs = (f) => !f.parents.length;
  function component(id) {
    const top = founder(id), f = from(top);
    taken.add(top);
    const right = edge, b = build(top), start = Math.min(...[...b.ext.values()].map((e) => e[0]));
    place(b, at.size ? right + COUSIN * 3 - start : 0, 0);
    if (f && orphanSibs(f) && !done.has(f.id)) join(f);
    for (let again = true; again;) { again = false; for (const g of tree.fams) if (!done.has(g.id) && (g.parents.some((p) => at.has(p)) || g.kids.some((k) => at.has(k)))) { join(g); again = true; } }
  }
  linked.map((i) => [i, below(i)]).sort((a, b) => b[1] - a[1]).forEach(([i]) => { if (!at.has(i)) component(i); });

  /* ---------- rows to heights ---------- */
  const rowsOf = () => [...new Set([...at.values()].map((a) => a.row))].sort((a, b) => a - b);
  const base = rowsOf(), lastRow = base.length ? base[base.length - 1] : -1;
  if (alone.length) {
    const X = [...at.values()], x0 = X.length ? Math.min(...X.map((a) => a.x)) : 0, wide = Math.max(6, X.length ? Math.floor((Math.max(...X.map((a) => a.x + a.w)) - x0) / (CELL + GAP)) : 0, Math.ceil(Math.sqrt(alone.length)));
    let x = x0; alone.forEach((id, i) => { if (i % wide === 0) x = x0; at.set(id, { x, row: lastRow + 1 + Math.floor(i / wide), ...size(id) }); x += w(id) + GAP; });
  }

  // Lines between generations. Where two families' lines would run over each other, each gets its own height.
  const lanes = new Map(), laneOf = new Map(), spans = new Map();
  const links = tree.fams.filter((f) => f.parents.some((p) => at.has(p)) || (!f.parents.length && f.kids.filter((k) => at.has(k)).length > 1)).map((f) => {
    const ps = f.parents.filter((p) => at.has(p)), kids = f.kids.filter((k) => at.has(k)), l = { fam: f, kids, mode: 'one', stem: ps[0] || null, other: null };
    if (ps.length === 2) {
      const [a, b] = at.get(ps[0]).x < at.get(ps[1]).x ? ps : [ps[1], ps[0]], A = at.get(a), B = at.get(b);
      if (A.row === B.row && Math.abs(A.x + A.w + PAIR - B.x) < 1) Object.assign(l, { mode: 'pair', stem: a, other: b });
      else { const near = kids.length ? middle(kids) : mid(a), s = Math.abs(mid(a) - near) <= Math.abs(mid(b) - near) ? a : b; Object.assign(l, { mode: 'apart', stem: s, other: s === a ? b : a }); }
    }
    return l;
  });
  const stemX = (l) => { if (!l.stem) return middle(l.kids); const a = at.get(l.stem); return l.mode === 'pair' ? a.x + a.w + PAIR / 2 : a.x + a.w / 2; };
  links.filter((l) => l.kids.length).forEach((l) => {
    const r = Math.min(...l.kids.map((k) => at.get(k).row)), xs = [stemX(l), ...l.kids.map(mid)]; spans.set(l.fam.id, [r, Math.min(...xs) - 16, Math.max(...xs) + 16]);
  });
  // A child right below where another couple's line comes down would look like theirs. That couple's line
  // has to turn off first, so it goes in a higher lane than the child's own family.
  const slotOf = (r, x) => `${r} ${Math.round(x / NEAR)}`, drops = new Map(), under = new Map();
  links.forEach((l) => { const s = spans.get(l.fam.id); if (s) l.kids.forEach((k) => { const key = slotOf(s[0], mid(k)); (drops.get(key) || drops.set(key, []).get(key)).push([mid(k), l.fam.id]); }); });
  links.forEach((l) => { const s = spans.get(l.fam.id); if (s) { const x = stemX(l); under.set(l.fam.id, [-NEAR, 0, NEAR].flatMap((d) => drops.get(slotOf(s[0], x + d)) || []).filter(([kx, id]) => id !== l.fam.id && Math.abs(kx - x) < NEAR).map(([, id]) => id)); } });
  const laid = new Set(), lay = (id) => {
    if (laid.has(id)) return; laid.add(id); under.get(id).forEach(lay);
    const [r, a, b] = spans.get(id); if (!lanes.has(r)) lanes.set(r, []); const L = lanes.get(r); let i = Math.max(0, ...under.get(id).map((k) => (laneOf.get(k) ?? -1) + 1));
    while (L[i] && L[i].some(([c, d]) => a < d && b > c)) i++;
    (L[i] ||= []).push([a, b]); laneOf.set(id, i);
  };
  [...spans].sort((a, b) => (a[1][2] - a[1][1]) - (b[1][2] - b[1][1])).forEach(([id]) => lay(id));

  const rows = rowsOf(), y = new Map(), extra = new Map(); let top = 0;
  rows.forEach((r, i) => { const more = Math.max(0, (lanes.get(r) || []).length - 1) * LANE; extra.set(r, more); if (i) top += more; y.set(r, top); top += Math.max(...[...at.values()].filter((a) => a.row === r).map((a) => a.h)) + ROW; });
  at.forEach((a) => { a.y = y.get(a.row); });
  links.forEach((l) => { const s = spans.get(l.fam.id); l.lane = laneOf.get(l.fam.id) || 0; l.rise = s ? ROW + extra.get(s[0]) : ROW; });
  const A = [...at.values()], box = A.length ? { x0: Math.min(...A.map((a) => a.x)), y0: 0, x1: Math.max(...A.map((a) => a.x + a.w)), y1: Math.max(...A.map((a) => a.y + a.h)) } : { x0: 0, y0: 0, x1: 1, y1: 1 };
  return { at, links, box, rows: rows.length };
}

/* ---------- lines as SVG paths, from wherever the circles are right now ---------- */
const n = (v) => Math.round(v * 10) / 10, HALF = CELL / 2;
export function couplePath(l, pos) {
  if (!l.other) return '';
  const a = pos(l.stem), b = pos(l.other); if (!a || !b) return '';
  if (l.mode === 'pair') return `M${n(a.x + a.w)} ${n(a.y + HALF)}H${n(b.x)}`;
  const ax = a.x + a.w / 2, bx = b.x + b.w / 2;
  if (Math.abs(a.y - b.y) < 1) { const d = Math.sign(bx - ax), x1 = ax + d * 20, x2 = bx - d * 20, t = a.y - 14; return `M${n(x1)} ${n(a.y + 6)}V${n(t + 8)}Q${n(x1)} ${n(t)} ${n(x1 + d * 8)} ${n(t)}H${n(x2 - d * 8)}Q${n(x2)} ${n(t)} ${n(x2)} ${n(t + 8)}V${n(b.y + 6)}`; }
  const m = (a.y + b.y) / 2 + HALF; return `M${n(ax)} ${n(a.y + HALF)}C${n(ax)} ${n(m)} ${n(bx)} ${n(m)} ${n(bx)} ${n(b.y + HALF)}`;
}
export function stem(l, pos) { // where a couple's line to their children starts
  if (!l.stem) { const xs = l.kids.map((k) => pos(k)).map((p) => p.x + p.w / 2), t = Math.min(...l.kids.map((k) => pos(k).y)); return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: t - STEM - l.lane * LANE }; }
  const a = pos(l.stem), b = l.mode === 'pair' && pos(l.other);
  return b ? { x: (a.x + a.w + b.x) / 2, y: Math.min(a.y, b.y) + HALF } : { x: a.x + a.w / 2, y: a.y + a.h };
}
export function childPath(l, k, pos) {
  const s = stem(l, pos), c = pos(k), cx = c.x + c.w / 2, dx = cx - s.x, top = Math.min(...l.kids.map((i) => pos(i).y)), bus = top - STEM - l.lane * LANE;
  if (Math.abs(dx) < 1) return `M${n(s.x)} ${n(s.y)}V${n(c.y)}`;
  const r = Math.min(12, Math.abs(dx) / 2), d = Math.sign(dx), r1 = l.stem ? r : 0;
  return `M${n(s.x)} ${n(l.stem ? s.y : bus)}${r1 ? `V${n(bus - r)}Q${n(s.x)} ${n(bus)} ${n(s.x + d * r)} ${n(bus)}` : ''}H${n(cx - d * r)}Q${n(cx)} ${n(bus)} ${n(cx)} ${n(bus + r)}V${n(c.y)}`;
}
