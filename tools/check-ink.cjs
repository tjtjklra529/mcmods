// Static checks for both Hearthworks Firebox Doors ZIPs. No browser, network or game.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {analyzeProfile}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='ideas-workshop',project=1699936,carry='carry-quarry';
const guide='https://wiki.mcmods.esmp.app/mods/'+slug+'/',anchor='#ink-and-wool';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const catalog=JSON.parse(read('catalog.json')).projects;
const all=catalog.find(p=>p.id===project).files;
const byID=Object.fromEntries(catalog.flatMap(p=>p.files).map(f=>[f.id,f]));
const packs=all.filter(f=>f.inkAndWool);
const jars=all.filter(f=>f.role==='Primary');
const ids=packs.map(f=>f.id),sorted=a=>[...a].sort((a,b)=>a-b);
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const archives=process.env.MCMODS_INK_PACKS;
const counts={ids,matched:0,current:0,player:0,server:0,archived:0,blocked:0,profiles:0,wrong:0,blockedProfiles:0,
              paired:0,carryPicker:0,ideaPicker:0,carriedLinks:0,dye:0,scans:0,verifiedBytes:0,realArchives:!!archives};
A.equal(all.length,82);A.equal(jars.length,47);A.equal(packs.length,4);
const failed=new Set([9030711,9039426]);
const dye=plan.itemAdvice.find(r=>r.project===project).text;
const exact=jar=>guide+'?file='+jar.id+anchor;
const groupFor=g=>g==='1.19.2'?'1.19.2':g.startsWith('1.20.')?'1.20.1-1.20.4':['1.21','1.21.1'].includes(g)?'1.21-1.21.1':'1.21.4-26.3';
const expected={'1.19.2':[9366573,1],'1.20.1-1.20.4':[10018450,12],'1.21-1.21.1':[9859202,8],'1.21.4-26.3':[9858754,24]};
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
  return analyzeProfile(JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',
    minecraft:{version:jar.gameVersions[0],modLoaders:[{id:'fabric-0.19.5',primary:true}]},
    files:entries.map(f=>({projectID:project,fileID:f.id,required:true}))}),plan,
    extra.length?{inspected:true,zip:true,skipped:0,included:extra.map(f=>({id:f.id}))}:null);
}
function input(f){
  const pin=f.role==='Primary'?(plan.pins[f.id]||plan.history[f.id].pin)[1]:f.sha256;
  let bytes=pin;
  if(f.role==='Data pack' && archives){
    A.equal(path.basename(f.filename),f.filename);
    A(Object.hasOwn(expected,f.inkAndWool));
    bytes=fs.readFileSync(path.join(archives,f.inkAndWool,f.filename));
    A.equal(bytes.length,f.bytes);
    A.equal(pin,crypto.createHash('sha256').update(bytes).digest('hex'));
  }
  return {size:f.bytes,name:f.filename,arrayBuffer:async()=>bytes};
}
async function scan(w,get,...items){
  Object.defineProperty(get('owned-files'),'files',{configurable:true,value:items.map(input)});
  get('owned-files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
  return get('review');
}
function pairSafety(){
  const {w,get}=open('pair/','',['pair-core','pair']);
  const paste=(side,ids)=>{
    const box=get('pair-'+side);
    box.querySelector('.paste').click();
    box.querySelector('.pair-paste textarea').value='Pixistone/1 '+side+' 0 '+ids.join(',');
    box.querySelector('.apply').click();
    A(box.querySelector('.progress').textContent.includes('recognized'));
    return get('pair-requirements').textContent;
  };
  const msg=plan.shulkerAdvice.pair;
  A(!paste('player',[9858754]).includes(msg));
  A(get('pair-requirements').textContent.includes(dye));
  A(!paste('server',[9856531]).includes(msg));
  A(paste('player',[9858754,9856531]).includes(msg));
  A.equal(paste('server',[9858754,9856531]).split(msg).length,2);
  A(!paste('player',[9858754,9982079]).includes(plan.shulkerAdvice.snapshot));
  A(!paste('server',[9858754,9982079]).includes(msg));
  A(paste('player',[9030711]).includes(plan.shulkerAdvice.snapshot));
  A(!paste('player',[9039426]).includes(plan.shulkerAdvice.snapshot));
  A(paste('player',[9858587]).includes(dye));
  get('pair-reset').click();
  A(!paste('player',[byID[9858587].optionalDataPackId]).includes(dye));
  get('pair-reset').click();
  A(!get('pair-requirements').textContent);
  w.close();
}
async function lists(jar,p){
  const game=jar.gameVersions[0],companion=plan.rows[game+'|Fabric'][carry];
  const query='?game='+encodeURIComponent(game)+'&loader=Fabric&mods='+slug+(companion?','+carry:'');
  const {w,get}=open('install/',query,['install']);
  const rows=list=>[...get(list).children].map(r=>Number(r.dataset.file));
  if(companion)counts.paired++;
  for(const server of [false,true]){
    if(server)get('host').click();
    const required=rows('required');
    A(required.includes(jar.id)&&!required.some(id=>plan.dataPacks[id]));
    A.equal(required.includes(companion),!!companion);
    A(rows('world-list').includes(p.id)&&!rows('extra-list').includes(p.id));
    A.deepEqual(rows('world-list').filter(n=>ids.includes(n)),[p.id]);
    A.deepEqual(sorted(rows('extra-list')),server?[]:sorted(required.flatMap(n=>plan.builds[n]?.optional||[])));
    const note=get('world-list').querySelector('[data-file="'+p.id+'"]');
    A(note.querySelector('a[href="'+exact(jar)+'"]'));
    A(note.querySelector('a[href="'+p.downloadUrl+'"]'));
    A(note.querySelector('a[href="'+p.pageUrl+'"]'));
    A.match(note.textContent,/four matching planks.*two black dyes.*two ink sacs.*datapacks\/.*Joining players.*untested/);
    A(note.textContent.includes(server?'administrator':'world host'));
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const f of packs)A.equal(text.includes(f.downloadUrl),f===p);
    A(text.includes(exact(jar)));
    A.equal(text.includes(plan.shulkerAdvice.pair),!!companion);
    A.equal(text.includes(dye),game.startsWith('26.'));
    A.equal(text.includes('https://mcmods.esmp.app/cargo/'),!!companion);
    if(companion)counts.carriedLinks++;
    counts[server?'server':'player']++;
  }
  w.close();
}
async function run(){
  pairSafety();
  const home=open('','?q=ideas+recipe+fixes',['release-index','picker','filter']);
  function search(query,want){
    load(home.w,'/?q='+query);
    const matches=[...home.d.querySelectorAll('[data-file-results] li[data-file-match]')];
    A.deepEqual(sorted(matches.map(row=>+row.dataset.fileMatch)),sorted(want),query);
  }
  search('ideas+recipe+fixes',ids);
  search('ink+wool',ids);
  search('recipe+fixes&game=1.19.2',[packs.find(f=>f.parentId===9366573).id]);
  search('recipe+fixes&game=1.21.1&loader=NeoForge',[]);
  home.w.close();
  const route='projects/'+slug+'/',{w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
  const audit=open('install/','#check',['install']);
  for(const p of packs){
    const extra=plan.dataPacks[p.id];
    A.equal(extra.project,project);A.equal(extra.title,'IDEAS Recipe Fixes');A.equal(extra.guide,guide+anchor);
    A.equal(extra.type,'world');A.equal(p.role,'Data pack');
    A.deepEqual(extra.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A(!p.testedPlatforms&&!plan.extras[p.id]&&!plan.builds[p.id]&&!plan.ownerByFile[p.id]);
    A.deepEqual(p.environments,['Server']);A.deepEqual(p.java,[]);
    A.deepEqual([p.parentId,extra.companions.length],expected[p.inkAndWool]);
    if(archives)counts.verifiedBytes+=input(p).size;
    const row=get('file-'+p.id);
    A.equal(row.querySelector('h3').textContent,p.name);
    A.equal(row.querySelector('a.button').href,p.downloadUrl);
    A(row.querySelector('a[href="'+exact(byID[p.parentId])+'"]'));
    A.match(row.textContent,/datapacks\/.*Joining players.*untested/);
    A(!/Also tested with|resourcepacks/.test(row.textContent));
    for(const n of extra.companions)A(row.querySelector('a[href="/projects/ideas-workshop/#file-'+n+'"]'));
    A(!read('resource-packs/index.html').includes('file-'+p.id));
  }
  for(const jar of jars){
    const n=jar.id,game=jar.gameVersions[0],row=get('file-'+n),pack=packs.find(f=>f.inkAndWool===groupFor(game));
    const current=plan.rows[game+'|Fabric'][slug]===n;
    A.equal(row.querySelector('h3').textContent,jar.name);
    A.equal(row.querySelector('a.button').href,jar.downloadUrl);
    A.equal(jar.optionalDataPackId,failed.has(n)?undefined:pack.id);
    A.deepEqual(packs.filter(f=>row.querySelector('a[href="'+f.downloadUrl+'"]')),failed.has(n)?[]:[pack]);
    const note=await scan(audit.w,audit.get,jar,pack);
    A.equal(note.textContent.includes(dye),game.startsWith('26.'));
    A.equal(!!note.querySelector('[data-ideas-startup]'),failed.has(n));
    const links=[...note.querySelectorAll('a[href$="'+anchor+'"]')].map(a=>a.href);
    if(failed.has(n)){
      A(profile(jar,[jar,pack]).issues.some(t=>t.includes('matching IDEAS Workshop')));
      A(!row.querySelector('a[href$="'+anchor+'"]'));
      A.deepEqual(links,[guide+anchor]);
      A(note.querySelector('a[href$="#file-9858587"]'));
      counts.blocked++;counts.blockedProfiles++;
      continue;
    }
    A.deepEqual(links,[exact(jar)]);
    A(row.querySelector('a[href="'+exact(jar)+'"]'));
    counts.scans++;
    const check=profile(jar,[jar,pack]);
    A.deepEqual(check.plan,profile(jar,[jar]).plan);
    A(!check.issues.some(v=>/Data pack|Keep only one/.test(v)));
    A(profile(jar,[jar],[pack]).issues.some(v=>v.includes('datapacks/')));
    A(!profile(jar,[pack]).plan);
    counts.profiles++;
    for(const wrong of packs.filter(m=>m!==pack)){
      A(profile(jar,[jar,wrong]).issues.some(v=>v.includes('matching IDEAS Workshop')));
      A(profile(jar,[jar,pack,wrong]).issues.some(v=>v.includes('Keep only one IDEAS Recipe Fixes')));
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
    A.equal(dialog.textContent.includes(dye),game.startsWith('26.'));
    if(game.startsWith('26.'))counts.dye++;
    A.equal(dialog.textContent.includes(plan.shulkerAdvice.pair),game!=='26.3 Snapshot 6');
    A(!dialog.querySelector('.pick-world').open);
    A.deepEqual([...dialog.querySelectorAll('.pick-world a')].map(a=>a.href),[byID[jar.optionalTrapId].downloadUrl,guide+'?trapFile='+jar.id+'#trapped-chests',...(jar.optionalGlazingId?[byID[jar.optionalGlazingId].downloadUrl,guide+'?glazingFile='+jar.id+'#glass-turning']:[]),byID[jar.optionalPaintedId].downloadUrl,guide+'?paintedFile='+jar.id+'#painted-copper',byID[jar.optionalDistinctId].downloadUrl,guide+'?distinctFile='+jar.id+'#distinct-recipes',pack.downloadUrl,exact(jar)]);
    A.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>+a.href.split('/').pop())),sorted(plan.builds[n].optional));
    await lists(jar,pack);counts.current++;counts.ideaPicker++;
  }
  w.close();audit.w.close();
  const cq=open('projects/'+carry+'/','',['release-index','picker','filter']);
  for(const [pair,choice] of Object.entries(plan.rows)){
    if(!choice[carry])continue;
    const [game,loader]=pair.split('|'),n=choice[carry];
    load(cq.w,'/projects/'+carry+'/?game='+game+'&loader='+loader+'&q='+n+'#file-'+n);
    cq.d.querySelector('.project-head .pick-open').click();
    A(cq.dialog.open&&cq.get('pick-one').href===byID[n].downloadUrl,[pair,n,cq.dialog.open,cq.get('pick-one').href,byID[n].downloadUrl].join(' • '));
    A(cq.dialog.textContent.includes(plan.carryUpgrade));
    A(cq.dialog.querySelector('a[href="https://mcmods.esmp.app/cargo/"]'));
    A.equal(cq.dialog.textContent.includes(plan.shulkerAdvice.pair),!!choice[slug]);
    counts.carryPicker++;
  }
  cq.w.close();
  A.equal(counts.matched,45);A.equal(counts.current,14);A.equal(counts.player,14);A.equal(counts.server,14);
  A.equal(counts.archived,31);A.equal(counts.blocked,2);A.equal(counts.wrong,135);A.equal(counts.dye,5);
  A.equal(counts.carriedLinks,26);A.equal(counts.carryPicker,19);A.equal(counts.paired,13);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
