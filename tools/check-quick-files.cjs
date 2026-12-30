// Check Quick download against the rendered search results. No downloads or game launches.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const lib = JSON.parse(read('catalog.json')).projects;
const owners = new Map(lib.flatMap(p => p.files.map(f => [String(f.id),p])));
const totals = {home:0,server:0,dialogs:0,details:0,paired:0,aliases:0,blocked:0,cleared:0};
const baseline = process.argv.includes('--before'), sample = process.argv.includes('--sample');
const proof = [];
for (const name of ['', 'server-plugins/']) {
  const route = 'https://mcmods.esmp.app/'+name;
  const errors = [];
  const vc = new VirtualConsole().on('jsdomError',e => errors.push(e.message));
  const w = new JSDOM(read(name+'index.html'),{url:route,runScripts:'outside-only',virtualConsole:vc}).window;
  const d=w.document, $=q=>d.querySelector(q), all=q=>[...d.querySelectorAll(q)];
  const picker=$('#download-picker'), btn=$('.quick-pick button'), select=$('#pick-project');
  const model=JSON.parse($('#download-options').textContent);
  const links=()=>all('#download-picker .pick-link a, #pick-one[href]').map(el=>el.href.split('/').pop());
  picker.showModal=()=>{picker.open=true;};picker.close=()=>{picker.open=false;};
  w.open=w.fetch=()=>assert.fail('network disabled');
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  for(const file of ['picker','filter',...(name?['server-plan']:[])]) w.eval(read('assets/'+file+'.js'));
  const serverIds=all('li.file[data-record]').map(r=>r.id.slice(5));
  const change=(e,v,t='change')=>{e.value=v;assert.equal(e.value,v);e.dispatchEvent(new w.Event(t,{bubbles:true}));};
  function address(query) {
    w.history.replaceState({},'',route+query);
    w.dispatchEvent(new w.Event('popstate'));
    assert.equal(picker.open,false,'close on history change');
    assert(!links().length,'discard stale file links');
    assert.deepEqual(errors,[]);
  }
  assert.equal(select.value,'');assert(btn.disabled);
  function exercise(k,query,alias=false) {
    const p=owners.get(k),id=Number(k),slug=p.slug;
    if(!baseline)address(query);
    else { if(picker.open)picker.close();w.history.replaceState({},'',route+query);w.dispatchEvent(new w.Event('popstate')); }
    const row=name?$('#file-'+k):$('[data-file-match="'+k+'"],[data-pack-match][data-id="'+k+'"]:not([hidden])');
    assert(row&&!row.closest('[hidden]'),name+' no visible match for '+query);
    assert(model[slug],slug);
    change(select,slug);
    const valid=model[slug].choices.filter(c=>c[3]===id);
    btn.click();
    if(baseline) {
      proof.push({page:name||'home',query,k,slug,allowed:valid.length,initial:links(),game:$('#pick-exact').value});
      return;
    }
    const jump=$('.quick-pick a.button');
    if(!valid.length) {
      assert(!picker.open && btn.disabled && btn.hidden && !jump.hidden,name+' archive '+k);
      const url=new URL(jump.href);
      assert.equal(url.pathname,model[slug].route);
      assert.equal(url.hash,'#file-'+k);assert.equal(url.searchParams.get('q'),k);
      assert(!links().length);
      totals.details++;
    } else {
      assert(picker.open && !btn.disabled && jump.hidden && !jump.hasAttribute('href'),name+' active '+k);
      assert.equal(btn.textContent,'Download #'+k);
      const versions=new Set(valid.map(c=>c[0]));
      for(const o of $('#pick-exact').options)assert(versions.has(o.value),k+' offered '+o.value);
      const shown=$('#pick-exact').value;
      const loaders=all('#pick-loader option').map(o=>o.value).filter(Boolean);
      for(const l of loaders.length?loaders:['']){
        if(l)change($('#pick-loader'),l);
        const choice=valid.find(c=>c[0]===shown&&c[1]===l);
        assert(choice,k+' wrong platform '+shown+' '+l);
        const actual=links();
        assert.equal(actual[0],k,query+' wrong download '+actual);
        if(choice[4]){assert.equal(actual[1],String(choice[4]));totals.paired++;}
      }
      totals.dialogs++;
    }
    totals[alias?'aliases':name?'server':'home']++;
  }
  const short=name?['9747605','10227676','9982849']:['9306430','9966262','10742585','10018941','10729746','10748060','10747475','10730399','9747605'];
  const ids=(sample||baseline)?short:name?serverIds:[...owners.keys()];
  for(const k of ids)exercise(k,'?q='+k);
  if(!baseline) {
    for(const k of short.slice(0,3)){
      const p=owners.get(k),f=p.files.find(f=>f.id===Number(k));
      for(const q of [f.filename,p.projectUrl+'/files/'+k,'#'+k]){
        if(lib.flatMap(p=>p.files).filter(f=>f.filename===q).length>1)continue;
        exercise(k,'?q='+encodeURIComponent(q),true);
      }
    }
    const first=short[0],second=short[1],slug=owners.get(first).slug;
    for(const q of ['?q='+first+'&q='+second,'?q='+first+'#file-'+second,'?q='+first+'&game=1.19.2','?q=999999998']){
      address(q);change(select,slug);btn.click();
      assert(btn.disabled && !picker.open && !links().length && !$('.quick-pick a.button').hasAttribute('href'),name+q);
      totals.blocked++;
    }
    address('?q='+first);
    change(select,name?'heedless-horticulture-server-edition':'carry-quarry');
    assert(btn.disabled && !picker.open);totals.blocked++;
    change(select,slug);
    change($('[data-filters] [name=q]'),second,'input');
    assert(!picker.open && !links().length);
    btn.click();assert(picker.open && links().includes(second));
    change($('[data-filters] [name=q]'),'','input');
    assert(!picker.open && !links().length && !btn.disabled);
    btn.click();assert(picker.open && $('#pick-exact').options.length>1);totals.cleared++;
    assert.deepEqual(errors,[]);
  }
  w.close();
}
console.log(JSON.stringify(baseline?proof:totals));
