// Glass Shard smelting. Each completed attempt is an independent 1-in-1,000 roll.
((root, create) => {
  'use strict';
  const api = create();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ShardOdds = api;
})(globalThis, () => {
  'use strict';
  const limit = 2000000;
  function check(value, min, max) {
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new RangeError('Expected an integer from ' + min + ' to ' + max);
    }
  }

  function chance(attempts, goal) {
    check(attempts, 0, limit);
    check(goal, 1, 500);
    if (attempts < goal) return 0;
    if (goal === 1) return -Math.expm1(attempts * Math.log1p(-0.001));

    // Scale all binomial weights by the most likely outcome. Weights decrease
    // in both directions. Sum successes directly to retain very small odds.
    const mode = Math.floor((attempts + 1) / 1000);
    let less = mode < goal ? 1 : 0, enough = 1 - less;
    let weight = 1;
    for (let k = mode; k > 0; --k) {
      weight *= 999 * k / (attempts - k + 1);
      if (k > goal) enough += weight;
      else if (less + weight === less) break;
      else less += weight;
    }
    weight = 1;
    for (let k = mode; k < attempts; ++k) {
      weight *= (attempts - k) / (999 * (k + 1));
      if (k + 1 < goal) less += weight;
      else if (enough + weight === enough) break;
      else enough += weight;
    }
    return enough / (less + enough);
  }

  function required(goal, percent) {
    check(goal, 1, 500);
    check(percent, 1, 99);
    let lo = goal, hi = limit;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (chance(mid, goal) < percent / 100) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  return Object.freeze({chance, required});
});
