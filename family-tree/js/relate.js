// Who is who: each person's parents, partners, siblings and children.
export function index(tree) {
  const famsOf = new Map(), from = new Map();
  const push = (m, k, v) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
  tree.fams.forEach((f) => { f.parents.forEach((p) => push(famsOf, p, f)); f.kids.forEach((k) => { push(from, k, f); }); });
  return { famsOf, from };
}

export function kin(ix, id) {
  const from = ix.from.get(id) || [], own = ix.famsOf.get(id) || [], uniq = (a) => [...new Set(a)].filter((x) => x !== id);
  return { parents: uniq(from.flatMap((f) => f.parents)), partners: uniq(own.flatMap((f) => f.parents)), siblings: uniq(from.flatMap((f) => f.kids)), children: uniq(own.flatMap((f) => f.kids)) };
}
