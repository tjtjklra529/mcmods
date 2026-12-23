// Check recovery on the directory, project pages and aggregate file lists.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM, VirtualConsole}=require('jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const host='https://mcmods.esmp.app';
const script=['release-index','share-file','filter','server-plan'].map(k=>read('assets/'+k+'.js'));
const errors=[];
const consoleLog=new VirtualConsole().on('jsdomError',e=>errors.push(e.message));
const cat=JSON.parse(read('catalog.json')).projects;
const stats={pages:0,filters:0,choices:0,owners:0,history:0};
const pause=()=>new Promise(resolve=>setTimeout(resolve,30));
function load(route,request){
  const {window:w}=new JSDOM(read(route+'index.html'),{url:host+'/'+route+request,runScripts:'outside-only',virtualConsole:consoleLog});
  for (const js of route==='server-plugins/' ? script : script.slice(0,3))w.eval(js);
  const d=w.document, form=d.querySelector('[data-filters]');
  const rows=()=>[...d.querySelectorAll('[data-record]')].filter(row=>!row.closest('[hidden]'));
  function visit(query){
    w.history.replaceState({key:5},'',host+'/'+route+query);
    w.dispatchEvent(new w.PopStateEvent('popstate'));
  }
  const input=(key,value)=>{
    const node=form.elements.namedItem(key);
    node.value=value;
    node.dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  function choose(key){
    const panel=d.querySelector('[data-choose-filter]');
    assert.equal(panel?.dataset.chooseFilter,key,w.location.href);
    assert.equal(rows().length,0,w.location.href);
    assert.equal(form.elements.namedItem(key)?.value,'');
    assert(!panel.querySelector('img,iframe,script'));
    const items=[...panel.querySelectorAll('a')];
    for(const a of items){
      const url=new URL(a.href);
      assert.equal(url.origin,host);
      assert.equal(url.pathname,w.location.pathname);
      assert(url.searchParams.getAll(key).length<=1);
      assert(!url.search.includes('transient'));
    }
    return items;
  }
  return {d,w,form,rows,visit,input,choose};
}
async function run(){
  for(const path of ['', 'resource-packs/', 'server-plugins/','collections/',...cat.map(p=>'projects/'+p.slug+'/')]){
    const {w,d,form,visit,choose,rows}=load(path,'');
    stats.pages++;
    for(const field of form.querySelectorAll('[name]')){
      const values=field.options?[...field.options].map(o=>o.value).filter(Boolean).slice(0,2):['<img src=x>', 'Boss & drops'];
      if(values.length<2)continue;
      const key=field.name;
      const query=new URLSearchParams([['view','keep'],[key,values[0]],[key,values[1]]]);
      visit('?'+query);
      const picks=choose(key);
      assert.equal(picks.length,3,key+' '+path+' '+values);
      assert.deepEqual(picks.map(a=>new URL(a.href).searchParams.get(key)),[...values,null]);
      assert(picks.every(a=>new URL(a.href).searchParams.get('view')==='keep'));
      stats.filters++;
      stats.choices+=picks.length;
      const link=new URL(picks[0].href);
      visit(link.search+link.hash);
      assert(!d.querySelector('[data-choose-filter]'));
      assert.equal(field.value,values[0]);
      if(key!=='q')assert(rows().length>0,path+' '+key+' '+values[0]);
      assert.equal(w.history.state.key,5);
    }
    w.close();
  }
  const pair='?game=1.20.1&loader=Paper';
  const duplicate=pair+'&game=1.21.8&loader=Spigot&hud=none&plugins=cinder-tyrant-server-edition#setup';
  const {w,d,visit,form,input,rows,choose}=load('server-plugins/',duplicate);
  const panel=d.querySelector('[data-server-plan]');
  const get=key=>panel.querySelector('[data-'+key+']');
  function closed(){
    assert(get('selection').hidden,w.location.href);
    for(const key of ['plan-link','plan-list'])assert.equal(get(key).value,'');
    assert(!get('plan-rows').children.length);
  }
  function selected(java,ids){
    assert(!get('selection').hidden);
    assert.equal(get('java').textContent,'Java '+java);
    assert.deepEqual([...panel.querySelectorAll('[data-jar]')].map(a=>+a.dataset.jar).sort(),ids.sort());
  }
  function follow(link){const u=new URL(link.href); visit(u.search+u.hash);}
  closed();
  let options=choose('game');
  assert.equal(new URL(options[1].href).searchParams.getAll('loader').length,2);
  form.dispatchEvent(new w.Event('submit',{cancelable:true}));
  assert.equal(d.activeElement.tagName,'A');
  follow(choose('game')[1]);await pause();
  closed();
  follow(choose('loader')[0]);await pause();
  selected(21,[10227148]);
  assert.equal(new URL(get('plan-link').value).searchParams.get('hud'),'none');
  for(const event of ['popstate','hashchange','pageshow']){
    visit(duplicate);
    w.dispatchEvent(event==='pageshow' ? new w.PageTransitionEvent('pageshow',{persisted:true}) : new w.Event(event));
    await pause();
    choose('game'); closed();
    input('q','Cinder');
    assert.equal(new URL(w.location).searchParams.getAll('game').length,2);
    input('game','1.20.1');
    choose('loader');closed();
    input('loader','Paper');
    assert(!d.querySelector('[data-choose-filter]'));
    assert(rows().length);
    closed();
    input('q','');
    assert(!get('selection').hidden);
    assert.equal(get('java').textContent,'Java 17');
    stats.history++;
  }
  visit(duplicate);await pause();form.reset();await pause();
  assert.equal(w.location.search,'');
  assert(!d.querySelector('[data-choose-filter]'));
  for(const p of cat.filter(p=>p.kind==='Server plugin')){
    const root=p.files[0].pageUrl.split('/files/')[0];
    for(const q of [String(p.id),'Project ID: '+p.id,root,root+'/files/all','https://mcmods.esmp.app/projects/'+p.slug+'/']){
      visit(pair+'&q='+encodeURIComponent(q)+'#setup'); await pause();
      closed();
      assert(rows().length>0,q);
      assert(rows().every(r=>+r.dataset.owner===p.id),q);
      stats.owners++;
    }
  }
  visit(pair+'&plugins=useful-stuff-server-tools&q=1823067#setup');await pause();closed();
  assert(rows().every(r=>r.dataset.owner==='1823067'));
  visit(pair+'#file-9747605');await pause();closed();
  assert(!d.getElementById('file-9747605').hidden);
  get('choices').querySelector('button').click();
  assert.equal(w.location.hash,'#setup');
  assert(!get('selection').hidden);
  assert(get('plan-list').value.includes('/download/10018358'));
  assert(!get('plan-list').value.includes('/download/9747605'));
  visit('?game=1.20.1&game=999.0&loader=Paper#setup');await pause();
  assert.equal(choose('game').length,2);
  visit('?q=Test&q=https%3A%2F%2Fedge.forgecdn.net%2Ffiles%2F1%2F2%2Fwrong.jar%3Ftransient%3Dyes');
  choose('q');assert(!w.location.href.includes('transient'));
  w.close();
  assert.equal(stats.pages,22);
  assert.equal(stats.owners,15);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(stats));
}
run().catch(e=>{console.error(e,stats,errors);process.exitCode=1;});
