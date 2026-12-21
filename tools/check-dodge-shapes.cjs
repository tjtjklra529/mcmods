'use strict';
// Compact reference cases from the Dec 14 published-file geometry audit.
// Positions are in blocks east and north. The marked player starts at (0, 8).
const assert = require('node:assert/strict');
const path = require('node:path');
const {hit, jump} = require(process.argv[2] ? path.resolve(process.argv[2])
    : path.resolve(__dirname, '../assets/dodge-math.js'));
const counts = {slam: 0, marks: 0, lanes: 0};
const hits = {slam: 0, marks: 0, lanes: 0};

function check(key, x, north, feet, rage, want) {
    const actual = hit(key, x, north, feet, rage);
    if (actual !== want) {
        assert.strictEqual(actual, want, JSON.stringify({key, x, north, feet, rage, want, actual}));
    }
    counts[key]++;
    if (actual) hits[key]++;
}

// Use the four corners of each rectangle, independent of the game's projections.
// The right strip has width 1.8, length 16 and bearing +0.30 radians east of north.
const east = [
    [-0.8598028402130454,   0.2659681859952056],
    [ 0.8598028402130454,  -0.2659681859952056],
    [ 5.588126146794478,   15.01941564001449],
    [ 3.868520466368387,   15.551352012004902]
];
const strips = [
    east.map(([x, y]) => [-x, y]).reverse(),
    [[-0.9, 0], [0.9, 0], [0.9, 16], [-0.9, 16]],
    east
];
function stripCount(x, north) {
    return strips.filter(poly => poly.every(([x0, y0], i) => {
        const [x1, y1] = poly[(i + 1) % poly.length];
        return (x1 - x0) * (north - y0) - (y1 - y0) * (x - x0) >= 0;
    })).length;
}

// Sweep a quarter-block lattice. Both directions and both health phases are included.
let positions = 0;
for (let i = -29; i <= 29; i++) {
    const x = i / 4;
    for (let j = -29; j <= 69; j++) {
        const north = j / 4;
        const lanes = stripCount(x, north);
        assert.equal(lanes, stripCount(-x, north));
        positions++;
        for (const rage of [false, true]) {
            const nearest = rage ? Math.min(Math.abs(x), Math.abs(Math.abs(x) - 3)) : Math.abs(x);
            const eruption = Math.hypot(nearest, north - 8) <= 2.5;
            const slam = Math.hypot(x, north) <= 6;
            for (const feet of [-3, -2.999, -1.5, -1.499, 0, 0.899, 0.9, 2.999, 3]) {
                check('slam', x, north, feet, rage, slam && feet > -1.5 && feet < 0.9);
                check('marks', x, north, feet, rage, eruption && Math.abs(feet) < 3);
                check('lanes', x, north, feet, rage, lanes > 0 && Math.abs(feet) < 3);
            }
        }
    }
}
assert.equal(positions, 5841);
for (const key of Object.keys(hits)) assert(hits[key] > 0 && hits[key] < counts[key]);

// Check the seam where overlapping lanes first separate, and the exposed tips.
assert.equal(stripCount(0, 0), 3);
assert.equal(stripCount(0.75, 5), 2);
assert.equal(stripCount(1.5, 10), 0);
const sideCases = [
    [0, 0, true], [0, -0.001, false], [0.75, 5, true], [1.5, 10, false],
    [0, 16, true], [0.9, 16, true], [0.901, 16, false], [0, 16.001, false],
    [0, 17, false], [3, 4, false], [2, 6, true], [0.8, -0.2, true],
    [4.5, 11.5, false], [4.49, 11.5, true],
    [5.586, 15.018, true], [5.59, 15.02, false]
];
for (const forward of [6.01, 6.04]) {
    // At bearing 0.15 rad, the first opening lies just beyond 6.02256 blocks.
    sideCases.push([forward * Math.sin(0.15), forward * Math.cos(0.15), forward < 6.02256]);
}
for (const [x, north, want] of sideCases) {
    assert.equal(stripCount(x, north) > 0, want, 'lane fixture ' + JSON.stringify([x, north]));
    for (const sign of [-1, 1]) for (const rage of [false, true]) {
        check('lanes', sign * x, north, 0, rage, want);
    }
}
for (const sign of [-1, 1]) for (const rage of [false, true]) {
    for (const [radius, want] of [[6, true], [6.00001, false]]) {
        check('slam', radius * sign, 0, 0, rage, want);
        check('slam', 0, radius * sign, 0, rage, want);
    }
    check('marks', sign * 2.5, 8, 0, rage, true);
    check('marks', sign * 2.50001, 8, 0, rage, rage);
    check('marks', sign * 5.5, 8, 0, rage, rage);
    check('marks', sign * 5.50001, 8, 0, rage, false);
    check('marks', 0, 8 + sign * 2.5, 0, rage, true);
    check('marks', 0, 8 + sign * 2.50001, 0, rage, false);
}

// Flat, unboosted motion samples from the independent Dec 17 movement check.
const heights = [0, 0.42, 0.7532, 1.001336, 1.166109, 1.249187, 1.252203,
    1.176759, 1.024424, 0.796736, 0.495201, 0.121297, 0];
const clear = [];
for (let age = 0; age <= 40; age++) {
    const feet = jump(age);
    assert(Number.isFinite(feet) && feet >= 0, 'invalid height at ' + age);
    const expected = heights[age] || 0;
    if (expected === 0) assert.equal(feet, 0, 'ground at ' + age);
    else assert(Math.abs(feet - expected) < 0.00001, 'height at ' + age + ' was ' + feet);
    if (feet >= 0.9) clear.push(age);
    check('slam', 0, 6, feet, false, age < 3 || age > 8);
    check('marks', 0, 8, feet, true, true);
    check('lanes', 0, 8, feet, false, true);
}
assert.deepEqual(clear, [3, 4, 5, 6, 7, 8]);
console.log(JSON.stringify({positions, counts, hits, laneCases: sideCases.length, jumpSamples: 41, clear}));
