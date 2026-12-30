// Static checks for both Grand Workshop Climbworks Joinery ZIPs. No browser, network or game.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='grand-workshop',project=1700306;
const guide='https://wiki.mcmods.esmp.app/mods/'+slug+'/',anchor='#climbworks-loft';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index}=catalog(plan);
const projects=JSON.parse(read('catalog.json')).projects;
const all=projects.flatMap(p=>p.files),byID=Object.fromEntries(all.map(f=>[f.id,f]));
const packs=all.filter(f=>f.climbJoinery);
const ids=packs.map(f=>f.id),sorted=a=>[...a].sort((a,b)=>a-b);
const matches=projects.find(p=>p.id===project).files.filter(f=>f.role==='Primary'&&f.edition==='Complete').map(f=>f.id);
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const archives=process.env.MCMODS_JOINERY_ROOT,grainRoot=process.env.MCMODS_GRAIN_ROOT;
const other=projects.find(p=>p.id===project).files.filter(f=>f.role==='Primary'&&f.edition!=='Complete');
A.equal(other.length,57);
A.equal(other.filter(f=>f.edition==='Core').length,48);
const counts={ids,current:0,archived:0,player:0,server:0,wrong:0,matched:0,multiple:0,verifiedBytes:0,realArchives:!!archives};
A.equal(all.length,872);A.equal(matches.length,87);A.equal(new Set(ids).size,2);
A.deepEqual(sorted(packs.map(p=>p.parentId)),[10707256,10717761]);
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
  const pin=f.sha256;
  let bytes=pin;
  const folder=f.grainGlaze?grainRoot:archives;
  if(folder){
    A.equal(path.basename(f.filename),f.filename);
    bytes=fs.readFileSync(path.join(folder,f.grainGlaze||f.climbJoinery,f.filename));
    A.equal(bytes.length,f.bytes);
    A.equal(pin,crypto.createHash('sha256').update(bytes).digest('hex'));
  }
  return {size:f.bytes,name:f.filename,arrayBuffer:async()=>bytes};
}
async function scan(w,get,...items){
  Object.defineProperty(get('files'),'files',{configurable:true,value:items.map(input)});
  get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
}
async function lists(jar,p,mod){
  const query='?game='+jar.gameVersions[0]+'&loader='+jar.loaders[0]+'&mods='+mod;
  const {w,get}=open('install/',query,['install']);
  const rows=id=>[...get(id).children].map(r=>Number(r.dataset.file));
  const setup=p.loftRoutes[jar.id];
  for(const server of [false,true]){
    if(server)get('host').click();
    const required=rows('required');
    A(required.includes(jar.id)&&!required.some(id=>plan.extras[id]),query);
    const expected=sorted(new Set(required.flatMap(n=>plan.builds[n]?.optional||[])));
    A(expected.includes(p.id));
    A.deepEqual(sorted(rows('extra-list')),server?[]:expected);
    A(!rows('world-list').some(n=>ids.includes(n)));
    if(!server){
      const note=get('extra-list').querySelector('[data-file="'+p.id+'"]');
      A(note.querySelector('a[href="'+setup+'"]'));
      A(note.querySelector('a[href="'+p.downloadUrl+'"]'));
      A(note.querySelector('a[href="'+p.pageUrl+'"]'));
      A(note.textContent.includes('untested'));
    }
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const f of packs)A.equal(text.includes(f.downloadUrl),!server&&f===p);
    A.equal(text.includes(setup),!server);
    if(!server){
      await scan(w,get,p);
      A.match(get('progress').textContent,/ 1 optional\./);
      await scan(w,get,p,p);
      A.match(get('progress').textContent,/ 1 optional\./);
      A.match(get('results').textContent,/Duplicate/);
      const grain=byID[jar.grainGlazePackId];
      A.equal(grain.grainGlaze,p.climbJoinery);
      A(expected.includes(grain.id));
      A(grain.grainRoutes[jar.id] && grain.grainRoutes[jar.id]!==setup);
      await scan(w,get,p,grain);
      A.match(get('progress').textContent,/ 2 optional\./);
      counts.multiple++;
    }
    counts[server?'server':'player']++;
  }
  w.close();
}
async function run(){
  const home=open('','?q=climbworks+joinery',['release-index','picker','filter']);
  function search(query,expected){
    load(home.w,'/?q='+query);
    const rows=[...home.d.querySelectorAll('[data-pack-match]:not([hidden])')];
    A.deepEqual(sorted(rows.map(row=>+row.dataset.id)),sorted(expected),query);
  }
  search('climbworks+joinery',ids);
  search('climbworks+joinery&game=1.19.2',[packs.find(f=>f.parentId===10707256).id]);
  search('climbworks+joinery&game=1.21.8&loader=Fabric',[packs.find(f=>f.parentId===10717761).id]);
  search('climbworks+joinery&game=1.19.2&loader=NeoForge',[]);
  home.w.close();
  const rp=open('resource-packs/','',[]);
  const loc=open('projects/'+slug+'/','',[]);
  for(const p of packs){
    const extra=plan.extras[p.id],legacy=p.parentId===10707256;
    const related=matches.filter(i=>(byID[i].gameVersions[0]==='1.19.2')===legacy);
    A.equal(related.length,legacy?5:82);
    A.equal(plan.ownerByFile[p.id],project);
    A.deepEqual(extra.companions,sorted(related));
    A.deepEqual(extra.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A(!p.testedPlatforms&&!plan.dataPacks[p.id]&&!plan.builds[p.id]);
    A.deepEqual(p.environments,['Client']);A.deepEqual(p.java,[]);
    A.equal(extra.slot,'climbJoineryPackId');
    A.deepEqual(sorted(Object.keys(extra.loftRoutes).map(Number)),sorted(related.filter(n=>!!plan.builds[n])));
    A.deepEqual(sorted(Object.keys(p.loftRoutes).map(Number)),sorted(related));
    if(archives)counts.verifiedBytes+=input(p).size;
    for(const view of [rp,loc]){
      const row=view.get('file-'+p.id);
      A.equal(row.querySelector('h3').textContent,p.name);
      A.equal(row.querySelector('a.button').href,p.downloadUrl);
      A(row.querySelector('a[href="'+guide+anchor+'"]'));
      A.match(row.textContent,/resourcepacks\/.*CurseForge lists Fabric.*untested/);
      A(!/Also tested with|datapacks\//.test(row.textContent));
      const links=[...row.querySelectorAll('details li a')];
      A.deepEqual(sorted(links.map(a=>+a.hash.split('-').pop())),sorted(related));
    }
  }
  for(const f of other){
    const row=loc.get('file-'+f.id);
    for(const p of packs)A(!row.querySelector('a[href="'+p.downloadUrl+'"]'));
    A(!row.querySelector('a[href*="loftFile="]'));
    A(!plan.builds[f.id]?.optional.some(i=>ids.includes(i)));
  }
  counts.excluded=other.length;
  loc.w.close();rp.w.close();
  for(const f of all)A.equal(!!f.climbJoineryPackId,matches.includes(f.id));
  for(const key of [slug]){
    const route='projects/'+key+'/';
    const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
    const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
    for(const jar of projects.find(project=>project.slug===key).files.filter(f=>matches.includes(f.id))){
      const n=jar.id,p=byID[jar.climbJoineryPackId],wrong=packs.find(f=>f!==p);
      const game=jar.gameVersions[0],loader=jar.loaders[0],row=get('file-'+n);
      const setup=p.loftRoutes[n],href=new URL(setup);
      A.equal(href.origin+href.pathname,guide);
      A.equal(href.hash,anchor);
      A.equal(setup,guide+'?loftFile='+n+anchor);
      A.deepEqual(packs.filter(f=>row.querySelector('a[href="'+f.downloadUrl+'"]')),[p]);
      A(row.querySelector('a[href="'+setup+'"]'));
      A.deepEqual(packWarnings(plan,[n,p.id],game,index),[]);
      const [warn]=packWarnings(plan,[n,wrong.id],game,index);
      A.equal(warn.pick,p.id);A(!warn.present);
      A(packWarnings(plan,[n,p.id,wrong.id],game,index)[0].present);
      counts.wrong++;counts.matched++;
      load(w,'/'+route+'?game='+game+'&loader='+loader+(jar.edition?'&edition='+jar.edition:'')+'&q='+n+'#file-'+n);
      A(!dialog.open&&!dialog.querySelector('.pick-files a[href],#pick-one[href]'));
      button.click();
      if(!plan.builds[n]){
        A(!dialog.open&&button.disabled&&jump.hash==='#file-'+n,n);
        counts.archived++;
        continue;
      }
      A(dialog.open&&get('pick-one').href===jar.downloadUrl,n);
      A.equal(dialog.querySelector('.pick-loft a').href,setup);
      A.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>+a.href.split('/').pop())),sorted(plan.builds[n].optional));
      A.equal(plan.extras[p.id].loftRoutes[n],setup);
      await lists(jar,p,slug+'-'+jar.edition.toLowerCase());
      counts.current++;
    }
    w.close();
  }
  counts.grainScans=grainRoot&&archives?counts.multiple:0;
  A.equal(counts.current,counts.multiple);
  A.equal(counts.current,24);A.equal(counts.archived,63);A.equal(counts.matched,87);
  A.equal(counts.player,24);A.equal(counts.server,24);A(counts.multiple>0);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
