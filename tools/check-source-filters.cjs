// Check editable ZIPs against the associated game/platform grid without changing install choices.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const {projects} = JSON.parse(read('catalog.json'));
const filter = read('assets/filter.js');
const planner = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const errors=[];
const report={checked:0,derived:0,different:0,pairs:0,blocked:0};
for (const project of projects) {
  const sources = project.files.filter(f=>f.role==='Source');
  if (!sources.length) continue;
  const route = 'projects/'+project.slug+'/';
  const {window:w}=new JSDOM(read(route+'index.html'),{url:'https://mcmods.esmp.app/'+route,
    runScripts:'outside-only',virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(e))});
  w.eval(filter);
  const doc=w.document, form=doc.querySelector('[data-filters]');
  const fields=form.elements;
  function show(game,loader,q='') {
    for(const [key,value] of Object.entries({q,role:'Source',game,loader})) {
      const field=fields.namedItem(key);
      if (field) {
        field.value=value;
        assert.equal(field.value,value,route+' '+key+' '+value);
      }
    }
    form.dispatchEvent(new w.Event('input',{bubbles:true}));
  }
  for(const file of sources) {
    const row=doc.getElementById('file-'+file.id);
    const parent=project.files.find(f=>f.id===file.parentId);
    assert.equal(parent.role,'Primary');
    assert.equal(row.dataset.role,'Source');
    assert(row.querySelector('a[href="'+file.downloadUrl+'"]'));
    assert(!row.querySelector('[data-file-plan]'));
    assert(!planner.builds[file.id] && !planner.history[file.id] && !planner.serverFiles.items[file.id]);
    assert.deepEqual(file.gameVersions.slice().sort(),parent.gameVersions.slice().sort());
    const own=file.loaders.length>0;
    const valid=own ? file : parent;
    const pairs=valid.testedPlatforms || valid.gameVersions.flatMap(g=>valid.loaders.map(l=>[g,l]));
    assert.deepEqual(new Set(row.dataset.loader.split('|')),new Set(valid.loaders));
    if(!own) {
      report.derived++;
      for(const tag of file.gameVersionTags.filter(t=>planner.platforms.includes(t))) assert(valid.loaders.includes(tag));
    } else if (file.loaders.some(l=>!parent.loaders.includes(l))) {
      report.different++;
    }
    report.checked++;
    for(const game of file.gameVersions) for(const loader of valid.loaders) {
      const offered=pairs.some(([g,l])=>g===game && l===loader);
      show(game,loader);
      assert.equal(!row.hidden,offered,file.id+' '+game+' '+loader);
      if (offered) report.pairs++;
      else report.blocked++;
    }
    if (file.id===10267488) {
      show('','','Quilt 1.21.1');
      assert(!row.hidden);
      show('1.21.1','Fabric');
      assert(row.hidden);
    }
    if (file.id===10227278) {
      show('1.21.11','Fabric');
      assert(!row.hidden);
      show('1.21.11','Paper');
      assert(row.hidden);
    }
    if (file.id===10020681) {
      show('1.20.3','Paper');
      assert(row.hidden);
      show('1.20.3','Spigot');
      assert(!row.hidden);
    }
  }
  w.close();
}
assert.deepEqual(errors,[]);
assert.equal(report.checked,139);
assert.equal(report.derived,46);
assert.equal(report.different,11);
assert(report.blocked>=5);
console.log(JSON.stringify(report));
