// Exercise the real picker on pasted release names, file IDs and shared CurseForge links.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const script = read('assets/filter.js');
const { projects } = JSON.parse(read('catalog.json'));
const files = new Map(projects.flatMap(p => p.files.map(f => [f.id, f])));
const stats = { titles: 0, multiVersion: 0, checks: 0, shared: 0, downloads: 0 };
const normalized = s => s.trim().toLowerCase().replace(/\s+/g, ' ');
const sorted = ids => [...ids].sort((a,b) => a-b);

function open(route = '', search = '', fixture) {
  const url = 'https://mcmods.esmp.app/' + route + search;
  const { window: w } = new JSDOM(read(route + 'index.html'), { url, runScripts: 'outside-only' });
  const doc = w.document;
  fixture?.(doc);
  w.eval(script);
  const form = doc.querySelector('[data-filters]');
  function check(query, expected, filters = {}) {
    if (query !== null) {
      for (const field of form.querySelectorAll('[name]')) {
        const value = field.name === 'q' ? query : filters[field.name] || '';
        field.value = value;
        assert.equal(field.value, value, field.name + ' ' + value);
      }
      form.dispatchEvent(new w.Event('input', { bubbles: true }));
      assert.equal(new URLSearchParams(w.location.search).get('q'), query);
    } else stats.shared++;
    const visible = [...doc.querySelectorAll('[data-file-match], [data-record], [data-pack-match]')]
      .filter(node => !node.closest('[hidden]'));
    const ids = visible.map(row => {
      const id = Number(row.dataset.fileMatch || row.dataset.id || row.id.replace('file-', ''));
      const button = row.querySelector('a.button[href*="/download/"]');
      assert(files.has(id) && button && !button.closest('[hidden]'), route + ' ' + query);
      assert.equal(button.href, files.get(id).downloadUrl);
      stats.downloads++;
      return id;
    });
    assert.deepEqual(sorted(ids), sorted(expected), route + w.location.search);
    assert.equal(doc.querySelector('[data-empty]').hidden, expected.length > 0);
    stats.checks++;
    return w.location.search;
  }
  return { check, doc, close: () => w.close() };
}

const byTitle = new Map();
for (const file of files.values()) {
  const key = normalized(file.name);
  if (!byTitle.has(key)) byTitle.set(key, []);
  byTitle.get(key).push(file.id);
}
const home = open();
for (const file of files.values()) {
  home.check(file.name, byTitle.get(normalized(file.name)));
  stats.titles++;
  if (file.gameVersions.length > 1) stats.multiVersion++;
}
for (const id of [9747630, 9751698, 9751706, 9751708, 9979366]) {
  const pack = home.doc.querySelector('[data-pack-match][data-id="' + id + '"]');
  for (const q of new Set([files.get(id).name, pack.querySelector('h3').textContent])) {
    home.check(q, [id], { kind: 'Resource pack' });
    assert(!pack.closest('[hidden]'), 'Keep the artwork result and its installation links for ' + q);
    home.check(q, [], { loader: 'Fabric' });
  }
}
const hud = files.get(9979632);
const paper = files.get(10227148);
const mod = files.get(10231014);
const source = files.get(10227150);
const boss = open('projects/cinder-tyrant/');
const server = open('projects/cinder-tyrant-server-edition/');
const pluginList = open('server-plugins/');
const packs = open('resource-packs/');
for (const [view, file, loader] of [
  [home, mod, 'Fabric'], [boss, mod, 'Fabric'], [home, paper, 'Paper'],
  [server, paper, 'Paper'], [pluginList, paper, 'Paper'], [server, hud, 'Fabric'],
  [home, hud, 'Fabric'], [server, source, 'Paper'], [home, source, 'Paper']
]) {
  const game = '1.21.8';
  const id = '#' + file.id;
  const other = loader === 'Paper' ? 'Spigot' : 'Forge';
  view.check(file.name.toUpperCase().replace(/ /g, '  '), [file.id]);
  view.check(file.name, [file.id], { game, loader });
  view.check(file.name, [], { game: '1.21.1' });
  view.check(id, [file.id], { game, loader });
  view.check(file.id + ' ' + loader, [file.id]);
  for (const key of [id, file.pageUrl + '?from=share#files', file.downloadUrl, file.filename]) {
    view.check(key + ' ' + loader + ' ' + game, [file.id]);
    view.check('Download Minecraft ' + game + ' ' + loader + ' ' + key, [file.id]);
    view.check(key + ' ' + other + ' ' + game, []);
    view.check(key + ' ' + loader + ' ' + game, [], { game: '1.21.1' });
    view.check(key + ' ' + loader + ' 1.21.8 1.21.9', []);
  }
  view.check(file.pageUrl.replace(/\/[^/]+\/files\//, '/unrelated-project/files/') + ' ' + loader, []);
  view.check(file.downloadUrl.replace('www.curseforge.com', 'other.example') + ' ' + loader, []);
}
home.check(hud.name, [hud.id], { kind: 'Mod' });
home.check(hud.name, [hud.id], { kind: 'Server plugin' });
home.check(hud.name, [], { kind: 'Resource pack' });
home.check(hud.name, [], { loader: 'Paper' });
home.check(paper.name, [], { loader: 'Fabric' });
home.check(source.name, [], { loader: 'Spigot' });
home.check('#9578508 1.2.1', [9578508]);
home.check('#9578508 1.2.2', []);
home.check('Cinder Tyrant Server 1.21.7 and 1.21.8 on Paper', []);
home.check('Cinder Tyrant Fabric 1.21.8 Paper', []);
home.check('Cinder Tyrant Fabric 1.21.8 1.21.7', []);
server.check(source.name, [], { role: 'Primary' });
server.check(hud.name, [], { role: 'Source' });
packs.check(files.get(9979366).name, [9979366]);
for (const [view, route, q, id] of [
  [home, '', hud.name, hud.id],
  [server, 'projects/cinder-tyrant-server-edition/', paper.pageUrl + ' Paper 1.21.8', paper.id],
  [boss, 'projects/cinder-tyrant/', '#10231014 Fabric 1.21.8', mod.id]
]) {
  const reopened = open(route, view.check(q, [id]));
  reopened.check(null, [id]);
  reopened.close();
}
for (const page of [home, server, boss, pluginList, packs]) page.close();

// Two uploads may eventually share a title. Do not silently drop one.
const duplicate = open('', '', doc => {
  const scriptNode = doc.querySelector('[data-file-index]');
  const data = JSON.parse(scriptNode.textContent);
  const next = data.projects.flatMap(p => p.files).find(file => file[0] === 10227676);
  next[5] = paper.name;
  scriptNode.textContent = JSON.stringify(data);
});
duplicate.check(paper.name, [paper.id, 10227676]);
duplicate.check(paper.name, [paper.id], { game: '1.21.8' });
duplicate.check(paper.name, [10227676], { game: '1.21.9' });
duplicate.close();
console.log(JSON.stringify(stats));
