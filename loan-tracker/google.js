// Google sign-in, the file picker, and calls to Google Sheets. There is no server: the page talks straight to Google.
//
// It asks for drive.file only: files the person picks in Google's own window, and nothing else in their Drive.
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets/'
const WORDS = {
  signin: 'Sign in again to carry on.',
  offline: 'Couldn’t reach Google. Check your connection.',
  blocked: 'The sign-in window didn’t open. Allow pop-ups for this page, then try again.',
  closed: 'The sign-in window was closed.',
  declined: 'The app needs that permission to open the sheet.',
  denied: 'This Google account can’t open or change the sheet.',
  busy: 'Google is busy. Try again in a moment.',
}
/** `unsure`: a change was sent, and it may have gone through even though the answer didn't come back. */
export class GoogleError extends Error {
  constructor(kind, message = WORDS[kind], unsure = false) { super(message); this.kind = kind; this.unsure = unsure }
}
const wait = ms => new Promise(ok => setTimeout(ok, ms))
const scripts = {}
const load = src => (scripts[src] ||= new Promise((ok, no) => {
  const s = document.createElement('script')
  s.src = src; s.async = true; s.onload = ok
  s.onerror = () => { delete scripts[src]; s.remove(); no(new GoogleError('offline')) }
  document.head.append(s)
}))
const KEY = 'loan.google'

export class Google {
  constructor(config) {
    this.config = config
    try { this.session = JSON.parse(localStorage.getItem(KEY)) || {} } catch { this.session = {} }
  }
  /** Google's sign-in lasts about an hour for a page with no server. */
  get signedIn() { return this.session.until > Date.now() }
  get known() { return !!this.session.until }
  keep(patch) { this.session = { ...this.session, ...patch }; try { localStorage.setItem(KEY, JSON.stringify(this.session)) } catch { /* private mode */ } }
  forget() { this.session = {}; localStorage.removeItem(KEY) }

  /** Has to be done before the tap: browsers only allow the sign-in window straight from one. */
  prepare() { return window.google?.accounts ? Promise.resolve() : load('https://accounts.google.com/gsi/client') }
  signIn(choose = false) {
    const g = window.google?.accounts?.oauth2
    if (!g) { this.prepare().catch(() => {}); return Promise.reject(new GoogleError(navigator.onLine ? 'busy' : 'offline')) }
    return new Promise((ok, no) => {
      g.initTokenClient({
        client_id: this.config.clientId, scope: SCOPE,
        callback: r => {
          if (r.error || !g.hasGrantedAllScopes(r, SCOPE)) return no(new GoogleError('declined'))
          this.keep({ token: r.access_token, until: Date.now() + (Number(r.expires_in) - 60) * 1000, ...(choose ? { email: '' } : {}) })
          ok()
          if (!this.session.email) this.whoAmI()
        },
        error_callback: e => no(new GoogleError(e.type === 'popup_closed' ? 'closed' : 'blocked')),
      }).requestAccessToken({ prompt: choose ? 'select_account' : '', ...(!choose && this.session.email ? { login_hint: this.session.email } : {}) })
    })
  }
  /** Kept on this device, so the next sign-in goes straight to the same account. It works without it too. */
  async whoAmI() {
    const token = this.session.token
    try {
      const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: 'Bearer ' + token } })
      if (r.ok && token === this.session.token) this.keep({ email: (await r.json()).user.emailAddress })
    } catch { /* next time */ }
  }

  /** One call to Google Sheets. Reads are tried again if Google is busy; changes never are, so nothing is added twice. */
  async sheets(path, body) {
    for (let attempt = 0; ; attempt++) {
      if (!this.signedIn) throw new GoogleError('signin')
      let r
      try {
        r = await fetch(SHEETS + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + this.session.token, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) })
        if (r.ok) return await r.json()
      } catch { throw new GoogleError('offline', undefined, !!body) }
      const { error } = await r.json().catch(() => ({}))
      if (r.status === 401) { this.keep({ until: 1 }); throw new GoogleError('signin') }
      if (r.status === 429 || r.status >= 500) {
        if (!body && attempt < 3) { await wait(500 * 2 ** attempt); continue }
        throw new GoogleError('busy', undefined, !!body && r.status >= 500)
      }
      if (JSON.stringify(error?.details || '').includes('SERVICE_DISABLED')) throw new GoogleError('other', 'The Google Sheets API isn’t turned on in the Google Cloud project.')
      if (r.status === 403 || r.status === 404) throw new GoogleError('denied')
      throw new GoogleError('other', error?.message || `Google answered ${r.status}.`)
    }
  }

  /** Google's own file window. Picking the sheet is what gives the app access to it. The sheet's id, or '' if they cancel. */
  async pick() {
    if (!window.gapi) await load('https://apis.google.com/js/api.js')
    await new Promise((callback, no) => gapi.load('picker', { callback, onerror: () => no(new GoogleError('offline')) }))
    const { DocsView, DocsViewMode, PickerBuilder, Action, ViewId } = google.picker
    return new Promise((ok, no) => {
      const picker = new PickerBuilder().setOAuthToken(this.session.token).setDeveloperKey(this.config.apiKey).setAppId(this.config.clientId.split('-')[0]).setOrigin(location.origin).setMaxItems(1)
        .setTitle('Choose the sheet').setSize(Math.min(innerWidth - 16, 1050), Math.min(innerHeight - 16, 650)).addView(new DocsView(ViewId.SPREADSHEETS).setMode(DocsViewMode.LIST))
        .setCallback(d => {
          if (d.action === Action.PICKED) ok(d.docs[0].id)
          else if (d.action === Action.CANCEL) ok('')
          else if (d.action === Action.ERROR) no(new GoogleError('other', 'Google’s file window didn’t work.'))
        }).build()
      picker.setVisible(true)
    })
  }
}
