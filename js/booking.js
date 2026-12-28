window.checkVersion?.('8');

/* Booking request form. It stays hidden until the database hands out a pass,
   so if that fails the visitor simply sees the WhatsApp button.
   Used by index.html and by book.html, the page for ads.
   Checks here are for comfort only: the real ones are in supabase/bookings.sql. */
const bookingForm = document.getElementById('booking-form');
const field = name => bookingForm.elements[name];
const CHANNELS = {
  whatsapp:  { label: 'Your WhatsApp number', type: 'tel', mode: 'tel', complete: 'tel', hint: 'With the country code, like +353 83 123 4567' },
  email:     { label: 'Your email', type: 'email', mode: 'email', complete: 'email', hint: '' },
  instagram: { label: 'Your Instagram', type: 'text', mode: 'text', complete: 'off', hint: 'Just the username' }
};
let ticket = '';

const rpc = (name, body = {}) => askDatabase(`rpc/${name}`, body);
const newTicket = async () => { ticket = await rpc('booking_ticket'); };
const pause = ms => new Promise(done => setTimeout(done, ms));

/* Called by site.js and book.js with the open dates: one tile each, like the ones at the top of the page */
function fillBookingDays(dates) {
  document.getElementById('day-choices').replaceChildren(...dates.map(({ date }) => {
    const d = new Date(date + 'T12:00:00');
    const label = document.createElement('label'), input = document.createElement('input'), tile = document.createElement('span'), num = document.createElement('b');
    input.type = 'radio'; input.name = 'day'; input.value = date;
    input.setAttribute('aria-label', dayName(date));
    num.textContent = d.getDate();
    tile.append(WEEKDAYS_SHORT[d.getDay()], num, MONTHS_SHORT[d.getMonth()]);
    label.append(input, tile);
    return label;
  }));
  showStep(step, false);
}
const dayName = date => { const d = new Date(date + 'T12:00:00'); return `${d.toLocaleDateString('en-IE', { weekday: 'long' })}, ${MONTHS[d.getMonth()]} ${ordinal(d.getDate())}`; };

/* ── STEPS: easy questions first, personal details last ── */
const STEP_NAMES = ['idea', 'body', 'date', 'contact'];
let step = 'idea';
const steps = () => STEP_NAMES.filter(s => s !== 'date' || document.querySelector('#day-choices label'));

function showStep(name, moveFocus = true) {
  const all = steps(), back = all.indexOf(name) < all.indexOf(step);
  step = name;
  const at = all.indexOf(step), last = at === all.length - 1;
  bookingForm.querySelectorAll('.step').forEach(el => {
    el.hidden = el.dataset.step !== step;
    el.classList.toggle('from-left', back);
  });
  document.getElementById('step-count').textContent = `Step ${at + 1} of ${all.length}`;
  document.getElementById('steps-line').replaceChildren(...all.map((_, i) => { const x = document.createElement('i'); if (i <= at) x.className = 'on'; return x; }));
  document.getElementById('step-back').hidden = at === 0;
  document.getElementById('booking-send').textContent = last ? 'Send request' : 'Continue';
  document.getElementById('booking-privacy').hidden = !last;
  if (last) document.getElementById('booking-summary').textContent = [placement(), BOOKING_SIZES[field('size').value], field('cover_up').checked && 'Cover-up', pickedDay() && dayName(pickedDay())].filter(Boolean).join(' · ');
  if (!moveFocus) return;
  bookingForm.querySelector('.step:not([hidden]) h3').focus({ preventScroll: true });
  if (bookingForm.getBoundingClientRect().top < 72) bookingForm.scrollIntoView();
}
document.getElementById('step-back').addEventListener('click', () => { problem(''); const all = steps(); showStep(all[all.indexOf(step) - 1]); });

const pickedDay = () => bookingForm.querySelector('[name=day]:checked')?.value || '';
const placement = () => field('place').value === 'other' ? field('placement').value.trim() : field('place').value;
field('place').forEach(r => r.addEventListener('change', () => {
  const other = field('place').value === 'other';
  document.getElementById('other-place').hidden = !other;
  fail('place', ''); fail('placement', '');
  if (other) field('placement').focus();
}));

function showChannel() {
  const c = CHANNELS[field('channel').value], input = field('contact');
  document.getElementById('contact-label').textContent = c.label;
  document.getElementById('contact-hint').textContent = c.hint;
  input.type = c.type; input.inputMode = c.mode; input.autocomplete = c.complete;
}
bookingForm.querySelectorAll('[name=channel]').forEach(r => r.addEventListener('change', () => {
  field('contact').value = '';
  fail('contact', '');
  showChannel();
}));

/* Same clean-up as the database, so the visitor sees the problem before sending */
function cleanContact(channel, raw) {
  const v = raw.trim();
  if (channel === 'whatsapp') {
    if (!/^\+?[0-9 ().-]+$/.test(v)) return null;
    const n = v.replace(/[ ().-]/g, '').replace(/^00/, '+').replace(/^0(8\d{8})$/, '+353$1');
    return /^\+[1-9]\d{7,14}$/.test(n) ? n : null;
  }
  if (channel === 'email') return /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$/.test(v) ? v : null;
  const user = v.replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?].*$/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(user) ? user : null;
}

function fail(name, text) {
  const p = document.getElementById(`${name}-error`);
  p.textContent = text;
  p.hidden = !text;
  const el = document.getElementById(`${name}-group`) || field(name);
  if (text) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
}

const contactValue = () => cleanContact(field('channel').value, field('contact').value);
const CHECKS = {
  idea: () => ({ idea: field('idea').value.trim().length < 10 ? 'Tell me a little more about the idea.' : '' }),
  body: () => ({
    place: field('place').value ? '' : 'Pick a place.',
    placement: field('place').value === 'other' && placement().length < 2 ? 'Tell me where on your body.' : '',
    size: field('size').value ? '' : 'Pick a size, or "Not sure yet".'
  }),
  date: () => ({ day: pickedDay() ? '' : 'Pick a date.' }),
  contact: () => ({
    name: field('name').value.trim().length < 2 ? 'Tell me your name.' : '',
    contact: contactValue() ? '' : { whatsapp: 'Check the number. It needs the country code, like +353.', email: 'Check the email address.', instagram: 'Check the username.' }[field('channel').value]
  })
};
/* Shows what is missing in the current step and goes to the first problem */
function stepIsReady() {
  const errors = CHECKS[step]();
  Object.entries(errors).forEach(([name, text]) => fail(name, text));
  const first = Object.keys(errors).find(name => errors[name]);
  if (first) (field(first).length && !field(first).tagName ? field(first)[0] : field(first)).focus();
  return !first;
}
const readForm = () => ({
  p_name: field('name').value.trim(), p_channel: field('channel').value, p_contact: contactValue(), p_idea: field('idea').value.trim(),
  p_placement: placement(), p_size: field('size').value, p_cover_up: field('cover_up').checked, p_day: pickedDay() || null,
  p_trap: field('leave_empty').value, p_news: field('news').checked,
  p_from_ad: document.body.classList.contains('ad-page')
});
['name', 'contact', 'idea', 'placement'].forEach(n => field(n).addEventListener('input', () => fail(n, '')));
field('size').forEach(r => r.addEventListener('change', () => fail('size', '')));
document.getElementById('day-choices').addEventListener('change', () => fail('day', ''));

const PROBLEMS = {
  invalid: 'Something in the form was not accepted. Check the fields and try again.',
  day_closed: 'That date was just taken. Pick another one.',
  no_days: 'That date was just taken and no other is open. You can still send your request without a date.',
  limit: 'Too many requests right now. Message me on WhatsApp instead.',
  blocked: 'This could not be sent. Message me on WhatsApp instead.'
};
function problem(text) {
  const p = document.getElementById('booking-problem');
  p.textContent = text;
  p.hidden = !text;
}

async function sendBooking(data) {
  let answer = await rpc('send_booking', { ...data, p_ticket: ticket });
  /* Page left open for hours, or filled in a few seconds: wait and try once more. */
  if (answer === 'expired' || answer === 'early') {
    if (answer === 'expired') await newTicket();
    await pause(5000);
    answer = await rpc('send_booking', { ...data, p_ticket: ticket });
  }
  return answer;
}

let sending = false;
bookingForm.addEventListener('submit', async e => {
  e.preventDefault();
  if (sending) return;
  problem('');
  if (!stepIsReady()) return;
  const all = steps(), next = all[all.indexOf(step) + 1];
  if (next) { showStep(next); return; }
  /* The dates may arrive late, when the visitor is already past that step. */
  if (all.includes('date') && !pickedDay()) { showStep('date'); return; }
  const data = readForm();
  const button = document.getElementById('booking-send');
  sending = true; button.disabled = true; button.textContent = 'Sending…';
  try {
    const answer = await sendBooking(data);
    if (answer === 'ok') bookingDone(data);
    else {
      if (answer === 'day_closed') {
        bookingForm.querySelector('[name=day]:checked').closest('label').remove();
        showStep(steps().includes('date') ? 'date' : 'contact');
      }
      problem(PROBLEMS[answer === 'day_closed' && step !== 'date' ? 'no_days' : answer] || PROBLEMS.blocked);
    }
  } catch { problem('I could not confirm it was sent. Check your connection and try again: it will not arrive twice.'); }
  sending = false; button.disabled = false;
  if (button.textContent === 'Sending…') button.textContent = 'Send request';
});

function bookingDone(data) {
  const summary = [
    `Hi Thiago! I'm ${data.p_name}. I just sent a request on your site.`, '',
    `Idea: ${data.p_idea}`, `Where: ${data.p_placement}`,
    `Size: ${BOOKING_SIZES[data.p_size]}${data.p_cover_up ? ', covers an old tattoo' : ''}`, data.p_day && `When: ${dayName(data.p_day)}`
  ].filter(line => line !== null).join('\n');
  document.getElementById('booking-done-title').textContent = `Got it, ${data.p_name.split(/\s/)[0]}.`;
  document.getElementById('booking-done-text').textContent = `I will reply ${data.p_channel === 'email' ? 'by email to' : data.p_channel === 'whatsapp' ? 'on WhatsApp to' : 'on Instagram to'} ${data.p_channel === 'instagram' ? '@' : ''}${data.p_contact}.`;
  document.getElementById('booking-done-wa').href = buildWhatsAppUrl(WA_NUMBER, summary);
  const done = document.getElementById('booking-done');
  bookingForm.hidden = true; done.hidden = false;
  done.focus({ preventScroll: true });
  done.scrollIntoView({ block: 'center' });
  bookingForm.reset(); showChannel();
  document.getElementById('other-place').hidden = true;
  showStep('idea', false);
  track('booking_request', 'conversion', data.p_from_ad ? 'ad_form' : 'form');
}
document.getElementById('booking-again').addEventListener('click', async () => {
  document.getElementById('booking-done').hidden = true;
  bookingForm.hidden = false;
  showStep('idea');
  await newTicket().catch(() => { ticket = ''; });
});

showChannel();
showStep('idea', false);
newTicket().then(() => { bookingForm.hidden = false; }).catch(() => {});
