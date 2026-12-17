// Run with Node.js 22+ and jsdom. No connection or exported profile is needed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const entry = (fileID, required = true) => ({
  fileID, required, projectID:data.ownerByFile[fileID] ?? data.libraries[fileID].project
});
function exportFor(ids, pair = '1.21.1|Fabric', loader) {
  const [version, name] = pair.split('|');
  const id = loader ?? name.toLowerCase().replaceAll(' ', '-') + '-0.19.5';
  return {
    manifestType:'minecraftModpack', manifestVersion:1,
    minecraft:{version, modLoaders:[{id, primary:true}]},
    files:ids.map(f => typeof f === 'number' ? entry(f) : f)
  };
}
const crypto = require('node:crypto');
const errors = [];
const selector = '[data-carry-upgrade]';
const project = new JSDOM(read('projects/carry-quarry/index.html')).window;
assert.equal(project.document.querySelectorAll(selector).length,1);
assert(project.document.querySelector('.project-head ' + selector).textContent.includes(data.carryUpgrade));
assert.match(data.carryUpgrade,/1\.20\.4.*1\.20\.5.*Back it up.*old version.*bindles.*boat holds.*crates and sails.*copy.*restart/);
project.close();

function has(root, expected) {
  const hints = root.querySelectorAll(selector);
  assert.equal(hints.length,Number(expected));
  if (expected) assert(hints[0].textContent.includes(data.carryUpgrade));
}
function load(query, payload = data) {
  const {window:w} = new JSDOM(html, {url:'https://mcmods.esmp.app/install/'+query, runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(e))});
  w.document.getElementById('plan-data').textContent = JSON.stringify(payload);
  Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:()=>assert.fail('External request')});
  Object.defineProperty(w.crypto,'subtle',{value:crypto.webcrypto.subtle});
  w.eval(read('assets/profile-archive.js'));
  w.eval(read('assets/install.js'));
  return w;
}
async function run() {
  let plans = 0;
  for (const [pair, available] of Object.entries(data.rows)) {
    const id = available['carry-quarry'];
    if (!id) continue;
    const [game,loader] = pair.split('|');
    const w=load('?'+new URLSearchParams({game,loader,mods:'carry-quarry'})+'#downloads');
    const d=w.document;
    has(d.getElementById('notice'),true);
    let copy='';
    w.navigator.clipboard={writeText:s=>{copy=s;}};
    d.getElementById('copy-list').click();
    assert.equal(copy.split(data.carryUpgrade).length,2);
    assert(copy.includes('/download/'+id));
    d.getElementById('clear').click();
    has(d,false);
    w.close();
    plans++;
  }
  assert.equal(plans,19);
  const primary = Object.keys(data.ownerByFile).map(Number).filter(n=>data.ownerByFile[n]===1720494 && !data.extras[n]);
  assert.equal(primary.length,40);
  const fake=structuredClone(data);
  const bytes=n=>Buffer.from('test '+n);
  for (const n of [...primary,9965245,9964750]) {
    const blob=bytes(n);
    const pin=[blob.length,crypto.createHash('sha256').update(blob).digest('hex')];
    if (fake.history[n]) fake.history[n].pin=pin;
    else fake.pins[n]=pin;
  }
  const w=load('?game=1.21.1&loader=Fabric&mods=cinder-tyrant#downloads',fake);
  const get=id=>w.document.getElementById(id);
  const delay=()=>new Promise(r=>setTimeout(r,3));
  const baseline=get('downloads').innerHTML;
  async function send(id,files,done) {
    Object.defineProperty(get(id),'files',{value:files,configurable:true});
    get(id).dispatchEvent(new w.Event('change'));
    for(let i=0;i<150&&!done();i++) await delay();
    assert(done());
    assert.equal(get('downloads').innerHTML,baseline);
  }
  async function check(ids,expected) {
    const samples=ids.map(n=>({name:'sample.jar',size:bytes(n).length,arrayBuffer:async()=>bytes(n)}));
    await send('owned-files',samples,()=>get('owned-results').children.length===ids.length);
    has(get('review'),expected);
    get('forget').click();
    has(get('review'),false);
  }
  async function profile(ids,expected,pair='1.20.1|Fabric') {
    const blob=new File([JSON.stringify(exportFor(ids,pair))],'manifest.json');
    await send('profile-file',[blob],()=>!get('profile-status').textContent.includes('Reading'));
    has(get('profile-review'),expected);
    get('profile-clear').click();
    has(get('profile-review'),false);
  }
  for(const id of primary){
    const pair = data.history[id]?.pairs[0] || Object.keys(data.rows).find(p=>data.rows[p]['carry-quarry']===id);
    await check([id],true);
    await profile([id],true,pair);
  }
  await check([9981839,9237428],true);
  await check([9965245],false);
  await profile([entry(9860923,false),9965245],false);
  await profile([9965245],false);
  await profile([{fileID:9860923,projectID:1762839,required:true}],false);
  assert.equal(w.localStorage.length+w.sessionStorage.length,0);
  assert.deepEqual(errors,[]);
  w.close();
  console.log(JSON.stringify({plans,primary:primary.length,earlier:primary.length-plans}));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
