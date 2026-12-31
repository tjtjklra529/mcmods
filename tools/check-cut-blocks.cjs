// Exercise Cut Blocks, Masonry Fixes and Ore Shapes with the current and archived Fabric and Quilt files.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings,analyzeProfile}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='more-ores-more-fun',project=1699926;
const guide='https://wiki.mcmods.esmp.app/mods/'+slug+'/#storage-blocks';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index}=catalog(plan);
const all=JSON.parse(read('catalog.json')).projects.find(p=>p.id===project).files;
const byID=Object.fromEntries(all.map(f=>[f.id,f]));
const marks=all.find(f=>f.toolMarks);
const cut=all.find(f=>f.storageBlocks),ore=byID[10009611],jars=all.filter(f=>f.role==='Primary');
const dagger=all.find(f=>f.cinnabarDagger);
const armor=all.find(f=>f.pyriteArmor),gem=all.find(f=>f.gemSmithing),shelves=all.find(f=>f.vesperwoodShelves);
const masonry=all.find(f=>f.masonryFixes);
const id=cut.id,sorted=a=>[...a].sort((a,b)=>a-b);
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const archives=process.env.MCMODS_STORAGE_PACK;
const counts={id,matched:0,current:0,archived:0,player:0,server:0,wrong:0,scans:0,verifiedBytes:0,realArchives:!!archives};
const world={id:masonry.id,matched:0,current:0,archived:0,player:0,server:0,wrong:0,profiles:0,scans:0,verifiedBytes:0,realArchives:!!archives};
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
    bytes=fs.readFileSync(path.join(f.masonryFixes?path.resolve(archives,'../repair/1.20.1'):archives,f.filename));
    A.equal(bytes.length,f.bytes);
    A.equal(pin,crypto.createHash('sha256').update(bytes).digest('hex'));
  }
  return {size:f.bytes,name:f.filename,arrayBuffer:async()=>bytes};
}
async function scan(w,get,...items){
  Object.defineProperty(get('files'),'files',{configurable:true,value:items.map(input)});
  get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
}
function profile(jar,entries,extra=[]){
  return analyzeProfile(JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',
    minecraft:{version:jar.gameVersions[0],modLoaders:[{id:jar.loaders[0]==='Quilt'?'quilt-0.27.1':'fabric-0.19.5',primary:true}]},
    files:entries.map(f=>({projectID:f.project||project,fileID:f.id,required:true}))}),plan,
    extra.length?{inspected:true,zip:true,skipped:0,included:extra.map(f=>({id:f.id}))}:null);
}
async function hostChecks(audit,jar){
  const check=profile(jar,[jar,masonry]);
  A.deepEqual(check.plan,profile(jar,[jar]).plan);
  A(!check.issues.some(v=>/Data pack|Keep only one/.test(v)));
  A(profile(jar,[jar],[masonry]).issues.some(v=>v.includes('datapacks/')));
  A(!profile(jar,[masonry]).plan);
  A(profile(jar,[masonry]).issues.some(v=>v.includes('matching More Ores More Fun')));
  world.profiles++;world.wrong++;
  const {w,get}=audit;
  Object.defineProperty(get('owned-files'),'files',{configurable:true,value:[jar,masonry].map(input)});
  get('owned-files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
  const note=get('review');
  A(note.querySelector('a[href="'+guide+'"]'));
  A(!note.textContent.includes('No matching More Ores More Fun'));
  world.scans++;
}
async function lists(jar) {
  const loader=jar.loaders[0],query='?game=1.20.1&loader='+loader+'&mods='+slug;
  const {w,get}=open('install/',query,['profile-archive','install']);
  const rows=list=>[...get(list).children].map(r=>Number(r.dataset.file));
  for (const server of [false,true]) {
    if(server)get('host').click();
    const expected=server?[]:sorted([id,ore.id,marks.id,all.find(f=>f.deepClusters).id,all.find(f=>f.lensReadings).id]);
    A.deepEqual(sorted(rows('required')),sorted([jar.id,jar.dependencies[0].fileId]));
    A.deepEqual(sorted(rows('world-list')),sorted([masonry.id,dagger.id,armor.id,gem.id,shelves.id]));
    const host=get('world-list');
    for(const link of [guide,masonry.downloadUrl,masonry.pageUrl])A(host.querySelector('a[href="'+link+'"]'));
    A(host.textContent.includes(server?'administrator':'world host'));
    A.match(host.textContent,/39 kinds.*Moon Rock.*datapacks\/.*Joining players.*untested/);
    world[server?'server':'player']++;
    A.deepEqual(sorted(rows('extra-list')),expected);
    if(!server){
      const note=get('extra-list').querySelector('[data-file="'+id+'"]');
      for(const link of [guide,cut.downloadUrl,cut.pageUrl])A(note.querySelector('a[href="'+link+'"]'));
      A.match(note.textContent,/49 storage blocks.*Ore Shapes.*untested/);
      A(!get('extra-list').querySelector('[data-file="'+ore.id+'"] a[href="'+guide+'"]'));
      await scan(w,get,cut);
      A.match(get('progress').textContent,/ 1 optional\./);
      await scan(w,get,cut,cut);
      A.match(get('results').textContent,/Duplicate/);
      counts.scans++;
    }
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const f of [cut,ore,marks])A.equal(text.includes(f.downloadUrl),!server);
    A(text.includes(masonry.downloadUrl));A(text.includes(guide));
    A(!server||!text.includes('Cut Blocks'));
    A(text.includes(jar.downloadUrl));
    counts[server?'server':'player']++;
  }
  w.close();
}
async function run(){
  const home=open('','?q='+id,['release-index','picker','filter']);
  const rp=open('resource-packs/','',[]);
  const route='projects/'+slug+'/';
  const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
  if(archives)counts.verifiedBytes=input(cut).size;
  const extra=plan.extras[id];
  A.equal(all.length,14);A.equal(all.filter(f=>f.storageBlocks).length,1);
  if(archives)world.verifiedBytes=input(masonry).size;
  const data=plan.dataPacks[masonry.id];
  A.equal(masonry.parentId,8909876);A.equal(data.guide,guide);
  A.equal(masonry.role,'Data pack');A.equal(data.type,'world');
  A.deepEqual(masonry.environments,['Server']);A.deepEqual(data.platforms,cut.staticPlatforms);
  A.deepEqual(data.companions,extra.companions);A.deepEqual(masonry.compatibleModFileIds,cut.compatibleModFileIds);
  A(!masonry.testedPlatforms&&!plan.extras[masonry.id]&&!rp.get('file-'+masonry.id));
  const hostRow=get('file-'+masonry.id);
  A.equal(hostRow.querySelector('a.button').href,masonry.downloadUrl);
  A(hostRow.querySelector('a[href="'+guide+'"]'));
  A.match(hostRow.textContent,/magnetite.*onyx.*pyrite.*39 kinds.*Moon Rock.*datapacks\/.*untested.*stonecutter.*Quilt/);
  A(!/Also tested with|resourcepacks\/|Check Ore Shapes coverage/.test(hostRow.textContent));
  A.equal(hostRow.querySelector('.release-check code').textContent,masonry.sha256);
  const audit=open('install/','#check',['install']);
  A.equal(cut.parentId,8909876);
  A.deepEqual(cut.compatibleModFileIds,[8904791,10003144]);
  A.deepEqual(extra.companions,[8904791,8909876,10003144]);
  A.deepEqual(plan.extras[ore.id].companions,[8904791,8909876,10003144]);
  A.deepEqual(ore.compatibleModFileIds,[8904791,10003144]);
  A.deepEqual(ore.runtimeCompanions,[8909876,10003144]);
  A.deepEqual(ore.checkedCompanions,[8904791]);
  A.equal(plan.extras[ore.id].slot,'optionalOreShapesPackId');
  A.deepEqual(cut.staticPlatforms,[['1.20.1','Fabric'],['1.20.1','Quilt']]);
  A.equal(plan.ownerByFile[id],project);A.equal(extra.slot,'optionalStoragePackId');
  A.equal(extra.storageGuide,guide);A(!cut.testedPlatforms&&!plan.dataPacks[id]&&!plan.builds[id]);
  A.deepEqual(cut.environments,['Client']);A.deepEqual(cut.java,[]);
  A.equal(ore.optionalStoragePackId,undefined);
  A.deepEqual(cut.storageBlocks,{blocks:49,alloys:6,textures:487,models:0,packFormat:15});
  for(const view of [rp.get,get]){
    const row=view('file-'+id);
    A.equal(row.querySelector('h3').textContent,cut.name);
    A.equal(row.querySelector('a.button').href,cut.downloadUrl);
    A(row.querySelector('a[href="'+guide+'"]'));
    A.match(row.textContent,/43 minerals.*six alloys.*stairs and walls.*resourcepacks\/.*CurseForge lists Fabric.*Quilt.*untested/);
    A(!/Also tested with|datapacks\/|Check Ore Shapes coverage/.test(row.textContent));
    A.equal(row.querySelector('.release-check code').textContent,cut.sha256);
    A(view('file-'+ore.id).querySelector('a[href*="#ore-shapes"]'));
    const art=view('file-'+ore.id);
    A(art.querySelector('[data-expedition]'));
    const proof=art.querySelector('a[href$="#file-8904791"]');
    A(proof);A.match(proof.closest('p').textContent,/^Also checked offline with /);
    A.match(art.querySelector('a[href$="#file-10003144"]').closest('p').textContent,/^Also tested with /);
  }
  load(home.w,'/?q='+cut.filename);
  const shown=[...home.d.querySelectorAll('[data-pack-match]:not([hidden])')];
  const result=[...home.d.querySelectorAll('[data-file-results] li[data-file-match]')];
  A.deepEqual([...new Set([...shown.map(el=>Number(el.dataset.id)),...result.map(el=>Number(el.dataset.fileMatch))])],[id]);
  home.w.close();rp.w.close();
  for(const jar of jars){
    const n=jar.id,loader=jar.loaders[0],row=get('file-'+n);
    const current=n!==8904791;
    A.equal(jar.optionalStoragePackId,id);
    A.equal(jar.optionalDataPackId,masonry.id);
    A(row.querySelector('a[href="'+masonry.downloadUrl+'"]'));
    await hostChecks(audit,jar);
    world.matched++;
    world[current?'current':'archived']++;
    A.equal(plan.rows['1.20.1|'+loader][slug]===n,current);
    A(row.querySelector('a[href="'+cut.downloadUrl+'"]'));A(row.querySelector('a[href="'+guide+'"]'));
    A.equal(jar.optionalOreShapesPackId,ore.id);
    const art=row.querySelector('a[href="'+ore.downloadUrl+'"]');
    A(art);
    A.equal(art.closest('p').textContent.includes('Files checked offline for this earlier build'),!current);
    A.equal(row.querySelector('a.button').href,jar.downloadUrl);
    A.deepEqual(packWarnings(plan,[n,id],'1.20.1',index),[]);
    for(const [ids,game] of [[[n,id],'1.20.4'],[[9982079,id],'1.20.1']]){
      const warn=packWarnings(plan,ids,game,index);
      A.equal(warn.length,1);A.equal(warn[0].id,id);A.equal(warn[0].pick,null);counts.wrong++;
    }
    const warnings=packWarnings(plan,[n,id,ore.id],'1.20.1',index);
    A.deepEqual(warnings,[]);
    // A standalone ZIP supplies no evidence about installed mods.
    A.deepEqual(packWarnings(plan,[ore.id],'1.20.1',index),[]);
    for (const [ids,game] of [[[n,ore.id],'1.20.4'],[[9982079,ore.id],'1.20.1'],[[ore.id],'1.20.4']]) {
      const bad=packWarnings(plan,ids,game,index);
      A.equal(bad.length,1);A.equal(bad[0].id,ore.id);A.equal(bad[0].pick,null);
    }
    counts.matched++;
    load(w,'/'+route+'?game=1.20.1&loader='+loader+'&q='+n+'#file-'+n);
    A(!dialog.open&&!dialog.querySelector('.pick-files a[href],#pick-one[href]'));
    button.click();
    if(!current){
      A(button.hidden&&button.disabled&&!dialog.open);A.equal(jump.hash,'#file-'+n);counts.archived++;continue;
    }
    A(dialog.open);
    A.equal(get('pick-one').href,jar.downloadUrl);
    A.equal(get('pick-loader').value,loader);A.equal(get('pick-version').textContent,'1.20.1');
    A.equal(dialog.querySelector('.pick-storage a').href,guide);
    A.match(dialog.querySelector('.pick-optional').textContent,/49 storage blocks.*Ore Shapes.*untested/);
    A.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>+a.href.split('/').pop())),sorted([id,ore.id,marks.id,jar.deepClustersPackId,jar.optionalLensReadingsPackId]));
    A.deepEqual([...dialog.querySelectorAll('.pick-world a')].map(a=>a.href).sort(),[masonry.downloadUrl,guide,dagger.downloadUrl,plan.dataPacks[dagger.id].guide,armor.downloadUrl,plan.dataPacks[armor.id].guide,gem.downloadUrl,plan.dataPacks[gem.id].guide,shelves.downloadUrl,plan.dataPacks[shelves.id].guide].sort());
    A(!dialog.querySelector('.pick-world').open);
    await lists(jar);
    counts.current++;
  }
  w.close();
  A.deepEqual(counts,{id,matched:3,current:2,archived:1,player:2,server:2,wrong:6,scans:2,verifiedBytes:archives?cut.bytes:0,realArchives:!!archives});
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  audit.w.close();
  A.deepEqual(world,{id:masonry.id,matched:3,current:2,archived:1,player:2,server:2,wrong:3,profiles:3,scans:3,verifiedBytes:archives?masonry.bytes:0,realArchives:!!archives});
  console.log(JSON.stringify({...counts,masonry:world}));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
