window.checkVersion?.('15');

/* Curved gallery wall: endless loop, drag with inertia, keyboard, slow drift, and a full-size viewer with zoom. */
function initGallery(urls) {
  const $ = id => document.getElementById(id);
  const wall = $('wall');
  const n = urls.length;
  const scrub = $('wall-scrub');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mod = (a, b) => ((a % b) + b) % b;
  const label = i => `Tattoo ${i + 1} of ${n}`;
  if (!n) return;

  /* A short gallery is repeated so the loop never shows a gap. */
  const copies = Math.max(1, Math.ceil(9 / n));
  const total = n * copies;
  const cards = [];
  for (let k = 0; k < total; k++) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card';
    card.tabIndex = -1;
    card.setAttribute('aria-label', `Open ${label(k % n).toLowerCase()}`);
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    card.appendChild(img);
    wall.appendChild(card);
    cards.push({ card, img, loaded: false });
  }

  let pos = 0, vel = 0, target = null;      /* position in cards */
  let dragging = false, moved = 0, lastX = 0, lastT = 0;
  let playing = !reduced.matches, hover = false, visible = false, near = false;
  let unfold = document.documentElement.classList.contains('motion') ? 0 : 1, unfolding = false;
  let settle = 0, step = 1, frame = 0, prevT = 0, shown = -1;

  function measure() { step = cards[0].card.offsetWidth * 1.06; draw(); }

  function draw() {
    const half = total / 2;
    const fan = 1 - Math.pow(1 - unfold, 4);   /* 0: a stack of prints, 1: the open wall */
    for (let k = 0; k < total; k++) {
      const { card, img } = cards[k];
      const d = mod(k - pos + half, total) - half;
      const a = Math.abs(d);
      if (a > 4.2) { card.style.visibility = 'hidden'; continue; }
      if (near && !cards[k].loaded) {
        cards[k].loaded = true;
        img.addEventListener('load', () => img.classList.add('ready'), { once: true });
        setImage(img, urls[k % n], 800);
      }
      /* Concave wall: side pieces turn towards the viewer and come forward. */
      const turn = Math.max(-62, Math.min(62, d * -17)) * fan;
      const x = Math.sin(d * 0.3) / 0.3 * step * fan;
      const z = (1 - Math.cos(d * 0.3)) / 0.3 * step * 0.9 * fan - 60 - a * 26 * (1 - fan);
      card.style.visibility = 'visible';
      card.style.transform = `translate3d(calc(-50% + ${x.toFixed(1)}px), 0, ${z.toFixed(1)}px) rotateY(${turn.toFixed(2)}deg) rotateZ(${(d * 2.2 * (1 - fan)).toFixed(2)}deg)`;
      card.style.setProperty('--shade', Math.min(0.55, a * 0.2).toFixed(2));
      img.style.transform = `translateX(${(d * -3).toFixed(2)}%)`;
      card.style.zIndex = String(100 - Math.round(a * 10));
    }
    const i = mod(Math.round(pos), n);
    if (i !== shown) {
      shown = i;
      $('wall-count').textContent = `${i + 1} of ${n}`;
      if (target === null || document.activeElement !== scrub) scrub.value = i + 1;
    }
  }

  const drifting = () => playing && unfold === 1 && !hover && !wall.matches(':focus-visible');
  const moving = () => dragging || target !== null || Math.abs(vel) > 0.0015 || (unfolding && unfold < 1) || drifting();

  function tick(t) {
    const dt = Math.min(48, Math.max(0, t - prevT)) / 16.67;
    prevT = t;
    if (unfolding && unfold < 1) unfold = Math.min(1, unfold + dt * 16.67 / 1500);
    if (!dragging) {
      if (target !== null) {
        const gap = target - pos;
        pos += gap * (reduced.matches ? 1 : 1 - Math.pow(0.86, dt));
        if (Math.abs(gap) < 0.002) { pos = target; target = null; }
      } else if (Math.abs(vel) > 0.0015) {
        pos += vel * dt;
        vel *= Math.pow(0.94, dt);
        if (Math.abs(vel) <= 0.0015) { vel = 0; target = Math.round(pos); }
      } else if (drifting()) {
        pos += 0.0022 * dt;
      }
    }
    draw();
    frame = moving() && visible && !document.hidden && !viewer.open ? requestAnimationFrame(tick) : 0;
  }
  /* The loop stops by itself when nothing moves. Whatever starts a movement calls this. */
  function wake() { if (!frame && visible && !document.hidden) { prevT = performance.now(); frame = requestAnimationFrame(tick); } }

  function go(dir) { vel = 0; target = Math.round(target ?? pos) + dir; wake(); }
  function setPlaying(on) { playing = on; $('wall-play').setAttribute('aria-label', on ? 'Pause' : 'Play'); $('wall-play').classList.toggle('paused', !on); }

  /* Drag */
  wall.addEventListener('pointerdown', e => {
    if (e.button) return;
    dragging = true; moved = 0; vel = 0; target = null;
    lastX = e.clientX; lastT = e.timeStamp;
    wake();
  });
  window.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dt = Math.max(1, e.timeStamp - lastT);
    moved += Math.abs(dx);
    if (moved > 6) wall.classList.add('dragging');
    pos -= dx / step;
    vel = vel * 0.6 + (-dx / step / dt * 16.67) * 0.4;
    lastX = e.clientX; lastT = e.timeStamp;
  });
  function release(e) {
    if (!dragging) return;
    dragging = false;
    wall.classList.remove('dragging');
    if (e.timeStamp - lastT > 90) vel = 0;
    vel = Math.max(-0.16, Math.min(0.16, vel));
    if (moved > 6) {
      if (Math.abs(vel) <= 0.0015) target = Math.round(pos);
      track('gallery_interaction', 'engagement', 'gallery_view');
    }
    wake();
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);

  /* Trackpad sideways scroll */
  wall.addEventListener('wheel', e => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    target = null; vel = 0; pos += e.deltaX / step;
    wake();
    clearTimeout(settle);
    settle = setTimeout(() => { if (!dragging && target === null) { target = Math.round(pos); wake(); } }, 140);
  }, { passive: false });

  wall.addEventListener('pointerenter', e => { hover = e.pointerType === 'mouse'; });
  wall.addEventListener('pointerleave', () => { hover = false; wake(); });
  wall.addEventListener('blur', wake);
  wall.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    if (e.key === 'Enter' && e.target === wall) openViewer(Math.round(pos));
  });
  wall.addEventListener('click', e => {
    const k = cards.findIndex(c => c.card === e.target.closest('.card'));
    if (k >= 0 && (moved <= 6 || !e.detail)) openViewer(k);   /* detail 0: a screen reader, not the end of a drag */
  });
  $('wall-prev').addEventListener('click', () => go(-1));
  $('wall-next').addEventListener('click', () => go(1));
  scrub.max = n;
  scrub.addEventListener('input', () => {
    const here = Math.round(pos);
    vel = 0; target = here + (scrub.value - 1) - mod(here, n);
    wake();
  });
  $('wall-play').addEventListener('click', () => { setPlaying(!playing); wake(); });
  setPlaying(playing);

  /* The photos are only downloaded when the visitor gets close to the wall. */
  const approach = new IntersectionObserver(([e]) => { if (e.isIntersecting) { near = true; approach.disconnect(); draw(); } }, { rootMargin: '400px' });
  approach.observe(wall);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }, { rootMargin: '200px' }).observe(wall);
  const opener = new IntersectionObserver(([e]) => { if (e.isIntersecting) { unfolding = true; opener.disconnect(); wake(); } }, { threshold: 0.35 });
  opener.observe(wall);
  document.addEventListener('visibilitychange', wake);
  new ResizeObserver(measure).observe(wall);

  /* ── Full-size viewer ── */
  const viewer = $('viewer'), stage = $('viewer-stage'), big = $('viewer-img');
  let at = 0, scale = 1, tx = 0, ty = 0;
  const pointers = new Map();
  let pinch = 0, panned = 0, startX = 0;

  function paint() {
    const w = stage.clientWidth, h = stage.clientHeight;
    const mx = w * (scale - 1) / 2, my = h * (scale - 1) / 2;
    tx = Math.max(-mx, Math.min(mx, tx));
    ty = Math.max(-my, Math.min(my, ty));
    big.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    stage.classList.toggle('zoomed', scale > 1);
    $('viewer-zoom').setAttribute('aria-label', scale > 1 ? 'Zoom out' : 'Zoom in');
    $('viewer-zoom').classList.toggle('out', scale > 1);
  }
  function zoomTo(s, cx, cy) {
    const next = Math.max(1, Math.min(4, s));
    if (cx !== undefined) {
      const r = stage.getBoundingClientRect();
      const ox = cx - r.left - r.width / 2, oy = cy - r.top - r.height / 2;
      tx = ox - (ox - tx) * next / scale;
      ty = oy - (oy - ty) * next / scale;
    }
    scale = next;
    paint();
  }
  const thumbs = urls.map((url, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', label(i));
    b.addEventListener('click', () => show(i));
    const img = document.createElement('img');
    img.alt = '';
    b.appendChild(img);
    $('viewer-thumbs').appendChild(b);
    return { b, img };
  });
  function show(next, from = 0) {
    at = mod(next, n);
    big.style.translate = '';
    if (from && !reduced.matches) big.animate([{ translate: `${from * 56}px 0`, opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    thumbs.forEach(({ b, img }, k) => {
      if (!img.src) setImage(img, urls[k], 160);
      if (k === at) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    const strip = $('viewer-thumbs'), b = thumbs[at].b;
    strip.scrollLeft = b.offsetLeft - strip.clientWidth / 2 + b.offsetWidth / 2;
    scale = 1; tx = ty = 0;
    big.alt = label(at);
    const i = at, large = new Image();
    setImage(big, urls[i], 800);
    large.onload = () => { if (at === i) { big.onerror = null; big.src = large.src; } };
    large.src = sizedImage(urls[i], 1600);
    for (const side of [i - 1, i + 1]) setImage(new Image(), urls[mod(side, n)], 800);   /* ready for the next tap */
    $('viewer-count').textContent = `${at + 1} of ${n}`;
    paint();
  }
  /* The piece grows from its place on the wall, where the browser supports it. */
  function morph(card, change) {
    if (!document.startViewTransition || reduced.matches) { change(); return; }
    const opening = !viewer.open;
    (opening ? card : big).style.viewTransitionName = 'piece';
    const vt = document.startViewTransition(() => {
      change();
      (opening ? card : big).style.viewTransitionName = '';
      (opening ? big : card).style.viewTransitionName = 'piece';
    });
    vt.finished.finally(() => { card.style.viewTransitionName = ''; big.style.viewTransitionName = ''; });
  }
  function openViewer(k) {
    k = mod(k, total);
    vel = 0; target = null;
    morph(cards[k].card, () => {
      show(k % n);
      viewer.showModal();
      document.documentElement.style.overflow = 'hidden';
    });
  }
  function closeViewer() {
    const here = Math.round(pos);
    const k = mod(here + mod(at - mod(here, n) + n / 2, n) - n / 2, total);
    const nearest = Math.round(k);
    pos = nearest; target = null; draw();
    morph(cards[mod(nearest, total)].card, () => { viewer.close(); });
  }
  viewer.addEventListener('close', () => { document.documentElement.style.overflow = ''; pointers.clear(); wake(); });
  viewer.addEventListener('cancel', e => { e.preventDefault(); closeViewer(); });
  $('viewer-close').addEventListener('click', closeViewer);
  $('viewer-prev').addEventListener('click', () => show(at - 1, -1));
  $('viewer-next').addEventListener('click', () => show(at + 1, 1));
  $('viewer-zoom').addEventListener('click', () => { if (scale > 1) { tx = ty = 0; zoomTo(1); } else zoomTo(2.5); });
  viewer.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') show(at + 1, 1);
    if (e.key === 'ArrowLeft') show(at - 1, -1);
  });

  stage.addEventListener('dblclick', e => { if (scale > 1) { tx = ty = 0; zoomTo(1); } else zoomTo(2.5, e.clientX, e.clientY); });
  stage.addEventListener('wheel', e => { e.preventDefault(); zoomTo(scale * Math.exp(-e.deltaY * 0.004), e.clientX, e.clientY); }, { passive: false });
  stage.addEventListener('pointerdown', e => {
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    if (pointers.size === 1) { startX = e.clientX; panned = 0; }
    pinch = 0;
  });
  stage.addEventListener('pointermove', e => {
    const old = pointers.get(e.pointerId);
    if (!old) return;
    pointers.set(e.pointerId, e);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (pinch) zoomTo(scale * dist / pinch, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      pinch = dist; panned = 0; startX = NaN;
    } else if (scale > 1) {
      tx += e.clientX - old.clientX; ty += e.clientY - old.clientY; paint();
    } else {
      panned = e.clientX - startX || 0;
      big.style.translate = `${panned}px 0`;   /* the photo follows the finger */
    }
  });
  function lift(e) {
    if (!pointers.delete(e.pointerId)) return;
    pinch = 0;
    if (!pointers.size && scale === 1 && Math.abs(panned) > 60) show(at + (panned < 0 ? 1 : -1), panned < 0 ? 1 : -1);
    else if (big.style.translate) {
      const back = big.style.translate;
      big.style.translate = '';
      if (!reduced.matches) big.animate([{ translate: back }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    }
    panned = 0;
  }
  stage.addEventListener('pointerup', lift);
  stage.addEventListener('pointercancel', lift);

  measure();
}
