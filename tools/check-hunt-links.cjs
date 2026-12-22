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
const filter = read('assets/filter.js');
const script = read('assets/hunt-links.js');
const revision = crypto.createHash('sha256').update(script).digest('hex').slice(0,12);
const origin = 'https://mcmods.esmp.app';
const errors = [];
const counts = {files:0, platforms:0, links:0, dualGame:0};
const expected = (id, game, loader) => {
  const params = new URLSearchParams({file:String(id)});
  if (game) params.set('game',game);
  if (loader) params.set('loader',loader);
  return '/hunt/?'+params;
};

async function check(p) {
  const server = p.id === 1823067;
  const generic = server ? '/hunt/?edition=server' : '/hunt/';
  const slug = '/projects/'+p.slug+'/';
  const page = read(slug.slice(1)+'index.html');
  const src = '<script defer src="/assets/hunt-links.js?v='+revision+'"></script>';
  assert.equal(page.split(src).length,2);
  assert(page.indexOf('/assets/filter.js?') < page.indexOf(src));
  const initial = server ? 'game=1.21.8&loader=Paper' : 'game=1.0&loader=Ornithe+Fabric';
  const w = new JSDOM(page, {
    url:origin+slug+'?'+initial, runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e => errors.push(String(e)))
  }).window;
  const d = w.document;
  const form = d.querySelector('[data-filters]');
  const top = d.querySelector('a[data-server-plan="hunt"]');
  const entries = [...d.querySelectorAll('a[data-hunt]')];
  const href = el => el.getAttribute('href');
  const byID = new Map(entries.map(el=>[+el.dataset.hunt,el]));
  const files = p.files.filter(f=>f.role==='Primary')
    .sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
  assert.deepEqual([...byID.keys()],files.map(f=>f.id));
  counts.files += files.length;
  assert.equal(href(top),generic);
  const original = () => {
    assert(!top.hidden);
    assert.equal(href(top),generic);
    for(const f of files) assert.equal(href(byID.get(f.id)),expected(f.id));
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
  const pairs = new Set(files.flatMap(f=>f.gameVersions.flatMap(g=>f.loaders.map(l=>g+'~'+l))));
  for (const pair of pairs) {
    const [game,loader] = pair.split('~');
    select(game,loader);
    const matches = files.filter(f=>f.gameVersions.includes(game)&&f.loaders.includes(loader));
    const choice = matches.find(f=>f.channel==='Release') || matches[0];
    assert(!top.hidden,pair);
    assert.equal(href(top),expected(choice.id,game,loader));
    counts.platforms++;
    for (const f of files) {
      const link = byID.get(f.id);
      const match = matches.includes(f);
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
    assert(top.hidden);
    select('1.20.3','Paper');
    assert(top.hidden);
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
    assert(top.hidden);
    select('','Legacy Fabric');
    assert.equal(href(byID.get(9578489)),expected(9578489,'','Legacy Fabric'));
  }
  await reset();
  w.close();
}

(async () => {
  for (const p of catalog) {
    if ([1762839,1823067].includes(p.id)) await check(p);
    else assert(!read('projects/'+p.slug+'/index.html').includes('/assets/hunt-links.js?'));
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(counts,{files:184,platforms:152,links:243,dualGame:28});
  console.log(JSON.stringify(counts));
})().catch(err=>{console.error(err);process.exitCode=1;});
