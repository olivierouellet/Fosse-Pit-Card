import type { FossePitCardConfig, MainValue, Row } from './types';

export const CARD_VERSION = '0.1.0';
export const CARD_TAG = 'fosse-pit-card';
export const EDITOR_TAG = 'fosse-pit-card-editor';

export const DEFAULT_ICON = 'mdi:waves-arrow-up';
export const DEFAULT_COLOR = '#a0703c';

export const ROWS = ['level', 'percent', 'room', 'volume', 'room_volume', 'distance', 'change', 'updated'] as const;

/** The rows that can be the main value. */
export const MAIN_VALUES: MainValue[] = ['level', 'percent', 'room', 'volume', 'room_volume', 'distance'];

/** The icon of each line, with `labels: icons`. */
export const ROW_ICONS: Record<Row, string> = {
  level: 'mdi:arrow-expand-vertical',
  percent: 'mdi:percent-circle-outline',
  room: 'mdi:arrow-collapse-up',
  volume: 'mdi:cube-outline',
  room_volume: 'mdi:cube-off-outline',
  distance: 'mdi:arrow-expand-down',
  change: 'mdi:swap-vertical',
  updated: 'mdi:timer-sand',
};

/** What the HRXL-MaxSonar reports, in mm, for a target too close and for none in range. */
export const HRXL_CODES = { too_close_value: 500, too_far_value: 9999 };

/** Options the card falls back on, and the editor shows, when the config does not set them. */
export const DEFAULTS = {
  measure: 'distance',
  unit: 'm',
  sensor_offset: 0,
  sensor_position: 'below',
  freeboard: 0,
  shape: 'none',
  volume_unit: 'm3',
  high_level: 90,
  show_graph: true,
  days: 7,
  graph_scale: 'pit',
  graph_height: 150,
  primary: 'level',
  rows: ['percent', 'room', 'change', 'updated'],
  labels: 'text',
  show_pit: true,
  language: 'auto',
} as const satisfies Partial<FossePitCardConfig>;

export type ResolvedConfig = FossePitCardConfig & {
  -readonly [K in keyof typeof DEFAULTS]: NonNullable<FossePitCardConfig[K]>;
};
