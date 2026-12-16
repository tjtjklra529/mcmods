# Minecraft downloads

The download directory for Pixistone (TurtleThePro820) lives at [mcmods.esmp.app](https://mcmods.esmp.app/). Its [mod guides](https://wiki.mcmods.esmp.app/) share the same font and cover art.

The site serves ordinary HTML through GitHub Pages. Each file has a CurseForge download, changelog, Minecraft versions and loader information. Companion files link to the server or mod release they belong to. Search and filters run in the browser.

Try [Cinder Tyrant Fabric 1.21.6](https://mcmods.esmp.app/?q=Cinder+Tyrant+Fabric+1.21.6#projects) or [Grand Workshop Core Forge 1.21](https://mcmods.esmp.app/?q=Grand+Workshop+Core+Forge+1.21#projects). Typing the game and platform into the homepage search selects the same downloads and requirements as the menus. On a project page, try `Fabric 1.21.1` or `Neo Forge 1.21` for exact matches. For older game versions that double as mod versions, type `Minecraft 1.2.1`. You can also paste a filename or file ID. Run `node tools/check-search.cjs` with jsdom installed to check project search. Run `node tools/check-typed-platforms.cjs` with jsdom installed to compare the search results with the menus.

After updating the public file records in `catalog.json`, run `python tools/build.py` from the repository root and commit the regenerated pages with the catalog. Keep the existing `CNAME` for the custom domain. The font license is in `assets/fonts/orbitron-OFL.txt`.

## Mod install planner

[Choose mods](https://mcmods.esmp.app/install/) and share the selected version and loader. The planner uses primary CurseForge files, exact dependency links and optional resource packs. Install checks happen locally in the browser. Review each new dependency combination against the relevant manifests before adding an exception. Keep Legacy Fabric and Ornithe Fabric distinct from regular Fabric. Run `node tools/check-installer.cjs` with jsdom after rebuilding the site.

## Checking files from an existing profile

Open [Check your setup](https://mcmods.esmp.app/install/#check) and choose JARs and ZIPs from one profile. The browser checks file length and SHA-256 locally, then offers plans for the Minecraft versions and loaders shared by recognized mods. The plan uses current picks. It does not install, update or remove files. Only choices made in the planner appear in share links.

Keep older primary mod checksums in `tools/previous-files.json` when refreshing the catalog. Review the project, edition, platform and byte identity of each file. Do not infer editions from filenames, resource packs or libraries. Run `node tools/check-owned.cjs` with jsdom after rebuilding.
