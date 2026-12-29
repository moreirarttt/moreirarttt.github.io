/* GitHub keeps every file in cache for 10 minutes, each on its own clock. Right after a
   release a visitor can get the old page with new scripts, and it breaks. Every script says
   its version here: if the page asked for another one, the page is loaded again, once per page. */
function checkVersion(version) {
  if (globalThis.reloading) throw new Error('Loading the page again');
  if (new URL(document.currentScript.src).searchParams.get('v') === version) return;
  const key = `reloaded-for ${location.pathname}`;
  try {
    if (sessionStorage.getItem(key) === version) return;
    sessionStorage.setItem(key, version);
  } catch { return; }   /* without storage it could reload forever */
  globalThis.reloading = true;
  location.reload();
  throw new Error('Old page in cache: loading it again');
}
checkVersion('15');

/* Shared by every page with scripts.
   The anon key is public by design: what protects the data is Row Level Security
   (see supabase/security.sql). Never put a service_role key in this repo. */
const SUPABASE_URL = 'https://tweiotqxxgehsohrvquf.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR3ZWlvdHF4eGdlaHNvaHJ2cXVmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI0OTI5MTksImV4cCI6MjA4ODA2ODkxOX0.XCkY2byRdNMSvdkBxTJT9jtUyOB2L49cpWgdQbxp96s';

const WA_NUMBER = '353838257351';
const DEFAULT_WA_MESSAGE = "Hi Thiago! I'd love to book a tattoo session with you on {DATE}. Could you let me know how to move forward? Looking forward to it!";

const MONTHS       = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const WEEKDAYS       = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const WEEKDAYS_SHORT = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

/* Sizes of a booking request: the keys are the ones the database accepts. */
const BOOKING_SIZES = { small: 'Up to 10 cm', medium: '10 to 20 cm', large: 'Over 20 cm', unsure: 'Not sure yet' };

/* Gives up after 15 seconds, so the page never waits forever on a bad connection. */
async function fetchJson(url, options) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 15000);
  try {
    const r = await fetch(url, { ...options, signal: stop.signal });
    return { ok: r.ok, status: r.status, data: r.ok && r.status !== 204 ? await r.json() : [] };
  } finally { clearTimeout(timer); }
}

/* The styles in the opening of the site: one per line in the database, three at most. */
const styleList = value => String(value || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 3);

/* What a visitor may ask the database: a read, or a POST when there is a body. */
async function askDatabase(path, body) {
  const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` };
  const post = body && { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const r = await fetchJson(`${SUPABASE_URL}/rest/v1/${path}`, { headers, ...post });
  if (!r.ok) throw new Error(`Request failed: ${r.status}`);
  return r.data;
}

/* Local calendar date. toISOString() is UTC and returns yesterday during Irish summer time. */
function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ordinal(n) {
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  return n + (['th', 'st', 'nd', 'rd'][n % 10] || 'th');
}

/* Friday, January 5th */
const dayName = date => { const d = new Date(date + 'T12:00:00'); return `${d.toLocaleDateString('en-IE', { weekday: 'long' })}, ${MONTHS[d.getMonth()]} ${ordinal(d.getDate())}`; };

/* The text a client sends for a given date. Used by the site and by the admin preview. */
function bookingText(template, date) {
  return template.includes('{DATE}') ? template.replaceAll('{DATE}', date) : `${template} (${date})`;
}

function buildWhatsAppUrl(phone, message) {
  const params = new URLSearchParams({ phone: String(phone || '').replace(/\D/g, '') });
  const text = String(message || '').trim();
  if (text) params.set('text', text);
  return `https://api.whatsapp.com/send?${params.toString()}`;
}

function track(name, category, label) {
  if (typeof gtag === 'function') gtag('event', name, { event_category: category, event_label: label });
}

/* Only our own gallery folder and this Cloudinary account can be used as an image source. */
function safeImageUrl(url) {
  const s = String(url || '');
  if (/^assets\/gallery\/[\w-]+\.(jpe?g|png|webp)$/i.test(s)) return s;
  if (/^https:\/\/res\.cloudinary\.com\/dvimfzimi\/image\/upload\/[\w\-./%]+$/i.test(s)) return s;
  return null;
}

/* Smaller version of a gallery image: 160, 800 or 1600 px wide. */
function sizedImage(url, width) {
  if (url.startsWith('assets/gallery/')) {
    return url.replace(/^assets\/gallery\/([\w-]+)\.\w+$/, `assets/gallery/w${width}/$1.webp`);
  }
  return url.replace('/image/upload/', `/image/upload/f_auto,q_auto,c_limit,w_${width}/`);
}

/* Shows the small version; if it does not exist, falls back to the original once. */
function setImage(img, url, width) {
  img.onerror = () => { img.onerror = null; img.src = url; };
  img.src = sizedImage(url, width);
}
