// Run with Node.js 22+ and jsdom. Exercises the built site entirely offline.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = k => fs.readFileSync(path.join(__dirname,'..',k),'utf8');
const page = read('install/index.html');
const data = JSON.parse(page.split('id="plan-data">')[1].split('</script>')[0]);
const files = JSON.parse(read('catalog.json')).projects.find(p => p.id === 1720494).files;
const players = files.filter(f => f.role === 'Primary');
const boat = [9860852,9306071,9860923,9237631,9966492,9973248];
const leads = [...boat,9981852,9237500,9981839,9237428];
const errors = [];
const vc = new VirtualConsole().on('jsdomError',e => errors.push(e));
const pause = () => new Promise(resolve => setImmediate(resolve));
function hint(root,id) {
  assert(root, 'Missing row ' + id);
  const hits = root.querySelectorAll('[data-carry-hint]');
  assert.equal(hits.length,Number(leads.includes(id)), String(id));
  if (hits.length) {
    assert.equal(hits[0].dataset.carryHint,String(id));
    const text = hits[0].textContent;
    assert(text.includes(data.carryNotes[id]) && text.includes('chest on land'));
    assert.equal(text.includes('dispenser'),boat.includes(id));
    assert.equal(text.includes('Right-click'),boat.includes(id));
  }
}
function load(query) {
  const url = 'https://mcmods.esmp.app/install/'+query;
  const {window:w} = new JSDOM(page,{url,runScripts:'outside-only',virtualConsole:vc});
  Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:() => errors.push('fetch')});
  w.eval(read('assets/profile-archive.js'));
  w.eval(read('assets/install.js'));
  return w;
}
async function run() {
  const project = new JSDOM(read('projects/carry-quarry/index.html')).window;
  const doc = project.document;
  assert.equal(players.length,40);
  assert.equal(files.length,64);
  assert.equal(doc.querySelectorAll('[data-carry-hint]').length,10);
  for (const {id} of files) hint(doc.getElementById('file-'+id),id);
  project.close();
  assert.deepEqual(Object.keys(data.carryNotes).map(Number).sort(),[...leads].sort());
  let n=0;
  for (const [pair, choices] of Object.entries(data.rows)) {
    const id = choices['carry-quarry'];
    if (!id) continue;
    const [game,loader] = pair.split('|');
    const w=load('?game='+game+'&loader='+loader+'&mods=carry-quarry#downloads');
    const d=w.document;
    hint(d.querySelector('#required [data-file="'+id+'"]'),id);
    assert.equal(d.querySelectorAll('[data-carry-hint]').length,Number(leads.includes(id)));
    let copy='';
    Object.defineProperty(w.navigator,'clipboard',{value:{writeText:s => {copy=s;}}});
    d.getElementById('copy-list').click();
    assert(copy.includes('#'+id));
    assert.equal(copy.includes('Caravan links'),leads.includes(id));
    assert.equal(copy.includes('dispenser'),boat.includes(id));
    d.getElementById('clear').click();
    assert(!d.querySelector('[data-carry-hint]'));
    w.close();
    n++;
  }
  assert.equal(n,19);
  const w = load('#profile'), get = k => w.document.getElementById(k);
  async function check(input,files) {
    Object.defineProperty(get(input),'files',{value:files,configurable:true});
    get(input).dispatchEvent(new w.Event('change'));
    for(let i=0;i<30;i++) {
      await pause();
      if(!/Reading|Checking file/.test(get(input==='owned-files'?'owned-count':'profile-status').textContent)) break;
    }
  }
  for(const f of players) {
    const {id,gameVersions:[version],loaders:[loader]} = f;
    const profile={manifestType:'minecraftModpack',manifestVersion:1,
      minecraft:{version,modLoaders:[{id:loader.toLowerCase()+'-0.19.5',primary:true}]},
      files:[{fileID:id,projectID:1720494,required:true}]};
    await check('profile-file',[new File([JSON.stringify(profile)],'test.json')]);
    hint(get('profile-review').querySelector('[data-profile-id="'+id+'"]'),id);
    for(const pick of get('profile-review').querySelectorAll('[data-profile-pick]')) hint(pick,+pick.dataset.profilePick);
    get('profile-clear').click();
    assert(!get('profile-review').querySelector('[data-carry-hint]'));
  }
  // Simulate each known digest. This checks rendering, not real JAR contents.
  Object.defineProperty(w.crypto,'subtle',{value:{digest:async (type,bytes) => bytes}});
  await check('owned-files',players.map(({id,bytes}) => ({
    name:'test-'+id+'.jar',size:bytes,
    arrayBuffer:async () => Buffer.from((data.pins[id] || data.history[id].pin)[1],'hex')
  })));
  for(const {id} of players) hint(get('owned-results').querySelector('[data-match="'+id+'"]'),id);
  get('forget').click();
  assert(!w.document.querySelector('[data-carry-hint]'));
  w.close();
  assert.deepEqual(errors,[]);
  console.log('Carry & Quarry passed on 64 cards, 19 copied plans, 40 profile imports and 40 simulated digest matches.');
}
run().catch(e=>{ console.error(e);process.exitCode=1; });
