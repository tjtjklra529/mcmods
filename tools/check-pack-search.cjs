// Compare the ZIP results of typed pack searches with actual dropdown selections.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const code = read('assets/filter.js');
const catalog = JSON.parse(read('catalog.json'));
const packs = new Map();
for (const project of catalog.projects) {
  for (const file of project.files) {
    if (file.role === 'Resource pack' || (project.kind === 'Resource pack' && file.role === 'Primary')) {
      assert(file.filename.endsWith('.zip'));
      packs.set(file.id, {file, project});
    }
  }
}

const server = new JSDOM(read('server-plugins/index.html'));
const {plans, projects, jars} = JSON.parse(server.window.document.querySelector('[data-server-data]').textContent);
server.window.close();
const sorted = ids => [...ids].sort((a,b) => a - b);
const counts = {packs: packs.size, serverPairs: plans.length, namedPicks: 0, menuChecks: 0, typedChecks: 0};
const failures = {};
const examples = {};

function open(route) {
  const page = new JSDOM(read(route.slice(1) + 'index.html'), {
    url: 'https://mcmods.esmp.app' + route, runScripts: 'outside-only',
  });
  const w = page.window, doc = w.document;
  w.eval(code);
  const form = doc.querySelector('[data-filters]');
  assert(!form.hidden);
  // Compare individual ZIP rows only. A homepage project card may repeat its latest file.
  const home = route === '/';
  const rows = [...doc.querySelectorAll(home ? '[data-pack-match]' : '[data-record]')];
  function search(query, game = '', loader = '', type = '') {
    const settings = {q: query, game, loader};
    if (home) settings.kind = type;
    for (const [name, value] of Object.entries(settings)) {
      const field = form.elements.namedItem(name);
      field.value = value;
      assert.equal(field.value, value, route + name);
    }
    form.dispatchEvent(new w.Event('input', {bubbles: true}));
    return sorted(rows.filter(r => !r.closest('[hidden]')).map(r => {
      const id = Number(home ? r.dataset.id : r.id.slice('file-'.length));
      const link = r.querySelector('a.button[href*="/download/"]');
      assert(link && !link.closest('[hidden]'), route + id);
      assert.equal(link.href, packs.get(id).file.downloadUrl, route + id);
      return id;
    }));
  }
  return {route, search, close: () => w.close()};
}

const home = open('/'), library = open('/resource-packs/');
function menus(game = '', loader = '') {
  const selected = home.search('', game, loader, 'Resource pack');
  assert.deepEqual(library.search('', game, loader), selected, [game, loader].join(' '));
  counts.menuChecks += 2;
  return selected;
}

function typed(group, query, expected) {
  for (const view of [home, library]) {
    const found = view.search(query);
    counts.typedChecks++;
    if (JSON.stringify(found) === JSON.stringify(expected)) continue;
    const key = group + ' ' + view.route;
    failures[key] = (failures[key] || 0) + 1;
    examples[key] ??= {query, expected, found};
  }
}

const all = menus();
assert.deepEqual(all, sorted(packs.keys()));
typed('all', 'resource pack', all);
for (const {game, server: loader, picks} of plans) {
  const selected = menus(game, loader);
  // The planner recommends current releases. The library may also offer older files.
  const suffix = 'resource pack ' + loader + ' ' + game;
  typed('server', suffix, selected);
  for (const pick of picks) {
    const project = projects[jars[pick.jar].project];
    assert(selected.includes(pick.pack), [game, loader, project.name, pick.pack].join(' '));
    const owner = packs.get(pick.pack).project;
    const sameProject = selected.filter(id => packs.get(id).project.id === owner.id);
    // Use the display name in the server planner. Useful Stuff artwork has its own project.
    typed('named', project.name + ' ' + suffix, sameProject);
    counts.namedPicks++;
    if (owner.kind === 'Resource pack') typed('standalone', owner.name + ' ' + suffix, sameProject);
  }
}

for (const [game, loader] of [['1.20.1','Fabric'], ['1.20.1','Forge'], ['1.21.1','Quilt'],
  ['1.21.1','NeoForge'], ['1.21.1','Fabric'], ['26.3','Fabric']]) {
  const selected = menus(game, loader);
  assert(selected.length, [game, loader].join(' '));
  typed('mod', 'resource pack ' + loader + ' ' + game, selected);
  if (game === '1.20.1' && loader === 'Fabric') {
    assert(selected.includes(9965245));
    typed('carry', 'Carry Quarry Fabric 1.20.1 resource pack', [9965245]);
  }
}
home.close();
library.close();
assert(counts.namedPicks >= 74 && counts.packs >= 48);
if (Object.keys(failures).length) console.error(JSON.stringify({counts, failures, examples}));
assert.deepEqual(failures, {}, 'Typed pack searches must find the same ZIP files as the menus');
console.log(JSON.stringify(counts));
