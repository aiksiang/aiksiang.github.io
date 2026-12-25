// What each screen looks like. No state lives here: everything comes from the app.
import { html, Component } from './vendor/preact-htm.js';
import { fullName, shortName } from './ged.js';
import { fit, initials, wrap } from './text.js';
import { ageOf } from './age.js';

const ICONS = {
  next: 'M9 6l6 6-6 6', close: 'M7 7l10 10M17 7L7 17', plus: 'M12 5.5v13M5.5 12h13', minus: 'M6 12h12', tick: 'M5 12.5l4.5 4.5L19 7.5',
  undo: 'M9 5L4.5 9.5L9 14M5 9.5h9a5 5 0 0 1 0 10h-3', redo: 'M15 5L19.5 9.5L15 14M19 9.5h-9a5 5 0 0 0 0 10h3', fit: 'M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15', file: 'M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14 3v5h5',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1-1'
};
export const Icon = ({ i, class: c }) => html`<svg viewBox="0 0 24 24" aria-hidden="true" class=${c}><path d=${ICONS[i]} /></svg>`;

/* ---------- before the tree ---------- */
const Face = ({ x, y, r, bg, fg }) => html`<g transform=${`translate(${x} ${y}) scale(${r / 62})`}><circle r="62" fill=${bg} /><g clip-path="url(#face)" fill=${fg}><circle cy="-13" r="21" /><ellipse cy="52" rx="39" ry="36" /></g></g>`;
const Point = ({ icon, children }) => html`<li><${Icon} i=${icon} /><span>${children}</span></li>`;
export const SignIn = ({ app, S }) => html`<main class="signin"><div class="card">
  <header>
    <svg viewBox="0 0 360 148" aria-hidden="true">
      <defs><clipPath id="face"><circle r="56" /></clipPath></defs>
      <path d="M32 98V88Q32 78 22 78H-9M328 98V88Q328 78 338 78H369" class="far" /><path d="M142 46H218M180 46V98M106 98V88Q106 78 116 78H244Q254 78 254 88V98" />
      <${Face} x=${142} y=${46} r=${26} bg="#E3A21A" fg="#1F1D2B" /><${Face} x=${218} y=${46} r=${26} bg="#FBF6EE" fg="#3846A8" />
      <${Face} x=${106} y=${116} r=${20} bg="#2B8F87" fg="#FBF6EE" /><${Face} x=${180} y=${116} r=${20} bg="#1F1D2B" fg="#E3A21A" /><${Face} x=${254} y=${116} r=${20} bg="#CF6526" fg="#FBF6EE" />
      <g class="far"><${Face} x=${32} y=${116} r=${20} bg="#FBF6EE" fg="#3846A8" /><${Face} x=${328} y=${116} r=${20} bg="#FBF6EE" fg="#3846A8" /></g>
    </svg>
    <h1 class="h1">${S.shared ? 'Someone shared a family tree with you' : 'Family Tree'}</h1>
  </header>
  <div class="words">
    <ul>
      <${Point} icon="plus">Add family in a few taps<//>
      <${Point} icon="folder">Stored in your Google Drive<//>
      <${Point} icon="link">Share via Drive permissions and a shareable link<//></ul>
    ${S.declined && html`<p class="callout">Drive access wasn’t allowed. Your tree is saved there, so try again and allow it.</p>`}
    ${app.drive.configured
      ? html`<button type="button" class="btn google" disabled=${S.busy} onClick=${() => app.signIn()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
        ${S.busy ? 'Waiting for Google…' : 'Continue with Google'}</button>`
      : html`<p class="callout">Google sign-in isn’t set up for this copy of the app yet. The steps are in README.md.</p>`}
  </div></div></main>`;

const Way = ({ icon, title, sub, go, off }) => html`<button type="button" class="row way" onClick=${go} disabled=${off}><${Icon} i=${icon} /><span><b>${title}</b><span class="small">${sub}</span></span><${Icon} i="next" class="next" /></button>`;
export const Setup = ({ app, S }) => {
  const bad = S.trouble, at = S.step, done = at >= 3 && !bad;
  const step = (n, title, sub) => { const ok = at >= n, wrong = bad && at === n - 1; return html`<li class=${ok ? 'done' : wrong ? 'bad' : at === n - 1 ? '' : 'later'}><span><b>${(ok || wrong) && html`<${Icon} i=${ok ? 'tick' : 'close'} />`}</b><i></i></span><span><b>${title}</b><span class="small">${ok ? sub : wrong ? 'Didn’t work' : at === n - 1 ? 'Working on it…' : 'Waiting'}</span></span></li>`; };
  return html`<main class="page"><div>
    <h1 class="h1">${bad ? 'Couldn’t reach Drive' : done ? (S.files.length ? 'Which tree?' : 'Your folder is ready') : 'Setting up your folder'}</h1>
    ${!(done && S.files.length) && html`<ol class="steps">
      ${step(1, 'Signed in', app.drive.email)}${step(2, 'Folder family-tree', S.made ? 'Wasn’t there, so it was created in My Drive' : 'Found in your Drive')}${step(3, 'Look for .ged files', 'None yet')}</ol>`}
    ${bad && html`<div class="stack fade"><p class="callout error">${S.trouble}</p>
      <button type="button" class="btn primary big" onClick=${app.setup}>Try again</button>
      <button type="button" class="btn text" onClick=${() => app.signIn(true)}>Use another account</button></div>`}
    ${done && S.files.length > 0 && html`<${Files} app=${app} S=${S} />`}
    ${done && html`<div class="stack fade" style="gap:10px"><h2 class="label">${S.files.length ? 'Or bring in another' : 'Bring in a tree'}</h2><${Ways} app=${app} S=${S} /></div>`}
  </div></main>`;
};
export const Ways = ({ app, S }) => html`
  <${Way} icon="plus" title="Start with yourself" sub="A new tree with one person in it" go=${app.askNew} off=${S.busy} />
  <${Way} icon="folder" title="Select file from Google Drive" sub="Opens a .ged you keep there, and saves to it" go=${() => app.pick()} off=${S.busy} />`;
// Drive gives the same answer for a file that isn’t shared with them and one they haven’t picked here yet, so both ways on are offered.
export const Shared = ({ app, S }) => html`<main class="page"><div>
  <h1 class="h1">Open the shared tree</h1>
  <div class="stack"><button type="button" class="btn primary big" disabled=${S.busy} onClick=${() => app.pick(S.shared)}>Open file</button>
  <a class="btn big" href=${app.drive.page(S.shared)} target="_blank" rel="noopener">Request access</a>
  <button type="button" class="btn text" onClick=${app.skipShared}>Go to my own trees</button></div>
  <p class="small">Not shared with ${app.drive.email || 'you'} yet? Request access first.</p></div></main>`;

const day = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
export const Files = ({ app, S }) => html`<div class="list">${S.files.map((f) => {
  const on = f.id === app.store.id, owner = ((f.owners || [])[0] || {}).displayName, edit = f.capabilities && f.capabilities.canEdit;
  return html`<button type="button" class="row" key=${f.id} disabled=${S.busy} onClick=${() => (on && S.stage === 'tree' ? app.closeSheet() : app.open(f.id))}><${Icon} i="file" /><span><b>${f.name}</b><span class="small">${[f.ownedByMe ? '' : owner ? `Shared by ${owner}` : 'Shared with you', edit ? '' : 'view only', `changed ${day(f.modifiedTime)}`].filter(Boolean).join(' · ')}</span></span>${on && html`<span class="tag" style="flex:none;display:block">Open</span>`}</button>`;
})}</div>`;

/* ---------- on the tree ---------- */
const cache = new Map();
const fitted = (s, w, max, min) => { const k = `${s}|${w}|${max}`; if (!cache.has(k)) { if (cache.size > 9000) cache.clear(); cache.set(k, fit(s, w, max, min)); } return cache.get(k); };
const Lines = ({ f }) => f.lines.map((l) => html`<b style=${{ fontSize: f.size + 'px' }}>${l}</b>`);
// The name sits on the circle's middle, whatever is above or below it. Everyone's is the same size, small enough for long names to take one line.
const Middle = ({ name, size, over, under }) => html`<span>${over}</span><span>${wrap(name, 92, size).map((l) => html`<b style=${{ fontSize: size + 'px' }}>${l}</b>`)}</span><span>${under}</span>`;
export class Person extends Component {
  shouldComponentUpdate(n) { const p = this.props; return ['x', 'y', 'w', 'h', 'o', 'hue', 'halo', 'only', 'p'].some((k) => n[k] !== p[k]); }
  render({ app, p, x, y, w, h, o, hue, halo, only }) {
    const name = shortName(p), sur = p.given && p.surname && html`<small>${p.surname}</small>`, age = ageOf(p);
    return html`<div class="node" data-node=${p.id} style=${{ width: w + 'px', height: h + 'px', opacity: o, transform: `translate(${x}px,${y}px)`, '--hue': hue }}>
      <button type="button" class=${'person' + (halo ? ' halo' : '')} aria-label=${fullName(p) + (age ? `, ${age.long}` : '')} onClick=${() => app.select(p.id)} onFocus=${(e) => app.focused(e, p.id)}>
        <span class="disc"></span>
        ${(!only || only === 'near') && html`<span class="near"><${Middle} name=${name} size=${12} over=${sur} under=${age && html`<small class="age">${age.short}</small>`} /></span>`}
        ${(!only || only === 'mid') && html`<span class="mid"><${Middle} name=${name} size=${14} over=${sur} /></span>`}
        ${(!only || only === 'far') && html`<span class="far">${initials(p)}</span>`}
      </button></div>`;
  }
}
export const Details = ({ app, p, at }) => {
  const groups = app.kinRows(p.id), edit = app.store.canEdit, a = ageOf(p), age = a && a.long !== a.short && a.long; // only when it says more than the circle does
  return html`<div class="details fade" role="group" aria-label=${fullName(p)} tabindex="-1" ref=${app.setDetails} style=${{ width: at.w + 'px', maxHeight: at.room + 'px' }}>
    <div class="fam">
      ${age && html`<div class="small">${age}</div>`}
      ${groups.map((g) => html`<div key=${g.title}><span class="small">${g.title}</span><span>${g.rows.map((r) => r.id === p.id ? html`<span class="kin self" key=${r.id} aria-current="true">${r.full}</span>` : html`<button type="button" class="kin" key=${r.id} aria-label=${'Go to ' + r.full} onClick=${() => app.goTo(r.id)}>${r.full}</button>`)}</span></div>`)}</div>
    ${edit && html`<div class="acts"><button type="button" class="btn primary" onClick=${() => app.addNextTo(p.id)}>Add</button><button type="button" class="btn" onClick=${app.askEdit}>Edit</button></div>`}
    <button type="button" class="bare" aria-label="Close details" onClick=${app.closeDetails}><${Icon} i="close" /></button></div>`;
};

/* ---------- sheets ---------- */
const NameFields = ({ app, S }) => { const f = S.form; return html`
  <div class="two"><label class="field">Name<input id="given" type="text" autocomplete="off" autocapitalize="words" enterkeyhint="done" value=${f.given} onInput=${(e) => app.typed({ given: e.target.value })} /></label>
  <label class="field">Surname<input id="surname" type="text" autocomplete="off" autocapitalize="words" enterkeyhint="done" value=${f.surname} onInput=${(e) => app.typed({ surname: e.target.value })} /></label></div>`; };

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

const Trees = ({ app, S }) => { const st = app.store; return html`<div class="stack" style="gap:16px">
  ${S.files.length ? html`<${Files} app=${app} S=${S} />` : html`<p class="muted">${app.drive.signedIn ? 'Looking in Drive…' : 'Reconnect to Drive to see your other trees.'}</p>`}
  <div class="stack" style="gap:8px">${st.canEdit && html`<button type="button" class="btn" disabled=${S.busy} onClick=${app.askRename}>Rename this file</button>`}<button type="button" class="btn" disabled=${S.busy} onClick=${app.askNew}>New tree</button></div>
  <div class="stack" style="gap:8px"><h2 class="label">Share ${st.title}</h2><p class="small">Share the file in Drive first, then send your family this link. Drive decides who can view and who can edit.</p>
    <div class="two" style="gap:8px">${st.link && html`<a class="btn" href=${st.link} target="_blank" rel="noopener">Share in Drive</a>`}<button type="button" class="btn" onClick=${app.copyLink}><${Icon} i="link" />Copy link</button></div></div>
  <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:8px;border-top:1px solid var(--pc-line)"><span class="small cut">${app.drive.email && `Signed in as ${app.drive.email}`}</span><button type="button" class="btn text" style="flex:none" onClick=${app.signOut}>${S.sure ? 'Lose changes and sign out' : 'Sign out'}</button></div>
  ${S.sure && html`<p class="callout error fade">${st.waiting() === 1 ? '1 change hasn’t' : `${st.waiting()} changes haven’t`} reached Drive yet and would be lost.</p>`}</div>`; };

const New = ({ app, S }) => html`<div class="stack"><${NameFields} app=${app} S=${S} /><p class="small">Saved as a new .ged file in your family-tree folder.</p></div>`;

const Rename = ({ app, S }) => html`<div class="stack"><label class="field">File name<input id="file" type="text" autocomplete="off" enterkeyhint="done" value=${S.form.file} onInput=${(e) => app.typed({ file: e.target.value })} /></label>
  <p class="small">It stays a .ged file, and links you’ve shared keep working. Anyone it’s shared with sees the new name too.</p></div>`;

export const Sheet = ({ app, S }) => {
  const k = S.sheet, t = app.tree, p = t && t.people.get({ add: S.addTo, edit: S.form.id }[k]);
  const [title, sub, Body, act, label] = {
    add: () => [`Add someone next to ${shortName(p)}`, 'Pick where they sit', Add, app.saveNew, `Add ${S.role}`],
    edit: () => [`Edit ${shortName(p)}`, `Saved to ${app.store.name} in Drive`, Edit, app.saveEdit, 'Save'],
    files: () => ['Your trees', 'My Drive / family-tree', Trees],
    rename: () => ['Rename file', app.store.name, Rename, app.saveRename, S.busy ? 'Renaming…' : 'Rename'],
    new: () => ['Start with yourself', 'You can add everyone else from here', New, app.saveTree, S.busy ? 'Creating…' : 'Create tree']
  }[k]();
  return html`<section class="sheet" role="dialog" aria-label=${title} ref=${app.setSheet}>
    <div class="grab" data-grab><div class="bar"></div><div class="head"><div><h2 class="h2 cut">${title}</h2>${sub && html`<span class=${k === 'files' ? 'mono' : 'small'}>${sub}</span>`}</div><button type="button" class="bare" aria-label="Close" onClick=${app.closeSheet}><${Icon} i="close" /></button></div></div>
    <form style="display:contents" onSubmit=${(e) => { e.preventDefault(); if (act) act(); else if (document.activeElement) document.activeElement.blur(); }}>
      <div class="body" ref=${(el) => { app.sheetBody = el; }}><${Body} app=${app} S=${S} /></div>
      ${act && html`<div class="foot"><button type="button" class="btn big" onClick=${app.closeSheet}>Cancel</button><button type="submit" class="btn primary big" disabled=${S.busy}>${label}</button></div>`}
    </form></section>`;
};
