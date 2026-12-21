"""Build the single-file, read-only Carry & Quarry upgrade checklist."""
from pathlib import Path
import base64, hashlib, re
ROOT=Path(__file__).resolve().parents[1]
ROUTE='/cargo/'

def read(name):
    return (ROOT/name).read_text('utf-8')

def b64(data):
    return base64.b64encode(data).decode('ascii')

def policy(src):
    return "'sha256-"+b64(hashlib.sha256(src.encode()).digest())+"'"

def build(plan, index, site):
    supported={'1.19.2','1.20.1','1.20.3','1.20.4'}
    files={n for n,(p,f) in index.items() if p['id']==1720494 and f['role']=='Primary' and
           set(f['gameVersions']) & supported}
    if files!={9237428,9237500,9237631,9306071,9860852,9860923,9966492,9973248,9981839,9981852}:
        raise ValueError('Check the legacy Carry & Quarry storage layouts.')
    sample=read('tools/cargo-sample.json')
    if hashlib.sha256(sample.encode()).hexdigest()!='6143e527684f653ad76054bd341018aa7f1333a20eb06df30c5c547be9f612a8':
        raise ValueError('Use only the four synthetic example records.')
    code=read('tools/cargo-nbt.js')+'\n'+read('tools/cargo-scan.js')+"""
self.onmessage=async({data})=>{
  let last=0;
  try {
    const report=await CarryScan.scan(data,(i,n,t)=>{
      if (Date.now()-last<125) return;
      last=Date.now();
      postMessage({progress:[i,n,t]});
    },CarryNBT.readFile);
    postMessage({report});
  } catch (e) {
    postMessage({error:e.message || 'Check interrupted. Verify the copy in the old game.'});
  }
};
"""
    font=read('assets/font-override.js')
    ui=read('tools/cargo-ui.js')
    if any('</script' in part.lower() for part in (code,font,ui,sample)):
        raise ValueError('Unexpected script boundary')
    style='\n'.join(read(path) for path in ('assets/site.css','assets/font-override.css','tools/cargo.css'))
    def embed(m):
        return 'url("data:font/woff2;base64,'+b64((ROOT/'assets'/m[1]).read_bytes())+'")'
    style,n=re.subn(r'url\("(fonts/[a-z0-9/.-]+\.woff2)"\)',embed,style)
    if n!=6:
        raise ValueError('Review bundled font licenses.')
    for path in ('dm-sans-OFL.txt','orbitron-OFL.txt','zen/OFL.txt'):
        license_text=read('assets/fonts/'+path).replace('*/','* /')
        style+='\n/*\n'+'\n'.join(line.rstrip() for line in license_text.splitlines())+'\n*/\n'
    csp=("default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; "
         "font-src data:; img-src data:; worker-src blob:; style-src "+policy(style)+
         "; script-src "+policy(font)+' '+policy(ui))
    guard=('<meta http-equiv="Content-Security-Policy" content="'+csp+'">'
           '<meta name="referrer" content="no-referrer"><link rel="icon" href="data:,">')
    body=read('tools/cargo.html')+'<script type="text/plain" id="worker">'+code+'</script>'
    body+='<script type="application/json" id="example-data">'+sample+'</script><script>'+ui+'</script>'
    page=site['page']('Find your cargo · Carry & Quarry',
        'Find bindles, boat holds and sails in a local backup before upgrading a Java world to Minecraft 1.20.5 or later.', ROUTE,body)
    start=page.index('<link rel="stylesheet"')
    page=page[:start]+'<style>'+style+'</style><script>'+font+'</script>'+page[page.index('</head>'):]
    page=page.replace('<meta charset="utf-8">','<meta charset="utf-8">'+guard)
    page=page.replace('href="/','href="'+site['SITE']+'/')
    dest=ROOT/ROUTE.strip('/')
    dest.mkdir(exist_ok=True)
    (dest/'index.html').write_bytes((page+'\n').encode())
    return {}
