// Check the launcher warning in rendered and copied player/server checklists.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require(process.env.MCMODS_JSDOM || 'jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const page = read('install/index.html'), script = read('assets/install.js');
const plan = JSON.parse(page.split('id="plan-data">')[1].split('</script>')[0]);
const backports = {'1.20.4':9145586, '1.20.3':9145738, '1.20.1':9146023, '1.19.2':9156957};
const pr = 'praseodymium', other = 'cinder-tyrant';
const warning = 'Praseodymium requires Java 21. If your launcher selected Java 17, switch this instance to Java 21.';
const errors = [], requests = [];
const vc = new VirtualConsole().on('jsdomError', e => errors.push(e.message));
const stats = {affected:0, unaffected:0, mixed:0, controls:0, player:0, server:0, copies:0};
function exercise(game, keys) {
  const pair = game + '|Fabric', row = plan.rows[pair];
  const url = 'https://mcmods.esmp.app/install/?' + new URLSearchParams({game,loader:'Fabric',mods:keys.join(',')});
  const w = new JSDOM(page, {url, runScripts:'outside-only', virtualConsole:vc}).window;
  try {
    w.fetch = w.open = target => { requests.push(target); throw Error('Unexpected request'); };
    w.navigator.clipboard = {writeText() {throw Error('Use the manual copy fallback');}};
    w.eval(script);
    const get = id => w.document.getElementById(id);
    const inList = id => !!get('required').querySelector('[data-file="'+id+'"]');
    function inspect(server) {
      const expected = keys.includes(pr) && !server && !!backports[game];
      const check = (text,where) => {
        assert.equal(text.split(warning).length - 1, Number(expected), [pair,keys,where,server].join(' '));
      };
      check(get('notice').textContent,'notice');
      assert.equal(inList(row[pr]),keys.includes(pr) && !server);
      assert.equal(inList(row[other]),keys.includes(other));
      if (server && keys.length===1 && keys.includes(pr)) {
        assert.equal(get('file-count').textContent,'0 files');
        assert.equal(get('utils').hidden,true);
        assert.equal(get('copy-fallback').value,'');
        assert(get('runtime').hidden);
      } else {
        const java = keys.includes(pr) && !server ? plan.runtime.mods[row[pr]][0] : 17;
        const label = [...get('runtime').querySelectorAll('dt')].find(el=>el.textContent==='Java');
        assert.equal(label.nextElementSibling.textContent,String(java),pair);
        get('copy-list').click();
        assert.equal(get('copy-fallback').hidden,false);
        const text = get('copy-fallback').value;
        check(text,'copy');
        assert.equal(text.includes(plan.builds[row[pr]].url),keys.includes(pr) && !server);
        assert.equal(text.includes(plan.builds[row[other]].url),keys.includes(other));
        assert(text.includes('Java '+java));
        stats.copies++;
      }
      stats[server?'server':'player']++;
    }
    inspect(false);
    get('host').click();
    inspect(true);
    get('player').click();
    inspect(false);
  } finally {w.close();}
}
for (const [pair,row] of Object.entries(plan.rows)) {
  if (!row[pr]) continue;
  const [game,loader] = pair.split('|');
  assert.equal(loader,'Fabric');
  assert(plan.clientOnly.includes(row[pr]));
  if (backports[game]) {
    assert.equal(row[pr],backports[game]);
    assert.equal(plan.runtime.mods[row[pr]][0],21);
    assert.equal(plan.runtime.mods[row[other]][0],17);
    exercise(game,[pr,other]); stats.mixed++;
    exercise(game,[other]); stats.controls++;
    stats.affected++;
  } else stats.unaffected++;
  exercise(game,[pr]);
}
assert.deepEqual(stats,{affected:4,unaffected:10,mixed:4,controls:4,player:44,server:22,copies:52});
assert.deepEqual(errors,[]);
assert.deepEqual(requests,[]);
console.log(JSON.stringify(stats));
