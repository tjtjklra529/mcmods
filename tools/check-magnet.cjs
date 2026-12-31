// Check the optional Magnet discovery pack and its three exact mod releases.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings,analyzeProfile}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='useful-stuff-survival-tools',project=1821831;
const guide='https://wiki.mcmods.esmp.app/mods/'+slug+'/#magnet-recipe-book';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index}=catalog(plan);
const all=JSON.parse(read('catalog.json')).projects.find(p=>p.id===project).files;
const byID=Object.fromEntries(all.map(f=>[f.id,f]));
const jars=all.filter(f=>f.role==='Primary');
const pack=all.find(f=>f.magnetRecipeBook),id=pack.id;
const archives=process.env.MCMODS_MAGNET_ROOT;
const baselines=archives?JSON.parse(fs.readFileSync(path.resolve(archives,'routes.json'),'utf8')):null;
const counts={id,matched:0,current:0,archived:0,player:0,server:0,profiles:0,scans:0,verifiedBytes:0,realArchives:!!archives};
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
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
  if(archives){
    A.equal(path.basename(f.filename),f.filename);
    const filename=f.role==='Primary'?path.resolve(archives,'../..',baselines[f.id].path):path.join(archives,f.filename);
    bytes=fs.readFileSync(filename);
    A.equal(bytes.length,f.bytes);
    A.equal(pin,crypto.createHash('sha256').update(bytes).digest('hex'));
  }
  return {size:f.bytes,name:f.filename,arrayBuffer:async()=>bytes};
}
async function scan(w,get,...items){
  Object.defineProperty(get('files'),'files',{configurable:true,value:items.map(input)});
  get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
}
function profile(jar,entries,extra=[],loader=jar.loaders[0]){
  return analyzeProfile(JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',
    minecraft:{version:jar.gameVersions[0],modLoaders:[{id:({Quilt:'quilt-0.30.2',NeoForge:'neoforge-26.1.2.95',Forge:'forge-64.1.6'})[loader],primary:true}]},
    files:entries.map(f=>({projectID:f.project||project,fileID:f.id,required:true}))}),plan,
    extra.length?{inspected:true,zip:true,skipped:0,included:extra.map(f=>({id:f.id}))}:null);
}

async function run(){
  const route='projects/useful-stuff-tjtjklra529/';
  const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
  const data=plan.dataPacks[id],target=[9738575,9740320,9740687];
  A.equal(all.filter(f=>f.magnetRecipeBook).length,1);
  A.equal(pack.parentId,9740687);
  A.equal(pack.magnetRecipeBook,'magnet');
  A.equal(pack.filename,'magnet-recipe-book-0.0.1.zip');
  A.deepEqual(pack.compatibleModFileIds,target.filter(i=>i!==9740687));
  A.deepEqual(data.companions,target);
  A.deepEqual([...data.platforms].sort(),[['26.1.2','Forge'],['26.1.2','NeoForge'],['26.1.2','Quilt']]);
  A.deepEqual(jars.map(f=>f.id).sort(),target);
  A.deepEqual(byID[9740320].dependencies.map(d=>d.fileId),[8831744]);
  A.deepEqual(pack.environments,['Server']);
  A.deepEqual(pack.curseForgeLoaders,['Forge']);
  A.deepEqual(pack.curseForgeGameVersions,['26.1.2']);
  A.deepEqual(pack.java,[]);
  A.deepEqual(pack.curseForgeJava,['Java 25']);
  A.deepEqual(pack.gameVersionTags,['26.1.2','Java 25','Client','Server','Forge']);
  for (const p of JSON.parse(read('catalog.json')).projects.filter(p=>p.id!==project))
    A(!p.files.some(f=>f.optionalMagnetRecipeId || f.id===id));
  A.equal(data.guide,guide); A.equal(data.type,'world');
  A.equal(data.title,'Magnet Recipe Book'); A.equal(pack.role,'Data pack');
  A.equal(data.sha256,pack.sha256);
  if(archives)counts.verifiedBytes=input(pack).size;
  A.equal(pack.sha256,'87570cf1d94ff6a442776eaeb039cc2339589ab27114ea0f07fa8cc38525912e');
  A(!pack.testedPlatforms&&!plan.extras[id]&&!plan.builds[id]&&!plan.pins[id]&&!index.has(id));
  const rp=open('resource-packs/','',[]);
  A(!rp.get('file-'+id)); rp.w.close();
  const hostRow=get('file-'+id);
  A.equal(hostRow.querySelector('a.button').href,pack.downloadUrl);
  A(hostRow.querySelector('a[href="'+guide+'"]'));
  A.equal(hostRow.querySelector('.release-check code').textContent,pack.sha256);
  A.match(hostRow.textContent,/Nether Star.*Magnet recipe.*back up.*unopened ZIP.*datapacks\/.*Joining players.*untested.*Forge.*Quilt.*NeoForge.*Fabric API/);
  A(!/Also tested with|resourcepacks\//.test(hostRow.textContent));
  const home=open('','?q='+id,['release-index','picker','filter']);
  for(const key of [pack.filename,String(id)]){
    load(home.w,'/?q='+key);
    const results=[...home.d.querySelectorAll('[data-file-results] li[data-file-match]')];
    A.deepEqual(results.map(el=>Number(el.dataset.fileMatch)),[id]);
  }
  home.w.close();
  const audit=open('install/','#check',['install']);
  for(const jar of jars){
    const n=jar.id,row=get('file-'+n);
    A.equal(jar.optionalMagnetRecipeId,id);
    for(const url of [guide,pack.downloadUrl])A(row.querySelector('a[href="'+url+'"]'));
    for (const loader of jar.loaders) {
      const prefix='?'+new URLSearchParams({game:jar.gameVersions[0],loader});
      const check=profile(jar,[jar,pack],[],loader);
      A.deepEqual(check.plan,profile(jar,[jar],[],loader).plan);
      A(!check.issues.some(v=>/Data pack|Keep only one/.test(v)));
      A(profile(jar,[jar],[pack],loader).issues.some(v=>v.includes('datapacks/')));
      A(!profile(jar,[pack],[],loader).plan);
      A(profile(jar,[pack],[],loader).issues.some(v=>v.includes('matching Useful Stuff')));
      counts.profiles++;
      Object.defineProperty(audit.get('owned-files'),'files',{configurable:true,value:[jar,pack].map(input)});
      audit.get('owned-files').dispatchEvent(new audit.w.Event('change'));await new Promise(r=>setImmediate(r));
      const note=audit.get('review');
      A(note.querySelector('a[href="'+guide+'"]'));
      A(!/No matching Useful Stuff|Keep only one/.test(note.textContent));
      counts.scans++;
      load(w,'/'+route+prefix+'&q='+n+'#file-'+n);
      button.click();
    A(dialog.open,jar.filename+' '+loader);A.equal(get('pick-one').href,jar.downloadUrl);
    const panels=[...dialog.querySelectorAll('.pick-world')];
    A.equal(panels.length,1);
    const option=panels.find(x=>x.querySelector('summary').textContent.endsWith(data.title));
    A(!option.open);A.deepEqual([...option.querySelectorAll('a')].map(a=>a.href),[pack.downloadUrl,guide]);
    A(!dialog.querySelector('.pick-extras a[href="'+pack.downloadUrl+'"]'));
    const install=open('install/',prefix+'&mods='+slug,['profile-archive','install']);
    for(const server of [false,true]){
      if(server)install.get('host').click();
      const host=install.get('world-list').querySelector('[data-file="'+id+'"]');
      A(host);A.match(host.textContent,/datapacks\/.*Joining players.*untested/);
      A.match(host.textContent,/Nether Star.*Magnet recipe.*Keep Useful Stuff/);
      A(!host.textContent.includes('if the cuts are already available'));
      A(host.querySelector('a[href="'+guide+'"]').textContent.includes('Magnet recipe'));
      for(const url of [pack.pageUrl,pack.downloadUrl])A(host.querySelector('a[href="'+url+'"]'));
      for(const key of ['required','extra-list'])A(!install.get(key).querySelector('[data-file="'+id+'"]'));
      await scan(install.w,install.get,pack);
      A.match(install.get('progress').textContent,/ 1 optional\./);
      A(!install.get('results').textContent.includes('Duplicate'));
      await scan(install.w,install.get,pack,pack);
      A.match(install.get('results').textContent,/Duplicate.*datapacks\//);
      A.match(install.get('progress').textContent,/ 1 optional\./);
      counts.scans+=2;
      install.get('copy-list').click();await new Promise(r=>setImmediate(r));
      const text=install.get('copy-fallback').value;
      for(const url of [guide,pack.downloadUrl,jar.downloadUrl])A.equal(text.split(url).length,2);
      counts[server?'server':'player']++;
    }
    install.w.close();dialog.close();counts.current++;
    }
    counts.matched++;
  }
  audit.w.close();w.close();
  A.deepEqual(counts,{id,matched:3,current:3,archived:0,player:3,server:3,profiles:3,scans:15,verifiedBytes:archives?1313:0,realArchives:!!archives});
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});


