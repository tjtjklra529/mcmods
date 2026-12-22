// Exercise rendered IDEAS links, the recipe comparer and the player checklist offline.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const home = 'https://mcmods.esmp.app', wiki = 'https://wiki.mcmods.esmp.app/mods/ideas-workshop/';
const html = read('ideas/index.html'), script = read('assets/ideas.js');
const raw = read('assets/ideas-book.json'), book = JSON.parse(raw);
const info = JSON.parse(html.split('id="i-data">')[1].split('</script>')[0]);
const project = JSON.parse(read('catalog.json')).projects.find(p=>p.id===1699936);
const install = read('install/index.html');
const plans = JSON.parse(install.split('id="plan-data">')[1].split('</script>')[0]);
const files = project.files.filter(f=>f.role==='Primary');
const source = '/assets/ideas-book.json?v='+createHash('sha256').update(raw).digest('hex').slice(0,12);
assert.equal(info.source,source);
const totals = {files:0, blocked:0, guides:0, plans:0, exports:0, filters:0, invalid:0, copies:0, sessions:0};
const routes = {checked:0, linked:0, unavailable:0, ladders:0, reopened:0};
const ladder = 'moreladders:waxed_oxidized_copper_ladder';
const errors = [];
const consoleEvents = new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const settle = () => new Promise(resolve=>setImmediate(resolve));
function open(text,url) {
  return new JSDOM(text,{url:home+url,runScripts:'outside-only',virtualConsole:consoleEvents}).window;
}
const anchors = node => [...node.querySelectorAll('a')].map(a=>a.href);
const query = w => Object.fromEntries(new URL(w.location.href).searchParams);
async function visit(search='', mode='normal') {
  totals.sessions++;
  const w = open(html,'/ideas/'+search);
  const $ = id=>w.document.getElementById('i-'+id);
  const requests = [];
  w.fetch = async url=>{
    requests.push(url);
    return {ok:mode!=='failure',json:async()=>mode==='stale'?{files:{}}:book};
  };
  w.eval(script);
  await settle();
  assert.deepEqual(requests,[source]);
  assert.ok($('loading').hidden);
  assert.deepEqual(errors,[]);
  function set(id,value) {
    const field=$(id);
    field.value=String(value);
    field.dispatchEvent(new w.Event(field.tagName==='SELECT'?'change':'input',{bubbles:true}));
  }
  function select(key) {
    set('find',key);
    assert.equal($('key').textContent,key);
    assert.equal(query(w).recipe,key);
  }
  const cards = ()=>[...$('cards').children];
  const qty = (n,token)=>cards()[n].querySelector('li[title="'+token+'"] strong')?.textContent;
  return {w,$,set,select,cards,qty};
}
async function releases() {
  const page = open(read('projects/ideas-workshop/index.html'),'/projects/ideas-workshop/');
  const doc = page.document;
  assert.equal(doc.querySelectorAll('a[data-ideas-recipe]').length,47);
  const {w,$,set,cards,qty} = await visit('?file=9859202&recipe='+ladder+'&crafts=4');
  assert.equal($('first').options.length,47);
  assert.equal($('second').options.length,48);
  for (const f of files) {
    const id=String(f.id), entry=info.files.find(r=>r.id===f.id);
    const card=doc.getElementById('file-'+id);
    const links=card.querySelectorAll('a[data-ideas-recipe]');
    assert.equal(links.length,1,id);
    assert.equal(links[0].dataset.ideasRecipe,id);
    assert.equal(links[0].href,home+'/ideas/?file='+id);
    assert.equal(f.filename,entry.name);
    assert.equal(f.pageUrl,entry.url);
    assert.equal(f.channel,entry.channel);
    assert.equal(entry.sha256,book.files[id].sha256);
    set('first',id);
    assert.equal(query(w).file,id);
    assert.ok(!query(w).with && $('swap').disabled);
    assert.equal(cards().length,1);
    assert.equal(cards()[0].dataset.file,id);
    assert.equal(query(w).recipe,ladder);
    assert.equal(qty(0,ladder),'1 ×');
    assert.equal(qty(0,'minecraft:honeycomb'),'4 ×');
    assert.match(cards()[0].textContent,/No new ladders.*Reuse one ladder for all 4 crafts/);
    assert.ok(!anchors(cards()[0]).some(url=>url.includes('make=')));
    routes.ladders++;
    const destinations=new Set(anchors($('where')));
    for (const other of info.files) {
      const url=home+'/ideas/?'+new URLSearchParams({file:id,with:other.id,recipe:ladder,crafts:4});
      if (other.id===f.id || other.blocked) {
        assert.ok(!destinations.has(url));
        routes.unavailable++;
      } else {
        assert.ok(destinations.delete(url),url);
        routes.linked++;
      }
      routes.checked++;
    }
    assert.equal(destinations.size,0);
    assert.ok(!$('main').hidden && $('error').hidden);
    assert.ok($('notices').textContent.includes(f.filename));
    assert.equal($('count').textContent,book.sets[book.files[id].set].length.toLocaleString('en')+' recipes');
    const urls=anchors($('notices'));
    assert.ok(urls.includes(home+'/projects/ideas-workshop/#file-'+id));
    assert.equal(urls.includes(f.pageUrl),!entry.blocked);
    assert.equal(entry.blocked,[9030711,9039426].includes(f.id));
    if(entry.blocked) {
      assert.match($('notices').querySelector('.i-risk').textContent,/startup.*9858587/);
      totals.blocked++;
    }
    const current=plans.rows[entry.game+'|Fabric']['ideas-workshop'];
    assert.equal(entry.latest,current);
    assert.equal(!entry.older,current===f.id);
    if(entry.older) {
      assert.ok(urls.includes(home+'/projects/ideas-workshop/#file-'+current));
      assert.ok(!anchors($('cards')).some(u=>u.startsWith(wiki)));
    } else {
      assert.ok(urls.includes(wiki+'?mc='+entry.mc+'#recipe-finder'));
      totals.guides++;
    }
    assert.equal(urls.includes(wiki+'#colored-water-names'),Boolean(entry.waterPack));
    totals.files++;
  }
  w.close();page.close();
}
async function interactive() {
  const {w,$,set,select,cards,qty}=await visit();
  assert.deepEqual(query(w),{file:'9859202',with:'9858754',recipe:'ideas:dye_vial'});
  assert.match($('hint').textContent,/A uses 1 × Iron Nugget.*B uses 1 × Copper Nugget/);
  assert.equal($('cards').querySelectorAll('li.i-difference').length,2);
  assert.ok($('second').querySelector('option[value="9859202"]').disabled);
  assert.equal($('results').querySelector('[aria-pressed=true]').dataset.id,'ideas:dye_vial');
  assert.equal(cards()[0].querySelectorAll('.i-board>div').length,9);
  assert.match(cards()[0].querySelector('.i-board').getAttribute('aria-label'),/Iron Nugget/);
  for (const bad of [0,1.5,-1,1000,'']) {
    set('crafts',bad);
    assert.equal(cards().length,0);
    assert.ok($('copy').disabled);
    assert.match($('hint').textContent,/whole number/);
  }
  set('crafts',3);
  assert.equal(qty(0,'minecraft:iron_nugget'),'3 ×');
  assert.equal(qty(1,'minecraft:copper_nugget'),'3 ×');
  assert.equal(qty(1,'minecraft:glass_pane'),'9 ×');
  assert.match(cards()[0].querySelector('.i-count').textContent,/^12 ×/);
  assert.ok(anchors(cards()[0]).includes(wiki+'?mc=1.21.1&make=ideas%3Adye_vial%7E12#materials-list'));
  $('swap').click();
  assert.deepEqual(query(w),{file:'9858754',with:'9859202',recipe:'ideas:dye_vial',crafts:'3'});
  assert.equal(qty(1,'minecraft:iron_nugget'),'3 ×');
  $('copy').click();await settle();
  assert.equal($('link').value,w.location.href);
  assert.ok(!$('link').hidden && $('link').selectionEnd===$('link').value.length);
  totals.copies++;
  const replay=await visit(w.location.search);
  assert.equal(replay.$('cards').textContent,$('cards').textContent);
  replay.w.close();
  let copied;
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async url=>{copied=url;}}});
  set('crafts',999);
  assert.ok($('link').hidden && !$('copy').disabled);
  assert.ok(!anchors(cards()[0]).some(u=>u.includes('make=')));
  $('copy').click();await settle();
  assert.equal(copied,w.location.href);
  assert.match($('feedback').textContent,/copied/);
  totals.copies++;
  for(const [kind,count] of Object.entries({left:188,right:9,changed:37,same:1833,all:2067})) {
    const b=$('summary').querySelector('[data-kind="'+kind+'"]');
    assert.equal(b.querySelector('span').textContent,count.toLocaleString('en'));
    b.click();
    assert.equal(b.getAttribute('aria-pressed'),'true');
    assert.equal($('count').textContent,count.toLocaleString('en')+' recipes');
    assert.ok([...$('results').querySelectorAll('[data-id]')].every(n=>kind==='all'||n.dataset.kind===kind));
    totals.filters++;
  }
  $('results').querySelector('.i-more').click();
  assert.equal($('results').querySelectorAll('[data-id]').length,90);
  const picked=$('results').children[61];picked.click();
  assert.equal(query(w).recipe,picked.dataset.id);
  $('shortcuts').firstElementChild.click();
  assert.equal(query(w).recipe,'ideas:builders_wand');
  set('crafts',2);
  select('ideas:colored_water');
  assert.ok($('times').hidden && !query(w).crafts);
  assert.match(cards()[0].textContent,/Variable output.*loose dye.*Ink Sac.*bundle/);
  assert.ok(!cards()[1].textContent.includes('bundle or harness'));
  select('ideas:qol_ink_sac');
  assert.ok(!$('times').hidden && !cards()[0].querySelector('.i-board'));
  assert.equal(qty(0,'minecraft:water_bucket'),'2 ×');
  assert.match(cards()[0].textContent,/Shapeless crafting.*Black Water/);
  select('ideas:woodland_explorer_map_cloning');
  assert.ok($('times').hidden);
  assert.ok(cards().every(n=>n.textContent.includes('empty maps')));
  select('ideas:carry_quarry_peach_bindle');
  assert.match(cards()[0].textContent,/Requires Carry & Quarry.*peach dye/);
  select('ideas:woodcutting/acacia_chest_from_acacia_planks_woodcutting');
  assert.equal(qty(0,'minecraft:acacia_planks'),'16 ×');
  select('ideas:ashenbell_torch_from_powder');
  assert.equal(qty(0,'minecraft:charcoal|minecraft:coal'),'2 ×');
  assert.match(cards()[0].textContent,/Charcoal or Coal/);
  select(ladder);
  for (const i of [0,1]) {
    assert.match(cards()[i].textContent,/No new ladders.*one honeycomb.*Reuse one ladder for all 2 crafts/);
    assert.equal(qty(i,ladder),'1 ×');
    assert.equal(qty(i,'minecraft:honeycomb'),'2 ×');
    assert.ok(!anchors(cards()[i]).some(url=>url.includes('make=')));
  }
  select('moredyes:maroon_shulker_box');
  assert.match(cards()[0].textContent,/vanilla dyes on placed shulker boxes/);
  set('second',9858587);
  select('ideas:black_concrete_slab');
  assert.match($('hint').textContent,/Same recipe.*matching outputs differ/);
  assert.match(cards()[0].textContent,/Also matches/);
  select('ideas_farmhand:row_planter');
  assert.match(cards()[0].textContent,/Recipe absent.*Only the Snapshot 6/);
  assert.match(cards()[1].textContent,/Farmhand/);
  assert.match($('where').textContent,/3 of 47/);
  assert.ok(!anchors($('where')).some(s=>s.includes('9030711')||s.includes('9039426')));
  set('second','');
  set('find','row planter');
  assert.equal($('count').textContent,'0 recipes');
  const related=$('where').querySelector('a');
  assert.ok(related);
  assert.deepEqual(Object.fromEntries(new URL(related.href).searchParams),
    {file:'9858754',with:'9858587',recipe:'ideas_farmhand:row_planter',crafts:'2'});
  set('find','<img src=x onerror=alert()>nothing');
  assert.ok($('copy').disabled && !$('where').querySelector('img') && !cards().length);
  set('first',9030711);set('second',9858587);
  select('moredyes:maroon_shulker_box');
  assert.match($('hint').textContent,/Shulker Box.*#minecraft:shulker_boxes.*supplying mod differs/);
  assert.match(cards()[0].textContent,/Empty the box first/);
  assert.match(cards()[1].textContent,/matching item for each # group/);
  set('first',9858587);
  assert.equal($('second').value,'');
  assert.ok($('swap').disabled);
  w.close();
}
async function batchNavigation() {
  const vial='ideas:dye_vial', planter='ideas_farmhand:row_planter';
  const {w,$,set,select,cards}=await visit('?file=9859202&with=9858754&recipe='+vial+'&crafts=2');
  const follow=async target=>{
    const link=anchors($('where')).map(url=>new URL(url)).find(url=>url.searchParams.get('with')===target);
    assert.ok(link);
    const next=await visit(link.search);
    assert.equal(next.w.location.href,link.href);
    routes.reopened++;
    return next;
  };
  const same=await follow('9858754');
  assert.equal(same.qty(0,'minecraft:iron_nugget'),'2 ×');
  assert.equal(same.qty(1,'minecraft:copper_nugget'),'2 ×');
  for(const card of same.cards()) assert.match(card.querySelector('.i-count').textContent,/^8 ×/);
  same.w.close();
  set('crafts',999);
  const other=await follow('9858587');
  assert.equal(other.qty(1,'minecraft:glass_pane'),'2,997 ×');
  other.w.close();
  for(const bad of [0,1,1.5,1000,'']) {
    set('crafts',bad);
    assert.ok(!anchors($('where')).some(url=>url.includes('crafts=')));
  }
  set('crafts',5);
  select('ideas:colored_water');
  assert.ok(!anchors($('where')).some(url=>url.includes('crafts=')));
  set('second',9858587);
  select(planter);
  set('second','');
  assert.deepEqual(query(w),{file:'9859202',recipe:planter,crafts:'5'});
  assert.match(cards()[0].textContent,/Recipe absent/);
  assert.ok($('where').querySelector('details').open);
  const absent=await visit(w.location.search);
  assert.equal(absent.w.location.href,w.location.href);
  assert.match(absent.$('hint').textContent,/missing/);
  absent.w.close();
  const found=await follow('9858587');
  assert.equal(found.$('key').textContent,planter);
  assert.match(found.cards()[1].textContent,/Farmhand/);
  assert.equal(query(found.w).crafts,'5');
  found.w.close();
  set('first',9858587);
  assert.equal($('key').textContent,planter);
  assert.match(cards()[0].textContent,/Farmhand/);
  set('first',10010255);
  set('second',10018497);
  select('ideas:empty_glowstick_to_plastic_pellets');
  assert.match($('hint').textContent,/Both files use a furnace/);
  assert.doesNotMatch($('hint').textContent,/Furnace → Furnace/);
  w.close();
}
async function invalid() {
  for (const q of ['?file=1','?with=10018638','?file=9858754&file=9859202',
      '?crafts=1&crafts=2','?recipe=x&recipe=y','?with=9859202&with=9859202']) {
    const {w,$}=await visit(q);
    assert.ok($('main').hidden && !$('error').hidden);
    assert.equal($('error').querySelector('a').href,home+'/ideas/');
    w.close();totals.invalid++;
  }
  for(const mode of ['failure','stale']) {
    const {w,$}=await visit('',mode);
    assert.ok($('main').hidden && !$('error').hidden);
    assert.match($('error').textContent,/could not be loaded/);
    w.close();totals.invalid++;
  }
  const {w,$}=await visit('?file=9858754&recipe=ideas%3Aunknown');
  assert.ok(!$('main').hidden && !$('error').hidden);
  assert.match($('error').textContent,/missing/);
  w.close();totals.invalid++;
}
async function exportsForPlayers() {
  for (const [pair,mods] of Object.entries(plans.rows)) {
    const id=mods['ideas-workshop'];
    if(!id)continue;
    const [game,loader]=pair.split('|');
    const url='/install/?'+new URLSearchParams({game,loader,mods:'ideas-workshop'});
    const win=open(install,url), $=i=>win.document.getElementById(i);
    Object.assign(win,{File,Blob,TextDecoder,DecompressionStream});
    win.eval(read('assets/profile-archive.js'));win.eval(read('assets/install.js'));
    const target=home+'/ideas/?file='+id;
    assert.deepEqual(anchors($('required')).filter(u=>u.startsWith(home+'/ideas/')),[target]);
    totals.plans++;
    $('copy-list').click();await settle();
    const lines=$('copy-fallback').value.split('\n');
    assert.deepEqual(lines.filter(l=>l.includes('/ideas/?file=')),['IDEAS Workshop recipes · '+target]);
    $('host').click();
    assert.ok(!anchors($('required')).includes(target));
    $('copy-list').click();await settle();
    assert.ok(!$('copy-fallback').value.includes('/ideas/?file='));
    totals.exports+=2;
    win.close();
  }
}
(async()=>{
  await interactive();
  await batchNavigation();
  await invalid();
  await releases();
  await exportsForPlayers();
  assert.deepEqual(routes,{checked:2209,linked:2070,unavailable:139,ladders:47,reopened:3});
  console.log(JSON.stringify(routes));
  assert.deepEqual(errors,[]);
  assert.equal(totals.files,47);assert.equal(totals.guides,14);
  assert.equal(totals.plans,14);assert.equal(totals.blocked,2);
  console.log(JSON.stringify(totals));
})().catch(error=>{console.error(error);process.exitCode=1;});
