// Check exact released world pack links separately from player artwork.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM || 'jsdom');
const crypto=require('node:crypto'), archives=process.env.MCMODS_LIMESTONE_ARCHIVES;
const root=process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const {analyzeProfile,catalog}=require(path.join(root,'assets/install.js'));
const slug='carry-quarry',owner=1720494,base='https://mcmods.esmp.app/',route='projects/'+slug+'/';
const guide='https://wiki.mcmods.esmp.app/mods/carry-quarry/#limestone-restoration';
const projects=JSON.parse(read('catalog.json')).projects;
const files=projects.find(p=>p.id===owner).files, file=n=>files.find(f=>f.id===n);
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const groups=[
  [[9860852],[9306071]],
  [[9860923,9966492,9973248,9981839,9981852],[9237631,9237428,9237500]],
  [[9982079,9982076,9974261,10023626,10265204],[9856757,9205319,9205151]],
  [[9856531,9857299,9979281,9980008,9980010,9980052,9987264,9987370],
    [9170782,9156518,9156206,9156195,9156186,9156177,9156169,9130274,9130117,9130056,9129933,9129328,9128694]]
];
const packs=groups.map(([ids])=>files.find(f=>f.parentId===ids[0] && f.role==='Data pack' && f.limestoneRestoration));
const packIDs=packs.map(f=>f.id), sorted=values=>[...values].sort((a,b)=>a-b);
assert.equal(new Set(packIDs).size,4);
assert.deepEqual(sorted(Object.values(plan.dataPacks).filter(f=>f.project===owner && f.guide===guide).map(f=>f.id)),sorted(packIDs));
assert.equal(files.filter(f=>f.optionalDataPackId).length,39);
assert.equal(files.filter(f=>f.role==='Data pack').length,32);
const errors=[], tick=()=>new Promise(resolve=>setImmediate(resolve));
const counts={ids:packIDs,current:0,archived:0,playerLists:0,serverLists:0,exact:0,conflicts:0,profiles:0,recognized:0,realArchives:!!archives};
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
    files:ids.map(fileID=>({fileID,projectID:owner,required:true}))});
  return analyzeProfile(text,plan,bundled.length?{zip:true,inspected:true,skipped:0,included:bundled.map(id=>({id}))}:null);
}
async function checkList(n,pack,query){
  const {get,w}=open('install/',query+'&mods='+slug,['install']);
  const rows=id=>[...get(id).children].map(r=>Number(r.dataset.file));
  for (const server of [false,true]){
    if(server)get('host').click();
    assert(!get('world-extras').hidden && !get('world-extras').open);
    assert.deepEqual(sorted(rows('world-list')),sorted([pack.id,file(n).optionalQuarryPigmentsId,file(n).optionalRopeLadderId,file(n).optionalQuarryRecoveryId,file(n).optionalNurseryPackId,file(n).optionalGlassRefiningId,file(n).optionalLimestoneCutsId,file(n).optionalMineralId]));
    assert(rows('required').includes(n));
    assert(!rows('required').some(id=>packIDs.includes(id)));
    assert.deepEqual(rows('extra-list'),server?[]:plan.builds[n].optional);
    const list=get('world-list').querySelector('[data-file="'+pack.id+'"]');
    for(const url of [pack.pageUrl,pack.downloadUrl]) assert(list.querySelector('a[href="'+url+'"]'));
    const setup=new URL(list.querySelector('a[href^="https://wiki.mcmods.esmp.app/"]').href);
    assert.equal(setup.origin+setup.pathname+setup.hash,guide);
    assert.deepEqual(setup.searchParams.getAll('mc'),file(n).gameVersions);
    assert.deepEqual(setup.searchParams.getAll('loader'),file(n).loaders);
    assert.deepEqual(setup.searchParams.getAll('file'),[String(n)]);
    assert.match(list.textContent,/datapacks\//);
    assert.match(list.textContent,server?/administrator/:/world host/);
    assert(!list.textContent.includes('resourcepacks'));
    get('copy-list').click();await tick();
    const text=get('copy-fallback').value;
    assert.equal(text.split(pack.downloadUrl).length,2);
    assert(text.includes(setup.href) && text.includes('datapacks/') && text.includes('untested'));
    assert.equal(text.split(/\r?\n/).includes('Optional resource packs'),!server && !!plan.builds[n].optional.length);
    for (const id of plan.builds[n].optional) assert.equal(text.includes(file(id).downloadUrl),!server);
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
    assert.match(get('review').textContent,/Keep only one Limestone Restoration/);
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
    assert.match(get('results').textContent,/No matching Carry/);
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
async function run(){
  const {index}=catalog(plan);
  const home=open('', '?q=limestone+restoration', ['release-index','picker','filter']);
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
  search('q=limestone+restoration', packIDs);
  const worlds=Object.values(plan.dataPacks);
  search('q=data+pack',worlds.map(f=>f.id));
  search('q=datapack&game=1.20.1&loader=Forge',worlds.filter(p=>p.platforms.some(([g,l])=>g==='1.20.1'&&l==='Forge')).map(p=>p.id));
  search('q=limestone+restoration&game=1.20.4&loader=Forge',[]);
  search('q=limestone+restoration&game=1.21&loader=Quilt',[]);
  search('q=limestone+restoration&game=1.21.1&loader=Quilt',[packs[2].id]);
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
      assert(row.querySelector('a[href="'+guide+'"]'));
      assert.deepEqual(packs.filter(p=>row.querySelector('a[href="'+p.downloadUrl+'"]')),[pack]);
      assert.equal(row.querySelector('a.button').href,mod.downloadUrl);
      const analysis=profile(n,[n,id]);
      assert.equal(analysis.extra[0].file.id,id);
      assert.deepEqual(analysis.found.map(f=>f.id),[n]);
      assert.deepEqual(analysis.plan,profile(n,[n]).plan);
      assert(!analysis.issues.some(v=>v.includes('Data pack')));
      assert(profile(n,[n,wrong]).issues.some(v=>v.includes('matching Carry & Quarry')));
      assert(profile(n,[n,id,wrong]).issues.some(v=>v.includes('Keep only one')));
      assert(profile(n,[n],[id]).issues.some(v=>v.includes('datapacks/')));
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
      const details=dialog.querySelector('.pick-world a[href="'+pack.downloadUrl+'"]').closest('details');
      assert(!details.open && details.textContent.includes('world host') && details.textContent.includes('datapacks/'));
      assert.deepEqual([...details.querySelectorAll('a')].map(a=>a.href),[pack.downloadUrl]);
      assert.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>Number(a.href.split('/').pop()))),sorted(plan.builds[n].optional));
      counts.current++;
      visit(id,game,loader);button.click();
      assert(!dialog.open && !jump.hidden && button.disabled && jump.hash==='#file-'+id && !own.hidden);
      counts.exact++;
      await checkList(n,pack,'?game='+game+'&loader='+loader);
    }
    for (const game of pack.gameVersions)for (const loader of pack.loaders){
      if(pack.staticPlatforms.some(([g,l])=>g===game && l===loader))continue;
      visit(id,game,loader);button.click();
      assert(button.disabled && jump.hidden && own.hidden && !dialog.open);
      counts.conflicts++;
    }
  }
  for(const [game,loader] of [['1.20.1','NeoForge'],['1.21.1','Forge'],['26.3','Fabric']]){
    visit(packs[0].id,game,loader);
    assert(button.disabled && jump.hidden && get('file-'+packs[0].id).hidden);
    counts.conflicts++;
  }
  visit(9025143,'26.3','Fabric');button.click();
  assert(button.disabled && jump.hash==='#file-9025143');
  assert(!file(9025143).optionalDataPackId && !get('file-9025143').textContent.includes('Limestone Restoration'));
  assert(profile(9025143,[9025143,packs[3].id]).issues.some(v=>v.includes('matching Carry & Quarry')));
  assert.equal(counts.current,19);assert.equal(counts.archived,20);
  assert.deepEqual(errors,[]);
  ui.w.close();
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});

