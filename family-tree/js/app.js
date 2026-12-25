import { html, render, Component } from './vendor/preact-htm.js';
import config from '../config.js';
import { Drive } from './drive.js';
import { Store, titleOf } from './store.js';
import { Camera, clamp, easeOut, easeInOut } from './camera.js';
import { layout, CELL, couplePath, childPath } from './layout.js';
import { index, kin } from './relate.js';
import { decode, parse, serialize, read, details, blank, newId, placeFor, namesToFix, fullName, shortName, NotGedcom } from './ged.js';
import { ageOf, readDate } from './age.js';
import { toGed, fromGed } from './dates.js';
import { SignIn, Intro, Setup, Shared, Person, Card, CardBody, Sheet, Icon } from './views.js';

const CARD = 304, BIG = 400; // past this many people, only what's on screen is drawn
const HUES = ['06', '16', '12', '10', '18', '08'].map((n) => `var(--pc-cat-${n})`), OTHER = 'var(--pc-cat-20)';
const EMPTY = { given: '', surname: '', surnameFirst: false };
const storage = (() => { try { localStorage.setItem('ft.test', '1'); localStorage.removeItem('ft.test'); return localStorage; } catch { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; } })();
const SVG = (d) => d || 'M0 0';

class App extends Component {
  state = { stage: 'start', step: 0, trouble: '', troubleText: '', files: [], made: false, shared: '', busy: false, open: null, line: null, sheet: null, snap: 'full', role: 'child', addTo: null, form: EMPTY, q: '', hint: '', toast: '', sure: false, wide: false };
  timers = {};
  drive = new Drive(config, storage);
  store = new Store(this.drive, storage, (note) => this.stored(note), layout);
  cam = new Camera({ box: () => this.L.box, minZoom: () => Math.min(0.5, this.fitting().z * 0.75), draw: () => this.draw(), frame: (now) => this.frame(now), touched: () => { if (this.state.hint) this.setState({ hint: '' }); }, tapped: () => (this.state.sheet ? this.leaveSheet() : this.closeCard()) });

  /* ---------- starting up ---------- */
  componentDidMount() {
    this.measure(); new ResizeObserver(() => this.resized()).observe(this.root);
    const vv = window.visualViewport; if (vv) { const f = () => { this.root.style.setProperty('--kb', Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) + 'px'); }; vv.addEventListener('resize', f); vv.addEventListener('scroll', f); }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !this.heed()) this.store.refresh(); });
    window.addEventListener('storage', (e) => { if (e.key === 'ft.google' || e.key === null) this.heed(); });
    window.addEventListener('online', () => this.store.refresh());
    window.addEventListener('hashchange', () => { const id = this.sharedId(); if (id) this.arrive(id); });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (this.state.sheet) this.leaveSheet(); else this.closeCard(); } if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && this.canUndo) { e.preventDefault(); this.undo(); } });
    window.addEventListener('beforeunload', (e) => { if (this.store.unkept) e.preventDefault(); });
    if (this.drive.configured) this.drive.prepare().catch(() => {});
    const shared = this.sharedId(), last = storage.getItem('ft.last');
    if (shared) this.arrive(shared);
    else if (last && this.drive.known && this.store.openRemembered(last) && this.reopen()) { if (this.drive.signedIn) { this.store.refresh(); this.listFiles(); } else this.store.set('signin'); } else if (this.drive.signedIn) this.setup();
    else this.setState({ stage: this.front });
  }
  reopen() { // a tree that can't be drawn must not keep the app from starting
    try { this.enter(); return true; } catch { this.store.close(); this.tree = this.L = null; storage.removeItem('ft.last'); return false; }
  }
  heed() { // signing out in one tab signs out the others too
    const did = this.drive.heed(); if (did === 'left') this.leave(); else if (did === 'other') location.reload(); return !!did;
  }
  get front() { return this.drive.greeted ? 'intro' : 'signin'; }
  sharedId() { const m = /^#open=([\w-]{10,})$/.exec(location.hash); return m ? m[1] : ''; }
  arrive(id) { this.setState({ shared: id }); if (this.drive.signedIn) this.openShared(id); else this.setState({ stage: this.front }); }
  later(k, ms, f) { clearTimeout(this.timers[k]); this.timers[k] = setTimeout(f, ms); }
  say(toast, ms = 3200) { this.setState({ toast }); this.later('toast', ms, () => this.setState({ toast: '' })); }
  measure() { const c = this.cam; c.W = this.root.clientWidth || innerWidth; c.H = this.root.clientHeight || innerHeight; this.wide = c.W >= 820; if (this.wide !== this.state.wide) this.setState({ wide: this.wide }); }
  resized() { const c = this.cam, { W, H } = c, { open, sheet } = this.state; this.measure(); if (W === c.W && H === c.H) return; c.x += (c.W - W) / 2; c.y += (c.H - H) / 2; if (this.L) this.draw(); this.placeSheet(false); if (open && !sheet && this.L) { this.forceUpdate(); if (W !== c.W) this.cam.to(this.focusOn(open, clamp(c.z, 1, 1.25))); } }

  /* ---------- Google ---------- */
  signIn = async (choose = false) => { // who they are, then the intro page; straight on if Drive was allowed before
    const asked = this.drive.signIn({ drive: false, choose }); this.setState({ busy: true });
    try { await asked; this.store.close(); await this.drive.profile().catch(() => {}); } catch (e) { this.setState({ busy: false }); this.say(this.why(e)); return; }
    this.setState({ busy: false }); if (this.drive.signedIn) await this.setup(); else this.setState({ stage: 'intro', toast: '' });
  };
  allowDrive = async () => {
    const asked = this.drive.signIn(); this.setState({ busy: true }); // asked first: the window has to come straight from the tap
    try { await asked; } catch (e) {
      this.setState({ busy: false });
      if (e.kind === 'declined') this.setState({ stage: 'setup', step: 1, trouble: 'declined', files: [], toast: '' });
      else this.say(this.why(e)); return;
    }
    this.setState({ busy: false }); await this.setup();
  };
  reconnect = async () => { const asked = this.drive.signIn(); try { await asked; this.store.refresh(); this.listFiles(); } catch (e) { this.say(this.why(e)); } };
  why(e) { if (e.kind === 'left') return ''; return { account: `That’s a different account. Choose ${this.drive.email || 'the one you signed in with'}.`, big: 'That tree is too big to open here.', offline: 'No connection. Try again when you’re online.', closed: 'Sign-in was closed before it finished.', blocked: 'The sign-in window was blocked. Allow pop-ups for this page, then try again.', declined: 'Drive access wasn’t given.', busy: 'Drive is busy. Try again in a moment.', signin: 'Sign in again to reach Drive.', missing: 'That file isn’t in Drive any more, or isn’t shared with this account.', off: 'The Google Drive API isn’t turned on for this app’s Google project. Whoever set the app up can turn it on in Google Cloud.', denied: 'This account isn’t allowed to open that file.' }[e.kind] || (e instanceof NotGedcom ? e.message : `Something went wrong${e.message ? `: ${e.message}` : ''}`); }
  setup = async () => {
    this.setState({ stage: 'setup', step: 1, trouble: '', files: [], sheet: null, toast: '' });
    try {
      await this.drive.whoami(); this.setState({ step: 2 });
      const { made } = await this.drive.folder(); this.setState({ step: 3, made });
      const files = await this.drive.list(); this.setState({ step: 4, files });
      if (this.state.shared) await this.openShared(this.state.shared); else if (files.length === 1) await this.open(files[0].id);
    } catch (e) { if (e.kind !== 'left') this.setState(e.kind === 'signin' ? { stage: 'signin' } : { trouble: e.kind === 'declined' ? 'declined' : 'other', troubleText: this.why(e) }); }
  };
  async listFiles() { try { this.setState({ files: await this.drive.list() }); } catch { /* the sheet says how to reconnect */ } }
  async work(f) { if (this.state.busy) return; this.setState({ busy: true }); try { return await f(); } catch (e) { this.say(this.why(e)); if (e.kind === 'signin' && this.state.stage !== 'tree') this.setState({ stage: 'signin' }); } finally { this.setState({ busy: false }); } }
  open = (id) => this.work(async () => { await this.store.open(id); this.enter(); });
  openShared = async (id) => {
    try { await this.store.open(id); this.doneSharing(); this.enter(); } catch (e) { if (e.kind === 'left') return; if (e.kind === 'missing' || e.kind === 'denied') this.setState({ stage: 'shared' }); else { this.say(this.why(e)); this.setState({ stage: e.kind === 'signin' ? 'signin' : 'shared' }); } }
  };
  doneSharing() { this.setState({ shared: '' }); if (this.sharedId()) history.replaceState(null, '', location.pathname + location.search); }
  skipShared = () => { this.state.shared = ''; this.doneSharing(); this.setup(); };
  pick = (fileId) => this.work(async () => { if (!this.drive.signedIn) await this.drive.signIn(); const id = await this.drive.pick(fileId); if (!id) return; await this.store.open(id); this.doneSharing(); this.enter(); this.listFiles(); });
  chooseFile = () => { this.input.value = ''; this.input.click(); };
  imported = (e) => { const file = e.target.files[0]; if (!file) return; const asked = this.drive.signedIn ? null : this.drive.signIn(); this.work(async () => { const text = serialize(parse(decode(await file.arrayBuffer()))); if (asked) await asked; await this.store.create(/\.ged(com)?$/i.test(file.name) ? file.name : file.name.replace(/\.\w+$/, '') + '.ged', text); this.enter(); this.listFiles(); }); };
  askNew = () => this.show('new', 'full', { form: EMPTY });
  saveTree = () => {
    const f = this.named(); if (!f) return; const asked = this.drive.signedIn ? null : this.drive.signIn();
    this.work(async () => {
      if (asked) await asked; const { doc, id } = blank(f), p = read(doc).people.get(id), base = p.surname ? `${p.surname} family` : `${p.given}’s family`, taken = new Set(this.state.files.map((x) => x.name.toLowerCase())); let name = base; for (let n = 2; taken.has(name.toLowerCase() + '.ged'); n++) name = `${base} ${n}`;
      await this.store.create(name + '.ged', serialize(doc)); this.enter(); this.listFiles();
    });
  };
  askFix = () => { const list = namesToFix(this.store.doc); if (list.length) this.show('fix', 'full', { form: { list, keep: {} } }); else this.say('No names to fix'); };
  saveFix = () => { // one edit for all of them
    const { list, keep } = this.state.form, ids = (kept) => list.filter((n) => !!keep[n.id] === kept).map((n) => n.id), split = ids(false);
    if (this.edit({ type: 'names', split, keep: ids(true) }, { sheet: null }, null)) this.say(split.length ? `${split.length} ${split.length === 1 ? 'name' : 'names'} fixed` : 'Names kept');
  };
  askRename = () => this.show('rename', 'full', { form: { file: this.store.title } });
  saveRename = () => {
    const st = this.store, title = titleOf(this.state.form.file.trim()).trim(); if (!title) { this.say('Give the file a name first'); return; } if (title === st.title) { this.closeSheet(); return; }
    if (this.state.files.some((f) => f.id !== st.id && titleOf(f.name).toLowerCase() === title.toLowerCase())) { this.say('Another of your trees already has that name'); return; }
    const asked = this.drive.signedIn ? null : this.drive.signIn();
    this.work(async () => {
      if (asked) { await asked; st.refresh(); }
      try { await st.rename(title); if (!st.id) return; } catch (e) { if (e.kind !== 'denied') throw e; this.say('You can’t rename this file. Ask whoever shared it.'); return; }
      this.closeSheet(); this.say(`Renamed to ${st.name}`); this.listFiles();
    });
  };
  signOut = () => {
    if (this.store.waiting() && !this.state.sure) { this.setState({ sure: true }); return; }
    this.leave();
  };
  leave() {
    this.drive.forget(); this.store.leave(); Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k) => k && k.startsWith('ft.')).forEach((k) => storage.removeItem(k));
    this.tree = null; this.setState({ stage: 'signin', sheet: null, open: null, files: [], sure: false }); document.title = 'Family tree';
  }
  copyLink = async () => { const url = `${location.origin}${location.pathname}#open=${this.store.id}`; try { await navigator.clipboard.writeText(url); this.say('Link copied'); } catch { this.say(url, 12000); } };

  /* ---------- the open tree ---------- */
  enter() {
    const st = this.store; document.title = `${st.title} · Family tree`; this.cam.stop(); this.move = null; this.take(st.tree);
    const next = { ...this.state, stage: 'tree', open: null, sheet: null, line: null, sure: false, q: '' }; this.L = this.arrange(next);
    try { storage.setItem('ft.last', st.id); } catch { /* fine */ } // only once it is known to draw
    const n = this.tree.people.size;
    this.setState({ ...next, hint: n ? 'Drag to move · pinch to zoom · tap a person' : '' }, () => {
      const all = this.fitting(); this.cam.to(all); if (n && all.z < 0.16) this.cam.to(this.focusOn(this.tree.people.keys().next().value, 0.6)); // too big to read whole: begin at the first person in the file
      this.later('hint', 8000, () => this.setState({ hint: '' })); });
  }
  take(tree) { // everything worked out once per change to the tree
    this.tree = tree; this.ix = index(tree);
    const by = new Map(); tree.people.forEach((p) => { const k = p.surname.toLowerCase(); if (k) (by.get(k) || by.set(k, []).get(k)).push(p); });
    const order = [...by.keys()], top = order.filter((k) => by.get(k).length > 1).sort((a, b) => by.get(b).length - by.get(a).length || order.indexOf(a) - order.indexOf(b)).slice(0, HUES.length);
    this.lines = top.map((k, i) => ({ key: k, name: by.get(k)[0].surname, hue: HUES[i], ids: by.get(k).map((p) => p.id) })); this.hues = new Map(this.lines.map((l) => [l.key, l.hue]));
    const rest = [...tree.people.values()].filter((p) => !this.hues.has(p.surname.toLowerCase())); if (rest.length) this.lines.push({ key: '', name: 'Other lines', hue: OTHER, ids: rest.map((p) => p.id) });
  }
  hue(p) { return this.hues.get(p.surname.toLowerCase()) || OTHER; }
  lineKey(p) { const k = p.surname.toLowerCase(); return this.hues.has(k) ? k : ''; }
  kinCount(id) { return new Set(Object.values(kin(this.ix, id)).flat()).size; }
  kinRows(id) { // full names, one per line
    const k = kin(this.ix, id), row = (i) => ({ id: i, full: fullName(this.tree.people.get(i)) });
    return [['Parents', 'Parent', k.parents], ['Partners', 'Partner', k.partners], ['Siblings', 'Sibling', k.siblings], ['Children', 'Child', k.children]].filter((g) => g[2].length).map(([many, one, ids]) => ({ title: ids.length > 1 ? many : one, rows: ids.map(row) }));
  }
  cardHeight(id) { // measured, not estimated: a name, an age or a message can wrap
    const ruler = document.createElement('div'); ruler.className = 'card ruler'; ruler.style.width = CARD + 'px'; document.body.append(ruler);
    render(html`<${CardBody} app=${this} p=${this.tree.people.get(id)} />`, ruler); const h = ruler.offsetHeight; render(null, ruler); ruler.remove(); return h;
  }
  arrange(S) { const big = S.sheet ? null : S.open, size = (id) => (id === big ? { w: CARD, h: this.cardHeight(id) } : { w: CELL, h: CELL }); return layout(this.tree, { size }); }
  pos = (id) => { // where someone is right now, part-way through a move included
    const b = this.L.at.get(id); if (!b || !this.move) return b; const a = this.move.from.get(id), e = this.move.e;
    return a ? { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, w: a.w + (b.w - a.w) * e, h: a.h + (b.h - a.h) * e, o: 1 } : { ...b, y: b.y - 28 * (1 - e), o: e };
  };
  change(patch, view, then) { // any change that moves people: they and the camera travel together
    const from = new Map(); if (this.L) this.L.at.forEach((_, id) => from.set(id, this.pos(id)));
    if (this.store.tree && this.tree !== this.store.tree) this.take(this.store.tree);
    const next = { ...this.state, ...patch }; if (next.open && !this.tree.people.has(next.open)) { next.open = patch.open = null; } const about = { edit: next.form.id, add: next.addTo }[next.sheet]; if (about && !this.tree.people.has(about)) patch.sheet = next.sheet = null;
    this.L = this.arrange(next); this.move = this.cam.still.matches || this.tree.people.size > BIG ? null : { from, t0: performance.now(), e: 0 };
    this.setState(patch, then); if (view) this.cam.to(view(this.L), 320); this.cam.run();
  }
  frame(now) { if (!this.move) return false; const t = clamp((now - this.move.t0) / 320, 0, 1); this.move.e = easeOut(t); if (t >= 1) this.move = null; this.forceUpdate(); return t < 1; }
  stored(note) { // the store says something changed
    if (this.quiet) return; const st = this.store; if (this.state.stage === 'tree' && st.name) document.title = `${st.title} · Family tree`;
    if (this.state.stage === 'tree' && st.tree && this.tree && st.tree !== this.tree) this.change({}, null); else this.forceUpdate();
    if (note && note.updated) this.say('Updated with changes from Drive'); if (note && note.merged) this.say(note.lost ? 'Someone else changed this tree. One of your changes no longer fits it.' : 'Someone else changed this tree too. Both sets of changes are in.', 4500);
  }

  /* ---------- views of the tree ---------- */
  area(sheet) { const c = this.cam, top = 118, bottom = c.H - 92, W = this.wide && sheet ? c.W - 400 : c.W; return { cx: W / 2, cy: (top + bottom) / 2, w: W, h: bottom - top }; }
  bounds(ids) { const A = ids.map((i) => this.L.at.get(i)).filter(Boolean); return A.length ? { x0: Math.min(...A.map((a) => a.x)), y0: Math.min(...A.map((a) => a.y)), x1: Math.max(...A.map((a) => a.x + a.w)), y1: Math.max(...A.map((a) => a.y + a.h)) } : this.L.box; }
  around(b, max = 1, min = 0.04) { const r = this.area(this.state.sheet), z = clamp(Math.min((r.w - 36) / (b.x1 - b.x0), (r.h - 12) / (b.y1 - b.y0)), min, max); return { z, x: r.cx - (z * (b.x0 + b.x1)) / 2, y: r.cy - (z * (b.y0 + b.y1)) / 2 }; }
  fitting() { return this.around(this.L.box); }
  tall(id) { const p = this.L.at.get(id); return !!p && p.h > this.area().h; } // a card too big for the screen puts its buttons first
  focusOn(id, z = 1, sheet = null) { const p = this.L.at.get(id); if (!p) return this.cam.at; const r = this.area(sheet), y = p.h * z > r.h ? r.cy - r.h / 2 - z * p.y : r.cy - z * (p.y + p.h / 2); return { z, x: r.cx - z * (p.x + p.w / 2), y }; }
  fitAll = () => this.cam.to(this.fitting(), 420, easeInOut);
  lod(z = this.cam.z) { return z < 0.42 ? 'far' : z < 0.76 ? 'mid' : 'near'; }
  draw() {
    const { x, y, z } = this.cam; if (!this.world || !this.cam.view || !this.L) return;
    const s = this.world.style, lod = this.lod(); s.transform = `translate3d(${x}px,${y}px,0) scale(${z})`; s.setProperty('--sw', Math.max(1.75, 1.2 / z)); this.world.dataset.lod = lod;
    s.willChange = 'transform'; this.later('sharp', 180, () => { if (this.world) this.world.style.willChange = 'auto'; });
    if (this.percent) this.percent.textContent = Math.round(z * 100) + '%';
    if (this.frameRect) Object.entries({ x: -x / z, y: -y / z, width: this.cam.W / z, height: this.cam.H / z }).forEach(([k, n]) => this.frameRect.setAttribute(k, n));
    if (this.mini && !this.state.sheet && !this.state.hint && this.L.at.size > 6) { this.mini.style.opacity = 1; this.later('mini', 1100, () => { if (this.mini) this.mini.style.opacity = 0; }); }
    if (this.tree.people.size > BIG) { const w = this.window; if (!w || w.lod !== lod || -x / z < w.x0 || -y / z < w.y0 || (this.cam.W - x) / z > w.x1 || (this.cam.H - y) / z > w.y1) this.forceUpdate(); }
  }
  setView = (el) => { if (this.cam.view && this.cam.view !== el) this.cam.detach(); if (el && this.cam.view !== el) { this.cam.attach(el); this.draw(); } };
  setWorld = (el) => { this.world = el; if (el) this.draw(); };

  /* ---------- getting around ---------- */
  select(id) {
    if (this.cam.dragged) return; const { sheet } = this.state;
    if (sheet === 'edit' || sheet === 'add') { if (!this.unsaved()) (sheet === 'edit' ? this.editPerson(id) : this.addNextTo(id)); return; } // the panel beside the tree moves on to them
    this.change({ open: id, line: null, hint: '' }, () => this.focusOn(id, clamp(Math.min(this.cam.z, this.area().h / this.L.at.get(id).h), 1, 1.25)));
  }
  goTo(id) { // from a list or a card
    this.cam.dragged = false; this.change({ open: id, line: null, sheet: null }, () => this.focusOn(id)); if (this.cam.trip) Object.assign(this.cam.trip, { ms: 560, ease: easeInOut });
  }
  hold(id, L) { const a = this.pos(id), c = this.cam, mx = (a.x + a.w / 2) * c.z + c.x, my = a.y * c.z + c.y; return () => { const b = this.L.at.get(id); return b ? { z: c.z, x: mx - (b.x + b.w / 2) * c.z, y: my - b.y * c.z } : c.at; }; } // keeps someone still on screen while the rest moves
  closeCard = () => { const id = this.state.open; if (id) this.change({ open: null }, this.hold(id)); };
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
  askAdd = () => { const to = this.state.open || (this.tree.people.size === 1 && this.tree.people.keys().next().value); if (!to) { this.say('Tap a person first, then add their relative'); return; } this.addNextTo(to); };
  addNextTo(to) { this.show('add', 'full', { open: this.state.open && to, addTo: to, role: 'child', form: { given: '', ...this.picks(to, 'child'), ...this.guess(to, 'child') } }); }
  loose(id) { return kin(this.ix, id).children.filter((k) => kin(this.ix, k).parents.length === 1); } // children with no other parent yet
  lone(id) { const { parents } = kin(this.ix, id); return parents.length === 1 ? parents[0] : null; }
  known(id) { const p = this.lone(id); return p ? kin(this.ix, p).partners.filter((q) => q !== id) : []; } // who could be the missing parent
  picks(to, role) { const k = role === 'parent' ? this.known(to) : []; return { into: null, skip: {}, who: k.length === 1 ? k[0] : null }; }
  sharing(S = this.state) { // children the new or picked parent would be a parent of too
    if (S.role === 'partner') return this.loose(S.addTo); return S.role === 'parent' && S.form.who ? this.loose(this.lone(S.addTo)).filter((k) => k !== S.addTo) : [];
  }
  families(id) { return (this.ix.famsOf.get(id) || []).map((f) => ({ id: f.id, with: f.parents.find((p) => p !== id) })); } // one for each partner, and one for children with no other parent
  setRole(role) { this.setState((s) => { const was = this.guess(s.addTo, s.role), touched = s.form.surname !== was.surname; return { role, form: { ...s.form, ...this.picks(s.addTo, role), ...(touched ? {} : this.guess(s.addTo, role)) } }; }); }
  askEdit = () => this.editPerson(this.state.open);
  editPerson(id) {
    const p = this.tree.people.get(id), d = details(this.store.doc, p.id), was = { given: p.given, surname: p.surname, surnameFirst: p.surnameFirst, birthDate: fromGed(d.birth), dead: d.dead, deathDate: fromGed(d.death) };
    this.show('edit', 'full', { open: id, form: { ...was, id, was, unsplit: d.unsplit } }); // the form knows whose it is, whoever is tapped meanwhile
  }
  reach() { if (!this.drive.signedIn) this.drive.signIn().catch((e) => { if (e.kind === 'account') this.say(this.why(e), 5000); }).then(() => this.store.flush()); }
  get canUndo() { return this.state.stage === 'tree' && !this.state.sheet && this.store.canEdit && this.store.past.length > 0; }
  undo = () => {
    this.reach(); const was = this.tree; this.quiet = true; const op = this.store.undo(); this.quiet = false;
    if (!op) { this.forceUpdate(); this.say('Can’t undo that. Someone else changed it since.'); return; }
    if (!op.id) { this.change({}, null); this.say('Undid fixing names'); return; } // an edit to many people at once
    const now = this.store.tree.people, who = shortName(was.people.get(op.id) || now.get(op.id) || op.name || {}), to = op.type === 'add' ? op.to : op.id; this.cam.dragged = false;
    this.change({ open: to, line: null }, () => this.focusOn(to));
    this.say(`Undid ${{ add: 'adding', remove: 'removing' }[op.type] || 'editing'} ${who}`);
  };
  edit(op, patch, view) { // on screen at once; the store keeps it safe and sends it to Drive
    this.reach();
    this.quiet = true; const ok = this.store.edit(op); this.quiet = false;
    if (!ok) { this.say('That change doesn’t fit the tree any more'); this.change({ sheet: null }, null); return false; }
    this.change(patch, view); return true;
  }
  saveNew = () => {
    const { addTo, role, form: { into, skip, who } } = this.state, kids = this.sharing().filter((k) => !skip[k]);
    if (role === 'parent' && who) {
      this.cam.dragged = false; if (this.edit({ type: 'adopt', id: addTo, lone: this.lone(addTo), parent: who, kids, fam: newId('F') }, { sheet: null, open: addTo, line: null }, () => this.focusOn(addTo))) this.say(`${fullName(this.tree.people.get(who))} added`); return;
    }
    const name = this.named(); if (!name) return; const id = newId('I');
    if (role === 'child' && !into && this.families(addTo).length > 1) { this.say('Pick the other parent first'); return; } this.cam.dragged = false;
    if (this.edit({ type: 'add', id, fam: newId('F'), to: addTo, role, name, ...(role === 'child' && into ? { into } : {}), ...(role === 'partner' ? { kids } : {}) }, { sheet: null, open: id, line: null }, () => this.focusOn(id))) this.say(`${fullName(this.tree.people.get(id))} added`);
  };
  saveEdit = () => { // sends only what was changed, so the rest stays as the file has it, even if someone else changes it meanwhile
    const f = this.state.form, { was, id } = f, name = this.named(); if (!name) return;
    const changed = (k) => f[k].trim() !== was[k], op = { type: 'edit', id }, wrong = (field, text) => { this.say(text, 5000); const el = document.getElementById(field); if (el) el.focus(); };
    if (f.unsplit || changed('given') || changed('surname') || name.surnameFirst !== was.surnameFirst) op.name = name;
    const date = (k) => (changed(k) ? { date: toGed(f[k]) } : {}), birth = date('birthDate'), death = f.dead ? { ...date('deathDate'), ...(was.dead ? {} : { dead: true }) } : was.dead ? { dead: false } : {};
    const now = new Date(), day = (d) => d && d.y * 10000 + d.m * 100 + d.d, today = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
    for (const [part, field, word] of [[birth, 'birthDate', 'birth date'], [death, 'deathDate', 'date of passing']]) {
      if (part.date === null) { wrong(field, `That ${word} isn’t clear. Write it like 14 Feb 1934, or just 1934.`); return; }
      if (part.date && day(readDate(part.date)) > today) { wrong(field, `That ${word} is in the future`); return; }
    }
    if (f.dead && (birth.date || death.date)) { // compared only as finely as both dates go, and not at all when one is rough
      const [b, d] = ['birthDate', 'deathDate'].map((k) => { const ged = toGed(f[k]); return ged && !/^(ABT|EST|CAL|BEF|AFT|BET|FROM)/.test(ged) && readDate(ged); });
      const k = b && d && ['y', 'm', 'd'].find((x) => !b[x] || !d[x] || b[x] !== d[x]);
      if (k && b[k] && d[k] && d[k] < b[k]) { wrong(death.date ? 'deathDate' : 'birthDate', 'The date of passing is before the birth date'); return; }
    }
    if (Object.keys(birth).length) op.birth = birth; if (Object.keys(death).length) op.death = death;
    if (op.name || op.birth || op.death) this.edit(op, { sheet: null, open: id }, () => this.focusOn(id)); else this.closeSheet();
  };
  remove = () => {
    if (!this.state.sure) { this.setState({ sure: true }); return; }
    const { id } = this.state.form, name = fullName(this.tree.people.get(id)), k = kin(this.ix, id), next = [...k.parents, ...k.partners, ...k.children, ...k.siblings][0];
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
  sheetUp = () => { const g = this.pull; this.pull = null; if (!g || !g.on) return; const a = g.trail[0], b = g.trail[g.trail.length - 1], v = b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0, to = g.y + v * 180; if (to > g.base + this.cam.H * 0.22 && !this.unsaved()) this.closeSheet(); else if (this.state.sheet === 'files' && to < this.mid() / 2) this.setState({ snap: 'full' }, () => this.placeSheet(true)); else this.placeSheet(true); };
  unsaved() { // true, with a word about it, when closing the panel would lose something typed
    const { sheet, form: f, addTo, role } = this.state, typed = {
      edit: () => Object.keys(f.was).some((k) => f[k] !== f.was[k]), add: () => f.given.trim() || f.into || Object.values(f.skip).some(Boolean) || f.surname !== this.guess(addTo, role).surname,
      new: () => f.given.trim() || f.surname.trim(), rename: () => f.file !== this.store.title, fix: () => Object.values(f.keep).some(Boolean)
    }[sheet];
    if (this.shutting || !typed || !typed()) return false; this.say('Save or cancel first'); return true;
  }
  leaveSheet = () => { if (!this.unsaved()) this.closeSheet(); }; // by tapping outside or Escape; Cancel and the cross always close
  show(sheet, snap, extra) {
    if (this.unsaved()) return;
    clearTimeout(this.timers.shut); this.shutting = false; const patch = { sheet, snap, sure: false, hint: '', ...extra }, then = () => { this.placeSheet(true); if (this.sheetBody) this.sheetBody.scrollTop = 0; const field = { search: 'q', rename: 'file', new: this.wide && 'given' }[sheet]; if (field) this.later('focus', 320, () => { const i = document.getElementById(field); if (i) i.focus({ preventScroll: true }); }); };
    if (this.state.stage === 'tree') this.change(patch, null, then); else this.setState(patch, then); if (this.mini) this.mini.style.opacity = 0;
  }
  closeSheet = () => {
    if (!this.state.sheet) return; if (document.activeElement) document.activeElement.blur(); const o = this.state.open, back = () => { this.shutting = false; const patch = { sheet: null, sure: false }; if (this.state.stage === 'tree') this.change(patch, o ? () => this.focusOn(o, Math.max(1, this.cam.z)) : null); else this.setState(patch); };
    if (this.wide || !this.sheetEl || this.cam.still.matches) { back(); return; }
    this.sheetEl.style.transition = 'transform .24s cubic-bezier(.4,0,1,1)'; this.sheetEl.style.transform = `translate3d(0,${this.cam.H}px,0)`; this.shutting = true; this.later('shut', 230, back);
  };
  openFiles = () => { this.show('files', 'mid'); this.listFiles(); };

  /* ---------- drawing ---------- */
  render(_, S) {
    return html`<div ref=${(el) => { this.root = el || this.root; }} style="height:100%" class=${S.sheet ? 'with-sheet' : ''}>
      ${S.stage === 'signin' && html`<${SignIn} app=${this} S=${S} />`}${S.stage === 'intro' && html`<${Intro} app=${this} S=${S} />`}${S.stage === 'setup' && html`<${Setup} app=${this} S=${S} />`}${S.stage === 'shared' && html`<${Shared} app=${this} S=${S} />`}
      ${S.stage === 'tree' && this.stage(S)}
      ${S.sheet && html`${S.snap === 'full' && html`<button type="button" class="scrim fade" aria-label="Close panel" tabindex="-1" onClick=${this.leaveSheet}></button>`}<${Sheet} key=${S.sheet} app=${this} S=${S} />`}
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
  drawing(S) { // the lines, and which of them belong to the open person
    const m = this.drawn; if (m && !this.move && m.L === this.L && m.open === S.open && m.tree === this.tree) return m;
    const hot = S.open ? this.direct(S.open) : null, base = [], strong = [];
    this.L.links.forEach((l) => {
      const f = l.fam, isHot = hot && hot.fams.has(f.id); (isHot ? strong : base).push(couplePath(l, this.pos));
      l.kids.forEach((k) => (hot && hot.kids.has(f.id + k) ? strong : base).push(childPath(l, k, this.pos)));
    });
    return (this.drawn = { L: this.L, open: S.open, tree: this.tree, base: SVG(base.join('')), strong: SVG(strong.join('')), hot });
  }
  minimap() { const m = this.mapped; if (m && m.L === this.L) return m; const dot = (a) => `M${a.x + a.w / 2 - 52} ${a.y + 52}a52 52 0 1 0 104 0a52 52 0 1 0-104 0z`, b = this.L.box; let d = ''; this.L.at.forEach((a) => { d += dot(a); }); return (this.mapped = { L: this.L, d: SVG(d), box: `${b.x0 - 40} ${b.y0 - 40} ${b.x1 - b.x0 + 80} ${b.y1 - b.y0 + 80}`, stroke: Math.max(8, (b.x1 - b.x0) / 95) }); }
  sync() {
    const st = this.store, t = st.savedAt && new Date(st.savedAt), age = t ? Date.now() - t : 0, when = !t ? '' : age < 90000 ? 'just now' : age < 8e7 && t.getDate() === new Date().getDate() ? t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : t.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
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
        ${ids.map((id) => {
          const p = tree.people.get(id), a = this.pos(id), hue = this.hue(p), dim = (D.hot && !D.hot.people.has(id)) || (S.line != null && this.lineKey(p) !== S.line);
          return id === card ? html`<${Card} key=${id} app=${this} p=${p} x=${a.x} y=${a.y} w=${a.w} h=${a.h} hue=${hue} tall=${this.tall(id)} />` : html`<${Person} key=${id} app=${this} p=${p} x=${a.x} y=${a.y} w=${a.w} h=${a.h} o=${(a.o ?? 1) * (dim ? 0.38 : 1)} hue=${hue} halo=${id === S.open} only=${only} />`;
        })}
      </div></div>
      <div class="top"><div><button type="button" class="title" aria-label=${`${st.title}. ${text}. Open your trees`} onClick=${this.openFiles}><span><b class="cut">${st.title}</b><span class="cut" style=${{ '--dot': dot }}>${text}</span></span></button>
        ${this.canUndo && html`<button type="button" class="round" aria-label="Undo" onClick=${this.undo}><${Icon} i="undo" /></button>`}
        <button type="button" class="round dark" aria-label="Find a person" onClick=${() => this.show('search', 'full', { q: '' })}><${Icon} i="find" /></button></div>
        ${warn ? html`<div class="callout fade" role="status"><span>${warn[0]}</span><button type="button" class="btn" onClick=${warn[2]}>${warn[1]}</button></div>` : tree.people.size > 6 && this.lines.length > 1 && (!S.sheet || S.wide) && html`<div class="chips" role="group" aria-label="Highlight a family line">${this.lines.map((l) => html`<button type="button" class="chip" key=${l.key} aria-pressed=${String(S.line === l.key)} style=${{ '--c': l.hue }} onClick=${() => this.pickLine(l)}>${l.name} <span>${l.ids.length}</span></button>`)}</div>`}
      </div>
      <div class="mini" aria-hidden="true" ref=${(el) => { this.mini = el; }}><svg viewBox=${M.box}><path d=${M.d} fill="var(--pc-faint)" /><rect ref=${(el) => { this.frameRect = el; }} rx="20" fill="var(--pc-indigo)" fill-opacity=".12" stroke="var(--pc-indigo)" stroke-width=${M.stroke} /></svg></div>
      <div class="bottom"><button type="button" class="round" aria-label="See the whole tree" onClick=${this.fitAll}><${Icon} i="fit" /></button>
        <div class="zoom" role="group" aria-label="Zoom"><button type="button" class="bare" aria-label="Zoom out" onClick=${() => cam.zoomBy(1 / 1.4)}><${Icon} i="minus" /></button><button type="button" class="bare mono" aria-label="Zoom to 100%" onClick=${() => cam.zoomAt(cam.W / 2, cam.H / 2, 1, 240)}><span ref=${(el) => { this.percent = el; if (el) el.textContent = Math.round(cam.z * 100) + '%'; }}></span></button><button type="button" class="bare" aria-label="Zoom in" onClick=${() => cam.zoomBy(1.4)}><${Icon} i="plus" /></button></div>
        ${st.canEdit && html`<button type="button" class="round go" aria-label=${S.open ? `Add a relative of ${shortName(tree.people.get(S.open))}` : 'Add a relative'} onClick=${this.askAdd}><${Icon} i="plus" /></button>`}</div>
      ${S.hint && !S.sheet && !S.open && html`<div class="hint fade"><p>${S.hint}</p></div>`}
    </main>`;
  }
}

render(html`<${App} ref=${(a) => { if (a) window.familyTree = a; }} />`, document.getElementById('app'));
