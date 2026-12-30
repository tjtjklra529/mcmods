// Test actual picker, form and history events without remote requests.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const base='https://mcmods.esmp.app/';
function open(name=''){
 const w=new JSDOM(read(name+'index.html'),{url:base+name,runScripts:'outside-only',virtualConsole:vc}).window;
 const d=w.document,$=k=>d.querySelector(k),all=k=>[...d.querySelectorAll(k)],id=k=>$('#pick-'+k),dialog=$('#download-picker');
 dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
 w.fetch=w.open=x=>{requests.push(x);throw Error('Network attempt')};
 

 for(const tag of all('script[src]')){
   const src=new URL(tag.src).pathname.slice(1);
   if(/\/(release-index|share-file|picker|filter|heart-reader|server-hearts|plugin-paths|server-plan)\.js$/.test(src))w.eval(read(src));
 }
 const proj=$('#pick-project'),button=$('.quick-pick button')||$('.project-head .pick-open'),jump=$('.quick-pick a.button')||$('.project-head .pick-result');
 const model=JSON.parse($('#download-options').textContent);
 const change=(e,v,t='change')=>{e.value=v;A.equal(e.value,String(v));e.dispatchEvent(new w.Event(t,{bubbles:true}));};
 const visit=(query='')=>{w.history.replaceState({},'',base+name+query);w.dispatchEvent(new w.PopStateEvent('popstate'));};
 const inspect=()=>({open:dialog.open,slug:proj?.value,game:id('exact').value,loader:id('loader').value,edition:id('edition').value,id:id('details').hash||'',warning:$('.pick-warning')?.textContent,prompt:$('.pick-hint')?.textContent,files:all('#pick-one[href],.pick-link a[href]').map(el=>el.href.split('/').pop()),label:button.textContent,jump:jump.hidden?'':jump.href});
 return {w,d,$,all,id,dialog,change,visit,proj,button,jump,model,inspect,close:()=>w.close()};
}

const home=open(),workshop='grand-workshop',picker=home.model[workshop];
const stats={profiles:0,projects:0,editions:0,menus:0,pairs:0,serverList:0,blocked:0,resets:0,world:0,network:0};
const catalog=JSON.parse(read('catalog.json')).projects;
const files=new Map(catalog.flatMap(p=>p.files.map(f=>[f.id,f])));
const packFor=n=>files.get(n).optionalTimberId;
const choose=(p,slug)=>{p.change(p.proj,slug);p.button.click();return p.inspect();};
const query=q=>'?q='+encodeURIComponent(q);
const active=(p,slug)=>[...p.proj.options].find(o=>o.value===slug);
const expect=(p,slug,setup)=>{
 const [game,loader,edition,n,pack]=setup;
 const v=p.inspect(),key=[slug,game,loader,edition,n].join(' ');
 A.equal(v.id,'#file-'+n,key+' offered '+v.id);
 A(v.open&&v.game===game&&v.loader===loader&&v.edition===edition,key);
 A.deepEqual(v.files,(pack?[n,pack]:[n]).map(String),key);
 A.equal(p.id('both').hidden,!pack);
 const nameplate=files.get(files.get(n).optionalNameplatesId);
 const links=p.all('#download-picker .pick-world a[href]').map(a=>a.href).filter(
   url=>url.includes('nameplateFile=') || files.get(Number(url.split('/').pop()))?.nameplates);
 A.deepEqual(links,nameplate?[nameplate.downloadUrl,nameplate.nameplateRoutes[n]]:[],key);
 if(pack){
   A.deepEqual(p.all('.pick-link a[href]').map(a=>a.href),[files.get(n).downloadUrl,files.get(pack).downloadUrl],key);
   A(p.id('one').hidden&&!p.id('one').hasAttribute('href'));
 }else A.equal(p.id('one').href,files.get(n).downloadUrl,key);
 A(!active(p,slug).disabled,key);
 const details=new URL(p.id('details').href);
 A.equal(details.pathname,p.model[slug].route);
 for(const [k,v]of Object.entries({game,loader,edition}))A.equal(details.searchParams.get(k)||'',v,key);
};
const blocked=(p,slug)=>{
 const v=choose(p,slug);
 A(!v.open&&!v.id&&!v.files.length&&p.button.disabled&&p.jump.hidden,slug+' leaked '+v.files);
 A(active(p,slug).disabled,slug);
 stats.blocked++;
};
const first=picker.choices.find(r=>r[3]===9854559);
home.visit(query('Grand Workshop Core Fabric 1.20.1'));
choose(home,workshop);expect(home,workshop,first);
const project=open('projects/'+workshop+'/');
for(const row of picker.choices){
 const [game,loader,edition,n]=row;
 const title=['Grand Workshop',edition,'Edition',game,loader].join(' ');
 for(const q of [query(title),'?'+new URLSearchParams({q:edition,game,loader})]){
   home.visit(q);choose(home,workshop);expect(home,workshop,row);
   A.equal(home.id('edition').value,edition);
   const button=home.$('[data-'+(edition==='Core'?'core':'card')+'-download][href$="/download/'+n+'"]');
   A(button&&!button.hidden,title);
   stats.editions++;
 }
 // Share the exact world pack and return to the same edition on the project page.
 const pack=packFor(n);
 A(pack);
 home.visit(query(edition+' #'+pack+' '+game+' '+loader));
 const view=choose(home,workshop);
 A(!view.open&&view.jump,title);
 const jump=new URL(view.jump);
 A.equal(jump.hash,'#file-'+pack);
 A.equal(jump.searchParams.get('edition'),edition);
 project.visit(jump.href);
 A(!project.$('#file-'+pack).hidden&&project.button.disabled,title);
 stats.world++;
}
for(const game of ['1.21.7','1.21.8']){
 for(const q of [query('Core '+game),query('Core Timber '+game),query('Core #10749984 '+game+' Fabric')]){
  home.visit(q);blocked(home,workshop);
  A(!home.$('[data-file-match="10749984"]'));
  project.visit(q);A(project.$('#file-10749984').hidden&&project.button.disabled&&project.jump.hidden);
 }
 home.visit(query('Timber '+game+' Fabric'));
 const shared=home.$('[data-file-match="10749984"]');
 A(shared);A.equal(shared.querySelector('.file-editions').textContent,'Complete');
}
project.close();
for(const [q,slug] of [
 ['?kind=Server+plugin','ideas-workshop'],['?kind=Mod','cinder-tyrant-server-edition'],
 ['?q=ideas','cinder-tyrant'],['?q=grand+workshop+core','carry-quarry'],
 ['?game=1.20.1&loader=Forge','useful-stuff-server-resources'],
 ['?q=Fabric+1.20.4','useful-stuff-server-resources']
]){
 home.visit('');choose(home,slug);A(home.dialog.open);
 home.visit(q);blocked(home,slug);
 home.visit('');A(!active(home,slug).disabled&&!home.button.disabled);stats.resets++;
}
// Matching resource pack rows should stay available even when the parent project is a mod.
home.visit('?kind=Resource+pack');
const packs=choose(home,'ideas-workshop');
A(!packs.open&&packs.jump&&home.jump.textContent==='View matching files');
const server=open('server-plugins/');
for(const [slug,model] of Object.entries(home.model)){
 stats.projects++;
 for(const row of model.choices){
   const [game,loader,edition,n,pack]=row;
   const args=new URLSearchParams({game});
   if(loader)args.set('loader',loader);
   if(edition)args.set('q',edition);
   if(pack){
     server.visit('?'+args);choose(server,slug);expect(server,slug,row);stats.serverList++;
   }
   args.set('kind',model.kind);
   home.visit('?'+args);choose(home,slug);expect(home,slug,row);
   if(pack)stats.pairs++;
   stats.profiles++;
 }
 // Without a search, the slider and loader menus must still reach every real file.
 home.visit('');choose(home,slug);
 for(const row of model.choices){
   const [game,loader,edition]=row;
   if(home.id('edition').value!==edition)home.change(home.id('edition'),edition);
   if(!/^\d+(\.\d+)+$/.test(game)&&!home.id('snap').checked)home.id('snap').click();
   const index=[...home.id('exact').options].reverse().findIndex(o=>o.value===game);
   A(index>=0,game);home.change(home.id('game'),index,'input');
   if(loader)home.change(home.id('loader'),loader);
   expect(home,slug,row);stats.menus++;
 }
}
server.close();home.close();
A.deepEqual(requests,[]);A.deepEqual(errors,[]);
A.equal(stats.projects,18);A.equal(stats.editions,92);A.equal(stats.world,46);
A.equal(stats.profiles,414);A.equal(stats.menus,414);A.equal(stats.pairs,74);A.equal(stats.serverList,74);
console.log(JSON.stringify(stats));
