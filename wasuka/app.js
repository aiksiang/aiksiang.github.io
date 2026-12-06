// Karaoke song picker for the Wasuka KOD-9000A.
// Talks straight to the jiashilian cloud API (it allows cross-origin calls).
// The machine's identity (MAC + room id) is never in this code: it comes from
// scanning the TV's Web-APP QR code and is kept in this browser's localStorage.

const API = 'https://wx-apis.jiashilian.com';
const LIB = '08'; // the song library the machine actually plays (the cloud wrongly reports 01)
const CONFIRM_MS = 20000;
const K = { device: 'wasuka.device', songs: 'wasuka.songs', history: 'wasuka.history' };

/* ---------- storage ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ } },
  del(k) { localStorage.removeItem(k); },
};
let device = store.get(K.device, null);
const songCache = store.get(K.songs, {});
let history = store.get(K.history, []);
// Songs this phone sent to the machine, kept apart so browsing never pushes them out (last 500).
const sent = store.get('wasuka.sent', {});
function rememberSent(song) {
  delete sent[song.id];
  sent[song.id] = { name: song.name, singer: song.singer, img: song.img, t: Date.now() };
  const keys = Object.keys(sent);
  if (keys.length > 500) keys.sort((a, b) => sent[a].t - sent[b].t).slice(0, keys.length - 500).forEach((k) => delete sent[k]);
  store.set('wasuka.sent', sent);
}
let cacheTimer = 0;
function saveCacheSoon() {
  clearTimeout(cacheTimer);
  cacheTimer = setTimeout(() => {
    // evict by when a song was last seen (t). Object key order is no use here: number-like keys sort numerically.
    const keys = Object.keys(songCache);
    if (keys.length > 3000) keys.sort((a, b) => (songCache[a].t || 0) - (songCache[b].t || 0)).slice(0, keys.length - 3000).forEach((k) => delete songCache[k]);
    store.set(K.songs, songCache);
  }, 500);
}

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let toastTimer = 0;
function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
const svg = (d, extra = '') => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"${extra}><path d="${d}"/></svg>`;
const I = {
  search: svg('M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM16 16l4 4'),
  x: svg('M7 7l10 10M17 7L7 17'),
  back: svg('M15 6l-6 6 6 6'),
  chev: svg('M9 6l6 6-6 6'),
  top: svg('M12 20V10M7 14l5-5 5 5M5 4.5h14'),
  plus: svg('M12 5v14M5 12h14'),
  minus: svg('M5 12h14'),
  check: svg('M5 12.5l4.5 4.5L19 7.5', ' style="width:16px;height:16px;stroke-width:2.8"'),
  replay: svg('M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4', ' style="width:16px;height:16px"'),
  prev: svg('M18 6l-8 6 8 6zM6 6v12'),
  skip: svg('M6 6l8 6-8 6zM18 6v12'),
  pause: svg('M9 6v12M15 6v12'),
  play: svg('M8 5.5v13l10.5-6.5z'),
  mic: svg('M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v3'),
  mute: svg('M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6'),
  shuffle: svg('M4 7h3c4 0 6 10 10 10h3M4 17h3c1.5 0 2.7-1.4 3.8-3.2M13.2 10.2C14.3 8.4 15.5 7 17 7h3M17 4l3 3-3 3M17 14l3 3-3 3', ' style="width:16px;height:16px"'),
  music: svg('M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z'),
  list: svg('M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01'),
  qr: svg('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2v2M18 18h2v2'),
  scan: svg('M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16'),
  lock: svg('M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', ' style="width:14px;height:14px"'),
  torch: svg('M8 3h8l-1 6H9zM9 9l1 12h4l1-12M12 13v2'),
  spin: svg('M12 4a8 8 0 1 0 8 8', ' style="width:16px;height:16px"').replace('class="i"', 'class="i spin"'),
};

/* ---------- pairing ---------- */
function parsePairing(text) {
  if (!text) return null;
  const raw = String(text).trim();
  let qs = '';
  try {
    const u = new URL(raw);
    qs = u.search.slice(1) || (u.hash.includes('?') ? u.hash.split('?')[1] : '');
  } catch { qs = raw.replace(/^[?#/]+/, ''); }
  const p = new URLSearchParams(qs);
  const mac = (p.get('mac') || '').toUpperCase();
  const roomid = p.get('id') || p.get('roomid') || '';
  if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) return null;
  if (!roomid.toLowerCase().startsWith(mac.toLowerCase() + '_')) return null;
  return { mac, roomid, model: (p.get('model') || '').slice(0, 40) };
}
function pair(dev) {
  device = dev;
  store.set(K.device, dev);
  Q.ok = null;
  refreshQueue();
}
// A link that carries the machine's id: save it, then remove it from the address bar.
(function pairFromUrl() {
  const fromQuery = location.search.includes('mac=') ? parsePairing(location.href) : null;
  const fromHash = !fromQuery && location.hash.includes('mac=') ? parsePairing('x:?' + location.hash.split('?')[1]) : null;
  const dev = fromQuery || fromHash;
  if (location.search.includes('mac=') || location.hash.includes('mac=')) {
    history_replace();
    if (dev) { device = dev; store.set(K.device, dev); setTimeout(() => toast('Paired with your machine'), 300); }
  }
  function history_replace() { window.history.replaceState(null, '', location.pathname + '#/'); }
})();

/* ---------- API ---------- */
// A request that hangs (flaky mobile data) must not stall the queue poller, which waits on one request at a time.
const timeout = (ms = 8000) => (AbortSignal.timeout ? AbortSignal.timeout(ms) : (() => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; })());
async function apiGet(path, params = {}) {
  const u = new URL(API + path);
  const p = { set_lang: 1, vername: '', ...params };
  if (device) p.mac = device.mac;
  for (const [k, v] of Object.entries(p)) if (v != null) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { Accept: 'application/json' }, signal: timeout() });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function apiPost(path, body) {
  const r = await fetch(API + path, {
    signal: timeout(),
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ set_lang: 1, ...body }),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
const model = () => device?.model || '';
const api = {
  search: (q, page) => apiGet('/api/wechat_service/search', { _query: q, page, limit: 20, model: model(), song_lib_id: LIB }),
  singerSongs: (id, name, page) => apiGet('/api/wechat_service/search', { _query: '', page, limit: 20, singer_id: id, singer_name: name, model: model(), song_lib_id: LIB }),
  lists: (type) => apiGet('/api/wechat_service/play_list', { type, page: 1, limit: 30, model: model(), song_lib_id: LIB }),
  // Charts come from the full catalogue (01): filtering them to 08 server-side drops most songs and scrambles the order.
  listSongs: (id, page) => apiGet('/api/wechat_service/get_song_data', { play_list_id: id, page, limit: 20, model: model(), song_lib_id: '01' }),
  singers: (region, page) => apiGet('/api/wechat_service/singer', { page, limit: 40, region: region === -1 ? null : region, model: model(), song_lib_id: LIB }),
  singerSearch: (q) => apiGet('/api/wechat_service/singer', { _query: q, page: 1, limit: 30, model: model(), song_lib_id: LIB }),
  queue: () => apiGet('/api/wechat_service/areadysong_list', { roomid: device.roomid }),
  send: (s, top) => apiPost('/api/wechat_client/send_song', {
    mac: device.mac, roomid: device.roomid, songid: s.id, stop: top ? 1 : 0, song_lib_id: LIB,
    openid: '', singer_name: s.singer, song_name: s.name, model: model(), type: 0,
  }),
  remote: (n) => apiPost('/api/wechat_client/send_remote', { mac: device.mac, roomid: device.roomid, number: String(n), vername: '', model: model() }),
  edit: (msgtype, songid) => apiPost('/api/wechat_client/areadysong', { mac: device.mac, roomid: device.roomid, msgtype, songid }),
};

/* ---------- songs ---------- */
const songs = new Map();
function norm(s) {
  const id = String(s.song_no || s.song_id || s.songid || '');
  const c = songCache[id] || sent[id] || {};
  const song = { id, name: s.song_name || s.songname || c.name || '', singer: s.singer_name || s.singername || c.singer || '', img: s.album_img || c.img || '' };
  if (id && song.name && (!songCache[id] || !c.img && song.img || Date.now() - (c.t || 0) > 864e5)) {
    songCache[id] = { name: song.name, singer: song.singer, img: song.img, t: Date.now() }; saveCacheSoon();
  }
  songs.set(id, song);
  return song;
}
function splitTitle(name) {
  const m = String(name).match(/^(.*?)\s*[(（]([^()（）]+)[)）]\s*$/);
  return m && m[1] ? { t: m[1], tag: m[2].trim() } : { t: name, tag: '' };
}
function thumb(img, name, cls = 'thumb') {
  const ch = esc((String(name || '?').trim().charAt(0)) || '?');
  if (img && /^https?:\/\//.test(img)) return `<img class="${cls}" src="${esc(img)}" alt="" loading="lazy" data-fb="${ch}">`;
  return `<span class="${cls} fallback" aria-hidden="true">${ch}</span>`;
}
document.addEventListener('error', (e) => {
  const t = e.target;
  if (t.tagName === 'IMG' && t.dataset.fb != null) {
    const s = document.createElement('span');
    s.className = t.className + ' fallback';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = t.dataset.fb;
    t.replaceWith(s);
  }
}, true);

/* ---------- history ---------- */
function addHistory(song, bump = true) {
  if (!song.name) return;
  const i = history.findIndex((h) => h.id === song.id);
  if (i >= 0 && !bump) return;
  if (i >= 0) history.splice(i, 1);
  history.unshift({ id: song.id, name: song.name, singer: song.singer, img: song.img, at: Date.now() });
  history = history.slice(0, 60);
  store.set(K.history, history);
}
function dayLabel(ts) {
  const d = new Date(ts), now = new Date();
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 864e5);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

/* ---------- queue (the machine's own report) ---------- */
const Q = { ok: null, playing: null, next: [], sung: [] };
let queueBusy = false;
// fresh=true: wait for any request already in flight, then fetch again (it may have started before our change)
let queueReq = null;
let lastQueueKey = '';
async function refreshQueue(fresh = false) {
  if (!device) return;
  if (queueReq) { if (!fresh) return queueReq; await queueReq.catch(() => {}); }
  queueReq = loadQueue();
  try { await queueReq; } finally { queueReq = null; }
}
/* Names for songs the machine reports by number only (other phones, the TV remote, autoplay).
   web/names/<last 3 of the number>.json, built by tools/build_names.py: {"1083924": "name|singer|photo number"} */
const shardReq = new Map();
const notInLookup = new Set();
function nameShard(id) {
  const k = id.slice(-3).padStart(3, '0');
  if (!shardReq.has(k)) {
    shardReq.set(k, fetch(`names/${encodeURIComponent(k)}.json`).then((r) => (r.ok ? r.json() : {}))
      .catch(() => { shardReq.delete(k); return null; }));
  }
  return shardReq.get(k);
}
async function fillNames(list) {
  const need = [...new Set(list.filter((x) => x && x.id && !x.name && !notInLookup.has(x.id)).map((x) => x.id))];
  let changed = false;
  await Promise.all(need.map(async (id) => {
    const shard = await nameShard(id);
    if (!shard) return; // network trouble: try again next poll
    if (!shard[id]) { notInLookup.add(id); return; }
    const [name, singer, ph] = shard[id].split('|');
    const img = ph ? `https://wxapp.jiashilian.com/wechat/singer_img/${ph}.jpg` : '';
    songCache[id] = { name, singer, img, t: Date.now() };
    songs.set(id, { id, name, singer, img });
    changed = true;
  }));
  if (changed) saveCacheSoon();
  return changed;
}
/* Is the machine itself on? The queue endpoint keeps answering with the last report when it's off.
   Any command tells us: with the machine off the cloud answers status 500, result.sent false
   ("设备不在线…"). Code 7 does nothing on the machine, so it's sent as a ping. */
const M = { online: null };
function noteGateway(r) {
  if (!r || typeof r !== 'object' || !r.result || !('sent' in r.result)) return;
  setOnline(r.status === 200 && r.result.sent !== false);
}
function setOnline(v) {
  if (M.online === v) return;
  M.online = v;
  showQueue();
}
let pinging = false;
async function checkMachine() {
  if (!device || pinging) return;
  pinging = true;
  try { noteGateway(await api.remote(7)); } catch { /* cloud unreachable: Q.ok shows that */ } finally { pinging = false; }
}
setInterval(() => { if (document.visibilityState === 'visible') checkMachine(); }, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkMachine(); });
setTimeout(checkMachine, 0);
async function loadQueue() {
  queueBusy = true;
  try {
    const r = await api.queue();
    const it = r?.result?.items || {};
    // ID 0 marks songs put at the top (send with stop=1, or move to top) AND the machine's own autoplay pick.
    // Only call it Autoplay when it's the sole entry and this phone didn't just send it.
    const raw = it.song_list || [];
    const list = raw.map(norm);
    if (list[0]) list[0].auto = raw.length === 1 && Number(raw[0].ID) === 0 && !(sent[list[0].id] && Date.now() - sent[list[0].id].t < 6 * 36e5);
    Q.playing = list[0] || null;
    Q.next = list.slice(1);
    Q.sung = (it.sung_list || []).map(norm);
    Q.sung.forEach((s) => addHistory(s, false));
    Q.ok = true;
    fillNames([Q.playing, ...Q.next, ...Q.sung]).then((changed) => {
      if (!changed) return;
      for (const x of [Q.playing, ...Q.next, ...Q.sung]) {
        const c = x && !x.name && songCache[x.id];
        if (c) Object.assign(x, { name: c.name, singer: c.singer, img: x.img || c.img });
      }
      Q.sung.forEach((x) => addHistory(x, false));
      showQueue();
      if (route().path === '/') renderHistory();
    });
  } catch { Q.ok = false; }
  finally { queueBusy = false; }
  showQueue();
}
function showQueue() {
  refreshQueuedRows();
  renderChrome();
  // only redraw the queue screen when what it shows changed: redrawing every poll makes the images flicker
  const key = JSON.stringify([Q.ok, M.online, Q.playing, Q.next, Q.sung[0]?.id]);
  if (key !== lastQueueKey) { lastQueueKey = key; if (route().path === '/queue') renderQueue(); }
}
setInterval(() => { if (document.visibilityState === 'visible') refreshQueue(); }, 5000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshQueue(); });
const inQueue = (id) => [Q.playing, ...Q.next].filter(Boolean).filter((s) => s.id === id).length;
// 0 = playing (a song we queued), n = position in up next, -1 = not queued
function queuePos(id) {
  if (Q.playing && !Q.playing.auto && Q.playing.id === id) return 0;
  const i = Q.next.findIndex((s) => s.id === id);
  return i >= 0 ? i + 1 : -1;
}
let lastPos = new Map();
function refreshQueuedRows() {
  const now = new Map();
  if (Q.playing && !Q.playing.auto) now.set(Q.playing.id, 0);
  Q.next.forEach((s, i) => { if (!now.has(s.id)) now.set(s.id, i + 1); });
  const changed = new Set([...now.keys(), ...lastPos.keys()].filter((id) => now.get(id) !== lastPos.get(id)));
  lastPos = now;
  changed.forEach((id) => { if (songs.has(id) && !rowState.has(id)) refreshRows(id); });
}

/* ---------- add / to top, confirmed against the machine's queue ---------- */
const rowState = new Map(); // id -> {s:'sending'|'added'|'failed', pos, top}
/* Confirming adds: one shared poller for every song waiting, so tapping several songs doesn't multiply requests.
   Gap after each answer: 50, 60 … 100, 120, 140, then ×1.25 up to 1s (a request takes ~80 ms); a new add restarts it. */
const pending = new Set(); // { id, before, top, t0, done }
let pollGap = 50, polling = false;
function confirmQueued(id, before, top) {
  return new Promise((done) => {
    pending.add({ id, before, top, t0: Date.now(), done });
    pollGap = 50;
    if (!polling) pollPending();
  });
}
async function pollPending() {
  polling = true;
  while (pending.size) {
    await sleep(pollGap);
    pollGap = pollGap < 100 ? pollGap + 10 : pollGap < 140 ? pollGap + 20 : Math.min(1000, Math.round(pollGap * 1.25));
    await refreshQueue(true);
    const all = [Q.playing, ...Q.next];
    for (const p of [...pending]) {
      if (inQueue(p.id) > p.before) {
        console.info(`[wasuka] ${p.id} confirmed in queue after ${Date.now() - p.t0} ms`);
        pending.delete(p);
        p.done(p.top ? all.findIndex((s) => s && s.id === p.id) : all.map((s) => s && s.id).lastIndexOf(p.id));
      } else if (Date.now() - p.t0 >= CONFIRM_MS) { pending.delete(p); p.done(-1); }
    }
  }
  polling = false;
}

async function addSong(id, top) {
  const song = songs.get(id);
  if (!song || !device) return;
  if (top && inQueue(id)) return moveToTop(id);
  const before = inQueue(id);
  rowState.set(id, { s: 'sending', top });
  refreshRows(id);
  rememberSent(song);
  try {
    const r = await api.send(song, top);
    noteGateway(r);
    if (r.status !== 200) {
      rowState.set(id, { s: 'failed', top, why: M.online === false ? 'The karaoke machine is off. Turn it on and try again.' : (r.message || "The cloud didn't accept it.") });
      return refreshRows(id);
    }
  } catch {
    rowState.set(id, { s: 'failed', top, why: "Couldn't reach the cloud. Check your connection." });
    return refreshRows(id);
  }
  const pos = await confirmQueued(id, before, top);
  if (pos >= 0) {
    rowState.set(id, { s: 'added', pos });
    addHistory(song);
    refreshRows(id);
    setTimeout(() => { if (rowState.get(id)?.s === 'added') { rowState.delete(id); refreshRows(id); } }, 8000);
    return;
  }
  rowState.set(id, { s: 'failed', top, why: `Didn't reach the machine after ${CONFIRM_MS / 1000}s.` });
  refreshRows(id);
}
async function moveToTop(id) {
  try {
    const r = await api.edit('order_insert', id);
    toast(r.status === 200 ? 'Moved to the top' : (r.message || "Couldn't move it"));
  } catch { toast("Couldn't reach the cloud"); }
  await sleep(800);
  refreshQueue();
}
async function removeSong(id) {
  try {
    const r = await api.edit('order_del', id);
    toast(r.status === 200 ? 'Removed' : (r.message || "Couldn't remove it"));
  } catch { toast("Couldn't reach the cloud"); }
  await sleep(800);
  refreshQueue();
}
async function shuffle() {
  const ids = Q.next.map((s) => s.id);
  if (ids.length < 2) return;
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  toast('Shuffling…');
  // each insert jumps to the top of "up next", so insert in reverse to end up in `ids` order;
  // the last one needs no move: everything else lands above it
  for (let i = ids.length - 2; i >= 0; i--) {
    try { await api.edit('order_insert', ids[i]); } catch { /* keep going */ }
    await sleep(350);
  }
  await refreshQueue();
  toast('Shuffled');
}
async function remote(n, ok) {
  if (!device) return;
  try {
    const r = await api.remote(n);
    noteGateway(r);
    if (r.status !== 200 && M.online === false) return toast('The karaoke machine is off');
    toast(r.status === 200 ? ok : (r.message || 'The machine didn’t respond'));
  } catch { toast("Couldn't reach the cloud"); }
  if (n === 1) setTimeout(refreshQueue, 1000);
}
let lastReplay = 0;
async function prevOrReplay() {
  const now = Date.now();
  if (now - lastReplay < 3000) { lastReplay = 0; return goPrevious(); }
  lastReplay = now;
  remote(10, 'Restarted · tap again for previous');
}
async function goPrevious() {
  const prev = Q.sung.find((s) => s.name) || Q.sung[0];
  if (!prev) return toast('Nothing was played before this');
  toast(`Back to ${prev.name || 'the previous song'}…`);
  try {
    const before = inQueue(prev.id);
    await api.send(prev, true);
    const t0 = Date.now();
    while (Date.now() - t0 < 10000) { await sleep(1500); await refreshQueue(); if (inQueue(prev.id) > before) break; }
    await api.remote(1);
    setTimeout(refreshQueue, 1200);
  } catch { toast("Couldn't reach the cloud"); }
}

/* ---------- rows ---------- */
/* Each singer name is a link to that singer's songs. A song's singer string can hold several ("周杰伦,张惠妹"). */
const singerSplit = (s) => String(s || '').split(/\s*[,，、&/]\s*/).filter(Boolean);
const singerLinks = (s) => singerSplit(s).map((n) => `<button class="slink" data-act="gosinger" data-name="${esc(n)}">${esc(n)}</button>`).join(', ');
const singerIds = new Map(); // name -> singer id, from the singer search
const nameKey = (n) => String(n || '').toLowerCase().replace(/\s+/g, '');
async function goSinger(name) {
  let id = singerIds.get(name);
  if (id === undefined) {
    // the song's singer text and the singer list differ in case/spacing ("BRUNO MARS" vs "Bruno Mars"),
    // and some carry a bracketed alias ("AGA(江海迦)"): try the whole name, then each part
    const m = name.match(/^(.*?)\s*[(（](.+?)[)）]\s*$/);
    const tries = [name, ...(m ? [m[2], m[1]] : [])].filter(Boolean);
    id = '';
    try {
      for (const t of tries) {
        const items = (await api.singerSearch(t))?.result?.items || [];
        const hit = items.find((x) => nameKey(x.singer_name) === nameKey(t));
        if (hit) { id = String(hit.id); singerMeta.set(id, { name: hit.singer_name, img: hit.singer_img || '' }); break; }
      }
    } catch { return toast('Couldn’t reach the cloud'); }
    singerIds.set(name, id);
  }
  // no singer entry (common for Western artists): the singer page then lists songs by name alone
  go(`#/list?kind=singer&id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}`);
}
function rowHTML(song, o = {}) {
  const st = o.ctx === 'queue' ? null : rowState.get(song.id);
  const { t, tag } = splitTitle(song.name || `Song ${song.id}`);
  const id = esc(song.id);
  const btnTop = (act = 'top') => `<button class="iconbtn" data-act="${act}" data-id="${id}" aria-label="Move to top">${I.top}</button>`;
  const btnAdd = `<button class="iconbtn primary" data-act="add" data-id="${id}" aria-label="Add to queue">${I.plus}</button>`;
  let cls = 'row', right = '', extra = '';
  if (o.ctx === 'queue') {
    right = (o.first ? '' : btnTop('qtop')) + `<button class="iconbtn plain" data-act="qdel" data-id="${id}" aria-label="Remove from queue">${I.x}</button>`;
  } else if (st?.s === 'sending') {
    cls += ' sending'; right = `<span class="pill wait">${I.spin}Sending…</span>`;
  } else if (st?.s === 'added') {
    cls += ' added';
    right = `<span class="pill on">${I.check}${st.pos === 0 ? 'Playing' : `Added · <span class="mono">#${st.pos}</span>`}</span>`;
  } else if (st?.s === 'failed') {
    cls += ' failed'; right = `<button class="retry" data-act="retry" data-id="${id}">${I.replay}Retry</button>`;
    extra = `<div class="why">${esc(st.why)}</div>`;
  } else if (o.ctx !== 'queue' && queuePos(song.id) >= 0) {
    const pos = queuePos(song.id);
    right = pos === 0
      ? `<span class="pill q">${I.music.replace('class="i"', 'class="i" style="width:16px;height:16px"')}Playing</span>`
      : (pos > 1 ? btnTop('qtop') : '') + `<span class="pill q">In queue · <span class="mono">#${pos}</span></span>`;
  } else {
    right = btnTop() + btnAdd;
  }
  return `<div class="${cls}" data-row="${id}" data-rank="${esc(o.rank ?? '')}" data-ctx="${esc(o.ctx || '')}" data-sub="${esc(o.sub || '')}">`
    + (o.rank ? `<span class="rank">${esc(o.rank)}</span>` : '')
    + thumb(song.img, song.singer)
    + `<div class="meta"><div class="title"><button class="t tlink" data-act="searchtitle" data-q="${esc(t)}">${esc(t)}</button>${tag ? `<span class="tag">${esc(tag)}</span>` : ''}</div>`
    + `<div class="sub">${singerLinks(song.singer)}${o.sub ? ` · ${esc(o.sub)}` : ''}</div></div>`
    + right + extra + '</div>';
}
function refreshRows(id) {
  document.querySelectorAll(`[data-row="${CSS.escape(id)}"]`).forEach((el) => {
    if (el.dataset.ctx === 'queue') return;
    el.outerHTML = rowHTML(songs.get(id), { rank: el.dataset.rank || undefined, ctx: el.dataset.ctx, sub: el.dataset.sub });
  });
}
const rowsHTML = (list, o = {}) => list.map((s, i) => rowHTML(s, { ...o, rank: o.ranked ? (o.start || 0) + i + 1 : undefined })).join('');
/* Render items into el; when el already shows the first part of the same list, only add the new ones at the bottom
   (re-rendering everything reloads every image). */
function fillList(el, key, items, html) {
  const n = el.dataset.key === key ? Number(el.dataset.n || 0) : 0;
  if (n > 0 && n <= items.length) { if (n < items.length) el.insertAdjacentHTML('beforeend', html(items.slice(n), n)); }
  else el.innerHTML = html(items, 0);
  el.dataset.key = key; el.dataset.n = items.length;
}

/* ---------- routing ---------- */
function route() {
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  return { path: path || '/', q: new URLSearchParams(qs || '') };
}
const go = (h) => { location.hash = h; };
let lastPath = route().path;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
window.addEventListener('hashchange', () => {
  const path = route().path, homeSearch = [lastPath, path].every((p) => p === '/' || p === '/search');
  lastPath = path;
  const swap = () => { render(); const m = $('#main'); if (m) m.scrollTop = 0; };
  // crossfade between screens; Home <-> Search keeps the live search box (and the phone keyboard) untouched
  if (document.startViewTransition && !calm.matches && !homeSearch) document.startViewTransition(swap);
  else swap();
});

/* ---------- views ---------- */
const main = () => $('#main');

/* Infinite scroll: near the bottom of #main, press the page's own "Load more" button (search, lists, singers).
   Keeps going while the page is too short to scroll; pauses after a load that added nothing until the next scroll. */
let moreBusy = false, morePaused = false, moreTick = 0;
const MORE = { moresearch: () => doSearch(S.q, true), morelist: () => moreList(), moresingers: () => moreSingers() };
async function maybeLoadMore() {
  const m = main();
  if (!m || moreBusy || morePaused) return;
  const b = m.querySelector('button.more[data-act^="more"]');
  if (!b || !MORE[b.dataset.act] || m.scrollHeight - m.scrollTop - m.clientHeight > 2 * m.clientHeight) return;
  const count = () => m.querySelectorAll('.row, .singer').length;
  const before = count();
  moreBusy = true; b.disabled = true; b.textContent = 'Loading…';
  try { await MORE[b.dataset.act](); } finally { moreBusy = false; }
  if (count() <= before) { morePaused = true; return; }
  scheduleMore();
}
function scheduleMore() { cancelAnimationFrame(moreTick); moreTick = requestAnimationFrame(maybeLoadMore); }
document.addEventListener('scroll', (e) => { if (e.target.id === 'main') { morePaused = false; scheduleMore(); } }, true);
window.addEventListener('hashchange', () => { morePaused = false; });
new MutationObserver(scheduleMore).observe(document.getElementById('app'), { childList: true, subtree: true });
function shell() {
  $('#app').innerHTML = `<main id="main"></main><div class="dock"><div class="dock-inner" id="dock"></div></div>`;
}
function render() {
  if (!$('#main')) shell();
  const { path } = route();
  if (!device && path !== '/pair') return go('#/pair');
  ({ '/': renderHome, '/search': renderSearch, '/list': renderList, '/singers': renderSingers, '/queue': renderQueue, '/pair': renderPair, '/settings': renderSettings }[path] || renderHome)();
  renderChrome();
}
function renderChrome() {
  const { path } = route();
  const st = $('#status');
  if (st) setHTML(st, Q.ok === false ? '<span class="dot bad"></span>Can’t reach'
    : M.online === false ? '<span class="dot"></span>TV off'
    : Q.ok && M.online ? '<span class="dot ok"></span>Connected' : '<span class="dot"></span>Connecting…');
  const dock = $('#dock');
  if (!dock) return;
  if (!device || path === '/pair' || path === '/settings') { setHTML(dock, ''); return; }
  const off = M.online === false, p = off ? null : Q.playing;
  const mini = Q.ok && path !== '/queue' ? `<div class="mini">
    <button class="open" data-act="goqueue" aria-label="Open now playing">${p ? thumb(p.img, p.singer) : `<span class="thumb fallback" aria-hidden="true" style="background:var(--fab-btn);color:var(--on-fab)">${I.music}</span>`}
      <span style="min-width:0;display:flex;flex-direction:column;gap:1px"><span class="lbl">${off ? 'TV OFF' : p ? 'NOW PLAYING' : 'AUTOPLAY'}</span><span class="nm">${off ? 'Switch it on' : p ? esc(p.name || 'Song #' + p.id) + (p.singer ? ' · ' + esc(p.singer) : '') : 'Add a song to take over'}</span></span></button>
    <button class="round" data-act="prev" aria-label="Restart song, tap again for previous">${I.prev}</button>
    <button class="round" data-act="remote" data-n="2" data-ok="Play / pause" aria-label="Play or pause">${off ? I.play : I.pause}</button>
    <button class="round" data-act="remote" data-n="1" data-ok="Skipped" aria-label="Skip song">${I.skip}</button></div>` : '';
  const n = Q.next.length;
  setHTML(dock, mini + `<nav class="tabs" aria-label="Main">
    <a class="tab" href="#/" ${path !== '/queue' ? 'aria-current="page"' : ''}>${I.music}Songs</a>
    <a class="tab" href="#/queue" ${path === '/queue' ? 'aria-current="page"' : ''}><span style="position:relative;display:flex">${I.list}${n ? `<span class="badge">${n}</span>` : ''}</span>Queue</a></nav>`);
}
// skip the DOM write when nothing changed, so images don't reload
const lastHTML = new WeakMap();
function setHTML(el, html) {
  if (lastHTML.get(el) === html && el.innerHTML !== '') return;
  lastHTML.set(el, html); el.innerHTML = html;
}

/* Home: search, explore, previously played */
const explore = { lists: null, sel: null, cache: {}, singers: null };
async function loadLists() {
  if (explore.lists) return explore.lists;
  const out = [];
  for (const type of [1, 3, 2]) {
    try {
      const r = await api.lists(type);
      const items = Array.isArray(r.result) ? r.result : (r.result?.items || []);
      items.forEach((x) => out.push({ id: String(x.id), name: x.list_name, kind: type === 2 ? 'CHART' : 'PLAYLIST' }));
    } catch { /* skip */ }
  }
  explore.lists = out;
  return out;
}
/* Chart songs are matched to the machine's own version (library 08) by title and singer. */
const matchCache = store.get('wasuka.match', {}); // full-catalogue id -> machine song {id,name,singer,img} or 0 (not on machine)
let matchSave = 0;
const baseTitle = (n) => String(n || '').replace(/\s*[(（][^()（）]*[)）]\s*$/, '').trim();
const singerSet = (n) => new Set(String(n || '').split(/[,，、&/]|\s+/).map((x) => x.trim()).filter(Boolean));
async function matchSong(src) {
  const sid = String(src.song_id || src.song_no || '');
  if (sid in matchCache) return matchCache[sid];
  const title = baseTitle(src.song_name), want = singerSet(src.singer_name);
  let hit = 0;
  try {
    const items = (await api.search(title, 1))?.result?.items || [];
    const same = items.filter((x) => baseTitle(x.song_name) === title && [...singerSet(x.singer_name)].some((n) => want.has(n)));
    const rank = (x) => (String(x.song_no) === sid ? 0 : 4)
      + (x.song_name === title || x.song_name === title + '(MTV)' ? 0 : 2)
      + (x.singer_name === src.singer_name ? 0 : 1);
    same.sort((a, b) => rank(a) - rank(b));
    if (same[0]) hit = { id: String(same[0].song_no), name: same[0].song_name, singer: same[0].singer_name, img: same[0].album_img || src.album_img || '' };
  } catch { return null; } // network trouble: don't cache, try again next time
  matchCache[sid] = hit;
  clearTimeout(matchSave); matchSave = setTimeout(() => store.set('wasuka.match', matchCache), 1500);
  return hit;
}
async function mapLimit(arr, n, fn) {
  const out = new Array(arr.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, arr.length) }, async () => { while (i < arr.length) { const k = i++; out[k] = await fn(arr[k]); } }));
  return out;
}
async function listPage(id, page) {
  const c = explore.cache[id] || (explore.cache[id] = { items: [], page: 0, done: false, seen: new Set(), busy: null });
  while (c.busy) await c.busy; // one page at a time per list
  if (page > c.page && !c.done) c.busy = (async () => {
    const raw = (await api.listSongs(id, page))?.result?.items || [];
    const hits = await mapLimit(raw, 10, matchSong);
    hits.forEach((h) => {
      if (!h || c.seen.has(h.id)) return;
      c.seen.add(h.id);
      c.items.push(norm({ song_no: h.id, song_name: h.name, singer_name: h.singer, album_img: h.img }));
    });
    c.page = page; c.done = raw.length < 20;
  })().finally(() => { c.busy = null; });
  await c.busy;
  return c;
}
/* Home and Search share one header and one real search box (#searchhead). Moving between them only swaps
   #pagebody, so a tap on the box focuses it natively and the phone keyboard opens (iOS ignores focus() after a
   screen change). The wrappers use display:contents so spacing matches the rest of the page. */
function ensureHead() {
  if (!$('#searchhead')) {
    main().innerHTML = `<div id="searchhead" style="display:contents">
      <div class="top"><h1>Karaoke</h1><button class="status" id="status" data-act="settings" aria-label="Machine settings"></button></div>
      <label class="field">${I.search}<input id="q" type="search" placeholder="Song or singer" aria-label="Song or singer" enterkeyhint="search" autocomplete="off">
        <button class="iconbtn plain" data-act="clearq" aria-label="Close search">${I.x}</button></label></div>
      <div id="pagebody" style="display:contents"></div>`;
    const q = $('#q');
    const toSearch = () => { if (route().path === '/') go('#/search'); };
    q.addEventListener('focus', toSearch);
    q.addEventListener('click', toSearch);
    q.addEventListener('input', () => {
      q.nextElementSibling.setAttribute('aria-label', q.value ? 'Clear search' : 'Close search');
      clearTimeout(searchTimer); searchTimer = setTimeout(() => doSearch(q.value.trim()), 350);
    });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(searchTimer); doSearch(q.value.trim()); q.blur(); } });
    renderChrome();
  }
  return $('#q');
}
function renderHome() {
  const q = ensureHead();
  q.value = ''; q.nextElementSibling.hidden = true;
  if (document.activeElement === q) q.blur();
  $('#pagebody').innerHTML = `
    <section aria-label="Explore"><div class="label">Explore</div><div class="chips" id="exchips" role="group" aria-label="List"></div><div id="explore" class="list"></div></section>
    <section aria-label="Previously played" id="hist"></section>`;
  renderHistory();
  loadLists().then(() => { if (route().path === '/') renderExplore(); });
}
function renderHistory() {
  const el = $('#hist'); if (!el) return;
  history.forEach((h) => songs.set(h.id, { id: h.id, name: h.name, singer: h.singer, img: h.img || songCache[h.id]?.img || '' }));
  el.innerHTML = `<div class="sechead"><span class="label">Previously played</span>${history.length ? '<button class="textbtn muted" data-act="clearhist">Clear</button>' : ''}</div>
    <div class="list">${history.length ? history.slice(0, 15).map((h) => rowHTML(songs.get(h.id), { ctx: 'hist', sub: dayLabel(h.at) })).join('') : '<div class="empty">Songs you add will show up here.</div>'}</div>`;
}
async function renderExplore() {
  const chips = $('#exchips'), box = $('#explore');
  if (!chips) return;
  const lists = explore.lists.filter((l) => !l.empty);
  if (!explore.sel) explore.sel = lists[0]?.id || 'singers';
  chips.innerHTML = lists.map((l) => `<button class="chip" data-act="exsel" data-id="${esc(l.id)}" aria-pressed="${explore.sel === l.id}">${esc(l.name)}</button>`).join('')
    + `<button class="chip" data-act="exsel" data-id="singers" aria-pressed="${explore.sel === 'singers'}">Singers</button>`;
  if (explore.sel === 'singers') {
    box.innerHTML = '<div class="empty">Loading…</div>';
    try {
      if (!explore.singers) explore.singers = (await api.singers(-1, 1))?.result?.items || [];
      box.innerHTML = `<div class="singers">${explore.singers.slice(0, 15).map(singerHTML).join('')}</div>
        <button class="textbtn more" data-act="go" data-h="#/singers">All singers ${I.chev}</button>`;
    } catch { box.innerHTML = '<div class="empty">Couldn’t load singers.</div>'; }
    return;
  }
  const l = explore.lists.find((x) => x.id === explore.sel);
  box.innerHTML = '<div class="empty">Loading…</div>';
  try {
    const c = await listPage(l.id, 1);
    if (explore.sel !== l.id) return;
    if (!c.items.length) { l.empty = true; explore.sel = null; return renderExplore(); }
    box.innerHTML = rowsHTML(c.items.slice(0, 5), { ranked: true })
      + `<button class="textbtn more" data-act="go" data-h="#/list?kind=list&id=${encodeURIComponent(l.id)}">See all in ${esc(l.name)} ${I.chev}</button>`;
  } catch { box.innerHTML = '<div class="empty">Couldn’t load this list.</div>'; }
}
const singerMeta = new Map();
function singerHTML(s) {
  const id = String(s.id); singerMeta.set(id, { name: s.singer_name, img: s.singer_img || s.album_img || '' });
  return `<button class="singer" data-act="singer" data-id="${esc(id)}">${thumb(s.singer_img || s.album_img, s.singer_name, 'round')}<span>${esc(s.singer_name)}</span></button>`;
}

/* Search */
const S = { q: '', filter: 'all', songs: [], singers: [], page: 0, done: false, seq: 0 };
let searchTimer = 0;
function renderSearch() {
  const q = ensureHead();
  if (q.value !== S.q) q.value = S.q;
  q.nextElementSibling.hidden = false;
  q.nextElementSibling.setAttribute('aria-label', S.q ? 'Clear search' : 'Close search');
  $('#pagebody').innerHTML = `
    <div class="chips" id="sfilter" role="group" aria-label="Show"${S.q ? '' : ' hidden'}>${['all:All', 'songs:Songs', 'singers:Singers'].map((x) => { const [k, v] = x.split(':'); return `<button class="chip" data-act="filter" data-id="${k}" aria-pressed="${S.filter === k}">${v}</button>`; }).join('')}</div>
    <div id="results" style="display:flex;flex-direction:column;gap:16px"></div>`;
  if (!S.q && document.activeElement !== q) setTimeout(() => q.focus(), 50); // direct visits; taps already focused it
  renderResults();
}
async function doSearch(q, more = false) {
  if (!more) { S.q = q; S.songs = []; S.singers = []; S.page = 0; S.done = false; }
  if (!S.q) return renderResults();
  const seq = ++S.seq;
  S.busy = true;
  try {
    const [r, sr] = await Promise.all([
      api.search(S.q, S.page + 1),
      S.page === 0 ? api.singerSearch(S.q).catch(() => null) : null,
    ]);
    if (seq !== S.seq) return;
    const items = (r?.result?.items || []).map(norm);
    if (S.page === 0) S.singers = sr?.result?.items?.length ? sr.result.items : (r?.result?.singers || []);
    S.songs.push(...items); S.page += 1; S.done = items.length < 20;
  } catch { if (seq === S.seq) toast('Search failed. Check your connection.'); }
  if (seq === S.seq) S.busy = false;
  const list = $('#srlist');
  if (more && list && S.filter !== 'singers') { // add the new songs at the bottom instead of redrawing the results
    fillList(list, S.q, S.songs, (l) => rowsHTML(l));
    $('#srmore').innerHTML = searchMore();
    return;
  }
  renderResults();
}
const searchMore = () => (S.done ? '' : '<button class="textbtn more" data-act="moresearch">Load more</button>');
/* Before typing: top singers (the singer list's default order is by popularity) and the overall chart. */
const TOP_CHART = '119'; // 总排行
let topSingers = null;
async function renderSuggestions(box) {
  const draw = (songsC) => {
    if (S.q || !box.isConnected) return;
    const sing = topSingers?.length ? `<section><div class="sechead"><span class="label">Singers</span><button class="textbtn" data-act="go" data-h="#/singers">See all</button></div><div class="srow two">${topSingers.slice(0, 20).map(singerHTML).join('')}</div></section>` : '';
    const top = songsC?.items.length
      ? `<section><div class="sechead"><span class="label">Songs</span><button class="textbtn" data-act="go" data-h="#/list?kind=list&id=${TOP_CHART}">See all</button></div><div class="list">${rowsHTML(songsC.items.slice(0, 10), { ranked: true })}</div></section>`
      : `<section><div class="label">Songs</div><div class="empty">Loading…</div></section>`;
    box.innerHTML = sing + top;
  };
  const cached = explore.cache[TOP_CHART];
  draw(cached);
  const [sg, c] = await Promise.all([
    topSingers ? topSingers : api.singers(-1, 1).then((r) => r?.result?.items || []).catch(() => []),
    cached?.items.length ? cached : listPage(TOP_CHART, 1).catch(() => null),
  ]);
  topSingers = sg;
  draw(c);
}
function renderResults() {
  const box = $('#results'); if (!box) return;
  const chips = $('#sfilter'); if (chips) chips.hidden = !S.q;
  if (!S.q) return renderSuggestions(box);
  const singers = S.singers.length ? `<div class="singers">${S.singers.map(singerHTML).join('')}</div>` : '<div class="empty">No singers match.</div>';
  if (S.busy && !S.songs.length && !S.singers.length) { box.innerHTML = '<div class="empty">Searching…</div>'; return; }
  const songsH = S.songs.length ? `<div class="list" id="srlist" data-key="${esc(S.q)}" data-n="${S.songs.length}">${rowsHTML(S.songs)}</div><div id="srmore">${searchMore()}</div>` : `<div class="empty">No songs match “${esc(S.q)}”.</div>`;
  if (S.filter === 'singers') { box.innerHTML = singers; return; }
  if (S.filter === 'songs') { box.innerHTML = songsH; return; }
  box.innerHTML = (S.singers.length ? `<section><div class="sechead"><span class="label">Singers</span>${S.singers.length > 8 ? '<button class="textbtn" data-act="filter" data-id="singers">See all</button>' : ''}</div><div class="srow${S.singers.length > 4 ? ' two' : ''}">${S.singers.slice(0, 20).map(singerHTML).join('')}</div></section>` : '')
    + `<section><div class="label">Songs</div>${songsH}</section>`;
}

/* List: chart / playlist / singer */
const L = { key: '', items: [], page: 0, done: false };
async function renderList() {
  const { q } = route();
  const kind = q.get('kind'), id = q.get('id') || '';
  let title = '', label = '', img = '';
  if (kind === 'singer') { const m = singerMeta.get(id) || {}; title = m.name || q.get('name') || 'Singer'; label = 'Singer'; img = m.img; }
  else { await loadLists(); const l = explore.lists.find((x) => x.id === id) || {}; title = l.name || 'List'; label = l.kind || 'List'; }
  const key = kind + ':' + id + (id ? '' : ':' + (q.get('name') || ''));
  if (L.key !== key) Object.assign(L, { key, items: [], page: 0, done: false, title, nofilter: false });
  main().innerHTML = `
    <div><button class="iconbtn back" data-act="back" aria-label="Back">${I.back}</button></div>
    <div class="listhead"><div style="display:flex;flex-direction:column;gap:2px"><span class="label">${esc(label)}</span><h1>${esc(title)}</h1></div>
      ${kind === 'singer' ? thumb(img, title, 'thumb round" style="width:72px;height:72px;font-size:28px') : ''}</div>
    <div class="list" id="listrows"></div><div id="listmore"></div>`;
  if (!L.items.length) await moreList();
  else drawList();
}
async function moreList() {
  const { q } = route();
  const kind = q.get('kind'), id = q.get('id') || '';
  const key = L.key;
  if (L.loading === key) return;
  L.loading = key;
  try {
    let items;
    if (kind === 'singer') {
      const name = singerMeta.get(id)?.name || q.get('name') || '';
      // the server matches any singer containing the name, even with an id ("AGA" -> Lady Gaga): keep exact singers only,
      // and fetch up to 4 pages until something survives that filter
      let raw = [], tries = 0;
      items = [];
      do {
        raw = (await api.singerSongs(id, name, L.page + 1 + tries))?.result?.items || [];
        tries++;
        const exact = L.nofilter ? raw : raw.filter((x) => singerSplit(x.singer_name).some((n) => nameKey(n) === nameKey(name)));
        // with an id, an empty first page means the listed name differs from the songs' singer text: trust the server
        if (id && !exact.length && raw.length && !L.items.length) { L.nofilter = true; items = raw.map(norm); break; }
        items = exact.map(norm);
      } while (!items.length && raw.length === 20 && tries < 4);
      L.done = raw.length < 20; L.page += tries - 1;
    } else {
      // a page of the chart can match nothing on the machine; keep going until something shows
      let c, tries = 0;
      do { c = await listPage(id, L.page + 1 + tries); tries++; } while (c.items.length === L.items.length && !c.done && tries < 4);
      items = c.items.slice(L.items.length); L.done = c.done; L.page += tries - 1;
    }
    if (L.key !== key) return; // the person moved to another list while this one loaded
    L.items.push(...items); L.page += 1;
  } catch { if (L.key === key) toast('Couldn’t load more'); }
  finally { if (L.loading === key) L.loading = ''; }
  if (L.key === key) drawList();
}
function drawList() {
  const rows = $('#listrows'); if (!rows) return;
  const kind = route().q.get('kind');
  if (L.items.length) fillList(rows, L.key, L.items, (list, start) => rowsHTML(list, { ranked: kind !== 'singer', start }));
  else { rows.innerHTML = '<div class="empty">No songs here for your machine.</div>'; rows.dataset.n = 0; }
  $('#listmore').innerHTML = L.done ? '' : '<button class="textbtn more" data-act="morelist" style="width:100%">Load more</button>';
}

/* Singers browser */
const SG = { region: -1, types: [], items: [], page: 0, done: false };
async function renderSingers() {
  main().innerHTML = `
    <div class="bar"><button class="iconbtn back" data-act="back" aria-label="Back">${I.back}</button><h1>Singers</h1></div>
    <div class="chips" id="regions" role="group" aria-label="Region"></div>
    <div class="singers" id="sgrid"></div><div id="sgmore"></div>`;
  if (!SG.items.length) await moreSingers(); else drawSingers();
}
async function moreSingers() {
  try {
    const r = (await api.singers(SG.region, SG.page + 1))?.result || {};
    if (r.types && !SG.types.length) SG.types = r.types;
    const items = r.items || [];
    SG.items.push(...items); SG.page += 1; SG.done = items.length < 40;
  } catch { toast('Couldn’t load singers'); }
  drawSingers();
}
function drawSingers() {
  const chips = $('#regions'); if (!chips) return;
  setHTML(chips, [{ id: -1, name: 'Popular' }, ...SG.types].map((t) => `<button class="chip" data-act="region" data-id="${esc(t.id)}" aria-pressed="${String(SG.region) === String(t.id)}">${esc(t.name)}</button>`).join(''));
  fillList($('#sgrid'), 'region:' + SG.region, SG.items, (list) => list.map(singerHTML).join(''));
  $('#sgmore').innerHTML = SG.done ? '' : '<button class="textbtn more" data-act="moresingers" style="width:100%">Load more</button>';
}

/* Now playing + queue */
function renderQueue() {
  if (route().path !== '/queue') return;
  const off = M.online === false, p = off ? null : Q.playing;
  const focused = document.activeElement?.dataset?.act;
  main().innerHTML = `
    <section class="np" aria-label="Now playing">
      <div class="label" style="align-self:stretch;text-align:center">${off ? 'TV off' : p ? 'Now playing' : 'Autoplay'}</div>
      ${p ? thumb(p.img, p.singer, 'art') : `<span class="art fallback" aria-hidden="true">${I.music}</span>`}
      <div style="display:flex;flex-direction:column;align-items:center;gap:2px"><div class="t">${off ? 'The karaoke machine is off' : p ? esc(p.name || 'Song #' + p.id) : 'Autoplay'}</div><div class="s" style="text-align:center;max-width:300px">${off ? 'Turn it on to play songs. Up next is its last known queue.' : p ? singerLinks(p.singer) : 'The TV is picking songs until you add one.'}</div></div>
      <div class="transport">
        <button class="round small" data-act="remote" data-n="6" data-ok="Vocals switched" aria-label="Switch vocals on or off">${I.mic}</button>
        <button class="round" data-act="prev" aria-label="Restart song, tap again for previous">${I.prev}</button>
        <button class="round big" data-act="remote" data-n="2" data-ok="Play / pause" aria-label="Play or pause">${off ? I.play : I.pause}</button>
        <button class="round" data-act="remote" data-n="1" data-ok="Skipped" aria-label="Skip song">${I.skip}</button>
        <button class="round small" data-act="remote" data-n="5" data-ok="Mute switched" aria-label="Mute or unmute">${I.mute}</button>
      </div>
      <div class="controls">
        <div class="ctl" role="group" aria-label="Volume"><span>Volume</span><span class="btns">
          <button data-act="remote" data-n="4" data-ok="Volume down" aria-label="Volume down">${I.minus}</button>
          <button data-act="remote" data-n="3" data-ok="Volume up" aria-label="Volume up">${I.plus}</button></span></div>
        <div class="ctl" role="group" aria-label="Key"><span>Key</span><span class="btns">
          <button data-act="remote" data-n="11" data-ok="Key down" aria-label="Key down">${I.minus}</button>
          <button data-act="remote" data-n="12" data-ok="Original key" aria-label="Original key">0</button>
          <button data-act="remote" data-n="13" data-ok="Key up" aria-label="Key up">${I.plus}</button></span></div>
      </div>
    </section>
    <section aria-label="Up next">
      <div class="sechead"><span class="label">Up next · <span class="mono">${Q.next.length}</span></span>
        ${Q.next.length > 1 ? `<button class="chip" data-act="shuffle" style="display:inline-flex;align-items:center;gap:6px;font-weight:600">${I.shuffle}Shuffle</button>` : ''}</div>
      <div class="list">${Q.next.length ? Q.next.map((s, i) => rowHTML(s, { ctx: 'queue', first: i === 0 })).join('') : '<div class="empty">Nothing queued. Add songs from Songs.</div>'}</div>
    </section>`;
  if (focused) $(`[data-act="${focused}"]`)?.focus();
}

/* Pair */
function renderPair() {
  if (device) return go('#/');
  main().innerHTML = `
    <div class="pair">
      <h1>Karaoke</h1>
      <div class="hero">
        <div class="qrbox" aria-hidden="true">${I.qr}</div>
        <div style="display:flex;flex-direction:column;gap:8px"><div style="font-size:20px;font-weight:700">Pair with your machine</div>
          <div class="muted" style="line-height:1.5;max-width:300px">Scan the Web-APP QR code on the TV to control it from this phone.</div></div>
        <ol class="steps">
          <li><span class="n">1</span><span>On the TV, open <b>扫一扫</b> (top right)</span></li>
          <li><span class="n">2</span><span>Pick <b>Web-APP</b> to show the QR code</span></li>
          <li><span class="n">3</span><span>Tap <b>Scan QR on TV</b> below</span></li>
        </ol>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        <button class="btn" data-act="scan">${I.scan}Scan QR on TV</button>
        <button class="textbtn" data-act="pastetoggle" style="align-self:center;height:44px">Paste link instead</button>
        <div class="paste hidden" id="paste">
          <label class="field"><input id="pastein" type="url" placeholder="Paste the QR code's link" aria-label="QR code link"></label>
          <div class="err hidden" id="pasteerr">That link isn't a karaoke machine's Web-APP link.</div>
          <button class="btn secondary" data-act="pastego">Pair</button>
        </div>
        <div class="note">${I.lock}Saved on this phone only</div>
      </div>
    </div>`;
}

/* Settings */
function renderSettings() {
  const m = device.mac.split(':');
  main().innerHTML = `
    <div class="bar"><button class="iconbtn back" data-act="back" aria-label="Back">${I.back}</button><h1>Machine</h1></div>
    <div class="list">
      <div class="row"><div class="meta"><div class="sub">Model</div><div class="title">${esc(device.model || 'Unknown')}</div></div></div>
      <div class="row"><div class="meta"><div class="sub">Machine</div><div class="title mono" style="font-size:14px">${esc(`${m[0]}:${m[1]}:••:••:${m[4]}:${m[5]}`)}</div></div></div>
      <div class="row"><div class="meta"><div class="sub">Song library</div><div class="title mono" style="font-size:14px">${LIB}</div></div></div>
    </div>
    <button class="btn danger" data-act="forget">Forget this machine</button>
    <p class="muted" style="font-size:13px;margin:0">This phone will need to scan the TV's QR code again to control it.</p>`;
}

/* ---------- QR scanner ---------- */
let scanStream = null, scanStop = null;
function loadJsQR() {
  if (window.jsQR) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/jsQR.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
async function openScanner() {
  const el = document.createElement('div');
  el.className = 'scan'; el.id = 'scanner';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Scan the TV QR code');
  el.innerHTML = `<div class="head"><button data-act="scanclose">Cancel</button><span class="ttl">Scan QR</span>
      <button class="torch hidden" data-act="torch" aria-label="Turn torch on or off">${I.torch}</button></div>
    <div class="mid"><div class="finder"><video playsinline muted></video><span class="c tl"></span><span class="c tr"></span><span class="c bl"></span><span class="c br"></span></div>
      <div><div class="hint">Point at the Web-APP QR on the TV</div><div class="hint2">It pairs as soon as the code is in the frame.</div></div></div>
    <div style="display:flex;flex-direction:column;align-items:center;gap:12px"><div class="err hidden" id="scanerr"></div></div>`;
  document.body.appendChild(el);
  const video = el.querySelector('video'), err = el.querySelector('#scanerr');
  const showErr = (m) => { err.textContent = m; err.classList.remove('hidden'); };
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
  } catch {
    return showErr(window.isSecureContext ? 'Camera is blocked. Allow camera access, or use “Paste link instead”.' : 'The camera only works on a secure (https) page. Use “Paste link instead”.');
  }
  video.srcObject = scanStream;
  await video.play().catch(() => {});
  const track = scanStream.getVideoTracks()[0];
  if (track.getCapabilities?.().torch) el.querySelector('.torch').classList.remove('hidden');
  let detector = null;
  if ('BarcodeDetector' in window) {
    try { const f = await window.BarcodeDetector.getSupportedFormats(); if (f.includes('qr_code')) detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch { /* fall back */ }
  }
  if (!detector) { try { await loadJsQR(); } catch { return showErr('Couldn’t load the scanner. Use “Paste link instead”.'); } }
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  let running = true, lastBad = '';
  scanStop = () => { running = false; };
  while (running) {
    await sleep(160);
    if (!running || video.readyState < 2) continue;
    let text = '';
    try {
      if (detector) { const codes = await detector.detect(video); text = codes[0]?.rawValue || ''; }
      else {
        const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        text = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data || '';
      }
    } catch { /* next frame */ }
    if (!text) continue;
    const dev = parsePairing(text);
    if (dev) { closeScanner(); pair(dev); toast('Paired with your machine'); return go('#/'); }
    if (text !== lastBad) { lastBad = text; showErr('That QR isn’t a karaoke machine’s Web-APP code.'); }
  }
}
function closeScanner() {
  scanStop?.(); scanStop = null;
  scanStream?.getTracks().forEach((t) => t.stop()); scanStream = null;
  $('#scanner')?.remove();
}
let torchOn = false;
async function toggleTorch() {
  const t = scanStream?.getVideoTracks()[0]; if (!t) return;
  torchOn = !torchOn;
  try { await t.applyConstraints({ advanced: [{ torch: torchOn }] }); } catch { torchOn = false; }
}

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.dataset.id;
  switch (b.dataset.act) {
    case 'add': return addSong(id, false);
    case 'top': return addSong(id, true);
    case 'retry': return addSong(id, !!rowState.get(id)?.top);
    case 'qtop': return moveToTop(id);
    case 'qdel': return removeSong(id);
    case 'shuffle': return shuffle();
    case 'remote': return remote(Number(b.dataset.n), b.dataset.ok || 'Sent');
    case 'prev': return prevOrReplay();
    case 'goqueue': return go('#/queue');
    case 'gosearch': return go('#/search');
    case 'go': return go(b.dataset.h);
    case 'back': return window.history.length > 1 ? window.history.back() : go('#/');
    case 'settings': return go('#/settings');
    case 'exsel': explore.sel = id; return renderExplore();
    case 'gosinger': return goSinger(b.dataset.name);
    case 'searchtitle': { // same song by other singers: search the title without "(MTV)"-style tags
      S.filter = 'all'; S.songs = []; S.singers = [];
      if (route().path === '/search') { $('#q').value = b.dataset.q; return doSearch(b.dataset.q); }
      S.q = b.dataset.q; doSearch(b.dataset.q); return go('#/search');
    }
    case 'singer': return go(`#/list?kind=singer&id=${encodeURIComponent(id)}&name=${encodeURIComponent(singerMeta.get(id)?.name || '')}`);
    case 'filter': S.filter = id; return renderSearch();
    case 'clearq': // with text: clear it; already empty: close search and go back home
      if (!$('#q').value) { $('#q').blur(); return go('#/'); }
      S.q = ''; S.songs = []; S.singers = []; $('#q').value = ''; $('#q').focus(); b.setAttribute('aria-label', 'Close search'); return renderResults();
    case 'moresearch': return doSearch(S.q, true);
    case 'morelist': return moreList();
    case 'region': Object.assign(SG, { region: Number(id), items: [], page: 0, done: false }); return moreSingers();
    case 'moresingers': return moreSingers();
    case 'clearhist': history = []; store.set(K.history, history); return renderHistory();
    case 'scan': return openScanner();
    case 'scanclose': return closeScanner();
    case 'torch': return toggleTorch();
    case 'pastetoggle': $('#paste').classList.toggle('hidden'); return $('#pastein')?.focus();
    case 'pastego': {
      const dev = parsePairing($('#pastein').value);
      if (!dev) return $('#pasteerr').classList.remove('hidden');
      pair(dev); toast('Paired with your machine'); return go('#/');
    }
    case 'forget':
      if (!window.confirm('Forget this machine on this phone?')) return;
      device = null; store.del(K.device); Object.assign(Q, { ok: null, playing: null, next: [], sung: [] });
      return go('#/pair');
  }
});

render();
refreshQueue();

/* Updates: GitHub Pages lets phones cache index.html for up to 10 minutes, so an open app can run an old version.
   When the app comes back to the foreground, compare our version with the live page's and reload if it's newer. */
const myVersion = new URL(import.meta.url).searchParams.get('v');
async function checkUpdate() {
  try {
    const html = await (await fetch(`index.html?nc=${Date.now()}`, { cache: 'no-store', signal: timeout() })).text();
    const live = html.match(/app\.js\?v=(\d+)/)?.[1];
    if (live && myVersion && live !== myVersion && sessionStorage.getItem('wasuka.reloadedFor') !== live) {
      sessionStorage.setItem('wasuka.reloadedFor', live); // never loop if the cached copy is still served
      location.reload();
    }
  } catch { /* offline: try next time */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
checkUpdate();
