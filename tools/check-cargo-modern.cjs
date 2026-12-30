/* This regression exercises the shipped worker and bundled examples with no network or private files. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const dir=__dirname,read=n=>fs.readFileSync(path.join(dir,n),'utf8').replace(/\r\n/g,'\n');
const src=read('../cargo/index.html'),worker=src.split('id="worker">')[1].split('</script>')[0];
for(const n of ['cargo-scan.js','cargo-nbt.js'])A(worker.includes(read(n)));
A.doesNotMatch(worker,/\b(fetch|sendBeacon|XMLHttpRequest|WebSocket|localStorage|indexedDB|innerHTML)\b/);
A(src.includes("connect-src 'none'")&&src.includes("form-action 'none'"));
require('./cargo-nbt.js');require('./cargo-scan.js');
const games=[3953,3955,4189,4435,4671,4786,4788,4790,4903,5023];
const row=(slot,item={id:'minecraft:emerald',count:14})=>({slot,item});
const bag=(list,patch={},outer={})=>({id:'carryandquarry:bindle',components:{'minecraft:container':list,...patch},...outer});
const inspect=(obj,v,path='playerdata/a.dat')=>{
 const hits=[],issues=[];
 CarryScan.inspect({Inventory:[obj],DataVersion:v},path,{},h=>hits.push(h),m=>issues.push(m));
 return {hits,issues};
};
const files=raw=>Object.entries(raw).map(([name,data])=>({path:'Example/'+name,file:new File([Buffer.from(data,'base64')],name.split('/').pop())}));
const raw=JSON.parse(read('cargo-modern.json'));
const stats={versions:0,slots:0,uncertain:0,empty:0,boat:0,example:0,decoder:0,network:0};
for(const v of games){
  stats.versions++;
  for(let n=0;n<256;n++){
    const r=inspect(bag([row(n)]),v);
    A.equal(r.hits.length,1);const h=r.hits[0];
    A.equal(h.review,false);A.equal(h.count,1);A.equal(h.items[0],'#'+(n+1)+' · 14 × emerald');
    A.equal(r.issues.length,n>8?1:0);stats.slots++;
  }
  for(const x of [bag([]),{id:'carryandquarry:bindle'},{id:'carryandquarry:bindle',components:{'minecraft:base_color':'gray'}}]){
    const h=inspect(x,v).hits[0];A.equal(h.review,false);A.equal(h.count,0);stats.empty++;
  }
  const odd=[bag(''),bag([{}]),bag([row(0),row(0)]),bag([row(256)]),bag([row(-1)]),bag([row(1.5)]),
   bag([row(2,{id:'minecraft:stone',count:0})]),bag([row(0,{id:'minecraft:stone',count:100})]),bag([row(2,{id:'minecraft:air'})]),
   bag([row(5,{id:'minecraft:stone',Count:1})]),bag([row(0)],{container:[row(4)]}),bag([row(0)],{}, {count:2}),
   bag([],{},{tag:{BlockEntityTag:{Items:[]}}}),bag([],{'minecraft:container_loot':{}}),bag([],{'minecraft:custom_data':{BlockEntityTag:{Items:[]}}}),
   bag([],{'minecraft:bundle_contents':[]}),bag([],{'minecraft:block_entity_data':{Items:[]}}),bag([],{'!minecraft:container':{}})];
  for(const x of odd){const r=inspect(x,v);A.ok(r.hits[0].review);A.ok(r.issues.length);stats.uncertain++;}
  const nested=inspect({id:'minecraft:shulker_box',components:{'minecraft:container':[row(4,bag([row(2)]))]}},v);
  A.equal(nested.hits.length,1);A.match(nested.hits[0].trail,/Slot 5/);
  const items=Array.from({length:28},()=>({}));items[0]={id:'minecraft:map'};items[27]={id:'minecraft:black_banner'};
  const boat={Tags:['cq_cargo','cq_sail'],carryandquarry_attachment:{id:'minecraft:chest'},carryandquarry_cargo:items};
  for(const [obj,issues]of [[boat,0],[{...boat,carryandquarry_cargo:items.slice(1)},1],[{...boat,Tags:['cq_cargo','cq_barrel']},1]]){
    const hits=[],errors=[];
    CarryScan.inspect({DataVersion:v,Position:[2,3],Entities:[obj]},'dimensions/minecraft/the_nether/entities/r.0.0.mca',{x:2,z:3},h=>hits.push(h),m=>errors.push(m));
    A.equal(errors.length,issues);A.equal(hits[0].area,'Nether');
    if(!issues){A.equal(hits[0].title,'Chest hold + black banner');A.deepEqual(hits[0].items,['#1 · 1 × map']);}
    stats.boat++;
  }
}
const u8=n=>Buffer.from([n]),cat=(...xs)=>Buffer.concat(xs),le=n=>{const x=Buffer.alloc(4);x.writeUInt32LE(n);return x;};
// Independent BigInt checksum generator for the LZ4Block stream fixtures.
function xxh(src,seed=0x9747b28cn){
  const p=[2654435761n,2246822519n,3266489917n,668265263n,374761393n];
  const keep=x=>x & 0xffffffffn;
  const rol=(x,r)=>keep((keep(x)<<r)|(keep(x)>>(32n-r)));
  let h=seed+p[4],offset=0;
  if(src.length>=16){
    let state=[seed+p[0]+p[1],seed+p[1],seed,seed-p[0]];
    while(offset+16<=src.length){
      state=state.map((a,i)=>keep(rol(a+BigInt(src.readUInt32LE(offset+4*i))*p[1],13n)*p[0]));
      offset+=16;
    }
    h=state.reduce((sum,n,i)=>sum+rol(n,[1n,7n,12n,18n][i]),0n);
  }
  h=keep(h+BigInt(src.length));
  while(offset+4<=src.length){
    h=keep(rol(h+BigInt(src.readUInt32LE(offset))*p[2],17n)*p[3]);
    offset+=4;
  }
  while(offset<src.length)h=keep(rol(h+BigInt(src[offset++])*p[4],11n)*p[0]);
  h=keep((h^(h>>15n))*p[1]);h=keep((h^(h>>13n))*p[2]);return Number(keep(h^(h>>16n)));
}
function extension(n){
  const out=[];while(n>=255){out.push(255);n-=255;}out.push(n);return Buffer.from(out);
}
function literal(src){return src.length<15?cat(u8(src.length<<4),src):cat(u8(240),extension(src.length-15),src);}
function lzBody(src){
  // Encode a run of padding with a one-byte, overlapping match and a long literal tail.
  const at=src.indexOf(Buffer.alloc(305))+1;
  A(at>15);
  return cat(u8(255),extension(at-15),src.subarray(0,at),Buffer.from([1,0]),extension(300-19),literal(src.subarray(at+300)));
}
const magic=Buffer.from('LZ4Block');
function lz(src,packed=false){
  const body=packed?lzBody(src):src;
  return cat(magic,u8(packed?38:22),le(body.length),le(src.length),le(xxh(src)&0x0fffffff),body);
}
const end=cat(magic,u8(22),Buffer.alloc(12));

async function main(){
  const data=files(raw);
  const get=fs=>CarryScan.scan(fs,()=>{},CarryNBT.readFile);
  const report=await get(data);
  A.deepEqual([report.version,report.read,report.players,report.bags,report.loaded,report.review,report.stacks,report.boats,report.issues],['26.3',4,1,4,3,1,6,1,1]);
  A(report.hits.every(h=>h.area==='Overworld'));A.equal(report.hits.find(h=>h.review).items.length,1);
  A(report.hits.some(h=>h.title==='Light-blue upgraded bindle'&&h.trail.includes('Offhand')));
  A(report.hits.some(h=>h.items.includes('#6 · 1 × map')&&h.items.includes('#12 · 29 × torch')));
  A(report.hits.some(h=>h.loc==='7, 64, 5'&&h.items.includes('#9 · 21 × wheat')));
  A(!JSON.stringify(report).includes('diamond'));stats.example=report.total;
  const old=files(JSON.parse(read('cargo-sample.json'))),mixed=await get([...data,...old.filter(x=>x.path.includes('/playerdata/'))]);
  A(mixed.problems.some(m=>m.includes('Both player folders')));
  A((await get(data.filter(f=>!f.path.includes('players/data/')))).problems.some(m=>m.includes('players/data')));
  // Compression 4 with raw and compressed LZ4Block, external sidecars and a corrupt checksum.
  const key=Object.keys(raw).find(n=>n.includes('/entities/'));
  const r=Buffer.from(raw[key],'base64'),z=require('node:zlib');
  const bytes=z.inflateSync(r.subarray(8197));
  const pad=Buffer.alloc(312);pad[0]=7;pad.writeUInt32BE(305,3);
  const nbt=cat(bytes.subarray(0,-1),pad,u8(0));
  for(const packed of [false,true])for(const external of [false,true])for(const corrupt of [false,true]){
    const test=Buffer.from(r);const body=cat(lz(nbt,packed),end);
    if(corrupt)body[17]^=1;
    test.writeUInt32BE(external?1:body.length+1,8192);test[8196]=external?132:4;
    if(!external)body.copy(test,8197);
    const input={...raw,[key]:test.toString('base64')};
    if(external)input[key.replace('r.0.0.mca','c.0.0.mcc')]=body.toString('base64');
    const rr=await get(files(input));
    A.equal(rr.boats,corrupt?0:1,JSON.stringify(rr.problems));
    A.equal(rr.issues,corrupt?2:1);stats.decoder++;
  }
  const dom=new JSDOM(src,{runScripts:'outside-only',url:'file:///Cargo.html'});
  const w=dom.window,$=k=>w.document.getElementById(k);
  A.deepEqual(JSON.parse($('component-example').textContent),raw);
  w.fetch=()=>{stats.network++;A.fail('unexpected request');};
  w.File=File;w.Blob=Blob;
  let bundle,job;
  w.URL.createObjectURL=x=>{bundle=x;return 'blob:example';};w.URL.revokeObjectURL=()=>{};
  w.Worker=class{
    postMessage(data){
      job=(async()=>{
        const context=vm.createContext({Blob,File,TextDecoder,DecompressionStream,ReadableStream,postMessage:msg=>this.onmessage({data:msg})});
        context.self=context;
        vm.runInContext(await bundle.text(),context);
        await context.onmessage({data});
      })();
    }
    terminate(){}
  };
  w.eval(Array.from(w.document.scripts).at(-1).textContent);
  $('modern').click();await job;
  A.match($('source').textContent,/26\.3/);A.equal($('finds').children.length,5);A($('recovery').open);
  $('filter').value='review';$('filter').onchange();A.equal($('finds').children.length,1);A.match($('finds').textContent,/Purple bindle/);
  $('filter').value='loaded';$('filter').onchange();A.equal($('finds').children.length,3);
  $('query').value='offhand';$('query').oninput();A.equal($('finds').children.length,1);
  $('clear').click();A(!$('finds').children.length);A($('report').hidden);
  $('demo').click();await job;A.match($('source').textContent,/1\.20\.4/);A(!$('recovery').open);
  dom.window.close();
  console.log(JSON.stringify(stats));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
