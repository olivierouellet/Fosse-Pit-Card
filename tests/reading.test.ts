import { describe, expect, it } from 'vitest';

import { DEFAULTS, ResolvedConfig } from '../src/const';
import { readSensor } from '../src/reading';

const read = (state: string, options: Partial<ResolvedConfig> = {}) => {
  const cfg = {
    ...DEFAULTS,
    type: '',
    too_close_value: 500,
    too_far_value: 9999,
    exclude_values: [0],
    ...options,
  } as ResolvedConfig;
  const attributes = { unit_of_measurement: 'mm' };
  const { value, ignored, tooClose, tooFar } = readSensor(
    { entity_id: 'sensor.pit', state, attributes, last_updated: '', last_changed: '' },
    cfg,
  );
  return { value, ignored, tooClose, tooFar };
};

describe('readSensor', () => {
  it('tells a reading, a manure too close and an error apart', () => {
    expect(read('2134')).toEqual({ value: 2134, ignored: false, tooClose: false, tooFar: false });
    expect(read('500')).toEqual({ value: undefined, ignored: true, tooClose: true, tooFar: false });
    expect(read('9999')).toEqual({ value: undefined, ignored: true, tooClose: false, tooFar: true });
    expect(read('0')).toEqual({ value: undefined, ignored: true, tooClose: false, tooFar: false });
    expect(read('unavailable')).toEqual({ value: undefined, ignored: false, tooClose: false, tooFar: false });
  });

  it('only ignores 500 when it is listed with the error values', () => {
    const options = { too_close_value: undefined, exclude_values: [500, 9999] };
    expect(read('500', options)).toEqual({ value: undefined, ignored: true, tooClose: false, tooFar: false });
  });

  it('has no too close value for a level sensor', () => {
    expect(read('500', { measure: 'level' })).toEqual({ value: 500, ignored: false, tooClose: false, tooFar: false });
  });

  it('takes the unit from Home Assistant first, then from sensor_unit', () => {
    const factor = (unit: string | undefined, options: Partial<ResolvedConfig>) =>
      readSensor(
        {
          entity_id: '',
          state: '1',
          attributes: { unit_of_measurement: unit },
          last_updated: '',
          last_changed: '',
        },
        { ...DEFAULTS, type: '', unit: 'ft', ...options } as ResolvedConfig,
      ).factor;
    expect(factor('mm', { sensor_unit: 'cm' })).toBe(0.001);
    expect(factor(undefined, { sensor_unit: 'mm' })).toBe(0.001);
    expect(factor(undefined, {})).toBe(0.3048);
  });

  it('applies the limits, in their own unit', () => {
    expect(read('5200', { max_reading: 5, max_reading_unit: 'm' }).ignored).toBe(true);
  });
});
