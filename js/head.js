/* Runs before anything else on the public page.
   If Supabase falls back to the Site URL, the password link lands here:
   send it to the admin before analytics can see the token in the address. */
if (/(^#|&)(type=recovery|error_code=)/.test(location.hash)) {
  location.replace('admin.html' + location.hash);
} else {
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  gtag('js', new Date());
  gtag('config', 'G-WR48F3PDGR', { anonymize_ip: true, cookie_flags: 'SameSite=None;Secure' });
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=G-WR48F3PDGR';
  document.head.appendChild(s);
}
