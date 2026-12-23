// Check imported profile versions and library advice with third-party mods. Node 24, jsdom.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {crc32} = require('node:zlib');
const {JSDOM, VirtualConsole} = require('jsdom');
const {analyzeProfile} = require('../assets/install.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const entry = (fileID, required = true) => ({fileID,required,
  projectID:data.ownerByFile[fileID] ?? data.libraries[fileID]?.project ?? data.serverFiles.items[fileID].project});
const outside = {projectID:1, fileID:2, required:true};
const legacy = 'legacy-fabric-0.18.6';
function profile(version, ids, loader = 'fabric-0.19.5') {
  return JSON.stringify({manifestVersion:1, manifestType:'minecraftModpack', overrides:'overrides',
    minecraft:{version,modLoaders:[{id:loader,primary:true}]},
    files:ids.map(f => typeof f === 'number' ? entry(f) : f)});
}
const inspect = (version,ids,bundled=[],loader) => analyzeProfile(profile(version,ids,loader),data,{
  zip:true, inspected:true, skipped:0, included:bundled.map(id => ({id}))
});
const counts = {aliases:0, original:0, hud:0, controls:0, ui:0};
for (const version of ['1.5','1.5.0']) {
  for (const result of [analyzeProfile(profile(version,[9578476],legacy),data),
    inspect(version,[9578476],[],legacy), inspect(version,[],[9578476],legacy)]) {
    assert.equal(result.pair,'1.5.0|Legacy Fabric');
    assert.deepEqual(result.plan.mods,[{id:9578476,key:'cinder-tyrant'}]);
    assert.deepEqual(result.issues,[]);
    counts.aliases++;
  }
}
for (const version of ['1.5.1','1.5.2','1.50','1.5.00','1.5-beta','1.5 ']) {
  const review = inspect(version,[9578476],[],legacy);
  assert.equal(review.game,version);
  assert.equal(review.plan,null);
  counts.controls++;
}
assert.equal(inspect('1.5',[9578476]).plan,null);
assert.equal(inspect('1.5',[entry(9578476,false)],[],legacy).plan,null);

// The old 26.3 Core and Complete require a later API than a fresh current checklist.
const wrong = 5383715;
for (const mod of [9127722,9127724]) {
  const original = 9078180, current = 8882089;
  for (const review of [
    analyzeProfile(profile('26.3',[mod,wrong,outside]),data),
    inspect('26.3',[outside,mod,wrong]),inspect('26.3',[outside,wrong],[mod]),
    inspect('26.3',[mod,outside],[wrong]),inspect('26.3',[outside],[mod,wrong])
  ]) {
    assert.equal(review.outside,1);
    const [issue] = review.conflicts;
    assert.equal(issue.originalPick,original);
    assert.deepEqual(issue.originalIds,[mod]);
    assert.equal(issue.pick,current);
    assert.deepEqual(review.plan.libraries,[current]);
    counts.original++;
  }
  assert.deepEqual(inspect('26.3',[mod,original,outside]).issues,[]);
  assert(inspect('26.3',[mod,current,outside]).apiIssues.some(w => w.pick === original));
  for (const conflict of [{...outside,projectID:306612},{...outside,projectID:1700306},
                          {...outside,fileID:wrong}]) {
    const review = inspect('26.3',[mod,wrong,conflict]);
    assert.equal(review.plan,null);
    assert(!review.conflicts.some(w => w.originalPick));
    counts.controls++;
  }
}

// A library from a different game cannot supply the standalone HUD.
for (const [file,pins] of Object.entries(data.hudLibraries)) {
  const hud = Number(file);
  for (const [game,pin] of Object.entries(pins)) {
    const other = 9078180;
    assert(!data.libraryGames[other].includes(game));
    for (const review of [inspect(game,[hud,other,outside]),inspect(game,[outside,other],[hud]),
                          inspect(game,[outside],[hud,other])]) {
      assert.equal(review.plan,null);
      assert.equal(review.outside,1);
      const [issue] = review.conflicts;
      assert.equal(issue.hud,hud);
      assert.equal(issue.pick,pin);
      counts.hud++;
    }
    const fixed = inspect(game,[hud,pin,outside]);
    assert.deepEqual([...fixed.apiIssues,...fixed.conflicts,...fixed.dependencyIssues],[]);
    for (const projectID of [306612,1823067,1700306]) {
      const review = inspect(game,[hud,other,{...outside,projectID}]);
      assert(!review.conflicts.some(w => w.pick));
      counts.controls++;
    }
  }
}
assert.equal(counts.hud,39);

// One stored manifest, read by the same local ZIP parser as the install page.
function zip(text) {
  const name = Buffer.from('manifest.json'), body = Buffer.from(text);
  const u16 = n => Buffer.from([n,n >>> 8]);
  const u32 = n => Buffer.concat([u16(n),u16(n >>> 16)]);
  const fields = [u16(20),u32(0),u32(0),u32(crc32(body)),u32(body.length),u32(body.length),u16(name.length),u16(0)];
  const local = Buffer.concat([u32(0x04034b50),...fields,name,body]);
  const dir = Buffer.concat([u32(0x02014b50),u16(20),...fields,Buffer.alloc(14),name]);
  return new File([local,dir,u32(0x06054b50),u32(0),u16(1),u16(1),u32(dir.length),u32(local.length),u16(0)],'profile.zip');
}
async function ui() {
  const errors = [], requests = [], log = new VirtualConsole();
  log.on('jsdomError', e => errors.push(e));
  const {window:w} = new JSDOM(html, {
    url:'https://mcmods.esmp.app/install/#profile',runScripts:'outside-only',virtualConsole:log
  });
  const get = id => w.document.getElementById(id);
  try {
    Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:(...args) => requests.push(args)});
    w.eval(read('assets/profile-archive.js'));
    w.eval(read('assets/install.js'));
    const input = get('profile-file'), review = get('profile-review');
    const before = [w.location.href,get('required').textContent];
    async function load(text) {
      Object.defineProperty(input,'files',{value:[zip(text)],configurable:true});
      input.dispatchEvent(new w.Event('change'));
      for (let i=0; i<200 && get('profile-status').textContent.includes('Reading'); i++) {
        await new Promise(resolve => setImmediate(resolve));
      }
      assert(review.childElementCount,get('profile-status').textContent);
      assert.deepEqual([w.location.href,get('required').textContent],before);
      counts.ui++;
    }
    await load(profile('1.5',[9578476],legacy));
    const game = new URL(review.querySelector('[data-profile-plan]').href);
    assert.deepEqual(Object.fromEntries(game.searchParams),{game:'1.5.0',loader:'Legacy Fabric',mods:'cinder-tyrant'});
    assert.equal(game.hash,'#downloads');
    await load(profile('26.3',[9127722,wrong,outside]));
    const targets = Array.from(review.querySelectorAll('[data-library-conflict] a'), a => a.href);
    assert.deepEqual(targets,[9078180,8882089].map(n => data.libraries[n].details));
    assert.match(review.textContent,/Check the other files and their requirements separately/);
    await load(profile('1.21.8',[9979632,6749190,outside]));
    assert.equal(review.querySelector('[data-library-conflict] a').href,data.libraries[7228829].details);
    assert(!review.querySelector('[data-profile-plan]'));
    assert.deepEqual([requests,errors],[[],[]]);
  } finally {w.close();}
}
ui().then(() => console.log(JSON.stringify(counts))).catch(e => {console.error(e);process.exitCode=1;});
