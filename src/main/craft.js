'use strict';

const BASE_URL = 'https://www.craftofexile.com/';
const USER_AGENT = 'Mozilla/5.0 (compatible; PoEQuickSearch/1.0)';
const TIMEOUT_MS = 20000;
const MAX_BASES = 8;
const EXTRA_GROUP = 'Extra';
const SOCKET_SOURCE = 'Socketable Implicits';
const SIRUS_GUARDIANS = 'Sirus Guardians';
const ELDER_SHAPER = 'Elder & Shaper';
const VAAL_IMPLICITS = 'Vaal Implicits';
const ELDRITCH_IMPLICITS = 'Eldritch Implicits';
const IMPLICIT_SOURCES = {
  corrupted: VAAL_IMPLICITS,
  eldritch_blue: ELDRITCH_IMPLICITS,
  eldritch_red: ELDRITCH_IMPLICITS,
};
const PRIMARY_GROUPS = ['Base', 'Essence'];
const POE2_GROUPS = ['Base', 'Essence', 'Desecrated'];
const WIKI_ARTICLES = {
  poe1: 'https://www.poewiki.net/wiki/',
  poe2: 'https://www.poe2wiki.net/wiki/',
};

const NESTED_PARENTS = new Map([
  ['Crusader', SIRUS_GUARDIANS],
  ['Hunter', SIRUS_GUARDIANS],
  ['Redeemer', SIRUS_GUARDIANS],
  ['Warlord', SIRUS_GUARDIANS],
  ['Elder', ELDER_SHAPER],
  ['Shaper', ELDER_SHAPER],
]);

const GAMES = {
  poe1: {
    label: 'PoE 1',
    data: 'json/data/main/poec_data.json',
    lang: {
      en: 'json/data/lang/poec_lang.us.json',
      ru: 'json/data/lang/poec_lang.ru.json',
    },
  },
  poe2: {
    label: 'PoE 2',
    data: 'json/poe2/main/poec_data.json',
    lang: {
      en: 'json/poe2/lang/poec_lang.us.json',
      ru: 'json/poe2/lang/poec_lang.ru.json',
    },
  },
};

const CACHE = new Map();

function parseJsonp(text) {
  const start = text.indexOf('=');
  if (start < 0) throw new Error('Craft of Exile вернул некорректные данные.');
  return JSON.parse(text.slice(start + 1));
}

async function fetchJson(path) {
  const response = await fetch(BASE_URL + path, {
    headers: { 'user-agent': USER_AGENT, accept: '*/*' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`Craft of Exile вернул HTTP ${response.status}.`);
  }
  if (/<html|<\!doctype/i.test(text.slice(0, 500))) {
    throw new Error('Craft of Exile вернул HTML вместо данных.');
  }

  return parseJsonp(text);
}

async function loadGame(game, language) {
  const langCode = language === 'ru' ? 'ru' : 'en';
  const cacheKey = `${game}:${langCode}`;
  if (CACHE.has(cacheKey)) return CACHE.get(cacheKey);

  const promise = (async () => {
    const config = GAMES[game];
    if (!config) throw new Error(`Неизвестная игра: ${game}`);

    const [data, lang] = await Promise.all([
      fetchJson(config.data),
      fetchJson(config.lang[langCode]),
    ]);
    return { data, lang, config };
  })();

  CACHE.set(cacheKey, promise);
  try {
    return await promise;
  } catch (error) {
    CACHE.delete(cacheKey);
    throw error;
  }
}

function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, '')
    .trim();
}

function tokenize(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^a-zа-я0-9]+/i)
    .filter(Boolean);
}

function matchTokens(nameTokens, queryTokens, ordered) {
  let start = 0;
  for (const token of queryTokens) {
    const found = nameTokens.findIndex(
      (word, index) => (!ordered || index >= start) && word.startsWith(token),
    );
    if (found < 0) return false;
    start = found + 1;
  }
  return true;
}

function baseMatchScore(name, compact, tokens) {
  const nameCompact = normalize(name);
  if (nameCompact === compact) return 0;
  if (nameCompact.startsWith(compact)) return 1;

  const nameTokens = tokenize(name);
  if (matchTokens(nameTokens, tokens, true)) return 2;
  if (matchTokens(nameTokens, tokens, false)) return 3;
  if (nameCompact.includes(compact)) return 4;

  return null;
}

function baseName(lang, base) {
  return lang.base?.[base.id_base] || base.name_base || `Base ${base.id_base}`;
}

function baseWikiUrl(game, base) {
  const root = WIKI_ARTICLES[game];
  const name = String(base?.name_base ?? '').trim();
  if (!root || !name) return null;
  return `${root}${encodeURIComponent(name.replace(/ /g, '_'))}`;
}

function modifierName(lang, modifier) {
  return lang.mod?.[modifier.id_modifier] || modifier.name_modifier || modifier.modgroup || '';
}

function formatValues(raw) {
  if (raw === null || raw === undefined || raw === '') return '—';

  let values;
  try {
    values = JSON.parse(raw);
  } catch {
    return String(raw);
  }
  if (!Array.isArray(values)) return String(raw);

  return values
    .map((part) => (Array.isArray(part) ? `${part[0]}–${part[1]}` : String(part)))
    .join(' / ');
}

function buildTiers(data, modifierId, baseId) {
  const tiers = data.tiers?.[modifierId]?.[baseId];
  if (!Array.isArray(tiers) || tiers.length === 0) return [];

  return tiers.map((tier, index) => ({
    tier: tiers.length - index,
    ilvl: Number(tier.ilvl) || 0,
    weight: Number(tier.weighting) || 0,
    values: formatValues(tier.nvalues),
  }));
}

function sortAffixes(affixes) {
  const kindOrder = { prefix: 0, suffix: 1, implicit: 2, socket: 3 };
  const unique = affixes.filter(
    (affix, index, list) => list.findIndex((item) => item.id === affix.id) === index,
  );
  return unique.sort(
    (a, b) =>
      (kindOrder[a.affix] ?? 9) - (kindOrder[b.affix] ?? 9) || a.name.localeCompare(b.name),
  );
}

function collectAffixes(data, lang, base, game) {
  const primaryGroups = game === 'poe2' ? POE2_GROUPS : PRIMARY_GROUPS;
  const groupNames = new Map(
    (data.mgroups?.seq ?? []).map((group) => [String(group.id_mgroup), group.name_mgroup]),
  );
  const groupOrder = new Map(
    (data.mgroups?.seq ?? []).map((group, index) => [group.name_mgroup, index]),
  );
  const orderOf = (name) => {
    if (name === SOCKET_SOURCE) return 1000;
    if (name === VAAL_IMPLICITS) return 960;
    if (name === ELDRITCH_IMPLICITS) return 950;
    return groupOrder.get(name) ?? 900;
  };
  const grouped = new Map();

  for (const modifier of data.modifiers?.seq ?? []) {
    const appliesToBase = (data.modbases?.[modifier.id_modifier] ?? []).includes(
      String(base.id_base),
    );
    if (!appliesToBase) continue;

    const tiers = buildTiers(data, modifier.id_modifier, base.id_base);
    if (tiers.length === 0) continue;

    const groupId = String(modifier.id_mgroup ?? '1');
    const isSocket = modifier.affix === 'socket';
    const implicitSource = isSocket ? null : IMPLICIT_SOURCES[modifier.affix] ?? null;
    const groupName = isSocket
      ? SOCKET_SOURCE
      : implicitSource ??
        lang.mgroup?.[groupId] ??
        groupNames.get(groupId) ??
        `Группа ${groupId}`;
    if (!grouped.has(groupName)) grouped.set(groupName, []);

    const affixKind = isSocket
      ? 'socket'
      : modifier.affix === 'prefix'
        ? 'prefix'
        : modifier.affix === 'suffix'
          ? 'suffix'
          : 'implicit';

    grouped.get(groupName).push({
      id: String(modifier.id_modifier),
      sourceGroup: groupName,
      name: modifierName(lang, modifier),
      affix: affixKind,
      tiers,
      tierCount: tiers.length,
      topTier: tiers[0].tier,
    });
  }

  const groups = [];
  for (const name of primaryGroups) {
    const affixes = grouped.get(name);
    if (affixes?.length) groups.push({ name, affixes: sortAffixes(affixes) });
  }

  const extraEntries = [...grouped.entries()]
    .filter(([name, affixes]) => !primaryGroups.includes(name) && affixes.length > 0)
    .sort(
      ([nameA], [nameB]) => orderOf(nameA) - orderOf(nameB) || nameA.localeCompare(nameB),
    );
  const extraAffixes = extraEntries.flatMap(([, affixes]) => affixes);
  if (extraAffixes.length) {
    const extraNodes = [];
    const parentNodes = new Map();

    for (const [name, affixes] of extraEntries) {
      const sorted = sortAffixes(affixes);
      const parentName = NESTED_PARENTS.get(name);
      if (!parentName) {
        extraNodes.push({ name, affixes: sorted, order: orderOf(name) });
        continue;
      }

      let parent = parentNodes.get(parentName);
      if (!parent) {
        parent = { name: parentName, affixes: [], children: [], order: orderOf(name) };
        parentNodes.set(parentName, parent);
        extraNodes.push(parent);
      }
      parent.affixes.push(...sorted);
      parent.children.push({ name, affixes: sorted, order: orderOf(name) });
    }

    extraNodes.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    groups.push({
      name: EXTRA_GROUP,
      affixes: sortAffixes(extraAffixes),
      subgroups: extraNodes.map(({ order, ...node }) => ({
        ...node,
        ...(node.children?.length
          ? { children: node.children.map(({ order: childOrder, ...child }) => child) }
          : {}),
      })),
    });
  }

  return groups;
}

async function searchBaseInGame(game, query, language) {
  const { data, lang, config } = await loadGame(game, language);
  const compact = normalize(query);
  const tokens = tokenize(query);
  const candidates = (data.bases?.seq ?? [])
    .map((base) => {
      const name = baseName(lang, base);
      return { base, name, score: baseMatchScore(name, compact, tokens) };
    })
    .filter(({ score }) => score !== null);

  candidates.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));

  const matches = candidates.slice(0, MAX_BASES);
  const bases = matches.map(({ base, name }) => {
    const groups = collectAffixes(data, lang, base, game);
    return {
      game,
      gameLabel: config.label,
      id: String(base.id_base),
      name,
      wikiUrl: baseWikiUrl(game, base),
      groups,
      affixCount: groups.reduce((sum, group) => sum + group.affixes.length, 0),
      tierCount: groups.reduce(
        (sum, group) =>
          sum + group.affixes.reduce((inner, affix) => inner + affix.tierCount, 0),
        0,
      ),
    };
  });

  return { bases, truncated: candidates.length > matches.length };
}

async function searchCraft(query, scope, language) {
  const search = String(query ?? '').trim();
  if (search.length < 2) {
    return { ok: false, error: 'Введите минимум 2 символа названия базы.' };
  }

  const normalizedScope = scope === 'poe1' || scope === 'poe2' ? scope : 'poe2';
  const normalizedLanguage = language === 'ru' ? 'ru' : 'en';
  const games = [normalizedScope];

  try {
    const responses = await Promise.all(
      games.map((game) => searchBaseInGame(game, search, normalizedLanguage)),
    );
    const bases = games.flatMap((game, index) => responses[index].bases);
    const truncated = responses.some((response) => response.truncated);

    return {
      ok: true,
      bases,
      note: 'Веса CoE экстраполированы и не являются официальными значениями GGG.',
      truncated,
    };
  } catch (error) {
    return {
      ok: false,
      error: error?.message ?? 'Не удалось получить данные Craft of Exile.',
    };
  }
}

module.exports = { searchCraft };
