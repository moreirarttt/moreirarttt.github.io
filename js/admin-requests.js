window.checkVersion?.('14');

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
const requestDay = r => r.day ? `${WEEKDAYS[toDate(r.day).getDay()]}, ${longDate(r.day)}` : 'No date picked';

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
  const focused = list.contains(document.activeElement) && document.activeElement.dataset.id;
  if (!shown.length || reqProblem) {
    const p = document.createElement('p');
    p.textContent = reqProblem ? 'The requests did not load. Check your connection and refresh the page.' : EMPTY[reqFilter];
    list.replaceChildren(p);
    if (reqProblem) return;
  }
  if (shown.length) list.replaceChildren(...shown.map(r => {
    const el = document.createElement('button');
    el.className = 'req';
    el.dataset.id = r.id;
    const make = (tag, cls, text) => { const x = document.createElement(tag); x.className = cls; x.textContent = text; return x; };
    const when = make('time', '', shortTime(r));
    when.dateTime = r.created_at;
    const meta = make('span', 'req-meta', [r.placement, BOOKING_SIZES[r.size], r.cover_up && 'Cover-up', r.day && longDate(r.day), r.news && 'News ok'].filter(Boolean).join(' · '));
    if (r.from_ad) meta.prepend(make('b', 'ad-tag', 'From ad'));
    el.append(make('strong', '', r.name), when, make('span', 'req-text', r.idea), meta);
    el.addEventListener('click', () => { reqOpen = r.id; renderRequest(); $('req').showModal(); });
    return el;
  }));
  if (focused) list.querySelector(`[data-id="${focused}"]`)?.focus();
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
    ['When', requestDay(r)], [channel, (r.channel === 'instagram' ? '@' : '') + r.contact],
    ['Came from', r.from_ad ? 'Your ad' : 'Your site'],
    ['News', r.news ? 'Yes, they agreed to get news' : 'No, write only about this request']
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
  $('req-news').hidden = !r.news;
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
/* Whoever asks to stop must stop getting news. Only the person can agree again, in the form. */
$('req-news').addEventListener('click', () => run($('req-news'), async () => {
  const r = openRequest();
  await sbReq(`booking_requests?id=eq.${r.id}`, { method: 'PATCH', body: JSON.stringify({ news: false }) });
  r.news = false;
  renderRequests(); renderRequest(); toast('No more news for this person');
}));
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
