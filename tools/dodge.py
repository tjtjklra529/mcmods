"""Link the timed drill to reviewed Cinder Tyrant releases only."""
from pathlib import Path
import hashlib, json
ROOT=Path(__file__).resolve().parents[1]
# Include the exact file identity, binary digest and platform labels in each pin.
PINS={1762839:'4585caa010cfd354ba3ea5f9534c7921f350cf0b2324b526d8a3ef0172002e30',
      1823067:'7fe915df068004b11d6c6c1ebabf9e6dac4396714ef082d0ed3dbb643ae3456d'}

def digest(name):
    return hashlib.sha256((ROOT/name).read_text('utf8').encode()).hexdigest()[:12]

def build(plan,index,site):
    records={}
    notes={}
    for project,pin in PINS.items():
        rows=sorted((n,f['filename'],site['RELEASE_DIGESTS'][str(n)],f['gameVersions'],f['loaders'])
                    for n,(p,f) in index.items() if p['id']==project and f['role']=='Primary')
        if hashlib.sha256(json.dumps(rows,separators=(',',':')).encode()).hexdigest()!=pin:
            raise ValueError('Recheck Cinder Tyrant attack rules for project '+str(project))
        for n,_,_,games,loaders in rows:
            rule='server' if project==1823067 else plan['cinder'][str(n)][0]
            records[str(n)]=[int(project==1823067),games,loaders,rule]
            notes[n]=(f'<p class="requirements"><a data-dodge="{n}" href="/dodge/?file={n}">'
                      'Practice dodging all three attacks</a></p>')
    data=json.dumps(records,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').replace('&','\\u0026')
    html=(ROOT/'tools/dodge.html').read_text('utf8').replace('{{FILES}}',data)
    head=(f'<link rel="stylesheet" href="/assets/dodge.css?v={digest("assets/dodge.css")}">'
          f'<script defer src="/assets/hunt-core.js?v={digest("assets/hunt-core.js")}"></script>'
          f'<script defer src="/assets/dodge-math.js?v={digest("assets/dodge-math.js")}"></script>'
          f'<script defer src="/assets/dodge.js?v={digest("assets/dodge.js")}"></script>')
    markup=site['page']('Cinder Tyrant dodge practice',
        'Time a jump, escape the circles and find the gaps between lanes. Slow down each attack and replay your steps.',
        '/dodge/',html,extra_head=head)
    out=ROOT/'dodge'
    out.mkdir(exist_ok=True)
    (out/'index.html').write_text(markup,encoding='utf8')
    return notes
