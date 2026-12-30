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
  ['Forge',10018879,10018941,'0.0.4',[21,'52.1.20','53'],[]],
  ['NeoForge',9968887,9857577,'0.0.3',[21,'21.1.267','21.2'],[9978055]]
]) {
  const platform = '1.21.1|'+loader;
  const n = plan.rows[platform][complete];
  assert.notEqual(n,previous);
  ids[loader]=n;
  const jar = files.get(n), src = files.get(jar.sourceFileId);
  assert.equal(jar.edition,'Complete');
  assert.equal(jar.role,'Primary');
  assert.deepEqual(jar.java,['Java 21']);
  assert.equal(src.role,'Source');
  assert.equal(src.parentId,n);
  assert.deepEqual(src.dependencies,[]);
  assert.deepEqual(jar.testedPlatforms,[['1.21.1',loader]]);
  assert.equal(plan.rows[platform][slug+'-core'],core);
  assert.equal(jar.optionalDataPackId,10719727);
  assert.deepEqual(jar.dependencies,[]);
  assert.equal(jar.bundledWorkshopModules.length,19);
  assert(!jar.worktableNamesPackId);
  assert(!plan.builds[n].optional.includes(9978055));
  const options = select.files[n];
  assert(options.optionalHint.includes('Field Tools 0.0.2 above Tool Joints'));
  assert(options.grainGuide.includes('grainFile='+n+'#'));
  assert(options.fireboxGuide.includes('hearth='+n+'&') && options.fireboxGuide.includes('wcFile='+n+'#'));
  assert.equal(options.toolGuides.length,2);
  assert(options.toolGuides.every(([title,url])=>url.includes('toolFile='+n+'#')));
  assert(options.loftGuide.includes('loftFile='+n+'#'));
  assert.deepEqual(select.files[n].dataPacks.map(p=>p.url),[files.get(10719727).downloadUrl]);
  if (loader==='NeoForge') assert.equal(files.get(previous).worktableNamesPackId,9978055);
  assert(!row(n).querySelector('a[href*="?worktable="]'));
  assert.deepEqual(plan.runtime.mods[n],runtime);
  assert.deepEqual(plan.exportLoaders[previous],runtime.slice(1));
  assert.deepEqual(plan.builds[n].required,[]);
  assert.deepEqual(plan.historicalRequirements[previous],plan.builds[n].required);
  const doors = jar.fireboxDoorsPackId;
  assert.equal(plan.ownerByFile[doors],1700638);
  const grain = jar.grainGlazePackId;
  assert.equal(plan.ownerByFile[grain],1700306);
  const tools=[jar.toolJointsPackId,jar.fieldToolsPackId,jar.climbJoineryPackId,jar.chimneyCapsPackId,jar.workshopLabelsPackId].sort((a,b)=>a-b);
  assert.equal(plan.ownerByFile[jar.toolJointsPackId],1700306);
  assert.equal(plan.ownerByFile[jar.fieldToolsPackId],1700318);
  assert.deepEqual(plan.builds[n].optional,[9969241,9982383,doors,grain,...tools,jar.floorMarkerArrowsPackId,jar.fieldCasePackId].sort((a,b)=>a-b));
  assert(plan.extras[grain].companions.includes(n));
  assert(plan.extras[doors].companions.includes(n));
  assert.deepEqual(Object.keys(jar).filter(k=>k.endsWith('PackId')).sort(),['germanNamesPackId','optionalPackId','optionalDataPackId','fireboxDoorsPackId','grainGlazePackId','fieldToolsPackId','toolJointsPackId','climbJoineryPackId','chimneyCapsPackId','workshopLabelsPackId','floorMarkerArrowsPackId','fieldCasePackId','porterToolboxPackId'].sort());
  assert(plan.dataPacks[jar.optionalDataPackId].companions.includes(n));
  assert.equal(plan.dataPacks[jar.optionalDataPackId].project,1700306);
  assert.equal(plan.history[previous].key,complete);
  assert(!plan.pins[previous] && !plan.ownerByFile[src.id]);
  assert.deepEqual(plan.pins[n],[jar.bytes,jar.sha256]);
  assert.deepEqual(plan.history[previous].pin,[files.get(previous).bytes,digests[previous]]);
  for (const id of extra) {
    assert(plan.extras[id].companions.includes(previous));
    assert(!plan.extras[id].companions.includes(n));
  }
  assert.deepEqual(select.choices.filter(c=>c[0]==='1.21.1' && c[1]===loader && c[2]==='Complete'),
                   [['1.21.1',loader,'Complete',n,null]]);
  assert(!select.files[previous] && !select.files[src.id]);
  assert.equal(select.files[n].url,jar.downloadUrl);
  assert.deepEqual(select.files[n].optional,[9969241,9982383,doors,grain,...tools,jar.floorMarkerArrowsPackId,jar.fieldCasePackId].sort((a,b)=>a-b).map(k=>[plan.extras[k].name,plan.extras[k].url]));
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
  const guide = '/mods/grand-workshop/#'+loader.toLowerCase()+'-on-minecraft-1-21-1';
  assert.equal(jar.installGuide,guide);
  assert(row(n).querySelector('a[href="https://wiki.mcmods.esmp.app'+guide+'"]'));
  assert(row(n).querySelector('a[href="'+src.downloadUrl+'"]'));
}
assert.deepEqual(plan.atelier.find(f=>f.id===9974900).files,[9968887]);
assert.equal(recipes.files.length,87);
assert.equal(recipes.files.filter(f=>f.grid).length,16);
const {loaders,manual,beta}=data('install/index.html','profile-loaders');
for (const n of Object.values(ids)) assert(!manual.includes(n) && !beta.includes(n));
assert.equal(loaders['1.21.1|Forge'],'forge-52.1.20');
assert.equal(loaders['1.21.1|NeoForge'],'neoforge-21.1.267');
dom.window.close();
console.log(JSON.stringify({players:ids,sources:[files.get(ids.Forge).sourceFileId,files.get(ids.NeoForge).sourceFileId],
  historical:[10018879,9968887],pinnedAtelier:9974900,complete:recipes.files.length,blueprints:10719727}));
