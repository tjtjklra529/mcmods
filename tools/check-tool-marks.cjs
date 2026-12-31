// Check all three More Ores releases and the Workshop companion upgrades.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings,analyzeProfile}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='more-ores-more-fun',project=1699926;
const guide='https://wiki.mcmods.esmp.app/mods/'+slug+'/#tool-marks';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index}=catalog(plan);
const all=JSON.parse(read('catalog.json')).projects.find(p=>p.id===project).files;
const byID=Object.fromEntries(all.map(f=>[f.id,f]));
const cut=all.find(f=>f.storageBlocks),ore=byID[10009611],jars=all.filter(f=>f.role==='Primary');
const masonry=all.find(f=>f.masonryFixes);
const pack=all.find(f=>f.toolMarks),id=pack.id,sorted=a=>[...a].sort((a,b)=>a-b);
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const archives=process.env.MCMODS_MARKS_ROOT;
const counts={id,matched:0,current:0,archived:0,player:0,server:0,wrong:0,scans:0,verifiedBytes:0,realArchives:!!archives};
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
function input(f){
  const pin=f.role==='Primary'?(plan.pins[f.id]||plan.history[f.id].pin)[1]:f.sha256;
  let bytes=pin;
  if(archives && f.role!=="Primary"){
    A.equal(path.basename(f.filename),f.filename);
    bytes=fs.readFileSync(path.join(archives,f.filename));
    A.equal(bytes.length,f.bytes);
    A.equal(pin,crypto.createHash('sha256').update(bytes).digest('hex'));
  }
  return {size:f.bytes,name:f.filename,arrayBuffer:async()=>bytes};
}
async function scan(w,get,...items){
  Object.defineProperty(get('files'),'files',{configurable:true,value:items.map(input)});
  get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
}
async function run(){
  const extra=plan.extras[id], route='projects/'+slug+'/';
  A.equal(all.filter(f=>f.toolMarks).length,1);
  A.equal(pack.parentId,8909876);
  A.deepEqual(extra.companions,[8904791,8909876,10003144]);
  A.deepEqual(pack.compatibleModFileIds,[8904791,10003144]);
  A.deepEqual(pack.environments,['Client']);A.deepEqual(pack.java,[]);
  A.deepEqual(pack.staticPlatforms,[['1.20.1','Fabric'],['1.20.1','Quilt']]);
  A.equal(extra.slot,'optionalToolMarksPackId');A.equal(extra.toolMarksGuide,guide);
  A.deepEqual(pack.toolMarks,{textures:133,tools:84,weapons:49,models:0,packFormat:15});
  A(!pack.testedPlatforms&&!plan.dataPacks[id]&&!plan.builds[id]);
  A.deepEqual(plan.pins[id],[pack.bytes,pack.sha256]);
  if(archives)counts.verifiedBytes=input(pack).size;
  const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const rp=open('resource-packs/','',[]);
  for(const view of [rp.get,get]){
    const row=view('file-'+id);
    A.equal(row.querySelector('h3').textContent,pack.name);
    A.equal(row.querySelector('a.button').href,pack.downloadUrl);
    A(row.querySelector('a[href="'+guide+'"]'));
    A.match(row.textContent,/84 tools.*21 swords.*28 daggers.*mining levels.*untested/);
    A(!/Also tested with|datapacks\//.test(row.textContent));
    A.equal(row.querySelector('.release-check code').textContent,pack.sha256);
  }
  rp.w.close();
  const button=d.querySelector('.project-head .pick-open');
  for(const jar of jars){
    const n=jar.id,loader=jar.loaders[0],row=get('file-'+n),current=n!==8904791;
    const href=guide.replace('#','?mc=1.20.1&loader='+loader+'#');
    A.equal(jar.optionalToolMarksPackId,id);
    A.equal(plan.rows['1.20.1|'+loader][slug]===n,current);
    A(row.querySelector('a[href="'+pack.downloadUrl+'"]'));A(row.querySelector('a[href="'+href+'"]'));
    A.deepEqual(packWarnings(plan,[n,id,cut.id],'1.20.1',index),[]);
    for(const [ids,game] of [[[n,id],'1.20.4'],[[9982079,id],'1.20.1']]){
      const warn=packWarnings(plan,ids,game,index);
      A.equal(warn.length,1);A.equal(warn[0].id,id);A.equal(warn[0].pick,null);counts.wrong++;
    }
    counts.matched++;
    load(w,'/'+route+'?game=1.20.1&loader='+loader+'&q='+n+'#file-'+n);
    button.click();
    if(!current){A(button.hidden&&button.disabled&&!dialog.open);counts.archived++;continue;}
    A(dialog.open);A.equal(get('pick-one').href,jar.downloadUrl);
    A.equal(dialog.querySelector('.pick-tool-marks a').href,guide);
    A.match(dialog.querySelector('.pick-optional').textContent,/133 tool and weapon icons/);
    A.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>+a.href.split('/').pop())),sorted([id,ore.id,cut.id,jar.deepClustersPackId,jar.optionalLensReadingsPackId]));
    counts.current++;
    const page=open('install/','?game=1.20.1&loader='+loader+'&mods='+slug,['profile-archive','install']);
    const find=()=>page.get('extra-list').querySelector('[data-file="'+id+'"]');
    for(const u of [href,pack.downloadUrl,pack.pageUrl]) A(find().querySelector('a[href="'+u+'"]'),u);
    A.match(find().textContent,/84 tools.*21 swords.*28 daggers.*untested/);
    counts.player++;
    await scan(page.w,page.get,pack);
    A.match(page.get('progress').textContent,/ 1 optional\./);
    await scan(page.w,page.get,pack,pack);
    A.match(page.get('results').textContent,/Duplicate/);
    counts.scans++;
    page.get('host').click();
    A(!find());counts.server++;page.w.close();
  }
  w.close();
  A.deepEqual(counts,{id,matched:3,current:2,archived:1,player:2,server:2,wrong:6,scans:2,verifiedBytes:archives?pack.bytes:0,realArchives:!!archives});
  const checks=[
    [10722646,9969187,9969241,10228927],[10717761,9967528,9969241,9982383],[10707256,9969179,9969375,9982455],
    [10705772,9969181,9969241],[10705756,9969171,9969241],[10269135,9969131,9969241,10226368],
    [10268495,9969015,9969241,9982383,10226368],[10001303,9966971,9969241],
    [10730384,9977827,9969241,10018637],[10730380,9969126,9969241,9982383]
  ];
  const files=new Map(JSON.parse(read('catalog.json')).projects.flatMap(p=>p.files.map(f=>[f.id,f])));
  const pages={};
  let restored=0,preserved=0;
  for(const [latest,earlier,...packs] of checks){
    const key=latest===10001303?'grand-workshop-hearthworks':'grand-workshop';
    const page=pages[key]??=open('projects/'+key+'/','',[]);
    const current=files.get(latest), previous=files.get(earlier);
    A(plan.history[earlier]&&plan.builds[latest]);
    for(const n of packs){
      const extra=plan.extras[n],art=files.get(n);
      A.equal(current[extra.slot],n);A.equal(previous[extra.slot],n);
      A(art.checkedCompanions.includes(latest));
      A(art.porterToolbox ? plan.builds[latest].porterAlternative===n : plan.builds[latest].optional.includes(n));
      A(page.get('file-'+latest).querySelector('a[href="'+art.downloadUrl+'"]'));
      for(const row of [current,previous]){
        A(extra.companions.includes(row.id));
        A.deepEqual(packWarnings(plan,[row.id,n],row.gameVersions[0],index),[]);
      }
      if([10730384,10730380].includes(latest))preserved++;else restored++;
    }
  }
  for(const page of Object.values(pages))page.w.close();
  A.equal(restored,14);A.equal(preserved,4);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify({...counts,restored,preserved}));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
