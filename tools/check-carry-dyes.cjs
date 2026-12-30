// Run offline against the catalog and pinned public releases. No user files.
'use strict';
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {webcrypto,createHash}=require('node:crypto'),{crc32}=require('node:zlib');
const {JSDOM,VirtualConsole}=require('jsdom');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const load=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const install=read('install/index.html'),data=JSON.parse(install.split('id="plan-data">')[1].split('</script>')[0]);
const carry='carry-quarry',ideas='ideas-workshop',risk=data.shulkerAdvice;
const cat=JSON.parse(read('catalog.json')).projects;
const primary=slug=>cat.find(p=>p.slug===slug).files.filter(f=>f.role==='Primary');
const counts={fabric:0,mixed:0,files:0,chooser:0,previews:0,exportsBlocked:0,imports:0,zip:0,
              archives:0,local:0,compare:0,network:0};
const pairs=[],games=new Set(),cross=new Set();
for(const a of primary(carry))for(const b of primary(ideas)){
  const game=a.gameVersions.find(g=>b.gameVersions.includes(g));
  if(!game)continue;
  const mixed=!a.loaders.includes('Fabric');
  A(b.loaders.includes('Fabric'));
  if(mixed)cross.add(a.id);
  games.add(game);pairs.push([a.id,b.id,game,mixed]);counts[mixed?'mixed':'fabric']++;
}
A.equal(counts.fabric,123);A.equal(counts.mixed,16);A.equal(games.size,13);
A.deepEqual([...cross].sort(),Object.values(risk.crossLoader).flat().sort());
const errors=[],guide='#shulker-boxes-and-dyes';
function browser(html,url,scripts=[]){
  const w=new JSDOM(html,{url:'https://mcmods.esmp.app/'+url,runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(String(e)))}).window;
  const deny=()=>{counts.network++;A.fail('unexpected request');};
  Object.assign(w,{File,Blob,TextDecoder,TextEncoder,TransformStream,DecompressionStream,fetch:deny,XMLHttpRequest:class{constructor(){deny();}}});
  Object.defineProperty(w.crypto,'subtle',{value:webcrypto.subtle});
  w.URL.createObjectURL=()=>A.fail('unexpected profile download');
  for(const name of scripts)w.eval(read('assets/'+name+'.js'));
  return w;
}
const launch=()=>browser(install,'install/#find',['profile-archive','profile-maker','install']);
function rowLinks(){
  for(const slug of [carry,ideas]){
    const html=read('projects/'+slug+'/index.html'),start=slug===carry?9856531:9858754;
    const w=browser(html,'projects/'+slug+'/#file-'+start),d=w.document;
    const css=d.createElement('style');css.textContent=read('assets/dye-safety.css');d.head.append(css);
    const select=JSON.parse(d.getElementById('download-options').textContent)[slug];
    for(const f of primary(slug)){
      const message=d.querySelector('#file-'+f.id+' [data-file-shulker]');
      const game=f.gameVersions[0];
      if(!games.has(game)){A(!message);continue;}
      A(message);A.equal(message.dataset.fileShulker,String(f.id));
      A(message.textContent.includes(cross.has(f.id)?risk.unsupported:risk.pair));
      const link=message.querySelector('a');
      A.equal(link.hash,guide); A.equal(link.origin+link.pathname,data.projects[slug].guide);
      if(!cross.has(f.id)){A.equal(link.searchParams?.get('mc')||new URL(link.href).searchParams.get('mc'),game);}
      A.equal(w.getComputedStyle(message).display,f.id===start?'block':'none');
      counts.files++;
    }
    const snaps=d.querySelectorAll('[data-shulker-advice="snapshot"]');
    A.equal(snaps.length,Number(slug===ideas));
    for(const [game,loader,,id] of select.choices){
      const notes=select.files[id].inventoryNotices||[];
      const matches=notes.filter(x=>x[1]===risk.pair);
      A.equal(matches.length,Number(games.has(game)&&loader==='Fabric'));
      if(matches.length){A(matches[0][2].endsWith(guide));counts.chooser++;}
    }
    w.close();
  }
  A.equal(counts.files,83);A.equal(counts.chooser,26);
}
function finder(){
  const w=launch(),d=w.document,g=id=>d.getElementById(id);
  const pick=slug=>d.querySelector('#find-choices input[value="'+slug+'"]').click();
  const draft=()=>g('find-options').querySelectorAll('[data-find-dyes]');
  const change=(id,key)=>{g(id).value=key;g(id).dispatchEvent(new w.Event('change',{bubbles:true}));};
  const before=g('downloads').innerHTML;
  pick(carry);A.equal(draft().length,0);pick(ideas);
  const choices=[...g('find-target').options].map(x=>x.value);
  A.deepEqual(choices.sort(),[...games].map(g=>g+'|Fabric').sort());
  for(const host of [false,true]){
    if(g('host').checked!==host)g('host').click();
    for(const target of choices){
      change('find-target',target);
      A.equal(draft().length,1);A(!g('find-options').hidden);A(!g('find-apply').disabled);
      const note=draft()[0],link=new URL(note.querySelector('a').href);
      A.equal(link.hash,guide);A.equal(link.searchParams.get('mc'),target.split('|')[0]);
      A.equal(link.searchParams.get('loader'),'Fabric');A(note.textContent.includes(risk.pair));
      A(note.compareDocumentPosition(g('find-apply'))&4);
      A(!g('notice').querySelector('[data-shulker-advice]'));
      counts.previews++;
    }
  }
  g('player').click();A.equal(g('downloads').innerHTML,before);
  pick(ideas);A.equal(draft().length,0);pick(ideas);
  for(const target of choices){
    g('find').open=true; change('find-target',target);
    g('find-apply').click();
    A.equal(g('notice').querySelectorAll('[data-shulker-advice="pair"]').length,1);
    A(g('player-profile').hidden&&!g('manual-profile').hidden&&!g('save-profile').onclick);
    A(!g('find').open);
    for(const slug of [carry,ideas])A(g('downloads').querySelector('a[href$="/download/'+data.rows[target][slug]+'"]'));
    counts.exportsBlocked++;
  }
  g('clear').click();A(!g('notice').querySelector('[data-shulker-advice]'));A.equal(draft().length,0);
  w.close();
}
function compare(){
  const w=browser(read('pair/index.html'),'pair/',['pair-core','pair']),q=s=>w.document.querySelector(s);
  function paste(side,files){
    const pre='#pair-'+side+' ';
    if(q(pre+'.pair-paste').hidden)q(pre+'.paste').click();
    q(pre+'.pair-paste textarea').value='Pixistone/1 '+side+' 0 '+files.join(',');
    q(pre+'.apply').click();
  }
  function check(message){
    const links=[...q('#pair-requirements').querySelectorAll('a')].filter(a=>a.hash===guide);
    A.equal(links.length,Number(!!message));
    if(message)A(links[0].parentNode.textContent.includes(message));
    counts.compare++;
  }
  paste('server',[9859202]);paste('player',[10023626]);check('');
  for(const [a,b,,mixed] of pairs){
    paste('player',[a,b]);check(mixed?risk.unsupported:risk.pair);
  }
  paste('player',[9856531]);check('');paste('server',[9858754,9856531]);check(risk.pair);
  paste('server',[9030711]);check(risk.snapshot);
  w.close();
}
const wait=async ready=>{
  for(let i=0;i<1000&&!ready();i++)await new Promise(r=>setTimeout(r,4));
  A(ready(),'file review timed out');
};
// A two-member ZIP held in memory exercises overrides/mods with actual JARs.
function zip(records){
  const u=n=>Buffer.from([n,n>>>8]),v=n=>Buffer.concat([u(n),u(n>>>16)]),join=(...x)=>Buffer.concat(x);
  const body=[],dir=[];let offset=0;
  for(const [path,payload] of records){
    const name=Buffer.from(path),b=Buffer.from(payload);
    const head=join(u(20),u(0),u(0),v(0),v(crc32(b)),v(b.length),v(b.length),u(name.length),u(0));
    const local=join(v(0x04034b50),head,name,b);body.push(local);
    dir.push(join(v(0x02014b50),u(20),head,u(0),u(0),u(0),v(0),v(offset),name));offset+=local.length;
  }
  const toc=Buffer.concat(dir);
  return Buffer.concat([...body,toc,join(v(0x06054b50),v(0),u(records.length),u(records.length),v(toc.length),v(offset),u(0))]);
}
async function reviews(){
  const env=process.env,records={};
  for(const root of [env.MCMODS_CUTS_ROOT,env.MCMODS_DISTINCT_ROOT]){
    Object.assign(records,load(path.join(root,'audit','CHECKS.json')).files);
  }
  const bytes=id=>fs.readFileSync(path.resolve(env.MCMODS_WORKTABLE_ROOT,records[id].archive));
  const files=new Map();
  for(const n of new Set(pairs.flatMap(([a,b])=>[a,b]))){
    const b=bytes(n);
    A.deepEqual([b.length,createHash('sha256').update(b).digest('hex')],data.pins[n]||data.history[n].pin);
    files.set(n,new File([b],n+'.jar'));counts.archives++;
  }
  A.equal(counts.archives,83);
  const w=launch(),d=w.document,g=id=>d.getElementById(id);
  const before=g('downloads').innerHTML;
  function upload(id,files){
    Object.defineProperty(g(id),'files',{value:files,configurable:true});
    g(id).dispatchEvent(new w.Event('change'));
  }
  function check(section,mode){
    const host=g(section);
    const notes=host.querySelectorAll('[data-pending-dyes],[data-shulker-advice]');
    A.equal(notes.length,Number(!!mode),mode+' '+host.textContent.slice(0,480));
    if(!mode)return;
    const active=mode==='pair'||mode==='snapshot';
    A.equal(active?notes[0].dataset.shulkerAdvice:notes[0].dataset.pendingDyes,mode==='pending'?'pair':mode);
    A(notes[0].textContent.includes(mode==='mixed'?risk.unsupported:mode==='snapshot'?risk.snapshot:risk.pair));
    A.equal(notes[0].querySelector('a').hash,guide);
  }
  async function local(ids,mode){
    const parts=ids.map(t=>typeof t==='number'?files.get(t):new File([files.get(t.id)],t.name));
    upload('owned-files',parts);
    await wait(()=>g('owned-count').textContent.includes('recognized.'));
    A.equal(g('owned-count').textContent,parts.length+' of '+parts.length+' recognized.');
    check('review',mode);
    if(mode==='mixed')A(g('review').textContent.includes('no common version and loader'));
    g('forget').click();check('review','');counts.local++;
  }
  const file=(id,required=true)=>({fileID:id,projectID:data.ownerByFile[id],required});
  async function profile(ids,game,mode,extra){
    const text=JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',overrides:'overrides',
      minecraft:{version:game,modLoaders:[{id:'fabric-0.19.5',primary:true}]},
      files:ids.map(t=>typeof t==='number'?file(t):t)});
    const input=extra?new File([zip([['manifest.json',text],['overrides/mods/'+extra.name,bytes(extra.id)]])],'example.zip'):
      new File([text],'manifest.json');
    upload('profile-file',[input]);
    await wait(()=>!g('profile-status').textContent.includes('Reading'));
    check('profile-review',mode);
    if(mode==='mixed')A(g('profile-review').textContent.includes('different Minecraft version or loader'));
    A.equal(g('downloads').innerHTML,before);
    g('profile-clear').click();check('profile-review','');counts.imports++;
    if(extra)counts.zip++;
  }
  for(const [a,b,game,mixed] of pairs){
    const mode=mixed?'mixed':'pair';
    await profile([a,b],game,mode);
    await local([a,b],mode);
  }
  await profile([9856531,file(9858754,false)],'26.3','pending');
  await profile([file(9856531,false),9858754],'26.3','pending');
  await profile([file(9856531,false),file(9858754,false)],'26.3','pending');
  await profile([file(9856531,false),9858754,9856531],'26.3','pair');
  await profile([9856531,{...file(9858754),projectID:1720494}],'26.3','');
  await profile([9856531,9859202],'26.3','');
  await profile([9030711],'26.3 Snapshot 6','snapshot');
  await profile([9856531],'26.3','pair',{id:9858754,name:'other.jar'});
  await profile([9858754],'26.3','pending',{id:9856531,name:'.hidden.jar'});
  await profile([9859202],'1.21.1','mixed',{id:10023626,name:'case.jar'});
  await local([9856531,9859202],'');
  await local([9858754,{id:9856531,name:'.hidden.jar'}],'pending');
  await local([{id:9858754,name:'disabled.jar.disabled'},9856531],'pending');
  await local([9858754,9856531,{id:9856531,name:'match.JAR'}],'pair');
  await local([9858754],'');
  w.close();
}
(async()=>{
  rowLinks();finder();compare();await reviews();
  A.deepEqual(errors,[]);A.equal(counts.network,0);
  console.log(JSON.stringify(counts));
})().catch(err=>{console.error(err);process.exitCode=1;});
