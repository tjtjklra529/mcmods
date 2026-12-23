// Compare the multiplayer and install checks across all pinned library platforms.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {JSDOM, VirtualConsole} = require("jsdom");
const compare = require("../assets/pair-core.js").compare;
const {libraryPlatforms} = require("../assets/install.js");
const read = f => fs.readFileSync(path.resolve(__dirname, "..", f), "utf8");
const html = read("pair/index.html");
function data(page, id) {
  const script = page.split('id="' + id + '"')[1].split("</script>")[0];
  return JSON.parse(script.slice(script.indexOf(">") + 1));
}
const pair = data(html, "pair-data"), plan = data(read("install/index.html"), "plan-data");
const rows = (player, server) => compare(pair, {player:{ids:player,unknown:0},server:{ids:server,unknown:0}}).rows;
const stats = {combinations:0, game:0, loader:0, byLoader:{}, untagged:0, formerlyClean:0, ui:0};
for (const [k, mod] of Object.entries(pair.files)) {
  if (!mod.targets) continue;
  const loaders = new Set(mod.targets.map(t => t.split("|")[1]));
  if (loaders.size !== 1) continue;
  const loader = [...loaders][0];
  for (const id of Object.keys(plan.libraries).map(Number)) {
    if (!libraryPlatforms(plan, [id], loader, [], []).length) continue;
    const ids = [+k, id], twoSides = mod.role === "Mod";
    const result = rows(ids, twoSides ? ids : []);
    const lib = pair.files[id];
    const game = lib.games && !mod.targets.some(t => lib.games.includes(t.split("|")[0]));
    let expected = game ? "game" : "loader";
    if (mod.rule?.wrongLoader.includes(id)) expected = "loader";
    const label = [k, id, loader].join(" ");
    for (const side of twoSides ? ["player", "server"] : ["player"]) {
      const flags = result.review.filter(r => r.reason && r[side].includes(id));
      assert.equal(flags.length, 1, label);
      assert.equal(flags[0].reason, expected, label);
      if (flags[0][side].length === 1) assert(!flags[0].repair, label);
      assert(!result.libraries.some(r => r[side].includes(id)), label);
    }
    stats.combinations++;
    stats[expected]++;
    if (expected === "loader") {
      stats.byLoader[loader] = (stats.byLoader[loader] || 0) + 1;
      if (!lib.games) stats.untagged++;
      if (twoSides && result.review.every(r => r.title.endsWith("for a different loader"))) stats.formerlyClean++;
    }
  }
}
assert(stats.byLoader.Forge && stats.byLoader.NeoForge && stats.byLoader.Fabric && stats.untagged);
assert(stats.formerlyClean >= 261);
for (const [p,s] of [[[9854907,5955603],[9854907,5955603]],[[9977827],[9977827]],[[5383715],[5383715]],
                      [[9751439,8882089],[9751439,8882089]]]) assert.deepEqual(rows(p,s).review, []);
// An established HUD conflict keeps its specific repair. Do not suggest a library
// on the strength of the other side's mod list alone, or with conflicting loaders.
const hud = rows([9747631,5955603],[]).review;
assert.equal(hud.length,1);
assert.equal(hud[0].repair,5383715);
assert.deepEqual(hud[0].player, [9747631,5955603]);
const mixed = rows([9977827,5383715],[9854907,5955603]).review;
assert(mixed.some(r => r.reason === "game"));
assert(mixed.some(r => r.reason === "loader" && r.player.includes(5383715)));
assert(!mixed.some(r => r.repair || r.server.includes(5955603)));
const errors = [], requests = [];
const w = new JSDOM(html, {url:"https://mcmods.esmp.app/pair/", runScripts:"outside-only",
  virtualConsole:new VirtualConsole().on("jsdomError",e=>errors.push(String(e)))}).window;
w.fetch = url => requests.push(url);
const $ = q => w.document.querySelector(q);
for (const name of ["pair-core","pair"]) w.eval(read("assets/"+name+".js"));
function paste(side, ids) {
  const select = q => $("#pair-"+side+" "+q);
  select(".paste").click();
  select(".pair-paste textarea").value = "Pixistone/1 "+side+" 0 "+ids.join(",");
  select(".apply").click();
  assert.equal(select(".notice").textContent, "");
  stats.ui++;
}
for (const [mod,lib,source,target] of [[9977827,5383715,"Fabric","Forge"],[9973248,5955603,"Quilt","Forge"],
  [9854596,8175062,"Legacy Fabric","Forge"],[10266772,8786256,"Fabric","NeoForge"]]) {
  const bad = [lib,mod], ok = [mod];
  for (const side of ["player","server"]) {
    const peer = side === "player" ? "server" : "player";
    paste(side,bad);
    assert(!$("#pair-preview").hidden);
    assert($("#pair-preview").textContent.includes("(#"+lib+") targets "+source+". The selected mods use "+target+"."));
    assert(!$(".pair-fix"));
    paste(peer,bad);
    assert.match($("#pair-status").textContent,/^2 to review · 1 matching mod/);
    assert(!$(".libraries") && !$(".pair-fix"));
    paste(peer,ok);
    assert.match($("#pair-status").textContent,/^1 to review · 1 matching mod/);
    assert($(".review .column-"+side) && !$(".review .column-"+peer));
    paste(side,[lib]);
    assert($(".review .column-"+side) && !$(".pair-fix"));
    paste(side,ok);
    assert.equal($("#pair-status").textContent,"1 matching mod");
    assert(!$(".review"));
    $("#pair-reset").click();
  }
}
assert.deepEqual(errors,[]);
assert.deepEqual(requests,[]);
assert.equal(w.localStorage.length + w.sessionStorage.length,0);
w.close();
console.log(stats);
