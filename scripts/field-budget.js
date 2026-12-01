// npm run budget: checks the field app's first-load weight against its 1 MB budget.
//
// Requests /field from the RUNNING app, then every asset the page references (stylesheets,
// scripts, manifest, favicon, images) and every url() inside those stylesheets, and adds up
// the bytes actually transferred. It asks for gzip/br and counts the compressed bytes on
// the wire (no decompression), because that is what a phone on slow 3G downloads.
// Manifest icons are listed but not counted: the browser fetches them at install, not on
// first load. Exits non-zero above the budget so it can gate a deploy.
//
// Usage: npm run budget            (defaults to http://localhost:PORT)
//        BUDGET_URL=https://example.org npm run budget
const http = require('http');
const https = require('https');

const BUDGET = 1000000;
const base = new URL(process.env.BUDGET_URL || `http://localhost:${process.env.PORT || 3000}`);

// Raw GET: returns transferred bytes and the (decoded only if needed) text.
function get(url) {
  const lib = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    lib.get(url, { headers: { 'Accept-Encoding': 'br, gzip' } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        const encoding = res.headers['content-encoding'] || 'none';
        const zlib = require('zlib');
        let body = raw;
        if (encoding === 'gzip') body = zlib.gunzipSync(raw);
        if (encoding === 'br') body = zlib.brotliDecompressSync(raw);
        resolve({ status: res.statusCode, bytes: raw.length, encoding, type: res.headers['content-type'] || '', text: body.toString('utf8') });
      });
    }).on('error', reject);
  });
}

// Attribute values for tags that cause a download on first load.
function htmlRefs(html) {
  const refs = [];
  const re = /<(link|script|img)\b[^>]*?\b(href|src)="([^"]+)"[^>]*>/gi;
  for (const m of html.matchAll(re)) {
    const tag = m[0];
    // Preconnect/dns-prefetch hints download nothing themselves.
    if (/rel="(preconnect|dns-prefetch)"/.test(tag)) continue;
    refs.push(m[3]);
  }
  return refs;
}

const cssRefs = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]);

async function main() {
  const page = new URL('/field', base);
  const rows = [];
  const html = await get(page);
  if (html.status !== 200) throw new Error(`/field returned ${html.status}; is the app running at ${base.origin}?`);
  rows.push({ path: '/field', ...html });

  const queue = htmlRefs(html.text).map((r) => new URL(r, page));
  const seen = new Set([page.href]);
  let manifest = null;

  while (queue.length) {
    const url = queue.shift();
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    if (url.origin !== base.origin) {
      rows.push({ path: url.href, status: 'THIRD-PARTY', bytes: 0, encoding: '-' });
      continue;
    }
    const res = await get(url);
    rows.push({ path: url.pathname, ...res });
    if (/text\/css/.test(res.type)) cssRefs(res.text).forEach((r) => queue.push(new URL(r, url)));
    if (/manifest/.test(res.type)) manifest = { url, json: JSON.parse(res.text) };
  }

  const total = rows.reduce((sum, r) => sum + r.bytes, 0);
  console.log(`Field app first load from ${base.origin}\n`);
  console.log('Status  Encoding  Bytes      Path');
  for (const r of rows) console.log(`${String(r.status).padEnd(7)} ${String(r.encoding).padEnd(9)} ${String(r.bytes).padStart(9)}  ${r.path}`);
  console.log(`\nTotal transferred: ${total.toLocaleString('en')} bytes (budget ${BUDGET.toLocaleString('en')})`);

  if (manifest) {
    console.log('\nInstall-time only (not counted):');
    for (const icon of manifest.json.icons || []) {
      const res = await get(new URL(icon.src, manifest.url));
      console.log(`${String(res.status).padEnd(7)} ${String(res.encoding).padEnd(9)} ${String(res.bytes).padStart(9)}  ${icon.src}`);
    }
  }

  const thirdParty = rows.filter((r) => r.status === 'THIRD-PARTY');
  if (thirdParty.length) {
    console.error(`\nFAIL: ${thirdParty.length} third-party asset(s); the field app must load only from its own host.`);
    process.exit(1);
  }
  if (total > BUDGET) {
    console.error('\nFAIL: over the 1 MB field budget.');
    process.exit(1);
  }
  console.log('\nPASS');
}

main().catch((err) => {
  console.error('[budget]', err.message);
  process.exit(1);
});
