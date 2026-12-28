window.checkVersion?.('11');

/* Page for ads (book.html): only the form, with this month's and next month's open dates.
   If they do not load, the form simply skips the date step. */
(async () => {
  const now = new Date(), end = new Date(now.getFullYear(), now.getMonth() + 2, 0);
  try { fillBookingDays(await askDatabase(`availability?select=date&date=gte.${isoDate(now)}&date=lte.${isoDate(end)}&order=date.asc`)); } catch { /* no date step */ }
})();
window.pageStarted = true;
