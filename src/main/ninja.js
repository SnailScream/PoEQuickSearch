'use strict';

const BASE_URL = 'https://poe.ninja';
const IMAGE_BASE_URL = 'https://web.poecdn.com';
const ASSET_BASE_URL = 'https://assets.poe.ninja';
const USER_AGENT = 'PoEQuickSearch/0.1.1 (desktop overlay; contact: local-user)';
const LEAGUES_CACHE_MS = 60 * 1000;
const OVERVIEW_CACHE_MS = 5 * 60 * 1000;
const NAMES_CACHE_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 12000;

const EXCHANGE_CATEGORY_IDS = {
  poe1: new Set([
    'Currency',
    'Fragment',
    'Runegraft',
    'AllflameEmber',
    'Tattoo',
    'Omen',
    'Ducat',
    'EnshroudingCrystal',
    'DivinationCard',
    'Artifact',
    'Oil',
    'DeliriumOrb',
    'Astrolabe',
    'Thread',
    'Fossil',
    'Resonator',
    'Essence',
  ]),
  poe2: new Set([
    'Currency',
    'Fragments',
    'Abyss',
    'UncutGems',
    'LineageSupportGems',
    'Essences',
    'SoulCores',
    'Idols',
    'Runes',
    'Ritual',
    'Expedition',
    'Delirium',
    'Breach',
    'Verisium',
  ]),
};

const STASH_CATEGORY_IDS = {
  poe1: new Set([
    'Wombgift',
    'Corpse',
    'Viscera',
    'UniqueWeapon',
    'UniqueArmour',
    'UniqueAccessory',
    'UniqueFlask',
    'UniqueJewel',
    'ForbiddenJewel',
    'ShrineBelt',
    'UniqueTincture',
    'UniqueRelic',
    'SkillGem',
    'ImbuedGem',
    'ClusterJewel',
    'Map',
    'BlightedMap',
    'BlightRavagedMap',
    'UniqueMap',
    'ValdoMap',
    'Invitation',
    'IncursionTemple',
    'ScryingOrb',
    'BaseType',
    'Flask',
    'Beast',
  ]),
  poe2: new Set([
    'UniqueWeapons',
    'UniqueArmours',
    'UniqueAccessories',
    'UniqueFlasks',
    'UniqueCharms',
    'UniqueJewels',
    'UniqueSanctumRelics',
    'UniqueTablets',
    'PrecursorTablets',
  ]),
};

const CATEGORY_KIND = {
  ...Object.fromEntries([...EXCHANGE_CATEGORY_IDS.poe1, ...EXCHANGE_CATEGORY_IDS.poe2].map((id) => [id, 'exchange'])),
  ...Object.fromEntries([...STASH_CATEGORY_IDS.poe1, ...STASH_CATEGORY_IDS.poe2].map((id) => [id, 'stash'])),
};

const GAMES = {
  poe1: {
    leaguesPath: '/poe1/api/economy/leagues',
    exchangePath: '/poe1/api/economy/exchange/current/overview',
    stashPath: '/poe1/api/economy/stash/current/item/overview',
    categoryPageSlug: 'currency',
  },
  poe2: {
    leaguesPath: '/poe2/api/economy/leagues',
    exchangePath: '/poe2/api/economy/exchange/current/overview',
    stashPath: '/poe2/api/economy/stash/current/item/overview',
    categoryPageSlug: 'currency',
  },
};

const CURRENCY_NAMES = {
  divine: 'Divine Orb',
  chaos: 'Chaos Orb',
  exalted: 'Exalted Orb',
  alch: 'Orb of Alchemy',
  regal: 'Regal Orb',
  vaal: 'Vaal Orb',
};
const RU_NAMES = {
  poe1: require('./assets/ninja-ru-poe1.json'),
  poe2: require('./assets/ninja-ru-poe2.json'),
};
const CACHE = new Map();
const NAMES_REFRESH = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      try {
        results[index] = { status: 'fulfilled', value: await mapper(items[index], index) };
      } catch (error) {
        results[index] = { status: 'rejected', reason: error };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

function normalizeGame(raw) {
  return raw === 'poe1' || raw === 'poe2' ? raw : '';
}

function iconUrl(image) {
  if (typeof image !== 'string' || !image) return '';
  if (/^https?:\/\//i.test(image)) return image;
  return `${IMAGE_BASE_URL}${image.startsWith('/') ? '' : '/'}${image}`;
}

function cleanRuName(value) {
  if (typeof value !== 'string') return '';
  const simple = value.match(/^<if:gen>\{([^{}]*)\}<else>\{([^{}]*)\}$/);
  if (simple) return simple[2];
  if (value.includes('<if:') || value.includes('<elif:')) return '';
  return value;
}

function ruName(game, name) {
  if (typeof name !== 'string' || !name) return '';
  return cleanRuName(RU_NAMES[game]?.[name]);
}

function cmpVersion(a, b) {
  const pa = String(a).split(/[.-]/).map((value) => Number(value) || 0);
  const pb = String(b).split(/[.-]/).map((value) => Number(value) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

function toAbsoluteUrl(url) {
  if (typeof url !== 'string' || !url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return `${BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

async function fetchText(url, { accept = 'text/html,application/javascript,*/*' } = {}) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(toAbsoluteUrl(url), {
        headers: { 'User-Agent': USER_AGENT, Accept: accept },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        if (attempt === 0 && (response.status === 429 || response.status >= 500)) {
          await sleep(350);
          continue;
        }
        throw new Error(`poe.ninja вернул HTTP ${response.status}`);
      }
      return await response.text();
    } catch (error) {
      lastError = error;
      const message = String(error?.message ?? error);
      if (attempt === 0 && /timeout|network|fetch failed|socket|HTTP 5|HTTP 429/i.test(message)) {
        await sleep(350);
        continue;
      }
      break;
    }
  }
  throw lastError ?? new Error('Не удалось получить данные poe.ninja');
}

async function findDoalChunk(html) {
  const comps = [...new Set([...String(html).matchAll(/component-url="([^"]+)"/g)].map((m) => m[1]))];
  const seen = new Set();
  let frontier = comps.map((url) => toAbsoluteUrl(url));
  for (let depth = 0; depth < 3 && frontier.length; depth += 1) {
    const next = [];
    for (let i = 0; i < frontier.length; i += 6) {
      const batch = frontier.slice(i, i + 6);
      const results = await Promise.allSettled(
        batch.map(async (url) => {
          const file = url.startsWith(`${ASSET_BASE_URL}/_astro/`)
            ? url.slice(`${ASSET_BASE_URL}/_astro/`.length)
            : url;
          if (seen.has(file)) return null;
          seen.add(file);
          const text = await fetchText(url);
          const direct = text.match(/from"\.\/(a\.[^"]*DoALGbox[^"]*)"/);
          if (direct) return direct[1];
          if (/DoALGbox/.test(text)) {
            const any = text.match(/(a\.[A-Za-z0-9_-]*DoALGbox[A-Za-z0-9_-]*\.mjs)/);
            return any ? any[1] : 'a.DoALGbox.mjs';
          }
          for (const m of text.matchAll(/from"\.\/(a\.[^"]+\.mjs)"/g)) {
            next.push(`${ASSET_BASE_URL}/_astro/${m[1]}`);
          }
          return null;
        }),
      );
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value) return result.value;
      }
    }
    frontier = [...new Set(next)].filter((url) => {
      const file = url.startsWith(`${ASSET_BASE_URL}/_astro/`)
        ? url.slice(`${ASSET_BASE_URL}/_astro/`.length)
        : url;
      return !seen.has(file);
    });
  }
  return null;
}

function parseRuHashes(dobText, game) {
  const pattern = new RegExp(
    `"/src/generated/${game}/game-data/([^/]+)/names/ru\\.ts":([A-Za-z0-9$_]+)`,
    'g',
  );
  const entries = [...String(dobText).matchAll(pattern)].map((match) => ({
    version: match[1],
    varName: match[2],
  }));
  if (entries.length === 0) return null;
  entries.sort((left, right) => cmpVersion(right.version, left.version));
  const selected = entries[0];
  const escaped = selected.varName.replace(/[$]/g, '\\$');
  const blockRe = new RegExp(`(?:^|[,;{}\\s])${escaped}=\\{([^}]*uniques\\s*:[^}]*)\\}`);
  const block = String(dobText).match(blockRe);
  if (!block) return null;
  const hashes = Object.fromEntries(
    [...block[1].matchAll(/(?:"([^"]+)"|([A-Za-z_$][\w$-]*))\s*:\s*[`"']?([A-Za-z0-9_-]+)[`"']?/g)].map(
      (match) => [match[1] || match[2], match[3]],
    ),
  );
  return { version: selected.version, hashes };
}

function leagueSlug(league) {
  return String(league ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

async function refreshRuNames(game, league, force = false) {
  const slug = leagueSlug(league);
  const key = `${game}:${slug}`;
  const cached = NAMES_REFRESH.get(key);
  const fresh = !force && cached && Date.now() - cached.fetchedAt < NAMES_CACHE_MS;
  if (fresh) return;
  if (cached?.promise) return cached.promise;

  const promise = (async () => {
    if (!slug) return;
    const categorySlug = GAMES[game].categoryPageSlug;
    const html = await fetchText(`${BASE_URL}/${game}/economy/${slug}/${categorySlug}`, 'text/html');
    const dep = await findDoalChunk(html);
    if (!dep) return;
    const dobText = await fetchText(`${ASSET_BASE_URL}/_astro/${dep}`);
    const parsed = parseRuHashes(dobText, game);
    if (!parsed) return;
    const merged = { ...(RU_NAMES[game] ?? {}) };
    for (const key of ['uniques', 'bases-equipment', 'bases-other']) {
      const hash = parsed.hashes[key];
      if (!hash) continue;
      const json = await fetchText(`${ASSET_BASE_URL}/d/${hash}.json`, 'application/json');
      let data;
      try {
        data = JSON.parse(json);
      } catch {
        continue;
      }
      for (const group of Object.values(data ?? {})) {
        if (!group || typeof group !== 'object') continue;
        for (const [en, ru] of Object.entries(group)) {
          const value = Array.isArray(ru) ? ru[0] : ru;
          if (typeof en === 'string' && en.trim() && typeof value === 'string' && value.trim()) {
            merged[en] = value;
          }
        }
      }
    }
    RU_NAMES[game] = merged;
    NAMES_REFRESH.set(key, { fetchedAt: Date.now(), version: parsed.version });
  })()
    .catch(() => undefined)
    .finally(() => {
      const current = NAMES_REFRESH.get(key);
      if (current?.promise === promise) {
        NAMES_REFRESH.set(key, {
          fetchedAt: current.fetchedAt ?? Date.now(),
          version: current.version,
        });
      }
    });

  NAMES_REFRESH.set(key, { ...(cached ?? {}), promise });
  return promise;
}

async function getJson(path, cached) {
  const headers = { 'User-Agent': USER_AGENT, Accept: 'application/json' };
  if (cached?.etag) headers['If-None-Match'] = cached.etag;

  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(toAbsoluteUrl(path), {
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

      if (response.status === 304 && cached?.data) {
        return { data: cached.data, etag: cached.etag ?? '', notModified: true };
      }
      if (!response.ok) {
        if (attempt === 0 && (response.status === 429 || response.status >= 500)) {
          await sleep(350);
          continue;
        }
        throw new Error(`poe.ninja вернул HTTP ${response.status}`);
      }

      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error('poe.ninja вернул ответ не в формате JSON');
      }
      return { data, etag: response.headers.get('etag') ?? '', notModified: false };
    } catch (error) {
      lastError = error;
      const message = String(error?.message ?? error);
      if (attempt === 0 && /timeout|network|fetch failed|socket|HTTP 5|HTTP 429/i.test(message)) {
        await sleep(350);
        continue;
      }
      break;
    }
  }

  throw lastError ?? new Error('Не удалось получить данные poe.ninja');
}

async function loadCached(key, path, maxAge, force = false) {
  const cached = CACHE.get(key);
  const fresh = !force && cached && Date.now() - cached.fetchedAt < maxAge;
  if (fresh) {
    return { data: cached.data, stale: false, warning: '', fetchedAt: cached.fetchedAt };
  }

  try {
    const result = await getJson(path, force ? undefined : cached);
    const entry = {
      data: result.data,
      etag: result.etag || cached?.etag || '',
      fetchedAt: Date.now(),
    };
    CACHE.set(key, entry);
    return { data: result.data, stale: false, warning: '', fetchedAt: entry.fetchedAt };
  } catch (error) {
    if (cached) {
      return {
        data: cached.data,
        stale: true,
        warning: 'Показаны сохранённые данные poe.ninja.',
        fetchedAt: cached.fetchedAt,
      };
    }
    throw error;
  }
}

async function loadLeagues(rawGame, force = false) {
  const game = normalizeGame(rawGame);
  if (!game) throw new Error('Неизвестная игра poe.ninja.');

  const loaded = await loadCached(
    `leagues:${game}`,
    GAMES[game].leaguesPath,
    LEAGUES_CACHE_MS,
    force,
  );
  const leagues = Array.isArray(loaded.data)
    ? loaded.data
        .filter((item) => item && typeof item.id === 'string' && item.id)
        .map((item) => ({
          id: item.id,
          name: typeof item.name === 'string' && item.name ? item.name : item.id,
        }))
    : [];

  if (leagues.length === 0) throw new Error('poe.ninja не вернул список лиг');

  return {
    ok: true,
    game,
    leagues,
    stale: loaded.stale,
    warning: loaded.warning,
  };
}

function normalizeCategory(game, rawCategory) {
  const category = typeof rawCategory === 'string' ? rawCategory : '';
  if (category === 'All') return category;
  if (EXCHANGE_CATEGORY_IDS[game].has(category) || STASH_CATEGORY_IDS[game].has(category)) {
    return category;
  }
  return '';
}

function allCategoryIds(game) {
  return [...EXCHANGE_CATEGORY_IDS[game], ...STASH_CATEGORY_IDS[game]];
}

function priceValue(number) {
  return Number.isFinite(number) ? number : null;
}

function sparklineFrom(line) {
  const source = line?.sparkLine ?? line?.sparkline;
  const values = Array.isArray(source?.data)
    ? source.data.map(Number).filter(Number.isFinite)
    : [];
  const change = Number(source?.totalChange);
  return { values, change: Number.isFinite(change) ? change : null };
}

function normalizeExchangeRows(game, payload, category) {
  const core = payload.core && typeof payload.core === 'object' ? payload.core : {};
  const sourceItems = Array.isArray(payload.items)
    ? payload.items
    : Array.isArray(core.items)
      ? core.items
      : [];
  const byId = new Map(
    sourceItems
      .filter((item) => item && typeof item.id === 'string')
      .map((item) => [item.id, item]),
  );
  const rates = core.rates && typeof core.rates === 'object' ? core.rates : {};
  const primary = typeof core.primary === 'string' ? core.primary : 'chaos';
  const secondary = typeof core.secondary === 'string' ? core.secondary : 'divine';
  const divineRate = Number(rates.divine);
  const estimateCurrency =
    primary === 'divine' ? secondary : secondary === 'divine' ? primary : secondary;
  const estimateRate = Number(rates[estimateCurrency]);

  const rows = (Array.isArray(payload.lines) ? payload.lines : [])
    .map((line) => {
      const item = byId.get(line?.id) ?? {};
      const validPrice = priceValue(Number(line?.primaryValue)) ?? 0;
      const secondaryPrice =
        estimateCurrency === primary || !Number.isFinite(estimateRate)
          ? validPrice
          : validPrice * estimateRate;
      const divinePrice =
        primary === 'divine'
          ? validPrice
          : secondary === 'divine'
            ? Number.isFinite(divineRate)
              ? validPrice * divineRate
              : null
            : Number.isFinite(divineRate)
              ? validPrice * divineRate
              : null;
      const spark = sparklineFrom(line);
      const name = typeof item.name === 'string' ? item.name : String(line?.id ?? '');
      const baseType = typeof item.baseType === 'string' ? item.baseType : '';

      return {
        id: `${category}:${String(line?.id ?? name)}`,
        sourceId: typeof line?.id === 'string' ? line.id : String(line?.id ?? ''),
        name,
        nameRu: ruName(game, name),
        baseType,
        baseTypeRu: ruName(game, baseType),
        icon: iconUrl(item.image),
        category: typeof item.category === 'string' ? item.category : category,
        detailsId: typeof item.detailsId === 'string' ? item.detailsId : '',
        price: validPrice,
        divinePrice,
        secondaryPrice,
        volume: Number.isFinite(Number(line?.volumePrimaryValue))
          ? Number(line.volumePrimaryValue)
          : 0,
        change: spark.change,
        sparkline: spark.values,
      };
    })
    .filter((row) => row.name);

  return {
    rows,
    primary,
    secondary,
    estimateCurrency,
    primaryName: byId.get(primary)?.name ?? CURRENCY_NAMES[primary] ?? primary,
    secondaryName:
      byId.get(estimateCurrency)?.name ?? CURRENCY_NAMES[estimateCurrency] ?? estimateCurrency,
    divineName: byId.get('divine')?.name ?? CURRENCY_NAMES.divine ?? 'Divine Orb',
  };
}

function normalizeStashRows(game, payload, category) {
  const core = payload.core && typeof payload.core === 'object' ? payload.core : {};
  const rates = core.rates && typeof core.rates === 'object' ? core.rates : {};
  const primary = typeof core.primary === 'string' ? core.primary : 'divine';
  const secondary = typeof core.secondary === 'string' ? core.secondary : 'chaos';
  const divineRate = Number(rates.divine);
  const chaosRate = Number(rates.chaos);

  const rows = (Array.isArray(payload.lines) ? payload.lines : [])
    .map((line) => {
      const name = typeof line?.name === 'string' ? line.name : '';
      const baseType = typeof line?.baseType === 'string' ? line.baseType : '';
      const spark = sparklineFrom(line);
      const primaryValue = priceValue(Number(line?.primaryValue));
      const chaosValue = priceValue(Number(line?.chaosValue));
      const divineValue = priceValue(Number(line?.divineValue));

      let divinePrice = divineValue;
      let secondaryPrice = chaosValue;
      let price = chaosValue ?? divineValue ?? 0;

      if (primaryValue !== null) {
        price = primaryValue;
        if (primary === 'divine') {
          divinePrice = primaryValue;
          secondaryPrice = Number.isFinite(chaosRate) ? primaryValue * chaosRate : null;
        } else if (primary === 'chaos') {
          secondaryPrice = primaryValue;
          divinePrice = Number.isFinite(divineRate) ? primaryValue * divineRate : null;
        } else {
          divinePrice = Number.isFinite(divineRate) ? primaryValue * divineRate : null;
          secondaryPrice =
            secondary === 'chaos' && Number.isFinite(chaosRate)
              ? primaryValue * chaosRate
              : secondaryPrice;
        }
      } else {
        if (divinePrice === null && secondaryPrice !== null && Number.isFinite(divineRate) && divineRate > 0) {
          divinePrice = secondaryPrice / divineRate;
        }
        if (secondaryPrice === null && divinePrice !== null && Number.isFinite(chaosRate)) {
          secondaryPrice = divinePrice * chaosRate;
        }
      }

      const sourceId =
        typeof line?.id === 'string' || typeof line?.id === 'number'
          ? String(line.id)
          : typeof line?.detailsId === 'string'
            ? line.detailsId
            : `${name}:${baseType}`;

      return {
        id: `${category}:${sourceId}`,
        sourceId,
        name,
        nameRu: ruName(game, name),
        baseType,
        baseTypeRu: ruName(game, baseType),
        icon: iconUrl(line?.icon),
        category,
        detailsId: typeof line?.detailsId === 'string' ? line.detailsId : '',
        price: price ?? 0,
        divinePrice,
        secondaryPrice,
        volume: 0,
        change: spark.change,
        sparkline: spark.values,
      };
    })
    .filter((row) => row.name);

  return {
    rows,
    primary,
    secondary,
    estimateCurrency: secondary === 'chaos' ? 'chaos' : secondary,
    primaryName: CURRENCY_NAMES[primary] ?? primary,
    secondaryName: CURRENCY_NAMES[secondary] ?? secondary,
    divineName: CURRENCY_NAMES.divine ?? 'Divine Orb',
  };
}

async function loadOverview(rawGame, rawLeague, rawCategory, force = false) {
  const game = normalizeGame(rawGame);
  if (!game) return { ok: false, error: 'Неизвестная игра poe.ninja.' };

  const category = normalizeCategory(game, rawCategory);
  if (!category) return { ok: false, error: 'Неизвестная категория poe.ninja.' };

  const league = typeof rawLeague === 'string' ? rawLeague.trim() : '';
  if (!league) return { ok: false, error: 'Выберите лигу poe.ninja.' };

  refreshRuNames(game, league, force).catch(() => undefined);
  if (category === 'All') return loadAllOverview(game, league, force);

  const kind = CATEGORY_KIND[category];
  const params = new URLSearchParams({ league, type: category });
  const overviewPath = kind === 'stash' ? GAMES[game].stashPath : GAMES[game].exchangePath;
  const loaded = await loadCached(
    `overview:${game}:${league}:${category}`,
    `${overviewPath}?${params.toString()}`,
    OVERVIEW_CACHE_MS,
    force,
  );

  const payload = loaded.data && typeof loaded.data === 'object' ? loaded.data : {};
  const normalized =
    kind === 'stash'
      ? normalizeStashRows(game, payload, category)
      : normalizeExchangeRows(game, payload, category);
  const rows = normalized.rows.sort((left, right) => {
    const leftValue = left.divinePrice ?? left.price;
    const rightValue = right.divinePrice ?? right.price;
    return rightValue - leftValue || right.price - left.price;
  });

  return {
    ok: true,
    game,
    league,
    category,
    kind,
    primary: normalized.primary,
    secondary: normalized.secondary,
    primaryName: normalized.primaryName,
    primaryNameRu: ruName(game, normalized.primaryName),
    estimateCurrency: normalized.estimateCurrency,
    secondaryName: normalized.secondaryName,
    secondaryNameRu: ruName(game, normalized.secondaryName),
    divineName: normalized.divineName,
    divineNameRu: ruName(game, normalized.divineName),
    rows,
    stale: loaded.stale,
    warning: loaded.warning,
    fetchedAt: loaded.fetchedAt,
  };
}

async function loadAllOverview(game, league, force = false) {
  const categories = allCategoryIds(game);
  const settled = await mapLimit(categories, 6, (category) =>
    loadOverview(game, league, category, force),
  );
  const responses = settled
    .filter((result) => result.status === 'fulfilled' && result.value?.ok)
    .map((result) => result.value);

  if (!responses.length) {
    const firstError = settled.find((result) => result.status === 'rejected')?.reason;
    return {
      ok: false,
      error: firstError?.message ?? 'Не удалось загрузить данные poe.ninja.',
    };
  }

  const rowsById = new Map();
  for (const response of responses) {
    for (const row of response.rows ?? []) {
      const key = row.id || `${row.name}:${row.baseType}`;
      if (!rowsById.has(key)) rowsById.set(key, row);
    }
  }
  const rows = [...rowsById.values()].sort((left, right) => {
    const leftValue = left.divinePrice ?? left.price;
    const rightValue = right.divinePrice ?? right.price;
    return rightValue - leftValue || right.price - left.price;
  });

  const warnings = [...new Set(responses.map((item) => item.warning).filter(Boolean))];
  if (settled.length > responses.length) {
    warnings.push('Не удалось загрузить часть категорий poe.ninja.');
  }

  return {
    ...responses[0],
    category: 'All',
    kind: 'all',
    rows,
    stale: responses.some((item) => item.stale),
    warning: warnings.join(' '),
  };
}

async function safe(load, fallback) {
  try {
    return await load();
  } catch (error) {
    return { ok: false, error: error?.message ?? fallback };
  }
}

module.exports = {
  getNinjaLeagues: (game, force = false) =>
    safe(() => loadLeagues(game, force), 'Не удалось загрузить список лиг poe.ninja.'),
  getNinjaOverview: (game, league, category, force = false) =>
    safe(() => loadOverview(game, league, category, force), 'Не удалось загрузить данные poe.ninja.'),
};
