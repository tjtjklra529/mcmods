// Check the suggested Core and its own API together, separately from a new checklist.
// Run with Node 24 and jsdom. The in-memory exports never leave the process.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {crc32} = require('node:zlib');
const {JSDOM, VirtualConsole} = require('jsdom');
const {analyzeProfile} = require('../assets/install.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const entry = (fileID, required = true) => ({fileID, required,
  projectID:data.ownerByFile[fileID] ?? data.libraries[fileID]?.project ?? data.serverFiles.items[fileID].project});
const opt = id => entry(id,false);
const versions = {Fabric:'0.19.5', Quilt:'0.30.2', Forge:'52.1.20', NeoForge:'21.1.267'};
function manifest(pair, ids) {
  const [version,loader] = pair.split('|');
  const id = loader.toLowerCase() + '-' + (pair === '1.20.1|Forge' ? '47.4.28' :
    pair === '1.21|NeoForge' ? '21.0.167' : versions[loader]);
  return JSON.stringify({manifestVersion:1, manifestType:'minecraftModpack', overrides:'overrides',
    minecraft:{version,modLoaders:[{id,primary:true}]},
    files:ids.map(f => typeof f === 'number' ? entry(f) : f)});
}
function check(pair, ids, bundled = [], options = {}) {
  return analyzeProfile(manifest(pair,ids), data, {
    zip:true, inspected:true, skipped:0, included:bundled.map(id => ({id})), ...options
  });
}
const conditional = result => result.dependencyIssues.filter(w => /^If you (enable|install) Core #/.test(w.text));
const picks = result => result.dependencyIssues.filter(w => w.pick).map(w => w.pick).sort((a,b)=>a-b);
const tally = {addons:0, corePairs:0, alternativeCores:0, incompatibleApis:0, directWarnings:0, repairs:0, ui:0};

// Every supported Core for a current add-on must agree with the optional advice.
// Recheck the result with the actual files enabled and the original API installed.
for (const [pair, choices] of Object.entries(data.rows)) {
  for (const id of Object.values(choices)) {
    const accepted = data.workshopPairs[id];
    if (!accepted) continue;
    tally.addons++;
    for (const core of accepted) {
      const expected = data.builds[core]?.required || data.historicalRequirements[core];
      const label = pair + ' #' + id + ' with Core #' + core;
      const optional = check(pair,[id,opt(core)]);
      if (core === 9127724) {
        assert.deepEqual(picks(optional),[8882089,9861917],label);
        assert(conditional(optional).some(w => /enable Core #9127724 instead of Core #9861917.+#9078180 in place of #8882089/.test(w.text)),label);
        tally.alternativeCores++;
      } else {
        assert(optional.dependencyIssues.some(w => w.id === core && w.text.includes('as optional')), label);
        assert.deepEqual(picks(optional),expected,label);
      }
      const enabled = check(pair,[id,core,...expected]);
      assert.deepEqual(enabled.dependencyIssues,[],label);
      assert.deepEqual(enabled.apiIssues,[],label);
      assert.deepEqual(enabled.mismatches,[],label);
      tally.corePairs++;
      for (const api of data.apiRules[core]?.bad || []) {
        const before = check(pair,[id,opt(core),api]);
        const direct = before.apiIssues.find(w => w.id === api && w.pick);
        const extra = conditional(before).filter(w => w.text.includes('enable Core #' + core));
        assert.equal(extra.length,direct ? 0 : 1,label);
        const replacement = core === 9127724 ? 9078180 : (direct || extra[0]).pick;
        if (core === 9127724) assert(extra[0].text.includes('#9078180 in place of #8882089'));
        assert(data.apiRules[core].good.includes(replacement),label);
        if (direct) tally.directWarnings++;
        else assert(extra[0].text.includes('enable Core #' + core),label);
        const after = check(pair,[id,core,replacement]);
        assert.deepEqual(after.apiIssues,[],label);
        assert.deepEqual(after.dependencyIssues,[],label);
        tally.incompatibleApis++;
      }
    }
  }
}
assert.equal(tally.addons,93);
assert.equal(tally.corePairs,195);
assert.equal(tally.alternativeCores,5);
assert.equal(tally.incompatibleApis,291);

// The boss accepts the original library. Installing the missing Core raises its floor.
const fabric = '1.20.1|Fabric', modern = '26.3|Fabric';
for (const [pair,files,core,bad,good] of [
  [fabric,[9966262,9364773],9854559,5383715,8784061],
  ['1.21.1|Fabric',[9964750,9972681,9126889],9854564,6941910,8786256],
  ['1.21.1|Quilt',[9974713],9855933,6941910,8786256],
  [modern,[9127731,9127740],9861917,8527200,8882089]
]) {
  const ids = [...files,bad];
  for (const review of [check(pair,ids),check(pair,[...ids].reverse()),check(pair,files,[bad]),
                        check(pair,[bad],files)]) {
    const [note] = conditional(review);
    assert(note.text.includes('install Core #' + core) && note.text.includes('#' + bad));
    assert.deepEqual(picks(review),[core,good].sort((a,b)=>a-b));
    assert.deepEqual(review.apiIssues,[]);
    const repaired = check(pair,[...files,...picks(review)]);
    assert.deepEqual(repaired.issues,[]);
    tally.repairs++;
  }
  assert.deepEqual(picks(check(pair,[...ids,opt(core),opt(good)])),[]);
  assert.deepEqual(picks(check(pair,[...ids,opt(core)])),[good]);
  assert.deepEqual(picks(check(pair,[...files,good])),[core]);
  assert.deepEqual(conditional(check(pair,ids,[core])),[]);
  assert.deepEqual(conditional(check(pair,[...ids,core])),[]);
  assert.deepEqual(conditional(check(pair,[...files.map(opt),bad])),[]);
  assert.deepEqual(conditional(analyzeProfile(manifest(pair,ids),data)),[]);
  for (const options of [{skipped:1},{inspected:false},{zip:false},{included:[{id:null}]}]) {
    assert.deepEqual(conditional(check(pair,ids,[],options)),[]);
  }
  assert.deepEqual(picks(check(pair,[...ids,bad])),[]);
}
const earlier = [9127731,opt(9127724)];
const old = check(modern,[...earlier,8882089]);
assert.deepEqual(picks(old),[9861917]);
assert.deepEqual(old.plan.libraries,[8882089]);
assert.deepEqual(picks(check(modern,earlier)),[8882089,9861917]);
assert.deepEqual(picks(check(modern,[...earlier,9078180])),[9861917]);
assert.equal(check(modern,[...earlier,8786256]).conflicts[0].originalPick,undefined);
for (const extras of [[opt(9127724),opt(9861917)],[opt(9861917),opt(9127724)],[9861917,opt(9127724)]]) {
  const result = check(modern,[9127731,8882089,...extras]);
  assert.deepEqual(picks(result),[]);
  assert.deepEqual(conditional(result),[]);
  assert(!result.dependencyIssues.some(w => w.text.includes('#9127724')));
}
// An incompatible add-on pair cannot use Core #9061532 even though Passageways alone accepts it.
assert.deepEqual(picks(check(fabric,[9126927,9364773,opt(9061532),5383715])),[8784061,9854559]);
assert.deepEqual(picks(check(fabric,[9364773,9860923,5383715])),[9854559]); // Carry already warns.
assert.deepEqual(picks(check('1.20.1|Quilt',[9977247,8784061])),[5955603,9855369]);

// Import an actual stored ZIP and check the warning's link, independently of the checklist.
function zip(body) {
  const name = Buffer.from('manifest.json'), text = Buffer.from(body);
  const u16 = n => Buffer.from([n,n >>> 8]);
  const u32 = n => Buffer.concat([u16(n),u16(n >>> 16)]);
  const fields = [u16(20),u32(0),u32(0),u32(crc32(text)),u32(text.length),u32(text.length),u16(name.length),u16(0)];
  const local = Buffer.concat([u32(0x04034b50),...fields,name,text]);
  const dir = Buffer.concat([u32(0x02014b50),u16(20),...fields,Buffer.alloc(14),name]);
  return new File([local,dir,u32(0x06054b50),u32(0),u16(1),u16(1),u32(dir.length),u32(local.length),u16(0)],'pack.zip');
}
async function ui() {
  const errors = [], requests = [], log = new VirtualConsole().on('jsdomError',e => errors.push(e));
  const {window:w} = new JSDOM(html, {url:'https://mcmods.esmp.app/install/#profile',
    runScripts:'outside-only',virtualConsole:log});
  try {
    Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:(...args)=>requests.push(args)});
    w.eval(read('assets/profile-archive.js'));
    w.eval(read('assets/install.js'));
    const get = id => w.document.getElementById(id);
    const input = get('profile-file'), box = get('profile-review');
    const before = [w.location.href,get('required').textContent];
    for (const [pair,ids,bad,good,expected] of [
      [fabric,[9966262,9364773,5383715],5383715,8784061,'install Core #9854559'],
      [modern,[...earlier,8882089],9127724,null,'#9078180 in place of #8882089'],
      [modern,earlier,9127724,null,'Keep only one Core and one Fabric API.'],
      [fabric,[9364773,5383715,opt(9854559),opt(8784061)],5383715,null,'File #8784061 is optional.']
    ]) {
      Object.defineProperty(input,'files',{value:[zip(manifest(pair,ids))],configurable:true});
      input.dispatchEvent(new w.Event('change'));
      for (let i=0;i<100 && !box.querySelector('[data-profile-id]');i++) await new Promise(resolve=>setImmediate(resolve));
      const note = box.querySelector('[data-export-dependency="' + bad + '"]');
      assert(note?.textContent.includes(expected),box.textContent);
      assert.equal(note.querySelector('a')?.href,good ? data.libraries[good].details : undefined);
      assert.deepEqual([w.location.href,get('required').textContent],before);
      tally.ui++;
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,[]);
    console.log(JSON.stringify(tally));
  } finally {w.close();}
}
ui().catch(error => {console.error(error);process.exitCode=1;});
