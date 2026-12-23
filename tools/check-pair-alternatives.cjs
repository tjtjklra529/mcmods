// Check ambiguous multiplayer targets against the independent installation records.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {compare} = require("../assets/pair-core.js");
function payload(page, id) {
  const html = fs.readFileSync(path.resolve(__dirname, "..", page, "index.html"), "utf8");
  const script = html.split('id="' + id + '"')[1].split("</script>")[0];
  return JSON.parse(script.slice(script.indexOf(">") + 1));
}
const pair = payload("pair", "pair-data"), plan = payload("install", "plan-data");
const check = (player, server) => compare(pair, {
  player: {ids:player, unknown:0}, server: {ids:server, unknown:0}
});
const stats = {dualLoader:0, libraryRepairs:0, hudControls:0, split:0, narrowed:0};
const fabric = "26.3|Fabric", quilt = "26.3|Quilt", garden = 9751439;
const shared = plan.shared[fabric], [pinned] = plan.builds[garden].required;
assert.equal(shared, 9078180);
assert.equal(pinned, 8882089);
assert.equal(plan.shared[quilt], undefined);
assert.deepEqual(plan.apiRules[garden].good, [pinned]);
assert.deepEqual(pair.files[garden].targets, [fabric, quilt]);

// Only Fabric has a checked shared replacement. A substitution on either
// machine is enough to make Quilt unverified for this exact pair of lists.
for (const left of [pinned, shared]) {
  for (const right of [pinned, shared]) {
    const result = check([garden, left], [garden, right]);
    const both = left === pinned && right === pinned;
    assert.deepEqual(result.targets, both ? [fabric, quilt] : [fabric], [left,right].join("/"));
    assert.deepEqual(result.unconfirmed || [], both ? [] : [quilt]);
    assert.deepEqual(result.rows.review, []);
    assert.deepEqual(result.rows.libraries.map(row => [row.player, row.server]), [[[left], [right]]]);
    stats.dualLoader++;
  }
}

// The replacement must help the side that needs it. A mod present only
// on the other machine cannot raise this machine's API requirement.
const workshop = 9127724;
for (const side of ["player", "server"]) {
  const other = side === "player" ? "server" : "player";
  const test = (local, remote) => side === "player" ? check(local,remote) : check(remote,local);
  for (const [ids,reason,repair] of [
    [[garden], "missing", pinned],
    [[garden,8527200], "version", pinned],
    [[garden,workshop,pinned], "version", shared]
  ]) {
    const result = test(ids, [garden,shared]);
    const flags = result.rows.review.filter(row => row.reason);
    assert.deepEqual(flags.map(row => [row.reason,row.repair]), [[reason,repair]]);
    assert(flags[0][side].length && !flags[0][other].length);
    stats.libraryRepairs++;
  }
  const different = test([garden,pinned], [garden,workshop,shared]);
  assert.deepEqual(different.targets, [fabric]);
  assert.deepEqual(different.rows.review.map(row => row[other]), [[workshop]]);
  assert(!different.rows.review.some(row => row.reason || row.repair));
}

const splitTitle = "Libraries for different Minecraft versions";
function splitCheck(result, local, remote, label) {
  assert.deepEqual(result.targets, [], label);
  const flags = result.rows.review.filter(r => r.title === splitTitle);
  assert.equal(flags.length, 1, label);
  assert.equal(flags[0].reason, "game", label);
  assert(flags[0].player.includes(local) && flags[0].server.includes(remote), label);
  assert(!result.rows.review.some(r => r.repair), label);
}
function extraCheck(result, side, id, label) {
  const flags = result.rows.review.filter(r => r.reason && r.title !== splitTitle && r[side].includes(id));
  assert.equal(flags.length, 1, label);
  // Neither shared HUD declares a more specific provider conflict.
  assert.equal(flags[0].reason, "game", label);
  assert(!result.rows.libraries.some(row => row[side].includes(id)), label);
}

const sharedHuds = Object.keys(plan.hudLibraries).filter(id =>
  Object.keys(plan.hudLibraries[id]).length === 2).map(Number);
assert.deepEqual(sharedHuds, [9979632,9981268]);
for (const hud of sharedHuds) {
  assert.equal(plan.apiRules[hud], undefined);
  const pins = plan.hudLibraries[hud];
  const games = Object.keys(pins);
  const extraIds = Object.keys(plan.libraries).map(Number).filter(id =>
    plan.libraryGames[id]?.length && !games.some(g => plan.libraryGames[id].includes(g)));
  assert.equal(extraIds.length, 51);
  const bare = check([hud], []);
  assert.deepEqual(bare.targets.slice().sort(), games.map(g => g+"|Fabric").sort());
  assert.deepEqual(bare.rows.review.map(r => [r.reason,r.repair]), [["missing",undefined]]);
  for (const game of games) {
    const local = pins[game], remote = pins[games.find(g => g !== game)];
    const target = [game + "|Fabric"];
    assert.deepEqual(plan.libraryGames[local], [game]);
    const control = check([hud,local], []);
    assert.deepEqual(control.targets, target);
    assert.deepEqual(control.rows.review, []);
    splitCheck(check([hud,local], [remote]), local, remote, String(hud));
    stats.hudControls++;
    for (const extra of extraIds) {
      for (const side of ["player","server"]) {
        const label = [hud,game,extra,side].join(" ");
        const player = side === "player" ? [hud,local,extra] : [hud,local];
        const server = side === "server" ? [extra] : [];
        const conflict = check(player, [remote,...server]);
        splitCheck(conflict, local, remote, label);
        extraCheck(conflict, side, extra, label);
        stats.split++;
        const resolved = check(player, server);
        assert.deepEqual(resolved.targets, target, label);
        assert(!resolved.rows.review.some(r => r.title === splitTitle), label);
        extraCheck(resolved, side, extra, label);
        stats.narrowed++;
      }
    }
  }
}
assert.deepEqual(stats, {dualLoader:4, libraryRepairs:6, hudControls:4, split:408, narrowed:408});
console.log(JSON.stringify(stats));
