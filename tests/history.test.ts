import { describe, expect, it } from 'vitest';

import {
  accepts,
  parseExclude,
  parseState,
  resample,
  segmentsFromStates,
  segmentsFromStatistics,
} from '../src/history';

const HRXL = { exclude: [500, 9999] };
const HOUR = 3600_000;

describe('parseExclude', () => {
  it('reads a list, a number or text', () => {
    expect(parseExclude([500, '9999'])).toEqual([500, 9999]);
    expect(parseExclude(500)).toEqual([500]);
    expect(parseExclude('500, 9999;0 -1')).toEqual([500, 9999, 0, -1]);
    expect(parseExclude('500, ')).toEqual([500]);
    expect(parseExclude(undefined)).toEqual([]);
    expect(parseExclude('abc')).toEqual([]);
  });
});

describe('accepts', () => {
  it('refuses the error values only', () => {
    expect([499, 500, 501, 2134, 9998, 9999].filter((v) => accepts(v, HRXL))).toEqual([499, 501, 2134, 9998]);
  });

  it('refuses them as text from Home Assistant too, which the template compared to numbers', () => {
    expect(accepts(parseState('500'), HRXL)).toBe(false);
    expect(accepts(parseState('9999.0'), HRXL)).toBe(false);
  });

  it('refuses what is not a number', () => {
    for (const s of ['unavailable', 'unknown', '']) expect(accepts(parseState(s), HRXL)).toBe(false);
  });

  it('recognises a converted value', () => {
    expect(accepts(19.6850393700787, { exclude: [19.685] })).toBe(false);
  });

  it('keeps to the range, limits included', () => {
    const range = { exclude: [], min: 510, max: 5000 };
    expect([509, 510, 5000, 5001].map((v) => accepts(v, range))).toEqual([false, true, true, false]);
  });
});

describe('segmentsFromStates', () => {
  it('ends a reading where an error value starts', () => {
    const states = [
      { s: '2000', lu: 0 },
      { s: '9999', lu: 60 },
      { s: '2010', lu: 120 },
    ];
    expect(segmentsFromStates(states, HRXL, 180_000)).toEqual([
      { start: 0, end: 60_000, value: 2000 },
      { start: 120_000, end: 180_000, value: 2010 },
    ]);
  });
});

describe('segmentsFromStatistics', () => {
  const hour = (mean: number, min: number, max: number) =>
    segmentsFromStatistics([{ start: 0, end: HOUR, mean, min, max }], HRXL)[0]?.value;

  it('uses the mean of a clean hour', () => expect(hour(2050, 2000, 2100)).toBe(2050));
  it('uses the other extreme of an hour with an error', () => {
    expect(hour(3600, 2000, 9999)).toBe(2000);
    expect(hour(1800, 500, 2100)).toBe(2100);
  });
  it('leaves out an hour with both errors', () => expect(hour(4000, 500, 9999)).toBeUndefined());
});

describe('resample', () => {
  it('weights each value by how long it held', () => {
    const segments = [
      { start: 0, end: 15, value: 10 },
      { start: 15, end: 20, value: 30 },
    ];
    expect(resample(segments, 0, 20, 2).map((p) => p.value)).toEqual([10, 20, 30]);
  });

  it('is not moved by error values', () => {
    const states = Array.from({ length: 200 }, (_, i) => ({ s: i % 7 === 3 ? '9999' : '2000', lu: i * 600 }));
    const end = 200 * 600_000;
    const points = resample(segmentsFromStates(states, HRXL, end), 0, end, 50);
    expect(new Set(points.map((p) => Math.round(p.value)))).toEqual(new Set([2000]));
  });

  it('marks a long stretch without a reading', () => {
    const segments = [
      { start: 0, end: 10 * HOUR, value: 1 },
      { start: 30 * HOUR, end: 48 * HOUR, value: 2 },
    ];
    const points = resample(segments, 0, 48 * HOUR, 48);
    expect(points.filter((p) => p.gap)).toHaveLength(1);
    expect(points.find((p) => p.gap)!.value).toBe(2);
  });

  it('keeps a reading that started before the period', () => {
    expect(resample([{ start: -100, end: 100, value: 5 }], 0, 100, 4)).toHaveLength(5);
  });

  it('has no points without readings', () => expect(resample([], 0, 100, 4)).toEqual([]));
});
