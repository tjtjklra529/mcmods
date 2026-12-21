(()=>{
  'use strict';
  const $=n=>document.getElementById('f-'+n);
  const el=(parent,tag,text,cls)=>{
    const node=document.createElement(tag); if (text!=null) node.textContent=text;
    if(cls) node.className=cls;
    parent.append(node);return node;
  };
  const page='https://mcmods.esmp.app/fletching/';
  const data=JSON.parse(document.getElementById('example-data').textContent);
  const api=fletcher(data), {pretty,trim,finishMap,keys}=api;
  const choose=(select,value,name)=>{el(select,'option',name||pretty(value)).value=value;};
  const text=(key,value)=>$(key).textContent=value;
  const reset=key=>$(key).replaceChildren();
  const each=(sel,fn)=>document.querySelectorAll('#fletch '+sel).forEach(fn);
  const round=n=>Number(n.toFixed(3));
  const split=(count,s)=>count+' '+s+(count===1?'':'s');
  const presets={
    cave:api.initial(),
    ice:{type:'arrows',qty:32,core:'iron_nugget',shaft:'stick',effects:['snowball','iron_ingot'],dyes:['blue_dye']},
    skip:{type:'shots',qty:12,core:'prismarine_shard',shaft:'stick',effects:['slime_ball','wind_charge'],dyes:[]}
  };
  const hints={
    arrows:'One shaft and feather make eight arrows. Add effects to the tip first.',
    shots:'Each shot uses one core. The item appears as Flint in your inventory.',
    rework:'Start with ordinary arrows. Each one needs its own ingredients.'
  };
  const meanings={
    bounce:'Up to three bounces off blocks. Each bounce keeps 80% of the incoming speed.',
    knockback:'Adds a horizontal push on impact.',
    weight:'Raises the damage value and gravity. Reduces speed.',
    swift:'Raises launch speed by 15% before the cap.',
    frost:'Adds freezing and 6 seconds of Slowness I.',
    glow:'Outlines a target for 10 seconds.',fire:'Ignites a target for 4 seconds.',
    blindness:'Applies Blindness for 3 seconds.',levitation:'Applies Levitation for 2 seconds.',
    slow:'Applies Slowness I for 6 seconds.',poison:'Applies Poison I for 4 seconds.',
    weakness:'Applies Weakness I for 6 seconds.'
  };
  const titles={arrows:'Arrow',shots:'Shot',rework:'Arrow'};
  const simple=id=>id.replace(/_dye$/,'');
  const modes=[...document.querySelectorAll('#fletch [data-mode]')];
  let p,calc,revision=0;
  for(const id of api.coreMap.keys())choose($('core'),id);
  for(const id of api.shaftMap.keys())choose($('shaft'),id);
  for(const [id,n] of Object.entries(api.forms))choose($('form'),id,n);
  for(const potion of api.potions)choose($('brew'),potion.toLowerCase().replaceAll(' ','_'),potion);
  for(const k of ['dye1','dye2']) {
    choose($(k),'','None');
    for(const id of api.dyeMap)choose($(k),id,pretty(simple(id)));
    $(k).onchange=()=>{
      p.dyes=[$('dye1').value,$('dye2').value].filter(Boolean);
      update();
    };
  }
  for(const m of [...keys.values()].sort((a,b)=>a.name.localeCompare(b.name,'en'))){
    const button=el($('effects'),'button',m.name);
    button.dataset.key=m.effect;button.title=meanings[m.effect];
    button.onclick=()=>{
      const i=p.effects.findIndex(id=>finishMap.get(id).effect===m.effect);
      if(i>=0)p.effects.splice(i,1);
      else if(p.effects.length<3)p.effects.push(trim(m.items[0]));
      update();
    };
  }
  for(const b of modes)b.onclick=()=>{p.type=b.dataset.mode;update();};
  each('[data-example]',b=>b.onclick=()=>load(presets[b.dataset.example]));
  $('reset').onclick=()=>load({...api.initial(),shaft:'stick',effects:[]});
  $('core').onchange=()=>{p.core=$('core').value;update();};
  $('shaft').onchange=()=>{p.shaft=$('shaft').value;update();};
  $('qty').oninput=()=>{if($('qty').validity.valid)p.qty=$('qty').valueAsNumber;update(false);};
  const potion=()=>$('form').value+'~'+$('brew').value;
  function refreshBrew(){
    const duplicate=p.effects.includes(potion()),full=p.effects.length===3;
    $('add').disabled=duplicate||full;
    text('potionnote',duplicate?'That bottle is already in this recipe.':full?'Remove an effect to add a potion.':'Choose an ordinary brew without extended duration or extra strength.');
  }
  $('brew').onchange=$('form').onchange=refreshBrew;
  $('add').onclick=()=>{
    if(!p.effects.includes(potion()) && p.effects.length<3){p.effects.push(potion());update();}
  };
  function renderChosen(){
    const prior=document.activeElement?.id;
    reset('chosen');
    p.effects.forEach((id,i)=>{
      const m=finishMap.get(id),row=el($('chosen'),'div',null,'f-choice');
      const name=el(row,m.potion?'strong':'label',m.potion?'Brew':m.name);
      if(m.potion){el(row,'span',m.name);}
      else{
        const sel=el(row,'select');sel.id=name.htmlFor='f-material'+i;
        for(const v of m.items)choose(sel,trim(v));
        sel.value=id;sel.onchange=()=>{p.effects[i]=sel.value;update();};
      }
      const clear=el(row,'button','×');
      clear.id='f-clear'+i;
      clear.setAttribute('aria-label','Remove '+m.name);
      clear.onclick=()=>{
        p.effects.splice(i,1);update();
        (m.potion?$('form'):$('effects').querySelector('[data-key="'+m.effect+'"]')).focus({preventScroll:true});
      };
    });
    if(prior?.startsWith('f-material'))document.getElementById(prior)?.focus({preventScroll:true});
  }
  function card(){
    const {core,stat,arrow,make,upgrade,count,shaft,mods}=calc;
    text('card-label',upgrade?'Ordinary arrow · Reworked':make?shaft.name+' shaft':'Slingshot ammunition');
    text('count','× '+count);
    text('name',upgrade?'Reworked arrow':core.name+' '+titles[p.type].toLowerCase());
    $('arrow').setAttribute('display',arrow?'inline':'none');
    $('pellet').setAttribute('display',arrow?'none':'inline');
    $('chip').setAttribute('fill','#'+core.color);$('head').setAttribute('fill','#'+core.color);
    $('wood').setAttribute('fill',make?({bamboo:'#c6d66b',blaze_rod:'#ff9843',breeze_rod:'#a7dcee'}[p.shaft]||'#f3ce8b'):'#f3ce8b');
    reset('stats');
    for(const [k,v] of [[arrow?'Arrow base':'Raw damage',round(stat.damage)],['Speed',round(stat.speed)+'×'],['Gravity',round(stat.gravity)+'×']]){
      const cell=el($('stats'),'div');el(cell,'dt',k);el(cell,'dd',v);
    }
    text('caveat',arrow?'Arrow base is a damage coefficient. Actual hits depend on speed.':'Raw damage assumes a full draw before armor and other effects.');
    reset('notes');
    const note=(title,body)=>{
      const li=el($('notes'),'li');el(li,'strong',title+' ');li.append(body);
    };
    if(shaft?.burning)note('Blaze rod',mods.some(m=>m.effect==='fire')?'Its 3 seconds of fire do not stack with Burning.':'Ignites a target for 3 seconds without using an effect slot.');
    for(const m of mods){
      if(m.potion)note(m.name,/Harming|Healing/.test(m.name)?'Instant effect at half potency.':'One eighth of the original duration, up to 20 seconds.');
      else note(m.name,meanings[m.effect]);
    }
    if(p.dyes.length)note('Trail dyes',p.dyes.map(id=>pretty(simple(id))).join(' + '));
  }
  function route(s){
    if(s.kind==='finish')return ['Left · Flint',['Top','Lower left','Lower right']];
    if(s.kind==='assemble')return ['Right · Arrow',['Top right','Center','Lower left']];
    return ['Right · Arrow',['Top right','Center','Lower left']];
  }
  function steps(){
    const {make,upgrade,count,bill,steps,bottles,batches}=calc;
    const surplus=count-p.qty;
    text('batches',split(batches,'set'));
    reset('items');
    for(const [name,n] of bill){
      const item=el($('items'),'li');el(item,'strong',n+'×');item.append(name);
    }
    text('returns',[
      surplus>0?'Makes '+count+' arrows, '+surplus+' more than requested.':'',
      bottles?'You get '+split(bottles,'glass bottle')+' back.':''
    ].filter(Boolean).join(' '));
    reset('steps');
    text('repeats','Right-click a fletching table without sneaking. '+(batches===1?'Make one set.':'Make '+batches+' sets. Each step below shows one set.'));
    steps.forEach((s,i)=>{
      const [side,positions]=route(s);
      const li=el($('steps'),'li');
      el(li,'h3',(i+1)+'. '+side);
      const order=s.kind==='upgrade'?[2,0,1]:[0,1,2];
      for(const j of order){
        const row=el(li,'p');el(row,'span',positions[j]);el(row,'strong',s.slots[j]||'Leave empty');
      }
      el(li,'p','Take '+s.output,'f-take');
    });
    text('advice',upgrade?'Place the arrow in the lower left first. Tipped and spectral arrows cannot go in that slot.':
      make?'Place the tip in the upper right by hand. Shift-click sends it to the left panel. Leave room in your inventory for all eight arrows.':
      'For these releases, hold the empty slingshot in your main hand and your chosen shot in your offhand so the quiver does not take priority.');
  }
  function update(rebuild=true){
    revision++;
    $('manual').hidden=$('alert').hidden=true;text('feedback','');
    for (const b of modes)b.setAttribute('aria-pressed',String(p.type===b.dataset.mode));
    $('corewrap').hidden=p.type==='rework';$('shaftwrap').hidden=p.type!=='arrows';
    $('core').value=p.core;$('shaft').value=p.shaft;
    text('how',hints[p.type]);
    $('dye1').value=p.dyes[0]||'';$('dye2').value=p.dyes[1]||'';
    $('dye2').disabled=!p.dyes[0];
    const valid=$('qty').validity.valid;
    $('number').hidden=valid;$('qty').setAttribute('aria-invalid',String(!valid));
    text('cap',p.effects.length+' of 3');
    each('[data-key]',b=>{
      const active=p.effects.some(id=>finishMap.get(id).effect===b.dataset.key);
      b.setAttribute('aria-pressed',String(active));b.disabled=!active&&p.effects.length===3;
    });
    if(rebuild)renderChosen();
    refreshBrew();
    calc=api.calculate(p);
    const error=valid?calc.status:$('number').textContent;
    $('result').hidden=$('recipe').hidden=!!error;
    $('link').disabled=$('save').disabled=!!error;
    $('link').previousElementSibling.hidden=!!error;
    if(error){
      reset('items');text('batches','');text('returns',error);text('live',error);return;
    }
    card();steps();
    text('live',$('name').textContent+', '+calc.count+' total. '+$('cap').textContent+' effects.');
  }
  function load(value){
    p={...value,dyes:[...value.dyes],effects:[...value.effects]};
    $('qty').value=p.qty;
    $('extras').open=!!p.dyes.length||p.effects.some(id=>finishMap.get(id).potion);
    update();
  }
  const link=()=>page+'#'+api.encode(p);
  function ticket(){
    const rows=['Useful Stuff · Survival Tools 0.0.1 · Minecraft 26.1.2',$('name').textContent+' × '+calc.count,
      $('card-label').textContent,'','Bring',...calc.bill.map(([id,n])=>n+' × '+id),$('returns').textContent,
      '',$('repeats').textContent];
    calc.steps.forEach((s,i)=>{
      const [side,positions]=route(s);
      rows.push('',(i+1)+'. '+side);
      for(const j of s.kind==='upgrade'?[2,0,1]:[0,1,2])rows.push(positions[j]+' — '+(s.slots[j]||'Leave empty'));
      rows.push('Take '+s.output);
    });
    rows.push('',$('advice').textContent,'',link());
    return rows.join('\n')+'\n';
  }
  $('save').onclick=()=>{
    const url=URL.createObjectURL(new Blob([ticket()],{type:'text/plain;charset=utf-8'}));
    const a=el(document.body,'a'); a.href=url;a.download='useful-stuff-'+p.type+'-'+calc.count+'.txt';a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
    text('feedback','List prepared with steps for each set.');
  };
  $('link').onclick=async()=>{
    const version=revision,url=link();
    $('manual').hidden=true;
    try{
      await navigator.clipboard.writeText(url);
      if(version===revision)text('feedback','Recipe link copied.');
    }catch{
      if(version!==revision)return;
      $('manual').value=url;$('manual').hidden=false;$('manual').focus();$('manual').select();
      text('feedback','Copy the selected link to share these exact ingredients.');
    }
  };
  function open(){
    const hash=location.hash.slice(1);
    if(['f-work','f-recipe','get-tools','main'].includes(hash)){
      if(!p)load(api.initial());
      return;
    }
    const value=api.decode(hash);
    load(value||api.initial());
    if(hash&&!value){
      $('alert').hidden=false;
      text('alert','This recipe link is incomplete or out of date. Showing the cave scout example instead.');
    }
  }
  window.addEventListener('hashchange',open);
  open();
  $('work').hidden=false;
})();
