// Static checks for six Glass Turning ZIPs and the three previous IDEAS world packs. No browser, network or game.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {analyzeProfile}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='ideas-workshop',project=1699936,carry='carry-quarry';
const guide='https://wiki.mcmods.esmp.app/mods/'+slug+'/',anchor='#glass-turning';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const catalog=JSON.parse(read('catalog.json')).projects;
const all=catalog.find(p=>p.id===project).files;
const byID=Object.fromEntries(catalog.flatMap(p=>p.files).map(f=>[f.id,f]));
const packs=all.filter(f=>f.glassTurning);
const jars=all.filter(f=>f.role==='Primary');
const ids=packs.map(f=>f.id),sorted=a=>[...a].sort((a,b)=>a-b);
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const archives=process.env.MCMODS_GLAZING_ROOT;
const counts={ids,matched:0,current:0,archived:0,excluded:0,player:0,server:0,profiles:0,scans:0,wrong:0,wrongClient:0,multiple:0,grids:0,verifiedBytes:0,realArchives:!!archives};
const failed=new Set([9030711,9039426,9858587]);
const clients=all.filter(f=>f.glassTurningNames);
A.equal(all.length,83);A.equal(jars.length,47);A.equal(packs.length,4);A.equal(clients.length,2);
const exact=jar=>guide+'?glazingFile='+jar.id+anchor;
const groupFor=g=>g==='1.19.2'?'1.19.2':g.startsWith('1.20.')?'1.20.1-1.20.4':['1.21','1.21.1'].includes(g)?'1.21-1.21.1':'1.21.4-26.3';
const expected={'1.19.2':[9366573,1],'1.20.1-1.20.4':[10018450,12],'1.21-1.21.1':[9859202,8],'1.21.4-26.3':[9858754,23]};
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
  if((f.glassTurning||f.glassTurningNames) && archives){
    A.equal(path.basename(f.filename),f.filename);
    const group=f.glassTurning?'world/'+f.glassTurning:'client/'+f.glassTurningNames;
    bytes=fs.readFileSync(path.join(archives,group,f.filename));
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
async function lists(jar,p,art){
  const game=jar.gameVersions[0],{w,get}=open('install/','?game='+game+'&loader=Fabric&mods='+slug,['install']);
  const rows=list=>[...get(list).children].map(r=>Number(r.dataset.file));
  for(const server of [false,true]){
    if(server)get('host').click();
    const required=rows('required');
    A(required.includes(jar.id)&&!required.some(id=>plan.dataPacks[id]||plan.extras[id]));
    A.deepEqual(rows('world-list').filter(n=>ids.includes(n)),[p.id]);
    A.deepEqual(sorted(rows('extra-list')),server?[]:sorted(plan.builds[jar.id].optional));
    for(const item of server?[p]:[p,art]){
      const note=get(item===p?'world-list':'extra-list').querySelector('[data-file="'+item.id+'"]');
      A(note.querySelector('a[href="'+exact(jar)+'"]'));
      A(note.querySelector('a[href="'+item.downloadUrl+'"]'));
      A(note.querySelector('a[href="'+item.pageUrl+'"]'));
      if(item===p)A.match(note.textContent,/Mo Glass bundled.*datapacks\/.*Mine.*Silk Touch.*test doubles/);
      else A.match(note.textContent,/Glass Turning Names.*eight English/);
    }
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const f of [...packs,...clients])A.equal(text.includes(f.downloadUrl),f===p||(!server&&f===art));
    A(text.includes(exact(jar)));
    counts[server?'server':'player']++;
  }
  w.close();
}
async function run(){
  const home=open('','?q=glass+turning',['release-index','picker','filter']);
  function search(query,want,client=false){
    load(home.w,'/?q='+query);
    const matches=client?[...home.d.querySelectorAll('[data-pack-match]:not([hidden])')].map(r=>+r.dataset.id):
      [...home.d.querySelectorAll('[data-file-results] li[data-file-match]')].map(r=>+r.dataset.fileMatch);
    A.deepEqual(sorted(matches),sorted(want),query);
  }
  search('glass+turning',ids);
  search('glass+turning+names',clients.map(c=>c.id),true);
  search('glass+turning&game=1.19.2',[packs.find(f=>f.parentId===9366573).id]);
  search('glass+turning&game=1.21.1&loader=NeoForge',[]);
  home.w.close();
  const route='projects/'+slug+'/',{w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
  const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
  const audit=open('install/','#check',['install']);
  const {catalog:lookup,packWarnings}=require(path.join(dir,'assets/install.js'));
  const {index}=lookup(plan);
  for(const p of [...packs,...clients]){
    const world=!!p.glassTurning;
    const extra=(world?plan.dataPacks:plan.extras)[p.id];
    A.deepEqual(extra.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A(!p.testedPlatforms&&!plan.builds[p.id]);
    if(world){
      A.equal(extra.project,project);A.equal(extra.title,'Glass Turning');A.equal(extra.guide,guide+anchor);
      A.equal(extra.type,'world');A.equal(p.role,'Data pack');A(!plan.extras[p.id]&&!plan.ownerByFile[p.id]);
      A.deepEqual([p.parentId,extra.companions.length],expected[p.glassTurning]);
      A.deepEqual(extra.glazingRoutes,p.glazingRoutes);
    }else{
      A.equal(extra.slot,'glazingNamesPackId');A.equal(plan.ownerByFile[p.id],project);
      A.deepEqual([p.parentId,extra.companions.length],p.glassTurningNames==='1.19.2'?[9366573,1]:[9858754,43]);
      A.deepEqual(extra.glazingNamesRoutes,p.glazingNamesRoutes);
    }
    A.deepEqual(p.environments,world?['Server']:['Client']);A.deepEqual(p.java,[]);
    if(archives)counts.verifiedBytes+=input(p).size;
    const row=get('file-'+p.id);
    A.equal(row.querySelector('h3').textContent,p.name);
    A.equal(row.querySelector('a.button').href,p.downloadUrl);
    A(row.querySelector('a[href="'+(world?exact(byID[p.parentId]):guide+anchor)+'"]'));
  }
  for(const jar of jars){
    const game=jar.gameVersions[0],n=jar.id,row=get('file-'+n);
    const pack=byID[jar.optionalGlazingId],art=byID[jar.glazingNamesPackId];
    if(failed.has(n)){
      A(!pack&&!art&&!row.querySelector('a[href$="'+anchor+'"]'));
      counts.excluded++;continue;
    }
    A.equal(pack.glassTurning,groupFor(game));A.equal(pack.glazingRoutes[n],exact(jar));
    A.equal(art.glazingNamesRoutes[n],exact(jar));
    for(const p of [pack,art])A(row.querySelector('a[href="'+p.downloadUrl+'"]'));
    A(row.querySelector('a[href="'+exact(jar)+'"]'));
    A(row.querySelector('a[href="/ideas/?file='+n+'&recipe=ideas%3Amint_stained_glass_vertical_slab&glazing=1"]'));
    const note=await scan(audit.w,audit.get,jar,pack,art);
    A(note.querySelector('a[href="'+exact(jar)+'"]'));counts.scans++;
    const other=[jar.optionalDataPackId,jar.optionalDistinctId,jar.optionalPaintedId].map(i=>byID[i]);
    const both=await scan(audit.w,audit.get,jar,pack,art,...other);
    A(both.querySelector('a[href="'+exact(jar)+'"]'));
    A(!both.textContent.includes('Keep only one'));counts.multiple++;
    const check=profile(jar,[jar,pack,art]);
    A.deepEqual(check.plan,profile(jar,[jar]).plan);
    A(!check.issues.some(v=>/Data pack|Keep only one/.test(v)));
    A(profile(jar,[jar],[pack]).issues.some(v=>v.includes('datapacks/')));
    A(!profile(jar,[pack]).plan);counts.profiles++;
    for(const wrong of packs.filter(m=>m!==pack)){
      A(profile(jar,[jar,wrong]).issues.some(v=>v.includes('matching IDEAS Workshop')));
      A(profile(jar,[jar,pack,wrong]).issues.some(v=>v.includes('Keep only one Glass Turning')));
      counts.wrong++;
    }
    const wrong=clients.find(c=>c!==art);
    A.deepEqual(packWarnings(plan,[n,art.id],game,index),[]);
    A.equal(packWarnings(plan,[n,wrong.id],game,index)[0].pick,art.id);counts.wrongClient++;
    counts.matched++;
    load(w,'/'+route+'?game='+encodeURIComponent(game)+'&loader=Fabric&q='+n+'#file-'+n);
    A(!dialog.open&&!dialog.querySelector('.pick-files a[href],#pick-one[href]'));
    button.click();
    if(!plan.builds[n]){
      A(!dialog.open&&button.disabled&&jump.hash==='#file-'+n,n);
      counts.archived++;
      continue;
    }
    A(dialog.open&&get('pick-one').href===jar.downloadUrl,n);
    A.equal(dialog.querySelector('.pick-glazing a').href,exact(jar));
    A.equal(dialog.querySelectorAll('.pick-world a')[2].href,pack.downloadUrl);
    A.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>+a.href.split('/').pop())),sorted(plan.builds[n].optional));
    await lists(jar,pack,art);counts.current++;
  }
  w.close();audit.w.close();
  A.equal(counts.matched,44);A.equal(counts.current,13);A.equal(counts.player,13);A.equal(counts.server,13);
  A.equal(counts.archived,31);A.equal(counts.excluded,3);A.equal(counts.wrong,132);A.equal(counts.wrongClient,44);
  await tracker();
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
async function tracker(){
  const raw=read('assets/ideas-book.json'),book=JSON.parse(raw);
  const optional=JSON.parse(read('tools/glazing.json'));
  const url='/assets/ideas-book.json?v='+crypto.createHash('sha256').update(raw).digest('hex').slice(0,12);
  const navy='ideas:mint_stained_glass_vertical_slab',ink='lolmbv:oak_bookshelf';
  async function visit(query){
    const w=new JSDOM(read('ideas/index.html'),{url:base+'ideas/'+query,runScripts:'outside-only',virtualConsole:vc}).window;
    const get=id=>w.document.getElementById('i-'+id);
    const fetched=[];
    w.fetch=async target=>{fetched.push(target);return {ok:true,json:async()=>book};};
    w.eval(read('assets/ideas.js'));
    await new Promise(resolve=>setImmediate(resolve));
    A.deepEqual(fetched,[url]);
    const toggle=()=>get('glazing').click();
    const params=()=>Object.fromEntries(new URL(w.location.href).searchParams);
    return {get,w,toggle,params};
  }
  const exactGrid=card=>[...card.querySelectorAll('.i-board>div')].map(e=>{
    const token=e.querySelector('.i-token');
    return token?card.querySelectorAll('.i-list li')[Number(token.textContent)-1].title:null;
  });
  const expectedGrid=r=>Array.from({length:9},(_,i)=>r.grid[Math.floor(i/3)]?.[i%3]||null);
  const preview=await visit('?file=9366573&recipe='+navy+'&glazing=1&crafts=3');
  const {w,get,toggle,params}=preview;
  const set=(key,v)=>{
    const node=get(key);node.value=String(v);
    node.dispatchEvent(new w.Event(node.tagName==='SELECT'?'change':'input',{bubbles:true}));
  };
  const card=()=>get('cards').firstElementChild;
  const affected=new Set();
  counts.gridFiles=counts.grids=0;
  A.equal(get('main').hidden,false);
  A.equal(get('glazing').checked,true);
  for(const jar of jars.filter(f=>!failed.has(f.id))){
    set('first',jar.id);
    const items=Object.keys(optional);
    const stock=new Map(book.sets[book.files[jar.id].set].map(i=>book.rows[i].slice(0,2)));
    A(get('notices').querySelector('a[href="'+exact(jar)+'"]'));
    get('summary').querySelector('[data-kind=glazing]').click();
    A.equal(get('results').querySelectorAll('[data-id]').length,24);
    for(const id of items) {
      get('results').querySelector('[data-id="'+id+'"]').click();
      A.equal(get('key').textContent,id);
      A.equal(params().glazing,'1');A.equal(params().file,String(jar.id));A.equal(params().crafts,'3');
      const change=optional[id];
      if(change.grid)A.deepEqual(exactGrid(card()),expectedGrid(change));
      else A(!card().querySelector('.i-board'));
      const color=id.split(':')[1].split('_')[0];
      const eq=new URL(exact(jar));eq.searchParams.set('glazingColor',color);
      A(card().querySelector('a[href="'+eq.href+'"]'));
      for(const p of [jar.optionalGlazingId,jar.glazingNamesPackId])A(card().querySelector('a[href="'+byID[p].downloadUrl+'"]'));
      A.equal(card().textContent.includes('Aconite dye is hidden'),color==='aconite');
      A.equal(card().textContent.includes('Silk Touch'),jar.gameVersions[0]!=='26.3');
      A(!stock.has(id));
      A.equal(change.result[1],change.grid?6:1);
      A(!card().querySelector('a[href*="make="],a[href$="#recipe-finder"]'));
      A(card().querySelector('.i-count').textContent.startsWith((3*change.result[1])+' '));
      const inputs=change.grid?change.grid.flat():change.ingredients;
      for(const token of new Set(inputs)){
        const amount=3*inputs.filter(v=>v===token).length;
        A.equal(card().querySelector('li[title="'+token+'"] strong').textContent,amount+' ×');
      }
      affected.add(id);counts.grids++;
    }
    counts.gridFiles++;
  }
  A.equal(affected.size,24);A.equal(counts.grids,1056);
  toggle();A(!params().glazing&&!affected.has(get('key').textContent));w.close();
  for(const id of failed){
    const test=await visit('?file='+id+'&glazing=1&recipe='+navy);
    A(test.get('glazing').disabled&&!test.get('glazing').checked);
    A(!test.get('cards').querySelector('a[href$="#glass-turning"]'));test.w.close();
  }
  for(const query of ['?glazing=0','?glazing=1&glazing=1']){
    const test=await visit(query);
    A(test.get('error').textContent.includes('glazing=1'));test.w.close();
  }
  const combined=await visit('?file=9366573&with=9858754&glazing=1&painted=1&distinct=1&recipe='+navy+'&crafts=999');
  for(const k of ['glazing','painted','distinct'])A.equal(combined.params()[k],'1');
  A.equal(combined.get('cards').querySelectorAll('.i-count').length,2);
  for(const card of combined.get('cards').querySelectorAll('.i-count'))A(card.textContent.startsWith('5,994 '));
  combined.w.close();
}
run().catch(e=>{console.error(e);process.exitCode=1;});
