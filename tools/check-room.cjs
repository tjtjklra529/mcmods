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
// Both editors share the complete order. Stored v1 links still use the first 80.
assert.deepEqual(data,parse(recipes));
assert.equal(data.files.length,76);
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
    assert.equal(new URL($('recipe').href).searchParams.get('file'),String(f.id));
    if(entries.length){
      const bill=new URL($('bill').href);
      assert.equal(bill.origin+bill.pathname,base+'/workshop/');
      assert.equal(bill.hash,'#materials');
      assert.equal(bill.searchParams.get('file'),String(f.id));
      assert.equal(bill.searchParams.get('method'),$('method').value);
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
    select('example',sample);clicks('load');check();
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
for(const bad of ['?file=9967528&piece=x','?file=9967528','?file=9967528&piece=gw_storage:walnut_cabinet&view=1']){
  const test=open(address+bad);
  try{
    assert.equal(test.$('alert').hidden,false);
    assert.equal(test.$('share').disabled,true);
    assert.equal(test.$('bill').hasAttribute('href'),false);
    test.square(5);
    assert.equal(test.$('alert').hidden,true);
    assert.equal(test.$('share').disabled,false);
    test.check();
  }finally{test.close();}
}
console.log(JSON.stringify({designs,files,layers:2,malformed:3,maxPieces:72}));
