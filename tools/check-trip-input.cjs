// Exercise the rendered trip form with local data and no network requests.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const errors=[];
const virtualConsole=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const w=new JSDOM(read('quarry/trip/index.html'),{
  url:'https://mcmods.esmp.app/quarry/trip/',runScripts:'outside-only',virtualConsole
}).window;
const d=w.document,$=id=>d.getElementById(id),el=sel=>d.querySelector(sel);
const data=JSON.parse($('trip-data').textContent);
w.eval(read('assets/shard-odds.js'));
w.eval(read('assets/shard-plan.js'));
w.eval(read('assets/trip-core.js'));
w.eval(read('assets/trip.js'));
const snapshot=()=>w.QuarryTrip.decode(data,w.location.search);
function set(field,value,type='input') {
  field.value=String(value);
  field.dispatchEvent(new w.Event(type));
}
const order=key=>el('#orders [data-key="'+key+'"]');
const remove=key=>order(key).parentNode.querySelector('button').click();
const add=()=>el('#add button').click();
let blocked=0;
function staysInvalid(field,action) {
  const before=w.location.href,raw=field.value,file=$('file').value;
  action();
  assert(field.isConnected && field.value===raw);
  assert(d.activeElement===field);
  assert.equal($('file').value,file);
  assert.equal(w.location.href,before);
  assert(!$('problem').hidden && $('problem').textContent.includes(field.getAttribute('aria-label')));
  assert($('copy').disabled && $('share').disabled && $('method').hidden);
  blocked++;
}

// Keep the full bad edit, even though its prefix could have been a valid order.
const ladders=order('rope_ladder');
for (const n of [5,50,500,5000]) set(ladders,n);
set($('item'),'steel_block','change');
set($('amount'),2);
const changeFile=()=>set($('file'),10265204,'change');
for (const action of [add,()=>remove('diamond_chisel'),changeFile,()=>$('reset').click(),
  ()=>$('kits').children[1].click(),()=>$('undo').click()]) staysInvalid(ladders,action);
assert(!order('steel_block'));
assert.equal($('amount').value,'2');
set(ladders,4096);
add();
assert.equal(snapshot().orders.get('rope_ladder'),4096);
assert.equal(snapshot().orders.get('steel_block'),2);
assert.equal(el('[data-id="minecraft:string"] b').textContent,'1572');
assert(!$('copy').disabled && !$('share').disabled);

// A hidden part count must be revealed before focus can move to it.
const part=el('[data-id="carryandquarry:steel_ingot"] input');
$('parts').open=true;
set(part,18);
set(part,1000000);
$('parts').open=false;
staysInvalid(part,changeFile);
assert($('parts').open);
staysInvalid(part,add);
staysInvalid(part,()=>remove('steel_block'));
$('reset').click();
assert.equal(snapshot().stock.size,0);
assert.equal(snapshot().orders.get('steel_block'),2);
assert(!$('copy').disabled && $('problem').hidden);

// Removing a bad row may discard that row alone. Reset only discards supplies.
const sticks=el('[data-id="minecraft:stick"] input'),diamond=order('diamond_chisel');
set(sticks,'-1');
set(diamond,'');
staysInvalid(sticks,()=>remove('diamond_chisel'));
staysInvalid(diamond,()=>$('reset').click());
set(sticks,2);
remove('diamond_chisel');
assert(!order('diamond_chisel') && $('problem').hidden);
assert.equal(snapshot().stock.get('minecraft:stick'),2);
set(order('steel_block'),1.5);
$('clear').click();
assert.equal(snapshot().orders.size,0);
assert($('problem').hidden);

// Verify both the visible and exported guide URL, including older releases.
$('kits').children[0].click();
assert.equal(data.files.length,40);
for (const f of data.files) {
  set($('file'),f.id,'change');
  const guide='https://wiki.mcmods.esmp.app/mods/carry-quarry/?mc='+f.game+'&loader='+f.loader+'&file='+f.id+'#plan-your-descent';
  assert.equal(el('#tips a').href,guide);
  $('copy').click();
  assert($('clip').value.includes(guide));
}
$('undo').click();
assert.equal(new URL(el('#tips a').href).searchParams.get('file'),String(snapshot().file.id));
assert.deepEqual(errors,[]);
w.close();
console.log(JSON.stringify({blocked,guideLinks:data.files.length,packingLists:data.files.length}));
