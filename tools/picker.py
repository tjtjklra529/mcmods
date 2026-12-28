"""Publish only the same downloads used by the catalog cards and exact server plans."""
import hashlib
import json
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]


def asset(extension):
    name = "assets/picker." + extension
    rev = hashlib.sha256((ROOT / name).read_text(encoding="utf-8").encode()).hexdigest()[:12]
    return "/" + name + "?v=" + rev


def choices(projects, index, env):
    plan = env['SERVER_PLAN']['selections']([f for _, f in index.values()], index, env)
    pairs = {}
    for setup in plan["plans"]:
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
            project["files"][file["id"]] = dict(url=file["downloadUrl"], name=file["filename"],
                channel=file["channel"], needs=any(str(dep.get("relation", "")).lower() in env['REQUIRED_RELATIONS']
                                                   for dep in file.get("dependencies") or []))
        by_url = {f["downloadUrl"]: f for f in p["files"]}
        editions = ("Complete", "Core") if p["id"] == 1700306 else ("",)
        for edition in editions:
            for game, platform, address, _, _ in env['card_downloads'](p, edition):
                file = by_url[address]
                include(file)
                pack = None
                if p["kind"] == "Server plugin":
                    pack = pairs.pop((file["id"], game, platform))
                    include(index[pack][1])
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
    <label class="pick-snap"><input type="checkbox" id="pick-snap"> Include snapshots</label>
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
