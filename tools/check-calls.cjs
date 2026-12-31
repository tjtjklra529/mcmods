// Test exact Cinder Calls and Relic Outlines matches, plus the eight Complete recipe advisories.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings,analyzeProfile}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',wiki='https://wiki.mcmods.esmp.app/mods/';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index}=catalog(plan);
const projects=JSON.parse(read('catalog.json')).projects;
const all=projects.flatMap(p=>p.files),byID=Object.fromEntries(all.map(f=>[f.id,f]));

const calls=all.find(f=>f.cinderCalls==='1.20-26.3'),outlines=byID[9972876],egg=byID[10718205];
const root=process.env.MCMODS_CALLS_ROOT, slug='cinder-tyrant', guide=wiki+slug+'/';
const sorted=a=>[...a].sort((a,b)=>a-b);
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const counts={id:calls.id,current:0,archived:0,excluded:0,outlines:0,egg:0,wrong:0,scans:0,verifiedBytes:0,repairs:0};
function open(page,query,scripts){
  const w=new JSDOM(read(page+'index.html'),{url:base+page+query,runScripts:'outside-only',virtualConsole:vc}).window;
  const get=id=>w.document.getElementById(id);
  const dialog=get('download-picker');
  if(dialog){dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};}
  w.fetch=w.open=(...args)=>{requests.push(args[0]);throw Error('Network attempt')};
  Object.defineProperty(w.crypto,'subtle',{value:{digest:async (alg,value)=>{
    A.equal(alg,'SHA-256');
    return typeof value==='string'?Buffer.from(value,'hex'):crypto.createHash('sha256').update(value).digest();
  }}});
  for(const name of scripts)w.eval(read('assets/'+name+'.js'));
  return {w,d:w.document,get,dialog};
}
function load(w,suffix){
  w.history.replaceState({},'',suffix);
  w.dispatchEvent(new w.PopStateEvent('popstate'));
}
async function scan(w,get,...items){
  Object.defineProperty(get('files'),'files',{configurable:true,value:items.map(input)});
  get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
}
function input(pack){
  let bytes=pack.sha256;
  if(root&&pack===calls){
    A.equal(path.basename(pack.filename),pack.filename);
    bytes=fs.readFileSync(path.join(root,calls.cinderCalls,pack.filename));
    A.equal(bytes.length,pack.bytes);
    A.equal(crypto.createHash('sha256').update(bytes).digest('hex'),pack.sha256);
    counts.verifiedBytes=bytes.length;
  }
  return {size:pack.bytes,name:pack.filename,arrayBuffer:async()=>bytes};
}
const callURL=n=>guide+'?callsFile='+n+'#cinder-calls';
const outURL=n=>guide+'?outlineFile='+n+'#cinder-relic-outlines';
async function install(file,options) {
  const q='?'+new URLSearchParams({game:file.gameVersions[0],loader:file.loaders[0],mods:slug});
  const {w,get}=open('install/',q,['install']);
  const rows=list=>sorted([...get(list).children].map(r=>Number(r.dataset.file)));
  for(const server of [false,true]){
    if(server)get('host').click();
    A.deepEqual(rows('extra-list'),server?[]:sorted(options));
    const required=rows('required');
    A(required.includes(file.id)&&!required.some(id=>options.includes(id)));
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const url of [calls.downloadUrl,outlines.downloadUrl,callURL(file.id),outURL(file.id)])A.equal(text.includes(url),!server,url);
    A.equal(text.includes(egg.downloadUrl),!server&&options.includes(egg.id));
    if(!server){
      await scan(w,get,calls);
      A.match(get('progress').textContent,/ 1 optional\./);
      await scan(w,get,calls,calls);
      A.match(get('results').textContent,/Duplicate/);
      counts.scans++;
    }
  }
  w.close();
}
async function run(){
  const {id}=calls;
  const older=all.filter(f=>f.cinderCalls&&f!==calls);
  const oldRoot=process.env.MCMODS_CALLS_HISTORICAL_ROOT;
  A.equal(older.length,12);
  const covered=new Set();
  for(const pack of older){
    const extra=plan.extras[pack.id];
    A.deepEqual(plan.pins[pack.id],[pack.bytes,pack.sha256]);
    A.deepEqual(pack.environments,['Client']);
    A.deepEqual(pack.languageSettings,calls.languageSettings);
    A.equal(extra.slot,'optionalCinderCallsPackId');
    A.equal(extra.url,pack.downloadUrl);
    A.equal(pack.gameVersions.at(-1),pack.cinderCalls.split('-').at(-1));
    A.equal(byID[pack.parentId].gameVersions[0],pack.gameVersions.at(-1));
    A.deepEqual(extra.companions,sorted([pack.parentId,...pack.compatibleModFileIds]));
    A(!pack.testedPlatforms&&!plan.dataPacks[pack.id]&&!plan.builds[pack.id]);
    const chat=pack.cinderCalls==='1.6.1-1.7.10';
    if(chat){
      A.equal(pack.parentId,9578413);
      A.equal(extra.companions.length,12);
      A.match(extra.hint,/chat warnings in 16 language settings.*Ornithe Fabric on 1\.7\.9/i);
      A.doesNotMatch(extra.hint,/world border/i);
    }
    const local=chat?process.env.MCMODS_CALLS_CHAT_ROOT:oldRoot;
    if(local){
      const bytes=fs.readFileSync(path.join(local,chat?'':pack.cinderCalls,pack.filename));
      A.equal(bytes.length,pack.bytes);
      A.equal(crypto.createHash('sha256').update(bytes).digest('hex'),pack.sha256);
    }
    for(const n of extra.companions){
      A(!covered.has(n));covered.add(n);
      const source=byID[n], game=source.gameVersions[0], loader=source.loaders[0];
      A.equal(source.optionalCinderCallsPackId,pack.id);
      A.equal(plan.rows[game+'|'+loader][slug],n);
      A.equal(pack.callsRoutes[n],callURL(n));
      A.equal(extra.callsRoutes[n],callURL(n));
      A.deepEqual(plan.builds[n].optional,sorted([pack.id,source.cinderRelicsPackId].filter(Boolean)));
      A.deepEqual(packWarnings(plan,[pack.id,n],game,index),[]);
      for(const other of older.filter(o=>o!==pack))
        A(packWarnings(plan,[other.id,n],game,index).some(msg=>msg.id===other.id));
      const q='?'+new URLSearchParams({game,loader,mods:slug});
      const {w,get}=open('install/',q,['install']);
      const rows=list=>sorted([...get(list).children].map(r=>Number(r.dataset.file)));
      A.deepEqual(rows('extra-list'),plan.builds[n].optional);
      A(get('extra-list').querySelector('a[href="'+callURL(n)+'"]'));
      A(!rows('required').includes(pack.id));
      get('copy-list').click();await new Promise(r=>setImmediate(r));
      A(get('copy-fallback').value.includes(pack.downloadUrl));
      get('host').click();
      A.deepEqual(rows('extra-list'),[]);
      get('copy-list').click();await new Promise(r=>setImmediate(r));
      A(!get('copy-fallback').value.includes(pack.downloadUrl));
      w.close();
    }
  }
  A.equal(covered.size,63);
  A.equal(all.filter(f=>f.optionalCinderCallsPackId).length,122);

  A.equal(all.length,951);
  A.equal(calls.parentId,9862301);
  A.equal(new Set(calls.languageSettings).size,16);
  A.equal(calls.cinderCalls,'1.20-26.3');
  A.deepEqual(calls.environments,['Client']);A.deepEqual(calls.java,[]);
  A.equal(calls.staticPlatforms.length,29);
  A.equal(calls.gameVersions.length,24);
  A(!calls.testedPlatforms&&!plan.dataPacks[id]&&!plan.builds[id]);
  A.deepEqual(plan.pins[id],[calls.bytes,calls.sha256]);
  A.equal(plan.extras[id].slot,'optionalCinderCallsPackId');
  A.equal(plan.extras[id].companions.length,59);
  A.equal(plan.extras[outlines.id].companions.length,35);
  A.equal(outlines.checkedCompanions.length,15);
  A.equal(outlines.testedPlatforms.length,19);
  A.equal(outlines.checkedPlatforms.length,10);
  A.deepEqual(plan.extras[egg.id].companions,sorted(Object.values(egg.emberEggProfiles).flatMap(e=>e.fileIds)));
  const mods=projects.find(p=>p.id===1762839);
  const route='projects/'+slug+'/';
  const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
  const rp=open('resource-packs/','',[]);
  for(const view of [get,rp.get]){
    const row=view('file-'+id);
    A.equal(row.querySelector('a.button').href,calls.downloadUrl);
    A(row.querySelector('a[href="'+guide+'#cinder-calls"]'));
    A(!row.textContent.includes('Also tested with'));
    A.match(row.textContent,/16 language settings.*11 messages.*17.*resourcepacks.*untested/);
    A.equal(row.querySelector('.release-check code').textContent,calls.sha256);
    const art=view('file-'+outlines.id);
    A.match(art.textContent,/15 additional matches were checked offline/);
  }
  rp.w.close();
  for(const file of all)if(file.optionalCinderCallsPackId)A.equal(file.role==='Primary'&&mods.files.includes(file),true);
  for(const file of mods.files.filter(f=>f.role==='Primary')){
    const n=file.id,game=file.gameVersions[0],loader=file.loaders[0],row=get('file-'+n);
    const modern=/^(1\.2[01](\.|$)|26\.)/.test(game);
    const hasArt=!!file.optionalPackId;
    A.equal(file.optionalCinderCallsPackId===id,modern);
    A.equal(!!row.querySelector('a[href="'+calls.downloadUrl+'"]'),modern);
    A.equal(!!row.querySelector('a[href="'+outlines.downloadUrl+'"]'),hasArt);
    if(!modern){counts.excluded++;continue;}
    A.equal(calls.callsRoutes[n],callURL(n));
    A(row.querySelector('a[href="'+callURL(n)+'"]'));
    A.equal(plan.extras[id].callsRoutes[n],callURL(n));
    const options=[id];
    if(hasArt){
      A.equal(file.optionalPackId,outlines.id);
      A(row.querySelector('a[href="'+outURL(n)+'"]'));
      A.equal(plan.extras[outlines.id].outlineRoutes[n],outURL(n));
      options.push(outlines.id);counts.outlines++;
    }else{
      A(!outlines.outlineRoutes[n]);
      A(packWarnings(plan,[n,outlines.id],game,index).some(msg=>msg.id===outlines.id));
      counts.wrong++;
    }
    if(file.emberEggPackId){options.push(egg.id);counts.egg++;}
    A.deepEqual(packWarnings(plan,[n,...options],game,index),[]);
    load(w,'/'+route+'?'+new URLSearchParams({game,loader,q:n})+'#file-'+n);
    button.click();
    if(!plan.builds[n]){
      A(plan.history[n]&&!dialog.open&&button.disabled&&jump.hash==='#file-'+n,n);
      counts.archived++;
      continue;
    }
    A(hasArt);A(dialog.open);A.equal(get('pick-one').href,file.downloadUrl);
    A.equal(dialog.querySelector('.pick-calls a').href,callURL(n));
    A.equal(dialog.querySelector('.pick-outlines a').href,outURL(n));
    A.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>+a.href.split('/').pop())),sorted(options));
    await install(file,options);
    counts.current++;
  }
  w.close();
  A.equal(counts.current,29);A.equal(counts.archived,30);A.equal(counts.outlines,35);A.equal(counts.egg,13);
  A.equal(counts.excluded,80);A.equal(counts.wrong,24);A.equal(counts.scans,29);
  const fixed=new Set([10256652,10253738,10226494,9969190,9969188,9969186,9969159,9969021]);
  const goal='On this release, 80 Cabinetry, Gallery and Signalworks recipes share ingredients. Blueprints gives each result a distinct crafting layout at the same cost.';
  const gw=open('projects/grand-workshop/','',[]);
  const picks=JSON.parse(read('index.html').split('id="download-options" type="application/json">')[1].split('</script>')[0])['grand-workshop'];
  for(const file of projects.find(p=>p.id===1700306).files.filter(f=>f.role==='Primary')){
    const yes=fixed.has(file.id);
    A.equal(gw.get('file-'+file.id).textContent.includes(goal),yes,file.id);
    const row=picks.files[file.id];
    A.equal(!!row?.dataPacks?.some(pack=>pack.hint.includes(goal)),yes);
    const hint=plan.dataPacks[file.optionalDataPackId]?.recipeRepairs?.[file.id];
    A.equal(hint,yes?goal:undefined);
    if(yes)counts.repairs++;
  }
  gw.w.close();
  A.equal(counts.repairs,8);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
