// Check the public wiki's versioned recipe and artwork links with no navigation.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const guide=process.env.MCMODS_WIKI_SNAPSHOT;
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const lib=JSON.parse(read('catalog.json')).projects;
const index=new Map(lib.flatMap(p=>p.files.map(f=>[f.id,{p,f}])));
const base='https://mcmods.esmp.app/',wiki='https://wiki.mcmods.esmp.app/mods/';
const errors=[],requests=[];
const stats={chapters:0,routes:0,home:0,project:0,archived:0,dialogs:0,blocked:0,wiki:0,cross:0,network:0};
function open(slug=''){
  const url=base+(slug?'projects/'+slug+'/':'');
  const w=new JSDOM(read(url.slice(base.length)+'index.html'),{url,runScripts:'outside-only',virtualConsole:
    new VirtualConsole().on('jsdomError',e=>errors.push(String(e)))}).window;
  w.fetch=w.open=(...args)=>{requests.push(args[0]);throw Error('Network attempt');};
  const d=w.document,$=q=>d.querySelector(q);
  const dialog=$('#download-picker'),form=$('[data-filters]'),selector=$('#pick-project');
  dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
  for(const name of ['release-index','picker','filter']){
    const js=read('assets/'+name+'.js');
    // Expose the local parser only in this test DOM to check all 2,040 JAR links.
    w.eval(name==='filter'?js.replace('  function sharedSearch(query) {',
      '  window.checkGuide = wikiSearch;\n  function sharedSearch(query) {'):js);
  }
  const button=$(slug?'.project-head .pick-open':'.quick-pick button');
  const fixed=[...d.querySelectorAll('li.file[data-record],.project[data-record],[data-pack-match]')];
  function check(href,id,reason=href,history=false){
    if(history){
      w.history.replaceState({},'','?'+new URLSearchParams({q:href}));
      w.dispatchEvent(new w.PopStateEvent('popstate'));
    }else{
      form.elements.q.value=href;
      form.elements.q.dispatchEvent(new w.Event('input',{bubbles:true}));
    }
    const rows=[...fixed,...d.querySelectorAll('[data-file-match]')].filter(a=>!a.closest('[hidden]'));
    A.deepEqual(rows.map(x=>Number(x.dataset.fileMatch||x.id.slice(5))),id?[id]:[],reason);
    if(!id){stats.blocked++;return;}
    const {p,f}=index.get(id);
    A.equal(rows[0].querySelector('a.button[href]').href,f.downloadUrl,reason);
    if(selector){
      selector.value=p.slug;selector.dispatchEvent(new w.Event('change',{bubbles:true}));
      const dest=new URL(rows[0].querySelector('a:not(.button)').href);
      A.equal(dest.pathname,'/projects/'+p.slug+'/');
      A.equal(dest.hash,'#file-'+id);
      stats.home++;
    }else stats.project++;
    button.click();
    if(dialog.open){
      A.equal($('#pick-one').href,f.downloadUrl,reason);stats.dialogs++;
    }else{
      const jump=$(slug?'.project-head .pick-result':'.quick-pick a.button');
      A(jump&&!jump.hidden&&jump.hash==='#file-'+id,reason);
      stats.archived++;
    }
  }
  return {w,check,close:()=>w.close()};
}
const home=open();
const grand='grand-workshop',ideas='ideas-workshop',carry='carry-quarry';
const link=(slug,k,id,anchor,settings='')=>wiki+slug+'/?'+k+'='+id+settings+'#'+anchor;
const original=link(grand,'timber',9127597,'workshop-timber','&timberWood=birch&timberTables=1');
home.check(original,9127597,'Workshop Timber failed to resolve file 9127597');
const model=home.w.PixistoneGuides;
const cases={
 'workshop-timber':'&timberWood=acacia&timberTables=1',
 'workshop-labels':'&labelPair=stone&labelView=label',
 'chimney-caps':'&chimneyFinish=brick&chimneyPlan=2-1-0-0-1',
 'glass-turning':'&glazingColor=mint&glazingCount=16&glazingStock=0&glazingCut=0',
 'painted-copper':'&color=maroon&paintedPart=corner&paintedCrafts=2&pcPanels=0&pcCorners=0',
 'seed-nursery':'&plant=oak&extra=3&sifts=1',
 'glass-refining':'&method=furnace&batch=3&shards=1',
 'use-german-names':'&deTerm=Red+stone&dePage=1',
 'tool-joints':'&toolFinish=oak',
 'rope-ladder-fix':'&grid=0&ladders=2&bows=3'
};
const byProject=new Map();
for(const [page,list] of Object.entries(model.tools)){
  const wikiHTML=guide?fs.readFileSync(path.join(guide,'mods',page,'index.html'),'utf8'):'';
  for(const [chapter,[selector,key]] of Object.entries(list)){
    const eligible=model.groups[key];
    A(eligible.length&&new Set(eligible).size===eligible.length);
    stats.chapters++;
    if(guide){A(wikiHTML.includes('id="'+chapter+'"'),chapter);stats.wiki++;}
    for(const id of eligible){
      const {p,f}=index.get(id);A.equal(f.role,'Primary');
      const info=chapter==='lamp-bench'?'&lampPlans=1&lampCore='+model.pairs[id][0]+'&edition=standalone':cases[chapter]||'';
      const url=link(page,selector,id,chapter,info);
      const hit=home.w.checkGuide(url.toLowerCase());
      A(hit?.search,url);
      const dest=new URL(hit.search);
      A.equal(dest.pathname,'/projects/'+p.slug+'/',url);
      A.equal(dest.searchParams.get('q'),String(id),url);
      if(page!==p.slug)stats.cross++;
      stats.routes++;
      if(id===eligible[0]||id===eligible.at(-1)){
        home.check(url,id,url,true);
        if(!byProject.has(p.slug))byProject.set(p.slug,[]);
        byProject.get(p.slug).push([url,id]);
      }
    }
    const sample=link(page,selector,eligible[0],chapter,chapter==='lamp-bench'?'&lampPlans=1':'');
    for(const extra of ['&'+selector+'='+eligible[0],'&unknown=1','&loader=Paper','&mc=1.1&game=1.1']){
      home.check(sample.replace('#',extra+'#'),null);
    }
    home.check(link(page,selector,999999999,chapter),null);
  }
}
for(const [slug,links] of byProject){
  const view=open(slug);
  for(const [url,id] of links)view.check(url,id);
  view.close();
}
for(const href of [original.replace('grand-workshop','ideas-workshop'),original.replace('workshop-timber','workshop-labels'),
  original.replace('9127597','10749974'),original.replace('9127597','9127597&edition=Core'),
  original.replace('9127597','9127597&file=10730380'),original.replace('9127597','9127597&labelFile=9127597'),
  original.replace('.app/', '.app.invalid/'),original.replace('wiki.', 'other@wiki.'),
  link(grand,'labelFile',9127605,'workshop-labels'),link(ideas,'glazingFile',9858587,'glass-turning'),
  link(ideas,'file',9039426,'ink-and-wool'),link(ideas,'file',9030711,'ink-and-wool'),
  link(carry,'mineralFile',10748780,'mineral-packing'),
  link(grand+'-signalworks','lampFile',9985136,'lamp-bench','&lampPlans=1&lampCore=10730380&edition=standalone'),
  link(grand+'-signalworks','lampFile',10265931,'lamp-bench','&lampPlans=1')])home.check(href,null);
A.equal(stats.routes,2283);A.equal(stats.chapters,31);
A.equal(stats.project,62);A.equal(stats.home,63);
A.deepEqual(requests,[]);A.deepEqual(errors,[]);
home.close();console.log(JSON.stringify(stats));
