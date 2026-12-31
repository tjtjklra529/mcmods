// Exercise Mineral Packing against every supported profile and the seven existing host packs.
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
const mineral=all.filter(f=>f.mineralPacking);
const archives=process.env.MCMODS_MINERAL_ROOT;
const sorted=a=>[...a].sort((a,b)=>a-b),packs=mineral,ids=sorted(packs.map(p=>p.id));
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const counts={ids,verifiedBytes:0,realArchives:!!archives,carry:{matched:0,current:0,archived:0,player:0,server:0,wrong:0}};
A.equal(all.length,955);
A.deepEqual(sorted(mineral.map(p=>p.parentId)),sorted([9860852,9860923,9982079,9856531]));
A.equal(new Set(ids).size,4);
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
function profile(jar,entries,extra=[]){
  const loaders={Fabric:'0.19.5',NeoForge:'21.1.1',Quilt:'0.29.2',Forge:'47.4.0'};
  const loader=jar.loaders[0];
  return analyzeProfile(JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',
    minecraft:{version:jar.gameVersions[0],modLoaders:[{id:loader.toLowerCase()+'-'+loaders[loader],primary:true}]},
    files:entries.map(f=>({projectID:1720494,fileID:f.id,required:true}))}),plan,
    extra.length?{inspected:true,zip:true,skipped:0,included:extra.map(f=>({id:f.id}))}:null);
}
function input(f){
  const dir=archives;
  if(f.role==='Primary'){
    const hash=JSON.parse(read('tools/release-digests.json'))[f.id];
    let bytes=hash;
    if(process.env.MCMODS_PIGMENTS_AUDIT) {
      const row=JSON.parse(fs.readFileSync(process.env.MCMODS_PIGMENTS_AUDIT,'utf8')).publishedFiles[f.id];
      bytes=fs.readFileSync(path.resolve(process.env.MCMODS_PIGMENTS_ROOT,row.local));
      A.equal(bytes.length,f.bytes);
      A.equal(crypto.createHash('sha256').update(bytes).digest('hex'),hash);
      counts.verifiedJars++;
    }
    return {size:f.bytes,name:f.filename,arrayBuffer:async()=>bytes};
  }
  let bytes=f.sha256;
  if(dir){
    A.equal(path.basename(f.filename),f.filename);
    bytes=fs.readFileSync(path.join(dir,f.filename));
    A.equal(bytes.length,f.bytes);
    A.equal(crypto.createHash('sha256').update(bytes).digest('hex'),f.sha256);
  }
  return {size:f.bytes,name:f.filename,arrayBuffer:async()=>bytes};
}
async function scan(w,get,...items){
  Object.defineProperty(get('files'),'files',{configurable:true,value:items.map(input)});
  get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
}
async function lists(jar,p,mod,link,world,stats){
  const query='?'+new URLSearchParams({game:jar.gameVersions[0],loader:jar.loaders[0],mods:mod});
  const {w,get}=open('install/',query,['install']);
  const rows=id=>[...get(id).children].map(r=>Number(r.dataset.file));
  for(const server of [false,true]){
    if(server)get('host').click();
    const required=rows('required');
    A(required.includes(jar.id)&&!required.some(id=>ids.includes(id)),query);
    A.deepEqual(sorted(rows('extra-list')),server?[]:sorted(plan.builds[jar.id].optional));
    const choices=[jar.optionalDataPackId,jar.optionalQuarryPigmentsId,jar.optionalRopeLadderId,jar.optionalQuarryRecoveryId,jar.optionalNurseryPackId,jar.optionalGlassRefiningId,jar.optionalLimestoneCutsId,p.id];
    A.equal(new Set(choices).size,8);
    A.deepEqual(sorted(rows('world-list')),sorted(choices));
    if(world||!server){
      const note=get(world?'world-list':'extra-list').querySelector('[data-file="'+p.id+'"]');
      A(note.querySelector('a[href="'+link+'"]'));
      A(note.querySelector('a[href="'+p.downloadUrl+'"]'));
      A(note.querySelector('a[href="'+p.pageUrl+'"]'));
      A(note.textContent.includes('untested') && note.textContent.includes('names and custom data'));
      if(world)A(note.textContent.includes(server?'server administrator':'world host'));
    }
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const f of packs)A.equal(text.includes(f.downloadUrl),(world||!server)&&f===p);
    A(text.includes(link));
    for (const n of choices) A.equal(text.split(byID[n].downloadUrl).length,2);
    A(text.includes(plan.dataPacks[jar.optionalDataPackId].guide.split('#')[0].split('?')[0]));
    if(world||!server){
      await scan(w,get,p);
      A.match(get('progress').textContent,/ 1 optional\./);
      await scan(w,get,p,p);
      A.match(get('progress').textContent,/ 1 optional\./);
      A.match(get('results').textContent,/Duplicate/);
    }
    stats[server?'server':'player']++;
  }
  w.close();
}
async function run(){
  toolChecks();
  const audit=open('install/','#check',['install']);
  counts.verifiedJars=0;
  counts.scans=0;
  const home=open('','?q=mineral+packing',['release-index','picker','filter']);
  function search(query,world,expected){
    load(home.w,'/?q='+query);
    const rows=[...home.d.querySelectorAll(world?'[data-file-results] li[data-file-match]':'[data-pack-match]:not([hidden])')];
    A.deepEqual(sorted(rows.map(row=>+(world?row.dataset.fileMatch:row.dataset.id))),sorted(expected),query);
  }
  search('mineral+packing',true,mineral.map(p=>p.id));
  search('mineral+packing&game=1.19.2&loader=Fabric',true,[mineral.find(p=>p.parentId===9860852).id]);
  search('mineral+packing&game=1.19.2&loader=NeoForge',true,[]);
  home.w.close();
  {
    const world=true;
    const [slug,slot,routeKey,param,anchor,stats]=['carry-quarry','optionalMineralId','mineralRoutes','mineralFile','#mineral-packing',counts.carry];
    const project=projects.find(e=>e.slug===slug),route='projects/'+slug+'/';
    const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
    const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
    const eligible=project.files.filter(f=>f.role==='Primary');
    A.equal(eligible.length,40);
    for(const f of all)A.equal(!!f[slot],eligible.includes(f));
    for(const p of mineral){
      const entry=plan.dataPacks[p.id];
      const related=eligible.filter(f=>f[slot]===p.id).map(f=>f.id);
      A.deepEqual(entry.companions,sorted(related));
      A.deepEqual(entry.companions,sorted([p.parentId,...p.compatibleModFileIds]));
      A(!p.testedPlatforms&&!plan.builds[p.id]);
      A(!plan.pins[p.id]&&!plan.extras[p.id]);
      A.equal(entry.title,'Mineral Packing');
      A.equal(entry.guide,wiki+'carry-quarry/#mineral-packing');
      A.deepEqual(related.sort((a,b)=>a-b),plan.dataPacks[byID[p.parentId].optionalQuarryRecoveryId].companions);
      A.match(entry.hint,/2×2.*Salt.*Pink Salt Block.*Limestone Powder.*Limestone.*plain.*names and custom data.*backs up.*matching ZIP.*datapacks.*Joining players.*untested/);
      const packRow=get('file-'+p.id);
      A(packRow.querySelector('a[href="'+entry.guide+'"]'));
      A(!/Also tested with|resourcepacks\//.test(packRow.textContent));
      A.equal(packRow.querySelector('.release-check code').textContent,p.sha256);
      A.deepEqual(p.environments,world?['Server']:['Client']);
      A.deepEqual(sorted(Object.keys(entry[routeKey]).map(Number)),sorted(related));
      A.deepEqual(p[routeKey],entry[routeKey]);
      A.equal(get('file-'+p.id).querySelector('a.button').href,p.downloadUrl);
      if(counts.realArchives)counts.verifiedBytes+=input(p).size;
    }
    for(const jar of project.files.filter(f=>f.role==='Primary')){
      const n=jar.id,p=byID[jar[slot]],row=get('file-'+n);
      const game=jar.gameVersions[0],loader=jar.loaders[0];
      A(p);
      const setup=wiki+slug+'/?'+param+'='+n+anchor;
      A.equal(p[routeKey][n],setup);
      A.deepEqual(packs.filter(f=>row.querySelector('a[href="'+f.downloadUrl+'"]')),[p]);
      A(row.querySelector('a[href="'+setup+'"]'));
      {
        const others=[jar.optionalDataPackId,jar.optionalQuarryPigmentsId,jar.optionalRopeLadderId,jar.optionalQuarryRecoveryId,jar.optionalNurseryPackId,jar.optionalGlassRefiningId,jar.optionalLimestoneCutsId].filter(Boolean).map(i=>byID[i]);
        const review=profile(jar,[jar,p,...others]);
        A.deepEqual(review.plan,profile(jar,[jar]).plan);
        A(!review.issues.some(v=>/Data pack|Keep only one/.test(v)));
        for(const wrong of mineral.filter(f=>f.id!==p.id)){
          A(profile(jar,[jar,p,wrong]).issues.some(v=>v.includes('Keep only one Mineral Packing')));
          A(profile(jar,[jar,wrong]).issues.some(v=>v.includes('matching Carry & Quarry')));
          stats.wrong++;
        }
        A(profile(jar,[jar],[p]).issues.some(v=>v.includes('datapacks/')));
        A(!profile(jar,[p]).plan);
      }
      Object.defineProperty(audit.get('owned-files'),'files',{configurable:true,value:[input(jar),input(p)]});
      audit.get('owned-files').dispatchEvent(new audit.w.Event('change'));await new Promise(r=>setImmediate(r));
      A(audit.get('review').querySelector('a[href="'+setup+'"]'));
      counts.scans++;
      stats.matched++;
      load(w,'/'+route+'?'+new URLSearchParams({game,loader,q:n})+'#file-'+n);
      A(!dialog.open&&!dialog.querySelector('.pick-files a[href],#pick-one[href]'));
      button.click();
      if(!plan.builds[n]){
        A(world&&!dialog.open&&button.disabled&&jump.hash==='#file-'+n,n);
        stats.archived++;
        continue;
      }
      A(dialog.open&&get('pick-one').href===jar.downloadUrl,n);
      A(dialog.querySelector('a[href="'+setup+'"]'));
      A(dialog.querySelector('a[href="'+p.downloadUrl+'"]'));
      const panels=[...dialog.querySelectorAll('.pick-world')];
      A.equal(panels.length,8);
      const restoration=byID[jar.optionalDataPackId];
      A(restoration.limestoneRestoration);
      A(dialog.querySelector('a[href="'+restoration.downloadUrl+'"]'));
      A(panels.every(el=>!el.open));
      A(!dialog.querySelector('.pick-extras a[href="'+p.downloadUrl+'"]'));
      await lists(jar,p,slug,setup,world,stats);
      stats.current++;
    }
    w.close();
  }
  audit.w.close();
  A.equal(counts.scans,40);
  if(process.env.MCMODS_PIGMENTS_AUDIT) A.equal(counts.verifiedJars,40);
  A.deepEqual(counts.carry,{matched:40,current:19,archived:21,player:19,server:19,wrong:120});

  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});

// Explicit packing must never be inferred by a recipe which needs a block.
function toolChecks() {
  const api=require(path.join(dir,'assets/trip-core.js')),single=require(path.join(dir,'assets/quarry.js'));
  const book=JSON.parse(read('quarry/index.html').split('id="q-data">')[1].split('</script>')[0]);
  A.deepEqual(book,JSON.parse(read('quarry/trip/index.html').split('id="trip-data">')[1].split('</script>')[0]));
  const original=JSON.parse(read('tools/quarry.json'));
  let orders=0, comparisons=0;
  for (const f of book.files) {
    const p=byID[byID[f.id].optionalMineralId], b=book.sets[f.book];
    A.equal(f.mineralPack,p.downloadUrl);
    A.equal(f.mineralGuide,p.mineralRoutes[f.id]);
    const old={...original.sets[f.book],glass_refining:b.glass_refining};
    for (const k of Object.keys(old)) {
      A.deepEqual(single.plan(b,k,7),single.plan(old,k,7));
      A.deepEqual(api.plan(b,new Map([[k,7]])),api.plan(old,new Map([[k,7]])));
      comparisons++;
    }
    for (const [loose,block] of [['salt','pink_salt_block'],['limestone_powder','limestone']]) {
      const key=block+'_from_'+loose,id='carryandquarry:'+loose,dst='carryandquarry:'+block;
      for(const q of [1,2,7,64,1024,4096]) {
        const one=single.plan(b,key,q);
        A.deepEqual([...one.goods],[[id,q*4]]);
        A.deepEqual(one.steps,[{key,runs:q,output:q}]);
        const reverse=single.plan(b,loose,q);
        A.deepEqual([...reverse.goods],[[dst,Math.ceil(q/4)]]);
        A.equal(reverse.steps.length,1);
        for (const n of [0,1,q*4-1,q*4,q*4+10]) {
          const both=new Map([[key,q],[loose,q]]);
          const stock=new Map([[id,n]]);
          const result=api.plan(b,both,stock);
          A.equal(result.goods.get(id)||0,Math.max(0,q*4-n));
          A.equal(result.used.get(id)||0,Math.min(n,q*4));
          A.equal(result.goods.get(dst),Math.ceil(q/4));
          A.deepEqual(result.steps.map(s=>s.key).sort(),[key,loose].sort());
          const mixed=new Map([[key,q],['stainless_steel_block',1],['glass_refining',1]]);
          const result2=api.plan(b,mixed,stock);
          const plain=api.plan(old,new Map([['stainless_steel_block',1],['glass_refining',1]]),new Map([[id,Math.max(0,n-q*4)]]));
          A.equal(result2.used.get(id)||0,Math.min(n,q*4)+(plain.used.get(id)||0));
          A.deepEqual(result2.steps.filter(s=>s.key!==key),plain.steps);
          A.equal(result2.goods.get(id)||0,Math.max(0,q*4-n));
          A.deepEqual([...result2.goods].filter(([k])=>k!==id),[...plain.goods]);
          A.equal(api.decode(book,new URL(api.encode(f.id,mixed,stock),base).search).file.id,f.id);
          orders++;
        }
      }
    }
  }
  A.equal(comparisons,2976);A.equal(orders,2400);
  counts.packingCases=orders;counts.existingRecipes=comparisons;
  const key='limestone_from_limestone_powder',id='carryandquarry:limestone_powder',pink='pink_salt_block_from_salt';
  const query='?file=9025143&make='+key+'~3,'+pink+'~5';
  const {w,d,get}=open('quarry/trip/',query,['shard-odds','shard-plan','trip-core','trip']);
  const supply=d.querySelector('#goods [data-id="'+id+'"]');
  A(supply&&!supply.hidden);A.equal(supply.querySelector('b').textContent,'12');
  const input=supply.querySelector('input');input.value='8';input.dispatchEvent(new w.Event('input'));
  A.equal(supply.querySelector('b').textContent,'4');
  A.equal(d.querySelector('#goods [data-id="carryandquarry:salt"] b').textContent,'20');
  A.match(get('tips').textContent,/names and custom data/);
  A(!get('tips').textContent.includes('Glass Refining'));
  A.equal(get('steps').children.length,2);
  get('copy').click();
  A(get('clip').value.includes('names and custom data'));
  A(get('clip').value.includes(byID[byID[9025143].optionalMineralId].downloadUrl));
  w.close();
}
