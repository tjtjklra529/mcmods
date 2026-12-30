// Run node tools/check-release-guides.cjs [download root] [optional wiki dist] with jsdom.
// No requests. Only evaluate the two sites' own local filter scripts.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.argv[2] || process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..'));
const wikiRoot = process.argv[3] && path.resolve(process.argv[3]);
const read = (file, dir = root) => fs.readFileSync(path.resolve(dir, file), 'utf8');
const site = 'https://mcmods.esmp.app';
const wiki = 'https://wiki.mcmods.esmp.app';
const filter = read('assets/filter.js');
const files = JSON.parse(read('catalog.json')).projects.flatMap(p => p.files
  .filter(f => f.paperRevival005 || f.toolboxGuide)
  .map(f => ({...f, slug: p.slug})));
assert.equal(files.filter(f => f.paperRevival005).length, 5);
assert.equal(files.filter(f => f.toolboxGuide).length, 12);
const pages = new Map(), destinations = new Map();
const totals = {files:files.length, rows:0, links:0, selected:0, typed:0, cleared:0, wiki:0};
for (const f of files) {
  const routes = ['projects/' + f.slug];
  if (f.paperRevival005) routes.push('server-plugins');
  if (f.porterToolbox) routes.push('resource-packs');
  for (const route of routes) {
    if (!pages.has(route)) pages.set(route, []);
    pages.get(route).push(f);
  }
}
function open(html, url) {
  const w = new JSDOM(html, {url, runScripts:'outside-only'}).window;
  const errors = [];
  w.addEventListener('error', event => errors.push(event.message));
  return {w, d:w.document, verify:()=>assert.deepEqual(errors, [], url)};
}
function pairs(f) {
  return f.staticPlatforms || f.testedPlatforms || f.gameVersions.flatMap(g => f.loaders.map(l => [g,l]));
}
function check(d, f, selected) {
  const row = d.getElementById('file-' + f.id);
  assert(row && !row.hidden, String(f.id));
  const path = f.paperRevival005 ? f.installGuide : f.toolboxGuide;
  const chapter = new URL(path, wiki);
  const links = [...row.querySelectorAll('a[href]')].filter(a =>
    a.origin === wiki && a.pathname === chapter.pathname && a.hash === chapter.hash && !a.closest('[hidden]'));
  const offered = selected ? [selected] : pairs(f);
  assert.equal(links.length, offered.length, f.id + ' ' + selected);
  for (const [mc,loader] of offered) {
    const link = links.find(a => new URL(a.href).searchParams.get('mc') === mc);
    assert(link, f.id + ' ' + mc);
    const url = new URL(link.href);
    assert.equal(url.searchParams.get('loader'), loader);
    assert.equal(url.searchParams.get('edition'), f.edition || null);
    if (pairs(f).length > 1) assert(link.textContent.includes(mc));
    destinations.set(link.href, [mc,loader,f.edition]);
  }
}
for (const [route, releases] of pages) {
  const {w,d,verify} = open(read(route + '/index.html'), site + '/' + route + '/');
  const form = d.querySelector('[data-filters]');
  function select(game = '', loader = '', q = '') {
    for (const [key,value] of Object.entries({game,loader,q})) {
      const field = form.elements.namedItem(key);
      field.value = value;
      assert.equal(field.value, value, route);
    }
    form.dispatchEvent(new w.Event('input', {bubbles:true}));
    verify();
  }
  for (const f of releases) {
    check(d,f);
    totals.rows++;
    totals.links += pairs(f).length;
  }
  w.eval(filter);
  verify();
  for (const f of releases) {
    for (const pair of pairs(f)) {
      select(...pair);
      check(d, f, pair);
      totals.selected++;
      select('', '', pair[1] + ' Minecraft ' + pair[0]);
      check(d, f, pair);
      totals.typed++;
    }
    select();
    check(d,f);
    totals.cleared++;
  }
  w.close();
}
assert.deepEqual([pages.size, totals.rows, totals.links], [5,25,31]);
if (wikiRoot) {
  const sessions = new Map();
  const script = read('assets/wiki.js',wikiRoot);
  for (const [href,[mc,loader,edition]] of destinations) {
    const url = new URL(href);
    if (!sessions.has(url.pathname)) {
      const session = open(read(url.pathname.slice(1)+'index.html',wikiRoot),href);
      session.w.matchMedia = () => ({matches:false,addEventListener(){}});
      session.w.eval(script);
      sessions.set(url.pathname,session);
    }
    const {w,d,verify} = sessions.get(url.pathname);
    w.history.replaceState(null, '', href);
    w.dispatchEvent(new w.PopStateEvent('popstate'));
    verify();
    assert(d.getElementById(url.hash.slice(1)),href);
    assert.equal(d.querySelector('#release-game').value,mc,href);
    assert.equal(d.querySelector('#release-mod-loader, #release-server-platform').value,loader,href);
    assert(!d.querySelector('.release-missing'),href);
    const back = new URL(d.querySelector('.guide-actions a.download-link').href);
    assert.equal(back.origin,site);
    assert.equal(back.pathname, url.pathname.replace('/mods/','/projects/'));
    assert.equal(back.searchParams.get('game'),mc,href);
    assert.equal(back.searchParams.get('loader'),loader,href);
    assert.equal(back.searchParams.get('edition'),edition || null,href);
    totals.wiki++;
  }
  for (const {w} of sessions.values()) w.close();
}
console.log(JSON.stringify(totals));
