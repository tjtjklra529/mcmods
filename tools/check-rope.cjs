// Check Rope Ladder Fix and the other optional Carry & Quarry world packs, including mixed profiles and sparse loader coverage.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {analyzeProfile}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',route='projects/carry-quarry/',project=1720494;
const catalog=JSON.parse(read('catalog.json')).projects;
const files=catalog.find(p=>p.id===project).files;
const byID=Object.fromEntries(files.map(f=>[f.id,f]));
const jars=files.filter(f=>f.role==='Primary');
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const names='https://wiki.mcmods.esmp.app/mods/carry-quarry/', guide=names+'#rope-ladder-fix';
const roots=[9860852,9860923,9982079,9856531];
const packFor=(p,slot)=>files.find(f=>f.parentId===p&&f.role==='Data pack'&&f[slot]);
const packs=roots.map(n=>packFor(n,'ropeLadderFix')), pigments=roots.map(n=>packFor(n,'quarryPigments')),old=roots.map(n=>packFor(n,'limestoneRestoration'));
const ids=packs.map(f=>f.id),sorted=a=>[...a].sort((a,b)=>a-b);
const active=new Set(Object.values(plan.rows).map(row=>row['carry-quarry']).filter(Boolean));
const index=f=>f.gameVersions[0]==='1.19.2'?0:f.gameVersions[0].startsWith('1.20.')?1:['1.21','1.21.1'].includes(f.gameVersions[0])?2:3;
const archives=process.env.MCMODS_ROPE_ROOT, pigmentDir=process.env.MCMODS_PIGMENTS_ARCHIVES, limestone=process.env.MCMODS_LIMESTONE_ARCHIVES;
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const counts={ids,current:0,archived:0,player:0,server:0,platformConflicts:0,profileChecks:0,
              mixedScans:0,verifiedJars:0,verifiedBytes:0,wrong:0,realArchives:!!archives&&!!limestone&&!!pigmentDir};
A.equal(jars.length,40);A.equal(active.size,19);A.equal(new Set(ids).size,4);
const audit=process.env.MCMODS_PIGMENTS_AUDIT?JSON.parse(fs.readFileSync(process.env.MCMODS_PIGMENTS_AUDIT,'utf8')):null;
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
    files:entries.map(f=>({projectID:project,fileID:f.id,required:true}))}),plan,
    extra.length?{inspected:true,zip:true,skipped:0,included:extra.map(f=>({id:f.id}))}:null);
}
function input(f,bad){
  let bytes=f.sha256;
  if(f.role==='Primary'){
    bytes=(plan.pins[f.id]||plan.history[f.id].pin)[1];
    if(audit){
      const record=audit.publishedFiles[f.id];
      const local=path.resolve(process.env.MCMODS_PIGMENTS_ROOT,record.local);
      bytes=fs.readFileSync(local);
      A.equal(record.sha256,crypto.createHash('sha256').update(bytes).digest('hex'));
    }
  }else{
    const directory=f.ropeLadderFix?(archives&&path.join(archives,f.ropeLadderFix)):f.quarryPigments?pigmentDir:limestone;
    if(directory){
      A.equal(path.basename(f.filename),f.filename);
      bytes=fs.readFileSync(path.join(directory,f.filename));
      A.equal(f.sha256,crypto.createHash('sha256').update(bytes).digest('hex'));
    }
  }
  if(typeof bytes!=='string')A.equal(bytes.length,f.bytes);
  return {size:f.bytes,name:bad?'first.jar':f.filename,arrayBuffer:async()=>bytes};
}
async function lists(jar,p,l,wrong,pigment){
  const query='?game='+jar.gameVersions[0]+'&loader='+jar.loaders[0]+'&mods=carry-quarry';
  const {w,get}=open('install/',query,['install']);
  const rows=id=>[...get(id).children].map(r=>Number(r.dataset.file));
  const companions=[p,l,pigment];
  const target=names+'?mc='+jar.gameVersions[0]+'&loader='+jar.loaders[0]+'&file='+jar.id+'#rope-ladder-fix';
  for(const server of [false,true]){
    if(server)get('host').click();
    A(!get('world-extras').open&&!get('world-extras').hidden);
    A.deepEqual(sorted(rows('world-list')),sorted([...companions.map(f=>f.id),jar.optionalQuarryRecoveryId,jar.optionalNurseryPackId,jar.optionalGlassRefiningId,jar.optionalLimestoneCutsId,jar.optionalMineralId]));
    A.deepEqual(rows('extra-list'),server?[]:plan.builds[jar.id].optional);
    A(rows('required').includes(jar.id)&&!rows('required').some(id=>plan.dataPacks[id]));
    A(get('plan-status').textContent.includes((8+rows('extra-list').length)+' optional.'));
    const note=get('world-list').querySelector('[data-file="'+p.id+'"]');
    for(const word of ['datapacks/','untested','bow','eight','column','string','sticks',server?'administrator':'world host'])
      A(note.textContent.includes(word),word);
    A(!note.textContent.includes('cuts are already')&&!note.textContent.includes('resourcepacks'));
    A.equal(note.querySelector('a.button').href,p.downloadUrl);
    const setup=note.querySelector('a[href^="'+names+'"]').href;
    A.equal(setup,target);
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const f of [...old,...packs,...pigments])A.equal(text.split(f.downloadUrl).length,companions.includes(f)?2:1);
    A(text.includes(setup));get('world-extras').open=true;
    counts[server?'server':'player']++;
  }
  const scan=async (id,items,bad=null)=>{
    Object.defineProperty(get(id),'files',{configurable:true,value:items.map(f=>input(f,bad===f))});
    get(id).dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
  };
  for(const player of [false,true]){
    if(player)get('player').click();
    await scan('files',companions);
    A.match(get('progress').textContent,/ 3 optional\./);
    A(!get('results').querySelector('.unmatched'));
    await scan('files',[...companions,p]);
    A.match(get('progress').textContent,/ 3 optional\./);
    A.match(get('results').textContent,/Duplicate/);
    await scan('files',companions,p);
    A.match(get('progress').textContent,/ 2 optional\. Rename 1 file/);
    await scan('files',[wrong]);
    A.match(get('progress').textContent,/ 0 optional\./);
    counts.mixedScans++;
  }
  await scan('owned-files',[jar,...companions]);
  A.equal(get('world-list').querySelectorAll('.in-hand').length,3);
  A(!get('review').textContent.includes('Keep only one'));
  A(get('review').querySelector('a[href="'+target+'"]'));
  await scan('owned-files',[...companions,wrong]);
  A.match(get('review').textContent,/Keep only one Rope Ladder Fix/);
  A(!get('review').textContent.includes('Keep only one Limestone Restoration'));
  A(!get('review').textContent.includes('Keep only one Quarry Pigments'));
  get('clear').click();
  A(get('world-extras').hidden&&!get('world-list').children.length);
  w.close();
}
async function run(){
  const home=open('','?q=rope+ladder+fix',['release-index','picker','filter']);
  function search(query,expected){
    load(home.w,'/?q='+query);
    const rows=[...home.d.querySelectorAll('[data-file-results] li[data-file-match]')];
    A.deepEqual(sorted(rows.map(row=>+row.dataset.fileMatch)),sorted(expected),query);
    return rows;
  }
  search('rope+ladder+fix',ids);
  search('rope+ladder+fix+v0.0.1+1.21.1+Fabric',[ids[2]]);
  search('rope+ladder+fix&game=1.20.4&loader=Forge',[]);
  search('rope+ladder+fix&game=1.21&loader=Quilt',[]);
  search('rope+ladder+fix&game=1.21&loader=NeoForge',[ids[2]]);
  A(!search('rope+ladder+fix&game=26.3',[ids[3]])[0].textContent.includes('9025143'));
  A(search('limestone+restoration&game=26.3',[old[3].id])[0].textContent.includes('9025143'));
  home.w.close();
  const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
  function visit(n,game,loader){
    load(w,'/'+route+'?game='+game+'&loader='+loader+'&q='+n+'#file-'+n);
    A(!dialog.open&&!dialog.querySelector('.pick-files a[href],#pick-one[href]'));
    button.click();
  }
  for(const [k,p] of packs.entries()){
    if(archives)counts.verifiedBytes+=(await input(p).arrayBuffer()).length;
    const data=plan.dataPacks[p.id],row=get('file-'+p.id);
    A.equal(data.guide,guide);
    A.equal(data.title,'Rope Ladder Fix');
    A.equal(data.type,'world');
    A(!p.testedPlatforms&&!plan.extras[p.id]&&!plan.builds[p.id]&&!plan.ownerByFile[p.id]);
    A.deepEqual(data.companions,sorted(jars.filter(f=>index(f)===k).map(f=>f.id)));
    A.deepEqual(data.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A(!read('resource-packs/index.html').includes('file-'+p.id));
    A(row.querySelector('a[href="'+guide+'"]'));
    for(const word of ['bow','sticks','string','eight','datapacks/','untested','world host']) A(row.textContent.includes(word),word);
    A(!row.textContent.includes('9025143')&&!row.textContent.includes('Also tested with'));
    for(const game of p.gameVersions)for(const loader of p.loaders){
      if(p.staticPlatforms.some(([g,l])=>g===game&&l===loader))continue;
      visit(p.id,game,loader);
      A(button.disabled&&jump.hidden&&row.hidden&&!dialog.open);
      counts.platformConflicts++;
    }
  }
  for(const jar of jars){
    const i=index(jar),p=packs[i],l=old[i],pigment=pigments[i],n=jar.id;
    const game=jar.gameVersions[0],loader=jar.loaders[0],row=get('file-'+n);
    const setup=names+'?mc='+game+'&loader='+loader+'&file='+n+'#rope-ladder-fix';
    A.equal(jar.optionalRopeLadderId,p.id);
    A.equal(jar.optionalQuarryPigmentsId,pigment.id);
    A.equal(jar.optionalDataPackId,n===9025143?undefined:l.id);
    A.deepEqual(packs.filter(f=>row.querySelector('a[href="'+f.downloadUrl+'"]')),[p]);
    A(row.querySelector('a[href="'+setup+'"]'));
    const combination=n===9025143?[jar,p,pigment]:[jar,p,pigment,l];
    const review=profile(jar,combination);
    A.deepEqual(review.plan,profile(jar,[jar]).plan);
    A(!review.issues.some(v=>/Data pack|Keep only one/.test(v)));
    for(const wrong of packs.filter(f=>f.id!==p.id)){
      A(profile(jar,[jar,p,wrong]).issues.some(v=>v.includes('Keep only one Rope Ladder Fix')));
      A(profile(jar,[jar,wrong]).issues.some(v=>v.includes('matching Carry & Quarry')));
      counts.wrong++;
    }
    A(profile(jar,[jar],[p]).issues.some(v=>v.includes('datapacks/')));
    A(!profile(jar,[p]).plan);
    counts.profileChecks++;
    await input(jar).arrayBuffer();
    if(audit) counts.verifiedJars++;
    visit(n,game,loader);
    if(!active.has(n)){
      A(!dialog.open&&button.disabled&&jump.hash==='#file-'+n);
      counts.archived++;
      continue;
    }
    A(dialog.open&&get('pick-both').hidden&&get('pick-one').href===jar.downloadUrl);
    const details=[...dialog.querySelectorAll('details.pick-world')];
    A.equal(details.length,8);
    A(details.every(el=>!el.open&&el.textContent.includes('world host')&&el.textContent.includes('datapacks/')));
    const links=details.map(el=>el.querySelector('a').href);
    A.deepEqual(links.sort(),[p.downloadUrl,l.downloadUrl,pigment.downloadUrl,byID[jar.optionalQuarryRecoveryId].downloadUrl,byID[jar.optionalNurseryPackId].downloadUrl,byID[jar.optionalGlassRefiningId].downloadUrl,byID[jar.optionalLimestoneCutsId].downloadUrl,byID[jar.optionalMineralId].downloadUrl].sort());
    const own=details.filter(el=>el.querySelector('a[href="'+p.downloadUrl+'"]'));
    A.equal(own.length,1);
    A(own[0].querySelector('a[href="'+setup+'"]'));
    A.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>+a.href.split('/').pop())),sorted(plan.builds[n].optional));
    visit(p.id,game,loader);
    A(!dialog.open&&!jump.hidden&&button.disabled&&jump.hash==='#file-'+p.id&&!get('file-'+p.id).hidden);
    await lists(jar,p,l,packs[(i+1)%packs.length],pigment);
    counts.current++;
  }
  A.equal(counts.current,19);A.equal(counts.archived,21);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  w.close();
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
