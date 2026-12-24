import { html, render, Component } from './vendor/preact-htm.js';
import config from '../config.js';
import { Drive } from './drive.js';
import { Store } from './store.js';
import { Camera, clamp, easeOut, easeInOut } from './camera.js';
import { layout, CELL, couplePath, childPath, stem } from './layout.js';
import { index, kin, relation } from './relate.js';
import { decode, parse, serialize, read, blank, newId, placeFor, fullName, shortName, NotGedcom } from './ged.js';
import { width } from './text.js';
import { SAMPLE, SAMPLE_ME } from './sample.js';
import { SignIn, Setup, Shared, Person, Card, Sheet, Icon } from './views.js';

const CARD = 304, BIG = 400; // past this many people, only what's on screen is drawn
const HUES = ['06', '16', '12', '10', '18', '08'].map((n) => `var(--pc-cat-${n})`), OTHER = 'var(--pc-cat-20)';
const EMPTY = { given: '', surname: '', surnameFirst: false };
const storage = (() => { try { localStorage.setItem('ft.test', '1'); localStorage.removeItem('ft.test'); return localStorage; } catch { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; } })();
const SVG = (d) => d || 'M0 0';

class App extends Component {
  state = { stage: 'start', step: 0, trouble: '', troubleText: '', files: [], made: false, shared: '', busy: false, open: null, folded: {}, line: null, sheet: null, snap: 'full', role: 'child', addTo: null, form: EMPTY, q: '', hint: '', toast: '', sure: false, wide: false };
  timers = {};
  drive = new Drive(config, storage);
  store = new Store(this.drive, storage, (note) => this.stored(note));
  cam = new Camera({ box: () => this.L.box, minZoom: () => Math.min(0.5, this.fitting().z * 0.75), draw: () => this.draw(), frame: (now) => this.frame(now), touched: () => { if (this.state.hint) this.setState({ hint: '' }); }, tapped: () => (this.state.sheet ? this.closeSheet() : this.closeCard()) });

  /* ---------- starting up ---------- */
  componentDidMount() {
    this.measure(); new ResizeObserver(() => this.resized()).observe(this.root);
    const vv = window.visualViewport; if (vv) { const f = () => { this.root.style.setProperty('--kb', Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) + 'px'); }; vv.addEventListener('resize', f); vv.addEventListener('scroll', f); }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.store.refresh(); });
    window.addEventListener('online', () => this.store.refresh());
    window.addEventListener('hashchange', () => { const id = this.sharedId(); if (id) this.arrive(id); });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (this.state.sheet) this.closeSheet(); else this.closeCard(); } });
    window.addEventListener('beforeunload', (e) => { if (this.store.unkept) e.preventDefault(); });
    if (this.drive.configured) this.drive.prepare().catch(() => {});
    const shared = this.sharedId(), last = storage.getItem('ft.last');
    if (shared) this.arrive(shared);
    else if (last && this.drive.known && this.store.openRemembered(last)) { this.enter(); if (this.drive.signedIn) { this.store.refresh(); this.listFiles(); } else this.store.set('signin'); } else if (this.drive.signedIn) this.setup();
    else this.setState({ stage: 'signin' });
  }
  sharedId() { const m = /^#open=([\w-]{10,})$/.exec(location.hash); return m ? m[1] : ''; }
  arrive(id) { this.setState({ shared: id }); if (this.drive.signedIn) this.openShared(id); else this.setState({ stage: 'signin' }); }
  later(k, ms, f) { clearTimeout(this.timers[k]); this.timers[k] = setTimeout(f, ms); }
  say(toast, ms = 3200) { this.setState({ toast }); this.later('toast', ms, () => this.setState({ toast: '' })); }
  measure() { const c = this.cam; c.W = this.root.clientWidth || innerWidth; c.H = this.root.clientHeight || innerHeight; this.wide = c.W >= 820; if (this.wide !== this.state.wide) this.setState({ wide: this.wide }); }
  resized() { const c = this.cam, { W, H } = c; this.measure(); if (W === c.W && H === c.H) return; c.x += (c.W - W) / 2; c.y += (c.H - H) / 2; if (this.L) this.draw(); this.placeSheet(false); }

  /* ---------- Google ---------- */
  signIn = async (choose = false) => {
    const asked = this.drive.signIn({ choose }); this.setState({ busy: true }); // asked first: the window has to come straight from the tap
    try { await asked; } catch (e) {
      this.setState({ busy: false });
      if (e.kind === 'declined') this.setState({ stage: 'setup', step: 1, trouble: 'declined', files: [], toast: '' });
      else this.say(this.why(e)); return;
    }
    this.setState({ busy: false }); await this.setup();
  };
  reconnect = async () => { const asked = this.drive.signIn(); try { await asked; this.store.refresh(); this.listFiles(); } catch (e) { this.say(this.why(e)); } };
  why(e) { return { offline: 'No connection. Try again when you’re online.', closed: 'Sign-in was closed before it finished.', blocked: 'The sign-in window was blocked. Allow pop-ups for this page, then try again.', declined: 'Drive access wasn’t given.', busy: 'Drive is busy. Try again in a moment.', signin: 'Sign in again to reach Drive.', missing: 'That file isn’t in Drive any more, or isn’t shared with this account.', denied: 'This account isn’t allowed to open that file.' }[e.kind] || (e instanceof NotGedcom ? e.message : `Something went wrong${e.message ? `: ${e.message}` : ''}`); }
  setup = async () => {
    this.setState({ stage: 'setup', step: 1, trouble: '', files: [], sheet: null, toast: '' });
    try {
      await this.drive.whoami(); this.setState({ step: 2 });
      const { made } = await this.drive.folder(); this.setState({ step: 3, made });
      const files = await this.drive.list(); this.setState({ step: 4, files });
      if (this.state.shared) await this.openShared(this.state.shared); else if (files.length === 1) await this.open(files[0].id);
    } catch (e) { this.setState(e.kind === 'signin' ? { stage: 'signin' } : { trouble: e.kind === 'declined' ? 'declined' : 'other', troubleText: this.why(e) }); }
  };
  async listFiles() { try { this.setState({ files: await this.drive.list() }); } catch { /* the sheet says how to reconnect */ } }
  async work(f) { if (this.state.busy) return; this.setState({ busy: true }); try { return await f(); } catch (e) { this.say(this.why(e)); if (e.kind === 'signin' && this.state.stage !== 'tree') this.setState({ stage: 'signin' }); } finally { this.setState({ busy: false }); } }
  open = (id) => this.work(async () => { await this.store.open(id); this.enter(); });
  openShared = async (id) => {
    try { await this.store.open(id); this.doneSharing(); this.enter(); } catch (e) { if (e.kind === 'missing' || e.kind === 'denied') this.setState({ stage: 'shared' }); else { this.say(this.why(e)); this.setState({ stage: e.kind === 'signin' ? 'signin' : 'shared' }); } }
  };
  doneSharing() { this.setState({ shared: '' }); if (this.sharedId()) history.replaceState(null, '', location.pathname + location.search); }
  skipShared = () => { this.state.shared = ''; this.doneSharing(); this.setup(); };
  pick = (fileId = '') => this.work(async () => { if (!this.drive.signedIn) await this.drive.signIn(); const id = await this.drive.pick({ fileId }); if (!id) return; await this.store.open(id); this.doneSharing(); this.enter(); this.listFiles(); });
  chooseFile = () => { this.input.value = ''; this.input.click(); };
  imported = (e) => { const file = e.target.files[0]; if (!file) return; const asked = this.drive.signedIn ? null : this.drive.signIn(); this.work(async () => { const text = serialize(parse(decode(await file.arrayBuffer()))); if (asked) await asked; await this.store.create(/\.ged(com)?$/i.test(file.name) ? file.name : file.name.replace(/\.\w+$/, '') + '.ged', text); this.enter(); this.listFiles(); }); };
  askNew = () => this.show('new', 'full', { form: EMPTY });
  saveTree = () => {
    const f = this.named(); if (!f) return; const asked = this.drive.signedIn ? null : this.drive.signIn();
    this.work(async () => {
      if (asked) await asked; const { doc, id } = blank(f), base = f.surname ? `${f.surname} family` : `${f.given}’s family`, taken = new Set(this.state.files.map((x) => x.name.toLowerCase())); let name = base; for (let n = 2; taken.has(name.toLowerCase() + '.ged'); n++) name = `${base} ${n}`;
      await this.store.create(name + '.ged', serialize(doc)); this.keepMe(id); this.enter(); this.listFiles();
    });
  };
  openSample = () => { this.store.openSample('Sample tree.ged', SAMPLE); this.enter(); };
  leaveSample = () => { this.store.close(); this.tree = null; this.setState({ stage: 'signin', sheet: null, open: null }); if (this.drive.signedIn) this.setup(); };
  signOut = () => {
    if (this.store.pending.length && !this.state.sure) { this.setState({ sure: true }); return; }
    this.drive.forget(); this.store.close(); Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k) => k && k.startsWith('ft.') && !k.startsWith('ft.me.')).forEach((k) => storage.removeItem(k));
    this.tree = null; this.setState({ stage: 'signin', sheet: null, open: null, files: [], sure: false });
  };
  copyLink = async () => { const url = `${location.origin}${location.pathname}#open=${this.store.id}`; try { await navigator.clipboard.writeText(url); this.say('Link copied'); } catch { this.say(url, 12000); } };

  /* ---------- the open tree ---------- */
  get me() { const id = this.mine; return id && this.tree && this.tree.people.has(id) ? id : null; }
  keepMe(id) { this.mine = id; if (this.store.id) try { storage.setItem('ft.me.' + this.store.id, id); } catch { /* only a convenience */ } }
  setMe = (id) => { this.keepMe(id); this.change({ sheet: null, open: id }, () => this.focusOn(id, 1)); this.say('Everyone else is now shown by how they’re related to you'); };
  enter() {
    const st = this.store; this.mine = st.id ? storage.getItem('ft.me.' + st.id) : SAMPLE_ME; if (st.id) try { storage.setItem('ft.last', st.id); } catch { /* fine */ }
    document.title = `${st.title} · Family tree`; this.cam.stop(); this.move = null; this.take(st.tree);
    const next = { ...this.state, stage: 'tree', open: null, sheet: null, folded: {}, line: null, sure: false, q: '' }; this.L = this.arrange(next);
    const n = this.tree.people.size, home = this.me ? 'Drag to move · pinch to zoom · tap a person' : 'Find yourself, tap, then “This is me”';
    this.setState({ ...next, hint: n ? home : '' }, () => {
      const all = this.fitting(); this.cam.to(all); if (this.me) this.later('home', 450, () => this.cam.to(this.homeView(), 900, easeInOut)); else if (n && all.z < 0.16) this.cam.to(this.focusOn(this.tree.people.keys().next().value, 0.6)); // too big to read whole: begin at the first person in the file
      this.later('hint', 8000, () => this.setState({ hint: '' })); });
  }
  take(tree) { // everything worked out once per change to the tree
    this.tree = tree; this.ix = index(tree); this.rels = new Map();
    const by = new Map(); tree.people.forEach((p) => { const k = p.surname.toLowerCase(); if (k) (by.get(k) || by.set(k, []).get(k)).push(p); });
    const order = [...by.keys()], top = order.filter((k) => by.get(k).length > 1).sort((a, b) => by.get(b).length - by.get(a).length || order.indexOf(a) - order.indexOf(b)).slice(0, HUES.length);
    this.lines = top.map((k, i) => ({ key: k, name: by.get(k)[0].surname, hue: HUES[i], ids: by.get(k).map((p) => p.id) })); this.hues = new Map(this.lines.map((l) => [l.key, l.hue]));
    const rest = [...tree.people.values()].filter((p) => !this.hues.has(p.surname.toLowerCase())); if (rest.length) this.lines.push({ key: '', name: 'Other lines', hue: OTHER, ids: rest.map((p) => p.id) });
  }
  hue(p) { return this.hues.get(p.surname.toLowerCase()) || OTHER; }
  lineKey(p) { const k = p.surname.toLowerCase(); return this.hues.has(k) ? k : ''; }
  relation(id) { if (this.rels.me !== this.me) { this.rels = new Map(); this.rels.me = this.me; } if (!this.rels.has(id)) this.rels.set(id, relation(this.tree, this.ix, this.me, id)); return this.rels.get(id); }
  kinCount(id) { return new Set(Object.values(kin(this.ix, id)).flat()).size; }
  kinRows(id) { // names wrapped into rows here, so the card's height is known before it is drawn
    const k = kin(this.ix, id);
    return [['Parents', 'Parent', k.parents], ['Partners', 'Partner', k.partners], ['Siblings', 'Sibling', k.siblings], ['Children', 'Child', k.children]].filter((g) => g[2].length).map(([many, one, ids]) => {
      const rows = []; let w = 0;
      ids.forEach((i) => { const p = this.tree.people.get(i), text = shortName(p) + (i === this.me ? ' (you)' : ''), x = Math.min(204, width(text, 13) + 28); if (!rows.length || w + x > 204) { rows.push([]); w = 0; } rows[rows.length - 1].push({ id: i, text, full: fullName(p) }); w += x + 6; });
      return { title: ids.length > 1 ? many : one, rows };
    });
  }
  cardHeight(id) { const g = this.kinRows(id), fam = g.length ? g.reduce((n, x) => n + x.rows.length * 42 - 6, 0) + 10 * (g.length - 1) : 20; return 102 + fam + (this.store.canEdit ? 56 : 0) + (this.me ? 0 : 56); }
  arrange(S) { const big = S.sheet ? null : S.open, size = (id) => (id === big ? { w: CARD, h: this.cardHeight(id) } : { w: CELL, h: CELL }); return layout(this.tree, { me: this.me, folded: S.folded, size }); }
  pos = (id) => { // where someone is right now, part-way through a move included
    const b = this.L.at.get(id); if (!b || !this.move) return b; const a = this.move.from.get(id), e = this.move.e;
    return a ? { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, w: a.w + (b.w - a.w) * e, h: a.h + (b.h - a.h) * e, o: 1 } : { ...b, y: b.y - 28 * (1 - e), o: e };
  };
  change(patch, view, then) { // any change that moves people: they and the camera travel together
    const from = new Map(); if (this.L) this.L.at.forEach((_, id) => from.set(id, this.pos(id)));
    if (this.store.tree && this.tree !== this.store.tree) this.take(this.store.tree);
    const next = { ...this.state, ...patch }; if (next.open && !this.tree.people.has(next.open)) { next.open = patch.open = null; if (next.sheet === 'edit') patch.sheet = next.sheet = null; } if (next.sheet === 'add' && !this.tree.people.has(next.addTo)) patch.sheet = next.sheet = null;
    this.L = this.arrange(next); this.move = this.cam.still.matches || this.tree.people.size > BIG ? null : { from, t0: performance.now(), e: 0 };
    this.setState(patch, then); if (view) this.cam.to(view(this.L), 320); this.cam.run();
  }
  frame(now) { if (!this.move) return false; const t = clamp((now - this.move.t0) / 320, 0, 1); this.move.e = easeOut(t); if (t >= 1) this.move = null; this.forceUpdate(); return t < 1; }
  stored(note) { // the store says something changed
    if (this.quiet) return; const st = this.store;
    if (this.state.stage === 'tree' && st.tree && this.tree && st.tree !== this.tree) this.change({}, null); else this.forceUpdate();
    if (note && note.updated) this.say('Updated with changes from Drive'); if (note && note.merged) this.say(note.lost ? 'Someone else changed this tree. One of your changes no longer fits it.' : 'Someone else changed this tree too. Both sets of changes are in.', 4500);
  }

  /* ---------- views of the tree ---------- */
  area(sheet) { const c = this.cam, top = 118, bottom = c.H - 92, W = this.wide && sheet ? c.W - 400 : c.W; return { cx: W / 2, cy: (top + bottom) / 2, w: W, h: bottom - top }; }
  bounds(ids) { const A = ids.map((i) => this.L.at.get(i)).filter(Boolean); return A.length ? { x0: Math.min(...A.map((a) => a.x)), y0: Math.min(...A.map((a) => a.y)), x1: Math.max(...A.map((a) => a.x + a.w)), y1: Math.max(...A.map((a) => a.y + a.h)) } : this.L.box; }
  around(b, max = 1, min = 0.04) { const r = this.area(this.state.sheet), z = clamp(Math.min((r.w - 36) / (b.x1 - b.x0), (r.h - 12) / (b.y1 - b.y0)), min, max); return { z, x: r.cx - (z * (b.x0 + b.x1)) / 2, y: r.cy - (z * (b.y0 + b.y1)) / 2 }; }
  fitting() { return this.around(this.L.box); }
  homeView() { const k = kin(this.ix, this.me); return this.around(this.bounds([this.me, ...k.parents, ...k.partners, ...k.children]), 0.95, 0.8); }
  focusOn(id, z = 1, sheet = null) { const p = this.L.at.get(id); if (!p) return this.cam.at; const r = this.area(sheet), y = p.h * z > r.h ? r.cy - r.h / 2 - z * p.y : r.cy - z * (p.y + p.h / 2); return { z, x: r.cx - z * (p.x + p.w / 2), y }; }
  fitAll = () => this.cam.to(this.fitting(), 420, easeInOut);
  lod(z = this.cam.z) { return z < 0.42 ? 'far' : z < 0.76 ? 'mid' : 'near'; }
  draw() {
    const { x, y, z } = this.cam; if (!this.world || !this.cam.view || !this.L) return;
    const s = this.world.style, lod = this.lod(); s.transform = `translate3d(${x}px,${y}px,0) scale(${z})`; s.setProperty('--sw', Math.max(1.75, 1.2 / z)); this.world.dataset.lod = lod;
    s.willChange = 'transform'; this.later('sharp', 180, () => { if (this.world) this.world.style.willChange = 'auto'; });
    let g = 28 * z; while (g < 18) g *= 2; const v = this.cam.view.style; v.backgroundSize = `${g}px ${g}px`; v.backgroundPosition = `${x}px ${y}px`;
    if (this.percent) this.percent.textContent = Math.round(z * 100) + '%';
    if (this.frameRect) Object.entries({ x: -x / z, y: -y / z, width: this.cam.W / z, height: this.cam.H / z }).forEach(([k, n]) => this.frameRect.setAttribute(k, n));
    if (this.mini && !this.state.sheet && !this.state.hint && this.L.at.size > 6) { this.mini.style.opacity = 1; this.later('mini', 1100, () => { if (this.mini) this.mini.style.opacity = 0; }); }
    if (this.tree.people.size > BIG) { const w = this.window; if (!w || w.lod !== lod || -x / z < w.x0 || -y / z < w.y0 || (this.cam.W - x) / z > w.x1 || (this.cam.H - y) / z > w.y1) this.forceUpdate(); }
  }
  setView = (el) => { if (this.cam.view && this.cam.view !== el) this.cam.detach(); if (el && this.cam.view !== el) { this.cam.attach(el); this.draw(); } };
  setWorld = (el) => { this.world = el; if (el) this.draw(); };

  /* ---------- getting around ---------- */
  select(id) { if (this.cam.dragged) return; this.change({ open: id, line: null, hint: '' }, () => this.focusOn(id, clamp(this.cam.z, 1, 1.25))); }
  goTo(id) { // from a list or a card: unfold whatever hides them, then travel there
    this.cam.dragged = false; this.change({ open: id, line: null, sheet: null, folded: this.L.at.has(id) ? this.state.folded : {} }, () => this.focusOn(id)); if (this.cam.trip) Object.assign(this.cam.trip, { ms: 560, ease: easeInOut });
  }
  hold(id, L) { const a = this.pos(id), c = this.cam, mx = (a.x + a.w / 2) * c.z + c.x, my = a.y * c.z + c.y; return () => { const b = this.L.at.get(id); return b ? { z: c.z, x: mx - (b.x + b.w / 2) * c.z, y: my - b.y * c.z } : c.at; }; } // keeps someone still on screen while the rest moves
  closeCard = () => { const id = this.state.open; if (id) this.change({ open: null }, this.hold(id)); };
  fold(f) {
    if (this.cam.dragged) return; const folded = { ...this.state.folded }; if (folded[f.id]) delete folded[f.id]; else folded[f.id] = 1;
    const at = this.arrange({ ...this.state, folded, open: null }).at, open = this.state.open && at.has(this.state.open) ? this.state.open : null;
    this.change({ folded, open, line: null }, this.hold(f.parents.find((p) => this.L.at.has(p))));
  }
  pickLine(l) { const on = this.state.line !== l.key; this.change({ line: on ? l.key : null, open: null }, () => (on ? this.around(this.bounds(l.ids), 0.9) : this.cam.at)); if (this.cam.trip) Object.assign(this.cam.trip, { ms: 460, ease: easeInOut }); }
  focused(e, id) { let keys = false; try { keys = e.target.matches(':focus-visible'); } catch { /* old browser */ } if (keys && !this.cam.points.size) this.cam.to(this.focusOn(id, Math.max(0.8, this.cam.z), this.state.sheet), 240); }
  hits() { const q = this.state.q.trim().toLowerCase(), plain = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''), k = plain(q); return [...this.tree.people.values()].filter((p) => !k || plain(`${fullName(p)} | ${p.given} ${p.surname}`).includes(k)).sort((a, b) => shortName(a).localeCompare(shortName(b))); }

  /* ---------- editing ---------- */
  typed(patch) { this.setState((s) => ({ form: { ...s.form, ...patch } })); }
  named() { const f = this.state.form, given = f.given.trim(), surname = f.surname.trim(); if (!given && !surname) { this.say('Give them a name first'); return null; } return { given, surname, surnameFirst: !!f.surnameFirst && !!given && !!surname }; }
  canAdd(role) { return !!placeFor(this.tree, this.state.addTo, role); }
  guess(to, role) { // surnames usually follow the first parent; a partner's is anyone's guess
    const p = this.tree.people.get(to), fam = (this.ix.famsOf.get(to) || [])[0], from = role === 'child' && fam ? this.tree.people.get(fam.parents[0]) : p;
    return { surname: role === 'partner' ? '' : from.surname, surnameFirst: from.surnameFirst };
  }
  askAdd = () => { const to = this.state.open || this.me; if (!to) { this.say('Tap a person first, then add their relative'); return; } this.show('add', 'full', { addTo: to, role: 'child', form: { given: '', ...this.guess(to, 'child') } }); };
  setRole(role) { this.setState((s) => { const was = this.guess(s.addTo, s.role), touched = s.form.surname !== was.surname; return { role, form: touched ? s.form : { ...s.form, ...this.guess(s.addTo, role) } }; }); }
  askEdit = () => { const p = this.tree.people.get(this.state.open); this.show('edit', 'full', { form: { given: p.given, surname: p.surname, surnameFirst: p.surnameFirst } }); };
  edit(op, patch, view) { // on screen at once; the store keeps it safe and sends it to Drive
    if (this.store.id && !this.drive.signedIn) this.drive.signIn().then(() => this.store.flush()).catch(() => this.store.flush());
    this.quiet = true; const ok = this.store.edit(op); this.quiet = false;
    if (!ok) { this.say('That change doesn’t fit the tree any more'); this.change({ sheet: null }, null); return false; }
    this.change(patch, view); return true;
  }
  saveNew = () => {
    const name = this.named(); if (!name) return; const id = newId('I'), { addTo, role } = this.state; this.cam.dragged = false;
    if (this.edit({ type: 'add', id, fam: newId('F'), to: addTo, role, name }, { sheet: null, open: id, folded: {}, line: null }, () => this.focusOn(id))) this.say(`${fullName({ ...name, suffix: '' })} added`);
  };
  saveName = () => { const name = this.named(), id = this.state.open; if (name) this.edit({ type: 'rename', id, name }, { sheet: null }, () => this.focusOn(id)); };
  remove = () => {
    if (!this.state.sure) { this.setState({ sure: true }); return; }
    const id = this.state.open, name = fullName(this.tree.people.get(id)), k = kin(this.ix, id), next = [...k.parents, ...k.partners, ...k.children, ...k.siblings][0];
    if (this.tree.people.size === 1) { this.say('A tree needs at least one person'); return; }
    if (this.edit({ type: 'remove', id }, { sheet: null, open: null, sure: false }, () => (next ? this.focusOn(next, clamp(this.cam.z, 0.6, 1)) : this.fitting()))) this.say(`${name} removed`);
  };

  /* ---------- the sheet ---------- */
  mid() { return this.cam.H * 0.36; }
  sheetTop() { return this.wide || this.state.snap === 'full' ? 0 : this.mid(); }
  setSheet = (el) => {
    if (this.sheetEl === el) return; this.sheetEl = el; if (!el) return;
    el.addEventListener('pointerdown', this.sheetDown); el.addEventListener('pointermove', this.sheetMove); el.addEventListener('pointerup', this.sheetUp); el.addEventListener('pointercancel', this.sheetUp);
    if (!this.wide) { el.style.transition = 'none'; el.style.transform = `translate3d(0,${el.offsetHeight + 30}px,0)`; void el.offsetHeight; } this.placeSheet(true);
  };
  placeSheet(glide) { const el = this.sheetEl; if (!el) return; el.style.transition = glide && !this.cam.still.matches ? 'transform .28s cubic-bezier(.2,.8,.2,1)' : 'none'; el.style.transform = `translate3d(0,${this.sheetTop()}px,0)`; if (this.sheetBody) this.sheetBody.style.maxHeight = this.sheetTop() ? `calc(100% - ${this.sheetTop()}px - 80px)` : ''; }
  sheetDown = (e) => { if (this.wide || (e.pointerType === 'mouse' && e.button) || !e.target.closest('[data-grab]') || e.target.closest('button')) return; this.pull = { y0: e.clientY, base: this.sheetTop(), id: e.pointerId, y: this.sheetTop(), trail: [{ y: e.clientY, t: performance.now() }] }; };
  sheetMove = (e) => {
    const g = this.pull; if (!g || g.id !== e.pointerId) return;
    if (!g.on) { if (Math.abs(e.clientY - g.y0) < 7) return; g.on = true; g.y0 = e.clientY; this.sheetEl.style.transition = 'none'; try { this.sheetEl.setPointerCapture(e.pointerId); } catch { /* already gone */ } if (document.activeElement) document.activeElement.blur(); }
    g.y = g.base + e.clientY - g.y0; if (g.y < 0) g.y *= 0.2; this.sheetEl.style.transform = `translate3d(0,${g.y}px,0)`; g.trail.push({ y: e.clientY, t: performance.now() }); while (g.trail.length > 2 && g.trail[g.trail.length - 1].t - g.trail[0].t > 90) g.trail.shift();
  };
  sheetUp = () => { const g = this.pull; this.pull = null; if (!g || !g.on) return; const a = g.trail[0], b = g.trail[g.trail.length - 1], v = b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0, to = g.y + v * 180; if (to > g.base + this.cam.H * 0.22) this.closeSheet(); else if (this.state.sheet === 'files' && to < this.mid() / 2) this.setState({ snap: 'full' }, () => this.placeSheet(true)); else this.placeSheet(true); };
  show(sheet, snap, extra) {
    clearTimeout(this.timers.shut); const patch = { sheet, snap, sure: false, hint: '', ...extra }, then = () => { this.placeSheet(true); if (this.sheetBody) this.sheetBody.scrollTop = 0; if (sheet === 'search' || (sheet === 'new' && this.wide)) this.later('focus', 320, () => { const i = document.getElementById(sheet === 'search' ? 'q' : 'given'); if (i) i.focus({ preventScroll: true }); }); };
    if (this.state.stage === 'tree') this.change(patch, null, then); else this.setState(patch, then); if (this.mini) this.mini.style.opacity = 0;
  }
  closeSheet = () => {
    if (!this.state.sheet) return; if (document.activeElement) document.activeElement.blur(); const o = this.state.open, back = () => { const patch = { sheet: null, sure: false }; if (this.state.stage === 'tree') this.change(patch, o ? () => this.focusOn(o, Math.max(1, this.cam.z)) : null); else this.setState(patch); };
    if (this.wide || !this.sheetEl || this.cam.still.matches) { back(); return; }
    this.sheetEl.style.transition = 'transform .24s cubic-bezier(.4,0,1,1)'; this.sheetEl.style.transform = `translate3d(0,${this.cam.H}px,0)`; this.later('shut', 230, back);
  };
  openFiles = () => { this.show('files', 'mid'); if (this.store.id) this.listFiles(); };

  /* ---------- drawing ---------- */
  render(_, S) {
    return html`<div ref=${(el) => { this.root = el || this.root; }} style="height:100%" class=${S.sheet ? 'with-sheet' : ''}>
      ${S.stage === 'signin' && html`<${SignIn} app=${this} S=${S} />`}${S.stage === 'setup' && html`<${Setup} app=${this} S=${S} />`}${S.stage === 'shared' && html`<${Shared} app=${this} S=${S} />`}
      ${S.stage === 'tree' && this.stage(S)}
      ${S.sheet && html`${S.snap === 'full' && html`<button type="button" class="scrim fade" aria-label="Close panel" tabindex="-1" onClick=${this.closeSheet}></button>`}<${Sheet} key=${S.sheet} app=${this} S=${S} />`}
      ${S.toast && html`<div class=${`toast fade ${S.stage}`} role="status">${S.toast}</div>`}
      <input type="file" hidden aria-hidden="true" tabindex="-1" ref=${(el) => { this.input = el; }} onChange=${this.imported} />
    </div>`;
  }
  direct(id) { // the open person's own line, up and down
    const people = new Set([id]), kids = new Set(), fams = new Set(), { from, famsOf } = this.ix, seen = new Set(), sunk = new Set();
    const up = (i) => { if (seen.has(i)) return; seen.add(i); (from.get(i) || []).forEach((f) => { kids.add(f.id + i); fams.add(f.id); f.parents.forEach((p) => { people.add(p); up(p); }); }); };
    const down = (i) => { if (sunk.has(i)) return; sunk.add(i); (famsOf.get(i) || []).forEach((f) => { fams.add(f.id); f.parents.forEach((p) => people.add(p)); f.kids.forEach((k) => { people.add(k); kids.add(f.id + k); down(k); }); }); };
    up(id); down(id); return { people, kids, fams };
  }
  drawing(S) { // lines and fold buttons
    const m = this.drawn; if (m && !this.move && m.L === this.L && m.open === S.open && m.tree === this.tree) return m;
    const hot = S.open ? this.direct(S.open) : null, base = [], strong = [], folds = [], at = this.L.at;
    this.L.links.forEach((l) => {
      const f = l.fam, isHot = hot && hot.fams.has(f.id), s = stem(l, this.pos); (isHot ? strong : base).push(couplePath(l, this.pos));
      l.kids.forEach((k) => (hot && hot.kids.has(f.id + k) ? strong : base).push(childPath(l, k, this.pos)));
      if (!l.stem || !f.kids.length) return; const shut = !!S.folded[f.id]; if (!shut && !l.kids.length) return;
      let hidden = 0; if (shut) { const seen = new Set(), dive = (g) => g.kids.forEach((k) => { if (seen.has(k) || at.has(k)) return; seen.add(k); (this.ix.famsOf.get(k) || []).forEach((h) => { h.parents.forEach((q) => { if (!at.has(q)) seen.add(q); }); dive(h); }); }); dive(f); hidden = seen.size; if (!hidden) return; }
      const a = this.pos(l.stem), b = l.other && l.mode === 'pair' ? this.pos(l.other) : a, y = l.kids.length ? Math.min(...l.kids.map((k) => this.pos(k).y)) - l.rise + 26 : Math.max(a.y + a.h, b.y + b.h) + 26;
      if (!l.kids.length) base.push(`M${s.x} ${s.y}V${y}`); folds.push({ f, x: s.x - 24, y: y - 22, shut, hidden });
    });
    return (this.drawn = { L: this.L, open: S.open, tree: this.tree, base: SVG(base.join('')), strong: SVG(strong.join('')), folds, hot });
  }
  minimap() { const m = this.mapped; if (m && m.L === this.L && m.me === this.me) return m; const dot = (a) => `M${a.x + a.w / 2 - 52} ${a.y + 52}a52 52 0 1 0 104 0a52 52 0 1 0-104 0z`, me = this.me, b = this.L.box; let d = ''; this.L.at.forEach((a, id) => { if (id !== me) d += dot(a); }); return (this.mapped = { L: this.L, me, d: SVG(d), mine: SVG(me && this.L.at.has(me) ? dot(this.L.at.get(me)) : ''), box: `${b.x0 - 40} ${b.y0 - 40} ${b.x1 - b.x0 + 80} ${b.y1 - b.y0 + 80}`, stroke: Math.max(8, (b.x1 - b.x0) / 95) }); }
  sync() {
    const st = this.store, t = st.savedAt && new Date(st.savedAt), age = t ? Date.now() - t : 0, when = !t ? '' : age < 90000 ? 'just now' : age < 8e7 && t.getDate() === new Date().getDate() ? t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : t.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    if (!st.id) return ['Sample · not saved', 'var(--pc-faint)'];
    if (st.status === 'saving' || st.status === 'waiting') return ['Saving to Drive…', 'var(--pc-mustard)'];
    if (st.status === 'offline') return [st.pending.length ? 'Offline · kept on this device' : 'Offline', 'var(--pc-mustard)'];
    if (st.status === 'signin') return [st.pending.length ? 'Not saved to Drive yet' : 'Not connected to Drive', 'var(--pc-mustard)'];
    if (st.status === 'failed') return ['Not saved', 'var(--pc-error)'];
    return [st.canEdit ? `Saved to Drive ${when}` : 'View only', 'var(--pc-ok)'];
  }
  stage(S) {
    const { cam, L, tree } = this, big = tree.people.size > BIG, D = this.drawing(S), M = this.minimap(), st = this.store, [text, dot] = this.sync(), n = st.pending.length;
    let ids = [...L.at.keys()], only = '';
    if (big) { only = this.lod(); const w = cam.W / cam.z, h = cam.H / cam.z, x = -cam.x / cam.z, y = -cam.y / cam.z, W = (this.window = { lod: only, x0: x - w * 0.5, y0: y - h * 0.5, x1: x + w * 1.5, y1: y + h * 1.5 }); ids = ids.filter((i) => { const a = L.at.get(i); return a.x < W.x1 && a.x + a.w > W.x0 && a.y < W.y1 && a.y + a.h > W.y0; }); }
    const card = S.sheet ? null : S.open, warn = st.status === 'signin' ? [n ? (n === 1 ? '1 change is waiting' : `${n} changes are waiting`) : 'Not connected to Drive', 'Reconnect', this.reconnect] : st.status === 'failed' ? [st.problem, 'Try again', () => (n ? st.flush() : st.refresh())] : null;
    return html`<main class="stage">
      <div class="view" ref=${this.setView}><div class="world" ref=${this.setWorld}>
        <svg class="lines" width="10" height="10" aria-hidden="true"><path d=${D.base} opacity=${S.open || S.line != null ? 0.45 : 1} /><path class="hot" d=${D.strong} /></svg>
        ${D.folds.map((f) => html`<button type="button" class="fold" key=${f.f.id} aria-expanded=${String(!f.shut)} aria-label=${`${f.shut ? `Show ${f.hidden}` : 'Fold the branch'} below ${f.f.parents.map((p) => shortName(tree.people.get(p))).join(' and ')}`} style=${{ transform: `translate(${f.x}px,${f.y}px)` }} onClick=${() => this.fold(f.f)}><span>${f.shut ? '+' + f.hidden : html`<${Icon} i="minus" />`}</span></button>`)}
        ${ids.map((id) => {
          const p = tree.people.get(id), a = this.pos(id), hue = this.hue(p), dim = (D.hot && !D.hot.people.has(id)) || (S.line != null && this.lineKey(p) !== S.line);
          return id === card ? html`<${Card} key=${id} app=${this} S=${S} p=${p} x=${a.x} y=${a.y} w=${a.w} h=${a.h} hue=${hue} />` : html`<${Person} key=${id} app=${this} p=${p} x=${a.x} y=${a.y} w=${a.w} h=${a.h} o=${(a.o ?? 1) * (dim ? 0.38 : 1)} hue=${hue} me=${id === this.me} halo=${id === S.open} only=${only} />`;
        })}
      </div></div>
      <div class="top"><div><button type="button" class="title" aria-label=${`${st.title}. ${text}. Open your trees`} onClick=${this.openFiles}><span><b class="cut">${st.title}</b><span class="cut" style=${{ '--dot': dot }}>${text}</span></span><${Icon} i="down" /></button>
        <button type="button" class="round dark" aria-label="Find a person" onClick=${() => this.show('search', 'full', { q: '' })}><${Icon} i="find" /></button></div>
        ${warn ? html`<div class="callout fade" role="status"><span>${warn[0]}</span><button type="button" class="btn" onClick=${warn[2]}>${warn[1]}</button></div>` : tree.people.size > 6 && this.lines.length > 1 && (!S.sheet || S.wide) && html`<div class="chips" role="group" aria-label="Highlight a family line">${this.lines.map((l) => html`<button type="button" class="chip" key=${l.key} aria-pressed=${String(S.line === l.key)} style=${{ '--c': l.hue }} onClick=${() => this.pickLine(l)}>${l.name} <span>${l.ids.length}</span></button>`)}</div>`}
      </div>
      <div class="mini" aria-hidden="true" ref=${(el) => { this.mini = el; }}><svg viewBox=${M.box}><path d=${M.d} fill="var(--pc-faint)" /><path d=${M.mine} fill="var(--pc-mustard)" /><rect ref=${(el) => { this.frameRect = el; }} rx="20" fill="var(--pc-indigo)" fill-opacity=".12" stroke="var(--pc-indigo)" stroke-width=${M.stroke} /></svg></div>
      <div class="bottom"><button type="button" class="round" aria-label="See the whole tree" onClick=${this.fitAll}><${Icon} i="fit" /></button>
        <div class="zoom" role="group" aria-label="Zoom"><button type="button" class="bare" aria-label="Zoom out" onClick=${() => cam.zoomBy(1 / 1.4)}><${Icon} i="minus" /></button><button type="button" class="bare mono" aria-label="Zoom to 100%" onClick=${() => cam.zoomAt(cam.W / 2, cam.H / 2, 1, 240)}><span ref=${(el) => { this.percent = el; if (el) el.textContent = Math.round(cam.z * 100) + '%'; }}></span></button><button type="button" class="bare" aria-label="Zoom in" onClick=${() => cam.zoomBy(1.4)}><${Icon} i="plus" /></button></div>
        ${st.canEdit && html`<button type="button" class="round go" aria-label=${S.open ? `Add a relative of ${shortName(tree.people.get(S.open))}` : 'Add a relative'} onClick=${this.askAdd}><${Icon} i="plus" /></button>`}</div>
      ${S.hint && !S.sheet && !S.open && html`<div class="hint fade"><p>${S.hint}</p></div>`}
    </main>`;
  }
}

render(html`<${App} ref=${(a) => { if (a) window.familyTree = a; }} />`, document.getElementById('app'));
