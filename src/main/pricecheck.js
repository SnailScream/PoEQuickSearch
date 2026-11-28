'use strict';

const { clipboard } = require('electron');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const VK_CONTROL = 0x11;
const VK_MENU = 0x12;
const VK_C = 0x43;
const KEYEVENTF_KEYUP = 0x0002;

const MOD_SUFFIXES = [
  'implicit',
  'crafted',
  'fractured',
  'enchant',
  'veiled',
  'desecrated',
  'augmented',
  'rune',
  'skill',
  'bonded',
  'corruption',
];

// Trade stat groups that match the parenthesized hints in copied item text.
const SOURCE_TO_STAT_GROUP = {
  implicit: 'implicit',
  crafted: 'crafted',
  fractured: 'fractured',
  enchant: 'enchant',
  veiled: 'crafted',
  desecrated: 'desecrated',
  augmented: 'explicit',
  rune: 'rune',
  skill: 'skill',
  bonded: 'rune',
  enhancement: 'enchant',
  corruption: 'enchant',
  sanctum: 'sanctum',
};

// PoE 2 clipboard text puts an affix header before the rolled modifier line.
// It is the only reliable source of prefix/suffix information.
const DESCRIPTOR_SOURCE_RE =
  /^\{\s*(desecrated|crafted|fractured|veiled|augmented|enchant|enhancement|rune|implicit|sanctum)\s+modifier\b[^}]*\}$/i;
const AFFIX_DESCRIPTOR_RE =
  /^\{\s*(?:(desecrated|crafted|fractured|veiled|augmented|enchant|rune|implicit|sanctum)\s+)?(prefix|suffix)\s+modifier\s+"([^"]+)"(?:\s*\(tier:\s*(\d+)\))?(?:\s*[—–-]\s*([^}]+))?\s*\}$/i;
const ENHANCEMENT_HEADER_RE = /^\{\s*enhancement\s*\}$/i;
const CORRUPTION_ENHANCEMENT_RE = /^\{\s*corruption\s+enhancement\b[^}]*\}$/i;

// PoE 2 uses a few stat ids as parser hints rather than ordinary modifiers.
const SPECIAL_STAT_KINDS = new Map([
  ['stat_57434274', 'map'],
  ['stat_1030153674', 'unique'],
  ['stat_2045949233', 'duplicate'],
  ['stat_448592698|161', 'duplicate'],
  ['stat_448592698|199', 'duplicate'],
  ['unique_breach_lightning_bolt', 'unique'],
]);

let copying = false;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendCopy(useAlt) {
  if (process.platform !== 'win32') {
    throw new Error('Price check is only available on Windows.');
  }

  const lines = [
    'Add-Type @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class PoEQuickSearchPriceKeys {',
    '  [DllImport("user32.dll")]',
    '  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);',
    '}',
    '"@',
    `[PoEQuickSearchPriceKeys]::keybd_event(${VK_CONTROL}, 0, 0, [UIntPtr]::Zero)`,
    'Start-Sleep -Milliseconds 25',
  ];

  if (useAlt) {
    lines.push(
      `[PoEQuickSearchPriceKeys]::keybd_event(${VK_MENU}, 0, 0, [UIntPtr]::Zero)`,
      'Start-Sleep -Milliseconds 25',
    );
  }

  lines.push(
    `[PoEQuickSearchPriceKeys]::keybd_event(${VK_C}, 0, 0, [UIntPtr]::Zero)`,
    'Start-Sleep -Milliseconds 40',
    `[PoEQuickSearchPriceKeys]::keybd_event(${VK_C}, 0, ${KEYEVENTF_KEYUP}, [UIntPtr]::Zero)`,
  );

  if (useAlt) {
    lines.push(
      `[PoEQuickSearchPriceKeys]::keybd_event(${VK_MENU}, 0, ${KEYEVENTF_KEYUP}, [UIntPtr]::Zero)`,
    );
  }

  lines.push(
    `[PoEQuickSearchPriceKeys]::keybd_event(${VK_CONTROL}, 0, ${KEYEVENTF_KEYUP}, [UIntPtr]::Zero)`,
  );

  await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', lines.join('\n')],
    { windowsHide: true, timeout: 4000 },
  );
}

function readClipboard() {
  try {
    return clipboard?.readText?.() ?? '';
  } catch {
    return '';
  }
}

function looksLikeItem(text) {
  const value = String(text ?? '');
  return /^Item Class:\s*.+$/im.test(value) && /^Rarity:\s*.+$/im.test(value);
}

async function waitForCopiedItem(previous) {
  // The game needs a moment to put the hovered item into the clipboard.
  await delay(115);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const text = readClipboard();
    if (text && text !== previous && looksLikeItem(text)) return text;
    await delay(40);
  }

  const current = readClipboard();
  return current && looksLikeItem(current) ? current : null;
}

async function copyItemFromGame() {
  if (copying) {
    return { ok: false, error: 'A price check is already copying an item.' };
  }

  copying = true;
  const previous = readClipboard();

  try {
    try {
      await sendCopy(false);
    } catch (error) {
      return {
        ok: false,
        error: `Could not send Ctrl+C: ${error instanceof Error ? error.message : String(error)}`,
      };
    }

    const plain = await waitForCopiedItem(previous);
    if (plain) return { ok: true, text: plain };

    // Some layouts/game states swallow plain Ctrl+C; try the old advanced copy.
    try {
      await sendCopy(true);
      const advanced = await waitForCopiedItem(previous);
      if (advanced) return { ok: true, text: advanced };
    } catch {
      // Fall back to reporting the plain-copy failure below.
    }

    return {
      ok: false,
      error:
        'No item was copied. Focus PoE 2, hover an item, then press Alt+E (or copy it manually with Ctrl+C).',
    };
  } finally {
    copying = false;
  }
}

function escapeRegExp(value) {
  return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function statTemplateToRegExp(template) {
  const source = String(template ?? '')
    .split('#')
    .map(escapeRegExp)
    .join('([+-]?\\d+(?:\\.\\d+)?)');
  return new RegExp(`^${source}$`);
}

function modSource(line) {
  const match = String(line ?? '')
    .trim()
    .match(new RegExp(`\\((?:${MOD_SUFFIXES.join('|')})\\)\\s*$`, 'i'));
  if (!match) return null;
  return match[0].replace(/[()\s]/g, '').toLowerCase();
}

function stripModSuffix(line) {
  const pattern = new RegExp(`\\s*\\((?:${MOD_SUFFIXES.join('|')})\\)\\s*$`, 'gi');
  return line.replace(pattern, '').trim();
}

// Copied mods include the rolled value followed by its range, e.g.
// "Gain 60(55-60)% ...". Trade stat templates only accept the rolled number.
function normalizeModText(line) {
  return String(line ?? '')
    .replace(/(\d+(?:\.\d+)?)\s*\(\s*-?\d+(?:\.\d+)?\s*-\s*-?\d+(?:\.\d+)?\s*\)/g, '$1')
    .trim();
}

// The game appends this note to implicit lines that have no rollable magnitude.
const UNSCALABLE_VALUE_RE = /\s*[—–-]\s*unscalable\s+value\s*$/i;

function stripUnscalableValue(line) {
  return String(line ?? '').replace(UNSCALABLE_VALUE_RE, '').trim();
}

// Keep the displayed range as informational text, e.g. "35-52" from "44(35-52)".
function extractRollRanges(line) {
  const ranges = [];
  const pattern =
    /(\d+(?:\.\d+)?)\s*\(\s*(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)\s*\)/g;
  for (const match of String(line ?? '').matchAll(pattern)) {
    ranges.push(`${match[2]}-${match[3]}`);
  }
  return ranges;
}

// Affix descriptor tails carry mod tags and, on quality-scaled jewellery,
// a note like "34% Increased". The note is not a tag: it tells us that the
// copied value has already been boosted by that much item quality.
function parseDescriptorTail(tail) {
  const tags = [];
  let qualityBoost = null;

  for (const part of String(tail ?? '')
    .split(/\s*[—–-]\s*/)
    .map((value) => value.trim())
    .filter(Boolean)) {
    const quality = part.match(/^(\d+(?:\.\d+)?)\s*%\s*increased$/i);
    if (quality) {
      qualityBoost = Number(quality[1]);
      continue;
    }
    for (const tag of part.split(',')) {
      const clean = tag.trim();
      if (clean) tags.push(clean);
    }
  }

  return { tags, qualityBoost };
}

function applyQualityBoost(value, boost) {
  const number = Number(value);
  const percent = Number(boost);
  if (!Number.isFinite(number) || !Number.isFinite(percent) || percent <= 0) return number;

  const scaled = number * (1 + percent / 100);
  return number >= 0 ? Math.floor(scaled) : Math.ceil(scaled);
}

// Trade exposes "Adds # to # X Damage" as a min/max roll pair, but the useful
// search value is the average damage that roll adds.
function addedDamageAverage(values, statText) {
  if (!/^Adds # to # .*Damage$/i.test(String(statText ?? ''))) return null;
  if (values.length < 2 || values.some((value) => !Number.isFinite(value))) return null;
  return Math.round((values[0] + values[1]) / 2);
}

// Magic item names contain their affix names. Charm descriptors give us those
// names, so the real base type can be recovered from the display name.
function charmBaseTypeFromName(name, mods) {
  let result = String(name ?? '').trim();
  const affixNames = mods
    .map((mod) => mod.modName)
    .filter((value) => typeof value === 'string' && value.trim())
    .sort((a, b) => b.length - a.length);

  for (const affixName of affixNames) {
    const escaped = escapeRegExp(affixName.trim());
    result = result.replace(new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`, 'i'), ' ');
  }
  return result.replace(/\s+/g, ' ').trim();
}

function parseAffixDescriptor(line) {
  const value = String(line ?? '').trim();

  if (ENHANCEMENT_HEADER_RE.test(value)) {
    return { source: 'enhancement', affix: null, sticky: true, key: value };
  }
  if (CORRUPTION_ENHANCEMENT_RE.test(value)) {
    return { source: 'corruption', affix: null, sticky: true, key: value };
  }

  const generic = value.match(DESCRIPTOR_SOURCE_RE);
  if (generic) {
    return { source: generic[1].toLowerCase(), affix: null, sticky: true, key: value };
  }

  const match = value.match(AFFIX_DESCRIPTOR_RE);
  if (!match) return null;
  const tail = parseDescriptorTail(match[5]);
  return {
    key: value,
    source: match[1]?.toLowerCase() ?? null,
    affix: match[2].toLowerCase(),
    name: match[3],
    tier: match[4] ? Number(match[4]) : null,
    tags: tail.tags,
    qualityBoost: tail.qualityBoost,
    // Affix descriptors may cover several stat lines (hybrid affixes), so keep
    // the descriptor until the next descriptor or section boundary.
    sticky: true,
  };
}

function specialStatKind(id) {
  const value = String(id ?? '');
  return SPECIAL_STAT_KINDS.get(value) ?? SPECIAL_STAT_KINDS.get(value.split('.').pop()) ?? null;
}

// The parenthesized hint is essential: without it an implicit line can match
// the explicit variant of the same stat and be silently de-duplicated.
function matchStat(line, statIndex, preferredSource = null) {
  // The descriptor header is authoritative; inline "(implicit)" hints are
  // only a fallback for items copied without one.
  const source = preferredSource ?? modSource(line);
  const preferredGroup = SOURCE_TO_STAT_GROUP[source] ?? 'explicit';
  const clean = stripModSuffix(line);
  if (!clean) return null;

  let best = null;
  let bestScore = -Infinity;

  for (const stat of statIndex) {
    const match = clean.match(stat.regex);
    if (!match) continue;
    const values = match.slice(1).map(Number);
    if (values.length && values.some((value) => !Number.isFinite(value))) continue;

    let score = 0;
    if (stat.type === preferredGroup) score += 10;
    if (String(stat.id ?? '').startsWith(`${preferredGroup}.`)) score += 5;
    if (stat.type === 'pseudo') score -= 5;
    if (score > bestScore) {
      bestScore = score;
      best = { stat, values, source };
    }
  }

  return best;
}

// PoE's trade data does not expose prefix/suffix flags, so classify the common
// explicit affix families from their text. Unknown mods stay "Explicit".
function explicitAffix(text) {
  const value = String(text ?? '').toLowerCase();

  if (/(resistance|resists)/.test(value)) return 'suffix';
  if (/(attack|cast|movement|projectile|totem|mine|trap) speed/.test(value)) return 'suffix';
  if (/critical/.test(value)) return 'suffix';
  if (/(life|mana|energy shield)\s+(regen|regeneration|leech)/.test(value)) return 'suffix';
  if (/(block|suppress|suppression|spell dodge|attack dodge)/.test(value)) return 'suffix';
  if (/(cooldown recovery|item rarity|item quantity)/.test(value)) return 'suffix';
  if (/attribute requirements/.test(value)) return 'suffix';

  if (/to (maximum|max) (life|mana|energy shield|ward|spirit|fire|cold|lightning|chaos)/.test(value)) return 'prefix';
  if (/to (strength|dexterity|intelligence|all attributes)/.test(value)) return 'prefix';
  if (/adds \d+ to \d+ .*damage/.test(value)) return 'prefix';
  if (/increased .*damage/.test(value)) return 'prefix';
  if (/(armour|evasion|energy shield)/.test(value)) return 'prefix';
  if (/accuracy rating/.test(value)) return 'prefix';
  if (/(life|mana) per enemy killed/.test(value)) return 'prefix';

  return null;
}

function rarityGroup(rarity) {
  const value = String(rarity ?? '').toLowerCase();
  if (value.includes('rare')) return 'rare';
  if (value.includes('unique')) return 'unique';
  if (value.includes('magic')) return 'magic';
  if (value.includes('normal')) return 'normal';
  return 'other';
}

function stripAugmentedNote(text) {
  return String(text ?? '')
    .replace(/\s*\((?:augmented|quality)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDamageRange(text) {
  const match = stripAugmentedNote(text).match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const min = Number(match[1]);
  const max = Number(match[2]);
  return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null;
}

function rangeAverage(range) {
  return range ? (range.min + range.max) / 2 : null;
}

// Weapon and defence property lines are not tradeable modifiers, but Trade has
// dedicated Equipment Filters for their derived DPS/speed and defence values.
function parseEquipmentProperties(lines, properties) {
  for (const line of lines) {
    let match = line.match(/^Physical Damage:\s*(.+)$/i);
    if (match) {
      properties.physicalDamage = parseDamageRange(match[1]);
      continue;
    }

    match = line.match(/^Elemental Damage:\s*(.+)$/i);
    if (match) {
      for (const part of match[1].split(',')) {
        const range = stripAugmentedNote(part).match(
          /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)(?:\s*\(([^)]+)\))?$/,
        );
        if (!range) continue;
        properties.elementalDamage.push({
          min: Number(range[1]),
          max: Number(range[2]),
          type: range[3]?.trim().toLowerCase() ?? null,
        });
      }
      continue;
    }

    match = line.match(/^Chaos Damage:\s*(.+)$/i);
    if (match) {
      properties.chaosDamage = parseDamageRange(match[1]);
      continue;
    }

    match = line.match(/^Critical Hit Chance:\s*([+-]?\d+(?:\.\d+)?)%/i);
    if (match) {
      properties.critChance = Number(match[1]);
      continue;
    }

    match = line.match(/^Critical Damage Bonus:\s*([+-]?\d+(?:\.\d+)?)%/i);
    if (match) {
      properties.critDamageBonus = Number(match[1]);
      continue;
    }

    match = line.match(/^Attacks per Second:\s*(\d+(?:\.\d+)?)/i);
    if (match) {
      properties.attacksPerSecond = Number(match[1]);
      continue;
    }

    // Crossbow reload speed is a base property, not a searchable modifier.
    match = line.match(/^Reload Time:\s*(\d+(?:\.\d+)?)/i);
    if (match) {
      properties.reloadTime = Number(match[1]);
      continue;
    }

    // Sceptre Spirit is a base property shown in the Item Filters block.
    match = line.match(/^Spirit:\s*([\d,]+)/i);
    if (match) {
      const value = Number(match[1].replace(/,/g, ''));
      if (Number.isFinite(value)) properties.spirit = value;
      continue;
    }

    match = line.match(
      /^(Armour|Evasion(?: Rating)?|Energy Shield|Runic Ward|Ward):\s*([\d,]+)/i,
    );
    if (match) {
      const value = Number(match[2].replace(/,/g, ''));
      const key =
        /^armour$/i.test(match[1])
          ? 'armour'
          : /^evasion/i.test(match[1])
            ? 'evasion'
            : /^runic ward$/i.test(match[1])
              ? 'runicWard'
              : /^ward$/i.test(match[1])
                ? 'ward'
                : 'energyShield';
      if (Number.isFinite(value)) properties[key] = value;
    }
  }

  const aps = Number(properties.attacksPerSecond);
  const physicalAvg = rangeAverage(properties.physicalDamage);
  const elementalAvg = properties.elementalDamage.reduce(
    (sum, range) => sum + (range.min + range.max) / 2,
    0,
  );
  const chaosAvg = rangeAverage(properties.chaosDamage);
  const hasElemental = properties.elementalDamage.length > 0;

  properties.physicalDps = aps > 0 && physicalAvg != null ? physicalAvg * aps : null;
  properties.elementalDps = aps > 0 && hasElemental ? elementalAvg * aps : null;
  properties.chaosDps = aps > 0 && chaosAvg != null ? chaosAvg * aps : null;

  const parts = [properties.physicalDps, properties.elementalDps, properties.chaosDps].filter(
    (value) => value != null,
  );
  properties.totalDps = parts.length ? parts.reduce((sum, value) => sum + value, 0) : null;
}

// One affix descriptor can cover several stat lines. Keep those lines under a
// single checkbox/badge while preserving every stat id for Trade.
function mergeHybridMods(mods) {
  const merged = [];
  for (const mod of mods) {
    const previous = merged[merged.length - 1];
    const sameAffix =
      previous &&
      mod.descriptorKey &&
      previous.descriptorKey === mod.descriptorKey &&
      mod.affix &&
      previous.affix;

    if (sameAffix) {
      previous.stats.push(...(mod.stats ?? []));
      previous.text = `${previous.text} · ${mod.text}`;
      previous.tags = [...new Set([...previous.tags, ...mod.tags])];
      previous.rollRange = [previous.rollRange, mod.rollRange].filter(Boolean).join(', ') || null;
      previous.key = `${previous.descriptorKey}:${merged.length - 1}`;
      continue;
    }

    merged.push({
      ...mod,
      stats: mod.stats ?? [
        { id: mod.statId, min: mod.min, max: mod.max, text: mod.text },
      ],
    });
  }
  return merged;
}

// Clipboard variants can repeat the item name inside the base-type line.
// Keep only the canonical base, especially for Sceptres and Wands.
function normalizeBaseType(baseType, name, itemClass) {
  let base = String(baseType ?? '').trim();
  if (!base) return null;

  if (name && base.toLowerCase().startsWith(name.toLowerCase())) {
    const stripped = base.slice(name.length).trim();
    if (stripped) base = stripped;
  }

  const isSceptre = /sceptres?/i.test(itemClass);
  const isWand = /wands?/i.test(itemClass);
  if (isSceptre || isWand) {
    const suffix = isSceptre ? 'sceptre' : 'wand';
    const match = base.match(
      new RegExp(`([A-Za-z][\\w'’-]*(?:\\s+[A-Za-z][\\w'’-]*)*\\s+${suffix})$`, 'i'),
    );
    if (match) base = match[1];
  }

  return base || null;
}

function parsePoEItem(raw, statIndex = []) {
  const text = String(raw ?? '');
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const classLine = lines.find((line) => /^Item Class:\s*.+$/i.test(line));
  const rarityLine = lines.find((line) => /^Rarity:\s*.+$/i.test(line));
  if (!classLine || !rarityLine) return null;

  const itemClass = classLine.replace(/^Item Class:\s*/i, '').trim();
  const isCharm = /^charms?$/i.test(itemClass);
  const rarity = rarityLine.replace(/^Rarity:\s*/i, '').trim();
  const group = rarityGroup(rarity);

  const separators = [];
  lines.forEach((line, index) => {
    if (/^-{4,}$/.test(line)) separators.push(index);
  });

  const firstSeparator = separators[0] ?? lines.length;
  const rarityIndex = lines.indexOf(rarityLine);
  const nameLines = lines
    .slice(rarityIndex + 1, firstSeparator)
    .filter((line) => line && !/^Requirements?:/i.test(line));

  let name = null;
  let baseType = null;
  if (group === 'rare' || group === 'unique') {
    name = nameLines[0] ?? null;
    baseType = normalizeBaseType(nameLines[1], name, itemClass);
  } else {
    baseType = normalizeBaseType(nameLines[0], null, itemClass);
    name = group === 'other' ? baseType : null;
  }

  const sections = [];
  let start = 0;
  for (const separator of separators) {
    sections.push(lines.slice(start, separator));
    start = separator + 1;
  }
  sections.push(lines.slice(start));

  let ilvl = null;
  let requiredLevel = null;
  let stackSize = null;
  let quality = null;
  let sockets = null;
  let gemLevel = null;
  let corrupted = false;
  let twiceCorrupted = false;
  let unidentified = false;
  const properties = {
    physicalDamage: null,
    elementalDamage: [],
    chaosDamage: null,
    critChance: null,
    critDamageBonus: null,
    attacksPerSecond: null,
    reloadTime: null,
    spirit: null,
    physicalDps: null,
    elementalDps: null,
    chaosDps: null,
    totalDps: null,
    armour: null,
    evasion: null,
    energyShield: null,
    ward: null,
    runicWard: null,
  };
  const mods = [];
  const seenStats = new Set();
  let pendingDescriptor = null;
  let sawDescriptor = false;

  for (const section of sections) {
    pendingDescriptor = null;
    for (const line of section) {
      if (!line) continue;

      const ilvlMatch = line.match(/^Item Level:\s*(\d+)/i);
      if (ilvlMatch) {
        ilvl = Number(ilvlMatch[1]);
        continue;
      }
      const reqMatch = line.match(/^Requires?:\s*Level\s+(\d+)/i);
      if (reqMatch) {
        requiredLevel = Number(reqMatch[1]);
        continue;
      }
      const stackMatch = line.match(/^Stack Size:\s*(\d+)(?:\/(\d+))?/i);
      if (stackMatch) {
        stackSize = Number(stackMatch[1]);
        continue;
      }
      const qualityMatch = line.match(/^Quality(?:\s*\([^)]*\))?:\s*\+?(\d+)%/i);
      if (qualityMatch) {
        quality = Number(qualityMatch[1]);
        continue;
      }
      const socketsMatch = line.match(/^Sockets:\s*(.+)$/i);
      if (socketsMatch) {
        sockets = socketsMatch[1].trim();
        continue;
      }
      const gemMatch = line.match(/^Level:\s*(\d+)/i);
      if (gemMatch && /gem/i.test(itemClass)) {
        gemLevel = Number(gemMatch[1]);
        continue;
      }
      if (/^Twice\s+Corrupted$/i.test(line)) {
        twiceCorrupted = true;
        corrupted = true;
        continue;
      }
      if (/^Corrupted$/i.test(line)) {
        corrupted = true;
        continue;
      }
      if (/^Unidentified$/i.test(line)) {
        unidentified = true;
        continue;
      }
      if (/^(Fractured Item|Mirrored)$/i.test(line)) {
        continue;
      }
      const descriptor = parseAffixDescriptor(line);
      if (descriptor) {
        pendingDescriptor = descriptor;
        sawDescriptor = true;
        continue;
      }

      // Unknown { ... } lines are section labels/plain text, never modifiers.
      if (/^\{.*\}$/.test(line)) {
        pendingDescriptor = null;
        continue;
      }

      if ((name && line === name) || (baseType && line === baseType)) {
        pendingDescriptor = null;
        continue;
      }

      // Flavour text is decorative and must not become a checkbox.
      if (/(\.\.\.|…)\s*$/.test(line) && !/\d/.test(line)) {
        pendingDescriptor = null;
        continue;
      }

      // Charm duration, charge counters and the base effect are properties of
      // the base type. Once the base type is known they are static, so they
      // must not become searchable modifiers.
      if (
        isCharm &&
        (/^Lasts\s+\d+\s+Seconds?$/i.test(line) ||
          /^Consumes\s+\d+\s+of\s+\d+(?:\s*\([^)]*\))?\s+Charges?\s+on\s+use$/i.test(line) ||
          /^Currently\s+has\s+\d+\s+Charges?$/i.test(line) ||
          (!sawDescriptor && /^Grants\b/i.test(line)))
      ) {
        pendingDescriptor = null;
        continue;
      }

      if (
        /^(Item Class|Rarity|Requires?|Requirements?|Properties|Note):/i.test(line) ||
        /^(Physical Damage|Elemental Damage|Chaos Damage|Critical Hit Chance|Critical Damage Bonus|Attacks per Second|Attack Speed|Weapon Range|Armour|Evasion(?: Rating)?|Energy Shield|Runic Ward|Ward|Block Chance|Maximum Life|Maximum Mana|Spirit|Reload Time|Quality|Stack Size):/i.test(
          line,
        ) ||
        /^-{4,}$/.test(line)
      ) {
        pendingDescriptor = null;
        continue;
      }

      const normalized = normalizeModText(line);
      const displayText = stripUnscalableValue(normalized);
      const lineSource = modSource(line);
      const descriptorSource = pendingDescriptor?.source ?? lineSource ?? null;
      const matched = matchStat(displayText, statIndex, descriptorSource);

      // Unique-item lore is decorative. Without a numeric roll, a stat match,
      // or an explicit source hint it is not a modifier.
      if (!matched && !pendingDescriptor && !lineSource && !/\d/.test(displayText)) {
        pendingDescriptor = null;
        continue;
      }

      const statId = matched?.stat?.id ?? null;
      const source = matched?.source ?? descriptorSource;
      const affix = pendingDescriptor?.affix ?? (source ? null : explicitAffix(displayText));
      const descriptorScope = pendingDescriptor?.key ? `:${pendingDescriptor.key}` : '';
      const dedupeKey = statId
        ? `${source ?? 'explicit'}:${statId}${descriptorScope}`
        : `display:${source ?? 'explicit'}:${displayText}${descriptorScope}`;

      if (seenStats.has(dedupeKey)) {
        if (!pendingDescriptor?.sticky) pendingDescriptor = null;
        continue;
      }
      seenStats.add(dedupeKey);

      const text = stripModSuffix(displayText);
      const rollRanges = extractRollRanges(line);
      const qualityBoost = Number(pendingDescriptor?.qualityBoost);
      const values = (matched?.values ?? []).map((value) =>
        applyQualityBoost(value, qualityBoost),
      );
      const damageAverage = addedDamageAverage(values, matched?.stat?.text);
      const min = damageAverage != null ? damageAverage : values.length ? values[0] : null;
      const max = values.length > 1 ? values[1] : values[0] ?? null;
      mods.push({
        id: statId,
        statId,
        key: `${dedupeKey}:${mods.length}`,
        descriptorKey: pendingDescriptor?.key ?? null,
        text,
        type: matched?.stat?.type ?? null,
        source,
        affix,
        modName: pendingDescriptor?.name ?? null,
        tier: pendingDescriptor?.tier ?? null,
        tags: pendingDescriptor?.tags ?? [],
        qualityBoost: Number.isFinite(qualityBoost) && qualityBoost > 0 ? qualityBoost : null,
        rollRange: rollRanges.length ? rollRanges.join(', ') : null,
        kind: statId ? specialStatKind(statId) : null,
        stats: [{ id: statId, min, max, text }],
        min,
        max,
      });
      if (!pendingDescriptor?.sticky) pendingDescriptor = null;
    }
  }

  parseEquipmentProperties(lines, properties);

  if (isCharm && group !== 'unique' && baseType && mods.length) {
    baseType = charmBaseTypeFromName(baseType, mods);
  }

  return {
    name,
    baseType,
    itemClass,
    rarity,
    rarityGroup: group,
    ilvl,
    requiredLevel,
    stackSize,
    quality,
    sockets,
    gemLevel,
    corrupted,
    twiceCorrupted,
    unidentified,
    properties,
    mods: mergeHybridMods(mods),
    raw: text,
  };
}

module.exports = {
  copyItemFromGame,
  parsePoEItem,
  statTemplateToRegExp,
  explicitAffix,
  looksLikeItem,
  MOD_SUFFIXES,
};
