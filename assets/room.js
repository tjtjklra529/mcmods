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
  let cells = blank(), upper = blank(), view = 0, lit = true, gatesOpen = false, file, piece;
  const state = layout => ({cells:cells.slice(),upper:upper.slice(),active,method:method.value,...(layout ? {view,piece} : {})});
  const here = () => active === 2 ? upper : cells;
  const message = text => { news.textContent = text; };
  const make = (tag, text, to) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (to) to.append(node);
    return node;
  };
  function addModel(parent,p) {
    const thumb = make('canvas','',parent);
    thumb.setAttribute('aria-hidden','true');
    thumb.width = thumb.height = 144;
    const state = p.variant === 'lit' && lit ? 'lit' : p.variant === 'open' && gatesOpen ? 'open' : 'base';
    thumb.hidden = !window.drawWorkshopPiece?.(thumb,p.id,{file:file.id,state});
  }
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
  function choose(p,fromShelf=false) {
    clearSearch();
    piece = p;
    active = high(p) ? 2 : 0;
    erasing = false;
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
        button.addEventListener('click',() => choose(p,true));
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
          choose(p);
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
    return levels[active]+' '+coord(i)+' · '+(id ? caption(byId.get(id)) : 'Empty');
  }
  let drawn = 0;
  function draw() {
    const request = ++drawn;
    const i = hover < 0 ? focus : hover;
    $('room-pos').textContent = active === 1 || i < 0 ? '' : describe(i);
    const ghost = erasing || active === 1 || hover < 0 ? null : piece.id;
    if (!renderer) {
      message('The model preview couldn’t load. Use Place by square below to edit the room.');
      return;
    }
    renderer.draw(map,cells,{view,focus,hover,ghost,activeLayer:active,upper,lit,file:file.id,open:gatesOpen}).catch(() => false).then(ok => {
      if (!ok && drawn===request) message('The model preview couldn’t load. Use Place by square below to edit the room.');
    });
  }
  const link = () => plan.encode(file,piece,cells,view,method.value,upper,lit,gatesOpen);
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
    $('room-file-link').href = '/projects/grand-workshop/?edition=Complete#file-'+file.id;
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
      : erasing ? 'Select a square to remove its piece. Press Erase again to place pieces.'
      : (active === 2 ? 'Overhead' : 'Floor')+' · '+(active === (high(piece) ? 2 : 0)
          ? 'Tap a square to place or replace a piece.'
          : high(piece) ? 'Try Overhead for wall and ceiling fittings.' : 'Check for support under this piece when you build.');
    for (const b of layerButtons) b.setAttribute('aria-pressed',String(+b.dataset.layer === active));
    $('room-erase').setAttribute('aria-pressed',String(erasing));
    $('room-erase').disabled = active === 1;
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
      levels[active]+' · Six by six room. Move with arrow keys. Press Enter to place, Delete to remove.');
    [...$('room-grid').children].forEach((b,i) => {
      b.disabled = active === 1;
      b.dataset.filled = String(active !== 1 && !!here()[i]);
      b.title = active===1 ? 'Choose Floor or Overhead' : describe(i);
      b.setAttribute('aria-label',b.title);
    });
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
    ({cells,upper,active} = previous);
    method.value = previous.method;
    if (previous.piece) {
      clearSearch();
      ({view,piece} = previous);
      palette();
    }
    erasing = false;
    focus = hover = -1;
    listStock();
    refresh(report);
  }
  function place(i,remove=erasing) {
    if (active===1 || i<0 || i>=36) return;
    const target = remove ? null : piece.id;
    if (here()[i] === target) { message(describe(i)); return; }
    record();
    here()[i] = target;
    listStock();
    refresh(describe(i));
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
    view = 0;
    active = 0;
    erasing = false;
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
      put(49,[7,10,19,22]); put(55,[32,33]); piece = pieces[4];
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
    erasing = false;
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
    file = files.find(f => f.id===9967528) || files.find(f => f.current);
    method.value = 'table';
    if (loaded) {
      ({cells,upper,view,file,piece,lit,open:gatesOpen} = loaded);
      method.value = loaded.method;
      active = upper.some(Boolean) ? 1 : high(piece) ? 2 : 0;
    } else if (!invalid) {
      load('studio',true);
    } else {
      piece = pieces[68];
      $('room-alert').hidden = false;
    }
    select.value = String(file.id);
    for (let i=0;i<36;i++) {
      const b = make('button',coord(i),$('room-grid'));
      b.type = 'button';
      b.addEventListener('click',() => place(i));
    }
    $('room-editor').hidden = false;
    listStock();
    palette();
    refresh(invalid ? 'Empty room. Choose a file to begin.' : '',false);
    if (invalid) {
      $('room-share').disabled = true;
      $('room-share').title = 'Choose a file or edit the room first.';
    }
  }
  family.addEventListener('change',() => { finishes(); changeCollection(); });
  finish.addEventListener('change',changeCollection);
  select.addEventListener('change',() => {
    file = files.find(f => f.id === +select.value);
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
  $('room-erase').addEventListener('click',() => {
    erasing = !erasing;
    refresh(erasing ? 'Erase is on.' : 'Placing '+caption(piece)+'.');
  });
  $('room-undo').addEventListener('click',() => restore(historyBack,historyAhead,'Edit undone.'));
  $('room-redo').addEventListener('click',() => restore(historyAhead,historyBack,'Edit redone.'));
  $('room-clear').addEventListener('click',() => {
    record();
    cells = blank();
    upper = blank();
    active = high(piece) ? 2 : 0;
    erasing = false;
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
