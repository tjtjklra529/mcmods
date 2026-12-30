// Material accounting for an exact, initially verified Carry & Quarry recipe set.
((root, create) => {
  'use strict';
  const api = create();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QuarryTrip = api;
})(globalThis, () => {
  'use strict';
  const slag = 'carryandquarry:slag';
  const impurity = 'amorphous_impurity';
  const limit = key => key===impurity ? 100000 : 4096;
  const add = (map, key, n) => { if (n) map.set(key, (map.get(key) || 0) + n); };
  function producers(book) {
    const via = new Map();
    for (const [k,r] of Object.entries(book)) {
      // Packing and unpacking are inverse operations. Pack only when explicitly ordered.
      if (r.optional==='Mineral Packing') continue;
      if (!r.out.startsWith('carryandquarry:') || r.kind === 'special' || r.kind === 'chance') continue;
      via.set(r.out, via.has(r.out) ? null : k);
    }
    return via;
  }
  // An order is the amount to craft and set aside. Supplies pay for ingredients
  // only. First pool all demand on each subrecipe, then round it up once.
  function plan(book, orders, stock = new Map()) {
    const via = producers(book);
    const sorted = [], active = new Set(), done = new Set(), eligible = new Set();
    function visit(k) {
      if (done.has(k)) return;
      if (active.has(k)) throw Error('Circular recipe ' + k);
      active.add(k);
      for (const id of book[k].slots) {
        if (!id) continue;
        eligible.add(id);
        if (book[k].optional==='Mineral Packing') continue;
        const child = via.get(id);
        if (child) visit(child);
      }
      active.delete(k);
      done.add(k);
      sorted.push(k);
    }
    for (const [k,n] of orders) {
      if (!Object.hasOwn(book,k) || !Number.isInteger(n) || n < 1 || n > limit(k)) return null;
    }
    for (const [id,n] of stock) {
      if (typeof id !== 'string' || !Number.isInteger(n) || n < 0 || n > 999999) return null;
    }
    for (const k of [...orders.keys()].sort()) visit(k);
    const goods = new Map(), used = new Map(), spare = new Map(), recovered = new Map();
    const demand = new Map(), work = new Map();
    function take(id,n) {
      const have = Math.min((stock.get(id) || 0) - (used.get(id) || 0), n);
      add(used,id,have);
      return n - have;
    }
    // Reserve loose materials before the other recipes spend stock. Never
    // unpack a block just to pack it again. Other recipes may unpack as usual.
    for (const [k,n] of orders) if (book[k].optional==='Mineral Packing') {
      const id = book[k].slots[0];
      add(goods,id,take(id,n*4));
    }
    for (let i=sorted.length-1; i>=0; i--) {
      const key = sorted[i], r = book[key], target = orders.get(key) || 0;
      const chance = r.kind === 'chance', size = r.yieldCount;
      let runs = chance ? target : Math.ceil(target / size);
      let extra = chance ? 0 : runs * size - target;
      if (via.get(r.out) === key) {
        // Use the unavoidable overrun of the reserved order before spending inventory.
        const want = demand.get(r.out) || 0;
        const shared = Math.min(want, extra);
        const still = take(r.out, want - shared);
        const more = Math.ceil(still / size);
        extra += more * size - still - shared;
        runs += more;
      }
      if (!runs) continue;
      add(spare,r.out,extra);
      if (key === 'steel_ingot') add(recovered,slag,runs);
      if (r.optional!=='Mineral Packing') for (const id of r.slots) if (id) add(demand,id,runs);
      work.set(key,{key,runs,output:runs*size});
    }
    for (const [id,n] of demand) {
      if (via.get(id)) continue;
      const reclaim = Math.min(n, recovered.get(id) || 0);
      add(goods,id,take(id,n-reclaim));
    }
    for (const [id,n] of recovered) add(spare,id,Math.max(0,n-(demand.get(id) || 0)));
    // Steel itself never needs slag. Finish its chain before any slag-consuming
    // step so the crafting-grid remainder can actually be used at that point.
    const steps = sorted.filter(k => work.has(k)).map(k => work.get(k));
    if (recovered.size && demand.has(slag)) {
      const first = steps.findIndex(s => book[s.key].slots.includes(slag));
      const steel = steps.findIndex(s => s.key === 'steel_ingot');
      if (steel > first) {
        const chain = new Set();
        function include(k) {
          if (!k || chain.has(k)) return;
          chain.add(k);
          for (const id of book[k].slots) include(via.get(id));
        }
        include('steel_ingot');
        steps.splice(0,steps.length,...steps.filter(s => chain.has(s.key)),...steps.filter(s => !chain.has(s.key)));
      }
    }
    for (const [k,n] of orders) if (book[k].optional==='Mineral Packing') add(demand,book[k].slots[0],n*4);
    return {goods,used,spare,recovered,demand,eligible,steps};
  }

  // Names in shared links are recipe keys and ingredient IDs from the selected
  // release. Never infer a different game version from a partial list.
  function encode(file,orders,stock,goal=1) {
    const params = new URLSearchParams({file:String(file)});
    const pairs = map => [...map].filter(([,n])=>n>0).map(([k,n])=>k+'~'+n).join(',');
    if (orders.size) params.set('make',pairs(orders));
    const have = pairs(stock);
    if (have) params.set('have',have);
    if (orders.has(impurity) && goal>1) params.set('goal',goal);
    return '/quarry/trip/?'+params;
  }
  function decode(data,query) {
    const params = new URLSearchParams(query);
    const exact = ['make','have','file','goal'];
    if (query.length > 10000 || exact.some(k=>params.getAll(k).length>1)) return null;
    const id = params.get('file');
    if (!id && (params.has('make') || params.has('have') || params.has('file'))) return null;
    const file = data.files.find(f=>String(f.id)===(id || '9856531'));
    if (!file) return null;
    function parse(key,limit) {
      const values = new Map();
      if (!params.has(key)) return values;
      for (const pair of params.get(key).split(',')) {
        const match = /^([a-z0-9_:#]+)~([1-9][0-9]{0,5})$/.exec(pair);
        if (!match || +match[2]>limit || values.has(match[1])) return null;
        values.set(match[1],+match[2]);
      }
      return values;
    }
    const orders = parse('make',limit(impurity)), stock = parse('have',999999);
    if (!orders || !stock) return null;
    const goal=Number(params.get('goal') ?? 1);
    if (params.has('goal') && (!orders.has(impurity) || !/^[1-9]\d?$/.test(params.get('goal')) || goal>64)) return null;
    const result = plan(data.sets[file.book],orders,stock);
    if (!result || [...stock.keys()].some(id=>!result.eligible.has(id))) return null;
    return {file,orders,stock,goal};
  }
  return {plan,encode,decode,limit,impurity};
});
