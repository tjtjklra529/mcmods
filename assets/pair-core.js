/* File bytes and filenames never enter a shared list. */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PixistonePair = factory();
})(globalThis, function () {
  "use strict";
  const limit = 512;
  const sides = ["player", "server"];
  function index(data) {
    const lookup = new Map();
    for (const [id, file] of Object.entries(data.files)) {
      if (!lookup.has(file.size)) lookup.set(file.size, new Map());
      const group = lookup.get(file.size);
      if (group.has(file.sha)) throw Error("Duplicate file digest");
      group.set(file.sha, Number(id));
    }
    return lookup;
  }
  async function identify(lookup, file, current = () => true) {
    const candidates = lookup.get(file.size);
    if (!candidates || !current()) return null;
    const bytes = await file.arrayBuffer();
    if (!current()) return null;
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    if (!current()) return null;
    const sha = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
    return candidates.get(sha) || null;
  }

  function encode(side, { ids, unknown }) {
    return ["Pixistone/1", side, unknown, ids.slice().sort((a,b) => a-b).join(",") || "-"].join(" ");
  }
  function decode(data, side, input) {
    if (input.length > 6200) throw Error("That list is too long. Use up to 512 files per side.");
    const match = input.trim().match(/^Pixistone\/1 (player|server) (0|[1-9]\d{0,2}) (-|[1-9]\d{0,9}(?:,[1-9]\d{0,9})*)$/);
    if (!match) throw Error("Paste the entire list from Copy list, including the Pixistone/1 prefix.");
    if (match[1] !== side) throw Error("Use the " + match[1] + " panel for this list.");
    const ids = match[3] === "-" ? [] : match[3].split(",").map(Number);
    const unknown = Number(match[2]);
    if (ids.length + unknown > limit || ids.length + unknown === 0)
      throw Error("Use a list of 1 to 512 files.");
    if (ids.some(id => !Object.hasOwn(data.files, id))) throw Error("Unrecognized file ID. Refresh this page and make a fresh list.");
    return { ids, unknown };
  }
  const placement = {
    "Server plugin": "Put this in plugins on the Bukkit, Spigot or Paper server. Leave it out of both mods folders.",
    "Data pack": "The world host puts one matching ZIP in the world’s datapacks/ folder. Joining players skip it.",
    "Resource pack": "Use the resource pack instructions for this download. Leave the ZIP out of mods.",
    "Source": "This is editable source code. Find the playable release on the project page.",
    "Modpack": "Import the profile in a compatible launcher. Compare the installed mods inside it.",
    "Server pack": "Follow the server pack setup first, then compare the JARs in its mods folder."
  };
  // A project's identity alone cannot establish that the installed JAR supplies
  // the module version each release needs. Evaluate the original files per side.
  function checkLibraries(data, context, targets, one, fallback = [], restrict = null) {
    const {side, jars, libraries, unknown} = context;
    const get = id => data.files[id];
    const used = new Set(), flagged = new Set();
    const local = jars.length ? jars.map(id => get(id).targets).reduce((a,b) => a.filter(t => b.includes(t))) : [];
    const pairs = targets.length ? targets : fallback.length ? fallback : local;
    const fits = (id, t) => !get(id).games || get(id).games.includes(t.split("|")[0]);
    const groups = new Map();
    for (const id of jars) {
      const file = get(id);
      // Some add-ons inherit their API from the selected compatible Core.
      if (file.cores && !file.rule && jars.some(n => file.cores.includes(n))) continue;
      for (const project of file.libraries) {
        if (!groups.has(project)) groups.set(project, []);
        groups.get(project).push(id);
      }
    }
    function issue(reason, title, advice, ids, repair) {
      const row = one("review", side, title, advice, ids);
      row.reason = reason;
      if (repair) row.repair = repair;
    }
    function problem(mod, id, family = get(id).project) {
      const f = get(mod);
      if (family === 306612 && f.fabricApi && get(id).early) return "provider";
      if (f.rule?.name !== data.families[family]) return;
      if (f.rule.bad.includes(id)) return "version";
      if (f.rule.wrongLoader.includes(id)) return "loader";
      if (f.rule.wrongProvider.includes(id)) return "provider";
    }
    function accepts(mod, id, pair) {
      const f = get(mod);
      return fits(id, pair) && !problem(mod, id) &&
        (f.pins.includes(id) || f.rule?.good.includes(id) || f.shared?.[pair] === id);
    }
    for (const [family, mods] of groups) {
      const name = data.families[family];
      const own = libraries.filter(id => get(id).project === family);
      const checked = libraries.filter(id => own.includes(id) || mods.some(m => problem(m, id, family)));
      const candidates = [...new Set(mods.flatMap(m => {
        const f = get(m);
        return [...f.pins, ...(f.rule?.good || []), ...Object.values(f.shared || {})];
      }))].filter(id => get(id).project === family);
      // Do not guess which patch the user meant when a shared HUD spans two.
      const replacement = !unknown && targets.length && own.length <= 1 &&
        candidates.find(id => !libraries.includes(id) &&
          targets.every(t => mods.every(m => accepts(m, id, t))));
      if (!checked.length) {
        issue("missing", "Check required libraries", "No recognized copy of " + name +
          " in this selection. Check your mods folder for a compatible file.", mods, replacement);
      }
      for (const id of checked) {
        used.add(id);
        const lib = get(id);
        const offender = mods.find(m => problem(m, id, family));
        const reason = offender && problem(offender, id, family);
        const label = lib.name + " (#" + id + ")";
        const pick = own.length && !own.includes(id) ? null : replacement;
        if (reason) {
          const mod = get(offender);
          const subject = (mod.role === "Optional client HUD" ? "Cinder Heart HUD" : mod.name) + " #" + offender;
          const range = mod.rule?.requires;
          const needs = range?.startsWith(">=") ? range.slice(2) + " or later" : range?.slice(1) + " exactly";
          const advice = reason === "version" ? subject + " requires " + name + " " + needs + ". The selected file is " + label + "." :
            reason === "loader" ? label + " is for Quilt. " + subject + " needs " + name + " on Fabric." :
            subject + " needs the " + (lib.early ? "fabric-api" : name) + " module. " + label + " does not provide it.";
          issue(reason, name + (reason === "version" ? " version" : " module"), advice, [offender, id], pick);
        } else if (pairs.length && !pairs.some(t => fits(id, t))) {
          issue("game", name + " for a different game", label + " excludes Minecraft " +
            [...new Set(pairs.map(t => t.split("|")[0]))].join(" and ") + ".", [id], pick);
        } else if (pairs.length && !pairs.some(t => mods.every(m => accepts(m, id, t)))) {
          issue("unknown", "Unverified " + name, "This file is recognized. Its compatibility with the selected releases is unverified.",
            [id, ...mods.filter(m => !pairs.some(t => accepts(m, id, t)))], pick);
        } else {
          // A shared API can be verified for just one of several loaders.
          if (restrict) restrict(side, id, t => mods.every(m => accepts(m, id, t)));
          continue;
        }
        flagged.add(id);
      }
    }
    // Match the install planner's platform checks, even for an extra library
    // with no published game range. Keep more specific dependency warnings.
    const loaders = [...new Set(pairs.map(t => t.split("|")[1]))];
    for (const id of libraries) {
      if (used.has(id) || !pairs.length) continue;
      const lib = get(id), name = data.families[lib.project];
      if (!pairs.some(t => fits(id, t))) {
        issue("game", name + " for a different game",
          "Check the Minecraft version supported by this extra library.", [id]);
      } else {
        const quilt = lib.project === 634179;
        const legacy = lib.project === 400281;
        const fabric = lib.project === 306612 || lib.project === 353426;
        const wrong = loader => {
          if (legacy) return ["Fabric", "Quilt", "Ornithe Fabric", "Forge", "NeoForge"].includes(loader);
          if (loader === "Forge" || loader === "NeoForge") return fabric || quilt;
          return quilt && loader.endsWith("Fabric");
        };
        if (!loaders.every(wrong)) {
          if (restrict) restrict(side, id, t => !wrong(t.split("|")[1]));
          continue;
        }
        const target = quilt ? "Quilt" : legacy ? "Legacy Fabric" : "Fabric";
        issue("loader", name + " for a different loader",
          lib.name + " (#" + id + ") targets " + target + ". The selected mods use " + loaders.join(" or ") +
          ". Check which libraries this setup needs before launching.", [id]);
      }
      flagged.add(id);
    }
    return {used, flagged};
  }
  // Use only the selected side's JARs. A player-only mod may raise Java or
  // the loader floor without changing what the dedicated server needs.
  function runtimeFor(data, target, ids) {
    const loader = target.split("|")[1];
    const {overrides, mods, libraries} = data.runtime;
    const parts = value => value.replace(/-beta$/, "").split(".").map(Number);
    function order(a, b) {
      const x = parts(a), y = parts(b);
      for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const diff = (x[i] || 0) - (y[i] || 0);
        if (diff) return diff;
      }
      return Number(b.endsWith("-beta")) - Number(a.endsWith("-beta"));
    }
    let java = 0, min = null, end = null, exact = null;
    for (const id of ids) {
      const [level, low, high] = overrides[target]?.[id] || mods[id] || libraries[id];
      java = Math.max(java, level || 0);
      // Fabric modules on Quilt do not impose a native Quilt Loader floor.
      if (!low || (loader === "Quilt" && libraries[id] && data.files[id].project !== 634179)) continue;
      if (!min || order(low, min) > 0) min = low;
      if (low === high) {
        if (exact && order(exact, low)) return null;
        exact = low;
      } else if (high && (!end || order(high, end) < 0)) end = high;
    }
    if (!java || (exact && order(min, exact) > 0) || (end && order(min, end) >= 0)) return null;
    const name = loader === "Quilt" ? "Quilt Loader" : loader.endsWith("Fabric") ? "Fabric Loader" : loader;
    const range = exact ? exact + " only" : min ? min + "+" + (end ? " (below " + end + ")" : "") : data.runtime.examples?.[target] || "Version unspecified";
    return {java, min, end, exact, label:name + " " + range};
  }
  function compare(data, selections) {
    const rows = { review: [], matched: [], local: [], libraries: [] };
    const get = id => data.files[id];
    const label = side => side === "player" ? "Player" : "Server";
    const seen = new Map(), platforms = [], contexts = [];
    function add(group, title, advice, player = [], server = []) {
      const row = { title, advice, player, server };
      rows[group].push(row);
      return row;
    }
    function one(group, side, title, advice, ids) {
      return add(group, label(side) + " · " + title, advice, side === "player" ? ids : [], side === "server" ? ids : []);
    }
    for (const side of sides) {
      const current = selections[side];
      if (!current) continue;
      if (current.unknown) one("review", side, "Unchecked files (" + current.unknown + ")",
        "These could be third-party mods, changes or unreadable files. Compare them separately.", []);
      const jars = [], libraries = [];
      for (const id of current.ids) {
        const f = get(id);
        if (placement[f.role]) {
          one("review", side, f.role, placement[f.role], [id]).localIssue = true;
          continue;
        }
        const key = f.project + (f.role === "Optional client HUD" ? "-hud" : "");
        if (!seen.has(key)) seen.set(key, { player: [], server: [] });
        seen.get(key)[side].push(id);
        if (f.role === "Library") libraries.push(id);
        if (f.role === "Mod" || (side === "player" && (f.role === "Player mod" || f.role === "Optional client HUD"))) {
          jars.push(id);
          platforms.push(f.targets);
        }
      }
      const workshop = jars.filter(id => get(id).edition);
      const extras = jars.filter(id => get(id).cores);
      if (extras.length && workshop.some(id => get(id).edition === "Complete"))
        one("review", side, "Collections already included",
          "Complete contains all nineteen collections. Use Complete alone or Core with separate collections. Back up the world before switching.", workshop.concat(extras)).localIssue = true;
      else if (extras.length && !workshop.some(id => extras.every(extra => get(extra).cores.includes(id))))
        one("review", side, "Check Grand Workshop Core",
          "These collections need a matching Core. Pick a common Core in the install planner before using them together.", workshop.concat(extras)).localIssue = true;
      contexts.push({side, jars:[...new Set(jars)], libraries:[...new Set(libraries)], unknown:current.unknown});
    }
    const common = platforms.length ? platforms.reduce((a,b) => a.filter(value => b.includes(value))) : [];
    // Keep independently useful evidence. An unrelated JAR with no viable patch gets
    // its own warning below and cannot undo a narrower match or hide a split.
    let targets = common;
    const limited = {player:new Set(), server:new Set()};
    function restrict(side, id, fits) {
      if (!common.some(fits) || common.every(fits)) return;
      limited[side].add(id);
      targets = targets.filter(fits);
    }
    if (common.length > 1) {
      for (const c of contexts) for (const id of c.libraries) {
        const games = get(id).games;
        if (games) restrict(c.side, id, t => games.includes(t.split("|")[0]));
      }
    }
    const gameMatches = targets;
    // Intersect approvals across both sides before emitting any repair links.
    // Missing or wholly incompatible files still receive the original diagnostics.
    if (gameMatches.length > 1) for (const c of contexts)
      checkLibraries(data, c, gameMatches, () => ({}), [], restrict);
    const unconfirmed = targets.length ? gameMatches.filter(t => !targets.includes(t)) : [];
    const split = !targets.length && common.length > 1;
    if (split) {
      const byGame = !gameMatches.length;
      add("review", byGame ? "Libraries for different Minecraft versions" : "Check the library loaders",
        byGame ? "The selected libraries do not share a Minecraft version. Choose the server’s patch before installing a client HUD." :
          "No single loader is verified for both sets of libraries. Check the loader on the server first.",
        [...limited.player], [...limited.server]).reason = byGame ? "game" : "loader";
    }
    else if (platforms.length && !targets.length) add("review", "Different Minecraft versions or loaders",
      "The selected mods and client files have no common version and loader listed. Pick one target for both sides in the planner.").reason = "game";
    const checks = contexts.map(c => checkLibraries(data, c, targets, one, split ? common : []));
    for (const { player: p, server: s } of seen.values()) {
      const f = get(p[0] || s[0]);
      const name = f.role === "Library" ? data.families[f.project] : f.name;
      const local = f.role === "Player mod" || f.role === "Optional client HUD";
      const guidance = local ? " Keep this on the player only." : "";
      if (p.length > 1 || s.length > 1)
        add("review", name + " · duplicate", "More than one copy on " + (p.length > 1 && s.length > 1 ? "both sides" : p.length > 1 ? "the player" : "the server") +
          ". Keep one compatible build per side." + guidance, p, s).localIssue = true;
      else if (local) {
        const row = add(s.length ? "review" : "local", name + (s.length ? " · remove from server" : " · player only"),
          (f.role === "Player mod" ? "This mod runs on the client." : "This optional HUD belongs with the server plugin.") + guidance, p, s);
        if (s.length) row.localIssue = true;
      } else if (f.role === "Library") {
        const ids = [...p, ...s];
        if (checks.some(c => ids.some(id => c.flagged.has(id)))) continue;
        const verified = targets.length && contexts.every((c, i) =>
          c.libraries.filter(id => ids.includes(id)).every(id => checks[i].used.has(id)));
        const status = !p.length ? "server only" : !s.length ? "player only" :
          p[0] === s[0] ? "same file" : verified ? "separate files" : "check versions";
        add("libraries", name + " · " + status,
          verified ? "The selected library files meet the checked requirements on their respective sides." :
          "Library needs can differ by side. Check each mod’s requirements before copying anything.", p, s);
      }
      else if (p[0] === s[0]) add("matched", name, "Same release on both sides.", p, s);
      else if (p.length && s.length) {
        const editions = f.edition && f.edition !== get(s[0]).edition;
        add("review", name + (editions ? " · different editions" : " · different releases"),
          editions ? "Ask the host which edition the world uses. Back up the world before changing editions. Never install Core and Complete together." :
          "Confirm the server’s version and loader, then choose the corresponding release. Replace the old JAR instead of keeping both.", p, s);
      } else {
        const bundled = f.cores && selections[p.length ? "server" : "player"]?.ids.some(id => get(id).edition === "Complete");
        add("review", name + (p.length ? " · only on player" : " · only on server"),
          bundled ? "The other side has Complete, which includes this collection. Agree on the same Workshop setup before changing files." :
          p.length ? "Ask the host whether this mod belongs in the shared setup." :
          "Check the server file below against your Minecraft version and loader before adding it.", p, s);
      }
    }
    const startup = [...new Set(contexts.flatMap(c => c.jars.filter(id => get(id).startupFix)))];
    const setup = [];
    const single = contexts.filter(c => c.jars.length || c.libraries.length || c.unknown).length === 1;
    if (!startup.length && !contexts.some(c => c.unknown) &&
        !rows.review.some(r => !single || r.reason || r.localIssue)) {
      for (const target of targets) for (const {side, jars, libraries} of contexts) {
        if (!jars.length) continue;
        const ids = [...jars, ...libraries];
        const rule = runtimeFor(data, target, ids);
        if (!rule) {
          one("review", side, "Check the loader versions",
            "The selected files do not have a shared loader version. Compare the requirements before launching.", ids).reason = "loader";
        } else setup.push({side, target, ...rule});
      }
    }
    return { rows, targets, unconfirmed, startup, setup:rows.review.some(r => r.reason) ? [] : setup };
  }
  // Match a specific release independently, even when both sides agree with each other.
  function packFor(data, params) {
    if (!params.has("atelier")) return null;
    const value = params.get("atelier");
    return params.getAll("atelier").length === 1 && data.atelier.find(p =>
      String(p.client) === value || (p.server && String(p.server) === value)) || false;
  }
  function checkPack(data, p, side, selection) {
    if (side === "server" && !p.server) return { state: "unpublished" };
    if (!selection || selection.example) return { state: selection ? "example" : "waiting" };
    const required = [p.complete, p.api].filter(Boolean);
    const missing = required.filter(id => !selection.ids.includes(id));
    const remaining = required.slice(), extra = [];
    for (const id of selection.ids) {
      const i = remaining.indexOf(id);
      if (i !== -1) remaining.splice(i, 1);
      else extra.push(id);
    }
    const duplicates = [...new Set(extra.filter(id => required.includes(id)))];
    const other = [...new Set(extra.filter(id => !required.includes(id)))];
    const instead = other.filter(id => data.files[id].project === 1700306 ||
      data.files[id].project === 306612 || data.files[id].cores);
    const alternative = data.atelier.find(a => a.client !== p.client && (side === "player" || a.server) &&
      !selection.unknown && selection.ids.length === (a.api ? 2 : 1) &&
      selection.ids.includes(a.complete) && (!a.api || selection.ids.includes(a.api)));
    const state = missing.length || duplicates.length || instead.length ? "different" :
      extra.length || selection.unknown ? "review" : "exact";
    return { state, required, missing, duplicates, other, instead, unknown: selection.unknown,
      alternative: alternative?.client || null };
  }
  return { index, identify, encode, decode, compare, runtimeFor, limit, sides, packFor, checkPack };
});
