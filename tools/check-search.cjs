// Run from the downloads repository or point MCMODS_HOME_SNAPSHOT at an HTML snapshot.
// An optional command-line path selects a staged filter.js independently of the HTML.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || process.cwd();
const text = name => fs.readFileSync(path.resolve(root, name), 'utf8');
const code = text(process.argv[2] || 'assets/filter.js');
const projects = JSON.parse(text('catalog.json')).projects;
const routes = [...projects.map(p => 'projects/' + p.slug + '/'), 'resource-packs/', 'server-plugins/'];
const origin = 'https://mcmods.esmp.app/';
function load(route, search = '') {
  const page = new JSDOM(text(route + 'index.html'), {url: origin + route + search, runScripts: 'outside-only'});
  const w = page.window;
  w.eval(code);
  const doc = w.document;
  const form = doc.querySelector('[data-filters]');
  const rows = [...doc.querySelectorAll('[data-record]')];
  const shown = () => rows.filter(row => !row.hidden).map(row => row.id.slice(5));
  const select = (q, fields = {}) => {
    for (const ctrl of form.querySelectorAll('[name]')) {
      const expected = ctrl.name === 'q' ? q : fields[ctrl.name] || '';
      ctrl.value = expected;
      assert.equal(ctrl.value, expected);
    }
    form.dispatchEvent(new w.Event('input', {bubbles: true}));
    return shown();
  };
  return {w, doc, rows, shown, form, select};
}

const home = load('');
const cards = () => [...home.doc.querySelectorAll('[data-record] [data-card-download], [data-record] [data-core-download]')]
  .filter(a => !a.closest('[hidden]')).map(a => a.href.split('/').pop());
for (const alias of ['NeoForge','NEO FORGE','Neo-Forge','(Neo Forge)']) {
  home.select('Cinder Tyrant ' + alias + ' 1.20.1');
  assert.deepEqual(cards(), []);
  home.select('Cinder Tyrant ' + alias + ' 1.21');
  assert.deepEqual(cards(), ['10264095']);
  home.select('Grand Workshop ' + alias + ' MC1.21');
  assert.deepEqual(cards().slice(0,2), ['10266772','10024496']);
  home.select('Grand Workshop ' + alias + ' 1.21', {loader:'Forge'});
  assert.deepEqual(cards(), []);
  assert(home.doc.querySelector('[data-count]').textContent.includes('disagree'));
}
home.select('Cinder Tyrant (Forge) 1.20.1');
assert.deepEqual(cards(), ['9854596']);
const unavailable = ['ForgeX 1.21.1', 'BetaForge 1.21.1', 'NeoForgeX 1.21.1',
  'Neo-Fabric 1.21.1', 'Fabric 1.21.111', '1.21.01', '26.3.0', '26.4 Snapshot 999 Fabric', 'Minecraft 1.2.0'];
for (const query of unavailable) {
  home.select('Cinder Tyrant ' + query);
  assert.deepEqual(cards(), [], query);
}
home.w.close();

let typedPairs = 0, editionPairs = 0, files = 0, platforms = 0;
const options = el => [...el.options].map(opt => opt.value).filter(Boolean);
const aliases = {NeoForge:'Neo Forge', CraftBukkit:'Craft Bukkit', 'Legacy Fabric':'legacy-fabric', 'Ornithe Fabric':'ornithefabric'};
for (const route of routes) {
  const {w, doc, rows, form, select} = load(route);
  const games = options(form.elements.game);
  const loaders = options(form.elements.loader);
  const pairs = new Set();
  for (const row of rows) {
    const data = row.dataset;
    const versions = data.game.split('|');
    const names = data.loader.split('|').filter(Boolean);
    const actual = data.pairs ? data.pairs.split('|') : versions.flatMap(game => names.map(loader => game + '~' + loader));
    for (const pair of actual) if (!pair.endsWith('~')) pairs.add(pair);
    files++;
  }
  for (const loader of loaders) {
    assert.deepEqual(select(loader), select('', {loader}), route + ' ' + loader);
    platforms++;
  }
  for (const game of games) {
    assert.deepEqual(select('Minecraft '+game), select('', {game}), route+' '+game);
    if (/^(?:1\.\d{2,}|26\.)/.test(game)) {
      assert.deepEqual(select(game), select('', {game}), route+' bare '+game);
    }
    platforms++;
  }
  for (const pair of pairs) {
    const [game,loader] = pair.split('~');
    const byMenu = select('', {game,loader});
    assert(byMenu.length > 0, route + ' empty ' + pair);
    const label = aliases[loader] || loader;
    const typed = label + ' ' + game;
    assert.deepEqual(select(typed), byMenu, route+' '+typed);
    typedPairs++;
    if (form.elements.edition) for (const edition of ['Core','Complete']) {
      const menu = select('', {game,loader,edition});
      assert.deepEqual(select(edition+' '+label+' MC'+game), menu, route+' '+edition+' '+typed);
      editionPairs++;
    }
  }
  if (route === 'projects/cinder-tyrant/') {
    for (const query of unavailable) assert.deepEqual(select(query), [], query);
    assert.deepEqual(select('1.2.0'), rows.filter(r => r.dataset.search.includes('1.2.0')).map(r => r.id.slice(5)));
    assert.deepEqual(select('fabric 1.21.1'), ['9964750','9854895','9306432',String(10731233),'9972876']);
    assert.deepEqual(select('Forge 1.21'), []);
    assert.deepEqual(select('Forge 1.21', {loader:'NeoForge'}), []);
    assert.deepEqual(select('Forge 1.21', {game:'1.21.1'}), []);
    assert.deepEqual(select('Fabric 1.21.11', {game:'1.21.1'}), []);
    assert.deepEqual(select('Cinder Tyrant 1.2.1 Minecraft 1.21.1 Fabric'), ['9964750']);
    assert.deepEqual(select('MC1.2.1'), ['9578508']);
    assert.deepEqual(select('1.2.1'), rows.filter(r => r.dataset.search.includes('1.2.1')).map(r => r.id.slice(5)));
    assert.deepEqual(select('1.2.2'), rows.filter(r => r.dataset.search.includes('1.2.2')).map(r => r.id.slice(5)));
    for (const needle of ['#10267477','10267477','cinder-tyrant-quilt-0.0.1-mc1.21.1.jar']) {
      assert.deepEqual(select(needle), ['10267477']);
      assert.deepEqual(select(needle, {loader:'Forge'}), []);
    }
    const ids = select('Fabric 1.21.1');
    const reopened = load(route, w.location.search);
    assert.deepEqual(reopened.shown(), ids);
    reopened.w.close();
  }
  if (route === 'projects/grand-workshop-signalworks/') {
    const additions=projects.find(p=>p.slug==='grand-workshop-signalworks').files;
    const newer=String(additions.find(f=>f.floorMarkerArrows==='1.20.3-26.3').id);
    assert(loaders.includes('Forge'));
    assert.deepEqual(select('Forge').sort(),['10019478',newer].sort());
    assert.deepEqual(select('Forge 1.21'), [newer]);
    assert.deepEqual(select('Forge 1.20.1'), ['10019478']);
    assert.deepEqual(select('Neo Forge 1.21').sort(), ['10265931','10265948',newer].sort());
    assert(!additions.some(f=>f.role==='Primary' && f.loaders.includes('Forge')));
    assert.deepEqual(select('1.19'), []);
  }
  if (route === 'projects/grand-workshop/') {
    assert.deepEqual(select('Grand Workshop Complete Neo Forge 1.21'), ['10266772','10024511',String(projects.find(p=>p.id===1700306).files.find(f=>f.workshopOffcuts==='1.21-1.21.1').id),String(projects.find(p=>p.id===1700306).files.find(f=>f.nameplates==='1.21-1.21.1').id),String(projects.find(p=>p.id===1700306).files.find(f=>f.workshopTimber==='1.21-1.21.1').id),'10719727','10266826','10225937']);
    assert.deepEqual(select('0.9.3 Complete Fabric 1.21.11'), ['10722646','10722658']);
    assert.deepEqual(select('Core Forge 1.21', {edition:'Complete'}), []);
    assert.deepEqual(select('0.9.3 Complete Fabric 1.21.1'), ['10268495','10268579']);
  }
  assert.equal(select('').length, rows.length);
  assert.equal(w.location.search,'');
  w.close();
}
const collections = load('collections/');
assert.equal(collections.shown().length, collections.rows.length);
collections.w.close();
console.log(JSON.stringify({routes:routes.length, files, platforms, typedPairs, editionPairs}));
