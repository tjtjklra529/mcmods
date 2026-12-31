'use strict';
// Check the optional HUD sprite independently of server artwork and the main mod.
// No remote page, client JAR or download gets opened.
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const slug='cinder-tyrant-server-edition',host='https://mcmods.esmp.app',wiki='https://wiki.mcmods.esmp.app/mods/';
const project=JSON.parse(read('catalog.json')).projects.find(p=>p.id===1823067);
const files=new Map(project.files.map(f=>[f.id,f]));
const plugins=project.files.filter(f=>f.role==='Primary');
const source=read('server-plugins/index.html');
const plans=JSON.parse(source.split('data-server-data>')[1].split('</script>')[0]);
const setupRows=plans.plans.flatMap(p=>p.picks.filter(c=>files.has(c.jar)).map(c=>({...c,server:p.server,game:p.game})));
assert.equal(plugins.length,45);assert.equal(setupRows.length,43);
const pickers=['index.html','projects/'+slug+'/index.html','server-plugins/index.html'];
const errors=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const open=(file,url)=>{
  const w=new JSDOM(read(file),{url,runScripts:'outside-only',virtualConsole:vc}).window;
  w.fetch=w.open=()=>assert.fail('Unexpected network request or tab');
  w.addEventListener('error',e=>errors.push(e.message));
  return w;
};

const crypto=require('node:crypto'),base=process.env.MCMODS_OUTLINE_ROOT;
const load=s=>JSON.parse(fs.readFileSync(path.join(base,s),'utf8'));
const archive=load('audit/CHECKS.json'),[spec]=Object.values(load('BUILD.json').packs);
const [art]=project.files.filter(f=>f.hudOutlines);
const artBytes=fs.readFileSync(path.join(base,'1.20.1-1.21.11',spec.filename));
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const original=project.files.filter(f=>!f.hudOutlines&&f.role==='Resource pack');
const huds=project.files.filter(f=>f.role==='Optional client HUD');
const data=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const display=data.hudArtwork, clients=data.serverFiles.items;
const {extraCatalog,serverOptions,analyzeProfile}=require('../assets/install.js');
const all=extraCatalog(data);
const link=(plugin,game,hud,server)=>{
  const uri=new URL(wiki+(hud?'cinder-tyrant-server-hud-and-resources':slug)+'/');
  if(plugin){
    uri.searchParams.set('relics',plugin.id);
    if(plugin.gameVersions.length>1)uri.searchParams.set('mc',game);
  }
  if(server){
    uri.searchParams.set('mc',game);
    uri.searchParams.set('loader',server);
    uri.searchParams.set('engine',server);
  }
  if(hud)uri.searchParams.set('heartHud',hud);
  uri.hash='relic-artwork';
  return uri.href;
};
const counts={id:art.id,plugins:plugins.length,huds:huds.length,current:spec.current.length,packs:original.length,
  platforms:art.staticPlatforms.length,choices:0,hudChoices:0,withoutHUD:0,invalid:0,archived:0,serverRows:0,bytes:artBytes.length,network:0};
assert.equal(hash(artBytes),art.sha256);assert.equal(hash(artBytes),spec.sha256);
assert.equal(artBytes.length,art.bytes);
assert.deepEqual(art.compatibleHudFileIds,spec.targetFiles);
assert.deepEqual(art.gameVersions,spec.supportedGames);assert.deepEqual(art.loaders,spec.supportedLoaders);
assert.deepEqual(art.curseForgeGameVersions,['1.21.11']);assert.deepEqual(art.curseForgeLoaders,[]);assert.deepEqual(art.curseForgeJava,[]);assert.deepEqual(art.curseForgeEnvironments,[]);
assert.deepEqual(display,plans.hudArtwork);assert.equal(display.url,art.downloadUrl);
assert.deepEqual(display.huds,spec.targetFiles);assert.deepEqual(display.platforms,art.staticPlatforms);
assert.equal(art.parentId,10226851);
assert.equal(all.sizes.get(art.bytes).get(hash(artBytes)),display);
const bad=Buffer.from(artBytes);bad[bad.length-2]^=1;
assert(!all.sizes.get(art.bytes).has(hash(bad)));
assert.deepEqual(all.pins[art.id],[art.bytes,art.sha256]);
assert.deepEqual(serverOptions(data,[display]),[]);
for(const excluded of [data.extras,data.dataPacks,data.pins,data.builds,data.ownerByFile,clients,plans.packs])assert(!excluded[art.id]);
for(const plugin of plugins){
  const item=clients[plugin.id];assert.equal(item.type,'plugin');
  assert.deepEqual(serverOptions(data,[item]),serverOptions(data,[item,display]));
  assert.equal(archive.plugins[plugin.id].sha256,item.sha256);
  for(const game of plugin.gameVersions){
    assert.equal(plugin.relicArtworkRoutes[game],link(plugin,game));
    counts.serverRows++;
  }
}
for(const f of original){
  assert.equal(clients[f.id].type,'art');assert.equal(archive.packs[f.id].sha256,clients[f.id].sha256);
}
for(const h of huds){
  const id=h.id;
  assert.equal(h.heartOutlineId,art.id);assert.equal(clients[id].type,'hud');
  assert.equal(archive.huds[id].sha256,clients[id].sha256);
  assert.equal(display.routes[id],link(null,null,id));
  assert.deepEqual(display.pairs[id],h.gameVersions.map(g=>[g,h.loaders[0]]));
  assert.deepEqual(serverOptions(data,[display,clients[id]]),[]);
  if(!spec.current.includes(id)){assert([9973847,9975385].includes(id));counts.archived++;}
}
const review=(projectID,listed=true)=>{
  const text=JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',
    files:[{fileID:art.id,projectID,required:listed}],minecraft:{version:'1.20.1',modLoaders:[{primary:true,id:'fabric-0.16.14'}]}});
  return analyzeProfile(text,data,{included:listed?[]:[{id:art.id}],zip:true,inspected:true,skipped:0});
};
assert.equal(review(1823067).extra[0].file,display);
assert.equal(review(1823067,false).extra[0].bundled,1);
assert(!review(1823067).plan);assert(!review(1762839).extra.length);
const links=(el,q)=>[...el.querySelectorAll(q)].map(a=>a.href);
for(const page of ['projects/'+slug+'/index.html','server-plugins/index.html','resource-packs/index.html']){
  const w=open(page,host+'/'+page),d=w.document;
  for(const f of project.files){
    const row=d.getElementById('file-'+f.id);
    if(!row){
      if(page.startsWith('projects/')||page.startsWith('server-')&&f.role==='Primary'||page.startsWith('resource-')&&f.role==='Resource pack')assert.fail('Missing '+f.id);
      continue;
    }
    assert.deepEqual(links(row,'.ct-relics a'),f.role==='Primary'?Object.values(f.relicArtworkRoutes):[]);
    assert.deepEqual(links(row,'.ct-outline a'),f.heartOutlineId?[link(null,null,f.id),art.downloadUrl]:[]);
    if(f.hudOutlines){
      assert(!row.querySelector('.ct-pair'));assert.match(row.textContent,/counter.*server.*artwork.*checked from files/);
      assert(links(row,'a').includes(wiki+'cinder-tyrant-server-hud-and-resources/#relic-artwork'));
    }
  }
  w.close();
}
const pick=open('index.html',host+'/'),d=pick.document;
const menu=JSON.parse(d.querySelector('#download-options').textContent)[slug];
assert.deepEqual(menu.hudArtwork,display);assert(!menu.files[art.id]);
const dialog=d.querySelector('#download-picker'),id=n=>d.getElementById('pick-'+n);
dialog.showModal=()=>{dialog.open=true};dialog.close=()=>{dialog.open=false};
pick.eval(read('assets/picker.js'));
const choose=(key,value)=>{
  const el=id(key);el.value=String(value);assert.equal(el.value,String(value));
  el.dispatchEvent(new pick.Event(key==='game'?'input':'change',{bubbles:true}));
};
choose('project',slug);d.querySelector('.quick-pick button').click();
const options=new Map();
for(let i=0;i<=Number(id('game').max);i++){
  choose('game',i);options.set(id('version').textContent,i);
}
const current=new Set(),filter=read('assets/filter.js'),setup=read('assets/server-plan.js');
for(const row of setupRows){
  const {jar,pack,game,server,huds:clients=[]}=row;
  const plugin=files.get(jar),official=files.get(pack);
  choose('game',options.get(game));choose('loader',server);counts.choices++;
  assert.equal(archive.plugins[jar].pack,pack);
  assert.deepEqual(links(dialog,'.pick-link a'),[plugin.downloadUrl,official.downloadUrl]);
  assert.deepEqual(links(dialog,'.pick-ct-relics a'),[link(plugin,game,null,server)]);
  assert.deepEqual(links(dialog,'.pick-ct-outlines a'),clients.length?[art.downloadUrl,...clients.map(c=>link(plugin,game,c.id,server))]:[]);
  const path=host+'/server-plugins/?game='+game+'&loader='+server+'&plugins='+slug+'&hud=choose#setup';
  const w=open('server-plugins/index.html',path);
  w.eval(filter);w.eval(setup);
  const el=w.document.querySelector('[data-server-plan] [data-jar="'+jar+'"]');
  assert.equal(el.querySelector('[data-art]').href,official.downloadUrl);
  assert.equal(el.querySelector('[data-relics]').href,link(plugin,game,null,server));
  assert.deepEqual(links(el,'[data-heart-outlines] a'),[]);
  if(!clients.length)counts.withoutHUD++;
  for(const client of clients){
    const sel=el.querySelector('[data-hud-loader]');
    assert(archive.plugins[jar].huds.includes(client.id));
    assert(display.pairs[client.id].some(([g,l])=>g===game&&l===client.loader));
    sel.value=client.loader;sel.dispatchEvent(new w.Event('change',{bubbles:true}));
    assert.deepEqual(links(el,'[data-heart-outlines] a'),[art.downloadUrl,link(plugin,game,client.id,server)]);
    assert.equal(el.querySelector('[data-art]').href,official.downloadUrl);
    const toggle=el.querySelector('[data-hud-toggle]');
    toggle.click();assert.deepEqual(links(el,'[data-heart-outlines] a'),[]);toggle.click();
    assert.deepEqual(links(el,'[data-heart-outlines] a'),[art.downloadUrl,link(plugin,game,client.id,server)]);
    sel.value='unsupported';sel.dispatchEvent(new w.Event('change',{bubbles:true}));
    assert.deepEqual(links(el,'[data-heart-outlines] a'),[]);
    current.add(client.id);counts.hudChoices++;counts.invalid++;
  }
  w.close();
}
pick.close();assert.deepEqual(errors,[]);
assert.deepEqual([...current].sort((a,b)=>a-b),spec.current);
assert.deepEqual([counts.plugins,counts.huds,counts.current,counts.packs,counts.platforms,counts.choices,counts.archived,counts.serverRows],[45,13,11,12,13,43,2,51]);
assert(counts.hudChoices>0&&counts.withoutHUD>0);
console.log(JSON.stringify(counts));
