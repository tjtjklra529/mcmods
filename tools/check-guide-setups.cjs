// Node 24 + jsdom. Pass the wiki dist directory to check the destination selectors too.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('install/index.html'), script = read('assets/install.js');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const wiki = process.argv[2], releases = new Map(), errors = [];
const events = new VirtualConsole().on('jsdomError', e => errors.push(String(e)));
const core = 'grand-workshop-core', full = 'grand-workshop-complete';
const selectors = {
  companions:['porter','porterCore'], cultivation:['grow','core'], hearthworks:['hearth','core'],
  passageways:['gateFile','gateCore'], signalworks:['lampFile','lampCore']
};
const totals = {plans:0, player:0, server:0, copied:0, wiki:0};
const coverage = new Set();
function checkWiki(url, game, loader, id) {
  if (!wiki) return;
  if (!releases.has(url.pathname)) {
    const text = fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
    const picker = text.slice(text.indexOf('<div class="release-picker"')).split('</section>')[0];
    const root = JSDOM.fragment(picker);
    const files = new Set();
    for (const group of root.querySelectorAll('[data-game]')) {
      for (const row of group.querySelectorAll('[data-mod-loader]')) {
        for (const a of row.querySelectorAll('a[href]')) {
          const file = a.href.match(/\/(?:files|download)\/(\d+)/)?.[1];
          if (file) files.add([group.dataset.game,row.dataset.modLoader,file].join('|'));
        }
      }
    }
    releases.set(url.pathname, {files, anchors:new Set([...text.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]))});
  }
  const {files, anchors} = releases.get(url.pathname);
  const mc = url.pathname === '/mods/cinder-tyrant/' && game === '1.5.0' ? '1.5' : game;
  assert(files.has([mc,loader,id].join('|')), url.href + ' lacks #' + id);
  if (url.hash) assert(anchors.has(url.hash.slice(1)), url.href);
  totals.wiki++;
}
function open(game, loader, keys) {
  const url = 'https://mcmods.esmp.app/install/?' + new URLSearchParams({game,loader,mods:keys.join(',')});
  const w = new JSDOM(html,{url,runScripts:'outside-only',virtualConsole:events}).window;
  w.fetch = () => assert.fail('Unexpected request');
  w.eval(script);
  return w;
}
function examine(w, game, loader, keys, side) {
  const get = id => w.document.getElementById(id);
  const row = data.rows[game+'|'+loader];
  const chosen = keys.filter(k => side === 'player' || !data.clientOnly.includes(row[k]));
  const refs = [...w.document.querySelectorAll('#required a')].filter(a=>a.textContent==='Guide');
  assert.equal(refs.length, chosen.length);
  for (const key of chosen) {
    const ids = refs.filter(a=>Number(a.closest('li').dataset.file) === row[key]);
    assert.equal(ids.length,1,game+' '+loader+' '+key);
    const dest = new URL(ids[0].href);
    assert.equal(dest.origin+dest.pathname,data.projects[key].guide);
    assert.equal(dest.hash,'');
    if (side === 'player') coverage.add([game,loader,key].join('|'));
    totals[side]++;
  }
  if (!chosen.length) return;
  // Exercise the same copy fallback players see when clipboard access is disabled.
  w.navigator.clipboard = {writeText:() => {throw new Error('Clipboard disabled');}};
  get('copy-list').click();
  assert.equal(get('copy-fallback').hidden,false);
  const text = get('copy-fallback').value;
  const copied = text.split(/\s+/).filter(t=>t.startsWith('https://wiki.mcmods.esmp.app/'));
  const guides = [...w.document.querySelectorAll('#downloads a[href^="https://wiki.mcmods.esmp.app/"]')];
  assert.deepEqual(copied.sort(),guides.map(a=>a.href).sort(),[game,loader,side].join(' '));
  for (const link of guides) {
    const url = new URL(link.href), q = url.searchParams;
    const grain = url.pathname==='/mods/grand-workshop/' && url.hash==='#grain-and-glaze';
    if (['#tool-joints','#cultivation-field-tools'].includes(url.hash)) {
      const field = url.hash==='#cultivation-field-tools';
      const slug = field ? 'grand-workshop-cultivation' : 'grand-workshop';
      const key = chosen.includes(full)?full:field?slug:core;
      const file = row[key];
      assert(chosen.includes(key));
      assert.equal(url.pathname,'/mods/'+slug+'/');
      assert.deepEqual([...q],[['toolFile',String(file)]]);
      assert.equal(side,'player');
      assert(link.closest('#extra-list'));
      const pack = data.extras[link.closest('[data-file]').dataset.file];
      assert.equal(pack.toolRoutes[file],url.href);
      if (wiki) {
        const text = fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="'+url.hash.slice(1)+'"') && text.includes(String(file)),url.href);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if (url.hash==='#porter-toolbox') {
      const id=Number(q.get('toolbox')), key=chosen.find(k=>row[k]===id);
      assert(['grand-workshop-complete','grand-workshop-companions'].includes(key));
      assert.equal(url.pathname,'/mods/'+key.replace('-complete','')+'/');
      assert.deepEqual([...q],[['toolbox',String(id)]]);
      assert.equal(side,'player');
      const pack=data.extras[link.closest('[data-file]').dataset.file];
      assert.equal(pack.fieldCaseRoutes[id],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="porter-toolbox"') && text.includes('id="pf-file"'),url.href);
        const catalog=JSON.parse(text.split(/id="pf-data"[^>]*>/)[1].split('</script>')[0]);
        const match=catalog.files[id];
        assert.equal(Number(match.id),id);
        assert.equal(match.game,game);
        assert.equal(match.loader,loader);
        assert.equal(catalog.packs[match.pack].download,pack.url);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if (url.hash==='#deep-clusters') {
      const id=row['more-ores-more-fun'];
      assert(chosen.includes('more-ores-more-fun'));
      assert.equal(url.pathname,'/mods/more-ores-more-fun/');
      assert.deepEqual([...q],[['clusters',String(id)]]);
      assert.equal(side,'player');
      assert(link.closest('#extra-list'));
      const pack=data.extras[link.closest('[data-file]').dataset.file];
      assert.equal(pack.clusterRoutes[id],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="deep-clusters"') && text.includes('id="dc-file"'),url.href);
        const catalog=JSON.parse(text.split(/id="dc-data"[^>]*>/)[1].split('</script>')[0]);
        const match=catalog.files[id];
        assert.equal(Number(match.id),id);
        assert.equal(match.game,game);
        assert.equal(match.loader,loader);
        assert.equal(catalog.packs[match.pack].download,pack.url);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if (url.hash==='#material-shapes') {
      const id=row['carry-quarry'];
      assert(chosen.includes('carry-quarry'));
      assert.equal(url.pathname,'/mods/carry-quarry/');
      assert.deepEqual([...q],[['shapes',String(id)]]);
      assert.equal(side,'player');
      assert(link.closest('#extra-list'));
      const pack=data.extras[link.closest('[data-file]').dataset.file];
      assert.equal(pack.shapesRoutes[id],url.href);
      assert.equal(pack.shapesPairs[id],game+'|'+loader);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="material-shapes"') && text.includes('id="ms-file"'),url.href);
        const catalog=JSON.parse(text.split(/id="ms-data"[^>]*>/)[1].split('</script>')[0]);
        const match=catalog.files[id];
        assert.equal(Number(match.id),id);
        assert.equal(match.game,game);
        assert.equal(match.loader,loader);
        assert.equal(catalog.packs[match.pack].download,pack.url);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if (url.hash==='#floor-marker-arrows') {
      const id=Number(q.get('arrows')), key=chosen.find(k=>row[k]===id);
      assert(['grand-workshop-complete','grand-workshop-signalworks'].includes(key));
      assert.equal(url.pathname,key==='grand-workshop-complete'?'/mods/grand-workshop/':'/mods/grand-workshop-signalworks/');
      assert.deepEqual([...q],[['arrows',String(id)]]);
      assert.equal(side,'player');
      assert(link.closest('#extra-list'));
      const pack=data.extras[link.closest('[data-file]').dataset.file];
      assert.equal(pack.arrowRoutes[id],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="floor-marker-arrows"') && text.includes('id="fa-file"'),url.href);
        const catalog=JSON.parse(text.split('id="fa-data">')[1].split('</script>')[0]);
        const match=catalog.files[id];
        assert.equal(Number(match.id),id);
        assert.equal(match.game,game);
        assert.equal(match.loader,loader);
        assert.equal(catalog.packs[match.pack].download,pack.url);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if (url.hash==='#use-german-names') {
      const id=Number(q.get('germanFile')), key=chosen.find(k=>row[k]===id);
      assert(key && key.startsWith('grand-workshop-'));
      assert.equal(url.pathname,'/mods/grand-workshop/');
      assert.deepEqual([...q],[['germanFile',String(id)]]);
      assert.equal(side,'player');
      assert(link.closest('#extra-list'));
      const pack=data.extras[link.closest('[data-file]').dataset.file];
      assert.equal(pack.germanRoutes[id],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="use-german-names"') && text.includes('value="'+id+'"'),url.href);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if(url.hash==='#workshop-nameplates') {
      const key=full, id=row[key];
      assert(chosen.includes(key));
      assert.equal(url.pathname,'/mods/grand-workshop/');
      assert.deepEqual([...q],[['nameplateFile',String(id)]]);
      assert(link.closest('#world-list'));
      const pack=data.dataPacks[link.closest('[data-file]').dataset.file];
      assert.equal(pack.nameplateRoutes[id],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="workshop-nameplates"') && text.includes(String(id)),url.href);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if(url.hash==='#workshop-offcuts') {
      const key=chosen.includes(full)?full:core, id=row[key];
      assert(chosen.includes(key));
      assert.equal(url.pathname,'/mods/grand-workshop/');
      assert.deepEqual([...q],[['offcuts',String(id)]]);
      assert(link.closest('#world-list'));
      const pack=data.dataPacks[link.closest('[data-file]').dataset.file];
      assert.equal(pack.offcutsRoutes[id],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="workshop-offcuts"') && text.includes(String(id)),url.href);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if(url.hash==='#workshop-timber') {
      const key=chosen.includes(full)?full:core, id=row[key];
      assert(chosen.includes(key));
      assert.equal(url.pathname,'/mods/grand-workshop/');
      assert.deepEqual([...q],[['timber',String(id)]]);
      assert(link.closest('#world-list'));
      const pack=data.dataPacks[link.closest('[data-file]').dataset.file];
      assert.equal(pack.timberRoutes[id],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="workshop-timber"') && text.includes(String(id)),url.href);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if (url.hash==='#workshop-labels') {
      const key=full, id=row[key];
      assert(chosen.includes(key));
      assert.equal(url.pathname,'/mods/grand-workshop/');
      assert.deepEqual([...q],[['labelFile',String(id)]]);
      assert.equal(side,'player');
      assert(link.closest('#extra-list'));
      const pack=data.extras[link.closest('[data-file]').dataset.file];
      assert.equal(pack.labelRoutes[id],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="workshop-labels"') && text.includes(String(id)),url.href);
      }
      continue;
    }
    if (url.hash==='#chimney-caps') {
      const slug='grand-workshop-hearthworks', key=chosen.includes(full)?full:slug, id=row[key];
      assert(chosen.includes(key));
      assert.equal(url.pathname,'/mods/grand-workshop/');
      assert.deepEqual([...q],[['chimneyFile',String(id)]]);
      assert.equal(side,'player');
      assert(link.closest('#extra-list'));
      const pack=data.extras[link.closest('[data-file]').dataset.file];
      assert.equal(pack.chimneyRoutes[id],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        const cc=JSON.parse(text.split('id="cc-data">')[1].split('</script>')[0]);
        assert.equal(cc.files[id].id,id);
        assert.equal(cc.files[id].pack,+link.closest('[data-file]').dataset.file);
        assert.equal(cc.packs[cc.files[id].pack].download,pack.url);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if (url.hash==='#appliance-icons') {
      const slug='grand-workshop-hearthworks', key=chosen.includes(full)?full:slug, id=row[key];
      assert(chosen.includes(key));
      assert.equal(url.pathname,'/mods/'+slug+'/');
      assert.deepEqual([...q],[['applianceFile',String(id)]]);
      assert.equal(side,'player');
      assert(link.closest('#extra-list'));
      const pack=data.extras[link.closest('[data-file]').dataset.file];
      assert.equal(pack.applianceRoutes[id],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="appliance-icons"') && text.includes('value="'+id+'"'),url.href);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if (['#cinder-calls','#cinder-relic-outlines'].includes(url.hash)) {
      const calls=url.hash==='#cinder-calls', key='cinder-tyrant', file=row[key];
      assert(chosen.includes(key));
      assert.equal(url.pathname,'/mods/'+key+'/');
      assert.deepEqual([...q],[[calls?'callsFile':'outlineFile',String(file)]]);
      assert.equal(side,'player');
      assert(link.closest('#extra-list'));
      const pack=data.extras[link.closest('[data-file]').dataset.file];
      assert.equal((calls?pack.callsRoutes:pack.outlineRoutes)[file],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="'+url.hash.slice(1)+'"'),url.href);
        const info=JSON.parse(fs.readFileSync(path.join(wiki,'assets',calls?'calls-files.json':'outlines-files.json')));
        assert(info.files.some(f=>f.id===file),url.href);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if (['#mineral-packing','#limestone-cuts','#glass-refining','#seed-nursery','#quarry-recovery','#cinder-relics'].includes(url.hash)) {
      const mineral=url.hash==='#mineral-packing', cuts=url.hash==='#limestone-cuts', glass=url.hash==='#glass-refining', nursery=url.hash==='#seed-nursery', world=mineral||cuts||glass||nursery||url.hash==='#quarry-recovery', key=world?'carry-quarry':'cinder-tyrant';
      const file=row[key];
      assert(chosen.includes(key));
      assert.equal(url.pathname,'/mods/'+key+'/');
      assert.deepEqual([...q],[[mineral?'mineralFile':cuts?'cutsFile':glass?'glassFile':nursery?'nurseryFile':world?'recoveryFile':'relicFile',String(file)]]);
      if (!world) assert.equal(side,'player');
      assert(link.closest(world?'#world-list':'#extra-list'));
      const pack=(world?data.dataPacks:data.extras)[link.closest('[data-file]').dataset.file];
      assert.equal((mineral?pack.mineralRoutes:cuts?pack.cutsRoutes:glass?pack.glassRoutes:nursery?pack.nurseryRoutes:world?pack.recoveryRoutes:pack.relicRoutes)[file],url.href);
      if (wiki) {
        const text=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="'+url.hash.slice(1)+'"'),url.href);
        if (mineral) {
          assert(text.includes('id="mineral-file"') && text.includes('id="mineral-download"'));
          assert(text.includes(String(file))&&text.includes(pack.url));
          totals.wiki++;totals.copied++;continue;
        }
        if (cuts) {
          const info=JSON.parse(text.match(/<script [^>]*id="lc-data"[^>]*>([\s\S]*?)<\/script>/)[1]);
          assert.equal(info.files[file].pack,pack.id);
          assert.equal(info.packs[pack.id].download,pack.url);
          totals.wiki++;totals.copied++;continue;
        }
        if (glass) {
          const info=JSON.parse(text.split('id="gf-data">')[1].split('</script>')[0]);
          assert.equal(info.files[file].pack,pack.id);
          assert.equal(info.packs[pack.id].download,pack.url);
          totals.wiki++;totals.copied++;continue;
        }
        const info=JSON.parse(fs.readFileSync(path.join(wiki,'assets',nursery?'nursery-files.json':world?'recovery-files.json':'relics-files.json')));
        assert(info.files.some(f=>f.id===file),url.href);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if (url.hash==='#climbworks-loft') {
      const slug = 'grand-workshop';
      const key = full;
      const file = row[key];
      assert(chosen.includes(key));
      assert.equal(url.pathname,'/mods/'+slug+'/');
      assert.deepEqual([...q],[['loftFile',String(file)]]);
      assert.equal(side,'player');
      assert(link.closest('#extra-list'));
      const pack = data.extras[link.closest('[data-file]').dataset.file];
      assert.equal(pack.loftRoutes[file],url.href);
      if (wiki) {
        const text = fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(text.includes('id="'+url.hash.slice(1)+'"') && text.includes(String(file)),url.href);
        totals.wiki++;
      }
      totals.copied++;
      continue;
    }
    if (grain) {
      const file = row[chosen.includes(full)?full:core];
      assert.deepEqual([...q],[['grainFile',String(file)]]);
      assert.equal(side,'player');
      assert(link.closest('#extra-list'));
      const pack = data.extras[link.closest('[data-file]').dataset.file];
      assert.equal(pack.grainRoutes[file],url.href);
    } else if (url.pathname==='/mods/cinder-tyrant/' && url.hash==='#recipe-discovery') {
      const file=row['cinder-tyrant'];
      assert.deepEqual([...q],[['reward',String(file)]]);
      assert(link.closest('#world-list'));
      const pack=data.dataPacks[link.closest('[data-file]').dataset.file];
      assert.equal(pack.discoveryRoutes[file],url.href);
    } else if (url.pathname==='/mods/ideas-workshop/' && url.hash==='#glass-turning') {
      const file=row['ideas-workshop'];
      assert.deepEqual([...q],[['glazingFile',String(file)]]);
      const n=link.closest('[data-file]').dataset.file;
      if (link.closest('#world-list')) assert.equal(data.dataPacks[n].glazingRoutes[file],url.href);
      else {
        assert.equal(side,'player');
        assert(link.closest('#extra-list'));
        assert.equal(data.extras[n].glazingNamesRoutes[file],url.href);
      }
      if (wiki) {
        const page=fs.readFileSync(path.join(wiki,url.pathname,'index.html'),'utf8');
        assert(page.includes('id="glass-turning"')&&page.includes(String(file)));
        totals.wiki++;
      }
      totals.copied++;
      continue;
    } else if (url.pathname==='/mods/ideas-workshop/' && url.hash==='#painted-copper') {
      const file=row['ideas-workshop'];
      assert.deepEqual([...q],[['paintedFile',String(file)]]);
      assert(link.closest('#world-list'));
      const pack=data.dataPacks[link.closest('[data-file]').dataset.file];
      assert.equal(pack.paintedRoutes[file],url.href);
    } else if (url.pathname==='/mods/ideas-workshop/' && url.hash==='#trapped-chests') {
      const file=row['ideas-workshop'];
      assert.deepEqual([...q],[['trapFile',String(file)]]);
      assert(link.closest('#world-list'));
      const pack=data.dataPacks[link.closest('[data-file]').dataset.file];
      assert.equal(pack.trapRoutes[file],url.href);
    } else if (url.pathname==='/mods/ideas-workshop/' && url.hash==='#distinct-recipes') {
      const file=row['ideas-workshop'];
      assert.deepEqual([...q],[['distinctFile',String(file)]]);
      assert(link.closest('#world-list'));
      const pack=data.dataPacks[link.closest('[data-file]').dataset.file];
      assert.equal(pack.distinctRoutes[file],url.href);
    } else if (url.pathname==='/mods/ideas-workshop/' && ['#ink-and-wool','#bottle-and-dye-picker'].includes(url.hash)) {
      assert.deepEqual([...q],[['file',String(row['ideas-workshop'])]]);
      assert.equal(loader,'Fabric');
      if(url.hash==='#ink-and-wool') assert(link.closest('#world-list'));
      else { assert(link.closest('#extra-list')); assert.equal(side,'player'); }
    } else if (url.pathname==='/mods/more-ores-more-fun/' && url.hash==='#cinnabar-dagger') {
      assert.deepEqual([...q],[]);
      assert.equal(game,'1.20.1');
      assert(['Fabric','Quilt'].includes(loader));
      assert(link.closest('#world-list'));
    } else if (url.pathname==='/mods/more-ores-more-fun/' && ['#pyrite-armor','#gem-smithing','#vesperwood-shelves'].includes(url.hash)) {
      assert.deepEqual([...q],[]);
      assert.equal(game,'1.20.1');
      assert(['Fabric','Quilt'].includes(loader));
      assert(link.closest('#world-list'));
    } else if (url.pathname==='/mods/useful-stuff-survival-tools/' && url.hash==='#magnet-recipe-book') {
      assert.deepEqual([...q],[]);
      assert.equal(game,'26.1.2');
      assert(['Forge','Quilt','NeoForge'].includes(loader));
      assert(link.closest('#world-list'));
    } else if (url.pathname==='/mods/heedless-horticulture/' && ['#prickly-candle-return','#prickly-iron-mining'].includes(url.hash)) {
      assert.deepEqual([...q],[]);
      assert(game==='26.3' || (loader==='Fabric' && game!=='26.3 Snapshot 3'));
      assert(link.closest('#world-list'));
    } else if (url.pathname==='/mods/more-ores-more-fun/' && url.hash==='#storage-blocks') {
      assert.deepEqual([...q],[]);
      assert.equal(game,'1.20.1');
      assert(['Fabric','Quilt'].includes(loader));
      assert(link.closest('#extra-list,#world-list'));
      if (link.closest('#extra-list')) assert.equal(side,'player');
    } else {
      assert.deepEqual(q.getAll('mc'),[game],url.href);
      assert.deepEqual(q.getAll('loader'),[loader],url.href);
    }
    const slug = url.pathname.split('/')[2], module = selectors[slug.replace(/^grand-workshop-/,'')];
    const workshop = slug === 'grand-workshop' || module;
    const key = workshop && chosen.includes(full) ? full : slug === 'grand-workshop' ? core : slug;
    assert(chosen.includes(key),url.href);
    const lamps=link.closest('#world-list') && key==='grand-workshop-signalworks';
    const edition = key===full ? ['Complete'] : key===core ? ['Core'] : lamps ? ['standalone'] : [];
    if(lamps) {
      assert.equal(url.hash,'#lamp-bench');
      assert.deepEqual(q.getAll('lampPlans'),['1']);
    }
    assert.deepEqual(q.getAll('edition'),grain ? [] : edition,url.href);
    if (module) {
      assert.deepEqual(q.getAll(module[0]),[String(row[key])],url.href);
      assert.deepEqual(q.getAll(module[1]),key===full ? [] : [String(row[core])],url.href);
    }
    checkWiki(url,game,loader,row[key]);
    totals.copied++;
  }
}
for (const [platform,row] of Object.entries(data.rows)) {
  const [game,loader] = platform.split('|');
  // Selecting a module must add its matching Core without affecting Complete.
  const modules = Object.keys(row).filter(k=>k!==full);
  const automatic = modules.some(k=>k.startsWith('grand-workshop-')&&k!==core);
  for (const keys of [modules, ...(row[full] ? [[full]] : [])]) {
    if (!keys.length) continue;
    const w = open(game,loader,keys.filter(k=>k!==core || !automatic));
    try {
      examine(w,game,loader,keys,'player');
      w.document.getElementById('host').click();
      examine(w,game,loader,keys,'server');
      totals.plans++;
    } finally {w.close();}
  }
}
assert.equal(coverage.size,329);
assert.equal(coverage.size,Object.values(data.rows).flatMap(Object.keys).length);
const invalid = open('1.21','NeoForge',['carry-quarry','unknown']);
assert.equal(invalid.document.querySelectorAll('#required a').length,0);
invalid.close();
assert.deepEqual(errors,[]);
console.log(JSON.stringify(totals));
