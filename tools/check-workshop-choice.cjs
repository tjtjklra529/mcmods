// Static pages, real filter.js, jsdom only. No fetching or launching a browser.
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const site = 'https://mcmods.esmp.app';
const main = '/projects/grand-workshop/', collections = '/collections/';
const filter = read('assets/filter.js');
const plan = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const catalog = JSON.parse(read('catalog.json'));
const primary = new Map(catalog.projects.flatMap(p => p.files.filter(f=>f.role==='Primary').map(f=>[f.id,[p,f]])));
const core = 'grand-workshop-core', full = 'grand-workshop-complete';
const pairs = Object.entries(plan.rows).filter(([,r])=>r[full]);
const errors=[], windows=new Map();
const stats={profiles:pairs.length,core:0,modules:0,completeOnly:0,noAddons:0,filtered:0,links:0,seats:0};

function open(route){
  if (windows.has(route)) return windows.get(route);
  const vc = new VirtualConsole();
  vc.on('jsdomError', e=>errors.push(String(e)));
  const w = new JSDOM(read(route.slice(1)+'index.html'),{url:site+route,runScripts:'outside-only',virtualConsole:vc}).window;
  w.eval(filter);
  if (route===collections) w.eval(read('assets/collection-history.js'));
  assert.equal(w.document.querySelector('[data-filters]').hidden,false);
  windows.set(route,w);
  return w;
}
function show(route,game,loader,edition){
  const w=open(route), form=w.document.querySelector('[data-filters]');
  for(const [k,v] of Object.entries({game,loader,role:'Primary',edition:edition||''})){
    if(!form.elements[k]) continue;
    form.elements[k].value=v;
    assert.equal(form.elements[k].value,v);
  }
  form.elements.game.dispatchEvent(new w.Event('input',{bubbles:true}));
  stats.filtered++;
  return w.document;
}
function verifyLink(link,id,game,loader){
  const [owner,f]=primary.get(id);
  const u=new URL(link.href);
  assert.equal(u.origin,site);
  assert.equal(u.pathname,'/projects/'+owner.slug+'/');
  assert.equal(u.hash,'#file-'+id);
  assert.equal(u.searchParams.get('game'),game);
  assert.equal(u.searchParams.get('loader'),loader);
  assert.equal(u.searchParams.get('role'),'Primary');
  assert.equal(u.searchParams.get('edition'),f.edition||null);
  const target=show(u.pathname,game,loader,f.edition).getElementById('file-'+id);
  assert(target && !target.closest('[hidden]'),u.href);
  assert.equal(target.querySelector('a.button').href,f.downloadUrl);
  stats.links++;
}

for(const [route,n] of [[main,46],[collections,24]]){
  const d=open(route).document;
  const header=d.querySelector('.project-head');
  assert.match(header.textContent,/Complete includes Core and all 19 collections/);
  assert(!header.textContent.includes('Choose Core for individual add-ons'));
  const save=header.querySelector('[data-workshop-save]');
  assert.match(save.textContent,/Back it up first.*every collection.*server and each client.*test a copy/);
  assert.deepEqual([...save.querySelectorAll('a')].map(a=>a.href),
    ['choose-an-edition','furniture-you-can-use'].map(s=>'https://wiki.mcmods.esmp.app/mods/grand-workshop/#'+s));
  assert.equal(d.querySelectorAll('[data-workshop-choice]').length,n);
  const seats=[...d.querySelectorAll('[data-workshop-seat]')];
  assert.deepEqual(seats.map(p=>Number(p.dataset.workshopSeat)).sort(),[10705756,10705772,10707256]);
  for (const p of seats){
    const id=Number(p.dataset.workshopSeat), [,f]=primary.get(id);
    assert.equal(p.closest('[data-record]').id,'file-'+id);
    assert.equal(f.edition,'Complete');
    assert.deepEqual(f.loaders,['Fabric']);
    assert.match(p.textContent,/empty main hand.*dry.*two clear blocks above.*Sneak.*Storage Bench.*Bar Stool/);
    stats.seats++;
  }
}
for(const [pair,r] of pairs){
  const [game,loader]=pair.split('|');
  const modules=Object.entries(r).filter(([k])=>k.startsWith('grand-workshop-')&&![core,full,'grand-workshop-atelier'].includes(k));
  for (const route of [main,collections]){
    const d=show(route,game,loader,'Complete');
    const note=d.querySelector('[data-workshop-choice="'+r[full]+'"]');
    assert(note&&!note.closest('[hidden]'),pair);
    assert.equal(note.closest('[data-record]').id,'file-'+r[full]);
    if (r[core]){
      assert.equal(note.querySelectorAll('a').length,1);
      assert.equal(note.textContent.includes('No separate collections'),modules.length===0);
      verifyLink(note.querySelector('a'),r[core],game,loader);
    }else{
      assert.equal(note.querySelectorAll('a').length,0);
      assert.match(note.textContent,/Only Complete/);
    }
  }
  if (!r[core]) { stats.completeOnly++; continue; }
  stats.core++;
  const d=show(main,game,loader,'Core'), note=d.querySelector('[data-workshop-choice="'+r[core]+'"]');
  assert(note&&!note.closest('[hidden]'),pair);
  assert.equal(note.closest('[data-record]').id,'file-'+r[core]);
  const links=[...note.querySelectorAll('a')];
  assert.equal(links.length,modules.length+1);
  if(!modules.length) {stats.noAddons++;assert.match(note.textContent,/No separate collections/);}
  for(const [slug,id] of modules){
    assert(plan.workshopPairs[id].includes(r[core]));
    const link=links.find(a=>a.hash==='#file-'+id);
    assert(link && link.pathname==='/projects/'+slug+'/');
    verifyLink(link,id,game,loader);
    stats.modules++;
  }
  verifyLink(links.at(-1),r[full],game,loader);
}
assert.deepEqual([stats.profiles,stats.core,stats.completeOnly,stats.noAddons,stats.modules,stats.links],[24,22,2,2,93,159]);
assert.deepEqual(errors,[]);
for(const w of windows.values()) w.close();
console.log(JSON.stringify(stats));
