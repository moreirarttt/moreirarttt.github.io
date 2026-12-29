window.checkVersion?.('15');

const PLAIN_WA_MESSAGE = "Hi Thiago! I'd love to book a tattoo session with you. Could you let me know how to move forward? Looking forward to it!";
const FALLBACK_IMGS = [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map(i => `assets/gallery/tattoo-${i}.jpg`);

function note(row, text) {
  const p = document.createElement('p');
  p.className = 'dates-note';
  p.textContent = text;
  row.replaceChildren(p);
}

/* The WhatsApp message and the styles, in one request */
const siteSettings = askDatabase('settings?select=key,value&key=in.(whatsapp_message,styles)').then(rows => Object.fromEntries(rows.map(r => [r.key, r.value])));

/* Open dates: this month and the next one */
async function loadAvail() {
  const now = new Date();
  const today = isoDate(now);
  const months = [0, 1].map(offset => {
    const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    return { m: first.getMonth(), to: isoDate(last) };
  });
  const row0 = document.querySelector('#month-0 .month-days');

  try {
    /* A problem with the message must not hide the dates. */
    const [dates, settings] = await Promise.all([
      askDatabase(`availability?select=date&date=gte.${today}&date=lte.${months[1].to}&order=date.asc`),
      siteSettings.catch(() => ({}))
    ]);
    const tpl = (settings.whatsapp_message || DEFAULT_WA_MESSAGE).trim();

    const open = [dates.filter(d => d.date <= months[0].to), dates.filter(d => d.date > months[0].to)];
    fillBookingDays(dates);
    open.forEach((dates, i) => {
      const block = document.getElementById(`month-${i}`);
      const row = block.querySelector('.month-days');
      const name = MONTHS[months[i].m];
      block.querySelector('.month-name').textContent = name;
      if (!dates.length) {
        if (i === 0 && !open[1].length) note(row, 'Nothing open right now.');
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
        week.textContent = WEEKDAYS_SHORT[d.getDay()];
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

/* The styles chosen in the admin. Without an answer, the ones written in the page stay. */
async function loadStyles() {
  try {
    const styles = styleList((await siteSettings).styles);
    if (!styles.length) return;
    const list = document.querySelector('.styles');
    list.classList.toggle('long', styles.join('').length > 28);
    list.replaceChildren(...styles.map(name => {
      const li = document.createElement('li');
      li.textContent = name;
      return li;
    }));
  } catch { /* the page already shows some */ }
}

async function loadGallery() {
  let urls = [];
  try {
    const rows = await askDatabase('gallery_images?select=url&active=eq.true&order=position.asc');
    urls = rows.map(r => safeImageUrl(r.url)).filter(Boolean);
  } catch { /* the local images below are used */ }
  initGallery(urls.length ? urls : FALLBACK_IMGS);
}

document.querySelectorAll('.wa-plain').forEach(a => { a.href = buildWhatsAppUrl(WA_NUMBER, PLAIN_WA_MESSAGE); });
loadStyles();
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
document.querySelector('.whatsapp-btn').addEventListener('click', () => track('booking_initiated', 'conversion', 'whatsapp_booking'));
document.querySelectorAll('.nav a').forEach(link => {
  link.addEventListener('click', () => track('navigation', 'engagement', link.getAttribute('href').slice(1)));
});
