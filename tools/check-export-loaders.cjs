// Check the manifest and optional bundled files separately from the replacement plan.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const {analyzeProfile, requirements, compareExport} = require('../assets/install.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const entry = (fileID, required = true) => ({
  fileID, required, projectID:data.ownerByFile[fileID] ?? data.serverFiles.items[fileID]?.project ?? data.libraries[fileID].project
});
function manifest(pair, version, files) {
  const [game, loader] = pair.split('|');
  const id = loader.toLowerCase().replaceAll(' ', '-') + '-' + version;
  return JSON.stringify({manifestVersion:1, manifestType:'minecraftModpack',name:'test-only-private',
    minecraft:{version:game,modLoaders:[{id,primary:true}]},
    files:files.map(f => typeof f === 'number' ? entry(f) : f)});
}
const inspect = (pair,version,files,bundled=[]) => analyzeProfile(manifest(pair,version,files),data,
  {zip:true,inspected:true,included:bundled.map(id => ({id})),skipped:0});
const routes = [];
for (const [pair, choices] of Object.entries(data.rows)) for (const id of Object.values(choices)) {
  const [,low,end] = data.runtime.overrides[pair]?.[id] || data.runtime.mods[id];
  routes.push([pair,id,low,end]);
}
for (const [id,f] of Object.entries(data.history)) {
  for (const pair of f.pairs) routes.push([pair,+id,...data.exportLoaders[id]]);
}
for (const f of Object.values(data.serverFiles.items)) if (f.type==='hud') {
  for (const game of f.games) routes.push([game+'|'+f.loader,f.id,...data.exportLoaders[f.id]]);
}
assert.equal(new Set(routes.map(r=>r[1])).size,539);
let checked=0, below=0, upper=0, unspecified=0;
for (const [pair,id,min,end] of routes) {
  const test = (version,state,files=[id],bundled=[]) => {
    const result = inspect(pair,version,files,bundled);
    const record = result.fileLoaders.find(r=>r.id===id);
    assert.equal(record?.state,state,JSON.stringify({pair,id,version,record,state}));
    assert.equal(result.fileLoaders.length,state ? 1:0);
    if (record) {
      const bad = ['older','newer'].includes(state);
      assert.equal(Boolean(record.text),bad);
      if (bad) {
        assert(record.text.includes('#'+id) && record.text.includes(min));
        assert.equal(result.issues.filter(w => w===record.text).length,1);
      }
    }
    checked++;
  };
  if (!min) {
    test('0.0','unlisted');
    unspecified++;
    continue;
  }
  test(min,'within');
  test('0.0','older');
  below++;
  test('0.0-rc','unknown');
  test('0.0',undefined,[entry(id,false)]);
  test('0.0','older',[entry(id,false)],[id]);
  test('0.0','older',[entry(id,false),entry(id)]);
  if (end) {
    test(min===end ? min+'.1' : end.includes('.') ? end : end+'.0','newer');
    upper++;
  }
}
assert.equal(unspecified,2);
const fabric='1.20.1|Fabric', neo='26.3|NeoForge';
const earlier=inspect(fabric,'0.15.0',[8904791]);
assert.equal(earlier.fileLoaders[0].state,'within');
assert.equal(compareExport(requirements(data,fabric,earlier.plan),'0.15.0'),'older');
assert.equal(inspect(neo,'26.3.0.15-beta',[9751498]).fileLoaders[0].state,'older');
assert.equal(inspect(neo,'26.3.0.16-beta',[9751498]).fileLoaders[0].state,'within');
assert.equal(inspect(neo,'26.3.0.16',[9751498]).fileLoaders[0].state,'within');
for (const n of [9967530,10717763]) {
  assert.equal(inspect(neo,'26.3.0.118-beta',[n]).fileLoaders[0].state,'older');
  assert.equal(inspect(neo,'26.3.0.118',[n]).fileLoaders[0].state,'within');
  assert.equal(inspect(neo,'26.4',[n]).fileLoaders[0].state,'newer');
}
assert.equal(inspect(fabric,'0.19.5-beta',[9966262]).fileLoaders[0].state,'unknown');
assert.equal(inspect('1.21|Forge','0.0',[9966262,9967064]).fileLoaders.length,0);
assert.equal(inspect(fabric,'0.0',[5383715,10227676]).fileLoaders.length,0);
assert.equal(inspect(fabric,'0.0',[{...entry(9966262),projectID:1}]).fileLoaders.length,0);
assert.equal(inspect(fabric,'0.0',[9966262,9860923]).fileLoaders.length,2);

async function browser() {
  const errors=[];
  const {window:w}=new JSDOM(html,{url:'https://mcmods.esmp.app/install/#profile',runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(e))});
  w.fetch=()=>assert.fail('unexpected request');
  Object.assign(w,{File,Blob,TextDecoder,DecompressionStream});
  w.eval(read('assets/profile-archive.js'));
  w.eval(read('assets/install.js'));
  const get=id=>w.document.getElementById(id);
  const review=get('profile-review'), input=get('profile-file');
  async function check(pair,version,files,warnings,checklist,pattern) {
    const file=new File([manifest(pair,version,files)],'manifest.json');
    Object.defineProperty(input,'files',{value:[file],configurable:true});
    input.dispatchEvent(new w.Event('change'));
    for (let i=0;i<30 && get('profile-status').textContent.includes('Reading');i++) await new Promise(resolve=>setImmediate(resolve));
    const tagged=[...review.querySelectorAll('[data-file-loader-issue]')];
    assert.deepEqual(tagged.map(e=>Number(e.dataset.fileLoaderIssue)),warnings,review.textContent);
    for(const e of tagged) assert.equal(review.textContent.split(e.textContent).length,2);
    assert.equal(review.querySelector('[data-loader-check]')?.dataset.loaderCheck,checklist,review.textContent);
    assert.match(review.textContent,pattern);
    assert(!review.textContent.includes('test-only-private'));
  }
  await check(fabric,'0.15.0',[8904791],[],'older',/Earlier release · Fabric Loader 0.14.21 or later/);
  await check(fabric,'0.14.0',[8904791],[8904791],'older',/requires Fabric Loader 0.14.21/);
  await check('1.21|Forge','51.0.34',[10226483],[10226483],'newer',/Forge 51.0.33 only/);
  await check(neo,'26.3.0.16-beta',[9751498],[],'within',/Loader in export · NeoForge 26.3.0.16-beta/);
  await check('1.21.1|NeoForge','21.2.0',[9967064],[9967064],undefined,/Cinder Heart HUD #9967064 requires NeoForge 21.1.267/);
  await check(fabric,'0.19.5',[entry(9747631,false),9966262],[],'within',/Same file in checklist/);
  get('profile-clear').click();
  assert.equal(review.textContent,'');
  assert.deepEqual(errors,[]);
  w.close();
  console.log(JSON.stringify({files:539,pairs:routes.length,checked,below,upper,unspecified,browser:6}));
}
browser().catch(e=>{console.error(e);process.exitCode=1;});
