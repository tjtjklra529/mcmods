// Run from tools with Node 24 and jsdom. This suite is fully offline.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {JSDOM, VirtualConsole} = require('jsdom');
const checks = require('../assets/install.js');
const {prepare, archive} = require('../assets/profile-maker.js');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const html = read('install/index.html');
const table = id => JSON.parse(html.split('id="' + id + '">')[1].split('</script>')[0]);
const options = table('profile-loaders'), data = table('plan-data');
const win = {};
vm.runInNewContext(read('assets/profile-archive.js'), {window:win, TextDecoder, DecompressionStream});
const pick = (pair, mods, api) => prepare(options, data, pair, checks.resolve(data, pair, mods, api), checks);
const ids = p => JSON.parse(p.text).files.map(f => f.fileID).sort((a,b) => a-b);
const main = '1.21.1|Fabric', cinder = 'cinder-tyrant', carry = 'carry-quarry';
const triple = ['grand-workshop-complete', 'grand-workshop-core', 'grand-workshop-cultivation'];
const stats = {selections:0, invalid:0, distinct:0, manual:0, profiles:0, pairs:0, loaders:{}, beta:0, shared:0};

async function matrix() {
  const names = new Set(), pairs = new Set();
  for (const [pair, available] of Object.entries(data.rows)) {
    const [game, loader] = pair.split('|'), keys = Object.keys(available);
    const visited = new Set();
    for (let mask=1; mask < 2**keys.length; mask++) {
      stats.selections++;
      const mods = keys.filter((_, n) => mask & (1 << n));
      const plan = checks.resolve(data, pair, mods);
      if (!plan.mods) {
        assert.equal(prepare(options, data, pair, plan, checks), null);
        stats.invalid++;
        continue;
      }
      const expected = [...plan.mods.map(m => m.id), ...plan.libraries].sort((a,b) => a-b);
      if (visited.has(expected.join())) continue;
      visited.add(expected.join());
      stats.distinct++;
      const answer = prepare(options, data, pair, plan, checks);
      const manual = !options.loaders[pair] || expected.some(id => [9127858,10226483,10226494,2722319,3630946].includes(id)) ||
        plan.libraries.some(id => !data.libraryGames[id]?.includes(game)) || checks.shulkerAdvice(data, expected).length;
      if (manual) {
        assert.equal(answer, null, pair+' '+expected);
        stats.manual++;
        continue;
      }
      assert(answer, pair+' '+expected);
      assert(!names.has(answer.filename));
      names.add(answer.filename);
      assert.match(answer.filename,/^Pixistone-[0-9.]+-[a-z]+-[0-9.]+(?:-beta)?-[0-9a-f]{8}\.zip$/);
      assert.deepEqual(ids(answer), expected);
      const bytes = archive(answer.text);
      const scan = await win.readPackManifest.inspect(new File([bytes],answer.filename), data.pins);
      assert(scan.inspected && scan.zip && scan.text === answer.text && !scan.included.length && !scan.skipped);
      const round = checks.analyzeProfile(scan.text, data, scan);
      assert.equal(round.pair, pair);
      assert.deepEqual(round.issues, []);
      const pack = JSON.parse(scan.text), owners = new Set();
      assert.equal(pack.minecraft.version, game);
      assert.deepEqual(pack.minecraft.modLoaders, [{id:options.loaders[pair],primary:true}]);
      for (const f of pack.files) {
        assert(f.required && !owners.has(f.projectID));
        assert.equal(f.projectID, data.ownerByFile[f.fileID] ?? data.libraries[f.fileID].project);
        owners.add(f.projectID);
        assert(!data.extras[f.fileID] && !data.serverFiles.items[f.fileID] && !data.dataPacks[f.fileID]);
      }
      assert.equal(answer.previews.length, expected.filter(id => options.beta.includes(id)).length);
      stats.profiles++;
      if (answer.previews.length) stats.beta++;
      if (plan.unified) stats.shared++;
      stats.loaders[loader] = (stats.loaders[loader] || 0) + 1;
      pairs.add(pair);
    }
  }
  stats.pairs = pairs.size;
  assert.equal(stats.profiles + stats.manual, stats.distinct);
  assert(stats.profiles > 5000 && stats.pairs > 45);
}

function edgeCases() {
  const shared = pick(main, [cinder,carry]);
  assert.deepEqual(ids(shared), [8786256,9964750,9982079]);
  assert.deepEqual(archive(shared.text), archive(pick(main,[carry,cinder]).text));
  assert.deepEqual(ids(pick(main, [cinder], 8786256)), [8786256,9964750]);
  assert.deepEqual(ids(pick(main, [cinder])), [6941910,9964750]);
  assert.deepEqual(ids(pick('1.21.1|Forge',[triple[2]])),[9975843,10018941]);
  const old = pick('1.20.1|Fabric', [cinder,'more-ores-more-fun','praseodymium']);
  assert(ids(old).includes(8784061) && ids(old).length === 4);
  assert.equal(pick(main, triple), null);
  const plan = checks.resolve(data, main, [cinder]);
  for (const libraries of [[],[6941910,6941910],[6941910,8786256]]) {
    assert.equal(prepare(options, data, main, {...plan,libraries}, checks), null);
  }
  for (const loader of ['fabric-0.1.0','forge-52.1.20','fabric-latest','fabric-0.19.5/../../']) {
    assert.equal(prepare({...options,loaders:{[main]:loader}}, data, main, plan, checks), null);
  }
  const pair = '1.20.1|Forge';
  assert.equal(prepare({...options,loaders:{[pair]:'forge-48.0.0'}}, data, pair,
    checks.resolve(data,pair,[triple[0]]), checks), null);
}

async function interaction() {
  const console = new VirtualConsole(), errors = [], saved = [];
  console.on('jsdomError', e => errors.push(e));
  function launch(query) {
    const {window:w} = new JSDOM(html, {url:'https://mcmods.esmp.app/install/?'+query, runScripts:'outside-only', virtualConsole:console});
    let blob;
    Object.assign(w, {TextEncoder, TextDecoder, Blob, fetch:() => { throw Error('unexpected network request'); }});
    w.URL.createObjectURL = b => { blob = b; return 'blob:local'; };
    w.URL.revokeObjectURL = () => {};
    w.HTMLAnchorElement.prototype.click = function() {
      assert.equal(this.href,'blob:local');
      saved.push({blob, name:this.download});
    };
    for (const asset of ['profile-archive','profile-maker','install']) w.eval(read('assets/'+asset+'.js'));
    return [w, id => w.document.getElementById(id)];
  }
  const query = 'game=1.21.1&loader=Fabric&mods=cinder-tyrant,carry-quarry';
  const [w, el] = launch(query);
  assert(!el('player-profile').hidden && el('manual-profile').hidden && !saved.length);
  assert.match(el('profile-contents').textContent,/2 mods \+ 1 library/);
  const old = el('save-profile').onclick;
  el('save-profile').click();
  assert.equal(saved.length, 1);
  assert(el('profile-how').open);
  const expected = pick(main, [cinder,carry]);
  assert.equal(saved[0].name, expected.filename);
  assert.deepEqual(new Uint8Array(await saved[0].blob.arrayBuffer()), archive(expected.text));
  el('host').click();
  assert(el('player-profile').hidden && el('manual-profile').hidden && !el('profile-how').open);
  el('save-profile').click();
  old();
  assert.equal(saved.length, 1);
  el('player').click();
  assert(!el('player-profile').hidden);
  assert.equal(el('profile-save-status').textContent,'');
  old();
  assert.equal(saved.length, 1);
  w.URL.createObjectURL = () => { throw new Error('test failure'); };
  el('save-profile').click();
  assert.match(el('profile-save-status').textContent,/individual downloads/);
  el('clear').click();
  assert(el('player-profile').hidden);
  w.close();
  for (const raw of [query+'&game=1.20.1',query+'&mods='+cinder,query+',unknown',query+'&side=server',
    'game=1.21.1&loader=Fabric&mods='+triple.join(','), 'game=1.14.2&loader=Fabric&mods='+cinder,
    'game=26.2&loader=Fabric&mods=grand-workshop-companions', 'game=1.21&loader=Forge&mods='+triple[0],
    'game=1.20.1&loader=Fabric&mods=carry-quarry,ideas-workshop','']) {
    const [page,get] = launch(raw);
    assert(get('player-profile').hidden, raw);
    get('save-profile').click();
    assert.equal(saved.length, 1);
    page.close();
  }
  assert.deepEqual(errors, []);
}
(async () => {
  edgeCases();
  await interaction();
  await matrix();
  console.log(JSON.stringify(stats));
})().catch(err => { console.error(err); process.exitCode = 1; });
