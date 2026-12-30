"""Build the server download picker using the same tested pairs as the file library."""
import json
import re
from collections import defaultdict
from datetime import datetime
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
# The Cinder Server Edition guide documents reuse of the earlier artwork on Paper 0.0.5.
REUSED = {10018358: 9747630, 10018380: 9747796}
# Early listings omitted Java tags. These are server runtimes from the installation guides.
RUNTIMES = {
    9751674: {"1.20.1": 17, "1.20.2": 17, "1.20.4": 17, "1.21.1": 21, "26.3": 25},
    9740541: {"26.1.2": 25}, 9740555: {"26.1.2": 25}, 9740563: {"26.1.2": 25},
}
HEARTS = json.loads((ROOT / "tools/server-hearts.json").read_bytes())
LABELS = {1823067: "Cinder Tyrant", 1822031: "Heedless Horticulture", 1822067: "Useful Stuff"}


def asset(suffix):
    path = f"assets/server-plan.{suffix}"
    data = (ROOT / path).read_text(encoding="utf-8").encode()
    return f"/{path}?v={sha256(data).hexdigest()[:12]}"


def link(file, kind):
    url = urlparse(file["downloadUrl"])
    if (url.scheme != "https" or url.netloc != "www.curseforge.com" or
            not url.path.endswith(f'/download/{file["id"]}') or url.query or url.fragment or
            file["channel"] != "Release" or not file["filename"].endswith(kind)):
        raise ValueError(f'Check release {file["id"]} before listing')
    return file["downloadUrl"]


def artwork(file, pair, index):
    ids = {pack["id"] for pack, pairs in file.get("serverArtwork", []) if pair in pairs}
    extra = REUSED.get(file["id"])
    if extra:
        ids.add(extra)
    expected = file.get("serverArtworkByGame", {}).get(pair[0], file.get("optionalPackId"))
    if len(ids) != 1 or (expected and expected not in ids):
        raise ValueError(f'Check artwork for {file["id"]} on {pair}')
    pack = index[ids.pop()][1]
    if pair[0] not in pack["gameVersions"] or not pack.get("hosting"):
        raise ValueError(f'Check the game version and hosting for pack {pack["id"]}')
    return pack


def pack_offer(pack, project, wiki):
    """Use the exact published ZIP. A CurseForge download page cannot be used in config.yml."""
    info = pack["hosting"]
    name = pack["filename"]
    if info["pack"] != pack["id"] or not re.fullmatch(r"[a-zA-Z0-9._-]+[.]zip", name):
        raise ValueError(f"Check server artwork {pack['id']}")
    direct = f"{wiki}/assets/{name}" if project == 1823067 else info["directUrl"]
    url = urlparse(direct)
    if (url.scheme != "https" or url.netloc not in {"wiki.mcmods.esmp.app", "edge.forgecdn.net", "mediafilez.forgecdn.net"}
            or url.query or url.params or url.fragment or not url.path.endswith("/" + name)
            or not re.fullmatch(r"[0-9a-f]{40}", info["sha1"])):
        raise ValueError(f"Check server offer for {pack['id']}")
    return dict(name=name, url=link(pack, ".zip"), direct=direct, sha1=info["sha1"])


BLANK_CINDER_OFFER = (10018358,10018380,9982849,9983452,9983457,9983605,9982866)


def details(project, file, game, engine):
    notes = []
    if file["id"] in (9751674, 10018331):
        notes.append("Plant generation starts enabled in new chunks. Check generation.enabled before exploring.")
    if file["id"] == 10020665 and game != "1.20.1":
        notes.append(f'The filename says 1.20.1. This JAR is also listed for {game}. Use the matching artwork shown here.')
    if project["id"] == 1823067:
        notes.append("Empty both hands of Hearts and Kiln Shards before opening chests or doors. A right-click can spend them.")
    if file["id"] in BLANK_CINDER_OFFER:
        notes.append("Set the pack URL and SHA-1 before using /cindertyrant pack.")
    if file["id"] == 9740555:
        notes.append("Choose the file marked Bukkit for CraftBukkit 26.1.2.")
    if str(file["id"]) in HEARTS:
        notes.append("After respawning, let your health bar settle before equipping a Cinder Heart. Using it too soon can cost you the item.")
    if file["id"] in (9977317, 9974886):
        notes.append("On this build, direct fireball hits and campfires still deal normal damage.")
    server = file.get("serverBuildsByGame", {}).get(game, {})
    if engine == "Paper" and server.get("paperChannel") == "alpha":
        notes.append(f'Tested on Paper build {server["paper"]}, an alpha build.')
    return " ".join(notes)


# Reuse only reviewed plugin/HUD combinations. Some client releases are
# attached to earlier builds, and two shared JARs need different APIs per game.
HEART_DISPLAYS = {
    10018358: (9747631, 9859252), 9982849: (9747631, 9859252),
    10018380: (9861382, 9967064), 9982866: (9861382, 9967064),
    10018385: (10226097,),
    10227122: (9979170,), 9984121: (9979170,),
    10227132: (9979172,), 9974886: (9979172,),
    10227144: (9977946,), 9977317: (9977946,),
    10227148: (9979632,), 9984337: (9979632,),
    10227676: (9981268,), 9982465: (9981268,),
    10226851: (10227275,),
}


def heart_displays(plugin_id, game, index):
    options = []
    for key in HEART_DISPLAYS.get(plugin_id, ()):
        project, hud = index[key]
        if (project["id"] != 1823067 or hud["role"] != "Optional client HUD" or
                hud["environments"] != ["Client"] or game not in hud["gameVersions"]):
            raise ValueError(f"Review Heart HUD {key} for {plugin_id} on {game}")
        loader, = hud["loaders"]
        choice = dict(id=key, loader=loader, runtime=hud["runtimeVersion"],
                      name=hud["filename"], url=link(hud, ".jar"))
        if loader == "Fabric":
            dependency, = hud["dependencies"]
            api = dependency["filesByGame"][game] if "filesByGame" in dependency else dependency
            root = "https://www.curseforge.com/minecraft/mc-mods/fabric-api"
            if (dependency["projectId"] != 306612 or dependency["relation"] != "Required dependency" or
                    api["fileUrl"] != f'{root}/files/{api["fileId"]}' or
                    not api["fileLabel"].endswith("+" + game)):
                raise ValueError(f"Check the Fabric API for HUD {key} on {game}")
            choice["api"] = dict(id=api["fileId"], name=api["fileLabel"], url=f'{root}/download/{api["fileId"]}')
        elif loader not in ("Forge", "NeoForge") or hud["dependencies"]:
            raise ValueError(f"Review client loader and dependencies for HUD {key}")
        options.append(choice)
    return options


def selections(files, index, env):
    # Choose only after narrowing to an exact pair. A newer Paper build can coexist
    # with a different current Spigot or CraftBukkit file for the same project.
    candidates = defaultdict(lambda: defaultdict(list))
    for file in files:
        project = index[file["id"]][0]
        if file["channel"] == "Release" and file["role"] == "Primary" and project["kind"] == "Server plugin":
            for game, server in env["version_pairs"](file):
                candidates[game, server][project["id"]].append(file)
    projects, jars, packs, plans = {}, {}, {}, []
    for (game, server), options in sorted(candidates.items(), key=lambda item: env["natural"](item[0][0]), reverse=True):
        picks, runtimes = [], set()
        for pid, available in sorted(options.items(), key=lambda row: LABELS[row[0]]):
            jar = max(available, key=lambda f: (datetime.fromisoformat(f["date"].replace("Z", "+00:00")), f["id"]))
            jid = jar["id"]
            project = index[jid][0]
            pack = artwork(jar, (game, server), index)
            if jar["java"]:
                tag, = jar["java"]
                runtimes.add(int(tag.removeprefix("Java ")))
            else:
                runtimes.add(RUNTIMES[jid][game])
            version = re.search(r"-(\d+\.\d+\.\d+)(?:-mc|\.jar$)", jar["filename"])
            if not version or jar["dependencies"]:
                raise ValueError(f"Check plugin requirements for {jid}")
            projects[pid] = dict(name=LABELS[pid], slug=project["slug"], image=env["cover_preview"](project)[0],
                                 wiki=f'{env["WIKI"]}/mods/{env["guide_slug"](project)}/')
            jars[jid] = dict(project=pid, version=version.group(1), name=jar["filename"], url=link(jar, ".jar"))
            if pid == 1823067:
                jars[jid]["relicArtworkRoutes"] = jar["relicArtworkRoutes"]
            packs[pack["id"]] = pack_offer(pack, pid, env["WIKI"])
            pick = dict(jar=jid, pack=pack["id"], note=details(project, jar, game, server))
            if pid == 1823067 and (huds := heart_displays(jid, game, index)):
                pick["huds"] = huds
            picks.append(pick)
        java, = runtimes
        plans.append(dict(game=game, server=server, java=java, picks=picks))
    return dict(projects=projects, jars=jars, packs=packs, plans=plans, hudArtwork=env["hud_artwork"](index))


def panel(files, index, env):
    data = json.dumps(selections(files, index, env), ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    return f'''<section data-server-plan hidden aria-label="Server setup">
<p role="status" data-plan-status></p>
<div data-choices></div>
<div data-selection hidden>
<div class="sp-heading"><h3 data-plan-title></h3><span data-java></span></div>
<p class="sp-intro">Choose your plugins. Copy the checklist for these exact files or share a link that follows the latest releases.</p>
<ul data-plan-rows></ul>
<div class="sp-install">
<p data-install-note>Back up your world and plugin settings. Test on a copy first. Stop the server, put one JAR per plugin in <strong>plugins</strong>, remove older copies of those JARs and restart.</p>
<p data-art-note></p>
<details data-pack-setup hidden>
<summary>Offer the pack on join <span data-config-label></span></summary>
<div class="sp-config-body">
<p data-config-guide>Start the plugin once, then stop the server. Update the matching keys in the file below. Keep your other settings and avoid duplicate keys.</p>
<label for="sp-config" data-config-path></label>
<textarea id="sp-config" data-config rows="5" readonly spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
<div class="sp-config-actions"><button type="button" class="button" data-copy-config>Copy settings</button><span data-config-status role="status"></span></div>
<p data-config-help></p>
</div>
</details>
<p class="sp-checks"><a data-check>Check your files</a><a data-combine hidden>Combine artwork</a></p>
</div>
<div class="sp-share"><button type="button" class="button" data-copy-list>Copy checklist</button>
<button type="button" class="button" data-copy-plan>Copy setup link</button>
<input aria-label="Setup link" data-plan-link readonly spellcheck="false">
<span role="status" data-copy-result></span></div>
<textarea aria-label="Server checklist" data-plan-list readonly hidden spellcheck="false"></textarea>
</div>
</section>
<script type="application/json" data-server-data>{data}</script>
<noscript><p>Enable JavaScript to filter and share a setup. You can also use the full list below. Stop the server, place one matching JAR per plugin in the plugins folder and restart.</p></noscript>
<h3 class="sp-history">Release history</h3>'''
