// Check German names without fetching or opening a file in Minecraft.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings,resolve,serverPlan}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='grand-workshop',atelier=slug+'-atelier';
const route=n=>'https://wiki.mcmods.esmp.app/mods/grand-workshop/?germanFile='+n+'#use-german-names';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const options=JSON.parse(new JSDOM(read('index.html')).window.document.getElementById('download-options').textContent);
const {index}=catalog(plan);
const projects=JSON.parse(read('catalog.json')).projects;
const all=projects.flatMap(p=>p.files),byID=Object.fromEntries(all.map(f=>[f.id,f]));
const picks=[9982383,9982455],sorted=a=>[...a].sort((a,b)=>a-b);
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const proofRoot=process.env.MCMODS_GERMAN_ROOT;
const proof=proofRoot && JSON.parse(fs.readFileSync(path.join(proofRoot,'audit/CHECKS.json'),'utf8'));
const seat=[10705756,10705772,10707256];
const note='The seat label stays in English on this release.';
const counts={current:0,archived:0,earlierBeta:0,native:0,seat:0,plans:0,autoCore:0,wrong:0,atelier:0,serverZIPs:0,modulesTogether:0,scans:0,verifiedBytes:0};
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
      A(el.textContent.includes('Deutsch (Deutschland)'));
      A.equal(el.textContent.includes(note),seat.includes(n));
    }
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    A.equal(text.split(p.downloadUrl).length,server?1:2);
    A.equal(text.split(route(n)).length,server?1:2);
    A.equal(text.includes(note),!server&&seat.includes(n));
    if(!server)await scan(w,get,p);
  }
  w.close();
}
async function run(){
  const home=open('','?q=auf+deutsch',['release-index','picker','filter']);
  for(const id of picks){
    const p=byID[id],extra=plan.extras[id],legacy=id===9982455;
    A.equal(p.workshopGermanNames,legacy?'1.19.2':'1.20.1-26.3');
    A.equal(extra.slot,'germanNamesPackId');
    A.equal(p.mappings,legacy?929:909);
    A.equal(p.testedPlatforms.length,legacy?1:3);
    A.equal((p.checkedPlatforms||[]).length,legacy?0:20);
    A.deepEqual(extra.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A.equal(extra.companions.length,legacy?18:257);
    A.equal(Object.keys(extra.germanRoutes).length,legacy?7:139);
    if(proof){
      A.deepEqual(extra.companions,sorted(proof.packs[id].ids));
      bytes[id]=fs.readFileSync(path.join(proofRoot,'../../',proof.packs[id].archive));
      A.equal(bytes[id].length,p.bytes);
      A.equal(crypto.createHash('sha256').update(bytes[id]).digest('hex'),plan.pins[id][1]);
      counts.verifiedBytes+=p.bytes;
    }
    for(const [game,loader] of p.testedPlatforms.concat(p.checkedPlatforms||[])){
      load(home.w,'/?q=auf+deutsch&game='+game+'&loader='+loader);
      const links=[...home.d.querySelectorAll('[data-pack-match]:not([hidden])')];
      A.deepEqual(links.map(row=>Number(row.dataset.id)),[id],game+loader);
    }
  }
  home.w.close();
  for(const project of projects.filter(p=>p.slug.startsWith(slug))){
    const key=project.slug, page=open('projects/'+key+'/','');
    for(const f of project.files){
      const n=f.id, row=page.get('file-'+n);
      const links=picks.filter(i=>row.querySelector('a[href="'+byID[i].downloadUrl+'"]'));
      if(f.role!=='Primary'){
        if(!picks.includes(n))A.deepEqual(links,[]);
        if(f.role==='Server pack'){A(!f.germanClientPack);counts.serverZIPs++;}
        continue;
      }
      const game=f.gameVersions[0],loader=f.loaders[0],pair=game+'|'+loader;
      const p=byID[game==='1.19.2'?9982455:9982383];
      A.deepEqual(links,[p.id]);A.equal(p.germanRoutes[n],route(n));
      A(row.querySelector('a[href="'+route(n)+'"]'));
      A.equal(row.textContent.includes(note),seat.includes(n));
      const pick=options[key].files[n];
      if(pick){
        A.equal(pick.germanGuide,route(n));
        A.equal(pick.optional.filter(o=>o[1]===p.downloadUrl).length,1);
        A.equal(pick.optionalHint.includes(note),seat.includes(n));
      }
      if(key===atelier){
        const manifest=plan.atelier.find(row=>row.id===n);
        A.equal(f.germanClientPack,p.id);A(!f.germanNamesPackId);
        A.equal(manifest.files.filter(i=>plan.extras[p.id].companions.includes(i)).length,1);
        if(pick)A(pick.server&&!options[key].files[pick.server].germanGuide);
        counts.atelier++;continue;
      }
      if(key===slug&&!f.edition){A(!pick);A.equal(f.channel,'Beta');counts.earlierBeta++;}
      A.equal(f.germanNamesPackId,p.id);
      A.deepEqual(packWarnings(plan,[n,p.id],game,index),[]);
      A.equal(packWarnings(plan,[n,picks.find(k=>k!==p.id)],game,index)[0].pick,p.id);
      counts.wrong++;
      if(proof)A.equal(proof.files[n].englishNamesPack,f.worktableNamesPackId||null);
      if(!p.checkedCompanions.includes(n))counts.native++;
      if(!pick){A(!plan.builds[n]);counts.archived++;continue;}
      counts.current++;if(seat.includes(n))counts.seat++;
      const mod=key===slug?slug+'-'+f.edition.toLowerCase():key;
      const result=resolve(plan,pair,[mod]);
      A.equal(result.optional.filter(i=>picks.includes(i)).length,1);
      A.equal(result.optional.includes(p.id),true);A.deepEqual(serverPlan(plan,result).optional,[]);
      if(key!==slug){A(result.autoCore);counts.autoCore++;}
      if(seat.includes(n)||key!==slug&&loader!=='Fabric'&&key.endsWith('hearthworks'))await choices(pair,[mod],p,n);
      counts.plans++;
    }
    page.w.close();
  }
  for(const [pair,row] of Object.entries(plan.rows)){
    const mods=Object.keys(row).filter(k=>k.startsWith(slug+'-')&&![slug+'-core',slug+'-complete'].includes(k));
    if(mods.length<2)continue;
    const p=byID[byID[row[mods[0]]].germanNamesPackId];
    await choices(pair,mods,p,row[mods[0]]);counts.modulesTogether++;
  }
  A.deepEqual([counts.current,counts.archived,counts.native,counts.earlierBeta,counts.autoCore,counts.atelier,counts.serverZIPs,counts.seat,counts.wrong],[139,136,8,9,93,7,4,3,275]);
  A(counts.modulesTogether>0);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
