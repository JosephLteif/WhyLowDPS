# Changelog

All notable changes to WhyLowDPS should be documented in this file.

The format is based on Keep a Changelog and this project uses semantic versioning for stable releases.

## [Unreleased]

### Added

- Sims that compare setups can now run in your own Modal account, which rents out fast computers. This works in Top Gear,
  Drop Finder, Crest Upgrades, Trinket Matrix, Tier Slot Matrix and Consumable Matrix. Every sim still runs on this PC
  unless you choose otherwise.
- The launch button now has a menu to run on this PC, on Modal, or on both together, at two Modal speeds.
- With more than 32 trinkets, the Trinket Matrix always does its quick test on this PC, and Modal sims the pairs.
- The launch menu shows how long a sim should take and what it should cost. It learns from your finished sims, including
  the ones already in your history.
- The launch menu and Settings > Faster Sims connect an account step by step. Modal downloads the SimC version of this
  PC, or builds it when there is no matching file. A monthly spending limit of $30 can be changed in the
  settings.
- A sim that stops at the limit can continue after you raise it, without paying again for finished parts, or run on this
  PC instead.
- The Trinket Matrix has separate Mythic+ and Mythic 0 sources. Mythic 0 includes dungeons outside the Mythic+ rotation,
  at the item levels they can really reach.
- The Trinket Matrix form and results now list the trinkets that are left out or that cannot reach the chosen item level.

### Changed

- Redesigned the Trinket Matrix results: the best trinket or pair comes first, followed by one ranked list with where
  raid, dungeon and crafted trinkets come from. Click a trinket to see what it replaces or its best partners, and to
  add it to your wishlist.
- The Trinket Matrix now starts on the Champion track, then remembers the item level you chose last.
- The Trinket Matrix sims every trinket when you keep one of your own. Every pair works with up to 32 trinkets. With
  more, each one gets a quick test first and the best 32 are paired.
- The Trinket Matrix drops weak pairs after the first two stages, as Top Gear does, so it finishes much sooner.

### Fixed

- Fixed the Tier Slot Matrix and Consumable Matrix never dropping weak setups between stages, which made them slower
  and could list a setup twice.
- Fixed the Trinket Matrix skipping every trinket after the first 24 without saying so.
- Fixed the Trinket Matrix never simming trinkets from Delves and PvP.
- Fixed the Trinket Matrix simming trinkets with a main stat your spec cannot use.
- Fixed the number of combos on the Trinket Matrix form not matching the sim.
- Fixed pairs showing up twice in Trinket Matrix results.
- Fixed Crafted, Delves and PvP being unchecked when you edit an earlier Trinket Matrix sim.
- Fixed the Trinket Matrix picking the wrong track when two tracks share an item level and you edit an earlier sim.
- Fixed the Wowhead tooltip not showing when you hover a consumable to compare, a raid buff or a trinket to keep.

## [6.4.1] - 2027-01-01

### Changed

- Drop Finder now opens with Raids selected.
- The sim settings are now one compact bar of buttons instead of a stack of rows, on every sim page. Click one to open
  its settings right below it.
- Redesigned the Fight and Consumables and buffs settings. Settings > Defaults now uses the same ones.
- Saved setups are now one menu at the top of the sim settings, and Save only shows after you change something.
- Redesigned the multi-select for consumables, also in the Consumable Matrix: click an item to choose it, then pick gold,
  silver or both, for everything or per item. Top Gear also shows how many consumable sets the run compares.
- The character bar, sim settings and gear options now line up on the sim pages.
- On/off options now look the same everywhere: equal cards that turn gold when on, and a click anywhere on the card
  flips them.
- Comparing several fights now shows clearly which fights the run sims.
- Redesigned the Trinket Matrix form, with one "Usable by" choice instead of two overlapping role settings.
- Power Infusion (Beta) is now the last raid buff in the list.

### Fixed

- Fixed the Trinket Matrix still limiting trinkets to your spec's role when you chose to sim all trinkets.
- Fixed the chosen raids and dungeons in Drop Finder being cut off at the bottom.
- Fixed the buttons in the top bar not lining up with the page and the sidebar.
- Fixed consumables from The War Within showing up while the current lists load, or when they cannot be loaded.
- Fixed saved default consumables being cleared when Settings opened before the current lists were loaded.
- Fixed the Raids, Dungeons and Drop Finder pages loading from scratch on every visit.
- Fixed the pictures for World Bosses, Khaz Algar and Dragon Isles loading late every time.
- Fixed encounters on the Dungeons page moving while the page loads.
- Fixed the lower part of Drop Finder jumping when you choose a raid, dungeon or loot source.
- Fixed pages such as Raids and Dungeons ending right at the edge of the window.
- Fixed the app asking you to sign in again after a launch or an update, until you pressed F5.

## [6.4.0] - 2026-12-30

### Changed

- Redesigned the character page: tabs with live values, fewer boxes, clearer titles, raid progress per difficulty with the
  bosses you have left, dungeons sorted by lowest rating, and vault slots laid out like the Great Vault.
- The Raiding tab can now show raids from past seasons and expansions, and lists the newest expansion first.
- Talent trees now fit in the window for every class, with sharper icons, greyed-out unpicked talents and rank numbers
  only on talents with several ranks. The game's art for your spec now shows behind the trees. This also applies to sim
  results, the talent picker and the Talent Playground.
- Drop Finder no longer offers consumable multi-select, as its sim always ignored those choices.
- The README, website and setup guides now show the current app, and the setup guide explains how to run your first sim.

### Fixed

- Fixed the Raiding tab opening on The War Within with no raids to show instead of Midnight.
- Vault progress no longer looks partly filled when you have no kills or runs this week.
- Clicking anywhere on a character in the profile list now selects it, not only its name.
- Vault tooltips no longer run off the window or need scrolling, and list only the dungeons you finished.
- Drop Finder, Quick Weights, Stat Plot, Tier Slot Matrix, Trinket Upgrades and Upgrade Compare now sim without a
  consumable when it is set to None. They used SimulationCraft's defaults, which made DPS too high.
- Upgrade Compare now uses the consumables and raid buffs you choose. It ignored them before.
- Getting the stats of a Top Gear setup now keeps that setup's consumables when you compare several.
- Fixed Versatility showing its rating as a percent on the character page and in the stat changes of sim results.
- Fixed the character page showing Intellect as the main stat of Agility and Strength characters.
- Fixed Haste showing melee attack speed for some classes, such as 57.97% instead of 21.51%.
- Sim results no longer compare your stats with live stats from a spec that uses another main stat.
- Fixed the DPS Timeline showing times out of order at the end, cooldown markers in the wrong place, and the wrong time
  and DPS on hover.

## [6.3.2] - 2026-12-30

### Changed

- The window now fits your screen on first launch, and reopens at the size and position you left it.
- Blizzard credential fields are now marked up as a login for browser password managers, and Enter submits them on the
  login screen.
- Character search now starts on the region and realm of the character you last played in game.
- History rows now show a spec icon and the name in its class color, and an icon for the simulation type.
- History now shows how much DPS the best result gains, instead of how many results simmed higher.
- Sims in History with a better set now open to show which items, talents or traits to change.
- The simulation type filter in History now shows the same icons as the list.
- Simplified the History filters, and number fields no longer show browser arrows.
- The loot browser has fewer boxes and lines, labels the item level, and folds older expansions into one section.
- The item menu in Top Gear now matches the other menus and marks the current track and level.
- The Drop Finder and Top Gear rankings now show the item name first, the item level gain as one number, and your
  current gear between gains and losses. New Mythic+ results leave out the boss, as loot comes from the end chest.
- The gear panel and the Top Gear item list now show items the same way as the rankings.
- The wishlist button is now a star everywhere in the app.
- The Wishlist page now looks like the rest of the app and asks before it clears your drops.
- Item icons that Wowhead does not have are now looked up in other places before a question mark is shown.
- Notifications now share one look and stack in the corner. They only move up when a run button or selection bar is
  below them.
- Updated the Windows system library used for saved credentials and SimC installs, and removed an unused 7z library.
- Updated the app updater. It checks the signature again right before installing, and no longer uses a zip library with
  known security flaws.
- Drop Finder now shows the item level to sim as three buttons with the real item levels, instead of a menu. Settings
  has the same buttons.
- Selected raids and dungeons in Drop Finder now have a solid outline and a check mark, and their names stay readable on
  any picture.
- The difficulty buttons in Drop Finder are now all the same size, and the wishlist star no longer crowds the item level.

### Fixed

- Fixed the missing pictures for Khaz Algar and Dragon Isles on the Raids page.
- Fixed a thin gap at the edge of the "All" tile in Drop Finder.
- Item names in Drop Finder are no longer links. The Wowhead link and tooltip are on the icon.
- Fixed the damage breakdown showing only a tick for each part of an ability. Each part now has a bar sized as its
  share of the ability, and names are easier to read.
- Buff and ability names in results can now be selected. The Wowhead link and tooltip are on the icon.
- Fixed blurry icons for raid buffs, consumables, the damage breakdown and the timeline.
- Fixed the page scrollbar running up beside the top bar.
- Fixed a white flash at the window edge while resizing the desktop app.
- Fixed notifications covering each other, and the simulation progress card floating too high on most pages.
- Fixed app updates not being offered while the login or synchronization screen is showing.
- Fixed character search keeping a realm from the previous region after switching region.
- Fixed uneven columns, raised checkboxes and two-tone hover in History.
- Fixed failed and unfinished sims in History not showing their class and spec.
- Fixed new dungeons and raids, such as Altar of Fangs, showing no picture until the next app update.
- Fixed results showing a guessed upgrade track for the item you wear when a different item replaces it.
- Fixed dungeon and boss badges in the Wishlist opening Drop Finder without picking the dungeon.

## [6.3.1] - 2026-12-29

### Added

- Added leaving equipped items out of Top Gear. Untick one and no combination uses it. It is still used when
  nothing else can fill the slot, and your current setup is still simmed to compare with.
- Added a counter for weapons that fit in both hands to the loot browser. One copy is tried in either hand,
  two copies are also tried together. This includes two-handed weapons for Fury Warriors.
- Added a bar to the loot browser with the items you added. It stays open while you add more, and items can
  be removed again.

### Changed

- The loot browser now opens right away with its items and remembers the last tab and raid.
- Top Gear has a cleaner layout, a shield on equipped items and a softer color for selected items.
- Drop-downs, switches and tooltips now look the same across the app.

### Fixed

- Fixed a synchronization error that could cover the whole app when it was used without Battle.net.
- Fixed added one-handed weapons, and two-handed weapons for Fury Warriors, never being tried in the off-hand.
- Fixed missing icons for some embellishments, such as Arcanoweave Lining.
- Fixed the loot browser tabs and item names being squeezed at medium window widths.
- Fixed switches moving down a little when they are off.

## [6.3.0] - 2026-12-29

### Added

- Added a boss and source ranking to Drop Finder results: the average gain of one drop and the chance that it
  is an upgrade. Items that are worse, too close to call or not simmed count as no gain.
- Added Delves, Prey, Crafted, PvP, World bosses and Bonus rolls to Drop Finder. Only sources the synced
  season has are shown. Bonus roll item levels follow the Great Vault and are not confirmed by Blizzard.
- Added named sim setups that save the fight, buffs, consumables, rotation and custom SimC text. They work on
  every sim page, can be exported and imported, and say so when a saved item is no longer available.
- Added Omnium Folio choices to Top Gear, so they can be compared with each other and with gear. The section
  is read from the season data and disappears when the season no longer has it.
- Added a rotation choice: best rotation, Assisted Combat or One Button. The result says which one was used.
- Added Group DPS for Augmentation Evokers. Rankings use it, and Quick Sim shows it next to your own DPS.
- Added a warning when the installed SimC version cannot use a chosen rotation or Omnium Folio choice. The sim
  runs without it instead of failing.
- Added the `RAIDBOTS_CHANNEL` setting (`live`, `ptr` or `xptr`) to try an upcoming season. Test data is
  kept in its own folder and never replaces live data.
- Added support for routes exported by current versions of Mythic Dungeon Tools.
- Added a warning when a talent build was exported for a different version of the talent tree.
- Added a plain answer at the top of Drop Finder results: the best drop, that your current gear is better,
  or that they are too close to call.
- Added a sample character, so the app can be tried without a SimC export.
- Added one upgrade level choice for everything in the loot browser, with a separate choice per item.
- Added three sidebar layouts (Pages in view, Menus and Slim rail), a queue count, and hiding and reordering
  of sections.
- Added the stats of any Top Gear or Drop Finder result next to its gear, with the change from current stats.
- Added a warning when SimC does not know an item and leaves it out of the sim.
- Added a warning when a SimC export has no weapon or is missing several items.
- Added a way to stop using a dungeon route without deleting it.
- Added a link to the Simulationcraft addon next to the export box.

### Changed

- Seasonal item boosts such as Ascendant Voidcore and Ascendant Venomstone now follow the synced season
  data, including their item levels and eligible slots. Seasons without a boost no longer offer one.
- Boosted items in Top Gear now show their boosted item level.
- Fight and consumable settings on simulation pages are now one-line summaries that open when needed.
- Rankings now come before the gear and stat details in Drop Finder results.
- Top Gear results now show the margin of error next to the difference with your equipped gear.
- The changelog, guided tours and install prompt no longer open by themselves on a first visit. The Discord
  invitation moved to the account menu.
- Offline mode is now called "Without Battle.net", and pages that need it say so and offer to connect.
- The menu starts closed on narrow windows, and small text is larger.
- Fonts, colors, buttons, icons and wording are now consistent across the app.
- Results start with one banner that shows the character, the DPS and what to do next. Item names use their
  quality color, show a tooltip and link to Wowhead.
- Settings and the wishlist now work without Battle.net.
- Drop Finder lists bosses and dungeons with likely upgrades first, and no longer counts gains inside the
  margin of error.
- "Run again" in the history now starts the same sim directly.
- Failed, cancelled and missing sims now explain what happened and what to do.
- Deleting a sim from the history now asks first.
- Release container images are now built on a runner of their own architecture instead of through emulation.

### Fixed

- Fixed consumable choices being cleared while the item list was loading or could not be loaded.
- Fixed Drop Finder skipping tier tokens and curios of the current season. They are now read from the season
  data and simmed as the tier piece they give.
- Fixed Auto Catalyst using the stats of one item for every item of the same slot.
- Fixed the item levels of Delve, Prey and PvP items in Add Item.
- Fixed two-handed weapons being checked against the equip limit of an off-hand they replace.
- Fixed custom SimC text and pasted exports being able to read or write files on the computer that runs the sim.
  Text that uses `input=` or loads another file is now refused with a message.
- Fixed small DPS differences being called meaningful when they were inside the simulation's margin of
  error, including combinations that were dropped after a short first stage.
- Fixed raid loot levels for bosses whose loot rank does not match their position in the raid.
- Fixed Mythic loot from final bosses and very rare Mythic drops, which have a fixed item level above the
  Myth track.
- Fixed rewards for Heroic dungeons, +6 keys, and Great Vault slots for Mythic 0 and keys below +7.
- Fixed high item level drops being shown as boosted items.
- Fixed Mages being offered one-handed weapons in the off-hand because they share the Frost
  specialization name with Death Knights.
- Fixed the Add Item raid list opening with dungeon loot instead of the current raid.
- Fixed the loot browser's Raid tab opening on an old season, and its close button being off screen on phones.
- Fixed wrong dungeon names on imported Mythic Dungeon Tools routes.
- Fixed Mythic+ loot for dungeons that share an ID with a raid boss, such as Ruby Life Pools.
- Fixed trinket heatmaps using the Hero version of trinkets that also drop above the Myth track.
- Fixed data repair filling a test realm folder with live data.
- Fixed Discipline Priests being treated as a damage spec on the Trinkets page.
- Fixed items added by hand to an empty slot, such as an off-hand next to a staff, being dropped from Top Gear.
- Fixed failed and cancelled sims being announced as finished or updated.
- Fixed a wrong step count at the start of a sim, which was read from SimC's version line.
- Fixed the Top Gear item menu, history groups and item checkboxes not working with a keyboard.
- Fixed text that is not a dungeon route being saved as one.
- Fixed the recovery steps on the start screen skipping a number.

## [6.2.2] - 2026-11-03

### Changed

- Updated frontend, Rust backend, desktop, and build tooling dependencies.

## [6.2.1] - 2026-10-31

### Changed

- Updated frontend, Rust backend, desktop, and build tooling dependencies, including Next.js, React,
  reqwest, and Tauri components.
- Refreshed the public GitHub Pages site and social preview.

## [6.2.0] - 2026-10-06

### Changed

- Simulation status now shows live estimates, recent performance history, early combo results, and
  logs as a run progresses. The sticky progress header keeps stage history and the Pause/Resume,
  Cancel, log visibility, and CPU core controls at the top.

### Fixed

- Top Gear catalyst conversions for class set pieces now inherit the source item's secondary stats.
- Saved dashboard layouts now ignore duplicate widget and stat card IDs, preventing repeated panels
  when browser storage contains duplicate entries.

## [6.1.3] - 2026-09-25

### Fixed

- Quick Sim and Top Gear now disable consumables set to None, overriding defaults imported from
  SimulationCraft profiles.
- HTML reports and raw simulation data open within the result page, with a close control for
  returning to the simulation.

## [6.1.2] - 2026-09-23

### Security

- Updated Next.js to 16.3.6 and Sharp to 0.35.4, and patched PostCSS and Browserslist. This closes the published critical Next.js server and image-optimization advisories, the Sharp image-processing advisory, and frontend build-tool vulnerabilities involving source maps and custom browser statistics.

### Fixed

- Updated the desktop framework and updater, keyring integration, and supporting Rust libraries with upstream fixes and stability improvements.

## [6.1.1] - 2026-09-17

### Changed

- Private Docker hosting now supports ARM64 Linux hosts with native container and SimulationCraft images while keeping the standard release tags multi-architecture.

## [6.1.0] - 2026-09-08

### Changed

- What's New now keeps every released minor and patch update from the installed major version visible and resets to the new major version when the app moves forward.
- The GitHub Pages release-notes archive now hides maintainer workflow details and provides a version selector with shareable per-release URLs.
- Result pages now keep the last successful simulation state visible during transient status failures, retry with capped backoff, and use compact owner-scoped polling for scenario siblings.
- Multi-scenario submissions now preserve failed definitions for retry while routing successful jobs immediately and reporting per-scenario failures.
- Dashboard refreshes request a bounded recent history page, history statistics use an aggregate storage query, and queue reorders remain effective across runner admission retries.

### Fixed

- History retention and clear operations now remove only unpinned terminal jobs, apply limits per owner, and preserve pending, running, and paused simulations.
- The service worker no longer serves cached operational status or game-data state while offline.
- Desktop session restore now survives short backend delays and transient authentication failures without clearing a valid session token.
- Light mode now shows only applicable onboarding steps, confirmation dialogs are keyboard-safe for async actions, and bulk history mutations reconcile partial failures against server state.

## [6.0.1] - 2026-09-06

### Changed

- What's New now shows updates since the last seen app version and includes major-release highlights when users install a later patch directly; the profile menu also shows an unread indicator for unseen updates.
- What's New now includes version filter tags so users can quickly view one displayed release or return to All versions.
- Character detail Vault tabs now place Raid Track above Mythic+ Track so raid progress is visible first.
- Desktop source launches now synchronize changelog data before starting the frontend, so What’s New reflects the latest released notes.

### Fixed

- Great Vault weekly Mythic+ activity now counts current-period dungeon runs once instead of counting season-best copies again.
- Desktop startup synchronization now waits for the embedded backend to become available and retries the initial sync automatically instead of showing a fatal error when the app launches before the backend is ready.

## [6.0.0] - 2026-09-06

### Added

- Drop Finder rankings now include raid-boss and dungeon activity priorities with unique reward counts, likely-upgrade counts, and best DPS gain; selecting a source filters to matching combinations and can be cleared with Show all sources.
- Character Mythic+ overviews now list every active-season dungeon with its highest completed key, rating, and best completion time while keeping incomplete dungeons visible and weekly vault activity separate.
- Warcraft Logs raid parses now request LFR, Normal, Heroic, and Mythic rankings separately; the Raiding tab can show needed difficulties, all difficulties, or one selected difficulty while preserving the difficulty choice across refreshes.
- Character pages now support optional public Raider.IO and Warcraft Logs integrations: Raider.IO provides current-season Mythic+ scores, best runs, raid progression, attribution, and profile links, while Warcraft Logs provides latest-zone rankings, five dated recent reports, and per-boss parse, kill, amount, metric, and spec data.
- Simulation queue management now supports a configurable parallel-job limit across desktop and private Docker hosting; Docker-hosted changes are restricted to administrators.
- Running simulations can now change their live CPU core affinity from the result page, bounded by the worker-thread count selected at launch.
- The global activity card now shows running and queued simulations, remains available on result pages, and supports cancellation.
- The dashboard now shows a live Queued Sims count while simulations are in flight.
- Wishlist and Upgrade Planner now share a character-scoped Gear Roadmap: Wishlist tracks items to obtain, while the roadmap tracks upgrades for owned items without duplicating the same list.
- Drop Finder, Wishlist, and Upgrade Planner are grouped together with direct navigation and clearer guidance for moving an item from acquisition to upgrade planning.
- Completed simulation results can now be exported as portable `.wldps` files, imported by picker or drag-and-drop, and opened directly by the desktop app through Windows file association.

### Changed

- Top Gear rankings now use a compact responsive row layout with reserved metric and action columns, keeping item details, DPS values, and simulation actions readable without overlap.
- SimC configuration no longer shows a separate Active Character banner; imported profiles continue to synchronize character state automatically.
- Tracked Characters now use softer overview and vault grouping, compact metadata, bottom-aligned actions, and extra breathing room below the dashboard card.
- Wishlist's By Slot view now labels each slot section and removes redundant nested cards for a flatter, easier-to-scan roadmap layout.
- Simulation result gear panels now use the class artwork as a full-width backdrop, keep the character panel beside an external stats panel at roughly a 70/30 split, and remove the redundant inner Best Gear heading.
- Character detail tabs and result Talents sections now use flatter, more compact containers: specialization content sits directly inside its outer section, Raid progression drops redundant frames, and Mythic+/Vault headers use less vertical space.
- Character Mythic+ overviews now use a responsive widget grid, placing the summary beside season dungeon bests and the weekly vault beside Raider.IO details; vault slots are arranged horizontally on wider screens and stack on mobile.
- Character Raiding overviews now use the responsive widget grid to place Blizzard progression beside Warcraft Logs when enabled, expand Blizzard content to full width otherwise, and stack the widgets on mobile.
- Character Mythic+ and Raiding tabs now reuse the Vault tab's Great Vault tracker widgets, including per-slot activity popovers, completion placeholders, and unlocked item levels.
- The tracked-character dashboard card now uses a compact character overview beside a vertically stacked vault column, with Raid Vault above Mythic+ Vault, equal-height desktop containers, responsive mobile stacking, and no redundant weekly progress strip.
- Great Vault slots now reveal their weekly Mythic+ runs or raid boss kills in game-style per-slot popovers on hover, focus, or touch, with the same activity details on tracked characters and character detail pages.
- Simulation History now supports day-group, Shift-range, and Ctrl/Cmd additive selection, adds a simulation-type filter, improves mobile filter ordering, and keeps colored Pin, Rerun, and Delete actions visible in each row.
- Header actions are now less crowded: What's New lives in the profile menu, shared-result import is available through App search, and the current page tour uses a standalone help icon outside the mobile More menu.
- App search now includes Queue, Raids, Saved Routes, Wishlist, Crest Upgrades, analysis tools, and Trinket Heatmaps, while the Analysis navigation group correctly stays active on Trinket Heatmaps.
- The Raids page now prefers the runtime expansion and raid catalog data shared with Dungeons, while retaining artwork fallbacks and a retry action.
- The Raids page now retains the complete Blizzard raid catalog across all expansions, assigns missing current-expansion metadata from game context, and shares resilient artwork fallbacks with Drop Finder.
- Saved Routes now uses in-app success and error feedback for loading, saving, deleting, and copying route data.
- Settings > Integrations now explains every Warcraft Logs credential field, shows the exact current redirect host and port, and applies personal, environment, and administrator-managed credential precedence without exposing secrets.
- Queued simulations now clearly explain that SimC has not started, show the current queue position, and link directly to queue management instead of displaying misleading zero-progress details.
- Result pages now place a clearer analysis section at the bottom with an estimated DPS distribution, percentile markers, confidence intervals, and uncertainty-aware comparison guidance.
- Top Gear deltas now show whether their difference is meaningful, within simulation noise, or needs more data; stat plots include a baseline and stat weights show ranked relative values.
- Result Insights starts collapsed by default so the primary result content stays focused until deeper analysis is requested.
- Upgrade Trinket results now support searching specific trinkets or combinations, saving eligible pairs directly to the character's Wishlist, and showing the legacy-trinket filter only when it was enabled at launch.
- Character detail pages now show profile, Mythic+, raid, vault, profession, and external-profile information in the Profile tab, with 15-minute visible-page refreshes that retain the last successful snapshot if a background refresh fails.
- Character profile and character-list cards now use matching Blizzard class backgrounds with full-opacity character renders for clearer artwork.
- Character Mythic+ and Raiding tabs now consolidate external data into the canonical Blizzard cards: Raider.IO details, active-raid achievement milestones, scan freshness, attribution, and profile links appear inline without duplicate progression totals, while Warcraft Logs keeps its unique rankings, dated reports, and per-boss metadata.
- The character Raiding tab now hides the generic Current expansion option and selects the latest concrete expansion by default, while keeping All expansions available for older progression.
- History character filters now preserve names and realms containing hyphens, and saved simulation reruns open the matching tool for each simulation type.
- Drop Finder now distinguishes catalog loading, empty results, and request failures, retries catalog requests, ignores stale responses, and requires a parsed character export before launch.
- Settings now reports failed simulation-setting loads and saves, retries stale loads safely, and rolls failed changes back to the last confirmed value.

### Fixed

- History now preserves already-loaded simulation rows when refreshes fail, reports mutation errors, and offers an inline retry action; queue polling also pauses for hidden tabs and disables busy row actions.
- Warcraft Logs data now merges into Blizzard boss rows without replacing Blizzard data, preserves snapshots through provider failures and refreshes, and keeps real zero-kill bosses visible while hiding catalog-only trash placeholders.
- Raider.IO raid achievements now request active raid slugs and filter against active Blizzard raids, preventing stale expansion entries such as legacy progression from appearing in the current-season card.
- Character Raiding tabs now show current-season progression when active raid pools identify bosses by encounter ID instead of raid instance ID.
- Login screen content now grows and scrolls on short desktop and mobile windows, keeping the WhyLowDps logo fully visible.
- Initial game-data synchronization now reports backend and status failures with a manual recovery action instead of leaving a misleading automatic-retry state, and hidden tabs no longer continue background polling.
- Light mode now exposes only the explicit public gear catalog and conversion endpoints, keeping other gear paths protected.
- Route copy and credential setup errors now use in-app feedback, while changelog, command-palette, loot, and route dialogs restore focus and support keyboard dismissal.

## [5.0.1] - 2026-08-31

### Fixed

- Stable releases promoted from a developer build now synchronize the versioned changelog data and update `master` for GitHub Pages.

## [5.0.0] - 2026-08-31

### Changed

- Simulation launch controls now include one-time Balanced, Performance, and Maximum CPU thread overrides while the main launch button continues to use the saved default.
- Simulation settings now support configurable total and no-output timeouts, defaulting to a two-hour total runtime and ten minutes without output.
- Settings are now grouped into focused Health, Simulation, Defaults, Application, Integrations, Data Cache, Updates, and About tabs; application behavior controls are separated from simulation controls and the redundant Quick repairs panel is removed.
- Top Gear rankings now use fixed-size pages instead of rendering every combination at once, reducing WebView memory use for large result sets.
- Top Gear now offers an Eligible quick selection that keeps equipped items and selects only alternatives valid for the active character, specialization, and item-level rules.
- Dashboard Quick Links now include popular WoW tools and support custom http:// or https:// URLs with selectable icons, persisted locally and opened in a new tab.
- Recent SimC exports in the History list now persist locally across reloads and navigation, while remaining limited to the 20 most recent profiles and clearable from the profile dropdown.
- Upgrade Trinkets now default to current-season raid and dungeon sources, with an opt-in setting for old-season and Turbulent trinkets; excluded trinkets are removed before simulation combinations are generated.
- Top Gear and Upgrade Compare now calculate the full combination count before launch, keep simulation start disabled while it is computing, and explain when the exact total exceeds the configured limit.
- Active simulations now remain monitorable across pages with a minimizable progress indicator, while the duplicate indicator is hidden on the simulation's own progress or result page; completion notifications still link back to the result.
- Simulation stage timers now use persisted job timing across navigation, reloads, and pause/resume, and the SimC total timeout is now two hours while the no-output timeout remains 10 minutes.
- The release pipeline now separates automated developer builds from stable release promotion for a cleaner, more reliable release cycle.

### Fixed

- The desktop app now persists the Light or Full Mode choice through updates and preserves completed guided tours for returning users.
- Consumable picker labels now select their option directly; the separate, clearly labeled external-link button opens Wowhead.
- Item bonus-stat badges now prioritize the equipped item's bonus IDs, preventing stale cached data from showing an incorrect stat such as Avoidance instead of Leech.
- Rerunning a saved simulation now preserves its exact SimC input, options, item data, and specialized simulation metadata, then opens the new simulation's running page immediately instead of running only in the background.
- Trinket heatmaps now use the selected target item level for fallback drops, so Myth 6/6 no longer simulates raw 108 item-level variants alongside 334 candidates.
- Top Gear now keeps the combination count accurate when selecting all available gear items.
- SimC exports restored or supplied outside the profile selector now automatically select the matching saved or recent profile.

## [4.1.1] - 2026-08-25

### Fixed

- Drop Finder item icons now use reliable fallback sources when a game icon endpoint is unavailable.
- Wowhead loot tooltips now use the selected difficulty and upgrade level, keeping displayed item levels and stats aligned with the card.

## [4.1.0] - 2026-08-24

### Added

- Guided tours now cover the dashboard, simulation, upgrade, analysis, and loot workflows, with replay controls from the header help button.
- Managed SimC runtime controls now expose weekly and nightly channels, available versions, runtime status, and binary validation before use.
- The public changelog history is now generated and published as a versioned GitHub Pages archive linked from the app.

### Changed

- System Health is now an optional dashboard widget available from Customize, instead of taking a fixed block above the dashboard; detailed diagnostics remain in Settings > Health.

## [4.0.0] - 2026-08-21

### Added

- Multi-user ownership is now the default in desktop and hosted modes: Battle.net users have separate simulations, routes, profiles, history, and browser state, while desktop Light mode remains a persistent device-local guest account.
- Hosted user administration now supports a BattleTag allowlist, administrator/member roles, disabling access, and revoking active sessions.
- Hosted Blizzard application credentials can be added, rotated, selected, or removed at runtime without restarting the deployment.
- Hosted Light mode can now use shared simulations, results, game-data catalogs, and raid browsing without a Battle.net session; account-specific features remain protected.
- Installable PWA support for the hosted web app, including a manifest, service worker, offline shell, update prompt, and install guidance for native browser prompts, browser menus, and iOS.
- Dungeon browsing now keeps the active season first while retaining available historical encounter lists and artwork fallbacks.
- Private, single-instance Docker hosting with an amd64 Compose deployment, prebuilt GHCR images, direct private-LAN access, and a persistent data volume for repeatable upgrades and rollbacks.
- Optional LAN sharing for phones on the same trusted private network, with one-time QR/link pairing, persistent paired-device management, presence tracking, and restart invalidation.

### Changed

- Mobile UI layouts now adapt navigation, action bars, dense results, settings, and dialogs for narrow touch screens, including phone safe-area support and full-height mobile flows where useful.
- Account switching now revokes the current session and starts a fresh Battle.net login; ordinary sessions persist securely across app and server restarts.
- Account actions now live under one avatar menu with the BattleTag, My Characters, Switch account, and Manage Users options; the current admin account is protected from self-disable, sign-out, or role changes.
- The hosted Raids page now works in Light mode, lists cataloged expansions, fills missing current-expansion metadata, and chains catalog and public artwork fallbacks when image endpoints have no source.
- Dungeon expansion and season selectors retain known content during incomplete runtime refreshes, and dungeon cards fall back through catalog and public artwork sources.
- Removing a paired LAN device immediately invalidates its session and redirects that browser to a QR scanner for a new pairing.
- Docker hosting now derives the web origin and Battle.net callback from the address and port used by the instance; health-check and backup scripts verify operations and produce recoverable archives with SHA-256 hashes.
- The public site and hosting guides now explain the desktop, hosted, PWA, and trusted-LAN paths more clearly, with responsive layouts for smaller screens.
- Tagged releases now health-check and publish versioned, minor, and latest Docker images, then attach hosting configuration, documentation, checksums, and image references.
- Hosted deployments use configurable HTTPS Battle.net callback and web-origin settings, while game-data and SimulationCraft runtime refreshes validate staged data and retain the last-known-good state during degraded season rollovers.
- Small workflow improvements now include visible app search with the Ctrl K shortcut, SimC profile persistence and older-patch warnings, hosted SimC channel and update controls, and clearer account, dungeon, setup, PWA, LAN, and Docker flows.

### Fixed

- Dungeon and Mythic+ route inputs are no longer parsed as character imports when they also contain name-like lines.
- Fixed related-scenario refresh loops, forced fresh Battle.net account selection when switching users, and improved persistence and publication reliability for hosted Docker secrets and images.
