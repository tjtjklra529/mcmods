// Run with Node 24 and jsdom. Optional argument: an independent release inventory.
// In that mode run from the inventory's base directory to resolve its local paths.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash, webcrypto} = require('node:crypto');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
const inventory = process.argv[2] && JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).files;
const html = read('install/index.html'), script = read('assets/install.js'), archive = read('assets/profile-archive.js');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const projects = JSON.parse(read('catalog.json')).projects;
const ideas = projects.find(p => p.id === 1699936), tools = projects.find(p => p.id === 1821831);
const pr = projects.find(p => p.id === 1702292);
const startup = [9976106,9156957,9146023,9145738,9145586,9144928,9130501,9129684,9129395,9129177,9129004,9128615,9127014,8918322];
const carry = projects.find(p => p.id === 1720494);
const protectedTransfer = [10265204,9974261];
const workshop = projects.find(p => p.id === 1700306);
const forgeLoot = [10226483,10226494], lootURL = 'https://mcmods.esmp.app/launch/#forge-loot';
const garden = projects.find(p=>p.id===1821928), care=[9751439, 9751498, 9751606, 9751654, 9751655, 9751664, 9751666, 9751669, 9751679, 9751680, 9751682, 10727991, 10727993, 10730097, 10730104, 10730107, 10730112, 10730117, 10730123, 10730124, 10730126, 10730132, 10730135, 10730145, 10730146, 10730148, 10730149, 10730150], previews=[10730097, 10730104, 10730107, 10730112, 10730117, 10730123, 10730124, 10730126, 10730132, 10730135, 10730145, 10730146, 10730148, 10730149, 10730150], gap=[10727991, 10727993];
const builds = [ideas, tools, pr, carry, workshop, garden].flatMap(p => p.files);
const byId = new Map(builds.map(f => [f.id, f]));
const dye = [9859149,9858754,9858587,9425462,9425450,9425261,9425244,9319150,9319128,9319112,
             9319105,9306658,9306605,9306512,9306448,9206160,9130209,9129820,9039426,9030711];
const ammo = [9740687,9740320,9738575];
const rules = [
  ...previews.map(id => [garden,[id],'Match the 26.3 preview','Check your files',
    'heedless-horticulture/?' + new URLSearchParams({mc:byId.get(id).gameVersions[0],loader:'Fabric'}) + '#check-your-files',
    /Use Minecraft 26.3 .* with Fabric API .*Back up/]),
  [garden, care, 'Before harvesting', 'Prickly care', 'heedless-horticulture/#start-a-prickly-patch', /plain bottles.*named ones.*intact plants.*Scrape painted iron/],
  [garden, gap, 'Check the API filename', 'Snapshot setup', 'heedless-horticulture/#choose-your-files', /26\.1-snapshot.*Snapshot 4.*fabric-api-0\.163\.0\+26\.4\.jar.*Snapshot 5.*fabric-api-0\.164\.1\+26\.4\.jar/],
  [workshop, forgeLoot, 'Singleplayer on Forge 51.0.33', 'See the loot error in Launch Help', lootURL, /If you used Quick Play.*loot error.*mob dies.*break a block.*quit.*back up.*Try opening a copy.*title screen/],
  [carry, protectedTransfer, 'Transfers on protected servers', 'Bindle controls', 'carry-quarry/#pack-and-unload-a-bindle', /spare block.*refused.*inventory.*ground.*in air.*overflow/i],
  [pr, startup, 'Before you launch', 'Graphics guide', 'praseodymium/#adaptive-visuals-and-render-controls', /turns off VSync.*Unlimited.*saves.*each time.*Video Settings/i],
  [ideas, dye, 'Protect your gear', 'Dye guide', 'ideas-workshop/#colored-liquids-and-other-worlds', /loose dye.*inside a bundle/i],
  [tools, ammo, 'Choosing ammunition', 'Slingshot guide', 'useful-stuff-survival-tools/#load-a-slingshot-or-assemble-arrows', /main hand.*offhand.*quiver/i],
  [tools, ammo, 'Moving a quiver', 'Storage guide', 'useful-stuff-survival-tools/#carry-light-and-ammunition', /beyond the ninth.*quiver/i]
].map(([project, ids, title, label, fragment, pattern]) => {
  const url = fragment.startsWith('https://') ? fragment : 'https://wiki.mcmods.esmp.app/mods/' + fragment;
  const entry = data.itemAdvice.find(row => row.url === url);
  assert.equal(entry?.project, project.id, title);
  assert.equal(entry.title, title);
  assert.equal(entry.label, label);
  assert.equal(!!entry.playerOnly, project === workshop);
  assert.match(entry.text, pattern);
  assert.deepEqual([...entry.files].sort(), [...ids].sort());
  for (const id of ids) {
    assert(project.files.some(f => f.id === id && f.role === 'Primary'));
    assert.equal(data.ownerByFile[id], project.id);
    assert(data.pins[id] || data.history[id]?.pin);
  }
  return {...entry, files:ids};
});
assert.equal(data.itemAdvice.length, rules.length);
assert.equal(new Set([...dye, ...ammo, ...startup, ...protectedTransfer, ...forgeLoot,...care,...gap,...previews]).size, 69);
assert.match(read('launch/index.html'), /location\.hash\s*===\s*['"]#forge-loot['"]\s*\)\s*inspect\(sample\.loot,/);
for (const id of forgeLoot) {
  const f = byId.get(id);
  assert.deepEqual(f.gameVersions, ['1.21']);
  assert.deepEqual(f.loaders, ['Forge']);
  assert.match(data.builds[id].hint, /^Forge 51\.0\.33 ·/);
}
const wanted = ids => rules.filter(r => r.files.some(n => ids.includes(n)));
const marker = '[data-item-advice]';
const errors = [];
const counts = {pages:0, releases:0, plans:0, local:0, historical:0, imports:0, archivedBytes:0};
function adviceUrl(href, pair) {
  if (!pair || href === lootURL || href.includes('?mc=')) return href;
  const [mc,loader] = pair.split('|');
  return href.replace('#','?' + new URLSearchParams({mc,loader}) + '#');
}
function check(container, ids, direct=false, pair) {
  const expected = wanted(ids), shown = [...container.querySelectorAll(marker)];
  assert.equal(shown.length, expected.length, 'Advice for ' + ids);
  for (const r of rules) {
    const url = adviceUrl(r.url, pair);
    const matches = shown.filter(el => el.querySelector('a')?.href === url);
    const n = Number(expected.includes(r));
    assert.equal(matches.length, n, r.title + ' for ' + ids);
    assert.equal(container.querySelectorAll('a[href="' + url + '"]').length, n);
    if (!n) continue;
    const el = matches[0];
    assert.equal(Number(el.dataset.itemAdvice), direct ? ids[0] : r.project);
    assert.equal(el.querySelector('a').textContent, r.label);
    const fletch=!direct && Number(r.project)===1821831 && r.title==='Choosing ammunition';
    assert.equal(el.querySelectorAll('a[href="/fletching/"]').length, Number(fletch));
    const palette=!direct && Number(r.project)===1702292;
    assert.equal(el.querySelectorAll('a[href="/hotbars/"]').length, Number(palette));
    assert.equal(el.textContent.trim(), r.title + ' · ' + r.text + ' ' + r.label + (palette?' · Compare saved hotbars':'') + (fletch?' · Plan arrows and sling shots':''));
  }
}
function projectPages() {
  for (const p of projects) {
    const page = read('projects/' + p.slug + '/index.html');
    counts.pages++;
    if (![ideas, tools, pr, carry, workshop, garden].includes(p)) {
      assert(!page.includes('data-item-advice'), p.slug);
      continue;
    }
    const w = new JSDOM(page).window;
    try {
      let total = 0;
      for (const f of p.files) {
        const card = w.document.getElementById('file-' + f.id);
        assert(card, 'Missing release ' + f.id);
        check(card, [f.id], true);
        total += wanted([f.id]).length;
        counts.releases++;
      }
      assert.equal(w.document.querySelectorAll(marker).length, total);
    } finally { w.close(); }
  }
  const w = new JSDOM(read('collections/index.html')).window;
  try {
    const cards = [...w.document.querySelectorAll('.file[data-record]')];
    assert(cards.some(card => card.id === 'file-10226494'));
    for (const card of cards) check(card, [Number(card.id.slice(5))], true);
    assert.equal(w.document.querySelectorAll(marker).length, 1);
    counts.collections = cards.length;
  } finally { w.close(); }
}
const digest = b => createHash('sha256').update(b).digest('hex');
const testBytes = id => Buffer.from('local file fixture #' + id);
const localIds = builds.filter(f => f.role === 'Primary').map(f => f.id);
function open(game, loader, mods, local=false) {
  const url = 'https://mcmods.esmp.app/install/?' + new URLSearchParams({game, loader, mods}) + '#downloads';
  const w = new JSDOM(html, {url, runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError', e => errors.push(String(e)))}).window;
  Object.assign(w, {File, Blob, TextDecoder, DecompressionStream, fetch:()=>assert.fail('Unexpected request')});
  Object.defineProperty(w.crypto, 'subtle', {value:webcrypto.subtle});
  if (local && !inventory) {
    const sample = structuredClone(data);
    for (const id of localIds) {
      const bytes = testBytes(id), pin = [bytes.length, digest(bytes)];
      if (sample.history[id]) sample.history[id].pin = pin;
      else sample.pins[id] = pin;
    }
    w.document.getElementById('plan-data').textContent = JSON.stringify(sample);
  }
  w.eval(archive);
  w.eval(script);
  return w;
}
function plans() {
  const tested = new Set();
  for (const [pair, available] of Object.entries(data.rows)) {
    for (const key of ['heedless-horticulture', 'ideas-workshop', 'useful-stuff-survival-tools', 'praseodymium', 'carry-quarry',
                       'grand-workshop-core', 'grand-workshop-complete']) {
      const id = available[key];
      if (!id) continue;
      const [game, loader] = pair.split('|');
      const w = open(game, loader, key), el = n => w.document.getElementById(n);
      try {
        assert(el('required').querySelector('[data-file="' + id + '"]'));
        check(el('notice'), [id], false, pair);
        let copy = '';
        w.navigator.clipboard = {writeText:async text => {copy=text;}};
        el('copy-list').click();
        assert(copy.includes(byId.get(id).downloadUrl));
        for (const r of rules) {
          const n = Number(r.files.includes(id));
          for (const text of [adviceUrl(r.url, pair), r.text]) assert.equal(copy.split(text).length - 1, n, pair + ' ' + r.title);
        }
        if (forgeLoot.includes(id) || protectedTransfer.includes(id)) {
          el('host').click();
          check(el('notice'), forgeLoot.includes(id) ? [] : [id], false, pair);
          copy = '';
          el('copy-list').click();
          assert(copy.includes(byId.get(id).downloadUrl));
          assert(!copy.includes(lootURL) && !copy.includes('Quick Play'));
          el('player').click();
          check(el('notice'), [id], false, pair);
        }
        el('clear').click();
        check(el('notice'), []);
        tested.add(id);
        counts.plans++;
      } finally { w.close(); }
    }
  }
  assert.deepEqual([...tested].filter(id => wanted([id]).length).sort(),
                   [...startup,...ammo,...protectedTransfer,...forgeLoot,...care,9859149,9858754,9858587,9425261,9425244].sort());
  assert(tested.has(9859202) && tested.has(9425380));
}
async function select(w, input, files, busy) {
  const el = w.document.getElementById(input);
  Object.defineProperty(el, 'files', {value:files, configurable:true});
  el.dispatchEvent(new w.Event('change'));
  for (let i=0; i<500 && busy(); i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert(!busy(), 'Timed out processing ' + input);
}
async function localFiles() {
  const w = open('1.21.1', 'Fabric', 'ideas-workshop', true), el = n => w.document.getElementById(n);
  const bytes = id => {
    if (!inventory) return testBytes(id);
    const b = fs.readFileSync(inventory[id].local);
    assert.equal(digest(b), inventory[id].sha256);
    return b;
  };
  async function review(ids, altered=false) {
    const files = ids.map(id => {
      const b = bytes(id);
      if (altered) b[0] ^= 1;
      return new File([b], byId.get(id).filename);
    });
    await select(w, 'owned-files', files, () => el('owned-count').textContent.startsWith('Checking'));
    const matches = [...el('owned-results').querySelectorAll('[data-match]')].map(e => Number(e.dataset.match));
    assert.deepEqual([...new Set(matches)].sort(), altered ? [] : [...new Set(ids)].sort());
    check(el('review'), altered ? [] : ids);
    check(el('notice'), []);
  }
  try {
    for (const id of localIds) {
      await review([id]);
      counts.local++;
      if (wanted([id]).length && data.history[id]) counts.historical++;
      if (inventory) counts.archivedBytes += inventory[id].bytes;
    }
    assert.equal(counts.historical, 15);
    await review(forgeLoot);
    await review(forgeLoot,true);
    await review([9039426,9039426,9740687]);
    await review([9129177,9129177,9976106]);
    await review([9976106],true);
    await review([9030711]);
    await review([9859149,9740320],true);
    await review([9738575]);
    el('forget').click();
    check(el('review'), []);
    assert.equal(el('owned-results').children.length, 0);
  } finally { w.close(); }
}
async function imports() {
  const w = open('1.21.1', 'Fabric', 'ideas-workshop'), el = n => w.document.getElementById(n);
  const before = el('downloads').innerHTML;
  const entry = (fileID, required=true, projectID=data.ownerByFile[fileID]) => ({fileID, required, projectID});
  async function review(rows, expected) {
    const f = byId.get(rows[0].fileID);
    const loader = f.loaders[0].toLowerCase();
    const manifest = {manifestType:'minecraftModpack', manifestVersion:1,
      minecraft:{version:f.gameVersions[0], modLoaders:[{id:forgeLoot.includes(f.id) ? 'forge-51.0.33' : loader+'-0.19.5',primary:true}]}, files:rows};
    await select(w, 'profile-file', [new File([JSON.stringify(manifest)],'manifest.json')],
                 () => el('profile-status').textContent.includes('Reading'));
    assert.match(el('profile-status').textContent, /files? recognized/);
    check(el('profile-review'), expected);
    assert.equal(el('downloads').innerHTML, before);
    counts.imports++;
  }
  try {
    for (const id of localIds) {
      await review([entry(id)], [id]);
      if (!wanted([id]).length) continue;
      await review([entry(id,false)], []);
      await review([entry(id,true,data.ownerByFile[id]===ideas.id ? tools.id : ideas.id)], []);
    }
    await review([entry(9129177,false),entry(9129177)], [9129177]);
    await review([entry(9129177),entry(9129177)], [9129177]);
    await review([entry(9039426,false),entry(9039426)], [9039426]);
    await review([entry(9740687),entry(9740687,false)], [9740687]);
    await review([entry(9030711),entry(9858587,false)], [9030711]);
    await review([entry(9039426),entry(9858587)], [9039426,9858587]);
    await review(forgeLoot.map(id => entry(id)), forgeLoot);
    el('profile-clear').click();
    check(el('profile-review'), []);
  } finally { w.close(); }
}
(async () => {
  projectPages();
  plans();
  await localFiles();
  await imports();
  assert.deepEqual(errors, []);
  console.log(JSON.stringify(counts));
})().catch(err => { console.error(err); process.exitCode = 1; });
