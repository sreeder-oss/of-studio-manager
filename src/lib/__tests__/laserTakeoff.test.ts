import { describe, it, expect } from 'vitest';
import {
  parseImperialLengthFt,
  formatFeetInches,
  parseVoiceUtterance,
  computeAreaTotals,
  computeTakeoffTotals,
  buildEstimateHandoff,
  formatTakeoffForProjectNotes,
  type TakeoffArea,
} from '@/lib/laserTakeoff';

describe('Voice-First Laser Takeoff engine (AMES 60M)', () => {
  it('parses feet+inches, decimal feet, inches-only, and spoken words accurately', () => {
    expect(parseImperialLengthFt('14 feet 6 inches')).toBe(14.5);
    expect(parseImperialLengthFt("14' 6\"")).toBe(14.5);
    expect(parseImperialLengthFt('fourteen foot six')).toBe(14.5);
    expect(parseImperialLengthFt('12 point 5 feet')).toBe(12.5);
    expect(parseImperialLengthFt('24 inches')).toBe(2);
    expect(parseImperialLengthFt('six and a half feet')).toBe(6.5);
  });

  it('formats decimal feet back to clean imperial feet-inches', () => {
    expect(formatFeetInches(14.5)).toBe(`14' 6"`);
    expect(formatFeetInches(9)).toBe(`9'`);
    expect(formatFeetInches(0.5)).toBe(`6"`);
  });

  it('parses natural spoken walls, deductions, height lock, new area, and undo commands', () => {
    const wall = parseVoiceUtterance('North wall 14 feet 6 inches by 9 feet');
    expect(wall.type).toBe('measurement');
    if (wall.type === 'measurement') {
      expect(wall.row.label).toBe('North Wall');
      expect(wall.row.widthFt).toBe(14.5);
      expect(wall.row.heightFt).toBe(9);
      expect(wall.row.kind).toBe('add');
    }

    const deduct = parseVoiceUtterance('Minus window 4 by 5');
    expect(deduct.type).toBe('measurement');
    if (deduct.type === 'measurement') {
      expect(deduct.row.kind).toBe('deduct');
      expect(deduct.row.widthFt).toBe(4);
      expect(deduct.row.heightFt).toBe(5);
    }

    const lock = parseVoiceUtterance('Lock height 9 feet 6 inches');
    expect(lock).toEqual({ type: 'lock_height', heightFt: 9.5 });

    // Single dimension using locked ceiling height
    const single = parseVoiceUtterance('West wall 12 feet', 9.5);
    expect(single.type).toBe('measurement');
    if (single.type === 'measurement') {
      expect(single.row.widthFt).toBe(12);
      expect(single.row.heightFt).toBe(9.5);
    }

    expect(parseVoiceUtterance('New area Master Shower')).toEqual({
      type: 'new_area',
      name: 'Master Shower',
    });
    expect(parseVoiceUtterance('undo')).toEqual({ type: 'undo' });
  });

  it('computes Gross, Deductions, whole-number rounded Net SF, and >1,200 SF guardrail', () => {
    const area: TakeoffArea = {
      id: 'a1',
      name: 'Great Room',
      lockedHeightFt: 9,
      rows: [
        { id: 'r1', label: 'North Wall', widthFt: 14.5, heightFt: 9, kind: 'add', source: 'voice' }, // 130.5
        { id: 'r2', label: 'Window', widthFt: 4, heightFt: 5, kind: 'deduct', source: 'voice' }, // -20
      ],
    };
    const totals = computeAreaTotals(area);
    expect(totals.grossSf).toBe(130.5);
    expect(totals.deductSf).toBe(20);
    expect(totals.netSf).toBe(110.5);
    expect(totals.roundedNetSf).toBe(111); // whole-number rounding for Estimate

    const handoff = buildEstimateHandoff([area], 'proj-1');
    expect(handoff.areas).toHaveLength(1);
    expect(handoff.areas[0].netSf).toBe(111);
    expect(handoff.areas[0].note).toContain('North Wall');
    expect(handoff.areas[0].note).toContain('Window');

    const notes = formatTakeoffForProjectNotes([area], '12/18/2026');
    expect(notes).toContain('Site-Walk Laser Takeoff (12/18/2026)');
    expect(notes).toContain('111 sq ft net');

    // Guardrail check > 1,200 SF
    const bigArea: TakeoffArea = {
      id: 'a2',
      name: 'Atrium',
      lockedHeightFt: null,
      rows: [{ id: 'r3', label: 'Main', widthFt: 100, heightFt: 13, kind: 'add', source: 'manual' }],
    };
    const grand = computeTakeoffTotals([area, bigArea]);
    expect(grand.exceedsSoloCapacity).toBe(true);
    expect(grand.roundedNetSf).toBe(1411);
  });
});
