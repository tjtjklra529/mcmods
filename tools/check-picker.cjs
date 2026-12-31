'use strict';
// Exercise every quick download without requesting a single CurseForge page.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const catalog = JSON.parse(read('catalog.json')).projects;
const dom = new JSDOM(read('index.html'),{runScripts:'outside-only',url:'https://mcmods.esmp.app/'});
const w = dom.window, d = w.document;
const id = key => d.getElementById('pick-'+key);
const dialog = d.getElementById('download-picker');
dialog.showModal = () => {dialog.open=true;};
dialog.close = () => {dialog.open=false;};
const data = JSON.parse(d.getElementById('download-options').textContent);
const install = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const pins = JSON.parse(read('tools/atelier-pins.json'));
const files = new Map(catalog.flatMap(p => p.files.map(f => [f.id,f])));
let optionalLinks=0, optionalChoices=0, serverChoices=0;
const packs = new Set();
function checkExtras(file, game, loader) {
  const server = id('server');
  const pin = pins.find(p=>p.client===file.id);
  if (pin?.server) {
    const zip = files.get(pin.server);
    assert.equal(zip.role,'Server pack');
    assert.deepEqual(file.serverPackIds,[pin.server]);
    assert.equal(zip.parentId,file.id);
    assert.deepEqual(zip.gameVersions,[game]);
    assert.deepEqual(zip.loaders,[loader]);
    assert.equal(zip.runtimeVersion,file.runtimeVersion);
    assert.equal(server.href,zip.downloadUrl);
    assert.equal(server.target,'_blank');
    assert(!server.hidden && id('both').hidden);
    assert.match(server.textContent,/dedicated server ZIP/);
    assert.match(id('one').textContent,/client ZIP/);
    assert.equal(dialog.querySelectorAll('#pick-server').length,1);
    serverChoices++;
  } else {
    assert(!server);
    assert.equal(id('one').textContent,'Download on CurseForge');
  }
  // Start with exact catalog associations, separately validate the install plan.
  const expected = [];
  if (install.builds[file.id]) {
    for (const [slot,key] of Object.entries(file)) {
      if (!slot.endsWith('PackId') || ['optionalDataPackId','optionalNurseryPackId','archivedBottlePackId'].includes(slot) || [9975968,9975969].includes(key)) continue;
      if(slot==='optionalPackId' && key===10019478){
        assert.equal(file.floorMarkerArrowsPackId,key);continue;
      }
      const pack = files.get(key), extra = install.extras[key];
      assert.equal(pack.role,'Resource pack');
      assert.equal(pack.channel,'Release');
      assert(pack.gameVersions.includes(game) && pack.loaders.includes(loader));
      assert(!pack.testedPlatforms || [...pack.testedPlatforms,...(pack.checkedPlatforms||[])].some(([g,l])=>g===game && l===loader));
      if (pack.porterToolbox) {
        assert(extra.companions.includes(file.id) && install.builds[file.id].porterAlternative===key);
        assert.equal(extra.url,pack.downloadUrl);
        packs.add(key);
        continue;
      }
      assert(extra.companions.includes(file.id) && install.builds[file.id].optional.includes(key));
      assert.equal(extra.url,pack.downloadUrl);
      assert(pack.parentId===file.id || pack.compatibleModFileIds?.includes(file.id) ||
             (file.id===9983805 && key===9975969 && pack.parentId===9975842 &&
              file.previousCultivationFileId===pack.parentId && file.optionalPackId===key) ||
             pack.waterNames?.profiles[game]?.fileId===file.id);
      expected.push([pack.name,pack.downloadUrl]);
      packs.add(key);
    }
  }
  if (file.germanClientPack) {
    const zip = files.get(file.germanClientPack);
    assert(pin.server && !install.builds[file.id]);
    expected.push([zip.name,zip.downloadUrl]);
    packs.add(zip.id);
  }
  if (file.arrowClientPack) {
    const zip = files.get(file.arrowClientPack);
    assert(pin.server && !install.builds[file.id]);
    expected.push([zip.name,zip.downloadUrl]);packs.add(zip.id);
  }
  if (file.fieldCaseClientPack) {
    const pack=files.get(file.fieldCaseClientPack);
    assert(pin.server && !install.builds[file.id]);
    expected.push([pack.name,pack.downloadUrl]);packs.add(pack.id);
  }
  const details = dialog.querySelector('details.pick-optional');
  const mainArt = dialog.querySelector('.pick-art');
  assert.equal(!!mainArt,!!file.optionalVanillaItemsPackId);
  if (mainArt) {
    const zip = files.get(file.optionalVanillaItemsPackId);
    const button = mainArt.querySelector('.pick-extras a');
    assert(!button.closest('details,[hidden]'));
    assert.equal(button.href,zip.downloadUrl);
    assert.equal(button.title,zip.name);
    assert.match(button.textContent,/Vanilla bottles and dyes.*ZIP/);
    const guide = mainArt.querySelector('.pick-bottles a');
    assert.equal(guide.href,install.extras[zip.id].bottleRoutes[file.id]);
    assert([guide,button].every(a=>a.target==='_blank' && a.relList.contains('noopener') && a.relList.contains('noreferrer')));
    assert.equal(dialog.querySelectorAll('a[href="'+button.href+'"]').length,1);
    const at = expected.findIndex(([title,url])=>title===zip.name && url===zip.downloadUrl);
    assert(at>=0);
    expected.splice(at,1);
    optionalLinks++;
    if (!expected.length) optionalChoices++;
  }
  assert.equal(!!details,expected.length>0);
  if (details) {
    assert(!details.open);
    assert.match(details.querySelector('summary').textContent,/Optional resource pack/);
    details.querySelector('summary').click();
    assert(details.open);
    const shown = [...details.querySelectorAll('a')];
    if (file.glazingNamesPackId) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.glazingNamesPackId].glazingNamesRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    if (file.workshopLabelsPackId) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.workshopLabelsPackId].labelRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    if (file.chimneyCapsPackId) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.chimneyCapsPackId].chimneyRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    if (file.optionalPackId && install.extras[file.optionalPackId]?.shapesRoutes) {
      const link=shown.pop();
      assert.equal(link.href,install.extras[file.optionalPackId].shapesRoutes[file.id]);
      assert.equal(link.target,'_blank');
    }
    if (file.optionalPackId===9972876) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[9972876].outlineRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    if (file.cinderRelicsPackId) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.cinderRelicsPackId].relicRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    if (file.optionalCinderCallsPackId) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.optionalCinderCallsPackId].callsRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    if (file.climbJoineryPackId) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.climbJoineryPackId].loftRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    if (file.floorMarkerArrowsPackId || file.arrowClientPack) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.floorMarkerArrowsPackId || file.arrowClientPack].arrowRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    if (file.germanNamesPackId || file.germanClientPack) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.germanNamesPackId || file.germanClientPack].germanRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    for (const i of [file.fieldToolsPackId,file.toolJointsPackId].filter(Boolean)) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[i].toolRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    if (file.grainGlazePackId) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.grainGlazePackId].grainRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    if (file.optionalLensReadingsPackId) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.optionalLensReadingsPackId].lensReadingsGuide);
      assert.equal(guide.target,'_blank');
    }
    if (file.deepClustersPackId) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.deepClustersPackId].clusterRoutes[file.id]);
      assert.equal(guide.target,'_blank');
    }
    if (file.optionalToolMarksPackId) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.optionalToolMarksPackId].toolMarksGuide);
      assert.equal(guide.target,'_blank');
    }
    if (file.optionalStoragePackId) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.optionalStoragePackId].storageGuide);
      assert.equal(guide.target,'_blank');
    }
    if (file.fireboxDoorsPackId) {
      const icons = shown.pop();
      assert.equal(icons.href,install.extras[file.optionalPackId].applianceRoutes[file.id]);
      assert.equal(icons.target,'_blank');
      const door = shown.pop();
      assert.equal(door.href,install.extras[file.fireboxDoorsPackId].fireboxRoutes[file.id]);
      assert.equal(door.target,'_blank');
    }
    if (file.fieldCasePackId || file.fieldCaseClientPack) {
      const guide = shown.pop();
      assert.equal(guide.href,install.extras[file.fieldCasePackId || file.fieldCaseClientPack].fieldCaseRoutes[file.id]);
      assert.equal(guide.target,'_blank');
      assert.equal(!!dialog.querySelector('#pick-porter-style'),!!(install.builds[file.id]?.porterAlternative || file.toolboxClientPack));
    }
    assert.deepEqual(shown.map(a=>[a.textContent,a.href]).sort(),expected.sort());
    assert(shown.every(a=>a.target==='_blank' && a.relList.contains('noopener') && a.relList.contains('noreferrer')));
    optionalChoices++;
    optionalLinks+=shown.length;
  }
}
const plans = JSON.parse(read('server-plugins/index.html').split('data-server-data>')[1].split('</script>')[0]);
const jars = new Map(plans.plans.flatMap(plan => plan.picks.map(p =>
  [[plans.jars[p.jar].project,plan.game,plan.server].join('/'),p])));
const planner = require(path.resolve(root,'assets/install.js'));
const profileCounts = {mods:0,plugins:0,modpacks:0,packs:0,java21:0};
function checkProfile(project, file, game, loader) {
  const pair = game + '|' + loader;
  let expected;
  if (project.kind === 'Mod') {
    const [slug] = Object.keys(install.rows[pair]).filter(k=>install.rows[pair][k]===file.id);
    // Compare with the complete install plan, including Core and API dependencies.
    expected = planner.requirements(install,pair,planner.resolve(install,pair,[slug])).text;
    profileCounts.mods++;
  } else if (project.kind === 'Server plugin') {
    const setup = plans.plans.find(p=>p.server===loader && p.game===game);
    assert(setup.picks.some(p=>p.jar===file.id));
    expected = 'Server Java ' + setup.java;
    profileCounts.plugins++;
  } else if (project.kind === 'Modpack') {
    const pin = install.atelier.find(p=>p.id===file.id && p.pair===pair);
    assert(file.runtimeVersion.endsWith(' '+pin.loaderId.slice(pin.loaderId.indexOf('-')+1)));
    expected = file.runtimeVersion+' · '+file.java[0];
    profileCounts.modpacks++;
  } else profileCounts.packs++;
  const notes=[...dialog.querySelectorAll('.pick-profile')].map(e=>e.textContent);
  assert.deepEqual(notes, expected ? [expected] : [], pair+' file '+file.id);
  const warning = dialog.textContent.includes('If your launcher uses Java 17');
  assert.equal(warning,[9145586,9145738,9146023,9156957].includes(file.id));
  if (warning) profileCounts.java21++;
}
w.eval(read('assets/picker.js'));
const choose = (key,value,action='change') => {
  const field = id(key);
  if (typeof value === 'boolean') field.checked = value;
  else field.value = value;
  field.dispatchEvent(new w.Event(action,{bubbles:true}));
};
const show = slug => {
  choose('project',slug);
  d.querySelector('.quick-pick button').click();
  assert(dialog.open);
};
let checked=0, pairs=0, singles=0, withRequirements=0, requiredLinks=0;
assert.equal(id('project').value,'');
assert.equal(Object.keys(data).length,catalog.length);
assert.equal(d.querySelectorAll('.project[data-record] .pick-open').length,19);
for (const project of catalog) {
  const {slug} = project, options = data[slug], found = new Set();
  const page = read(options.route.slice(1)+'index.html');
  assert.deepEqual(JSON.parse(page.split('id="download-options" type="application/json">')[1].split('</script>')[0]),{[slug]:options});
  const expected = new Set();
  for (const file of project.files) if (file.role==='Primary' && !file.supersededByServerFileId) {
    // Historical pre-edition builds belong to All files. Every such setup has
    // an explicit Complete or Core release in the picker.
    if (slug === 'grand-workshop' && !file.edition) {
      for (const game of file.gameVersions) for (const loader of file.loaders)
        assert(options.choices.some(([g,l,e]) => g===game && l===loader && e));
      continue;
    }
    for (const [g,l] of file.testedPlatforms || file.gameVersions.flatMap(g=>(file.loaders.length?file.loaders:['']).map(l=>[g,l])))
      expected.add([g,l,file.edition||''].join('/'));
  }
  show(slug);
  assert(!id('version').textContent.includes('Snapshot'));
  assert.equal(id('title').textContent,project.name);
  for (const edition of new Set(options.choices.map(row=>row[2]))) {
    choose('edition',edition);
    if (!id('snap').closest('label').hidden) choose('snap',true);
    for(let n=0;n<=Number(id('game').max);n++) {
      choose('game',String(n),'input');
      const game = id('version').textContent;
      assert.equal(id('game').getAttribute('aria-valuetext'),game);
      const loaders=options.choices.filter(([g,l,e])=>g===game&&e===edition).map(x=>x[1]).sort();
      assert.deepEqual([...id('loader').options].filter(o=>o.value||id('loader').disabled).map(o=>o.value),loaders);
      if(loaders.length>1) {
        choose('loader','');
        assert(id('one').hidden&&id('both').hidden&&!id('one').hasAttribute('href'));
        assert(!dialog.querySelector('.pick-profile, .pick-files a[href]'));
      }
      for (const loader of loaders) {
        choose('loader',loader);
        const key = [game,loader,edition].join('/');
        assert(!found.has(key));found.add(key);
        const [, , ,fileId,pack] = options.choices.find(([g,l,e])=>g===game&&l===loader&&e===edition);
        const file=project.files.find(f=>f.id===fileId);
        assert.equal(file.role,'Primary');
        checkProfile(project,file,game,loader);
        checkExtras(file,game,loader);
        assert.equal(id('details').hash,'#file-'+fileId);
        assert.equal(id('details').pathname,options.route);
        assert.equal(new URL(id('details').href).searchParams.get('game'),game);
        const required = (file.dependencies || []).filter(d=>/^(3|required|required dependency|requireddependency)$/i.test(d.relation));
        assert.equal(!!required.length,options.files[fileId].needs);
        const shown = [...dialog.querySelectorAll('.pick-required a')];
        assert.equal(shown.length,required.length);
        assert.equal(!!dialog.querySelector('.pick-required-title'),!!required.length);
        for (const [i, dep] of required.entries()) {
          const english = [9975843,9971993,9982022].includes(fileId) && dep.fileId===9858219;
          const href = dep.pageUrl + '/files/' + (english ? 10018941 : dep.fileId);
          assert.equal(shown[i].href,href);
          assert.equal(shown[i].textContent,dep.fileLabel + (english ? ' (English r1)' : ''));
          assert.equal(shown[i].target,'_blank');
          assert(shown[i].relList.contains('noopener') && shown[i].relList.contains('noreferrer'));
          assert(page.includes(english ? '/download/10018941' : href));
        }
        assert.equal(dialog.querySelector('.pick-tip').textContent.includes('Grand Workshop Complete'),
          required.some(d=>d.projectId===1700306));
        if (shown.length) withRequirements++;
        requiredLinks+=shown.length;
        if(project.kind==='Server plugin') {
          const picked=jars.get([project.id,game,loader].join('/'));
          assert.equal(picked.jar,fileId);
          assert.equal(picked.pack,pack);
          const links=[...dialog.querySelectorAll('.pick-link a')];
          assert.deepEqual(links.map(a=>a.href),[file.downloadUrl,plans.packs[pack].url]);
          assert(!id('both').hidden && id('one').hidden);
          w.open=()=>null;
          id('both').click();
          assert(dialog.querySelector('.pick-tip').textContent.includes('blocked'));
          pairs++;
        } else {
          assert(!pack && id('both').hidden && !id('one').hidden);
          assert.equal(id('one').href,file.downloadUrl);
          assert.equal(dialog.querySelectorAll('.pick-link').length,0);
          singles++;
        }
        checked++;
      }
    }
  }
  assert.deepEqual(found,expected,slug);
  dialog.close();
}
assert.equal(pairs,jars.size);
assert.equal(serverChoices,pins.filter(p=>p.server).length);
assert.deepEqual([optionalChoices,optionalLinks,packs.size],[270,757,64]);
const setFilters = detail => d.querySelector('[data-filters]').dispatchEvent(new w.CustomEvent('releasefilter',{detail}));
setFilters({game:'1.21.1',loader:'Fabric'});
show('cinder-tyrant');
assert.equal(id('version').textContent,'1.21.1');
assert.equal(id('loader').value,'Fabric');
assert(id('one').href.includes('/download/'));
dialog.close();
setFilters({game:'1.0',loader:'Spigot'});
show('ideas-workshop');
assert(id('one').hidden&&id('both').hidden);
assert(dialog.querySelector('.pick-warning'));
assert(!dialog.querySelector('.pick-use, .pick-files a[href], #pick-details[href], #pick-one[href]'));
dialog.close();
setFilters({game:'1.0',loader:'Fabric'});
show('ideas-workshop');
assert(!dialog.querySelector('.pick-files a[href], #pick-details[href], #pick-one[href]'));
dialog.querySelector('.pick-use').click();
assert(!id('one').hidden && id('one').href.includes('/download/'));
assert(dialog.querySelector('.pick-required a[href]'));
dialog.close();
assert.deepEqual(profileCounts,{mods:329,plugins:74,modpacks:4,packs:7,java21:4});
w.close();
console.log(JSON.stringify({projects:catalog.length,checked,pairs,singles,withRequirements,requiredLinks,
  serverChoices,optionalChoices,optionalLinks,uniquePacks:packs.size,profileCounts}));
