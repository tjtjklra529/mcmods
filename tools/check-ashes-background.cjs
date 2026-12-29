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
const names='https://wiki.mcmods.esmp.app/mods/cinder-tyrant/', hash='#earn-ashes-to-ashes', guide=names+hash;
const groups=[
  [10231014,9861689,10231250,10230723],
  [9857370,10241370,10242073,10255074,9857751,9857763,9857766],
  [9857328,9856997],
  [9862301,9854649,9630291,9306442]
];
const held=[9564570,9564521,9564400,9564363,9578201,9565374,9565278,9563281,9563258,9563255,9563234];
const previous=[9857751,9856997,9854649,9630291,9306442];
const packs=groups.map(([parent])=>files.find(f=>f.parentId===parent&&f.role==='Data pack'));
const ids=packs.map(f=>f.id),sorted=a=>[...a].sort((a,b)=>a-b);
const active=new Set(Object.values(plan.rows).map(row=>row['cinder-tyrant']).filter(Boolean));
const archives=process.env.MCMODS_ASHES_ARCHIVES,proof=process.env.MCMODS_ASHES_FILES;
const audit=proof?Object.fromEntries(JSON.parse(fs.readFileSync(proof,'utf8')).map(f=>[f.fileId,f])):null;
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const counts={ids,current:0,archived:0,held:0,player:0,server:0,platformConflicts:0,profileChecks:0,
              mixedScans:0,verifiedJars:0,realArchives:!!archives&&!!audit,unrelated:0};
A.equal(jars.length,139);A.equal(new Set(ids).size,4);
const guideFor=f=>names+'?mc='+f.gameVersions[0]+'&loader=Fabric&file='+f.id+hash;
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
  const pin=f.role==='Primary'?(plan.pins[f.id]||plan.history[f.id].pin)[1]:f.sha256;
  let bytes=pin;
  if(f.role==='Primary' && audit) bytes=fs.readFileSync(path.resolve(process.env.MCMODS_ASHES_ROOT,audit[f.id].archive));
  if(f.role==='Data pack' && archives) {
    A.equal(path.basename(f.filename),f.filename);
    bytes=fs.readFileSync(path.join(archives,f.filename));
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
  const query='?game='+jar.gameVersions[0]+'&loader=Fabric&mods=cinder-tyrant';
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
    A.match(note.textContent,/obsidian.*200 XP.*datapacks\/.*[Uu]ntested/);
    A(note.textContent.includes(server?'administrator':'world host'));
    A(!/cuts are already|resourcepacks|recipes/.test(note.textContent));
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
  const home=open('','?q=ashes+to+ashes',['release-index','picker','filter']);
  function search(query,expected){
    load(home.w,'/?q='+query);
    const rows=[...home.d.querySelectorAll('[data-file-results] li[data-file-match]')];
    A.deepEqual(sorted(rows.map(row=>+row.dataset.fileMatch)),sorted(expected),query);
    return rows;
  }
  search('ashes+to+ashes',ids);
  search('ashes+datapack+v0.0.1+1.21.11+Fabric',[ids[1]]);
  search('ashes&game=1.21.4&loader=Fabric',[]);
  search('ashes&game=1.21.11&loader=Quilt',[]);
  search('ashes&game=26.2&loader=Fabric',[ids[2]]);
  const exact=search('obsidian+background&game=1.21.11',[ids[1]])[0].textContent;
  A(exact.includes('#10255074')&&exact.includes('#9857751')&&!exact.includes('#9857370')&&!exact.includes('#9565374'));
  home.w.close();
  const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
  function visit(n,game,loader){
    load(w,'/'+route+'?game='+game+'&loader='+loader+'&q='+n+'#file-'+n);
    A(!dialog.open&&!dialog.querySelector('.pick-files a[href],#pick-one[href]'));
    button.click();
  }
  for(const [k,p] of packs.entries()){
    const data=plan.dataPacks[p.id],row=get('file-'+p.id);
    A.equal(data.guide,guide);
    A.equal(data.title,'Ashes to Ashes');
    A.equal(data.type,'world');
    A(!p.testedPlatforms&&!plan.extras[p.id]&&!plan.builds[p.id]&&!plan.ownerByFile[p.id]);
    A.deepEqual(data.companions,sorted(groups[k]));
    A.deepEqual(data.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A(!read('resource-packs/index.html').includes('file-'+p.id));
    A(row.querySelector('a[href="'+guide+'"]'));
    for(const word of ['obsidian','200 XP','datapacks/','Untested','world host']) A(row.textContent.includes(word),word);
    A(!/Also tested with|resourcepacks|recipe/.test(row.textContent));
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
    A.equal(jar.optionalDataPackId,p?.id);
    A.deepEqual(packs.filter(f=>row.querySelector('a[href="'+f.downloadUrl+'"]')),p?[p]:[]);
    if(!p){
      A(!row.querySelector('a[href$="'+hash+'"]'));
      if(held.includes(n)){
        const same=packs.find(f=>f.gameVersions.includes(game));
        A(profile(jar,[jar,same]).issues.some(v=>v.includes('matching Cinder Tyrant')));
        await owned(jar,same);
        A.match(reviewPane.textContent,/No matching Cinder Tyrant/);
        A.deepEqual(links(),[guide]);
        counts.held++;
      } else counts.unrelated++;
      continue;
    }
    A(row.querySelector('a[href="'+guideFor(jar)+'"]'));
    const review=profile(jar,[jar,p]);
    A.deepEqual(review.plan,profile(jar,[jar]).plan);
    A(!review.issues.some(v=>/Data pack|Keep only one/.test(v)));
    A(profile(jar,[jar,p,wrong]).issues.some(v=>v.includes('Keep only one Ashes to Ashes')));
    A(profile(jar,[jar,wrong]).issues.some(v=>v.includes('matching Cinder Tyrant')));
    A(profile(jar,[jar],[p]).issues.some(v=>v.includes('datapacks/')));
    A(!profile(jar,[p]).plan);
    counts.profileChecks++;
    await owned(jar,p);
    A.deepEqual(links(),[guideFor(jar)]);
    A(!/Keep only one|No matching Cinder Tyrant/.test(reviewPane.textContent));
    if(audit) counts.verifiedJars++;
    await owned(jar,p,wrong);
    A.match(reviewPane.textContent,/Keep only one Ashes to Ashes/);
    A.deepEqual(links(),[guide]);
    if(n===10255074){
      await owned(jar,p,byID[9565374]);
      A.deepEqual(links(),[guide]);
    }
    visit(n,game,loader);
    if(previous.includes(n)){
      A(!active.has(n)&&!dialog.open&&button.disabled&&jump.hash==='#file-'+n);
      counts.archived++;
      continue;
    }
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
  A.equal(counts.current,12);A.equal(counts.archived,5);A.equal(counts.held,11);A.equal(counts.unrelated,111);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  check.w.close();w.close();
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
