# WhyLowDPS

Sim your World of Warcraft character on your own PC, find your best gear, and see which bosses to run next. Free and
open source, for Windows.

**[Download for Windows](https://github.com/JosephLteif/WhyLowDPS/releases/latest)** · [Getting started](docs/getting-started.md) ·
[Website](https://josephlteif.github.io/WhyLowDPS/) · [Discord](https://discord.com/invite/ZjxQv5kFxe)

![Top Gear result with the best DPS, the gain over current gear, and the character with the items to equip](docs/assets/screenshots/result-profile.png)

## Run your first sim

1. [Download the app](https://github.com/JosephLteif/WhyLowDPS/releases/latest), install it, and choose **Continue without Battle.net**.
2. In the game, install the free Simulationcraft addon, type `/simc`, and copy the text.
3. Open **Quick Sim** in WhyLowDPS, paste the text, and select **Run Simulation**.

You don't need an account. Connect Battle.net later to add your characters and Great Vault. See
[Getting started](docs/getting-started.md).

## What you can do

| You want to | Use |
| --- | --- |
| Check your DPS | **Quick Sim**, with a damage breakdown and a timeline |
| Find your best gear | **Top Gear**, which compares the items you own |
| Pick your next raid or dungeon | **Drop Finder**, which ranks bosses by expected DPS gain |
| Spend crests well | **Crest Upgrades** |
| Compare trinkets, tier pieces or consumables | **Trinket**, **Tier Slot** and **Consumable** matrices |
| Prepare for a Mythic+ key | **Saved routes**, which you can sim from start to finish |
| Try a new build | **Talent Playground** |
| Keep track of your characters | **Dashboard**, **History**, **Wishlist** and **Great Vault** |

## Pictures

Character and realm names in these pictures are made up.

### Top Gear rankings

Every combination, ranked by DPS.

![Top Gear rankings comparing item combinations by DPS](docs/assets/screenshots/top-gear.png)

### Drop Finder

Pick a raid or dungeon, a difficulty, and the item level to sim.

![Drop Finder with a raid, difficulty and item level selected](docs/assets/screenshots/drop-finder.png)

### Where to go first

Drop Finder ranks bosses by how much DPS you can expect to gain.

![Drop Finder result ranking bosses by average upgrade](docs/assets/screenshots/drop-results.png)

### Quick Sim

Set up the fight, talents and buffs, then run it on your PC.

![Quick Sim page with talents, fight, rotation and buff settings](docs/assets/screenshots/sim-setup.png)

### Damage breakdown

See how much each ability adds.

![Damage breakdown listing each ability with its DPS and share](docs/assets/screenshots/sim-breakdown.png)

### Timeline

Follow the simulated rotation second by second.

![Action sequence timeline showing when each ability is used](docs/assets/screenshots/sim-timeline.png)

### Dungeon routes

Check the pulls and the DPS you need, then sim the whole route.

![Dungeon route with its timer, pulls and required DPS](docs/assets/screenshots/route.png)

### Character page

See your gear, raid progress, Mythic+ score and vault, and what to do next.

![Character page with raid progress on each difficulty and the bosses left](docs/assets/screenshots/character-raiding.png)

### Talent Playground

Edit, save and export builds for each character.

![Talent Playground with class, hero and specialization trees](docs/assets/screenshots/talent-playground.png)

### History

Find past sims and run them again.

![Simulation history listing past sims and their best gains](docs/assets/screenshots/history.png)

### Dashboard

Your sims, tracked characters and weekly vault in one place.

![Dashboard with sim activity, quick links and tracked characters](docs/assets/screenshots/dashboard.png)

## Privacy and security

- Sims run on your PC with SimulationCraft.
- Your Battle.net API credentials are stored only on your PC. They are never sent to a WhyLowDPS server, because there
  isn't one.
- The app goes online for Blizzard data about your characters, app and data updates from GitHub, season data from
  Raidbots, and the other data sources in the docs. Season data is downloaded once at startup, then refreshed manually
  or on the schedule you choose in Settings.
- Sharing the app with your phone is off by default and works only on your own network. A paired phone keeps access for
  24 hours, and you can remove it at any time. See [Desktop LAN sharing](docs/lan-sharing.md).
- You can build the app yourself from source.

## Why Windows may warn you

The app is new and isn't code-signed, so Windows SmartScreen or your antivirus may show a warning. Download it only from
the [releases page](https://github.com/JosephLteif/WhyLowDPS/releases/latest). Each release has a checksum file so you can verify your download.

## Other ways to run it

- **On your phone:** [pair it with the desktop app](docs/lan-sharing.md) over your home network.
- **On your own server:** [host a private copy with Docker](docs/docker-hosting.md) on amd64 or ARM64 Linux, or Docker
  Desktop with WSL2. It keeps its own data and doesn't connect to the desktop app.

The installed desktop app supports Windows only.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers development, testing and releases on Windows.

WhyLowDPS is independent and is not affiliated with Blizzard Entertainment, SimulationCraft or Raidbots.
