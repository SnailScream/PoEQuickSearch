# PoE Quick Search

Десктопное оверлей-приложение для быстрого поиска по PoE 1/PoE 2 Wiki, аффиксов Craft of Exile и цен poe.ninja. Открывается по горячей клавише, работает в одном окне.

## Запуск без установщика

Используется портативная копия Node.js из `tools\node`.

```powershell
cd C:\Users\Pavel\Downloads\PortableGit\PoEQuickSearch
.\tools\node\node.exe scripts\dev.js
```

Скрипт поднимает Vite на `127.0.0.1:5173` и запускает Electron с `VITE_DEV_SERVER_URL`. Для отладки включён CDP-порт `9222`.

## Сборка установщика

Версия приложения — `0.1.1`. В Windows собирается per-user NSIS-установщик (без прав администратора):

```powershell
cd C:\Users\Pavel\Downloads\PortableGit\PoEQuickSearch
$env:PATH = "$PWD\tools\node;$env:PATH"
.\tools\node\node.exe .\tools\node\node_modules\npm\bin\npm-cli.js run dist
```

Готовый файл: `release\PoEQuickSearch-Setup-0.1.1.exe`. Распакованная версия для проверки лежит в `release\win-unpacked\PoE Quick Search.exe`. Иконка установщика — `build\icon.png`, иконка в трее — `src\main\assets\tray.png`.


## Что показывает карточка статьи

- название;
- краткое описание из Wiki;
- ключевые поля инфобокса: редкость, класс, база, уровень дропа и т.п.;
- отдельный блок «Источники дропа» из раздела Wiki `Item acquisition` (`id="Item_acquisition"`);
- список разделов статьи.

Вместо картинок в результатах показывается буквенный плейсхолдер (например, `D` у `Divine Orb`). Служебные поля `id`, `size`, `release date`, `tags` скрыты.

Ссылка в браузере при клике по результату **не открывается**.

## Источники

- PoE 1: `https://www.poewiki.net/w/api.php`
- PoE 2: `https://www.poe2wiki.net/w/api.php`
- Craft of Exile PoE 1: `https://www.craftofexile.com/json/data/main/poec_data.json`
- Craft of Exile PoE 2: `https://www.craftofexile.com/json/poe2/main/poec_data.json`

Используется честный User-Agent `PoEWikiHelper/1.0 (desktop reference app)`. Обход Anubis не выполняется; при блокировке вики показывается предупреждение.
