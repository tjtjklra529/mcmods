// Check exact released world pack links separately from player artwork.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM || 'jsdom');
const crypto=require('node:crypto'), archives=process.env.MCMODS_LAMP_ARCHIVES, limestone=process.env.MCMODS_LIMESTONE_ARCHIVES;
const root=process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const {analyzeProfile,catalog}=require(path.join(root,'assets/install.js'));
const slug='grand-workshop-signalworks',key=slug,owner=1700328,base='https://mcmods.esmp.app/',route='projects/'+slug+'/';
const guide='https://wiki.mcmods.esmp.app/mods/grand-workshop-signalworks/#lamp-bench';
const projects=JSON.parse(read('catalog.json')).projects;
const files=projects.find(p=>p.id===owner).files, file=n=>files.find(f=>f.id===n);
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const all=new Map(projects.flatMap(p=>p.files.map(f=>[f.id,{projectID:p.id,f}])));
const sorted=values=>[...values].sort((a,b)=>a-b);
const active=new Set(Object.values(plan.rows).map(row=>row[key]).filter(Boolean));
const excluded=[10265931,10249208];
const jars=files.filter(f=>f.role==='Primary'&&!excluded.includes(f.id));
assert.equal(jars.length,20);
const coreFor=n=>plan.builds[n]?.core||plan.historicalRequirements[n][0];
const lampQuery=(n,core=coreFor(n))=>new URLSearchParams({mc:file(n).gameVersions[0],
  loader:file(n).loaders[0],edition:'standalone',lampFile:n,lampCore:core,lampPlans:1}).toString();
const groups=['1.19.2','1.20.1-1.20.4','1.21-1.21.1','1.21.4-26.3'].map(group=>{
  const members=jars.filter(f=>{
    const game=f.gameVersions[0];
    const expected=game==='1.19.2'?game:game.startsWith('1.20.')?'1.20.1-1.20.4':
      (game==='1.21'||game==='1.21.1')?'1.21-1.21.1':'1.21.4-26.3';
    return group===expected;
  }).map(f=>f.id);
  return [members.filter(i=>active.has(i)),members.filter(i=>!active.has(i))];
});
assert.deepEqual(groups.map(([curr,old])=>[curr.length,old.length]),[[1,1],[4,3],[3,0],[7,1]]);
const packs=groups.map(([ids])=>files.find(f=>ids.includes(f.parentId)&&f.role==='Data pack'));
const packIDs=packs.map(f=>f.id), worlds=Object.values(plan.dataPacks);
assert.equal(new Set(packIDs).size,4);
assert.deepEqual(sorted(worlds.filter(f=>f.project===owner).map(f=>f.id)),sorted(packIDs));
assert.equal(worlds.length,86);
assert.equal([...all.values()].filter(({f})=>f.optionalDataPackId).length,211);
assert.equal([...all.values()].filter(({f})=>f.role==='Data pack').length,86);
for(const {f,projectID} of all.values()){
  if(projectID!==owner||!jars.includes(f))assert(!packIDs.includes(f.optionalDataPackId));
}
const errors=[], tick=()=>new Promise(resolve=>setImmediate(resolve));
const counts={ids:packIDs,current:0,archived:0,playerLists:0,serverLists:0,exact:0,conflicts:0,profiles:0,recognized:0,realArchives:!!archives&&!!limestone,dualPlans:0,dualScans:0,corePairs:0,excluded:0};
function open(page, query, scripts){
  const {window:w}=new JSDOM(read(page+'index.html'),{url:base+page+query,runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(String(e)))});
  const d=w.document,get=id=>d.getElementById(id),dialog=get('download-picker');
  if(dialog){dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};}
  w.fetch=w.open=()=>assert.fail('Unexpected request');
  // Use the approved archives in staging. Site-only runs can exercise the UI with pinned digests.
  Object.defineProperty(w.crypto,'subtle',{value:{digest:async (alg,bytes)=>{
    assert.equal(alg,'SHA-256');
    return archives ? crypto.createHash('sha256').update(bytes).digest() : Buffer.from(bytes,'hex');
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
async function checkList(n,pack,query){
  const {get,w}=open('install/',query+'&mods='+key,['install']);
  const art=[...new Set([...plan.builds[coreFor(n)].optional,...plan.builds[n].optional])];
  if(file(n).gameVersions[0]==='1.20.1')assert(art.includes(10019478));
  const rows=id=>[...get(id).children].map(r=>Number(r.dataset.file));
  const timber=all.get(coreFor(n)).f.optionalTimberId;
  const offcuts=all.get(coreFor(n)).f.optionalOffcutsId;
  assert.equal(plan.dataPacks[offcuts].title,"Workshop Offcuts");
  assert.equal(plan.dataPacks[timber].title,"Workshop Timber");
  for (const server of [false,true]){
    if(server)get('host').click();
    assert(!get('world-extras').hidden && !get('world-extras').open);
    assert.deepEqual(sorted(rows('world-list')),sorted([pack.id,offcuts,timber]));
    assert(rows('required').includes(n) && rows('required').includes(coreFor(n)));
    assert(!rows('required').some(id=>packIDs.includes(id)));
    assert.deepEqual(rows('extra-list'),server?[]:art);
    const list=get('world-list').querySelector('[data-file="'+pack.id+'"]');
    for(const url of [pack.pageUrl,pack.downloadUrl]) assert(list.querySelector('a[href="'+url+'"]'));
    const setup=new URL(list.querySelector('a[href^="https://wiki.mcmods.esmp.app/"]').href);
    assert.equal(setup.origin+setup.pathname+setup.hash,guide);
    assert.deepEqual(setup.searchParams.getAll('mc'),file(n).gameVersions);
    assert.deepEqual(setup.searchParams.getAll('loader'),file(n).loaders);
    assert.equal(setup.search,'?'+lampQuery(n));
    assert.match(list.textContent,/Core/);
    assert.match(list.textContent,/datapacks\//);
    assert(!list.textContent.includes('cuts'));
    assert.match(list.textContent,server?/administrator/:/world host/);
    assert(!list.textContent.includes('resourcepacks'));
    get('copy-list').click();await tick();
    const text=get('copy-fallback').value;
    if(!server)assert.match(text,/if your host installed Lamp Plans/);
    assert.equal(text.split(pack.downloadUrl).length,2);
    assert(text.includes(setup.href) && text.includes('datapacks/') && text.includes('untested'));
    assert.equal(text.split(/\r?\n/).includes('Optional resource packs'),!server && !!art.length);
    for (const id of art) assert.equal(text.includes(all.get(id).f.downloadUrl),!server);
    assert(!packs.some(p=>p!==pack && text.includes(p.downloadUrl)));
    if(server)counts.serverLists++;else counts.playerLists++;
    get('world-extras').open=true;
  }
  get('player').click();
  assert(!get('world-extras').open);
  if(n===pack.parentId){
    const scan=async (id,items,rename=false)=>{
      const inputs=items.map(f=>{
        assert.equal(path.basename(f.filename),f.filename);
        const body=archives?fs.readFileSync(path.join(archives,f.filename)):f.sha256;
        if(archives)assert.equal(body.length,f.bytes);
        return {name:rename?'renamed.jar':f.filename,size:f.bytes,arrayBuffer:async()=>body};
      });
      Object.defineProperty(get(id),'files',{value:inputs,configurable:true});
      get(id).dispatchEvent(new w.Event('change'));await tick();
    };
    await scan('owned-files',[pack]);
    assert(get('owned-results').textContent.includes(pack.name));
    assert(get('world-list').querySelector('.in-hand'));
    assert.match(get('review').textContent,/datapacks\//);
    assert(!get('owned-results').textContent.includes('resourcepacks'));
    await scan('owned-files',[pack,packs.find(p=>p!==pack)]);
    assert.match(get('review').textContent,/Keep only one Signalworks Lamp Plans/);
    await scan('owned-files',[pack],true);
    assert(!get('world-list').querySelector('.in-hand'));
    assert.match(get('owned-results').textContent,/lowercase \.zip/);
    await scan('files',[pack],true);
    assert.match(get('progress').textContent,/ 0 optional\. Rename 1 file/);
    assert.match(get('results').textContent,/lowercase \.zip/);
    await scan('files',[pack]);
    assert.match(get('results').textContent,/datapacks\//);
    assert(!get('results').textContent.includes('resourcepacks'));
    assert(!get('results').querySelector('.unmatched'));
    assert.match(get('progress').textContent,/^0 of .* required files matched\. 1 optional\./);
    await scan('files',[pack,pack]);
    assert.match(get('results').textContent,/Duplicate/);
    assert.match(get('progress').textContent,/ 1 optional\./);
    await scan('files',[packs.find(p=>p!==pack)]);
    assert.match(get('results').textContent,/No matching standalone Signalworks/);
    assert.match(get('progress').textContent,/ 0 optional\./);
    get('host').click();
    await scan('files',[pack]);
    assert.match(get('progress').textContent,/ 1 optional\./);
    counts.recognized++;
  }
  get('clear').click();
  assert(get('world-extras').hidden && !get('world-list').children.length);
  w.close();
}
async function dual(n,pack,query,carry){
  const companion=worlds.find(p=>p.title==='Limestone Restoration' && p.companions.includes(carry)), limestoneId=companion.id;
  assert.equal(companion.project,1720494);
  const {w,get}=open('install/',query+'&mods='+key+',carry-quarry',['install']);
  const rows=id=>[...get(id).children].map(r=>Number(r.dataset.file));
  const timber=all.get(coreFor(n)).f.optionalTimberId;
  const offcuts=all.get(coreFor(n)).f.optionalOffcutsId;
  assert.equal(plan.dataPacks[offcuts].title,"Workshop Offcuts");
  assert.equal(plan.dataPacks[timber].title,"Workshop Timber");
  const pigmentsId=all.get(carry).f.optionalQuarryPigmentsId;
  assert.equal(plan.dataPacks[pigmentsId].title,'Quarry Pigments');
  const ropeId=all.get(carry).f.optionalRopeLadderId;
  assert.equal(plan.dataPacks[ropeId].title,'Rope Ladder Fix');
  const mineralId=all.get(carry).f.optionalMineralId;
  assert.equal(plan.dataPacks[mineralId].title,'Mineral Packing');
  const cutsId=all.get(carry).f.optionalLimestoneCutsId;
  assert.equal(plan.dataPacks[cutsId].title,'Limestone Cuts');
  const glassId=all.get(carry).f.optionalGlassRefiningId;
  assert.equal(plan.dataPacks[glassId].title,'Glass Refining');
  const nurseryId=all.get(carry).f.optionalNurseryPackId;
  assert.equal(plan.dataPacks[nurseryId].title,'Seed Nursery');
  const recoveryId=all.get(carry).f.optionalQuarryRecoveryId;
  assert.equal(plan.dataPacks[recoveryId].title,'Quarry Recovery');
  const triple=sorted([pack.id,limestoneId,pigmentsId]);
  const active=profile(n,[carry,n,coreFor(n),...triple]);
  assert.deepEqual(active.plan,profile(n,[carry,n,coreFor(n)]).plan);
  assert(!active.issues.some(v=>/Data pack|Keep only one/.test(v)));
  assert.deepEqual(sorted(active.extra.map(v=>v.file.id)),triple);
  assert(profile(n,[n,limestoneId]).issues.some(v=>v.includes('matching Carry & Quarry')));
  assert(profile(n,[carry,pack.id]).issues.some(v=>v.includes('matching standalone Signalworks')));
  for(const server of [false,true]){
    if(server)get('host').click();
    assert.deepEqual(sorted(rows('world-list')),sorted([...triple,ropeId,recoveryId,nurseryId,glassId,cutsId,mineralId,offcuts,timber]));
    assert([n,carry].every(i=>rows('required').includes(i)));
    assert(!triple.some(i=>rows('required').includes(i)));
    assert(get('plan-status').textContent.includes((11+rows('extra-list').length)+' optional.'));
    get('copy-list').click();await tick();
    const text=get('copy-fallback').value;
    for(const id of [...triple,ropeId,recoveryId,nurseryId,glassId,cutsId,mineralId,offcuts,timber]){
      const world=plan.dataPacks[id];
      assert.equal(text.split(world.url).length,2);
      const li=get('world-list').querySelector('[data-file="'+id+'"]');
      const url=new URL(li.querySelector('a[href^="https://wiki.mcmods.esmp.app/"]').href);
      assert.equal(url.origin+url.pathname+url.hash,world.guide);
      if(id===offcuts){
        assert.equal(url.search,'?offcuts='+coreFor(n));
        assert.equal(url.hash,'#workshop-offcuts');
        assert(text.includes(url.href));
        continue;
      }
      if(id===timber){
        assert.equal(url.search,'?timber='+coreFor(n));
        assert.equal(url.hash,'#workshop-timber');
        assert(text.includes(url.href));
        continue;
      }
      if(id===mineralId){
        assert.equal(url.search,'?mineralFile='+carry);
        assert.equal(url.hash,'#mineral-packing');
        assert(text.includes(url.href));
        continue;
      }
      if(id===cutsId){
        assert.equal(url.search,'?cutsFile='+carry);
        assert.equal(url.hash,'#limestone-cuts');
        assert(text.includes(url.href));
        continue;
      }
      if(id===glassId){
        assert.equal(url.search,'?glassFile='+carry);
        assert(text.includes(url.href));
        continue;
      }
      if(id===nurseryId){
        assert.equal(url.search,'?nurseryFile='+carry);
        assert(text.includes(url.href));
        continue;
      }
      if(id===recoveryId){
        assert.equal(url.search,'?recoveryFile='+carry);
        assert(text.includes(url.href));
        continue;
      }
      if(id===pack.id) assert.equal(url.search,'?'+lampQuery(n));
      else {
        assert.equal(url.searchParams.get('file'),String(carry));
        assert.equal(url.searchParams.get('edition'),null);
      }
      assert(text.includes(url.href));
    }
    counts.dualPlans++;
  }
  async function scan(which,ids){
    const value=ids.map(i=>{
      const f=all.get(i).f;
      const folder=i===pigmentsId?process.env.MCMODS_PIGMENTS_ARCHIVES:packIDs.includes(i)?archives:limestone;
      if(i!==pigmentsId)assert.equal(!!folder,!!archives);
      const body=folder?fs.readFileSync(path.join(folder,f.filename)):f.sha256;
      if(folder)assert.equal(body.length,f.bytes);
      return {name:f.filename,size:f.bytes,arrayBuffer:async()=>body};
    });
    Object.defineProperty(get(which),'files',{value,configurable:true});
    get(which).dispatchEvent(new w.Event('change'));await tick();
  }
  await scan('owned-files',triple);
  assert.equal(get('world-list').querySelectorAll('.in-hand').length,3);
  assert(!get('review').textContent.includes('Keep only one'));
  for(const id of triple)assert(get('review').querySelector('a[href="'+plan.dataPacks[id].guide+'"]'));
  await scan('files',triple);
  assert.match(get('progress').textContent,/ 3 optional\./);
  assert(!get('results').querySelector('.unmatched'));
  await scan('files',[...triple,limestoneId,pack.id]);
  assert.match(get('progress').textContent,/ 3 optional\./);
  assert.match(get('results').textContent,/Duplicate/);
  counts.dualScans++;
  w.close();
}
async function run(){
  const {index}=catalog(plan);
  const home=open('', '?q=lamp+plans', ['release-index','picker','filter']);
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
  search('q=signalworks+lamp+plans',packIDs);
  search('q=lamp+plans',packIDs);
  search('q=lamp+plans+v0.0.1+1.21.1+Fabric',[packs[2].id]);
  search('q=Signalworks+v0.0.1+1.21.1+Fabric',[]);
  search('q=data+pack',worlds.map(p=>p.id));
  for (const [game,loader] of [['1.21','NeoForge'],['1.21','Quilt'],['1.20.4','Quilt'],['1.21.8','Fabric'],['26.3','NeoForge']]){
    search('q=lamp+plans&game='+game+'&loader='+loader,[]);
  }
  search('q=lamp+plans&game=1.21.1&loader=Quilt',[packs[2].id]);
  search('q=lamp+plans&game=26.3&loader=Fabric',[packs[3].id]);
  assert.match(home.d.querySelector('[data-file-results]').textContent,/Requires standalone Signalworks and Core/);
  assert(!home.d.querySelector('[data-file-results]').textContent.includes('9025143'));
  home.w.close();
  for (const [k,[current,legacy]] of groups.entries()){
    const pack=packs[k], id=pack.id, info=plan.dataPacks[id], wrong=packs[(k+1)%packs.length].id;
    assert.deepEqual(sorted(info.companions),sorted([...current,...legacy]));
    assert(!index.has(id) && !plan.ownerByFile[id] && !plan.serverFiles.items[id] && !plan.extras[id]);
    assert(!pack.testedPlatforms && pack.staticPlatforms.length===current.length);
    assert(!read('resource-packs/index.html').includes('file-'+id));
    const own=get('file-'+id);
    assert.equal(own.dataset.role,'Data pack');
    assert(own.querySelector('a[href="'+guide+'"]'));
    assert(own.textContent.includes('datapacks/') && own.textContent.includes('untested'));
    assert(!own.textContent.includes('Also tested with'));
    for (const n of [...current,...legacy]){
      const mod=file(n), game=mod.gameVersions[0], loader=mod.loaders[0], row=get('file-'+n);
      assert.equal(mod.optionalDataPackId,id);
      const link=new URL(row.querySelector('a[href*="lampPlans=1"]').href);
      assert.equal(link.origin+link.pathname+link.hash,guide);
      assert.equal(link.search,'?'+lampQuery(n));
      assert.deepEqual(packs.filter(p=>row.querySelector('a[href="'+p.downloadUrl+'"]')),[pack]);
      assert.equal(row.querySelector('a.button').href,mod.downloadUrl);
      const core=coreFor(n), full=plan.rows[game+'|'+loader]['grand-workshop-complete'];
      const other=worlds.find(p=>p.companions.includes(full)&&p.title==="Workshop Blueprints");
      assert.equal(other.project,1700306);
      for(const baseId of plan.workshopPairs[n]){
        const analysis=profile(n,[n,baseId,id]);
        assert.equal(analysis.extra[0].file.id,id);
        assert.deepEqual(sorted(analysis.found.map(f=>f.id)),sorted([n,baseId]));
        assert.deepEqual(analysis.plan,profile(n,[n,baseId]).plan);
        assert(!analysis.issues.some(v=>/Data pack|Lamp Plans/.test(v)));
        const timber=all.get(baseId).f.optionalTimberId;
        assert(!profile(n,[n,baseId,id,timber,all.get(baseId).f.optionalOffcutsId]).issues.some(v=>/Data pack|Lamp Plans|Do not mix/.test(v)));
        counts.corePairs++;
      }
      assert(profile(n,[n,id]).issues.some(v=>v.includes('one compatible Core')));
      const badCore=Object.keys(plan.workshop).map(Number).find(i=>plan.workshop[i][0]==='core'&&!plan.workshopPairs[n].includes(i));
      assert(profile(n,[n,badCore,id]).issues.some(v=>v.includes('one compatible Core')));
      assert(profile(n,[n,core,id,other.id]).issues.some(v=>v.includes('Do not mix the two ZIPs')));
      assert(profile(n,[n,core,wrong]).issues.some(v=>v.includes('matching standalone Signalworks')));
      assert(profile(n,[n,core,id,wrong]).issues.some(v=>v.includes('Keep only one')));
      assert(profile(n,[n,core],[id]).issues.some(v=>v.includes('datapacks/')));
      assert(profile(n,[full,id]).issues.some(v=>v.includes('matching standalone Signalworks')));
      assert(profile(n,[core,id]).issues.some(v=>v.includes('matching standalone Signalworks')));
      assert(profile(n,[n,core,other.id]).issues.some(v=>v.includes('matching Grand Workshop Complete')));
      assert(!profile(n,[id]).plan);
      counts.profiles++;
      visit(n,game,loader);button.click();
      if(legacy.includes(n)){
        assert(!dialog.open && button.disabled && jump.hash==='#file-'+n);
        counts.archived++;
        continue;
      }
      assert(dialog.open && get('pick-both').hidden);
      assert.equal(get('pick-one').href,mod.downloadUrl);
      const details=dialog.querySelector('details.pick-world');
      assert(!details.open && details.textContent.includes('world host') && details.textContent.includes('datapacks/'));
      assert.match(details.textContent,/Signalworks Lamp Plans/);
      assert.deepEqual([...details.querySelectorAll('a')].map(a=>a.href),[pack.downloadUrl]);
      assert.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>Number(a.href.split('/').pop()))),sorted(plan.builds[n].optional));
      counts.current++;
      visit(id,game,loader);button.click();
      assert(!dialog.open && !jump.hidden && button.disabled && jump.hash==='#file-'+id && !own.hidden);
      counts.exact++;
      const query='?game='+game+'&loader='+loader;
      await checkList(n,pack,query);
      const rowData=plan.rows[game+'|'+loader];
      if(rowData['carry-quarry'])await dual(n,pack,query,rowData['carry-quarry']);
      assert.equal(rowData['grand-workshop-core'],core);
    }
    for (const game of pack.gameVersions)for (const loader of pack.loaders){
      if(pack.staticPlatforms.some(([g,l])=>g===game && l===loader))continue;
      visit(id,game,loader);button.click();
      assert(button.disabled && jump.hidden && own.hidden && !dialog.open);
      counts.conflicts++;
    }
  }
  for(const n of excluded){
    const game='1.21', loader=file(n).loaders[0];
    assert(plan.lampPatterns.includes(n) && !file(n).optionalDataPackId);
    visit(n,game,loader);button.click();
    assert(dialog.open && !dialog.querySelector('.pick-world'));
    assert.equal(get('pick-one').href,file(n).downloadUrl);
    const {w,get:control}=open('install/','?game='+game+'&loader='+loader+'&mods='+key,['install']);
    assert.deepEqual(sorted([...control('world-list').children].map(x=>Number(x.dataset.file))),sorted([all.get(coreFor(n)).f.optionalTimberId,all.get(coreFor(n)).f.optionalOffcutsId]));
    assert(profile(n,[n,coreFor(n),packs[2].id]).issues.some(v=>v.includes('matching standalone Signalworks')));
    w.close();
    counts.excluded++;
  }
  assert.equal(counts.current,15);assert.equal(counts.archived,5);assert.equal(counts.corePairs,49);
  assert.equal(counts.dualPlans,30);assert.equal(counts.dualScans,15);
  // Keep the explicit Quilt choice while crossing a release with built-in layouts and a Fabric-only release.
  ui.w.history.replaceState({},'','/'+route+'?game=1.21.1&loader=Quilt');
  ui.w.dispatchEvent(new ui.w.Event('popstate'));
  button.click();
  function chooser(game,id,pack) {
    assert(dialog.open && get('pick-both').hidden);
    assert.equal(get('pick-version').textContent,game);
    assert.equal(get('pick-loader').value,id?'Quilt':'');
    assert.equal(get('pick-one').getAttribute('href'),id?file(id).downloadUrl:null);
    assert.deepEqual([...dialog.querySelectorAll('.pick-world a')].map(a=>a.href),pack?[pack.downloadUrl]:[]);
    if(!id)assert(!dialog.querySelector('.pick-files a[href]'));
  }
  chooser('1.21.1',9985136,packs[2]);
  get('pick-back').click();chooser('1.21',10249208,null);
  get('pick-back').click();chooser('1.20.4',null,null);
  get('pick-next').click();chooser('1.21',10249208,null);
  get('pick-next').click();chooser('1.21.1',9985136,packs[2]);
  assert.deepEqual(errors,[]);
  ui.w.close();
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});

