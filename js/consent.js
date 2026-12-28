window.checkVersion?.('12');

/* Cookies: nothing from Google Analytics or the Meta Pixel is loaded or stored until the visitor accepts.
   Statistics (Google) and ads (Meta) are separate purposes, so statistics can be accepted alone.
   The choice is asked again after 6 months, and "Cookie choices" in the footer changes it. */
(() => {
  const GA = 'G-WR48F3PDGR';
  const PIXEL = '1035238526057652';
  const KEY = 'cookie-choice-2';   /* a new name asks again: the first question did not mention ads */
  const SIX_MONTHS = 183 * 24 * 60 * 60;
  let box = null, loaded = false, pixelLoaded = false;

  function savedChoice() {
    try {
      const { choice, at } = JSON.parse(localStorage.getItem(KEY)) || {};
      const age = Date.now() - at;
      return ['accept', 'stats', 'reject'].includes(choice) && age >= 0 && age < SIX_MONTHS * 1000 ? choice : null;
    } catch { return null; }
  }

  function startAnalytics() {
    window[`ga-disable-${GA}`] = false;
    if (loaded) return;
    loaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    gtag('js', new Date());
    gtag('config', GA, { cookie_expires: SIX_MONTHS, allow_google_signals: false, allow_ad_personalization_signals: false });
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${GA}`;
    document.head.append(s);
  }

  function clearCookies(pattern) {
    for (const name of document.cookie.split(';').map(c => c.split('=')[0].trim()).filter(n => pattern.test(n))) {
      for (const domain of ['', `; domain=.${location.hostname}`]) document.cookie = `${name}=; max-age=0; path=/${domain}`;
    }
  }

  /* Also removes the cookies of visitors from before this question existed. */
  function stopAnalytics() {
    window[`ga-disable-${GA}`] = true;
    clearCookies(/^_ga(_|$)/);
  }

  /* Only page views and sent requests. autoConfig off: the pixel must not watch buttons and forms by itself. */
  function startPixel() {
    if (pixelLoaded) fbq('consent', 'grant');
    else {
      pixelLoaded = true;
      const fbq = window.fbq = window._fbq = function () { if (fbq.callMethod) fbq.callMethod(...arguments); else fbq.queue.push(arguments); };
      fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0'; fbq.queue = [];
      fbq('set', 'autoConfig', false, PIXEL);
      fbq('init', PIXEL);
      fbq('track', 'PageView');
      const s = document.createElement('script');
      s.async = true;
      s.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.append(s);
    }
    countLead();
  }

  /* On the confirmation page, each request counts once, even after a refresh. No personal details are sent. */
  function countLead() {
    if (!document.getElementById('thanks-title')) return;
    try {
      const sent = JSON.parse(sessionStorage.getItem('sent-request'));
      if (!sent || sent.counted) return;
      sessionStorage.setItem('sent-request', JSON.stringify({ ...sent, counted: true }));
      fbq('track', 'Lead', { content_name: sent.p_from_ad ? 'ad_form' : 'site_form' });
    } catch { /* not counted */ }
  }

  function stopPixel() {
    if (pixelLoaded) fbq('consent', 'revoke');
    clearCookies(/^_fb[pc]$/);
    try { ['lastExternalReferrer', 'lastExternalReferrerTime'].forEach(k => localStorage.removeItem(k)); } catch { /* nothing stored */ }
  }

  function apply(choice) {
    if (choice === 'accept' || choice === 'stats') startAnalytics(); else stopAnalytics();
    if (choice === 'accept') startPixel(); else stopPixel();
  }

  function choose(choice) {
    try { localStorage.setItem(KEY, JSON.stringify({ choice, at: Date.now() })); } catch { /* it is asked again next time */ }
    apply(choice);
    box.remove();
  }

  function ask() {
    if (!box) {
      box = document.createElement('section');
      box.className = 'cookies';
      box.tabIndex = -1;
      box.setAttribute('aria-label', 'Cookies');
      const text = document.createElement('p'), more = document.createElement('a'), buttons = document.createElement('div');
      more.href = 'privacy.html#cookies';
      more.textContent = 'Read more';
      text.append('Can I use cookies from Google, to see how the site is used, and from Meta, to measure and improve my ads? The site works the same if you say no. ', more);
      for (const [choice, label] of [['reject', 'Reject'], ['stats', 'Statistics only'], ['accept', 'Accept all']]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'button outline';
        b.textContent = label;
        b.addEventListener('click', () => choose(choice));
        buttons.append(b);
      }
      box.append(text, buttons);
    }
    /* On the ad and confirmation pages it goes below the form, so it never covers the button. */
    if (document.body.classList.contains('single')) document.body.append(box); else document.body.prepend(box);
  }

  document.getElementById('cookie-choices').addEventListener('click', () => { ask(); box.focus(); });
  if (window.leaving) return;   /* on the way to the admin with a password link */
  const choice = savedChoice();
  apply(choice);
  try { localStorage.removeItem('cookie-choice'); } catch { /* nothing stored */ }
  if (!choice) ask();
})();
