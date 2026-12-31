// Exposes no real save paths. Uses the bundled example bytes and an in-memory worker.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'), crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const text=p=>fs.readFileSync(path.resolve(__dirname,p),'utf8').replace(/\r\n/g,'\n');
const src=text('../cargo/index.html'), project=text('../projects/carry-quarry/index.html');
assert(project.includes('href="/cargo/#compare"'));
const errors=[];
const w=new JSDOM(src,{runScripts:'outside-only',url:'file:///test/Cargo.html#compare',
  virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(String(e)))}).window;
const doc=w.document,el=id=>doc.getElementById(id),cp=id=>el('cp-'+id);
const ui=text('cargo-compare.js')+'\n'+text('cargo-ui.js');
const digest=s=>crypto.createHash('sha256').update(s).digest('base64');
const policy=doc.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
assert(policy.includes("connect-src 'none'")&&policy.includes("default-src 'none'"));
assert(policy.includes("'sha256-"+digest(ui)+"'") && src.includes('<script>'+ui+'</script>'));
assert.equal(doc.querySelectorAll('script[src],link[rel="stylesheet"]').length,0);
for(const s of [ui,el('worker').textContent])assert(!/\b(fetch|sendBeacon|XMLHttpRequest|WebSocket|localStorage|indexedDB|innerHTML)\b/.test(s));
const getFiles=key=>Object.entries(JSON.parse(cp(key+'-data').textContent)).map(([p,b])=>{
  const f=new File([Buffer.from(b,'base64')],p.split('/').pop());
  Object.defineProperty(f,'webkitRelativePath',{value:'demo/'+p});
  return f;
});
const order=['before','after'].map(getFiles);
let pending=Promise.resolve(), workers=0,stopped=0,active,delayed=false;
class OfflineWorker {
  constructor(){workers++;active=this;}
  terminate(){this.stopped=true;stopped++;}
  postMessage(data){
    const send=message=>{if(!this.stopped)this.onmessage({data:structuredClone(message)});};
    const context=vm.createContext({self:{},postMessage:send,Blob,File,TextDecoder,TextEncoder,ReadableStream,DecompressionStream,Response,DataView,
      ArrayBuffer,Uint8Array,Int8Array,Uint16Array,Uint32Array,Int32Array,Float32Array,Float64Array,BigInt64Array});
    vm.runInContext(el('worker').textContent,context);
    if(!delayed)pending=Promise.resolve(context.self.onmessage({data}));
  }
}
async function settle(){
  for(let n=0;n<6;n++){const task=pending;await task;if(task===pending)break;}
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(errors,[]);
}
Object.assign(w,{Worker:OfflineWorker,File,Blob});
w.URL.createObjectURL=()=> 'blob:test';w.URL.revokeObjectURL=()=>{};
for(const input of [cp('file'),el('folder')]){
  Object.defineProperty(input,'webkitdirectory',{value:true});
  input.click=()=>{};
}
const select=(input,files)=>{
  Object.defineProperty(input,'files',{value:files,configurable:true});
  input.dispatchEvent(new w.Event('change'));
};
const change=(key,value,type='change')=>{
  cp(key).value=value;cp(key).dispatchEvent(new w.Event(type));
};
const click=id=>cp(id).click(),quantity=()=>cp('rows').children.length;
const pick=async (id,files)=>{click(id);select(cp('file'),files);await settle();};
const checkCleared=()=>{
  assert(cp('output').hidden&&el('report').hidden&&cp('second').disabled);
  assert(!quantity()&&!cp('search').value&&!el('finds').children.length);
  assert(!cp('before').textContent.includes('Java ')&&!cp('after').textContent.includes('Java '));
  assert(!el('source').textContent && !el('stats').textContent && !el('errors').textContent);
};
w.eval(ui);
const cmp=w.CarryCompare.compare;
const report=(hits=[],extra={})=>({version:'1.21.4',total:hits.length,players:0,playerPaths:[],read:1,processed:1,hits,...extra});
const line=(id='minecraft:diamond',qty=6,slot=1,store='bindle')=>({id,qty,slot,store});
const bag=(extra={})=>({kind:'Bindle',manifest:[line()],notes:[],incomplete:false,count:1,path:'level.dat',
  trail:'Local player › Hotbar 1',area:'Overworld',loc:'12, 64, 21',...extra});
const uuid='00000000-0000-4000-8000-000000000022.dat',a='playerdata/'+uuid,b='players/data/'+uuid;
const asPlayer=p=>bag({path:p,trail:'Player 00000000 › Hotbar 1'});
const p1=report([asPlayer(a)],{players:1,playerPaths:[a]});
const p2=report([asPlayer(b)],{players:1,playerPaths:[b]});
const row=c=>c.rows.map(r=>[r.status,r.a,r.b]);
assert.deepEqual(JSON.parse(JSON.stringify(row(cmp(p1,p2)))),[['same',6,6]]);
assert.equal(cmp(p1,p2).partial,false);
assert(cmp(p1,report()).partial);
assert(cmp(p1,report([],{players:1,playerPaths:[b.replace('22.dat','23.dat')]})).coverage);
assert(cmp(p1,report([],{players:2001,playerPaths:[a]})).limited);
const dup=cmp(p1,report([asPlayer(a),asPlayer(b)],{players:2,playerPaths:[a,b]}));
assert(dup.partial && dup.conflicts && dup.rows.length===2);
assert.equal(cmp(report([bag(),asPlayer(a)]),report()).rows.length,2);
assert.equal(cmp(report([bag()]),report([bag({loc:'9, 80, 21'})])).counts.same,1);
for(const [prefix1,prefix2] of [['','overworld'],['DIM-1/','the_nether'],['DIM1/','the_end']]){
  const raw='entities/r.0.0.mca', boat=path=>bag({kind:'Boat',path,trail:'chest boat',manifest:[line('minecraft:diamond',42,2,'hold')]});
  const old=boat(prefix1+raw),next={...boat('dimensions/minecraft/'+prefix2+'/'+raw),trail:'oak chest boat'};
  assert.equal(cmp(report([old]),report([next])).counts.same,1);
  assert.equal(cmp(report([old]),report([{...next,loc:'0, 0, 0'}])).counts.slots,1);
  assert(cmp(report([old,next]),report([next])).partial);
}
for(const bad of [{bridge:'mixed'},{review:true},{incomplete:true},{notes:['Check']},{count:4},{manifest:[]},
    {manifest:[line(),line()],count:2},{manifest:[line('minecraft:diamond',0)]},{manifest:[line('minecraft:diamond',7,0)]},
    {manifest:[line('minecraft:diamond',7,1,'hold')]},{manifest:[line('minecraft:air')]}]){
  const check=cmp(report([bag(bad)]),report());
  assert(check.partial&&check.earlier.excluded===1&&check.rows.length===0);
}
for(const field of [{version:''},{total:2001},{issues:1},{mixed:2},{read:0},{drops:1}]){
  assert(cmp(report([],field),report()).partial);
}
const pair=report([bag(),bag({manifest:[line(undefined,3,2)]})]);
assert.equal(cmp(pair,report(pair.hits.slice().reverse())).counts.same,1);
assert.equal(cmp(pair,report([bag({manifest:[line(undefined,9)]})])).counts.slots,1);
assert.equal(cmp(report([bag({kind:'Compass'})]),report()).rows.length,0);
(async()=>{
  assert(el('compare').open&&el('offline').hidden);
  assert(cp('second').disabled);
  click('demo');await settle();
  assert.equal(cp('title').textContent,'4 changed rows',cp('status').textContent);
  assert.equal(quantity(),4);assert(!cp('lesson').hidden&&cp('second').disabled);
  for(const [key,n]of Object.entries({fewer:1,more:2,slots:1,all:8,changes:4})){
    change('filter',key);assert.equal(quantity(),n);
  }
  change('search','diamond','input');assert.equal(quantity(),2);
  assert.match(cp('rows').textContent,/12 → 5/);assert.match(cp('rows').textContent,/0 → 7/);
  const expanded=cp('rows').lastElementChild;
  expanded.open=true;expanded.dispatchEvent(new w.Event('toggle'));
  assert.match(expanded.textContent,/8, 63, 12/);assert.match(expanded.textContent,/Built-in chest · Slot 1/);
  click('old');assert.match(el('source').textContent,/Earlier .*1.20.4/);
  const checked=()=>el('finds').querySelector('input[type=checkbox]');
  checked().click();click('new');assert.match(el('source').textContent,/Later .*1.21.4/);
  assert(!checked().checked);click('old');assert(checked().checked);
  click('clear');checkCleared();
  await pick('first',order[0]);assert(!cp('second').disabled);
  await pick('second',order[1].slice(1));assert.match(cp('status').textContent,/Earlier copy kept/);
  assert(cp('output').hidden&&!cp('second').disabled);
  await pick('second',order[1]);assert.equal(quantity(),4);
  assert(cp('lesson').hidden && cp('partial').hidden);
  await pick('second',order[0]);assert.match(cp('page').textContent,/No differences/);
  change('filter','all');assert.equal(quantity(),7);
  await pick('second',order[1].filter(f=>!f.webkitRelativePath.includes('entities/')));
  assert(!cp('partial').hidden);
  select(el('folder'),order[0]);await settle();assert(cp('output').hidden&&!cp('use').hidden);
  click('use');assert(el('report').hidden&&!cp('second').disabled);
  await pick('second',order[1]);assert.equal(quantity(),4);
  delayed=true;
  click('second');select(cp('file'),order[1]);const stale=active;
  assert(!cp('stop').hidden);click('stop');checkCleared();
  stale.onmessage({data:{report:pair}});checkCleared();
  click('first');select(cp('file'),order[0]);active.onmessage({data:{report:report()}});
  const lots=Array.from({length:2000},(_,i)=>bag({manifest:[line('test:unit_'+(i%37),1)],trail:'<img onerror=alert(1)>'}));
  click('second');select(cp('file'),order[1]);active.onmessage({data:{report:report(lots,{total:2004})}});
  assert.equal(quantity(),16);assert.match(cp('partial').textContent,/4 records beyond/);
  click('next');click('next');assert.equal(quantity(),5);click('back');assert.equal(quantity(),16);
  const item=cp('rows').firstElementChild;item.open=true;item.dispatchEvent(new w.Event('toggle'));
  assert.equal(item.querySelectorAll('img').length,0);assert.match(item.textContent,/<img onerror/);
  const btn=item.querySelector('.cp-locations > div:last-child button');
  assert(!btn.hidden);btn.click();assert.equal(item.querySelectorAll('.cp-locations > div:last-child strong').length,20);
  w.dispatchEvent(new w.Event('pagehide'));checkCleared();
  assert.equal(workers,stopped);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({workers,stopped,fixtures:2,rows:8,changed:4,migrations:4,invalidItems:11,
    retainedLimit:2000,partial:true,staleIgnored:true,checksIndependent:true,offline:true}));
  w.close();
})().catch(err=>{console.error(err);process.exitCode=1;});
