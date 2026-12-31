// Usage: node tools/check-server-guide-file.cjs [download root] [optional wiki dist] with jsdom.
// No requests. Resolve the real download filters, and optionally run the wiki's release picker.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.argv[2] || process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname,'..'));
const wiki = process.argv[3] || process.env.MCMODS_WIKI_SNAPSHOT;
const read = (file,dir=root) => fs.readFileSync(path.resolve(dir,file),'utf8');
const errors = [], vc = new VirtualConsole().on('jsdomError',e => errors.push(String(e)));
const site = 'https://mcmods.esmp.app', guide = 'https://wiki.mcmods.esmp.app';
const cinder = 'cinder-tyrant-server-edition', harvest = 'heedless-horticulture-server-edition';
const tools = 'useful-stuff-server-tools', art = 'useful-stuff-server-resources';
const catalog = JSON.parse(read('catalog.json')).projects;
const totals = {files:0, links:0, choices:0, wiki:0, hud:0, pack:0, fallback:0, resets:0};
function open(dir,url) {
  const name = new URL(url).pathname.slice(1)+'index.html';
  const w = new JSDOM(read(name,dir),{url,runScripts:'outside-only',virtualConsole:vc}).window;
  w.matchMedia = () => ({matches:false,addEventListener(){}});
  return w;
}
async function check(slug) {
  const project = catalog.find(p => p.slug === slug);
  const files = project.files.filter(f => slug === cinder ?
    ['Optional client HUD','Resource pack'].includes(f.role) : ['Primary','Resource pack'].includes(f.role));
  const address = site+'/projects/'+slug+'/', destination = guide+'/mods/'+slug+'/';
  const w = open(root,address), d = w.document;
  const header = d.querySelector('.project-head .action-set a[href^="'+destination+'"]');
  const form = d.querySelector('[data-filters]');
  const choices = () => [...d.querySelectorAll('.project-head a[data-server-guide-file]')];
  const script = read('assets/filter.js');
  assert(header && form);
  w.eval(script);
  if (d.querySelector('[data-plugin-planner]')) w.eval(read('assets/plugin-paths.js'));
  function choose(q='',game='',loader='') {
    for (const [k,v] of Object.entries({q:String(q),game,loader})) {
      const field = form.elements.namedItem(k);
      field.value = v;
      assert.equal(field.value,v,k+' '+v);
    }
    form.dispatchEvent(new w.Event('input',{bubbles:true}));
  }
  function reset() {
    assert(!header.hidden);
    assert.equal(header.href,destination);
    assert.equal(choices().length,0);
    totals.fallback++;
  }
  function verify(file,links,games,platform='') {
    const id = String(file.id);
    assert.deepEqual(links.map(a => new URL(a.href).searchParams.get('mc')).sort(),games.slice().sort(),id);
    for (const a of links) {
      assert(!a.hidden);
      const url = new URL(a.href), params = url.searchParams, game = params.get('mc');
      assert.equal(url.origin + url.pathname,destination);
      const loader = params.get('loader');
      assert(!loader || ['Paper','CraftBukkit','Spigot'].includes(loader));
      if (platform) assert.equal(loader,platform);
      const hud = file.role === 'Optional client HUD';
      if (hud) assert.equal(loader,null);
      if (slug === cinder) {
        assert.equal(params.get('ctFile'),id);
        assert.equal(url.hash,'#check-your-pack');
      } else {
        assert(!params.has('ctFile'));
        if (file.id === 9740372) {
          assert.equal(params.get('oldpack'),id);
          assert.equal(url.hash,'#gear-list');
        }
      }
      totals.links++;
      if (!wiki) continue;
      const reader = open(wiki,a.href), doc = reader.document;
      reader.eval(read('assets/wiki.js',wiki));
      assert.equal(doc.getElementById('release-game').value,game,a.href);
      if (loader) assert.equal(doc.getElementById('release-server-platform').value,loader,a.href);
      assert(!doc.querySelector('.release-missing'),a.href);
      if (slug === cinder) {
        reader.eval(read('assets/cinder-check.js',wiki));
        const key = hud ? 'hud' : 'pack';
        assert.equal(doc.querySelector('[data-ct-listed-'+key+']').value,id,a.href);
        assert(doc.querySelector('[data-ct-picked] a').href.endsWith('/files/'+id));
        totals[key]++;
      } else {
        const downloads = [...doc.querySelectorAll('.release-results a[href*="/download/"]')]
          .filter(link => !link.closest('[hidden]')).map(link => link.pathname.split('/').pop());
        assert(downloads.includes(file.id===9740372?'9855334':id),a.href+' '+downloads);
        if (file.id === 10020415) assert(downloads.includes('10020665'));
        if (file.id === 10018331) assert(downloads.includes('10018510'));
        if (file.id === 9740372) {
          reader.eval(read('assets/outfit.js',wiki));
          assert.match(doc.body.textContent,/Pack #9740372 reports format 101\.1/);
        }
      }
      totals.wiki++;
      reader.close();
    }
  }
  for (const file of files) {
    const id = String(file.id);
    choose(id);
    assert(!d.getElementById('file-'+id).hidden,id);
    if (file.hudOutlines) {
      // This ZIP changes a HUD sprite. It must not be sent to the server ZIP checker.
      const row=d.getElementById('file-'+id);
      const visits=()=>[...row.querySelectorAll('[data-hud-pair]:not([hidden]) a')];
      const data=JSON.parse(d.querySelector('#download-options').textContent)[cinder];
      assert.equal(visits().length,file.staticPlatforms.length);
      assert.equal(header.hash,'#file-'+id);
      const current=row.querySelector('a[href*="#relic-artwork"]');
      assert(current.hidden);
      for(const [mc,loader] of file.staticPlatforms) {
        choose(id,mc,loader);
        const match=data.heartClients[mc].find(h=>h.loader===loader);
        const [a]=visits();
        assert.equal(visits().length,1);
        assert.equal(header.href,a.href);
        assert(!current.hidden);
        assert.equal(current.href,a.href);
        const u=new URL(a.href);
        assert.equal(u.pathname,'/mods/cinder-tyrant-server-hud-and-resources/');
        assert.equal(u.hash,'#relic-artwork');
        assert.equal(u.searchParams.get('mc'),mc);
        assert.equal(u.searchParams.get('heartHud'),String(match.id));
        assert(!u.searchParams.has('ctFile') && !u.searchParams.has('loader'));
        if(wiki) {
          const reader=open(wiki,a.href), doc=reader.document;
          reader.eval(read('assets/cinder-outlines.js',wiki));
          assert.equal(doc.getElementById('ro-game').value,mc);
          assert.equal(doc.getElementById('ro-hud').value,String(match.id));
          assert.equal(doc.getElementById('ro-jar').href,match.url);
          assert(doc.getElementById('ro-warning').hidden);
          reader.close();
        }
      }
      choose(id,'1.21.1');
      assert.equal(visits().length,2);
      assert.equal(header.hash,'#file-'+id);
      assert(current.hidden);
      assert(!new URL(current.href).searchParams.has('heartHud'));
      choose(id,'1.21.1','Forge');
      assert(row.hidden);
      choose();
      reset();
      totals.hudPreviews=file.staticPlatforms.length;
      continue;
    }
    const multi = file.gameVersions.length > 1;
    assert.equal(header.hidden,multi,id);
    assert.equal(choices().length,multi?file.gameVersions.length:0,id);
    if (multi) {
      assert(choices().every(a => a.dataset.serverGuideFile === id));
      totals.choices++;
    }
    verify(file,multi?choices():[header],file.gameVersions);
    totals.files++;
  }
  choose();
  reset();
  const scenarios = {
    [cinder]:[[9979632,'1.21.8','Fabric',''],[9979366,'1.21.7','Spigot','Spigot']],
    [tools]:[[10020665,'1.20.3','Spigot','Spigot'],[9740555,'26.1.2','Bukkit','CraftBukkit']],
    [art]:[[10021138,'1.20.4','Paper','Paper']],
    [harvest]:[[10018331,'1.20.5','Paper','Paper'],[9751706,'1.20.4','CraftBukkit','CraftBukkit']]
  };
  for (const [id,game,loader,expect] of scenarios[slug]) {
    choose(id,game,loader);
    assert(!header.hidden && !choices().length);
    verify(files.find(f=>f.id===id),[header],[game],expect);
  }
  choose();
  const single = files.find(f=>f.gameVersions.length===1 && f.id!==9740372);
  w.history.replaceState(null,'','#file-'+single.id);
  w.dispatchEvent(new w.Event('hashchange'));
  verify(single,[header],single.gameVersions);
  w.history.replaceState(null,'','#files');
  w.dispatchEvent(new w.Event('hashchange'));
  reset();
  const source = project.files.find(f=>f.role==='Source');
  if (source) {
    choose(source.id);
    reset();
  }
  choose('999999999');
  reset();
  if (slug===tools || slug===art) {
    choose(slug===tools?10020665:10021138,'1.20.4','Spigot');
    reset();
  }
  choose(files[0].id);
  form.reset();
  await new Promise(resolve=>w.setTimeout(resolve,10));
  reset();
  totals.resets++;
  w.close();
}
(async()=>{
  for (const slug of [art,tools,harvest,cinder]) await check(slug);
  assert.equal(totals.files,43);
  assert.equal(totals.hudPreviews,13);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(totals));
})().catch(err=>{console.error(err);process.exitCode=1;});
