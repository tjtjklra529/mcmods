// Run after rebuilding. No downloads or game processes needed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {analyzeProfile, libraryConflicts, libraryWarnings, resolve} = require('../assets/install.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const data = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const table = JSON.parse(read('tools/library-games.json'));
assert.deepEqual(data.libraryGames, table);
const ids = Object.keys(data.libraries).map(Number);
const unknown = ids.filter(id => !table[id]).sort((a,b) => a-b);
assert.deepEqual(unknown, [2702281,2712283,2722319,2742310,8175062]);
let entries = 0, excluded = 0;
for (const game of data.games) {
  const issues = libraryConflicts(data, ids, game, null);
  const expected = ids.filter(id => table[id] && !table[id].includes(game));
  assert.deepEqual(issues.map(i => i.id), expected);
  assert(issues.every(i => !i.pick && i.text.includes('Minecraft ' + game + '.')));
  excluded += issues.length;
}
assert.equal(excluded, 5845);
for (const [pair, choices] of Object.entries(data.rows)) {
  for (const key of Object.keys(choices)) {
    const plan = resolve(data, pair, [key]);
    assert.deepEqual(libraryConflicts(data, plan.libraries, pair.split('|')[0], plan), []);
    entries++;
  }
}
function check(library, {game='1.20.1', required=true, bundled=false, extra=[]}={}) {
  const entry = (fileID, required=true) => ({
    fileID, required, projectID:data.ownerByFile[fileID] ?? data.libraries[fileID].project
  });
  const pack = {
    manifestType:'minecraftModpack', manifestVersion:1,
    minecraft:{version:game, modLoaders:[{id:'fabric-0.19.5', primary:true}]},
    files:[entry(9966262), ...extra.map(n=>entry(n))]
  };
  if (!bundled || !required) pack.files.push(entry(library,required));
  return analyzeProfile(JSON.stringify(pack), data,
    bundled ? {zip:true, inspected:true, included:[{id:library}]} : null);
}
for (const options of [{}, {bundled:true}]) {
  const review = check(6941910, options);
  assert.deepEqual(review.plan.libraries, [5383715]);
  assert.equal(review.conflicts.length, 1);
  const warning = review.conflicts[0];
  assert.equal(warning.id,6941910);
  assert.equal(warning.pick,5383715);
  assert.equal(warning.present,false);
  assert(review.issues.includes(warning.text));
}
const both = check(6941910,{bundled:true,required:false});
assert.equal(both.plan,null);
assert.equal(both.conflicts[0].id,6941910);
assert(!both.conflicts[0].pick);
const duplicate = check(6941910,{extra:[5383715]});
assert.equal(duplicate.plan,null);
assert.equal(duplicate.conflicts[0].id,6941910);
assert(!duplicate.conflicts[0].pick);
assert.equal(check(6941910,{required:false}).issues.length,0);
assert.equal(check(6941910,{game:'1.21'}).conflicts.length,0);
assert.equal(check(6941910,{game:'1.21.1'}).conflicts.length,0);
for (const id of [5383715,8784061,5955603,...unknown]) assert.equal(check(id).conflicts.length,0);
assert.equal(check(4559072).conflicts.length,1);
assert.deepEqual(libraryConflicts(data,ids,'99.99.99',null),[]);
assert.equal(libraryWarnings([8527200],'26.3|Fabric').length,1);
assert.equal(libraryWarnings([8527200],'26.3 Snapshot 6|Fabric').length,0);
assert.equal(libraryWarnings([9127722,8882089],'26.3|Fabric')[0].id,9078180);
console.log(JSON.stringify({entries, excluded, comparisons:ids.length*data.games.length, unknown:unknown.length}));
