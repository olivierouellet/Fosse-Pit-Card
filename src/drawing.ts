/** The pit's cross-section as SVG. Heights are to scale; the width isn't, as pits are far wider than deep. */
import { html, nothing, svg, TemplateResult } from 'lit';

import type { Pit, Reading } from './pit';

/**
 * The sensor's reading: current; only the last one known while the sensor is unavailable or reports an error
 * value (stale); one older than `stale_after` (old); none; or too close to measure (close): the pit is full.
 */
export type SensorStatus = 'ok' | 'close' | 'stale' | 'old' | 'none';

export interface DrawOptions {
  showSensor: boolean;
  high: boolean;
  status: SensorStatus;
  title: string;
}

const WIDTH = 120;
const PIT_WIDTH = 92;
const PIT_HEIGHT = 70;
const WALL = 4;

export function drawPit(pit: Pit, reading: Reading | null, opts: DrawOptions): TemplateResult {
  const scale = PIT_HEIGHT / pit.depth;
  const left = (WIDTH - PIT_WIDTH) / 2;
  const right = left + PIT_WIDTH;
  const middle = WIDTH / 2;
  // y = 0 at the rim, growing downwards.
  const y = (height: number) => (pit.depth - height) * scale;
  const sensorY = Math.max(y(pit.sensorHeight), -24);
  const top = opts.showSensor ? Math.min(sensorY - 6, 0) - 3 : -3;
  const surface = reading ? y(reading.level) : PIT_HEIGHT;
  const bottom = PIT_HEIGHT + WALL + 2;

  return html`
    <svg
      class="pit status-${opts.status} ${opts.high ? 'high' : ''}"
      viewBox="0 ${top} ${WIDTH} ${bottom - top}"
      width=${WIDTH}
      height=${bottom - top}
      role="img"
      aria-label=${opts.title}
    >
      <title>${opts.title}</title>
      <g class="structure">
        ${
          reading && reading.level > 0
            ? svg`<rect class="manure" x=${left} y=${surface} width=${PIT_WIDTH} height=${PIT_HEIGHT - surface} />
                <line class="surface" x1=${left} x2=${right} y1=${surface} y2=${surface} />`
            : nothing
        }
        <path
          class="wall"
          d="M0 0 H${left - WALL / 2} V${PIT_HEIGHT + WALL / 2} H${right + WALL / 2} V0 H${WIDTH}"
          stroke-width=${WALL}
        />
        ${
          pit.usable < pit.depth
            ? svg`<line class="limit" x1=${left} x2=${right} y1=${y(pit.usable)} y2=${y(pit.usable)} />`
            : nothing
        }
      </g>
      ${
        opts.showSensor
          ? svg`<g class="sensor">
              ${
                reading && opts.status === 'ok'
                  ? svg`<line class="beam" x1=${middle} x2=${middle} y1=${sensorY} y2=${surface} />`
                  : nothing
              }
              <rect x=${middle - 6} y=${sensorY - 6} width="12" height="6" rx="1.5" />
            </g>`
          : nothing
      }
    </svg>
  `;
}
