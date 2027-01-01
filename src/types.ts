import type { Duration, LengthUnit, VolumeUnit } from './units';

/** The parts of Home Assistant's `hass` object this card uses. */
export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_updated: string;
  last_changed: string;
}

export interface HomeAssistant {
  states: Record<string, HassEntity>;
  entities?: Record<string, { device_id?: string | null }>;
  devices?: Record<string, { name?: string | null; name_by_user?: string | null }>;
  config?: { unit_system?: { length?: string } };
  language?: string;
  locale?: { language: string };
  callWS?<T>(msg: Record<string, unknown>): Promise<T>;
}

export type Language = 'auto' | 'en' | 'fr';

/** What the sensor reports: the distance from the sensor down to the manure, or the manure's height. */
export type Measure = 'distance' | 'level';

export type Shape = 'none' | 'round' | 'rectangular';

/** The lines beside the drawing, in the order given. */
export type Row = 'level' | 'percent' | 'room' | 'volume' | 'room_volume' | 'distance' | 'change' | 'updated';

/** The lines that can be the big value at the top. */
export type MainValue = Exclude<Row, 'updated' | 'change'>;

export interface FossePitCardConfig {
  type: string;
  entity?: string;
  measure?: Measure;
  /** The sensor's unit, when Home Assistant has none for it; `unit` when neither is set. */
  sensor_unit?: LengthUnit;

  /** Readings that are error codes, as the sensor reports them (500, 9999): never shown, never on the graph. */
  exclude_values?: readonly number[] | number | string;
  /** The one the sensor reports for manure too close to measure (500): the card then says the pit is full. */
  too_close_value?: number;
  /** How near the blind zone the last valid height must be for "too close" to mean full; 50 cm when not set. */
  too_close_margin?: number;
  too_close_margin_unit?: LengthUnit;
  /** The one it reports when nothing is in range, or no echo comes back (9999). */
  too_far_value?: number;
  /** Readings under or over these are ignored too. */
  min_reading?: number;
  max_reading?: number;
  min_reading_unit?: LengthUnit;
  max_reading_unit?: LengthUnit;

  /** Unit of every length below that has no unit of its own (`pit_depth_unit`, `sensor_offset_unit`…). */
  unit?: LengthUnit;
  /** From the rim down to the floor. */
  pit_depth?: number;
  pit_depth_unit?: LengthUnit;
  /** Between the rim and the sensor's face, and on which side of the rim the face is. */
  sensor_offset?: number;
  sensor_offset_unit?: LengthUnit;
  sensor_position?: 'below' | 'above';
  /** What must stay empty under the rim: the pit is full, 100 %, below it. */
  freeboard?: number;
  freeboard_unit?: LengthUnit;
  /** The pit seen from above, for the volumes. */
  shape?: Shape;
  diameter?: number;
  diameter_unit?: LengthUnit;
  length?: number;
  length_unit?: LengthUnit;
  width?: number;
  width_unit?: LengthUnit;

  /** The pit depth's unit when not set. */
  display_unit?: LengthUnit;
  volume_unit?: VolumeUnit;
  /** Percentage from which the pit is drawn in the warning colour; 0 turns it off. */
  high_level?: number;

  show_graph?: boolean;
  /** Days on the graph. */
  days?: number;
  /** The graph's height axis: the whole pit, or fitted to the readings. */
  graph_scale?: 'pit' | 'auto';
  graph_height?: number;

  title?: string;
  icon?: string;
  color?: string;
  primary?: MainValue | 'none';
  rows?: readonly Row[];
  labels?: 'text' | 'icons';
  show_pit?: boolean;
  /** A reading older than this counts as none. */
  stale_after?: Duration;
  language?: Language;
}
