"""Package a local-only palette viewer for the reviewed Praseodymium releases."""
from pathlib import Path
import json, runpy
ROOT=Path(__file__).resolve().parents[1]
offline=runpy.run_path(str(ROOT/'tools/offline.py'))
read=offline['read']

def build(plan, index, site):
    pins=json.loads(read('tools/hotbars.json'))
    hashes=json.loads(read('tools/release-digests.json'))
    actual={str(n):[f['gameVersions'][0],hashes[str(n)]] for n,(p,f) in index.items()
            if p['id']==1702292 and f['role']=='Primary' and len(f['gameVersions'])==1}
    ids={str(n) for n,(p,f) in index.items() if p['id']==1702292 and f['role']=='Primary'}
    if pins!=actual or set(actual)!=ids:
        raise ValueError('Recheck saved row layouts against the player downloads.')
    games=sorted([row[0] for row in pins.values()],key=lambda v:tuple(map(int,v.split('.'))))
    layouts={
        '1.19.2':'legacy',
        '1.20.1':'legacy',
        '1.20.3':'legacy',
        '1.20.4':'legacy',
        '1.21':'modern',
        '1.21.1':'modern',
        '1.21.4':'modern',
        '1.21.5':'modern',
        '1.21.6':'modern',
        '1.21.11':'modern',
        '26.1':'modern',
        '26.1.2':'modern',
        '26.2':'modern',
        '26.3':'modern',
    }
    if games!=list(layouts): raise ValueError('Recheck Praseodymium saved stack formats.')
    options=''.join(f'<option value="{v}" data-layout="{layouts[v]}">{v}</option>' for v in reversed(games))
    body=read('tools/hotbars.html').replace('@@FORMATS@@',options).replace('@@GAMES@@',', '.join(games[:-1])+' and '+games[-1])
    return offline['build_page'](site,'hotbars','Compare hotbars · Praseodymium',
        'Check saved Creative rows on your own device. Compare a Praseodymium palette and its backup, then save a list of changes.',
        body,read('tools/hotbars-core.js')+'\n'+read('tools/hotbars-worker.js'),read('tools/hotbars-ui.js'))
