"""Generate the client-side mod checklist from the same primary picks as the download cards."""
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
# Each pair of API recommendations was audited against the participating release
# manifests and the referenced API bytecode. Recheck new combinations before adding one.
FABRIC = 306612
WORKSHOP = 1700306
SHARED = {
    "1.20.1": (5383715, 8784061),
    "1.21.1": (6941910, 8786256),
    "26.2": (8351962, 8913446),
    "26.3": (8882089, 9078180),
}
CAPTIONS = {
    "cinder-tyrant": "Summon the boss and collect Cinder Hearts.",
    "carry-quarry": "Bindles, cargo boats and limestone quarries.",
    "grand-workshop-complete": "All 19 collections in one file.",
    "grand-workshop-core": "Worktables and building pieces. Choose individual add-ons below.",
    "grand-workshop-hearthworks": "Compact furnaces, ovens and stoves.",
    "grand-workshop-passageways": "Gates, posts and redstone controls.",
    "grand-workshop-companions": "Build a copper Porter to haul nine stacks.",
    "grand-workshop-cultivation": "Watering cans and seed planters.",
    "grand-workshop-signalworks": "Lights and markers you can switch with redstone.",
    "heedless-horticulture": "Thorny bushes, ironwork and salt.",
    "ideas-workshop": "Metalwork, glass, farming and exploration.",
    "more-ores-more-fun": "Ores, alloys and six adventure add-ons.",
    "praseodymium": "Creative hotbars, zoom and light levels.",
    "useful-stuff-survival-tools": "Mining, archery and storage tools.",
}


def checked(url, file_id, action):
    address = urlparse(url)
    if (address.scheme != "https" or address.netloc != "www.curseforge.com"
            or not re.fullmatch(r"/minecraft/mc-mods/[a-z0-9-]+/" + action + "/" + str(file_id), address.path)
            or address.params or address.query or address.fragment):
        raise ValueError(f"Unexpected CurseForge file URL {url}")
    return url


def manifest(projects, site):
    files = {f["id"]: f for p in projects for f in p["files"]}
    groups, rows, builds, extras, libs = {}, {}, {}, {}, {}
    for p in projects:
        if site["label"](p["kind"]) != "Mod":
            continue
        slug = site["guide_slug"](p)
        for edition in (["Complete", "Core"] if p["id"] == WORKSHOP else [""]):
            key = slug + ("-" + edition.lower() if edition else "")
            name = p["name"] + (" " + edition if edition else "")
            groups[key] = dict(name=name, caption=CAPTIONS[key], art=site["cover_preview"](p)[0],
                               path=site["local_route"](p), guide=p["wikiUrl"])
            if not p["wikiUrl"].startswith("https://wiki.mcmods.esmp.app/mods/"):
                raise ValueError("Unexpected guide host")
            for game, loader, url, _, _ in site["card_downloads"](p, edition or None):
                i = int(url.split("/")[-1])
                f = files[i]
                if not loader or f["role"] != "Primary" or f["downloadUrl"] != checked(url, i, "download"):
                    raise ValueError(f"Check the selected release {i}")
                if any(f.get("runtimeProfile", "").startswith(n) and loader != n for n in ("Legacy Fabric", "Ornithe Fabric")):
                    raise ValueError(f"Wrong historical runtime on {i}")
                pair = rows.setdefault(game + "|" + loader, {})
                if key in pair:
                    raise ValueError(f"Duplicate selection for {key}")
                pair[key] = i
                required = []
                core = None
                for d in f["dependencies"]:
                    if d["relation"] in ("Includes", "Embedded library"):
                        continue
                    if d["relation"] != "Required dependency" or not d.get("fileId"):
                        raise ValueError(f"Review the dependencies on {i}")
                    target = d["fileId"]
                    details = checked(d["fileUrl"], target, "files")
                    if d["projectId"] == WORKSHOP:
                        core = target
                        continue
                    lib = dict(project=d["projectId"], name=d["fileLabel"], details=details,
                               url=checked(details.replace("/files/", "/download/"), target, "download"))
                    if target in libs and libs[target]["url"] != lib["url"]:
                        raise ValueError(f"Library collision on {target}")
                    libs.setdefault(target, lib)
                    required.append(target)
                if bool(core) != (slug.startswith("grand-workshop-") and not edition):
                    raise ValueError(f"Review standalone collections on {i}")
                optional = sorted({v for k, v in f.items() if k.endswith("PackId")})
                for pack in optional:
                    extra = files[pack]
                    if extra["role"] != "Resource pack" or (game, loader) not in map(tuple, site["version_pairs"](extra)):
                        raise ValueError(f"Check the pack version on {i}")
                    extras[pack] = dict(name=extra["name"], url=checked(extra["downloadUrl"], pack, "download"),
                                        details=checked(extra["pageUrl"], pack, "files"))
                hint = []
                if f.get("runtimeProfile", "").startswith(("Legacy Fabric", "Ornithe Fabric")):
                    hint.append(f["runtimeProfile"])
                if f.get("runtimeVersion"):
                    hint.append(f["runtimeVersion"])
                hint.extend(f.get("java") or [])
                if f.get("environments") == ["Client"]:
                    hint.append("Client only")
                if i == 9127858:
                    hint.append("Tagged Server on CurseForge. The mod also allows clients.")
                if f["channel"] != "Release":
                    hint.append(f["channel"])
                builds[i] = dict(url=url, filename=f["filename"], hint=" · ".join(hint),
                                 required=required, optional=optional, core=core)
    rules = {}
    for pair, options in rows.items():
        game, loader = pair.split("|")
        deps = {}
        for file in options.values():
            chosen = builds[file]
            if chosen["core"]:
                current = options["grand-workshop-core"]
                if chosen["core"] != current and not (
                        pair == "1.21.1|Forge" and current == 10018941 and chosen["core"] == 9858219
                        and file in (9971993, 9975843, 9982022)):
                    raise ValueError(f"Check the Core requirement for {file}")
            for dep in chosen["required"]:
                deps.setdefault(libs[dep]["project"], set()).add(dep)
        for project, pins in deps.items():
            if len(pins) <= 1:
                continue
            if (project != FABRIC or loader != "Fabric" or game not in SHARED or set(SHARED[game]) != pins):
                raise ValueError(f"Review conflicting dependencies on {pair}")
            rules[pair] = SHARED[game][1]
    games = sorted({k.split("|")[0] for k in rows}, key=lambda v: ("Snapshot" not in v, site["natural"](v)), reverse=True)
    platforms = sorted({k.split("|")[1] for k in rows})
    return dict(projects=groups, rows=rows, builds=builds, libraries=libs, extras=extras, shared=rules,
                games=games, platforms=platforms)


def add_history(data, projects, site):
    """Recognize archived player JARs without making them download recommendations."""
    raw = (ROOT / "tools/previous-files.json").read_text(encoding="utf-8").encode()
    if hashlib.sha256(raw).hexdigest() != "ba6c903be3a4e055c40142b9c1f2b9f11cb421cb673e1d700023795632a75d8b":
        raise ValueError("Check previous files against public release evidence")
    previous = json.loads(raw)
    known = {}
    primary = {f["id"]: (p, f) for p in projects if site["label"](p["kind"]) == "Mod"
               for f in p["files"] if f["role"] == "Primary"}
    if set(map(int, previous)) != set(primary) - set(data["builds"]):
        raise ValueError("Check the previous releases when changing the primary picks")
    for n, pin in previous.items():
        p, f = primary[int(n)]
        key = site["guide_slug"](p)
        if p["id"] == WORKSHOP:
            # Early development files predate the Core/Complete split.
            key = key + "-" + f["edition"].lower() if f.get("edition") else None
        pairs = ["|".join(v) for v in site["version_pairs"](f)]
        if (not pairs or any(pair not in data["rows"] or
                             (key and key not in data["rows"][pair]) for pair in pairs)
                or not f["filename"].endswith(".jar")):
            raise ValueError(f"Check the edition and supported platforms for {n}")
        if key and any(primary[data["rows"][pair][key]][1]["date"] <= f["date"] for pair in pairs):
            raise ValueError(f"Check release order for {n}")
        known[n] = dict(pin=pin, key=key, pairs=pairs, title=f["name"], path=site["local_route"](p))
    seen = {}
    for n, (size, digest) in (data["pins"] | previous).items():
        if (not 0 < size <= 32 * 1024 * 1024 or not re.fullmatch("[0-9a-f]{64}", digest)
                or (int(n) in primary and size != primary[int(n)][1]["bytes"])):
            raise ValueError(f"Invalid file identity for {n}")
        if digest in seen:
            raise ValueError(f"Ambiguous content for {n} and {seen[digest]}")
        seen[digest] = n
    data["history"] = known


def add_export_ids(data, projects):
    """Match both CurseForge IDs. Never derive a project from a ZIP or JAR name."""
    ids = set(data["builds"]) | set(data["extras"]) | set(map(int, data["history"]))
    owners = {f["id"]: p["id"] for p in projects for f in p["files"] if f["id"] in ids}
    if set(owners) != ids or ids.intersection(data["libraries"]):
        raise ValueError("Check file IDs for exported profiles")
    data["ownerByFile"] = owners
    # Compare the declared file list only. The wiki separately verifies original pack ZIPs.
    pack = next(p for p in projects if p["id"] == 1700495)
    bundles = []
    for f in pack["files"]:
        if f["role"] != "Primary":
            continue
        game, = f["gameVersions"]
        loader, = f["loaders"]
        pair = game + "|" + loader
        runtime = f["runtimeVersion"].split()[-1]
        entries = []
        for dep in f["dependencies"]:
            file_id = dep["fileId"]
            if dep["relation"] != "Includes" or dep["projectId"] != owners.get(
                    file_id, data["libraries"].get(file_id, {}).get("project")):
                raise ValueError("Check Atelier manifest against catalog")
            entries.append(file_id)
        if not entries or pair not in data["rows"]:
            raise ValueError("Unexpected Atelier client setup")
        bundles.append(dict(id=f["id"], pair=pair, loaderId=loader.lower() + "-" + runtime, files=sorted(entries)))
    data["atelier"] = bundles


def build(projects, site):
    data = manifest(projects, site)
    pins = (ROOT / "tools/verified-files.json").read_text(encoding="utf-8").encode()
    if hashlib.sha256(pins).hexdigest() != "48894b9364c21c5bdd760285b04d6e2687334b8af27afc9a649732d28ceb5440":
        raise ValueError("Review updated files and shared libraries before publishing")
    data["pins"] = json.loads(pins)
    if set(map(int, data["pins"])) != set(data["builds"]) | set(data["libraries"]) | set(data["extras"]):
        raise ValueError("Recheck the file hashes")
    add_history(data, projects, site)
    add_export_ids(data, projects)
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace("&", "\\u0026")
    body = (ROOT / "tools/installer.html").read_text(encoding="utf-8").replace("{{DATA}}", encoded)
    summary = "Choose Minecraft mods for one version and loader. Find their required libraries and download each file from CurseForge."
    html = site["page"]("Mod install planner", summary, "/install/", body)
    def asset(name):
        digest = hashlib.sha256((ROOT / "assets" / name).read_text(encoding="utf-8").encode()).hexdigest()[:12]
        return "/assets/" + name + "?v=" + digest
    html = html.replace(f'<script defer src="/assets/filter.js?v={site["FILTER_REVISION"]}"></script>',
                        f'<link rel="stylesheet" href="{asset("install.css")}"><script defer src="{asset("profile-archive.js")}"></script><script defer src="{asset("install.js")}"></script>')
    if '/assets/filter.js' in html or '/assets/install.js?' not in html:
        raise ValueError("Check the generated planner scripts")
    out = ROOT / "install"
    out.mkdir(exist_ok=True)
    (out / "index.html").write_text(html, encoding="utf-8")
    return data
