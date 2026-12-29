window.checkVersion?.('14');

/* GitHub Pages cannot send frame-ancestors, so refuse to run inside a frame. */
if (window.top !== window.self) { document.body.replaceChildren(); throw new Error('Framing is not allowed'); }

const $ = id => document.getElementById(id);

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

/* ── DATA ────────────────────────────────── */
/* fetch that gives up, for signing in and for uploads. The database uses fetchJson. */
function fetchWithin(seconds, url, options) {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), seconds * 1000);
  return fetch(url, { ...options, signal: stop.signal });
}

async function sbReq(path, opts = {}) {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) throw new Error('Your session ended. Sign in again.');
  let r;
  try {
    r = await fetchJson(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...opts,
      headers: {
        apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json', Prefer: 'return=representation', ...opts.headers
      }
    });
  } catch { throw new Error('No connection. Check your internet, then refresh the page.'); }
  if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'This account is not allowed to do that.' : 'The change was not saved. Try again.');
  const rows = r.data;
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
  if ($('msg-textarea').disabled) $('preview-note').textContent = 'The message did not load. Refresh the page.';
  await run(null, loadStyles);
  if ($('style-1').disabled) $('styles-hint').textContent = 'The styles did not load. Refresh the page.';
}

/* ── MENU ────────────────────────────────── */
/* The address keeps the section, so refresh and the phone's back button work. */
const TABS = ['requests', 'dates', 'gallery', 'styles', 'message', 'account'];
function showTab() {
  const name = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'requests';
  TABS.forEach(t => {
    $(`tab-${t}`).hidden = t !== name;
    if (t === name) $(`nav-${t}`).setAttribute('aria-current', 'page'); else $(`nav-${t}`).removeAttribute('aria-current');
  });
  scrollTo(0, 0);
  if (name === 'requests' && requests) loadRequests();
  if (name === 'gallery' && !orderChanged && !uploading) run(null, loadGallery);
}
addEventListener('hashchange', () => { if (!$('app').hidden) showTab(); });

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

/* A tap outside closes any dialog. */
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => {
  const r = d.getBoundingClientRect();
  if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) d.close();
}));
