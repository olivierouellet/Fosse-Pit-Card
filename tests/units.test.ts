import { describe, expect, it } from 'vitest';

import { feetTicks, timeTicks, valueTicks } from '../src/ticks';
import { durationMs, feetAndInches, sensorFactor } from '../src/units';

describe('units', () => {
  it('knows the sensor units', () => {
    expect(sensorFactor('mm', 'm')).toBe(0.001);
    expect(sensorFactor(undefined, 'ft')).toBe(0.3048);
    expect(sensorFactor('%', 'm')).toBeNaN();
  });
  it('writes feet and inches', () => {
    const shown = [8.85, 16, 7.99, 0.5, 0, -0.7, -1.25, -0.01].map((v) => feetAndInches(v).replace('\u00a0', ' '));
    expect(shown).toEqual(['8′ 10″', '16′ 0″', '8′ 0″', '6″', '0″', '-8″', '-1′ 3″', '0″']);
    expect(feetAndInches(15.854, 1)).toBe('15′\u00a010.2″');
  });
  it('reads delays', () => {
    expect(durationMs(90)).toBe(5_400_000);
    expect(durationMs({ hours: 6 })).toBe(21_600_000);
    expect(durationMs(undefined)).toBe(0);
  });
});

describe('ticks', () => {
  it('are round values', () => {
    expect(valueTicks(0, 16, 4)).toEqual([0, 5, 10, 15]);
    expect(valueTicks(1.23, 1.61, 4)).toEqual([1.3, 1.4, 1.5, 1.6]);
  });
  it('are round inches for heights in feet', () => {
    expect(feetTicks(0, 16, 4)).toEqual([0, 5, 10, 15]);
    expect(feetTicks(8.6, 9.1, 3).map((v) => Math.round(v * 12))).toEqual([104, 106, 108]);
    expect(feetTicks(8, 10, 4)).toEqual([8, 8.5, 9, 9.5, 10]);
  });
  it('are local midnights over a week', () => {
    const end = new Date(2026, 11, 31, 15).getTime();
    const { step, times } = timeTicks(end - 7 * 86400_000, end, 7);
    expect(step).toBe('day');
    expect(times).toHaveLength(7);
    expect(times.every((t) => new Date(t).getHours() === 0)).toBe(true);
  });
  it('never exceed the count by more than one', () => {
    const end = new Date(2026, 11, 31, 15).getTime();
    for (const days of [1, 2, 7, 30, 90, 365, 1500])
      for (const count of [2, 4, 8])
        expect(timeTicks(end - days * 86400_000, end, count).times.length).toBeLessThan(count + 2);
  });
});
