// Real catalog links only. Exercise both entry points in a local DOM with all requests blocked.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const slug='heedless-horticulture',route='projects/'+slug+'/',site='https://mcmods.esmp.app/';
const ids=[9751654,9751655,9751664,10727991,10727993,9751666,9751682,9751669,9751680,9751679];
const apis=[8949691,9009719,9081661,9171702,9268649,9344888,9424393,9557741,9716962,9716962];
const lib=JSON.parse(read('catalog.json')).projects.find(p=>p.slug===slug).files;
const errors=[],requests=[];
const stats={versions:ids.length,typed:0,quick:0,cards:0,header:0,menus:0,shared:0,files:0,blocked:0,restored:0,network:0};
for(const folder of [route,'']){
  const url=site+folder;
  const w=new JSDOM(read(folder+'index.html'),{url,runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(String(e)))}).window;
  const d=w.document,$=q=>d.querySelector(q),all=q=>[...d.querySelectorAll(q)];
  const dialog=$('#download-picker'),form=$('[data-filters]'),selector=$('#pick-project');
  dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
  w.open=w.fetch=(...a)=>{requests.push(a[0]);throw Error('Network attempt');};
  for(const name of ['release-index','picker','filter'])w.eval(read('assets/'+name+'.js'));
  const btn=$(folder?'.project-head .pick-open':'.quick-pick button');
  if(selector){selector.value=slug;selector.dispatchEvent(new w.Event('change',{bubbles:true}));}
  function visit(query){
    w.history.replaceState({},'',url+query);
    w.dispatchEvent(new w.PopStateEvent('popstate'));
    A(!dialog.open&&!$('#pick-one[href]')&&!$('#pick-details[href]'),query);
  }
  function type(q){
    form.elements.q.value=q;
    form.elements.q.dispatchEvent(new w.Event('input',{bubbles:true}));
  }
  function check(n,button=btn){
    const game='26.4 Snapshot '+n,id=ids[n-1],jar=lib.find(f=>f.id===id);
    A.deepEqual(jar.gameVersions,[game]);A.deepEqual(jar.loaders,['Fabric']);
    const api=jar.dependencies.find(d=>d.projectId===306612);
    A.equal(api.fileId,apis[n-1]);
    A(!button.hidden&&!button.disabled,w.location.href);
    button.click(); A(dialog.open,w.location.href);
    const chosen=$('#pick-one').getAttribute('href')?.split('/').pop();
    A.equal(chosen,String(id),'Snapshot '+n+' selected #'+chosen+' instead of #'+id);
    A.equal($('#pick-exact').value,game);
    A.equal($('#pick-loader').value,'Fabric');
    A.equal($('#pick-one').href,jar.downloadUrl);
    A.equal($('#pick-details').hash,'#file-'+id);
    A.equal(new URL($('#pick-details').href).searchParams.get('game'),game);
    A.deepEqual(all('#download-picker .pick-required a').map(a=>a.href),[api.fileUrl]);
    A.deepEqual(all('#download-picker .pick-world-links a[href*="/download/"]').map(a=>a.href).sort(),
      [lib.find(f=>f.id===10738594).downloadUrl,lib.find(f=>f.pricklyIronMining).downloadUrl].sort());
    if(folder){
      const mods=all('li[data-record][data-role="Primary"]').filter(r=>!r.hidden);
      A.deepEqual(mods.map(m=>m.id),['file-'+id]);
      stats.header++;
    }else if(button===btn)stats.quick++;
    else stats.cards++;
  }
  function blocked(query){
    visit(query);btn.click();
    A(!dialog.open&&!$('#pick-one[href]')&&!$('#pick-details[href]'),query);
    stats.blocked++;
  }
  for(let n=1;n<=10;n++){
    const game='26.4 Snapshot '+n,id=ids[n-1];
    const aliases=['26.4-snapshot-'+n,'26.4-alpha.'+n];
    for(const alias of aliases){
      visit('');type(alias);check(n);stats.typed++;
      if(!folder){
        dialog.close();
        const card=all('.project[data-record]').find(c=>!c.hidden&&c.querySelector('h3 a').pathname==='/'+route);
        A(card,alias);A.equal(card.querySelector('[data-card-download]').href,lib.find(f=>f.id===id).downloadUrl);
        check(n,card.querySelector('.pick-open'));
      }
      visit('?q='+encodeURIComponent('Heedless Horticulture '+alias+' Fabric'));check(n);stats.restored++;
      visit('?game='+alias+'&loader=Fabric');check(n);stats.menus++;
      A.equal(form.elements.game.value,game);
      const target='?game='+alias+'&loader=Fabric#file-'+id;
      if(folder){visit(target);check(n);stats.shared++;}
      visit('?q='+encodeURIComponent(site+route+target));check(n);stats.shared++;
    }
    visit('?q='+lib.find(f=>f.id===id).filename);check(n);stats.files++;
    blocked('?q=26.4-snapshot-'+n+'&loader=Forge');
    blocked('?q=26.4-snapshot-'+n+'&game=26.4-alpha.'+(n===1?10:1));
  }
  for(const term of ['Minecraft Java Edition 26.4-snapshot-1','MC26.4-alpha.1','Fabric 26.4-SNAPSHOT-1','26.4-alpha.1 Fabric Loader']){
    visit('');type(term);check(1);stats.typed++;
  }
  for(const query of ['?game=26.4-snapshot-1&game=26.4-alpha.10','?q=26.4-snapshot-1+26.4-alpha.10',
    '?q=26.4-snapshot-11','?q=26.4-alpha.11','?q=26.4-snapshot-0','?q=26.4-alpha.01','?q=26.3-snapshot-3',
    '?q=26.4-snapshot-1+%239751679','?game=26.4-alpha.1&q=9751679'])blocked(query);
  w.close();
}
A.deepEqual(errors,[]);A.deepEqual(requests,[]);
A.equal(stats.cards,20);A.equal(stats.header,114);A.equal(stats.quick,94);A.equal(stats.blocked,58);
console.log(JSON.stringify(stats));
