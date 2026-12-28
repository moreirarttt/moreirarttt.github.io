/* Run with: npm test. Uses only what comes with Node, and never touches the network. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

/* The site uses plain scripts, not modules. config.js runs whole; from the files
   that need a page, only the named function is taken. */
function functionFrom(file, name) {
  const found = read(file).match(new RegExp(`^function ${name}\\([\\s\\S]*?^}`, 'm'));
  assert.ok(found, `${name} is not in ${file}`);
  return found[0];
}
const names = ['isoDate', 'ordinal', 'bookingText', 'safeImageUrl', 'sizedImage', 'cleanContact', 'buildWhatsAppUrl'];
const site = vm.runInNewContext([
  read('js/config.js'),
  functionFrom('js/booking.js', 'cleanContact'),
  functionFrom('js/site.js', 'buildWhatsAppUrl'),
  `({ ${names.join(', ')} })`
].join('\n'), { URLSearchParams });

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
  for (const page of ['index.html', 'admin.html']) {
    for (const [, url] of read(page).matchAll(/\s(?:src|href|srcset)="([^"]+)"/g)) {
      if (!/^(https?:|mailto:|#|data:)/.test(url)) wanted.push([page, url.replace(/[?#].*$/, '')]);
    }
  }
  for (const icon of JSON.parse(read('admin.webmanifest')).icons) wanted.push(['admin.webmanifest', icon.src]);
  assert.ok(wanted.length > 15, 'the search found too few files');
  for (const [page, file] of wanted) assert.ok(fs.existsSync(path.join(root, file)), `${page} asks for ${file}`);
});

test('every gallery photo has its two smaller versions', () => {
  const photos = fs.readdirSync(path.join(root, 'assets/gallery')).filter(f => /\.(jpe?g|png|webp)$/i.test(f));
  assert.ok(photos.length > 0);
  for (const photo of photos) for (const width of [800, 1600]) {
    const small = site.sizedImage(`assets/gallery/${photo}`, width);
    assert.ok(fs.existsSync(path.join(root, small)), `missing ${small}`);
  }
});
