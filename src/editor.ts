import { LitElement, html, css, nothing, TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';

import type { FossePitCardConfig, HomeAssistant, Row } from './types';
import { DEFAULTS, DEFAULT_ICON, EDITOR_TAG, MAIN_VALUES, ROWS, ResolvedConfig } from './const';
import { parseExclude } from './history';
import { Lang, intlLocale, localize, resolveLanguage } from './localize/localize';
import { LENGTH_KEYS, LengthKey, displayUnit, levelOf, pitFromConfig } from './pit';
import { readSensor } from './reading';
import { LENGTH_UNITS, LengthUnit, METRES, VOLUME_UNITS, feetAndInches } from './units';

/** Number boxes step by what makes sense for the unit. */
const LENGTH_STEP: Record<LengthUnit, number> = { m: 0.001, cm: 0.1, mm: 0.1, ft: 0.01, in: 0.1 };

// Material Design Icons "drag" (mdiDrag).
const DRAG_ICON =
  'M7,19V17H9V19H7M11,19V17H13V19H11M15,19V17H17V19H15M7,15V13H9V15H7M11,15V13H13V15H11M15,15V13H17V15H15M7,11V9H9V11H7M11,11V9H13V11H11M15,11V9H17V11H15M7,7V5H9V7H7M11,7V5H13V7H11M15,7V5H17V7H15Z';

const sameOrder = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id, i) => id === b[i]);

declare global {
  interface Window {
    loadCardHelpers?: () => Promise<{
      createCardElement(config: Record<string, unknown>): HTMLElement & {
        constructor: { getConfigElement?: () => Promise<unknown> };
      };
    }>;
  }
}

interface FormSchema {
  name: string;
  type?: string;
  title?: string;
  flatten?: boolean;
  expanded?: boolean;
  selector?: Record<string, unknown>;
  schema?: FormSchema[];
}

@customElement(EDITOR_TAG)
export class FossePitCardEditor extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private _config?: FossePitCardConfig;
  /**
   * Every tile in display order, hidden ones included, so a tile switched off keeps its place in the list
   * while editing. The config only stores the visible ones.
   */
  @state() private _order: Row[] = [...ROWS];
  /** The error values as typed: "500, " is on its way to "500, 9999", and must not lose its comma. */
  @state() private _exclude = '';

  public setConfig(config: FossePitCardConfig): void {
    this._config = config;
    const codes = parseExclude(config.exclude_values);
    if (codes.join() !== parseExclude(this._exclude).join()) this._exclude = codes.join(', ');
    const visible = this._visible();
    // Rebuild the list only when the visible order changed outside of it (e.g. in YAML).
    if (
      !sameOrder(
        this._order.filter((row) => visible.includes(row)),
        visible,
      )
    ) {
      this._order = [...visible, ...ROWS.filter((row) => !visible.includes(row))];
    }
  }

  public connectedCallback(): void {
    super.connectedCallback();
    // `ha-sortable`, `ha-switch` and `ha-expansion-panel` are lazy-loaded by Home Assistant. Loading the
    // entities card's editor, which uses them, makes sure they are defined.
    if ((!customElements.get('ha-form') || !customElements.get('ha-sortable')) && window.loadCardHelpers) {
      window.loadCardHelpers().then(async (helpers) => {
        const card = await helpers.createCardElement({ type: 'entities', entities: [] });
        await card.constructor.getConfigElement?.();
        this.requestUpdate();
      });
    }
  }

  /** Each length's unit for the form: its own, or the default one. */
  private _lengthUnits(): Record<string, string> {
    const unit = this._config?.unit ?? DEFAULTS.unit;
    return Object.fromEntries(LENGTH_KEYS.map((key) => [`${key}_unit`, this._config?.[`${key}_unit`] ?? unit]));
  }

  /** The tiles shown, in order. */
  private _visible(): Row[] {
    return [...(this._config?.rows ?? DEFAULTS.rows)].filter((row): row is Row => ROWS.includes(row));
  }

  private get _lang(): Lang {
    return resolveLanguage(this._config?.language, this.hass);
  }

  private _t(key: string, vars?: Record<string, string>): string {
    return localize(key, this._lang, vars);
  }

  protected render(): TemplateResult | typeof nothing {
    if (!this.hass || !this._config) return nothing;
    return html`
      <ha-form
        .hass=${this.hass}
        .data=${{ ...DEFAULTS, sensor_unit: this._config.unit ?? DEFAULTS.unit, ...this._lengthUnits(), ...this._config, exclude_values: this._exclude }}
        .schema=${this._schema()}
        .computeLabel=${this._computeLabel}
        .computeHelper=${this._computeHelper}
        @value-changed=${this._valueChanged}
      ></ha-form>
      ${this._renderCheck()}
      <ha-expansion-panel outlined .header=${this._t('editor.tiles')}>
        <div class="hint">${this._t('editor.tiles_hint')}</div>
        ${this._renderTiles()}
      </ha-expansion-panel>
    `;
  }

  /** What the settings give with the sensor's value right now, to compare with a measuring stick. */
  private _renderCheck(): TemplateResult | typeof nothing {
    const cfg = { ...DEFAULTS, ...this._config! } as ResolvedConfig;
    const pit = pitFromConfig(cfg);
    const stateObj = cfg.entity ? this.hass.states[cfg.entity] : undefined;
    if (!pit || !stateObj) return nothing;
    const sensor = readSensor(stateObj, cfg);
    if (Number.isNaN(sensor.factor)) return nothing;
    const unit = displayUnit(cfg);
    const number = (value: number, decimals: number) =>
      new Intl.NumberFormat(intlLocale(this._lang), { maximumFractionDigits: decimals }).format(value);
    const decimals = { m: 3, cm: 1, mm: 0, in: 1 };
    const length = (metres: number) =>
      unit === 'ft'
        ? feetAndInches(metres / METRES.ft, 1, (inches) => number(inches, 1))
        : `${number(metres / METRES[unit], decimals[unit])}\u00a0${this._t(`units.${unit}`)}`;
    const value = sensor.text;
    let reading = '';
    if (sensor.tooClose) reading = this._t('editor.check_too_close', { value });
    else if (sensor.tooFar) reading = this._t('editor.check_too_far', { value });
    else if (sensor.ignored) reading = this._t('editor.check_ignored', { value });
    else if (sensor.value !== undefined) {
      const metres = sensor.value * sensor.factor;
      const level = levelOf(pit, metres, cfg.measure);
      const exact = cfg.measure === 'level' ? metres : pit.sensorHeight - metres;
      // A few centimetres past the floor or the rim is the sensor's own error.
      reading =
        Math.abs(exact - level) > 0.05
          ? this._t('editor.check_outside', { value })
          : this._t('editor.check_reading', { value, level: length(level) });
    }
    return html`<div class="note">
      ${cfg.measure === 'distance' ? html`<div>${this._t('editor.check_sensor', { height: length(pit.sensorHeight) })}</div>` : nothing}
      ${reading ? html`<div>${reading}</div>` : nothing}
    </div>`;
  }

  private _renderTiles(): TemplateResult {
    const visible = new Set(this._visible());
    return html`
      <ha-sortable handle-selector=".handle" @item-moved=${this._tileMoved}>
        <div class="tiles">
          ${repeat(
            this._order,
            (row) => row,
            (row) => html`
              <div class="tile ${visible.has(row) ? '' : 'hidden'}">
                <div class="handle" title=${this._t('editor.drag')}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${DRAG_ICON}></path></svg>
                </div>
                <span class="name">${this._t(`editor.row_${row}`)}</span>
                <ha-switch
                  .checked=${visible.has(row)}
                  aria-label=${this._t(`editor.row_${row}`)}
                  @change=${(ev: Event) => this._toggleTile(row, (ev.target as HTMLInputElement).checked)}
                ></ha-switch>
              </div>
            `,
          )}
        </div>
      </ha-sortable>
    `;
  }

  private _tileMoved(ev: CustomEvent<{ oldIndex: number; newIndex: number }>): void {
    ev.stopPropagation();
    const { oldIndex, newIndex } = ev.detail;
    const order = [...this._order];
    order.splice(newIndex, 0, order.splice(oldIndex, 1)[0]);
    this._order = order;
    const visible = new Set(this._visible());
    this._setRows(order.filter((row) => visible.has(row)));
  }

  private _toggleTile(row: Row, on: boolean): void {
    const visible = new Set(this._visible());
    if (on) visible.add(row);
    else visible.delete(row);
    this._setRows(this._order.filter((r) => visible.has(r)));
  }

  /** The tiles in the config; left out when they are the default ones, in the default order. */
  private _setRows(rows: Row[]): void {
    const config: FossePitCardConfig = { ...this._config!, rows };
    if (sameOrder(rows, DEFAULTS.rows)) delete config.rows;
    this._update(config);
  }

  private _select(name: string, values: readonly string[], prefix: string, mode = 'dropdown'): FormSchema {
    return {
      name,
      selector: {
        select: { mode, options: values.map((value) => ({ value, label: this._t(`editor.${prefix}${value}`) })) },
      },
    };
  }

  /** A length and, beside it, its unit (the default unit unless another is chosen). */
  private _length(key: LengthKey): FormSchema {
    const cfg = { ...DEFAULTS, ...this._config! };
    const unit = cfg[`${key}_unit`] ?? cfg.unit;
    return this._grid(
      { name: key, selector: { number: { min: 0, step: LENGTH_STEP[unit], mode: 'box' } } },
      {
        name: `${key}_unit`,
        selector: {
          select: { mode: 'dropdown', options: LENGTH_UNITS.map((u) => ({ value: u, label: this._t(`units.${u}`) })) },
        },
      },
    );
  }

  private _grid(...schema: FormSchema[]): FormSchema {
    return { name: '', type: 'grid', schema };
  }

  private _section(name: string, expanded: boolean, schema: FormSchema[]): FormSchema {
    return { name: '', type: 'expandable', flatten: true, expanded, title: this._t(`editor.section_${name}`), schema };
  }

  /** The chosen sensor, and the unit Home Assistant has for it ('' when it has none). */
  private get _sensor(): { state: string; unit: string } | undefined {
    const stateObj = this._config?.entity ? this.hass.states[this._config.entity] : undefined;
    return stateObj && { state: stateObj.state, unit: String(stateObj.attributes.unit_of_measurement ?? '') };
  }

  private _schema(): FormSchema[] {
    const cfg = { ...DEFAULTS, ...this._config! };
    const distance = cfg.measure === 'distance';
    // The error values are in the sensor's unit, whatever the pit's is.
    const sensorUnit = this._sensor?.unit || this._t(`units.${cfg.sensor_unit ?? cfg.unit}`);
    const sameUnit = { value: '', label: this._t('editor.same_unit') };
    return [
      { name: 'entity', selector: { entity: { domain: ['sensor', 'input_number', 'number'] } } },
      ...(this._sensor?.unit === '' ? [this._select('sensor_unit', LENGTH_UNITS, 'unit_')] : []),
      this._select('measure', ['distance', 'level'], 'measure_', 'list'),
      this._section('ignored', true, [
        ...(distance
          ? [
              this._grid(
                ...['too_close_value', 'too_far_value'].map((name) => ({
                  name,
                  selector: { number: { min: 0, step: 'any', mode: 'box', unit_of_measurement: sensorUnit } },
                })),
              ),
            ]
          : []),
        ...(distance && cfg.too_close_value !== undefined ? [this._length('too_close_margin')] : []),
        { name: 'exclude_values', selector: { text: {} } },
        this._length('min_reading'),
        this._length('max_reading'),
      ]),
      this._section('pit', true, [
        this._length('pit_depth'),
        ...(distance
          ? [this._select('sensor_position', ['below', 'above'], 'position_'), this._length('sensor_offset')]
          : []),
        this._length('freeboard'),
        this._select('shape', ['none', 'round', 'rectangular'], 'shape_'),
        ...(cfg.shape === 'round' ? [this._length('diameter')] : []),
        ...(cfg.shape === 'rectangular' ? [this._length('length'), this._length('width')] : []),
      ]),
      this._section('graph', false, [
        { name: 'show_graph', selector: { boolean: {} } },
        { name: 'days', selector: { number: { min: 1, max: 1095, step: 1, mode: 'box' } } },
        this._grid(this._select('graph_scale', ['pit', 'auto'], 'scale_'), {
          name: 'graph_height',
          selector: { number: { min: 60, max: 600, step: 10, mode: 'box', unit_of_measurement: 'px' } },
        }),
      ]),
      this._section('display', false, [
        { name: 'title', selector: { text: {} } },
        this._grid(
          { name: 'icon', selector: { icon: { placeholder: DEFAULT_ICON } } },
          { name: 'color', selector: { ui_color: { include_none: true } } },
        ),
        this._grid(
          {
            name: 'primary',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  ...MAIN_VALUES.map((row) => ({ value: row, label: this._t(`editor.row_${row}`) })),
                  { value: 'none', label: this._t('editor.primary_none') },
                ],
              },
            },
          },
          this._select('labels', ['text', 'icons'], 'labels_'),
        ),
        this._grid(
          {
            name: 'display_unit',
            selector: {
              select: {
                mode: 'dropdown',
                options: [sameUnit, ...LENGTH_UNITS.map((u) => ({ value: u, label: this._t(`editor.unit_${u}`) }))],
              },
            },
          },
          this._select('volume_unit', VOLUME_UNITS, 'volume_'),
        ),
        {
          name: 'high_level',
          selector: { number: { min: 0, max: 100, step: 5, mode: 'slider', unit_of_measurement: '%' } },
        },
        { name: 'show_pit', selector: { boolean: {} } },
        { name: 'stale_after', selector: { duration: { enable_day: true } } },
        this._select('language', ['auto', 'en', 'fr'], 'lang_'),
      ]),
    ];
  }

  private _computeLabel = (schema: FormSchema): string =>
    this._t(LENGTH_KEYS.some((key) => schema.name === `${key}_unit`) ? 'editor.length_unit' : `editor.${schema.name}`);

  private _computeHelper = (schema: FormSchema): string | undefined => {
    switch (schema.name) {
      case 'entity': {
        const sensor = this._sensor;
        if (!sensor) return undefined;
        const { state, unit } = sensor;
        return unit ? this._t('editor.entity_unit', { unit, state }) : this._t('editor.entity_no_unit', { state });
      }
      case 'min_reading':
      case 'max_reading':
        return this._t('editor.range_helper');
      case 'too_close_value':
      case 'too_far_value':
      case 'too_close_margin':
      case 'exclude_values':
      case 'pit_depth':
      case 'sensor_offset':
      case 'freeboard':
      case 'days':
      case 'title':
      case 'high_level':
      case 'stale_after':
        return this._t(`editor.${schema.name}_helper`);
      default:
        return undefined;
    }
  };

  private _valueChanged(ev: CustomEvent): void {
    const value: Record<string, unknown> = { ...this._config, ...ev.detail.value };

    this._exclude = String(value.exclude_values ?? '');
    const codes = parseExclude(this._exclude);
    value.exclude_values = codes.length ? codes : undefined;

    const unit = (value.unit ?? DEFAULTS.unit) as LengthUnit;
    // A length's own unit is only kept when it differs from the config's default, `unit`. Changing it keeps the
    // number: it is read in the new unit (typing 44.5, then choosing "mm").
    for (const key of LENGTH_KEYS) if (value[`${key}_unit`] === unit) delete value[`${key}_unit`];

    // Only kept when it says something: the sensor has no unit, and it isn't the default one.
    const stateObj = typeof value.entity === 'string' ? this.hass.states[value.entity] : undefined;
    if (stateObj?.attributes.unit_of_measurement || value.sensor_unit === unit) {
      delete value.sensor_unit;
    }

    // Keep the YAML short: drop the defaults, empty fields and fields that no longer apply.
    for (const [key, def] of Object.entries(DEFAULTS)) {
      if (JSON.stringify(value[key]) === JSON.stringify(def)) delete value[key];
    }
    for (const [key, v] of Object.entries(value)) {
      if (v === '' || v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) delete value[key];
    }
    const drop = (...keys: LengthKey[]) => {
      for (const key of keys) {
        delete value[key];
        delete value[`${key}_unit`];
      }
    };
    if (value.shape !== 'round') drop('diameter');
    if (value.shape !== 'rectangular') drop('length', 'width');
    if (value.too_close_value === undefined) drop('too_close_margin');
    if (value.measure === 'level') {
      drop('sensor_offset', 'too_close_margin');
      delete value.sensor_position;
      delete value.too_close_value;
      delete value.too_far_value;
    }
    this._update(value as unknown as FossePitCardConfig);
  }

  private _update(config: FossePitCardConfig): void {
    this._config = config;
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config }, bubbles: true, composed: true }));
  }

  static styles = css`
    ha-expansion-panel {
      display: block;
      margin: 16px 0;
    }
    .hint {
      color: var(--secondary-text-color);
      font-size: 0.9em;
      margin-bottom: 8px;
    }
    .tile {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 48px;
    }
    .tile.hidden .name {
      color: var(--disabled-text-color);
    }
    .handle {
      display: flex;
      padding: 8px;
      margin-left: -8px;
      cursor: grab;
      color: var(--secondary-text-color);
    }
    .handle svg {
      width: 24px;
      height: 24px;
      fill: currentColor;
    }
    .name {
      flex: 1;
    }
    .note {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 8px 0 16px;
      padding: 12px;
      border-radius: 8px;
      color: var(--secondary-text-color);
      background: color-mix(in srgb, var(--primary-color) 8%, transparent);
    }
  `;
}
