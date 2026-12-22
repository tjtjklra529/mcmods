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
    "Resource pack": "Use the resource pack instructions for this download. Leave the ZIP out of mods.",
    "Source": "This is editable source code. Find the playable release on the project page.",
    "Modpack": "Import the profile in a compatible launcher. Compare the installed mods inside it.",
    "Server pack": "Follow the server pack setup first, then compare the JARs in its mods folder."
  };
  function compare(data, selections) {
    const rows = { review: [], matched: [], local: [], libraries: [] };
    const get = id => data.files[id];
    const label = side => side === "player" ? "Player" : "Server";
    const seen = new Map(), platforms = [];
    function add(group, title, advice, player = [], server = []) {
      rows[group].push({ title, advice, player, server });
    }
    function one(group, side, title, advice, ids) {
      add(group, label(side) + " · " + title, advice, side === "player" ? ids : [], side === "server" ? ids : []);
    }
    for (const side of sides) {
      const current = selections[side];
      if (!current) continue;
      if (current.unknown) one("review", side, "Unchecked files (" + current.unknown + ")",
        "These could be third-party mods, changes or unreadable files. Compare them separately.", []);
      const jars = [], wanted = new Set(), libraries = new Set();
      for (const id of current.ids) {
        const f = get(id);
        if (placement[f.role]) {
          one("review", side, f.role, placement[f.role], [id]);
          continue;
        }
        const key = f.project + (f.role === "Optional client HUD" ? "-hud" : "");
        if (!seen.has(key)) seen.set(key, { player: [], server: [] });
        seen.get(key)[side].push(id);
        if (f.role === "Library") libraries.add(f.project);
        if (f.role === "Mod" || (side === "player" && f.role === "Player mod")) {
          jars.push(id);
          platforms.push(f.targets);
          for (const required of f.libraries) wanted.add(required);
        }
      }
      const workshop = jars.filter(id => get(id).edition);
      const extras = jars.filter(id => get(id).cores);
      if (extras.length && workshop.some(id => get(id).edition === "Complete"))
        one("review", side, "Collections already included",
          "Complete contains all nineteen collections. Use Complete alone or Core with separate collections. Back up the world before switching.", workshop.concat(extras));
      else if (extras.length && !workshop.some(id => extras.every(extra => get(extra).cores.includes(id))))
        one("review", side, "Check Grand Workshop Core",
          "These collections need a matching Core. Pick a common Core in the install planner before using them together.", workshop.concat(extras));
      const absent = Array.from(wanted).filter(project => !libraries.has(project));
      if (absent.length) one("review", side, "Check required libraries",
        "No recognized copy of " + absent.map(id => data.families[id]).join(" or ") + " in this selection. Check your installed versions in the planner.", []);
    }
    const targets = platforms.length ? platforms.reduce((a,b) => a.filter(value => b.includes(value))) : [];
    if (platforms.length && !targets.length) add("review", "Different Minecraft versions or loaders",
      "The selected mod releases have no common version and loader listed. Pick one target for both sides in the planner.");
    for (const { player: p, server: s } of seen.values()) {
      const f = get(p[0] || s[0]);
      const name = f.role === "Library" ? data.families[f.project] : f.name;
      const local = f.role === "Player mod" || f.role === "Optional client HUD";
      const guidance = local ? " Keep this on the player only." : "";
      if (p.length > 1 || s.length > 1)
        add("review", name + " · duplicate", "More than one copy on " + (p.length > 1 && s.length > 1 ? "both sides" : p.length > 1 ? "the player" : "the server") +
          ". Keep one compatible build per side." + guidance, p, s);
      else if (local)
        add(s.length ? "review" : "local", name + (s.length ? " · remove from server" : " · player only"),
            (f.role === "Player mod" ? "This mod runs on the client." : "This optional HUD belongs with the server plugin.") + guidance, p, s);
      else if (f.role === "Library")
        add("libraries", name + (p[0] === s[0] ? " · same file" : " · check versions"),
          p[0] === s[0] ? "Check that this build meets the mods’ requirements." :
          "Library needs can differ by side. Check each mod’s requirements before copying anything.", p, s);
      else if (p[0] === s[0]) add("matched", name, "Same release on both sides.", p, s);
      else if (p.length && s.length) {
        const editions = f.edition && f.edition !== get(s[0]).edition;
        add("review", name + (editions ? " · different editions" : " · different releases"),
          editions ? "Ask the host which edition the world uses. Back up the world before changing editions. Never install Core and Complete together." :
          "Confirm the server’s version and loader, then choose the corresponding release. Replace the old JAR instead of keeping both.", p, s);
      } else {
        const bundled = f.cores && selections[p.length ? "server" : "player"].ids.some(id => get(id).edition === "Complete");
        add("review", name + (p.length ? " · only on player" : " · only on server"),
          bundled ? "The other side has Complete, which includes this collection. Agree on the same Workshop setup before changing files." :
          p.length ? "Ask the host whether this mod belongs in the shared setup." :
          "Check the server file below against your Minecraft version and loader before adding it.", p, s);
      }
    }
    return { rows, targets };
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
  return { index, identify, encode, decode, compare, limit, sides, packFor, checkPack };
});
