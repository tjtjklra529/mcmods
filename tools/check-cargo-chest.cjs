// Static inventories and a synthetic world. No player saves or network.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const read=n=>fs.readFileSync(path.join(__dirname,n),'utf8').replace(/\r\n/g,'\n');
const src=read('../cargo/index.html'),worker=src.split('id="worker">')[1].split('</script>')[0];
for(const n of ['cargo-scan.js','cargo-nbt.js'])A(worker.includes(read(n)));
A(src.includes("connect-src 'none'")&&src.includes("form-action 'none'"));
require('./cargo-nbt.js');require('./cargo-scan.js');
const games=[3120,3465,3698,3700,3953,3955,4189,4435,4671,4786,4788,4790,4903,5023];
const stats={versions:0,vessels:0,slots:0,unknown:0,unrelated:0,nested:0,example:0,network:0};
const inspect=(obj,v)=>{
 const hits=[],issues=[];
 CarryScan.inspect({Entities:[obj],DataVersion:v,Position:[0,0]},'entities/r.0.0.mca',{x:0,z:0},h=>hits.push(h),m=>issues.push(m));
 return {hits,issues};
};
for(const v of games){
 stats.versions++;
 const modern=v>=3953;
 const stack=(id,q)=>modern?{id,count:q}:{id,Count:q};
 const cell=i=>({Slot:i,...stack('minecraft:iron_ingot',42)});
 const ids=v<4189?['chest_boat']:[...'oak spruce birch jungle acacia dark_oak cherry mangrove pale_oak'.split(' ').map(wood=>wood+'_chest_boat'),'bamboo_chest_raft',...(v===5023?['poplar_chest_boat']:[])];
 const hold=Array.from({length:28},()=>modern?{}:stack('minecraft:air',0));hold[0]=stack('minecraft:gold_ingot',6);
 const data={Tags:['cq_cargo'],carryandquarry_cargo:hold,carryandquarry_attachment:stack('minecraft:chest',1)};
 const base={...data,id:'minecraft:'+ids[0]};
 for(const id of ids){
  stats.vessels++;
  for(let n=0;n<27;n++){
   const {hits,issues}=inspect({...data,id:'minecraft:'+id,Items:[cell(n)]},v);
   A.equal(hits.length,1);A.equal(issues.length,0);A.equal(hits[0].count,1);
   A(hits[0].items[0].includes('6 × gold ingot'));A.equal(hits[0].chest.text,'#'+(n+1)+' · 42 × iron ingot');stats.slots++;
  }
 }
 const bad=[{}, {LootTable:'a:b'}, {LootTableSeed:0}, {Items:[],LootTable:'a:b'}, {Items:[cell(1)],LootTable:'a:b'}, {Items:[cell(27)]},{Items:[cell(-1)]},{Items:[cell(0),cell(0)]},{Items:'unknown'}, {Items:[{}]}, {Items:[null]}, {Items:[{...cell(0),count:0}]},{Items:[{...cell(0),Slot:0.1}]},{Items:[{...cell(0),id:'minecraft:air'}]}, {Items:[],id:'minecraft:poplar_chest_boat'}];
 for(const invalid of bad.slice(0,v===5023?-1:undefined)){
  const {hits,issues}=inspect({...base,...invalid},v);
  A.equal(hits.length,1);A.equal(issues.length,1);A.equal(hits[0].chest.count,0);
  A.match(hits[0].chest.text,/unknown/);A.doesNotMatch(hits[0].chest.text,/empty|no stacks/i);stats.unknown++;
 }
 const both=inspect({...base,Items:[cell(26),cell(0)]},v).hits[0];A.equal(both.chest.count,2);A.match(both.chest.text,/^#1 .*#27 /);
 const sub=inspect({...base,Items:[{...cell(1),id:'carryandquarry:bindle'}]},v);
 A.equal(sub.hits.length,2);A.match(sub.hits[1].trail,/Built-in chest · Slot 2/);stats.nested++;
 A.equal(inspect({id:base.id,Items:[cell(1)]},v).hits.length,0);
 for(const id of ['minecraft:boat','minecraft:chest_minecart','minecraft:bamboo_raft','example:oak_chest_boat']){
  A.equal(inspect({...base,id,Items:[cell(0)]},v).hits[0].chest,undefined);stats.unrelated++;
 }
}
async function main(){
 const dom=new JSDOM(src,{runScripts:'outside-only',url:'file:///Cargo.html'});
 const w=dom.window,$=k=>w.document.getElementById(k);
 w.fetch=()=>{stats.network++;A.fail('unexpected request');};w.File=File;w.Blob=Blob;
 let bundle,job,report;
 w.URL.createObjectURL=x=>{bundle=x;return 'blob:example';};w.URL.revokeObjectURL=()=>{};
 w.Worker=class{
   postMessage(data){
     job=(async()=>{
       const context=vm.createContext({Blob,File,TextDecoder,DecompressionStream,ReadableStream,postMessage:msg=>{if(msg.report)report=msg.report;this.onmessage({data:msg});}});
       context.self=context;
       vm.runInContext(await bundle.text(),context);
       await context.onmessage({data});
     })();
   }
   terminate(){}
 };
 w.eval(Array.from(w.document.scripts).at(-1).textContent);
 $('holds').click();await job;
 A.deepEqual(['boats','builtIn','stacks','chestStacks','checkBuiltIn','issues','total','read'].map(k=>report[k]),[3,3,1,2,1,1,3,3]);
 A.match($('caution').textContent,/Pause the upgrade/);
 $('filter').value='chest';$('filter').onchange();A.equal($('finds').children.length,3);
 A.match($('finds').textContent,/Attached hold · #1 · 24 × torch/);A.match($('finds').textContent,/Built-in chest · #1 · 7 × diamond/);
 $('query').value='emerald';$('query').oninput();A.equal($('finds').children.length,1);A.match($('finds').textContent,/Built-in chest · #27 · 12 × emerald/);
 $('query').value='';$('query').oninput();$('filter').value='notes';$('filter').onchange();
 A.equal($('finds').children.length,1);A.match($('finds').textContent,/loot may still be pending/);
 $('clear').click();A(!$('finds').children.length);A($('report').hidden);stats.example=report.total;
 dom.window.close();
 console.log(JSON.stringify(stats));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
