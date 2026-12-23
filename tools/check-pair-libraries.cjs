// Exercise the generated public payload. The install planner is the independent oracle.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const M = require("../assets/pair-core.js");
function payload(page, id) {
  const html = fs.readFileSync(path.resolve(__dirname, "..", page, "index.html"), "utf8");
  const script = html.split('id="' + id + '"')[1].split("</script>")[0];
  return JSON.parse(script.slice(script.indexOf(">") + 1));
}
const data = payload("pair", "pair-data"), plan = payload("install", "plan-data");
const compare = (p, s = [], unknown = 0) => M.compare(data, {
  player:{ids:p, unknown}, server:{ids:s, unknown:0}
});
const issues = result => result.rows.review.filter(r => r.reason);
const codes = result => issues(result).map(r => [r.reason, r.repair || null]);
const player = ids => compare(ids);
const server = ids => compare([], ids);
const stats = {mods:0, hud:0, pins:0, good:0, bad:0, wrongProvider:0, wrongLoader:0};
for (const [key, lib] of Object.entries(plan.libraries)) {
  assert.equal(data.files[key].project, lib.project);
  assert.equal(data.files[key].url, lib.details);
  assert.deepEqual(data.files[key].games, plan.libraryGames[key]);
}
for (const [key, file] of Object.entries(data.files)) {
  const id = Number(key);
  if (!file.targets) continue;
  const hud = plan.serverFiles.items[key];
  if (hud) {
    assert.equal(file.role, "Optional client HUD");
    assert.deepEqual(file.targets, hud.games.map(game => game + "|" + hud.loader));
    assert.equal(issues(server([id])).length, 0);
    stats.hud++;
  } else stats.mods++;
  const pins = hud ? Object.values(plan.hudLibraries[key] || {}) :
    (plan.builds[key]?.required || plan.historicalRequirements[key]).filter(n => plan.libraries[n]);
  assert.deepEqual(file.pins, [...new Set(pins)].sort((a,b) => a-b));
  assert.deepEqual(file.rule, plan.apiRules[key]);
  for (const test of file.role === "Mod" ? [player, server] : [player]) {
    // Both halves of a shared HUD have their own pins. Installing both is a duplicate.
    for (const selected of hud && pins.length ? pins.map(n => [n]) : [pins]) {
      assert.deepEqual(codes(test([id, ...selected])), [], "pinned library for " + id);
      for (const n of selected) {
        const missing = issues(test([id,...selected.filter(x => x !== n)]));
        assert.equal(missing.length, 1, "missing dependency for " + id);
        assert.equal(missing[0].reason, "missing");
        if (hud && pins.length > 1) assert(!missing[0].repair);
        else assert.equal(missing[0].repair, n, "original recommendation for " + id);
        stats.pins++;
      }
    }
  }
}
for (const [key, rule] of Object.entries(plan.apiRules)) {
  const id = Number(key), mod = data.files[id];
  for (const [field, reason] of Object.entries({good:null,bad:"version",wrongProvider:"provider",wrongLoader:"loader"})) {
    for (const lib of rule[field]) {
      for (const side of mod.role === "Mod" ? ["player","server"] : ["player"]) {
        const result = (side === "player" ? player : server)([id, lib]);
        const rows = issues(result);
        const info = [id, lib, side, field].join(" ");
        assert.equal(rows.length, reason ? 1 : 0, info);
        if (reason) {
          assert.equal(rows[0].reason, reason, info);
          assert.deepEqual(rows[0][side], [id, lib], info);
          assert(rule.good.includes(rows[0].repair), info);
          assert.equal(result.rows.libraries.length, 0, info);
        }
      }
      stats[field]++;
    }
  }
}
// Identical files can still fail on both sides. One valid copy fixes only its own side.
const bad = [9982079,6941910], ok = [9982079,8786256];
const version = ["version",8786256];
assert.deepEqual(codes(compare(bad,bad)), [version,version]);
assert.deepEqual(codes(compare(ok,ok)), []);
assert.deepEqual(issues(compare(ok,bad))[0].server, bad);
assert.deepEqual(issues(compare(bad,ok))[0].player, bad);
assert.deepEqual(codes(compare(bad,[],1)), [["version",null]]);
assert.deepEqual(codes(player([...bad,8786256])), [["version",null]]);
assert.deepEqual(codes(player([9854564,9972681,6941910])), [version]);
assert.deepEqual(codes(player([9854564,9972681,8786256])), []);
assert.deepEqual(codes(player([9030711,8527200])), [["missing",8528275]]);
assert.deepEqual(codes(player([9030711,2702281,8528275])), [["provider",8527200]]);
assert.deepEqual(codes(player([9030711,2702281])), [["provider",8527200],["missing",8528275]]);
assert.deepEqual(codes(player([9982079,8525513])), [["game",8786256]]);
assert.deepEqual(codes(player([9306432,8786256])), [["unknown",6941910]]);
assert.deepEqual(codes(player([9964750,9982079,8786256])), []);
assert.deepEqual(codes(player([9306432,9982079,6941910])), [["version",null]]);
assert.deepEqual(codes(player([9751439,9127724,9078180])), []);
assert.deepEqual(codes(player([9751439,9127724,8882089])), [["version",9078180]]);
for (const id of [2702281,2712283,2722319,2742310]) {
  assert.deepEqual(codes(player([9982079,id])), [["provider",8786256]]);
}
// A more restrictive player HUD must leave the dedicated server plan alone.
assert.deepEqual(codes(compare([9964750,6941910,9861382],[9964750,6941910])), [version]);
assert.deepEqual(codes(compare([9964750,8786256,9861382],[9964750,6941910])), []);
const mixed = compare([...ok,10227275],ok);
assert.deepEqual(mixed.targets, []);
assert.deepEqual(codes(mixed), [["game",null]]);
assert.deepEqual(codes(player([9979632])), [["missing",null]]);
assert.deepEqual(player([9979632,6749190]).targets, ["1.21.7|Fabric"]);
assert.deepEqual(player([9979632,7228829]).targets, ["1.21.8|Fabric"]);
assert.deepEqual(codes(player([9979632,9564521])), [["missing",6749190]]);
assert.deepEqual(codes(player([9979632,9564570,6749190])), [["game",7228829]]);
assert.deepEqual(codes(player([9979632,9564570,7228829])), []);
const local = result => result.rows.review.filter(r => r.localIssue).map(r => r.title).join("|");
assert.match(local(player([9126878])), /Core/);
assert.match(local(player([10268495,9126878])), /already included/);
assert.match(local(player([9854564,10268495])), /duplicate/);
assert.match(local(server([9861382])), /remove from server/);
assert.match(local(player([data.atelier[0].client])), /Modpack/);
assert.equal(local(player(ok)), "");
for (const pack of data.atelier) {
  const files = [pack.complete, pack.api].filter(Boolean);
  assert.deepEqual(codes(compare(files, files)), [], "Atelier " + pack.client);
}
console.log({...stats, atelier:data.atelier.length});
