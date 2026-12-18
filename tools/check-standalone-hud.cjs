// Read the actual server HUD catalog separately from the loader and dependency logic.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {crc32} = require('node:zlib');
const {JSDOM, VirtualConsole} = require('jsdom');
const root = path.resolve(__dirname, '..');
const script = path.join(root,'assets','install.js');
const {analyzeProfile} = require(script);
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const catalog = JSON.parse(read('catalog.json')).projects.find(p=>p.id === 1823067);
const huds = catalog.files.filter(f=>f.role === 'Optional client HUD');
const entry = (fileID, required = true) => ({
  fileID, required, projectID:data.libraries[fileID]?.project ?? data.serverFiles.items[fileID]?.project ?? data.ownerByFile[fileID]
});
const opt = id => entry(id,false);
function manifest(ids, game = '1.21.1', loader = 'Fabric') {
  const version = {Fabric:'0.19.5',Forge:'47.4.28',NeoForge:'21.1.267',Quilt:'0.27.1'}[loader];
  return JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',overrides:'overrides',
    minecraft:{version:game,modLoaders:[{id:loader.toLowerCase()+'-'+version,primary:true}]},
    files:ids.map(n=>typeof n==='number' ? entry(n) : n)});
}
let cases = 0, fabric = 0, native = 0;
function inspect(files, {game,loader,bundled=[],...options}={}) {
  const scan = {zip:true,inspected:true,skipped:0,included:bundled.map(id=>({id})),...options};
  const output = analyzeProfile(manifest(files,game,loader),data,scan);
  cases++;
  assert.equal(output.plan,null);
  assert.deepEqual(output.choices,[]);
  return output;
}
for (const hud of huds) {
  const {id, gameVersions, loaders:[loader], dependencies} = hud;
  assert.equal(data.serverFiles.items[id].loader,loader);
  assert.deepEqual(data.serverFiles.items[id].games,gameVersions);
  for (const game of gameVersions) {
    const target = {game,loader};
    const gaps = (ids, bundled=[]) => inspect(ids,{...target,bundled}).dependencyIssues;
    if (loader !== 'Fabric') {
      native++;
      assert(['Forge','NeoForge'].includes(loader));
      assert.deepEqual(dependencies,[]);
      assert.deepEqual(gaps([id]),[]);
      assert.deepEqual(gaps([],[id]),[]);
      continue;
    }
    fabric++;
    assert.equal(dependencies.length,1);
    const [api] = dependencies;
    assert.equal(api.relation,'Required dependency');
    assert.equal(api.projectId,306612);
    const selected = api.filesByGame?.[game] || api;
    const library = selected.fileId;
    assert.equal(data.libraries[library].details,selected.fileUrl);
    assert(data.libraryGames[library].includes(game));
    for (const warnings of [gaps([id]),gaps([],[id]),gaps([opt(id)],[id])]) {
      assert.equal(warnings.length,1);
      assert.equal(warnings[0].pick,library);
      assert(warnings[0].text.includes('Cinder Heart HUD #'+id));
    }
    const [optional] = gaps([id,opt(library)]);
    assert.equal(optional.id,library);
    assert(!optional.pick);
    assert.match(optional.text,/as optional/);
    assert.deepEqual(gaps([opt(id)]),[]);
    assert.deepEqual(gaps([id,library]),[]);
    assert.deepEqual(gaps([id],[library]),[]);
    assert.deepEqual(gaps([],[library,id]),[]);
    assert.deepEqual(gaps([id,opt(library)],[library]),[]);
    assert.deepEqual(gaps([id,{projectID:306612,fileID:1,required:true}]),[]);
    assert.deepEqual(gaps([id],[null]),[]);
    assert.deepEqual(analyzeProfile(manifest([id],game,loader),data).dependencyIssues,[]);
    for (const config of [{zip:false},{inspected:false},{skipped:1}]) {
      assert.deepEqual(inspect([id],{...target,...config}).dependencyIssues,[]);
    }
  }
}
assert.deepEqual([huds.length,fabric,native],[13,13,2]);
const id = 9861382;
for (const config of [{loader:'NeoForge'},{loader:'Quilt'},{game:'1.21.8'}]) {
  assert.deepEqual(inspect([id],config).dependencyIssues,[]);
}
assert.deepEqual(inspect([id,9967064]).dependencyIssues,[]);
const legacy = inspect([id,6941910]);
assert.deepEqual(legacy.apiIssues.map(w=>w.pick),[8786256]);
assert.deepEqual(legacy.dependencyIssues,[]);
assert.match(inspect([id,opt(6941910)]).dependencyIssues[0].text,/does not meet/);
assert.deepEqual(inspect([9747631,8784061],{game:'1.20.1'}).dependencyIssues,[]);
assert.match(inspect([9747631,opt(8784061)],{game:'1.20.1'}).dependencyIssues[0].text,/#8784061 as optional/);
const full = analyzeProfile(manifest([id,9964750]),data,{zip:true,inspected:true,skipped:0,included:[]});
assert.deepEqual(full.plan.libraries,[8786256]);
assert.deepEqual(full.dependencyIssues.map(w=>w.pick),[8786256]);

// Use a real stored ZIP with only a manifest, never a game or network request.
function zip(ids) {
  const text = Buffer.from(manifest(ids)), name = Buffer.from('manifest.json');
  const short = n=>Buffer.from([n,n>>>8]);
  const long = n=>Buffer.concat([short(n),short(n>>>16)]);
  const fields = [short(20),long(0),long(0),long(crc32(text)),long(text.length),long(text.length),short(name.length),short(0)];
  const local = Buffer.concat([long(0x04034b50),...fields,name,text]);
  const directory = Buffer.concat([long(0x02014b50),short(20),...fields,Buffer.alloc(14),name]);
  return new File([local,directory,long(0x06054b50),long(0),short(1),short(1),long(directory.length),
    long(local.length),short(0)],'profile.zip');
}
async function ui() {
  const errors = [], requests = [];
  const {window:w} = new JSDOM(html,{url:'https://mcmods.esmp.app/install/#profile',runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(e))});
  try {
    Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:(...args)=>requests.push(args)});
    w.eval(read('assets/profile-archive.js'));
    w.eval(fs.readFileSync(script,'utf8'));
    const get = id=>w.document.getElementById(id);
    const input = get('profile-file'), panel = get('profile-review');
    const before = [w.location.href,get('required').textContent];
    async function check(ids) {
      Object.defineProperty(input,'files',{value:[zip(ids)],configurable:true});
      input.dispatchEvent(new w.Event('change'));
      for(let n=0;n<100 && !panel.querySelector('[data-server-file]');n++) await new Promise(resolve=>setImmediate(resolve));
      assert(panel.querySelector('[data-server-file]'));
      assert(!panel.querySelector('[data-profile-plan]'));
      assert.deepEqual([w.location.href,get('required').textContent],before);
      return [...panel.querySelectorAll('[data-export-dependency]')];
    }
    const [missing] = await check([id]);
    assert.equal(missing.querySelector('a').href,data.libraries[8786256].details);
    const [optional] = await check([id,opt(8786256)]);
    assert.match(optional.textContent,/optional/);
    assert(!optional.querySelector('a'));
    assert.deepEqual(await check([id,8786256]),[]);
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
  } finally {w.close();}
}
ui().then(()=>console.log('Standalone HUD checks passed',{cases,fabric,native})).catch(e=>{
  console.error(e);
  process.exitCode=1;
});
