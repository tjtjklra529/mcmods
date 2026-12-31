// Static checks for both Hearthworks Firebox Doors ZIPs. No browser, network or game.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='ideas-workshop',project=1699936;
const guide='https://wiki.mcmods.esmp.app/mods/'+slug+'/?file=',anchor='#bottle-and-dye-picker';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index}=catalog(plan);
const all=JSON.parse(read('catalog.json')).projects.find(p=>p.id===project).files;
const byID=Object.fromEntries(all.map(f=>[f.id,f]));
const packs=all.filter(f=>f.staticItemProfiles&&!f.bottleUpdate);
const jars=all.filter(f=>f.role==='Primary');
const water=byID[9985697],legacy=byID[10716734],modern=byID[10715774],first=packs.find(f=>f.parentId===9366573);
const id=first.id,sorted=a=>[...a].sort((a,b)=>a-b);
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const archives=process.env.MCMODS_IDEAS_PACK;
const counts={id,matched:0,current:0,player:0,server:0,archived:0,failedSnapshot:0,water:0,staticWater:0,
              waterCurrent:0,incomplete:0,wrong:0,verifiedBytes:0,realArchives:!!archives};
A.equal(all.length,83);A.equal(jars.length,47);A.equal(packs.length,3);
A.equal(first.englishWaterBlocks,24);
const failed=new Set([9030711,9039426]),incomplete=new Set([9347322,9346881,9319090,9319105,9306658,9319112,9306448]);
const older=['1.20.1','1.20.3','1.20.4','1.21','1.21.1'];
const exact=jar=>guide+jar.id+anchor;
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
  if(archives){
    A.equal(path.basename(f.filename),f.filename);
    bytes=fs.readFileSync(path.join(archives,f.filename));
    A.equal(bytes.length,f.bytes);
    A.equal(pin,crypto.createHash('sha256').update(bytes).digest('hex'));
  }
  return {size:f.bytes,name:f.filename,arrayBuffer:async()=>bytes};
}
async function scan(w,get,...items){
  Object.defineProperty(get('files'),'files',{configurable:true,value:items.map(input)});
  get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
}
async function lists(jar,p,needWater){
  const game=jar.gameVersions[0],query='?game='+encodeURIComponent(game)+'&loader=Fabric&mods='+slug;
  const {w,get}=open('install/',query,['install']);
  const rows=list=>[...get(list).children].map(r=>Number(r.dataset.file));
  for(const server of [false,true]){
    if(server)get('host').click();
    const expected=server?[]:sorted([...(needWater?[water.id,p.id]:[p.id]),...(jar.glazingNamesPackId?[jar.glazingNamesPackId]:[])]);
    A(rows('required').includes(jar.id));
    A(!rows('required').some(n=>plan.extras[n]));
    A.deepEqual(sorted(rows('extra-list')),expected);
    A.deepEqual(rows('world-list'),[jar.optionalDataPackId,jar.optionalDistinctId,jar.optionalPaintedId,...(jar.optionalGlazingId?[jar.optionalGlazingId]:[]),jar.optionalTrapId]);
    if(!server){
      const note=get('extra-list').querySelector('[data-file="'+p.id+'"]');
      A(note.querySelector('a[href="'+exact(jar)+'"]'));
      A(note.querySelector('a[href="'+p.downloadUrl+'"]'));
      A(note.querySelector('a[href="'+p.pageUrl+'"]'));
      A(note.textContent.includes('untested'));
      if(p===first){
        A(note.textContent.includes('24 English'));
        await scan(w,get,p);
        A.match(get('progress').textContent,/ 1 optional\./);
        await scan(w,get,p,p);
        A.match(get('results').textContent,/Duplicate/);
      }
    }
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const f of [...packs,water])A.equal(text.includes(f.downloadUrl),expected.includes(f.id));
    A.equal(text.includes(exact(jar)),!server);
    counts[server?'server':'player']++;
  }
  w.close();
}
async function run(){
  const home=open('','?q='+first.id,['release-index','picker','filter']);
  const rp=open('resource-packs/','',[]);
  const route='projects/'+slug+'/';
  const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
  if(archives)counts.verifiedBytes=input(first).size;
  for(const p of packs){
    const extra=plan.extras[p.id];
    A.equal(plan.ownerByFile[p.id],project);
    A.deepEqual(extra.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A(!p.testedPlatforms&&!plan.dataPacks[p.id]&&!plan.builds[p.id]);
    A.deepEqual(p.environments,['Client']);A.deepEqual(p.java,[]);
    A.equal(extra.slot,'optionalVanillaItemsPackId');
    A.equal(extra.companions.length,p===first?1:p===legacy?20:26);
    for(const view of [rp.get,get]){
      const row=view('file-'+p.id);
      A.equal(row.querySelector('h3').textContent,p.name);
      A.equal(row.querySelector('a.button').href,p.downloadUrl);
      A(row.querySelector('a[href="'+exact(byID[p.parentId])+'"]'));
      A.match(row.textContent,/resourcepacks\/.*CurseForge lists.*untested/);
      A(!/Also tested with|datapacks\//.test(row.textContent));
      if(p===first)A.match(row.textContent,/24 missing colored water block names/);
    }
    load(home.w,'/?q='+p.filename);
    const shown=[...home.d.querySelectorAll('[data-pack-match]:not([hidden])')];
    const result=[...home.d.querySelectorAll('[data-file-results] li[data-file-match]')];
    A.deepEqual([...new Set([...shown.map(el=>Number(el.dataset.id)),...result.map(el=>Number(el.dataset.fileMatch))])],[p.id]);
  }
  const notice=home.d.querySelector('[data-pack-match][data-id="9985697"]').textContent;
  for(const n of [9350471,9364937,9424218,9859202])A(notice.includes('#'+n));
  home.w.close();rp.w.close();
  A.equal(water.testedPlatforms.length,9);A.equal(Object.keys(water.waterNames.profiles).length,9);
  A.equal(Object.keys(water.waterNames.staticProfiles).length,15);
  A.deepEqual(plan.extras[water.id].companions,sorted([water.parentId,...water.compatibleModFileIds]));
  for(const jar of jars){
    const n=jar.id,game=jar.gameVersions[0],row=get('file-'+n),pack=game==='1.19.2'?first:older.includes(game)?legacy:modern;
    const profile=pack.staticItemProfiles[game];
    const current=plan.rows[game+'|Fabric'][slug]===n;
    A.equal(profile.fileId===n,current);
    A.equal(jar.optionalVanillaItemsPackId,pack.id);
    A.equal(plan.extras[pack.id].companions.includes(n),true);
    if(!current)A(profile.archiveFileIds.includes(n));
    A.equal(row.querySelector('h3').textContent,jar.name);
    A.equal(row.querySelector('a.button').href,jar.downloadUrl);
    A(row.querySelector('a[href="'+exact(jar)+'"]'));
    A.deepEqual(packs.filter(f=>row.querySelector('a[href="'+f.downloadUrl+'"]')),failed.has(n)?[]:[pack]);
    if(failed.has(n)){
      A.match(row.textContent,/Archive only.*failed testing/);
      A(row.querySelector('a[href="/projects/ideas-workshop/#file-9858587"]'));
      counts.failedSnapshot++;
    }
    if(incomplete.has(n)){
      A.match(row.textContent,/missing colored water bucket models/);
      A(row.querySelector('a[href="/projects/ideas-workshop/#file-'+profile.fileId+'"]'));
      counts.incomplete++;
    }
    const needs=older.includes(game)?n!==9859202:current&&['1.21.4','1.21.6','1.21.11','26.1','26.1.2'].includes(game);
    A.equal(plan.extras[water.id].companions.includes(n),needs);
    A.equal(!!row.querySelector('a[href="'+water.downloadUrl+'"]'),needs);
    if(needs){
      counts.water++;
      if(current)counts.waterCurrent++;
      if(water.waterNames.staticProfiles[n]){
        counts.staticWater++;
        A.match(row.textContent,/File check only/);
      }
    }else A.equal(packWarnings(plan,[n,water.id],game,index)[0].pick,null);
    A.deepEqual(packWarnings(plan,[n,pack.id,...(needs?[water.id]:[])],game,index),[]);
    for(const wrong of packs.filter(m=>m!==pack)){
      const [warn]=packWarnings(plan,[n,wrong.id],game,index);
      A.equal(warn.pick,pack.id);A(!warn.present);
      A(packWarnings(plan,[n,pack.id,wrong.id],game,index)[0].present);
      counts.wrong++;
    }
    counts.matched++;
    load(w,'/'+route+'?game='+encodeURIComponent(game)+'&loader=Fabric&q='+n+'#file-'+n);
    A(!dialog.open&&!dialog.querySelector('.pick-files a[href],#pick-one[href]'));
    button.click();
    if(!current){
      A(!dialog.open&&button.disabled&&jump.hash==='#file-'+n,n);
      counts.archived++;
      continue;
    }
    A(dialog.open&&get('pick-one').href===jar.downloadUrl,n);
    A.equal(dialog.querySelector('.pick-bottles a').href,exact(jar));
    A.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>+a.href.split('/').pop())),sorted(plan.builds[n].optional));
    A.equal(plan.extras[pack.id].bottleRoutes[n],exact(jar));
    await lists(jar,pack,needs);
    counts.current++;
  }
  w.close();
  A.deepEqual(counts,{id,matched:47,current:14,player:14,server:14,archived:33,failedSnapshot:2,water:24,staticWater:15,
    waterCurrent:9,incomplete:7,wrong:94,verifiedBytes:archives?first.bytes:0,realArchives:!!archives});
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
