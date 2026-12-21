"""Link the hunt planner to reviewed Cinder Tyrant releases only."""
from pathlib import Path
import hashlib, json, re
ROOT=Path(__file__).resolve().parents[1]
# Include the exact file identity, binary digest and platform labels in each pin.
PINS={1762839:'4585caa010cfd354ba3ea5f9534c7921f350cf0b2324b526d8a3ef0172002e30',
      1823067:'7fe915df068004b11d6c6c1ebabf9e6dac4396714ef082d0ed3dbb643ae3456d'}

def digest(name):
    return hashlib.sha256((ROOT/name).read_text('utf8').encode()).hexdigest()[:12]

def build(plan,index,site):
    mods=json.loads((ROOT/'tools/cinder.json').read_bytes())
    plugins=json.loads((ROOT/'tools/server-hearts.json').read_bytes())
    records={}
    notes={}
    for project,pin in PINS.items():
        rows=sorted((n,f['filename'],site['RELEASE_DIGESTS'][str(n)],f['gameVersions'],f['loaders'])
                    for n,(p,f) in index.items() if p['id']==project and f['role']=='Primary')
        if hashlib.sha256(json.dumps(rows,separators=(',',':')).encode()).hexdigest()!=pin:
            raise ValueError('Recheck Cinder Tyrant summon costs and loot for project '+str(project))
        for n,_,digest_hex,games,loaders in reversed(rows):
            f=index[n][1]
            if project==1823067:
                if plugins[str(n)]['sha256']!=digest_hex: raise ValueError(n)
                reward='server'
            else:
                reward=mods[str(n)][0]
            m=re.match(r'Cinder Tyrant (?:Server (?:Edition )?)?(\d+\.\d+\.\d+)(?=\s|$)',f['name'])
            if not m or reward not in ('server','ingot','apple','enchanted','equip'): raise ValueError(n)
            records[str(n)]=dict(rule=reward,games=games,loaders=loaders,version=m[1],download=f['downloadUrl'])
            notes[n]=(f'<p class="requirements"><a data-hunt="{n}" href="/hunt/?file={n}">'
                      'Plan Sigils and group rewards</a></p>')
    data=json.dumps(records,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').replace('&','\\u0026')
    html=(ROOT/'tools/hunt.html').read_text('utf8').replace('{{FILES}}',data)
    head=(f'<link rel="stylesheet" href="/assets/hunt.css?v={digest("assets/hunt.css")}">'
          f'<script defer src="/assets/hunt-core.js?v={digest("assets/hunt-core.js")}"></script>'
          f'<script defer src="/assets/hunt.js?v={digest("assets/hunt.js")}"></script>')
    markup=site['page']('Plan a Cinder Tyrant hunt',
        'Choose your release, count shared boss drops and split the materials for Cinder Sigils with your group.',
        '/hunt/',html,extra_head=head)
    out=ROOT/'hunt'
    out.mkdir(exist_ok=True)
    (out/'index.html').write_text(markup,encoding='utf8')
    return notes
