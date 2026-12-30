/* A local layout, with one occupied block per square on each of two levels. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {pieces, files} = JSON.parse($('room-data').textContent);
  const plan = window.workshopRoomPlan({files, pieces});
  const renderer = window.WorkshopRoomRenderer;
  const byId = new Map(pieces.map(p => [p.id, p]));
  const family = $('room-family'), finish = $('room-finish'), shelf = $('room-palette');
  const select = $('room-file'), method = $('room-method'), map = $('room-map');
  const news = $('room-news'), manual = $('room-manual'), bill = $('room-bill');
  const title = p => p.material+' '+p.design;
  const label = f => f.loader+' '+f.game+' · #'+f.id+(f.channel === 'Release' ? '' : ' · '+f.channel);
  const groupOf = p => p.id.split(':')[0];
  const hanging = new Set(['Wall Cupboard','Bulkhead Lamp','Wall Indicator','Pendant Ring','Strip Light',
    'Ceiling Pendant','Wall Sconce','Wall Cubby','Pergola Beam','Pergola Beam Corner','Pergola Canopy',
    'Pergola Roof Slats','Arch Crown','Arch Left','Arch Right','Entrance Lintel','Glass Canopy','Glass Roof',
    'Shallow Roof','Roof Corner','Roof Valley','Gutter','Eave','Window Pediment','Chimney Cap']);
  const high = p => hanging.has(p.design);
  const search = $('room-search'), results = $('room-results'), matches = $('room-matches');
  const index = pieces.map(p => [p, [title(p),p.family,p.id].join(' ').toLowerCase()]);
  const families = new Map(pieces.map(p => [groupOf(p),p.family]));
  const counts = new Map();
  for (const p of pieces) counts.set(title(p),(counts.get(title(p)) || 0)+1);
  const ambiguous = p => counts.get(title(p)) > 1;
  const caption = p => ambiguous(p) ? title(p)+' · '+p.family : title(p);
  const blank = () => Array(36).fill(null);
  const coord = i => 'ABCDEF'[i%6]+(1+Math.floor(i/6));
  const historyBack = [], historyAhead = [];
  const levels = ['Floor','Full view','Overhead'];
  const layerButtons = [...document.querySelectorAll('.room-toggle button')];
  let active = 0, erasing = false, focus = -1, hover = -1, generation = 0;
  let turns = Array(72).fill(0), bearing = 0, spinning = false;
  let cells = blank(), upper = blank(), view = 0, lit = true, gatesOpen = false, file, piece;
  const state = layout => ({cells:cells.slice(),upper:upper.slice(),turns:turns.slice(),active,method:method.value,...(layout ? {view,piece} : {})});
  const here = () => active === 2 ? upper : cells;
  const message = text => { news.textContent = text; };
  const make = (tag, text, to) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (to) to.append(node);
    return node;
  };
  function addModel(parent,p,yaw=30) {
    const thumb = make('canvas','',parent);
    thumb.setAttribute('aria-hidden','true');
    thumb.width = thumb.height = 144;
    const state = p.variant === 'lit' && lit ? 'lit' : p.variant === 'open' && gatesOpen ? 'open' : 'base';
    thumb.hidden = !window.drawWorkshopPiece?.(thumb,p.id,{file:file.id,state,yaw});
  }
  // A1 is the placement block, not the support below it. The model camera
  // looks back along both grid axes, so an unturned piece starts facing south.
  const directions=['North','East','South','West'];
  function buildRoute(layers,turns,bearing,origin) {
    const steps=[];
    let x0=5,x1=0,z0=5,z1=0,height=1;
    for(const [level,layer] of layers.entries()){
      for(let j=0;j<36;j++){
        const row=Math.floor(j/6),col=row%2 ? 5-j%6 : j%6;
        const i=row*6+col,key=level*36+i,id=layer[i];
        if(!id)continue;
        x0=Math.min(x0,col);x1=Math.max(x1,col);z0=Math.min(z0,row);z1=Math.max(z1,row);
        const [x,z]=[[col,row],[-row,col],[-col,-row],[row,-col]][bearing];
        const y=level*2;
        if(level)height=3;
        const target=(2+bearing+turns[key])%4;
        const xyz=[origin[0]+x,origin[1]+y,origin[2]+z];
        steps.push({key,id,i,xyz,level,face:directions[target],look:directions[(target+2)%4]});
      }
    }
    if(!steps.length)return {steps};
    const bounds=[x1-x0+1,height,z1-z0+1];
    if(bearing%2)bounds.reverse();
    return {steps,bounds,plot:[bearing,x0,x1,z0,z1,height].join('')};
  }
  function anchorOf(value) {
    if(!value.trim())return [0,0,0];
    const parts=value.trim().split(/\s*,\s*|\s+/);
    return parts.length===3&&parts.every(n=>/^[+-]?\d+$/.test(n)&&Math.abs(Number(n))<=30000000)?parts.map(Number):null;
  }

  function buildingGuide(){
    const get=id=>$('build-'+id);
    const position=get('origin'),heading=get('bearing'),status=get('feedback'),board=get('grid');
    const variants={"gw_arcades:arcade_cornice":{"a":2,"b":2,"k":"plain"},"gw_arcades:arcade_pier":{"a":1,"b":1,"k":"plain"},"gw_arcades:arch_crown":{"a":2,"b":2,"k":"plain"},"gw_arcades:arch_left":{"a":4,"b":4,"k":"plain"},"gw_arcades:arch_right":{"a":4,"b":4,"k":"plain"},"gw_arcades:cornice_corner":{"a":4,"b":4,"k":"plain"},"gw_arcades:pier_base":{"a":1,"b":1,"k":"plain"},"gw_arcades:pier_impost":{"a":1,"b":1,"k":"plain"},"gw_climbworks:access_platform":{"a":2,"b":2,"k":"plain"},"gw_climbworks:landing_ladder":{"a":4,"b":4,"k":"ladder"},"gw_climbworks:platform_railing":{"a":4,"b":4,"k":"plain"},"gw_climbworks:platform_support":{"a":2,"b":2,"k":"plain"},"gw_climbworks:railing_corner":{"a":4,"b":4,"k":"plain"},"gw_climbworks:reinforced_ladder":{"a":4,"b":4,"k":"ladder"},"gw_climbworks:wide_ladder":{"a":4,"b":4,"k":"ladder"},"gw_climbworks:workshop_ladder":{"a":4,"b":4,"k":"ladder"},"gw_conservatory:clerestory":{"a":2,"b":2,"k":"plain"},"gw_conservatory:conservatory_wall":{"a":2,"b":2,"k":"plain"},"gw_conservatory:glass_canopy":{"a":4,"b":4,"k":"plain"},"gw_conservatory:glass_roof":{"a":1,"b":1,"k":"plain"},"gw_conservatory:glazed_corner":{"a":4,"b":4,"k":"plain"},"gw_conservatory:glazing_post":{"a":1,"b":1,"k":"plain"},"gw_conservatory:low_glass_wall":{"a":2,"b":2,"k":"plain"},"gw_conservatory:mullioned_window":{"a":2,"b":2,"k":"plain"},"gw_gallery:exhibit_pedestal":{"a":1,"b":1,"k":"gallery"},"gw_gallery:gallery_niche":{"a":4,"b":4,"k":"gallery"},"gw_gallery:low_plinth":{"a":1,"b":1,"k":"gallery"},"gw_gallery:tabletop_stand":{"a":1,"b":1,"k":"gallery"},"gw_gardens:birdbath":{"a":1,"b":1,"k":"plain"},"gw_gardens:garden_border":{"a":4,"b":4,"k":"plain"},"gw_gardens:pergola_canopy":{"a":2,"b":2,"k":"plain"},"gw_gardens:pergola_post":{"a":2,"b":2,"k":"plain"},"gw_gardens:raised_bed":{"a":1,"b":1,"k":"plain"},"gw_gardens:stepping_stones":{"a":4,"b":4,"k":"plain"},"gw_gardens:trellis_panel":{"a":4,"b":4,"k":"plain"},"gw_gardens:window_box":{"a":4,"b":4,"k":"plain"},"gw_hearthworks:chimney_cap":{"a":1,"b":1,"k":"plain"},"gw_hearthworks:chimney_stack":{"a":1,"b":1,"k":"plain"},"gw_hearthworks:compact_furnace":{"a":4,"b":4,"k":"furnace"},"gw_hearthworks:flue_elbow":{"a":4,"b":4,"k":"plain"},"gw_hearthworks:forge_hearth":{"a":4,"b":4,"k":"furnace"},"gw_hearthworks:hearth_oven":{"a":4,"b":4,"k":"furnace"},"gw_hearthworks:hearth_plinth":{"a":1,"b":1,"k":"plain"},"gw_hearthworks:tall_stove":{"a":4,"b":4,"k":"furnace"},"gw_industry:catwalk":{"a":4,"b":4,"k":"plain"},"gw_industry:i_beam":{"a":2,"b":2,"k":"plain"},"gw_industry:pipe_elbow":{"a":4,"b":4,"k":"plain"},"gw_industry:pipe_junction":{"a":2,"b":2,"k":"plain"},"gw_industry:pipe_straight":{"a":1,"b":1,"k":"plain"},"gw_industry:reinforced_footing":{"a":1,"b":1,"k":"plain"},"gw_industry:valve_housing":{"a":4,"b":4,"k":"plain"},"gw_industry:vent_grille":{"a":4,"b":4,"k":"plain"},"gw_interiors:bar_stool":{"a":1,"b":1,"k":"plain"},"gw_interiors:bedside_shelf":{"a":4,"b":4,"k":"plain"},"gw_interiors:coffee_table":{"a":1,"b":1,"k":"plain"},"gw_interiors:display_plinth":{"a":1,"b":1,"k":"plain"},"gw_interiors:kitchen_counter":{"a":1,"b":1,"k":"plain"},"gw_interiors:room_divider":{"a":2,"b":2,"k":"plain"},"gw_interiors:wall_cubby":{"a":4,"b":4,"k":"plain"},"gw_interiors:writing_desk":{"a":4,"b":4,"k":"plain"},"gw_lighting:beacon_cage":{"a":1,"b":1,"k":"lighting"},"gw_lighting:bollard":{"a":1,"b":1,"k":"lighting"},"gw_lighting:ceiling_pendant":{"a":1,"b":1,"k":"lighting"},"gw_lighting:courtyard_lantern":{"a":1,"b":1,"k":"lighting"},"gw_lighting:desk_lamp":{"a":4,"b":4,"k":"lighting"},"gw_lighting:floor_uplight":{"a":1,"b":1,"k":"lighting"},"gw_lighting:gallery_light":{"a":4,"b":4,"k":"lighting"},"gw_lighting:wall_sconce":{"a":4,"b":4,"k":"lighting"},"gw_passageways:arched_gate":{"a":4,"b":4,"k":"gate"},"gw_passageways:entrance_lintel":{"a":2,"b":2,"k":"plain"},"gw_passageways:entrance_post":{"a":1,"b":1,"k":"plain"},"gw_passageways:lattice_gate":{"a":2,"b":4,"k":"gate"},"gw_passageways:picket_gate":{"a":2,"b":4,"k":"gate"},"gw_passageways:post_finial":{"a":1,"b":1,"k":"plain"},"gw_passageways:screen_panel":{"a":2,"b":2,"k":"plain"},"gw_passageways:slatted_gate":{"a":2,"b":4,"k":"gate"},"gw_pergolas:pergola_beam":{"a":2,"b":2,"k":"plain"},"gw_pergolas:pergola_beam_corner":{"a":4,"b":4,"k":"plain"},"gw_pergolas:pergola_capital":{"a":2,"b":2,"k":"plain"},"gw_pergolas:pergola_foot":{"a":1,"b":1,"k":"plain"},"gw_pergolas:pergola_post":{"a":1,"b":1,"k":"plain"},"gw_pergolas:pergola_roof_slats":{"a":2,"b":2,"k":"plain"},"gw_pergolas:trellis_corner":{"a":4,"b":4,"k":"plain"},"gw_pergolas:trellis_panel":{"a":4,"b":4,"k":"plain"},"gw_roofs:chimney":{"a":1,"b":1,"k":"plain"},"gw_roofs:eave":{"a":4,"b":4,"k":"plain"},"gw_roofs:gable_vent":{"a":2,"b":2,"k":"plain"},"gw_roofs:gutter":{"a":4,"b":4,"k":"plain"},"gw_roofs:ridge_finial":{"a":2,"b":2,"k":"plain"},"gw_roofs:roof_corner":{"a":4,"b":4,"k":"plain"},"gw_roofs:roof_valley":{"a":4,"b":4,"k":"plain"},"gw_roofs:shallow_roof":{"a":4,"b":4,"k":"plain"},"gw_shutters:board_shutter":{"a":2,"b":4,"k":"gate"},"gw_shutters:lattice_shutter":{"a":4,"b":4,"k":"gate"},"gw_shutters:louvered_shutter":{"a":2,"b":4,"k":"gate"},"gw_shutters:paneled_shutter":{"a":2,"b":4,"k":"gate"},"gw_shutters:window_box":{"a":4,"b":4,"k":"plain"},"gw_shutters:window_frame":{"a":2,"b":2,"k":"plain"},"gw_shutters:window_pediment":{"a":4,"b":4,"k":"plain"},"gw_shutters:window_sill":{"a":4,"b":4,"k":"plain"},"gw_signalworks:bulkhead_lamp":{"a":4,"b":4,"k":"signal"},"gw_signalworks:floor_marker":{"a":2,"b":2,"k":"signal"},"gw_signalworks:gatepost_lamp":{"a":1,"b":1,"k":"signal"},"gw_signalworks:pendant_ring":{"a":1,"b":1,"k":"signal"},"gw_signalworks:signal_totem":{"a":1,"b":1,"k":"signal"},"gw_signalworks:strip_light":{"a":2,"b":2,"k":"signal"},"gw_signalworks:wall_indicator":{"a":4,"b":4,"k":"signal"},"gw_signalworks:worksite_beacon":{"a":1,"b":1,"k":"signal"},"gw_stonework:baluster":{"a":1,"b":1,"k":"plain"},"gw_stonework:cornice":{"a":4,"b":4,"k":"plain"},"gw_stonework:crenellation":{"a":2,"b":2,"k":"plain"},"gw_stonework:fluted_column":{"a":1,"b":1,"k":"plain"},"gw_stonework:keystone":{"a":1,"b":1,"k":"plain"},"gw_stonework:ornate_capital":{"a":1,"b":1,"k":"plain"},"gw_stonework:pedestal":{"a":1,"b":1,"k":"plain"},"gw_stonework:wall_relief":{"a":4,"b":4,"k":"plain"},"gw_storage:cabinet":{"a":4,"b":4,"k":"storage"},"gw_storage:double_drawer":{"a":4,"b":4,"k":"storage"},"gw_storage:locker":{"a":4,"b":4,"k":"storage"},"gw_storage:pantry":{"a":4,"b":4,"k":"storage"},"gw_storage:sideboard":{"a":4,"b":4,"k":"storage"},"gw_storage:storage_bench":{"a":4,"b":4,"k":"storage"},"gw_storage:tool_chest":{"a":4,"b":4,"k":"storage"},"gw_storage:wall_cupboard":{"a":4,"b":4,"k":"storage"},"gw_terraces:balcony_corbel":{"a":4,"b":4,"k":"plain"},"gw_terraces:balcony_deck":{"a":2,"b":2,"k":"plain"},"gw_terraces:parapet_corner":{"a":4,"b":4,"k":"plain"},"gw_terraces:solid_parapet":{"a":4,"b":4,"k":"plain"},"gw_terraces:terrace_corner":{"a":4,"b":4,"k":"plain"},"gw_terraces:terrace_end_post":{"a":4,"b":4,"k":"plain"},"gw_terraces:terrace_railing":{"a":4,"b":4,"k":"plain"},"gw_terraces:terrace_step":{"a":4,"b":4,"k":"plain"}};
    const placed=new Map(),buttons=[];
    const lowLabel=['Floor','Overhead'];
    const name=s=>lowLabel[s.level]+' '+coord(s.i);
    const mark=s=>s.id+'|'+s.face+'|'+s.xyz;
    const row=s=>[...s.xyz].map((n,i)=>'XYZ'[i]+' '+(!position.value.trim()&&n>0?'+':'')+n).join('   ');
    const action=s=>'Look '+s.look.toLowerCase()+' to place · Faces '+s.face.toLowerCase();
    const note=s=>{
      const data=variants[byId.get(s.id).shape];
      const parts=[];
      if(data.k==='gate')parts.push(gatesOpen?'Open it after placing.':'Check that it is closed.');
      if(data.k==='signal')parts.push(lit?'Supply redstone power.':'Keep it unpowered.');
      if(data.k==='furnace')parts.push(lit?'The lit model needs an active furnace.':'The preview shows the inactive furnace.');
      if(data.k==='lighting')parts.push('Lamplight stays lit.');
      const period=(gatesOpen&&data.k==='gate'||lit&&['signal','furnace'].includes(data.k))?data.b:data.a;
      if(period===1)parts.push('All four turns have the same shape.');
      if(period===2)parts.push('A half turn has the same shape.');
      return parts.join(' ');
    };
    let steps=[],shown=0,revision=0,fileID,previousOrigin='';
    const done=s=>placed.get(s.key)===mark(s);
    function hideCopy(){
      revision++;
      status.textContent='';
      get('fallback').hidden=true;
      get('fallback').value='';
    }
    function show(key){
      hideCopy();
      const found=steps.findIndex(s=>s.key===key);
      shown=found<0?0:found;
      const step=steps[shown];
      if(!step)return;
      const count=steps.filter(done).length;
      get('progress').textContent=count+' of '+steps.length+' placed';
      for(const [id,n] of [['floor',0],['upper',1]]){
        const b=get(id);
        b.disabled=!steps.some(s=>s.level===n);
        b.setAttribute('aria-pressed',String(step.level===n));
      }
      const names=steps.filter(s=>s.level===step.level);
      for(const [i,b]of buttons.entries()){
        const s=names.find(r=>r.i===i);
        b.disabled=!s;
        b.textContent=(s&&done(s)?'✓ ':'')+coord(i);
        b.dataset.done=String(!!s&&done(s));
        b.setAttribute('aria-pressed',String(step.i===i));
        b.title=s?[name(s),caption(byId.get(s.id)),row(s),action(s),done(s)?'Placed':'To place'].join(' · '):coord(i)+' · Empty';
        b.setAttribute('aria-label',b.title);
      }
      get('head').textContent='Step '+(shown+1)+' of '+steps.length+' · '+name(step);
      const p=byId.get(step.id),panel=get('piece');
      panel.replaceChildren();
      addModel(panel,p,45+90*((view+turns[step.key])%4));
      make('strong',caption(p),panel);
      get('where').textContent=(position.value.trim()?'Block':'Offset')+' · '+row(step);
      get('facing').textContent=action(step)+'. '+note(step);
      get('done').textContent=done(step)?'Undo placement':'Mark placed';
      get('prev').disabled=shown===0;
      get('next').disabled=shown===steps.length-1;
      get('reset').disabled=!count;
      const url=new URL('/workshop/',location.origin);
      url.searchParams.set('file',file.id);url.searchParams.set('piece',step.id);
      get('recipe').href=url.href;
    }
    function update(key=steps[shown]?.key){
      hideCopy();
      const xyz=anchorOf(position.value);
      const result=buildRoute([cells,upper],turns,bearing,xyz||[0,0,0]);
      steps=result.steps;
      heading.value=String(bearing);
      get('progress').textContent='';
      get('empty').hidden=!!steps.length;get('body').hidden=!steps.length;
      if(!steps.length){placed.clear();return;}
      const valid=!!xyz&&!steps.some(s=>s.xyz.some(n=>Math.abs(n)>30000000));
      get('route').hidden=valid===false;
      get('error').hidden=valid;
      get('error').textContent=valid?'':'Enter three whole numbers separated by spaces or commas. Keep each block within ±30,000,000. Clear the field to see offsets.';
      position.setAttribute('aria-invalid',String(!valid));
      get('size').textContent=result.bounds.map((n,i)=>'XYZ'[i]+' '+n).join(' · ');
      const survey=new URLSearchParams({plot:result.plot,mc:file.game,loader:file.loader,edition:'Complete',file:file.id});
      get('fit').href='https://wiki.mcmods.esmp.app/mods/grand-workshop/?'+survey+'#survey-a-build';
      if(!valid)return;
      const origin=position.value.trim()?xyz.join(','):'relative';
      if(fileID!==file.id||origin!==previousOrigin)placed.clear();
      fileID=file.id;previousOrigin=origin;
      for(const [i,v]of placed)if(!steps.some(s=>s.key===i&&mark(s)===v))placed.delete(i);
      get('axis').textContent='A1 to F1 · '+directions[(bearing+1)%4]+'   /   A1 to A6 · '+directions[(bearing+2)%4];
      const extra=position.value.trim()?' with coordinates':'';
      get('copy').textContent='Copy steps'+extra;
      get('save').textContent='Save text file'+extra;
      show(key);
    }
    function text(){
      const lines=['Grand Workshop Complete · '+label(file),link().href,
        position.value.trim()?'Floor A1 · '+anchorOf(position.value).join(' '):'Offsets from Floor A1 · X 0   Y 0   Z 0',
        get('axis').textContent,'Occupied span · '+get('size').textContent,
        'Use the placement block above the supporting floor. Check height, support and access.',
        'Architect’s Mallet turns clockwise. Sneak to turn the other way.',''];
      for(const s of steps)lines.push((done(s)?'[x] ':'[ ] ')+name(s)+' · '+caption(byId.get(s.id)),
        row(s)+' · '+action(s),s.id,...(note(s)?[note(s)]:[]),'');
      lines.push('Materials',bill.href);
      return lines.join('\n');
    }
    for(let i=0;i<36;i++){
      const button=make('button',coord(i),board);
      button.type='button';
      button.onclick=()=>show(steps[shown].level*36+i);
      buttons.push(button);
    }
    for(const [id,n]of [['floor',0],['upper',1]])get(id).onclick=()=>show(steps.find(s=>s.level===n).key);
    for(const [id,delta]of [['left',-1],['right',1]])get(id).onclick=()=>rotatePiece(steps[shown].key,delta);
    get('next').onclick=()=>show(steps[shown+1].key);
    get('prev').onclick=()=>show(steps[shown-1].key);
    get('reset').onclick=()=>{placed.clear();show(steps[0].key)};
    get('done').onclick=()=>{
      const s=steps[shown];
      if(done(s)){placed.delete(s.key);show(s.key);return;}
      placed.set(s.key,mark(s));
      const next=steps.slice(shown+1).concat(steps.slice(0,shown)).find(v=>!done(v));
      show(next?.key??s.key);
      if(!next)status.textContent='Every planned piece is checked off.';
    };
    get('copy').onclick=async()=>{
      const value=text(),token=++revision;
      try{
        await navigator.clipboard.writeText(value);
        if(token===revision)status.textContent='Build steps copied.';
      }catch{
        if(token!==revision)return;
        const area=get('fallback');
        area.value=value;area.hidden=false;area.focus();area.select();
        status.textContent='Copy the selected steps.';
      }
    };
    get('save').onclick=()=>{
      const blob=new Blob([text()],{type:'text/plain;charset=utf-8'});
      const url=URL.createObjectURL(blob),a=make('a');
      a.href=url;
      a.download='Workshop-'+file.id+'-build.txt';
      a.click();
      setTimeout(()=>URL.revokeObjectURL(url),2000);
    };
    position.addEventListener('input',()=>update());
    heading.onchange=()=>{
      bearing=Number(heading.value);
      refresh('Changed the world direction. The camera stays in place.');
    };
    return {update};
  }
  const guide=buildingGuide();
  function displayFiles() {
    for (const current of [true,false]) {
      const group = make('optgroup','',select);
      group.label = current ? 'Current files' : 'Earlier files';
      for (const f of files) if (f.current === current) group.append(new Option(label(f),String(f.id)));
    }
  }
  function finishes() {
    const previous = finish.value;
    finish.replaceChildren();
    for (const name of new Set(pieces.filter(p => groupOf(p) === family.value).map(p => p.material))) {
      finish.add(new Option(name,name));
    }
    if ([...finish.options].some(o => o.value === previous)) finish.value = previous;
  }
  function clearSearch() {
    search.value = '';
    results.hidden = true;
    results.replaceChildren();
    matches.textContent = '';
  }
  function showMatches() {
    const words = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    results.replaceChildren();
    results.hidden = true;
    matches.textContent = '';
    if (!words.length) return;
    const found = index.filter(([,description]) => words.every(word => description.includes(word)));
    matches.textContent = !found.length ? 'No matches' : found.length>10 ? 'First 10 of '+found.length :
      found.length+(found.length===1 ? ' match' : ' matches');
    for (const [p] of found.slice(0,10)) {
      const b = make('button',title(p),results);
      b.type = 'button';
      b.dataset.piece = p.id;
      make('small',p.family,b);
      b.addEventListener('click',() => {
        choose(p);
        shelf.querySelector('[aria-pressed=true]').focus({preventScroll:true});
      });
    }
    results.hidden = !found.length;
    results.scrollTop = 0;
  }
  search.addEventListener('input',showMatches);
  search.addEventListener('keydown',ev => {
    if (ev.isComposing) return;
    if (ev.key==='Escape') clearSearch();
    if (ev.key==='Enter' && results.childElementCount===1) results.firstElementChild.click();
    if (ev.key==='ArrowDown' && !results.hidden) {
      ev.preventDefault();
      results.firstElementChild.focus();
    }
  });
  results.addEventListener('keydown',ev => {
    if (ev.key==='Escape') { clearSearch(); search.focus(); }
    if (ev.key==='ArrowUp' || ev.key==='ArrowDown') {
      ev.preventDefault();
      const b = ev.target.closest('button');
      if (ev.key==='ArrowUp') (b.previousElementSibling || search).focus();
      else b.nextElementSibling?.focus();
    }
  });
  function choose(p,{fromShelf=false,layer=high(p)?2:0}={}) {
    clearSearch();
    piece = p;
    active = layer;
    spinning = erasing = false;
    palette(fromShelf);
    refresh('Choose a '+(active ? 'square overhead.' : 'floor square.'));
  }
  function palette(keep) {
    if (!keep) {
      family.value = groupOf(piece);
      finishes();
      finish.value = piece.material;
      shelf.replaceChildren();
      for (const p of pieces) if (groupOf(p)===family.value && p.material === finish.value) {
        const button = make('button','',shelf);
        button.type = 'button';
        button.dataset.piece = p.id;
        button.setAttribute('aria-label',caption(p));
        if (ambiguous(p)) button.title = p.id;
        addModel(button,p);
        make('span',p.design,button);
        button.addEventListener('click',() => choose(p,{fromShelf:true}));
      }
    }
    let selected;
    for (const b of shelf.children) {
      const match = b.dataset.piece === piece.id;
      b.setAttribute('aria-pressed',String(match));
      if (match) selected = b;
    }
    if (selected && shelf.scrollWidth > shelf.clientWidth) {
      const rect = selected.getBoundingClientRect(), box = shelf.getBoundingClientRect();
      if (rect.left < box.left || rect.right > box.right) {
        shelf.scrollLeft += (rect.left+rect.right-box.left-box.right)/2;
      }
    }
  }
  function changeCollection() {
    const items = pieces.filter(p => groupOf(p) === family.value && p.material === finish.value);
    choose(items.find(p => p.design === piece.design) || items[0]);
  }
  // Keep only thumbnails that are still on the board.
  const stockButtons = new Map();
  function repaint() {
    stockButtons.clear();
    palette();
    listStock();
  }
  function listStock() {
    const floor = cells.filter(Boolean).length, above = upper.filter(Boolean).length;
    const count = floor + above;
    $('room-count').textContent = count+' '+(count===1 ? 'piece' : 'pieces')+' · '+floor+' on the floor · '+above+' overhead';
    $('room-clear').disabled = count === 0;
    $('room-caption').textContent = count
      ? 'Choose a name to place more of that piece. The letters and numbers show its squares.'
      : 'Choose a piece and tap the board, or load a layout above.';
    const stock = $('room-stock');
    stock.replaceChildren();
    const groups = new Map();
    for (const [j,layer] of [cells,upper].entries()) layer.forEach((id,i) => {
      if (!id) return;
      if (!groups.has(id)) groups.set(id,[[],[]]);
      groups.get(id)[j].push(coord(i));
    });
    for (const id of stockButtons.keys()) if (!groups.has(id)) stockButtons.delete(id);
    for (const [id,[low,high]] of groups) {
      const p = byId.get(id);
      let button = stockButtons.get(id);
      if (!button) {
        button = make('button');
        button.type = 'button';
        addModel(button,p);
        make('span','',button);
        button.addEventListener('click',() => {
          // A reused button can change layers as pieces are added, erased or restored.
          const floor = cells.includes(id), overhead = upper.includes(id);
          const layer = floor && overhead ? (active === 1 ? undefined : active) : overhead ? 2 : 0;
          choose(p,{layer});
          map.focus({preventScroll:true});
          $('room-editor').scrollIntoView?.({block:'start'});
        });
        stockButtons.set(id,button);
      }
      stock.append(button);
      const text = button.lastElementChild;
      text.textContent = (low.length+high.length)+' × '+caption(p);
      if (ambiguous(p)) button.title = p.id;
      if (low.length) make('small','Floor · '+low.join(', '),text);
      if (high.length) make('small','Overhead · '+high.join(', '),text);
    }
  }
  function describe(i) {
    const id = here()[i];
    return levels[active]+' '+coord(i)+' · '+(id ? 'Faces '+directions[(2+bearing+turns[i+(active===2?36:0)])%4]+' · '+caption(byId.get(id)) : 'Empty');
  }
  let drawn = 0;
  function draw() {
    const request = ++drawn;
    const i = hover < 0 ? focus : hover;
    $('room-pos').textContent = active === 1 || i < 0 ? '' : describe(i);
    const ghost = spinning || erasing || active === 1 || hover < 0 || here()[hover]===piece.id ? null : piece.id;
    if (!renderer) {
      message('The model preview couldn’t load. Use Place by square below to edit the room.');
      return;
    }
    renderer.draw(map,cells,{view,focus,hover,ghost,activeLayer:active,upper,lit,turns:turns.slice(),file:file.id,open:gatesOpen}).catch(() => false).then(ok => {
      if (!ok && drawn===request) message('The model preview couldn’t load. Use Place by square below to edit the room.');
    });
  }
  const link = () => plan.encode(file,piece,cells,view,method.value,upper,lit,gatesOpen,turns,bearing);
  let retry;
  function showAddress() {
    clearTimeout(retry);
    const url = link();
    if (!url || location.href === url.href) return;
    try {
      history.replaceState(null,'',url);
    } catch (e) {
      // Firefox can throttle rapid history edits. Copy always uses the current layout.
      if (e.name==='SecurityError' && location.protocol.startsWith('http')) {
        retry = setTimeout(() => {
          try { history.replaceState(null,'',link()); }
          catch { message('Use Copy room link to keep the current layout.'); }
        },1200);
      }
    }
  }
  function refresh(text, updateURL=true) {
    const alternate = plan.method(file,cells,upper,'direct');
    const before = method.value;
    method.value = plan.method(file,cells,upper,before);
    const grid = method.querySelector('[value=grid]'), direct = method.querySelector('[value=direct]');
    grid.disabled = alternate !== 'grid';
    grid.hidden = alternate === 'direct';
    direct.hidden = direct.disabled = alternate !== 'direct';
    if (before !== method.value) text = (text ? text+' ' : '')+'Using '+method.selectedOptions[0].textContent.toLowerCase()+'.';
    generation++;
    manual.hidden = true;
    if (updateURL) {
      $('room-alert').hidden = true;
      $('room-share').disabled = false;
      $('room-share').removeAttribute('title');
      showAddress();
    }
    const selected = new URL('/workshop/',location.origin);
    selected.searchParams.set('file',file.id);
    selected.searchParams.set('piece',piece.id);
    $('room-recipe').href = selected;
    $('room-recipes').href = selected;
    const install = $('room-install');
    install.hidden = !file.current;
    if (file.current) {
      const setup = new URLSearchParams({game:file.game,loader:file.loader,mods:'grand-workshop-complete'});
      install.href = '/install/?'+setup+'#downloads';
    } else install.removeAttribute('href');
    $('room-file-link').href = '/projects/grand-workshop/?edition=Complete#file-'+file.id;
    $('room-loft').href = 'https://wiki.mcmods.esmp.app/mods/grand-workshop/?loftFile='+file.id+'#climbworks-loft';
    $('room-loft').hidden = false;
    $('room-grain').href = 'https://wiki.mcmods.esmp.app/mods/grand-workshop/?grainFile='+file.id+'#grain-and-glaze';
    $('room-grain').hidden = false;
    $('room-file-link').textContent = (file.current ? 'Complete' : 'Earlier release')+' #'+file.id+' · Download details';
    $('room-rule').textContent = alternate === 'table'
      ? 'Use worktables to choose these designs in this release.'
      : alternate === 'direct' ? 'Direct recipes use the stonecutter or crafting grid where available. Other pieces go on a worktable.'
      : method.value === 'grid' ? 'Crafting grids use finished Workshop blocks. Open the list to see the layouts.'
      : 'Use the worktables for plain materials. Switch to crafting grids to start with finished Workshop blocks.';
    $('room-care').hidden = !file.legacyCost;
    $('room-picked').textContent = caption(piece);
    $('room-picked').title = ambiguous(piece) ? piece.id : '';
    $('room-prompt').textContent = active === 1
      ? 'Overhead pieces sit two blocks above the floor. Choose a layer to edit.'
      : spinning ? 'Select an occupied square to turn it clockwise. Use R or Shift + R on the preview to turn either way.'
      : erasing ? 'Select a square to remove its piece. Press Erase again to place pieces.'
      : (active === 2 ? 'Overhead' : 'Floor')+' · '+(active === (high(piece) ? 2 : 0)
          ? 'Tap a square to place or replace a piece.'
          : high(piece) ? 'Try Overhead for wall and ceiling fittings.' : 'Check for support under this piece when you build.');
    for (const b of layerButtons) b.setAttribute('aria-pressed',String(+b.dataset.layer === active));
    $('room-erase').setAttribute('aria-pressed',String(erasing));
    $('room-erase').disabled = active === 1;
    $('room-spin').disabled = active === 1;
    $('room-spin').setAttribute('aria-pressed',String(spinning));
    $('room-power').setAttribute('aria-pressed',String(lit));
    $('room-power').textContent = lit ? 'Lights on' : 'Lights off';
    $('room-gates').setAttribute('aria-pressed',String(gatesOpen));
    $('room-gates').textContent = gatesOpen ? 'Gates open' : 'Gates closed';
    $('room-undo').disabled = !historyBack.length;
    $('room-redo').disabled = !historyAhead.length;
    const order = plan.materials(file,piece,cells,method.value,upper);
    if (order) bill.href = order;
    else bill.removeAttribute('href');
    bill.setAttribute('aria-disabled',String(!order));
    const total = cells.filter(Boolean).length+upper.filter(Boolean).length;
    bill.textContent = order ? 'Materials ('+total+') ↗' : 'View materials';
    bill.setAttribute('aria-label','View materials for '+total+(total===1?' piece':' pieces')+' in a new tab');
    map.dataset.readonly = String(active===1);
    map.setAttribute('aria-label',active===1 ? 'Full view of both layers. Select Floor or Overhead to edit.' :
      levels[active]+' · Six by six room. Move with arrow keys. Enter uses your tool. R turns clockwise, Shift + R turns back. Delete removes.');
    [...$('room-grid').children].forEach((b,i) => {
      b.disabled = active === 1;
      b.dataset.filled = String(active !== 1 && !!here()[i]);
      b.title = active===1 ? 'Choose Floor or Overhead' : describe(i);
      b.setAttribute('aria-label',b.title);
    });
    guide.update();
    message(text||'');
    draw();
  }
  function record(layout=false) {
    historyBack.push(state(layout));
    if (historyBack.length > 100) historyBack.shift();
    historyAhead.length = 0;
  }
  function restore(from,to,report) {
    if (!from.length) return;
    const previous = from.pop();
    to.push(state(!!previous.piece));
    ({cells,upper,active,turns} = previous);
    method.value = previous.method;
    if (previous.piece) {
      clearSearch();
      ({view,piece} = previous);
      palette();
    }
    spinning = erasing = false;
    focus = hover = -1;
    listStock();
    refresh(report);
  }
  function rotatePiece(key,delta) {
    const idx=key%36,plane=key<36?cells:upper;
    if(!plane[idx]){message('Place a piece here before turning it.');return;}
    record();
    turns[key]=(turns[key]+delta+4)%4;
    refresh((key>=36?'Overhead ':'Floor ')+coord(idx)+' now faces '+directions[(2+bearing+turns[key])%4].toLowerCase()+'.');
    guide.update(key);
  }
  function place(i,remove=erasing) {
    if (active===1 || i<0 || i>=36) return;
    const key=i+(active===2?36:0);
    if(spinning&&!remove)return rotatePiece(key,1);
    const target = remove ? null : piece.id;
    if (here()[i] === target) { message(describe(i)); return; }
    record();
    here()[i] = target;
    turns[key]=0;
    listStock();
    refresh(describe(i));
    if(target)guide.update(key);
  }
  function turn(delta) {
    view = (view+delta+4)%4;
    focus = hover = -1;
    refresh('View '+(view+1)+' of 4.');
  }
  function load(name,initial=false) {
    if (!initial) record(true);
    cells = blank();
    upper = blank();
    turns=Array(72).fill(0);
    view = 0;
    active = 0;
    spinning = erasing = false;
    focus = hover = -1;
    const put = (n,slots,layer=cells) => { for (const i of slots) layer[i] = pieces[n].id; };
    clearSearch();
    const set = (id,slots,layer=cells) => {
      if (!byId.has(id)) throw new Error('Unknown example piece '+id);
      for (const i of slots) layer[i] = id;
    };
    if (name==='courtyard') {
      set('gw_gardens:terracotta_raised_bed',[0,5,12,17]);
      set('gw_gardens:honey_oak_trellis_panel',[1,4]);
      set('gw_gardens:limestone_birdbath',[2,3]);
      set('gw_gardens:limestone_stepping_stones',[8,9,14,15,20,21,26,27]);
      set('gw_lighting:brass_courtyard_lantern',[6,11,24,29]);
      set('gw_passageways:honey_oak_screen_panel',[30,35]);
      set('gw_passageways:honey_oak_entrance_post',[31,34]);
      set('gw_passageways:brass_lattice_gate',[32,33]);
      set('gw_passageways:honey_oak_entrance_lintel',[32,33],upper);
      piece = byId.get('gw_passageways:brass_lattice_gate');
      active = 1;
    } else if (name==='forge') {
      set('gw_industry:copper_reinforced_footing',[0,5]);
      set('gw_hearthworks:fired_brick_tall_stove',[1,4]);
      set('gw_hearthworks:fired_brick_forge_hearth',[2,3]);
      set('gw_hearthworks:fired_brick_chimney_stack',[1,4],upper);
      set('gw_industry:copper_vent_grille',[2,3],upper);
      set('gw_industry:copper_valve_housing',[6,11]);
      set('gw_storage:red_cedar_tool_chest',[12,17,26,27]);
      set('gw_interiors:walnut_kitchen_counter',[19,20,21,22]);
      set('gw_signalworks:copper_pendant_ring',[19,22],upper);
      set('gw_signalworks:copper_floor_marker',[30,35]);
      piece = byId.get('gw_hearthworks:fired_brick_forge_hearth');
      active = 1;
    } else if (name==='tools') {
      put(62,[0,5]); put(61,[1,4]); put(64,[2,3]); put(66,[12,18]);
      put(65,[21,22]); put(14,[24,29]); put(13,[31,34]); put(67,[1,4],upper);
      put(15,[14,16],upper);
      piece = pieces[66];
      active = 1;
    } else if (name==='path') {
      put(48,[0,5,30,35]); put(13,[2,3,14,15,26,27]); put(7,[12,17]);
      put(49,[7,10,19,22]); put(55,[32,33]); piece = pieces[48];
    } else {
      put(68,[0,5]); put(71,[1,4]); put(75,[2,3]); put(70,[12,17]); put(56,[19,22]);
      put(76,[26,27]); put(4,[24,29]); put(2,[8,9,32,33]); piece = pieces[68];
    }
    if (!initial) {
      listStock();
      palette();
      refresh('Layout loaded. Undo returns to your previous room.');
    }
  }
  function setLayer(level) {
    active = level;
    spinning = erasing = false;
    hover = focus = -1;
    refresh(levels[active]+(active===1 ? '.' : ' selected.'));
  }
  function start() {
    displayFiles();
    for (const [id,name] of [...families].sort((a,b) => a[1].localeCompare(b[1],'en'))) {
      family.add(new Option(name,id));
    }
    const loaded = plan.decode(location.href.split('#')[0]);
    const invalid = !loaded && !!location.search;
    method.value = 'table';
    if (invalid) {
      // A damaged link must never offer a different download or a bill for another file.
      const pick = new Option('Choose a Complete file','');
      pick.disabled = true;
      select.prepend(pick);
      select.value = '';
      $('room-alert').hidden = false;
      $('room-share').disabled = true;
      $('room-recipes').removeAttribute('href');
    } else {
      file = loaded?.file || files.find(f => f.current && f.loader==='Fabric' && f.game==='26.3') || files.find(f => f.current);
      select.value = String(file.id);
      if (!loaded || loaded.template === 'studio') {
        load('studio',true);
      } else {
        ({cells,upper,view,piece,lit,open:gatesOpen} = loaded);
        method.value = loaded.method;
        turns=loaded.turns||turns;
        bearing=loaded.bearing||0;
        active = upper.some(Boolean) ? 1 : high(piece) ? 2 : 0;
      }
    }
    for (let i=0;i<36;i++) {
      const b = make('button',coord(i),$('room-grid'));
      b.type = 'button';
      b.addEventListener('click',() => place(i));
    }
    if (invalid) return;
    $('room-editor').hidden = false;
    listStock();
    palette();
    refresh('',false);
  }
  family.addEventListener('change',() => { finishes(); changeCollection(); });
  finish.addEventListener('change',changeCollection);
  select.addEventListener('change',() => {
    file = files.find(f => f.id === +select.value);
    if (!file) return;
    if ($('room-editor').hidden) {
      load('studio',true);
      $('room-editor').hidden = false;
    }
    repaint();
    refresh(label(file));
  });
  method.addEventListener('change',() => refresh('Recipe method updated.'));
  layerButtons.forEach(button => button.addEventListener('click',() => setLayer(+button.dataset.layer)));
  $('room-load').addEventListener('click',() => load($('room-example').value));
  $('room-power').addEventListener('click',() => {
    lit = !lit;
    repaint();
    refresh(lit ? 'Signals and hearths are lit. Lamplight pieces stay the same.' : 'Signals and hearths are off. Lamplight pieces stay the same.');
  });
  $('room-gates').addEventListener('click',() => {
    gatesOpen = !gatesOpen;
    repaint();
    refresh(gatesOpen ? 'Showing open gates and shutters.' : 'Showing closed gates and shutters.');
  });
  $('room-spin').addEventListener('click',() => {
    erasing=false;
    spinning=!spinning;
    refresh(spinning ? 'Tap a placed piece to turn it clockwise.' : 'Placing '+caption(piece)+'.');
  });
  $('room-erase').addEventListener('click',() => {
    spinning=false;
    erasing = !erasing;
    refresh(erasing ? 'Erase is on.' : 'Placing '+caption(piece)+'.');
  });
  $('room-undo').addEventListener('click',() => restore(historyBack,historyAhead,'Edit undone.'));
  $('room-redo').addEventListener('click',() => restore(historyAhead,historyBack,'Edit redone.'));
  $('room-clear').addEventListener('click',() => {
    record();
    cells = blank();
    upper = blank();
    turns=Array(72).fill(0);
    active = high(piece) ? 2 : 0;
    spinning = erasing = false;
    focus = hover = -1;
    listStock();
    refresh('Both layers cleared. Undo to bring them back.');
  });
  $('turn-left').addEventListener('click',() => turn(-1));
  $('turn-right').addEventListener('click',() => turn(1));
  map.addEventListener('pointermove',ev => {
    if (ev.pointerType==='touch') return;
    const next = renderer?.hit(map,ev) ?? -1;
    if (hover===next) return;
    hover = next;
    focus = -1;
    draw();
  });
  map.addEventListener('pointerleave',() => { hover=-1; draw(); });
  map.addEventListener('click',ev => {
    if (active===1) { message('Choose Floor or Overhead to edit.'); return; }
    const i = renderer?.hit(map,ev) ?? -1;
    if (i<0) return;
    focus = hover = -1;
    if (here()[i] === (erasing ? null : piece.id)) draw();
    place(i);
  });
  map.addEventListener('focus',() => {
    if (active===1 || !map.matches(':focus-visible')) return;
    focus = 0;
    draw();
    message(describe(focus));
  });
  map.addEventListener('blur',() => { focus=-1; draw(); });
  map.addEventListener('keydown',ev => {
    if (ev.altKey || ev.metaKey || ev.ctrlKey || active===1) return;
    const key = ev.key;
    if(ev.key.toLowerCase()==='r'){
      ev.preventDefault();
      if(focus<0)focus=hover>=0?hover:0;
      hover=-1;
      return rotatePiece(focus+(active===2?36:0),ev.shiftKey?-1:1);
    }
    if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' ','Enter','Delete','Backspace'].includes(key)) return;
    ev.preventDefault();
    hover = -1;
    if (focus<0) focus=0;
    if (key===' ' || key==='Enter') return place(focus);
    if (key==='Delete' || key==='Backspace') return place(focus,true);
    if (key==='ArrowLeft' && focus%6!==0) focus--;
    if (key==='ArrowRight' && focus%6!==5) focus++;
    if (key==='ArrowUp' && focus>=6) focus-=6;
    if (key==='ArrowDown' && focus<30) focus+=6;
    draw();
    message(describe(focus));
  });
  $('room-share').addEventListener('click',async () => {
    const url = link().href, stamp = ++generation;
    manual.hidden = true;
    try {
      await navigator.clipboard.writeText(url);
      if (stamp===generation) message('Room link copied.');
    } catch {
      if (stamp!==generation) return;
      manual.value = url;
      manual.hidden = false;
      manual.focus();
      manual.select();
      message('Copy the selected link.');
    }
  });
  start();
})();
