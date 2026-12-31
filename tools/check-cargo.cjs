// Read only the bundled, synthetic example. Exercise legacy fields with in-memory records.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const text=n=>fs.readFileSync(path.resolve(__dirname,'..',n),'utf8').replace(/\r\n/g,'\n');
const page=text('cargo/index.html');
assert.match(page,/connect-src 'none'/);
assert.match(page,/default-src 'none'/);
assert.doesNotMatch(page,/<script[^>]+src=|<link rel="stylesheet"/);
assert.match(text('projects/carry-quarry/index.html'),/href="\/cargo\/"/);
assert.match(text('assets/install.js'),/link\(warning,'Find bindles and boats in a backup','\/cargo\/'\)/);
const worker=page.split('id="worker">')[1].split('</script>')[0];
for(const name of ['cargo-nbt.js','cargo-scan.js','cargo-ui.js']){
  const src=text('tools/'+name);
  assert(page.includes(src));
  assert.doesNotMatch(src,/\b(fetch|sendBeacon|XMLHttpRequest|WebSocket|localStorage|indexedDB|innerHTML)\b/);
}
assert(worker.includes(text('tools/cargo-scan.js')));
require('./cargo-nbt.js');require('./cargo-scan.js');
let cases=0;
function check(root,p='level.dat',c={}) {
  const hits=[],issues=[];
  CarryScan.inspect(root,p,c,r=>hits.push(r),m=>issues.push(m));cases++;
  return {hits,issues};
}
const bindle=(items,extra={})=>({id:'carryandquarry:bindle',Count:1,tag:{BlockEntityTag:{Items:items}},...extra});
const stack={id:'minecraft:emerald',Slot:1,Count:23};
const local=(x,v=3700)=>check({Data:{DataVersion:v,Player:{Inventory:[x],Dimension:'minecraft:overworld'}}});
const hold=Array.from({length:28},()=>({id:'minecraft:air',Count:0}));
function boats(x){
  return check({DataVersion:3700,Position:[-13,2],Entities:[{id:'minecraft:oak_boat',...x}]},
   'DIM-1/entities/r.-1.0.mca',{x:-13,z:2});
}
for(const v of [3120,3465,3698,3700]){
  for(let i=0;i<256;i++){
    const slot=i<128?i:i-256;
    const r=local(bindle([{...stack,Slot:slot}]),v);
    assert.deepEqual(r.hits[0].items,['23 × emerald']);
    assert.equal(r.issues.length,Number(i>8));
  }
}
assert(local(bindle([]),3837).issues.length);
assert(local(bindle([stack,stack])).issues.length);
assert(local(bindle([stack],{Count:3})).issues.length);
assert(local(bindle([stack],{components:{}})).issues.length);
assert(local(bindle([{id:'minecraft:air',Count:1}])).issues.length);
assert(local(bindle(null)).issues.length);
assert.equal(local(bindle([])).hits[0].count,0);
assert.equal(local({id:'carryandquarry:other',Count:1}).hits.length,0);
assert.equal(boats({carryandquarry_cargo:hold}).hits.length,0);
assert.equal(boats({Tags:['cq_cargo','cq_barrel']}).hits[0].title,'Barrel hold');
assert.equal(boats({Tags:['cq_sail']}).hits[0].title,'Sail');
assert.equal(boats({carryandquarry_attachment:{id:'minecraft:chest',Count:1}}).issues.length,1);
assert(boats({carryandquarry_cargo:[stack]}).issues.length);
assert(boats({Tags:['cq_barrel']}).issues.length);
const seats=boats({Passengers:[{id:'minecraft:item',Item:bindle([stack])}]});
assert.equal(seats.hits[0].area,'Nether');
assert.match(seats.hits[0].trail,/Passenger 1/);
const root={Data:{DataVersion:3465,Player:{Inventory:[],RootVehicle:{Entity:{id:'minecraft:boat',Tags:['cq_cargo']}}}}};
assert.equal(check(root).hits[0].title,'Chest hold');
const custom=check({DataVersion:3120,xPos:-2,zPos:-3,block_entities:[],entities:[{Item:bindle([stack])}]},
  'dimensions/extra/forest/island/region/r.-1.-1.mca',{x:-2,z:-3});
assert.equal(custom.hits[0].area,'extra/forest/island');
assert.equal(custom.hits[0].loc,'chunk -2, -3');
const demo=JSON.parse(text('tools/cargo-sample.json'));
const files=Object.entries(demo).map(([name,data])=>({path:'Example/'+name,file:new File([Buffer.from(data,'base64')],path.basename(name))}));
assert.throws(()=>CarryScan.select(files.filter(f=>!f.path.endsWith('level.dat'))),/level.dat/);
assert.throws(()=>CarryScan.select([...files,files[0]]),/Duplicate/);
assert.throws(()=>CarryScan.select([...files,{path:'Other/level.dat'}]),/one world/);
(async()=>{
  const read=items=>CarryScan.scan(items,()=>{},CarryNBT.readFile);
  const r=await read(files);
  assert.deepEqual([r.version,r.processed,r.bags,r.loaded,r.boats,r.stacks,r.issues],['1.20.4',4,3,3,1,6,0]);
  assert.equal(r.hits.find(x=>x.kind==='Boat').title,'Barrel hold + red banner');
  assert.match(r.hits.find(x=>x.count===2 && x.kind==='Bindle').trail,/Offhand/);
  assert.equal(r.hits.find(x=>x.items.includes('14 × emerald')).loc,'-21, 71, 50');
  assert.match(r.hits.find(x=>x.items.includes('9 × gold ingot')).trail,/Ender chest 13/);
  // Vanilla chest stacks stay separate from the attached hold and bindle totals.
  const noChest=r.hits.map(({chest,manifest,...other})=>({...other,manifest:manifest.filter(x=>x.store!=='chest')}));
  assert(!JSON.stringify(noChest).includes('coal'));
  const chestLines=r.hits.flatMap(rec=>rec.manifest.filter(x=>x.store==='chest'));
  assert.deepEqual(chestLines,[{id:'minecraft:coal',qty:19,slot:5,store:'chest'}]);
  assert(r.hits.every(rec=>!rec.incomplete && (rec.kind==='Boat'||!rec.manifest.some(x=>x.store==='chest'))));
  assert.equal(r.hits.find(x=>x.kind==='Boat').chest.text,'#5 · 19 × coal');
  assert.deepEqual([r.builtIn,r.chestStacks,r.checkBuiltIn],[1,1,0]);
  assert(!JSON.stringify(r).includes('fixture-only'));
  assert((await read([...files,{path:'Example/archive/level.dat'}])).issues>0);
  assert((await read(files.filter(x=>x.path.endsWith('level.dat')))).issues>0);
  const damaged=await read(files.map(f=>f.path.endsWith('.mca')?{...f,file:new File([new Uint8Array(1)],f.file.name)}:f));
  assert.equal(damaged.issues,2);assert.equal(damaged.bags,2);
  console.log(JSON.stringify({cases,syntheticFiles:files.length,bindles:r.bags,boats:r.boats,stacks:r.stacks,damagedFilesFlagged:damaged.issues}));
})().catch(err=>{console.error(err);process.exitCode=1;});
