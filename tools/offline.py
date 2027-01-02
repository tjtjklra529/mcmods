"""Build the single-file, read-only offline tools."""
from pathlib import Path
import base64, hashlib, re
ROOT=Path(__file__).resolve().parents[1]

def read(name):
    return (ROOT/name).read_text('utf-8')

def b64(data):
    return base64.b64encode(data).decode('ascii')

def policy(src):
    return "'sha256-"+b64(hashlib.sha256(src.encode()).digest())+"'"

def build_page(site, key, title, description, body, code, ui, sample=None):
    route='/'+key+'/'
    appearance=read('assets/esmp-settings.js')
    # The settings dialog has a separate shadow-root stylesheet. Keep the offline CSP hash-only.
    dialog_style=appearance.split('<style>',1)[1].split('</style>',1)[0]
    font=read('assets/font-override.js')+'\n'+appearance
    if any('</script' in part.lower() for part in (font,ui,code,sample or '')):
        raise ValueError('Unexpected script boundary')
    style='\n'.join(read(path) for path in ('assets/site.css','assets/font-override.css','tools/'+key+'.css','assets/esmp-theme.css'))
    def embed(m):
        return 'url("data:font/woff2;base64,'+b64((ROOT/'assets'/m[1]).read_bytes())+'")'
    style,n=re.subn(r'url\("(fonts/[a-z0-9/.-]+\.woff2)"\)',embed,style)
    if n!=6:
        raise ValueError('Review bundled font licenses.')
    for path in ('dm-sans-OFL.txt','orbitron-OFL.txt','zen/OFL.txt'):
        license_text=read('assets/fonts/'+path).replace('*/','* /')
        style+='\n/*\n'+'\n'.join(line.rstrip() for line in license_text.splitlines())+'\n*/\n'
    csp=("default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; "
         "font-src data:; img-src data:; worker-src blob:; style-src "+policy(style)+' '+policy(dialog_style)+
         "; script-src "+policy(font)+' '+policy(ui))
    guard=('<meta http-equiv="Content-Security-Policy" content="'+csp+'">'
           '<meta name="referrer" content="no-referrer"><link rel="icon" href="data:,">')
    worker='worker'
    body+='<script type="text/plain" id="'+worker+'">'+code+'</script>'
    if sample is not None:
        body+='<script type="application/json" id="example-data">'+sample+'</script>'
    body+='<script>'+ui+'</script>'
    page=site['page'](title,description,route,body)
    start=page.index('<link rel="stylesheet"')
    page=page[:start]+'<style>'+style+'</style><script>'+font+'</script>'+page[page.index('</head>'):]
    page=page.replace('<meta charset="utf-8">','<meta charset="utf-8">'+guard)
    page=page.replace('href="/','href="'+site['SITE']+'/')
    dest=ROOT/route.strip('/')
    dest.mkdir(exist_ok=True)
    (dest/'index.html').write_bytes((page+'\n').encode())
    return {}
