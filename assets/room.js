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
  const high = p => ['Wall Cupboard','Bulkhead Lamp','Wall Indicator','Pendant Ring','Strip Light'].includes(p.design);
  const blank = () => Array(36).fill(null);
  const coord = i => 'ABCDEF'[i%6]+(1+Math.floor(i/6));
  const historyBack = [], historyAhead = [];
  const levels = ['Floor','Full view','Overhead'];
  const layerButtons = [...document.querySelectorAll('.room-toggle button')];
  let active = 0, erasing = false, focus = -1, hover = -1, generation = 0;
  let cells = blank(), upper = blank(), view = 0, lit = true, file, piece;
  const state = layout => ({cells:cells.slice(),upper:upper.slice(),active,...(layout ? {view,piece} : {})});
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
    window.drawWorkshopPiece(thumb,p.id).catch(() => { thumb.hidden = true; });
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
  function choose(p,fromShelf=false) {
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
        button.setAttribute('aria-label',title(p));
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
    for (const [id,[low,high]] of groups) {
      const p = byId.get(id);
      const button = make('button','',stock);
      button.type = 'button';
      addModel(button,p);
      const text = make('span',(low.length+high.length)+' × '+title(p),button);
      if (low.length) make('small','Floor · '+low.join(', '),text);
      if (high.length) make('small','Overhead · '+high.join(', '),text);
      button.addEventListener('click',() => {
        choose(p);
        map.focus({preventScroll:true});
        $('room-editor').scrollIntoView?.({block:'start'});
      });
    }
  }
  function describe(i) {
    const id = here()[i];
    return levels[active]+' '+coord(i)+' · '+(id ? title(byId.get(id)) : 'Empty');
  }
  let drawn = 0;
  function draw() {
    const request = ++drawn;
    const i = hover < 0 ? focus : hover;
    $('room-pos').textContent = active === 1 || i < 0 ? '' : describe(i);
    const ghost = erasing || active === 1 || hover < 0 ? null : piece.id;
    renderer.draw(map,cells,{view,focus,hover,ghost,activeLayer:active,upper,lit}).catch(() => false).then(ok => {
      if (!ok && drawn===request) message('The model preview couldn’t load. Use Place by square below to edit the room.');
    });
  }
  const link = () => plan.encode(file,piece,cells,view,method.value,upper,lit);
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
    method.options[1].disabled = !file.grid;
    $('room-rule').textContent = !file.grid
      ? 'These designs share some crafting recipes in this file. Use the worktables to choose the exact output.'
      : method.value === 'grid' ? 'Crafting grids use finished Workshop blocks. Open the list to see the layouts.'
      : 'Use the worktables for plain materials. Switch to crafting grids to start with finished Workshop blocks.';
    $('room-care').hidden = !file.legacyCost;
    $('room-picked').textContent = title(piece);
    $('room-prompt').textContent = active === 1
      ? 'Both levels are visible. Choose a piece or an editing layer to keep building.'
      : erasing ? 'Select a square to remove its piece. Press Erase again to place pieces.'
      : (active === 2 ? 'Overhead' : 'Floor')+' · '+(active === (high(piece) ? 2 : 0)
          ? 'Tap a square to place or replace a piece.'
          : high(piece) ? 'Try Overhead for wall and ceiling fittings.' : 'Check for support under this piece when you build.');
    for (const b of layerButtons) b.setAttribute('aria-pressed',String(+b.dataset.layer === active));
    $('room-erase').setAttribute('aria-pressed',String(erasing));
    $('room-erase').disabled = active === 1;
    $('room-power').setAttribute('aria-pressed',String(lit));
    $('room-power').textContent = lit ? 'Lamps on' : 'Lamps off';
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
    if (previous.piece) {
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
    if (name==='tools') {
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
    const loaded = plan.decode(location.href.split('#')[0]);
    const invalid = !loaded && !!location.search;
    file = files.find(f => f.id===9967528) || files.find(f => f.current);
    method.value = 'table';
    if (loaded) {
      ({cells,upper,view,file,piece,lit} = loaded);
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
    const switched = !file.grid && method.value==='grid';
    if (switched) method.value = 'table';
    refresh(switched ? 'Switched to worktables for this release.' : label(file));
  });
  method.addEventListener('change',() => refresh('Recipe method updated.'));
  layerButtons.forEach(button => button.addEventListener('click',() => setLayer(+button.dataset.layer)));
  $('room-load').addEventListener('click',() => load($('room-example').value));
  $('room-power').addEventListener('click',() => {
    lit = !lit;
    refresh(lit ? 'Showing powered lamps.' : 'Showing unpowered lamps.');
  });
  $('room-erase').addEventListener('click',() => {
    erasing = !erasing;
    refresh(erasing ? 'Erase is on.' : 'Placing '+title(piece)+'.');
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
    const next = renderer.hit(map,ev);
    if (hover===next) return;
    hover = next;
    focus = -1;
    draw();
  });
  map.addEventListener('pointerleave',() => { hover=-1; draw(); });
  map.addEventListener('click',ev => {
    if (active===1) { message('Choose Floor or Overhead to edit.'); return; }
    const i = renderer.hit(map,ev);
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
