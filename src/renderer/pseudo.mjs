// Pseudo stats are computed from the item's real modifiers. The IDs and the
// English stat text are the official Trade 2 ones from /api/trade2/data/stats.
// Only UI chrome is translated; stat text and trade slugs stay English.

export const PSEUDO_DEFS = [
  {
    id: 'pseudo.pseudo_total_elemental_resistance',
    group: 'elemental',
    label: 'Total Elemental Resistance',
  },
  {
    id: 'pseudo.pseudo_total_fire_resistance',
    group: 'fire',
    label: 'Total Fire Resistance',
  },
  {
    id: 'pseudo.pseudo_total_cold_resistance',
    group: 'cold',
    label: 'Total Cold Resistance',
  },
  {
    id: 'pseudo.pseudo_total_lightning_resistance',
    group: 'lightning',
    label: 'Total Lightning Resistance',
  },
  {
    id: 'pseudo.pseudo_total_all_elemental_resistances',
    group: 'allElemental',
    label: 'Total to all Elemental Resistances',
  },
  {
    id: 'pseudo.pseudo_total_chaos_resistance',
    group: 'chaos',
    label: 'Total Chaos Resistance',
  },
  {
    id: 'pseudo.pseudo_total_resistance',
    group: 'total',
    label: 'Total Resistance',
  },
  {
    id: 'pseudo.pseudo_total_life',
    group: 'life',
    label: 'Total maximum Life',
  },
];

// Keyed by the numeric suffix after stripping the source prefix, e.g.
// explicit.stat_3372524247 -> stat_3372524247. A resistance that covers two
// elements is counted twice in Total Resistance; all-elemental counts three
// times in both Total Elemental and Total Resistance. Flat life is summed once.
const PSEUDO_WEIGHTS = {
  // Single elemental resistances.
  stat_3372524247: { fire: 1, elemental: 1, total: 1 }, // Fire
  stat_4220027924: { cold: 1, elemental: 1, total: 1 }, // Cold
  stat_1671376347: { lightning: 1, elemental: 1, total: 1 }, // Lightning

  // Chaos only contributes to the all-sources total, not elemental.
  stat_2923486259: { chaos: 1, total: 1 },

  // +X% to all Elemental Resistances = +X to each of fire/cold/lightning.
  stat_2901986750: {
    fire: 1,
    cold: 1,
    lightning: 1,
    elemental: 3,
    allElemental: 1,
    total: 3,
  },

  // Dual elemental resistances.
  stat_3441501978: { fire: 1, lightning: 1, elemental: 2, total: 2 },
  stat_4277795662: { cold: 1, lightning: 1, elemental: 2, total: 2 },
  stat_2915988346: { fire: 1, cold: 1, elemental: 2, total: 2 },

  // Elemental + Chaos: one elemental unit, two total resistance units.
  stat_378817135: { fire: 1, elemental: 1, total: 2 },
  stat_3465022881: { lightning: 1, elemental: 1, total: 2 },
  stat_3393628375: { cold: 1, elemental: 1, total: 2 },

  // Flat maximum Life, from any source (including desecrated prefixes).
  stat_3299347043: { life: 1 },
};

export function normalizeStatId(statId) {
  return String(statId ?? '').replace(/^[a-z_]+\./, '');
}

export function pseudoValueKey(pseudoId) {
  return `pseudo:${pseudoId}`;
}

function numericValue(raw, fallback) {
  if (raw === '' || raw === null || raw === undefined) {
    const number = Number(fallback);
    return Number.isFinite(number) ? number : null;
  }
  const number = Number(raw);
  return Number.isFinite(number) ? number : null;
}

export function modStatValue(mod, stat, index, values) {
  const key = mod.key ?? mod.id;
  const overrideKey = index === 0 ? key : `${key}:${index}`;
  return numericValue(values?.[overrideKey], stat.min);
}

export function buildPseudoMods(item, values = {}) {
  const contributions = new Map();

  for (const mod of item?.mods ?? []) {
    const key = mod.key ?? mod.id;
    // Trade computes pseudo stats from the whole item, including implicits.
    // Only duplicate parser artefacts are excluded; the per-mod checkbox is
    // irrelevant here and is used again only when the pseudo row is turned off.
    if (mod.kind === 'duplicate') continue;

    const modStats =
      Array.isArray(mod.stats) && mod.stats.length
        ? mod.stats
        : [{ id: mod.statId ?? mod.id, min: mod.min }];

    modStats.forEach((stat, index) => {
      const statId = stat?.id ?? stat?.statId ?? mod.statId ?? mod.id;
      if (!statId) return;
      const weights = PSEUDO_WEIGHTS[normalizeStatId(statId)];
      if (!weights) return;
      const value = modStatValue(mod, stat, index, values);
      if (value === null) return;

      for (const [group, weight] of Object.entries(weights)) {
        if (!contributions.has(group)) {
          contributions.set(group, { total: 0, keys: new Set(), statIds: new Set(), sources: [] });
        }
        const entry = contributions.get(group);
        entry.total += value * weight;
        entry.keys.add(key);
        entry.statIds.add(statId);
        entry.sources.push(`${stat.text || mod.text} ×${weight}`);
      }
    });
  }

  return PSEUDO_DEFS.filter((definition) => contributions.has(definition.group)).map(
    (definition) => {
      const entry = contributions.get(definition.group);
      return {
        id: definition.id,
        key: pseudoValueKey(definition.id),
        label: definition.label,
        value: entry.total,
        contributorKeys: [...entry.keys],
        contributorStatIds: [...entry.statIds],
        sources: entry.sources,
      };
    },
  );
}
