// The open tree: keeps every edit safe on this device first, then saves it to Drive.
//
// If the file changed in Drive since it was read (someone it's shared with, or another phone),
// the newer copy is fetched and the waiting edits are replayed on top, so nobody's work is lost.
import { parse, serialize, read, apply, decode } from './ged.js';

const titleOf = (name) => name.replace(/\.ged(com)?$/i, '');

export class Store {
  // status: saved | waiting | saving | offline | signin | failed | local
  constructor(drive, storage, changed) { this.drive = drive; this.storage = storage; this.changed = changed; this.close(); }
  close() { clearTimeout(this.retry); this.id = null; this.name = ''; this.doc = null; this.tree = null; this.pending = []; this.base = null; this.canEdit = true; this.status = 'local'; this.savedAt = null; this.problem = ''; this.link = ''; this.turn = (this.turn || 0) + 1; }
  get title() { return titleOf(this.name); }
  emit(note) { this.changed(note); }
  set(status, problem = '') { this.status = status; this.problem = problem; this.emit(); }

  /* ---------- what this device remembers ---------- */
  key() { return 'ft.tree.' + this.id; }
  keep(full) { // the last copy read from Drive, and separately the edits not in it yet
    if (!this.id) return;
    try { this.storage.setItem(this.key() + '.edits', JSON.stringify(this.pending)); this.unkept = false; } catch { this.unkept = this.pending.length > 0; }
    if (full) try { this.storage.setItem(this.key(), JSON.stringify({ name: this.name, canEdit: this.canEdit, link: this.link, savedAt: this.savedAt, ...this.base })); } catch { this.storage.removeItem(this.key()); }
  }
  static remembered(storage, id) { try { return JSON.parse(storage.getItem('ft.tree.' + id)); } catch { return null; } }
  static edits(storage, id) { try { return JSON.parse(storage.getItem(`ft.tree.${id}.edits`)) || []; } catch { return []; } }

  load(text, md5) { // returns how many waiting edits no longer apply
    const doc = parse(text), lost = this.pending.filter((op) => !apply(doc, op));
    this.pending = this.pending.filter((op) => !lost.includes(op));
    this.base = { text, md5 }; this.doc = doc; this.tree = read(doc); return lost.length;
  }
  describe(info) { this.name = info.name; this.canEdit = !!(info.capabilities && info.capabilities.canEdit); this.link = info.webViewLink || ''; this.savedAt = info.modifiedTime; }

  /* ---------- opening ---------- */
  openRemembered(id) { // straight from this device, before Drive has been asked
    const kept = Store.remembered(this.storage, id); if (!kept || !kept.text) return false;
    this.close(); Object.assign(this, { id, name: kept.name, canEdit: kept.canEdit, link: kept.link, savedAt: kept.savedAt, pending: Store.edits(this.storage, id) });
    try { this.load(kept.text, kept.md5); } catch { this.close(); return false; }
    this.status = this.pending.length ? 'waiting' : 'saved'; return true;
  }
  async open(id) {
    const info = await this.drive.info(id), text = decode(await this.drive.read(id)); parse(text); // throws before anything is replaced
    this.close(); this.id = id; this.pending = Store.edits(this.storage, id); this.describe(info); const lost = this.load(text, info.md5Checksum); this.keep(true);
    this.set(this.pending.length ? 'waiting' : 'saved'); if (this.pending.length) this.flush(); return { lost };
  }
  async create(name, text) {
    const doc = parse(text), clean = serialize(doc), info = await this.drive.create(name, clean);
    this.close(); this.id = info.id; this.describe(info); this.load(clean, info.md5Checksum); this.keep(true); this.set('saved');
  }
  openSample(name, text) { this.close(); this.name = name; this.load(text, ''); this.set('local'); }

  /* ---------- editing and saving ---------- */
  edit(op) {
    if (!this.canEdit || !apply(this.doc, op)) return false;
    this.tree = read(this.doc); if (!this.id) { this.emit(); return true; }
    this.pending.push(op); this.keep(); this.set('waiting'); this.flush(); return true;
  }
  async flush() {
    if (!this.id || this.busy) { this.again = true; return; }
    if (!this.pending.length) return;
    if (!this.drive.signedIn) { this.set('signin'); return; }
    clearTimeout(this.retry); this.busy = true; this.set('saving'); const turn = this.turn;
    try {
      do {
        this.again = false;
        const info = await this.drive.info(this.id); if (turn !== this.turn) return;
        if (info.trashed) throw Object.assign(new Error('trashed'), { kind: 'trashed' });
        if (!info.capabilities || !info.capabilities.canEdit) throw Object.assign(new Error('denied'), { kind: 'denied' });
        if (info.md5Checksum !== this.base.md5) {
          const text = decode(await this.drive.read(this.id)); if (turn !== this.turn) return;
          const lost = this.load(text, info.md5Checksum); this.keep(true); this.emit({ merged: true, lost });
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
      else this.set('failed', { trashed: 'This file is in the bin in Drive. Restore it there, then try again.', missing: 'This file isn’t in Drive any more.', denied: 'You can’t edit this file any more. Ask whoever shared it.' }[e.kind] || 'Drive didn’t take the change.');
    } finally { this.busy = false; if (turn !== this.turn && this.again) this.flush(); }
  }
  async refresh() { // has someone else changed it?
    if (!this.id || this.busy || !this.drive.signedIn) return;
    if (this.pending.length) return this.flush();
    const turn = this.turn;
    try {
      const info = await this.drive.info(this.id); if (turn !== this.turn || this.busy || this.pending.length) return;
      const could = this.canEdit; this.describe(info);
      if (info.md5Checksum !== this.base.md5) { const text = decode(await this.drive.read(this.id)); if (turn !== this.turn || this.busy || this.pending.length) return; this.load(text, info.md5Checksum); this.keep(true); this.status = 'saved'; this.emit({ updated: true }); } else { if (could !== this.canEdit) this.keep(true); this.set('saved'); }
    } catch (e) { if (turn === this.turn && !this.busy) { if (e.kind === 'signin') this.set('signin'); else if (e.kind === 'offline') this.set('offline'); else if (e.kind === 'missing') this.set('failed', 'This file isn’t in Drive any more, or it’s no longer shared with you.'); } }
  }
}
