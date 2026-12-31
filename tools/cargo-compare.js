// Compare sightings in two read-only reports, never a deduplicated player inventory.
'use strict';
globalThis.CarryCompare = (() => {
  const stores = {bindle:'Bindles',hold:'Attached holds',chest:'Built-in chests'};
  const priorities = {fewer:0,more:1,slots:2,same:3};
  const playerPath=/^(?:playerdata|players\/data)\//;
  const uuid=/^(?:playerdata|players\/data)\/([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})\.dat$/i;
  function canonical(path){
    const user=path.match(uuid);
    if(user)return 'Player '+user[1].toLowerCase();
    return path.replace(/^dimensions\/minecraft\/overworld\/(?=region\/|entities\/)/,'')
      .replace(/^dimensions\/minecraft\/the_nether\/(?=region\/|entities\/)/,'DIM-1/')
      .replace(/^dimensions\/minecraft\/the_end\/(?=region\/|entities\/)/,'DIM1/');
  }
  // Match a renamed file only if each copy contains at most one possible source.
  function sources(a,b) {
    const ambiguous=new Set();
    function paths(report){
      const seen=new Set(),users=new Set();
      const entries=new Set([...(report.playerPaths||[]),...report.hits.map(r=>r.path)]);
      for (const raw of entries){
        const key=canonical(raw);
        if(seen.has(key))ambiguous.add(key);
        seen.add(key);
        if(playerPath.test(raw))users.add(key);
      }
      return users;
    }
    const left=paths(a),right=paths(b);
    const coverage=a.players!==b.players || left.size!==right.size || [...left].some(k=>!right.has(k));
    const limited=[a,b].some(r=>r.players>(r.playerPaths||[]).length);
    const path=r=>{
      const name=canonical(r.path);
      return ambiguous.has(name)||limited&&playerPath.test(r.path)?r.path:name;
    };
    const source=r=>r.path==='level.dat'?'Local player':
      playerPath.test(r.path)||ambiguous.has(canonical(r.path))?path(r):'World';
    return {path,source,coverage,limited,conflicts:ambiguous.size};
  }
  const ok = (line,rec) => line && typeof line.id==='string' && line.id.length<=256 &&
    /^[a-z0-9._-]+:[a-z0-9_./-]+$/.test(line.id) && line.id!=='minecraft:air' &&
    Number.isInteger(line.qty) && line.qty>0 && line.qty<=127 &&
    Number.isInteger(line.slot) && line.slot>0 && line.slot<=256 &&
    (rec.kind==='Bindle' ? line.store==='bindle' :
      rec.kind==='Boat' && line.slot<=27 && (line.store==='hold'||line.store==='chest'));
  function reliable(rec) {
    if (rec.incomplete!==false || rec.bridge || rec.review || rec.notes.length ||
        rec.chest?.problem || !Array.isArray(rec.manifest) ||
        rec.manifest.length!==rec.count+(rec.chest?.count||0) || rec.manifest.length>59) return false;
    const slots=new Set();
    let chest=0;
    for(const l of rec.manifest){
      if(!ok(l,rec))return false;
      const key=l.store+':'+l.slot;
      if(slots.has(key))return false;
      slots.add(key);
      if(l.store==='chest')chest++;
    }
    return chest===(rec.chest?.count||0);
  }
  function position(r,context) {
    // A player's feet can move without moving an inventory slot. A boat can
    // change from chest_boat to oak_chest_boat without changing its hold.
    const world=r.path!=='level.dat'&&!playerPath.test(r.path);
    const container=r.trail.replace(/^(?:(?:oak|birch|spruce|acacia|mangrove|dark oak|cherry|pale oak|jungle) )?chest boat(?= › |$)/,'chest boat')
      .replace(/^Player [\da-f]{8}(?= › |$)/i,'Player');
    return JSON.stringify([context.path(r),world?r.area:'',world?r.loc:'',container,!!r.drop]);
  }
  function collect(report,side,groups,context) {
    const stats={excluded:0,omitted:Math.max(0,report.total-report.hits.length),used:0,stacks:0};
    for (const r of report.hits) {
      if(r.kind==='Compass')continue;
      if(!report.version || !reliable(r)){stats.excluded++;continue;}
      stats.used++;
      const src=context.source(r);
      for(const line of r.manifest) {
        const {id,qty,slot,store}=line;
        const key=JSON.stringify([id,store,src]);
        let row=groups.get(key);
        if(!row){
          row={id,store,label:stores[store],src,earlier:[],later:[],a:0,b:0};
          groups.set(key,row);
        }
        row[side].push({r,qty,slot});
        if(side==='earlier')row.a+=qty;else row.b+=qty;
        stats.stacks++;
      }
    }
    stats.partial=!!(stats.omitted || stats.excluded || report.issues || report.mixed ||
      !report.version || report.read!==report.processed || report.drops);
    return stats;
  }
  function equalPositions(left,right,context) {
    if(left.length!==right.length)return false;
    const pool=new Map();
    const key=x=>position(x.r,context)+'/'+x.slot+'/'+x.qty;
    for(const a of left){const k=key(a);pool.set(k,1+(pool.get(k)||0));}
    for(const b of right){
      const k=key(b), n=pool.get(k);
      if(!n)return false;
      pool.set(k,n-1);
    }
    return true;
  }
  function compare(a,b) {
    const groups=new Map();
    const context=sources(a,b);
    const earlier=collect(a,'earlier',groups,context), later=collect(b,'later',groups,context);
    const rows=[...groups.values()];
    const counts={fewer:0,more:0,slots:0,same:0};
    for(const row of rows){
      row.diff=row.b-row.a;
      row.status=row.diff<0?'fewer':row.diff>0?'more':
        equalPositions(row.earlier,row.later,context)?'same':'slots';
      counts[row.status]++;
    }
    rows.sort((a,b)=>priorities[a.status]-priorities[b.status] || a.id.localeCompare(b.id,'en') ||
      a.label.localeCompare(b.label,'en') || a.src.localeCompare(b.src,'en'));
    const {coverage,conflicts,limited}=context;
    return {earlier,later,rows,counts,coverage,conflicts,limited,
      partial:earlier.partial||later.partial||coverage||!!conflicts||limited};
  }
  function matches(row,filter,text) {
    if(filter==='changes'?row.status==='same':filter!=='all' && row.status!==filter)return false;
    const q=text.trim().toLowerCase().replaceAll(' ','_');
    return !q||row.id.includes(q)||[row.src,row.label].some(x=>x.toLowerCase().replaceAll(' ','_').includes(q));
  }
  return Object.freeze({compare,matches});
})();
