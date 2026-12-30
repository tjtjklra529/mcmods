// Run node tools/check-ladder-guide.cjs with jsdom after generating the two public pages.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const book=read('quarry/index.html'),list=read('quarry/trip/index.html');
const base='https://mcmods.esmp.app';
const files=JSON.parse(book.split('id="q-data">')[1].split('</script>')[0]);
const faq=read('assets/quarry.js'),engine=read('assets/trip-core.js'),ui=read('assets/trip.js');
const errors=[];
function visit(page,url,scripts) {
  const virtualConsole=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
  const {window:w}=new JSDOM(page,{url,runScripts:'outside-only',virtualConsole});
  let text;
  w.navigator.clipboard={async writeText(value){text=value;}};
  w.eval(read('assets/shard-odds.js'));
  w.eval(read('assets/shard-plan.js'));
  for(const s of scripts) w.eval(s);
  function set(el,v,event='change'){
    el.value=String(v);
    el.dispatchEvent(new w.Event(event));
  }
  return {w,$:k=>w.document.getElementById(k),copy:el=>{el.click();return text;},set};
}
assert.equal(files.files.length,40);
const games=new Set(),books=new Set(),releases=new Set();
for (const f of files.files) {
  const guide='https://wiki.mcmods.esmp.app/mods/carry-quarry/?mc='+f.game+'&loader='+f.loader+'&file='+f.id+'#plan-your-descent';
  const {w,$,copy,set}=visit(book,base+'/quarry/?file='+f.id+'&recipe=rope_ladder&amount=17',[faq]);
  games.add(f.game);books.add(f.book);releases.add(f.id);
  const r=files.sets[f.book].rope_ladder;
  assert.equal(r.kind,'crafting_shapeless');
  assert.equal(r.yieldCount,8);
  assert.deepEqual([...r.slots].sort(),['minecraft:stick','minecraft:stick','minecraft:stick','minecraft:string','minecraft:string','minecraft:string']);
  const layout=[...$('q-diagram').children].map(el=>el.title||'');
  assert.deepEqual(layout,['String','Stick','','String','Stick','','String','Stick','']);
  assert.deepEqual(layout.filter(Boolean).sort(),['Stick','Stick','Stick','String','String','String']);
  assert.equal($('q-guide').href,guide);
  assert.equal($('q-result').textContent,'Makes 24 in 3 batches · 7 extra');
  assert.match($('q-note').textContent,/shapeless/);
  const fix=guide.replace('#plan-your-descent','&grid=ST-ST-ST-&ladders=17&bows=0#rope-ladder-fix');
  assert.equal($('q-note').querySelector('a').href,fix);
  const copied=copy($('q-copy'));
  assert(copied.includes(fix));
  for (const n of [1,8,33,4096]) {
    set($('q-amount'),n,'input');
    const changed=fix.replace('ladders=17','ladders='+n);
    assert.equal($('q-note').querySelector('a').href,changed);
    assert(copy($('q-copy')).includes(changed));
  }
  set($('q-amount'),0,'input');
  assert($('q-copy').disabled && !$('q-note').querySelector('a'));
  set($('q-amount'),17,'input');
  for(const text of [guide,'9 × String','9 × Stick','one column','three sticks','bow pattern','eight Rope Ladders']) assert(copied.includes(text),text);
  const url=$('q-trip').href;
  set($('q-item'),'steel_block');
  assert.match($('q-waste').textContent,/153 × Slag/);
  assert(!copy($('q-copy')).includes('bow pattern'));
  assert(!copy($('q-copy')).includes(fix));
  assert(!$('q-note').querySelector('a'));
  set($('q-amount'),1,'input');
  set($('q-item'),'stainless_steel_block');
  assert.match(copy($('q-copy')),/9 × Slag/);
  set($('q-item'),'air_agent_block');
  assert.match(copy($('q-copy')),/1 × Glass Bottle/);
  set($('q-item'),'sediment_sieve');
  assert($('q-waste').hidden);
  assert(!copy($('q-copy')).includes('Glass Bottle'));
  assert.notEqual($('q-guide').href,guide);
  w.close();
  const trip=visit(list,url,[engine,ui]);
  assert.equal(trip.$('file').value,String(f.id));
  assert.equal(trip.$('tips').querySelector('a').href,guide);
  const detail=trip.copy(trip.$('copy'));
  assert(detail.includes(fix));
  assert.equal(trip.$('tips').querySelector('a[href$="#rope-ladder-fix"]').href,fix);
  for(const text of ['9 × String','9 × Stick','7 × Rope Ladder','bow pattern',guide]) assert(detail.includes(text),text);
  trip.$('kits').children[0].click();
  assert.match(trip.$('tips').textContent,/three sticks/);
  trip.$('kits').children[1].click();
  assert(!trip.copy(trip.$('copy')).includes('bow pattern'));
  assert(!trip.$('tips').querySelector('a'));
  trip.set(trip.$('orders').querySelector('input[data-key="stainless_steel_block"]'),456,'input');
  const steel=trip.$('steps').querySelector('a[href*="recipe=steel_ingot"]');
  assert.equal(steel.textContent,'View one batch');
  assert.match(steel.parentElement.textContent,/4104 × Steel Ingot/);
  assert.match(steel.getAttribute('aria-label'),/4104 × Steel Ingot/);
  assert.equal(new URL(steel.href).searchParams.get('amount'),'1');
  trip.w.close();
}
assert.deepEqual(errors,[]);
assert.equal(games.size,14);
assert.equal(books.size,5);
assert.equal(releases.size,40);
console.log('Verified 40 released files, 14 game versions, five recipe sets, ladder diagrams, bow guidance, copied lists, byproducts and large batches.');
