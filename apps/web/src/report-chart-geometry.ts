/**
 * BUDGET-CHARTS-1: where the marks of a report's chart stand. Numbers are
 * rounded here for the drawing only; every figure a person reads is the
 * report's own text.
 */
import type { ChartPoint } from '../../../packages/runtime/src/report-chart.js';

const round = (n: number) => Math.round(n * 100) / 100;
const range = (points: readonly ChartPoint[]) => {
  const values = points.map((p) => Number(p.value ?? 0));
  return { low: Math.min(0, ...values), high: Math.max(0, ...values) };
};

/** Each bar's start and length in percent of the track; zero is one place. */
export function barsAt(points: readonly ChartPoint[]) {
  const { low, high } = range(points);
  const span = high - low || 1;
  return points.map(({ value }) => {
    if (value === null) return null;
    const n = Number(value);
    return {
      x: round(((Math.min(n, 0) - low) / span) * 100),
      width: round((Math.abs(n) / span) * 100),
    };
  });
}

export const LINE_BOX = { width: 320, height: 140, side: 8, top: 10 } as const;
/** The dots, and the pieces of line between periods that follow each other. */
export function lineAt(points: readonly ChartPoint[]) {
  const { low, high } = range(points);
  const span = high - low || 1;
  const last = Math.max(1, ...points.map((p) => p.at ?? 0));
  const { width, height, side, top } = LINE_BOX;
  const y = (n: number) =>
    round(top + ((high - n) / span) * (height - 2 * top));
  const dots = points.map((p) =>
    p.value === null
      ? null
      : {
          x: round(side + ((p.at ?? 0) / last) * (width - 2 * side)),
          y: y(Number(p.value)),
        },
  );
  const pieces: string[][] = [];
  dots.forEach((dot, i) => {
    if (!dot) return;
    const follows =
      i > 0 && dots[i - 1] && points[i]!.at === points[i - 1]!.at! + 1;
    if (!follows) pieces.push([]);
    pieces.at(-1)!.push(`${String(dot.x)},${String(dot.y)}`);
  });
  return {
    dots,
    pieces: pieces.filter((p) => p.length > 1).map((p) => p.join(' ')),
    /** Each piece, closed down to the zero line. */
    areas: pieces
      .filter((p) => p.length > 1)
      .map((p) =>
        [
          `${p[0]!.split(',')[0]!},${String(y(0))}`,
          ...p,
          `${p.at(-1)!.split(',')[0]!},${String(y(0))}`,
        ].join(' '),
      ),
    /** Somewhere the line stops, also beside a point that stands alone. */
    stops: pieces.length > 1 || dots.some((dot) => !dot),
    zero: y(0),
  };
}

/** The first, the last, the highest and the lowest point: named beside a
 * line, where a figure on every point could not be read. */
export function namedPoints(points: readonly ChartPoint[]) {
  const known = points.filter((p) => p.value !== null);
  if (!known.length) return [];
  const by = (pick: (a: number, b: number) => boolean) =>
    known.reduce((best, p) =>
      pick(Number(p.value), Number(best.value)) ? p : best,
    );
  // A point that is two of them is told once: "Last and highest".
  const told = new Map<ChartPoint, string>();
  for (const [name, point] of [
    ['First', known[0]!],
    ['last', known.at(-1)!],
    ['highest', by((a, b) => a > b)],
    ['lowest', by((a, b) => a < b)],
  ] as const) {
    const before = told.get(point);
    told.set(
      point,
      before
        ? `${before.replace(' and ', ', ')} and ${name}`
        : `${name[0]!.toUpperCase()}${name.slice(1)}`,
    );
  }
  return [...told].map(([point, name]) => [name, point] as const);
}
