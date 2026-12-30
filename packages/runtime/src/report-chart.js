import { effectiveMeasures, } from '../../canonical-model/src/declared-report.js';
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import { reportChartOf, } from '../../canonical-model/src/report-chart.js';
import { add, parseStoredNumber, toDecimalString, } from './import-profile/exact-decimal.js';
/**
 * BUDGET-CHARTS-1: the figures of a report's chart, from the groups and the
 * totals the report has read for this person. It asks nothing else, so what
 * a person may not see in the table is not in the chart either.
 */
/** Bars one can still read, the one for all the others included. */
export const MOST_BARS = 12;
export const MOST_POINTS = 24;
/** Parts one can tell apart in a stacked bar, beside the one for the rest. */
export const MOST_PARTS = 5;
/** One group of a report, the same on its chart and in its table. */
export const chartGroup = (row) => canonicalize([row.partition, row.keys]);
const minus = (total, parts) => {
    let left = parseStoredNumber(total);
    for (const part of parts) {
        const value = parseStoredNumber(part);
        if (!left || !value)
            return null;
        left = add(left, { units: -value.units, scale: value.scale });
    }
    return left && toDecimalString(left);
};
const total = (values) => {
    const known = values.filter((value) => value !== null);
    return known.length
        ? minus('0', known.map((value) => value.startsWith('-') ? value.slice(1) : '-' + value))
        : null;
};
const size = (value) => Math.abs(Number(value ?? 0));
const DAY = 86_400_000;
/** How many periods lie between two calendar keys. */
function periodsBetween(from, to, unit) {
    if (unit === 'month') {
        const months = (key) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7));
        return months(to) - months(from);
    }
    const days = (Date.parse(to) - Date.parse(from)) / DAY;
    return unit === 'week' ? days / 7 : days;
}
export function reportChart(report, snapshot, words) {
    const { body } = report.revision;
    const chart = reportChartOf(body);
    if (!chart)
        return null;
    const measures = effectiveMeasures(report);
    const index = measures.findIndex((m) => m.measureId === chart.measureId);
    const measure = measures[index];
    if (!measure)
        return null;
    // Only these add up; the rest of an average is no average.
    const adds = ['count', 'sum'].includes(measure.operator.kind);
    const byPartition = new Map();
    for (const row of snapshot.groups) {
        const key = canonicalize(row.partition);
        byPartition.set(key, [...(byPartition.get(key) ?? []), row]);
    }
    const value = (row) => row.cells[index]?.value ?? null;
    const label = (row) => body.dimensions.map((_, i) => words.group(row, i)).join(' · ');
    const unitOf = (rows) => {
        const unit = rows
            .map((row) => row.cells[index]?.unitId)
            .find((one) => one !== undefined);
        return unit === undefined ? {} : { unit };
    };
    /** The latest whole periods that fit; the largest of one that does not. */
    const latest = (rows, largest) => {
        const dimension = body.dimensions[0];
        const unit = dimension?.kind === 'calendar' ? dimension.unit : 'day';
        const periods = [
            ...new Set(rows.map((row) => row.keys[0]).filter((k) => k !== null)),
        ]
            .filter((k) => typeof k === 'string')
            .sort()
            .reverse();
        const kept = [];
        let count = 0;
        for (const period of periods) {
            const more = rows.filter((row) => row.keys[0] === period);
            if (kept.length + more.length > MOST_BARS - 1)
                break;
            kept.push(...more);
            count += 1;
        }
        return count
            ? { rows: kept, words: `latest ${String(count)} ${unit}s` }
            : {
                rows: largest
                    .filter((row) => row.keys[0] === periods[0])
                    .slice(0, MOST_BARS - 1),
                words: `${String(MOST_BARS - 1)} largest of the latest ${unit}`,
            };
    };
    const bars = (rows, key) => {
        const partition = words.partition(rows[0]);
        const unit = unitOf(rows);
        const first = body.dimensions[0]?.kind;
        const all = rows.length <= MOST_BARS;
        const largest = [...rows].sort((a, b) => size(value(b)) - size(value(a)));
        // Over time whole periods are drawn, the latest that fit, so that none is
        // left out between two; ages keep their order; anything else reads
        // largest first.
        const time = first === 'calendar' ? latest(rows, largest) : null;
        const kept = all
            ? largest
            : (time?.rows ?? largest.slice(0, MOST_BARS - 1));
        const shown = first === 'calendar' || first === 'age'
            ? rows.filter((row) => kept.includes(row))
            : kept;
        const points = shown.map((row) => ({
            label: label(row),
            value: value(row),
            ...unit,
            group: chartGroup(row),
        }));
        if (all)
            return { partition, points, notes: [] };
        const others = rows.length - shown.length;
        const which = `The ${time?.words ?? `${String(shown.length)} largest`} are drawn`;
        const total = snapshot.totals.find((row) => canonicalize(row.partition) === key);
        const rest = adds && total
            ? minus(value(total) ?? '', shown.map((row) => value(row) ?? '0'))
            : null;
        return rest === null
            ? {
                partition,
                points,
                notes: [
                    `${which}. The other ${String(others)} are in the table${adds ? '' : `: ${measure.label} of several groups does not add up to one figure`}.`,
                ],
            }
            : {
                partition,
                points: [
                    ...points,
                    { label: `Other (${String(others)} groups)`, value: rest, ...unit },
                ],
                notes: [
                    `${which} by name, and the other ${String(others)} together as Other.`,
                ],
            };
    };
    const line = (rows) => {
        const dimension = body.dimensions[0];
        const unit = dimension?.kind === 'calendar' ? dimension.unit : 'day';
        const dated = rows
            .flatMap((row) => typeof row.keys[0] === 'string' ? [{ row, key: row.keys[0] }] : [])
            .sort((a, b) => (a.key < b.key ? -1 : 1));
        // The latest periods, counted on the calendar and not by the rows.
        const last = dated.at(-1)?.key;
        const shown = dated.filter(({ key }) => periodsBetween(key, last, unit) < MOST_POINTS);
        const from = shown[0]?.key;
        const earlier = dated.length - shown.length;
        const undated = rows.length - dated.length;
        return {
            partition: words.partition(rows[0]),
            points: shown.map(({ row, key }) => ({
                label: label(row),
                value: value(row),
                ...unitOf(rows),
                at: periodsBetween(from, key, unit),
                group: chartGroup(row),
            })),
            notes: [
                ...(earlier
                    ? [
                        `The latest ${String(MOST_POINTS)} ${unit}s are drawn. ${String(earlier)} earlier ${earlier === 1 ? 'one is' : 'ones are'} in the table.`,
                    ]
                    : []),
                ...(undated
                    ? ['What has no date is not on the line. It is in the table.']
                    : []),
            ],
        };
    };
    /** The members of one group that are drawn, and how many are not. */
    const members = (rows, at, most) => {
        const kind = body.dimensions[at]?.kind;
        const by = new Map();
        for (const row of rows) {
            const key = canonicalize(row.keys[at] ?? null);
            by.set(key, [...(by.get(key) ?? []), row]);
        }
        const all = [...by].map(([key, own]) => ({
            key,
            label: words.group(own[0], at),
            order: own[0].keys[at] ?? null,
            size: own.reduce((sum, row) => sum + size(value(row)), 0),
        }));
        // Time runs on, its latest kept; ages keep their order; the rest reads
        // largest first.
        const kept = kind === 'calendar'
            ? all
                .filter((one) => typeof one.order === 'string')
                .sort((a, b) => (String(a.order) < String(b.order) ? -1 : 1))
                .slice(-most)
            : kind === 'age'
                ? all.slice(0, most)
                : [...all].sort((a, b) => b.size - a.size).slice(0, most);
        return { kept, left: all.length - kept.length, time: kind === 'calendar' };
    };
    const grid = (rows, stacked) => {
        const partition = words.partition(rows[0]);
        const unit = unitOf(rows);
        const down = members(rows, 0, MOST_BARS);
        const across = members(rows, 1, stacked ? MOST_PARTS : MOST_BARS);
        const rest = stacked && across.left > 0;
        const drawn = down.kept.map(({ key, label: name }) => {
            const own = rows.filter((row) => canonicalize(row.keys[0] ?? null) === key);
            const cells = across.kept.map((one) => {
                const row = own.find((r) => canonicalize(r.keys[1] ?? null) === one.key);
                return row
                    ? {
                        label: `${name} · ${one.label}`,
                        value: value(row),
                        ...unit,
                        group: chartGroup(row),
                    }
                    : null;
            });
            const shown = new Set(across.kept.map((one) => one.key));
            const others = own.filter((row) => !shown.has(canonicalize(row.keys[1] ?? null)));
            return {
                label: name,
                total: adds ? total(own.map(value)) : null,
                cells: rest
                    ? [
                        ...cells,
                        others.length
                            ? {
                                label: `${name} · Other`,
                                value: total(others.map(value)),
                                ...unit,
                            }
                            : null,
                    ]
                    : cells,
            };
        });
        const top = stacked ? 'parts' : 'columns';
        return {
            partition,
            points: [],
            grid: {
                across: [
                    ...across.kept.map((one) => one.label),
                    ...(rest ? ['Other'] : []),
                ],
                rest,
                rows: drawn,
            },
            notes: [
                ...(down.left
                    ? [
                        `The ${String(down.kept.length)} ${down.time ? 'latest' : 'largest'} rows are drawn. The other ${String(down.left)} are in the table.`,
                    ]
                    : []),
                ...(across.left
                    ? [
                        rest
                            ? `The ${String(across.kept.length)} largest ${top} are drawn by name, and the other ${String(across.left)} together as Other.`
                            : `The ${String(across.kept.length)} ${across.time ? 'latest' : 'largest'} ${top} are drawn. The other ${String(across.left)} are in the table.`,
                    ]
                    : []),
            ],
        };
    };
    const draw = (key, rows) => {
        if (chart.shape === 'line')
            return line(rows);
        if (chart.shape === 'heat')
            return grid(rows, false);
        if (chart.shape !== 'stacked')
            return bars(rows, key);
        // Parts of one bar have no place for a figure below zero.
        if (!rows.some((row) => Number(value(row) ?? 0) < 0))
            return grid(rows, true);
        const plain = bars(rows, key);
        return {
            ...plain,
            notes: [
                'Some figures are below zero, so each one has its own bar.',
                ...plain.notes,
            ],
        };
    };
    return {
        shape: chart.shape,
        measure: measure.label,
        parts: [...byPartition].map(([key, rows]) => draw(key, rows)),
    };
}
