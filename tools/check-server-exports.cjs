// Check finished server artwork separately from published JARs and resource packs.
// Node 24 and jsdom. No requests. A private hook can supply the actual editor outputs.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {JSDOM, VirtualConsole} = require('jsdom');
const {extraCatalog, serverOptions, catalog, analyzeProfile} = require('../assets/install.js');
const read = p => fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
const html = read('install/index.html'), script = read('assets/install.js');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const setup = JSON.parse(read('server-plugins/index.html').split('data-server-data>')[1].split('</script>')[0]);
const exportsList = JSON.parse(read('tools/cinder-server-exports.json'));
const digest = (b,alg='sha256') => crypto.createHash(alg).update(b).digest('hex');
const {items,combined} = data.serverFiles;
const catalogFiles = extraCatalog(data);
const prior = extraCatalog({...data,serverExports:[]});
const engine = name => name==='Bukkit' ? 'CraftBukkit' : name;
const local = f => catalogFiles.sizes.get(f.bytes)?.get(f.sha256);
const stats = {outlined:0,label:0,routes:0,negative:0,originals:0,ui:0,altered:0,network:0};
assert.deepEqual(exportsList,data.serverExports);
assert.deepEqual(prior.pins,catalogFiles.pins);
assert.deepEqual(catalog({...data,serverExports:[]}),catalog(data));
assert.equal(new Set(exportsList.map(r=>r.sha256)).size,32);
assert.equal(new Set(exportsList.map(r=>r.sha1)).size,32);
const originals = [...Object.values(items), ...combined];
for (const file of originals) {
  assert.equal(local(file),file);
  assert.deepEqual(serverOptions(data,[file]),serverOptions({...data,serverExports:[]},[file]));
  stats.originals++;
}
const profile = JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',files:[],
  minecraft:{version:'1.20.1',modLoaders:[{primary:true,id:'fabric-0.16.14'}]}});
const analyze = (source,id) => analyzeProfile(profile,source,{included:[{id}],zip:true,inspected:true,skipped:0});
for (const entry of exportsList) {
  assert.ok(['outlined','label'].includes(entry.kind));
  stats[entry.kind]++;
  assert.match(entry.sha1,/^[a-f0-9]{40}$/);
  const file=local(entry);
  assert.equal(file.type,'combined');
  assert.equal(file.local,true);
  assert.equal(file.id,undefined);
  assert(!prior.sizes.get(entry.bytes)?.has(entry.sha256));
  assert.deepEqual(analyze(data,file.id), analyze({...data,serverExports:[]},file.id));
  const stock=originals.find(f=>f.sha256===entry.source);
  assert.ok(stock && !stock.historical);
  assert.equal(stock.keys,entry.keys);
  assert.deepEqual(serverOptions(data,[stock,file]),[]);
  const actual=serverOptions(data,[file]);
  const expected=setup.plans.filter(p=>p.game===entry.game && entry.engines.includes(engine(p.server)));
  assert.deepEqual(actual.map(r=>r.loader).sort(),entry.engines.slice().sort());
  assert.equal(expected.length,actual.length);
  assert.deepEqual(serverOptions(data,[file,file]),actual);
  for (const option of actual) {
    const plan = expected.find(p=>engine(p.server)===option.loader);
    assert.ok(plan);
    const url=new URL(option.path,'https://mcmods.esmp.app/');
    assert.equal(url.searchParams.get('game'),entry.game);
    assert.equal(url.searchParams.get('loader'),plan.server);
    const check=new URL(option.check);
    assert.equal(check.origin,'https://wiki.mcmods.esmp.app');
    assert.equal(check.pathname,'/mods/cinder-tyrant-server-edition/');
    assert.equal(check.hash,'#server-files');
    assert.deepEqual([...check.searchParams],[['mc',entry.game],['loader',option.loader]]);
    const picks = plan.picks.filter(p=>entry.keys.includes(items[p.jar].keys));
    assert.equal(picks.length,entry.keys.length);
    assert.deepEqual(url.searchParams.get('plugins').split(',').sort(),picks.map(p=>items[p.jar].path.split('/')[2]).sort());
    const jars=picks.map(p=>items[p.jar]);
    assert.ok(serverOptions(data,[file,...jars]).some(r=>r.path===option.path));
    for (const pick of picks) {
      assert.deepEqual(serverOptions(data,[file,items[pick.pack]]),[]);
      stats.negative++;
    }
    stats.routes++;
  }
  for (const other of exportsList) {
    if (other===entry) continue;
    assert.deepEqual(serverOptions(data,[file,local(other)]),[]);
    stats.negative++;
  }
  for (const bad of [{...file,game:'9.9'}, {...file,engines:[]}, {...file,source:'0'.repeat(64)}]) {
    assert.deepEqual(serverOptions(data,[bad]),[]);
    stats.negative++;
  }
  for (const other of originals.filter(f=>f.type==='plugin' && (!entry.keys.includes(f.keys) ||
     !expected.some(p=>p.picks.some(v=>v.jar===f.id))))) {
    assert.deepEqual(serverOptions(data,[file,other]),[]);
    stats.negative++;
  }
}
assert.deepEqual([stats.outlined,stats.label,stats.routes,stats.originals],[31,1,80,107]);
async function run(bytes) {
  // Public CI uses representative payloads. The same browser flow can also
  // consume the real 32 ZIPs without checking any player assets into Git.
  const source=structuredClone(data), records=[...source.serverExports,
    ...source.serverFiles.combined,...Object.values(source.serverFiles.items)];
  const wire=new Map();
  for (const row of records) {
    if (!row.local && !row.kind && !exportsList.some(f=>f.source===row.sha256)) continue;
    const b=bytes ? bytes.get(row.sha256) : Buffer.from('local test payload '+row.sha256);
    assert.ok(b,'missing fixture '+row.sha256);
    wire.set(row.sha256,b);
    if (bytes) {
      assert.equal(b.length,row.bytes);
      assert.equal(digest(b),row.sha256);
      if (row.kind) assert.equal(digest(b,'sha1'),row.sha1);
    } else {
      row.bytes=b.length;
      row.sha256=digest(b);
    }
  }
  if (!bytes) for (const row of source.serverExports) row.source=digest(wire.get(row.source));
  const failures=[], vc=new VirtualConsole().on('jsdomError',e=>failures.push(e));
  const url='https://mcmods.esmp.app/install/#check';
  const dom=new JSDOM(html,{url,runScripts:'outside-only',virtualConsole:vc});
  const w=dom.window, d=w.document, field=d.getElementById('owned-files');
  const results=d.getElementById('owned-results'), review=d.getElementById('review');
  const get=selector=>review.querySelector(selector);
  try {
    Object.defineProperty(w,'crypto',{value:crypto.webcrypto});
    Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:()=>{stats.network++;throw Error('Network access');}});
    d.getElementById('plan-data').textContent=JSON.stringify(source);
    w.eval(read('assets/profile-archive.js'));
    w.eval(script);
    const baseline=d.getElementById('required').textContent;
    async function select(...payloads) {
      const files=payloads.map((b,i)=>new File([b],'renamed-'+i+'.zip'));
      Object.defineProperty(field,'files',{value:files,configurable:true});
      field.dispatchEvent(new w.Event('change',{bubbles:true}));
      for (let i=0;i<200 && results.children.length!==files.length;i++)
        await new Promise(resolve=>setTimeout(resolve,5));
      assert.deepEqual(failures,[]);
      assert.equal(results.children.length,files.length);
      assert.equal(w.location.href,url);
      assert.equal(d.getElementById('required').textContent,baseline);
      stats.ui++;
    }
    for (const row of exportsList) {
      const b=wire.get(row.sha256);
      await select(b);
      assert(results.querySelector('[data-server-export="'+row.kind+'"]'));
      assert(!results.querySelector('[data-match],[data-server-file],a[href*="#file-"]'));
      assert.equal(get('[data-export-hash]').textContent,row.sha1);
      assert.match(review.textContent,/direct HTTPS address/);
      assert.equal(get('.server-matches select').options.length,row.engines.length);
      if (row.keys.length>1) assert.match(review.textContent,/Only Cinder Tyrant/);
      const altered=Buffer.from(b);
      altered[altered.length-1]^=1;
      await select(altered);
      assert.match(results.textContent,/No exact match/);
      assert(!get('[data-export-hash],.server-matches'));
      stats.altered++;
      await select(b,wire.get(row.source));
      assert(get('[data-export-conflict]'));
      assert(!get('[data-export-hash],.server-matches'));
    }
    const b=wire.get(exportsList[0].sha256);
    await select(b,b);
    assert.match(review.textContent,/identical/);
    assert.equal(review.querySelectorAll('[data-export-hash]').length,1);
    await select(b,Buffer.alloc(10));
    assert.match(review.textContent,/unidentified/);
    d.getElementById('forget').click();
    assert.equal(review.textContent,'');
    assert.equal(results.textContent,'');
    assert.deepEqual(failures,[]);
    assert.equal(stats.network,0);
    return {...stats,actualZIPs:bytes ? exportsList.length : 0};
  } finally { w.close(); }
}
if (require.main===module) run().then(o=>console.log(JSON.stringify(o))).catch(e=>{console.error(e);process.exitCode=1;});
else module.exports=run;
