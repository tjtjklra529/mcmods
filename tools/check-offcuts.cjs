// Trace each Workshop Offcuts attachment from a released JAR through search and installation.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM || 'jsdom');
const crypto=require('node:crypto'), archives=process.env.MCMODS_OFFCUTS_ROOT, audit=process.env.MCMODS_WORKTABLE_AUDIT;
const root=process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const {analyzeProfile,catalog}=require(path.join(root,'assets/install.js'));
const slug='grand-workshop',key='grand-workshop-complete',owner=1700306,base='https://mcmods.esmp.app/',route='projects/'+slug+'/';
const guide='https://wiki.mcmods.esmp.app/mods/grand-workshop/#workshop-offcuts';
const projects=JSON.parse(read('catalog.json')).projects;
const files=projects.find(p=>p.id===owner).files, file=n=>files.find(f=>f.id===n);
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const all=new Map(projects.flatMap(p=>p.files.map(f=>[f.id,{projectID:p.id,f}])));
const sorted=values=>[...values].sort((a,b)=>a-b);
const active=new Set(Object.values(plan.rows).flatMap(row=>[row[key],row['grand-workshop-core']]).filter(Boolean));
const jars=files.filter(f=>f.role==='Primary');
const packs=files.filter(f=>f.workshopOffcuts), packIDs=packs.map(f=>f.id);
assert.equal(packs.length,4);assert.equal(jars.length,144);assert.equal(active.size,46);
const errors=[], tick=()=>new Promise(resolve=>setImmediate(resolve));
const counts={ids:packIDs,current:0,archived:0,player:0,server:0,scans:0,wrong:0,verifiedBytes:0,verifiedJars:0,realArchives:!!archives&&!!audit,profiles:0};
const proof=audit?JSON.parse(fs.readFileSync(audit,'utf8')).primaryFiles:null;
const pins=JSON.parse(read('tools/release-digests.json'));
const bytesOf=f=>{
  const hash=pins[f.id];
  const body=f.workshopOffcuts ? archives && fs.readFileSync(path.join(archives,f.workshopOffcuts,f.filename)):
    proof && fs.readFileSync(path.join(process.env.MCMODS_WORKTABLE_ROOT,proof[f.id].local));
  if(body) {
    assert.equal(body.length,f.bytes);
    assert.equal(crypto.createHash('sha256').update(body).digest('hex'),hash);
  }
  return {name:f.filename,size:f.bytes,arrayBuffer:async()=>body || hash};
};
const scan=async({get,w},key,...files)=>{
  Object.defineProperty(get(key),'files',{configurable:true,value:files.map(bytesOf)});
  get(key).dispatchEvent(new w.Event('change'));await tick();
};
function open(page, query, scripts){
  const {window:w}=new JSDOM(read(page+'index.html'),{url:base+page+query,runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(String(e)))});
  const d=w.document,get=id=>d.getElementById(id),dialog=get('download-picker');
  if(dialog){dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};}
  w.fetch=w.open=()=>assert.fail('Unexpected request');
  // Use the approved archives in staging. Site-only runs can exercise the UI with pinned digests.
  Object.defineProperty(w.crypto,'subtle',{value:{digest:async (alg,bytes)=>{
    assert.equal(alg,'SHA-256');
    return typeof bytes!=='string' ? crypto.createHash('sha256').update(bytes).digest() : Buffer.from(bytes,'hex');
  }}});
  for(const name of scripts) w.eval(read('assets/'+name+'.js'));
  return {w,d,get,dialog};
}
const ui=open(route,'',['release-index','picker','filter']);
const {get,dialog}=ui, button=ui.d.querySelector('.project-head .pick-open'), jump=ui.d.querySelector('.project-head .pick-result');
function visit(id,game,loader){
  ui.w.history.replaceState({},'','/'+route+'?game='+game+'&loader='+loader+'&q='+id+'#file-'+id);
  ui.w.dispatchEvent(new ui.w.Event('popstate'));
  assert(!dialog.open && !dialog.querySelector('#pick-one[href],#pick-details[href],.pick-files a[href]'));
}
function profile(own,ids,bundled=[]){
  const mod=file(own);
  const versions={Fabric:'0.19.5',Forge:'47.4.0',NeoForge:'21.1.1',Quilt:'0.29.2'};
  const loader=mod.loaders[0];
  const text=JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',
    minecraft:{version:mod.gameVersions[0],modLoaders:[{id:loader.toLowerCase()+'-'+versions[loader],primary:true}]},
    files:ids.map(fileID=>({fileID,projectID:all.get(fileID).projectID,required:true}))});
  return analyzeProfile(text,plan,bundled.length?{zip:true,inspected:true,skipped:0,included:bundled.map(id=>({id}))}:null);
}
async function run(){
  const {index}=catalog(plan);
  const home=open('', '?q=workshop+offcuts', ['release-index','picker','filter']);
  function search(query, expected){
    home.w.history.replaceState({},'','/?'+query);
    home.w.dispatchEvent(new home.w.Event('popstate'));
    const matches=[...home.d.querySelectorAll('[data-file-results] li[data-file-match]')];
    assert.deepEqual(sorted(matches.map(row=>Number(row.dataset.fileMatch))),sorted(expected),query);
    for (const row of matches){
      assert.match(row.textContent,/world host/);
      assert.match(row.textContent,/datapacks\//);
      assert.equal(row.querySelector('a.button').href,plan.dataPacks[row.dataset.fileMatch].url);
    }
  }
  for (const q of ['offcuts','workshop+offcuts','offcuts+core','offcuts+complete']) search('q='+q,packIDs);
  assert.match(home.d.querySelector('[data-file-results]').textContent,/Complete or Core/);
  const scanner=open('install/','',['install']);
  for (const p of packs){
    assert.equal(p.role,'Data pack');
    assert.equal(plan.dataPacks[p.id].guide,guide);
    assert.deepEqual(p.sharedWorkshopEditions,['Complete','Core']);
    assert(!index.has(p.id)&&!plan.extras[p.id]&&!plan.serverFiles.items[p.id]);
    assert(!p.testedPlatforms&&p.environments.join()==='Server');
    assert(!read('resource-packs/index.html').includes('file-'+p.id));
    const own=get('file-'+p.id);
    assert(own.querySelector('a[href="'+guide+'"]'));
    assert(own.querySelector('a.button').href===p.downloadUrl);
    assert.match(own.textContent,/datapacks\//);assert.match(own.textContent,/untested/);
    const matches=jars.filter(j=>p.gameVersions.includes(j.gameVersions[0]));
    assert.deepEqual(sorted(matches.map(j=>j.id)),sorted(plan.dataPacks[p.id].companions));
    assert.deepEqual(sorted(matches.map(j=>j.id)),sorted([p.parentId,...p.compatibleModFileIds]));
    assert.deepEqual(sorted(matches.map(j=>j.id)),sorted(Object.keys(p.offcutsRoutes).map(Number)));
    for (const [game,loader] of p.staticPlatforms) search('q=offcuts&game='+game+'&loader='+loader,[p.id]);
    await scan(scanner,'owned-files',p);
    assert(scanner.get('review').querySelector('a[href="'+guide+'"]'));
    counts.verifiedBytes+=p.bytes;
  }
  search('q=offcuts&game=1.21.8&loader=Quilt',[]);
  home.w.close();
  for(const mod of jars){
    const n=mod.id,p=file(mod.optionalOffcutsId),id=p.id, game=mod.gameVersions[0],loader=mod.loaders[0];
    const setup=guide.replace('#','?offcuts='+n+'#');
    assert.equal(p.offcutsRoutes[n],setup);
    const row=get('file-'+n);
    assert(row.querySelector('a[href="'+setup+'"]'));
    assert.equal(row.querySelector('a.button').href,mod.downloadUrl);
    assert.deepEqual(packs.filter(p=>row.querySelector('a[href="'+p.downloadUrl+'"]')),[p]);
    const profileData=profile(n,[n,id]);
    assert.equal(profileData.extra[0].file.id,id);
    assert.deepEqual(profileData.plan,profile(n,[n]).plan);
    assert(!profileData.issues.some(v=>/Data pack|Workshop Offcuts/.test(v)));
    assert(profile(n,[n],[id]).issues.some(v=>v.includes('datapacks/')));
    for (const other of packs)if(other!==p) {
      assert(profile(n,[n,other.id]).issues.some(v=>v.includes('matching Grand Workshop')));
      counts.wrong++;
    }
    const siblings=[mod.optionalTimberId,mod.optionalDataPackId,mod.optionalNameplatesId].filter(Boolean);
    const together=profile(n,[n,id,...siblings]);
    assert(!together.issues.some(v=>/Data pack|Keep only one|Do not mix/.test(v)));
    assert.deepEqual(sorted(together.extra.map(v=>v.file.id)),sorted([id,...siblings]));
    assert.equal(p.workshopOffcuts,file(mod.optionalTimberId).workshopTimber);
    assert(plan.dataPacks[id].hint.includes(game==='1.19.2'?'four vanilla':'five vanilla'));
    counts.profiles++;
    await scan(scanner,'owned-files',mod,p);
    const review=scanner.get('review');
    assert(review.querySelector('a[href="'+setup+'"]'),n+' '+review.textContent);
    counts.scans++;counts.verifiedJars++;
    visit(n,game,loader);button.click();
    if(!active.has(n)){
      assert(!dialog.open&&button.disabled&&jump.hash==='#file-'+n);
      counts.archived++;
      continue;
    }
    assert(dialog.open&&get('pick-both').hidden);
    assert.equal(get('pick-one').href,mod.downloadUrl);
    const detail=[...dialog.querySelectorAll('details.pick-world')].filter(s=>s.textContent.includes('Workshop Offcuts'));
    assert.equal(detail.length,1);assert(!detail[0].open);
    assert.deepEqual([...detail[0].querySelectorAll('a')].map(a=>a.href),[p.downloadUrl,setup]);
    visit(id,game,loader);button.click();
    assert(!dialog.open&&button.disabled&&jump.hash==='#file-'+id);
    const scene=open('install/','?game='+game+'&loader='+loader+'&mods=grand-workshop-'+mod.edition.toLowerCase(),['install']);
    const rows=id=>[...scene.get(id).children].map(r=>Number(r.dataset.file));
    for (const side of ['player','server']){
      if(side==='server')scene.get('host').click();
      assert(rows('required').includes(n));
      assert(!rows('required').some(i=>packIDs.includes(i)));
      assert(!rows('extra-list').some(i=>packIDs.includes(i)));
      assert.deepEqual(sorted(rows('world-list')),sorted([id,mod.optionalTimberId,mod.optionalDataPackId,mod.optionalNameplatesId].filter(Boolean)));
      const li=scene.get('world-list').querySelector('[data-file="'+id+'"]');
      for(const url of [p.pageUrl,p.downloadUrl,setup])assert(li.querySelector('a[href="'+url+'"]'));
      assert.match(li.textContent,side==='player'?/world host/:/administrator/);
      assert.match(li.textContent,/datapacks\//);assert(!li.textContent.includes('Complete only'));
      scene.get('copy-list').click();await tick();
      const text=scene.get('copy-fallback').value;
      assert(text.includes(setup)&&text.includes('datapacks/'));
      for(const other of packs)assert.equal(text.split(other.downloadUrl).length,other===p?2:1);
      await scan(scene,'files',p);
      assert.match(scene.get('progress').textContent,/ 1 optional\./);
      counts[side]++;
    }
    scene.w.close();
    counts.current++;
  }
  for(const f of files.filter(f=>f.workshopOffcuts)) {
    const siblings=jars.filter(j=>j.optionalOffcutsId===f.id);
    await scan(scanner,'owned-files',...siblings.slice(0,2),f);
    assert(scanner.get('review').querySelector('a[href="'+guide+'"]'));
  }
  assert.deepEqual([counts.scans,counts.profiles,counts.wrong,counts.current,counts.archived,counts.player,counts.server],
                   [144,144,432,46,98,46,46]);
  scanner.w.close();ui.w.close();
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
