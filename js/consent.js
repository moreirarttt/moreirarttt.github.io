window.checkVersion?.('9');

/* Cookies: nothing from Google Analytics is loaded or stored until the visitor accepts.
   The choice is asked again after 6 months, and "Cookie choices" in the footer changes it. */
(() => {
  const GA = 'G-WR48F3PDGR';
  const KEY = 'cookie-choice';
  const SIX_MONTHS = 183 * 24 * 60 * 60;
  let box = null, loaded = false;

  function savedChoice() {
    try {
      const { choice, at } = JSON.parse(localStorage.getItem(KEY)) || {};
      const age = Date.now() - at;
      return ['accept', 'reject'].includes(choice) && age >= 0 && age < SIX_MONTHS * 1000 ? choice : null;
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

  /* Also removes the cookies of visitors from before this question existed. */
  function stopAnalytics() {
    window[`ga-disable-${GA}`] = true;
    for (const name of document.cookie.split(';').map(c => c.split('=')[0].trim()).filter(n => /^_ga(_|$)/.test(n))) {
      for (const domain of ['', `; domain=.${location.hostname}`]) document.cookie = `${name}=; max-age=0; path=/${domain}`;
    }
  }

  function choose(choice) {
    try { localStorage.setItem(KEY, JSON.stringify({ choice, at: Date.now() })); } catch { /* it is asked again next time */ }
    if (choice === 'accept') startAnalytics(); else stopAnalytics();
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
      text.append('Can I use Google Analytics cookies to see how the site is used? The site works the same if you say no. ', more);
      for (const [choice, label] of [['reject', 'Reject'], ['accept', 'Accept']]) {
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
  if (choice === 'accept') startAnalytics(); else stopAnalytics();
  if (!choice) ask();
})();
