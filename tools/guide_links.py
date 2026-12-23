"""Public wiki links that point to an individual download or a project filter."""
from urllib.parse import urlparse
import json

# Only these chapter IDs name a file. Other headings can contain large numbers.
CHAPTERS = {
    'cinder-tyrant': ('cinder', [10255074, 10242073, 10241370, 10231014, 10230723, 10231250, 10242738, 10242790, 10267477, 10264095, 10244759, 10244764, 10004233, 10009303, 10018794]),
    'grand-workshop': ('workshop-core', [9861917, 9854533, 9854602, 9854609, 9854467, 9854620, 9854617, 9854564, 9855933, 9854599, 9854605, 9854613, 9854559, 9855369, 9854569]),
    'grand-workshop-atelier': ('atelier-profile', [9971294, 9966229, 9854549, 8910639, 9974900, 9974898, 9978345]),
    'grand-workshop-cultivation': ('cultivation', [9974713, 9974695, 9975843, 9126889, 10245366, 10259178, 9977247, 9983805, 9975842, 9364781]),
    'grand-workshop-passageways': ('passageways', [9985017, 9984873, 9982035, 9982022, 10009972]),
    'grand-workshop-signalworks': ('signalworks', [9984923, 9985136]),
    'praseodymium': ('praseodymium', [9129177, 8918322, 9129395, 9129684, 9127014, 9128615, 9976106, 9129004, 9130501, 9144928, 9145586, 9145738, 9146023, 9156957]),
}


def build(projects, bundles, pairs):
    routes, allowed, anchors = {}, {}, {}
    files = {f['id']: (p['slug'], f) for p in projects for f in p['files']}
    workshop = 'grand-workshop'
    atelier = 'grand-workshop-atelier'
    server = 'cinder-tyrant-server-edition'

    def ids(slug, roles=('Primary',), edition=None):
        return sorted(i for i, (s, f) in files.items() if s == slug and f['role'] in roles
                      and (edition is None or f.get('edition') == edition))

    for p in projects:
        u = urlparse(p['wikiUrl'])
        slug = u.path.strip('/').split('/')[-1]
        if (u.scheme, u.netloc, u.path) != ('https', 'wiki.mcmods.esmp.app', '/mods/'+slug+'/') or slug in routes:
            raise ValueError('Check wiki URL for '+p['slug'])
        routes[slug] = p['slug']

    for slug, (prefix, numbers) in CHAPTERS.items():
        if not set(numbers) <= set(ids(routes[slug])):
            raise ValueError('Retired wiki chapter in '+slug)
        anchors[slug] = {prefix+'-'+str(n): n for n in numbers}
    complete = ids(workshop, edition='Complete')
    for slug in ('carry-quarry', 'cinder-tyrant', server, workshop):
        allowed[slug] = {'file': complete if slug == workshop else ids(slug)}
    for slug in ('cinder-tyrant', server):
        allowed[slug]['reward'] = ids(slug)
    allowed[server]['ctfile'] = ids(server, ('Primary', 'Resource pack', 'Optional client HUD'))
    allowed[atelier] = {'pack': ids(atelier, ('Primary', 'Server pack'))}
    allowed['more-ores-more-fun'] = {'mining': ids('more-ores-more-fun', ('Primary', 'Resource pack'))}
    resources = 'useful-stuff-server-resources'
    if 9740372 not in ids(resources):
        raise ValueError('Recheck the original Useful Stuff pack')
    allowed[resources] = {'oldpack': [9740372]}
    # The same collection can be installed standalone, in Complete, or via Atelier.
    # A companion Core is a constraint, never the main search result.
    tools = {'companions': 'porter', 'cultivation': 'grow', 'hearthworks': 'hearth',
             'passageways': 'gatefile', 'signalworks': 'lampfile'}
    for module, key in tools.items():
        slug = workshop+'-'+module
        allowed[slug] = {key: ids(slug) + complete + ids(atelier)}
    benches = [row['slug'] for row in bundles] + [workshop+'-'+s for s in
              ('arcades','shutters','hearthworks','passageways','signalworks')]
    for slug in benches:
        routes.setdefault(slug, workshop)
    routes['cinder-tyrant-server-hud-and-resources'] = server
    routes['more-ores-more-fun-adventure-addons'] = 'more-ores-more-fun'
    fixed = {'ideas-trailcraft': 9858587, 'ideas-workshop-collection': 9858587}
    for slug, number in fixed.items():
        if number not in ids('ideas-workshop'):
            raise ValueError('Check the IDEAS Workshop snapshot')
        routes[slug] = 'ideas-workshop'
    return json.dumps(dict(routes=routes, keys=allowed, anchors=anchors, benches=benches, pairs=pairs, fixed=fixed),
                      separators=(',', ':'), sort_keys=True)
