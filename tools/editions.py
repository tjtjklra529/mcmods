"""Connect the full mod, server plugin and optional pack using only their published records."""
from pathlib import Path
from urllib.parse import urlparse
import hashlib,json
from html import escape

FAMILIES = (
    (1762839, 1823067),
    (1821928, 1822031),
    (1821831, 1822067, 1822077),
)
LABELS = {'Mod': 'Full mod', 'Server plugin': 'Server plugin', 'Resource pack': 'Server resource pack'}
HINTS = {
    1762839: 'Install in mods/ for singleplayer. In multiplayer, use the same mod on the server and each client.',
    1823067: 'Put the JAR in plugins/ on the server. Players can join with a vanilla client.',
    1821928: 'Put the JAR in mods/ for the modded bushes, ironwork and Salty Marsh.',
    1822031: 'Put the JAR in plugins/ for server-side bushes, salt and traps.',
    1821831: 'Put the Survival Tools JAR in mods/ for your Minecraft loader.',
    1822067: 'Put the Server Tools JAR in plugins/ to add the tools and recipes.',
    1822077: 'Keep the ZIP intact in resourcepacks/ for the optional artwork and sounds.',
}
ICONS = {
    'Mod': '<path d="M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5"/>',
    'Server plugin': '<rect x="3" y="3" width="18" height="8" rx="1"/><rect x="3" y="13" width="18" height="8" rx="1"/><path d="M7 7h1m-1 10h1m5-10h4m-4 10h4"/>',
    'Resource pack': '<path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
}
def panel(project, names, context):
    family = next((ids for ids in FAMILIES if project['id'] in ids), None)
    if not family:
        return '', ''
    root = Path(__file__).resolve().parents[1]
    revision = hashlib.sha256((root/'assets/editions.css').read_text(encoding='utf-8').encode()).hexdigest()[:12]
    items, targets = [], []
    for project_id in family:
        other = names[project_id]
        base = context['local_route'](other)
        kind = other['kind']
        here = project_id == project['id']
        if not base.startswith('/projects/') or not base.endswith('/'):
            raise ValueError(f'Unexpected edition route {base}')
        if here:
            attrs = 'aria-current="page" href="#files"'
            action = 'On this page'
        else:
            attrs = f'data-edition-target="{len(targets)}" href="{escape(base)}#files"'
            action = 'See files'
            by_game = {}
            files = {}
            for f in other['files']:
                files[f['id']] = [f['filename'].lower(), f['gameVersions']]
                if f['role'] != 'Primary':
                    continue
                # A plugin may support different engines on each patch. Pack links
                # are joined to their publishers by connect_server_artwork first.
                for game in f['gameVersions']:
                    by_game.setdefault(game, set())
                for game, loader in context['download_filter_pairs'](f):
                    if game not in f['gameVersions']:
                        raise ValueError(f'Wrong companion version for {f["id"]}')
                    by_game[game].add(loader)
            if not by_game:
                raise ValueError('Missing primary edition '+base)
            targets.append(dict(path=base, source=urlparse(other['projectUrl']).path, mod=kind=='Mod',
                primary=any(f['role']!='Primary' for f in other['files']),
                versions={k:sorted(v) for k,v in by_game.items()}, files=files))
        icon = f'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">{ICONS[kind]}</svg>'
        items.append(f'<a {attrs}>{icon}<span class="edition-copy"><strong>{LABELS[kind]}</strong>'
                     f'<span>{escape(HINTS[project_id])}</span><span class="edition-action">{action}</span></span></a>')
    data = json.dumps(targets, ensure_ascii=False, separators=(',',':')).replace('<',r'\u003c')
    note = ''
    if project['id']==1823067:
        note = '<p class="edition-note">Joining a Server Edition world? The optional HUD counts equipped Hearts. Use your normal health bar for damage and healing. Leave the full boss mod out of that client profile.</p>'
    elif project['id']==1822077:
        note = '<p class="edition-note">The pack changes how items look and sound. The server needs Server Tools for the items to work.</p>'
    return ('<nav class="edition-paths" aria-label="Choose your setup">'+''.join(items)+'</nav>'+note+
            '<script type="application/json" id="edition-links">'+data+'</script>',
            f'<link rel="stylesheet" href="/assets/editions.css?v={revision}">')
