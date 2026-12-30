// Produce a small client profile from a resolved download checklist. No imported
// files, user text, server files, JARs or optional packs enter the archive.
(() => {
  'use strict';

  function prepare({loaders, manual, beta}, data, pair, plan, checks) {
    const loader = loaders[pair];
    if (!loader || !plan?.mods?.length || !Object.hasOwn(data.rows, pair)) return null;
    // Keep the existing safety guidance visible for risky shulker combinations
    // and the two Forge Quick Play releases. Do not offer a shortcut for them.
    if (checks.shulkerAdvice(data, plan.mods.map(m => m.id)).length ||
        plan.mods.some(m => [10226483, 10226494].includes(m.id))) return null;
    const [game, platform] = pair.split('|');
    const prefix = platform.toLowerCase() + '-';
    if (!/^(Fabric|Forge|NeoForge|Quilt)$/.test(platform) || !/^\d+(?:\.\d+){1,2}$/.test(game) ||
        !loader.startsWith(prefix) || !/^\d+(?:\.\d+){1,4}(?:-beta)?$/.test(loader.slice(prefix.length))) return null;
    const version = loader.slice(prefix.length);
    const rules = checks.requirements(data, pair, plan);
    if (!['within', 'unlisted'].includes(checks.compareExport(rules, version))) return null;

    const files = [], projects = new Set(), ids = new Set();
    function add(projectID, fileID) {
      if (![projectID, fileID].every(n => Number.isSafeInteger(n) && n > 0) ||
          projects.has(projectID) || ids.has(fileID) || !data.pins[fileID]) return false;
      projects.add(projectID);
      ids.add(fileID);
      files.push({projectID, fileID, required:true, isLocked:false});
      return true;
    }
    for (const id of plan.libraries) {
      // These two Fabric APIs lack a CurseForge tag for the target game.
      if (!data.libraryGames[id]?.includes(game) || [2722319, 3630946].includes(id)) return null;
      if (!add(data.libraries[id]?.project, id)) return null;
    }
    for (const {key, id} of plan.mods) {
      if (manual.includes(id) || data.rows[pair][key] !== id || !add(data.ownerByFile[id], id)) return null;
    }
    files.sort((a, b) => a.projectID - b.projectID);
    const short = crc32(new TextEncoder().encode(JSON.stringify([game, loader, files])))
      .toString(16).padStart(8, '0');
    const text = JSON.stringify({
      minecraft:{version:game, modLoaders:[{id:loader, primary:true}]},
      manifestType:'minecraftModpack', manifestVersion:1,
      name:'Pixistone ' + game + ' ' + platform + ' ' + short,
      version:'1.0.0', author:'Pixistone (TurtleThePro820)', files, overrides:'overrides'
    }, null, 2) + '\n';

    // These are the only two ZIP entries. Use the existing export checker
    // with an empty overrides directory to catch missing dependencies too.
    const result = checks.analyzeProfile(text, data, {zip:true, inspected:true, included:[], skipped:0});
    if (result.issues.length || result.outside || result.unknown || !result.plan?.mods ||
        result.pair !== pair || result.loaderVersion !== version || result.found.length !== files.length ||
        result.found.some(f => !f.required || !ids.has(f.id))) return null;
    const previews = plan.mods.filter(m => beta.includes(m.id)).map(m => data.projects[m.key].name);
    return {text, loader, label:platform + ' ' + version, previews,
      filename:'Pixistone-' + game + '-' + loader + '-' + short + '.zip'};
  }

  function crc32(bytes) {
    let n = 0xffffffff;
    for (const byte of bytes) {
      n ^= byte;
      for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    }
    return (n ^ 0xffffffff) >>> 0;
  }

  // Classic ZIP, stored entries, UTF-8 filenames, fixed DOS date 1980-01-01.
  // This writer has no arbitrary path or file inputs.
  function archive(text) {
    const encode = s => new TextEncoder().encode(s);
    const entries = [
      {name:encode('manifest.json'), data:encode(text)},
      {name:encode('overrides/'), data:new Uint8Array()}
    ];
    const size = entries.reduce((n, e) => n + 30 + 46 + 2 * e.name.length + e.data.length, 22);
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    let at = 0;
    function u16(n) { view.setUint16(at, n, true); at += 2; }
    function u32(n) { view.setUint32(at, n, true); at += 4; }
    function write(chunk) { bytes.set(chunk, at); at += chunk.length; }
    function common(e) {
      u16(20); u16(0x800); u16(0); u16(0); u16(33);
      u32(e.crc); u32(e.data.length); u32(e.data.length);
      u16(e.name.length); u16(0);
    }
    for (const e of entries) {
      e.offset = at;
      e.crc = crc32(e.data);
      u32(0x04034b50); common(e); write(e.name); write(e.data);
    }
    const start = at;
    for (const e of entries) {
      u32(0x02014b50); u16(20); common(e);
      u16(0); u16(0); u16(0); u32(e.data.length ? 0 : 16); u32(e.offset); write(e.name);
    }
    const length = at - start;
    u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length);
    u32(length); u32(start); u16(0);
    if (at !== size) throw new Error('Incomplete profile archive');
    return bytes;
  }

  function save(profile) {
    const blob = new Blob([archive(profile.text)], {type:'application/zip'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    try {
      a.download = profile.filename;
      a.href = url;
      document.body.append(a);
      a.click();
    } finally {
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  }

  if (typeof document === 'undefined') module.exports = {prepare, archive};
  else window.playerProfile = {prepare, save};
})();
