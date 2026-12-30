// From the site root: python -B tools/build.py && node tools/check-home-file-search.cjs
// Set MCMODS_JSDOM to an installed jsdom package if it isn't on Node's module path.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');

const root = process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const home = read('index.html');
const code = read('assets/filter.js');
const {projects} = JSON.parse(read('catalog.json'));
const files = new Map(projects.flatMap(project => project.files.map(file => [file.id, {project, file}])));
const physicalPairs = file => file.waterNames ? file.testedPlatforms.concat(
  [...new Set(Object.values(file.waterNames.staticProfiles).map(r=>r.game))].filter(g=>!file.waterNames.profiles[g]).map(g=>[g,'Fabric'])
) : file.staticPlatforms || file.testedPlatforms?.concat(file.checkedPlatforms||[]) || file.gameVersions.flatMap(game => file.loaders.map(loader => [game, loader]));
const hosts = JSON.parse(read('tools/server-artwork.json')).concat(
  [...files.values()].flatMap(({file}) => file.serverArtworkHost ? [file.serverArtworkHost] : []));
const artPairs = new Map();
for (const {pack, plugins} of hosts) {
  const games = files.get(pack).file.gameVersions;
  const pairs = plugins.flatMap(id => physicalPairs(files.get(id).file)).filter(([game]) => games.includes(game));
  artPairs.set(pack, [...(artPairs.get(pack) || []), ...pairs]);
}
function expectedSearchPairs(file) {
  let release = file;
  if (file.role === 'Source' && !file.loaders.length) {
    const parent = files.get(file.parentId);
    assert.equal(parent.project.id, files.get(file.id).project.id);
    assert.equal(parent.file.role, 'Primary');
    assert.deepEqual(new Set(parent.file.gameVersions), new Set(file.gameVersions));
    release = parent.file;
  }
  const pairs=[...physicalPairs(release), ...(artPairs.get(file.id) || [])];
  if (file.stockClientArtTestedPlatforms) {
    for (const game of file.gameVersions) {
      if (!pairs.some(([version])=>version===game)) pairs.push([game,'']);
    }
  }
  return pairs.length ? pairs : file.gameVersions.map(game=>[game,'']);
}

function openPage(search = '') {
  return new JSDOM(home, {url: 'https://mcmods.esmp.app/' + search, runScripts: 'outside-only'});
}
const page = openPage('?q=%239980410&loader=Paper&game=1.21.9');
const doc = page.window.document;
const index = JSON.parse(doc.querySelector('[data-file-index]').textContent);
const seen = new Set();
for (const project of index.projects) {
  const localPage = read(project.local + 'index.html');
  for (const [id, filename, roleId, platformId, url] of project.files) {
    assert(!seen.has(id), 'duplicate file #' + id);
    seen.add(id);
    const {project: owner, file} = files.get(id);
    assert.equal(project.name, owner.name);
    assert.equal(project.kind, owner.kind);
    assert.equal(project.local, '/projects/' + owner.slug + '/');
    assert(localPage.includes('id="file-' + id + '"'), 'missing real local detail anchor #' + id);
    assert.equal(filename, file.filename);
    assert.equal(index.roles[roleId], file.role);
    assert.equal(url || project.url + '/download/' + id, file.downloadUrl);
    const pairs = expectedSearchPairs(file);
    assert.deepEqual(index.platforms[platformId], [...new Set(pairs.map(pair => pair.join('~')))].sort(), 'platforms #' + id);
  }
}
assert.equal(seen.size, files.size);
assert(doc.querySelector('[data-file-results]').hidden);
assert(doc.querySelector('[data-filters]').hidden);
assert(doc.querySelector('[data-record] a[href^="/projects/"]'));
assert(doc.querySelector('[data-record] a[href*="/download/"]'));
page.window.eval(code);

function search(testPage, q, filters = {}) {
  const form = testPage.window.document.querySelector('[data-filters]');
  for (const key of ['q', 'game', 'loader', 'kind']) {
    const value = key === 'q' ? q : filters[key] || '';
    form.elements.namedItem(key).value = value;
    assert.equal(form.elements.namedItem(key).value, value, 'valid ' + key + ' option');
  }
  form.dispatchEvent(new testPage.window.Event('input', {bubbles: true}));
}
function rows(testPage) {
  return [...testPage.window.document.querySelectorAll('[data-file-match]')];
}
function ids(testPage) {
  return rows(testPage).map(row => Number(row.dataset.fileMatch)).sort((a, b) => a - b);
}
function displayedPairs(row) {
  const label = row.querySelector('.file-platforms').textContent;
  return label.split(/\s*\|\s*/).flatMap(group => {
    assert(group.startsWith('Minecraft '), group);
    const [games, platforms = ''] = group.slice('Minecraft '.length).split(' · ');
    return games.split(', ').flatMap(game => platforms.split(' / ').map(loader => game + '~' + loader));
  }).sort();
}
function inspect(testPage, expected) {
  assert.deepEqual(ids(testPage), expected, 'results for ' + testPage.window.location.search);
  const d = testPage.window.document;
  assert.equal(d.querySelector('[data-file-results]').hidden, expected.length === 0);
  if (expected.length) assert.equal(d.querySelector('[data-empty]').hidden, true);
}
inspect(page, [9980410]);
const filenames = new Map();
for (const {file} of files.values()) {
  const filename = file.filename.toLowerCase();
  if (!filenames.has(filename)) filenames.set(filename, []);
  filenames.get(filename).push(file.id);
}
let cases = 0;
for (const [id, {project, file}] of files) {
  const sameName = filenames.get(file.filename.toLowerCase()).sort((a, b) => a - b);
  const queries = [[String(id), [id]], ['#' + id, [id]], [file.filename.toUpperCase(), sameName],
    [file.pageUrl, [id]], [file.downloadUrl, [id]]];
  for (const [query, expected] of queries) {
    search(page, query);
    inspect(page, expected);
    const match = rows(page).find(row => Number(row.dataset.fileMatch) === id);
    assert.equal(match.querySelector('h4').textContent, file.filename);
    assert.equal(match.querySelector('.meta').textContent, project.name + ' · ' + file.role + ' · #' + id);
    const pairs = expectedSearchPairs(file);
    assert.deepEqual(displayedPairs(match), [...new Set(pairs.map(pair => pair.join('~')))].sort());
    assert.equal(match.querySelector('.button').href, file.downloadUrl);
    assert.equal(match.querySelector('a:not(.button)').getAttribute('href'), '/projects/' + project.slug + '/#file-' + id);
    cases++;
  }
}

for (const [id, game, loader, kind, expected] of [
  [9972876, '1.20.1', 'Forge', 'Resource pack', true],
  [9972876, '1.21.1', 'Forge', 'Resource pack', false],
  [9980410, '1.21.10', 'CraftBukkit', 'Server plugin', true],
  [9980410, '1.21.9', 'Paper', 'Resource pack', true],
  [9980410, '1.21.9', 'Fabric', '', false],
  [9980410, '1.21.9', 'Paper', 'Mod', false],
  [9981268, '1.21.10', 'Fabric', 'Server plugin', true],
  [9981268, '1.21.10', 'Paper', 'Server plugin', false],
  [9981268, '1.21.10', 'Fabric', 'Resource pack', false],
]) {
  const {file} = files.get(id);
  for (const q of [file.filename, file.pageUrl, file.downloadUrl]) {
    search(page, q, {game, loader, kind});
    inspect(page, expected ? [id] : []);
    if (expected) assert.deepEqual(displayedPairs(rows(page)[0]), [game + '~' + loader]);
    assert.equal(doc.querySelector('[data-pack-match][data-id="' + id + '"]:not([hidden])'), null, 'duplicate or ineligible pack #' + id);
  }
}
const {file: sample} = files.get(9980410);
const ownerUrl = sample.pageUrl.split('/files/')[0];
for (const q of [sample.pageUrl + '/', sample.downloadUrl + '/?from=sharing#details', sample.pageUrl + '#comments',
  sample.pageUrl.replace('www.curseforge.com', 'curseforge.com'), sample.downloadUrl.replace('https://', 'http://')]) {
  search(page, q);
  inspect(page, [sample.id]);
  assert.equal(rows(page)[0].querySelector('.button').href, sample.downloadUrl);
}
const shared = openPage('?' + new URLSearchParams({q: sample.pageUrl + '?from=share#files', game:'1.21.9', loader:'Paper'}));
shared.window.eval(code);
inspect(shared, [sample.id]);
assert.equal(shared.window.document.querySelector('[name="q"]').value, sample.pageUrl + '?from=share#files');
shared.window.close();
for (const q of [
  ownerUrl + '/files/999999999',
  ownerUrl + '/files/9972876',
  sample.pageUrl.replace('/bukkit-plugins/', '/modpacks/'),
  sample.pageUrl.replace('www.curseforge.com', 'example.com'),
  sample.pageUrl.replace('www.curseforge.com', 'www.curseforge.com.example.com'),
  sample.pageUrl.replace('www.curseforge.com', 'www.curseforge.com@example.com'),
  sample.pageUrl.replace('www.curseforge.com', 'other@www.curseforge.com'),
  sample.pageUrl + '/another-file', sample.pageUrl.replace('/files/', '/files/all/'),
  new URL(sample.pageUrl).pathname,
]) {
  search(page, q);
  inspect(page, []);
  assert.equal(doc.querySelector('[data-empty]').hidden, false, q);
}
assert.equal(doc.querySelector('[name="q"]').placeholder, 'Name, ID, file # or wiki link');
search(page, 'Cinder', {kind: 'Server plugin'});
assert(doc.querySelector('[data-record]:not([hidden])'));
assert(doc.querySelector('[data-pack-match]:not([hidden])[data-id="9980410"]'));
assert.equal(doc.querySelector('[data-pack-match]:not([hidden]):not([data-kind="Server plugin"])'), null);
search(page, 'Cinder');
assert(doc.querySelector('[data-record]:not([hidden])'));
assert(doc.querySelector('[data-pack-match]:not([hidden])'));
assert.match(doc.querySelector('[data-count]').textContent, /project.*pack/);
for (const id of [9747630, 9751698, 9751706, 9751708]) {
  const {project, file} = files.get(id);
  const packRow = doc.querySelector('[data-pack-match][data-id="' + id + '"]');
  const title = packRow.querySelector('h3').textContent;
  assert(title.startsWith(project.name.split(/[:–]/)[0].trim()));
  assert(title.includes(file.gameVersions[0]));
  assert.equal(packRow.querySelector('.button').href, file.downloadUrl);
  assert.equal(packRow.querySelector('.button').getAttribute('aria-label'), 'Download ' + title);
  for (const query of [title, file.name]) {
    search(page, query, {kind: 'Resource pack'});
    assert.equal(packRow.hidden, false, query);
  }
}
search(page, '#999999999');
inspect(page, []);
assert.equal(doc.querySelector('[data-empty]').hidden, false);
search(page, '');
assert(doc.querySelector('[data-pack-results]').hidden);
inspect(page, []);

// Two real projects may publish the same physical filename. Keep both real IDs, routes and filters.
const duplicatePage = openPage();
const script = duplicatePage.window.document.querySelector('[data-file-index]');
const testIndex = JSON.parse(script.textContent);
const packProject = testIndex.projects.find(p => p.files.some(entry => entry[0] === 9980410));
const otherProject = testIndex.projects.find(p => p.files.some(entry => entry[0] === 9972876));
assert.notEqual(packProject.local, otherProject.local);
otherProject.files.find(entry => entry[0] === 9972876)[1] = files.get(9980410).file.filename;
script.textContent = JSON.stringify(testIndex);
duplicatePage.window.eval(code);
search(duplicatePage, files.get(9980410).file.filename);
inspect(duplicatePage, [9972876, 9980410]);
for (const row of rows(duplicatePage)) {
  const {project, file} = files.get(Number(row.dataset.fileMatch));
  assert.equal(row.querySelector('.button').href, file.downloadUrl);
  assert.equal(row.querySelector('a:not(.button)').pathname, '/projects/' + project.slug + '/');
}
search(duplicatePage, files.get(9980410).file.filename, {game: '1.21.9', loader: 'Paper'});
inspect(duplicatePage, [9980410]);
page.window.close();
duplicatePage.window.close();
console.log(files.size + ' physical entries and local anchors, ' + cases + ' DOM lookups verified across ' + index.projects.length +
  ' projects; platform pairs, text/pack overlap, deep link, no-script navigation and duplicate filenames passed.');
