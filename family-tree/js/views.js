// What each screen looks like. No state lives here: everything comes from the app.
import { html, Component } from './vendor/preact-htm.js';
import { fullName, shortName } from './ged.js';
import { fit, initials, width } from './text.js';
import { ageOf } from './age.js';

const ICONS = {
  next: 'M9 6l6 6-6 6', close: 'M7 7l10 10M17 7L7 17', plus: 'M12 5.5v13M5.5 12h13', minus: 'M6 12h12', find: 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM16 16l4 4', tick: 'M5 12.5l4.5 4.5L19 7.5',
  undo: 'M9 5L4.5 9.5L9 14M5 9.5h9a5 5 0 0 1 0 10h-3', fit: 'M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15', file: 'M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14 3v5h5',
  upload: 'M12 15V4M8 8l4-4 4 4M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4', folder: 'M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1-1'
};
export const Icon = ({ i, class: c }) => html`<svg viewBox="0 0 24 24" aria-hidden="true" class=${c}><path d=${ICONS[i]} /></svg>`;

/* ---------- before the tree ---------- */
const Face = ({ x, y, r, bg, fg }) => html`<g transform=${`translate(${x} ${y})`}><circle r=${r} fill=${bg} /><g clip-path=${`url(#c${r})`} fill=${fg}><circle cy=${-r * 0.21} r=${r * 0.34} /><ellipse cy=${r * 0.84} rx=${r * 0.63} ry=${r * 0.58} /></g></g>`;
export const SignIn = ({ app, S }) => html`<main class="signin">
  <svg class="art" viewBox="-30 -70 450 520" aria-hidden="true">
    <defs><clipPath id="c62"><circle r="56" /></clipPath><clipPath id="c48"><circle r="43" /></clipPath></defs>
    <path d="M102 74H288M195 74V264M71 264V224Q71 212 83 212H307Q319 212 319 224V264" fill="none" stroke="var(--pc-ink)" stroke-width="2.5" />
    <${Face} x=${102} y=${74} r=${62} bg="var(--pc-indigo)" fg="var(--pc-indigo-soft)" /><${Face} x=${288} y=${74} r=${62} bg="var(--pc-mustard)" fg="#1F1D2B" />
    <${Face} x=${71} y=${312} r=${48} bg="var(--pc-cat-06)" fg="#FBF6EE" /><${Face} x=${195} y=${312} r=${48} bg="#1F1D2B" fg="var(--pc-mustard)" /><${Face} x=${319} y=${312} r=${48} bg="var(--pc-cat-12)" fg="#FBF6EE" />
  </svg>
  <div class="words">
    <h1 class="h1">${S.shared ? 'Someone shared a family tree with you' : 'Your family tree, kept in your own Drive'}</h1>
    <p class="muted">${S.shared ? 'Sign in with the Google account they shared it with, and it opens here.' : 'Drag around it, pinch to zoom, tap someone to see their family. It’s saved as a plain .ged file, so other genealogy apps can open it too.'}</p>
    ${app.drive.configured
      ? html`<button type="button" class="btn google" disabled=${S.busy} onClick=${() => app.signIn()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
        ${S.busy ? 'Waiting for Google…' : 'Continue with Google'}</button>
        <p class="small" style="text-align:center">This only shares your name and email.</p>`
      : html`<p class="callout">Google sign-in isn’t set up for this copy of the app yet. The steps are in README.md.</p>`}
  </div></main>`;

const Point = ({ icon, title, sub }) => html`<div class="row"><${Icon} i=${icon} /><span><b>${title}</b><span class="small">${sub}</span></span></div>`;
export const Intro = ({ app, S }) => html`<main class="page"><div>
  <h1 class="h1">${app.drive.name ? `Hi ${app.drive.name}, here’s how it works` : 'Here’s how it works'}</h1>
  <div class="list">
    <${Point} icon="plus" title="Build your tree" sub="Add parents, partners and children in a few taps" />
    <${Point} icon="folder" title="It stays in your Drive" sub="Saved as a .ged file in a folder called family-tree" />
    <${Point} icon="link" title="Share it with family" sub="You decide who can look and who can edit" /></div>
  <p class="muted">${S.shared ? 'Next, Google asks for Drive access, so the tree shared with you can open.' : 'Next, Google asks for Drive access, so your tree has somewhere to be saved.'} The app only sees files it makes or you choose.</p>
  <div class="stack"><button type="button" class="btn primary big" disabled=${S.busy} onClick=${app.allowDrive}>${S.busy ? 'Waiting for Google…' : 'Next'}</button>
  <button type="button" class="btn text" disabled=${S.busy} onClick=${() => app.signIn(true)}>Use another account</button></div>
  ${app.drive.email && html`<p class="small">Signed in as ${app.drive.email}</p>`}</div></main>`;

const Way = ({ icon, title, sub, go, off }) => html`<button type="button" class="row way" onClick=${go} disabled=${off}><${Icon} i=${icon} /><span><b>${title}</b><span class="small">${sub}</span></span><${Icon} i="next" class="next" /></button>`;
export const Setup = ({ app, S }) => {
  const bad = S.trouble, declined = bad === 'declined', at = S.step, done = at >= 4 && !bad;
  const step = (n, title, sub) => { const ok = at >= n, wrong = bad && at === n - 1; return html`<li class=${ok ? 'done' : wrong ? 'bad' : at === n - 1 ? '' : 'later'}><span><b>${(ok || wrong) && html`<${Icon} i=${ok ? 'tick' : 'close'} />`}</b><i></i></span><span><b>${title}</b><span class="small">${ok ? sub : wrong ? (declined ? 'Not given yet' : 'Didn’t work') : at === n - 1 ? 'Working on it…' : 'Waiting'}</span></span></li>`; };
  return html`<main class="page"><div>
    <h1 class="h1">${declined ? 'Drive access is off' : bad ? 'Couldn’t reach Drive' : done ? (S.files.length ? 'Which tree?' : 'Your folder is ready') : 'Setting up your folder'}</h1>
    ${!(done && S.files.length) && html`<ol class="steps">
      ${step(1, 'Signed in', app.drive.email || 'With Google')}${step(2, 'Drive access', 'For files this app makes or you open')}
      ${step(3, 'Folder family-tree', S.made ? 'Wasn’t there, so it was made in My Drive' : 'Found in your Drive')}${step(4, 'Look for .ged files', 'None yet')}</ol>`}
    ${bad && html`<div class="stack fade"><p class=${'callout' + (declined ? '' : ' error')}>${declined ? 'Google’s Drive permission wasn’t given. Without it there’s nowhere to save your tree.' : S.troubleText}</p>
      <button type="button" class="btn primary big" onClick=${() => (declined ? app.allowDrive() : app.setup())}>${declined ? 'Ask for Drive access again' : 'Try again'}</button>
      <button type="button" class="btn text" onClick=${() => app.signIn(true)}>Use another account</button></div>`}
    ${done && S.files.length > 0 && html`<${Files} app=${app} S=${S} />`}
    ${done && html`<div class="stack fade" style="gap:10px"><h2 class="label">${S.files.length ? 'Or bring in another' : 'Bring in a tree'}</h2><${Ways} app=${app} S=${S} /></div>`}
  </div></main>`;
};
export const Ways = ({ app, S }) => html`
  <${Way} icon="upload" title="Import a .ged file" sub="Copied from this device to the folder" go=${app.chooseFile} off=${S.busy} />
  <${Way} icon="plus" title="Start with yourself" sub="A new tree with one person in it" go=${app.askNew} off=${S.busy} />`;
export const Shared = ({ app, S }) => html`<main class="page"><div>
  <h1 class="h1">One more tap to open it</h1>
  <p class="muted">This app can’t see your Drive, only files you choose. Pick the shared tree in Google’s window once, and it opens straight away after that.</p>
  <div class="stack"><button type="button" class="btn primary big" disabled=${S.busy} onClick=${() => app.pick(S.shared)}>Choose the shared tree</button>
  <button type="button" class="btn text" onClick=${app.skipShared}>Go to my own trees</button></div>
  <p class="small">Nothing to pick? Ask them to share the file with ${app.drive.email || 'the Google account you signed in with'} in Drive.</p></div></main>`;

const day = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
export const Files = ({ app, S }) => html`<div class="list">${S.files.map((f) => {
  const on = f.id === app.store.id, owner = ((f.owners || [])[0] || {}).displayName, edit = f.capabilities && f.capabilities.canEdit;
  return html`<button type="button" class="row" key=${f.id} disabled=${S.busy} onClick=${() => (on && S.stage === 'tree' ? app.closeSheet() : app.open(f.id))}><${Icon} i="file" /><span><b>${f.name}</b><span class="small">${[on && app.tree ? `${app.tree.people.size} ${app.tree.people.size === 1 ? 'person' : 'people'}` : '', f.ownedByMe ? '' : owner ? `Shared by ${owner}` : 'Shared with you', edit ? '' : 'view only', `changed ${day(f.modifiedTime)}`].filter(Boolean).join(' · ')}</span></span>${on && html`<span class="tag" style="flex:none;display:block">Open</span>`}</button>`;
})}</div>`;

/* ---------- on the tree ---------- */
const cache = new Map();
const fitted = (s, w, max, min, single) => { const k = `${s}|${w}|${max}`; if (!cache.has(k)) { if (cache.size > 9000) cache.clear(); cache.set(k, fit(s, w, max, min, single)); } return cache.get(k); };
const Lines = ({ f }) => f.lines.map((l) => html`<b style=${{ fontSize: f.size + 'px' }}>${l}</b>`);
// The name sits on the circle's middle, whatever is above or below it. One line there can be the widest. Two are kept smaller, to leave room for the rest.
const named = (s, w, max, two, min, single) => { const f = fitted(s, 92, max, min, single); return f.lines.length < 2 ? f : fitted(s, w, two, min, single); };
const Middle = ({ f, over, under }) => html`<span>${over}</span><span><${Lines} f=${f} /></span><span>${under}</span>`;
export class Person extends Component {
  shouldComponentUpdate(n) { const p = this.props; return ['x', 'y', 'w', 'h', 'o', 'hue', 'halo', 'only', 'p'].some((k) => n[k] !== p[k]); }
  render({ app, p, x, y, w, h, o, hue, halo, only }) {
    const sur = p.given ? p.surname : '', age = ageOf(p), last = sur && !p.surnameFirst, near = named(shortName(p), 84, 16, last && age ? 14 : 16, 11, 12), mid = named(shortName(p), 88, sur ? 23 : 27, sur ? 18 : 27, 14, 14);
    const [room, most] = mid.lines.length > 1 ? [74, 14] : [82, Math.min(18, mid.size - 2)], far = sur && html`<small style=${{ fontSize: Math.max(12, Math.min(most, Math.floor(room / width(sur, 1)))) + 'px' }}>${sur}</small>`, by = sur && html`<small style=${{ fontSize: Math.max(10, Math.min(12, Math.floor((near.lines.length > 1 ? 68 : 78) / width(sur, 1)))) + 'px' }}>${sur}</small>`, yrs = age && html`<small class="age">${age.short}</small>`; // zoomed out: smaller than the name, but still readable at 50%
    return html`<div class="node" data-node=${p.id} style=${{ width: w + 'px', height: h + 'px', opacity: o, transform: `translate(${x}px,${y}px)`, '--hue': hue }}>
      <button type="button" class=${'person' + (halo ? ' halo' : '')} aria-label=${fullName(p) + (age ? `, ${age.long}` : '')} onClick=${() => app.select(p.id)} onFocus=${(e) => app.focused(e, p.id)}>
        <span class="disc"></span>
        ${(!only || only === 'near') && html`<span class="near"><${Middle} f=${near} over=${!last && by} under=${[last && by, yrs]} /></span>`}
        ${(!only || only === 'mid') && html`<span class="mid"><${Middle} f=${mid} over=${!last && far} under=${last && far} /></span>`}
        ${(!only || only === 'far') && html`<span class="far">${initials(p)}</span>`}
      </button></div>`;
  }
}
export const CardBody = ({ app, p }) => { // also rendered out of sight first, to measure how tall the card has to be
  const groups = app.kinRows(p.id), edit = app.store.canEdit, age = ageOf(p);
  return html`<div class="fade">
    <div class="who"><i>${initials(p)}</i><span><b>${fullName(p)}</b>${age && html`<span class="small">${age.long}</span>`}</span></div>
    <div class="fam">${groups.map((g) => html`<div key=${g.title}><span class="small">${g.title}</span><span>${g.rows.map((r) => html`<button type="button" class="kin" key=${r.id} aria-label=${'Go to ' + r.full} onClick=${() => app.goTo(r.id)}>${r.full}</button>`)}</span></div>`)}
      ${!groups.length && html`<span class="small" style="line-height:20px">${edit ? 'Nobody linked yet. Add a parent, partner or child.' : 'Nobody linked yet.'}</span>`}</div>
    ${edit && html`<div class="acts"><button type="button" class="btn primary" onClick=${app.askAdd}>Add</button><button type="button" class="btn" onClick=${app.askEdit}>Edit</button></div>`}
  </div>`;
};
export const Card = ({ app, p, x, y, w, h, hue, tall }) => html`<div class="node" data-node=${p.id} style=${{ width: w + 'px', height: h + 'px', zIndex: 3, transform: `translate(${x}px,${y}px)`, '--hue': hue }}><div class=${`card${tall ? ' tall' : ''}`} role="group" aria-label=${fullName(p)}>
  <${CardBody} app=${app} p=${p} /><button type="button" class="bare" aria-label="Close card" onClick=${app.closeCard}><${Icon} i="close" /></button></div></div>`;

/* ---------- sheets ---------- */
const NameFields = ({ app, S }) => { const f = S.form, both = f.given.trim() && f.surname.trim(); return html`
  <div class="two"><label class="field">Name<input id="given" type="text" autocomplete="off" autocapitalize="words" enterkeyhint="done" value=${f.given} onInput=${(e) => app.typed({ given: e.target.value })} /></label>
  <label class="field">Surname<input id="surname" type="text" autocomplete="off" autocapitalize="words" enterkeyhint="done" value=${f.surname} onInput=${(e) => app.typed({ surname: e.target.value })} /></label></div>
  ${both && html`<div class="field" role="group" aria-label="Write it as">Write it as<div class="seg">${[false, true].map((first) => html`<button type="button" class="cut" aria-pressed=${String(!!f.surnameFirst === first)} onClick=${() => app.typed({ surnameFirst: first })}>${(first ? [f.surname, f.given] : [f.given, f.surname]).map((s) => s.trim()).join(' ')}</button>`)}</div></div>`}`; };

const ROLE = { parent: ['Parent', '50%', 0], sibling: ['Sibling', '46px', 90], partner: ['Partner', 'calc(100% - 46px)', 90], child: ['Child', '50%', 180] };
const Add = ({ app, S }) => { const p = app.tree.people.get(S.addTo), fams = app.families(S.addTo), known = S.role === 'parent' ? app.known(S.addTo) : [], sharing = app.sharing(S), called = (id) => shortName(app.tree.people.get(id)), f = fitted(shortName(p), 72, 15, 10); return html`<div class="stack" style="gap:20px">
  <div class="roles" role="group" aria-label="How are they related">
    <span style=${{ '--hue': app.hue(p) }}><${Lines} f=${f} /></span>
    ${Object.keys(ROLE).map((k) => html`<i class=${k} key=${'to-' + k} aria-hidden="true"></i>`)}
    ${Object.entries(ROLE).map(([k, [t, x, y]]) => html`<button type="button" class="pill" key=${k} aria-pressed=${String(S.role === k)} disabled=${!app.canAdd(k)} style=${{ left: x, top: y + 'px' }} onClick=${() => app.setRole(k)}>${t}</button>`)}</div>
  <div class="stack">${S.role === 'child' && fams.length > 1 && html`<div class="field" role="group" aria-label="Other parent">Other parent<div class="picks">${fams.map((x) => html`<button type="button" class="pill cut" key=${x.id} aria-pressed=${String(S.form.into === x.id)} onClick=${() => app.typed({ into: x.id })}>${x.with ? shortName(app.tree.people.get(x.with)) : 'Not known'}</button>`)}</div></div>`}${known.length > 0 && html`<div class="picks" role="group" aria-label="Who">${[...known, null].map((id) => html`<button type="button" class="pill cut" key=${id || 'new'} aria-pressed=${String(S.form.who === id)} onClick=${() => app.typed({ who: id })}>${id ? called(id) : 'Someone new'}</button>`)}</div>`}
    ${!S.form.who && html`<${NameFields} app=${app} S=${S} />`}${sharing.length > 0 && html`<div class="field" role="group" aria-label="Also parent of">Also parent of<div class="picks ticks">${sharing.map((id) => html`<label class="tick" key=${id}><input type="checkbox" checked=${!S.form.skip[id]} onChange=${(e) => app.typed({ skip: { ...S.form.skip, [id]: !e.target.checked } })} />${called(id)}</label>`)}</div></div>`}${!app.canAdd('sibling') && html`<p class="small">To add a brother or sister, add a parent first.</p>`}</div></div>`; };

const DateField = ({ app, S, k, label }) => html`<label class="field">${label}<input id=${k} type="text" autocomplete="off" autocapitalize="off" enterkeyhint="done" placeholder="14 Feb 1934" value=${S.form[k]} onInput=${(e) => app.typed({ [k]: e.target.value })} /></label>`;
const Edit = ({ app, S }) => { const p = app.tree.people.get(S.form.id); return html`<div class="stack"><${NameFields} app=${app} S=${S} />
  <div class="two"><${DateField} app=${app} S=${S} k="birthDate" label="Birth date" />${S.form.dead && html`<${DateField} app=${app} S=${S} k="deathDate" label="Date of passing" />`}</div>
  <div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid var(--pc-line)">
  <label class="tick"><input id="dead" type="checkbox" checked=${S.form.dead} onChange=${(e) => app.typed({ dead: e.target.checked })} />Has passed</label>
  <button type="button" class="btn text danger" onClick=${app.remove}>${S.sure ? 'Tap again to remove' : 'Remove from tree'}</button></div>
  ${S.sure && html`<p class="callout error fade">This takes ${shortName(p)}${app.kinCount(p.id) ? ` and their links to ${app.kinCount(p.id) === 1 ? '1 person' : app.kinCount(p.id) + ' people'}` : ''} out of the tree. Everyone else stays.</p>`}</div>`; };

const Search = ({ app, S }) => { const hits = app.hits(); return html`<div class="stack"><label class="search"><${Icon} i="find" /><input id="q" type="search" aria-label="Name" placeholder="Name" autocomplete="off" enterkeyhint="search" value=${S.q} onInput=${(e) => app.setState({ q: e.target.value })} /></label>
  ${hits.length ? html`<div class="list">${hits.slice(0, 80).map((p) => html`<button type="button" class="row" key=${p.id} onClick=${() => app.goTo(p.id)}><i style=${{ background: app.hue(p) }}></i><span><b>${fullName(p)}</b>${ageOf(p) && html`<span class="small">${ageOf(p).long}</span>`}</span></button>`)}</div>` : html`<p class="muted">Nobody matches that. Try part of a first name or surname.</p>`}
  ${hits.length > 80 && html`<p class="small">Showing 80 of ${hits.length}. Keep typing to narrow it down.</p>`}</div>`; };

const Trees = ({ app, S }) => { const st = app.store; return html`<div class="stack" style="gap:16px">
  ${S.files.length ? html`<${Files} app=${app} S=${S} />` : html`<p class="muted">${app.drive.signedIn ? 'Looking in Drive…' : 'Reconnect to Drive to see your other trees.'}</p>`}
  <div class="stack" style="gap:8px"><div class="two" style="gap:8px"><button type="button" class="btn" disabled=${S.busy} onClick=${app.chooseFile}>Import a .ged</button><button type="button" class="btn" disabled=${S.busy} onClick=${app.askNew}>New tree</button></div>${st.canEdit && html`<div class="two" style="gap:8px"><button type="button" class="btn" disabled=${S.busy} onClick=${app.askFix}>Fix names</button><button type="button" class="btn" disabled=${S.busy} onClick=${app.askRename}>Rename this file</button></div>`}</div>
  <div class="stack" style="gap:8px"><h2 class="label">Share ${st.title}</h2><p class="small">Share the file in Drive first, then send your family this link. Drive decides who can view and who can edit.</p>
    <div class="two" style="gap:8px">${st.link && html`<a class="btn" href=${st.link} target="_blank" rel="noopener">Share in Drive</a>`}<button type="button" class="btn" onClick=${app.copyLink}><${Icon} i="link" />Copy link</button></div></div>
  <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:8px;border-top:1px solid var(--pc-line)"><span class="small cut">${app.drive.email && `Signed in as ${app.drive.email}`}</span><button type="button" class="btn text" style="flex:none" onClick=${app.signOut}>${S.sure ? 'Lose changes and sign out' : 'Sign out'}</button></div>
  ${S.sure && html`<p class="callout error fade">${st.waiting() === 1 ? '1 change hasn’t' : `${st.waiting()} changes haven’t`} reached Drive yet and would be lost.</p>`}</div>`; };

const New = ({ app, S }) => html`<div class="stack"><${NameFields} app=${app} S=${S} /><p class="small">Saved as a new .ged file in your family-tree folder.</p></div>`;

const Rename = ({ app, S }) => html`<div class="stack"><label class="field">File name<input id="file" type="text" autocomplete="off" enterkeyhint="done" value=${S.form.file} onInput=${(e) => app.typed({ file: e.target.value })} /></label>
  <p class="small">It stays a .ged file, and links you’ve shared keep working. Anyone it’s shared with sees the new name too.</p></div>`;

const Fix = ({ app, S }) => { const { list, keep } = S.form; return html`<div>${list.map((n) => html`<label class="row" key=${n.id}><input type="checkbox" checked=${!keep[n.id]} onChange=${(e) => app.typed({ keep: { ...keep, [n.id]: !e.target.checked } })} /><span><b>${keep[n.id] ? n.from : n.to}</b><span class="small">${n.from}</span></span></label>`)}</div>`; };

export const Sheet = ({ app, S }) => {
  const k = S.sheet, t = app.tree, p = t && t.people.get({ add: S.addTo, edit: S.form.id }[k]);
  const [title, sub, Body, act, label] = {
    add: () => [`Add someone next to ${shortName(p)}`, 'Pick where they sit', Add, app.saveNew, `Add ${S.role}`],
    edit: () => [`Edit ${shortName(p)}`, `Saved to ${app.store.name} in Drive`, Edit, app.saveEdit, 'Save'],
    search: () => ['Find a person', `${t.people.size} people in this tree`, Search],
    files: () => ['Your trees', 'My Drive / family-tree', Trees],
    rename: () => ['Rename file', app.store.name, Rename, app.saveRename, S.busy ? 'Renaming…' : 'Rename'],
    fix: () => ['Fix names', `${S.form.list.length} ${S.form.list.length === 1 ? 'name' : 'names'}`, Fix, app.saveFix, 'Save'],
    new: () => ['Start with yourself', 'You can add everyone else from here', New, app.saveTree, S.busy ? 'Creating…' : 'Create tree']
  }[k]();
  return html`<section class="sheet" role="dialog" aria-label=${title} ref=${app.setSheet}>
    <div class="grab" data-grab><div class="bar"></div><div class="head"><div><h2 class="h2 cut">${title}</h2><span class=${k === 'files' ? 'mono' : 'small'}>${sub}</span></div><button type="button" class="bare" aria-label="Close" onClick=${app.closeSheet}><${Icon} i="close" /></button></div></div>
    <form style="display:contents" onSubmit=${(e) => { e.preventDefault(); if (act) act(); else if (document.activeElement) document.activeElement.blur(); }}>
      <div class="body" ref=${(el) => { app.sheetBody = el; }}><${Body} app=${app} S=${S} /></div>
      ${act && html`<div class="foot"><button type="button" class="btn big" onClick=${app.closeSheet}>Cancel</button><button type="submit" class="btn primary big" disabled=${S.busy}>${label}</button></div>`}
    </form></section>`;
};
