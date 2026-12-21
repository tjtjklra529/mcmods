(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(parent,tag,text,cls='')=>{
    const child=document.createElement(tag);
    if(cls) child.className=cls;
    child.textContent=text;
    parent.append(child);
    return child;
  };
  const labels={added:'Added in B',lost:'Empty in B',count:'Count changed',components:'Item data changed',replaced:'Replaced',fields:'Fields changed',same:'Unchanged',single:'Saved slot'};
  const marks={added:'+',lost:'−',count:'#',components:'≠',replaced:'↔',fields:'≠'};
  const changed=s=>Boolean(marks[s.kind]);
  const locationOf=s=>'Row '+s.row+' · Slot '+s.slot;
  const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
  const itemName=s=>s.empty?'Empty':s.id.split(':').pop().split('_').map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join(' ');
  const describe=s=>s.empty?'Empty':s.id+' × '+s.count;
  const cleanName=f=>f.name.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'');
  const shortName=s=>s.length>60?s.slice(0,30)+'…'+s.slice(-28):s;
  let a=null,b=null,demo=false,report=null,index=0,busy=null,rows=[];
  let cells=[],changes=[];
  function buttons(){
    $('open-a').disabled=!!busy;
    $('open-b').disabled=!!busy || !a || demo;
    $('reverse').disabled=!!busy || !b;
    $('clear').disabled=!busy && !a;
    $('example').disabled=!!busy || demo;
    $('name-a').textContent=a?shortName(cleanName(a)):'Choose a palette or .bak';
    $('name-b').textContent=b?shortName(cleanName(b)):'Optional second copy';
    $('name-a').title=a?cleanName(a):'';
    $('name-b').title=b?cleanName(b):'';
  }
  function message(){
    $('state').textContent=busy?'Reading local copies…':demo?'Example · Open copy A to start with your own files.':
      b?'Comparing A → B':a?'Viewing A · Open B to compare.':'Open copy A or try the example.';
  }
  function select(n,focus=false){
    index=n;
    cells.forEach((c,j)=>{
      c.tabIndex=n===j?0:-1;
      c.setAttribute('aria-pressed',String(n===j));
    });
    if(focus) cells[n].focus();
    const s=report.slots[n], box=$('inspect');
    box.replaceChildren();
    el(box,'h3',locationOf(s));
    el(box,'p',s.b?labels[s.kind]:s.a.empty?'Empty':'Saved item','hb-change '+s.kind);
    const cards=el(box,'div','','hb-cards');
    $('raw').open=false;
    $('fields').replaceChildren();
    for(const k of ['a','b']) {
      const t=s[k];
      if(!t) continue;
      const card=el(cards,'div','','hb-card');
      el(card,'span',k.toUpperCase(),'hb-letter');
      el(card,'strong',itemName(t));
      el(card,'small',t.empty?(t.id?'Stored as '+t.id+' × '+t.count:'No saved item'):t.id+' × '+t.count);
      el($('fields'),'h4','Copy '+k.toUpperCase());
      el($('fields'),'pre',t.text);
    }
    if(s.paths.length) {
      const heading=el($('fields'),'h4','Changed fields · '+s.keys.join(', '));
      const note=el($('fields'),'p','Showing up to eight changed paths.');
      const list=el($('fields'),'ul','');
      for(const path of s.paths) el(list,'li',path);
      $('fields').prepend(heading,note,list);
    }
  }
  function step(dir){
    if(!changes.length) return;
    const seq=dir===1?changes:changes.slice().reverse();
    select(seq.find(i=>dir*(i-index)>0)??seq[0]);
  }
  function render(){
    const {slots,a:left,b:right,notices}=report;
    changes=slots.flatMap((s,i)=>changed(s)?[i]:[]);
    $('report').hidden=false;
    $('summary').textContent=right?(changes.length?plural(changes.length,'changed slot'):'No saved changes'):plural(left.occupied,'occupied slot');
    $('totals').textContent='A · '+left.occupied+'/81 filled · '+left.format+(right?'   /   B · '+right.occupied+'/81 filled · '+right.format:'');
    $('notice').textContent=notices.join(' ');
    $('notice').hidden=!notices.length;
    $('prev').parentElement.hidden=!changes.length;
    $('legend').textContent=right?'+ Added   − Empty in B   ↔ Replaced   # Count   ≠ Data   • Occupied':'• Occupied   /   Select a slot to see its contents.';
    const grid=$('grid');
    grid.replaceChildren();
    for(let i=0;i<10;i++) el(grid,'span',i||'');
    cells=slots.map((s,i)=>{
      if(s.slot===1) el(grid,'span',s.row);
      const full=!s.a.empty || (s.b && !s.b.empty);
      const c=el(grid,'button',marks[s.kind] || (full?'•':''),s.kind+(full?' filled':''));
      c.title=locationOf(s)+' · '+describe(s.a)+(s.b?' → '+describe(s.b)+' · '+labels[s.kind]:'');
      c.setAttribute('aria-label',c.title);
      c.onclick=()=>select(i);
      c.onkeydown=e=>{
        const to={ArrowRight:i+1,ArrowLeft:i-1,ArrowUp:i-9,ArrowDown:i+9,Home:i-i%9,End:i-i%9+8}[e.key];
        if(Number.isInteger(to)) {e.preventDefault();select(Math.max(0,Math.min(80,to)),true);}
      };
      return c;
    });
    for(const option of $('show').options) option.disabled=!right && !['filled','all'].includes(option.value);
    $('find').value='';
    $('row').value='0';
    $('show').value=changes.length?'changes':left.occupied?'filled':'all';
    select(changes[0]??Math.max(0,slots.findIndex(s=>!s.a.empty)));
    filter();
  }
  function filter(){
    if(!report) return;
    const term=$('find').value.trim().toLowerCase().replace(/\s+/g,'_'),mode=$('show').value,r=+$('row').value;
    rows=report.slots.filter(s=>{
      if(r && r!==s.row) return false;
      if(term && ![s.a,s.b].some(t=>t && t.id.includes(term))) return false;
      if(mode==='filled') return !s.a.empty || (s.b && !s.b.empty);
      if(mode==='changes') return changed(s);
      if(mode==='data') return s.kind==='fields' || s.kind==='components';
      return mode==='all' || mode===s.kind;
    });
    $('results').replaceChildren();
    $('matches').textContent=rows.length?plural(rows.length,'slot')+' · Select a result to inspect it above.':'No matches. Try another row or show every slot.';
    $('save').disabled=!rows.length;
    for(const s of rows){
      const button=el($('results'),'button','','hb-result');
      el(button,'b','R'+s.row+' · S'+s.slot);
      el(button,'span',describe(s.a));
      if(s.b) {
        el(button,'span','→','hb-arrow');
        el(button,'span',describe(s.b));
        el(button,'strong',labels[s.kind],'hb-tag '+s.kind);
      }
      button.onclick=()=>{
        select((s.row-1)*9+s.slot-1,true);
        $('inspect').scrollIntoView({block:'center'});
      };
    }
  }
  function save(){
    const lines=['Praseodymium | Visible saved slots | '+(b?'A -> B':'A')+(demo?' | Example':''),''];
    for(const s of rows) lines.push(locationOf(s)+' | '+describe(s.a)+(b?' -> '+describe(s.b)+' | '+labels[s.kind]:''));
    const url=URL.createObjectURL(new Blob([lines.join('\n')+'\n'],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='Praseodymium-slots.txt';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function stop(){
    if(busy) { busy.terminate(); URL.revokeObjectURL(busy.sourceURL); busy=null; }
  }
  function clear(){
    stop();
    a=b=report=null;
    demo=false;
    cells=[]; changes=[]; rows=[];
    for(const id of ['inspect','fields','results','grid','issue','notice','totals','summary','matches']) $(id).replaceChildren();
    $('find').value=$('file-a').value=$('file-b').value='';
    $('issue').hidden=$('report').hidden=true;
    buttons();message();
  }
  function run(first,second=null,sample=false){
    stop();
    $('issue').hidden=true;
    function error(msg){
      stop();
      $('issue').textContent=msg+(report?' The previous view is still open.':'');
      $('issue').hidden=false;
      buttons();message();
    }
    let url;
    try {
      url=URL.createObjectURL(new Blob([$('worker').textContent],{type:'text/javascript'}));
      const worker=busy=new Worker(url);
      worker.sourceURL=url;
      worker.onmessage=({data})=>{
        if(worker!==busy) return;
        if(data.error) return error(data.error);
        stop();
        a=first; b=second; report=data.report; demo=sample;
        buttons();message();render();
      };
      worker.onerror=e=>{
        e.preventDefault();
        if(worker===busy) error('Local processing failed. Try opening the offline copy in a current browser.');
      };
      buttons();message();
      worker.postMessage([first,second]);
    } catch(_) {
      if(url) URL.revokeObjectURL(url);
      error('This browser blocked local processing. Open the offline copy in a current browser.');
    }
  }
  function example(){
    const make=()=>Array.from({length:9},()=>Array.from({length:9},()=>({})));
    const block=(name,count=64)=>({id:'minecraft:'+name,count});
    const old=make();
    for(const [row,names] of [[0,'oak_log oak_planks barrel spruce_trapdoor lantern ladder'],[1,'stone_bricks mossy_stone_bricks andesite cobblestone stone_brick_stairs'],[3,'glass white_stained_glass iron_bars'],[5,'sandstone sand torch'],[8,'grass_block moss_block oak_leaves']])
      names.split(' ').forEach((name,i)=>{old[row][i]=block(name);});
    const now=JSON.parse(JSON.stringify(old));
    now[0][4]={};
    now[1][2]=block('polished_andesite');
    now[3][7]=block('glass_pane',16);
    now[5][2].count=12;
    now[8][0].components={'minecraft:custom_data':{garden:1}};
    const file=(values,name)=>new File([JSON.stringify(values)],name);
    run(file(old,'Before · Garden'),file(now,'After · Garden'),true);
  }
  for(const name of ['a','b']) {
    const input=$('file-'+name);
    $('open-'+name).onclick=()=>input.click();
    input.onchange=()=>{
      const f=input.files[0]; input.value='';
      if(!f) return;
      if(name==='a') run(f,demo?null:b);
      else if(a && !demo) run(a,f);
    };
  }
  $('reverse').onclick=()=>run(b,a,demo);
  $('clear').onclick=()=>{clear();$('open-a').focus();};
  $('prev').onclick=()=>step(-1);
  $('next').onclick=()=>step(1);
  $('example').onclick=example;
  $('save').onclick=save;
  for(let i=1;i<=9;i++) el($('row'),'option','Row '+i).value=i;
  $('find').oninput=$('row').onchange=$('show').onchange=filter;
  if(location.protocol==='file:') $('offline').hidden=true;
  window.addEventListener('pagehide',clear);
  clear();
  example();
})();
