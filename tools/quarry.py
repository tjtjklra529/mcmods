"""Build the Carry & Quarry lookup from checked, published JAR resources."""
from pathlib import Path
import hashlib, json
ROOT=Path(__file__).resolve().parents[1]
ROUTE='/quarry/'

def digest(name):
    return hashlib.sha256((ROOT/name).read_text(encoding='utf-8').encode()).hexdigest()

def build(plan, index, site):
    if digest('tools/quarry.json')!='f5c54f473764d09c4775f3d4239de13f7a28eb696bb2a3977a36fa1940d4fa93':
        raise ValueError('Check Carry & Quarry recipes against the release archives.')
    book=json.loads((ROOT/'tools/quarry.json').read_bytes())
    all_files={n:f for n,(p,f)in index.items() if p['id']==1720494 and f['role']=='Primary'}
    current={row['carry-quarry']for row in plan['rows'].values()if 'carry-quarry' in row}
    if set(all_files)!=set(map(int,book['books'])) or not current<=set(all_files):
        raise ValueError('Review the Carry & Quarry release list.')
    notes={}
    files=[]
    for n,f in sorted(all_files.items(),key=lambda pair:(pair[0]in current,pair[1]['date']),reverse=True):
        if site['RELEASE_DIGESTS'][str(n)]!=book['sha256'][str(n)]:
            raise ValueError(f'Check Carry & Quarry #{n}')
        game,=f['gameVersions']
        loader,=f['loaders']
        if f['pageUrl']!='https://www.curseforge.com/minecraft/mc-mods/carry-quarry/files/'+str(n):
            raise ValueError('Unexpected listing for '+str(n))
        install=None
        if n in current:
            if plan['rows'][game+'|'+loader]['carry-quarry']!=n:
                raise ValueError('Check Carry & Quarry platform for '+str(n))
            install='/install/?'+site['urlencode'](dict(game=game,loader=loader,mods='carry-quarry'))+'#downloads'
        # Keep the optional world recipe separate from the published JAR data.
        glass=plan['dataPacks'][f['optionalGlassRefiningId']]
        if glass['title']!='Glass Refining' or n not in glass['companions']:
            raise ValueError(f'Check Glass Refining for #{n}')
        mineral=plan['dataPacks'][f['optionalMineralId']]
        if mineral['title']!='Mineral Packing' or n not in mineral['companions']:
            raise ValueError(f'Check Mineral Packing for #{n}')
        route=glass['glassRoutes'][str(n)]
        files.append(dict(id=n,mineralPack=mineral['url'],mineralGuide=mineral['mineralRoutes'][str(n)],
                          glassPack=glass['url'],glassGuide=route,game=game,loader=loader,channel=f['channel'],current=n in current,
                          name=f['filename'],url=f['pageUrl'],install=install,book=book['books'][str(n)]))
        notes[n]=(f'<p class="requirements"><a data-quarry-book="{n}" href="{ROUTE}?file={n}">'
                  'Find recipes and count materials for this file</a> · '
                  f'<a data-quarry-trip="{n}" href="{ROUTE}trip/?file={n}">Packing list</a></p>')
    document={k:book[k]for k in ('names','sets','icons')}
    document['files']=files

    # Restrict the smelting estimates to the reviewed recipe and release set.
    for recipes in book['sets'].values():
        if recipes.get('amorphous_impurity')!=dict(kind='chance',out='carryandquarry:amorphous_impurity',
                                                 slots=['carryandquarry:glass_shard'],yieldCount=0):
            raise ValueError('Recheck the Glass Shard recipe before enabling estimates.')
        if 'glass_refining' in recipes or any('carryandquarry:amorphous_impurity' in r['slots'] for r in recipes.values()):
            raise ValueError('Review optional Amorphous Impurity crafting before changing its dependencies.')
        for part,block in [('salt','pink_salt_block'),('limestone_powder','limestone')]:
            key=block+'_from_'+part
            loose='carryandquarry:'+part
            packed='carryandquarry:'+block
            if key in recipes or recipes.get(part)!=dict(kind='crafting_shapeless',out=loose,slots=[packed],yieldCount=4):
                raise ValueError('Check Mineral Packing and the mod’s original unpacking recipes.')
            recipes[key]=dict(kind='crafting_shaped',out=packed,slots=[loose,loose,'',loose,loose,'','','',''],
                              yieldCount=1,optional='Mineral Packing')
        ring=['carryandquarry:glass_shard']*9
        ring[4]='carryandquarry:oxidizer_reagent'
        recipes['glass_refining']=dict(kind='crafting_shaped',out='carryandquarry:amorphous_impurity',
                                       slots=ring,yieldCount=1,optional='Glass Refining')
    data=json.dumps(document,separators=(',',':'),ensure_ascii=False)
    odds=(ROOT/'tools/shard-plan.html').read_text(encoding='utf-8')
    extras=(f'<link rel="stylesheet" href="/assets/shard-plan.css?v={digest("assets/shard-plan.css")[:12]}">'
            f'<script defer src="/assets/shard-odds.js?v={digest("assets/shard-odds.js")[:12]}"></script>'
            f'<script defer src="/assets/shard-plan.js?v={digest("assets/shard-plan.js")[:12]}"></script>')
    template=(ROOT/'tools/quarry.html').read_text(encoding='utf-8').replace('{{SHARDS}}',odds)
    content=template.replace('{{BOOK}}',data.replace('<','\\u003c').replace('&','\\u0026'))
    assets=(f'<link rel="stylesheet" href="/assets/quarry.css?v={digest("assets/quarry.css")[:12]}">'
            f'{extras}<script defer src="/assets/quarry.js?v={digest("assets/quarry.js")[:12]}"></script>')
    markup=site['page']('Carry & Quarry recipes','Check the recipe in your Carry & Quarry file. Choose a quantity to see each step, the materials to gather and any leftovers.', ROUTE,content,extra_head=assets)
    dest=ROOT/ROUTE.strip('/')
    dest.mkdir(exist_ok=True)
    (dest/'index.html').write_text(markup,encoding='utf-8')
    path=ROUTE+'trip/'
    trip=(ROOT/'tools/trip.html').read_text(encoding='utf-8').replace('{{SHARDS}}',odds)
    content=trip.replace('{{BOOK}}',data.replace('<','\\u003c').replace('&','\\u0026'))
    assets=(f'<link rel="stylesheet" href="/assets/trip.css?v={digest("assets/trip.css")[:12]}">'
            f'{extras}<script defer src="/assets/trip-core.js?v={digest("assets/trip-core.js")[:12]}"></script>'
            f'<script defer src="/assets/trip.js?v={digest("assets/trip.js")[:12]}"></script>')
    markup=site['page']('Quarry packing list','Combine Carry & Quarry recipes, subtract supplies and share a packing list for your Minecraft file.',path,content,extra_head=assets)
    dest=dest/'trip'
    dest.mkdir(exist_ok=True)
    (dest/'index.html').write_text(markup,encoding='utf-8')
    return notes
