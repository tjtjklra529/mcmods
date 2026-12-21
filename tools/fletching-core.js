/* Default Useful Stuff 0.0.1 recipes for Minecraft 26.1.2. No access to player files. */
function fletcher(data) {
  'use strict';
  const trim=id=>id.replace(/^minecraft:/,'');
  const aliases={iron_block:'Block of Iron',copper_block:'Block of Copper',slime_ball:'Slimeball',
    rabbit_foot:"Rabbit's Foot",redstone:'Redstone Dust',quartz:'Nether Quartz'};
  const label=id=>aliases[trim(id)]||trim(id).replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
  const coreMap=new Map(), finishMap=new Map(), shaftMap=new Map(), dyeMap=new Set(data.dyes.map(trim));
  const types=['arrows','shots','rework'];
  const forms={potion:'Potion',splash_potion:'Splash Potion',lingering_potion:'Lingering Potion'};
  // Standard bottles only. Extended, custom and upgraded potions aren't represented here.
  const potions=['Fire Resistance','Harming','Healing','Invisibility','Leaping','Night Vision','Poison',
                 'Regeneration','Slow Falling','Slowness','Strength','Swiftness','Water Breathing','Weakness'];
  const keys=new Map();
  for (const c of data.cores) for (const id of c.items) coreMap.set(trim(id),c);
  for (const s of data.shafts) shaftMap.set(trim(s.id),s);
  for (const m of data.modifiers) {
    for (const id of m.items) finishMap.set(trim(id),m);
    keys.set(m.effect,m);
  }
  for (const [k,v] of Object.entries(forms)) for(const p of potions) {
    const id=k+'~'+p.toLowerCase().replaceAll(' ','_');
    finishMap.set(id,{name:v+' of '+p,effect:id,items:[id],potion:k});
  }
  const pretty=id=>finishMap.get(id)?.potion?finishMap.get(id).name:label(id);
  const clamp=(val,min,max)=>Math.min(max,Math.max(min,val));
  const initial=()=>({type:'arrows',qty:8,core:'flint',shaft:'bamboo',effects:['sugar','glowstone_dust'],dyes:[]});
  function valid(p) {
    if (!p || !types.includes(p.type) || !Number.isInteger(p.qty) || p.qty<1 || p.qty>4096 ||
        !coreMap.has(p.core) || !shaftMap.has(p.shaft) || !Array.isArray(p.effects) || !Array.isArray(p.dyes) ||
        p.effects.length>3 || p.dyes.length>2 || !p.dyes.every(x=>dyeMap.has(x))) return false;
    const seen=new Set();
    for(const id of p.effects) {
      const m=finishMap.get(id);
      if(!m || seen.has(m.effect)) return false;
      seen.add(m.effect);
    }
    return true;
  }
  const encode=p=>[1,p.type,p.qty,p.core,p.shaft,p.effects.join('.'),p.dyes.join('.')].join('/');
  function decode(value) {
    if(typeof value!=='string'||value.length>240)return null;
    const [ver,type,n,core,shaft,a,b]=value.split('/');
    const p={type,qty:Number(n),core,shaft,effects:a?a.split('.'):[],dyes:b?b.split('.'):[]};
    return ver==='1' && valid(p) && encode(p)===value ? p:null;
  }
  function calculate(p) {
    if(!valid(p))throw Error('Choose a valid recipe.');
    const make=p.type==='arrows', upgrade=p.type==='rework', arrow=p.type!=='shots';
    const core=upgrade?{name:'Standard',damage:4,speed:1,gravity:1,color:'a0a0a0'}:coreMap.get(p.core);
    const shaft=make?shaftMap.get(p.shaft):null;
    const mods=p.effects.map(id=>finishMap.get(id));
    const effects=new Set(mods.map(m=>m.effect));
    const heavy=effects.has('weight'), swift=effects.has('swift');
    const damage=clamp(core.damage+(heavy?1:0),1,10);
    const speed=Math.fround(clamp(core.speed*(shaft?.speed??1)*(swift?1.15:1)*(heavy ? .85 : 1),.5,1.5));
    const gravity=clamp(core.gravity*(shaft?.gravity??1)*(heavy?1.2:1),.5,2);
    const stat={damage:arrow?damage/2:damage,speed,gravity:arrow?Math.fround(gravity):gravity};
    const batches=make?Math.ceil(p.qty/8):p.qty, count=make?8*batches:batches;
    const bill=new Map(),steps=[];
    let bottles=0;
    function use(id) {
      const name=pretty(id);
      bill.set(name,(bill.get(name)||0)+batches);
      if(data.bottles.includes('minecraft:'+(finishMap.get(id)?.potion||id)))bottles+=batches;
      return name;
    }
    // Always finish the shot before converting it. Reworking an arrow directly yields only one.
    const extra=p.effects.concat(p.dyes);
    const status=upgrade&&!extra.length?'Add an effect or a dye to change a plain arrow.':'';
    if(!status){
      let next=use(upgrade?'arrow':p.core);
      if(!make || extra.length){
        for(let i=0;i<Math.max(extra.length,1);i+=2) {
          const left=extra[i]?use(extra[i]):null, right=extra[i+1]?use(extra[i+1]):null;
          const output=upgrade?'1 arrow':'1 shot';
          steps.push({kind:upgrade?'upgrade':'finish',slots:upgrade?[left,right,next]:[next,left,right],output});
          next=upgrade?'Previous arrow':'Previous shot';
        }
      }
      if(make) steps.push({kind:'assemble',slots:[next,use(p.shaft),use('feather')],output:'8 arrows'});
    }
    return {core,shaft,mods,stat,steps,arrow,make,upgrade,status,bill:[...bill],batches,count:status?0:count,bottles};
  }
  return {calculate,decode,encode,valid,initial,types,trim,pretty,keys,coreMap,shaftMap,finishMap,dyeMap,forms,potions};
}
if (typeof module!=='undefined') module.exports=fletcher;
