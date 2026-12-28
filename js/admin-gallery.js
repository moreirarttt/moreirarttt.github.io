window.checkVersion?.('13');

const CLOUDINARY_NAME = 'dvimfzimi';
const CLOUDINARY_PRESET = 'moreirart';
const MAX_FILE = 10 * 1024 * 1024;
const FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/* ── GALLERY ─────────────────────────────── */
let images = [];
let dragFrom = null, current = null, orderChanged = false;
let galleryReady = false, uploading = false;

async function loadGallery() {
  try {
    images = await sbReq('gallery_images?order=position.asc');
    galleryReady = true;
  } finally { renderGallery(); }
}

function setOrderChanged(on) {
  orderChanged = on;
  $('order-bar').hidden = !on;
  $('nav-gallery').classList.toggle('unsaved', on);
}

function move(from, to) {
  if (from === null || from === to || to < 0 || to >= images.length) return;
  images.splice(to, 0, images.splice(from, 1)[0]);
  setOrderChanged(true);
  renderGallery();
}

function renderGallery() {
  /* Without the list, a new photo would get the wrong place. */
  $('file-input').disabled = uploading || !galleryReady;
  if (!galleryReady) {
    const p = document.createElement('p');
    p.textContent = 'The photos did not load. Check your connection and refresh the page.';
    $('gallery-grid').replaceChildren(p);
    return;
  }
  $('gallery-count').textContent = `${images.length} photo${images.length === 1 ? '' : 's'}.`;
  if (!images.length) {
    const p = document.createElement('p');
    p.textContent = 'No photos yet. While this is empty the site shows its built-in photos.';
    $('gallery-grid').replaceChildren(p);
    return;
  }
  $('gallery-grid').replaceChildren(...images.map((img, i) => {
    const el = document.createElement('button');
    el.className = img.active ? 'item' : 'item off';
    el.draggable = true;
    el.setAttribute('aria-label', `Photo ${i + 1}${img.active ? '' : ', hidden'}`);
    const photo = document.createElement('img');
    photo.alt = '';
    photo.loading = 'lazy';
    const url = safeImageUrl(img.url);
    if (url) setImage(photo, url, 800);
    const num = document.createElement('span');
    num.textContent = i + 1;
    el.append(photo, num);
    if (!img.active) { const tag = document.createElement('em'); tag.textContent = 'Hidden'; el.append(tag); }

    el.addEventListener('click', () => { current = img; renderPhoto(); $('photo').showModal(); });
    el.addEventListener('dragstart', e => { dragFrom = i; el.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
    el.addEventListener('dragend', () => { dragFrom = null; el.classList.remove('drag'); });
    el.addEventListener('dragover', e => { if (dragFrom !== null) { e.preventDefault(); el.classList.add('target'); } });
    el.addEventListener('dragleave', () => el.classList.remove('target'));
    el.addEventListener('drop', e => { if (dragFrom !== null) { e.preventDefault(); el.classList.remove('target'); move(dragFrom, i); } });
    return el;
  }));
}

/* Actions for one photo */
function renderPhoto() {
  const i = images.indexOf(current), url = safeImageUrl(current.url);
  $('photo-title').textContent = `Photo ${i + 1} of ${images.length}`;
  if (url) setImage($('photo-img'), url, 800); else $('photo-img').removeAttribute('src');
  $('photo-prev').disabled = $('photo-first').disabled = i === 0;
  $('photo-next').disabled = i === images.length - 1;
  $('photo-toggle').querySelector('span').textContent = current.active ? 'Hide from the site' : 'Show on the site';
}
function movePhoto(to) { move(images.indexOf(current), to); renderPhoto(); }
$('photo-prev').addEventListener('click', () => movePhoto(images.indexOf(current) - 1));
$('photo-next').addEventListener('click', () => movePhoto(images.indexOf(current) + 1));
$('photo-first').addEventListener('click', () => movePhoto(0));
$('photo-close').addEventListener('click', () => $('photo').close());
$('photo-toggle').addEventListener('click', () => run($('photo-toggle'), async () => {
  const img = current;
  await sbReq(`gallery_images?id=eq.${img.id}`, { method: 'PATCH', body: JSON.stringify({ active: !img.active }) });
  img.active = !img.active;
  renderGallery();
  $('photo').close();
  toast(img.active ? 'Photo is on the site' : 'Photo hidden from the site');
}));
$('photo-delete').addEventListener('click', () => { $('photo').close(); $('del').showModal(); });
$('del-cancel').addEventListener('click', () => $('del').close());
$('del-confirm').addEventListener('click', () => run($('del-confirm'), async () => {
  /* Removes the database row. The original file stays in Cloudinary. */
  await sbReq(`gallery_images?id=eq.${current.id}`, { method: 'DELETE' });
  images = images.filter(x => x !== current);
  $('del').close(); renderGallery(); toast('Photo deleted');
}));
$('undo-order').addEventListener('click', () => run($('undo-order'), async () => { await loadGallery(); setOrderChanged(false); toast('Back to the saved order'); }));
/* Only the photos that moved are saved. If some fail, Save again sends just those. */
$('save-order').addEventListener('click', () => run($('save-order'), async () => {
  const results = await Promise.allSettled(images.map(async (img, i) => {
    if (img.position === i) return;
    await sbReq(`gallery_images?id=eq.${img.id}`, { method: 'PATCH', body: JSON.stringify({ position: i }) });
    img.position = i;
  }));
  const failed = results.find(r => r.status === 'rejected');
  if (failed) throw new Error(`Order not fully saved, tap Save again. ${failed.reason.message}`);
  setOrderChanged(false);
  toast('Order saved');
}));

/* ── UPLOAD ──────────────────────────────── */
$('file-input').addEventListener('change', async e => {
  const files = [...e.target.files];
  e.target.value = '';
  await handleFiles(files);
});
/* On a computer, files can be dropped anywhere on the gallery. */
const zone = $('tab-gallery');
const hasFiles = e => dragFrom === null && [...(e.dataTransfer?.types || [])].includes('Files');
zone.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); zone.classList.add('dropping'); } });
zone.addEventListener('dragleave', e => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('dropping'); });
zone.addEventListener('drop', e => {
  zone.classList.remove('dropping');
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (!$('file-input').disabled) handleFiles([...e.dataTransfer.files]);
});

async function handleFiles(files) {
  if (!files.length) return;
  const problems = [];
  let saved = 0;
  uploading = true;
  $('file-input').disabled = true;
  $('upload-progress').hidden = false;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    $('progress-label').textContent = `Uploading ${i + 1} of ${files.length}: ${file.name}`;
    $('progress-bar').value = i / files.length * 100;
    try {
      if (!FILE_TYPES.includes(file.type)) throw new Error('only JPG, PNG or WEBP');
      if (file.size > MAX_FILE) throw new Error('larger than 10 MB');
      const fd = new FormData();
      fd.append('file', file);
      fd.append('upload_preset', CLOUDINARY_PRESET);
      fd.append('folder', 'moreirart/gallery');
      const res = await fetchWithin(180, `https://api.cloudinary.com/v1_1/${CLOUDINARY_NAME}/image/upload`, { method: 'POST', body: fd });
      const up = await res.json();
      if (!res.ok || up.error) throw new Error(up.error?.message || 'upload refused');
      if (!safeImageUrl(up.secure_url)) throw new Error('unexpected image address');
      const position = images.reduce((max, x) => Math.max(max, x.position + 1), 0);
      const [row] = await sbReq('gallery_images', {
        method: 'POST',
        body: JSON.stringify({ cloudinary_id: up.public_id, url: up.secure_url, position, active: true })
      });
      images.push(row); saved++;
    } catch (err) { problems.push(`${file.name}: ${err.name === 'AbortError' ? 'took too long' : err.message}`); }
  }
  uploading = false;
  $('progress-bar').value = 100;
  $('progress-label').textContent = [`${saved} of ${files.length} uploaded.`, ...problems].join(' ');
  if (!problems.length) setTimeout(() => { $('upload-progress').hidden = true; }, 2000);
  renderGallery();
  toast(problems.length ? 'Some photos were not uploaded' : `${saved} photo${saved === 1 ? '' : 's'} added`, problems.length > 0);
}
