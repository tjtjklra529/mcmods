// Node 24. Read the local catalog and exercise the same scan objects as the ZIP reader.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const {analyzeProfile} = require('../assets/install.js');
const html = fs.readFileSync(path.join(root, 'install/index.html'), 'utf8');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const entry = (fileID, required = true) => ({
  fileID, required, projectID:data.ownerByFile[fileID] ?? data.libraries[fileID]?.project ?? data.serverFiles.items[fileID].project
});
const opt = id => entry(id, false);
function inspect(items, {pair = '1.21.1|Fabric', bundled = [], ...options} = {}) {
  const [version, loader] = pair.split('|');
  const id = loader.toLowerCase().replaceAll(' ', '-') + '-0.19.5';
  const manifest = JSON.stringify({
    manifestType:'minecraftModpack', manifestVersion:1,
    minecraft:{version, modLoaders:[{id,primary:true}]},
    files:items.map(item => typeof item === 'number' ? entry(item) : item)
  });
  return analyzeProfile(manifest, data, {zip:true, inspected:true, skipped:0,
    included:bundled.map(id => ({id})), ...options});
}
const hearth = 9972681, core = 9854564, api = 8786256, older = 6941910;
const cinder = 9964750, hud = 9861382;
const warnings = result => result.dependencyIssues.map(w => w.id);
const noLinks = result => {
  assert.equal(result.plan, null);
  assert(!result.dependencyIssues.some(w => w.pick));
};
const clean = inspect([hearth]);
assert.deepEqual(clean.dependencyIssues.map(w => w.pick), [core, api]);
assert(clean.plan.mods);
for (const result of [
  inspect([hearth, hearth]), inspect([opt(hearth), hearth]), inspect([hearth, opt(hearth)]),
  inspect([hearth], {bundled:[hearth]}), inspect([opt(hearth)], {bundled:[hearth]}),
  inspect([], {bundled:[hearth, hearth]})
]) {
  noLinks(result);
  assert.deepEqual(warnings(result), [core, api]);
  assert.deepEqual(result.dependencyIssues.map(w => w.text), clean.dependencyIssues.map(w => w.text));
  assert.equal(result.issues.length, 3);
}
assert.deepEqual(warnings(inspect([hearth, core, core])), [api]);
assert.deepEqual(warnings(inspect([hearth, api, api])), [core]);
assert.deepEqual(warnings(inspect([hearth, hearth], {bundled:[core, api]})), []);
for (const result of [
  inspect([hearth, hearth, 9126904]), inspect([hearth, hearth, 10268495]),
  inspect([hearth, hearth], {pair:'1.20.1|Fabric'}), inspect([opt(hearth), opt(hearth)]),
  inspect([hearth, hearth], {inspected:false}), inspect([hearth, hearth], {zip:false}),
  inspect([hearth, hearth], {skipped:1}), inspect([hearth, hearth], {bundled:[null]})
]) {
  noLinks(result);
  assert.deepEqual(warnings(result), []);
}

// The stricter HUD floor applies when active, even if the boss accepts the older API.
for (const result of [
  inspect([cinder, hud]), inspect([cinder], {bundled:[hud]}),
  inspect([cinder, opt(hud)], {bundled:[hud]}), inspect([cinder, hud, opt(older)]),
  inspect([cinder, hud, opt(api)]), inspect([cinder, hud], {bundled:[hud]})
]) {
  assert.deepEqual(warnings(result), [api]);
  const [warning] = result.dependencyIssues;
  assert.match(warning.text, /Cinder Tyrant #9964750/);
  assert.match(warning.text, /Cinder Heart HUD #9861382/);
  assert.equal(warning.text.match(/#9861382/g).length, 1);
}
assert.match(inspect([cinder, hud, opt(older)]).dependencyIssues[0].text, /#6941910 is optional and does not meet/);
assert(!inspect([cinder, hud, opt(api)]).dependencyIssues[0].pick);
assert.equal(inspect([cinder, hud]).dependencyIssues[0].pick, api);
assert.deepEqual(inspect([cinder, hud, api]).issues, []);
assert.deepEqual(warnings(inspect([cinder, hud, older])), []); // An API conflict already explains this.
assert.deepEqual(warnings(inspect([cinder, opt(hud)])), [older]);
assert.deepEqual(warnings(inspect([cinder, 9747631])), [older]); // HUD targets another patch.
noLinks(inspect([cinder, hud], {bundled:[hud]}));
const shared = inspect([9854559, 9747631], {pair:'1.20.1|Fabric'});
assert.deepEqual(warnings(shared), [8784061]);
assert.match(shared.dependencyIssues[0].text, /Cinder Heart HUD #9747631/);

let rows = 0, dependencies = 0;
for (const [pair, catalog] of Object.entries(data.rows)) {
  for (const id of Object.values(catalog)) {
    const expected = inspect([id], {pair});
    const copy = inspect([id, id], {pair});
    noLinks(copy);
    assert.deepEqual(warnings(copy), warnings(expected), pair + ' duplicate #' + id);
    rows++;
    dependencies += warnings(copy).length;
  }
}
console.log('Duplicate export and shared HUD dependency checks passed', {rows, dependencies});
