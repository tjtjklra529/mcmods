// Compare the client checker with the published server picker across every subset.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {extraCatalog, serverOptions, catalog, analyzeProfile} = require('../assets/install.js');
const read = s => fs.readFileSync(path.resolve(__dirname, '..', s), 'utf8');
const data = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const setup = JSON.parse(read('server-plugins/index.html').split('data-server-data>')[1].split('</script>')[0]);
const {items, combined} = data.serverFiles;
const actual = extraCatalog(data), primary = catalog(data);
const records = [...Object.values(items), ...combined];
const slugs = {c:'cinder-tyrant-server-edition', h:'heedless-horticulture-server-edition', u:'useful-stuff-server-tools'};
// Compare the client set by ID so an unrelated mod release cannot invalidate this check.
const clients = new Set([data.ownerByFile, data.libraries, data.extras].flatMap(group => Object.keys(group).map(Number)));
assert.deepEqual(new Set(primary.index.keys()), clients);
assert.deepEqual(new Set(Object.keys(primary.pins).map(Number)), clients);
assert.equal(records.length, 107);
assert.equal(Object.keys(actual.pins).length, 88);
assert.equal(setup.plans.length, 48);
for (const f of records) {
  assert.equal(actual.sizes.get(f.bytes).get(f.sha256), f);
  assert(!actual.sizes.get(f.bytes).has('0'.repeat(64)));
  if (f.historical || f.type === 'hud') assert.deepEqual(serverOptions(data, [f]), []);
  if (!f.id) continue;
  assert(!primary.index.has(f.id) && !data.ownerByFile[f.id] && !data.libraries[f.id]);
  assert.deepEqual(actual.pins[f.id], [f.bytes, f.sha256]);
  assert(read(f.path.slice(1)+'index.html').includes('id="file-'+f.id+'"'));
}
const paths = new Set(), outputs = new Set();
let recipes = 0;
for (const {game, server, picks} of setup.plans) {
  for (let mask=1; mask < (1<<picks.length); mask++) {
    const chosen = picks.filter((_,i) => mask & (1<<i));
    const jars = chosen.map(p => items[p.jar]), art = chosen.map(p => items[p.pack]);
    const keys = jars.map(f => f.keys).join('');
    const match = rows => {
      const current = serverOptions(data, rows).filter(r => r.game === game &&
        r.loader === (server === 'Bukkit' ? 'CraftBukkit' : server));
      assert.equal(current.length, 1, [game,server,keys]);
      return current[0];
    };
    const plan = match([...jars, ...art]);
    assert.deepEqual(match(jars), plan);
    assert.deepEqual(match(art), plan);
    const query = new URLSearchParams({game,loader:server,plugins:jars.map(f=>slugs[f.keys]).join(',')});
    const clientQuery = new URLSearchParams(query);
    if (keys.includes('c') && game !== '1.20.1') clientQuery.set('hud', 'choose');
    assert.deepEqual(match([...jars, items[9747631]]), {...plan, path:'/server-plugins/?' + clientQuery + '#setup'});
    assert.equal(plan.path, '/server-plugins/?' + query + '#setup');
    const config = new URLSearchParams({mc:game,loader:plan.loader,
      jars:jars.map(f=>f.id).join(','),art:art.map(f=>f.id).join(',')});
    assert.equal(plan.check, setup.projects[jars[0].project].wiki + '?' + config + '#server-files');
    paths.add(plan.path);
    if (keys.length===1) continue;
    const merged = combined.find(f => f.keys===keys && f.game===game);
    assert(merged);
    assert.deepEqual(match([merged,...jars]), plan);
    assert.deepEqual(match([merged]), plan);
    assert.deepEqual(serverOptions(data, [merged,...art]), []);
    outputs.add(merged.sha256);
    recipes++;
  }
}
assert.equal(paths.size,116);
assert.equal(recipes,42);
assert.equal(outputs.size,19);
assert.deepEqual(serverOptions(data, [items[10018358],items[9747796]]), []);
assert.deepEqual(serverOptions(data, [items[10018358],items[9982849]]), []);
const view = serverOptions(data, [items[10020665],items[10021138]]);
assert.equal(view.filter(x=>x.game==='1.20.4').map(x=>x.loader).join(','),'Paper');
assert.equal(items[9979172].bytes,items[9975385].bytes);
assert.notEqual(items[9979172].sha256,items[9975385].sha256);
function review(files, included=[]) {
  const text = JSON.stringify({manifestVersion:1, manifestType:'minecraftModpack', files,
    minecraft:{version:'1.20.1',modLoaders:[{primary:true,id:'fabric-0.16.14'}]}});
  return analyzeProfile(text, data, {included:included.map(id=>({id})),zip:true,inspected:true,skipped:0});
}
const client = {projectID:1762839,fileID:9966262,required:true};
const original = review([client]);
assert(original.plan);
for (const f of Object.values(items)) {
  const entry = {projectID:f.project,fileID:f.id,required:true};
  const only = review([entry]);
  assert(!only.plan && !only.found.length && !only.outside);
  assert.equal(only.extra[0].file,f);
  const optional = review([client,{...entry,required:false}],[f.id]);
  assert.deepEqual(optional.extra,[{file:f,bundled:1,required:false}]);
  assert.deepEqual(optional.plan,original.plan);
  assert.deepEqual(optional.choices,original.choices);
  const invalid = review([{...entry,projectID:1762839}]);
  assert.equal(invalid.outside,1);
  assert(!invalid.extra.length && !invalid.plan);
  const duplicate = review([client,entry],[f.id]);
  assert(!duplicate.plan);
}
console.log(JSON.stringify({files:records.length, routes:paths.size, merged:recipes, outputs:outputs.size,
  exportEntries:Object.keys(items).length, modIndex:primary.index.size}));
