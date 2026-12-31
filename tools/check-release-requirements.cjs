'use strict';
// A direct file link must keep the original release, including a historical
// add-on that must use an earlier Core. Use the planner's pinned inputs.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const page = file => new JSDOM(read(file), {url:'https://mcmods.esmp.app/'}).window.document;
const plan = JSON.parse(page('install/index.html').getElementById('plan-data').textContent);
const listed = JSON.parse(read('catalog.json')).projects;
const data = new Map(), rows = new Map();
for (const project of listed) {
  const pageFile = page('projects/' + project.slug + '/index.html');
  for (const file of project.files) {
    const row = pageFile.getElementById('file-' + file.id);
    assert.ok(row, file.id);
    assert.equal(row.querySelector('a.button').href, file.downloadUrl);
    // Optional HUD previews can precede the file metadata. Target the actual disclosure.
    const metadata = [...row.querySelectorAll('details')].filter(n =>
      n.querySelector('summary')?.textContent.trim() === 'File details');
    assert.equal(metadata.length, 1, file.id);
    assert.ok(metadata[0].textContent.includes(file.filename), file.id);
    assert.ok([...metadata[0].querySelectorAll('a')].some(a => a.href === file.pageUrl), file.id);
    data.set(file.id, file);
    rows.set(file.id, row);
  }
}
let dependencies = 0, editions = 0, unlabelled = 0, manual = 0, conditional = 0;
const containsLink = (row, href) => [...row.querySelectorAll('a')].some(a => a.href === href);
for (const [key, picks] of Object.entries(plan.historicalRequirements)) {
  const id = Number(key);
  const row = rows.get(id);
  assert.equal(row.querySelector('[data-file-plan]'), null, key);
  const required = [...row.querySelectorAll('.requirements')].filter(el => el.textContent.startsWith('Requires '));
  const links = required.flatMap(el => [...el.querySelectorAll('a')]);
  const needs = new Set(picks);
  for (const pick of picks) {
    if (plan.libraries[pick]) continue;
    assert.ok(plan.workshopPairs[key].includes(pick));
    assert.equal(data.get(pick).edition, 'Core');
    for (const lib of (plan.builds[pick]?.required ?? plan.historicalRequirements[pick])) needs.add(lib);
  }
  for (const target of needs) {
    const library = plan.libraries[target], core = data.get(target);
    const allowed = library ? [library.url, library.details] : [core.downloadUrl, core.pageUrl];
    const hit = links.filter(a => allowed.includes(a.href));
    assert.equal(hit.length, 1, key + ' needs #' + target);
    assert.match(hit[0].textContent, /\d+\.\d+/, key);
    dependencies++;
  }
  assert.equal(links.length, needs.size, key);
  if (!plan.history[key].key) {
    assert.match(row.textContent, /predates Core and Complete/);
    assert.ok(!links.some(a => a.href.includes('/grand-workshop/')));
    unlabelled++;
  }
  if (plan.history[key].key === 'ideas-workshop') {
    assert.equal(needs.has(8528275), [9030711,9039426].includes(id), key);
  }
}
for (const [key, allowed] of Object.entries(plan.workshopPairs)) {
  const row = rows.get(+key);
  assert.match(row.textContent, /Complete.{0,50}(?:skip|includes)/i, key);
  const file = plan.builds[key]?.core ?? plan.historicalRequirements[key][0];
  assert.ok(allowed.includes(file), key);
  assert.ok([data.get(file).downloadUrl,data.get(file).pageUrl].some(link => containsLink(row,link)),key);
  if (allowed.includes(9127724)) {
    assert.match(row.textContent, /Core #9127724.+0\.162\.0 or later/);
    assert.ok(containsLink(row,'https://mcmods.esmp.app/projects/grand-workshop/#file-9127724'));
    conditional++;
  }
  editions++;
}
for (const id of [9127722,9127724]) {
  const row = rows.get(id);
  assert.match(row.textContent, /Replace #8882089/);
  assert.ok(!containsLink(row, plan.libraries[8882089].url));
}
for (const id of [9966971,9975842,9979256]) {
  assert.deepEqual(plan.historicalRequirements[id],[9858853]);
  assert.ok(!containsLink(rows.get(id),data.get(9983898).downloadUrl));
}
const collections = page('collections/index.html');
for (const [key, [edition,pair]] of Object.entries(plan.workshop)) {
  const porters = pair === '1.19.2|Fabric' && ['complete','addon'].includes(edition);
  for (const row of [rows.get(+key),collections.getElementById('file-' + key)].filter(Boolean)) {
    assert.equal(/Porter can miss blocks/.test(row.textContent),porters,key);
    if (porters) manual++;
  }
}
const totals = {files:rows.size, archived:Object.keys(plan.history).length,dependencies,editions,unlabelled,manual,conditional};
assert.deepEqual(totals, {files:955,archived:221,dependencies:243,editions:131,unlabelled:9,manual:10,conditional:12});
console.log('Download requirements passed', totals);
