/** Unit conversions. Everything inside the card is in metres and cubic metres. */

export type LengthUnit = 'm' | 'cm' | 'mm' | 'ft' | 'in';
export type VolumeUnit = 'm3' | 'L' | 'ft3' | 'gal' | 'gal_imp';

export const LENGTH_UNITS: LengthUnit[] = ['m', 'cm', 'mm', 'ft', 'in'];
export const VOLUME_UNITS: VolumeUnit[] = ['m3', 'L', 'ft3', 'gal', 'gal_imp'];

const FOOT = 0.3048; // m

export const METRES: Record<LengthUnit, number> = { m: 1, cm: 0.01, mm: 0.001, ft: FOOT, in: 0.0254 };
/** `gal` is the US gallon, `gal_imp` the imperial one. */
export const CUBIC_METRES: Record<VolumeUnit, number> = {
  m3: 1,
  L: 0.001,
  ft3: FOOT ** 3,
  gal: 0.003785411784,
  gal_imp: 0.00454609,
};

/** A delay in the card's config: minutes, or the object of Home Assistant's duration selector. */
export type Duration = number | { days?: number; hours?: number; minutes?: number; seconds?: number };

/** A delay in milliseconds; 0 when it isn't set. */
export function durationMs(duration: Duration | undefined): number {
  if (typeof duration === 'number') return Math.max(duration, 0) * 60_000;
  if (!duration || typeof duration !== 'object') return 0;
  const { days = 0, hours = 0, minutes = 0, seconds = 0 } = duration;
  const ms = (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
  return Number.isFinite(ms) ? Math.max(ms, 0) : 0;
}

/** Units a distance sensor may report in, as Home Assistant spells them. */
const SENSOR_METRES: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: FOOT, yd: 0.9144 };

/** Metres in one of the sensor's units (`fallback` when it reports none); NaN when that unit isn't a length. */
export function sensorFactor(unit: unknown, fallback: LengthUnit): number {
  if (typeof unit !== 'string' || !unit) return METRES[fallback];
  return SENSOR_METRES[unit.trim()] ?? NaN;
}

/**
 * Feet and inches, 8′ 10″; under a foot, only the inches, 10″. The inches are rounded first, so that 7.99 ft is
 * 8′ 0″ and never 7′ 12″. `format` writes the inches, rounded to `decimals`, in the card's language.
 */
export function feetAndInches(feet: number, decimals = 0, format: (inches: number) => string = String): string {
  const factor = 10 ** decimals;
  const total = Math.round(Math.abs(feet) * 12 * factor);
  const whole = Math.floor(total / (12 * factor));
  const inches = `${format((total - whole * 12 * factor) / factor)}\u2033`;
  return `${feet < 0 && total ? '-' : ''}${whole ? `${whole}\u2032\u00a0` : ''}${inches}`;
}
