// Compare edition searches with actual CurseForge records, including the trip to the file list.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const code = read('assets/filter.js');
const {projects} = JSON.parse(read('catalog.json'));
const workshop = projects.find(p => p.id === 1700306);
const route = '/projects/' + workshop.slug + '/';
const origin = 'https://mcmods.esmp.app';
const sources = new Map(workshop.files.filter(f => f.role === 'Source').map(f => {
  const parent = workshop.files.find(o => o.id === f.parentId && o.role === 'Primary');
  assert(parent);
  const editions = f.sharedWorkshopEditions || [f.edition || parent.edition];
  return [f.id, {editions, loaders:f.loaders.length ? f.loaders : parent.loaders}];
}));
const hasEdition = (file, edition) => sources.get(file.id)?.editions.includes(edition) ?? file.edition === edition;
const byLoader = (file, loader) => (sources.get(file.id)?.loaders || file.loaders).includes(loader);
const primary = workshop.files.filter(f => f.role === 'Primary' && f.edition);
const pairs = new Set(primary.flatMap(f => f.gameVersions.flatMap(g => f.loaders.map(l => g + '~' + l))));
const visible = (el, selector) => [...el.querySelectorAll(selector)].filter(a => !a.closest('[hidden]'));
const ids = rows => rows.map(r => Number(r.id.slice(5))).sort((a,b) => a-b);
const matches = (file, game, loader) => file.gameVersions.includes(game) && byLoader(file,loader);
const latest = list => [...list].sort((a,b) => Number(b.channel === 'Release') - Number(a.channel === 'Release') ||
  b.date.localeCompare(a.date) || b.id - a.id)[0];
const records = d => visible(d, '[data-record]');
const summary = {pairs:pairs.size, queries:0, available:0, unavailable:0, checklistLinks:0, requirements:0, bossFiles:[]};

function open(url) {
  const page = new JSDOM(read(url.pathname.slice(1) + 'index.html'), {url:url.href, runScripts:'outside-only'});
  const w = page.window, doc = w.document;
  const errors = [];
  w.addEventListener('error', event => errors.push(event.message));
  w.eval(code);
  const form = doc.querySelector('[data-filters]');
  assert(!form.hidden);
  function set(fields) {
    for (const control of form.querySelectorAll('[name]')) {
      const expected = fields[control.name] || '';
      control.value = expected;
      assert.equal(control.value, expected);
    }
    form.dispatchEvent(new w.Event('input', {bubbles:true}));
    assert.deepEqual(errors, []);
  }
  async function reset() {
    form.reset();
    await new Promise(resolve => w.setTimeout(resolve, 5));
    assert.deepEqual(errors, []);
    assert.equal(w.location.search, '');
  }
  return {w,doc,set,reset};
}

const home = open(new URL('/', origin));
const project = open(new URL(route, origin));
const card = home.doc.querySelector('[data-core-download]').closest('[data-record]');
const names = page => records(page.doc).map(r => r.querySelector('h3').textContent);
function checkBrowse(a, edition, game='', loader='') {
  assert(a && !a.closest('[hidden]'));
  const dest = new URL(a.href);
  assert.equal(dest.origin, origin);
  assert.equal(dest.pathname, route);
  assert.equal(dest.searchParams.get('edition'), edition || null, a.href);
  assert.equal(dest.searchParams.get('game'), game || null, a.href);
  assert.equal(dest.searchParams.get('loader'), loader || null, a.href);
  return dest;
}
function checkPlan(a, edition, game, loader) {
  const url = new URL(a.href);
  assert.equal(url.pathname, '/install/');
  assert.equal(url.searchParams.get('mods'), 'grand-workshop-' + edition.toLowerCase(), a.href);
  assert.equal(url.searchParams.get('game'), game);
  assert.equal(url.searchParams.get('loader'), loader);
  summary.checklistLinks++;
}
function verifyEdition(q, edition, game='', loader='', menus=false) {
  home.set(menus ? {q,game,loader} : {q});
  summary.queries++;
  const files = workshop.files.filter(f => hasEdition(f,edition) && (!game || matches(f, game, loader)));
  const current = latest(files.filter(f => f.role === 'Primary'));
  if (!current) {
    assert.deepEqual(names(home), [], q);
    assert(!home.doc.querySelector('[data-empty]').hidden, q);
    assert.equal(visible(home.doc, 'a[href*="/download/"]').length, 0, q);
    summary.unavailable++;
    return;
  }
  assert.deepEqual(names(home), [workshop.name], q);
  const title = checkBrowse(card.querySelector('h3 a'), edition, game, loader);
  const more = checkBrowse(card.querySelector('[data-project-files]'), edition, game, loader);
  assert.equal(title.hash, '');
  assert.equal(more.hash, '');
  const buttons = visible(card, 'a[href*="/download/"]');
  assert.equal(buttons.length, 1, q);
  const file = files.find(f => f.role === 'Primary' && f.downloadUrl === buttons[0].href);
  assert(file, q);
  assert.equal(buttons[0].title, file.name, q);
  if (game) assert.equal(file.id, current.id, q);
  const req = visible(card, '[data-required-files]');
  assert.equal(req.length, Number(file.dependencies.some(d => d.relation === 'Required dependency')), q);
  for (const link of req) {
    const url = new URL(link.href);
    assert.equal(url.pathname, route);
    assert.equal(url.hash, '#file-' + file.id);
    assert.equal(url.searchParams.get('game'), game || null);
    assert.equal(url.searchParams.get('loader'), loader || null);
    if (url.searchParams.has('edition')) assert.equal(url.searchParams.get('edition'), edition);
    summary.requirements++;
  }
  project.set(Object.fromEntries(more.searchParams));
  const shown = records(project.doc);
  assert.deepEqual(ids(shown), files.map(f => f.id).sort((a,b) => a-b), q);
  const detail = shown.find(row => row.id === 'file-' + file.id);
  assert.equal(detail.querySelector('a.button').href, buttons[0].href);
  if (game) {
    const plans = visible(project.doc, '[data-installer]');
    assert(plans.length && visible(detail, '[data-file-plan]').length, q);
    for (const link of [...plans,...visible(project.doc, '[data-file-plan]')]) checkPlan(link, edition, game, loader);
    for (const link of visible(home.doc, '[data-installer]')) {
      if (new URL(link.href).searchParams.has('mods')) checkPlan(link, edition, game, loader);
    }
  }
  summary.available++;
}
async function run() {
  assert(pairs.has('1.21.7~Fabric') && pairs.has('1.21.8~Fabric'));
  for (const game of ['1.21.7','1.21.8']) {
    assert(!primary.some(f => f.edition === 'Core' && matches(f, game, 'Fabric')));
  }
  for (const edition of ['Core','Complete']) {
    verifyEdition(edition, edition);
    verifyEdition('Grand Workshop ' + edition, edition);
    for (const pair of pairs) {
      const [game,loader] = pair.split('~');
      verifyEdition('Grand Workshop ' + edition + ' ' + loader + ' ' + game, edition, game, loader);
      verifyEdition(edition, edition, game, loader, true);
    }
  }
  home.set({q:'Grand Workshop Core Forge 1.21'});
  const landing = open(new URL(card.querySelector('[data-project-files]').href));
  assert.deepEqual(ids(records(landing.doc)), [10226483,10226519]);
  assert.deepEqual(records(landing.doc).map(f=>f.dataset.role),['Primary','Source']);
  landing.w.close();
  await home.reset();
  await project.reset();
  assert.equal(records(home.doc).length, projects.length);
  assert.equal(records(project.doc).length, workshop.files.length);
  for (const a of [card.querySelector('h3 a'),card.querySelector('[data-project-files]')]) checkBrowse(a, '');
  assert.equal(visible(card, '[data-card-download],[data-core-download]').length, 2);
  assert(!visible(project.doc,'[data-installer]').some(a => new URL(a.href).searchParams.has('mods')));
  for (const [q,slug] of [['Hearthworks','grand-workshop-hearthworks'],['Grand Workshop Atelier','grand-workshop-atelier']]) {
    home.set({q:'Complete'});
    home.set({q});
    const rows = records(home.doc);
    const target = rows.find(row => row.querySelector('h3 a').pathname === '/projects/' + slug + '/');
    assert(target && visible(target, '[data-card-download]').length, q);
    assert(!rows.some(row => visible(row,'a[href*="/projects/"]').some(a => new URL(a.href).searchParams.has('edition'))));
  }
  for (const [loader,id,slug] of [['Fabric',9964750,'cinder-tyrant'],['Paper',10018380,'cinder-tyrant-server-edition']]) {
    const project = projects.find(p => p.slug === slug);
    const release = project.files.find(f => f.id === id);
    assert(release.role === 'Primary' && release.channel === 'Release' && matches(release,'1.21.1',loader));
    for (const alias of ['boss','Cinder Tyrant boss']) {
      const q = alias + ' ' + loader + ' 1.21.1';
      home.set({q});
      const row = records(home.doc).find(r => r.querySelector('h3').textContent === project.name);
      assert(row, q);
      const button = visible(row,'[data-card-download]')[0];
      assert.equal(button.href, release.downloadUrl);
      assert.equal(button.title, release.name);
      const dest = new URL(row.querySelector('[data-project-files]').href);
      assert.equal(dest.pathname, '/projects/' + slug + '/');
      assert.equal(dest.searchParams.get('game'), '1.21.1');
      assert.equal(dest.searchParams.get('loader'),loader);
      assert(!dest.searchParams.has('edition'));
    }
    summary.bossFiles.push(id);
  }
  console.log(JSON.stringify(summary));
}
run().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => { home.w.close(); project.w.close(); });
