const UA = 'Mozilla/5.0';
const BASE_URL = 'https://www.craftofexile.com/';

async function loadJson(path) {
  const response = await fetch(BASE_URL + path, { headers: { 'user-agent': UA } });
  const text = await response.text();
  return JSON.parse(text.slice(text.indexOf('=') + 1));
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

async function main() {
  const [data, lang] = await Promise.all([
    loadJson('json/poe2/main/poec_data.json'),
    loadJson('json/poe2/lang/poec_lang.us.json'),
  ]);

  const baseId = data.bases.seq.find((base) => base.name_base === 'Warstaff').id_base;
  const groups = new Map(
    data.mgroups.seq.map((group) => [group.id_mgroup, group.name_mgroup]),
  );
  const mods = data.modifiers.seq.filter(
    (mod) => mod.affix === 'prefix' && (data.modbases[mod.id_modifier] ?? []).includes(baseId),
  );

  const byGroup = new Map();
  for (const mod of mods) {
    const group = groups.get(mod.id_mgroup) ?? `mgroup ${mod.id_mgroup}`;
    if (!byGroup.has(group)) byGroup.set(group, []);
    const tiers = data.tiers[mod.id_modifier]?.[baseId] ?? [];
    const rows = tiers.map((tier, index) => ({
      name: lang.mod?.[mod.id_modifier] ?? mod.name_modifier,
      id: mod.id_modifier,
      tier: tiers.length - index,
      ilvl: Number(tier.ilvl),
      weight: Number(tier.weighting),
      values: formatValues(tier.nvalues),
    }));
    byGroup.get(group).push(...rows);
  }

  const markdown = [];
  for (const [group, rows] of byGroup) {
    markdown.push(`\n## ${group} — ${new Set(rows.map((row) => row.id)).size} mods / ${rows.length} tiers`);
    let currentId = null;
    for (const row of rows) {
      if (row.id !== currentId) {
        currentId = row.id;
        markdown.push(`\n### ${row.name} (id ${row.id})`);
        markdown.push('| Тир | ilvl | Вес | Значения |');
        markdown.push('|---:|---:|---:|---|');
      }
      markdown.push(`| ${row.tier} | ${row.ilvl} | ${row.weight} | ${row.values} |`);
    }
  }

  console.log(`BASE=${baseId} MODS=${mods.length} TIERS=${[...byGroup.values()].reduce((n, rows) => n + rows.length, 0)}`);
  console.log(markdown.join('\n'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
