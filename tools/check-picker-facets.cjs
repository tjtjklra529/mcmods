// Header downloads must respect the same Heart use or tested revival setting as the release list.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const projects=JSON.parse(read('catalog.json')).projects;
const use=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]).cinder;
const paper=JSON.parse(read('tools/server-hearts.json'));
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const stats={profiles:{},direct:0,manual:0,reset:0,archived:0,empty:0,serverPacks:0,loaderFirst:0,network:0};
const sorted=items=>[...items].sort();
for(const server of [false,true]){
  const slug='cinder-tyrant'+(server?'-server-edition':'');
  const route='/projects/'+slug+'/',base='https://mcmods.esmp.app'+route;
  const key=server?'revival':'heart';
  const qs=value=>'?'+new URLSearchParams({[key]:value});
  const initial=server?'checked':'craft';
  const w=new JSDOM(read(route.slice(1)+'index.html'),{url:base+qs(initial),runScripts:'outside-only',virtualConsole:vc}).window;
  const d=w.document,$=k=>d.querySelector(k),all=k=>[...d.querySelectorAll(k)],dialog=$('#download-picker');
  const form=$('[data-filters]'),change=(el,v,ev='change')=>{el.value=v;A.equal(el.value,String(v));el.dispatchEvent(new w.Event(ev,{bubbles:true}));};
  dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
  w.fetch=w.open=x=>{requests.push(x);throw Error('Network attempt')};
  for(const tag of all('script[src]')){
    const src=new URL(tag.src).pathname.slice(1);
    if(/\/(release-index|share-file|picker|filter|heart-reader|server-hearts|plugin-paths)\.js$/.test(src))w.eval(read(src));
  }
  const button=$('.project-head .pick-open'),jump=$('.project-head .pick-result'),id=k=>$('#pick-'+k);
  const choices=JSON.parse($('#download-options').textContent)[slug].choices;
  const rows=projects.find(p=>p.slug===slug).files;
  const lookup=Object.fromEntries(rows.map(f=>[f.id,f]));
  const matches=(f,setting)=>f.role==='Primary'&&(server?Object.keys(paper[f.id].paper).length>0:(use[f.id][0]==='equip')===(setting==='equip'));
  const visible=()=>all('li.file[data-record]:not([hidden])').map(r=>Number(r.id.slice(5)));
  const controls=el=>[...el.options].map(o=>o.value).filter(Boolean);
  function clean(){
    A(!dialog.open);
    A(!dialog.querySelector('#pick-details[href], #pick-one[href], #pick-server, .pick-files a[href],.pick-additions a[href]'));
    A(id('both').hidden);
  }
  function visit(query){
    w.history.replaceState(null,'',base+query);
    w.dispatchEvent(new w.PopStateEvent('popstate'));
    clean();
  }
  function inspect(pair,count=true){
    const [game,loader,,n,pack]=pair;
    A.equal(id('exact').value,game);A.equal(id('loader').value,loader);
    A.equal(id('details').hash,'#file-'+n);
    A(visible().includes(n),n);
    if(server){
      A(pack&&lookup[pack]);A(id('one').hidden&&!id('both').hidden);
      A.deepEqual([...dialog.querySelectorAll('.pick-link a')].map(a=>a.href),[lookup[n].downloadUrl,lookup[pack].downloadUrl]);
      if(count)stats.serverPacks++;
    }else{
      A(!id('one').hidden&&id('both').hidden);
      A.equal(id('one').href,lookup[n].downloadUrl);
    }
  }
  function check(setting,manual){
    const expected=rows.filter(f=>matches(f,setting)).map(f=>f.id);
    A.deepEqual(sorted(visible()),sorted(expected));
    const valid=choices.filter(c=>expected.includes(c[3]));
    button.click();A(dialog.open);
    const selected=id('details').hash;
    if(selected)A(expected.includes(Number(selected.slice(6))),setting+' suggested '+selected+' outside the result list');
    const games=new Set(valid.map(c=>c[0]));
    A.deepEqual(sorted(controls(id('exact'))),sorted(games));
    A.equal(+id('game').max+1,games.size);
    for(const g of games){
      change(id('exact'),g);
      const subset=valid.filter(c=>c[0]===g);
      A.deepEqual(sorted(controls(id('loader'))),sorted(subset.map(c=>c[1])));
      for(const pair of subset){change(id('loader'),pair[1]);inspect(pair);stats[manual?'manual':'direct']++;}
    }
    const engines=new Set(valid.map(c=>c[1]));
    if(engines.size>1){
      id('order').click();
      A.equal(id('order').getAttribute('aria-pressed'),'true');
      A.deepEqual(sorted(controls(id('loader'))),sorted(engines));
      for(const loader of engines){
        change(id('loader'),loader);
        const subset=valid.filter(c=>c[1]===loader);
        A.deepEqual(sorted(controls(id('exact'))),sorted(subset.map(c=>c[0])));
        const pair=subset[0];change(id('exact'),pair[0]);inspect(pair,false);stats.loaderFirst++;
      }
    }
    stats.profiles[setting]={listed:expected.length,choices:valid.length,versions:games.size};
  }
  for(const setting of server?['checked']:['craft','equip']){
    visit(qs(setting));check(setting,false);
    visit('#files');button.click();A(dialog.open);
    A.equal(+id('game').max+1,new Set(choices.map(c=>c[0])).size);stats.reset++;
    dialog.close();
    change(form.elements.namedItem(key),setting,'input');
    A.equal(new URL(w.location.href).searchParams.get(key),setting);
    check(setting,true);
    // History navigation must remove stale links from an open chooser.
    visit(qs(setting)+(server?'&loader=Spigot':'&role=Source'));
    A(!visible().length&&button.disabled&&jump.hidden);button.click();clean();stats.empty++;
    const old=rows.find(f=>matches(f,setting)&&!choices.some(c=>c[3]===f.id));
    if(old){
      visit(qs(setting)+'&q='+old.id+'#file-'+old.id);
      A(!jump.hidden&&button.disabled&&jump.hash==='#file-'+old.id);
      A.equal($('#file-'+old.id+' a.button').href,old.downloadUrl);
      stats.archived++;
    }
    const pair=choices.find(c=>matches(lookup[c[3]],setting));
    visit(qs(setting)+'&'+new URLSearchParams({game:pair[0],loader:pair[1]}));
    button.click();A(dialog.open);A.equal(controls(id('exact')).length,1);inspect(pair,false);
  }
  w.close();
}
A.deepEqual(errors,[]);A.deepEqual(requests,[]);
A.deepEqual([stats.direct,stats.manual,stats.serverPacks,stats.empty,stats.reset],[121,121,24,3,3]);
A.deepEqual(['craft','equip','checked'].map(k=>stats.profiles[k].choices),[80,29,12]);
console.log(JSON.stringify(stats));
