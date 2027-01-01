/** The manure's height over time as SVG, in CSS pixels. */
import { html, nothing, svg, TemplateResult } from 'lit';

import type { Point } from './history';
import { feetTicks, timeTicks, TimeStep, valueTicks } from './ticks';

export interface GraphOptions {
  width: number;
  height: number;
  start: number;
  end: number;
  /** The height axis, in the unit shown. */
  min: number;
  max: number;
  /** The heights are in feet: marks on round inches. */
  feet: boolean;
  /** The height that counts as full, when it isn't the rim. */
  limit?: number;
  limitLabel: string;
  /** Fill under the line; only right when the axis starts at the floor. */
  area: boolean;
  /** The point under the pointer. */
  hover?: Point;
  formatValue: (value: number, decimals: number) => string;
  formatTime: (time: number, step: TimeStep) => string;
  label: string;
}

/** Where the plot is in the graph, so that the pointer can be matched to a time. */
export interface Frame {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const FONT = 11;
const round = (n: number) => Math.round(n * 10) / 10;

export function graphFrame(width: number, height: number, longestLabel: number): Frame {
  return { left: Math.ceil(longestLabel * FONT * 0.58) + 8, right: width - 6, top: 8, bottom: height - FONT - 9 };
}

/** The axis marks for heights, and the decimals they need. */
export function heightAxis(opts: Pick<GraphOptions, 'min' | 'max' | 'feet' | 'height' | 'formatValue'>) {
  const ticks = (opts.feet ? feetTicks : valueTicks)(opts.min, opts.max, Math.max(2, Math.floor(opts.height / 34)));
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
  const decimals = Math.max(0, Math.min(3, -Math.floor(Math.log10(step) + 1e-9)));
  return ticks.map((value) => ({ value, label: opts.formatValue(value, decimals) }));
}

export function drawGraph(points: Point[], opts: GraphOptions): { frame: Frame; svg: TemplateResult } {
  const axis = heightAxis(opts);
  const frame = graphFrame(opts.width, opts.height, Math.max(...axis.map((t) => t.label.length)));
  const { left, right, top, bottom } = frame;
  const x = (time: number) => round(left + ((time - opts.start) / (opts.end - opts.start)) * (right - left));
  const y = (value: number) => {
    const share = (value - opts.min) / (opts.max - opts.min);
    return round(bottom - Math.min(Math.max(share, 0), 1) * (bottom - top));
  };

  // Runs of points without a gap; a dashed line joins them.
  const runs: Point[][] = [];
  for (const point of points) {
    if (point.gap || !runs.length) runs.push([]);
    runs[runs.length - 1].push(point);
  }
  const path = (run: Point[]) => run.map((p, i) => `${i ? 'L' : 'M'}${x(p.time)} ${y(p.value)}`).join('');
  const last = points[points.length - 1];
  const time = timeTicks(opts.start, opts.end, Math.max(2, Math.floor((right - left) / 52)));
  const { hover, limit } = opts;

  return {
    frame,
    svg: html`
      <svg class="plot" width=${opts.width} height=${opts.height} role="img" aria-label=${opts.label}>
        ${axis.map(
          ({ value, label }) => svg`
            <line class="grid" x1=${left} x2=${right} y1=${y(value)} y2=${y(value)} />
            <text class="tick" x=${left - 6} y=${y(value) + 4} text-anchor="end">${label}</text>`,
        )}
        ${time.times.map((t) => {
          const at = x(t);
          // Near an edge the label would be cut: it stays inside.
          const anchor = at > right - 16 ? 'end' : at < left + 12 ? 'start' : 'middle';
          return svg`
            <line class="grid" x1=${at} x2=${at} y1=${bottom} y2=${bottom + 4} />
            <text class="tick" x=${at} y=${opts.height - 3} text-anchor=${anchor}>${opts.formatTime(t, time.step)}</text>`;
        })}
        ${runs.map((run, i) => {
          const previous = runs[i - 1]?.[runs[i - 1].length - 1];
          const lastX = x(run[run.length - 1].time);
          return svg`
            ${
              opts.area && run.length > 1
                ? svg`<path class="area" d="${path(run)}L${lastX} ${bottom}L${x(run[0].time)} ${bottom}Z" />`
                : nothing
            }
            ${previous ? svg`<path class="line missing" d=${path([previous, run[0]])} />` : nothing}
            ${
              run.length > 1
                ? svg`<path class="line" d=${path(run)} />`
                : svg`<circle class="dot" cx=${x(run[0].time)} cy=${y(run[0].value)} r="2" />`
            }`;
        })}
        ${
          limit !== undefined && limit > opts.min && limit < opts.max
            ? svg`<line class="limit" x1=${left} x2=${right} y1=${y(limit)} y2=${y(limit)} />
                <text class="tick" x=${left + 4} y=${y(limit) < top + 14 ? y(limit) + 13 : y(limit) - 4}>${opts.limitLabel}</text>`
            : nothing
        }
        ${
          last && last.time >= opts.end && !hover
            ? svg`<circle class="dot" cx=${x(last.time)} cy=${y(last.value)} r="4" />`
            : nothing
        }
        ${
          hover
            ? svg`<line class="crosshair" x1=${x(hover.time)} x2=${x(hover.time)} y1=${top} y2=${bottom} />
                <circle class="dot" cx=${x(hover.time)} cy=${y(hover.value)} r="4" />`
            : nothing
        }
      </svg>
    `,
  };
}
