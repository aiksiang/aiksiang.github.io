// The open tree: keeps every edit safe on this device first, then saves it to Drive.
//
// If the file changed in Drive since it was read (someone it's shared with, or another phone),
// the newer copy is fetched and the waiting edits are replayed on top, so nobody's work is lost.
import { parse, serialize, read, apply, decode } from './ged.js';
import { snapshot, changesBetween, undo } from './undo.js';

const TOO_BIG = 'The copy in Drive has grown too big to open here. Restore an older version there, then try again.';
const newStep = () => Math.random().toString(36).slice(2);
export const titleOf = (name) => name.replace(/\.ged(com)?$/i, '');

export class Store {
  // status: saved | waiting | saving | offline | signin | failed | closed
  // `fits` throws when a tree can't be drawn, so that such a file is turned down before it is kept or replaces anything.
  constructor(drive, storage, changed, fits = () => {}) { this.drive = drive; this.storage = storage; this.changed = changed; this.fits = fits; this.exits = 0; this.close(); }
  check(text) { this.fits(read(parse(text))); }
  leave() { this.exits++; this.close(); } // at sign-out: a tree still on its way must not open any more
  still(exits) { if (exits !== this.exits) throw Object.assign(new Error('left'), { kind: 'left' }); }
  // The tree and its edits belong to the account that opened it, and only that one may save them.
  get mine() { return this.drive.signedIn && (!this.who || !this.drive.who || this.drive.who === this.who); }
  close() { clearTimeout(this.retry); this.id = null; this.who = ''; this.name = ''; this.doc = null; this.tree = null; this.pending = []; this.past = []; this.future = []; this.base = null; this.canEdit = true; this.status = 'closed'; this.savedAt = null; this.problem = ''; this.link = ''; this.turn = (this.turn || 0) + 1; }
  get title() { return titleOf(this.name); }
  emit(note) { this.changed(note); }
  set(status, problem = '') { this.status = status; this.problem = problem; this.emit(); }

  /* ---------- what this device remembers ---------- */
  key() { return 'ft.tree.' + this.id; }
  keep(full) { // the last copy read from Drive, and separately the edits not in it yet
    if (!this.id) return;
    try { this.storage.setItem(Store.editsKey(this.id, this.who), JSON.stringify(this.pending)); if (this.who) this.storage.removeItem(Store.editsKey(this.id)); this.unkept = false; } catch { this.unkept = this.pending.length > 0; }
    if (full) try { this.storage.setItem(this.key(), JSON.stringify({ who: this.who, name: this.name, canEdit: this.canEdit, link: this.link, savedAt: this.savedAt, ...this.base })); } catch { this.storage.removeItem(this.key()); }
  }
  static remembered(storage, id) { try { return JSON.parse(storage.getItem('ft.tree.' + id)); } catch { return null; } }
  static editsKey(id, who) { return `ft.tree.${id}.edits${who ? '.' + who : ''}`; }
  static edits(storage, id, who) { try { return JSON.parse(storage.getItem(Store.editsKey(id, who)) ?? storage.getItem(Store.editsKey(id))) || []; } catch { return []; } } // without an account: kept by an older version
  // Edits on this device that aren't in Drive yet, in any tree.
  waiting() {
    let n = this.unkept ? this.pending.length : 0;
    for (let i = 0; i < this.storage.length; i++) { const k = this.storage.key(i); if (/^ft\.tree\..+\.edits(\.|$)/.test(k)) try { n += JSON.parse(this.storage.getItem(k)).length; } catch { /* nothing readable to lose */ } }
    return n;
  }

  load(text, md5) { // returns how many waiting edits no longer apply
    const doc = parse(text), did = new Map(), lost = new Set(), skipped = new Set(); let before = this.pending.length ? snapshot(doc) : null;
    for (const op of this.pending) {
      const n = op.n || op, back = op.type === 'undo';
      if (back && did.has(op.of)) op.changes = did.get(op.of); // goes back to how this copy was, which may not be how the older one was
      if (back && skipped.has(op.of)) { op.dropped = true; if (!lost.delete(op.of)) lost.add(n); } // what it reverses never happened here
      else if (!(back ? undo(doc, op) : apply(doc, op))) { op.dropped = true; lost.add(n); }
      if (op.dropped) { skipped.add(n); this.past = this.past.filter((x) => x.n !== n); this.future = this.future.filter((x) => x.n !== n); continue; }
      const after = snapshot(doc), changes = changesBetween(before, after); before = after;
      if (changes.length) { did.set(n, changes); [...this.past, ...this.future].forEach((x) => { if (x.n === n) x.changes = changes; }); } // none: this copy already had it
    }
    this.pending = this.pending.filter((op) => !op.dropped);
    this.base = { text, md5 }; this.doc = doc; this.tree = read(doc); return lost.size;
  }
  describe(info) { this.name = info.name; this.canEdit = !!(info.capabilities && info.capabilities.canEdit); this.link = info.webViewLink || ''; this.savedAt = info.modifiedTime; }

  /* ---------- opening ---------- */
  openRemembered(id) { // straight from this device, before Drive has been asked
    const kept = Store.remembered(this.storage, id); if (!kept || !kept.text || (kept.who && kept.who !== this.drive.who)) return false;
    const who = this.drive.who || ''; this.close(); Object.assign(this, { id, who, name: kept.name, canEdit: kept.canEdit, link: kept.link, savedAt: kept.savedAt, pending: Store.edits(this.storage, id, who) });
    try { this.check(kept.text); this.load(kept.text, kept.md5); } catch { this.close(); return false; }
    this.status = this.pending.length ? 'waiting' : 'saved'; return true;
  }
  async open(id) {
    const { exits } = this, info = await this.drive.info(id), text = decode(await this.drive.read(id)); this.check(text); this.still(exits); // throws before anything is replaced
    this.close(); this.id = id; this.who = this.drive.who || ''; this.pending = Store.edits(this.storage, id, this.who); this.describe(info); const lost = this.load(text, info.md5Checksum); this.keep(true);
    this.set(this.pending.length ? 'waiting' : 'saved'); if (this.pending.length) this.flush(); return { lost };
  }
  async create(name, text) {
    this.check(text); const { exits } = this, clean = serialize(parse(text)), info = await this.drive.create(name, clean); this.still(exits);
    this.close(); this.id = info.id; this.who = this.drive.who || ''; this.describe(info); this.load(clean, info.md5Checksum); this.keep(true); this.set('saved');
  }
  async rename(title) { // the ending stays as it was, because the app finds its files by it
    const turn = this.turn, ending = (/\.ged(com)?$/i.exec(this.name) || ['.ged'])[0], info = await this.drive.rename(this.id, title + ending); if (turn !== this.turn) return;
    this.renames = (this.renames || 0) + 1; this.describe(info); this.keep(true); this.emit();
  }

  /* ---------- editing and saving ---------- */
  edit(op) {
    if (!this.canEdit) return false; const before = snapshot(this.doc); if (!apply(this.doc, op)) return false;
    const n = newStep(), changes = changesBetween(before, snapshot(this.doc)); if (changes.length) { this.past.push({ op, n, changes }); this.future = []; }
    return this.took({ ...op, n });
  }
  // Both go through the edits made since the tree was opened, and return the edit, or null if someone
  // else's change is in the way. Redoing is undoing the undo, so it follows the same rules.
  undo() { return this.step(this.past, this.future); }
  redo() { return this.step(this.future, this.past); }
  step(from, to) {
    const last = this.canEdit && from.pop(); if (!last) return null;
    const before = snapshot(this.doc), op = { type: 'undo', n: newStep(), of: last.n, changes: last.changes }; if (!undo(this.doc, op)) { this.emit(); return null; }
    const changes = changesBetween(before, snapshot(this.doc)); if (changes.length) to.push({ op: last.op, n: op.n, changes });
    this.took(op); return last.op;
  }
  took(op) {
    this.tree = read(this.doc);
    this.pending.push(op); this.keep(); this.set('waiting'); this.flush(); return true;
  }
  async flush() {
    if (!this.id || this.busy) { this.again = true; return; }
    if (!this.pending.length) return;
    if (!this.mine) { this.set('signin'); return; }
    clearTimeout(this.retry); this.busy = true; this.set('saving'); const turn = this.turn;
    try {
      do {
        this.again = false;
        const info = await this.drive.info(this.id); if (turn !== this.turn) return;
        if (info.trashed) throw Object.assign(new Error('trashed'), { kind: 'trashed' });
        if (!info.capabilities || !info.capabilities.canEdit) throw Object.assign(new Error('denied'), { kind: 'denied' });
        if (info.md5Checksum !== this.base.md5) {
          const text = decode(await this.drive.read(this.id)); if (turn !== this.turn) return;
          this.check(text); const lost = this.load(text, info.md5Checksum); this.keep(true); this.emit({ merged: true, lost });
          if (!this.pending.length) { this.savedAt = info.modifiedTime; break; }
        }
        const n = this.pending.length, text = serialize(this.doc), after = await this.drive.write(this.id, text); if (turn !== this.turn) return;
        this.pending.splice(0, n); this.base = { text, md5: after.md5Checksum }; this.savedAt = after.modifiedTime; this.keep(true);
      } while (this.pending.length || this.again);
      this.set('saved');
    } catch (e) {
      if (turn !== this.turn) return;
      if (e.kind === 'signin') this.set('signin');
      else if (e.kind === 'offline' || e.kind === 'busy') { this.set('offline'); this.retry = setTimeout(() => this.flush(), 15000); }
      else this.set('failed', { big: TOO_BIG, trashed: 'This file is in the bin in Drive. Restore it there, then try again.', missing: 'This file isn’t in Drive any more.', denied: 'You can’t edit this file any more. Ask whoever shared it.' }[e.kind] || 'Drive didn’t take the change.');
    } finally { this.busy = false; if (turn !== this.turn && this.again) this.flush(); }
  }
  async refresh() { // has someone else changed it?
    if (!this.id || this.busy || !this.mine) return;
    if (this.pending.length) return this.flush();
    const turn = this.turn, renames = this.renames;
    try {
      const info = await this.drive.info(this.id); if (turn !== this.turn || this.busy || this.pending.length) return;
      if (renames !== this.renames) return this.refresh(); // renamed here meanwhile, so this may still have the old name
      const could = this.canEdit, was = this.name; this.describe(info);
      if (info.md5Checksum !== this.base.md5) { const text = decode(await this.drive.read(this.id)); if (turn !== this.turn || this.busy || this.pending.length) return; this.check(text); this.load(text, info.md5Checksum); this.keep(true); this.status = 'saved'; this.emit({ updated: true }); } else { if (could !== this.canEdit || was !== this.name) this.keep(true); this.set('saved'); }
    } catch (e) { if (turn === this.turn && !this.busy) { if (e.kind === 'signin') this.set('signin'); else if (e.kind === 'offline') this.set('offline'); else if (e.kind === 'big') this.set('failed', TOO_BIG); else if (e.kind === 'missing') this.set('failed', 'This file isn’t in Drive any more, or it’s no longer shared with you.'); } }
  }
}
