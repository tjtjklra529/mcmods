// Run node tools/check-shard-odds.cjs after building. Needs jsdom, no network.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const read=n=>fs.readFileSync(path.resolve(__dirname,'..',n),'utf8');
const odds=require('../assets/shard-odds.js'),trip=require('../assets/trip-core.js'),recipe=require('../assets/quarry.js');
const key='amorphous_impurity',origin='https://mcmods.esmp.app';
const html=read('quarry/index.html'),packing=read('quarry/trip/index.html');
const data=JSON.parse(html.split('id="q-data">')[1].split('</script>')[0]);
const errors=[],consoleLog=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
function visit(query,isTrip=false) {
  const page=isTrip?packing:html;
  const w=new JSDOM(page,{url:origin+'/quarry/'+(isTrip?'trip/':'')+query,runScripts:'outside-only',virtualConsole:consoleLog}).window;
  for (const script of w.document.querySelectorAll('script[src]')) {
    const name=new URL(script.src).pathname.slice(1);
    if (/^assets\/(quarry|trip|trip-core|shard-plan|shard-odds)\.js$/.test(name)) w.eval(read(name));
  }
  return {w,$:id=>w.document.getElementById(id)};
}
assert.equal(odds.chance(1,2),0);
assert.equal(odds.chance(0,1),0);
assert.equal(odds.chance(1,1),.001);
assert(Math.abs(odds.chance(1000,1)-(1-.999**1000))<1e-14);
assert(Math.abs(odds.chance(1000,2)-(1-.999**1000-.999**999))<1e-14);
for (const [g,ns] of [[1,[693,2302,2995,4603]],[2,[1679,3889,4742,6636]],[64,[63667,74437,77696,84057]]]) {
  const levels=[50,90,95,99];
  assert.deepEqual(levels.map(v=>odds.required(g,v)),ns);
}
let boundaries=0,transfers=0;
for (let g=1;g<=64;g++) {
  for (const v of [50,90,95,99]) {
    const n=odds.required(g,v);
    assert(n<=trip.limit(key) && odds.chance(n-1,g)<v/100 && odds.chance(n,g)>=v/100);
    boundaries++;
  }
}
for (const file of data.files) {
  const book=data.sets[file.book];
  assert.equal(book[key].kind,'chance');
  const orders=new Map([[key,100000],['steel_ingot',2]]);
  const stock=new Map([['carryandquarry:glass_shard',83]]);
  const snapshot=trip.decode(data,new URL(trip.encode(file.id,orders,stock,64),origin).search);
  assert.deepEqual(snapshot,{file,orders,stock,goal:64});
  const result=trip.plan(book,orders,stock);
  assert.equal(result.goods.get('carryandquarry:glass_shard'),99919);
  assert.equal(result.steps.find(s=>s.key===key).output,0);
  assert(!result.spare.has('carryandquarry:amorphous_impurity'));
  assert.equal(recipe.plan(book,key,100000).rounds,100000);
  assert.equal(recipe.plan(book,key,100001),null);
  assert.equal(trip.plan(book,new Map([[key,100001]])),null);
  assert.equal(recipe.plan(book,'bindle',4097),null);
  assert.equal(trip.plan(book,new Map([['bindle',4097]])),null);
  transfers++;
}
for (const bad of ['0','00','1.0','65','-1','1e1','%202','%2B1','','1&goal=2']) {
  const {w,$}=visit('?file=9856531&recipe='+key+'&amount=1000&goal='+bad);
  assert($('q-recipe').hidden && !$('q-error').hidden && !$('q-trip').hasAttribute('href'));
  assert.equal(trip.decode(data,'?file=9856531&make='+key+'~1000&goal='+bad),null);
  w.close();
}
assert.equal(trip.decode(data,'?file=9856531&make=bindle~1&goal=2'),null);
{
  const {w,$}=visit('?file=9856531&recipe=steel_ingot');
  assert.equal(new URL($('q-odds-link').href).search,'?file=9856531&recipe='+key+'&amount=1000');
  w.close();
}
{
  const {w,$}=visit('?file=9856531&recipe='+key+'&amount=1&goal=2');
  const set=n=>{ $('q-amount').value=n; $('q-amount').dispatchEvent(new w.Event('input')); };
  assert.equal($('shard-rate').textContent,'0%');
  set(2);assert.equal($('shard-rate').textContent,'<0.01%');
  set(100000);assert.equal($('shard-rate').textContent,'>99.99%');
  set(100001);assert($('shard-plan').hidden && $('q-share').disabled);
  set(1000);assert.equal($('shard-rate').textContent,'26.42%');
  $('shard-90').click();
  assert.equal($('q-amount').value,'3889');
  assert.equal(new URL($('q-trip').href).searchParams.get('goal'),'2');
  w.close();
}
assert.deepEqual(errors,[]);
assert.equal(transfers,40);
console.log(JSON.stringify({boundaries,transfers,invalidTargets:10,errors}));
