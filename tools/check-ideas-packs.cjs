// Generated IDEAS project, picker and installer. No network or real player files.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM || 'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const {catalog,packWarnings}=require(path.join(root,'assets/install.js'));
const slug='ideas-workshop',owner=1699936,modern=10715774,water=9985697;
const p=JSON.parse(read('catalog.json')).projects.find(project=>project.id===owner);
const files=new Map(p.files.map(f=>[f.id,f]));
const packs=p.files.filter(f=>f.staticItemProfiles&&!f.bottleUpdate);
assert.equal(packs.length,3);
const earliest=packs.find(f=>f.parentId===9366573).id;
const legacy=packs.find(f=>f.parentId===9859202).id;
assert.equal(files.get(legacy).legacyItemPalette,true);
assert.equal(files.get(9859203).parentId,9859202);
const old={'1.20.1':9424046,'1.20.3':10010255,'1.20.4':10018450,'1.21':10018497,'1.21.1':9859202};
const recent={'1.21.4':9424560,'1.21.6':9424882,'1.21.11':9425380,'26.1':9425244,'26.1.2':9425261,
  '26.2':9859149,'26.3':9858754,'26.3 Snapshot 6':9858587};
const overlap=new Set(['1.20.1','1.20.3','1.20.4','1.21','1.21.4','1.21.6','1.21.11','26.1','26.1.2']);
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index}=catalog(plan);
const warnings=(game,...ids)=>packWarnings(plan,ids,game,index);
const errors=[];
const statistics={legacy,modern,players:0,servers:0,picker:0,wrongPack:0,water:0,exact:0,conflicts:0,labels:0};
const sort=ids=>[...ids].sort((a,b)=>a-b);
for(const [id,mapping] of [[legacy,old],[modern,recent]]){
  const file=files.get(id),extra=plan.extras[id],parent=files.get(file.parentId);
  assert.equal(file.role,'Resource pack');
  assert.equal(file.channel,'Release');
  assert.deepEqual(file.environments,['Client']);
  assert.deepEqual(file.curseForgeGameVersions,parent.gameVersions);
  assert(!Object.hasOwn(file,'testedPlatforms'));
  assert.deepEqual(new Set(file.gameVersions),new Set(Object.keys(mapping)));
  assert.deepEqual(sort(extra.companions),sort(Object.values(mapping).concat(...Object.values(file.staticItemProfiles).map(r=>r.archiveFileIds||[]))));
  assert.equal(extra.slot,'optionalVanillaItemsPackId');
  assert.equal(extra.url,file.downloadUrl);
  assert.equal(extra.details,file.pageUrl);
  assert.equal(plan.ownerByFile[id],owner);
  assert(extra.hint.includes(parent.gameVersions[0]) && extra.hint.includes('untested'));
  assert.deepEqual(plan.pins[id],[file.bytes,file.sha256]);
  assert(!plan.builds[id] && !plan.history[id]);
  assert(!plan.serverFiles.items[id]);
}
assert.deepEqual(Object.values(files.get(legacy).staticItemProfiles).map(r=>r.packFormat[0]),[15,22,22,34,34]);

function open(page,query,scripts){
  const vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
  const {window:w}=new JSDOM(read(page+'index.html'),{url:'https://mcmods.esmp.app/'+page+query,
    runScripts:'outside-only',virtualConsole:vc});
  const d=w.document,get=n=>d.getElementById(n),dialog=get('download-picker');
  if(dialog){dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};}
  w.fetch=w.open=()=>assert.fail('Unexpected request');
  for(const name of scripts)w.eval(read('assets/'+name+'.js'));
  return {w,d,get,dialog};
}
const project=open('projects/'+slug+'/','',['release-index','picker','filter']);
const {d,get,dialog}=project;
const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
function visit(q){
  project.w.history.replaceState({},'','/projects/'+slug+'/'+q);
  project.w.dispatchEvent(new project.w.Event('popstate'));
  assert(!dialog.open);
  assert(!dialog.querySelector('#pick-one[href],#pick-details[href],.pick-files a[href]'));
}
for(const [game,id] of Object.entries({'1.19.2':9366573,...old,...recent})){
  const version=old[game]?legacy:recent[game]?modern:earliest;
  const extras=version?[version]:[];
  if (game!=='26.3 Snapshot 6') extras.push(id===9366573?10748060:10748059);
  if(overlap.has(game)){extras.push(water);statistics.water++;}
  assert.deepEqual(sort(plan.builds[id].optional),sort(extras));
  assert.deepEqual(warnings(game,id,...extras),[]);
  if(version){
    const wrong=version===legacy?modern:legacy;
    const warning=warnings(game,id,wrong);
    assert.equal(warning.length,1);
    assert.equal(warning[0].pick,version);
    assert.equal(warning[0].present,false);
    assert.equal(warnings(game,id,wrong,version)[0].present,true);
    statistics.wrongPack++;
  }
  const query='?game='+encodeURIComponent(game)+'&loader=Fabric';
  const ui=open('install/',query+'&mods='+slug,['install']);
  const rows=list=>Array.from(ui.get(list).children,r=>Number(r.dataset.file));
  assert(rows('required').includes(id));
  assert.deepEqual(sort(rows('extra-list')),sort(extras));
  for(const n of extras){
    const row=ui.get('extra-list').querySelector('[data-file="'+n+'"]');
    assert(row.querySelector('a[href="'+files.get(n).downloadUrl+'"]'));
    if(n===legacy)assert.match(row.textContent,/white dye and potion liquid/);
  }
  statistics.players++;
  ui.get('host').click();
  assert.deepEqual(rows('extra-list'),[]);
  assert(rows('required').every(n=>![water,legacy,modern,earliest].includes(n)));
  statistics.servers++;
  ui.get('player').click();
  assert.deepEqual(sort(rows('extra-list')),sort(extras));
  ui.w.close();
  visit(query+'&q='+id+'#file-'+id);
  const primary=get('file-'+id),mod=files.get(id);
  assert.equal(primary.querySelector('h3').textContent,mod.name,id);
  assert.equal(primary.querySelector('a.button').href,mod.downloadUrl,id);
  assert.equal(primary.querySelector('a.button').getAttribute('aria-label'),'Download '+mod.name,id);
  statistics.labels++;
  button.click();assert(dialog.open);
  assert.equal(get('pick-version').textContent,game);
  assert.equal(get('pick-one').href,files.get(id).downloadUrl);
  const links=Array.from(dialog.querySelectorAll('.pick-extras a'),a=>Number(a.href.split('/').pop()));
  assert.deepEqual(sort(links),sort(extras));
  statistics.picker++;
  if(!version)continue;
  visit(query+'&q='+version+'#file-'+version);
  button.click();
  assert(!dialog.open && !jump.hidden && button.disabled);
  assert.equal(jump.hash,'#file-'+version);
  const row=get('file-'+version);
  assert(!row.hidden && row.querySelector('a.button').href===files.get(version).downloadUrl);
  assert(!row.textContent.includes('Also tested with'));
  statistics.exact++;
  const wrong=version===legacy?modern:legacy;
  visit(query+'&q='+wrong+'#file-'+wrong);
  assert(button.disabled && jump.hidden && get('file-'+wrong).hidden);
  statistics.conflicts++;
}
for(const [game,id] of [['1.19.2',9366573],['1.20.1',9364743],['1.21.1',9424218]]){
  assert.equal(warnings(game,id,legacy).length,game==="1.19.2"?1:0);
  assert.equal(warnings(game,id,modern)[0].pick,game==="1.19.2"?earliest:legacy);
}
assert.equal(warnings('1.21.1',9859202,water)[0].pick,null);
project.w.close();
assert.deepEqual(errors,[]);
console.log(JSON.stringify(statistics));
