// Run with Node.js 22+ and jsdom. No connection or exported profile is needed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const {analyzeProfile, catalog} = require('../assets/install.js');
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
const analyze = obj => analyzeProfile(JSON.stringify(obj), data);
const pack = exportFor([9969015,8786256]);
const json = JSON.stringify(pack);
const check = analyze(pack);
assert.equal(check.atelier,9974898);
assert.equal(check.loaderVersion,'0.19.5');
assert.deepEqual(check.plan.mods,[{id:10268495,key:'grand-workshop-complete'}]);
assert.deepEqual(check.plan.libraries,[8786256]);
assert.deepEqual(check.found.map(f => f.id),[9969015,8786256]);
assert.equal(analyze(exportFor([9969015])).atelier,null);
assert.equal(analyze(exportFor([9969015,entry(8786256,false)])).atelier,null);
assert.equal(analyze(exportFor([9969015,8786256],undefined,'fabric-0.18.6')).atelier,null);

// Direct override JARs are checked by hash. They are never evidence of a hosted pack.
function bundled(obj, ids, skipped = 0) {
  return analyzeProfile(JSON.stringify(obj), data, {
    inspected:true, zip:true, included:ids.map(id => ({id})), skipped
  });
}
const apiOnly = exportFor([8882089],'26.3|Fabric');
const restored = bundled(apiOnly,[9861916]);
assert.deepEqual(restored.plan.mods,[{id:10717761,key:'grand-workshop-complete'}]);
assert.deepEqual(restored.plan.libraries,[8882089]);
assert.equal(restored.atelier,null);
assert.deepEqual([...restored.bundled],[9861916]);
assert.equal(bundled(pack,[]).atelier,9974898);
assert.equal(bundled(pack,[null]).atelier,null);
assert.equal(bundled(pack,[],1).atelier,null);
assert.equal(bundled(pack,[10268495]).plan,null);
assert.equal(bundled(pack,[9854564]).plan,null);
assert.equal(bundled(pack,[8786256]).plan,null);
assert.equal(bundled(pack,[9969015]).plan,null);
assert.equal(bundled(apiOnly,[9861916,9861916]).plan,null);
assert.equal(bundled(exportFor([entry(9969015,false)]),[9969015]).plan,null);
const foreignApi = {projectID:306612,fileID:99999999,required:true};
assert.equal(bundled(exportFor([9969015,foreignApi]),[8786256]).plan,null);
assert.equal(analyze(exportFor([9969015,8786256,foreignApi])).plan,null);
assert.deepEqual(bundled(exportFor([9969015,{...foreignApi,required:false}]),[8786256]).plan,check.plan);
assert.deepEqual(bundled(exportFor([9969015]),[8786256]).plan,check.plan);
assert.deepEqual(bundled(exportFor([8786256]),[9969015]).plan,check.plan);

let pairs = 0, legacy = 0;
const index = catalog(data).index;
for (const [id, file] of index) {
  if (!file.pairs) {
    assert.equal(analyze(exportFor([id])).plan,null);
    continue;
  }
  for (const pair of file.pairs) {
    const result = analyze(exportFor([id],pair));
    pairs++;
    assert.equal(result.found[0].id,id);
    if (!file.key) {
      legacy++;
      assert.equal(result.plan,null);
    } else {
      assert(result.plan.mods.some(m => m.id === data.rows[pair][file.key] && m.key === file.key));
    }
  }
}
assert.deepEqual([index.size,pairs,legacy],[665,550,9]);
const forge = analyze(exportFor([9975843],'1.21.1|Forge'));
assert(forge.plan.english && forge.plan.autoCore);
assert.deepEqual(forge.plan.mods.map(f => f.id),[10018941,9975843]);
assert.deepEqual(analyze(exportFor([8910554],'26.3|Fabric')).choices,['grand-workshop-complete']);
const other = {projectID:1, fileID:2, required:true};
assert.equal(analyze(exportFor([9969015,other])).outside,1);
assert.deepEqual(analyze(exportFor([9969015,other])).plan,check.plan);
assert.deepEqual(analyze(exportFor([9969015,entry(9854564,false)])).choices,check.choices);
const blocked = [
  exportFor([]), exportFor([entry(9969015,false)]), exportFor([other]),
  exportFor([9969015,9854564]), exportFor([9969015,9126889]),
  exportFor([9969015,9969015]), exportFor([9969015,10268495]),
  exportFor([9969015,8786256,9078180]), exportFor([9969015, {...entry(8786256),projectID:1}]),
  exportFor([9969015, {...entry(9964750),fileID:2}]), exportFor([9969015],'26.3|Fabric'),
  exportFor([9969015],'1.21.1|Forge'), exportFor([9969015],'unknown|Fabric'),
  ...['fabric-', 'fabric', 'forge-fabric-1', 'constructor', 'fabric-1 /path'].map(v => exportFor([9969015],undefined,v))
];
for (const candidate of blocked) {
  const r = analyze(candidate);
  assert.equal(r.plan,null);
  assert(r.issues.length > 0);
}
const invalid = [
  null, '{}', '[]', 'null', '1', 'x'.repeat(2097153), json.slice(0,-2),
  json.replace('9969015','9969015.00000000001'), json.replace('9969015','9969015e0'),
  json.replace('9969015','9007199254740993'), json.replace('9969015','-1'),
  json.replace('9969015','"9969015"'), json.replace('"fileID":','"file\\u0049D":1,"fileID":'),
  json.replace('"fileID":','"fileID":1,"fileID":'), json.replace('minecraftModpack','serverPack'),
  json.replace('"primary":true','"primary":false'), json.replace('"required":true','"required":1'),
  JSON.stringify(exportFor(Array(4097).fill(9969015))),
  JSON.stringify({...pack, minecraft:{...pack.minecraft,modLoaders:[...pack.minecraft.modLoaders,...pack.minecraft.modLoaders]}}),
  JSON.stringify({...pack, deep:JSON.parse('['.repeat(55)+'0'+']'.repeat(55))})
];
for (const text of invalid) assert.throws(() => analyzeProfile(text, data),/export|loader/);
assert.deepEqual(analyze({...pack, author:'{"fileID": 3.14}', price:0.1}),check);

const errors = [], requests = [];
function visit(url) {
  const console = new VirtualConsole();
  console.on('jsdomError', e => errors.push(e));
  const {window:w} = new JSDOM(html,{url,runScripts:'outside-only',virtualConsole:console});
  Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:(...args) => requests.push(args)});
  w.eval(read('assets/profile-archive.js'));
  w.eval(read('assets/install.js'));
  return w;
}
const pause = () => new Promise(resolve => setImmediate(resolve));
async function exercise() {
  const w = visit('https://mcmods.esmp.app/install/?game=1.21.1&loader=Fabric&mods=cinder-tyrant#profile');
  const d = w.document, get = id => d.getElementById(id);
  const review = get('profile-review'), status = get('profile-status'), input = get('profile-file');
  const clear = get('profile-clear');
  const state = () => [w.location.href,get('required').innerHTML,get('options').innerHTML,get('find-choices').innerHTML];
  const before = state();
  const ids = key => Array.from(review.querySelectorAll('['+key+']'), el => Number(el.getAttribute(key)));
  function select(text) {
    const file = new File([text],'private-profile.json');
    Object.defineProperty(input,'files',{value:[file],configurable:true});
    input.dispatchEvent(new w.Event('change'));
  }
  async function load(text) {
    select(text);
    for (let i=0; i<30 && status.textContent.includes('Reading'); i++) await pause();
    assert(!status.textContent.includes('Reading'));
    assert.deepEqual(state(),before);
  }
  assert(get('profile').open && clear.hidden);
  await load(JSON.stringify({...pack, name:'<img src=x>', author:'private-profile'}));
  assert.deepEqual(ids('data-profile-id'),[9969015,8786256]);
  assert.deepEqual(ids('data-profile-pick'),[10268495]);
  assert(!review.innerHTML.includes('private-profile') && !review.querySelector('img'));
  assert.match(review.textContent,/Fabric 0\.19\.5/);
  assert(review.querySelector('a[href="/projects/grand-workshop/#file-9969015"]'));
  assert(review.querySelector('a[href="/projects/grand-workshop-atelier/#file-9974898"]'));
  const current = review.querySelector('a[data-profile-plan]').href;
  assert.equal(current,'https://mcmods.esmp.app/install/?game=1.21.1&loader=Fabric&mods=grand-workshop-complete#downloads');
  const next = visit(current);
  const links = Array.from(next.document.querySelectorAll('#required a'), a => a.href);
  for (const n of [10268495,8786256]) assert(links.some(link => link.endsWith('/download/'+n)));
  assert(!links.some(link => link.includes('9969015')));
  next.close();
  await load(JSON.stringify(exportFor([9967528,9078180],'26.3|Fabric')));
  assert(ids('data-profile-pick').includes(8882089));
  await load(JSON.stringify(exportFor([9969015,9854564])));
  assert(!review.querySelector('a[data-profile-plan]'));
  assert.match(review.textContent,/Complete already includes/);
  await load('{"private-profile"');
  assert(!review.childElementCount && !status.textContent.includes('private-profile'));
  const reader = w.readPackManifest;
  w.readPackManifest = undefined;
  await load(json);
  assert.match(status.textContent,/Reload/);
  let finish;
  const delayed = () => new Promise(done => { finish = done; });
  w.readPackManifest = delayed;
  select(json);
  clear.click();
  finish(json);
  await pause();
  assert(clear.hidden && !status.textContent && !review.childElementCount && d.activeElement === input);
  select(json);
  w.readPackManifest = reader;
  await load(JSON.stringify(exportFor([9964750])));
  finish(json);
  await pause();
  assert.deepEqual(ids('data-profile-id'),[9964750]);
  w.dispatchEvent(new w.Event('pagehide'));
  assert(clear.hidden && !status.textContent && !review.childElementCount);
  assert.deepEqual(state(),before);
  assert.deepEqual([requests,errors],[[],[]]);
  w.close();
  console.log(JSON.stringify({pairs,legacy,blocked:blocked.length,invalid:invalid.length,requests:requests.length}));
}
exercise().catch(error => { console.error(error); process.exitCode = 1; });
