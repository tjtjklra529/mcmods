// Compare optional links against each base file. Exercise the visible controls without external requests.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM || 'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const errors=[], virtualConsole=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const html=read('workshop/index.html'), script=read('assets/pieces.js');
const {window:w}=new JSDOM(html,{url:'https://mcmods.esmp.app/workshop/',virtualConsole,runScripts:'outside-only'});
w.fetch=w.open=()=>assert.fail('Unexpected outbound request');
w.drawWorkshopPiece=async()=>true;
const get=id=>w.document.getElementById(id);
const {files,pieces}=JSON.parse(get('piece-data').textContent);
assert.equal(files.length,87);
assert.equal(pieces.length,528);
const all=new Map(JSON.parse(read('catalog.json')).projects.find(p=>p.id===1700306).files.map(f=>[f.id,f]));
const digest=JSON.parse(read('tools/release-digests.json'));
const folder=process.env.MCMODS_BLUEPRINT_ARCHIVES;
const proof=name=>folder?JSON.parse(fs.readFileSync(path.resolve(folder,'..',name+'.json'),'utf8')):null;
const collisions=proof('COLLISIONS'), report=proof('CHECKS'), grids=proof('RECIPE_BOOK')?.grids;
if(report&&process.env.MCMODS_BLUEPRINT_UPDATE){
  for (const next of [JSON.parse(fs.readFileSync(process.env.MCMODS_BLUEPRINT_UPDATE,'utf8'))].flat()) {
  assert(!report.publishedFiles[next.id]);
  report.publishedFiles[next.id]=next;
  }
}
const summary={combinations:0,links:0,lamps:0,shared:0,controls:0,audit:!!report};
const marker='  render(false);';
assert.equal(script.split(marker).length,2);
w.eval(script.replace(marker,'  window.inspectBlueprint=blueprint;\n'+marker));
function choose(id,value){
  get(id).value=value;
  assert.equal(get(id).value,String(value));
  get(id).dispatchEvent(new w.Event('change',{bubbles:true}));
}
const expected=(f,p)=>'https://wiki.mcmods.esmp.app/mods/grand-workshop/?mc='+f.game+'&loader='+f.loader+
  '&edition=Complete&file='+f.id+'&blueprint='+encodeURIComponent(p.id)+'#workshop-blueprints';
const present=(f,p,set)=>p.id.startsWith('gw_lighting:')||set.has(p.id);
const examples=['grid','hearth','table','stonecutter'].map(m=>pieces.find(p=>p.method===m));
for(const file of files){
  const mod=all.get(file.id), pack=all.get(mod.optionalDataPackId);
  assert.equal(mod.role,'Primary');assert.equal(mod.edition,'Complete');assert.equal(pack.role,'Data pack');
  assert.deepEqual(mod.gameVersions,[file.game]);assert.deepEqual(mod.loaders,[file.loader]);
  assert([pack.parentId,...pack.compatibleModFileIds].includes(file.id));
  const evidence=report?.publishedFiles[file.id];
  if(report){
    assert.equal(pack.workshopBlueprints,evidence.pack);
    assert.equal(evidence.sha256,digest[file.id]);
    assert.equal(evidence.missingGridLamps,32);
    assert.equal(report.packs[evidence.pack].sha256,digest[pack.id]);
  }
  const conflict=new Set(report?Object.values(collisions[evidence.ambiguousGrids]).flat():
    pieces.filter(p=>(p.method==='grid'&&!file.grid)||(p.method==='hearth'&&!file.hearth)).map(p=>p.id));
  if(report)assert.equal(conflict.size,evidence.ambiguousGrids);
  for(const p of pieces){
    const href=w.inspectBlueprint(file,p);
    summary.combinations++;
    if(!present(file,p,conflict)){assert.equal(href,null);continue;}
    if(report)assert(Object.hasOwn(grids,p.id));
    assert.equal(href,expected(file,p));
    if(p.id.startsWith('gw_lighting:'))summary.lamps++;else summary.shared++;
    summary.links++;
  }
  choose('release',file.id);
  for(const p of examples){
    choose('collection',p.slug);
    choose('finish',p.material);
    choose('piece',p.id);
    const links=w.document.querySelectorAll('#shared #problem a[data-blueprint]');
    const show=present(file,p,conflict);
    assert.equal(links.length,show?1:0);
    if(show){
      assert(!links[0].closest('[hidden]'));
      assert.equal(links[0].dataset.blueprint,p.id);
      assert.equal(links[0].href,expected(file,p));
      assert.match(get('problem').textContent,/optional Workshop Blueprints/);
      assert.match(get('problem').textContent,p.method==='table'?/no separate crafting/:/pieces share/);
    }
    summary.controls++;
  }
}
choose('collection','lamplight');
assert(get('problem').querySelector('a[data-blueprint]'));
choose('release','');
assert(!get('problem').querySelector('a') && get('recipe').hidden);
choose('release',10717761);
assert(get('problem').querySelector('a[data-blueprint]'));
choose('piece','');
assert(!get('problem').querySelector('a') && get('recipe').hidden);
assert.deepEqual([summary.combinations,summary.links,summary.lamps,summary.shared,summary.controls],[45936,9184,2784,6400,348]);
assert.deepEqual(errors,[]);
w.close();
console.log(JSON.stringify(summary));
