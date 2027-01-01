/** Where the graph's axes have their marks. */

/** Round values within [min, max], about `count` of them. */
export function valueTicks(min: number, max: number, count: number): number[] {
  const span = max - min;
  if (!(span > 0)) return [min];
  const rough = span / Math.max(count, 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough * 0.999)!;
  const ticks: number[] = [];
  for (let i = Math.ceil(min / step - 1e-9); i * step <= max + step * 1e-9; i++) {
    ticks.push(Number((i * step).toPrecision(12)));
  }
  return ticks;
}

/** The same for heights in feet: whole inches, then parts of a foot, then whole feet. */
export function feetTicks(min: number, max: number, count: number): number[] {
  const rough = ((max - min) * 12) / Math.max(count, 1);
  if (rough > 12) return valueTicks(min, max, count);
  const step = [1, 2, 3, 6, 12].find((s) => s >= rough * 0.999)!;
  const ticks: number[] = [];
  for (let i = Math.ceil((min * 12) / step - 1e-9); i * step <= max * 12 + 1e-9; i++) ticks.push((i * step) / 12);
  return ticks;
}

export type TimeStep = 'hour' | 'day' | 'month';

const STEPS: Array<[TimeStep, number]> = [
  ...[1, 2, 3, 6, 12].map((n): [TimeStep, number] => ['hour', n]),
  ...[1, 2, 4, 7, 14].map((n): [TimeStep, number] => ['day', n]),
  ...[1, 2, 3, 6, 12, 24, 60].map((n): [TimeStep, number] => ['month', n]),
];

const HOURS: Record<TimeStep, number> = { hour: 1, day: 24, month: 730 };

/** Local round hours, midnights or firsts of the month between `start` and `end`, at most about `count`. */
export function timeTicks(start: number, end: number, count: number): { step: TimeStep; times: number[] } {
  const hours = (end - start) / 3600_000;
  const [step, n] = STEPS.find(([s, k]) => hours / (HOURS[s] * k) <= count) ?? STEPS[STEPS.length - 1];
  const first = new Date(start);
  const times: number[] = [];
  const at = (i: number): number => {
    const [y, m, d] = [first.getFullYear(), first.getMonth(), first.getDate()];
    if (step === 'hour') return new Date(y, m, d, i * n).getTime();
    if (step === 'day') return new Date(y, m, d + i * n).getTime();
    return new Date(y, Math.floor(m / n) * n + i * n, 1).getTime();
  };
  for (let i = 0; ; i++) {
    const time = at(i);
    if (time > end) break;
    if (time >= start) times.push(time);
  }
  return { step, times };
}
