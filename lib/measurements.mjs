export const BODY_PARTS = [
  { key: 'shoulders', label: 'Ombros', shortLabel: 'Ombros', bilateral: false, views: ['front', 'back'], slugs: ['deltoids'] },
  { key: 'chest', label: 'Peitoral', shortLabel: 'Peitoral', bilateral: false, views: ['front'], slugs: ['chest'] },
  { key: 'arm', label: 'Braço (Bíceps)', shortLabel: 'Braço', bilateral: true, views: ['front', 'back'], slugs: ['biceps', 'triceps'] },
  { key: 'forearm', label: 'Antebraço', shortLabel: 'Antebraço', bilateral: true, views: ['front', 'back'], slugs: ['forearm'] },
  { key: 'waist', label: 'Cintura', shortLabel: 'Cintura', bilateral: false, views: ['front'], slugs: ['obliques'] },
  { key: 'abdomen', label: 'Abdômen', shortLabel: 'Abdômen', bilateral: false, views: ['front'], slugs: ['abs'] },
  { key: 'glutes', label: 'Glúteo / Quadril', shortLabel: 'Glúteo', bilateral: false, views: ['back'], slugs: ['gluteal'] },
  { key: 'thigh', label: 'Coxa', shortLabel: 'Coxa', bilateral: true, views: ['front', 'back'], slugs: ['quadriceps', 'hamstring', 'adductors'] },
  { key: 'calf', label: 'Panturrilha', shortLabel: 'Panturrilha', bilateral: true, views: ['back', 'front'], slugs: ['calves'] }
];

export const BODY_CALLOUTS = {
  front: [
    { key: 'shoulders', side: 'left', ax: 144, ay: 106, ly: 68 },
    { key: 'arm', side: 'left', ax: 142, ay: 134, ly: 146 },
    { key: 'waist', side: 'left', ax: 158, ay: 164, ly: 226 },
    { key: 'thigh', side: 'left', ax: 163, ay: 232, ly: 306 },
    { key: 'chest', side: 'right', ax: 193, ay: 118, ly: 92 },
    { key: 'forearm', side: 'right', ax: 226, ay: 164, ly: 178 },
    { key: 'abdomen', side: 'right', ax: 185, ay: 170, ly: 264 }
  ],
  back: [
    { key: 'shoulders', side: 'left', ax: 144, ay: 106, ly: 76 },
    { key: 'forearm', side: 'left', ax: 133, ay: 164, ly: 176 },
    { key: 'thigh', side: 'left', ax: 163, ay: 234, ly: 278 },
    { key: 'arm', side: 'right', ax: 218, ay: 134, ly: 122 },
    { key: 'glutes', side: 'right', ax: 193, ay: 198, ly: 220 },
    { key: 'calf', side: 'right', ax: 198, ay: 296, ly: 326 }
  ]
};

export const PART_KEYS = BODY_PARTS.map(p => p.key);
export const PART_BY_KEY = Object.fromEntries(BODY_PARTS.map(p => [p.key, p]));
export const SLUG_TO_PART = Object.fromEntries(BODY_PARTS.flatMap(p => p.slugs.map(slug => [slug, p.key])));
export const ACTIVE_SLUGS = Object.keys(SLUG_TO_PART);
export const DISABLED_SLUGS = ['head', 'hair', 'neck', 'trapezius', 'upper-back', 'lower-back', 'hands', 'knees', 'tibialis', 'ankles', 'feet'];

export function isValidPartSide(part, side) {
  const meta = PART_BY_KEY[part];
  if (!meta) return false;
  return meta.bilateral ? (side === 'left' || side === 'right') : side === 'center';
}

export function parseCm(value) {
  const s = String(value ?? '').trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const mm = Math.round(Number(s) * 10);
  return Number.isFinite(mm) && mm >= 50 && mm <= 3000 ? mm : null;
}

export const formatCm = mm =>
  new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(mm / 10);

export function formatDeltaCm(diffMm) {
  if (diffMm === null || diffMm === undefined) return '';
  if (diffMm === 0) return '0,0 cm';
  return (diffMm > 0 ? '+' : '−') + formatCm(Math.abs(diffMm)) + ' cm';
}

export function formatTickerDelta(diffMm) {
  if (diffMm === null || diffMm === undefined || diffMm === 0) return null;
  return {
    direction: diffMm > 0 ? 'up' : 'down',
    arrow: diffMm > 0 ? '▲' : '▼',
    text: formatCm(Math.abs(diffMm))
  };
}

export function sortedMeasurements(rows) {
  return [...rows].sort((a, b) => Date.parse(b.measured_at) - Date.parse(a.measured_at) || String(b.id).localeCompare(String(a.id)));
}

export function filterMeasurements(rows, days, now = Date.now()) {
  const sorted = sortedMeasurements(rows);
  if (!days) return sorted.reverse();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  return sorted.filter(r => Date.parse(r.measured_at) >= start.getTime() && Date.parse(r.measured_at) <= now).reverse();
}

export function summarizeParts(rows, periodDays = 30, now = Date.now()) {
  const out = {};
  for (const part of BODY_PARTS) {
    const partRows = rows.filter(r => r.part === part.key);
    if (!part.bilateral) {
      const entries = sortedMeasurements(partRows);
      const filtered = filterMeasurements(entries, periodDays, now);
      const latest = entries[0] || null;
      const deltaMm = filtered.length > 1 ? filtered.at(-1).value_mm - filtered[0].value_mm : null;
      const lastDeltaMm = entries.length > 1 ? entries[0].value_mm - entries[1].value_mm : null;
      out[part.key] = { part, latest, deltaMm, lastDeltaMm, entries, filtered, latestAt: latest?.measured_at || null };
    } else {
      const leftEntries = sortedMeasurements(partRows.filter(r => r.side === 'left'));
      const rightEntries = sortedMeasurements(partRows.filter(r => r.side === 'right'));
      const leftFiltered = filterMeasurements(leftEntries, periodDays, now);
      const rightFiltered = filterMeasurements(rightEntries, periodDays, now);
      const leftLatest = leftEntries[0] || null;
      const rightLatest = rightEntries[0] || null;
      const leftDelta = leftFiltered.length > 1 ? leftFiltered.at(-1).value_mm - leftFiltered[0].value_mm : null;
      const rightDelta = rightFiltered.length > 1 ? rightFiltered.at(-1).value_mm - rightFiltered[0].value_mm : null;
      const leftLastDelta = leftEntries.length > 1 ? leftEntries[0].value_mm - leftEntries[1].value_mm : null;
      const rightLastDelta = rightEntries.length > 1 ? rightEntries[0].value_mm - rightEntries[1].value_mm : null;
      const asymmetryMm = leftLatest && rightLatest ? Math.abs(leftLatest.value_mm - rightLatest.value_mm) : null;
      const allEntries = sortedMeasurements(partRows);
      out[part.key] = {
        part,
        entries: allEntries,
        left: { latest: leftLatest, deltaMm: leftDelta, lastDeltaMm: leftLastDelta, entries: leftEntries, filtered: leftFiltered },
        right: { latest: rightLatest, deltaMm: rightDelta, lastDeltaMm: rightLastDelta, entries: rightEntries, filtered: rightFiltered },
        asymmetryMm,
        latestAt: allEntries[0]?.measured_at || null
      };
    }
  }
  return out;
}

export function buildHighlighterData(summary, selectedPart = null, selectedSide = null) {
  const out = DISABLED_SLUGS.map(slug => ({
    slug,
    styles: { fill: '#171a20', stroke: '#232833', strokeWidth: 0.6 }
  }));

  for (const part of BODY_PARTS) {
    const s = summary?.[part.key];
    const isSelected = selectedPart === part.key;
    const selectedStyle = { fill: '#3a6294', stroke: '#80b5ff', strokeWidth: 1.8 };
    const recordedStyle = { fill: '#26394f', stroke: '#80b5ff', strokeWidth: 1.2 };
    const idleStyle = { fill: '#232832', stroke: '#3b4454', strokeWidth: 0.9 };

    if (!part.bilateral) {
      const styles = isSelected ? selectedStyle : s?.latest ? recordedStyle : idleStyle;
      for (const slug of part.slugs) out.push({ slug, styles });
      continue;
    }

    const hasLeft = !!s?.left?.latest;
    const hasRight = !!s?.right?.latest;
    for (const slug of part.slugs) {
      if (isSelected && (selectedSide === 'left' || selectedSide === 'right')) {
        out.push({ slug, side: selectedSide, styles: selectedStyle });
      } else if (isSelected) {
        out.push({ slug, styles: selectedStyle });
      } else if (hasLeft && hasRight) {
        out.push({ slug, styles: recordedStyle });
      } else if (hasLeft) {
        out.push({ slug, side: 'left', styles: recordedStyle });
      } else if (hasRight) {
        out.push({ slug, side: 'right', styles: recordedStyle });
      } else {
        out.push({ slug, styles: idleStyle });
      }
    }
  }

  return out;
}

export function summarizeMeasurementsForMcp(rows, periodDays = 30, now = Date.now()) {
  const summary = summarizeParts(rows, periodDays, now);
  return {
    total_registros: rows.length,
    por_regiao: BODY_PARTS.map(part => {
      const s = summary[part.key];
      if (!part.bilateral) {
        return {
          chave: part.key,
          regiao: part.label,
          bilateral: false,
          ultimo_cm: s.latest ? Number((s.latest.value_mm / 10).toFixed(1)) : null,
          variacao_periodo_cm: s.deltaMm !== null ? Number((s.deltaMm / 10).toFixed(1)) : null,
          ultima_data: s.latestAt,
          registros: s.entries.length
        };
      }
      return {
        chave: part.key,
        regiao: part.label,
        bilateral: true,
        esquerdo_cm: s.left.latest ? Number((s.left.latest.value_mm / 10).toFixed(1)) : null,
        direito_cm: s.right.latest ? Number((s.right.latest.value_mm / 10).toFixed(1)) : null,
        diferenca_cm: s.asymmetryMm !== null ? Number((s.asymmetryMm / 10).toFixed(1)) : null,
        variacao_esquerdo_cm: s.left.deltaMm !== null ? Number((s.left.deltaMm / 10).toFixed(1)) : null,
        variacao_direito_cm: s.right.deltaMm !== null ? Number((s.right.deltaMm / 10).toFixed(1)) : null,
        ultima_data: s.latestAt,
        registros: s.entries.length
      };
    })
  };
}
