// Verify the two Grand Workshop installers against the published file catalog.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');

const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const origin = 'https://mcmods.esmp.app';
const projectRoute = '/projects/grand-workshop/';
const workshop = JSON.parse(read('catalog.json')).projects.find(project => project.id === 1700306);
const script = read('assets/filter.js');
const home = new JSDOM(read('index.html'), {url: origin, runScripts: 'outside-only'});
const project = new JSDOM(read('projects/grand-workshop/index.html'), {
  url: origin + projectRoute + '?game=1.20.1&loader=Forge&edition=Core', runScripts: 'outside-only'
});
const card = home.window.document.querySelector('[data-core-download]').closest('[data-record]');
const installers = {Core: card.querySelector('[data-core-download]'), Complete: card.querySelector('[data-card-download]')};
const sources = new Map(workshop.files.filter(f => f.role === 'Source').map(f => {
  const parent = workshop.files.find(o => o.id === f.parentId && o.role === 'Primary');
  assert(parent);
  const editions = f.sharedWorkshopEditions || [f.edition || parent.edition];
  return [f.id, {editions, loaders:f.loaders.length ? f.loaders : parent.loaders}];
}));
const hasEdition = (file, edition) => sources.get(file.id)?.editions.includes(edition) ?? file.sharedWorkshopEditions?.includes(edition) ?? file.edition === edition;
const byLoader = (file, loader) => (sources.get(file.id)?.loaders || file.loaders).includes(loader);
const primary = workshop.files.filter(f => f.role === 'Primary' && f.edition);
const pairs = new Map(primary.flatMap(f => f.gameVersions.flatMap(game => f.loaders.map(loader =>
  [JSON.stringify([game, loader]), [game, loader]]))));
const latest = (list) => [...list].sort((a, b) => Number(b.channel === 'Release') - Number(a.channel === 'Release') ||
  b.date.localeCompare(a.date) || b.id - a.id)[0];
function select(page, filters) {
  const form = page.window.document.querySelector('[data-filters]');
  for (const control of form.querySelectorAll('[name]')) control.value = filters[control.name] || '';
  form.dispatchEvent(new page.window.Event('change', {bubbles: true}));
}
function checkButton(edition, f) {
  const a = installers[edition];
  assert(!card.hidden && !a.hidden && a.href === f.downloadUrl, edition);
  assert.equal(a.title, f.name);
  assert(a.textContent.includes(edition) && a.textContent.includes(f.gameVersions[0]));
  const required = f.dependencies.filter(d => d.relation === 'Required dependency');
  const details = a.nextElementSibling;
  assert.equal(!details.hidden && details.matches('.install-link'), required.length > 0);
  const file = project.window.document.getElementById('file-' + f.id);
  assert(file && file.querySelector('a.button').href === a.href);
  for (const dep of required) {
    assert.equal(details.hash, '#file-' + f.id);
    assert([...file.querySelectorAll('.requirements a')].some(l => l.href === (dep.fileUrl || dep.pageUrl)));
  }
  if (edition === 'Core') {
    const notes = [...card.querySelectorAll('[data-core-compat]')].filter(note => !note.hidden);
    assert.equal(notes.length, f.pinnedLegacyModules?.length ? 1 : 0);
    if (notes.length) {
      assert.equal(notes[0].hash, '#file-' + f.id);
      assert(file.querySelector('a[href$="/download/' + f.previousCoreFileId + '"]'));
    }
  }
}
for (const edition of Object.keys(installers)) {
  const f = primary.find(f => f.edition === edition && f.downloadUrl === installers[edition].href);
  assert(f);
  checkButton(edition, f);
}
home.window.eval(script);
project.window.eval(script);
const rows = [...project.window.document.querySelectorAll('.file')];
function visibleFiles() {
  return rows.filter(r => !r.hidden).map(r => Number(r.id.slice(5))).sort((a, b) => a - b);
}
assert.deepEqual(visibleFiles(), workshop.files.filter(f => (f.edition === 'Core'||f.workshopTimber||f.workshopOffcuts) &&
  f.gameVersions.includes('1.20.1') && f.loaders.includes('Forge')).map(f => f.id).sort((a,b) => a-b));
let downloadChecks = 0, filterChecks = 0;
for (const [game, loader] of pairs.values()) {
  const matches = workshop.files.filter(f => f.staticPlatforms ? f.staticPlatforms.some(([g,l])=>g===game && l===loader) : f.gameVersions.includes(game) && byLoader(f,loader));
  for (const query of ['', 'Grand Workshop Core', 'Grand Workshop Complete']) {
    select(home, {q: query, game, loader});
    for (const [edition, button] of Object.entries(installers)) {
      const current = latest(matches.filter(f => f.edition === edition && f.role === 'Primary'));
      if (current && (!query || query.endsWith(edition))) {
        checkButton(edition, current);
        downloadChecks++;
      } else {
        assert(button.hidden && !button.hasAttribute('href'));
        assert(button.nextElementSibling.hidden);
      }
    }
    assert(card.querySelector('[data-complete-download]').hidden);
  }
  for (const edition of Object.keys(installers)) {
    select(project, {game, loader, edition});
    assert.deepEqual(visibleFiles(), matches.filter(f => hasEdition(f,edition) &&
      (!(f.workshopTimber || f.workshopOffcuts) || matches.some(mod => mod.role==='Primary' && mod.edition===edition &&
        [f.parentId,...f.compatibleModFileIds].includes(mod.id)))).map(f => f.id).sort((a,b) => a-b));
    assert.equal(new URL(project.window.location).searchParams.get('edition'), edition);
    filterChecks++;
  }
}
select(home, {game: '1.20.1', loader: 'Forge', q: 'Cabinetry'});
assert(installers.Core.hidden && installers.Complete.hidden);
assert(card.querySelector('[data-complete-download]').href.endsWith('/10730384'));
select(home, {game: '1.20.1', loader: 'Paper', q: 'Grand Workshop Core'});
assert(card.hidden && !installers.Core.hasAttribute('href') && !installers.Complete.hasAttribute('href'));
select(project, {});
assert.equal(visibleFiles().length, workshop.files.length);
console.log(JSON.stringify({platformPairs: pairs.size, downloadChecks, editionFilterChecks: filterChecks,
  archivedAndCurrentProjectFiles: rows.length, noScriptEditions: Object.keys(installers), forge1201: {
    Core: latest(primary.filter(f => f.edition === 'Core' && f.gameVersions.includes('1.20.1') && f.loaders.includes('Forge'))).id,
    Complete: latest(primary.filter(f => f.edition === 'Complete' && f.gameVersions.includes('1.20.1') && f.loaders.includes('Forge'))).id
  }}));
home.window.close();
project.window.close();
