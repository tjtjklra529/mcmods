// Verify the published file choices, not a second implementation of the planner.
'use strict';
const A = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {JSDOM, VirtualConsole} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..'));
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const lib = require(path.join(root, 'assets/install.js'));
const rawPlan = read('install/index.html');
const data = JSON.parse(rawPlan.split('id="plan-data">')[1].split('</script>')[0]);
const origin = 'https://mcmods.esmp.app';
const groups = {
  '1.20.1': [9966262, 10730380, 9854559, 9364773, 9364781, 9972697, 9126927, 9364813],
  '1.21.1': [9964750, 10268495, 9854564, 9126878, 9126889, 9972681, 9126920, 9126937]
};
const keys = ['cinder-tyrant', ...['complete', 'core', 'companions', 'cultivation', 'hearthworks',
  'passageways', 'signalworks'].map(s => 'grand-workshop-' + s)];
const runs = new Set(), errors = [];
let cards = 0, links = 0, dialogs = 0, resets = 0;
const vc = new VirtualConsole().on('jsdomError', e => errors.push(String(e)));
function page(route) {
  const win = new JSDOM(read(route.slice(1) + 'index.html'), {
    url: origin + route, runScripts: 'outside-only', virtualConsole: vc
  }).window;
  const dlg = win.document.querySelector('#download-picker');
  dlg.showModal = () => {dlg.open = true;};
  dlg.close = () => {dlg.open = false;};
  win.fetch = win.open = () => {throw Error('Network attempt');};
  win.eval(read('assets/picker.js'));
  return win;
}
function change(w, id, value) {
  const item = w.document.querySelector('#pick-' + id);
  item.value = value;
  A.equal(item.value, value, id + ' ' + value);
  item.dispatchEvent(new w.Event('change', {bubbles:true}));
}
function check(tip, game, index) {
  const ids = groups[game], pair = game + '|Fabric', old = game === '1.20.1';
  const api = old ? 8784061 : 8786256, individual = old ? 5383715 : 6941910;
  const requirement = old ? '0.92.12+1.20.1' : '0.116.17+1.21.1';
  A.equal(tip.dataset.sharedFabric, String(ids[index]));
  A.ok(tip.textContent.includes('Fabric API ' + requirement));
  A.ok(tip.textContent.includes('Fabric Loader 0.19.5'));
  A.deepEqual(data.builds[ids[index]].required, [index ? api : individual]);
  const list = [...tip.querySelectorAll('a')], positions = index ? [index] : [1,2];
  A.equal(list.length, positions.length);
  for (const [i, a] of list.entries()) {
    const url = new URL(a.href), pos = positions[i], params = url.searchParams;
    A.equal(url.origin + url.pathname + url.hash, origin + '/install/#downloads');
    A.deepEqual([...params], [['game',game],['loader','Fabric'],['mods',keys[0]+','+keys[pos]]]);
    const result = lib.resolve(data, pair, params.get('mods').split(','));
    const expected = new Set([ids[0], ids[pos], ...(pos > 2 ? [ids[2]] : [])]);
    for (const actual of [result, lib.serverPlan(data, result)]) {
      A.equal(actual.unified, true);
      A.equal(actual.mods.length, expected.size);
      A.deepEqual(new Set(actual.mods.map(x => x.id)), expected);
      A.deepEqual(actual.libraries, [api]);
      A.equal(lib.requirements(data, pair, actual).text, 'Fabric Loader 0.19.5+ · Java ' + (old ? 17 : 21));
    }
    runs.add(url.href);
    links++;
  }
}
const pages = new Set(keys.map((k,i) => [1,2].includes(i) ? 'grand-workshop' : k));
for (const slug of pages) {
  const win = page('/projects/' + slug + '/'), doc = win.document;
  const choices = slug === 'grand-workshop' ? [1,2] : [keys.indexOf(slug)];
  A.equal(doc.querySelectorAll('[data-shared-fabric]').length, choices.length * 2);
  doc.querySelector('.project-head .pick-open').click();
  for (const index of choices) {
    if (slug === 'grand-workshop') change(win, 'edition', index === 1 ? 'Complete' : 'Core');
    for (const [game, ids] of Object.entries(groups)) {
      const id = ids[index];
      check(doc.querySelector('#file-' + id + ' [data-shared-fabric]'), game, index);
      cards++;
      change(win, 'exact', game);
      change(win, 'loader', 'Fabric');
      A.equal(doc.querySelector('#pick-one').href, data.builds[id].url);
      const tips = doc.querySelectorAll('#download-picker [data-shared-fabric]');
      A.equal(tips.length, 1);
      check(tips[0], game, index);
      dialogs++;
      const other = [...doc.querySelector('#pick-loader').options].find(o => o.value && o.value !== 'Fabric');
      if (other) {
        change(win, 'loader', other.value);
        A.equal(doc.querySelector('#download-picker [data-shared-fabric]'), null);
        resets++;
      }
      change(win, 'exact', '26.3');
      change(win, 'loader', 'Fabric');
      A.equal(doc.querySelector('#download-picker [data-shared-fabric]'), null);
      resets++;
    }
  }
  win.close();
}
const home = page('/');
const button = home.document.querySelector('.project:has(a[href="/projects/cinder-tyrant/"]) .pick-open');
A.ok(button);
button.click();
change(home,'exact','1.20.1');
change(home,'loader','Fabric');
A.equal(home.document.querySelector('#pick-one').href, data.builds[9966262].url);
A.equal(home.document.querySelector('[data-shared-fabric]'), null);
home.close();
A.equal(runs.size,14);
A.equal(cards,16);
A.equal(dialogs,16);
A.equal(links,36);
A.deepEqual(errors,[]);
console.log(JSON.stringify({cards, dialogs, links, combinedPlans:runs.size, resets, homepageTips:0}));
