"""Build the two-sided file check from the same releases as the install planner."""
from collections import defaultdict
from pathlib import Path
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parents[1]


def provider_sets():
    """Keep the original installer's audited module declarations as a single source."""
    source = (ROOT / 'assets/install.js').read_text('utf8')
    def ids(name):
        match = re.search(r'const ' + name + r' = new Set\(\[([\d,\s]+)\]\)', source)
        if not match:
            raise ValueError(f'Recheck installer module declarations for {name}')
        return {int(n) for n in re.findall(r'\d+', match[1])}
    return ids('earlyApis'), ids('needsFabricApi')


def records(plan, index, site):
    early, direct = provider_sets()
    historical = json.loads((ROOT / 'tools/historical-java.json').read_bytes())
    compiled = site['ARCHIVE_TARGETS']
    ideas = json.loads((ROOT / 'tools/ideas-meta.json').read_bytes())['files']
    limits = plan['runtime']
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
            if number in client:
                role = 'Player mod'
            if project['id'] == 1700306:
                info['edition'] = release.get('edition') or 'Original'
            if str(number) in plan['workshopPairs']:
                info['cores'] = plan['workshopPairs'][str(number)]
        if role == 'Optional client HUD':
            hud = plan['serverFiles']['items'][str(number)]
            pins = plan['hudLibraries'].get(str(number), {})
            if hud['type'] != 'hud' or (hud['loader'] == 'Fabric' and set(pins) != set(hud['games'])):
                raise ValueError(f'Recheck HUD targets and libraries for {number}')
            info['targets'] = [game + '|' + hud['loader'] for game in hud['games']]
            requirements = pins.values()
        if role in ('Mod', 'Player mod', 'Optional client HUD'):
            key = str(number)
            if key not in limits['mods']:
                # The export table describes the exact older release or HUD.
                # Do not silently substitute the newest file's Java or loader.
                java = historical.get(key) or compiled.get(key, {}).get('java')
                if java is None:
                    tag, = release['java']
                    java = int(re.fullmatch(r'Java (\d+)', tag)[1])
                floor, end = plan['exportLoaders'][key]
                if key in compiled:
                    entry = compiled[key]
                    if (entry['sha256'] != info['sha'] or entry['loader'] != floor
                            or entry.get('below') != end):
                        raise ValueError(f'Check archive bounds for {number}')
                limits['mods'][key] = [java, floor, end]
            if ideas.get(key, {}).get('blocked'):
                fix = ideas[key]['latest']
                if (fix != 9858587 or index[fix][0]['id'] != project['id']
                        or index[fix][1]['gameVersions'] != release['gameVersions']):
                    raise ValueError(f'Recheck Snapshot 6 fix for {number}')
                info['startupFix'] = fix
            info['pins'] = sorted({n for n in requirements if str(n) in plan['libraries']})
            info['libraries'] = sorted({plan['libraries'][str(n)]['project'] for n in info['pins']})
            if str(number) in plan['apiRules']:
                info['rule'] = plan['apiRules'][str(number)]
            if number in direct:
                info['fabricApi'] = True
            # Only current mod combinations have been checked with a shared API.
            if str(number) in plan['builds'] and 306612 in info['libraries']:
                shared = {t: plan['shared'][t] for t in info['targets'] if t in plan['shared']}
                if shared:
                    info['shared'] = shared
        files[number] = dict(info, role=role)
    for value, lib in plan['libraries'].items():
        size, digest = plan['pins'][value]
        assert int(value) not in files
        files[int(value)] = dict(size=size, sha=digest, project=lib['project'], name=lib['name'],
                                 url=lib['details'], role='Library')
        if value in plan['libraryGames']:
            files[int(value)]['games'] = plan['libraryGames'][value]
        if int(value) in early:
            files[int(value)]['early'] = True
    assert len({f['sha'] for f in files.values()}) == len(files)
    if set(limits['mods']) != {str(n) for n, f in files.items() if 'targets' in f}:
        raise ValueError('Missing or unexpected runtime targets')
    return dict(files=files, runtime=limits, families={'306612': 'Fabric API', '634179': 'Quilted Fabric API',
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
    data["inventory"] = dict(shulker=plan["shulkerAdvice"],upgrade=plan["carryUpgrade"],
                             items=[entry for entry in plan["itemAdvice"] if entry["project"] in (1699936,1720494)])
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
