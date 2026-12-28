// Exercise the generated homepage or the actual deployed HTML with its own filter JavaScript.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');

const root = path.resolve(__dirname, '..');
const origin = 'https://mcmods.esmp.app';
const live = process.argv.includes('--live');
const option = key => process.argv.includes(key) ? process.argv[process.argv.indexOf(key) + 1] : null;
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
const cacheKey = Date.now();
async function read(route) {
  if (!live) return fs.readFileSync(path.join(root, route.endsWith('/') ? route + 'index.html' : route));
  const result = await fetch(origin + route + '?install-check=' + cacheKey, {redirect: 'error'});
  assert.equal(result.status, 200, route);
  return Buffer.from(await result.arrayBuffer());
}
const dom = (html, route) => new JSDOM(html, {url: origin + route, runScripts: 'outside-only'});
const elements = (node, query) => [...node.querySelectorAll(query)];
function choices(doc) {
  return ['data-card-download', 'data-complete-builds', 'data-complete-download'].map(name =>
    elements(doc, '[' + name + ']').map(a => JSON.parse(a.getAttribute(name))));
}

async function main() {
  const [html, rawCatalog, js, css] = await Promise.all(['/', '/catalog.json', '/assets/filter.js', '/assets/site.css'].map(read));
  const catalog = JSON.parse(rawCatalog);
  const page = dom(html, '/'), doc = page.window.document;
  const old = option('--baseline');
  if (old) {
    const original = execFileSync('git', ['-C', root, 'show', old + ':index.html']);
    assert.deepEqual(choices(doc), choices(dom(original, '/').window.document));
  }
  const projects = new Map(catalog.projects.map(p => [p.id, p]));
  const docs = new Map(await Promise.all(catalog.projects.map(async p => {
    const route = '/projects/' + p.slug + '/';
    return [p.id, dom(await read(route), route).window.document];
  })));
  const files = new Map(catalog.projects.flatMap(p => p.files.map(f => [f.downloadUrl, {p, f}])));
  const required = f => (f.dependencies || []).filter(d => ['3', 'required', 'required dependency', 'requireddependency'].includes(String(d.relation).toLowerCase()));
  const touched = new Set(), linked = new Set(), linkedWithoutJs = new Set(), platforms = new Set();
  for (const list of choices(doc)[0]) for (const [game, loader] of list) platforms.add(JSON.stringify([game, loader]));
  let directCount = 0, dependencyChecks = 0, withoutDependencies = 0;
  function verify(scripted) {
    for (const a of elements(doc, 'a[href]')) {
      if (a.closest('[hidden]')) continue;
      const obj = files.get(a.href);
      if (!obj || obj.f.role !== 'Primary') continue;
      const {p, f} = obj, deps = required(f);
      touched.add(f.id);
      directCount++;
      const link = a.nextElementSibling;
      const paired = link?.matches('a.install-link[href]') && !link.hidden;
      assert.equal(Boolean(paired), deps.length > 0, p.slug + ' ' + f.id);
      if (!paired) {
        withoutDependencies++;
        continue;
      }
      linked.add(f.id);
      if (!scripted) linkedWithoutJs.add(f.id);
      assert.equal(link.textContent, 'Install requirements');
      assert(link.getAttribute('aria-label')?.startsWith('Install requirements for '));
      assert.equal(link.origin, origin);
      assert.equal(link.pathname, '/projects/' + p.slug + '/');
      assert.equal(link.hash, '#file-' + f.id);
      const row = docs.get(p.id).getElementById('file-' + f.id);
      assert(row && elements(row, 'a').some(a => a.href === f.downloadUrl));
      const filters = new URL(link.href).searchParams;
      for (const key of ['game', 'loader']) {
        if (filters.has(key)) assert(row.dataset[key].split('|').includes(filters.get(key)), link.href);
      }
      if (row.hasAttribute('data-pairs') && filters.has('game') && filters.has('loader'))
        assert(row.dataset.pairs.split('|').includes(filters.get('game') + '~' + filters.get('loader')), link.href);
      const links = elements(row, '.requirements a').map(a => a.href);
      for (const dep of deps) {
        const expected = dep.fileUrl || dep.pageUrl || projects.get(dep.projectId)?.projectUrl;
        assert(expected && links.includes(expected), f.id + ' ' + JSON.stringify(dep));
        for (const pin of Object.values(dep.filesByGame || {})) assert(links.includes(pin.fileUrl));
      }
      dependencyChecks++;
    }
    for (const link of elements(doc, '.install-link:not([hidden])')) {
      if (link.closest('[hidden]')) continue;
      const download = link.previousElementSibling;
      assert(download.matches('a[href]') && !download.hidden && files.has(download.href));
    }
  }
  const chooser = doc.querySelector('.hero #pick-project');
  assert(chooser && !chooser.value && !doc.querySelector('.hero [data-promo]'));
  assert.deepEqual(Array.from(chooser.options).slice(1).map(o => o.value).sort(),
    catalog.projects.map(p => p.slug).sort());
  const picker = JSON.parse(doc.querySelector('#download-options').textContent);
  for (const project of Object.values(picker)) for (const [id, file] of Object.entries(project.files)) {
    const source = files.get(file.url);
    assert(source && source.f.id === Number(id));
    assert.equal(file.needs, required(source.f).length > 0);
  }
  verify(false);
  page.window.eval(js.toString());
  const form = doc.querySelector('[data-filters]');
  function select(game = '', loader = '', q = '') {
    for (const [key, value] of Object.entries({game, loader, q})) form.elements.namedItem(key).value = value;
    form.dispatchEvent(new page.window.Event('change', {bubbles: true}));
    verify(true);
  }
  for (const pair of platforms) select(...JSON.parse(pair));
  select('26.3', 'Fabric', 'Hearthworks');
  select('1.20.1', 'Forge', 'Cabinetry');
  select('', '', 'Trailcraft');
  select('', '', 'More Fun');
  select('26.3', 'Forge', 'Cabinetry');
  select();
  const expectedFiles = new Set(choices(doc)[0].flatMap(list => list.map(choice => files.get(choice[2]).f.id)));
  for (const fid of expectedFiles) assert(touched.has(fid), 'Untested quick choice ' + fid);
  assert(css.includes(Buffer.from('.capture-actions,.included-actions { display: flex; flex-wrap: wrap;')));
  assert(css.includes(Buffer.from('[hidden] { display: none !important;')));
  const result = {checkedUtc: new Date().toISOString(), live, baseline: old, preservedSelectorSets: old ? choices(doc).map(x => x.length) : undefined,
    projects: catalog.projects.length, catalogFiles: catalog.counts.files, physicalQuickChoices: expectedFiles.size,
    platformCombinations: platforms.size, directDownloadChecks: directCount, withRequirements: dependencyChecks,
    withoutRequirements: withoutDependencies, distinctCheckedFiles: touched.size, distinctFilesWithRequirements: linked.size,
    noScriptRequiredFiles: [...linkedWithoutJs], chooserProjects: chooser.options.length - 1,
    cssSha256: digest(css), jsSha256: digest(js), htmlSha256: digest(html), catalogSha256: digest(rawCatalog)};
  const dest = option('--receipt');
  if (dest) fs.writeFileSync(dest, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
