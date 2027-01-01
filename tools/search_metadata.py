"""Server-rendered search snippets and linked data for the public download catalog."""
from html import escape
import json
import struct
from urllib.parse import urlsplit

BRAND = "Pixistone’s mods & packs"
HOME_TITLE = BRAND + " | Minecraft mod downloads"
HOME_DESCRIPTION = ("Download Minecraft mods, modpacks, resource packs and server plugins by Pixistone "
                    "(TurtleThePro820). Choose your game version and get the file on CurseForge.")

# Editorial summaries describe the project. Individual files and supported versions
# are deliberately left in the catalog, where they can change with each release.
DESCRIPTIONS = {
    "carry-quarry": "Download Carry & Quarry by Pixistone for Minecraft. Move supplies in bindles and cargo boats, build rope ladders and quarry limestone.",
    "cinder-tyrant": "Download Pixistone’s Cinder Tyrant boss mod for Minecraft. Learn the furnace knight’s three attacks and choose a CurseForge file for your game and loader.",
    "cinder-tyrant-server-edition": "Run the Cinder Tyrant boss fight on a Minecraft server. Pick the server plugin and matching resource pack for your version of Paper, Spigot or CraftBukkit.",
    "grand-workshop": "Download Grand Workshop for Minecraft. Compare Core and Complete, choose a loader and find building blocks, working furniture and five worktables.",
    "grand-workshop-atelier": "Download Grand Workshop Atelier, Pixistone’s Minecraft building modpack with 19 collections, working furniture, gardens and a copper Porter.",
    "grand-workshop-companions": "Add a copper Porter to Grand Workshop in Minecraft. Match the Companions add-on to Core and give your Porter cargo to carry.",
    "grand-workshop-cultivation": "Download Grand Workshop Cultivation for Minecraft. Match the add-on to Core to use refillable watering cans and reusable seed planters.",
    "grand-workshop-hearthworks": "Download Hearthworks for Grand Workshop Core. Choose a matching Minecraft version and loader for working furnaces, hearth ovens, stoves and chimneys.",
    "grand-workshop-passageways": "Build courtyard gates with hand and redstone controls in Minecraft. Download Grand Workshop Passageways and find the matching Core release.",
    "grand-workshop-signalworks": "Add 32 redstone lamps to your Minecraft builds. Download Grand Workshop Signalworks and match the add-on to Core for your game version.",
    "heedless-horticulture": "Download Heedless Horticulture by Pixistone for Minecraft. Explore Salty Marsh wetlands, grow thorny plants and craft reinforced spikes.",
    "heedless-horticulture-server-edition": "Download Heedless Horticulture for your Minecraft server. Find the plugin for thorny plants, salt harvesting and reinforced spikes.",
    "ideas-workshop": "Download IDEAS Workshop for Minecraft on Fabric. Build with colored glass, explore biomes and find the release that matches your game version.",
    "more-ores-more-fun": "Find the More Ores More Fun download for your Minecraft version. Prospect for ores, craft equipment and explore giant treehouses with Pixistone’s mod.",
    "praseodymium": "Download Praseodymium for Minecraft on Fabric. Get client-side visual optimizations, connected glass, zoom and building tools by Pixistone.",
    "useful-stuff-server-resources": "Download the Minecraft resource pack for Useful Stuff server tools. Match the pack to your server for item textures, slingshot animations and sound.",
    "useful-stuff-server-tools": "Download Useful Stuff for your Minecraft server. Find the matching plugin and resource pack for slingshots, ammunition, quivers and torch pouches.",
    "useful-stuff-tjtjklra529": "Get Useful Stuff Survival Tools by Pixistone for Minecraft. Pick your loader to download the mod with a flint slingshot, quivers and torch storage.",
}

TYPES = {
    "Mod": "Minecraft mod download",
    "Modpack": "Minecraft modpack",
    "Server plugin": "Minecraft server plugin",
    "Resource pack": "Minecraft resource pack",
}


def head(site, root, route, preview, *, projects=None, project=None):
    """Use only the public projects rendered on this page. Never index a filter state."""
    home = projects is not None
    if home == (project is not None) or home != (route == "/"):
        raise ValueError(f"Unexpected download page {route}")
    page_url = site + route
    image_path, alt = preview
    image = site + image_path
    png = (root / urlsplit(image_path).path.lstrip("/")).read_bytes()
    if png[:8] != b"\x89PNG\r\n\x1a\n" or png[12:16] != b"IHDR":
        raise ValueError(f"Expected a local PNG for {route}")
    width, height = struct.unpack(">II", png[16:24])
    creator = {"@id": site + "/#creator"}
    website = {"@id": site + "/#website"}
    page = {"@type": "CollectionPage" if home else "WebPage", "@id": page_url + "#page",
            "url": page_url, "isPartOf": website, "inLanguage": "en", "author": creator,
            "primaryImageOfPage": {"@type": "ImageObject", "contentUrl": image,
                                   "width": width, "height": height, "caption": alt}}
    graph = [{"@type": "Person", **creator, "name": "Pixistone", "alternateName": "TurtleThePro820"},
             {"@type": "WebSite", **website, "url": site + "/", "name": BRAND, "publisher": creator},
             page]
    if home:
        title, description = HOME_TITLE, HOME_DESCRIPTION
        entries = []
        for p in projects:
            if not p["files"]:
                continue
            url = site + "/projects/" + p["slug"] + "/"
            entries.append({"@type": "ListItem", "position": len(entries) + 1,
                            "name": p["name"], "url": url})
        page["mainEntity"] = {"@type": "ItemList", "name": "Minecraft downloads",
                              "numberOfItems": len(entries), "itemListElement": entries}
    else:
        name = project["name"]
        title = name + " | " + TYPES.get(project["kind"], "Minecraft downloads") + " | Pixistone"
        description = DESCRIPTIONS.get(project["slug"]) or project["summary"]
        page["breadcrumb"] = {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Minecraft downloads", "item": site + "/"},
            {"@type": "ListItem", "position": 2, "name": name, "item": page_url},
        ]}
        page["mainEntity"] = {"@type": "CreativeWork", "@id": page_url + "#project",
                              "name": name, "url": page_url, "author": creator,
                              "description": description, "image": image,
                              "genre": project["kind"], "sameAs": project["projectUrl"],
                              "about": {"@type": "VideoGame", "name": "Minecraft"}}
    page.update(name=title, description=description)
    structured = json.dumps({"@context": "https://schema.org", "@graph": graph},
                            ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    structured = structured.replace("&", r"\u0026").replace("<", r"\u003c").replace(">", r"\u003e")
    meta = [("property", "og:site_name", BRAND), ("property", "og:image:type", "image/png"),
            ("property", "og:image:width", width), ("property", "og:image:height", height),
            ("name", "robots", "max-image-preview:large"),
            ("name", "twitter:card", "summary_large_image" if width > height else "summary"),
            ("name", "twitter:title", title), ("name", "twitter:description", description),
            ("name", "twitter:image", image), ("name", "twitter:image:alt", alt)]
    markup = "".join(f'<meta {attr}="{key}" content="{escape(str(value), quote=True)}">' for attr, key, value in meta)
    return title, description, markup + '\n<script type="application/ld+json">' + structured + '</script>'

