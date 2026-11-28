import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './price.css';
import { buildPseudoMods } from './pseudo.mjs';

const DEFAULT_PRICE_HOTKEY = 'Alt+E';
const DEFAULT_PRICE_UI_LANGUAGE = 'en';
const LEAGUE_STORAGE_KEY = 'poequicksearch.price.league';

function detectPriceUiLanguage(value) {
  return value === 'en' || value === 'ru' ? value : DEFAULT_PRICE_UI_LANGUAGE;
}

function readStoredLeague() {
  try {
    return localStorage.getItem(LEAGUE_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeStoredLeague(league) {
  try {
    localStorage.setItem(LEAGUE_STORAGE_KEY, league);
  } catch {
    // Storage can be unavailable in private windows; selection still works.
  }
}

const MOD_GROUPS = [
  { id: 'enchant', label: 'Enchants & Runes' },
  { id: 'implicit', label: 'Implicits' },
  { id: 'explicit', label: 'Affixes' },
];

const RARITY_OPTIONS = [
  { value: '', label: 'Any rarity', color: '#eadfc6' },
  { value: 'normal', label: 'Normal', color: '#d9d9d9' },
  { value: 'magic', label: 'Magic', color: '#8fb6e8' },
  { value: 'rare', label: 'Rare', color: '#e2b979' },
  { value: 'unique', label: 'Unique', color: '#b9703f' },
];

const TRADE_STATUSES = [
  { value: 'securable', label: 'Instant buyout' },
  { value: 'online', label: 'In person' },
  { value: 'any', label: 'Any' },
];

const WEAPON_EQUIPMENT_ROWS = [
  { key: 'dps', valueKey: 'totalDps', input: formatDpsInput, step: '0.1' },
  { key: 'pdps', valueKey: 'physicalDps', input: formatDpsInput, step: '0.1' },
  { key: 'edps', valueKey: 'elementalDps', input: formatDpsInput, step: '0.1' },
  { key: 'crit', valueKey: 'critChance', input: formatCritInput, step: '0.01' },
  { key: 'aps', valueKey: 'attacksPerSecond', input: formatApsInput, step: '0.01' },
];

// Defensive bases get the same Equipment Filter block with these three rows.
const DEFENCE_EQUIPMENT_ROWS = [
  { key: 'armour', valueKey: 'armour', input: formatDefenceInput, step: '1' },
  { key: 'evasion', valueKey: 'evasion', input: formatDefenceInput, step: '1' },
  { key: 'energyShield', valueKey: 'energyShield', input: formatDefenceInput, step: '1' },
  { key: 'ward', valueKey: 'ward', input: formatDefenceInput, step: '1' },
  { key: 'runicWard', valueKey: 'runicWard', input: formatDefenceInput, step: '1' },
];

const EQUIPMENT_ROWS = [...WEAPON_EQUIPMENT_ROWS, ...DEFENCE_EQUIPMENT_ROWS];
const DEFENCE_KEYS = DEFENCE_EQUIPMENT_ROWS.map((row) => row.valueKey);

const SOURCE_LABELS = {
  implicit: 'Implicit',
  enchant: 'Enchant',
  enhancement: 'Enhancement',
  rune: 'Rune',
  skill: 'Skill',
  bonded: 'Bonded',
  sanctum: 'Sanctum',
  corruption: 'Corruption Enhancement',
  crafted: 'Crafted',
  fractured: 'Fractured',
  desecrated: 'Desecrated',
  veiled: 'Veiled',
  augmented: 'Augmented',
  prefix: 'Prefix',
  suffix: 'Suffix',
  explicit: 'Explicit',
};

// Item data, stat names and trade slugs stay in English; only UI chrome is translated.
const PRICE_TEXT = {
  en: {
    title: 'Price Check · PoE 2',
    leagueTitle: 'Trade league — applied on Search',
    leagueAria: 'Trade league',
    leaguePlaceholder: 'League…',
    unpinTitle: 'Unpin window',
    pinTitle: 'Keep window on top',
    pinned: 'Pinned',
    pin: 'Pin',
    hideTitle: 'Hide',
    emptyIntro: 'Hover an item in the English PoE 2 client and press',
    emptyPrices: 'Prices come from live Trade API listings.',
    loading: 'Loading…',
    includeBaseTitle: 'Include this base type in the Trade query',
    includeUniqueTitle: 'Include this unique item in the Trade query',
    includeClassTitle: 'Search by item class instead of the base type',
    baseModeTitle: 'Click to search by item class; click again to disable the base filter',
    baseModeAria: 'Item base search mode',
    baseState: 'Base type',
    classState: 'Item class',
    searchByBaseAria: 'Search by base',
    searchByItemAria: 'Search by item',
    searchByClassAria: 'Search by item class',
    corrupted: 'Corrupted',
    twiceCorrupted: 'Twice Corrupted',
    unidentified: 'Unidentified',
    itemFilters: 'Item Filters',
    filtersMenu: 'Filters',
    appliedOnSearch: 'Applied on Search',
    spirit: 'Spirit',
    spiritTitle: 'Spirit from the item base — applied on Search',
    ilvl: 'ilvl',
    ilvlTitle: 'Minimum item level',
    lvlReq: 'Lvl req',
    lvlReqTitle: 'Minimum required level',
    rarity: 'Rarity',
    corruptedTitle: 'Only show corrupted items',
    twiceCorruptedTitle: 'Only show twice corrupted items',
    equipmentFilters: 'Equipment Filters',
    defenceFilters: 'Defence Filters',
    equipmentHint: 'Check to search by this minimum',
    equipmentAddTitle: 'Add to Trade Equipment Filters',
    defenceAddTitle: 'Add to Trade Defence Filters',
    equipmentValueTitle: 'Value sent to Trade as a minimum',
    equipment: {
      dps: 'Total DPS',
      pdps: 'Phys. DPS',
      edps: 'Ele. DPS',
      crit: 'Crit chance',
      aps: 'APS',
      armour: 'Armour',
      evasion: 'Evasion',
      energyShield: 'Energy Shield',
      ward: 'Ward',
      runicWard: 'Runic Ward',
    },
    modifiers: 'Modifiers',
    reduceValues: '-10%',
    reduceValuesTitle: 'Reduce every modifier value by 10%',
    allAffixesTitle: 'Check or uncheck all Prefixes and Suffixes',
    allAffixesAria: 'Toggle all prefixes and suffixes',
    allAffixes: 'All Prefixes & Suffixes',
    includeModAria: 'Include',
    fracturedModeTitle:
      'Click to search as a regular affix; click again to exclude the modifier',
    fracturedModeAria: 'Search mode for fractured modifier',
    fracturedState: 'Fractured',
    explicitState: 'Regular',
    pseudo: 'Pseudo',
    pseudoToggleTitle: 'Fold these modifiers into one Trade pseudo stat',
    pseudoSources: 'Combined from',
    pseudoFolded: 'Folded into Pseudo',
    pseudoAria: 'Pseudo modifier',
    pseudoValueAria: 'Minimum pseudo value for',
    rollRangeTitle: 'Rolled range',
    minValueTitle: 'Minimum value used in the search',
    minValueAria: 'Minimum value for',
    noModifiers: 'No modifiers parsed',
    searchTitle: 'Run search with the selected modifiers and values',
    search: 'Search',
    searching: 'Searching…',
    searchDirty: 'Search •',
    listings: 'Listings',
    listingStatusAria: 'Listing status',
    listingStatusTitle: 'Search',
    tradeTitle: 'Open the trade site with this query and its results',
    listingItem: 'Item',
    loadingListings: 'Loading listings…',
    noListings: 'No listings found for the selected modifiers.',
    justNow: 'just now',
    minutesAgo: 'm ago',
    hoursAgo: 'h ago',
    daysAgo: 'd ago',
    monthsAgo: 'mo ago',
    yearsAgo: 'y ago',
    footnote: 'Live listings from the official PoE 2 Trade API. English client only.',
    resizeTitle: 'Drag to resize vertically · double-click to reset',
    qualityPrefix: 'Quality +',
    openTradeError: 'Could not open the trade page for this search.',
  },
  ru: {
    title: 'Проверка цен · PoE 2',
    leagueTitle: 'Лига Trade — применяется при поиске',
    leagueAria: 'Лига Trade',
    leaguePlaceholder: 'Лига…',
    unpinTitle: 'Открепить окно',
    pinTitle: 'Закрепить окно поверх других',
    pinned: 'Закреплено',
    pin: 'Закрепить',
    hideTitle: 'Скрыть',
    emptyIntro: 'Наведите на предмет в английском клиенте PoE 2 и нажмите',
    emptyPrices: 'Цены берутся из живых объявлений Trade API.',
    loading: 'Загрузка…',
    includeBaseTitle: 'Добавить этот тип базы в запрос Trade',
    includeUniqueTitle: 'Добавить этот уникальный предмет в запрос Trade',
    includeClassTitle: 'Искать по классу предмета вместо типа базы',
    baseModeTitle: 'Нажмите, чтобы искать по классу предмета; ещё раз — чтобы отключить фильтр базы',
    baseModeAria: 'Режим поиска по базе предмета',
    baseState: 'Тип базы',
    classState: 'Класс предмета',
    searchByBaseAria: 'Искать по базе',
    searchByItemAria: 'Искать по предмету',
    searchByClassAria: 'Искать по классу предмета',
    corrupted: 'Осквернён',
    twiceCorrupted: 'Дважды осквернён',
    unidentified: 'Неопознан',
    itemFilters: 'Фильтры предмета',
    filtersMenu: 'Фильтры',
    appliedOnSearch: 'Применяется при поиске',
    spirit: 'Дух',
    spiritTitle: 'Дух базы предмета — применяется при поиске',
    ilvl: 'ур. предм.',
    ilvlTitle: 'Минимальный уровень предмета',
    lvlReq: 'Треб. ур.',
    lvlReqTitle: 'Минимальный требуемый уровень',
    rarity: 'Редкость',
    corruptedTitle: 'Показывать только осквернённые предметы',
    twiceCorruptedTitle: 'Показывать только дважды осквернённые предметы',
    equipmentFilters: 'Фильтры оружия',
    defenceFilters: 'Фильтры защиты',
    equipmentHint: 'Отметьте для поиска по этому минимуму',
    equipmentAddTitle: 'Добавить в фильтры оружия Trade',
    defenceAddTitle: 'Добавить в фильтры защиты Trade',
    equipmentValueTitle: 'Значение отправляется в Trade как минимум',
    equipment: {
      dps: 'Общий DPS',
      pdps: 'Физ. DPS',
      edps: 'Стих. DPS',
      crit: 'Шанс крита',
      aps: 'APS',
      armour: 'Броня',
      evasion: 'Уклонение',
      energyShield: 'Энергощит',
      ward: 'Барьер',
      runicWard: 'Рунический барьер',
    },
    modifiers: 'Модификаторы',
    reduceValues: '-10%',
    reduceValuesTitle: 'Уменьшить все значения модификаторов на 10%',
    allAffixesTitle: 'Отметить или снять все префиксы и суффиксы',
    allAffixesAria: 'Переключить все префиксы и суффиксы',
    allAffixes: 'Все префиксы и суффиксы',
    includeModAria: 'Учитывать',
    fracturedModeTitle:
      'Нажмите, чтобы искать как обычный аффикс; ещё раз — чтобы исключить модификатор',
    fracturedModeAria: 'Режим поиска раздробленного модификатора',
    fracturedState: 'Раздробленный',
    explicitState: 'Обычный',
    pseudo: 'Pseudo',
    pseudoToggleTitle: 'Объединить эти модификаторы в один pseudo-стат Trade',
    pseudoSources: 'Сложение из',
    pseudoFolded: 'Свёрнуто в Pseudo',
    pseudoAria: 'Pseudo-модификатор',
    pseudoValueAria: 'Минимальное pseudo-значение для',
    rollRangeTitle: 'Диапазон',
    minValueTitle: 'Минимальное значение в поиске',
    minValueAria: 'Минимальное значение для',
    noModifiers: 'Модификаторы не найдены',
    searchTitle: 'Искать с выбранными модификаторами и значениями',
    search: 'Поиск',
    searching: 'Поиск…',
    searchDirty: 'Поиск •',
    listings: 'Объявления',
    listingStatusAria: 'Статус объявлений',
    listingStatusTitle: 'Искать',
    tradeTitle: 'Открыть сайт Trade с этим запросом и результатами',
    listingItem: 'Предмет',
    loadingListings: 'Загрузка объявлений…',
    noListings: 'Объявления по выбранным модификаторам не найдены.',
    justNow: 'только что',
    minutesAgo: ' мин назад',
    hoursAgo: ' ч назад',
    daysAgo: ' дн назад',
    monthsAgo: ' мес назад',
    yearsAgo: ' г назад',
    footnote: 'Живые объявления официального Trade API PoE 2. Только английский клиент.',
    resizeTitle: 'Тяните для изменения высоты · двойной клик — сброс',
    qualityPrefix: 'Качество +',
    openTradeError: 'Не удалось открыть страницу Trade для этого запроса.',
  },
};

const PRICE_RARITY_TEXT = {
  en: {
    '': 'Any rarity',
    normal: 'Normal',
    magic: 'Magic',
    rare: 'Rare',
    unique: 'Unique',
  },
  ru: {
    '': 'Любая редкость',
    normal: 'Обычный',
    magic: 'Волшебный',
    rare: 'Редкий',
    unique: 'Уникальный',
  },
};

const PRICE_STATUS_TEXT = {
  en: {
    securable: 'Instant buyout',
    online: 'In person',
    any: 'Any',
  },
  ru: {
    securable: 'Мгновенная покупка',
    online: 'Лично',
    any: 'Любой',
  },
};

const PRICE_GROUP_TEXT = {
  en: {
    enchant: 'Enchants & Runes',
    implicit: 'Implicits',
    explicit: 'Affixes',
  },
  ru: {
    enchant: 'Чары и руны',
    implicit: 'Неявные',
    explicit: 'Аффиксы',
  },
};

const PRICE_SOURCE_TEXT = {
  en: SOURCE_LABELS,
  ru: {
    implicit: 'Неявный',
    enchant: 'Чары',
    enhancement: 'Улучшение',
    rune: 'Руна',
    skill: 'Навык',
    bonded: 'Связанный',
    sanctum: 'Святилище',
    corruption: 'Осквернение',
    crafted: 'Созданный',
    fractured: 'Раздробленный',
    desecrated: 'Осквернённый',
    veiled: 'Сокрытый',
    augmented: 'Дополненный',
    prefix: 'Префикс',
    suffix: 'Суффикс',
    explicit: 'Явный',
  },
};

// Tag colors mirror Craft of Exile's `div.mt.tmt*` rules. Tags hidden there
// (category and sub-type tags) fall back to its neutral grey.
const TAG_STYLE = {
  ailment: { fg: '#00e120' },
  amanamu: { fg: '#000000', bg: '#d6ffbb' },
  attack: { fg: '#ff9000' },
  attribute: { fg: '#ccff00' },
  aura: { fg: '#ff99fe' },
  bleed: { fg: '#d30000' },
  caster: { fg: '#d800ff' },
  chaos: { fg: '#a944ff' },
  cold: { fg: '#5599ff' },
  critical: { fg: '#a8ff00' },
  curse: { fg: '#6c44ff' },
  damage: { fg: '#d30000' },
  defences: { fg: '#dddddd' },
  elemental: { fg: '#ffffff' },
  fire: { fg: '#ff0000' },
  gem: { fg: '#d2eaa0' },
  'gem level': { fg: '#d2eaa0' },
  kurgal: { fg: '#000000', bg: '#feffbb' },
  life: { fg: '#ff00cc' },
  'life regen': { fg: '#ff00cc' },
  lightning: { fg: '#fff000' },
  mana: { fg: '#00f0ff' },
  minion: { fg: '#ffc4e4' },
  physical: { fg: '#e1b900' },
  poison: { fg: '#00e120' },
  resistance: { fg: '#ffffff' },
  speed: { fg: '#00ffc0' },
  ulaman: { fg: '#000000', bg: '#ffd0bb' },
};

function tagStyle(tag) {
  const style = TAG_STYLE[String(tag ?? '').toLowerCase()] ?? { fg: '#a3a3a3' };
  return {
    color: style.fg,
    backgroundColor: style.bg ?? `${style.fg}2e`,
    borderColor: style.bg ?? `${style.fg}66`,
  };
}

function modKey(mod) {
  return mod.key ?? mod.id;
}

function modStatsOf(mod) {
  return Array.isArray(mod?.stats) && mod.stats.length
    ? mod.stats
    : [{ id: mod?.statId ?? mod?.id, min: mod?.min }];
}

function statKeyOf(stat) {
  return stat?.id ?? stat?.statId;
}

const FRACTURED_VARIANT = 'fractured';
const EXPLICIT_VARIANT = 'explicit';
const BASE_VARIANT_OFF = null;
const BASE_VARIANT_BASE = 'base';
const BASE_VARIANT_CLASS = 'class';

function isFracturedMod(mod) {
  return mod?.source === 'fractured';
}

function selectedModEntries(item, enabled, foldedStatIds = new Set()) {
  return (item?.mods ?? [])
    .filter((mod) => Boolean(enabled[modKey(mod)]))
    .map((mod) => {
      const key = modKey(mod);
      const state = enabled[key];
      const allStats = modStatsOf(mod);
      const excludeStatIds = allStats
        .map(statKeyOf)
        .filter((statId) => foldedStatIds.has(statId));
      if (excludeStatIds.length === allStats.length) return null;
      return {
        key,
        variant: isFracturedMod(mod)
          ? state === EXPLICIT_VARIANT
            ? EXPLICIT_VARIANT
            : FRACTURED_VARIANT
          : null,
        excludeStatIds,
      };
    })
    .filter(Boolean);
}

function isEnchantSource(source) {
  return ['enchant', 'enhancement', 'rune', 'skill', 'bonded', 'sanctum'].includes(source);
}

function modGroup(mod) {
  if (mod.source === 'corruption') return 'enchant';
  if (isEnchantSource(mod.source)) return 'enchant';
  if (mod.source === 'implicit') return 'implicit';
  return 'explicit';
}

function withTier(label, mod) {
  const tier = Number(mod.tier);
  return Number.isFinite(tier) && tier > 0 ? `${label}-${tier}` : label;
}

// Source wins over the text-based prefix/suffix heuristic. A fractured mod
// switched to the regular variant keeps its original row styling but displays
// the ordinary prefix/suffix badge.
function affixBadge(mod, variant = null) {
  if (mod.source === 'corruption') return 'CE';
  if (mod.source === 'implicit') return '◆';
  if (isEnchantSource(mod.source)) return '⬡';
  if (mod.source === 'fractured' && variant !== EXPLICIT_VARIANT) {
    return withTier(mod.affix === 'suffix' ? 'FS' : 'FP', mod);
  }
  if (mod.source === 'desecrated') {
    return withTier(mod.affix === 'suffix' ? 'DS' : 'DP', mod);
  }
  if (mod.source === 'crafted') {
    return withTier(mod.affix === 'suffix' ? 'CS' : 'CP', mod);
  }
  if (mod.affix === 'prefix') return withTier('P', mod);
  if (mod.affix === 'suffix') return withTier('S', mod);
  return '•';
}

function affixBadgeKind(mod, variant = null) {
  if (mod.source === 'corruption') return 'corruption';
  if (mod.source === 'implicit') return 'implicit';
  if (isEnchantSource(mod.source)) return 'socket';
  if (mod.source === 'fractured' && variant !== EXPLICIT_VARIANT) return 'fractured';
  if (mod.source === 'desecrated' || mod.source === 'crafted') return mod.source;
  if (mod.affix === 'prefix' || mod.affix === 'suffix') return mod.affix;
  return 'other';
}

function formatPrice(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(amount);
}

function formatDpsInput(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toFixed(1) : '';
}

function formatCritInput(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toFixed(2) : '';
}

function formatApsInput(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toFixed(2) : '';
}

function formatDefenceInput(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? String(Math.floor(amount)) : '';
}

function createEquipmentState(properties) {
  return Object.fromEntries(
    EQUIPMENT_ROWS.map((row) => {
      const value = properties?.[row.valueKey];
      return [
        row.key,
        {
          enabled: false,
          value: value == null ? '' : row.input(value),
        },
      ];
    }),
  );
}

function formatListedAgo(value, t) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return t.justNow;

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}${t.minutesAgo}`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}${t.hoursAgo}`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}${t.daysAgo}`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months}${t.monthsAgo}`;

  return `${Math.floor(months / 12)}${t.yearsAgo}`;
}

function PriceApp() {
  const [item, setItem] = useState(null);
  const [enabled, setEnabled] = useState({});
  const [values, setValues] = useState({});
  const [includeBase, setIncludeBase] = useState(false);
  const [pseudoOpen, setPseudoOpen] = useState(false);
  const [pseudoEnabled, setPseudoEnabled] = useState({});
  const [pseudoOverrides, setPseudoOverrides] = useState({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState({
    ilvl: '',
    lvlReq: '',
    spirit: '',
    rarity: '',
    corrupted: false,
    twiceCorrupted: false,
    status: TRADE_STATUSES[0].value,
  });
  const [equipment, setEquipment] = useState(() => createEquipmentState(null));
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [hotkey, setHotkey] = useState(DEFAULT_PRICE_HOTKEY);
  const [pinned, setPinned] = useState(true);
  const [leagues, setLeagues] = useState([]);
  const [league, setLeague] = useState(readStoredLeague);
  const [priceUiLanguage, setPriceUiLanguage] = useState(DEFAULT_PRICE_UI_LANGUAGE);
  const [badgeTip, setBadgeTip] = useState(null);
  const [tipPos, setTipPos] = useState(null);
  const requestId = useRef(0);
  const resizeRef = useRef({ active: false, startY: 0, startHeight: 0 });
  const tipRef = useRef(null);
  const affixAllRef = useRef(null);

  const t = useMemo(
    () => PRICE_TEXT[priceUiLanguage] ?? PRICE_TEXT[DEFAULT_PRICE_UI_LANGUAGE],
    [priceUiLanguage],
  );
  const rarityText = useMemo(
    () => PRICE_RARITY_TEXT[priceUiLanguage] ?? PRICE_RARITY_TEXT[DEFAULT_PRICE_UI_LANGUAGE],
    [priceUiLanguage],
  );
  const statusText = useMemo(
    () => PRICE_STATUS_TEXT[priceUiLanguage] ?? PRICE_STATUS_TEXT[DEFAULT_PRICE_UI_LANGUAGE],
    [priceUiLanguage],
  );
  const sourceText = useMemo(
    () => PRICE_SOURCE_TEXT[priceUiLanguage] ?? PRICE_SOURCE_TEXT[DEFAULT_PRICE_UI_LANGUAGE],
    [priceUiLanguage],
  );
  const groupText = useMemo(
    () => PRICE_GROUP_TEXT[priceUiLanguage] ?? PRICE_GROUP_TEXT[DEFAULT_PRICE_UI_LANGUAGE],
    [priceUiLanguage],
  );

  useEffect(() => {
    let cancelled = false;

    window.wikiApi
      ?.getSettings?.()
      .then((settings) => {
        if (cancelled) return;
        if (settings?.priceHotkey) setHotkey(settings.priceHotkey);
        if (typeof settings?.pricePinned === 'boolean') setPinned(settings.pricePinned);
        if (settings?.priceUiLanguage) {
          setPriceUiLanguage(detectPriceUiLanguage(settings.priceUiLanguage));
        }
      })
      .catch(() => {});

    window.wikiApi
      ?.priceLeagues?.()
      .then((response) => {
        if (cancelled || !response?.ok) return;
        const options = Array.isArray(response.leagues) ? response.leagues : [];
        setLeagues(options);
        const stored = readStoredLeague();
        const nextLeague = options.some((option) => option.id === stored)
          ? stored
          : response.league || options[0]?.id || '';
        setLeague(nextLeague);
        writeStoredLeague(nextLeague);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const offSettings = window.wikiApi?.onPriceSettings?.((settings) => {
      if (settings?.priceUiLanguage) {
        setPriceUiLanguage(detectPriceUiLanguage(settings.priceUiLanguage));
      }
    });
    return () => offSettings?.();
  }, []);

  const runSearch = useCallback(
    async (currentItem, enabledIds, currentValues, currentIncludeBase, currentFilters) => {
      if (!currentItem) return;
      const currentId = ++requestId.current;
      setLoading(true);
      setError('');
      try {
        const response = await window.wikiApi.priceSearch({
          item: currentItem,
          enabledIds,
          values: currentValues,
          includeBase: currentIncludeBase,
          filters: currentFilters,
          league,
        });
        if (currentId !== requestId.current) return;
        if (!response?.ok) {
          setResult(null);
          setError(response?.error ?? 'Price check failed.');
        } else {
          setResult(response);
        }
      } catch (err) {
        if (currentId !== requestId.current) return;
        setResult(null);
        setError(err?.message ?? String(err));
      } finally {
        if (currentId === requestId.current) {
          setLoading(false);
          setDirty(false);
        }
      }
    },
    [league],
  );

  useEffect(() => {
    const offItem = window.wikiApi?.onPriceItem?.((nextItem) => {
      requestId.current += 1;
      setBadgeTip(null);
      setItem(nextItem);
      setResult(null);
      setError('');
      setLoading(false);
      setDirty(true);
      const initialEnabled = Object.fromEntries(
        (nextItem.mods ?? []).map((mod) => [
          modKey(mod),
          isFracturedMod(mod)
            ? FRACTURED_VARIANT
            : mod.affix === 'prefix' || mod.affix === 'suffix',
        ]),
      );
      const initialValues = Object.fromEntries(
        (nextItem.mods ?? []).map((mod) => [
          modKey(mod),
          mod.min == null ? '' : String(mod.min),
        ]),
      );
      setEnabled(initialEnabled);
      setValues(initialValues);
      const initialPseudoMods = buildPseudoMods(nextItem, initialValues);
      setPseudoEnabled(Object.fromEntries(initialPseudoMods.map((pseudo) => [pseudo.id, false])));
      setPseudoOverrides({});
      setPseudoOpen(false);
      setIncludeBase(BASE_VARIANT_OFF);
      setEquipment(createEquipmentState(nextItem.properties));
      setFilters((prev) => ({
        ...prev,
        ilvl: nextItem.ilvl == null ? '' : String(nextItem.ilvl),
        lvlReq: nextItem.requiredLevel == null ? '' : String(nextItem.requiredLevel),
        spirit:
          nextItem.properties?.spirit == null ? '' : String(nextItem.properties.spirit),
        rarity: ['normal', 'magic', 'rare', 'unique'].includes(nextItem.rarityGroup)
          ? nextItem.rarityGroup
          : '',
        corrupted: Boolean(nextItem.corrupted && !nextItem.twiceCorrupted),
        twiceCorrupted: Boolean(nextItem.twiceCorrupted),
      }));
    });
    const offError = window.wikiApi?.onPriceError?.((message) => {
      requestId.current += 1;
      setError(message ?? 'Price check failed.');
      setLoading(false);
    });
    return () => {
      offItem?.();
      offError?.();
    };
  }, [runSearch]);

  const pseudoMods = useMemo(() => buildPseudoMods(item, values), [item, values]);
  const foldedStatIds = useMemo(() => {
    const ids = new Set();
    for (const pseudo of pseudoMods) {
      if (!pseudoEnabled[pseudo.id]) continue;
      for (const statId of pseudo.contributorStatIds ?? []) ids.add(statId);
    }
    return ids;
  }, [pseudoEnabled, pseudoMods]);
  const foldedModKeys = useMemo(() => {
    const keys = new Set();
    for (const mod of item?.mods ?? []) {
      const stats = modStatsOf(mod);
      if (stats.length && stats.every((stat) => foldedStatIds.has(statKeyOf(stat)))) {
        keys.add(modKey(mod));
      }
    }
    return keys;
  }, [foldedStatIds, item]);

  // Keep the badge tooltip fully inside the price window instead of letting
  // it overflow the viewport edge.
  useLayoutEffect(() => {
    if (!badgeTip || !tipRef.current) {
      setTipPos(null);
      return;
    }

    const width = tipRef.current.offsetWidth;
    const height = tipRef.current.offsetHeight;
    const margin = 8;
    const anchor = badgeTip.rect;
    const left = Math.max(
      margin,
      Math.min(anchor.left + anchor.width / 2 - width / 2, window.innerWidth - width - margin),
    );
    const above = anchor.top - height - 10;
    const top = Math.max(
      margin,
      Math.min(above >= margin ? above : anchor.bottom + 10, window.innerHeight - height - margin),
    );
    setTipPos({ left, top });
  }, [badgeTip]);

  const toggleMod = useCallback(
    (key) => {
      if (!item) return;
      const mod = (item.mods ?? []).find((entry) => modKey(entry) === key);
      if (isFracturedMod(mod)) {
        setEnabled((prev) => {
          if (prev[key] === FRACTURED_VARIANT) {
            return { ...prev, [key]: EXPLICIT_VARIANT };
          }
          if (prev[key] === EXPLICIT_VARIANT) {
            return { ...prev, [key]: false };
          }
          return { ...prev, [key]: FRACTURED_VARIANT };
        });
      } else {
        setEnabled((prev) => ({ ...prev, [key]: !prev[key] }));
      }
      setDirty(true);
    },
    [item],
  );

  const updateValue = useCallback((key, raw) => {
    setValues((prev) => ({ ...prev, [key]: raw }));
    setDirty(true);
  }, []);

  const updatePseudoValue = useCallback((key, raw) => {
    setPseudoOverrides((prev) => ({ ...prev, [key]: raw }));
    setDirty(true);
  }, []);

  const togglePseudo = useCallback((id) => {
    setPseudoEnabled((prev) => ({ ...prev, [id]: !prev[id] }));
    setDirty(true);
  }, []);

  const scaleValues = useCallback(
    (factor) => {
      setValues((prev) => {
        const next = { ...prev };
        for (const [key, raw] of Object.entries(next)) {
          if (raw === '' || raw === null) continue;
          const number = Number(raw);
          if (!Number.isFinite(number)) continue;
          next[key] = String(Math.round(number * factor));
        }
        return next;
      });
      setPseudoOverrides((prev) => {
        const next = { ...prev };
        for (const pseudo of pseudoMods) {
          const raw = next[pseudo.key] ?? String(pseudo.value);
          const number = Number(raw);
          if (!Number.isFinite(number)) continue;
          next[pseudo.key] = String(Math.round(number * factor));
        }
        return next;
      });
      setDirty(true);
    },
    [pseudoMods],
  );

  const toggleBase = useCallback(() => {
    setIncludeBase((prev) => {
      if (prev === BASE_VARIANT_BASE) return BASE_VARIANT_CLASS;
      if (prev === BASE_VARIANT_CLASS) return BASE_VARIANT_OFF;
      return BASE_VARIANT_BASE;
    });
    setDirty(true);
  }, []);

  const changeLeague = useCallback((event) => {
    const nextLeague = event.target.value;
    setLeague(nextLeague);
    writeStoredLeague(nextLeague);
    setDirty(true);
  }, []);

  const updateFilter = useCallback((patch) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  }, []);

  const toggleEquipment = useCallback((key) => {
    setEquipment((prev) => ({
      ...prev,
      [key]: { ...prev[key], enabled: !prev[key].enabled },
    }));
    setDirty(true);
  }, []);

  const updateEquipmentValue = useCallback((key, raw) => {
    setEquipment((prev) => ({
      ...prev,
      [key]: { ...prev[key], value: raw },
    }));
    setDirty(true);
  }, []);

  const selectedMods = useMemo(() => {
    const entries = selectedModEntries(item, enabled, foldedStatIds);
    for (const pseudo of pseudoMods) {
      if (!pseudoEnabled[pseudo.id]) continue;
      const raw = pseudoOverrides[pseudo.key] ?? String(pseudo.value);
      const number = Number(raw);
      entries.push({
        key: pseudo.key,
        statId: pseudo.id,
        pseudo: true,
        min: Number.isFinite(number) ? Math.floor(number) : 0,
      });
    }
    return entries;
  }, [enabled, foldedStatIds, item, pseudoEnabled, pseudoMods, pseudoOverrides]);
  const searchValues = useMemo(
    () => ({ ...values, ...pseudoOverrides }),
    [pseudoOverrides, values],
  );

  const handleSearch = useCallback(() => {
    if (!item) return;
    runSearch(item, selectedMods, searchValues, includeBase, { ...filters, equipment });
  }, [equipment, filters, includeBase, item, runSearch, searchValues, selectedMods]);

  const startResize = useCallback(async (event) => {
    event.preventDefault();
    const current = await window.wikiApi?.priceResize?.();
    resizeRef.current = {
      active: true,
      startY: event.clientY,
      startHeight: current?.height ?? window.screen.height,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }, []);

  const moveResize = useCallback(async (event) => {
    if (!resizeRef.current.active) return;
    const nextHeight = Math.round(
      resizeRef.current.startHeight + (event.clientY - resizeRef.current.startY),
    );
    await window.wikiApi?.priceResize?.(nextHeight);
  }, []);

  const endResize = useCallback((event) => {
    resizeRef.current.active = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }, []);

  const resetResize = useCallback(() => {
    window.wikiApi?.priceResize?.(Number.MAX_SAFE_INTEGER);
  }, []);

  const togglePinned = useCallback(async () => {
    const next = !pinned;
    try {
      const response = await window.wikiApi.priceSetPinned(next);
      if (response?.ok) setPinned(Boolean(response.pricePinned));
    } catch {
      // Keep the local state if the setting cannot be saved.
    }
  }, [pinned]);

  const openTrade = useCallback(async () => {
    if (!result?.searchId) return;
    try {
      const opened = await window.wikiApi.priceOpenTrade({
        league: result.league,
        searchId: result.searchId,
      });
      if (!opened) setError(t.openTradeError);
    } catch (err) {
      setError(err?.message ?? String(err));
    }
  }, [result, t]);

  const groupedMods = useMemo(() => {
    const groups = new Map(MOD_GROUPS.map((group) => [group.id, []]));
    for (const mod of item?.mods ?? []) groups.get(modGroup(mod)).push(mod);
    return MOD_GROUPS.filter((group) => groups.get(group.id).length).map((group) => ({
      ...group,
      mods: groups.get(group.id),
    }));
  }, [item]);
  const affixKeys = useMemo(
    () =>
      (item?.mods ?? [])
        .filter((mod) => mod.affix === 'prefix' || mod.affix === 'suffix')
        .map(modKey),
    [item],
  );
  const allAffixesChecked = affixKeys.length > 0 && affixKeys.every((key) => enabled[key]);
  const someAffixesChecked = affixKeys.some((key) => enabled[key]);

  useEffect(() => {
    if (affixAllRef.current) {
      affixAllRef.current.indeterminate = someAffixesChecked && !allAffixesChecked;
    }
  }, [allAffixesChecked, someAffixesChecked]);

  const toggleAllAffixes = useCallback(() => {
    setEnabled((prev) => {
      const next = { ...prev };
      const target = !affixKeys.every((key) => Boolean(prev[key]));
      for (const key of affixKeys) {
        const mod = (item?.mods ?? []).find((entry) => modKey(entry) === key);
        next[key] = isFracturedMod(mod) ? (target ? FRACTURED_VARIANT : false) : target;
      }
      return next;
    });
    setDirty(true);
  }, [affixKeys, item]);

  const isDefenceItem = useMemo(
    () => DEFENCE_KEYS.some((key) => item?.properties?.[key] != null),
    [item],
  );
  const equipmentRows = useMemo(
    () =>
      (isDefenceItem ? DEFENCE_EQUIPMENT_ROWS : WEAPON_EQUIPMENT_ROWS).filter((row) => {
        const value = item?.properties?.[row.valueKey];
        return value != null && Number.isFinite(Number(value));
      }),
    [isDefenceItem, item],
  );
  const totalMods = item?.mods?.length ?? 0;
  const isUnique = item?.rarityGroup === 'unique';
  const showSpirit =
    /sceptres?/i.test(String(item?.itemClass ?? '')) && item?.properties?.spirit != null;
  const primaryItemLabel =
    isUnique && item?.name ? item.name : item?.baseType || item?.name || 'Unknown item';
  const baseVariant =
    includeBase === BASE_VARIANT_CLASS
      ? BASE_VARIANT_CLASS
      : includeBase === BASE_VARIANT_BASE
        ? BASE_VARIANT_BASE
        : BASE_VARIANT_OFF;
  const baseLabel =
    baseVariant === BASE_VARIANT_CLASS ? item?.itemClass || primaryItemLabel : primaryItemLabel;
  const baseStateLabel =
    baseVariant === BASE_VARIANT_CLASS
      ? t.classState
      : baseVariant === BASE_VARIANT_BASE
        ? t.baseState
        : null;
  const baseTitle =
    baseVariant === BASE_VARIANT_CLASS
      ? t.includeClassTitle
      : baseVariant === BASE_VARIANT_BASE
        ? t.baseModeTitle
        : isUnique
          ? t.includeUniqueTitle
          : t.includeBaseTitle;
  const baseAria = `${
    baseVariant === BASE_VARIANT_CLASS
      ? t.searchByClassAria
      : isUnique
        ? t.searchByItemAria
        : t.searchByBaseAria
  } ${baseLabel}${
    baseStateLabel ? `. ${t.baseModeAria}: ${baseStateLabel}` : ''
  }`;
  const rarityClass = ['normal', 'magic', 'rare', 'unique'].includes(item?.rarityGroup)
    ? `rarity-${item.rarityGroup}`
    : 'rarity-normal';

  return (
    <div className="price-shell">
      <div className="price-header">
        <span className="price-title">{t.title}</span>
        <span className="price-shortcut">{hotkey}</span>
        <select
          className="price-league-select"
          value={league}
          onChange={changeLeague}
          disabled={!leagues.length}
          title={t.leagueTitle}
          aria-label={t.leagueAria}
        >
          {leagues.length ? (
            leagues.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))
          ) : (
            <option value="">{t.leaguePlaceholder}</option>
          )}
        </select>
        <button
          className={`price-pin ${pinned ? 'active' : ''}`}
          onClick={togglePinned}
          title={pinned ? t.unpinTitle : t.pinTitle}
        >
          {pinned ? t.pinned : t.pin}
        </button>
        <button
          className="price-close"
          onClick={() => window.wikiApi.priceHide()}
          title={t.hideTitle}
        >
          ×
        </button>
      </div>

      {!item && !error && (
        <div className="price-empty">
          {t.emptyIntro} <code>{hotkey}</code>.
          <br />
          {t.emptyPrices}
        </div>
      )}

      {error && <div className="price-error">{error}</div>}

      {item && (
        <>
          <div className="price-body">
          <div className={`price-item ${rarityClass}`}>
            <div className="price-item-main">
              <div className="price-item-name">
                <label
                  className={`price-base-filter base-${baseVariant ?? 'off'}`}
                  data-base-variant={baseVariant ?? 'off'}
                  title={baseTitle}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(includeBase)}
                    onChange={toggleBase}
                    aria-label={baseAria}
                  />
                  <span>{baseLabel}</span>
                </label>
              </div>
              <div className="price-item-sub">
                {item.name && item.name !== item.baseType && item.name !== primaryItemLabel ? (
                  <span>{item.name}</span>
                ) : null}
                <span>{item.rarity}</span>
                {item.ilvl ? <span>· i{item.ilvl}</span> : null}
                {item.twiceCorrupted ? (
                  <span className="price-corrupted-twice">· {t.twiceCorrupted}</span>
                ) : item.corrupted ? (
                  <span>· {t.corrupted}</span>
                ) : null}
                {item.unidentified ? <span>· {t.unidentified}</span> : null}
              </div>
            </div>
            {loading && <span className="price-loading">{t.loading}</span>}
          </div>

          <div className={`price-filter-menu ${filtersOpen ? 'is-open' : ''}`}>
            <button
              type="button"
              className="price-section-head price-section-toggle"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
            >
              <span className="price-section-chevron">▸</span>
              <span>{t.filtersMenu}</span>
              <small>{t.appliedOnSearch}</small>
            </button>
            {filtersOpen && (
              <div
                className={`price-control-grid ${equipmentRows.length ? 'has-equipment' : 'no-equipment'}`}
              >
                <div className="price-filters">
                  <div className="price-section-head">
                    <span>{t.itemFilters}</span>
                  </div>
                  <div className="price-filter-row">
                    <label className="price-filter">
                      <span>{t.ilvl}</span>
                      <input
                        className="price-filter-input"
                        type="number"
                        min="1"
                        value={filters.ilvl}
                        onChange={(event) => updateFilter({ ilvl: event.target.value })}
                        title={t.ilvlTitle}
                      />
                    </label>
                    <label className="price-filter">
                      <span>{t.lvlReq}</span>
                      <input
                        className="price-filter-input"
                        type="number"
                        min="1"
                        value={filters.lvlReq}
                        onChange={(event) => updateFilter({ lvlReq: event.target.value })}
                        title={t.lvlReqTitle}
                      />
                    </label>
                  </div>
                  <label className="price-filter">
                    <span>{t.rarity}</span>
                    <select
                      className={`price-filter-rarity rarity-${filters.rarity || 'any'}`}
                      value={filters.rarity}
                      onChange={(event) => updateFilter({ rarity: event.target.value })}
                    >
                      {RARITY_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value} style={{ color: option.color }}>
                          {rarityText[option.value]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="price-check-row">
                    <label
                      className="price-filter-check is-corrupted"
                      title={t.corruptedTitle}
                    >
                      <input
                        type="checkbox"
                        checked={filters.corrupted}
                        onChange={(event) => updateFilter({ corrupted: event.target.checked })}
                      />
                      <span>{t.corrupted}</span>
                    </label>
                    <label
                      className="price-filter-check is-corrupted"
                      title={t.twiceCorruptedTitle}
                    >
                      <input
                        type="checkbox"
                        checked={filters.twiceCorrupted}
                        onChange={(event) => updateFilter({ twiceCorrupted: event.target.checked })}
                      />
                      <span>{t.twiceCorrupted}</span>
                    </label>
                    {showSpirit && (
                      <span className="price-spirit-value" title={t.spiritTitle}>
                        <span>{t.spirit}</span>
                        <input
                          className="price-filter-input price-spirit-input"
                          type="number"
                          min="0"
                          step="1"
                          value={filters.spirit}
                          onChange={(event) => updateFilter({ spirit: event.target.value })}
                          aria-label={t.spiritTitle}
                        />
                      </span>
                    )}
                  </div>
                </div>

                {equipmentRows.length > 0 && (
                  <div className="price-equipment">
                    <div className="price-section-head">
                      <span>{isDefenceItem ? t.defenceFilters : t.equipmentFilters}</span>
                      <small>{t.equipmentHint}</small>
                    </div>
                    {equipmentRows.map((row) => (
                      <label className="price-equipment-row" key={row.key}>
                        <input
                          type="checkbox"
                          checked={equipment[row.key].enabled}
                          onChange={() => toggleEquipment(row.key)}
                          title={`${isDefenceItem ? t.defenceAddTitle : t.equipmentAddTitle}: ${t.equipment[row.key]}`}
                        />
                        <span className="price-equipment-label">{t.equipment[row.key]}</span>
                        <input
                          className="price-equipment-input"
                          type="number"
                          min="0"
                          step={row.step}
                          value={equipment[row.key].value}
                          onChange={(event) => updateEquipmentValue(row.key, event.target.value)}
                          title={t.equipmentValueTitle}
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="price-mods">
            <div className="price-section-head price-mods-head">
              <span>{t.modifiers}</span>
              <button
                className="price-mod-scale"
                onClick={() => scaleValues(0.9)}
                disabled={!item?.mods?.length}
                title={t.reduceValuesTitle}
              >
                {t.reduceValues}
              </button>
            </div>
            {totalMods ? (
              groupedMods.map((group) => (
                <div className="price-mod-group" key={group.id}>
                  <div className={`price-mod-group-title group-${group.id}`}>
                    {groupText[group.id]}
                  </div>
                  <div className="price-mod-list">
                    {group.id === 'explicit' && (
                      <label
                        className="price-mod price-affix-all"
                        title={t.allAffixesTitle}
                      >
                        <input
                          ref={affixAllRef}
                          className="price-mod-check"
                          type="checkbox"
                          checked={allAffixesChecked}
                          onChange={toggleAllAffixes}
                          disabled={!affixKeys.length}
                          aria-label={t.allAffixesAria}
                        />
                        <span className="price-affix-kind affix-all">P/S</span>
                        <span className="price-mod-text">{t.allAffixes}</span>
                      </label>
                    )}
                    {group.mods.map((mod, index) => {
                      const key = modKey(mod);
                      const folded = foldedModKeys.has(key);
                      const inputId = `price-mod-${group.id}-${index}`;
                      const state = enabled[key];
                      const fractured = isFracturedMod(mod);
                      const regularFracture = fractured && state === EXPLICIT_VARIANT;
                      const sourceLabel =
                        sourceText[regularFracture ? null : mod.source] ??
                        (mod.affix === 'prefix'
                          ? sourceText.prefix
                          : mod.affix === 'suffix'
                            ? sourceText.suffix
                            : sourceText.explicit);
                      const stateLabel = fractured
                        ? state === EXPLICIT_VARIANT
                          ? t.explicitState
                          : state === FRACTURED_VARIANT
                            ? t.fracturedState
                            : null
                        : null;
                      const tooltip = mod.modName
                        ? `${sourceLabel ? `${sourceLabel}: ` : ''}${mod.modName}${
                            mod.tier ? ` (T${mod.tier})` : ''
                          }${stateLabel ? ` · ${stateLabel}` : ''}${
                            folded ? ` · ${t.pseudoFolded}` : ''
                          }`
                        : folded
                          ? t.pseudoFolded
                          : undefined;
                      const variantClass = fractured
                        ? ` mod-variant-${state === EXPLICIT_VARIANT ? EXPLICIT_VARIANT : FRACTURED_VARIANT}${
                            state ? '' : ' mod-off'
                          }`
                        : '';
                      return (
                        <div
                          className={`price-mod mod-${mod.source ?? 'explicit'}${variantClass}${
                            folded ? ' is-folded' : ''
                          }`}
                          data-fractured-variant={fractured ? state || 'off' : undefined}
                          data-folded={folded || undefined}
                          title={tooltip}
                          key={key}
                        >
                          <input
                            id={inputId}
                            className="price-mod-check"
                            type="checkbox"
                            checked={Boolean(state)}
                            onChange={() => toggleMod(key)}
                            title={fractured ? t.fracturedModeTitle : undefined}
                            aria-label={`${t.includeModAria} ${mod.text}${
                              fractured && stateLabel
                                ? `. ${t.fracturedModeAria}: ${stateLabel}`
                                : ''
                            }`}
                          />
                          <span
                            className={`price-affix-kind ${affixBadgeKind(mod, state)}`}
                            onMouseEnter={(event) =>
                              setBadgeTip({
                                mod,
                                label: tooltip,
                                range: mod.rollRange,
                                rect: event.currentTarget.getBoundingClientRect(),
                              })
                            }
                            onMouseLeave={() => setBadgeTip(null)}
                          >
                            {affixBadge(mod, state)}
                          </span>
                          <label className="price-mod-text" htmlFor={inputId}>
                            {mod.text}
                          </label>
                          <input
                            className="price-mod-value"
                            type="number"
                            step="1"
                            value={values[key] ?? ''}
                            onChange={(event) => updateValue(key, event.target.value)}
                            onClick={(event) => event.stopPropagation()}
                            title={t.minValueTitle}
                            aria-label={`${t.minValueAria} ${mod.text}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            ) : (
              <div className="price-muted">{t.noModifiers}</div>
            )}
            {pseudoMods.length > 0 && (
              <div className="price-pseudo">
                <button
                  type="button"
                  className="price-section-head price-section-toggle price-pseudo-toggle"
                  onClick={() => setPseudoOpen((open) => !open)}
                  aria-expanded={pseudoOpen}
                >
                  <span className="price-section-chevron">▸</span>
                  <span className="price-pseudo-title">{t.pseudo}</span>
                  <small>{pseudoMods.length}</small>
                </button>
                {pseudoOpen && (
                  <div className="price-mod-list price-pseudo-list">
                    {pseudoMods.map((pseudo, index) => {
                      const checkId = `price-pseudo-${index}`;
                      const active = Boolean(pseudoEnabled[pseudo.id]);
                      const sourceTitle = `${t.pseudoSources}: ${pseudo.sources.join(' · ')}`;
                      return (
                        <div
                          className={`price-mod price-pseudo-mod${active ? '' : ' mod-off'}`}
                          data-pseudo={pseudo.id}
                          key={pseudo.id}
                          title={sourceTitle}
                        >
                          <input
                            id={checkId}
                            className="price-mod-check"
                            type="checkbox"
                            checked={active}
                            onChange={() => togglePseudo(pseudo.id)}
                            title={t.pseudoToggleTitle}
                            aria-label={`${t.pseudoAria} ${pseudo.label}`}
                          />
                          <span className="price-affix-kind pseudo">PSEUDO</span>
                          <label className="price-mod-text" htmlFor={checkId}>
                            {pseudo.label}
                          </label>
                          <input
                            id={`${checkId}-value`}
                            className="price-mod-value"
                            type="number"
                            step="1"
                            value={pseudoOverrides[pseudo.key] ?? String(pseudo.value)}
                            onChange={(event) => updatePseudoValue(pseudo.key, event.target.value)}
                            onClick={(event) => event.stopPropagation()}
                            title={t.minValueTitle}
                            aria-label={`${t.pseudoValueAria} ${pseudo.label}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="price-search-row">
            <button
              className={`price-search ${dirty ? 'dirty' : ''}`}
              onClick={handleSearch}
              disabled={!item || loading}
              title={t.searchTitle}
            >
              {loading ? t.searching : dirty ? t.searchDirty : t.search}
            </button>
          </div>

          <div className="price-listings">
            <div className="price-section-head">
              <span>{t.listings}</span>
              <div className="price-status-switch" role="group" aria-label={t.listingStatusAria}>
                {TRADE_STATUSES.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`price-status-option ${
                      filters.status === option.value ? 'active' : ''
                    }`}
                    onClick={() => updateFilter({ status: option.value })}
                    title={`${t.listingStatusTitle} ${statusText[option.value].toLowerCase()}`}
                  >
                    {statusText[option.value]}
                  </button>
                ))}
              </div>
              <button
                className="price-trade"
                onClick={openTrade}
                disabled={!result?.searchId}
                title={t.tradeTitle}
              >
                Trade ↗
              </button>
            </div>
            <div className="price-listing-list">
              {result?.listings?.length ? (
                result.listings.map((listing, index) => (
                  <div
                    className="price-listing"
                    key={listing.id || `${listing.seller}-${listing.amount}-${index}`}
                  >
                    <span className="price-listing-cost">
                      {formatPrice(listing.amount)} {listing.currency}
                    </span>
                    <span className="price-listing-name">
                      {listing.name || listing.baseType || t.listingItem}
                      {listing.ilvl ? ` · i${listing.ilvl}` : ''}
                    </span>
                    <span className="price-listing-seller">
                      {listing.seller}
                      {listing.online ? ' ●' : ''}
                      {formatListedAgo(listing.indexed, t)
                        ? ` · ${formatListedAgo(listing.indexed, t)}`
                        : ''}
                    </span>
                  </div>
                ))
              ) : (
                <div className="price-muted">
                  {loading ? t.loadingListings : t.noListings}
                </div>
              )}
            </div>
          </div>

          </div>

          <div className="price-footnote">{t.footnote}</div>
        </>
      )}

      <div
        className="price-resize-handle"
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={resetResize}
        title={t.resizeTitle}
      />

      {badgeTip &&
        createPortal(
          <div
            ref={tipRef}
            className="price-badge-tooltip"
            style={{
              left: tipPos?.left ?? 0,
              top: tipPos?.top ?? 0,
              visibility: tipPos ? 'visible' : 'hidden',
            }}
          >
            {badgeTip.label && (
              <div className="price-badge-tooltip-title">{badgeTip.label}</div>
            )}
            {badgeTip.range && (
              <div className="price-badge-tooltip-range">
                {t.rollRangeTitle}: ({badgeTip.range})
              </div>
            )}
            {badgeTip.mod?.tags?.length > 0 && (
              <div className="price-badge-tooltip-tags">
                {badgeTip.mod.tags.map((tag, index) => (
                  <span
                    className="price-badge-tag"
                    style={tagStyle(tag)}
                    key={`${tag}-${index}`}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
            {badgeTip.mod?.qualityBoost != null && (
              <div className="price-badge-tooltip-note">
                {t.qualityPrefix}{badgeTip.mod.qualityBoost}% → {badgeTip.mod.min}
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<PriceApp />);
