'use strict';
// Rehearse all quick-pick choices against catalog pins and the actual server checklist.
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
const packBlank=new Set([10018358,10018380,9983605,9983457,9983452,9982866,9982849]);
const summons=n=>wiki+slug+'/?ctFile='+n+'#summon-site';
const totals={files:plugins.length,choices:0,manual:0,shared:0,withHUD:0,noHUD:0,hudLinks:0,apiLinks:0,cards:0,planner:0};
const actualClients=new Set(), jars=new Set(), arts=new Set(),apis=new Map(),history=[];
const outputs=[];
const picker=read('assets/picker.js');
const filter=read('assets/filter.js'), serverPlan=read('assets/server-plan.js');
for(const file of pickers){
  const w=open(file,host+'/'+file.replace('index.html','')),d=w.document;
  const data=JSON.parse(d.querySelector('#download-options').textContent)[slug];
  assert.ok(data);outputs.push(data);
  if(file!=='index.html'){
    const links=[...d.querySelectorAll('li.file .ct-site a')];
    assert.equal(links.length,45);
    for(const f of project.files){
      const card=d.getElementById('file-'+f.id);
      if(!card){assert.notEqual(f.role,'Primary'); continue;}
      const buttons=[...card.querySelectorAll('.ct-site a')];
      assert.deepEqual(buttons.map(b=>b.href),f.role==='Primary'?[summons(f.id)]:[]);
      if(buttons.length)totals.cards++;
    }
  }
  if(file!=='index.html'){w.close();continue;}
  const dialog=d.querySelector('#download-picker'),id=n=>d.getElementById('pick-'+n);
  dialog.showModal=()=>{dialog.open=true};dialog.close=()=>{dialog.open=false};
  w.eval(picker);
  const choose=(key,value)=>{
    const el=id(key);el.value=String(value);assert.equal(el.value,String(value));
    el.dispatchEvent(new w.Event(key==='game'?'input':'change',{bubbles:true}));
  };
  choose('project',slug);d.querySelector('.quick-pick button').click();
  assert(dialog.open);
  const options=new Map();
  for(let i=0;i<=Number(id('game').max);i++){
    choose('game',i);options.set(id('version').textContent,i);
  }
  assert.equal(options.size,16);
  const active=q=>[...dialog.querySelectorAll(q)].filter(a=>!a.closest('[hidden]'));
  for(const pick of setupRows){
    const {jar,pack,game,server,huds=[]}=pick;
    const plugin=files.get(jar),art=files.get(pack);
    assert(plugin.gameVersions.includes(game)&&plugin.loaders.includes(server));
    assert(art.gameVersions.includes(game)&&art.role==='Resource pack');
    choose('game',options.get(game));
    if(!id('loader').disabled&&[...id('loader').options].some(o=>!o.value)){
       choose('loader','');assert.equal(active('.pick-files a').length,0);
    }
    choose('loader',server);totals.choices++;jars.add(jar);arts.add(pack);
    assert.deepEqual(active('.pick-link a').map(a=>a.href),[plugin.downloadUrl,art.downloadUrl]);
    assert(!id('both').hidden&&id('one').hidden);
    assert.match(dialog.querySelector('.pick-ct-heart').textContent,/respawning.*health bar.*Heart/);
    const setup=dialog.querySelector('.pick-ct-pack');
    const blank=packBlank.has(jar);
    assert.equal(setup.textContent.includes('SHA-1'),blank);
    assert.equal(pick.note.includes('SHA-1'),blank);
    if(blank)totals.manual++;
    const mismatch=game==='1.21'||game==='1.20.3';
    assert.equal(setup.textContent.includes('also covers'),mismatch);
    if(mismatch){
      assert.ok(setup.textContent.includes((game==='1.21'?'1.21.1':'1.20.4')+' also covers '+game+'.'));
      totals.shared++;
    }
    const route=host+'/server-plugins/?game='+game+'&loader='+server+'&plugins='+slug+'#setup';
    assert.deepEqual(active('.pick-ct-links a').map(a=>a.href),[route,summons(jar)]);
    const help=wiki+'cinder-tyrant-server-hud-and-resources/?mc='+game+'#troubleshoot-the-server-pack';
    assert.equal(setup.querySelector('a').href,help);
    const details=dialog.querySelector('details.pick-ct-players');
    assert(!details.open);details.querySelector('summary').click();assert(details.open);
    const available=project.files.filter(f=>f.role==='Optional client HUD'&&f.gameVersions.includes(game)&&![9975385,9973847].includes(f.id));
    assert.deepEqual(huds.map(h=>h.id).sort(),available.map(f=>f.id).sort());
    assert.match(details.textContent,/everyone.*server’s pack/);
    if(!huds.length){
      assert(details.textContent.includes('No matching Heart HUD is published for '+game));
      totals.noHUD++;
    }else{
      assert(details.textContent.includes('one HUD'));totals.withHUD++;
    }
    const actual=active('.pick-ct-client');
    assert.equal(actual.length,huds.length);
    for(const [k,hud] of huds.entries()){
      const f=files.get(hud.id);assert.equal(f.channel,'Release');actualClients.add(f.id);
      const urls=[f.downloadUrl];totals.hudLinks++;
      if(hud.loader==='Fabric'){
        const dep=f.dependencies[0],entry=dep.filesByGame?.[game]||dep;
        assert.equal(entry.fileId,hud.api.id);apis.set(game,hud.api.id);
        urls.push(entry.fileUrl.replace('/files/','/download/'));totals.apiLinks++;
      }
      assert.equal(actual[k].querySelector('span').textContent,f.runtimeVersion);
      assert.deepEqual([...actual[k].querySelectorAll('a')].map(a=>a.href),urls);
      assert.equal(details.textContent.includes('Remove the earlier'),['1.21.4','1.21.5'].includes(game));
    }
    for(const a of active('.pick-files a')){
      assert(a.target==='_blank'&&a.relList.contains('noopener')&&a.relList.contains('noreferrer'));
    }
    // Exercise the generated checklist link with the actual on-page script.
    const redo=open('server-plugins/index.html',route);
    redo.eval(filter);redo.eval(serverPlan);
    const rows=[...redo.document.querySelectorAll('[data-server-plan] [data-jar]')].filter(el=>!el.closest('[hidden]')&&el.querySelector('[data-pick]:checked'));
    assert.equal(rows.length,1,route);assert.equal(Number(rows[0].dataset.jar),jar,route);
    assert.equal(redo.document.querySelector('#setup')!==null,true);redo.close();totals.planner++;
    history.push({jar,pack,game,server,route,blank,huds:huds.map(h=>h.id)});
  }
  dialog.close();choose('project','heedless-horticulture-server-edition');d.querySelector('.quick-pick button').click();
  assert(!dialog.querySelector('.pick-ct-links,.pick-ct-pack,.pick-ct-players,.pick-ct-heart'));
  w.close();
}
assert.deepEqual(outputs[0],outputs[1]);assert.deepEqual(outputs[0],outputs[2]);
assert.deepEqual([jars.size,arts.size,actualClients.size,apis.size],[22,12,11,11]);
assert.equal(apis.get('1.21.9'),7343466);assert.equal(apis.get('1.21.10'),7343486);
assert.deepEqual(totals,{files:45,choices:43,manual:15,shared:5,withHUD:29,noHUD:14,hudLinks:35,apiLinks:29,cards:90,planner:43});
assert.equal(history.length,43);assert.deepEqual(errors,[]);
console.log(JSON.stringify({...totals,jars:jars.size,packs:arts.size,huds:actualClients.size,apiFiles:apis.size,menus:outputs.length}));

