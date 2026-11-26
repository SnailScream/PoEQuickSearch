# PoE Quick Search

Desktop overlay app for quick search across PoE 1 / PoE 2 Wiki, Craft of Exile affixes, and poe.ninja prices. Opens with a hotkey and works in a single window.

## What the article card shows

- Title
- Short description from the Wiki
- Key infobox fields: rarity, class, base, drop level, etc.
- Separate `Drop sources` block from the Wiki `Item acquisition` section (`id="Item_acquisition"`)
- Article section list

Letter placeholders are used instead of images in results (for example, `D` for `Divine Orb`). Service fields `id`, `size`, `release date`, and `tags` are hidden.

Clicking a result does **not** open a browser link.

## Sources

- PoE 1: `https://www.poewiki.net/w/api.php`
- PoE 2: `https://www.poe2wiki.net/w/api.php`
- Craft of Exile PoE 1: `https://www.craftofexile.com/json/data/main/poec_data.json`
- Craft of Exile PoE 2: `https://www.craftofexile.com/json/poe2/main/poec_data.json`

Uses a descriptive User-Agent `PoEWikiHelper/1.0 (desktop reference app)`. Anubis is not bypassed; a warning is shown if the wiki blocks access.

## Running without the installer

Uses the portable Node.js copy from `tools\node`.

```powershell
cd C:\Users\Pavel\Downloads\PortableGit\PoEQuickSearch
.\tools\node\node.exe scripts\dev.js
```

The script starts Vite on `127.0.0.1:5173` and launches Electron with `VITE_DEV_SERVER_URL`. CDP port `9222` is enabled for debugging.

## Building the installer

App version is `0.1.1`. On Windows, a per-user NSIS installer is built (no admin rights required):

```powershell
cd C:\Users\Pavel\Downloads\PortableGit\PoEQuickSearch
$env:PATH = "$PWD\tools\node;$env:PATH"
.\tools\node\node.exe .\tools\node\node_modules\npm\bin\npm-cli.js run dist
```

Ready file: `release\PoEQuickSearch-Setup-0.1.1.exe`. The unpacked version for testing is at `release\win-unpacked\PoE Quick Search.exe`. Installer icon: `build\icon.png`; tray icon: `src\main\assets\tray.png`.
