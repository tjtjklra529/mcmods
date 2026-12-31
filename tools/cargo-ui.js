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
  function report(r,example) {
    records=r.hits; tally();
    const partial = r.issues>0 || r.total>records.length;
    $('source').textContent=[example?'Example world':'World copy',r.version?'Java '+r.version:'Version unverified',partial?'Partial check':''].filter(Boolean).join(' · ');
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
  }
  function clear(message='') {
    busy(false);
    records=[]; limit=20;
    $('folder').value=$('query').value=''; $('filter').value='all';
    $('report').hidden=true; $('recovery').open=false;
    $('drop-alert').hidden=true;
    $('drop-lead').textContent='';
    $('drop-unknown').hidden=$('drop-jump').hidden=true;
    for (const id of ['source','heading','stats','caution','issue-title','remaining','count','finds','errors']) $(id).replaceChildren();
    $('status').textContent=message;
  }
  function run(files,example) {
    clear('Reading the '+(example?'example':'selected copy')+' on this device…');
    try {
      const blob=new Blob([$('worker').textContent],{type:'text/javascript'});
      const url=URL.createObjectURL(blob);
      try { job=new Worker(url); } finally { URL.revokeObjectURL(url); }
      const active=job;
      busy(true);
      active.onerror=active.onmessageerror=()=>{ if (active===job) clear('Check interrupted. Try a current desktop browser.'); };
      active.onmessage=({data})=>{
        if (job!==active) return;
        if (data.error) return clear(data.error);
        if (data.progress) {
          const [i,n,total]=data.progress;
          $('status').textContent='Read '+i+' of '+quantity(n,'file')+' · '+quantity(total,'record')+' found so far';
          return;
        }
        busy(false); $('status').textContent='';
        report(data.report,example);
      };
      active.postMessage(files);
    } catch { clear('Your browser could not start a local check. Try a current desktop browser.'); }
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
  function loadExample(id){
    const example=JSON.parse($(id==='bridge'?'example-data':id).textContent);
    // Two built-in synthetic examples only. Never combine user files.
    if(id==='bridge')example['level.dat']=JSON.parse($('holds-example').textContent)['level.dat'];
    const files=Object.entries(example).map(([name,data])=>{
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      return {path:'Example/'+name,file:new File([bytes],name.split('/').pop())};
    });
    run(files,true);
  }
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
  window.addEventListener('pagehide',()=>clear());
})();
