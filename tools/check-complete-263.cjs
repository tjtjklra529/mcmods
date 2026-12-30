// Check the selected Complete builds and historical pack relationships without network access.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const json = f => JSON.parse(read(f));
const data = (file,id) => JSON.parse(read(file).split('id="'+id+'"')[1].split('</script>')[0].replace(/^[^>]*>/,''));
const slug = 'grand-workshop', complete = slug+'-complete';
const cat = json('catalog.json');
const project = cat.projects.find(p => p.id===1700306);
const files = new Map(project.files.map(f => [f.id,f]));
const plan = data('install/index.html','plan-data');
const select = data('index.html','download-options')[slug];
const page = 'projects/grand-workshop/index.html';
assert.deepEqual(select,data(page,'download-options')[slug]);
const pair = data('pair/index.html','pair-data');
const compare = require('../assets/pair-core.js');
const recipes = data('workshop/index.html','piece-data');
const bundles = json('tools/collection-builds.json').builds;
const digests = json('tools/release-digests.json');
const dom = new JSDOM(read(page),{url:'https://mcmods.esmp.app/projects/grand-workshop/'});
const row = id => dom.window.document.getElementById('file-'+id);
const ids = {};
for (const [loader,previous,core,version,runtime,extra] of [
  ['Fabric',9967528,9861917,'0.9.4',[25,'0.19.5',null],[9969241,9978055,9982383]],
  ['NeoForge',9967530,9861782,'0.0.4',[25,'26.3.0.118','26.4'],[9969241,9978055,9982383]]
]) {
  const platform = '26.3|'+loader;
  const n = plan.rows[platform][complete];
  assert.notEqual(n,previous);
  ids[loader]=n;
  const jar = files.get(n), src = files.get(jar.sourceFileId);
  assert.equal(jar.edition,'Complete');
  assert.equal(jar.role,'Primary');
  assert.deepEqual(jar.java,['Java 25']);
  assert.equal(src.role,'Source');
  assert.equal(src.parentId,n);
  assert.deepEqual(src.dependencies,[]);
  assert.deepEqual(jar.testedPlatforms,[['26.3',loader]]);
  assert.equal(plan.rows[platform][slug+'-core'],core);
  assert.deepEqual(plan.runtime.mods[n],runtime);
  assert.deepEqual(plan.exportLoaders[previous],runtime.slice(1));
  assert.deepEqual(plan.builds[n].required,loader==='Fabric' ? [8882089] : []);
  assert.deepEqual(plan.historicalRequirements[previous],plan.builds[n].required);
  const restored = extra.filter(id=>id!==9978055);
  const doors = jar.fireboxDoorsPackId;
  assert.equal(plan.ownerByFile[doors],1700638);
  const grain = jar.grainGlazePackId;
  assert.equal(plan.ownerByFile[grain],1700306);
  const tools=[jar.toolJointsPackId,jar.fieldToolsPackId,jar.climbJoineryPackId,jar.chimneyCapsPackId,jar.workshopLabelsPackId].sort((a,b)=>a-b);
  assert.equal(plan.ownerByFile[jar.toolJointsPackId],1700306);
  assert.equal(plan.ownerByFile[jar.fieldToolsPackId],1700318);
  assert.deepEqual(plan.builds[n].optional,[...restored,doors,grain,...tools,jar.floorMarkerArrowsPackId,jar.fieldCasePackId].sort((a,b)=>a-b));
  assert(plan.extras[grain].companions.includes(n));
  assert(plan.extras[doors].companions.includes(n));
  assert.deepEqual(Object.keys(jar).filter(k=>k.endsWith('PackId')).sort(),[...restored.map(id=>plan.extras[id].slot),'optionalDataPackId','fireboxDoorsPackId','grainGlazePackId','fieldToolsPackId','toolJointsPackId','climbJoineryPackId','chimneyCapsPackId','workshopLabelsPackId','floorMarkerArrowsPackId','fieldCasePackId'].sort());
  assert(plan.dataPacks[jar.optionalDataPackId].companions.includes(n));
  assert.equal(plan.dataPacks[jar.optionalDataPackId].project,1700306);
  assert.equal(plan.history[previous].key,complete);
  assert(!plan.pins[previous] && !plan.ownerByFile[src.id]);
  assert.deepEqual(plan.pins[n],[jar.bytes,jar.sha256]);
  assert.deepEqual(plan.history[previous].pin,[files.get(previous).bytes,digests[previous]]);
  for (const id of extra) {
    assert(plan.extras[id].companions.includes(previous));
    assert.equal(plan.extras[id].companions.includes(n),restored.includes(id));
  }
  assert.deepEqual(select.choices.filter(c=>c[0]==='26.3' && c[1]===loader && c[2]==='Complete'),
                   [['26.3',loader,'Complete',n,null]]);
  assert(!select.files[previous] && !select.files[src.id]);
  assert.equal(select.files[n].url,jar.downloadUrl);
  assert.deepEqual(select.files[n].optional,[...restored,doors,grain,...tools,jar.floorMarkerArrowsPackId,jar.fieldCasePackId].sort((a,b)=>a-b).map(k=>[plan.extras[k].name,plan.extras[k].url]));
  assert.equal(bundles.find(f=>f.id===n).version,version);
  for (const [id,current] of [[n,true],[previous,false]]) {
    const piece = recipes.files.find(f=>f.id===id);
    assert.equal(piece.grid,current);
    assert.equal(piece.current,current);
    assert.equal(piece.hearth,true);
    assert.equal(plan.lampPatterns.includes(id),current);
    assert.equal(bundles.find(f=>f.id===id).current,current);
    assert.equal(Boolean(row(id).querySelector('a[data-file-plan]')),current);
    assert(row(id).querySelector('a[href="/workshop/?file='+id+'"]'));
    assert(row(id).querySelector('a[href="/workshop/room/?file='+id+'"]'));
  }
  for (const f of [jar,src,files.get(previous),files.get(core)]) {
    assert.equal(row(f.id).querySelector('a.button').href,f.downloadUrl);
    assert(row(f.id).querySelector('a[href="'+f.pageUrl+'"]'));
    if (f.sha256) assert.equal(digests[f.id],f.sha256);
  }
  const guide = '/mods/grand-workshop/#'+loader.toLowerCase()+'-on-minecraft-26-3';
  assert.equal(jar.installGuide,guide);
  assert(row(n).querySelector('a[href="https://wiki.mcmods.esmp.app'+guide+'"]'));
  assert(row(n).querySelector('a[href="'+src.downloadUrl+'"]'));
}
assert.equal(cat.bundledCollections.length,12);
for (const collection of cat.bundledCollections) {
  assert.equal(collection.fileId,ids.Fabric);
  assert.equal(collection.downloadUrl,files.get(ids.Fabric).downloadUrl);
  assert.equal(collection.pageUrl,files.get(ids.Fabric).pageUrl);
}
const edition = pair.atelier.find(f=>f.client===9971294);
assert.equal(edition.server,9972083);
assert.equal(edition.complete,9967528);
assert.equal(edition.api,8882089);
for (const side of compare.sides) {
  const state = id=>compare.checkPack(pair,edition,side,{ids:[id,8882089],unknown:0}).state;
  assert.equal(state(9967528),'exact');
  assert.equal(state(ids.Fabric),'different');
}
dom.window.close();
console.log(JSON.stringify({players:ids, historical:[9967528,9967530], pinnedAtelier:9971294,
  complete:recipes.files.length, shaped:recipes.files.filter(f=>f.grid).length, collections:cat.bundledCollections.length}));
