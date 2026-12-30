// Compare the native loaders for pinned library IDs in exports and direct file checks.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const {analyzeProfile, libraryPlatforms, libraryWarnings, libraryConflicts, resolve} = require('../assets/install.js');
const data = JSON.parse(fs.readFileSync(path.join(root, 'install/index.html'), 'utf8').split('id="plan-data">')[1].split('</script>')[0]);
const libraries = Object.keys(data.libraries).map(Number);
assert.equal(libraries.length, 60);
const projects = new Set(libraries.map(id => data.libraries[id].project));
assert.deepEqual(projects, new Set([306612, 400281, 353426, 634179]));
const fixtures = [
  ['1.20.1','Forge','47.4.28',9854596],
  ['1.21','Forge','51.0.33',10226494],
  ['1.21.1','Forge','52.1.20',10018879],
  ['26.1.2','Forge','64.1.6',9740687],
  ['26.3','Forge','66.0.3',9751606],
  ['1.21','NeoForge','21.0.167',10264095],
  ['1.21.1','NeoForge','21.1.267',9974261],
  ['26.1.2','NeoForge','26.1.2.95',9738575],
  ['26.3','NeoForge','26.3.0.118',9967530],
  ['26.3','NeoForge','26.3.0.118',10717763]
];
assert.deepEqual(new Set(fixtures.map(([game, platform]) => game + '|' + platform)),
  new Set(Object.keys(data.rows).filter(pair => /\|(?:Forge|NeoForge)$/.test(pair))));
function check([game, platform, version, mod], id, use, extra = []) {
  const entry = (fileID,required) => ({fileID, projectID:data.ownerByFile[fileID] || data.libraries[fileID].project, required});
  const files = [entry(mod, true), ...extra.map(n => entry(n,true))];
  if (use !== 'bundled') files.push(entry(id, use !== 'optional'));
  const pack = JSON.stringify({manifestVersion:1, manifestType:'minecraftModpack', overrides:'overrides', files,
    minecraft:{version:game, modLoaders:[{primary:true,id:platform.toLowerCase().replaceAll(' ', '-') + '-' + version}]}});
  const scan = use === 'manifest' ? null :
    {zip:true, inspected:true, skipped:0, included:use === 'bundled' ? [{id}] : []};
  return analyzeProfile(pack, data, scan);
}
let native = 0, gameOnly = 0, ignored = 0;
for (const fixture of fixtures) {
  const [game, loader, , mod] = fixture;
  for (const id of libraries) {
    const excluded = data.libraryGames[id] && !data.libraryGames[id].includes(game);
    const earlier = libraryConflicts(data,[id],game,null);
    const direct = libraryPlatforms(data,[mod,id,id],loader,earlier,[]);
    const from = id === 5955603 ? 'Quilt' : id === 8175062 ? 'Legacy Fabric' : 'Fabric';
    const context = game + ' ' + loader + ' #' + id;
    assert.equal(direct.length, excluded ? 0 : 1, context);
    assert.deepEqual(check(fixture,id,'optional').issues, [], context);
    ignored++;
    for (const use of ['manifest','required','bundled']) {
      const result = check(fixture,id,use);
      assert.equal(result.issues.length, 1, context + ': ' + result.issues.join(' '));
      assert.ok(result.issues[0].includes('#' + id), context);
      assert.deepEqual(result.plan.libraries, [], context);
      assert.deepEqual(result.plan.mods.map(m => m.id), [mod===9967530 ? 10717763 : mod===10018879 ? 10729746 : mod], context);
      if (excluded) {
        assert.match(result.issues[0], /excludes Minecraft/);
        assert.equal(result.dependencyIssues.length,0);
        gameOnly++;
      } else {
        assert.equal(result.issues[0], direct[0].text, context);
        assert.ok(result.issues[0].includes('targets ' + from + '.'), context);
        assert.ok(result.issues[0].includes('uses ' + loader + '.'), context);
        native++;
      }
    }
  }
}
const hearth = ['1.21.1','Forge','52.1.20',9971993];
assert.equal(check(hearth,8175062,'required',[10018941]).issues.length,1);
const incomplete = check(hearth,8175062,'required');
assert.deepEqual(incomplete.dependencyIssues.map(item => item.id).sort(),[10018941,8175062]);
assert.deepEqual(incomplete.plan.mods.map(m => m.id),[10018941,9971993]);
assert.deepEqual(libraryWarnings([8527200],'26.3|Forge'),[]);
assert.deepEqual(libraryPlatforms(data, libraries, undefined, [], []), []);
assert.deepEqual(libraryPlatforms(data, libraries,'Quilt',[],[]).map(r=>r.id),[8175062]);
assert.deepEqual(libraryPlatforms(data, [5955603],'Fabric',[],[{id:5955603}]),[]);
assert.deepEqual(libraryPlatforms(data, libraries,'Fabric',[],[]).map(r=>r.id),[5955603,8175062]);
// A legacy API has its own project ID, so a valid modern API cannot detect
// this extra file as a duplicate. Cover direct, manifest and bundled inputs.
const legacy = 8175062;
assert.deepEqual(libraryPlatforms(data, [legacy], [], [], []), []);
assert.deepEqual(libraryPlatforms(data, [legacy], ['Legacy Fabric','Fabric'], [], []), []);
assert.deepEqual(libraryPlatforms(data, [legacy], 'Fabric', [{id:legacy}], []), []);
assert.deepEqual(libraryPlatforms(data, [5955603], ['Fabric','Quilt'], [], []), []);
assert.match(libraryPlatforms(data, [legacy], ['Fabric','Quilt'], [], [])[0].text, /uses Fabric or Quilt/);
for (const [fixture, needed] of [
  [['1.21.1','Fabric','0.19.5',10268495],[8786256]],
  [['1.21.1','Quilt','0.30.2',10268003],[8786256]],
  [['1.0','Ornithe Fabric','0.19.5',9578516],[]]
]) {
  const direct = libraryPlatforms(data, [...needed,legacy,legacy], fixture[1], [], []);
  assert.deepEqual(direct.map(w => w.id), [legacy]);
  assert.ok(direct[0].text.includes('targets Legacy Fabric. Your setup uses ' + fixture[1] + '.'));
  assert.deepEqual(check(fixture,legacy,'optional',needed).issues, []);
  for (const use of ['manifest','required','bundled']) {
    const r = check(fixture,legacy,use,needed);
    assert.deepEqual(r.issues, [direct[0].text]);
    assert.deepEqual(r.plan.libraries, needed);
  }
}
let legacyPins = 0;
for (const [pair, choices] of Object.entries(data.rows)) {
  const [game, loader] = pair.split('|');
  if (loader !== 'Legacy Fabric') continue;
  const mod = choices['cinder-tyrant'];
  assert.deepEqual(libraryPlatforms(data, [legacy], loader, [], []), []);
  if (!data.builds[mod].required.includes(legacy)) continue;
  for (const use of ['manifest','required','bundled']) {
    const r = check([game,loader,'0.19.5',mod],legacy,use);
    assert.deepEqual(r.issues, [], pair);
    assert.deepEqual(r.plan.libraries, [legacy]);
  }
  legacyPins++;
}
assert.equal(legacyPins, 11);
let clean = 0;
for (const [pair, choices] of Object.entries(data.rows)) {
  for (const key of Object.keys(choices)) {
    const plan = resolve(data,pair,[key]);
    assert.deepEqual(libraryPlatforms(data,plan.libraries,pair.split('|')[1],[],[]),[],pair + ' ' + key);
    clean++;
  }
}
assert.equal(native + gameOnly, fixtures.length * libraries.length * 3);
console.log(JSON.stringify({native,gameOnly,ignored,clean,legacyPins}));
