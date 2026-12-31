// Check Carry & Quarry Material Shapes without fetching or opening a file in Minecraft.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings,resolve,serverPlan}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='carry-quarry';
const route=n=>'https://wiki.mcmods.esmp.app/mods/carry-quarry/?shapes='+n+'#material-shapes';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const options=JSON.parse(new JSDOM(read('index.html')).window.document.getElementById('download-options').textContent);
const {index}=catalog(plan);
const projects=JSON.parse(read('catalog.json')).projects;
const all=projects.flatMap(p=>p.files),byID=Object.fromEntries(all.map(f=>[f.id,f]));
const picks=all.filter(f=>f.materialShapes).map(f=>f.id),sorted=a=>[...a].sort((a,b)=>a-b);
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const proofRoot=process.env.MCMODS_SHAPES_ROOT;
const proof=proofRoot && JSON.parse(fs.readFileSync(path.join(proofRoot,'audit/CHECKS.json'),'utf8'));
const counts={current:0,archived:0,runtime:0,staticOnly:0,jars:0,packs:0,blocked:0,scans:0,wrong:0,verifiedBytes:0};
function open(section,query,scripts=[]){
  const w=new JSDOM(read(section+'index.html'),{url:base+section+query,runScripts:'outside-only',virtualConsole:vc}).window;
  const get=id=>w.document.getElementById(id);
  const dialog=get('download-picker');
  if(dialog){dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};}
  w.fetch=w.open=(...args)=>{requests.push(args[0]);throw Error('Network attempt')};
  Object.defineProperty(w.crypto,'subtle',{value:{digest:async (alg,value)=>crypto.createHash('sha256').update(value).digest()}});
  for(const name of scripts)w.eval(read('assets/'+name+'.js'));
  return {w,d:w.document,get,dialog};
}
function load(w,suffix){
  w.history.replaceState({},'',suffix);
  w.dispatchEvent(new w.PopStateEvent('popstate'));
}
const bytes={};
async function scan(w,get,p){
  if(!bytes[p.id])return;
  const file={size:p.bytes,name:p.filename,arrayBuffer:async()=>bytes[p.id]};
  Object.defineProperty(get('files'),'files',{configurable:true,value:[file]});
  get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
  A.match(get('progress').textContent,/ 1 optional\./);counts.scans++;
}
async function choices(pair,keys,p,n){
  const [game,loader]=pair.split('|');
  const q='?game='+game+'&loader='+loader+'&mods='+keys.join(',');
  const {w,get}=open('install/',q,['install']);
  for(const server of [false,true]){
    if(server)get('host').click();
    const rows=[...get('extra-list').children].filter(e=>picks.includes(Number(e.dataset.file)));
    A.equal(rows.length,server?0:1,q);
    if(!server){
      const el=rows[0];A.equal(Number(el.dataset.file),p.id);
      A(el.querySelector('a[href="'+route(n)+'"]'),q+' '+n);
      A(el.textContent.includes('seven ingredients'));
      A.equal(el.textContent.includes('checked offline'),p.checkedCompanions.includes(n));
    }
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    A.equal(text.split(p.downloadUrl).length,server?1:2);
    A.equal(text.split(route(n)).length,server?1:2);

    if(!server)await scan(w,get,p);
  }
  w.close();
}

async function run(){
  A.equal(all.length,957);A.equal(picks.length,10);
  const rp=open('resource-packs/',''), page=open('projects/'+slug+'/','');
  for(const id of picks){
    const p=byID[id],extra=plan.extras[id];
    A.equal(extra.slot,'optionalPackId');
    A.deepEqual(extra.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A.deepEqual(extra.companions,sorted([...p.checkedCompanions,...p.runtimeCompanions]));
    A.deepEqual(extra.shapesRoutes,p.shapesRoutes);A.equal(p.role,'Resource pack');
    A.equal(rp.get('file-'+id).querySelector('a.button').href,p.downloadUrl);
    for(const doc of [rp,page]){
      const row=doc.get('file-'+id);
      A(row.querySelector('a[href="'+route(p.parentId)+'"]'));
      A(row.querySelector('a[href$="#recognize-ingredients-with-material-shapes"]'));
    }
    A.equal(p.sha256,plan.pins[id][1]);
    if(proof){
      A.deepEqual(extra.companions,sorted(proof.packs[id].ids));
      bytes[id]=fs.readFileSync(path.resolve(proofRoot,'../..',proof.packs[id].archive));
      A.equal(bytes[id].length,p.bytes);
      A.equal(crypto.createHash('sha256').update(bytes[id]).digest('hex'),p.sha256);
      counts.verifiedBytes+=p.bytes;
    }
    counts.packs++;
  }
  rp.w.close();
  for(const f of projects.find(p=>p.slug===slug).files.filter(f=>f.role==='Primary')){
    const n=f.id,p=byID[f.optionalPackId],pick=options[slug].files[n];
    const game=f.gameVersions[0],pair=game+'|'+f.loaders[0],row=page.get('file-'+n);
    A(p.materialShapes);A.equal(p.shapesRoutes[n],route(n));counts.jars++;
    A(p.gameVersions.includes(game));A(p.loaders.includes(f.loaders[0]));
    A.equal(plan.extras[p.id].shapesPairs[n],pair);
    A.equal(row.querySelectorAll('a[href="'+p.downloadUrl+'"]').length,1,f.name);
    A.equal(row.querySelectorAll('a[href="'+route(n)+'"]').length,1,f.name);
    const tested=p.runtimeCompanions.includes(n);
    counts[tested?'runtime':'staticOnly']++;
    if(proof){A.equal(proof.files[n].runtime,tested);A.equal(proof.files[n].pack,p.id);}
    A.equal(row.textContent.includes('Assets checked offline.'),!tested);
    A.deepEqual(packWarnings(plan,[n,p.id],game,index),[]);
    for(const wrong of picks.filter(k=>k!==p.id)){
      A.equal(packWarnings(plan,[n,wrong],game,index)[0].pick,p.id);
      counts.wrong++;
    }
    if(!pick){A(!plan.builds[n]);counts.archived++;continue;}
    counts.current++;
    A.equal(pick.optional.filter(o=>o[1]===p.downloadUrl).length,1);
    A.equal(pick.shapesGuide,route(n));
    const result=resolve(plan,pair,[slug]);
    A.deepEqual(result.optional,[p.id]);
    A.deepEqual(serverPlan(plan,result).optional,[]);
    await choices(pair,[slug],p,n);
  }
  page.w.close();
  const correct='?game=1.21&loader=NeoForge&mods=carry-quarry&shapes=10265204';
  for(const suffix of [correct,correct.replace('1.21','1.21.1'),correct.replace('NeoForge','Fabric'),
      correct.replace('10265204','9974261'),correct+'&shapes=10265204',correct+'&side=server',
      correct.replace('1.21',''),correct.replace('NeoForge',''),correct.replace('carry-quarry','')]){
    const {w,get}=open('install/',suffix,['install']);
    const rows=[...get('extra-list').children].filter(e=>picks.includes(Number(e.dataset.file)));
    A.deepEqual(rows.map(e=>Number(e.dataset.file)),suffix===correct?[9965246]:[],suffix);
    if(suffix!==correct)counts.blocked++;
    w.close();
  }
  A.deepEqual([counts.current,counts.archived,counts.runtime,counts.staticOnly,counts.wrong,counts.blocked],
    [19,21,26,14,360,8]);
  A.equal(counts.scans,proof?19:0);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
