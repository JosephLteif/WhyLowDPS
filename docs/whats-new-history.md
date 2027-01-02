# What's New History

This is the append-only archive for the public GitHub Pages changelog. The app popup shows all released updates from the app's current major version, plus unreleased notes when available; it resets to the next major version when the app moves forward. Older versions remain available on the Pages archive and at their repository release tags.

Add new work under the `Unreleased` section. Stable bump and `promote-dev` releases promote that section to the selected version and date, synchronize the app data, and update `master` for GitHub Pages. `republish` only rebuilds an existing release tag.

## Unreleased

### New features

#### Run big sims on rented computers

You can now connect your own account at Modal, a separate service that rents out fast computers by the second. Big sims then finish sooner and leave your PC free. This is optional: nothing changes until you connect an account, and every sim still starts on your PC unless you pick something else.

- Open the menu on the right side of the launch button to choose This PC, Modal, or Both. With Both, your PC does part of the work for free.
- It works in Top Gear, Drop Finder, Crest Upgrades, Trinket Matrix, Tier Slot Matrix and Consumable Matrix.
- If the Trinket Matrix needs a quick test to pick the best 32 trinkets, your PC does that part first.
- Connect your account from the same menu, without losing what you picked for the sim, or in Settings > Faster Sims. Modal's free plan currently includes $30 of computing each month, enough for well over 100 big sims.
- Modal uses the same SimC version as your PC. It usually downloads it, so your credit goes to your sims.
- You need to add a card on Modal's site, and Modal charges it for anything above that. WhyLowDps never sees your password or card.

#### See the time and cost before you start

The launch menu shows how long a sim should take and what it should cost. The app learns from sims you finished before, so the numbers get closer the more you sim.

#### A monthly limit you control

WhyLowDps stops using Modal at $30 a month. You can change that in Settings > Faster Sims. If a sim stops at the limit, you can raise it and continue without paying again for the finished parts, or run the sim on your PC.

### Improvements

#### The Trinket Matrix no longer skips trinkets

The sim used to stop at 24 trinkets without telling you, so a trinket late in the alphabet was never tried.

- Keep one of your trinkets, and every other trinket is simmed next to it.
- With Every pair, up to 32 trinkets are all paired. With more, each one gets a quick test first and the best 32 are paired. If the trinket in your first slot is one of them, it is always paired.
- Trinkets that are left out are listed on the form and with the results.

#### Mythic+ and Mythic 0 are separate

Pick the trinkets from the Mythic+ rotation, from Mythic 0 dungeons, or both. Trinkets that only drop in Mythic 0 are simmed at the item level they can really reach.

#### Faster Trinket Matrix sims

Weak pairs are now dropped early, so only the best ones get the longest and most precise stage.

#### Trinket Matrix results that answer the question

The results now start with what to equip, how much DPS you gain and which trinket it replaces. If nothing beats what you wear, it says so.

- One ranked list shows each trinket in the sim once, with the raid, dungeon or profession it comes from. Filter it by raids or dungeons, or search by name.
- Click a trinket to see where to get it and add it to your wishlist.
- If you did not lock a trinket, you also see its best partners, and can add a pair to your wishlist.
- Gains too small to be sure about are grey.

#### Trinket Matrix remembers your item level

The form starts on the Champion track. After that it opens with the track and level you chose last, also after an update.

### Bug fixes

#### Faster Tier Slot and Consumable Matrix sims

These sims now drop weak setups early, as Top Gear already did. Before, they compared every setup to the end and could list one twice.

#### Delves and PvP in the Trinket Matrix

Trinkets from Delves and PvP are now really simmed. They were counted on the form, but the sim never ran them.

#### No trinkets with the wrong main stat

The Trinket Matrix no longer sims trinkets with a main stat your spec cannot use, such as an Intellect trinket for a Warrior. This also applies when you pick Anyone.

#### Trinket Matrix counts and results

The number of combos on the form now matches the sim, and pairs no longer show up twice in the results. Editing an earlier sim keeps Crafted, Delves and PvP checked.

#### The right track when you edit a trinket sim

Some item levels belong to two tracks, and editing an earlier sim could pick the wrong one. New sims now remember the track.

#### Hover to see what an item does

Consumables you can compare, raid buffs and the trinkets to keep in the Trinket Matrix now show their Wowhead tooltip on hover.

## v6.4.1 — 2027-01-01 — Release notes for v6.4.1

### Improvements

#### Sim settings in one place

Every sim page now shows its settings as one compact bar: Fight, Consumables and buffs, Advanced options, Talents and Rotation. Each button shows what is chosen, and a click opens it right below.

- Pick a common fight length with one click, or use the slider.
- When you compare several fights, a list shows exactly which ones the run sims.
- Consumables and raid buffs take up about half the space.
- Settings > Defaults now looks and works the same way.

#### Easier to compare consumables

With Multi-select on, click an item to choose it. Set the quality to gold, silver or both for everything at once, or change it per item. Top Gear shows how many consumable sets the run compares. The Consumable Matrix works the same way.

#### Saved setups in one menu

Your saved setups, "Save as new" and "Manage setups" now share one menu. Save shows up once you change something.

#### On/off options that are easier to read and click

Options such as Copy Enchants/Gems and Sim Highest Upgrade are now equal cards that turn gold when on. Click anywhere on a card to flip it. Top Gear, Drop Finder, Settings and the sim settings all use the same cards.

#### A simpler Trinket Matrix form

All choices now sit next to their labels. "Usable by" replaces two role settings that overlapped: pick your spec, DPS, tanks, healers or anyone.

#### Drop Finder starts on Raids

Drop Finder now opens with the Raids section selected, so you can pick a raid right away.

### Bug fixes

#### Trinket Matrix sims every trinket when asked

Choosing all trinkets still left out those for other roles. "Anyone" now includes them all.

#### Only current consumables

Flasks, potions and food from The War Within could show up while the app was loading. You now only see items from the current expansion, and your saved defaults are no longer cleared during loading.

#### Drop Finder choices no longer cut off

The raids and dungeons you picked are now fully visible in the summary line.

#### Pages that stay still

Raids, Dungeons and Drop Finder show their content right away when you come back to them, and no longer jump around while loading.

- The loot in Drop Finder stays in place while you choose raids, dungeons or another loot source.
- Pictures for World Bosses, Khaz Algar and Dragon Isles no longer load late every time.
- Pages have some space at the bottom.

#### Stay signed in when the app starts

After a launch or an update, the app could ask you to sign in again until you pressed F5. It now waits until it has finished starting, then signs you in.

## v6.4.0 — 2026-12-30 — Release notes for v6.4.0

### Improvements

#### A redesigned character page

The character page is easier to read, with fewer boxes and clearer titles. Each tab now shows its key number, such as your item level, raid progress, Mythic+ score or open vault slots.

- Raiding shows how far you are in each raid on every difficulty, your best kill of each boss and what is left. You can now look back at older raids too, newest expansion first.
- Mythic+ lists your weakest dungeon first. Times are green when in time and red when over time.
- Vault shows three equal slots per row, like the Great Vault, and the quickest way to open the next one.
- Hover a vault slot to see your best runs or raid kills this week. The tooltip always fits in the window.

#### Talent trees that fit your screen

The whole talent tree now fits in the window for every class, with sharper icons and your spec's art from the game behind it. Talents you did not pick lose their colour, and only talents with several ranks show a number.

#### A clearer website and setup guide

The website, README and setup guide now match the current app.

- The setup guide now explains how to run your first sim.

### Bug fixes

#### Click anywhere to pick a character

In the profile list, clicking a character's class or the empty space in its row now selects it, and the selected character is highlighted. Before, only the name worked.

#### No consumables now means no consumables

Drop Finder, the analysis pages, Trinket Upgrades and Upgrade Compare still used a default flask, food, potion, rune and weapon buff when you chose none. Their DPS was too high, and now it matches Quick Sim and Top Gear.

- Upgrade Compare also ignored the consumables and raid buffs you chose. It now uses them.
- Drop Finder no longer offers multi-select for consumables, because its sim never used those choices.
- Getting the stats of a Top Gear setup keeps that setup's consumables.

#### Correct Haste and Versatility

The character page and new sim results now show your real Versatility percent. Before, they showed the rating as a percent, such as 429%.

- The character page shows your real main stat. It always showed Intellect before.
- Haste no longer includes melee attack speed bonuses, which made it far too high for some classes.
- Sim results no longer compare your stats with a spec that uses another main stat.

#### DPS Timeline in the right order

Times on the DPS Timeline no longer jump back at the end, and each cooldown marker now sits at the time it was used. Hovering shows the time and DPS under your cursor.

## v6.3.2 — 2026-12-30 — Release notes for v6.3.2

### New features

#### See what your best set changes

Open a sim in History to see which items, talents or traits its best set changes, and how much DPS you gain.

- Each sim shows the character's spec icon, and its name in its class color. This includes failed sims.

### Improvements

#### Items look the same everywhere

Rankings, the gear panel, the Top Gear item list and the Wishlist now all show the item name first, then its item level, track and source.

- The item level gain is one number, such as +13.
- Your current gear sits between the gains and the losses in the rankings.
- Gems and enchants are on their own line.

#### A damage breakdown you can read

Each part of an ability or pet now has its own bar, sized as its share of the whole, and names are written out properly.

- You can select buff and ability names. The Wowhead tooltip is on the icon.
- Icons for buffs, consumables and abilities are sharp.

#### Notifications that stay out of the way

Notifications stack in the bottom corner and no longer cover each other or the run button.

#### A window that fits your screen

The app sizes itself to your screen the first time, then opens where you left it.

#### Start on the character you played last

Character search starts on the region and realm of the character you last played in game.

#### A simpler loot browser and Wishlist

The loot browser has fewer boxes and keeps older expansions together. The Wishlist asks before it clears your drops.

#### Updated Windows support

The Windows library behind saved credentials and SimC installs is up to date, and an unused library is gone.

#### Clearer choices in Drop Finder

You can see which raids and dungeons are selected, and which item level you are about to sim.

- Choose items as dropped, fully upgraded, or both. Each choice shows its item level.
- Selected raids and dungeons have a solid outline and a check mark.
- Difficulty buttons are all the same size.

#### Safer app updates

The updater now checks an update's signature a second time, right before installing it.

### Bug fixes

#### Missing raid pictures

Khaz Algar and Dragon Isles now have a picture on the Raids page.

#### Get app updates on the login screen

Updates weren't offered while the login or synchronization screen was showing. Now they are.

#### Pictures for new dungeons and raids

New places, such as Altar of Fangs, get their picture without an app update.

#### Wishlist badges open the right dungeon

Dungeon and boss badges opened Drop Finder without picking the dungeon. They now open the dungeon's page.

#### Smaller fixes

A few things that looked or worked wrong are fixed.

- Switching region in character search no longer keeps a realm from the old region.
- Results no longer guess an upgrade track for the item you wear.
- The page scrollbar starts below the top bar.
- The window edge should no longer flash white while you resize it.

## v6.3.1 — 2026-12-29 — Release notes for v6.3.1

### New features

#### Choose exactly what Top Gear compares

Untick an equipped item and no combination uses it. Your current setup is still simmed, so you have something to compare with.

- Weapons that fit in both hands have a counter in the loot browser. Pick two to try the same weapon in both hands, including two-handed weapons for Fury Warriors.
- The loot browser stays open while you add items, and lists them so you can remove one again.

### Improvements

#### A clearer Top Gear page

Equipped items have a shield, selected items have a softer color, and the loot browser opens right away on the tab and raid you used last.

#### Controls that look the same everywhere

Drop-downs, switches and tooltips now match across the app.

### Bug fixes

#### Use the app without Battle.net again

A synchronization error could cover the whole app when you weren't signed in. It no longer appears.

#### Try added weapons in both hands

One-handed weapons you add are now also tried in the off-hand if your class can dual wield.

## v6.3.0 — 2026-12-29 — Release notes for v6.3.0

### New features

#### See which boss to do first

Drop Finder now ranks bosses, dungeons and other sources by what one drop from them gains you on average.

- See how many of a boss's items are an upgrade for you.
- Sort by average gain, best drop or upgrade chance.
- Items that weren't simmed are listed, so the chance isn't too good to be true.

#### Find drops from more places

Drop Finder now covers Delves, Prey, Crafted, PvP, World bosses and Bonus rolls, depending on what the season has.

- Choose the stats, item level and embellishment for crafted items once, and all of them use it.
- Bonus roll item levels follow the Great Vault. Blizzard has not confirmed them.

#### Save your sim setups

Save your fight, buffs, consumables, rotation and custom SimC text under a name, and use it on any sim page in one click.

- Undo brings back the settings you had before.
- Export a setup to share it. Imports show any custom SimC text first.
- If a saved item is gone in a new season, the app tells you.

#### Compare Omnium Folio choices

Tick other choices in Top Gear to see which are best, alone or together with gear.

#### Sim the way you play

Choose the best rotation, Assisted Combat or One Button. The result says which one was used.

#### Rank Augmentation by group damage

Augmentation Evokers are now ranked by Group DPS, because most of their value goes to allies. Quick Sim shows it next to your own DPS.

#### Get a plain answer in Drop Finder

Results now start with the answer: the best drop, that your current gear is better, or that it is too close to call.

- Bosses and dungeons with the most likely upgrades come first.
- Small gains that may just be chance no longer count as upgrades.

#### Choose how your sidebar looks

Pick between Pages in view, Menus and Slim rail in Settings, or with the customize button at the bottom of the sidebar.

- Reorder sections, or hide the ones you don't use.
- See how many sims are in the queue.

#### See the stats of any result

Top Gear and Drop Finder can show the stats of a result right above its gear, and how far each one moves from your current stats.

#### Try the app with a sample character

You can look around and run a sim without a SimC export. When you're ready for your own, a link next to the export box takes you to the addon.

#### Set upgrade levels for all loot at once

The loot browser has one upgrade level for everything, and you can still change it for a single item.

#### Get a warning when a sim may be wrong

The app now tells you when something would make your DPS misleading.

- SimC doesn't know one of your items and leaves it out.
- Your export has no weapon, or several items are missing.
- Your talent build was made for a different version of the talent tree.

#### Import newer Mythic Dungeon Tools routes

Routes from current versions of Mythic Dungeon Tools now work. You can also stop using a route without deleting it.

#### Try an upcoming season early

If you host the app yourself, the new `RAIDBOTS_CHANNEL` setting loads test realm data. It is kept apart from live data.

### Improvements

#### Read results faster

Each result opens with one banner that shows your character, your DPS and what to do next.

- Item names use their quality color. Hover to see the item, or click to open it on Wowhead.
- Top Gear shows the margin of error next to the difference with your gear.
- Rankings come before gear and stat details in Drop Finder.

#### A more consistent look

Fonts, colors, buttons, icons and wording now match across the app, and small text is larger.

#### Do more without Battle.net

Settings and the wishlist now work without signing in. Pages that do need Battle.net say so and offer to connect.

#### Set up sims with less scrolling

Fight and consumable settings are now one-line summaries that open when you need them.

#### A calmer first visit

The changelog, guided tours and install prompt no longer open by themselves, and the menu starts closed on narrow windows.

#### Keep seasonal item boosts up to date

Boosts such as Ascendant Voidcore now follow the current season's data, and Top Gear shows the boosted item level.

#### Get help when a sim fails

Failed, cancelled and missing sims now explain what happened and what to do next. "Run again" in your history starts the same sim right away, and deleting a sim asks first.

### Bug fixes

#### Better numbers in Drop Finder

Tier tokens and curios of the current season are now simmed as the tier piece they give. Catalyst pieces keep the stats of the item you make them from.

#### Consumables stay as you set them

Your choices are no longer cleared while the item list loads or when it can't be loaded.

#### Safer custom SimC text

Custom SimC text and pasted exports can no longer read or write files on your computer.

#### Show the right trinkets for Discipline Priests

The Trinkets page treated Discipline as a damage spec. It now counts as a healer.

#### Correct loot and item levels

Several drops were shown with the wrong item level or from the wrong place.

- Raid bosses, Mythic final bosses and very rare Mythic drops.
- Heroic dungeons, +6 keys, and Great Vault slots for Mythic 0 and keys below +7.
- Dungeons that share an ID with a raid boss, such as Ruby Life Pools.
- Trinket heatmaps that used the Hero version of some trinkets.

#### Stop calling tiny differences meaningful

DPS differences inside the margin of error are no longer shown as real gains.

#### Fix adding items by hand

Items added to an empty slot, such as an off-hand next to a staff, are now part of the Top Gear comparison.

- Mages are no longer offered one-handed weapons in the off-hand.
- The raid list opens on the current raid.

#### Report sims correctly

Failed and cancelled sims are no longer announced as finished, and a sim no longer starts with a wrong step count.

#### Use more of the app with a keyboard

The Top Gear item menu, item checkboxes and history groups now work without a mouse.

## v6.2.2 — 2026-11-03 — Release notes for v6.2.2

### Improvements

#### Update frontend, backend, and desktop dependencies

Updated frontend, Rust backend, desktop, and build tooling dependencies.

## v6.2.1 — 2026-10-31 — Release notes for v6.2.1

### Improvements

#### Update frontend, backend, and desktop dependencies

Updated frontend, Rust backend, desktop, and build tooling dependencies, including Next.js, React,
reqwest, and Tauri components.

#### Refresh the public site

Refreshed the public GitHub Pages site and social preview.

## v6.2.0 — 2026-10-06 — Release notes for v6.2.0

### Improvements

#### Follow simulation progress in real time

Simulation status now shows live estimates, recent performance history, early combo results, and
logs as a run progresses. The sticky progress header keeps stage history and the Pause/Resume,
Cancel, log visibility, and CPU core controls at the top.

### Bug fixes

#### Keep source stats when catalyzing class set gear

Top Gear catalyst conversions for class set pieces now use the source item's secondary stats, and
each conversion remains distinct from the set item's default stats.

#### Recover dashboard preferences with duplicate IDs

Saved dashboard layouts now ignore duplicate widget and stat card IDs, preventing repeated panels
when browser storage contains duplicate entries.

## v6.1.3 — 2026-09-25 — Release notes for v6.1.3

### Bug fixes

#### Respect empty consumable selections

Quick Sim and Top Gear now explicitly disable consumables you set to None, overriding defaults
imported from SimulationCraft profiles.

#### Keep simulation reports in the result page

HTML reports and raw simulation data open within the result page, with a close control to return to
the simulation.

## v6.1.2 — 2026-09-23 — Release notes for v6.1.2

### Bug fixes

#### Refresh desktop and backend dependencies

Updated the desktop framework and updater, keyring integration, and supporting Rust libraries with upstream fixes and stability improvements.

#### Patch frontend security vulnerabilities

Updated Next.js to 16.3.6 and Sharp to 0.35.4, and patched PostCSS and Browserslist. This closes the published critical Next.js server and image-optimization advisories, the Sharp image-processing advisory, and frontend build-tool vulnerabilities involving source maps and custom browser statistics.

## v6.1.1 — 2026-09-17 — Release notes for v6.1.1

### Improvements

#### Support ARM64 private Docker hosts

Private Docker hosting now supports ARM64 Linux hosts with a native container image and SimulationCraft runtime, while the standard release tags continue to work on both amd64 and ARM64.

## v6.1.0 — 2026-09-08 — Release notes for v6.1.0

### Improvements

#### Keep What’s New focused on the current major release

The app's What's New feed now keeps every released minor and patch update from the installed major version visible, then resets to the new major version when the app moves forward.

- Review the complete 6.x release series while running a 6.x build without losing earlier minor or patch notes after dismissing the popup.
- Keep unreleased notes separate from the released major-version history while preserving the existing unread indicator.

#### Make the public release notes easier to browse

The GitHub Pages release-notes archive now presents a clean end-user view without maintainer release workflow details.

- Choose a specific stable version to show only that release's notes, with a shareable version URL.
- Open the linked GitHub release tag directly from each version heading.

#### Keep simulation status updates usable during outages

Result pages now keep the last successful simulation state visible while status requests retry with capped backoff and expose a Retry now action. Scenario toolbars use a compact owner-scoped status request and continue tracking active siblings until they finish.

#### Recover partial scenario submissions

Multi-scenario submissions now keep successful jobs and failed definitions separate. A warning identifies failures and links back to the original setup so the remaining scenarios can be retried.

#### Reduce dashboard and history refresh work

Dashboard refreshes request a bounded recent history page, while history statistics use an aggregate storage query instead of loading result archives.

#### Preserve queue order across runner retries

Queue reorders now remain effective when admission waits cross a retry timeout, so the next job follows the order shown in Queue.

### Bug fixes

#### Protect active simulations from retention cleanup

History retention and clear operations now remove only unpinned terminal jobs, apply limits per owner, and leave pending, running, and paused simulations available.

#### Keep operational state network fresh

The service worker no longer serves cached operational status or game-data state while offline; immutable assets remain cacheable.

#### Preserve desktop sessions through transient auth outages

Desktop session restore now tolerates a short backend delay and transient authentication failures without clearing a valid session token.

#### Make onboarding and confirmation flows mode- and keyboard-aware

Light mode shows only applicable setup steps, and confirmation dialogs now manage focus, support Escape, and stay open when an asynchronous confirmation fails.

#### Reconcile partial history mutations

Bulk delete and pin actions now refresh authoritative state after mixed results and report failed items without losing successful updates.

## v6.0.1 — 2026-09-06 — Release notes for v6.0.1

### Improvements

#### Keep major release highlights visible

What's New now shows updates since the last app version a user dismissed, including the current major release when they install a later patch directly.

- See major changes alongside follow-up patch fixes without manually duplicating release notes.
- Use the unread indicator on the profile menu to reopen unseen updates.

#### Filter What’s New by release version

What’s New now includes compact version tags for the releases in the current update feed.

- Filter the popup to one release or return to All versions without leaving the app.

#### Put Raid Vault first on character details

The character detail Vault tab now places the Raid Track above the Mythic+ Track so raid progress is visible first.

- Keep the existing raid and Mythic+ vault slots, activity details, and reward calculations unchanged.

#### Keep source-mode release notes current

Desktop development now synchronizes changelog data before the frontend starts, so source launches include the latest released version in What’s New.

- Apply the same changelog refresh to the Tauri `dev:desktop` path used by desktop development.

### Bug fixes

#### Prevent duplicate weekly Great Vault dungeon counts

Great Vault weekly Mythic+ activity now counts current-period dungeon runs once instead of counting season-best copies again.

- Keep season-best records out of weekly vault progress and per-slot activity popovers.

#### Wait for the embedded backend on startup

Desktop startup synchronization now waits for the embedded backend to become available and retries the initial data sync automatically when the frontend opens before the backend is ready.

- Keep the launch screen in a waiting state for transient backend startup failures.
- Treat an already-running synchronization as progress instead of a fatal error.

## v6.0.0 — 2026-09-06 — Release notes for v6.0.0

### New features

#### Prioritize Drop Finder activities

Drop Finder rankings now summarize which raid bosses and dungeons are the best next targets for the current character.

- Compare unique item rewards, likely upgrades, and the best DPS gain for each source.
- Select a boss or dungeon to filter the rankings to matching combinations, switch directly to another source, or use Show all sources to clear the filter.

#### Show every Mythic+ season dungeon best

The character Mythic+ overview now lists every dungeon in the active season with the character's best completed run.

- Compare each dungeon's highest completed key, Mythic+ rating, and fastest completion time in one table.
- Keep dungeons with no completed run visible so missing season coverage is easy to spot.
- Keep season-wide bests separate from the current week's vault activity and completed-run count.

#### Filter Warcraft Logs parses by difficulty

Warcraft Logs raid data now keeps LFR, Normal, Heroic, and Mythic parses distinct instead of combining every difficulty into one result.

- Request each raid difficulty explicitly and label per-boss rankings with the difficulty they came from.
- Filter the Raiding tab by Needed difficulties based on the character's Blizzard kills, All difficulties, or an individual difficulty.
- Keep the selected parse difficulties across refreshes while preserving the existing Warcraft Logs summary and report views.

#### Add optional Raider.IO and Warcraft Logs character data

Character pages can now combine Blizzard data with public Raider.IO and Warcraft Logs data without making either provider a dependency.

- Raider.IO is enabled by default and can be disabled under Settings > Integrations; it adds current-season Mythic+ scores, best runs, raid progression, attribution, and profile links.
- Warcraft Logs activates after valid credentials are saved and adds latest-zone rankings, five recent public reports with report dates and end times, and per-boss best and median parses, public kills, best amounts, metrics, and specs.
- The integration settings explain what belongs in each Warcraft Logs field and show the exact redirect host and port for the current app address; private reports and private OAuth/PKCE access are not used.
- Personal Warcraft Logs credentials take precedence over shared hosted credentials, while environment credentials take precedence over the administrator-managed fallback. Secrets remain protected and are never returned by the API.

#### Adjust cores for running simulations

Running simulations now expose a live Cores selector on the result page so CPU usage can be adjusted without cancelling the job.

- Apply a new core count while the simulation continues, including across staged SimC runs.
- Choose from one core up to the maximum worker-thread count configured when the simulation started.
- Keep the control scoped to the simulation owner and disable it when the running process cannot be controlled.

### Improvements

#### Simplify SimC profile context

Simulation pages no longer show a separate Active Character banner when the imported profile already provides that context.

- Keep the SimC export and detected character details as the focused profile context.
- Continue synchronizing the shared active-character state automatically for defaults, history, dashboard, and rich presence.

#### Refine the tracked-character dashboard

Tracked Characters now use lighter grouping and better vertical balance.

- Replace heavy nested overview and vault frames with softer surfaces, a compact stat divider, and a focused selected-character accent.
- Anchor overview actions to the bottom of the card and add breathing room below the dashboard widget.

#### Make Wishlist slot grouping easier to scan

Wishlist's By Slot view now makes each gear section easier to scan.

- Show the slot name at the top of each grouped section.
- Remove redundant nested cards so saved items use a flatter layout.

#### Rework Top Gear rankings layout

Top Gear rankings now keep item details, performance metrics, and row actions in separate responsive regions so long item and talent combinations stay readable.

- Reserve aligned columns for DPS change, DPS, item level, and actions so values and buttons do not overlap the item details.
- Move the Best marker into the item-content area and tighten row and header spacing to use the available space more effectively.
- Stack the ranking content cleanly on narrower screens while preserving the existing filters and actions.

#### Flatten character detail sections

Character tabs and simulation result sections now avoid redundant nested containers so the useful data occupies more of the page.

- Keep the specialization label and talent controls directly inside the outer Talents section instead of placing them in a second card.
- Remove the extra Raid progression frame and compact the Mythic+, Raiding, and Vault section headers and spacing.
- Preserve responsive stacking and the existing filters, refresh actions, and talent controls while reducing visual nesting.

#### Give simulation gear panels a cleaner layout

Simulation result gear panels now give the character artwork and equipped gear the space they need while keeping comparison stats easy to scan.

- Use a full-width class backdrop and centered gear arrangement inside the Character Panel, with the character render shown at full opacity.
- Place live or exact simulated stats in a separate right-hand panel at roughly 30% width on wide screens, stacking it below the gear panel on smaller screens.
- Remove the redundant Best Gear heading from inside the Character Panel.

#### Make Mythic+ overviews more compact

Character Mythic+ overviews now use a responsive widget grid to show more progression data without a long vertical stack.

- Review the Mythic+ summary and season dungeon bests side by side on desktop.
- View weekly vault progress and Raider.IO details in adjacent widgets, with vault slots arranged across the card.
- Keep the layout stacked and readable on narrow screens.

#### Make Raiding overviews more compact

Character Raiding overviews now place Blizzard progression and Warcraft Logs data in adjacent responsive widgets when both providers are enabled.

- Keep raid expansion, group, and parse controls with the Blizzard progression widget.
- View Warcraft Logs rankings and recent public reports beside raid progress on wider screens.
- Expand Blizzard progression to full width when Warcraft Logs is disabled and stack the widgets on narrow screens.

#### Share Great Vault trackers across character tabs

The Mythic+ and Raiding tabs now reuse the Vault tab's Great Vault tracker widgets.

- See the same per-slot activity popovers, completion placeholders, and unlocked item levels from every character tab.
- Keep weekly thresholds, activity details, and reward-level calculations consistent across the character experience.

#### Make tracked characters easier to scan

The dashboard's tracked-character card now uses its available space more effectively, keeping the character overview compact while giving the vault a clear vertical home.

- Review tracked characters, profile links, level, class, item level, and actions in a compact overview column.
- View Raid Vault above Mythic+ Vault in an aligned vault column with equal-height containers and responsive mobile stacking.
- Keep vault rewards inside the same aligned container without repeating the weekly progress summary.

#### Make Simulation History selection and actions clearer

Simulation History now keeps row actions visible and makes multi-row selection, filtering, and mobile scanning easier.

- Select day groups or individual rows, use Shift to select a range, and use Ctrl or Cmd to add or remove individual rows.
- Use the simulation-type filter alongside character, pin, and search filters, with the controls reordered for quicker scanning.
- Keep Pin, Rerun, and Delete actions in the row layout with clear colored buttons instead of hiding them behind hover state.

#### Reduce header clutter

The top bar now keeps its most useful actions compact without removing functionality.

- Open What's New from the profile menu instead of a separate full-width header button.
- Use App search to open the shared-result workflow; Import Result no longer occupies the top bar.
- Start the current page tour from a standalone help icon outside the mobile More menu, which is reserved for App search.

#### Make navigation and recovery easier

Core pages are easier to discover and recover when runtime game data or a network request is unavailable.

- App search now includes Queue, Raids, Saved Routes, Wishlist, Crest Upgrades, analysis tools, and Trinket Heatmaps.
- The Analysis navigation group stays active while browsing Trinket Heatmaps.
- Raids now prefer the same runtime expansion and raid catalog data used by Dungeons, while retaining artwork fallbacks and a retry action.
- Saved Routes now reports load, save, delete, and clipboard failures through in-app notifications instead of browser alerts.

#### Preserve complete raid catalogs and artwork

Raid browsing now keeps historical and current content available even when runtime data is incomplete.

- The Raids page retains the complete Blizzard raid catalog across every expansion instead of replacing it with only active-season rows.
- Current raids identified by game-context encounter or instance IDs are assigned to the active expansion when the catalog omits that metadata.
- Drop Finder and Raids share ordered artwork fallbacks and recover from failed image requests instead of leaving current raid tiles blank.

#### Make simulation recovery states actionable

Simulation workflows now expose the state needed to recover from unavailable services, saved-input edge cases, and failed settings updates.

- History character filters preserve names and realms containing hyphens, and reruns open the matching tool for Top Gear, Drop Finder, analysis, and upgrade simulations.
- Drop Finder distinguishes catalog loading, empty results, and request failures, retries catalog requests, ignores stale responses, and blocks launch until a full character export is parsed.
- Settings now reports failed simulation-setting loads and saves, retries stale loads safely, and rolls failed changes back to the last confirmed value.

#### Monitor and manage simulation queues

Simulation runs now support a configurable parallel-job limit, with clear queue visibility across desktop, hosted Docker, and the dashboard.

- Set the number of parallel simulations from Settings > Simulation Performance; Docker-hosted changes are restricted to administrators.
- Monitor running and queued simulations from the global activity card, including from a simulation's own result page.
- Queued simulations now clearly explain that SimC has not started, show the current queue position, and link directly to queue management instead of displaying misleading zero-progress details.
- Cancel queued or running simulations directly from the activity card.
- See the current queued-job count on the dashboard, which refreshes automatically while simulations are in flight.

#### Connect Wishlist and Upgrade Planner

Wishlist targets and owned-item upgrades now follow one clear gear roadmap without duplicating entries.

- Use Drop Finder to save gear you still need to Wishlist, then review or simulate those targets from the Wishlist page.
- Open Upgrade Planner to select items already present in your SimC export and add their upgrade paths to Gear Roadmap.
- See the matching character's Wishlist count and move between Drop Finder, Wishlist, and Upgrade Planner from one Upgrades navigation group.
- Reorder roadmap entries, mark upgrades complete, and track planned costs against available currencies.

#### Search and save Trinket result combinations

Upgrade Trinket results are now easier to scan and turn into Wishlist plans.

- Search by a specific trinket name or combination to narrow the result matrix.
- Save a trinket pair directly to the matching character's Wishlist; eligible upgrade trinkets are added together.
- The old-season and Turbulent trinket filter appears in results only when those candidates were included when the simulation was launched.

#### Share and open simulation results anywhere

Completed simulation results can now travel as portable `.wldps` files and open in another WhyLowDps app with the same result view.

- Use Share result file on a completed result page, then import the file from the header or by dragging it into the web or desktop app.
- On Windows, double-clicking a `.wldps` file launches WhyLowDps when it is closed or focuses the existing app when it is already running.
- Shared results include the display data needed for review without requiring the original simulation job or account.

#### Understand result variation at a glance

Result pages now place a clearer analysis section at the bottom, helping you interpret DPS variation and compare upgrades without overreacting to simulation noise.

- View an estimated DPS distribution with P5, P25, P50, P75, and P95 percentile markers.
- See a 95% confidence interval for the reported DPS mean when iteration data is available.
- Compare Top Gear deltas against an uncertainty threshold labeled Meaningful, Within noise, or Needs more data.
- Read stat plots against a visible baseline and compare stat weights using ranked relative bars.
- The Result Insights section starts collapsed so the primary result remains the first thing you see.

#### Enrich character detail pages

Character detail pages now bring profile, progression, profession, and external character information together in the Profile tab.

- See active specialization, faction, guild, achievement points, item levels, Mythic+ score, highest key, top dungeon, weekly vault progress, and current-season raid progress when Blizzard provides the data.
- Review primary and secondary professions with their available skill-point progress in a card styled with the character attributes.
- Open consistent Armory, Warcraft Logs, and Raider.IO links for characters with spaces, apostrophes, and realm slugs.
- Character data refreshes in the background after 15 minutes while the page is visible, keeps the last successful snapshot during failures, and recovers when the page becomes visible again.
- Mythic+ summaries use current-season best runs when the profile index does not include period best-run entries.

#### Show character artwork clearly

Character profile and character-list cards now pair Blizzard's class backgrounds with clearly visible character renders.

- Use the matching `armory_bg_class_<class>.jpg` artwork behind each character.
- Keep the character render above the card gradient at full opacity so equipment and roster views are easier to recognize.

#### Show Great Vault activity per slot

Weekly Mythic+ runs and raid boss kills are now available from every individual Great Vault slot card.

- Hover or focus a Mythic+ or Raid slot to open a game-style activity popover without permanently expanding the vault layout.
- Tap a slot on mobile to keep its activity details open, and dismiss the popover by clicking elsewhere or pressing Escape.
- Tracked-character dashboard cards and character detail pages use the same weekly activity data, so slot progress and the underlying runs or kills stay aligned.

#### Consolidate external character data

Character Mythic+ and Raiding tabs now place each provider's unique information alongside the canonical Blizzard data, so the same score and raid totals are not shown twice.

- Mythic+ keeps Blizzard's score, vault, and recent runs as the primary view and fills missing summary values from Raider.IO, with ranks, best-run scores and levels, completion dates, and direct run links shown inline.
- Raiding keeps Blizzard boss kills and difficulty data as the canonical view, adds Warcraft Logs boss metadata inline, and uses Raider.IO for active-raid AOTC and Cutting Edge milestones, achievement dates, scan freshness, attribution, and the profile link.
- Warcraft Logs remains a separate card for unique latest-zone ranking metrics and five recent public reports with start and end dates.
- Raider.IO progression and achievement entries are filtered against the active Blizzard raid list so stale or inactive raids do not reappear.

#### Default Raiding to the latest expansion

The character Raiding tab now opens on the latest concrete expansion so raid progression is immediately visible.

- The generic `Current expansion` option is no longer shown when it does not map to the character's raid data.
- The final expansion in the available raid data is selected by default, while `All expansions` remains available for browsing older content.

### Bug fixes

#### Preserve data-page state during failures

Transient refresh and mutation failures no longer turn valid page state into misleading empty screens.

- History keeps already-loaded simulation rows visible when a refresh fails and provides an inline retry action.
- History mutations now surface delete, clear, pin, and configuration failures instead of failing silently.
- Queue polling pauses while its browser tab is hidden, and row actions are disabled while a request is in flight.

#### Keep raid data complete and resilient

Raid rows now retain every real boss, including bosses with zero kills, while ignoring catalog-only trash placeholders.

- Warcraft Logs metadata is merged into the matching Blizzard boss row without replacing Blizzard kill and difficulty data.
- Provider failures, outages, rate limits, refreshes, and missing rankings leave the last usable snapshot and Blizzard raid data visible.

#### Show current raid progression

The character Raiding tab now displays current-season raid progress when the active raid pool identifies bosses instead of raid instances.

- Active raid filters now match both raid instance IDs and boss encounter IDs returned by the game data context.

#### Keep the login screen in view

The login screen now keeps the WhyLowDps logo visible on short desktop and mobile windows while allowing longer credential setup content to scroll.

- Prevented overflowing login content from being centered above the viewport.
- Preserved the centered layout when the full screen fits.

#### Surface data and UI failures safely

Data synchronization and common dialogs now make failures visible and keep keyboard users oriented.

- Initial game-data synchronization reports backend and status failures with a manual recovery action instead of leaving a misleading automatic-retry state; hidden tabs no longer continue background polling.
- Light mode now exposes only the explicit public gear catalog and conversion endpoints, keeping other gear paths protected.
- Route copy and credential setup errors use in-app feedback, while changelog, command-palette, loot, and route dialogs restore focus and support keyboard dismissal.

## v5.0.1 — 2026-08-31 — Release notes for v5.0.1

### Bug fixes

#### Keep stable release notes synchronized

Stable releases promoted from a developer build now move the release notes into the versioned archive and update the app and GitHub Pages data together.

- The promotion commit updates `master` so the published changelog cannot remain on `Unreleased` after a successful release.

## v5.0.0 — 2026-08-31 — Stable release archive

### Improvements

#### Override simulation performance per launch

Simulation launch controls now include a performance menu for one-time CPU thread overrides, while the main launch button continues to use the saved default.

- Choose Balanced, Performance, or Maximum for an individual simulation without changing Settings.

#### Configure simulation timeouts

Simulation settings now let you control how long a simulation may run and how long it may go without producing output, with a two-hour total timeout by default.

- Adjust the total and no-output timeouts from Settings > Simulation; values are saved with your account.

#### Organize settings by purpose

Settings are now grouped into focused tabs so simulation controls, default options, and application behavior are easier to find.

- Default Options has its own tab, while Clipboard Import, Close Behavior, and Share over LAN are grouped under Application.
- Removed the redundant Quick repairs panel in favor of the tab navigation.

#### Paginate large Top Gear result lists

Top Gear rankings now use fixed-size pages instead of mounting every combination in one list, keeping large result sets more responsive and reducing WebView memory use.

- Use Previous and Next to browse results; only the current page is rendered.

#### Select only eligible Top Gear items

Top Gear now offers an Eligible quick selection that keeps equipped items and selects only alternatives valid for the active character, specialization, and item-level rules.

- Use Eligible in the Top Gear quick actions to leave off-spec and low-level alternatives unselected.

#### Keep WoW tools and custom links one click away

The dashboard Quick Links widget now includes popular WoW tools such as Wowhead, Raidbots, WoWAnalyzer, Warcraft Logs, and Raider.IO, with clear icons and new-tab links.

- Add custom http:// or https:// URLs from the Quick Links editor.
- Choose an icon for each custom link from the built-in icon picker; links are saved locally with the rest of the dashboard preferences.

#### Persist recent SimC profile history

Recent SimC exports in the History list now persist locally, so they remain available after reloading the app or navigating between SimC pages.

- History remains limited to the 20 most recent exports and can still be cleared from the profile dropdown.

#### Filter legacy trinkets from Upgrade simulations

Upgrade Trinkets now defaults to current-season raid and dungeon sources, with an opt-in setting for old-season and Turbulent trinkets when those items are still relevant.

- Current-season filtering is applied before simulation combinations are generated, so excluded trinkets are not simulated.
- The setting can be enabled from the setup form or from the results view.

#### See the exact combination count before launching

Top Gear and Upgrade Compare now finish calculating the full combination count before a simulation can start, and explain clearly when the total is above the configured launch limit.

- The count continues past the configured limit so the exact total is shown.
- Simulation launch stays disabled while the count is computing or above the limit.
- Over-limit counts show the configured maximum and why the simulation cannot start.

#### Keep simulation progress visible across pages

Active simulations now remain easy to monitor after navigating to another page, with a compact progress card and a completion notification when the result is ready.

- The activity card appears on other pages and can be minimized to a small bottom-right indicator.
- The duplicate activity card is hidden while viewing that simulation's own progress or result page.

#### Keep long simulations and stage timing accurate

Simulation stage timers now use the job's persisted runtime timing, so leaving and reopening a simulation no longer resets the current stage clock. Longer simulations also have more time to finish before the total timeout is reached.

- Stage timing remains accurate through navigation, reloads, and pause/resume.
- The SimC total timeout is now two hours while the no-output timeout remains 10 minutes.

#### Rework the release pipeline

The release pipeline now separates automated developer builds from stable release promotion for a cleaner, more reliable release cycle.

- Pushes to `dev` publish the tested moving developer release.
- Stable releases can promote the tested developer build from the Release workflow.

### Bug fixes

#### Keep Full Mode after desktop updates

The desktop app now keeps your Light or Full Mode choice after an update, so returning players are not sent through the tour again.

#### Select consumables without opening a web page

Consumable choices now select directly when you click their labels, while the Wowhead link is a separate, clearly marked action.

#### Show the item's actual bonus stat

Item badges now prioritize the equipped item's bonus IDs, so bonuses such as Leech no longer appear as a stale or incorrect stat.

#### Rerun simulations with their original setup

Rerunning a saved simulation now reuses its exact SimC input, options, item data, and specialized simulation metadata, so reruns no longer start with an empty item selection.

- The new simulation opens on its running page immediately, keeping progress visible instead of running only in the background.

#### Select restored SimC profiles automatically

SimC exports restored or supplied outside the profile selector now automatically select the matching saved or recent profile instead of leaving the selector blank.

#### Use the selected target item level for trinket candidates

Trinket heatmaps now apply the selected target item level to fallback drops, preventing base-level variants from being simulated alongside the selected Myth upgrade level.

- Myth 6/6 selections no longer add raw 108 item-level variants to a 334 target simulation.

#### Show accurate Top Gear combination counts

Selecting all available gear items now keeps the selected item identities aligned with the resolved gear data, so the combination count no longer remains at zero during the selection update.

## v4.1.1 — 2026-08-25 — Release notes for v4.1.1

### Bug fixes

#### Keep loot icons and selected tooltip details in sync

Drop Finder item cards now keep their icons visible through reliable fallback sources, while Wowhead tooltips use the selected difficulty and upgrade level so item levels and stats match the card.

- Show a fallback icon when a primary game icon source is unavailable.
- Refresh tooltip data when the selected difficulty or upgrade level changes.

## v4.1.0 — 2026-08-24 — A clearer, more reliable simulation workspace

### New features

#### Explore the app with guided tours

Page-specific tours now walk you through the dashboard, simulation, upgrade, analysis, and loot workflows when you need a quick orientation.

- Start the current page tour from the help button in the header.
- Tours can follow interactive choices and continue when the next part of a workflow opens.
- Replay a completed tour whenever you want a refresher.

#### Make System Health an optional dashboard widget

System Health no longer takes up a fixed block above the dashboard. Add it only when you want a live readiness summary alongside the other dashboard widgets.

- Open Customize, choose Add Widget, and select System Health when you want the compact readiness summary on the board.
- Drag, resize, or remove the widget like the other dashboard sections; your choice is saved locally.
- Open Settings > Health for detailed diagnostics and repair actions when something needs attention.

### Improvements

#### Choose and monitor the managed SimC runtime

Hosted and desktop runtime controls now expose weekly and nightly channels, available versions, update status, and safer runtime validation.

- Select a SimC channel or a specific available runtime version from Settings > Updates.
- See the active channel and version in the admin sidebar when hosted runtime controls are available.
- Runtime updates validate the downloaded binary and retry incomplete manifest or release metadata before use.

#### Browse the permanent changelog history

The full versioned release archive now lives on the generated GitHub Pages changelog, while the in-app popup stays focused on the latest update.

- Open the archive from View changelog history in the What's New popup.
- Stable releases remain linked to their original GitHub release tags.

#### Keep readiness and runtime updates reliable

Readiness checks, staged data refreshes, managed runtime updates, and release metadata now preserve useful status and the last-known-good state when an update is incomplete.

- See the current SimC channel and version in the admin sidebar when runtime controls are available.
- Retry incomplete manifest or release metadata before activating a managed runtime update.
- Validate runtime binaries before they are used for simulations.

## v4.0.0 — 2026-08-21

### New features

#### Use separate accounts by default

Battle.net users now have separate simulations, routes, profiles, history, and browser state in desktop and hosted mode. Desktop Light mode remains a persistent device-local guest account.

#### Manage hosted users and Blizzard credentials

Hosted deployments can manage access and rotate their Blizzard application credentials without restarting the deployment.

- Configure a BattleTag allowlist and administrator/member roles.
- Disable access or revoke active sessions when needed.
- Add, rotate, select, or remove hosted Blizzard application credentials at runtime.

#### Install WhyLowDPS as a hosted PWA

The hosted web app now includes an installable manifest, service worker, offline shell, update prompt, and browser or iOS installation guidance.

#### Run a private Docker-hosted instance

WhyLowDPS now has a prebuilt amd64 Docker deployment for private, single-instance hosting with a persistent data volume, release image pinning, health checks, and backup scripts.

#### Share the desktop app over your trusted LAN

Desktop Settings can share WhyLowDPS with phones on the same trusted private network through one-time QR/link pairing and persistent paired-device management.

### Improvements

#### Use WhyLowDPS comfortably on mobile

Navigation, action bars, dense results, settings, and dialogs now adapt to smaller touch screens, including phone safe-area support and full-height mobile flows where useful.

#### Make account, dungeon, and release workflows clearer

Account switching, account actions, Light-mode raid browsing, dungeon fallbacks, Docker hosting, release assets, and the public hosting guides now preserve useful state and expose the important next action more clearly.

#### Keep running simulations and hosted data reliable

Progress, profilesets, and statistics use the available page width more effectively. Hosted game-data and SimulationCraft refreshes validate staged data and retain the last-known-good state during degraded season rollovers.

### Bug fixes

#### Keep simulation and account flows on the right route

Dungeon and Mythic+ route inputs are no longer parsed as character imports when they also contain name-like lines. Related-scenario refresh loops, account switching, and hosted Docker persistence are more reliable.

## v3.8.0 — 2026-08-16

### New features

#### Recent character search history

Find recently used characters from the header with filtering and one-click navigation.

#### Pause, resume, and rerun simulations

Control active simulations from the result screen and rerun saved inputs in one click.

#### Shared notification center

Review simulation results and app updates from persistent local notification history.

### Improvements

#### Clearer running simulation status

Progress, profilesets, and statistics now use the available page width more effectively.

### Bug fixes

#### More reliable desktop notifications

Completed simulation notifications are deduplicated and keep their in-app result action. App updates are recorded in notification history while the existing updater remains the live install flow.

## v3.7.0 — 2026-08-14

### New features

#### Setup checklist and command palette

Get a guided setup status and direct access to common workflows and repair areas.

#### Shared active-character context

Keep the active character consistent between the dashboard and simulation workspace.

### Improvements

#### Backup and restore safeguards

Export and restore versioned local simulation data while excluding credentials, tokens, caches, and runtime binaries.

### Bug fixes

#### More reliable desktop file handoff

Desktop launches now accept SimC and text files through associations, drag-and-drop, and second-instance handoff.

#### Clearer setup recovery

Setup status, repair areas, URL-addressable Settings sections, feedback semantics, and keyboard focus states are easier to find and understand.

## v3.6.0 — 2026-08-13

### New features

#### Season-aware Loot Browser

Group loot by expansion, season, and the active dungeon rotation.

#### Resizable Loot Browser instance panel

Resize the instance panel with mouse or keyboard controls.

### Bug fixes

#### More stable historical dungeon views

Active dungeons stay in the active group, source-expansion links remain available, current-season item-level controls are preserved, and incomplete metadata uses trusted fallbacks.

## v3.5.2 — 2026-07-17

### Documentation

#### Repository governance documentation

Added the project license, contribution guide, security policy, code of conduct, and roadmap.

### Improvements

#### Clearer raid-buff source badges

Hover explanations now clarify Override, Manual, and Default sources.

### Bug fixes

#### A less disruptive What's New popup

The in-app changelog no longer blocks Windows title-bar controls or window dragging.

## v3.0.1 — 2026-05-18

### Improvements

#### Structured release notes and downloads

Release artifacts include a recommended download, SHA256 checksums, and explicit Windows, SmartScreen, and Battle.net credential notes.

### New features

#### Discord invite and quick links

A first-launch Discord invite and sidebar links make community access easier.

## Release index

These stable tags are preserved in the repository. Releases whose detailed notes have not yet been migrated into the sections above remain selectable in the changelog page and link to their original release tag.

| Version | Tagged | Version | Tagged |
| --- | --- | --- | --- |
| v6.4.1 | 2027-01-01 | v6.4.0 | 2026-12-30 |
| v6.3.2 | 2026-12-30 | v6.3.1 | 2026-12-29 |
| v6.3.0 | 2026-12-29 | v6.2.2 | 2026-11-03 |
| v6.2.1 | 2026-10-31 | v6.2.0 | 2026-10-06 |
| v6.1.3 | 2026-09-25 | v6.1.2 | 2026-09-23 |
| v6.1.1 | 2026-09-17 | v6.1.0 | 2026-09-08 |
| v6.0.1 | 2026-09-06 | v6.0.0 | 2026-09-06 |
| v5.0.1 | 2026-08-31 | v5.0.0 | 2026-08-31 |
| v4.1.1 | 2026-08-25 | v4.1.0 | 2026-08-24 |
| v4.0.0 | 2026-08-21 | v3.8.0 | 2026-08-16 |
| v3.7.0 | 2026-08-14 | v3.6.0 | 2026-08-13 |
| v3.5.2 | 2026-07-17 | v3.5.1 | 2026-07-17 |
| v3.5.0 | 2026-07-10 | v3.4.2 | 2026-07-07 |
| v3.4.1 | 2026-06-29 | v3.4.0 | 2026-06-23 |
| v3.3.1 | 2026-06-18 | v3.3.0 | 2026-06-16 |
| v3.2.0 | 2026-06-14 | v3.1.2 | 2026-05-25 |
| v3.1.1 | 2026-05-24 | v3.1.0 | 2026-05-19 |
| v3.0.1 | 2026-05-18 | v3.0.0 | 2026-05-18 |
| v2.6.0 | 2026-05-13 | v2.5.4 | 2026-05-12 |
| v2.5.3 | 2026-05-12 | v2.5.2 | 2026-05-11 |
| v2.5.1 | 2026-05-11 | v2.5.0 | 2026-05-11 |
| v2.4.0 | 2026-05-09 | v2.3.1 | 2026-05-08 |
| v2.3.0 | 2026-05-07 | v2.2.0 | 2026-05-06 |
| v2.1.0 | 2026-05-06 | v2.0.0 | 2026-05-05 |
| v1.8.0 | 2026-05-04 | v1.7.0 | 2026-05-03 |
| v1.6.0 | 2026-05-01 | v1.5.1 | 2026-04-29 |
| v1.5.0 | 2026-04-29 | v1.4.2 | 2026-04-28 |
| v1.4.1 | 2026-04-28 | v1.4.0 | 2026-04-28 |
| v1.3.1 | 2026-04-23 | v1.3.0 | 2026-04-23 |
| v1.2.4 | 2026-04-22 | v1.2.3 | 2026-04-21 |
| v1.2.2 | 2026-04-21 | v1.2.1 | 2026-04-21 |
| v1.2.0 | 2026-04-21 | v1.1.0 | 2026-04-20 |
| v1.0.2 | 2026-04-20 | v1.0.1 | 2026-04-20 |
| v1.0.0 | 2026-04-20 | v0.9.5 | 2026-04-19 |
| v0.9.4 | 2026-04-19 | v0.9.3 | 2026-04-19 |
| v0.9.2 | 2026-04-19 | v0.9.1 | 2026-04-18 |
| v0.9.0 | 2026-04-18 | v0.8.0 | 2026-04-14 |
| v0.7.1 | 2026-04-14 | v0.7.0 | 2026-04-14 |
| v0.6.1 | 2026-04-12 | v0.6.0 | 2026-04-12 |
| v0.5.0 | 2026-04-11 | v0.4.4 | 2026-04-11 |
| v0.4.3 | 2026-04-11 | v0.4.2 | 2026-04-11 |
| v0.4.1 | 2026-04-11 | v0.4.0 | 2026-04-11 |
| v0.3.0 | 2026-04-11 | v0.2.4 | 2026-04-09 |
| v0.2.3 | 2026-04-09 | v0.2.2 | 2026-04-09 |
| v0.2.1 | 2026-04-09 | v0.2.0 | 2026-04-09 |
| v0.1.0 | 2026-04-09 |  |  |