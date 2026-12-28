window.checkVersion?.('1');

const WA_NUMBER = '353838257351';
const PLAIN_WA_MESSAGE = "Hi Thiago! I'd love to book a tattoo session with you. Could you let me know how to move forward? Looking forward to it!";
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FALLBACK_IMGS = [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map(i => `assets/gallery/tattoo-${i}.jpg`);

async function sbGet(path) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
  });
  if (!r.ok) throw new Error(`Request failed: ${r.status}`);
  return r.json();
}

function buildWhatsAppUrl(phone, message) {
  const params = new URLSearchParams({ phone: String(phone || '').replace(/\D/g, '') });
  const text = String(message || '').trim();
  if (text) params.set('text', text);
  return `https://api.whatsapp.com/send?${params.toString()}`;
}

function note(row, text) {
  const p = document.createElement('p');
  p.className = 'dates-note';
  p.textContent = text;
  row.replaceChildren(p);
}

/* Open dates: this month and the next one */
async function loadAvail() {
  const now = new Date();
  const today = isoDate(now);
  const months = [0, 1].map(offset => {
    const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    return { m: first.getMonth(), from: isoDate(first), to: isoDate(last) };
  });
  const row0 = document.querySelector('#month-0 .month-days');

  try {
    /* A problem with the message must not hide the dates. */
    const [res0, res1, settings] = await Promise.all([
      ...months.map(r => sbGet(`availability?select=date&date=gte.${r.from}&date=lte.${r.to}&order=date.asc`)),
      sbGet('settings?select=value&key=eq.whatsapp_message').catch(() => [])
    ]);
    const tpl = (settings[0]?.value || DEFAULT_WA_MESSAGE).trim();

    const open = [res0.filter(d => d.date >= today), res1];
    fillBookingDays(open.flat());
    open.forEach((dates, i) => {
      const block = document.getElementById(`month-${i}`);
      const row = block.querySelector('.month-days');
      const name = MONTHS[months[i].m];
      block.querySelector('.month-name').textContent = name;
      if (!dates.length) {
        if (i === 0 && !res1.length) note(row, 'Nothing open right now.');
        else block.hidden = true;
        return;
      }
      row.replaceChildren(...dates.map(({ date }) => {
        const d = new Date(date + 'T12:00:00');
        const full = `${MONTHS[d.getMonth()]} ${ordinal(d.getDate())}`;
        const a = document.createElement('a');
        a.className = 'day';
        a.href = buildWhatsAppUrl(WA_NUMBER, bookingText(tpl, full));
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        const week = document.createElement('span');
        week.textContent = WEEKDAYS[d.getDay()];
        const day = document.createElement('b');
        day.textContent = d.getDate();
        a.append(week, day);
        a.setAttribute('aria-label', `Book ${full} on WhatsApp`);
        return a;
      }));
      block.hidden = false;
      document.getElementById('dates-hint').hidden = false;
      document.getElementById('dates-ask-text').textContent = 'Need another date? Message me';
    });
  } catch {
    note(row0, 'The dates did not load. Message me and I will tell you what is open.');
  }
}

async function loadGallery() {
  let urls = [];
  try {
    const rows = await sbGet('gallery_images?select=url&active=eq.true&order=position.asc');
    urls = rows.map(r => safeImageUrl(r.url)).filter(Boolean);
  } catch { /* the local images below are used */ }
  initGallery(urls.length ? urls : FALLBACK_IMGS);
}

document.querySelectorAll('.wa-plain').forEach(a => { a.href = buildWhatsAppUrl(WA_NUMBER, PLAIN_WA_MESSAGE); });
document.getElementById('year').textContent = new Date().getFullYear();
loadAvail();
loadGallery();

/* Each section comes in once, when it reaches the screen */
const entrance = new IntersectionObserver(entries => entries.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); entrance.unobserve(e.target); }
}), { rootMargin: '0px 0px -18% 0px' });
document.querySelectorAll('.bio, .gallery-head, .bookings').forEach(el => entrance.observe(el));
window.pageStarted = true;

/* Marks the section on screen in the menu */
const sections = new IntersectionObserver(entries => entries.forEach(e => {
  const link = document.querySelector(`.nav a[href="#${e.target.id}"]`);
  if (e.isIntersecting) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current');
}), { rootMargin: '-45% 0px -54% 0px' });
document.querySelectorAll('main section[id]').forEach(s => sections.observe(s));

/* Analytics: same events as before */
function track(name, category, label) {
  if (typeof gtag === 'function') gtag('event', name, { event_category: category, event_label: label });
}
document.querySelector('.whatsapp-btn').addEventListener('click', () => track('booking_initiated', 'conversion', 'whatsapp_booking'));
document.querySelectorAll('.nav a').forEach(link => {
  link.addEventListener('click', () => track('navigation', 'engagement', link.getAttribute('href').slice(1)));
});
