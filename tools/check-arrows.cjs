// Check Floor Marker Arrows without fetching or opening a file in Minecraft.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings,resolve,serverPlan}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='grand-workshop',atelier=slug+'-atelier';
const route=n=>'https://wiki.mcmods.esmp.app/mods/'+(byID[n].edition?'grand-workshop':'grand-workshop-signalworks')+'/?arrows='+n+'#floor-marker-arrows';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const options=JSON.parse(new JSDOM(read('index.html')).window.document.getElementById('download-options').textContent);
const {index}=catalog(plan);
const projects=JSON.parse(read('catalog.json')).projects;
const all=projects.flatMap(p=>p.files),byID=Object.fromEntries(all.map(f=>[f.id,f]));
const picks=all.filter(f=>f.floorMarkerArrows).map(f=>f.id),sorted=a=>[...a].sort((a,b)=>a-b);
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const proofRoot=process.env.MCMODS_ARROWS_ROOT;
const proof=proofRoot && JSON.parse(fs.readFileSync(path.join(proofRoot,'audit/CHECKS.json'),'utf8'));
const counts={current:0,archived:0,standalone:0,complete:0,atelier:0,profiles:0,serverZIPs:0,plans:0,scans:0,wrong:0,verifiedBytes:0};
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
      A(el.textContent.includes('chevron'));
      A.equal(el.textContent.includes('checked offline'),![9364813,9984923].includes(n));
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
  A.equal(all.length,895);A.equal(picks.length,3);
  const rp=open('resource-packs/','');
  for(const id of picks){
    const p=byID[id],extra=plan.extras[id],group=p.floorMarkerArrows;
    A.equal(extra.slot,'floorMarkerArrowsPackId');
    A.deepEqual(extra.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A.deepEqual(extra.arrowRoutes,p.arrowRoutes);A.equal(p.role,'Resource pack');
    A.equal(rp.get('file-'+id).querySelector('a.button').href,p.downloadUrl);
    if(id===10019478){
      A.deepEqual(p.testedPlatforms,[['1.20.1','Fabric'],['1.20.1','Quilt']]);
      A.deepEqual(p.checkedPlatforms,[['1.20.1','Forge']]);
    } else A(!p.testedPlatforms && p.staticPlatforms.length);
    if(proof){
      A.deepEqual(extra.companions,sorted(proof.groups[group].ids));
      const file=id===10019478?path.resolve(proofRoot,'../..',proof.baseline.archive):path.join(proofRoot,group,p.filename);
      bytes[id]=fs.readFileSync(file);
      A.equal(bytes[id].length,p.bytes);
      A.equal(crypto.createHash('sha256').update(bytes[id]).digest('hex'),plan.pins[id][1]);
      counts.verifiedBytes+=p.bytes;
    }
  }
  rp.w.close();
  for(const key of [slug,slug+'-signalworks',atelier]){
    const page=open('projects/'+key+'/',null);
    const entries=projects.find(p=>p.slug===key).files;
    for(const f of entries){
      const n=f.id,p=byID[f.floorMarkerArrowsPackId||f.arrowClientPack];
      const pick=options[key].files[n];
      if(f.role==='Server pack'){A(!p);counts.serverZIPs++;continue;}
      if(f.role!=='Primary'||key===slug&&f.edition!=='Complete'){A(!p);continue;}
      A(p,f.name);
      const target=f.arrowComplete||n,guide=route(target),row=page.get('file-'+n);
      A.equal(p.arrowRoutes[n],guide);
      A.equal(row.querySelectorAll('a[href="'+p.downloadUrl+'"]').length,1,f.name);
      A.equal(row.querySelectorAll('a[href="'+guide+'"]').length,1,f.name);
      if(pick){
        A.equal(pick.optional.filter(o=>o[1]===p.downloadUrl).length,1);
        A.equal(pick.arrowsGuide,guide);
      }
      if(key===atelier){
        A(plan.atelier.find(a=>a.id===n).files.includes(target));
        A.equal(byID[target].floorMarkerArrowsPackId,p.id);
        if(pick){A(pick.server&&!options[key].files[pick.server].arrowsGuide);counts.profiles++;}
        counts.atelier++;continue;
      }
      const game=f.gameVersions[0],pair=game+'|'+f.loaders[0];
      counts[key===slug?'complete':'standalone']++;
      if(proof)A(proof.files[n].compatible&&proof.files[n].group===p.floorMarkerArrows);
      A.deepEqual(packWarnings(plan,[n,p.id],game,index),[]);
      for(const wrong of picks.filter(k=>k!==p.id)){
        A.equal(packWarnings(plan,[n,wrong],game,index)[0].pick,p.id);
        counts.wrong++;
      }
      if(!pick){A(!plan.builds[n]);counts.archived++;continue;}
      counts.current++;
      const mod=key===slug?slug+'-complete':key;
      const result=resolve(plan,pair,[mod]);
      A.deepEqual(result.optional.filter(i=>picks.includes(i)),[p.id]);
      A.deepEqual(serverPlan(plan,result).optional,[]);
      if(key!==slug)A(result.autoCore);
      await choices(pair,[mod],p,n);
      counts.plans++;
    }
    page.w.close();
  }
  A.deepEqual([counts.current,counts.archived,counts.complete,counts.standalone,counts.atelier,counts.profiles,counts.plans,counts.wrong],
    [41,68,87,22,7,4,41,218]);
  A.equal(counts.scans,proof?41:0);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
