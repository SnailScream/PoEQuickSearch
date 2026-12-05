import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const BASE_HEIGHT = 146;
const SETTINGS_HEIGHT = 262;
const DETAIL_HEIGHT = 436;
const DETAIL_LOADING_HEIGHT = 120;
const CRAFT_HEIGHT = 436;
const NINJA_HEIGHT = 468;
const SEARCH_WIDTH = 540;
const CRAFT_WIDTH = 920;
const NINJA_WIDTH = 1120;
const NINJA_RENDER_LIMIT = 1000;
const ROW_HEIGHT = 52;
const MAX_VISIBLE = 7;
const DEFAULT_HOTKEY = 'Alt+Shift+Q';
const DEFAULT_SCOPE = 'poe2';
const DEFAULT_CRAFT_LANG = 'en';
const DEFAULT_NINJA_GAME = 'poe2';
const DEFAULT_NINJA_CATEGORY = 'Currency';
const DEFAULT_NINJA_LANG = 'en';
const DEFAULT_UI_LANGUAGE = 'ru';
const SESSION_KEY = 'poe-quick-search:session';
const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta']);

const UI_LANGUAGES = [
  { id: 'ru', label: 'RU' },
  { id: 'en', label: 'EN' },
];

const UI_TEXT = {
  ru: {
    languageId: 'ru',
    section: 'Раздел',
    searchSource: 'Источник поиска',
    craftLanguage: 'Язык поиска Craft of Exile',
    ninjaLanguage: 'Язык названий poe.ninja',
    craftLanguageTitle: 'Язык поиска Craft of Exile: ',
    ninjaLanguageTitle: 'Язык названий poe.ninja: ',
    searchWikiPlaceholder: 'Поиск по PoE Wiki…',
    searchCraftPlaceholder: 'Поиск базы предмета в Craft of Exile…',
    searchNinjaPlaceholder: 'Поиск по категории poe.ninja…',
    searchWikiAria: 'Поиск по PoE Wiki',
    searchCraftAria: 'Поиск базы предмета в Craft of Exile',
    searchNinjaAria: 'Поиск по категории poe.ninja',
    loading: 'Загрузка',
    clear: 'Очистить',
    unpin: 'Открепить окно',
    pin: 'Закрепить окно поверх других',
    pinnedTitle: 'Окно закреплено поверх других — нажмите, чтобы открепить',
    settings: 'Настройки',
    close: 'Закрыть окно',
    searchingWiki: 'Ищу по выбранной вики…',
    nothingFound: 'Ничего не найдено',
    loadingCraft: 'Загружаю базы Craft of Exile…',
    craftBaseNotFound: 'База с таким названием не найдена',
    useFullBaseName: 'Подставить полное название базы в поиск',
    openWikiArticle: 'Открыть статью на Wiki',
    craftTruncated: 'Показаны первые 8 совпадений по базам. ',
    ninjaCategory: 'Категория poe.ninja',
    ninjaGroup: 'Группа poe.ninja',
    league: 'Лига',
    ninjaLeague: 'Лига poe.ninja',
    loadingLeagues: 'Загрузка…',
    refreshNinjaTitle: 'Загрузить данные poe.ninja заново',
    refreshNinja: 'Обновить',
    item: 'Предмет',
    price: 'Цена',
    chart: 'График',
    trend: 'Тренд за 7 дней',
    loadingNinja: 'Загружаем данные poe.ninja…',
    ninjaLimitNotice:
      'Показаны первые {shown} из {total}. Уточните поиск, чтобы найти остальные.',
    ninjaFootnote: 'Цены poe.ninja — оценка сообщества, не официальные данные GGG.',
    back: 'Назад к результатам',
    loadingArticle: 'Загрузка статьи…',
    error: 'Ошибка',
    openArticleOnSite: 'Открыть статью на сайте',
    openArticle: 'Открыть ↗',
    collectingInfo: 'Собираю главную информацию…',
    dropSources: 'Источники дропа',
    hotkey: 'Горячая клавиша',
    cancel: 'Отмена',
    change: 'Изменить…',
    reset: 'Сбросить',
    resetWindows: 'Сбросить положение окон',
    captureHint: 'Нажмите сочетание… Esc — отмена',
    hotkeyHint: 'Например: Alt+Shift+Q, Ctrl+Alt+K',
    uiLanguage: 'Язык интерфейса',
    tier: 'Тир',
    weight: 'Вес',
    values: 'Значения',
    sparkline: 'График изменения цены',
  },
  en: {
    languageId: 'en',
    section: 'Section',
    searchSource: 'Search source',
    craftLanguage: 'Craft of Exile search language',
    ninjaLanguage: 'poe.ninja item language',
    craftLanguageTitle: 'Craft of Exile search language: ',
    ninjaLanguageTitle: 'poe.ninja item language: ',
    searchWikiPlaceholder: 'Search PoE Wiki…',
    searchCraftPlaceholder: 'Search for an item base in Craft of Exile…',
    searchNinjaPlaceholder: 'Filter poe.ninja category…',
    searchWikiAria: 'Search PoE Wiki',
    searchCraftAria: 'Search for an item base in Craft of Exile',
    searchNinjaAria: 'Filter poe.ninja category',
    loading: 'Loading',
    clear: 'Clear',
    unpin: 'Unpin window',
    pin: 'Keep window on top',
    pinnedTitle: 'Window is pinned on top — click to unpin',
    settings: 'Settings',
    close: 'Close window',
    searchingWiki: 'Searching the selected wiki…',
    nothingFound: 'Nothing found',
    loadingCraft: 'Loading Craft of Exile bases…',
    craftBaseNotFound: 'No base with that name was found',
    useFullBaseName: 'Insert the full base name into the search',
    openWikiArticle: 'Open article on Wiki',
    craftTruncated: 'Showing the first 8 base matches. ',
    ninjaCategory: 'poe.ninja category',
    ninjaGroup: 'poe.ninja group',
    league: 'League',
    ninjaLeague: 'poe.ninja league',
    loadingLeagues: 'Loading…',
    refreshNinjaTitle: 'Reload poe.ninja data',
    refreshNinja: 'Refresh',
    item: 'Item',
    price: 'Price',
    chart: 'Chart',
    trend: '7-Day Trend',
    loadingNinja: 'Loading poe.ninja data…',
    ninjaLimitNotice:
      'Showing the first {shown} of {total}. Refine your search to find the rest.',
    ninjaFootnote: 'poe.ninja prices are a community estimate, not official GGG data.',
    back: 'Back to results',
    loadingArticle: 'Loading article…',
    error: 'Error',
    openArticleOnSite: 'Open article on the site',
    openArticle: 'Open ↗',
    collectingInfo: 'Collecting the main information…',
    dropSources: 'Drop sources',
    hotkey: 'Hotkey',
    cancel: 'Cancel',
    change: 'Change…',
    reset: 'Reset',
    resetWindows: 'Reset window positions',
    captureHint: 'Press a shortcut… Esc to cancel',
    hotkeyHint: 'For example: Alt+Shift+Q, Ctrl+Alt+K',
    uiLanguage: 'Interface language',
    tier: 'Tier',
    weight: 'Weight',
    values: 'Values',
    sparkline: 'Price history chart',
  },
};

const API_TEXT_EN = new Map([
  ['Запись отменена.', 'Recording cancelled.'],
  ['Положение окон сброшено.', 'Window positions reset.'],
  ['Не удалось сбросить положение окон.', 'Could not reset window positions.'],
  ['Горячая клавиша: ', 'Hotkey: '],
  ['Не удалось обновить сочетание.', 'Could not update the shortcut.'],
  ['Пустая комбинация.', 'Empty shortcut.'],
  ['Не удалось выполнить поиск.', 'Search failed.'],
  ['Ошибка поиска.', 'Search error.'],
  ['Не удалось загрузить список лиг.', 'Could not load the league list.'],
  ['Не удалось загрузить данные poe.ninja.', 'Could not load poe.ninja data.'],
  ['Не удалось загрузить статью.', 'Could not load the article.'],
  ['Не удалось получить данные Craft of Exile.', 'Could not get Craft of Exile data.'],
  ['Введите минимум 2 символа названия базы.', 'Enter at least 2 characters of the base name.'],
  [
    'Веса CoE экстраполированы и не являются официальными значениями GGG.',
    'CoE weights are extrapolated and are not official GGG values.',
  ],
  ['Показаны сохранённые данные poe.ninja.', 'Showing saved poe.ninja data.'],
  ['Неизвестная игра poe.ninja.', 'Unknown poe.ninja game.'],
  ['Неизвестная категория poe.ninja.', 'Unknown poe.ninja category.'],
  ['Выберите лигу poe.ninja.', 'Select a poe.ninja league.'],
  ['poe.ninja не вернул список лиг', 'poe.ninja returned no leagues'],
  ['poe.ninja вернул ответ не в формате JSON', 'poe.ninja returned a non-JSON response'],
  ['Не удалось получить данные poe.ninja', 'Could not get poe.ninja data'],
  [
    'Wiki временно ограничивает автоматические запросы.',
    'Wiki is temporarily rate-limiting automated requests.',
  ],
  ['Не удалось получить ответ от Wiki.', 'Could not get a response from Wiki.'],
  [
    'Не удалось получить ответ от выбранной вики. Проверьте интернет и попробуйте ещё раз.',
    'Could not get a response from the selected wiki. Check your internet connection and try again.',
  ],
  ['Неизвестный источник статьи.', 'Unknown article source.'],
  ['Заголовок статьи пуст.', 'Article title is empty.'],
  ['Статья не найдена в выбранной вики.', 'Article not found in the selected wiki.'],
  ['Craft of Exile вернул некорректные данные.', 'Craft of Exile returned invalid data.'],
  ['Craft of Exile вернул HTML вместо данных.', 'Craft of Exile returned HTML instead of data.'],
]);

const API_PATTERNS_EN = [
  [/^Горячая клавиша: (.+)$/, 'Hotkey: $1'],
  [/^Сочетание «(.+)» занято или не поддерживается\.$/, 'Shortcut “$1” is already in use or unsupported.'],
  [/^Wiki вернул HTTP (\d+)\.$/, 'Wiki returned HTTP $1.'],
  [/^poe\.ninja вернул HTTP (\d+)$/, 'poe.ninja returned HTTP $1'],
  [/^Craft of Exile вернул HTTP (\d+)\.$/, 'Craft of Exile returned HTTP $1.'],
];

const DETAIL_LABELS_EN = {
  Редкость: 'Rarity',
  Название: 'Name',
  Тип: 'Type',
  Класс: 'Class',
  База: 'Base',
  'Уровень дропа': 'Drop level',
  Уровень: 'Level',
  'Треб. уровень': 'Required level',
  'Треб. сила': 'Required strength',
  'Треб. ловкость': 'Required dexterity',
  'Треб. интеллект': 'Required intelligence',
  Сила: 'Strength',
  Ловкость: 'Dexterity',
  Интеллект: 'Intelligence',
  Урон: 'Damage',
  Броня: 'Armour',
  Энергия: 'Energy shield',
  'Крит. шанс': 'Critical strike chance',
  'Скорость атаки': 'Attack speed',
  'Скорость движения': 'Movement speed',
  'Физ. урон': 'Physical damage',
  Огонь: 'Fire',
  Холод: 'Cold',
  Молния: 'Lightning',
  Хаос: 'Chaos',
  Влияние: 'Influence',
  Дроп: 'Drop',
  Продавец: 'Vendor',
};

const MODES = [
  { id: 'search', label: 'Wiki' },
  { id: 'craft', label: 'Craft' },
  { id: 'ninja', label: 'Ninja' },
];

const SCOPES = [
  { id: 'poe1', label: 'PoE 1' },
  { id: 'poe2', label: 'PoE 2' },
];

const CRAFT_LANGS = [
  { id: 'en', label: 'EN' },
  { id: 'ru', label: 'RU' },
];

const NINJA_GAMES = [
  { id: 'poe1', label: 'PoE 1' },
  { id: 'poe2', label: 'PoE 2' },
];

const NINJA_LANGS = [
  { id: 'en', label: 'EN' },
  { id: 'ru', label: 'RU' },
];

const NINJA_GROUPS = {
  poe1: [
    {
      id: 'general',
      label: 'General',
      labelRu: 'Общее',
      categories: [
        { id: 'Currency', label: 'Currency', labelRu: 'Валюта' },
        { id: 'Fragment', label: 'Fragments', labelRu: 'Фрагменты' },
        { id: 'Wombgift', label: 'Wombgifts', labelRu: 'Дары утробы' },
        { id: 'Runegraft', label: 'Runegrafts', labelRu: 'Рунограммы' },
        { id: 'AllflameEmber', label: 'Allflame Embers', labelRu: 'Угли Всепламени' },
        { id: 'Corpse', label: 'Corpses', labelRu: 'Трупы' },
        { id: 'Viscera', label: 'Viscera', labelRu: 'Внутренности' },
        { id: 'Tattoo', label: 'Tattoos', labelRu: 'Татуировки' },
        { id: 'Omen', label: 'Omens', labelRu: 'Предзнаменования' },
        { id: 'Ducat', label: 'Ducats', labelRu: 'Дукаты' },
        {
          id: 'EnshroudingCrystal',
          label: 'Enshrouding Crystals',
          labelRu: 'Затуманивающие кристаллы',
        },
        { id: 'DivinationCard', label: 'Divination Cards', labelRu: 'Гадальные карты' },
        { id: 'Artifact', label: 'Artifacts', labelRu: 'Артефакты' },
        { id: 'Oil', label: 'Oils', labelRu: 'Масла' },
      ],
    },
    {
      id: 'equipment',
      label: 'Equipment & gems',
      labelRu: 'Снаряжение и камни',
      categories: [
        { id: 'UniqueWeapon', label: 'Unique Weapons', labelRu: 'Уникальное оружие' },
        { id: 'UniqueArmour', label: 'Unique Armours', labelRu: 'Уникальные доспехи' },
        {
          id: 'UniqueAccessory',
          label: 'Unique Accessories',
          labelRu: 'Уникальная бижутерия',
        },
        { id: 'UniqueFlask', label: 'Unique Flasks', labelRu: 'Уникальные флаконы' },
        { id: 'UniqueJewel', label: 'Unique Jewels', labelRu: 'Уникальные самоцветы' },
        { id: 'ForbiddenJewel', label: 'Forbidden Jewels', labelRu: 'Запретные самоцветы' },
        { id: 'ShrineBelt', label: 'Shrine Belts', labelRu: 'Пояса святынь' },
        { id: 'UniqueTincture', label: 'Unique Tinctures', labelRu: 'Уникальные микстуры' },
        { id: 'UniqueRelic', label: 'Unique Relics', labelRu: 'Уникальные реликвии' },
        { id: 'SkillGem', label: 'Skill Gems', labelRu: 'Камни умений' },
        { id: 'ImbuedGem', label: 'Imbued Gems', labelRu: 'Камни со встроенной поддержкой' },
        { id: 'ClusterJewel', label: 'Cluster Jewels', labelRu: 'Кластерные самоцветы' },
      ],
    },
    {
      id: 'atlas',
      label: 'Atlas',
      labelRu: 'Атлас',
      categories: [
        { id: 'Map', label: 'Maps', labelRu: 'Карты' },
        { id: 'BlightedMap', label: 'Blighted Maps', labelRu: 'Заражённые карты' },
        {
          id: 'BlightRavagedMap',
          label: 'Blight-ravaged Maps',
          labelRu: 'Разорённые Скверной карты',
        },
        { id: 'UniqueMap', label: 'Unique Maps', labelRu: 'Уникальные карты' },
        { id: 'ValdoMap', label: 'Valdo Maps', labelRu: 'Карты Валдо' },
        { id: 'DeliriumOrb', label: 'Delirium Orbs', labelRu: 'Сферы Делириума' },
        { id: 'Invitation', label: 'Invitations', labelRu: 'Приглашения' },
        { id: 'Astrolabe', label: 'Astrolabes', labelRu: 'Астролябии' },
        { id: 'Thread', label: 'Threads', labelRu: 'Нити' },
        { id: 'IncursionTemple', label: 'Temples', labelRu: 'Храмы' },
        { id: 'ScryingOrb', label: 'Scrying Orbs', labelRu: 'Заговаривающие сферы' },
      ],
    },
    {
      id: 'crafting',
      label: 'Crafting',
      labelRu: 'Создание предметов',
      categories: [
        { id: 'BaseType', label: 'Base Types', labelRu: 'Базовые типы' },
        { id: 'Flask', label: 'Flasks', labelRu: 'Флаконы' },
        { id: 'Fossil', label: 'Fossils', labelRu: 'Ископаемые' },
        { id: 'Resonator', label: 'Resonators', labelRu: 'Резонаторы' },
        { id: 'Beast', label: 'Beasts', labelRu: 'Звери' },
        { id: 'Essence', label: 'Essences', labelRu: 'Сущности' },
      ],
    },
  ],
  poe2: [
    {
      id: 'general',
      label: 'General',
      labelRu: 'Общее',
      categories: [
        { id: 'Currency', label: 'Currency', labelRu: 'Валюта' },
        { id: 'Fragments', label: 'Fragments', labelRu: 'Фрагменты' },
        { id: 'Abyss', label: 'Abyssal Bones', labelRu: 'Кости Бездны' },
        { id: 'UncutGems', label: 'Uncut Gems', labelRu: 'Неогранённые камни' },
        { id: 'LineageSupportGems', label: 'Lineage Gems', labelRu: 'Династические камни' },
        { id: 'Essences', label: 'Essences', labelRu: 'Сущности' },
        { id: 'SoulCores', label: 'Soul Cores', labelRu: 'Ядра душ' },
        { id: 'Idols', label: 'Idols', labelRu: 'Идолы' },
        { id: 'Runes', label: 'Runes', labelRu: 'Руны' },
        { id: 'Ritual', label: 'Omens', labelRu: 'Предзнаменования' },
        { id: 'Expedition', label: 'Expedition', labelRu: 'Экспедиция' },
        { id: 'Delirium', label: 'Liquid Emotions', labelRu: 'Жидкие эмоции' },
        { id: 'Breach', label: 'Catalysts', labelRu: 'Катализаторы' },
        { id: 'Verisium', label: 'Verisium', labelRu: 'Веризий' },
      ],
    },
    {
      id: 'equipment',
      label: 'Equipment',
      labelRu: 'Снаряжение',
      categories: [
        { id: 'UniqueWeapons', label: 'Unique Weapons', labelRu: 'Уникальное оружие' },
        { id: 'UniqueArmours', label: 'Unique Armours', labelRu: 'Уникальные доспехи' },
        {
          id: 'UniqueAccessories',
          label: 'Unique Accessories',
          labelRu: 'Уникальная бижутерия',
        },
        { id: 'UniqueFlasks', label: 'Unique Flasks', labelRu: 'Уникальные флаконы' },
        { id: 'UniqueCharms', label: 'Unique Charms', labelRu: 'Уникальные обереги' },
        { id: 'UniqueJewels', label: 'Unique Jewels', labelRu: 'Уникальные самоцветы' },
        {
          id: 'UniqueSanctumRelics',
          label: 'Unique Relics',
          labelRu: 'Уникальные реликвии',
        },
      ],
    },
    {
      id: 'atlas',
      label: 'Atlas',
      labelRu: 'Атлас',
      categories: [
        { id: 'UniqueTablets', label: 'Unique Tablets', labelRu: 'Уникальные плитки' },
        { id: 'PrecursorTablets', label: 'Precursor Tablets', labelRu: 'Плитки предтеч' },
      ],
    },
  ],
};

const NINJA_GROUP_ALL = { id: 'all', label: 'All', labelRu: 'Все' };

function ninjaGroupList(game) {
  return NINJA_GROUPS[game] ?? [];
}

function ninjaGroupCategories(game, groupId) {
  return ninjaGroupList(game).find((group) => group.id === groupId)?.categories ?? [];
}

function resolveNinjaGroup(game, value) {
  if (value === 'all') return 'all';
  return ninjaGroupList(game).some((group) => group.id === value) ? value : 'general';
}

function defaultNinjaCategory(game, groupId) {
  return ninjaGroupCategories(game, groupId)[0]?.id ?? 'Currency';
}

const NINJA_NUMBER_FORMATS = {
  ru: new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 }),
  en: new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }),
};

function formatNinjaPrice(value, language = 'ru') {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  if (number !== 0 && Math.abs(number) < 0.0001) return number.toExponential(1);
  return (NINJA_NUMBER_FORMATS[language] ?? NINJA_NUMBER_FORMATS.ru).format(number);
}

function localizeApiText(value, language) {
  const text = String(value ?? '');
  if (language !== 'en' || !text) return text;
  const exact = API_TEXT_EN.get(text);
  if (exact) return exact;
  for (const [pattern, replacement] of API_PATTERNS_EN) {
    if (pattern.test(text)) return text.replace(pattern, replacement);
  }
  return text;
}

function detectUiLanguage(value) {
  return UI_LANGUAGES.some((item) => item.id === value) ? value : DEFAULT_UI_LANGUAGE;
}

function formatNinjaChange(value) {
  if (value === null || value === undefined || value === '') return '';
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  return `${number >= 0 ? '▲' : '▼'} ${Math.abs(number).toFixed(1)}%`;
}

function resultsHeight(resultCount, hasNotice) {
  const rows = Math.min(Math.max(resultCount || 1, 1), MAX_VISIBLE);
  return rows * ROW_HEIGHT + (hasNotice ? 30 : 0) + 12;
}

const GROUP_ICONS = {
  base: '◆',
  desecrated: '☠',
  essence: '✧',
  fossil: '⛏',
  veiled: '◈',
  crafted: '⚒',
  delve: '↓',
  incursion: '⌁',
  other: '•',
  sentinel: '◉',
  haunted: '☽',
  special: '★',
  crusader: '✝',
  elder: '◉',
  hunter: '⌖',
  redeemer: '✦',
  shaper: '◇',
  warlord: '⚔',
  extra: '⋯',
  sirusguardians: '✦',
  eldershaper: '◐',
  socketableimplicits: '⬡',
  vaalimplicits: '☠',
  eldritchimplicits: '◈',
};

function groupSlug(name) {
  return String(name ?? '')
    .toLowerCase()
    .replace(/[^a-zа-я0-9]+/gi, '-')
    .replace(/^-|-$/g, '');
}

function groupIcon(name) {
  const key = String(name ?? '')
    .toLowerCase()
    .replace(/[^a-zа-я0-9]+/gi, '');
  return GROUP_ICONS[key] ?? '◆';
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function groupKeyExists(bases, key) {
  if (!key) return false;
  return (bases ?? []).some((base) =>
    (base.groups ?? []).some(
      (group) => `${base.game}:${base.id}:${group.name}` === key,
    ),
  );
}

function defaultGroupKey(bases) {
  const base = bases?.[0];
  if (!base) return '';
  const group =
    base.groups?.find((item) => item.name.toLowerCase() === 'base') ?? base.groups?.[0];
  return group ? `${base.game}:${base.id}:${group.name}` : '';
}

function findGroupByKey(bases, key) {
  if (!key) return null;
  for (const base of bases ?? []) {
    for (const group of base.groups ?? []) {
      if (`${base.game}:${base.id}:${group.name}` === key) return group;
    }
  }
  return null;
}

function hasSubgroupPath(subgroups, prefix, key) {
  for (const subgroup of subgroups ?? []) {
    const path = `${prefix}:${subgroup.name}`;
    if (subgroup.children?.length > 0) {
      if (hasSubgroupPath(subgroup.children, path, key)) return true;
    } else if (path === key) {
      return true;
    }
  }
  return false;
}

function firstLeafPath(subgroups, prefix) {
  for (const subgroup of subgroups ?? []) {
    const path = `${prefix}:${subgroup.name}`;
    if (subgroup.children?.length > 0) {
      const nested = firstLeafPath(subgroup.children, path);
      if (nested) return nested;
    } else {
      return path;
    }
  }
  return '';
}

function subgroupKeyExists(bases, key) {
  if (!key) return false;
  return (bases ?? []).some((base) =>
    (base.groups ?? []).some((group) =>
      hasSubgroupPath(
        group.subgroups,
        `${base.game}:${base.id}:${group.name}`,
        key,
      ),
    ),
  );
}

function defaultSubgroupKey(bases, groupKey) {
  if (findGroupByKey(bases, groupKey)?.name === 'Extra') return '';
  return firstLeafPath(findGroupByKey(bases, groupKey)?.subgroups, groupKey);
}

const AFFIX_LABELS = {
  prefix: 'Prefixes',
  suffix: 'Suffixes',
  implicit: 'Implicits',
  socket: 'Socketable Implicits',
};

const AFFIX_BADGES = {
  prefix: 'P',
  suffix: 'S',
  implicit: '◆',
  socket: '⬡',
};

function countLabel(affixes, language = 'ru') {
  const prefixes = affixes.filter((affix) => affix.affix === 'prefix');
  const suffixes = affixes.filter((affix) => affix.affix === 'suffix');
  const implicits = affixes.filter((affix) => affix.affix === 'implicit');
  const sockets = affixes.filter((affix) => affix.affix === 'socket');
  const base =
    language === 'en'
      ? affixes.length === 1
        ? '1 affix'
        : `${affixes.length} affixes`
      : `${affixes.length} аффиксов`;
  if (
    (sockets.length > 0 || implicits.length > 0) &&
    sockets.length + implicits.length === affixes.length
  ) {
    return base;
  }
  return `${base} · P ${prefixes.length} / S ${suffixes.length}${implicits.length ? ` / Implicits ${implicits.length}` : ''}${sockets.length ? ` / Socket ${sockets.length}` : ''}`;
}

function AffixTable({ kind, groupKey, affixes, expanded, toggleAffix, t }) {
  return (
    <div className={`craft-column ${kind}`}>
      <div className="craft-column-title">
        <span>{AFFIX_LABELS[kind] ?? kind}</span>
        <span>{affixes.length}</span>
      </div>

      {affixes.length === 0 && <div className="craft-column-empty">—</div>}

      {affixes.map((affix) => {
        const key = `${groupKey}:${affix.id}`;
        const isOpen = expanded.has(key);
        return (
          <div
            className={`craft-affix ${isOpen ? 'open' : ''} affix-source-${groupSlug(affix.sourceGroup)}`}
            key={key}
          >
            <button
              className="craft-affix-row"
              onClick={() => toggleAffix(key)}
              aria-expanded={isOpen}
            >
              <span className={`affix-kind ${kind}`}>{AFFIX_BADGES[kind] ?? '•'}</span>
              <span className="craft-affix-name">{affix.name}</span>
              <span className="craft-affix-meta">
                T{affix.topTier} · {affix.tierCount} tiers
              </span>
              <span className="craft-chevron" aria-hidden="true">
                {isOpen ? '▾' : '›'}
              </span>
            </button>

            {isOpen && (
              <div className="tier-table">
                <div className="tier-row head">
                  <span>{t('tier')}</span>
                  <span>ilvl</span>
                  <span>{t('weight')}</span>
                  <span>{t('values')}</span>
                </div>
                {affix.tiers.map((tier) => (
                  <div className="tier-row" key={tier.tier}>
                    <span>T{tier.tier}</span>
                    <span>{tier.ilvl}</span>
                    <span>{tier.weight}</span>
                    <span>{tier.values}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ResultThumb({ item }) {
  const [failed, setFailed] = useState(false);
  const letter = String(item.title ?? '?').slice(0, 1).toUpperCase();

  return (
    <span className="thumb">
      {item.icon && !failed ? (
        <img src={item.icon} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span className="fallback">{letter}</span>
      )}
      <i className={`badge ${item.game}`}>{item.game === 'poe1' ? '1' : '2'}</i>
    </span>
  );
}

function NinjaIcon({ row }) {
  const [failed, setFailed] = useState(false);
  const letter = String(row.name ?? '?').slice(0, 1).toUpperCase();

  return (
    <span className="ninja-icon">
      {row.icon && !failed ? (
        <img src={row.icon} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span className="fallback">{letter}</span>
      )}
    </span>
  );
}

function NinjaSparkline({ row, t }) {
  const values = (row.sparkline ?? []).filter((value) => Number.isFinite(Number(value)));
  if (values.length < 2) return <span className="ninja-sparkline empty">—</span>;

  const width = 74;
  const height = 22;
  const padding = 2;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const change = Number.isFinite(row.change)
    ? row.change
    : Number(values.at(-1)) - Number(values[0]);
  const points = values.map((value, index) => {
    const x =
      padding + (index / Math.max(1, values.length - 1)) * (width - padding * 2);
    const y =
      height - padding - ((Number(value) - min) / range) * (height - padding * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = points.join(' ');
  const area = `${padding},${height - padding} ${line} ${width - padding},${height - padding}`;

  return (
    <svg
      className={`ninja-sparkline ${change >= 0 ? 'up' : 'down'}`}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={t('sparkline')}
    >
      <title>{t('sparkline')}</title>
      <polygon points={area} fill="currentColor" opacity="0.12" />
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={points.at(-1)?.split(',')[0]} cy={points.at(-1)?.split(',')[1]} r="1.8" fill="currentColor" />
    </svg>
  );
}

function AffixContent({ affixes, groupKey, expanded, toggleAffix, t }) {
  const prefixes = affixes.filter((affix) => affix.affix === 'prefix');
  const suffixes = affixes.filter((affix) => affix.affix === 'suffix');
  const implicits = affixes.filter((affix) => affix.affix === 'implicit');
  const sockets = affixes.filter((affix) => affix.affix === 'socket');
  const specialOnly =
    (implicits.length > 0 || sockets.length > 0) &&
    implicits.length + sockets.length === affixes.length;

  const implicitTable = implicits.length > 0 && (
    <div className="craft-implicit">
      <AffixTable
        kind="implicit"
        groupKey={groupKey}
        affixes={implicits}
        expanded={expanded}
        toggleAffix={toggleAffix}
        t={t}
      />
    </div>
  );
  const socketTable = sockets.length > 0 && (
    <div className="craft-socket">
      <AffixTable
        kind="socket"
        groupKey={groupKey}
        affixes={sockets}
        expanded={expanded}
        toggleAffix={toggleAffix}
        t={t}
      />
    </div>
  );

  if (specialOnly) {
    return (
      <>
        {implicitTable}
        {socketTable}
      </>
    );
  }

  return (
    <>
      <div className="craft-pair">
        <AffixTable
          kind="prefix"
          groupKey={groupKey}
          affixes={prefixes}
          expanded={expanded}
          toggleAffix={toggleAffix}
          t={t}
        />
        <AffixTable
          kind="suffix"
          groupKey={groupKey}
          affixes={suffixes}
          expanded={expanded}
          toggleAffix={toggleAffix}
          t={t}
        />
      </div>
      {implicitTable}
      {socketTable}
    </>
  );
}

function SubgroupList({
  subgroups,
  parentKey,
  openSubgroup,
  toggleSubgroup,
  expanded,
  toggleAffix,
  t,
  level = 0,
}) {
  return (subgroups ?? []).map((subgroup) => {
    const subgroupKey = `${parentKey}:${subgroup.name}`;

    if (subgroup.children?.length > 0) {
      return (
        <div className={`craft-subgroup-set ${groupSlug(subgroup.name)}`} key={subgroupKey}>
          <div
            className="craft-subgroup-set-title"
            style={{ paddingLeft: 16 + level * 14 }}
          >
            <span className="group-icon" aria-hidden="true">
              {groupIcon(subgroup.name)}
            </span>
            <span className="group-name">{subgroup.name}</span>
            <span className="group-count">{countLabel(subgroup.affixes, t('languageId'))}</span>
          </div>
          <SubgroupList
            subgroups={subgroup.children}
            parentKey={subgroupKey}
            openSubgroup={openSubgroup}
            toggleSubgroup={toggleSubgroup}
            expanded={expanded}
            toggleAffix={toggleAffix}
            t={t}
            level={level + 1}
          />
        </div>
      );
    }

    const subgroupOpen = openSubgroup === subgroupKey;
    return (
      <div
        className={`craft-subgroup ${subgroupOpen ? 'open' : ''} ${groupSlug(subgroup.name)}`}
        key={subgroupKey}
      >
        <button
          className="craft-subgroup-title"
          style={{ paddingLeft: 30 + level * 14 }}
          onClick={() => toggleSubgroup(subgroupKey)}
          aria-expanded={subgroupOpen}
        >
          <span className="subgroup-chevron" aria-hidden="true">
            {subgroupOpen ? '▾' : '›'}
          </span>
          <span className="group-icon" aria-hidden="true">
            {groupIcon(subgroup.name)}
          </span>
          <span className="group-name">{subgroup.name}</span>
          <span className="group-count">{countLabel(subgroup.affixes, t('languageId'))}</span>
        </button>

        {subgroupOpen && (
          <AffixContent
            affixes={subgroup.affixes}
            groupKey={subgroupKey}
            expanded={expanded}
            toggleAffix={toggleAffix}
            t={t}
          />
        )}
      </div>
    );
  });
}

function acceleratorFromEvent(event) {
  if (MODIFIER_KEYS.has(event.key)) return null;

  const parts = [];
  if (event.ctrlKey) parts.push('Control');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (event.metaKey) parts.push('Super');
  if (!parts.length) return null;

  let key = event.key;
  if (key === ' ') key = 'Space';
  else if (key.startsWith('Arrow')) key = key.slice(5);
  else if (/^[a-z]$/i.test(key)) key = key.toUpperCase();
  else if (key.length === 1) key = key.toUpperCase();

  parts.push(key);
  return parts.join('+');
}

export default function App() {
  const sessionRef = useRef(loadSession());
  const initial = sessionRef.current;

  const [mode, setMode] = useState(
    initial.mode === 'craft' || initial.mode === 'ninja' ? initial.mode : 'search',
  );
  const [query, setQuery] = useState(initial.query ?? '');
  const [craftQuery, setCraftQuery] = useState(initial.craftQuery ?? '');
  const [scope, setScope] = useState(
    SCOPES.some((item) => item.id === initial.scope) ? initial.scope : DEFAULT_SCOPE,
  );
  const [craftScope, setCraftScope] = useState(
    SCOPES.some((item) => item.id === initial.craftScope) ? initial.craftScope : DEFAULT_SCOPE,
  );
  const [craftLang, setCraftLang] = useState(
    CRAFT_LANGS.some((item) => item.id === initial.craftLang)
      ? initial.craftLang
      : DEFAULT_CRAFT_LANG,
  );
  const [ninjaQuery, setNinjaQuery] = useState(initial.ninjaQuery ?? '');
  const [ninjaGame, setNinjaGame] = useState(
    NINJA_GAMES.some((item) => item.id === initial.ninjaGame)
      ? initial.ninjaGame
      : DEFAULT_NINJA_GAME,
  );
  const [ninjaGroup, setNinjaGroup] = useState(() =>
    resolveNinjaGroup(ninjaGame, initial.ninjaGroup),
  );
  const [ninjaCategory, setNinjaCategory] = useState(() => {
    const groupId = resolveNinjaGroup(ninjaGame, initial.ninjaGroup);
    if (groupId === 'all') return '';
    const categories = ninjaGroupCategories(ninjaGame, groupId);
    return categories.some((item) => item.id === initial.ninjaCategory)
      ? initial.ninjaCategory
      : (categories[0]?.id ?? DEFAULT_NINJA_CATEGORY);
  });
  const [ninjaLeague, setNinjaLeague] = useState(
    typeof initial.ninjaLeague === 'string' ? initial.ninjaLeague : '',
  );
  const [ninjaLang, setNinjaLang] = useState(
    NINJA_LANGS.some((item) => item.id === initial.ninjaLang)
      ? initial.ninjaLang
      : DEFAULT_NINJA_LANG,
  );
  const [ninjaLeagues, setNinjaLeagues] = useState([]);
  const [ninjaRows, setNinjaRows] = useState([]);
  const [ninjaMeta, setNinjaMeta] = useState(null);
  const [ninjaStatus, setNinjaStatus] = useState('idle');
  const [ninjaError, setNinjaError] = useState('');
  const [ninjaWarning, setNinjaWarning] = useState('');
  const [ninjaReloadToken, setNinjaReloadToken] = useState(0);
  const [ninjaMenuOpen, setNinjaMenuOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('idle');
  const [warning, setWarning] = useState('');
  const [craftBases, setCraftBases] = useState([]);
  const [craftStatus, setCraftStatus] = useState('idle');
  const [craftWarning, setCraftWarning] = useState('');
  const [craftNote, setCraftNote] = useState('');
  const [craftTruncated, setCraftTruncated] = useState(false);
  const [openGroup, setOpenGroup] = useState(initial.openGroup ?? '');
  const [openSubgroup, setOpenSubgroup] = useState(initial.openSubgroup ?? '');
  const [expanded, setExpanded] = useState(() => new Set(initial.expanded ?? []));
  const [detail, setDetail] = useState(initial.detail ?? null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [hotkey, setHotkey] = useState(DEFAULT_HOTKEY);
  const [pinned, setPinned] = useState(true);
  const [uiLanguage, setUiLanguage] = useState(DEFAULT_UI_LANGUAGE);
  const [showSettings, setShowSettings] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState('');

  const t = useCallback(
    (key) => UI_TEXT[uiLanguage]?.[key] ?? UI_TEXT[DEFAULT_UI_LANGUAGE]?.[key] ?? key,
    [uiLanguage],
  );

  const requestId = useRef(0);
  const craftRequestId = useRef(0);
  const ninjaRequestId = useRef(0);
  const ninjaLeaguesRequestId = useRef(0);
  const ninjaMenuRef = useRef(null);
  const ninjaForceRef = useRef(false);
  const detailId = useRef(0);
  const inputRef = useRef(null);
  const craftRef = useRef(null);
  const capturingRef = useRef(false);
  const previousModeRef = useRef(mode);
  const lastWikiSearchRef = useRef({
    query: String(initial.query ?? '').trim(),
    scope: SCOPES.some((item) => item.id === initial.scope) ? initial.scope : DEFAULT_SCOPE,
  });
  const lastCraftSearchRef = useRef({
    query: String(initial.craftQuery ?? '').trim(),
    scope: SCOPES.some((item) => item.id === initial.craftScope)
      ? initial.craftScope
      : DEFAULT_SCOPE,
    language: CRAFT_LANGS.some((item) => item.id === initial.craftLang)
      ? initial.craftLang
      : DEFAULT_CRAFT_LANG,
  });
  const restoreScrollRef = useRef(true);

  const trimmed = query.trim();
  const hasQuery = trimmed.length >= 2;
  const trimmedCraft = craftQuery.trim();
  const hasCraftQuery = trimmedCraft.length >= 2;
  const trimmedNinja = ninjaQuery.trim();
  const activeQuery =
    mode === 'search' ? query : mode === 'craft' ? craftQuery : ninjaQuery;
  const filteredNinjaRows = useMemo(() => {
    const needle = trimmedNinja.toLocaleLowerCase('ru-RU');
    if (!needle) return ninjaRows;
    const matches = [];
    ninjaRows.forEach((row, index) => {
      const name = `${row.name} ${row.nameRu ?? ''}`.toLocaleLowerCase('ru-RU');
      const base = `${row.baseType ?? ''} ${row.baseTypeRu ?? ''}`.toLocaleLowerCase('ru-RU');
      const id = String(row.id ?? '').toLocaleLowerCase('ru-RU');
      if (name.includes(needle)) matches.push({ row, rank: 0, index });
      else if (base.includes(needle)) matches.push({ row, rank: 1, index });
      else if (id.includes(needle)) matches.push({ row, rank: 2, index });
    });
    matches.sort((left, right) => left.rank - right.rank || left.index - right.index);
    return matches.map((match) => match.row);
  }, [ninjaRows, trimmedNinja]);

  const visibleNinjaRows = useMemo(
    () =>
      filteredNinjaRows.length > NINJA_RENDER_LIMIT
        ? filteredNinjaRows.slice(0, NINJA_RENDER_LIMIT)
        : filteredNinjaRows,
    [filteredNinjaRows],
  );

  const ninjaLimitText =
    filteredNinjaRows.length > NINJA_RENDER_LIMIT
      ? t('ninjaLimitNotice')
          .replace('{shown}', String(NINJA_RENDER_LIMIT))
          .replace('{total}', String(filteredNinjaRows.length))
      : '';

  const hide = useCallback(() => window.wikiApi.hide(), []);

  const stopCapture = useCallback(() => {
    capturingRef.current = false;
    setCapturing(false);
  }, []);

  const clearDetail = useCallback(() => {
    detailId.current += 1;
    setDetail(null);
    setDetailLoading(false);
    setDetailError('');
  }, []);

  const writeSession = useCallback(() => {
    const scrollTop = craftRef.current?.scrollTop ?? sessionRef.current.craftScrollTop ?? 0;
    sessionRef.current = {
      mode,
      query,
      craftQuery,
      scope,
      craftScope,
      craftLang,
      ninjaQuery,
      ninjaGame,
      ninjaGroup,
      ninjaCategory,
      ninjaLeague,
      ninjaLang,
      openGroup,
      openSubgroup,
      expanded: [...expanded],
      craftScrollTop: scrollTop,
      detail,
    };
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(sessionRef.current));
    } catch {
      // session persistence is optional
    }
  }, [
    mode,
    query,
    craftQuery,
    scope,
    craftScope,
    craftLang,
    ninjaQuery,
    ninjaGame,
    ninjaGroup,
    ninjaCategory,
    ninjaLeague,
    ninjaLang,
    openGroup,
    openSubgroup,
    expanded,
    detail,
  ]);

  useEffect(() => {
    writeSession();
  }, [writeSession]);

  const cancelCapture = useCallback(async () => {
    await window.wikiApi.captureCancel();
    stopCapture();
    setSettingsMessage('Запись отменена.');
  }, [stopCapture]);

  const commitHotkey = useCallback(
    async (accelerator) => {
      const response = await window.wikiApi.setHotkey(accelerator);
      stopCapture();
      if (response.ok) {
        setHotkey(response.hotkey);
        setSettingsMessage(`Горячая клавиша: ${response.hotkey}`);
      } else {
        setHotkey(response.hotkey ?? hotkey);
        setSettingsMessage(response.error ?? 'Не удалось обновить сочетание.');
      }
    },
    [hotkey, stopCapture],
  );

  const resetHotkey = useCallback(async () => {
    setSettingsMessage('');
    await commitHotkey(DEFAULT_HOTKEY);
  }, [commitHotkey]);

  const resetWindowPositions = useCallback(async () => {
    try {
      await window.wikiApi.resetWindowPositions();
      setSettingsMessage('Положение окон сброшено.');
    } catch {
      setSettingsMessage('Не удалось сбросить положение окон.');
    }
  }, []);

  const startCapture = useCallback(async () => {
    setSettingsMessage('');
    await window.wikiApi.captureStart();
    capturingRef.current = true;
    setCapturing(true);
  }, []);

  const togglePinned = useCallback(async () => {
    const next = !pinned;
    try {
      const response = await window.wikiApi.setPinned(next);
      if (response?.ok) setPinned(Boolean(response.pinned));
    } catch {
      // keep the current state if the window cannot be updated
    }
  }, [pinned]);

  const changeUiLanguage = useCallback(
    async (nextLanguage) => {
      const language = detectUiLanguage(nextLanguage);
      if (language === uiLanguage) return;
      setUiLanguage(language);
      try {
        const response = await window.wikiApi.setUiLanguage(language);
        if (response?.uiLanguage) setUiLanguage(detectUiLanguage(response.uiLanguage));
      } catch {
        // keep the local choice if the setting cannot be saved
      }
    },
    [uiLanguage],
  );

  const chooseBase = useCallback((name) => {
    setCraftQuery(name);
    if (inputRef.current) {
      inputRef.current.focus();
      inputRef.current.setSelectionRange(name.length, name.length);
    }
  }, []);

  const toggleGroup = useCallback(
    (key) => {
      const willOpen = openGroup !== key;
      setOpenGroup(willOpen ? key : '');
      if (willOpen) {
        setOpenSubgroup(defaultSubgroupKey(craftBases, key));
      } else {
        setOpenSubgroup('');
      }
    },
    [craftBases, openGroup],
  );

  const toggleSubgroup = useCallback((key) => {
    setOpenSubgroup((current) => (current === key ? '' : key));
  }, []);

  const toggleAffix = useCallback((key) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  useEffect(() => {
    const unsubscribe = window.wikiApi.onHidden(() => {
      if (capturingRef.current) window.wikiApi.captureCancel();
      stopCapture();
      writeSession();
      if (showSettings) {
        setShowSettings(false);
        setSettingsMessage('');
      }
    });
    return unsubscribe;
  }, [showSettings, stopCapture, writeSession]);

  useEffect(() => {
    window.wikiApi
      .getSettings()
      .then((settings) => {
        if (settings?.hotkey) setHotkey(settings.hotkey);
        if (typeof settings?.pinned === 'boolean') setPinned(settings.pinned);
        if (settings?.uiLanguage) setUiLanguage(detectUiLanguage(settings.uiLanguage));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    inputRef.current?.focus();
  }, [mode]);

  useEffect(() => {
    if (!capturing) return undefined;

    const onKeyDown = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        cancelCapture();
        return;
      }
      const accelerator = acceleratorFromEvent(event);
      if (accelerator) commitHotkey(accelerator);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturing, cancelCapture, commitHotkey]);

  useEffect(() => {
    if (mode !== 'search') return undefined;

    const sameSearch =
      lastWikiSearchRef.current.query === trimmed && lastWikiSearchRef.current.scope === scope;
    lastWikiSearchRef.current = { query: trimmed, scope };

    if (!hasQuery) {
      requestId.current += 1;
      setResults([]);
      setWarning('');
      setStatus('idle');
      if (!sameSearch) clearDetail();
      return undefined;
    }

    setStatus('loading');
    if (!sameSearch) clearDetail();
    const currentId = ++requestId.current;
    const timer = setTimeout(async () => {
      try {
        const response = await window.wikiApi.search({ query: trimmed, scope });
        if (currentId !== requestId.current) return;

        if (!response.ok) {
          setResults([]);
          setWarning(response.error ?? 'Не удалось выполнить поиск.');
          setStatus('error');
        } else {
          setResults(response.items ?? []);
          setWarning(response.warnings?.join(' · ') ?? '');
          setStatus('ready');
        }
      } catch (error) {
        if (currentId !== requestId.current) return;
        setResults([]);
        setWarning(error?.message ?? 'Ошибка поиска.');
        setStatus('error');
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [mode, trimmed, hasQuery, scope, clearDetail]);

  useEffect(() => {
    if (mode !== 'craft') return undefined;

    const sameCraftSearch =
      lastCraftSearchRef.current.query === trimmedCraft &&
      lastCraftSearchRef.current.scope === craftScope &&
      lastCraftSearchRef.current.language === craftLang;
    lastCraftSearchRef.current = { query: trimmedCraft, scope: craftScope, language: craftLang };

    if (!hasCraftQuery) {
      craftRequestId.current += 1;
      setCraftBases([]);
      setCraftWarning('');
      setCraftNote('');
      setCraftTruncated(false);
      setCraftStatus('idle');
      if (!sameCraftSearch) {
        setOpenGroup('');
        setOpenSubgroup('');
        setExpanded(new Set());
        sessionRef.current.craftScrollTop = 0;
      }
      return undefined;
    }

    setCraftStatus('loading');
    setCraftWarning('');
    setCraftNote('');
    setCraftTruncated(false);
    if (!sameCraftSearch) {
      setOpenGroup('');
      setOpenSubgroup('');
      setExpanded(new Set());
      sessionRef.current.craftScrollTop = 0;
      if (craftRef.current) craftRef.current.scrollTop = 0;
    }

    const currentId = ++craftRequestId.current;
    const timer = setTimeout(async () => {
      try {
        const response = await window.wikiApi.craftSearch({
          query: trimmedCraft,
          scope: craftScope,
          language: craftLang,
        });
        if (currentId !== craftRequestId.current) return;

        if (!response.ok) {
          setCraftBases([]);
          setCraftWarning(response.error ?? 'Не удалось выполнить поиск.');
          setOpenGroup('');
          setOpenSubgroup('');
          setCraftStatus('error');
        } else {
          setCraftBases(response.bases ?? []);
          setCraftNote(response.note ?? '');
          setCraftTruncated(Boolean(response.truncated));
          const restoredGroup = sameCraftSearch ? sessionRef.current.openGroup ?? '' : '';
          const nextOpenGroup = groupKeyExists(response.bases, restoredGroup)
            ? restoredGroup
            : defaultGroupKey(response.bases);
          setOpenGroup(nextOpenGroup);
          setOpenSubgroup((current) =>
            sameCraftSearch && subgroupKeyExists(response.bases, current)
              ? current
              : defaultSubgroupKey(response.bases, nextOpenGroup),
          );
          setCraftStatus('ready');
        }
      } catch (error) {
        if (currentId !== craftRequestId.current) return;
        setCraftBases([]);
        setCraftWarning(error?.message ?? 'Ошибка поиска.');
        setOpenGroup('');
        setCraftStatus('error');
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [mode, trimmedCraft, hasCraftQuery, craftScope, craftLang]);

  useEffect(() => {
    if (mode !== 'ninja') return undefined;

    const currentId = ++ninjaLeaguesRequestId.current;
    let cancelled = false;

    (async () => {
      try {
        const response = await window.wikiApi.ninjaLeagues({
          game: ninjaGame,
          force: ninjaForceRef.current,
        });
        if (cancelled || currentId !== ninjaLeaguesRequestId.current) return;

        if (!response?.ok) {
          setNinjaLeagues([]);
          setNinjaError(response?.error ?? 'Не удалось загрузить список лиг.');
          setNinjaStatus('error');
          return;
        }

        const list = Array.isArray(response.leagues) ? response.leagues : [];
        setNinjaLeagues(list);
        setNinjaWarning(response.warning ?? '');
        setNinjaLeague((current) =>
          list.some((item) => item.id === current) ? current : (list[0]?.id ?? ''),
        );
      } catch (error) {
        if (cancelled || currentId !== ninjaLeaguesRequestId.current) return;
        setNinjaLeagues([]);
        setNinjaError(error?.message ?? 'Не удалось загрузить список лиг.');
        setNinjaStatus('error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mode, ninjaGame, ninjaReloadToken]);

  useEffect(() => {
    if (mode !== 'ninja' || !ninjaLeague) {
      ninjaForceRef.current = false;
      return undefined;
    }

    const force = ninjaForceRef.current;
    ninjaForceRef.current = false;
    const currentId = ++ninjaRequestId.current;
    setNinjaStatus('loading');
    setNinjaError('');
    setNinjaWarning('');

    (async () => {
      try {
        const response = await window.wikiApi.ninjaOverview({
          game: ninjaGame,
          league: ninjaLeague,
          category: ninjaGroup === 'all' ? 'All' : ninjaCategory,
          force,
        });
        if (currentId !== ninjaRequestId.current) return;

        if (!response?.ok) {
          setNinjaRows([]);
          setNinjaMeta(null);
          setNinjaError(response?.error ?? 'Не удалось загрузить данные poe.ninja.');
          setNinjaStatus('error');
          return;
        }

        setNinjaRows(response.rows ?? []);
        setNinjaMeta(response);
        setNinjaWarning(response.warning ?? '');
        setNinjaStatus('ready');
      } catch (error) {
        if (currentId !== ninjaRequestId.current) return;
        setNinjaRows([]);
        setNinjaMeta(null);
        setNinjaError(error?.message ?? 'Не удалось загрузить данные poe.ninja.');
        setNinjaStatus('error');
      }
    })();

    return undefined;
  }, [mode, ninjaGame, ninjaLeague, ninjaGroup, ninjaCategory, ninjaReloadToken]);

  useEffect(() => {
    if (!ninjaMenuOpen) return undefined;
    const onPointerDown = (event) => {
      if (!ninjaMenuRef.current?.contains(event.target)) setNinjaMenuOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setNinjaMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [ninjaMenuOpen]);

  useEffect(() => {
    if (!ninjaMenuOpen) return;
    const menu = ninjaMenuRef.current?.querySelector('.ninja-menu');
    const active = menu?.querySelector('.ninja-menu-item.active');
    if (!menu || !active) return;
    const menuRect = menu.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    if (activeRect.top < menuRect.top || activeRect.bottom > menuRect.bottom) {
      menu.scrollTop += activeRect.top - menuRect.top - 8;
    }
  }, [ninjaMenuOpen]);

  useEffect(() => {
    if (mode !== 'ninja' || showSettings) setNinjaMenuOpen(false);
  }, [mode, showSettings]);

  const height = useMemo(() => {
    let contentHeight;
    if (showSettings) contentHeight = BASE_HEIGHT + SETTINGS_HEIGHT;
    else if (mode === 'craft') {
      contentHeight = BASE_HEIGHT + (craftStatus === 'idle' ? 0 : CRAFT_HEIGHT);
    } else if (mode === 'ninja') contentHeight = BASE_HEIGHT + NINJA_HEIGHT;
    else if (detail) contentHeight = BASE_HEIGHT + DETAIL_HEIGHT;
    else if (detailLoading || detailError) contentHeight = BASE_HEIGHT + DETAIL_LOADING_HEIGHT;
    else if (status === 'idle') contentHeight = BASE_HEIGHT;
    else contentHeight = BASE_HEIGHT + resultsHeight(results.length, Boolean(warning) || status === 'error');
    return contentHeight;
  }, [
    showSettings,
    mode,
    craftStatus,
    detail,
    detailLoading,
    detailError,
    status,
    results.length,
    warning,
  ]);

  useEffect(() => {
    const width = mode === 'craft' || mode === 'ninja' ? CRAFT_WIDTH : SEARCH_WIDTH;
    window.wikiApi.resize(height, mode === 'ninja' ? NINJA_WIDTH : width);
  }, [height, mode]);

  useEffect(() => {
    const previousMode = previousModeRef.current;
    if (previousMode === mode) return undefined;
    previousModeRef.current = mode;

    const searchCraftSwitch =
      (previousMode === 'search' && mode === 'craft') ||
      (previousMode === 'craft' && mode === 'search');
    if (!searchCraftSwitch) return undefined;

    const timer = setTimeout(() => {
      window.wikiApi.center().catch(() => {});
    }, 120);
    return () => clearTimeout(timer);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'craft') {
      restoreScrollRef.current = true;
      return;
    }
    if (craftStatus === 'ready' && restoreScrollRef.current && craftRef.current) {
      craftRef.current.scrollTop = sessionRef.current.craftScrollTop ?? 0;
      restoreScrollRef.current = false;
    }
  }, [mode, craftStatus, craftBases]);

  const onCraftScroll = (event) => {
    sessionRef.current.craftScrollTop = event.currentTarget.scrollTop;
    writeSession();
  };

  const showDetail = useCallback(
    async (item) => {
      const currentId = ++detailId.current;
      setDetail(null);
      setDetailError('');
      setDetailLoading(true);

      try {
        const response = await window.wikiApi.detail({
          game: item.game,
          title: item.title,
        });
        if (currentId !== detailId.current) return;

        if (response.ok) {
          setDetail(response);
        } else {
          setDetailError(response.error ?? 'Не удалось загрузить статью.');
        }
      } catch (error) {
        if (currentId !== detailId.current) return;
        setDetailError(error?.message ?? 'Не удалось загрузить статью.');
      } finally {
        if (currentId === detailId.current) setDetailLoading(false);
      }
    },
    [],
  );

  const onKeyDown = (event) => {
    if (capturing) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      if (detail || detailLoading || detailError) clearDetail();
      else if (mode === 'craft' && (expanded.size > 0 || openGroup)) {
        setExpanded(new Set());
        setOpenGroup('');
      } else if (mode === 'ninja' && ninjaQuery) {
        setNinjaQuery('');
      } else hide();
    }
    if (event.key === 'Enter' && mode === 'search' && results[0] && !detail) {
      event.preventDefault();
      showDetail(results[0]);
    }
  };

  const toggleSettings = async () => {
    if (capturing) await cancelCapture();
    clearDetail();
    setSettingsMessage('');
    setShowSettings((value) => !value);
  };

  const chooseMode = (nextMode) => {
    if (nextMode === mode) return;
    requestId.current += 1;
    craftRequestId.current += 1;
    ninjaRequestId.current += 1;
    ninjaLeaguesRequestId.current += 1;
    clearDetail();
    setShowSettings(false);
    if (nextMode === 'ninja') {
      setNinjaRows([]);
      setNinjaMeta(null);
      setNinjaStatus('loading');
    }
    setMode(nextMode);
  };

  const chooseScope = (nextScope) => {
    if (nextScope === scope) return;
    clearDetail();
    setScope(nextScope);
    setResults([]);
    setWarning('');
    setStatus(hasQuery ? 'loading' : 'idle');
  };

  const chooseCraftScope = (nextScope) => {
    if (nextScope === craftScope) return;
    setCraftScope(nextScope);
    setCraftBases([]);
    setCraftWarning('');
    setCraftNote('');
    setCraftTruncated(false);
    setCraftStatus(hasCraftQuery ? 'loading' : 'idle');
    setOpenGroup('');
    setOpenSubgroup('');
    setExpanded(new Set());
  };

  const chooseCraftLanguage = (nextLanguage) => {
    if (nextLanguage === craftLang) return;
    setCraftLang(nextLanguage);
    setCraftBases([]);
    setCraftWarning('');
    setCraftNote('');
    setCraftTruncated(false);
    setCraftStatus(hasCraftQuery ? 'loading' : 'idle');
    setOpenGroup('');
    setOpenSubgroup('');
    setExpanded(new Set());
  };

  const changeQuery = (value) => {
    if (mode === 'search') setQuery(value);
    else if (mode === 'craft') setCraftQuery(value);
    else setNinjaQuery(value);
  };

  const clearQuery = () => {
    if (mode === 'search') setQuery('');
    else if (mode === 'craft') setCraftQuery('');
    else setNinjaQuery('');
    inputRef.current?.focus();
  };

  const chooseNinjaGame = (nextGame) => {
    if (nextGame === ninjaGame) return;
    setNinjaMenuOpen(false);
    ninjaRequestId.current += 1;
    ninjaLeaguesRequestId.current += 1;
    setNinjaGame(nextGame);
    setNinjaGroup('general');
    setNinjaCategory(defaultNinjaCategory(nextGame, 'general'));
    setNinjaLeague('');
    setNinjaLeagues([]);
    setNinjaRows([]);
    setNinjaMeta(null);
    setNinjaWarning('');
    setNinjaError('');
    setNinjaStatus('loading');
  };

  const chooseNinjaGroup = (nextGroup) => {
    setNinjaMenuOpen(false);
    if (nextGroup === ninjaGroup) return;
    ninjaRequestId.current += 1;
    setNinjaGroup(nextGroup);
    if (nextGroup !== 'all') {
      setNinjaCategory(defaultNinjaCategory(ninjaGame, nextGroup));
    }
    setNinjaRows([]);
    setNinjaMeta(null);
    setNinjaStatus('loading');
  };

  const chooseNinjaCategory = (nextGroup, nextCategory) => {
    setNinjaMenuOpen(false);
    if (nextGroup === ninjaGroup && nextCategory === ninjaCategory) return;
    ninjaRequestId.current += 1;
    setNinjaGroup(nextGroup);
    setNinjaCategory(nextCategory);
    setNinjaRows([]);
    setNinjaMeta(null);
    setNinjaStatus('loading');
  };

  const chooseNinjaLeague = (nextLeague) => {
    if (nextLeague === ninjaLeague) return;
    ninjaRequestId.current += 1;
    setNinjaLeague(nextLeague);
    setNinjaRows([]);
    setNinjaMeta(null);
    setNinjaStatus('loading');
  };

  const chooseNinjaLanguage = (nextLanguage) => {
    if (nextLanguage === ninjaLang) return;
    setNinjaLang(nextLanguage);
  };

  const refreshNinja = useCallback(() => {
    if (ninjaStatus === 'loading') return;
    ninjaLeaguesRequestId.current += 1;
    ninjaRequestId.current += 1;
    ninjaForceRef.current = true;
    setNinjaRows([]);
    setNinjaMeta(null);
    setNinjaError('');
    setNinjaWarning('');
    setNinjaStatus('loading');
    setNinjaReloadToken((value) => value + 1);
  }, [ninjaStatus]);

  const ninjaName = (row) =>
    ninjaLang === 'ru' && row.nameRu ? row.nameRu : row.name;
  const ninjaBaseName = (row) =>
    ninjaLang === 'ru' && row.baseTypeRu ? row.baseTypeRu : row.baseType;
  const ninjaLabel = (item) =>
    uiLanguage === 'en' ? item.label : (item.labelRu || item.label);
  const ninjaSelection =
    ninjaGroup === 'all'
      ? NINJA_GROUP_ALL
      : (ninjaGroupCategories(ninjaGame, ninjaGroup).find(
          (item) => item.id === ninjaCategory,
        ) ?? { id: ninjaCategory, label: ninjaCategory, labelRu: ninjaCategory });
  const ninjaSelectionLabel = ninjaLabel(ninjaSelection);

  const showResults =
    mode === 'search' &&
    !showSettings &&
    !detail &&
    !detailLoading &&
    !detailError &&
    status !== 'idle';
  const showDetailPanel = mode === 'search' && !showSettings && (detail || detailLoading || detailError);
  const showCraft = mode === 'craft' && !showSettings && craftStatus !== 'idle';
  const showNinja = mode === 'ninja' && !showSettings;
  const isLoading =
    (mode === 'search' && status === 'loading') ||
    (mode === 'craft' && craftStatus === 'loading') ||
    (mode === 'ninja' && ninjaStatus === 'loading');

  return (
    <div className="shell">
      <div className="mode-tabs" role="tablist" aria-label={t('section')}>
        {MODES.map((item) => (
          <button
            key={item.id}
            className={`tab mode-tab ${mode === item.id ? 'active' : ''}`}
            onClick={() => chooseMode(item.id)}
            role="tab"
            aria-selected={mode === item.id}
          >
            {item.label}
          </button>
        ))}
        <span className="mode-note">PoE Quick Search</span>
        <button
          className={`pin ${pinned ? 'active' : ''}`}
          onClick={togglePinned}
          aria-label={pinned ? t('unpin') : t('pin')}
          aria-pressed={pinned}
          title={pinned ? t('pinnedTitle') : t('pin')}
        >
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 17v5" />
            <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
          </svg>
        </button>
        <button
          className={`gear ${showSettings ? 'active' : ''}`}
          onClick={toggleSettings}
          aria-label={t('settings')}
          title={t('settings')}
        >
          ⚙
        </button>
        <button
          className="close"
          onClick={hide}
          aria-label={t('close')}
          title={t('close')}
        >
          ×
        </button>
      </div>

      <div className="tabs" role="tablist" aria-label={t('searchSource')}>
        {(mode === 'ninja' ? NINJA_GAMES : SCOPES).map((item) => {
          const active =
            mode === 'search'
              ? scope === item.id
              : mode === 'craft'
                ? craftScope === item.id
                : ninjaGame === item.id;
          const onSelect =
            mode === 'search'
              ? chooseScope
              : mode === 'craft'
                ? chooseCraftScope
                : chooseNinjaGame;
          return (
            <button
              key={item.id}
              className={`tab ${active ? 'active' : ''}`}
              onClick={() => onSelect(item.id)}
              role="tab"
              aria-selected={active}
            >
              {item.label}
            </button>
          );
        })}
        <div className="tabs-trailing">
          {mode === 'craft' && (
            <div className="lang-tabs" role="tablist" aria-label={t('craftLanguage')}>
              {CRAFT_LANGS.map((item) => (
                <button
                  key={item.id}
                  className={`lang-tab ${craftLang === item.id ? 'active' : ''}`}
                  onClick={() => chooseCraftLanguage(item.id)}
                  role="tab"
                  aria-selected={craftLang === item.id}
                  title={`${t('craftLanguageTitle')}${item.label}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
          {mode === 'ninja' && (
            <div className="lang-tabs" role="tablist" aria-label={t('ninjaLanguage')}>
              {NINJA_LANGS.map((item) => (
                <button
                  key={item.id}
                  className={`lang-tab ${ninjaLang === item.id ? 'active' : ''}`}
                  onClick={() => chooseNinjaLanguage(item.id)}
                  role="tab"
                  aria-selected={ninjaLang === item.id}
                  title={`${t('ninjaLanguageTitle')}${item.label}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
          <span className="tabs-note">
            {mode === 'search' ? 'PoE Wiki' : mode === 'craft' ? 'Craft of Exile' : 'poe.ninja'}
          </span>
        </div>
      </div>

      <div className="searchbar">
        {mode !== 'ninja' && (
          <span className="sigil" aria-hidden="true">
            ⌕
          </span>
        )}
        {mode === 'ninja' && (
          <div className={`ninja-select ${ninjaMenuOpen ? 'open' : ''}`} ref={ninjaMenuRef}>
            <button
              type="button"
              className="ninja-select-trigger"
              onClick={() => setNinjaMenuOpen((value) => !value)}
              aria-haspopup="menu"
              aria-expanded={ninjaMenuOpen}
              aria-label={t('ninjaCategory')}
              title={ninjaSelectionLabel}
            >
              <span className="ninja-select-label">{ninjaSelectionLabel}</span>
              <span className="ninja-select-caret" aria-hidden="true">
                ▾
              </span>
            </button>
            {ninjaMenuOpen && (
              <div className="ninja-menu" role="menu" aria-label={t('ninjaCategory')}>
                <button
                  type="button"
                  className={`ninja-menu-item ${ninjaGroup === 'all' ? 'active' : ''}`}
                  role="menuitemradio"
                  aria-checked={ninjaGroup === 'all'}
                  onClick={() => chooseNinjaGroup('all')}
                >
                  {ninjaLabel(NINJA_GROUP_ALL)}
                </button>
                {ninjaGroupList(ninjaGame).map((group) => (
                  <div className="ninja-menu-group" key={group.id}>
                    <button
                      type="button"
                      className={`ninja-menu-group-title ${ninjaGroup === group.id ? 'active' : ''}`}
                      role="menuitem"
                      onClick={() => chooseNinjaGroup(group.id)}
                    >
                      {ninjaLabel(group)}
                    </button>
                    <div className="ninja-menu-sub" role="group" aria-label={ninjaLabel(group)}>
                      {group.categories.map((item) => {
                        const active =
                          ninjaGroup === group.id && ninjaCategory === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`ninja-menu-item sub ${active ? 'active' : ''}`}
                            role="menuitemradio"
                            aria-checked={active}
                            title={ninjaLabel(item)}
                            onClick={() => chooseNinjaCategory(group.id, item.id)}
                          >
                            {ninjaLabel(item)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <input
          ref={inputRef}
          value={activeQuery}
          onChange={(event) => changeQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={
            mode === 'search'
              ? t('searchWikiPlaceholder')
              : mode === 'craft'
                ? t('searchCraftPlaceholder')
                : t('searchNinjaPlaceholder')
          }
          aria-label={
            mode === 'search'
              ? t('searchWikiAria')
              : mode === 'craft'
                ? t('searchCraftAria')
                : t('searchNinjaAria')
          }
          spellCheck={false}
        />
        {isLoading && !showSettings && !showDetailPanel && (
          <span className="spinner" aria-label={t('loading')} />
        )}
        {activeQuery && (
          <button className="clear" onClick={clearQuery} aria-label={t('clear')}>
            ×
          </button>
        )}
        {mode === 'ninja' && (
          <span className="sigil" aria-hidden="true">
            ⌕
          </span>
        )}
      </div>

      {showResults && (
        <div className={`results ${status === 'ready' || status === 'error' ? 'open' : ''}`}>
          {status === 'loading' && <div className="notice">{t('searchingWiki')}</div>}
          {status === 'error' && (
            <div className="notice error">{localizeApiText(warning, uiLanguage)}</div>
          )}
          {status === 'ready' && results.length === 0 && (
            <div className="notice empty">{t('nothingFound')}</div>
          )}

          {results.map((item) => (
            <button key={item.id} className="row" onClick={() => showDetail(item)}>
              <ResultThumb item={item} />
              <span className="title">{item.title}</span>
              <span className="arrow" aria-hidden="true">
                ›
              </span>
            </button>
          ))}

          {warning && status !== 'error' && (
            <div className="notice warn">{localizeApiText(warning, uiLanguage)}</div>
          )}
        </div>
      )}

      {showCraft && (
        <div className="craft open" ref={craftRef} onScroll={onCraftScroll}>
          {craftStatus === 'loading' && <div className="notice">{t('loadingCraft')}</div>}
          {craftStatus === 'error' && (
            <div className="notice error">{localizeApiText(craftWarning, uiLanguage)}</div>
          )}
          {craftStatus === 'ready' && craftBases.length === 0 && (
            <div className="notice empty">{t('craftBaseNotFound')}</div>
          )}

          {craftBases.map((base) => {
            const baseKey = `${base.game}:${base.id}`;
            return (
              <section className="craft-base" key={baseKey}>
                <div className="craft-base-head-row">
                  <button
                    type="button"
                    className="craft-base-head"
                    onClick={() => chooseBase(base.name)}
                    title={t('useFullBaseName')}
                  >
                    <span className="fallback">{base.name.slice(0, 1).toUpperCase()}</span>
                    <span className="craft-base-title">
                      <strong>{base.name}</strong>
                      <span>
                        <i className={`badge ${base.game}`}>
                          {base.game === 'poe1' ? '1' : '2'}
                        </i>
                        {t('languageId') === 'en'
                          ? `${base.affixCount} ${base.affixCount === 1 ? 'affix' : 'affixes'} · ${base.tierCount} ${base.tierCount === 1 ? 'tier' : 'tiers'}`
                          : `${base.affixCount} аффиксов · ${base.tierCount} тиров`}
                      </span>
                    </span>
                  </button>
                  {base.wikiUrl && (
                    <button
                      type="button"
                      className="craft-base-wiki"
                      onClick={() => window.wikiApi.open(base.wikiUrl)}
                      title={t('openWikiArticle')}
                    >
                      Wiki ↗
                    </button>
                  )}
                </div>

                {base.groups.map((group) => {
                  const groupKey = `${baseKey}:${group.name}`;
                  const groupOpen = openGroup === groupKey;

                  return (
                    <div
                      className={`craft-group ${groupOpen ? 'open' : ''} ${groupSlug(group.name)}`}
                      key={groupKey}
                    >
                      <button
                        className="craft-group-title"
                        onClick={() => toggleGroup(groupKey)}
                        aria-expanded={groupOpen}
                      >
                        <span className="group-chevron" aria-hidden="true">
                          {groupOpen ? '▾' : '›'}
                        </span>
                        <span className="group-icon" aria-hidden="true">
                          {groupIcon(group.name)}
                        </span>
                        <span className="group-name">{group.name}</span>
                        <span className="group-count">
                          {countLabel(group.affixes, t('languageId'))}
                        </span>
                      </button>

                      {groupOpen &&
                        (group.subgroups?.length > 0 ? (
                          <div className="craft-subgroups">
                            <SubgroupList
                              subgroups={group.subgroups}
                              parentKey={groupKey}
                              openSubgroup={openSubgroup}
                              toggleSubgroup={toggleSubgroup}
                              expanded={expanded}
                              toggleAffix={toggleAffix}
                              t={t}
                            />
                          </div>
                        ) : (
                          <AffixContent
                            affixes={group.affixes}
                            groupKey={groupKey}
                            expanded={expanded}
                            toggleAffix={toggleAffix}
                            t={t}
                          />
                        ))}
                    </div>
                  );
                })}
              </section>
            );
          })}

          {craftStatus === 'ready' && (craftNote || craftTruncated) && (
            <div className="notice warn craft-footnote">
              {craftTruncated ? t('craftTruncated') : ''}
              {localizeApiText(craftNote, uiLanguage)}
            </div>
          )}
        </div>
      )}

      {showNinja && (
        <div className="ninja open">
          <div className="ninja-controls">
            {ninjaStatus === 'ready' && ninjaLimitText && (
              <span className="ninja-limit" title={ninjaLimitText}>
                {ninjaLimitText}
              </span>
            )}
            <label className="ninja-league">
              <span>{t('league')}</span>
              <select
                value={ninjaLeague}
                onChange={(event) => chooseNinjaLeague(event.target.value)}
                disabled={ninjaLeagues.length === 0}
                aria-label={t('ninjaLeague')}
              >
                {ninjaLeagues.length === 0 ? (
                  <option value="">{t('loadingLeagues')}</option>
                ) : (
                  ninjaLeagues.map((league) => (
                    <option key={league.id} value={league.id}>
                      {league.name}
                    </option>
                  ))
                )}
              </select>
            </label>
            <button
              className={`ninja-refresh ${ninjaStatus === 'loading' ? 'busy' : ''}`}
              onClick={refreshNinja}
              disabled={ninjaStatus === 'loading'}
              title={t('refreshNinjaTitle')}
              aria-label={t('refreshNinjaTitle')}
            >
              <span aria-hidden="true">⟳</span>
              <span>{t('refreshNinja')}</span>
            </button>
          </div>

          <div className="ninja-table">
            <div className="ninja-table-head">
              <span>{t('item')}</span>
              <span>
                {t('price')},{' '}
                {ninjaLang === 'ru' && ninjaMeta?.divineNameRu
                  ? ninjaMeta.divineNameRu
                  : (ninjaMeta?.divineName ?? 'Divine Orb')}
              </span>
              <span>{t('chart')}</span>
              <span>{t('trend')}</span>
            </div>
            <div className="ninja-table-body">
              {ninjaStatus === 'loading' && <div className="notice">{t('loadingNinja')}</div>}
              {ninjaStatus === 'error' && (
                <div className="notice error">{localizeApiText(ninjaError, uiLanguage)}</div>
              )}
              {ninjaStatus === 'ready' && filteredNinjaRows.length === 0 && (
                <div className="notice empty">{t('nothingFound')}</div>
              )}
              {ninjaStatus === 'ready' &&
                visibleNinjaRows.map((row) => (
                  <div className="ninja-row" key={row.id}>
                    <span className="ninja-item">
                      <NinjaIcon row={row} />
                      <span
                        className="ninja-name-wrap"
                        title={[ninjaName(row), ninjaBaseName(row)].filter(Boolean).join(' · ')}
                      >
                        <span className="ninja-name">{ninjaName(row)}</span>
                        {row.baseType && (
                          <span className="ninja-base">{ninjaBaseName(row)}</span>
                        )}
                      </span>
                    </span>
                    <span className="ninja-price">
                      <strong>{formatNinjaPrice(row.divinePrice ?? row.price, uiLanguage)}</strong>
                      <small>
                        ≈ {formatNinjaPrice(row.secondaryPrice, uiLanguage)}{' '}
                        {ninjaLang === 'ru' && ninjaMeta?.secondaryNameRu
                          ? ninjaMeta.secondaryNameRu
                          : (ninjaMeta?.secondaryName ?? 'Chaos Orb')}
                      </small>
                    </span>
                    <NinjaSparkline row={row} t={t} />
                    <span className={`ninja-change ${row.change >= 0 ? 'up' : 'down'}`}>
                      {formatNinjaChange(row.change)}
                    </span>
                  </div>
                ))}
            </div>
          </div>

          {ninjaStatus === 'ready' && ninjaWarning && (
            <div className="notice warn ninja-warning">
              {localizeApiText(ninjaWarning, uiLanguage)}
            </div>
          )}
          <div className="ninja-footnote">{t('ninjaFootnote')}</div>
        </div>
      )}

      {showDetailPanel && (
        <div className="detail open">
          <div className="detail-head">
            <button className="back" onClick={clearDetail} aria-label={t('back')}>
              ←
            </button>
            <div className="detail-heading">
              <div className="detail-title">
                {detail?.title ?? (detailLoading ? t('loadingArticle') : t('error'))}
              </div>
              <div className="detail-sub">
                {detail?.gameLabel ?? ''}
                {detail?.sections?.length
                  ? ` · ${detail.sections.length} ${uiLanguage === 'en' ? (detail.sections.length === 1 ? 'section' : 'sections') : 'разделов'}`
                  : ''}
              </div>
            </div>
            {detail && (
              <button
                className="open-site"
                onClick={() => window.wikiApi.open(detail.pageUrl)}
                title={t('openArticleOnSite')}
                aria-label={t('openArticleOnSite')}
              >
                {t('openArticle')}
              </button>
            )}
          </div>

          <div className="detail-body">
            {detailLoading && <div className="detail-loading">{t('collectingInfo')}</div>}
            {detailError && (
              <div className="notice error">{localizeApiText(detailError, uiLanguage)}</div>
            )}

            {detail?.infobox && (detail.infobox.image || detail.infobox.lines?.length > 0) && (
              <div className={`item-infobox ${detail.infobox.className ?? 'infobox-page-container'}`}>
                <div className="infobox-art">
                  <span className="infobox-fallback" aria-hidden="true">
                    {detail.title?.slice(0, 1).toUpperCase()}
                  </span>
                  {detail.infobox.image && (
                    <img
                      src={detail.infobox.image}
                      alt=""
                      onError={(event) => {
                        event.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                </div>
                <div className="infobox-lines">
                  {detail.infobox.lines?.length > 0 ? (
                    detail.infobox.lines.map((line) => (
                      <div className="infobox-line" key={line}>
                        {line}
                      </div>
                    ))
                  ) : (
                    <div className="infobox-line">{detail.title}</div>
                  )}
                </div>
              </div>
            )}

            {detail?.fields?.length > 0 && (
              <div className="facts">
                {detail.fields.map((field) => (
                  <div className="fact" key={field.label}>
                    <span className="fact-label">
                      {uiLanguage === 'en'
                        ? (DETAIL_LABELS_EN[field.label] ?? field.label)
                        : field.label}
                    </span>
                    <span className="fact-value">{field.value}</span>
                  </div>
                ))}
              </div>
            )}

            {detail?.dropSources?.length > 0 && (
              <div className="drop-sources">
                <div className="drop-title">{t('dropSources')}</div>
                {detail.dropSources.map((line) => (
                  <div className="drop-line" key={line}>
                    {line}
                  </div>
                ))}
              </div>
            )}

            {detail?.sections?.length > 0 && (
              <div className="sections">
                {detail.sections.map((section) => (
                  <span className="section" key={section}>
                    {section}
                  </span>
                ))}
              </div>
            )}

            {detail?.summary && <p className="summary">{detail.summary}</p>}
          </div>
        </div>
      )}

      {showSettings && (
        <div className="settings open">
          <div className="setting-row">
            <span>{t('uiLanguage')}</span>
            <div className="lang-tabs" role="tablist" aria-label={t('uiLanguage')}>
              {UI_LANGUAGES.map((item) => (
                <button
                  key={item.id}
                  className={`lang-tab ${uiLanguage === item.id ? 'active' : ''}`}
                  onClick={() => changeUiLanguage(item.id)}
                  role="tab"
                  aria-selected={uiLanguage === item.id}
                  title={`${t('uiLanguage')}: ${item.label}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="setting-row setting-actions setting-hotkey">
            <span>{t('hotkey')}</span>
            <code>{hotkey}</code>
            <span className="hotkey-buttons">
              <button onClick={capturing ? cancelCapture : startCapture}>
                {capturing ? t('cancel') : t('change')}
              </button>
              <button onClick={resetHotkey} disabled={capturing}>
                {t('reset')}
              </button>
            </span>
          </div>
          <div className={`settings-hint ${capturing ? 'recording' : ''}`}>
            {capturing
              ? t('captureHint')
              : localizeApiText(settingsMessage, uiLanguage) || t('hotkeyHint')}
          </div>
          <div className="setting-actions settings-reset">
            <button onClick={resetWindowPositions} disabled={capturing}>
              {t('resetWindows')}
            </button>
          </div>
          <div className="settings-brand settings-brand-left">
            {'Unofficial PoEWiki & Craft Of Exile Overlay'}
          </div>
          <div className="settings-brand">PoE Quick Search by AllCash</div>
        </div>
      )}
    </div>
  );
}
