// Client-side planner. The static catalog is the only source of links and file IDs.
(() => {
  'use strict';
  const core = 'grand-workshop-core';
  const complete = 'grand-workshop-complete';
  const normalizeGame = value => {
    // Match the exact launcher or Fabric preview ID. Never round a preview down to 26.3.
    const preview = /^26\.3-(?:(snapshot)-|(alpha)\.|(pre|rc)[.-])(10|[1-9])$/i.exec(value);
    if (preview) {
      const phase = preview[3]?.toLowerCase();
      return '26.3 ' + (phase === 'pre' ? 'Pre-Release' : phase === 'rc' ? 'Release Candidate' : 'Snapshot') + ' ' + preview[4];
    }
    // Fabric profiles can use either the launcher ID or the exact alpha ID in fabric.mod.json.
    const snapshot = /^26\.4(?:-snapshot-|[-]alpha\.)(10|[1-9])$/.exec(value);
    return snapshot ? '26.4 Snapshot '+snapshot[1] : value === '1.5' ? '1.5.0' : value;
  };
  const isAddon = key => key.startsWith('grand-workshop-') && key !== complete && key !== core;

  // A separate server HUD can raise the API floor even when the mod accepts either file.
  // Only recommend the pre-verified shared library for this exact game and loader.
  function hudApi(data, pair, clients) {
    const shared = data.shared[pair];
    if (!shared) return;
    const [game, loader] = pair.split('|');
    for (const file of clients) {
      if (file.type !== 'hud' || file.loader !== loader || !file.games.includes(game)) continue;
      const rule = data.apiRules[file.id];
      if (rule?.bad.some(id => data.libraries[id].project === 306612) && rule.good.includes(shared)) return shared;
    }
  }

  function resolve(data, pair, selection, preferredApi, style='case') {
    const options = data.rows[pair] || {};
    const keys = [...new Set(selection)];
    const missing = keys.filter(key => !Object.hasOwn(options, key));
    const requested = new Set(keys);
    const autoCore = keys.some(isAddon) && !requested.has(core);
    if (autoCore) requested.add(core);
    if (missing.length) return {missing};
    if (requested.has(complete) && requested.has(core)) return {overlap: true};
    if (requested.has(core) && !options[core]) return {missing: [core]};
    const required = new Map(), optional = new Set(), mods = [];
    let unified = false, english = false;
    const ordered = [...requested].sort((a,b) => Number(b === core) - Number(a === core));
    for (const key of ordered) {
      const id = options[key], file = data.builds[id];
      if (file.core && file.core !== options[core]) {
        if (pair !== '1.21.1|Forge' || file.core !== 9858219 || options[core] !== 10018941) return {conflict: true};
        english = true;
      }
      for (const n of file.required) {
        const lib = data.libraries[n], earlier = required.get(lib.project);
        if (!earlier || earlier === n) required.set(lib.project, n);
        else if (lib.project === 306612 && [earlier, n].includes(data.shared[pair])) {
          required.set(lib.project, data.shared[pair]);
          unified = true;
        } else return {conflict: true};
      }
      for (const n of file.optional) {
        const extra = data.extras[n];
        if (key === 'carry-quarry' && (extra?.shapesPairs?.[id] !== pair || !extra.shapesRoutes?.[id])) return {conflict:true};
        if (extra?.fieldCaseRoutes) {
          const alt=file.porterAlternative, other=data.extras[alt];
          if (extra.fieldCasePairs[id]!==pair || !extra.fieldCaseRoutes[id] ||
              alt && (other?.toolboxPairs?.[id]!==pair || !other.toolboxRoutes?.[id])) return {conflict:true};
          optional.add(style==='toolbox' && alt ? alt : n);
        } else optional.add(n);
      }
      mods.push({id,key});
    }
    const plan = {libraries: [...required.values()], mods, optional: [...optional], autoCore, unified, english};
    // A shared link can choose an audited release, never an arbitrary file or URL.
    if (preferredApi && preferredApi === data.shared[pair] && required.has(306612) &&
        hudApi(data, pair, Object.values(data.serverFiles.items)) === preferredApi) {
      plan.libraries = plan.libraries.map(id => id === required.get(306612) ? preferredApi : id);
      plan.preferredApi = preferredApi;
    }
    return plan;
  }

  // Start with the resolved player list so shared APIs and auto-added Core
  // stay identical on both machines. A client-only dependency can drop out.
  function serverPlan(data, plan) {
    if (!plan?.mods) return plan;
    const mods = plan.mods.filter(m => !data.clientOnly.includes(m.id));
    const needed = new Set(mods.flatMap(m => data.builds[m.id].required.map(n => data.libraries[n].project)));
    const libraries = plan.libraries.filter(n => needed.has(data.libraries[n].project));
    return {...plan, mods, libraries, optional: [], clientMods: plan.mods.filter(m => data.clientOnly.includes(m.id))};
  }

  // A match is a complete plan. File tags alone cannot settle library or Core choices.
  function findSetups(data, selection) {
    const chosen = new Set(selection);
    if (!chosen.size || [...chosen].some(k => !Object.hasOwn(data.projects,k))) return [];
    const ordered = Object.keys(data.projects).filter(k => chosen.has(k));
    const matches = [];
    for (const [target,files] of Object.entries(data.rows)) {
      if (!ordered.every(k => Object.hasOwn(files,k))) continue;
      const result = resolve(data,target,ordered);
      if (result.mods) matches.push({target, result});
    }
    return matches;
  }

  // Keep the all-in-one edition separate from exact standalone matches.
  // The catalog check verifies every included module against this file's hash.
  function includedChoice(data, target, selection) {
    const options = data.rows[target];
    if (!options?.[complete]) return;
    const id = options[complete], edition = data.workshop?.[id];
    if (edition?.[0] !== 'complete' || edition[1] !== target || !data.builds[id]) return;
    const keys = [...new Set(selection)];
    if (keys.some(key => !Object.hasOwn(data.projects, key))) return;
    const addons = keys.filter(isAddon);
    if (!addons.some(key => !options[key])) return;
    const keep = keys.filter(key => key !== core && key !== complete && !isAddon(key));
    const next = [...keep, complete];
    if (!resolve(data, target, next).mods) return;
    return {target, next, addons};
  }

  // Offer only explicit changes to the draft, never silent replacements or downgrades.
  function alternatives(data, selection) {
    const keep = new Set(selection);
    if (keep.has(complete) && [...keep].some(k => k === core || isAddon(k))) {
      return [
        {title: 'Keep Complete', remove: [...keep].filter(k => k === core || isAddon(k))},
        {title: 'Remove Complete', remove: [complete]}
      ];
    }
    const candidates = new Map();
    for (const [target,files] of Object.entries(data.rows)) {
      const subset = [...keep].filter(k => Object.hasOwn(files,k));
      if (!subset.length || subset.length === keep.size || !resolve(data,target,subset).mods) continue;
      const remove = [...keep].filter(k => !Object.hasOwn(files,k));
      const id = remove.join(',');
      if (!candidates.has(id)) candidates.set(id,{remove, count: 0});
      candidates.get(id).count++;
    }
    return [...candidates.values()].sort((a,b) => a.remove.length - b.remove.length || b.count - a.count)
      .filter((v,i,all) => v.remove.length === all[0].remove.length).slice(0,3);
  }

  // Version strings in the verified catalog use numeric segments and one known beta floor.
  // Never order arbitrary version suffixes from an export.
  function compareVersions(a, b) {
    const parts = s => s.replace(/-beta$/, '').split('.').map(Number);
    const left = parts(a), right = parts(b);
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      const diff = (left[i] || 0) - (right[i] || 0);
      if (diff) return Math.sign(diff);
    }
    return Number(b.endsWith('-beta')) - Number(a.endsWith('-beta'));
  }

  function requirements(data, pair, result) {
    if (!result?.mods?.length || !Object.hasOwn(data.rows, pair)) return null;
    const platform = pair.split('|')[1];
    const nativeQuilt = platform === 'Quilt';
    const name = nativeQuilt ? 'Quilt Loader' : platform.endsWith('Fabric') ? 'Fabric Loader' : platform;
    const limits = data.runtime;
    let java = 0, min = null, end = null, exact = null;
    function merge([level, floor, ceiling], includeLoader) {
      java = Math.max(java, level || 0);
      if (!includeLoader || !floor) return;
      if (!min || compareVersions(floor, min) > 0) min = floor;
      if (!ceiling) return;
      if (floor === ceiling) {
        if (exact && exact !== floor) throw new Error('Different exact loader requirements');
        exact = floor;
      } else if (!end || compareVersions(ceiling, end) < 0) end = ceiling;
    }
    for (const {id} of result.mods) merge(limits.overrides[pair]?.[id] || limits.mods[id], true);
    for (const id of result.libraries) {
      // A Fabric-format mod on Quilt cannot establish a Quilt Loader version.
      merge(limits.libraries[id], !nativeQuilt || data.libraries[id].project === 634179);
    }
    if (!java || (exact && compareVersions(min, exact) > 0) || (end && compareVersions(min, end) >= 0)) {
      throw new Error('Review the current Java and loader requirements');
    }
    let version = limits.examples?.[pair] || 'Version unspecified';
    if (exact) version = exact + ' only';
    else if (min) version = min + '+' + (end ? ' (below ' + end + ')' : '');
    const label = name + ' ' + version;
    const text = label + ' · Java ' + java;
    return {name, min, end, exact, java, version, text};
  }

  function knownLoaderVersion(version, platform) {
    return Boolean(version) && (/^\d{1,8}(?:\.\d{1,8}){1,4}$/.test(version) ||
      (platform === 'NeoForge' && /^\d{1,8}(?:\.\d{1,8}){1,4}-beta$/.test(version)));
  }

  // Check only the required or bundled files in this export. The current
  // checklist can use different versions and is evaluated independently.
  function exportLoaders(data, ids, pair, version, index) {
    const [game, platform] = pair.split('|');
    const name = platform.endsWith('Fabric') ? 'Fabric Loader' : platform === 'Quilt' ? 'Quilt Loader' : platform;
    const checks = [];
    for (const id of new Set(ids)) {
      const file = index.get(id);
      const hud = data.serverFiles.items[id];
      if (hud?.type === 'hud') {
        if (hud.loader !== platform || !hud.games.includes(game)) continue;
      } else if (!file?.pairs?.includes(pair)) continue;
      const limits = data.runtime.overrides[pair]?.[id] || data.runtime.mods[id];
      const bounds = limits ? limits.slice(1) : data.exportLoaders[id];
      if (!bounds) continue;
      const [min, end] = bounds;
      const exact = Boolean(min && min === end);
      const state = compareExport({name, min, end, exact}, version);
      const needs = !min ? name + ' version unspecified' : name + ' ' + (exact ? min + ' only' :
        end ? min + ' or later, below ' + end : min + ' or later');
      const subject = hud ? 'Cinder Heart HUD' : data.projects[file.key]?.name || file.title;
      const text = (state === 'older' || state === 'newer')
        ? subject + ' #' + id + ' requires ' + needs + '. Your export lists ' + version + '.' : '';
      checks.push({id, state, needs, text});
    }
    return checks;
  }

  function compareExport(rules, version) {
    if (!rules.min) return 'unlisted';
    if (!knownLoaderVersion(version, rules.name)) return 'unknown';
    const compared = compareVersions(version, rules.min);
    if (compared < 0) return 'older';
    if (rules.exact ? compared > 0 : rules.end && compareVersions(version, rules.end) >= 0) return 'newer';
    return 'within';
  }

  // A file can cover more than one patch. Only report explicit Minecraft exclusions.
  function libraryConflicts(data, ids, game, plan) {
    if (!data.games.includes(game)) return [];
    const found = new Set(ids);
    const conflicts = [];
    for (const id of found) {
      const games = data.libraryGames[id];
      if (!games || games.includes(game)) continue;
      const lib = data.libraries[id];
      const pick = plan?.libraries?.find(n => data.libraries[n].project === lib.project);
      const text = lib.name + ' (#' + id + ') excludes Minecraft ' + game + '.';
      conflicts.push({id, text, pick, present:found.has(pick)});
    }
    return conflicts;
  }

  // A game mismatch concerns the library in the player's files. Today's
  // checklist can use a different release from the same API project.
  function originalLibraries(data, conflicts, pair, ids, selectedCore, optional = new Map()) {
    if (!conflicts.length || !pair) return;
    const [game] = pair.split('|');
    const active = [...new Set(ids)];
    if (selectedCore) active.push(selectedCore);
    const rules = active.map(id => data.apiRules[id]).filter(Boolean);
    for (const warning of conflicts) {
      if (!warning.pick || warning.hud || warning.present) continue;
      const project = data.libraries[warning.id].project;
      const direct = [];
      for (const id of active) {
        const earlier = data.history[id];
        if (!earlier?.pairs.includes(pair)) continue;
        const pin = data.historicalRequirements[id]?.find(n => data.libraries[n]?.project === project);
        if (pin && pin !== warning.pick && data.apiRules[id]?.bad.includes(warning.pick)) {
          direct.push({id, pin});
        }
      }
      if (!direct.length) continue;
      const pick = direct[0].pin;
      if (direct.some(row => row.pin !== pick) || !data.libraryGames[pick]?.includes(game)) continue;
      // Use only audited same-platform alternatives and respect other mods
      // and the optional HUD. A different project can never fill this slot.
      if (rules.some(rule => rule.bad.includes(pick) || rule.wrongProvider.includes(pick) ||
          rule.wrongLoader.includes(pick))) continue;
      warning.originalPick = pick;
      warning.originalIds = direct.map(row => row.id);
      warning.originalCore = selectedCore || undefined;
      warning.originalCoreOptional = Boolean(selectedCore && optional.has(selectedCore));
      warning.originalOptional = optional.has(pick);
      // The library can allow an older loader than the mod which needs it.
      // Combine all declared minimums. Bounded releases retain the exact
      // per-file guidance rather than a misleading "or later" instruction.
      const bounds = [data.runtime.libraries[pick]?.slice(1)];
      for (const id of active) {
        const current = data.runtime.overrides[pair]?.[id] || data.runtime.mods[id];
        const range = current ? current.slice(1) : data.exportLoaders[id];
        if (range) bounds.push(range);
      }
      const floors = bounds.map(range => range?.[0]).filter(Boolean).sort(compareVersions);
      if (floors.length && !bounds.some(range => range?.[1])) {
        warning.originalLoader = pair.split('|')[1] + ' Loader ' + floors.at(-1) + ' or later';
      }
    }
  }

  // The Legacy API has no top-level game range. Keep it separate from
  // ordinary Fabric even when the mod can also run on Quilt.
  function libraryPlatforms(data, ids, platform, gameIssues, apiIssues) {
    const loaders = Array.isArray(platform) ? platform : platform ? [platform] : [];
    if (!loaders.length) return [];
    const covered = new Set([...gameIssues, ...apiIssues].map(w => w.id));
    const warnings = [];
    for (const id of new Set(ids)) {
      const file = data.libraries[id];
      if (!file || covered.has(id)) continue;
      const quilt = file.project === 634179;
      const legacy = file.project === 400281;
      const fabric = file.project === 306612 || file.project === 353426;
      const wrong = loaders.every(loader => {
        if (legacy) return ['Fabric', 'Quilt', 'Ornithe Fabric', 'Forge', 'NeoForge'].includes(loader);
        if (loader === 'Forge' || loader === 'NeoForge') return fabric || quilt;
        return quilt && loader.endsWith('Fabric');
      });
      if (!wrong) continue;
      const target = quilt ? 'Quilt' : legacy ? 'Legacy Fabric' : 'Fabric';
      const text = file.name + ' (#' + id + ') targets ' + target + '. Your setup uses ' + loaders.join(' or ') +
        '. Check the library requirements before launching.';
      warnings.push({id, text});
    }
    return warnings;
  }

  // A pack does not select a mod. Only the exact files being checked can
  // establish a companion, including earlier releases outside today's plans.
  function packWarnings(data, ids, game, index) {
    const active = new Set(ids);
    const mods = [...active].filter(id => index.get(id)?.pairs);
    const warnings = [];
    // A folder of ZIPs alone has no game or mod to identify the right bottle pack.
    if (!mods.length && !data.games.includes(game)) {
      const bottles = [...active].filter(id => data.extras[id]?.bottleRoutes);
      if (bottles.length > 1) {
        const names = bottles.map(id => '#' + id).join(', ');
        warnings.push({id:bottles[0], text:'IDEAS bottle packs ' + names +
          ' replace the same 31 item models. Enable only one bottle and dye ZIP for your Minecraft version.',
          pick:null, present:false});
      }
    }
    for (const id of active) {
      const pack = data.extras[id];
      if (!pack?.games || !pack.companions) continue;
      if (pack.toolboxRoutes && [...active].some(key=>data.extras[key]?.fieldCaseRoutes)) {
        warnings.push({id,text:'Both Porter kit styles were found. Enable only one of Porter Field Case and Porter Toolbox.',pick:null,present:false});
        continue;
      }
      const wrongGame = data.games.includes(game) && !pack.games.includes(game);
      const unpaired = mods.length && !pack.companions.some(n => active.has(n) &&
        (!pack.shapesPairs || !data.games.includes(game) || pack.shapesPairs[n]?.split('|')[0] === game));
      if (pack.bottleUpdate && !wrongGame && !unpaired) {
        const pick = pack.bottleUpdate;
        warnings.push({id,text:'Archived Bottles and Dyes 0.0.1. Use 0.0.2 for IDEAS Workshop on Fabric 1.19.2. Disable 0.0.1 first. Enable only one ZIP.',pick,present:active.has(pick)});
        continue;
      }
      if (pack.previousFieldTools) {
        const choices = Object.keys(data.extras).map(Number).filter(n => {
          const other = data.extras[n];
          return other.slot === 'fieldToolsPackId' && other.games.includes(game) &&
            other.companions.some(mod => active.has(mod) && index.get(mod)?.pairs.some(pair=>pair.split('|')[0] === game));
        });
        if (choices.length === 1 && (active.has(choices[0]) || wrongGame || unpaired)) {
          const pick=choices[0];
          warnings.push({id,text:'Disable Field Tools 0.0.1 before enabling 0.0.2. Only one version is needed.',pick,present:active.has(pick)});
          continue;
        }
      }
      if (!wrongGame && !unpaired) continue;
      const text = wrongGame
        ? 'Resource pack #' + id + ' doesn’t list Minecraft ' + game + '.'
        : 'No listed companion for resource pack #' + id + ' was found among the recognized mods.';
      // Suggest a variant only for the same project and purpose and an exact
      // mod file in this selection. The replacement is always optional.
      const options = Object.keys(data.extras).map(Number).filter(n => {
        const other = data.extras[n];
        return n !== id && data.ownerByFile[n] === data.ownerByFile[id] && other.slot === (pack.bottleUpdate ? 'optionalVanillaItemsPackId' : pack.slot) &&
          other.games?.includes(game) && other.companions?.some(mod =>
            active.has(mod) && index.get(mod)?.pairs.some(pair => pair.split('|')[0] === game));
      });
      const pick = options.length === 1 ? options[0] : null;
      warnings.push({id, text, pick, present:active.has(pick)});
    }
    return warnings;
  }

  // These early libraries declare "fabric". Neither the root nor their
  // nested modules supply "fabric-api". No Minecraft range is inferred.
  const earlyApis = new Set([2702281, 2712283, 2722319, 2742310]);
  // Only pinned JARs with a direct fabric-api dependency in fabric.mod.json.
  // Cinder Tyrant for older Minecraft versions can still require "fabric".
  const needsFabricApi = new Set([
    8904791, 8907285, 8907872, 8908049, 8908188, 8908415, 8908701, 8909158, 8909286, 8909449,
    8909876, 8909908, 8910554, 8918322, 9025143, 9030711, 9039426, 9061072, 9061324, 9061352,
    9061379, 9061406, 9061425, 9061464, 9061532, 9127014, 9127142, 9127147, 9127153, 9127156,
    9127287, 9127296, 9127298, 9127300, 9127303, 9127308, 9127408, 9127422, 9127425, 9127436,
    9127597, 9127605, 9127722, 9127724, 9127836, 9127843, 9127897, 9127930, 9127979, 9127987,
    9128615, 9128694, 9129004, 9129177, 9129328, 9129395, 9129684, 9129820, 9129933, 9130056,
    9130117, 9130209, 9130274, 9130501, 9144928, 9145586, 9145738, 9146023, 9156169, 9156177,
    9156186, 9156195, 9156206, 9156518, 9156957, 9170782, 9205151, 9205319, 9206160, 9237428,
    9237500, 9237631, 9306071, 9306430, 9306432, 9306442, 9306448, 9306512, 9306605, 9306658,
    9319090, 9319105, 9319112, 9319128, 9319150, 9346881, 9347322, 9350471, 9350603, 9353723,
    9354031, 9355002, 9355025, 9355054, 9355282, 9355291, 9355300, 9364743, 9364749, 9364761,
    9364937, 9364942, 9364943, 9365118, 9365200, 9365490, 9365497, 9365501, 9366573, 9366577,
    9366584, 9424046, 9424088, 9424138, 9424192, 9424218, 9424560, 9424882, 9425244, 9425261,
    9425380, 9425450, 9425462, 9563234, 9563246, 9563248, 9563255, 9563258, 9563281, 9563363,
    9563460, 9563503, 9563528, 9563534, 9563602, 9563621, 9563646, 9563811, 9564022, 9564282,
    9564363, 9564400, 9564517, 9564521, 9564570, 9565278, 9565374, 9578201, 9630291, 9740320,
    9747631, 9748126, 9748130, 9751439, 9751654, 9751655, 9751664, 9751666, 9751669, 9751679,
    9751680, 9751682, 9854467, 9854489, 9854533, 9854534, 9854559, 9854561, 9854564, 9854565,
    9854569, 9854571, 9854599, 9854600, 9854602, 9854603, 9854605, 9854608, 9854609, 9854610,
    9854613, 9854616, 9854617, 9854618, 9854620, 9854621, 9854649, 9854651, 9854889, 9854895,
    9855957, 9856531, 9856757, 9856997, 9857299, 9857328, 9857370, 9857751, 9857763, 9857766,
    9858145, 9858587, 9858754, 9859149, 9859202, 9860852, 9860923, 9861382, 9861689, 9861916,
    9861917, 9862301, 9964750, 9966262, 9967528, 9969015, 9969021, 9969126, 9969131, 9969159,
    9969171, 9969179, 9969181, 9969186, 9969187, 9969188, 9969190, 9973847, 9975385, 9976106,
    9977946, 9979170, 9979172, 9979281, 9979632, 9980008, 9980010, 9980052, 9981268, 9981839,
    9981852, 9982076, 9982079, 9987264, 9987370, 10004233, 10009303, 10010255, 10018450, 10018497,
    10018794, 10226097, 10227275, 10230723, 10231014, 10231250, 10241370, 10242073, 10242738, 10242790,
    10244759, 10244764, 10253738, 10255074, 10256652, 10268495, 10269135,
    10705756, 10705772, 10707256, 10717761, 10722646, 10727991, 10727993, 10730097, 10730104, 10730107, 10730112, 10730117, 10730123, 10730124, 10730126, 10730132, 10730135, 10730145, 10730146, 10730148, 10730149, 10730150
  ]);
  function providerWarning(data, index, found, pair, plan, id) {
    const [game, loader] = pair?.split('|') || [];
    const mods = [...found].filter(n => {
      if (!needsFabricApi.has(n)) return false;
      if (!pair) return true;
      const hud = data.serverFiles.items[n];
      return hud ? hud.loader === loader && hud.games.includes(game) : index.get(n)?.pairs.includes(pair);
    });
    if (!mods.length) return;
    // Keep only files explicitly accepted by every affected client. A
    // historical mod without a verified pin still gets the warning.
    const options = mods.map(n => {
      const rule = data.apiRules[n];
      if (rule) return rule.good;
      const pin = data.hudLibraries[n]?.[game];
      return pin ? [pin] : data.historicalRequirements[n] || data.builds[n]?.required || [];
    });
    const possible = options[0].filter(n => data.libraries[n]?.project === 306612 &&
      !earlyApis.has(n) && options.every(ids => ids.includes(n)) &&
      (!game || data.libraryGames[n]?.includes(game)));
    const pick = possible.find(n => found.has(n)) || possible.find(n => plan?.libraries?.includes(n)) || possible[0];
    const names = mods.map(n => (data.serverFiles.items[n] ? 'Cinder Heart HUD' :
      data.projects[index.get(n)?.key]?.name || index.get(n)?.title) + ' #' + n);
    const text = data.libraries[id].name + ' (#' + id + ') provides fabric. ' +
      names.join(', ') + ' ' + (mods.length === 1 ? 'requires' : 'require') + ' the fabric-api module.';
    return {id, pick, mods, text, present:found.has(pick)};
  }

  // Compare exact published IDs independently of the suggested upgrade. The table
  // contains only API conflicts established from the original mod and library JARs.
  function apiConflicts(data, ids, pair, loaderVersion, plan) {
    const found = new Set(ids);
    const mods = [...found].filter(id => data.apiRules[id]);
    const issues = [];
    const [game, platform] = pair?.split('|') || [];
    if (!mods.length && !loaderVersion && !ids.some(id => earlyApis.has(id))) return [];
    const {index} = catalog(data);
    // The export already flags a misplaced mod or HUD. Its own API must
    // never replace the right API for the profile's actual game and loader.
    const clients = pair ? mods.filter(id => {
      const hud = data.serverFiles.items[id];
      return hud ? hud.loader === platform && hud.games.includes(game) : index.get(id)?.pairs.includes(pair);
    }) : mods;
    for (const id of found) {
      const library = data.libraries[id];
      if (!library) continue;
      if (earlyApis.has(id)) {
        const warning = providerWarning(data, index, found, pair, plan, id);
        if (warning) issues.push(warning);
        continue;
      }
      const label = library.name + ' (#' + id + ')';
      const alternatives = new Map();
      for (const mod of clients) {
        const rule = data.apiRules[mod];
        const reason = rule.bad.includes(id) ? 'version' : rule.wrongLoader.includes(id) ? 'loader' :
          rule.wrongProvider.includes(id) ? 'provider' :
          rule.snapshotApi && library.project === 306612 && id !== rule.snapshotApi &&
            data.libraryGames[id]?.some(x => x.startsWith('26.4 Snapshot ') || x === '26.3') ? 'snapshot' : null;
        if (!reason) continue;
        const key = index.get(mod)?.key;
        const name = data.projects[key]?.name || index.get(mod)?.title || 'Cinder Heart HUD';
        const subject = name + ' #' + mod;
        const range = rule.requires.startsWith('>=') ? rule.requires.slice(2) + ' or later' :
          rule.requires.replace(/^=/, '') + ' exactly';
        const needs = rule.snapshotApi ? data.libraries[rule.snapshotApi].name + ' for the tested preview' :
          rule.requires === '*' ? rule.name : rule.name + ' ' + range;
        const text = reason === 'snapshot' ?
          label + ' differs from the tested build for ' + subject + '. Keep the preview matched to ' +
            data.libraries[rule.snapshotApi].name + ' (#' + rule.snapshotApi + '). Newer API files can change required methods.' :
          reason === 'version' ? subject + ' requires ' + needs + '. ' +
          (rule.requires.startsWith('>=') ? 'File #' + id + ' is too old (' + library.name + ').' : label + ' has a different API version.') :
          reason === 'loader' ? label + ' is for Quilt. ' + subject + ' needs ' + needs + ' on Fabric.' :
          label + ' does not provide the ' + rule.name + ' module required by ' + subject + '.';
        if (!alternatives.has(rule.name)) {
          const possible = rule.good.filter(n => clients.every(other => {
            const also = data.apiRules[other];
            return also.name !== rule.name || also.good.includes(n);
          }));
          // A current mod can also use its audited shared plan (for example
          // Heedless on Fabric 26.3). Historical files still need an explicit match.
          const shared = data.shared[pair];
          if (!possible.length && shared && rule.name === 'Fabric API' && clients.every(other => {
            const also = data.apiRules[other];
            return also.name !== rule.name || also.good.includes(shared) ||
              (data.builds[other] && also.requires.startsWith('>=') && !also.bad.includes(shared) &&
                !also.wrongLoader.includes(shared) && !also.wrongProvider.includes(shared));
          })) possible.push(shared);
          const pick = possible.find(n => found.has(n)) || possible.find(n => plan?.libraries?.includes(n)) || possible[0];
          alternatives.set(rule.name, {id, pick, present:found.has(pick), mods:[], messages:[]});
        }
        const warning = alternatives.get(rule.name);
        warning.mods.push(mod);
        warning.messages.push(text);
      }
      for (const warning of alternatives.values()) {
        issues.push({...warning,text:warning.messages.join(' ')});
      }
      // A replacement may need a different loader from the user's actual library.
      const quilt = library.project === 634179;
      if (!loaderVersion || !data.libraryGames[id]?.includes(game) ||
          (quilt ? platform !== 'Quilt' : platform !== 'Fabric' || library.project !== 306612)) continue;
      const [, min, end] = data.runtime.libraries[id];
      const exact = min && min === end;
      const state = compareExport({min, end, exact}, loaderVersion);
      if (state !== 'older' && state !== 'newer') continue;
      const limit = exact ? min : state === 'older' ? min + ' or later' : 'below ' + end;
      issues.push({id, loader:true, text:label + ' requires ' + platform + ' Loader ' + limit +
        '. Your export lists ' + loaderVersion + '.'});
    }
    if (issues.some(w => w.mods)) {
      // Loose files can identify one common loader even when one JAR lists two.
      // A manifest's declared loader always takes precedence over that inference.
      const jars = [...found].filter(id => index.get(id)?.pairs);
      if (jars.length > 1) {
        const {targets, choices, canPlan} = review(data, index, jars);
        const target = pair || (targets.length === 1 ? targets[0] : null);
        const compatible = canPlan && targets.includes(target);
        if (!pair && !compatible) {
          // Keep the diagnostics. No single library can establish a shared setup.
          for (const warning of issues) {
            delete warning.pick;
            warning.present = false;
          }
        } else if (compatible && data.shared[target] && jars.every(id => data.builds[id]) &&
            ![...found].some(id => data.serverFiles.items[id]?.type === 'hud')) {
          const selected = pair ? plan : resolve(data, target, choices);
          const shared = data.shared[target];
          if (selected?.unified && selected.libraries.includes(shared) &&
              jars.every(id => selected.mods.some(mod => mod.id === id))) {
            for (const warning of issues) {
              if (!warning.mods?.every(id => data.apiRules[id]?.name === 'Fabric API')) continue;
              warning.pick = shared;
              warning.present = found.has(shared);
              warning.sharedTarget = target;
            }
          }
        }
      }
    }
    return issues;
  }

  function libraryWarnings(ids, pair) {
    const files = new Set(ids);
    const notes = [];
    // Earlier Workshop dev.8 used a newer API than today's default. Keep the two setups separate.
    for (const id of [9127722, 9127724]) {
      if (!files.has(id) || (pair && pair !== '26.3|Fabric')) continue;
      const intro = 'Keeping Grand Workshop #' + id + '? It requires Fabric API 0.162.0 or later for 26.3. ';
      const reason = files.has(8882089) ? 'File #8882089 is too old for this release. ' : '';
      notes.push({id:9078180, text:intro + reason +
        (files.has(9078180) ? 'Your selection includes ' : 'For the older mod, use ')});
    }
    if (files.has(8527200) && pair === '26.3|Fabric') {
      notes.push({id:null, text:'Fabric API #8527200 belongs to 26.3 Snapshot 6. For the final 26.3 release, check the API requirement of the mod file you plan to keep.'});
    }
    return notes;
  }

  // Match exact files, including older releases in a local export. Companions
  // enables the Porter on Core only when the exact pair is supported.
  function workshopTips(data, ids) {
    const selected = [...new Set(Array.from(ids, String))];
    const matched = selected.map(id => data.workshop[id]).filter(Boolean);
    const mods = matched.filter(row => row[0] !== 'addon');
    if (mods.length !== 1) return [];
    const [[, , bucket, batch, manual]] = mods;
    const tips = [];
    if (bucket) tips.push({
      key:'bucket', label:'Buckets near displays',
      text:'A bucket or water bucket can take the item off a Gallery display. Take it back with an empty hand first, then use the bucket.'
    });
    if (batch) tips.push({
      key:'batch', label:'Crafting batches',
      text:'Respawning soon after joining can reset your batch to one. Use paper on a worktable after joining to load your settings. Check the batch before crafting.'
    });
    const porter = workshopSelection(data, selected, null, 1700322);
    if (porter?.complete || porter?.core) {
      if (manual) tips.push({
        key:'manual', label:'Porter cargo',
        text:'On Fabric 1.19.2 a Porter can ignore blocks you drop. Sneak-use it with an empty hand to put blocks directly in its cargo. Nearby drops can merge. Have your Porter wait and use a chest to share blocks.'
      });
      else tips.push({
        key:'porter', label:'Porter pickups',
        text:'If your Porter ignores a nearby block, look for a closer drop on a ledge or behind a wall. Pick that one up or clear the path. To load cargo yourself, sneak-use the Porter with an empty hand. Nearby drops can merge. Have your Porter wait and use a chest to share blocks.'
      });
    }
    return tips;
  }

  // Match a single reviewed Workshop mod. The same game can have different recycling rules.
  function recyclingTip(data, ids) {
    const main = [...new Set(Array.from(ids, String))].filter(id => Object.hasOwn(data.recycling, id));
    if (main.length !== 1) return null;
    const file = main[0];
    const risk = data.recycling[file] === 'unprotected';
    const caution = risk ?
      'This build can consume named pieces or erase stored data. Only recycle plain pieces. ' : '';
    return {
      file, label:'Recycling',
      text:caution + 'The worktable and /workshop recycle share a batch size. To recycle one piece, make room for the return and run /workshop batch 1 first. You only get the base material back. Extra ingredients are lost.'
    };
  }

  // Match exact reviewed files. Recipes and worktable behavior change independently.
  function workshopSelection(data, ids, atelier, projectId) {
    const selected = [...new Set(Array.from(ids, String))];
    const kind = id => data.workshop[id]?.[0];
    if (selected.some(id => kind(id) === 'unlabelled')) return null;
    const cores = selected.filter(id => kind(id) === 'core');
    const complete = selected.filter(id => kind(id) === 'complete');
    const addons = selected.filter(id => data.workshopPairs[id]);
    const standalone = addons.filter(id => data.ownerByFile[id] === projectId);
    if (complete.length + standalone.length !== 1 || cores.length > 1) return null;
    if (complete.length && (cores.length || addons.length)) return null;
    const core = cores[0] || null;
    if (core && !data.workshopPairs[standalone[0]].includes(Number(core))) return null;
    let file = complete[0] || standalone[0];
    if (atelier != null) {
      const pack = data.atelier.find(p => String(p.id) === String(atelier));
      if (!pack || !complete.length || !pack.files.includes(Number(file))) return null;
      file = String(pack.id);
    }
    return {file, core, standalone:standalone[0], complete:complete[0]};
  }

  function porterTip(data, ids, atelier = null) {
    const pick = workshopSelection(data, ids, atelier, 1700322);
    if (!pick) return null;
    const {file, core, complete} = pick;
    const provider = core || complete;
    const pair = provider ? data.workshop[provider][1] : catalog(data).index.get(Number(file)).pairs[0];
    const [mc,loader] = pair.split('|');
    const params = new URLSearchParams({mc,loader,porter:file});
    if (core) params.set('porterCore',core);
    const url = data.projects['grand-workshop-companions'].guide + '?' + params + '#porter-cargo';
    const oldUnlock = data.porterUnlocks.includes(Number(file));
    const recipient = provider ? data.workshop[provider][4] : null;
    const pickup = !provider ? 'Choose a compatible Core before assembling a Porter.' :
      recipient ? 'Your Porter checks who can pick up the stack, even if a friend dropped it.' :
      'Your Porter checks who threw the blocks. It can take your drop even if it is reserved for a friend.';
    const text = pickup + (oldUnlock ? ' Missing the assembly kit in your recipe book? Use the grid in the guide.' : '');
    return {file,core,url,text,recipient,oldUnlock};
  }

  function signalworksTip(data, ids, atelier = null) {
    const pick = workshopSelection(data, ids, atelier, 1700328);
    if (!pick) return null;
    const {file, core, complete} = pick;
    const provider = core || complete;
    const params = new URLSearchParams({lampFile:file});
    if (atelier == null) {
      const pair = provider ? data.workshop[provider][1] : catalog(data).index.get(Number(file)).pairs[0];
      const [mc,loader] = pair.split('|');
      params.set('mc',mc);
      params.set('loader',loader);
      if (complete) params.set('edition','Complete');
      if (core) params.set('lampCore',core);
    }
    const url = data.projects['grand-workshop-signalworks'].guide + '?' + params + '#lamp-bench';
    const unprotected = data.recycling[provider] === 'unprotected';
    const shaped = data.lampPatterns.includes(Number(file));
    const text = !provider ? 'Choose a compatible Core before building.' :
      (unprotected ? 'Put named dust and frame materials away before using this older worktable. ' : '') +
      (shaped ? 'Each lamp has its own crafting pattern.' :
        core ? 'Eight lamps share a recipe in the base file. Choose at a worktable, or use the grid if your host installed Lamp Plans.' :
        'Eight lamps share a crafting recipe. Select the shape at a worktable.');
    return {file,core,url,text,shaped,unprotected};
  }

  function passagewaysTip(data, ids, atelier = null) {
    const pick = workshopSelection(data, ids, atelier, 1700457);
    if (!pick) return null;
    const {file, core, complete} = pick;
    const provider = core || complete;
    const pair = provider ? data.workshop[provider][1] : catalog(data).index.get(Number(file)).pairs[0];
    const [mc,loader] = pair.split('|');
    const params = new URLSearchParams({gateFile:file,mc,loader});
    if (complete && atelier == null) params.set('edition','Complete');
    if (core) params.set('gateCore',core);
    const url = data.projects['grand-workshop-passageways'].guide + '?' + params + '#gate-list';
    const unprotected = data.recycling[provider] === 'unprotected';
    const text = !provider ? 'Choose a compatible Core before building.' : unprotected ?
      'Store named or customized ingredients first. This worktable can use them up.' :
      'At a stonecutter, one matching Workshop block makes one gate or trim piece.';
    return {file,core,url,text,unprotected};
  }

  function cultivationTip(data, ids, atelier = null) {
    const pick = workshopSelection(data, ids, atelier, 1700318);
    if (!pick) return null;
    const {file,core,standalone} = pick;
    const url = data.projects['grand-workshop-cultivation'].guide + '?grow=' + file +
      (core ? '&core=' + core : '') + '#field-plan';
    const text = standalone && !core ? 'Choose a compatible Core before planting.' :
      'Aim at the center of a 3 × 3 patch. Sneak to water or plant one plot.';
    return {file, core, text, url};
  }

  function hearthMatch(data, ids, atelier) {
    const rows = data.hearth.files;
    const selected = [...new Set(Array.from(ids, String))];
    if (selected.some(id => data.workshop[id]?.[0] === 'unlabelled')) return null;
    const cores = selected.filter(id => rows[id]?.[0] === 'core');
    const recipes = selected.filter(id => ['standalone', 'complete'].includes(rows[id]?.[0]));
    if (recipes.length !== 1 || cores.length > 1) return null;
    const core = cores[0] || null;
    let file = recipes[0];
    const [edition, pair] = rows[file];
    if (atelier != null) {
      const pack = data.atelier.find(a => String(a.id) === String(atelier));
      if (!pack || !pack.files.includes(Number(file)) || edition !== 'complete') return null;
      file = String(pack.id);
    }
    const [, , mode, guardRisk] = rows[file];
    if (core && (edition !== 'standalone' || rows[core][1] !== pair)) return null;
    if (core && !data.hearth.cores[file].includes(Number(core))) {
      return {conflict:'Hearthworks #' + file + ' doesn’t accept Core #' + core +
        '. Keep a backup and test the current pair in a separate profile.'};
    }
    const risk = core ? rows[core][3] : guardRisk;
    const safety = risk === null ? 'Check your Core file before using the worktable. Use a plain furnace.' :
      risk ? 'Store renamed furnaces in a chest first. This worktable can consume them.' : '';
    const recipe = mode === 'shapeless' ?
      'The same ingredients can match all four designs. Choose the exact design at a worktable.' :
      'Put a Workshop block directly above the furnace for a hearth oven. Swap them for a tall stove.';
    const url = data.projects['grand-workshop-hearthworks'].guide + '?hearth=' + file +
      (core ? '&core=' + core : '') + '#try-a-hearthworks-recipe';
    return {file, core, mode, risk, text:[safety, recipe].filter(Boolean).join(' '), url};
  }

  function hearthTip(data, ids, atelier = null) {
    const match = hearthMatch(data, ids, atelier);
    return match?.file ? match : null;
  }

  // The same game and loader can have both crafting-only and equippable Hearts.
  // Never infer the reward from the current plan when inspecting an older file.
  function cinderFile(data, ids) {
    const matches = [...new Set(ids)].filter(id => Object.hasOwn(data.cinder, id));
    return matches.length === 1 ? matches[0] : null;
  }

  function hudPurpose(data, ids) {
    const id = cinderFile(data, ids);
    const purpose = 'The optional HUD shows equipped Hearts on Cinder Tyrant Server Edition servers.';
    if (!id) return purpose;
    const mod = 'Cinder Tyrant #' + id;
    return purpose + ' ' + (data.cinder[id][0] === 'equip'
      ? mod + ' has its own Heart row. You can play that mod without the separate HUD.'
      : mod + ' uses Hearts for crafting only. Adding the HUD won’t let you equip them.');
  }

  function cinderStart(data, ids) {
    const id = cinderFile(data, ids);
    if (!id) return null;
    const [reward, spacing] = data.cinder[id];
    const equip = reward === 'equip';
    const output = {
      equip:'a netherite ingot', ingot:'a netherite ingot',
      enchanted:'an enchanted golden apple', apple:'a golden apple'
    }[reward];
    const arena = spacing === 'radius'
      ? 'Stay more than 64 blocks from any other Tyrant.'
      : 'The game checks a box around the site. Even a Tyrant 50 blocks east and 50 north can block the summon.';
    const craft = 'Combine one ' + (equip ? 'unequipped ' : '') + 'Cinder Heart with 4 gold ingots for ' + output + '.';
    return {
      id, equip,
      recipe:'Place 4 obsidian in the corners, 4 blaze powder along the edges and 1 diamond in the center.',
      use:'Clear a 3 × 3 × 3 space above a stone block. Switch off Peaceful and use the Sigil on top of the block. Each Survival summon costs one Sigil. ' + arena,
      dodge:'When three lines of flame appear, step outside the fan at close range. The flames mark the middle of each lane.',
      loot:equip
        ? 'Right-click once with a Heart in your main hand and your offhand empty. Holding Use can spend another Heart. Each adds 2 max HP up to the health limit. The first also halves fire damage. Your group also gets one Kiln Shard.'
        : 'In this version, Hearts are for crafting only. ' + craft + ' The boss drops no Shard.',
      shard:equip ? 'Tap Use to put out the flames. You spend one in Survival. The 20 seconds of Fire Resistance overlap any time left on your potion. The cooldown also lasts 20 seconds.' : '',
      timer:equip ? data.projects['cinder-tyrant'].guide + '#use-a-kiln-shard' : '',
      row:equip ? 'The row above the hotbar counts equipped Hearts. With 12 equipped, the first eight count once each and the ninth shows 4. Use the Survival or Adventure health bar to check damage and healing.' : '',
      trade:equip ? craft : '',
      map:equip ? data.projects['cinder-tyrant'].guide + '#dodge-map' : ''
    };
  }

  function identify(pins, expected, size, hash) {
    return expected.filter(n => pins[n]?.[0] === size && pins[n][1] === hash);
  }
  // Group by exact file ID first. Library and pack choices never imply a loader.
  function catalog(data) {
    const index = new Map(), pins = {...data.pins};
    for (const [pair, choices] of Object.entries(data.rows)) {
      for (const [key, id] of Object.entries(choices)) {
        const project = data.projects[key];
        if (!index.has(id)) index.set(id, {key, pairs: [], title: project.name, path: project.path});
        index.get(id).pairs.push(pair);
      }
    }
    for (const [id, file] of Object.entries(data.history)) {
      pins[id] = file.pin;
      index.set(+id, file);
    }
    for (const group of [data.libraries, data.extras]) {
      for (const [id, file] of Object.entries(group)) index.set(+id, {title: file.name, details: file.details});
    }
    const sizes = new Map();
    for (const [id, [size]] of Object.entries(pins)) {
      if (!sizes.has(size)) sizes.set(size, []);
      sizes.get(size).push(+id);
    }
    return {index, pins, sizes};
  }

  // Match exact file IDs within each game and loader. Never pick an edition
  // for the player when a profile contains two versions of the same mod.
  function compareCores(matrix, records) {
    const rows = [...new Map(records.map(row => [row.id, row])).values()];
    if (rows.some(row => row.kind === 'complete' || row.kind === 'unlabelled')) return [];
    const result = [];
    for (const add of rows) {
      if (!matrix[add.id]) continue;
      const same = rows.filter(r => r.target === add.target);
      const cores = same.filter(r => r.kind === 'core');
      if (cores.length !== 1 || same.filter(r => r.kind === add.kind).length !== 1) continue;
      const core = cores[0].id;
      result.push({module:add.id, core, accepted:matrix[add.id].includes(core)});
    }
    return result.sort((a, b) => a.module - b.module);
  }

  function workshopPairs(data, ids, index = catalog(data).index) {
    const records = [];
    for (const id of Array.from(ids, Number)) {
      const file = index.get(id);
      const kind = data.workshopPairs[id] ? file?.key : data.workshop[id]?.[0];
      if (kind && file?.pairs.length === 1) records.push({id, kind, target:file.pairs[0]});
    }
    return compareCores(data.workshopPairs, records);
  }

  function pairWarnings(data, ids, index) {
    return workshopPairs(data, ids, index).filter(p => !p.accepted).map(({module, core}) => {
      const {key, pairs:[target]} = index.get(module);
      const name = data.projects[key].name.replace(/^Grand Workshop: /, '');
      const [game, loader] = target.split('|');
      const current = data.rows[target];
      const text = name + ' #' + module + ' doesn’t accept Core #' + core + '.';
      const next = 'For ' + loader + ' ' + game + ', use ' + name + ' #' + current[key] +
        ' with Core #' + current['grand-workshop-core'] + '.';
      return {module, core, text, next, name};
    });
  }

  // Only warn for a reviewed pair on the same game patch. An old Snapshot 6
  // recipe is separate and applies even when Carry & Quarry is absent.
  function shulkerAdvice(data, ids) {
    const advice = data.shulkerAdvice;
    if (!advice) return [];
    const active = new Set(ids);
    const matches = [];
    if (Object.values(advice.versions).some(groups => groups.every(group => group.some(id => active.has(id))))) {
      matches.push({kind:'pair', title:'Carry & Quarry with IDEAS Workshop', message:advice.pair, key:'carry-quarry'});
    }
    if (active.has(9030711)) {
      matches.push({kind:'snapshot', title:'IDEAS Workshop · File #9030711', message:advice.snapshot, key:'ideas-workshop'});
    }
    return matches;
  }

  // A standalone HUD is a complete client choice. A shared HUD identifies two
  // possible patches, so never borrow the game selected in the planner menus.
  function rawHud(data, extras, found, apiIssues) {
    const clients = new Set(extras.filter(f => f.type === 'hud'));
    if (clients.size !== 1) return;
    const [hud] = clients;
    const [min, end] = data.exportLoaders[hud.id] || [];
    const conflicts = [], choices = [];
    const title = 'Cinder Heart HUD #' + hud.id;
    if (hud.loader === 'Fabric') {
      const covered = new Set(apiIssues.map(w => w.id));
      for (const id of found) {
        const games = data.libraryGames[id];
        if (covered.has(id) || data.libraries[id]?.project !== 306612 || !games?.length ||
            hud.games.some(game => games.includes(game))) continue;
        const text = data.libraries[id].name + ' (#' + id + ') does not support ' +
          title + ' on Minecraft ' + hud.games.join(' or ') + '.';
        conflicts.push({id, text});
      }
      for (const game of hud.games) {
        const pin = data.hudLibraries[hud.id]?.[game];
        if (data.libraries[pin]?.project !== 306612 || !data.libraryGames[pin]?.includes(game)) continue;
        const accepted = data.apiRules[hud.id]?.good || [pin];
        const present = accepted.find(n => found.has(n) && data.libraryGames[n]?.includes(game));
        choices.push({game, id:present || pin, present:!!present});
      }
    }
    const platforms = libraryPlatforms(data, found, hud.loader, conflicts, apiIssues);
    return {hud, title, min, end, conflicts, choices, platforms};
  }

  function review(data, index, ids) {
    const groups = new Map(), repeats = new Set(), mods = [];
    let oldEdition = false;
    for (const id of new Set(ids)) {
      const file = index.get(id);
      if (file.pairs) {
        mods.push(file);
        if (!file.key) oldEdition = true;
      }
      const group = file.key || data.libraries[id]?.project;
      if (!group) continue;
      if (groups.has(group)) {
        repeats.add(groups.get(group));
        repeats.add(id);
      }
      groups.set(group, id);
    }
    const targets = mods.length ? mods[0].pairs.filter(p => mods.every(f => f.pairs.includes(p))) : [];
    const choices = [...new Set(mods.map(f => f.key).filter(Boolean))];
    const overlap = choices.includes(complete) && choices.some(key => key === core || isAddon(key));
    const canPlan = !oldEdition && !overlap && !mods.some(f => repeats.has(groups.get(f.key)));
    return {targets, choices, repeats, oldEdition, overlap, canPlan, modCount: mods.length};
  }

  // Server releases never enter the client mod or dependency indexes.
  const editions = {
    c: ['Cinder Tyrant', 'cinder-tyrant-server-edition'],
    h: ['Heedless Horticulture', 'heedless-horticulture-server-edition'],
    u: ['Useful Stuff', 'useful-stuff-server-tools']
  };

  // Apply the same loader limits to an exported HUD and a suggested one.
  function profileHud(data, file, profile) {
    if (file.type !== 'hud' || file.historical || file.loader !== profile.loader ||
        !file.games.includes(profile.game)) return false;
    const [min, end] = data.exportLoaders[file.id] || [];
    return compareExport({name:file.loader, min, end, exact:min === end}, profile.loaderVersion) === 'within';
  }

  function serverOptions(data, files, profile) {
    const active = [...new Set(files)].filter(f => f.type !== 'hud' && f.type !== 'hud-art');
    const keys = Object.keys(editions).filter(k => active.some(f => f.keys.includes(k)));
    if (!keys.length || active.some(f => f.historical)) return [];
    for (const key of keys) {
      const art = active.filter(f => f.keys.includes(key) && f.type !== 'plugin');
      if (art.length > 1 || art.some(f => f.type === 'combined' && f.keys !== keys.join(''))) return [];
    }
    // A finished ZIP belongs to one game, even when the original artwork
    // spans multiple patches. Verify the source and the actual server engine.
    const local = active.find(f => f.local);
    const matches = data.serverFiles.routes.filter(r => keys.every(k => r.files[k]) && active.every(f => {
      if (f.type !== 'combined') return r.files[f.keys][f.type === 'plugin' ? 0 : 1] === f.id;
      if (f.game !== r.game) return false;
      if (!f.local) return true;
      if (!f.engines.includes(r.server === 'Bukkit' ? 'CraftBukkit' : r.server)) return false;
      const source = f.keys === 'c' ? data.serverFiles.items[r.files.c[1]] :
        data.serverFiles.combined.find(p => p.game === r.game && p.keys === f.keys);
      return source?.sha256 === f.source;
    }));
    // Keep incompatible and conflicting HUDs visible until we choose a route.
    // Dropping them here would silently add Fabric and its API to the checklist.
    const clients = [...new Set(files.filter(f => f.type === 'hud'))];
    // A server JAR can cover two patches with different client dependencies.
    // Keep every server match but open the export's patch first.
    if (profile) matches.sort((a, b) => Number(b.game === profile.game) - Number(a.game === profile.game));
    let suggested;
    if (profile && keys.includes('c') && !clients.length) {
      suggested = Object.values(data.serverFiles.items).find(f => profileHud(data, f, profile));
    }
    return matches.map(r => {
      const loader = r.server === 'Bukkit' ? 'CraftBukkit' : r.server;
      const query = new URLSearchParams({game:r.game, loader:r.server, plugins:keys.map(k => editions[k][1]).join(',')});
      if (keys.includes('c') && clients.length) {
        const [hud] = clients;
        const supported = clients.length === 1 && !hud.historical && hud.games.includes(r.game) &&
          (!profile || (r.game === profile.game && profileHud(data, hud, profile)));
        if (!supported) query.set('hud', 'choose');
        else if (hud.loader !== 'Fabric') query.set('hud', hud.loader);
      } else if (keys.includes('c') && profile) {
        if (!suggested || r.game !== profile.game) query.set('hud', 'none');
        else if (suggested.loader !== 'Fabric') query.set('hud', suggested.loader);
      }
      const ids = i => keys.map(k => r.files[k][i]).join(',');
      // A local export has no hosted ID. Do not preselect the original ZIP.
      const guide = new URLSearchParams(local ? {mc:r.game, loader} :
        {mc:r.game, loader, jars:ids(0), art:ids(1)});
      return {game:r.game, loader, path:'/server-plugins/?' + query + '#setup',
        check:'https://wiki.mcmods.esmp.app/mods/' + editions[keys[0]][1] + '/?' + guide + '#server-files'};
    });
  }

  function extraCatalog(data) {
    const sizes = new Map(), pins = {};
    for (const f of [...Object.values(data.serverFiles.items), ...data.serverFiles.combined, ...[data.hudArtwork].filter(Boolean)]) {
      if (!sizes.has(f.bytes)) sizes.set(f.bytes, new Map());
      sizes.get(f.bytes).set(f.sha256, f);
      if (f.id) pins[f.id] = [f.bytes, f.sha256];
    }
    // These are finished ZIPs recognized only by the local file checker.
    // The exported profile reader uses pins for hosted IDs and never sees them.
    for (const output of data.serverExports || []) {
      if (!sizes.has(output.bytes)) sizes.set(output.bytes, new Map());
      sizes.get(output.bytes).set(output.sha256, {...output, type:'combined', local:true});
    }
    return {sizes, pins};
  }

  // Hosted entries are declarations. Only a separate local hash check identifies bundled bytes.
  function readProfile(text) {
    const bad = () => { throw new Error('Choose a CurseForge client export with a valid manifest.json.'); };
    if (typeof text !== 'string' || text.length > 2097152) bad();
    let pack;
    try { pack = JSON.parse(text); } catch { bad(); }
    // JSON.parse takes the last of two equal keys. Reject ambiguous input, including escaped keys.
    const stack = [];
    // Reject rounded decimals before using JSON numbers as exact catalog identifiers.
    const integer = /\s*[1-9]\d*\s*(?=[,}])/y;
    for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"[\s]*:?|[{}\[\]]/g)) {
      const part = match[0];
      if (part === '{' || part === '[') {
        if (stack.length > 48) bad();
        stack.push(part === '{' ? new Set() : null);
      } else if (part === '}' || part === ']') stack.pop();
      else if (part.endsWith(':')) {
        const name = JSON.parse(part.slice(0,-1)), fields = stack.at(-1);
        if (!fields || fields.has(name)) bad();
        fields.add(name);
        if (name === 'projectID' || name === 'fileID' || name === 'manifestVersion') {
          integer.lastIndex = match.index + part.length;
          if (!integer.test(text)) bad();
        }
      }
    }
    const mc = pack?.minecraft;
    if (pack?.manifestType !== 'minecraftModpack' || pack.manifestVersion !== 1 ||
        typeof mc?.version !== 'string' || !mc.version || !Array.isArray(mc.modLoaders) ||
        !Array.isArray(pack.files)) bad();
    if (pack.files.length > 4096) throw new Error('Choose an export with at most 4,096 entries.');
    const primary = mc.modLoaders.filter(l => l?.primary === true);
    if (primary.length !== 1 || typeof primary[0].id !== 'string') {
      throw new Error('This export needs one primary mod loader. Check the Minecraft and loader settings in CurseForge.');
    }
    const valid = n => Number.isSafeInteger(n) && n > 0;
    for (const f of pack.files) {
      if (!valid(f?.fileID) || !valid(f.projectID) || typeof f.required !== 'boolean') bad();
    }
    return {game:normalizeGame(mc.version), loaderId:primary[0].id, files:pack.files};
  }

  // Historical dependencies come from the matching JAR and its nested
  // providers. The selected Core may impose its own Fabric API floor.
  function historicalNeeds(data, id, coreId) {
    const direct = data.historicalRequirements[id];
    if (!data.workshopPairs[id] || !coreId) return direct;
    const libraries = data.builds[coreId]?.required || data.historicalRequirements[coreId];
    return [coreId, ...libraries];
  }

  // Shared HUD files can use different Fabric API releases for each game patch.
  // Compare exact manifest entries after bundled files have been identified.
  // Never apply a replacement release's dependencies to an older mod.
  function exportDependencies(data, found, pair, index, unresolved, checkedPlan, apiIssues, hud, allowLinks, conflicts) {
    const warnings = [], missing = new Map();
    const recommended = new Map();
    const clients = found.filter(f => f.required && f.kind === 'mod' && index.get(f.id)?.pairs.includes(pair));
    const modules = clients.map(f => data.workshopPairs[f.id]).filter(Boolean);
    const fitsCore = id => modules.every(accepted => accepted.includes(id));
    // Respect an accepted Core marked optional. A different file could
    // require a different API. A required library or Core takes priority.
    const plannedCore = checkedPlan?.mods.find(m => m.key === core);
    const coreFits = n => fitsCore(n) && index.get(n)?.pairs.includes(pair);
    const optionalCores = new Set(found.filter(f => !f.required && f.kind === 'mod' &&
      index.get(f.id)?.key === core && coreFits(f.id)).map(f => f.id));
    const haveCore = plannedCore && (unresolved.has(data.ownerByFile[plannedCore.id]) ||
      clients.some(f => index.get(f.id)?.key === core));
    // Both current and older add-ons can use an optional earlier Core.
    // Prefer the checklist version when offered, independent of manifest order.
    const candidates = plannedCore && !haveCore && modules.length ?
      [plannedCore.id, ...modules[0]].filter(coreFits) : [];
    const offered = candidates.find(id => optionalCores.has(id));
    const earlierAddon = clients.some(f => data.history[f.id] && data.workshopPairs[f.id]);
    // Current collections don't force an API change just because the export
    // lists an older Core as optional. Explain that separate choice below.
    const otherApi = offered && !earlierAddon &&
      checkedPlan.libraries.find(id => data.apiRules[offered]?.bad.includes(id));
    const selectedCore = (otherApi ? null : offered) || candidates[0];
    if (checkedPlan) {
      const rules = clients.map(f => data.apiRules[f.id]).filter(Boolean);
      if (data.apiRules[selectedCore]) rules.push(data.apiRules[selectedCore]);
      for (const id of checkedPlan.libraries) {
        const project = data.libraries[id].project;
        const pick = [id, data.shared[pair]].find(n => data.libraries[n]?.project === project &&
          !rules.some(rule => rule.bad.includes(n) || rule.wrongProvider.includes(n) || rule.wrongLoader.includes(n)));
        if (pick) recommended.set(project, pick);
      }
      if (selectedCore) recommended.set(data.ownerByFile[selectedCore], selectedCore);
    }
    const active = new Set(unresolved), optional = new Map(), needed = new Map();
    for (const file of found) {
      // A language pack can have the same project ID as Workshop Core.
      if (file.kind === 'pack') continue;
      if (!file.required) {
        optional.set(file.id, file.project);
        continue;
      }
      active.add(file.project);
    }
    if (allowLinks && checkedPlan && !unresolved.size) {
      const existing = clients.map(file => file.id);
      if (hud) existing.push(hud.id);
      originalLibraries(data, conflicts, pair, existing, selectedCore, optional);
      if (otherApi) {
        const replacement = data.historicalRequirements[offered]?.find(id =>
          data.libraries[id]?.project === data.libraries[otherApi].project && data.apiRules[offered].good.includes(id));
        if (replacement) warnings.push({id:offered, text:'If you enable Core #' + offered +
          ' instead of Core #' + selectedCore + ', use Fabric API #' + replacement +
          ' in place of #' + otherApi + '. Keep only one Core and one Fabric API.'});
      }
    }
    // A suggested Core can require a newer API than the one in the ZIP.
    // Explain the condition without claiming an optional Core is installed.
    if (selectedCore && data.apiRules[selectedCore] && active.has(306612)) {
      const ids = found.filter(f => f.required).map(f => f.id);
      if (hud) ids.push(hud.id);
      for (const warning of apiConflicts(data, [...ids,selectedCore], pair, null, checkedPlan)) {
        if (!warning.mods?.includes(selectedCore) || apiIssues.some(w => w.id === warning.id && w.pick === warning.pick)) continue;
        const pick = warning.pick;
        // A missing provider from a different project already gets its own link below.
        const candidate = allowLinks && !warning.present && !optional.has(pick) &&
          data.libraries[pick]?.project === data.libraries[warning.id]?.project ? pick : undefined;
        const start = optional.has(selectedCore) ? 'If you enable Core #' : 'If you install Core #';
        warnings.push({id:warning.id, pick:candidate, text:start + selectedCore + ', check the library. ' +
          warning.text + (optional.has(pick) ? ' File #' + pick + ' is optional.' : '')});
      }
    }
    // Group the actual clients by dependency. A HUD can set a stricter
    // minimum than the boss mod, even when both use the same API project.
    function note(id, label, pick, choice) {
      if (choice) {
        if (!needed.has(choice)) needed.set(choice, []);
        needed.get(choice).push(label);
        return;
      }
      if (!pick || apiIssues.some(w => w.mods?.includes(id) && w.pick === pick)) return;
      if (!missing.has(pick)) missing.set(pick, {mods:[], incompatible:new Set()});
      const gap = missing.get(pick);
      gap.mods.push(label);
      for (const n of data.apiRules[id]?.bad || []) gap.incompatible.add(n);
      if (data.libraries[pick]?.project === 306612) {
        for (const n of data.apiRules[selectedCore]?.bad || []) gap.incompatible.add(n);
      }
    }
    for (const {id} of clients) {
      const build = data.builds[id];
      const earlier = checkedPlan && data.history[id];
      if (!build && !earlier) continue;
      const dependencies = earlier ? historicalNeeds(data, id, selectedCore) :
        build.core ? [build.core, ...build.required] : build.required;
      for (const dep of dependencies) {
        // Another required version may satisfy it, even if its ID is unknown.
        const project = data.libraries[dep]?.project ?? data.ownerByFile[dep];
        if (active.has(project)) continue;
        const via = earlier && selectedCore && data.workshopPairs[id] && data.libraries[dep] ? ' via Core #' + selectedCore : '';
        const label = index.get(id).title + ' #' + id + via;
        // For a fully inspected ZIP a second mod or HUD can raise the API floor.
        // Keep a declared optional Core only when all these collections accept it.
        const pick = recommended.get(project);
        const expected = pick || dep;
        note(id, label, pick, optional.has(expected) ? expected : null);
      }
    }
    // Keep the HUD out of the full mod checklist. Prefer its shared API
    // with other clients, or the exact patch's verified file on its own.
    if (hud?.loader === 'Fabric') {
      const {id, games} = hud;
      const [game, loader] = pair.split('|');
      const pin = data.hudLibraries?.[id]?.[game];
      const pick = recommended.get(306612) || pin;
      const rule = data.apiRules[id];
      if (loader === 'Fabric' && games.includes(game) && data.libraries[pin]?.project === 306612 &&
          (pick === pin || rule?.good.includes(pick)) && !active.has(306612)) {
        const choice = optional.has(pick) ? pick : !checkedPlan && rule?.good.find(n => optional.has(n));
        note(id, 'Cinder Heart HUD #' + id, pick, choice);
      }
    }
    for (const [dep, mods] of needed) {
      const name = data.libraries[dep]?.name || data.projects[core].name;
      warnings.push({id:dep, text:'The export marks ' + name + ' #' + dep +
        ' as optional. Check that a compatible release is enabled for ' + mods.join(', ') + '.'});
    }
    for (const [pick, {mods, incompatible}] of missing) {
      const project = data.libraries[pick]?.project ?? data.ownerByFile[pick];
      const alternatives = [...optional].filter(([, p]) => p === project);
      const notes = alternatives.map(([n]) => 'File #' + n + ' is optional' +
        (incompatible.has(n) ? ' and does not meet the API requirement.' :
          !data.libraries[pick] && !fitsCore(n) ? ' and does not work with every collection here.' : '.'));
      const text = 'The ZIP has no required or bundled copy of ' + index.get(pick).title + ' (#' + pick + '). ' +
        mods.join(', ') + (mods.length === 1 ? ' needs' : ' need') + ' a compatible release. ' + notes.join(' ');
      warnings.push({id:pick, pick:allowLinks ? pick : undefined, text:text.trim()});
    }
    return warnings;
  }

  function worldGuideLabel(pack) {
    if (pack.discoveryRoutes) return 'Check recipe unlocks and pack order';
    if (pack.trapRoutes) return 'Check trapped chest drops and setup';
    if (pack.glazingRoutes) return 'See the eight colors, slab recipes and setup';
    if (pack.paintedRoutes) return 'See panel and corner recipes and setup';
    if (pack.distinctRoutes) return 'See the new recipes and setup';
    if (pack.title === 'Limestone Cuts') return 'Compare cuts and crafting';
    if (pack.title === 'Glass Refining') return 'Compare crafting and smelting';
    if (pack.title === 'Seed Nursery') return 'See the plant recipes';
    if (pack.title === 'Workshop Nameplates') return 'Check file number and named blocks';
    if (pack.title === 'Workshop Offcuts') return 'Slab recipes and host setup';
    if (pack.title === 'Workshop Timber') return 'Worktable recipes and host setup';
    if (pack.title === 'Mineral Packing') return 'Pack Salt and Limestone Powder';
    if (pack.title === 'Quarry Recovery') return 'Unpack steel and slag';
    if (pack.title === 'Rope Ladder Fix') return 'Compare ladders and bows';
    if (pack.project === 1699926 && pack.title === 'Cinnabar Dagger') return 'Dagger recipe and host setup';
    if (pack.project === 1699926 && pack.title === 'Pyrite Armor') return 'Armor recipes and host setup';
    if (pack.project === 1699926 && pack.title === 'Gem Smithing') return 'Gem colors and host setup';
    if (pack.project === 1821831) return 'How to unlock the Magnet recipe';
    if (pack.project === 1821928 && pack.title === 'Prickly Iron Mining') return 'How to recover painted iron';
    if (pack.project === 1821928) return 'How to recover the candle';
    if (pack.project === 1699926 && pack.title === 'Vesperwood Shelves') return 'Bookshelf layouts and host setup';
    if (pack.project === 1699926) return 'Storage block guide';
    return pack.project === 1762839 ? 'Advancement and setup' : 'Setup and recipes';
  }
  function worldMod(pack) {
    if (pack.project === 1821831) return 'Useful Stuff: Survival Tools';
    if (pack.project === 1821928) return 'Heedless Horticulture';
    if (pack.project === 1699926) return 'More Ores More Fun';
    if (pack.project === 1699936) return 'IDEAS Workshop';
    if (pack.project === 1762839) return 'Cinder Tyrant';
    if (pack.project === 1700328) return 'standalone Signalworks';
    if (pack.timberRoutes || pack.offcutsRoutes) return 'Grand Workshop';
    return pack.project === 1700306 ? 'Grand Workshop Complete' : 'Carry & Quarry';
  }
  function worldName(pack) {
    return pack.title;
  }
  const worldsConflict = 'Use Lamp Plans with standalone Signalworks and Core, or Workshop Blueprints with Complete. Do not mix the two ZIPs.';
  const needsLampCore = 'Lamp Plans requires standalone Signalworks and one compatible Core. Check both file IDs.';
  function lampPair(data, pack, ids) {
    const mods = pack.companions.filter(id => ids.has(id));
    const bases = [...ids].filter(id => data.workshop[id]?.[0] === 'core');
    if (mods.length !== 1 || bases.length !== 1 || !data.workshopPairs[mods[0]]?.includes(bases[0])) return null;
    if ([...ids].some(id => data.workshop[id]?.[0] === 'complete')) return null;
    return {mod:mods[0], core:bases[0]};
  }
  function analyzeProfile(text, data, scan = null) {
    const {game, loaderId, files} = readProfile(text);
    const loader = data.platforms.find(name => {
      const prefix = name.toLowerCase().replaceAll(' ', '-') + '-';
      return loaderId.startsWith(prefix) && /^\d[a-zA-Z0-9._+-]{0,62}$/.test(loaderId.slice(prefix.length));
    });
    const version = loader && loaderId.slice(loader.length + 1);
    const loaderVersion = knownLoaderVersion(version, loader) ? version : null;
    const pair = game + '|' + loader;
    const issues = new Set(), duplicates = new Set(), found = [], seen = new Set();
    const projects = new Set(Object.values(data.ownerByFile));
    const unresolved = new Set();
    // Preserve the difference between an exported file ID and a verified local JAR.
    const extra = new Map(), separate = {...data.serverFiles.items,...data.dataPacks};
    if (data.hudArtwork) separate[data.hudArtwork.id] = data.hudArtwork;
    // Unknown files from a known project can change the dependency choice.
    // An unrelated project must not hide a known mod's original API requirement.
    const related = new Set(projects);
    for (const library of Object.values(data.libraries)) related.add(library.project);
    for (const file of Object.values(separate)) related.add(file.project);
    function remember(file) {
      if (!extra.has(file.id)) extra.set(file.id, {file, bundled:0});
      return extra.get(file.id);
    }
    let outside = 0;
    if (!loader || !Object.hasOwn(data.rows, pair)) {
      issues.add('There’s no checklist for this Minecraft and loader combination. Use the version finder to compare other setups.');
    }
    for (const {fileID:id, projectID:project, required} of files) {
      const owner = data.ownerByFile[id] ?? data.libraries[id]?.project ?? separate[id]?.project;
      if (owner !== project) {
        if (owner !== undefined) issues.add('A file ID belongs to another project. Check the original export.');
        else if (required && projects.has(project)) issues.add('A required project has an unrecognized file. Review its release before choosing a replacement.');
        if (required && (owner !== undefined || related.has(project))) unresolved.add(project);
        outside++;
        continue;
      }
      if (seen.has(id)) {
        // A duplicate optional entry must not hide a required copy.
        if (required) {
          if (separate[id]) remember(separate[id]).required = true;
          else found.find(f => f.id === id).required = true;
        }
        duplicates.add('A file appears twice. Check for duplicate entries in the export.');
        continue;
      }
      seen.add(id);
      if (separate[id]) {
        remember(separate[id]).required = required;
        continue;
      }
      const kind = data.libraries[id] ? 'library' : data.extras[id] ? 'pack' : 'mod';
      found.push({id, project, required, kind});
    }
    // A mod copied into the ZIP is present even when its manifest entry is optional.
    // Keep the original declarations separate for Atelier identification.
    const bundled = new Set(), inactive = new Map();
    let unknown = 0;
    for (const {id, nameIssue} of scan?.included || []) {
      // A digest identifies a file, but cannot tell us whether the loader
      // will find it. Never promote an optional row on this evidence alone.
      if (nameIssue && (separate[id] || data.libraries[id] || data.ownerByFile[id]) &&
          !data.extras[id] && (!separate[id] || separate[id].type === 'hud')) {
        const flags = inactive.get(id) || new Set();
        if (nameIssue !== 'suffix') flags.add('hidden');
        if (nameIssue !== 'hidden') flags.add('suffix');
        inactive.set(id, flags);
        continue;
      }
      if (separate[id]) {
        const record = remember(separate[id]);
        record.bundled++;
        if (record.bundled > 1 || record.required === true) {
          duplicates.add(record.file.type === 'world' ? 'Keep one matching world data pack.' :
            'A server file or HUD appears more than once. Check for duplicate copies.');
        }
        continue;
      }
      const library = data.libraries[id];
      const project = library?.project ?? data.ownerByFile[id];
      if (!project) {
        unknown++;
        continue;
      }
      if (data.extras[id]) {
        issues.add('Resource pack #' + id + ' is in mods. Restore its .zip extension and move it to resourcepacks.');
      }
      if (bundled.has(id)) {
        duplicates.add('The ZIP contains multiple copies of the same JAR. Keep one copy in the mods folder.');
        continue;
      }
      bundled.add(id);
      if (seen.has(id)) {
        const row = found.find(f => f.id === id);
        duplicates.add(row.required
          ? 'The same JAR is in the manifest and the ZIP. Check for duplicate copies before launching.'
          : 'An optional entry is already bundled in the ZIP. Check the mods folder before enabling it.');
        row.required = true;
        row.both = true;
      } else {
        found.push({id, project, required:true, kind:library ? 'library' : data.extras[id] ? 'pack' : 'mod'});
      }
    }
    if (found.some(f => f.required && f.kind === 'library' && unresolved.has(f.project))) {
      issues.add('Another required file belongs to the same library project. Check its version before combining these JARs.');
    }
    const ids = found.filter(f => f.required).map(f => f.id);
    const {index} = catalog(data);
    const worlds = [...extra.values()].filter(r => r.file.type === 'world' && (r.required || r.bundled));
    const worldProjects = new Set(), families = new Set();
    for (const {file, bundled} of worlds) {
      if (families.has(worldName(file))) issues.add('Keep only one ' + worldName(file) + ' data pack for this world.');
      families.add(worldName(file));
      if (!file.offcutsRoutes && !file.timberRoutes && !file.nameplateRoutes) worldProjects.add(file.project);
      if (worldProjects.has(1700306) && worldProjects.has(1700328)) issues.add(worldsConflict);
      if (file.project === 1700328 && !lampPair(data,file,new Set(ids))) issues.add(needsLampCore);
      if (bundled) issues.add('Data pack #' + file.id + ' is in mods. Only the world host puts the original ZIP in the world’s datapacks/ folder.');
      if (!file.companions.some(n => ids.includes(n)) || !file.platforms.some(([g,l]) => g === game && l === loader)) {
        issues.add('Data pack #' + file.id + ' needs a matching ' + worldMod(file) + ' release. Check the Minecraft version and loader.');
      }
    }
    const reviewed = review(data, index, ids);
    const {choices, modCount, targets, oldEdition, overlap, repeats} = reviewed;
    if (oldEdition) issues.add('An early Grand Workshop file predates Core and Complete. Choose an edition manually before moving a world.');
    if (overlap) issues.add('Complete already includes Core and the collections. Choose Complete alone or Core with individual collections.');
    if (repeats.size) issues.add('This export requires multiple releases of the same mod or library. Check the duplicate versions first.');
    if (!modCount) issues.add(extra.size && !worlds.length ? 'Server files and HUDs stay separate from the mod checklist. No required mods from this catalog were found.' :
      'No required mods from this catalog were found. Optional entries and libraries don’t select mods.');
    else if (!targets.includes(pair) && loader && Object.hasOwn(data.rows, pair)) {
      issues.add('At least one required release lists a different Minecraft version or loader. Check the file links below.');
    }
    const huds = [...extra.values()].filter(r => r.file.type === 'hud' && (r.required || r.bundled));
    const target = {game, loader, loaderVersion};
    const api = huds.length === 1 && profileHud(data, huds[0].file, target)
      ? hudApi(data, pair, [huds[0].file]) : undefined;
    // Exact copies have already been merged. They block checklist links, but
    // unlike conflicting versions they leave the actual dependencies known.
    const candidate = issues.size ? null : resolve(data, pair, choices, api);
    if (candidate && !candidate.mods) issues.add('The current releases need different dependencies. Review them separately.');
    const plan = duplicates.size ? null : candidate;
    const clean = !scan || (!scan.zip || scan.inspected) && !scan.included.length && !scan.skipped;
    const atelier = clean && data.atelier.find(a => a.pair === pair && a.loaderId === loaderId &&
      a.files.length === files.length && a.files.length === ids.length && a.files.every(id => seen.has(id)));
    // Separate the exported IDs from the proposed current replacements.
    const mismatches = pairWarnings(data, ids, index);
    const conflicts = libraryConflicts(data, ids, game, plan);
    const packs = packWarnings(data, ids, game, index);
    const clientIds = ids.concat(huds.map(r => r.file.id));
    const apiIssues = apiConflicts(data, clientIds, pair, loaderVersion, plan);
    // A manifest alone or an unchecked JAR cannot rule out a bundled dependency.
    const checkedZip = scan?.zip && scan.inspected && !scan.skipped && !unknown;
    const checkedPlan = checkedZip && candidate?.mods ? candidate : null;
    const hud = checkedZip && (!modCount || checkedPlan) && huds.length === 1 ? huds[0].file : null;
    // A standalone HUD has no full-mod checklist. Its replacement library
    // belongs to the exact patch of the inspected archive, even for a HUD
    // whose own JAR covers two different Minecraft versions.
    if (!modCount && hud?.loader === 'Fabric' && loader === hud.loader && hud.games.includes(game) &&
        !unresolved.size && !duplicates.size && !repeats.size) {
      const pin = data.hudLibraries[hud.id]?.[game];
      if (data.libraries[pin]?.project === 306612 && data.libraryGames[pin]?.includes(game)) {
        for (const warning of conflicts) {
          if (data.libraries[warning.id].project !== 306612 || apiIssues.some(w => w.id === warning.id && w.pick)) continue;
          warning.pick = pin;
          warning.hud = hud.id;
          warning.present = ids.includes(pin);
        }
      }
    }
    const dependencyIssues = exportDependencies(data, found, pair, index, unresolved, checkedPlan, apiIssues, hud, !duplicates.size, conflicts);
    // Declared required files can still state their own API minimum when a
    // partial scan cannot establish which optional Core was enabled.
    if (!checkedPlan && plan?.mods && !unresolved.size) {
      const explicit = new Map(found.filter(f => !f.required).map(f => [f.id, f.project]));
      originalLibraries(data, conflicts, pair, clientIds, null, explicit);
    }
    // Pre-edition Workshop has no automatic upgrade path. Its actual API
    // requirement is still known when every entry in this ZIP was inspected.
    if (checkedZip && oldEdition && !unresolved.size && !duplicates.size && !repeats.size &&
        !found.some(f => f.required && f.project === 306612)) {
      for (const f of found) {
        const old = data.history[f.id];
        if (!f.required || !old || old.key || !old.pairs.includes(pair)) continue;
        const rule = data.apiRules[f.id];
        const available = found.find(o => !o.required && rule.good.includes(o.id));
        const text = available ? 'Enable Fabric API #' + available.id + ' if you keep this release.' :
          'No required or bundled Fabric API was found. Check the original release before moving a world.';
        dependencyIssues.push({id:f.id, text:'Grand Workshop #' + f.id + ' requires Fabric API ' +
          rule.requires.replace(/^>=/, '') + ' or later. ' + text});
      }
    }
    const issuesForNames = new Set();
    for (const warning of dependencyIssues) {
      if (inactive.has(warning.id)) warning.text = warning.text.replace('or bundled copy', 'or usable bundled copy');
    }
    for (const [id, flags] of inactive) {
      const title = index.get(id)?.title || 'client HUD';
      const reasons = [];
      if (flags.has('hidden')) reasons.push('a hidden file');
      if (flags.has('suffix')) reasons.push('an extension other than lowercase .jar');
      const other = ids.includes(id) || huds.some(h => h.file.id === id);
      issuesForNames.add('File #' + id + ' matches ' + title + ' by SHA-256. The checker ignored ' +
        reasons.join(' and ') + ' in the ZIP. ' + (other
          ? 'Keep just the active copy. Remove the extra file before launching.'
          : 'If you need this file, keep one visible copy with no leading dot and a lowercase .jar extension.'));
    }
    dependencyIssues.push(...libraryPlatforms(data, ids, loader, conflicts, apiIssues));
    const fileLoaders = exportLoaders(data, clientIds, pair, loaderVersion, index);
    const loaderIssues = fileLoaders.filter(c => c.text);
    return {game, loader, loaderVersion, pair, found, outside, mismatches, conflicts, packs, apiIssues, fileLoaders, dependencyIssues,
      issues:[...duplicates, ...issues, ...issuesForNames, ...dependencyIssues.concat(mismatches, conflicts, packs, apiIssues, loaderIssues).map(w => w.text)], choices, plan:issues.size ? null : plan,
      bundled, unknown, extra:[...extra.values()], atelier:atelier?.id ?? null};
  }

  async function checkFile(file, pins, candidates, current) {
    const additional = other.sizes.get(file.size);
    if (!additional && !candidates?.length) return {matches:[]};
    const bytes = await file.arrayBuffer();
    if (!current()) return {matches:[]};
    const digest = new Uint8Array(await window.crypto.subtle.digest('SHA-256',bytes));
    const hex = Array.from(digest,byte => byte.toString(16).padStart(2,'0')).join('');
    return {matches:identify(pins,candidates || [],file.size,hex), extra:additional?.get(hex)};
  }
  if (typeof document === 'undefined') {
    module.exports = {shulkerAdvice, extraCatalog, serverOptions, serverPlan, workshopPairs, resolve, identify, catalog, review, findSetups, includedChoice, alternatives, analyzeProfile, requirements, compareExport, libraryWarnings, libraryConflicts, libraryPlatforms, rawHud, packWarnings, apiConflicts, workshopTips, recyclingTip, hearthTip, cultivationTip, porterTip, signalworksTip, passagewaysTip, cinderStart};
    return;
  }
  const $ = id => document.getElementById(id);
  const data = JSON.parse($('plan-data').textContent);
  const projects = data.projects;
  const keys = Object.keys(projects);
  const query = new URLSearchParams(location.search);
  const game = $('game'), loader = $('loader');
  const host = $('host');
  // A repeated field can describe a different setup. Keep it unresolved until
  // the recipient chooses. Only catalog values can appear in the repair buttons.
  const pending = new Set();
  for (const [field, values] of [['game', data.games], ['loader', data.platforms], ['side', ['player','server']]]) {
    const all = query.getAll(field);
    if (all.length && (all.length !== 1 || !values.includes(field === 'game' ? normalizeGame(all[0]) : all[0]))) pending.add(field);
  }
  host.checked = !pending.has('side') && query.get('side') === 'server';
  $('player').checked = !pending.has('side') && !host.checked;
  const lists = query.getAll('mods');
  const known = key => Object.hasOwn(projects,key);
  const raw = lists.length === 1 ? lists[0].split(',') : [];
  if (lists.length > 1) pending.add('mods');
  if (raw.some(key => !known(key))) pending.add('unknown');
  const selected = new Set(raw.filter(known));
  let invalid = pending.size > 0;
  let preferredApi, porterStyle='case';
  const plans = Object.entries(data.rows);
  const pair = () => game.value + '|' + loader.value;
  const message = (parent, text) => node(parent, 'p', text);
  let expected = [], lines = [], revision = 0;
  function node(parent, tag, text, cls) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    parent.append(el);
    return el;
  }
  function link(parent, text, href, cls) {
    const a = node(parent, 'a', text, cls);
    a.href = href;
    return a;
  }
  function button(parent, text, act) {
    const b = node(parent, 'button', text, 'plain');
    b.type = 'button';
    b.addEventListener('click', () => { act(); render(true); $('downloads').focus({preventScroll: true}); });
    return b;
  }
  function setup() {
    const v = pending.has('game') ? '?' : normalizeGame(query.get('game') || '');
    const l = pending.has('loader') ? '?' : query.get('loader') || '';
    const eligible = ([name, options]) => {
      const [version, platform] = name.split('|');
      return (!v || v === version) && (!l || l === platform) && [...selected].every(k => options[k]);
    };
    const preferred = ['1.21.1|Fabric', data.rows['1.21.1|Fabric']];
    const choice = (preferred[1] && eligible(preferred) ? preferred : plans.find(eligible))?.[0]?.split('|');
    for (const [control, names, current, other] of [[game, data.games, v, choice?.[0]], [loader, data.platforms, l, choice?.[1]]]) {
      control.add(new Option('Choose ' + (control === game ? 'version' : 'loader'), ''));
      for (const name of names) control.add(new Option(name,name));
      control.value = current === '?' ? '' : current || other || '';
    }
    if (query.has('kit')) {
      const match=resolve(data,pair(),selected);
      if (query.getAll('kit').length===1 && query.get('kit')==='toolbox' && v && l && !host.checked &&
          match.mods?.some(m=>data.builds[m.id].porterAlternative)) porterStyle='toolbox';
      else pending.add('kit');
    }
    if (query.has('shapes')) {
      const ids=query.getAll('shapes');
      const match=data.rows[pair()]?.['carry-quarry'];
      if (ids.length!==1 || !selected.has('carry-quarry') || !match || String(match)!==ids[0] ||
          !v || !l || host.checked) pending.add('shapes');
    }
    if (query.has('api')) {
      const values = query.getAll('api');
      const id = values.length === 1 && /^[1-9]\d{0,9}$/.test(values[0]) ? Number(values[0]) : 0;
      const plan = resolve(data, pair(), selected, id);
      if (!invalid && data.libraries[id]?.project === 306612 && plan.libraries?.includes(id)) {
        preferredApi = plan.preferredApi;
      } else pending.add('api');
    }
    invalid = pending.size > 0;
  }

  function reviewLink(notice, result) {
    const field = pending.values().next().value;
    notice.dataset.reviewField = field;
    const offer = (label, apply) => button(notice, label, () => {
      if (!pending.has(field)) return;
      apply();
      pending.delete(field);
    });
    if (field === 'game' || field === 'loader') {
      const version = field === 'game';
      const control = version ? game : loader;
      const values = new Set(query.getAll(field).map(v => version ? normalizeGame(v) : v));
      node(notice, 'h3', version ? 'Which Minecraft version?' : 'Which mod loader?');
      message(notice, 'This link needs a single ' + (version ? 'game version' : 'loader') + '. Choose one before downloading.');
      for (const value of (version ? data.games : data.platforms)) {
        if (values.has(value)) offer('Use ' + value, () => {control.value = value;});
      }
      link(notice, version ? 'Choose from all versions' : 'Choose from all loaders', '#' + field);
    } else if (field === 'side') {
      node(notice, 'h3', 'Where will you install these files?');
      message(notice, 'The link has no clear install location. A dedicated server can need fewer files than a player.');
      offer('Player', () => {$('player').checked = true;});
      offer('Dedicated server', () => {host.checked = true;});
    } else if (field === 'mods') {
      node(notice, 'h3', 'Which mod list should open?');
      message(notice, 'This link contains several lists. Choose one complete list or keep your own selection.');
      const shown = new Set();
      for (const list of lists) {
        const parts = list.split(',');
        if (!parts.every(known)) continue;
        const group = keys.filter(k => parts.includes(k));
        if (shown.has(group.join(','))) continue;
        shown.add(group.join(','));
        offer('Use ' + group.map(k => projects[k].name).join(' + '), () => {
          selected.clear();
          for (const key of group) selected.add(key);
        });
        if (shown.size === 6) break;
      }
      offer('Keep my selection', () => {});
    } else if (field === 'kit') {
      node(notice,'h3','Check the Porter kit artwork');
      message(notice,'This version, loader and edition do not match the requested Toolbox.');
      offer('Use the available artwork',()=>{porterStyle='case';});
    } else if (field === 'shapes') {
      node(notice,'h3','Check the Carry & Quarry file');
      message(notice,'This Material Shapes link does not match the selected game, loader or client file.');
      offer('Use my selected version and loader',()=>{});
    } else if (field === 'api') {
      node(notice, 'h3', 'Check the Fabric API file');
      message(notice, 'This link does not identify one verified API for the selected setup. Check any Cinder Heart HUD separately.');
      const standard = result.libraries?.find(id => data.libraries[id].project === 306612);
      const shared = data.shared[pair()];
      if (standard && shared !== standard && resolve(data, pair(), selected, shared).preferredApi) {
        offer('Use Fabric API #' + shared + ' for the HUD', () => {preferredApi = shared;});
      }
      offer(standard ? 'Use the mod checklist’s API #' + standard : 'Continue without the API request', () => {preferredApi = undefined;});
    } else {
      node(notice,'h3','An item in this link is unavailable');
      message(notice,'Check the remaining choices before downloading.');
      offer('Keep recognized choices', () => {});
    }
  }
  const draft = new Set();
  const findLoader = $('find-loader'), findTarget = $('find-target');
  let matches = [], editing = false;

  function editDraft() {
    editing = draft.size !== selected.size || [...draft].some(k => !selected.has(k));
    updateFinder();
  }
  function restoreDraft() {
    editing = false;
    draft.clear();
    for (const k of selected) draft.add(k);
    findLoader.value = '';
    findTarget.value = pair();
    updateFinder(true);
  }
  function openFinder() {
    restoreDraft();
    $('find').open = true;
    $('find').querySelector('summary').focus();
    $('find').scrollIntoView?.({block:'start'});
  }
  function includedNote(choice) {
    const names = choice.addons.map(key => projects[key].name.replace(/^Grand Workshop:? /,''));
    return 'Grand Workshop Complete bundles all 19 collections, including ' +
      new Intl.ListFormat('en').format(names) + '. One file replaces Core and the separate Workshop add-ons.';
  }
  function useComplete(list, choice) {
    list.clear();
    for (const key of choice.next) list.add(key);
  }
  function includedPreview(preferCurrent) {
    const section = $('find-included');
    const previous = preferCurrent ? '' : $('find-included-target')?.value;
    section.replaceChildren();
    section.hidden = true;
    if (invalid || draft.has(complete) || ![...draft].some(isAddon)) return;
    const choices = plans.filter(([target]) => !findLoader.value || target.split('|')[1] === findLoader.value)
      .map(([target]) => includedChoice(data, target, draft)).filter(Boolean);
    if (!choices.length) return;
    section.hidden = false;
    node(section,'summary','More versions with Grand Workshop Complete');
    message(section,includedNote(choices[0]));
    const label = node(section,'label','Other setups with Complete');
    const menu = node(label,'select');
    menu.id = 'find-included-target';
    menu.autocomplete = 'off';
    for (const {target} of choices) menu.add(new Option(target.replace('|',' · '),target));
    for (const want of [previous,pair()]) {
      if (choices.some(c => c.target === want)) {menu.value = want;break;}
    }
    const preview = node(section,'button','Preview Complete','plain');
    preview.id = 'find-included-preview';
    preview.type = 'button';
    preview.addEventListener('click',() => {
      const choice = choices.find(c => c.target === menu.value);
      if (!choice || !section.contains(preview)) return;
      useComplete(draft,choice);
      editDraft();
      findTarget.value = choice.target;
      previewMatch();
      findTarget.focus();
    });
  }
  function setupFinder() {
    const included = document.createElement('details');
    included.id = 'find-included';
    included.className = 'find-limit';
    $('find-options').after(included);
    const main = keys.filter(k => !k.startsWith('grand-workshop-'));
    const workshop = [complete,core,...keys.filter(isAddon)];
    for (const [title,group] of [['Mods',main],['Grand Workshop',workshop]]) {
      const field = node($('find-choices'),'fieldset');
      node(field,'legend',title);
      for (const k of group) {
        const label = node(field,'label');
        const input = node(label,'input');
        input.type = 'checkbox';
        input.value = k;
        input.autocomplete = 'off';
        input.setAttribute('aria-label',projects[k].name);
        const short = projects[k].name.replace(/^Grand Workshop:? /,'');
        node(label,'span',short);
        input.addEventListener('change',() => {
          if (input.checked) draft.add(k);
          else draft.delete(k);
          editDraft();
        });
      }
    }
    $('find-clear').addEventListener('click',() => {
      draft.clear();
      editDraft();
      $('find-choices').querySelector('input').focus();
    });
    $('find-restore').addEventListener('click',() => {
      restoreDraft();
      $('find-choices').querySelector('input').focus();
    });
    findLoader.addEventListener('change',() => updateTargets());
    findTarget.addEventListener('change',previewMatch);
    $('find-apply').addEventListener('click',() => {
      const match = chosenMatch();
      if (!match || invalid) return;
      selected.clear();
      for (const k of keys) if (draft.has(k)) selected.add(k);
      [game.value,loader.value] = match.target.split('|');
      editing = false;
      $('find').open = false;
      render(true);
      $('downloads').focus();
    });
  }
  function updateFinder(preferCurrent = false) {
    for (const input of $('find-choices').querySelectorAll('input')) input.checked = draft.has(input.value);
    const status = $('find-status'), fixes = $('find-fixes');
    fixes.replaceChildren();
    $('find-clear').disabled = !draft.size;
    $('find-restore').disabled = !editing;
    matches = invalid ? [] : findSetups(data,draft);
    const previous = preferCurrent ? '' : findLoader.value;
    findLoader.replaceChildren(new Option('All loaders ('+matches.length+')',''));
    for (const l of data.platforms) {
      const count = matches.filter(m => m.target.split('|')[1] === l).length;
      if (count) findLoader.add(new Option(l+' ('+count+')',l));
    }
    if (previous && [...findLoader.options].some(o => o.value === previous)) findLoader.value = previous;
    if (invalid) {
      status.textContent = pending.has('unknown') ? 'This link includes an unknown item.' : 'Review the shared link before finding a version.';
      link(fixes,'Review your download choices','#downloads');
    } else if (!draft.size) {
      status.textContent = 'Pick a mod to see matching versions and loaders.';
    } else if (!matches.length) {
      const overlap = draft.has(complete) && [...draft].some(k => k === core || isAddon(k));
      status.textContent = overlap ? 'Choose one Workshop edition.' : 'No setup has all these files.';
      message(fixes,overlap ? 'Complete includes Core and every Workshop collection.' : 'Try a smaller set. These changes apply to your picks here only.');
      for (const fix of alternatives(data,draft)) {
        const title = fix.title || 'Remove '+fix.remove.map(k => projects[k].name).join(' + ');
        const action = node(fixes,'button',title,'plain');
        action.type = 'button';
        action.addEventListener('click',() => {
          for (const key of fix.remove) draft.delete(key);
          editDraft();
          (matches.length ? findTarget : $('find-choices').querySelector('input')).focus();
        });
      }
    } else {
      status.textContent = matches.length+' '+(matches.length === 1 ? 'setup' : 'setups')+' for '+draft.size+(draft.size === 1 ? ' choice' : ' choices');
    }
    $('find-options').hidden = !matches.length;
    updateTargets(preferCurrent);
  }
  function updateTargets(preferCurrent = false) {
    includedPreview(preferCurrent);
    const previous = preferCurrent ? pair() : findTarget.value;
    const plans = matches.filter(m => !findLoader.value || m.target.split('|')[1] === findLoader.value);
    findTarget.replaceChildren();
    for (const {target} of plans) {
      const [version,platform] = target.split('|');
      findTarget.add(new Option(version+' · '+platform,target));
    }
    for (const want of [previous,pair()]) {
      if (plans.some(m => m.target === want)) {findTarget.value = want;break;}
    }
    previewMatch();
  }
  function chosenMatch() {
    return matches.find(m => m.target === findTarget.value && (!findLoader.value || m.target.split('|')[1] === findLoader.value));
  }
  function previewMatch() {
    const action = $('find-apply'), files = $('find-files'), change = $('find-change');
    for (const old of $('find-options').querySelectorAll('[data-find-dyes]')) old.remove();
    const match = chosenMatch();
    action.disabled = !match;
    action.textContent = 'Use this setup';
    files.textContent = change.textContent = $('find-runtime').textContent = '';
    if (!match) return;
    const preview = host.checked ? serverPlan(data, match.result) : match.result;
    const {mods,libraries,optional,autoCore,unified} = preview;
    const total = mods.length + libraries.length;
    const [version,platform] = match.target.split('|');
    const beta = mods.some(m => data.builds[m.id].hint.includes('Beta'));
    const notes = [total+(total === 1 ? ' required file' : ' required files')+(optional.length ? ', '+optional.length+' optional' : '')+'.'];
    if (autoCore) notes.push('Includes Workshop Core.');
    if (unified) notes.push('One shared Fabric API file.');
    if (beta) notes.push('Includes a beta.');
    if (host.checked) notes.unshift('Dedicated server ·');
    files.textContent = total ? notes.join(' ') : 'Player only. No server downloads needed.';
    $('find-runtime').textContent = requirements(data, match.target, preview)?.text || '';
    const replaced = [...selected].filter(k => draft.has(complete) && (k === core || isAddon(k)));
    const removed = [...selected].filter(k => !draft.has(k) && !(k === core && autoCore) && !replaced.includes(k));
    if (replaced.length) change.textContent = 'Complete includes '+new Intl.ListFormat('en').format(
      replaced.map(k => projects[k].name.replace(/^Grand Workshop:? /,'')))+'. You can leave out the separate files.';
    if (removed.length) change.textContent += (replaced.length ? ' ' : '') +
      'This would remove '+removed.map(k => projects[k].name).join(' + ')+' from your plan.';
    // The setup finder previews a draft. Its version can differ from the
    // current checklist, so resolve warnings against the preview's own IDs.
    for (const info of shulkerAdvice(data, mods.map(mod => mod.id))) {
      const row = document.createElement('p');
      row.className = 'warning';
      row.dataset.findDyes = info.kind;
      row.setAttribute('role','status');
      node(row, 'strong', info.title + ' · ');
      row.append(info.message + ' ');
      const query = new URLSearchParams({mc:version,loader:platform});
      link(row, 'Dye guide', projects[info.key].guide + '?' + query + '#shulker-boxes-and-dyes');
      action.before(row);
    }
    action.textContent = 'Use '+platform+' '+version;
  }
  function planURL() {
    const url = new URL('/install/', location.origin);
    if (game.value) url.searchParams.set('game',game.value);
    if (loader.value) url.searchParams.set('loader',loader.value);
    const chosen = keys.filter(k => selected.has(k));
    if (chosen.length) url.searchParams.set('mods',chosen.join(','));
    if (chosen.length && preferredApi && preferredApi === data.shared[pair()]) url.searchParams.set('api', preferredApi);
    if (!host.checked && porterStyle==='toolbox' && chosen.some(k=>data.builds[data.rows[pair()]?.[k]]?.porterAlternative)) url.searchParams.set('kit','toolbox');
    if (host.checked) url.searchParams.set('side','server');
    return url;
  }
  function choices() {
    const host = $('options'), options = data.rows[pair()] || {};
    const list = keys.filter(k => options[k]);
    const singles = list.filter(k => !k.startsWith('grand-workshop-'));
    const editions = list.filter(k => k === core || k === complete);
    const addons = list.filter(isAddon);
    host.replaceChildren();
    function pick(key) {
      const project = projects[key], file = data.builds[options[key]];
      const label = node(host,'label','','pick');
      const img = node(label,'img');
      img.alt = '';
      img.src = project.art;
      img.width = img.height = 56;
      const copy = node(label,'span');
      const title = node(copy,'strong',project.name);
      if (file.hint.includes('Beta')) node(title,'span','Beta','beta');
      const hint = key === core && !addons.length ? 'Five worktables and the base set of building pieces.' : project.caption;
      node(copy,'small',hint);
      const check = node(label,'input');
      check.type = 'checkbox';
      check.value = key;
      check.checked = selected.has(key);
      check.autocomplete = 'off';
      check.setAttribute('aria-label',project.name);
      check.addEventListener('change', () => {
        if (check.checked) selected.add(key);
        else selected.delete(key);
        render(false);
      });
    }
    singles.forEach(pick);
    if (editions.length) node(host,'h3','Grand Workshop');
    editions.forEach(pick);
    if (addons.length) {
      node(host,'h3','Individual Workshop add-ons');
      message(host,'Choose any of these to include Core automatically. Complete already includes all of them.');
      addons.forEach(pick);
    }
    $('available').textContent = list.length ? list.length + (list.length === 1 ? ' choice' : ' choices') + ' for ' + loader.value + ' ' + game.value : 'No files selected for this platform.';
    const help = $('pair-help');
    help.hidden = Boolean(list.length);
    help.replaceChildren();
    if (!list.length) {
      const alternatives = data.platforms.filter(l => data.rows[game.value+'|'+l]);
      help.append(game.value && loader.value ? 'No mod files for '+loader.value+' on '+game.value+'. ' : 'Choose a Minecraft version and loader. ');
      for (const name of alternatives) {
        button(help,'Use '+name, () => {loader.value = name;});
        help.append('  ');
      }
    }
    const back = planURL();
    back.pathname = '/';
    back.searchParams.delete('mods');
    back.searchParams.delete('api');
    back.searchParams.delete('side');
    back.hash = 'projects';
    $('browse').href = back;
  }
  // A move between versions affects the world, so show the precaution once
  // even when a local import includes more than one release of the mod.
  function showAshes(parent, ids) {
    for (const id of ids) {
      const current = data.ashes?.[id];
      if (!current) continue;
      const previous = data.history[id];
      const game = previous.pairs[0].split('|')[0];
      const box = node(parent, 'p', 'Cinder Tyrant #' + id + ' · Ashes to Ashes fails to load in this file. ' +
        'The first kill misses the 200 XP challenge reward. Back up your world and update players and server before the fight. ', 'warning');
      box.dataset.ashes = id;
      link(box, 'See 1.2.2 for Fabric ' + game, previous.path + '?q=' + current + '#file-' + current);
    }
  }
  function showCarryUpgrade(parent, ids) {
    if (![...ids].some(id => data.ownerByFile[id] === 1720494 && !data.extras[id])) return;
    const warning = node(parent, 'p', '', 'warning');
    warning.dataset.carryUpgrade = '';
    node(warning, 'strong', 'Carry & Quarry · ');
    warning.append(data.carryUpgrade, ' ');
    link(warning,'Find bindles and boats in a backup','/cargo/');
  }
  // Only an active, resolved checklist can supply these settings. An imported
  // archive or an older local file may belong to a completely different setup.
  const moduleSelectors = {
    'grand-workshop-companions':['porter','porterCore'],
    'grand-workshop-cultivation':['grow','core'],
    'grand-workshop-hearthworks':['hearth','core'],
    'grand-workshop-passageways':['gateFile','gateCore'],
    'grand-workshop-signalworks':['lampFile','lampCore']
  };
  function planGuide(href, mods) {
    if (!mods || !href?.startsWith('https://wiki.mcmods.esmp.app/mods/')) return href;
    const url = new URL(href);
    const page = url.origin + url.pathname;
    const slug = url.pathname.split('/')[2];
    const selectors = moduleSelectors[slug];
    const mod = mods.find(m => projects[m.key].guide === page || (selectors && m.key === complete));
    const files = data.rows[pair()];
    if (!mod || files?.[mod.key] !== mod.id) return href;
    const q = url.searchParams;
    q.set('mc',game.value);
    q.set('loader',loader.value);
    if (mod.key === complete || mod.key === core) q.set('edition',mod.key === complete ? 'Complete' : 'Core');
    if (selectors) {
      // Some add-on recipe tools also list Complete for the very same pair.
      // Preserve the exact recipe and the resolved Core, including auto-added Core.
      const [fileKey,coreKey] = selectors;
      q.set(fileKey,mod.id);
      if (mod.key !== complete) {
        const base = mods.find(m => m.key === core);
        if (!base || base.id !== files[core]) return href;
        q.set(coreKey,base.id);
      }
    }
    return url.href;
  }
  // The actual file IDs matter, including when a player checks an older local copy.
  function showItemAdvice(parent, ids, server = false, mods) {
    const urls = [];
    const selected = new Set(ids);
    if (selected.has(9030711) || selected.has(9039426)) {
      const row = node(parent,'p','Snapshot 6 beta 2 and beta 3 failed startup. Back up the world before replacing either file. ', 'warning');
      row.dataset.ideasStartup='';
      link(row,'Use Snapshot 6 beta 4 (#9858587)','/projects/ideas-workshop/#file-9858587');
    }
    for (const info of data.itemAdvice || []) {
      if (server && info.playerOnly) continue;
      if (!info.files.some(n => selected.has(n))) continue;
      const row = node(parent, 'p', '', 'warning');
      row.dataset.itemAdvice = info.project;
      node(row, 'strong', info.title + ' · ');
      row.append(info.text + ' ');
      const guide = planGuide(info.url, mods);
      link(row, info.label, guide);
      if (info.project === 1821831 && info.title === 'Choosing ammunition') {
        row.append(' · ');
        link(row, 'Plan arrows and sling shots', '/fletching/');
      }
      if (info.project === 1702292) {
        row.append(' · ');
        link(row, 'Compare saved hotbars', '/hotbars/');
      }
      urls.push(guide);
    }
    return urls;
  }
  // Optional entries and disabled or renamed JARs are not necessarily active.
  // Show the conditional case only when the ordinary active-file check missed it.
  function pendingDyes(parent, all, active, optional) {
    const shown = new Set(shulkerAdvice(data, active).map(info => info.kind));
    // Loader mismatches remain incompatible. A warning about files already
    // present must never turn them into a suggested installation.
    const risk = data.shulkerAdvice;
    if (!shown.has('pair') && Object.entries(risk.crossLoader).some(([game, carry]) =>
        carry.some(id => all.has(id)) && risk.versions[game][1].some(id => all.has(id)))) {
      const row = node(parent, 'p', '', 'warning');
      row.dataset.pendingDyes = 'mixed';
      node(row, 'strong', 'Carry & Quarry with IDEAS Workshop · ');
      row.append(risk.unsupported + ' ');
      link(row, 'Dye guide', projects['carry-quarry'].guide + '#shulker-boxes-and-dyes');
      shown.add('pair');
    }
    for (const info of shulkerAdvice(data, all)) {
      if (shown.has(info.kind)) continue;
      const row = node(parent, 'p', '', 'warning');
      row.dataset.pendingDyes = info.kind;
      node(row, 'strong', optional ? 'If you enable these files · ' : 'Before enabling these files · ');
      row.append(info.title + '. ' + info.message + ' ');
      link(row, 'Dye guide', projects[info.key].guide + '#shulker-boxes-and-dyes');
    }
  }
  function showShulkerAdvice(parent, ids, mods) {
    const urls = [];
    for (const info of shulkerAdvice(data, ids)) {
      const row = node(parent, 'p', '', 'warning');
      row.dataset.shulkerAdvice = info.kind;
      node(row, 'strong', info.title + ' · ');
      row.append(info.message + ' ');
      const guide = planGuide(projects[info.key].guide + '#shulker-boxes-and-dyes', mods);
      link(row, 'Dye guide', guide);
      urls.push(guide);
    }
    return urls;
  }
  function carryHint(parent, id) {
    const advice = data.carryNotes?.[id];
    if (advice) node(parent, 'p', advice, 'warning').dataset.carryHint = id;
    return advice;
  }
  function bindleNote(parent, id) {
    const preview = data.bindleNotes?.[id];
    if (preview) message(parent, preview).dataset.bindleNote = id;
    return preview;
  }
  function bindlePlan(parent, id) {
    if (data.rows[pair()]?.['carry-quarry'] !== id) return;
    const project = projects['carry-quarry'];
    const target = new URL(project.guide);
    target.searchParams.set('mc', game.value);
    target.searchParams.set('loader', loader.value);
    target.hash = 'bindle-calculator';
    const a = link(parent, 'Plan bindles', target.href);
    a.dataset.bindlePlan = '';
    a.setAttribute('aria-label', 'Plan bindles · ' + project.name + ', Minecraft ' + game.value + ' on ' + loader.value);
    return target.href;
  }
  function row(id, name, url, hint, details, guide, optional = false) {
    const li = node($(optional ? 'extra-list' : 'required'),'li','','planned-file');
    li.dataset.file = id;
    const copy = node(li,'div');
    node(copy,'h3',name);
    if (hint) message(copy,hint);
    const advice = carryHint(copy, id);
    const preview = bindleNote(copy, id);
    const links = node(copy,'div','','links');
    link(links,'File #'+id,details);
    if (guide) link(links,'Guide',guide);
    if (!host.checked && data.rows[pair()]?.[complete] === id) {
      const recipe = link(links,'Choose a Workshop piece','/workshop/?file='+id);
      lines.push('Grand Workshop recipes · '+recipe.href);
    }
    if (!host.checked && data.rows[pair()]?.['ideas-workshop'] === id) {
      const recipes=link(links,'Compare IDEAS recipes','/ideas/?file='+id);
      lines.push('IDEAS Workshop recipes · '+recipes.href);
    }
    const calculator = bindlePlan(links, id);
    if (!host.checked && data.rows[pair()]?.['carry-quarry'] === id) {
      const guide = link(links,'Recipes and quantities','/quarry/?file='+id);
      lines.push('Carry & Quarry recipes · '+guide.href);
    }
    const a = link(li,'Download',url,'button');
    a.setAttribute('aria-label','Download '+name);
    expected.push(id);
    lines.push([name+' · #'+id,data.builds[id]?.filename,hint,advice,preview,calculator,
      guide && 'Guide · '+guide,url].filter(Boolean).join('\n'));
  }
  function setupSummary(rules) {
    const box = $('runtime');
    box.replaceChildren();
    box.hidden = !rules;
    if (!rules) return;
    for (const [label, value] of [[rules.name, rules.version], ['Java', rules.java]]) {
      const item = node(box, 'div');
      node(item, 'dt', label);
      node(item, 'dd', String(value));
    }
  }

  function profileRequirements(results, rules, loaderVersion, existingConflict) {
    if (!rules) return;
    const state = compareExport(rules, loaderVersion);
    const summary = node(results, 'section', '', 'runtime-review');
    summary.dataset.loaderCheck = state;
    node(summary, 'h3', host.checked ? 'For the current player checklist' : 'For the current checklist');
    message(summary, rules.text);
    const warning = {
      older:'The exported loader is too old for this checklist. Choose a matching loader in a new profile.',
      newer:'The exported loader is newer than this checklist allows. Use a matching loader in a separate profile.',
      unknown:'Check the loader version manually. The export doesn’t give a comparable version number.',
      unlisted:'This mod uses Fabric compatibility on Quilt. Its file doesn’t specify a Quilt Loader version.'
    }[state];
    if (warning) node(summary, 'p', warning, 'warning');
    else message(summary, existingConflict ?
      'The loader matches this checklist. Resolve the file conflicts above before launching.' :
      'The loader version matches. Check Java in your launcher.');
  }

  function showPackWarnings(parent, warnings) {
    for (const {id, text, pick, present} of warnings) {
      const note = node(parent, 'p', text, 'warning');
      note.dataset.packWarning = id;
      if (!pick) {
        note.append(' Check its file page before enabling it.');
        continue;
      }
      note.append(present ? ' You already have the matching optional pack ' : ' Matching optional pack · ');
      link(note, '#' + pick, data.extras[pick].details);
      note.append('.');
    }
  }

  function showLibraryConflicts(parent, conflicts) {
    for (const warning of conflicts) {
      const {id, text, pick, present, hud, originalPick, originalIds, originalCoreOptional,
        originalCore, originalOptional, originalLoader} = warning;
      const note = node(parent, 'p', text, 'warning');
      note.dataset.libraryConflict = id;
      if (!pick) {
        note.append(' Leave this file out and check the library requirements for your mods.');
        continue;
      }
      if (originalPick) {
        const earlier = data.libraries[originalPick];
        const keep = originalCoreOptional ? 'If you enable optional Core #' + originalCore :
          'To keep ' + originalIds.map(n => 'file #' + n).join(' and ');
        note.append(' ' + keep + (originalOptional ? ', enable the optional copy of ' : ', use '));
        const original = link(note, earlier.name + ' · #' + originalPick, earlier.details);
        original.dataset.originalLibrary = originalPick;
        note.append(originalLoader ? ' with ' + originalLoader + '.' : '.');
      }
      const lib = data.libraries[pick];
      const target = hud ? 'Cinder Heart HUD #' + hud : 'the current checklist';
      if (originalPick) note.append(' If you upgrade to the current checklist instead, use ');
      else note.append(' For ' + target + (present ? ', remove #' + id + ' and keep ' : ', replace it with '));
      link(note, lib.name + ' · #' + pick, lib.details);
      note.append(originalPick ? '. Keep only one copy of this library.' : '.');
    }
  }

  function showApiIssues(parent, issues) {
    for (const {id, text, pick, present, loader, mods, sharedTarget} of issues) {
      const note = node(parent, 'p', text, 'warning');
      note.dataset.apiConflict = id;
      if (mods?.some(mod => mod === 9127722 || mod === 9127724)) note.dataset.apiWarning = '';
      if (loader) continue;
      if (!pick) {
        note.append(' Check the individual file requirements before combining these releases.');
        continue;
      }
      const lib = data.libraries[pick];
      if (sharedTarget) note.append(' For ' + sharedTarget.split('|').reverse().join(' ') + ', use one shared API file.');
      note.append(present ? ' Keep the matching file you already selected, ' : ' Matching file · ');
      link(note, lib.name + ' · #' + pick, lib.details);
      note.append('.');
    }
  }

  function warnAboutLibraries(parent, ids, target) {
    for (const issue of libraryWarnings(ids, target)) {
      if (issue.id && (parent.querySelector('[data-library-conflict] a[href="' + data.libraries[issue.id].details + '"]') ||
          parent.querySelector('[data-api-conflict][data-api-warning], [data-export-dependency="' + issue.id + '"]'))) continue;
      const note = node(parent, 'p', issue.text, 'warning');
      note.dataset.apiWarning = '';
      if (!issue.id) continue;
      const lib = data.libraries[issue.id];
      link(note, lib.name + ' · #' + issue.id, lib.details);
      note.append('. Install only one Fabric API file.');
    }
  }

  function showWorktableNames(parent, ids, mods) {
    const info = data.worktableNames, urls = [];
    if (!info) return urls;
    for (const id of new Set(ids)) {
      if (!info.files.includes(id)) continue;
      const row = node(parent, 'p');
      row.dataset.worktable = id;
      row.append('Grand Workshop #' + id + ' · ' + info.title + ' ');
      const guide = planGuide(info.guide.replace('{id}', id), mods);
      link(row, info.label, guide);
      urls.push(guide);
    }
    return urls;
  }

  function showWorkshopTips(parent, ids, heading, recycleOnly = false) {
    const tips = recycleOnly ? [] : workshopTips(data, ids);
    const recycling = recyclingTip(data, ids);
    if (recycling) tips.push(recycling);
    if (!tips.length) return [];
    const box = node(parent, 'details', '', 'workshop-tips');
    node(box, 'summary', heading + ' · ' + tips.map(t => t.label).join(' & '));
    return tips.map(tip => {
      const row = node(box, 'p');
      if (tip.file) row.dataset.workshopRecycle = tip.file;
      else row.dataset.workshopTip = tip.key;
      node(row, 'strong', tip.label);
      row.append(' ' + tip.text);
      return tip.label + ' · ' + tip.text;
    });
  }

  function showPairWarnings(parent, warnings) {
    if (!warnings.length) return;
    for (const {module, core, text, next, name} of warnings) {
      const row = node(parent, 'p', '', 'warning');
      row.dataset.coreConflict = module + '/' + core;
      if (name === 'Hearthworks') row.dataset.hearthConflict = '';
      node(row, 'strong', text);
      row.append(' ' + next);
    }
    message(parent, 'Keep a backup. Test the current files together in a fresh profile before opening a copy of your world.');
  }

  function showPorter(parent, ids, atelier = null, mods) {
    const match = porterTip(data, ids, atelier);
    if (!match) return [];
    const row = node(parent, 'p');
    row.dataset.porterFile = match.file;
    const title = 'Porter · #' + match.file + (match.core ? ' with Core #' + match.core : '');
    node(row, 'strong', title);
    row.append(' · ' + match.text + ' ');
    const guide = planGuide(match.url, mods);
    link(row, 'Try Porter cargo and kit costs', guide);
    return [title + ' · ' + match.text, 'Porter guide · ' + guide];
  }

  function showSignalworks(parent, ids, atelier = null) {
    const match = signalworksTip(data, ids, atelier);
    if (!match) return [];
    const row = node(parent, 'p');
    row.dataset.signalworksFile = match.file;
    const title = 'Signalworks · #' + match.file + (match.core ? ' with Core #' + match.core : '');
    node(row, 'strong', title);
    row.append(' · ' + match.text + ' ');
    link(row, 'Plan lamps and materials', match.url);
    return [title + ' · ' + match.text, 'Lamp planner · ' + match.url];
  }

  function showPassageways(parent, ids, atelier = null) {
    const match = passagewaysTip(data, ids, atelier);
    if (!match) return [];
    const row = node(parent, 'p');
    row.dataset.passagewaysFile = match.file;
    const title = 'Passageways · #' + match.file + (match.core ? ' with Core #' + match.core : '');
    node(row, 'strong', title);
    row.append(' · ' + match.text + ' ');
    link(row, 'Plan gates and trim', match.url);
    return [title + ' · ' + match.text, 'Entrance planner · ' + match.url];
  }

  function showCultivation(parent, ids, atelier = null, mods) {
    const match = cultivationTip(data, ids, atelier);
    if (!match) return [];
    const row = node(parent, 'p');
    row.dataset.cultivationFile = match.file;
    const title = 'Cultivation · #' + match.file + (match.core ? ' with Core #' + match.core : '');
    node(row, 'strong', title);
    row.append(' · ' + match.text + ' ');
    const guide = planGuide(match.url, mods);
    link(row, 'Plan a field', guide);
    return [title + ' · ' + match.text, 'Field planner · ' + guide];
  }

  function showHearth(parent, ids, atelier = null, mods) {
    const match = hearthMatch(data, ids, atelier);
    if (!match) return [];
    if (match.conflict) return []; // The shared collection check reports this mismatch.
    const row = node(parent, 'p');
    row.dataset.hearthFile = match.file;
    const title = 'Hearthworks · #' + match.file + (match.core ? ' with Core #' + match.core : '');
    node(row, 'strong', title);
    row.append(' · ' + match.text + ' ');
    const guide = planGuide(match.url, mods);
    link(row, 'Try the recipe grid', guide);
    return [title + ' · ' + match.text, 'Recipe grid · ' + guide];
  }

  function showCinderStart(parent, ids, mods) {
    const info = cinderStart(data, ids);
    if (!info) return [];
    const box = node(parent, 'details', '', 'cinder-start');
    box.dataset.cinderFile = info.id;
    node(box, 'summary', 'Cinder Tyrant · Summoning & rewards');
    const recipe = node(box, 'div', '', 'sigil-recipe');
    const grid = node(recipe, 'div', '', 'sigil-grid');
    grid.setAttribute('aria-hidden', 'true');
    for (const key of 'OBOBDBOBO') {
      const material = {O:'obsidian', B:'blaze powder', D:'diamond'}[key];
      const slot = node(grid, 'span', '', 'sigil-' + key);
      slot.title = material;
    }
    const lines = ['\nCinder Tyrant · File #' + info.id];
    function step(host, label, text) {
      const p = node(host, 'p');
      node(p, 'strong', label);
      p.append(' ' + text);
      lines.push(label + ' · ' + text);
      return p;
    }
    step(recipe, 'Craft a Cinder Sigil', info.recipe);
    step(box, 'Choose an arena', info.use);
    const dodge = step(box, 'Dodge Furnace Volley', info.dodge);
    if (info.map) {
      dodge.append(' ');
      const map = planGuide(info.map, mods);
      link(dodge, 'Try the dodge map', map);
      lines.push(map);
    }
    step(box, info.equip ? 'Equip or craft' : 'Craft with the Heart', info.loot);
    if (info.shard) {
      const tip = step(box, 'Time your Shard', info.shard);
      tip.append(' ');
      const timer = planGuide(info.timer, mods);
      link(tip, 'Compare the timers', timer);
      lines.push(timer);
    }
    if (info.row) {
      const row = step(box, 'Count your Hearts', info.row);
      row.append(' ');
      const guide = 'https://mcmods.esmp.app/projects/cinder-tyrant/?q=' + info.id + '&heart=equip#heart-row';
      link(row, 'Try the Heart row', guide);
      lines.push(guide);
    }
    if (info.trade) {
      message(box, info.trade);
      lines.push(info.trade);
    }
    return lines;
  }

  function showWorldPacks(mods, server) {
    let count = 0;
    for (const mod of mods) {
      const packs = Object.values(data.dataPacks).filter(pack => pack.companions.includes(mod.id));
      for (const world of packs) {
        const guide = new URL(world.project===1699936 || world.project===1699926 || world.project===1821928 || world.project===1821831 ? world.guide : planGuide(world.guide,mods));
        if (world.project === 1700328) {
          const pair = lampPair(data,world,new Set(mods.map(m => m.id)));
          if (!pair) continue;
          guide.search = new URLSearchParams({mc:game.value,loader:loader.value,edition:'standalone',
            lampFile:pair.mod,lampCore:pair.core,lampPlans:1});
        } else if (world.discoveryRoutes) {
          guide.href = world.discoveryRoutes[mod.id];
        } else if (world.trapRoutes) {
          guide.href = world.trapRoutes[mod.id];
        } else if (world.glazingRoutes) {
          guide.href = world.glazingRoutes[mod.id];
        } else if (world.paintedRoutes) {
          guide.href = world.paintedRoutes[mod.id];
        } else if (world.distinctRoutes) {
          guide.href = world.distinctRoutes[mod.id];
        } else if (world.cutsRoutes) {
          guide.href = world.cutsRoutes[mod.id];
        } else if (world.glassRoutes) {
          guide.href = world.glassRoutes[mod.id];
        } else if (world.nurseryRoutes) {
          guide.href = world.nurseryRoutes[mod.id];
        } else if (world.nameplateRoutes) {
          guide.href = world.nameplateRoutes[mod.id];
        } else if (world.offcutsRoutes) {
          guide.href = world.offcutsRoutes[mod.id];
        } else if (world.timberRoutes) {
          guide.href = world.timberRoutes[mod.id];
        } else if (world.mineralRoutes) {
          guide.href = world.mineralRoutes[mod.id];
        } else if (world.recoveryRoutes) {
          guide.href = world.recoveryRoutes[mod.id];
        } else if (world.project!==1699926 && world.project!==1821928 && world.project!==1821831) guide.searchParams.set('file',mod.id);
        showWorldPack(world, guide, server, world.recipeRepairs?.[mod.id]);
        count++;
      }
    }
    return count;
  }
  function showWorldPack(world, guide, server, recipeFix) {
    const details = server && (world.title === 'Limestone Cuts' || world.title === 'Glass Refining' || world.title === 'Seed Nursery' || world.title === 'Workshop Nameplates' || world.title === 'Workshop Offcuts' || world.title === 'Workshop Timber' || world.title === 'Mineral Packing' || world.title === 'Quarry Recovery' || world.title === 'Rope Ladder Fix' || world.project === 1762839 || world.project === 1699936 || world.project === 1699926 || world.project === 1821928 || world.project === 1821831)
      ? world.hint.replace('The world host', 'The server administrator')
      : server
      ? 'The administrator puts one matching ZIP, still closed, in the server world’s datapacks/ folder. ' +
        'Joining players skip this ZIP. ' + (world.project === 1700328 ?
          'Use only with standalone Signalworks and matching Core. Skip with Complete or Workshop Blueprints. ' :
          world.project === 1700306 ? 'Grand Workshop Complete only. ' :
          world.title === 'Quarry Pigments' ? 'Adds six dye and concrete recipes. Limestone Restoration is separate. ' :
          'Skip it if the cuts are already available. ') + 'File checks only. In-game recipes are untested.'
      : world.hint;
    const hint = recipeFix ? recipeFix + ' ' + details : details;
    $('world-extras').hidden = false;
    const li = node($('world-list'),'li','','planned-file');
    li.dataset.file = world.id;
    const description = node(li,'div');
    node(description,'h3',world.name);
    message(description,hint);
    const links = node(description,'div','','links');
    link(links,'File #'+world.id,world.details);
    link(links,worldGuideLabel(world),guide.href);
    const button = link(li,'Download',world.url,'button');
    button.setAttribute('aria-label','Download '+world.name);
    lines.push('\nOptional world data pack · World host only',world.name+' · #'+world.id,hint,guide.href,world.url);
  }

  const profileOptions = $('profile-loaders') && JSON.parse($('profile-loaders').textContent);
  function showProfile(result) {
    if (!profileOptions || !window.playerProfile || !window.TextEncoder ||
        typeof window.URL.createObjectURL !== 'function') return;
    const profile = window.playerProfile.prepare(profileOptions, data, pair(), result,
      {requirements, compareExport, analyzeProfile, shulkerAdvice});
    if (!profile) {
      $('manual-profile').hidden = false;
      return;
    }
    const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
    const pieces = [count(result.mods.length, 'mod', 'mods')];
    if (result.libraries.length) pieces.push(count(result.libraries.length, 'library', 'libraries'));
    $('profile-contents').textContent = profile.label + ' · ' + pieces.join(' + ') +
      (profile.previews.length ? ' · Beta builds include ' + profile.previews.join(', ') : '') +
      (result.preferredApi ? ' · Install the server HUD separately.' : '');
    $('player-profile').hidden = false;
    $('save-profile').onclick = function saveCurrent() {
      if ($('save-profile').onclick !== saveCurrent || host.checked || invalid) return;
      try {
        window.playerProfile.save(profile);
        $('profile-how').open = true;
        $('profile-save-status').textContent = 'Import ' + profile.filename + ' in CurseForge. Keep it zipped.';
      } catch {
        $('profile-save-status').textContent = 'Your browser couldn’t save the ZIP. Use the individual downloads below.';
      }
    };
  }
  function showPlan(notice, resolved) {
    $('location').hidden = false;
    const server = host.checked;
    const result = server ? serverPlan(data, resolved) : resolved;
    const {libraries,mods,optional,autoCore,unified,english} = result;
    if (server && !mods.length) {
      node(notice,'h3','No server downloads needed');
      message(notice,'Praseodymium and its library only go on the player’s computer for this selection. Choose Player above to get the files.');
      $('file-count').textContent = '0 files';
      return;
    }
    const rules = requirements(data, pair(), result);
    setupSummary(rules);
    if (!server) showProfile(result);
    if (server) {
      message(notice,'Put one copy of each JAR in the mods folder of your '+loader.value+' server. Each person joining needs the Player list.');
      if (result.clientMods.length) message(notice,'Keep '+result.clientMods.map(m => projects[m.key].name).join(', ')+' on the player’s computer.');
      if (resolved.optional.length) message(notice,'Optional resource packs are on the Player list.');
    } else {
      message(notice,($('player-profile')?.hidden === false ? 'Installing manually? ' : '') +
        'Put these JARs in the mods folder of your '+loader.value+' profile. Keep one copy of each file.');
    }
    if (autoCore) message(notice,'Core is included for your Workshop add-ons.');
    const selectedIds = mods.map(m => m.id);
    if (result.preferredApi && !server) message(notice, hudNote(result.preferredApi) + ' ' + hudPurpose(data, selectedIds));
    if (english) message(notice,'This list uses the English Core. If you have Core #9858219, it also works with these add-ons. Keep just one.');
    if (server && (unified || result.preferredApi)) message(notice,'Use the same Fabric API file on the server and each player’s computer.');
    if (!server && unified) message(notice,'These mods name different Fabric API versions. The single version below meets their declared requirements. Use Fabric Loader 0.19.5.');
    if (loader.value === 'Quilt' && libraries.includes(5955603)) message(notice,'QFAPI and QSL come together in one file.');
    if (!rules.min && data.runtime.examples?.[pair()]) {
      message(notice,'This selection uses a Fabric-format file on Quilt. Install Fabric API. The guide shows one setup because the mod declares no minimum Quilt Loader version.');
    }
    if (!server && selectedIds.some(id => [9145586,9145738,9146023,9156957].includes(id))) {
      message(notice,'Praseodymium requires Java 21. If your launcher selected Java 17, switch this instance to Java 21.');
    }
    showCarryUpgrade(notice, selectedIds);
    const adviceLinks = showShulkerAdvice(notice, selectedIds, mods);
    if (notice.querySelector('[data-carry-upgrade]')) adviceLinks.push('https://mcmods.esmp.app/cargo/');
    adviceLinks.push(...showItemAdvice(notice, selectedIds, server, mods));
    if (!server) adviceLinks.push(...showWorktableNames(notice, selectedIds, mods));
    const notes = Array.from(notice.children, el => el.textContent);
    notes.push(...adviceLinks);
    const tips = server ? [] : showWorkshopTips(notice, selectedIds, 'Workshop tips');
    if (!server) tips.push(...showHearth(notice, selectedIds, null, mods));
    if (!server) tips.push(...showCultivation(notice, selectedIds, null, mods));
    const garden = mods.find(m => m.key === 'heedless-horticulture');
    if (garden) {
      const row = node(notice, 'p');
      row.dataset.harvest = garden.id;
      const params = new URLSearchParams({mc:game.value,loader:loader.value});
      const url = projects[garden.key].guide + '?' + params + '#garden-list';
      link(row, 'Combine Heedless recipes and count supplies', url);
      tips.push('Heedless Horticulture · ' + url);
    }
    const mining = mods.find(m => m.key === 'more-ores-more-fun');
    if (mining && [8909876, 10003144].includes(Number(mining.id))) {
      const row = node(notice, 'p');
      row.dataset.expedition = mining.id;
      const params = new URLSearchParams({mc:game.value,loader:loader.value,mining:mining.id});
      const url = projects[mining.key].guide + '?' + params + '#expedition';
      link(row, 'Plan a More Ores mining trip', url);
      tips.push('More Ores More Fun · Mining trip · ' + url);
    }
    const tools = mods.find(m => m.key === 'useful-stuff-survival-tools');
    if (tools && [9740687, 9740320, 9738575].includes(Number(tools.id))) {
      const row = node(notice, 'p');
      row.dataset.outfit = tools.id;
      const params = new URLSearchParams({mc:game.value,loader:loader.value});
      const url = projects[tools.key].guide + '?' + params + '#gear-list';
      link(row, 'Plan Survival Tools gear and supplies', url);
      tips.push('Useful Stuff · Gear and supplies · ' + url);
    }
    if (!server) tips.push(...showPorter(notice, selectedIds, null, mods));
    if (!server) tips.push(...showSignalworks(notice, selectedIds));
    if (!server) tips.push(...showPassageways(notice, selectedIds));
    if (server) lines.push('Dedicated server · mods folder');
    lines.push('Minecraft '+game.value+' · '+loader.value, rules.text, ...notes, ...tips, '\nRequired downloads');
    for (const n of libraries) {
      const lib = data.libraries[n];
      row(n,lib.name,lib.url,'Required library',lib.details);
    }
    for (const {id,key} of mods) {
      const file = data.builds[id], project = projects[key];
      row(id,project.name,file.url,file.hint,project.path+'#file-'+id,planGuide(project.guide, mods));
    }
    const total = libraries.length + mods.length;
    $('file-count').textContent = total + (total === 1 ? ' file' : ' files');
    $('extras').hidden = !optional.length;
    const worldCount = showWorldPacks(mods,server);
    if (optional.length) lines.push('\nOptional resource packs');
    for (const n of optional) {
      const extra = data.extras[n];
      const pairedEgg = extra.slot === 'emberEggPackId' && optional.includes(9972876);
      const note = (extra.hint || '') + (pairedEgg ? ' Cinder Relic Outlines can go above or below it.' : '');
      if (extra.fieldCaseRoutes || extra.toolboxRoutes) {
        const original=!!extra.toolboxRoutes;
        const routes=original?extra.toolboxRoutes:extra.fieldCaseRoutes;
        const target=mods.find(m=>routes[m.id]);
        if (!server && target) {
          const hint=original?extra.toolboxHints[target.id]:extra.fieldCaseHints[target.id];
          row(n,extra.name,extra.url,hint,extra.details,routes[target.id],true);
          if (data.builds[target.id].porterAlternative) {
            const parent=$('extra-list').lastElementChild.firstElementChild;
            const label=node(parent,'label','Porter kit artwork · Choose one ');
            const choice=node(label,'select');
            choice.id='porter-style';
            choice.add(new Option('3D field case','case'));
            choice.add(new Option('Flat toolbox','toolbox'));
            choice.value=original?'toolbox':'case';
            choice.addEventListener('change',()=>{
              porterStyle=choice.value;
              render(true);
              $('extras').open=true;
              $('porter-style')?.focus({preventScroll:true});
            });
          }
        }
        continue;
      }
      if (extra.clusterRoutes) {
        const match=mods.find(m=>m.key==='more-ores-more-fun' && extra.clusterRoutes[m.id]);
        if (!server && match) row(n,extra.name,extra.url,note,extra.details,extra.clusterRoutes[match.id],true);
        continue;
      }
      if (extra.lensReadingsGuide) {
        row(n,extra.name,extra.url,note,extra.details,planGuide(extra.lensReadingsGuide,mods),true);
        continue;
      }
      if (extra.toolMarksGuide) {
        row(n,extra.name,extra.url,note,extra.details,planGuide(extra.toolMarksGuide,mods),true);
        continue;
      }
      if (extra.storageGuide) {
        row(n,extra.name,extra.url,note,extra.details,extra.storageGuide,true);
        continue;
      }
      const appliance = selectedIds.find(i => extra.applianceRoutes?.[i]);
      if (appliance) {
        row(n,extra.name,extra.url,extra.applianceHints[appliance],extra.details,extra.applianceRoutes[appliance],true);
        continue;
      }
      if (extra.shapesRoutes) {
        const id=mods.find(m=>m.key==='carry-quarry')?.id;
        if (!server && id && extra.shapesPairs[id]===pair() && extra.shapesRoutes[id]) {
          row(n,extra.name,extra.url,extra.shapesHints[id],extra.details,extra.shapesRoutes[id],true);
        }
        continue;
      }
      if (extra.arrowRoutes) {
        const match = mods.find(m => extra.arrowRoutes[m.id]);
        const status = [9364813,9984923].includes(match.id) ? '' : extra.arrowChecked;
        row(n,extra.name,extra.url,extra.hint+status,extra.details,extra.arrowRoutes[match.id],true);
        continue;
      }
      if (extra.germanRoutes) {
        const match = mods.find(m => m.key !== core && extra.germanRoutes[m.id]) ||
          mods.find(m => extra.germanRoutes[m.id]);
        const seat = extra.seatFallback.includes(match.id) ? ' The seat label stays in English on this release.' : '';
        row(n,extra.name,extra.url,extra.hint+seat,extra.details,extra.germanRoutes[match.id],true);
        continue;
      }
      const bottleFile = selectedIds.find(i => extra.bottleRoutes?.[i]);
      if (bottleFile) {
        row(n,extra.name,extra.url,note,extra.details,extra.bottleRoutes[bottleFile],true);
        continue;
      }
      if (selectedIds.some(i => extra.staticIds?.includes(i))) {
        row(n,extra.name,extra.url,'Adds 24 English colored water block names. Checked offline for this file. Enable in Resource Packs and select English (US).',extra.details,null,true);
        continue;
      }
      const setup = extra.glazingNamesRoutes || extra.labelRoutes || extra.chimneyRoutes || extra.callsRoutes || extra.outlineRoutes || extra.relicRoutes || extra.loftRoutes || extra.toolRoutes || extra.grainRoutes || extra.fireboxRoutes;
      const match = selectedIds.find(i => setup?.[i]);
      row(n,extra.name,extra.url,note,extra.details,match ? setup[match] : null,true);
    }
    if (!server) lines.push(...showCinderStart(notice, selectedIds, mods));
    $('utils').hidden = false;
    $('plan-status').textContent = (server ? 'Dedicated server. ' : 'Player. ')+total+' required, '+(optional.length+worldCount)+' optional. '+rules.text;
    $('jump').textContent = 'Your downloads ('+total+') ↓';
  }
  function render(rebuild, update = true) {
    revision++;
    if ($('player-profile')) {
      $('player-profile').hidden = $('manual-profile').hidden = true;
      $('profile-how').open = false;
      $('save-profile').onclick = null;
      $('profile-save-status').textContent = $('profile-contents').textContent = '';
    }
    if (game.value) pending.delete('game');
    if (loader.value) pending.delete('loader');
    invalid = pending.size > 0;
    clearFileCheck();
    $('verify').open = false;
    $('setup').textContent = game.value && loader.value ? loader.value+' · '+game.value : '';
    if (rebuild) choices();
    expected = [];
    lines = [];
    $('location').hidden = true;
    $('file-help').textContent = (host.checked ? 'Choose the JARs for your dedicated server.' : 'Select your JARs and ZIPs together.') +
      ' Your browser checks each file’s size and SHA-256 against this list. Nothing is uploaded or run.';
    const notice = $('notice');
    delete notice.dataset.reviewField;
    $('share').disabled = $('copy-list').disabled = invalid;
    $('link-alert').hidden = !invalid;
    setupSummary(null);
    notice.replaceChildren();
    $('required').replaceChildren();
    $('extra-list').replaceChildren();
    $('world-list').replaceChildren();
    $('world-extras').hidden = true;
    $('world-extras').open = false;
    $('extras').hidden = $('utils').hidden = $('copy-fallback').hidden = true;
    $('extras').open = false;
    $('copy-fallback').value = $('copy-result').textContent = $('file-count').textContent = '';
    $('clear').disabled = !invalid && !selected.size;
    $('jump').textContent = 'Your downloads ↓';
    const result = resolve(data, pair(), keys.filter(k => selected.has(k)), preferredApi,porterStyle);
    if (!result.mods?.some(m=>data.builds[m.id].porterAlternative)) porterStyle='case';
    preferredApi = result.preferredApi;
    if (invalid) {
      reviewLink(notice, result);
    } else if (!data.rows[pair()]) {
      node(notice,'h3','Choose a supported setup');
      message(notice,'Use the version and loader menus above to find the available files.');
    } else if (result.missing) {
      const choice = includedChoice(data,pair(),selected);
      if (choice) {
        node(notice,'h3','Available in Grand Workshop Complete');
        message(notice,includedNote(choice));
        const label = selected.has(complete) ? 'Keep Complete' : 'Use Complete';
        button(notice,label+' for '+loader.value+' '+game.value,() => useComplete(selected,choice)).id = 'use-included';
      } else {
        node(notice,'h3','No matching file for part of this list');
        message(notice,'Switch version or loader, or remove the unavailable choices.');
      }
      for (const key of result.missing) button(notice,'Remove '+projects[key].name,() => selected.delete(key));
    } else if (result.overlap) {
      node(notice,'h3','Choose one Workshop edition');
      message(notice,'Complete already includes Core and all 19 collections. Installing both would load the same content twice.');
      button(notice,'Keep Complete', () => { for (const key of selected) if (key === core || isAddon(key)) selected.delete(key); });
      button(notice,'Keep Core and selected add-ons', () => {selected.delete(complete); selected.add(core);});
    } else if (result.conflict) {
      node(notice,'h3','These files need different dependencies');
      message(notice,'Use separate profiles or remove a mod.');
    } else if (!selected.size) {
      node(notice,'h3','Start with a mod');
      message(notice,'Choose a mod to see its CurseForge files, required libraries and any optional resource packs.');
      if (pair() === '1.21.1|Fabric') {
        message(notice,'Try a combination');
        const list = node(notice,'ul');
        for (const [title,values] of [['Cinder Tyrant + Carry & Quarry',['cinder-tyrant','carry-quarry']],['Hearthworks + Cultivation',['grand-workshop-hearthworks','grand-workshop-cultivation']]]) {
          button(node(list,'li'),title,() => values.forEach(k => selected.add(k)));
        }
      }
    } else showPlan(notice,result);
    if ($('utils').hidden) $('plan-status').textContent = notice.querySelector('h3').textContent;
    if (!invalid && selected.size && (!data.rows[pair()] || result.missing || result.conflict)) {
      const action = node(notice,'button','Find versions for these mods','plain');
      action.type = 'button';
      action.addEventListener('click',openFinder);
    }
    if (!editing) restoreDraft();
    else editDraft();
    showFiles();
    if (update && !invalid) history.replaceState(null,'',planURL());
  }
  const lookup = catalog(data);
  const other = extraCatalog(data);
  for (const f of Object.values(data.dataPacks)) {
    if (!other.sizes.has(f.bytes)) other.sizes.set(f.bytes, new Map());
    other.sizes.get(f.bytes).set(f.sha256, f);
    other.pins[f.id] = [f.bytes, f.sha256];
  }
  const wikiCheck = 'https://wiki.mcmods.esmp.app/mods/cinder-tyrant-server-edition/#server-files';

  function extraLabel(el, file, target) {
    if (file.type === 'world') {
      el.dataset.role = 'world';
      link(el,file.name + ' · #' + file.id,file.path + '#file-' + file.id);
      node(el,'small','World data pack · ' + file.games.join(' / '));
      if (target && !file.platforms.some(([g,l]) => g === target.game && l === target.loader)) {
        node(el,'span','Different Minecraft version or loader','warning');
      }
      return;
    }
    if (file.type === 'hud-art') {
      el.dataset.hudArt = file.id;
      el.dataset.role = file.type;
      link(el, 'Cinder Heart Outlines · #' + file.id, file.path + '#file-' + file.id);
      node(el,'small','Optional client resource pack for the Server Edition HUD');
      if (target && !file.platforms.some(([g,l]) => g === target.game && l === target.loader)) {
        node(el,'span','Different Minecraft version or loader','warning');
      }
      return;
    }
    const {type, id, keys, games, loader} = file;
    const project = [...keys].map(k => editions[k][0]).join(' + ');
    if (file.local) {
      el.dataset.serverExport = file.kind;
      el.dataset.role = type;
      link(el, project + (file.kind === 'label' ? ' · corrected label' : ' · outlined server artwork'), wikiCheck);
      node(el, 'small', 'Locally built ZIP · Minecraft ' + file.game + ' · ' + file.engines.join(' / '));
      if (target?.game && target.game !== file.game) node(el, 'span', 'Different Minecraft version', 'warning');
      return;
    }
    const what = {plugin:'server plugin', art:'server artwork', combined:'combined artwork', hud:'client HUD'}[type];
    const title = type === 'hud' ? 'Cinder Heart' : project;
    const href = id ? file.path + '#file-' + id : wikiCheck;
    el.dataset.serverFile = id || file.game + '/' + keys;
    el.dataset.role = type;
    link(el, title + ' ' + what + (id ? ' · #' + id : ''), href);
    const version = (loader ? loader + ' · ' : '') + (games || [file.game]).join(' / ');
    node(el, 'small', (file.historical ? 'Earlier release · ' : '') + version);
    if (type === 'hud' && target && (!games.includes(target.game) || target.loader !== loader)) {
      node(el, 'span', 'Different Minecraft version or loader', 'warning');
    }
  }

  function extraHelp(host, files, {previous, profile, mods} = {}) {
    const byFamily = new Map(), worldProjects = new Set();
    for (const file of files) {
      if (file.type !== 'world') continue;
      const family = worldName(file);
      if (!byFamily.has(family)) byFamily.set(family, []);
      byFamily.get(family).push(file);
      if (!file.offcutsRoutes && !file.timberRoutes && !file.nameplateRoutes) worldProjects.add(file.project);
    }
    const mixedWorlds = worldProjects.has(1700306) && worldProjects.has(1700328);
    if (mixedWorlds) node(host,'p',worldsConflict,'warning');
    for (const worlds of byFamily.values()) {
      const first = worlds[0];
      if (worlds.length > 1) node(host,'p','Keep only one ' + worldName(first) + ' ZIP in the world’s datapacks/ folder.','warning');
      const matches = worlds.flatMap(pack => pack.companions.filter(id => mods?.has(id)));
      if (!matches.length) node(host,'p','No matching ' + worldMod(first) + ' JAR selected for this data pack.','warning');
      const note = message(host,first.hint + ' ');
      const guide = new URL(first.guide);
      const pairs = matches.length === 1 && lookup.index.get(matches[0])?.pairs;
      const ambiguous = first.project === 1699936
        ? worlds.length > 1 || [...(mods || [])].filter(id => data.ownerByFile[id]===1699936 && !data.extras[id]).length>1
        : first.project === 1762839 && (worlds.length > 1 ||
        [...(mods || [])].filter(id => data.cinder[id]).length > 1);
      if (first.discoveryRoutes) {
        if (!ambiguous && matches.length===1) guide.href=first.discoveryRoutes[matches[0]];
      } else if (first.trapRoutes) {
        if (!ambiguous && matches.length===1) guide.href=first.trapRoutes[matches[0]];
      } else if (first.glazingRoutes) {
        if (!ambiguous && matches.length===1) guide.href=first.glazingRoutes[matches[0]];
      } else if (first.paintedRoutes) {
        if (!ambiguous && matches.length===1) guide.href=first.paintedRoutes[matches[0]];
      } else if (first.distinctRoutes) {
        if (!ambiguous && matches.length===1) guide.href=first.distinctRoutes[matches[0]];
      } else if (first.cutsRoutes) {
        if (worlds.length===1 && matches.length===1) guide.href=first.cutsRoutes[matches[0]];
      } else if (first.glassRoutes) {
        if (worlds.length===1 && matches.length===1) guide.href=first.glassRoutes[matches[0]];
      } else if (first.nurseryRoutes) {
        if (worlds.length===1 && matches.length===1) guide.href=first.nurseryRoutes[matches[0]];
      } else if (first.nameplateRoutes) {
        const workshop = [...(mods || [])].filter(id => data.ownerByFile[id]===1700306 && !data.extras[id]);
        if (worlds.length===1 && matches.length===1 && workshop.length===1) guide.href=first.nameplateRoutes[matches[0]];
      } else if (first.offcutsRoutes) {
        if (worlds.length===1 && matches.length===1) guide.href=first.offcutsRoutes[matches[0]];
      } else if (first.timberRoutes) {
        if (worlds.length===1 && matches.length===1) guide.href=first.timberRoutes[matches[0]];
      } else if (first.mineralRoutes) {
        if (worlds.length===1 && matches.length===1) guide.href=first.mineralRoutes[matches[0]];
      } else if (first.recoveryRoutes) {
        if (worlds.length===1 && matches.length===1) guide.href=first.recoveryRoutes[matches[0]];
      } else if (first.project===1699936 && !ambiguous && matches.length===1) {
        guide.searchParams.set('file',matches[0]);
      } else if (first.project!==1699926 && first.project!==1821928 && first.project!==1821831 && pairs?.length === 1 && !ambiguous) {
        const [game,loader] = pairs[0].split('|');
        guide.searchParams.set('mc',game);
        guide.searchParams.set('loader',loader);
        if (first.project === 1700306) guide.searchParams.set('edition','Complete');
        if (first.project === 1700328) {
          const pair = lampPair(data,first,mods);
          if (!pair) node(host,'p',needsLampCore,'warning');
          if (pair && !mixedWorlds && worlds.length === 1) {
            guide.searchParams.set('edition','standalone');
            guide.searchParams.set('lampFile',pair.mod);
            guide.searchParams.set('lampCore',pair.core);
            guide.searchParams.set('lampPlans','1');
          }
        } else guide.searchParams.set('file',matches[0]);
      }
      link(note,worldGuideLabel(first),guide.href);
    }
    const artwork = files.find(f => f.type === 'hud-art');
    if (artwork) {
      const clients = [...new Set(files.filter(f => f.type === 'hud'))];
      const hud = clients[0];
      const matched = clients.length === 1 && artwork.pairs[hud.id]?.some(([g,l]) =>
        l === hud.loader && hud.games.includes(g) && (!profile || g === profile.game && l === profile.loader));
      const info = message(host, 'Enable Cinder Heart Outlines in resourcepacks/ above the optional client HUD. Keep the server artwork for the boss and items. ');
      if (matched) link(info,'Preview the ' + hud.loader + ' HUD icon',artwork.routes[hud.id]);
      else node(info,'span','Select one matching Server Edition HUD JAR to use this ZIP.','warning');
    }
    files = files.filter(f => f.type !== 'world' && f.type !== 'hud-art');
    if (!files.length) return;
    if (files.some(f => f.type === 'hud')) {
      const p = message(host, 'The Cinder Heart HUD goes in the player’s mods folder. ' + hudPurpose(data, mods) + ' ');
      link(p, 'Check the HUD and its requirements', 'https://wiki.mcmods.esmp.app/mods/cinder-tyrant-server-hud-and-resources/#check-your-pack');
      const clients = new Set(files.filter(f => f.type === 'hud'));
      if (clients.size > 1) {
        node(host, 'p', 'Choose one HUD release for your Minecraft version and loader.', 'warning');
      } else if (profile) {
        const [hud] = clients;
        if (!profileHud(data, hud, profile)) {
          const reason = hud.historical ? 'This HUD is an earlier release.' :
            !profile.loaderVersion ? 'The export’s loader version could not be verified.' :
            'This HUD does not match the exported setup.';
          node(host, 'p', reason + ' Check the loader requirements before choosing a HUD. You can join the server without a HUD.', 'warning');
        }
      }
    }
    if (files.every(f => f.type === 'hud')) return;
    if (files.some(f => f.type === 'plugin')) {
      node(host, 'p', 'Server plugin JARs belong in the server’s plugins folder. Keep them out of the player’s mods folder.', 'warning');
    }
    const local = files.find(f => f.local);
    if (!local && files.some(f => f.type === 'art' || f.type === 'combined')) {
      message(host, 'Keep artwork as a ZIP. Use resourcepacks for local artwork or let the server offer it on join.');
    }
    const routes = serverOptions(data, files, profile);
    if (!routes.length) {
      if (local) {
        const overlap = files.some(f => f !== local && (f.type === 'art' || f.type === 'combined') &&
          [...f.keys].some(key => local.keys.includes(key)));
        const reason = overlap ? 'These artwork ZIPs cover the same plugin. Check one finished ZIP at a time.' :
          'Check the Minecraft version, server engine and included plugins. For several plugins, combine their original ZIPs first, then add outlines.';
        node(host, 'p', reason, 'warning').dataset.exportConflict = local.kind;
      }
      const p = node(host, 'p', 'No current setup uses all these server files together. ', 'warning');
      link(p, 'Compare files in the server guide', wikiCheck);
      return;
    }
    if (local) {
      const title = local.kind === 'label' ? 'Corrected label' : 'Outlined artwork';
      const p = message(host, title + ' for Minecraft ' + local.game + ' · SHA-1 ');
      node(p, 'code', local.sha1).dataset.exportHash = local.kind;
      message(host, 'Back up the server settings. Host this exact ZIP at a direct HTTPS address you control. Set that URL and this SHA-1 together in Cinder Tyrant. The original download URL serves a different file.');
      if (local.keys.length > 1) message(host, 'Only Cinder Tyrant should offer this ZIP. Turn off automatic offers from the other included plugins.');
    }
    const box = node(host, 'div', '', 'server-matches');
    const label = node(box, 'label', local ? 'Matching server setups' : 'Matching server downloads');
    const select = node(label, 'select');
    for (const r of routes) select.add(new Option(r.loader + ' · Minecraft ' + r.game, r.path));
    if (routes.some(r => r.path === previous)) select.value = previous;
    const downloads = link(box, local ? 'See matching plugins and original packs' : 'Get plugins and artwork', routes[0].path);
    const guide = link(box, 'Check this setup', routes[0].check);
    function update() {
      const route = routes[select.selectedIndex];
      downloads.href = route.path;
      guide.href = route.check;
    }
    update();
    select.addEventListener('change', update);
  }

  const ownFiles = $('owned-files'), forget = $('forget');
  let generation = 0, checked = [];

  function showRawHud(host, info, ready, apiIssues) {
    const {hud, title, min, end, conflicts, choices, platforms} = info;
    const range = min ? (min === end ? ' ' + min : end ? ' ' + min + ' or later, below ' + end : ' ' + min + ' or later') : '';
    const loader = hud.loader === 'Fabric' ? 'Fabric Loader' : hud.loader;
    const summary = message(host, title + ' needs ' + loader + range + ' for Minecraft ' + hud.games.join(' or ') + '.');
    summary.dataset.hudSetup = hud.id;
    for (const {id,text} of conflicts) node(host, 'p', text, 'warning').dataset.libraryConflict = id;
    for (const {id,text} of platforms) node(host, 'p', text, 'warning').dataset.libraryPlatform = id;
    if (!choices.length) return;
    if (choices.length > 1) message(host, 'Choose one Fabric API file for the Minecraft version you play. The HUD works on both patches.');
    for (const {game, id, present} of choices) {
      // The version or provider warning may already supply this exact repair.
      if (choices.length === 1 && apiIssues.some(w => w.pick === id)) continue;
      const lib = data.libraries[id];
      const action = present ? (ready.has(id) ? 'Already selected' : 'File contents match') : 'Use';
      const p = message(host, 'Minecraft ' + game + ' · ' + action + ' ');
      link(p, lib.name + ' · #' + id, lib.details).dataset.hudLibrary = game;
      if (present && !ready.has(id)) p.append('. Check the filename below.');
    }
  }

  function hudNote(id) {
    return 'Use one copy of ' + data.libraries[id].name + ' (#' + id + '). It also meets the Cinder Heart HUD requirement.';
  }

  // Hashes identify the bytes even when a loader would skip the filename.
  // Use portable lowercase suffixes. Fabric also skips dot-prefixed JARs.
  function filenameAdvice(name, id, extra) {
    const pack = data.extras[id] || extra?.type === 'hud-art' || extra?.type === 'world' || extra?.type === 'art' || extra?.type === 'combined';
    const suffix = pack ? '.zip' : '.jar';
    const folder = extra?.type === 'world' ? 'world’s datapacks/' : pack ? 'resourcepacks' : extra?.type === 'plugin' ? 'plugins' : 'mods';
    const hidden = name.startsWith('.');
    if (!hidden && name.endsWith(suffix)) return '';
    const prefix = /\.disabled$/i.test(name) ? 'If you want to enable it, use ' : 'Use ';
    return prefix + (hidden ? 'a name without a leading dot' : 'a filename') +
      ' ending in lowercase ' + suffix + ' in the ' + folder + ' folder.';
  }

  function showFiles() {
    const list = $('owned-results'), host = $('review');
    const previous = host.querySelector('.server-matches select')?.value;
    list.replaceChildren();
    host.replaceChildren();
    for (const badge of document.querySelectorAll('.planned-file .in-hand')) badge.remove();
    if (!checked.length) return;
    const ids = checked.flatMap(f => f.id ? [f.id] : []);
    const found = new Set(ids), seen = new Set();
    const ready = new Set(checked.filter(f => f.id && !f.advice).map(f => f.id));
    const {targets, choices, repeats, oldEdition, overlap, canPlan, modCount} = review(data, lookup.index, ids);
    const describe = target => target.split('|').reverse().join(' ');
    const warn = text => node(host, 'p', text, 'warning');
    const extras = checked.map(f => f.extra).filter(Boolean);
    extraHelp(host, extras, {previous, mods:found});
    if (extras.some(f => f.local) && checked.some(f => !f.id && !f.extra)) {
      warn('The setup only covers recognized files. Check each unidentified file separately.');
    }
    if (ids.length !== found.size || new Set(extras).size < extras.length) warn('Some files are identical. Keep one copy of each.');
    if (repeats.size) warn('You picked different releases of the same mod or library. Check which one belongs in this profile.');
    if (oldEdition) warn('An early Grand Workshop build has no Core or Complete edition. Review it separately before moving a world.');
    if (overlap) warn('Complete already includes Workshop Core and the individual collections. Choose one edition.');
    if (modCount && !targets.length) warn('These mod files have no common version and loader. Check one profile at a time.');
    if (found.size && !modCount && !extras.some(f => f.type === 'hud')) message(host, 'Include a mod JAR to find matching setups. A library or pack alone can belong to several mods.');
    if (found.has(9858219)) message(host, 'Core #9858219 works with the Workshop add-ons for Forge 1.21.1. The plan lists the English Core instead. Keep only one.');
    const mismatches = pairWarnings(data, found, lookup.index);
    if (!mismatches.length && ids.some(id => data.history[id])) {
      message(host, 'Earlier releases are shown for comparison. Back up your world and try current files in a separate profile before switching.');
    }
    showPairWarnings(host, mismatches);
    showAshes(host, found);
    showCarryUpgrade(host, found);
    showShulkerAdvice(host, ready);
    pendingDyes(host, found, ready, false);
    showItemAdvice(host, found);
    showWorktableNames(host, found);
    showWorkshopTips(host, found, 'Workshop tips for your files', !(canPlan && targets.length && !invalid));
    showHearth(host, found);
    showCultivation(host, found);
    showPorter(host, found);
    showSignalworks(host, found);
    showPassageways(host, found);
    // Infer the game from the selected JARs, independent of the planner menus.
    const games = new Set(targets.map(t => t.split('|')[0]));
    const active = ids.concat(extras.filter(f => f.type === 'hud').map(f => f.id));
    const apiIssues = apiConflicts(data, active);
    showApiIssues(host, apiIssues);
    const standalone = !modCount && rawHud(data, extras, found, apiIssues);
    if (standalone) showRawHud(host, standalone, ready, apiIssues);
    showPackWarnings(host, packWarnings(data, found, games.size === 1 ? [...games][0] : null, lookup.index));
    const loaders = new Set(targets.map(t => t.split('|')[1]));
    let conflicts = [];
    if (games.size === 1) {
      const target = targets[0];
      const current = canPlan && targets.length === 1 ? resolve(data, target, choices, hudApi(data, target, extras)) : null;
      conflicts = libraryConflicts(data, found, target.split('|')[0], current);
      if (current?.mods && !invalid && ids.length === found.size) {
        originalLibraries(data, conflicts, target, active);
      }
      showLibraryConflicts(host, conflicts);
      warnAboutLibraries(host, found, target);
    } else warnAboutLibraries(host, found, null);
    for (const {id, text} of libraryPlatforms(data, found, [...loaders], conflicts, apiIssues)) {
      warn(text).dataset.libraryPlatform = id;
    }
    // File checks are local. Changing a live checklist requires an explicit action.
    const suggested = hudApi(data, pair(), extras);
    if (!invalid && suggested && expected.some(id => data.libraries[id]?.project === 306612 && id !== suggested)) {
      const note = warn('The API in your current plan is too old for the selected Cinder Heart HUD. ' + hudNote(suggested));
      button(note, 'Use compatible Fabric API', () => { preferredApi = suggested; });
    }
    if (!invalid && suggested && !expected.length && canPlan && targets.includes(pair())) message(host, hudNote(suggested));
    if (canPlan && targets.length && !invalid) {
      showCinderStart(host, found);
      const actions = node(host, 'div', '', 'actions');
      for (const target of targets) {
        if (pair() === target && choices.every(key => selected.has(key))) continue;
        const action = node(actions, 'button', (selected.size ? 'Include in plan for ' : 'Plan for ') + describe(target));
        action.type = 'button';
        action.addEventListener('click', () => {
          [game.value, loader.value] = target.split('|');
          for (const key of choices) selected.add(key);
          preferredApi = hudApi(data, target, extras) || preferredApi;
          render(true);
          $('downloads').focus();
        });
      }
      if (actions.childElementCount) {
        const note = message(host, selected.size ? 'Add these mods to your current choices.' : 'Build a plan with the current releases of these mods.');
        host.insertBefore(note, actions);
      }
    }
    let count = 0;
    const rows = [...$('required').children];
    for (const li of $('world-list').children) {
      if (checked.some(f => f.extra?.type === 'world' && f.extra.id === +li.dataset.file && !f.advice)) {
        node(li.firstElementChild, 'p', 'You have this file', 'in-hand');
      }
    }
    for (const li of [...rows, ...$('extra-list').children]) {
      if (!ready.has(+li.dataset.file)) continue;
      if (li.parentElement === $('required')) count++;
      node(li.firstElementChild, 'p', 'You have this file', 'in-hand');
    }
    if (rows.length) {
      message(host, ($('host').checked ? 'Exact matches in your server plan · ' : 'Exact matches in your plan · ') + count + ' of ' + rows.length + ' required files.');
    }
    if ([...found].some(id => !ready.has(id))) {
      warn('Some recognized files need a new name. Check the highlighted filenames before installing.');
    }
    for (const {id, name, error, extra, advice} of checked) {
      const li = node(list, 'li');
      node(li, 'bdi', name);
      if (extra) {
        const label = node(li, 'div');
        extraLabel(label, extra, targets.length === 1 ? {game:targets[0].split('|')[0], loader:targets[0].split('|')[1]} : null);
        const folder = {'hud-art':'Client · resourcepacks/', world:'World host · datapacks/', plugin:'Server · plugins', art:'Artwork ZIP', combined:'Locally built ZIP', hud:'Client · mods'};
        const note = [seen.has(extra) && 'Identical copy', advice].filter(Boolean).join(' · ');
        node(li, 'span', note || folder[extra.type], note || extra.type === 'plugin' ? 'warning' : '');
        seen.add(extra);
        continue;
      }
      if (!id) {
        node(li, 'span', error || 'No exact match in this catalog', 'warning');
        continue;
      }
      const file = lookup.index.get(id);
      li.dataset.match = id;
      const label = node(li, 'div');
      link(label, file.title + ' · #' + id, file.details || file.path + '#file-' + id);
      if (file.pairs) {
        const hint = data.builds[id]?.hint;
        node(label, 'small', [file.pairs.map(describe).join(' / '), hint].filter(Boolean).join(' · '));
      } else {
        node(label, 'small', data.libraries[id] ? 'Library' : 'Optional resource pack');
      }
      const notes = [];
      if (seen.has(id)) notes.push('Identical copy');
      seen.add(id);
      if (repeats.has(id)) notes.push('Multiple releases');
      const matched = expected.includes(id);
      carryHint(label, id);
      bindleNote(label, id);
      if (matched) notes.push(advice ? 'Contents match' : 'Matches plan');
      else if ($('host').checked && (data.clientOnly.includes(id) || data.extras[id])) notes.push('Player only');
      else if (file.pairs) {
        const pick = file.key && data.rows[pair()]?.[file.key];
        if (id === 9858219) notes.push('Alternate Core · keep only one');
        else if (file.pin) notes.push('Earlier release');
        if (!file.pairs.includes(pair())) notes.push('Different setup');
        else if (!file.key) notes.push('Check edition');
        else if (pick !== id) notes.push('Current pick #' + pick);
        else notes.push('Current pick');
      } else if (data.libraries[id]) {
        const other = expected.find(n => data.libraries[n]?.project === data.libraries[id].project);
        const choice = standalone && standalone.choices.find(c => c.present && c.id === id);
        if (choice) notes.push('HUD for ' + choice.game);
        else if (standalone && standalone.conflicts.some(c => c.id === id)) notes.push('Wrong version for HUD');
        else notes.push(other ? 'Plan uses #' + other : 'Outside this plan');
      } else notes.push('Outside this plan');
      if (advice) notes.push(advice);
      node(li, 'span', notes.join(' · '), advice || notes.length > 1 ? 'warning' : matched ? 'matched' : '');
    }
  }

  function clearFiles() {
    generation++;
    checked = [];
    ownFiles.value = $('owned-count').textContent = '';
    forget.hidden = true;
    showFiles();
  }
  forget.addEventListener('click', () => {clearFiles(); ownFiles.focus();});
  ownFiles.addEventListener('change', async () => {
    const files = Array.from(ownFiles.files);
    clearFiles();
    if (!files.length) return;
    const status = $('owned-count');
    if (!window.crypto?.subtle) {
      status.textContent = 'File checks need a secure connection and a browser with Web Crypto.';
      return;
    }
    forget.hidden = false;
    const token = generation, results = [];
    for (const [i, file] of files.entries()) {
      status.textContent = 'Checking file ' + (i+1) + ' of ' + files.length + '…';
      let matches, extra, error;
      try {
        ({matches, extra} = await checkFile(file, lookup.pins, lookup.sizes.get(file.size), () => token === generation));
      } catch {
        error = 'Unable to read or check this file';
      }
      if (token !== generation) return;
      if (matches?.length > 1) error = 'Multiple matches. Check the source of this file.';
      const id = matches?.length === 1 ? matches[0] : null;
      const advice = id || extra ? filenameAdvice(file.name, id, extra) : '';
      results.push({name:file.name, id, extra, error, advice});
    }
    checked = results;
    status.textContent = results.filter(r => r.id || r.extra).length + ' of ' + results.length + ' recognized.';
    showFiles();
  });
  function setupProfileCheck() {
    const input = $('profile-file'), clear = $('profile-clear');
    const status = $('profile-status'), results = $('profile-review');
    let revision = 0;
    function reset() {
      revision++;
      input.value = '';
      status.textContent = '';
      results.replaceChildren();
      clear.hidden = true;
    }
    const pins = {...lookup.pins};
    Object.assign(pins, other.pins);
    function display({game, loader, loaderVersion, pair, found, outside, issues, choices, plan, atelier, mismatches, conflicts, packs, apiIssues, fileLoaders, dependencyIssues, bundled, unknown, extra}, scan) {
      const knownGame = data.games.includes(game) ? 'Minecraft ' + game : 'Unlisted Minecraft version';
      status.textContent = knownGame + ' · ' + (loader || 'Unlisted loader') + ' · ' +
        (found.length + extra.length) + (found.length + extra.length === 1 ? ' file recognized' : ' files recognized');
      if (loaderVersion) message(results, 'Loader in export · ' + loader + ' ' + loaderVersion);
      if (!scan.zip) {
        message(results, 'Manifest only. Choose the client ZIP to check for bundled JARs too.');
      } else if (!scan.inspected) {
        node(results, 'p', 'Only the manifest was read. Check the mods folder separately.', 'warning');
      } else if (scan.included.length || scan.skipped) {
        const total = scan.included.length + scan.skipped;
        const matched = scan.included.length - unknown;
        message(results, 'Bundled JARs · ' + matched + ' of ' + total + ' matched by SHA-256.');
        if (unknown || scan.skipped) {
          const notes = [];
          if (unknown) notes.push(unknown + ' outside the catalog');
          if (scan.skipped) notes.push(scan.skipped + ' could not be checked');
          node(results, 'p', notes.join(' · ') + '. Review these JARs separately before starting Minecraft.', 'warning');
        }
      }
      const required = new Set(found.filter(f => f.required).map(f => f.id));
      if (extra.length) {
        node(results, 'h3', extra.some(row => row.file.type === 'world') ? 'Files outside the mod checklist' : 'Server files and client HUDs');
        const list = node(results, 'ul');
        for (const row of extra) {
          const li = node(list, 'li');
          extraLabel(node(li, 'div'), row.file, {game, loader});
          const notes = [];
          if (row.required !== undefined) notes.push(row.required ? 'Listed in manifest' : 'Optional in manifest');
          if (row.bundled) notes.push('Bundled in mods' + (row.bundled > 1 ? ' × ' + row.bundled : ''));
          const limit = fileLoaders.find(c => c.id === row.file.id);
          if (limit) notes.push(limit.needs);
          node(li, 'small', notes.join(' · '));
          if (row.bundled && (row.file.type === 'art' || row.file.type === 'hud-art')) node(li, 'span', 'Artwork in mods. Restore the .zip extension.', 'warning');
        }
        const active = extra.filter(row => row.required || row.bundled);
        extraHelp(results, active.map(row => row.file), {profile:{game, loader, loaderVersion}, mods:required});
      }
      if (atelier) {
        const note = message(results, 'These file IDs match ');
        link(note, 'Grand Workshop Atelier #' + atelier, '/projects/grand-workshop-atelier/#file-' + atelier);
        note.append('. Keep the pack’s versions together for an existing world or server. ');
        link(note, 'Check installed JARs', '/pair/?atelier=' + atelier);
        note.append(' · ');
        link(note, 'Choose a worktable recipe', 'https://wiki.mcmods.esmp.app/mods/grand-workshop-atelier/?pack=' + atelier + '#pick-a-piece');
        note.append(' · ');
        link(note, 'Check the original pack', 'https://wiki.mcmods.esmp.app/mods/grand-workshop-atelier/?pack=' + atelier + '#match-your-pack');
        const fieldCase = Object.values(data.extras).find(item=>item.fieldCaseRoutes?.[atelier]);
        if (fieldCase && !host.checked) {
          note.append(' · ');
          link(note,'Porter kit artwork for this client pack',fieldCase.fieldCaseRoutes[atelier]);
        }
        const arrows = Object.values(data.extras).find(item => item.arrowRoutes?.[atelier]);
        if (arrows && !host.checked) {
          note.append(' · ');
          link(note, 'Floor Marker Arrows for this client pack', arrows.arrowRoutes[atelier]);
        }
        const language = Object.values(data.extras).find(item => item.germanRoutes?.[atelier]);
        if (language && !host.checked) {
          note.append(' · ');
          link(note, 'German names for this client pack', language.germanRoutes[atelier]);
        }

      }
      showPairWarnings(results, mismatches);
      showLibraryConflicts(results, conflicts);
      showPackWarnings(results, packs);
      showApiIssues(results, apiIssues);
      const loaderIssues = fileLoaders.filter(c => c.text);
      for (const {id, text} of loaderIssues) {
        node(results, 'p', text, 'warning').dataset.fileLoaderIssue = id;
      }
      for (const {id, text, pick} of dependencyIssues) {
        const note = node(results, 'p', text, 'warning');
        note.dataset.exportDependency = id;
        if (pick) {
          const info = lookup.index.get(pick);
          note.append(' ');
          link(note, 'Review file #' + pick, info.details || info.path + '#file-' + pick);
        }
      }
      const displayed = new Set(mismatches.concat(conflicts, packs, apiIssues, loaderIssues, dependencyIssues).map(w => w.text));
      for (const issue of issues) {
        if (!displayed.has(issue)) node(results, 'p', issue, 'warning');
      }
      if (outside) message(results, outside + (outside === 1 ? ' entry was' : ' entries were') +
        ' left out. This catalog covers Pixistone mods, selected libraries and packs. Check the other files and their requirements separately.');
      showAshes(results, new Set(found.map(f => f.id)));
      showCarryUpgrade(results, required);
      showShulkerAdvice(results, required);
      const allIds = new Set(found.map(f => f.id));
      for (const entry of scan.included || []) if (entry.nameIssue) allIds.add(entry.id);
      pendingDyes(results, allIds, required, true);
      showItemAdvice(results, required);
      showWorktableNames(results, required);
      warnAboutLibraries(results, required, pair);
      profileRequirements(results, requirements(data, pair, plan), loaderVersion, displayed.size > 0);
      showWorkshopTips(results, required, 'Workshop tips for this export', !plan);
      showHearth(results, required, atelier);
      showCultivation(results, required, atelier);
      showPorter(results, required, atelier);
      showSignalworks(results, required, atelier);
      showPassageways(results, required, atelier);
      if (plan) showCinderStart(results, required);
      const picked = new Set(plan ? [...plan.mods.map(m => m.id), ...plan.libraries] : []);
      const items = (heading, list, original) => {
        if (!list.length) return;
        node(results, 'h3', heading);
        const ul = node(results, 'ul');
        for (const id of list) {
          const info = lookup.index.get(id);
          const li = node(ul, 'li');
          if (original) li.dataset.profileId = id;
          else li.dataset.profilePick = id;
          link(li, info.title + ' · #' + id, info.details || info.path + '#file-' + id);
          let hint = data.libraries[id] ? 'Library' : data.extras[id] ? 'Resource pack' : 'Mod';
          if (original && !required.has(id)) hint = 'Optional in export';
          else if (original && plan && picked.has(id)) hint = 'Same file in checklist';
          else if (original && info.pairs && !info.pairs.includes(pair)) {
            hint = info.pairs.map(p => p.split('|').join(' · ')).join(' / ');
          } else if (original && data.history[id]) hint = 'Earlier release';
          else if (!original && data.builds[id]?.hint) hint = data.builds[id].hint;
          const limit = original && fileLoaders.find(c => c.id === id);
          if (limit) hint += ' · ' + limit.needs;
          if (original && bundled.has(id)) {
            li.dataset.bundledId = id;
            if (found.some(f => f.id === id && f.both)) hint = 'Also listed in the manifest · ' + hint;
          }
          node(li, 'small', hint);
          carryHint(li, id);
          bindleNote(li, id);
        }
      };
      items(bundled.size ? 'In the manifest' : 'In the export', found.filter(f => !bundled.has(f.id)).map(f => f.id), true);
      items('Bundled in the ZIP', [...bundled], true);
      if (plan) {
        if (plan.preferredApi) message(results, hudNote(plan.preferredApi));
        const additions = [...picked].filter(id => !required.has(id));
        items('Different or additional files in the checklist', additions, false);
        message(results, bundled.size
          ? 'Use a separate profile for the current releases. The checklist includes recognized bundled mods and their required libraries.'
          : 'Use the current releases in a separate profile. Only recognized required mods and their dependencies carry over.');
        const query = new URLSearchParams({game, loader, mods:choices.join(',')});
        if (plan.preferredApi) query.set('api', plan.preferredApi);
        const a = link(results, host.checked ? 'Open current player checklist' : 'Open current checklist', '/install/?' + query + '#downloads', 'button');
        a.dataset.profilePlan = '';
      }
    }
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      reset();
      const token = revision;
      clear.hidden = false;
      status.textContent = 'Reading the file list and checking bundled JARs…';
      let scan;
      try {
        const reader = window.readPackManifest;
        if (!reader) throw new Error('Reload this page to load the file reader.');
        scan = reader.inspect
          ? await reader.inspect(file, pins, () => token === revision)
          : {text:await reader(file), zip:true, inspected:false, included:[], skipped:0};
      } catch (error) {
        if (token === revision) status.textContent = error.message;
        return;
      }
      if (token !== revision) return;
      let profile;
      try { profile = analyzeProfile(scan.text, data, scan); }
      catch (error) {
        status.textContent = error.message;
        return;
      }
      display(profile, scan);
    });
    clear.addEventListener('click', () => { reset(); input.focus(); });
    window.addEventListener('pagehide', reset);
  }

  function revealCheck() {
    if (location.hash === '#verify' && expected.length) {
      $('verify').open = true;
      $('verify').scrollIntoView?.({block:'start'});
    } else if (location.hash === '#profile') {
      $('profile').open = true;
      $('profile').scrollIntoView?.({block:'start'});
    } else if (location.hash === '#find') {
      $('find').open = true;
      $('find').scrollIntoView?.({block:'start'});
    } else if (location.hash === '#check' || location.hash === '#owned-files') {
      $('check').open = true;
      $('check').scrollIntoView?.({block: 'start'});
    }
  }
  window.addEventListener('hashchange', revealCheck);
  // The HUD is optional. Its API requirement still matters when the player
  // includes it in the same folder as the files in this checklist.
  function verifyHud(huds, libraries, current) {
    if (!huds.size) return;
    const suggested = hudApi(data, pair(), huds);
    const old = suggested && expected.find(id => data.libraries[id]?.project === 306612 && id !== suggested);
    const active = [...libraries, ...Array.from(huds, file => file.id)];
    const issues = apiConflicts(data, active, pair(), null, {libraries:expected});
    if (!old && !issues.length) return;
    const box = document.createElement('div');
    box.id = 'verify-hud';
    $('progress').after(box);
    showApiIssues(box, issues);
    if (old) {
      if (!issues.some(issue => issue.id === old)) {
        node(box, 'p', 'This checklist uses Fabric API #' + old + ', which is too old for the selected Cinder Heart HUD. ' + hudNote(suggested), 'warning');
      }
      message(box, hudPurpose(data, expected) + ' If you keep the HUD, use only one Fabric API file.');
      const apply = node(box, 'button', 'Use compatible Fabric API', 'plain');
      apply.type = 'button';
      apply.addEventListener('click', () => {
        if (current !== revision) return;
        preferredApi = suggested;
        render(true);
        $('downloads').focus();
      });
    }
    return old;
  }
  function clearFileCheck() {
    $('files').value = $('progress').textContent = '';
    $('verify-hud')?.remove();
    $('results').replaceChildren();
    $('missing-files').replaceChildren();
    $('missing').hidden = $('verify-clear').hidden = true;
  }
  $('verify-clear').addEventListener('click', () => {
    revision++;
    clearFileCheck();
    $('files').focus();
  });
  window.addEventListener('pagehide', () => {
    revision++;
    clearFileCheck();
  });
  $('files').addEventListener('change', async event => {
    const current = ++revision;
    const files = Array.from(event.target.files);
    const progress = $('progress'), results = $('results');
    clearFileCheck();
    if (!files.length) return;
    $('verify-clear').hidden = false;
    if (!window.crypto?.subtle) {
      progress.textContent = 'File checks need a secure connection and a browser with Web Crypto.';
      return;
    }
    const required = [...$('required').children];
    // Recognize an older API left beside the current one without counting it
    // as a match. Only check the small set relevant to this target's HUD.
    const huds = new Set(), libraries = new Set(), related = new Set();
    if (!host.checked) for (const file of Object.values(data.serverFiles.items)) {
      const rule = data.apiRules[file.id];
      if (file.type !== 'hud' || !rule || file.loader !== loader.value || !file.games.includes(game.value)) continue;
      for (const id of [...rule.bad, ...rule.good, ...rule.wrongLoader, ...rule.wrongProvider]) related.add(id);
    }
    const newFieldTools = expected.find(n => data.extras[n]?.slot === 'fieldToolsPackId');
    const oldBottles = host.checked ? [] : Object.keys(data.extras).map(Number)
      .filter(n => data.extras[n].bottleUpdate && expected.includes(data.extras[n].bottleUpdate));
    const oldFieldTools = newFieldTools && !host.checked ?
      Object.keys(data.extras).map(Number).filter(n => data.extras[n].previousFieldTools) : [];
    const candidates = host.checked ? [...expected, ...data.clientOnly, ...Object.keys(data.extras).map(Number)] :
      [...new Set([...expected, ...related, ...oldFieldTools, ...oldBottles])];
    const sizes = new Set(candidates.map(n => data.pins[n][0]));
    const found = new Set(), ready = new Set();
    for (const [index,file] of files.entries()) {
      progress.textContent = 'Checking file '+(index+1)+' of '+files.length+'…';
      let matches = [];
      let note = 'No match in this plan', advice = '';
      try {
        if (sizes.has(file.size) || other.sizes.has(file.size)) {
          const result = await checkFile(file, data.pins, candidates, () => current === revision);
          if (current !== revision) return;
          matches = result.matches;
          if (result.extra) {
            const li = node(results, 'li', '', 'unmatched');
            node(li, 'bdi', file.name);
            extraLabel(node(li, 'div'), result.extra, {game:game.value, loader:loader.value});
            advice = filenameAdvice(file.name, null, result.extra);
            const extra = result.extra;
            if (extra.type === 'hud-art') {
              node(li,'span',advice || 'For players with the optional Server Edition HUD. Put this ZIP in resourcepacks/.');
              continue;
            }
            if (extra.type === 'world') {
              if (!extra.companions.some(n => expected.includes(n))) {
                node(li,'span','No matching ' + worldMod(extra) + ' file in this plan. Keep this data pack out of mods.');
                continue;
              }
              const duplicate = found.has(extra.id);
              found.add(extra.id);
              if (!advice) {
                ready.add(extra.id);
                li.classList.remove('unmatched');
              }
              const tip = 'Only the world host puts one matching ZIP in the world’s datapacks/ folder. Joining players skip it.';
              node(li,'span',(duplicate ? 'Duplicate. ' : '') + tip + (advice ? ' ' + advice : ''));
              continue;
            }
            if (!host.checked && !advice && extra.type === 'hud' && data.apiRules[extra.id] &&
                extra.loader === loader.value && extra.games.includes(game.value)) huds.add(extra);
            if (advice) node(li, 'span', advice);
            link(li, 'Check separately', '#check');
            continue;
          }
        }
      } catch {
        note = 'Unable to read or check this file';
      }
      if (current !== revision) return;
      for (const id of matches) {
        if (related.has(id) && !filenameAdvice(file.name, id)) libraries.add(id);
      }
      const oldBottle = matches.find(id => oldBottles.includes(id));
      if (oldBottle) {
        const previous = node(results,'li','','unmatched');
        node(previous,'bdi',file.name);
        previous.append(' — Archived Bottles and Dyes 0.0.1. Disable this ZIP. Only enable ');
        link(previous,'Bottles and Dyes 0.0.2',data.extras[data.extras[oldBottle].bottleUpdate].details);
        previous.append(' for Fabric 1.19.2 to fix the Starlight Potion liquid.');
        continue;
      }
      if (matches.some(id => oldFieldTools.includes(id))) {
        const previous = node(results,'li','','unmatched');
        node(previous,'bdi',file.name);
        previous.append(' — Older Field Tools 0.0.1. Disable this ZIP before enabling the optional ');
        link(previous,'Field Tools 0.0.2 for this setup',data.extras[newFieldTools].details);
        previous.append('. Keep Field Tools above Tool Joints.');
        continue;
      }
      if (!host.checked) matches = matches.filter(id => expected.includes(id));
      if (host.checked && matches.some(n => data.clientOnly.includes(n) || data.extras[n])) {
        const only = data.extras[matches[0]] ? 'resourcepacks' : 'mods';
        node(results,'li',file.name+' — Player only. Put this in the player’s '+only+' folder. Leave it off the server.','unmatched');
        continue;
      }
      if (matches.length) {
        const duplicate = matches.every(n => found.has(n));
        advice = filenameAdvice(file.name, matches[0]);
        note = (duplicate ? 'Duplicate of ' : advice ? 'Contents match ' : 'Matches ') + matches.map(n => '#'+n).join(', ');
        if (duplicate) note += '. Keep one copy with the correct filename';
        if (advice) note += '. ' + advice;
        for (const n of matches) {
          found.add(n);
          if (!advice) ready.add(n);
        }
      }
      node(results,'li',file.name+' — '+note,matches.length && !advice ? '' : 'unmatched');
    }
    // Use the resolved rows so shared libraries and automatic Core picks appear once.
    const oldApi = verifyHud(huds, libraries, current);
    const missing = required.filter(row => !found.has(Number(row.dataset.file)));
    for (const row of missing) {
      const id = row.dataset.file;
      const item = node($('missing-files'), 'li');
      const name = row.querySelector('h3').textContent;
      if (+id === oldApi) {
        item.textContent = name + ' · #' + id + ' is incompatible with the HUD. Choose the compatible API above or leave out the separate HUD.';
        continue;
      }
      link(item, 'Download ' + name + ' · #' + id, row.querySelector('a.button').href);
      if (data.builds[id]?.filename) node(item, 'small', data.builds[id].filename);
    }
    $('missing').hidden = !missing.length;
    // Renaming is enough for matching bytes. Only offer downloads for missing files.
    const matched = required.filter(row => ready.has(Number(row.dataset.file))).length;
    const rename = found.size - ready.size;
    progress.textContent = matched+' of '+required.length+' required files matched. '+(ready.size-matched)+' optional.' +
      (rename ? ' Rename '+rename+(rename === 1 ? ' file' : ' files')+' before installing.' : '') +
      ($('verify-hud') ? ' Check the Cinder Heart HUD and Fabric API before launching.' : '');
  });
  async function copy(text, label) {
    const current = revision;
    $('copy-fallback').hidden = true;
    try {
      await navigator.clipboard.writeText(text);
      if (current === revision) $('copy-result').textContent = label;
    } catch {
      if (current !== revision) return;
      $('copy-result').textContent = 'Select and copy the text below.';
      const manual = $('copy-fallback');
      manual.value = text;
      manual.hidden = false;
      manual.focus();
      manual.select();
    }
  }
  $('share').addEventListener('click',() => copy(planURL().href,'Link copied. It opens these choices with the current files.'));
  $('copy-list').addEventListener('click',() => copy(lines.join('\n'),'File names, IDs and download links copied.'));
  $('clear').addEventListener('click',() => {
    selected.clear();
    pending.clear();
    if (!host.checked) $('player').checked = true;
    preferredApi = undefined;
    render(true);
    game.focus({preventScroll:true});
  });
  game.addEventListener('change',() => render(true));
  loader.addEventListener('change',() => render(true));
  for (const radio of [$('player'), host]) radio.addEventListener('change',() => render(false));
  setup();
  setupFinder();
  setupProfileCheck();
  render(true,false);
  $('planner').hidden = false;
  revealCheck();
})();
