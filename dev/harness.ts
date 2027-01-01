/**
 * Dev harness: renders several pits and the editor with a mock `hass`, plus minimal stand-ins for
 * ha-card, ha-icon and ha-form. Run with `yarn start`. URL options: `?dark&lang=fr&width=320&only=editor&shot`.
 */
import '../src/fosse-pit-card';
import '../src/editor';
import type { FossePitCard } from '../src/fosse-pit-card';
import type { FossePitCardConfig, HomeAssistant } from '../src/types';
import * as mdi from '@mdi/js';

/* ---------- stand-ins for Home Assistant elements ---------- */

class HaCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>:host{display:block;background:var(--card-background-color);
      border-radius:var(--ha-card-border-radius);box-shadow:var(--ha-card-box-shadow);color:var(--primary-text-color)}</style><slot></slot>`;
  }
}
customElements.define('ha-card', HaCard);

/** Real Material Design Icons, as Home Assistant draws them, so screenshots match. */
class HaIcon extends HTMLElement {
  static observedAttributes = ['icon'];
  attributeChangedCallback() {
    const name = (this.getAttribute('icon') ?? '').replace(/^mdi:/, '');
    const key = 'mdi' + name.replace(/(^|-)(\w)/g, (_, _dash, c: string) => c.toUpperCase());
    const path = (mdi as Record<string, string>)[key] ?? '';
    // In a shadow root: light-DOM children would shift the nodes Lit binds to while it clones templates.
    this.style.cssText = 'display:inline-flex;width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px)';
    (this.shadowRoot ?? this.attachShadow({ mode: 'open' })).innerHTML =
      `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor"><path d="${path}"/></svg>`;
  }
}
customElements.define('ha-icon', HaIcon);

interface Schema {
  name: string;
  type?: string;
  title?: string;
  selector?: Record<string, Record<string, unknown>>;
  schema?: Schema[];
}

/** Very small ha-form: enough to exercise the editor's schema, labels and value-changed events. */
class HaForm extends HTMLElement {
  data: Record<string, unknown> = {};
  schema: Schema[] = [];
  computeLabel?: (s: Schema) => string;
  computeHelper?: (s: Schema) => string | undefined;
  hass?: HomeAssistant;
  private _raf = 0;

  connectedCallback() {
    this._schedule();
  }

  _schedule() {
    cancelAnimationFrame(this._raf);
    this._raf = requestAnimationFrame(() => this._render());
  }

  private _emit(name: string, value: unknown) {
    const data = { ...this.data, [name]: value };
    this.dispatchEvent(new CustomEvent('value-changed', { detail: { value: data } }));
  }

  private _field(s: Schema): HTMLElement {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'margin:6px 0;display:flex;flex-direction:column;gap:2px;font-size:14px';
    if (s.type === 'expandable' || s.type === 'grid') {
      if (s.title) {
        const h = document.createElement('div');
        h.textContent = `▾ ${s.title}`;
        h.style.cssText = 'font-weight:600;margin-top:10px';
        wrap.append(h);
      }
      const inner = document.createElement('div');
      inner.style.cssText =
        s.type === 'grid' ? 'display:grid;grid-template-columns:1fr 1fr;gap:4px 12px' : 'padding-left:8px';
      (s.schema ?? []).forEach((c) => inner.append(this._field(c)));
      wrap.append(inner);
      return wrap;
    }
    const label = document.createElement('label');
    label.textContent = this.computeLabel?.(s) ?? s.name;
    label.style.color = 'var(--secondary-text-color)';
    wrap.append(label);
    const [kind, cfg] = Object.entries(s.selector ?? { text: {} })[0];
    const value = this.data[s.name];
    let input: HTMLElement;
    if (kind === 'boolean') {
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!value;
      cb.onchange = () => this._emit(s.name, cb.checked);
      label.prepend(cb);
      return wrap;
    } else if (kind === 'select' && cfg.multiple) {
      // Checkboxes in the chosen order, with ↑ to move one up (ha-form drags chips instead).
      const chosen = [...((value as string[]) ?? [])];
      const options = cfg.options as { value: string; label: string }[];
      const ordered = [...chosen, ...options.map((o) => o.value).filter((v) => !chosen.includes(v))];
      const list = document.createElement('div');
      ordered.forEach((v, i) => {
        const row = document.createElement('label');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = chosen.includes(v);
        cb.onchange = () => this._emit(s.name, cb.checked ? [...chosen, v] : chosen.filter((c) => c !== v));
        const up = document.createElement('button');
        up.textContent = '↑';
        up.disabled = !cb.checked || i === 0;
        up.onclick = (e) => {
          e.preventDefault();
          const next = [...chosen];
          [next[i - 1], next[i]] = [next[i], next[i - 1]];
          this._emit(s.name, next);
        };
        row.append(cb, ` ${options.find((o) => o.value === v)?.label ?? v} `, up);
        list.append(row);
      });
      list.style.cssText = 'display:flex;flex-direction:column;gap:2px';
      input = list;
    } else if (kind === 'select' || kind === 'entity') {
      const options =
        kind === 'entity'
          ? Object.keys(this.hass?.states ?? {}).map((e) => ({ value: e, label: e }))
          : (cfg.options as { value: string; label: string }[]);
      const sel = document.createElement('select');
      options.forEach((o) => sel.append(new Option(o.label, o.value, false, o.value === (value ?? ''))));
      sel.onchange = () => this._emit(s.name, sel.value);
      input = sel;
    } else if (kind === 'number') {
      const num = document.createElement('input');
      num.type = cfg.mode === 'slider' ? 'range' : 'number';
      Object.assign(num, { min: String(cfg.min ?? ''), max: String(cfg.max ?? ''), step: String(cfg.step ?? 1) });
      num.value = String(value ?? '');
      num.onchange = () => this._emit(s.name, num.value === '' ? undefined : Number(num.value));
      input = num;
      const out = document.createElement('span');
      out.textContent = `${value ?? ''} ${cfg.unit_of_measurement ?? ''}`;
      wrap.append(out);
    } else if (kind === 'ui_color') {
      const sel = document.createElement('select');
      ['', 'amber', 'brown', 'green', 'teal', '#c0392b'].forEach((c) =>
        sel.append(new Option(c || '(default)', c, false, c === (value ?? ''))),
      );
      sel.onchange = () => this._emit(s.name, sel.value || undefined);
      input = sel;
    } else {
      const txt = document.createElement('input');
      txt.value = String(value ?? '');
      txt.onchange = () => this._emit(s.name, txt.value);
      input = txt;
    }
    wrap.append(input);
    const helper = this.computeHelper?.(s);
    if (helper) {
      const h = document.createElement('small');
      h.textContent = helper;
      wrap.append(h);
    }
    return wrap;
  }

  private _render() {
    this.replaceChildren(...this.schema.map((s) => this._field(s)));
  }
}
// Re-render whenever Lit assigns data/schema.
for (const prop of ['data', 'schema']) {
  const key = `__${prop}`;
  Object.defineProperty(HaForm.prototype, prop, {
    get() {
      return this[key];
    },
    set(v) {
      this[key] = v;
      this._schedule?.();
    },
  });
}
customElements.define('ha-form', HaForm);

/** ha-expansion-panel: a titled, always-open box. */
class HaExpansionPanel extends HTMLElement {
  header = '';
  connectedCallback() {
    const shadow = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>:host{display:block;border:1px solid var(--divider-color);border-radius:12px;padding:0 16px 8px}
      h4{margin:12px 0 4px;font-weight:600}</style><h4></h4><slot></slot>`;
    shadow.querySelector('h4')!.textContent = `▾ ${this.header}`;
  }
}
customElements.define('ha-expansion-panel', HaExpansionPanel);

/** ha-switch: a checkbox with a `checked` property and a `change` event. */
class HaSwitch extends HTMLElement {
  private _input = document.createElement('input');
  constructor() {
    super();
    this._input.type = 'checkbox';
    this._input.onchange = () => this.dispatchEvent(new Event('change'));
    this.attachShadow({ mode: 'open' }).append(this._input);
  }
  get checked() {
    return this._input.checked;
  }
  set checked(value: boolean) {
    this._input.checked = value;
  }
}
customElements.define('ha-switch', HaSwitch);

/** ha-sortable: drag a row by its handle (native drag and drop), then `item-moved` with the two indexes. */
class HaSortable extends HTMLElement {
  connectedCallback() {
    let from = -1;
    const rows = () => [...(this.querySelector('div')?.children ?? [])] as HTMLElement[];
    this.addEventListener('pointerdown', (ev) => {
      const handle = (ev.target as HTMLElement).closest(this.getAttribute('handle-selector') ?? '.handle');
      rows().forEach((row) => (row.draggable = !!handle && row.contains(handle)));
    });
    this.addEventListener('dragstart', (ev) => (from = rows().indexOf(ev.target as HTMLElement)));
    this.addEventListener('dragover', (ev) => ev.preventDefault());
    this.addEventListener('drop', (ev) => {
      ev.preventDefault();
      const to = rows().findIndex((row) => row.contains(ev.target as Node));
      if (from >= 0 && to >= 0 && from !== to) {
        this.dispatchEvent(new CustomEvent('item-moved', { detail: { oldIndex: from, newIndex: to } }));
      }
    });
  }
}
customElements.define('ha-sortable', HaSortable);

/* ---------- pits ---------- */

type Case = { title: string; config: Omit<FossePitCardConfig, 'type'> };

/** The maintainer's pit, from its YAML package. */
const PIT: Omit<FossePitCardConfig, 'type'> = {
  entity: 'sensor.fosse_2',
  title: 'Fosse à lisier 2',
  too_close_value: 500,
  too_far_value: 9999,
  unit: 'ft',
  pit_depth: 16,
  sensor_offset: 44.5,
  sensor_offset_unit: 'mm',
};

const CASES: Case[] = [
  { title: 'HRXL in mm, 16 ft pit · 7 days', config: { ...PIT, freeboard: 1 } },
  {
    title: '90 days, from the statistics · volumes',
    config: {
      ...PIT,
      entity: 'sensor.fosse_3',
      title: 'Lagoon',
      days: 90,
      freeboard: 1,
      shape: 'round',
      diameter: 80,
      volume_unit: 'gal',
      rows: ['percent', 'volume', 'room_volume', 'change'],
    },
  },
  {
    title: 'Metres, fitted axis, French',
    config: {
      ...PIT,
      title: 'Préfosse',
      display_unit: 'm',
      graph_scale: 'auto',
      days: 3,
      language: 'fr',
      color: 'teal',
      primary: 'percent',
      rows: ['level', 'room', 'distance', 'change', 'updated'],
    },
  },
  {
    title: 'Feet and inches, fitted axis',
    config: { ...PIT, graph_scale: 'auto', rows: ['level', 'room', 'distance', 'change'] },
  },
  {
    title: 'The same readings, nothing excluded',
    config: { ...PIT, too_close_value: undefined, too_far_value: undefined },
  },
  { title: 'Too far now · last valid reading', config: { ...PIT, entity: 'sensor.error' } },
  { title: 'Too close, but the pit was half full', config: { ...PIT, entity: 'sensor.cobweb' } },
  { title: 'Too close for 3 weeks', config: { ...PIT, entity: 'sensor.blocked' } },
  { title: 'Too close now, nearly full', config: { ...PIT, entity: 'sensor.close', freeboard: 1 } },
  { title: 'Unavailable · icons', config: { ...PIT, entity: 'sensor.lost', labels: 'icons' } },
  { title: 'Too old · stale_after: 1 h', config: { ...PIT, entity: 'sensor.old', stale_after: { hours: 1 } } },
  { title: 'High', config: { ...PIT, entity: 'sensor.high', freeboard: 1 } },
  { title: 'No graph', config: { ...PIT, show_graph: false } },
  { title: 'No history at all', config: { ...PIT, entity: 'sensor.empty' } },
  { title: 'Setup · no depth', config: { entity: 'sensor.fosse_2' } },
];

const params = new URLSearchParams(location.search);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const NOW = Date.now();
const iso = (time: number) => new Date(time).toISOString();

/** A repeatable sequence of numbers between 0 and 1. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/** Distance in mm at a time: the pit fills 20 mm a day, and was pumped out 30 days ago. */
function distanceAt(time: number, base: number): number {
  const ago = (NOW - time) / DAY;
  return base + (ago < 30 ? ago * 20 : (ago - 90) * 20 - 200);
}

/** A reading every 20 minutes over 10 days, some of them errors, and 18 hours offline. */
function makeStates(base: number, end = NOW): Array<{ s: string; lu: number }> {
  const random = seeded(7);
  const states: Array<{ s: string; lu: number }> = [];
  for (let t = end - 10 * DAY; t < end; t += HOUR / 3) {
    const ago = (end - t) / HOUR;
    const r = random();
    const offline = ago > 60 && ago < 78;
    const s = offline
      ? 'unavailable'
      : r < 0.04
        ? '500'
        : r < 0.1
          ? '9999'
          : String(Math.round(distanceAt(t, base) + random() * 12));
    if (states[states.length - 1]?.s !== s) states.push({ s, lu: t / 1000 });
  }
  return states;
}

const SENSORS: Record<string, { base: number; now?: string; age?: number }> = {
  'sensor.fosse_2': { base: 2134 },
  'sensor.fosse_3': { base: 2600 },
  'sensor.error': { base: 1500, now: '9999', age: 2 * HOUR },
  'sensor.close': { base: 600, now: '500', age: HOUR },
  'sensor.cobweb': { base: 2134, now: '500', age: HOUR },
  'sensor.blocked': { base: 2134, now: '500', age: 21 * DAY },
  'sensor.lost': { base: 2134, now: 'unavailable', age: 3 * HOUR },
  'sensor.old': { base: 2134, age: 5 * HOUR },
  'sensor.high': { base: 560 },
  'sensor.no_unit': { base: 2134 },
  'sensor.empty': { base: 0, now: 'unknown' },
};

/** The recorder keeps 10 days of states, and hourly statistics, errors and all, before that. */
async function callWS(msg: Record<string, unknown>): Promise<unknown> {
  const id = ((msg.entity_ids ?? msg.statistic_ids) as string[])[0];
  const { base, now, age = 0 } = SENSORS[id];
  if (id === 'sensor.empty') return {};
  const start = Date.parse(msg.start_time as string);
  const end = Date.parse(msg.end_time as string);
  if (msg.type === 'history/history_during_period') {
    const states = makeStates(base, NOW - age);
    if (now) states.push({ s: now, lu: (NOW - age) / 1000 });
    // As the recorder does, the state the period starts with, at its start.
    const earlier = states.filter((s) => s.lu * 1000 < start).pop();
    const first = earlier ? [{ s: earlier.s, lu: start / 1000 }] : [];
    return { [id]: [...first, ...states.filter((s) => s.lu * 1000 >= start)] };
  }
  const random = seeded(11);
  const rows = [];
  for (let t = Math.ceil(start / HOUR) * HOUR; t < end; t += HOUR) {
    if (now && t >= NOW - age) {
      rows.push({ start: t, end: t + HOUR, min: Number(now), max: Number(now), mean: Number(now) });
      continue;
    }
    const mean = distanceAt(t, base);
    const r = random();
    const low = r < 0.05;
    const high = r > 0.9;
    rows.push({
      start: t,
      end: t + HOUR,
      min: low ? 500 : mean - 6,
      max: high ? 9999 : mean + 6,
      mean: low ? mean - 400 : high ? mean + 2500 : mean,
    });
  }
  return { [id]: rows };
}

/** Sensor states, `shift` mm farther from the manure. */
function makeHass(lang: string, shift: number): HomeAssistant {
  const states: HomeAssistant['states'] = {};
  for (const [entity_id, { base, now, age = 0 }] of Object.entries(SENSORS)) {
    states[entity_id] = {
      entity_id,
      state: now ?? String(base + shift),
      last_updated: iso(NOW - age),
      last_changed: iso(shift ? Date.now() : NOW - age),
      attributes: entity_id === 'sensor.no_unit' ? {} : { unit_of_measurement: 'mm', device_class: 'distance' },
    };
  }
  return {
    language: lang,
    locale: { language: lang },
    config: { unit_system: { length: 'km' } },
    states,
    callWS: callWS as HomeAssistant['callWS'],
  };
}

let hass = makeHass(params.get('lang') ?? 'en', 0);
const cards: Array<{ hass?: HomeAssistant }> = [];
let editorConfig: FossePitCardConfig = { type: 'custom:fosse-pit-card', ...PIT };

function build() {
  const root = $('cards');
  root.replaceChildren();
  cards.length = 0;
  const width = $<HTMLSelectElement>('width').value;
  root.style.gridTemplateColumns = width ? `repeat(auto-fill, ${width}px)` : '';
  for (const c of CASES) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.innerHTML = `<h3>${c.title}</h3>`;
    const card = document.createElement('fosse-pit-card') as FossePitCard;
    card.setConfig({ type: 'custom:fosse-pit-card', ...c.config });
    card.hass = hass;
    cell.append(card);
    root.append(cell);
    cards.push(card);
  }
  if (params.has('shot')) return;
  // Editor + live preview
  const cell = document.createElement('div');
  cell.className = 'cell';
  cell.innerHTML = '<h3>Editor → preview</h3>';
  const preview = document.createElement('fosse-pit-card') as FossePitCard;
  preview.setConfig(editorConfig);
  preview.hass = hass;
  const editor = document.createElement('fosse-pit-card-editor') as HTMLElement & {
    setConfig(c: FossePitCardConfig): void;
    hass: HomeAssistant;
  };
  editor.className = 'editor';
  editor.hass = hass;
  editor.setConfig(editorConfig);
  const yaml = document.createElement('pre');
  yaml.textContent = JSON.stringify(editorConfig, null, 2);
  editor.addEventListener('config-changed', (ev) => {
    editorConfig = (ev as CustomEvent).detail.config;
    yaml.textContent = JSON.stringify(editorConfig, null, 2);
    try {
      preview.setConfig(editorConfig);
    } catch (err) {
      yaml.textContent += `\n${err}`;
    }
    editor.setConfig(editorConfig);
  });
  cell.append(preview, yaml, editor);
  root.append(cell);
  cards.push(preview, editor);
}

function applyHass() {
  hass = makeHass($<HTMLSelectElement>('lang').value, Number($<HTMLInputElement>('shift').value));
  cards.forEach((c) => (c.hass = hass));
}

if (params.has('dark')) {
  $<HTMLInputElement>('dark').checked = true;
  document.body.classList.add('dark');
}
if (params.get('lang')) $<HTMLSelectElement>('lang').value = params.get('lang')!;
if (params.get('width')) $<HTMLSelectElement>('width').value = params.get('width')!;
if (params.get('only') === 'editor') CASES.length = 0;
// ?shot: two clean cards for the README screenshot.
if (params.has('shot')) {
  CASES.splice(2);
  document.body.classList.add('shot');
}

$<HTMLInputElement>('dark').onchange = (e) =>
  document.body.classList.toggle('dark', (e.target as HTMLInputElement).checked);
$<HTMLSelectElement>('lang').onchange = applyHass;
$<HTMLInputElement>('shift').oninput = applyHass;
$<HTMLSelectElement>('width').onchange = build;
build();
