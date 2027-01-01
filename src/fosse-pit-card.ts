import { LitElement, html, css, nothing, PropertyValues, TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';

import type { FossePitCardConfig, HassEntity, HomeAssistant, Row } from './types';
import {
  CARD_TAG,
  CARD_VERSION,
  DEFAULTS,
  DEFAULT_COLOR,
  DEFAULT_ICON,
  EDITOR_TAG,
  HRXL_CODES,
  ROW_ICONS,
  ResolvedConfig,
} from './const';
import { SensorStatus, drawPit } from './drawing';
import { Frame, drawGraph } from './graph';
import {
  HistoryState,
  Point,
  Segment,
  StatisticsRow,
  accepts,
  parseState,
  resample,
  segmentsFromStates,
  segmentsFromStatistics,
} from './history';
import {
  Pit,
  Reading,
  TOO_CLOSE_MARGIN,
  closeMeansFull,
  displayUnit,
  lengthOf,
  levelOf,
  pitFromConfig,
  readPit,
} from './pit';
import { SensorState, readSensor } from './reading';
import type { TimeStep } from './ticks';
import { CUBIC_METRES, LengthUnit, METRES, VolumeUnit, durationMs, feetAndInches } from './units';
import { Lang, intlLocale, localize, resolveLanguage } from './localize/localize';

console.info(
  `%c  FOSSE-PIT-CARD \n%c  Version ${CARD_VERSION}    `,
  'color: #5b3d1e; font-weight: bold; background: #f3e7da',
  'color: white; font-weight: bold; background: #5b3d1e',
);

interface WindowWithCustomCards extends Window {
  customCards: Array<{ type: string; name: string; description: string; preview?: boolean; documentationURL?: string }>;
}
const w = window as unknown as WindowWithCustomCards;
w.customCards = w.customCards || [];
w.customCards.push({
  type: CARD_TAG,
  name: 'Fosse-Pit Card',
  description: 'The height of a manure pit, now and over time, from a distance sensor above it. EN / FR.',
  preview: true,
  documentationURL: 'https://github.com/olivierouellet/Fosse-Pit-Card',
});

/** Between a number and its unit. */
const NBSP = '\u00a0';
/** In place of a value while there is no reading. */
const DASH = '\u2014';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** The recorder's states are asked for this far back (its default); statistics give what is older. */
const MAX_STATES = 10 * DAY;
/** At least this far back, to find the last valid reading even when the graph is shorter. */
const MIN_STATES = 2 * DAY;
/** When those states have no valid reading, such as a sensor blocked for weeks, statistics look this far back. */
const MAX_LOOKBACK = 90 * DAY;
/** The history is asked for again this often; in between, the card adds the sensor's new states itself. */
const REFRESH = HOUR;
/** Points on the graph, whatever its period. */
const POINTS = 160;
/** A card this narrow has icons for labels, and no captions it can do without. */
const COMPACT_WIDTH = 180;

/** Decimals shown for each unit. */
const LENGTH_DECIMALS: Record<Exclude<LengthUnit, 'ft'>, number> = { m: 2, cm: 0, mm: 0, in: 0 };
const VOLUME_DECIMALS: Record<VolumeUnit, number> = { m3: 0, L: 0, ft3: 0, gal: 0, gal_imp: 0 };

/** Home Assistant's theme colour names (the `ui_color` selector), drawn with the theme's own value. */
const THEME_COLORS = new Set(
  'primary accent red pink purple deep-purple indigo blue light-blue cyan teal green light-green lime yellow amber orange deep-orange brown light-grey grey dark-grey blue-grey black white disabled'.split(
    ' ',
  ),
);

export function cssColor(color: string | undefined): string {
  if (!color) return DEFAULT_COLOR;
  return THEME_COLORS.has(color) ? `var(--${color}-color, ${color})` : color;
}

interface History {
  /** The sensor and the period it was asked for. */
  key: string;
  fetched: number;
  loading: boolean;
  states: HistoryState[];
  statistics: StatisticsRow[];
}

/** Everything one render needs to know about the sensor. */
interface View {
  sensor: SensorState;
  status: SensorStatus;
  reading: Reading | null;
  /** Too close to measure, and plausibly so: `reading` is then a full pit, for the drawing only. */
  tooClose: boolean;
  /** When the reading was made (ms). */
  time?: number;
  /** Why the reading isn't current. */
  notice?: string;
  /** Heights in metres. */
  points: Point[];
}

@customElement(CARD_TAG)
export class FossePitCard extends LitElement {
  public static async getConfigElement(): Promise<HTMLElement> {
    await import('./editor');
    return document.createElement(EDITOR_TAG);
  }

  /** Default config when the card is added from the picker: the first distance sensor, and a common pit. */
  public static getStubConfig(hass: HomeAssistant): Partial<FossePitCardConfig> {
    const sensor = Object.values(hass.states).find(
      (s) => s.entity_id.startsWith('sensor.') && s.attributes.device_class === 'distance',
    );
    const imperial = hass.config?.unit_system?.length === 'mi';
    return {
      ...(sensor ? { entity: sensor.entity_id } : {}),
      // Ultrasonic sensors that report millimetres are mostly MaxBotix ones, with these error values.
      ...(sensor?.attributes.unit_of_measurement === 'mm' ? HRXL_CODES : {}),
      ...(imperial ? { unit: 'ft', pit_depth: 12 } : { unit: 'm', pit_depth: 3.66 }),
    };
  }

  @state() private _config?: ResolvedConfig;
  @state() public hass?: HomeAssistant;
  @state() private _history?: History;
  @state() private _compact = false;
  @state() private _graphSize = { width: 0, height: 0 };
  /** The time under the pointer on the graph. */
  @state() private _hover?: number;
  private _frame?: Frame;
  private _points: Point[] = [];
  private _period = { start: 0, end: 0 };
  private _resize?: ResizeObserver;
  private _observed?: Element;
  private _timer?: ReturnType<typeof setInterval>;

  public setConfig(config: FossePitCardConfig): void {
    if (!config) throw new Error('Invalid configuration');
    this._config = { ...DEFAULTS, ...config } as ResolvedConfig;
  }

  public getCardSize(): number {
    return this._config?.show_graph ? 6 : 3;
  }

  /** Sections view: as tall as its content by default; given a fixed height, the graph takes what is left. */
  public getGridOptions() {
    return { columns: 12, min_columns: 3, rows: 'auto' as const, min_rows: 3 };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._resize ??= new ResizeObserver(() => this._measureSize());
    this._resize.observe(this);
    if (this._observed) this._resize.observe(this._observed);
    // "Updated 5 min ago", the graph's right edge and stale_after all move with the clock.
    this._timer = setInterval(() => this.requestUpdate(), MINUTE);
    this.requestUpdate();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    clearInterval(this._timer);
    // States were missed while away: ask for the history again on return.
    if (this._history) this._history.fetched = 0;
  }

  /** Home Assistant sets `hass` at every change of any entity: only this card's sensor matters. */
  protected shouldUpdate(changed: PropertyValues): boolean {
    if (changed.size !== 1 || !changed.has('hass')) return true;
    const before = changed.get('hass') as HomeAssistant | undefined;
    const now = this.hass;
    const entity = this._config?.entity;
    return (
      !before ||
      !now ||
      !entity ||
      before.states[entity] !== now.states[entity] ||
      before.language !== now.language ||
      before.locale !== now.locale ||
      before.entities !== now.entities ||
      before.devices !== now.devices
    );
  }

  protected willUpdate(): void {
    this._addCurrentState();
  }

  protected updated(): void {
    this._fetchHistory();
    const graph = this.renderRoot.querySelector('.graph') ?? undefined;
    if (graph !== this._observed) {
      if (this._observed) this._resize?.unobserve(this._observed);
      if (graph) this._resize?.observe(graph);
      this._observed = graph;
    }
  }

  private _measureSize(): void {
    const width = this.clientWidth;
    this._compact = width > 0 && width <= COMPACT_WIDTH;
    if (this._observed) {
      const { clientWidth, clientHeight } = this._observed;
      if (clientWidth !== this._graphSize.width || clientHeight !== this._graphSize.height) {
        this._graphSize = { width: clientWidth, height: clientHeight };
      }
    }
  }

  /* ---------- history ---------- */

  private get _days(): number {
    const days = Number(this._config?.days);
    return Number.isFinite(days) && days > 0 ? days : DEFAULTS.days;
  }

  /** The sensor's state now, after those of the recorder when it is newer. */
  private _addCurrentState(): void {
    const history = this._history;
    const stateObj = this._config?.entity ? this.hass?.states[this._config.entity] : undefined;
    if (!history || !stateObj || !history.key.startsWith(`${stateObj.entity_id}@`)) return;
    const last = history.states[history.states.length - 1];
    const lu = Date.parse(stateObj.last_changed) / 1000;
    if (Number.isFinite(lu) && (!last || (lu > last.lu && stateObj.state !== last.s))) {
      history.states.push({ s: stateObj.state, lu });
    }
  }

  /** Asks the recorder for the sensor's states, and for its hourly statistics where the states stop. */
  private async _fetchHistory(): Promise<void> {
    const entity = this._config?.entity;
    if (!entity || !this.hass?.callWS || !this.hass.states[entity] || !this.isConnected) return;
    const days = this._days;
    const key = `${entity}@${days}`;
    const current = this._history;
    if (current?.key === key && (current.loading || Date.now() - current.fetched < REFRESH)) return;
    // The previous graph of the same period stays until the new one is there.
    const pending: History = { key, fetched: Date.now(), loading: true, states: [], statistics: [] };
    if (current?.key === key) Object.assign(pending, { states: current.states, statistics: current.statistics });
    this._history = pending;

    const end = Date.now();
    const start = end - days * DAY;
    const statesStart = end - Math.min(Math.max(days * DAY, MIN_STATES), MAX_STATES);
    const hass = this.hass;
    let states: HistoryState[] = pending.states;
    let statistics: StatisticsRow[] = pending.statistics;
    try {
      const result = await hass.callWS!<Record<string, HistoryState[]>>({
        type: 'history/history_during_period',
        start_time: new Date(statesStart).toISOString(),
        end_time: new Date(end).toISOString(),
        entity_ids: [entity],
        minimal_response: true,
        no_attributes: true,
      });
      states = result[entity] ?? [];
      const first = states.length ? states[0].lu * 1000 : end;
      const { filter } = readSensor(hass.states[entity], this._config!);
      const found = states.some((s) => accepts(parseState(s.s), filter));
      const statisticsStart = found ? start : Math.min(start, end - MAX_LOOKBACK);
      if (first > statisticsStart + HOUR) {
        const rows = await hass.callWS!<Record<string, StatisticsRow[]>>({
          type: 'recorder/statistics_during_period',
          start_time: new Date(statisticsStart).toISOString(),
          end_time: new Date(first).toISOString(),
          statistic_ids: [entity],
          period: 'hour',
          types: ['mean', 'min', 'max'],
        });
        statistics = (rows[entity] ?? []).map((row) => ({ ...row, end: Math.min(row.end, first) }));
      } else {
        statistics = [];
      }
    } catch (err) {
      console.warn(`${CARD_TAG}: no history for ${entity}`, err);
    }
    // The config may have changed meanwhile, and another request be under way.
    if (this._history === pending) this._history = { ...pending, loading: false, states, statistics };
  }

  /** The sensor's valid readings, oldest first, as far as the recorder and its statistics go. */
  private _segments(sensor: SensorState, stateObj: HassEntity, now: number): Segment[] {
    const key = `${stateObj.entity_id}@${this._days}`;
    const history = this._history?.key === key ? this._history : undefined;
    const states = history?.states.length
      ? history.states
      : [{ s: stateObj.state, lu: Date.parse(stateObj.last_changed) / 1000 }];
    return [
      ...segmentsFromStatistics(history?.statistics ?? [], sensor.filter),
      ...segmentsFromStates(states, sensor.filter, now),
    ];
  }

  /* ---------- text ---------- */

  private _t(key: string, vars?: Record<string, string>): string {
    return localize(key, this._lang, vars);
  }

  private get _lang(): Lang {
    return resolveLanguage(this._config?.language, this.hass);
  }

  private _number(value: number, decimals: number, signed = false): string {
    return new Intl.NumberFormat(intlLocale(this._lang), {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      signDisplay: signed ? 'exceptZero' : 'auto',
    }).format(value);
  }

  private _percent(value: number): string {
    return new Intl.NumberFormat(intlLocale(this._lang), { style: 'percent', maximumFractionDigits: 0 }).format(
      value / 100,
    );
  }

  private get _unit(): LengthUnit {
    return displayUnit(this._config!);
  }

  private _length(metres: number, signed = false): string {
    const unit = this._unit;
    const value = metres / METRES[unit];
    if (unit === 'ft') {
      const text = feetAndInches(value);
      return signed && Math.round(value * 12) > 0 ? `+${text}` : text;
    }
    return `${this._number(value, LENGTH_DECIMALS[unit], signed)}${NBSP}${this._t(`units.${unit}`)}`;
  }

  /** A mark of the graph's height axis; whole feet go without inches. */
  private _mark(value: number, decimals: number): string {
    if (this._unit !== 'ft') return `${this._number(value, decimals)}${NBSP}${this._t(`units.${this._unit}`)}`;
    return Number.isInteger(value) ? `${value}\u2032` : feetAndInches(value);
  }

  private _volume(m3: number): string {
    const unit = this._config!.volume_unit;
    return `${this._number(m3 / CUBIC_METRES[unit], VOLUME_DECIMALS[unit])}${NBSP}${this._t(`units.${unit}`)}`;
  }

  /** "3 h ago", in the card's language; "3 h" in a compact card. */
  private _ago(time: number): string {
    const minutes = Math.max(1, Math.round((Date.now() - time) / MINUTE));
    const [amount, unit] =
      minutes < 60
        ? ([minutes, 'minute'] as const)
        : minutes < 48 * 60
          ? ([Math.round(minutes / 60), 'hour'] as const)
          : ([Math.round(minutes / 1440), 'day'] as const);
    const locale = intlLocale(this._lang);
    return this._compact
      ? new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(amount)
      : new Intl.RelativeTimeFormat(locale, { style: 'short' }).format(-amount, unit);
  }

  private _formatTime = (time: number, step: TimeStep): string => {
    const options: Record<TimeStep, Intl.DateTimeFormatOptions> = {
      hour: { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' },
      day: { day: 'numeric', month: 'short' },
      month: { month: 'short' },
    };
    return new Intl.DateTimeFormat(intlLocale(this._lang), options[step]).format(time);
  };

  /** The title: the config's, else the sensor's device name, else "Manure pit". */
  private _title(): string {
    const cfg = this._config!;
    if (cfg.title) return cfg.title;
    const deviceId = cfg.entity ? this.hass?.entities?.[cfg.entity]?.device_id : undefined;
    const device = deviceId ? this.hass?.devices?.[deviceId] : undefined;
    return device?.name_by_user || device?.name || this._t('card.default_title');
  }

  /* ---------- render ---------- */

  /** The reading to show: the sensor's, or its last valid one while it has none. */
  private _look(pit: Pit, sensor: SensorState, stateObj: HassEntity): View {
    const { measure, stale_after } = this._config!;
    const end = Date.now();
    const segments = this._segments(sensor, stateObj, end);
    const start = end - this._days * DAY;
    this._period = { start, end };
    const points = resample(
      segments.map((s) => ({ ...s, value: levelOf(pit, s.value * sensor.factor, measure) })),
      start,
      end,
      POINTS,
    );

    const last = segments[segments.length - 1];
    const value = sensor.value ?? last?.value;
    const updated = Date.parse(stateObj.last_updated);
    // Where the sensor's blind zone starts, when that is what it reports now.
    const zone = sensor.tooClose ? levelOf(pit, parseState(stateObj.state) * sensor.factor, measure) : 0;
    const before = last && levelOf(pit, last.value * sensor.factor, measure);
    const margin = lengthOf(this._config!, 'too_close_margin') ?? TOO_CLOSE_MARGIN;
    // Until the recorder has answered, a missing last height means nothing yet.
    const waiting = !last && !!this.hass?.callWS && (this._history?.loading ?? true);
    const tooClose = sensor.tooClose && !waiting && closeMeansFull(pit, zone, before, margin);
    const time = sensor.value === undefined && !tooClose ? last?.end : Number.isFinite(updated) ? updated : undefined;
    const reading = tooClose
      ? readPit(pit, Math.max(pit.usable, zone), 'level')
      : value === undefined
        ? null
        : readPit(pit, value * sensor.factor, measure);
    const limit = durationMs(stale_after);
    const old = limit > 0 && time !== undefined && end - time > limit;
    const status: SensorStatus = !reading
      ? 'none'
      : old
        ? 'old'
        : tooClose
          ? 'close'
          : sensor.value === undefined
            ? 'stale'
            : 'ok';
    const notice =
      sensor.value !== undefined || tooClose
        ? old
          ? this._t('card.too_old')
          : undefined
        : sensor.tooClose
          ? this._t(waiting ? 'card.loading' : 'card.obstructed')
          : sensor.tooFar
            ? this._t('card.too_far')
            : sensor.ignored
              ? this._t('card.ignored', { value: sensor.text })
              : this._t(stateObj.state === 'unavailable' ? 'card.unavailable' : 'card.unknown');
    return { sensor, status, reading, tooClose, time, notice, points };
  }

  protected render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass) return nothing;
    const pit = pitFromConfig(cfg);
    const stateObj = cfg.entity ? this.hass.states[cfg.entity] : undefined;
    const sensor = stateObj && readSensor(stateObj, cfg);
    let message: string | undefined;
    if (!cfg.entity) message = this._t('card.no_entity');
    else if (!stateObj || !sensor) message = this._t('card.entity_not_found', { entity: cfg.entity });
    else if (Number.isNaN(sensor.factor)) {
      const unit = String(stateObj.attributes.unit_of_measurement);
      message = this._t('card.not_a_length', { entity: cfg.entity, unit });
    } else if (!pit) message = this._t('card.no_depth');

    return html`
      <ha-card
        class=${this._compact ? 'compact' : ''}
        style=${styleMap({ '--pit-manure': cssColor(cfg.color), '--graph-height': `${Number(cfg.graph_height) || DEFAULTS.graph_height}px` })}
      >
        <div class="header">
          <ha-icon icon=${cfg.icon || DEFAULT_ICON}></ha-icon>
          <div class="title">${this._title()}</div>
        </div>
        ${message ? html`<div class="message">${message}</div>` : this._renderPit(pit!, this._look(pit!, sensor!, stateObj!))}
      </ha-card>
    `;
  }

  private _renderPit(pit: Pit, view: View): TemplateResult {
    const cfg = this._config!;
    const { reading, status, tooClose } = view;
    const high = tooClose || (status === 'ok' && !!reading && cfg.high_level > 0 && reading.percent >= cfg.high_level);
    const depth = this._length(pit.depth);
    return html`
      <div class="body" role="button" tabindex="0" @click=${this._moreInfo} @keydown=${this._keydown}>
        ${
          cfg.show_pit
            ? html`<div class="drawing">
                ${drawPit(pit, reading, {
                  showSensor: cfg.measure === 'distance',
                  high,
                  status,
                  title: tooClose
                    ? this._t('card.too_close')
                    : reading
                      ? this._t('card.pit_tooltip', { level: this._length(reading.level), depth })
                      : this._t('card.pit_empty_tooltip', { depth }),
                })}
              </div>`
            : nothing
        }
        <div class="stats">${this._renderStats(pit, view, high)}</div>
      </div>
      ${cfg.show_graph ? this._renderGraph(pit, view.points) : nothing}
    `;
  }

  /** How much the height changed over the graph's period, when the readings go back to its start. */
  private _change(points: Point[]): number | undefined {
    const { start, end } = this._period;
    if (points.length < 2 || points[0].time - start > (end - start) * 0.1) return undefined;
    return points[points.length - 1].value - points[0].value;
  }

  private _renderStats(pit: Pit, view: View, high: boolean): TemplateResult {
    const cfg = this._config!;
    const { status, tooClose, time, notice } = view;
    // Too close to measure: the pit is full, but no number is known.
    const r = tooClose ? null : view.reading;
    const change = tooClose ? undefined : this._change(view.points);
    // A value the pit's description can't give is undefined, and its line is left out.
    const volume = (v: number | undefined) => (!pit.area ? undefined : v === undefined ? DASH : this._volume(v));
    const values: Record<Row, string | undefined> = {
      level: r ? this._length(r.level) : DASH,
      percent: r ? this._percent(r.percent) : DASH,
      room: r ? this._length(r.room) : DASH,
      volume: volume(r?.volume),
      room_volume: volume(r?.roomVolume),
      distance: r ? this._length(r.distance) : DASH,
      change: change === undefined ? DASH : this._length(change, true),
      updated: time === undefined ? DASH : this._ago(time),
    };
    const primary =
      cfg.primary === 'none' ? undefined : values[cfg.primary] === undefined ? DEFAULTS.primary : cfg.primary;
    const icons = cfg.labels === 'icons' || this._compact;
    const days = this._number(this._days, Number.isInteger(this._days) ? 0 : 1);

    return html`
      ${
        tooClose
          ? html`<div class="main">
              <span class="value full"><ha-icon icon="mdi:alert"></ha-icon>${this._t('card.too_close')}</span>
            </div>`
          : primary || high
            ? html`<div class="main">
                ${primary ? html`<span class="value">${values[primary]}</span>` : nothing}
                ${primary && r && !this._compact ? html`<span class="unit">${this._t(`card.main_${primary}`)}</span>` : nothing}
                ${high ? html`<span class="badge"><ha-icon icon="mdi:alert-outline"></ha-icon>${this._t('card.high')}</span>` : nothing}
              </div>`
            : nothing
      }
      ${notice ? html`<div class="notice ${status}"><ha-icon icon="mdi:alert-circle-outline"></ha-icon>${notice}</div>` : nothing}
      <dl class=${status === 'ok' || status === 'close' ? '' : 'stale'}>
        ${cfg.rows
          .filter((row) => values[row] !== undefined)
          .map((row) => {
            const label = this._t(`card.${row}`, { days });
            return html`<div class="row ${icons ? 'with-icon' : ''} ${row === 'updated' ? `updated ${status}` : ''}">
              ${
                icons
                  ? html`<dt class="icon" title=${label} aria-label=${label}>
                      <ha-icon icon=${ROW_ICONS[row]}></ha-icon>
                    </dt>`
                  : html`<dt>${label}</dt>`
              }
              <dd>${values[row]}</dd>
            </div>`;
          })}
      </dl>
    `;
  }

  private _renderGraph(pit: Pit, points: Point[]): TemplateResult {
    const cfg = this._config!;
    const { width, height } = this._graphSize;
    const label = this._t('card.graph_label', { days: this._number(this._days, 0) });
    this._points = points;
    this._frame = undefined;
    let content: TemplateResult | typeof nothing = nothing;
    if (!points.length) {
      const loading = this._history?.loading;
      content = html`<div class="message">${this._t(loading ? 'card.loading' : 'card.no_history')}</div>`;
    } else if (width > 0 && height > 0) {
      const metres = METRES[this._unit];
      const shown = points.map((p) => ({ ...p, value: p.value / metres }));
      const whole = cfg.graph_scale !== 'auto';
      const [min, max] = whole ? [0, pit.depth / metres] : this._fit(shown, metres);
      const index = this._hover === undefined ? -1 : this._nearest(this._hover);
      const hover = shown[index];
      const graph = drawGraph(shown, {
        width,
        height,
        ...this._period,
        min,
        max,
        limit: pit.usable < pit.depth ? pit.usable / metres : undefined,
        limitLabel: this._t('card.limit'),
        area: whole,
        hover,
        feet: this._unit === 'ft',
        formatValue: (value, decimals) => this._mark(value, decimals),
        formatTime: this._formatTime,
        label,
      });
      this._frame = graph.frame;
      content = html`${graph.svg}${hover ? this._renderTooltip(points[index], width) : nothing}`;
    }
    return html`
      <div
        class="graph"
        @click=${this._moreInfo}
        @pointermove=${this._pointer}
        @pointerdown=${this._pointer}
        @pointerleave=${this._leave}
        @pointercancel=${this._leave}
      >
        ${content}
      </div>
    `;
  }

  /** The height axis around the readings, at least 10 cm tall, so sensor noise doesn't look like a flood. */
  private _fit(points: Point[], metres: number): [number, number] {
    const values = points.map((p) => p.value);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const span = Math.max((high - low) * 1.2, 0.1 / metres);
    const min = Math.max((low + high) / 2 - span / 2, 0);
    return [min, min + span];
  }

  private _renderTooltip(point: Point, width: number): TemplateResult {
    const { left, right } = this._frame!;
    const { start, end } = this._period;
    const x = left + ((point.time - start) / (end - start)) * (right - left);
    const time = new Intl.DateTimeFormat(intlLocale(this._lang), {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(point.time);
    // On the side of the pointer that has the room.
    const side = x > width / 2 ? { right: `${width - x + 10}px` } : { left: `${x + 10}px` };
    return html`<div class="tooltip" style=${styleMap(side)}>
      <strong>${this._length(point.value)}</strong><span>${time}</span>
    </div>`;
  }

  /** The point nearest to a time. */
  private _nearest(time: number): number {
    let best = -1;
    this._points.forEach((p, i) => {
      if (best < 0 || Math.abs(p.time - time) < Math.abs(this._points[best].time - time)) best = i;
    });
    return best;
  }

  private _pointer(ev: PointerEvent): void {
    if (!this._frame) return;
    const { left, right } = this._frame;
    const x = ev.clientX - (ev.currentTarget as HTMLElement).getBoundingClientRect().left;
    const share = Math.min(Math.max((x - left) / (right - left), 0), 1);
    this._hover = this._period.start + share * (this._period.end - this._period.start);
  }

  private _leave(): void {
    this._hover = undefined;
  }

  private _moreInfo(): void {
    if (!this._config?.entity) return;
    this.dispatchEvent(
      new CustomEvent('hass-more-info', { detail: { entityId: this._config.entity }, bubbles: true, composed: true }),
    );
  }

  private _keydown(ev: KeyboardEvent): void {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      this._moreInfo();
    }
  }

  static styles = css`
    /* As tall as the sections slot when it has a fixed height (auto otherwise), so ha-card can fill it. */
    :host {
      display: block;
      height: 100%;
      --pit-wall: var(--secondary-text-color, #727272);
      --pit-high: var(--warning-color, #ffa600);
    }
    ha-card {
      padding: 12px 16px 16px;
      height: 100%;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      /* Lets the layout follow the card's own width, not the screen's. */
      container-type: inline-size;
    }
    ha-card.compact {
      padding: 12px 8px;
    }
    .header {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
    }
    .header ha-icon {
      color: var(--pit-manure);
      flex-shrink: 0;
    }
    .title {
      min-width: 0;
      font-size: 1.15em;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .body {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      gap: 16px;
      border-radius: 8px;
      outline: none;
      cursor: pointer;
    }
    .body:focus-visible {
      box-shadow: 0 0 0 2px var(--primary-color);
    }
    .drawing {
      flex: 0 1 150px;
      max-width: 40%;
      display: flex;
    }
    svg.pit {
      width: 100%;
      height: auto;
    }
    .wall {
      fill: none;
      stroke: var(--pit-wall);
      stroke-linejoin: round;
    }
    .manure {
      fill: var(--pit-manure);
    }
    .high .manure {
      fill: var(--pit-high);
    }
    .surface {
      stroke: color-mix(in srgb, var(--pit-manure) 60%, black);
      stroke-width: 1.5px;
    }
    .high .surface {
      stroke: color-mix(in srgb, var(--pit-high) 60%, black);
    }
    .limit {
      stroke: var(--secondary-text-color, #727272);
      stroke-width: 1px;
      stroke-dasharray: 4 3;
    }
    /* The sensor is a status light; the pit fades without a current reading, so it doesn't pass for the real level. */
    svg.pit {
      --pit-status: var(--success-color, #43a047);
    }
    svg.status-close,
    svg.status-stale {
      --pit-status: var(--warning-color, #ffa600);
    }
    svg.status-old,
    svg.status-none {
      --pit-status: var(--error-color, #db4437);
    }
    .status-stale .structure,
    .status-old .structure {
      opacity: 0.5;
      filter: grayscale(0.6);
    }
    .status-none .structure {
      opacity: 0.25;
    }
    .sensor rect {
      fill: var(--pit-status);
    }
    .beam {
      stroke: var(--pit-status);
      stroke-width: 1px;
      stroke-dasharray: 3 3;
    }
    .stats {
      flex: 1;
      min-width: 0;
    }
    .main {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 4px 6px;
      margin-bottom: 8px;
    }
    .main .value {
      font-size: 2em;
      font-weight: 500;
      line-height: 1.1;
    }
    ha-card.compact .main .value {
      font-size: 1.6em;
    }
    /* Words, longer than a number. */
    .main .value.full,
    ha-card.compact .main .value.full {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 1.35em;
    }
    .value.full ha-icon {
      flex-shrink: 0;
      color: var(--pit-high);
    }
    .main .unit {
      color: var(--secondary-text-color);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      align-self: center;
      font-size: 0.8em;
      font-weight: 500;
      padding: 1px 8px 1px 5px;
      border-radius: 10px;
      color: var(--primary-text-color);
      background: color-mix(in srgb, var(--pit-high) 24%, transparent);
      --mdc-icon-size: 14px;
    }
    .badge ha-icon {
      color: var(--pit-high);
    }
    .notice {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-bottom: 6px;
      font-size: 0.85em;
      --mdc-icon-size: 16px;
    }
    .notice ha-icon {
      flex-shrink: 0;
      color: var(--error-color, #db4437);
    }
    .notice.stale ha-icon {
      color: var(--warning-color, #ffa600);
    }
    dl {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.9em;
    }
    .row.with-icon {
      justify-content: flex-start;
      gap: 10px;
    }
    ha-card.compact .row.with-icon {
      gap: 6px;
    }
    dt {
      color: var(--secondary-text-color);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    dt.icon {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      --mdc-icon-size: 18px;
    }
    dd {
      margin: 0;
      font-weight: 500;
      white-space: nowrap;
      text-align: right;
    }
    dl.stale dd {
      color: var(--secondary-text-color);
    }
    .row.updated.stale dt.icon {
      color: var(--warning-color, #ffa600);
    }
    .row.updated.old dt.icon,
    .row.updated.none dt.icon {
      color: var(--error-color, #db4437);
    }
    .message {
      padding: 8px 0;
      color: var(--secondary-text-color);
      overflow-wrap: anywhere;
    }
    /* As tall as graph_height, or what a fixed-height card leaves. The plot is out of the flow: it follows. */
    .graph {
      position: relative;
      flex: 1 1 var(--graph-height);
      min-height: 60px;
      margin-top: 12px;
      cursor: pointer;
      touch-action: pan-y;
    }
    .graph .message {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
    }
    svg.plot {
      position: absolute;
      inset: 0;
    }
    .grid {
      stroke: var(--divider-color, rgba(0, 0, 0, 0.12));
      stroke-width: 1px;
    }
    .tick {
      fill: var(--secondary-text-color);
      font-size: 11px;
      /* Readable over the line and the grid. */
      paint-order: stroke;
      stroke: var(--card-background-color, #fff);
      stroke-width: 3px;
    }
    .line {
      fill: none;
      stroke: var(--pit-manure);
      stroke-width: 2px;
      stroke-linejoin: round;
      stroke-linecap: round;
    }
    .line.missing {
      stroke-dasharray: 2 5;
    }
    .area {
      fill: var(--pit-manure);
      opacity: 0.18;
    }
    .dot {
      fill: var(--pit-manure);
      stroke: var(--card-background-color, #fff);
      stroke-width: 2px;
    }
    .crosshair {
      stroke: var(--secondary-text-color);
      stroke-width: 1px;
    }
    .tooltip {
      position: absolute;
      top: 4px;
      display: flex;
      flex-direction: column;
      padding: 4px 8px;
      border-radius: 6px;
      font-size: 0.8em;
      white-space: nowrap;
      pointer-events: none;
      color: var(--primary-text-color);
      background: var(--card-background-color, #fff);
      border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
    }
    .tooltip span {
      color: var(--secondary-text-color);
    }
    /* The pit above the numbers when the card is too narrow for both (in em, so larger text stacks sooner). */
    @container (max-width: 16em) {
      .body {
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
      }
      .drawing {
        flex: none;
        max-width: 150px;
        width: 100%;
        align-self: center;
      }
      .stats {
        flex: none;
      }
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'fosse-pit-card': FossePitCard;
  }
}
