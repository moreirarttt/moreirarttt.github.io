/* Run with: npm run bump. Raises the version of the scripts and styles, so nobody gets
   a mix of old and new files from the cache. See checkVersion in js/config.js. */
const fs = require('node:fs');
const path = require('node:path');

const files = ['index.html', 'admin.html', 'js/config.js', 'js/gallery.js', 'js/booking.js', 'js/site.js', 'js/admin.js'].map(f => path.join(__dirname, f));
const next = Number(fs.readFileSync(files[0], 'utf8').match(/js\/config\.js\?v=(\d+)/)[1]) + 1;
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, text
    .replace(/("(?:js|css)\/[\w.-]+\?v=)\d+"/g, `$1${next}"`)
    .replace(/^((?:window\.)?checkVersion(?:\?\.)?\(')\d+'/m, `$1${next}'`));
}
console.log(`Version ${next}`);
