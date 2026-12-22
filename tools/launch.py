"""Build the log helper from the same public selections used by both installers."""
import hashlib, json, runpy
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
offline=runpy.run_path(str(ROOT/'tools/offline.py'))
read=offline['read']

def build(plan,index,site):
    raw=(ROOT/'tools/launch-mods.json').read_bytes()
    if hashlib.sha256(raw).hexdigest()!='730ded650c77a6f84b47f62d890ad32a923c709f9e894c05713e5b4a490d1986':
        raise ValueError('Review the package and mod ID evidence.')
    keys=json.loads(raw)
    # Use the same key types as the installer's browser data.
    plan=json.loads(json.dumps(plan))
    seen=set().union(*(set(mapping.values()) for mapping in keys.values()))
    projects={p['id']:{'name':p['name'],'slug':p['slug']} for p,f in index.values() if p['id'] in seen}
    if set(projects)!=seen: raise ValueError('Unexpected public project')
    picks={}
    for pair,row in plan['rows'].items():
        choices={}
        for name,value in row.items():
            n=str(value)
            pid=plan['ownerByFile'][n]
            project,file=index[value]
            if pid!=project['id'] or pid not in projects or file['role']!='Primary':
                raise ValueError('Unexpected mod setup')
            k=str(pid)
            if pid==1700306:
                k+='-'+file['edition'].lower()
            if k in choices: raise ValueError('Ambiguous mod')
            choice={'key':name,'file':value}
            core=plan['builds'][n]['core']
            if core:
                core=row.get('grand-workshop-core')
                if core not in plan['workshopPairs'][n]:
                    raise ValueError('Review Workshop Core pairing')
                choice['core']=core
            if value in plan['clientOnly']:choice['client']=True
            if 8175062 in plan['builds'][n]['required']:choice['legacyApi']=True
            choices[k]=choice
        picks[pair]=choices
    packs={}
    for row in plan['serverFiles']['routes']:
        pair=row['game']+'|'+row['server']
        choices=packs.setdefault(pair,{})
        for jar,pack in row['files'].values():
            p,f=index[jar]
            if p['id'] not in keys['plugins'].values() or p['kind']!='Server plugin':
                raise ValueError('Review plugin release')
            choices[str(p['id'])]=jar
    hud={}
    for item in plan['serverFiles']['items'].values():
        if item['type']=='hud' and not item['historical']:
            for game in item['games']:
                pair=game+'|'+item['loader']
                if pair in hud: raise ValueError('Review overlapping HUD releases')
                hud[pair]=item['id']
    pairs=set(picks)|set(packs)|set(hud)
    keys['games']=sorted({pair.split('|')[0] for pair in pairs})
    keys['loaders']=sorted({pair.split('|')[1] for pair in pairs})
    data=dict(keys=keys,projects=projects,picks=picks,plugins=packs,hud=hud)
    sample=json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
    ui=read('tools/launch-advice.js')+'\n'+read('tools/launch-ui.js')
    return offline['build_page'](site,'launch','Minecraft launch help',
        'Check a log or crash report locally for missing mods, duplicate collections and failed starts. Find the matching Pixistone files.',
        read('tools/launch.html'),read('tools/launch-scan.js'),ui,sample)
