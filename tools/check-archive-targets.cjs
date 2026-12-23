// Check the static download cards before client-side filtering changes the page.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const read = n => fs.readFileSync(path.resolve(__dirname, '..', n), 'utf8');
const targets = JSON.parse(read('tools/archive-targets.json'));
const releases = JSON.parse(read('tools/release-digests.json'));
const projects = JSON.parse(read('catalog.json')).projects;
const listed = JSON.parse(read('tools/collection-builds.json')).builds;
const counts = {playable: 0, projectTargets: 0, pluginTargets: 0, complete: 0, current: 0, earlier: 0, startupWarnings: 0};
const checked = new Set();
const workshop = projects.find(p => p.id === 1700306);
function cards(route, verify) {
  const {window} = new JSDOM(read(route + '/index.html'));
  try {
    const doc = window.document;
    verify(id => {
      const row = doc.getElementById('file-' + id);
      assert(row && row.hasAttribute('data-record'), route + ' #' + id);
      return row;
    }, doc);
  } finally { window.close(); }
}
function verifyTarget(row, file, project) {
  const id = file.id;
  const target = targets[id];
  const hints = row.querySelectorAll('[data-archive-target]');
  assert.equal(hints.length, target ? 1 : 0, '#' + id);
  if (!target) return;
  assert.equal(file.role, 'Primary');
  assert.equal(releases[id], target.sha256);
  const el = hints[0];
  assert.equal(el.dataset.archiveTarget, String(id));
  assert(!el.closest('details,[hidden]'));
  assert(row.querySelector('a.button[href="' + file.downloadUrl + '"]'));
  if (project.id === 1700306) {
    assert.equal(el.textContent, 'Compiled for Java 25 · NeoForge 26.3.0.118+ (below 26.4)');
  } else if (project.id === 1699936) {
    assert.equal(el.textContent, 'File declares Minecraft 26.3-alpha.6 (Snapshot 6) · Java 25+ · Fabric Loader 0.19.3+');
    const warning = row.querySelector('[data-ideas-startup="' + id + '"]');
    assert(warning && warning.querySelector('a[href$="#file-9858587"]'));
    assert(warning.compareDocumentPosition(el) & 4);
    counts.startupWarnings++;
  } else if (project.id === 1699926) {
    assert.equal(el.textContent, 'Compiled for Java 17 · Fabric Loader 0.14.21+');
  } else if (project.id === 1822031) {
    assert.equal(el.textContent, 'Server Java 17 for 1.20.1, 1.20.2, 1.20.4 · Server Java 21 for 1.21.1 · Server Java 25 for 26.3');
  } else if (project.id === 1822067) {
    assert.equal(el.textContent, 'Server Java 25 for 26.1.2');
  } else {
    assert.equal(project.id, 1823067);
    const java = ['1.20.6', '1.21.1'].includes(file.gameVersions[0]) ? 21 : 17;
    assert.equal(el.textContent, 'Compiled for Java ' + java + ' · Check your server’s Java requirements too.');
  }
}
for (const project of projects) {
  cards('projects/' + project.slug, get => {
    for (const file of project.files) {
      const row = get(file.id);
      verifyTarget(row, file, project);
      if (targets[file.id]) {
        checked.add(String(file.id));
        counts.projectTargets++;
      }
      // This legacy developer source archive uses the .jar extension and contains no classes.
      if (!file.filename.endsWith('.jar') || file.id === 8918329) continue;
      assert.match(row.textContent, /\bJava \d+/, 'Missing Java guidance on #' + file.id);
      counts.playable++;
    }
  });
}
assert.deepEqual([...checked].sort(), Object.keys(targets).sort());
cards('server-plugins', get => {
  for (const project of projects.filter(p => p.kind === 'Server plugin')) {
    for (const file of project.files.filter(f => f.role === 'Primary')) {
      const row = get(file.id);
      verifyTarget(row, file, project);
      assert.match(row.textContent, /\bJava \d+/);
      if (targets[file.id]) counts.pluginTargets++;
    }
  }
});
cards('collections', (get, doc) => {
  assert.equal(doc.querySelectorAll('li.file[data-record]').length, listed.length);
  for (const build of listed) {
    const file = workshop.files.find(f => f.id === build.id);
    assert.equal(file.edition, 'Complete');
    const row = get(build.id);
    const meta = row.querySelector('p.meta');
    assert.deepEqual(meta.textContent.split(' · '), [build.runtime, ...file.java, ...(build.library ? [build.library.label] : [])]);
    assert.match(meta.textContent, /\bJava (17|21|25)\b/);
    if (build.library) assert.equal(meta.querySelector('a').getAttribute('href'), build.library.url);
    assert.equal(row.querySelector('a.button').getAttribute('href'), file.downloadUrl);
    counts.complete++;
    counts[build.current === false ? 'earlier' : 'current']++;
  }
});
assert.equal(counts.projectTargets, 19);
assert.equal(counts.pluginTargets, 14);
assert.equal(counts.startupWarnings, 2);
assert(counts.earlier && counts.current);
console.log(JSON.stringify(counts));
