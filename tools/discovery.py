"""Link previews and canonical discovery for the public download directory."""
from xml.etree import ElementTree as ET


def cover(slug, alt):
    return f"/assets/covers/{slug}.png", alt


QUARRY = cover("carry-quarry", "A red bindle tied to a wooden stick.")
TYRANT = cover("cinder-tyrant", "The Cinder Tyrant in black and gold armor against a fiery red background.")
SERVER = cover("cinder-tyrant-server-edition", "The Cinder Tyrant typing on a laptop beside a server rack.")
WORKSHOP = cover("grand-workshop", "A workshop mallet and a wooden offcut.")

# These public tools share the approved project artwork. File choices and local
# player data stay out of the preview, including on the four offline pages.
PREVIEWS = {
    "/cargo/": QUARRY,
    "/dodge/": TYRANT,
    "/fletching/": cover("useful-stuff-survival-tools", "Two torches in a leather pouch beside a dark hammer."),
    "/hotbars/": cover("praseodymium", "The white Praseodymium monogram on green."),
    "/hunt/": TYRANT,
    "/ideas/": cover("ideas-workshop", "A red mushroom behind a bottle of blue liquid."),
    "/inlays/": cover("more-ores-more-fun", "More Ores More Fun cover art"),
    "/install/": WORKSHOP,
    "/launch/": SERVER,
    "/pair/": SERVER,
    "/quarry/": QUARRY,
    "/quarry/trip/": QUARRY,
    "/resource-packs/": cover("useful-stuff-server-resources", "A hammer and paintbrush in a supply crate."),
    "/server-plugins/": SERVER,
    "/workshop/": WORKSHOP,
    "/workshop/room/": WORKSHOP,
}


def build(projects, site):
    """Include public pages only. Avoid indexing templates, exports and stale build files."""
    root, origin = site["ROOT"], site["SITE"]
    routes = ["/", "/collections/", "/horizon/", *PREVIEWS]
    routes.extend(site["local_route"](p) for p in projects if p["files"])
    if len(set(routes)) != len(routes):
        raise ValueError("Duplicate public download page")
    sitemap = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for route in sorted(routes):
        address = origin + route
        page = root / route.strip("/") / "index.html"
        head = page.read_text(encoding="utf-8").partition("</head>")[0]
        if f'<link rel="canonical" href="{address}">' not in head:
            raise ValueError(f"Check the canonical address for {route}")
        if route in PREVIEWS:
            image, alt = PREVIEWS[route]
            if not (root / image.lstrip("/")).is_file() or not alt or f'content="{origin}{site["cover_url"](image)}"' not in head:
                raise ValueError(f"Check the link preview for {route}")
        ET.SubElement(ET.SubElement(sitemap, "url"), "loc").text = address
    ET.indent(sitemap)
    xml = ET.tostring(sitemap, encoding="utf-8", xml_declaration=True)
    (root / "sitemap.xml").write_bytes(xml + b"\n")
    robots = f"User-agent: *\nDisallow: /tools/\n\nSitemap: {origin}/sitemap.xml\n"
    (root / "robots.txt").write_bytes(robots.encode("utf-8"))
