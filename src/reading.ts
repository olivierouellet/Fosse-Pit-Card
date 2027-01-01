/** What the sensor says now, sorted into a reading, an error value to ignore, or nothing. */
import type { ResolvedConfig } from './const';
import { Filter, accepts, parseExclude, parseState } from './history';
import { lengthOf } from './pit';
import type { HassEntity } from './types';
import { sensorFactor } from './units';

export interface SensorState {
  /** Metres in one of the sensor's units; NaN when it doesn't measure a length. */
  factor: number;
  filter: Filter;
  /** In the sensor's unit, when it is a valid reading. */
  value?: number;
  /** The state as Home Assistant has it, with its unit. */
  text: string;
  /** A number, but one that the config excludes. */
  ignored: boolean;
  /** The manure is too close to measure: up in the sensor's blind zone. */
  tooClose: boolean;
  /** Nothing in range, or no echo: this says nothing about the manure's height. */
  tooFar: boolean;
}

export function readSensor(stateObj: HassEntity, cfg: ResolvedConfig): SensorState {
  const unit = stateObj.attributes.unit_of_measurement;
  const factor = sensorFactor(unit, cfg.sensor_unit ?? cfg.unit);
  const limit = (key: 'min_reading' | 'max_reading') => {
    const metres = lengthOf(cfg, key);
    return metres === undefined ? undefined : metres / factor;
  };
  // Only a distance can be too close or too far.
  const codes = (option: unknown) => (cfg.measure === 'distance' ? parseExclude(option) : []);
  const close = codes(cfg.too_close_value);
  const far = codes(cfg.too_far_value);
  const filter = {
    exclude: [...parseExclude(cfg.exclude_values), ...close, ...far],
    min: limit('min_reading'),
    max: limit('max_reading'),
  };
  const value = parseState(stateObj.state);
  const valid = accepts(value, filter);
  const is = (exclude: number[]) => Number.isFinite(value) && !accepts(value, { exclude });
  return {
    factor,
    filter,
    value: valid ? value : undefined,
    text: typeof unit === 'string' && unit ? `${stateObj.state}\u00a0${unit}` : stateObj.state,
    ignored: !valid && Number.isFinite(value),
    tooClose: is(close),
    tooFar: is(far),
  };
}
