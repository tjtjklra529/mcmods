"""Generate the client-side mod checklist from the same primary picks as the download cards."""
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
# Each pair of API recommendations was audited against the participating release
# manifests and the referenced API bytecode. Recheck new combinations before adding one.
FABRIC = 306612
WORKSHOP = 1700306
SHARED = {
    "1.20.1": (5383715, 8784061),
    "1.21.1": (6941910, 8786256),
    "26.2": (8351962, 8913446),
    "26.3": (8882089, 9078180),
}
CAPTIONS = {
    "cinder-tyrant": "Summon the boss and collect Cinder Hearts.",
    "carry-quarry": "Bindles, cargo boats and limestone quarries.",
    "grand-workshop-complete": "All 19 collections in one file.",
    "grand-workshop-core": "Worktables and building pieces. Choose individual add-ons below.",
    "grand-workshop-hearthworks": "Compact furnaces, ovens and stoves.",
    "grand-workshop-passageways": "Gates, posts and redstone controls.",
    "grand-workshop-companions": "Build a copper Porter to haul nine stacks.",
    "grand-workshop-cultivation": "Watering cans and seed planters.",
    "grand-workshop-signalworks": "Lights and markers you can switch with redstone.",
    "heedless-horticulture": "Thorny bushes, ironwork and salt.",
    "ideas-workshop": "Metalwork, glass, farming and exploration.",
    "more-ores-more-fun": "Ores, alloys and six adventure add-ons.",
    "praseodymium": "Creative hotbars, zoom and light levels.",
    "useful-stuff-survival-tools": "Mining, archery and storage tools.",
}


def checked(url, file_id, action):
    address = urlparse(url)
    if (address.scheme != "https" or address.netloc != "www.curseforge.com"
            or not re.fullmatch(r"/minecraft/mc-mods/[a-z0-9-]+/" + action + "/" + str(file_id), address.path)
            or address.params or address.query or address.fragment):
        raise ValueError(f"Unexpected CurseForge file URL {url}")
    return url


def data_packs(projects, site):
    """Match world packs to exact JARs. They are never resource packs or required downloads."""
    records = {f["id"]:(p, f) for p in projects for f in p["files"]}
    packs = {n:set() for n,(_,f) in records.items() if f["role"]=="Data pack"}
    for i,(p,f) in records.items():
        if dagger := f.get("optionalDaggerId"):
            if (p["id"] != 1699926 or f["role"] != "Primary" or dagger not in packs
                    or not records[dagger][1].get("cinnabarDagger") or dagger == f.get("optionalDataPackId")):
                raise ValueError(f"Check the Cinnabar Dagger pack for #{i}")
            packs[dagger].add(i)
        if armor := f.get("optionalPyriteArmorId"):
            if (p["id"] != 1699926 or f["role"] != "Primary" or armor not in packs
                    or not records[armor][1].get("pyriteArmor") or armor in (f.get("optionalDataPackId"),f.get("optionalDaggerId"))):
                raise ValueError(f"Check the Pyrite Armor pack for #{i}")
            packs[armor].add(i)
        if discovery := f.get("optionalDiscoveryId"):
            if (p["id"]!=1762839 or f["role"]!="Primary" or discovery not in packs
                    or f.get("optionalDataPackId") or not records[discovery][1].get("recipeDiscovery")):
                raise ValueError(f"Check the Recipe Discovery world pack for #{i}")
            packs[discovery].add(i)
        if p["id"] == 1699936 and f["role"] == "Primary" and i not in (9030711,9039426) and not f.get("optionalTrapId"):
            raise ValueError(f"Missing Trapped Chest Recovery for #{i}")
        if trap := f.get("optionalTrapId"):
            if (p["id"]!=1699936 or f["role"]!="Primary" or trap not in packs
                    or not records[trap][1].get("trappedChests") or i in {9030711,9039426}
                    or not f.get("optionalPaintedId")):
                raise ValueError(f"Check Trapped Chest Recovery for #{i}")
            packs[trap].add(i)
        if glazing := f.get("optionalGlazingId"):
            if (p["id"]!=1699936 or f["role"]!="Primary" or glazing not in packs
                    or not records[glazing][1].get("glassTurning")
                    or not f.get("glazingNamesPackId") or i in {9030711,9039426,9858587}):
                raise ValueError(f"Check the Glass Turning pack for #{i}")
            packs[glazing].add(i)
        if painted := f.get("optionalPaintedId"):
            if (p["id"]!=1699936 or f["role"]!="Primary" or painted not in packs
                    or not records[painted][1].get("paintedCopper")
                    or not records.get(f.get("optionalDistinctId"),(None,{}))[1].get("distinctRecipes")
                    or not records.get(f.get("optionalDataPackId"),(None,{}))[1].get("inkAndWool")):
                raise ValueError(f"Check the Painted Copper pack for #{i}")
            packs[painted].add(i)
        if distinct := f.get("optionalDistinctId"):
            if (p["id"] != 1699936 or f["role"] != "Primary" or distinct not in packs
                    or not records[distinct][1].get("distinctRecipes") or distinct == f.get("optionalDataPackId")
                    or not records.get(f.get("optionalDataPackId"), (None,{}))[1].get("inkAndWool")):
                raise ValueError(f"Check the Distinct Recipes pack for #{i}")
            packs[distinct].add(i)
        if p["id"] == WORKSHOP and f["role"] == "Primary" and not f.get("optionalOffcutsId"):
            raise ValueError(f"Missing Workshop Offcuts coverage for #{i}")
        if p["id"] == WORKSHOP and f["role"] == "Primary" and not f.get("optionalTimberId"):
            raise ValueError(f"Missing Workshop Timber coverage for #{i}")
        if p["id"] == WORKSHOP and f["role"] == "Primary":
            supported = {"1.21", "1.21.1", "1.21.4", "1.21.6", "1.21.7", "1.21.8", "1.21.11", "26.1", "26.1.2", "26.2", "26.3"}
            eligible = (f.get("edition") == "Complete" and f["gameVersions"][0] in supported
                        and i not in {8909908, 8910554, 9127722, 9748130, 9861462})
            if eligible != bool(f.get("optionalNameplatesId")):
                raise ValueError(f"Check Workshop Nameplates coverage for #{i}")
        if nameplate := f.get("optionalNameplatesId"):
            if (p["id"] != WORKSHOP or f["role"] != "Primary" or nameplate not in packs
                    or not records[nameplate][1].get("nameplates")
                    or any(key!="optionalNameplatesId" and value==nameplate for key,value in f.items())):
                raise ValueError(f"Check the Workshop Nameplates pack for #{i}")
            packs[nameplate].add(i)
        if offcuts := f.get("optionalOffcutsId"):
            if (p["id"] != WORKSHOP or f["role"] != "Primary" or offcuts not in packs
                    or not records[offcuts][1].get("workshopOffcuts")
                    or any(key!="optionalOffcutsId" and value==offcuts for key,value in f.items())):
                raise ValueError(f"Check the Workshop Offcuts pack for #{i}")
            packs[offcuts].add(i)
        if timber := f.get("optionalTimberId"):
            if (p["id"] != WORKSHOP or f["role"] != "Primary" or timber not in packs
                    or not records[timber][1].get("workshopTimber")
                    or any(key!="optionalTimberId" and value==timber for key,value in f.items())):
                raise ValueError(f"Check the Workshop Timber pack for #{i}")
            packs[timber].add(i)
        if mineral := f.get("optionalMineralId"):
            if (p["id"] != 1720494 or f["role"] != "Primary" or mineral not in packs
                    or not records[mineral][1].get("mineralPacking")
                    or any(key!="optionalMineralId" and value==mineral for key,value in f.items())):
                raise ValueError(f"Check the Mineral Packing pack for #{i}")
            packs[mineral].add(i)
        if cuts := f.get("optionalLimestoneCutsId"):
            if (p["id"] != 1720494 or f["role"] != "Primary" or cuts not in packs
                    or not records[cuts][1].get("limestoneCuts")
                    or cuts in (f.get("optionalGlassRefiningId"),f.get("optionalNurseryPackId"),f.get("optionalQuarryRecoveryId"),f.get("optionalDataPackId"),f.get("optionalRopeLadderId"),f.get("optionalQuarryPigmentsId"))):
                raise ValueError(f"Check the Limestone Cuts pack for #{i}")
            packs[cuts].add(i)
        if glass := f.get("optionalGlassRefiningId"):
            if (p["id"] != 1720494 or f["role"] != "Primary" or glass not in packs
                    or not records[glass][1].get("glassRefining")
                    or glass in (f.get("optionalNurseryPackId"),f.get("optionalQuarryRecoveryId"),f.get("optionalDataPackId"),f.get("optionalRopeLadderId"),f.get("optionalQuarryPigmentsId"))):
                raise ValueError(f"Check the Glass Refining pack for #{i}")
            packs[glass].add(i)
        if gem := f.get("optionalGemSmithingId"):
            if (p["id"] != 1699926 or f["role"] != "Primary" or gem not in packs
                    or not records[gem][1].get("gemSmithing") or gem in (f.get("optionalDataPackId"),f.get("optionalDaggerId"),f.get("optionalPyriteArmorId"))):
                raise ValueError(f"Check the Gem Smithing pack for #{i}")
            packs[gem].add(i)
        if magnet := f.get("optionalMagnetRecipeId"):
            if (p["id"] != 1821831 or f["role"] != "Primary" or magnet not in packs
                    or records[magnet][0]["id"] != 1821831 or records[magnet][1].get("magnetRecipeBook")!="magnet"):
                raise ValueError(f"Check the Magnet Recipe Book pack for #{i}")
            packs[magnet].add(i)
        if iron := f.get("optionalPricklyIronId"):
            if (p["id"] != 1821928 or f["role"] != "Primary" or iron not in packs
                    or records[iron][0]["id"] != 1821928 or records[iron][1].get("pricklyIronMining")!="iron"
                    or iron==f.get("optionalPricklyCandleId")):
                raise ValueError(f"Check the Prickly Iron Mining pack for #{i}")
            packs[iron].add(i)
        if candle := f.get("optionalPricklyCandleId"):
            if (p["id"] != 1821928 or f["role"] != "Primary" or candle not in packs
                    or records[candle][0]["id"] != 1821928 or not records[candle][1].get("pricklyCandleReturn")):
                raise ValueError(f"Check the Prickly Candle Return pack for #{i}")
            packs[candle].add(i)
        if shelves := f.get("optionalVesperwoodShelvesId"):
            if (p["id"] != 1699926 or f["role"] != "Primary" or shelves not in packs
                    or not records[shelves][1].get("vesperwoodShelves") or shelves in (f.get("optionalDataPackId"),f.get("optionalDaggerId"),f.get("optionalPyriteArmorId"),f.get("optionalGemSmithingId"))):
                raise ValueError(f"Check the Vesperwood Shelves pack for #{i}")
            packs[shelves].add(i)
        if nursery := f.get("optionalNurseryPackId"):
            if (p["id"] != 1720494 or f["role"] != "Primary" or nursery not in packs
                    or not records[nursery][1].get("seedNursery")
                    or nursery in (f.get("optionalQuarryRecoveryId"),f.get("optionalDataPackId"),f.get("optionalRopeLadderId"),f.get("optionalQuarryPigmentsId"))):
                raise ValueError(f"Check the Seed Nursery pack for #{i}")
            packs[nursery].add(i)
        if recovery := f.get("optionalQuarryRecoveryId"):
            if (p["id"] != 1720494 or f["role"] != "Primary" or recovery not in packs
                    or not records[recovery][1].get("quarryRecovery")
                    or recovery in (f.get("optionalDataPackId"),f.get("optionalRopeLadderId"),f.get("optionalQuarryPigmentsId"))):
                raise ValueError(f"Check the Quarry Recovery pack for #{i}")
            packs[recovery].add(i)
        if rope := f.get("optionalRopeLadderId"):
            if (p["id"] != 1720494 or f["role"] != "Primary" or rope not in packs
                    or not records[rope][1].get("ropeLadderFix")
                    or rope in (f.get("optionalDataPackId"), f.get("optionalQuarryPigmentsId"))):
                raise ValueError(f"Check the rope ladder pack for #{i}")
            packs[rope].add(i)
        if pigment := f.get("optionalQuarryPigmentsId"):
            if (p["id"] != 1720494 or f["role"] != "Primary" or not records[pigment][1].get("quarryPigments")
                    or pigment == f.get("optionalDataPackId")):
                raise ValueError(f"Check the pigment pack for #{i}")
            packs[pigment].add(i)
        if target := f.get("optionalDataPackId"):
            if (p["id"] not in (1720494,WORKSHOP,1700328,1762839,1699936,1699926) or f["role"] != "Primary" or i in (9025143,10265931,10249208)
                    or p["id"] == WORKSHOP and f.get("edition") != "Complete"):
                raise ValueError(f"Check the world pack input for #{i}")
            packs[target].add(i)
    output = {}
    for n,ids in packs.items():
        owner, pack = records[n]
        combos = {tuple(pair) for mod in ids for pair in site["version_pairs"](records[mod][1])}
        parent = pack["parentId"]
        offcuts = owner["id"] == WORKSHOP and bool(pack.get("workshopOffcuts"))
        timber = owner["id"] == WORKSHOP and bool(pack.get("workshopTimber"))
        nameplate = owner["id"] == WORKSHOP and bool(pack.get("nameplates"))
        blueprints = owner["id"] == WORKSHOP and not timber and not offcuts and not nameplate
        if nameplate:
            group = pack["nameplates"]
            parent_files = {"1.21-1.21.1":10729746, "1.21.4-26.2":10722646, "26.3":10717761}
            expected = {str(i):f"https://wiki.mcmods.esmp.app/mods/grand-workshop/?nameplateFile={i}#workshop-nameplates" for i in ids}
            if (timber or pack.get("workshopBlueprints") or pack.get("edition")!="Complete" or pack["environments"]!=["Server"]
                    or parent_files.get(group)!=parent or pack["nameplateRoutes"]!=expected
                    or pack.get("sharedWorkshopEditions") or any(records[i][1].get("edition")!="Complete" for i in ids)
                    or pack["filename"]!=f'grand-workshop-nameplates-0.0.1-mc{group}.zip'):
                raise ValueError(f"Check the Workshop Nameplates download for #{n}")
        if offcuts:
            group = pack["workshopOffcuts"]
            parent_files = {"1.19.2":10707256,"1.20.1-1.20.4":10730380,"1.21-1.21.1":10729746,"1.21.4-26.3":10717761}
            expected = {str(i):f"https://wiki.mcmods.esmp.app/mods/grand-workshop/?offcuts={i}#workshop-offcuts" for i in ids}
            if (timber or nameplate or pack.get("workshopBlueprints") or pack.get("edition") or pack["environments"] != ["Server"]
                    or any(records[records[i][1]["optionalTimberId"]][1].get("workshopTimber") != group for i in ids)
                    or parent_files.get(group)!=parent or pack["offcutsRoutes"]!=expected
                    or pack.get("sharedWorkshopEditions")!=["Complete","Core"]
                    or pack["filename"]!=f'grand-workshop-offcuts-0.0.1-mc{group}.zip'):
                raise ValueError(f"Check the Workshop Offcuts download for #{n}")
        if timber:
            group = pack["workshopTimber"]
            parent_files = {"1.19.2":10707256,"1.20.1-1.20.4":10730380,"1.21-1.21.1":10729746,"1.21.4-26.3":10717761}
            expected = {str(i):f"https://wiki.mcmods.esmp.app/mods/grand-workshop/?timber={i}#workshop-timber" for i in ids}
            if (pack.get("workshopBlueprints") or pack.get("edition") or pack["environments"] != ["Server"]
                    or parent_files.get(group)!=parent or pack["timberRoutes"]!=expected
                    or pack.get("sharedWorkshopEditions")!=["Complete","Core"]
                    or pack["filename"]!=f'grand-workshop-timber-0.0.1-mc{group}.zip'):
                raise ValueError(f"Check the Workshop Timber download for #{n}")
        lamps = owner["id"] == 1700328
        pigments = owner["id"] == 1720494 and bool(pack.get("quarryPigments"))
        rope = owner["id"] == 1720494 and bool(pack.get("ropeLadderFix"))
        mineral = owner["id"] == 1720494 and bool(pack.get("mineralPacking"))
        if mineral:
            group = pack["mineralPacking"]
            parent_files = {"1.19.2":9860852,"1.20.1-1.20.4":9860923,"1.21-1.21.1":9982079,"1.21.4-26.3":9856531}
            expected = {str(i):f"https://wiki.mcmods.esmp.app/mods/carry-quarry/?mineralFile={i}#mineral-packing" for i in ids}
            if (pack.get("limestoneCuts") or pack.get("glassRefining") or pack.get("seedNursery") or pack.get("quarryRecovery")
                    or pigments or rope or pack.get("limestoneRestoration") or pack["environments"] != ["Server"]
                    or parent_files.get(group)!=parent or pack["mineralRoutes"]!=expected
                    or pack["filename"]!=f'carry-quarry-mineral-packing-0.0.1-mc{group}.zip'
                    or any(records[records[i][1]["optionalQuarryRecoveryId"]][1]["quarryRecovery"]!=group for i in ids)):
                raise ValueError(f"Check the Mineral Packing download for #{n}")
        cuts = owner["id"] == 1720494 and bool(pack.get("limestoneCuts"))
        if cuts:
            group = pack["limestoneCuts"]
            parent_files = {"1.19.2":9860852,"1.20.1-1.20.4":9860923,"1.21-1.21.1":9982079,"1.21.4-26.3":9856531}
            expected = {str(i):f"https://wiki.mcmods.esmp.app/mods/carry-quarry/?cutsFile={i}#limestone-cuts" for i in ids}
            if (pack.get("glassRefining") or pack.get("seedNursery") or pack.get("quarryRecovery") or pigments or rope or pack.get("limestoneRestoration") or pack["environments"] != ["Server"]
                    or parent_files.get(group)!=parent or pack["cutsRoutes"]!=expected
                    or pack["filename"]!=f'carry-quarry-limestone-cuts-0.0.1-mc{group}.zip'
                    or any(records[records[i][1]["optionalGlassRefiningId"]][1]["glassRefining"]!=group for i in ids)):
                raise ValueError(f"Check the Limestone Cuts download for #{n}")
        glass = owner["id"] == 1720494 and bool(pack.get("glassRefining"))
        if glass:
            group = pack["glassRefining"]
            parent_files = {"1.19.2":9860852,"1.20.1-1.20.4":9860923,"1.21-1.21.1":9982079,"1.21.4-26.3":9856531}
            expected = {str(i):f"https://wiki.mcmods.esmp.app/mods/carry-quarry/?glassFile={i}#glass-refining" for i in ids}
            if (pack.get("seedNursery") or pack.get("quarryRecovery") or pigments or rope or pack.get("limestoneRestoration") or pack["environments"] != ["Server"]
                    or parent_files.get(group)!=parent or pack["glassRoutes"]!=expected
                    or pack["filename"]!=f'carry-quarry-glass-refining-0.0.1-mc{group}.zip'
                    or any(records[records[i][1]["optionalNurseryPackId"]][1]["seedNursery"]!=group for i in ids)):
                raise ValueError(f"Check the Glass Refining download for #{n}")
        nursery = owner["id"] == 1720494 and bool(pack.get("seedNursery"))
        if nursery:
            group = pack["seedNursery"]
            parent_files = {"1.19.2":9860852,"1.20.1-1.20.4":9860923,"1.21-1.21.1":9982079,"1.21.4-26.3":9856531}
            expected = {str(i):f"https://wiki.mcmods.esmp.app/mods/carry-quarry/?nurseryFile={i}#seed-nursery" for i in ids}
            if (pack.get("quarryRecovery") or pigments or rope or pack.get("limestoneRestoration") or pack["environments"] != ["Server"]
                    or parent_files.get(group)!=parent or pack["nurseryRoutes"]!=expected
                    or pack["filename"]!=f'carry-quarry-nursery-0.0.1-mc{group}.zip'
                    or any(records[records[i][1]["optionalQuarryRecoveryId"]][1]["quarryRecovery"]!=group for i in ids)):
                raise ValueError(f"Check the Seed Nursery download for #{n}")
        recovery = owner["id"] == 1720494 and bool(pack.get("quarryRecovery"))
        if recovery:
            group = pack["quarryRecovery"]
            parent_files = {"1.19.2":9860852,"1.20.1-1.20.4":9860923,"1.21-1.21.1":9982079,"1.21.4-26.3":9856531}
            expected = {str(i):f"https://wiki.mcmods.esmp.app/mods/carry-quarry/?recoveryFile={i}#quarry-recovery" for i in ids}
            if (pigments or rope or pack.get("limestoneRestoration") or pack["environments"] != ["Server"]
                    or parent_files.get(group)!=parent or pack["recoveryRoutes"]!=expected
                    or pack["filename"]!=f'carry-quarry-recovery-0.0.1-mc{group}.zip'
                    or any(records[records[i][1]["optionalRopeLadderId"]][1]["ropeLadderFix"]!=group for i in ids)):
                raise ValueError(f"Check the Quarry Recovery download for #{n}")
        if rope and (pigments or pack.get("limestoneRestoration") or pack["environments"] != ["Server"]
                     or pack["filename"] != f'carry-quarry-rope-ladder-fix-0.0.1-mc{pack["ropeLadderFix"]}.zip'):
            raise ValueError(f"Check the Rope Ladder Fix download for #{n}")
        dagger = owner["id"] == 1699926 and bool(pack.get("cinnabarDagger"))
        armor = owner["id"] == 1699926 and bool(pack.get("pyriteArmor"))
        magnet = owner["id"] == 1821831
        if magnet:
            jars = {9740687:"Forge",9740320:"Quilt",9738575:"NeoForge"}
            if (ids!=set(jars) or parent!=9740687 or pack.get("magnetRecipeBook")!="magnet"
                    or pack["role"]!="Data pack" or pack["environments"]!=["Server"]
                    or pack["curseForgeLoaders"]!=["Forge"] or pack["curseForgeJava"]!=["Java 25"] or pack["java"]!=[]
                    or pack["filename"]!="magnet-recipe-book-0.0.1.zip"
                    or pack["compatibleModFileIds"]!=[9738575,9740320]
                    or combos!={("26.1.2",loader) for loader in jars.values()} or len(pack["staticPlatforms"])!=3
                    or any(records[i][1]["loaders"]!=[loader] for i,loader in jars.items())):
                raise ValueError(f"Check the three exact Magnet Recipe Book releases for #{n}")
        garden = owner["id"] == 1821928
        candle = garden and pack.get("pricklyCandleReturn")=="candle"
        iron = garden and pack.get("pricklyIronMining")=="iron"
        if garden:
            if candle==iron or ('pricklyCandleReturn' in pack and 'pricklyIronMining' in pack):
                raise ValueError(f"Check the Heedless Horticulture data pack type for #{n}")
            expected = "prickly-iron-mining-0.0.1.zip" if iron else "prickly-candle-return-0.0.1.zip"
            stable = {("26.3",loader) for loader in ("Fabric","Quilt","Forge","NeoForge")}
            previews = {(f"26.3 Snapshot {x}","Fabric") for x in range(1,11) if x!=3}
            previews.update((f"26.3 {kind} {x}","Fabric") for kind in ("Pre-Release","Release Candidate") for x in range(1,4))
            previews.update((f"26.4 Snapshot {x}","Fabric") for x in range(1,11))
            if (ids!={9751439,9751498,9751606,9751654,9751655,9751664,9751666,9751669,9751679,9751680,9751682,10727991,10727993,10730097,10730104,10730107,10730112,10730117,10730123,10730124,10730126,10730132,10730135,10730145,10730146,10730148,10730149,10730150} or parent!=9751439
                    or pack["role"]!="Data pack" or pack["environments"]!=["Server"]
                    or pack["curseForgeLoaders"]!=["Fabric","Quilt"] or pack["curseForgeJava"]!=["Java 25"]
                    or pack["filename"]!=expected
                    or combos!=stable|previews or len(pack["staticPlatforms"])!=29
                    or len(pack["compatibleModFileIds"])!=27 or parent in pack["compatibleModFileIds"]):
                raise ValueError(f"Check exact Heedless Horticulture world pack versions for #{n}")
        gem = owner["id"] == 1699926 and bool(pack.get("gemSmithing"))
        shelves = owner["id"] == 1699926 and bool(pack.get("vesperwoodShelves"))
        masonry = owner["id"] == 1699926 and not dagger and not armor and not gem and not shelves
        if shelves and (ids!={8904791,8909876,10003144} or parent!=8909876 or pack["role"]!="Data pack"
                       or pack["environments"]!=["Server"] or pack["curseForgeLoaders"]!=["Fabric"]
                       or pack.get("masonryFixes") or pack.get("cinnabarDagger") or pack.get("pyriteArmor") or pack.get("gemSmithing") or pack["vesperwoodShelves"]!="1.20.1"
                       or combos!={("1.20.1","Fabric"),("1.20.1","Quilt")}
                       or pack["filename"]!="more-ores-vesperwood-shelves-0.0.1-mc1.20.1.zip"):
            raise ValueError(f"Check the supported Vesperwood Shelves builds for #{n}")
        if gem and (ids!={8904791,8909876,10003144} or parent!=8909876 or pack["role"]!="Data pack"
                       or pack["environments"]!=["Server"] or pack["curseForgeLoaders"]!=["Fabric"]
                       or pack.get("masonryFixes") or pack.get("cinnabarDagger") or pack.get("pyriteArmor") or pack["gemSmithing"]!="1.20.1"
                       or combos!={("1.20.1","Fabric"),("1.20.1","Quilt")}
                       or pack["filename"]!="more-ores-gem-smithing-0.0.1-mc1.20.1.zip"):
            raise ValueError(f"Check the supported Gem Smithing builds for #{n}")
        if armor and (ids!={8904791,8909876,10003144} or parent!=8909876 or pack["role"]!="Data pack"
                       or pack["environments"]!=["Server"] or pack["curseForgeLoaders"]!=["Fabric"]
                       or pack.get("masonryFixes") or pack.get("cinnabarDagger") or pack["pyriteArmor"]!="1.20.1"
                       or combos!={("1.20.1","Fabric"),("1.20.1","Quilt")}
                       or pack["filename"]!="more-ores-pyrite-armor-0.0.1-mc1.20.1.zip"):
            raise ValueError(f"Check the supported Pyrite Armor builds for #{n}")
        if dagger and (ids!={8904791,8909876,10003144} or parent!=8909876 or pack["role"]!="Data pack"
                       or pack["environments"]!=["Server"] or pack["curseForgeLoaders"]!=["Fabric"]
                       or pack.get("masonryFixes") or pack["cinnabarDagger"]!="1.20.1"
                       or combos!={("1.20.1","Fabric"),("1.20.1","Quilt")}
                       or pack["filename"]!="more-ores-cinnabar-dagger-0.0.1-mc1.20.1.zip"):
            raise ValueError(f"Check the supported Cinnabar Dagger builds for #{n}")
        if masonry and (ids!={8904791,8909876,10003144} or parent!=8909876 or pack["role"]!="Data pack"
                        or pack["environments"]!=["Server"] or pack["curseForgeLoaders"]!=["Fabric"]
                        or pack["masonryFixes"]!="1.20.1" or combos!={("1.20.1","Fabric"),("1.20.1","Quilt")}):
            raise ValueError(f"Check the supported Masonry Fixes builds for #{n}")
        ink = owner["id"] == 1699936
        trap = ink and bool(pack.get("trappedChests"))
        if trap:
            group=pack["trappedChests"]
            parents={"1.19.2":9366573,"1.20.1-1.20.4":10018450,"1.21-1.21.1":9859202,"1.21.4-26.2":9859149,"26.3":9858754}
            expected={str(i):f"https://wiki.mcmods.esmp.app/mods/ideas-workshop/?trapFile={i}#trapped-chests" for i in ids}
            if (any(pack.get(k) for k in ("inkAndWool","distinctRecipes","paintedCopper","glassTurning")) or pack["environments"]!=["Server"]
                    or parents.get(group)!=parent or pack.get("trapRoutes")!=expected
                    or pack["filename"]!=f'ideas-trapped-chest-recovery-0.0.1-mc{group}.zip'
                    or any(records[i][1]["gameVersions"][0] not in pack["gameVersions"] for i in ids)):
                raise ValueError(f"Check Trapped Chest Recovery files and guide links for #{n}")
        glazing = ink and bool(pack.get("glassTurning"))
        if glazing:
            group=pack["glassTurning"]
            parents={"1.19.2":9366573,"1.20.1-1.20.4":10018450,"1.21-1.21.1":9859202,"1.21.4-26.3":9858754}
            expected={str(i):f"https://wiki.mcmods.esmp.app/mods/ideas-workshop/?glazingFile={i}#glass-turning" for i in ids}
            if (any(pack.get(k) for k in ("inkAndWool","distinctRecipes","paintedCopper")) or pack["environments"]!=["Server"]
                    or parents.get(group)!=parent or pack.get("glazingRoutes")!=expected
                    or pack["filename"]!=f'ideas-glass-turning-0.0.1-mc{group}.zip'
                    or any(records[records[i][1]["optionalPaintedId"]][1]["paintedCopper"]!=group for i in ids)):
                raise ValueError(f"Check Glass Turning files and guide links for #{n}")
        painted = ink and bool(pack.get("paintedCopper"))
        if painted:
            group=pack["paintedCopper"]
            parents={"1.19.2":9366573,"1.20.1-1.20.4":10018450,"1.21-1.21.1":9859202,"1.21.4-26.3":9858754}
            expected={str(i):f"https://wiki.mcmods.esmp.app/mods/ideas-workshop/?paintedFile={i}#painted-copper" for i in ids}
            if (pack.get("inkAndWool") or pack.get("distinctRecipes") or pack["environments"]!=["Server"]
                    or parents.get(group)!=parent or pack.get("paintedRoutes")!=expected
                    or pack["filename"]!=f'ideas-painted-copper-0.0.1-mc{group}.zip'
                    or any(records[records[i][1]["optionalDistinctId"]][1]["distinctRecipes"]!=group for i in ids)):
                raise ValueError(f"Check Painted Copper files and guide links for #{n}")
        distinct = ink and bool(pack.get("distinctRecipes"))
        if distinct:
            group = pack["distinctRecipes"]
            parents = {"1.19.2":9366573,"1.20.1-1.20.4":10018450,"1.21-1.21.1":9859202,"1.21.4-26.3":9858754}
            expected = {str(i):f"https://wiki.mcmods.esmp.app/mods/ideas-workshop/?distinctFile={i}#distinct-recipes" for i in ids}
            if (pack.get("inkAndWool") or pack["environments"]!=["Server"]
                    or parents.get(group)!=parent or pack.get("distinctRoutes")!=expected
                    or pack["filename"]!=f'ideas-distinct-recipes-0.0.1-mc{group}.zip'
                    or any(records[records[i][1]["optionalDataPackId"]][1]["inkAndWool"]!=group for i in ids)):
                raise ValueError(f"Check Distinct Recipes files and guide links for #{n}")
        if ink and (ids & {9030711,9039426} or any(records[i][1]["loaders"] != ["Fabric"] for i in ids)):
            raise ValueError(f"Check the supported IDEAS builds for #{n}")
        discovery = owner["id"] == 1762839 and bool(pack.get("recipeDiscovery"))
        if discovery:
            group=pack["recipeDiscovery"]
            targets={"1.13-1.14.4":[9578258,9578256,9578254,9578190,9578184,9578183,9578181,9578179],
                     "1.15-1.15.2":[9578176,9578061,9578058],"1.16-1.16.1":[9578054,9578051],
                     "1.16.2-1.16.5":[9578047,9578010,9577994,9565064]}[group]
            expected={str(i):f"https://wiki.mcmods.esmp.app/mods/cinder-tyrant/?reward={i}#recipe-discovery" for i in ids}
            if (pack.get("ashesBackground") or pack["environments"]!=["Server"]
                    or ids!=set(targets) or parent!=targets[-1] or pack["discoveryRoutes"]!=expected
                    or pack["filename"]!=f'cinder-tyrant-recipe-discovery-0.0.1-mc{group}.zip'
                    or any(records[i][1]["loaders"] != ["Legacy Fabric" if i in (9578258,9578256,9578254) else "Fabric"] for i in ids)):
                raise ValueError(f"Check the Recipe Discovery downloads and guide for #{n}")
        ashes = owner["id"] == 1762839 and not discovery
        if ashes and any(records[i][1]["loaders"] != ["Fabric"] for i in ids):
            raise ValueError(f"Check the Fabric file list for #{n}")
        key = ("vesperwoodShelves" if shelves else "magnetRecipeBook" if magnet else "pricklyIronMining" if iron else "pricklyCandleReturn" if candle else "gemSmithing" if gem else "trappedChests" if trap else "glassTurning" if glazing else "paintedCopper" if painted else "distinctRecipes" if distinct else "pyriteArmor" if armor else "cinnabarDagger" if dagger else "masonryFixes" if masonry else "inkAndWool" if ink else "recipeDiscovery" if discovery else "ashesBackground" if ashes else "signalworksLampPlans" if lamps else "nameplates" if nameplate else "workshopOffcuts" if offcuts else "workshopTimber" if timber else "workshopBlueprints" if blueprints
               else "limestoneCuts" if cuts else "glassRefining" if glass else "seedNursery" if nursery else "mineralPacking" if mineral else "quarryRecovery" if recovery else "ropeLadderFix" if rope else "quarryPigments" if pigments else "limestoneRestoration")
        slot = "optionalDiscoveryId" if discovery else "optionalVesperwoodShelvesId" if shelves else "optionalMagnetRecipeId" if magnet else "optionalPricklyIronId" if iron else "optionalPricklyCandleId" if candle else "optionalGemSmithingId" if gem else "optionalTrapId" if trap else "optionalGlazingId" if glazing else "optionalPaintedId" if painted else "optionalDistinctId" if distinct else "optionalPyriteArmorId" if armor else "optionalDaggerId" if dagger else "optionalLimestoneCutsId" if cuts else "optionalGlassRefiningId" if glass else "optionalNurseryPackId" if nursery else "optionalNameplatesId" if nameplate else "optionalOffcutsId" if offcuts else "optionalTimberId" if timber else "optionalMineralId" if mineral else "optionalQuarryRecoveryId" if recovery else "optionalRopeLadderId" if rope else "optionalQuarryPigmentsId" if pigments else "optionalDataPackId"
        title, section = {
            "cinnabarDagger": ("Cinnabar Dagger","DAGGER_GUIDE"),
            "pyriteArmor": ("Pyrite Armor","ARMOR_GUIDE"),
            "magnetRecipeBook": ("Magnet Recipe Book","MAGNET_GUIDE"),
            "pricklyIronMining": ("Prickly Iron Mining","IRON_GUIDE"),
            "pricklyCandleReturn": ("Prickly Candle Return","CANDLE_GUIDE"),
            "gemSmithing": ("Gem Smithing","GEM_GUIDE"),
            "vesperwoodShelves": ("Vesperwood Shelves","SHELVES_GUIDE"),
            "masonryFixes": ("Masonry Fixes","MASONRY_GUIDE"),
            "trappedChests": ("Trapped Chest Recovery","TRAP_GUIDE"),
            "glassTurning": ("Glass Turning","GLAZING_GUIDE"),
            "paintedCopper": ("Painted Copper","PAINTED_GUIDE"),
            "distinctRecipes": ("Distinct Recipes","DISTINCT_GUIDE"),
            "inkAndWool": ("IDEAS Recipe Fixes","INK_GUIDE"),
            "recipeDiscovery": ("Recipe Discovery","DISCOVERY_GUIDE"),
            "ashesBackground": ("Ashes to Ashes", "ASHES_GUIDE"),
            "signalworksLampPlans": ("Signalworks Lamp Plans", "LAMP_PACK_GUIDE"),
            "nameplates": ("Workshop Nameplates", "NAMEPLATE_GUIDE"),
            "workshopOffcuts": ("Workshop Offcuts", "OFFCUTS_GUIDE"),
            "workshopTimber": ("Workshop Timber", "TIMBER_GUIDE"),
            "workshopBlueprints": ("Workshop Blueprints", "BLUEPRINT_GUIDE"),
            "limestoneCuts": ("Limestone Cuts", "CUTS_GUIDE"),
            "glassRefining": ("Glass Refining", "GLASS_GUIDE"),
            "seedNursery": ("Seed Nursery", "NURSERY_GUIDE"),
            "mineralPacking": ("Mineral Packing", "MINERAL_GUIDE"),
            "quarryRecovery": ("Quarry Recovery", "RECOVERY_GUIDE"),
            "ropeLadderFix": ("Rope Ladder Fix", "ROPE_GUIDE"),
            "quarryPigments": ("Quarry Pigments", "PIGMENTS_GUIDE"),
            "limestoneRestoration": ("Limestone Restoration", "LIMESTONE_GUIDE"),
        }[key]
        if any(records[i][1].get(slot) != n for i in ids):
            raise ValueError(f"Check the exact {title} file IDs")
        if (owner["id"] not in (1720494,WORKSHOP,1700328,1762839,1699936,1699926,1821928,1821831) or pack["channel"] != "Release" or not pack.get(key)
                or any(records[i][0]["id"] != owner["id"] for i in ids)
                or (blueprints and pack.get("edition") != "Complete")
                or ids != {parent, *pack["compatibleModFileIds"]} or pack["dependencies"]
                or combos != set(map(tuple,pack["staticPlatforms"])) or "testedPlatforms" in pack
                or pack["curseForgeGameVersions"] != records[parent][1]["gameVersions"]
                or {g for g,_ in combos} != set(pack["gameVersions"]) or {l for _,l in combos} != set(pack["loaders"])
                or site["RELEASE_DIGESTS"][str(n)] != pack["sha256"]):
            raise ValueError(f"Check world data pack #{n}")
        output[n] = dict(id=n, project=owner["id"], type="world", name=pack["name"],
            path=site["local_route"](owner), filename=pack["filename"], games=pack["gameVersions"],
            platforms=pack["staticPlatforms"], companions=sorted(ids), group=pack[key],
            url=checked(pack["downloadUrl"],n,"download"), details=checked(pack["pageUrl"],n,"files"),
            title=title, guide=site[section], bytes=pack["bytes"], sha256=pack["sha256"],
            hint=site["SHELVES_HINT"] if shelves else site["MAGNET_HINT"] if magnet else site["IRON_HINT"] if iron else site["CANDLE_HINT"] if candle else site["GEM_HINT"] if gem else "Trapped chests in " + site["trap_woods"](pack["trappedChests"]) + ". " + site["TRAP_HINT"] if trap else site["GLAZING_HINT"] if glazing else site["PAINTED_HINT"] if painted else site["DISTINCT_HINT"] if distinct else site["ARMOR_HINT"] if armor else site["DAGGER_HINT"] if dagger else site["CUTS_HINT"] if cuts else site["GLASS_HINT"] if glass else site["nursery_hint"](pack["seedNursery"]) if nursery else site["NAMEPLATE_HINT"] if nameplate else site["offcuts_hint"](pack["workshopOffcuts"]) if offcuts else site["TIMBER_HINT"] if timber else site["MINERAL_HINT"] if mineral else site["RECOVERY_HINT"] if recovery else site["ROPE_HINT"] if rope else site["MASONRY_HINT"] if masonry else site["INK_HINT"] if ink else site["discovery_hint"](pack) if discovery else site["ASHES_HINT"] if ashes else
                 (site["PIGMENTS_RECIPES"] + " The world host puts one matching Quarry Pigments ZIP, still closed, "
                  "in the world’s datapacks/ folder. Joining players skip this ZIP. Limestone Restoration is separate. "
                  "File checks only. In-game recipes are untested.") if pigments else
                 ("Standalone Signalworks and matching Core only. This pack gives 32 lamps distinct crafting layouts. "
                  "Skip it with Complete or Workshop Blueprints. The world host puts one matching ZIP, still closed, in the "
                  "world’s datapacks/ folder. Joining players skip this ZIP. File checks only. In-game recipes are untested.") if lamps else
                 ("Grand Workshop Complete only. This pack includes 32 lamp recipes and adds unlocks for 384 existing stonecutter recipes. "
                  "The world host puts one matching Blueprints ZIP in the world’s datapacks/ folder. "
                  "Joining players skip this ZIP. File checks only. In-game recipes are untested.") if blueprints else
                 "Adds cracked limestone brick slabs, stairs and walls. The world host puts one matching ZIP, still "
                 "closed, in the world’s datapacks/ folder. Joining a server? Skip this ZIP. Skip it if the cuts "
                 "are already available. File checks only. In-game recipes are untested.")
        if blueprints:
            affected = [i for i in site["BLUEPRINT_REPAIRS"] if i in ids]
            if affected:
                output[n]["recipeRepairs"] = {str(i):site["BLUEPRINT_FIX"] for i in affected}
        if discovery: output[n]["discoveryRoutes"] = pack["discoveryRoutes"]
        if trap: output[n]["trapRoutes"] = pack["trapRoutes"]
        if glazing: output[n]["glazingRoutes"] = pack["glazingRoutes"]
        if painted: output[n]["paintedRoutes"] = pack["paintedRoutes"]
        if distinct: output[n]["distinctRoutes"] = pack["distinctRoutes"]
        if cuts: output[n]["cutsRoutes"] = pack["cutsRoutes"]
        if glass: output[n]["glassRoutes"] = pack["glassRoutes"]
        if nursery: output[n]["nurseryRoutes"] = pack["nurseryRoutes"]
        if nameplate: output[n]["nameplateRoutes"] = pack["nameplateRoutes"]
        if offcuts: output[n]["offcutsRoutes"] = pack["offcutsRoutes"]
        if timber: output[n]["timberRoutes"] = pack["timberRoutes"]
        if mineral: output[n]["mineralRoutes"] = pack["mineralRoutes"]
        if recovery: output[n]["recoveryRoutes"] = pack["recoveryRoutes"]
    return output


def manifest(projects, site):
    files = {f["id"]: f for p in projects for f in p["files"]}
    groups, rows, builds, extras, libs = {}, {}, {}, {}, {}
    for p in projects:
        if site["label"](p["kind"]) != "Mod":
            continue
        slug = site["guide_slug"](p)
        for edition in (["Complete", "Core"] if p["id"] == WORKSHOP else [""]):
            key = slug + ("-" + edition.lower() if edition else "")
            name = p["name"] + (" " + edition if edition else "")
            groups[key] = dict(name=name, caption=CAPTIONS[key], art=site["cover_preview"](p)[0],
                               path=site["local_route"](p), guide=p["wikiUrl"])
            if not p["wikiUrl"].startswith("https://wiki.mcmods.esmp.app/mods/"):
                raise ValueError("Unexpected guide host")
            for game, loader, url, _, _ in site["card_downloads"](p, edition or None):
                i = int(url.split("/")[-1])
                f = files[i]
                if not loader or f["role"] != "Primary" or f["downloadUrl"] != checked(url, i, "download"):
                    raise ValueError(f"Check the selected release {i}")
                if any(f.get("runtimeProfile", "").startswith(n) and loader != n for n in ("Legacy Fabric", "Ornithe Fabric")):
                    raise ValueError(f"Wrong historical runtime on {i}")
                pair = rows.setdefault(game + "|" + loader, {})
                if key in pair:
                    raise ValueError(f"Duplicate selection for {key}")
                pair[key] = i
                required = []
                core = None
                for d in f["dependencies"]:
                    if d["relation"] in ("Includes", "Embedded library"):
                        continue
                    if d["relation"] != "Required dependency" or not d.get("fileId"):
                        raise ValueError(f"Review the dependencies on {i}")
                    target = d["fileId"]
                    details = checked(d["fileUrl"], target, "files")
                    if d["projectId"] == WORKSHOP:
                        core = target
                        continue
                    lib = dict(project=d["projectId"], name=d["fileLabel"], details=details,
                               url=checked(details.replace("/files/", "/download/"), target, "download"))
                    if target in libs and libs[target]["url"] != lib["url"]:
                        raise ValueError(f"Library collision on {target}")
                    libs.setdefault(target, lib)
                    required.append(target)
                if bool(core) != (slug.startswith("grand-workshop-") and not edition):
                    raise ValueError(f"Review standalone collections on {i}")
                optional = sorted({v for k, v in f.items() if k.endswith("PackId") and k not in ("optionalDataPackId","optionalNurseryPackId","archivedBottlePackId") and v not in (9975968,9975969)})
                for pack in optional:
                    extra = files[pack]
                    if extra["role"] != "Resource pack" or (game, loader) not in map(tuple, site["version_pairs"](extra)):
                        raise ValueError(f"Check the pack version on {i}")
                    extras[pack] = dict(name=extra["name"], url=checked(extra["downloadUrl"], pack, "download"),
                                        details=checked(extra["pageUrl"], pack, "files"))
                hint = []
                if f.get("runtimeProfile", "").startswith(("Legacy Fabric", "Ornithe Fabric")):
                    hint.append(f["runtimeProfile"])
                if f.get("runtimeVersion"):
                    hint.append(f["runtimeVersion"])
                hint.extend(f.get("java") or [])
                if f.get("environments") == ["Client"]:
                    hint.append("Client only")
                if i == 9127858:
                    hint.append("Tagged Server on CurseForge. The mod also allows clients.")
                if f["channel"] != "Release":
                    hint.append(f["channel"])
                builds[i] = dict(url=url, filename=f["filename"], hint=" · ".join(hint),
                                 required=required, optional=optional, core=core)
                for pack in list(optional):
                    if files[pack].get("porterToolbox"):
                        if f.get("fieldCasePackId") not in optional or "porterAlternative" in builds[i]:
                            raise ValueError(f"Check Porter icon choices for {i}")
                        optional.remove(pack)
                        builds[i]["porterAlternative"]=pack
    # Include packs used exclusively by older Mod releases in the file checker.
    # Keep optional installs on the matching builds selected above.
    for project in projects:
        if site["label"](project["kind"]) != "Mod":
            continue
        for parent in project["files"]:
            if parent["role"] != "Primary":
                continue
            for key, pack in parent.items():
                if key in ("optionalDataPackId","optionalNurseryPackId") or not key.endswith("PackId") or pack in extras:
                    continue
                extra = files[pack]
                if (extra["role"] != "Resource pack" or
                        not set(extra["gameVersions"]).intersection(parent["gameVersions"])):
                    raise ValueError(f"Check historical resource pack {pack}")
                extras[pack] = dict(name=extra["name"], url=checked(extra["downloadUrl"], pack, "download"),
                                    details=checked(extra["pageUrl"], pack, "files"))
    rules = {}
    for pair, options in rows.items():
        game, loader = pair.split("|")
        deps = {}
        for file in options.values():
            chosen = builds[file]
            if chosen["core"]:
                current = options["grand-workshop-core"]
                if chosen["core"] != current and not (
                        pair == "1.21.1|Forge" and current == 10018941 and chosen["core"] == 9858219
                        and file in (9971993, 9975843, 9982022)):
                    raise ValueError(f"Check the Core requirement for {file}")
            for dep in chosen["required"]:
                deps.setdefault(libs[dep]["project"], set()).add(dep)
        for project, pins in deps.items():
            if len(pins) <= 1:
                continue
            if (project != FABRIC or loader != "Fabric" or game not in SHARED or set(SHARED[game]) != pins):
                raise ValueError(f"Review conflicting dependencies on {pair}")
            rules[pair] = SHARED[game][1]
    def game_order(v):
        # Keep stable releases first, then previews ordered by release and development phase.
        preview = re.fullmatch(r"([0-9.]+) (Snapshot|Pre-Release|Release Candidate) ([0-9]+)", v)
        if not preview:
            return (1, site["natural"](v))
        phase = {"Snapshot": 0, "Pre-Release": 1, "Release Candidate": 2}
        return (0, site["natural"](preview[1]), phase[preview[2]], int(preview[3]))
    games = sorted({k.split("|")[0] for k in rows}, key=game_order, reverse=True)
    platforms = sorted({k.split("|")[1] for k in rows})
    return dict(projects=groups, rows=rows, builds=builds, libraries=libs, extras=extras, shared=rules,
                games=games, platforms=platforms)


def client_builds(data, projects):
    """Keep side decisions tied to the exact 328 mods, 73 libraries and 70 packs reviewed."""
    snapshot = {k: data[k] for k in ("pins", "rows")}
    content = json.dumps(snapshot, sort_keys=True, separators=(",", ":")).encode()
    if hashlib.sha256(content).hexdigest() != "0f3be730e19c41e6d1475957fcbe91ff9f49469e56ef47cf827f3af7733ad854":
        raise ValueError("Check mod and library entrypoints for both install locations")
    releases = {f["id"]: f for p in projects for f in p["files"]}
    client = {r["praseodymium"] for r in data["rows"].values() if "praseodymium" in r}
    for file_id in data["builds"]:
        # Companions 26.2 has a Server tag, but its Fabric manifest is universal.
        tags = ["Server"] if file_id == 9127858 else ["Client"] if file_id in client else ["Client", "Server"]
        if releases[file_id]["environments"] != tags:
            raise ValueError(f"Review the install location for {file_id}")
    return sorted(client)


def add_history(data, projects, site):
    """Recognize archived player JARs without making them download recommendations."""
    raw = (ROOT / "tools/previous-files.json").read_text(encoding="utf-8").encode()
    if hashlib.sha256(raw).hexdigest() != "6b4205ed8477ef07017beb2d55b014da4a740e74b162b936c1106c3fa6bd45a4":
        raise ValueError("Check previous files against public release evidence")
    previous = json.loads(raw)
    # External requirements from the exact published JARs, including nested
    # providers. A different edition's upgrade plan cannot prove these.
    raw = (ROOT / "tools/history-requirements.json").read_text(encoding="utf-8").encode()
    if hashlib.sha256(raw).hexdigest() != "9d6542a9c4133eff04c9eb74720165119d466b7d5074c92eb0ac38a336253bca":
        raise ValueError("Check historical dependency choices against the release archives")
    requirements = json.loads(raw)
    if previous.keys() != requirements.keys():
        raise ValueError("Missing or obsolete historical dependency choice")
    known = {}
    primary = {f["id"]: (p, f) for p in projects if site["label"](p["kind"]) == "Mod"
               for f in p["files"] if f["role"] == "Primary"}
    if set(map(int, previous)) != set(primary) - set(data["builds"]):
        raise ValueError("Check the previous releases when changing the primary picks")
    for n, pin in previous.items():
        p, f = primary[int(n)]
        key = site["guide_slug"](p)
        if p["id"] == WORKSHOP:
            # Early development files predate the Core/Complete split.
            key = key + "-" + f["edition"].lower() if f.get("edition") else None
        pairs = ["|".join(v) for v in site["version_pairs"](f)]
        if (not pairs or any(pair not in data["rows"] or
                             (key and key not in data["rows"][pair]) for pair in pairs)
                or not f["filename"].endswith(".jar")):
            raise ValueError(f"Check the edition and supported platforms for {n}")
        if key and any(primary[data["rows"][pair][key]][1]["date"] <= f["date"] for pair in pairs):
            raise ValueError(f"Check release order for {n}")
        deps = requirements[n]
        if (len(deps) != len(set(deps)) or any(not isinstance(i, int) or
                (i not in primary and i not in data["libraries"]) for i in deps)):
            raise ValueError(f"Unknown or repeated dependency for {n}")
        known[n] = dict(pin=pin, key=key, pairs=pairs, title=f["name"], path=site["local_route"](p))
    seen = {}
    for n, (size, digest) in (data["pins"] | previous).items():
        if (not 0 < size <= 32 * 1024 * 1024 or not re.fullmatch("[0-9a-f]{64}", digest)
                or (int(n) in primary and size != primary[int(n)][1]["bytes"])):
            raise ValueError(f"Invalid file identity for {n}")
        if digest in seen:
            raise ValueError(f"Ambiguous content for {n} and {seen[digest]}")
        seen[digest] = n
    data["history"] = known
    data["historicalRequirements"] = requirements


def add_pack_context(data, projects, site):
    """Keep catalog game versions and direct links, including earlier companion files."""
    files = {f["id"]: f for p in projects for f in p["files"]}
    owners = data["ownerByFile"]
    linked = {n: set() for n in data["extras"]}
    for mod, row in files.items():
        for key, pack in row.items():
            if key.endswith("PackId") and pack in linked:
                linked[pack].add(mod)
    for n, extra in data["extras"].items():
        pack = files[n]
        parent = pack["parentId"]
        # One project can ship distinct packs, e.g. German names and appliance icons.
        slots = [k for k, v in files[parent].items() if k.endswith("PackId") and v == n]
        if n == 10019478 and set(slots)=={"optionalPackId","floorMarkerArrowsPackId"}:
            # The original standalone releases retain their old catalog pointer.
            slots=["floorMarkerArrowsPackId"]
        games = pack["gameVersions"]
        if (len(slots) != 1 or owners.get(parent) != owners[n] or not games
                or not set(pack.get("compatibleModFileIds", [])) <= linked[n]
                or any(mod not in owners or files[mod]["role"] != "Primary"
                       or not set(games).intersection(files[mod]["gameVersions"]) for mod in linked[n])):
            raise ValueError(f"Check companion mod links and Minecraft versions for resource pack {n}")
        extra.update(games=games, companions=sorted(linked[n]), slot=slots[0])
        if pack.get("porterToolbox") or pack.get("porterFieldCase"):
            original=bool(pack.get("porterToolbox"))
            kind="toolbox" if original else "fieldCase"
            targets={i for i,f in files.items()if f["role"]=="Primary" and
                     (owners.get(i)==1700322 or owners.get(i)==WORKSHOP and f.get("edition")=="Complete") and
                     (f["gameVersions"][0]in games if original else
                      (f["gameVersions"]==["1.19.2"])==(pack["porterFieldCase"]=="1.19.2"))}
            profiles={i:f["toolboxComplete"] for i,f in files.items() if f.get(kind+"ClientPack")==n}
            routes={}
            pairs={}
            for i in sorted(targets):
                addon=owners[i]==1700322
                slug="grand-workshop-companions" if addon else "grand-workshop"
                slot=("optionalPackId" if addon else "porterToolboxPackId") if original else "fieldCasePackId"
                if files[i].get(slot)!=n:raise ValueError(f"Porter icon mismatch for #{i}")
                routes[str(i)]=f"https://wiki.mcmods.esmp.app/mods/{slug}/?toolbox={i}"+("&style=toolbox" if original else "")+"#porter-toolbox"
                pairs[str(i)]=files[i]["gameVersions"][0]+"|"+files[i]["loaders"][0]
            for i,target in profiles.items():
                if target not in targets or files[i].get("arrowComplete")!=target:
                    raise ValueError(f"Porter profile mismatch for #{i}")
                routes[str(i)]=routes[str(target)]
            flags={tuple(p)for p in site["version_pairs"](pack)}
            if (linked[n]!=targets or not targets or targets!={parent,*pack["compatibleModFileIds"]} or owners[n]!=WORKSHOP
                or slots!=["porterToolboxPackId" if original else "fieldCasePackId"]
                or flags!={tuple(v.split("|"))for v in pairs.values()} or pack["environments"]!=["Client"]
                or pack.get(kind+"Routes")!=routes or site["RELEASE_DIGESTS"][str(n)]!=pack["sha256"]
                or original and (set(pack["runtimeCompanions"])&set(pack["checkedCompanions"]) or
                    set(pack["runtimeCompanions"])|set(pack["checkedCompanions"])!=targets)
                or not original and ("testedPlatforms" in pack or flags!=set(map(tuple,pack["staticPlatforms"])))):
                raise ValueError(f"Check Porter releases for #{n}")
            extra[kind+"Routes"]=routes
            extra[kind+"Pairs"]=pairs
            extra[kind+"Hints"]={str(i):site["porter_art_hint"](pack,i) for i in targets}
            extra[kind+"Hints"].update({str(i):extra[kind+"Hints"][str(t)] for i,t in profiles.items()})
        if n==10009611 or pack.get("oreShapes"):
            # Mount the same 555 textures on the earlier release without offering a downgrade.
            targets={8904791,8909876,10003144}
            if (n!=10009611 or parent!=8909876 or owners[n]!=1699926 or slots!=["optionalOreShapesPackId"]
                or linked[n]!=targets or pack["compatibleModFileIds"]!=[8904791,10003144]
                or pack["role"]!="Resource pack" or pack["environments"]!=["Client"]
                or pack.get("runtimeCompanions")!=[8909876,10003144] or pack.get("checkedCompanions")!=[8904791]
                or games!=["1.20.1"] or pack["testedPlatforms"]!=[["1.20.1","Fabric"],["1.20.1","Quilt"]]
                or any(owners[i]!=owners[n] or files[i]["gameVersions"]!=games or
                       files[i]["loaders"]!=(["Quilt"] if i==10003144 else ["Fabric"]) for i in targets)
                or pack.get("oreShapes")!=dict(families=43,stoneBlocks=43,deepslateBlocks=32,packFormat=15)):
                raise ValueError(f"Check Ore Shapes releases for {n}")
        if art := pack.get("deepClusters"):
            targets={8904791,8909876,10003144}
            routes={str(i):f"https://wiki.mcmods.esmp.app/mods/more-ores-more-fun/?clusters={i}#deep-clusters" for i in sorted(targets)}
            if (parent!=8909876 or owners[n]!=1699926 or slots!=["deepClustersPackId"]
                    or linked[n]!=targets or targets!={parent,*pack["compatibleModFileIds"]}
                    or games!=["1.20.1"] or pack["environments"]!=["Client"]
                    or pack["curseForgeLoaders"]!=["Fabric"] or "testedPlatforms" in pack
                    or any(files[i]["gameVersions"]!=games or owners[i]!=owners[n] or
                           files[i]["loaders"]!=(["Quilt"] if i==10003144 else ["Fabric"]) for i in targets)
                    or pack["staticPlatforms"]!=[["1.20.1","Fabric"],["1.20.1","Quilt"]]
                    or pack.get("clusterRoutes")!=routes or art!=dict(textures=24,models=4,packFormat=15)):
                raise ValueError(f"Check Deep Clusters releases for {n}")
            extra["hint"]=("Deep Clusters scatters chips over four ores in the Nether and End. "
                           "It uses your active Netherrack and End Stone textures. "
                           "Enable the ZIP above the mod in Resource Packs. If you also use an exported cluster pack, put the one you want higher. "
                           "Checked offline. In-game appearance is untested.")
            extra["clusterRoutes"]=routes
        if art := pack.get("lensReadings"):
            targets = {8904791,8909876,10003144}
            if (parent!=8909876 or owners[n]!=1699926 or slots!=["optionalLensReadingsPackId"]
                    or linked[n]!=targets or targets!={parent,*pack["compatibleModFileIds"]}
                    or games!=["1.20.1"] or pack["environments"]!=["Client"]
                    or pack["curseForgeLoaders"]!=["Fabric"] or "testedPlatforms" in pack
                    or any(files[i]["gameVersions"]!=games or owners[i]!=owners[n] for i in targets)
                    or pack["staticPlatforms"]!=[["1.20.1","Fabric"],["1.20.1","Quilt"]]
                    or type(art.get("keys"))!=int or art["keys"]<34
                    or art!=dict(keys=art["keys"],language="en_us",packFormat=15)):
                raise ValueError(f"Check Lens Readings releases for {n}")
            extra["hint"] = ("Lens Readings clarifies the Prospector’s Lens messages in English (US). "
                             "Enable it above the mod in Resource Packs. Checked offline. In-game display is untested.")
            extra["lensReadingsGuide"] = "https://wiki.mcmods.esmp.app/mods/more-ores-more-fun/#lens-map"
        if art := pack.get("toolMarks"):
            targets = {8904791,8909876,10003144}
            if (parent!=8909876 or owners[n]!=1699926 or slots!=["optionalToolMarksPackId"]
                    or linked[n]!=targets or targets!={parent,*pack["compatibleModFileIds"]}
                    or games!=["1.20.1"] or pack["environments"]!=["Client"]
                    or pack["curseForgeLoaders"]!=["Fabric"] or "testedPlatforms" in pack
                    or any(files[i]["gameVersions"]!=games or owners[i]!=owners[n] for i in targets)
                    or pack["staticPlatforms"]!=[["1.20.1","Fabric"],["1.20.1","Quilt"]]
                    or art!=dict(textures=133,tools=84,weapons=49,models=0,packFormat=15)):
                raise ValueError(f"Check Tool Marks releases for {n}")
            extra["hint"] = ("Tool Marks changes the icons for 84 tools, 21 swords and 28 daggers. "
                             "English tooltips and guide pages now explain mining levels. "
                             "Enable it above the mod in Resource Packs. It works alongside Ore Shapes and Cut Blocks. "
                             "In-game appearance is untested.")
            extra["toolMarksGuide"] = "https://wiki.mcmods.esmp.app/mods/more-ores-more-fun/#tool-marks"
        if art := pack.get("storageBlocks"):
            targets = {8904791,8909876,10003144}
            if (parent!=8909876 or owners[n]!=1699926 or slots!=["optionalStoragePackId"]
                    or linked[n]!=targets or targets!={parent,*pack["compatibleModFileIds"]}
                    or games!=["1.20.1"] or pack["environments"]!=["Client"]
                    or pack["curseForgeLoaders"]!=["Fabric"] or "testedPlatforms" in pack
                    or any(files[i]["gameVersions"]!=games or owners[i]!=owners[n] for i in targets)
                    or pack["staticPlatforms"]!=[["1.20.1","Fabric"],["1.20.1","Quilt"]]
                    or art!=dict(blocks=49,alloys=6,textures=487,models=0,packFormat=15)):
                raise ValueError(f"Check Cut Blocks releases for {n}")
            extra["hint"] = ("Cut Blocks changes the 49 storage blocks, slabs, stairs and walls. Ore Shapes changes the ores. "
                             "Use either or both. Enable your ZIPs above the mod in Resource Packs. "
                             "Cut Blocks was checked offline. In-game appearance is untested.")
            extra["storageGuide"] = "https://wiki.mcmods.esmp.app/mods/more-ores-more-fun/#storage-blocks"
        if family := pack.get("toolFamily"):
            if family=="field":
                owner, slot, slug, anchor = 1700318, "fieldToolsPackId", "grand-workshop-cultivation", "cultivation-field-tools"
                parents = {"field-1.19.2":9366594,"field-1.20.1-26.3":9127740}
                description = ("Field Tools 0.0.2 gives the watering can and seed planter their own copper and oak finishes. "
                               "Disable Field Tools 0.0.1. If using both packs, put Field Tools above Tool Joints.")
            elif family=="joints":
                owner, slot, slug, anchor = WORKSHOP, "toolJointsPackId", "grand-workshop", "tool-joints"
                parents = {"joints-1.19.2":10707256,"joints-1.20.1-26.3":10717761}
                description = ("Tool Joints adjusts the mallet, rod and original watering can where installed. "
                               "It keeps your Workshop textures. Give Field Tools 0.0.2 priority for its copper finish.")
            else:
                raise ValueError(f"Unknown tool pack {n}")
            group = pack["toolGroup"]
            eligible = {i for i,f in files.items() if f["role"]=="Primary" and
                        (owners.get(i)==owner or family=="field" and owners.get(i)==WORKSHOP and f.get("edition")=="Complete")
                        and (f["gameVersions"]==["1.19.2"])==group.endswith("-1.19.2")}
            routes = {str(i):f"https://wiki.mcmods.esmp.app/mods/{slug}/?toolFile={i}#{anchor}" for i in eligible}
            listed, = pack["curseForgeGameVersions"]
            if (parents.get(group) != parent or slots != [slot] or "testedPlatforms" in pack or eligible != linked[n]
                    or eligible != {parent,*pack["compatibleModFileIds"]} or owners[n]!=owner or routes!=pack["toolRoutes"]
                    or pack["environments"]!=["Client"] or files[parent]["gameVersions"]!=[listed] or pack["curseForgeLoaders"]!=["Fabric"]
                    or set(games)!={files[i]["gameVersions"][0]for i in eligible}
                    or set(map(tuple,pack["staticPlatforms"]))!={(files[i]["gameVersions"][0],files[i]["loaders"][0])for i in eligible}):
                raise ValueError(f"Check tools and textures for {n}")
            extra["hint"] = description + " Enable the ZIP in Resource Packs. CurseForge lists Fabric " + listed + ". Files checked offline. In-game appearance is untested."
            extra["toolRoutes"] = {key:url for key,url in routes.items() if int(key) in data["builds"]}
        if n in (9975968,9975969):
            extra["previousFieldTools"] = True
        if group := pack.get("grainGlaze"):
            known = {"1.19.2":10707256,"1.20.1-26.3":10717761}
            eligible = {i for i,f in files.items() if f["role"]=="Primary" and owners.get(i)==WORKSHOP
                        and (f["gameVersions"]==["1.19.2"])==(group=="1.19.2")}
            routes = {str(i):f"https://wiki.mcmods.esmp.app/mods/grand-workshop/?grainFile={i}#grain-and-glaze" for i in eligible}
            listed, = pack["curseForgeGameVersions"]
            if (known.get(group) != parent or slots != ["grainGlazePackId"] or "testedPlatforms" in pack
                    or eligible != {parent,*pack["compatibleModFileIds"]} or eligible != linked[n]
                    or pack["environments"] != ["Client"] or owners[n] != WORKSHOP or routes != pack["grainRoutes"]
                    or files[parent]["gameVersions"] != [listed] or pack["curseForgeLoaders"] != ["Fabric"]
                    or set(games) != {files[i]["gameVersions"][0] for i in eligible}
                    or set(map(tuple,pack["staticPlatforms"])) != {(files[i]["gameVersions"][0],files[i]["loaders"][0]) for i in eligible}):
                raise ValueError(f"Check Grain & Glaze releases for {n}")
            extra["hint"] = ("Grain & Glaze redraws 16 Workshop materials. Enable one ZIP above the mod in Resource Packs. "
                             "Your builds stay the same. CurseForge lists Fabric " + listed + ". Files checked offline. In-game appearance is untested.")
            extra["grainRoutes"] = {key:url for key,url in routes.items() if int(key) in data["builds"]}
        if pack.get("cinderCalls") and pack["cinderCalls"] != "1.20-26.3":
            reviewed = {
                '1.6.1-1.7.10': (9578413, (9578413, 9578425, 9578431, 9578433, 9578436, 9578443, 9578445, 9578449, 9578450, 9578457, 9578459, 9578461)),
                '1.8-1.8.9': (9578350, (9578350, 9578365, 9578371, 9578374, 9578382, 9578386, 9578389, 9578392, 9578393, 9578397)),
                '1.9-1.10.2': (9578301, (9578301, 9578310, 9578316, 9578320, 9578324, 9578329, 9578335, 9578342)),
                '1.11-1.12.2': (9578262, (9578262, 9578274, 9578277, 9578281, 9578284, 9578298)),
                '1.13-1.14.4': (9578179, (9578179, 9578181, 9578183, 9578184, 9578190, 9578254, 9578256, 9578258)),
                '1.15-1.16.1': (9578051, (9578051, 9578054, 9578058, 9578061, 9578176)),
                '1.16.2-1.16.5': (9565064, (9565064, 9577994, 9578010, 9578047)),
                '1.17-1.17.1': (9565216, (9565216, 9578196)),
                '1.18-1.18.2': (9564517, (9564512, 9564517, 9565179)),
                '1.19-1.19.2': (9564022, (9563945, 9564022, 9564329)),
                '1.19.3': (9563602, (9563602,)),
                '1.19.4': (9563363, (9563363,)),
            }
            expected_parent, targets = reviewed[pack["cinderCalls"]]
            combos = {(files[i]["gameVersions"][0], files[i]["loaders"][0]) for i in targets}
            listed, = files[parent]["gameVersions"]
            routes = {str(i): f"https://wiki.mcmods.esmp.app/mods/cinder-tyrant/?callsFile={i}#cinder-calls" for i in targets}
            if (parent != expected_parent or owners[n] != 1762839 or pack["environments"] != ["Client"]
                    or slots != ["optionalCinderCallsPackId"] or pack["callsRoutes"] != routes
                    or any(owners[i] != 1762839 or files[i]["role"] != "Primary" or i not in data["builds"] for i in targets)
                    or linked[n] != set(targets) or {parent, *pack["compatibleModFileIds"]} != set(targets)
                    or set(map(tuple, pack["staticPlatforms"])) != combos or len(combos) != len(targets)
                    or "testedPlatforms" in pack or len(set(pack["languageSettings"])) != 16
                    or pack["curseForgeGameVersions"] != [listed] or pack["curseForgeLoaders"] != ["Fabric"]
                    or set(games) != {game for game, loader in combos}
                    or set(pack["loaders"]) != {loader for game, loader in combos}):
                raise ValueError(f"Check historical Cinder Calls coverage on #{n}")
            extra["callsRoutes"] = routes
            extra["hint"] = ("Cinder Calls puts the action first in attack warnings in 16 language settings. "
                             "Enable this ZIP above the mod in Resource Packs. CurseForge lists Fabric "
                             + listed + ". Files checked offline. In-game display is untested.")
            if pack["cinderCalls"] == "1.6.1-1.7.10":
                extra["hint"] = ("Cinder Calls shortens chat warnings in 16 language settings. Keep chat visible. "
                                 "Enable this ZIP above the mod in Resource Packs. CurseForge lists Fabric 1.7.10. "
                                 "Use Ornithe Fabric on 1.7.9 and Legacy Fabric on the other listed versions. "
                                 "Files checked offline. In-game display is untested.")
        elif pack.get("cinderCalls") or pack.get("relicOutlines"):
            calls = bool(pack.get("cinderCalls"))
            slot = "optionalCinderCallsPackId" if calls else "optionalPackId"
            field, query, anchor = ("callsRoutes","callsFile","cinder-calls") if calls else ("outlineRoutes","outlineFile","cinder-relic-outlines")
            routes = {str(i):f"https://wiki.mcmods.esmp.app/mods/cinder-tyrant/?{query}={i}#{anchor}" for i in linked[n]}
            combos = {(files[i]["gameVersions"][0],files[i]["loaders"][0]) for i in linked[n]}
            if (owners[n]!=1762839 or pack["environments"]!=["Client"] or slots!=[slot] or pack[field]!=routes
                    or any(owners[i]!=1762839 or files[i]["role"]!="Primary" for i in linked[n])
                    or {parent,*pack["compatibleModFileIds"]}!=linked[n] or len(combos)!=29
                    or set(map(tuple,pack["staticPlatforms"] if calls else pack["testedPlatforms"]+pack["checkedPlatforms"]))!=combos
                    or len(linked[n])!=(59 if calls else 35)
                    or len(set(data["builds"]) & linked[n])!=29):
                raise ValueError(f"Check Cinder Tyrant client resource pack #{n}")
            if calls and (parent!=9862301 or len(set(pack["languageSettings"]))!=16 or pack["cinderCalls"]!="1.20-26.3"):
                raise ValueError(f"Check Cinder Calls coverage on #{n}")
            if not calls and (n!=9972876 or len(pack["checkedPlatforms"])!=10 or len(pack["checkedCompanions"])!=15):
                raise ValueError("Check Relic Outlines compatibility")
            extra[field] = routes
            extra["hint"] = (("Cinder Calls puts the action first in attack warnings and supports 16 language settings. "
                              "Use the unopened ZIP above the mod in Resource Packs. Choose your usual language. "
                              "File checks only. In-game display is untested.") if calls else
                             ("Cinder Relic Outlines gives the Heart, Kiln Shard and Sigil distinct borders. "
                              "Enable the ZIP above the mod in Resource Packs. See the guide for checks on your file."))
        if group := pack.get("cinderRelics"):
            targets = {9578397,9578393,9578392,9578389,9578386,9578382,9578374,9578371,9578365,9578350}
            routes = {str(i):f"https://wiki.mcmods.esmp.app/mods/cinder-tyrant/?relicFile={i}#cinder-relics" for i in targets}
            expected = {(files[i]["gameVersions"][0],"Legacy Fabric") for i in targets}
            if (group!="1.8-1.8.9" or parent!=9578350 or slots!=["cinderRelicsPackId"] or owners[n]!=1762839
                    or targets!=linked[n] or targets!={parent,*pack["compatibleModFileIds"]} or routes!=pack["relicRoutes"]
                    or pack["environments"]!=["Client"] or set(map(tuple,pack["staticPlatforms"]))!=expected
                    or pack["curseForgeLoaders"]!=["Fabric"] or pack["curseForgeGameVersions"]!=["1.8.9"]
                    or any(owners[i]!=1762839 or files[i]["loaders"]!=["Legacy Fabric"] or i not in data["builds"] for i in targets)):
                raise ValueError(f"Check Cinder Relics for {n}")
            extra["hint"] = ("Cinder Relics fixes the Heart and Sigil models. Enable it above the mod. "
                             "The original textures, health, HUD and drops stay the same. "
                             "CurseForge lists Fabric 1.8.9. All ten Legacy Fabric 1.8 releases were checked offline. In-game rendering is untested.")
            extra["relicRoutes"] = routes
        if group := pack.get("climbJoinery"):
            known = {"1.19.2":10707256,"1.20.1-26.3":10717761}
            eligible = {i for i,f in files.items() if f["role"]=="Primary" and owners.get(i)==WORKSHOP and f.get("edition")=="Complete"
                        and (f["gameVersions"]==["1.19.2"])==(group=="1.19.2")}
            routes = {str(i):f"https://wiki.mcmods.esmp.app/mods/grand-workshop/?loftFile={i}#climbworks-loft" for i in eligible}
            listed, = pack["curseForgeGameVersions"]
            if (known.get(group) != parent or slots != ["climbJoineryPackId"] or "testedPlatforms" in pack
                    or eligible != {parent,*pack["compatibleModFileIds"]} or eligible != linked[n]
                    or pack["environments"] != ["Client"] or owners[n] != WORKSHOP or routes != pack["loftRoutes"]
                    or files[parent]["gameVersions"] != [listed] or pack["curseForgeLoaders"] != ["Fabric"]
                    or set(games) != {files[i]["gameVersions"][0] for i in eligible}
                    or set(map(tuple,pack["staticPlatforms"])) != {(files[i]["gameVersions"][0],files[i]["loaders"][0]) for i in eligible}):
                raise ValueError(f"Check Climbworks Joinery releases for {n}")
            extra["hint"] = ("Climbworks Joinery adds fittings to ladders, posts, platforms and rails in Complete. Enable one ZIP above the mod. "
                             "It works with Grain & Glaze. CurseForge lists Fabric " + listed + ". Files checked offline. In-game appearance is untested.")
            extra["loftRoutes"] = {key:url for key,url in routes.items() if int(key) in data["builds"]}


        if owners[n]==1720494:
            eligible={i for i,f in files.items() if owners.get(i)==1720494 and f["role"]=="Primary"
                      and len(f["gameVersions"])==len(f["loaders"])==1 and f["gameVersions"][0] in games}
            pairs={str(i):files[i]["gameVersions"][0]+"|"+files[i]["loaders"][0] for i in sorted(eligible)}
            routes={str(i):f"https://wiki.mcmods.esmp.app/mods/carry-quarry/?shapes={i}#material-shapes" for i in sorted(eligible)}
            runtime=set(pack.get("runtimeCompanions",[]))
            checked=set(pack.get("checkedCompanions",[]))
            valid={"|".join(p) for p in site["version_pairs"](pack)}
            if (not pack.get("materialShapes") or pack["role"]!="Resource pack" or slots!=["optionalPackId"]
                    or pack["environments"]!=["Client"] or set(pairs.values())!=valid or set(games)!={s.split("|")[0] for s in valid}
                    or not eligible or eligible!=linked[n] or eligible!={parent,*pack["compatibleModFileIds"]}
                    or pack.get("shapesRoutes")!=routes or checked & runtime or checked | runtime!=eligible
                    or any(files[i].get("optionalPackId")!=n for i in eligible)
                    or pack.get("sha256")!=site["RELEASE_DIGESTS"][str(n)]
                    or (n==9965246 and (10265204 not in checked or pack.get("checkedPlatforms")!=[["1.21","NeoForge"]]))
                    or (n==9965600 and 9979281 not in checked)):
                raise ValueError(f"Check Material Shapes links for #{n}")
            extra["shapesRoutes"]=routes
            extra["shapesPairs"]=pairs
            extra["shapesHints"]={str(i):site["shapes_hint"](pack,i,files[i]["loaders"][0]) for i in sorted(eligible)}
        if group := pack.get("floorMarkerArrows"):
            known = {"1.19.2":9366598, "1.20.1":9364813, "1.20.3-26.3":9862213}
            def marker_group(f):
                g=f["gameVersions"][0]
                return g if g in ("1.19.2","1.20.1") else "1.20.3-26.3"
            eligible = {i for i,f in files.items() if f["role"]=="Primary" and
                        (owners.get(i)==1700328 or owners.get(i)==WORKSHOP and f.get("edition")=="Complete") and marker_group(f)==group}
            profiles = {i:f["arrowComplete"] for i,f in files.items() if f.get("arrowClientPack")==n}
            options = {(files[i]["gameVersions"][0],files[i]["loaders"][0]) for i in eligible}
            routes = {}
            for i in eligible:
                slug="grand-workshop-signalworks" if owners[i]==1700328 else "grand-workshop"
                routes[str(i)]=f"https://wiki.mcmods.esmp.app/mods/{slug}/?arrows={i}#floor-marker-arrows"
            for i,jar in profiles.items():
                if jar not in eligible or i not in {f["id"] for p in projects if p["id"]==1700495 for f in p["files"]} or files[jar].get("edition")!="Complete":
                    raise ValueError(f"Check the pinned Complete file in Atelier #{i}")
                routes[str(i)]=routes[str(jar)]
            if (known.get(group)!=parent or slots!=["floorMarkerArrowsPackId"] or owners[n]!=1700328 or pack["arrowRoutes"]!=routes
                    or eligible!=linked[n] or eligible!={parent,*pack["compatibleModFileIds"]}
                    or pack["environments"]!=["Client"] or set(map(tuple,site["version_pairs"](pack)))!=options
                    or len(eligible)!={"1.19.2":7,"1.20.1":16,"1.20.3-26.3":86}[group]
                    or len(profiles)!={"1.19.2":0,"1.20.1":1,"1.20.3-26.3":6}[group]
                    or any(files[i].get("floorMarkerArrowsPackId")!=n for i in eligible)
                    or (n!=10019478 and "testedPlatforms" in pack)
                    or (n==10019478 and (pack["testedPlatforms"]!=[["1.20.1","Fabric"],["1.20.1","Quilt"]]
                        or set(pack["checkedCompanions"])!=eligible-{9364813,9984923}))):
                raise ValueError(f"Check Floor Marker Arrows on #{n}")
            extra["arrowRoutes"]=routes
            extra["hint"]=site["ARROWS_HINT"]
            extra["arrowChecked"]=site["ARROWS_CHECKED"]
        if pack.get("workshopGermanNames"):
            eligible = linked[n]
            profiles = {i for i,f in files.items() if f.get("germanClientPack")==n}
            options = {(files[i]["gameVersions"][0],files[i]["loaders"][0]) for i in eligible}
            routes = {str(i):f"https://wiki.mcmods.esmp.app/mods/grand-workshop/?germanFile={i}#use-german-names" for i in eligible | profiles}
            if (slots != ["germanNamesPackId"] or owners[n]!=WORKSHOP or pack["germanRoutes"]!=routes
                    or pack["environments"]!=["Client"] or set(map(tuple,site["version_pairs"](pack)))!=options
                    or eligible!={parent,*pack["compatibleModFileIds"]} or len(eligible)!=(18 if n==9982455 else 257)
                    or len(profiles)!=(0 if n==9982455 else 7)
                    or any(files[i]["role"]!="Primary" or not files[i]["filename"].endswith(".jar") for i in eligible)
                    or any(files[i]["role"]!="Primary" or not files[i]["filename"].endswith(".zip") for i in profiles)
                    or set(pack["seatFallback"])!=eligible & {10705756,10705772,10707256}):
                raise ValueError(f"Check German language resources on #{n}")
            active = sorted((eligible & set(data["builds"])) | profiles)
            extra["germanRoutes"] = {str(i):routes[str(i)] for i in active}
            extra["seatFallback"] = list(pack["seatFallback"])
            extra["hint"] = site["GERMAN_HINT"]
        if pack.get("hearthworksIcons"):
            door = {9969375:10723721,9969241:10723723}[n]
            eligible = linked[door]
            options = {(files[i]["gameVersions"][0],files[i]["loaders"][0]) for i in eligible}
            routes = {str(i):f"https://wiki.mcmods.esmp.app/mods/grand-workshop-hearthworks/?applianceFile={i}#appliance-icons" for i in eligible}
            gui = sorted(i for i in eligible if tuple(map(int,files[i]["gameVersions"][0].split("."))) >= (1,21,4))
            if (slots != ["optionalPackId"] or owners[n]!=WORKSHOP or eligible!=linked[n]
                    or pack["applianceRoutes"]!=routes or gui!=pack["guiOnly"]
                    or pack["environments"]!=["Client"] or set(map(tuple,site["version_pairs"](pack)))!=options
                    or eligible!={parent,*pack["compatibleModFileIds"]} or len(eligible)!=(8 if n==9969375 else 119)):
                raise ValueError(f"Check Appliance Icons coverage on #{n}")
            active = sorted(eligible & set(data["builds"]))
            extra["applianceRoutes"] = {str(i):routes[str(i)] for i in active}
            extra["applianceHints"] = {str(i):site["appliance_hint"](pack,files[i]) for i in active}
        if "glassTurningNames" in pack or "glazingNamesPackId" in slots:
            group=pack.get("glassTurningNames")
            eligible=linked[n]
            routes={str(i):f"https://wiki.mcmods.esmp.app/mods/ideas-workshop/?glazingFile={i}#glass-turning" for i in eligible}
            if ({"1.19.2":9366573,"1.20.1-26.3":9858754}.get(group)!=parent or owners[n]!=1699936
                    or slots!=["glazingNamesPackId"] or len(eligible)!=(1 if parent==9366573 else 43)
                    or pack["compatibleModFileIds"]!=sorted(eligible-{parent}) or pack.get("glazingNamesRoutes")!=routes
                    or pack["environments"]!=["Client"] or pack["role"]!="Resource pack" or pack["channel"]!="Release"
                    or pack["filename"]!=f"ideas-glass-turning-names-0.0.1-mc{group}.zip" or pack["dependencies"]
                    or pack["curseForgeGameVersions"]!=files[parent]["gameVersions"] or pack["curseForgeLoaders"]!=["Fabric"]
                    or pack["sha256"]!=site["RELEASE_DIGESTS"][str(n)] or pack["bytes"]<1
                    or pack["loaders"]!=["Fabric"] or pack["staticPlatforms"]!=[[g,"Fabric"]for g in games]
                    or any(owners[i]!=1699936 or files[i]["loaders"]!=["Fabric"] or not files[i].get("optionalGlazingId") for i in eligible)):
                raise ValueError(f"Check Glass Turning Names links for #{n}")
            extra["hint"]=site["GLAZING_NAMES_HINT"]
            extra["glazingNamesRoutes"]=routes
        if "waterRepair" in pack or "optionalWaterRepairPackId" in slots:
            eligible={9129820,9130209,9206160,9306448,9306512,9306605,9306658,9319090,
                      9319105,9319112,9319128,9319150,9346881,9347322,9425450,9425462}
            routes={str(i):f"https://wiki.mcmods.esmp.app/mods/ideas-workshop/?file={i}#bottle-and-dye-picker" for i in eligible}
            if (pack.get("waterRepair")!="1.21.4-26.3" or owners[n]!=1699936 or parent!=9425462
                    or slots!=["optionalWaterRepairPackId"] or eligible!=linked[n] or eligible.intersection(data["builds"])
                    or pack["compatibleModFileIds"]!=sorted(eligible-{parent}) or pack.get("waterRepairRoutes")!=routes
                    or pack["environments"]!=["Client"] or pack["role"]!="Resource pack" or pack["channel"]!="Release"
                    or pack["filename"]!="ideas-colored-water-repair-0.0.1.zip" or pack["dependencies"]
                    or pack["curseForgeGameVersions"]!=["26.3"] or pack["curseForgeLoaders"]!=["Fabric"]
                    or pack["sha256"]!=site["RELEASE_DIGESTS"][str(n)] or pack["bytes"]<1 or "testedPlatforms" in pack
                    or games!=["1.21.4","1.21.6","1.21.11","26.1","26.1.2","26.2","26.3"] or pack["loaders"]!=["Fabric"]
                    or pack["staticPlatforms"]!=[[g,"Fabric"]for g in games]
                    or any(owners[i]!=1699936 or files[i]["loaders"]!=["Fabric"] or files[i].get("optionalWaterNamesPackId") for i in eligible)):
                raise ValueError(f"Check earlier IDEAS water links for #{n}")
            extra["hint"]="For 16 earlier IDEAS files only. Keep the mod installed and enable the ZIP above IDEAS on your client. Disable Colored Water Names. Skip this repair with current releases."
            extra["waterRepairRoutes"]=routes
        if "paintedIcons" in pack or "paintedIconsPackId" in slots:
            eligible={9129820,9130209,9206160}
            routes={str(i):f"https://wiki.mcmods.esmp.app/mods/ideas-workshop/?paintedFile={i}#painted-copper-icons" for i in eligible}
            if (pack.get("paintedIcons")!="26.2-26.3" or owners[n]!=1699936 or parent!=9130209
                    or slots!=["paintedIconsPackId"] or eligible!=linked[n] or eligible.intersection(data["builds"])
                    or pack["compatibleModFileIds"]!=[9129820,9206160] or pack.get("paintedIconRoutes")!=routes
                    or pack["environments"]!=["Client"] or pack["role"]!="Resource pack" or pack["channel"]!="Release"
                    or pack["filename"]!="ideas-painted-copper-icons-0.0.1-mc26.2-26.3.zip" or pack["dependencies"]
                    or pack["curseForgeGameVersions"]!=["26.3"] or pack["curseForgeLoaders"]!=["Fabric"]
                    or pack["sha256"]!=site["RELEASE_DIGESTS"][str(n)] or pack["bytes"]<1
                    or games!=["26.2","26.3"] or pack["loaders"]!=["Fabric"]
                    or pack["staticPlatforms"]!=[[g,"Fabric"]for g in games]
                    or any(owners[i]!=1699936 or files[i]["loaders"]!=["Fabric"] for i in eligible)):
                raise ValueError(f"Check archived IDEAS model links for #{n}")
            extra["hint"]="For IDEAS #9129820, #9130209 or #9206160 only. Enable in Resource Packs above IDEAS on your client. Current releases already include these icons."
            extra["paintedIconRoutes"]=routes
        if "chimneyCaps" in pack or "chimneyCapsPackId" in slots:
            group=pack.get("chimneyCaps")
            legacy=group=="1.19.2"
            eligible={i for i,f in files.items() if f["role"]=="Primary" and
                      (owners.get(i)==1700638 or (owners.get(i)==WORKSHOP and f.get("edition")=="Complete")) and
                      (f["gameVersions"]==["1.19.2"])==legacy}
            pairs={(files[i]["gameVersions"][0],files[i]["loaders"][0]) for i in eligible}
            routes={str(i):f"https://wiki.mcmods.esmp.app/mods/grand-workshop/?chimneyFile={i}#chimney-caps" for i in eligible}
            listed="1.19.2" if legacy else "26.3"
            if (group not in ("1.19.2","1.20.1-26.3") or owners[n]!=WORKSHOP or parent!=(10707256 if legacy else 10717761)
                    or slots!=["chimneyCapsPackId"] or "testedPlatforms" in pack or len(eligible)!=(8 if legacy else 119)
                    or eligible!=linked[n] or eligible!=linked[10723721 if legacy else 10723723]
                    or pack["compatibleModFileIds"]!=sorted(eligible-{parent}) or pack.get("chimneyRoutes")!=routes
                    or pack["environments"]!=["Client"] or pack["role"]!="Resource pack" or pack["channel"]!="Release"
                    or pack["filename"]!=f"workshop-chimney-caps-0.0.1-mc{group}.zip" or pack["dependencies"]
                    or pack["curseForgeGameVersions"]!=[listed] or pack["curseForgeLoaders"]!=["Fabric"]
                    or pack["sha256"]!=site["RELEASE_DIGESTS"][str(n)] or pack["bytes"]<1
                    or set(games)!={g for g,l in pairs} or set(pack["loaders"])!={l for g,l in pairs}
                    or set(map(tuple,pack["staticPlatforms"]))!=pairs or len(pack["staticPlatforms"])!=len(pairs)
                    or pack["pageUrl"]!=f"https://www.curseforge.com/minecraft/mc-mods/grand-workshop/files/{n}"
                    or pack["downloadUrl"]!=f"https://www.curseforge.com/minecraft/mc-mods/grand-workshop/download/{n}"):
                raise ValueError(f"Check Chimney Caps coverage on #{n}")
            extra["hint"]=("Chimney Caps changes Hearthworks stacks and caps in four finishes. Keep Complete or standalone Hearthworks with its matching Core. "
                           "Put one unopened ZIP in resourcepacks/ and enable it above the mod on your client. "
                           "CurseForge lists Fabric "+listed+". File checks only. Appearance in Minecraft is untested.")
            extra["chimneyRoutes"]={key:url for key,url in routes.items() if int(key) in data["builds"]}
        if "workshopLabels" in pack or "workshopLabelsPackId" in slots:
            group=pack.get("workshopLabels")
            legacy=group=="1.19.2"
            eligible={i for i,f in files.items() if f["role"]=="Primary" and
                      owners.get(i)==WORKSHOP and f.get("edition")=="Complete" and
                      (f["gameVersions"]==["1.19.2"])==legacy}
            pairs={(files[i]["gameVersions"][0],files[i]["loaders"][0]) for i in eligible}
            routes={str(i):f"https://wiki.mcmods.esmp.app/mods/grand-workshop/?labelFile={i}#workshop-labels" for i in eligible}
            listed="1.19.2" if legacy else "26.3"
            if (group not in ("1.19.2","1.20.1-26.3") or owners[n]!=WORKSHOP or parent!=(10707256 if legacy else 10717761)
                    or slots!=["workshopLabelsPackId"] or "testedPlatforms" in pack or len(eligible)!=(5 if legacy else 82)
                    or eligible!=linked[n] or eligible!={i for i in linked[10739917 if legacy else 10739916] if owners[i]==WORKSHOP}
                    or pack["compatibleModFileIds"]!=sorted(eligible-{parent}) or pack.get("labelRoutes")!=routes
                    or pack["environments"]!=["Client"] or pack["role"]!="Resource pack" or pack["channel"]!="Release"
                    or pack["filename"]!=f"workshop-labels-0.0.1-mc{group}.zip" or pack["dependencies"]
                    or pack["curseForgeGameVersions"]!=[listed] or pack["curseForgeLoaders"]!=["Fabric"]
                    or pack["sha256"]!=site["RELEASE_DIGESTS"][str(n)] or pack["bytes"]<1
                    or set(games)!={g for g,l in pairs} or set(pack["loaders"])!={l for g,l in pairs}
                    or set(map(tuple,pack["staticPlatforms"]))!=pairs or len(pack["staticPlatforms"])!=len(pairs)
                    or pack["pageUrl"]!=f"https://www.curseforge.com/minecraft/mc-mods/grand-workshop/files/{n}"
                    or pack["downloadUrl"]!=f"https://www.curseforge.com/minecraft/mc-mods/grand-workshop/download/{n}"):
                raise ValueError(f"Check Workshop Labels coverage on #{n}")
            extra["hint"]=("Workshop Labels distinguishes ten pairs of blocks in Grand Workshop Complete. English Worktable Names can stay on. "
                           "Put one unopened ZIP in resourcepacks/ and enable it above other name packs. Choose English (US). "
                           "CurseForge lists Fabric "+listed+". File checks only. In-game labels are untested.")
            extra["labelRoutes"]={key:url for key,url in routes.items() if int(key) in data["builds"]}
        if group := pack.get("fireboxDoors"):
            known = {"1.19.2":9972749,"1.20.1-26.3":9967047}
            eligible = {int(i) for i in pack["fireboxRoutes"]}
            listed, = pack["curseForgeGameVersions"]
            if (known.get(group) != parent or slots != ["fireboxDoorsPackId"] or "testedPlatforms" in pack
                    or eligible != {parent,*pack["compatibleModFileIds"]} or eligible != linked[n]
                    or pack["environments"] != ["Client"] or owners[n] != 1700638
                    or files[parent]["gameVersions"] != [listed] or pack["curseForgeLoaders"] != ["Fabric"]
                    or set(games) != {files[i]["gameVersions"][0] for i in eligible}
                    or set(map(tuple,pack["staticPlatforms"])) != {(files[i]["gameVersions"][0],files[i]["loaders"][0]) for i in eligible}
                    or any(owners[i] != 1700638 and (owners[i] != WORKSHOP or files[i].get("edition") != "Complete") for i in eligible)):
                raise ValueError(f"Check Firebox Doors releases for {n}")
            extra["hint"] = ("Firebox Doors changes the four Hearthworks appliances. Enable this ZIP above the mod in Resource Packs. "
                             "Use one Firebox Doors ZIP. CurseForge lists Fabric " + listed + ". Artwork checked offline. In-game appearance is untested.")
            extra["fireboxRoutes"] = {key:url for key,url in pack["fireboxRoutes"].items() if int(key) in data["builds"]}
        if groups := pack.get("emberEggProfiles"):
            ids = {i for group in groups.values() for i in group["fileIds"]}
            listed = pack["curseForgeGameVersions"]
            if (parent != 9862301 or slots != ["emberEggPackId"] or "testedPlatforms" in pack
                    or not set(listed) <= set(games) or "26.3" not in listed
                    or set(groups) != set(games) or ids != linked[n] or pack["environments"] != ["Client"]
                    or any(files[i]["gameVersions"] != [game] or files[i]["loaders"] != ["Fabric"]
                           or owners[i] != 1762839 for game, group in groups.items() for i in group["fileIds"])):
                raise ValueError(f"Check the Cracked Ember Egg files for {n}")
            extra["hint"] = ("Cracked Ember Egg gives the spawn egg its own icon. Enable it above Fabric Mods "
                             "and other egg artwork in Resource Packs. CurseForge lists " + ", ".join(listed)
                             + ". File checks only. In-game appearance is untested.")
        if water := pack.get("waterNames"):
            static = water["staticProfiles"]
            tested = water["profiles"]
            assert set(games)==set(tested)|{v["game"] for v in static.values()}
            assert linked[n]=={row["fileId"] for row in tested.values()}|set(map(int,static))
            assert n==9985697 and len(tested)==9 and len(static)==15
            assert set(map(tuple,pack["testedPlatforms"]))=={(game,"Fabric") for game in tested}
            assert all(files[int(i)]["gameVersions"]==[row["game"]] and files[int(i)]["loaders"]==["Fabric"]
                       and row["reference"] in linked[n] and row["missingBlocks"]==24 for i,row in static.items())
            extra["staticIds"]=sorted(map(int,static))
        if profiles := pack.get("staticItemProfiles"):
            listed, = files[parent]["gameVersions"]
            if ("testedPlatforms" in pack or pack["curseForgeGameVersions"] != [listed]
                    or set(profiles) != set(games) or {i for r in profiles.values() for i in [r["fileId"],*r.get("archiveFileIds",[])]} != linked[n]
                    or linked[n] != {parent,*pack["compatibleModFileIds"]} or owners[n]!=1699936 or slots!=["archivedBottlePackId" if pack.get("bottleUpdate") else "optionalVanillaItemsPackId"]
                    or any(files[i]["gameVersions"] != [game] or files[i]["loaders"] != ["Fabric"] or owners[i]!=owners[n]
                           for game, r in profiles.items() for i in r.get("archiveFileIds",[]))
                    or any(files[row["fileId"]]["gameVersions"] != [game] for game, row in profiles.items())):
                raise ValueError(f"Check item artwork for {n}")
            extra["hint"] = (f"CurseForge lists {listed}. We checked the item files for these versions offline. "
                             "In-game appearance is untested. Enable the ZIP above other IDEAS artwork in Resource Packs.")
            extra["bottleRoutes"]={str(row["fileId"]):"https://wiki.mcmods.esmp.app/mods/ideas-workshop/?file="+str(row["fileId"])+"#bottle-and-dye-picker"
                                   for row in profiles.values()}
            if pack.get("bottleAccentLayers"):
                assert parent==9366573 and pack["englishWaterBlocks"]==24 and linked[n]=={9366573}
                extra["hint"] += " Includes 24 English colored water block names. Leave the separate Colored Water Names ZIP out of 1.19.2."
                if update := pack.get("bottleUpdate"):
                    assert n==10724189 and files[parent]["optionalVanillaItemsPackId"]==update
                    extra["bottleUpdate"]=update
                    extra["hint"]="Archived 0.0.1. Switch to 0.0.2 for the Starlight Potion fix. Enable only one version."
                else:
                    assert files[parent]["archivedBottlePackId"]==pack["replacesBottle"]==10724189
                    extra["hint"] += " Version 0.0.2 fills four missing Starlight Potion pixels. Disable 0.0.1 before enabling it."
            if pack.get("legacyItemPalette"):
                extra["hint"] += (" Use only one matching bottle and dye ZIP. Custom white dye and potion liquid "
                                  "textures can affect the colors.")


def add_export_ids(data, projects):
    """Match both CurseForge IDs. Never derive a project from a ZIP or JAR name."""
    ids = set(data["builds"]) | set(data["extras"]) | set(map(int, data["history"]))
    owners = {f["id"]: p["id"] for p in projects for f in p["files"] if f["id"] in ids}
    if set(owners) != ids or ids.intersection(data["libraries"]):
        raise ValueError("Check file IDs for exported profiles")
    data["ownerByFile"] = owners
    # Compare the declared file list only. The wiki separately verifies original pack ZIPs.
    pack = next(p for p in projects if p["id"] == 1700495)
    bundles = []
    for f in pack["files"]:
        if f["role"] != "Primary":
            continue
        game, = f["gameVersions"]
        loader, = f["loaders"]
        pair = game + "|" + loader
        runtime = f["runtimeVersion"].split()[-1]
        entries = []
        for dep in f["dependencies"]:
            file_id = dep["fileId"]
            if dep["relation"] != "Includes" or dep["projectId"] != owners.get(
                    file_id, data["libraries"].get(file_id, {}).get("project")):
                raise ValueError("Check Atelier manifest against catalog")
            entries.append(file_id)
        if not entries or pair not in data["rows"]:
            raise ValueError("Unexpected Atelier client setup")
        bundles.append(dict(id=f["id"], pair=pair, loaderId=loader.lower() + "-" + runtime, files=sorted(entries)))
    data["atelier"] = bundles


def carry_notes(data, projects):
    """Match the inspected releases only. A replacement JAR needs its own review."""
    checked = {
        9860852: ('1.19.2', 'Fabric', 'cc7127d48b34c158d27a9589fedb10446147fd246f587a370f639d1936cfe0c8'),
        9306071: ('1.19.2', 'Fabric', '4192c152db47437a012f1f1aa3e419942cbc92ff5e4932de4e26d6dc0fa23c1b'),
        9860923: ('1.20.1', 'Fabric', 'a9f62da0a01ca6a039e345b8df2bff1fdf86b15115e83c8f9e8f692f151cbe9a'),
        9237631: ('1.20.1', 'Fabric', '78baa4886caa0c7ac24857a713a86f2c6d788c532130864ccd96548ae30a36e5'),
        9966492: ('1.20.1', 'Quilt', '65b6550230b4d26f05ff42b3437943f72f44b3c20c25906dc58b7e1a4fbc62ed'),
        9973248: ('1.20.1', 'Forge', 'bc287fb0c586d7cb5bd35e8aa40fd2f95da222f4e8ddd480ba61e016083891ed'),
        9981852: ('1.20.3', 'Fabric', '86c89262e648a0d8dd0e597d7355e5eebd5c0047ef4f3560b87fe281160c8217'),
        9237500: ('1.20.3', 'Fabric', 'a92541acc1abcf4f0ceb83aa14155d1d76b42266d88e36ea28591f077cf8243e'),
        9981839: ('1.20.4', 'Fabric', '4f35fedf6a3579e9b34f1adbc77764541c1fe62a43167ac3e14e5954b6b8b6b0'),
        9237428: ('1.20.4', 'Fabric', '7ff608d9504f2ec8c9d05dd8c574731b75b22ec37c9d42cbedc8f1f7a23468c7'),
    }
    files = {f["id"]: f for p in projects if p["id"] == 1720494 for f in p["files"]}
    notes = {}
    for file_id, (game, loader, digest) in checked.items():
        key = str(file_id)
        file = files[file_id]
        pin = data["pins"].get(key) or data["history"][key]["pin"]
        if (file["role"] != "Primary" or file["gameVersions"] != [game] or
                file["loaders"] != [loader] or pin != [file["bytes"], digest]):
            raise ValueError(f"Review Carry & Quarry advice for file {file_id}")
        advice = ("Caravan links can fail in this build. Skip pairing animals and avoid "
                  "sneak-use on pack animals. Unload your bindle into a chest on land.")
        if game in ("1.19.2", "1.20.1"):
            advice += (" Boat upgrades can fail with a dispenser. Right-click the boat "
                       "with a banner, empty chest or empty barrel instead.")
        notes[file_id] = advice
    return notes


def bindle_notes(data, projects):
    """Only these Fabric files have a verified missing preview translation."""
    inspected = {
        9025143: ("26.3", 1334524, "fb908f0bce2a1ec094b5e91e13f6ddecec0434d4e7cbfb83269a8197eb302625"),
        9128694: ("26.3", 1336498, "01c2d7d835e58228a8d69c792251822ac736221cfb0a8381affda25356ea405b"),
        9129328: ("26.2", 1339983, "62724c82f1f61d21b1463f3b54af2e00ac3e531ebc162c97661ef9d399c8cd25"),
        9129933: ("1.21.11", 1323747, "3467436d14ab9d9a5f8c7f2290e2fb47d0154d4839a2b8a28a777c6a2f174d99"),
        9130056: ("26.1.2", 1340037, "d7960739a4772c6520ccd4c2d885d94ea9926fa00b4172164322042eabc7f979"),
        9130117: ("26.1", 1340034, "9a2b4baf21624516e9584b9a2a80194046a71cbd999cb2179f8cb9bdb3173ab9"),
        9130274: ("26.3", 1336736, "617d0d1eb6817a0d3d4336d15b3884fc26eb2a35beb292ded99e2baa8b1bb1f7"),
        9156169: ("26.3", 1342000, "a4da814073a22a9c6a2207e419c717199810884969645c37129d00d9d15f503e"),
        9156177: ("26.2", 1345249, "09ffb5fd0b85cbc7d5fd06d197dc98024a726d88a824400c17016184d3e336b1"),
        9156186: ("26.1.2", 1345303, "decba184dfdd6b1120ea5c3ee508a9b3fbe548fb7726753e4b1ca6aa9801aacd"),
        9156195: ("26.1", 1345300, "182ee6bed9466d9f1468933be1877932eaf7d30001da5d7d6014647ce2640f93"),
        9156206: ("1.21.11", 1328908, "b64dfd7c3784b38546408456742ea53daaedb3a7cc1f36be624b55a2e82aaf04"),
        9156518: ("1.21.6", 1333518, "9d38c89afd75600a3c6fa77bf5e4ddda8607cf2161c5d02692b2336ed71d4c1a"),
        9856531: ("26.3", 1342170, "4dc04c90691d5bf60ce20ddb926e72e09d4f40bce3c62bc59774a2ba60a0a92c"),
        9857299: ("26.2", 1345413, "8c44db0bd9e32856c1ba52341bd767e6e34250ced1e5c670c59902f8612c6db5"),
        9979281: ("1.21.11", 1332961, "ff6420c36efbc4576072d5cc1a556b3038bd2b5c6a997302aeeac0f7adb9c3f5"),
        9980008: ("26.1.2", 1345541, "48b6f3a2751707836dbbed8c0e4a273e5cd3ac9c17c27e72c77c5a29a2f43fab"),
        9980010: ("26.1", 1345538, "3235a251f8bf8dd66c0835f550dd2e984256d2f1011df04c9c79cce5365a9641"),
        9980052: ("26.1.1", 1345545, "489a11f4dfe87516b24b54c22df8e46da381208b3746c110e2aa03647701ea35"),
        9987370: ("1.21.6", 1340826, "435ce1b4d0b39ea67f9b209d122e8e1cc26383ec1bf33131c16f725781d081e8"),
    }
    players = {f["id"]: f for p in projects if p["id"] == 1720494 for f in p["files"]}
    notes = {}
    for file_id, (game, size, digest) in inspected.items():
        key = str(file_id)
        file = players[file_id]
        pin = data["pins"].get(key) or data["history"][key]["pin"]
        if (file["role"] != "Primary" or file["gameVersions"] != [game] or
                file["loaders"] != ["Fabric"] or file["bytes"] != size or pin != [size, digest]):
            raise ValueError(f"Recheck the bindle preview for file {file_id}")
        notes[file_id] = ("If a bindle shows item.container.more_items, the count is for stacks "
                          "beyond the nine shown. An older bindle with 11 stacks has 2 more.")
    return notes


def library_games(data):
    """Match reviewed library manifests to this exact set of Minecraft versions."""
    raw = (ROOT / "tools/library-games.json").read_text(encoding="utf-8").encode()
    pins = {str(k): data["pins"][str(k)] for k in data["libraries"]}
    reviewed = json.dumps([data["games"], pins], sort_keys=True, separators=(",", ":")).encode()
    if (hashlib.sha256(reviewed).hexdigest() != "5c2fd223aad807a6f03b7b45397c67e1d7e8a5457e838940597a2501f8133eab"
            or hashlib.sha256(raw).hexdigest() != "729caebe79812b26b32b2363be29ecf7b41b34eee2ef3644c7a043cef3cdaaab"):
        raise ValueError("Check library Minecraft requirements against the pinned JARs and game versions")
    table = json.loads(raw)
    for pair, row in data["rows"].items():
        game = pair.split("|")[0]
        for file_id in row.values():
            for library in data["builds"][file_id]["required"]:
                if str(library) in table and game not in table[str(library)]:
                    raise ValueError(f"Library {library} excludes {game} for file {file_id}")
    return table


def api_rules(data):
    """Match the audited mod, HUD and API files to this catalog, including historical versions."""
    keys = ('builds', 'pins', 'rows', 'history', 'libraryGames', 'libraries', 'serverFiles')
    snapshot = json.loads(json.dumps({k: data[k] for k in keys}))
    version = json.dumps(snapshot, sort_keys=True, separators=(",", ":")).encode()
    if hashlib.sha256(version).hexdigest() != '4d65af0a8a9cbc23df24394046992a9ee7e9c7d0f244320e53f6c67d55f0ad6a':
        raise ValueError("Recheck API requirements after catalog changes")
    table = {}
    for filename, digest in (
        ("library-rules.json", "6bf08d69315feb4705ccfd78412019f9e5cd6f08585ca91e05e325f6ecf5bfea"),
        ("hud-rules.json", "4994fda36eb2349c50da3c038a06e557f3756b680804fb5fe589d3bd2bf1e8dc"),
    ):
        raw = (ROOT / "tools" / filename).read_text(encoding="utf-8").encode()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError("Review API declaration evidence for " + filename)
        source = json.loads(raw)
        if table.keys() & source.keys():
            raise ValueError("Duplicate API requirement")
        table.update(source)
    mods = set(snapshot['builds']) | set(snapshot['history'])
    huds = {k for k, item in snapshot['serverFiles']['items'].items() if item['type'] == 'hud'}
    for release, rules in table.items():
        ids = [n for c in ('good', 'bad', 'wrongLoader', 'wrongProvider') for n in rules[c]]
        if (release not in mods | huds or not rules['good'] or len(set(ids)) != len(ids)
                or any(str(n) not in snapshot['libraries'] for n in ids)):
            raise ValueError("Review library choices for file " + release)
    return table


def export_loaders(data):
    """Align the earlier mod and HUD descriptors with the file pins checked by api_rules."""
    raw = (ROOT / "tools/export-loaders.json").read_text(encoding="utf-8").encode()
    if hashlib.sha256(raw).hexdigest() != "655be5773aeae7fa94e56f8df6e7ad2ab38edeb5004e183171358bca9dd5d0f6":
        raise ValueError("Check loader declarations on previous releases and HUDs")
    table = json.loads(raw)
    huds = {str(k) for k, item in data["serverFiles"]["items"].items() if item["type"] == "hud"}
    if set(table) != set(map(str, data["history"])) | huds:
        raise ValueError("Recheck export loader coverage")
    return table


def runtime_requirements(data):
    """Match the audited file IDs, published bytes and loader-specific choices before rendering."""
    content = (ROOT / "tools/runtime.json").read_text(encoding="utf-8").encode()
    if hashlib.sha256(content).hexdigest() != "e46614e94532ce163621699f0d4cd1d11982075d9c5df8a9e853d5f7f5490745":
        raise ValueError("Recheck loader and Java requirements for the current files")
    runtime = json.loads(content)
    if set(runtime["mods"]) != set(map(str, data["builds"])) or set(runtime["libraries"]) != set(map(str, data["libraries"])):
        raise ValueError("Check every primary mod and library before publishing")
    for pair, entries in runtime["overrides"].items():
        if not set(map(int, entries)) <= set(data["rows"][pair].values()):
            raise ValueError("Review the loader-specific requirements on " + pair)
    # Both dev.8 packages require a higher API than the current 26.3 Workshop files.
    for file_id, edition, digest in (
        (9127722, "complete", "0cd2823b141b02d8210042def95a40cac33aaab0d7b55951cca8d4b1c744cd2f"),
        (9127724, "core", "947e09fa51a8e0b4312e871cb270201906565f8e163191b41de95eb3fe31d071"),
    ):
        old = data["history"][str(file_id)]
        if (old["key"] != "grand-workshop-" + edition or old["pairs"] != ["26.3|Fabric"]
                or old["pin"][1] != digest):
            raise ValueError("Recheck archived Workshop API requirements")
    if (data["libraries"][9078180]["name"] != "Fabric API 0.162.0+26.3"
            or data["libraries"][8882089]["name"] != "Fabric API 0.160.5+26.3"
            or data["libraries"][8527200]["name"] != "Fabric API 0.156.1+26.3"):
        raise ValueError("Recheck Fabric API versions before publishing")
    # Examples from dedicated server logs matching the published Fabric-format JARs.
    # A recorded setup is not a loader bound. Never use these strings to accept an export.
    runtime["examples"] = {}
    for pair, number, api, library, digest, loader in (
        ('26.1.2|Quilt', 9740320, 8831744, 'Fabric API 0.155.3+26.1.2', 'b8dbd4e6fd5147fb090681a4e29d91974a200f5a80e09302f880ed03dcada14a', '0.30.2'),
        ('26.3|Quilt', 9751439, 8882089, 'Fabric API 0.160.5+26.3', 'd2c44f959a83eec99484b41fdf5847c7e1803a6a8a90242ec77f89c93803a23c', '0.30.2'),
    ):
        key = str(number)
        if (set(data["rows"][pair].values()) != {number}
                or data["pins"][key][1] != digest
                or runtime["overrides"][pair][key] != [25, None, None]
                or data["libraries"][api]["name"] != library
                or data["builds"][number]["required"] != [api]):
            raise ValueError("Recheck recorded Quilt setup for " + key)
        runtime["examples"][pair] = f"{loader} (guide setup)"
    return runtime


def workshop_notes(data):
    """Match published Workshop and Companions IDs to their reviewed bytes before showing tips."""
    path = ROOT / "tools/workshop.json"
    blob = path.read_text("utf-8").encode()
    if hashlib.sha256(blob).hexdigest() != "27c22c26604b4c4895648aac61282d7ed17f6938cb0c8a42e0c11c0b41a958ec":
        raise ValueError("Check Workshop advice before changing the file table")
    table = json.loads(blob)
    ids = {int(k) for k, owner in data["ownerByFile"].items() if owner in (WORKSHOP, 1700322) and k not in data["extras"]}
    if set(map(int, table)) != ids:
        raise ValueError("Review new Workshop profiles and editions")
    pins = {}
    for file_id in sorted(ids):
        if str(file_id) in data["pins"]:
            pins[str(file_id)] = data["pins"][str(file_id)]
        else:
            pins[str(file_id)] = data["history"][str(file_id)]["pin"]
    frozen = json.dumps(pins, sort_keys=True, separators=(",", ":")).encode()
    if hashlib.sha256(frozen).hexdigest() != "c778240ba2f982d776164ad2794f53b026fc386a4d5faae11c2777505156209a":
        raise ValueError("Review changes to the Workshop and Companions files")
    return table


def recycling_notes(data):
    """Use only the exact file identities checked by workshop_notes."""
    blob = (ROOT / "tools/recycling.json").read_text("utf-8").encode()
    if hashlib.sha256(blob).hexdigest() != "6863903be28343de4dfc6eaa26622ea5fc69aa3bb19a4fe8cabff66dd63d4c1f":
        raise ValueError("Check recycling behavior against the mod files")
    table = json.loads(blob)
    if set(table) != {key for key, row in data["workshop"].items() if row[0] != "addon"}:
        raise ValueError("Review Workshop recycling on each new file")
    return table


def hearth_notes(data):
    """Match the reviewed Hearthworks inputs, including the original Atelier manifests."""
    raw = (ROOT / "tools/hearth.json").read_text("utf-8").encode()
    if hashlib.sha256(raw).hexdigest() != "f35edc003a8ae3d6716f6fd5fa346803420345e8400b8abf0eeef32b119d60bb":
        raise ValueError("Check Hearthworks recipes, Core ranges and worktable guards")
    notes = json.loads(raw)
    ids = {str(k) for k, owner in data["ownerByFile"].items() if owner == 1700638 and k not in data["extras"]}
    pins = {k: data["pins"].get(k) or data["history"][k]["pin"] for k in ids}
    frozen = json.dumps([pins, data["atelier"]], sort_keys=True, separators=(",", ":")).encode()
    if hashlib.sha256(frozen).hexdigest() != "7de9ffaf979b85bb9fb5eca5b03135eddb301079a223d726b8fb02c3a12d6070":
        raise ValueError("Review Hearthworks releases and Atelier file lists")
    files = notes["files"]
    if ids != set(notes["cores"]) or ids != {k for k, row in files.items() if row[0] == "standalone"}:
        raise ValueError("Unexpected Hearthworks coverage")
    for pair, row in data["rows"].items():
        addon = row.get("grand-workshop-hearthworks")
        if addon and row.get("grand-workshop-core") not in notes["cores"][str(addon)]:
            raise ValueError("Check the Core requirement for " + pair)
    return notes


def workshop_pairs(data):
    """Accepted Core IDs per standalone release, reviewed against the original JARs."""
    raw = (ROOT / "tools/workshop-pairs.json").read_text("utf-8").encode()
    if hashlib.sha256(raw).hexdigest() != "3520be235945b8da4b7c1c498b63d18aa0cc2ca6d7841a78b5998d67d230559f":
        raise ValueError("Check standalone collection manifests and Core versions")
    pairs = json.loads(raw)
    ids = {str(k) for k, owner in data["ownerByFile"].items()
           if owner in (1700318, 1700322, 1700328, 1700457, 1700638) and k not in data["extras"]}
    cores = {k: v[1] for k, v in data["workshop"].items() if v[0] == "core"}
    pins = {k: data["pins"].get(k) or data["history"][k]["pin"] for k in ids | cores.keys()}
    if hashlib.sha256(json.dumps(pins, sort_keys=True, separators=(",", ":")).encode()).hexdigest() != "5f3e8d21b0361216e343ccc321252300b467788b6a0c366b84465e335c2a07d1":
        raise ValueError("Review updated collection and Core JARs")
    if set(pairs) != ids or len(cores) != 48:
        raise ValueError("Unexpected Workshop file set")
    active = {str(n): (pair, key) for pair, row in data["rows"].items() for key, n in row.items() if str(n) in ids}
    for n, allowed in pairs.items():
        target, key = active.get(n) or (data["history"][n]["pairs"][0], data["history"][n]["key"])
        choices = data["rows"][target]
        latest = str(choices[key])
        if not allowed or any(cores[str(c)] != target for c in allowed):
            raise ValueError("Missing or off-target Core for " + n)
        if choices["grand-workshop-core"] not in pairs[latest]:
            raise ValueError("Invalid replacement for " + n)
        if n in data["hearth"]["cores"] and sorted(data["hearth"]["cores"][n]) != allowed:
            raise ValueError("Core range disagrees with Hearthworks recipes")
    return pairs


def cinder_notes(data):
    """Only show a recipe and arena rule for reviewed Cinder Tyrant mod files."""
    table = json.loads((ROOT / "tools/cinder.json").read_text("utf-8"))
    ids = {str(k) for k, owner in data["ownerByFile"].items() if owner == 1762839 and k not in data["extras"]}
    if set(table) != ids:
        raise ValueError("Check Cinder Sigil and Heart recipes for new files")
    checked = {}
    for key, advice in table.items():
        pin = data["pins"].get(key) or data["history"][key]["pin"]
        checked[key] = [pin, advice]
    frozen = json.dumps(checked, sort_keys=True, separators=(",", ":")).encode()
    if hashlib.sha256(frozen).hexdigest() != "1501a007097276125833d4c69d82a4e9b186f8f183a5c7d90da4523a9f64b4ca":
        raise ValueError("Review Cinder Tyrant advice against the changed files")
    return table


def server_files(data, projects, site):
    """Keep server files and the optional client HUD separate from mod picks."""
    import runpy
    index = {f["id"]: (p, f) for p in projects for f in p["files"]}
    picker = runpy.run_path(str(ROOT / "tools/server_plan.py"))
    choices = picker["selections"]([f for _, f in index.values()], index, site)
    keys = {1823067: "c", 1822031: "h", 1822067: "u", 1822077: "u"}
    routes = []
    for plan in choices["plans"]:
        files = {keys[index[p["jar"]][0]["id"]]: [p["jar"], p["pack"]] for p in plan["picks"]}
        routes.append(dict(game=plan["game"], server=plan["server"], files=files))

    records = (ROOT / "tools/extra-files.json").read_text(encoding="utf-8").encode()
    if hashlib.sha256(records).hexdigest() != "023f6645479ee06b457714a27e5da0a64bda922aa7d414938edcc9cd9d884a52":
        raise ValueError("Recheck plugin, artwork and HUD digests against the released archives")
    pins = list(data["pins"].values()) + [h["pin"] for h in data["history"].values()]
    seen = {digest for _, digest in pins}
    items, combined = {}, []
    for row in json.loads(records):
        ident, digest = row["id"], row["sha256"]
        if not re.fullmatch(r"[a-f0-9]{64}", digest) or digest in seen or row["bytes"] < 1:
            raise ValueError("Invalid or duplicate file hash")
        seen.add(digest)
        if row["type"] == "combined":
            if ident is not None or not any(r["game"] == row["game"] and set(row["keys"]) <= r["files"].keys()
                                            for r in routes):
                raise ValueError("Unknown locally built artwork")
            combined.append(row)
            continue
        owner, file = index[ident]
        role = {("c", "Optional client HUD"): "hud", ("h", "Resource pack"): "art",
                ("c", "Resource pack"): "art"}.get((row["keys"], file["role"]))
        if file["role"] == "Primary":
            role = "art" if owner["id"] == 1822077 else "plugin"
        if (row["type"] != role or row["keys"] != keys[owner["id"]] or file["channel"] != "Release"
                or file["bytes"] != row["bytes"] or (file.get("sha256") and file["sha256"] != digest)
                or ident in items or ident in data["ownerByFile"] or ident in data["libraries"]):
            raise ValueError(f"Check file {ident} against its published project")
        item = dict(row, project=owner["id"], path=site["local_route"](owner), games=file["gameVersions"])
        if role == "hud":
            item["loader"], = file["loaders"]
        items[ident] = item
    for route in routes:
        for key, pair in route["files"].items():
            for ident, kind in zip(pair, ("plugin", "art")):
                file = items[ident]
                if (file["keys"] != key or file["type"] != kind or file["historical"]
                        or route["game"] not in file["games"]):
                    raise ValueError(f"Check server artwork for {ident}")
    return dict(items=items, combined=combined, routes=routes)


def server_exports(data):
    """Match exact local artwork exports without assigning any CurseForge file ID."""
    raw = (ROOT / "tools/cinder-server-exports.json").read_text(encoding="utf-8").encode()
    if hashlib.sha256(raw).hexdigest() != "0a2b8f63ab3f5439c8af7799516553f29d8ba4516bf83ed5d4ff49026bfa8765":
        raise ValueError("Recheck Cinder artwork exports against the guide and the generated ZIP files")
    sources = data["serverFiles"]
    seen = {f["sha256"] for f in [*sources["items"].values(), *sources["combined"],
                                 data["hudArtwork"], *data["dataPacks"].values()]}
    seen.update(digest for _, digest in data["pins"].values())
    seen.update(old["pin"][1] for old in data["history"].values())
    outputs = json.loads(raw)
    for row in outputs:
        keys, game = row["keys"], row["game"]
        routes = [r for r in sources["routes"] if r["game"] == game and set(keys) <= r["files"].keys()]
        engines = ["CraftBukkit" if r["server"] == "Bukkit" else r["server"] for r in routes]
        if keys == "c":
            inputs = {sources["items"][r["files"]["c"][1]]["sha256"] for r in routes}
        else:
            inputs = {f["sha256"] for f in sources["combined"] if f["game"] == game and f["keys"] == keys}
        if (set(row) != {"kind", "game", "keys", "engines", "source", "sha1", "sha256", "bytes"}
                or row["kind"] not in ("label", "outlined") or not keys.startswith("c")
                or (row["kind"] == "label" and (keys, game) != ("c", "1.21.6"))
                or row["sha256"] in seen or not re.fullmatch(r"[a-f0-9]{64}", row["sha256"])
                or not re.fullmatch(r"[a-f0-9]{40}", row["sha1"]) or row["bytes"] < 1
                or not routes or sorted(row["engines"]) != sorted(engines) or inputs != {row["source"]}):
            raise ValueError(f"Check the exported ZIP for {game} and {keys}")
        seen.add(row["sha256"])
    return outputs


def hud_libraries(data, projects):
    """Reuse the HUD release's per-game requirements, including shared JARs."""
    catalog = {f["id"]: f for p in projects for f in p["files"]}
    required = {}
    for ident, hud in data["serverFiles"]["items"].items():
        if hud["type"] != "hud":
            continue
        deps = catalog[ident]["dependencies"]
        if hud["loader"] != "Fabric":
            if deps:
                raise ValueError(f"Check the client libraries for HUD {ident}")
            continue
        api, = deps
        if api["projectId"] != 306612 or api["relation"] != "Required dependency":
            raise ValueError(f"Check Fabric API for HUD {ident}")
        by_game = {}
        for game in hud["games"]:
            row = api["filesByGame"][game] if "filesByGame" in api else api
            key = row["fileId"]
            lib = data["libraries"][key]
            if (lib["project"] != api["projectId"] or lib["details"] != row["fileUrl"]
                    or game not in data["libraryGames"][str(key)]):
                raise ValueError(f"Check dependency {key} for HUD {ident} on {game}")
            by_game[game] = key
        required[ident] = by_game
    return required


def build(projects, site):
    data = manifest(projects, site)
    data["dataPacks"] = data_packs(projects, site)
    pins = (ROOT / "tools/verified-files.json").read_text(encoding="utf-8").encode()
    if hashlib.sha256(pins).hexdigest() != "0c57d7d7f9042461b5b2204375cf5b342213fd0c4e128b4381505bb7b726d668":
        raise ValueError("Review updated files and shared libraries before publishing")
    data["pins"] = json.loads(pins)
    if set(map(int, data["pins"])) != set(data["builds"]) | set(data["libraries"]) | set(data["extras"]):
        raise ValueError("Recheck the file hashes")
    add_history(data, projects, site)
    # Fabric 1.1.0 uses the wrong advancement condition format on these four games.
    data["ashes"] = {"9563281": 9857763, "9563255": 9857766, "9563258": 9857370, "9563234": 9857328}
    for old, fixed in data["ashes"].items():
        prior = data["history"][old]
        pair, = prior["pairs"]
        if (prior["key"] != "cinder-tyrant" or not pair.endswith("|Fabric")
                or data["rows"][pair]["cinder-tyrant"] != fixed):
            raise ValueError(f"Check Ashes to Ashes on #{old} and #{fixed}")
    add_export_ids(data, projects)
    add_pack_context(data, projects, site)
    data["serverFiles"] = server_files(data, projects, site)
    data["hudArtwork"] = site["hud_artwork"]({f["id"]:(p,f) for p in projects for f in p["files"]})
    data["serverExports"] = server_exports(data)
    data["carryNotes"] = carry_notes(data, projects)
    data["carryUpgrade"] = site["CARRY_UPGRADE"]
    data["shulkerAdvice"] = site["SHULKER_ADVICE"]
    data["itemAdvice"] = site["ITEM_ADVICE"]
    data["worktableNames"] = site["WORKTABLE_NAMES"]
    for game, groups in data["shulkerAdvice"]["versions"].items():
        for key, ids in zip(("carry-quarry", "ideas-workshop"), groups, strict=True):
            for file_id in ids:
                old = data["history"].get(str(file_id), {})
                target = game + "|Fabric"
                if data["rows"].get(target, {}).get(key) != file_id and (
                    old.get("key") != key or old.get("pairs") != [target]
                ):
                    raise ValueError(f"Recheck the dye advice for file {file_id}")
    data["bindleNotes"] = bindle_notes(data, projects)
    data["runtime"] = runtime_requirements(data)
    data["libraryGames"] = library_games(data)
    data["apiRules"] = api_rules(data)
    data["exportLoaders"] = export_loaders(data)
    data["workshop"] = workshop_notes(data)
    data["recycling"] = recycling_notes(data)
    data["hearth"] = hearth_notes(data)
    data["workshopPairs"] = workshop_pairs(data)
    # The Companions file provides the kit recipe. The selected Core or Complete handles pickup.
    porter = site["PORTER_PROFILES"]
    included = {str(pack["id"]): [n for n in pack["files"] if str(n) in data["workshop"]]
                for pack in data["atelier"]}
    expected = {str(f["id"]) for p in projects for f in p["files"]
                if f["role"] == "Primary" and (p["id"] in (1700322, 1700495)
                or (p["id"] == 1700306 and f.get("edition") == "Complete"))}
    if set(porter) != expected:
        raise ValueError("Check the Porter release list")
    for key, row in porter.items():
        providers = data["workshopPairs"].get(key, included.get(key, [key]))
        if not providers:
            raise ValueError(f"No Porter provider for #{key}")
        for provider in providers:
            kind, pair, _, _, manual = data["workshop"][str(provider)]
            if (kind != ("core" if row["edition"] == "standalone" else "complete")
                    or pair != row["game"] + "|" + row["loader"]
                    or row["pickup"] != ("recipient" if manual else "thrower")):
                raise ValueError(f"Check Porter pickup on #{key} with #{provider}")
    data["porterUnlocks"] = [int(n) for n, v in porter.items() if v.get("oldUnlock")]
    # Shapeless versions share one grid across eight lamp shapes per finish.
    lamps = site["LAMP_PROFILES"]
    expected = {str(f["id"]) for p in projects for f in p["files"]
                if f["role"] == "Primary" and (p["id"] in (1700328, 1700495)
                or (p["id"] == 1700306 and f.get("edition") == "Complete"))}
    if set(lamps) != expected or any(v["mode"] not in ("shaped", "shapeless") for v in lamps.values()):
        raise ValueError("Check the crafting patterns for every Signalworks file")
    data["lampPatterns"] = [int(n) for n, v in lamps.items() if v["mode"] == "shaped"]
    data["cinder"] = cinder_notes(data)
    data["hudLibraries"] = hud_libraries(data, projects)
    data["clientOnly"] = client_builds(data, projects)
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace("&", "\\u0026")
    loaders = json.loads((ROOT / "tools/profile-loaders.json").read_text(encoding="utf-8"))
    for pair, pin in loaders.items():
        if pair not in data["rows"] or not re.fullmatch(r"\d+(?:\.\d+){1,2}\|(Fabric|Forge|NeoForge|Quilt)", pair):
            raise ValueError(f"Unknown profile target {pair}")
        prefix = pair.split("|")[1].lower() + "-"
        if not re.fullmatch(prefix + r"\d+(?:\.\d+){1,4}(?:-beta)?", pin):
            raise ValueError(f"Invalid primary loader {pin} for {pair}")
    body = (ROOT / "tools/installer.html").read_text(encoding="utf-8").replace("{{DATA}}", encoded)
    client = {"loaders": loaders, "manual": [], "beta": []}
    for project in projects:
        for f in project["files"]:
            if f["id"] not in data["builds"]:
                continue
            if "Client" not in f["environments"] or f["channel"] not in ("Release", "Beta"):
                client["manual"].append(f["id"])
            elif f["channel"] == "Beta":
                client["beta"].append(f["id"])
    body = body.replace("{{LOADERS}}", json.dumps(client, separators=(",", ":"), sort_keys=True))
    summary = "Choose Minecraft mods for one version and loader. Find their required libraries and download each file from CurseForge."
    html = site["page"]("Mod install planner", summary, "/install/", body)
    def asset(name):
        digest = hashlib.sha256((ROOT / "assets" / name).read_text(encoding="utf-8").encode()).hexdigest()[:12]
        return "/assets/" + name + "?v=" + digest
    html = html.replace(f'<script defer src="/assets/filter.js?v={site["FILTER_REVISION"]}"></script>',
                        f'<link rel="stylesheet" href="{asset("install.css")}"><script defer src="{asset("profile-archive.js")}"></script>'
                        f'<script defer src="{asset("profile-maker.js")}"></script><script defer src="{asset("install.js")}"></script>')
    if '/assets/filter.js' in html or '/assets/install.js?' not in html:
        raise ValueError("Check the generated planner scripts")
    out = ROOT / "install"
    out.mkdir(exist_ok=True)
    (out / "index.html").write_text(html, encoding="utf-8")
    return data
