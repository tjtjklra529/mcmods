# Minecraft downloads

The download directory for Pixistone (TurtleThePro820) lives at [mcmods.esmp.app](https://mcmods.esmp.app/). Its [mod guides](https://wiki.mcmods.esmp.app/) share the same font and cover art.

The site serves ordinary HTML through GitHub Pages. Each file has a CurseForge download, changelog, Minecraft versions and loader information. Companion files link to the server or mod release they belong to. Search and filters run in the browser.

Try [Cinder Tyrant Fabric 1.21.6](https://mcmods.esmp.app/?q=Cinder+Tyrant+Fabric+1.21.6#projects) or [Grand Workshop Core Forge 1.21](https://mcmods.esmp.app/?q=Grand+Workshop+Core+Forge+1.21#projects). Typing the game and platform into the homepage search selects the same downloads and requirements as the menus. On a project page, try `Fabric 1.21.1` or `Neo Forge 1.21` for exact matches. For older game versions that double as mod versions, type `Minecraft 1.2.1`. You can also paste a filename or file ID. Run `node tools/check-search.cjs` with jsdom installed to check project search. Run `node tools/check-typed-platforms.cjs` with jsdom installed to compare the search results with the menus.

After updating the public file records in `catalog.json`, run `python tools/build.py` from the repository root and commit the regenerated pages with the catalog. Keep the existing `CNAME` for the custom domain. The font license is in `assets/fonts/orbitron-OFL.txt`.
