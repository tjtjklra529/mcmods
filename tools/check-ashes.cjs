// Node 24 + jsdom. Optional --proof <file> reads the archived release inventory
// and real JARs relative to the working directory. No files are sent or written.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {webcrypto, createHash} = require('node:crypto');
const {crc32} = require('node:zlib');
const {JSDOM, VirtualConsole} = require(process.env.MCMODS_JSDOM || 'jsdom');
const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
const proof = process.argv.indexOf('--proof');
const inventory = proof < 0 ? null : JSON.parse(fs.readFileSync(process.argv[proof + 1], 'utf8')).files;
const sha = b => createHash('sha256').update(b).digest('hex');
const project = JSON.parse(read('catalog.json')).projects.find(p => p.id === 1762839);
const releases = new Map(project.files.filter(f => f.role === 'Primary').map(f => [f.id, f]));
const digests = JSON.parse(read('tools/release-digests.json'));
const site = 'https://mcmods.esmp.app';
const base = site + '/projects/cinder-tyrant/';
const cards = read('projects/cinder-tyrant/index.html');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const errors = [], requests = [];
const log = new VirtualConsole().on('jsdomError', e => errors.push(e.message));
const config = url => ({url, runScripts:'outside-only', virtualConsole:log});
const counters = {cards:0, upgrades:0, files:0, manifests:0, archives:0, actual:0};

// Fixed cases independent of data.ashes. Include the first working 26.2 release
// and all four 26.3 files, which use different advancement syntax.
const expected = {
  9563281: [9857763, '26.1',   7853579],
  9563255: [9857766, '26.1.1', 7881865],
  9563258: [9857370, '26.1.2', 8831744],
  9563234: [9857328, '26.2',   8913446]
};
const affected = Object.keys(expected).map(Number);
const controls = [9857763,9857766,9857370,9856997,9857328,9306442,9630291,9854649,9862301];
const cases = [...affected,...controls];
const warning = /Ashes to Ashes fails to load/;
const upgradeLink = id => base + '?q=' + expected[id][0] + '#file-' + expected[id][0];
assert.deepEqual(data.ashes, Object.fromEntries(Object.entries(expected).map(([id,[current]]) => [id,current])));
assert.deepEqual(new Set([...releases.values()].filter(f => f.gameVersions.some(v => v.startsWith('26.')))
  .map(f => f.id)), new Set(cases));

function advice(box,id) {
  const [,game] = expected[id];
  assert.match(box.textContent, warning);
  assert.match(box.textContent, /first kill misses the 200 XP challenge reward/);
  assert.match(box.textContent, /Back up your world and update players and server/);
  const links = [...box.querySelectorAll('a')].filter(a => a.href === upgradeLink(id));
  assert.equal(links.length,1);
  assert.equal(links[0].textContent,'See 1.2.2 for Fabric ' + game);
}

function checkCards() {
  const {window:w} = new JSDOM(cards,config(base));
  try {
    const d = w.document;
    const visible = () => [...d.querySelectorAll('[data-record]:not([hidden])')].map(e => Number(e.id.slice(5)));
    for (const [id,f] of releases) {
      const row = d.getElementById('file-' + id);
      assert.equal(row.querySelector('a.button').href, f.downloadUrl);
      assert.equal(warning.test(row.textContent),Object.hasOwn(expected,id));
      if (expected[id]) {
        const [current,game,api] = expected[id];
        const target = releases.get(current);
        for (const release of [f,target]) {
          assert.deepEqual(release.gameVersions,[game]);
          assert.deepEqual(release.loaders,['Fabric']);
        }
        assert.match(f.name, /1\.1\.0/);
        assert.match(target.name, /1\.2\.2/);
        assert.equal(data.rows[game+'|Fabric']['cinder-tyrant'], current);
        assert.deepEqual(data.history[id].pairs,[game+'|Fabric']);
        assert.deepEqual(data.builds[current].required,[api]);
        assert.equal(data.builds[current].url,target.downloadUrl);
        assert.equal(target.dependencies.find(dep=>dep.projectId===306612).fileId,api);
        advice(row.querySelector('.heart-note'),id);
        counters.upgrades++;
      }
      counters.cards++;
    }
    w.eval(read('assets/filter.js'));
    const search = d.querySelector('[data-filters] [name=q]');
    for (const q of ['Ashes to Ashes','200 XP','challenge']) {
      search.value = q;
      search.dispatchEvent(new w.Event('input',{bubbles:true}));
      const packs = q === 'Ashes to Ashes' ? project.files.filter(f => f.ashesBackground).map(f => f.id) : [];
      assert.deepEqual(new Set(visible()),new Set([...affected,...packs]),q);
    }
  } finally {w.close();}
  for (const id of affected) {
    const {window:target} = new JSDOM(cards,config(upgradeLink(id)));
    try {
      target.eval(read('assets/filter.js'));
      const matches = [...target.document.querySelectorAll('[data-record]:not([hidden])')];
      assert.deepEqual(matches.map(e=>e.id),['file-'+expected[id][0]]);
      assert.equal(matches[0].querySelector('a.button').href,releases.get(expected[id][0]).downloadUrl);
    } finally {target.close();}
  }
}

// A minimal stored ZIP with a real CRC exercises the export reader as well as
// direct manifest.json selection. No actual user profile is needed.
function pack(text) {
  const name = Buffer.from('manifest.json'), body = Buffer.from(text);
  const u16 = n => Buffer.from([n,n >>> 8]);
  const u32 = n => Buffer.concat([u16(n),u16(n >>> 16)]);
  const fields = [u16(20),u32(0),u32(0),u32(crc32(body)),u32(body.length),u32(body.length),u16(name.length),u16(0)];
  const local = Buffer.concat([u32(0x04034b50),...fields,name,body]);
  const dir = Buffer.concat([u32(0x02014b50),u16(20),...fields,Buffer.alloc(14),name]);
  return new File([local,dir,u32(0x06054b50),u32(0),u16(1),u16(1),u32(dir.length),u32(local.length),u16(0)],'check.zip');
}
async function checkInputs() {
  const bytes = new Map();
  for (const id of cases) {
    const release = releases.get(id);
    const pin = data.history[id]?.pin || data.pins[id];
    assert.deepEqual(pin,[release.bytes,digests[id]]);
    if (inventory) {
      const content = fs.readFileSync(inventory[id].local);
      assert.deepEqual([content.length,sha(content)],pin);
      assert.equal(sha(content),inventory[id].sha256);
      bytes.set(id,content);
      counters.actual++;
    } else {
      const content = Buffer.from('Test Cinder archive ' + id);
      pin.splice(0,2,content.length,sha(content));
      bytes.set(id,content);
    }
  }
  const {window:w} = new JSDOM(html,config(site+'/install/#check'));
  try {
    const d = w.document;
    const get = id => d.getElementById(id);
    get('plan-data').textContent = JSON.stringify(data);
    Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:(...args)=>requests.push(args)});
    Object.defineProperty(w.crypto,'subtle',{value:webcrypto.subtle});
    w.eval(read('assets/profile-archive.js'));
    w.eval(read('assets/install.js'));
    const state = () => [w.location.href,get('downloads').innerHTML,w.localStorage.length,w.sessionStorage.length];
    const original = state();
    function select(input,files) {
      Object.defineProperty(input,'files',{value:files,configurable:true});
      input.dispatchEvent(new w.Event('change'));
    }
    async function wait(ok) {
      for (let i=0;i<200 && !ok();i++) await new Promise(resolve=>setTimeout(resolve,2));
      assert.ok(ok(),'file review did not finish');
    }
    function check(container,ids) {
      const warnings = [...container.querySelectorAll('[data-ashes]')];
      assert.deepEqual(warnings.map(w=>Number(w.dataset.ashes)).sort(),[...new Set(ids.filter(id=>expected[id]))].sort());
      for (const box of warnings) advice(box,Number(box.dataset.ashes));
      assert.deepEqual(state(),original);
    }
    async function upload(ids) {
      get('forget').click();
      select(get('owned-files'),ids.map((id,i)=>new File([bytes.get(id)],'renamed-private-'+i+'.jar')));
      await wait(()=>get('owned-results').querySelectorAll('li').length===ids.length);
      assert.deepEqual([...get('owned-results').querySelectorAll('[data-match]')].map(li=>Number(li.dataset.match)),ids);
      check(get('review'),ids);
      counters.files++;
    }
    async function profile(ids,zip,optional=false) {
      get('profile-clear').click();
      const version = releases.get(ids[0]).gameVersions[0];
      const text = JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',overrides:'overrides',
        minecraft:{version,modLoaders:[{primary:true,id:'fabric-0.19.5'}]},
        files:ids.map(fileID=>({fileID,projectID:project.id,required:!optional}))});
      select(get('profile-file'),[zip ? pack(text) : new File([text],'manifest.json')]);
      await wait(()=>get('profile-status').textContent.includes('recognized'));
      assert.deepEqual([...get('profile-review').querySelectorAll('[data-profile-id]')].map(li=>Number(li.dataset.profileId)).sort(),[...ids].sort());
      check(get('profile-review'),ids);
      counters[zip?'archives':'manifests']++;
    }
    for (const id of cases) {
      await upload([id]);
      await profile([id],false);
      await profile([id],true);
    }
    await upload([9563234,9857328,9563234]);
    await upload(affected);
    await profile([9563281],false,true);
    await profile([9563234,9857328],true);
    get('profile-clear').click();
    get('forget').click();
    assert.equal(d.querySelector('[data-ashes]'),null);
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
  } finally {w.close();}
}
checkCards();
checkInputs().then(()=>console.log(JSON.stringify(counters))).catch(error=>{console.error(error);process.exitCode=1;});
