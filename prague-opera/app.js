import * as THREE from './three.module.min.js';

{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(n).toLocaleString('en-US').replace(/,/g, ' ');

/* ------------------------------------------------------------------
   Auditorium model (metres). Stage faces +z; audience sits at z > 0.
   x < 0 is the audience's left. The horseshoe "parapet line" runs
   straight along x = ±W, then curves round an arc centred at z = ZC.
------------------------------------------------------------------- */
const W = 8.5, ZS = 1.8, ZC = 13, STRAIGHT = ZC - ZS, BOXW = 2.0, STAGE_Y = 1.1;
const LEVELS = [
  { id: 'L1', floor: 0.9,  n: 10, col: 243, en: 'Parterre boxes', cz: 'Lóže v přízemí', short: 'Parterre' },
  { id: 'L2', floor: 4.3,  n: 9,  col: 182, en: '1st tier boxes', cz: 'Lóže I. pořadí', short: 'Tier 1' },
  { id: 'L3', floor: 7.7,  n: 10, col: 120, en: '2nd tier boxes', cz: 'Lóže II. pořadí', short: 'Tier 2' },
  { id: 'L4', floor: 11.1, n: 6,  col: 55,  en: '3rd tier boxes', cz: 'Lóže III. pořadí', short: 'Tier 3' },
];
const AREAS = {
  ST: { en: 'Stalls', cz: 'Přízemí' },
  BC: { en: '1st tier balcony', cz: 'Balkon I. pořadí' },
  GA: { en: 'Gallery', cz: 'Galerie' },
};
LEVELS.forEach(L => AREAS[L.id] = L);

function pathAt(s, side) {
  if (s <= STRAIGHT) return { x: side * W, z: ZS + s, nx: side, nz: 0, tx: 0, tz: 1 };
  const th = (s - STRAIGHT) / W;
  return { x: side * W * Math.cos(th), z: ZC + W * Math.sin(th), nx: side * Math.cos(th), nz: Math.sin(th), tx: -side * Math.sin(th), tz: Math.cos(th) };
}

const seats = [];
const add = o => { o.i = seats.length; seats.push(o); };

// Stalls
const ST_ROWS = [24, 25, 24, 25, 25, 25, 24, 25, 24, 25, 24, 23, 20, 17, 13, 11, 10, 10];
ST_ROWS.forEach((n, ri) => {
  const r = ri + 1, z0 = 3.2 + ri * 0.92, fy = r <= 5 ? 0 : (r - 5) * 0.1;
  for (let i = 1; i <= n; i++) {
    const off = i - (n + 1) / 2, x = off * 0.53;
    add({ area: 'ST', row: r, num: i, x, z: z0 + x * x * 0.008, floor: fy, ey: fy + 1.15, mx: 540 + off * 20, my: 270 + ri * 23.5, key: 'ST' + r });
  }
});
// Side boxes
LEVELS.forEach(L => [-1, 1].forEach(side => {
  for (let k = 1; k <= L.n; k++) {
    const sc = (k - 0.5) * BOXW, p = pathAt(sc, side);
    const colX = side < 0 ? L.col : 1080 - L.col;
    const mx = colX - side * Math.max(0, k - 6) ** 1.5 * 22, my = 140 + (k - 1) * 62;
    [{ num: 1, ds: -0.42, out: 0.2, e: 1.25, dx: 0, dy: 0 },
     { num: 2, ds: 0.42, out: 0.2, e: 1.25, dx: 0, dy: 19 },
     { num: 3, ds: 0, out: 1.35, e: 1.38, dx: side * 20, dy: 9.5 }].forEach(d => {
      add({ area: L.id, box: k, side, row: k, num: d.num, back: d.num === 3,
        x: p.x + p.tx * d.ds + p.nx * d.out, z: p.z + p.tz * d.ds + p.nz * d.out,
        floor: L.floor, ey: L.floor + d.e, mx: mx + d.dx, my: my + d.dy, key: L.id + side + '_' + k });
    });
  }
}));
// Balcony block (centre of 1st tier)
const BC_ROWS = [11, 12, 13, 15, 16, 14];
BC_ROWS.forEach((n, ri) => {
  const fy = 4.3 + ri * 0.42, z = 19.1 + ri * 0.9;
  for (let i = 1; i <= n; i++) {
    const off = i - (n + 1) / 2;
    add({ area: 'BC', row: ri + 1, num: i, x: off * 0.53, z, floor: fy, ey: fy + 1.15, mx: 540 + off * 20, my: 832 + ri * 22, key: 'BC' + (ri + 1) });
  }
});
// Gallery
const GA_ROWS = [44, 42, 40, 36, 32, 26, 16];
GA_ROWS.forEach((n, ri) => {
  const R = 9.3 + ri * 0.85, fy = 11.1 + ri * 0.5;
  for (let i = 1; i <= n; i++) {
    const off = (n + 1) / 2 - i, th = Math.PI / 2 + off * 0.5 / R;
    const mxo = -off * 19.5;
    add({ area: 'GA', row: ri + 1, num: i, x: R * Math.cos(th), z: ZC + R * Math.sin(th), floor: fy, ey: fy + 1.15,
      mx: 540 + mxo, my: 985 + ri * 22 - (mxo / 430) ** 2 * 70, key: 'GA' + (ri + 1) });
  }
});

/* ---------------- labels, categories ---------------- */
function label(s) {
  const A = AREAS[s.area];
  if (s.area.startsWith('L')) {
    const sd = s.side < 0 ? 'left' : 'right';
    return { en: `${A.en} · Box ${s.box} ${sd} · Seat ${s.num}`, cz: `${A.cz}, lóže ${s.box} ${s.side < 0 ? 'vlevo' : 'vpravo'}, místo ${s.num}`, area: A.en, areaCz: A.cz };
  }
  return { en: `${A.en} · Row ${s.row} · Seat ${s.num}`, cz: `${A.cz}, řada ${s.row}, místo ${s.num}`, area: A.en, areaCz: A.cz };
}
function catOf(s) {
  if (s.area === 'ST') return s.row <= 2 ? 2 : s.row <= 11 ? 1 : s.row <= 15 ? 2 : 3;
  if (s.area === 'BC') return s.row <= 2 ? 1 : s.row <= 4 ? 2 : 3;
  if (s.area === 'GA') return s.row <= 2 ? 4 : s.row <= 5 ? 5 : 6;
  let c = [0, 2, 2, 3, 4][+s.area[1]];
  if (s.back) c++;
  if (s.box <= 2) c++;
  return Math.min(c, 6);
}
seats.forEach(s => { s.cat = catOf(s); s.lab = label(s); });

const PRESETS = { opera: [2290, 1890, 1490, 1090, 790, 650], ballet: [1390, 1190, 990, 790, 590, 490] };
const CAT_COL = ['#f2c14e', '#ec8a5c', '#d4507a', '#9a63c9', '#5b86d6', '#3fb0a5'];

/* ---------------- sightline analysis ---------------- */
const quads = [];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function quad(o, u, v) { quads.push({ o, u, v, n: cross(u, v), uu: dot(u, u), vv: dot(v, v) }); }

// proscenium wall with opening 12 m wide, 8.5 m high above the stage floor
quad([-30, -3, -0.5], [24, 0, 0], [0, 25, 0]);
quad([6, -3, -0.5], [24, 0, 0], [0, 25, 0]);
quad([-6, 9.6, -0.5], [12, 0, 0], [0, 15, 0]);
quad([-10, -3, 0], [20, 0, 0], [0, 3 + STAGE_Y, 0]); // stage lip
[-1, 1].forEach(sd => quad([sd * W, -3, -0.5], [0, 0, 2.3], [0, 20, 0])); // walls beside the proscenium
LEVELS.forEach((L, li) => [-1, 1].forEach(side => {
  const top = li < 3 ? LEVELS[li + 1].floor : L.floor + 2.9;
  for (let k = 1; k <= L.n; k++) {
    const ss = (k - 1) * BOXW, se = k * BOXW, a = pathAt(ss, side), b = pathAt(se, side), m = pathAt((ss + se) / 2, side);
    const y0 = li === 0 ? 0 : L.floor - 0.5;
    quad([a.x, y0, a.z], [b.x - a.x, 0, b.z - a.z], [0, L.floor + 0.85 - y0, 0]); // parapet
    // partitions: low (rail height) for the first 0.6 m behind the parapet, full height further back
    for (const c of k === L.n ? [a, b] : [a]) {
      quad([c.x, L.floor, c.z], [c.nx * 0.6, 0, c.nz * 0.6], [0, 1.0, 0]);
      quad([c.x + c.nx * 0.6, L.floor, c.z + c.nz * 0.6], [c.nx * 1.8, 0, c.nz * 1.8], [0, top - L.floor - 0.3, 0]);
    }
    quad([a.x, top - 0.3, a.z], [b.x - a.x, 0, b.z - a.z], [m.nx * 2.4, 0, m.nz * 2.4]); // ceiling slab
  }
}));
quad([-4.6, 3.8, 18.6], [9.2, 0, 0], [0, 1.4, 0]); // balcony parapet
quad([-4.6, 3.8, 18.6], [9.2, 0, 0], [0, 0, 7]); // balcony underside
for (let d = 20; d < 160; d += 8) { // gallery parapet
  const t0 = d * Math.PI / 180, t1 = (d + 8) * Math.PI / 180, R = 8.95;
  const a = [R * Math.cos(t0), 10.4, ZC + R * Math.sin(t0)], b = [R * Math.cos(t1), 10.4, ZC + R * Math.sin(t1)];
  quad(a, sub(b, a), [0, 1.6, 0]);
}

function hitQuad(o, d) {
  for (const q of quads) {
    const den = dot(q.n, d);
    if (den > -1e-9 && den < 1e-9) continue;
    const t = dot(q.n, sub(q.o, o)) / den;
    if (t <= 1e-3 || t >= 0.999) continue;
    const p = [o[0] + t * d[0] - q.o[0], o[1] + t * d[1] - q.o[1], o[2] + t * d[2] - q.o[2]];
    const a = dot(p, q.u) / q.uu; if (a < 0 || a > 1) continue;
    const b = dot(p, q.v) / q.vv; if (b < 0 || b > 1) continue;
    return true;
  }
  return false;
}
function hitSphere(o, d, c, r) {
  const f = sub(o, c), a = dot(d, d), b = 2 * dot(f, d), cc = dot(f, f) - r * r, disc = b * b - 4 * a * cc;
  if (disc < 0) return false;
  const sq = Math.sqrt(disc), t1 = (-b - sq) / (2 * a), t2 = (-b + sq) / (2 * a);
  return (t1 > 0 && t1 < 1) || (t2 > 0 && t2 < 1);
}
const TARGETS = [];
for (const x of [-5, -2.5, 0, 2.5, 5]) for (const z of [-1.5, -4, -7]) for (const y of [0.25, 1.6]) TARGETS.push([x, STAGE_Y + y, z]);
const FOCUS = [0, 2.4, -4];

function analyse(s) {
  const e = [s.x, s.ey, s.z];
  const toS = sub(FOCUS, e), L = Math.hypot(...toS), dir = toS.map(v => v / L);
  const heads = [];
  for (const o of seats) {
    if (o === s) continue;
    const h = [o.x, o.ey + 0.03, o.z], rel = sub(h, e);
    const dd = dot(rel, rel);
    if (dd > 25 || dot(rel, dir) < 0.15) continue;
    heads.push(h);
  }
  // upper-body points count 65%, feet-level points 35%
  let vs = 0, vh = 0;
  for (const t of TARGETS) {
    const w = (t[1] - STAGE_Y < 1 ? 0.35 : 0.65) / (TARGETS.length / 2);
    const d = sub(t, e);
    if (hitQuad(e, d)) continue;
    vs += w;
    if (!heads.some(h => hitSphere(e, d, h, 0.09))) vh += w;
  }
  s.visS = vs;
  s.vis = vh;
  const hd = Math.hypot(s.x, FOCUS[2] - s.z);
  s.dist = Math.hypot(hd, s.ey - FOCUS[1]);
  s.ang = Math.atan2(Math.abs(s.x), s.z - FOCUS[2]) * 180 / Math.PI;
  s.down = Math.atan2(s.ey - FOCUS[1], hd) * 180 / Math.PI;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function score(s, show) {
  const angS = s.ang <= 15 ? 1 : clamp(1 - (s.ang - 15) / 60 * 0.85, 0.15, 1);
  const d = s.dist;
  const distS = d < 10 ? clamp(0.6 + 0.4 * (d - 6) / 4, 0.4, 1) : d <= 18 ? 1 : clamp(1 - (d - 18) * 0.05, 0.3, 1);
  const [lo, hi] = show === 'ballet' ? [3, 30] : [-3, 22];
  const vertS = s.down < lo ? clamp(1 + (s.down - lo) * 0.05, 0.3, 1) : s.down > hi ? clamp(1 - (s.down - hi) * 0.025, 0.3, 1) : 1;
  return { total: Math.round(100 * (0.4 * s.vis + 0.2 * angS + 0.25 * distS + 0.15 * vertS)), angS, distS, vertS };
}

/* ---------------- state ---------------- */
const KEY = 'statni-opera-seat-finder';
let st = { sel: null, show: 'opera', prices: PRESETS.opera.slice(), custom: false, party: 2, budget: 1600, prio: 'value', color: 'price', sold: [], soldMode: false };
const priceOf = s => st.prices[s.cat - 1];
let soldSet = new Set();
let picks = [], activePick = -1;

function save() {
  st.sold = [...soldSet];
  try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
}
window.claude?.hot?.snapshot?.(() => ({ ...st, sold: [...soldSet] }));

/* ---------------- map ---------------- */
const svg = $('map');
const NS = 'http://www.w3.org/2000/svg';
function buildMap() {
  let h = `<rect x="330" y="52" width="420" height="44" rx="10" fill="#5a2330"/><text x="540" y="80" text-anchor="middle" style="fill:#f7ecdc;font-size:18px">Stage</text>`;
  h += `<rect x="380" y="108" width="320" height="30" rx="15" fill="#2a0b12" stroke="#5a2330"/><text x="540" y="128" text-anchor="middle">Orchestra pit</text>`;
  h += `<text x="540" y="256" text-anchor="middle">Stalls · Přízemí</text>`;
  h += `<text x="540" y="818" text-anchor="middle">1st tier balcony · Balkon</text>`;
  h += `<text x="540" y="1165" text-anchor="middle">Gallery · Galerie</text>`;
  LEVELS.forEach(L => [L.col, 1080 - L.col].forEach(x => h += `<text x="${x}" y="116" text-anchor="middle" style="font-size:12px">${L.short}</text>`));
  h += seats.map(s => `<circle data-i="${s.i}" cx="${s.mx.toFixed(1)}" cy="${s.my.toFixed(1)}" r="8.2"><title>${esc(s.lab.en)}</title></circle>`).join('');
  svg.innerHTML = h;
  svg.querySelectorAll('circle').forEach(c => seats[+c.dataset.i].el = c);
}
function scoreCol(v) {
  const t = clamp((v - 35) / 55, 0, 1);
  const stops = [[90, 34, 58], [212, 80, 122], [255, 209, 102]];
  const [a, b, u] = t < 0.5 ? [stops[0], stops[1], t * 2] : [stops[1], stops[2], t * 2 - 1];
  return `rgb(${a.map((x, k) => Math.round(x + (b[k] - x) * u)).join(',')})`;
}
function paintMap() {
  const pickSet = new Set(picks.flatMap(p => p.g.map(s => s.i)));
  const actSet = new Set(activePick >= 0 && picks[activePick] ? picks[activePick].g.map(s => s.i) : []);
  for (const s of seats) {
    const c = s.el, sold = soldSet.has(s.i);
    c.setAttribute('fill', sold ? '#4a3940' : st.color === 'price' ? CAT_COL[s.cat - 1] : scoreCol(s.sc));
    c.setAttribute('fill-opacity', sold ? '0.55' : '1');
    const sel = s.i === st.sel || actSet.has(s.i);
    c.setAttribute('stroke', sel ? '#ffffff' : pickSet.has(s.i) ? '#ffffff' : 'none');
    c.setAttribute('stroke-width', sel ? '4' : '2');
    c.setAttribute('stroke-dasharray', sel ? '' : pickSet.has(s.i) ? '3 2' : '');
    c.setAttribute('r', sel ? '10' : '8.2');
  }
  const sel = seats[st.sel]; if (sel) svg.appendChild(sel.el);
  $('soldCount').textContent = `${seats.length - soldSet.size} of ${seats.length} seats available`;
  $('soldBtn').setAttribute('aria-pressed', st.soldMode);
  $('legend').innerHTML = st.color === 'price'
    ? st.prices.map((p, k) => `<span><i style="background:${CAT_COL[k]}"></i>Cat ${k + 1} · ${fmt(p)} CZK</span>`).join('') + `<span><i style="background:#4a3940"></i>Sold</span>`
    : [40, 55, 70, 85].map(v => `<span><i style="background:${scoreCol(v)}"></i>${v}${v === 85 ? '+' : ''}</span>`).join('') + `<span><i style="background:#4a3940"></i>Sold</span>`;
}
svg.addEventListener('click', e => {
  const c = e.target.closest('circle'); if (!c) return;
  const i = +c.dataset.i;
  if (st.soldMode) { soldSet.has(i) ? soldSet.delete(i) : soldSet.add(i); recommend(); paintMap(); save(); return; }
  activePick = -1; select(i);
});

/* ---------------- info panel ---------------- */
function notesFor(s) {
  const n = [];
  if (s.area === 'ST') {
    if (s.row <= 3) n.push(st.show === 'ballet' ? 'Very close and below stage level: dancers’ feet are cut off by the stage edge and you look up. Great for faces, weak for choreography.' : 'Very close: you look up at the stage with the orchestra pit right in front. Great for faces and voices up close.');
    else if (s.row <= 5) n.push('Front rows sit on a flatter floor (per visitor reports), so a tall person in front matters more.');
    if (s.row >= 12) n.push('Rear stalls are raked: you look over the heads in front and the whole stage frame fits your view.');
    if (Math.abs(s.x) > 4.5) n.push('Near the side of the row: a slightly angled view.');
  } else if (s.area.startsWith('L')) {
    if (s.back) n.push('Second row of the box: the people in front and the box walls cut into your view. Expect to lean or stand.');
    else n.push('Front of the box at the railing: private, comfortable and close.');
    if (s.box <= 3) n.push('Close to the stage at a sharp side angle: the near side of the stage is hidden behind the proscenium.');
    if (s.area === 'L4' || s.area === 'L3') n.push('High up: you look steeply down onto the stage.');
  } else if (s.area === 'BC') {
    n.push('Raised and centred: the balanced, full-picture view many regulars prefer.' + (st.show === 'ballet' ? ' Ideal for seeing formations.' : ''));
  } else {
    n.push('High and far: a full overview with good sound, but small figures. Opera glasses help.');
    if (s.ang > 35) n.push('Side of the gallery: you watch the stage at an angle.');
  }
  if (s.vis < 0.75) n.push(`Partial view: roughly ${Math.round(100 - s.vis * 100)}% of the stage action area is hidden from here.`);
  return n;
}
function bar(name, v, txt) {
  return `<div class="bar"><span>${name}</span><i><u style="width:${Math.round(clamp(v, 0, 1) * 100)}%"></u></i><em>${txt}</em></div>`;
}
function rankOf(s) { return 1 + seats.filter(o => o.sc > s.sc).length; }
function renderInfo() {
  const s = seats[st.sel];
  if (!s) { $('infoBody').innerHTML = '<p class="mute">Pick a seat on the map.</p>'; return; }
  const r = score(s, st.show);
  const grp = activePick >= 0 && picks[activePick] ? picks[activePick] : null;
  const sold = soldSet.has(s.i);
  $('infoBody').innerHTML = `
    <h2>${esc(s.lab.en)}</h2>
    <div class="cz">${esc(s.lab.cz)}</div>
    <div class="big">
      <div><b>${fmt(priceOf(s))} CZK</b><small>Category ${s.cat} · estimate${grp && grp.g.length > 1 ? ` · ${grp.g.length} seats ${fmt(grp.price)} CZK` : ''}</small></div>
      <div><b>${s.sc}</b><small>View score · #${rankOf(s)} of ${seats.length}</small></div>
    </div>
    ${sold ? '<p style="color:#ff9aa8;margin:0 0 8px">Marked as sold.</p>' : ''}
    <div class="bars">
      ${bar('Stage visible', s.vis, Math.round(s.vis * 100) + '%')}
      ${bar('Without heads', s.visS, Math.round(s.visS * 100) + '%')}
      ${bar('Straight-on', r.angS, Math.round(s.ang) + '° off')}
      ${bar('Distance', r.distS, Math.round(s.dist) + ' m')}
      ${bar(s.down >= 0 ? 'Looking down' : 'Looking up', r.vertS, Math.abs(Math.round(s.down)) + '°')}
    </div>
    <ul>${notesFor(s).map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
}

/* ---------------- recommender ---------------- */
function groups(n) {
  const by = new Map();
  for (const s of seats) { if (!by.has(s.key)) by.set(s.key, []); by.get(s.key).push(s); }
  const out = [];
  for (const arr of by.values()) {
    arr.sort((a, b) => a.num - b.num);
    if (arr[0].area.startsWith('L')) {
      if (n === 1) arr.forEach(s => out.push([s]));
      else if (n === 2) { out.push([arr[0], arr[1]], [arr[0], arr[2]], [arr[1], arr[2]]); }
      else if (n === 3) out.push(arr.slice());
    } else for (let k = 0; k + n <= arr.length; k++) out.push(arr.slice(k, k + n));
  }
  return out;
}
function recommend() {
  const n = st.party;
  const cand = [];
  for (const g of groups(n)) {
    if (g.some(s => soldSet.has(s.i))) continue;
    const per = Math.max(...g.map(priceOf));
    if (per > st.budget) continue;
    const sc = g.reduce((a, s) => a + s.sc, 0) / g.length, price = g.reduce((a, s) => a + priceOf(s), 0);
    cand.push({ g, sc, price, per });
  }
  const key = st.prio === 'view' ? c => -c.sc * 1e6 + c.price
    : st.prio === 'value' ? c => (c.sc < 55 ? 1e9 : 0) - (c.sc ** 2.5) / c.per
    : c => (c.sc < 60 ? 1e9 : 0) + c.per * 1000 - c.sc;
  cand.sort((a, b) => key(a) - key(b));
  // one pick per row/box and at most two per area, so the list shows real alternatives
  const usedRow = new Set(), perArea = new Map(); picks = [];
  for (const c of cand) {
    const k = c.g[0].key, a = c.g[0].area, used = perArea.get(a) || 0;
    if (usedRow.has(k) || used >= 2) continue;
    usedRow.add(k); perArea.set(a, used + 1); picks.push(c);
    if (picks.length >= 6) break;
  }
  if (activePick >= picks.length) activePick = -1;
  $('picks').innerHTML = picks.length ? picks.map((p, k) => {
    const s0 = p.g[0], nums = p.g.map(s => s.num).join(', ');
    const where = s0.area.startsWith('L') ? `Box ${s0.box} ${s0.side < 0 ? 'left' : 'right'}` : `Row ${s0.row}`;
    return `<button type="button" class="pick${k === activePick ? ' on' : ''}" data-k="${k}">
      <b>${k + 1}. ${esc(AREAS[s0.area].en)} · ${where}</b>
      <span>${esc(AREAS[s0.area].cz)} · seat${p.g.length > 1 ? 's' : ''} ${nums}</span>
      <span><strong>${Math.round(p.sc)}</strong> view score · ${fmt(p.per)} CZK each${p.g.length > 1 ? ` · ${fmt(p.price)} total` : ''}</span>
    </button>`;
  }).join('') : '<p class="mute">Nothing fits. Raise the budget, choose fewer seats together, or clear some sold seats.</p>';
}
$('picks').addEventListener('click', e => {
  const b = e.target.closest('.pick'); if (!b) return;
  activePick = +b.dataset.k;
  const g = picks[activePick].g;
  select(g[Math.floor((g.length - 1) / 2)].i, true);
});

/* ---------------- controls ---------------- */
function rescore() { for (const s of seats) s.sc = score(s, st.show).total; }
function syncControls() {
  document.querySelectorAll('#showSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.show === st.show));
  document.querySelectorAll('#colorSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.color === st.color));
  document.querySelectorAll('#prioSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.prio === st.prio));
  $('party').value = st.party;
  $('budget').value = st.budget;
  $('budgetOut').textContent = fmt(st.budget) + ' CZK';
  $('priceGrid').innerHTML = st.prices.map((p, k) => `<label><span><i style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${CAT_COL[k]}"></i> Category ${k + 1}</span><input type="number" id="price${k}" data-k="${k}" min="0" step="10" value="${p}"></label>`).join('')
    + `<label><span>&nbsp;</span><button type="button" id="presetBtn">Reset to ${st.show} estimate</button></label>`;
}
function refreshAll() { recommend(); paintMap(); renderInfo(); save(); }
$('showSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  st.show = b.dataset.show;
  if (!st.custom) st.prices = PRESETS[st.show].slice();
  rescore(); syncControls(); refreshAll();
});
$('colorSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.color = b.dataset.color; syncControls(); paintMap(); save(); });
$('prioSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.prio = b.dataset.prio; activePick = -1; syncControls(); refreshAll(); });
$('party').addEventListener('change', e => { st.party = +e.target.value; activePick = -1; refreshAll(); });
$('budget').addEventListener('input', e => { st.budget = +e.target.value; $('budgetOut').textContent = fmt(st.budget) + ' CZK'; activePick = -1; recommend(); paintMap(); save(); });
$('priceGrid').addEventListener('change', e => {
  const k = e.target.dataset.k; if (k === undefined) return;
  st.prices[+k] = Math.max(0, +e.target.value || 0); st.custom = true; syncControls(); refreshAll();
});
$('priceGrid').addEventListener('click', e => {
  if (e.target.id !== 'presetBtn') return;
  st.prices = PRESETS[st.show].slice(); st.custom = false; syncControls(); refreshAll();
});
$('soldBtn').addEventListener('click', () => { st.soldMode = !st.soldMode; paintMap(); save(); });
$('allSold').addEventListener('click', () => { seats.forEach(s => soldSet.add(s.i)); st.soldMode = true; refreshAll(); });
$('noneSold').addEventListener('click', () => { soldSet.clear(); refreshAll(); });

/* ================= 3D view ================= */
const cv = $('cv');
let renderer = null, scene, camera, people = null, yaw = 0, pitch = 0, zoom = 1, houseOn = false, hemi, chand;
function select(i, keepPick) {
  st.sel = i;
  if (!keepPick) activePick = -1;
  yaw = 0; pitch = 0;
  paintMap(); renderInfo(); updateView(); save();
  if (!keepPick) recommend(); else document.querySelectorAll('.pick').forEach(b => b.classList.toggle('on', +b.dataset.k === activePick));
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function build3D() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  } catch (e) { renderer = null; }
  if (!renderer || !renderer.getContext()) { cv.style.display = 'none'; $('err').style.display = 'block'; renderer = null; return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#12040a');
  camera = new THREE.PerspectiveCamera(50, 1.6, 0.05, 200);

  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });
  const gold = M('#d4ad55', { metalness: 0.25, roughness: 0.45, emissive: '#3a2a08' });
  const cream = M('#eadfc8', { roughness: 0.75 });
  const velvet = M('#6e1322', { roughness: 0.95 });
  const wallRed = M('#4f0f1b', { roughness: 0.95 });
  const carpet = M('#5a1220', { roughness: 1 });
  const wood = M('#4a3322', { roughness: 0.7 });
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
  const box = (w, h, d, mat, x, y, z, ry = 0) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, ry);
  function between(ax, az, bx, bz, y0, h, th, mat) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    return box(len, h, th, mat, (ax + bx) / 2, y0 + h / 2, (az + bz) / 2, -Math.atan2(dz, dx));
  }

  // lights
  hemi = new THREE.HemisphereLight('#ffe2c0', '#3a1018', 0.7); scene.add(hemi);
  const spill = new THREE.DirectionalLight('#ffd9b0', 0.55); spill.position.set(0, 7, -3); spill.target.position.set(0, 4, 14); scene.add(spill, spill.target);
  const spot = (x, y, z, tx, tz, it, col = '#fff1d6') => {
    const l = new THREE.SpotLight(col, it, 0, 0.55, 0.6, 0); l.position.set(x, y, z); l.target.position.set(tx, STAGE_Y, tz); scene.add(l, l.target);
  };
  spot(0, 14, 7, 0, -4, 2.6); spot(-7, 12, 3, -2, -5, 1.4, '#ffd2a8'); spot(7, 12, 3, 2, -5, 1.4, '#cfe0ff'); spot(0, 10, -6, 0, -9, 1.2, '#ffcf9a');
  chand = new THREE.PointLight('#ffd9a0', 0.35, 0, 0); chand.position.set(0, 14.5, 12); scene.add(chand);

  // stage
  box(22, 4.1, 15, wood, 0, STAGE_Y - 2.05, -7.5);
  const backdrop = canvasTex(1024, 512, (g, w, h) => {
    let gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1b2a5c'); gr.addColorStop(0.55, '#c76b4a'); gr.addColorStop(1, '#f0b46a');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff3d0'; g.beginPath(); g.arc(760, 150, 46, 0, 7); g.fill();
    g.fillStyle = '#6b3a4a'; g.beginPath(); g.moveTo(0, 380); for (let x = 0; x <= w; x += 64) g.lineTo(x, 340 + Math.sin(x / 90) * 30); g.lineTo(w, h); g.lineTo(0, h); g.fill();
    g.fillStyle = '#3a1c2e'; g.fillRect(330, 200, 360, 260); g.fillRect(300, 180, 420, 30);
    g.beginPath(); g.moveTo(290, 182); g.lineTo(512, 90); g.lineTo(734, 182); g.fill();
    g.fillStyle = '#f5c56b'; for (let k = 0; k < 6; k++) g.fillRect(360 + k * 56, 250, 22, 70);
    g.fillStyle = '#2a1322'; g.fillRect(0, 440, w, 72);
  });
  add(new THREE.PlaneGeometry(20, 11), new THREE.MeshStandardMaterial({ map: backdrop, roughness: 1 }), 0, STAGE_Y + 5.5, -13.5);
  const flat = M('#2d1626');
  [-3, -6.5, -10].forEach(z => [-1, 1].forEach(sd => box(0.1, 8, 2.2, flat, sd * 7, STAGE_Y + 4, z)));
  for (let k = 0; k < 4; k++) box(6 - k * 0.8, 0.3, 0.6, M('#8a7a6a'), 0, STAGE_Y + 0.15 + k * 0.3, -8.6 - k * 0.6);
  [-3.6, 3.6].forEach(x => add(new THREE.CylinderGeometry(0.32, 0.38, 6.5, 20), M('#d8cbb0'), x, STAGE_Y + 3.25, -8.5));
  box(8.4, 0.7, 0.8, M('#d8cbb0'), 0, STAGE_Y + 6.8, -8.5);
  const skin = M('#e3b59a');
  const figure = (x, z, col, s = 1, dress = true) => {
    const h = 1.75 * s;
    add(dress ? new THREE.CylinderGeometry(0.14 * s, 0.42 * s, h * 0.8, 16) : new THREE.CylinderGeometry(0.2 * s, 0.18 * s, h * 0.8, 12), M(col, { roughness: 0.6 }), x, STAGE_Y + h * 0.4, z);
    add(new THREE.SphereGeometry(0.12 * s, 16, 12), skin, x, STAGE_Y + h * 0.88, z);
  };
  figure(-0.6, -3, '#d23c4f'); figure(0.7, -3.4, '#2f5fb0', 1, false); figure(-3.4, -4.6, '#e2c15a'); figure(3.2, -5, '#3c9a7e', 1, false);
  figure(-1.8, -1.8, '#f2efe8'); figure(2.0, -2.2, '#7a3db0');
  for (let k = 0; k < 9; k++) figure(-4.4 + k * 1.1, -7 - (k % 2) * 0.5, ['#5a4a6a', '#6a5040', '#40506a'][k % 3], 0.95, k % 2 === 0);

  // proscenium and curtains
  box(14, 26, 0.6, cream, -13, 10, -0.5); box(14, 26, 0.6, cream, 13, 10, -0.5); box(12, 8, 0.6, cream, 0, 13.6, -0.5);
  box(0.5, 9.2, 0.7, gold, -6.15, STAGE_Y + 4.25, -0.4); box(0.5, 9.2, 0.7, gold, 6.15, STAGE_Y + 4.25, -0.4); box(12.8, 0.6, 0.7, gold, 0, 9.85, -0.4);
  const drape = canvasTex(256, 64, (g, w, h) => { for (let x = 0; x < w; x++) { const v = 0.55 + 0.45 * Math.sin(x / 7) ** 2; g.fillStyle = `rgb(${Math.round(150 * v)},${Math.round(22 * v)},${Math.round(40 * v)})`; g.fillRect(x, 0, 1, h); } });
  const drapeMat = new THREE.MeshStandardMaterial({ map: drape, roughness: 0.9 });
  box(1.3, 8.6, 0.3, drapeMat, -5.3, STAGE_Y + 4.3, -0.7); box(1.3, 8.6, 0.3, drapeMat, 5.3, STAGE_Y + 4.3, -0.7);
  box(12, 1.3, 0.3, drapeMat, 0, 9.0, -0.75);
  const sur = canvasTex(1024, 96, (g, w, h) => { g.fillStyle = '#050505'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd27a'; g.font = '600 46px Inter, sans-serif'; g.textAlign = 'center'; g.fillText('Titulky · Surtitles', w / 2, 64); });
  box(7, 0.7, 0.1, new THREE.MeshBasicMaterial({ map: sur }), 0, 10.6, -0.12);

  // orchestra pit
  box(17, 0.2, 2.6, M('#1c0d0a'), 0, -1.9, 1.3);
  box(16.5, 2.75, 0.12, wood, 0, -0.45, 2.6); box(16.5, 0.08, 0.2, gold, 0, 0.95, 2.6);
  const mus = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 10, 8), M('#2a1c18'), 34); let mi = 0; const tmp = new THREE.Object3D();
  for (let r = 0; r < 2; r++) for (let k = 0; k < 17; k++) { tmp.position.set(-7.2 + k * 0.9, -0.7, 0.6 + r * 1.1); tmp.updateMatrix(); mus.setMatrixAt(mi++, tmp.matrix); }
  scene.add(mus);
  box(0.3, 0.6, 0.3, M('#111'), 0, -0.2, 2.2); add(new THREE.SphereGeometry(0.11, 12, 10), skin, 0, 0.2, 2.2);

  // stalls floor and rake
  box(19, 0.1, 19, carpet, 0, -0.05, 12.1);
  ST_ROWS.forEach((n, ri) => { const r = ri + 1; if (r <= 5) return; const fy = (r - 5) * 0.1; box(n * 0.53 + 1.6, fy, 0.92, carpet, 0, fy / 2, 3.2 + ri * 0.92); });

  // walls beside proscenium
  [-1, 1].forEach(sd => box(3.5, 17, 2.3, cream, sd * (W + 1.75), 8.5, 0.65));

  // box tiers
  LEVELS.forEach((L, li) => [-1, 1].forEach(side => {
    const top = li < 3 ? LEVELS[li + 1].floor : L.floor + 2.9;
    for (let k = 1; k <= L.n; k++) {
      const ss = (k - 1) * BOXW, se = k * BOXW, a = pathAt(ss, side), b = pathAt(se, side), m = pathAt((ss + se) / 2, side);
      const y0 = li === 0 ? 0 : L.floor - 0.5;
      between(a.x, a.z, b.x, b.z, y0, L.floor + 0.79 - y0, 0.12, cream);
      between(a.x, a.z, b.x, b.z, L.floor + 0.79, 0.06, 0.14, gold);
      for (const c of k === L.n ? [a, b] : [a]) {
        between(c.x, c.z, c.x + c.nx * 0.6, c.z + c.nz * 0.6, L.floor, 1.0, 0.08, wallRed);
        between(c.x + c.nx * 0.6, c.z + c.nz * 0.6, c.x + c.nx * 2.4, c.z + c.nz * 2.4, L.floor, top - L.floor - 0.3, 0.08, wallRed);
      }
      between(a.x + a.nx * 2.45, a.z + a.nz * 2.45, b.x + b.nx * 2.45, b.z + b.nz * 2.45, L.floor, top - L.floor, 0.1, wallRed);
      const cx = (a.x + b.x) / 2 + m.nx * 1.2, cz = (a.z + b.z) / 2 + m.nz * 1.2, len = Math.hypot(b.x - a.x, b.z - a.z), ry = -Math.atan2(b.z - a.z, b.x - a.x);
      box(len, 0.1, 2.4, carpet, cx, L.floor - 0.05, cz, ry);
      box(len, 0.3, 2.4, cream, cx, top - 0.15, cz, ry);
    }
  }));
  // balcony block
  BC_ROWS.forEach((n, ri) => { const fy = 4.3 + ri * 0.42; box(n * 0.53 + 1.2, fy - 3.8, 0.9, carpet, 0, (fy + 3.8) / 2, 19.1 + ri * 0.9); });
  box(9.2, 1.4, 0.14, cream, 0, 4.5, 18.6); box(9.2, 0.08, 0.2, gold, 0, 5.24, 18.6);
  box(10, 3.6, 0.2, wallRed, 0, 6.0, 24.1);
  // gallery
  const arcPiece = (R0, R1, t0, t1, y0, h, mat) => {
    const Rm = (R0 + R1) / 2, tm = (t0 + t1) / 2, len = 2 * R1 * Math.sin((t1 - t0) / 2) + 0.05;
    box(len, h, R1 - R0, mat, Rm * Math.cos(tm), y0 + h / 2, ZC + Rm * Math.sin(tm), tm - Math.PI / 2 === 0 ? 0 : -(tm + Math.PI / 2));
  };
  GA_ROWS.forEach((n, ri) => {
    const R = 9.3 + ri * 0.85, fy = 11.1 + ri * 0.5, half = (n / 2 + 0.6) * 0.5 / R;
    for (let t = Math.PI / 2 - half; t < Math.PI / 2 + half - 1e-6; t += 0.1) arcPiece(R - 0.42, R + 0.43, t, Math.min(t + 0.1, Math.PI / 2 + half), 10.6, fy - 10.6, carpet);
  });
  for (let d = 20; d < 160; d += 8) {
    const t0 = d * Math.PI / 180, t1 = (d + 8) * Math.PI / 180;
    arcPiece(8.88, 9.02, t0, t1, 10.4, 1.6, cream); arcPiece(8.85, 9.05, t0, t1, 12.0, 0.08, gold);
    arcPiece(15.6, 15.8, t0, t1, 10.6, 6.4, wallRed);
  }
  // ceiling and chandelier
  const ceil = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#e9dcc0'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 12; k++) { g.save(); g.translate(w / 2, h / 2); g.rotate(k * Math.PI / 6); g.fillStyle = k % 2 ? '#c9a06a' : '#8fa6b8'; g.beginPath(); g.ellipse(0, 300, 70, 130, 0, 0, 7); g.fill(); g.restore(); }
    g.strokeStyle = '#b8903e'; g.lineWidth = 14; [160, 420, 500].forEach(r => { g.beginPath(); g.arc(w / 2, h / 2, r, 0, 7); g.stroke(); });
  });
  const cm = add(new THREE.CircleGeometry(16, 64), new THREE.MeshStandardMaterial({ map: ceil, roughness: 1, side: THREE.DoubleSide }), 0, 17, 11);
  cm.rotation.x = Math.PI / 2;
  add(new THREE.SphereGeometry(0.9, 24, 16), new THREE.MeshStandardMaterial({ color: '#ffe7b0', emissive: '#ffcf70', emissiveIntensity: 1.2 }), 0, 15.2, 12);
  add(new THREE.TorusGeometry(1.6, 0.06, 8, 48), gold, 0, 15.0, 12).rotation.x = Math.PI / 2;

  // audience: torsos + heads + chairs
  const N = seats.length;
  const torso = new THREE.InstancedMesh(new THREE.BoxGeometry(0.44, 0.62, 0.26), M('#ffffff', { roughness: 0.9 }), N);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 14, 10), M('#ffffff', { roughness: 0.85 }), N);
  const chair = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.75, 0.1), velvet, N);
  const clothes = ['#34343e', '#45324a', '#5a4442', '#263548', '#6a2c38', '#3e463e', '#7a6250'].map(c => new THREE.Color(c));
  const hair = ['#4a3428', '#5a4034', '#7a5a40', '#a89080', '#2c2220', '#c0a080'].map(c => new THREE.Color(c));
  seats.forEach((s, k) => {
    const yawTo = Math.atan2(0 - s.x, FOCUS[2] - s.z);
    tmp.rotation.set(0, yawTo, 0);
    tmp.position.set(s.x, s.ey - 0.48, s.z); tmp.updateMatrix(); torso.setMatrixAt(k, tmp.matrix);
    tmp.scale.set(1, 1.15, 1); tmp.position.set(s.x, s.ey + 0.03, s.z); tmp.updateMatrix(); head.setMatrixAt(k, tmp.matrix); tmp.scale.set(1, 1, 1);
    tmp.position.set(s.x - Math.sin(yawTo) * 0.22, s.floor + 0.62, s.z - Math.cos(yawTo) * 0.22); tmp.updateMatrix(); chair.setMatrixAt(k, tmp.matrix);
    torso.setColorAt(k, clothes[(k * 7) % clothes.length]); head.setColorAt(k, hair[(k * 5) % hair.length]);
  });
  scene.add(torso, head, chair);
  people = { torso, head, hidden: -1 };

  const ro = new ResizeObserver(() => { resize(); render(); }); ro.observe(cv);
  resize();
}
function resize() {
  if (!renderer) return;
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  setFov();
}
function setFov() {
  const hf = 64 * Math.PI / 180;
  camera.fov = 2 * Math.atan(Math.tan(hf / 2) / zoom / camera.aspect) * 180 / Math.PI;
  camera.updateProjectionMatrix();
}
function render() { if (renderer) renderer.render(scene, camera); }
const hideMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
function updateView() {
  const s = seats[st.sel];
  $('vtitle').textContent = s ? s.lab.en : '';
  if (!renderer || !s) return;
  if (people.hidden !== s.i) {
    if (people.hidden >= 0) { people.torso.setMatrixAt(people.hidden, people.saveT); people.head.setMatrixAt(people.hidden, people.saveH); }
    people.saveT = new THREE.Matrix4(); people.saveH = new THREE.Matrix4();
    people.torso.getMatrixAt(s.i, people.saveT); people.head.getMatrixAt(s.i, people.saveH);
    people.torso.setMatrixAt(s.i, hideMatrix); people.head.setMatrixAt(s.i, hideMatrix);
    people.torso.instanceMatrix.needsUpdate = true; people.head.instanceMatrix.needsUpdate = true;
    people.hidden = s.i;
  }
  camera.position.set(s.x, s.ey, s.z);
  const d = [FOCUS[0] - s.x, FOCUS[1] + 0.6 - s.ey, FOCUS[2] - s.z];
  const by = Math.atan2(d[0], -d[2]), bp = Math.atan2(d[1], Math.hypot(d[0], d[2]));
  const Y = by + yaw, P = clamp(bp + pitch, -1.4, 1.4);
  camera.lookAt(s.x + Math.sin(Y) * Math.cos(P), s.ey + Math.sin(P), s.z - Math.cos(Y) * Math.cos(P));
  hemi.intensity = houseOn ? 1.4 : 0.7; chand.intensity = houseOn ? 1.0 : 0.35;
  render();
}
// drag to look
let drag = null;
cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, yaw, pitch }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => {
  if (!drag) return;
  const k = 0.005 / zoom;
  yaw = clamp(drag.yaw + (e.clientX - drag.x) * k, -1.6, 1.6);
  pitch = clamp(drag.pitch + (e.clientY - drag.y) * k, -0.9, 0.9);
  updateView();
});
cv.addEventListener('pointerup', () => drag = null);
cv.addEventListener('pointercancel', () => drag = null);
cv.addEventListener('dblclick', () => { yaw = 0; pitch = 0; updateView(); });
$('resetBtn').addEventListener('click', () => { yaw = 0; pitch = 0; updateView(); });
$('zoomBtn').addEventListener('click', () => { zoom = zoom === 1 ? 3 : 1; $('zoomBtn').setAttribute('aria-pressed', zoom > 1); if (renderer) setFov(); updateView(); });
$('lightBtn').addEventListener('click', () => { houseOn = !houseOn; $('lightBtn').setAttribute('aria-pressed', houseOn); updateView(); });

/* ---------------- boot ---------------- */
function start(saved) {
  if (saved && typeof saved === 'object') {
    for (const k of ['sel', 'show', 'party', 'budget', 'prio', 'color', 'soldMode', 'custom']) if (k in saved) st[k] = saved[k];
    if (Array.isArray(saved.prices) && saved.prices.length === 6) st.prices = saved.prices.map(Number);
    if (Array.isArray(saved.sold)) soldSet = new Set(saved.sold.filter(i => i >= 0 && i < seats.length));
  }
  if (!(st.sel >= 0 && st.sel < seats.length)) st.sel = null;
  for (const s of seats) analyse(s);
  rescore();
  if (st.sel === null) st.sel = seats.find(s => s.area === 'BC' && s.row === 1 && s.num === 6).i;
  buildMap(); syncControls(); recommend(); paintMap(); renderInfo();
  build3D(); updateView();
}
let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(d => start(d && Object.keys(d).length ? d : saved)); else start(hot?.data ?? saved);
}
