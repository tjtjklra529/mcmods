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
  function inspect(root, path, chunk, hit, warn) {
    if (!obj(root)) return warn('Missing compound at the root');
    const data = path==='level.dat' ? root.Data : root;
    if (!obj(data)) return warn('Missing world data');
    if (!versions.has(data.DataVersion)) warn('Unverified or missing save version');
    const modern=Number.isInteger(data.DataVersion)&&data.DataVersion>=3837;
    const reg = path.match(region);
    const area = dimension(reg?.[1]);
    const fallback = Number.isInteger(chunk.x) ? 'chunk '+chunk.x+', '+chunk.z : '';
    function walk(node, location, trail, depth) {
      if (!obj(node)) return;
      if (depth>80) return warn('Container nesting too deep');
      const pos = where(node,location);
      const add = (kind,title,items,notes,review=false) => {
        if (notes.length) warn('Check '+kind.toLowerCase()+' by hand');
        hit({kind,title,items:items.slice(0,32).map(x=>(x.at?'#'+x.at+' · ':'')+x.Count+' × '+itemName(x.id)),notes,review,count:items.length,area:zone,loc:pos,trail,path:label(path)});
      };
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
            seen.add(n); items.push(x);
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
            else items.push(v);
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
      for (const [k,v] of Object.entries(node)) {
        if(k==='SelectedItem' && Array.isArray(node.Inventory))continue;
        if (Array.isArray(v)) {
          for (let i=0;i<v.length;i++) if (obj(v[i])) {
            const name=itemName(v[i].id);
            const suffix = name && v[i].id!=='carryandquarry:bindle' ? ' · '+name : '';
            walk(v[i],pos,trail+' › '+slot(k,v[i],i)+suffix,depth+1);
          }
        } else if (obj(v)) {
          const next = ['tag','BlockEntityTag','components','equipment'].includes(k) ? trail :
            trail+' › '+(k==='offhand'?'Offhand':itemName(v.id)||label(k));
          walk(v,pos,next,depth+1);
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
          if (obj(node)) walk(node,fallback,itemName(node.id)||'Container',0);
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
    let version='',total=0,stacks=0,issues=0,read=0,roots=0,processed=0,players=0,boats=0,bags=0,loaded=0;
    let review=0;
    const hits=[], problems=[], referenced=new Set();
    function issue(path,message) {
      issues++;
      if (problems.length<40) problems.push(label(path)+' · '+label(message));
    }
    for (const p of ignored) issue(p,'Outside the standard world layout');
    if (!selected.some(p=>p.startsWith('region/')||p.startsWith('dimensions/minecraft/overworld/region/'))) issue('Overworld','No terrain region files');
    if (!selected.some(p=>p.startsWith('entities/')||p.startsWith('dimensions/minecraft/overworld/entities/'))) issue('Overworld','No entity files. Check boats in game');
    const hit = rec=>{
      total++; stacks+=rec.count;
      if (rec.kind==='Boat') boats++; else { bags++; if(rec.review) review++; else if(rec.items.length) loaded++; }
      if (hits.length<2000) {
        rec.trail=rec.trail.slice(0,640); hits.push(rec);
      }
    };
    for (const path of selected) {
      const prefix=path.slice(0,path.lastIndexOf('/')+1);
      if (path.startsWith('playerdata/') || path.startsWith('players/data/')) {
        players++; if (!uid.test(path.split('/').pop())) issue(path,'Unusual player filename');
      }
      let count=0;
      const warn=msg=>issue(path,msg);
      const before=issues;
      await readFile(paths.get(path),(r,c)=>{
        count++; roots++;
        if (path==='level.dat') version=versions.get(r?.Data?.DataVersion)||'';
        inspect(r,path,c,hit,warn);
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
    return {version,total,stacks,issues,read,roots,processed,players,boats,bags,loaded,review,hits,problems};
  }
  return {scan,inspect,select};
})();
