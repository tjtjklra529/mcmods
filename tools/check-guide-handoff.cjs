// Select every primary mod by file number. Optional first argument is the wiki dist directory.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const wiki = process.argv[2] || process.env.MCMODS_WIKI_SNAPSHOT;
const read = (file, folder = root) => fs.readFileSync(path.resolve(folder, file), 'utf8');
const modPages = JSON.parse(read('catalog.json')).projects.filter(p => p.kind === 'Mod');
const filters = read('assets/filter.js');
const errors = [];
const events = new VirtualConsole().on('jsdomError', e => errors.push(e.message));
const stats = {projects:0, releases:0, edition:0, tools:0, versionGuides:0, shared:0, wiki:0, defaultMismatch:0};
const keys = {
  'grand-workshop-companions':'porter', 'grand-workshop-cultivation':'grow',
  'grand-workshop-passageways':'gateFile', 'grand-workshop-signalworks':'lampFile',
  'grand-workshop-hearthworks':'hearth', 'more-ores-more-fun':'mining'
};
function page(html, url) {
  return new JSDOM(html, {url, runScripts:'outside-only', virtualConsole:events}).window;
}
for (const project of modPages) {
  const slug = project.slug;
  const route = 'projects/' + slug + '/';
  const here = 'https://mcmods.esmp.app/' + route;
  const w = page(read(route + 'index.html'), here);
  const d = w.document;
  const guide = d.querySelector('.project-head .action-set a[href^="https://wiki.mcmods.esmp.app/mods/"]');
  const original = guide.href, label = guide.textContent;
  let reader, initialGame;
  if (wiki) {
    reader = page(read(guide.pathname.slice(1) + 'index.html', wiki), original);
    reader.matchMedia = () => ({matches:false,addEventListener(){}});
    reader.eval(read('assets/wiki.js', wiki));
    initialGame = reader.document.getElementById('release-game').value;
  }
  const form = d.querySelector('[data-filters]');
  function choose(q, loader = '') {
    form.elements.q.value = q;
    form.elements.loader.value = loader;
    form.dispatchEvent(new w.Event('input', {bubbles:true}));
  }
  function visit(next) {
    w.history.replaceState(null, '', here + next);
    w.dispatchEvent(new w.Event('popstate'));
  }
  function reset() {
    assert.equal(guide.href, original, slug);
    assert.equal(guide.textContent, label, slug);
  }
  w.eval(filters);
  reset();
  stats.projects++;
  for (const f of project.files.filter(f => f.role === 'Primary')) {
    stats.releases++;
    const id = String(f.id);
    const row = d.getElementById('file-' + id);
    const [game] = f.gameVersions;
    assert.equal(f.gameVersions.length, 1, id);
    const loader = f.loaders.length === 1 ? f.loaders[0] : null;
    const key = keys[slug];
    const exact = ['cinder-tyrant','carry-quarry'].includes(slug) || f.edition === 'Complete';
    const versionOnly = !row.querySelector('[data-file-plan]') && !exact && key !== 'hearth';
    choose(id);
    assert(!row.hidden, id);
    const dest = new URL(guide.href), q = dest.searchParams;
    assert.equal(dest.origin + dest.pathname, original, id);
    assert.deepEqual(q.getAll('mc'), [game], id);
    assert.deepEqual(q.getAll('loader'), loader ? [loader] : [], id);
    assert.deepEqual(q.getAll('edition'), f.edition ? [f.edition] : [], id);
    assert.deepEqual(q.getAll('file'), exact ? [id] : [], id);
    assert.equal(guide.textContent, versionOnly ? 'Version guide · ' + game : label, id);
    if (versionOnly) {
      stats.versionGuides++;
      assert(d.querySelector('.project-head [data-installer]').hidden, id);
      if (wiki && game !== initialGame) stats.defaultMismatch++;
    }
    if (f.edition) stats.edition++;
    if (key) {
      assert.deepEqual(q.getAll(key), [id], id);
      const link = [...row.querySelectorAll('a[href]')].find(a => a.origin + a.pathname === original &&
        new URL(a.href).searchParams.get(key) === id);
      assert(link, id);
      if (key === 'grow') {
        const core = new URL(link.href).searchParams.get('core');
        assert(core && q.get('core') === core, id);
      }
      stats.tools++;
    }
    if (wiki) {
      reader.history.replaceState(null, '', dest.href);
      reader.dispatchEvent(new reader.Event('popstate'));
      const doc = reader.document;
      const mappedGame = slug === 'cinder-tyrant' && game === '1.5.0' ? '1.5' : game;
      assert.equal(doc.getElementById('release-game').value, mappedGame, dest.href);
      assert.equal(doc.getElementById('release-mod-loader').value, loader || '', dest.href);
      const offered = [...doc.querySelectorAll('.release-results [data-mod-loader]')]
        .filter(row => !row.closest('[hidden]')).map(row => row.dataset.modLoader);
      assert(f.loaders.every(l => offered.includes(l)), dest.href);
      assert(!loader || offered.every(l => l === loader), dest.href);
      stats.wiki++;
    }
    if (!loader) {
      for (const option of f.loaders) {
        choose(id, option);
        assert.equal(new URL(guide.href).searchParams.get('loader'), option, id);
        stats.shared++;
      }
    }
    if (versionOnly) {
      visit('?q=' + id + '#file-' + id);
      assert.equal(guide.href, dest.href);
      visit('#file-' + id);
      assert.equal(guide.href, dest.href);
      visit('?game=missing#file-' + id);
      reset();
      visit('');
      reset();
    }
  }
  choose('');
  reset();
  const extra = project.files.find(f => f.role !== 'Primary');
  if (extra) {
    visit('?q=' + extra.id + '#file-' + extra.id);
    reset();
  }
  reader?.close();
  w.close();
}
assert.deepEqual(errors, []);
assert.deepEqual([stats.projects,stats.releases,stats.versionGuides,stats.shared],[13,521,87,2]);
if (wiki) assert.deepEqual([stats.wiki,stats.defaultMismatch],[521,65]);
console.log(JSON.stringify(stats));
