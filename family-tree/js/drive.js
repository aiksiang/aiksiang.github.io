// Google sign-in and Drive.
//
// It asks for one thing, drive.file: the app can see files it made itself, or files the person
// picks in Google's own file picker. Nothing else in their Drive. That also gives the account's
// email, so the basic profile isn't asked for.
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3', UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder', GED = 'application/x-gedcom';
const FIELDS = 'id,name,mimeType,modifiedTime,md5Checksum,trashed,ownedByMe,owners(displayName),capabilities(canEdit),webViewLink';
export const FOLDER_NAME = 'family-tree';

// kind: 'signin' (needs a new sign-in), 'account' (they chose a different one), 'left' (signed out meanwhile), 'offline', 'declined', 'closed', 'blocked', 'missing', 'denied', 'off' (the Drive API isn't on for the app), 'busy', 'other'
export const isGed = (f) => /\.ged(com)?$/i.test(f.name);
export class DriveError extends Error { constructor(kind, message = kind) { super(message); this.kind = kind; } }

const scripts = {};
const load = (src) => (scripts[src] ||= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = src; s.async = true;
  s.onload = ok; s.onerror = () => { delete scripts[src]; s.remove(); no(new DriveError('offline')); };
  document.head.append(s);
}));

export class Drive {
  constructor(config, storage) {
    this.config = config; this.storage = storage;
    this.session = this.stored(); this.kept = !!this.session; this.era = 0; // the era changes at sign-out, so an answer still on its way is dropped
  }
  stored() { try { return JSON.parse(this.storage.getItem('ft.google') || 'null'); } catch { return null; } }
  get configured() { return !!this.config.clientId; }
  get signedIn() { return this.known && this.session.until > Date.now(); } // and Drive can be reached
  get known() { return !!this.session && !!this.session.drive; } // has signed in before. Older versions kept a sign-in without Drive, which doesn't count
  get email() { return (this.session && this.session.email) || ''; }
  get who() { return (this.session && this.session.who) || ''; } // Drive's own id for the account
  remember(patch, era = this.era) { if (era !== this.era) return; this.session = { ...this.session, ...patch }; try { this.storage.setItem('ft.google', JSON.stringify(this.session)); this.kept = true; } catch { this.kept = false; /* private mode */ } }
  // What another tab did to the sign-in: 'left' (signed out), 'other' (someone else signed in) or ''.
  heed() {
    if (!this.session || !this.kept) return ''; const now = this.stored(); if (!now) return 'left';
    if (now.who && this.who && now.who !== this.who) return 'other';
    if (now.who && now.who === this.who) this.session = now; return '';
  }
  forget() { this.era++; this.asking = null; this.session = null; this.folderId = null; this.storage.removeItem('ft.google'); }

  /* ---------- sign-in ---------- */
  // Has to be loaded before the tap: browsers only allow a sign-in window straight from a tap.
  prepare() { return load('https://accounts.google.com/gsi/client'); }
  // `fresh` starts over with whichever account they choose. Otherwise it has to be the one signed in before.
  signIn({ fresh = false, choose = false } = {}) {
    if (this.asking) return this.asking;
    const g = window.google && window.google.accounts && window.google.accounts.oauth2;
    if (!g) { this.prepare().catch(() => {}); return Promise.reject(new DriveError(navigator.onLine === false ? 'offline' : 'blocked')); }
    const era = this.era, asking = new Promise((ok, no) => {
      const client = g.initTokenClient({
        client_id: this.config.clientId, scope: SCOPE,
        callback: (r) => {
          if (era !== this.era) return no(new DriveError('left'));
          if (r.error) return no(new DriveError(r.error === 'access_denied' ? 'declined' : 'other', r.error_description || r.error));
          if (!g.hasGrantedAllScopes(r, SCOPE)) return no(new DriveError('declined'));
          ok({ drive: true, token: r.access_token, until: Date.now() + (Number(r.expires_in) - 60) * 1000 });
        },
        error_callback: (e) => no(new DriveError(e.type === 'popup_closed' ? 'closed' : e.type === 'popup_failed_to_open' ? 'blocked' : 'other', e.message))
      });
      client.requestAccessToken({ prompt: choose ? 'select_account' : '', ...(!choose && this.email ? { login_hint: this.email } : {}) });
    }).then(async (got) => {
      if (fresh) { this.folderId = null; Object.assign(got, { email: '', who: '' }); } // may be someone else now
      else if (this.who) { // reconnecting: the open tree and its waiting edits are this account's, so nobody else's will do
        const { user } = await this.query('about', { fields: 'user(permissionId)' }, got.token);
        if (era === this.era && user.permissionId !== this.who) throw new DriveError('account');
      } else if (this.known) await this.query('about', { fields: 'user(permissionId)' }, got.token).then(({ user }) => { got.who = user.permissionId; }, () => {}); // signed in with an older version, which didn’t note who
      if (era !== this.era) throw new DriveError('left'); this.remember(got);
    }).finally(() => { if (this.asking === asking) this.asking = null; });
    return (this.asking = asking);
  }

  /* ---------- requests ---------- */
  async call(url, { method = 'GET', headers = {}, body, raw, token } = {}) { // `token` is one not taken on yet
    const era = this.era;
    for (let attempt = 0; ; attempt++) {
      if (era !== this.era) throw new DriveError('left'); if (!token && !this.signedIn) throw new DriveError('signin');
      let r;
      try { r = await fetch(url, { method, body, headers: { ...headers, Authorization: 'Bearer ' + (token || this.session.token) } }); } catch { throw new DriveError('offline'); }
      if (r.ok) { const got = raw ? await r.arrayBuffer() : r.status === 204 ? null : await r.json(); if (era !== this.era) throw new DriveError('left'); return got; }
      const info = await r.json().catch(() => ({})), e = info.error || {}, reason = ((e.errors || [])[0] || {}).reason || '';
      if (r.status === 401) { if (!token) this.remember({ until: 0 }, era); throw new DriveError('signin'); }
      if (r.status === 429 || r.status >= 500 || /rateLimit/i.test(reason)) { if (attempt < 3) { await new Promise((ok) => setTimeout(ok, 500 * 2 ** attempt + Math.random() * 300)); continue; } throw new DriveError('busy', e.message); }
      if (r.status === 404) throw new DriveError('missing', e.message);
      if (/accessNotConfigured|SERVICE_DISABLED/.test(reason + JSON.stringify(e.details || ''))) throw new DriveError('off', e.message);
      if (r.status === 403) throw new DriveError(/insufficientScopes|insufficientPermissions/.test(reason) && /scope/i.test(e.message || '') ? 'declined' : /\/files\/[^?]/.test(url) ? 'denied' : 'other', e.message); // 'denied' is about one file
      throw new DriveError('other', e.message || `Drive answered ${r.status}`);
    }
  }
  query(path, params, token) { return this.call(`${API}/${path}?${new URLSearchParams(params)}`, { token }); }

  async whoami() { const era = this.era, { user } = await this.query('about', { fields: 'user(emailAddress,permissionId)' }); this.remember({ email: user.emailAddress, who: user.permissionId }, era); return user.emailAddress; }

  // Finds the family-tree folder, or makes it. It carries a private mark, so renaming or moving it is fine.
  async folder() {
    if (this.folderId) return { id: this.folderId, made: false };
    const { files } = await this.query('files', { q: `mimeType='${FOLDER}' and trashed=false and 'me' in owners and (appProperties has { key='familyTree' and value='folder' } or name='${FOLDER_NAME}')`, fields: 'files(id)', orderBy: 'createdTime', pageSize: 1 });
    if (files.length) return { id: (this.folderId = files[0].id), made: false };
    const made = await this.call(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER, appProperties: { familyTree: 'folder' } }) });
    return { id: (this.folderId = made.id), made: true };
  }
  async list() { // every .ged the app has been given, wherever it is kept
    const out = []; let pageToken = '';
    do {
      const r = await this.query('files', { q: `trashed=false and mimeType!='${FOLDER}'`, fields: `nextPageToken,files(${FIELDS})`, orderBy: 'modifiedTime desc', pageSize: 100, ...(pageToken ? { pageToken } : {}) });
      out.push(...r.files); pageToken = r.nextPageToken;
    } while (pageToken);
    return out.filter(isGed);
  }
  info(id) { return this.query('files/' + encodeURIComponent(id), { fields: FIELDS, supportsAllDrives: true }); }
  read(id) { return this.call(`${API}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { raw: true }); }
  async create(name, text) {
    const { id } = await this.folder(), edge = 'ft' + Math.random().toString(36).slice(2);
    const body = new Blob([`--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [id], mimeType: GED })}\r\n--${edge}\r\nContent-Type: ${GED}\r\n\r\n`, text, `\r\n--${edge}--`]);
    return this.call(`${UPLOAD}/files?uploadType=multipart&fields=${encodeURIComponent(FIELDS)}`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${edge}` }, body });
  }
  write(id, text) { return this.call(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&supportsAllDrives=true&fields=${encodeURIComponent(FIELDS)}`, { method: 'PATCH', headers: { 'Content-Type': GED }, body: new Blob([text]) }); }
  rename(id, name) { return this.call(`${API}/files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=${encodeURIComponent(FIELDS)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }); }

  // The file's own page in Drive, as the account signed in here. Without permission, it's where Google offers to ask the owner.
  page(id) { return `https://drive.google.com/file/d/${encodeURIComponent(id)}/view${this.email ? `?${new URLSearchParams({ authuser: this.email })}` : ''}`; }

  /* ---------- Google's file picker ---------- */
  // Shows one shared file, or all of theirs, for the person to pick from. Picking is what gives the app access,
  // and only to that file. Resolves with its id and name, or null if they cancel.
  async pick(fileId) {
    if (!this.signedIn) throw new DriveError('signin');
    await load('https://apis.google.com/js/api.js');
    await new Promise((callback, onerror) => window.gapi.load('picker', { callback, onerror: () => onerror(new DriveError('offline')) }));
    const { DocsView, DocsViewMode, PickerBuilder, Action, ViewId } = window.google.picker;
    let picker, leave; // Google's own errors stay inside its window, with no way out of it, so Escape or a tap beside it closes it
    return new Promise((ok, no) => {
      leave = (e) => { if (e.key === 'Escape' || (e.type === 'click' && e.target.closest('.picker-dialog-bg'))) { picker.setVisible(false); ok(null); } };
      document.addEventListener('keydown', leave); document.addEventListener('click', leave, true);
      const list = () => new DocsView(ViewId.DOCS).setMode(DocsViewMode.LIST), named = (v, label) => { v.setLabel(label); return v; };
      const b = new PickerBuilder().setOAuthToken(this.session.token).setDeveloperKey(this.config.apiKey).setAppId(this.config.clientId.split('-')[0]).setOrigin(location.origin).setMaxItems(1)
        .setTitle(fileId ? 'Choose this file to open it' : 'Choose a .ged file').setSize(Math.min(innerWidth - 16, 1050), Math.min(innerHeight - 16, 650))
        .setCallback((d) => { if (d.action === Action.PICKED) ok(d.docs[0]); else if (d.action === Action.CANCEL) ok(null); else if (d.action === Action.ERROR) no(new DriveError('other', 'Google’s file window didn’t work')); });
      if (fileId) b.addView(list().setFileIds(fileId));
      else b.addView(named(list().setQuery('.ged'), '.ged files')).addView(named(list().setIncludeFolders(true).setOwnedByMe(true), 'My Drive')); // the second is for when the search misses one
      picker = b.build(); picker.setVisible(true);
    }).finally(() => { document.removeEventListener('keydown', leave); document.removeEventListener('click', leave, true); });
  }
}
