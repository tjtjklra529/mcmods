"""Static edition and furniture advice for Grand Workshop's two download lists."""
from html import escape
from urllib.parse import urlencode

GUIDE = "https://wiki.mcmods.esmp.app/mods/grand-workshop/"
INTRO = ("Core gives you five worktables and the base building pieces. Complete includes Core and all 19 collections. "
         "Install one edition. Leave out separate collection JARs with Complete.")
SAVE = ('<p class="intro" data-workshop-save><strong>Moving a world?</strong> Back it up first. '
        'Keep every collection your builds use, match the files on the server and each client, then test a copy. '
        f'<a href="{GUIDE}#choose-an-edition">Compare editions</a> · '
        f'<a href="{GUIDE}#furniture-you-can-use">Which seats work?</a></p>')
CORE, FULL = "grand-workshop-core", "grand-workshop-complete"
# Exact public Fabric 0.9.3 files with archived lower-seat and blocked-exit trials.
SEATS = {
    10707256: ("1.19.2","406cff1ae529fcdae767be8cbcb39ee60ad7273a27931c021911b26bb3e5fe33"),
    10705772: ("1.20.3","253695e5d2efb4f5088a7123303de84606ddd8850a8837dc12449fdf6810e503"),
    10705756: ("1.20.4","c7040a4e77c5d4960e7857ec949282847760050c6f7d9aaa43ce92aef3e4ec5b"),
}


def link(slug, number, game, loader, label, edition=None):
    query = dict(game=game,loader=loader,role="Primary")
    if edition:
        query["edition"] = edition
    return (f'<a href="/projects/{escape(slug)}/?{escape(urlencode(query))}#file-{number}">'
            f'{escape(label)}</a>')


def notes(plan, index):
    output = {}
    for pair, row in plan["rows"].items():
        if FULL not in row:
            continue
        game,loader = pair.split("|")
        release,core = row[FULL],row.get(CORE)
        for number,edition in [(release,"Complete")] + ([(core,"Core")] if core else []):
            owner, entry = index[number]
            assert owner["id"]==1700306 and entry["role"]=="Primary" and entry["edition"]==edition
            assert entry["gameVersions"]==[game] and entry["loaders"]==[loader]
            assert number not in output
        modules = []
        for slug, number in sorted(row.items()):
            if not slug.startswith("grand-workshop-") or slug in (CORE,FULL,"grand-workshop-atelier"):
                continue
            owner, entry = index[number]
            assert owner["slug"]==slug and entry["role"]=="Primary"
            assert entry["gameVersions"]==[game] and entry["loaders"]==[loader]
            assert core and core in plan["workshopPairs"][str(number)]
            label = plan["projects"][slug]["name"].removeprefix("Grand Workshop: ")
            modules.append(link(slug,number,game,loader,label))
        platform = escape(loader+" "+game)
        complete = link("grand-workshop",release,game,loader,"Complete #"+str(release),"Complete")
        if not core:
            line = f'Only Complete is listed for {platform}. It includes the five worktables.'
        else:
            base = link("grand-workshop",core,game,loader,"Core #"+str(core),"Core")
            if modules:
                core_line = ('Optional collections for this Core file · ' + ' · '.join(modules)
                             + f'. For all 19, install {complete} alone with its required libraries.')
                line = f'For just the base pieces and selected add-ons, see {base} instead.'
            else:
                core_line = f'No separate collections are listed for {platform}. Use {complete} instead for all 19.'
                line = f'{base} has the base pieces only. No separate collections are listed for {platform}.'
            output[core] = f'<p class="requirements" data-workshop-choice="{core}">{core_line}</p>'
        output[release] = f'<p class="requirements" data-workshop-choice="{release}">{line}</p>'
        if release in SEATS:
            assert loader=="Fabric" and (game,index[release][1]["sha256"])==SEATS[release]
            output[release] += (
                f'<p class="requirements" data-workshop-seat="{release}">'
                '<strong>Chairs and benches</strong> · Use an empty main hand to sit. Keep the seat dry, '
                'leave two clear blocks above it and room to step off beside it. Press Sneak to stand. '
                'A Storage Bench opens its inventory. A Bar Stool is decorative.</p>')
    return output
