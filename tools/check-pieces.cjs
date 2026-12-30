// Run from any folder with Node and jsdom. No downloads or game processes.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {Script} = require('node:vm');
const {JSDOM, VirtualConsole} = require('jsdom');
const base = 'https://mcmods.esmp.app';
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file),'utf8');
const json = file => JSON.parse(read(file));
const html = read('workshop/index.html'), install = read('install/index.html');
const plan = JSON.parse(install.split('id="plan-data">')[1].split('</script>')[0]);
const project = json('catalog.json').projects.find(p => p.id === 1700306);
const source = json('tools/pieces.json'), hashes = json('tools/release-digests.json');
const scripts = Object.fromEntries(['install','pieces','workshop-art','piece-list'].map(key =>
  [key,new Script(read('assets/'+key+'.js'),{filename:'assets/'+key+'.js'})]));
const all = (root,selector) => [...root.querySelectorAll(selector)];
const nums = ids => [...ids].map(Number).sort((a,b)=>a-b);
const pathFor = n => '/workshop/?file='+n;
const link = (n,p) => base+'/workshop/?'+new URLSearchParams({file:n,piece:p.id});
const route = '/projects/grand-workshop/';
const complete = 'grand-workshop-complete';
const current = new Map(Object.entries(plan.rows).filter(([,row])=>row[complete]).map(([pair,row])=>[pair,row[complete]]));
const builds = project.files.filter(f=>f.role==='Primary' && f.edition==='Complete');
const lookup = new Map(builds.map(f=>[f.id,f]));
const active = f => current.get(f.gameVersions[0]+'|'+f.loaders[0]);
const grids = new Set([10266772,10268003,10268495,10269135,10269615,10705756,10705772,10707256,10717761,10717763,10722646,10729746,10729747,10730380,10730384,10730382]);
const {pieces} = source;
const stats = {pieces:0,files:0,older:0,plans:0,combinations:0,grids:0,shared:0,links:0,invalid:0};
const board = {
  bulkhead_lamp:'RG.M.....',floor_marker:'RM.G.....',gatepost_lamp:'R..MG....',pendant_ring:'GR.M.....',
  signal_totem:'R..GM....',strip_light:'MR.G.....',wall_indicator:'G..MR....',worksite_beacon:'G..RM....',
  exhibit_pedestal:'C.....M..',gallery_niche:'M....C...',low_plinth:'C....M...',tabletop_stand:'M......C.',
  cabinet:'M..C.....',double_drawer:'M...C....',locker:'C..M.....',pantry:'M.....C..',sideboard:'C......M.',
  storage_bench:'M.C......',tool_chest:'MC.......',wall_cupboard:'C...M....'
};
const families = {
  gw_storage:['Cabinetry',['Honey Oak','Walnut','Ivory Birch','Red Cedar']],
  gw_gallery:['Gallery',['Marble','Walnut','Brass','Limestone']],
  gw_signalworks:['Signalworks',['Copper','Iron','Brass','Limestone']]
};
const stations = {
  'Honey Oak':['Oak Plank','Carpenter'], Walnut:['Dark Oak Plank','Carpenter'],
  'Ivory Birch':['Birch Plank','Carpenter'], 'Red Cedar':['Acacia Plank','Carpenter'],
  Marble:['Block of Quartz','Mason'], Limestone:['Stone','Mason'], Brass:['Gold Ingot','Metalsmith'],
  Iron:['Iron Ingot','Metalsmith'], Copper:['Copper Ingot','Metalsmith']
};
const byId = id => pieces.find(row=>row.id===id);
const walnut = byId('gw_storage:walnut_cabinet');
const choices = material => pieces.filter(p=>p.material===material);
const virtualConsole = new VirtualConsole().on('jsdomError',e=>{throw e;});
function open(markup,url) {
  const dom = new JSDOM(markup,{url:base+url,runScripts:'outside-only',virtualConsole});
  const w = dom.window, d = w.document;
  w.fetch = w.open = () => assert.fail('Unexpected outbound request');
  const get = id => d.getElementById(id);
  const run = name => scripts[name].runInContext(dom.getInternalVMContext());
  const choose = (id,val) => {
    const field = get(id);
    field.value = String(val);
    if (val) assert.equal(field.value,String(val));
    field.dispatchEvent(new w.Event('change',{bubbles:true}));
  };
  return {w,d,get,run,choose,close:()=>w.close()};
}
function start(url,draw=async()=>true) {
  const v = open(html,url);
  if (draw) v.w.drawWorkshopPiece = draw;
  else {
    v.w.HTMLCanvasElement.prototype.getContext = ()=>null;
    v.run('workshop-art');
  }
  v.run('piece-list');
  v.run('pieces');
  assert.equal(v.get('recipe-app').hidden,false);
  return v;
}
const pause = () => new Promise(resolve=>setImmediate(resolve));

function sources() {
  assert.equal(current.size,24);
  assert.equal(new Set(current.values()).size,24);
  assert.equal(builds.length,87);
  assert.equal(pieces.length,80);
  assert.equal(new Set(pieces.map(p=>p.id)).size,80);
  assert.deepEqual(nums(source.grids),nums(grids));
  assert.deepEqual(nums(Object.keys(source.sha256)),nums(lookup.keys()));
  const shapes = new Set();
  for (const p of pieces) {
    const [ns,shape] = p.shape.split(':');
    assert(families[ns][1].includes(p.material));
    assert.equal(p.design.toLowerCase().replaceAll(' ','_'),shape);
    assert.equal(p.id,ns+':'+p.material.toLowerCase().replaceAll(' ','_')+'_'+shape);
    assert.equal(p.grid,board[shape]);
    assert.equal([...p.grid].filter(c=>c!=='.').sort().join(''),ns==='gw_signalworks'?'GMR':'CM');
    const [baseName,station] = stations[p.material];
    assert.equal(p.base,baseName.endsWith('Plank') ? baseName+'s' : baseName);
    assert.equal(p.table,station+'’s Worktable');
    shapes.add(shape);
    stats.pieces++;
  }
  assert.deepEqual([...shapes].sort(),Object.keys(board).sort());
  assert.equal(new Set(pieces.map(p=>p.material+'/'+p.grid)).size,80);
  const projectPage = open(read('projects/grand-workshop/index.html'),route);
  const raw = open(html,'/workshop/');
  const plans = [];
  try {
    assert.equal(raw.get('recipe-app').hidden,true);
    assert.match(raw.d.querySelector('noscript').innerHTML,/wiki\.mcmods\.esmp\.app\/mods\/grand-workshop\//);
    const data = JSON.parse(raw.get('piece-data').textContent);
    assert.equal(data.pieces.length,528);
    assert.equal(new Set(data.pieces.map(p=>p.id)).size,528);
    assert.equal(new Set(data.pieces.map(p=>p.slug)).size,17);
    assert.deepEqual(data.pieces.slice(0,80).map((p,i)=>Object.fromEntries(
      Object.keys(pieces[i]).map(k=>[k,p[k]]))),pieces);
    const hearth = json('tools/complete.json').hearth;
    assert.equal(new Set(hearth).size,42);
    assert.deepEqual(nums(data.files.map(f=>f.id)),nums(lookup.keys()));
    assert.equal(all(projectPage.d,'a[href^="/workshop/?file="]').length,87);
    assert.equal(all(projectPage.d,'a[data-workshop-room][href^="/workshop/room/?file="]').length,87);
    assert.equal(all(projectPage.d,'.project-head a[href="/workshop/room/"]').length,1);
    for(const f of project.files) {
      const row = projectPage.get('file-'+f.id);
      const entry = all(row,'a[href^="/workshop/?file="]');
      const rooms = all(row,'a[href^="/workshop/room/"]');
      if(!lookup.has(f.id)) {assert.equal(entry.length+rooms.length,0);continue;}
      assert.equal(rooms.length,1);
      assert.equal(rooms[0].getAttribute('href'),'/workshop/room/?file='+f.id);
      assert.equal(entry.length,1);
      assert.equal(entry[0].getAttribute('href'),pathFor(f.id));
      assert.equal(row.querySelector('a.button').href,f.downloadUrl);
      const latest = active(f)===f.id;
      assert(lookup.has(active(f)));
      const planLink = row.querySelector('a[data-file-plan]');
      assert.equal(Boolean(planLink),latest);
      if (latest) {
        const query = new URLSearchParams({game:f.gameVersions[0],loader:f.loaders[0],mods:complete});
        assert.equal(planLink.href,base+'/install/?'+query+'#downloads');
        plans.push([f,planLink.getAttribute('href')]);
      } else stats.older++;
      assert.equal(hashes[f.id],source.sha256[f.id]);
      assert.equal(f.downloadUrl,'https://www.curseforge.com/minecraft/mc-mods/grand-workshop/download/'+f.id);
      assert.deepEqual(data.files.find(r=>r.id===f.id),{
        id:f.id,name:f.filename,game:f.gameVersions[0],loader:f.loaders[0],grid:grids.has(f.id),hearth:hearth.includes(f.id),legacyCost:f.id<=9366577,
        channel:f.channel,download:f.downloadUrl,current:latest
      });
      stats.files++;
    }
    assert.equal(plans.length,24);
  } finally {raw.close();projectPage.close();}
  return plans;
}
async function checkPlans(plans) {
  for (const [f,url] of plans) {
    const v=open(install,url);
    try {
      v.run('install');
      const recipeLinks = () => all(v.d,'#required a[href^="/workshop/"]').map(a=>a.href);
      assert.deepEqual(recipeLinks(),[base+pathFor(f.id)]);
      const row = v.d.querySelector('#required [data-file="'+f.id+'"]');
      assert.equal(row.querySelector('a.button').href,f.downloadUrl);
      assert.equal(row.querySelector('a[href^="/workshop/"]').href,base+pathFor(f.id));
      v.get('host').click();
      assert.deepEqual(recipeLinks(),[]);
      v.get('player').click();
      assert.deepEqual(recipeLinks(),[base+pathFor(f.id)]);
      stats.plans++;
    } finally {v.close();}
    await pause();
  }
}
function display(v,f,p) {
  const {get} = v;
  const name=p.material+' '+p.design, [ns,shape]=p.shape.split(':');
  const [held]=stations[p.material];
  const lamp=ns==='gw_signalworks';
  const shaped=grids.has(f.id);
  const things = id=>all(get(id),'li').map(li=>li.textContent);
  assert(get('bad-choice').hidden && !get('recipe').hidden);
  assert.equal(get('release').value,String(f.id));
  assert.equal(get('finish').value,p.material);
  assert.equal(get('piece').value,p.id);
  assert.equal(get('piece-name').textContent,name);
  assert.equal(get('model').getAttribute('aria-label'),name+' model');
  assert.equal(get('family').textContent,families[ns][0]);
  assert.equal(get('station').textContent,p.table);
  assert.equal(get('shape').textContent,shape[0].toUpperCase()+shape.slice(1).replaceAll('_',' '));
  assert.equal(get('command').textContent,'/workshop shape '+p.shape);
  assert.deepEqual(things('ingredients'),[held,...(lamp?['Glowstone Dust','Redstone Dust']:['Chest'])].map(s=>'1 × '+s));
  assert(get('craft').textContent.includes('Hold one '+held+' in your main hand'));
  assert(get('craft').textContent.includes(lamp?'one glowstone dust and one redstone dust':'a plain chest'));
  assert.equal(get('file-detail').textContent,f.filename);
  assert(get('file-name').textContent.includes('#'+f.id));
  assert.equal(get('requirements').href,base+route+'?edition=Complete#file-'+f.id);
  assert.equal(get('download').href,f.downloadUrl);
  const latest=active(f);
  assert.equal(get('piece-project').href,get('requirements').href);
  assert.equal(get('room-entry').hidden,false);
  assert.equal(get('open-room').href,base+'/workshop/room/?'+new URLSearchParams({file:f.id,piece:p.id}));
  assert.equal(get('piece-plan').hidden,latest!==f.id);
  const setup=new URLSearchParams({game:f.gameVersions[0],loader:f.loaders[0],mods:complete});
  assert.equal(get('piece-install').getAttribute('href'),latest===f.id?'/install/?'+setup+'#downloads':null);
  assert.equal(get('history').hidden,latest===f.id);
  assert.equal(get('newer').hidden,latest===f.id);
  if(latest===f.id) assert.equal(get('newer').getAttribute('href'),null);
  else {
    assert.equal(get('newer').href,link(latest,p));
    assert(get('download').textContent.includes('#'+f.id));
  }
  assert.equal(get('exact').hidden,!shaped);
  assert.equal(get('shared').hidden,shaped);
  assert(get('announcement').textContent.includes(name));
  const grid=get('squares');
  if (shaped) {
    const sym={M:p.material+' Block',C:'Chest',G:'Glowstone Dust',R:'Redstone Dust'};
    assert.equal([...grid.children].map(c=>c.dataset.symbol).join(''),board[shape]);
    assert.equal([...grid.children].map(c=>c.textContent||'.').join(''),board[shape]);
    const labels=[];
    [...board[shape]].forEach((ch,n)=>{
      if(ch!=='.') labels.push('Row '+(Math.floor(n/3)+1)+', column '+(n%3+1)+', '+sym[ch]+'.');
    });
    assert.equal(grid.getAttribute('aria-label'),labels.join(' ')+' Leave other squares empty.');
    assert.deepEqual(things('legend'),(lamp?['M','G','R']:['M','C']).map(s=>s+'1 × '+sym[s]));
    assert(get('how').textContent.includes(p.table));
  } else {
    assert.equal(grid.children.length,0);
    assert.equal(grid.getAttribute('aria-label'),null);
    assert.equal(get('legend').children.length,0);
    const count=lamp?8:p.material==='Walnut'?12:ns==='gw_gallery'?4:8;
    assert(get('problem').textContent.includes(count+' pieces share'));
    assert(get('problem').textContent.includes(name));
  }
}
async function matrix() {
  let drawn=null;
  const v=start('/workshop/',async (canvas,id)=>{ if(canvas.id==='model') drawn=id; return true; });
  try {
    const {get,choose,w} = v;
    display(v,lookup.get(10717761),walnut);
    assert.equal(get('commands').querySelector('code').textContent,'/workshop batch 1');
    assert.match(get('instructions').textContent,/Hold paper/);
    const groups = all(get('release'),'optgroup');
    assert.equal(groups.length,2);
    assert.deepEqual(nums([...groups[0].children].map(o=>o.value)),nums(current.values()));
    assert.deepEqual(nums([...groups[1].children].map(o=>o.value)),nums(builds.filter(f=>f.id!==active(f)).map(f=>f.id)));
    for (const [ns,[family,materials]] of Object.entries(families)) {
      choose('collection',family.toLowerCase());
      assert.deepEqual([...get('finish').options].slice(1).map(o=>o.value).sort(),[...materials].sort());
      for (const material of materials) {
        choose('finish',material);
        const rows=choices(material).filter(p=>p.id.startsWith(ns+':'));
        const tray=all(get('tray'),'button');
        assert.deepEqual(tray.map(b=>b.value),rows.map(p=>p.id));
        assert.deepEqual([...get('piece').options].slice(1).map(o=>o.value),rows.map(p=>p.id));
        for(const button of tray) {
          const p=byId(button.value);
          button.click();
          assert.equal(get('piece').value,p.id);
          assert.equal(drawn,p.id);
          assert.deepEqual(tray.filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.value),[p.id]);
          for(const f of builds) {
            choose('release',f.id);
            display(v,f,p);
            assert.equal(w.location.href,link(f.id,p));
            assert.equal(drawn,p.id);
            stats.combinations++;
            if(grids.has(f.id)) stats.grids++; else stats.shared++;
          }
        }
        await pause();
      }
    }
    choose('collection','cabinetry');
    choose('finish','Walnut');
    choose('piece','gw_storage:walnut_cabinet');
    choose('finish','Honey Oak');
    assert.equal(get('piece').value,'gw_storage:honey_oak_cabinet');
    choose('collection','signalworks');
    choose('finish','Copper');
    assert.equal(get('piece').value,choices('Copper')[0].id);
    choose('finish','');
    assert(get('piece').disabled && get('recipe').hidden && !get('bad-choice').hidden);
    choose('collection','cabinetry');
    choose('finish','Walnut');
    choose('piece',walnut.id);
    choose('release','');
    assert(get('recipe').hidden && !get('bad-choice').hidden);
    choose('release',10269135);
    display(v,lookup.get(10269135),walnut);
    choose('piece','');
    assert(get('recipe').hidden && !get('bad-choice').hidden);
  } finally {v.close();}
}
async function deepLinks() {
  for (const [i,f] of builds.entries()) {
    const p=pieces[i % pieces.length];
    for (const [url,selection] of [[pathFor(f.id),walnut],[link(f.id,p).slice(base.length),p]]) {
      const v=start(url);
      try {display(v,f,selection);stats.links++;} finally {v.close();}
    }
    await pause();
  }
  for(const p of pieces.slice(builds.length)) {
    const v=start('/workshop/?piece='+p.id);
    try {display(v,lookup.get(10717761),p);stats.links++;} finally {v.close();}
  }
  for (const query of ['file=','piece=','file=0','file=-9967528','file=09967528','file=9967528.0','file=undefined',
                       'file=9983898','file=10254387','file=9978055','file=__proto__','piece=gw_storage:cabinet',
                       'piece=constructor','piece=gw_storage%3Awalnut_cabinet%20','piece=gw_gallery:iron_low_plinth',
                       'file=9967528&file=9967528','piece='+walnut.id+'&piece='+walnut.id,
                       'file=9967528&piece=none','file=invalid&piece='+walnut.id,'file=10269135&file=9967528&piece='+walnut.id]) {
    const v=start('/workshop/?'+query);
    try {
      assert(!v.get('bad-choice').hidden && v.get('recipe').hidden,query);
      assert(!v.get('download').hasAttribute('href') && !v.get('requirements').hasAttribute('href'));
      assert(v.get('room-entry').hidden && v.get('piece-plan').hidden);
      for(const id of ['open-room','piece-install']) assert(!v.get(id).hasAttribute('href'));
      v.choose('release',9967528);
      v.choose('finish','Walnut');
      v.choose('piece',walnut.id);
      display(v,lookup.get(9967528),walnut);
      assert.equal(v.w.location.href,link(9967528,walnut));
      stats.invalid++;
    } finally {v.close();}
  }
}
async function fallback() {
  const v=start('/workshop/?piece=gw_storage%3Awalnut_cabinet&file=9967528&from=recipe',null);
  try {
    const {get,w,choose,d}=v;
    await pause();
    display(v,lookup.get(9967528),walnut);
    assert(get('model').hidden);
    assert.match(get('model-note').textContent,/unavailable/i);
    assert(all(get('tray'),'canvas').every(c=>c.hidden));
    get('copy-recipe').click();
    await pause();
    assert.equal(get('manual-link').value,link(9967528,walnut));
    assert.equal(d.activeElement,get('manual-link'));
    assert(!get('manual-link').hidden);
    choose('release',10269135);
    assert(get('manual-link').hidden);
    assert.equal(get('manual-link').value,'');
    assert.equal(get('copied').textContent,'');
    const sent=[];
    Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>sent.push(text)}});
    get('copy-recipe').click();
    await pause();
    assert.deepEqual(sent,[link(10269135,walnut)]);
    assert.match(get('copied').textContent,/copied/);
    let cancel;
    w.navigator.clipboard.writeText=()=>new Promise((resolve,reject)=>{cancel=reject;});
    get('copy-recipe').click();
    choose('release',9967528);
    cancel(new Error('Clipboard unavailable'));
    await pause();
    assert(get('manual-link').hidden && !get('copied').textContent);
  } finally {v.close();}
}
(async()=>{
  const plans=sources();
  await matrix();
  await deepLinks();
  await checkPlans(plans);
  await fallback();
  assert.deepEqual(stats,{pieces:80,files:87,older:63,plans:24,combinations:6960,grids:1280,shared:5680,links:174,invalid:20});
  console.log('Workshop recipes', JSON.stringify(stats));
})().catch(err=>{console.error(err);process.exitCode=1;});
