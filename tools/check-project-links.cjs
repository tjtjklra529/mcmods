// Check the built search pages without fetching a project, a file or a dependency.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const script = read('assets/filter.js');
const { projects } = JSON.parse(read('catalog.json'));
const files = new Map(projects.flatMap(p => p.files.map(f => [f.downloadUrl, { p, f }])));
const project = slug => projects.find(p => p.slug === slug);
const mod = project('cinder-tyrant');
const server = project('cinder-tyrant-server-edition');
const workshop = project('grand-workshop');
const paper = server.files.find(f => f.id === 10227148);
const complete = workshop.files.find(f => f.id === 10268495);
const stats = { projects: 0, links: 0, filters: 0, rejected: 0, editions: 0, titles: 0, releases: 0, shared: 0 };
const failures = [];
const sorted = ids => [...ids].sort((a, b) => a - b);

function open(p, search = '') {
  const route = p ? 'projects/' + p.slug + '/' : '';
  const { window: w } = new JSDOM(read(route + 'index.html'), {
    url: 'https://mcmods.esmp.app/' + route + search, runScripts: 'outside-only'
  });
  const errors = [];
  w.addEventListener('error', event => errors.push(event.message));
  w.eval(script);
  const doc = w.document;
  const form = doc.querySelector('[data-filters]');
  const visible = selector => [...doc.querySelectorAll(selector)].filter(n => !n.closest('[hidden]'));
  function check(group, q, owner, ids, filters = {}) {
    stats[group]++;
    try {
      if (q !== null) {
        for (const field of form.querySelectorAll('[name]')) {
          const value = field.name === 'q' ? q : filters[field.name] || '';
          field.value = value;
          assert.equal(field.value, value, field.name);
        }
        form.dispatchEvent(new w.Event('input', { bubbles: true }));
        assert.equal(new URLSearchParams(w.location.search).get('q'), q);
      }
      assert.deepEqual(errors, []);
      const cards = visible('[data-record] h3 a[href^="/projects/"]').map(link => link.pathname);
      assert.deepEqual(cards, owner ? ['/projects/' + owner.slug + '/'] : []);
      // Include promoted Complete builds outside the file list. A correct row
      // does not excuse a second button pointing at a different release.
      const downloads = visible('a.button[href*="/download/"]').map(a => {
        const match = files.get(a.href);
        assert(match, 'Unlisted download ' + a.href);
        if (owner) assert.equal(match.p, owner, 'Wrong owner of ' + a.href);
        return match.f.id;
      });
      if (ids) assert.deepEqual(sorted(downloads), sorted(ids));
      if (owner) assert(downloads.some(id => owner.files.some(f => f.id === id && f.role === 'Primary')));
      assert.equal(doc.querySelector('[data-empty]').hidden, downloads.length > 0);
      if (!downloads.length) assert.equal(visible('[data-record], [data-file-match], [data-pack-match], [data-promo]').length, 0);
    } catch (error) {
      failures.push({ group, route, q: q || search, error: error.message.slice(0, 180) });
    }
    return w.location.search;
  }
  return { check, close: () => w.close() };
}

assert.equal(projects.length, 18);
assert.deepEqual([...paper.gameVersions].sort(), ['1.21.7', '1.21.8']);
assert.deepEqual(paper.loaders, ['Paper']);
const home = open();
for (const p of projects) {
  stats.projects++;
  for (const suffix of ['', '/files', '/files/all']) {
    home.check('links', p.projectUrl + suffix, p);
  }
}
const q = mod.projectUrl + ' 1.21.8 Fabric';
const saved = home.check('filters', q, mod, [10231014]);
const shared = open(null, saved);
shared.check('shared', null, mod, [10231014]);
shared.close();
home.check('filters', 'Paper 1.21.8 ' + server.projectUrl + '/files/all', server, [paper.id]);
home.check('filters', 'Download ' + mod.projectUrl + '/files/?from=share#files', mod, [10231014],
  { loader: 'Fabric', game: '1.21.8', kind: 'Mod' });
home.check('filters', server.projectUrl + ' 1.21.8 Paper', null, [], { loader: 'Spigot' });
home.check('filters', mod.projectUrl, null, [], { kind: 'Server plugin' });
home.check('filters', mod.projectUrl + ' 1.21.8 Paper', null, []);
home.check('filters', 'Fabric ' + mod.projectUrl + ' 1.21.8', null, [], { game: '1.21.1' });
for (const bad of [
  mod.projectUrl.replace('www.curseforge.com', 'other.example'),
  mod.projectUrl.replace('www.curseforge.com', 'www.curseforge.com.example'),
  mod.projectUrl.replace('www.curseforge.com', 'www.curseforge.com@other.example'),
  mod.projectUrl.replace('www.curseforge.com', 'other@www.curseforge.com'),
  mod.projectUrl.replace('/mc-mods/', '/modpacks/'),
  mod.projectUrl + '-unknown', mod.projectUrl + '/files/all/10231014',
  mod.projectUrl + '/files/' + paper.id, server.projectUrl + '/download/10231014',
  new URL(mod.projectUrl).pathname
]) home.check('rejected', bad, null, []);

const detail = open(workshop);
for (const [edition, id, key, wrong] of [
  ['Core', 9854564, '#9854564', 'Complete'],
  ['Complete', complete.id, '#' + complete.id, 'Core'],
  ['Complete', complete.id, complete.downloadUrl, 'Core']
]) {
  const pair = '1.21.1 Fabric';
  home.check('editions', workshop.projectUrl + '/files ' + edition + ' Edition ' + pair, workshop, [id]);
  for (const view of [home, detail]) {
    view.check('editions', key + ' ' + edition + ' ' + pair, null, [id]);
    view.check('editions', edition + ' ' + pair + ' ' + key, null, [id]);
    view.check('editions', key + ' ' + wrong + ' ' + pair, null, []);
  }
}
const plugin = open(server);
for (const view of [home, plugin]) {
  for (const term of ['1.21.8', 'Paper', 'Paper 1.21.7', '1.21.8 Fabric', '1.21.9', 'Spigot']) {
    const ids = ['1.21.8', 'Paper', 'Paper 1.21.7'].includes(term) ? [paper.id] : [];
    view.check('titles', term + ' ' + paper.name, null, ids);
    view.check('titles', paper.name + ' ' + term, null, ids);
  }
  view.check('titles', paper.name + ' 1.21.8', null, [], { game: '1.21.7' });
  view.check('titles', 'Paper ' + paper.name, null, [], { loader: 'Spigot' });
}
// The homepage also indexes artwork by the edition it supports. Workshop Labels
// 0.0.1 matches six Fabric 1.21.1 Complete JARs. It is not a Complete 0.0.1 mod.
const labels = workshop.files.find(f => f.id === 10747482);
assert.equal(labels.role, 'Resource pack');
assert(labels.staticPlatforms.some(([game,loader]) => game === '1.21.1' && loader === 'Fabric'));
assert(labels.compatibleModFileIds.includes(10268495));
home.check('releases', 'Workshop Labels v0.0.1 1.21.1 Fabric', null, [labels.id]);
home.check('releases', 'Grand Workshop Complete mod v0.0.1 1.21.1 Fabric', null, []);
for (const view of [home, detail]) {
  view.check('releases', 'Grand Workshop Complete v0.9.2 1.21.1 Forge', null, []);
  view.check('releases', 'Grand Workshop Complete v0.9.2 1.21.1 Fabric', null, [9969015]);
  view.check('releases', 'Grand Workshop Complete v0.0.1 1.21.1 Fabric', null, view === home ? [labels.id] : []);
  view.check('releases', 'Grand Workshop Complete v0.0.2 1.21.1 Fabric', null, []);
  view.check('releases', 'Grand Workshop Complete v0.9.1 1.21.1 Fabric', null, [9854565]);
}
for (const view of [home, detail, plugin]) view.close();
if (failures.length) {
  const groups = {};
  for (const row of failures) {
    groups[row.group] ||= { count: 0, example: row };
    groups[row.group].count++;
  }
  assert.fail(JSON.stringify(groups));
}
console.log(JSON.stringify(stats));
