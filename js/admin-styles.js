window.checkVersion?.('14');

/* ── STYLES ──────────────────────────────── */
const styleInputs = [$('style-1'), $('style-2'), $('style-3')];
const typedStyles = () => styleList(styleInputs.map(i => i.value).join('\n')).join('\n');
let savedStyles = '';

function renderStyles() {
  const changed = typedStyles() !== savedStyles;
  $('save-styles').disabled = !changed || !typedStyles();
  $('nav-styles').classList.toggle('unsaved', changed);
}
function fillStyles() {
  const names = styleList(savedStyles);
  styleInputs.forEach((input, i) => { input.value = names[i] || ''; input.disabled = false; });
  renderStyles();
}
async function loadStyles() {
  const rows = await sbReq('settings?key=eq.styles');
  if (!rows.length) throw new Error('The styles are not in the database yet.');
  savedStyles = styleList(rows[0].value).join('\n');
  fillStyles();
}
$('styles-form').addEventListener('input', renderStyles);
$('styles-form').addEventListener('submit', async e => {
  e.preventDefault();
  const value = typedStyles();
  if (!value || value === savedStyles) return;
  await run($('save-styles'), async () => {
    await sbReq('settings?key=eq.styles', { method: 'PATCH', body: JSON.stringify({ value, updated_at: new Date().toISOString() }) });
    savedStyles = value;
    fillStyles();
    toast('Styles saved');
  });
  renderStyles();
});
