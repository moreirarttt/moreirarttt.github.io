window.checkVersion?.('13');

/* Loaded last: once there is a session, it opens the panel that the other files draw. */

/* Must run before the client is created: it reads and clears the address. */
const linkParams = new URLSearchParams(location.hash.slice(1));
const linkError = linkParams.get('error_code');
if (linkParams.get('type') === 'recovery' && linkParams.get('access_token')) sessionStorage.setItem('recovery', '1');
if (linkError) history.replaceState(null, '', location.pathname);

if (!window.supabase) {
  $('auth').hidden = false;
  $('auth').append('The admin did not load. Check your connection and refresh the page.');
  throw new Error('supabase-js did not load');
}
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: (url, options) => fetchWithin(15, url, options) } });
const MIN_PASSWORD = 10;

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

$('logout').addEventListener('click', () => run($('logout'), async () => {
  const { error } = await sb.auth.signOut();
  if (error) throw new Error('You are still signed in. Check your connection and try again.');
  sessionStorage.setItem('signed-out', '1');
  location.reload();
}));

$('copy-ad').addEventListener('click', () => run($('copy-ad'), async () => {
  try { await navigator.clipboard.writeText('https://moreirart.com/book'); } catch { throw new Error('Could not copy. The link is moreirart.com/book'); }
  toast('Ad link copied');
}));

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
  else {
    showAuth('login-form');
    if (sessionStorage.getItem('signed-out')) say('login-notice', 'You are signed out.');
  }
  sessionStorage.removeItem('signed-out');
})();
