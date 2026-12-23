// Run with node tools/check-companions.cjs after building the Downloads pages.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const code = read('assets/filter.js');
const base = 'https://mcmods.esmp.app';
const wiki = 'https://wiki.mcmods.esmp.app/mods/';
const tools = 'useful-stuff-server-tools';
const resources = 'useful-stuff-server-resources';
const cinder = 'cinder-tyrant-server-edition';
const projectPath = slug => '/projects/' + slug + '/';
const all = (node, selector) => [...node.querySelectorAll(selector)];
const visible = (node, selector) => all(node, selector).filter(link => !link.closest('[hidden]'));
const pages = [];
function open(route) {
  const url = new URL(route, base);
  const dom = new JSDOM(read(url.pathname + 'index.html'), {url: url.href, runScripts: 'outside-only'});
  const w = dom.window, d = w.document;
  const original = new Map(all(d, 'a[href]').map(link => [link, link.href]));
  w.eval(code);
  const form = d.querySelector('[data-filters]');
  assert(!form.hidden);
  function choose(game = '', loader = '', q = '', kind = '') {
    for (const [field, value] of Object.entries({game, loader, q, kind})) {
      const control = form.elements.namedItem(field);
      if (!control && !value) continue;
      control.value = value;
      assert.equal(control.value, value, route + ' ' + field);
    }
    form.dispatchEvent(new w.Event('input', {bubbles: true}));
  }
  function file(id) {
    const row = d.getElementById('file-' + id);
    assert.ok(row && !row.hidden, route + ' #' + id + ' ' + w.location.search);
    return row;
  }
  const page = {w, d, form, original, choose, file};
  pages.push(page);
  return page;
}

const packed = open('/resource-packs/');
const plugins = open('/server-plugins/');
const {plans, projects, jars, packs} = JSON.parse(plugins.d.querySelector('[data-server-data]').textContent);
const project = new Map([...Object.values(projects).map(p => p.slug), resources].map(slug => [slug, open(projectPath(slug))]));
const header = page => page.d.querySelector('.project-head a[href^="' + wiki + '"]');
let setups = 0, routes = 0, chapters = 0;
const visited = new Set();

function checkGuide(page, slug, game, loader) {
  const platform = loader === 'Bukkit' ? 'CraftBukkit' : loader;
  const selection = '?mc=' + game + '&loader=' + platform;
  assert.equal(header(page).href, wiki + slug + '/' + selection);
  visited.add(slug);
  for (const link of visible(page.d, '[data-record] a[href^="' + wiki + '"]')) {
    const original = new URL(page.original.get(link));
    assert.equal(link.hash, original.hash);
    assert.equal(link.pathname, original.pathname);
    if ((original.searchParams.has('mc') && original.searchParams.get('mc') !== game) ||
        original.searchParams.has('loader') ||
        (original.hash.startsWith('#install-on-minecraft-') && !original.hash.endsWith('-' + game.replaceAll('.', '-')))) {
      assert.equal(link.href, original.href);
    } else {
      const expected = new URL(original);
      expected.searchParams.set('mc', game);
      expected.searchParams.set('loader', platform);
      if (original.searchParams.has('ctFile')) {
        const card = link.closest('[data-record]');
        assert.equal(card.id, 'file-' + original.searchParams.get('ctFile'));
        assert.equal(original.hash, '#check-your-pack');
      }
      assert.equal(link.href, expected.href, original.href);
      visited.add(link.pathname.split('/')[2]);
      chapters++;
    }
  }
}

function checkLinks(page, from, slug, game, loader, expectedId) {
  const links = visible(page.file(from), '[data-companion] a[href^="/projects/"]');
  assert.equal(links.length, 1, page.w.location.href + ' #' + from);
  for (const link of links) {
    const original = new URL(page.original.get(link));
    assert.match(original.hash, /^#file-\d+$/);
    assert.equal(original.hash, '#file-' + expectedId);
    assert.equal(link.href, base + projectPath(slug) + '?game=' + game + '&loader=' + loader + original.hash);
    const target = project.get(slug).file(original.hash.slice(6));
    assert.equal(target.querySelector('a.button').href, (packs[expectedId] || jars[expectedId]).url);
    routes++;
  }
}

// Reused Cinder packs must lead back to the current JAR for each game and server.
for (const {game, server, picks} of plans) {
  packed.choose(game, server);
  plugins.choose(game, server);
  for (const {jar, pack} of picks) {
    const slug = projects[jars[jar].project].slug;
    const plugin = project.get(slug);
    plugin.choose(game, server);
    assert.equal(plugin.file(jar).querySelector('a.button').href, jars[jar].url);
    checkGuide(plugin, slug, game, server);
    for (const page of [plugin, plugins]) {
      const links = visible(page.file(jar), '[data-companion]:not([data-source]) a[href^="https://www.curseforge.com/"]');
      assert.deepEqual(links.map(a => a.href), [packs[pack].url], jar + ' ' + game + ' ' + server);
    }
    const art = slug === tools ? project.get(resources) : plugin;
    if (slug === tools) {
      art.choose(game, server);
      checkGuide(art, resources, game, server);
      checkLinks(plugin, jar, resources, game, server, pack);
      checkLinks(plugins, jar, resources, game, server, pack);
    }
    for (const page of [packed, art]) {
      checkLinks(page, pack, slug, game, server, jar);
    }
    setups++;
  }
}
assert.equal(setups, 74);
assert.equal(visited.size, 5);
const paper = '?game=1.20.4&loader=Paper';
const linkFrom = (page, id) => visible(page.file(id), '[data-companion] a[href^="/projects/"]')[0];
const source = open(projectPath(resources) + '?role=Primary&q=%2310021138&game=1.20.4&loader=Paper#file-10021138');
const next = linkFrom(source, 10021138);
assert.equal(next.href, base + projectPath(tools) + paper + '#file-10020665');
const back = linkFrom(open(next.href), 10020665);
assert.equal(back.href, base + projectPath(resources) + paper + '#file-10021138');
open(back.href).file(10021138);
source.choose('', '', 'paper mc1.20.4');
assert.equal(next.search, paper);
source.choose('1.20.4');
assert.equal(next.search, '?game=1.20.4');
assert.equal(header(source).search, '?mc=1.20.4');
source.choose('', 'Paper');
assert.equal(next.search, '?loader=Paper');
assert.equal(header(source).search, '');
source.choose('1.20.4', 'Spigot');
assert.equal(header(source).search, '');
assert.equal(next.search, '');
source.choose('1.20.4', 'Paper', 'Spigot');
assert.equal(header(source).search, '');
assert.equal(visible(source.d, '[data-companion] a').length, 0);
const hud = project.get(cinder);
hud.choose('1.21.11', 'Fabric');
assert.equal(header(hud).search, '');
for (const link of visible(hud.d, '[data-record] a[href^="' + wiki + '"]')) {
  assert.equal(link.href, hud.original.get(link));
}
const home = open('/');
home.choose('1.20.4', 'Paper', '#10021138');
assert.equal(home.d.querySelector('[data-file-match] a').href, back.href);
home.choose('1.20.4', 'Paper', '', 'Resource pack');
const pack = visible(home.d, '[data-pack-match][data-id="10021138"] a')[0];
assert.equal(pack.href, base + '/resource-packs/' + paper + '#file-10021138');
home.choose('1.20.1', 'Forge', '#9972876');
const shared = home.d.querySelector('[data-file-match] a');
assert.equal(shared.pathname, '/projects/cinder-tyrant/');
assert.equal(shared.search, '?game=1.20.1&loader=Forge');
assert.equal(shared.hash, '#file-9972876');
const mod = open('/projects/cinder-tyrant/');
mod.choose('1.21.6', 'Fabric');
assert.equal(header(mod).search, '?mc=1.21.6&loader=Fabric');
mod.choose('1.20.1', 'Forge');
assert.equal(header(mod).search, '?mc=1.20.1&loader=Forge');
mod.choose('1.20.1', 'Forge', 'Fabric');
assert.equal(header(mod).search, '');
mod.choose('', '', 'Forge 1.20.1');
assert.equal(header(mod).search, '?mc=1.20.1&loader=Forge');
mod.choose();
assert.equal(header(mod).search, '');

async function reset() {
  source.choose('1.20.4', 'Paper');
  source.form.reset();
  await new Promise(resolve => source.w.setTimeout(resolve, 5));
  assert.equal(next.href, source.original.get(next));
  assert.equal(header(source).href, source.original.get(header(source)));
  assert.equal(source.w.location.hash, '#file-10021138');
  for (const page of pages) {
    if (page !== home) {
      page.choose();
      for (const [link, href] of page.original) {
        if (link.closest('[data-companion]') || href.startsWith(wiki) || href.startsWith('https://www.curseforge.com/')) {
          assert.equal(link.href, href);
        }
      }
    }
    page.w.close();
  }
  console.log(JSON.stringify({setups, routes, chapters, guides: visited.size, roundTrip: [10021138, 10020665, 10021138]}));
}
reset().catch(error => { console.error(error); process.exitCode = 1; });
