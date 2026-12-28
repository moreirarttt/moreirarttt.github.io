window.checkVersion?.('1');

/* Must run before the client is created: it reads and clears the address. */
const linkParams = new URLSearchParams(location.hash.slice(1));
const linkError = linkParams.get('error_code');
if (linkParams.get('type') === 'recovery' && linkParams.get('access_token')) sessionStorage.setItem('recovery', '1');
if (linkError) history.replaceState(null, '', location.pathname);

/* GitHub Pages cannot send frame-ancestors, so refuse to run inside a frame. */
if (window.top !== window.self) { document.body.replaceChildren(); throw new Error('Framing is not allowed'); }

const CLOUDINARY_NAME = 'dvimfzimi';
const CLOUDINARY_PRESET = 'moreirart';
const MAX_FILE = 10 * 1024 * 1024;
const FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MIN_PASSWORD = 10;

const $ = id => document.getElementById(id);
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

/* ── SCREENS ─────────────────────────────── */
function showAuth(formId) {
  $('app').hidden = true;
  $('auth').hidden = false;
  ['login-form', 'forgot-form', 'reset-form'].forEach(id => { $(id).hidden = id !== formId; });
  $(formId).querySelector('input:not([hidden])').focus();
}
function say(id, text) { $(id).textContent = text; $(id).hidden = !text; }

let started = false;
function showApp(user) {
  $('auth').hidden = true;
  $('app').hidden = false;
  $('user-email').textContent = user.email;
  if (!started) { started = true; init(); }
}

document.querySelectorAll('[data-show]').forEach(b => b.addEventListener('click', () => {
  const input = b.previousElementSibling, show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  b.textContent = show ? 'Hide' : 'Show';
  b.setAttribute('aria-label', `${b.textContent} password`);
}));

/* ── SIGN IN ─────────────────────────────── */
$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('login-btn');
  btn.disabled = true; btn.textContent = 'Signing in…';
  say('login-error', ''); say('login-notice', '');
  const { data, error } = await sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('pwd').value });
  btn.disabled = false; btn.textContent = 'Sign in';
  $('pwd').value = '';
  if (error) {
    say('login-error',
      error.status === 429 ? 'Too many attempts. Wait a few minutes and try again.'
      : error.status >= 400 && error.status < 500 ? 'Incorrect email or password.'
      : 'Could not reach the server. Check your connection and try again.');
    return;
  }
  showApp(data.user);
});

$('change-pwd').addEventListener('click', () => run($('change-pwd'), async () => {
  const { error } = await sb.auth.resetPasswordForEmail($('user-email').textContent, { redirectTo: location.origin + location.pathname });
  if (error) throw new Error(error.status === 429 ? 'Too many requests. Wait a while and try again.' : 'The link could not be sent. Try again.');
  toast('We emailed you a link to change it');
}));

$('logout').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });

/* ── PASSWORD RESET ──────────────────────── */
$('to-forgot').addEventListener('click', () => { $('forgot-email').value = $('email').value; showAuth('forgot-form'); });
$('to-login').addEventListener('click', () => showAuth('login-form'));

$('forgot-form').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('forgot-email').value.trim();
  say('forgot-error', ''); say('forgot-notice', '');
  if (!email || !$('forgot-email').checkValidity()) { say('forgot-error', 'Enter a valid email.'); return; }
  const btn = $('forgot-btn');
  btn.disabled = true; btn.textContent = 'Sending…';
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error && !(error.status >= 400 && error.status < 500 && error.status !== 429)) {
    say('forgot-error', error.status === 429
      ? 'Too many requests. Wait a while before asking for another link.'
      : 'The link could not be sent. Try again in a moment.');
    btn.disabled = false; btn.textContent = 'Send link';
    return;
  }
  /* Same answer whether the account exists or not. */
  say('forgot-notice', 'If that email belongs to an admin, a link is on its way. Check spam too.');
  let left = 60;
  const timer = setInterval(() => {
    left--;
    btn.textContent = left > 0 ? `Send again in ${left}s` : 'Send link';
    if (left <= 0) { clearInterval(timer); btn.disabled = false; }
  }, 1000);
  btn.textContent = `Send again in ${left}s`;
});

$('reset-form').addEventListener('submit', async e => {
  e.preventDefault();
  const pwd = $('new-pwd').value;
  say('reset-error', '');
  if (pwd.length < MIN_PASSWORD) { say('reset-error', `Use at least ${MIN_PASSWORD} characters.`); return; }
  if (pwd !== $('new-pwd2').value) { say('reset-error', 'The two passwords do not match.'); return; }
  const btn = $('reset-btn');
  btn.disabled = true; btn.textContent = 'Saving…';
  const { error } = await sb.auth.updateUser({ password: pwd });
  btn.disabled = false; btn.textContent = 'Save new password';
  if (error) {
    const expired = error.name === 'AuthSessionMissingError' || error.status === 401 || error.status === 403;
    say('reset-error',
      error.code === 'same_password' ? 'Choose a password different from the current one.'
      : error.code === 'weak_password' ? 'That password is too weak. Make it longer or less common.'
      : expired ? 'This link has expired. Cancel and ask for a new one.'
      : 'The password could not be saved. Try again.');
    return;
  }
  $('new-pwd').value = $('new-pwd2').value = '';
  await sb.auth.signOut({ scope: 'global' });
  sessionStorage.removeItem('recovery');
  showAuth('login-form');
  say('login-notice', 'Password changed. Sign in with the new one.');
});

$('reset-cancel').addEventListener('click', async () => {
  await sb.auth.signOut({ scope: 'local' });
  sessionStorage.removeItem('recovery');
  showAuth('login-form');
});

/* A recovery link creates a real session, so it must stop at the new-password form. */
sb.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY') {
    sessionStorage.setItem('recovery', '1');
    $('reset-email').value = session?.user?.email || '';
    showAuth('reset-form');
  }
  if (event === 'SIGNED_OUT' && !$('app').hidden) {
    showAuth('login-form');
    say('login-notice', 'Your session ended. Sign in again.');
    started = false;
  }
});

(async () => {
  const { data: { session } } = await sb.auth.getSession();
  if (linkError) {
    showAuth('forgot-form');
    say('forgot-error', 'That link has expired or was already used. Ask for a new one.');
  } else if (sessionStorage.getItem('recovery')) {
    if (session) { $('reset-email').value = session.user.email; showAuth('reset-form'); }
    else { sessionStorage.removeItem('recovery'); showAuth('forgot-form'); say('forgot-error', 'That link is no longer valid. Ask for a new one.'); }
  } else if (session) showApp(session.user);
  else showAuth('login-form');
})();

/* ── DATA ────────────────────────────────── */
async function sbReq(path, opts = {}) {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) throw new Error('Your session ended. Sign in again.');
  let r;
  try { r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...opts,
    headers: {
      apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json', Prefer: 'return=representation', ...opts.headers
    }
  }); } catch { throw new Error('No connection. Check your internet and try again.'); }
  if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'This account is not allowed to do that.' : 'The change was not saved. Try again.');
  const rows = r.status === 204 ? [] : await r.json();
  /* A write blocked by the database answers 200 with no rows. */
  if (opts.method && opts.method !== 'GET' && !rows.length) throw new Error('Nothing was changed. Check that this account is an admin.');
  return rows;
}

/* Runs an action with its button locked and shows any error. */
async function run(btn, action) {
  if (btn) btn.disabled = true;
  try { await action(); } catch (err) { toast(err.message, true); }
  if (btn) btn.disabled = false;
}

async function init() {
  renderMonth();
  showTab();
  loadRequests();
  await run(null, loadAllDates);
  renderMonth();
  if (!datesReady) $('open-title').textContent = 'The dates did not load. Refresh the page.';
  await run(null, loadMessage);
}

/* ── MENU ────────────────────────────────── */
/* The address keeps the section, so refresh and the phone's back button work. */
const TABS = ['requests', 'dates', 'gallery', 'message', 'account'];
function showTab() {
  const name = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'requests';
  TABS.forEach(t => {
    $(`tab-${t}`).hidden = t !== name;
    if (t === name) $(`nav-${t}`).setAttribute('aria-current', 'page'); else $(`nav-${t}`).removeAttribute('aria-current');
  });
  scrollTo(0, 0);
  if (name === 'requests' && requests) loadRequests();
  if (name === 'gallery' && !orderChanged) run(null, loadGallery);
}
addEventListener('hashchange', () => { if (!$('app').hidden) showTab(); });

/* ── REQUESTS ────────────────────────────── */
const STATUSES = { new: 'New', replied: 'Replied', booked: 'Booked', archived: 'Archived' };
const EMPTY = { new: 'Nothing new. Requests sent from your site show up here.', replied: 'No one waiting on a reply from you.', booked: 'No bookings marked yet.', archived: 'Nothing archived.' };
const STUDIO_TIME = { timeZone: 'Europe/Dublin' };
let requests = null, reqFilter = 'new', reqOpen = null, reqProblem = false;

async function loadRequests() {
  try {
    requests = await sbReq('booking_requests?select=*&order=created_at.desc&limit=500');
    reqProblem = false;
  } catch { reqProblem = true; }
  renderRequests();
}

const sentAt = r => new Date(r.created_at);
function shortTime(r) {
  const day = d => d.toLocaleDateString('en-IE', STUDIO_TIME);
  return day(sentAt(r)) === day(new Date())
    ? sentAt(r).toLocaleTimeString('en-IE', { ...STUDIO_TIME, hour: '2-digit', minute: '2-digit' })
    : sentAt(r).toLocaleDateString('en-IE', { ...STUDIO_TIME, day: 'numeric', month: 'short' });
}
const requestDay = r => r.day ? `${WEEKDAYS[toDate(r.day).getDay()]}, ${longDate(r.day)}` : 'Flexible';

function filterButtons(box, active, onPick, count) {
  const focused = box.contains(document.activeElement) && document.activeElement.dataset.key;
  box.replaceChildren(...Object.entries(STATUSES).map(([key, label]) => {
    const b = document.createElement('button');
    const n = count ? count(key) : 0;
    b.type = 'button';
    b.dataset.key = key;
    b.textContent = n ? `${label} ${n}` : label;
    b.setAttribute('aria-pressed', key === active);
    b.addEventListener('click', () => onPick(key));
    return b;
  }));
  if (focused) box.querySelector(`[data-key="${focused}"]`).focus();
}

function renderRequests() {
  const list = $('req-list'), all = requests || [];
  const waiting = all.filter(r => r.status === 'new').length;
  $('new-count').textContent = waiting > 99 ? '99+' : waiting;
  $('new-count').hidden = !waiting;
  $('nav-requests').setAttribute('aria-label', waiting ? `Requests, ${waiting} new` : 'Requests');
  document.title = waiting ? `(${waiting}) Moreirart admin` : 'Moreirart admin';
  if (waiting) navigator.setAppBadge?.(waiting).catch(() => {}); else navigator.clearAppBadge?.().catch(() => {});

  filterButtons($('req-filters'), reqFilter, key => { reqFilter = key; renderRequests(); }, key => key === 'new' ? waiting : 0);
  const shown = all.filter(r => r.status === reqFilter);
  if (!shown.length || reqProblem) {
    const p = document.createElement('p');
    p.textContent = reqProblem ? 'The requests did not load. Check your connection and refresh the page.' : EMPTY[reqFilter];
    list.replaceChildren(p);
    if (reqProblem) return;
  }
  if (shown.length) list.replaceChildren(...shown.map(r => {
    const el = document.createElement('button');
    el.className = 'req';
    const make = (tag, cls, text) => { const x = document.createElement(tag); x.className = cls; x.textContent = text; return x; };
    const when = make('time', '', shortTime(r));
    when.dateTime = r.created_at;
    el.append(make('strong', '', r.name), when, make('span', 'req-text', r.idea),
      make('span', 'req-meta', [r.placement, BOOKING_SIZES[r.size], r.cover_up && 'Cover-up', r.day && longDate(r.day)].filter(Boolean).join(' · ')));
    el.addEventListener('click', () => { reqOpen = r.id; renderRequest(); $('req').showModal(); });
    return el;
  }));
}

/* The contact was typed by a stranger: only the expected formats become a link. */
function replyLink(r) {
  const hello = `Hi ${r.name.split(' ')[0]}, it's Thiago from Moreirart. Thanks for your request!`;
  if (r.channel === 'whatsapp' && /^\+[1-9]\d{7,14}$/.test(r.contact)) return `https://wa.me/${r.contact.slice(1)}?text=${encodeURIComponent(hello)}`;
  if (r.channel === 'email' && /^[^\s@?&]+@[^\s@?&]+$/.test(r.contact)) return `mailto:${encodeURIComponent(r.contact)}?subject=${encodeURIComponent('Your tattoo request')}&body=${encodeURIComponent(hello)}`;
  if (r.channel === 'instagram' && /^[\w.]{1,30}$/.test(r.contact)) return `https://www.instagram.com/${r.contact}/`;
  return null;
}

const openRequest = () => requests.find(r => r.id === reqOpen);
function renderRequest() {
  const r = openRequest(), link = replyLink(r);
  $('req-name').textContent = r.name;
  $('req-when').textContent = `Sent ${sentAt(r).toLocaleString('en-IE', { ...STUDIO_TIME, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`;
  $('req-idea').textContent = r.idea;
  const channel = { whatsapp: 'WhatsApp', email: 'Email', instagram: 'Instagram' }[r.channel];
  $('req-facts').replaceChildren(...[
    ['Where', r.placement], ['Size', BOOKING_SIZES[r.size]], ['Cover-up', r.cover_up ? 'Yes, over an old tattoo' : 'No'],
    ['When', requestDay(r)], [channel, (r.channel === 'instagram' ? '@' : '') + r.contact]
  ].map(([label, value]) => {
    const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label; dd.textContent = value;
    row.append(dt, dd);
    return row;
  }));
  $('req-reply').hidden = !link;
  if (link) $('req-reply').href = link;
  $('req-reply').textContent = r.channel === 'instagram' ? 'Open their Instagram' : `Reply ${r.channel === 'email' ? 'by email' : 'on WhatsApp'}`;
  filterButtons($('req-status'), r.status, key => setStatus(r.id, key));
  $('req-day').hidden = !(r.status === 'booked' && r.day && r.day >= todayStr && allDates.has(r.day));
  if (r.day) $('req-day').querySelector('span').textContent = `Close ${longDate(r.day)} on the site`;
}

async function setStatus(id, status, undoing = false) {
  const r = requests.find(x => x.id === id), before = r?.status;
  if (!r || before === status) return;
  try {
    await sbReq(`booking_requests?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    (requests.find(x => x.id === id) || r).status = status;
    toast(`Moved to ${STATUSES[status]}`, false, undoing ? null : () => setStatus(id, before, true));
  } catch (err) { toast(err.message, true); }
  renderRequests();
  if ($('req').open && reqOpen === id) renderRequest();
}

/* Opening the reply already counts as replied. Undo is in the toast. */
$('req-reply').addEventListener('click', () => { const r = openRequest(); if (r.status === 'new') setStatus(r.id, 'replied'); });
$('req-close').addEventListener('click', () => $('req').close());
$('req-day').addEventListener('click', () => run($('req-day'), async () => { await toggleDate(openRequest().day); renderRequest(); }));
$('req-delete').addEventListener('click', () => { $('req').close(); $('req-del').showModal(); });
$('req-del-cancel').addEventListener('click', () => $('req-del').close());
$('req-del-confirm').addEventListener('click', () => run($('req-del-confirm'), async () => {
  await sbReq(`booking_requests?id=eq.${reqOpen}`, { method: 'DELETE' });
  requests = requests.filter(r => r.id !== reqOpen);
  $('req-del').close(); renderRequests(); toast('Request deleted');
}));

/* New requests appear without a refresh; not while one is being read. */
const checkRequests = () => { if (started && !document.hidden && !$('app').hidden && !document.querySelector('dialog[open]')) loadRequests(); };
setInterval(checkRequests, 60000);
document.addEventListener('visibilitychange', checkRequests);

/* ── DATES ───────────────────────────────── */
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const today = new Date(); today.setHours(0, 0, 0, 0);
const todayStr = isoDate(today);
let viewYear = today.getFullYear(), viewMonth = today.getMonth();
let allDates = new Set();
const saving = new Set();
let datesReady = false;

const toDate = ds => new Date(ds + 'T12:00:00');
const longDate = ds => { const d = toDate(ds); return `${MONTHS[d.getMonth()]} ${ordinal(d.getDate())}`; };

async function loadAllDates() {
  allDates = new Set((await sbReq('availability?select=date&order=date.asc')).map(r => r.date));
  datesReady = true;
}

function changeMonth(dir) {
  const d = new Date(viewYear, viewMonth + dir, 1);
  viewYear = d.getFullYear(); viewMonth = d.getMonth();
  renderMonth();
}
$('prev-btn').addEventListener('click', () => changeMonth(-1));
$('next-btn').addEventListener('click', () => changeMonth(1));

function renderMonth() {
  const focused = document.activeElement?.dataset?.date;
  const ahead = (viewYear - today.getFullYear()) * 12 + viewMonth - today.getMonth();
  $('prev-btn').disabled = ahead === 0;
  $('month-label').textContent = `${MONTHS[viewMonth]} ${viewYear}`;

  const cells = Array.from({ length: new Date(viewYear, viewMonth, 1).getDay() }, () => document.createElement('span'));
  const days = new Date(viewYear, viewMonth + 1, 0).getDate();
  const open = [];
  for (let d = 1; d <= days; d++) {
    const ds = isoDate(new Date(viewYear, viewMonth, d));
    const past = ds < todayStr, on = allDates.has(ds) && !past;
    if (on) open.push(ds);
    const el = document.createElement('button');
    el.textContent = d;
    el.dataset.date = ds;
    el.disabled = past || !datesReady;
    if (ds === todayStr) el.className = 'today';
    el.setAttribute('aria-pressed', on);
    el.setAttribute('aria-busy', saving.has(ds));
    el.setAttribute('aria-label', `${WEEKDAYS[toDate(ds).getDay()]} ${longDate(ds)}, ${on ? 'open' : 'closed'}`);
    el.addEventListener('click', () => toggleDate(ds));
    cells.push(el);
  }
  $('cal-grid').replaceChildren(...cells);
  if (focused) $('cal-grid').querySelector(`[data-date="${focused}"]`)?.focus();

  const name = MONTHS[viewMonth];
  $('open-title').textContent = !datesReady ? 'Loading dates…' : open.length ? `${open.length} open in ${name}` : `Nothing open in ${name}`;
  const from = new Date(viewYear, viewMonth - 1, 1);
  $('open-note').textContent = ahead <= 1
    ? 'Clients see this month on the site now.'
    : `Clients will see this month from ${MONTHS[from.getMonth()]} 1st.`;
  $('open-list').replaceChildren(...open.map(ds => {
    const li = document.createElement('li');
    li.textContent = `${WEEKDAYS[toDate(ds).getDay()]} ${toDate(ds).getDate()}`;
    const b = document.createElement('button');
    b.className = 'link';
    b.textContent = 'Close';
    b.setAttribute('aria-label', `Close ${longDate(ds)}`);
    b.addEventListener('click', () => toggleDate(ds));
    li.append(b);
    return li;
  }));
}

async function toggleDate(ds, undoing = false) {
  if (saving.has(ds)) return;
  saving.add(ds);
  renderMonth();
  const opening = !allDates.has(ds);
  try {
    if (opening) {
      await sbReq('availability', { method: 'POST', body: JSON.stringify({ date: ds }) });
      allDates.add(ds);
    } else {
      await sbReq(`availability?date=eq.${ds}`, { method: 'DELETE' });
      allDates.delete(ds);
    }
    toast(`${longDate(ds)} is ${opening ? 'open' : 'closed'}`, false, undoing ? null : () => toggleDate(ds, true));
  } catch (err) { toast(err.message, true); }
  saving.delete(ds);
  renderMonth();
}

/* Left open on a phone, the app would keep yesterday's calendar. */
document.addEventListener('visibilitychange', () => {
  if (document.hidden || $('app').hidden || isoDate(new Date()) === todayStr) return;
  if (!document.querySelector('.unsaved')) location.reload();
});

/* ── MESSAGE ─────────────────────────────── */
let savedMessage = '';
function renderMessage() {
  const value = $('msg-textarea').value;
  const changed = value.trim() !== savedMessage;
  $('save-msg').disabled = !changed || !value.trim();
  $('nav-message').classList.toggle('unsaved', changed);
  $('insert-date').disabled = value.includes('{DATE}');
  const example = [...allDates].filter(d => d >= todayStr && d < '2090').sort()[0] || todayStr;
  $('preview-note').textContent = `When someone picks ${longDate(example)}:`;
  $('msg-preview').textContent = value.trim() ? bookingText(value.trim(), longDate(example)) : 'Write a message to see it here.';
}
async function loadMessage() {
  const rows = await sbReq('settings?key=eq.whatsapp_message');
  savedMessage = (rows[0]?.value || DEFAULT_WA_MESSAGE).trim();
  $('msg-textarea').value = savedMessage;
  $('msg-textarea').disabled = false;
  renderMessage();
}
$('msg-textarea').addEventListener('input', renderMessage);
$('insert-date').addEventListener('click', () => {
  const box = $('msg-textarea');
  box.setRangeText('{DATE}', box.selectionStart, box.selectionEnd, 'end');
  box.focus();
  renderMessage();
});
$('save-msg').addEventListener('click', async () => {
  const value = $('msg-textarea').value.trim();
  await run($('save-msg'), async () => {
    await sbReq('settings?key=eq.whatsapp_message', { method: 'PATCH', body: JSON.stringify({ value, updated_at: new Date().toISOString() }) });
    savedMessage = value;
    toast('Message saved');
  });
  renderMessage();
});

/* ── GALLERY ─────────────────────────────── */
let images = [];
let dragFrom = null, current = null, orderChanged = false;

async function loadGallery() {
  images = await sbReq('gallery_images?order=position.asc');
  renderGallery();
}

function setOrderChanged(on) {
  orderChanged = on;
  $('order-bar').hidden = !on;
  $('nav-gallery').classList.toggle('unsaved', on);
}

function move(from, to) {
  if (from === null || from === to || to < 0 || to >= images.length) return;
  images.splice(to, 0, images.splice(from, 1)[0]);
  setOrderChanged(true);
  renderGallery();
}

function renderGallery() {
  $('gallery-count').textContent = `${images.length} photo${images.length === 1 ? '' : 's'}.`;
  if (!images.length) {
    const p = document.createElement('p');
    p.textContent = 'No photos yet. While this is empty the site shows its built-in photos.';
    $('gallery-grid').replaceChildren(p);
    return;
  }
  $('gallery-grid').replaceChildren(...images.map((img, i) => {
    const el = document.createElement('button');
    el.className = img.active ? 'item' : 'item off';
    el.draggable = true;
    el.setAttribute('aria-label', `Photo ${i + 1}${img.active ? '' : ', hidden'}`);
    const photo = document.createElement('img');
    photo.alt = '';
    photo.loading = 'lazy';
    const url = safeImageUrl(img.url);
    if (url) setImage(photo, url, 800);
    const num = document.createElement('span');
    num.textContent = i + 1;
    el.append(photo, num);
    if (!img.active) { const tag = document.createElement('em'); tag.textContent = 'Hidden'; el.append(tag); }

    el.addEventListener('click', () => { current = img; renderPhoto(); $('photo').showModal(); });
    el.addEventListener('dragstart', e => { dragFrom = i; el.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
    el.addEventListener('dragend', () => { dragFrom = null; el.classList.remove('drag'); });
    el.addEventListener('dragover', e => { if (dragFrom !== null) { e.preventDefault(); el.classList.add('target'); } });
    el.addEventListener('dragleave', () => el.classList.remove('target'));
    el.addEventListener('drop', e => { if (dragFrom !== null) { e.preventDefault(); el.classList.remove('target'); move(dragFrom, i); } });
    return el;
  }));
}

/* Actions for one photo */
function renderPhoto() {
  const i = images.indexOf(current), url = safeImageUrl(current.url);
  $('photo-title').textContent = `Photo ${i + 1} of ${images.length}`;
  if (url) setImage($('photo-img'), url, 800); else $('photo-img').removeAttribute('src');
  $('photo-prev').disabled = $('photo-first').disabled = i === 0;
  $('photo-next').disabled = i === images.length - 1;
  $('photo-toggle').querySelector('span').textContent = current.active ? 'Hide from the site' : 'Show on the site';
}
function movePhoto(to) { move(images.indexOf(current), to); renderPhoto(); }
$('photo-prev').addEventListener('click', () => movePhoto(images.indexOf(current) - 1));
$('photo-next').addEventListener('click', () => movePhoto(images.indexOf(current) + 1));
$('photo-first').addEventListener('click', () => movePhoto(0));
$('photo-close').addEventListener('click', () => $('photo').close());
$('photo-toggle').addEventListener('click', () => run($('photo-toggle'), async () => {
  const img = current;
  await sbReq(`gallery_images?id=eq.${img.id}`, { method: 'PATCH', body: JSON.stringify({ active: !img.active }) });
  img.active = !img.active;
  renderGallery();
  $('photo').close();
  toast(img.active ? 'Photo is on the site' : 'Photo hidden from the site');
}));
$('photo-delete').addEventListener('click', () => { $('photo').close(); $('del').showModal(); });
$('del-cancel').addEventListener('click', () => $('del').close());
$('del-confirm').addEventListener('click', () => run($('del-confirm'), async () => {
  /* Removes the database row. The original file stays in Cloudinary. */
  await sbReq(`gallery_images?id=eq.${current.id}`, { method: 'DELETE' });
  images = images.filter(x => x !== current);
  $('del').close(); renderGallery(); toast('Photo deleted');
}));
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => {
  const r = d.getBoundingClientRect();
  if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) d.close();
}));

$('undo-order').addEventListener('click', () => run($('undo-order'), async () => { await loadGallery(); setOrderChanged(false); }));
$('save-order').addEventListener('click', async () => {
  $('save-order').disabled = true;
  const done = await Promise.allSettled(images.map((img, i) =>
    sbReq(`gallery_images?id=eq.${img.id}`, { method: 'PATCH', body: JSON.stringify({ position: i }) })));
  $('save-order').disabled = false;
  const failed = done.filter(r => r.status === 'rejected');
  if (failed.length) { toast(`Order not fully saved. ${failed[0].reason.message}`, true); return; }
  images.forEach((img, i) => { img.position = i; });
  setOrderChanged(false);
  toast('Order saved');
});

/* ── UPLOAD ──────────────────────────────── */
$('file-input').addEventListener('change', async e => {
  const files = [...e.target.files];
  e.target.value = '';
  await handleFiles(files);
});
/* On a computer, files can be dropped anywhere on the gallery. */
const zone = $('tab-gallery');
const hasFiles = e => dragFrom === null && [...(e.dataTransfer?.types || [])].includes('Files');
zone.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); zone.classList.add('dropping'); } });
zone.addEventListener('dragleave', e => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('dropping'); });
zone.addEventListener('drop', e => {
  zone.classList.remove('dropping');
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (!$('file-input').disabled) handleFiles([...e.dataTransfer.files]);
});

async function handleFiles(files) {
  if (!files.length) return;
  const problems = [];
  let saved = 0;
  $('file-input').disabled = true;
  $('upload-progress').hidden = false;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    $('progress-label').textContent = `Uploading ${i + 1} of ${files.length}: ${file.name}`;
    $('progress-bar').value = i / files.length * 100;
    try {
      if (!FILE_TYPES.includes(file.type)) throw new Error('only JPG, PNG or WEBP');
      if (file.size > MAX_FILE) throw new Error('larger than 10 MB');
      const fd = new FormData();
      fd.append('file', file);
      fd.append('upload_preset', CLOUDINARY_PRESET);
      fd.append('folder', 'moreirart/gallery');
      const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_NAME}/image/upload`, { method: 'POST', body: fd });
      const up = await res.json();
      if (!res.ok || up.error) throw new Error(up.error?.message || 'upload refused');
      if (!safeImageUrl(up.secure_url)) throw new Error('unexpected image address');
      const position = images.reduce((max, x) => Math.max(max, x.position + 1), 0);
      const [row] = await sbReq('gallery_images', {
        method: 'POST',
        body: JSON.stringify({ cloudinary_id: up.public_id, url: up.secure_url, position, active: true })
      });
      images.push(row); saved++;
    } catch (err) { problems.push(`${file.name}: ${err.message}`); }
  }
  $('file-input').disabled = false;
  $('progress-bar').value = 100;
  $('progress-label').textContent = [`${saved} of ${files.length} uploaded.`, ...problems].join(' ');
  if (!problems.length) setTimeout(() => { $('upload-progress').hidden = true; }, 2000);
  renderGallery();
  toast(problems.length ? 'Some photos were not uploaded' : `${saved} photo${saved === 1 ? '' : 's'} added`, problems.length > 0);
}

/* ── TOAST ───────────────────────────────── */
let toastTimer, toastUndo = null;
function toast(msg, err = false, undo = null) {
  const el = $('toast');
  $('toast-text').textContent = msg;
  $('toast-undo').hidden = !undo;
  toastUndo = undo;
  el.className = err ? 'show err' : 'show';
  /* Inside an open dialog the toast must live in it to be visible. */
  (document.querySelector('dialog[open]') || document.body).append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, err || undo ? 5000 : 2400);
}
function hideToast() { $('toast').className = ''; }
$('toast-undo').addEventListener('click', () => { const undo = toastUndo; hideToast(); undo?.(); });
