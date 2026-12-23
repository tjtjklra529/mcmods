"""Build the log helper from the same public selections used by both installers."""
import hashlib, json, runpy
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
offline=runpy.run_path(str(ROOT/'tools/offline.py'))
read=offline['read']

def library_data(plan, hud):
    """Match reviewed direct dependency IDs to the current plan's exact library files."""
    raw=(ROOT/'tools/launch-libraries.json').read_bytes()
    if hashlib.sha256(raw).hexdigest()!='9f13bfd4934e0922ad74358005078b39423808807a32827da4fb2d0a2cfa7d8e':
        raise ValueError('Recheck the direct requirements against the current published JARs.')
    direct=json.loads(raw)
    providers={'fabric-api':306612,'fabric':306612,'legacy-fabric-api':400281,
               'quilted_fabric_api':634179,'quilt_base':634179,'mo_glass':353426}
    slugs={306612:'fabric-api',400281:'legacy-fabric-api',634179:'qsl',353426:'mo-glass'}
    if direct.keys()!=providers.keys():
        raise ValueError('Unknown dependency')
    pins={}
    catalog={}
    def register(number, pair, required, is_hud=False):
        game,loader=pair.split('|')
        if not (loader.endswith('Fabric') or loader=='Quilt'): return
        reviewed={dep for dep,ids in direct.items() if number in ids}
        families=set()
        for lib in required:
            info=plan['libraries'][str(lib)]
            family=info['project']
            url='https://www.curseforge.com/minecraft/mc-mods/'+slugs[family]+'/files/'+str(lib)
            if info['details']!=url or family in families:
                raise ValueError(f'Check library {lib}')
            families.add(family)
            if game not in plan['libraryGames'].get(str(lib),[game]):
                raise ValueError(f'Wrong library patch for {number}')
            rule=plan['apiRules'].get(str(number))
            if rule and family in (306612,634179) and lib not in rule['good']:
                raise ValueError(f'Library rejected by release {number}')
            for dep in sorted(reviewed):
                if providers[dep]!=family: continue
                catalog[lib]=dict(name=info['name'],url=url,project=family)
                pins.setdefault(pair,{}).setdefault(number,{})[dep]=lib
        supplied=set(pins.get(pair,{}).get(number,{}))
        # Collections that only depend on Core inherit its API through the installer.
        if reviewed!=supplied or (required and not reviewed and
                (is_hud or not plan['builds'][str(number)]['core'])):
            raise ValueError(f'Check direct library dependencies for {number}')
    for pair,row in plan['rows'].items():
        for number in row.values():
            register(number,pair,plan['builds'][str(number)]['required'])
    for pair,number in hud.items():
        if pair.endswith('|Fabric'):
            register(number,pair,[plan['hudLibraries'][str(number)][pair.split('|')[0]]],True)
    for dep,ids in direct.items():
        actual={n for r in pins.values() for n,p in r.items() if dep in p}
        if sorted(actual)!=ids: raise ValueError('Recheck the file list for '+dep)
    for pair,lib in plan['shared'].items():
        if catalog[lib]['project']!=306612 or pair not in pins:
            raise ValueError('Check the shared API for '+pair)
        for number,releases in pins[pair].items():
            rule=plan['apiRules'].get(str(number))
            if rule and 'fabric-api' in releases and lib not in rule['good']:
                # Heedless has two targets. The installer's shared 0.162.0 file clears
                # its >=0.160.5 minimum on Fabric. Leave the separate Quilt pin alone.
                if (pair,number,rule['requires'],lib)!=('26.3|Fabric',9751439,'>=0.160.5',9078180) or any(
                        lib in rule[group] for group in ('bad','wrongLoader','wrongProvider')):
                    raise ValueError(f'Check the shared API for {number}')
    return dict(pins=pins,libraries=catalog,shared=plan['shared'])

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
    data=dict(keys=keys,projects=projects,picks=picks,plugins=packs,hud=hud,**library_data(plan,hud))
    sample=json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
    ui=read('tools/launch-advice.js')+'\n'+read('tools/launch-ui.js')
    return offline['build_page'](site,'launch','Minecraft launch help',
        'Check a log or crash report locally for missing mods, duplicate collections and failed starts. Find the matching Pixistone files.',
        read('tools/launch.html'),read('tools/launch-scan.js'),ui,sample)
