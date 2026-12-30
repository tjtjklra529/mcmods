"""Pin every IDEAS comparison and file-specific warning to a published JAR."""
from pathlib import Path
import hashlib,json
ROOT=Path(__file__).resolve().parents[1]
def digest(name):
    return hashlib.sha256((ROOT/name).read_text('utf8').encode()).hexdigest()

def build(plan,index,site):
    if digest('assets/ideas-book.json')!='785554bd1ac07e2332c7efb0dfe3007568f9139442438e0aa89f24ee0400bfaa':
        raise ValueError('Verify the IDEAS recipe index against every primary file.')
    if digest('tools/ideas-meta.json')!='43892f0686167ad76a78f709f61d6258a52135d50c64f161f81c3cc3a21dc95a':
        raise ValueError('Review the IDEAS file notes, icon and label references.')
    book=json.loads((ROOT/'assets/ideas-book.json').read_bytes())
    data=json.loads((ROOT/'tools/ideas-meta.json').read_bytes())
    records={n:f for n,(p,f) in index.items() if p['id']==1699936 and f['role']=='Primary'}
    ids=set(map(str,records))
    if ids!=set(book['files']) or ids!=set(data['files']):
        raise ValueError('Check IDEAS Workshop file coverage.')
    current={x['ideas-workshop'] for x in plan['rows'].values() if 'ideas-workshop' in x}
    refs={v['latest'] for v in data['files'].values()}
    if not current<=refs or len(refs)!=14:
        raise ValueError('Review active guide and installer targets.')
    files=[]
    notes={}
    for n,f in sorted(records.items(),key=lambda entry:(entry[0] in refs,entry[1]['date']),reverse=True):
        advice=data['files'][str(n)]
        game,=f['gameVersions']
        sha=site['RELEASE_DIGESTS'][str(n)]
        if (f['loaders']!=['Fabric'] or sha!=book['files'][str(n)]['sha256'] or
                f['gameVersions']!=records[advice['latest']]['gameVersions'] or
                advice['older']!=(n not in refs) or advice['snapshot']!=(game=='26.3 Snapshot 6')):
            raise ValueError('Review IDEAS file #'+str(n))
        files.append(dict(id=n,game=game,mc='26.3-snapshot' if advice['snapshot'] else game,sha256=sha,
                          channel=f['channel'],name=f['filename'],url=f['pageUrl'],**advice))
        issue=''
        if advice['blocked']:
            issue=(f'<p class="requirements" data-ideas-startup="{n}"><strong>Startup failure</strong> · '
                   'This Snapshot 6 beta fails on the client and server. '
                   '<a href="/projects/ideas-workshop/#file-9858587">Use Beta 4 instead</a>.</p>')
        notes[n]=(issue+f'<p class="requirements"><a data-ideas-recipe="{n}" href="/ideas/?file={n}">'
                  'Find and compare recipes for this file</a></p>')
    if digest('tools/distinct.json')!='6930832e4d855feef445fddba835ac4ad8cdd62a8c840e8807d211793f989581':
        raise ValueError('Verify the optional Distinct Recipes ZIP grids.')
    distinct=json.loads((ROOT/'tools/distinct.json').read_bytes())
    for f in files:
        n=f['id']
        pack=records[n].get('optionalDistinctId')
        if f['blocked']:
            assert not pack
            continue
        addon=plan['dataPacks'][pack]
        assert n in addon['companions'] and f['game'] in addon['games']
        f.update(distinctGuide=addon['distinctRoutes'][str(n)],distinctPack=pack)
    data['distinct']=distinct
    if digest('tools/painted.json')!='3e1a727bd76f858ff02a46c18bf8efd460c2a88caabd2fc98410c1c5a0d98051':
        raise ValueError('Verify the optional Painted Copper recipe grids.')
    painted=json.loads((ROOT/'tools/painted.json').read_bytes())
    for f in files:
        n=f['id']
        pack=records[n].get('optionalPaintedId')
        if f['blocked']:
            assert not pack
            continue
        addon=plan['dataPacks'][pack]
        assert n in addon['companions'] and f['game'] in addon['games']
        f.update(paintedGuide=addon['paintedRoutes'][str(n)],paintedPack=pack,paintedURL=addon['url'])
        if repair:=records[n].get('optionalWaterRepairPackId'):
            extra=plan['extras'][repair]
            assert f['older'] and n in extra['companions'] and not f.get('waterPack')
            f.update(waterRepair=repair,waterRepairGuide=extra['waterRepairRoutes'][str(n)],waterRepairURL=extra['url'])
        if icon:=records[n].get('paintedIconsPackId'):
            extra=plan['extras'][icon]
            f.update(paintedIcon=icon,paintedIconGuide=extra['paintedIconRoutes'][str(n)],paintedIconURL=extra['url'])
    data['painted']=painted
    if digest('tools/glazing.json')!='d8420f24207f093e7836d1a225849f45cdf031c18af852e1c8c7534f1a49966b':
        raise ValueError('Verify the optional Glass Turning recipes.')
    data['glazing']=json.loads((ROOT/'tools/glazing.json').read_bytes())
    for f in files:
        n=f['id']
        pack=records[n].get('optionalGlazingId')
        names=records[n].get('glazingNamesPackId')
        if f['blocked'] or n==9858587:
            assert not pack and not names
            continue
        addon=plan['dataPacks'][pack]
        art=plan['extras'][names]
        assert n in addon['companions'] and f['game'] in addon['games'] and n in art['companions']
        assert art['glazingNamesRoutes'][str(n)]==addon['glazingRoutes'][str(n)]
        f.update(glazingGuide=addon['glazingRoutes'][str(n)],glazingPack=pack,glazingURL=addon['url'],
                 glazingNames=names,glazingNamesURL=art['url'])
    data['files']=files
    data['source']='/assets/ideas-book.json?v='+digest('assets/ideas-book.json')[:12]
    body=json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').replace('&','\\u0026')
    html=(ROOT/'tools/ideas.html').read_text('utf8').replace('{{DATA}}',body)
    head=(f'<link rel="stylesheet" href="/assets/ideas.css?v={digest("assets/ideas.css")[:12]}">'
          f'<script defer src="/assets/ideas.js?v={digest("assets/ideas.js")[:12]}"></script>')
    markup=site['page']('Compare IDEAS Workshop recipes',
        'Find recipes by item or ingredient and compare two IDEAS Workshop files. Check each grid, quantity and required mod.',
        '/ideas/',html,extra_head=head)
    out=ROOT/'ideas'
    out.mkdir(exist_ok=True)
    (out/'index.html').write_text(markup,encoding='utf8')
    return notes
