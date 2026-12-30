// Release links, version changes, inventory and reusable byproducts.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const api=require('../assets/trip-core.js');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const book=JSON.parse(read('tools/quarry.json'));
for(const recipes of Object.values(book.sets)){
  const g='carryandquarry:glass_shard', r='carryandquarry:oxidizer_reagent';
  for(const [item,block] of [['salt','pink_salt_block'],['limestone_powder','limestone']]) {
    const key=block+'_from_'+item, loose='carryandquarry:'+item;
    assert(!recipes[key]);
    recipes[key]={kind:'crafting_shaped',out:'carryandquarry:'+block,
      slots:[loose,loose,'',loose,loose,'','','',''],yieldCount:1,optional:'Mineral Packing'};
  }
  assert(!recipes.glass_refining);
  recipes.glass_refining={kind:'crafting_shaped',out:'carryandquarry:amorphous_impurity',
    yieldCount:1,optional:'Glass Refining',slots:[g,g,g,g,r,g,g,g,g]};
}
const html=read('quarry/trip/index.html');
const data=JSON.parse(html.split('id="trip-data">')[1].split('</script>')[0]);
const single=JSON.parse(read('quarry/index.html').split('id="q-data">')[1].split('</script>')[0]);
const base='https://mcmods.esmp.app', root='/quarry/trip/';
const cd=item=>'carryandquarry:'+item;
const errors=[];
const report={files:0,recipes:0,kits:0,singleTransfers:0,roundTrips:0,reject:0,maxLink:0};
assert.deepEqual(single,data);
assert.deepEqual(data.sets,book.sets);
assert.equal(data.files.length,40);
assert(read('projects/carry-quarry/index.html').includes('href="'+root+'"'));
const js=read('assets/trip-core.js'),ui=read('assets/trip.js'),recipeJS=read('assets/quarry.js');
function open(query,single=false) {
  const virtualConsole=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
  const w=new JSDOM(single?read('quarry/index.html'):html,{url:base+(single?'/quarry/':root)+query,runScripts:'outside-only',virtualConsole}).window;
  w.eval(read('assets/shard-odds.js'));
  w.eval(read('assets/shard-plan.js'));
  if (single) w.eval(recipeJS);
  else { w.eval(js); w.eval(ui); }
  const $=id=>w.document.getElementById(id);
  const el=sel=>w.document.querySelector(sel);
  function set(input,v,kind='input') {
    input.value=String(v);
    input.dispatchEvent(new w.Event(kind));
  }
  return {w,$,el,set};
}
function round(file,orders,stock) {
  const text=api.encode(file.id,orders,stock);
  const parsed=api.decode(data,new URL(text,base).search);
  assert.deepEqual(parsed,{file,orders,stock,goal:1});
  report.maxLink=Math.max(report.maxLink,text.length);
  report.roundTrips++;
}
for (const f of data.files) {
  const b=data.sets[f.book];
  const all=new Map(Object.keys(b).map(k=>[k,4096]));
  const full=api.plan(b,all);
  round(f,all,new Map([...full.eligible].map(id=>[id,999999])));
  for (const [k,r] of Object.entries(b)) {
    const orders=new Map([[k,17]]);
    const p=api.plan(b,orders);
    assert(p.steps.length);
    round(f,orders,new Map([...p.eligible].map(id=>[id,1])));
    report.recipes++;
  }
  const one=open('?file='+f.id+'&recipe=rope_ladder&amount=17',true);
  const href=one.$('q-trip').getAttribute('href');
  assert.equal(href,api.encode(f.id,new Map([['rope_ladder',17]]),new Map()));
  one.w.close();
  report.singleTransfers++;
  const {$,el,w}=open(new URL(href,base).search);
  assert.equal($('source').href,f.url);
  assert.equal($('details').getAttribute('href'),'/projects/carry-quarry/?q='+f.id+'#file-'+f.id);
  assert.equal($('recipes').getAttribute('href'),'/quarry/?file='+f.id);
  assert.equal(el('#orders input').value,'17');
  assert.equal(el('[data-id="minecraft:stick"] b').textContent,'9');
  assert.match($('extra').textContent,/7 × Rope Ladder/);
  assert.equal($('item').options.length,Object.keys(b).length);
  for (const [i,kit] of [...$('kits').children].entries()) {
    kit.click();
    assert(kit.querySelector('img')?.getAttribute('src').startsWith('data:image/png;base64,'));
    const snapshot=api.decode(data,w.location.search);
    assert.equal(snapshot.file.id,f.id);
    assert.equal(snapshot.orders.size,i===3?4:3);
    const calc=api.plan(b,snapshot.orders);
    assert.deepEqual([...w.document.querySelectorAll('#steps a')].map(a=>new URL(a.href).searchParams.get('recipe')),calc.steps.map(s=>s.key));
    for (const [id,n] of calc.goods) assert.equal(el('[data-id="'+id+'"] b').textContent,String(n));
    if (i===1) {
      assert.equal(calc.recovered.get(cd('slag')),9);
      assert(!calc.goods.has(cd('slag')));
      assert.equal(calc.goods.get(cd('limestone')),8);
      assert.match($('recover').textContent,/9 Slag/);
    }
    if(i===2) assert.equal(calc.goods.get(cd('limestone')),16);
    if(i===3) assert.equal(calc.goods.get(cd('shulker_shavings')),24);
    report.kits++;
  }
  w.close();
  report.files++;
}
assert.equal(report.recipes,3056);
const f=data.files.find(f=>f.id===9856531);
const calc=(orders,inputs={})=>api.plan(data.sets[f.book],new Map(Object.entries(orders)),new Map(Object.entries(inputs).map(([k,n])=>[cd(k),n])));
const shared=calc({limestone_powder:1,steel_ingot:1},{limestone_powder:3});
assert.equal(shared.goods.get(cd('limestone')),1);
assert(!shared.used.has(cd('limestone_powder')) && !shared.spare.has(cd('limestone_powder')));
assert.equal(shared.spare.get(cd('slag')),1);
const together=calc({steel_ingot:1,steel_block:1,slag_block:1},{steel_ingot:6,slag:2});
assert.equal(together.goods.get(cd('slag')),3);
assert.equal(together.recovered.get(cd('slag')),4);
assert(together.steps.findIndex(s=>s.key==='steel_ingot')<together.steps.findIndex(s=>s.key==='slag_block'));
assert.equal(calc({bindle:1,bindle_dyeing:1}).goods.get(cd('bindle')),1);
const both=calc({cracked_limestone_bricks_from_smelting_smooth_limestone_bricks:3,cracked_limestone_bricks_from_smelting_polished_limestone_bricks:1});
assert.equal(both.steps.filter(s=>s.key.startsWith('cracked')).length,2);
assert.equal(calc({amorphous_impurity:100}).steps[0].output,0);
assert.equal(calc({rope_ladder:4097}),null);
for (const q of ['?file=0','?make=steel_block~1','?file=9856531&file=9856531','?file=9856531&have=minecraft:stick~2',
  '?file=9856531&make=rope_ladder~3&have=minecraft:diamond~1','?file=9025143&make=cracked_limestone_bricks_from_smelting_smooth_limestone_bricks~1',
  ...['','__proto__~1','toString~3','constructor~1','<script>~1','rope_ladder~0','rope_ladder~-1','rope_ladder~1.2','rope_ladder~1e3',
  'rope_ladder~4097','rope_ladder~2,rope_ladder~3','rope_ladder~1&make=steel_block~2','rope_ladder~1&have=minecraft:stick~1000000'].map(x=>'?file=9856531&make='+x)]) {
  assert.equal(api.decode(data,q),null,q);
  report.reject++;
}
{
  const {w,$,el,set}=open('?file=9856531&make=steel_block~1,slag_block~1');
  set(el('[data-id="carryandquarry:steel_ingot"] input'),9);
  assert.equal(el('[data-id="carryandquarry:slag"] b').textContent,'9');
  assert($('recover').hidden);
  set(el('[data-id="carryandquarry:slag"] input'),12);
  assert.match($('progress').textContent,/all the ingredients/);
  $('copy').click();
  assert.match($('clip').value,/9 × Slag/);
  $('share').click();
  assert.equal($('clip').value,w.location.href);
  const shared=open(w.location.search);
  assert(shared.$('parts').open);
  assert.equal(shared.el('[data-id="carryandquarry:steel_ingot"] input').value,'9');
  assert.equal(shared.el('[data-id="carryandquarry:slag"] input').value,'12');
  shared.w.close();
  for (const v of ['-2','0.5','9999999']) {
    set(el('[data-id="carryandquarry:slag"] input'),v);
    assert($('copy').disabled && $('share').disabled && !$('problem').hidden);
  }
  $('reset').click(); assert.equal($('copy').disabled,false);
  $('clear').click(); assert($('totals').hidden);
  $('undo').click(); assert.equal($('orders').children.length,2);
  el('#orders button').click(); assert.equal($('orders').children.length,1);
  $('item').value='air_agent_block'; el('#add button').click();
  assert.match($('extra').textContent,/Glass Bottle/);
  w.close();
}
{
  const {w,$,set}=open('?file=9856531&make=cracked_limestone_bricks_from_smelting_smooth_limestone_bricks~1');
  const before=w.location.href;
  set($('file'),'9025143','change');
  assert.equal(w.location.href,before);
  assert.equal($('file').value,'9856531');
  assert.match($('change').textContent,/Remove/);
  w.close();
}
// Pending choices must stay independent of orders and supplies on file changes.
const releases=Object.keys(book.sets).map(key=>data.files.filter(f=>f.book===key));
const cracked='cracked_limestone_bricks_from_smelting_';
report.switchCases=report.unavailable=0;
for (const from of releases) for (const to of releases) {
  const first=from[0],last=to[0],source=book.sets[first.book],target=book.sets[last.book];
  for (const key of ['bundle',cracked+'smooth_limestone_bricks',cracked+'polished_limestone_bricks','ceramic_cream']) {
    if(!source[key])continue;
    const {w,$,el,set}=open('?file='+first.id+'&make=rope_ladder~5&have=minecraft:stick~2');
    const original=w.location.href;
    set($('item'),key,'change');
    set($('amount'),17);
    const label=$('item').selectedOptions[0].textContent;
    set($('file'),last.id,'change');
    const btn=el('#add button');
    assert.equal($('amount').value,'17');
    const shared=api.decode(data,w.location.search);
    assert.equal(shared.file.id,last.id);
    assert.deepEqual([...shared.orders],[['rope_ladder',5]]);
    assert.deepEqual([...shared.stock],[['minecraft:stick',2]]);
    if (target[key]) {
      assert.equal($('item').value,key);
      assert(!btn.disabled && $('pick-error').hidden);
      btn.click();
      assert.equal(api.decode(data,w.location.search).orders.get(key),17);
      assert.equal(el('[data-id="minecraft:stick"] input').value,'2');
    } else {
      report.unavailable+=from.length*to.length;
      const before=w.location.href;
      assert.equal($('item').value,'');
      assert($('item').selectedOptions[0].disabled && btn.disabled);
      assert.match($('item').getAttribute('aria-describedby'),/pick-error/);
      assert(!$('pick-error').hidden && $('pick-error').textContent.includes(label));
      assert($('pick-error').textContent.includes('#'+last.id));
      set($('amount'),18);
      assert(!$('pick-error').hidden);
      btn.click();
      $('add').dispatchEvent(new w.Event('submit',{cancelable:true}));
      assert.equal(w.location.href,before);
      assert.equal($('orders').children.length,1);
      $('undo').click();
      assert.equal(w.location.href,original);
      assert.equal($('item').value,key);
      assert.equal($('amount').value,'17');
      assert(!btn.disabled && $('pick-error').hidden);
      set($('file'),last.id,'change');
      set($('file'),first.id,'change');
      assert.equal($('item').value,key);
      set($('file'),last.id,'change');
      set($('item'),'diamond_chisel','change');
      assert(!btn.disabled && $('pick-error').hidden);
      assert(!$('item').hasAttribute('aria-describedby'));
      btn.click();
      assert.equal(api.decode(data,w.location.search).orders.get('diamond_chisel'),17);
      assert.equal(api.decode(data,w.location.search).orders.get('rope_ladder'),5);
    }
    report.switchCases++;
    w.close();
  }
}
assert.equal(report.switchCases,75);
assert.equal(report.unavailable,474);
assert.deepEqual(errors,[]);
console.log(JSON.stringify(report));
