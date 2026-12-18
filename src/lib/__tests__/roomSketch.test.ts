import { describe, it, expect } from 'vitest';
import {
  buildRoomSketchModel,
  buildRoomSketchSvg,
  suggestCeilingDimensions,
} from '@/lib/roomSketch';
import { parseVoiceUtterance, type TakeoffArea } from '@/lib/laserTakeoff';

describe('2D Room Sketch & Ceiling/Door/Window workflow', () => {
  const bathroomArea: TakeoffArea = {
    id: 'bath-1',
    name: 'Master Bathroom',
    lockedHeightFt: 8,
    rows: [
      { id: 'w1', label: 'North Wall', widthFt: 9.5, heightFt: 8, kind: 'add', surface: 'wall', source: 'voice' },
      { id: 'w2', label: 'East Wall', widthFt: 6, heightFt: 8, kind: 'add', surface: 'wall', source: 'voice' },
      { id: 'd1', label: 'Bath Door', widthFt: 2.5, heightFt: 6.667, kind: 'deduct', surface: 'door', source: 'manual' },
      { id: 'w3', label: 'South Wall', widthFt: 9.5, heightFt: 8, kind: 'add', surface: 'wall', source: 'voice' },
      { id: 'w4', label: 'West Wall', widthFt: 6, heightFt: 8, kind: 'add', surface: 'wall', source: 'voice' },
      { id: 'win1', label: 'Window', widthFt: 3, heightFt: 4, kind: 'deduct', surface: 'window', source: 'voice' },
      { id: 'c1', label: 'Ceiling', widthFt: 9.5, heightFt: 6, kind: 'add', surface: 'ceiling', source: 'manual' },
    ],
  };

  it('infers ceiling, door, and window surface types from voice utterances', () => {
    const ceil = parseVoiceUtterance('Ceiling 9 feet 6 inches by 6 feet');
    expect(ceil.type).toBe('measurement');
    if (ceil.type === 'measurement') {
      expect(ceil.row.surface).toBe('ceiling');
      expect(ceil.row.kind).toBe('add');
    }

    const doorDeduct = parseVoiceUtterance('Minus door 2 feet 6 inches by 6 feet 8 inches');
    expect(doorDeduct.type).toBe('measurement');
    if (doorDeduct.type === 'measurement') {
      expect(doorDeduct.row.surface).toBe('door');
      expect(doorDeduct.row.kind).toBe('deduct');
    }

    const windowAdd = parseVoiceUtterance('Window 3 by 4');
    expect(windowAdd.type).toBe('measurement');
    if (windowAdd.type === 'measurement') {
      expect(windowAdd.row.surface).toBe('window');
      expect(windowAdd.row.kind).toBe('add');
    }
  });

  it('suggests ceiling dimensions from opposite room walls', () => {
    const dims = suggestCeilingDimensions(bathroomArea);
    expect(dims).toEqual({ widthFt: 9.5, lengthFt: 6 });
  });

  it('attaches doors and windows to their parent walls and separates ceilings cleanly', () => {
    const model = buildRoomSketchModel(bathroomArea);
    expect(model.hasPlan).toBe(true);
    expect(model.walls).toHaveLength(4);
    expect(model.ceilings).toHaveLength(1);
    expect(model.ceilingNetSf).toBe(57);
    expect(model.walls[1].openings).toHaveLength(1);
    expect(model.walls[1].openings[0].surface).toBe('door');
    expect(model.walls[3].openings).toHaveLength(1);
    expect(model.walls[3].openings[0].surface).toBe('window');
  });

  it('generates valid architectural SVG containing plan, unfolded elevations, and ceiling summary', () => {
    const svg = buildRoomSketchSvg(bathroomArea, { projectName: 'Smith Remodel', dateLabel: '12/18/2026' });
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain('Smith Remodel');
    expect(svg).toContain('TOP-DOWN ROOM PLAN');
    expect(svg).toContain('UNFOLDED WALL ELEVATIONS');
    expect(svg).toContain('Ceiling Included (1)');
    expect(svg).toContain('Doors: 1 · Windows: 1');
  });
});
