// Compare the installer with the primary files in the website catalog.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const {shulkerAdvice}=require('../assets/install.js');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const html=read('install/index.html'),source=read('assets/install.js');
const data=JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const cat=JSON.parse(read('catalog.json')).projects;
const cq=cat.find(p=>p.id===1720494),iw=cat.find(p=>p.id===1699936);
const warnings=ids=>shulkerAdvice(data,ids).map(o=>o.kind);
const HAS='[data-shulker-advice]';
const errors=[];
let comparisons=0,exact=0,plans=0;
for(const a of cq.files){
  for(const b of iw.files){
    const paired=[a,b].every(f=>f.role==='Primary'&&f.loaders.includes('Fabric')) &&
        a.gameVersions.some(v=>b.gameVersions.includes(v));
    const expected=paired?['pair']:b.id===9030711?['snapshot']:[];
    for(const ids of [[a.id,b.id],[b.id,a.id,b.id]])assert.deepEqual(warnings(ids),expected);
    comparisons++;
    if(paired)exact++;
  }
}
assert.equal(comparisons,3456);assert.equal(exact,123);
assert.deepEqual(warnings([]),[]);
assert.deepEqual(warnings([9982079]),[]);
assert.deepEqual(warnings([9859202]),[]);
assert.deepEqual(warnings([9982079,9859202,9030711]),['pair','snapshot']);
for(const p of [cq,iw]){
  const win=new JSDOM(read('projects/'+p.slug+'/index.html')).window;
  const header=win.document.querySelector('.project-head '+HAS);
  assert(header.textContent.includes(data.shulkerAdvice.pair));
  assert.equal(header.querySelector('a').href,data.projects[p.slug].guide+'#shulker-boxes-and-dyes');
  const snapshots=win.document.querySelectorAll('[data-shulker-advice="snapshot"]');
  assert.equal(snapshots.length,Number(p===iw));
  if(p===iw)assert(snapshots[0].closest('#file-9030711'));
  win.close();
}
function launch(game,mods){
  const w=new JSDOM(html,{url:'https://mcmods.esmp.app/install/?'+new URLSearchParams({game,loader:'Fabric',mods})+'#downloads',
    runScripts:'outside-only',virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(String(e)))}).window;
  Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:()=>assert.fail('unexpected request')});
  Object.defineProperty(w.crypto,'subtle',{value:require('node:crypto').webcrypto.subtle});
  w.eval(read('assets/profile-archive.js'));w.eval(source);return w;
}
async function run(){
  for(const [pair,available] of Object.entries(data.rows)){
    if(!available[cq.slug]||!available[iw.slug])continue;
    const w=launch(pair.split('|')[0],cq.slug+','+iw.slug);
    const get=id=>w.document.getElementById(id);
    const notes=get('notice').querySelectorAll(HAS);
    assert.equal(notes.length,1,pair);assert.equal(notes[0].dataset.shulkerAdvice,'pair');
    const guide=notes[0].querySelector('a').href;
    const [mc,loader]=pair.split('|');
    assert.equal(guide,'https://wiki.mcmods.esmp.app/mods/carry-quarry/?'+new URLSearchParams({mc,loader})+'#shulker-boxes-and-dyes');
    let copy='';
    w.navigator.clipboard={writeText:s=>{copy=s;}};
    get('copy-list').click();
    assert.equal(copy.split(data.shulkerAdvice.pair).length,2,pair);
    assert.equal(copy.split(guide).length,2,pair);
    for(const id of [available[cq.slug],available[iw.slug]])assert(copy.includes('/download/'+id));
    get('clear').click();
    assert.equal(w.document.querySelectorAll(HAS).length,0);
    plans++;
    w.close();
  }
  assert.equal(plans,13);
  const win=launch('1.21.1',cq.slug),get=id=>win.document.getElementById(id);
  const before=get('downloads').innerHTML;
  assert.equal(get('notice').querySelectorAll(HAS).length,0);
  const entry=(id,required=true)=>({fileID:id,projectID:data.ownerByFile[id],required});
  let imports=0;
  async function check(ids,expected,game='1.21.1'){
    const manifest={manifestType:'minecraftModpack',manifestVersion:1,minecraft:{version:game,modLoaders:[{id:'fabric-0.19.5',primary:true}]},
      files:ids.map(f=>typeof f==='number'?entry(f):f)};
    const file=new File([JSON.stringify(manifest)],'manifest.json');
    Object.defineProperty(get('profile-file'),'files',{value:[file],configurable:true});
    get('profile-file').dispatchEvent(new win.Event('change'));
    for(let i=0;i<200 && get('profile-status').textContent.includes('Reading');i++)await new Promise(r=>setTimeout(r,5));
    const notes=get('profile-review').querySelectorAll(HAS);
    assert.deepEqual(Array.from(notes,e=>e.dataset.shulkerAdvice),expected);
    assert.equal(get('downloads').innerHTML,before);
    get('profile-clear').click();assert.equal(get('profile-review').querySelectorAll(HAS).length,0);
    imports++;
  }
  await check([9982079,9859202],['pair']);
  await check([9982079,entry(9859202,false)],[]);
  await check([entry(9982079,false),9859202],[]);
  await check([9982079,9858754],[]);
  await check([9982079,9859202,9859202],['pair']);
  await check([9030711],['snapshot'],'26.3 Snapshot 6');
  await check([entry(9030711,false)],[],'26.3 Snapshot 6');
  await check([9858587],[],'26.3 Snapshot 6');
  await check([9039426],[],'26.3 Snapshot 6');
  await check([{fileID:9982079,projectID:1699936,required:true},9859202],[]);
  win.close();
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({comparisons,exact,plans,imports}));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
