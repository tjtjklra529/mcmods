// Verify the real header, rows and filters on every regular project. No navigation or network.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM || 'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const scripts=new Map(['release-index','share-file','picker','filter'].map(k=>['/assets/'+k+'.js',read('assets/'+k+'.js')]));
const {projects}=JSON.parse(read('catalog.json'));
const errors=[], counts={projects:0,files:0,byRole:{},picker:0,pairs:0,rows:0,conflicts:0};
const base='https://mcmods.esmp.app';
for (const project of projects) {
  const route='/projects/'+project.slug+'/';
  const address=id=>'?q='+id+'#file-'+id;
  const first=project.files[0].id;
  const vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
  const {window:w}=new JSDOM(read(route.slice(1)+'index.html'),{
    url:base+route+address(first),runScripts:'outside-only',virtualConsole:vc});
  const d=w.document, $=s=>d.querySelector(s), id=k=>$('#pick-'+k), dialog=$('#download-picker');
  const data=JSON.parse($('#download-options').textContent)[project.slug];
  dialog.showModal=()=>{dialog.open=true;};
  dialog.close=()=>{dialog.open=false;};
  w.open=w.fetch=()=>assert.fail('Unexpected request');
  for(const tag of d.querySelectorAll('script[src]')){
    const src=scripts.get(new URL(tag.src).pathname);
    if(src) w.eval(src);
  }
  const button=$('.project-head .pick-open'), jump=$('.project-head .pick-result');
  function clean(){
    assert(!dialog.open);
    assert(!dialog.querySelector('#pick-details[href], #pick-one[href], #pick-server, .pick-files a[href]'));
    assert(id('both').hidden);
    id('both').click();
  }
  function visit(query,event='popstate'){
    w.history.replaceState({probe:1},'',route+query);
    w.dispatchEvent(new w.Event(event));
    clean();
    assert.equal(w.history.state.probe,1);
  }
  function exact(file,setup){
    const n=file.id;
    const row=d.getElementById('file-'+n);
    assert(!row.hidden,n);assert.equal(row.querySelector('a.button').href,file.downloadUrl);
    const choices=data.choices.filter(c=>c[3]===n && (!setup || c===setup));
    button.click();
    if(!choices.length){
      clean();
      assert(button.hidden && button.disabled && !jump.hidden,n);
      assert.equal(jump.getAttribute('href'),'#file-'+n);
      assert(jump.textContent.endsWith('#'+n));
      if(file.role!=='Primary')assert(jump.textContent.toLowerCase().includes(file.role.toLowerCase().replace(/^optional /,'')));
      return;
    }
    assert(dialog.open && !button.hidden && !button.disabled,n);
    assert(jump.hidden && !jump.hasAttribute('href'));
    assert(button.textContent.includes('#'+n));
    assert.equal(file.role,'Primary');
    assert.equal(Number(id('game').max)+1,new Set(choices.map(c=>c[0])).size,n);
    assert(choices.some(c=>c[0]===id('version').textContent && c[2]===id('edition').value));
    const options=choices.filter(c=>c[0]===id('version').textContent && c[2]===id('edition').value);
    assert.deepEqual([...id('loader').options].filter(o=>o.value || id('loader').disabled).map(o=>o.value).sort(),
      options.map(c=>c[1]).sort(),n);
    const match=options.find(c=>c[1]===id('loader').value);
    if(!match){
      assert(options.length>1 && !setup);
      assert(id('one').hidden && id('both').hidden && !id('details').hasAttribute('href'));
    }else{
      assert.equal(id('details').hash,'#file-'+n);
      const pack=match[4];
      if(pack){
        assert(!id('both').hidden && id('one').hidden);
        assert.deepEqual([...dialog.querySelectorAll('.pick-link a')].map(a=>a.href),
          [file.downloadUrl,data.files[pack].url]);
      }else{
        assert(id('both').hidden && !id('one').hidden);
        assert.equal(id('one').href,file.downloadUrl);
        if(id('server')) assert(file.serverPackIds.includes(Number(id('server').href.split('/').pop())));
      }
    }
  }
  function conflict(query){
    visit(query);button.click();clean();assert(button.disabled && jump.hidden && !jump.hasAttribute('href'));
    counts.conflicts++;
  }
  function reset(){
    visit('#files');button.click();
    assert(dialog.open && !button.disabled && !button.hidden && jump.hidden && !jump.hasAttribute('href'));
    assert.equal(button.textContent,'Download');
    assert.equal(Number(id('game').max)+1,new Set(data.choices.filter(c=>c[2]===id('edition').value &&
      !/(Snapshot|Pre-Release|Release Candidate)/.test(c[0])).map(c=>c[0])).size);
  }
  for(const file of project.files){
    if(file.id!==first) visit(address(file.id));
    exact(file);
    counts.files++;counts.byRole[file.role]=(counts.byRole[file.role]||0)+1;
    const options=data.choices.filter(c=>c[3]===file.id);
    if(options.length) counts.picker++; else counts.rows++;
    // Sharing a particular platform narrows a multi-game release to just that pair.
    for(const choice of options){
      const [game,loader,edition]=choice;
      if(options.length>1 || edition){
        const q=new URLSearchParams({q:file.id,game});
        if(loader)q.set('loader',loader);
        if(edition)q.set('edition',edition);
        visit('?'+q+'#file-'+file.id);
        exact(file,choice);
      }
      counts.pairs++;
    }
  }
  reset();
  conflict('?q='+first+'#file-'+project.files[1].id);
  conflict('?game=0.0.0#file-'+first);
  visit('#file-'+first,'hashchange');exact(project.files[0]);
  if(project.slug==='carry-quarry'){
    const file=n=>project.files.find(f=>f.id===n);
    for(const n of [9237631,9860923,10023649]){
      for(const q of ['#file-'+n,'?q='+file(n).filename,'?q='+encodeURIComponent(file(n).downloadUrl)]){
        visit(q);exact(file(n));
      }
    }
    visit('?game=1.20.1&loader=Fabric#file-9237631');exact(file(9237631));
    visit('?role=Source');assert.equal(jump.hash,'#files');assert(!jump.hidden && button.disabled);
    conflict('?role=Primary&q=10023649#file-10023649');
    conflict('?loader=Quilt&q=9860923#file-9860923');
    conflict('?channel=Beta&q=9860923#file-9860923');
    visit('?q=9860923');exact(file(9860923));
    const q=$('[name=q]');
    q.value='carry';q.dispatchEvent(new w.Event('input',{bubbles:true}));clean();
    button.click();assert(dialog.open && Number(id('game').max)>1);
    q.value='10023649';q.dispatchEvent(new w.Event('input',{bubbles:true}));clean();exact(file(10023649));
    q.value='';q.dispatchEvent(new w.Event('input',{bubbles:true}));clean();
    button.click();assert(dialog.open && Number(id('game').max)>1);
  }
  if(project.slug==='grand-workshop'){
    const file=project.files.find(f=>f.edition==='Core' && f.role==='Primary');
    conflict('?edition=Complete&q='+file.id+'#file-'+file.id);
  }
  reset();w.close();counts.projects++;
}
assert.deepEqual(errors,[]);
assert.deepEqual([counts.projects,counts.files,counts.pairs],[18,878,414]);
console.log(JSON.stringify(counts));
