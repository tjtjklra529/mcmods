"""Offline search regression check. Read generated HTML, without running any client code."""
import json,re,struct
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
SITE='https://mcmods.esmp.app'
if not __debug__:raise SystemExit('Run with assertions enabled')
class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags={}
        self.links=[]
        self.title=[]
        self.h1=[]
        self.ld=[]
        self.focus=None
    def handle_starttag(self,tag,pairs):
        d=dict(pairs)
        if tag=='meta':
            k=d.get('property',d.get('name'))
            if k:
                assert k not in self.tags,k
                self.tags[k]=d.get('content')
        if tag=='link' and d.get('rel')=='canonical':
            assert 'canonical' not in self.tags
            self.tags['canonical']=d['href']
        if tag=='a' and 'href' in d:self.links.append(d['href'])
        if tag in ('title','h1'):self.focus=tag
        if tag=='script' and d.get('type')=='application/ld+json':self.focus='ld'
    def handle_endtag(self,tag):
        if tag in ('title','h1','script'):self.focus=None
    def handle_data(self,s):
        if self.focus:getattr(self,self.focus).append(s)
def parse(path):
    p=Page()
    html=(ROOT/path.strip('/')/'index.html').read_text('utf8')
    p.feed(html.split('</head>',1)[0]+'</head>')
    p.close()
    p.links=re.findall(r'<a\b[^>]*?\shref="([^"]+)"',html)
    heading,=re.findall(r'<h1(?:\s[^>]*)?>(.+?)</h1>',html,flags=re.S)
    h=Page();h.feed('<h1>'+heading+'</h1>');p.h1=' '.join(''.join(h.h1).split())
    return p
def run():
    data=json.loads((ROOT/'catalog.json').read_bytes())
    projects={'/projects/'+p['slug']+'/':p for p in data['projects'] if p['files']}
    urls=[node.text for node in ET.parse(ROOT/'sitemap.xml').iterfind('.//{*}loc')]
    assert len(set(urls))==len(urls)
    paths={urlsplit(url).path for url in urls}
    assert set(urls)=={SITE+u for u in paths}
    assert set(projects)<paths and '/' in paths
    robots=(ROOT/'robots.txt').read_text('utf8')
    assert 'Disallow: /tools/' in robots and 'Sitemap: '+SITE+'/sitemap.xml' in robots
    crawled=set();pending=['/'];titles=set();descriptions=set()
    while pending:
        route=pending.pop()
        if route in crawled:continue
        crawled.add(route)
        page=parse(route)
        tags=page.tags
        assert tags['canonical']==tags['og:url']==SITE+route,route
        assert not re.search(r'\b(noindex|nofollow|none)\b',tags.get('robots',''),re.I)
        for href in page.links:
            if not href.startswith('/') or href.startswith('//'):continue
            local=href.split('?',1)[0].split('#',1)[0]
            if local in paths and local not in crawled:pending.append(local)
        if route!='/' and route not in projects:continue
        name=''.join(page.title)
        assert 'Pixistone' in name and 'Minecraft' in name and name not in titles
        titles.add(name)
        assert name==tags['og:title']==tags['twitter:title']
        assert tags['description']==tags['og:description']==tags['twitter:description']
        assert tags['description'] not in descriptions and len(tags['description'])<180
        descriptions.add(tags['description'])
        assert tags['og:site_name']=='Pixistone’s mods & packs'
        image=tags['og:image']
        assert image==tags['twitter:image'] and image.startswith(SITE+'/assets/')
        assert tags['og:image:alt']==tags['twitter:image:alt']
        width,height=struct.unpack('>II',(ROOT/urlsplit(image).path.lstrip('/')).read_bytes()[16:24])
        assert (width,height)==(int(tags['og:image:width']),int(tags['og:image:height']))
        assert tags['twitter:card']==('summary_large_image' if width>height else 'summary')
        block,=page.ld
        doc=json.loads(block)
        assert doc['@context']=='https://schema.org'
        person,website,current=doc['@graph']
        assert person['name']=='Pixistone' and person['alternateName']=='TurtleThePro820'
        assert website['publisher']['@id']==person['@id']==current['author']['@id']
        assert website['url']==SITE+'/' and current['isPartOf']['@id']==website['@id']
        assert current['url']==SITE+route and current['description']==tags['description']
        assert current['primaryImageOfPage']['contentUrl']==image
        entity=current['mainEntity']
        if route=='/':
            assert page.h1=='Pixistone’s mods & packs'
            assert page.links.count('https://esmp.app/')==1
            assert 'https://www.minecraft.esmp.app/hub/' not in page.links
            assert 'Minecraft mod downloads' in name
            assert entity['numberOfItems']==len(projects)
            assert all(p in page.links for p in projects)
            actual=[(r['position'],r['url'],r['name'])for r in entity['itemListElement']]
            assert actual==[(i,SITE+k,p['name'])for i,(k,p)in enumerate(sorted(projects.items(),key=lambda row:row[1]['name'].casefold()),1)]
        else:
            project=projects[route]
            assert page.h1==entity['name']==project['name']
            assert entity['sameAs']==project['projectUrl'] and entity['url']==SITE+route
            assert entity['author']['@id']==person['@id']
            assert '/#projects' in page.links
            assert [v['item'] for v in current['breadcrumb']['itemListElement']]==[SITE+'/',SITE+route]
    assert paths==crawled,paths-crawled
    print(f'{len(crawled)} public pages linked, {len(projects)} projects and {len(titles)} sets of search metadata verified.')
if __name__=='__main__':run()

