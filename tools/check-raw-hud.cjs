// Check individual HUD files and the manual picker independently of exported profiles.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {JSDOM, VirtualConsole} = require('jsdom');
const root = path.resolve(__dirname,'..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const {rawHud,apiConflicts,catalog} = require(path.join(root,'assets/install.js'));
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const huds = Object.values(data.serverFiles.items).filter(f => f.type==='hud');
const pins = catalog(data).pins;
const api = Object.keys(data.libraries).map(Number).filter(n => data.libraries[n].project===306612 && pins[n]);
// The published HUD tags and library game table drive coverage. Avoid
// deriving expected compatibility from the runtime index under test.
const clients = JSON.parse(read('catalog.json')).projects.flatMap(p=>p.files)
  .filter(f=>f.role==='Optional client HUD');
const releases = JSON.parse(read('tools/verified-files.json'));
const versions = JSON.parse(read('tools/library-games.json'));
const libraries = Object.keys(JSON.parse(read('tools/runtime.json')).libraries).map(Number);
const fabric = libraries.filter(id=>releases[id] &&
  data.libraries[id].details==='https://www.curseforge.com/minecraft/mc-mods/fabric-api/files/'+id);
assert.deepEqual(new Set(api),new Set(fabric));
assert.deepEqual(new Set(huds.map(h=>h.id)),new Set(clients.map(f=>f.id)));
const counts = {huds:0,wrong:0,shared:0,matched:0,manual:0};
let expectedWrong=0, expectedShared=0, patches=0;
for (const file of clients) {
  const hud = data.serverFiles.items[file.id];
  assert.deepEqual([hud.loader],file.loaders);
  assert.deepEqual(hud.games,file.gameVersions);
  if (!file.loaders.includes('Fabric')) continue;
  patches += file.gameVersions.length;
  for (const id of fabric) {
    if (!versions[id]?.length || file.gameVersions.some(g=>versions[id].includes(g))) continue;
    expectedWrong++;
    if (file.gameVersions.length>1) expectedShared++;
  }
}
for (const hud of huds) {
  counts.huds++;
  for (const id of api) {
    const issues = apiConflicts(data,[id,hud.id]);
    const result = rawHud(data,[hud],new Set([id]),issues);
    assert.equal(result.hud.id,hud.id);
    assert.deepEqual([result.min,result.end],data.exportLoaders[hud.id]);
    if (hud.loader!=='Fabric') {
      assert.deepEqual(result.choices,[]);
      assert(result.platforms.some(w=>w.id===id) || issues.some(w=>w.id===id));
      continue;
    }
    const games = versions[id];
    assert.deepEqual(data.libraryGames[id],games,'Supported patches for API #'+id);
    const wrong = games?.length && !games.some(g => hud.games.includes(g));
    if (wrong) {
      counts.wrong++;
      if (hud.games.length>1) counts.shared++;
      assert(result.conflicts.some(w=>w.id===id) || issues.some(w=>w.id===id));
    } else assert.equal(result.conflicts.length,0);
    assert.deepEqual(result.choices.map(r=>r.game),hud.games);
    for (const choice of result.choices) {
      assert.equal(data.libraries[choice.id].project,306612);
      assert(versions[choice.id].includes(choice.game));
      if (id===data.hudLibraries[hud.id][choice.game]) assert.ok(choice.present);
      if (choice.present) {
        counts.matched++;
        assert.equal(choice.id,id);
      } else assert.equal(choice.id,data.hudLibraries[hud.id][choice.game]);
    }
  }
}
assert.ok(expectedWrong && expectedShared && patches);
assert.deepEqual([counts.huds,counts.wrong,counts.shared],[clients.length,expectedWrong,expectedShared]);
assert(counts.matched>=patches);
assert.equal(rawHud(data,[huds[0],huds[1]],new Set(),[]),undefined);
assert.equal(rawHud(data,[],new Set(),[]),undefined);

const failures = [],requests = [];
const sample = [9861382,9979632,9981268,9747631,9967064,9859252,9973847,9979170,7228829,8786256,8784061,6941910,5955603];
const bytes = id => Buffer.from('local fixture number '+id);
const mock = structuredClone(data);
for (const id of sample) {
  const b=bytes(id), hash=crypto.createHash('sha256').update(b).digest('hex');
  if (mock.serverFiles.items[id]) Object.assign(mock.serverFiles.items[id],{bytes:b.length,sha256:hash});
  else mock.pins[id]=[b.length,hash];
}

(async()=>{
  const url='https://mcmods.esmp.app/install/?game=26.3&loader=Fabric#check';
  const virtualConsole = new VirtualConsole().on('jsdomError',e=>failures.push(e.message));
  const {window:w}=new JSDOM(html,{url,runScripts:'outside-only',virtualConsole});
  const d=w.document, field=d.getElementById('owned-files'), review=d.getElementById('review');
  Object.defineProperty(w,'crypto',{value:crypto.webcrypto});
  Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:(...args)=>requests.push(args)});
  d.getElementById('plan-data').textContent=JSON.stringify(mock);
  w.eval(read('assets/profile-archive.js'));
  w.eval(read('assets/install.js'));
  const baseline=d.getElementById('required').textContent;
  async function check(ids, links, opts={}) {
    const files=ids.map((n,i)=>new File([bytes(n)],'renamed-'+i+(opts.disabled===n?'.jar.disabled':'.jar')));
    Object.defineProperty(field,'files',{value:files,configurable:true});
    field.dispatchEvent(new w.Event('change',{bubbles:true}));
    for(let i=0;i<200 && d.querySelectorAll('#owned-results li').length!==files.length;i++)
      await new Promise(resolve=>setTimeout(resolve,4));
    assert.equal(d.querySelectorAll('#owned-results li').length,files.length);
    assert(!review.textContent.includes('Include a mod JAR'));
    assert.equal(review.querySelectorAll('[data-hud-setup]').length,opts.multiple?0:1);
    const refs=[...review.querySelectorAll('[data-hud-library]')].map(a=>[a.dataset.hudLibrary,a.href]);
    assert.deepEqual(refs,links.map(([game,id])=>[game,data.libraries[id].details]));
    assert.equal(d.getElementById('required').textContent,baseline);
    assert.equal(w.location.href,url);
    if(opts.conflict)assert(review.querySelector('[data-library-conflict="'+opts.conflict+'"]'));
    if(opts.api)assert(review.querySelector('[data-api-conflict] a[href="'+data.libraries[opts.api].details+'"]'));
    if(opts.platform)assert(review.querySelector('[data-library-platform]'));
    if(opts.disabled)assert(review.textContent.includes('Check the filename'));
    if(opts.present)assert(review.textContent.includes('Already selected'));
    counts.manual++;
  }
  await check([9861382,7228829],[['1.21.1',8786256]],{conflict:7228829});
  await check([9861382],[['1.21.1',8786256]]);
  await check([9861382,6941910],[],{api:8786256});
  await check([9861382,8786256],[['1.21.1',8786256]],{present:true});
  await check([9861382,8786256],[['1.21.1',8786256]],{disabled:8786256});
  await check([9979632,8786256],[['1.21.8',7228829],['1.21.7',6749190]],{conflict:8786256});
  await check([9979632,7228829],[['1.21.8',7228829],['1.21.7',6749190]],{present:true});
  await check([9981268,7228829],[['1.21.9',7343466],['1.21.10',7343486]],{conflict:7228829});
  await check([9973847,9979170,7228829],[],{multiple:true});
  await check([9979170,9979170,7228829],[['1.21.4',6863303]],{conflict:7228829});
  await check([9747631,8784061],[['1.20.1',8784061]],{present:true});
  await check([9747631,5955603],[],{api:5383715});
  await check([9967064,8786256],[],{platform:true});
  await check([9859252,7228829],[],{platform:true});
  d.getElementById('forget').click();
  assert.equal(review.textContent,'');
  assert.deepEqual(requests,[]);assert.deepEqual(failures,[]);
  w.close();
  console.log(JSON.stringify(counts));
})().catch(err=>{console.error(err);process.exitCode=1;});
