// Entirely synthetic. Exercise the binary decoder, scan totals and generated offline page.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require(process.env.MCMODS_JSDOM || 'jsdom');
require('./cargo-nbt.js'); require('./cargo-scan.js');
const id='carryandquarry:bindle',item={Slot:7,Count:12,id:'minecraft:diamond'};
const bag=(tag,extra={})=>({id,Count:1,...(tag===undefined?{}:{tag}),...extra});
const native=(Items,extra={})=>bag({BlockEntityTag:{Items},...extra});
const empty=[bag(),bag({}),bag({BlockEntityTag:{}}),native([]),native([],{carryandquarry_color:3}),
  bag({carryandquarry_color:0,carryandquarry_upgraded:1}),bag({display:{Name:'Tools'}})];
const loaded=[native([item]),native([{...item,Slot:0},item]),native([{...item,Slot:-1}])];
const review=[native([item],{Items:[{...item,id:'minecraft:coal'}]}),bag({Items:[item]}),
  native([],{Items:[item]}),bag({Items:'bad'}),bag({BlockEntityTag:{LootTable:'fixture:pending'}}),
  bag({BlockEntityTag:{Items:[],LootTableSeed:0}}),native([item],{LootTable:'fixture:pending'}),
  bag(null),bag({BlockEntityTag:[]}),native(''),native([item,item]),native([{...item,Slot:200}]),
  native([{}]),native([{...item,tag:'bad'}]),bag({}, {components:{}}),bag({}, {Items:[item]}),
  native([{...item,Count:0}]),native([{...item,Slot:undefined}]),bag({Items:[]}),native([item],{Items:[]})];
const roots=Inventory=>({Data:{DataVersion:3700,Player:{Inventory}}});
let cases=0;
for(const v of [3120,3465,3698,3700]){
  for(const [group,expected] of [[empty,false],[loaded,false],[review,true]]) for(const x of group){
    const root=roots([x]);root.Data.DataVersion=v;
    const hits=[],issues=[];
    CarryScan.inspect(root,'level.dat',{},r=>hits.push(r),m=>issues.push(m));
    assert.equal(hits.length,1);assert.equal(hits[0].review,expected,JSON.stringify(x));
    if(expected) assert(issues.length);
    if(group===empty) assert(!issues.length && !hits[0].count);
    if(group===loaded) assert(hits[0].count);
    cases++;
  }
}
// Real NBT bytes distinguish [] encoded as an empty list, byte, int or long array.
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));
const name=s=>bytes(0,Buffer.byteLength(s),Buffer.from(s)),key=(t,s)=>bytes(t,name(s));
const int=n=>bytes(0,0,n>>8,n);
const binary=(items,count=bytes(key(1,'Count'),1))=>new File([bytes(key(10,''),key(10,'Data'),
  key(3,'DataVersion'),int(3700),key(10,'Player'),key(9,'Inventory'),10,int(1),
  key(8,'id'),name(id),count,key(10,'tag'),key(10,'BlockEntityTag'),items,0,0,0,0,0,0)],'level.dat');
const scan=(file,reader)=>CarryScan.scan([{path:'Test/level.dat',file}],()=>{},reader);
(async()=>{
  const normal=bytes(key(9,'Items'),10,int(0));
  const inputs=[binary(normal),binary(bytes(key(9,'Items'),0,int(0))),
    ...[7,11,12].map(t=>binary(bytes(key(t,'Items'),int(0)))),
    binary(bytes(key(9,'Items'),8,int(0))),binary(normal,bytes(key(3,'Count'),int(1)))];
  for(const [i,f] of inputs.entries()){
    const r=await scan(f,CarryNBT.readFile);
    assert.equal(r.bags,1);assert.equal(r.review,Number(i>=2));assert.equal(r.loaded,0);
  }
  const inventory=[...review,...empty,...loaded];
  const r=await scan(roots(inventory),(data,read)=>read(data,{}));
  assert.equal(r.review,review.length);assert.equal(r.loaded,loaded.length);
  assert.equal(r.bags,inventory.length); assert.deepEqual(r.hits[0].items,['12 × diamond']);
  const page=fs.readFileSync(path.resolve(__dirname,'../cargo/index.html'),'utf8');
  const dom=new JSDOM(page,{url:'file:///offline.html',runScripts:'outside-only'});
  const w=dom.window,$=id=>w.document.getElementById(id);
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.URL.createObjectURL=()=>'blob:offline';w.URL.revokeObjectURL=()=>{};
  let response=r;
  w.Worker=class{ postMessage(){ this.onmessage({data:{report:response}}); } terminate(){} };
  const ui=Array.from(w.document.scripts).at(-1).textContent;
  assert(ui.includes('Carry') || ui.includes('function report('));
  w.eval(ui);
  $('demo').click();
  assert($('offline').hidden && $('recovery').open);
  assert.match($('recovery').textContent,/Keep your backup untouched/);
  assert.match($('caution').textContent,/uncertain contents/);
  const filter=(v,n)=>{
    $('filter').value=v; $('filter').onchange();
    assert.equal($('finds').children.length,n,v);
    return $('finds').textContent;
  };
  const text=filter('review',review.length);
  assert.match(text,/Conflicting item lists/);assert.match(text,/pending/);
  assert.doesNotMatch(text,/coal|No stacks found/);
  $('query').value='loot table';$('query').oninput();assert.equal($('finds').children.length,3);
  $('query').value='';
  assert.doesNotMatch(filter('empty',empty.length),/diamond|unknown/);
  assert.match(filter('loaded',loaded.length),/diamond/);
  $('clear').click();assert(!$('recovery').open && $('report').hidden && !$('finds').children.length);
  response=await scan(roots(empty),(data,read)=>read(data,{}));
  $('demo').click();assert(!$('recovery').open);assert.doesNotMatch($('caution').textContent,/uncertain/);
  dom.window.close();
  console.log(JSON.stringify({cases,binary:inputs.length,review:r.review,loaded:r.loaded,empty:empty.length,offlineFilters:true}));
})().catch(err=>{console.error(err);process.exitCode=1;});
