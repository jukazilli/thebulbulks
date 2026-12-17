import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BODY_PARTS,
  BODY_CALLOUTS,
  PART_KEYS,
  SLUG_TO_PART,
  ACTIVE_SLUGS,
  DISABLED_SLUGS,
  isValidPartSide,
  parseCm,
  formatCm,
  formatDeltaCm,
  formatTickerDelta,
  summarizeParts,
  buildHighlighterData,
  summarizeMeasurementsForMcp
} from '../lib/measurements.mjs';

test('parseCm and formatCm handle Brazilian decimals and bounds safely', () => {
  assert.equal(parseCm('39,5'), 395);
  assert.equal(parseCm('104'), 1040);
  assert.equal(parseCm('39.25'), 393);
  assert.equal(parseCm('5,0'), 50);
  assert.equal(parseCm('300'), 3000);
  assert.equal(parseCm('4,9'), null);
  assert.equal(parseCm('300,1'), null);
  assert.equal(parseCm('abc'), null);
  assert.equal(parseCm(''), null);
  assert.equal(formatCm(395), '39,5');
  assert.equal(formatDeltaCm(8), '+0,8 cm');
  assert.equal(formatDeltaCm(-5), '−0,5 cm');
  assert.equal(formatDeltaCm(0), '0,0 cm');
});

test('9 body regions and valid sides cover front and back SVG slugs without overlapping disabled parts', () => {
  assert.equal(BODY_PARTS.length, 9);
  assert.deepEqual(PART_KEYS, ['shoulders', 'chest', 'arm', 'forearm', 'waist', 'abdomen', 'glutes', 'thigh', 'calf']);
  assert.equal(isValidPartSide('chest', 'center'), true);
  assert.equal(isValidPartSide('chest', 'left'), false);
  assert.equal(isValidPartSide('arm', 'left'), true);
  assert.equal(isValidPartSide('arm', 'right'), true);
  assert.equal(isValidPartSide('arm', 'center'), false);
  assert.equal(isValidPartSide('unknown', 'center'), false);
  assert.equal(SLUG_TO_PART.chest, 'chest');
  assert.equal(SLUG_TO_PART.biceps, 'arm');
  assert.equal(SLUG_TO_PART.triceps, 'arm');
  assert.equal(SLUG_TO_PART.gluteal, 'glutes');
  assert.equal(SLUG_TO_PART.calves, 'calf');
  for (const s of DISABLED_SLUGS) assert.equal(ACTIVE_SLUGS.includes(s), false);
});

test('summarizeParts and summarizeMeasurementsForMcp compute deltas and bilateral asymmetry accurately', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const rows = [
    { id: '1', part: 'chest', side: 'center', value_mm: 1032, measured_at: '2026-12-01T12:00:00Z', note: '' },
    { id: '2', part: 'chest', side: 'center', value_mm: 1040, measured_at: '2026-12-17T12:00:00Z', note: '' },
    { id: '3', part: 'arm', side: 'left', value_mm: 388, measured_at: '2026-12-01T12:00:00Z', note: '' },
    { id: '4', part: 'arm', side: 'left', value_mm: 392, measured_at: '2026-12-17T12:00:00Z', note: '' },
    { id: '5', part: 'arm', side: 'right', value_mm: 395, measured_at: '2026-12-17T12:00:00Z', note: '' }
  ];
  const s = summarizeParts(rows, 30, now);
  assert.equal(s.chest.latest.value_mm, 1040);
  assert.equal(s.chest.deltaMm, 8);
  assert.equal(s.arm.left.latest.value_mm, 392);
  assert.equal(s.arm.left.deltaMm, 4);
  assert.equal(s.arm.right.latest.value_mm, 395);
  assert.equal(s.arm.right.deltaMm, null);
  assert.equal(s.arm.asymmetryMm, 3);

  const data = buildHighlighterData(s, 'arm', 'left');
  const bicepsItem = data.find(d => d.slug === 'biceps');
  assert.equal(bicepsItem.side, 'left');
  assert.equal(bicepsItem.styles.fill, '#3a6294');
  const chestItem = data.find(d => d.slug === 'chest');
  assert.equal(chestItem.styles.fill, '#26394f');

  const mcp = summarizeMeasurementsForMcp(rows, 30, now);
  assert.equal(mcp.total_registros, 5);
  const armMcp = mcp.por_regiao.find(r => r.chave === 'arm');
  assert.equal(armMcp.esquerdo_cm, 39.2);
  assert.equal(armMcp.direito_cm, 39.5);
  assert.equal(armMcp.diferenca_cm, 0.3);
  const calfMcp = mcp.por_regiao.find(r => r.chave === 'calf');
  assert.equal(calfMcp.esquerdo_cm, null);
});

test('lastDeltaMm tracks last-vs-previous across gaps, formatTickerDelta formats arrows, and BODY_CALLOUTS covers all 9 regions', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const rows = [
    { id: '1', part: 'waist', side: 'center', value_mm: 860, measured_at: '2026-09-01T12:00:00Z', note: '' },
    { id: '2', part: 'waist', side: 'center', value_mm: 845, measured_at: '2026-12-17T12:00:00Z', note: '' },
    { id: '3', part: 'arm', side: 'left', value_mm: 375, measured_at: '2026-08-01T12:00:00Z', note: '' },
    { id: '4', part: 'arm', side: 'left', value_mm: 380, measured_at: '2026-12-17T12:00:00Z', note: '' },
    { id: '5', part: 'arm', side: 'right', value_mm: 370, measured_at: '2026-08-01T12:00:00Z', note: '' },
    { id: '6', part: 'arm', side: 'right', value_mm: 370, measured_at: '2026-12-17T12:00:00Z', note: '' }
  ];
  const s = summarizeParts(rows, 30, now);
  assert.equal(s.waist.deltaMm, null);
  assert.equal(s.waist.lastDeltaMm, -15);
  assert.equal(s.arm.left.lastDeltaMm, 5);
  assert.equal(s.arm.right.lastDeltaMm, 0);

  assert.deepEqual(formatTickerDelta(5), { direction: 'up', arrow: '▲', text: '0,5' });
  assert.deepEqual(formatTickerDelta(-15), { direction: 'down', arrow: '▼', text: '1,5' });
  assert.equal(formatTickerDelta(0), null);
  assert.equal(formatTickerDelta(null), null);

  const covered = new Set([...BODY_CALLOUTS.front, ...BODY_CALLOUTS.back].map(c => c.key));
  for (const key of PART_KEYS) assert.ok(covered.has(key), `Missing callout for ${key}`);
});
