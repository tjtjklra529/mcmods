// Check the links emitted by actual project filters, including files spanning two patches.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = name => fs.readFileSync(path.resolve(__dirname,'..',name),'utf8');
const catalog = JSON.parse(read('catalog.json')).projects;
const data = JSON.parse(read('hunt/index.html').split('id="h-files">')[1].split('</script>')[0]);
const drills = JSON.parse(read('dodge/index.html').split('id="d-files" type="application/json">')[1].split('</script>')[0]);
const filter = read('assets/filter.js');
const script = read('assets/hunt-links.js');
const revision = crypto.createHash('sha256').update(script).digest('hex').slice(0,12);
const origin = 'https://mcmods.esmp.app';
const errors = [];
const counts = {files:0, platforms:0, links:0, dualGame:0, anchors:0, secondary:0, visits:0};
const expected = (id, game, loader) => {
  const params = new URLSearchParams({file:String(id)});
  if (game) params.set('game',game);
  if (loader) params.set('loader',loader);
  return '/hunt/?'+params;
};

function visit(html,url) {
  return new JSDOM(html,{url,runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e => errors.push(String(e)))}).window;
}

// Use the actual File details action. It carries a fragment without a game or loader.
function fromSearch(slug,page,id) {
  const home=visit(read('index.html'),origin+'/?q='+id);
  home.eval(filter);
  const details=home.document.querySelector('[data-file-match="'+id+'"] a');
  assert.equal(details.href,origin+slug+'#file-'+id);
  const project=visit(page,details.href);
  project.eval(filter);
  project.eval(script);
  const head=project.document.querySelector('.project-head .action-set');
  const hunt=visit(read('hunt/index.html'),head.querySelector('[data-server-plan="hunt"]').href);
  hunt.eval(read('assets/hunt-core.js'));
  hunt.eval(read('assets/hunt.js'));
  assert.equal(hunt.document.getElementById('h-file').value,String(id));
  assert.equal(hunt.document.getElementById('h-download').href,data[id].download);
  assert.equal(head.querySelector('a[href^="/dodge/"]').href,origin+'/dodge/?file='+id);
  for (const w of [hunt,project,home]) w.close();
  counts.visits++;
}

async function check(p) {
  const server = p.id === 1823067;
  const generic = server ? '/hunt/?edition=server' : '/hunt/';
  const slug = '/projects/'+p.slug+'/';
  const page = read(slug.slice(1)+'index.html');
  const src = '<script defer src="/assets/hunt-links.js?v='+revision+'"></script>';
  assert.equal(page.split(src).length,2);
  assert(page.indexOf('/assets/filter.js?') < page.indexOf(src));
  fromSearch(slug,page,server?10020052:9578516);
  const initial = server ? 'game=1.21.8&loader=Paper' : 'game=1.0&loader=Ornithe+Fabric';
  const w = new JSDOM(page, {
    url:origin+slug+'?'+initial, runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e => errors.push(String(e)))
  }).window;
  const d = w.document;
  const form = d.querySelector('[data-filters]');
  const top = d.querySelector('a[data-server-plan="hunt"]');
  const practice = d.querySelector('.project-head .action-set a[href^="/dodge/"]');
  const entries = [...d.querySelectorAll('a[data-hunt]')];
  const href = el => el.getAttribute('href');
  const byID = new Map(entries.map(el=>[+el.dataset.hunt,el]));
  const files = p.files.filter(f=>f.role==='Primary')
    .sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
  assert.deepEqual([...byID.keys()],files.map(f=>f.id));
  counts.files += files.length;
  assert.equal(href(top),generic);
  const original = () => {
    assert(!top.hidden && !practice.hidden);
    assert.equal(href(top),generic);
    assert.equal(href(practice),server ? '/dodge/?edition=server' : '/dodge/');
    for(const f of files) assert.equal(href(byID.get(f.id)),expected(f.id));
  };
  const anchor = id => {
    w.history.replaceState(null,'',id ? '#file-'+id : '#files');
    w.dispatchEvent(new w.Event('hashchange'));
  };
  const picked = (id,game,loader) => {
    assert(!top.hidden && !practice.hidden);
    assert.equal(href(top),expected(id,game,loader));
    assert.equal(href(practice),expected(id,game,loader).replace('/hunt/','/dodge/'));
    assert.equal(drills[id][0],Number(server));
  };
  const unavailable = () => {
    for (const action of [top,practice]) {
      assert(action.hidden);
      assert.equal(href(action),null);
    }
  };
  original();
  w.eval(filter);
  w.eval(script);
  assert.equal(href(top),server ? expected(10227148,'1.21.8','Paper') : expected(9578516,'1.0','Ornithe Fabric'));
  const select = (game='',loader='',q='',type='change') => {
    for(const [key,value] of Object.entries({game,loader,q})) {
      const field = form.elements.namedItem(key);
      field.value = value;
      assert.equal(field.value,value);
    }
    const control = type==='submit' ? form : type==='change' ? form.elements.namedItem('game') : form.elements.namedItem('q');
    control.dispatchEvent(new w.Event(type,{bubbles:true,cancelable:true}));
  };
  const reset = async () => {
    form.reset();
    await new Promise(resolve=>w.setTimeout(resolve,10));
    original();
  };
  await reset();
  for (const f of p.files) {
    anchor(f.id);
    if (f.role==='Primary') {
      picked(f.id);
      counts.anchors++;
    } else {
      unavailable();
      counts.secondary++;
    }
  }
  anchor('999999999');
  unavailable();
  anchor(null);
  original();
  // Keep the earlier build within the same pair. A conflicting filter hides
  // it and clears the fragment. Lifting that filter restores the selection.
  const earlier=server ? 9979357 : 9564570;
  const olderLoader=server ? 'Paper' : 'Fabric';
  anchor(earlier);
  select('1.21.8',olderLoader);
  picked(earlier,'1.21.8',olderLoader);
  select('1.21.8',olderLoader,server ? '10227148' : '10231014','input');
  assert.equal(w.location.hash,'#files');
  picked(server ? 10227148 : 10231014,'1.21.8',olderLoader);
  select();
  picked(earlier);
  anchor(null);
  original();
  const detail = form.elements.namedItem(server?'revival':'heart');
  detail.value=server?'checked':'craft';
  detail.dispatchEvent(new w.Event('input',{bubbles:true}));
  const allowed=files.filter(f=>!byID.get(f.id).closest('[data-record]').hidden);
  assert(allowed.length>1 && allowed.length<files.length);
  picked((allowed.find(f=>f.channel==='Release')||allowed[0]).id);
  await reset();
  const pairs = new Set(files.flatMap(f=>f.gameVersions.flatMap(g=>f.loaders.map(l=>g+'~'+l))));
  for (const pair of pairs) {
    const [game,loader] = pair.split('~');
    select(game,loader);
    const matches = files.filter(f=>f.gameVersions.includes(game)&&f.loaders.includes(loader));
    const choice = matches.find(f=>f.channel==='Release') || matches[0];
    picked(choice.id,game,loader);
    counts.platforms++;
    for (const f of files) {
      const link = byID.get(f.id);
      const match = matches.includes(f);
      const drill = link.closest('[data-record]').querySelector('[data-dodge]');
      assert.equal(href(drill),expected(f.id,match?game:'',match?loader:'').replace('/hunt/','/dodge/'));
      assert.equal(link.closest('[data-record]').hidden,!match,pair+' file '+f.id);
      if (!match) {
        assert.equal(href(link),expected(f.id));
        continue;
      }
      assert.equal(href(link),expected(f.id,game,loader));
      assert(data[f.id].games.includes(game) && data[f.id].loaders.includes(loader));
      counts.links++;
      if (f.gameVersions.length > 1) counts.dualGame++;
    }
  }
  if (server) {
    select('1.21.9');
    assert.equal(href(top),expected(10227676,'1.21.9'));
    assert.equal(href(byID.get(9982465)),expected(9982465,'1.21.9'));
    select('','Spigot');
    assert.equal(href(byID.get(9984337)),expected(9984337,'','Spigot'));
    select('','','1.21.8 CraftBukkit','input');
    assert.equal(href(top),expected(9984337,'1.21.8','CraftBukkit'));
    select('1.21.8','Spigot','1.21.7','input');
    unavailable();
    select('1.20.3','Paper');
    unavailable();
    select('1.21.6','Spigot');
    assert.equal(href(top),expected(9977317,'1.21.6','Spigot'));
    select('1.21.10','Spigot','9980405','submit');
    assert.equal(href(top),expected(9980405,'1.21.10','Spigot'));
  } else {
    select('1.21.8','Fabric','9564570','input');
    assert.equal(href(top),expected(9564570,'1.21.8','Fabric'));
    select('','','9564570','submit');
    assert.equal(href(top),expected(9564570));
    select('1.0','Fabric');
    unavailable();
    select('','Legacy Fabric');
    assert.equal(href(byID.get(9578489)),expected(9578489,'','Legacy Fabric'));
  }
  // Submitting one file pins its fragment. Resetting the search restores
  // that file, even if a later filter temporarily hid its row.
  form.reset();
  await new Promise(resolve=>w.setTimeout(resolve,10));
  picked(server ? 9980405 : 9564570);
  anchor(null);
  original();
  if(server) {
    for (const [event,game,loader,id] of [
      ['popstate','1.21.7','Paper',10227148],
      ['popstate','1.20.3','Spigot',10020052],
      ['pageshow','1.21.8','Spigot',9984337],
      ['restorefilters','1.21.7','CraftBukkit',9984337],
    ]) {
      w.history.replaceState(null,'','?'+new URLSearchParams({game,loader,q:id}));
      if(event==='pageshow') w.dispatchEvent(new w.PageTransitionEvent(event,{persisted:true}));
      else (event==='restorefilters'?form:w).dispatchEvent(new w.Event(event));
      picked(id,game,loader);
    }
  }
  w.close();
}

(async () => {
  for (const p of catalog) {
    if ([1762839,1823067].includes(p.id)) await check(p);
    else assert(!read('projects/'+p.slug+'/index.html').includes('/assets/hunt-links.js?'));
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(counts,{files:184,platforms:152,links:243,dualGame:28,anchors:184,secondary:85,visits:2});
  console.log(JSON.stringify(counts));
})().catch(err=>{console.error(err);process.exitCode=1;});
