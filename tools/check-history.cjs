// From the downloads directory run node tools/check-history.cjs. No files are downloaded.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {analyzeProfile, catalog} = require('../assets/install.js');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const data = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const verified = JSON.parse(read('tools/history-requirements.json'));
assert.deepEqual(verified, data.historicalRequirements);
assert.deepEqual(Object.keys(verified), Object.keys(data.history));
const {index} = catalog(data);
const entry = (fileID, required = true) => ({
  fileID, required, projectID:data.ownerByFile[fileID] ?? data.libraries[fileID].project
});
const optional = n => entry(n,false);
function review(pair, ids, bundled = [], options = {}) {
  const [version,platform] = pair.split('|');
  const build = {Fabric:'0.19.5', Forge:'47.4.28', NeoForge:'21.1.1', Quilt:'0.30.2'}[platform];
  const manifest = JSON.stringify({manifestVersion:1, manifestType:'minecraftModpack',
    minecraft:{version,modLoaders:[{id:platform.toLowerCase()+'-'+build, primary:true}]},
    files:ids.map(n => typeof n === 'number' ? entry(n) : n)});
  return analyzeProfile(manifest,data,{zip:true,inspected:true,skipped:0,
    included:bundled.map(id => ({id})), ...options});
}
const needs = r => r.dependencyIssues;
const links = r => needs(r).filter(w => w.pick).map(w => w.pick).sort((a,b) => a-b);
const tally = {profiles:0, earlier:0, noExternal:0, api:0, addons:0, snapshot:0, controls:0};
for (const [file, direct] of Object.entries(verified)) {
  const id = Number(file), original = data.history[id], pair = original.pairs[0];
  const label = pair + ' #' + id;
  assert.equal(original.pairs.length,1);
  tally.profiles++;
  const required = new Set(direct);
  for (const dep of direct) {
    if (!data.libraries[dep]) {
      assert(data.workshopPairs[id].includes(dep), label);
      assert(index.get(dep).pairs.includes(pair), label);
      for (const lib of data.builds[dep]?.required || verified[dep]) required.add(lib);
      tally.addons++;
    } else assert(data.libraryGames[dep].includes(pair.split('|')[0]), label);
  }
  if (!required.size) tally.noExternal++;
  if (required.has(8528275)) tally.snapshot++;
  if ([...required].some(n => [306612,634179].includes(data.libraries[n]?.project))) tally.api++;
  const expected = [...required].sort((a,b) => a-b);
  const duplicate = review(pair,[optional(id)],[id]);
  assert.deepEqual(links(duplicate),[],label);
  assert(duplicate.issues.some(t => t.includes('already bundled')),label);
  if (original.key) assert.deepEqual(needs(duplicate).map(w => w.id).sort((a,b) => a-b),expected,label);
  for (const result of [review(pair,[id]),review(pair,[],[id])]) {
    if (original.key) assert.deepEqual(links(result),expected,label);
    else {
      assert.equal(result.plan,null);
      assert.deepEqual(links(result),[]);
      assert(needs(result).some(w => w.text.includes('#'+id) && w.text.includes('Fabric API')),label);
    }
  }
  if (!original.key) tally.earlier++;
  for (const result of [review(pair,[id,...required]),review(pair,[id],expected),review(pair,[optional(id)]),
      review(pair,[id],[],{skipped:1}), review(pair,[id],[null]),review(pair,[id],[],{inspected:false}),
      review(pair,[id],[],{zip:false}),review('1.0|NeoForge',[id])]) {
    assert.deepEqual(needs(result),[],label);
    tally.controls++;
  }
  assert.deepEqual(links(review(pair,[id,...expected.map(optional)])),[],label);
  assert.deepEqual(links(review(pair,[id,id])),[],label);
}
assert.equal(tally.profiles,210);
assert.equal(tally.earlier,9);
assert.equal(tally.addons,38);
assert.equal(tally.snapshot,2);
assert.equal(tally.noExternal,11);
const legacy = (...items) => review('26.3|Fabric',items);
assert.deepEqual(links(legacy(8909307,optional(9127724))),[9078180]);
const low = legacy(8909307,8882089,optional(9127724));
assert.deepEqual(links(low),[9078180]);
assert(needs(low).some(w => /enable Core #9127724/.test(w.text) && w.text.includes('#8882089')));
assert.equal(low.apiIssues.length,0);
assert.deepEqual(links(legacy(8909307,9078180,optional(9127724))),[]);
assert.deepEqual(links(legacy(8909307,optional(8882089),optional(9127724))),[9078180]);
assert.deepEqual(links(legacy(8909307,9127724)),[9078180]);
assert.deepEqual(links(legacy(8909307,9861917)),[8882089]);
assert.deepEqual(links(review('1.21.1|Fabric',[9061324,9306432])),[8786256]);
assert.deepEqual(links(review('1.21.1|Fabric',[9126904,9978055])),[8786256,9854564]);
assert.deepEqual(links(review('26.3 Snapshot 6|Fabric',[9030711])),[8527200,8528275]);
assert.deepEqual(links(review('1.21.11|Fabric',[9319090])),[8525513]);
assert.deepEqual(links(review('1.21.1|Fabric',[9319090])),[]);
console.log('Archived mod checks passed',tally);
