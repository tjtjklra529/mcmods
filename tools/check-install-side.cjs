// Run node tools/check-install-side.cjs with jsdom. No requests or real files are sent.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const {resolve, serverPlan, requirements} = require('../assets/install.js');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const html = read('install/index.html');
const code = read('assets/install.js');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const builds = data.builds, libs = data.libraries;
const core = 'grand-workshop-core', full = 'grand-workshop-complete', pr = 'praseodymium';
const sorted = ids => Array.from(ids).sort((a,b) => a-b);
const choices = Object.values(data.rows);
const gameCount = choices.length;
const clients = new Set(choices.map(o => o[pr]).filter(Boolean));
assert.equal(gameCount,143);
assert.equal(clients.size,14);
assert.deepEqual(sorted(data.clientOnly),sorted(clients));
assert.ok(!clients.has(9127858)); // Companions 26.2 supplies the player texture and the server recipe.
const totals = {profiles:gameCount, resolved:0, overlap:0, automaticCore:0, sharedAPI:0, clientOnly:0};
const seen = new Set(), seenLibs = new Set(), seenPacks = new Set();

for (const [pair, available] of Object.entries(data.rows)) {
  const keys = Object.keys(available);
  for (let mask=1; mask<2**keys.length; mask++) {
    const picks = keys.filter((_,i) => mask & (1<<i));
    const player = resolve(data,pair,picks);
    const before = JSON.stringify(player);
    const host = serverPlan(data,player);
    assert.equal(JSON.stringify(player),before,'Host changed the player plan');
    const needsCore = picks.some(k => k.startsWith('grand-workshop-') && k!==full);
    if (picks.includes(full) && needsCore) {
      assert.deepEqual(host,{overlap:true});
      totals.overlap++;
      continue;
    }
    totals.resolved++;
    const expected = new Set(picks.filter(k => k!==pr).map(k => available[k]));
    if (needsCore) expected.add(available[core]);
    assert.deepEqual(sorted(host.mods.map(m => m.id)),sorted(expected),pair);
    assert.deepEqual(host.clientMods,picks.includes(pr) ? [{id:available[pr],key:pr}] : []);
    assert.deepEqual(host.optional,[]);
    assert.equal(host.autoCore,needsCore && !picks.includes(core));
    if (host.autoCore) totals.automaticCore++;
    // Select the dependency project by the actual server mods. The applied file
    // must still be the shared version on the player, even if a lower one suffices.
    const projects = new Set();
    for (const id of expected) {
      seen.add(id);
      for (const dep of builds[id].required) projects.add(libs[dep].project);
    }
    assert.deepEqual(sorted(host.libraries.map(id => libs[id].project)),sorted(projects));
    for (const id of host.libraries) {
      assert.ok(player.libraries.includes(id),pair);
      seenLibs.add(id);
    }
    const apis = new Set(player.mods.flatMap(m => builds[m.id].required).filter(id => libs[id].project===306612));
    if (apis.size>1) {
      totals.sharedAPI++;
      assert.ok(host.libraries.includes(data.shared[pair]));
    }
    if(player.mods.some(m=>builds[m.id].porterAlternative)) {
      const alt=resolve(data,pair,picks,null,'toolbox');
      const original=alt.optional.filter(n=>data.extras[n].toolboxRoutes);
      assert.equal(original.length,1);
      assert(!alt.optional.some(n=>data.extras[n].fieldCaseRoutes));
      assert.deepEqual(serverPlan(data,alt).optional,[]);
      seenPacks.add(original[0]);
    }
    player.optional.forEach(n => seenPacks.add(n));
    const rules = requirements(data,pair,host);
    if (expected.size) {
      const levels = host.mods.map(m => (data.runtime.overrides[pair]?.[m.id] || data.runtime.mods[m.id])[0]);
      for (const id of host.libraries) levels.push(data.runtime.libraries[id][0]);
      assert.equal(rules.java,Math.max(...levels));
    } else {
      totals.clientOnly++;
      assert.deepEqual(picks,[pr]);
      assert.equal(rules,null);
      assert.deepEqual(host.libraries,[]);
    }
  }
}
assert.deepEqual([totals.resolved,totals.overlap,totals.clientOnly],[16656,16009,14]);
assert.deepEqual(sorted(seen),sorted(Object.keys(builds).map(Number).filter(n => !clients.has(n))));
// Historical-only packs stay outside every current player and server plan.
const packIds = Object.keys(data.extras).map(Number);
const pastPacks = packIds.filter(n => !data.extras[n].companions.some(i => data.builds[i]));
const repairs = packIds.filter(n=>data.extras[n].waterRepairRoutes);
assert.equal(repairs.length,1);
assert.deepEqual(sorted(pastPacks),sorted([9978051,10741988,repairs[0]]));
assert.deepEqual(data.extras[repairs[0]].companions,[9129820,9130209,9206160,9306448,9306512,9306605,9306658,9319090,9319105,9319112,9319128,9319150,9346881,9347322,9425450,9425462]);
assert.deepEqual(data.extras[9978051].companions,[9969179]);
assert.deepEqual(data.extras[10741988].companions,[9129820,9130209,9206160]);
for(const id of data.extras[10741988].companions) {
  assert.deepEqual(data.history[id].pairs,[id===9206160?'26.2|Fabric':'26.3|Fabric']);
  assert(!data.builds[id]);
}
assert.deepEqual(data.history[9969179].pairs,['1.19.2|Fabric']);
assert.equal(data.rows['1.19.2|Fabric']['grand-workshop-complete'],10707256);
const previousTools = packIds.filter(n=>data.extras[n].previousFieldTools);
assert.deepEqual(previousTools,[9975968,9975969]);
const previousBottles=packIds.filter(n=>data.extras[n].bottleUpdate);
assert.deepEqual(previousBottles,[10724189]);
assert.deepEqual(sorted(seenPacks),sorted(packIds.filter(n => !pastPacks.includes(n)&&!previousTools.includes(n)&&!previousBottles.includes(n))));
assert.ok(seen.has(9127858));
assert.ok(!seenLibs.has(8351962)); // Only required by Praseodymium on 26.2.
assert.deepEqual(sorted(seenLibs),sorted(Object.keys(libs).map(Number).filter(n => n!==8351962)));
for (const invalid of [{conflict:true},{missing:[core]},null,undefined]) assert.equal(serverPlan(data,invalid),invalid);

const base = 'https://mcmods.esmp.app/install/?';
const target = 'game=1.20.1&loader=Fabric&mods=cinder-tyrant,praseodymium';
const errors = [];
const tick = () => new Promise(done => setImmediate(done));
function page(query) {
  const console = new VirtualConsole().on('jsdomError',e => errors.push(e));
  const {window:w} = new JSDOM(html,{url:base+query,runScripts:'outside-only',virtualConsole:console});
  const get = id => w.document.getElementById(id);
  const copies = [];
  w.fetch = () => assert.fail('Unexpected request');
  w.navigator.clipboard = {writeText:async text => copies.push(text)};
  // Synthetic file objects return the catalog digest, never any user data.
  Object.defineProperty(w.crypto,'subtle',{value:{digest:async (algorithm, bytes) => {
    assert.equal(algorithm,'SHA-256');
    return Buffer.from(bytes,'hex');
  }}});
  w.eval(code);
  const rows = (id='required') => Array.from(get(id).children,el => Number(el.dataset.file));
  const queryNow = () => new URL(w.location.href).searchParams;
  const copy = async id => {get(id).click();await tick();assert.ok(copies.length);return copies.pop();};
  function verify(ids) {
    const list = ids.map(id => {
      if (typeof id==='object') return id;
      const [size, digest] = data.pins[id];
      return {name:'file-'+id+(data.extras[id]?'.zip':'.jar'), size, arrayBuffer:async () => digest};
    });
    Object.defineProperty(get('files'),'files',{value:list,configurable:true});
    get('files').dispatchEvent(new w.Event('change'));
  }
  return {w,get,rows,queryNow,copy,verify,close:() => w.close()};
}
function cleared(get) {
  assert.equal(get('progress').textContent,'');
  assert.equal(get('results').children.length,0);
  assert.equal(get('missing-files').children.length,0);
  assert.ok(get('missing').hidden && get('verify-clear').hidden);
  assert.equal(get('verify').open,false);
  assert.equal(get('copy-result').textContent,'');
  assert.equal(get('copy-fallback').value,'');
}
async function run() {
  const {get,rows,copy,verify,queryNow,close} = page(target+'#verify');
  const required = [8784061,9966262,9146023], pack = 9972876;
  assert.ok(get('player').checked && get('verify').open);
  assert.deepEqual(rows(),required);
  assert.deepEqual(rows('extra-list'),[pack,10731233]);
  assert.match(get('plan-status').textContent,/Java 21/);
  const playerText = await copy('copy-list');
  for (const id of [...required,pack]) assert.ok(playerText.includes('/download/'+id));
  verify([9146023,pack]);
  await tick();
  assert.match(get('progress').textContent,/1 of 3 required files matched\. 1 optional/);
  assert.equal(get('missing-files').children.length,2);
  get('host').click();
  cleared(get);
  assert.equal(queryNow().get('side'),'server');
  assert.equal(queryNow().get('mods'),'cinder-tyrant,praseodymium');
  assert.deepEqual(rows(),[8784061,9966262]);
  assert.deepEqual(rows('extra-list'),[]);
  assert.ok(get('extras').hidden);
  assert.match(get('plan-status').textContent,/0\.16\.14\+.*Java 17/);
  assert.match(get('file-help').textContent,/server/);
  const hostText = await copy('copy-list');
  assert.match(hostText,/Dedicated server/);
  assert.doesNotMatch(hostText,/Java 21|9146023|9972876|praseodymium-1\.20/i);
  for (const id of rows()) assert.ok(hostText.includes('/download/'+id));
  const link = new URL(await copy('share'));
  assert.equal(link.searchParams.get('side'),'server');
  const round = page(link.search.slice(1));
  assert.ok(round.get('host').checked);
  assert.deepEqual(round.rows(),rows());
  assert.equal(await round.copy('copy-list'),hostText);
  round.close();
  // Player-only matches never count as host files, nor do they hide a missing host file.
  const excluded = [...clients,...seenPacks,...previousBottles];
  verify([8784061,...excluded]);
  await tick();
  const results = [...get('results').children];
  assert.equal(results.length,excluded.length+1);
  excluded.forEach((id,i) => {
    const item = results[i+1];
    assert.match(item.textContent,/Player only/);
    assert.ok(item.textContent.includes(data.extras[id]?'resourcepacks':'mods'));
    assert.ok(item.classList.contains('unmatched'));
  });
  assert.match(get('progress').textContent,/1 of 2 required files matched\. 0 optional/);
  assert.equal(get('missing-files').children.length,1);
  assert.match(get('missing-files').textContent,/9966262/);
  verify([...required,pack]);
  await tick();
  assert.match(get('progress').textContent,/2 of 2 required files matched\. 0 optional/);
  assert.ok(get('missing').hidden);
  // A slow read that completes after a switch must not repopulate the new checklist.
  let finish;
  verify([{name:'old.jar',size:data.pins[9146023][0],arrayBuffer:() => new Promise(done => {finish=done;})}]);
  assert.match(get('progress').textContent,/Checking/);
  get('player').click();
  finish(data.pins[9146023][1]);
  await tick();
  cleared(get);
  assert.equal(queryNow().has('side'),false);
  assert.deepEqual(rows(),required);
  assert.equal(await copy('copy-list'),playerText);
  assert.equal(new URL(await copy('share')).searchParams.has('side'),false);
  close();

  const only = page('game=1.20.1&loader=Fabric&mods=praseodymium&side=server#verify');
  assert.match(only.get('find-files').textContent, /No server downloads/);
  assert.equal(only.get('find-runtime').textContent, '');
  const preview = page(target+'&side=server#find');
  assert.match(preview.get('find-files').textContent, /Dedicated server · 2 required files/);
  assert.doesNotMatch(preview.get('find-files').textContent, /optional/);
  assert.match(preview.get('find-runtime').textContent, /Java 17/);
  preview.get('player').click();
  assert.match(preview.get('find-files').textContent, /3 required files, 2 optional/);
  assert.match(preview.get('find-runtime').textContent, /Java 21/);
  assert.deepEqual(only.rows(),[]);
  assert.equal(only.get('location').hidden,false);
  assert.match(only.get('notice').textContent,/No server downloads/);
  assert.ok(only.get('runtime').hidden && only.get('utils').hidden && !only.get('verify').open);
  only.get('player').click();
  assert.deepEqual(only.rows(),[8784061,9146023]);
  only.get('host').click();
  assert.deepEqual(only.rows(),[]);
  only.close();
  for (const bad of ['unknown','server&side=server','server&side=player','SERVER','']) {
    const p = page(target+'&side='+bad);
    assert.deepEqual(p.rows(),[]);
    assert.equal(p.get('notice').dataset.reviewField,'side');
    assert.ok(!p.get('player').checked && !p.get('host').checked);
    p.get('notice').querySelector('button').click();
    assert.ok(p.get('player').checked);
    assert.deepEqual(p.rows(),required);
    p.close();
  }
  for (const bad of [
    'game=1.20.1&loader=Fabric&mods=cinder-tyrant,unknown',
    'game=1.20.1&loader=Forge&mods=cinder-tyrant,praseodymium',
    'game=1.20.1&loader=Fabric&mods='+full+','+core,
    'game=0.0&loader=Fabric&mods=cinder-tyrant',
    'game=1.20.1&loader=Unknown&mods=cinder-tyrant',
    'game=1.20.1&loader=Fabric'
  ]) {
    const p = page(bad+'&side=server');
    assert.deepEqual(p.rows(),[]);
    assert.ok(p.get('location').hidden && p.get('utils').hidden && p.get('runtime').hidden);
    p.close();
  }
  for (const [q,ids] of [
    ['game=26.2&loader=Fabric&mods=grand-workshop-companions,praseodymium',[8913446,9854533,9127858]],
    ['game=1.21.1&loader=Fabric&mods=cinder-tyrant&api=8786256',[8786256,9964750]],
    ['game=1.21.1&loader=Forge&mods=grand-workshop-cultivation',[10018941,9975843]],
    ['game=26.3+Snapshot+6&loader=Fabric&mods=ideas-workshop',[8528275,8527200,9858587]]
  ]) {
    const p = page(q+'&side=server');
    assert.deepEqual(sorted(p.rows()),sorted(ids),q);
    assert.deepEqual(p.rows('extra-list'),[]);
    if (q.includes('&api=')) {
      p.get('player').click();
      assert.equal(p.queryNow().get('api'),'8786256');
      p.get('host').click();
      assert.equal(p.queryNow().get('api'),'8786256');
    }
    p.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Server placement checks passed', totals,
    {mods:seen.size,libraries:seenLibs.size,playerOnlyChecks:excluded.length});
}
run().catch(e => {console.error(e);process.exitCode=1;});
