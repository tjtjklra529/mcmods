// Check the recorded Quilt examples, Java and API links in both lists without making requests.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const {resolve, requirements, compareExport} = require('../assets/install.js');
const read = f => fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const page = read('install/index.html'), script = read('assets/install.js');
const data = JSON.parse(page.split('id="plan-data">')[1].split('</script>')[0]);
const setup = '0.30.2 (guide setup)';
const expected = 'Quilt Loader '+setup+' · Java 25';
const errors = [], vc = new VirtualConsole().on('jsdomError',e=>errors.push(e.message));
const tested = [], controls = [];
assert.deepEqual(data.runtime.examples, {'26.1.2|Quilt':setup, '26.3|Quilt':setup});
for (const [game,slug,id,api] of [
  ['26.1.2','useful-stuff-tjtjklra529',9740320,8831744],
  ['26.3','heedless-horticulture',9751439,8882089]
]) {
  const pair = game+'|Quilt';
  const [key] = Object.keys(data.rows[pair]);
  const result = resolve(data,pair,[key]);
  assert.equal(result.mods[0].id,id);
  assert.deepEqual(result.libraries,[api]);
  const rule = requirements(data,pair,result);
  assert.equal(rule.text,expected);
  assert.deepEqual([rule.min,rule.end,rule.exact],[null,null,null]);
  for (const version of ['0.1.0','0.30.2','0.31.0','unknown']) assert.equal(compareExport(rule,version),'unlisted');
  const html = read('projects/'+slug+'/index.html');
  const row = html.split('data-file-runtime="'+id+'">')[1].split('</p>')[0];
  assert.equal(row,(id===9751439?'Fabric Loader 0.19.5+ or ':'')+expected);
  const url = 'https://mcmods.esmp.app/install/?'+new URLSearchParams({game,loader:'Quilt',mods:key});
  const w = new JSDOM(page,{url,runScripts:'outside-only',virtualConsole:vc}).window;
  try {
    w.fetch=w.open=()=>assert.fail('Unexpected network request');
    const copies=[];
    w.navigator.clipboard={writeText:t=>copies.push(t)};
    w.eval(script);
    const get = id=>w.document.getElementById(id);
    for (const server of [false,true]) {
      if(server) get('host').click();
      assert.equal(get('host').checked,server);
      assert.equal(get('runtime').querySelector('dd').textContent,setup);
      assert.match(get('notice').textContent,/declares no minimum Quilt Loader version/);
      assert.ok(get('plan-status').textContent.includes(expected));
      get('copy-list').click();
      const text = copies.at(-1);
      assert.ok(text.includes(expected));
      assert.ok(text.includes(data.libraries[api].url));
      assert.ok(text.includes(data.builds[id].url));
      assert.ok(text.includes('Install Fabric API.'));
      assert.ok(!text.includes('Quilt Loader 0.30.2+') && !text.includes('Quilt Loader 0.30.2 only'));
      tested.push({id,api,server});
    }
    assert.equal(copies.length,2);
  } finally {w.close();}
}
for(const [pair, choices] of Object.entries(data.rows)) for(const key of Object.keys(choices)) {
  const rule = requirements(data,pair,resolve(data,pair,[key]));
  if(!rule.min) continue;
  assert.ok(!rule.text.includes('guide setup'));
  if(pair.endsWith('|Quilt')) controls.push(choices[key]);
  if(choices[key]===9751439) assert.equal(rule.text,'Fabric Loader 0.19.5+ · Java 25');
}
assert.equal(controls.length,24);
assert.deepEqual(errors,[]);
console.log(JSON.stringify({tested,nativeQuiltControls:controls.length,minimumInferred:false}));
