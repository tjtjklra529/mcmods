"""Build the static download directory from the approved CurseForge file catalog."""
from __future__ import annotations

import hashlib
import runpy
import json
import re
from html import escape
from pathlib import Path
from urllib.parse import urlencode, urlparse

ROOT = Path(__file__).resolve().parents[1]
WORKSHOP_CHOICE = runpy.run_path(str(ROOT / "tools/workshop_choice.py"))
WIKI = "https://wiki.mcmods.esmp.app"
FONT_PANEL = (ROOT / "tools/font-panel.html").read_text(encoding="utf-8").strip()
FILTER_REVISION = hashlib.sha256((ROOT / "assets/filter.js").read_text(encoding="utf-8").encode()).hexdigest()[:12]
FONT_REVISION = hashlib.sha256((ROOT / "assets/font-override.js").read_text(encoding="utf-8").encode()).hexdigest()[:12]
SITE = "https://mcmods.esmp.app"
SEARCH = runpy.run_path(str(ROOT / "tools/search_metadata.py"))
DISCOVERY = runpy.run_path(str(ROOT / "tools/discovery.py"))["PREVIEWS"]
GUIDES = json.loads((ROOT / "tools/guide-map.json").read_text(encoding="utf-8"))
ORDER = [1762839, 1700306, 1720494, 1699936, 1823067, 1702292, 1822077, 1699972]


def h(value):
    return escape(str(value), quote=True)


def words(values):
    return " · ".join(map(str, values))


def url(value):
    address = urlparse(value)
    if address.scheme != "https" or address.hostname not in {"www.curseforge.com", "curseforge.com"}:
        raise ValueError(f"Unexpected project URL {value!r}")
    return h(value)


def label(kind):
    return {
        "mod": "Mod", "mods": "Mod", "modpacks": "Modpack", "modpack": "Modpack",
        "bukkit-plugins": "Server plugin", "plugin": "Server plugin",
        "resource-pack": "Resource pack", "texture-packs": "Resource pack", "resourcepack": "Resource pack",
    }.get(kind.lower(), kind[:1].upper() + kind[1:])


RELEASE_DIGESTS = json.loads((ROOT / "tools/release-digests.json").read_text(encoding="utf-8"))
ARCHIVE_TARGETS = json.loads((ROOT / "tools/archive-targets.json").read_bytes())
SERVER_PLAN = runpy.run_path(str(ROOT / "tools/server_plan.py"))
PICKER = runpy.run_path(str(ROOT / "tools/picker.py"))
PICKER_PROJECTS = {}


def archive_target(project, file):
    """Keep class-file targets separate from declared requirements and install recommendations."""
    number = file["id"]
    key = str(number)
    target = ARCHIVE_TARGETS.get(key)
    if not target:
        return ""
    java = target["java"]
    if (target["sha256"] != RELEASE_DIGESTS.get(key) or file["role"] != "Primary"
            or not file["filename"].endswith(".jar") or file["java"] or file.get("runtimeVersion")
            or java not in (17, 21, 25)):
        raise ValueError(f"Check the archived Java target for {number}")
    parts = [f"Compiled for Java {java}"]
    if project["kind"] == "Server plugin":
        # A plugin built on Java 17 can still require a newer JVM for the server itself.
        versions = SERVER_PLAN["RUNTIMES"].get(number)
        if versions:
            if set(versions) != set(file["gameVersions"]) or min(versions.values()) != java:
                raise ValueError(f"Check server runtime guidance for {number}")
            parts = [f'Server Java {v} for ' + ", ".join(g for g in versions if versions[g] == v)
                     for v in sorted(set(versions.values()))]
        else:
            parts.append("Check your server’s Java requirements too.")
    elif file["loaders"] == ["NeoForge"] and file["gameVersions"] == ["26.3"]:
        parts.append(f'NeoForge {target["loader"]}+ (below {target["below"]})')
    elif file["loaders"] == ["Fabric"]:
        if "snapshot" in target:
            if file["gameVersions"] != ["26.3 Snapshot 6"] or target["snapshot"] != "26.3-alpha.6":
                raise ValueError(f"Check the snapshot label for {number}")
            parts = [f'File declares Minecraft {target["snapshot"]} (Snapshot 6)', f"Java {java}+"]
        parts.append(f'Fabric Loader {target["loader"]}+')
    else:
        raise ValueError(f"Check the release platform for {number}")
    return f'<p class="requirements" data-archive-target="{number}">{h(words(parts))}</p>'


def release_assets():
    tags = [
        ("release-check.css", '<link rel="stylesheet" href="/assets/release-check.css?v={rev}">'),
        ("release-index.js", '<script defer src="/assets/release-index.js?v={rev}"></script>'),
        ("release-check.js", '<script defer src="/assets/release-check.js?v={rev}"></script>'),
    ]
    return "".join(tag.format(rev=hashlib.sha256((ROOT / "assets" / name).read_bytes()).hexdigest()[:12])
                   for name, tag in tags)


def release_lookup(file_index, guides):
    """Only public files with a known size and hash may identify a local download."""
    rows = []
    fingerprints = set()
    for file_id, (project, raw) in sorted(file_index.items()):
        if not release_check(raw):
            continue
        file = with_source_platforms(raw, file_index)
        digest = RELEASE_DIGESTS.get(str(file_id)) or file["sha256"]
        if digest in fingerprints:
            raise ValueError(f'Ambiguous release fingerprint for #{file_id}')
        fingerprints.add(digest)
        slug = project["slug"]
        local_route(project)
        parent = file.get("parentId")
        if parent and (file_index[parent][0]["id"] != project["id"] or file_index[parent][1]["role"] != "Primary"):
            raise ValueError(f'Check release for companion #{file_id}')
        rows.append([file_id, file["bytes"], digest, slug, label(project["kind"]), file["name"],
                     file["role"], parent, file["gameVersions"], file["loaders"], file["filename"]])
    fields = "id,bytes,sha256,slug,kind,name,role,parentId,gameVersions,loaders,filename"
    data = json.dumps(rows, separators=(",", ":"), ensure_ascii=True)
    js = ("// Published download fingerprints. Generated by tools/build.py.\n"
          f"window.PixistoneReleases={data}.map(([{fields}])=>({{{fields}}}));\n")
    js += f"window.PixistoneGuides={guides};\n"
    (ROOT / "assets/release-index.js").write_bytes(js.encode())


def release_check(record):
    known = RELEASE_DIGESTS.get(str(record["id"]))
    declared = record.get("sha256")
    if declared and known and known != declared.lower():
        raise ValueError(f'Conflicting file fingerprints for #{record["id"]}')
    digest = known or declared
    # Keep new unverified downloads available without a misleading verification button.
    if not digest:
        return ""
    if not re.fullmatch(r"[a-f0-9]{64}", digest) or not isinstance(record["bytes"], int) or record["bytes"] <= 0:
        raise ValueError(f'Invalid release fingerprint for #{record["id"]}')
    return (f'<div class="release-check" data-bytes="{record["bytes"]}">'
            f'<strong>SHA-256</strong><code>{digest}</code></div>')


def page(title, summary, route, body, home=False, preview=None, extra_head="", *, projects=None, project=None):
    choices = {slug: p for slug, p in PICKER_PROJECTS.items() if home or route == p["route"]
               or (route == "/server-plugins/" and p["kind"] == "Server plugin")}
    if choices:
        body += PICKER["markup"](choices)
        extra_head += f'<link rel="stylesheet" href="{PICKER["asset"]("css")}">'
    picker_script = f'<script defer src="{PICKER["asset"]("js")}"></script>' if choices else ""
    if "data-addon-builds=" in body:
        # Subscribe after the picker, before filter.js emits its initial result.
        revision = hashlib.sha256((ROOT / "assets/addon-choice.js").read_bytes()).hexdigest()[:12]
        picker_script += f'<script defer src="/assets/addon-choice.js?v={revision}"></script>'
    if not preview:
        preview = DISCOVERY.get(route)
        if preview:
            preview = cover_url(preview[0]),preview[1]
    share = ""
    if 'data-file-shulker="' in body:
        guard = hashlib.sha256((ROOT / "assets/dye-safety.css").read_bytes()).hexdigest()[:12]
        extra_head += f'<link rel="stylesheet" href="/assets/dye-safety.css?v={guard}">'
    if home or '<li class="file" id="file-' in body:
        share = ('<link rel="stylesheet" href="/assets/share-file.css?v='
                 + hashlib.sha256((ROOT / "assets/share-file.css").read_bytes()).hexdigest()[:12]
                 + '"><script defer src="/assets/share-file.js?v='
                 + hashlib.sha256((ROOT / "assets/share-file.js").read_bytes()).hexdigest()[:12]
                 + '"></script>')
    if home or 'class="release-check"' in body:
        # A file ID can arrive on the wrong project page. Load the public
        # release directory before the filters offer a route to its owner.
        share = release_assets() + share
    page_title = title if home else title + " · Pixistone"
    hub_label = "EmpathySMP Hub" if home else "ESMP"
    preview_tags = ""
    if preview:
        image, alt = preview
        preview_tags = f'<meta property="og:image" content="{SITE}{h(image)}"><meta property="og:image:alt" content="{h(alt)}">'
    if projects is not None or project is not None:
        page_title, summary, discovery = SEARCH["head"](SITE, ROOT, route, preview, projects=projects, project=project)
        preview_tags += discovery
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{h(page_title)}</title><meta name="description" content="{h(summary)}">
<link rel="canonical" href="{SITE}{h(route)}"><meta property="og:title" content="{h(page_title)}"><meta property="og:description" content="{h(summary)}"><meta property="og:type" content="website"><meta property="og:url" content="{SITE}{h(route)}">{preview_tags}
<link rel="stylesheet" href="/assets/site.css"><link rel="stylesheet" href="/assets/font-override.css"><script src="/assets/font-override.js?v={FONT_REVISION}"></script>{share}{picker_script}<script defer src="/assets/filter.js?v={FILTER_REVISION}"></script>{extra_head}<link rel="stylesheet" href="/assets/esmp-theme.css"><script src="/assets/esmp-settings.js"></script></head>
<body><a class="skip" href="#main">Skip to content</a><header class="mast"><div class="wrap"><a class="wordmark" href="/">Pixistone</a><nav aria-label="Primary"><a href="/#projects" aria-current="{'page' if home else 'location'}">Downloads</a><a href="{WIKI}/">Mod guides</a><span data-esmp-settings-host></span></nav></div></header>
<main class="wrap" id="main">{body}</main>
<footer class="foot"><div class="wrap"><span>Minecraft projects by Pixistone (TurtleThePro820).</span><nav aria-label="Footer"><a href="{WIKI}/">Mod guides</a><a href="https://esmp.app/">{hub_label}</a></nav>{FONT_PANEL}</div></footer></body></html>'''


def options(name, title, values, all_label):
    choices = "".join(f'<option value="{h(v)}">{h(v)}</option>' for v in values)
    return f'<label>{title}<select name="{name}"><option value="">{all_label}</option>{choices}</select></label>'


def project_labels(projects):
    # Match the exact public names, slugs and loader IDs on the pages where
    # those files appear. A loader ID may also be the name of a server plugin.
    aliases = json.loads((ROOT / "tools/launch-mods.json").read_text(encoding="utf-8"))
    labels = [[p["id"], p["name"], p["slug"],
               [key for group in ("ids", "plugins") for key, owner in aliases[group].items() if owner == p["id"]]]
              for p in projects]
    return h(json.dumps(labels, ensure_ascii=False, separators=(",", ":")))


def filters(title, selects, hint, projects):
    encoded = project_labels(projects)
    return f'''<form class="tools" data-filters data-project-labels="{encoded}" hidden><label class="search-field">{h(title)}
<input type="search" name="q" placeholder="{h(hint)}" autocomplete="off"></label>{selects}<button type="reset" class="reset">Clear</button></form>'''


def facet(data, key):
    return sorted({v for row in data for v in (row.get(key) or [])}, key=natural, reverse=(key == "gameVersions"))


def natural(value):
    return tuple((0, int(x)) if x.isdigit() else (1, x.lower()) for x in re.split(r"(\d+)", str(value)))


def version_pairs(file):
    if "staticPlatforms" in file:
        if (file["role"] != "Data pack" and not (file["role"] == "Resource pack" and (file.get("fireboxDoors") or file.get("hudOutlines") or file.get("porterFieldCase") or file.get("deepClusters") or file.get("lensReadings") or file.get("toolMarks") or file.get("storageBlocks") or file.get("grainGlaze") or file.get("toolGroup") or file.get("climbJoinery") or file.get("glassTurningNames") or file.get("waterRepair") or file.get("paintedIcons") or file.get("chimneyCaps") or file.get("workshopLabels") or file.get("cinderCalls") or file.get("cinderRelics") or file.get("floorMarkerArrows")))) or "testedPlatforms" in file:
            raise ValueError(f'Check static platform evidence on {file["id"]}')
        return file["staticPlatforms"]
    if file.get("waterNames"):
        return [[g,"Fabric"] for g in file["gameVersions"]]
    if "testedPlatforms" in file:
        return file["testedPlatforms"] + file.get("checkedPlatforms", [])
    return [(game, loader) for game in file["gameVersions"] for loader in file["loaders"]]


def download_filter_pairs(file):
    pairs = [tuple(pair) for pair in version_pairs(file)]
    for server_pairs in file.get("serverPlugins", {}).values():
        pairs.extend(server_pairs)
    return list(dict.fromkeys(pairs))


def download_platforms(files):
    return sorted({loader for file in files for _, loader in download_filter_pairs(file)}, key=natural)


def server_artwork_groups(pairs):
    """Keep versions together only when the plugin supports the same servers on each."""
    platforms = {}
    for game, server in pairs:
        platforms.setdefault(game, set()).add(server)
    groups = {}
    for game in sorted(platforms, key=natural, reverse=True):
        servers = tuple(sorted(platforms[game]))
        groups.setdefault(servers, []).append(game)
    for servers, games in groups.items():
        scope = [f"{game}~{server}" for game, server in pairs if game in games]
        yield scope, ", ".join(games), ", ".join(servers)


def connect_server_artwork(file_index):
    """Relate exact published files without adding server loaders to client pack metadata."""
    rows = json.loads((ROOT / "tools/server-artwork.json").read_bytes())
    rows.extend(f["serverArtworkHost"] for _, f in file_index.values() if f.get("serverArtworkHost"))
    import runpy
    reused = runpy.run_path(str(ROOT / "tools/server_plan.py"))["REUSED"]
    for _, plugin in file_index.values():
        if pack_id := plugin.get("existingServerArtworkId", reused.get(plugin["id"])):
            host, = (row for row in rows if row["pack"] == pack_id)
            if plugin["id"] not in host["plugins"]:
                host["plugins"].append(plugin["id"])
    for row in rows:
        _, pack = file_index[row["pack"]]
        assert pack["filename"].endswith(".zip") and re.fullmatch(r"[a-f0-9]{40}", row["sha1"])
        assert row["directUrl"] == pack["cdnUrl"] and urlparse(row["directUrl"]).hostname in {"edge.forgecdn.net","mediafilez.forgecdn.net"}
        pack["hosting"] = row
        preferred = {}
        for plugin_id in row["plugins"]:
            project, plugin = file_index[plugin_id]
            assert project["kind"] == "Server plugin" and plugin["role"] == "Primary"
            pairs = [(g, l) for g, l in version_pairs(plugin) if g in pack["gameVersions"]]
            assert pairs, (pack["id"], plugin_id)
            plugin.setdefault("serverArtwork", []).append((pack, pairs))
            for pair in pairs:
                # Each game/server has one current recommendation on the reverse link.
                if pair not in preferred or (plugin["date"], plugin_id) > (preferred[pair]["date"], preferred[pair]["id"]):
                    preferred[pair] = plugin
        pack["serverPlugins"] = {}
        for pair, plugin in preferred.items():
            pack["serverPlugins"].setdefault(plugin["id"], []).append(pair)


def attrs(**pairs):
    return " ".join(f'data-{key}="{h("|".join(map(str, val)) if isinstance(val, (list, tuple, set)) else val)}"' for key, val in pairs.items())


def intro(p):
    return GUIDES.get(str(p["id"]), {}).get("intro") or p["summary"]


def guide_slug(p):
    return GUIDES.get(str(p["id"]), {}).get("guide") or p["slug"]


def local_route(p):
    slug = p["slug"]
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", slug):
        raise ValueError(f"Bad public project slug: {slug}")
    return f"/projects/{slug}/"


def cover_url(asset):
    if asset == "/assets/covers/praseodymium.png" or not asset.startswith("/assets/covers/"):
        return asset
    return asset + "?v=" + hashlib.sha256((ROOT / asset.lstrip("/")).read_bytes()).hexdigest()[:12]


def cover_preview(p):
    asset = f"assets/covers/{guide_slug(p)}.png"
    if (ROOT / asset).is_file():
        return cover_url("/" + asset), p["name"] + " cover art"


def cover(p, heading=False):
    preview = cover_preview(p)
    if not preview:
        return ""
    lazy = "" if heading else ' loading="lazy"'
    return f'<img class="cover" src="{h(preview[0])}" width="144" height="144" alt=""{lazy}>'


def file_count(n):
    return f'{n} file' + ('' if n == 1 else 's')


INTEGRATED = [
    ("ideas-workshop-collection", "IDEAS Workshop Collection", 1699936, 9858587,
     "The Snapshot 6 beta bundles Trailcraft, Glassworks and Farmhand. Install Fabric API and Mo Glass alongside it."),
    ("ideas-trailcraft", "IDEAS Trailcraft", 1699936, 9858587,
     "The Trail Marker in the Snapshot 6 beta remembers a block and points you back to it."),
    ("more-ores-more-fun-adventure-addons", "More Ores More Fun – Adventure Add-ons", 1699926, 8909876,
     "The All-in-One Beta includes all six adventure modules, from ore surveying to canopy travel."),
]


def promo(project, file, *text):
    return "data-promo " + attrs(kind=label(project["kind"]), game=file["gameVersions"], loader=file["loaders"],
                                search=" ".join([project["name"], file["name"], *text]).lower())


def included_editions(project, original):
    file = next(f for f in project["files"] if f["id"] == original and f["role"] == "Primary")
    additions = [f for f in project["files"] if original == 8909876 and f.get("moreOresQuilt")
                 and len(set(f["includedAdventureModules"])) == 6]
    return [file, *additions]


REQUIRED_RELATIONS = {"3", "required", "required dependency", "requireddependency"}


def install_requirements(project, files, selected=None):
    required = {f["id"] for f in files if f["role"] == "Primary" and
                any(str(d.get("relation", "")).lower() in REQUIRED_RELATIONS for d in f.get("dependencies") or [])}
    if not required:
        return ""
    route = local_route(project)
    if selected and selected["id"] in required:
        state = f'href="{route}#file-{selected["id"]}" aria-label="Install requirements for {h(selected["name"])}"'
    else:
        state = "hidden"
    return (f'<a class="install-link" data-install-project="{route}" data-required-files="'
            + " ".join(map(str, sorted(required))) + f'" {state}>Install requirements</a>')


def card_downloads(project, edition=None):
    files = [f for f in project["files"] if f["role"] == "Primary" and not f.get("supersededByServerFileId")]
    if edition:
        files = [f for f in files if f.get("edition") == edition]
    choices = [(game, loader, f) for f in files
               for game, loader in (version_pairs(f) if f["loaders"] else [(g, "") for g in f["gameVersions"]])]
    choices.sort(key=lambda c: (c[2]["channel"] == "Release", bool(re.fullmatch(r"[\d.]+", c[0])),
                                natural(c[0]), c[2]["date"], c[2]["id"]), reverse=True)
    links = {}
    for game, loader, file in choices:
        if (game, loader) in links:
            continue
        url(file["downloadUrl"])
        channel = "" if file["channel"] == "Release" else " · " + file["channel"]
        platform = " ".join(x for x in (loader, game) if x)
        caption = f"Download {edition + ' ' if edition else ''}for {platform}{channel}"
        links[game, loader] = [game, loader, file["downloadUrl"], caption, file["name"]]
    return list(links.values())


def card(p, workshop):
    title = h(p["name"])
    url_local = local_route(p)
    files = p["files"]
    kind = label(p["kind"])
    install_files = [f for f in files if f["role"] == "Primary"] if kind == "Server plugin" else files
    combinations = sorted({f'{g}~{l}' for f in install_files for g, l in version_pairs(f)})
    attrs_text = attrs(kind=kind, game=facet(install_files, "gameVersions"), loader=facet(install_files, "loaders"), pairs=combinations,
                       search=" ".join([p["name"], p["slug"], intro(p), kind, *facet(files, "loaders")]).lower())
    bundle_link = ""
    if p["id"] == 1700306:
        names = " ".join(workshop["modules"].values()).lower()
        current_builds = [b for b in workshop["builds"] if b.get("current", True)]
        pairs = [f'{b["game"]}~{b["loader"]}' for b in current_builds]
        files_by_id = {f["id"]: f for f in files}
        downloads = [[b["game"], b["loader"], files_by_id[b["id"]]["downloadUrl"]] for b in current_builds]
        requirements = install_requirements(p, [files_by_id[b["id"]] for b in current_builds])
        bundle_link = (f'<a class="text-link" href="/collections/" {attrs(collections=names, builds=pairs)}>'
                       f'Browse all {len(workshop["modules"])} collections</a>'
                       f'<div class="included-actions"><a class="text-link" data-complete-download="{h(json.dumps(downloads, separators=(",",":")))}" hidden></a>{requirements}</div>')
    else:
        children = [item for item in INTEGRATED if item[2] == p["id"]]
        if children:
            editions = included_editions(p,children[0][3])
            assert all(item[3] == editions[0]["id"] for item in children)
            names = " ".join(item[1] for item in children).lower()
            for file in editions:
                pairs = [f'{g}~{l}' for g in file["gameVersions"] for l in file["loaders"]]
                platform = " ".join(file["loaders"]) + " " if len(editions) > 1 else ""
                bundle_link += (f'<div class="included-actions"><a class="text-link" href="{url(file["downloadUrl"])}" title="{h(file["name"])}" {attrs(collections=names, builds=pairs)}>'
                                f'Download with add-ons for {h(platform + ", ".join(file["gameVersions"]))}</a>{install_requirements(p, [file], file)}</div>')
    by_download = {f["downloadUrl"]: f for f in files}
    direct = ""
    editions = ("Complete", "Core") if p["id"] == 1700306 else (None,)
    for edition in editions:
        choices = card_downloads(p, edition)
        first = choices[0]
        key = "data-core-download" if edition == "Core" else "data-card-download"
        direct += (f'<a class="button" {key}="{h(json.dumps(choices, separators=(",",":")))}" '
                   f'href="{url(first[2])}" aria-label="{h(first[3] + " · " + p["name"])}" title="{h(first[4])}">{h(first[3])}</a>')
        direct += install_requirements(p, [by_download[c[2]] for c in choices], by_download[first[2]])
        if edition == "Core":
            for choice in choices:
                file = by_download[choice[2]]
                if file.get("pinnedLegacyModules"):
                    state = "" if choice == first else " hidden"
                    direct += (f'<a class="text-link" data-core-compat="{url(file["downloadUrl"])}" '
                               f'href="{url_local}#file-{file["id"]}"{state}>Check add-on compatibility</a>')
    return f'''<article class="project" data-record {attrs_text}><div class="project-top">{cover(p)}
<div><p class="kind">{h(kind)}</p><h3><a href="{url_local}">{title}</a></h3></div></div><p>{h(intro(p))}</p>
{bundle_link}<div class="card-action">{direct}<a href="{url_local}" data-project-files="{file_count(len(files))}" aria-label="Browse all {file_count(len(files))} for {title}">All {file_count(len(files))}</a></div></article>'''


def collection_guides(modules):
    links = []
    for title in sorted(modules.values()):
        name = title.removeprefix("Grand Workshop: ")
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        links.append(f'<li><a href="{WIKI}/mods/grand-workshop-{slug}/">{h(name)}</a></li>')
    return "".join(links)


def collection_list(bundle, workshop, file_index):
    choices = []
    files = []
    for build in workshop["builds"]:
        if build.get("current", True):
            _, file = file_index[build["id"]]
            files.append(file)
            choices.append([build["game"], build["loader"], file["downloadUrl"], file["channel"],
                            file["name"], file["filename"]])
    choices.sort(key=lambda c: c[2] != bundle["downloadUrl"])
    owner, primary = file_index[bundle["fileId"]]
    search = " ".join(["Grand Workshop Complete", *workshop["modules"].values()]).lower()
    return f'''<section class="bundles" data-promo data-complete-builds="{h(json.dumps(choices, separators=(",",":")))}" {attrs(search=search)}><h2>Inside Grand Workshop Complete</h2>
<p>One download includes all {len(workshop["modules"])} collections. Open a guide below for recipes and building ideas.</p>
<a class="button" href="{url(bundle["downloadUrl"])}">Download Complete for {h(bundle["loader"])} {h(bundle["gameVersion"])}</a>{install_requirements(owner, files, primary)}
<a class="text-link" href="/collections/">Choose another version or loader</a>
<ul>{collection_guides(workshop["modules"])}</ul></section>'''


def is_resource_pack(project, file):
    return file["role"] == "Resource pack" or (project["kind"] == "Resource pack" and file["role"] == "Primary")


PACK_TITLES = {
    9747630: "Cinder Tyrant reward artwork 0.0.1 for Minecraft 1.20.1",
    9751698: "Heedless Horticulture item artwork 0.0.3 for Minecraft 1.20.1",
    9751706: "Heedless Horticulture item artwork 0.0.3 for Minecraft 1.20.4",
    9751708: "Heedless Horticulture item artwork 0.0.3 for Minecraft 26.3",
}

LAMP_PACK_GUIDE = WIKI + "/mods/grand-workshop-signalworks/#lamp-bench"
BLUEPRINT_REPAIRS = (10256652,10253738,10226494,9969190,9969188,9969186,9969159,9969021)
BLUEPRINT_FIX = ("On this release, 80 Cabinetry, Gallery and Signalworks recipes share ingredients. "
                 "Blueprints gives each result a distinct crafting layout at the same cost.")
NAMEPLATE_GUIDE = WIKI + "/mods/grand-workshop/#workshop-nameplates"
NAMEPLATE_HINT = ("Keep a custom name when mining a named Storage, Gallery or Hearthworks block in Complete. "
                  "Empty the block first, including displays and furnace slots. Only the name carries over if the block drops. "
                  "The world host backs up the save and puts one matching ZIP, still closed, in the world’s datapacks/ folder. "
                  "Joining players skip this ZIP. Files checked offline. Test on a copy first.")
OFFCUTS_GUIDE = WIKI + "/mods/grand-workshop/#workshop-offcuts"
def offcuts_hint(group):
    count = "four" if group == "1.19.2" else "five"
    return (f"Use leftover Grand Workshop wooden slabs in {count} vanilla crafting layouts. "
            "Mix Honey Oak, Walnut, Red Cedar and Ivory Birch in any slab slot. Use plain materials. "
            "Shared tags and fuel rules stay the same. Back up the save first. "
            "The world host puts the matching ZIP, still closed, in the world’s datapacks/ folder. Joining players skip this ZIP. "
            "Files checked offline. In-game crafting is untested.")

TIMBER_GUIDE = WIKI + "/mods/grand-workshop/#workshop-timber"
TIMBER_HINT = ("Craft the Carpenter Worktable with three matching acacia, birch or dark oak planks across the top. "
               "Place a crafting table in the center and any planks in the four remaining side slots. Leave the bottom center empty. "
               "Use plain items. The world host backs up the save and puts one matching ZIP, still closed, in the world’s datapacks/ folder. "
               "Joining players skip this ZIP. Files checked offline. In-game crafting is untested.")
BLUEPRINT_GUIDE = WIKI + "/mods/grand-workshop/#workshop-blueprints"
LIMESTONE_GUIDE = WIKI + "/mods/carry-quarry/#limestone-restoration"
PIGMENTS_GUIDE = WIKI + "/mods/carry-quarry/#quarry-pigments"
ROPE_GUIDE = WIKI + "/mods/carry-quarry/#rope-ladder-fix"
CUTS_GUIDE = WIKI + "/mods/carry-quarry/#limestone-cuts"
CUTS_HINT = ("Use the stonecutter on one of five limestone blocks for two slabs, one stair or one wall. "
             "Limestone Restoration handles cracked bricks. Use both packs together when both are listed for your mod file. Keep Carry & Quarry installed. "
             "The world host backs up the save, puts one matching unopened ZIP in the world’s datapacks/ folder, "
             "then runs /reload or reopens the world. Joining players skip this ZIP. Checked offline. In-game recipes are untested.")

GLASS_GUIDE = WIKI + "/mods/carry-quarry/#glass-refining"
GLASS_HINT = ("Surround one Oxidizer Reagent with eight Glass Shards in a crafting table for one Amorphous Impurity. "
              "The furnace still rolls at 0.1% per shard. The world host backs up the save and puts one matching ZIP, "
              "still closed, in the world’s datapacks/ folder. Joining players skip this ZIP. Checked offline. In-game crafting is untested.")


NURSERY_GUIDE = WIKI + "/mods/carry-quarry/#seed-nursery"


def nursery_hint(group):
    plants = ("a spore blossom, a small dripleaf or a lily pad" if group == "1.19.2" else
              "a spore blossom, a small dripleaf, a lily pad, torchflower seeds or a pitcher pod")
    return ("Combine one Ancient Seed, one bone meal and one plant in any slots to get two plain plants of the same kind. "
            f"Use {plants}. Save named plants for later. Picking up an Ancient Seed unlocks these recipes. "
            "The world host backs up the save and puts one matching ZIP, still closed, "
            "in the world’s datapacks/ folder. Joining players skip this ZIP. Checked offline. In-game crafting is untested.")


MINERAL_GUIDE = WIKI + "/mods/carry-quarry/#mineral-packing"
MINERAL_HINT = ("Fill a 2×2 square with four Salt for one Pink Salt Block or four Limestone Powder for one Limestone. "
                "Use plain Carry & Quarry items. Crafting can erase names and custom data. Check recipe book autofill. "
                "The world host backs up the save and puts one matching ZIP in the world’s datapacks/ folder while stopped. "
                "Joining players skip this ZIP. Checked offline. In-game crafting is untested.")
RECOVERY_GUIDE = WIKI + "/mods/carry-quarry/#quarry-recovery"
RECOVERY_HINT = ("Unpack one plain Slag Block into nine Slag or one plain Steel Block into nine Steel Ingots. "
                 "Pick up the block to unlock its recipe. Leave treated steel and wet slag out. "
                 "The world host backs up the save and puts one matching ZIP in the world’s datapacks/ folder. "
                 "Joining players skip this ZIP. Checked offline. In-game crafting is untested.")
ROPE_HINT = ("For eight rope ladders, fill one column with string and the next with sticks, in either order. "
             "Curved sticks still make a bow. Keep Carry & Quarry installed. "
             "The world host backs up the save and puts the unopened ZIP in the world’s datapacks/ folder. "
             "Joining players skip this ZIP. Checked against the files. In-game crafting is untested.")
DAGGER_GUIDE = WIKI + "/mods/more-ores-more-fun/#cinnabar-dagger"
DAGGER_HINT = ("Place one Cinnabar gem directly above a stick in either crafting grid. "
               "Picking up either ingredient unlocks the recipe. "
               "The world host backs up the save, puts the unopened ZIP in the world’s datapacks/ folder and reloads the world. "
               "Joining players skip this ZIP. File checks only. The recipe is untested in game.")
ARMOR_GUIDE = WIKI + "/mods/more-ores-more-fun/#pyrite-armor"
ARMOR_HINT = ("Craft a helmet, chestplate, leggings and boots at a crafting table with 24 Pyrite ingots in total. "
               "Pick up a Pyrite ingot to unlock all four recipes. "
               "The world host backs up the save, puts the unopened ZIP in the world’s datapacks/ folder and reloads the world. "
               "Joining players skip this ZIP. File checks only. The recipes are untested in game.")
MAGNET_GUIDE = WIKI + "/mods/useful-stuff-survival-tools/#magnet-recipe-book"
MAGNET_HINT = ("Pick up a Nether Star to learn the Magnet recipe without using up the star. Crafting still costs the star. "
               "Keep Useful Stuff: Survival Tools 0.0.1 installed on the host and all clients. "
               "The world host should back up the world, put the unopened ZIP in its datapacks/ folder and reopen the world. "
               "Joining players skip this ZIP. Checked offline. Gameplay is untested.")
IRON_GUIDE = WIKI + "/mods/heedless-horticulture/#prickly-iron-mining"
IRON_HINT = ("Mine painted iron with a stone pickaxe or better for one iron block. To keep the dye, scrape with an axe first, then mine the restored block. "
             "Keep the full Heedless Horticulture mod installed. The world host should back up the world, put the unopened ZIP in its datapacks/ folder, "
             "then run /reload or reopen the world. Joining players skip this ZIP. Server Edition plugins are excluded. Checked offline. Gameplay is untested.")
CANDLE_GUIDE = WIKI + "/mods/heedless-horticulture/#prickly-candle-return"
CANDLE_HINT = ("With block drops on, the first bite of a cake topped with a Prickly Candle drops that candle. Keep Heedless Horticulture installed. "
               "The host should back up the world, put the unopened ZIP in its datapacks/ folder, then run /reload or reopen the world. "
               "Joining players skip this ZIP. Server Edition plugins are excluded. Checked against the files only. Gameplay is untested.")
GEM_GUIDE = WIKI + "/mods/more-ores-more-fun/#gem-smithing"
GEM_HINT = ("Use 18 gems with armor trim templates at a smithing table. Keep More Ores More Fun installed. "
            "Back up the save and put the unopened ZIP in the world’s datapacks/ folder. "
            "Fully reopen the world or restart the server and reconnect. A reload alone cannot refresh trim materials. "
            "Joining players need no client ZIP. File checks only. Crafting and rendering are untested in game.")
SHELVES_GUIDE = WIKI + "/mods/more-ores-more-fun/#vesperwood-shelves"
SHELVES_HINT = ("Put three books down the middle column and Vesperwood planks in both outer columns. A row of books still makes a vanilla bookshelf. Keep More Ores More Fun installed. "
            "Back up the save and put the unopened ZIP in the world’s datapacks/ folder. "
            "Reopen the world or run /reload on the server. "
            "Joining players need no client ZIP. File checks only. Crafting is untested in game.")
MASONRY_GUIDE = WIKI + "/mods/more-ores-more-fun/#storage-blocks"
MASONRY_HINT = ("Craft magnetite, onyx and pyrite slabs, stairs and walls with storage blocks. "
                "Get two slabs back from 39 kinds of double slab, including Moon Rock. "
                "The world host backs up the save, puts the closed ZIP in the world’s datapacks/ folder and reopens the world. "
                "Joining players skip this ZIP. Checked offline. In-game behavior is untested.")
TRAP_GUIDE = WIKI + "/mods/ideas-workshop/#trapped-chests"
TRAP_HINT = ("Empty the chest first. Mine a trapped chest to get the matching trapped item back. "
             "Keep IDEAS installed. The world host backs up the save and puts one unopened ZIP in the world’s datapacks/ folder. "
             "Joining players skip this ZIP. Hooks lost before installation stay lost. File checks only.")
def trap_woods(group):
    return "Dark Oak and Pale Oak" if group in ("1.21.4-26.2","26.3") else "Dark Oak"
GLAZING_GUIDE = WIKI + "/mods/ideas-workshop/#glass-turning"
GLAZING_HINT = ("Stack three matching stained glass blocks for six vertical slabs or turn slabs one for one. "
                "Use the Mo Glass bundled with IDEAS. The host backs up the save, puts one unopened ZIP in the world’s datapacks/ folder "
                "and runs /reload. Joining players skip this ZIP. Mine the eight colors of vertical slabs before removing it. "
                "Before 26.3, horizontal slab drops may vary. Use Silk Touch and test doubles on a copy. File checks only.")
GLAZING_NAMES_HINT = ("Glass Turning Names adds eight English (US) vertical slab names. Enable this optional ZIP above IDEAS in Resource Packs on your client. "
                      "It works without the recipe pack. File checks only.")
PAINTED_GUIDE = WIKI + "/mods/ideas-workshop/#painted-copper"
PAINTED_HINT = ("Three copper ingots and one loose dye make 12 architectural panels or 8 corners. "
                "Use a pickaxe to get the matching piece back. Aconite requires the hidden dye. Keep IDEAS installed. "
                "The world host backs up the save, puts one unopened ZIP in the world’s datapacks/ folder "
                "and reopens the world or runs /reload. Joining players skip this ZIP. Static checks only.")
DISTINCT_GUIDE = WIKI + "/mods/ideas-workshop/#distinct-recipes"
DISTINCT_HINT = ("Craft the IDEAS oak bookshelf and spruce barrel without taking over the vanilla patterns. "
                 "The pack also separates chiseled shelves where available and peach dye from copper nuggets on 1.21.11 and later. "
                 "The world host backs up the save and puts one matching ZIP, still closed, in the world's datapacks/ folder. "
                 "Joining players skip this ZIP. IDEAS Recipe Fixes works alongside it. Static checks only.")
INK_GUIDE = WIKI + "/mods/ideas-workshop/#ink-and-wool"
INK_HINT = ("Keep the compact square for a crafting table. Put four matching planks in the corners for chiseled wood. "
            "Use two black dyes and two water buckets for two ink sacs, or one of each for black water. "
            "See the guide for the full list. The world host backs up the save and puts one matching unopened ZIP "
            "in the world’s datapacks/ folder. Joining players skip this ZIP. Keep IDEAS installed. "
            "File checks only. In-game recipes are untested.")
DISCOVERY_GUIDE = WIKI + "/mods/cinder-tyrant/#recipe-discovery"


def discovery_hint(pack):
    group = pack["recipeDiscovery"]
    result = "an enchanted golden apple" if group.startswith(("1.13", "1.15")) else "a netherite ingot"
    return ("A diamond unlocks the Sigil recipe. A Cinder Heart reveals the recipe for " + result + ". "
            "Recipe costs and learned recipes stay the same. Keep Cinder Tyrant installed. "
            + ("Use Legacy Fabric for 1.13.x and Fabric for 1.14.x. " if group.startswith("1.13") else "Use Fabric. ")
            + "The world host backs up the save and puts one unopened ZIP for " + group.replace("-", " through ")
            + " in the world’s datapacks/ folder. Load it after the mod. Joining players skip this ZIP. Static checks only.")


ASHES_GUIDE = WIKI + "/mods/cinder-tyrant/#earn-ashes-to-ashes"
ASHES_HINT = ("Restore the obsidian background behind Ashes to Ashes. The kill condition and one-time 200 XP reward stay the same. "
              "Keep Cinder Tyrant installed. The world host backs up the save and puts one matching ZIP, still closed, "
              "in the world’s datapacks/ folder. Skip other overrides of this advancement. Joining players skip this ZIP. "
              "Checked against the files. Untested in game.")
PIGMENTS_RECIPES = ("Verdigris Powder makes cyan dye, Rusty Powder makes brown dye and an Agate Piece makes light blue dye. "
                    "Craft one pigment on its own for dye, or surround the raw pigment with eight Hardened Concrete blocks "
                    "to recolor all eight. Plain blocks and mixed colors work together.")
APPLIANCE_ICONS_GUIDE = WIKI + "/mods/grand-workshop-hearthworks/#appliance-icons"

def porter_art_hint(pack,jar):
    if jar not in {pack["parentId"], *pack["compatibleModFileIds"]}:
        raise ValueError(f"Incorrect Porter kit for {jar}")
    original=pack.get("porterToolbox")
    name="a flat copper toolbox" if original else "a 3D field case"
    status=("The kit was checked in game with this file." if jar in pack.get("runtimeCompanions",[]) else
            "Assets checked offline. This pairing is untested in game.")
    return "The Porter Assembly Kit gets "+name+". Enable just one kit style above the mod in Resource Packs. "+status



def shapes_hint(pack, jar, loader):
    if jar not in {pack["parentId"], *pack["compatibleModFileIds"]}:
        raise ValueError(f"Unmatched Material Shapes link for #{jar}")
    priority = " Enable the ZIP above Mod Resources." if loader in ("Forge","NeoForge") else " Enable the ZIP above the mod in Resource Packs."
    proof = (" The icons were checked in game with this file." if jar in pack["runtimeCompanions"]
             else " Assets checked offline. This pairing is untested in game.")
    return "Material Shapes gives seven ingredients distinct silhouettes, including salt, limestone powder and rusty powder." + priority + proof



ARROWS_HINT = ("Floor Marker Arrows shows a chevron when the marker is idle and a solid arrow when powered. "
               "Enable one matching ZIP above the mods in Resource Packs.")
ARROWS_CHECKED = " These assets were checked offline. In-game rendering on this file is untested."
GERMAN_HINT = ("For German names, enable one copy of Grand Workshop auf Deutsch above the mods and "
               "choose Deutsch (Deutschland). The same ZIP covers Core and its add-ons.")
GERMAN_SEAT = " The seat label stays in English on this release."


def appliance_hint(pack, jar):
    entry = "Fabric Mods" if jar["loaders"][0] in ("Fabric", "Quilt") else "Mod Resources"
    appearance = ("Only the inventory icons change. Held and dropped items keep their block models."
                  if jar["id"] in pack["guiOnly"] else
                  "The 16 flat icons also appear on held and dropped items.")
    status = " File match checked offline." if jar["id"] in pack["checkedCompanions"] else ""
    return f"Appliance Icons works alongside Firebox Doors. {appearance} Move the ZIP above {entry} in Resource Packs.{status}"


def search_platforms(file):
    pairs = download_filter_pairs(file)
    if file.get("stockClientArtTestedPlatforms"):
        represented = {game for game, _ in pairs}
        pairs.extend((game, "") for game in file["gameVersions"] if game not in represented)
    return pairs or [(game, "") for game in file["gameVersions"]]


def with_source_platforms(f, file_index):
    """Use only the source archive's own release to fill missing loader metadata."""
    if f["role"] == "Source" and not f.get("loaders"):
        # Keep a development ZIP searchable with its own parent, including sparse
        # server matrices. Never promote it to a mod, plugin or install choice.
        project, parent = file_index[f["parentId"]]
        if (project["id"] != file_index[f["id"]][0]["id"] or parent["role"] != "Primary"
                or not parent["loaders"] or set(parent["gameVersions"]) != set(f["gameVersions"])):
            raise ValueError(f'Check source archive {f["id"]} against its release')
        loaders = parent["loaders"]
        f = dict(f, loaders=loaders, testedPlatforms=version_pairs(parent))
    return f


def workshop_editions(file, file_index):
    """Keep the same edition rules on the project page and in exact homepage searches."""
    project, _ = file_index[file["id"]]
    if project["id"] != 1700306 or file["role"] not in ("Primary", "Source", "Data pack"):
        return []
    if file.get("sharedWorkshopEditions"):
        return file["sharedWorkshopEditions"]
    edition = file.get("edition")
    if file["role"] == "Source" and not edition:
        owner, parent = file_index[file["parentId"]]
        if owner["id"] != project["id"] or parent["role"] != "Primary":
            raise ValueError(f'Check Workshop source parent for #{file["id"]}')
        edition = parent.get("edition")
    return [edition] if edition else []


def home_file_search(projects):
    file_index = {f["id"]: (p, f) for p in projects for f in p["files"]}
    # Most files share their platform sets and use the owning project's download URL.
    roles = {}
    platforms = {}
    owners = []
    for project in projects:
        project_url = project["projectUrl"].rstrip("/")
        files = []
        for file in project["files"]:
            file = with_source_platforms(file, file_index)
            role = roles.setdefault(file["role"], len(roles))
            pairs = tuple(sorted(f"{game}~{loader}" for game, loader in search_platforms(file)))
            platform = platforms.setdefault(pairs, len(platforms))
            override = None
            if file["downloadUrl"] != f'{project_url}/download/{file["id"]}':
                url(file["downloadUrl"])
                override = file["downloadUrl"]
            entry = [file["id"], file["filename"], role, platform, override, file["name"]]
            editions = workshop_editions(file, file_index)
            if editions:
                entry.append(editions)
            files.append(entry)
        url(project_url)
        owners.append(dict(id=project["id"], name=project["name"], kind=label(project["kind"]), local=local_route(project),
                           url=project_url, files=files))
    data = dict(roles=list(roles), platforms=list(platforms), projects=owners)
    data["trapFiles"] = {str(n): trap_woods(f["trappedChests"]).lower() for n, (_, f) in file_index.items() if f.get("trappedChests")}
    data["glazingFiles"] = [n for n, (_, f) in file_index.items() if f.get("glassTurning")]
    data["waterRepairFiles"] = {n: [f["parentId"], *f["compatibleModFileIds"]]
                                 for n, (_, f) in file_index.items() if f.get("waterRepair")}
    data["glazingNamesFiles"] = [n for n, (_, f) in file_index.items() if f.get("glassTurningNames")]
    data["paintedFiles"] = [n for n, (_, f) in file_index.items() if f.get("paintedCopper")]
    data["distinctFiles"] = [n for n, (_, f) in file_index.items() if f.get("distinctRecipes")]
    data["inkFiles"] = [n for n, (_, f) in file_index.items() if f.get("inkAndWool")]
    data["discoveryFiles"] = {n: [[file_index[j][1]["gameVersions"][0], j] for j in [f["parentId"], *f["compatibleModFileIds"]]]
                              for n, (_, f) in file_index.items() if f.get("recipeDiscovery")}
    data["ashesFiles"] = {n: [[file_index[j][1]["gameVersions"][0], j] for j in [f["parentId"], *f["compatibleModFileIds"]]]
                          for n, (_, f) in file_index.items() if f.get("ashesBackground")}
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    return (f'<script type="application/json" data-file-index>{encoded}</script>'
            '<section data-file-results hidden><h3>Matching files</h3><ul class="files"></ul></section>')


def home_pack_search(projects):
    rows = []
    packs = [(project, file) for project in projects for file in project["files"] if is_resource_pack(project, file)]
    for project, file in sorted(packs, key=lambda item: (item[1]["date"], item[1]["id"]), reverse=True):
        pairs = search_platforms(file)
        platforms = list(dict.fromkeys(" ".join(filter(None, (loader, game))) for game, loader in pairs))
        title = PACK_TITLES.get(file["id"], file["name"])
        names = ["resource pack", project["name"], file["name"], file["filename"], *platforms]
        if title != file["name"]:
            names.append(title)
        water_notice = ("<p>For 1.21.1, only older files #9350471, #9364937 and #9424218 need this ZIP. "
                        "File #9859202 already includes the names.</p>") if file.get("waterNames") else ""
        if file.get("waterRepair"):
            names.append("colored water repair buckets missing models English names particles earlier files")
            water_notice = ('<p>For 16 earlier IDEAS files only. Skip this ZIP with current builds. '
                            f'<a href="{WIKI}/mods/ideas-workshop/#bottle-and-dye-picker">Check your JAR number</a></p>')
        if update := file.get("bottleUpdate"):
            water_notice = (f'<p><strong>Archived 0.0.1.</strong> Four pixels are missing from the Starlight Potion liquid. '
                            f'<a href="/resource-packs/#file-{update}">Use 0.0.2 instead</a>. Enable only one ZIP.</p>')
        if file.get("replacesBottle"):
            names.append("Starlight Potion 1.19.2 fixed")
            water_notice = '<p>Fixes four missing pixels in the Starlight Potion liquid. Disable 0.0.1 before enabling 0.0.2.</p>'
        if file.get("workshopLabels"):
            names.append("Garden Courts Shutters English names translations Complete client pergola post trellis panel twin rails window frame box capped tall open")
        if file.get("workshopGermanNames"):
            names.append("German language names Deutsch")
        metadata = attrs(search=" ".join(names).lower(), pairs=[f"{game}~{loader}" for game, loader in pairs],
                         kind=label(project["kind"]), id=file["id"])
        rows.append(f'''<li class="file" data-pack-match {metadata}><div><h3>{h(title)}</h3>
<p class="meta">{h(words(platforms))}</p>{water_notice}<a href="/resource-packs/#file-{file["id"]}">File details</a></div>
<a class="button" href="{url(file["downloadUrl"])}" aria-label="{"Archived ZIP" if file.get("bottleUpdate") else "Download"} {h(title)}">{"Archived ZIP" if file.get("bottleUpdate") else "Download ZIP"}</a></li>''')
    return f'<section class="library" data-pack-results hidden><h2>Resource pack downloads</h2><ul class="files">{"".join(rows)}</ul></section>'


def native_result():
    return ('<div data-native-result class="empty" hidden><a class="text-link" href="/horizon/">'
            'Useful Stuff for Horizon</a> · Minecraft 26.3 · Native 0.0.1 revision 2 · '
            '<a href="/horizon/#identify">Identify an older .hmod</a></div>')




def homepage(projects, collection_section, workshop):
    files = [f for p in projects for f in p["files"]]
    kinds = sorted({label(p["kind"]) for p in projects})
    controls = filters("Search projects and files", options("kind", "Project type", kinds, "All types") +
                       options("game", "Minecraft version", facet(files, "gameVersions"), "All versions") +
                       options("loader", "Loader or server", download_platforms(files), "All platforms"), "Name, ID, file # or wiki link", projects)
    integrations = []
    for slug, title, parent, fid, summary in INTEGRATED:
        project = next(p for p in projects if p["id"] == parent)
        editions = included_editions(project,fid)
        metadata = {**editions[0], "loaders":facet(editions,"loaders"), "gameVersions":facet(editions,"gameVersions")}
        actions = []
        for file in editions:
            version = words([*file["gameVersions"], *file["loaders"], file["channel"]])
            platform = " for " + " / ".join(file["loaders"]) if len(editions) > 1 else ""
            actions.append(f'<div class="card-action" {attrs(**{"included-loader":file["loaders"]})}><a href="{url(file["downloadUrl"])}">Download {h(project["name"]+platform)}</a>{install_requirements(project,[file],file)}<span class="meta">{h(version)}</span></div>')
        integrations.append(f'''<article class="project" data-included="{fid}" {promo(project, metadata, title, summary, *metadata["loaders"])}><div class="project-top">
<img class="cover" width="144" height="144" loading="lazy" src="{h(cover_url('/assets/covers/'+slug+'.png'))}" alt="">
<h3><a href="{WIKI}/mods/{slug}/">{h(title)}</a></h3></div><p>{h(summary)}</p>
{"".join(actions)}</article>''')
    body = f'''<section class="hero"><div><p class="byline">By TurtleThePro820</p>
<h1>Pixistone’s <br><span>mods &amp; packs</span></h1><p class="hero-copy">Download Minecraft mods and modpacks from CurseForge. Choose your version and loader, or find <a href="/server-plugins/" data-library>server plugins</a> and matching <a href="/resource-packs/" data-library>resource packs</a>.</p>
<div class="hero-links"><a class="button" href="#projects">Browse Minecraft downloads</a><a class="text-link" href="{WIKI}/">Read the mod guides</a></div></div>
{PICKER["quick"](projects,h)}</section>
<section class="library" id="projects"><div class="section-heading"><h2>Projects</h2><p class="total" data-count="project" role="status">{len(projects)} projects</p></div>
<nav class="collection-links" aria-label="Download libraries"><a href="/install/" data-installer>Plan a mod install</a><a href="/pair/">Compare player and server mods</a><a href="/launch/">Read a launch log</a><a href="/server-plugins/" data-library>Server plugins</a><a href="/resource-packs/" data-library>Resource packs</a><a href="/horizon/">Horizon</a></nav><div id="identify"><a href="/install/#check">Check installed files</a></div>{controls}<p class="empty" data-empty hidden>No downloads match these filters.</p>{native_result()}{home_file_search(projects)}
<div class="projects">{"".join(card(p, workshop) for p in projects)}</div></section>{home_pack_search(projects)}{collection_section}
<section class="library" data-promo-group><h2>Included in other downloads</h2><div class="projects">{"".join(integrations)}</div></section>'''
    return page(SEARCH["HOME_TITLE"], SEARCH["HOME_DESCRIPTION"], "/", body, home=True, projects=projects,
                preview=("/assets/downloads-preview.png?v=" + hashlib.sha256((ROOT / "assets/downloads-preview.png").read_bytes()).hexdigest()[:12], "Pixistone’s mods and packs by TurtleThePro820"))


def file_runtimes(plan):
    """Use the planner bounds for current files and the archived descriptor for previous releases."""
    limits = plan["runtime"]
    lines = {}
    for pair, choices in plan["rows"].items():
        loader = pair.split("|")[1]
        name = "Fabric Loader" if loader.endswith("Fabric") else "Quilt Loader" if loader == "Quilt" else loader
        for file_id in choices.values():
            key = str(file_id)
            java, floor, ceiling = limits["overrides"].get(pair, {}).get(key, limits["mods"][key])
            if not floor:
                # A Fabric-format mod on Quilt declares no native Quilt Loader floor.
                label = name + " " + limits["examples"][pair]
            elif floor == ceiling:
                label = f"{name} {floor} only"
            elif ceiling:
                label = f"{name} {floor}+ (below {ceiling})"
            else:
                label = f"{name} {floor}+"
            entry = lines.setdefault(file_id, {"java": java, "loaders": []})
            if entry["java"] != java:
                raise ValueError(f"Check Java for the different platforms of {file_id}")
            if label not in entry["loaders"]:
                entry["loaders"].append(label)
    # Keep historical requirements separate from the current install choices.
    historical = json.loads((ROOT / "tools/historical-java.json").read_bytes())
    for key, java in historical.items():
        file_id = int(key)
        archive = plan["history"][key]
        pair, = archive["pairs"]
        floor, ceiling = plan["exportLoaders"][key]
        if (file_id in lines or not pair.endswith("|Fabric") or not floor or ceiling is not None
                or java not in (17, 21, 25) or archive["pin"][1] != RELEASE_DIGESTS[key]):
            raise ValueError(f"Check historical requirements for {key}")
        lines[file_id] = {"java": java, "loaders": [f"Fabric Loader {floor}+"]}
    return {i: [" or ".join(r["loaders"]), f'Java {r["java"]}'] for i, r in lines.items()}


def release_requirements(plan, index):
    """Match the actual archived JAR, including the API required by its Core."""
    resolved = {}
    for key, picks in plan["historicalRequirements"].items():
        number = int(key)
        game_pair, = plan["history"][key]["pairs"]
        game, loader = game_pair.split("|")
        pending = [i for i in picks if i in plan["libraries"]]
        selected = {}
        for file_id in picks:
            if file_id in plan["libraries"]:
                continue
            if file_id not in plan["workshopPairs"].get(key, []):
                raise ValueError(f"Unmatched Workshop Core {file_id} for {key}")
            project, core = index[file_id]
            if project["id"] != 1700306 or core.get("edition") != "Core" or selected:
                raise ValueError(f"Unexpected edition on {key}")
            selected[project["id"]] = (file_id, core["name"], core["downloadUrl"])
            # The Forge 1.20.1 add-ons for Core 0.0.1 still need that archived Core.
            if file_id in plan["builds"]:
                pending.extend(plan["builds"][file_id]["required"])
            else:
                pending.extend(plan["historicalRequirements"][str(file_id)])
        if (key in plan["workshopPairs"]) != bool(selected):
            raise ValueError(f"Check the Core selection for {key}")
        for file_id in dict.fromkeys(pending):
            lib = plan["libraries"][file_id]
            games = plan["libraryGames"].get(str(file_id))
            if lib["project"] in selected or (games is not None and game not in games):
                raise ValueError(f"Conflicting library {file_id} for {key}")
            if lib["project"] == 306612 and loader not in ("Fabric", "Quilt"):
                raise ValueError(f"Check the loader on {key}")
            selected[lib["project"]] = (file_id, lib["name"], lib["url"])
        # Preserve exact links supplied by the release, including upgrade choices.
        # Fail if the archive review would silently remove a listed requirement.
        existing = index[number][1]["dependencies"]
        listed = {entry["projectId"]: entry for entry in existing}
        if (len(existing) != len(listed) or listed.keys() - selected.keys() or
                any(entry["relation"] != "Required dependency" for entry in existing)):
            raise ValueError(f"Review the dependency listing for {key}")
        links = []
        for pid, (target, title, href) in selected.items():
            entry = listed.get(pid, {})
            if entry.get("fileId"):
                if entry["fileId"] != target or not entry["fileUrl"].endswith(f"/files/{target}"):
                    raise ValueError(f"Check the published link on {key}")
                links.append(entry)
            else:
                links.append(dict(projectId=pid, relation="Required dependency", fileId=target,
                                  fileLabel=title, fileUrl=href))
        resolved[number] = links
    return resolved



# Only JARs with the same five corrupted en_us keys. This observation is
# independent of the smaller set of tested resource pack combinations.
WORKTABLE_NAMES = dict(
    files=[
        8907285,8907872,8908049,8908188,8908415,8908701,8909158,8909286,8909449,8909908,
        8910554,9061072,9061324,9061352,9061379,9061406,9061425,9061464,9061532,9127142,
        9127147,9127153,9127156,9127287,9127296,9127298,9127300,9127303,9127308,9127408,
        9127422,9127425,9127436,9127597,9127605,9127722,9127724,9127836,9127843,9127897,
        9127930,9127979,9127987,9355025,9355054,9355291,9355300,9364749,9364761,9364942,
        9364943,9365490,9365497,9366577,9366584,9748126,9748130,9854467,9854489,9854533,
        9854534,9854559,9854561,9854564,9854565,9854569,9854571,9854599,9854600,9854602,
        9854603,9854605,9854608,9854609,9854610,9854613,9854616,9854617,9854618,9854620,
        9854621,9855369,9855371,9855933,9855934,9857558,9857577,9858219,9858236,9858853,
        9858867,9861459,9861462,9861782,9861784,9861916,9861917,9967528,9967530,9968235,
        9968410,9968887,9968893,9968896,9969015,9969021,9969126,9969131,9969159,9969171,
        9969179,9969181,9969186,9969187,9969188,9969190,10023252,10023312,10268003,10268495,
    ],
    title="Five English worktable names contain extra characters.",
    label="Check names and fixes",
    guide=WIKI + "/mods/grand-workshop/?worktable={id}#fix-worktable-names-in-an-older-world")
_worktable_pins = "".join(f"{n}:{RELEASE_DIGESTS[str(n)]}\n" for n in WORKTABLE_NAMES["files"])
if hashlib.sha256(_worktable_pins.encode()).hexdigest() != "80f261be893f1d546ac6f23177fc6c96cf677ac30f989ac9aaa5f13ee914e09d":
    raise ValueError("Check the English worktable names in these exact JARs")


def worktable_note(number):
    if number not in WORKTABLE_NAMES["files"]:
        return ""
    anchor = WORKTABLE_NAMES["guide"].format(id=number)
    return (f'<p data-worktable="{number}">{h(WORKTABLE_NAMES["title"])} '
            f'<a href="{h(anchor)}">{h(WORKTABLE_NAMES["label"])}</a></p>')


# Pin these observations to checked release files. A later fix must not inherit them by game version.
ITEM_ADVICE = [
    dict(project=1700306, title="Singleplayer on Forge 51.0.33", label="See the loot error in Launch Help",
         url=SITE + "/launch/#forge-loot", files=[10226483, 10226494], playerOnly=True,
         text="If you used Quick Play and get a loot error when a mob dies or you break a block, quit and back up your world. Try opening a copy from the title screen."),
    dict(project=1720494, title="Transfers on protected servers", label="Bindle controls",
         url=WIKI + "/mods/carry-quarry/#pack-and-unload-a-bindle",
         files=[10265204,9974261],
         text="Try one spare block first. If a chest or cargo transfer is refused, check the bindle, your inventory and the ground before trying again. Sneak-use in air empties the bindle and drops any overflow."),
    dict(project=1699936, title="Protect your gear", label="Dye guide",
         url=WIKI + "/mods/ideas-workshop/#colored-liquids-and-other-worlds",
         files=[9859149,9858754,9858587,9425462,9425450,9425261,9425244,9319150,9319128,9319112,
                9319105,9306658,9306605,9306512,9306448,9206160,9130209,9129820,9039426,9030711],
         text="Use loose dye for colored water, heated Dye Basins and Chromatic blocks. Bundles and harnesses in the eight extra IDEAS colors can be used up as dye, including everything inside a bundle."),
    dict(project=1821831, title="Choosing ammunition", label="Slingshot guide",
         url=WIKI + "/mods/useful-stuff-survival-tools/#load-a-slingshot-or-assemble-arrows",
         files=[9740687,9740320,9738575],
         text="Hold the unloaded slingshot in your main hand and the shot you want in your offhand. With the hands reversed, the quiver or an earlier inventory slot can take priority."),
    dict(project=1821831, title="Moving a quiver", label="Storage guide",
         url=WIKI + "/mods/useful-stuff-survival-tools/#carry-light-and-ammunition",
         files=[9740687,9740320,9738575],
         text="Empty any slots beyond the ninth in the old setup before switching. Close the quiver before changing its contents elsewhere to avoid overwriting those changes."),
    dict(project=1702292, title="Before you launch", label="Graphics guide",
         url=WIKI + "/mods/praseodymium/#adaptive-visuals-and-render-controls",
         files=[9976106,9156957,9146023,9145738,9145586,9144928,9130501,9129684,9129395,9129177,9129004,9128615,9127014,8918322],
         text="This build turns off VSync, sets the frame limit to Unlimited and saves both settings each time you launch Minecraft. To use your preferred settings for this session, change them in Video Settings after startup."),
    {'project': 1821928, 'title': 'Before harvesting', 'label': 'Prickly care', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/#start-a-prickly-patch', 'files': [9751439, 9751498, 9751606, 9751654, 9751655, 9751664, 9751666, 9751669, 9751679, 9751680, 9751682, 10727991, 10727993, 10730097, 10730104, 10730107, 10730112, 10730117, 10730123, 10730124, 10730126, 10730132, 10730135, 10730145, 10730146, 10730148, 10730149, 10730150], 'text': 'Use plain bottles so you keep any named ones. Shear only intact plants. Scrape painted iron with an axe before mining the block.'},
    {'project': 1821928, 'title': 'Check the API filename', 'label': 'Snapshot setup', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/#choose-your-files', 'files': [10727991, 10727993], 'text': 'Keep the API matched to the snapshot, even if a newer one is offered. The API page can show a 26.1-snapshot tag. For 26.4 Snapshot 4 choose fabric-api-0.163.0+26.4.jar. Snapshot 5 needs fabric-api-0.164.1+26.4.jar.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Snapshot+1&loader=Fabric#check-your-files', 'files': [10730097], 'text': 'Use Minecraft 26.3 Snapshot 1 with Fabric API 0.153.1+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds. This build lacks the two prickly cushion recipes.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Snapshot+2&loader=Fabric#check-your-files', 'files': [10730104], 'text': 'Use Minecraft 26.3 Snapshot 2 with Fabric API 0.154.2+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds. This build lacks the two prickly cushion recipes.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Snapshot+4&loader=Fabric#check-your-files', 'files': [10730107], 'text': 'Use Minecraft 26.3 Snapshot 4 with Fabric API 0.155.2+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Snapshot+5&loader=Fabric#check-your-files', 'files': [10730112], 'text': 'Use Minecraft 26.3 Snapshot 5 with Fabric API 0.156.0+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Snapshot+6&loader=Fabric#check-your-files', 'files': [10730117], 'text': 'Use Minecraft 26.3 Snapshot 6 with Fabric API 0.156.1+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Snapshot+7&loader=Fabric#check-your-files', 'files': [10730123], 'text': 'Use Minecraft 26.3 Snapshot 7 with Fabric API 0.157.0+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Snapshot+8&loader=Fabric#check-your-files', 'files': [10730124], 'text': 'Use Minecraft 26.3 Snapshot 8 with Fabric API 0.157.1+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Snapshot+9&loader=Fabric#check-your-files', 'files': [10730126], 'text': 'Use Minecraft 26.3 Snapshot 9 with Fabric API 0.158.1+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Snapshot+10&loader=Fabric#check-your-files', 'files': [10730132], 'text': 'Use Minecraft 26.3 Snapshot 10 with Fabric API 0.159.0+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Pre-Release+1&loader=Fabric#check-your-files', 'files': [10730135], 'text': 'Use Minecraft 26.3 Pre-Release 1 with Fabric API 0.159.3+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Pre-Release+2&loader=Fabric#check-your-files', 'files': [10730145], 'text': 'Use Minecraft 26.3 Pre-Release 2 with Fabric API 0.160.0+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Pre-Release+3&loader=Fabric#check-your-files', 'files': [10730146], 'text': 'Use Minecraft 26.3 Pre-Release 3 with Fabric API 0.160.2+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Release+Candidate+1&loader=Fabric#check-your-files', 'files': [10730148], 'text': 'Use Minecraft 26.3 Release Candidate 1 with Fabric API 0.160.3+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Release+Candidate+2&loader=Fabric#check-your-files', 'files': [10730149], 'text': 'Use Minecraft 26.3 Release Candidate 2 with Fabric API 0.160.4+26.3. The API page lists 26.1-snapshot. Back up your world before changing builds.'},
    {'project': 1821928, 'title': 'Match the 26.3 preview', 'label': 'Check your files', 'url': 'https://wiki.mcmods.esmp.app/mods/heedless-horticulture/?mc=26.3+Release+Candidate+3&loader=Fabric#check-your-files', 'files': [10730150], 'text': 'Use Minecraft 26.3 Release Candidate 3 with Fabric API 0.160.5+26.3. The API page lists 26.3. Back up your world before changing builds.'},
]


def item_notes(index):
    notes = {}
    for entry in ITEM_ADVICE:
        for i in entry["files"]:
            project, file = index[i]
            assert file["role"] == "Primary" and project["id"] == entry["project"]
            notes[i] = notes.get(i, "") + (
                f'<p class="requirements" data-item-advice="{i}"><strong>{h(entry["title"])}</strong> · {h(entry["text"])} '
                f'<a href="{h(entry["url"])}">{h(entry["label"])}</a></p>')
    return notes


def release_notes(plan, index):
    """Give the same edition and cargo advice when opening a file link directly."""
    notes = {}
    for key, cores in plan["workshopPairs"].items():
        file = index[int(key)][1]
        # The Quilt and NeoForge 1.21 instructions and Forge English r1 already cover Complete.
        explained = file.get("installGuide") and file["gameVersions"] == ["1.21"] and file["loaders"] in (["Quilt"], ["NeoForge"])
        if not explained and int(key) not in (9975843, 9971993, 9982022):
            notes[int(key)] = ["Using Complete? Skip this add-on and Core."]
        if 9127724 in cores:
            notes.setdefault(int(key), []).append(
                'Keeping <a href="/projects/grand-workshop/#file-9127724">Core #9127724</a>? '
                'Use Fabric API 0.162.0 or later for 26.3 instead. Keep only one API file.')
    for key, (edition, pair, _, _, manual) in plan["workshop"].items():
        number = int(key)
        if edition == "unlabelled":
            notes[number] = ["This file predates Core and Complete. Back up your world before changing editions."]
        if (edition == "complete" and manual) or (edition == "addon" and pair == "1.19.2|Fabric"):
            notes.setdefault(number, []).append(
                "On Fabric 1.19.2 the Porter can miss blocks you drop. Sneak and use an empty hand "
                "on your Porter to load its cargo directly.")
    return {i: f'<p class="requirements" data-workshop-note="{i}">{" ".join(parts)}</p>'
            for i, parts in notes.items()}


def file_checklists(plan):
    """Offer a checklist only when the planner currently selects the same file."""
    setups = {}
    for pair, choices in plan["rows"].items():
        game, loader = pair.split("|")
        for key, file_id in choices.items():
            setups.setdefault(file_id, []).append((game, loader, key))

    result = {}
    for file_id, options in setups.items():
        links = []
        several_games = len({game for game, _, _ in options}) > 1
        for game, loader, key in options:
            query = urlencode({"game": game, "loader": loader, "mods": key})
            project = plan["projects"][key]["name"]
            text = "Install checklist"
            if len(options) > 1:
                text += f" for {loader}" + (f" {game}" if several_games else "")
            label = f"{text} · {project}"
            if not several_games:
                label += f", Minecraft {game}"
            if len(options) == 1:
                label += f" on {loader}"
            links.append(f'<a class="text-link" data-file-plan href="/install/?{h(query)}#downloads" '
                         f'aria-label="{h(label)}">{h(text)}</a>')
            if key == "carry-quarry":
                setup = urlencode({"mc": game, "loader": loader})
                target = f'{plan["projects"][key]["guide"]}?{setup}#bindle-calculator'
                label = f"Plan bindles · {project}, Minecraft {game} on {loader}"
                links.append(f'<a class="text-link" data-bindle-plan href="{h(target)}" '
                             f'aria-label="{h(label)}">Plan bindles</a>')
        result[file_id] = f'<p class="requirements">{words(links)}</p>'
    # These are the reviewed splits between the single-mod pins. An update
    # to either pin must never turn this into a link to a different setup.
    for game, older, common in (("1.20.1", 5383715, 8784061), ("1.21.1", 6941910, 8786256)):
        pair = game + "|Fabric"
        row = plan["rows"][pair]
        cinder = "cinder-tyrant"
        if (plan["shared"].get(pair) != common
                or plan["builds"][row[cinder]]["required"] != [older]):
            raise ValueError(f"Recheck the shared Fabric API for {pair}")
        api = plan["libraries"][common]
        if api["project"] != 306612 or not api["name"].endswith("+" + game):
            raise ValueError(f"Review the Fabric API label for {pair}")
        for key in (cinder, *(name for name in row if name.startswith("grand-workshop-"))):
            file_id = row[key]
            if setups[file_id] != [(game, "Fabric", key)]:
                raise ValueError(f"Check the shared setup for {file_id}")
            if key != cinder:
                build = plan["builds"][file_id]
                if build["required"] != [common] or (
                        key not in ("grand-workshop-complete", "grand-workshop-core")
                        and build["core"] != row["grand-workshop-core"]):
                    raise ValueError(f"Review Workshop requirements for {file_id}")
            choices = (("grand-workshop-complete", "With Complete"), ("grand-workshop-core", "With Core")) if key == cinder else ((key, "Combined checklist"),)
            targets = []
            for workshop, title in choices:
                params = urlencode({"game": game, "loader": "Fabric", "mods": cinder + "," + workshop})
                targets.append(f'<a class="text-link" href="/install/?{h(params)}#downloads">{h(title)}</a>')
            other = "Grand Workshop" if key == cinder else "Cinder Tyrant"
            result[file_id] += (
                f'<p class="requirements" data-shared-fabric="{file_id}"><strong>Playing with {other} too?</strong> '
                f'Use one copy of {h(api["name"])} for both mods with Fabric Loader 0.19.5 or later. '
                f'Replace the older API if installed. {words(targets)}</p>')
    for file_id, advice in plan["bindleNotes"].items():
        tip = f'<p class="requirements" data-bindle-note="{file_id}">{h(advice)}</p>'
        result[file_id] = tip + result.get(file_id, "")
    for file_id, advice in plan["carryNotes"].items():
        hint = f'<p class="requirements" data-carry-hint="{file_id}"><strong>Before you play</strong> · {h(advice)}</p>'
        result[file_id] = hint + result.get(file_id, "")
    return result


def release_guides(file, route, label):
    """Keep the exact release context on chapters shared by several games."""
    chapter = urlparse(route)
    pairs = file["testedPlatforms"] if file.get("porterToolbox") else version_pairs(file)
    if not (chapter.path.startswith("/mods/") and chapter.fragment and not chapter.query
            and pairs and len({loader for _, loader in pairs}) == 1):
        raise ValueError(f'Check release guide for {file["id"]}')
    choices = []
    for game, loader in pairs:
        params = {"mc": game, "loader": loader}
        if file.get("edition") in ("Core", "Complete"):
            params["edition"] = file["edition"]
        target = chapter._replace(query=urlencode(params)).geturl()
        text = f"{loader} {game} installation guide" if not label else label
        if len(pairs) > 1 and label:
            text += f" for {game}"
        # The existing page filter hides sibling choices on a shared release.
        attrs = f' data-companion="{h(game)}~{h(loader)}"' if len(pairs) > 1 or file.get("porterToolbox") else ""
        choices.append(f'<a{attrs} href="{WIKI}{h(target)}">{h(text)}</a>')
    return choices[0] if len(choices) == 1 else '<span class="file-actions">' + "".join(choices) + '</span>'


SERVER_HEARTS = runpy.run_path(str(ROOT / "tools/server_hearts.py"))


def heart_reader():
    # Keep the no-script view useful with the same example as the interactive preview.
    icon = '<img src="/assets/cinder-heart.png" width="32" height="32" alt="">'
    strip = f"<span>{icon}</span>" * 8 + f"<span>{icon}<b>4</b></span>"
    panel = (ROOT / "tools/heart-reader.html").read_text("utf-8").replace("@icons@", strip)
    def asset(name):
        version = hashlib.sha256((ROOT / "assets" / name).read_text("utf-8").encode()).hexdigest()[:12]
        return f"/assets/{name}?v={version}"
    head = (f'<link rel="stylesheet" href="{asset("heart-reader.css")}">'
            f'<script defer src="{asset("heart-reader.js")}"></script>')
    return panel, head


SERVER_PICKER = json.loads((ROOT / "tools/cinder-server-picker.json").read_text(encoding="utf-8"))


PORTER_PROFILES = json.loads((ROOT / "tools/porter-profiles.json").read_text(encoding="utf-8"))
LAMP_PROFILES = json.loads((ROOT / "tools/lamp-profiles.json").read_text(encoding="utf-8"))


def cultivation_guides(plan, index):
    """Keep earlier add-ons on an accepted Core and packs on their own manifests."""
    packs = {int(p["id"]): p for p in plan["atelier"]}
    for number, (project, file) in index.items():
        if file["role"] != "Primary" or file.get("parentId") is not None:
            continue
        key = str(number)
        params = {"grow": number}
        title = "Plan a Cultivation field"
        if project["id"] == 1700318:
            allowed = plan["workshopPairs"][key]
            (game,), (loader,) = file["gameVersions"], file["loaders"]
            pair = game + "|" + loader
            core = plan["rows"][pair]["grand-workshop-core"]
            if core not in allowed:
                # The original Forge 1.20.1 release only accepts Core 0.0.1.
                core, = allowed
            if plan["workshop"][str(core)][:2] != ["core", pair]:
                raise ValueError(f"Check the Cultivation Core for #{number}")
            params["core"] = core
            title = f"Plan a field with Core #{core}"
        elif project["id"] == 1700306 and file.get("edition") == "Complete":
            kind, pair = plan["workshop"][key][:2]
            if kind != "complete":
                raise ValueError(f"Check the Cultivation edition for #{number}")
        elif project["id"] == 1700495:
            pack = packs[number]
            pair = pack["pair"]
            included, = [n for n in pack["files"] if str(n) in plan["workshop"]]
            if plan["workshop"][str(included)][:2] != ["complete", pair]:
                raise ValueError(f"Check the Atelier contents for #{number}")
        else:
            continue
        game, loader = pair.split("|")
        if key not in RELEASE_DIGESTS or file["gameVersions"] != [game] or file["loaders"] != [loader]:
            raise ValueError(f"Check the Cultivation file for #{number}")
        target = f"{WIKI}/mods/grand-workshop-cultivation/?{urlencode(params)}#field-plan"
        yield number, (f'<p class="requirements cultivation-plan"><a href="{h(target)}" '
                       f'aria-label="{title} for file #{number}">{title}</a></p>')


def hearth_guides(plan, index):
    """Keep archived files and client packs on their own recipes and worktable rules."""
    projects = {"standalone": 1700638, "complete": 1700306, "atelier": 1700495}
    for key, (edition, pair, mode, risk) in plan["hearth"]["files"].items():
        if edition == "core":
            continue
        number = int(key)
        project, file = index[number]
        game, loader = pair.split("|")
        if (project["id"] != projects[edition] or file["role"] != "Primary"
                or file.get("parentId") is not None or key not in RELEASE_DIGESTS
                or file["gameVersions"] != [game] or file["loaders"] != [loader]
                or (edition == "complete" and file.get("edition") != "Complete")
                or mode not in {"shaped", "shapeless"}
                or (risk is None) != (edition == "standalone")):
            raise ValueError(f"Check the Hearthworks guide entry for {key}")
        hints = []
        if risk is None:
            hints.append("Check your Core version and use a plain furnace at the worktable.")
        elif risk:
            hints.append("Store renamed furnaces in a chest first. This worktable can consume them.")
        if mode == "shapeless":
            hints.append("All four designs share a recipe. Choose your design at the worktable.")
        target = f"{WIKI}/mods/grand-workshop-hearthworks/?hearth={number}#try-a-hearthworks-recipe"
        hints.append(f'<a href="{h(target)}" aria-label="Try Hearthworks recipes for file #{number}">Try Hearthworks recipes</a>')
        yield number, f'<p class="requirements hearth-plan">{" ".join(hints)}</p>'


GARDEN_FILES = json.loads((ROOT / "tools/garden-files.json").read_text(encoding="utf-8"))


EXPEDITION_FILES = json.loads((ROOT / "tools/expedition-files.json").read_text(encoding="utf-8"))


OUTFIT_FILES = json.loads((ROOT / "tools/outfit-files.json").read_text(encoding="utf-8"))


def outfit_guide(project, file):
    slugs = {1821831: "survival-tools", 1822067: "server-tools", 1822077: "server-resources"}
    if project["id"] not in slugs or file["role"] != "Primary":
        return ""
    key = str(file["id"])
    pin = OUTFIT_FILES.get(key)
    if (not pin or pin["project"] != project["id"] or pin["games"] != file["gameVersions"]
            or pin["loaders"] != file["loaders"] or pin["sha256"] != RELEASE_DIGESTS.get(key)
            or file["channel"] != "Release"):
        raise ValueError(f"Check Useful Stuff file {key} against the equipment guide")
    title = "Compare item artwork" if pin["project"] == 1822077 else "Plan gear and supplies"
    if key == "9740372":
        title = "Check the format warning and replacement"
    links = []
    for game, loader, _ in pin["routes"]:
        params = {"mc": game}
        if loader:
            params["loader"] = loader
        if key == "9740372":
            params["oldpack"] = key
        dest = f'{WIKI}/mods/useful-stuff-{slugs[pin["project"]]}/?{urlencode(params)}#gear-list'
        label = " ".join(x for x in (game, loader) if x)
        links.append(f'<a href="{h(dest)}" data-outfit="{key}" aria-label="{h(title)} for {h(label)}">{h(label)}</a>')
    return f'<p class="requirements">{h(title)} · {" · ".join(links)}</p>'


def expedition_guide(project, file):
    if project["id"] != 1699926 or file["role"] == "Source" or file.get("vesperwoodShelves") or file.get("gemSmithing") or file.get("pyriteArmor") or file.get("cinnabarDagger") or file.get("deepClusters") or file.get("lensReadings") or file.get("toolMarks") or file.get("storageBlocks") or file.get("masonryFixes"):
        return ""
    key = str(file["id"])
    pin = {k: file[k] for k in ("role", "loaders", "channel")}
    pin.update(project=project["id"], games=file["gameVersions"], sha256=RELEASE_DIGESTS.get(key))
    if pin != EXPEDITION_FILES.get(key):
        raise ValueError(f"Check the mining planner against file {key}")
    pack = pin["role"] == "Resource pack"
    title = "Check Ore Shapes coverage on your route" if pack else "Plan a mining trip and check your pickaxe"
    query = {"mc": "1.20.1"}
    if not pack:
        query["loader"] = pin["loaders"][0]
    query["mining"] = key
    url = f"{WIKI}/mods/more-ores-more-fun/?{urlencode(query)}#expedition"
    return f'<p class="requirements"><a data-expedition="{key}" href="{h(url)}">{title}</a></p>'


def garden_guide(project, file):
    mod = project["id"] == 1821928
    if not (mod or project["id"] == 1822031) or file["role"] != "Primary":
        return ""
    key = str(file["id"])
    pin = GARDEN_FILES.get(key)
    if (not pin or pin["project"] != project["id"] or pin["games"] != file["gameVersions"]
            or pin["loaders"] != file["loaders"] or pin["sha256"] != RELEASE_DIGESTS.get(key)
            or file["channel"] != "Release" or file.get("parentId")):
        raise ValueError(f"Check the harvest guide for {key}")
    slug = "heedless-horticulture" if mod else "heedless-horticulture-server-edition"
    chapter = "garden-list" if mod else "harvest-planner"
    title = "Combine recipes and count supplies" if mod else "Plan a harvest on your server"
    links = []
    for game in pin["games"]:
        supported = pin["loaders"] if mod else [k for v,k in file["testedPlatforms"] if v == game]
        assert supported and set(supported) <= set(pin["loaders"])
        for loader in (supported if mod or len(supported) == 1 else [""]):
            query = {"mc": game}
            if loader:
                query["loader"] = loader
            dest = f"{WIKI}/mods/{slug}/?{urlencode(query)}#{chapter}"
            label = (loader + " " + game).strip()
            links.append(f'<a href="{h(dest)}" data-harvest="{key}">{h(label)}</a>')
    return f'<p class="requirements">{title} · {" · ".join(links)}</p>'


def porter_guide(project, file):
    key = str(file["id"])
    profile = PORTER_PROFILES.get(key)
    if not profile:
        return ""
    edition = {1700322: "standalone", 1700306: "complete", 1700495: "atelier"}.get(project["id"])
    if (not edition or profile["edition"] != edition or profile["sha256"] != RELEASE_DIGESTS.get(key)
            or file["role"] != "Primary" or file.get("parentId") is not None or file["channel"] != profile.get("channel", "Release")
            or file["gameVersions"] != [profile["game"]] or file["loaders"] != [profile["loader"]]
            or (edition == "complete" and file.get("edition") != "Complete")):
        raise ValueError(f"Check the Porter guide entry for {key}")
    params = {"mc": profile["game"], "loader": profile["loader"], "porter": key}
    target = f"{WIKI}/mods/grand-workshop-companions/?{urlencode(params)}#porter-cargo"
    note = "Missing the Porter Assembly Kit in your recipe book? Use the grid in this guide. " if profile.get("oldUnlock") else ""
    return (f'<p class="requirements porter-plan">{note}<a href="{h(target)}" '
            f'aria-label="Try Porter cargo and kit costs for file #{key}">Try Porter cargo and kit costs</a></p>')


def lamp_guide(project, file):
    key = str(file["id"])
    profile = LAMP_PROFILES.get(key)
    if not profile:
        return ""
    edition = {1700328: "standalone", 1700306: "complete", 1700495: "atelier"}.get(project["id"])
    if (not edition or profile["edition"] != edition or profile["sha256"] != RELEASE_DIGESTS.get(key)
            or file["role"] != "Primary" or file.get("parentId") is not None or file["channel"] != profile.get("channel", "Release")
            or file["gameVersions"] != [profile["game"]] or file["loaders"] != [profile["loader"]]
            or (edition == "complete" and file.get("edition") != "Complete")):
        raise ValueError(f"Check the Signalworks guide entry for {key}")
    params = {"lampFile": key}
    if edition != "atelier":
        params.update(mc=profile["game"], loader=profile["loader"])
    if edition == "complete":
        params["edition"] = "Complete"
    target = f"{WIKI}/mods/grand-workshop-signalworks/?{urlencode(params)}#lamp-bench"
    care = "Put named dust and frame materials away before using this older worktable. " if profile.get("unprotected") else ""
    return f'<p class="requirements lamp-plan">{care}<a href="{h(target)}">Plan Signalworks lamps and materials</a></p>'


PASSAGEWAYS_PROFILES = json.loads((ROOT / "tools/passageways-profiles.json").read_text(encoding="utf-8"))


def passageways_guide(project, file):
    key = str(file["id"])
    profile = PASSAGEWAYS_PROFILES.get(key)
    if not profile:
        return ""
    edition = {1700457: "standalone", 1700306: "complete", 1700495: "atelier"}.get(project["id"])
    if (not edition or profile["edition"] != edition or profile["sha256"] != RELEASE_DIGESTS.get(key)
            or file["role"] != "Primary" or file.get("parentId") is not None or file["channel"] != profile.get("channel", "Release")
            or file["gameVersions"] != [profile["game"]] or file["loaders"] != [profile["loader"]]
            or (edition == "complete" and file.get("edition") != "Complete")):
        raise ValueError(f"Check the Passageways guide entry for {key}")
    params = {"gateFile": key, "mc": profile["game"], "loader": profile["loader"]}
    if edition == "complete":
        params["edition"] = "Complete"
    target = f"{WIKI}/mods/grand-workshop-passageways/?{urlencode(params)}#gate-list"
    care = "Store named or customized ingredients first. This worktable can use them up. " if profile.get("unprotected") else ""
    return f'<p class="requirements gate-plan">{care}<a href="{h(target)}">Plan Passageways gates and trim</a></p>'


# Reviewed Server Edition client files, in Minecraft version order.
# Versions 1.21.4 and 1.21.5 use HUD 0.0.2, which clears the hotbar border.
SERVER_HEART_HUDS = {
    ("1.20.1",): (9747631, 9859252),
    ("1.21.1",): (9861382, 9967064),
    ("1.21.3",): (10226097,),
    ("1.21.4",): (9979170,),
    ("1.21.5",): (9979172,),
    ("1.21.6",): (9977946,),
    ("1.21.7", "1.21.8"): (9979632,),
    ("1.21.9", "1.21.10"): (9981268,),
    ("1.21.11",): (10227275,),
}


def hud_preview_choices(pack, index):
    # The two shared JARs need a game even when the file ID is unambiguous.
    links = []
    pairs = set()
    for games, ids in reversed(list(SERVER_HEART_HUDS.items())):
        for game in reversed(games):
            for ident in ids:
                owner, hud = index[ident]
                loader, = hud["loaders"]
                if (owner["id"] != 1823067 or hud["role"] != "Optional client HUD"
                        or game not in hud["gameVersions"] or (game, loader) in pairs):
                    raise ValueError(f"Check Heart Outlines preview for {game} and {ident}")
                pairs.add((game, loader))
                target = pack["hudRoutes"][str(ident)].replace("#relic-artwork", "&mc="+game+"#relic-artwork")
                links.append(f'<p data-hud-pair="{h(game)}~{h(loader)}"><a href="{h(target)}">{h(game)} · {h(loader)} HUD</a></p>')
    if pairs != set(map(tuple, pack["staticPlatforms"])):
        raise ValueError("Check Heart Outlines client choices")
    return '<details data-hud-previews><summary>Preview the icon by version and client loader</summary>'+''.join(links)+'</details>'


def server_hud_options(plugin, file_index):
    if str(plugin["id"]) not in SERVER_PICKER:
        return ""
    games = tuple(sorted(plugin["gameVersions"], key=natural))
    options = SERVER_HEART_HUDS.get(games, ())
    previous = plugin.get("optionalHudFileId") or plugin.get("compatibleHudFileId")
    if previous and previous not in options:
        raise ValueError(f"Check the Server Edition HUD recommendation for {plugin['id']}")
    if not options:
        return ('<p class="requirements ct-hud">No matching Heart HUD for this version. '
                'You can play without it.</p>')
    choices = []
    for fid in options:
        owner, hud = file_index[fid]
        key = str(fid)
        if (owner["id"] != 1823067 or key not in SERVER_PICKER or SERVER_PICKER[key] != RELEASE_DIGESTS.get(key)
                or hud["role"] != "Optional client HUD" or hud["environments"] != ["Client"]
                or hud["channel"] != "Release" or tuple(sorted(hud["gameVersions"], key=natural)) != games
                or not hud["downloadUrl"].endswith("/download/" + key)):
            raise ValueError(f"Check Server Edition client file {fid}")
        loader, = hud["loaders"]
        label = h(loader) + (" HUD 0.0.2" if hud.get("hotbarBorderFixed") else " HUD")
        choice = f'<a href="{url(hud["downloadUrl"])}">{label}</a>'
        if loader == "Fabric":
            dep, = hud["dependencies"]
            if dep["projectId"] != 306612 or dep["relation"] != "Required dependency":
                raise ValueError(f"Check Fabric API for HUD {fid}")
            apis = []
            for game in games:
                entry = dep["filesByGame"][game] if len(games) > 1 else dep
                api = entry["fileUrl"]
                if api != f'https://www.curseforge.com/minecraft/mc-mods/fabric-api/files/{entry["fileId"]}':
                    raise ValueError(f"Check Fabric API for HUD {fid} on {game}")
                scope = ""
                label = "Fabric API"
                if len(games) > 1:
                    pairs = [f"{g}~{l}" for g, l in version_pairs(plugin) if g == game]
                    scope = " " + attrs(companion=pairs)
                    label += " for " + h(game)
                target = url(api.replace("/files/", "/download/"))
                apis.append(f'<a{scope} href="{target}">{label}</a>')
            if len(apis) == 1:
                choice += " with " + apis[0]
            else:
                choice += " needs one matching API build. " + " ".join(apis)
        choices.append(choice)
    note = " Remove HUD 0.0.1 first." if any(fid in (9979170, 9979172) for fid in options) else ""
    return ('<p class="requirements ct-hud"><strong>Optional Heart HUD.</strong> '
            'Install only one HUD in your client’s <code>mods/</code> folder. '
            + " or ".join(choices) + "." + note + "</p>")


def hud_artwork(index):
    # A client sprite never substitutes for server artwork or a server plugin.
    project, art = next((p,f) for p,f in index.values() if f.get("hudOutlines"))
    ident = art["id"]
    root = WIKI+"/mods/cinder-tyrant-server-"
    url = project["projectUrl"]
    if (project["id"] != 1823067 or art["role"] != "Resource pack" or art["channel"] != "Release"
            or art["parentId"] != 10226851 or not art["filename"].endswith(".zip")
            or art["environments"] != ["Client"] or art["sha256"] != RELEASE_DIGESTS.get(str(ident))
            or art.get("hosting") or art.get("serverPlugins") or art.get("compatibleModFileIds")
            or art["downloadUrl"] != f'{url}/download/{ident}' or art["pageUrl"] != f'{url}/files/{ident}'):
        raise ValueError("Check Cinder Heart Outlines against its release")
    routes, pairs = {}, {}
    for p, f in index.values():
        n = f["id"]
        cinder = p["id"] == project["id"]
        hud = cinder and f["role"] == "Optional client HUD"
        plugin = cinder and f["role"] == "Primary"
        if (bool(f.get("hudOutlines")) != (n == ident) or ("heartOutlineId" in f) != hud
                or ("relicArtworkRoutes" in f) != plugin or f.get("optionalPackId") == ident):
            raise ValueError(f"Check the client and server artwork roles on {n}")
        if plugin:
            expected = {game: root + f'edition/?relics={n}' + (f'&mc={game}' if len(f["gameVersions"]) > 1 else '')
                        + '#relic-artwork' for game in f["gameVersions"]}
            if f["relicArtworkRoutes"] != expected:
                raise ValueError(f"Check the server artwork guide for plugin {n}")
        if hud:
            if (f["heartOutlineId"] != ident or f["environments"] != ["Client"] or f["channel"] != "Release"
                    or len(f["loaders"]) != 1 or not f["filename"].endswith(".jar")):
                raise ValueError(f"Check the Heart display on {n}")
            routes[str(n)] = root + f'hud-and-resources/?heartHud={n}#relic-artwork'
            pairs[str(n)] = [list(pair) for pair in version_pairs(f)]
    platforms = {tuple(pair) for options in pairs.values() for pair in options}
    if (len(routes) != 13 or routes != art["hudRoutes"] or sorted(map(int,routes)) != art["compatibleHudFileIds"]
            or len(platforms) != 13 or len(version_pairs(art)) != 13 or set(map(tuple,version_pairs(art))) != platforms
            or set(art["gameVersions"]) != {g for g,l in platforms} or set(art["loaders"]) != {l for g,l in platforms}):
        raise ValueError("Check the exact Heart Outlines platform list")
    return dict(type="hud-art", project=project["id"], id=ident, path=local_route(project), bytes=art["bytes"],
                name=art["filename"], url=art["downloadUrl"], details=art["pageUrl"], sha256=art["sha256"],
                games=art["gameVersions"], platforms=version_pairs(art), huds=art["compatibleHudFileIds"],
                routes=routes, pairs=pairs)


def heart_outline_links(f, index):
    if f.get("heartOutlineId"):
        art = index[f["heartOutlineId"]][1]
        setup = art["hudRoutes"][str(f["id"])]
        return (f'<p class="requirements ct-outline"><a href="{h(setup)}">Preview Heart Outlines</a> · '
                f'<a href="{h(art["downloadUrl"])}">Download optional client ZIP</a>. '
                'Leave it zipped in <code>resourcepacks/</code> and enable it above the HUD. '
                'Only the counter icon changes. Compatibility checked from files.</p>')
    if f.get("relicArtworkRoutes"):
        links = []
        for game,url in f["relicArtworkRoutes"].items():
            scope = attrs(companion=[f"{g}~{l}" for g,l in version_pairs(f) if g == game])
            label = "Customize item outlines" + (f" · {game}" if len(f["gameVersions"]) > 1 else "")
            links.append(f'<p class="requirements ct-relics" {scope}><a href="{h(url)}">{h(label)}</a></p>')
        return "".join(links)
    return ""



def server_picker(file):
    # Only route files recognized by the dedicated artwork and HUD checker.
    key = str(file["id"])
    if key not in SERVER_PICKER:
        return ""
    if SERVER_PICKER[key] != RELEASE_DIGESTS.get(key):
        raise ValueError(f"Check the Server Edition picker entry for {key}")
    label = {"Primary": "Find matching artwork and HUDs",
             "Optional client HUD": "Check this HUD with your server",
             "Resource pack": "Find plugins for this artwork"}[file["role"]]
    return (f'<p class="requirements ct-pair"><a href="{WIKI}/mods/cinder-tyrant-server-edition/'
            f'?ctFile={key}#check-your-pack">{label}</a></p>')


def heart_use(reward):
    if reward == "equip":
        return ("equip", " cinder hearts equip equippable health hp kiln shard fire resistance crafting netherite ingot",
                '<strong>Equip for health.</strong> Tap Use once for +2 max HP, up to the health limit. '
                'You can also craft a netherite ingot with one unequipped Heart and four gold ingots. '
                f'The boss drops one <a href="{WIKI}/mods/cinder-tyrant/#use-a-kiln-shard">Kiln Shard</a> for the group.')
    item = {"apple": "a golden apple", "enchanted": "an enchanted golden apple", "ingot": "a netherite ingot"}[reward]
    return ("craft", " cinder hearts crafting only ingredient " + item,
            f'<strong>Crafting only.</strong> Combine one Cinder Heart and four gold ingots in any pattern for {item}. '
            'The boss drops no Kiln Shard in this file.')


def file_row(f, names, file_index, checklist="", runtime=None, requirements=None, note=""):
    channel = str(f["channel"])
    role = str(f.get("role") or "")
    games = f.get("gameVersions") or []
    f = with_source_platforms(f, file_index)
    loaders = f.get("loaders") or []
    title = PACK_TITLES.get(f["id"], f["name"])
    edition_label = " and ".join(f.get("sharedWorkshopEditions", [])) or f.get("edition")
    meta = list(dict.fromkeys([*games, *loaders, edition_label, channel]))
    if "testedPlatforms" in f or "staticPlatforms" in f:
        pairs = version_pairs(f)
        if f.get("relicOutlines"):
            pairs = sorted(pairs, key=lambda pair: natural(pair[0]), reverse=True)
        meta = [platform + " " + ", ".join(game for game, loader in pairs if loader == platform)
                for platform in loaders] + [channel]
    meta = [part for part in meta if part]
    if role and role.lower() not in ("primary", "main", "release", "standalone", "main file", "primary file"):
        meta.append(role.replace("_"," ").replace("-"," "))
    search = " ".join([title, f["filename"], *meta]).lower()
    if title != f["name"]:
        search += " " + f["name"].lower()
    file_owner = file_index[f["id"]][0]
    checklist += archive_target(file_owner, f)
    search += " " + file_owner["name"].lower()
    if is_resource_pack(file_owner, f):
        search += " resource pack"
    platform = runtime or [f.get("runtimeVersion"), *(f.get("java") or [])]
    if runtime and not f.get("runtimeVersion"):
        checklist = f'<p class="requirements" data-file-runtime="{int(f["id"])}">{h(words(runtime))}</p>' + checklist
        platform = []
    extra = [*platform, *(f.get("environments") or [])]
    if f.get("runtimeProfile", "").startswith(("Legacy Fabric", "Ornithe Fabric")):
        extra.insert(0, f["runtimeProfile"])
    date = str(f["date"])[:10]
    size = int(f.get("bytes") or 0)
    weight = (f'{size / 1048576:.1f} MiB' if size >= 1048576 else f'{size / 1024:.1f} KiB') if size else ''
    dependencies = []
    included = []
    for dep in (requirements if requirements is not None else f.get("dependencies") or []):
        relation = str(dep.get('relation','')).lower()
        if relation not in REQUIRED_RELATIONS and relation != "includes":
            continue
        named = names.get(dep.get("projectId"), {})
        dep_url = dep.get("fileUrl") or dep.get("pageUrl") or named.get("projectUrl")
        dep_name = dep.get("fileLabel") or dep.get("name") or named.get("name")
        if dep_url and dep_name:
            links = included if relation == "includes" else dependencies
            label = f'<a href="{url(dep_url)}">{h(dep_name)}</a>'
            # dev.8 predates the lower API minimum of the newer 26.3 builds.
            if f["id"] in (9127722, 9127724) and dep.get("projectId") == 306612:
                assert games == ["26.3"] and loaders == ["Fabric"]
                label = ('<a href="https://www.curseforge.com/minecraft/mc-mods/fabric-api/files/9078180">'
                         'Fabric API 0.162.0+26.3 (#9078180)</a> or later for Minecraft 26.3. '
                         'Replace #8882089 if installed. Keep only one Fabric API JAR.')
            # These three Forge 1.21.1 add-ons were also tested together with English r1.
            if f["id"] in (9975843, 9971993, 9982022) and dep.get("fileId") == 9858219:
                owner, english = file_index[10018941]
                assert owner["id"] == dep["projectId"] == 1700306
                assert english["edition"] == "Core" and english["channel"] == "Release"
                assert games == english["gameVersions"] == ["1.21.1"] and loaders == english["loaders"] == ["Forge"]
                assert english["runtimeVersion"] == f["runtimeVersion"] == "Forge 52.1.20"
                label = (f'one copy of <a href="{url(english["downloadUrl"])}">Grand Workshop Core 0.0.1 for Forge 1.21.1 '
                         f'(English r1)</a> or the <a href="{url(dep_url)}">original Core 0.0.1</a>. '
                         'English r1 fixes the names of all five worktables. If you use Complete, skip both Core and this add-on.')
            if dep.get("projectId") == 1700306 and f.get("previousHearthworksFileId"):
                _, earlier = file_index[f["previousCompatibleCoreFileId"]]
                label += f' or <a href="{url(earlier["downloadUrl"])}">Core 0.0.1</a>'
            choices = dep.get("filesByGame", {})
            if choices:
                installs = [f'<a href="{url(pin["fileUrl"])}">Minecraft {h(game)}</a>' for game,pin in choices.items()]
                label += ' (' + ' or '.join(installs) + ')'
            links.append(label)
    technical = h(words([x for x in [date, weight, *extra] if x]))
    requires = '<p class="requirements">Requires ' + ", ".join(dependencies) + "</p>" if dependencies else ""
    requires += note
    if f.get("carryNeo121"):
        assert not f["dependencies"] and f.get("optionalPackId")==9965246 and "sourceFileId" not in f
        requires += ('<p>Use Java 21 and NeoForge 21.0.167. Put this JAR in the <code>mods</code> folder '
                     'on each client and the server. MixinExtras is included.</p>')
    if f.get("cinderNeo121"):
        assert not f["dependencies"] and f.get("optionalPackId")==9972876 and "sourceFileId" not in f
        requires += ('<p>Use Java 21 and NeoForge 21.0.167. Put the boss JAR in the <code>mods</code> folder '
                     'on each client and the server. No other mod is required.</p>')
    if f.get("installGuide") in ("/mods/grand-workshop/#forge-on-minecraft-1-21-1",
                                  "/mods/grand-workshop/#neoforge-on-minecraft-1-21-1") and f.get("sourceFileId"):
        _, editable = file_index[f["sourceFileId"]]
        assert editable["role"]=="Source" and editable["parentId"]==f["id"]
        assert f["edition"]=="Complete" and games==["1.21.1"] and f["java"]==["Java 21"]
        assert loaders in (["Forge"],["NeoForge"]) and not f["dependencies"]
        requires += ('<p>Place a Walnut Block above a chest to make a Cabinet or beside it to make a Tool Chest. '
                     'Pick up a chest and redstone dust to unlock all 80 designs. '
                     'This file includes the five corrected English worktable names.</p>'
                     f'<p>For developers · <a href="{url(editable["downloadUrl"])}">Editable source ZIP</a>. '
                     'Keep this ZIP outside the mods folder.</p>')
    if f.get("installGuide") in ("/mods/grand-workshop/#fabric-on-minecraft-1-20-1",
                                  "/mods/grand-workshop/#forge-on-minecraft-1-20-1",
                                  "/mods/grand-workshop/#quilt-on-minecraft-1-20-1") and f.get("sourceFileId"):
        _, editable = file_index[f["sourceFileId"]]
        assert editable["role"]=="Source" and editable["parentId"]==f["id"]
        assert f["edition"]=="Complete" and games==["1.20.1"] and f["java"]==["Java 17"]
        assert [d["fileId"] for d in f["dependencies"]]=={"Fabric":[8784061],"Forge":[],"Quilt":[5955603]}[loaders[0]]
        requires += ('<p>Place a Walnut Block above a chest to craft a Cabinet. Put it diagonally above the chest for a Double Drawer. '
                     'Pick up a chest and redstone dust to unlock all 80 designs. '
                     'The five English worktable names are included. Remove the Worktable Names pack when updating.</p>'
                     f'<p>For developers · <a href="{url(editable["downloadUrl"])}">Editable source ZIP</a>. '
                     'Keep this ZIP outside the mods folder.</p>')
    if f.get("installGuide")=="/mods/grand-workshop/#fabric-on-minecraft-1-21-11":
        _, editable = file_index[f["sourceFileId"]]
        assert editable["role"]=="Source" and editable["parentId"]==f["id"]
        assert f["edition"]=="Complete" and games==["1.21.11"] and f["java"]==["Java 21"]
        assert loaders==["Fabric"] and [d["fileId"] for d in f["dependencies"]]==[8525513]
        requires += ('<p>Craft 80 distinct Cabinetry, Gallery and Signalworks designs. '
                     'The five English worktable names are fixed in this file.</p>'
                     f'<p>For developers · <a href="{url(editable["downloadUrl"])}">Editable source ZIP</a>. '
                     'Keep this ZIP outside the mods folder.</p>')
    if f.get("installGuide") in ("/mods/grand-workshop/#fabric-on-minecraft-26-3",
                                 "/mods/grand-workshop/#neoforge-on-minecraft-26-3"):
        _, editable = file_index[f["sourceFileId"]]
        assert editable["role"] == "Source" and editable["parentId"] == f["id"]
        assert f["edition"] == "Complete" and games == ["26.3"] and f["java"] == ["Java 25"]
        assert loaders in (["Fabric"], ["NeoForge"])
        assert [d["fileId"] for d in f["dependencies"]] == ([8882089] if loaders == ["Fabric"] else [])
        requires += ('<p>Craft 80 distinct Cabinetry, Gallery and Signalworks designs. '
                     'English worktable names are built in.</p>'
                     f'<p>For developers · <a href="{url(editable["downloadUrl"])}">Editable source ZIP</a>. '
                     'Keep this ZIP outside the mods folder.</p>')
    if f.get("installGuide")=="/mods/grand-workshop/#quilt-on-minecraft-1-21-1":
        _, source = file_index[f["sourceFileId"]]
        assert source["parentId"]==f["id"] and source["role"]=="Source"
        assert f["edition"]=="Complete" and [d["fileId"] for d in f["dependencies"]]==[8786256]
        requires += ('<p>Install Complete and Fabric API together on each client and the server. '
                     'Use Java 21 and Quilt Loader 0.30.2. Complete already includes Core and all nineteen collections.</p>'
                     f'<p><a href="{WIKI}/mods/grand-workshop/?mc=1.21.1#complete-0-0-3-quilt-1-21-1-recipes">See the 80 corrected recipes</a>'
                     f' · <a href="{url(source["downloadUrl"])}">Editable source ZIP</a></p>')
    if f.get("installGuide")=="/mods/grand-workshop/#fabric-on-minecraft-1-21-1":
        _, source = file_index[f["sourceFileId"]]
        assert source["parentId"]==f["id"] and source["role"]=="Source"
        assert f["edition"]=="Complete" and [d["fileId"] for d in f["dependencies"]]==[8786256]
        requires += ('<p>Install Complete and Fabric API together on each client and the server. '
                     'Use Java 21 and Fabric Loader 0.19.5 or newer. Complete already includes Core and all nineteen collections.</p>'
                     '<p>The optional English ZIP fixes stray characters in all five worktable names. '
                     'Keep this ZIP in the client’s resourcepacks folder and enable it above Fabric Mods.</p>'
                     f'<p><a href="{WIKI}/mods/grand-workshop/#complete-0-9-3-fabric-1-21-1-recipes">See the 80 corrected recipes</a>'
                     f' · <a href="{url(source["downloadUrl"])}">Editable source ZIP</a></p>')
    if f.get("installGuide")=="/mods/grand-workshop/#fabric-on-minecraft-1-21":
        _, source = file_index[f["sourceFileId"]]
        assert source["parentId"]==f["id"] and source["role"]=="Source"
        assert f["edition"]=="Complete" and [d["fileId"] for d in f["dependencies"]]==[5605482]
        requires += ('<p>Install Complete and Fabric API together on each client and the server. '
                     'Use Java 21 and Fabric Loader 0.19.5 or newer. Complete already includes Core and all nineteen collections.</p>'
                     '<p>All five English worktable names are built in. You can disable the older English names pack.</p>'
                     f'<p><a href="{WIKI}/mods/grand-workshop/?mc=1.21#complete-0-9-3-fabric-1-21-1-recipes">See the 80 corrected recipes</a>'
                     f' · <a href="{url(source["downloadUrl"])}">Editable source ZIP</a></p>')
    if f.get("installGuide")=="/mods/grand-workshop/#quilt-on-minecraft-1-21" and f["id"] not in (10023252,10023312):
        _, source = file_index[f["sourceFileId"]]
        assert source["parentId"]==f["id"] and source["role"]=="Source"
        assert f["edition"]=="Complete" and [d["fileId"] for d in f["dependencies"]]==[5605482]
        requires += ('<p>Install Complete and Fabric API together on each client and the server. '
                     'Use Java 21 and Quilt Loader 0.30.2. Complete already includes Core and all nineteen collections.</p>'
                     '<p>All five English worktable names are built in. Look for Carpenter’s Worktable in your inventory.</p>'
                     f'<p><a href="{WIKI}/mods/grand-workshop/?mc=1.21#complete-0-0-3-quilt-1-21-1-recipes">See the 80 corrected recipes</a>'
                     f' · <a href="{url(source["downloadUrl"])}">Editable source ZIP</a></p>')
    if f.get("cinderQuilt1211"):
        _, editable = file_index[f["sourceFileId"]]
        assert editable["role"]=="Source" and editable["parentId"]==f["id"] and f.get("optionalPackId")==9972876
        assert [d["fileId"] for d in f["dependencies"]]==[8786256]
        requires += ('<p>Use Java 21 and Quilt Loader 0.30.2. Put the boss JAR and Fabric API in '
                     '<code>mods</code> on each client and the server. Remove any other edition of Cinder Tyrant.</p>'
                     f'<p><a href="{url(editable["downloadUrl"])}">Editable source ZIP</a> for developers</p>')
    if f.get("paperRevival005"):
        requires += f'<p>{release_guides(f, f["installGuide"], "")}</p>'
    elif f.get("installGuide"):
        requires += f'<p><a href="{WIKI}{h(f["installGuide"])}">{h(loaders[0])} {h(games[0])} installation guide</a></p>'
    if f.get("artworkGuide"):
        requires += (f'<p>Use <code>/cindertyrant pack</code> in game to get the optional boss and reward artwork. '
                     f'<a href="{WIKI}{h(f["artworkGuide"])}">Install the artwork manually</a></p>')
    if f.get("workshopOriginalNeoForge") or f.get("workshopOriginalForge"):
        edition = h(f["edition"])
        requires += (f'<p>Place {edition} in the <code>mods/</code> folder on the server and each client. '
                     f'Use {h(f["runtimeVersion"])} with Java 21.</p>')
        if f["edition"] == "Complete":
            requires += '<p>Complete includes Core and all nineteen collections. Install one edition per instance.</p>'
        else:
            requires += '<p>Core includes the five worktables, materials and tools. Choose Complete for the collections.</p>'
        if shared_id := f.get("sharedWorkshopSourceId"):
            _, editable = file_index[shared_id]
            assert editable["role"] == "Source" and f["edition"] in editable["sharedWorkshopEditions"]
            requires += f'<p><a href="{url(editable["downloadUrl"])}">Editable source for Core and Complete</a></p>'
    if f["id"] in (10023252, 10023312):
        dependency, = f["dependencies"]
        api = dependency["fileUrl"].replace("/files/", "/download/")
        edition = h(f["edition"])
        requires += (f'<p>Put {edition} and <a href="{url(api)}">Fabric API 0.102.0+1.21</a> in the '
                     'Minecraft 1.21 <code>mods/</code> folder on the server and each client. '
                     'Start with Quilt Loader 0.30.2 and Java 21.</p>')
        if f.get("validatedManualInstall"):
            requires += '<p>Complete includes the five Core worktables and all nineteen collections. Install one Workshop edition.</p>'
            if (any(r["id"] == 306612 and r["type"] == "RequiredDependency" for r in f["publicOfficialDependencyRelations"])
                    and {"modId":306612, "relationType":3} in f["publicDistributionRelations"]):
                requires += '<p>CurseForge lists Fabric API as required for Complete.</p>'
    # File links bypass the project introduction. Use the same ID groups as
    # the install checker and keep the Snapshot 6 crafting issue separate.
    if role == "Primary" and file_owner["slug"] in ("carry-quarry", "ideas-workshop"):
        for version, pair in SHULKER_ADVICE["versions"].items():
            if any(f["id"] in ids for ids in pair):
                url_guide = f'{WIKI}/mods/{file_owner["slug"]}/?mc={version}&amp;loader=Fabric#shulker-boxes-and-dyes'
                requires += (f'<p class="requirements" data-file-shulker="{f["id"]}"><strong>Using Carry &amp; Quarry with IDEAS Workshop?</strong> '
                             f'{h(SHULKER_ADVICE["pair"])} <a href="{url_guide}">Dye guide</a></p>')
                break
            if f["id"] in SHULKER_ADVICE["crossLoader"].get(version, []):
                assert file_owner["slug"] == "carry-quarry" and "Fabric" not in loaders and games == [version]
                requires += (f'<p class="requirements" data-file-shulker="{f["id"]}"><strong>Using a Fabric IDEAS Workshop file?</strong> '
                             f'{h(SHULKER_ADVICE["unsupported"])} <a href="{WIKI}/mods/carry-quarry/#shulker-boxes-and-dyes">Dye guide</a></p>')
                break
    if f["id"] == 9030711:
        requires += (f'<p class="requirements" data-shulker-advice="snapshot"><strong>Before crafting</strong> · '
                     f'{h(SHULKER_ADVICE["snapshot"])} <a href="{WIKI}/mods/ideas-workshop/#shulker-boxes-and-dyes">Dye guide</a></p>')
    if f["id"] == 10023626:
        dependency, = f["dependencies"]
        api = dependency["fileUrl"].replace("/files/", "/download/")
        requires += (f'<p>Put Carry &amp; Quarry and <a href="{url(api)}">Fabric API 0.116.17+1.21.1</a> '
                     'in <code>mods/</code> on the server and each client. Use Minecraft 1.21.1, Quilt Loader 0.30.2 and Java 21.</p>')
    if f["id"] == 10023255:
        requires += (f'<p>Stop Paper, replace the previous Cinder Tyrant JAR in the server <code>plugins/</code> '
                     f'folder with <code>{h(f["filename"])}</code>, then start with Java 21.</p>')
    if f.get("workshopCoreLibraryId"):
        guide = f'{WIKI}/mods/grand-workshop/?mc={h(games[0])}#workshop-core-{int(f["id"])}'
        requires += f'<p><a href="{guide}">Core and Complete setup for {h(loaders[0])} {h(games[0])}</a></p>'
    if file_index[f["id"]][0]["id"] == 1702292 and f["role"] == "Primary" and len(games) == 1:
        api, = (d for d in f["dependencies"] if d["projectId"] == 306612 and d.get("fileId"))
        requires += (f'<p><a href="https://www.curseforge.com/minecraft/mc-mods/fabric-api/download/{int(api["fileId"])}">Download the matching Fabric API</a> · '
                     f'<a href="{WIKI}/mods/praseodymium/?mc={h(games[0])}#praseodymium-{f["id"]}">'
                     f'Install Praseodymium for {h(games[0])}</a></p>')
    if file_index[f["id"]][0]["id"] == 1700495 and role in ("Primary", "Server pack"):
        pack_id = int(f["parentId"] if role == "Server pack" else f["id"])
        requires += (f'<p class="requirements atelier-match"><a href="/pair/?atelier={pack_id}">Check installed JARs against this pack</a> · '
                     f'<a href="{WIKI}/mods/grand-workshop-atelier/?pack={pack_id}#pick-a-piece">Choose a worktable recipe</a></p>')
    if f.get("hostingGuide"):
        requires += f'<p><a href="{WIKI}{h(f["hostingGuide"])}">Set up an Atelier server</a></p>'
    if bundled := f.get("bundledMods"):
        mods = [f'<a href="{url(mod["downloadUrl"])}">{h(mod["label"])}</a>' for mod in bundled]
        requires += '<p>Already in this server ZIP’s <code>mods/</code> folder · ' + ' · '.join(mods) + '</p>'
    if file_index[f["id"]][0]["id"] == 1700495 and role == "Primary":
        # The client manifest pins an actual Complete JAR. Never infer it from today's default.
        for dependency in f["dependencies"]:
            if dependency["projectId"] == 1700306 and dependency["relation"] == "Includes":
                requires += worktable_note(dependency["fileId"])
        requires += (f'<p>In CurseForge, open Minecraft, select Import and choose the downloaded client ZIP. '
                     f'<a href="{WIKI}/mods/grand-workshop-atelier/#atelier-profile-{f["id"]}">Installation and matching files</a></p>')
    if f.get("moreOresQuilt"):
        guide_link = f'<a href="{WIKI}/mods/more-ores-more-fun/#quilt-1-20-1">Install on Quilt or move a Fabric save</a>'
        if f.get("sourceFileId"):
            _, editable = file_index[f["sourceFileId"]]
            guide_link += f' · <a href="{url(editable["downloadUrl"])}">Editable Quilt port source</a>'
        requires += f'<p>{guide_link}</p>'
    if f.get("atelier1211"):
        requires += (f'<p><a href="{WIKI}/mods/grand-workshop-atelier/#check-your-minecraft-1-21-1-profile">'
                     f'Check your installed {h(loaders[0])} profile</a></p>')
    if f.get("atelierForge1201") and f.get("installationChecker"):
        requires += (f'<p><a href="{WIKI}/mods/grand-workshop-atelier/#check-your-minecraft-1-20-1-forge-profile">'
                     f'Check your installed Forge profile</a></p>')
    if f.get("carryForgeVerified") or f.get("carryNeoForgeVerified"):
        family, = f["loaders"]
        game, = f["gameVersions"]
        anchor = "install-on-" + family.lower() + "-for-minecraft-" + game.replace(".", "-")
        requires += (f'<p>Install this JAR in the <code>mods/</code> folder on each client and the dedicated server. '
                     f'<a href="{WIKI}/mods/carry-quarry/#{h(anchor)}">{h(family)} installation guide</a></p>')
    if f.get("verifiedStackedBindles"):
        game, = f["gameVersions"]
        links = [f'<a href="{WIKI}/mods/carry-quarry/#split-a-stack-of-loaded-bindles-on-fabric-{h(game.replace(".", "-"))}">'
                 'How to split a loaded bindle and keep its cargo</a>']
        if f.get("sourceFileId"):
            _, source = file_index[f["sourceFileId"]]
            assert source["role"] == "Source" and source["parentId"] == f["id"]
            links.append(f'<a href="{url(source["downloadUrl"])}">Editable mod source</a>')
        requires += '<p>' + ' · '.join(links) + '</p>'
    if f.get("cinderFabricHud"):
        guides = [f'<a href="{WIKI}/mods/cinder-tyrant-server-hud-and-resources/?mc={h(game)}#install-on-minecraft-{h(game.replace(".","-"))}">'
                  + ('Heart HUD installation guide' if len(f["gameVersions"]) == 1 else 'Install on Minecraft ' + h(game)) + '</a>'
                  for game in f["gameVersions"]]
        if f.get("hudGuide"):
            guides = [f'<a href="{WIKI}{h(f["hudGuide"])}">Heart HUD installation guide</a>']
        if f.get("sourceFileId"):
            _, source = file_index[f["sourceFileId"]]
            assert source["role"] == "Source" and source["parentId"] == f["parentId"]
            guides.append(f'<a href="{url(source["downloadUrl"])}">Editable HUD source</a>')
        requires += ('<p>Install this optional HUD in the Fabric client’s <code>mods/</code> folder to see the Hearts equipped on your server. '
                     + ' · '.join(guides) + '</p>')
    if f.get("previousCoreFileId"):
        _, prior = file_index[f["previousCoreFileId"]]
        _, source = file_index[f["sourceFileId"]]
        assert source["parentId"] == f["id"]
        requires += (f'<p>Core 0.0.2 corrects the English names of five worktables. '
                     f'<a href="{WIKI}/mods/grand-workshop/#upgrade-core-on-forge-1-20-1">Upgrade an existing Forge world</a> · '
                     f'<a href="{url(source["downloadUrl"])}">Editable Core source</a> · '
                     f'<a href="{url(prior["downloadUrl"])}">Core 0.0.1 for older add-ons</a></p>')
    if f.get("previousIdeasEnglishFileId"):
        game = f["gameVersions"][0]
        chapter = "server-english-on-fabric-" + game.replace(".", "-")
        _, previous = file_index[f["previousIdeasEnglishFileId"]]
        links = [f'<a href="{WIKI}/mods/ideas-workshop/#{chapter}">Fix server messages on Fabric {h(game)}</a>',
                 f'<a href="{url(previous["downloadUrl"])}">Earlier Fabric {h(game)} release</a>']
        if f.get("sourceFileId"):
            _, archive = file_index[f["sourceFileId"]]
            links.append(f'<a href="{url(archive["downloadUrl"])}">Editable source</a>')
        requires += '<p>' + ' · '.join(links) + '</p>'
    elif f.get("newerIdeasEnglishFileId"):
        _, upgrade = file_index[f["newerIdeasEnglishFileId"]]
        requires += f'<p><a href="{url(upgrade["downloadUrl"])}">Update to restore English server messages</a></p>'
    if f.get("previousCinderFabricFileId"):
        game, = f["gameVersions"]
        _, earlier = file_index[f["previousCinderFabricFileId"]]
        anchor = ("upgrade-a-fabric-world-to-cinder-tyrant-1-2-1" if game in {"1.20.5", "1.20.6", "1.21.2", "1.21.3", "1.21.6", "1.21.7", "1.21.8", "1.21.9", "1.21.10"}
                  else "equip-a-cinder-heart-on-fabric-" + game.replace(".", "-"))
        links = [f'<a href="{WIKI}/mods/cinder-tyrant/?mc={game}#{anchor}">Equip a Heart and use a Kiln Shard</a>']
        if f.get("sourceFileId"):
            _, source = file_index[f["sourceFileId"]]
            assert source["parentId"] == f["id"]
            links.append(f'<a href="{url(source["downloadUrl"])}">Editable mod source</a>')
        links.append(f'<a href="{url(earlier["downloadUrl"])}">Earlier Fabric {game} release</a>')
        requires += '<p>' + ' · '.join(links) + '</p>'
    elif f.get("newerCinderFabricFileId"):
        _, newer = file_index[f["newerCinderFabricFileId"]]
        game, = f["gameVersions"]
        assert newer["gameVersions"] == [game] and newer["loaders"] == ["Fabric"]
        match = re.fullmatch(r"cinder-tyrant-(\d+\.\d+\.\d+)-mc" + re.escape(game) + r"-fabric\.jar", newer["filename"])
        if not match:
            raise ValueError(f"Unexpected Cinder Tyrant upgrade for Fabric {game}")
        requires += f'<p><a href="{url(newer["downloadUrl"])}">Download {match[1]} to equip it</a></p>'
    if f.get("previousPassagewaysFileId"):
        _, earlier = file_index[f["previousCompatibleCoreFileId"]]
        _, archive = file_index[f["sourceFileId"]]
        _, prior = file_index[f["previousPassagewaysFileId"]]
        requires += (f'<p>Passageways 0.0.2 also works with Core 0.0.1. '
                     f'<a href="{url(earlier["downloadUrl"])}">Use the older Core with existing add-ons</a> · '
                     f'<a href="{url(archive["downloadUrl"])}">Editable source</a> · '
                     f'<a href="{url(prior["downloadUrl"])}">Earlier Passageways release</a> · '
                     f'<a href="{WIKI}/mods/grand-workshop-passageways/#passageways-{f["id"]}">Upgrade a saved gate</a></p>')
    elif f.get("newerPassagewaysFileId"):
        _, newer = file_index[f["newerPassagewaysFileId"]]
        requires += (f'<p>Passageways 0.0.1 requires Core 0.0.1. '
                     f'<a href="{url(newer["downloadUrl"])}">Download Passageways 0.0.2 to upgrade Core</a></p>')
    if f.get("previousHearthworksFileId"):
        _, source = file_index[f["sourceFileId"]]
        assert source["parentId"] == f["id"]
        requires += (f'<p>For an existing kitchen, update Hearthworks first. You can then change Core to 0.0.2. '
                     f'The Slate Hearth Oven kept its contents and continued smelting after the upgrade and server restart. '
                     f'<a href="{WIKI}/mods/grand-workshop-hearthworks/#upgrade-a-hearthworks-kitchen-on-forge-1-20-1">Upgrade a saved kitchen</a> · '
                     f'<a href="{url(source["downloadUrl"])}">Editable Hearthworks source</a></p>')
    elif f.get("newerHearthworksFileId"):
        _, newer = file_index[f["newerHearthworksFileId"]]
        requires += (f'<p>Hearthworks 0.0.1 requires Core 0.0.1. '
                     f'<a href="{url(newer["downloadUrl"])}">Download Hearthworks 0.0.2 for either Core version</a></p>')
    if f.get("hearthworksNeo121"):
        requires += ('<p>Install Hearthworks with Core on each client and the server. '
                     'Grand Workshop Complete already includes both.</p>')
        if "sourceFileId" in f:
            _, archive = file_index[f["sourceFileId"]]
            assert archive["role"] == "Source" and archive["parentId"] == f["id"]
            requires += f'<p><a href="{url(archive["downloadUrl"])}">Editable Hearthworks source (ZIP)</a></p>'
    if f.get("cultivationNeo121"):
        requires += ('<p>Install Cultivation with Core on each client and the server. '
                     'Grand Workshop Complete already includes both.</p>')
        if "sourceFileId" in f:
            _, archive = file_index[f["sourceFileId"]]
            assert archive["role"] == "Source" and archive["parentId"] == f["id"]
            requires += f'<p><a href="{url(archive["downloadUrl"])}">Editable Cultivation source (ZIP)</a></p>'
    if module_key := f.get("workshopAddonNeo121"):
        assert module_key in ("signalworks","companions") and f["dependencies"][0]["fileId"] == 10024496
        requires += (f'<p>Install {module_key.capitalize()} with Grand Workshop Core on each client and the server. '
                     'Grand Workshop Complete already includes both. Use Complete on its own.</p>')
        if "sourceFileId" in f:
            _, archive = file_index[f["sourceFileId"]]
            assert archive["role"] == "Source" and archive["parentId"] == f["id"]
            requires += f'<p><a href="{url(archive["downloadUrl"])}">Editable {module_key.capitalize()} source (ZIP)</a></p>'
    if f.get("passagewaysNeo121"):
        requires += ('<p>Install Passageways with Core on each client and the server. '
                     'Grand Workshop Complete already includes both.</p>')
        if "sourceFileId" in f:
            _, archive = file_index[f["sourceFileId"]]
            assert archive["role"] == "Source" and archive["parentId"] == f["id"]
            requires += f'<p><a href="{url(archive["downloadUrl"])}">Editable Passageways source (ZIP)</a></p>'
    if f.get("quiltWorkshop121"):
        _, source = file_index[f["sourceFileId"]]
        assert source["parentId"] == f["id"] and source["role"] == "Source"
        requires += (f'<p>Install all three JARs on each client and the server. '
                     f'If you use Grand Workshop Complete, keep Fabric API and skip the separate '
                     f'Core and {h(f["quiltWorkshop121"].title())} JARs. '
                     f'<a href="{url(source["downloadUrl"])}">Editable source ZIP</a></p>')
    if f.get("standaloneCultivationCore") or f.get("cultivationFabricCore"):
        requires += (f'<p>Install Cultivation with its matching Core on each client and server. '
                     f'<a href="{WIKI}/mods/grand-workshop-cultivation/#cultivation-{f["id"]}">{h(loaders[0])} {h(games[0])} installation guide</a></p>')
        if f.get("previousCultivationFileId"):
            _, source = file_index[f["sourceFileId"]]
            assert source["parentId"] == f["id"]
            requires += (f'<p>Works with Core 0.0.1 and 0.0.2. <a href="{WIKI}/mods/grand-workshop-cultivation/#update-a-cultivation-garden-on-forge-1-20-1">Upgrade a saved garden</a> · '
                         f'<a href="{url(source["downloadUrl"])}">Editable source ZIP</a></p>')
            if prior := f.get("previousCompatibleCoreFileId"):
                _, earlier = file_index[prior]
                requires += f'<p><a href="{url(earlier["downloadUrl"])}">Use Core 0.0.1 with older add-ons</a></p>'
        elif f.get("newerCultivationFileId"):
            requires += '<p>Cultivation 0.0.1 requires Core 0.0.1.</p>'
    if f.get("passagewaysRelease") or f.get("signalworksRelease"):
        module, action = ("passageways","Install Passageways and use the gates") if f.get("passagewaysRelease") else ("signalworks","Install Signalworks and wire the lamps")
        guide = f'{WIKI}/mods/grand-workshop-{module}/?mc={h(games[0])}#{module}-{f["id"]}'
        links = [f'<a href="{guide}">{action} on {h(loaders[0])} {h(games[0])}</a>']
        if source_id := f.get("sourceFileId"):
            _, source = file_index[source_id]
            assert source["role"]=="Source" and source["parentId"]==f.get("sharedSourceParentId",f["id"])
            links.append(f'<a href="{url(source["downloadUrl"])}">Editable source ZIP</a>')
        requires += '<p>' + ' · '.join(links) + '</p>'
    if f["id"] == 9751674:
        requires += (f'<p><a href="{WIKI}/mods/heedless-horticulture-server-edition/#install-and-configure-the-archived-build">'
                     f'Install Heedless Horticulture and choose the matching server artwork</a></p>')
    if file_index[f["id"]][0]["id"] == 1823067 and role == "Primary":
        requires += (f'<p class="requirements ct-site"><a href="{WIKI}/mods/cinder-tyrant-server-edition/'
                     f'?ctFile={f["id"]}#summon-site">Check your summon site</a></p>')
        setup_links = [f'<a href="{WIKI}/mods/cinder-tyrant-server-edition/?mc={h(game)}#cinder-server-{h(game.replace(".","-"))}">'
                       f'Minecraft {h(game)}</a>' for game in games]
        if setup_links:
            requires += '<p>Server setup and optional client files for ' + ' or '.join(setup_links) + '.</p>'
        for game, build in f.get("serverBuildsByGame", {}).items():
            paper_channel = ' (upstream alpha)' if build["paperChannel"] == "alpha" else ''
            engines = (f', Spigot build {int(build["spigot"])} or CraftBukkit build {int(build["spigot"])}'
                       if "spigot" in build else '')
            if (f.get("paperHeartFire") or f.get("paperRevival005")) and not paper_channel:
                paper_channel = ' (stable)'
            requires += f'<p>Minecraft {h(game)} · Paper #{int(build["paper"])}{paper_channel}{engines}.</p>'
        fallback = f.get("supersededByServerFileIdsByLoader",{}).get("Paper")
        if f.get("paperRevival005") or fallback or f.get("paperHeartFire"):
            choices = ["Spigot","CraftBukkit"] if fallback else ["Paper"]
            for game in games:
                group = "cinder-server-" + game.replace(".", "-")
                guides = [f'<a href="{WIKI}/mods/cinder-tyrant-server-edition/?mc={h(game)}&amp;loader={h(engine)}#{group}">{h(engine)} setup</a>' for engine in choices]
                requires += '<p>' + (h(game)+' · ' if len(games)>1 else '') + ' · '.join(guides) + '</p>'
        if fallback:
            replacement = file_index[fallback][1]
            requires += (f'<p>Use this JAR on Spigot and CraftBukkit. '
                         f'<a href="{url(replacement["downloadUrl"])}">Get the current Paper JAR</a></p>')
        elif f.get("paperRevival005"):
            standalone = file_index[f["standaloneServerFileId"]][1]
            requires += (f'<p>If another plugin cancels a lethal hit, equipped Cinder Hearts stay in place. '
                         f'<a href="{url(standalone["downloadUrl"])}">Use this build for Spigot or CraftBukkit</a></p>')
        elif f.get("paperHeartFire") and f.get("supersededByServerFileId"):
            replacement = file_index[f["supersededByServerFileId"]][1]
            requires += f'<p>Archived release. <a href="{url(replacement["downloadUrl"])}">Get the current Paper JAR</a></p>'
        for game, trials in f.get("survivalEncountersByGame", {}).items():
            trial = next((t for t in trials if t["outcome"] == "Victory"),trials[-1])
            finish = {0:"The boss defeated both players.",1:"One player died and their teammate finished the fight.",
                      2:"Both players survived the fight."}[trial["survivors"]]
            guide = f'{WIKI}/mods/cinder-tyrant-server-edition/#install-on-minecraft-{game.replace(".","-")}'
            requires += (f'<p>On Paper {int(f["serverBuildsByGame"][game]["paper"])}, two Survival players landed '
                         f'{int(trial["hits"])} hits on the Tyrant. {finish} '
                         f'<a href="{guide}">Install the plugin and see the fight details for {h(game)}</a></p>')
        if historical := f.get("historicalHeartFire"):
            game, = f["gameVersions"]
            chapter = "upgrade-the-cinder-heart-on-minecraft-" + game.replace(".", "-")
            _, source = file_index[f["serverSourceFileId"]]
            assert source["parentId"] == f["id"]
            requires += (f'<p>{h(historical["engineLabel"])}. '
                         f'Run with {h(", ".join(f["java"]))}. '
                         f'<a href="{url(source["downloadUrl"])}">Editable server source</a> · '
                         f'<a href="{WIKI}/mods/cinder-tyrant-server-edition/#{chapter}">Heart damage and upgrade instructions</a></p>')
        if f.get("compatibleHudFileId"):
            _, hud = file_index[f["compatibleHudFileId"]]
            _, source = file_index[f["serverSourceFileId"]]
            assert source["parentId"] == f["id"] and hud["parentId"] == f.get("clientAssetsParentFileId",f["previousServerFileId"])
            requires += f'<p><a href="{url(source["downloadUrl"])}">Editable server source</a></p>'
        requires += server_hud_options(f, file_index)
    includes = "<p>Included in this download · " + ", ".join(included) + "</p>" if included else ""
    if f.get("standaloneNativeServer") and f.get("serverSourceFileId"):
        _, editable = file_index[f["serverSourceFileId"]]
        assert editable["parentId"] == f["id"] and editable["role"] == "Source"
        companion = attrs(companion=[f"{g}~{l}" for g,l in version_pairs(f) if g in editable["gameVersions"]])
        requires += f'<p data-source {companion}><a href="{url(editable["downloadUrl"])}">Editable server source</a></p>'
    if source_id := f.get("artworkSourceFileId"):
        _, editable = file_index[source_id]
        assert editable["role"] == "Source" and editable["parentId"] == f["id"]
        requires += f'<p><a href="{url(editable["downloadUrl"])}">Editable artwork source</a></p>'
    if toolbox_id := f.get("porterToolboxPackId"):
        _, toolbox = file_index[toolbox_id]
        assert f["id"] in [toolbox["parentId"], *toolbox.get("compatibleModFileIds", [])]
        assert toolbox["role"]=="Resource pack" and toolbox["porterToolbox"]
        setup=toolbox["toolboxRoutes"][str(f["id"])]
        requires += (f'<p><a href="{url(toolbox["downloadUrl"])}">Download optional Porter Toolbox artwork</a> · '
                     f'<a href="{h(setup)}">Compare the flat icon</a> · {h(porter_art_hint(toolbox,f["id"]))}</p>')
        if f.get("toolboxGuide"):
            requires += f'<p>{release_guides(f, f["toolboxGuide"], "Original Toolbox setup")}</p>' 
    if f.get("porterToolbox"):
        requires += (f'<p>Give the Porter Assembly Kit a copper toolbox icon. Put this ZIP in your client’s <code>resourcepacks/</code> folder. '
                     f'{release_guides(f, f["toolboxGuide"], "Porter Toolbox setup")}</p>')
    if hud_id := f.get("optionalHudFileId"):
        owner, hud = file_index[hud_id]
        assert hud["role"] == "Optional client HUD" and hud["parentId"] == f["id"]
        requires += (f'<p><a href="{local_route(owner)}#file-{hud_id}">Client requirements</a> · '
                     f'<a href="{WIKI}{h(hud["hudGuide"])}">Install the HUD</a></p>')
    if hud_source_id := f.get("hudSourceFileId"):
        _, editable = file_index[hud_source_id]
        assert editable["role"] == "Source" and editable["parentId"] == f["id"]
        requires += f'<p><a href="{url(editable["downloadUrl"])}">Editable HUD source</a></p>'
    if source_id := f.get("signedEditableSourceId"):
        _, editable = file_index[source_id]
        assert editable["role"] == "Source" and editable["parentId"] == f["id"]
        if url(editable["downloadUrl"]) not in requires:
            source_label = 'Editable server source' if f.get("hudSourceFileId") else 'Download editable source'
            requires += f'<p><a href="{url(editable["downloadUrl"])}">{source_label}</a></p>'
    if f.get("curseForgeListedGameVersions") and set(f["curseForgeListedGameVersions"]) != set(games):
        listed = ", ".join(f["curseForgeListedGameVersions"])
        if f.get("porterToolbox"):
            detail = "The original Fabric checks covered Minecraft " + " and ".join(games) + "."
        elif f.get("stockClientArtTestedPlatforms"):
            detail = "This artwork was tested on each listed Minecraft client."
        else:
            detail = "This JAR passed Survival tests on the server builds above." if role == "Primary" else "This is the editable source for the same tested JAR."
        requires += f'<p>{detail} The public CurseForge file listing currently shows {h(listed)}.</p>'
    if included and role == "Primary" and file_index[f["id"]][0]["kind"] == "Modpack":
        requires += '<p class="requirements">CurseForge installs ' + " and ".join(included) + ".</p>"
        includes = ""
    parent_link = ""
    if f.get("parentId"):
        owner, parent = file_index[f["parentId"]]
        parent_link = f'<p>Parent release · <a href="{local_route(owner)}#file-{parent["id"]}">{h(parent["name"])}</a></p>'
    peer_links, checked = [], []
    for fid in f.get("compatibleModFileIds", []):
        peer, mod = file_index[fid]
        target = checked if fid in f.get("checkedCompanions", []) else peer_links
        target.append(f'<a href="{local_route(peer)}#file-{fid}">{h(mod["name"])}</a>')
    compatibility = "<p>Also tested with " + ", ".join(peer_links) + "</p>" if peer_links else ""
    if checked:
        compatibility += "<p>Also checked offline with " + ", ".join(checked) + "</p>"
    if f.get("deepClusters"):
        search += " Nether End Stone Netherrack ore chips clusters"
    if f.get("lensReadings"):
        search += " prospectors lens scan signals english readings"
    if f.get("toolMarks"):
        search += " mining levels tools pickaxes swords daggers weapons"
    if f.get("recipeDiscovery"):
        search += " recipe book diamond sigil heart unlock"
    if f.get("ashesBackground"):
        search += " obsidian background"
    if f.get("limestoneCuts"):
        search += " limestone cuts stonecutter stonecutting slabs stairs walls polished smooth bricks"
    if f.get("glassRefining"):
        search += " amorphous impurity glass shards oxidizer reagent furnace concrete"
    if f.get("seedNursery"):
        search += " ancient seed bone meal spore blossom small dripleaf lily pad"
        if f["seedNursery"] != "1.19.2":
            search += " torchflower seeds pitcher pod"
    if f.get("nameplates"):
        search += " workshop nameplates custom names storage gallery hearthworks anvil"
    if f.get("workshopOffcuts"):
        search += " workshop offcuts leftover wooden slab slabs"
    if f.get("workshopTimber"):
        search += " workshop timber carpenter worktable acacia birch dark oak planks"
    if f.get("mineralPacking"):
        search += " pink salt block limestone powder mineral packing"
    if f.get("quarryRecovery"):
        search += " slag block steel ingot unpack recovery"
    if f.get("cinderCalls"):
        search += " translated warnings attacks languages instructions"
        if f["cinderCalls"] == "1.6.1-1.7.10":
            search += " chat legacy ornithe"
    if f.get("cinderRelics"):
        search += " heart sigil item models legacy"
    if f.get("ropeLadderFix"):
        search += " bow bows sticks string ladders"
    if f.get("trappedChests"):
        search += " trapped chests tripwire hook mining drops " + trap_woods(f["trappedChests"]).lower()
    if f.get("glassTurning") or f.get("glassTurningNames"):
        search += " vertical horizontal slab slabs stained maroon navy beige mint peach lavender olive aconite"
        if f.get("glassTurningNames"):
            search += " english labels"
    if f.get("waterRepair"):
        search += " colored water repair buckets missing models English names particles earlier files".lower()
    if f.get("paintedIcons"):
        search += " inventory icons missing models architectural panel corner"
    if f.get("paintedCopper"):
        search += " architectural panels corners copper ingots dye maroon navy beige mint peach lavender olive aconite"
    if f.get("distinctRecipes"):
        search += " oak bookshelf bookshelves spruce barrel chiseled shelves"
    if f.get("inkAndWool"):
        search += " ink wool ink sacs chiseled wood"
    if f.get("storageBlocks"):
        search += " storage blocks alloys slabs stairs walls"
    if f.get("cinnabarDagger"):
        search += " cinnabar dagger recipe fix gem stick weapon crafting world host"
    if f.get("pyriteArmor"):
        search += " pyrite armor armour helmet chestplate leggings boots recipe ingot crafting world host"
    if f.get("magnetRecipeBook"):
        search += " magnet recipe book unlock discovery nether star limited crafting world host"
    if f.get("pricklyIronMining"):
        search += " cactus prickly dye paint painted coated iron block stone pickaxe axe scrape world host"
    if f.get("pricklyCandleReturn"):
        search += " cactus prickly candle cake return first bite loot world host"
    if f.get("gemSmithing"):
        search += " gem smithing armor armour trims patterns trim materials templates palettes worn colors colours jade amber onyx sapphire ruby world host"
    if f.get("chimneyCaps"):
        search += " hearthworks chimney stacks cap caps limestone slate iron fired brick arcade pier stonecutter client"
    if f.get("workshopLabels"):
        search += " garden courts shutters english names translations complete client pergola post trellis panel twin rails window frame box capped tall open"
    if f.get("vesperwoodShelves"):
        search += " vesperwood shelves bookshelf bookshelves bookcase crafting planks books vertical column conflict fix world host"
    if f.get("masonryFixes"):
        search += " storage blocks magnetite pyrite onyx stairs walls double slabs moon rock"
    filter_pairs = download_filter_pairs(f)
    if f.get("serverPlugins"):
        loaders = sorted({loader for _, loader in filter_pairs}, key=natural)
        search += " " + " ".join(file_index[pid][0]["name"].lower() for pid in f["serverPlugins"])
    heart = ""
    if "heartReward" in f:
        use, terms, message = heart_use(f["heartReward"])
        # Match the exact release, including the two different early builds on 26.2.
        rod_fixes = {9563281: 9857763, 9563255: 9857766, 9563258: 9857370, 9856997: 9857328, 9563234: 9857328}
        if f["id"] in rod_fixes:
            target = rod_fixes[f["id"]]
            _, fixed = file_index[target]
            assert fixed["gameVersions"] == games and fixed["loaders"] == f["loaders"] == ["Fabric"]
            observed = ("This file may drop only one blaze rod." if f["id"] == 9563234
                        else "In 96 test rolls this file gave one blaze rod each time.")
            message += (f' {observed} <a href="?q={target}#file-{target}">'
                        f'See 1.2.2 for Fabric {h(games[0])}</a> for three to six rods.')
            if "ashesFix" in f:
                assert f["ashesFix"] == target
                message += (' Ashes to Ashes fails to load in this file, so a first kill misses the 200 XP challenge reward.'
                            ' Back up your world and update players and server to 1.2.2 before the fight.')
                search += " ashes to ashes 200 xp challenge advancement"
        elif f["id"] in rod_fixes.values():
            message += ' This version restores the three to six blaze rods per kill.'
        heart = f'<p class="requirements heart-note">{message}</p>'
        search += terms
    if file_index[f["id"]][0]["id"] == 1823067 and role == "Primary":
        search += " kiln shard fire resistance"
    attributes = attrs(game=games, loader=loaders, channel=channel, role=role, search=search,
                       owner=file_owner["id"], filename=f["filename"])
    server_heart_details = ""
    if file_index[f["id"]][0]["id"] == 1823067 and role == "Primary":
        server_heart_details, revival = SERVER_HEARTS["details"](f, RELEASE_DIGESTS.get(str(f["id"])))
        if revival:
            attributes += ' data-revival="checked"'
    if heart:
        attributes += " " + attrs(heart=use)
    editions = workshop_editions(f, file_index)
    if editions:
        attributes += " " + attrs(edition=editions)
    if "testedPlatforms" in f or "staticPlatforms" in f or f.get("serverPlugins"):
        attributes += " " + attrs(pairs=[f"{g}~{l}" for g, l in filter_pairs])
    pack_link = ""
    if f.get("serverArtwork"):
        for pack, pairs in f["serverArtwork"]:
            versions = ", ".join(sorted({g for g, _ in pairs}, key=natural, reverse=True))
            scoped = attrs(companion=[f"{g}~{l}" for g, l in pairs])
            pack_link += f'<p {scoped}><a href="{url(pack["downloadUrl"])}">Download optional artwork for {h(versions)}</a>'
            artwork_owner, _ = file_index[pack["id"]]
            if artwork_owner["id"] == 1822077:
                pack_link += f' · <a href="{local_route(artwork_owner)}#file-{pack["id"]}">ZIP details</a>'
            pack_link += '</p>'
    elif "optionalPackId" in f and f["optionalPackId"]!=10019478 and (not f.get("fieldToolsPackId") or file_index[f["optionalPackId"]][1].get("hearthworksIcons")):
        _, pack = file_index[f["optionalPackId"]]
        link_label = "Download optional artwork"
        if pack.get("porterToolbox"):
            link_label += " · Porter Toolbox"
        if pack.get("hearthworksIcons"):
            link_label += " · Appliance Icons"
        if pack.get("relicOutlines"):
            link_label += " · Cinder Relic Outlines"
        if pack.get("cultivationFieldTools"):
            link_label += " · Field Tools"
        if pack["filename"].startswith("carry-quarry-material-shapes-"):
            link_label += " · Material Shapes"
        pack_link = f'<p><a href="{url(pack["downloadUrl"])}">{link_label}</a></p>'
        if pack.get("materialShapes"):
            assert file_owner["id"]==1720494 and f["role"]=="Primary"
            assert [games[0],loaders[0]] in list(map(list,version_pairs(pack)))
            setup=pack["shapesRoutes"][str(f["id"])]
            pack_link += (f'<p>{h(shapes_hint(pack,f["id"],loaders[0]))} '
                          f'<a href="{h(setup)}">Compare the seven ingredients for this file</a></p>')
        if pack.get("relicOutlines"):
            pack_link = (f'<p><a href="{url(pack["downloadUrl"])}">{link_label}</a> · '
                         f'<a href="{h(pack["outlineRoutes"][str(f["id"])])}">How to enable it</a></p>')
            if f.get("previousCinderFabricFileId"):
                pack_link += '<p>Move Relic Outlines above Fabric Mods in the selected resource packs.</p>'
        if pack.get("porterToolbox"):
            assert f["id"] in pack["compatibleModFileIds"]
            setup=pack["toolboxRoutes"][str(f["id"])]
            pack_link += f'<p><a href="{h(setup)}">Compare the flat icon</a> · {h(porter_art_hint(pack,f["id"]))}</p>'
            if f.get("toolboxGuide"):
                pack_link += f'<p>{release_guides(f, f["toolboxGuide"], "Original Toolbox setup")}</p>' 
        if pack.get("hearthworksIcons"):
            setup = pack["applianceRoutes"][str(f["id"])]
            pack_link += (f'<p>{h(appliance_hint(pack,f))} '
                          f'<a href="{h(setup)}">How to enable Appliance Icons for this file</a></p>')
    if dagger_id := f.get("optionalDaggerId"):
        owner, world_pack = file_index[dagger_id]
        assert owner["id"] == file_owner["id"] == 1699926 and world_pack["cinnabarDagger"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Cinnabar Dagger</a> · '
                      f'Optional world data pack for the host. <a href="{DAGGER_GUIDE}">Recipe and host setup</a></p>')
    if armor_id := f.get("optionalPyriteArmorId"):
        owner, world_pack = file_index[armor_id]
        assert owner["id"] == file_owner["id"] == 1699926 and world_pack["pyriteArmor"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Pyrite Armor</a> · '
                      f'Optional world data pack for the host. <a href="{ARMOR_GUIDE}">Four recipes and host setup</a></p>')
    if trap_id := f.get("optionalTrapId"):
        owner, world_pack = file_index[trap_id]
        assert owner["id"] == file_owner["id"] == 1699936 and world_pack["trappedChests"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        setup = world_pack["trapRoutes"][str(f["id"])]
        woods = trap_woods(world_pack["trappedChests"])
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Trapped Chest Recovery</a> · '
                      f'Mine {woods} trapped chests without losing the trap. '
                      f'<a href="{h(setup)}">Install the optional world data pack</a></p>')
    if glazing_id := f.get("optionalGlazingId"):
        owner, world_pack = file_index[glazing_id]
        _, names = file_index[f["glazingNamesPackId"]]
        assert owner["id"] == file_owner["id"] == 1699936 and world_pack["glassTurning"]
        assert role == "Primary" and world_pack["role"] == "Data pack" and names["role"] == "Resource pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        setup = world_pack["glazingRoutes"][str(f["id"])]
        assert names["glazingNamesRoutes"][str(f["id"])] == setup
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Glass Turning</a> · Optional world data pack for the host. '
                      f'<a href="/ideas/?file={f["id"]}&amp;recipe=ideas%3Amint_stained_glass_vertical_slab&amp;glazing=1">Preview the 24 recipes</a> · '
                      f'<a href="{url(names["downloadUrl"])}">Glass Turning Names</a> · Optional English labels for your client. '
                      f'<a href="{h(setup)}">See the eight glass colors and setup</a></p>')
    if painted_id := f.get("optionalPaintedId"):
        owner, world_pack = file_index[painted_id]
        assert owner["id"] == file_owner["id"] == 1699936 and world_pack["paintedCopper"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        setup = world_pack["paintedRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Painted Copper</a> · Optional world data pack for the host. '
                      f'<a href="{h(setup)}">See the eight colors and setup</a> · '
                      f'<a href="/ideas/?file={f["id"]}&amp;recipe=ideas%3Anavy_architectural_panel&amp;painted=1">Preview the recipes</a></p>')
        restored = {9129820:9858754,9130209:9858754,9206160:9859149}.get(f["id"])
        if restored:
            pack_link += (f'<p class="requirements" data-painted-icons="{restored}">This file lacks 16 inventory icons. '
                          f'Painted Copper adds recipes and drops separately. Back up your save before updating to '
                          f'<a href="/projects/ideas-workshop/#file-{restored}">#{restored} for {games[0]}</a> to restore the icons.</p>')
    if distinct_id := f.get("optionalDistinctId"):
        owner, world_pack = file_index[distinct_id]
        assert owner["id"] == file_owner["id"] == 1699936 and world_pack["distinctRecipes"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        setup = world_pack["distinctRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Distinct Recipes</a> · Optional world data pack for the host. '
                      f'<a href="{h(setup)}">See the new layouts and setup</a> · '
                      f'<a href="/ideas/?file={f["id"]}&amp;recipe=lolmbv%3Aoak_bookshelf&amp;distinct=1">Preview the recipes</a></p>')
    if cuts_id := f.get("optionalLimestoneCutsId"):
        owner, world_pack = file_index[cuts_id]
        assert owner["id"] == file_owner["id"] == 1720494 and world_pack["limestoneCuts"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        setup = world_pack["cutsRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Limestone Cuts</a> · '
                      f'Optional data pack for the world host. <a href="{h(setup)}">Compare cuts and crafting</a></p>')
    if glass_id := f.get("optionalGlassRefiningId"):
        owner, world_pack = file_index[glass_id]
        assert owner["id"] == file_owner["id"] == 1720494 and world_pack["glassRefining"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        setup = world_pack["glassRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Glass Refining</a> · '
                      f'Optional data pack for the world host. <a href="{h(setup)}">Compare crafting and smelting</a></p>')
    if candle_id := f.get("optionalPricklyCandleId"):
        owner, world_pack = file_index[candle_id]
        assert owner["id"] == file_owner["id"] == 1821928 and world_pack["pricklyCandleReturn"]=="candle"
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert all(list(pair) in world_pack["staticPlatforms"] for pair in version_pairs(f))
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Prickly Candle Return</a> · '
                      f'Optional world data pack for the host. <a href="{CANDLE_GUIDE}">How to recover the candle</a></p>')
    if magnet_id := f.get("optionalMagnetRecipeId"):
        owner, world_pack = file_index[magnet_id]
        assert owner["id"] == file_owner["id"] == 1821831 and world_pack["magnetRecipeBook"]=="magnet"
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert all(list(pair) in world_pack["staticPlatforms"] for pair in version_pairs(f))
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Magnet Recipe Book</a> · '
                      f'Optional world data pack for the host. <a href="{MAGNET_GUIDE}">How to unlock the Magnet recipe</a></p>')
    if iron_id := f.get("optionalPricklyIronId"):
        owner, world_pack = file_index[iron_id]
        assert owner["id"] == file_owner["id"] == 1821928 and world_pack["pricklyIronMining"]=="iron"
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert all(list(pair) in world_pack["staticPlatforms"] for pair in version_pairs(f))
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Prickly Iron Mining</a> · '
                      f'Optional world data pack for the host. <a href="{IRON_GUIDE}">How to recover painted iron</a></p>')
    if gem_id := f.get("optionalGemSmithingId"):
        owner, world_pack = file_index[gem_id]
        assert owner["id"] == file_owner["id"] == 1699926 and world_pack["gemSmithing"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Gem Smithing</a> · '
                      f'Optional world data pack for the host. <a href="{GEM_GUIDE}">Gem colors and host setup</a></p>')
    if shelves_id := f.get("optionalVesperwoodShelvesId"):
        owner, world_pack = file_index[shelves_id]
        assert owner["id"] == file_owner["id"] == 1699926 and world_pack["vesperwoodShelves"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Vesperwood Shelves</a> · '
                      f'Optional world data pack for the host. <a href="{SHELVES_GUIDE}">Bookshelf layouts and host setup</a></p>')
    if nursery_id := f.get("optionalNurseryPackId"):
        owner, world_pack = file_index[nursery_id]
        assert owner["id"] == file_owner["id"] == 1720494 and world_pack["seedNursery"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        setup = world_pack["nurseryRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Seed Nursery</a> · '
                      f'Optional data pack for the world host. <a href="{h(setup)}">See how to grow a second plant</a></p>')
    if mineral_id := f.get("optionalMineralId"):
        owner, world_pack = file_index[mineral_id]
        assert owner["id"] == file_owner["id"] == 1720494 and world_pack["mineralPacking"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        setup = world_pack["mineralRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Mineral Packing</a> · '
                      f'Optional data pack for the world host. <a href="{h(setup)}">Pack Salt and Limestone Powder</a>. '
                      'Use plain items. Crafting can erase names and custom data.</p>')
    if recovery_id := f.get("optionalQuarryRecoveryId"):
        owner, world_pack = file_index[recovery_id]
        assert owner["id"] == file_owner["id"] == 1720494 and world_pack["quarryRecovery"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        setup = world_pack["recoveryRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Quarry Recovery</a> · '
                      f'Optional data pack for the world host. <a href="{h(setup)}">Unpack steel and slag</a></p>')
    if rope_id := f.get("optionalRopeLadderId"):
        owner, world_pack = file_index[rope_id]
        assert owner["id"] == file_owner["id"] == 1720494 and world_pack["ropeLadderFix"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        setup = "?" + urlencode(dict(mc=games[0], loader=loaders[0], file=f["id"]))
        recipe_link = ROPE_GUIDE.replace("#", setup + "#")
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Rope Ladder Fix</a> · '
                      f'Optional data pack for the world host. <a href="{h(recipe_link)}">Ladders and bows</a></p>')
    if pigment_id := f.get("optionalQuarryPigmentsId"):
        owner, world_pack = file_index[pigment_id]
        assert owner["id"] == file_owner["id"] == 1720494 and world_pack["quarryPigments"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        setup = "?" + urlencode(dict(mc=games[0],loader=loaders[0],file=f["id"]))
        recipe_link = PIGMENTS_GUIDE.replace("#", setup + "#")
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Quarry Pigments</a> · '
                      f'Optional data pack for the world host. <a href="{h(recipe_link)}">Dyes and concrete recipes</a></p>')
    if nameplate_id := f.get("optionalNameplatesId"):
        owner, world_pack = file_index[nameplate_id]
        assert owner["id"] == file_owner["id"] == 1700306 and world_pack["nameplates"]
        assert role == "Primary" and f["edition"] == "Complete" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        setup = world_pack["nameplateRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Workshop Nameplates</a> · '
                      f'Optional world data pack. <a href="{h(setup)}">Keep custom names when mining</a>.</p>')
    if offcuts_id := f.get("optionalOffcutsId"):
        owner, world_pack = file_index[offcuts_id]
        assert owner["id"] == file_owner["id"] == 1700306 and world_pack["workshopOffcuts"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        setup = world_pack["offcutsRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Workshop Offcuts</a> · '
                      f'Optional world data pack. <a href="{h(setup)}">Craft with leftover wooden slabs</a>.</p>')
    if timber_id := f.get("optionalTimberId"):
        owner, world_pack = file_index[timber_id]
        assert owner["id"] == file_owner["id"] == 1700306 and world_pack["workshopTimber"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        setup = world_pack["timberRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Workshop Timber</a> · '
                      f'Optional world data pack. <a href="{h(setup)}">Craft a worktable with acacia, birch or dark oak</a>.</p>')
    if file_owner["id"] == 1700306 and (data_id := f.get("optionalDataPackId")):
        owner, world_pack = file_index[data_id]
        assert owner["id"] == 1700306 and world_pack["role"] == "Data pack" and world_pack["workshopBlueprints"]
        assert role == "Primary" and f["edition"] == "Complete"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        setup = f'?mc={games[0]}&loader={loaders[0]}&edition=Complete&file={f["id"]}'
        blueprint_link = BLUEPRINT_GUIDE.replace("#", setup + "#")
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Workshop Blueprints</a> · '
                      f'Optional world data pack for Complete. <a href="{h(blueprint_link)}">Setup and recipes</a></p>')
        if f["id"] in BLUEPRINT_REPAIRS:
            pack_link += f'<p>{h(BLUEPRINT_FIX)}</p>'
    elif file_owner["id"] == 1700328 and (data_id := f.get("optionalDataPackId")):
        owner, world_pack = file_index[data_id]
        assert owner["id"] == 1700328 and world_pack["role"] == "Data pack" and world_pack["signalworksLampPlans"]
        assert role == "Primary" and f["id"] not in (10265931,10249208)
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        core, = [d["fileId"] for d in (requirements or f["dependencies"]) if d["projectId"] == 1700306]
        assert file_index[core][1]["edition"] == "Core"
        params = dict(mc=games[0],loader=loaders[0],edition="standalone",lampFile=f["id"],lampCore=core,lampPlans=1)
        lamp_link = LAMP_PACK_GUIDE.replace("#","?"+urlencode(params)+"#")
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Signalworks Lamp Plans</a> · '
                      f'Optional world data pack for Signalworks with Core. <a href="{h(lamp_link)}">Setup and lamp layouts</a></p>')
    elif file_owner["id"] == 1699926 and (data_id := f.get("optionalDataPackId")):
        owner, world_pack = file_index[data_id]
        assert owner["id"] == 1699926 and world_pack["role"] == "Data pack" and world_pack["masonryFixes"]
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Masonry Fixes</a> · Optional world data pack for the host. '
                      'Corrects nine recipes and 39 double slab drops.</p>')
    elif file_owner["id"] == 1699936 and (data_id := f.get("optionalDataPackId")):
        owner, world_pack = file_index[data_id]
        assert owner["id"] == 1699936 and world_pack["role"] == "Data pack" and world_pack["inkAndWool"]
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        assert f["id"] not in (9030711,9039426)
        setup = INK_GUIDE.replace("#", f'?file={f["id"]}#')
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">IDEAS Recipe Fixes</a> · Optional world data pack for the host. '
                      f'<a href="{h(setup)}">Recipes and setup for this file</a></p>')
    elif discovery_id := f.get("optionalDiscoveryId"):
        owner, world_pack = file_index[discovery_id]
        assert owner["id"] == file_owner["id"] == 1762839 and world_pack["recipeDiscovery"]
        assert role == "Primary" and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        setup = world_pack["discoveryRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Recipe Discovery</a> · '
                      f'Optional world data pack for the host. <a href="{h(setup)}">Fix early recipe unlocks</a></p>')
    elif file_owner["id"] == 1762839 and (data_id := f.get("optionalDataPackId")):
        owner, world_pack = file_index[data_id]
        assert owner["id"] == 1762839 and world_pack["role"] == "Data pack" and world_pack["ashesBackground"]
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        assert f["id"] in {world_pack["parentId"], *world_pack["compatibleModFileIds"]}
        setup = "?" + urlencode(dict(mc=games[0], loader=loaders[0], file=f["id"]))
        background_link = ASHES_GUIDE.replace("#", setup + "#")
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Ashes to Ashes</a> · '
                      f'Optional world data pack for the obsidian background. <a href="{h(background_link)}">Host setup</a></p>')
    elif data_id := f.get("optionalDataPackId"):
        owner, world_pack = file_index[data_id]
        assert owner["id"] == 1720494 and world_pack["role"] == "Data pack"
        assert [games[0], loaders[0]] in world_pack["staticPlatforms"]
        pack_link += (f'<p><a href="{url(world_pack["downloadUrl"])}">Limestone Restoration</a> · '
                      f'Optional data pack for the world host. <a href="{LIMESTONE_GUIDE}">How to install</a></p>')
    if role == "Data pack" and f.get("nameplates"):
        assert file_owner["id"] == 1700306 and f["edition"] == "Complete"
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        excluded = (" Skip files #8909908, #8910554, #9127722, #9748130 and #9861462." if f["nameplates"] == "26.3" else "")
        pack_link += (f'<p>{h(NAMEPLATE_HINT)}</p><p>Requires a matching Grand Workshop Complete JAR.{excluded} '
                      f'CurseForge lists {h(listed)}. See the game and loader combinations above. '
                      f'<a href="{NAMEPLATE_GUIDE}">Check your file number and see the 64 blocks</a></p>')
    elif role == "Data pack" and f.get("workshopOffcuts"):
        assert file_owner["id"] == 1700306
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += (f'<p>{h(offcuts_hint(f["workshopOffcuts"]))}</p><p>Keep Grand Workshop installed. Use Complete or Core, or check an early file by ID. '
                      f'CurseForge lists {h(listed)}. See the game and loader combinations above. '
                      f'<a href="{OFFCUTS_GUIDE}">Check a file and view the slab recipes</a></p>')
    elif role == "Data pack" and f.get("workshopTimber"):
        assert file_owner["id"] == 1700306
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += (f'<p>{h(TIMBER_HINT)}</p><p>Keep Grand Workshop installed. Use Complete or Core, or check an early file by ID. '
                      f'CurseForge lists {h(listed)}. See the game and loader combinations above. '
                      f'<a href="{TIMBER_GUIDE}">Check a file and view the layout</a></p>')
    elif role == "Data pack" and file_owner["id"] == 1700306:
        assert f["workshopBlueprints"] and f["edition"] == "Complete"
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += ('<p>Workshop Blueprints requires Grand Workshop Complete. It adds 32 lamp recipes, gives storage '
                      'pieces distinct layouts and adds unlocks for 384 existing stonecutter recipes. Skip this pack on '
                      'Core or separate collections.</p>'
                      '<p>The world host backs up the save and puts one matching Blueprints ZIP, still closed, in the '
                      'world’s <code>datapacks/</code> folder. Joining players skip this ZIP. '
                      f'CurseForge lists {h(listed)}. We checked the files offline. In-game recipes are untested. '
                      f'<a href="{BLUEPRINT_GUIDE}">Choose a file and view crafting layouts</a></p>')
    elif role == "Data pack" and file_owner["id"] == 1700328:
        assert f["signalworksLampPlans"]
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += ('<p>Requires standalone Signalworks and a matching Grand Workshop Core. Place the ingredients '
                      'in different positions to choose one of 32 lamps. Skip this ZIP if you use Complete or '
                      'Workshop Blueprints. The 1.21 Quilt and NeoForge releases already include these layouts.</p>'
                      '<p>The world host backs up the save and puts one matching ZIP, still closed, in the world’s '
                      '<code>datapacks/</code> folder. Joining players skip this ZIP. '
                      f'CurseForge lists {h(listed)}. We checked the files offline. In-game recipes are untested. '
                      f'<a href="{LAMP_PACK_GUIDE}">Choose a Signalworks file and view layouts</a></p>')
    elif role == "Data pack" and f.get("cinnabarDagger"):
        assert file_owner["id"] == 1699926
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        pack_link += (f'<p>{h(DAGGER_HINT)}</p><p>Keep More Ores More Fun installed. Masonry Fixes is separate. '
                      'CurseForge lists Fabric 1.20.1. The files match both Fabric releases and Quilt 1.20.1. '
                      f'<a href="{DAGGER_GUIDE}">Dagger recipe and host setup</a></p>')
    elif role == "Data pack" and f.get("pyriteArmor"):
        assert file_owner["id"] == 1699926
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        pack_link += (f'<p>{h(ARMOR_HINT)}</p><p>Keep More Ores More Fun installed. Masonry Fixes and Cinnabar Dagger are separate. '
                      'CurseForge lists Fabric 1.20.1. The files match both Fabric releases and Quilt 1.20.1. '
                      f'<a href="{ARMOR_GUIDE}">Armor recipes and host setup</a></p>')
    elif role == "Data pack" and f.get("pricklyCandleReturn"):
        assert file_owner["id"] == 1821928
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        pack_link += (f'<p>{h(CANDLE_HINT)}</p><p>CurseForge lists Fabric and Quilt 26.3. The loot table also fits the Forge and NeoForge 26.3 mods '
                      'and the listed Fabric previews. Match the exact preview number. '
                      f'<a href="{CANDLE_GUIDE}">How to recover the candle</a></p>')
    elif role == "Data pack" and f.get("magnetRecipeBook"):
        assert file_owner["id"] == 1821831
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        pack_link += (f'<p>{h(MAGNET_HINT)}</p><p>CurseForge lists Forge 26.1.2. The unlock also matches the Quilt and NeoForge mods for 26.1.2. '
                      'Quilt still requires Fabric API. This pack does not work with the Server Tools plugin. '
                      f'<a href="{MAGNET_GUIDE}">How to unlock the Magnet recipe</a></p>')
    elif role == "Data pack" and f.get("pricklyIronMining"):
        assert file_owner["id"] == 1821928
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        pack_link += (f'<p>{h(IRON_HINT)}</p><p>CurseForge lists Fabric and Quilt 26.3. The block tags also match the Forge and NeoForge 26.3 mods '
                      'and the listed Fabric previews. Match the exact preview number. '
                      f'<a href="{IRON_GUIDE}">How to recover painted iron</a></p>')
    elif role == "Data pack" and f.get("gemSmithing"):
        assert file_owner["id"] == 1699926
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        pack_link += (f'<p>{h(GEM_HINT)}</p><p>Masonry Fixes, Cinnabar Dagger and Pyrite Armor are separate. '
                      'CurseForge lists Fabric 1.20.1. The files match both Fabric releases and Quilt 1.20.1. '
                      f'<a href="{GEM_GUIDE}">Gem colors and host setup</a></p>')
    elif role == "Data pack" and f.get("vesperwoodShelves"):
        assert file_owner["id"] == 1699926
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        pack_link += (f'<p>{h(SHELVES_HINT)}</p><p>Masonry Fixes, Cinnabar Dagger, Pyrite Armor and Gem Smithing are separate. '
                      'CurseForge lists Fabric 1.20.1. The files match both Fabric releases and Quilt 1.20.1. '
                      f'<a href="{SHELVES_GUIDE}">Bookshelf layouts and host setup</a></p>')
    elif role == "Data pack" and file_owner["id"] == 1699926:
        assert f["masonryFixes"]
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        pack_link += (f'<p>{h(MASONRY_HINT)}</p><p>Keep More Ores More Fun installed. The stonecutter already uses storage blocks. '
                      'This ZIP leaves the four stairs to three blocks recipes unchanged. '
                      'CurseForge lists Fabric 1.20.1. The files match both Fabric releases and Quilt 1.20.1. '
                      f'<a href="{MASONRY_GUIDE}">Recipes, drops and host setup</a></p>')
    elif role == "Data pack" and file_owner["id"] == 1699936:
        distinct = bool(f.get("distinctRecipes"))
        painted = bool(f.get("paintedCopper"))
        glazing = bool(f.get("glassTurning"))
        trap = bool(f.get("trappedChests"))
        assert sum([trap,glazing,painted,distinct,bool(f.get("inkAndWool"))])==1
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        matched = sorted([f["parentId"], *f["compatibleModFileIds"]], key=lambda n: (
            natural(file_index[n][1]["gameVersions"][0]), n), reverse=True)
        jar_links = ", ".join(f'<a href="{local_route(file_owner)}#file-{n}">{h(file_index[n][1]["gameVersions"][0])} #{n}</a>' for n in matched)
        guide = TRAP_GUIDE if trap else f["glazingRoutes"][str(f["parentId"])] if glazing else f["paintedRoutes"][str(f["parentId"])] if painted else f["distinctRoutes"][str(f["parentId"])] if distinct else INK_GUIDE.replace("#", f'?file={f["parentId"]}#')
        pack_link += (f'<p>{h("Trapped chests in " + trap_woods(f["trappedChests"]) + ". " + TRAP_HINT if trap else GLAZING_HINT if glazing else PAINTED_HINT if painted else DISTINCT_HINT if distinct else INK_HINT)}</p><p>Matching Fabric files · {jar_links}. '
                      f'CurseForge lists {h(listed)}. <a href="{h(guide)}">Check your JAR and installation steps</a></p>')
    elif role == "Data pack" and f.get("recipeDiscovery"):
        assert file_owner["id"] == 1762839
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        matched = sorted([f["parentId"], *f["compatibleModFileIds"]], key=lambda n: (
            tuple(map(int,file_index[n][1]["gameVersions"][0].split("."))), -n))
        jar_links = ", ".join(f'<a href="{local_route(file_owner)}#file-{n}">{h(file_index[n][1]["gameVersions"][0])} #{n}</a>' for n in matched)
        pack_link += (f'<p>{h(discovery_hint(f))}</p><p>Matching Cinder Tyrant files · {jar_links}. '
                      f'CurseForge lists {h(listed)}. <a href="{DISCOVERY_GUIDE}">Check recipe unlocks and pack order</a></p>')
    elif role == "Data pack" and file_owner["id"] == 1762839:
        assert f["ashesBackground"]
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        matched = sorted([f["parentId"], *f["compatibleModFileIds"]], key=lambda n: (
            tuple(map(int,file_index[n][1]["gameVersions"][0].split("."))), -n))
        jar_links = ", ".join(f'<a href="{local_route(file_owner)}#file-{n}">{h(file_index[n][1]["gameVersions"][0])} #{n}</a>' for n in matched)
        pack_link += (f'<p>{h(ASHES_HINT)}</p><p>Use only with these Fabric files · {jar_links}. '
                      f'CurseForge lists {h(listed)}. <a href="{ASHES_GUIDE}">Check your JAR and installation steps</a></p>')
    elif role == "Data pack" and f.get("limestoneCuts"):
        assert file_owner["id"] == 1720494
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += (f'<p>{h(CUTS_HINT)}</p><p>CurseForge lists {h(listed)}. '
                      'Use the game and loader combinations above to choose a file. '
                      f'<a href="{CUTS_GUIDE}">Compare cuts and crafting</a></p>')
    elif role == "Data pack" and f.get("glassRefining"):
        assert file_owner["id"] == 1720494
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += (f'<p>{h(GLASS_HINT)}</p><p>Keep Carry &amp; Quarry installed. CurseForge lists {h(listed)}. '
                      'Use the game and loader combinations above to choose a file. '
                      f'<a href="{GLASS_GUIDE}">Compare crafting and smelting</a></p>')
    elif role == "Data pack" and f.get("seedNursery"):
        assert file_owner["id"] == 1720494
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += (f'<p>{h(nursery_hint(f["seedNursery"]))}</p><p>Keep Carry &amp; Quarry installed. CurseForge lists {h(listed)}. '
                      'Use the game and loader combinations above to choose a file. '
                      f'<a href="{NURSERY_GUIDE}">See the plant recipes</a></p>')
    elif role == "Data pack" and f.get("mineralPacking"):
        assert file_owner["id"] == 1720494
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += (f'<p>{h(MINERAL_HINT)}</p><p>Keep Carry &amp; Quarry installed. CurseForge lists {h(listed)}. '
                      'Use the game and loader combinations above to choose a file. '
                      f'<a href="{MINERAL_GUIDE}">See both recipes</a></p>')
    elif role == "Data pack" and f.get("quarryRecovery"):
        assert file_owner["id"] == 1720494
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += (f'<p>{h(RECOVERY_HINT)}</p><p>Keep Carry &amp; Quarry installed. CurseForge lists {h(listed)}. '
                      'Use the game and loader combinations above to choose a file. '
                      f'<a href="{RECOVERY_GUIDE}">See both recipes</a></p>')
    elif role == "Data pack" and f.get("ropeLadderFix"):
        assert file_owner["id"] == 1720494
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += (f'<p>{h(ROPE_HINT)}</p><p>CurseForge lists {h(listed)}. '
                      'Use the game and loader combinations above to choose a file. '
                      f'<a href="{ROPE_GUIDE}">Compare the two recipes</a></p>')
    elif role == "Data pack" and f.get("quarryPigments"):
        assert file_owner["id"] == 1720494
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += (f'<p>{h(PIGMENTS_RECIPES)} Keep Carry &amp; Quarry installed.</p>'
                      '<p>The world host backs up the save and puts one matching Quarry Pigments ZIP, still closed, '
                      'in the world’s <code>datapacks/</code> folder. Joining players skip this ZIP. '
                      'Limestone Restoration is separate. You can use either pack or both on compatible files. '
                      f'CurseForge lists {h(listed)}. We checked the files offline. In-game recipes are untested. '
                      f'<a href="{PIGMENTS_GUIDE}">Choose a file and view recipes</a></p>')
    elif role == "Data pack":
        assert f["limestoneRestoration"] and file_owner["id"] == 1720494
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = " / ".join(f["curseForgeLoaders"]) + " " + ", ".join(f["curseForgeGameVersions"])
        pack_link += ('<p>Craft or stonecut Cracked Limestone Bricks into slabs, stairs and walls. Keep Carry &amp; Quarry installed. '
                      'The world host puts one matching ZIP, still closed, in the world’s <code>datapacks/</code> folder. '
                      'On a dedicated server the administrator does this once. Joining players can skip this ZIP. '
                      'Skip it if the cuts are already available.</p>'
                      f'<p>CurseForge lists {h(listed)}. The combinations above were checked offline. '
                      'In-game recipes are untested. '
                      f'<a href="{LIMESTONE_GUIDE}">Setup and recipe amounts</a></p>')
        if "26.3" in games:
            pack_link += '<p>Skip the 26.3 mod file #9025143. It lacks both smelting recipes.</p>'
    for tag, label in (("toolJointsPackId","Workshop Tool Joints"), ("fieldToolsPackId","Cultivation Field Tools 0.0.2")):
        if pack_id := f.get(tag):
            owner, art = file_index[pack_id]
            assert art["role"]=="Resource pack" and [games[0],loaders[0]] in art["staticPlatforms"]
            assert f["id"] in {art["parentId"], *art["compatibleModFileIds"]}
            guide = art["toolRoutes"][str(f["id"])]
            pack_link += (f'<p><a href="{url(art["downloadUrl"])}">{label}</a> · Optional client resource pack. '
                          f'<a href="{h(guide)}">Models and setup</a></p>')
    if f.get("fieldToolsPackId"):
        pack_link += '<p>Disable Field Tools 0.0.1. Put Field Tools 0.0.2 above Tool Joints if you use both.</p>'
    if family := f.get("toolFamily"):
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        listed, = f["curseForgeGameVersions"]
        peer_ids = [f["parentId"],*f["compatibleModFileIds"]]
        ordered = sorted(peer_ids, key=lambda n: (
            natural(file_index[n][1]["gameVersions"][0]),file_index[n][1]["loaders"][0],n), reverse=True)
        choices = []
        for n in ordered:
            peer, mod = file_index[n]
            label = mod["loaders"][0]+" "+mod["gameVersions"][0]+" · "+mod.get("edition","Cultivation" if peer["id"]==1700318 else "Earlier file")+" #"+str(n)
            choices.append(f'<li><a href="{local_route(peer)}#file-{n}">{h(label)}</a></li>')
        compatibility = (f'<details><summary>Matching mod files ({len(choices)})</summary><ul>'+''.join(choices)+'</ul></details>')
        if family=="field":
            content="Give the watering can and seed planter copper and carved oak finishes. Use Complete or Cultivation with its matching Core. Disable Field Tools 0.0.1 first."
            target="/mods/grand-workshop-cultivation/#cultivation-field-tools"
        else:
            content="Update the mallet and rod joints and the original watering can when Cultivation is installed. Keeps your current textures."
            target="/mods/grand-workshop/#tool-joints"
        pack_link += (f'<p>{content} Put the ZIP in <code>resourcepacks/</code> and enable it above the mod in Resource Packs. '
                      'If you use both, put Field Tools 0.0.2 above Tool Joints.</p>'
                      f'<p>CurseForge lists Fabric {h(listed)}. Other matches come from file checks. Appearance in Minecraft is untested. '
                      f'<a href="{WIKI}{target}">Models and setup</a></p>')
    if pack_id := f.get("grainGlazePackId"):
        owner, art = file_index[pack_id]
        assert owner["id"] == file_owner["id"] == 1700306 and art["role"] == "Resource pack"
        assert f["id"] in {art["parentId"], *art["compatibleModFileIds"]}
        setup = art["grainRoutes"][str(f["id"])]
        assert [games[0], loaders[0]] in art["staticPlatforms"]
        pack_link += (f'<p><a href="{url(art["downloadUrl"])}">Grain &amp; Glaze</a> · Optional client resource pack. '
                      f'<a href="{h(setup)}">Compare 16 material textures</a></p>')
    if f.get("grainGlaze"):
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        listed, = f["curseForgeGameVersions"]
        peer_ids = [f["parentId"],*f["compatibleModFileIds"]]
        ordered = sorted(peer_ids, key=lambda n: (
            natural(file_index[n][1]["gameVersions"][0]),file_index[n][1]["loaders"][0],n), reverse=True)
        choices = []
        for n in ordered:
            peer, mod = file_index[n]
            label = mod["loaders"][0]+" "+mod["gameVersions"][0]+" · "+mod.get("edition","Earlier file")+" #"+str(n)
            choices.append(f'<li><a href="{local_route(peer)}#file-{n}">{h(label)}</a></li>')
        compatibility = (f'<details><summary>Matching mod files ({len(choices)})</summary><ul>'+''.join(choices)+'</ul></details>')
        pack_link += ('<p>Give 16 Grand Workshop materials new 16×16 textures. Keep your mod installed. Put one unopened ZIP in your client’s '
                      '<code>resourcepacks/</code> folder and enable it above the mod in Resource Packs. Your world and builds stay unchanged.</p>'
                      f'<p>CurseForge lists Fabric {h(listed)}. Other matches come from file checks. Appearance in Minecraft is untested. '
                      f'<a href="{WIKI}/mods/grand-workshop/#grain-and-glaze">Preview Grain &amp; Glaze</a></p>')
    if pack_id := f.get("climbJoineryPackId"):
        owner, art = file_index[pack_id]
        assert owner["id"] == file_owner["id"] == 1700306 and art["role"] == "Resource pack"
        assert f["id"] in {art["parentId"], *art["compatibleModFileIds"]}
        setup = art["loftRoutes"][str(f["id"])]
        assert [games[0], loaders[0]] in art["staticPlatforms"]
        pack_link += (f'<p><a href="{url(art["downloadUrl"])}">Climbworks Joinery</a> · Optional client resource pack. '
                      f'<a href="{h(setup)}">View the four finishes</a></p>')
    if f.get("climbJoinery"):
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        listed, = f["curseForgeGameVersions"]
        peer_ids = [f["parentId"],*f["compatibleModFileIds"]]
        ordered = sorted(peer_ids, key=lambda n: (
            natural(file_index[n][1]["gameVersions"][0]),file_index[n][1]["loaders"][0],n), reverse=True)
        choices = []
        for n in ordered:
            peer, mod = file_index[n]
            label = mod["loaders"][0]+" "+mod["gameVersions"][0]+" · "+mod.get("edition","Earlier file")+" #"+str(n)
            choices.append(f'<li><a href="{local_route(peer)}#file-{n}">{h(label)}</a></li>')
        compatibility = (f'<details><summary>Matching mod files ({len(choices)})</summary><ul>'+''.join(choices)+'</ul></details>')
        pack_link += ('<p>For Grand Workshop Complete only. Add fittings to 32 Climbworks ladders, posts, platforms and rails in four materials. Put one unopened ZIP in your client’s '
                      '<code>resourcepacks/</code> folder and enable it above the mod in Resource Packs. Grain &amp; Glaze can still supply the base materials. Leave the ZIP off your server.</p>'
                      f'<p>CurseForge lists Fabric {h(listed)}. Other matches come from file checks. Appearance in Minecraft is untested. '
                      f'<a href="{WIKI}/mods/grand-workshop/#climbworks-loft">Preview Climbworks Joinery</a></p>')
    if f.get("glassTurningNames"):
        parent_link=parent_link.replace("Parent release ·","Attached on CurseForge to ·")
        listed,=f["curseForgeGameVersions"]
        ids=[f["parentId"],*f["compatibleModFileIds"]]
        ordered=sorted(ids, key=lambda n:(natural(file_index[n][1]["gameVersions"][0]),n), reverse=True)
        choices=[f'<li><a href="{local_route(file_owner)}#file-{n}">Fabric {h(file_index[n][1]["gameVersions"][0])} #{n}</a></li>' for n in ordered]
        compatibility=f'<details><summary>Matching mod files ({len(choices)})</summary><ul>'+''.join(choices)+'</ul></details>'
        pack_link += (f'<p>{h(GLAZING_NAMES_HINT)} Keep it in <code>resourcepacks/</code> and off the server.</p>'
                      f'<p>CurseForge lists Fabric {h(listed)}. Other matches come from file checks. Appearance in Minecraft is untested. '
                      f'<a href="{GLAZING_GUIDE}">See the eight names and setup</a></p>')
    if water_zip := f.get("optionalWaterRepairPackId"):
        parent, art=file_index[water_zip]
        assert parent["id"]==file_owner["id"]==1699936 and art["role"]=="Resource pack"
        route=art["waterRepairRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(art["downloadUrl"])}">Colored Water Repair</a> · Optional client ZIP for this earlier JAR. '
                      f'Keep the mod installed. Use this instead of Colored Water Names. '
                      f'<a href="{h(route)}">Check water fixes for #{f["id"]}</a></p>')
        replacement={9425450:9859149,9425462:9858754}.get(f["id"])
        if replacement:
            _, newer=file_index[replacement]
            assert newer["gameVersions"]==games and newer["role"]=="Primary"
            pack_link += (f'<p>Prefer to update? <a href="{local_route(file_owner)}#file-{replacement}">#{replacement} for {games[0]}</a> '
                          'already includes these fixes with the same code and data. Back up the world and test a copy first. '
                          'Replace the old JAR on both sides and skip the repair ZIP.</p>')
    if f.get("waterRepair"):
        parent_link=parent_link.replace("Parent release ·","Attached on CurseForge to ·")
        ids=[f["parentId"], *f["compatibleModFileIds"]]
        links=", ".join(f'<a href="{local_route(file_owner)}#file-{n}">{h(file_index[n][1]["gameVersions"][0])} #{n}</a>'
                       for n in sorted(ids,key=lambda i:(natural(file_index[i][1]["gameVersions"][0]),i)))
        compatibility=f'<p>Earlier Fabric files only · {links}</p>'
        pack_link += ('<p>Restores 48 English names and fills missing bucket and water models on the affected files. '
                      'Keep your matching IDEAS JAR installed. Put this unopened ZIP in your client’s <code>resourcepacks/</code> folder. '
                      'Enable it above IDEAS. Disable Colored Water Names. Leave this ZIP off the server.</p>'
                      '<p>Skip this repair on current releases. CurseForge lists Fabric 26.3. Other matches come from file checks. '
                      f'In-game appearance is untested. <a href="{WIKI}/mods/ideas-workshop/#bottle-and-dye-picker">Check your JAR number</a></p>')
    if icons := f.get("paintedIconsPackId"):
        parent, art=file_index[icons]
        assert parent["id"]==file_owner["id"]==1699936 and art["role"]=="Resource pack"
        route=art["paintedIconRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(art["downloadUrl"])}">Painted Copper Icons</a> · Staying on this older file? '
                      f'Enable the optional client resource pack for its missing icons. <a href="{h(route)}">Icon setup for this file</a></p>')
    if f.get("paintedIcons"):
        parent_link=parent_link.replace("Parent release ·","Attached on CurseForge to ·")
        ids=[f["parentId"], *f["compatibleModFileIds"]]
        links=", ".join(f'<a href="{local_route(file_owner)}#file-{n}">{h(file_index[n][1]["gameVersions"][0])} #{n}</a>' for n in sorted(ids))
        compatibility=f'<p>Earlier Fabric files only · {links}</p>'
        pack_link += ('<p>Restores 16 inventory models for eight colors of architectural panels and corners. '
                      'Keep your matching IDEAS mod. Put the unopened ZIP in your client’s <code>resourcepacks/</code> folder '
                      'and enable it above IDEAS in Resource Packs. Leave it off your server. Current releases already include the models.</p>'
                      f'<p>CurseForge lists Fabric 26.3. The 26.2 match comes from file checks. Appearance in Minecraft is untested. '
                      f'<a href="{WIKI}/mods/ideas-workshop/#painted-copper-icons">Icon setup and supported files</a></p>')
    if caps := f.get("chimneyCapsPackId"):
        parent, art = file_index[caps]
        assert parent["id"]==1700306 and file_owner["id"] in (1700306,1700638) and art["role"]=="Resource pack"
        assert f["id"] in {art["parentId"], *art["compatibleModFileIds"]}
        setup=art["chimneyRoutes"][str(f["id"])]
        assert [games[0],loaders[0]] in art["staticPlatforms"]
        pack_link += (f'<p><a href="{url(art["downloadUrl"])}">Chimney Caps</a> · Optional client resource pack for Hearthworks. '
                      f'<a href="{h(setup)}">See the chimney finishes for this file</a></p>')
    if f.get("chimneyCaps"):
        parent_link=parent_link.replace("Parent release ·","Attached on CurseForge to ·")
        listed,=f["curseForgeGameVersions"]
        peer_ids = [f["parentId"],*f["compatibleModFileIds"]]
        ordered = sorted(peer_ids, key=lambda n: (
            natural(file_index[n][1]["gameVersions"][0]),file_index[n][1]["loaders"][0],file_index[n][0]["id"],n), reverse=True)
        choices = []
        for n in ordered:
            peer, mod = file_index[n]
            edition_label = "Complete" if peer["id"] == 1700306 else "Hearthworks"
            mod_title = mod["loaders"][0]+" "+mod["gameVersions"][0]+" · "+edition_label+" #"+str(n)
            choices.append(f'<li><a href="{local_route(peer)}#file-{n}">{h(mod_title)}</a></li>')
        compatibility = (f'<details><summary>Matching mod files ({len(choices)})</summary><ul>'+''.join(choices)+'</ul></details>')
        pack_link += ('<p>Tell a chimney stack from an Arcade Pier by its dark flue texture. Matching rain caps come in limestone, slate, fired brick and iron. '
                      'Use Grand Workshop Complete or standalone Hearthworks with its matching Core. Put one unopened ZIP in your client’s '
                      '<code>resourcepacks/</code> folder and enable it above the mod in Resource Packs. Leave the ZIP off your server.</p>'
                      f'<p>CurseForge lists Fabric {h(listed)}. Other matches come from file checks. Appearance in Minecraft is untested. '
                      f'<a href="{WIKI}/mods/grand-workshop/#chimney-caps">Preview Chimney Caps</a></p>')
    if caps := f.get("workshopLabelsPackId"):
        parent, art = file_index[caps]
        assert parent["id"]==1700306 and file_owner["id"]==1700306 and f["edition"]=="Complete" and art["role"]=="Resource pack"
        assert f["id"] in {art["parentId"], *art["compatibleModFileIds"]}
        setup=art["labelRoutes"][str(f["id"])]
        assert [games[0],loaders[0]] in art["staticPlatforms"]
        pack_link += (f'<p><a href="{url(art["downloadUrl"])}">Workshop Labels</a> · Optional English (US) names for Complete. '
                      f'<a href="{h(setup)}">Compare the names for this file</a></p>')
    if f.get("workshopLabels"):
        parent_link=parent_link.replace("Parent release ·","Attached on CurseForge to ·")
        listed,=f["curseForgeGameVersions"]
        peer_ids = [f["parentId"],*f["compatibleModFileIds"]]
        ordered = sorted(peer_ids, key=lambda n: (
            natural(file_index[n][1]["gameVersions"][0]),file_index[n][1]["loaders"][0],file_index[n][0]["id"],n), reverse=True)
        choices = []
        for n in ordered:
            peer, mod = file_index[n]
            edition_label = "Complete"
            mod_title = mod["loaders"][0]+" "+mod["gameVersions"][0]+" · "+edition_label+" #"+str(n)
            choices.append(f'<li><a href="{local_route(peer)}#file-{n}">{h(mod_title)}</a></li>')
        compatibility = (f'<details><summary>Matching mod files ({len(choices)})</summary><ul>'+''.join(choices)+'</ul></details>')
        pack_link += ('<p>Look for Capped posts, Twin Rails trellises and Tall window boxes from Garden Courts. Shutters adds Open window frames. '
                      'Use Grand Workshop Complete. English Worktable Names can stay on. Put one unopened ZIP in your client’s '
                      '<code>resourcepacks/</code> folder and enable it above other name packs in Resource Packs. Choose English (US). Leave the ZIP off your server.</p>'
                      f'<p>CurseForge lists Fabric {h(listed)}. Other matches come from file checks. In-game labels are untested. '
                      f'<a href="{WIKI}/mods/grand-workshop/#workshop-labels">See all ten pairs</a></p>')
    if door_id := f.get("fireboxDoorsPackId"):
        owner, door = file_index[door_id]
        assert owner["id"] == 1700638 and door["role"] == "Resource pack"
        assert f["id"] in {door["parentId"], *door["compatibleModFileIds"]}
        setup = door["fireboxRoutes"][str(f["id"])]
        assert [games[0], loaders[0]] in door["staticPlatforms"]
        pack_link += (f'<p><a href="{url(door["downloadUrl"])}">Firebox Doors</a> · Optional client resource pack for Hearthworks. '
                      f'<a href="{h(setup)}">See the doors for this file</a></p>')
    if f.get("fireboxDoors"):
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        listed, = f["curseForgeGameVersions"]
        peer_ids = [f["parentId"],*f["compatibleModFileIds"]]
        ordered = sorted(peer_ids, key=lambda n: (
            natural(file_index[n][1]["gameVersions"][0]),file_index[n][1]["loaders"][0],file_index[n][0]["id"],n), reverse=True)
        choices = []
        for n in ordered:
            peer, mod = file_index[n]
            edition_label = "Complete" if peer["id"] == 1700306 else "Standalone"
            mod_title = mod["loaders"][0]+" "+mod["gameVersions"][0]+" · "+edition_label+" #"+str(n)
            choices.append(f'<li><a href="{local_route(peer)}#file-{n}">{h(mod_title)}</a></li>')
        compatibility = (f'<details><summary>Matching mod files ({len(choices)})</summary><ul>'+''.join(choices)+'</ul></details>')
        pack_link += ('<p>Install one unopened ZIP in your client’s <code>resourcepacks/</code> folder. Enable it above the mod in Resource Packs. '
                      'The server needs no artwork. Keep your matching mod installed.</p>'
                      f'<p>CurseForge lists Fabric {h(listed)}. Other matches are based on file checks. Appearance in Minecraft is untested. '
                      f'<a href="{WIKI}/mods/grand-workshop-hearthworks/#firebox-doors">Preview Firebox Doors</a></p>')
    if calls_id := f.get("optionalCinderCallsPackId"):
        owner, calls = file_index[calls_id]
        assert owner["id"] == file_owner["id"] == 1762839 and calls["role"] == "Resource pack"
        assert [games[0],loaders[0]] in calls["staticPlatforms"]
        setup = calls["callsRoutes"][str(f["id"])]
        warning = "Shorter chat warnings" if calls["cinderCalls"] == "1.6.1-1.7.10" else "Shorter warnings"
        pack_link += (f'<p><a href="{url(calls["downloadUrl"])}">Cinder Calls</a> · {warning} in 16 language settings. '
                      f'<a href="{h(setup)}">See the messages for this file</a></p>')
    if f.get("cinderCalls") == "1.6.1-1.7.10":
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        pack_link += ('<p>Get shorter chat warnings in 16 language settings. Keep chat visible. '
                      'Enable one matching ZIP above the mod in Resource Packs. '
                      'Use Ornithe Fabric on 1.7.9 and Legacy Fabric on the other listed versions. '
                      'CurseForge lists Fabric 1.7.10. Files checked offline. In-game display is untested. '
                      f'<a href="{WIKI}/mods/cinder-tyrant/#cinder-calls">Compare Cinder Calls</a></p>')
    elif f.get("cinderCalls") and f["cinderCalls"] != "1.20-26.3":
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        listed = f["curseForgeGameVersions"][0]
        pack_link += ('<p>Get shorter attack warnings in 16 language settings. '
                      'Enable one matching ZIP above the mod in Resource Packs. '
                      f'CurseForge lists Fabric {h(listed)}. We checked the matching files offline. '
                      'In-game display is untested. '
                      f'<a href="{WIKI}/mods/cinder-tyrant/#cinder-calls">Compare Cinder Calls</a></p>')
    elif f.get("cinderCalls"):
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        compatibility = ""
        pack_link += ('<p>Shorter attack warnings tell you when to jump, move or sidestep. Choose from 16 language settings. '
                      'Older files use 11 messages. Files with the Kiln Shard use 17. '
                      'Put this optional client ZIP in <code>resourcepacks/</code> and enable it above the mod. '
                      'CurseForge lists Fabric 26.3. We checked the matching mod files offline. In-game display is untested. '
                      f'<a href="{WIKI}/mods/cinder-tyrant/#cinder-calls">Compare Cinder Calls</a></p>')
    if relic_id := f.get("cinderRelicsPackId"):
        owner, artwork = file_index[relic_id]
        assert owner["id"] == file_owner["id"] == 1762839 and artwork["role"] == "Resource pack"
        assert loaders == ["Legacy Fabric"] and [games[0],loaders[0]] in artwork["staticPlatforms"]
        setup = artwork["relicRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(artwork["downloadUrl"])}">Cinder Relics</a> · Optional client resource pack. '
                      f'<a href="{h(setup)}">Heart and Sigil setup</a></p>')
    if f.get("cinderRelics"):
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        choices = []
        for n in sorted(map(int,f["relicRoutes"]),key=lambda i:natural(file_index[i][1]["gameVersions"][0])):
            peer, mod = file_index[n]
            label = mod["loaders"][0]+" "+mod["gameVersions"][0]+" · #"+str(n)
            choices.append(f'<li><a href="{local_route(peer)}#file-{n}">{h(label)}</a></li>')
        compatibility = (f'<details><summary>Matching mod files ({len(choices)})</summary><ul>'+''.join(choices)+'</ul></details>')
        pack_link += ('<p>Cinder Relics fixes the Heart and Sigil item models on Legacy Fabric 1.8 through 1.8.9. '
                      'Keep the mod installed. Put the unopened ZIP in your client’s <code>resourcepacks/</code> folder and enable it above the mod. '
                      'The original textures, health, HUD and drops stay the same.</p>'
                      '<p>CurseForge lists Fabric 1.8.9. File checks cover all ten Legacy Fabric 1.8 releases. In-game rendering is untested. '
                      f'<a href="{WIKI}/mods/cinder-tyrant/#cinder-relics">Preview the two items</a></p>')
    if egg_id := f.get("emberEggPackId"):
        owner, egg = file_index[egg_id]
        assert owner["id"] == 1762839 and egg["role"] == "Resource pack"
        assert loaders == ["Fabric"] and f["id"] in egg["emberEggProfiles"][games[0]]["fileIds"]
        pack_link += (f'<p><a href="{url(egg["downloadUrl"])}">Cracked Ember Egg</a> · Optional spawn egg icon for clients. '
                      f'<a href="{WIKI}/mods/cinder-tyrant/#cracked-ember-egg">How to enable it</a></p>')
    if f.get("emberEggProfiles"):
        listed = ", ".join(f["curseForgeGameVersions"])
        choices = [f'<a href="{local_route(file_index[group["fileIds"][0]][0])}#file-{group["fileIds"][0]}">{h(version)}</a>'
                   for version, group in f["emberEggProfiles"].items()]
        compatibility = "<p>Matching Fabric releases for " + ", ".join(choices) + "</p>"
        pack_link += ('<p>Give the Cinder Tyrant Spawn Egg its own dark shell and glowing orange crack. '
                      'Keep the mod installed. Put the closed ZIP in your client’s <code>resourcepacks/</code> folder. '
                      'Enable it above Fabric Mods and any other egg artwork. Cinder Relic Outlines works in either order.</p>'
                      f'<p>CurseForge lists {h(listed)}. We checked the files for all five Fabric versions offline. '
                      'In-game appearance is untested. This is separate from Server Edition and the HUD. '
                      f'<a href="{WIKI}/mods/cinder-tyrant/#cracked-ember-egg">See the matching files</a></p>')
    if f.get("worktableNamesPackId"):
        _, language = file_index[f["worktableNamesPackId"]]
        assert f["id"] == language["parentId"] or f["id"] in language["compatibleModFileIds"]
        pack_link += (f'<p><a href="{url(language["downloadUrl"])}">Download the optional English worktable names pack</a>'
                      f' · <a href="{h(WORKTABLE_NAMES["guide"].format(id=f["id"]))}">'
                      'How to enable the pack</a></p>')
    elif file_owner["id"] == 1700306 and role == "Primary":
        pack_link += worktable_note(f["id"])
    if deep_id := f.get("deepClustersPackId"):
        _, art=file_index[deep_id]
        assert art["deepClusters"] and f["id"] in [art["parentId"], *art["compatibleModFileIds"]]
        assert [games[0],loaders[0]] in art["staticPlatforms"]
        setup=art["clusterRoutes"][str(f["id"])]
        pack_link += (f'<p><a href="{url(art["downloadUrl"])}">Deep Clusters</a> · Optional artwork for four Nether and End ores. '
                      f'<a href="{h(setup)}">Compare the ore chips for this file</a></p>')
    if f.get("deepClusters"):
        compatibility=""
        setup=f["clusterRoutes"][str(f["parentId"])]
        pack_link += ('<p>Scattered chips on four ores use the Netherrack and End Stone textures from your active packs. '
                      'The 24 new 16×16 faces work alongside Ore Shapes for 75 Overworld ores, Cut Blocks and Tool Marks. '
                      'Enable this client ZIP above the mod. If you exported your own cluster models, give the version you prefer higher priority. '
                      'Checked offline against the Fabric and Quilt files for 1.20.1. In-game appearance is untested. '
                      f'<a href="{h(setup)}">Compare the four ores and select your file</a></p>')
    if lens_id := f.get("optionalLensReadingsPackId"):
        _, lens = file_index[lens_id]
        assert lens["lensReadings"] and f["id"] in [lens["parentId"], *lens["compatibleModFileIds"]]
        assert [games[0],loaders[0]] in lens["staticPlatforms"]
        pack_link += (f'<p><a href="{url(lens["downloadUrl"])}">Lens Readings</a> · Optional English scan messages and a pickaxe tier chart for all 21 materials. '
                      f'<a href="{WIKI}/mods/more-ores-more-fun/?mc=1.20.1&amp;loader={loaders[0]}#lens-map">Plot a Lens signal</a></p>')
    if f.get("lensReadings"):
        compatibility = ""
        pack_link += ('<p>Lens Readings shortens the Prospector’s Lens messages in English (US). In the Miner’s Field Guide, open Specialist Tools and turn past the four abilities for a pickaxe tier chart for all 21 materials. '
                      'Enable this optional client ZIP above the mod in Resource Packs. '
                      'Checked offline against the Fabric and Quilt files for 1.20.1. In-game display is untested. '
                      f'<a href="{WIKI}/mods/more-ores-more-fun/#lens-map">Plot a Lens signal</a></p>')
    if marks_id := f.get("optionalToolMarksPackId"):
        _, art = file_index[marks_id]
        assert art["toolMarks"] and f["id"] in [art["parentId"], *art["compatibleModFileIds"]]
        assert [games[0],loaders[0]] in art["staticPlatforms"]
        pack_link += (f'<p><a href="{url(art["downloadUrl"])}">Tool Marks</a> · Optional icons for 133 tools and weapons, plus clearer mining requirements in English. '
                      f'<a href="{WIKI}/mods/more-ores-more-fun/?mc=1.20.1&amp;loader={loaders[0]}#tool-marks">See the icons and mining levels</a></p>')
    if f.get("toolMarks"):
        compatibility = ""
        pack_link += ('<p>New 16×16 icons for 84 tools, 21 swords and 28 daggers. English tooltips show required mining levels. Sample reports and the field guide use those same levels. '
                      'Enable this optional client ZIP above the mod in Resource Packs. It works alongside Ore Shapes and Cut Blocks. '
                      'Checked offline against the Fabric and Quilt files for 1.20.1. In-game appearance is untested. '
                      f'<a href="{WIKI}/mods/more-ores-more-fun/#tool-marks">See the icons and mining levels</a></p>')
    if storage_id := f.get("optionalStoragePackId"):
        _, art = file_index[storage_id]
        assert art["storageBlocks"] and f["id"] in [art["parentId"], *art["compatibleModFileIds"]]
        assert [games[0],loaders[0]] in art["staticPlatforms"]
        pack_link += (f'<p><a href="{url(art["downloadUrl"])}">Cut Blocks</a> · Optional artwork for storage blocks, slabs, stairs and walls. '
                      f'<a href="{WIKI}/mods/more-ores-more-fun/#storage-blocks">Preview and material costs</a></p>')
    if f.get("storageBlocks"):
        compatibility = ""
        pack_link += ('<p>New 16×16 textures for 43 minerals and six alloys, including storage blocks, slabs, stairs and walls. '
                      'Ore Shapes covers the ores. Use either pack or both.</p>'
                      '<p>Keep More Ores More Fun installed. Put the intact ZIP in the client’s <code>resourcepacks/</code> folder '
                      'and enable it above the mod resources in Options → Resource Packs.</p>'
                      '<p>CurseForge lists Fabric 1.20.1. The files match both published Fabric builds and Quilt 1.20.1. '
                      'In-game appearance is untested. '
                      f'<a href="{WIKI}/mods/more-ores-more-fun/#storage-blocks">See the blocks and count materials</a></p>')
    if ore_pack_id := f.get("optionalOreShapesPackId"):
        _, artwork = file_index[ore_pack_id]
        assert f["id"] in [artwork["parentId"], *artwork.get("compatibleModFileIds", [])]
        edition, = f["loaders"]
        checked_offline = f["id"] in artwork.get("checkedCompanions", [])
        if checked_offline:
            assert f["id"] not in artwork.get("runtimeCompanions", [])
        else:
            assert f["id"] in artwork["runtimeCompanions"] and ["1.20.1",edition] in artwork["testedPlatforms"]
        ore_fit = ' · Files checked offline for this earlier build' if checked_offline else ''
        pack_link += (f'<p><a href="{url(artwork["downloadUrl"])}">Download Ore Shapes for {h(edition)} 1.20.1</a>{ore_fit} · '
                      f'<a href="{WIKI}/mods/more-ores-more-fun/#ore-shapes">Compare the ore textures</a></p>')
    if field_id := f.get("fieldCasePackId") or f.get("fieldCaseClientPack"):
        _, case=file_index[field_id]
        target=f.get("toolboxComplete",f["id"])
        setup=case["fieldCaseRoutes"][str(f["id"])]
        side=f'On your client with Complete #{target}. ' if f.get("fieldCaseClientPack") else "Optional client artwork. "
        pack_link += (f'<p><a href="{url(case["downloadUrl"])}">Porter Field Case</a> · {side}'
                      f'<a href="{h(setup)}">View the 3D kit</a> · {h(porter_art_hint(case,target))}</p>')
        if other_id := f.get("toolboxClientPack"):
            _, other=file_index[other_id]
            setup=other["toolboxRoutes"][str(f["id"])]
            pack_link += (f'<p>Alternative for this client · <a href="{url(other["downloadUrl"])}">Porter Toolbox</a> · '
                          f'<a href="{h(setup)}">View the flat icon</a> · {h(porter_art_hint(other,target))}</p>')
    if f.get("porterToolbox") or f.get("porterFieldCase"):
        setup=f.get("fieldCaseRoutes",f.get("toolboxRoutes"))[str(f["parentId"])]
        if f.get("porterFieldCase"):
            compatibility=""
        pack_link += (f'<p>{h(porter_art_hint(f,f["parentId"]))} '
                      f'<a href="{h(setup)}">Compare the kit styles and choose your file</a></p>')
    if arrows := f.get("floorMarkerArrowsPackId") or f.get("arrowClientPack"):
        _, artwork = file_index[arrows]
        target = f.get("arrowComplete", f["id"])
        setup = artwork["arrowRoutes"][str(f["id"])]
        assert target in {artwork["parentId"], *artwork["compatibleModFileIds"]}
        scope = f'For the Atelier client with Complete #{target}.' if f.get("arrowClientPack") else "Optional client pack."
        status = "" if target in (9364813,9984923) else ARROWS_CHECKED
        pack_link += (f'<p><a href="{url(artwork["downloadUrl"])}">Download Floor Marker Arrows</a> · {scope}{status} '
                      f'<a href="{h(setup)}">Directions and setup for this file</a></p>')
    if f.get("floorMarkerArrows"):
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        listed = file_index[f["parentId"]][1]["gameVersions"][0]
        matched = sorted([f["parentId"], *f["compatibleModFileIds"]], key=lambda n: (
            natural(file_index[n][1]["gameVersions"][0]),file_index[n][1]["loaders"][0],file_index[n][0]["id"],n), reverse=True)
        choices = []
        for n in matched:
            peer, mod = file_index[n]
            label = "Complete" if peer["id"]==1700306 else "Signalworks"
            title = mod["loaders"][0]+" "+mod["gameVersions"][0]+" · "+label+" #"+str(n)
            choices.append(f'<li><a href="{local_route(peer)}#file-{n}">{h(title)}</a></li>')
        compatibility = (f'<details><summary>Matching mod files ({len(choices)})</summary><ul>{"".join(choices)}</ul></details>')
        tested = (" The original standalone Fabric #9364813 and Quilt #9984923 were tested in game. "
                  "Other files were checked offline." if f["id"]==10019478 else ARROWS_CHECKED)
        setup = f["arrowRoutes"][str(f["parentId"])]
        pack_link += (f'<p>Put the unopened ZIP in your client’s <code>resourcepacks/</code> folder. {ARROWS_HINT} '
                      f'Use Complete or standalone Signalworks with Core. CurseForge lists Fabric {h(listed)}.{tested} '
                      f'<a href="{h(setup)}">Floor marker directions and setup</a></p>')
    if f["id"] == 10022425:
        pack_link += (f'<p>Stop your Minecraft server, place <code>{h(f["filename"])}</code> in its <code>plugins/</code> folder, '
                      f'then start it with Java 21. Players can join with the matching vanilla client. '
                      f'<a href="{WIKI}/mods/useful-stuff-server-tools/#install-server-tools-1-21">Server setup and tested builds</a></p>')
    if f["id"] == 10021715:
        pack_link += (f'<p>Put the ZIP in the Minecraft 1.21 or 1.21.1 client’s <code>resourcepacks/</code> folder. '
                      f'In Resource Packs, move it to Selected and choose Done. '
                      f'<a href="{WIKI}/mods/useful-stuff-server-resources/#client-pack-1-21">See the item textures</a>.</p>')
    if f.get("oreShapes"):
        editions = " and ".join(h(loader) for loader in f["loaders"])
        pack_link += (f'<p>New patterns for 43 minerals on {editions} 1.20.1. Put the ZIP in your client’s <code>resourcepacks</code> folder. '
                      f'In Options → Resource Packs, enable Ore Shapes above the mod resources. '
                      f'<a href="{WIKI}/mods/more-ores-more-fun/#ore-shapes">Setup and in-game screenshots</a></p>')
    if items_id := f.get("optionalVanillaItemsPackId"):
        _, art = file_index[items_id]
        profile = art["staticItemProfiles"][games[0]]
        assert f["id"] in [profile["fileId"],*profile.get("archiveFileIds",[])]
        guide = f'{WIKI}/mods/ideas-workshop/?file={f["id"]}#bottle-and-dye-picker'
        if f["id"] in (9030711,9039426):
            pack_link += (f'<p><strong>Archive only.</strong> This Snapshot 6 build failed testing. The matching artwork cannot fix it. '
                          f'Use <a href="/projects/ideas-workshop/#file-9858587">Snapshot 6 file #9858587</a>. '
                          f'<a href="{guide}">Check this file</a></p>')
        else:
            pack_label = ("Bottles and dyes for 1.19.2" if art.get("bottleAccentLayers") else
                          "Legacy bottles and dyes" if art.get("legacyItemPalette") else "Vanilla bottles and dyes")
            pack_link += (f'<p><a href="{url(art["downloadUrl"])}">{pack_label}</a> · '
                          f'<a href="/resource-packs/#file-{items_id}">Client setup and version notes</a> · '
                          f'<a href="{guide}">Check this file</a></p>')
        if f["id"] in (9347322,9346881,9319090,9319105,9306658,9319112,9306448):
            assert f.get("optionalWaterRepairPackId") == 10753637
            pack_link += (f'<p>Colored Water Repair supplies the missing colored water bucket models for this file. '
                          f'If you prefer to update the mod, back up your world and test a copy with '
                          f'<a href="/projects/ideas-workshop/#file-{profile["fileId"]}">the newer {h(games[0])} file</a>.</p>')
    if update := f.get("bottleUpdate"):
        compatibility = ""
        pack_link += (f'<p><strong>Archived 0.0.1.</strong> Four pixels are missing from the Starlight Potion liquid. '
                      f'<a href="/resource-packs/#file-{update}">Use 0.0.2 for Fabric 1.19.2</a>. '
                      'Disable 0.0.1 before switching. Keep your existing IDEAS Workshop JAR.</p>')
    elif profiles := f.get("staticItemProfiles"):
        assert not f.get("testedPlatforms") and f["environments"] == ["Client"]
        compatibility = ""
        links = [f'<a href="{local_route(file_index[row["fileId"]][0])}#file-{row["fileId"]}">{h(game)}</a>'
                 for game, row in profiles.items()]
        listed, = file_index[f["parentId"]][1]["gameVersions"]
        assert f["curseForgeGameVersions"] == [listed]
        if f.get("legacyItemPalette"):
            pack_link += ('<p>Use only one bottle and dye ZIP for your game. Legacy recolors the eight dyes '
                          'and Starlight Potion using Minecraft’s white dye and potion liquid. Other packs that '
                          'replace either texture can change the colors.</p>')
        if f.get("bottleAccentLayers"):
            pack_link += ('<p>Version 0.0.2 fills four missing pixels in the Starlight Potion liquid. '
                          'Disable 0.0.1 before enabling 0.0.2. Keep the same IDEAS Workshop JAR.</p>')
            pack_link += ('<p>For 1.19.2 only. The dyes and Starlight liquid use 16×16 color layers. '
                          'This ZIP also adds the 24 missing colored water block names in English (US). '
                          'Skip the separate Colored Water Names ZIP on 1.19.2.</p>')
        powder = ("The powders use eight vanilla dye sprites. Beige uses white dye."
                  if f.get("bottleAccentLayers") else
                  "The eight extra dyes use the vanilla white dye shape in their own colors.")
        pack_link += (f'<p>Uses Minecraft’s glass and potion shapes for 23 bottles and vials. {powder}</p>'
                      '<p>Keep IDEAS Workshop installed. Put the unopened ZIP in your client’s '
                      '<code>resourcepacks/</code> folder. In Options → Resource Packs, enable it above other '
                      'IDEAS artwork. Use one bottle and dye ZIP.</p>'
                      f'<p>CurseForge lists this pack under Fabric {h(listed)}. '
                      'We checked the item files for these Fabric builds offline. '
                      'In-game appearance is untested.</p><p>' + ' · '.join(links) + '</p>'
                      f'<p><a href="{WIKI}/mods/ideas-workshop/?file={f["parentId"]}#bottle-and-dye-picker">Find your IDEAS file</a></p>')
    if water_id := f.get("optionalWaterNamesPackId"):
        _, language = file_index[water_id]
        tested = language["waterNames"]["profiles"]
        static = language["waterNames"]["staticProfiles"].get(str(f["id"]))
        assert language["role"] == "Resource pack"
        assert (static and static["game"]==games[0]) or tested[games[0]]["fileId"] == f["id"]
        pack_link += (f'<p><a href="{url(language["downloadUrl"])}">Optional English colored-water names</a> · '
                      f'<a href="{WIKI}/mods/ideas-workshop/#colored-water-names">Pack setup</a></p>')
        if static:
            pack_link += '<p>File check only. Adds 24 missing block names. Existing bucket labels stay the same.</p>'
    if f.get("waterNames"):
        compatibility = ""
        pack_link += (f'<p>One client ZIP for the matching Fabric files. Enable it above Mod Resources and choose English (US). '
                      f'CurseForge attaches this file to the 1.20.1 release. '
                      'Only the three older 1.21.1 files need it. Current 1.21.1 file #9859202 includes these names. '
                      'The additional matches, including older 1.21.1 files, are based on file checks.</p>'
                      f'<p><a href="{WIKI}/mods/ideas-workshop/#colored-water-names">Installation and screenshots</a></p>')
    if language_id := f.get("germanNamesPackId") or f.get("germanClientPack"):
        _, language = file_index[language_id]
        setup = language["germanRoutes"][str(f["id"])]
        seat = GERMAN_SEAT if f["id"] in language["seatFallback"] else ""
        client = " in your Atelier client profile" if f.get("germanClientPack") else " on the client"
        status = " Checked offline." if f["id"] in language["checkedCompanions"] or f.get("germanClientPack") else ""
        pack_link += (f'<p><a href="{url(language["downloadUrl"])}">Download German names for Grand Workshop</a> · '
                      f'Enable one ZIP{client} and choose <span lang="de">Deutsch (Deutschland)</span>.{seat}{status} '
                      f'<a href="{h(setup)}">German names for this file</a></p>')
    if f.get("workshopGermanNames"):
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        listed = file_index[f["parentId"]][1]["gameVersions"][0]
        matched = sorted([f["parentId"], *f["compatibleModFileIds"]], key=lambda n: (
            natural(file_index[n][1]["gameVersions"][0]),file_index[n][1]["loaders"][0],file_index[n][0]["id"],n), reverse=True)
        choices = []
        for n in matched:
            peer, mod = file_index[n]
            label = mod.get("edition","Early beta") if peer["id"]==1700306 else peer["name"].split(": ")[-1]
            title = mod["loaders"][0]+" "+mod["gameVersions"][0]+" · "+label+" #"+str(n)
            choices.append(f'<li><a href="{local_route(peer)}#file-{n}">{h(title)}</a></li>')
        compatibility = (f'<details><summary>Matching mod files ({len(choices)})</summary><ul>'+''.join(choices)+'</ul></details>')
        caveat = ", ".join("#"+str(i) for i in f["seatFallback"])
        pack_link += ('<p>Put the ZIP in your client’s <code>resourcepacks/</code> folder. '
                      f'{GERMAN_HINT} The seat label stays in English on Complete {caveat}.</p>'
                      f'<p>CurseForge lists Fabric {h(listed)}. Additional matches were checked offline. '
                      f'<a href="{WIKI}/mods/grand-workshop/#use-german-names">German names and installation</a></p>')
    if f.get("worktableNames"):
        pack_link += (f'<p>Corrects five English worktable names. Enable this ZIP above the mod resources in Resource Packs. '
                      f'<a href="{WIKI}/mods/grand-workshop/#fix-worktable-names-in-an-older-world">Installation and tested editions</a></p>')
    if f.get("hearthworksIcons"):
        parent_link = parent_link.replace("Parent release ·", "Attached on CurseForge to ·")
        peer_ids = [f["parentId"],*f["compatibleModFileIds"]]
        ordered = sorted(peer_ids, key=lambda n: (
            natural(file_index[n][1]["gameVersions"][0]),file_index[n][1]["loaders"][0],file_index[n][0]["id"],n), reverse=True)
        choices = []
        for n in ordered:
            peer, mod = file_index[n]
            edition_label = "Complete" if peer["id"] == 1700306 else "Standalone"
            mod_title = mod["loaders"][0]+" "+mod["gameVersions"][0]+" · "+edition_label+" #"+str(n)
            choices.append(f'<li><a href="{local_route(peer)}#file-{n}">{h(mod_title)}</a></li>')
        compatibility = (f'<details><summary>Matching mod files ({len(choices)})</summary><ul>'+''.join(choices)+'</ul></details>')
        listed = file_index[f["parentId"]][1]["gameVersions"][0]
        appearance = ("On 1.21.4 and later, only the inventory icons change. On earlier versions the flat icons also "
                      "appear on held and dropped items." if f["guiOnly"] else
                      "The flat icons also appear on held and dropped items.")
        pack_link = ('<p>Keep Grand Workshop Complete or Hearthworks with its matching Core. Put this optional ZIP in '
                     'your client’s <code>resourcepacks/</code> folder and move it above the mod in Resource Packs. '
                     f'{appearance} It can be used with Firebox Doors.</p>'
                     f'<p>CurseForge lists Fabric {h(listed)}. Additional matches were checked offline. '
                     f'<a href="{APPLIANCE_ICONS_GUIDE}">Compare all 16 Appliance Icons</a></p>')
    if f.get("relicOutlines"):
        pack_link = (f'<p>Add outlines to the Cinder Heart, Kiln Shard and Cinder Sigil. Put the ZIP in your client’s '
                     f'<code>resourcepacks/</code> folder and enable it in Resource Packs. Move it above Fabric Mods if that entry appears. '
                     f'<a href="{WIKI}/mods/cinder-tyrant/#cinder-relic-outlines">See the icons and setup</a></p>')
        pack_link += '<p>Checked on 35 mod files. The 15 additional matches were checked offline only.</p>' 
        if ["1.21.11","Fabric"] in f["testedPlatforms"]:
            pack_link += (f'<p>CurseForge lists this ZIP under 1.21.1. On Fabric 1.21.11, use '
                          f'<a href="/projects/cinder-tyrant/#file-10255074">Cinder Tyrant 1.2.2</a> or <a href="/projects/cinder-tyrant/#file-9857751">1.2.1</a>. '
                          f'<a href="{WIKI}/mods/cinder-tyrant/#fabric-on-minecraft-1-21-11">Fabric 1.21.11 setup</a></p>')
    if f.get("cultivationFieldTools"):
        pack_link = (f'<p>Earlier Field Tools version. Disable it if you install 0.0.2. Put the ZIP in your client’s '
                     f'<code>resourcepacks/</code> folder. <a href="{WIKI}/mods/grand-workshop-cultivation/#cultivation-field-tools">'
                     f'Enable Field Tools for {h(games[0])}</a></p>')
    if f.get("hudOutlines"):
        parent_link=parent_link.replace("Parent release ·","Attached on CurseForge to ·")
        pack_link += (f'<p>For players with the optional Server Edition HUD. Put this ZIP in <code>resourcepacks/</code> '
                      'and enable it above the HUD to outline the Heart counter. Keep the server’s own artwork enabled for the boss and items. '
                      'Compatibility checked from files. '
                      f'<a href="{WIKI}/mods/cinder-tyrant-server-hud-and-resources/#relic-artwork">Find your HUD and preview the icon</a></p>')
        pack_link += hud_preview_choices(f, file_index)
    if f.get("materialShapes"):
        assert file_owner["id"]==1720494 and role=="Resource pack"
        parent_link=parent_link.replace("Parent release ·","Attached on CurseForge to ·")
        setup=f["shapesRoutes"][str(f["parentId"])]
        pack_link += (f'<p>Keep this optional client ZIP closed in <code>resourcepacks/</code>. '
                      'Enable it above Carry &amp; Quarry in Resource Packs. Each player can choose independently. '
                      f'<a href="{h(setup)}">Compare all seven icons and choose your mod file</a> · '
                      f'<a href="{WIKI}/mods/carry-quarry/#recognize-ingredients-with-material-shapes">Original examples</a></p>')
        if f["id"]==9965246:
            pack_link += '<p>NeoForge 1.21 file #10265204 matches the seven item models and textures. This pairing was checked offline.</p>' 
    if f["id"] == 9965246 and ["1.21.1", "NeoForge"] in f.get("testedPlatforms", []):
        pack_link += (f'<p>On NeoForge 1.21.1, move Material Shapes above Mod Resources in the selected Resource Packs column, then choose Done. '
                      f'<a href="{WIKI}/mods/carry-quarry/#install-on-neoforge-for-minecraft-1-21-1">Installation</a></p>')
    for plugin_id, pairs in f.get("serverPlugins", {}).items():
        owner, plugin = file_index[plugin_id]
        for scope, versions, platforms in server_artwork_groups(pairs):
            scoped = attrs(companion=scope)
            pack_link += (f'<p {scoped}>For <a href="{local_route(owner)}#file-{plugin_id}">{h(owner["name"])}</a>'
                          f' · {h(versions)} · {h(platforms)}</p>')
    hosting = ""
    if f.get("hosting"):
        info = f["hosting"]
        config_url = f'{WIKI}/assets/{f["filename"]}' if file_index[f["id"]][0]["id"] == 1823067 else info["directUrl"]
        hosting = (f'<p><a href="{h(config_url)}">Direct ZIP for server configuration</a> · '
                   f'SHA-1 <code>{h(info["sha1"])}</code></p>')
    if f["id"] == 9740372:
        corrected = file_index[9855334][1]
        pack_link = (f'<p>Minecraft 26.1.2 warns about this older pack format. '
                     f'<a href="{url(corrected["downloadUrl"])}">Download the corrected 0.0.2 pack</a>.</p>')
    appliance = ""
    if f.get("distinctApplianceRecipes") == 16:
        appliance = (f'<p>Craft four appliance designs with a Workshop block and a furnace. '
                     f'<a href="{WIKI}/mods/grand-workshop-hearthworks/#craft-a-specific-appliance-in-a-2-2-grid">See the four layouts</a></p>')
    server_ids = f.get("serverPackIds", [])
    is_atelier_client = file_index[f["id"]][0]["id"] == 1700495 and role == "Primary"
    download_text = "Download server pack" if role == "Server pack" else "Download client pack" if server_ids or is_atelier_client else "Download"
    if f.get("bottleUpdate"):
        download_text = "Archived ZIP"
    actions = f'<a class="button" href="{url(f["downloadUrl"])}" aria-label="{download_text} {h(title)}">{download_text}</a>'
    if server_ids:
        links = [actions]
        for server_id in server_ids:
            _, server = file_index[server_id]
            assert server["role"] == "Server pack" and server["parentId"] == f["id"]
            links.append(f'<a class="button" href="{url(server["downloadUrl"])}" aria-label="Download server pack {h(server["name"])}">Download server pack</a>')
        actions = '<div class="file-actions">' + "".join(links) + "</div>"
    return f'''<li class="file" id="file-{int(f["id"])}" data-record {attributes}><div><h3>{h(title)}</h3><p class="meta">{h(words(meta))}</p>{heart}{requires}{pack_link}{appliance}{checklist}{server_picker(f)}{heart_outline_links(f,file_index)}{outfit_guide(file_index[f["id"]][0], f)}{expedition_guide(file_index[f["id"]][0], f)}{garden_guide(file_index[f["id"]][0], f)}{porter_guide(file_index[f["id"]][0], f)}{lamp_guide(file_index[f["id"]][0], f)}{passageways_guide(file_index[f["id"]][0], f)}</div>
{actions}
<details><summary>File details</summary><p>{h(f["filename"])} · {technical}</p>{server_heart_details}{hosting}{parent_link}{compatibility}{includes}{release_check(f)}<a href="{url(f["pageUrl"])}">Changelog on CurseForge</a></details></li>'''


# Reviewed Fabric downloads only. Recheck replacements before adding their IDs.
SHULKER_ADVICE = {
    # Evidence-only matches. Do not feed these IDs to the Fabric setup finder.
    "crossLoader": {
        "1.20.1": [9966492, 9973248],
        "1.21": [10265204],
        "1.21.1": [9974261, 10023626],
    },
    "unsupported": "These files target different loaders. Keep them separate. If both mods are already loaded, use vanilla dyes on placed shulker boxes. Extra IDEAS dyes can put the contents at risk.",
    "pair": "Use vanilla dyes on placed shulker boxes. An extra IDEAS dye can cause an error and put the contents at risk.",
    "snapshot": "Empty a plain shulker box before dyeing it in the crafting grid. This beta’s recipe makes a fresh box without the contents.",
    "versions": {
        "1.19.2": [[9306071, 9860852], [9366573]],
        "1.20.1": [[9237631, 9860923], [9364743, 9424046]],
        "1.20.3": [[9237500, 9981852], [9354031, 9355282, 9365200, 9424088, 10010255]],
        "1.20.4": [[9237428, 9981839], [9353723, 9355002, 9365118, 9424138, 10018450]],
        "1.21": [[9205319, 9982076], [9350603, 9365501, 9424192, 10018497]],
        "1.21.1": [[9205151, 9856757, 9982079], [9350471, 9364937, 9424218, 9859202]],
        "1.21.11": [[9129933, 9156206, 9979281], [9319090, 9425380]],
        "1.21.4": [[9170782, 9987264], [9347322, 9424560]],
        "1.21.6": [[9156518, 9987370], [9346881, 9424882]],
        "26.1": [[9130117, 9156195, 9980010], [9306658, 9319105, 9425244]],
        "26.1.2": [[9130056, 9156186, 9980008], [9306448, 9319112, 9425261]],
        "26.2": [[9129328, 9156177, 9857299], [9206160, 9306512, 9319128, 9425450, 9859149]],
        "26.3": [[9025143, 9128694, 9130274, 9156169, 9856531], [9129820, 9130209, 9306605, 9319150, 9425462, 9858754]],
    },
}


CARRY_UPGRADE = (
    "Moving a world from 1.20.4 or earlier to 1.20.5 or later? Back it up first. "
    "Cargo can go missing during the upgrade. In the old version, empty bindles and boat holds into ordinary chests. "
    "Remove attached crates and sails. Upgrade a copy and check it after a restart."
)


EDITION_PANEL = runpy.run_path(str(ROOT / "tools/editions.py"))["panel"]


def addon_builds(project, workshop, file_index):
    """Offer Complete only on platforms with the collection but no standalone JAR."""
    module = next((key for key, name in workshop["modules"].items() if name == project["name"]), None)
    if not module:
        return []
    standalone = {pair for f in project["files"] if f["role"] == "Primary" for pair in download_filter_pairs(f)}
    choices = []
    seen = set()
    for build in workshop["builds"]:
        pair = build["game"], build["loader"]
        if not build["current"] or module not in build["modules"] or pair in standalone:
            continue
        number = build["id"]
        owner, file = file_index[number]
        if (pair in seen or owner["id"] != 1700306 or file.get("edition") != "Complete"
                or file["role"] != "Primary" or file["channel"] != "Release"
                or pair not in download_filter_pairs(file) or RELEASE_DIGESTS[str(number)] != build["sha256"]):
            raise ValueError(f"Check the Complete build for {module} on {pair}")
        seen.add(pair)
        choices.append([*pair, number, not any(game == pair[0] for game, _ in standalone)])
    return choices


def project_page(p, names, collection_section, file_index, checklists, runtimes, requirements, notes, workshop):
    files = sorted(p["files"], key=lambda f: (f["role"] == "Primary", f["role"] != "Source", f["date"], f["id"]), reverse=True)
    channels = [c for c in ("Release", "Beta", "Alpha") if any(f["channel"] == c for f in files)]
    channels += sorted({f["channel"] for f in files} - set(channels))
    games = facet(files, "gameVersions")
    platforms = download_platforms(files)
    bundled = addon_builds(p, workshop, file_index)
    if bundled:
        games = sorted(set(games).union(b[0] for b in bundled), key=natural, reverse=True)
        platforms = sorted(set(platforms).union(b[1] for b in bundled), key=natural)
    selects = options("game","Minecraft version", games, "All versions")
    if platforms:
        selects += options("loader","Loader or server", platforms, "All platforms")
    if p["id"] == 1700306:
        selects += options("edition", "Workshop edition", ["Complete", "Core"], "All editions")
    panel = extra_head = ""
    edition_links, edition_style = EDITION_PANEL(p, names, globals())
    summary = intro(p)
    if p["id"] == 1823067:
        panel, extra_head = SERVER_HEARTS["panel"]()
        selects += ('<label>Revival plugins<select name="revival"><option value="">All files</option>'
                    '<option value="checked">Tested on Paper</option></select></label>')
    if p["id"] == 1762839:
        panel, extra_head = heart_reader()
        summary = "Summon the furnace knight and dodge three attacks. Check your version below to see whether you can equip the Heart or use it for crafting only."
        selects += ('<label>Heart use<select name="heart"><option value="">All uses</option>'
                    '<option value="equip">Equip for health</option><option value="craft">Crafting only</option></select></label>')
    if len(channels) > 1:
        selects += options("channel","Release type", channels, "All types")
    roles = sorted({f['role'] for f in files})
    if len(roles) > 1:
        selects += options("role", "File type", roles, "All files")
    if p["id"] in (1762839, 1823067):
        revision = hashlib.sha256((ROOT / "assets/hunt-links.js").read_text(encoding="utf-8").encode()).hexdigest()[:12]
        extra_head += f'<script defer src="/assets/hunt-links.js?v={revision}"></script>'
    controls = filters("Search files", selects, "Version, ID, file or wiki link", [p])
    if bundled:
        data = h(json.dumps(bundled, separators=(",", ":")))
        title = h(p["name"].split(": ")[-1])
        controls += (f'<div hidden class="empty" role="status" data-addon-builds="{data}">'
                     f'<strong>Grand Workshop Complete includes {title} for <span></span>.</strong> '
                     'Use Complete without Core or separate collection JARs. '
                     '<a class="text-link"></a></div>')
    guide = WIKI + "/mods/" + guide_slug(p) + "/"
    planner = ""
    if label(p["kind"]) == "Mod":
        selection = "?mods=" + guide_slug(p) if p["id"] != 1700306 else ""
        planner = f'<a class="text-link" href="/install/{h(selection)}" data-installer>Plan a mod install</a>'
    if p["kind"] == "Server plugin":
        plugin_paths = runpy.run_path(str(ROOT / "tools/plugin_paths.py"))["paths"]
        planner, plugin_head, plugin_rows = plugin_paths(p, file_index, globals())
        extra_head += plugin_head
        checklists = {**checklists, **plugin_rows}
    upgrade = ('<p class="intro" data-carry-upgrade><strong>Before moving a world</strong> · '
               + h(CARRY_UPGRADE) + ' <a href="/cargo/">Find bindles and boats in a backup</a> · <a href="/cargo/#compare">Compare cargo in two backups</a>' + '</p>') if p["id"] == 1720494 else ""
    if p["id"] == 1823067:
        upgrade = '<p class="intro"><strong>Equipping Hearts</strong> · ' + h(SERVER_HEARTS["RECOVERY"]) + '</p>'
    if p["id"] == 1700306:
        summary = WORKSHOP_CHOICE["INTRO"]
        upgrade = WORKSHOP_CHOICE["SAVE"]
    if p["id"] in (1720494, 1699936):
        upgrade += (f'<p class="intro" data-shulker-advice="pair"><strong>Using Carry &amp; Quarry with IDEAS Workshop?</strong> '
                    f'{h(SHULKER_ADVICE["pair"])} <a href="{h(guide)}#shulker-boxes-and-dyes">Dye guide</a></p>')
    practice_link = {
        1699926: '<span class="meta"><a class="text-link" href="/inlays/">Make an ore pack</a> · Optional client tool for Fabric or Quilt 1.20.1 only</span>',
        1821831: '<a class="text-link" href="/fletching/">Plan arrows and sling shots</a>',
        1702292: '<a class="text-link" href="/hotbars/">Compare saved hotbars</a>',
        1762839: '<a class="text-link" href="/dodge/">Practice dodging</a><a class="text-link" href="/hunt/" data-server-plan="hunt">Plan a hunt</a>',
        1823067: '<a class="text-link" href="/dodge/?edition=server">Practice dodging</a><a class="text-link" href="/hunt/?edition=server" data-server-plan="hunt">Plan a hunt</a>',
    }.get(p["id"], "")
    pairing_link = ('<a class="text-link" href="/pair/">Compare player and server mods</a>'
                    if p["id"] in (1700306, 1700322, 1702292) else "")
    trip_link = ('<a class="text-link" href="/quarry/trip/" data-packing-link>Plan a packing list</a>'
                 if p["id"] == 1720494 else "")
    room_link = ('<a class="text-link" href="/workshop/room/" data-room-link>Plan a room in Complete</a>'
                 if p["id"] == 1700306 else "")
    horizon_link = (
        '<a class="text-link" href="https://playhorizon.dev/mods/useful_stuff">Horizon catalog for 26.3</a>'
        '<a class="text-link" href="/horizon/">Horizon setup and file check</a>'
        '<a class="text-link" href="https://wiki.mcmods.esmp.app/mods/useful-stuff-horizon/#identify-your-0-0-1-world-before-upgrading">Horizon world upgrades</a>'
        if p["id"] == 1821831 else ""
    )
    body = f'''<nav class="crumbs" aria-label="Breadcrumb"><a href="/#projects">Minecraft downloads</a> / <span aria-current="page">{h(p["name"])}</span></nav><header class="project-head">{cover(p, True)}<div>
<p class="kind">{h(label(p["kind"]))}</p><h1>{h(p["name"])}</h1><p class="intro">{h(summary)}</p>{upgrade}
<div class="action-set"><a class="text-link" href="{h(guide)}">Installation and guide</a><a class="text-link" href="{url(p["projectUrl"])}">CurseForge project</a>{planner}{trip_link}{room_link}{pairing_link}{horizon_link}{practice_link}</div></div></header>{edition_links}{panel}
<section class="library" id="files"><div class="section-heading"><h2>Downloads</h2><p class="total" role="status" data-count="file">{file_count(len(files))}</p></div>{controls}
<p class="empty" data-empty hidden>No files match these filters.</p>{native_result() if horizon_link else ""}<ul class="files">{"".join(file_row(f,names,file_index,checklist=checklists.get(f["id"], ""),runtime=runtimes.get(f["id"]),requirements=requirements.get(f["id"]),note=notes.get(f["id"], "")) for f in files)}</ul></section>{collection_section}'''
    return page(p["name"] + " downloads", summary, local_route(p), body, preview=cover_preview(p), extra_head=extra_head+edition_style, project=p)


def download_library(projects, names, file_index, plugins=False):
    rows = []
    for p in projects:
        for f in p["files"]:
            matches = p["kind"] == "Server plugin" and f["role"] == "Primary" if plugins else is_resource_pack(p, f)
            if matches:
                rows.append(f)
    rows.sort(key=lambda file: (file["date"], file["id"]), reverse=True)
    noun = "plugin" if plugins else "pack"
    title = "Server plugins" if plugins else "Resource packs"
    route = "/server-plugins/" if plugins else "/resource-packs/"
    summary = ("Choose your Minecraft version and server software for a shareable list of JARs and optional artwork. Search by name to browse all releases."
               if plugins else "Choose your Minecraft version and the mod loader or server you play on. Server artwork goes on the client. Open File details for the direct ZIP address and SHA-1 to use in your server configuration.")
    files = rows
    selector = options("game","Minecraft version",facet(files, "gameVersions"), "All versions")
    if plugins:
        selector += options("loader","Server software",facet(files, "loaders"),"All servers")
    else:
        selector += options("loader","Mod loader or server",download_platforms(files),"All platforms")
    extra_head = setup = anchor = ""
    if plugins:
        plan = SERVER_PLAN
        setup = '<p class="intro">Plugin failed to start? <a href="/launch/">Check the server log</a>.</p>' + plan["panel"](files, file_index, globals())
        anchor = ' id="setup"'
        css, js = plan["asset"]("css"), plan["asset"]("js")
        extra_head = f'<link rel="stylesheet" href="{css}"><script defer src="{js}"></script>'
    body = f'''<p class="crumbs"><a href="/#projects">Downloads</a> / {title}</p>
<header class="project-head"><div><h1>{title}</h1><p class="intro">{h(summary)}</p></div></header>{PICKER["quick"](projects,h,True) if plugins else ""}
<section class="library"{anchor}><div class="section-heading"><h2>{noun.title()} downloads</h2><p class="total" role="status" data-count="file">{file_count(len(rows))}</p></div>
{filters(f"Search {noun}s",selector,"Name, project ID, file # or link", projects)}{setup}<p class="empty" hidden data-empty>No {noun}s match these filters.</p><ul class="files">{"".join(file_row(f,names,file_index) for f in files)}</ul></section>'''
    return page(title,summary,route,body,extra_head=extra_head)


def collection_downloads(project, verified, notes):
    modules = verified["modules"]
    files = {f["id"]: f for f in project["files"]}
    builds = verified["builds"]
    # The history includes archived Complete JARs outside the curated list.
    history = [f for f in files.values() if f["role"] == "Primary" and f.get("edition") == "Complete"]
    counts = {}
    for entry in history:
        game, = entry["gameVersions"]
        loader, = entry["loaders"]
        counts[game, loader] = counts.get((game, loader), 0) + 1
    pairs = json.dumps([[g, l, n] for (g, l), n in counts.items()], separators=(",", ":"))
    revision = hashlib.sha256((ROOT / "assets/collection-history.js").read_text(encoding="utf-8").encode()).hexdigest()[:12]
    script = f'<script defer src="/assets/collection-history.js?v={revision}"></script>'
    choices = []
    for build in builds:
        release = files[build["id"]]
        game, loader = build["game"], build["loader"]
        if release["role"] != "Primary" or release.get("edition") != "Complete" or game not in release["gameVersions"] or loader not in release["loaders"]:
            raise ValueError(f'Complete release metadata mismatch for {build["id"]}')
        if set(build["modules"]) != set(modules):
            raise ValueError(f'Update the shared list for Complete file {build["id"]}')
        library = build.get("library")
        requirement = f' · <a href="{url(library["url"])}">{h(library["label"])}</a>' if library else ''
        # Each Complete card already selects its own file, including superseded releases.
        java, = release["java"]
        if java not in ("Java 17", "Java 21", "Java 25"):
            raise ValueError(f'Check the Java tag for Complete file {release["id"]}')
        requirement = f' · {h(java)}' + requirement
        title = f'Minecraft {game} · {loader} · Complete {build["version"]}' if build.get("version") else f'Minecraft {game} · {loader}'
        status = 'Current' if build.get('current', True) else 'Earlier'
        choices.append(f'''<li class="file" id="file-{release["id"]}" data-record {attrs(game=game, loader=loader, owner=project["id"], filename=release["filename"])}>
<div><p class="kind">{status} · #{release["id"]}</p><h3>{h(title)}</h3><p class="meta">{h(build["runtime"])}{requirement}</p>{notes.get(release["id"], "")}{porter_guide(project,release)}{lamp_guide(project,release)}{passageways_guide(project,release)}</div>
<a class="button" aria-label="Download Complete for {h(title)}, {status.lower()} file #{release["id"]}" href="{url(release["downloadUrl"])}">Download Complete</a>
<details><summary>File details</summary><p>{h(release["filename"])}</p>{release_check(release)}<a href="{url(release["pageUrl"])}">Changelog on CurseForge</a></details></li>''')
    selector = options("game","Minecraft version",sorted({b["game"] for b in builds},key=natural,reverse=True),"All versions")
    selector += options("loader","Mod loader",sorted({b["loader"] for b in builds}),"All loaders")
    form = f'<form class="tools" data-filters data-project-labels="{project_labels([project])}" hidden>{selector}<button type="reset" class="reset">Clear</button></form>'
    body = f'''<p class="crumbs"><a href="/#projects">Downloads</a> / <a href="{local_route(project)}">Grand Workshop</a></p>
<header class="project-head">{cover(project,True)}<div><h1>Grand Workshop Complete</h1>
<p class="intro">Complete includes Core and all {len(modules)} collections. Leave out separate Core and collection JARs. Joining a server? Match its file number.</p>{WORKSHOP_CHOICE["SAVE"]}
<a class="text-link" data-complete-history="{h(pairs)}" href="{local_route(project)}?edition=Complete&amp;role=Primary#files">Search all {len(history)} Complete JARs by name or file ID, including {len(history) - len(builds)} older files outside this list</a></div></header>
<section class="library"><div class="section-heading"><h2>Complete downloads</h2><p class="total" data-count="file" role="status">{file_count(len(choices))}</p></div>
{form}<p class="empty" data-empty hidden>No Complete build matches this version and loader.</p><ul class="files">{"".join(choices)}</ul></section>
<section class="bundles"><h2>Inside every build</h2><ul>{collection_guides(modules)}</ul></section>'''
    return page("Grand Workshop Complete downloads","Download all 19 Grand Workshop collections for your Minecraft version and mod loader.","/collections/",body, preview=cover_preview(project), extra_head=script)


def main():
    catalog = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8-sig"))
    projects = sorted((p for p in catalog["projects"] if p["files"]),
                      key=lambda p: (ORDER.index(p["id"]) if p["id"] in ORDER else len(ORDER),p["name"].casefold()))
    names = {p["id"]:p for p in projects}
    file_index = {f["id"]: (p, f) for p in projects for f in p["files"]}
    guides = runpy.run_path(str(ROOT / "tools/guide_links.py"))["build"](
        projects, catalog["bundledCollections"], json.loads((ROOT / "tools/workshop-pairs.json").read_bytes()))
    release_lookup(file_index, guides)
    runpy.run_path(str(ROOT / "tools/horizon.py"))["build"](names[1821831], globals())
    connect_server_artwork(file_index)
    plan = runpy.run_path(str(ROOT / "tools/installer.py"))["build"](projects, globals())
    # cinder_notes in installer.py has already checked the complete ID, digest and advice set.
    for number, (reward, _) in plan["cinder"].items():
        owner, file = file_index[int(number)]
        if owner["id"] != 1762839 or file["role"] != "Primary":
            raise ValueError(f"Expected a playable Cinder Tyrant file for #{number}")
        file["heartReward"] = reward
        if number in plan["ashes"]:
            file["ashesFix"] = plan["ashes"][number]
    checklists = file_checklists(plan)
    requirements = release_requirements(plan, file_index)
    notes = release_notes(plan, file_index)
    for number, line in WORKSHOP_CHOICE["notes"](plan, file_index).items():
        notes[number] = notes.get(number, "") + line
    for number, line in runpy.run_path(str(ROOT / "tools/pieces.py"))["build"](plan, file_index, globals()).items():
        notes[number] = notes.get(number, "") + line
    for helper in ("pair.py", "dodge.py", "hunt.py", "ideas.py", "quarry.py", "cargo.py", "hotbars.py", "fletching.py", "launch.py", "upgrade_links.py"):
        for number, line in runpy.run_path(str(ROOT / "tools" / helper))["build"](plan, file_index, globals()).items():
            notes[number] = notes.get(number, "") + line
    for number, line in hearth_guides(plan, file_index):
        notes[number] = notes.get(number, "") + line
    for number, line in cultivation_guides(plan, file_index):
        notes[number] = notes.get(number, "") + line
    for number, line in item_notes(file_index).items():
        notes[number] = notes.get(number, "") + line
    runtimes = file_runtimes(plan)
    bundles = catalog["bundledCollections"]
    for item in bundles:
        if not any(f["id"] == item["fileId"] and f.get("edition") == "Complete" and f["downloadUrl"] == item["downloadUrl"]
                   for f in names[item["parentProjectId"]]["files"]):
            raise ValueError(f'Unverified containing release for {item["name"]}')
    if len(names) != len(projects) or len({p["slug"] for p in projects}) != len(projects):
        raise ValueError("Duplicate project")
    workshop = json.loads((ROOT / "tools/collection-builds.json").read_bytes())
    collection_section = collection_list(bundles[0], workshop, file_index) if bundles else ""
    PICKER_PROJECTS.update(PICKER["choices"](projects, file_index, globals(), plan))
    for p in projects:
        out = ROOT / local_route(p).strip("/")
        out.mkdir(parents=True, exist_ok=True)
        section = collection_section if bundles and p["id"] == bundles[0]["parentProjectId"] else ""
        (out / "index.html").write_text(project_page(p,names,section,file_index,checklists,runtimes,requirements,notes,workshop), encoding="utf-8")
    for folder, plugins in (("resource-packs", False), ("server-plugins", True)):
        (ROOT / folder).mkdir(exist_ok=True)
        (ROOT / folder / "index.html").write_text(download_library(projects,names,file_index,plugins), encoding="utf-8")
    (ROOT / "collections").mkdir(exist_ok=True)
    (ROOT / "collections/index.html").write_text(collection_downloads(names[1700306],workshop,notes), encoding="utf-8")
    (ROOT / "index.html").write_text(homepage(sorted(projects,key=lambda p:p["name"].casefold()),collection_section,workshop), encoding="utf-8")
    runpy.run_path(str(ROOT / "tools/discovery.py"))["build"](projects, globals())
    print(f"Built {len(projects)} project pages and {sum(len(p['files']) for p in projects)} file entries.")


if __name__ == "__main__":
    main()
