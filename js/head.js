/* Runs before anything else on the public page.
   If Supabase falls back to the Site URL, the password link lands here:
   send it to the admin before analytics can see the token in the address. */
if (/(^#|&)(type=recovery|error_code=)/.test(location.hash)) {
  window.leaving = true;
  location.replace('admin.html' + location.hash);
}

/* Entrance motion: only when wanted, and never at the cost of the content.
   If the page script does not start, everything is shown after 4 seconds. */
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.documentElement.classList.add('motion');
  setTimeout(() => { if (!window.pageStarted) document.documentElement.classList.remove('motion'); }, 4000);
}
