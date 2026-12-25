<div align="center">

# PoE2 Build Studio

**Builds, damage calculation and an offline wiki for Path of Exile 2 in one Windows app**

<p align="center">
  <a href="#poe2-build-studio"><picture><source media="(prefers-color-scheme: dark)" srcset="../docs/lang/en-active-dark.svg"><img src="../docs/lang/en-active-light.svg" alt="English" height="32"></picture></a>
  <a href="../README.md"><picture><source media="(prefers-color-scheme: dark)" srcset="../docs/lang/ru-inactive-dark.svg"><img src="../docs/lang/ru-inactive-light.svg" alt="Русский" height="32"></picture></a>
</p>

[**Download the installer**](https://github.com/andriuha102-design/poe2-build-studio/releases/latest) · [Features](#features) · [Building](#building-from-source)

![Build equipment](../docs/en/items.jpg)

</div>

## Features

| | |
|---|---|
| **Build import** | Links from Maxroll, pobb.in, poe.ninja, pob.codes, poe2db and Pastebin, Path of Building 2 codes, `.build` files from Mobalytics |
| **Editor** | Passive tree, gems, equipment, runes, jewels, levelling stages. A build goes back to Path of Building 2 as a single code |
| **Damage and defence** | Calculated by the Path of Building 2 engine. Numbers change right after an edit, and you see what an item does before saving it |
| **Fight conditions** | Enemy, charges, flask and enemy state: see how they change damage and defence |
| **Upgrade finder** | Tries nearby tree nodes and support gems and shows what gives more |
| **Build on the in-game tree** | Sends the build to the Path of Exile 2 planner: the game marks the nodes, and the tooltip shows the step number and level |
| **Overlay** | The current levelling step: which node to head for, which skills and items unlock soon |
| **Loot filter** | A file for the game, which then colours the loot on the ground. Orange: the most valuable drops and runes, green: worth selling, blue: for your build, grey: junk |
| **Loot helper** | Press Ctrl+C on an item in the game, or the left stick on a gamepad, and a card on the game screen says whether to wear, sell or disenchant it. The item is compared with what you wear. Your level is read from the game log |
| **Comparison** | Two builds or two stages side by side: stats, items, gems, nodes |
| **Shopping** | Everything the build needs in one list with check marks, trade site search and drop locations |
| **Levelling plan** | Node order, skills, items and areas by act |
| **Wiki** | More than 7800 articles: items, skills, runes, areas, monsters, drops. Search in Russian and English, bookmarks |

The interface is in English and Russian: switch it in the lower left corner. Builds are stored on your computer, in the Documents folder.

## Screenshots

| Tree | Wiki |
|---|---|
| ![Passive tree](../docs/en/tree.jpg) | ![Wiki](../docs/en/wiki.jpg) |
| **Comparison** | **Levelling plan** |
| ![Stage comparison](../docs/en/compare.jpg) | ![Levelling plan](../docs/en/plan.jpg) |
| **Calculation** | **My builds** |
| ![Damage and defence](../docs/en/stats.jpg) | ![Build list](../docs/en/home.jpg) |
| **Upgrade finder** | **Helper** |
| ![Upgrade finder and fight conditions](../docs/en/advice.jpg) | ![Loot helper](../docs/en/helper.jpg) |

## Installation

1. Download `PoE2-Build-Studio-Setup.exe` from the [releases page](https://github.com/andriuha102-design/poe2-build-studio/releases/latest).
2. Run it and press the install button. Administrator rights are not needed. The installer is in Russian; the app starts in Russian too, and the language is switched in its lower left corner.

You need 64-bit Windows 10 or 11 and Microsoft Edge WebView2 Runtime; Windows 11 already has it.

The file is unsigned, so Windows may warn about an unknown publisher. To continue, choose “More info”, then “Run anyway”. The checksum is on the release page.

The app downloads new versions itself: press “Update” in the lower left corner. The file runs only if its checksum matches the one in the release.

## How to show a build on the in-game tree

1. Open a build, choose a stage and use the button on the levelling tab that shows the build on the in-game tree.
2. In the game open the passive tree (P) and pick the build in the planner at the top left. If it is not listed, restart the game.

## What the app reads from the game

- **Clipboard**: one item per one press of Ctrl+C or a gamepad stick in the game, only while the helper is on.
- **The `Client.txt` log**: character level and area name, only while the helper or the levelling overlay is on.
- **The planner folder** in Documents: the app saves the build file there when you press the button. The loot filter goes next to it, into the game's folder.

The app itself presses nothing in the game, with one exception: if you check items with a gamepad, each press of the stick sends Ctrl+C to the game once. This can be turned off in the helper. The app does not read the game's memory and does not send this data anywhere.

## Good to know

- Damage is calculated against a pinnacle boss by default. Change the enemy in “Fight conditions”.
- The upgrade finder looks only at the calculated damage and defence.
- The loot helper does not know prices: it rates how strong the modifiers are.
- Builds from websites often lack rare item modifiers and attribute choices on the tree, so the numbers are lower than the real ones.
- The levelling plan is made by the app, not by the build's author.

## Building from source

You need Windows, Python 3.10 or newer and Microsoft Edge. The C# compiler is already in Windows.

```powershell
python -I -X utf8 tools/get_webview2.py
python -I -X utf8 tools/get_pob.py v0.28.0
powershell -ExecutionPolicy Bypass -File build.ps1
powershell -ExecutionPolicy Bypass -File setup.ps1
```

The app appears in the `PoE2 Build Studio` folder, the installer next to it.

After a game patch the data is updated by `python -I -X utf8 tools/update.py` or by the update button in the built app. New data is downloaded and checked in a separate folder, so if something fails the previous version stays.

| Folder | Contents |
|---|---|
| `src` | Window, build storage, import, calculation, installer (C#, Lua) |
| `ui` | Interface (HTML, CSS, JavaScript without libraries) and prepared game data |
| `tools` | Data download and preparation (Python) |

## Sources and licences

The code is distributed under the [MIT](../LICENSE) licence. Data and images belong to their authors and are not covered by it:

- calculation and build data: [Path of Building 2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2), MIT;
- drops and monsters: [poe2wiki.net](https://www.poe2wiki.net), CC BY-NC-SA;
- game tables: [repoe-fork](https://repoe-fork.github.io);
- Path of Exile 2 texts and images: © Grinding Gear Games.

Details: [THIRD-PARTY.md](../THIRD-PARTY.md). This is a free fan project. This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
