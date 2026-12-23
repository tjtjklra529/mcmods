/* One successful Survival summon spends one Sigil. Drops belong to the party. */
((host) => {
  'use strict';
  const products = Object.freeze({apple:'Golden Apple', enchanted:'Enchanted Golden Apple',
    ingot:'Netherite Ingot', equip:'Netherite Ingot', server:null});
  const defaults = Object.freeze({players:3,each:1,craft:0,shards:0,spare:0,hearts:0,
    heldShards:0,sigils:0,obsidian:0,powder:0,diamonds:0,gold:0,rods:0});
  function supports(rule, key) {
    if (!Object.hasOwn(products, rule) || !Object.hasOwn(defaults, key)) return false;
    if (key === 'craft' || key === 'gold') return rule !== 'server';
    if (key === 'shards' || key === 'heldShards') return rule === 'server' || rule === 'equip';
    return true;
  }
  function valid(key, value) {
    return Number.isInteger(value) && (key === 'players' ? value >= 1 && value <= 64 : value >= 0 && value <= 999);
  }
  function calculate(rule, counts) {
    if (!Object.hasOwn(products, rule)) throw new RangeError('Unknown release');
    const c = {...defaults};
    for (const key of Object.keys(c)) {
      if (!supports(rule, key) || (key==='rods' && !Object.hasOwn(counts,key))) continue;
      if (!valid(key, counts[key])) throw new RangeError('Invalid ' + key);
      c[key] = counts[key];
    }
    const target = c.players * c.each + c.craft;
    const wins = Math.max(0, target - c.hearts, c.shards - c.heldShards);
    const make = Math.max(0, wins + c.spare - c.sigils);
    const missingPowder = Math.max(0,4*make-c.powder);
    const convert = Math.min(c.rods,Math.ceil(missingPowder/2));
    const sparePowder = Math.max(0,2*convert-missingPowder);
    const need = {obsidian:Math.max(0, 4*make - c.obsidian), powder:Math.max(0, missingPowder - 2*convert),
      diamonds:Math.max(0, make - c.diamonds), gold:Math.max(0, 4*c.craft - c.gold)};
    // Continue the rotation between materials so total item counts also differ by at most one.
    let start = 0;
    const shares = Array.from({length:c.players}, () => ({}));
    for (const [key, count] of Object.entries(need)) {
      const base = Math.floor(count/c.players), remainder = count % c.players;
      for (let i=0; i<c.players; i++) shares[(i+start)%c.players][key] = base + Number(i < remainder);
      start = (start + remainder) % c.players;
    }
    return {wins,make,need,shares,target,convert,sparePowder,extraHearts:c.hearts + wins - target,
      extraShards:supports(rule,'shards') ? c.heldShards + wins - c.shards : 0,
      extraSigils:Math.max(c.spare, c.sigils - wins)};
  }
  // The installation card reads file and the reward picker reads reward.
  // An unspecified platform only identifies a loader on a single-loader file.
  function guide(slug, id, game, loader, loaders) {
    const q = new URLSearchParams({mc:game});
    const platform = loader || (loaders.length === 1 ? loaders[0] : '');
    if (platform) q.set('loader',platform);
    q.set('file',id);
    q.set('reward',id);
    return 'https://wiki.mcmods.esmp.app/mods/'+slug+'/?'+q;
  }
  const api = Object.freeze({products,defaults,supports,valid,calculate,guide});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else host.PixistoneHunt = api;
})(globalThis);
