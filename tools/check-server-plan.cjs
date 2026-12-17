'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM, VirtualConsole} = require('jsdom');

const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const html = read('server-plugins/index.html');
const filter = read('assets/filter.js'), script = read('assets/server-plan.js');
const base = 'https://mcmods.esmp.app/server-plugins/';
const projects = JSON.parse(read('catalog.json')).projects;
const files = new Map(projects.flatMap(p => p.files.map(f => [f.id, f])));
const jars = projects.filter(p => p.kind === 'Server plugin').flatMap(p =>
  p.files.filter(f => f.role === 'Primary' && f.filename.endsWith('.jar')).map(f => ({p, f})));
const all = (root, selector) => [...root.querySelectorAll(selector)];
const visible = (root, selector) => all(root, selector).filter(el => !el.closest('[hidden]'));
const sorted = items => [...items].sort();
const urlFor = (game, loader, extra = {}) => '?' + new URLSearchParams({game, loader, ...extra}) + '#setup';
const errors = [];

function visit(query, clipboard) {
  const console = new VirtualConsole().on('jsdomError', error => errors.push(error));
  const {window: w} = new JSDOM(html, {url: base + query, runScripts: 'outside-only', virtualConsole: console});
  const d = w.document, form = d.querySelector('[data-filters]'), panel = d.querySelector('[data-server-plan]');
  assert.ok(d.getElementById('setup') && panel && form);
  if (clipboard) Object.defineProperty(w.navigator, 'clipboard', {value: clipboard});
  w.fetch = w.open = () => errors.push('Unexpected network request or new window');
  d.addEventListener('click', event => {
    if (event.target.closest('a')) {
      event.preventDefault();
      errors.push('Unexpected link click');
    }
  });
  w.eval(filter);
  w.eval(script);
  function set(name, value) {
    const field = form.elements.namedItem(name);
    field.value = value;
    assert.equal(field.value, value);
    field.dispatchEvent(new w.Event(name === 'q' ? 'input' : 'change', {bubbles: true}));
  }
  const picks = () => visible(panel, '[data-pick]:checked').map(node => node.value);
  const old = () => sorted(visible(d, '[data-record]').map(r => Number(r.id.slice(5))));
  return {w, d, form, panel, set, picks, old};
}

// Use the public file cards and the catalog independently of the picker data.
const view = visit('#setup');
const cards = all(view.d, '[data-record]');
assert.equal(cards.length, jars.length);
assert.deepEqual(view.old(), sorted(jars.map(({f}) => f.id)));
const releases = new Map();
for (const {p, f} of jars) {
  const card = view.d.getElementById('file-' + f.id);
  assert.equal(card.querySelector('a.button').href, f.downloadUrl);
  const pairs = card.dataset.pairs?.split('|') ?? card.dataset.game.split('|').flatMap(game =>
    card.dataset.loader.split('|').map(loader => game + '~' + loader));
  const platforms = f.testedPlatforms ?? f.gameVersions.flatMap(g => f.loaders.map(l => [g, l]));
  assert.deepEqual(sorted(pairs), sorted(platforms.map(pair => pair.join('~'))));
  for (const pair of pairs) {
    if (!releases.has(pair)) releases.set(pair, []);
    releases.get(pair).push({p, f, card});
  }
}

function latest(game, loader) {
  const matches = releases.get(game + '~' + loader) ?? [];
  const top = new Map();
  for (const entry of matches) {
    const {p, f} = entry;
    if (f.channel !== 'Release') continue;
    const prev = top.get(p.slug)?.f;
    if (!prev || Date.parse(f.date) > Date.parse(prev.date)) top.set(p.slug, entry);
  }
  return top;
}

// Two Paper 0.0.5 builds reuse earlier artwork without listing it on the file card.
const extraArt = new Map([[10018380, 9747796], [10018358, 9747630]]);
function artwork({f, card}, pair) {
  const links = all(card, '[data-companion]').filter(el => el.dataset.companion.split('|').includes(pair))
    .flatMap(el => all(el, 'a')).filter(a => /optional artwork/i.test(a.textContent));
  assert.ok(links.length <= 1);
  const pack = files.get(links.length ? Number(links[0].href.split('/').pop()) : extraArt.get(f.id));
  assert.ok(pack?.filename.endsWith('.zip') && pack.gameVersions.includes(pair.split('~')[0]), f.id);
  return pack;
}

function noPlan({panel}) {
  assert.equal(visible(panel, '[data-plugin], [data-art]').length, 0);
  assert.ok(!visible(panel, '[data-copy-plan]:enabled').length);
  assert.ok(!visible(panel, '[data-plan-link]').some(el => el.value));
}

function check(v, game, loader, slugs = [...latest(game, loader).keys()]) {
  const {panel, picks} = v, pair = game + '~' + loader;
  const expected = latest(game, loader);
  assert.deepEqual(sorted(picks()), sorted(slugs), pair);
  const rows = visible(panel, '[data-jar]');
  if (expected.size) {
    const runtime = visible(panel, '[data-java]')[0]?.textContent;
    for (const {f} of expected.values()) {
      // The early Heedless and Useful Stuff listings omit server runtime tags.
      const legacy = game.startsWith('26.') ? 'Java 25' : game === '1.21.1' ? 'Java 21' : 'Java 17';
      assert.equal(runtime, f.java[0] || legacy, pair);
    }
  }
  assert.deepEqual(sorted(rows.map(r => +r.dataset.jar)), sorted([...expected.values()].map(({f}) => f.id)), pair);
  for (const row of rows) {
    const pick = row.querySelector('input[type="checkbox"][data-pick]');
    assert.ok(pick.labels.length || pick.getAttribute('aria-label') || pick.getAttribute('aria-labelledby'));
    const entry = expected.get(pick.value);
    assert.equal(entry.f.id, +row.dataset.jar);
    if (!pick.checked) {
      assert.equal(visible(row, '[data-plugin], [data-art]').length, 0);
      continue;
    }
    assert.deepEqual(visible(row, 'a[data-plugin]').map(a => a.href), [entry.f.downloadUrl]);
    assert.deepEqual(visible(row, 'a[data-art]').map(a => a.href), [artwork(entry, pair).downloadUrl]);
    if (entry.f.serverBuildsByGame && loader === 'Paper') {
      const expectedAlpha = entry.f.serverBuildsByGame[game].paperChannel === 'alpha';
      assert.equal(/\balpha\b/i.test(row.textContent), expectedAlpha, pair);
    }
    const guide = visible(row, 'a[data-guide]')[0];
    assert.ok(guide?.href.startsWith(entry.p.wikiUrl));
    const query = new URL(guide.href).searchParams;
    assert.equal(query.get('mc'), game);
    const wikiLoader = game === '26.1.2' && loader === 'Bukkit' ? 'CraftBukkit' : loader;
    assert.equal(query.get('loader'), wikiLoader);
    if (entry.f.id === 9740555) assert.match(row.textContent, /CraftBukkit 26\.1\.2/);
    if (entry.f.filename.includes('tyrant-server-0.0.5-')) assert.match(row.textContent, /respawn/i);
    if ([9977317, 9974886].includes(entry.f.id)) assert.match(row.textContent, /campfires/i);
  }
  if (!slugs.length) return noPlan(v);
  const field = panel.querySelector('[data-plan-link]');
  assert.ok(field.readOnly && visible(panel, '[data-copy-plan]:enabled').length === 1);
  const ids = rows.filter(r => r.querySelector('input').checked).map(r => +r.dataset.jar);
  const art = ids.map(id => artwork([...expected.values()].find(e => e.f.id === id), pair).id);
  const checkLink = visible(panel, 'a[data-check]')[0];
  const combineLink = visible(panel, 'a[data-combine]')[0];
  assert.equal(Boolean(combineLink), ids.length > 1, pair);
  const checklist = panel.querySelector('[data-plan-list]').value;
  assert.ok(checklist.includes(checkLink.href) && checklist.includes(field.value), pair);
  for (const [anchor, link] of [['server-files', checkLink], ['combine-packs', combineLink]]) {
    if (!link) continue;
    const dest = new URL(link.href);
    assert.equal(dest.hash, '#' + anchor);
    assert.equal(dest.searchParams.get('mc'), game);
    assert.equal(dest.searchParams.get('loader'), loader === 'Bukkit' ? 'CraftBukkit' : loader);
    assert.equal(dest.searchParams.get('jars'), ids.join(','));
    assert.equal(dest.searchParams.get('art'), art.join(','));
    assert.ok(checklist.includes(link.href));
  }
  for (const id of [...ids, ...art]) {
    const file = files.get(id);
    assert.ok(checklist.includes(file.downloadUrl) && checklist.includes(file.filename));
  }
  assert.equal(checklist.includes('golden apples'), slugs.includes('heedless-horticulture-server-edition') &&
    slugs.includes('useful-stuff-server-tools'));
  assert.equal(checklist.includes('boss model'), slugs.includes('cinder-tyrant-server-edition'));
  if (loader !== 'Paper') assert.ok(!checklist.includes('an alpha build'));
  const u = new URL(field.value);
  assert.equal(u.origin + u.pathname, base);
  assert.equal(u.hash, '#setup');
  assert.deepEqual(sorted(u.searchParams.keys()), ['game', 'loader', 'plugins']);
  assert.equal(u.searchParams.get('game'), game);
  assert.equal(u.searchParams.get('loader'), loader);
  assert.deepEqual(sorted(u.searchParams.get('plugins').split(',')), sorted(slugs));
  return u.search + u.hash;
}

async function run() {
  const {form, set, old} = view;
  noPlan(view);
  const options = name => [...form.elements.namedItem(name).options].map(o => o.value).filter(Boolean);
  const games = options('game'), loaders = options('loader');
  let pairs = 0, downloads = 0;
  for (const loader of loaders) {
    set('loader', loader);
    for (const game of games) {
      set('game', game);
      const matching = releases.get(game + '~' + loader) || [];
      assert.deepEqual(old(), sorted(matching.map(({f}) => f.id)));
      check(view, game, loader);
      if (matching.length) pairs++;
      downloads += latest(game, loader).size;
    }
  }
  assert.equal(pairs, releases.size);
  assert.ok(downloads);
  set('game', '1.21.1');
  set('loader', 'Paper');
  set('q', '#9747781');
  assert.deepEqual(old(), [9747781]);
  noPlan(view);
  set('q', '');
  check(view, '1.21.1', 'Paper');
  form.reset();
  await new Promise(resolve => setTimeout(resolve, 10));
  noPlan(view);
  assert.equal(old().length, jars.length);
  view.w.close();

  const game = '1.21.1', loader = 'Paper', slugs = [...latest(game, loader).keys()];
  assert.equal(slugs.length, 3);
  const writes = [];
  const share = visit(urlFor(game, loader, {ref: 'private'}), {writeText: async url => writes.push(url)});
  check(share, game, loader);
  const toggle = slug => share.panel.querySelector('[data-pick][value="' + slug + '"]').click();
  for (let mask = 0; mask < 2 ** slugs.length; mask++) {
    const wanted = slugs.filter((slug, i) => mask & (1 << i));
    for (const slug of slugs) if (share.picks().includes(slug) !== wanted.includes(slug)) toggle(slug);
    const link = check(share, game, loader, wanted);
    if (!link) continue;
    share.panel.querySelector('[data-copy-plan]').click();
    await Promise.resolve();
    assert.deepEqual(writes.splice(0), [base + link]);
    const restored = visit(link);
    assert.equal(check(restored, game, loader, wanted), link);
    restored.panel.querySelector('[data-copy-plan]').click();
    await Promise.resolve();
    const field = restored.panel.querySelector('[data-plan-link]');
    assert.equal(field.value, base + link);
    assert.equal(restored.d.activeElement, field);
    assert.deepEqual([field.selectionStart, field.selectionEnd], [0, field.value.length]);
    restored.w.close();
  }
  share.w.close();

  for (const query of ['?game=1.21.1', '?loader=Paper', urlFor('26.1.2', 'CraftBukkit'),
      urlFor('1.21.2', 'Paper'), urlFor(game, 'Forge'), urlFor(game, loader, {q: 'cinder'}),
      urlFor('26.3', 'Paper', {plugins: 'cinder-tyrant-server-edition'}),
      urlFor(game, loader, {plugins: slugs[0] + ',unlisted'}),
      '?game=1.21.1&loader=Paper&plugins=' + slugs[0] + '&plugins=' + slugs[1],
      urlFor(game, loader, {plugins: '__proto__,constructor,<img id=unsafe>'})]) {
    const invalid = visit(query);
    noPlan(invalid);
    assert.equal(invalid.d.getElementById('unsafe'), null);
    if (query.includes('plugins=')) {
      assert.match(invalid.panel.querySelector('[data-plan-status]').textContent, /unavailable/i);
    }
    if (query.includes('CraftBukkit')) {
      const shortcut = invalid.panel.querySelector('[data-choices] a');
      assert.equal(shortcut.href, base + urlFor('26.1.2', 'Bukkit'));
    }
    invalid.w.close();
  }
  // A slow clipboard write must never confirm copying a different set of plugins.
  let finish;
  const slow = visit(urlFor(game, loader), {writeText: () => new Promise(resolve => { finish = resolve; })});
  const result = () => slow.panel.querySelector('[data-copy-result]').textContent;
  slow.panel.querySelector('[data-copy-plan]').click();
  slow.panel.querySelector('[data-pick]').click();
  const next = result();
  finish();
  await Promise.resolve();
  assert.equal(result(), next);
  const subset = slow.picks();
  assert.equal(subset.length, 2);
  const before = check(slow, game, loader, subset);
  slow.set('q', '#9747781');
  noPlan(slow);
  slow.set('q', '');
  assert.equal(check(slow, game, loader, subset), before);
  slow.set('q', 'Heedless');
  slow.panel.querySelector('[data-choices] button').click();
  assert.equal(slow.form.elements.namedItem('q').value, '');
  assert.equal(slow.d.activeElement, slow.panel.querySelector('[data-pick]'));
  assert.equal(check(slow, game, loader, subset), before);
  slow.set('q', 'Heedless');
  slow.set('loader', 'Spigot');
  slow.set('q', '');
  check(slow, game, 'Spigot');
  slow.w.close();

  assert.deepEqual(errors, []);
  console.log('Server picker passed for ' + pairs + ' supported and ' + (games.length * loaders.length - pairs) +
    ' unsupported pairs, ' + downloads + ' recommendations with artwork, all 8 Paper 1.21.1 selections, search and reset.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
