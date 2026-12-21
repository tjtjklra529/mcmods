"""Build the piece chooser from published Complete editions only."""
from pathlib import Path
import hashlib
import json

ROOT = Path(__file__).resolve().parents[1]
ROUTE = '/workshop/'

def revision(path):
    return hashlib.sha256(path.read_text(encoding="utf-8").encode()).hexdigest()

def build(plan, index, site):
    path = ROOT / 'tools/pieces.json'
    if revision(path) != '850394ba51f7265db0eabd8bff4d4b135eec7bc901dac925cbdc5a8bb1d24007':
        raise ValueError('Check the Workshop recipes and shape commands against their archives')
    recipes = json.loads(path.read_bytes())
    selection = {row['grand-workshop-complete'] for row in plan['rows'].values() if 'grand-workshop-complete' in row}
    matches = {n for n, (p, f) in index.items() if p['id'] == 1700306 and f['role'] == 'Primary' and f.get('edition') == 'Complete'}
    if matches != set(map(int, recipes['sha256'])) or not selection <= matches:
        raise ValueError('Review the Complete releases in the piece guide')
    files = []
    notes = {}
    for number in sorted(matches, key=lambda n: index[n][1]['date'], reverse=True):
        f = index[number][1]
        if site['RELEASE_DIGESTS'][str(number)] != recipes['sha256'][str(number)]:
            raise ValueError(f'Check the recipes in Complete #{number}')
        game, = f['gameVersions']
        loader, = f['loaders']
        grid = number in recipes['grids']
        paths = {i: f'https://www.curseforge.com/minecraft/mc-mods/grand-workshop/{i}/{number}' for i in ('download', 'files')}
        if paths['download'] != f['downloadUrl'] or paths['files'] != f['pageUrl']:
            raise ValueError(f'Check the Complete links for #{number}')
        files.append(dict(id=number, name=f['filename'], game=game, loader=loader, grid=grid, channel=f['channel'],
                          download=paths['download'], current=number in selection))
        label = 'See the 80 crafting layouts and worktable recipes' if grid else 'Getting the wrong piece? Choose it at a worktable'
        notes[number] = f'<p class="requirements piece-guide"><a href="{ROUTE}?file={number}">{label}</a></p>'
    data = json.dumps(dict(files=files, pieces=recipes['pieces']), separators=(',', ':'), ensure_ascii=False)
    template = (ROOT / 'tools/pieces.html').read_text(encoding='utf-8')
    content = template.replace('{{PIECES}}', data.replace('<', '\\u003c').replace('&', '\\u0026'))
    def asset(name):
        return '/assets/' + name + '?v=' + revision(ROOT / 'assets' / name)[:12]
    tags = (f'<link rel="stylesheet" href="{asset("pieces.css")}">'
            f'<script defer src="{asset("piece-models.js")}"></script>'
            f'<script defer src="{asset("pieces.js")}"></script>')
    html = site['page']('Grand Workshop recipes', 'Choose the exact cabinet, display piece or lamp in Grand Workshop Complete. '
                        'Find the ingredients, shape command and crafting layout for your file.', ROUTE, content, extra_head=tags)
    out = ROOT / ROUTE.strip('/')
    out.mkdir(exist_ok=True)
    (out / 'index.html').write_text(html, encoding='utf-8')
    return notes
