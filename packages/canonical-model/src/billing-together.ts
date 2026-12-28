import {
  calledOffWords,
  centsAmount,
  type ChargeSoFar,
  type DueNow,
} from './billing-running-charge.js';
import { canonicalizeAndHash } from './canonicalize.js';

/**
 * SEVERAL-UNITS-1: the charge so far of a record and all its lines as one
 * figure. Every part is a line's own figure; this only adds cents and says of
 * which line each sentence speaks.
 */
type Charge = Extract<ChargeSoFar, { status: 'charge' }>;

/** A line that is left out while the others are billed. */
export interface LeftOutLine {
  readonly recordId: string;
  readonly why: string;
  /** What of it stands on issued invoices, and on drafts it comes off. */
  readonly issued: bigint;
  readonly drafted: bigint;
  readonly drafts: readonly string[];
}

const cents = (amount: string): bigint => BigInt(amount.replace('.', ''));
const add = (amounts: readonly string[]): string =>
  centsAmount(amounts.reduce((sum, amount) => sum + cents(amount), 0n));

const reading = new Intl.Collator('en', { numeric: true });
/** The record itself, then its lines by name ("Unit 2" before "Unit 10"): how
 * people read them. They are locked in another order, by ID. */
export const byLineName = (
  a: { readonly name: string | null },
  b: { readonly name: string | null },
): number =>
  a.name === null || b.name === null
    ? Number(a.name !== null) - Number(b.name !== null)
    : reading.compare(a.name, b.name);

export function chargeTogether(
  charged: readonly { readonly name: string | null; readonly charge: Charge }[],
  without: readonly (LeftOutLine & { readonly name: string })[],
  nothing: { readonly currency: string; readonly asOf: string },
): ChargeSoFar {
  const parts = [...charged].sort(byLineName);
  const left = [...without].sort(byLineName);
  const currency = parts[0]?.charge.currency ?? nothing.currency;
  if (parts.some(({ charge }) => charge.currency !== currency))
    return { status: 'refused', reason: 'Its price rules use two currencies.' };
  const said = (
    of: (charge: Charge) => readonly string[] | string | undefined,
  ) =>
    parts.flatMap(({ name, charge }) =>
      [of(charge) ?? []]
        .flat()
        .map((words) => (name === null ? words : `${name}: ${words}`)),
    );
  const leftOut = left.map(({ name, why }) => `Left out: ${name}. ${why}`);
  const billed = centsAmount(
    parts.reduce((sum, { charge }) => sum + cents(charge.billed), 0n) +
      left.reduce((sum, line) => sum + line.issued, 0n),
  );
  const unbilled = add(parts.map(({ charge }) => charge.unbilled));
  const running = parts.flatMap(({ charge }) => charge.running ?? []);
  const reasons = said((charge) => charge.reasons);
  // CANCELLED-CHARGES-1: a cancelled record takes all its lines with it and is
  // said once; a line that was cancelled by itself is said by its name.
  const times = parts.map(({ charge }) => JSON.stringify(charge.calledOff));
  const calledOff =
    times.length && new Set(times).size === 1
      ? parts[0]!.charge.calledOff
      : undefined;
  const waits = [
    ...(calledOff ? [] : said((c) => calledOffWords(c) || undefined)),
    ...said((charge) => charge.waits),
    ...leftOut,
  ];
  const byHand = said((charge) => charge.byHand);
  const overBilled = said((charge) => charge.overBilled);
  const creditDrafts = parts.flatMap(({ charge }) => charge.creditDrafts ?? []);
  const ends = parts.map(({ charge }) => charge.atEnd);
  const due = dueTogether(parts, left);
  const unbilledOn = parts.flatMap(({ name, charge }) =>
    name !== null && cents(charge.unbilled) > 0n ? [name] : [],
  );
  return {
    status: 'charge',
    total: add([billed, unbilled]),
    billed,
    unbilled,
    currency,
    asOf:
      parts
        .map(({ charge }) => charge.asOf)
        .sort()
        .at(-1) ?? nothing.asOf,
    nothingDueYet: parts.every(({ charge }) => charge.nothingDueYet),
    atEnd:
      ends.length && ends.every((end) => end === 'all')
        ? 'all'
        : ends.some((end) => end !== null)
          ? 'some'
          : null,
    ...(running.length && {
      running: {
        nextBill:
          running
            .flatMap(({ nextBill }) => nextBill ?? [])
            .sort()
            .at(0) ?? null,
      },
    }),
    ...(unbilledOn.length && { unbilledOn }),
    ...(reasons.length && { reasons }),
    ...(waits.length && { waits }),
    ...(calledOff && { calledOff }),
    ...(byHand.length && { byHand }),
    ...(overBilled.length && { overBilled }),
    ...(creditDrafts.length && { creditDrafts }),
    ...(due && { due }),
  };
}

function dueTogether(
  parts: readonly { readonly name: string | null; readonly charge: Charge }[],
  left: readonly LeftOutLine[],
): DueNow | undefined {
  const dues = parts.flatMap(({ name, charge }) =>
    charge.due ? [{ name, due: charge.due }] : [],
  );
  const [first] = dues;
  if (!first) return undefined;
  const of = (name: string | null, words: string) =>
    name === null ? words : `${name}: ${words}`;
  const firstSaid = (say: (due: DueNow) => string | null) =>
    dues.flatMap(({ name, due }) => {
      const words = say(due);
      return words === null ? [] : [of(name, words)];
    })[0] ?? null;
  const drafts = new Map<string, DueNow['drafts'][number]>();
  for (const draft of dues.flatMap(({ due }) => due.drafts)) {
    const known = drafts.get(draft.documentId);
    drafts.set(draft.documentId, {
      ...draft,
      madeAt:
        known && known.madeAt < draft.madeAt ? known.madeAt : draft.madeAt,
      cents: String(BigInt(known?.cents ?? '0') + BigInt(draft.cents)),
    });
  }
  const toDo = dues.flatMap(({ name, due }) =>
    (due.toDo ?? []).map((words) => of(name, words)),
  );
  const again = new Map<string, string>();
  for (const { name, due } of dues)
    for (const [document, words] of Object.entries(due.chargedAgain ?? {}))
      again.set(
        document,
        [again.get(document), of(name, words)].filter(Boolean).join(' '),
      );
  const stale = [
    ...new Set([
      ...dues.flatMap(({ due }) => due.stale ?? []),
      ...left.flatMap((line) => line.drafts),
    ]),
  ].sort();
  return {
    customerId: first.due.customerId,
    coverage: canonicalizeAndHash([
      ...dues.map(({ due }) => due.coverage),
      ...left.map((line) => [
        line.recordId,
        line.why,
        String(line.issued),
        String(line.drafted),
      ]),
    ]).contentHash.slice(0, 16),
    since: dues.flatMap(({ due }) => due.since ?? []).sort()[0] ?? null,
    zone: first.due.zone,
    drafts: [...drafts.values()],
    why: dues.flatMap(({ name, due }) => due.why.map((w) => of(name, w))),
    hold: firstSaid((due) => due.hold),
    touched: firstSaid((due) => due.touched),
    ...(dues.every(({ due }) => due.since === null) &&
      (dues.some(({ due }) => due.outdated) ||
        left.some((line) => line.drafts.length)) && {
        outdated: true as const,
      }),
    ...(toDo.length && { toDo }),
    ...(again.size && { chargedAgain: Object.fromEntries(again) }),
    ...(stale.length && { stale }),
  };
}
