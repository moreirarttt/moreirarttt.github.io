/* Run with: npm test. Uses only what comes with Node, and never touches the network. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

/* The site uses plain scripts, not modules. config.js runs whole; from the files
   that need a page, only the named function is taken. */
function functionFrom(file, name) {
  const found = read(file).match(new RegExp(`^function ${name}\\([\\s\\S]*?^}`, 'm'));
  assert.ok(found, `${name} is not in ${file}`);
  return found[0];
}
const names = ['isoDate', 'ordinal', 'bookingText', 'safeImageUrl', 'sizedImage', 'cleanContact', 'buildWhatsAppUrl', 'styleList'];
const site = vm.runInNewContext([
  read('js/config.js'),
  functionFrom('js/booking.js', 'cleanContact'),
  `({ ${names.join(', ')} })`
].join('\n'), { URL, URLSearchParams, document: { currentScript: { src: `https://moreirart.com/js/config.js?v=${read('js/config.js').match(/^checkVersion\('(\d+)'\)/m)[1]}` } } });

test('dates use the local calendar', () => {
  assert.equal(site.isoDate(new Date(2027, 0, 5)), '2027-01-05');
  assert.equal(site.isoDate(new Date(2027, 6, 1, 0, 30)), '2027-07-01');
  assert.equal(site.isoDate(new Date(2027, 11, 31, 23, 59)), '2027-12-31');
});

test('ordinals', () => {
  const expected = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 11: '11th', 12: '12th', 13: '13th', 21: '21st', 22: '22nd', 23: '23rd', 30: '30th', 31: '31st' };
  for (const [n, text] of Object.entries(expected)) assert.equal(site.ordinal(Number(n)), text);
});

test('booking message always carries the date', () => {
  assert.equal(site.bookingText('Book {DATE}, yes {DATE}', 'May 1st'), 'Book May 1st, yes May 1st');
  assert.equal(site.bookingText('Hello', 'May 1st'), 'Hello (May 1st)');
});

test('styles are one per line, three at most', () => {
  assert.equal(site.styleList(' Paletting \n\nNegative Light\r\nAbstract\nExtra').join('|'), 'Paletting|Negative Light|Abstract');
  for (const empty of [null, undefined, '', ' \n ']) assert.equal(site.styleList(empty).length, 0);
});

test('WhatsApp link keeps the text intact', () => {
  const url = new URL(site.buildWhatsAppUrl('+353 83 825 7351', ' Olá & "oi" #1\nline two '));
  assert.equal(url.origin + url.pathname, 'https://api.whatsapp.com/send');
  assert.equal(url.searchParams.get('phone'), '353838257351');
  assert.equal(url.searchParams.get('text'), 'Olá & "oi" #1\nline two');
  assert.equal(new URL(site.buildWhatsAppUrl('353', '')).searchParams.has('text'), false);
});

test('contacts are cleaned or refused', () => {
  const cases = [
    ['whatsapp', '083 123 4567', '+353831234567'],
    ['whatsapp', '00353 (83) 123-4567', '+353831234567'],
    ['whatsapp', '+55 11 91234-5678', '+5511912345678'],
    ['whatsapp', '12345', null],
    ['whatsapp', 'call me', null],
    ['email', ' ana@example.com ', 'ana@example.com'],
    ['email', 'ana@example', null],
    ['email', 'a b@example.com', null],
    ['instagram', '@moreirarttt', 'moreirarttt'],
    ['instagram', 'https://www.instagram.com/moreirarttt/?hl=en', 'moreirarttt'],
    ['instagram', 'not a user', null]
  ];
  for (const [channel, typed, expected] of cases) assert.equal(site.cleanContact(channel, typed), expected, `${channel}: ${typed}`);
});

test('only our own images are accepted', () => {
  const cloud = 'https://res.cloudinary.com/dvimfzimi/image/upload/v1/moreirart/gallery/a.jpg';
  for (const ok of ['assets/gallery/tattoo-1.jpg', cloud]) assert.equal(site.safeImageUrl(ok), ok);
  for (const bad of [null, '', 'javascript:alert(1)', 'assets/gallery/../x.jpg', 'https://example.com/a.jpg', cloud.replace('dvimfzimi', 'other'), cloud + '"onerror=']) {
    assert.equal(site.safeImageUrl(bad), null, String(bad));
  }
  assert.equal(site.sizedImage('assets/gallery/tattoo-1.jpg', 800), 'assets/gallery/w800/tattoo-1.webp');
  assert.equal(site.sizedImage(cloud, 1600), cloud.replace('/upload/', '/upload/f_auto,q_auto,c_limit,w_1600/'));
});

test('every local file the pages ask for exists', () => {
  const wanted = [];
  for (const page of ['index.html', 'book.html', 'thanks.html', 'admin.html', 'privacy.html', '404.html']) {
    for (const [, url] of read(page).matchAll(/\s(?:src|href)="([^"]+)"/g)) {
      if (!/^(https?:|mailto:|#|data:)/.test(url)) wanted.push([page, url.replace(/[?#].*$/, '')]);
    }
    for (const [, list] of read(page).matchAll(/\ssrcset="([^"]+)"/g)) for (const one of list.split(',')) wanted.push([page, one.trim().split(/\s/)[0]]);
    for (const [, file] of read(page).matchAll(/property="og:image" content="https:\/\/moreirart\.com\/([^"]+)"/g)) wanted.push([page, file]);
  }
  for (const icon of JSON.parse(read('admin.webmanifest')).icons) wanted.push(['admin.webmanifest', icon.src]);
  assert.ok(wanted.length > 15, 'the search found too few files');
  for (const [page, file] of wanted) assert.ok(fs.existsSync(path.join(root, file)), `${page} asks for ${file}`);
});

test('the ad page has the same form as the site', () => {
  const part = (page, pattern) => read(page).match(pattern)?.[0];
  const form = /<form class="booking"[\s\S]*?<\/form>/;
  assert.ok(part('index.html', form));
  assert.equal(part('book.html', form), part('index.html', form), 'copy the form from index.html to book.html');
});

test('every gallery photo has its three smaller versions', () => {
  const photos = fs.readdirSync(path.join(root, 'assets/gallery')).filter(f => /\.(jpe?g|png|webp)$/i.test(f));
  assert.ok(photos.length > 0);
  for (const photo of photos) for (const width of [160, 800, 1600]) {
    const small = site.sizedImage(`assets/gallery/${photo}`, width);
    assert.ok(fs.existsSync(path.join(root, small)), `missing ${small}`);
  }
});

/* Every "?v=" in the pages and every version written in the scripts */
function versions(readFile) {
  const found = [];
  for (const page of ['index.html', 'book.html', 'thanks.html', 'admin.html', 'privacy.html', '404.html']) {
    for (const [, file, v] of readFile(page).matchAll(/"((?:js|css)\/[\w.-]+)(?:\?v=(\d+))?"/g)) found.push([`${page} > ${file}`, v]);
  }
  /* head.js is the one that works with any page */
  for (const name of fs.readdirSync(path.join(root, 'js')).filter(f => f !== 'head.js')) {
    found.push([`js/${name}`, readFile(`js/${name}`).match(/^(?:window\.)?checkVersion(?:\?\.)?\('(\d+)'\)/m)?.[1]]);
  }
  return found;
}

test('pages and scripts carry the same version', () => {
  const found = versions(read);
  for (const name of fs.readdirSync(path.join(root, 'js'))) assert.ok(found.some(([where]) => where.endsWith(`> js/${name}`)), `no page loads js/${name}`);
  for (const [where, v] of found) assert.equal(v, found[0][1], `${where} has version ${v}. Run: npm run bump`);
});

test('changed scripts or styles get a new version before they are published', t => {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  let changed, published;
  try {
    changed = git('diff', '--name-only', 'origin/main', '--', 'js', 'css').trim();
    published = git('show', 'origin/main:index.html').match(/js\/config\.js\?v=(\d+)/)?.[1];
  } catch { t.skip('no origin/main to compare with'); return; }
  if (changed) assert.notEqual(versions(read)[0][1], published, `Changed: ${changed.replaceAll('\n', ', ')}. Run: npm run bump`);
});

test('an old page loads again only once', () => {
  const visit = (asked, stored = {}, blocked = false, pathname = '/') => {
    let reloads = 0, stopped = false;
    const storage = { getItem: k => { if (blocked) throw new Error('blocked'); return stored[k] ?? null; }, setItem: (k, v) => { stored[k] = v; } };
    const context = { URL, sessionStorage: storage, location: { pathname, reload: () => { reloads++; } }, document: { currentScript: { src: `https://moreirart.com/js/site.js${asked}` } } };
    vm.createContext(context);
    try { vm.runInContext(`${functionFrom('js/config.js', 'checkVersion')}\ncheckVersion('7')`, context); } catch { stopped = true; }
    /* The next scripts of a page that is on its way out must not run either. */
    if (reloads) assert.throws(() => vm.runInContext("checkVersion('7')", context), /again/);
    return { reloads, stopped };
  };
  const same = { reloads: 0, stopped: false }, again = { reloads: 1, stopped: true };
  assert.deepEqual(visit('?v=7'), same);
  for (const old of ['', '?v=6', '?v=8']) {
    const stored = {};
    assert.deepEqual(visit(old, stored), again, `first visit with "${old}"`);
    assert.deepEqual(visit(old, stored), same, `second visit with "${old}"`);
  }
  assert.deepEqual(visit('?v=6', {}, true), same, 'storage blocked');
  const tab = {};
  assert.deepEqual(visit('?v=6', tab), again);
  assert.deepEqual(visit('?v=6', tab, false, '/admin.html'), again, 'another page in the same tab');
});

test('database calls give up, and send the right request', async () => {
  const run = (fetch, setTimeout) => vm.runInNewContext(`const SUPABASE_URL = 'https://db', SUPABASE_KEY = 'k';
    ${read('js/config.js').match(/^async function fetchJson[\s\S]*?^}[\s\S]*?^}/m)[0]}; askDatabase`, { fetch, setTimeout, clearTimeout, AbortController });
  const calls = [];
  const answer = run(async (url, options) => { calls.push([url, options]); return { ok: true, json: async () => 'fine' }; }, setTimeout);
  assert.equal(await answer('settings?select=value'), 'fine');
  assert.equal(await answer('rpc/x', {}), 'fine');
  assert.equal(calls[0][0], 'https://db/rest/v1/settings?select=value');
  assert.equal(calls[0][1].method, undefined);
  assert.equal(calls[1][1].method, 'POST');
  assert.equal(calls[1][1].body, '{}');
  assert.equal(calls[1][1].headers.apikey, 'k');
  await assert.rejects(run(async () => ({ ok: false, status: 500 }), setTimeout)('x'), /500/);
  const stuck = (url, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('gave up'))));
  await assert.rejects(run(stuck, fn => setTimeout(fn, 5))('x'), /gave up/);
});

test('analytics waits for consent', () => {
  for (const file of fs.readdirSync(path.join(root, 'js')).filter(f => f !== 'consent.js')) {
    assert.ok(!/googletagmanager|facebook/.test(read(`js/${file}`)), `js/${file} loads analytics or the pixel by itself`);
  }
  const start = (saved, leaving = false) => {
    const asked = [], loaded = [], store = saved ? { 'cookie-choice-2': JSON.stringify(saved) } : {};
    const node = () => ({ setAttribute() {}, addEventListener() {}, append() {} });
    const context = {
      leaving, location: { hostname: 'moreirart.com' }, localStorage: { getItem: k => store[k] ?? null, removeItem() {} },
      document: { cookie: '', createElement: node, getElementById: node, head: { append: s => loaded.push(s.src) }, body: { classList: { contains: () => false }, prepend: b => asked.push(b) } }
    };
    context.window = context;
    vm.runInNewContext(read('js/consent.js'), context);
    return [asked.length, loaded.length];
  };
  const day = 24 * 60 * 60 * 1000, ago = days => Date.now() - days * day;
  assert.deepEqual(start(null), [1, 0], 'first visit');
  assert.deepEqual(start({ choice: 'reject', at: ago(1) }), [0, 0], 'rejected');
  assert.deepEqual(start({ choice: 'accept', at: ago(1) }), [0, 2], 'accepted');
  assert.deepEqual(start({ choice: 'stats', at: ago(1) }), [0, 1], 'statistics only');
  assert.deepEqual(start({ choice: 'accept', at: ago(200) }), [1, 0], 'accepted long ago');
  assert.deepEqual(start({ choice: 'yes', at: ago(1) }), [1, 0], 'unknown value');
  assert.deepEqual(start({ choice: 'accept', at: ago(1) }, true), [0, 0], 'password link');
});
