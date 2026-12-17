'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {catalog, workshopPairs, analyzeProfile} = require('../assets/install.js');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const data = JSON.parse(read('../install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const matrix = JSON.parse(read('workshop-pairs.json'));
assert.deepEqual(data.workshopPairs, matrix);
const {index} = catalog(data);
const cores = Object.keys(data.workshop).map(Number).filter(n => data.workshop[n][0] === 'core');
const modules = Object.keys(matrix).map(Number);
let total = 0, rejected = 0, current = 0, other = 0;
for (const mod of modules) {
  const {key,pairs:[pair]} = index.get(mod);
  const [version,loader] = pair.split('|');
  const row = data.rows[pair];
  const picks = [row[key], row['grand-workshop-core']];
  if (picks[0] === mod) current++;
  assert.equal(workshopPairs(data,picks,index)[0].accepted, true);
  for (const core of cores) {
    const expected = matrix[mod].includes(core);
    if (!index.get(core).pairs.includes(pair)) {
      assert.deepEqual(workshopPairs(data, [core,mod], index), []);
      other++;
      continue;
    }
    const match = workshopPairs(data, new Set([mod,core]),index);
    assert.deepEqual(match, [{module:mod,core,accepted:expected}]);
    const profile = optional => analyzeProfile(JSON.stringify({
      manifestType:'minecraftModpack', manifestVersion:1,
      minecraft:{version,modLoaders:[{primary:true,id:loader.toLowerCase()+'-1.0.0'}]},
      files:[core,mod].map(fileID=>({fileID,projectID:data.ownerByFile[fileID],required:fileID===core||!optional}))
    }), data);
    const exported = profile(false);
    assert.deepEqual(exported.mismatches.map(w=>[w.module,w.core]),expected ? [] : [[mod,core]]);
    assert.equal(exported.issues.some(w=>w.includes('doesn’t accept Core')), !expected);
    assert.deepEqual(profile(true).mismatches,[]);
    assert(exported.plan?.mods);
    assert(picks.every(id=>exported.plan.mods.some(m=>m.id===id)));
    if (!expected) {
      rejected++;
      assert(picks.every(id=>exported.mismatches[0].next.includes('#'+id)));
    }
    total++;
  }
}
assert.deepEqual([cores.length,modules.length,total,rejected,current,other],[48,131,327,28,93,5961]);
assert.deepEqual(workshopPairs(data,[9975842,9983898]),[{module:9975842,core:9983898,accepted:false}]);
assert.deepEqual(workshopPairs(data,[9975842,9858853]),[{module:9975842,core:9858853,accepted:true}]);
for(const ids of [[9975842],[9975842,9858853,9983898],[9975842,9983805,9983898],[9975842,9977827,9983898]]) {
  assert.deepEqual(workshopPairs(data,ids),[]);
}
console.log('Workshop Core checks', {total,rejected,current,other});
