// Read the synthetic worlds only. No disk saves, requests or game runtime.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const vm=require('node:vm'), z=require('node:zlib'), {JSDOM}=require('jsdom');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
require('./cargo-nbt.js');require('./cargo-scan.js');
const early=[3120,3465,3698,3700], late=[3953,3955,4189,4435,4671,4786,4788,4790,4903,5023];
const stats={profiles:14,geometry:0,converted:0,malformed:0,unrelated:0,serialized:0};
const sample={X:-17,Y:64,Z:33};
const save={LodestoneDimension:'minecraft:the_nether',LodestonePos:sample,LodestoneTracked:1};
const temp={LodestoneDimension:'minecraft:overworld',LodestonePos:{X:9,Y:70,Z:-4},LodestoneTracked:0};
const old={cq_compass:1,cq_original_lodestone:save};
const legacy=tag=>({Slot:-106,id:'minecraft:compass',Count:1,tag:{...tag,...temp}});
const modern=tag=>({Slot:0,id:'minecraft:compass',count:1,components:{'minecraft:custom_data':tag,'minecraft:lodestone_tracker':{target:{dimension:'minecraft:overworld',pos:[9,70,-4]}}}});
const make=(x,y,z)=>BigInt.asIntN(64,(BigInt(x)<<38n)|(BigInt.asUintN(26,BigInt(z))<<12n)|BigInt.asUintN(12,BigInt(y)));
const tag=(x,y,z)=>({cq_compass:1,cq_had_tracker:1,cq_dimension:'minecraft:the_end',cq_position:make(x,y,z),cq_tracked:0});
function records(v,item){
  const hits=[];
  CarryScan.inspect({DataVersion:v,Inventory:[item],SelectedItem:item,Dimension:'minecraft:overworld'},'playerdata/00000000-0000-4000-8000-000000000001.dat',{},r=>hits.push(r),()=>{});
  return hits;
}
function checked(v,item){
  const rows=records(v,item);
  A.equal(rows.length,1);
  const a=rows[0];A.equal(a.kind,'Compass');A.equal(a.review,false);A.equal(a.count,0);
  A(!a.target.includes('X 9 · Y 70 · Z -4'));return a;
}
for(const v of early){
  const a=checked(v,legacy(old));
  A.match(a.trail,/Offhand/);A.equal(a.target,'Older lodestone · Nether · X -17 · Y 64 · Z 33');A.equal(a.notes.length,0);
  A.match(checked(v,legacy({...old,cq_original_lodestone:{}})).target,/no lodestone/);
  A.match(checked(v,legacy({...old,cq_original_lodestone:{...save,LodestoneTracked:0}})).target,/tracking off/);
  A.deepEqual(records(v,legacy({})),[]); stats.unrelated++;
}
for(const v of late){
  for(const x of [-30000000,-29765432,-1,0,1,29765432,29999999])
  for(const y of [-2048,-63,-1,0,1,320,2047])
  for(const zc of [-30000000,-1,0,1,29999999]){
    const a=checked(v,modern(tag(x,y,zc)));
    A.equal(a.target,'Saved lodestone · End · X '+x+' · Y '+y+' · Z '+zc+' · tracking off');
    A.equal(a.notes.length,0);stats.geometry++;
  }
  for(const t of [old,{cq_original_lodestone:save},{...old,...tag(7,8,9)}]){
    const a=checked(v,modern(t));A.match(a.target,/Nether · X -17 · Y 64 · Z 33/);
    A(a.notes.length);stats.converted++;
  }
  const route=tag(1,2,3);
  for(const m of [{...route,cq_position:Number(route.cq_position)}, {...route,cq_dimension:'bad\nkey'},tag(30000000,23,1),
    {...route,cq_tracked:3},{...route,cq_compass:0},{...route,cq_dimension:null},{cq_compass:1,cq_dimension:'minecraft:the_end'},
    {cq_original_lodestone:{LodestonePos:sample}},{cq_original_lodestone:{...save,LodestonePos:{...sample,Y:0.1}}}]){
    const a=checked(v,modern(m));A(a.notes.length);A.match(a.target,/No reliable/);stats.malformed++;
  }
  const duplicate=modern(old); duplicate.components.custom_data=route;
  A.match(checked(v,duplicate).target,/No reliable/);
  A.match(checked(v,modern({cq_compass:1,cq_had_tracker:1,cq_tracked:0})).target,/no saved position/);
  A.match(checked(v,modern({cq_compass:1})).target,/No original tracker/);
  for(const item of [modern({}),{...modern(route),id:'minecraft:clock'},{...modern(route),id:'minecraft:recovery_compass'}]){
    A.deepEqual(records(v,item),[]);stats.unrelated++;
  }
}
function files(raw){return Object.entries(raw).map(([name,data])=>({path:'Example/'+name,file:new File([Buffer.from(data,'base64')],name.split('/').pop())}));}
async function run(){
 const raw=JSON.parse(read('cargo-voyage.json'));
 const get=data=>CarryScan.scan(files(data),()=>{},CarryNBT.readFile);
 const r=await get(raw);
 A.deepEqual([r.version,r.read,r.players,r.compasses,r.uncertainCompass,r.stacks,r.bags,r.boats,r.review,r.total,r.issues],['1.21.1',4,1,3,2,0,0,0,0,3,2]);
 const a=r.hits.find(h=>h.trail.includes('Hotbar 1'));
 A.equal(a.target,'Saved lodestone · Overworld · X -187654 · Y 73 · Z -245');
 A.equal(r.hits.filter(h=>h.target.includes('Nether · X -17 · Y 64 · Z 33')).length,2);
 A(r.hits.some(h=>h.trail.includes('Ender chest 8')));A(r.hits.some(h=>h.trail.includes('Slot 12')&&h.loc==='4, 63, 11'));
 A(!JSON.stringify(r.hits).includes('9, 70, -4'));
 const name=Object.keys(raw).find(x=>x.startsWith('playerdata/'));
 for(const [key,replace,trail] of [['cq_position',6,'Hotbar'],['cq_compass',2,'Hotbar'],['cq_tracked',2,'Hotbar'],['LodestoneTracked',2,'Ender chest'],['Y',5,'Ender chest']]){
   const data=z.gunzipSync(Buffer.from(raw[name],'base64'));
   const i=data.indexOf(Buffer.concat([Buffer.from([0,key.length]),Buffer.from(key)]));
   A(i>0);
   let buf=Buffer.from(data);buf[i-1]=replace;
   const off=i+2+key.length;
   if(replace===2)buf=Buffer.concat([buf.subarray(0,off),Buffer.from([0]),buf.subarray(off)]);
   if(replace===5)buf.writeFloatBE(64,off);
   if(replace===6)buf.writeDoubleBE(0,off);
   const report=await get({...raw,[name]:z.gzipSync(buf).toString('base64')});
   A.match(report.hits.find(h=>h.trail.includes(trail)).target,/No reliable/);stats.serialized++;
 }
 const src=read('../cargo/index.html');
 const dom=new JSDOM(src,{url:'file:///Cargo.html',runScripts:'outside-only'});
 const w=dom.window,$=id=>w.document.getElementById(id);
 A.deepEqual(JSON.parse($('sailing-example').textContent),raw);
 let job,bundle;
 w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.fetch=()=>{throw Error('Network attempt')};
 w.URL.createObjectURL=x=>{bundle=x;return 'blob:test'};w.URL.revokeObjectURL=()=>{};w.Blob=Blob;w.File=File;
 w.Worker=class {
   postMessage(data){
     job=(async()=>{
       const ctx=vm.createContext({Blob,File,TextDecoder,DecompressionStream,ReadableStream,postMessage:msg=>this.onmessage({data:msg})});
       ctx.self=ctx;vm.runInContext(await bundle.text(),ctx);
       await ctx.onmessage({data});
     })();
   }
   terminate(){}
 };
 w.eval(Array.from(w.document.scripts).at(-1).textContent);
 $('voyage').click();await job;
 A.match($('heading').textContent,/3 sailing compasses/);
 A(!$('recovery').open);A.equal($('finds').children.length,3);
 for(const [filter,n] of [['review',0],['empty',0],['Boat',0],['loaded',0],['notes',2],['Compass',3]]){
    $('filter').value=filter;$('filter').onchange();A.equal($('finds').children.length,n);
 }
 $('query').value='nether';$('query').oninput();A.equal($('finds').children.length,2);
 $('query').value='-187654';$('query').oninput();A.equal($('finds').children.length,1);
 $('finds').querySelector('input').click();A.match($('remaining').textContent,/1 of 3/);
 $('clear').click();A(!$('finds').children.length && $('report').hidden);
 $('modern').click();await job;A.equal($('finds').children.length,5);
 dom.window.close();
 console.log(JSON.stringify({...stats,filters:6,syntheticWorlds:2,compasses:r.compasses}));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
