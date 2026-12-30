// Menu keys are recipe paths. A single block can have two different furnace recipes.
(() => {
  'use strict';
  const impurity='amorphous_impurity';
  const limit=key=>key===impurity?100000:4096;
  function plan(book, key, amount) {
    if (!Object.hasOwn(book, key) || !Number.isInteger(amount) || amount < 1 || amount > limit(key)) return null;
    const root = book[key];
    const chance = root.kind === 'chance';
    const rounds = chance ? amount : Math.ceil(amount / root.yieldCount);
    const goods = new Map(), spares = new Map(), work = new Map();
    // Only expand unique, deterministic mod recipes. Keep copper ingots, vanilla
    // bundles, tags and custom equipment as supplies the player can already own.
    const options = new Map();
    for (const [k,r] of Object.entries(book)) {
      // Packing and unpacking are inverse operations. Pack only when explicitly ordered.
      if (r.optional==='Mineral Packing') continue;
      if (!r.out.startsWith('carryandquarry:') || r.kind === 'special' || r.kind === 'chance') continue;
      options.set(r.out, options.has(r.out) ? null : k);
    }
    const add = (map, id, n) => map.set(id, (map.get(id) || 0) + n);
    function make(k, runs, path) {
      if (path.includes(k)) throw Error('Circular recipe ' + k);
      const r = book[k], inputs = new Map();
      for (const id of r.slots) if (id) add(inputs, id, runs);
      for (const [id,n] of inputs) {
        const part = r.optional==='Mineral Packing' ? null : options.get(id);
        if (!part) { add(goods, id, n); continue; }
        const used = Math.min(n, spares.get(id) || 0);
        add(spares, id, -used);
        if (n === used) continue;
        const batch = book[part].yieldCount, times = Math.ceil((n - used) / batch);
        make(part, times, path.concat(k));
        add(spares, id, times * batch - (n - used));
      }
      add(work,k,runs);
    }
    make(key, rounds, []);
    const steps = [...work].map(([key,runs])=>({key,runs,output:book[key].yieldCount*runs}));
    return {rounds, output:root.yieldCount*rounds, chance, goods, steps,
      spare:[...spares].filter(([,n]) => n > 0)};
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = {plan}; return; }
  const $ = id => document.getElementById('q-'+id);
  const data = JSON.parse($('data').textContent);
  const file = $('file'), item = $('item'), amount = $('amount'), search = $('search');
  const files = data.files;
  const params=new URLSearchParams(location.search);
  const badGoal=params.has('goal') && (params.get('recipe')!==impurity ||
    !/^[1-9]\d?$/.test(params.get('goal')) || Number(params.get('goal'))>64);
  const ambiguous=badGoal || ['file','recipe','amount','goal'].some(k=>params.getAll(k).length>1);
  let goal=ambiguous ? 1 : Number(params.get('goal') ?? 1);
  const batch=window.installShardPlan(n=>{goal=n;show();},n=>{amount.value=n;show();});
  // Keep the intended key even while the selected release has no such recipe.
  let wanted=ambiguous ? '' : params.get('recipe') ?? 'steel_ingot';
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
  function text(id, value) { $(id).textContent = value; }
  function put(parent, tag, content) {
    const child = document.createElement(tag);
    if (content) child.textContent = content;
    parent.append(child);
    return child;
  }
  function picture(parent,id) {
    const image = data.icons[id]?.find(v=>v.files.includes(Number(file.value)));
    if (!image) return false;
    const img = put(parent, 'img');
    img.src = image.src;
    img.alt = '';
    return true;
  }
  function selected() { return files.find(f=>String(f.id) === file.value); }
  function title(r) {
    if (r.optional) return name(r.out)+' · optional '+r.optional;
    if (r.kind==='chance') return name(r.out)+' · furnace attempts';
    return name(r.out)+(r.kind === 'smelting' ? ' · from '+name(r.slots[0]) : '');
  }
  function clean(s) { return s.toLowerCase().replaceAll(/[_:./-]+/g,' ').trim(); }
  function choose(recommended) {
    const set = data.sets[selected()?.book] || {};
    const terms = clean(search.value).split(/\s+/);
    const choices = Object.keys(set).filter(key => {
      const r = set[key];
      const index = clean([key, name(r.out),r.out,names[r.kind], ...r.slots.filter(Boolean).map(name)].join(' '));
      return terms.every(t=>index.includes(t));
    }).sort((a,b)=>title(set[a]).localeCompare(title(set[b]),'en'));
    item.replaceChildren();
    const unavailable = !search.value && !Object.hasOwn(set,recommended);
    if (choices.length && unavailable) {
      const prompt = new Option('Choose a recipe','');
      prompt.disabled = true;
      item.add(prompt);
    }
    for (const key of choices) item.add(new Option(title(set[key]), key));
    if (choices.includes(recommended)) item.value = recommended;
    else if (unavailable) item.value = '';
    if (item.value) wanted = item.value;
    item.disabled = !choices.length;
  }
  function needs(r) {
    const costs = new Map();
    for (const id of r.slots) if (id) costs.set(id,(costs.get(id) || 0)+1);
    return costs;
  }
  function diagram(key,r) {
    const costs = needs(r), keys = [...costs.keys()];
    const grid = $('diagram');
    grid.replaceChildren();
    const matrix = names[r.kind] === 'Crafting table';
    grid.className = matrix ? 'q-grid' : 'q-line';
    // The released ladder is shapeless, including two layouts that also match a bow.
    // Reorder only the displayed example. Keep the archived slots for all counts.
    const slots = key === 'rope_ladder' && r.kind === 'crafting_shapeless'
      ? Array.from({length:3},()=>['minecraft:string','minecraft:stick','']).flat() : r.slots;
    const n = matrix ? 9 : slots.length;
    for (let i=0; i<n; i++) {
      const id = slots[i];
      const slot = put(grid,'span');
      if (!id) continue;
      if ((key===impurity||r.optional) && picture(slot,id)) {
        slot.title=name(id);
        continue;
      }
      slot.dataset.swatch = keys.indexOf(id);
      slot.textContent = String.fromCharCode(65+keys.indexOf(id));
      slot.title = name(id);
    }
    $('cost').replaceChildren();
    keys.forEach((id,i)=>{
      const row = put($('cost'),'li');
      const badge=put(row,'span',String.fromCharCode(65+i));
      badge.dataset.swatch = i;
      if (r.optional) { badge.textContent=''; picture(badge,id); }
      else if (key===impurity && grid.querySelector('img')) badge.hidden=true;
      badge.setAttribute('aria-hidden','true');
      put(row,'b',costs.get(id)+' × '); row.append(name(id));
    });
  }
  function notes(key,r,f,qty) {
    const kind = r.kind;
    let hint = 'Use one slot per ingredient. Any arrangement works.';
    if (kind === 'crafting_shaped') {
      hint = r.optional==='Mineral Packing' ? 'Fill the 2×2 inventory grid or any corner of a crafting table. Leave other slots empty.' : {
        bundle:'Put string directly above leather.',
        glass_refining:'Place an Oxidizer Reagent in the center and fill the other eight slots with Glass Shards.',
        shulker_camouflage_helmet:'Fill the top row, then put a shaving at each end of the middle row.',
        shulker_camouflage_boots:'Place two shavings down the left column and two down the right. Leave the middle empty.',
        shulker_camouflage_chestplate:'Fill every slot except the top center.',
        shulker_camouflage_leggings:'Fill the outer columns and add one shaving in the top center.'
      }[key];
    } else if (kind === 'stonecutting') {
      hint = 'Put the block in a stonecutter, then select the button.';
    } else if (kind === 'smithing') {
      hint = 'Put the Diamond Chisel on the left and the Netherite Ingot on the right. This version needs no template.';
    } else if (kind === 'smithing_transform') {
      hint = 'From left to right, use the upgrade template, Diamond Chisel and Netherite Ingot.';
    } else if (kind === 'smelting') {
      hint = 'Smelt one block per operation. Allow 200 ticks per block and bring fuel.';
    } else if (kind === 'chance') {
      hint = 'Smelt one Glass Shard per attempt. It takes 200 ticks at normal speed. The shard is consumed even if the furnace produces nothing.';
    }
    let note = '';
    if (key === 'rope_ladder' && kind === 'crafting_shapeless') {
      hint='Fill one column with three pieces of string and the next with three sticks. Leave the third column empty.';
      note='This file has a shapeless recipe. Keeping the sticks straight avoids the bow pattern. Check for eight Rope Ladders. The optional Rope Ladder Fix requires these two columns, in either order.';
    }
    if (key === 'ceramic_cream') note = r.slots.includes('#minecraft:leaves') ?
      'Use three blocks of leaves in this file. Leaf litter is a different item.' :
      'Use three pieces of Leaf Litter in this file. Leaf blocks won’t work.';
    if (key === 'copper_ingot_from_nuggets') note='Check the item ID on the nuggets. This recipe requires carryandquarry:copper_nugget.';
    if (key === 'bindle') note='Start with a Minecraft Bundle. Its name, color and contents carry over. Check the storage guide before moving a loaded bindle between versions.';
    if (key === 'bindle_dyeing') note='Use one existing bindle per dye. Check the color in the result slot before taking it.';
    if (key === 'shulker_disguise') note='A disguise consumes the full block. Use a plain spare with no stored items or custom data. A saved jukebox item can lose the disc inside. Shulker Camouflage armor gives no protection.';
    if (key.startsWith('shulker_camouflage_')) note='The suit costs 24 Shulker Shavings and gives no armor points. Disguising all four pieces consumes four additional full blocks.';
    if (key === impurity) note='The optional Glass Refining pack gives you one impurity for eight shards and one Oxidizer Reagent.';
    if (r.optional==='Mineral Packing') note='The host installs Mineral Packing in the world’s datapacks folder. Use plain Carry & Quarry items. Crafting can erase names and custom data. Check recipe book autofill.';
    if (key==='salt'||key==='limestone_powder') note='Use one plain block. Unpacking comes with the mod. Crafting can erase names and custom data.';
    if (key==='glass_refining') note='Requires the optional Glass Refining pack in the world’s datapacks folder. The host installs it. The original furnace still has a 0.1% chance per shard.';
    if (key.endsWith('_hardened_concrete')) note='Start with already hardened concrete from this mod. The plain block and all sixteen colors are in the recipe group.';
    if (key === 'sediment_sieve') note='This recipe specifically calls for Oak Planks.';
    if (key === 'petrified_steel_block') note='Choose the placement carefully. The finished block is unbreakable in ordinary Survival play.';
    if (key === 'stone_chisel') note='Choose ingredients from the Minecraft stone_tool_materials group.';
    if (key === 'steel_ingot') note='Collect one Slag from the crafting grid for each Steel Ingot you make.';
    text('tip',hint); text('note',note); $('note').hidden = !note;
    const anchor = key==='rope_ladder' ? 'plan-your-descent' :
      key.includes('bindle')||key==='bundle' ? 'craft-your-first-bindle' :
      key.includes('shulker') ? 'shulker-camouflage' :
      key.includes('chisel')||key.includes('limestone') ? 'quarries-chisels-and-ladders' :
      key==='sediment_sieve' ? 'sediment-caves-and-hazards' : 'steel-slag-copper-and-concrete';
    const params=new URLSearchParams({mc:f.game,loader:f.loader,file:f.id});
    if (key==='bindle' && qty) params.set('bindles',qty);
    $('guide').href = 'https://wiki.mcmods.esmp.app/mods/carry-quarry/?'+params+'#'+anchor;
    text('guide','Read the field guide');
    if (r.optional==='Mineral Packing' || key==='salt' || key==='limestone_powder') {
      $('guide').href=f.mineralGuide;
      text('guide','Plan a mineral batch');
      if (qty) {
        $('note').append(' ');
        if (r.optional) put($('note'),'a','Get Mineral Packing for '+f.game).href=f.mineralPack;
        else put($('note'),'a','Pack loose items with the optional ZIP').href=url(key==='salt'?'pink_salt_block_from_salt':'limestone_from_limestone_powder',Math.ceil(qty/4));
      }
    }
    if ((key==='glass_refining' || key===impurity) && qty) {
      const guide = new URL(f.glassGuide);
      guide.searchParams.set('batch',r.optional?qty:goal);
      guide.searchParams.set('method',r.optional?'table':'furnace');
      if(!r.optional)guide.searchParams.set('shards',qty);
      $('guide').href=guide.href;
      text('guide','Compare smelting and crafting');
      $('note').append(' ');
      if (r.optional) put($('note'),'a','Get Glass Refining for '+f.game).href=f.glassPack;
      else put($('note'),'a','Plan the crafting recipe').href=url('glass_refining',goal);
    }
    if (key==='rope_ladder' && kind==='crafting_shapeless') {
      if (qty) {
        params.set('grid','ST-ST-ST-');
        params.set('ladders',qty);
        params.set('bows','0');
        $('note').append(' ');
        put($('note'),'a','Compare ladders and bows').href='https://wiki.mcmods.esmp.app/mods/carry-quarry/?'+params+'#rope-ladder-fix';
      }
    }
  }
  function url(key,n,target=goal) {
    const params=new URLSearchParams({file:file.value,recipe:key,amount:n});
    if (key===impurity && target>1) params.set('goal',target);
    return location.pathname+'?'+params;
  }
  let copyText = '', revision = 0;
  function show(update=true) {
    const f=selected(), key=item.value, book=data.sets[f?.book], r=book?.[key];
    if (key!==impurity) batch(0);
    $('shards').hidden=key!=='steel_ingot';
    $('odds-link').removeAttribute('href');
    if (key==='steel_ingot') $('odds-link').href=url(impurity,1000,1);
    text('copied',''); $('manual').hidden=true; revision++;
    $('error').hidden = !!r;
    $('recipe').hidden = !r;
    $('copy').disabled=$('share').disabled=true;
    $('trip').removeAttribute('href');
    $('guide').removeAttribute('href');
    $('install').removeAttribute('href');
    $('setup').hidden = !r || !f?.install;
    if (r && f.install) $('install').href = f.install;
    copyText='';
    if (!r) {
      const source=Object.values(data.sets).find(set=>Object.hasOwn(set,wanted));
      text('error', !update && (badGoal || params.getAll('goal').length>1) ? 'Choose a single impurity target between 1 and 64 for Glass Shard smelting.' :
        !update && ambiguous ? 'This link repeats a file, recipe or quantity. Choose your installed file and recipe again.' :
        !f ? 'Choose the exact file you installed.' :
        !item.options.length ? 'No matching recipes in this file. Try another item or ingredient.' :
        source ? title(source[wanted])+' has no mod recipe in #'+f.id+'. Choose another recipe or switch back to a file that has it.' :
        !wanted ? 'Choose a recipe for this file.' :
        'This file has no matching mod recipe. Choose a recipe above. Vanilla recipes can still be available.');
      if (update) history.replaceState(null,'',f && source && !search.value ? url(wanted,amount.value) :
        location.pathname+(f?'?file='+f.id:''));
      return;
    }
    amount.max=limit(key);
    const qty = amount.valueAsNumber, p=plan(book,key,qty);
    text('station',r.optional?'Optional · '+r.optional:names[r.kind]); text('name',name(r.out));
    $('icon').replaceChildren();
    if (!picture($('icon'),r.out)) {
      const image=put($('icon'),'img'); image.src='/assets/covers/carry-quarry.png?v=7102386b781c'; image.alt=''; image.className='q-cover';
    }
    text('portion',r.kind==='chance'?'One attempt':'One recipe makes '+r.yieldCount);
    diagram(key,r); notes(key,r,f,p && qty);
    text('version',f.loader+' '+f.game+' · #'+f.id+' · '+(f.current?'Current':'Earlier')+' '+f.channel);
    text('filename',f.name);
    $('download').href='/projects/carry-quarry/?q='+f.id+'#file-'+f.id;
    $('source').href=f.url;
    text('label',r.kind==='chance'?'How many attempts?':'How many do you need?');
    $('plan').hidden=!p;
    if (!p) {
      batch(0);
      text('result','Use a whole number from 1 to '+limit(key).toLocaleString('en-US')+'.');
      if (update) history.replaceState(null,'',url(key,amount.value));
      return;
    }
    $('copy').disabled=$('share').disabled=false;
    const trip=new URLSearchParams({file:file.value,make:key+'~'+qty});
    if (key===impurity && goal>1) trip.set('goal',goal);
    $('trip').href='/quarry/trip/?'+trip;
    if (update) history.replaceState(null,'',url(key,qty));
    const message = p.chance ? qty+' attempt'+(qty===1?'':'s')+'. You may get none.' :
      'Makes '+p.output+' in '+p.rounds+(p.rounds===1?' batch':' batches')+(p.output>qty?' · '+(p.output-qty)+' extra':'');
    text('result',message);
    text('detail',p.steps.length>1?'This list includes the ingredients for each step. Bring vanilla items ready to use.' :
      (p.chance||r.kind==='smelting'?'Furnace fuel is separate.':'Totals for the quantity above.'));
    $('list').replaceChildren();
    const checklist = [name(r.out)+' · '+f.loader+' '+f.game+' #'+f.id,message,$('detail').textContent];
    if (key===impurity) checklist.push(batch(qty,goal));
    for (const [id,n] of p.goods) {
      const row=put($('list'),'li');
      row.dataset.id = id;
      put(row,'b',String(n));
      put(row,'span',name(id));
      picture(row,id);
      checklist.push(n+' × '+name(id));
    }
    $('steps').replaceChildren();
    $('step-title').hidden=$('steps').hidden=p.steps.length<2;
    if (p.steps.length>1) {
      checklist.push('','Make in order');
      p.steps.forEach((s,i)=>{
        const product=name(book[s.key].out);
        const row=put($('steps'),'li'), label=s.output+' × '+product;
        if (i===p.steps.length-1 || s.output>4096) put(row,'span',label);
        else put(row,'a',label).href=url(s.key,s.output);
        checklist.push((i+1)+'. '+label);
      });
    }
    const leftovers=new Map(p.spare);
    for (const step of p.steps) {
      if (step.key==='steel_ingot') leftovers.set('carryandquarry:slag',step.runs);
      if (step.key==='petrified_steel_block') leftovers.set('minecraft:glass_bottle',step.runs);
    }
    $('waste').hidden=!leftovers.size;
    if (leftovers.size) {
      const extra='Left over after crafting · '+[...leftovers].map(([id,n])=>n+' × '+name(id)).join(', ');
      text('waste',extra); checklist.push(extra);
    }
    checklist.push('',$('tip').textContent);
    if (!$('note').hidden) {
      checklist.push($('note').textContent);
      const fix=$('note').querySelector('a');
      if (fix) checklist.push(fix.href);
    }
    checklist.push($('guide').href,new URL(url(key,qty),location.origin).href);
    copyText=checklist.join('\n');
  }
  async function copy(value) {
    const tick=revision;
    try {
      await navigator.clipboard.writeText(value);
      if (tick===revision) text('copied','Copied');
    } catch {
      if (tick!==revision) return;
      $('manual').hidden=false; $('text').value=value; $('text').focus(); $('text').select();
    }
  }
  const groups=[true,false].map(current=>{
    const el=put(file,'optgroup'); el.label=current?'Current files':'Earlier files'; return el;
  });
  for (const f of files) groups[f.current?0:1].append(new Option(f.loader+' '+f.game+' · #'+f.id+' · '+f.channel, f.id));
  file.value=ambiguous ? '' : params.get('file') ?? '9856531';
  amount.value=ambiguous ? '1' : params.get('amount') ?? '1';
  search.value='';
  choose(wanted);
  file.addEventListener('change',()=>{
    // A search for an ingredient in the old file can hide the intended recipe
    // in the new one. Never take the first search result as a substitute.
    search.value='';
    choose(wanted);
    show();
  });
  search.addEventListener('input',()=>{choose(wanted);show();});
  item.addEventListener('change',()=>{search.value='';choose(item.value);show();});
  amount.addEventListener('input',()=>show());
  $('copy').addEventListener('click',()=>copy(copyText));
  $('share').addEventListener('click',()=>copy(new URL(url(item.value,amount.valueAsNumber),location.origin).href));
  document.getElementById('book').hidden=false;
  show(false);
})();
