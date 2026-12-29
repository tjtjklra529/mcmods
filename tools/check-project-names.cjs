// Check full server project names against the published JARs, including earlier releases.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const code = read('assets/filter.js');
const planner = read('assets/server-plan.js');
const catalog = JSON.parse(read('catalog.json'));
const plugins = catalog.projects.filter(p => p.kind === 'Server plugin');
const library = '/server-plugins/';
const cinder = 'cinder-tyrant-server-edition';
const current = new Map([['1.21.1~Paper', 10018380], ['1.21.11~Paper', 10226851]]);
const misses = new Map();
const totals = {projects: plugins.length, jars: 0, projectPairs: 0, filePairs: 0, searches: 0, currentChecks: 0};
const examples = [];

function open(route) {
  const page = new JSDOM(read(route.slice(1) + 'index.html'), {
    url: 'https://mcmods.esmp.app' + route, runScripts: 'outside-only',
  });
  const w = page.window, doc = w.document;
  w.eval(code);
  if (route === library) w.eval(planner);
  const form = doc.querySelector('[data-filters]');
  assert(!form.hidden);
  const records = [...doc.querySelectorAll('[data-record][data-role="Primary"]')];
  function search(query) {
    form.elements.namedItem('q').value = query;
    form.dispatchEvent(new w.Event('input', {bubbles: true}));
    return records.filter(r => !r.closest('[hidden]')).map(r => {
      const id = Number(r.id.slice('file-'.length));
      const link = r.querySelector('a.button[href*="/download/"]');
      assert(link && !link.closest('[hidden]') && link.pathname.endsWith('/download/' + id), r.id);
      return id;
    });
  }
  return {route, search, close: () => w.close()};
}

function testProject(project, page, server) {
  const pairs = new Map();
  for (const file of project.files.filter(f => f.role === 'Primary' && f.filename.endsWith('.jar'))) {
    totals.jars++;
    const platforms = file.staticPlatforms || file.testedPlatforms || file.gameVersions.flatMap(g => file.loaders.map(l => [g, l]));
    assert(platforms.length, file.filename);
    for (const [game, loader] of platforms) {
      const key = game + '~' + loader;
      if (!pairs.has(key)) pairs.set(key, []);
      pairs.get(key).push(file.id);
      totals.filePairs++;
    }
  }
  assert(pairs.size, project.slug);
  totals.projectPairs += pairs.size;
  const labels = {
    catalog: project.name,
    plain: project.name.replace(/\s*[:\u2013]\s*/g, ' '),
    hyphen: project.name.replace(/\s*[:\u2013]\s*/g, ' - '),
  };
  for (const [key, ids] of pairs) {
    const [game, loader] = key.split('~');
    const latest = project.slug === cinder && current.get(key);
    if (latest) assert(ids.includes(latest), key);
    for (const [variant, label] of Object.entries(labels)) {
      const query = [label, loader, game].join(' ');
      for (const view of [server, page]) {
        const found = view.search(query);
        totals.searches++;
        if (latest) totals.currentChecks++;
        // Identical membership excludes other projects, even if they support the same pair.
        if (found.length === ids.length && ids.every(id => found.includes(id)) && (!latest || found[0] === latest)) continue;
        const group = [project.slug, view === server ? 'library' : 'project', variant].join('/');
        misses.set(group, (misses.get(group) || 0) + 1);
        if ((latest && variant === 'plain') || (!latest && !examples.some(e => e.slug === project.slug))) {
          examples.push({slug: project.slug, route: view.route, query, expected: ids, found});
        }
      }
    }
  }
}

const server = open(library);
for (const project of plugins) {
  const page = open('/projects/' + project.slug + '/');
  testProject(project, page, server);
  page.close();
}
server.close();
assert.equal(totals.currentChecks, current.size * 3 * 2);
if (misses.size) console.error(JSON.stringify({totals, failures: Object.fromEntries(misses), examples}));
assert.equal(misses.size, 0, 'Full project names must return the correct plugin JARs');
console.log(JSON.stringify(totals));
