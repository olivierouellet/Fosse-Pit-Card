/** From the recorder's states and statistics to the graph's points, without the sensor's error values. */

/** What counts as a reading. `exclude` is in the sensor's own unit; `min` and `max` too. */
export interface Filter {
  exclude: number[];
  min?: number;
  max?: number;
}

/** A state from `history/history_during_period` with `minimal_response`: times in seconds. */
export interface HistoryState {
  s: string;
  lu: number;
}

/** An hour from `recorder/statistics_during_period`: times in milliseconds. */
export interface StatisticsRow {
  start: number;
  end: number;
  mean?: number | null;
  min?: number | null;
  max?: number | null;
}

/** A value, in the sensor's unit, that held from `start` to `end` (ms). */
export interface Segment {
  start: number;
  end: number;
  value: number;
}

export interface Point {
  time: number;
  value: number;
  /** Nothing valid was read for a while before this point. */
  gap: boolean;
}

/** Close enough to be the same value, once Home Assistant has converted or rounded it. */
const TOLERANCE = 0.0005;

const HOUR = 3600_000;

/** The `exclude_values` option: a list, one number, or text such as "500, 9999". */
export function parseExclude(option: unknown): number[] {
  const items = Array.isArray(option) ? option : String(option ?? '').split(/[\s,;]+/);
  return items
    .filter((item) => item !== '' && item !== null)
    .map(Number)
    .filter(Number.isFinite);
}

/** A sensor's state as a number; NaN for "unknown", "unavailable" and the like. */
export function parseState(state: string): number {
  return state.trim() === '' ? NaN : Number(state);
}

/** Whether a value is a reading, rather than an error value or out of the sensor's range. */
export function accepts(value: number | null | undefined, { exclude, min, max }: Filter): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (min !== undefined && value < min - TOLERANCE) return false;
  if (max !== undefined && value > max + TOLERANCE) return false;
  return !exclude.some((code) => Math.abs(code - value) <= TOLERANCE);
}

/** How long each valid state held: until the next state, valid or not, or until `now`. */
export function segmentsFromStates(states: HistoryState[], filter: Filter, now: number): Segment[] {
  const segments: Segment[] = [];
  states.forEach((state, i) => {
    const value = parseState(state.s);
    if (!accepts(value, filter)) return;
    const next = states[i + 1];
    segments.push({ start: state.lu * 1000, end: next ? next.lu * 1000 : Math.max(now, state.lu * 1000), value });
  });
  return segments;
}

/**
 * The hours of long-term statistics. One error value spoils an hour's mean, and shows in its min or max:
 * such an hour is given by its other extreme, which is a real reading, or is left out when both are errors.
 */
export function segmentsFromStatistics(rows: StatisticsRow[], filter: Filter): Segment[] {
  const segments: Segment[] = [];
  for (const { start, end, mean, min, max } of rows) {
    const extremes = [min, max].filter((v) => v !== null && v !== undefined);
    const good = extremes.filter((v) => accepts(v, filter));
    const value = good.length === extremes.length ? mean : good[0];
    if (accepts(value, filter)) segments.push({ start, end, value });
  }
  return segments;
}

/**
 * The graph's points: the time-weighted mean of the segments in each of `count` equal slices of the period.
 * A slice without a valid reading has no point. The last point is the last reading, when it still holds.
 */
export function resample(segments: Segment[], start: number, end: number, count: number): Point[] {
  const width = (end - start) / count;
  const sums = new Array<number>(count).fill(0);
  const weights = new Array<number>(count).fill(0);
  for (const segment of segments) {
    const from = Math.max(segment.start, start);
    const to = Math.min(segment.end, end);
    for (let i = Math.floor((from - start) / width); i < count && from < to; i++) {
      const sliceStart = start + i * width;
      if (sliceStart >= to) break;
      const weight = Math.min(to, sliceStart + width) - Math.max(from, sliceStart);
      if (weight <= 0) continue;
      sums[i] += segment.value * weight;
      weights[i] += weight;
    }
  }
  const points: Point[] = [];
  const longest = Math.max(3 * width, 2 * HOUR);
  const add = (time: number, value: number) => {
    const last = points[points.length - 1];
    points.push({ time, value, gap: !!last && time - last.time > longest });
  };
  for (let i = 0; i < count; i++) if (weights[i] > 0) add(start + (i + 0.5) * width, sums[i] / weights[i]);
  const last = segments[segments.length - 1];
  if (last && last.end >= end && last.start <= end) add(end, last.value);
  return points;
}
