// Compare the final browser script with a separate one-item-at-a-time handout.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const html=read('hunt/index.html'),js=read('assets/hunt-core.js'),ui=read('assets/hunt.js');
const core=require('../assets/hunt-core.js');
const score=Function('core',ui.slice(ui.indexOf('  function score('),ui.indexOf('  function fightLog('))+';return score;')(core);
const book=JSON.parse(html.split('id="h-files">')[1].split('</script>')[0]);
let samples=0,files=0,choices=0;
const errors=[],base='https://mcmods.esmp.app/hunt/';
function open(q='',blocked=false){
  const vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
  const w=new JSDOM(html,{url:new URL(q,base).href,runScripts:'outside-only',virtualConsole:vc}).window;
  if (blocked) Object.defineProperty(w,'sessionStorage',{get(){throw Error('disabled');}});
  w.eval(js);w.eval(ui);
  const el=k=>w.document.getElementById('h-'+k);
  return {w,el,hit:k=>el(k).click(),text:k=>el(k).textContent,set:(k,v)=>{
    const x=el(k);x.value=String(v);
    x.dispatchEvent(new w.Event(x.tagName==='SELECT'?'change':'input'));
  }};
}
function check(rule,c,log){
  const p=core.calculate(rule,c);
  let balance=p.make+c.sigils,shards=c.heldShards,wins=0;
  let received=Array(c.players).fill(0),seat=0,crafts=0,extra=0;
  function one(){
    if (received[seat]<c.each) {received[seat]++;seat=(seat+1)%c.players;}
    else if (crafts<c.craft) crafts++;
    else extra++;
  }
  for(let i=0;i<c.hearts;i++)one();
  for(const entry of log){
    balance--;
    if (entry==='F')continue;
    wins++;
    if ('HB'.includes(entry))one();
    if ('SB'.includes(entry))shards++;
  }
  const t=score(rule,c,p,log);
  assert.deepEqual(t.portions.flatMap(([a,b,n])=>Array(b-a+1).fill(n)),received);
  assert.equal(t.next,received.findIndex((n,i)=>n<c.each&&i===seat)+1);
  assert.equal(t.crafts,crafts);
  assert.equal(t.extra,extra);
  assert.equal(t.held,shards);
  assert.equal(t.hearts,received.reduce((a,b)=>a+b,0)+crafts+extra);
  assert.equal(t.wins,wins);
  let remain=c.craft-crafts+received.reduce((a,b)=>a+c.each-b,0);
  assert.equal(t.left,Math.max(remain,c.shards-shards));
  assert.equal(t.stock-t.spentExtra,balance);
  assert.equal(t.missing,Math.max(0,t.left-Math.max(0,balance)));
  samples++;
}
for(const [id,f] of Object.entries(book)){
  files++;
  const full=['server','equip'].includes(f.rule);
  for(const game of f.games)for(const loader of f.loaders){
    const q='?'+new URLSearchParams({file:id,game,loader,spare:1,hearts:1});
    const {w,el,text,hit,set}=open(q);
    const link=new URL(el('loot').href);
    assert.equal(link.hostname,'wiki.mcmods.esmp.app');
    assert.equal(link.hash,'#your-rewards');
    assert.equal(link.searchParams.get('reward'),id);assert.equal(link.searchParams.get('mc'),game);
    assert.equal(link.searchParams.get('loader'),loader);
    assert.equal(link.searchParams.get('file'),id);
    assert.equal(link.pathname,'/mods/cinder-tyrant'+(f.rule==='server'?'-server-edition':'')+'/');
    assert.equal(el('run').hidden,false);assert.equal(el('heart-only').hidden,!full);
    assert.match(text('next'),/Player 2$/);
    const url=w.location.href;
    hit('failed');hit('none');
    assert.equal(text('left'),'2 wins left · 1 win in 2 summons');
    assert.match(text('short'),/Bring 1 more Sigil/);
    hit('undo');assert.equal(text('short'),'');
    if(full){hit('shard-only');assert.match(text('lot'),/1 collected/);hit('undo');hit('heart-only');}
    else hit('won');
    assert.match(text('next'),/Player 3$/);hit('won');assert.equal(text('next'),'Goals covered');
    assert.equal(w.location.href,url);
    set('qty-players','');assert(el('run').hidden&&el('skip').hidden);assert(!el('loot').hasAttribute('href'));
    set('qty-players',4);assert.match(text('next'),/Player 2$/);assert.equal(text('last'),'');
    set('qty-players',3);assert.equal(text('next'),'Goals covered');
    hit('clear');hit('cancel');assert(text('last'));hit('clear');hit('clear');assert.equal(text('last'),'');
    assert.equal(w.sessionStorage.length,0);
    choices++;w.close();
  }
}
let random=801;
const pick=n=>(random=(random*16807)%2147483647)%n;
for(const rule of Object.keys(core.products)){
  const loot=core.supports(rule,'shards'),codes=loot?'BHSNF':'HNF';
  for(let i=0;i<5000;i++){
    const c={...core.defaults,players:1+pick(64),each:pick(8),craft:rule==='server'?0:pick(14),
      hearts:pick(90),sigils:pick(100),spare:pick(5),shards:loot?pick(60):0,heldShards:loot?pick(8):0};
    check(rule,c,Array.from({length:pick(110)},()=>codes[pick(codes.length)]).join(''));
  }
  check(rule,{...core.defaults,players:64,each:999,craft:rule==='server'?0:999},'H'.repeat(65000));
  for (const bad of [false,null,1,'<script>','!','N\n',...(loot?[]:['S','B'])])assert.throws(()=>score(rule,core.defaults,{},bad),RangeError);
}
const e=open('?file=9984337&game=1.21.8&loader=Spigot&shards=5',true);
e.hit('won');e.hit('won');e.hit('won');assert.match(e.text('next'),/Shards/);
assert.match(e.text('save'),/until you reload/);e.set('game','1.21.11');assert(e.el('run').hidden);
e.set('game','1.21.8');assert.match(e.text('next'),/Shards/);e.w.close();
assert.deepEqual(errors,[]);assert.equal(files,184);
console.log(JSON.stringify({files,choices,samples}));
