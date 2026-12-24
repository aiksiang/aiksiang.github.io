// Who is who: how two people in the tree are related, in words.
export function index(tree) {
  const parentsOf = new Map(), famsOf = new Map(), from = new Map();
  const push = (m, k, v) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
  tree.fams.forEach((f) => { f.parents.forEach((p) => push(famsOf, p, f)); f.kids.forEach((k) => { push(from, k, f); f.parents.forEach((p) => push(parentsOf, k, p)); }); });
  return { famsOf, from, parentsOf };
}

export function kin(ix, id) {
  const from = ix.from.get(id) || [], own = ix.famsOf.get(id) || [], uniq = (a) => [...new Set(a)].filter((x) => x !== id);
  return { parents: uniq(from.flatMap((f) => f.parents)), partners: uniq(own.flatMap((f) => f.parents)), siblings: uniq(from.flatMap((f) => f.kids)), children: uniq(own.flatMap((f) => f.kids)) };
}

function forebears(ix, id) {
  const out = new Map([[id, 0]]), queue = [id];
  for (const i of queue) (ix.parentsOf.get(i) || []).forEach((p) => { if (!out.has(p)) { out.set(p, out.get(i) + 1); queue.push(p); } });
  return out;
}

// "grandmother" where the file records a sex, "grandparent" where it doesn't.
function blood(tree, ix, me, id) {
  const a = forebears(ix, me), b = forebears(ix, id), sex = (tree.people.get(id) || {}).sex, say = (m, f, n) => (sex === 'M' ? m : sex === 'F' ? f : n);
  let up = Infinity, down = Infinity;
  a.forEach((v, k) => { if (b.has(k) && v + b.get(k) < up + down) { up = v; down = b.get(k); } });
  if (up === Infinity) return '';
  const great = (n) => (n <= 0 ? '' : n === 1 ? 'great-' : `${n}× great-`);
  if (down === 0) return up === 1 ? say('father', 'mother', 'parent') : great(up - 2) + say('grandfather', 'grandmother', 'grandparent');
  if (up === 0) return down === 1 ? say('son', 'daughter', 'child') : great(down - 2) + say('grandson', 'granddaughter', 'grandchild');
  if (up === 1 && down === 1) return say('brother', 'sister', 'sibling');
  if (down === 1) { const g = great(up - 2); return say(g + 'uncle', g + 'aunt', `${g}aunt or ${g}uncle`); }
  if (up === 1) { const g = great(down - 2); return say(g + 'nephew', g + 'niece', `${g}niece or ${g}nephew`); }
  const n = Math.min(up, down) - 1, off = Math.abs(up - down), word = ['', 'first', 'second', 'third', 'fourth', 'fifth'][n] || `${n}th`;
  return `${word} cousin${off === 0 ? '' : off === 1 ? ' once removed' : off === 2 ? ' twice removed' : ` ${off} times removed`}`;
}

export function relation(tree, ix, me, id) {
  if (!me || !tree.people.has(me)) return '';
  if (id === me) return 'You';
  const direct = blood(tree, ix, me, id); if (direct) return 'Your ' + direct;
  const mine = kin(ix, me).partners; if (mine.includes(id)) return 'Your partner';
  const name = (i) => { const p = tree.people.get(i); return p.given || p.surname || 'Someone'; };
  for (const q of kin(ix, id).partners) if (blood(tree, ix, me, q)) return `${name(q)}’s partner`;
  for (const m of mine) { const r = blood(tree, ix, m, id); if (r) return `${name(m)}’s ${r}`; }
  return '';
}
