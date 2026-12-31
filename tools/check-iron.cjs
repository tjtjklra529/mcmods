// Check all 28 Heedless Horticulture mod JARs, 29 exact loader/version pairs and the two host-only block tags.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings,analyzeProfile}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='heedless-horticulture',project=1821928;
const guide='https://wiki.mcmods.esmp.app/mods/'+slug+'/#prickly-iron-mining';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index}=catalog(plan);
const all=JSON.parse(read('catalog.json')).projects.find(p=>p.id===project).files;
const byID=Object.fromEntries(all.map(f=>[f.id,f]));
const jars=all.filter(f=>f.role==='Primary');
const pack=all.find(f=>f.pricklyIronMining),id=pack.id;
const archives=process.env.MCMODS_IRON_ROOT;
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
    const filename=f.role==='Primary'?path.resolve(process.env.MCMODS_GARDEN_ROOT,'..',baselines[f.id].path):path.join(f.pricklyCandleReturn?process.env.MCMODS_CANDLE_ROOT:archives,f.filename);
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
    minecraft:{version:jar.gameVersions[0],modLoaders:[{id:({Fabric:'fabric-0.19.5',Quilt:'quilt-0.27.1',NeoForge:'neoforge-26.3.1',Forge:'forge-62.0.1'})[loader],primary:true}]},
    files:entries.map(f=>({projectID:f.project||project,fileID:f.id,required:true}))}),plan,
    extra.length?{inspected:true,zip:true,skipped:0,included:extra.map(f=>({id:f.id}))}:null);
}

async function run(){
  const route='projects/'+slug+'/';
  const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
  const data=plan.dataPacks[id],target=[9751439, 9751498, 9751606, 9751654, 9751655, 9751664, 9751666, 9751669, 9751679, 9751680, 9751682, 10727991, 10727993, 10730097, 10730104, 10730107, 10730112, 10730117, 10730123, 10730124, 10730126, 10730132, 10730135, 10730145, 10730146, 10730148, 10730149, 10730150];
  A.equal(all.filter(f=>f.pricklyIronMining).length,1);
  A.equal(pack.parentId,9751439);
  A.deepEqual(pack.compatibleModFileIds,target.filter(i=>i!==9751439));
  A.deepEqual(data.companions,target);
  const combos=jars.flatMap(f=>f.loaders.map(l=>[f.gameVersions[0],l]));
  A.deepEqual([...data.platforms].sort(),combos.sort());
  A.equal(combos.length,29);
  A.equal(combos.filter(([g])=>g==='26.3').length,4);
  A(combos.every(([g,l])=>g==='26.3'||(l==='Fabric' && g!=='26.3 Snapshot 3')));
  A.deepEqual(pack.environments,['Server']);
  A.deepEqual(pack.curseForgeLoaders,['Fabric','Quilt']);
  A.deepEqual(pack.curseForgeGameVersions,['26.3']);
  A.deepEqual(pack.curseForgeJava,['Java 25']);
  A.deepEqual(pack.gameVersionTags,['26.3','Java 25','Client','Server','Fabric','Quilt']);
  A(!JSON.parse(read('catalog.json')).projects.find(p=>p.id===1822031).files.some(f=>f.optionalPricklyIronId || f.id===id));
  A.equal(data.guide,guide); A.equal(data.type,'world');
  A.equal(data.title,'Prickly Iron Mining'); A.equal(pack.role,'Data pack');
  A.equal(data.sha256,pack.sha256);
  if(archives)counts.verifiedBytes=input(pack).size;
  A.equal(pack.sha256,'186413960d90682f588ed6237b32c7ba8c6fe1b1cec2c067a6d265deb4505110');
  A(!pack.testedPlatforms&&!plan.extras[id]&&!plan.builds[id]&&!plan.pins[id]&&!index.has(id));
  const rp=open('resource-packs/','',[]);
  A(!rp.get('file-'+id)); rp.w.close();
  const hostRow=get('file-'+id);
  A.equal(hostRow.querySelector('a.button').href,pack.downloadUrl);
  A(hostRow.querySelector('a[href="'+guide+'"]'));
  A.equal(hostRow.querySelector('.release-check code').textContent,pack.sha256);
  A.match(hostRow.textContent,/stone pickaxe or better.*one iron block.*scrape with an axe first.*Keep the full Heedless Horticulture mod installed.*back up.*unopened ZIP.*datapacks\/.*reload.*Joining players.*Server Edition.*untested.*Fabric.*Quilt/);
  A(!/Also tested with|resourcepacks\//.test(hostRow.textContent));
  const home=open('','?q='+id,['release-index','picker','filter']);
  for(const key of [pack.filename,String(id)]){
    load(home.w,'/?q='+key);
    const results=[...home.d.querySelectorAll('[data-file-results] li[data-file-match]')];
    A.deepEqual(results.map(el=>Number(el.dataset.fileMatch)),[id]);
  }
  home.w.close();
  const candle=byID[10738594];
  A.equal(candle.pricklyCandleReturn,'candle');
  A.deepEqual(plan.dataPacks[candle.id].companions,target);
  A.equal(pack.pricklyIronMining,'iron');
  A.equal(pack.filename,'prickly-iron-mining-0.0.1.zip');
  A(!pack.pricklyCandleReturn&&!candle.pricklyIronMining);
  const audit=open('install/','#check',['install']);
  for(const jar of jars){
    const n=jar.id,row=get('file-'+n);
    A.equal(jar.optionalPricklyIronId,id);
    for(const url of [guide,pack.downloadUrl])A(row.querySelector('a[href="'+url+'"]'));
    for (const loader of jar.loaders) {
      const prefix='?'+new URLSearchParams({game:jar.gameVersions[0],loader});
      const check=profile(jar,[jar,pack],[],loader);
      A.deepEqual(check.plan,profile(jar,[jar],[],loader).plan);
      A(!check.issues.some(v=>/Data pack|Keep only one/.test(v)));
      A(profile(jar,[jar],[pack],loader).issues.some(v=>v.includes('datapacks/')));
      A(!profile(jar,[pack],[],loader).plan);
      A(profile(jar,[pack],[],loader).issues.some(v=>v.includes('matching Heedless Horticulture')));
      const together=profile(jar,[jar,pack,candle],[],loader);
      A.deepEqual(together.plan,check.plan);
      A.deepEqual(together.extra.map(x=>x.file.id).sort(),[id,candle.id].sort());
      A(!together.issues.some(v=>/Data pack|Keep only one|Do not mix/.test(v)));
      counts.profiles++;
      Object.defineProperty(audit.get('owned-files'),'files',{configurable:true,value:[jar,pack].map(input)});
      audit.get('owned-files').dispatchEvent(new audit.w.Event('change'));await new Promise(r=>setImmediate(r));
      const note=audit.get('review');
      A(note.querySelector('a[href="'+guide+'"]'));
      A(!/No matching Heedless Horticulture|Keep only one/.test(note.textContent));
      counts.scans++;
      load(w,'/'+route+prefix+'&q='+n+'#file-'+n);
      button.click();
    A(dialog.open,jar.filename+' '+loader);A.equal(get('pick-one').href,jar.downloadUrl);
    const panels=[...dialog.querySelectorAll('.pick-world')];
    A.equal(panels.length,2);
    A.equal(panels.filter(p=>p.querySelector('summary').textContent.endsWith('Prickly Candle Return')).length,1);
    const option=panels.find(x=>x.querySelector('summary').textContent.endsWith(data.title));
    A(!option.open);A.deepEqual([...option.querySelectorAll('a')].map(a=>a.href),[pack.downloadUrl,guide]);
    A(!dialog.querySelector('.pick-extras a[href="'+pack.downloadUrl+'"]'));
    const install=open('install/',prefix+'&mods='+slug,['profile-archive','install']);
    for(const server of [false,true]){
      if(server)install.get('host').click();
      const host=install.get('world-list').querySelector('[data-file="'+id+'"]');
      A(host);A.match(host.textContent,/datapacks\/.*Joining players.*untested/);
      A.match(host.textContent,/stone pickaxe or better.*one iron block.*scrape with an axe first.*Keep the full Heedless Horticulture mod installed/);
      A(!host.textContent.includes('if the cuts are already available'));
      A(host.querySelector('a[href="'+guide+'"]').textContent.includes('painted iron'));
      for(const url of [pack.pageUrl,pack.downloadUrl])A(host.querySelector('a[href="'+url+'"]'));
      for(const key of ['required','extra-list'])A(!install.get(key).querySelector('[data-file="'+id+'"]'));
      await scan(install.w,install.get,pack);
      A.match(install.get('progress').textContent,/ 1 optional\./);
      A(!install.get('results').textContent.includes('Duplicate'));
      await scan(install.w,install.get,pack,pack);
      A.match(install.get('results').textContent,/Duplicate.*datapacks\//);
      A.match(install.get('progress').textContent,/ 1 optional\./);
      await scan(install.w,install.get,pack,candle);
      A.match(install.get('progress').textContent,/ 2 optional\./);
      A(!/Duplicate|Keep only one/.test(install.get('results').textContent));
      counts.scans+=3;
      install.get('copy-list').click();await new Promise(r=>setImmediate(r));
      const text=install.get('copy-fallback').value;
      for(const url of [guide,pack.downloadUrl,jar.downloadUrl,candle.downloadUrl,plan.dataPacks[candle.id].guide])A.equal(text.split(url).length,2);
      counts[server?'server':'player']++;
    }
    install.w.close();dialog.close();counts.current++;
    }
    counts.matched++;
  }
  audit.w.close();w.close();
  A.deepEqual(counts,{id,matched:28,current:29,archived:0,player:29,server:29,profiles:29,scans:203,verifiedBytes:archives?1335:0,realArchives:!!archives});
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
