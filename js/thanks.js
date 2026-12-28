window.checkVersion?.('13');

/* Confirmation after the booking form. booking.js leaves the request in this tab.
   Without it (blocked storage, or the address opened directly) the general text stays. */
(() => {
  let sent;
  try { sent = JSON.parse(sessionStorage.getItem('sent-request')); } catch { /* general text */ }
  if (!sent) return;
  const put = (id, text) => { document.getElementById(id).textContent = text; };
  const where = { whatsapp: 'on WhatsApp', email: 'by email', instagram: 'on Instagram' }[sent.p_channel];
  const contact = (sent.p_channel === 'instagram' ? '@' : '') + sent.p_contact;
  const day = sent.p_day && dayName(sent.p_day);
  const size = BOOKING_SIZES[sent.p_size] + (sent.p_cover_up ? ', covers an old tattoo' : '');

  put('thanks-title', `Got it, ${sent.p_name.split(/\s/)[0]}.`);
  put('thanks-got', 'Your request is with me.');
  put('thanks-reply', `I will reply ${where} to ${contact}.`);
  put('thanks-date', day ? `You asked for ${day}. It is only booked once I confirm.` : 'We choose the date together. Nothing is booked until I confirm.');
  document.getElementById('thanks-facts').replaceChildren(...[
    ['Idea', sent.p_idea], ['Where', sent.p_placement], ['Size', size], ['Date', day]
  ].filter(([, value]) => value).map(([label, value]) => {
    const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label; dd.textContent = value;
    row.append(dt, dd);
    return row;
  }));
  document.getElementById('thanks-facts').hidden = false;
  document.getElementById('thanks-wa').href = buildWhatsAppUrl(WA_NUMBER, [
    `Hi Thiago! I'm ${sent.p_name}. I just sent a request on your site.`, '',
    `Idea: ${sent.p_idea}`, `Where: ${sent.p_placement}`, `Size: ${size}`, ...(day ? [`When: ${day}`] : [])
  ].join('\n'));
  if (sent.p_from_ad) document.getElementById('thanks-again').href = 'book.html';
})();
