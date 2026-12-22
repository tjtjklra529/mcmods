// Check individual turns, layout links, directions, local coordinates and both layers.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const address='https://mcmods.esmp.app/workshop/room/';
const html=read('workshop/room/index.html'),raw=read('assets/room.js');
const data=JSON.parse(html.split('id="room-data">')[1].split('</script>')[0]);
const errors=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const w=new JSDOM(html,{url:address,runScripts:'outside-only',virtualConsole:vc}).window;
let scene;
w.WorkshopRoomRenderer={async draw(canvas,cells,opts){scene={cells:[...cells],...opts};return true;}};
w.drawWorkshopPiece=()=>true;
w.eval(read('assets/room-plan.js'));
const plan=w.workshopRoomPlan(data);
const routes=Function(raw.slice(raw.indexOf('const directions='),raw.indexOf('function buildingGuide()'))+';return {buildRoute,anchorOf}')();
const blank=()=>Array(36).fill(null),zero=()=>Array(72).fill(0);
const {files,pieces}=data,piece=pieces[0],file=files[0];
let links=0,poses=0;
for(const release of files){
 const pieces1=Array.from({length:36},(_,i)=>pieces[i].id);
 const pieces2=Array.from({length:36},(_,i)=>pieces[150+i].id);
 const wanted=plan.materials(release,piece,pieces1,'table',pieces2).href;
 for(let view=0;view<4;view++)for(let bearing=0;bearing<4;bearing++){
  const steps=zero().map((_,i)=>(i+view)%4);
  const u=plan.encode(release,piece,pieces1,view,'table',pieces2,false,true,steps,bearing);
  const r=plan.decode(u);
  assert.equal(r.file.id,release.id);assert.equal(r.bearing||0,bearing);
  assert.deepEqual([...r.turns],steps);assert.deepEqual([...r.cells],pieces1);assert.deepEqual([...r.upper],pieces2);
  assert.equal(plan.materials(r.file,r.piece,r.cells,r.method,r.upper).href,wanted);links++;
 }
}
const all=pieces.slice(0,36).map(p=>p.id),origin=[-25,88,-54],cardinal=['North','East','South','West'];
for(let bearing=0;bearing<4;bearing++)for(let n=0;n<4;n++){
 const route=routes.buildRoute([all,all],zero().fill(n),bearing,origin);
 assert.equal(route.steps.length,72);
 assert.deepEqual(route.bounds,[6,3,6]);
 for(const s of route.steps){
  const x=s.i%6,z=Math.floor(s.i/6);
  let u=x,v=z;
  for(let i=0;i<bearing;i++)[u,v]=[-v,u];
  assert.deepEqual(s.xyz,[origin[0]+u,origin[1]+(s.key>=36?2:0),origin[2]+v]);
  assert.equal(s.look,cardinal[(bearing+n)%4]);assert.equal(s.face,cardinal[(bearing+n+2)%4]);poses++;
 }
}
for(const v of ['+15 -1 32','15, -1, 32','15,-1,32'])assert.deepEqual(routes.anchorOf(v),[15,-1,32]);
for(const v of ['1','1 2','0.5 0 0','1e2 2 3','30000001 3 2','1,,0,1','a 1 2','1 1 1 1'])assert.equal(routes.anchorOf(v),null);
const single=blank();single[0]=piece.id;
const valid=plan.encode(file,piece,single,0,'table');
for(const [k,v] of [['turns','1'],['turns','0'.repeat(72)],['turns','0'.repeat(71)+'1'],['turns','4'.repeat(72)],['bearing','0'],['bearing','4'],['bearing','-1'],['x','1']]){
 const bad=new URL(valid);bad.searchParams.set(k,v);
 assert.equal(plan.decode(bad),null);
}
const e=k=>w.document.getElementById(k),click=k=>e(k).click();
const fill=(id,val,event)=>{e(id).value=val;e(id).dispatchEvent(new w.Event(event))};
w.eval(raw);
assert(scene);
click('room-clear');assert(!e('build-empty').hidden);
const cell=i=>e('room-grid').children[i].click();
const layer=i=>w.document.querySelector('[data-layer="'+i+'"]').click();
layer(0);cell(0);cell(35);layer(2);cell(0);
fill('build-origin','1453 -16 -12035','input');
assert(e('build-where').textContent.includes('Y -14'));
const room=w.location.href,bill=e('room-bill').href;
assert(!room.includes('1453')&&!e('build-fit').href.includes('12035'));
click('room-spin');cell(0);assert.equal(scene.turns[36],1);assert.equal(scene.turns[0],0);
const spun=w.location.href;assert.notEqual(room,spun);
click('room-undo');assert.equal(w.location.href,room);
click('room-redo');assert.equal(w.location.href,spun);
layer(0);click('room-spin');cell(0);assert.equal(scene.turns[0],1);
click('turn-right');assert.equal(scene.turns[0],1);assert.equal(e('room-bill').href,bill);
click('build-floor');click('build-done');assert.match(e('build-progress').textContent,/^1 of 3/);
fill('build-bearing','1','change');assert.match(e('build-progress').textContent,/^0 of 3/);
assert.equal(e('room-bill').href,bill);
assert.equal(plan.decode(w.location.href).bearing,1);
for(const n of [0,2]){layer(n);click('room-erase');cell(0);assert.equal(scene.turns[n*18],0);}
fill('build-origin','1 z 2','input');assert(e('build-route').hidden);
fill('build-origin','','input');assert(!e('build-route').hidden);
assert.deepEqual(errors,[]);w.close();
console.log(JSON.stringify({links,poses,files:files.length,invalidLinks:8,invalidAnchors:8}));
