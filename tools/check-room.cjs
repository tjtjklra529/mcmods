// Run node tools/check-room.cjs after building the Downloads pages.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require(process.env.MCMODS_JSDOM||'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const base='https://mcmods.esmp.app', address=base+'/workshop/room/';
const html=read('workshop/room/index.html'), recipes=read('workshop/index.html');
const parse=s=>JSON.parse(s.match(/id="(?:room|piece)-data">(.+?)<\/script>/)[1]);
const data=parse(html);
const project = new JSDOM(read('projects/grand-workshop/index.html'),{url:base});
const plans = new Map(data.files.map(f=>[f.id,project.window.document.getElementById('file-'+f.id)
  .querySelector('a[data-file-plan]')?.getAttribute('href')||null]));
project.window.close();
assert.equal([...plans.values()].filter(Boolean).length,24);
// Both editors share the complete order. Stored v1 links still use the first 80.
assert.deepEqual(data,parse(recipes));
assert.equal(data.files.length,87);
assert.equal(data.pieces.length,528);
const ids=data.pieces.map(p=>p.id);
function open(link){
  const dom=new JSDOM(html,{url:link,runScripts:'outside-only'});
  const w=dom.window,d=w.document,$=k=>d.getElementById('room-'+k);
  const clicks=id=>$(id).click();
  const select=(k,v)=>{$(k).value=v;$(k).dispatchEvent(new w.Event('change'));};
  const layers=n=>d.querySelector('[data-layer="'+n+'"]').click();
  const square=i=>$('grid').children[i].click();
  let scene,draws=0;
  w.WorkshopRoomRenderer={async draw(canvas,cells,opts){
    scene={cells:[...cells],upper:[...opts.upper],layer:opts.activeLayer,lit:opts.lit,open:opts.open,file:opts.file,view:opts.view};
    draws++;
    return true;
  }};
  w.drawWorkshopPiece=()=>true;
  for(const name of ['room-plan','room'])w.eval(read('assets/'+name+'.js'));
  const check=()=>{
    assert.ok(draws);
    const entries=[...scene.cells,...scene.upper].filter(Boolean);
    assert.equal($('bill').hasAttribute('href'),!!entries.length);
    assert.equal($('clear').disabled,!entries.length);
    const f=data.files.find(file=>file.id===+$('file').value);
    assert.ok(f);
    assert.equal(scene.file,f.id);
    const v2=entries.some(id=>ids.indexOf(id)>=80);
    const direct=entries.length ? entries.some(id=>{
      const route=data.pieces[ids.indexOf(id)].method;
      return route==='stonecutter'||(route==='hearth'&&f.hearth)||(route==='grid'&&f.grid);
    }) : f.grid;
    assert.equal($('method').options[1].disabled,!(direct&&!v2));
    assert.equal($('method').options[2].disabled,!(direct&&v2));
    assert.equal($('method').selectedOptions[0].disabled,false);
    assert.equal($('care').hidden,!f.legacyCost);
    assert.equal($('file-link').hash,'#file-'+f.id);
    assert.equal($('loft').hidden,false);
    assert.equal($('loft').href,'https://wiki.mcmods.esmp.app/mods/grand-workshop/?loftFile='+f.id+'#climbworks-loft');
    assert.equal($('grain').hidden,false);
    assert.equal($('grain').href,'https://wiki.mcmods.esmp.app/mods/grand-workshop/?grainFile='+f.id+'#grain-and-glaze');
    assert.ok($('file-link').textContent.startsWith((f.current?'Complete':'Earlier release')+' #'+f.id));
    assert.equal($('install').hidden,!f.current);
    assert.equal($('install').getAttribute('href'),plans.get(f.id));
    assert.equal($('recipes').href,$('recipe').href);
    const selected=new URL($('recipe').href).searchParams;
    assert.equal(selected.get('file'),String(f.id));
    if(entries.length){
      const bill=new URL($('bill').href);
      assert.equal(bill.origin+bill.pathname,base+'/workshop/');
      assert.equal(bill.hash,'#materials');
      assert.equal(bill.searchParams.get('file'),String(f.id));
      assert.equal(bill.searchParams.get('method'),$('method').value);
      const brush=selected.get('piece');
      assert.equal(bill.searchParams.get('piece'),entries.includes(brush)?brush:entries[0]);
      const want=new Map();
      for(const id of entries)want.set(ids.indexOf(id),(want.get(ids.indexOf(id))||0)+1);
      assert.equal(bill.searchParams.get('list'),(v2?'v2.':'v1.')+[...want].map(([n,k])=>n+'x'+k).join('.'));
      assert.equal($('stock').children.length,want.size);
    }
    return scene;
  };
  return {w,d,$,clicks,select,layers,square,check,close:()=>dom.window.close()};
}
const first=open(address);
let designs=0,files=0;
try{
  const {w,d,$,select,clicks,square,check,layers}=first;
  assert.equal(check().file,10717761);
  assert.equal(check().cells.filter(Boolean).length,18);
  assert.equal($('undo').disabled,true);
  clicks('clear');
  check();
  clicks('undo');
  assert.equal(check().cells.filter(Boolean).length,18);
  clicks('redo');
  assert.equal($('family').options.length,17);
  const search=term=>{$('search').value=term;$('search').dispatchEvent(new w.Event('input'));};
  search('oak'); assert.equal($('results').childElementCount,10);
  search('unavailable design');assert.equal($('results').hidden,true);
  search('brass LATTICE gate');
  assert.equal($('results').childElementCount,1);
  $('search').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter'}));
  assert.equal($('picked').textContent,'Brass Lattice Gate');
  assert.equal($('results').hidden,true);
  select('file',String(data.files.find(f=>f.grid).id));
  select('method','grid');
  layers(0);square(0);check();
  clicks('undo'); assert.equal($('method').value,'grid');
  for(const p of data.pieces){
    select('family',p.id.split(':')[0]);
    select('finish',p.material);
    d.querySelector('[data-piece="'+p.id+'"]').click();
    const sameName=data.pieces.filter(q=>q.material===p.material&&q.design===p.design);
    assert.equal($('picked').textContent,p.material+' '+p.design+(sameName.length>1?' · '+p.family:''));
    assert.equal(new URL($('recipe').href).searchParams.get('piece'),p.id);
    layers(0);
    square(designs%36);
    layers(2);
    square((designs+7)%36);
    assert.equal(check().cells[designs%36],p.id);
    assert.equal(check().upper[(designs+7)%36],p.id);
    designs++;
  }
  assert.equal(check().upper.filter(Boolean).length,36);
  assert.equal(check().cells.filter(Boolean).length,36);
  for(const file of data.files){
    select('file',String(file.id));
    select('method',$('method').options[2].disabled?'table':'direct');
    check();
    files++;
  }
  clicks('erase'); square(7); assert.equal(check().upper[7],null);
  clicks('undo'); assert.ok(check().upper[7]);
  clicks('redo'); assert.equal(check().upper[7],null);
  layers(1);
  assert.equal($('grid').children[0].disabled,true);
  const prior=$('bill').href;
  clicks('power');clicks('gates');assert.equal(check().open,true);
  d.getElementById('turn-right').click();
  assert.equal($('bill').href,prior);
  const copy=open(w.location.href);
  try{assert.deepEqual(copy.check(),check());assert.equal(copy.$('bill').href,prior);}finally{copy.close();}
  for(const sample of ['tools','path','studio','courtyard','forge']){
    const original=w.location.href;
    select('example',sample);clicks('load');
    const {cells,upper}=check();
    const brush=new URL($('recipe').href).searchParams.get('piece');
    assert.ok([...cells,...upper].includes(brush),sample+' should start with a placed design');
    if(sample==='path')assert.equal(brush,'gw_signalworks:limestone_gatepost_lamp');
    const example=w.location.href;
    clicks('undo');check();
    assert.equal($('bill').href,prior);
    assert.equal(w.location.href,original);
    clicks('redo');check();
    assert.equal(w.location.href,example);
    clicks('undo');check();
    assert.equal(w.location.href,original);
  }
  clicks('clear'); check();
  assert.equal($('stock').children.length,0);
  select('example','studio');clicks('load');
  for(const file of data.files){
    select('file',String(file.id));
    if(file.grid)select('method','grid');
    assert.equal($('method').value,file.grid?'grid':'table');
    check();
  }
}finally{first.close();}
// A room link remembers the brush. The materials link must open a recipe in the order.
const custom=open(address);
try{
  const {w,d,$,clicks,select,layers,square,check}=custom;
  const lamp='gw_signalworks:limestone_gatepost_lamp', oven='gw_hearthworks:fired_brick_hearth_oven';
  const current=data.files.find(f=>f.grid&&f.hearth&&f.current);
  const earlier=data.files.find(f=>!f.grid&&!f.hearth&&!f.current);
  const order=(piece,version,method)=>{
    check();
    assert.equal(new URL(w.location.href).searchParams.get('piece'),oven);
    assert.equal(new URL($('recipe').href).searchParams.get('piece'),oven);
    const url=new URL($('bill').href);
    assert.equal(url.searchParams.get('piece'),piece);
    assert.ok(url.searchParams.get('list').startsWith(version+'.'));
    assert.equal(url.searchParams.get('method'),method);
    const page=new JSDOM(recipes,{url:url.href,runScripts:'outside-only'});
    try{
      page.window.drawWorkshopPiece=()=>true;
      for(const name of ['piece-list','pieces'])page.window.eval(read('assets/'+name+'.js'));
      const field=id=>page.window.document.getElementById(id);
      assert.equal(field('piece').value,piece);
      assert.equal(field('release').value,$('file').value);
      assert.equal(field('list-method').value,method);
      assert.equal(field('list-warn').hidden,true);
      assert.equal(field('list-plan').hidden,false);
    }finally{page.window.close();}
  };
  select('example','path');clicks('load');
  select('file',String(current.id));select('method','grid');
  select('family','gw_hearthworks');select('finish','Fired Brick');
  d.querySelector('[data-piece="'+oven+'"]').click();
  order(lamp,'v1','grid');
  layers(2);square(0);order(oven,'v2','direct');
  select('file',String(earlier.id));order(oven,'v2','table');
  clicks('erase');square(0);order(lamp,'v1','table');
  clicks('undo');order(oven,'v2','table');
  clicks('redo');order(lamp,'v1','table');
  clicks('clear');check();
  layers(2);square(12);
  select('family','gw_signalworks');select('finish','Limestone');
  d.querySelector('[data-piece="'+lamp+'"]').click();
  check();
  assert.equal(new URL($('bill').href).searchParams.get('piece'),oven);
}finally{custom.close();}
// Stock buttons are reused across edits. Their target must follow current occupancy.
const forge=open(address);
try{
  const {d,$,select,clicks,layers,square,check}=forge;
  const stock=name=>[...$('stock').children].find(b=>b.textContent.includes(name));
  const choose=(button,layer)=>{
    button.click();
    assert.equal(check().layer,layer,button.textContent);
    assert.equal(d.querySelector('[data-layer="'+layer+'"]').getAttribute('aria-pressed'),'true');
    assert.ok($('prompt').textContent.startsWith(layer===2?'Overhead':'Floor'));
    for(const id of ['erase','spin'])assert.equal($(id).getAttribute('aria-pressed'),'false');
  };
  const chimney='Fired Brick Chimney Stack',vent='Copper Vent Grille',ring='Copper Pendant Ring';
  select('example','forge');clicks('load');
  const original=check();
  assert.equal(original.cells[1],'gw_hearthworks:fired_brick_tall_stove');
  assert.equal(original.cells[2],'gw_hearthworks:fired_brick_forge_hearth');
  for(const [name,i]of [[chimney,1],[vent,2]]){
    layers(1);choose(stock(name),2);
    square(i);assert.deepEqual(check().cells,original.cells);
    square(i+6);assert.equal(check().upper[i+6],original.upper[i]);
    assert.deepEqual(check().cells,original.cells);
  }
  select('file','9366577');clicks('erase');choose(stock(chimney),2);
  select('file','10268495');clicks('spin');choose(stock(vent),2);
  const reused=stock(chimney);
  choose(reused,2);layers(0);square(18);
  assert.equal(stock(chimney),reused);
  for(const layer of [0,2,1]){layers(layer);choose(reused,layer===1?0:layer);}
  layers(2);clicks('erase');
  for(const i of [1,4,7])square(i);
  assert.equal(stock(chimney),reused);choose(reused,0);
  clicks('undo');choose(reused,2);
  clicks('redo');choose(reused,0);
  // A ceiling fitting placed on the floor is the reverse case.
  const pendant=stock(ring);
  choose(pendant,2);layers(0);square(6);
  layers(1);choose(pendant,2);clicks('erase');square(19);square(22);
  assert.equal(stock(ring),pendant);choose(pendant,0);
  clicks('clear');check();assert.equal($('stock').childElementCount,0);
  // Search and palette choices still suggest the design's usual layer.
  select('family','gw_hearthworks');select('finish','Fired Brick');
  d.querySelector('[data-piece="gw_hearthworks:fired_brick_chimney_stack"]').click();
  assert.equal(check().layer,0);
  layers(2);square(3);layers(0);choose(stock(chimney),2);
  assert.equal(check().cells.filter(Boolean).length,0);
}finally{forge.close();}
// A card opens the filled studio. A selected recipe opens a blank board with its own brush.
let cards=0;
for(const f of data.files){
  const test=open(address+'?file='+f.id);
  try {
    assert.equal(test.$('editor').hidden,false);
    assert.equal(test.$('alert').hidden,true);
    assert.equal(test.$('share').disabled,false);
    const state=test.check();
    assert.equal(state.file,f.id);
    assert.equal(state.cells.filter(Boolean).length,18);
    assert.equal(state.upper.filter(Boolean).length,0);
    const plan=test.w.workshopRoomPlan(data);
    let shared;
    Object.defineProperty(test.w.navigator,'clipboard',{value:{writeText:href=>{shared=href;}}});
    test.clicks('share');
    const decoded=plan.decode(shared);
    assert.equal(decoded.file.id,f.id);
    assert.deepEqual([...decoded.cells],state.cells);
    assert.equal(decoded.method,'table');
    cards++;
  } finally {test.close();}
}
const empty=open(address+'?file=10269615&piece=gw_storage%3Awalnut_cabinet');
try{
  assert.equal(empty.check().cells.filter(Boolean).length,0);
  assert.equal(empty.$('file').value,'10269615');
  assert.equal(empty.$('picked').textContent,'Walnut Cabinet');
} finally {empty.close();}
const malformed=['?file=9967528&piece=x','?file=99999999','?file=9967528&piece=gw_storage:walnut_cabinet&view=1',
  '?file=9967528&file=9967528','?file=9967528&file=9366577','?file=9967528&from=x','?file=09967528',
  '?file=10269619','?file=9983898','?file=','?file=9366577&','?file=9366577&piece='];
for(const bad of malformed){
  const test=open(address+bad);
  try{
    assert.equal(test.$('alert').hidden,false);
    assert.equal(test.$('share').disabled,true);
    assert.equal(test.$('editor').hidden,true);
    assert.equal(test.$('file').value,'');
    for(const id of ['bill','install','recipe','recipes','file-link'])assert.equal(test.$(id).hasAttribute('href'),false);
    test.select('file','9366577');
    assert.equal(test.$('editor').hidden,false);
    assert.equal(test.check().file,9366577);
    test.square(5);
    assert.equal(test.$('alert').hidden,true);
    assert.equal(test.$('share').disabled,false);
    test.check();
  }finally{test.close();}
}
console.log(JSON.stringify({designs,files,layers:2,cards,malformed:malformed.length,maxPieces:72}));
