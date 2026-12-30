'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {JSDOM} = require('jsdom');
const {review, catalog, identify} = require('../assets/install.js');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const {index, pins, sizes} = catalog(data);
const report = ids => review(data,index,ids);
assert.equal(index.size,678);
const primaries = [...index.keys()].filter(id => index.get(id).pairs);
assert.equal(primaries.length,549);
for (const id of index.keys()) {
  const [size,sha] = pins[id];
  assert.deepEqual(identify(pins,sizes.get(size),size,sha),[id]);
  assert.deepEqual(identify(pins,sizes.get(size),size,'0'.repeat(64)),[]);
  assert.deepEqual(identify(pins,sizes.get(size),size+1,sha),[]);
  assert.equal(report([id]).targets.length,index.get(id).pairs?.length || 0);
  assert.equal(report([id,id]).repeats.size,0);
}
assert.equal(primaries.filter(id => report([id]).oldEdition).length,9);
assert.deepEqual(report([9751439,6941910]).targets.sort(),['26.3|Fabric','26.3|Quilt']);
assert.deepEqual(report([6941910,9972876]).targets,[]);
assert.equal(report([9854895,9964750]).canPlan,false);
assert.equal(report([6941910,8786256]).repeats.size,2);
assert.equal(report([10268495,9126878]).overlap,true);
assert.equal(report([9854564,9126878]).overlap,false);
assert.equal(report([8907285]).canPlan,false);
const counts = {mixed:0, duplicate:0, overlap:0, unknown:0, ready:0};
for (const [i,a] of primaries.entries()) for (const b of primaries.slice(i+1)) {
  const r = report([a,b]);
  if (!r.targets.length) counts.mixed++;
  else if (r.repeats.size) counts.duplicate++;
  else if (r.overlap) counts.overlap++;
  else if (r.oldEdition) counts.unknown++;
  else {
    assert.ok(r.canPlan);
    for (const key of r.choices) assert.ok(data.rows[r.targets[0]][key]);
    counts.ready++;
  }
}
assert.equal(Object.values(counts).reduce((a,b) => a+b),primaries.length*(primaries.length-1)/2);

async function exercise() {
  const fake = structuredClone(data);
  const bytes = id => Buffer.from('fake archive ' + id);
  const samples = [9751439,9854895,9964750,9982079,6941910,8786256,9972876,10268495,9126878,9858219,8907285,10267477];
  for (const id of samples) {
    const b = bytes(id), pin = [b.length,crypto.createHash('sha256').update(b).digest('hex')];
    if (fake.history[id]) fake.history[id].pin = pin;
    else fake.pins[id] = pin;
  }
  const dom = new JSDOM(html,{url:'https://mcmods.esmp.app/install/#check',runScripts:'outside-only'});
  const w = dom.window, d = w.document;
  const one = q => d.querySelector(q), all = q => [...d.querySelectorAll(q)];
  const tick = () => new Promise(resolve => setTimeout(resolve,3));
  one('#plan-data').textContent = JSON.stringify(fake);
  w.eval(read('assets/install.js'));
  assert.ok(one('#check').open);
  const file = id => ({name:'<img onerror=evil> secret-' + id + (data.extras[id] ? '.zip' : '.jar'),size:bytes(id).length,arrayBuffer:async () => bytes(id)});
  function select(...files) {
    const input = one('#owned-files');
    Object.defineProperty(input,'files',{value:files.map(f => typeof f === 'number' ? file(f) : f),configurable:true});
    input.dispatchEvent(new w.Event('change'));
  }
  async function check(...files) {
    select(...files);
    for(let i=0;i<100 && all('#owned-results li').length !== files.length;i++) await tick();
    assert.equal(all('#owned-results li').length,files.length);
    assert.equal(one('#owned-results img'),null);
    assert.ok(!w.location.href.includes('secret'));
    assert.equal(w.localStorage.length + w.sessionStorage.length,0);
  }
  select(9964750);
  assert.match(one('#owned-count').textContent,/Web Crypto/);
  Object.defineProperty(w.crypto,'subtle',{value:crypto.webcrypto.subtle});
  await check(9854895,6941910,9972876);
  assert.equal(w.location.search,'');
  assert.match(one('#owned-results').textContent,/Current pick #9964750/);
  one('#review button').click();
  assert.equal(all('.in-hand').length,2);
  assert.equal(one('[data-file="9964750"] .in-hand'),null);
  assert.ok(w.location.search.includes('mods=cinder-tyrant'));
  assert.ok(!w.location.href.includes('9854895'));
  let copied = '';
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text => {copied=text;}}});
  for (const q of ['#share','#copy-list']) {
    one(q).click();
    await tick();
    assert.ok(copied && !/secret|9854895/.test(copied));
  }
  await check(9964750,9964750,9982079,6941910,9972876);
  assert.match(one('#review').textContent,/identical/);
  one('#review button').click();
  assert.match(one('#owned-results').textContent,/Plan uses #8786256/);
  assert.equal(all('#required .in-hand').length,2);
  assert.equal(all('#extra-list .in-hand').length,1);
  one('#clear').click();
  await check(9964750,10267477);
  assert.match(one('#review').textContent,/no common/);
  assert.equal(one('#review button'),null);
  await check(9751439);
  assert.equal(all('#review button').length,2);
  all('#review button').find(el => /Quilt/.test(el.textContent)).click();
  assert.equal(one('#loader').value,'Quilt');
  assert.equal(one('#game').value,'26.3');
  assert.ok(one('[data-file="9751439"] .in-hand'));
  one('#clear').click();
  await check(10268495,9126878);
  assert.match(one('#review').textContent,/Complete already/);
  assert.equal(one('#review button'),null);
  await check(8907285);
  assert.match(one('#review').textContent,/early Grand Workshop/);
  assert.equal(one('#review button'),null);
  await check(9858219);
  one('#review button').click();
  assert.ok(one('[data-file="10018941"]'));
  assert.match(one('#review').textContent,/English Core/);
  assert.equal(one('.in-hand'),null);
  let largeRead = false;
  await check({...file(9964750),size:2**30,arrayBuffer:async () => {largeRead=true;}},
    {...file(9964750),arrayBuffer:async () => {throw Error();}},
    {...file(9964750),arrayBuffer:async () => Buffer.alloc(bytes(9964750).length)});
  assert.equal(largeRead,false);
  assert.match(one('#owned-count').textContent,/0 of 3/);
  assert.match(one('#owned-results').textContent,/Unable to read/);
  let release;
  const delayed = {...file(9964750),arrayBuffer:() => new Promise(resolve => {release=resolve;})};
  select(delayed);
  one('#forget').click();
  release(bytes(9964750));
  await tick();
  assert.equal(one('#owned-results').textContent + one('#owned-count').textContent,'');
  select(delayed);
  await check(9751439);
  release(bytes(9964750));
  await tick();
  assert.equal(all('#owned-results li').length,1);
  assert.ok(one('[data-match="9751439"]'));
  dom.window.close();
  console.log(JSON.stringify({pins:index.size,primary:primaries.length,counts,dom:true}));
}
exercise().catch(error => {console.error(error);process.exitCode=1;});
