import config from './config.js';
import { Google } from './google.js';
import { Ledger, isEntry } from './ledger.js';
import { isLink, readLink } from './link.js';

const $ = id => document.getElementById(id);
const USUAL = ['SGD', 'MYR', 'USD'], WHOLE = ['JPY', 'KRW', 'VND', 'ISK'];
const SYMBOL = { SGD: 'S$', MYR: 'RM', USD: 'US$', JPY: '¥', THB: '฿', TWD: 'NT$', KRW: '₩', IDR: 'Rp', VND: '₫', HKD: 'HK$', CNY: 'CN¥', PHP: '₱', INR: '₹', AUD: 'A$', NZD: 'NZ$', EUR: '€', GBP: '£', CHF: 'CHF', CAD: 'C$', TRY: '₺', NOK: 'Nkr', SEK: 'Skr', DKK: 'Dkr', ISK: 'Ikr' }, symbol = c => SYMBOL[c] || c;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Yen and the like have no cents, but any that are there still show. */
const number = (cents, c) => { const d = WHOLE.includes(c) && cents % 100 === 0 ? 0 : 2; return (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
const money = (cents, c) => symbol(c) + (/[a-z]$/i.test(symbol(c)) ? ' ' : '') + number(cents, c);
/** The two names, from the sheet. */
let people = ['', ''];
const other = p => people[1 - people.indexOf(p)];
/** Above zero, the second person owes the first. */
const signed = e => e.who === people[0] ? e.cents : -e.cents;
/** Everything shown is text, never HTML. */
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids); return n; };
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };

// Days are text like 2026-12-31, and sums on them are done in UTC, so no time zone can shift them.
const DAY = 864e5, WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const plus = (iso, n) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10), apart = (a, b) => (Date.parse(a) - Date.parse(b)) / DAY;
const weekday = iso => WEEK[new Date(iso).getUTCDay()], short = iso => MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3);
const say = iso => `${weekday(iso)} ${Number(iso.slice(8))} ${short(iso)} ${iso.slice(0, 4)}`;
/** "3", "3 dec", "3/12" or "3 dec 26". A day alone is in the month shown; with no year, it's the nearest one. Empty if it isn't a date. */
function readDay(text, shown, now) {
  const [day, month, year] = text.toLowerCase().replace(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*/g, ' ').match(/\d+|[a-z]+/g) || [];
  const m = !month ? Number(shown.slice(5, 7)) : /\d/.test(month) ? Number(month) : month.length > 2 ? MONTHS.findIndex(x => x.toLowerCase().startsWith(month)) + 1 : 0;
  const make = y => { const iso = `${y}-${String(m).padStart(2, '0')}-${String(Number(day)).padStart(2, '0')}`; return !isNaN(Date.parse(iso)) && plus(iso, 0) === iso ? iso : ''; };
  if (year) return make(year.length === 2 ? '20' + year : year);
  if (!month) return make(shown.slice(0, 4));
  const y = Number(now.slice(0, 4));
  return [y, y - 1, y + 1].map(make).filter(Boolean).sort((a, b) => Math.abs(apart(a, now)) - Math.abs(apart(b, now)))[0] || '';
}

const google = new Google(config);
const store = { get: k => { try { return JSON.parse(localStorage.getItem('loan.' + k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('loan.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
let ledger = store.get('sheet') && new Ledger((path, body) => google.sheets(path, body), store.get('sheet'));
/** For anything started by a tap: signs in first if Google's hour is up. Nothing may be awaited before this. */
const signedIn = async () => { if (!google.signedIn) await google.signIn(); };

const PAGE = 60;
let entries = [], balance = {}, show = 'All', shown = PAGE, currency = 'SGD', who = '', date = '', stripFrom = '', undoing = null, tried = null, fresh = '', readAt = 0, busy = false, linked = null, editing = null, draft = null, toastTimer;

function use(data, at = Date.now()) {
  readAt = at;
  if (String(people) !== String(data.people)) { people = data.people; who = linked ? payer(linked.paid) : ''; payers(); }
  balance = {};
  entries = data.entries.map(([date, what, cents, cur, by, at], i) => ({ i, date, what, cents, cur, who: by, at })).sort((a, b) => a.date.localeCompare(b.date) || a.i - b.i);
  for (const e of entries) e.after = balance[e.cur] = (balance[e.cur] || 0) + signed(e);
  entries.reverse();
  $('sheet').href = data.url;
  $('late').firstChild.textContent = data.waiting === 1 ? '1 entry was added the old way.' : data.waiting + ' entries were added the old way.';
  $('late').hidden = !data.waiting;
  $('unreadable').textContent = 'Not counted, because something is missing or misspelt in the Ledger tab: row ' + data.unreadable.join(', ') + '.';
  $('unreadable').hidden = !data.unreadable.length;
  $('status').hidden = $('problem').hidden = $('gate').hidden = $('saved').hidden = true;
  $('columns').hidden = $('bar').hidden = $('sheet').hidden = $('leave').hidden = false;
  draw(); fill();
}
/** Three everyday currencies, then any other that isn't settled. */
const live = () => [...USUAL, ...Object.keys(balance).filter(c => !USUAL.includes(c) && balance[c]).sort()];

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const fade = n => { if (!still()) n.animate([{ opacity: .2 }, { opacity: 1 }], 200); };
/** Closes up the row that was just taken out. The timer is for a page in the background, where animations wait. */
async function fold(row) {
  if (!row || still()) return;
  row.style.overflow = 'hidden'; row.style.minHeight = 0;
  const a = row.animate([{ height: row.offsetHeight + 'px', opacity: 1 }, { height: 0, paddingBlock: 0, opacity: 0 }], { duration: 220, easing: 'ease-out', fill: 'forwards' });
  await Promise.race([a.finished, new Promise(ok => setTimeout(ok, 300))]);
}

function draw() {
  const before = [...$('postcard').querySelectorAll('.num')].map(n => n.textContent);
  $('postcard').replaceChildren(...[...people].reverse().map(p => {
    const sums = live().filter(c => balance[c] && (balance[c] > 0) === (p === people[1]));
    return el('div', 'side', el('h2', '', p + ' owes ' + other(p)), ...(sums.length ? sums.map(c => el('p', 'num', money(balance[c], c))) : [el('div', '', 'Nothing', $('stamps').content.cloneNode(true))]));
  }));
  if (before.length) for (const n of $('postcard').querySelectorAll('.num')) n.classList.toggle('changed', !before.includes(n.textContent));
  if (show !== 'All' && !live().includes(show)) show = 'All';
  choices($('filters'), ['All', ...live()], show, symbol, c => { show = c; shown = PAGE; draw(); fade($('list')); });
  currencies(); list(); form();
}
const currencies = () => $('currency').replaceChildren(...[...new Set([...live(), ...Object.keys(SYMBOL), currency])].map(c => new Option(c, c, false, c === currency)));
function choices(box, all, on, name, pick) {
  box.replaceChildren(...all.map(c => { const b = el('button', '', name(c)); b.type = 'button'; b.setAttribute('aria-pressed', c === on); b.onclick = () => { pick(c); [...box.children][all.indexOf(c)]?.focus(); }; return b; }));
}
const badge = p => { const b = el('span', 'who p' + people.indexOf(p), p[0]); b.ariaHidden = 'true'; return b; };

function list() {
  const q = $('search').value.trim().toLowerCase(), found = entries.filter(e => (show === 'All' || e.cur === show) && e.what.toLowerCase().includes(q)), months = [];
  for (const e of found.slice(0, shown)) {
    const [y, m, d] = e.date.split('-').map(Number), name = MONTHS[m - 1] + ' ' + y;
    if (months.at(-1)?.name !== name) months.push({ name, rows: el('div', 'box') });
    const amount = el('span', 'num', money(e.cents, e.cur));
    if (show !== 'All') amount.append(el('small', '', 'bal ' + (e.after < 0 ? '−' : '') + number(e.after, e.cur)));
    const row = el('button', 'row', badge(e.who), el('div', '', el('b', '', e.what), el('span', 'quiet', `${e.who} → ${other(e.who)} · ${d} ${MONTHS[m - 1].slice(0, 3)}`)), amount);
    row.type = 'button'; row.entry = e.i; row.title = 'Edit'; row.onclick = () => edit(e);
    if (e.i === editing?.i) row.classList.add('picked');
    if (fresh && e.i === fresh.i) { row.classList.add('new'); if (!fresh.seen) row.classList.add('arrive'); fresh.seen = true; }
    months.at(-1).rows.append(row);
  }
  $('list').replaceChildren(...months.map(m => el('section', '', el('h2', '', m.name), m.rows)));
  $('more').textContent = !found.length ? 'Nothing matches.' : found.length > shown ? 'Loading older entries…' : `That’s all ${found.length === 1 ? 'of it: 1 entry' : found.length + ' entries'}.`;
}
new IntersectionObserver(([x]) => { if (x.isIntersecting && $('more').textContent.startsWith('Loading')) { shown += PAGE; list(); } }, { rootMargin: '600px' }).observe($('more'));

const plain = cents => String(cents % 100 ? (cents / 100).toFixed(2) : cents / 100);
const typed = () => { const t = $('amount').value.replace(/[,\s]/g, ''); if (editing && currency === editing.cur && t === plain(editing.cents)) return editing.cents; return (WHOLE.includes(currency) ? /^\d+$/ : /^(\d+\.?\d{0,2}|\.\d{1,2})$/).test(t) ? Math.round(Number(t) * 100) : 0; };
const ready = () => typed() > 0 && who && $('what').value.trim() && date && !busy && (!editing || altered());
/** Whether the form says anything different from the entry being edited. */
const altered = () => typed() !== editing.cents || currency !== editing.cur || who !== editing.who || date !== editing.date || $('what').value.trim() !== editing.what.trim();
function form() {
  $('sign').textContent = symbol(currency);
  for (const b of $('payers').children) b.setAttribute('aria-pressed', b.value === who);
  const cents = typed(), now = balance[currency] || 0;
  let text = '';
  if ($('amount').value.trim() && !cents) text = `Type the amount as a plain number, like ${WHOLE.includes(currency) ? '1200' : '12.50'}.`;
  else if (cents && who && (!editing || altered())) {
    const next = now - (editing?.cur === currency ? signed(editing) : 0) + (who === people[0] ? cents : -cents), flips = now && next && now > 0 !== next > 0;
    text = !next ? `That clears the ${symbol(currency)} balance.` : `${next > 0 ? people[1] : people[0]} will owe ${money(next, currency)}` + (flips ? `. Now it’s ${now > 0 ? people[1] : people[0]} who owes.` : ` (now ${money(now, currency)})`);
  }
  $('effect').textContent = text;
  about();
  $('save').disabled = !ready();
  $('save').textContent = editing ? busy ? 'Saving…' : 'Save changes' : busy ? 'Adding…' : 'Add to the sheet';
}
const payers = () => $('payers').replaceChildren(...people.map(p => { const b = el('button', '', badge(p), el('span', '', el('b', '', p), el('span', 'quiet', other(p) + ' owes'))); b.type = 'button'; b.value = p; b.onclick = () => { who = p; form(); }; return b; }));
for (const id of ['amount', 'what']) $(id).oninput = () => { if (blank()) linked = null; form(); };
$('currency').onchange = () => { currency = $('currency').value; form(); };

// The date: scroll the days, type it, or use the calendar. The day in the middle is the one picked.
const CELL = 48, SPAN = 60;
function mark() {
  if (document.activeElement !== $('day')) $('day').value = say(date);
  $('date').value = date;
  const i = apart(date, stripFrom);
  for (const b of $('days').querySelectorAll('[aria-pressed=true]')) b.setAttribute('aria-pressed', false);
  $('days').children[i]?.setAttribute('aria-pressed', true);
  form();
}
const centre = () => { $('days').scrollLeft = apart(date, stripFrom) * CELL; };
function setDate(iso) {
  date = iso; stripFrom = plus(iso, -SPAN);
  $('days').replaceChildren(...Array.from({ length: SPAN * 2 + 1 }, (_, i) => {
    const d = plus(stripFrom, i), first = d.endsWith('-01'), b = el('button', first ? 'first' : '', el('small', '', d === today() ? 'Today' : first ? short(d) : weekday(d)), String(Number(d.slice(8))));
    b.type = 'button'; b.tabIndex = -1; b.ariaLabel = say(d); b.setAttribute('aria-pressed', false);
    b.onclick = () => $('days').scrollTo({ left: i * CELL, behavior: still() ? 'auto' : 'smooth' });
    return b;
  }));
  mark(); centre();
}
$('days').onscroll = () => {
  if (!$('days').clientWidth) return; // the form is closed
  const iso = plus(stripFrom, Math.max(0, Math.min(SPAN * 2, Math.round($('days').scrollLeft / CELL))));
  if (iso !== date) { date = iso; mark(); }
};
// Near either end, carry on from there.
$('days').onscrollend = () => { if (Math.abs(apart(date, stripFrom) - SPAN) > SPAN - 10) setDate(date); };
new ResizeObserver(() => { if ($('days').clientWidth) centre(); }).observe($('days'));
$('day').onfocus = () => $('day').select();
$('day').onblur = () => { setDate(readDay($('day').value, date, today()) || date); $('day').value = say(date); };
$('day').onkeydown = e => {
  const n = { ArrowUp: 1, ArrowDown: -1 }[e.key];
  if (n) { e.preventDefault(); setDate(plus(date, n)); $('day').value = say(date); }
  if (e.key === 'Enter') { e.preventDefault(); $('day').blur(); }
};
$('date').onchange = () => { if ($('date').value) setDate($('date').value); };

// A link can fill in the form (link.js). Nothing is saved until Add is pressed.
const blank = () => !$('what').value && !$('amount').value;
/** The link says "me" or "partner". Which name is "me" is asked once and kept on this device. Empty if it isn't known. */
const payer = paid => { const me = store.get('me'); return !paid || !people.includes(me) ? '' : paid === 'me' ? me : other(me); };
/** Runs once the sheet has been read. The link stays in the address until then, so signing in first doesn't lose it. */
function fill() {
  if (!isLink(location.hash) || busy || $('columns').hidden) return;
  if (editing) stopEditing();
  const link = readLink(location.hash);
  history.replaceState(null, '', location.pathname + location.search);
  if (!link) return;
  if (matchMedia('(max-width: 819px)').matches) adding(true, $('form')); // not the amount: that would bring up the keyboard
  $('amount').value = link.cents ? plain(link.cents) : '';
  $('what').value = link.what;
  if (link.currency) currency = link.currency;
  who = payer(link.paid);
  linked = { paid: link.paid, ask: link.paid && !who, missing: [!link.cents && 'amount', !link.currency && 'currency', !link.what && 'description', !link.paid && 'who paid', !link.date && 'date'].filter(Boolean) };
  $('refused').hidden = true;
  currencies(); setDate(link.date || today());
}
addEventListener('hashchange', fill);
/** What to know about a form that a link filled in. */
function about() {
  const twin = linked && who && entries.find(e => e.date === date && e.cents === typed() && e.cur === currency && e.who === who), m = linked?.missing || [];
  $('ask').textContent = !linked?.ask ? '' : (linked.paid === 'me' ? 'You paid this one, so tap your name.' : 'The other person paid this one, so tap their name.') + ' It’s remembered for next time.';
  $('check').textContent = [m.length && `The link didn’t give the ${m.join(', ').replace(/, ([^,]*)$/, ' and $1')}. Check before adding.`, twin && `Already in the list: “${twin.what}”, with the same date, amount and payer.`].filter(Boolean).join(' ');
  $('check').hidden = !$('check').textContent;
}

function adding(on, focus = $('amount')) {
  document.body.classList.toggle('adding', on);
  for (const x of [document.querySelector('header'), $('main'), $('postcard'), $('bar')]) x.inert = on;
  if (on) { hideToast(); if (blank()) { linked = null; setDate(today()); } focus.focus({ preventScroll: true }); } else $('open').focus({ preventScroll: true });
}
function clear() { linked = null; $('amount').value = $('what').value = who = ''; setDate(today()); $('refused').hidden = true; }
/** The same form, filled in from an entry. Anything half typed for a new one comes back afterwards. */
function edit(e) {
  if (busy) return;
  if (!editing) draft = { amount: $('amount').value, what: $('what').value, currency, who, date, linked };
  editing = e; linked = null;
  $('amount').value = plain(e.cents); $('what').value = e.what; currency = e.cur; who = e.who;
  editForm(); setDate(e.date);
  if (matchMedia('(max-width: 819px)').matches) adding(true, $('form')); else { hideToast(); $('form').focus({ preventScroll: true }); }
}
function stopEditing() {
  editing = null;
  $('amount').value = draft.amount; $('what').value = draft.what; ({ currency, who, linked } = draft);
  editForm(); setDate(draft.date); draft = null;
}
function editForm() {
  document.body.classList.toggle('editing', !!editing);
  $('form').ariaLabel = $('form').querySelector('h2').textContent = editing ? 'Edit' : 'Add';
  $('refused').hidden = true; currencies(); list();
}
function close() {
  if (editing && busy) return; // wait to hear whether it was saved
  const row = editing?.i;
  if (document.body.classList.contains('adding')) adding(false);
  if (editing) { stopEditing(); [...document.querySelectorAll('.row')].find(r => r.entry === row)?.focus({ preventScroll: true }); }
}
$('open').onclick = () => adding(true);
$('cancel').onclick = $('scrim').onclick = close;
addEventListener('keydown', e => { if (e.key === 'Escape' && (editing || document.body.classList.contains('adding'))) close(); });

function toast(text, canUndo) {
  clearTimeout(toastTimer);
  $('toast').firstElementChild.textContent = text; $('undo').hidden = !canUndo; $('toast').hidden = false;
  toastTimer = setTimeout(hideToast, canUndo ? 12000 : 5000);
}
function hideToast() { $('toast').hidden = true; }
const words = e => String(e?.message || e).replace(/^\w*Error: /, '');

$('form').onsubmit = async e => {
  e.preventDefault();
  if (!ready()) return;
  if (editing) return saveEdit();
  const entry = { date, what: $('what').value.trim(), cents: typed(), currency, who }, key = JSON.stringify(entry);
  busy = true; $('refused').hidden = true; form();
  try {
    await signedIn();
    const again = tried?.key === key; // the same entry, after a try that may have gone through
    if (!again) tried = { key, at: await ledger.stamp() };
    entry.at = tried.at;
    await ledger.add(entry, again);
    undoing = async () => { await ledger.undo(entry); await fold(document.querySelector('.row.new')); }; tried = null;
  } catch (err) {
    busy = false;
    if (!err.unsure) tried = null;
    $('refused').textContent = words(err) + (err.unsure ? ' It may have been added. Trying again is safe: it won’t go in twice.' : ' It wasn’t added.'); $('refused').hidden = false;
    return form();
  }
  if (linked?.ask) store.set('me', linked.paid === 'me' ? who : other(who)); // only now, so a slip of the finger isn't kept
  busy = false; show = 'All'; shown = PAGE; find(false);
  clear(); if (document.body.classList.contains('adding')) adding(false);
  await read(r => Math.abs(r[5] - entry.at) < 1e-8); toast('Added to the sheet', true);
};
async function saveEdit() {
  const before = { date: editing.date, what: editing.what, cents: editing.cents, currency: editing.cur, who: editing.who, at: editing.at };
  const after = { ...before, date, what: $('what').value.trim(), cents: typed(), currency, who }, key = JSON.stringify([before, after]);
  busy = true; $('refused').hidden = true; form();
  try {
    await signedIn();
    const again = tried?.key === key;
    tried = { key };
    await ledger.edit(before, after, again);
    tried = null;
  } catch (err) {
    busy = false;
    if (!err.unsure) tried = null;
    $('refused').textContent = words(err) + (err.unsure ? ' It may have been saved. Trying again is safe.' : ' It wasn’t saved.'); $('refused').hidden = false;
    return form();
  }
  undoing = () => ledger.edit(after, before);
  busy = false; close();
  await read(r => isEntry(r, after)); toast('Saved to the sheet', true);
}
/** Undo and Bring in: do it, read the sheet again, say so. */
async function change(work, done) {
  try { await signedIn(); await work(); } catch (err) { return toast(words(err)); }
  await read(); toast(done);
}
$('undo').onclick = () => { hideToast(); change(undoing, 'Undone'); };
$('bring').onclick = async () => { $('bring').disabled = true; await change(() => ledger.bringIn(), 'Brought into the Ledger tab'); $('bring').disabled = false; };
function find(on) {
  $('tools').classList.toggle('finding', on);
  $('search').tabIndex = on ? 0 : -1; $('glass').ariaLabel = on ? 'Close search' : 'Search entries';
  if (!on && $('search').value) { $('search').value = ''; search(); }
  if (on) $('search').focus(); else $('search').blur();
}
function search() { $('wipe').hidden = !$('search').value; shown = PAGE; list(); }
$('search').oninput = search;
$('search').onkeydown = e => { if (e.key === 'Escape') find(false); };
$('glass').onclick = () => find(!$('tools').classList.contains('finding'));
$('wipe').onclick = () => { $('search').value = ''; search(); $('search').focus(); };
// A tap elsewhere puts the keyboard away, but only an empty search closes.
document.addEventListener('mousedown', e => { if ($('tools').classList.contains('finding') && !$('find').contains(e.target)) { $('search').blur(); if (!$('search').value) find(false); } });
let reading = 0;
async function read(added) {
  if (!config.clientId) return gate('Not set up yet', 'The app still needs its Google Cloud details. The README says where they go.');
  if (!google.known) return gate('Sign in with Google', 'The app opens one sheet, the one you choose next, and nothing else in your Drive.', 'Sign in', connect);
  if (!ledger) return askSheet();
  if (!google.signedIn) return stale();
  const turn = ++reading;
  try {
    const data = await ledger.load();
    if (turn !== reading || (busy && !added)) return;
    if (data.missing) return gate('That’s a different sheet', 'It has no Ledger tab.', 'Choose another sheet', () => askSheet());
    const i = added ? data.entries.findIndex(added) : -1;
    fresh = i < 0 ? '' : { i };
    store.set('data', { data, at: Date.now() }); use(data);
  } catch (err) {
    if (turn !== reading) return;
    if (err.kind === 'signin') return stale();
    if (err.kind === 'denied') return askSheet('Can’t open the sheet', 'Either the sheet isn’t shared with this Google account, or this account hasn’t picked it in Google’s window yet. ');
    if (!$('columns').hidden) return stale(words(err));
    $('status').hidden = true; $('problem').firstElementChild.textContent = 'Couldn’t read the sheet. ' + words(err); $('problem').hidden = false;
  }
}
/** What was last read stays on screen, and adding still works: it signs in on the tap. */
function stale(why = '') {
  if ($('columns').hidden) return gate('Sign in again', 'Google asks again after about an hour.', 'Sign in', connect);
  const t = new Date(readAt);
  $('status').hidden = $('problem').hidden = true;
  $('saved').firstElementChild.textContent = (why ? why + ' ' : '') + `As of ${t.getDate()} ${MONTHS[t.getMonth()].slice(0, 3)}, ${t.toTimeString().slice(0, 5)}. Tap ⋯ then Refresh for the latest.`; $('saved').hidden = false;
}
/** Google only opens a sheet for the app once each account has picked it in Google's window. That happens on localhost, where the API key is; after that the link is enough. */
function askSheet(title = 'Choose the sheet', why = '') {
  if (config.apiKey) gate(title, why + 'Pick the sheet in Google’s window. Each Google account does this once.', 'Choose the sheet', choose, 'Use another account', () => connect(true));
  else { gate(title, why + 'Paste the sheet’s link.', 'Open the sheet', choose, 'Use another account', () => connect(true)); $('gate').querySelector('input').hidden = false; }
}
/** One thing to do before the balances can show. */
function gate(title, text, go, act, second, act2) {
  const [h, p, link, a, b] = $('gate').children;
  link.hidden = true;
  h.textContent = title; p.textContent = text; a.textContent = go || ''; b.textContent = second || '';
  a.hidden = !go; b.hidden = !second;
  const run = f => async () => { a.disabled = b.disabled = true; try { await f(); } catch (err) { if (err.kind !== 'closed') p.textContent = words(err); } a.disabled = b.disabled = false; };
  a.onclick = run(() => act()); b.onclick = run(() => act2());
  a.disabled = b.disabled = false;
  $('gate').hidden = false; $('status').hidden = $('problem').hidden = $('saved').hidden = $('columns').hidden = $('bar').hidden = $('sheet').hidden = $('leave').hidden = true;
}
async function connect(another) {
  if (another === true) { await google.signIn(true); localStorage.removeItem('loan.me'); } else await signedIn();
  await read();
}
async function choose() {
  await signedIn();
  const link = $('gate').querySelector('input').value.trim();
  const id = config.apiKey ? await google.pick() : (/\/spreadsheets\/d\/([\w-]+)/.exec(link) || /^([\w-]{20,})$/.exec(link))?.[1];
  if (!id && !config.apiKey) throw new Error('That isn’t a link to a Google Sheet.');
  if (id) { store.set('sheet', id); ledger = new Ledger((path, body) => google.sheets(path, body), id); }
  await read();
}
function menu(on) { $('items').hidden = !on; $('dots').ariaExpanded = on; }
$('dots').onclick = () => menu($('items').hidden);
$('items').onclick = () => menu(false);
document.addEventListener('pointerdown', e => { if (!$('menu').contains(e.target)) menu(false); });
$('menu').onkeydown = e => { if (e.key === 'Escape' && !$('items').hidden) { e.stopPropagation(); menu(false); $('dots').focus(); } };
$('menu').addEventListener('focusout', e => { if (e.relatedTarget && !$('menu').contains(e.relatedTarget)) menu(false); });
/** The one refresh: the newest app, then the newest entries. An app on the Home Screen has no browser button for it. */
$('reload').onclick = async () => {
  if (busy) return;
  $('reload').disabled = true;
  try {
    if (google.known && ledger) await signedIn().catch(err => { if (err.kind !== 'closed') throw err; });
    if (editing) { const before = readAt; await read(); if (readAt !== before) toast('Entries are up to date'); return; } // starting again would lose the edit
    toast('Refreshing…');
    // Browsers keep the app's files for a while, so fetch each again before starting over. Offline, this stops here and the page stays.
    const files = performance.getEntriesByType('resource').map(r => r.name.split('?')[0]).filter(u => u.startsWith(location.origin) && u.endsWith('.js'));
    await Promise.all([location.pathname, ...new Set(files)].map(async u => { const r = await fetch(u, { cache: 'reload', signal: AbortSignal.timeout(15000) }); if (!r.ok) throw 0; await r.arrayBuffer(); }))
      .catch(() => { throw new Error('Couldn’t refresh. Check your connection.'); });
    try { sessionStorage.setItem('loan.refreshed', JSON.stringify(blank() ? {} : { amount: $('amount').value, what: $('what').value, currency, who, date })); } catch { /* private mode */ }
    location.reload();
  } catch (err) { toast(words(err)); } finally { $('reload').disabled = false; }
};
/** After a refresh: puts back anything half typed, and says it worked. */
async function refreshed(first) {
  let kept;
  try { kept = JSON.parse(sessionStorage.getItem('loan.refreshed')); sessionStorage.removeItem('loan.refreshed'); } catch { /* private mode */ }
  if (!kept) return;
  if (kept.date) { $('amount').value = kept.amount; $('what').value = kept.what; currency = kept.currency; currencies(); setDate(kept.date); }
  await first;
  if (people.includes(kept.who)) { who = kept.who; form(); }
  if (!$('columns').hidden && $('saved').hidden) toast('Up to date');
}
$('leave').onclick = () => { google.forget(); for (const k of ['sheet', 'data', 'me']) localStorage.removeItem('loan.' + k); location.reload(); };
// The other person may have added something since.
document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy && ledger && Date.now() - readAt > 60000) read(); });
google.prepare().catch(() => {});
clear();
const saved = google.known && ledger && store.get('data');
if (saved?.data?.people) use(saved.data, saved.at);
refreshed(read());
