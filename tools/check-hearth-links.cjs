// Compare the visible per-file links with the install planner. No external requests.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require(process.env.MCMODS_JSDOM || 'jsdom');
const { hearthTip } = require('../assets/install.js');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const json = name => JSON.parse(read(name));
const catalog = json('catalog.json').projects;
const plan = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const { files } = json('tools/hearth.json');
assert.deepEqual(files, plan.hearth.files);
const expected = new Set(Object.keys(files).filter(k => files[k][0] !== 'core'));
const seen = new Set();
const report = {standalone:0, complete:0, atelier:0, collections:0, overlap:0, renamed:0, unknown:0, excluded:0};
const chapter = 'https://wiki.mcmods.esmp.app/mods/grand-workshop-hearthworks/';
const all = new Map(catalog.flatMap(p => p.files.map(f => [f.id, f])));

function inspect(route, edition, ids) {
  const { window } = new JSDOM(read(route + '/index.html'), {url:'https://mcmods.esmp.app/' + route + '/'});
  const doc = window.document;
  const links = 'a[href*="?hearth="]';
  const duplicate = route === 'collections';
  let count = 0;
  for (const id of ids) {
    const key = String(id);
    const file = all.get(id);
    const row = doc.getElementById('file-' + key);
    assert.ok(row, route + ' missing #' + key);
    const anchors = [...row.querySelectorAll(links)];
    if (!expected.has(key)) {
      assert.equal(anchors.length, 0, 'Unsupported file #' + key);
      assert.equal(row.querySelector('.hearth-plan'), null);
      report.excluded++;
      continue;
    }
    const [kind, pair, mode, risk] = files[key];
    assert.equal(kind, edition);
    assert.deepEqual(pair.split('|'), [...file.gameVersions, ...file.loaders]);
    assert.equal(file.role, 'Primary');
    if (kind === 'complete') assert.equal(file.edition, 'Complete');
    const pack = kind === 'atelier' && plan.atelier.find(p => p.id === id);
    const tip = pack ? hearthTip(plan, pack.files, id) : hearthTip(plan, [id]);
    assert.equal(tip.file, key);
    assert.equal(anchors.length, 1, route + ' #' + key);
    const [link] = anchors;
    assert.equal(link.href, tip.url);
    assert.equal(link.href, chapter + '?hearth=' + id + '#try-a-hearthworks-recipe');
    assert.equal(link.closest('details,[hidden]'), null);
    assert.equal(link.textContent, 'Try Hearthworks recipes');
    assert.ok(link.getAttribute('aria-label').endsWith('#' + key));
    const text = link.closest('.hearth-plan').textContent;
    assert.equal(text.includes('All four designs'), mode === 'shapeless');
    assert.equal(text.includes('renamed furnaces'), risk === true);
    assert.equal(text.includes('Check your Core version'), risk === null);
    assert.ok([...row.querySelectorAll('a.button')].some(a => a.href === file.downloadUrl));
    count++;
    if (duplicate) {
      assert.ok(seen.has(key));
      report.collections++;
      continue;
    }
    if (file.distinctApplianceRecipes === 16) {
      assert.ok(row.querySelector('a[href="' + chapter + '#craft-a-specific-appliance-in-a-2-2-grid"]'));
    }
    assert.ok(!seen.has(key));
    seen.add(key);
    report[kind]++;
    if (mode === 'shapeless') report.overlap++;
    if (risk === true) report.renamed++;
    if (risk === null) report.unknown++;
  }
  assert.equal(doc.querySelectorAll(links).length, count);
  window.close();
}

for (const [id, kind] of [[1700638,'standalone'],[1700306,'complete'],[1700495,'atelier']]) {
  const project = catalog.find(p => p.id === id);
  inspect('projects/' + project.slug, kind, project.files.map(f => f.id));
}
inspect('collections', 'complete', json('tools/collection-builds.json').builds.map(f => f.id));
assert.deepEqual(seen, expected);
assert.deepEqual(report, {standalone:40, complete:76, atelier:7, collections:50, overlap:67, renamed:25, unknown:40, excluded:102});
console.log('Hearthworks recipe links', JSON.stringify(report));
