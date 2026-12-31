// Read native stack tags and component inventories independently. A record is a sighting, never a deduplicated item count.
'use strict';
globalThis.CarryScan = (() => {
  const versions = new Map([[3120,'1.19.2'],[3465,'1.20.1'],[3698,'1.20.3'],[3700,'1.20.4'],[3953,"1.21"],[3955,"1.21.1"],[4189,"1.21.4"],[4435,"1.21.6"],[4671,"1.21.11"],[4786,"26.1"],[4788,"26.1.1"],[4790,"26.1.2"],[4903,"26.2"],[5023,"26.3"]]);
  const dyes = 'White Orange Magenta Light-blue Yellow Lime Pink Gray Light-gray Cyan Purple Blue Brown Green Red Black'.split(' ');
  const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const label = v => typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').slice(0,120) : '';
  const itemName = id => label(id).replace(/^minecraft:/,'').replaceAll('_',' ');
  const uid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\.dat$/i;
  const region = /^(?:(DIM-?[\d]+|dimensions\/[a-z0-9._-]+\/[a-z0-9._/-]+)\/)?(region|entities)\/([rc])\.(-?\d+)\.(-?\d+)\.(mca|mcc)$/;
  const valid = x => obj(x) && typeof x.id==='string' && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(x.id)
    && x.id!=='minecraft:air' && Number.isInteger(x.Count) && x.Count>0 && x.Count<=127;
  const air = x => obj(x) && x.id==='minecraft:air' && x.Count===0;
  const has = (v,k) => Object.prototype.hasOwnProperty.call(v,k);
  const list = v => globalThis.CarryNBT?.isStackList(v) ?? Array.isArray(v);
  const unusual = v => globalThis.CarryNBT?.unusualStackFields(v);
  const pending = v => obj(v) && (has(v,'LootTable') || has(v,'LootTableSeed'));
  const colors = new Map(dyes.map(d=>[d.toLowerCase().replace('-','_'),d]));
  const count = v => has(v,'count')?v.count:1;
  const itemId = id => typeof id==='string' && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id)
    && id!=='minecraft:air' && !id.includes('..') && !id.includes('//') && !id.endsWith('/');
  const stack = v => obj(v) && itemId(v.id) && Number.isInteger(count(v)) && count(v)>0 && count(v)<=99
    && !has(v,'Count') && !has(v,'tag') && (!has(v,'components') || obj(v.components)) && !unusual(v);
  const component = (o,k) => o?.['minecraft:'+k] ?? o?.[k];
  const nativeItem = v => obj(v) && stack(v) && Object.keys(v).every(k=>['id','count','components'].includes(k));
  const listPresent = (o,keys)=>obj(o) && keys.some(k=>has(o,k) || has(o,'minecraft:'+k));
  const modernBag = (node,add,verified) => {
    const notes=[],items=[],seen=new Set(),c=node.components;
    const once=s=>{if(!notes.includes(s))notes.push(s);};
    if(!verified)once('Unexpected item format for this record');
    if(!stack(node))once('Unusual bindle count or item data');
    if(has(node,'components') && !obj(c))once('Unreadable components');
    const storage=component(c,'container'),meta=component(c,'custom_data');
    const block=component(c,'block_entity_data');
    const bonus=meta?.carryandquarry_upgraded;
    const color=component(c,'base_color');
    if(listPresent(c,['container_loot']) || [node,meta,block,node.tag,meta?.BlockEntityTag].some(pending))
      once('Loot table or seed present · contents may be pending');
    if(has(node,'tag') || has(node,'Items') || has(node,'BlockEntityTag') || block!==undefined ||
      listPresent(meta,['Items','BlockEntityTag','container','bundle_contents','block_entity_data','container_loot']) ||
      listPresent(c,['bundle_contents','charged_projectiles']) ||
      (obj(c) && has(c,'container') && has(c,'minecraft:container')))
      once('Conflicting or converted inventory · check the earlier backup');
    if(obj(c) && Object.keys(c).some(k=>/^!(minecraft:)?(container|bundle_contents|custom_data|block_entity_data|container_loot)$/.test(k)))
      once('Storage component marked for removal');
    if((obj(c) && (has(c,'container') || has(c,'minecraft:container'))) && !list(storage))
      once('Unreadable container list');
    if(list(storage)){
      for(const row of storage){
        if(!obj(row)||!nativeItem(row.item)){once('Invalid stack');continue;}
        const n=row.slot;
        if(!Number.isInteger(n) || n<0 || n>255 || seen.has(n) || unusual(row) ||
          Object.keys(row).some(k=>k!=='slot'&&k!=='item'))once('Check slot numbers');
        if(Number.isInteger(n)&&n>=0&&n<=255)seen.add(n);
        items.push({id:row.item.id,Count:count(row.item),at:Number.isInteger(n)&&n>=0&&n<=255?n+1:0});
      }
    }
    if(items.length && count(node)>1)once('Stacked bindles with cargo');
    if(meta!==undefined&&!obj(meta))once('Unreadable custom data');
    if(bonus!==undefined&&bonus!==0&&bonus!==1)once('Unknown upgrade');
    const dye=colors.get(color);
    if(color!==undefined&&!dye)once('Unknown color');
    if(items.length>9)once('More than nine stacks');
    const review=!!notes.length;
    if([...seen].some(n=>n>8))once('Check beyond slot 9');
    const title=[dye||'',bonus===1?'upgraded':'','bindle'].filter(Boolean).join(' ');
    const n=count(node);
    add('Bindle',title[0].toUpperCase()+title.slice(1)+(Number.isInteger(n)&&n>1?' × '+n:''),items,notes,review);
  };
  function componentBoat(node,add,verified){
    const inv=node.carryandquarry_cargo,attachment=node.carryandquarry_attachment;
    const tags=Array.isArray(node.Tags)?node.Tags:[];
    const marked=tags.includes('cq_cargo'),barrel=tags.includes('cq_barrel'),flag=tags.includes('cq_sail');
    if(!marked&&!barrel&&!flag&&inv===undefined&&attachment===undefined)return;
    const notes=[],items=[];
    const once=s=>{if(!notes.includes(s))notes.push(s);};
    let sail='',crate='';
    if(!verified)once('Unexpected storage format for this record');
    if(inv!==undefined){
      if(!list(inv)||inv.length!==28)once('Unexpected hold layout');
      if(list(inv))inv.forEach((v,i)=>{
        if(obj(v)&&Object.keys(v).length===0)return;
        if(!nativeItem(v)){once('Unreadable or old hold entry');return;}
        if(i>27){once('Items beyond the hold');return;}
        if(i===27){
          sail=itemName(v.id);
          if(!/^minecraft:[a-z_]+_banner$/.test(v.id)||count(v)!==1)once('Check the sail slot');
        }else items.push({id:v.id,Count:count(v),at:i+1});
      });
    }
    if(attachment!==undefined){
      if(!nativeItem(attachment)||count(attachment)!==1||!['minecraft:chest','minecraft:barrel'].includes(attachment.id))once('Unknown attachment');
      else crate=itemName(attachment.id);
    }
    if(crate&&!marked)once('Missing crate marker');
    if(barrel&&!marked||marked&&crate&&(crate==='barrel')!==barrel)once('Conflicting crate tags');
    if(!crate&&(barrel||marked))crate=barrel?'barrel':'chest';
    if(sail&&!flag)once('Missing sail marker');
    if(flag&&!sail){sail='sail';once('No readable banner for sail marker');}
    if(items.length&&!crate)once('No crate marker');
    if(crate||sail||items.length||notes.length){
      const title=[crate && crate+' hold',sail].filter(Boolean).join(' + ')||'Boat cargo';
      add('Boat',title[0].toUpperCase()+title.slice(1),items,notes);
    }
  }
  function slot(k,x,i) {
    if((k==='minecraft:container'||k==='container') && Number.isInteger(x?.slot))return 'Slot '+(x.slot+1);
    const n = Number.isInteger(x?.Slot) ? x.Slot & 255 : i;
    if (k==='Inventory') {
      if (n===150) return 'Offhand';
      if (n<=8) return 'Hotbar '+(n+1);
      if (n<=35) return 'Inventory row '+Math.floor(n/9)+', column '+(n%9+1);
      if (n>=100 && n<=103) return ['Boots','Leggings','Chestplate','Helmet'][n-100];
    }
    const names = {__proto__:null,EnderItems:'Ender chest',Items:'Slot',Passengers:'Passenger',HandItems:'Hand',ArmorItems:'Armor'};
    if (k==='carryandquarry_cargo') return i===27 ? 'Sail' : 'Hold slot '+(i+1);
    return (names[k] || label(k))+' '+(n+1);
  }
  function dimension(d) {
    if(d?.startsWith('dimensions/minecraft/'))d='minecraft:'+d.slice('dimensions/minecraft/'.length);
    return ({__proto__:null,'minecraft:overworld':'Overworld','minecraft:the_nether':'Nether','minecraft:the_end':'End', 'DIM-1':'Nether','DIM1':'End'})[d] || label(d).replace(/^dimensions\//,'') || 'Overworld';
  }
  function where(node,loc) {
    const xyz = Array.isArray(node.Pos) ? node.Pos : [node.x,node.y,node.z];
    return xyz.length===3 && xyz.every(Number.isFinite) ? xyz.map(Math.floor).join(', ') : loc;
  }
  // A boat route replaces the active lodestone. Read only the original
  // target saved by Carry & Quarry, never the temporary navigation marker.
  const cqKeys=['cq_compass','cq_original_lodestone','cq_had_tracker','cq_dimension','cq_position','cq_tracked'];
  const hasRoute=o=>obj(o) && cqKeys.some(k=>has(o,k));
  const typed=o=>obj(o) && !globalThis.CarryNBT?.badCompassTypes?.(o);
  const flag=x=>x===0 || x===1;
  const dimOK=s=>typeof s==='string' && s.length<=120 && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(s)
    && !s.includes('..') && !s.includes('//') && !s.endsWith('/');
  const place=(dim,x,y,z,track)=>{
    if(!dimOK(dim) || ![x,y,z].every(Number.isInteger) || x < -30000000 || x >= 30000000 ||
       z < -30000000 || z >= 30000000 || y < -2048 || y > 2047 || !flag(track))return '';
    return dimension(dim)+' · X '+x+' · Y '+y+' · Z '+z+(track?'':' · tracking off');
  };
  function oldPlace(tag){
    if(!typed(tag) || !typed(tag.LodestonePos))return '';
    const p=tag.LodestonePos;
    return place(tag.LodestoneDimension,p.X,p.Y,p.Z,has(tag,'LodestoneTracked')?tag.LodestoneTracked:1);
  }
  function newPlace(tag){
    const p=tag.cq_position;
    if(tag.cq_had_tracker!==1 || typeof p!=='bigint' || BigInt.asIntN(64,p)!==p)return '';
    // BlockPos uses 26 signed bits for X, 26 for Z and 12 for Y.
    return place(tag.cq_dimension,Number(p>>38n),Number(BigInt.asIntN(12,p)),
      Number(BigInt.asIntN(26,p>>12n)),tag.cq_tracked);
  }
  function sailingCompass(node, modern, known){
    if(node.id!=='minecraft:compass')return;
    const c=node.components;
    const tags=[node.tag,c?.['minecraft:custom_data'],c?.custom_data].filter(hasRoute);
    if(!tags.length)return;
    const one=tags.length===1,t=tags[0];
    const old=has(t,'cq_original_lodestone');
    const fresh=cqKeys.slice(2).some(k=>has(t,k));
    const marker=has(t,'cq_compass'),active=t.cq_compass===1;
    const onTag=t===node.tag;
    const broken=!one || !typed(t) || !known || (marker && !active) ||
      onTag===modern || (has(node,'tag') && has(node,'components')) ||
      (obj(c) && has(c,'custom_data') && has(c,'minecraft:custom_data')) ||
      !(onTag ? valid(node) && !unusual(node) : stack(node));
    const unknown='No reliable original target. Check an earlier backup.';
    const verify='Keep an untouched backup. Compare the same slot in the original game before sailing again.';
    const result=(title,target,tip,problem=false)=>({title,target,tip,problem});
    if(broken)return result('Sailing compass · Check data',unknown,verify,true);
    if(old){
      const backup=t.cq_original_lodestone;
      const empty=typed(backup) && Object.keys(backup).length===0;
      const xyz=oldPlace(backup);
      const what=xyz?'Older lodestone · '+xyz:empty?'The older backup holds no lodestone.':unknown;
      if(fresh)return result('Sailing compass · Two formats',what,
        'Two sets of sailing data remain. Compare an earlier copy before trusting either destination.',true);
      if(!empty && !xyz)return result('Sailing compass · Incomplete backup',unknown,verify,true);
      if(!onTag || !active)return result('Sailing compass · Older backup',what,
        'An upgrade can leave this backup behind. Check the original version before moving on.',true);
      return result('Sailing compass · Before an upgrade',what,
        'On a copy in the old version, take it ashore in your inventory and check it before upgrading.');
    }
    if(!modern || !active)return result('Sailing compass · Incomplete data',unknown,verify,true);
    if(!fresh)return result('Sailing compass · Ordinary',
      'No original tracker recorded.','Take it ashore in your inventory and check it in game.');
    if(t.cq_had_tracker===1 && flag(t.cq_tracked) && !has(t,'cq_dimension') && !has(t,'cq_position'))
      return result('Sailing compass · No destination','The previous tracker had no saved position.',
        'Check the compass and lodestone in a world copy.');
    const xyz=newPlace(t);
    if(!xyz)return result('Sailing compass · Incomplete backup',unknown,verify,true);
    return result('Sailing compass · Saved target','Saved lodestone · '+xyz,
      'Check the lodestone in its own dimension. The coordinates cannot confirm it still exists.');
  }

  // A chest boat can have vanilla storage as well as an attached cargo hold.
  // Read only the entity's sparse Items list here. Never merge its slots
  // with the 28 positional entries in carryandquarry_cargo.
  function builtInChestId(id) {
    const early=id==='minecraft:chest_boat';
    const split=id==='minecraft:bamboo_chest_raft'||(typeof id==='string' &&
      /^minecraft:(acacia|birch|cherry|dark_oak|jungle|mangrove|oak|pale_oak|poplar|spruce)_chest_boat$/.test(id));
    return early||split;
  }
  function builtInChest(node, version, rows) {
    const id=node.id;
    if(!builtInChestId(id))return;
    const early=id==='minecraft:chest_boat';
    const result=(text,problem='',count=0)=>({text,problem,count});
    if (pending(node)) return result('Contents unknown · loot may still be pending',
      'Check the built-in chest in a copy before upgrading');
    if (!versions.has(version)||early!==(version<4189)||id==='minecraft:poplar_chest_boat'&&version!==5023)
      return result('Contents unknown · check the boat version','Unexpected chest boat type for this version');
    if (!list(node.Items)||node.Items.length>27) return result('Contents unknown · check by hand',
      'Missing or unreadable built-in inventory');
    const slots=new Map(), modern=version>=3837;
    for(const x of node.Items){
      const s=x?.Slot;
      if (!Number.isInteger(s)||s<0||s>26||slots.has(s)||unusual(x)||
          !(modern ? stack(x) : valid(x)&&itemId(x.id)&&(!has(x,'tag')||obj(x.tag)))||
          !Object.keys(x).every(k=>(modern?['id','count','components','Slot']:['id','Count','tag','Slot']).includes(k)))
        return result('Contents unknown · check by hand','Check built-in chest items and slot numbers');
      slots.set(s,'#'+(s+1)+' · '+(modern?count(x):x.Count)+' × '+itemName(x.id));
    }
    for(const x of node.Items)rows.push({id:x.id,qty:modern?count(x):x.Count,slot:x.Slot+1});
    rows.sort((a,b)=>a.slot-b.slot);
    const cells=[...slots].sort(([a],[b])=>a-b).map(([,cell])=>cell);
    return result(cells.join('  ·  ')||'No stacks recorded · verify in game','',cells.length);
  }

// A true item entity can contain cargo directly or inside a dropped container.
  // Read only the enclosing entity's shorts. Custom tags on the stack are not timers.
  function looseItem(entity, position, known) {
    const saved = key => {
      const n = entity[key];
      return Number.isInteger(n) && n>=-32768 && n<=32767 &&
        !globalThis.CarryNBT?.badDropType(entity,key) ? n : null;
    };
    const age=saved('Age'), delay=saved('PickupDelay');
    const custom=['Lifespan','lifespan','LifeSpan','DespawnTime','despawn_time'].some(k=>has(entity,k));
    const standard=known && !custom;
    let urgency=0, status='';
    if(!known)status='Unverified version. Check the original save.';
    else if(custom)status='Custom lifetime data. Check server rules.';
    else if(age===null)status='Expiry unknown. Compare an earlier backup.';
    else if(age===-32768)status='Normal ageing is paused at this value.';
    else if(age<0)status='Negative saved age. Check the original setup.';
    else if(age>=5999){
      urgency=2;
      status=age===5999?'One tick below the normal expiry age.':'At or past the normal expiry age.';
    }else if(age>=5900){
      urgency=1;
      status='Within 100 ticks of the normal expiry age.';
    }
    const ageLine=age===null?'Age unknown':'Saved age '+age+' ticks';
    const delayLine=delay===null?'Pickup delay unknown':
      delay<0?'Unusual pickup delay '+delay+' ticks':
      standard && delay===32767?'Pickup delay 32767 · normal pickup blocked':
      'Pickup delay '+delay+' tick'+(delay===1?'':'s');
    return {age,delay,position,urgency,status,line:ageLine+' · '+delayLine,
            uncertain:!standard || age===null || delay===null || delay<0};
  }

  // Direct inventory entries for comparing two sightings. Never use the
  // shortened display labels as keys or include arbitrary stack metadata.
  function inventoryLines(node,kind,items,notes,chestRows,version) {
    const hold=kind==='Boat', modern=version>=3837;
    const manifest=[];
    let incomplete=notes.length>0 || !versions.has(version) || items.length>32;
    const append=(store,id,qty,slot)=>{
      if(typeof id!=='string' || id.length>256 || !itemId(id) ||
         id.includes(':/') || !Number.isInteger(qty) || qty<1 || qty>(modern?99:127)) {
        incomplete=true;
        return;
      }
      if(!Number.isInteger(slot) || slot<1 || slot>256){slot=0;incomplete=true;}
      manifest.push({id,qty,slot,store});
    };
    for(let i=0;i<Math.min(items.length,32);i++){
      const x=items[i];
      if(x.untrusted){incomplete=true;continue;}
      append(hold?'hold':'bindle',x.id,x.Count,x.at);
    }
    if(hold){
      // The 28th positional cell is reserved for the sail.
      const cargo=node.carryandquarry_cargo;
      if(!list(cargo) || cargo.length!==28 ||
         (!builtInChestId(node.id) && (has(node,'Items') || pending(node))))incomplete=true;
      if(!modern && list(cargo)){
        const sail=cargo[27];
        if((air(sail) || !sail) && Array.isArray(node.Tags) && node.Tags.includes('cq_sail'))incomplete=true;
        if(sail && !air(sail) && (typeof sail.id!=='string' || !/^minecraft:[a-z_]+_banner$/.test(sail.id) || sail.Count!==1))incomplete=true;
      }
      for(const row of chestRows)append('chest',row.id,row.qty,row.slot);
    }else if(!modern && has(node,'count'))incomplete=true;
    return {manifest,incomplete};
  }

  // Sparse inventory slots belong to a single list. Never compare two
  // records claiming the same slot as independent stacks. Keep unrelated
  // sibling slots available even if a different slot has a duplicate.
  function disputedRows(key,rows,player,modern){
    const components=key==='minecraft:container'||key==='container';
    const inventory=player && key==='Inventory';
    if(!components && !inventory && key!=='EnderItems' && key!=='Items')return;
    if(!list(rows) || (components && !modern))return ()=>true;
    const index=row=>{
      if(!obj(row))return -1;
      const n=components?row.slot:row.Slot;
      if(!Number.isInteger(n) || (components ? n<0||n>255 : n< -128||n>127))return -1;
      return n&255;
    };
    const seen=new Set(),repeated=new Set();
    for(const row of rows){
      const i=index(row);
      if(seen.has(i))repeated.add(i);
      seen.add(i);
    }
    return row=>{
      const i=index(row);
      if(i<0 || repeated.has(i) || unusual(row))return true;
      if(inventory && i>=36 && (i<100 || i>103) && i!==150)return true;
      if(key==='EnderItems' && i>=27)return true;
      if(components)return !nativeItem(row.item) || Object.keys(row).some(k=>k!=='slot'&&k!=='item');
      return modern ? !stack(row) : !valid(row)||!itemId(row.id)||has(row,'components')||
        has(row,'count')||(has(row,'tag')&&!obj(row.tag));
    };
  }
  function conflictingAncestor(node,modern){
    if(pending(node) || listPresent(node,['container_loot']))return true;
    if(has(node,'minecraft:container') && has(node,'container'))return true;
    if(has(node,'minecraft:custom_data') && has(node,'custom_data'))return true;
    if(listPresent(node,['container']) && (listPresent(node,['block_entity_data','bundle_contents']) ||
       has(node,'Items') || has(node,'BlockEntityTag') || has(node,'!minecraft:container') ||
       has(node,'!container')))return true;
    if(has(node,'Items') && has(node,'BlockEntityTag'))return true;
    if(typeof node.id!=='string')return false;
    if(has(node,'components') && (has(node,'tag') || has(node,'Count') || !modern))return true;
    if(modern && (has(node,'Count') || has(node,'tag')))return true;
    return false;
  }

  function inspect(root, path, chunk, hit, warn) {
    if (!obj(root)) return warn('Missing compound at the root');
    const data = path==='level.dat' ? root.Data : root;
    if (!obj(data)) return warn('Missing world data');
    if (!versions.has(data.DataVersion)) warn('Unverified or missing save version');
    const modern=Number.isInteger(data.DataVersion)&&data.DataVersion>=3837;
    const reg = path.match(region);
    const area = dimension(reg?.[1]);
    const fallback = Number.isInteger(chunk.x) ? 'chunk '+chunk.x+', '+chunk.z : '';
    const markedDrops=new WeakSet();
    function report(rec,drop){
      if(drop && rec.kind!=='Boat'){
        rec.drop=drop;
        rec.loc=drop.position;
        if(!markedDrops.has(drop)){
          markedDrops.add(drop);
          warn('Dropped cargo at '+(drop.position||'unknown position')+' · check a backup before loading');
        }
      }
      hit(rec);
    }
    function walk(node, location, trail, depth, entity=false, drop=null, inherited=false) {
      if (!obj(node)) return;
      if (depth>80) return warn('Container nesting too deep');
      const pos = where(node,location);
      let disputed=inherited;
      const inheritance=inherited ? {incomplete:true,uncertainParent:true} : {};
      const add = (kind,title,items,notes,review=false) => {
        const chestRows=[];
        const chest=kind==='Boat'?builtInChest(node,data.DataVersion,chestRows):undefined;
        if(chest?.problem)notes.push(chest.problem);
        if (notes.length) warn('Check '+kind.toLowerCase()+' by hand');
        const lines=inventoryLines(node,kind,items,notes,chestRows,data.DataVersion);
        disputed=disputed||lines.incomplete;
        report({kind,title,...lines,...inheritance,...(chest?{chest}:{}),...(!modern?{slots:items.slice(0,32).map(x=>x.at||0)}:{}),
          items:items.slice(0,32).map(x=>(modern&&x.at?'#'+x.at+' · ':'')+x.Count+' × '+itemName(x.id)),notes,review,count:items.length,area:zone,loc:pos,trail,path:label(path)},drop);
      };
      const compass=sailingCompass(node,modern,versions.has(data.DataVersion));
      if(compass){
        // Keep navigation sightings separate from boat and bindle stack totals.
        if(compass.problem)warn('Check sailing compass by hand');
        report({kind:'Compass',title:compass.title,target:compass.target,tip:compass.tip,
          manifest:[],incomplete:!!compass.problem,...inheritance,
          notes:compass.problem?['Compare an older world copy']:[],review:false,count:0,items:[],
          area:zone,loc:pos,trail,path:label(path)},drop);
      }
      if(node.id==='carryandquarry:bindle' && (modern || (!has(node,'Count')&&(has(node,'count')||has(node,'components'))))){
        modernBag(node,add,modern && versions.has(data.DataVersion));
      }else if (node.id==='carryandquarry:bindle') {
        const notes=[],items=[],seen=new Set(), t=node.tag, bag=t?.BlockEntityTag;
        if (!valid(node) || unusual(node)) notes.push('Unusual bindle count or slot');
        if (has(node,'components') || has(node,'BlockEntityTag') || (t!==undefined && !obj(t)) ||
            (bag!==undefined && !obj(bag)) || (obj(bag) && Object.keys(bag).some(k=>!['Items','LootTable','LootTableSeed'].includes(k))))
          notes.push('Unrecognized storage');
        if ([node,t,bag].some(pending)) notes.push('Loot table or seed present · contents may be pending');
        // Only the native sparse list contributes sightings. A second list
        // may repeat it, disagree with it or be the only trace of cargo.
        for (const extra of [node.Items,t?.Items]) {
          if (extra===undefined) continue;
          const reason=!list(extra) || extra.some(x=>!valid(x)) ? 'Malformed extra item list'
            : !extra.length ? 'Extra inventory tag · its list is empty'
            : list(bag?.Items) && bag.Items.length ? 'Conflicting item lists' : 'Items outside the usual bindle storage';
          if (!notes.includes(reason)) notes.push(reason);
        }
        if (bag?.Items!==undefined && !list(bag.Items)) notes.push('Unreadable contents');
        if (list(bag?.Items)) {
          for (const x of bag.Items) {
            if (!valid(x)) { if (!notes.includes('Invalid stack')) notes.push('Invalid stack'); continue; }
            if ((unusual(x) || (has(x,'tag') && !obj(x.tag)) || has(x,'components')) && !notes.includes('Unexpected stack data'))
              notes.push('Unexpected stack data');
            const n = Number.isInteger(x.Slot) ? x.Slot & 255 : -1;
            if (!Number.isInteger(x.Slot) || x.Slot < -128 || x.Slot>127 || seen.has(n)) {
              if (!notes.includes('Check slot numbers')) notes.push('Check slot numbers');
            }
            seen.add(n);
            const at=n>=0 && x.Slot>=-128 && x.Slot<=127 && !unusual(x) ? n+1 : 0;
            items.push({id:x.id,Count:x.Count,at,
              untrusted:unusual(x)||has(x,'count')||has(x,'components')});
          }
        }
        if (items.length && node.Count>1) notes.push('Stacked bindles with cargo');
        const review=notes.length>0;
        if ([...seen].some(n=>n>8) || items.length>9) notes.push('Check beyond slot 9');
        const dye = t?.carryandquarry_color;
        const color = Number.isInteger(dye) && dyes[dye] || '';
        if (dye!==undefined && !color) notes.push('Unknown color');
        const title = [color, t?.carryandquarry_upgraded ? 'upgraded' : '', 'bindle'].filter(Boolean).join(' ');
        add('Bindle',title[0].toUpperCase()+title.slice(1)+(node.Count>1?' × '+node.Count:''),items,notes,review);
      }
      const inv=node.carryandquarry_cargo, attachment=node.carryandquarry_attachment;
      const tags=Array.isArray(node.Tags)?node.Tags:[];
      const marked=tags.includes('cq_cargo'), barrel=tags.includes('cq_barrel'), flag=tags.includes('cq_sail');
      if(modern){
        componentBoat(node,add,versions.has(data.DataVersion));
      }else if (marked || barrel || flag || attachment!==undefined || inv!==undefined) {
        const notes=[],items=[];
        let sail='',crate='';
        if (inv!==undefined) {
          if (!Array.isArray(inv) || inv.length!==28) notes.push('Unexpected hold layout');
          if (Array.isArray(inv)) inv.forEach((v,i)=>{
            if (air(v)) return;
            if (!valid(v)) { if (!notes.includes('Invalid entry')) notes.push('Invalid entry'); return; }
            if (i===27) sail=itemName(v.id);
            else items.push({id:v.id,Count:v.Count,at:i<27?i+1:0,
              untrusted:unusual(v)||has(v,'count')||has(v,'components')||(has(v,'tag')&&!obj(v.tag))});
          });
        }
        if (attachment!==undefined && !air(attachment)) {
          if (!valid(attachment) || !['minecraft:chest','minecraft:barrel'].includes(attachment.id)) notes.push('Unknown attachment');
          else crate=itemName(attachment.id);
        }
        if (crate && !marked) notes.push('Missing crate marker');
        if (barrel && !marked || marked && crate && (crate==='barrel')!==barrel) notes.push('Conflicting crate tags');
        if (!crate && (barrel || marked)) crate=barrel?'barrel':'chest';
        if (sail && !flag) notes.push('Missing sail marker');
        if (flag && !sail) sail='sail';
        if (items.length && !crate) notes.push('No crate marker');
        if (crate || sail || items.length || notes.length) {
          const title=[crate && crate+' hold',sail].filter(Boolean).join(' + ') || 'Boat cargo';
          add('Boat',title[0].toUpperCase()+title.slice(1),items,notes);
        }
      }
      // Entity lists and real passengers establish an entity context. Stored
      // item frames, spawn eggs and EntityTag data never create dropped items.
      // Preserve list sightings and counts even when a parent is unreliable.
      // Passenger entities are separate and do not inherit an invalid hold.
      disputed=disputed||!!compass?.problem||conflictingAncestor(node,modern);
      const loose=entity && node.id==='minecraft:item';
      if(loose && !obj(node.Item))warn('Unreadable dropped item stack');
      for (const [k,v] of Object.entries(node)) {
        if(k==='SelectedItem' && Array.isArray(node.Inventory))continue;
        if (Array.isArray(v)) {
          const passenger=entity && k==='Passengers';
          const ambiguous=disputed ? null : disputedRows(k,v,!reg && !depth,modern);
          for (let i=0;i<v.length;i++) if (obj(v[i])) {
            const name=itemName(v[i].id);
            const suffix = name && v[i].id!=='carryandquarry:bindle' ? ' · '+name : '';
            walk(v[i],pos,trail+' › '+(k==='Items'&&builtInChestId(node.id)?'Built-in chest · ':'')+slot(k,v[i],i)+suffix,depth+1,
                 passenger,drop,passenger?inherited:disputed||!!ambiguous?.(v[i]));
          }
        } else if (obj(v)) {
          const next = ['tag','BlockEntityTag','components','equipment'].includes(k) ? trail :
            trail+' › '+(k==='offhand'?'Offhand':itemName(v.id)||label(k));
          const carrier=loose && k==='Item' ? looseItem(node,pos,versions.has(data.DataVersion)) : drop;
          const malformed=['Inventory','Items','EnderItems','minecraft:container','container'].includes(k);
          walk(v,pos,next,depth+1,false,carrier,disputed||malformed);
        }
      }
    }
    let zone=area;
    if (reg) {
      const field=reg[2]==='entities'?'Entities':'block_entities';
      if (field==='block_entities' && (data.xPos!==chunk.x || data.zPos!==chunk.z) ||
          field==='Entities' && (!Array.isArray(data.Position) || data.Position[0]!==chunk.x || data.Position[1]!==chunk.z))
        warn('Check chunk coordinates');
      const fields=field==='block_entities' && has(data,'entities') ? [field,'entities'] : [field];
      for (const key of fields) {
        if (!Array.isArray(data[key])) {
          if (data[key]===undefined && key==='block_entities' && typeof data.Status==='string' &&
              !['full','minecraft:full'].includes(data.Status)) continue;
          warn('Missing '+key+' list');
          continue;
        }
        for (const node of data[key]) {
          if (obj(node)) walk(node,fallback,itemName(node.id)||'Container',0,key==='Entities'||key==='entities');
          else warn('Unexpected entry in '+key);
        }
      }
    } else {
      const player=path==='level.dat'?data.Player:data;
      if (player===undefined && path==='level.dat') return;
      if (!obj(player) || !Array.isArray(player.Inventory)) warn('Missing player inventory');
      if (obj(player) && player.EnderItems!==undefined && !Array.isArray(player.EnderItems)) warn('Unreadable Ender chest');
      if (obj(player)) {
        zone=typeof player.Dimension==='string'?dimension(player.Dimension):'Unknown dimension';
        walk(player,'',path==='level.dat'?'Local player':'Player '+path.split('/').pop().slice(0,8),0);
      }
    }
  }
  // Accept one world root only. No fallback to a recursive search for nested world backups.
  function select(files) {
    const paths = new Map(), selected=[], ignored=[];
    if (!files.length) throw Error('Choose an unzipped copy of one world.');
    const base=files[0].path.split('/')[0];
    for (const {file:f,path:full} of files) {
      if (!base || !full.startsWith(base+'/') || full.includes('\\') || full.split('/').some(s=>s==='.'||s==='..')) throw Error('Select one world folder.');
      const path=full.slice(base.length+1), m=path.match(region);
      if (path==='level.dat' || /^(?:playerdata|players\/data)\/[^/]+\.dat$/.test(path) || m && (m[3]==='r')===(m[6]==='mca')) {
        if (paths.has(path)) throw Error('Duplicate save paths. Select a single world copy.');
        paths.set(path,f);
        if (!path.endsWith('.mcc')) selected.push(path);
      } else if (/(?:^|\/)(?:region|entities)\/.*\.mca$/.test(path) || path.endsWith('/level.dat')) ignored.push(path);
    }
    if (!paths.has('level.dat')) throw Error('Choose the world folder containing level.dat, one level above region. Unzip the backup first.');
    selected.sort((a,b)=>a===b?0:a==='level.dat'?-1:b==='level.dat'?1:a.localeCompare(b,'en'));
    return {selected,paths,ignored};
  }
  async function scan(files,progress,readFile) {
    const {selected,paths,ignored}=select(files);
    let worldDataVersion,mixed=0;
    let version='',total=0,stacks=0,issues=0,read=0,roots=0,processed=0,players=0,boats=0,bags=0,loaded=0;
    let builtIn=0,chestStacks=0,checkBuiltIn=0,review=0,compasses=0,uncertainCompass=0;
    const hits=[], problems=[], playerPaths=[], referenced=new Set();
    function issue(path,message) {
      issues++;
      if (problems.length<40) problems.push(label(path)+' · '+label(message));
    }
    for (const p of ignored) issue(p,'Outside the standard world layout');
    if (!selected.some(p=>p.startsWith('region/')||p.startsWith('dimensions/minecraft/overworld/region/'))) issue('Overworld','No terrain region files');
    if (!selected.some(p=>p.startsWith('entities/')||p.startsWith('dimensions/minecraft/overworld/entities/'))) issue('Overworld','No entity files. Check boats in game');
    const dropsSeen=new WeakSet();
    let drops=0,dropRecords=0,nearExpiry=0,unknownDrops=0;
    const hit = rec=>{
      if(rec.drop){
        dropRecords++;
        if(!dropsSeen.has(rec.drop)){
          dropsSeen.add(rec.drop);
          drops++;
          if(rec.drop.urgency)nearExpiry++;
          if(rec.drop.uncertain)unknownDrops++;
        }
      }
      total++; stacks+=rec.count;
      if (rec.kind==='Compass') {compasses++; if (rec.notes.length) uncertainCompass++;}
      else if (rec.kind==='Boat') {
        boats++;
        if(rec.chest){builtIn++;chestStacks+=rec.chest.count;if(rec.chest.problem)checkBuiltIn++;}
      } else { bags++; if(rec.review) review++; else if(rec.items.length) loaded++; }
      if (hits.length<2000) {
        rec.trail=rec.trail.slice(0,640); hits.push(rec);
      }
    };
    for (const path of selected) {
      const prefix=path.slice(0,path.lastIndexOf('/')+1);
      if (path.startsWith('playerdata/') || path.startsWith('players/data/')) {
        players++;
        if (!uid.test(path.split('/').pop())) issue(path,'Unusual player filename');
        else if(playerPaths.length<2000)playerPaths.push(path);
      }
      let count=0;
      const warn=msg=>issue(path,msg);
      const before=issues;
      await readFile(paths.get(path),(r,c)=>{
        count++; roots++;
        if (path==='level.dat') {
          worldDataVersion=r?.Data?.DataVersion;
          version=versions.get(worldDataVersion)||'';
        }
        // A version difference alone is normal. Identify only cargo-bearing
        // records crossing the 1.20.5 item-format boundary, in either direction.
        const saved=path==='level.dat'?worldDataVersion:r?.DataVersion;
        const crosses=version && versions.has(saved) && (saved<3837)!==(worldDataVersion<3837);
        let flagged=false;
        inspect(r,path,c,rec=>{
          if(crosses){
            rec.bridge='Saved in '+versions.get(saved)+' · World '+version+' · Different item storage';
            mixed++;
            if(!flagged){warn(rec.bridge);flagged=true;}
          }
          hit(rec);
        },warn);
      },warn,basename=>{
        referenced.add(prefix+basename);
        return paths.get(prefix+basename) || null;
      });
      if (count) read++;
      else if (issues===before) warn('No readable records');
      processed++;
      progress(processed,selected.length,total);
    }
    for (const path of paths.keys()) if (path.endsWith('.mcc') && !referenced.has(path)) issue(path,'Unreferenced external chunk');
    if(version.startsWith('26.') && !selected.some(p=>p.startsWith('players/data/')))
      issue('Players','No players/data records. Check each player before moving this world.');
    if(selected.some(p=>p.startsWith('players/data/')) && selected.some(p=>p.startsWith('playerdata/')))
      issue('Players','Both player folders found. A player may appear twice.');
    return {drops,dropRecords,nearExpiry,unknownDrops,mixed,builtIn,chestStacks,checkBuiltIn,version,total,stacks,issues,read,roots,processed,players,playerPaths,boats,bags,loaded,review,compasses,uncertainCompass,hits,problems};
  }
  return {scan,inspect,select};
})();
