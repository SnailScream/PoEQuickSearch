'use strict';

const USER_AGENT = 'PoEWikiHelper/1.0 (desktop reference app)';

const SOURCES = [
  {
    game: 'poe1',
    label: 'PoE 1',
    api: 'https://www.poewiki.net/w/api.php',
    article: 'https://www.poewiki.net/wiki/',
  },
  {
    game: 'poe2',
    label: 'PoE 2',
    api: 'https://www.poe2wiki.net/w/api.php',
    article: 'https://www.poe2wiki.net/wiki/',
  },
];

const TIMEOUT_MS = 12000;
const CACHE_MS = 45000;
const DETAIL_CACHE_MS = 300000;
const MAX_RESULTS_PER_GAME = 24;
const CACHE = new Map();
const DETAIL_CACHE = new Map();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function apiUrl(source, params) {
  const url = new URL(source.api);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function apiGet(url) {
  let lastError;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          'user-agent': USER_AGENT,
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await response.text();

      if (/Making sure you're not a bot!|Anubis/i.test(text)) {
        throw new Error('Wiki временно ограничивает автоматические запросы.');
      }
      if (!response.ok) {
        if (response.status === 429 || response.status >= 500) {
          lastError = new Error(`Wiki вернул HTTP ${response.status}.`);
          await sleep(350 * (attempt + 1));
          continue;
        }
        throw new Error(`Wiki вернул HTTP ${response.status}.`);
      }
      return JSON.parse(text);
    } catch (error) {
      lastError = error;
      if (attempt === 0 && !(error instanceof SyntaxError)) {
        await sleep(250);
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Не удалось получить ответ от Wiki.');
}

function normalize(value) {
  return String(value ?? '')
    .replace(/^File:/i, '')
    .replace(/\.(png|webp|jpe?g|svg|gif)$/i, '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, '');
}

function cleanWiki(value) {
  return String(value ?? '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref[^>]*\/>/gi, '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/'{2,5}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const FIELD_LABELS = {
  rarity: 'Редкость',
  rarityid: 'Редкость',
  name: 'Название',
  type: 'Тип',
  class: 'Класс',
  classid: 'Класс',
  basetype: 'База',
  baseitem: 'База',
  droplevel: 'Уровень дропа',
  level: 'Уровень',
  levelrequirement: 'Треб. уровень',
  requiredlevel: 'Треб. уровень',
  requiredstrength: 'Треб. сила',
  requiredddexterity: 'Треб. ловкость',
  requireddintelligence: 'Треб. интеллект',
  strength: 'Сила',
  dexterity: 'Ловкость',
  intelligence: 'Интеллект',
  damage: 'Урон',
  armor: 'Броня',
  energy: 'Энергия',
  critical: 'Крит. шанс',
  attackspeed: 'Скорость атаки',
  movement: 'Скорость движения',
  physical: 'Физ. урон',
  fire: 'Огонь',
  cold: 'Холод',
  lightning: 'Молния',
  chaos: 'Хаос',
  influence: 'Влияние',
  drop: 'Дроп',
  vendor: 'Продавец',
};

const META_FIELDS = new Set([
  'id',
  'ids',
  'itemid',
  'itemids',
  'pageid',
  'uniqueid',
  'metadataid',
  'stacksize',
  'stacksizecurrencytab',
  'size',
  'sizex',
  'sizey',
  'width',
  'height',
  'release',
  'released',
  'releasedate',
  'releaseversion',
  'tag',
  'tags',
  'tagslist',
  'metadata',
]);

function fieldLabel(key) {
  const flat = key.toLowerCase().replace(/[^a-z]/g, '');
  if (FIELD_LABELS[flat]) return FIELD_LABELS[flat];
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (char) => char.toUpperCase());
}

function parseInfobox(wikitext) {
  const start = wikitext.search(/\{\{\s*(?:Infobox|Item)\b/i);
  if (start < 0) return [];

  const lines = wikitext.slice(start).split('\n').slice(0, 180);
  const fields = [];

  for (const line of lines) {
    if (/^\s*\}\}\s*$/.test(line)) break;

    const match = line.match(/^\|\s*([^=|\n]{1,48})\s*=\s*(.+)$/);
    if (!match) continue;

    const key = match[1].trim();
    if (/^(explicit|implicit|recipe|sell_price|alternate_art|flavou?r)/i.test(key)) continue;
    if (META_FIELDS.has(key.toLowerCase().replace(/[^a-z]/g, ''))) continue;

    let value = cleanWiki(match[2]);
    if (!value || /^-+$/.test(value)) continue;
    if (/^[A-Z][A-Za-z0-9_]+$/.test(value)) continue;
    if (value.length > 130) value = `${value.slice(0, 127)}…`;

    fields.push({ label: fieldLabel(key), value });
    if (fields.length >= 12) break;
  }

  return fields;
}

function cleanSectionTitle(value) {
  return cleanWiki(
    htmlToText(String(value ?? '').replace(/<figure\b[\s\S]*?<\/figure>/gi, ' ')).replace(
      /\s*\[edit\]\s*$/i,
      '',
    ),
  );
}

function parseSections(html, wikitext = '') {
  const sections = [];
  const add = (value) => {
    const title = cleanSectionTitle(value);
    if (!title || sections.includes(title)) return;
    sections.push(title);
  };

  for (const match of String(html ?? '').matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)) {
    if (/id=["']mw-toc-heading["']/i.test(match[0])) continue;

    const headline = match[1].match(
      /<span\b[^>]*\bmw-headline\b[^>]*>([\s\S]*?)<\/span>/i,
    );
    const rawTitle = headline ? headline[1] : match[1];
    const isAcquisition = /^item acquisition$/i.test(cleanSectionTitle(rawTitle));
    add(rawTitle);
    if (isAcquisition || sections.length >= 8) break;
  }

  if (!sections.length) {
    for (const match of String(wikitext ?? '').matchAll(/^==+\s*([^=]+?)\s*==+\s*$/gm)) {
      const isAcquisition = /^item acquisition$/i.test(cleanSectionTitle(match[1]));
      add(match[1]);
      if (isAcquisition || sections.length >= 8) break;
    }
  }

  return sections;
}

function extractFromWikitext(wikitext) {
  const withoutInfobox = wikitext.replace(/\{\{\s*Infobox[\s\S]*?\n\}\}/gi, '');
  const paragraph = withoutInfobox
    .split(/\n\s*\n/)
    .map(cleanWiki)
    .find((text) => text.length > 40);
  return paragraph ? paragraph.slice(0, 900) : '';
}

function htmlToText(value) {
  return String(value ?? '')
    .replace(/<figure\b[\s\S]*?<\/figure>/gi, ' ')
    .replace(/<sup\b[\s\S]*?<\/sup>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function htmlToLines(value) {
  return String(value ?? '')
    .replace(/<figure\b[\s\S]*?<\/figure>/gi, ' ')
    .replace(/<sup\b[\s\S]*?<\/sup>/gi, '')
    .split(/<\/(?:p|li|h[1-6]|div)>/i)
    .map(htmlToText)
    .filter(Boolean);
}

function findElement(html, startIndex, tag) {
  const openingEnd = html.indexOf('>', startIndex);
  if (openingEnd < 0) return null;

  const matcher = new RegExp(`</?${tag}\\b`, 'gi');
  matcher.lastIndex = openingEnd + 1;
  let depth = 1;

  for (let match = matcher.exec(html); match; match = matcher.exec(html)) {
    depth += match[0][1] === '/' ? -1 : 1;
    if (depth === 0) {
      const closingEnd = html.indexOf('>', matcher.lastIndex - 1);
      return html.slice(startIndex, closingEnd < 0 ? matcher.lastIndex : closingEnd + 1);
    }
  }

  return null;
}

function absoluteWikiUrl(source, value) {
  if (/^https?:\/\//i.test(value)) return value;
  if (/^\/\//.test(value)) return `https:${value}`;
  return new URL(value, source.article).toString();
}

function parsePageInfobox(html, source) {
  const start = html.search(
    /<div\b[^>]*\bclass=["'][^"']*\binfobox-page-container\b[^"']*["'][^>]*>/i,
  );
  if (start < 0) return { className: 'infobox-page-container', image: null, lines: [] };

  const container = findElement(html, start, 'div') ?? '';
  const imageMatch = container.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
  const image = imageMatch ? absoluteWikiUrl(source, imageMatch[1]) : null;

  const statsStart = container.search(
    /<span\b[^>]*\bclass=["'][^"']*\bitem-stats\b[^"']*["'][^>]*>/i,
  );
  const stats =
    statsStart < 0 ? container : findElement(container, statsStart, 'span') ?? container;

  const lines = [];
  const seen = new Set();
  const groupPattern = /<span\b[^>]*\bclass=["'][^"']*\bgroup\b[^"']*["'][^>]*>/gi;

  for (let match = groupPattern.exec(stats); match; match = groupPattern.exec(stats)) {
    const group = findElement(stats, match.index, 'span');
    if (!group) continue;
    groupPattern.lastIndex = match.index + group.length;

    const parts = group
      .replace(/<br\s*\/?>/gi, '\n')
      .split('\n')
      .map(htmlToText)
      .filter(Boolean);

    for (const part of parts) {
      if (/^(?:acquisition|metadata|requirements?)$/i.test(part)) continue;
      if (
        /^(?:stack size|metadata(?: id)?|item ids?|size|width|height|tags?|release(?:d| date)?|releasedate)\b/i.test(
          part,
        )
      ) {
        continue;
      }

      const key = part.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(part.length > 140 ? `${part.slice(0, 137)}…` : part);
      if (lines.length >= 12) break;
    }
    if (lines.length >= 12) break;
  }

  return { className: 'infobox-page-container', image, lines };
}

function parseItemAcquisition(html) {
  const at = html.search(/id=["']Item_acquisition["']/i);
  if (at < 0) return [];

  const h2Start = html.lastIndexOf('<h2', at);
  if (h2Start < 0) return [];

  const h2End = html.slice(h2Start).search(/<\/h2>/i);
  if (h2End < 0) return [];

  let section = html.slice(h2Start + h2End + '</h2>'.length);
  const nextH2 = section.search(/<h2\b/i);
  if (nextH2 >= 0) section = section.slice(0, nextH2);

  const firstH3 = section.search(/<h3\b/i);
  const intro = firstH3 >= 0 ? section.slice(0, firstH3) : section;
  const lines = htmlToLines(intro).slice(0, 6);

  const subsection = /<h3\b[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3\b|<h2\b|$)/gi;
  for (const match of section.matchAll(subsection)) {
    const heading = htmlToText(match[1]);
    if (!/area|drop|source|boss|encounter|restriction/i.test(heading)) continue;
    const details = htmlToLines(match[2]).filter(
      (line) => !/^This item can be acquired in the following areas:?$/i.test(line),
    );
    if (details.length) lines.push(`${heading}: ${details.join(', ')}`);
  }

  return lines.slice(0, 10);
}

function iconFiles(page) {
  return (page?.images ?? [])
    .map((image) => String(image?.title ?? '').replace(/^File:/i, ''))
    .filter(
      (file) =>
        /\.(png|webp|jpe?g|svg|gif)$/i.test(file) &&
        !/avatar|portrait|logo/i.test(file),
    );
}

function preferredIconFile(page) {
  const files = iconFiles(page);
  if (!files.length) return null;
  const wanted = normalize(page.title);
  return files.find((name) => normalize(name).includes(wanted)) ?? files[0];
}

async function resolveIcons(source, files) {
  const unique = [...new Set(files.filter(Boolean))];
  if (!unique.length) return new Map();

  try {
    const data = await apiGet(
      apiUrl(source, {
        action: 'query',
        titles: unique.map((file) => `File:${file}`).join('|'),
        prop: 'imageinfo',
        iiprop: 'url',
        iiurlwidth: 78,
        format: 'json',
        formatversion: 2,
      }),
    );

    const icons = new Map();
    for (const page of data.query?.pages ?? []) {
      const name = String(page?.title ?? '').replace(/^File:/i, '');
      const info = page?.imageinfo?.[0];
      const url = info?.thumburl || info?.url;
      if (name && url) icons.set(name, absoluteWikiUrl(source, url));
    }
    return icons;
  } catch {
    return new Map();
  }
}

function pageWikitext(page) {
  const revision = page?.revisions?.[0]?.slots?.main;
  if (typeof revision === 'string') return revision;
  return revision?.['*'] ?? revision?.content ?? '';
}

function isItemPage(page) {
  const title = String(page?.title ?? '');
  if (/^(?:list|lists|timeline|timelines)\b/i.test(title)) return false;

  const head = pageWikitext(page).slice(0, 1400);
  if (/\{\{\s*(?:Item|Itembox|Unique\s*item|Currency\s*item)\b/i.test(head)) {
    return true;
  }

  const categories = (page?.categories ?? []).map((category) =>
    category.title.replace(/^Category:/i, ''),
  );
  const positive = categories.some((category) =>
    /\b(?:Currency items|Omens|Soul cores|Base items|Derived items|Unique\b|skill gems?)\b/i.test(
      category,
    ),
  );
  const negative = categories.some((category) =>
    /Item mechanics|Game mechanics|Combat mechanics|Item classes|Item tables without results|Keyword infobox|Redirects|Stubs?|Lists? of|Timelines?|Unique monsters?|Unique bosses?/i.test(
      category,
    ),
  );

  return positive && !negative;
}

async function searchSource(source, query) {
  const data = await apiGet(
    apiUrl(source, {
      action: 'query',
      generator: 'search',
      gsrsearch: query,
      gsrnamespace: 0,
      gsrlimit: MAX_RESULTS_PER_GAME,
      prop: 'revisions|categories|images',
      rvprop: 'content',
      rvslots: 'main',
      cllimit: 'max',
      imlimit: 'max',
      format: 'json',
      formatversion: 2,
    }),
  );

  const target = normalize(query);
  const relevance = (title, position) => {
    const name = normalize(title);
    if (name === target) return -100;
    if (name.startsWith(target) && target.length >= 2) return -60;
    if (name.includes(target) && target.length >= 2) return -30;
    return position;
  };

  const pages = (data.query?.pages ?? [])
    .filter(isItemPage)
    .sort((a, b) => (a.index ?? 999) - (b.index ?? 999));
  const iconFileByTitle = new Map(
    pages.map((page) => [page.title, preferredIconFile(page)]),
  );
  const icons = await resolveIcons(source, iconFileByTitle.values());

  return pages.map((page, position) => ({
    id: `${source.game}:${page.title}`,
    game: source.game,
    gameLabel: source.label,
    title: page.title,
    rank: relevance(page.title, position),
    icon: icons.get(iconFileByTitle.get(page.title)) ?? null,
    pageUrl: `${source.article}${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
  }));
}

async function searchWiki(rawQuery, rawScope = 'all') {
  const query = String(rawQuery ?? '').trim().slice(0, 120);
  if (query.length < 2) {
    return { ok: true, items: [], total: 0, warnings: [], scope: rawScope };
  }

  const scope = ['poe1', 'poe2'].includes(rawScope) ? rawScope : 'poe2';
  const sources = SOURCES.filter((source) => scope === 'all' || source.game === scope);
  const key = `${scope}:${query.toLowerCase()}`;
  const cached = CACHE.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return cached.value;
  }

  const settled = await Promise.allSettled(sources.map((source) => searchSource(source, query)));
  const items = [];
  const warnings = [];

  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      items.push(...result.value);
    } else {
      warnings.push(`${sources[index].label}: ${result.reason?.message ?? 'недоступна'}`);
    }
  });

  if (warnings.length === sources.length) {
    return {
      ok: false,
      error: 'Не удалось получить ответ от выбранной вики. Проверьте интернет и попробуйте ещё раз.',
      scope,
      items: [],
      total: 0,
      warnings,
    };
  }

  items.sort((a, b) => a.rank - b.rank || a.game.localeCompare(b.game));

  const value = {
    ok: true,
    scope,
    items: items.slice(0, 18),
    total: items.length,
    warnings,
  };
  CACHE.set(key, { at: Date.now(), value });
  return value;
}

async function getArticle(rawGame, rawTitle) {
  const game = String(rawGame ?? '');
  const title = String(rawTitle ?? '').trim();
  const source = SOURCES.find((item) => item.game === game);

  if (!source) return { ok: false, error: 'Неизвестный источник статьи.' };
  if (!title) return { ok: false, error: 'Заголовок статьи пуст.' };

  const key = `${game}:${title}`;
  const cached = DETAIL_CACHE.get(key);
  if (cached && Date.now() - cached.at < DETAIL_CACHE_MS) {
    return cached.value;
  }

  try {
    const renderedPromise = apiGet(
      apiUrl(source, {
        action: 'parse',
        page: title,
        prop: 'text',
        format: 'json',
        formatversion: 2,
      }),
    ).catch(() => null);

    const [meta, parsed, rendered] = await Promise.all([
      apiGet(
        apiUrl(source, {
          action: 'query',
          prop: 'extracts',
          titles: title,
          exintro: 1,
          explaintext: 1,
          exchars: 900,
          format: 'json',
          formatversion: 2,
        }),
      ),
      apiGet(
        apiUrl(source, {
          action: 'parse',
          page: title,
          prop: 'wikitext',
          format: 'json',
          formatversion: 2,
        }),
      ),
      renderedPromise,
    ]);

    const page = meta.query?.pages?.[0];
    if (!page || page.missing) {
      return { ok: false, error: 'Статья не найдена в выбранной вики.' };
    }

    const wikitextValue = parsed.parse?.wikitext;
    const wikitext =
      typeof wikitextValue === 'string' ? wikitextValue : wikitextValue?.['*'] ?? '';
    const summary = cleanWiki(page.extract || '').slice(0, 900) || extractFromWikitext(wikitext);
    const renderedHtml = rendered?.parse?.text?.['*'] ?? rendered?.parse?.text ?? '';

    const value = {
      ok: true,
      game,
      gameLabel: source.label,
      title: page.title || title,
      summary,
      infobox: parsePageInfobox(renderedHtml, source),
      fields: parseInfobox(wikitext),
      dropSources: parseItemAcquisition(renderedHtml),
      sections: parseSections(renderedHtml, wikitext),
      pageUrl: `${source.article}${encodeURIComponent((page.title || title).replace(/ /g, '_'))}`,
    };

    DETAIL_CACHE.set(key, { at: Date.now(), value });
    return value;
  } catch (error) {
    return {
      ok: false,
      error: error?.message ?? 'Не удалось загрузить статью.',
    };
  }
}

module.exports = { searchWiki, getArticle };
