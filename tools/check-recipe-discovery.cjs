// Static release checks, install plans, exact-file search and local import tests. Never download a file.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {analyzeProfile}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',route='projects/cinder-tyrant/',project=1762839;
const catalog=JSON.parse(read('catalog.json')).projects;
const files=catalog.find(p=>p.id===project).files;
const byID=Object.fromEntries(files.map(f=>[f.id,f]));
const jars=files.filter(f=>f.role==='Primary');
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const names='https://wiki.mcmods.esmp.app/mods/cinder-tyrant/',hash='#recipe-discovery',guide=names+hash;
const groups=[
  [9578258,9578256,9578254,9578190,9578184,9578183,9578181,9578179],
  [9578176,9578061,9578058],[9578054,9578051],[9578047,9578010,9577994,9565064]
];
const packs=groups.map(ids=>files.find(f=>f.parentId===ids.at(-1)&&f.role==='Data pack'));
const ids=packs.map(f=>f.id),sorted=a=>[...a].sort((a,b)=>a-b);
const active=new Set(Object.values(plan.rows).map(row=>row['cinder-tyrant']).filter(Boolean));
const archives=process.env.MCMODS_DISCOVERY_ROOT,proof=process.env.MCMODS_ASHES_FILES;
const audit=proof?Object.fromEntries(JSON.parse(fs.readFileSync(proof,'utf8')).map(f=>[f.fileId,f])):null;
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const counts={ids,current:0,legacy:0,player:0,server:0,platformConflicts:0,profileChecks:0,
              mixedScans:0,verifiedJars:0,realArchives:!!archives&&!!audit,unrelated:0};
A.equal(jars.length,139);A.equal(new Set(ids).size,4);
const guideFor=f=>names+'?reward='+f.id+hash;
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
  const loaders={Fabric:'0.16.14','Legacy Fabric':'0.16.14'};
  const loader=jar.loaders[0];
  return analyzeProfile(JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',
    minecraft:{version:jar.gameVersions[0],modLoaders:[{id:loader.toLowerCase().replaceAll(' ','-')+'-'+loaders[loader],primary:true}]},
    files:entries.map(f=>({projectID:project,fileID:f.id,required:true}))}),plan,
    extra.length?{inspected:true,zip:true,skipped:0,included:extra.map(f=>({id:f.id}))}:null);
}
function input(f,bad){
  const pin=f.role==='Primary'?(plan.pins[f.id]||plan.history[f.id].pin)[1]:f.sha256;
  let bytes=pin;
  if(f.role==='Primary' && audit) bytes=fs.readFileSync(path.resolve(process.env.MCMODS_ASHES_ROOT,audit[f.id].archive));
  if(f.role==='Data pack' && archives) {
    A.equal(path.basename(f.filename),f.filename);
    bytes=fs.readFileSync(path.join(archives,f.recipeDiscovery,f.filename));
  }
  if(typeof bytes!=='string'){
    A.equal(bytes.length,f.bytes);
    A.equal(pin,crypto.createHash('sha256').update(bytes).digest('hex'));
  }
  return {size:f.bytes,name:bad?'first.jar':f.filename,arrayBuffer:async()=>bytes};
}
async function scan(w,get,id,items,bad=null){
  Object.defineProperty(get(id),'files',{configurable:true,value:items.map(f=>input(f,bad===f))});
  get(id).dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
}
async function lists(jar,p,wrong){
  const query='?game='+jar.gameVersions[0]+'&loader='+encodeURIComponent(jar.loaders[0])+'&mods=cinder-tyrant';
  const {w,get}=open('install/',query,['install']);
  const rows=id=>[...get(id).children].map(r=>Number(r.dataset.file));
  for(const server of [false,true]){
    if(server)get('host').click();
    A(!get('world-extras').open&&!get('world-extras').hidden);
    A.deepEqual(rows('world-list'),[p.id]);
    A.deepEqual(rows('extra-list'),server?[]:plan.builds[jar.id].optional);
    A(rows('required').includes(jar.id)&&!rows('required').some(id=>plan.dataPacks[id]));
    A(get('plan-status').textContent.includes((1+rows('extra-list').length)+' optional.'));
    const note=get('world-list').querySelector('[data-file="'+p.id+'"]');
    A.match(note.textContent,/diamond.*Sigil.*Cinder Heart.*datapacks\/.*Joining players skip.*Static checks only/);
    A(note.textContent.includes(server?'administrator':'world host'));
    A(!/obsidian background|resourcepacks|Ashes to Ashes/.test(note.textContent));
    A.equal(note.querySelector('a.button').href,p.downloadUrl);
    const setup=note.querySelector('a[href^="'+names+'"]').href;
    A.equal(setup,guideFor(jar));
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const f of packs)A.equal(text.split(f.downloadUrl).length,f===p?2:1);
    A(text.includes(setup));get('world-extras').open=true;
    counts[server?'server':'player']++;
  }
  for(const player of [false,true]){
    if(player)get('player').click();
    await scan(w,get,'files',[p]);
    A.match(get('progress').textContent,/ 1 optional\./);
    A(!get('results').querySelector('.unmatched'));
    await scan(w,get,'files',[p,p]);
    A.match(get('progress').textContent,/ 1 optional\./);
    A.match(get('results').textContent,/Duplicate/);
    await scan(w,get,'files',[p],p);
    A.match(get('progress').textContent,/ 0 optional\. Rename 1 file/);
    await scan(w,get,'files',[wrong]);
    A.match(get('results').textContent,/No matching Cinder Tyrant/);
    A.match(get('progress').textContent,/ 0 optional\./);
    counts.mixedScans++;
  }
  get('clear').click();
  A(get('world-extras').hidden&&!get('world-list').children.length);
  w.close();
}
async function run(){
  const home=open('','?q=recipe+discovery',['release-index','picker','filter']);
  function search(query,expected){
    load(home.w,'/?q='+query);
    const rows=[...home.d.querySelectorAll('[data-file-results] li[data-file-match]')];
    A.deepEqual(sorted(rows.map(row=>+row.dataset.fileMatch)),sorted(expected),query);
    return rows;
  }
  search('recipe+discovery',ids);
  search('recipe+discovery&game=1.13.1&loader=Legacy%20Fabric',[ids[0]]);
  search('recipe+discovery&game=1.14.2&loader=Fabric',[ids[0]]);
  search('recipe+discovery&game=1.15.2&loader=Fabric',[ids[1]]);
  search('recipe+discovery&game=1.16.1&loader=Fabric',[ids[2]]);
  search('recipe+discovery&game=1.16.5&loader=Fabric',[ids[3]]);
  search('recipe+discovery&game=1.17&loader=Fabric',[]);
  search('recipe+discovery&game=1.16.5&loader=Quilt',[]);
  search('recipe+discovery&game=1.14.2&loader=Legacy%20Fabric',[]);
  home.w.close();
  const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
  function visit(n,game,loader){
    load(w,'/'+route+'?game='+game+'&loader='+encodeURIComponent(loader)+'&q='+n+'#file-'+n);
    A(!dialog.open&&!dialog.querySelector('.pick-files a[href],#pick-one[href]'));
    button.click();
  }
  for(const [k,p] of packs.entries()){
    const data=plan.dataPacks[p.id],row=get('file-'+p.id);
    A.equal(data.guide,guide);
    A.equal(data.title,'Recipe Discovery');
    A.equal(data.type,'world');
    A(!p.testedPlatforms&&!plan.extras[p.id]&&!plan.builds[p.id]&&!plan.ownerByFile[p.id]);
    A.deepEqual(data.companions,sorted(groups[k]));
    A.deepEqual(data.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A(!read('resource-packs/index.html').includes('file-'+p.id));
    A(row.querySelector('a[href="'+guide+'"]'));
    for(const word of ['diamond','Sigil','Cinder Heart','datapacks/','Static checks only','world host',k<2?'enchanted golden apple':'netherite ingot',k===0?'Legacy Fabric':'Use Fabric']) A(row.textContent.includes(word),word);
    A(!/Also tested with|resourcepacks|Ashes to Ashes/.test(row.textContent));
    for(const id of groups[k]) A(row.querySelector('a[href="/projects/cinder-tyrant/#file-'+id+'"]'));
    for(const loader of ['Quilt','Forge','NeoForge']){
      visit(p.id,p.gameVersions[0],loader);
      A(button.disabled&&jump.hidden&&row.hidden&&!dialog.open);
      counts.platformConflicts++;
    }
  }
  const check=open('install/','#check',['install']);
  const reviewPane=check.get('review');
  const owned=(...items)=>scan(check.w,check.get,'owned-files',items);
  const links=()=>[...reviewPane.querySelectorAll('a[href$="'+hash+'"]')].map(a=>a.href);
  for(const jar of jars){
    const n=jar.id,i=groups.findIndex(group=>group.includes(n)),p=packs[i],wrong=packs[(i+1)%packs.length];
    const game=jar.gameVersions[0],loader=jar.loaders[0],row=get('file-'+n);
    A.equal(jar.optionalDiscoveryId,p?.id);
    A.deepEqual(packs.filter(f=>row.querySelector('a[href="'+f.downloadUrl+'"]')),p?[p]:[]);
    if(!p){
      A(!row.querySelector('a[href$="'+hash+'"]'));
      counts.unrelated++;
      continue;
    }
    const legacy=game.startsWith('1.13');
    A.equal(loader,legacy?'Legacy Fabric':'Fabric');
    A.equal(jar.optionalDataPackId,undefined);
    A.deepEqual(jar.dependencies.map(x=>x.projectId),legacy?[]:[306612]);
    A.equal(plan.dataPacks[p.id].discoveryRoutes[n],guideFor(jar));
    A.equal(jar.runtimeProfile,legacy?'Legacy Fabric, generation '+(game==='1.13.2'?'1':'2'):'Fabric');
    A(row.querySelector('a[href="'+guideFor(jar)+'"]'));
    if(legacy){
      counts.legacy++;
      // The local checklist distinguishes Legacy Fabric from a plain Fabric profile.
      A(!profile({...jar,loaders:['Fabric']},[jar,p]).plan);
    }
    {
      const review=profile(jar,[jar,p]);
      A(review.plan);
      A.deepEqual(review.plan,profile(jar,[jar]).plan);
      A(!review.issues.some(v=>/Data pack|Keep only one/.test(v)));
      A(profile(jar,[jar,p,wrong]).issues.some(v=>v.includes('Keep only one Recipe Discovery')));
      A(profile(jar,[jar,wrong]).issues.some(v=>v.includes('matching Cinder Tyrant')));
      A(profile(jar,[jar],[p]).issues.some(v=>v.includes('datapacks/')));
      A(!profile(jar,[p]).plan);
      counts.profileChecks++;
    }
    await owned(jar,p);
    A.deepEqual(links(),[guideFor(jar)]);
    A(!/Keep only one|No matching Cinder Tyrant/.test(reviewPane.textContent));
    if(audit) counts.verifiedJars++;
    await owned(jar,p,wrong);
    A.match(reviewPane.textContent,/Keep only one Recipe Discovery/);
    A.deepEqual(links(),[guide]);
    await owned(p,byID[9578196]);
    A.deepEqual(links(),[guide]);
    A.match(reviewPane.textContent,/No matching Cinder Tyrant/);
    await owned(jar,p,byID[9578196]);
    A.deepEqual(links(),[guide]);
    visit(n,game,loader);
    A(active.has(n)&&dialog.open&&get('pick-both').hidden&&get('pick-one').href===jar.downloadUrl);
    const details=[...dialog.querySelectorAll('details.pick-world')];
    A.equal(details.length,1);
    A(details.every(el=>!el.open&&el.textContent.includes('world host')&&el.textContent.includes('datapacks/')));
    A.deepEqual([...details[0].querySelectorAll('a')].map(a=>a.href),[p.downloadUrl,guideFor(jar)]);
    A.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>+a.href.split('/').pop())),sorted(plan.builds[n].optional));
    visit(p.id,game,loader);
    A(!dialog.open&&!jump.hidden&&button.disabled&&jump.hash==='#file-'+p.id&&!get('file-'+p.id).hidden);
    await lists(jar,p,wrong);
    counts.current++;
  }
  A.equal(counts.current,17);A.equal(counts.legacy,3);A.equal(counts.profileChecks,17);A.equal(counts.unrelated,122);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  check.w.close();w.close();
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
