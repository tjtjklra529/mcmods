"""Package the recipe builder with the three reviewed public Survival Tools files."""
from pathlib import Path
import hashlib, html, json, runpy
ROOT=Path(__file__).resolve().parents[1]
offline=runpy.run_path(str(ROOT/'tools/offline.py'))
read=offline['read']
DIGESTS={
    '9740687':'745ffa75fef804fba3cb4e93349753a0d2ee008c73f5d415dea3606fe140dcc5',
    '9740320':'b8dbd4e6fd5147fb090681a4e29d91974a200f5a80e09302f880ed03dcada14a',
    '9738575':'22711ad1545150f8dae8e551bc8c7ddf17126b0c5ae8974e8b0ad8450249611f'
}

def build(plan, index, site):
    text=read('tools/fletching.json')
    pins=json.loads(text)
    digests=json.loads(read('tools/release-digests.json'))
    rows={n:f for n,(p,f) in index.items() if p['id']==1821831 and f['role']=='Primary' and
          '26.1.2' in f['gameVersions']}
    if (hashlib.sha256(text.encode()).hexdigest()!='ac950c098d9ab2bbc82b6d0298f5366530bafc9796afb96eff47575a6a79d5fa'
            or {str(n):digests[str(n)] for n in rows}!=DIGESTS or set(pins['files'].values())!=set(rows)):
        raise ValueError('Review the fletching profiles and loader files.')
    links=[]
    for loader,n in sorted(pins['files'].items()):
        row=rows[n]
        name,=row['loaders']
        if (row['gameVersions']!=['26.1.2'] or name.lower()!=loader or
                row['pageUrl']!='https://www.curseforge.com/minecraft/mc-mods/useful-stuff-tjtjklra529/files/'+str(n)):
            raise ValueError('Check the file links.')
        links.append('<a href="'+html.escape(row['pageUrl'])+'">'+html.escape(name)+'</a>')
    body=read('tools/fletching.html').replace('@@FILES@@',''.join(links))
    script=read('tools/fletching-core.js')+'\n'+read('tools/fletching-ui.js')
    return offline['build_page'](site,'fletching','Fletching table · Useful Stuff',
        'Plan a stack of custom arrows or slingshot ammunition. Choose materials, compare the stats and save the steps for Minecraft 26.1.2.',
        body,'',script,text)
