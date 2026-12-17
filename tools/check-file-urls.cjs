// Check searches on the actual generated file pages. No remote links are opened.
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const root = process.argv[2] || path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const code = read('assets/filter.js');
const {projects} = JSON.parse(read('catalog.json'));
const all = new Map(projects.flatMap(p => p.files.map(f => [f.id,f])));
const visited = new Set();
const report = {files:0, references:0, pages:0, checked:0, invalid:0, boss:0};
for (const route of [...projects.map(p => 'projects/' + p.slug), 'server-plugins','resource-packs']) {
  const page = new JSDOM(read(route+'/index.html'),{url:'https://mcmods.esmp.app/'+route+'/',runScripts:'outside-only'});
  const w = page.window, doc = w.document;
  const errors = [];
  w.addEventListener('error', e => errors.push(e.message));
  w.eval(code);
  const form = doc.querySelector('[data-filters]');
  const rows = [...doc.querySelectorAll('[data-record]')];
  const shown = () => rows.filter(r => !r.hidden).map(r => Number(r.id.slice(5)));
  const search = query => {
    form.elements.q.value=query;
    form.dispatchEvent(new w.Event('input',{bubbles:true}));
    assert.deepEqual(errors,[]);
    const hits = shown();
    assert.equal(doc.querySelector('[data-empty]').hidden, hits.length>0,route+' '+query);
    return hits;
  };
  report.pages++;
  for (const [i,row] of rows.entries()) {
    const id = Number(row.id.slice(5)), file = all.get(id);
    assert(file);
    visited.add(id);
    report.references++;
    for (const value of [file.pageUrl, file.downloadUrl+'/?source=directory#details']) {
      assert.deepEqual(search(value),[id],route+' '+value);
      assert.equal(row.querySelector('a.button').href,file.downloadUrl);
      report.checked++;
    }
    if (i!==0) continue;
    for (const value of ['#'+id, String(id),file.pageUrl.replace('https://www.','http://').toUpperCase()+'#info']) {
      assert.deepEqual(search(value),[id]);
      report.checked++;
    }
    if (form.elements.game) {
      const wrong=[...form.elements.game.options].find(o => o.value && !row.dataset.game.split('|').includes(o.value));
      if (wrong) {
        form.elements.game.value=wrong.value;
        assert.deepEqual(search(file.pageUrl),[]);
        form.elements.game.value='';
        assert.deepEqual(search(file.pageUrl),[id]);
      }
    }
    for (const url of [file.pageUrl.replace('www.curseforge.com','www.curseforge.com.example.org'),
      file.pageUrl.replace('www.curseforge.com','wrong@www.curseforge.com'),
      file.downloadUrl.replace('/minecraft/', '/minecraft/wrong/'), file.pageUrl+'/other',
      file.downloadUrl.replace(/\/[^/]+\/download\//,'/some-other-project/download/'),
      file.pageUrl.replace('/files/','/files/dependency/'), 'https://www.curseforge.com/download/'+id]) {
      assert.deepEqual(search(url),[],url);
      report.invalid++;
    }
  }
  if (route==='projects/cinder-tyrant' || route==='projects/cinder-tyrant-server-edition' || route==='server-plugins') {
    const plugin=route!=='projects/cinder-tyrant';
    const id=plugin?10018380:9964750;
    for (const term of ['boss','Cinder Tyrant boss']) {
      const matched=search(term+(plugin?' Paper':' Fabric')+' 1.21.1');
      assert(matched.includes(id),route+' '+term);
      // A server artwork pack already has "boss" in its published name. Keep that literal match.
      assert(matched.every(n => /Cinder Tyrant/i.test(all.get(n).name) &&
        (all.get(n).role==='Primary' || /boss/i.test(all.get(n).name))));
      report.boss++;
    }
  }
  assert.equal(search('').length,rows.length);
  w.close();
}
assert.deepEqual(visited,new Set(all.keys()));
report.files=visited.size;
console.log(JSON.stringify(report));
