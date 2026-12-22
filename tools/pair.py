"""Build the two-sided file check from the same releases as the install planner."""
from collections import defaultdict
from pathlib import Path
import hashlib
import json

ROOT = Path(__file__).resolve().parents[1]


def records(plan, index, site):
    targets = defaultdict(list)
    for pair, row in plan['rows'].items():
        for number in row.values():
            targets[number].append(pair)
    for value, history in plan['history'].items():
        targets[int(value)] = history['pairs']
    client = set(plan['clientOnly'])
    files = {}
    for number, (project, release) in sorted(index.items()):
        role = release['role']
        if role == 'Primary':
            role = project['kind']
        info = dict(size=release['bytes'], sha=site['RELEASE_DIGESTS'][str(number)],
                    project=project['id'], name=project['name'], file=release['filename'],
                    url=f"/projects/{project['slug']}/#file-{number}")
        if role == 'Mod':
            if not targets[number]:
                raise ValueError(f'No planner targets for {number}')
            info['targets'] = sorted(set(targets[number]))
            requirements = (plan['builds'][str(number)]['required'] if str(number) in plan['builds']
                            else plan['historicalRequirements'][str(number)])
            info['libraries'] = sorted({plan['libraries'][str(n)]['project'] for n in requirements
                                        if str(n) in plan['libraries']})
            if number in client:
                role = 'Player mod'
            if project['id'] == 1700306:
                info['edition'] = release.get('edition') or 'Original'
            if str(number) in plan['workshopPairs']:
                info['cores'] = plan['workshopPairs'][str(number)]
        files[number] = dict(info, role=role)
    for value, lib in plan['libraries'].items():
        size, digest = plan['pins'][value]
        assert int(value) not in files
        files[int(value)] = dict(size=size, sha=digest, project=lib['project'], name=lib['name'],
                                 url=lib['details'], role='Library')
    assert len({f['sha'] for f in files.values()}) == len(files)
    return dict(files=files, families={'306612': 'Fabric API', '634179': 'Quilted Fabric API',
                '400281': 'Legacy Fabric API', '353426': 'Mo Glass'})


def build(plan, index, site):
    data = records(json.loads(json.dumps(plan)), index, site)
    packs = json.loads((ROOT / "tools/atelier-pins.json").read_text("utf8"))
    byid = data["files"]
    clients = {key for key, f in byid.items() if f["project"] == 1700495 and f["role"] == "Modpack"}
    servers = {key for key, f in byid.items() if f["project"] == 1700495 and f["role"] == "Server pack"}
    assert len(packs) == len(clients) and {r["client"] for r in packs} == clients
    assert {r["server"] for r in packs if r["server"]} == servers
    assert len({r["complete"] for r in packs}) == len(packs)
    for p in packs:
        release = byid[p["complete"]]
        assert release["edition"] == "Complete" and p["game"] + "|" + p["loader"] in release["targets"]
        assert bool(p["api"]) == (306612 in release["libraries"])
        if p["api"]:
            assert byid[p["api"]]["project"] == 306612 and byid[p["api"]]["role"] == "Library"
        assert p["loaderVersion"] and p["loader"] in {"Fabric", "Forge", "NeoForge"}
    data["atelier"] = packs
    encoded = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('&', '\\u0026')
    html = (ROOT / 'tools/pair.html').read_text('utf8').replace('{{DATA}}', encoded)

    def asset(name):
        digest = hashlib.sha256((ROOT / 'assets' / name).read_text('utf8').encode()).hexdigest()[:12]
        return f'/assets/{name}?v={digest}'

    head = (f'<link rel="stylesheet" href="{asset("pair.css")}">'
            f'<script defer src="{asset("pair-core.js")}"></script>'
            f'<script defer src="{asset("pair.js")}"></script>')
    markup = site['page']('Compare player and server mods',
        'Find missing mods, different releases and duplicate files before you join a Minecraft server. Files stay in your browser.',
        '/pair/', html, extra_head=head)
    out = ROOT / 'pair'
    out.mkdir(exist_ok=True)
    (out / 'index.html').write_text(markup, encoding='utf8')
    return {}
