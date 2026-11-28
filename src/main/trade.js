'use strict';

const { app, BrowserWindow, session } = require('electron');
const { statTemplateToRegExp } = require('./pricecheck');

const TRADE_ORIGIN = 'https://www.pathofexile.com';
const TRADE_PREFIX = '/api/trade2/';
const TRADE_PAGE_URL = `${TRADE_ORIGIN}/trade2/search/poe2`;
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36';

const LEAGUES_CACHE_MS = 5 * 60 * 1000;
const STATS_CACHE_MS = 60 * 60 * 1000;
const ITEMS_CACHE_MS = 60 * 60 * 1000;
const MIN_REQUEST_GAP_MS = 1200;
const REQUEST_TIMEOUT_MS = 30000;
const MAX_LISTINGS = 10;

// IDs from /api/trade2/data/filters -> type_filters -> category.
// Trade uses nested category ids, so "Amulets" maps to accessory.amulet
// rather than the broader accessory group.
const ITEM_CLASS_CATEGORY_RULES = [
  [/^amulets?$/i, 'accessory.amulet'],
  [/^rings?$/i, 'accessory.ring'],
  [/^belts?$/i, 'accessory.belt'],
  [/^accessor(?:y|ies)$/i, 'accessory'],
  [/^unarmed$/i, 'weapon.unarmed'],
  [/^claws?$/i, 'weapon.claw'],
  [/^daggers?$/i, 'weapon.dagger'],
  [/^(?:one[- ]hand(?:ed)? )?swords?$/i, 'weapon.onesword'],
  [/^(?:two[- ]hand(?:ed)? )?swords?$/i, 'weapon.twosword'],
  [/^(?:one[- ]hand(?:ed)? )?axes?$/i, 'weapon.oneaxe'],
  [/^(?:two[- ]hand(?:ed)? )?axes?$/i, 'weapon.twoaxe'],
  [/^(?:one[- ]hand(?:ed)? )?maces?$/i, 'weapon.onemace'],
  [/^(?:two[- ]hand(?:ed)? )?maces?$/i, 'weapon.twomace'],
  [/^spears?$/i, 'weapon.spear'],
  [/^flails?$/i, 'weapon.flail'],
  [/^(?:quarterstaffs?|warstaffs?)$/i, 'weapon.warstaff'],
  [/^talismans?$/i, 'weapon.talisman'],
  [/^bows?$/i, 'weapon.bow'],
  [/^crossbows?$/i, 'weapon.crossbow'],
  [/^wands?$/i, 'weapon.wand'],
  [/^scept(?:re|er)s?$/i, 'weapon.sceptre'],
  [/^(?:staves|staffs?)$/i, 'weapon.staff'],
  [/^fishing rods?$/i, 'weapon.rod'],
  [/^weapons?$/i, 'weapon'],
  [/^helmets?$/i, 'armour.helmet'],
  [/^body armou?rs?$/i, 'armour.chest'],
  [/^gloves?$/i, 'armour.gloves'],
  [/^boots?$/i, 'armour.boots'],
  [/^quivers?$/i, 'armour.quiver'],
  [/^shields?$/i, 'armour.shield'],
  [/^focus(?:es)?$/i, 'armour.focus'],
  [/^bucklers?$/i, 'armour.buckler'],
  [/^armou?rs?$/i, 'armour'],
  [/^skill gems?$/i, 'gem.activegem'],
  [/^support gems?$/i, 'gem.supportgem'],
  [/^meta gems?$/i, 'gem.metagem'],
  [/^gems?$/i, 'gem'],
  [/^abyss jewels?$|^jewels?$/i, 'jewel'],
  [/^life flasks?$/i, 'flask.life'],
  [/^mana flasks?$/i, 'flask.mana'],
  [/^charms?$/i, 'flask.charm'],
  [/^flasks?$/i, 'flask'],
  [/^waystones?$/i, 'map.waystone'],
  [/^tablets?$/i, 'map.tablet'],
  [/^map fragments?$/i, 'map.fragment'],
  [/^logbooks?$/i, 'map.logbook'],
  [/^breachstones?$/i, 'map.breachstone'],
  [/^barya$/i, 'map.barya'],
  [/^pinnacle keys?$/i, 'map.bosskey'],
  [/^ultimatum keys?$/i, 'map.ultimatum'],
  [/^maps?$/i, 'map'],
  [/^divination cards?$/i, 'card'],
  [/^relics?$/i, 'sanctum.relic'],
  [/^omens?$/i, 'currency.omen'],
  [/^runes?$/i, 'currency.rune'],
  [/^soul cores?$/i, 'currency.soulcore'],
  [/^idols?$/i, 'currency.idol'],
  [/^augments?$/i, 'currency.socketable'],
  [/^currency$/i, 'currency'],
  // Broad fallbacks for unexpected class wording.
  [/(amulet|ring|belt|accessor)/i, 'accessory'],
  [/(bow|crossbow|dagger|axe|mace|sword|sceptre|staff|stave|wand|spear|flail|weapon|talisman)/i, 'weapon'],
  [/(armour|armor|helmet|glove|boot|shield|focus|buckler|quiver)/i, 'armour'],
  [/gem/i, 'gem'],
  [/jewel/i, 'jewel'],
  [/flask/i, 'flask'],
  [/map|waystone|tablet/i, 'map'],
  [/card/i, 'card'],
  [/relic/i, 'sanctum.relic'],
  [/omen|rune|soul core|idol|augment|currency/i, 'currency'],
];

function tradeCategoryForItemClass(itemClass) {
  const value = String(itemClass ?? '').toLowerCase();
  if (!value) return null;
  for (const [pattern, category] of ITEM_CLASS_CATEGORY_RULES) {
    if (pattern.test(value)) return category;
  }
  return null;
}

const cache = new Map();
let lastRequestAt = 0;
let statIndexPromise = null;
let itemTypesPromise = null;
let tradeSessionReady = false;
let tradeSessionPromise = null;
let warmupWindow = null;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// The official API is behind Cloudflare. A real Chromium session that has
// loaded the trade page passes the browser check; plain node fetch gets 403.
function resetTradeSession() {
  if (warmupWindow && !warmupWindow.isDestroyed()) warmupWindow.destroy();
  warmupWindow = null;
  tradeSessionReady = false;
  tradeSessionPromise = null;
}

async function doWarmupTradeSession() {
  if (!app?.isReady?.()) await app.whenReady();

  const ses = session.defaultSession;
  ses.setUserAgent(BROWSER_UA, 'en-US');

  if (!warmupWindow || warmupWindow.isDestroyed()) {
    warmupWindow = new BrowserWindow({
      width: 1024,
      height: 768,
      show: false,
      skipTaskbar: true,
      focusable: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    });
    // Do not await: Cloudflare redirects can reject the navigation promise.
    warmupWindow.loadURL(TRADE_PAGE_URL);
  }

  // Give the challenge time to resolve before using session.fetch.
  await delay(10000);
  tradeSessionReady = true;
}

function warmupTradeSession() {
  if (tradeSessionReady) return Promise.resolve();
  if (tradeSessionPromise) return tradeSessionPromise;

  tradeSessionPromise = doWarmupTradeSession().catch((error) => {
    tradeSessionPromise = null;
    throw error;
  });
  return tradeSessionPromise;
}

function isTradeUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.origin === TRADE_ORIGIN && parsed.pathname.startsWith(TRADE_PREFIX);
  } catch {
    return false;
  }
}

async function throttle() {
  const now = Date.now();
  const wait = Math.max(0, MIN_REQUEST_GAP_MS - (now - lastRequestAt));
  if (wait) await delay(wait);
  lastRequestAt = Date.now();
}

async function requestJson(url, options = {}) {
  if (!isTradeUrl(url)) throw new Error('Blocked trade API host.');

  await warmupTradeSession();
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await throttle();
    try {
      const response = await session.defaultSession.fetch(url, {
        method: options.method ?? 'GET',
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'application/json',
          'Accept-Language': 'en-US,en;q=0.9',
          Origin: TRADE_ORIGIN,
          Referer: TRADE_PAGE_URL,
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (response.status === 429 && attempt === 0) {
        const retryAfter = Number(response.headers.get('retry-after'));
        await delay(
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000,
        );
        continue;
      }
      if (response.status === 403 && attempt === 0) {
        // The Cloudflare check can expire; reload the trade page once and retry.
        resetTradeSession();
        await warmupTradeSession();
        continue;
      }
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 240);
        throw new Error(`Trade API returned HTTP ${response.status}: ${detail}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt === 0 && !(error instanceof TypeError)) continue;
      break;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Trade API request failed.');
}

async function cachedJson(key, url, maxAge) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.fetchedAt < maxAge) return hit.data;
  const data = await requestJson(url);
  cache.set(key, { data, fetchedAt: Date.now() });
  return data;
}

async function getTradeLeagues() {
  const data = await cachedJson('leagues', `${TRADE_ORIGIN}${TRADE_PREFIX}data/leagues`, LEAGUES_CACHE_MS);
  const result = Array.isArray(data.result) ? data.result : [];
  const current = result.find(
    (league) => !/^(HC|Hardcore|Hardcore SSF|SSF Hardcore)/i.test(league.id ?? league.text ?? ''),
  );
  const league = current?.id ?? current?.text ?? result[0]?.id ?? result[0]?.text ?? null;

  if (!league) return { ok: false, error: 'The trade API returned no leagues.', leagues: result };
  return { ok: true, league, leagues: result };
}

async function getStatIndex() {
  if (!statIndexPromise) {
    statIndexPromise = cachedJson('stats', `${TRADE_ORIGIN}${TRADE_PREFIX}data/stats`, STATS_CACHE_MS)
      .then((data) => {
        const groups = Array.isArray(data.result) ? data.result : [];
        const index = [];
        for (const group of groups) {
          for (const entry of Array.isArray(group.entries) ? group.entries : []) {
            if (typeof entry?.text !== 'string' || !entry.id) continue;
            index.push({
              id: entry.id,
              text: entry.text,
              type: group.id ?? null,
              regex: statTemplateToRegExp(entry.text),
            });
          }
        }
        return index;
      })
      .catch((error) => {
        statIndexPromise = null;
        throw error;
      });
  }
  return statIndexPromise;
}

async function getItemTypes() {
  if (!itemTypesPromise) {
    itemTypesPromise = cachedJson('items', `${TRADE_ORIGIN}${TRADE_PREFIX}data/items`, ITEMS_CACHE_MS)
      .then((data) => {
        const groups = Array.isArray(data.result) ? data.result : [];
        const types = new Set();
        for (const group of groups) {
          for (const entry of Array.isArray(group.entries) ? group.entries : []) {
            if (typeof entry?.type === 'string' && entry.type) types.add(entry.type);
          }
        }
        return types;
      })
      .catch((error) => {
        itemTypesPromise = null;
        throw error;
      });
  }
  return itemTypesPromise;
}

// Trade 2 uses short slugs for the defensive equipment filters.
const DEFENCE_TRADE_KEYS = {
  armour: 'ar',
  evasion: 'ev',
  energyShield: 'es',
  ward: 'ward',
  // Trade 2 has no separate Runic Ward filter; both use the ward slug.
  runicWard: 'ward',
};

function normalizeEquipmentFilterValue(key, value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  if (key === 'aps') return Math.floor(number * 100) / 100;
  if (key === 'crit') return Math.floor(number * 10) / 10;
  return Math.floor(number);
}

function buildTradeQuery(
  item,
  enabledIds,
  validTypes = null,
  valueOverrides = null,
  includeBaseType = true,
  filters = null,
) {
  const selected = new Map();
  const selectedPseudoStats = [];
  for (const entry of Array.isArray(enabledIds) ? enabledIds : []) {
    if (
      entry &&
      typeof entry === 'object' &&
      entry.pseudo === true &&
      typeof entry.statId === 'string'
    ) {
      selectedPseudoStats.push(entry);
    } else if (typeof entry === 'string') {
      selected.set(entry, { variant: null, exclude: new Set() });
    } else if (entry && typeof entry === 'object' && entry.key) {
      selected.set(entry.key, {
        variant: entry.variant ?? null,
        exclude: new Set(Array.isArray(entry.excludeStatIds) ? entry.excludeStatIds : []),
      });
    }
  }
  const overrides = valueOverrides && typeof valueOverrides === 'object' ? valueOverrides : null;
  const stats = [];
  const seenStatIds = new Set();

  for (const mod of item?.mods ?? []) {
    const key = mod.key ?? mod.id;
    const selection = selected.get(key);
    if (!selection || mod.kind === 'duplicate') continue;
    const { variant, exclude } = selection;

    const modStats =
      Array.isArray(mod.stats) && mod.stats.length
        ? mod.stats
        : [{ id: mod.statId ?? mod.id, min: mod.min }];

    modStats.forEach((stat, index) => {
      let statId = stat.id ?? stat.statId;
      const originalStatId = statId;
      // A fractured modifier can be searched as a regular affix. Trade keeps
      // both stat ids under the same numeric suffix.
      if (variant === 'explicit' && typeof statId === 'string') {
        statId = statId.replace(/^fractured\./, 'explicit.');
      }
      if (!statId || seenStatIds.has(statId) || exclude.has(originalStatId)) return;
      seenStatIds.add(statId);

      const overrideKey = index === 0 ? key : `${key}:${index}`;
      const override = overrides ? overrides[overrideKey] : undefined;
      const rawMin = override === undefined || override === null || override === '' ? stat.min : override;
      const parsed = Number(rawMin);
      // Negative modifiers are valid in PoE 2, so do not clamp the minimum to 1.
      const min = Number.isFinite(parsed) ? Math.floor(parsed) : 1;
      stats.push({
        id: statId,
        value: { min },
      });
    });
  }

  // Pseudo stats are already aggregated by the renderer from the item's
  // resistance and life modifiers (including implicits), so they are appended
  // as-is. Their contributor stats are excluded per stat in selectedModEntries
  // so a multi-stat modifier keeps its unrelated rolls in the query.
  for (const pseudo of selectedPseudoStats) {
    if (!pseudo.statId || seenStatIds.has(pseudo.statId)) continue;
    const override = overrides ? overrides[pseudo.key] : undefined;
    const rawMin = override === undefined || override === null || override === '' ? pseudo.min : override;
    const parsed = Number(rawMin);
    const min = Number.isFinite(parsed) ? Math.floor(parsed) : 0;
    seenStatIds.add(pseudo.statId);
    stats.push({ id: pseudo.statId, value: { min } });
  }

  const selectedFilters = filters && typeof filters === 'object' ? filters : {};
  const status = String(selectedFilters.status ?? 'securable').toLowerCase();
  const query = {
    status: {
      option: ['securable', 'online', 'any'].includes(status) ? status : 'securable',
    },
    filters: {},
  };
  if (stats.length) query.stats = [{ type: 'and', filters: stats }];

  const typeFilters = {};
  const miscFilters = {};
  const selectedRarity = String(selectedFilters.rarity ?? '').toLowerCase();
  if (['normal', 'magic', 'rare', 'unique'].includes(selectedRarity)) {
    typeFilters.rarity = { option: selectedRarity };
  }
  const rawIlvl = String(selectedFilters.ilvl ?? '').trim();
  const ilvl = Number(rawIlvl);
  if (rawIlvl && Number.isFinite(ilvl) && ilvl > 0) {
    typeFilters.ilvl = { min: Math.floor(ilvl) };
  }
  if (selectedFilters.corrupted === true || selectedFilters.corrupted === 'true') {
    miscFilters.corrupted = { option: 'true' };
  }
  if (selectedFilters.twiceCorrupted === true || selectedFilters.twiceCorrupted === 'true') {
    miscFilters.twice_corrupted = { option: 'true' };
  }

  const reqFilters = {};
  const rawRequiredLevel = String(selectedFilters.lvlReq ?? '').trim();
  const requiredLevel = Number(rawRequiredLevel);
  if (rawRequiredLevel && Number.isFinite(requiredLevel) && requiredLevel > 0) {
    reqFilters.lvl = { min: Math.floor(requiredLevel) };
  }

  const selectedEquipment =
    selectedFilters.equipment && typeof selectedFilters.equipment === 'object'
      ? selectedFilters.equipment
      : {};
  const properties = item?.properties ?? {};
  const equipmentValues = {
    dps: properties.totalDps,
    pdps: properties.physicalDps,
    edps: properties.elementalDps,
    crit: properties.critChance,
    aps: properties.attacksPerSecond,
    armour: properties.armour,
    evasion: properties.evasion,
    energyShield: properties.energyShield,
    ward: properties.ward,
    runicWard: properties.runicWard,
  };
  const equipmentFilters = {};
  for (const [key, fallbackValue] of Object.entries(equipmentValues)) {
    const selected = selectedEquipment[key];
    const enabled = selected === true || (selected && typeof selected === 'object' && selected.enabled === true);
    if (!enabled) continue;
    const rawValue = selected && typeof selected === 'object' ? selected.value : fallbackValue;
    const min = normalizeEquipmentFilterValue(key, rawValue);
    if (min != null) {
      const tradeKey = DEFENCE_TRADE_KEYS[key] ?? key;
      const previous = equipmentFilters[tradeKey];
      equipmentFilters[tradeKey] = previous
        ? { min: Math.max(previous.min, min) }
        : { min };
    }
  }
  // Sceptre Spirit is shown in Item Filters and applied automatically.
  // Wands never get this filter, even if a Spirit line is present.
  const isSceptre = /sceptres?/i.test(String(item?.itemClass ?? ''));
  if (isSceptre) {
    const rawSpirit = String(selectedFilters.spirit ?? '').trim();
    const spiritValue = rawSpirit !== '' ? rawSpirit : properties.spirit;
    const spirit = normalizeEquipmentFilterValue('spirit', spiritValue);
    if (spirit != null) equipmentFilters.spirit = { min: spirit };
  }

  if (Object.keys(equipmentFilters).length) {
    query.filters.equipment_filters = { disabled: false, filters: equipmentFilters };
  }

  if (includeBaseType === 'class') {
    const category = tradeCategoryForItemClass(item?.itemClass);
    if (category) typeFilters.category = { option: category };
  }

  if (Object.keys(typeFilters).length) query.filters.type_filters = { filters: typeFilters };
  if (Object.keys(reqFilters).length) query.filters.req_filters = { filters: reqFilters };
  if (Object.keys(miscFilters).length) query.filters.misc_filters = { filters: miscFilters };

  const rarity = String(item?.rarityGroup ?? item?.rarity ?? '').toLowerCase();
  if (rarity === 'unique' && item?.name) query.name = item.name;

  const type = item?.baseType || item?.name;
  if (
    type &&
    (includeBaseType === true || includeBaseType === 'base') &&
    (!validTypes || validTypes.has(type))
  ) {
    query.type = type;
  }

  return { query, sort: { price: 'asc' } };
}

function normalizeListing(entry) {
  const price = entry?.listing?.price ?? {};
  const amount = Number(price.amount);
  return {
    id: entry?.item?.id ?? entry?.id ?? '',
    name: entry?.item?.name ?? '',
    baseType: entry?.item?.baseType ?? entry?.item?.typeLine ?? '',
    ilvl: entry?.item?.ilvl ?? null,
    corrupted: Boolean(entry?.item?.corrupted),
    seller: entry?.listing?.account?.name ?? '',
    online: entry?.listing?.account?.online === true,
    amount: Number.isFinite(amount) ? amount : null,
    currency: price.currency ?? '',
    indexed: entry?.listing?.indexed ?? '',
  };
}

function buildTradeUrl(league, searchId) {
  const safeLeague = encodeURIComponent(String(league ?? '').trim());
  const safeId = encodeURIComponent(String(searchId ?? '').trim());
  return `${TRADE_ORIGIN}/trade2/search/poe2/${safeLeague}/${safeId}`;
}

async function searchItem(item, enabledIds, valueOverrides, includeBaseType, filters, requestedLeague = null) {
  const { ok, league: defaultLeague, leagues, error } = await getTradeLeagues();
  if (!ok) throw new Error(error ?? 'Could not load the trade league list.');

  const availableLeagues = new Set(
    (leagues ?? []).map((entry) => String(entry?.id ?? entry?.text ?? '').trim()).filter(Boolean),
  );
  const wantedLeague = String(requestedLeague ?? '').trim();
  const league = availableLeagues.has(wantedLeague) ? wantedLeague : defaultLeague;

  let validTypes = null;
  try {
    validTypes = await getItemTypes();
  } catch {
    // Without the dictionary the type filter is simply omitted.
  }

  const body = buildTradeQuery(
    item,
    enabledIds,
    validTypes,
    valueOverrides,
    includeBaseType,
    filters,
  );
  const searchUrl = `${TRADE_ORIGIN}${TRADE_PREFIX}search/${encodeURIComponent(league)}`;
  const search = await requestJson(searchUrl, { method: 'POST', body });
  const searchId = typeof search?.id === 'string' ? search.id : '';

  const ids = Array.isArray(search?.result) ? search.result.slice(0, MAX_LISTINGS) : [];
  const listings = [];
  if (ids.length && searchId) {
    const fetchUrl = `${TRADE_ORIGIN}${TRADE_PREFIX}fetch/${ids.join(',')}?query=${encodeURIComponent(searchId)}`;
    const fetched = await requestJson(fetchUrl);
    const rows = Array.isArray(fetched?.result) ? fetched.result : [];
    listings.push(...rows.map(normalizeListing));
  }

  return {
    league,
    searchId,
    total: Number(search?.total) || 0,
    listings,
    query: body.query,
    tradeUrl: searchId ? buildTradeUrl(league, searchId) : null,
  };
}

module.exports = {
  buildTradeQuery,
  buildTradeUrl,
  warmupTradeSession,
  getTradeLeagues,
  getStatIndex,
  getItemTypes,
  searchItem,
};
