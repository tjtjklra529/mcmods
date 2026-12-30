'use strict';
// Run the actual home picker in memory. No remote resources or navigation.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const dom = new JSDOM(read('index.html'), {runScripts:'outside-only', url:'https://mcmods.esmp.app/'});
const w = dom.window, d = w.document;
const id = key => d.getElementById('pick-' + key);
const dialog = d.getElementById('download-picker');
const options = JSON.parse(d.getElementById('download-options').textContent);
const versions = () => id('version').textContent;
const links = () => [...dialog.querySelectorAll('.pick-link a[href]')].map(a => a.href);
const failures = [], errors = [];
let current, cases = 0, downloads = 0, pairs = 0, prompts = 0, opened = 0;
dialog.showModal = () => { dialog.open = true; };
dialog.close = () => { dialog.open = false; };
w.open = () => { opened++; return null; };
w.addEventListener('error', e => errors.push(e.message));
w.eval(read('assets/picker.js'));

function choose(key, value) {
  const field = id(key);
  if (typeof value === 'boolean') field.checked = value;
  else {
    field.value = value;
    assert.equal(field.value, String(value), 'Missing choice for ' + key);
  }
  field.dispatchEvent(new w.Event(key === 'game' ? 'input' : 'change', {bubbles:true}));
}
function slide(game) {
  // Discover stops from the actual control rather than duplicating its ordering.
  for (let n = 0; n <= Number(id('game').max); n++) {
    choose('game', n);
    if (versions() === game) return;
  }
  assert.fail('Missing version ' + game);
}
function run(name, slug, test, filters = {}) {
  cases++;
  try {
    current = options[slug];
    d.querySelector('[data-filters]').dispatchEvent(new w.CustomEvent('releasefilter', {detail:filters}));
    choose('project', slug);
    d.querySelector('.quick-pick button').click();
    assert(dialog.open);
    assert.equal(id('title').textContent, current.name);
    test();
  } catch (e) {
    failures.push(name + ' at ' + versions() + ' (' + id('edition').value + ') ' + e.message);
  } finally { dialog.close(); }
}
function available() {
  return current.choices.filter(([g,,e]) => g === versions() && e === id('edition').value);
}
function ready(loader) {
  const match = available().find(([,l]) => l === loader);
  assert(match, 'Expected a real release for ' + loader);
  const [, , , file, pack] = match;
  assert.equal(id('loader').value, loader);
  assert.equal(id('details').hidden, false);
  assert.equal(id('details').hash, '#file-' + file);
  assert.equal(id('one').hidden, !!pack);
  assert.equal(id('both').hidden, !pack);
  if (pack) {
    assert.deepEqual(links(), [current.files[file].url, current.files[pack].url]);
    pairs++;
  } else {
    assert.equal(id('one').href, current.files[file].url);
    assert.deepEqual(links(), []);
  }
  downloads++;
}
function prompt() {
  const field = id('loader');
  assert(!field.disabled);
  assert.equal(field.value, '', 'Unexpected automatic selection of ' + field.value);
  assert(field.selectedOptions[0]?.textContent.trim(), 'Missing visible prompt');
  assert.deepEqual([...field.options].map(o => o.value).filter(Boolean).sort(),
                   available().map(([,l]) => l).sort());
  for (const key of ['one', 'both', 'details']) {
    assert(id(key).hidden, key + ' visible without a choice');
    assert(!id(key).hasAttribute('href'), key + ' retained a stale URL');
  }
  assert.deepEqual(links(), []);
  assert(!dialog.querySelector('.pick-files a[href], #pick-server, .pick-optional'));
  id('both').click();
  assert.equal(opened, 0, 'Unmatched selection attempted a download');
  prompts++;
}
function select(loader) { choose('loader', loader); ready(loader); }

run('Automatic choices are temporary', 'grand-workshop-atelier', () => {
  slide('1.20.1'); ready('Forge');
  slide('26.3'); ready('Fabric');
  slide('1.21.1'); prompt();
});
run('Atelier alternatives follow the selected loader', 'grand-workshop-atelier', () => {
  slide('1.21.1'); select('NeoForge');
  assert(id('server').href.endsWith('/download/9974950'));
  id('both').click();
  slide('26.3'); prompt();
  slide('1.21.1'); ready('NeoForge');
  assert(id('server').href.endsWith('/download/9974950'));
  select('Fabric');
  assert(id('server').href.endsWith('/download/9974942'));
  slide('26.3'); ready('Fabric');
  assert(id('server').href.endsWith('/download/9972083'));
  slide('1.20.1'); prompt();
});
run('Original releases and alternate loaders', 'cinder-tyrant', () => {
  slide('1.21'); select('NeoForge');
  slide('1.21.1'); ready('NeoForge');
  slide('1.20.1'); prompt();
  slide('1.0'); prompt();
  slide('1.21'); ready('NeoForge');
});
run('Explicit replacement after a mismatch', 'carry-quarry', () => {
  slide('1.21.1'); select('Quilt');
  slide('1.21.4'); prompt(); select('Fabric');
  slide('1.21.1'); ready('Fabric');
});
run('Filter preference and restoration', 'cinder-tyrant', () => {
  assert.equal(versions(), '1.21.1'); ready('Quilt');
  slide('1.21.4'); prompt();
  slide('1.20.1'); ready('Quilt');
}, {game:'1.21.1', loader:'Quilt'});
run('Workshop edition changes', 'grand-workshop', () => {
  choose('edition', 'Complete'); slide('1.21.1'); select('Forge');
  choose('edition', 'Core'); ready('Forge');
  slide('1.21.4'); prompt();
  choose('edition', 'Complete'); prompt();
  slide('1.21.1'); ready('Forge');
});
function confirmSwap(was) {
  assert(dialog.querySelector('.pick-warning')?.textContent.includes(was));
  assert(!dialog.querySelector('.pick-files a[href], #pick-server, .pick-optional, #pick-one[href], #pick-details[href]'));
  assert(id('both').hidden && id('one').hidden);
  assert(dialog.querySelector('.pick-use').textContent.includes(versions()));
  dialog.querySelector('.pick-use').click();
}
run('Unavailable version never changes silently', 'grand-workshop', () => {
  choose('edition', 'Complete'); choose('exact','1.21.8'); select('Fabric');
  choose('edition','Core');
  confirmSwap('1.21.8'); ready('Fabric');
  choose('edition','Complete'); choose('exact','1.21.7');
  choose('edition','Core'); choose('edition','Complete');
  assert.equal(versions(),'1.21.7'); ready('Fabric');
});
run('Find Forge first, then return to the full slider', 'cinder-tyrant', () => {
  choose('exact','1.0');
  id('order').click(); choose('loader','Forge');
  assert.equal(versions(),'1.20.1');
  assert.equal(id('exact').options.length,1);
  confirmSwap('1.0'); ready('Forge');
  id('order').click();
  assert.equal(id('exact').options.length,104);
  assert.equal(versions(),'1.20.1'); ready('Forge');
});
run('Start with a Release if nobody chose a game', 'ideas-workshop', () => {
  assert.equal(versions(),'26.2'); ready('Fabric');
  choose('exact','26.3'); ready('Fabric');
  assert.match(dialog.querySelector('.pick-warning').textContent,/Beta/);
});
run('Keep an explicit Beta', 'praseodymium', () => {
  assert.equal(versions(),'26.3'); ready('Fabric');
  assert.match(dialog.querySelector('.pick-warning').textContent,/Beta/);
}, {game:'26.3',loader:'Fabric'});
run('Snapshot toggle and replacement', 'heedless-horticulture', () => {
  slide('26.3'); select('Forge'); choose('snap', true);
  slide('26.4 Snapshot 1'); prompt();
  choose('snap', false); confirmSwap('26.4 Snapshot 1'); ready('Forge');
  choose('snap', true); slide('26.4 Snapshot 1'); select('Fabric');
  choose('snap', false); confirmSwap('26.4 Snapshot 1'); ready('Fabric');
});
run('Server pair and step buttons', 'cinder-tyrant-server-edition', () => {
  slide('1.21.10'); select('Spigot');
  id('next').click(); assert.equal(versions(), '1.21.11'); prompt();
  id('back').click(); ready('Spigot');
  slide('1.21.11'); select('Paper');
  slide('1.21.10'); ready('Paper');
});
run('Bukkit and CraftBukkit are distinct choices', 'useful-stuff-server-tools', () => {
  slide('1.21'); select('CraftBukkit');
  slide('26.1.2'); prompt();
  slide('1.20.3'); ready('CraftBukkit');
  slide('1.20.4'); prompt();
  slide('1.21'); ready('CraftBukkit');
});
run('No server preference', 'heedless-horticulture-server-edition', () => {
  slide('1.20.6'); ready('Paper');
  slide('1.21.1'); prompt();
  slide('26.3'); ready('Paper');
});
run('Standalone artwork needs no loader', 'useful-stuff-server-resources', () => {
  slide('1.21'); assert(id('loader').disabled); ready('');
});
w.close();
console.log(JSON.stringify({cases, downloads, pairs, prompts, opened, errors, failures}));
if (failures.length || errors.length || opened) process.exitCode = 1;
