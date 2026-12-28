/* Booking request form. It stays hidden until the database hands out a pass,
   so if that fails the visitor simply sees the WhatsApp button.
   Checks here are for comfort only: the real ones are in supabase/bookings.sql. */
const bookingForm = document.getElementById('booking-form');
const field = name => bookingForm.elements[name];
const CHANNELS = {
  whatsapp:  { label: 'Your WhatsApp number', type: 'tel', mode: 'tel', complete: 'tel', hint: 'With the country code, like +353 83 123 4567' },
  email:     { label: 'Your email', type: 'email', mode: 'email', complete: 'email', hint: '' },
  instagram: { label: 'Your Instagram', type: 'text', mode: 'text', complete: 'off', hint: 'Just the username' }
};
let ticket = '';

async function rpc(name, body = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error(`Request failed: ${r.status}`);
  return r.json();
}
const newTicket = async () => { ticket = await rpc('booking_ticket'); };
const pause = ms => new Promise(done => setTimeout(done, ms));

/* Called by site.js with the open dates */
function fillBookingDays(dates) {
  field('day').append(...dates.map(({ date }) => {
    const d = new Date(date + 'T12:00:00');
    return new Option(`${d.toLocaleDateString('en-IE', { weekday: 'long' })}, ${MONTHS[d.getMonth()]} ${ordinal(d.getDate())}`, date);
  }));
}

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
  const el = name === 'size' ? document.getElementById('size-group') : field(name);
  if (text) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
}

function readForm() {
  const v = name => field(name).value.trim();
  const channel = field('channel').value, contact = cleanContact(channel, v('contact'));
  const errors = {
    name: v('name').length < 2 ? 'Tell me your name.' : '',
    contact: contact ? '' : { whatsapp: 'Check the number. It needs the country code, like +353.', email: 'Check the email address.', instagram: 'Check the username.' }[channel],
    idea: v('idea').length < 10 ? 'Tell me a little more about the idea.' : '',
    placement: v('placement').length < 2 ? 'Tell me where on your body.' : '',
    size: field('size').value ? '' : 'Pick a size, or "Not sure yet".'
  };
  Object.entries(errors).forEach(([name, text]) => fail(name, text));
  const first = Object.keys(errors).find(name => errors[name]);
  if (first) { (first === 'size' ? field('size')[0] : field(first)).focus(); return null; }
  return {
    p_name: v('name'), p_channel: channel, p_contact: contact, p_idea: v('idea'), p_placement: v('placement'),
    p_size: field('size').value, p_cover_up: field('cover_up').checked, p_day: field('day').value || null,
    p_trap: field('leave_empty').value
  };
}
['name', 'contact', 'idea', 'placement'].forEach(n => field(n).addEventListener('input', () => fail(n, '')));
field('size').forEach(r => r.addEventListener('change', () => fail('size', '')));

const PROBLEMS = {
  invalid: 'Something in the form was not accepted. Check the fields and try again.',
  day_closed: 'That date was just taken. Pick another one and send again.',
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
  const data = readForm();
  if (!data) return;
  const button = document.getElementById('booking-send');
  sending = true; button.disabled = true; button.textContent = 'Sending…';
  try {
    const answer = await sendBooking(data);
    if (answer === 'ok') bookingDone(data);
    else {
      problem(PROBLEMS[answer] || PROBLEMS.blocked);
      if (answer === 'day_closed') { field('day').selectedOptions[0].remove(); field('day').value = ''; field('day').focus(); }
    }
  } catch { problem('It was not sent. Check your connection and try again.'); }
  sending = false; button.disabled = false; button.textContent = 'Send request';
});

function bookingDone(data) {
  const day = data.p_day ? field('day').selectedOptions[0].textContent : 'I am flexible';
  const summary = [
    `Hi Thiago! I'm ${data.p_name}. I just sent a request on your site.`, '',
    `Idea: ${data.p_idea}`, `Where: ${data.p_placement}`,
    `Size: ${BOOKING_SIZES[data.p_size]}${data.p_cover_up ? ', covers an old tattoo' : ''}`, `When: ${day}`
  ].join('\n');
  document.getElementById('booking-done-title').textContent = `Got it, ${data.p_name.split(/\s/)[0]}.`;
  document.getElementById('booking-done-text').textContent = `I will reply ${data.p_channel === 'email' ? 'by email to' : data.p_channel === 'whatsapp' ? 'on WhatsApp to' : 'on Instagram to'} ${data.p_channel === 'instagram' ? '@' : ''}${data.p_contact}.`;
  document.getElementById('booking-done-wa').href = buildWhatsAppUrl(WA_NUMBER, summary);
  const done = document.getElementById('booking-done');
  bookingForm.hidden = true; done.hidden = false;
  done.focus({ preventScroll: true });
  done.scrollIntoView({ block: 'center' });
  bookingForm.reset(); showChannel();
  track('booking_request', 'conversion', 'form');
}
document.getElementById('booking-again').addEventListener('click', async () => {
  document.getElementById('booking-done').hidden = true;
  bookingForm.hidden = false;
  field('name').focus();
  await newTicket().catch(() => { ticket = ''; });
});

showChannel();
newTicket().then(() => { bookingForm.hidden = false; }).catch(() => {});
