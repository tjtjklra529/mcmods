// The file defines the recipe set, item art and links for this page.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const api = window.QuarryTrip;
  const data = JSON.parse($('trip-data').textContent);
  const kits = [
    ['Cave kit',{rope_ladder:17,diamond_chisel:1,sediment_sieve:1}],
    ['Steel & slag',{stainless_steel_block:1,slag_block:1,ceramic_cream:2}],
    ['Limestone steps',{smooth_limestone_bricks_stairs:8,smooth_limestone_bricks_slab:4,smooth_limestone_bricks_wall:6}],
    ['Shulker armor',{shulker_camouflage_helmet:1,shulker_camouflage_chestplate:1,shulker_camouflage_leggings:1,shulker_camouflage_boots:1}]
  ];
  const parsed = api.decode(data,location.search);
  if (!parsed) { $('bad-link').hidden=false; return; }
  let {file,orders,stock,goal} = parsed;
  const batch=window.installShardPlan(n=>{
    if (!canRebuild() || n===goal) return;
    remember();
    goal=n;
    refresh();
  },n=>{
    if (!canRebuild() || n===orders.get(api.impurity)) return;
    remember();
    orders.set(api.impurity,n);
    const box=$('orders').querySelector('[data-key="'+api.impurity+'"]');
    box.value=n;
    refresh();
  });
  if (!new URLSearchParams(location.search).has('file')) orders = new Map(Object.entries(kits[0][1]));
  let book = data.sets[file.book], previous=null, version=0, clipboard='', url='';
  // An unsubmitted recipe is independent of the orders already in the list.
  let draft='rope_ladder';
  const labels = {
    'custom:armor':'Shulker Camouflage armor piece','custom:block':'Eligible full block',
    'custom:disguise':'Disguised Shulker armor','custom:dye':'Dye of your choice','custom:dyed_bindle':'Dyed Bindle',
    '#minecraft:leaves':'Any leaves','#minecraft:planks':'Any planks',
    '#minecraft:stone_tool_materials':'Stone tool material','#carryandquarry:hardened_concrete':'Hardened Concrete, any color',
    'carryandquarry:copper_nugget':'Carry & Quarry Copper Nugget',
    'minecraft:rabbit_foot':"Rabbit’s Foot",'minecraft:slime_ball':'Slimeball',
    'minecraft:bundle':'Minecraft Bundle','minecraft:netherite_upgrade_smithing_template':'Netherite Upgrade template'
  };
  const names = {crafting_shaped:'Crafting table',crafting_shapeless:'Crafting table',special:'Crafting table',
    chance:'Furnace',smelting:'Furnace',stonecutting:'Stonecutter',smithing:'Smithing table',smithing_transform:'Smithing table'};
  function name(id) {
    return labels[id] || data.names[id] || id.split(':').pop().replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
  }
  function title(key,source=book) {
    const r=source[key];
    if (r.optional) return name(r.out)+' · optional '+r.optional;
    return name(r.out)+(r.kind==='smelting'?' from '+name(r.slots[0]):r.kind==='chance'?' attempts':'');
  }
  function put(parent,tag,content,cls) {
    const el=document.createElement(tag);
    if (cls) el.className=cls;
    if (content!==undefined) el.textContent=content;
    parent.append(el);
    return el;
  }
  function say(id,txt='') {
    const el=$(id);
    el.textContent=txt;
    el.hidden=!txt;
  }
  function art(parent,id) {
    const material=id.startsWith('carryandquarry:')?id.replace(/_(stairs|wall|slab|button)$/,''):id;
    const img=(data.icons[id]||data.icons[material])?.find(v=>v.files.includes(file.id));
    if (img) {
      const el=put(parent,'img');
      el.alt=''; el.src=img.src;
    }
  }
  function recipeLink(key,n) {
    const params=new URLSearchParams({file:file.id,recipe:key,amount:n});
    if (key===api.impurity && goal>1) params.set('goal',goal);
    return '/quarry/?'+params;
  }
  function recipe(parent,key,n,label) {
    const a=put(parent,'a',label);
    const tooMany=n>api.limit(key);
    a.href=recipeLink(key,tooMany?1:n);
    if (tooMany) {
      // The book accepts up to 4,096 requested pieces. Show the real total
      // separately so opening one batch can't silently replace that number.
      a.before(label+' · ');
      a.textContent='View one batch';
      a.setAttribute('aria-label','View one batch for '+label);
    }
    return a;
  }
  const fileLabel=()=>file.loader+' '+file.game+' · #'+file.id;
  function setFile() {
    book=data.sets[file.book];
    $('file').value=String(file.id);
    $('details').href='/projects/carry-quarry/?q='+file.id+'#file-'+file.id;
    $('recipes').href='/quarry/?file='+file.id;
    $('source').href=file.url;
    $('install').hidden=!file.install;
    if (file.install) $('install').href=file.install;
    else $('install').removeAttribute('href');
    const item=$('item');
    item.replaceChildren();
    if (!Object.hasOwn(book,draft)) {
      const prompt=new Option('Choose a recipe','');
      prompt.disabled=true;
      item.add(prompt);
    }
    for (const k of Object.keys(book).sort((a,b)=>title(a).localeCompare(title(b),'en'))) item.add(new Option(title(k),k));
    item.value=Object.hasOwn(book,draft)?draft:'';
    labelUnit();
    $('kits').replaceChildren();
    for (const [label,kit] of kits) {
      const button=put($('kits'),'button');
      button.type='button';
      art(button,book[Object.keys(kit)[0]].out);
      put(button,'span',label);
      button.addEventListener('click',()=>{
        if (!canRebuild()) return;
        remember();
        orders=new Map(Object.entries(kit));
        stock.clear();
        render(label+' loaded. Undo restores the previous list.');
      });
    }
  }
  function labelUnit() {
    const recipe=book[$('item').value];
    $('amount').max=api.limit($('item').value);
    $('unit').textContent=recipe?.kind==='chance'?'Attempts':'Qty';
    $('add').querySelector('button').disabled=!recipe;
    if (recipe) {
      $('item').removeAttribute('aria-describedby');
      say('pick-error');
    } else {
      const source=Object.values(data.sets).find(set=>Object.hasOwn(set,draft));
      $('item').setAttribute('aria-describedby','pick-error');
      say('pick-error',title(draft,source)+' has no mod recipe in #'+file.id+'. Choose another recipe or switch back to add it.');
    }
  }
  function remember() {
    previous={file,orders:new Map(orders),stock:new Map(stock),draft,amount:$('amount').value,goal};
    $('undo').hidden=false;
  }
  function num(parent,label,n,low,high) {
    const input=put(parent,'input');
    input.type='number'; input.inputMode='numeric'; input.autocomplete='off';
    input.min=low; input.max=high; input.step='1';
    input.value=String(n);
    input.setAttribute('aria-label',label);
    return input;
  }
  function valid(el) {
    return !el.validity.badInput && (el.value===''?el.min==='0':/^\d+$/.test(el.value) &&
      Number(el.value)>=Number(el.min) && Number(el.value)<=Number(el.max));
  }
  const counts=()=>[...document.querySelectorAll('#orders input,#totals input')];
  function showProblem(el) {
    say('problem',el?'Check '+el.getAttribute('aria-label')+'. Enter a whole number from '+el.min+' to '+el.max+'.':'');
  }
  // The maps only hold valid counts. A rebuild during an invalid edit would
  // silently restore a prefix such as 500 when the player typed 5000.
  function canRebuild(discard) {
    const broken=counts().find(el=>!discard?.contains(el) && !valid(el));
    if (!broken) return true;
    if ($('parts').contains(broken)) $('parts').open=true;
    showProblem(broken);
    broken.focus();
    return false;
  }
  function makeOrders() {
    $('orders').replaceChildren();
    for (const [k,n] of orders) {
      const row=put($('orders'),'div',undefined,'trip-order');
      const icon=put(row,'span',undefined,'trip-icon');
      art(icon,book[k].out);
      if (!icon.childElementCount) { icon.textContent=String($('orders').childElementCount); icon.setAttribute('aria-hidden','true'); }
      const text=put(row,'div');
      const a=recipe(text,k,n,title(k));
      const note=put(text,'small');
      const input=num(row,'Quantity for '+title(k),n,1,api.limit(k));
      input.dataset.key=k;
      function update() {
        const r=book[k], want=orders.get(k);
        const size=r.yieldCount;
        note.textContent=r.kind==='chance'?'One roll per shard. No guaranteed drop.':
          r.optional?'Requires the '+r.optional+' world pack':size>1?'Makes '+size+' per batch':names[r.kind];
        a.href=recipeLink(k,want);
      }
      input.addEventListener('input',()=>{
        if (valid(input)) {
          if (orders.get(k)!==Number(input.value)) remember();
          orders.set(k,Number(input.value)); update();
        }
        refresh();
      });
      update();
      const remove=put(row,'button','×');
      remove.type='button'; remove.setAttribute('aria-label','Remove '+title(k));
      remove.addEventListener('click',()=>{
        if (!canRebuild(row)) return;
        const at=[...orders.keys()].indexOf(k);
        remember();
        orders.delete(k);
        render('Removed '+title(k)+'.');
        const next=$('orders').querySelectorAll('input');
        (next[Math.min(at,next.length-1)] || $('item')).focus();
      });
    }
  }
  function render(message='') {
    if (!orders.has(api.impurity)) goal=1;
    const before=stock.size, keep=api.plan(book,orders).eligible;
    for (const id of stock.keys()) if (!keep.has(id)) stock.delete(id);
    if (stock.size!==before) message+=' Removed supplies that no longer apply.';
    say('change',message.trim());
    if ($('item').value) say('pick-error');
    makeOrders();
    $('goods').replaceChildren(); $('intermediates').replaceChildren();
    $('parts').open=false;
    const loose=new Set([...orders.keys()].filter(k=>book[k].optional==='Mineral Packing').map(k=>book[k].slots[0]));
    const partIDs=new Set([...keep].filter(id=>!loose.has(id) && Object.values(book).filter(r=>r.optional!=='Mineral Packing' && r.out===id &&
      r.out.startsWith('carryandquarry:') && !['chance','special'].includes(r.kind)).length===1));
    for (const id of [...keep].sort((a,b)=>name(a).localeCompare(name(b),'en'))) {
      const isPart=partIDs.has(id);
      const row=put($(isPart?'intermediates':'goods'),'div',undefined,'trip-supply');
      row.dataset.id=id;
      const label=put(row,'div');
      art(label,id); put(label,'span',name(id));
      const input=num(row,name(id)+' on hand',stock.get(id)||0,0,999999);
      input.addEventListener('focus',()=>input.select());
      input.addEventListener('input',()=>{
        if (valid(input)) {
          if ((stock.get(id)||0)!==+input.value) remember();
          if (+input.value) stock.set(id,+input.value);
          else stock.delete(id);
        }
        refresh();
      });
      input.addEventListener('blur',()=>{ if (valid(input)) input.value=stock.get(id)||0; });
      if (isPart && stock.has(id)) $('parts').open=true;
      put(row,'b');
    }
    $('parts').hidden=!partIDs.size;
    refresh(false);
  }
  function syncRows(p) {
    let count=0,left=0;
    for (const row of document.querySelectorAll('.trip-supply[data-id]')) {
      const id=row.dataset.id,isPart=row.parentElement.id==='intermediates';
      const n=isPart?(p.steps.find(s=>book[s.key].out===id)?.output || 0):p.goods.get(id)||0;
      const need=p.demand.get(id)||0;
      row.hidden=!need && !stock.has(id) && !row.contains(document.activeElement);
      const qty=row.querySelector('b');
      qty.textContent=n || '✓';
      row.classList.toggle('covered',n===0);
      qty.setAttribute('aria-label',(isPart?'Craft ':'Need ')+n);
      const used=p.used.get(id)||0, have=stock.get(id)||0;
      const note=row.querySelector('small') || put(row.firstElementChild.lastElementChild,'small');
      const free=Math.min(need,p.recovered.get(id)||0);
      note.textContent=[free?free+' from crafting':'',have>used?used+' used':''].filter(Boolean).join(' · ');
      if (!isPart && need) { count++; if(n)left++; }
    }
    $('progress').textContent=!orders.size?'Your ingredients will appear here.':
      !left?'You have all the ingredients.':left+' of '+count+(count===1?' ingredient type':' ingredient types')+' left to gather';
    $('bar').style.width=(count?100*(count-left)/count:orders.size?100:0)+'%';
    $('goods').previousElementSibling.hidden=!count&&!$('goods').querySelector('[data-id]:not([hidden])');
  }
  function describe(map) {return [...map].map(([id,n])=>n+' × '+name(id)).join(', ');}
  function refresh(clear=true) {
    version++;
    if (clear) { say('change'); if ($('item').value) say('pick-error'); }
    say('copied'); $('manual').hidden=true;
    const fields=counts();
    for (const el of fields) el.setAttribute('aria-invalid',String(!valid(el)));
    const broken=fields.find(el=>!valid(el));
    $('totals').hidden=!orders.size;
    $('clear').disabled=!orders.size;
    $('reset').hidden=!stock.size && !broken;
    $('empty').hidden=!!orders.size;
    $('method').hidden=!orders.size||!!broken;
    $('copy').disabled=$('share').disabled=!!broken;
    $('supplies').classList.toggle('trip-invalid',!!broken);
    showProblem(broken);
    if (broken) {
      batch(0);
      $('progress').textContent='Fix the highlighted count to update your list.';
      $('bar').style.width='0%';
      say('extra');
      return;
    }
    const p=api.plan(book,orders,stock);
    const attempts=orders.get(api.impurity);
    const estimate=batch(attempts,goal);
    if (attempts) {
      const box=$('orders').querySelector('[data-key="'+api.impurity+'"]');
      box.closest('.trip-order').querySelector('a').href=recipeLink(api.impurity,attempts);
    }
    const path=api.encode(file.id,orders,stock,goal);
    history.replaceState(null,'',path);
    url=new URL(path,location.origin).href;
    syncRows(p);
    for (const [i,el] of [...$('kits').children].entries()) {
      const entries=Object.entries(kits[i][1]);
      el.setAttribute('aria-pressed',String(entries.length===orders.size && entries.every(([k,n])=>orders.get(k)===n)));
    }
    const lines=['Carry & Quarry · '+fileLabel(),file.name,'','Set aside'];
    for (const [k,n] of orders) lines.push(n+' × '+title(k));
    lines.push('','Gather');
    if (!p.goods.size) lines.push('All ingredients covered.');
    for (const [id,n] of p.goods) lines.push(n+' × '+name(id));
    if (p.used.size) lines.push('','Use from supplies',describe(p.used));
    lines.push('','Craft in order');
    $('steps').replaceChildren();
    let furnace=0,bottles=0;
    for (const [i,s] of p.steps.entries()) {
      const r=book[s.key], row=put($('steps'),'li');
      const count=r.kind==='chance'?s.runs:s.output;
      const desc=r.kind==='chance'?count+(count===1?' attempt':' attempts')+' at '+name(r.out):count+' × '+title(s.key);
      recipe(row,s.key,count,desc);
      const operation=(r.optional==='Mineral Packing'?'2×2 crafting':names[r.kind])+' · '+s.runs+(s.runs===1?' run':' runs');
      put(row,'small',operation);
      lines.push((i+1)+'. '+desc+' · '+operation);
      if (['smelting','chance'].includes(r.kind)) furnace+=s.runs;
      if (s.key==='petrified_steel_block') bottles+=s.runs;
    }
    const slag='carryandquarry:slag', total=p.recovered.get(slag)||0;
    const use=Math.min(total,p.demand.get(slag)||0);
    say('recover',total?'Collect '+total+' Slag from the crafting grid as you make Steel Ingots.'+
      (use?' Use '+use+' later in this list.':''):'');
    say('fuel',furnace?'Bring fuel for '+furnace+' furnace '+(furnace===1?'operation.':'operations.'):'');
    const spare=new Map(p.spare);
    if (bottles) spare.set('minecraft:glass_bottle',bottles);
    say('extra',spare.size?'Left over after crafting · '+describe(spare):'');
    $('tips').replaceChildren();
    const keys=new Set(p.steps.map(s=>s.key));
    function tip(yes,text) { if (yes) put($('tips'),'p',text); }
    if (keys.has('rope_ladder') && book.rope_ladder.kind==='crafting_shapeless') {
      const row=put($('tips'),'p','For eight Rope Ladders, fill one column with three pieces of string and the next with three sticks. Leave the third column empty to avoid the bow pattern. ');
      const params=new URLSearchParams({mc:file.game,loader:file.loader,file:file.id});
      put(row,'a','Plan your descent').href='https://wiki.mcmods.esmp.app/mods/carry-quarry/?'+params+'#plan-your-descent';
      params.set('grid','ST-ST-ST-');
      params.set('ladders',orders.get('rope_ladder'));
      params.set('bows','0');
      const fix=put($('tips'),'p','The optional Rope Ladder Fix requires those two columns, in either order. ');
      put(fix,'a','Compare ladders and bows').href='https://wiki.mcmods.esmp.app/mods/carry-quarry/?'+params+'#rope-ladder-fix';
    }
    if ([...keys].some(k=>book[k].optional==='Mineral Packing')) {
      const row=put($('tips'),'p','Fill a 2×2 square with four plain Salt or four plain Limestone Powder. Crafting can erase names and custom data. Check recipe book autofill. ');
      put(row,'a','Plan a mineral batch').href=file.mineralGuide;
      const pack=put($('tips'),'p','The host installs the optional ZIP in the world’s datapacks folder. ');
      put(pack,'a','Get Mineral Packing for '+file.game).href=file.mineralPack;
      tip(keys.has('salt')||keys.has('limestone_powder'),'Packing reserves loose items first. Unpacking uses separate blocks.');
    }
    function refiningGuide(method,batch) {
      const guide=new URL(file.glassGuide);
      guide.searchParams.set('batch',batch);
      guide.searchParams.set('method',method);
      if(method==='furnace')guide.searchParams.set('shards',attempts);
      return guide.href;
    }
    if (attempts) {
      const row=put($('tips'),'p','Each furnace attempt costs a shard, even when it fails. ');
      put(row,'a','Compare with optional crafting').href=refiningGuide('furnace',goal);
    }
    if (orders.has('glass_refining')) {
      const row=put($('tips'),'p','For the crafting recipe, the host puts the optional ZIP in the world’s datapacks folder. ');
      put(row,'a','Get Glass Refining for '+file.game).href=file.glassPack;
      const instruction=put($('tips'),'p','Place one Oxidizer Reagent in the center and eight Glass Shards around it. ');
      put(instruction,'a','Check the crafting batch').href=refiningGuide('table',orders.get('glass_refining'));
      tip(attempts,'The furnace attempts and table recipes in this list spend separate shards. Remove either order to plan just one route.');
    }
    if (estimate) lines.push(estimate,'One independent 1 in 1,000 roll per shard. You may get none.');
    tip(keys.has('ceramic_cream'),book.ceramic_cream.slots.includes('#minecraft:leaves')?
      'Use leaf blocks for Ceramic Cream in this file.':'Use Leaf Litter for Ceramic Cream in this file.');
    tip(keys.has('petrified_steel_block'),'Place Petrified Steel carefully. It is unbreakable in ordinary Survival play.');
    tip(keys.has('bindle')||keys.has('bindle_dyeing')||keys.has('shulker_disguise')||keys.has('copper_ingot_from_nuggets')||keys.has('bundle'),
      'Supply bundles, bindles, armor and copper separately when listed as ingredients. The items you asked to keep are reserved.');
    tip(keys.has('shulker_disguise'),'A disguise consumes the full block. Use a plain spare with no stored items or custom data. A saved jukebox item can lose the disc inside. Shulker Camouflage armor gives no protection.');
    tip([...keys].some(k=>k.startsWith('shulker_camouflage_')),'The suit costs 24 Shulker Shavings and gives no armor points. Disguising all four pieces consumes four additional full blocks.');
    tip(keys.has('copper_ingot_from_nuggets'),'Use Copper Nuggets from Carry & Quarry.');
    for (const el of [$('recover'),$('fuel'),...$('tips').children,$('extra')]) {
      const guide=el.querySelector('a');
      if (el.textContent) lines.push(el.textContent+(guide?' · '+guide.href:''));
    }
    lines.push('',url);
    clipboard=lines.join('\n');
  }
  for (const isCurrent of [true,false]) {
    const group=put($('file'),'optgroup');
    group.label=isCurrent?'Current files':'Earlier files';
    for (const f of data.files.filter(f=>f.current===isCurrent)) {
      group.append(new Option(f.loader+' '+f.game+' · #'+f.id+' · '+f.channel,f.id));
    }
  }
  $('file').addEventListener('change',()=>{
    if (!canRebuild()) { $('file').value=String(file.id); return; }
    const chosen=data.files.find(f=>String(f.id)===$('file').value);
    const target=data.sets[chosen.book];
    const missing=[...orders.keys()].filter(k=>!Object.hasOwn(target,k)).map(k=>title(k));
    if (missing.length) {
      $('file').value=file.id;
      say('change','Kept '+fileLabel()+'. Remove '+missing.join(', ')+' first. This file change would lose '+(missing.length===1?'that recipe.':'those recipes.'));
      return;
    }
    remember();
    file=chosen; setFile();
    render('Recalculated for '+fileLabel()+'. Check the ingredients before crafting.');
  });
  $('item').addEventListener('change',()=>{
    if ($('item').value) {
      draft=$('item').value;
      $('item').querySelector('option[value=""]')?.remove();
    }
    labelUnit();
  });
  $('amount').addEventListener('input',()=>{ if ($('item').value) say('pick-error'); });
  $('add').addEventListener('submit',event=>{
    event.preventDefault();
    if (!canRebuild()) return;
    const k=$('item').value,input=$('amount'), n=Number(input.value);
    if (!Object.hasOwn(book,k)) { labelUnit(); return; }
    draft=k;
    const total=(orders.get(k)||0)+n;
    if (!valid(input) || total>api.limit(k)) {
      say('pick-error','Use a whole number. The total for this recipe must be between 1 and '+api.limit(k).toLocaleString('en-US')+'.');
      return;
    }
    remember(); orders.set(k,total);
    render('Added '+n+' × '+title(k)+'.');
    input.value='1';
  });
  $('undo').addEventListener('click',()=>{
    if (!previous || !canRebuild()) return;
    ({file,orders,stock,draft,goal}=previous);
    $('amount').value=previous.amount;
    previous=null;
    $('undo').hidden=true;
    setFile(); render('Previous list restored.'); $('item').focus();
  });
  $('clear').addEventListener('click',()=>{
    remember(); orders.clear(); stock.clear(); render('List cleared.'); $('item').focus();
  });
  $('reset').addEventListener('click',()=>{
    if (!canRebuild($('totals'))) return;
    remember(); stock.clear(); render('Supplies reset.'); $('undo').focus();
  });
  async function copy(value) {
    const at=++version;
    $('manual').hidden=true;
    try {
      await navigator.clipboard.writeText(value);
      if (at===version) say('copied','Copied');
    } catch {
      if (at!==version) return;
      say('copied');
      $('manual').hidden=false;
      $('clip').value=value; $('clip').focus(); $('clip').select();
    }
  }
  $('copy').addEventListener('click',()=>copy(clipboard));
  $('share').addEventListener('click',()=>copy(url));
  $('planner').hidden=$('release').hidden=false;
  setFile();
  render();
})();
