"""Let readers compare an archived player mod with the install planner's matching pick."""


# File rows already describe these upgrades and link directly to their destinations.
# Keep the release-specific advice (including the Cinder blaze rod correction).
REVIEWED = ("newerCinderFabricFileId", "newerIdeasEnglishFileId",
            "newerHearthworksFileId", "newerPassagewaysFileId")
RODS = {9563281: 9857763, 9563255: 9857766, 9563258: 9857370, 9856997: 9857328, 9563234: 9857328}


def caution(plan, old, target):
    """Warn about Core pairings that this particular change would break."""
    pairs = plan["workshopPairs"]
    if str(old) in pairs:
        lost = sorted(set(pairs[str(old)]) - set(pairs[str(target)]))
        if lost:
            names = " or ".join("#" + str(n) for n in lost)
            return f" The newer add-on won’t work with Core {names}. Check the matching Core before switching."
    if plan["history"][str(old)]["key"] == "grand-workshop-core":
        affected = {int(n) for n, versions in pairs.items() if old in versions and target not in versions}
        if affected:
            if old != 9858853 or target != 9983898 or affected != {9966971, 9975842, 9979256}:
                raise ValueError(f"Review incompatible add-ons before linking Core #{old} to #{target}")
            return " Using Cultivation, Hearthworks or Passageways 0.0.1? Update those add-ons before Core."
    return ""


def build(plan, index, site):
    h = site["h"]
    notes = {}
    for number, entry in plan["history"].items():
        old = int(number)
        project, source = index[old]
        key = entry["key"]
        if not key:
            # The first nine Workshop development builds had no identifiable edition.
            if project["id"] != 1700306 or source.get("edition"):
                raise ValueError(f"Missing edition or project for #{old}")
            continue
        pair, = entry["pairs"]
        game, loader = pair.split("|")
        target = plan["rows"][pair][key]
        current_project, current = index[target]
        selection = plan["builds"][target]
        route = site["local_route"](project)
        edition = source.get("edition")
        expected = site["guide_slug"](project) + ("-" + edition.lower() if edition else "")
        if (key != expected or current_project["id"] != project["id"] or current.get("edition") != edition
                or route != entry["path"] or route != plan["projects"][key]["path"]
                or str(target) in plan["history"] or current["date"] <= source["date"]
                or current["channel"] not in ("Release", "Beta", "Alpha")
                or selection["url"] != current["downloadUrl"]):
            raise ValueError(f"Invalid current file for #{old}")
        for f, pin in ((source, entry["pin"]), (current, plan["pins"][str(target)])):
            n = f["id"]
            if (f["role"] != "Primary" or not f["filename"].endswith(".jar")
                    or (game, loader) not in set(map(tuple, site["version_pairs"](f)))
                    or list(pin) != [f["bytes"], site["RELEASE_DIGESTS"][str(n)]]
                    or f["downloadUrl"] != project["projectUrl"] + "/download/" + str(n)):
                raise ValueError(f"Review file #{n} before linking from #{old}")
        special = [source[k] for k in REVIEWED if source.get(k)]
        if old in RODS:
            special.append(RODS[old])
        if special:
            if special != [target]:
                raise ValueError(f"Review the existing migration instructions for #{old}")
            continue

        product = edition + " file" if edition else "file"
        label = f"See the current {product} for {loader} {game} ({current['channel']})"
        if number in plan["cinder"] and plan["cinder"][number][0] != "equip" and plan["cinder"][str(target)][0] == "equip":
            label = f"Equip Hearts in the current {loader} {game} file ({current['channel']})"
        # Always open the project page, even from /collections/. Clear the old search and
        # channel filters. Keep the archived button intact for players maintaining old saves.
        path = f"{route}?q={target}#file-{target}"
        name = f"{label}, {project['name']} #{target}"
        notes[old] = (f'<p class="requirements" data-current-file="{target}">'
                      f'<a href="{h(path)}" aria-label="{h(name)}">{h(label)}</a>'
                      f'{h(caution(plan, old, target))}</p>')
    return notes
