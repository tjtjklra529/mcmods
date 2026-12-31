// Exercise Seed Nursery against every supported profile and the four existing host packs.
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
const nursery=all.filter(f=>f.seedNursery);
const archives=process.env.MCMODS_NURSERY_ROOT;
const sorted=a=>[...a].sort((a,b)=>a-b),packs=nursery,ids=sorted(packs.map(p=>p.id));
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const counts={ids,verifiedBytes:0,realArchives:!!archives,carry:{matched:0,current:0,archived:0,player:0,server:0,wrong:0}};
A.equal(all.length,956);
A.deepEqual(sorted(nursery.map(p=>p.parentId)),sorted([9860852,9860923,9982079,9856531]));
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
  let bytes=f.sha256;
  if(dir){
    A.equal(path.basename(f.filename),f.filename);
    bytes=fs.readFileSync(path.join(dir,f.seedNursery,f.filename));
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
    const choices=[jar.optionalDataPackId,jar.optionalQuarryPigmentsId,jar.optionalRopeLadderId,jar.optionalQuarryRecoveryId,jar.optionalGlassRefiningId,jar.optionalLimestoneCutsId,jar.optionalMineralId,p.id];
    A.equal(new Set(choices).size,8);
    A.deepEqual(sorted(rows('world-list')),sorted(choices));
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
    A(text.includes(link));
    for (const n of choices) A(text.includes(byID[n].downloadUrl));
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
  const home=open('','?q=seed+nursery',['release-index','picker','filter']);
  function search(query,world,expected){
    load(home.w,'/?q='+query);
    const rows=[...home.d.querySelectorAll(world?'[data-file-results] li[data-file-match]':'[data-pack-match]:not([hidden])')];
    A.deepEqual(sorted(rows.map(row=>+(world?row.dataset.fileMatch:row.dataset.id))),sorted(expected),query);
  }
  search('seed+nursery',true,nursery.map(p=>p.id));
  search('seed+nursery&game=1.19.2&loader=Fabric',true,[nursery.find(p=>p.parentId===9860852).id]);
  search('seed+nursery&game=1.19.2&loader=NeoForge',true,[]);
  home.w.close();
  {
    const world=true;
    const [slug,slot,routeKey,param,anchor,stats]=['carry-quarry','optionalNurseryPackId','nurseryRoutes','nurseryFile','#seed-nursery',counts.carry];
    const project=projects.find(e=>e.slug===slug),route='projects/'+slug+'/';
    const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
    const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
    const eligible=project.files.filter(f=>f.role==='Primary');
    A.equal(eligible.length,40);
    for(const f of all)A.equal(!!f[slot],eligible.includes(f));
    for(const p of nursery){
      const entry=plan.dataPacks[p.id];
      const related=eligible.filter(f=>f[slot]===p.id).map(f=>f.id);
      A.deepEqual(entry.companions,sorted(related));
      A.deepEqual(entry.companions,sorted([p.parentId,...p.compatibleModFileIds]));
      A(!p.testedPlatforms&&!plan.builds[p.id]);
      A(!plan.pins[p.id]&&!plan.extras[p.id]);
      A.equal(entry.title,'Seed Nursery');
      A.equal(entry.guide,wiki+'carry-quarry/#seed-nursery');
      A.deepEqual(related.sort((a,b)=>a-b),plan.dataPacks[byID[p.parentId].optionalQuarryRecoveryId].companions);
      A.match(entry.hint,/Ancient Seed.*bone meal.*any slots.*spore blossom.*small dripleaf.*lily pad.*datapacks.*Joining players.*untested/);
      A.equal(entry.hint.includes('torchflower seeds'),p.seedNursery!=='1.19.2');
      A.equal(entry.hint.includes('pitcher pod'),p.seedNursery!=='1.19.2');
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
        const others=[jar.optionalDataPackId,jar.optionalQuarryPigmentsId,jar.optionalRopeLadderId,jar.optionalQuarryRecoveryId,jar.optionalGlassRefiningId,jar.optionalLimestoneCutsId,jar.optionalMineralId].filter(Boolean).map(i=>byID[i]);
        const review=profile(jar,[jar,p,...others]);
        A.deepEqual(review.plan,profile(jar,[jar]).plan);
        A(!review.issues.some(v=>/Data pack|Keep only one/.test(v)));
        for(const wrong of nursery.filter(f=>f.id!==p.id)){
          A(profile(jar,[jar,p,wrong]).issues.some(v=>v.includes('Keep only one Seed Nursery')));
          A(profile(jar,[jar,wrong]).issues.some(v=>v.includes('matching Carry & Quarry')));
          stats.wrong++;
        }
        A(profile(jar,[jar],[p]).issues.some(v=>v.includes('datapacks/')));
        A(!profile(jar,[p]).plan);
      }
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

  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
