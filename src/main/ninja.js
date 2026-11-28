'use strict';

const BASE_URL = 'https://poe.ninja';
const IMAGE_BASE_URL = 'https://web.poecdn.com';
const USER_AGENT = 'PoEQuickSearch/0.1.1 (desktop overlay; contact: local-user)';
const LEAGUES_CACHE_MS = 60 * 1000;
const OVERVIEW_CACHE_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 12000;

const GAMES = {
  poe1: {
    leaguesPath: '/poe1/api/economy/leagues',
    overviewPath: '/poe1/api/economy/exchange/current/overview',
    categories: new Set([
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
  },
  poe2: {
    leaguesPath: '/poe2/api/economy/leagues',
    overviewPath: '/poe2/api/economy/exchange/current/overview',
    categories: new Set([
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeGame(raw) {
  return raw === 'poe1' || raw === 'poe2' ? raw : '';
}

function iconUrl(image) {
  if (typeof image !== 'string' || !image) return '';
  if (/^https?:\/\//i.test(image)) return image;
  return `${IMAGE_BASE_URL}${image.startsWith('/') ? '' : '/'}${image}`;
}

function ruName(game, name) {
  if (typeof name !== 'string' || !name) return '';
  return RU_NAMES[game]?.[name] ?? '';
}

async function getJson(path, cached) {
  const headers = { 'User-Agent': USER_AGENT, Accept: 'application/json' };
  if (cached?.etag) headers['If-None-Match'] = cached.etag;

  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(`${BASE_URL}${path}`, {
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

async function loadOverview(rawGame, rawLeague, rawCategory, force = false) {
  const game = normalizeGame(rawGame);
  if (!game) return { ok: false, error: 'Неизвестная игра poe.ninja.' };

  const category = typeof rawCategory === 'string' ? rawCategory : '';
  if (category !== 'All' && !GAMES[game].categories.has(category)) {
    return { ok: false, error: 'Неизвестная категория poe.ninja.' };
  }

  const league = typeof rawLeague === 'string' ? rawLeague.trim() : '';
  if (!league) return { ok: false, error: 'Выберите лигу poe.ninja.' };

  if (category === 'All') return loadAllOverview(game, league, force);

  const params = new URLSearchParams({ league, type: category });
  const loaded = await loadCached(
    `overview:${game}:${league}:${category}`,
    `${GAMES[game].overviewPath}?${params.toString()}`,
    OVERVIEW_CACHE_MS,
    force,
  );

  const payload = loaded.data && typeof loaded.data === 'object' ? loaded.data : {};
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
      const price = Number(line?.primaryValue);
      const validPrice = Number.isFinite(price) ? price : 0;
      const secondaryPrice =
        estimateCurrency === primary || !Number.isFinite(estimateRate)
          ? validPrice
          : Number.isFinite(validPrice)
            ? validPrice * estimateRate
            : null;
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
      const change = Number(line?.sparkline?.totalChange);
      const name = typeof item.name === 'string' ? item.name : String(line?.id ?? '');

      return {
        id: typeof line?.id === 'string' ? line.id : '',
        name,
        nameRu: ruName(game, name),
        icon: iconUrl(item.image),
        category: typeof item.category === 'string' ? item.category : category,
        detailsId: typeof item.detailsId === 'string' ? item.detailsId : '',
        price: validPrice,
        divinePrice,
        secondaryPrice,
        volume: Number.isFinite(Number(line?.volumePrimaryValue))
          ? Number(line.volumePrimaryValue)
          : 0,
        change: Number.isFinite(change) ? change : null,
        sparkline: Array.isArray(line?.sparkline?.data)
          ? line.sparkline.data.map(Number).filter(Number.isFinite)
          : [],
      };
    })
    .filter((row) => row.name)
    .sort((left, right) => {
      const leftValue = left.divinePrice ?? left.price;
      const rightValue = right.divinePrice ?? right.price;
      return rightValue - leftValue || right.price - left.price;
    });

  const primaryName = byId.get(primary)?.name ?? CURRENCY_NAMES[primary] ?? primary;
  const secondaryName =
    byId.get(estimateCurrency)?.name ?? CURRENCY_NAMES[estimateCurrency] ?? estimateCurrency;
  const divineName = byId.get('divine')?.name ?? CURRENCY_NAMES.divine ?? 'Divine Orb';

  return {
    ok: true,
    game,
    league,
    category,
    primary,
    secondary,
    primaryName,
    primaryNameRu: ruName(game, primaryName),
    estimateCurrency,
    secondaryName,
    secondaryNameRu: ruName(game, secondaryName),
    divineName,
    divineNameRu: ruName(game, divineName),
    rows,
    stale: loaded.stale,
    warning: loaded.warning,
    fetchedAt: loaded.fetchedAt,
  };
}

async function loadAllOverview(game, league, force = false) {
  const categories = Array.from(GAMES[game].categories);
  const settled = await Promise.allSettled(
    categories.map((category) => loadOverview(game, league, category, force)),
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
      const key = row.id || row.name;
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
