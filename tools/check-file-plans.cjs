// Check the public project cards against the installer manifest, then load every real link offline.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {Script} = require('node:vm');
const {JSDOM, VirtualConsole} = require('jsdom');

const base = 'https://mcmods.esmp.app';
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const all = (root, selector) => [...root.querySelectorAll(selector)];
const sorted = ids => [...ids].sort((a, b) => a - b);
const installer = read('install/index.html');
const script = new Script(read('assets/install.js'), {filename: 'assets/install.js'});
const projects = JSON.parse(read('catalog.json')).projects;
const files = new Map(projects.flatMap(p => p.files.map(f => [f.id, f])));
const virtualConsole = new VirtualConsole().on('jsdomError', error => { throw error; });
const index = new JSDOM(installer, {virtualConsole});
const plan = JSON.parse(index.window.document.getElementById('plan-data').textContent);
index.window.close();

// A file can serve several loaders. Editions can share a project page. The current
// manifest identifies those relationships even where filenames and page slugs differ.
const current = new Map();
for (const [pair, choices] of Object.entries(plan.rows)) {
  const [game, loader] = pair.split('|');
  for (const [key, id] of Object.entries(choices)) {
    assert.equal(files.get(id)?.downloadUrl, plan.builds[id].url, pair + ' ' + key);
    assert.ok(!Object.hasOwn(plan.history, id), 'Historical ID in current plans: ' + id);
    if (!current.has(id)) current.set(id, new Map());
    const setups = current.get(id);
    assert.ok(!setups.has(pair), 'Conflicting projects for file ' + id);
    setups.set(pair, {pair, game, loader, key, id});
  }
}
assert.deepEqual(sorted(current.keys()), sorted(Object.keys(plan.builds).map(Number)));

const visits = [];
const seen = new Set();
function inspectProject(project) {
  const route = '/projects/' + project.slug + '/';
  const {window} = new JSDOM(read(route.slice(1) + 'index.html'), {url: base + route, virtualConsole});
  const d = window.document;
  try {
    const cards = all(d, 'li.file[data-record]');
    assert.deepEqual(sorted(cards.map(el => Number(el.id.slice(5)))), sorted(project.files.map(f => f.id)), route);
    const count = visits.length;
    for (const file of project.files) {
      const card = d.getElementById('file-' + file.id);
      const context = route + '#file-' + file.id;
      assert.ok(card?.matches('li.file[data-record]'), context);
      const pending = new Map(current.get(file.id));
      const links = all(card, 'a[data-file-plan]');
      assert.equal(links.length, pending.size, context);
      // Account for every installer link. Combined plans are separate from single-file plans.
      const combined = [];
      for (const {game, loader, key} of pending.values()) {
        if (loader !== 'Fabric' || !['1.20.1', '1.21.1'].includes(game)) continue;
        const partners = key === 'cinder-tyrant'
          ? ['grand-workshop-complete', 'grand-workshop-core']
          : key.startsWith('grand-workshop-') ? [key] : [];
        for (const partner of partners) {
          const mods = 'cinder-tyrant,' + partner;
          combined.push(base + '/install/?' + new URLSearchParams({game, loader, mods}) + '#downloads');
        }
      }
      const shared = all(card, '[data-shared-fabric="' + file.id + '"] a[href]');
      assert.deepEqual(shared.map(a => a.href),combined,context);
      for (const a of shared) {
        assert.ok(!a.hasAttribute('data-file-plan'),context);
        assert.ok(!a.closest('[hidden], [inert], [aria-hidden=true], details'),context);
      }
      const every = all(card,'a[href]').filter(a => a.pathname === '/install/');
      assert.deepEqual(every.map(a=>a.href).sort(),[...links.map(a=>a.href),...combined].sort(),context);
      if (!pending.size) continue;
      assert.equal(project.kind, 'Mod', context);
      assert.equal(file.role, 'Primary', context);
      assert.match(file.filename, /\.jar$/i, context);
      assert.equal(card.querySelector('a.button')?.href, file.downloadUrl, context);
      assert.ok(!seen.has(file.id), context);
      seen.add(file.id);
      for (const link of links) {
        const url = new URL(link.href);
        const item = pending.get(url.searchParams.get('game') + '|' + url.searchParams.get('loader'));
        assert.ok(item, context + ' duplicate or unsupported setup ' + link.href);
        pending.delete(item.pair);
        const {key, game, loader} = item;
        const mod = plan.projects[key];
        assert.equal(mod.path, route, context);
        assert.equal(link.getAttribute('href'), '/install/?' + new URLSearchParams({game, loader, mods: key}) + '#downloads', context);
        assert.equal(url.origin, base, context);
        assert.ok(!link.closest('[hidden], [inert], [aria-hidden=true], details'), context);
        const title = links.length > 1 ? 'Install checklist for ' + loader : 'Install checklist';
        assert.equal(link.textContent.trim(), title, context);
        // Keep the entire visible phrase as the accessible name prefix for speech navigation.
        const setup = links.length > 1 ? game : game + ' on ' + loader;
        assert.equal(link.getAttribute('aria-label'), title + ' \u00b7 ' + mod.name + ', Minecraft ' + setup, context);
        visits.push({...item, url: link.href});
      }
    }
    assert.equal(all(d, '[data-file-plan]').length, visits.length - count, route + ' misplaced plan link');
  } finally {
    window.close();
  }
}

for (const project of projects) inspectProject(project);
assert.deepEqual(sorted(seen), sorted(current.keys()));
for (const area of ['', 'install/', 'server-plugins/', 'collections/', 'resource-packs/']) {
  assert.doesNotMatch(read(area + 'index.html'), /\bdata-file-plan\b/, area);
}

// Derive the exact list from the pinned build records independently of install.js.
// A Workshop add-on needs the selected row's current Core, including the English reissue.
function expectedFiles({id, pair}) {
  const core = plan.rows[pair]['grand-workshop-core'];
  const mods = plan.builds[id].core ? [core, id] : [id];
  const library = new Map(), packs = new Set();
  for (const n of mods) {
    for (const lib of plan.builds[n].required) {
      const key = plan.libraries[lib].project;
      const previous = library.get(key);
      if (previous && previous !== lib) {
        assert.ok([previous, lib].includes(plan.shared[pair]), 'Unknown library conflict ' + pair);
        library.set(key, plan.shared[pair]);
      } else library.set(key, lib);
    }
    for (const pack of plan.builds[n].optional) packs.add(pack);
  }
  return {required: [...library.values(), ...mods], optional: [...packs]};
}

function openPlan(item) {
  const {url, game, loader, key, id} = item;
  const dom = new JSDOM(installer, {url, runScripts: 'outside-only', virtualConsole});
  const {window} = dom;
  const d = window.document;
  const checkList = (selector, ids) => {
    const rows = all(d, selector + ' > li');
    assert.deepEqual(sorted(rows.map(li => Number(li.dataset.file))), sorted(ids), url + ' ' + selector);
    for (const li of rows) {
      const n = Number(li.dataset.file);
      const download = files.get(n)?.downloadUrl || plan.libraries[n]?.url;
      assert.ok(download, 'Unknown file ' + n);
      assert.equal(li.querySelector('a.button')?.href, download, url);
    }
  };
  try {
    window.fetch = window.open = () => assert.fail('Unexpected network request or popup ' + url);
    script.runInContext(dom.getInternalVMContext());
    assert.equal(window.location.href, url);
    assert.ok(d.getElementById('downloads') && !d.getElementById('utils').hidden, url);
    assert.equal(d.getElementById('game').value, game, url);
    assert.equal(d.getElementById('loader').value, loader, url);
    assert.deepEqual(all(d, '#options input:checked').map(el => el.value), [key], url);
    const {required, optional} = expectedFiles(item);
    checkList('#required', required);
    checkList('#extra-list', optional);
    assert.equal(d.getElementById('extras').hidden, !optional.length, url);
    const backlink = d.querySelector('#required [data-file="' + id + '"] a[href*="#file-"]');
    assert.equal(backlink?.href, base + plan.projects[key].path + '#file-' + id, url);
  } finally {
    window.close();
  }
}

async function test() {
  for (const [i, item] of visits.entries()) {
    openPlan(item);
    // Allow closed windows to be collected between small batches.
    if (i % 8 === 7) await new Promise(resolve => setImmediate(resolve));
  }
  console.log(JSON.stringify({projects: projects.length, cards: files.size, current: seen.size,
    excluded: files.size - seen.size, historical: Object.keys(plan.history).length,
    multiSetup: [...current.values()].filter(setups => setups.size > 1).length, roundTrips: visits.length}));
}
test().catch(error => { console.error(error); process.exitCode = 1; });
