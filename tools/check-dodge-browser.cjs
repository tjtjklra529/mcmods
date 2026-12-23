// Offline controller checks. Drive the rendered page with DOM events and a manual animation clock.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const html = read('dodge/index.html'), base = 'https://mcmods.esmp.app';
const totals = {sessions:0, wins:0, losses:0, reviews:0, pauses:0, frames:0};
const close = (x,y) => assert.ok(Math.abs(x-y)<1e-7, x+' != '+y);

function visit(query='') {
  totals.sessions++;
  const errors = [];
  const virtualConsole = new VirtualConsole().on('jsdomError', e=>errors.push(e.cause || e));
  const w = new JSDOM(html, {url:base+'/dodge/'+query, runScripts:'outside-only', virtualConsole}).window;
  const doc = w.document, $ = id=>doc.getElementById('d-'+id), text = id=>$(id).textContent;
  const board = doc.querySelector('.d-board'), button = a=>doc.querySelector('button[data-attack="'+a+'"]');
  const params = ()=>Object.fromEntries(new URL(w.location.href).searchParams);
  let now=1000, token=0, hidden=false;
  const pending = new Map(), captures = [];
  w.performance.now = ()=>now;
  w.requestAnimationFrame = fn=>{pending.set(++token,fn); return token;};
  w.cancelAnimationFrame = n=>pending.delete(n);
  Object.defineProperty(doc,'hidden',{get:()=>hidden});
  $('map').setPointerCapture = id=>captures.push(id);
  // Half-size court, offset from the viewport origin, so raw screen coordinates won't pass.
  $('map').getBoundingClientRect = ()=>({left:17,top:29,width:276,height:240});
  const scripts = [...doc.scripts].map(s=>new URL(s.src || base).pathname).filter(p=>p.startsWith('/assets/dodge')||p==='/assets/hunt-core.js');
  assert.deepEqual(scripts,['/assets/hunt-core.js','/assets/dodge-math.js','/assets/dodge.js']);
  for (const src of scripts) w.eval(read(src.slice(1)));
  assert.equal(doc.querySelector('.d-court').hidden,false);
  function mode(name) {
    assert.deepEqual(errors,[]);
    assert.equal(board.dataset.mode,name);
    assert.equal(pending.size,name==='run'?1:0);
    assert.equal($('jump').disabled,name!=='run');
    assert.equal($('review').hidden,name!=='over');
    assert.equal($('next').hidden,name!=='over');
    assert.equal($('tempo').disabled,name==='run');
    assert.equal($('rage').disabled,name==='run'||name==='pause');
    for (const a of ['slam','marks','lanes']) assert.equal(button(a).disabled,name==='run');
    if(name==='pause') totals.pauses++;
  }
  function frame(ms) {
    now+=ms; totals.frames++;
    for (const [id,fn] of [...pending]) if(pending.delete(id)) fn(now);
    assert.deepEqual(errors,[]);
  }
  function ticks(n,ms=50) {for(let i=0;i<n;i++) frame(ms);}
  function key(code,options={},target=doc.body) {
    return !target.dispatchEvent(new w.KeyboardEvent('keydown',{code,bubbles:true,cancelable:true,...options}));
  }
  const up = code=>doc.body.dispatchEvent(new w.KeyboardEvent('keyup',{code,bubbles:true}));
  function pointer(type,x,y,pointerId=1,id='map') {
    $(id).dispatchEvent(new w.PointerEvent(type,{bubbles:true,pointerType:'touch',pointerId,
      clientX:17+x/2,clientY:29+y/2,button:0}));
    assert.deepEqual(errors,[]);
  }
  function visibility(value) {
    hidden=value;
    doc.dispatchEvent(new w.Event('visibilitychange'));
  }
  function at(x,y,id='token') {
    const [,a,b] = $(id).getAttribute('transform').match(/^translate\((\S+) (\S+)\)$/);
    close(Number(a),x); close(Number(b),y);
  }
  function seek(t) {
    $('seek').value=String(t);
    $('seek').dispatchEvent(new w.Event('input',{bubbles:true}));
    assert.equal(text('point'),'Tick '+t+' / '+$('seek').max);
    assert.equal($('seek').getAttribute('aria-valuetext'),'Tick '+t+'. '+text('reading'));
    const trace = $('trace').querySelector('polyline');
    assert.equal(trace ? trace.getAttribute('points').split(' ').length : 0,t ? t+1 : 0);
    if(t<Number($('seek').max)) {
      assert.equal(text('status'),'Review');
      assert.equal(board.dataset.outcome,'review');
    }
    totals.reviews++;
  }
  function result(streak,reason) {
    mode('over');
    const status = streak ? 'Dodged' : 'Hit';
    assert.equal(text('status'),status);
    assert.equal(board.dataset.outcome,streak?'clear':'hit');
    assert.equal(text('streak'),'Streak '+streak);
    assert.equal(text('clock'),'Impact');
    assert.equal($('seek').value,$('seek').max);
    assert.match(text('tip'),reason);
    assert.equal(text('report'),status+'. '+text('tip')+' Streak '+streak+'.');
    totals[streak?'wins':'losses']++;
  }
  function done() {assert.deepEqual(errors,[]); w.close();}
  mode('ready');
  return {w,$,text,button,params,mode,frame,ticks,key,up,pointer,captures,visibility,at,seek,result,done};
}

function circuit(server) {
  const file=server?'10227676':'10267477', edition=server?'mod':'server';
  const slug=server?'cinder-tyrant-server-edition':'cinder-tyrant';
  const labels=server?['Cinder Slam','Ashfall','Flame Lanes']:['Faultbreaker','Cinder Eruption','Furnace Volley'];
  // A known release determines the edition even if the optional edition hint disagrees.
  const {w,$,text,params,mode,ticks,key,up,at,seek,result,done}=visit('?file='+file+'&edition='+edition);
  const project=base+'/projects/'+slug+'/';
  assert.equal($('project').href,project);
  const returnTo=project+'?q='+file+(server?'':'&game=1.21.1')+'#file-'+file;
  assert.equal($('file').href,returnTo);
  assert.equal(text('file'),(server?'Paper · 1.21.9 / 1.21.10':'Quilt · 1.21.1')+' · #'+file);
  assert.equal($('switch').href,base+'/dodge/'+(server?'':'?edition=server'));
  if(server) {
    assert.equal($('game').value,'');
    assert($('guide').hidden&&!$('guide').hasAttribute('href'));
    assert($('hunt').hidden&&!$('hunt').hasAttribute('href'));
  } else {
    assert.equal($('guide').href,'https://wiki.mcmods.esmp.app/mods/'+slug+'/?mc=1.21.1&loader=Quilt&file='+file+'&reward='+file+'#dodge-map');
  }
  assert.equal(text('name'),labels[0]);
  assert.equal($('window').hidden,false);
  at(276,168);
  assert.ok(key('Enter')); mode('run');
  assert.ok(key('KeyW')); ticks(14); up('KeyW'); ticks(21); result(1,/six-block/);
  seek(0); at(276,168); seek(13); assert.match(text('reading'),/In range/);
  seek(14); assert.match(text('reading'),/Outside/); seek(35);
  assert.equal(text('status'),'Dodged');
  $('next').click(); mode('ready');
  assert.equal(text('name'),labels[1]);
  assert.deepEqual(params(),{file,edition,attack:'marks',rage:'1'});
  assert.equal($('zones').querySelectorAll('g').length,3);
  assert.equal($('ragebox').hidden,false);
  $('go').click(); key('ArrowDown'); ticks(12); up('ArrowDown'); ticks(28);
  result(2,/three fixed circles/);
  $('next').click(); mode('ready'); assert.equal(text('name'),labels[2]);
  assert.deepEqual(params(),{file,edition,attack:'lanes'});
  assert.equal($('zones').querySelectorAll('rect').length,3);
  $('go').click(); key('KeyA'); ticks(7); up('KeyA'); ticks(33);
  result(3,/gap/); at(276-1.54*24,204);
  $('go').click(); ticks(40); result(0,/lane caught/);
  $('next').click(); mode('ready'); assert.equal(text('name'),labels[0]);
  assert.equal(w.document.activeElement,$('go'));
  assert.equal(w.history.length,1);
  assert.deepEqual(params(),{file,edition,attack:'slam'});
  assert.equal($('file').href,returnTo);
  done();
}

function jumping() {
  const {$,text,key,pointer,ticks,result,seek,done}=visit();
  assert.equal(text('file'),'Get the mod');
  $('go').click();
  for(let left=35;left>0;left--) {
    assert.equal(text('status'),left<=8 && left>=3?'Jump!':'Dodge');
    ticks(1);
  }
  result(0,/whole circle/);
  for(const left of [9,8,6,3,2]) {
    $('go').click(); ticks(35-left);
    if(left===8) pointer('pointerdown',0,0,1,'jump');
    else if(left===6) $('jump').click();
    else assert.ok(key('Space'));
    ticks(1); assert.equal(text('position'),'Feet +0.42 blocks');
    assert.equal(text('status'),'Dodge');
    ticks(left-1);
    if(left===9) result(0,/Too early/);
    else if(left===2) result(0,/Too late/);
    else result([8,6,3].indexOf(left)+1,/feet cleared/);
  }
  seek(33); assert.equal(text('position'),'3 blocks out');
  seek(34); assert.equal(text('position'),'Feet +0.42 blocks');
  seek(35); assert.equal(text('status'),'Hit');
  done();
}

function touch() {
  const {$,text,params,mode,pointer,captures,ticks,key,at,result,done}=visit('?edition=server&attack=marks&rage=0');
  assert.equal(text('file'),'Get Server Edition');
  assert.equal(text('name'),'Ashfall');
  assert.equal($('zones').querySelectorAll('g').length,1);
  assert.equal($('rage').checked,false);
  // A tap three blocks east escapes one mark, but ends in a side mark when enraged.
  for(const enraged of [false,true]) {
    if(enraged) $('rage').click();
    assert.equal(params().rage,enraged?'1':'0');
    $('go').click(); mode('run');
    pointer('pointerdown',348,252); pointer('pointerup',348,252);
    ticks(1); at(276+24*.22,252);
    ticks(13); at(348,252); assert.equal($('target').getAttribute('visibility'),'hidden');
    ticks(26); at(348,252);
    if(enraged) result(0,/side mark/); else result(1,/original mark/);
  }
  $('next').click(); $('go').click();
  pointer('pointerdown',180,204,2);
  pointer('pointerdown',276,180,3); pointer('pointermove',276,180,3);
  at(180,204,'target');
  pointer('pointermove',312,204,2); pointer('pointerup',312,204,2);
  pointer('pointermove',190,204,2); at(312,204,'target');
  assert.deepEqual(captures,[1,1,2]);
  ticks(40); result(1,/gap/); at(312,204);
  $('go').click(); pointer('pointerdown',-100,-100,4); at(30,444-17.3*24,'target');
  pointer('pointercancel',0,0,4); pointer('pointermove',300,300,4); at(30,444-17.3*24,'target');
  key('ArrowRight'); assert.equal($('target').getAttribute('visibility'),'hidden');
  ticks(1); at(276+.22*24,204);
  ticks(39); result(2,/outside the fan/);
  done();
}

function timing() {
  const {w,$,text,button,mode,frame,ticks,key,visibility,at,result,done}=visit();
  assert.equal(key('Enter',{},$('tempo')),false);
  assert.equal(key('Enter',{ctrlKey:true}),false);
  mode('ready');
  $('tempo').value='0.5'; $('go').click();
  key('KeyW'); key('ArrowRight'); frame(99); at(276,168); frame(1);
  const delta=.22*24/Math.SQRT2;
  at(276+delta,168-delta); frame(250); at(276+3*delta,168-3*delta);
  key('Space'); assert.ok(key('Escape')); mode('pause');
  frame(4000); assert.match(text('clock'),/^32 ticks/);
  $('tempo').value='0.25'; $('go').click(); mode('run');
  frame(99); assert.match(text('clock'),/^32 ticks/);
  frame(1); assert.match(text('clock'),/^31 ticks/);
  at(276+3*delta,168-3*delta); assert.doesNotMatch(text('position'),/Feet/);
  key('KeyR'); mode('run'); at(276,168); ticks(1,200);
  assert.match(text('clock'),/^34 ticks/);
  key('KeyR',{repeat:true}); assert.match(text('clock'),/^34 ticks/);
  $('go').click(); mode('pause'); $('go').click();
  w.dispatchEvent(new w.Event('blur')); mode('pause');
  $('go').click(); visibility(true); mode('pause'); visibility(false);
  assert.equal(text('status'),'Paused');
  $('go').click(); frame(350); mode('run'); frame(351); mode('pause');
  assert.match(text('clock'),/^33 ticks/);
  button('marks').click(); mode('ready'); assert.equal(text('name'),'Cinder Eruption');
  $('go').click(); button('lanes').click(); assert.equal(text('name'),'Cinder Eruption');
  ticks(39,200); mode('run'); assert.match(text('clock'),/^1 tick /);
  ticks(1,200); result(0,/2\.5 blocks/);
  done();
}

function invalid() {
  for(const file of ['10267488','__proto__','9999999999','%3Csvg%3E']) {
    const {$,text,done}=visit('?file='+file+'&attack=unknown&edition=unknown');
    assert.equal(text('name'),'Faultbreaker');
    assert.equal($('file').href,base+'/projects/cinder-tyrant/');
    assert.match(text('file'),/unavailable/);
    done();
  }
  const {text,button,done}=visit('?attack=lanes&edition=server');
  assert.equal(text('name'),'Flame Lanes');
  assert.equal(button('lanes').getAttribute('aria-pressed'),'true');
  done();
}

function releases(){
  const file='9984337',game='1.21.7',loader='Spigot';
  const shared=new URLSearchParams({file,game,loader,players:'6',shards:'4',spare:'1',hearts:'2',powder:'8'});
  {
    const {w,$,text,button,params,done}=visit('?'+shared+'&from=hunt&log=private&utm_source=test');
    assert.equal(text('hunt'),'Back to hunt');
    const plan=base+'/hunt/?'+shared;
    assert.equal($('hunt').href,plan);
    button('lanes').click();
    assert.equal($('hunt').href,plan);
    const choose=(key,value)=>{
      $(key).value=value;
      $(key).dispatchEvent(new w.Event('change'));
    };
    choose('game','1.21.8');
    choose('loader','CraftBukkit');
    assert.equal(params().attack,'lanes');
    assert.equal(text('hunt'),'Plan a hunt');
    assert.equal($('hunt').href,plan.replace(game,'1.21.8').replace(loader,'CraftBukkit'));
    const guide=$('guide').href;
    assert(guide.endsWith('?mc=1.21.8&loader=CraftBukkit&file='+file+'&reward='+file+'#dodge-map'));
    choose('loader','');
    assert.equal($('guide').href,guide.replace('&loader=CraftBukkit',''));
    choose('game',game);choose('loader',loader);
    assert.equal($('hunt').href,plan);
    assert.equal(text('hunt'),'Back to hunt');
    done();
  }
  for(const query of ['game=1.21.8&game=1.21.7','game=1.0','game=1.21.7&loader=Fabric',
    'game=1.21.7&loader=Paper&loader=Spigot','game=1.21.7&loader=']){
    const {$,done}=visit('?file='+file+'&'+query);
    for (const id of ['guide','hunt']) assert($(id).hidden&&!$(id).hasAttribute('href'));
    done();
  }
  for(const invalid of ['players=0','players=65','players=02','players=2&players=3','gold=1','craft=2','spare=1000','powder=-1']){
    const {$,text,done}=visit('?file='+file+'&game='+game+'&from=hunt&shards=3&'+invalid);
    assert.equal($('hunt').search,'?file='+file+'&game='+game);
    assert.match(text('match'),/fresh plan/);
    done();
  }
  const {$,text,done}=visit('?file=9984337&file=10227148&game=1.21.7');
  assert($('hunt').hidden&&!$('hunt').hasAttribute('href'));
  assert.match(text('file'),/unavailable/);
  done();
}

releases();
circuit(false);
circuit(true);
jumping();
touch();
timing();
invalid();
console.log(JSON.stringify(totals));
