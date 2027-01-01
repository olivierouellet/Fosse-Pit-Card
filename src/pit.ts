/** From the card's config and a sensor value to the numbers the card shows, in metres and cubic metres. */
import type { ResolvedConfig } from './const';
import type { Measure } from './types';
import { LengthUnit, METRES } from './units';

/** The config keys holding a length; each may have a unit of its own, `<key>_unit`. */
export const LENGTH_KEYS = [
  'pit_depth',
  'sensor_offset',
  'freeboard',
  'diameter',
  'length',
  'width',
  'min_reading',
  'max_reading',
  'too_close_margin',
] as const;
export type LengthKey = (typeof LENGTH_KEYS)[number];

export interface Pit {
  /** From the floor up to the rim. */
  depth: number;
  /** The manure height that counts as full: the depth less the freeboard. */
  usable: number;
  /** Height of the sensor's face above the floor. */
  sensorHeight: number;
  /** Seen from above (m²), when the config gives the pit's shape. */
  area?: number;
}

export interface Reading {
  /** Height of the manure above the floor. */
  level: number;
  /** From the sensor's face down to the manure. */
  distance: number;
  /** Of `usable`; above 100 when the manure is in the freeboard. */
  percent: number;
  /** Height left before it is full. */
  room: number;
  volume?: number;
  roomVolume?: number;
}

/** A length of the config in metres, or undefined when it isn't set. */
export function lengthOf(cfg: ResolvedConfig, key: LengthKey): number | undefined {
  const value = cfg[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return value * (METRES[cfg[`${key}_unit`] ?? cfg.unit] ?? 1);
}

/** The unit lengths are shown in: the chosen one, or the one the pit's depth was entered in. */
export function displayUnit(cfg: ResolvedConfig): LengthUnit {
  return cfg.display_unit ?? cfg.pit_depth_unit ?? cfg.unit;
}

/** The pit described by the config, or null while its depth is missing. */
export function pitFromConfig(cfg: ResolvedConfig): Pit | null {
  const len = (key: LengthKey) => Math.max(lengthOf(cfg, key) ?? 0, 0);
  const depth = len('pit_depth');
  if (!depth) return null;
  const freeboard = len('freeboard');
  const offset = len('sensor_offset');
  const area =
    cfg.shape === 'round'
      ? Math.PI * (len('diameter') / 2) ** 2
      : cfg.shape === 'rectangular'
        ? len('length') * len('width')
        : 0;
  return {
    depth,
    usable: freeboard < depth ? depth - freeboard : depth,
    sensorHeight: cfg.sensor_position === 'above' ? depth + offset : depth - offset,
    area: area || undefined,
  };
}

/** The manure's height for a sensor value in metres, kept between the floor and the rim. */
export function levelOf(pit: Pit, value: number, measure: Measure): number {
  const level = measure === 'level' ? value : pit.sensorHeight - value;
  return Math.min(Math.max(level, 0), pit.depth);
}

export function readPit(pit: Pit, value: number, measure: Measure): Reading {
  const level = levelOf(pit, value, measure);
  const room = Math.max(pit.usable - level, 0);
  return {
    level,
    distance: measure === 'distance' ? value : Math.max(pit.sensorHeight - level, 0),
    percent: (level / pit.usable) * 100,
    room,
    volume: pit.area && pit.area * level,
    roomVolume: pit.area && pit.area * room,
  };
}

/** The default `too_close_margin`, in metres. */
export const TOO_CLOSE_MARGIN = 0.5;

/**
 * Whether "too close" means a full pit, rather than a cobweb or condensation on the sensor. Manure reaches the
 * sensor's blind zone by rising past the heights just under it: the last valid one (`last`) must be near `zone`,
 * where the blind zone starts, or near full. Without a last height nothing says it isn't full, so it is.
 */
export function closeMeansFull(pit: Pit, zone: number, last: number | undefined, margin: number): boolean {
  return last === undefined || last >= Math.min(zone, pit.usable) - margin;
}
