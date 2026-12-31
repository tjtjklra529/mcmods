"""Publish only the same downloads used by the catalog cards and exact server plans."""
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]


def asset(extension):
    name = "assets/picker." + extension
    rev = hashlib.sha256((ROOT / name).read_text(encoding="utf-8").encode()).hexdigest()[:12]
    return "/" + name + "?v=" + rev


def required_files(file, index, relations):
    """Keep the per-release pins, including APIs that differ at the same game version."""
    links = {}
    core = False
    for dep in file.get("dependencies") or []:
        if str(dep.get("relation", "")).lower() not in relations:
            continue
        label, target, key = dep["fileLabel"], dep["fileUrl"], dep["fileId"]
        if dep["projectId"] == 1700306:
            core = True
            # Use the same tested worktable name fix as the full install instructions.
            if file["id"] in (9975843, 9971993, 9982022) and key == 9858219:
                key = 10018941
                owner, english = index[key]
                assert owner["id"] == dep["projectId"] and english["edition"] == "Core"
                assert english["runtimeVersion"] == file["runtimeVersion"] == "Forge 52.1.20"
                label, target = label + " (English r1)", english["pageUrl"]
        if (not label.strip() or dep.get("filesByGame") or not isinstance(key, int)
                or not re.fullmatch(r"https://www\.curseforge\.com/minecraft/mc-mods/[a-z0-9-]+/files/" + str(key), target)
                or target != dep["pageUrl"] + "/files/" + str(key)):
            raise ValueError(f'Check version-specific requirement for {file["id"]}')
        links[key] = [label, target]
    return list(links.values()), core


def optional_packs(file, game, loader, index, install):
    """Require a planner match and a verified connection to this player release."""
    number = file["id"]
    result = []
    for key in install["builds"].get(number, {}).get("optional", []):
        extra, pack = install["extras"][key], index[key][1]
        water = pack.get("waterNames", {}).get("profiles", {}).get(game, {})
        # This Forge update only changed mods.toml. All item models match the pack's parent.
        same_art = (number == 9983805 and key == 9975969
                    and file.get("previousCultivationFileId") == pack["parentId"] == 9975842)
        if (number != pack["parentId"] and number not in pack.get("compatibleModFileIds", [])
                and number != water.get("fileId") and not same_art):
            continue
        # Standalone Companions and Complete use different field names for Porter Toolbox.
        if (number not in extra["companions"] or extra["url"] != pack["downloadUrl"]
                or pack["role"] != "Resource pack" or pack["channel"] != "Release"
                or game not in pack["gameVersions"] or loader not in pack["loaders"]
                or ("testedPlatforms" in pack and [game, loader] not in pack["testedPlatforms"]+pack.get("checkedPlatforms",[]))
                or ("staticPlatforms" in pack and [game, loader] not in pack["staticPlatforms"])):
            raise ValueError(f'Check optional pack {key} for {number}')
        result.append([extra["name"], extra["url"]])
    return result


def runtime_label(install, file, game, platform):
    """Match the planner for one mod. Check every choice against its full dependency plan in tests."""
    pair, ident = game + "|" + platform, str(file["id"])
    if file["id"] not in install["rows"][pair].values():
        raise ValueError(f'No install plan for {ident} on {pair}')
    rules = install["runtime"]
    java, floor, ceiling = rules["overrides"].get(pair, {}).get(ident, rules["mods"][ident])
    name = "Fabric Loader" if platform.endswith("Fabric") else "Quilt Loader" if platform == "Quilt" else platform
    if not floor:
        version = " " + rules["examples"][pair]
    elif ceiling == floor:
        version = " " + floor + " only"
    else:
        version = " " + floor + "+" + (" (below " + ceiling + ")" if ceiling else "")
    return f"{name}{version} · Java {java}"


def choices(projects, index, env, install):
    plan = env['SERVER_PLAN']['selections']([f for _, f in index.values()], index, env)
    pairs = {}
    servers = {}
    for setup in plan["plans"]:
        servers[(setup["game"], setup["server"])] = setup["java"]
        for pick in setup["picks"]:
            key = (pick['jar'], setup['game'], setup['server'])
            assert key not in pairs
            pairs[key] = pick["pack"]
    result = {}
    for p in projects:
        project = dict(name=p["name"], kind=env["label"](p["kind"]), route=env["local_route"](p),
                       image=env["cover_preview"](p)[0], choices=[], files={})

        def include(file):
            addr = urlparse(file["downloadUrl"])
            if (addr.scheme != "https" or addr.netloc != "www.curseforge.com" or
                    not addr.path.endswith("/download/" + str(file["id"])) or addr.query or addr.fragment):
                raise ValueError(f'Unrecognized download for {file["id"]}')
            links, core = required_files(file, index, env["REQUIRED_RELATIONS"])
            item = dict(url=file["downloadUrl"], name=file["filename"], channel=file["channel"], needs=bool(links))
            if links:
                item["requires"] = links
            if core:
                item["addon"] = True
            project["files"][file["id"]] = item
            return item
        by_url = {f["downloadUrl"]: f for f in p["files"]}
        editions = ("Complete", "Core") if p["id"] == 1700306 else ("",)
        for edition in editions:
            for game, platform, address, _, _ in env['card_downloads'](p, edition):
                file = by_url[address]
                item = include(file)
                key = f'{file["id"]}|{game}|{platform}'
                if p["kind"] == "Mod":
                    label = runtime_label(install, file, game, platform)
                elif p["kind"] == "Server plugin":
                    label = f'Server Java {servers[(game, platform)]}'
                elif p["kind"] == "Modpack":
                    java, = file["java"]
                    label = file["runtimeVersion"] + " · " + java
                else:
                    label = None
                if label:
                    project.setdefault("profiles", {})[key] = label
                if p["id"] in (1699936,1720494,1821928):
                    notes = []
                    n = file["id"]
                    if p["id"] == 1720494:
                        notes.append(["Moving a world", install["carryUpgrade"], "https://mcmods.esmp.app/cargo/", "Check a legacy backup"])
                    if n in sum(install["shulkerAdvice"]["versions"].get(game,[]),[]):
                        notes.append(["Using IDEAS with Carry & Quarry?", install["shulkerAdvice"]["pair"],
                                      "https://wiki.mcmods.esmp.app/mods/"+p["slug"]+"/#shulker-boxes-and-dyes", "Dye guide"])
                    for rule in install["itemAdvice"]:
                        if n in rule["files"]:
                            notes.append([rule["title"],rule["text"],rule["url"],rule["label"]])
                    if notes:
                        item["inventoryNotices"]=notes

                pack = None
                if p["kind"] == "Server plugin":
                    pack = pairs.pop((file["id"], game, platform))
                    artwork = include(index[pack][1])
                    if p["id"] == 1823067:
                        project["hudArtwork"] = install["hudArtwork"]
                        item["relicArtworkRoutes"] = file["relicArtworkRoutes"]
                        # Some versions share a HUD JAR but need different Fabric API files.
                        huds = env["SERVER_PLAN"]["heart_displays"](file["id"],game,index)
                        clients = project.setdefault("heartClients", {})
                        if clients.setdefault(game, huds) != huds:
                            raise ValueError(f'Check client HUDs for {game} on {platform}')
                        item["blankPack"] = file["id"] in env["SERVER_PLAN"]["BLANK_CINDER_OFFER"]
                        if pack in (9747793,9747796):
                            artwork["sharedName"] = {9747793:"1.20.4",9747796:"1.21.1"}[pack]
                            assert artwork["name"].endswith("-mc"+artwork["sharedName"]+".zip")
                elif p["id"] == 1700495 and file.get("serverPackIds"):
                    # The hosting ZIP is an alternative, never a two-tab plugin download.
                    server_id, = file["serverPackIds"]
                    owner, server = index[server_id]
                    client = next(a for a in install["atelier"] if a["id"] == file["id"])
                    if (owner["id"] != p["id"] or server["parentId"] != file["id"]
                            or server["role"] != "Server pack" or server["channel"] != "Release"
                            or server["gameVersions"] != [game] or server["loaders"] != [platform]
                            or server["runtimeVersion"] != file["runtimeVersion"]
                            or sorted(m["fileId"] for m in server["bundledMods"]) != sorted(client["files"])):
                        raise ValueError(f'Check Atelier server pack {server_id}')
                    include(server)
                    item["server"] = server_id
                elif extras := optional_packs(file, game, platform, index, install):
                    item["optional"] = extras
                    if p["id"]==1720494:
                        extra=install["extras"][file["optionalPackId"]]
                        ident=str(file["id"])
                        assert extra["shapesPairs"][ident]==game+"|"+platform and extras==[[extra["name"],extra["url"]]]
                        item["shapesGuide"]=extra["shapesRoutes"][ident]
                        item["optionalHint"]=extra["shapesHints"][ident]
                    if storage := file.get("optionalStoragePackId"):
                        extra = install["extras"][storage]
                        assert [extra["name"],extra["url"]] in extras
                        item["storageGuide"] = extra["storageGuide"]
                        item["optionalHint"] = extra["hint"]
                    if marks := file.get("optionalToolMarksPackId"):
                        extra = install["extras"][marks]
                        assert [extra["name"],extra["url"]] in extras
                        item["toolMarksGuide"] = extra["toolMarksGuide"]
                        item["optionalHint"] += " Tool Marks adds 133 tool and weapon icons and shows required mining levels in English."
                    if deep := file.get("deepClustersPackId"):
                        extra=install["extras"][deep]
                        assert [extra["name"],extra["url"]] in extras
                        item["clusterGuide"]=extra["clusterRoutes"][str(file["id"])]
                        item["optionalHint"]=("Cut Blocks changes 49 storage blocks, slabs, stairs and walls. Ore Shapes covers 75 Overworld ores. "
                                              "Tool Marks adds 133 tool and weapon icons and shows required mining levels in English. "
                                              "Deep Clusters changes four Nether and End ores. Enable any combination above the mod in Resource Packs. "
                                              "If you also use an exported cluster pack, put the one you prefer higher. In-game appearance is untested.")
                    if lens := file.get("optionalLensReadingsPackId"):
                        extra = install["extras"][lens]
                        assert [extra["name"],extra["url"]] in extras
                        item["lensReadingsGuide"] = extra["lensReadingsGuide"]
                        item["optionalHint"] += " Lens Readings adds an English (US) pickaxe tier chart for all 21 materials to the Miner’s Field Guide and shortens scan messages."
                    if bottles := file.get("optionalVanillaItemsPackId"):
                        extra = install["extras"][bottles]
                        assert [extra["name"],extra["url"]] in extras
                        item["bottleGuide"] = extra["bottleRoutes"][str(file["id"])]
                        item["bottlePack"] = [extra["name"],extra["url"]]
                        assert extras.count(item["bottlePack"])==1
                        item["bottleNote"] = {
                            10758986:"For 1.19.2 use 0.0.2. Disable 0.0.1 and Colored Water Names. In-game appearance is untested.",
                            10716734:"Use only the Legacy ZIP for these items. CurseForge lists 1.21.1. Checked offline only.",
                            10715774:"Use one bottle pack. CurseForge lists 26.2. Checked offline only."
                        }[bottles]
                        item["optionalHint"] = ""
                        if water_id := file.get("optionalWaterNamesPackId"):
                            if file["id"] in install["extras"][water_id]["staticIds"]:
                                item["optionalHint"] += " Colored Water Names matches 24 missing English block names in this file. Checked offline."
                    if doors := file.get("fireboxDoorsPackId"):
                        extra = install["extras"][doors]
                        assert [extra["name"],extra["url"]] in extras
                        item["optionalHint"] = extra["hint"]
                        item["fireboxGuide"] = extra["fireboxRoutes"][str(file["id"])]
                        icons = install["extras"][file["optionalPackId"]]
                        assert [icons["name"],icons["url"]] in extras
                        item["applianceGuide"] = icons["applianceRoutes"][str(file["id"])]
                        item["optionalHint"] += " " + icons["applianceHints"][str(file["id"])]
                    if grain := file.get("grainGlazePackId"):
                        extra = install["extras"][grain]
                        assert [extra["name"],extra["url"]] in extras
                        item["optionalHint"] = (item.get("optionalHint", "") + " " + extra["hint"]).strip()
                        item["grainGuide"] = extra["grainRoutes"][str(file["id"])]
                    for tag,label in (("toolJointsPackId","Tool Joints"),("fieldToolsPackId","Field Tools")):
                        if tools := file.get(tag):
                            extra = install["extras"][tools]
                            assert [extra["name"],extra["url"]] in extras
                            item.setdefault("toolGuides",[]).append([label+" setup",extra["toolRoutes"][str(file["id"])]])
                    if file.get("fieldToolsPackId"):
                        note = "Disable Field Tools 0.0.1. Put Field Tools 0.0.2 above Tool Joints if using both."
                    elif file.get("toolJointsPackId"):
                        note = "Tool Joints keeps your existing textures. Put it below Field Tools 0.0.2 if you use Cultivation."
                    else:
                        note = ""
                    if note:
                        item["optionalHint"] = (item.get("optionalHint", "") + " " + note + " Files checked offline. Rendering is untested.").strip()
                    if names := file.get("glazingNamesPackId"):
                        extra = install["extras"][names]
                        assert [extra["name"],extra["url"]] in extras
                        item["optionalHint"] = (item.get("optionalHint", "") + " " + extra["hint"]).strip()
                        item["glazingGuide"] = extra["glazingNamesRoutes"][str(file["id"])]
                    if caps := file.get("chimneyCapsPackId"):
                        extra = install["extras"][caps]
                        assert [extra["name"],extra["url"]] in extras
                        item["optionalHint"] = (item.get("optionalHint", "") + " " + extra["hint"]).strip()
                        item["chimneyGuide"] = extra["chimneyRoutes"][str(file["id"])]
                    if caps := file.get("workshopLabelsPackId"):
                        extra = install["extras"][caps]
                        assert [extra["name"],extra["url"]] in extras
                        item["optionalHint"] = (item.get("optionalHint", "") + " " + extra["hint"]).strip()
                        item["labelGuide"] = extra["labelRoutes"][str(file["id"])]
                    if loft := file.get("climbJoineryPackId"):
                        extra = install["extras"][loft]
                        assert [extra["name"],extra["url"]] in extras
                        item["optionalHint"] = (item.get("optionalHint", "") + " " + extra["hint"]).strip()
                        item["loftGuide"] = extra["loftRoutes"][str(file["id"])]
                    if relic := file.get("cinderRelicsPackId"):
                        extra = install["extras"][relic]
                        assert [extra["name"],extra["url"]] in extras
                        item["optionalHint"] = extra["hint"]
                        item["relicGuide"] = extra["relicRoutes"][str(file["id"])]
                    if egg := file.get("emberEggPackId"):
                        info = install["extras"][egg]
                        assert [info["name"], info["url"]] in extras
                        item["optionalHint"] = info["hint"]
                        if file.get("optionalPackId") == 9972876:
                            item["optionalHint"] += " Cinder Relic Outlines can go above or below it."
                    for slot, field, target in (("optionalCinderCallsPackId","callsRoutes","callsGuide"),
                                                ("optionalPackId","outlineRoutes","outlineGuide")):
                        pack_id = file.get(slot)
                        if not pack_id or field not in install["extras"][pack_id]:
                            continue
                        extra = install["extras"][pack_id]
                        assert [extra["name"],extra["url"]] in extras
                        item[target] = extra[field][str(file["id"])]
                        item["optionalHint"] = (item.get("optionalHint", "") + " " + extra["hint"]).strip()
                if lang := file.get("germanNamesPackId") or file.get("germanClientPack"):
                    extra = install["extras"][lang]
                    if file.get("germanClientPack"):
                        assert p["id"] == 1700495 and item["server"] and "optional" not in item
                        client = next(a for a in install["atelier"] if a["id"] == file["id"])
                        assert len(set(client["files"]) & set(extra["companions"])) == 1
                        item["optional"] = [[extra["name"],extra["url"]]]
                    assert [extra["name"],extra["url"]] in item["optional"]
                    item["germanGuide"] = extra["germanRoutes"][str(file["id"])]
                    hint = extra["hint"] + (env["GERMAN_SEAT"] if file["id"] in extra["seatFallback"] else "")
                    item["optionalHint"] = (item.get("optionalHint", "") + " " + hint).strip()
                if arrows := file.get("floorMarkerArrowsPackId") or file.get("arrowClientPack"):
                    extra = install["extras"][arrows]
                    target = file.get("arrowComplete",file["id"])
                    if file.get("arrowClientPack"):
                        profile = next(a for a in install["atelier"] if a["id"]==file["id"])
                        assert p["id"]==1700495 and item["server"] and target in profile["files"]
                        item.setdefault("optional",[]).append([extra["name"],extra["url"]])
                    assert target in extra["companions"] and item["optional"].count([extra["name"],extra["url"]])==1
                    item["arrowsGuide"]=extra["arrowRoutes"][str(file["id"])]
                    status = "" if target in (9364813,9984923) else extra["arrowChecked"]
                    item["optionalHint"]=(item.get("optionalHint","")+" "+extra["hint"]+status).strip()
                if case := file.get("fieldCasePackId") or file.get("fieldCaseClientPack"):
                    extra=install["extras"][case]
                    target=file.get("toolboxComplete",file["id"])
                    key=str(file["id"])
                    if file.get("fieldCaseClientPack"):
                        assert p["id"]==1700495 and item["server"] and target==file["arrowComplete"]
                        item["optional"].append([extra["name"],extra["url"]])
                    assert target in extra["companions"] and item["optional"].count([extra["name"],extra["url"]])==1
                    item["porterGuide"]=extra["fieldCaseRoutes"][key]
                    item["porterPack"]=[extra["name"],extra["url"]]
                    item["porterHint"]=extra["fieldCaseHints"][key]
                    alternative=file.get("toolboxClientPack") or install["builds"].get(target,{}).get("porterAlternative")
                    if alternative:
                        other=install["extras"][alternative]
                        assert target in other["companions"]
                        item["porterAlternative"]=dict(pack=[other["name"],other["url"]],guide=other["toolboxRoutes"][key],hint=other["toolboxHints"][key])
                for info in install["dataPacks"].values():
                    if file["id"] not in info["companions"]:
                        continue
                    if [game, platform] not in info["platforms"]:
                        raise ValueError(f"Check the data pack on #{file['id']}")
                    option = {key: info[key] for key in ("name", "url", "details", "hint", "title")}
                    if fix := info.get("recipeRepairs", {}).get(str(file["id"])):
                        option["hint"] = fix + " " + option["hint"]
                    if info["project"] in (1699926,1821928,1821831):
                        option["setup"] = info["guide"]
                    if info.get("trapRoutes"):
                        option["setup"] = info["trapRoutes"][str(file["id"])]
                    elif info.get("glazingRoutes"):
                        option["setup"] = info["glazingRoutes"][str(file["id"])]
                    elif info.get("paintedRoutes"):
                        option["setup"] = info["paintedRoutes"][str(file["id"])]
                    elif info.get("distinctRoutes"):
                        option["setup"] = info["distinctRoutes"][str(file["id"])]
                    elif info["project"] == 1699936:
                        option["setup"] = info["guide"].replace("#", f'?file={file["id"]}#')
                    if info.get("discoveryRoutes"):
                        option["setup"] = info["discoveryRoutes"][str(file["id"])]
                    elif info["project"] == 1762839 or info["title"] == "Rope Ladder Fix":
                        setup = f'?mc={game}&loader={platform}&file={file["id"]}'
                        option["setup"] = info["guide"].replace("#", setup + "#")
                    if info["title"] == "Limestone Cuts":
                        option["setup"] = info["cutsRoutes"][str(file["id"])]
                    if info["title"] == "Glass Refining":
                        option["setup"] = info["glassRoutes"][str(file["id"])]
                        item["glassGuide"] = option["setup"]
                    if info["title"] == "Seed Nursery":
                        option["setup"] = info["nurseryRoutes"][str(file["id"])]
                        item["nurseryGuide"] = option["setup"]
                    if info["title"] == "Workshop Nameplates":
                        option["setup"] = info["nameplateRoutes"][str(file["id"])]
                    if info["title"] == "Workshop Offcuts":
                        option["setup"] = info["offcutsRoutes"][str(file["id"])]
                        item["offcutsGuide"] = option["setup"]
                    if info["title"] == "Workshop Timber":
                        option["setup"] = info["timberRoutes"][str(file["id"])]
                        item["timberGuide"] = option["setup"]
                    if info["title"] == "Mineral Packing":
                        option["setup"] = info["mineralRoutes"][str(file["id"])]
                        item["mineralGuide"] = option["setup"]
                    if info["title"] == "Quarry Recovery":
                        option["setup"] = info["recoveryRoutes"][str(file["id"])]
                        item["recoveryGuide"] = option["setup"]
                    item.setdefault("dataPacks", []).append(option)
                project["choices"].append([game, platform, edition, file["id"], pack])
        result[p["slug"]] = project
    assert not pairs
    return result


def markup(data):
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
    return f'''<script id="download-options" type="application/json">{payload}</script>
<dialog id="download-picker" aria-labelledby="pick-title">
  <header class="pick-head"><img width="58" height="58" alt=""><div><p class="kind"></p><h2 id="pick-title"></h2></div>
    <button type="button" class="pick-close" aria-label="Close download picker">×</button></header>
  <div class="pick-body">
    <label class="pick-edition">Workshop edition<select id="pick-edition"></select></label>
    <div class="pick-version"><label for="pick-game">Minecraft version</label><output for="pick-game" id="pick-version"></output></div>
    <div class="pick-track"><button type="button" aria-label="Previous version" id="pick-back">−</button>
    <input type="range" id="pick-game" min="0" step="1">
    <button type="button" aria-label="Next version" id="pick-next">+</button></div>
    <div class="pick-ends" aria-hidden="true"><span></span><span></span></div>
    <label class="pick-snap"><input type="checkbox" id="pick-snap"> Include previews</label>
    <label><span id="pick-platform">Loader</span><select id="pick-loader"></select></label>
    <div class="pick-files" aria-live="polite" aria-atomic="true"></div>
    <div class="pick-actions"><button type="button" id="pick-both" class="button" hidden>Download both on CurseForge</button>
    <a class="button" id="pick-one" target="_blank" rel="noopener noreferrer">Download on CurseForge</a></div>
    <p class="pick-tip"></p>
    <div class="pick-foot"><a id="pick-details">File details</a><a id="pick-all">All files</a></div>
  </div>
</dialog>'''


def quick(projects, h, server=False):
    options = "".join(f'<option value="{h(p["slug"])}">{h(p["name"])}</option>'
                      for p in sorted(projects, key=lambda p:p["name"].casefold())
                      if not server or p["kind"]=="Server plugin")
    label = "Server plugin" if server else "Project"
    return f'''<div class="quick-pick" hidden><h2>Quick download</h2>
    <label>{label}<select id="pick-project"><option value="">Choose a {label.lower()}</option>{options}</select></label>
    <button type="button" class="button" aria-haspopup="dialog" disabled>Download</button></div>'''
