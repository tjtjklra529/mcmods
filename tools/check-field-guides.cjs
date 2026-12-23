// Verify the wiki URLs produced by the download tools against published files.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const catalog=JSON.parse(read('catalog.json')).projects;
const wiki='https://wiki.mcmods.esmp.app/mods/';
const report={quarry:0,chapters:0,bindleChanges:0,rooms:0,mods:0,servers:0,allPlatforms:0,explicitPlatforms:0,omittedLoaders:0};
const errors=[];
const virtualConsole=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
function primary(slug,count) {
  const files=catalog.find(p=>p.slug===slug).files.filter(f=>
    f.role==='Primary' && (slug!=='grand-workshop'||f.edition==='Complete'));
  assert.equal(new Set(files.map(f=>f.id)).size,count,slug);
  return files;
}
function page(route,scripts) {
  const html=read(route+'index.html'),js=scripts.map(name=>read('assets/'+name+'.js'));
  return (query='')=>{
    const url='https://mcmods.esmp.app/'+route+query;
    const w=new JSDOM(html,{url,runScripts:'outside-only',virtualConsole}).window;
    // Let the real room editor handle the grid. It needs no canvas for a guide link.
    if(route==='workshop/room/') {
      w.WorkshopRoomRenderer={async draw(){return true;}};
      w.drawWorkshopPiece=()=>true;
    }
    for (const source of js) w.eval(source);
    const $=id=>w.document.getElementById(id);
    function set(id,value) {
      const el=$(id);
      el.value=String(value);
      el.dispatchEvent(new w.Event(el.tagName==='SELECT'?'change':'input'));
    }
    return {w,$,set};
  };
}

{
  const open=page('quarry/',['shard-odds','shard-plan','quarry']);
  const {w,$,set}=open();
  const chapters={
    rope_ladder:'plan-your-descent',bindle:'craft-your-first-bindle',
    shulker_disguise:'shulker-camouflage',diamond_chisel:'quarries-chisels-and-ladders',
    sediment_sieve:'sediment-caves-and-hazards',steel_ingot:'steel-slag-copper-and-concrete'
  };
  for (const f of primary('carry-quarry',40)) {
    set('q-file',f.id);
    const base=wiki+'carry-quarry/?'+new URLSearchParams({mc:f.gameVersions[0],loader:f.loaders[0],file:f.id});
    set('q-amount',17);
    for (const [key,anchor] of Object.entries(chapters)) {
      set('q-item',key);
      const expected=base+(key==='bindle'?'&bindles=17':'')+'#'+anchor;
      assert.equal($('q-guide').href,expected,key+' #'+f.id);
      $('q-copy').click();
      assert($('q-text').value.split('\n').includes(expected),'Packing list for '+key+' #'+f.id);
      report.chapters++;
    }
    set('q-item','bindle');
    set('q-amount',3);
    assert.equal($('q-guide').href,base+'&bindles=3#craft-your-first-bindle');
    set('q-item','bindle_dyeing');
    assert.equal($('q-guide').href,base+'#craft-your-first-bindle');
    report.bindleChanges++;
    report.quarry++;
  }
  w.close();
}

{
  const open=page('workshop/room/',['room-plan','room']);
  const {w,$,set}=open();
  $('room-clear').click();
  // Place floor pieces at B2 and E4. Bearing 2 gives plot 2 / 1–4 / 1–3 / 1.
  for (const i of [7,22]) $('room-grid').children[i].click();
  set('build-bearing',2);
  for (const f of primary('grand-workshop',76)) {
    set('room-file',f.id);
    const query=new URLSearchParams({plot:'214131',mc:f.gameVersions[0],loader:f.loaders[0],edition:'Complete',file:f.id});
    assert.equal($('build-fit').href,wiki+'grand-workshop/?'+query+'#survey-a-build');
    report.rooms++;
  }
  w.close();
}

{
  const open=page('hunt/',['hunt-core','hunt']);
  for (const [slug,group,total] of [['cinder-tyrant','mods',139],['cinder-tyrant-server-edition','servers',45]]) {
    for (const f of primary(slug,total)) {
      const {w,$,set}=open('?file='+f.id);
      for (const game of f.gameVersions) {
        set('h-game',game);
        // All is deliberately ambiguous on a plugin that supports multiple platforms.
        for (const choice of ['',...f.loaders]) {
          set('h-loader',choice);
          const platform=choice || (f.loaders.length===1 ? f.loaders[0] : '');
          const query=new URLSearchParams({mc:game});
          if (platform) query.set('loader',platform);
          else report.omittedLoaders++;
          query.set('file',f.id);
          assert.equal($('h-guide').href,wiki+slug+'/?'+query,game+' '+(choice||'All')+' #'+f.id);
          const reward=new URLSearchParams({reward:f.id,mc:game});
          if (choice) reward.set('platform',choice);
          assert.equal($('h-loot').href,wiki+slug+'/?'+reward+'#your-rewards');
          report[choice?'explicitPlatforms':'allPlatforms']++;
        }
      }
      w.close();
      report[group]++;
    }
  }
}
assert.deepEqual(errors,[]);
console.log(JSON.stringify(report));
