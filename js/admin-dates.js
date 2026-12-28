window.checkVersion?.('12');

/* ── DATES ───────────────────────────────── */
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
  const next = isoDate(new Date(today.getFullYear(), today.getMonth() + 2, 0));
  $('no-dates').hidden = !datesReady || [...allDates].some(d => d >= todayStr && d <= next);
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
