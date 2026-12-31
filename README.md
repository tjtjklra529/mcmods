# Minecraft downloads

The download directory for Pixistone (TurtleThePro820) lives at [mcmods.esmp.app](https://mcmods.esmp.app/). Its [mod guides](https://wiki.mcmods.esmp.app/) share the same font and cover art.

The site serves ordinary HTML through GitHub Pages. Each file has a CurseForge download, changelog, Minecraft versions and loader information. Companion files link to the server or mod release they belong to. Search and filters run in the browser.

## Pick a version or loader first

Use **Download** and choose the Minecraft version directly from the menu, or drag the slider. The two controls stay in sync. Enable **Include previews** to see published snapshots. A game chosen in the filters or on a linked file takes priority. With no version selected, the picker favors the newest stable game with a Release for that edition and loader. Beta files stay available and carry a warning.

For a specific loader across versions, press **Loader first**. For example, choose Forge for [Cinder Tyrant](https://mcmods.esmp.app/projects/cinder-tyrant/) to see just its Forge versions. Use **Server first** on a plugin to match both the JAR and its resource pack to the server software. Press the same button again for the full version range.

If an edition, loader or preview change removes your version, the picker keeps downloads off until you choose a version or confirm the suggested replacement. Switching back before confirming restores your original version. Historical files and companion packs still have individual links.

## Find the download from a wiki link

Paste a link from the [wiki](https://wiki.mcmods.esmp.app/) into **Search projects and files**. A [Cinder Tyrant dodge guide](https://wiki.mcmods.esmp.app/mods/cinder-tyrant-server-edition/?mc=1.21.7&loader=Spigot&file=9984337&reward=9984337#dodge-map) opens the Spigot release for Minecraft 1.21.7. A [Workshop lamp design](https://wiki.mcmods.esmp.app/mods/grand-workshop-signalworks/?lampFile=10269615&mc=1.21&loader=Quilt&edition=Complete#lamp-bench) uses the Complete file it came from. A guide with just a game and platform filters the project list.

The catalog supplies the download URLs. The lookup checks file identifiers, game, loader, edition and paired Core. A conflict leaves the results empty so the player can review the choice. When updating guides, check tools/guide_links.py against the public wiki chapters and run `node tools/check-wiki-search.cjs` after rebuilding.

## Follow an older download

Open [Companions for Fabric 1.20.1](https://mcmods.esmp.app/projects/grand-workshop-companions/?q=9126883#file-9126883). The **Version guide** opens the same game and loader. Its installation table can show a newer compatible release. Use the original project page for the archived download and check its required Core there.

If a [shared setup lists two versions](https://mcmods.esmp.app/server-plugins/?game=1.20.1&game=1.21.8&loader=Paper#setup), choose the one you play. The site keeps the other filters. A project ID, project URL or older file can narrow plugin history. Choose **Show latest setup** to return to the current checklist for that server.

When checking a CurseForge export, the original Workshop and optional HUD releases can need a different Fabric API from the current checklist. The review still checks those requirements if your pack includes unrelated projects. Check third-party requirements separately.

Run `node tools/check-filter-choices.cjs`, `node tools/check-guide-handoff.cjs PATH_TO_WIKI_DIST` and `node tools/check-export-versions.cjs` with jsdom after catalog changes.

## Share a specific file

If a shared address names two files, the downloads page lists both releases for review. Choose the file for your setup to open its details. A number from another project links to its own page. Repeated filters and incompatible game, loader or edition choices also pause the download list. **Clear search and filters** starts over.

Try [two conflicting Cinder Tyrant releases](https://mcmods.esmp.app/projects/cinder-tyrant/?q=9862301&game=26.3&loader=Fabric#file-10231014). The choices should show Minecraft 26.3 and 1.21.8. Each opens a single release and its requirements. Only the original catalog supplies these destinations. Run `node tools/check-open-release.cjs` with jsdom after catalog changes.

Choose **Copy file link** next to the file’s version. Send the link to a friend or paste it into Search projects and files. [Cinder Tyrant for Fabric 1.21.8](https://mcmods.esmp.app/projects/cinder-tyrant/?q=10231014&game=1.21.8&loader=Fabric#file-10231014) opens the exact release with its requirements. Your friend can read the notes before choosing Download. If the browser blocks clipboard access, use the text field under the button.

The link keeps the selected game, loader or server and Grand Workshop edition. It omits free text and other URL parameters. The server, resource pack and Complete lists link back to the file’s own project. A file number that disagrees with the project, fragment or filters produces no search results.

Run `node tools/check-copy-file.cjs` and `node tools/check-shared-search.cjs` after rebuilding to verify copying, pasting, platform choices and blocked clipboard access. The tests use jsdom and a simulated clipboard.

The [public sitemap](https://mcmods.esmp.app/sitemap.xml) lists canonical project and tool pages. The link previews use the approved covers. Run `node tools/check-discovery.cjs` to validate these pages, their preview images and the crawler rules.

## Look up a project and a file together

Paste a line such as **Cinder Tyrant #9964750** into Search projects and files. A file name or a CurseForge file link also works. The project name, file, edition, game and loader must agree. On a project page, a file listed under **Also tested with** still belongs to the project that published it.

You can also search by mod ID. Try **gw_hearthworks**, **carryandquarry** or **cindertyrant**. Add **Paper** or **Fabric** when a plugin and mod share a name. Use **cindertyrant_server_hud** to find the optional client HUD.

After rebuilding, run `node tools/check-labeled-files.cjs` to check every catalog entry from the homepage and its project page. The labels come from the public catalog and the identifiers in `tools/launch-mods.json`.

## Switch editions

Choose the full mod or the server plugin on the Cinder Tyrant, Heedless Horticulture and Useful Stuff project pages. Useful Stuff also has a separate server resource pack. The links use exact published version and platform pairs. A missing version opens an explicitly labeled list of alternatives. Paste a sibling file ID or its CurseForge link to jump to that specific file. Players joining the Cinder Tyrant plugin can use a vanilla client. The optional Heart HUD is a separate client download.

The install planner also offers Grand Workshop Complete for game and loader combinations that lack a requested standalone collection. Preview it in the version finder or choose it on a matching plan. This replaces separate Workshop files only after the player asks. It keeps unrelated mods selected. Recheck the embedded module and file hashes whenever a new edition is added.

Run node tools/check-editions.cjs, node tools/check-hud-options.cjs and node tools/check-included-choice.cjs with jsdom after rebuilding.

## Read a launch log

Open [Launch help](https://mcmods.esmp.app/launch/) for one English log or crash report. The browser worker checks a local file or pasted excerpt. Only known categories, catalog references, line numbers and limited version data leave the worker. The copy button includes the suggested steps and public links. Players can keep the complete log private.

The page uses reviewed project IDs and package names from the published JARs. Recheck tools/launch-mods.json on new approvals. A package reference can appear far from the cause. The helper links a setup only for an exact game and loader selection and keeps the optional Cinder HUD separate from the plugin. Recheck tools/launch-libraries.json against direct, external dependencies on each current release. Leave bundled modules out. Launch help reads bare dependency IDs and named version mismatches. It shows the library for the current plan and resolves shared APIs across the affected mods. A library match does not establish which mod version is already installed. Run node tools/check-launch.cjs, node tools/check-launch-scan.cjs and node tools/check-launch-libraries.cjs after rebuilding.

## Check a download

[Identify a download](https://mcmods.esmp.app/#identify) checks a local JAR or ZIP against all indexed releases. It compares size and SHA-256, so a renamed file can still be identified. No file data leaves the device. When checking against a specific release, use **Identify this file** if the size differs and belongs to another known release. The result links to the original project and any related primary file. Source archives and server packs have distinct labels.

The local matcher uses a static table generated from public fields in the catalog and the verified release digests. It never uses a file name to decide a match. Run `node tools/check-file-recovery.cjs` to check the full index and the destination filters after a rebuild.

Players joining Cinder Tyrant Server Edition can [check the optional HUD and Fabric API together](https://mcmods.esmp.app/install/#check). The checker uses the selected HUD’s patches, even if the current plan targets a different game. For a HUD spanning two patches, install one API for the patch you play. Players who import a CurseForge profile get a HUD recommendation only when its loader version fits. A vanilla player can join without the HUD. Run `node tools/check-raw-hud.cjs` and `node tools/check-hud-target.cjs` after rebuilding.

For older Cinder Tyrant profiles, [Launch Help](https://mcmods.esmp.app/launch/) offers the exact Legacy Fabric or Ornithe Fabric download plan when there is a single matching edition. The Fabric Loader banner alone cannot confirm which edition is installed. Check the original instance and use a separate profile when switching.

Open **File details** for the release you downloaded. Choose **Check a download** and select the JAR or ZIP on your device. The page compares the size and SHA-256 with that release. A renamed file can still match. If it differs, check your Minecraft version and loader before downloading another copy. You can also copy the displayed SHA-256 to compare it yourself.

The browser reads the file locally and does not upload it. A match confirms the file contents for that release. For help choosing dependencies, use the [installation checker](https://mcmods.esmp.app/install/#check).

When adding releases, record a verified SHA-256 by CurseForge file ID in `tools/release-digests.json` or the catalog. Run `node tools/check-release-files.cjs` with jsdom to check the generated pages.

## Horizon and saved worlds

The [native Useful Stuff page](https://mcmods.esmp.app/horizon/) links the official Horizon catalog. It identifies the original 0.0.1 preview and revision 2 by file size and SHA-256, including renamed copies. A file match cannot tell you which package created your world. Keep both versions out of Java plans and CurseForge exports. The [world guide](https://wiki.mcmods.esmp.app/mods/useful-stuff-horizon/#identify-your-0-0-1-world-before-upgrading) explains the different item IDs.

The file list and installer show IDEAS dye and Useful Stuff ammunition guidance only for reviewed releases. Check the original item registrations and release behavior before extending the list in `tools/build.py`. Run `node tools/check-native.cjs` and `node tools/check-item-advice.cjs` with jsdom after rebuilding. You can provide the directory containing the two published .hmod files as a final argument to check-native.cjs to exercise both matches.

## Praseodymium video settings

The 14 reviewed Fabric players turn off VSync, set the frame limit to Unlimited and save both options during startup. The download cards, suggested installations, copied checklists, local file matches and required CurseForge export entries show this behavior for those exact file IDs. Source ZIPs receive no launch warning. Check any future player's startup routine before adding its ID to the list. See the [graphics guide](https://wiki.mcmods.esmp.app/mods/praseodymium/#adaptive-visuals-and-render-controls).

## Find a release

Try [Cinder Tyrant Fabric 1.21.6](https://mcmods.esmp.app/?q=Cinder+Tyrant+Fabric+1.21.6#projects) or [Grand Workshop Core Forge 1.21](https://mcmods.esmp.app/?q=Grand+Workshop+Core+Forge+1.21#projects). Typing the game and platform into the homepage search selects the same downloads and requirements as the menus. On a project page, try `Fabric 1.21.1` or `Neo Forge 1.21` for exact matches. For older game versions that double as mod versions, type `Minecraft 1.2.1`. You can also paste a filename or file ID. Run `node tools/check-search.cjs` with jsdom installed to check project search. Run `node tools/check-typed-platforms.cjs` with jsdom installed to compare the search results with the menus.

Try the [Cinder Heart HUD](https://mcmods.esmp.app/?q=Cinder+Heart+HUD+Fabric+1.21.1#projects) or [Paper resource packs](https://mcmods.esmp.app/?q=resource+pack+Paper+1.21.1#projects). Search for `source code` to see development archives. A mod version like `Cinder Tyrant 1.2.2` finds that release. Use `Minecraft 1.2.2` for the older game. The file details link opens the matching release and its installation notes.

After updating the public file records in `catalog.json`, run `python tools/build.py` from the repository root and commit the regenerated pages with the catalog. Keep the existing `CNAME` for the custom domain. The font license is in `assets/fonts/orbitron-OFL.txt`.

## Mod install planner

A shared checklist can contain two Minecraft versions, loaders, mod lists, install locations or Fabric API files. The planner waits for you to choose before it offers downloads. For example, [choose a player or server list](https://mcmods.esmp.app/install/?game=1.20.1&loader=Fabric&mods=cinder-tyrant,praseodymium&side=server&side=player#downloads). Praseodymium belongs on the player’s computer. Use **Copy plan link** after choosing to send the corrected setup.

Run `node tools/check-planner-link.cjs` to test recovery and reopening. Run `node tools/check-filter-anchor.cjs` to check searches where the requested file, project, version or edition disagrees with the link.

[Choose mods](https://mcmods.esmp.app/install/) and share the selected version and loader. The planner uses primary CurseForge files, exact dependency links and optional resource packs. Install checks happen locally in the browser. Review each new dependency combination against the relevant manifests before adding an exception. Keep Legacy Fabric and Ornithe Fabric distinct from regular Fabric. Run `node tools/check-installer.cjs` with jsdom after rebuilding the site.

The checklist, copied list and version finder show the loader and Java versions for the selected files. The export review checks the primary loader against recognized required and bundled mod files and Cinder Heart HUDs. It checks the suggested current selection separately. For instance, More Ores #8904791 accepts Fabric Loader 0.15.0. Its replacement #8909876 needs at least 0.16.9. The review cannot inspect the Java version in a launcher.

Keep the additional loader bounds for earlier releases and HUDs in `tools/export-loaders.json`. These use the last two fields of a runtime row. Check the release hash, direct descriptor and any embedded restrictions before changing either table. A missing native Quilt requirement remains unspecified. For a NeoForge beta, the numeric version followed by `-beta` precedes the stable version with the same numbers. Unrecognized suffixes need a manual check.

Try [Paper 1.21.1](https://mcmods.esmp.app/server-plugins/?q=Paper+1.21.1#setup) for a server checklist from typed search. Filter a project by loader and **Source** for editable ZIPs. A source without loader metadata uses the exact game and loader combinations of its parent release. Keep installer rows separate. Run the export loader, typed server and source filter tests alongside the runtime and planner suites.

Keep `tools/runtime.json` aligned with the reviewed primary and library files. Each row gives the Java level, the minimum loader version and the exclusive upper limit. Equal bounds mean an exact requirement. Null means no declared bound. Two Quilt choices use Fabric-format mods with no native Quilt version declaration. Resolve those cases by game and loader.

Run `node tools/check-runtime.cjs` after rebuilding. Recheck the older 26.3 Workshop files 9127722 and 9127724 before changing their API advice. Keep IDEAS Snapshot 6 separate from the final 26.3 release.

The file and export checks flag a library when its declared Minecraft range excludes the game. A replacement link refers to the current checklist. Optional manifest entries stay out of these checks unless their JAR is bundled. A file with no Minecraft constraint gets no compatibility verdict.

Keep `tools/library-games.json` in sync with the root Fabric or Quilt dependency declarations in the pinned library JARs. Each list covers the reviewed game versions allowed by that declaration. Five files omit a root constraint. When the game list changes, review the entire table before updating the input and table digests in `tools/installer.py`. Run `node tools/check-library-games.cjs` after rebuilding.

## File links and API versions

For Minecraft 26.3 on Fabric, Grand Workshop Complete #9127722 and Core #9127724 require Fabric API #9078180 from this catalog. A newer Workshop checklist may instead use #8882089. A wrong-game API warning gives separate links when the existing release needs a different file. For an older optional Core the warning states which choice changes the requirement. Run `node tools/check-original-libraries.cjs` to replay the old and current choices.

The transfer note for Carry & Quarry covers NeoForge #10265204 and #9974261. It recommends a small test transfer on protected servers. Verify later releases separately before extending that note.

Paste a CurseForge file or download link into the corresponding project, plugin or resource pack search. The download must belong to that project and match the active filters. On the homepage, [Grand Workshop Core for Forge 1.21](https://mcmods.esmp.app/?q=Grand+Workshop+Core+Forge+1.21#projects) keeps Core selected when opening the files or the planner. Searching for "boss" also finds Cinder Tyrant.

The setup check compares API requirements in the selected mods and Cinder Heart HUDs with the actual library files. For example, on Minecraft 1.20.1, Fabric API #5383715 can be used with Cinder Tyrant #9966262, but Grand Workshop Core #9854559 needs #8784061. The check names the incompatible files, shows a matching release when one exists, and keeps suggestions for current versions separate. It ignores optional entries unless the JAR is bundled in the export.

On Fabric 1.21.1, [check the mod and optional HUD together](https://mcmods.esmp.app/install/?game=1.21.1&loader=Fabric#check). Cinder Tyrant #9306432 uses Hearts for crafting. The optional Server Edition HUD cannot add equipping to that release. Files #9854895 and #9964750 include their own Heart row. File checks and exports look up the actual release even if the checklist offers a newer one. Run `node tools/check-hud-api.cjs` to check both paths. To use verified archives, run `node SITE/tools/check-hud-api.cjs SITE SITE/assets/install.js PROOF.json` from the directory that holds the inventory’s relative file paths.

Keep tools/library-rules.json and tools/hud-rules.json aligned with the reviewed files. Each row lists known matching releases and explicit conflicts by file number. Check the original manifest and its bundled providers, then test the exact Minecraft and loader combination before updating a row. A missing row gives no compatibility verdict. Run the file URL, edition link and API rule suites after rebuilding.

## Grand Workshop room planner

[Lay out a room](https://mcmods.esmp.app/workshop/room/) on a six by six grid with a second layer two blocks overhead. Search 528 pieces from all 17 collections or start from one of five rooms. Change the view, preview open gates and shutters, and switch the signals and hearths on or off. Copy the room link to keep both layers, the current piece, file, view, switches and recipe method. The materials link counts each occupied square once. It opens the recipe for your selected design if you placed it. Otherwise it opens the first occupied square’s recipe, checking the floor before the overhead layer. Changes to quantities on the recipe page stay separate from the room.

Choose a name under **Your pieces** to keep building on the layer where you placed it. If the design appears on both layers, the planner keeps your current editing layer. From Full view it uses the usual layer for that design.

Models and textures belong to Grand Workshop by Pixistone (TurtleThePro820). All rights reserved. Both tools share the same ordered catalog and file-specific models. Preserve all 528 positions, including the first 80 used by v1 links. A room uses v2 on both layers when either layer includes a newer design. Check variants and recipe routes against each new release. Run node tools/check-room.cjs with jsdom after changes.

## Grand Workshop materials

Open the [display wall](https://mcmods.esmp.app/workshop/?file=10266772&piece=gw_storage%3Awalnut_cabinet&list=v1.68x2.70x1.8x4&method=table#materials). Enter 3 gold ingots in **Have** and tick the other ingredients. **Copy missing items** gives you the one gold ingot still needed. Switching to the crafting table changes the four ingots to four finished Brass Blocks. The planner tracks those separately.

Counts follow a material when quantities, files or methods change on the page. A checked box sets the amount to the current requirement. Uncheck it to reset that count. Clear list also clears supplies, and Undo brings them back. Copy list and Copy list link always describe the full plan. Reloading starts with no supplies entered.

Six pairs share names and stonecutter ingredients. The room editor and materials list label those outputs with the collection name. Copied orders provide the exact item ID for stonecutting or the corresponding /workshop shape command for a worktable. Preserve the 528 original catalog positions and run node tools/check-design-labels.cjs with jsdom after changes.

Choose a [Complete file and design](https://mcmods.esmp.app/workshop/). Search 528 pieces across all 17 collections. Select a worktable or use direct recipes where available. The list picks the right station for each design and uses the layouts in your file. Five releases have distinct crafting layouts for storage, lamps and displays. Thirty-one have distinct furnace layouts.

Use **Copy list link** to share the file, recipe method and quantities. **Copy list** includes the totals and worktables. Saved lists for the original 80 designs still work. Try the courtyard example for a mixed order.

The link identifies designs by their original position in tools/pieces.json. Keep the v1 sequence stable when approving more files. Check new worktable costs and grid patterns against the actual JARs. Run node tools/check-pieces.cjs and node tools/check-piece-list.cjs with jsdom after rebuilding the site.

## Grand Workshop advice

The [Quick Play loot example](https://mcmods.esmp.app/launch/#forge-loot) applies to singleplayer on Minecraft 1.21 with Forge 51.0.33. Both Grand Workshop Core #10226483 and Complete #10226494 require that exact Forge build. The error occurred with Core and with Forge alone. The title screen route is a troubleshooting step. The menu checks covered dungeon loot only. Keep this hint off dedicated server checklists and recheck the file IDs in `tools/check-item-advice.cjs` after rebuilding.

The checklist, copied list, local file review and export review use the exact file IDs in `tools/workshop.json`. Each row contains the edition, Minecraft and loader pair, and flags for display buckets, respawn batches and manual Porter loading. A Core file requires the matching Companions add-on for Porter tips. Complete already includes the collection. Unlabelled builds never infer a Porter.

For new files, inspect the display callbacks and bundled Gallery blocks, the worktable respawn and load order, and the Porter activation, eligibility and path retry logic. Review historical releases separately. Update both the table and file hashes in `tools/installer.py`. Run `node tools/check-workshop-tips.cjs` after rebuilding.

## Cinder Tyrant first fight

Open **Cinder Tyrant · Summoning & rewards** on a matching checklist. One diagram shows how to place the nine ingredients. The text gives the same recipe, the spacing rule, how to dodge Furnace Volley and what the Heart does in that file. Copy list includes these notes after the downloads.

`tools/cinder.json` maps each reviewed mod file ID to its reward and spacing. Only equippable releases include a Kiln Shard and the interactive dodge map link. For local checks and exports, use the actual recognized file, including an earlier one. Never infer the reward from the newest file, a resource pack or the server plugin. Check both the file hash and advice when adding a release. Run `node tools/check-cinder-start.cjs` with the same jsdom installation as the other planner tests.

### Cinder Heart uses

On the [Cinder Tyrant download page](https://mcmods.esmp.app/projects/cinder-tyrant/), select your Minecraft version and loader. Choose **Equip for health** or **Crafting only** under **Heart use**. The filter applies to playable files. Clear it to see source archives and resource packs again. Each mod file shows what a Heart crafts.

[Read the Heart row](https://mcmods.esmp.app/projects/cinder-tyrant/#heart-row) uses the 16×16 item image from the published mod. The last visible icon groups Hearts after the first eight. Try nine, ten and twelve. In Survival or Adventure use the normal health bar to check missing HP.

The installer and file list share the reviewed file IDs in tools/cinder.json. Before adding a release, verify the item use, recipe, client row and any cap changes against the exact JAR. Run both check-cinder-start.cjs and check-heart-reader.cjs with jsdom.

## Cinder Hearts on a server

The [death calculator](https://mcmods.esmp.app/projects/cinder-tyrant-server-edition/#heart-odds) shows the chance of keeping an exact number of equipped Hearts. Try the individual 1.20.3 test outcomes or compare them with keepInventory. The [revival filter](https://mcmods.esmp.app/projects/cinder-tyrant-server-edition/?loader=Paper&revival=checked#files) selects ten Paper JARs with cancelled-death tests covering twelve game versions.

The 45 reviewed Server Edition JARs all restore a saved count after death. Equipping during the delay can spend an item without keeping its benefit. The server checklist carries that warning. File details list the damage sources for that JAR. All twelve published artwork packs contain the same 16×16 Heart used here.

When adding a plugin, check its actual reward listener and SHA-256 before extending tools/server-hearts.json. Only add Paper build numbers backed by early and late death cancellation tests. Recheck the per-Heart roll, fire causes, equipment timing and cap behavior. Keep the 1.20.3 examples attached to file 10020052. Run check-server-hearts.cjs and check-server-plan.cjs with jsdom.

## Hearthworks recipe grid

Each installation checklist with Hearthworks or Complete opens the recipe grid for the selected file. The link is included in copied plans. Local file checks use exact hashes. Export reviews use required file IDs and recognize all seven Atelier lists. A historic file and a suggested replacement can have different recipes.

Use a plain furnace at the worktable. Earlier Core and Complete releases can consume renamed furnaces. The installer checks the Core version separately from the recipe layout and flags eleven combinations that miss a version requirement even though their game and loader match.

Review the collection, Core dependency ranges, exact worktable ingredient checks and Atelier manifests before changing tools/hearth.json. Run node tools/check-hearth.cjs after rebuilding the site.

## Recycling in Grand Workshop

The worktable and recycling command share a batch size. To try one piece, use a plain piece, keep room for the return and run /workshop batch 1 before /workshop recycle. The command returns only the base material. Matching drops on the ground can merge, so let your Porter wait and use a chest to hand blocks to another player.

The installer checks 133 main files. A separate warning applies to 55 earlier builds that can recycle customized items. Only the matching Companions install or Complete gets the Porter advice. Run node tools/check-workshop-recycle.cjs with jsdom after changing the catalog.

## Moving an older Carry & Quarry world

Moving a world from 1.20.4 or earlier to 1.20.5 or later? Back it up first. Cargo can go missing during the upgrade. In the old version, empty bindles and boat holds into ordinary chests. Remove attached crates and sails. Upgrade a copy and check it after a restart.

The reminder appears once per plan, local file review or required exported mod. A library, pack or optional entry alone does not trigger it. Keep the existing file-specific precautions. Run `node tools/check-carry-upgrade.cjs` with jsdom after changing the catalog.

## Checking files from an existing profile

Open [Check your setup](https://mcmods.esmp.app/install/#check) and choose JARs and ZIPs from one profile. The browser checks file length and SHA-256 locally, then offers plans for the Minecraft versions and loaders shared by recognized mods. The plan uses current picks. It does not install, update or remove files. Only choices made in the planner appear in share links.

Keep older primary mod checksums in `tools/previous-files.json` when refreshing the catalog. Review the project, edition, platform and byte identity of each file. Do not infer editions from filenames, resource packs or libraries. Run `node tools/check-owned.cjs` with jsdom after rebuilding.

The existing-file check and CurseForge export review compare exact Grand Workshop collection and Core file IDs. For instance, Cultivation #9975842 requires Core 0.0.1. On Forge 1.20.1 the current pair is Cultivation #9983805 with Core #9983898. Back up the world and try the pair in a separate profile.

Review the original JAR manifests before updating `tools/workshop-pairs.json`. It lists acceptable Core IDs per standalone collection file. Preserve the existing profiles and check the new recommendations separately. Run `node tools/check-workshop-pairs.cjs`. A version match alone cannot establish gameplay compatibility.

## Find a version for your mods

Open [the version finder](https://mcmods.esmp.app/install/#find), tick the mods you want, and choose a loader and Minecraft version from the matching combinations. The current download plan stays in place until you apply the selection. If no version has every file, review the suggested changes before choosing which mods to keep.

Results use the same published file IDs, library requirements and Workshop edition rules as the download planner. A match means there are files in the catalog for that version and loader. Test your own mod combination in a separate instance before opening a saved world.

Run `node tools/check-finder.cjs` with jsdom available after rebuilding the site to check the finder and its handoff to the planner.

## Server plugin setups

**Copy checklist** keeps the exact CurseForge JAR and optional artwork file numbers. The wiki validates each game, server, JAR and artwork pair before loading the selection. **Check your files** works for one to three plugins. **Combine artwork** appears only for two or three supported plugins. A new combination needs matching hashes in both wiki tools before it goes live.

Open [Server plugins](https://mcmods.esmp.app/server-plugins/#setup), choose a version and server, then uncheck any projects you want to leave out. Copy setup link shares those project choices. The link always selects the latest listed releases for that server. Search by name or file number to browse earlier builds.

The generator uses the same version and server pairs as the file library. It selects a release per project before matching optional client artwork. Two Cinder Tyrant releases reuse earlier artwork as documented in the [server guide](https://wiki.mcmods.esmp.app/mods/cinder-tyrant-server-edition/#paper-revival-0-0-5). Keep the early untagged server runtimes in sync with the guides. Review new projects, unknown versions and conflicting artwork before updating the catalog. Run `node tools/check-server-plan.cjs` with jsdom after rebuilding the pages.

## Install checklists on project pages

A current mod file links to its install checklist with the Minecraft version, loader and edition selected. If a file supports two setups, each has its own link. Direct CurseForge downloads and the general planner remain available. Historical releases remain downloadable without a shortcut to a different file.

The site builder uses the same verified rows as the install planner. Refresh both together. Shared planner links follow the current file for each setup. Use the CurseForge file link when you need to pin a specific release.

After rebuilding, run `node tools/check-file-plans.cjs` with jsdom available.

## Identify server files

Use [Check your setup](https://mcmods.esmp.app/install/#check) for local JARs and ZIPs. The checker identifies published plugins, optional artwork, Cinder Heart HUDs and combinations from the wiki builder. Choose a matching server to open its downloads or compare the exact file list in the guide. Older files and incompatible combinations link to the server checker.

The client checklist keeps these files separate. Manifest entries need matching project and file IDs. Only a separate hash check identifies the bytes in the export. For the verified sizes and SHA-256 values see `tools/extra-files.json`. When updating them, check the archived release files, the combined ZIPs and the current server picker together. Run `node tools/check-server-files.cjs` and `node tools/check-companions.cjs` with jsdom after generating the pages.

## Check a CurseForge export

When a Workshop add-on needs a missing Core, the review checks the proposed Core against the export’s Fabric API. For instance, adding Core #9854559 to a Fabric 1.20.1 profile with Companions #9364773 and Cinder Tyrant #9966262 also requires changing Fabric API #5383715. Check the suggested #8784061 in a separate profile. Keep one API file. Run `node tools/check-core-repair.cjs` after refreshing Core or add-on versions.

Open [Check a CurseForge export](https://mcmods.esmp.app/install/#profile) and choose a client ZIP or a manifest.json. The reader compares the listed project and file IDs with the local catalog. For a ZIP it also checks JARs directly in the override folder’s `mods` directory against known sizes and SHA-256 hashes. The browser never uploads or runs selected files. Select **Open current checklist** to see a fresh setup using the recognized required mods. Checking an export leaves your current choices untouched.

A manifest lists requested downloads. The ZIP can include extra files. The checker recognizes 521 mod JARs and 58 libraries, including older releases. A file listed twice, overlapping editions or two required versions of the same mod or library need review before making a checklist. A ZIP with bundled JARs cannot qualify for an Atelier match. A match from JSON describes the manifest only. To verify the files in your installed profile, use [Check your setup](https://mcmods.esmp.app/install/#check). Keep an existing Atelier pack on its original files unless you intend to change versions. Check matching server attachments in the [Atelier guide](https://wiki.mcmods.esmp.app/mods/grand-workshop-atelier/#match-your-pack).

The archive reader accepts a single root manifest up to 2 MiB. It checks up to 64 direct JARs, with a 16 MiB per-file limit and 64 MiB total for hashing. Nested directories and the contents of the JARs are outside the check. For unsupported ZIP layouts choose the extracted JSON file. Run `node tools/check-profile-archive.cjs`, `node tools/check-profile-inclusions.cjs` and `node tools/check-profiles.cjs` with Node.js 24 and jsdom to check the reader and interface.

### Carry & Quarry field notes

Ten older player files have a potential leash problem. Six also have a dispenser issue. The advice in `tools/installer.py` is tied to inspected file IDs and verified against the catalog and SHA-256 pins. It comes from reading the packaged code. It does not imply a reproduced crash or guarantee a workaround. Keep the notes on the files themselves, including earlier builds recognized by the local file and profile checks. Reassess replacement files independently.

Run `node tools/check-carry-hints.cjs` with the same jsdom setup as the planner tests. It checks the public file list, selected releases, copied checklists, profile imports and local file matches.

### Planning bindles

Each current Carry & Quarry file links to the [bindle calculator](https://wiki.mcmods.esmp.app/mods/carry-quarry/#bindle-calculator) with the selected game and loader. The calculator link follows the current release into the install checklist and its text copy. Keep earlier file IDs separate so a visitor inspecting an older profile can tell which file they have.

Seven current and thirteen earlier Fabric files can show the untranslated label `item.container.more_items` on older bindles with more than nine stacks. The tip explains how to read the count. It applies only to the inspected files pinned in `tools/installer.py`. Check the packaged tooltip and translations again before adding any new release to that list.

## Glass Shard smelting

Try [1,000 Glass Shards](https://mcmods.esmp.app/quarry/?file=9856531&recipe=amorphous_impurity&amount=1000). Each completed furnace operation consumes one shard. A batch that size has a 63.23% chance of producing at least one Amorphous Impurity. Change the target to two and choose 90% to set the batch to 3,889 shards. Open the packing list to subtract shards you already have.

The recipe and packing list use the same independent 1 in 1,000 roll for all 40 reviewed files. Each roll takes 200 cook ticks at normal speed. Cooking times assume continuous fuel, free output space and 20 ticks per second. The target stays in the shared link. Recipe quantities still stop at 4,096 except for Glass Shard attempts, which allow 100,000. Review the furnace handler and recipe in any new file before extending the list.

Run node tools/check-shard-odds.cjs with jsdom after rebuilding the pages.

## Plan a Carry & Quarry trip

Changing the installed file clears the recipe search and keeps the selected recipe and quantity. For example, [Ceramic Cream](https://mcmods.esmp.app/quarry/?file=9856531&recipe=ceramic_cream&amount=17) needs Leaf Litter in #9856531 and leaves in #9860852. When a file lacks a recipe, the page names it and pauses the calculation. Switch back to restore it or choose another recipe.

The packing list also keeps the recipe and quantity you are about to add. If the file lacks that recipe, Add stays disabled until you choose a supported recipe or switch back. A file change that would drop an existing order is refused. Recheck both the [Minecraft Bundle](https://mcmods.esmp.app/quarry/?file=9860852&recipe=bundle&amount=17) and the two furnace recipes for Cracked Limestone Bricks when updating release data.

For the shapeless rope ladder in the published files, show string down one column and sticks down the next. Both bow layouts also contain three string and three sticks. Verify Slag and Glass Bottle returns in the recipe book and trip planner. Keep the requested total visible when a link to a single batch exceeds the book's 4,096 item limit. Run node tools/check-ladder-guide.cjs with jsdom after changes.

Open the [packing list](https://mcmods.esmp.app/quarry/trip/) or select a recipe on the [recipe page](https://mcmods.esmp.app/quarry/) and start a list with that quantity. Pick the exact installed file. Your list reserves the requested pieces and uses any surplus from full batches toward other recipes. Supplies cover ingredients, including parts already made. A shared link includes the file, the requested quantities and the supply counts.

The list assumes one Slag collected per Steel Ingot crafted. It keeps existing bindles, vanilla products, different furnace inputs and flexible ingredient groups separate. A Glass Shard counts as an attempt. Bring furnace fuel separately. Recheck these rules against new releases before adding them to the five existing recipe sets.

Run `node tools/check-trip.cjs` and `node tools/check-quarry.cjs` with jsdom available. Both pages are generated by `tools/quarry.py` from the same verified release data.

## Plan a Cinder Tyrant hunt

Open [a four-player hunt on Spigot 1.21.7](https://mcmods.esmp.app/hunt/?file=9984337&game=1.21.7&loader=Spigot&players=4&each=2&shards=3). Choose **Practice dodging**, switch attacks, then use **Back to hunt**. The player count, goals and supplies come back with you. The fight log stays in the same tab when session storage is available. The drill link shares the plan quantities and leaves out fight results.

Some plugin files cover two Minecraft versions. On [file #9984337](https://mcmods.esmp.app/dodge/?file=9984337), pick your Minecraft version to open the matching hunt and wiki. You can leave server software on **All**. The guide and rewards panel both use the same release number, even for an older download.

The project page listens for the filter’s releasefilter event so both header and row links follow the visible files after history navigation. Keep the dodge and hunt file tables aligned with the reviewed primary downloads. Run tools/check-hunt-links.cjs, tools/check-dodge-browser.cjs, tools/check-field-guides.cjs and tools/check-fights.cjs with Node and jsdom after rebuilding.

Changing Minecraft versions keeps the installed file when it still works. If it no longer fits, a selected platform gets its newest matching file. For example, [Paper 1.21.8 on file #9984337](https://mcmods.esmp.app/hunt/?file=9984337&game=1.21.8&loader=Paper) keeps that file on 1.21.7 and selects #10227132 on 1.21.5. With **All** selected, a file supporting multiple server platforms keeps its platform group or asks you to choose.

Carry the chosen game, loader and exact file from the download list to the hunt planner. Try a Paper 1.21.8 file spanning two game versions and check that File details returns to that version. A missing combination must never select a download for another platform. Mod and server rewards stay separate. Subtract stored powder before converting rods. Check the planner and project links with node tools/check-hunt-party.cjs and node tools/check-hunt-links.cjs using jsdom.

Use the [hunt planner](https://mcmods.esmp.app/hunt/) for a mod file or the [Server Edition planner](https://mcmods.esmp.app/hunt/?edition=server) for a plugin. Each file row can open the same tool with the exact release selected. Pick loose Hearts per player, group crafting goals, available Shards where supported and a reserve of Sigils. Subtract items already on hand before sharing a plan.

One successful Survival summon spends a Sigil. A win yields one shared Heart and, on releases with the Kiln Shard, a shared Shard. The planner assumes ordinary loot is collected and gives no credit for future rod drops. A Heart used for crafting is separate from the Hearts reserved for players. Each recipe uses four gold ingots. Server Edition has no Heart recipe.

Run `node tools/check-hunt.cjs` with jsdom available. The file pins in `tools/hunt.py` cover IDs, filenames, archive digests, Minecraft versions and loaders. Recheck summon costs, loot and the Heart recipe before changing those pins.

## Look up a project or a direct file address

Paste a project number such as [1762839](https://mcmods.esmp.app/?q=1762839), a file number, or an exact Forge CDN URL into download search. A project number shows the project card. A direct address must match the published file number and filename, including the archive extension. The link offered for a match always comes from the catalog. Search drops temporary query strings and fragments from Forge CDN addresses before updating the page URL.

Run `node tools/check-download-links.cjs` to check project IDs and pasted addresses against the generated pages.

## Keep a release selected

Open a file number or its direct file link on a mod page. A current file links to its own install checklist. Earlier files keep their published requirements. For Carry & Quarry, [choose a release](https://mcmods.esmp.app/projects/carry-quarry/) to open its recipes or packing list. Each file has a direct packing link, including older versions. The checklist appears only for an exact match in the installer.

Run `node tools/check-selected-file.cjs` with jsdom to check the file links, install choices and historical loader requirements. The archived Java values come from the corresponding Fabric descriptors. The existing export loader table supplies their loader minimums.

## Choose a Complete file or a server setup

Open [Quilt 1.21 Complete](https://mcmods.esmp.app/projects/grand-workshop/?q=10269615) and select **Plan a room**. The room, materials and download details use the same release. A file-only room link opens the studio. A piece link starts with an empty room and that piece in hand. Shared layouts keep both layers. An earlier file can use different recipes and can need plain ingredients. Only the current file for each game and loader links to the installer.

On each of the three plugin project pages, choose a game version and server platform to narrow the setup links. A setup includes the exact server JAR and compatible optional artwork. The Cinder Tyrant client HUD is optional. Players can join without it.

Run `node tools/check-workshop-links.cjs` and `node tools/check-plugin-paths.cjs` with jsdom after regenerating the site.

## Moving between planners and guides

The Carry & Quarry recipe and trip pages open the matching wiki chapter. Choosing a bindle quantity also fills the crafting list. Grand Workshop carries a Complete room’s file and footprint to the survey tool. The Cinder Tyrant hunt planner opens the mod or plugin guide for the selected Minecraft version and platform. File numbers stay with the links, including earlier builds.

The trip planner keeps invalid quantities visible until corrected or explicitly removed. The installer checks the optional Cinder HUD and Fabric API together when verifying local downloads. Matching the required files alone cannot confirm that the optional HUD will work.

## Opening the guide for a specific file

Use a project’s file search or a direct file link to open installation instructions for that release. Earlier Carry & Quarry, Cinder Tyrant, Cinder Tyrant Server Edition, Grand Workshop Complete and Hearthworks downloads keep their file number. For a server file that covers several Minecraft versions, select the game before opening the guide.

Run `node tools/check-project-choice.cjs` to check the handoff. Pass the downloads root and the wiki dist folder as arguments to include the guide’s return links.

## Compare player and server libraries

[Compare mods](https://mcmods.esmp.app/pair/) shows Java and loader requirements for the actual files selected on each side. A player running Cinder Tyrant with Praseodymium can need Java 21 while the same boss on the server uses Java 17. Check the launcher and server settings separately. The comparison cannot see the running Java version.

Try pasting `Pixistone/1 player 0 9966262,9146023,8784061` on the player side and `Pixistone/1 server 0 9966262,5383715` on the server side. The player list requires Fabric Loader 0.19.5 or later. The server list requires 0.16.14 or later. The planner link keeps the Minecraft version and loader.

For files spanning several platforms, the two lists must agree on one supported game and loader. A Fabric-only library check leaves Quilt unverified. An unrelated library cannot hide a conflict between two Cinder Heart HUD patches. Run `node tools/check-pair-alternatives.cjs` and `node tools/check-pair-runtime.cjs` after updating releases.

Older files use their own archived metadata. The extra entries in `tools/archive-targets.json` record Java class targets and loader bounds for files missing those labels. Verify the SHA-256 and class headers of the original JAR before editing that table. The server software may require a newer Java version. Run `node tools/check-archive-targets.cjs` after rebuilding.

Check for libraries that belong to a different loader even when they appear in both lists. A player and server can have the same accidental copy. Run node tools/check-pair-platforms.cjs to compare the platform warnings against the install planner.

The [multiplayer checker](https://mcmods.esmp.app/pair/) reads selected files locally. Include each side’s libraries. It checks dependency versions as soon as the first list arrives. A known conflict can still matter when the player and server have identical JARs. Open the suggested CurseForge file to check the replacement, then compare the updated lists. The optional Cinder HUD belongs on the player and must match the game and loader.

A matching Minecraft version and loader carry into the install planner. Earlier Cinder releases also keep their own hunt and dodge practice links. A file with several server versions can require a second choice before opening its guide.

After rebuilding, run `node tools/check-pair-libraries.cjs`, `node tools/check-pair-guidance.cjs`, `node tools/check-hunt-links.cjs` and `node tools/check-server-guide-file.cjs` with jsdom.

### Cinder Calls on older versions

Choose the mod's exact game and loader first. On 1.8 through 1.19.4, the picker links one of eleven client ZIPs for 51 Cinder Tyrant releases. Enable the matching ZIP above the mod in Resource Packs. The version on the CurseForge attachment is the last one in its group. The download picker checks the individual mod file, including the switch from Legacy Fabric to Fabric at 1.14.

Cinder Calls changes the text of attack warnings. It can sit alongside Cinder Relics on 1.8 through 1.8.9. Leave both out of server and world data folders. Versions from 1.20 onward still have their original Cinder Calls link. We checked the files offline. In-game display remains untested.

Run `node tools/check-calls.cjs` with jsdom to check current and archived links. Set `MCMODS_CALLS_HISTORICAL_ROOT` to the local group directories to verify the historical ZIPs.

### Cinder Calls in chat

On Minecraft 1.6.1 through 1.7.10, keep chat visible. Pick the exact game and loader, use the matching client ZIP above the mod and choose one of the 16 supported language settings. The 1.7.9 JAR uses Ornithe Fabric. The other eleven use Legacy Fabric. CurseForge attaches the ZIP to the 1.7.10 release. The world and server do not need this ZIP.

Run the Calls suite with MCMODS_CALLS_CHAT_ROOT pointing to the folder containing the 1.6.1–1.7.10 archive. The historical pack root still covers 1.8 through 1.19.4. File compatibility was checked offline. In-game behavior is untested.
