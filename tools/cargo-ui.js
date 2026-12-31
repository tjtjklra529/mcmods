(() => {
  'use strict';
  const $=n=>document.getElementById(n);
  const el=(tag,text,cls='')=>{
    const node=document.createElement(tag); node.textContent=text; node.className=cls; return node;
  };
  const quantity=(n,word)=>n.toLocaleString('en')+' '+word+(n===1?'':'s');
  const trail=rec=>[rec.area,rec.loc].filter(Boolean).join(' · ');
  function tally() {
    $('remaining').textContent=records.filter(r=>r.done).length+' of '+records.length+' listed records checked';
  }
  const contents=rec=>rec.items.map((text,i)=>rec.slots?.[i]?'#'+rec.slots[i]+' · '+text:text);
  function card(rec) {
    const node=document.createElement('article');
    const compass=rec.kind==='Compass';
    const goods=compass?rec.target:rec.count ? (rec.review?'Readable entries only · ':'')+contents(rec).join('  ·  ')+(rec.count>rec.items.length?'  ·  +'+(rec.count-rec.items.length)+' more':'')
      : rec.review?'Contents unknown · leave this bindle alone':rec.notes.length ? 'Check contents by hand' : rec.kind==='Boat'?'No hold stacks found':'No stacks found';
    node.append(el('p',trail(rec),'kind'),el('h3',rec.title),el('p',rec.trail,'c-place'),el('p',rec.chest&&rec.title.includes(' hold')?'Attached hold · '+goods:goods,'c-goods'));
    if(rec.drop){
      node.classList.add('c-dropped');
      const badge=el('div','','c-drop-info');
      badge.append(el('strong',rec.drop.urgency?'Dropped item · Check first':'Dropped item'),
                   el('p',rec.drop.line));
      if(rec.drop.status)badge.append(el('p',rec.drop.status));
      node.insertBefore(badge,node.querySelector('.c-place'));
    }
    if(rec.uncertainParent)node.append(el('p','Uncertain outer inventory. Check the original location. Excluded from comparison.','c-warn'));
    if(rec.bridge)node.append(el('p',rec.bridge,'c-warn'));
    if(rec.chest)node.append(el('p','Built-in chest · '+rec.chest.text,'c-goods'));
    if(compass) {
      node.classList.add('c-route');
      node.append(el('p',rec.tip,rec.notes.length?'c-warn':'c-hint'));
    }
    else if (rec.notes.length) node.append(el('p',rec.notes.join(' · '),'c-warn'));
    node.append(el('p',rec.path,'c-origin'));
    const mark=el('label','','c-mark');
    const box=document.createElement('input');
    box.type='checkbox'; box.checked=!!rec.done;
    box.addEventListener('change',()=>{
      rec.done=box.checked;
      tally();
      if ($('filter').value==='pending') {
        const i=Array.from($('finds').children).indexOf(node);
        show();
        const next=$('finds').querySelectorAll('input');
        (next[i] || next[next.length-1] || $('filter')).focus();
      }
    });
    mark.append(box,document.createTextNode('Checked in game'));
    node.append(mark);
    return node;
  }
  let records=[],limit=20,job=null;
  function show() {
    const filter=$('filter').value, q=$('query').value.toLowerCase().trim();
    const matches=records.filter(r=>{
      if (filter==='pending' && r.done) return false;
      if (filter==='chest' && !r.chest) return false;
      if (filter==='Compass' && r.kind!=='Compass') return false;
      if (filter==='bridge' && !r.bridge) return false;
      if (filter==='dropped' && !r.drop) return false;
      if (filter==='notes' && !r.notes.length && !r.bridge && !r.drop || filter==='Boat' && r.kind!=='Boat') return false;
      if (filter==='review' && !r.review) return false;
      if (filter==='loaded' && (r.kind!=='Bindle' || !r.count || r.review)) return false;
      if (filter==='empty' && (r.kind!=='Bindle' || r.count || r.review)) return false;
      return !q || [r.chest?'Built-in chest '+r.chest.text:'',r.title,r.trail,r.path,r.loc,r.area,r.target,r.tip,r.bridge,r.drop && (r.drop.urgency?"Dropped item · Check first":"Dropped item"),r.drop?.line,r.drop?.status,...contents(r),...r.notes].join(' ').toLowerCase().includes(q);
    });
    if(filter==='dropped')matches.sort((a,b)=>b.drop.urgency-a.drop.urgency);
    $('finds').replaceChildren(...matches.slice(0,limit).map(card));
    $('more').hidden=matches.length<=limit;
    $('count').textContent=matches.length ? 'Showing '+Math.min(matches.length,limit)+' of '+quantity(matches.length,'matching record') : filter==='pending' && !q ? 'All listed records checked. Resolve any warnings before upgrading.' : 'No matches. Change the filter or search.';
  }
  function report(r,example,side='') {
    records=r.hits; tally();
    const partial = r.issues>0 || r.total>records.length;
    $('source').textContent=[side,example?'Example world':'World copy',r.version?'Java '+r.version:'Version unverified',partial?'Partial check':''].filter(Boolean).join(' · ');
    $('heading').textContent=(r.total ? [r.bags && quantity(r.bags,'bindle'),r.boats && quantity(r.boats,'boat'),r.compasses && r.compasses+' sailing compass'+(r.compasses===1?'':'es')].filter(Boolean).join(' · ')+' to check' : partial?'No finds in readable records':'No cargo tags found');
    $('stats').textContent=r.read+' of '+quantity(r.processed,'file')+' with readable data · '+quantity(r.loaded,'loaded bindle')+' · '+quantity(r.stacks,'readable cargo stack')+' · '+quantity(r.players,'player file');
    const caution=[];
    if(r.drops){
      $('stats').textContent+=' · '+quantity(r.dropRecords,'record')+' in '+quantity(r.drops,'dropped item');
      $('drop-alert').hidden=false;
      $('drop-lead').textContent=r.nearExpiry?
        quantity(r.nearExpiry,'dropped item')+(r.nearExpiry===1?' is':' are')+' near or past the normal expiry age.':
        'Dropped items can disappear when their chunk starts ticking again.';
      $('drop-unknown').hidden=!r.unknownDrops;
      $('drop-jump').hidden=!records.some(rec=>rec.drop);
      if(r.dropRecords>records.filter(rec=>rec.drop).length)caution.push('Some dropped items fall outside this list. Check the original backup before reopening.');
    }
    if (r.mixed) {
      caution.push(quantity(r.mixed,'record')+(r.mixed===1?' uses':' use')+' a different item format from the world. Select “Different item storage” to find the affected locations. Pause the upgrade. Check a copy of the pre-upgrade backup in its original game. Never downgrade the current world.');
    }
    if(r.builtIn) {
      $('stats').textContent+=' · '+quantity(r.chestStacks,'stack')+' in built-in chests counted separately';
      caution.push('Check both inventories. A chest boat or raft has a built-in chest separate from any attached hold. Slot numbers start at 1 in each.');
      if(r.checkBuiltIn)caution.push('Pause the upgrade. Some built-in chests could not be read reliably.');
    }
    if (r.compasses) caution.push('Check the saved destination on each sailing compass. The location above its name is where the record was found.');
    if (r.uncertainCompass) caution.push('Pause the upgrade. Compare flagged compasses with the same slots in an earlier backup.');
    $('recovery').open=!!r.review;
    if (r.review) caution.push(quantity(r.review,'bindle')+' with uncertain contents. Pause the upgrade and leave these bindles untouched.');
    if (r.issues) caution.push('Some data needs a manual check.');
    if (r.total>records.length) caution.push('Only the first '+records.length+' records are shown.');
    if (r.total) caution.push('Player records can overlap. Use the locations as a checklist.');
    caution.push('Always check in game before upgrading.');
    $('caution').textContent=caution.join(' ');
    $('issues').hidden=!r.issues; $('issues').open=!!r.issues;
    $('issue-title').textContent=quantity(r.issues,'warning')+(r.issues>r.problems.length?' · first 40 shown':'');
    $('errors').replaceChildren(...r.problems.map(s=>el('li',s)));
    $('browse').hidden=!records.length;
    show(); $('report').hidden=false;
    $('heading').focus({preventScroll:true});
    $('report').scrollIntoView?.({block:'nearest'});
  }
  function busy(running) {
    $('pick').hidden=$('demo').hidden=$('modern').hidden=$('voyage').hidden=$('holds').hidden=$('bridge').hidden=$('drops').hidden=running;
    $('cancel').hidden=!running;
    if (!running && job) { job.terminate(); job=null; }
    controls();
  }
  function clearSingle(message='') {
    $('clear').hidden=false;cp('return').hidden=true;
    records=[]; limit=20;
    $('folder').value=$('query').value=''; $('filter').value='all';
    $('report').hidden=true; $('recovery').open=false;
    $('drop-alert').hidden=true;
    $('drop-lead').textContent='';
    $('drop-unknown').hidden=$('drop-jump').hidden=true;
    for (const id of ['source','heading','stats','caution','issue-title','remaining','count','finds','errors']) $(id).replaceChildren();
    $('status').textContent=message;
  }
  function clear(message=''){
    busy(false);
    clearSingle(message);
    resetPair();
  }
  function run(files,example,side='') {
    if(side==='later' && !before)return;
    if(side==='later'){
      busy(false);clearSingle();cleanDelta();
    } else {
      clear();examplePair=side==='earlier' && example;
    }
    phase=side;
    progress('Reading the '+(side?side+' ':'')+(example?'example':'selected copy')+' on this device…');
    try {
      const blob=new Blob([$('worker').textContent],{type:'text/javascript'});
      const url=URL.createObjectURL(blob);
      try { job=new Worker(url); } finally { URL.revokeObjectURL(url); }
      const active=job;
      busy(true);
      active.onerror=active.onmessageerror=()=>{ if (active===job) failed('Check interrupted. Try a current desktop browser.'); };
      active.onmessage=({data})=>{
        if (job!==active) return;
        if (data.error) return failed(data.error);
        if (data.progress) {
          const [i,n,total]=data.progress;
          progress('Read '+i+' of '+quantity(n,'file')+' · '+quantity(total,'record')+' found so far');
          return;
        }
        finish(data.report,example);
      };
      active.postMessage(files);
    } catch { failed('Your browser could not start a local check. Try a current desktop browser.'); }
  }
  $('offline').hidden=location.protocol==='file:';
  $('pick').disabled= !('webkitdirectory' in $('folder'));
  $('demo').disabled=$('modern').disabled=$('voyage').disabled=$('holds').disabled=$('bridge').disabled=$('drops').disabled=false;
  if ($('pick').disabled) $('status').textContent='Open this page in a desktop browser that supports folder selection.';
  $('pick').onclick=()=>$('folder').click();
  $('folder').onchange=()=>{
    const files=Array.from($('folder').files,file=>({file,path:file.webkitRelativePath}));
    if (files.length) run(files,false);
  };
  function exampleFiles(id){
    const example=JSON.parse($(id==='bridge'?'example-data':id).textContent);
    // Two built-in synthetic examples only. Never combine user files.
    if(id==='bridge')example['level.dat']=JSON.parse($('holds-example').textContent)['level.dat'];
    const files=Object.entries(example).map(([name,data])=>{
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      return {path:'Example/'+name,file:new File([bytes],name.split('/').pop())};
    });
    return files;
  }
  function loadExample(id){run(exampleFiles(id),true);}
  $('demo').onclick=()=>loadExample('example-data');
  $('bridge').onclick=()=>loadExample('bridge');
  $('drops').onclick=()=>loadExample('drop-example');
  $('drop-jump').onclick=()=>{
    $('filter').value='dropped'; $('query').value=''; limit=20;
    show(); $('filter').focus();
    $('filter').scrollIntoView?.({block:'nearest'});
  };
  $('holds').onclick=()=>loadExample('holds-example');
  $('voyage').onclick=()=>loadExample('sailing-example');
  $('modern').onclick=()=>loadExample('component-example');
  $('cancel').onclick=()=>{clear('Check stopped. No files were changed.');$('pick').focus();};
  $('clear').onclick=()=>{clear();$('pick').focus();};
  $('query').oninput=$('filter').onchange=()=>{limit=20;show();};
  $('more').onclick=()=>{limit+=20;show();};
  // Pair mode retains only the worker reports. Neither folder, the File
  // objects, nor any player data are persisted or put into the URL.
  const cp=id=>$('cp-'+id);
  let before=null,after=null,single=null,delta=null,examplePair=false,
      phase='',pending='',offset=0;
  const perPage=16;
  const openCompare=()=>{
    $('compare').open=true;
    $('compare').scrollIntoView?.({block:'start'});
  };
  const supported='webkitdirectory' in cp('file');
  function controls() {
    cp('first').disabled=!supported||!!job;
    cp('second').disabled=!supported||!!job||!before||examplePair;
    cp('use').hidden=!supported||!single||!!job;
    cp('demo').disabled=!!job;
    cp('stop').hidden=!job||!phase;
    cp('clear').hidden=!!job||!before;
    $('cancel').hidden=!job||!!phase;
    $('status').hidden=!!phase&&!!job;
    cp('output').hidden=!delta;
  }
  function cleanDelta() {
    delta=null; after=null; offset=0;
    cp('after').textContent='The copy you want to check';
    cp('search').value=''; cp('filter').value='changes';
    for(const id of ['partial','rows','totals','page'])cp(id).replaceChildren();
    cp('title').textContent='Cargo changes';
    cp('output').hidden=true;
  }
  function resetPair(){
    cleanDelta(); before=single=null; phase=pending=''; examplePair=false;
    cp('before').textContent='The backup you trust';
    cp('status').textContent=''; cp('file').value='';
    cp('lesson').hidden=true;
    cp('return').hidden=true;
    controls();
  }
  function describe(r) {
    return [r.version?'Java '+r.version:'Version unverified',
      quantity(r.hits.length,'listed record'),
      r.issues?quantity(r.issues,'warning'):''].filter(Boolean).join(' · ');
  }
  function locations(row,side){
    const hits=row[side], panel=el('div',''), part=el('div','');
    panel.append(el('h3',side==='earlier'?'Earlier':'Later'),part);
    const more=el('button','Show more slots');
    more.type='button';
    let index=0;
    function page(){
      const start=index;
      for(;index<Math.min(hits.length,start+10);index++){
        const {r,qty,slot}=hits[index];
        const line=el('p','');
        line.append(el('strong',quantity(qty,'item')+' · '+(row.store==='chest'?'Built-in chest':r.title)+' · Slot '+slot));
        line.append(el('small',[r.drop?'Dropped item':'',trail(r),r.trail].filter(Boolean).join(' · ')));
        line.append(el('small',r.path,'cp-read'));
        part.append(line);
      }
      more.hidden=index===hits.length;
    }
    if(!hits.length)part.append(el('p',delta.partial?'No included sighting. Check omitted records.':'No sighting in this group.'));
    more.onclick=page;page();panel.append(more);
    return panel;
  }
  function difference(row) {
    const details=el('details','','cp-item'),top=el('summary','');
    details.dataset.state=row.status;
    const id=el('span',row.id,'cp-id');
    id.append(el('small',row.label+' · '+row.src));
    const a=row.a.toLocaleString('en'),b=row.b.toLocaleString('en');
    const figures=el('span',a+' → '+b,'cp-num');
    figures.setAttribute('aria-label','Earlier '+a+', later '+b);
    const caption=row.status==='slots'?'Different slots':row.status==='same'?'Same reading':
      Math.abs(row.diff).toLocaleString('en')+' '+row.status;
    top.append(id,figures,el('span',caption,'cp-delta'));
    details.append(top);
    details.ontoggle=()=>{
      if(!details.open||details.childElementCount>1||!details.isConnected||!delta)return;
      const pair=el('div','','cp-locations');
      pair.append(locations(row,'earlier'),locations(row,'later'));
      details.append(pair);
    };
    return details;
  }
  function listPairs(start=0) {
    if(!delta)return;
    const filter=cp('filter').value, q=cp('search').value;
    const rows=delta.rows.filter(row=>CarryCompare.matches(row,filter,q));
    offset=start>0&&start<rows.length?start:0;
    const end=Math.min(offset+perPage,rows.length);
    cp('page').textContent=rows.length?(offset+1)+'–'+end+' of '+quantity(rows.length,'row'):
      q.trim()||filter!=='changes'?'No matching rows. Try All items or clear the search.':
      !delta.rows.length?'No readable cargo stacks to compare. Open each checklist for details.':
      'No differences in the included rows. Choose All items to see both readings.';
    cp('rows').replaceChildren(...rows.slice(offset,end).map(difference));
    cp('back').hidden=offset===0;
    cp('next').hidden=end>=rows.length;
  }
  function summarize(){
    delta=CarryCompare.compare(before,after);
    const {counts,earlier,later}=delta;
    cp('status').textContent=examplePair?'Example backups · no personal files used':'Check that both copies belong to the same world.';
    cp('lesson').hidden=!examplePair;
    cp('partial').hidden=!delta.partial;
    const problems=[];
    if(delta.coverage)problems.push('The player files differ between backups. A player may be missing from one copy.');
    if(delta.conflicts)problems.push('Overlapping save paths found. Check these files separately.');
    if(delta.limited)problems.push('Some player paths could not be matched. Check both player folders.');
    for(const [which,stats,r] of [['Earlier',earlier,before],['Later',later,after]]){
      if(!stats.partial)continue;
      const notes=[!r.version?'unverified world version':'',stats.excluded?quantity(stats.excluded,'uncertain or mixed-format record')+' skipped':'',
        stats.omitted?quantity(stats.omitted,'record')+' beyond the list limit':'',
        r.drops?quantity(r.drops,'dropped item')+' to check before loading':'',
        r.issues?quantity(r.issues,'warning'):'',r.read!==r.processed?'incomplete file coverage':''].filter(Boolean);
      problems.push(which+' copy · '+notes.join(', ')+'.');
    }
    cp('partial').textContent=delta.partial?'Partial comparison. '+problems.join(' ')+' Missing data can look like a change. Check each backup before loading or upgrading.':'';
    const changed=counts.fewer+counts.more+counts.slots;
    cp('title').textContent=changed?quantity(changed,'changed row'):'Compare readings';
    cp('totals').textContent=counts.fewer+' with fewer items · '+counts.more+' with more · '+
      counts.slots+' with different slots · '+counts.same+' unchanged';
    controls();listPairs();
    cp('title').focus({preventScroll:true});
    cp('title').scrollIntoView?.({block:'start'});
  }
  function ready(r){
    before=r;
    cp('before').textContent=describe(r);
    cp('status').textContent='Earlier copy ready. Choose the later folder from the same world.';
    controls();
  }
  function present(side) {
    if(!delta)return;
    clearSingle();
    report(side==='Earlier'?before:after,examplePair,side);
    cp('return').hidden=false;
    $('clear').hidden=true;
  }
  function progress(msg){(phase?cp('status'):$('status')).textContent=msg;}
  function failed(msg) {
    if(phase==='later' && before && !examplePair) {
      phase=''; busy(false);cleanDelta();controls();
      cp('status').textContent=msg+' Earlier copy kept. Choose the later folder again.';
      return;
    }
    const comparing=!!phase;
    clear();
    (comparing?cp('status'):$('status')).textContent=msg;
  }
  function finish(r,example){
    const completed=phase;phase='';busy(false);controls();
    if(completed==='earlier'){
      ready(r);
      if(examplePair)run(exampleFiles('cp-after-data'),true,'later');
    } else if(completed==='later'){
      after=r;cp('after').textContent=describe(r);summarize();
    } else {
      single=example?null:r;controls();
      $('status').textContent='';report(r,example);
    }
  }
  function choose(side) {
    if(job || !supported || (side==='later'&&(!before||examplePair)))return;
    pending=side;
    cp('file').value='';
    cp('file').click();
  }
  cp('file').onchange=()=>{
    const files=Array.from(cp('file').files,file=>({file,path:file.webkitRelativePath}));
    const side=pending;pending='';cp('file').value='';
    if(!files.length || job || !side || (side==='later'&&(!before||examplePair)))return;
    run(files,false,side);
  };
  cp('first').onclick=()=>choose('earlier');
  cp('second').onclick=()=>choose('later');
  cp('use').onclick=()=>{
    if(!single||job)return;
    const previous=single;clear();ready(previous);openCompare();cp('second').focus();
  };
  cp('demo').onclick=()=>run(exampleFiles('cp-before-data'),true,'earlier');
  cp('clear').onclick=()=>{clear();cp('status').textContent='Both reports cleared.';cp(supported?'first':'demo').focus();};
  cp('stop').onclick=()=>{clear();cp('status').textContent='Stopped. Both reports cleared.';cp(supported?'first':'demo').focus();};
  cp('filter').onchange=cp('search').oninput=()=>listPairs();
  for(const [key,step] of [['back',-1],['next',1]])cp(key).onclick=()=>{
    listPairs(offset+step*perPage);cp('filter').focus();
  };
  cp('old').onclick=()=>present('Earlier');
  cp('new').onclick=()=>present('Later');
  cp('return').onclick=()=>{openCompare();cp('title').focus();};
  $('compare-jump').onclick=openCompare;
  window.addEventListener('hashchange',()=>{if(location.hash==='#compare')openCompare();});
  if(location.hash==='#compare')openCompare();
  controls();

  window.addEventListener('pagehide',()=>clear());
})();
