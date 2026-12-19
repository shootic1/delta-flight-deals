/*
 * Builds the finished website into the "dist" folder.
 * Vercel runs this automatically on every push. To run it yourself: node build.js
 * It needs nothing installed apart from Node.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'dist');
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
const fail = (msg) => { console.error('\nBuild stopped: ' + msg + '\n'); process.exit(1); };

// ---- settings ---------------------------------------------------------------
let cfg;
try { cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8')); }
catch (e) { fail('site.config.json is not valid JSON (' + e.message + '). Check for a missing comma or quote.'); }

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
if (!String(cfg.brand || '').trim()) fail('"brand" is empty in site.config.json.');
if (String(cfg.phone || '').replace(/\D/g, '').length < 10) fail('"phone" needs a full 10-digit number, for example (888) 910-0597.');
if (!/^https:\/\//.test(String(cfg.resultsSite || ''))) fail('"resultsSite" must start with https://');
let canonicalOrigin;
try {
  const publicUrl = new URL(String(cfg.siteUrl || ''));
  if (publicUrl.protocol !== 'https:' || publicUrl.pathname !== '/' || publicUrl.search || publicUrl.hash) throw new Error('invalid origin');
  canonicalOrigin = publicUrl.origin;
} catch (e) {
  fail('"siteUrl" must be an HTTPS origin without a path, query or fragment.');
}
const deals = cfg.deals || {};
const fares = Array.isArray(deals.fares) ? deals.fares : [];
if (fares.length) {
  if (!isDate(deals.found) || !isDate(deals.depart) || !isDate(deals['return'])) fail('"deals" needs "found", "depart" and "return" dates written as YYYY-MM-DD.');
  if (deals['return'] < deals.depart) fail('"deals.return" is before "deals.depart".');
}

const airline = cfg.airline || {};
if (!String(cfg.legalName || '').trim()) fail('"legalName" is empty in site.config.json. The page needs to say who operates it.');
if (!String(airline.name || '').trim() || !String(airline.website || '').trim()) fail('"airline" needs a "name" and a "website", for example "Delta Air Lines" and "delta.com".');
let airportDb;
try { airportDb = JSON.parse(fs.readFileSync(path.join(SRC, 'airports.json'), 'utf8')); }
catch (e) { fail('src/airports.json is not valid JSON (' + e.message + '). Run python3 scripts/update-airports.py.'); }
const airportData = Array.isArray(airportDb.airports) ? airportDb.airports : [];
if (!airportData.length || airportDb.airportCount !== airportData.length) fail('src/airports.json has no valid airport list or its airportCount is out of date.');
const airportCodes = new Set();
airportData.forEach((a) => {
  if (!Array.isArray(a) || a.length < 5 || !/^[A-Z]{3}$/.test(String(a[0] || '')) || !String(a[1] || '').trim() || !String(a[3] || '').trim()) fail('src/airports.json has an invalid airport record.');
  if (airportCodes.has(a[0])) fail('src/airports.json contains duplicate IATA code ' + a[0] + '.');
  airportCodes.add(a[0]);
});
const destinations = Array.isArray(cfg.destinations) ? cfg.destinations : [];
if ('callToBookOnPhonesAndTablets' in cfg && typeof cfg.callToBookOnPhonesAndTablets !== 'boolean') fail('"callToBookOnPhonesAndTablets" must be true or false, without quotes.');
destinations.forEach((d) => {
  if (!d.image || !fs.existsSync(path.join(SRC, 'images', d.image))) fail('Destination ' + d.city + ' points to a picture that is not in src/images: ' + d.image);
});

// ---- colour theme ------------------------------------------------------------
// "navy" is the look the source files are written in. Any other theme is a list of colour swaps in src/themes.
const themeName = String(cfg.theme || 'navy').trim().toLowerCase();
let themeColors = {}, themeText = {};
if (themeName !== 'navy') {
  const themeFile = path.join(SRC, 'themes', themeName + '.json');
  const known = ['navy'].concat(fs.existsSync(path.join(SRC, 'themes')) ? fs.readdirSync(path.join(SRC, 'themes')).filter((f) => /\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')) : []);
  if (!/^[a-z0-9-]+$/.test(themeName) || !fs.existsSync(themeFile)) fail('"theme" is "' + cfg.theme + '", which is not a theme this site has. Use one of: ' + known.join(', ') + '.');
  try { const th = JSON.parse(fs.readFileSync(themeFile, 'utf8')); themeColors = th.colors || {}; themeText = th.text || {}; }
  catch (e) { fail('src/themes/' + themeName + '.json is not valid JSON (' + e.message + ').'); }
}
const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase();
// A colour that is the colour of words ("color: #...") can have its own swap, so dark surfaces and text can differ.
const paint = (text) => {
  if (!Object.keys(themeColors).length) return text;
  const pick = (isText, hex) => (isText && themeText[hex]) || themeColors[hex];
  return text
    .replace(/((?:^|[;{"'\s])color\s*:\s*)?(#|%23)([0-9a-fA-F]{6})\b/g, (m, prop, mark, hex) => { const to = pick(!!prop, '#' + hex.toUpperCase()); return to ? (prop || '') + mark + to.slice(1) : m; })
    .replace(/((?:^|[;{"'\s])color\s*:\s*)?(rgba?\(\s*)(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g, (m, prop, open, r, g, b) => {
      const to = pick(!!prop, toHex(r, g, b));
      return to ? (prop || '') + open + [1, 3, 5].map((i) => parseInt(to.slice(i, i + 2), 16)).join(',') : m;
    });
};
// Words on a button: dark on a light button, white on a dark one.
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const isLight = (hex) => { const c = [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16)); return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]) > 0.3; };
const isHex = (v) => /^#[0-9a-fA-F]{6}$/.test(String(v || ''));
const accent = cfg.accentColor || '#FFB020';
const accentOnLight = cfg.accentOnLightColor || accent;
if (!isHex(accent) || !isHex(accentOnLight)) fail('"accentColor" and "accentOnLightColor" must be colours written like #FFB020.');
const inkFor = (hex) => (isLight(hex) ? paint('color: #0A1730').replace('color: ', '') : '#FFFFFF');

const props = {
  brand: cfg.brand, legal: cfg.legalName, phone: cfg.phone, hours: cfg.callHours || '', accent: accent, accentInk: inkFor(accent), accentText: isLight(accent) ? accent : paint('color: #C9D4EA').replace('color: ', ''), accentL: accentOnLight, accentLInk: inkFor(accentOnLight),
  supportEmail: cfg.supportEmail || '', resultsSite: cfg.resultsSite, privacyUrl: cfg.privacyUrl || '', termsUrl: cfg.termsUrl || '',
  airline: airline, popularAirports: cfg.popularAirports || [], destinations: destinations,
  deals: { found: deals.found, depart: deals.depart, 'return': deals['return'], fares: fares }
};

// ---- render the page once, so the phone number, fares and notices are in the HTML itself --------
const runtimeSrc = read('runtime.js');
const logicSrc = read('logic.js');
const template = paint(read('template.html'));
const css = paint(read('styles.css'));

const box = { console, AIRPORT_DATA: airportData };
box.globalThis = box;
vm.createContext(box);
vm.runInContext(runtimeSrc, box, { filename: 'runtime.js' });
vm.runInContext(logicSrc + '\n;globalThis.Component = Component;', box, { filename: 'logic.js' });

const page = new box.Component(props);
fares.forEach((f) => {
  if (!page.ap(f.from) || !page.ap(f.to)) fail('Deal ' + f.from + ' to ' + f.to + ' uses an airport code the page does not know. Check src/airports.json.');
  if (!(Number(f.price) > 0)) fail('Deal ' + f.from + ' to ' + f.to + ' needs a price as a number, for example 187.');
});
destinations.forEach((d) => { if (!page.ap(d.code)) fail('Destination ' + d.city + ' uses an airport code the page does not know: ' + d.code); });
(cfg.popularAirports || []).forEach((c) => { if (!page.ap(c)) fail('"popularAirports" has an airport code the page does not know: ' + c); });
const tree = box.SiteRuntime.parse(template);
const bodyHtml = box.SiteRuntime.toHTML(box.SiteRuntime.render(tree, page.renderVals(), []));

// ---- phones and tablets: call to book ----------------------------------------------------------
// A small check that runs before the page shows. On a phone or tablet it marks the page "call-only". The form still works there,
// but Search shows a "Call to get this deal" message instead of opening the results site, and the "View online" links are hidden.
// A computer is never marked, however narrow its window. To see the phone version on a computer, add ?preview=phone to the address.
const callToBook = cfg.callToBookOnPhonesAndTablets !== false;
const deviceCheck = !callToBook ? '' : '<script>(function(){try{var n=navigator,u=n.userAgent||"",q=function(s){return !!(window.matchMedia&&window.matchMedia(s).matches)};'
  + 'if(q("(hover: none) and (pointer: coarse)")||/Android|iPhone|iPad|iPod|Mobi|Silk|Kindle|Opera Mini|IEMobile/i.test(u)||(/Macintosh/.test(u)&&n.maxTouchPoints>0)||/[?&]preview=phone(&|$)/.test(location.search))'
  + 'document.documentElement.className+=" call-only"}catch(e){}})();</script>';

// ---- write the files ---------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const title = 'Book ' + (airline.shortName || airline.name) + ' Flights & Find Flight Deals | ' + cfg.brand;
const description = 'Book ' + (airline.shortName || airline.name) + ' flights online or by phone with ' + cfg.brand + '. Compare fares on popular U.S. routes and get help from an independent travel agency.';
const canonicalUrl = canonicalOrigin + '/';
const socialImage = canonicalOrigin + '/images/hero-sky.jpg';
const organizationId = canonicalOrigin + '/#organization';
const websiteId = canonicalOrigin + '/#website';
const structuredData = JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization', '@id': organizationId, name: cfg.brand, legalName: cfg.legalName,
      url: canonicalUrl, telephone: page.tel().replace(/^tel:/, ''), description,
      areaServed: { '@type': 'Country', name: 'United States' },
      contactPoint: [{ '@type': 'ContactPoint', telephone: page.tel().replace(/^tel:/, ''), contactType: 'customer service', availableLanguage: 'English' }]
    },
    {
      '@type': 'WebSite', '@id': websiteId, url: canonicalUrl, name: cfg.brand,
      alternateName: new URL(canonicalOrigin).hostname, inLanguage: 'en-US',
      publisher: { '@id': organizationId }
    }
  ]
}).replace(/</g, '\\u003c');
const robotsTxt = ['User-agent: *', 'Allow: /', 'Sitemap: ' + canonicalOrigin + '/sitemap.xml', ''].join('\n');
const sitemapXml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', '  <url><loc>' + xmlEsc(canonicalUrl) + '</loc></url>', '</urlset>', ''].join('\n');
const icon = paint("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%232459E6'/%3E%3Cpath d='M7 15.5 25 7l-7.5 18-2-7.800z' fill='%23fff'/%3E%3C/svg%3E");

const html = [
  '<!doctype html>',
  '<html lang="en-US">',
  '<head>',
  '<meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<title>' + esc(title) + '</title>',
  '<meta name="description" content="' + esc(description) + '">',
  '<link rel="canonical" href="' + esc(canonicalUrl) + '">',
  '<meta property="og:type" content="website">',
  '<meta property="og:site_name" content="' + esc(cfg.brand) + '">',
  '<meta property="og:title" content="' + esc(title) + '">',
  '<meta property="og:description" content="' + esc(description) + '">',
  '<meta property="og:url" content="' + esc(canonicalUrl) + '">',
  '<meta property="og:image" content="' + esc(socialImage) + '">',
  '<meta property="og:image:alt" content="' + esc(cfg.brand + ' Delta Air Lines flight booking and deals') + '">',
  '<meta property="og:locale" content="en_US">',
  '<script type="application/ld+json">' + structuredData + '</script>',
  '<meta name="twitter:card" content="summary_large_image">',
  '<meta name="twitter:title" content="' + esc(title) + '">',
  '<meta name="twitter:description" content="' + esc(description) + '">',
  '<meta name="twitter:image" content="' + esc(socialImage) + '">',
  cfg.hideFromSearchEngines ? '<meta name="robots" content="noindex, follow">' : '',
  '<meta name="theme-color" content="' + paint('#071226') + '">',
  '<meta name="format-detection" content="telephone=yes">',
  deviceCheck,
  '<link rel="icon" href="' + icon + '">',
  '<link rel="preconnect" href="https://fonts.googleapis.com">',
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
  '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;family=Manrope:wght@600;700;800&amp;display=swap" rel="stylesheet">',
  '<link rel="preload" as="image" href="images/hero-sky.jpg">',
  '<link rel="stylesheet" href="styles.css">',
  '</head>',
  '<body>',
  '<div id="app">' + bodyHtml + '</div>',
  '<script src="airports.js" defer></script>',
  '<script src="app.js" defer></script>',
  '</body>',
  '</html>',
  ''
].filter((line, i, all) => line !== '' || i === all.length - 1).join('\n');

const boot = [
  ';(function () {',
  '  var TEMPLATE = ' + JSON.stringify(template) + ';',
  '  var SETTINGS = ' + JSON.stringify(props) + ';',
  '  function start() { SiteRuntime.mount(document.getElementById("app"), Component, SETTINGS, SiteRuntime.parse(TEMPLATE)); }',
  '  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();',
  '})();',
  ''
].join('\n');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'images'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
fs.writeFileSync(path.join(OUT, 'styles.css'), css);
fs.writeFileSync(path.join(OUT, 'app.js'), runtimeSrc + '\n' + logicSrc + '\n' + boot);
fs.writeFileSync(path.join(OUT, 'airports.js'), 'globalThis.AIRPORT_DATA = ' + JSON.stringify(airportData) + ';\n');
fs.readdirSync(path.join(SRC, 'images')).forEach((f) => fs.copyFileSync(path.join(SRC, 'images', f), path.join(OUT, 'images', f)));
fs.writeFileSync(path.join(OUT, 'robots.txt'), robotsTxt);
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), sitemapXml);

const kb = (f) => (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0) + ' KB';
console.log('Built dist/  index.html ' + kb('index.html') + ', app.js ' + kb('app.js') + ', airports.js ' + kb('airports.js') + ', styles.css ' + kb('styles.css') + ', robots.txt, sitemap.xml');
console.log('Airline: ' + airline.name + ' | Airports: ' + airportData.length.toLocaleString('en-US') + ' | Theme: ' + themeName + ' | Brand: ' + cfg.brand + ' | Phone: ' + cfg.phone + ' | Deals shown: ' + page.renderVals().deals.length + (callToBook ? ' | Phones and tablets: call to book' : '') + (cfg.hideFromSearchEngines ? ' | Hidden from search engines' : ''));
