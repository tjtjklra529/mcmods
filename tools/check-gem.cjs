// Check all three exact Gem Smithing file pairings and four optional world packs.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings,analyzeProfile}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='more-ores-more-fun',project=1699926;
const guide='https://wiki.mcmods.esmp.app/mods/'+slug+'/#gem-smithing';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index}=catalog(plan);
const all=JSON.parse(read('catalog.json')).projects.find(p=>p.id===project).files;
const byID=Object.fromEntries(all.map(f=>[f.id,f]));
const jars=all.filter(f=>f.role==='Primary');
const pyrite=all.find(f=>f.pyriteArmor),gem=all.find(f=>f.gemSmithing),id=gem.id,masonry=all.find(f=>f.masonryFixes),dagger=all.find(f=>f.cinnabarDagger);
const archives=process.env.MCMODS_GEM_ROOT;
const baselines=archives?JSON.parse(fs.readFileSync(path.resolve(archives,'../ores-tools-dec30/qa/BASELINES.json'),'utf8')).jars:null;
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
    const filename=f.role==='Primary'?baselines[f.id].path:path.join(
      f.masonryFixes?path.resolve(archives,'../ores-storage-dec30/repair/1.20.1'):f.cinnabarDagger?path.resolve(archives,'../ores-dagger-dec30'):f.pyriteArmor?path.resolve(archives,'../ores-armor-dec30'):archives,f.filename);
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
function profile(jar,entries,extra=[]){
  return analyzeProfile(JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',
    minecraft:{version:jar.gameVersions[0],modLoaders:[{id:jar.loaders[0]==='Quilt'?'quilt-0.27.1':'fabric-0.19.5',primary:true}]},
    files:entries.map(f=>({projectID:f.project||project,fileID:f.id,required:true}))}),plan,
    extra.length?{inspected:true,zip:true,skipped:0,included:extra.map(f=>({id:f.id}))}:null);
}

async function run(){
  const route='projects/'+slug+'/';
  const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
  const data=plan.dataPacks[id],target=[8904791,8909876,10003144];
  A.equal(all.filter(f=>f.gemSmithing).length,1);
  A.equal(gem.parentId,8909876);A.equal(id,10737398);
  A.deepEqual(gem.compatibleModFileIds,[8904791,10003144]);
  A.deepEqual(data.companions,target);
  A.deepEqual(data.platforms,[['1.20.1','Fabric'],['1.20.1','Quilt']]);
  A.deepEqual(gem.environments,['Server']);
  A.deepEqual(gem.curseForgeLoaders,['Fabric']);
  A.equal(data.guide,guide); A.equal(data.type,'world');
  A.equal(data.title,'Gem Smithing'); A.equal(gem.role,'Data pack');
  A.equal(data.sha256,gem.sha256);
  if(archives)counts.verifiedBytes=input(gem).size;
  A.equal(gem.sha256,'153b068b65923bafc4518d5646ec1a1bd3f4a6c49497d16fd4b9af88aa7f77be');
  A(!gem.testedPlatforms&&!plan.extras[id]&&!plan.builds[id]&&!plan.pins[id]&&!index.has(id));
  const rp=open('resource-packs/','',[]);
  A(!rp.get('file-'+id)); rp.w.close();
  const hostRow=get('file-'+id);
  A.equal(hostRow.querySelector('a.button').href,gem.downloadUrl);
  A(hostRow.querySelector('a[href="'+guide+'"]'));
  A.equal(hostRow.querySelector('.release-check code').textContent,gem.sha256);
  A.match(hostRow.textContent,/18 gems.*Keep More Ores More Fun installed.*Back up.*unopened ZIP.*datapacks\/.*restart.*reconnect.*reload alone.*Joining players.*untested.*Fabric.*Quilt/);
  A(!/Also tested with|resourcepacks\/|Check Ore Shapes coverage/.test(hostRow.textContent));
  const home=open('','?q='+id,['release-index','picker','filter']);
  for(const key of [gem.filename,String(id)]){
    load(home.w,'/?q='+key);
    const results=[...home.d.querySelectorAll('[data-file-results] li[data-file-match]')];
    A.deepEqual(results.map(el=>Number(el.dataset.fileMatch)),[id]);
  }
  home.w.close();
  const audit=open('install/','#check',['install']);
  for(const jar of jars){
    const n=jar.id,loader=jar.loaders[0],row=get('file-'+n);
    A.equal(jar.optionalGemSmithingId,id);A.equal(jar.optionalPyriteArmorId,pyrite.id);A.equal(jar.optionalDataPackId,masonry.id);A.equal(jar.optionalDaggerId,dagger.id);
    for(const url of [guide,gem.downloadUrl,masonry.downloadUrl,dagger.downloadUrl,pyrite.downloadUrl])A(row.querySelector('a[href="'+url+'"]'));
    const check=profile(jar,[jar,gem,masonry,dagger,pyrite]);
    A.deepEqual(check.plan,profile(jar,[jar]).plan);
    A(!check.issues.some(v=>/Data pack|Keep only one/.test(v)));
    A(profile(jar,[jar],[gem]).issues.some(v=>v.includes('datapacks/')));
    A(!profile(jar,[gem]).plan);
    A(profile(jar,[gem]).issues.some(v=>v.includes('matching More Ores More Fun')));
    counts.profiles++;
    Object.defineProperty(audit.get('owned-files'),'files',{configurable:true,value:[jar,gem,masonry,dagger,pyrite].map(input)});
    audit.get('owned-files').dispatchEvent(new audit.w.Event('change'));await new Promise(r=>setImmediate(r));
    const note=audit.get('review');
    A(note.querySelector('a[href="'+guide+'"]'));
    A(note.querySelector('a[href="'+plan.dataPacks[masonry.id].guide+'"]'));
    A(!/No matching More Ores More Fun|Keep only one/.test(note.textContent));
    counts.scans++;counts.matched++;
    load(w,'/'+route+'?game=1.20.1&loader='+loader+'&q='+n+'#file-'+n);
    button.click();
    if(n===8904791){
      A(button.hidden&&button.disabled&&!dialog.open);A.equal(jump.hash,'#file-'+n);counts.archived++;continue;
    }
    counts.current++;
    A(dialog.open);A.equal(get('pick-one').href,jar.downloadUrl);
    const panels=[...dialog.querySelectorAll('.pick-world')];
    A.equal(panels.length,5);
    const option=panels.find(x=>x.querySelector('summary').textContent.endsWith(data.title));
    A(!option.open);A.deepEqual([...option.querySelectorAll('a')].map(a=>a.href),[gem.downloadUrl,guide]);
    A(!dialog.querySelector('.pick-extras a[href="'+gem.downloadUrl+'"]'));
    const install=open('install/','?game=1.20.1&loader='+loader+'&mods='+slug,['profile-archive','install']);
    for(const server of [false,true]){
      if(server)install.get('host').click();
      const host=install.get('world-list').querySelector('[data-file="'+id+'"]');
      A(host);A.match(host.textContent,/datapacks\/.*Joining players.*untested/);
      A(host.querySelector('a[href="'+guide+'"]').textContent.includes('Gem'));
      for(const url of [gem.pageUrl,gem.downloadUrl])A(host.querySelector('a[href="'+url+'"]'));
      for(const key of ['required','extra-list'])A(!install.get(key).querySelector('[data-file="'+id+'"]'));
      await scan(install.w,install.get,gem,masonry,dagger,pyrite);
      A.match(install.get('progress').textContent,/ 4 optional\./);
      A(!install.get('results').textContent.includes('Duplicate'));
      await scan(install.w,install.get,gem,gem);
      A.match(install.get('results').textContent,/Duplicate.*datapacks\//);
      A.match(install.get('progress').textContent,/ 1 optional\./);
      counts.scans+=2;
      install.get('copy-list').click();await new Promise(r=>setImmediate(r));
      const text=install.get('copy-fallback').value;
      for(const url of [guide,gem.downloadUrl,masonry.downloadUrl,dagger.downloadUrl,pyrite.downloadUrl,jar.downloadUrl])A.equal(text.split(url).length,2);
      counts[server?'server':'player']++;
    }
    install.w.close();
  }
  audit.w.close();w.close();
  A.deepEqual(counts,{id,matched:3,current:2,archived:1,player:2,server:2,profiles:3,scans:11,verifiedBytes:archives?6775:0,realArchives:!!archives});
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
