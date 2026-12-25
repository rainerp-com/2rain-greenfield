import { compareCodeUnits } from './diagnostics.js';
import { finishMoney, finishOther, type FinishOthers } from './stock-finish.js';

/**
 * MADE-PLAN-1, part 2: what a record's parts were planned to cost when it was
 * opened, beside what the record cost so far. The database works both out
 * (migration 0305, `cost_plan_read`); this is what it answers and the table and
 * sentences a person reads.
 */
interface Money {
  readonly currency: string;
  readonly scale: number;
  /** Whole minor units. */
  readonly minor: string;
}
export type CostPlanStanding =
  /** This person may not see what items cost. */
  | { readonly status: 'withheld' }
  | { readonly status: 'noStockBooks' }
  | {
      readonly status: 'available';
      /** Null when none was kept. */
      readonly plan: {
        readonly keptAt: string;
        readonly lines: readonly {
          readonly item: string;
          readonly quantity: string;
          /** All absent when no cost of the item was known then. */
          readonly unit?: string;
          readonly currency?: string;
          readonly scale?: number;
          readonly minor?: string;
          readonly from?: 'standard' | 'average';
        }[];
      } | null;
      /** Taken from stock for the record, less what was put back. */
      readonly parts: readonly {
        readonly item: string;
        readonly quantity: string;
        /** Null while a cost is not in the books yet. */
        readonly currency: string | null;
        readonly scale: number | null;
        readonly minor: string | null;
      }[];
      /** Supplier bills that name the record, and later costs of its parts. */
      readonly other: readonly Money[];
      readonly notCounted: FinishOthers;
      readonly names: Readonly<Record<string, string>>;
    };

export const COST_PLAN_HEADS = [
  'What',
  'Planned quantity',
  'Planned cost',
  'Used so far',
  'Cost so far',
  'Difference',
] as const;
const NONE = '—';
/** Nothing of hours is said here: the owner has not decided it. */
export const COST_PLAN_HOURS =
  'Hours and overhead are in neither figure. The plan does not change when a price, the lines or the parts list change later; opening the record again keeps a new one.';

const more = (minor: bigint, at: Pick<Money, 'currency' | 'scale'>) =>
  minor === 0n
    ? finishMoney('0', at)
    : `${finishMoney(String(minor < 0n ? -minor : minor), at)} ${minor > 0n ? 'more' : 'less'}`;

export function costPlanWords(standing: CostPlanStanding): {
  readonly rows: readonly (readonly string[])[];
  readonly notes: readonly string[];
} {
  if (standing.status === 'withheld')
    return {
      rows: [],
      notes: [
        'What it was planned to cost and what it cost is not shown to you.',
      ],
    };
  if (standing.status === 'noStockBooks')
    return {
      rows: [],
      notes: [
        'This company does not keep its stock in the books, so no plan of the cost is kept.',
      ],
    };
  const { plan, parts, other, names } = standing;
  const name = (id: string) => names[id] ?? 'An item';
  const planned = new Map((plan?.lines ?? []).map((l) => [l.item, l]));
  const items = [
    ...new Set([...planned.keys(), ...parts.map((p) => p.item)]),
  ].sort((a, b) => compareCodeUnits(name(a), name(b)));
  const totals = new Map<
    string,
    { scale: number; planned: bigint; actual: bigint }
  >();
  const add = (
    { currency, scale }: Pick<Money, 'currency' | 'scale'>,
    key: 'planned' | 'actual',
    minor: string,
  ) => {
    const total = totals.get(currency) ?? { scale, planned: 0n, actual: 0n };
    total[key] += BigInt(minor);
    totals.set(currency, total);
  };
  const unknown: string[] = [];
  const waiting: string[] = [];
  const rows: string[][] = [];
  for (const id of items) {
    const line = planned.get(id);
    const used = parts.filter((p) => p.item === id);
    const known =
      line?.minor !== undefined && line.currency !== undefined
        ? { currency: line.currency, scale: line.scale ?? 0, minor: line.minor }
        : null;
    if (line && !known) unknown.push(name(id));
    if (known) add(known, 'planned', known.minor);
    const costs = used.flatMap((p) =>
      p.minor !== null && p.currency !== null
        ? [{ currency: p.currency, scale: p.scale ?? 0, minor: p.minor }]
        : [],
    );
    if (used.some((p) => p.minor === null && p.quantity !== '0'))
      waiting.push(name(id));
    for (const cost of costs) add(cost, 'actual', cost.minor);
    const same =
      known &&
      costs.every((c) => c.currency === known.currency) &&
      !waiting.includes(name(id));
    rows.push([
      name(id),
      plan ? (line?.quantity ?? '0') : NONE,
      known
        ? finishMoney(known.minor, known)
        : line
          ? 'Not known'
          : plan
            ? 'Not planned'
            : NONE,
      used.length ? used.map((p) => p.quantity).join(' + ') : '0',
      costs.length
        ? costs.map((c) => finishMoney(c.minor, c)).join(' + ')
        : used.some((p) => p.quantity !== '0')
          ? 'Not in the books yet'
          : known
            ? finishMoney('0', known)
            : NONE,
      same
        ? more(
            costs.reduce((sum, c) => sum + BigInt(c.minor), 0n) -
              BigInt(known.minor),
            known,
          )
        : plan && !line && costs.length === 1
          ? more(BigInt(costs[0]!.minor), costs[0]!)
          : NONE,
    ]);
  }
  for (const cost of other) {
    add(cost, 'actual', cost.minor);
    rows.push([
      'Supplier bills and later costs',
      NONE,
      plan ? 'Not planned' : NONE,
      NONE,
      finishMoney(cost.minor, cost),
      plan ? more(BigInt(cost.minor), cost) : NONE,
    ]);
  }
  for (const [currency, total] of [...totals].sort(([a], [b]) =>
    compareCodeUnits(a, b),
  )) {
    const at = { currency, scale: total.scale };
    // A plan with a hole in it has no total; the holes are named below.
    const whole = plan !== null && !unknown.length;
    rows.push([
      `Total ${currency}`,
      '',
      whole ? finishMoney(String(total.planned), at) : NONE,
      '',
      waiting.length ? NONE : finishMoney(String(total.actual), at),
      whole && !waiting.length ? more(total.actual - total.planned, at) : NONE,
    ]);
  }
  return {
    rows,
    notes: [
      plan
        ? `Planned on ${plan.keptAt.slice(0, 10)}, when it was opened, at each item’s standard cost, or at its average in stock where it has none.`
        : 'No plan was kept: it is not opened yet, or was opened before plans were kept.',
      ...(unknown.length
        ? [
            `No cost was known then for ${unknown.join(', ')}, so the plan has no total. Fill in a standard cost before a record is opened.`,
          ]
        : []),
      ...(waiting.length
        ? [
            `The cost of ${waiting.join(', ')} is not in the books yet, so there is no total of the cost so far.`,
          ]
        : []),
      'Parts put back are taken off. Goods it made and put into stock keep what they cost here.',
      ...(standing.notCounted.length ? [finishOther(standing.notCounted)] : []),
      COST_PLAN_HOURS,
    ],
  };
}
