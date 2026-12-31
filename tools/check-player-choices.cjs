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
 if(dialog) {dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};}
 w.fetch=w.open=x=>{requests.push(x);throw Error('Network attempt')};
 

 for(const tag of all('script[src]')){
   const src=new URL(tag.src).pathname.slice(1);
   if(/\/(release-index|share-file|picker|filter|heart-reader|server-hearts|plugin-paths|server-plan)\.js$/.test(src))w.eval(read(src));
 }
 const proj=$('#pick-project'),button=$('.quick-pick button')||$('.project-head .pick-open'),jump=$('.quick-pick a.button')||$('.project-head .pick-result');
 const model=dialog?JSON.parse($('#download-options').textContent):{};
 const change=(e,v,t='change')=>{e.value=v;A.equal(e.value,String(v));e.dispatchEvent(new w.Event(t,{bubbles:true}));};
 const visit=(query='')=>{w.history.replaceState({},'',base+name+query);w.dispatchEvent(new w.PopStateEvent('popstate'));};
 const inspect=()=>({open:dialog.open,slug:proj?.value,game:id('exact').value,loader:id('loader').value,edition:id('edition').value,id:id('details').hash||'',warning:$('.pick-warning')?.textContent,prompt:$('.pick-hint')?.textContent,files:all('#pick-one[href],.pick-link a[href]').map(el=>el.href.split('/').pop()),label:button.textContent,jump:jump.hidden?'':jump.href});
 return {w,d,$,all,id,dialog,change,visit,proj,button,jump,model,inspect,close:()=>w.close()};
}



const baseline=process.argv.includes('--before');
const home=open(), server=open('server-plugins/'), project=open('projects/grand-workshop/'), resources=open('resource-packs/');
A.deepEqual(home.all('.hero .byline').map(n=>n.textContent.trim()),['By TurtleThePro820']);
const grand='grand-workshop',choices=home.model[grand].choices;
const files=new Map(JSON.parse(read('catalog.json')).projects.flatMap(p=>p.files.map(f=>[f.id,f])));
const numeric = list => [...list].map(Number).sort((a,b)=>a-b);
const activeIds=p=>numeric(p.all('li[data-record]:not([hidden])').map(x=>x.id.slice(5)));
const setQuery=(p,q)=>p.visit('?q='+encodeURIComponent(q));
const pick=(p,q,key)=>{
 setQuery(p,q);
 p.change(p.proj,key);
 p.button.click();
 return p.inspect();
};
const stats={edition:0,wrong:0,blocked:0,unsupported:0,primary:0,server:0,missing:0,network:0};
const mismatches=[];
for(const [game,loader,edition,id] of choices){
 const labels=edition==='Core'?['Grand Workshop: Core','Grand Workshop (Core)','Grand Workshop Core add-ons']:['Grand Workshop: Complete'];
 for(const label of labels){
  const q=[label,loader,game].join(' ');
  const actual=pick(home,q,grand);
  if(!actual.open||actual.id!=='#file-'+id||actual.edition!==edition){
   stats.wrong++;
   mismatches.push({q,expected:id,received:actual.id});
   if(!baseline) A.fail(JSON.stringify(mismatches.at(-1)));
  }else{
   A.equal(home.id('one').href,files.get(id).downloadUrl);
   if(!baseline){
    const row=home.$('[data-core-download]').closest('[data-record]');
    const link=row.querySelector('a[data-project-files]');
    const destination=new URL(link.href);
    A.equal(destination.searchParams.get('edition'),edition,q);
    A.equal(destination.searchParams.get('loader'),loader);
    A.equal(destination.searchParams.get('game'),game);
    project.visit(destination.href);
    A(!project.$('#file-'+id).hidden);
    A(!project.all('li[data-role="Primary"]:not([hidden])').some(f=>f.dataset.edition!==edition));
    const install=home.$('[data-installer]:not([hidden])');
    A.equal(new URL(install.href).searchParams.get('mods'),'grand-workshop-'+edition.toLowerCase(),q);
   }
   stats.edition++;
  }
 }
}
for(const label of ['Grand Workshop: Core','Grand Workshop (Core)','Grand Workshop Core add-ons']){
 for(const v of ['1.21.7','1.21.8']){
  const q=label+' Fabric '+v;
  const actual=pick(home,q,grand);
  if(actual.open || actual.files.length || actual.jump){
   stats.unsupported++;mismatches.push({q,expected:null,received:actual.id});
   if(!baseline)A.fail(q);
  }else stats.blocked++;
 }
}
for(const [k,p] of Object.entries(home.model)){
 if(p.kind!=='Server plugin')continue;
 for(const [game,loader,,id,pack] of p.choices){
  const q=loader+' plugins '+game;
  for(const view of [home,server]){
   const selected=pick(view,q,k);
   if(!selected.open||selected.files.join()!==[id,pack].join()){
    stats.missing++;
    if(!baseline)A.fail([q,k,view===home?'home':'plugins',selected.files].join(' '));
   }else{
    A.equal(selected.loader,loader); A.equal(selected.game,game);
    A.deepEqual(view.all('.pick-link a[href]').map(x=>x.href),[files.get(id).downloadUrl,files.get(pack).downloadUrl]);
    A(!view.id('both').hidden);
    stats.server++;
   }
  }
  stats.primary++;
 }
}
setQuery(server,'server plugins');
stats.directory=activeIds(server).length;
setQuery(home,'Fabric mods 1.21.1');
stats.fabric=home.all('article.project[data-record]:not([hidden])').length;
setQuery(home,'data packs');
const world=numeric(home.all('[data-file-match]').map(x=>x.dataset.fileMatch));
stats.worlds=world.length;
setQuery(home,'resource packs');
stats.packs=home.all('[data-pack-match]:not([hidden])').length;
setQuery(resources,'resource packs');
stats.library=activeIds(resources).length;
if(!baseline){
 A.equal(stats.edition,90);A.equal(stats.wrong,0);A.equal(stats.blocked,6);
 A.equal(stats.server,148);A.equal(stats.primary,74);A.equal(stats.directory,52);
 A.equal(stats.fabric,11);A.equal(stats.worlds,87);A.equal(stats.packs,94);
 A.deepEqual(world,numeric([...files.values()].filter(f=>f.role==='Data pack').map(f=>f.id)));
 for(const alias of ['datapacks','data pack']){
  setQuery(home,alias);
  A.deepEqual(numeric(home.all('[data-file-match]').map(x=>x.dataset.fileMatch)),world);
 }
 const all=activeIds(resources);
 setQuery(resources,'resource pack');
 A.deepEqual(activeIds(resources),all);A(all.length>0);
 for(const q of ['resourcepacks','resourcepack']){
  setQuery(resources,q);A.deepEqual(activeIds(resources),all);
 }
 for(const q of ['Paper plugin 1.21.8','Paper plugins 1.21.8']){
  const chosen=pick(server,q,'cinder-tyrant-server-edition');
  A.deepEqual(chosen.files,['10227148','9979366']);
 }
 for(const q of ['Paper plugins 1.21.8 Fabric','Paper plugins 1.21.8 1.20.1']){
  for(const view of [home,server])A(!pick(view,q,'cinder-tyrant-server-edition').files.length);
 }
 const hearth='grand-workshop-hearthworks';
 const piece=pick(home,'Grand Workshop: Hearthworks Fabric 1.21.1',hearth);
 A.equal(piece.id,'#file-'+home.model[hearth].choices.find(r=>r[0]==='1.21.1'&&r[1]==='Fabric')[3]);
 setQuery(home,'Core add-ons 1.21.1 Fabric');
 home.visit('');
 A.equal(home.all('article.project[data-record]:not([hidden])').length,18);
}
for(const v of [home,server,project,resources])v.close();
A.deepEqual(requests,[]);A.deepEqual(errors,[]);
console.log(JSON.stringify({...stats,...(baseline?{samples:mismatches.slice(0,3)}:{})}));
