import { describe, expect, it } from 'vitest';

import { DEFAULTS, ResolvedConfig } from '../src/const';
import { closeMeansFull, displayUnit, lengthOf, pitFromConfig, readPit } from '../src/pit';

const config = (options: Partial<ResolvedConfig>) => ({ ...DEFAULTS, type: '', ...options }) as ResolvedConfig;

/** The maintainer's pit: 16 ft deep, the sensor's face 41.5 mm (box) + 3 mm (seal) under the rim. */
const PIT = config({ unit: 'ft', pit_depth: 16, sensor_offset: 44.5, sensor_offset_unit: 'mm' });

describe('pitFromConfig', () => {
  it('needs the depth', () => {
    expect(pitFromConfig(config({}))).toBeNull();
    expect(pitFromConfig(config({ pit_depth: 0 }))).toBeNull();
  });

  it('puts the sensor under or above the rim', () => {
    expect(pitFromConfig(PIT)!.sensorHeight).toBeCloseTo(4.8768 - 0.0445, 9);
    expect(pitFromConfig({ ...PIT, sensor_position: 'above' })!.sensorHeight).toBeCloseTo(4.8768 + 0.0445, 9);
  });

  it('keeps the freeboard out of the usable height', () => {
    expect(pitFromConfig(config({ pit_depth: 4, freeboard: 30, freeboard_unit: 'cm' }))!.usable).toBeCloseTo(3.7, 9);
    expect(pitFromConfig(config({ pit_depth: 4, freeboard: 5 }))!.usable).toBe(4);
  });

  it('reads a length in its own unit, and a missing one as undefined', () => {
    expect(lengthOf(config({ min_reading: 510, min_reading_unit: 'mm' }), 'min_reading')).toBeCloseTo(0.51, 9);
    expect(lengthOf(config({}), 'max_reading')).toBeUndefined();
  });
});

describe('readPit', () => {
  it('gives the same height as the YAML template it replaces', () => {
    const distance = 2134;
    const template = 16.0 * 304.8 - (41.5 + 3.0 + distance);
    expect(readPit(pitFromConfig(PIT)!, distance / 1000, 'distance').level * 1000).toBeCloseTo(template, 6);
  });

  it('stays between the floor and the rim', () => {
    const pit = pitFromConfig(config({ pit_depth: 4, sensor_offset: 0.5, sensor_position: 'above' }))!;
    expect(readPit(pit, 6, 'distance').level).toBe(0);
    expect(readPit(pit, 0.2, 'distance').level).toBe(4);
  });

  it('measures the fill and the room against the usable height', () => {
    const pit = pitFromConfig(config({ pit_depth: 4, freeboard: 0.5 }))!;
    const half = readPit(pit, 1.75, 'level');
    expect(half.percent).toBeCloseTo(50, 9);
    expect(half.room).toBeCloseTo(1.75, 9);
    const over = readPit(pit, 3.8, 'level');
    expect(over.percent).toBeGreaterThan(100);
    expect(over.room).toBe(0);
  });

  it('gives volumes only when the shape is known', () => {
    expect(readPit(pitFromConfig(config({ pit_depth: 4 }))!, 2, 'level').volume).toBeUndefined();
    const round = pitFromConfig(config({ pit_depth: 4, shape: 'round', diameter: 20 }))!;
    expect(readPit(round, 2, 'level').volume).toBeCloseTo(Math.PI * 200, 6);
    const rectangular = pitFromConfig(config({ pit_depth: 4, shape: 'rectangular', length: 30, width: 10 }))!;
    expect(readPit(rectangular, 1, 'level').roomVolume).toBeCloseTo(900, 9);
  });
});

describe('closeMeansFull', () => {
  const pit = pitFromConfig(config({ pit_depth: 4.9 }))!;
  const zone = readPit(pit, 0.5, 'distance').level;

  it('believes a pit that was nearly full', () => expect(closeMeansFull(pit, zone, 4.0, 0.5)).toBe(true));
  it('suspects the sensor when the pit was far from full', () =>
    expect(closeMeansFull(pit, zone, 2.7, 0.5)).toBe(false));
  it('follows the margin', () => expect(closeMeansFull(pit, zone, 2.7, 2)).toBe(true));
  it('warns when there is no height to compare with', () =>
    expect(closeMeansFull(pit, zone, undefined, 0.5)).toBe(true));
  it('counts from full when the freeboard is under the blind zone', () => {
    const deep = pitFromConfig(config({ pit_depth: 4.9, freeboard: 1.5 }))!;
    expect(closeMeansFull(deep, zone, 3.0, 0.5)).toBe(true);
  });
});

describe('displayUnit', () => {
  it('is the chosen one, else the pit depth’s, else the default', () => {
    expect(displayUnit(config({ unit: 'm', pit_depth_unit: 'ft', display_unit: 'in' }))).toBe('in');
    expect(displayUnit(config({ unit: 'm', pit_depth_unit: 'ft' }))).toBe('ft');
    expect(displayUnit(config({ unit: 'ft' }))).toBe('ft');
  });
});
