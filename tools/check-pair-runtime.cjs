// Compare player and server limits with the independent installer calculations.
"use strict";
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const {compare, runtimeFor} = require("../assets/pair-core.js");
const {requirements} = require("../assets/install.js");
const read = f => fs.readFileSync(path.resolve(__dirname, "..", f), "utf8");
function payload(p,id) {
  const raw = read(p+"/index.html").split('id="'+id+'"')[1].split("</script>")[0];
  return JSON.parse(raw.slice(raw.indexOf(">")+1));
}
const pair = payload("pair", "pair-data"), plan = payload("install", "plan-data");
const get = id => pair.files[id];
const tags = new Map(JSON.parse(read("catalog.json")).projects.flatMap(p => p.files.map(f => [f.id, f.java])));
const historic = JSON.parse(read("tools/historical-java.json"));
const archives = JSON.parse(read("tools/archive-targets.json"));
const expanded = JSON.parse(JSON.stringify(plan));
assert.deepEqual(pair.runtime.libraries, plan.runtime.libraries);
assert.deepEqual(pair.runtime.overrides, plan.runtime.overrides);
const stats = {mods:0, hud:0, platforms:0, withLibraries:0, combined:0, fixtures:0};
for (const [k,file] of Object.entries(pair.files)) {
  if (!file.targets) continue;
  if (file.role === "Optional client HUD") stats.hud++;
  else stats.mods++;
  if (!plan.runtime.mods[k]) {
    const level = historic[k] ?? archives[k]?.java ?? Number(tags.get(+k)[0].split(" ")[1]);
    assert(level > 0);
    expanded.runtime.mods[k] = [level, ...plan.exportLoaders[k]];
  }
  assert.deepEqual(pair.runtime.mods[k],expanded.runtime.mods[k]);
}
assert.deepEqual(pair.runtime.mods,expanded.runtime.mods);
const targets = new Map();
function check(target, ids, libs) {
  const expected = requirements(expanded, target, {mods: ids.map(id=>({id})), libraries:libs});
  assert(expected);
  const got = runtimeFor(pair, target, [...ids,...libs]);
  for (const key of ["java","min","end","exact"]) assert.equal(got[key],expected[key],target+" "+ids+" "+key);
  assert.equal(got.label, expected.name+" "+(expected.min ? expected.version : "version unspecified"));
}
for (const k of Object.keys(pair.runtime.mods)) {
  const file = get(k);
  for (const target of file.targets) {
    check(target,[+k],[]);
    stats.platforms++;
    if (!targets.has(target)) targets.set(target,[]);
    const prior = targets.get(target);
    for (const mod of prior) if (get(mod).project !== file.project) {
      // Arithmetic controls only. This does not claim the two mods work together.
      check(target,[mod,+k],[]);
      stats.combined++;
    }
    prior.push(+k);
    const ids = file.pins.filter(id=>!get(id).games || get(id).games.includes(target.split("|")[0]));
    if (ids.length) {check(target,[+k],ids); stats.withLibraries++;}
  }
}
const result = (p,s=p,unknown=0) => compare(pair,{player:{ids:p,unknown},server:{ids:s,unknown:0}});
function checkBoth(p,s,player,server=player) {
  const r=result(p,s);
  assert.deepEqual(r.rows.review,[]);
  assert.deepEqual(r.setup.map(x=>[x.side,x.java,x.label]),[["player",...player],["server",...server]]);
  stats.fixtures++;
}
checkBoth([9966262,9146023,8784061],[9966262,5383715],[21,"Fabric Loader 0.19.5+"],[17,"Fabric Loader 0.16.14+"]);
checkBoth([8909876,9747631,5383715],[8909876,5383715],[17,"Fabric Loader 0.16.14+"],[17,"Fabric Loader 0.16.9+"]);
checkBoth([8904791,9747631,5383715],[8904791,5383715],[17,"Fabric Loader 0.16.14+"],[17,"Fabric Loader 0.15.6+"]);
checkBoth([9861462],undefined,[25,"NeoForge 26.3.0.118+ (below 26.4)"]);
checkBoth([9751498],undefined,[25,"NeoForge 26.3.0.16-beta+"]);
checkBoth([9751498,9861462],undefined,[25,"NeoForge 26.3.0.118+ (below 26.4)"]);
checkBoth([10226494],undefined,[21,"Forge 51.0.33 only"]);
checkBoth([9740320,8831744],undefined,[25,"Quilt Loader version unspecified"]);
checkBoth([10267477,10268003,8786256],undefined,[21,"Quilt Loader 0.30.2 only"]);
checkBoth([9751439,9078180],[9751439,8882089],[25,"Fabric Loader 0.19.5+"]);
assert.deepEqual(result([9751439,8882089]).setup.map(x=>x.label),["Fabric Loader 0.19.5+","Fabric Loader 0.19.5+","Quilt Loader version unspecified","Quilt Loader version unspecified"]);
for(const id of [9030711,9039426]){
  const r=result([id,8527200,8528275]);
  assert.deepEqual(r.startup,[id]);
  assert.equal(get(id).startupFix,9858587);
  assert.deepEqual(r.setup,[]);
}
for (const r of [result([9966262]),result([9861462],[9861462],1),result([10226494],[9861462]),result([9861462,9861462])])
  assert.deepEqual(r.setup,[]);
const fake = structuredClone(pair);
const bounds = fake.runtime.mods;
bounds["9751498"]=[25,"26.4",null];
assert.equal(runtimeFor(fake,"26.3|NeoForge",[9861462,9751498]),null);
bounds["9751498"]=[25,"26.3.0.117","26.3.0.117"];
assert.equal(runtimeFor(fake,"26.3|NeoForge",[9861462,9751498]),null);
bounds["9861462"]=[25,"26.3.0.118","26.3.0.118"];
assert.equal(runtimeFor(fake,"26.3|NeoForge",[9751498,9861462]),null);
assert.equal(compare(fake,{player:{ids:[9751498,9861462],unknown:0},server:{ids:[],unknown:0}}).rows.review.filter(x=>x.reason==="loader").length,1);
console.log(JSON.stringify(stats));
