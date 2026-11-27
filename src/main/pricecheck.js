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
];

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

function stripModSuffix(line) {
  const pattern = new RegExp(`\\s*\\((?:${MOD_SUFFIXES.join('|')})\\)\\s*$`, 'gi');
  return line.replace(pattern, '').trim();
}

function specialStatKind(id) {
  const value = String(id ?? '');
  return SPECIAL_STAT_KINDS.get(value) ?? SPECIAL_STAT_KINDS.get(value.split('.').pop()) ?? null;
}

function matchStat(line, statIndex) {
  const clean = stripModSuffix(line);
  if (!clean) return null;

  for (const stat of statIndex) {
    const match = clean.match(stat.regex);
    if (!match) continue;
    const values = match.slice(1).map(Number);
    if (values.length && values.some((value) => !Number.isFinite(value))) continue;
    return { stat, values };
  }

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

function parsePoEItem(raw, statIndex = []) {
  const text = String(raw ?? '');
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const classLine = lines.find((line) => /^Item Class:\s*.+$/i.test(line));
  const rarityLine = lines.find((line) => /^Rarity:\s*.+$/i.test(line));
  if (!classLine || !rarityLine) return null;

  const itemClass = classLine.replace(/^Item Class:\s*/i, '').trim();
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
    baseType = nameLines[1] ?? null;
  } else {
    baseType = nameLines[0] ?? null;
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
  let stackSize = null;
  let quality = null;
  let sockets = null;
  let gemLevel = null;
  let corrupted = false;
  let unidentified = false;
  const mods = [];
  const seenStats = new Set();

  for (const section of sections) {
    for (const line of section) {
      if (!line) continue;

      const ilvlMatch = line.match(/^Item Level:\s*(\d+)/i);
      if (ilvlMatch) {
        ilvl = Number(ilvlMatch[1]);
        continue;
      }
      const stackMatch = line.match(/^Stack Size:\s*(\d+)(?:\/(\d+))?/i);
      if (stackMatch) {
        stackSize = Number(stackMatch[1]);
        continue;
      }
      const qualityMatch = line.match(/^Quality:\s*\+?(\d+)%/i);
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
      if (/^Corrupted$/i.test(line)) {
        corrupted = true;
        continue;
      }
      if (/^Unidentified$/i.test(line)) {
        unidentified = true;
        continue;
      }
      if (
        /^(Item Class|Rarity|Requirements?|Properties|Note):/i.test(line) ||
        /^-{4,}$/.test(line)
      ) {
        continue;
      }

      const matched = matchStat(line, statIndex);
      if (!matched || seenStats.has(matched.stat.id)) continue;
      seenStats.add(matched.stat.id);

      const values = matched.values;
      mods.push({
        id: matched.stat.id,
        text: stripModSuffix(line),
        type: matched.stat.type ?? null,
        kind: specialStatKind(matched.stat.id),
        min: values[0],
        max: values.length > 1 ? values[1] : values[0],
      });
    }
  }

  return {
    name,
    baseType,
    itemClass,
    rarity,
    rarityGroup: group,
    ilvl,
    stackSize,
    quality,
    sockets,
    gemLevel,
    corrupted,
    unidentified,
    mods,
    raw: text,
  };
}

module.exports = {
  copyItemFromGame,
  parsePoEItem,
  statTemplateToRegExp,
  looksLikeItem,
  MOD_SUFFIXES,
};
