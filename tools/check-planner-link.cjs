// Check conflicting install links with the production catalog and planner UI.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const html = read('install/index.html'), script = read('assets/install.js');
const base = 'https://mcmods.esmp.app/install/?';
const errors = [], events = [];
const counts = {checked:0, recovered:0, reopened:0};
const origin = 'game=1.21.1&loader=Fabric&mods=cinder-tyrant';
function visit(query) {
  const console = new VirtualConsole().on('jsdomError',e => errors.push(e.message));
  const {window:w} = new JSDOM(html, {url:base+query, runScripts:'outside-only',virtualConsole:console});
  const get = id => w.document.getElementById(id);
  const copies = [];
  w.fetch = () => {events.push('fetch'); throw Error('unexpected network request');};
  w.navigator.clipboard = {writeText:async text => copies.push(text)};
  w.eval(script);
  const ids = id => Array.from(get(id||'required').children,n => +n.dataset.file);
  const check = field => {
    counts.checked++;
    assert.equal(get('notice').dataset.reviewField, field, query);
    assert.deepEqual(ids(),[]);
    assert.deepEqual(ids('extra-list'),[]);
    assert.ok(get('utils').hidden && get('runtime').hidden);
    assert.equal(get('link-alert').hidden,false);
    assert.equal(get('find-apply').disabled,true);
    for(const id of ['copy-list','share']) {assert.ok(get(id).disabled); get(id).click();}
    assert.deepEqual(copies,[]);
    assert.equal(w.location.search,'?'+query.split('#')[0]);
    assert(!get('notice').querySelector('img,script,iframe'));
    assert(!get('notice').textContent.includes('unknown-item'));
    assert(!w.document.querySelector('#downloads a[href*="/download/"]'));
  };
  const pick = label => {
    const button = [...get('notice').querySelectorAll('button')].find(b => b.textContent.includes(label));
    assert(button,query+' '+label+' '+get('notice').textContent);
    button.click();
  };
  return {w,get,ids,check,pick,close:()=>w.close()};
}
function recovered(p,expected,side='player'){
  assert.deepEqual(p.ids(),expected);
  assert(!p.get('utils').hidden && p.get('link-alert').hidden);
  assert.equal(p.get('host').checked,side==='server');
  assert.equal(p.get('player').checked,side==='player');
  assert(!p.get('share').disabled && !p.get('copy-list').disabled);
  const q = new URL(p.w.location.href).searchParams;
  for (const key of ['game','loader','mods','side','api']) assert(q.getAll(key).length<=1);
  assert.equal(q.get('side')||'player',side);
  assert(!q.has('tracking'));
  counts.recovered++;
  const again = visit(q.toString());
  assert.deepEqual(again.ids(),expected);
  assert.equal(again.get('host').checked,side==='server');
  assert(again.get('link-alert').hidden);
  counts.reopened++;
  again.close();
  p.close();
}
const regular = [6941910,9964750];
for (const [append, field, choice] of [
  ['game=26.3','game','Use 1.21.1'],['game=1.21.1','game','Use 1.21.1'],
  ['loader=Forge','loader','Use Fabric'],['loader=','loader','Use Fabric'],
  ['mods=carry-quarry','mods','Use Cinder Tyrant'],['mods=unknown-item','mods','Use Cinder Tyrant'],
  ['mods=cinder-tyrant','mods','Use Cinder Tyrant'],['mods=__proto__','mods','Use Cinder Tyrant'],
  ['side=player&side=server','side','Player'],['side=local','side','Player'],
  ['api=9999999','api','#6941910'],['api=8786256&api=6941910','api','#6941910'],
  ['api=%3Cimg%3E','api','#6941910'],['api=','api','#6941910']
]) {
  const p = visit(origin+'&'+append+'&tracking=hidden#downloads');
  p.check(field);
  p.pick(choice);
  recovered(p,regular);
}
{
  const p = visit(origin+'&game=1.20.1&loader=NeoForge&side=player&side=server&mods=carry-quarry&api=8786256#find');
  for(const [field,choice] of [['game','Use 1.21.1'],['loader','Use Fabric'],['side','Dedicated server'],['mods','Use Cinder Tyrant'],['api','#8786256']]){
    p.check(field);
    p.pick(choice);
  }
  recovered(p,[8786256,9964750],'server');
}
{
  const p = visit('game=1.20.1&loader=Fabric&mods=cinder-tyrant,praseodymium&side=server&side=player');
  p.check('side');
  p.pick('Dedicated server');
  recovered(p,[8784061,9966262],'server');
}
{
  const p = visit('game=1.21.1&loader=Fabric&mods=cinder-tyrant,unknown-item&api=8786256');
  p.check('unknown');
  p.pick('Keep recognized choices');
  p.check('api');
  p.pick('#8786256');
  recovered(p,[8786256,9964750]);
}
for(const [field,query,value] of [['game','game=&loader=Fabric','1.21.1'],['loader','game=1.21.1&loader=invalid','Fabric']]) {
  const p = visit(query+'&mods=cinder-tyrant');
  p.check(field);
  p.get(field).value=value;
  p.get(field).dispatchEvent(new p.w.Event('change'));
  recovered(p,regular);
}
{
  const p = visit(origin+'&side=server&side=player&game=1.20.1&api=not-a-file');
  p.check('game');
  p.get('clear').click();
  assert.deepEqual(p.ids(),[]);
  assert(p.get('link-alert').hidden && p.get('player').checked);
  assert.equal(p.w.location.search,'?loader=Fabric');
  p.close();
}
for(const extra of ['', '&side=player', '&api=6941910', '&api=8786256']){
  const p = visit(origin + extra);
  assert(p.get('link-alert').hidden);
  assert.deepEqual(p.ids(),extra==='&api=8786256'?[8786256,9964750]:regular);
  p.close();
}
assert.deepEqual(errors,[]);
assert.deepEqual(events,[]);
console.log(JSON.stringify(counts));
