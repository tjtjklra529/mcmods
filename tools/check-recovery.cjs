// Check the published Carry & Quarry host packs and Legacy Fabric client models separately.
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
const recovery=all.filter(f=>f.quarryRecovery),art=all.filter(f=>f.cinderRelics);
const archives=process.env.MCMODS_RECOVERY_ROOT,legacy=process.env.MCMODS_RELICS_ROOT;
const sorted=a=>[...a].sort((a,b)=>a-b),packs=[...recovery,...art],ids=sorted(packs.map(p=>p.id));
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const counts={ids,verifiedBytes:0,realArchives:!!archives&&!!legacy,carry:{matched:0,current:0,archived:0,player:0,server:0,wrong:0},relic:{matched:0,current:0,player:0,server:0,excluded:0}};
A.equal(all.length,955);
A.deepEqual(sorted(recovery.map(p=>p.parentId)),sorted([9860852,9860923,9982079,9856531]));
A.deepEqual(art.map(p=>p.parentId),[9578350]);A.equal(new Set(ids).size,5);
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
  const dir=f.quarryRecovery?archives:legacy;
  let bytes=f.sha256;
  if(dir){
    A.equal(path.basename(f.filename),f.filename);
    bytes=fs.readFileSync(path.join(dir,f.quarryRecovery||f.cinderRelics,f.filename));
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
    A.deepEqual(sorted(rows('world-list').filter(n=>ids.includes(n))),world?[p.id]:[]);
    if(world||!server){
      const note=get(world?'world-list':'extra-list').querySelector('[data-file="'+p.id+'"]');
      A(note.querySelector('a[href="'+link+'"]'));
      A(note.querySelector('a[href="'+p.downloadUrl+'"]'));
      A(note.querySelector('a[href="'+p.pageUrl+'"]'));
      A(note.textContent.includes('untested'));
      if(world)A(note.textContent.includes(server?'server administrator':'world host'));
    }
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const f of packs)A.equal(text.includes(f.downloadUrl),(world||!server)&&f===p);
    A.equal(text.includes(link),world||!server);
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
  const home=open('','?q=quarry+recovery',['release-index','picker','filter']);
  function search(query,world,expected){
    load(home.w,'/?q='+query);
    const rows=[...home.d.querySelectorAll(world?'[data-file-results] li[data-file-match]':'[data-pack-match]:not([hidden])')];
    A.deepEqual(sorted(rows.map(row=>+(world?row.dataset.fileMatch:row.dataset.id))),sorted(expected),query);
  }
  search('quarry+recovery',true,recovery.map(p=>p.id));
  search('quarry+recovery&game=1.19.2&loader=Fabric',true,[recovery.find(p=>p.parentId===9860852).id]);
  search('quarry+recovery&game=1.19.2&loader=NeoForge',true,[]);
  search('cinder+relics',false,[art[0].id]);
  search('cinder+relics&game=1.8.9&loader=Legacy+Fabric',false,[art[0].id]);
  search('cinder+relics&game=1.9&loader=Legacy+Fabric',false,[]);
  home.w.close();
  for(const world of [true,false]){
    const [slug,slot,routeKey,param,anchor,stats]=world?
      ['carry-quarry','optionalQuarryRecoveryId','recoveryRoutes','recoveryFile','#quarry-recovery',counts.carry]:
      ['cinder-tyrant','cinderRelicsPackId','relicRoutes','relicFile','#cinder-relics',counts.relic];
    const project=projects.find(e=>e.slug===slug),route='projects/'+slug+'/';
    const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
    const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
    const eligible=project.files.filter(f=>f.role==='Primary'&&(world||(f.loaders[0]==='Legacy Fabric'&&/^1\.8(?:\.[1-9])?$/.test(f.gameVersions[0]))));
    A.equal(eligible.length,world?40:10);
    for(const f of all)A.equal(!!f[slot],eligible.includes(f));
    for(const p of world?recovery:art){
      const entry=(world?plan.dataPacks:plan.extras)[p.id];
      const related=eligible.filter(f=>f[slot]===p.id).map(f=>f.id);
      A.deepEqual(entry.companions,sorted(related));
      A.deepEqual(entry.companions,sorted([p.parentId,...p.compatibleModFileIds]));
      A(!p.testedPlatforms&&!plan.builds[p.id]);
      A.equal(!!plan.pins[p.id],!world);
      A.deepEqual(p.environments,world?['Server']:['Client']);
      A.deepEqual(sorted(Object.keys(entry[routeKey]).map(Number)),sorted(related));
      A.deepEqual(p[routeKey],entry[routeKey]);
      A.equal(get('file-'+p.id).querySelector('a.button').href,p.downloadUrl);
      if(counts.realArchives)counts.verifiedBytes+=input(p).size;
    }
    for(const jar of project.files.filter(f=>f.role==='Primary')){
      const n=jar.id,p=byID[jar[slot]],row=get('file-'+n);
      const game=jar.gameVersions[0],loader=jar.loaders[0];
      if(!p){
        A(!world);A(!row.querySelector('a[href*="relicFile="]'));
        A(!row.querySelector('a[href="'+art[0].downloadUrl+'"]'));
        A(!plan.builds[n]?.optional.includes(art[0].id));
        stats.excluded++;
        continue;
      }
      const setup=wiki+slug+'/?'+param+'='+n+anchor;
      A.equal(p[routeKey][n],setup);
      A.deepEqual(packs.filter(f=>row.querySelector('a[href="'+f.downloadUrl+'"]')),[p]);
      A(row.querySelector('a[href="'+setup+'"]'));
      if(world){
        const others=[jar.optionalDataPackId,jar.optionalQuarryPigmentsId,jar.optionalRopeLadderId].filter(Boolean).map(i=>byID[i]);
        const review=profile(jar,[jar,p,...others]);
        A.deepEqual(review.plan,profile(jar,[jar]).plan);
        A(!review.issues.some(v=>/Data pack|Keep only one/.test(v)));
        for(const wrong of recovery.filter(f=>f.id!==p.id)){
          A(profile(jar,[jar,p,wrong]).issues.some(v=>v.includes('Keep only one Quarry Recovery')));
          A(profile(jar,[jar,wrong]).issues.some(v=>v.includes('matching Carry & Quarry')));
          stats.wrong++;
        }
        A(profile(jar,[jar],[p]).issues.some(v=>v.includes('datapacks/')));
        A(!profile(jar,[p]).plan);
      }else A.deepEqual(packWarnings(plan,[n,p.id],game,index),[]);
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
      await lists(jar,p,slug,setup,world,stats);
      stats.current++;
    }
    w.close();
  }
  A.deepEqual(counts.carry,{matched:40,current:19,archived:21,player:19,server:19,wrong:120});
  A.deepEqual(counts.relic,{matched:10,current:10,player:10,server:10,excluded:129});
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
