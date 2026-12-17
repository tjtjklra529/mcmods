// Run node tools/check-collection-guides.cjs [site root] [filter.js] against a built site.
// This uses only local HTML, the curated Complete builds and the public catalog.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.argv[2] || process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const code = read(process.argv[3] || 'assets/filter.js');
const {builds, modules} = JSON.parse(read('tools/collection-builds.json'));
const workshop = JSON.parse(read('catalog.json')).projects.find(p => p.slug === 'grand-workshop');
const files = new Map(workshop.files.map(f => [f.id, f]));
const origin = 'https://mcmods.esmp.app';
const route = '/collections/';
const parent = '/projects/grand-workshop/';
const guides = Object.values(modules).sort().map(name =>
  'https://wiki.mcmods.esmp.app/mods/' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '/');
const games = [...new Set(builds.map(b => b.game))];
const loaders = [...new Set(builds.map(b => b.loader))];
const summary = {builds:builds.length, modules:guides.length, choices:0, noMatch:0, guides:0, crumbs:0, reopens:0, parentChecks:0};
for (const build of builds) {
  const file = files.get(build.id);
  assert.equal(file.role, 'Primary');
  assert.equal(file.edition, 'Complete');
  assert(file.gameVersions.includes(build.game) && file.loaders.includes(build.loader));
  assert.deepEqual(new Set(build.modules), new Set(Object.keys(modules)));
}

function open(url) {
  const u = new URL(url, origin);
  const w = new JSDOM(read(u.pathname.slice(1) + 'index.html'), {url:u.href, runScripts:'outside-only'}).window;
  const d = w.document;
  const errors = [];
  w.addEventListener('error', event => errors.push(event.message));
  w.eval(code);
  const form = d.querySelector('[data-filters]');
  const check = () => assert.deepEqual(errors, [], w.location.href);
  check();
  const select = (game, loader, q = '', event = 'input') => {
    for (const el of form.querySelectorAll('[name]')) {
      el.value = {game, loader, q}[el.name] || '';
      assert.equal(el.value, {game, loader, q}[el.name] || '');
    }
    form.dispatchEvent(new w.Event(event, {bubbles:true}));
    check();
  };
  return {w, d, form, select, check, close:() => w.close()};
}
function links(page) {
  return [...page.d.querySelectorAll('.bundles li a')].map(a => a.href);
}
function verify(page, game = '', loader = '') {
  page.check();
  const {w,d,form} = page;
  assert.equal(form.elements.game.value, game);
  assert.equal(form.elements.loader.value, loader);
  const params = new URLSearchParams(w.location.search);
  assert.equal(params.get('game') || '', game);
  assert.equal(params.get('loader') || '', loader);
  const matching = builds.filter(b => (!game || b.game === game) && (!loader || b.loader === loader));
  const rows = [...d.querySelectorAll('[data-record]')].filter(row => !row.closest('[hidden]'));
  assert.deepEqual(rows.map(row => row.id), matching.map(b => 'file-' + b.id));
  assert.deepEqual(rows.map(row => row.querySelector('a.button').href), matching.map(b => files.get(b.id).downloadUrl));
  assert.equal(d.querySelector('[data-empty]').hidden, matching.length > 0);
  summary.choices++;
  if (!matching.length) summary.noMatch++;
  const active = matching.length && (game || loader);
  const singleGame = active && new Set(matching.map(b => b.game)).size === 1;
  const targets = guides.map(url => {
    const target = new URL(url);
    if (singleGame) {
      target.searchParams.set('mc', matching[0].game);
      if (loader) target.searchParams.set('loader', loader);
      target.searchParams.set('edition', 'Complete');
    }
    return target.href;
  });
  const found = links(page);
  assert.equal(found.length, targets.length);
  for (const [i,url] of targets.entries()) {
    assert.equal(found[i], url, w.location.href + ' guide ' + guides[i]);
    summary.guides++;
  }
  const crumbs = [...d.querySelectorAll('.crumbs a')];
  assert.equal(crumbs.length, 2);
  for (const [i,dest] of ['/#projects', parent].entries()) {
    const url = new URL(dest, origin);
    if (active) {
      if (game) url.searchParams.set('game', game);
      if (loader) url.searchParams.set('loader', loader);
      if (dest === parent) url.searchParams.set('edition', 'Complete');
    }
    assert.equal(crumbs[i].href, url.href);
    summary.crumbs++;
  }
}

async function run() {
  const home = open('/');
  home.select('', '', 'Grand Workshop Fabric 1.21.1');
  const browse = home.d.querySelector('[data-record]:not([hidden]) a[href^="/collections/"]');
  assert.equal(browse.href, origin + route + '?game=1.21.1&loader=Fabric');
  const initial = open(browse.href + '#file-10268495');
  verify(initial, '1.21.1', 'Fabric');
  assert.deepEqual(links(initial), links(home));
  const back = open(initial.d.querySelector('.crumbs a[href^="/projects/"]').href);
  assert(!back.d.querySelector('.bundles').hidden);
  assert.deepEqual(links(back), links(home));
  assert.equal(back.d.querySelector('.bundles .button').href, files.get(10268495).downloadUrl);
  assert.equal(back.form.elements.edition.value, 'Complete');
  assert.equal(back.form.elements.game.value, '1.21.1');
  assert.equal(back.form.elements.loader.value, 'Fabric');
  assert(back.d.querySelector('#file-10268495:not([hidden])'));
  assert(back.d.querySelector('#file-9854564[hidden]'));
  back.select('', '', 'Core Fabric 1.21.1');
  assert(back.d.querySelector('.bundles').hidden);
  back.select('', '', 'Complete Fabric 1.21.1');
  assert(!back.d.querySelector('.bundles').hidden);
  assert.deepEqual(links(back), links(home));
  back.close();
  initial.form.reset();
  await new Promise(resolve => initial.w.setTimeout(resolve, 10));
  verify(initial);
  assert.equal(initial.w.location.search, '');
  assert.equal(initial.w.location.hash, '#file-10268495');
  initial.close();

  const catalog = open(route);
  const project = open(parent);
  for (const game of ['', ...games]) {
    for (const loader of ['', ...loaders]) {
      catalog.select(game, loader, '', summary.choices % 2 ? 'input' : 'change');
      verify(catalog, game, loader);
      const current = builds.some(b => b.current !== false && (!game || game === b.game) && (!loader || loader === b.loader));
      if (current) {
        for (const page of [home, project]) {
          page.select(game, loader);
          assert.deepEqual(links(page), links(catalog));
          summary.parentChecks++;
        }
      }
      if (game === '1.21.1' || game === '1.20.1' || !game) {
        const reopened = open(catalog.w.location.href);
        verify(reopened, game, loader);
        reopened.close();
        summary.reopens++;
      }
    }
  }
  catalog.close();
  project.close();
  home.close();
  for (const [game, loader] of [['1.21.100', 'Fabric'], ['1.21.1', 'Unknown']]) {
    const page = open(route + '?game=' + game + '&loader=' + loader + '&from=guide#main');
    verify(page, game, loader);
    page.select('1.21.1', 'Fabric');
    verify(page, '1.21.1', 'Fabric');
    assert.equal(new URL(page.w.location.href).searchParams.get('from'), 'guide');
    assert.equal(page.w.location.hash, '#main');
    page.close();
  }
  console.log(JSON.stringify(summary));
}
run().catch(error => {console.error(error); process.exitCode = 1;});
