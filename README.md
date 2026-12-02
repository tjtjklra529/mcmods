# Minecraft downloads

The download directory for Pixistone (TurtleThePro820) lives at [mcmods.esmp.app](https://mcmods.esmp.app/). Its [mod guides](https://wiki.mcmods.esmp.app/) share the same font and cover art.

The site serves ordinary HTML through GitHub Pages. Each file has a CurseForge download, changelog, Minecraft versions and loader information. Companion files link to the server or mod release they belong to. Search and filters run in the browser.

After updating the public file records in `catalog.json`, run `python tools/build.py` from the repository root and commit the regenerated pages with the catalog. Keep the existing `CNAME` for the custom domain. The font license is in `assets/fonts/orbitron-OFL.txt`.
