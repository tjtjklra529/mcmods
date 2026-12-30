// Check the catalog's known API mismatches against local file IDs and exported manifests.
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = process.argv[2] || path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const {catalog, apiConflicts, analyzeProfile, resolve} = require(path.join(root,'assets/install.js'));
const data = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const rules = {...JSON.parse(read('tools/library-rules.json')), ...JSON.parse(read('tools/hud-rules.json'))};
assert.deepEqual(data.apiRules,rules);
const {index} = catalog(data);
const counts = {rules:0,bad:0,wrongLoader:0,wrongProvider:0,good:0,profiles:0,plans:0};
function exported(pair, ids, optional=[], zip=[], loaderVersion) {
  const [game,loader] = pair.split('|');
  const version = loaderVersion || (loader==='Quilt'?'0.29.2':'0.19.5');
  const files = ids.map(id => ({fileID:id,required:!optional.includes(id),
    projectID:data.ownerByFile[id] ?? data.libraries[id]?.project ?? data.serverFiles.items[id].project}));
  const manifest={manifestType:'minecraftModpack',manifestVersion:1,
    minecraft:{version:game,modLoaders:[{id:loader.toLowerCase()+'-'+version,primary:true}]},files};
  return analyzeProfile(JSON.stringify(manifest),data,zip.length ?
    {zip:true,inspected:true,included:zip.map(id=>({id}))} : null);
}
function check(issues, mod, lib, reason) {
  const issue=issues.find(x=>x.id===lib && x.mods?.includes(mod));
  assert(issue,[mod,lib,reason].join(' '));
  assert(issue.text.includes('#'+mod) && issue.text.includes('#'+lib));
  if (reason==='bad' && rules[mod].requires.startsWith('>=')) assert(issue.text.includes('#'+lib+' is too old'));
  assert(issue.text.includes(data.libraries[lib].name));
  assert(rules[mod].good.includes(issue.pick));
  assert.equal(issue.present,false);
  assert(data.libraries[issue.pick].details.endsWith('/files/'+issue.pick));
  if(reason==='bad') assert(issue.text.includes(rules[mod].requires.replace(/^>=?|\^|^=/,'')));
  if(reason==='wrongLoader') assert(issue.text.includes('Quilt') && issue.text.includes('Fabric'));
  if(reason==='wrongProvider') assert(issue.text.includes('does not provide'));
}
for (const [key,rule] of Object.entries(rules)) {
  const mod=Number(key),hud=data.serverFiles.items[mod];
  const pairs=hud?[hud.games[0]+'|'+hud.loader]:index.get(mod).pairs;
  counts.rules++;
  for (const lib of rule.good) {
    assert.deepEqual(apiConflicts(data,[mod,lib]),[]);
    counts.good++;
  }
  for(const reason of ['bad','wrongLoader','wrongProvider']) for(const lib of rule[reason]) {
    counts[reason]++;
    check(apiConflicts(data,[mod,lib]),mod,lib,reason);
    const keep=apiConflicts(data,[mod,lib,rule.good[0]]);
    assert.equal(keep.length,1);
    assert.equal(keep[0].pick,rule.good[0]);
    assert(keep[0].present);
    for(const pair of pairs) {
      const result=exported(pair,[mod,lib]);
      check(result.apiIssues,mod,lib,reason);
      assert(result.issues.includes(result.apiIssues.find(x=>x.mods?.includes(mod)).text));
      for(const skip of [mod,lib]) {
        assert(!exported(pair,[mod,lib],[skip]).apiIssues.some(x=>x.mods?.includes(mod)));
        check(exported(pair,[mod,lib],[skip],[skip]).apiIssues,mod,lib,reason);
      }
      check(exported(pair,[mod],[],[lib]).apiIssues,mod,lib,reason);
      counts.profiles++;
    }
  }
}
assert.equal(counts.rules,152);
for (const [mc,file,api] of [['1.19.2',10707256,4902659],['1.19.2',9969179,4902659],
                            ['1.20.4',10705756,6674317],['1.20.3',10705772,4905493]]) {
  const mk=lib=>exported(mc+'|Fabric',[file,lib]).apiIssues;
  assert.deepEqual(mk(api),[]);
  assert.equal(mk(2702281)[0].pick,api);
}
assert.equal(counts.bad,607);
assert.equal(counts.wrongLoader,22);
assert.equal(counts.wrongProvider,43);
for (const [pair, choices] of Object.entries(data.rows)) {
  for (const name of Object.keys(choices)) {
    const plan=resolve(data,pair,[name]);
    assert.deepEqual(apiConflicts(data,[...plan.mods.map(m=>m.id),...plan.libraries],pair),[],pair+' '+name);
    counts.plans++;
  }
}
const pair='1.20.1|Fabric';
const combo=exported(pair,[9854559,9966262,5383715]);
assert.deepEqual(combo.plan.libraries,[8784061]);
assert.deepEqual(combo.apiIssues[0].mods,[9854559]);
assert.equal(combo.apiIssues[0].pick,8784061);
assert.deepEqual(exported(pair,[9854559,9966262,8784061]).apiIssues,[]);
assert.deepEqual(exported(pair,[9966262,5383715]).apiIssues,[]);
assert.deepEqual(exported(pair,[9854559,5383715],[5383715]).apiIssues,[]);
assert.equal(exported('1.21.1|Fabric',[9964750,9861382,6941910]).apiIssues[0].pick,8786256);
assert.equal(exported('1.20.1|Quilt',[9854907,5383715]).apiIssues[0].pick,5955603);
assert.equal(exported('26.3|Fabric',[9127722,8882089]).apiIssues[0].pick,9078180);
assert.equal(exported('26.3|Fabric',[9127722,8882089]).plan.libraries[0],8882089);
for (const v of ['0.16.9','0.16.10','0.19.5']) {
  const test=exported(pair,[8909876,8784061],[],[],v);
  assert.equal(test.apiIssues.some(issue=>issue.loader),v==='0.16.9');
  assert.deepEqual(test.plan.libraries,[5383715]);
}
console.log(JSON.stringify(counts));
