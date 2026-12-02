/* Elevate EMS Student Progress for partners (partners.elevateemsacademy.com).
   Agencies and departments that sponsor students sign in with their email + a 6-digit code emailed to them, then see
   the students Elevate EMS shared with them: each shared cohort's key dates, and one card per student at the level
   shared (Grade only · Grade + activity · Full progress). Everything comes from the "Elevate EMS Partner Portal" Apps
   Script (PARTNER_SCRIPT_URL in config.js); this page keeps only the sign-in (localStorage 'partner-session') and the
   last copy of what it showed (shown at once next time, then refreshed).
   While config.js still says PASTE, it runs on pretend students (sample mode): any email, any 6 digits. */

const SAMPLE = /PASTE/.test(PARTNER_SCRIPT_URL);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const keep = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { return null; } };
const todayIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const longDay = iso => new Date(iso + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const shortDay = iso => new Date(iso + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const pct = n => (Math.round(n * 10) / 10) + '%';
// "4 h 12 min" / "38 min"
const mins = n => n == null ? '–' : n >= 60 ? Math.floor(n / 60) + ' h' + (n % 60 ? ' ' + (n % 60) + ' min' : '') : n + ' min';
// "Today 3:04 PM" / "Yesterday" / "Mon, Nov 30"
function when(iso) {
  if (!iso) return 'Never';
  const d = new Date(iso), day = todayIso(), y = new Date(); y.setDate(y.getDate() - 1);
  const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (ds === day) return 'Today ' + t;
  if (y.toDateString() === d.toDateString()) return 'Yesterday ' + t;
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
const readJson = k => { try { return JSON.parse(keep(k) || 'null'); } catch { return null; } };

// A saved copy from an older version of this page may lack newer fields: fill them in so it still shows ("–").
// A student's id, the same as the Admin app's (its slug of their roster name).
const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
function tidy(d) {
  if (!d || !Array.isArray(d.cohorts)) return null;
  d.cohorts.forEach(c => { c.dates = c.dates || {}; c.dates.reviews = c.dates.reviews || []; c.msgs = c.msgs || []; c.unread = c.unread || 0; c.students = (c.students || []).map(st => {
    st.sid = st.sid || slug(st.name || '');
    if (st.progress) { st.progress.paperwork = st.progress.paperwork || []; st.progress.assignments = st.progress.assignments || []; }
    if (st.progress && !st.aw) st.aw = { skills: false, psych: '', lastPaper: false, dispo: '', conduct: [] };
    if (st.aw) st.aw.conduct = st.aw.conduct || [];
    return st;
  }); });
  return d;
}
const S = {
  session: keep('partner-session'), data: tidy(readJson('partner-data')), // (the last copy shows at once; a fresh one follows)
  step: 'email', email: keep('partner-email') || '', // email | code
  cohort: keep('partner-cohort') || '', open: {}, card: {}, pop: null, tip: null, search: '',
  busy: false, loading: false, err: '', note: '', menu: false, at: 0, sentAt: 0,
  // Bella / Nick: which partner they're viewing as (from "See their view" in the Admin app: ?as=<partner id>).
  as: new URLSearchParams(location.search).get('as') || keep('partner-as') || '',
};

if (new URLSearchParams(location.search).get('as')) { keep('partner-as', S.as); history.replaceState(null, '', location.pathname); }
async function call(action, params = {}) {
  if (SAMPLE) return sampleCall(action, params);
  let res;
  try { res = await fetch(PARTNER_SCRIPT_URL, { method: 'POST', body: JSON.stringify({ action, session: S.session, ...params }) }); }
  catch { throw new Error('No internet connection. Try again in a minute.'); }
  const out = await res.json();
  if (!out.ok) {
    if (out.signIn) signOut();
    throw new Error(out.error || 'Something went wrong.');
  }
  return out;
}
function signOut() {
  S.session = null; S.data = null; S.menu = false; S.step = 'email'; S.as = ''; keep('partner-as', null);
  keep('partner-session', null); keep('partner-data', null); keep('partner-cohort', null);
}
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200);
}

async function load() {
  if (!S.session || S.loading) return;
  S.loading = true; render();
  try {
    const d = await call('data', S.as ? { as: S.as } : {});
    S.data = tidy({ partners: d.partners, email: d.email, cohorts: d.cohorts, at: d.at, admin: d.admin || null });
    if (d.admin) { S.as = d.admin.as; keep('partner-as', S.as); }
    keep('partner-data', JSON.stringify(S.data)); S.at = Date.now();
  } catch (e) { if (S.session) toast(e.message); }
  S.loading = false; render();
}

/* ---------- Screens ---------- */
function render() {
  const app = document.getElementById('app');
  const focus = document.activeElement && document.activeElement.id, val = focus && document.activeElement.value;
  app.innerHTML = S.session ? (S.data ? homeView() : '<p class="loading">Loading your students…</p>') : signInView();
  if (focus) { const el = document.getElementById(focus); if (el) { el.focus(); if (val != null && el.value !== val) el.value = val; } }
}
function card(inner) {
  return `<div class="signin"><div class="signin-card"><div class="signin-band"><img src="logo-light.png" alt="Elevate EMS"></div><div class="signin-body">${inner}</div></div></div>`;
}
// "Send a new code" waits a minute after the last one (the script won't send sooner); the button counts down.
const CODE_WAIT = 60e3;
const codeWait = () => Math.max(0, Math.ceil((S.sentAt + CODE_WAIT - Date.now()) / 1000));
const mmss = n => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
setInterval(() => { const b = document.querySelector('[data-act="resend"]'); if (!b) return; const w = codeWait();
  b.textContent = w ? `Send a new code in ${mmss(w)}` : 'Send a new code'; b.disabled = !!w || S.busy; }, 1000);
const errLine = () => S.err ? `<p class="err">${esc(S.err)}</p>` : '';
const noteLine = () => S.note ? `<p class="note">${esc(S.note)}</p>` : '';

function signInView() {
  if (S.step === 'code') return card(`<h1>Check your email</h1>
    <p class="muted">We sent a 6-digit code to <b>${esc(S.email)}</b>.</p>
    <form data-form="code">
      <label class="field">Code<input id="code" name="code" class="code-in ${S.busy ? 'checking' : ''}" inputmode="numeric" autocomplete="one-time-code" maxlength="7" pattern="[0-9 ]*" value="${esc(S.codeVal || '')}" ${S.busy ? 'readonly' : ''} required></label>
      ${errLine()}${noteLine()}<button class="btn primary wide" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Checking…' : 'Sign in'}</button></form>
    <p class="links"><button class="link" data-act="resend" ${S.busy || codeWait() ? 'disabled' : ''}>${codeWait() ? `Send a new code in ${mmss(codeWait())}` : 'Send a new code'}</button><button class="link" data-act="other">Use a different email</button></p>`);
  return card(`<h1>Student Progress</h1>
    <p class="muted">Sign in to see how your EMT students are doing.</p>
    <form data-form="email">
      <label class="field">Your work email<input id="email" name="email" type="email" autocomplete="email" value="${esc(S.email)}" required></label>
      ${errLine()}${noteLine()}<button class="btn primary wide" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Sending…' : 'Email me a code'}</button></form>
    <p class="muted small">Only emails Elevate EMS has added for your organization can sign in.</p>`);
}

const ICON = {
  refresh: '<svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M16 9.6c3.3 0 6 2.2 6 5 0 1.3-.6 2.5-1.6 3.4l.9 2.8-3.1-1.4c-.7.2-1.4.3-2.2.3-3.3 0-6-2.2-6-5s2.7-5.1 6-5.1z" fill="currentColor" stroke="none"/><path d="M10 3.4c4.4 0 8 2.9 8 6.5s-3.6 6.5-8 6.5c-1 0-2-.1-2.9-.4L3 17.8l1.3-3.6C2.9 13 2 11.5 2 9.9c0-3.6 3.6-6.5 8-6.5z" fill="#fff"/><circle cx="6.6" cy="9.9" r="1.1" fill="currentColor" stroke="none"/><circle cx="10" cy="9.9" r="1.1" fill="currentColor" stroke="none"/><circle cx="13.4" cy="9.9" r="1.1" fill="currentColor" stroke="none"/></svg>', // (two speech bubbles: the front one with three dots)
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5.5 21V4"/><path d="M5.5 4.5h11l-2.5 4 2.5 4h-11"/></svg>',
  out: '<svg viewBox="0 0 24 24"><path d="M13 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H13"/><path d="M10 12h10M16.5 8.5 20 12l-3.5 3.5"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>',
};
function homeView() {
  const d = S.data, list = d.cohorts || [];
  if (!list.find(c => c.key === S.cohort)) S.cohort = list.length ? list[0].key : '';
  const c = list.find(x => x.key === S.cohort);
  // Bella / Nick: "Viewing as: [partner ▾]" across the top (partners never see it).
  const asBar = d.admin ? `<div class="as-bar"><label>Viewing as <select id="as-pick" aria-label="Viewing as">${d.admin.partners.map(p =>
    `<option value="${esc(p.id)}" ${p.id === d.admin.as ? 'selected' : ''}>${esc(p.org)}${p.active ? '' : ' (not active)'}</option>`).join('')}</select></label>
    <span class="as-note">Only you see this bar.</span></div>` : '';
  return `${asBar}<div class="sticky"><header class="top">
      <img src="logo.png" alt="">
      <div><h1>Student Progress</h1><p>${esc((d.partners || []).join(' · '))}</p></div>
      ${c ? cohortTitle(list, c, 'ct-wide') : ''}
      ${c ? `<button class="icon-btn chat-btn" data-act="pop" data-k="chat" title="Messages with Elevate EMS" aria-label="Messages with Elevate EMS">${ICON.chat}${c.unread ? '<span class="chat-dot" aria-label="new"></span>' : ''}</button>` : ''}
      <div class="menu-wrap"><button class="icon-btn" data-act="menu" title="Settings" aria-label="Settings" aria-expanded="${S.menu}">${ICON.gear}</button>
        ${S.menu ? `<div class="menu-pop"><p class="menu-who">${esc(d.email || '')}</p>
          <button data-act="refresh">${ICON.refresh}Refresh</button><button data-act="pop" data-k="report">${ICON.flag}Report a problem</button><button data-act="signout">${ICON.out}Sign out</button></div>` : ''}</div>
    </header>
    ${c ? `<div class="ct-narrow">${cohortTitle(list, c)}</div>` : ''}
  </div>
  <main class="wrap">
    ${c ? cohortView(c) : `<section class="box"><p class="empty">Nothing is shared with you right now. If that’s a surprise, reach out to Elevate EMS.</p></section>`}
    <p class="foot muted small">${S.loading ? 'Updating… · ' : d.at ? 'Updated ' + esc(when(d.at)) + ' · ' : ''}Elevate EMS Academy</p>
  </main>${S.pop && S.pop.k === 'report' ? reportView() : c && S.pop ? (S.pop.k === 'details' ? detailsView(c) : S.pop.k === 'chat' ? chatView(c) : popView(c)) : ''}`;
}

// The cohort's name in the header: with 2+ cohorts it opens a short list to switch (S.ctMenu); the ⓘ next to it opens
// the course details pop-up (a clipboard icon). Phones: the same thing on its own line under the header (.ct-narrow).
const INFO_ICON = '<svg viewBox="0 0 24 24"><rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3.5h6v1"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4.5"/></svg>'; // (a clipboard, like the Admin app's: course details)
function cohortTitle(list, c, cls = '') {
  const many = list.length > 1;
  return `<div class="ct ${cls}">
    ${many ? `<button class="ct-name" data-act="ctMenu" aria-expanded="${!!S.ctMenu}" aria-label="Switch cohort">${esc(c.key)} <span class="caret">▾</span></button>` : `<span class="ct-name">${esc(c.key)}</span>`}
    <button class="ct-info" data-act="pop" data-k="details" title="Course details" aria-label="Course details">${INFO_ICON}</button>
    ${many && S.ctMenu ? `<div class="ct-menu" role="menu">${list.map(x => `<button class="${x.key === c.key ? 'on' : ''}" role="menuitem" data-act="cohort" data-k="${esc(x.key)}">${esc(x.key)}</button>`).join('')}</div>` : ''}
  </div>`;
}
// The course details pop-up (every level): VAOEMS course no., orientation, Academy Week and every review session date.
function detailsView(c) {
  const dt = c.dates || {}, t = todayIso(), revs = dt.reviews || [], next = revs.find(r => r >= t);
  const line = (l, v) => v ? `<li><span>${l}</span><b>${v}</b></li>` : '';
  return `<div class="overlay" data-act="popClose"><div class="pop" role="dialog" aria-label="Course details" data-stop>
    <div class="pop-head"><div><h2>${esc(c.key)}</h2><p class="muted small">Course details</p></div><button class="x" data-act="popClose" aria-label="Close">×</button></div>
    <ul class="prog details">${line('VAOEMS course no.', esc(dt.courseNo || ''))}${line('Orientation', dt.firstDay ? esc(longDay(dt.firstDay)) : '')}
      ${line('Academy Week', dt.awStart ? esc(longDay(dt.awStart)) + (dt.awEnd ? ' – ' + esc(longDay(dt.awEnd)) : '') : '')}</ul>
    ${revs.length ? `<p class="mini-head">Review sessions</p><ul class="revs">${revs.map(r => `<li class="${r < t ? 'past' : ''} ${r === next ? 'next' : ''}">${esc(longDay(r))}</li>`).join('')}</ul>` : ''}
    ${!dt.courseNo && !dt.firstDay && !dt.awStart && !revs.length ? '<p class="muted">Course details aren’t set yet.</p>' : ''}
  </div></div>`;
}
// Report a problem (gear menu): a box and Send; it emails Bella and Nick (Reply goes to them).
function reportView() {
  const r = S.report || {};
  return `<div class="overlay" data-act="popClose"><div class="pop" role="dialog" aria-label="Report a problem" data-stop>
    <div class="pop-head"><div><h2>Report a problem</h2><p class="muted small">Something not working or looking wrong? Tell us and we’ll take a look.</p></div><button class="x" data-act="popClose" aria-label="Close">×</button></div>
    ${r.sent ? '<p class="note">Sent. We’ll take a look.</p>' : `<textarea id="report-text" class="report-in" rows="5" placeholder="What happened? What were you trying to do?">${esc(r.text || '')}</textarea>
      ${r.err ? `<p class="err">${esc(r.err)}</p>` : ''}
      <div class="pop-foot"><button class="btn primary" data-act="reportSend" ${r.busy ? 'disabled' : ''}>${r.busy ? 'Sending…' : 'Send'}</button></div>`}
  </div></div>`;
}
/* ---------- Messages: one conversation with Elevate EMS per cohort; a message can be about one student ---------- */
const CONTACT_EMAILS = 'gbrown@elevateemsacademy.com,nbrown@elevateemsacademy.com'; // ("email us directly": Bella and Nick)
const curCohort = () => S.data && (S.data.cohorts || []).find(x => x.key === S.cohort);
const msgCount = s => { const c = curCohort(); return c ? c.msgs.filter(m => m.sid === s.sid).length : 0; };
// The little note icon by a student (opens the conversation, showing just them) and the phone card line.
const NOTE_ICON = '<svg viewBox="0 0 24 24"><path d="M16 9.6c3.3 0 6 2.2 6 5 0 1.3-.6 2.5-1.6 3.4l.9 2.8-3.1-1.4c-.7.2-1.4.3-2.2.3-3.3 0-6-2.2-6-5s2.7-5.1 6-5.1z" fill="currentColor" stroke="none"/><path d="M10 3.4c4.4 0 8 2.9 8 6.5s-3.6 6.5-8 6.5c-1 0-2-.1-2.9-.4L3 17.8l1.3-3.6C2.9 13 2 11.5 2 9.9c0-3.6 3.6-6.5 8-6.5z" fill="#fff"/><circle cx="6.6" cy="9.9" r="1.1" fill="currentColor" stroke="none"/><circle cx="10" cy="9.9" r="1.1" fill="currentColor" stroke="none"/><circle cx="13.4" cy="9.9" r="1.1" fill="currentColor" stroke="none"/></svg>';
function noteBtn(s) { if (!s.sid) return ''; const n = msgCount(s);
  return `<button class="note-btn ${n ? 'has' : ''}" data-act="pop" data-k="chat" data-sid="${esc(s.sid)}" title="Messages about ${esc(s.name)}" aria-label="Messages about ${esc(s.name)}">${NOTE_ICON}${n ? `<span>${n}</span>` : ''}</button>`; }
function msgLine(s) { if (!s.sid) return ''; const n = msgCount(s);
  return `<button class="note-line" data-act="pop" data-k="chat" data-sid="${esc(s.sid)}">${NOTE_ICON}${n ? n + ' message' + (n === 1 ? '' : 's') : 'Message about ' + esc(s.name.split(',')[1] ? s.name.split(',')[1].trim().split(' ')[0] : s.name)}</button>`; }
function chatView(c) {
  const sid = S.pop.sid || '', ch = S.chat || {}, st = sid ? c.students.find(x => x.sid === sid) : null;
  const list = c.msgs.filter(m => !sid || m.sid === sid), admin = !!(S.data && S.data.admin);
  const mine = m => admin ? m.from === 'elevate' : m.from === 'partner';
  const when = t => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const opts = c.students.filter(x => x.status === 'Active' && x.sid);
  const tag = ch.tag != null ? ch.tag : sid;
  const msg = m => `<li class="msg ${m.from === 'elevate' ? 'them-elevate' : 'them-partner'} ${mine(m) ? 'mine' : ''}">
      <div class="msg-top"><b>${m.from === 'elevate' ? 'Elevate EMS' + (m.byName ? ' · ' + esc(m.byName) : '') : esc(m.byName || 'You')}</b><span>${esc(when(m.at))}${m.editedAt ? ' · edited' : ''}</span></div>
      ${m.student && !sid ? `<span class="msg-tag">${esc(m.student)}</span>` : ''}
      ${ch.edit === m.id ? `<textarea id="chat-edit" class="report-in" rows="3">${esc(m.text)}</textarea><div class="msg-acts"><button class="link" data-act="chatEditCancel">Cancel</button><button class="btn small primary" data-act="chatEditSave" data-id="${esc(m.id)}" ${ch.busy ? 'disabled' : ''}>Save</button></div>`
        : `<p>${esc(m.text)}</p>${mine(m) ? `<div class="msg-acts"><button class="link" data-act="chatEdit" data-id="${esc(m.id)}">Edit</button><button class="link danger" data-act="chatDelete" data-id="${esc(m.id)}">Delete</button></div>` : ''}`}
    </li>`;
  return `<div class="overlay" data-act="popClose"><div class="pop chat-pop" role="dialog" aria-label="Messages" data-stop>
    <div class="pop-head"><div><h2>${st ? esc(st.name) : 'Messages'}</h2><p class="muted small">${esc(c.key)} · with Elevate EMS${admin ? ' (you’re posting as Elevate EMS)' : ''}</p></div><button class="x" data-act="popClose" aria-label="Close">×</button></div>
    ${sid ? `<p class="chat-filter">Showing messages about ${esc(st ? st.name : 'this student')} · <button class="link" data-act="chatAll">Show all</button></p>` : ''}
    <ul class="msgs" id="msgs">${list.map(msg).join('') || `<li class="muted msg-empty">${sid ? 'No messages about them yet.' : `No messages yet. Questions or concerns about the course or a student? Write to us here or <a href="mailto:${CONTACT_EMAILS}?subject=${encodeURIComponent('Question about ' + c.key)}">email us directly</a>.`}</li>`}</ul>
    <div class="chat-new">
      <label class="chat-about">About <select id="chat-tag"><option value="">The course itself</option>${opts.map(x => `<option value="${esc(x.sid)}" ${x.sid === tag ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <textarea id="chat-text" class="report-in" rows="3" placeholder="Write a message…">${esc(ch.text || '')}</textarea>
      ${ch.err ? `<p class="err">${esc(ch.err)}</p>` : ''}
      <div class="pop-foot"><button class="btn primary" data-act="chatSend" ${ch.busy ? 'disabled' : ''}>${ch.busy ? 'Sending…' : 'Send'}</button></div>
    </div>
  </div></div>`;
}
async function chatCall(action, params) {
  const c = curCohort(); if (!c) return;
  S.chat.busy = true; S.chat.err = ''; render();
  try { const r = await call(action, { cohort: c.key, ...(S.as ? { as: S.as } : {}), ...params }); if (r.msgs) c.msgs = r.msgs; keep('partner-data', JSON.stringify(S.data)); S.chat.edit = null; return true; }
  catch (err) { S.chat.err = err.message; return false; }
  finally { S.chat.busy = false; render(); scrollMsgs(); }
}
const scrollMsgs = () => setTimeout(() => { const l = document.getElementById('msgs'); if (l) l.scrollTop = l.scrollHeight; }, 20);
function sideOf(c) {
  const saved = keep('partner-side-' + c.key);
  if (saved === 'course' || saved === 'aw') return saved;
  const st = (c.dates || {}).awStart;
  if (!st) return 'course';
  const d = new Date(st + 'T12:00'); d.setDate(d.getDate() - 30);
  return todayIso() >= d.toISOString().slice(0, 10) ? 'aw' : 'course';
}
function cohortView(c) {
  const active = c.students.filter(s => s.status === 'Active'), out = c.students.filter(s => s.status !== 'Active');
  const q = S.search.trim().toLowerCase(), shown = q ? active.filter(s => s.name.toLowerCase().includes(q)) : active;
  const quiet = active.filter(s => s.activity && s.activity.flag === 'Quiet').length;
  const low = active.filter(s => s.grade && !s.grade.pass).length;
  // Course / Academy Week (Full progress only): starts on Academy Week a month before it; a tap is remembered here.
  const full = active.some(s => lvOf(s) >= 2), aw = full && sideOf(c) === 'aw';
  const flip = full ? `<div class="side-switch" role="group" aria-label="Coursework or Academy Week">${[['course', 'Coursework'], ['aw', 'Academy Week']].map(([k, l]) =>
    `<button class="${sideOf(c) === k ? 'on' : ''}" data-act="side" data-k="${k}" aria-pressed="${sideOf(c) === k}">${l}</button>`).join('')}</div>` : '';
  return `${flip}
    <section class="box">
      <div class="box-head"><h2>Students</h2><span class="muted small">${active.length} student${active.length === 1 ? '' : 's'} enrolled</span></div>
      ${quiet || low ? `<p class="summary">${[low ? `<span class="tag rose">${low} under ${80}%</span>` : '', quiet ? `<span class="tag honey">${quiet} quiet this week</span>` : ''].join(' ')}</p>` : ''}
      ${active.length > 6 ? `<label class="search">${ICON.search}<input id="search" type="search" placeholder="Find a student" value="${esc(S.search)}" autocomplete="off" aria-label="Find a student"></label>` : ''}
      ${shown.length ? (aw ? awTable(shown) : rosterTable(shown)) : ''}
      <div class="cards on-narrow">${shown.map(aw ? awCard : studentCard).join('') || '<p class="empty">Nobody matches.</p>'}</div>
      ${shown.some(s => s.grade && !s.grade.final) ? '<p class="footnote on-narrow">* Coursework so far. The final exam isn’t in yet.</p>' : ''}
      ${out.length ? `<div class="out-fold"><button class="out-head" data-act="outFold" aria-expanded="${!!S.outOpen}"><span><span class="caret">${S.outOpen ? '▾' : '▸'}</span> Dropped &amp; withdrawn</span><span class="muted">${out.length}</span></button>
        ${S.outOpen ? `<ul class="out">${out.map(s => `<li><span>${esc(s.name)}</span><span class="tag">Dropped/Withdrawn</span></li>`).join('')}</ul>` : ''}</div>` : ''}
    </section>`;
}

// A Full progress card is a short summary (name, grade, Active/Quiet, assignments · contacts · cleared) that opens with a
// tap to everything: the activity numbers, both bars, the four checks. Grade only / Grade + activity cards are short
// already and are always open.
const gradeBox = (g, label = 'Course grade') => g ? `<div class="grade ${g.pass ? '' : 'low'}"><b>${pct(g.value)}${g.final ? '' : '*'}</b><span>${label}</span></div>`
  : '<div class="grade none"><b>–</b><span>No grade yet</span></div>';
const bar = (n, of) => `<span class="bar"><span style="width:${Math.min(100, of ? n / of * 100 : 0)}%"></span></span>`;
function studentCard(s) {
  const g = s.grade, a = s.activity, p = s.progress, id = S.cohort + '|' + s.name, listOpen = !!S.open[id], open = !p || !!S.card[id];
  const grade = gradeBox(g);
  const flag = a && a.flag ? `<span class="tag ${a.flag === 'Active' ? 'sage' : 'honey'}" title="${a.flag === 'Active' ? 'Signed in to the Student Hub in the last 7 days' : 'No Student Hub sign-in in the last 7 days'}">${a.flag}</span>` : '';
  const yes = '<span class="yes">✓</span>', no = '<span class="no">–</span>';
  if (p && !open) {
    const done = p.assignments.filter(x => x.done).length, total = p.assignments.length;
    const cleared = [p.clinical, /card/i.test(p.cpr || ''), p.background, p.attestation].filter(Boolean).length;
    return `<article class="stu tap-card" data-act="card" data-id="${esc(id)}" role="button" aria-expanded="false">
      <div class="stu-head"><h3>${esc(s.name)}</h3>${grade}</div>
      ${a ? `<div class="act">${flag}<span>Last sign-in <b>${esc(when(a.last))}</b></span></div>` : ''}
      <div class="sum"><span>Paperwork <b>${p.paperwork.length ? p.paperwork.filter(x => x.done).length + '/' + p.paperwork.length : '–'}</b></span><span>Assignments <b>${done}/${total}</b></span><span>Contacts <b>${p.contacts}/${p.contactsGoal}</b></span><span><b>${cleared} of 4</b> cleared</span><span class="caret">▸</span></div>${msgLine(s)}
    </article>`;
  }
  const act = a ? `<div class="act">${flag}
      <span>Last sign-in <b>${esc(when(a.last))}</b></span>
      <span><b>${a.week}</b> this week</span>
      <span><b>${esc(mins(a.totalMin))}</b> total${a.avgMin != null ? ` · avg ${esc(mins(a.avgMin))}` : ''}</span></div>` : '';
  let prog = '';
  if (p) {
    const done = p.assignments.filter(x => x.done).length, total = p.assignments.length;
    const line = (label, val) => `<li><span>${label}</span><b>${val}</b></li>`;
    const paper = p.paperwork.filter(x => x.done).length, pOpen = !!S.open[id + '|paper'];
    prog = `<ul class="prog">
        <li class="tap" data-act="assign" data-id="${esc(id + '|paper')}" role="button" aria-expanded="${pOpen}"><span>First class paperwork <span class="caret">${pOpen ? '▾' : '▸'}</span></span><b>${!p.paperwork.length ? no : (paper === p.paperwork.length ? yes + ' ' : '') + `<span class="frac">${paper} / ${p.paperwork.length}</span>`}</b></li>
        ${pOpen ? `<li class="assign-list"><ul>${p.paperwork.map(x => `<li>${x.done ? yes : no} ${esc(x.label)}</li>`).join('')}</ul></li>` : ''}
        <li class="tap" data-act="assign" data-id="${esc(id)}" role="button" aria-expanded="${listOpen}"><span>Assignments <span class="caret">${listOpen ? '▾' : '▸'}</span></span><b>${bar(done, total)}<span class="frac">${done} / ${total}</span></b></li>
        ${listOpen ? `<li class="assign-list"><ul>${p.assignments.map(x => `<li>${x.done ? yes : no} ${esc(x.label)}</li>`).join('')}</ul></li>` : ''}
        <li><span>Patient contacts</span><b>${bar(p.contacts, p.contactsGoal)}<span class="frac">${p.contacts} / ${p.contactsGoal}</span></b></li>
        ${line('Clinical clearance', p.clinical ? yes + ' Eligible' : no)}
        ${line('CPR card', p.cpr ? (/card/i.test(p.cpr) ? yes + ' ' : '') + esc(p.cpr) : no)}
        ${line('Background check', p.background ? yes + ' Scheduled' : no)}
        ${line('Academy Week attestation', p.attestation ? yes + ' Done' : no)}
      </ul>`;
  }
  const head = `<div class="stu-head"><h3>${esc(s.name)}</h3>${grade}</div>`;
  return `<article class="stu ${p ? 'is-open' : ''}">${p ? `<div class="tap-card" data-act="card" data-id="${esc(id)}" role="button" aria-expanded="true">${head}<span class="caret close-caret">▾</span></div>` : head}${act}${prog}${msgLine(s)}</article>`;
}

// Computers (900px and wider): one row per student, like the Admin app's Roster. Columns follow the highest level shared
// in this cohort (a student shared at less has those cells blank). Grade right after the name; Last Active last, set apart.
// The name opens their Student Hub activity; "n / 10" under Assignments opens which ones are done. Phones: the cards.
const lvOf = s => ['Grade only', 'Grade + activity', 'Full progress'].indexOf(s.level);
const dayWhen = iso => { if (!iso) return 'Never'; const w = when(iso); return /^(Today|Yesterday)/.test(w) ? w.split(' ')[0] : new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
const COL_TIPS = {
  name: 'Click a name to see their Student Hub activity.',
  lastin: 'Their last Student Hub sign-in. Green = within the last 7 days, yellow = not.',
  week: 'How many times they signed in to the Student Hub in the last 7 days.',
  all: 'How many times they’ve signed in to the Student Hub since the course started.',
  total: 'Total time spent in the Student Hub.',
  avg: 'The average length of one Student Hub visit.',
  grade: 'Course grade: coursework 70% + final exam 30%. * means coursework only, before the final exam. Passing is 80%.',
  paper: 'First class signatures / syllabus attestation, orientation roster signed, and the ride along agreement. Click a number to see which are done.',
  fgrade: 'Course grade with the final exam: coursework 70% + final exam 30%. * means the final exam isn’t in yet. Passing is 80%.',
  awpc: 'Patient contacts: 10 are required per VAOEMS requirements. At least 5 must be real patient contacts; the rest can be simulated with staff at Academy Week.',
  skills: '✓ = every Academy Week skill is signed off.',
  psych: 'The psychomotor exam result: Pass or Fail.',
  lastpaper: '✓ = their last class paperwork is signed.',
  dispo: 'Pass once both their VAOEMS and NREMT dispositions say Pass. Fail if either one does.',
  conduct: 'Academy Week conduct, like tardiness or leaving early. Click a number to see the type and date of each.',
  cpr: '✓ Card = their CPR card is uploaded. Otherwise, the date of the CPR class they signed up for (if applicable).',
  bg: '✓ = FieldPrint fingerprinting is scheduled. Due one month before Academy Week.',
  clin: 'Eligible = they’ve completed all the assignments and coursework required to begin patient contacts.',
  pc: 'Patient contacts from ride-alongs. 10 are required per VAOEMS requirements, and at least 5 must be real patient contacts to attend Academy Week. The rest can be simulated with staff at Academy Week.',
  assign: 'Student Hub assignments done, out of 10. Click a number to see which ones.',
  aw: 'Confirms they’ve finished everything needed to attend Academy Week. Due the day before it starts.',
  last: 'Their last Student Hub sign-in. Green = within the last 7 days, yellow = not. Click to see their activity.',
};
const gradeCell = g => g ? `<b class="${g.pass ? '' : 'low'}">${esc(String(Math.round(g.value * 10) / 10))}${g.final ? '' : '*'}</b>` : '<span class="no">–</span>';
// Column widths (of the Students box): # 3% and Student 17% on every table, so the name column stays put when you flip
// between Course and Academy Week; the other n columns split the rest evenly (Full progress: the table fills the width).
// Fewer columns (Grade only, Grade + activity): 10% each, and the table is just that wide.
function colWidths(n, fill) {
  const W = fill ? 100 : Math.min(100, 20 + 10 * n), each = fill ? 80 / n : (W - 20) / n, pc = x => (x / W * 100).toFixed(3) + '%';
  return { width: W + '%', cols: `<colgroup><col style="width:${pc(3)}"><col style="width:${pc(17)}">${('<col style="width:' + pc(each) + '">').repeat(n)}</colgroup>` };
}
function rosterTable(list) {
  const top = Math.max(...list.map(lvOf)), yes = '<span class="yes">✓</span>', no = '<span class="no">–</span>';
  const full = [['cpr', 'CPR<br>Card'], ['bg', 'Background<br>Check'], ['clin', 'Clinical<br>Clearance'], ['pc', 'Patient<br>Contacts'], ['assign', 'Assignments'], ['aw', '<span class="aw-h">Academy Week</span><br>Attestation']];
  // A heading's description: shows when you point at it, or click / tap it (S.tip; a click anywhere else closes it).
  const th = (k, label, cls = '') => COL_TIPS[k] ? `<th class="has-tip ${cls} ${S.tip === k ? 'open' : ''}" data-act="tip" data-k="${k}">${label}<span class="tip" role="tooltip">${COL_TIPS[k]}</span></th>` : `<th class="${cls}">${label}</th>`;
  // Grade + activity (nobody at Full progress): the activity details get their own columns instead of Last Active + pop-up.
  const actCols = top === 1 ? [['lastin', 'Last<br>Sign-in'], ['week', 'Sign-ins<br>This Week'], ['all', 'Sign-ins<br>in All'], ['total', 'Total<br>Time'], ['avg', 'Average<br>Visit']] : [];
  const head = `<tr><th class="n">#</th>${top >= 2 ? th('name', 'Student', 'name') : '<th class="name">Student</th>'}${th('grade', 'Course<br>Grade', 'grade-col')}${top >= 2 ? th('paper', 'First Class<br>Paperwork') : ''}${top >= 2 ? full.map(([k, h]) => th(k, h)).join('') : ''}${actCols.map(([k, h]) => th(k, h)).join('')}${top >= 2 ? th('last', 'Last<br>Active', 'last') : ''}</tr>`;
  const row = (s, i) => {
    const g = s.grade, a = s.activity, p = s.progress, id = S.cohort + '|' + s.name;
    const name = (a && top >= 2 ? `<button class="name-btn" data-act="pop" data-k="who" data-id="${esc(id)}" title="Student Hub activity">${esc(s.name)}</button>` : esc(s.name)) + noteBtn(s);
    const grade = gradeCell(g);
    let cells = '';
    if (top >= 2) {
      if (!p) cells = '<td></td>' + full.map(() => '<td></td>').join('');
      else {
        const done = p.assignments.filter(x => x.done).length, paper = p.paperwork.filter(x => x.done).length;
        cells = `<td>${!p.paperwork.length ? no : `<button class="chip ${paper === p.paperwork.length ? 'done' : ''}" data-act="pop" data-k="paper" data-id="${esc(id)}" title="Which ones are done">${paper} / ${p.paperwork.length}</button>`}</td><td>${/card/i.test(p.cpr || '') ? yes + ' Card' : p.cpr ? esc(p.cpr.replace(/^CPR c/, 'C').replace(/\/(20)?\d\d$/, '')) : no}</td>
          <td>${p.background ? yes : no}</td><td>${p.clinical ? yes + ' Eligible' : no}</td>
          <td><span class="chip ${p.contacts >= p.contactsGoal ? 'done' : ''}">${p.contacts} / ${p.contactsGoal}</span></td>
          <td><button class="chip ${done === p.assignments.length ? 'done' : ''}" data-act="pop" data-k="assign" data-id="${esc(id)}" title="Which ones are done">${done} / ${p.assignments.length}</button></td>
          <td>${p.attestation ? yes : no}</td>`;
      }
    }
    if (top === 1) cells = !a ? actCols.map(() => '<td></td>').join('')
      : `<td class="lastin"><span class="dot ${a.flag === 'Active' ? 'on' : a.flag === 'Quiet' ? 'quiet' : ''}"></span>${esc(dayWhen(a.last))}${a.last ? `<span class="lastin-t">${esc(new Date(a.last).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }))}</span>` : ''}</td><td>${a.week}</td><td>${a.signIns}</td><td>${esc(mins(a.totalMin))}</td><td>${esc(mins(a.avgMin))}</td>`;
    const last = top >= 2 ? `<td class="last ${a ? 'tap' : ''}" ${a ? `data-act="pop" data-k="who" data-id="${esc(id)}" title="Student Hub activity"` : ''}>${a ? `<span class="dot ${a.flag === 'Active' ? 'on' : a.flag === 'Quiet' ? 'quiet' : ''}"></span>${esc(dayWhen(a.last))}` : ''}</td>` : '';
    return `<tr><td class="n">${i + 1}</td><td class="name">${name}</td><td class="grade-c">${grade}</td>${cells}${last}</tr>`;
  };
  // Even columns (like the Admin Roster): # 3, Student 17, every other column 10 (of the full table). Fewer columns: the
  // table is just as much narrower, so each column keeps the same width.
  // Grade only: a small table in the middle of the box (# 34px, Student 340px, Course Grade 120px).
  const cw = top >= 1 ? colWidths(1 + (top >= 2 ? full.length + 2 : actCols.length), true)
    : { width: '494px', cols: '<colgroup><col style="width:34px"><col style="width:340px"><col style="width:120px"></colgroup>' };
  return `<div class="table-wrap on-wide"><table class="roster ${top >= 1 ? '' : 'grade-only'}" style="width:${cw.width}">${cw.cols}<thead>${head}</thead><tbody>${list.map(row).join('')}</tbody></table></div>`;
}
// The Academy Week side (Full progress): final course grade, patient contacts, skills, psychomotor exam, last class
// paperwork, final disposition and Academy Week conduct (no Last Active here; the name still opens their activity). Same even columns and lines as the Course side.
function awTable(list) {
  const top = Math.max(...list.map(lvOf)), yes = '<span class="yes">✓</span>', no = '<span class="no">–</span>';
  const th = (k, label, cls = '') => `<th class="has-tip ${cls} ${S.tip === k ? 'open' : ''}" data-act="tip" data-k="${k}">${label}<span class="tip" role="tooltip">${COL_TIPS[k]}</span></th>`;
  const cols = [['awpc', 'Patient<br>Contacts'], ['skills', 'All<br>Skills'], ['psych', 'Psychomotor<br>Exam'], ['lastpaper', 'Last Class<br>Paperwork'], ['dispo', 'Final<br>Disposition'], ['conduct', 'Conduct']];
  const cw = colWidths(1 + cols.length, true);
  const head = `<tr><th class="n">#</th>${top >= 1 ? th('name', 'Student', 'name') : '<th class="name">Student</th>'}${th('fgrade', 'Final Course<br>Grade', 'grade-col')}${cols.map(([k, h]) => th(k, h)).join('')}</tr>`;
  const mark = v => v === 'Pass' ? '<span class="pf pass">Pass</span>' : v === 'Fail' ? '<span class="pf fail">Fail</span>' : no;
  const row = (s, i) => {
    const a = s.activity, p = s.progress, w = s.aw, id = S.cohort + '|' + s.name;
    const name = (a ? `<button class="name-btn" data-act="pop" data-k="who" data-id="${esc(id)}" title="Student Hub activity">${esc(s.name)}</button>` : esc(s.name)) + noteBtn(s);
    const cells = !w ? cols.map(() => '<td></td>').join('') : `<td><span class="chip ${p.contacts >= p.contactsGoal ? 'done' : ''}">${p.contacts} / ${p.contactsGoal}</span></td>
      <td>${w.skills ? yes : no}</td><td>${mark(w.psych)}</td><td>${w.lastPaper ? yes : no}</td><td>${mark(w.dispo)}</td>
      <td>${w.conduct.length ? `<button class="chip warn" data-act="pop" data-k="conduct" data-id="${esc(id)}" title="Type and date of each">${w.conduct.length}</button>` : no}</td>`;
    return `<tr><td class="n">${i + 1}</td><td class="name">${name}</td><td class="grade-c">${gradeCell(s.grade)}</td>${cells}</tr>`;
  };
  return `<div class="table-wrap on-wide"><table class="roster" style="width:${cw.width}">${cw.cols}<thead>${head}</thead><tbody>${list.map(row).join('')}</tbody></table></div>`;
}
// Phones, Academy Week side: one short card each (always open).
function awCard(s) {
  const a = s.activity, p = s.progress, w = s.aw, id = S.cohort + '|' + s.name, yes = '<span class="yes">✓</span>', no = '<span class="no">–</span>';
  const mark = v => v ? `<span class="pf ${v === 'Pass' ? 'pass' : 'fail'}">${v}</span>` : no;
  const line = (label, val) => `<li><span>${label}</span><b>${val}</b></li>`;
  const flag = a && a.flag ? `<span class="tag ${a.flag === 'Active' ? 'sage' : 'honey'}">${a.flag}</span>` : '';
  return `<article class="stu"><div class="stu-head"><h3>${esc(s.name)}</h3>${gradeBox(s.grade, 'Final course grade')}</div>
    ${a ? `<div class="act">${flag}<span>Last sign-in <b>${esc(when(a.last))}</b></span></div>` : ''}
    ${w ? `<ul class="prog">
      <li><span>Patient contacts</span><b>${bar(p.contacts, p.contactsGoal)}<span class="frac">${p.contacts} / ${p.contactsGoal}</span></b></li>
      ${line('All skills', w.skills ? yes + ' Signed off' : no)}${line('Psychomotor exam', mark(w.psych))}${line('Last class paperwork', w.lastPaper ? yes + ' Signed' : no)}
      ${line('Final disposition', mark(w.dispo))}
      <li ${w.conduct.length ? `class="tap" data-act="pop" data-k="conduct" data-id="${esc(id)}" role="button"` : ''}><span>Conduct${w.conduct.length ? ' <span class="caret">▸</span>' : ''}</span><b>${w.conduct.length ? `<span class="chip warn">${w.conduct.length}</span>` : no}</b></li>
    </ul>` : ''}${msgLine(s)}</article>`;
}

// The pop-up from the table: their activity (who) or their assignments (assign). S.pop = { k, id }.
function popView(c) {
  const s = c.students.find(x => S.cohort + '|' + x.name === S.pop.id);
  if (!s) return '';
  const yes = '<span class="yes">✓</span>', no = '<span class="no">–</span>', a = s.activity, p = s.progress;
  let body = '';
  if (S.pop.k === 'who' && a) {
    const line = (l, v) => `<li><span>${l}</span><b>${v}</b></li>`;
    body = `${a.flag ? `<p><span class="tag ${a.flag === 'Active' ? 'sage' : 'honey'}">${a.flag}</span> <span class="muted small">${a.flag === 'Active' ? 'Signed in within the last 7 days' : 'No sign-in in the last 7 days'}</span></p>` : ''}
      <ul class="prog">${line('Last sign-in', esc(when(a.last)))}${line('Sign-ins this week', a.week)}${line('Sign-ins in all', a.signIns)}${line('Total time', esc(mins(a.totalMin)))}${line('Average visit', esc(mins(a.avgMin)))}</ul>`;
  } else if (S.pop.k === 'paper' && p) {
    body = `<ul class="pop-list">${p.paperwork.map(x => `<li>${x.done ? yes : no} ${esc(x.label)}</li>`).join('')}</ul>`;
  } else if (S.pop.k === 'conduct' && s.aw) {
    body = `<ul class="pop-list">${s.aw.conduct.map(x => `<li><b>${esc(x.type)}</b> <span class="muted">· ${esc(longDay(x.date))}</span></li>`).join('') || '<li class="muted">Nothing during Academy Week.</li>'}</ul>`;
  } else if (S.pop.k === 'assign' && p) {
    body = `<ul class="pop-list">${p.assignments.map(x => `<li>${x.done ? yes : no} ${esc(x.label)}</li>`).join('')}</ul>`;
  } else return '';
  return `<div class="overlay" data-act="popClose"><div class="pop" role="dialog" aria-label="${esc(s.name)}" data-stop>
    <div class="pop-head"><div><h2>${esc(s.name)}</h2><p class="muted small">${{ who: 'Student Hub activity', assign: 'Assignments', paper: 'First class paperwork', conduct: 'Academy Week conduct' }[S.pop.k]}</p></div><button class="x" data-act="popClose" aria-label="Close">×</button></div>
    ${body}</div></div>`;
}

/* ---------- Events ---------- */
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target.dataset.form; if (S.busy) return;
  S.err = ''; S.note = '';
  if (f === 'email') {
    S.email = document.getElementById('email').value.trim().toLowerCase(); keep('partner-email', S.email);
    S.busy = true; render();
    try { const r = await call('sendCode', { email: S.email }); S.step = 'code'; S.note = r.message || ''; S.sentAt = Date.now(); }
    catch (err) { S.err = err.message; }
    S.busy = false; render();
    const c = document.getElementById('code'); if (c) c.focus();
  }
  if (f === 'code') {
    S.codeVal = document.getElementById('code').value; // (stays in the box while it checks, and if it's wrong)
    const code = S.codeVal.replace(/\D/g, '');
    if (code.length !== 6) { S.err = 'The code is 6 digits.'; render(); return; }
    S.busy = true; render();
    try { const r = await call('verify', { email: S.email, code }); S.session = r.session; keep('partner-session', r.session); S.step = 'email'; S.data = null; S.codeVal = ''; }
    catch (err) { S.err = err.message; }
    S.busy = false; render();
    if (S.session) load();
  }
});
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (S.menu && !(el && el.dataset.act === 'menu') && !e.target.closest('.menu-pop')) { S.menu = false; render(); }
  if (S.tip && !(el && el.dataset.act === 'tip')) { S.tip = null; render(); }
  if (S.ctMenu && !(el && ['ctMenu', 'cohort'].includes(el.dataset.act))) { S.ctMenu = false; render(); }
  if (!el) return;
  const a = el.dataset.act;
  if (a === 'resend') {
    S.err = ''; S.note = ''; S.busy = true; render();
    try { const r = await call('sendCode', { email: S.email }); S.note = r.message || 'A new code is on its way.'; S.sentAt = Date.now(); } catch (err) { S.err = err.message; }
    S.busy = false; render();
  }
  if (a === 'other') { S.step = 'email'; S.err = ''; S.note = ''; render(); }
  if (a === 'refresh') { S.menu = false; toast('Refreshing…'); load(); }
  if (a === 'menu') { S.menu = !S.menu; render(); }
  if (a === 'signout') { signOut(); render(); }
  if (a === 'cohort') { S.ctMenu = false; S.pop = null; S.cohort = el.dataset.k; keep('partner-cohort', S.cohort); S.search = ''; render(); scrollTo(0, 0); }
  if (a === 'assign') { S.open[el.dataset.id] = !S.open[el.dataset.id]; render(); }
  if (a === 'side') { keep('partner-side-' + S.cohort, el.dataset.k); S.pop = null; S.tip = null; render(); }
  if (a === 'outFold') { S.outOpen = !S.outOpen; render(); }
  if (a === 'card') { S.card[el.dataset.id] = !S.card[el.dataset.id]; render(); }
  if (a === 'tip') { S.tip = S.tip === el.dataset.k ? null : el.dataset.k; render(); return; }
  if (a === 'reportSend') {
    const r = S.report = S.report || {}, box = document.getElementById('report-text');
    r.text = box ? box.value : r.text;
    if (!String(r.text || '').trim()) { r.err = 'Type what’s going on first.'; render(); return; }
    r.busy = true; r.err = ''; render();
    const side = S.data && S.cohort ? (keep('partner-side-' + S.cohort) || 'course') : '';
    try { await call('report', { text: r.text, cohort: S.cohort, page: side === 'aw' ? 'Academy Week' : 'Coursework', device: navigator.userAgent }); r.sent = true; }
    catch (err) { r.err = err.message; }
    r.busy = false; render(); return;
  }
  if (a === 'ctMenu') { S.ctMenu = !S.ctMenu; render(); return; }
  if (a === 'pop' && el.dataset.k === 'chat') {
    S.menu = false; S.chat = {}; S.pop = { k: 'chat', sid: el.dataset.sid || '' }; render(); scrollMsgs();
    const c = curCohort();
    if (c && c.unread && !(S.data && S.data.admin)) { c.unread = 0; call('msgRead', { cohort: c.key }).catch(() => {}); render(); }
    return;
  }
  if (a === 'chatAll') { S.pop.sid = ''; render(); scrollMsgs(); return; }
  if (a === 'chatSend') {
    const t = document.getElementById('chat-text'), tag = document.getElementById('chat-tag');
    S.chat.text = t ? t.value : S.chat.text; S.chat.tag = tag ? tag.value : '';
    if (!String(S.chat.text || '').trim()) { S.chat.err = 'Type a message first.'; render(); return; }
    if (await chatCall('msgSave', { text: S.chat.text, sid: S.chat.tag })) { S.chat.text = ''; render(); scrollMsgs(); }
    return;
  }
  if (a === 'chatEdit') { S.chat.edit = el.dataset.id; render(); return; }
  if (a === 'chatEditCancel') { S.chat.edit = null; render(); return; }
  if (a === 'chatEditSave') { const t = document.getElementById('chat-edit'); await chatCall('msgSave', { id: el.dataset.id, text: t ? t.value : '' }); return; }
  if (a === 'chatDelete') { if (!confirm('Delete this message? Elevate EMS won’t see it anymore either.')) return; await chatCall('msgDelete', { id: el.dataset.id }); return; }
  if (a === 'pop' && el.dataset.k === 'report') { S.menu = false; S.report = {}; S.pop = { k: 'report' }; render(); setTimeout(() => { const t = document.getElementById('report-text'); if (t) t.focus(); }, 30); return; }
  if (a === 'pop') { S.pop = { k: el.dataset.k, id: el.dataset.id }; S.menu = false; render(); }
  if (a === 'popClose' && !(e.target.closest('[data-stop]') && !e.target.closest('.x'))) { S.pop = null; render(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'as-pick') { S.as = e.target.value; keep('partner-as', S.as); S.cohort = ''; S.pop = null; S.ctMenu = false; S.menu = false; load(); }
});
document.addEventListener('input', e => { if (e.target.id === 'search') { S.search = e.target.value; render(); } if (e.target.id === 'report-text') { S.report = S.report || {}; S.report.text = e.target.value; }
  if (e.target.id === 'chat-text' && S.chat) S.chat.text = e.target.value; if (e.target.id === 'chat-tag' && S.chat) S.chat.tag = e.target.value; });
// Live: fresh numbers whenever the page comes back into view (at most once a minute), and every 5 minutes while open.
document.addEventListener('keydown', e => { if (e.key === 'Escape' && (S.pop || S.ctMenu)) { S.pop = null; S.ctMenu = false; render(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - S.at > 60e3) load(); });
setInterval(() => { if (document.visibilityState === 'visible') load(); }, 5 * 60e3);

try { render(); }
catch (e) { // (a saved copy this version can't show: forget it and get a fresh one)
  console.error(e); S.data = null; keep('partner-data', null); render();
}
if (S.session) load();

/* ---------- Sample mode (config.js still says PASTE) ---------- */
function sampleCall(action, p) {
  const wait = v => new Promise(r => setTimeout(() => r({ ok: true, ...v }), 500));
  if (action === 'sendCode') return wait({ message: 'Sample mode: type any 6 digits.' });
  if (action === 'verify') return wait({ session: 'sample', email: p.email });
  if (action === 'report') { console.log('Sample mode: report', p); return wait({ sent: true }); }
  if (action === 'msgRead') return wait({});
  if (action === 'msgSave' || action === 'msgDelete') {
    const c = curCohort(), admin = !!(S.data && S.data.admin);
    if (action === 'msgDelete') c.msgs = c.msgs.filter(m => m.id !== p.id);
    else if (p.id) { const m = c.msgs.find(x => x.id === p.id); m.text = p.text; m.editedAt = Date.now(); }
    else { const st = c.students.find(x => x.sid === p.sid); c.msgs.push({ id: 'm' + Date.now(), from: admin ? 'elevate' : 'partner', byName: admin ? 'Bella' : (S.email || 'you'), sid: p.sid || '', student: st ? st.name : '', text: p.text, at: Date.now(), editedAt: null }); }
    return wait({ msgs: c.msgs.slice() });
  }
  if (action === 'data') {
    const now = Date.now(), ago = h => new Date(now - h * 36e5).toISOString(), add = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
    const A = ['First Class Paperwork', 'Orientation Roster', 'CPR Card', 'Fingerprinting', 'Ride Along Agreement', 'Vital Signs Practice', 'Ride Along Readiness', 'Ride Along Paperwork & Patient Contacts', 'Academy Week Attestation', 'Test Prep Practice Quiz'];
    const stu = (name, grade, last, week, total, n, extra = {}) => ({ name, status: 'Active', level: 'Full progress',
      grade: grade == null ? null : { value: grade, final: n > 8, pass: grade >= 80 },
      activity: { last: last == null ? '' : ago(last), week, signIns: week + 9, totalMin: total, avgMin: Math.round(total / (week + 9)), flag: last != null && last < 168 ? 'Active' : 'Quiet' },
      aw: { skills: n > 7, psych: n > 8 ? 'Pass' : n === 7 ? 'Fail' : '', lastPaper: n > 8, dispo: n > 9 ? 'Pass' : '', conduct: n === 5 ? [{ type: 'Tardy', date: add(1) }, { type: 'Left early', date: add(2) }] : n === 8 ? [{ type: 'Tardy', date: add(0) }] : [] },
      progress: { paperwork: ['First class signatures / syllabus attestation', 'Orientation roster signed', 'Ride along agreement'].map((label, i) => ({ label, done: n > i * 2 })),
        assignments: A.map((label, i) => ({ label, done: i < n })), contacts: Math.min(12, n + 2), contactsGoal: 10, clinical: n > 6, cpr: n > 2 ? 'Card uploaded' : 'CPR class 1/9/2027', background: n > 3, attestation: n > 8 }, ...extra });
    const admin = /^(gbrown|nbrown)@elevateemsacademy\.com$/i.test(S.email || '') ? { as: p.as || 'p-1', partners: [{ id: 'p-1', org: 'Henrico Hatzalah', active: true }, { id: 'p-2', org: 'Orange County Fire & EMS', active: true }, { id: 'p-3', org: 'Surry County', active: false }] } : null;
    if (admin && admin.as !== 'p-1') return wait({ partners: [admin.partners.find(x => x.id === admin.as).org], email: S.email, at: new Date().toISOString(), cohorts: [], admin });
    return wait({ admin, partners: ['Henrico Hatzalah'], email: p.email || S.email || 'avi@example.org', at: new Date().toISOString(), cohorts: [
      { key: 'Fall 2026', whole: true, unread: 1, msgs: [
        { id: 'm1', from: 'partner', byName: 'avi@example.org', sid: 'bennett-kayla', student: 'Bennett, Kayla', text: 'Kayla mentioned she might miss the Saturday review session. Is there a recording?', at: now - 2 * 864e5, editedAt: null },
        { id: 'm2', from: 'elevate', byName: 'Bella', sid: 'bennett-kayla', student: 'Bennett, Kayla', text: 'No recording, but she can join the next one on Dec 12. I’ll let her know.', at: now - 864e5, editedAt: null },
        { id: 'm3', from: 'elevate', byName: 'Nick', sid: '', student: '', text: 'Academy Week starts tomorrow. Parking is in the back lot.', at: now - 36e5, editedAt: null }], dates: { firstDay: add(-110), cpr: add(-70), backgroundDue: add(-30), attestDue: add(-1), awStart: add(0), awEnd: add(4), courseNo: '26-112-EMT', reviews: [add(-60), add(-46), add(-32), add(-18), add(-4), add(3)] }, students: [
        stu('Alvarez, Marco', 91.5, 3, 5, 1240, 10), stu('Bennett, Kayla', 86, 30, 3, 860, 8), stu('Chen, Olivia', 76, 220, 0, 410, 5),
        stu('Dawson, Tyler (TJ)', null, null, 0, 0, 2),
        ...['Foster, Amara', 'Grant, Elijah', 'Hughes, Sophie', 'Iverson, Caleb', 'Jackson, Nia', 'Keller, Ryan', 'Lopez, Isabella', 'Morgan, Avery', 'Nguyen, Daniel', 'Owens, Harper', 'Patel, Riya', 'Quinn, Lucas', 'Reyes, Mia', 'Singh, Arjun', 'Turner, Grace', 'Underwood, Eli']
          .map((n, i) => stu(n, [88, 79, 93, 84, 71, 90, 86, 82][i % 8], [5, 40, 200, 12, 90, 3, 400, 26][i % 8], i % 4, 300 + i * 55, (i * 3) % 11)),
        { name: 'Ellis, Jordan', status: 'Dropped/Withdrawn', level: 'Full progress' }] },
      { key: 'Spring 2027', whole: false, dates: { firstDay: add(40), cpr: add(80), backgroundDue: add(120), attestDue: add(149), awStart: add(150), awEnd: add(154) }, students: [
        { name: 'Foster, Amara', status: 'Active', level: 'Grade only', grade: null }] },
    ] });
  }
  return Promise.reject(new Error('Unknown request: ' + action));
}
