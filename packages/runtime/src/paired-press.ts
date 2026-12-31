/**
 * DROP-SHIP-1: a press that is two confirmed postings, committed as one. The
 * supplier delivers to the customer: goods come in and leave again. Taken
 * back: they come in from the customer's slip and go back to the supplier. A
 * person presses the one operation there always was; its review shows both
 * halves and its yes covers both. Each half runs through its own operation,
 * with that operation's right, checks and receipt.
 */
import { canonicalize } from '@north-star/canonical-model';
import type { ImmutableJsonValue } from './request-runtime-view.js';
import { readByAPerson, type Warned } from './review-warnings.js';

export interface PairedPress {
  readonly kind: 'deliver' | 'takeBack';
  readonly company: string;
  /** The customer's record, by its own name. */
  readonly record: string;
  readonly steps: readonly PairedStep[];
  /** What the halves were worked out from; the yes binds it too. */
  readonly told: string;
  /** `takeBack` only: what must not be billed, and its names for the words. */
  readonly slipLines?: readonly string[];
  readonly customerLines?: readonly string[];
  readonly slips?: readonly string[];
  readonly arrivalLines?: readonly string[];
}
export type PairedStep =
  /** The pressed operation itself. */
  | { readonly do: 'pressed' }
  /** Prepares a document of its own. */
  | {
      readonly do: 'make';
      readonly operationId: string;
      readonly input: Readonly<Record<string, string | boolean>>;
    }
  /** Confirms the document the step before it prepared. */
  | { readonly do: 'post'; readonly operationId: string };

interface Review extends Warned {
  readonly input: Record<string, ImmutableJsonValue>;
  readonly summary: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}
const sentence = (text: string) => (/[.!?]$/u.test(text) ? text : text + '.');

/** One page for both halves: what happens first, then what the engine of each
 * half says of its own, and the pressed one's lines. */
export function pairedReview(
  press: PairedPress,
  pressed: string,
  halves: readonly { readonly operationId: string; readonly review: Review }[],
  told: string,
): Review {
  const own = halves.find((h) => h.operationId === pressed)!.review;
  const others = halves
    .filter((h) => h.operationId !== pressed)
    .map((h) => h.review);
  const summary =
    press.kind === 'deliver'
      ? `The supplier delivers these goods straight to the customer for ${press.record}. They come in and leave in one step, at the same cost, so nothing is in stock before or after. They count as taken for ${press.record}. First: ${sentence(own.summary)} Then: ${others.map((r) => sentence(r.summary)).join(' ')}`
      : `These goods went straight to the customer for ${press.record}. This takes the whole delivery back: they come off ${press.slips!.join(' and ')} and go back to the supplier in one step, at the same cost, so nothing is in stock before or after, and both the order and ${press.record} are open again. First: ${others.map((r) => sentence(r.summary)).join(' ')} Then: ${sentence(own.summary)}`;
  const warnings = readByAPerson(own, ...others);
  return {
    ...(warnings && { warnings }),
    input: {
      ...own.input,
      arguments: {
        ...(own.input.arguments as Record<string, ImmutableJsonValue>),
        [PAIRED_ARGUMENT]: told,
      },
    },
    summary,
    columns: own.columns,
    rows: own.rows,
  };
}

/**
 * A review without the two digests of the company's whole book of costs. They
 * change with every other movement, so they say nothing of what a yes was given
 * to; the kernel checks them against the review that a write brings with it.
 */
export function withoutBookDigests(
  input: Readonly<Record<string, ImmutableJsonValue>>,
): Readonly<Record<string, ImmutableJsonValue>> {
  const { arguments: asked } = input;
  if (typeof asked !== 'object' || asked === null || Array.isArray(asked))
    return input;
  return {
    ...input,
    arguments: Object.fromEntries(
      Object.entries(asked).filter(
        ([name]) => name !== 'costDigest' && name !== 'figuresDigest',
      ),
    ),
  };
}

/**
 * What the pressed half must be, word for word, to be the one that was read.
 * After another half it is worked out over movements which that one has only
 * just written, with new IDs at every run: the digests of its basis say
 * nothing then. It is an exact mirror of stored cents, and `told` pins every
 * figure that was shown.
 */
export function pressedAsRead(
  input: Readonly<Record<string, ImmutableJsonValue>>,
  place: number,
): string {
  return canonicalize(place === 0 ? input : withoutBookDigests(input));
}

type Row = Record<string, unknown>;
const rows = (value: unknown, key: string): Row[] => {
  const found = (value as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};

/** The argument that says the person read both halves. */
export const PAIRED_ARGUMENT = 'bothHalves';

/**
 * The confirmations the other half of this press runs through, when it can be
 * one in this release; empty otherwise, and then nothing is asked, read or
 * changed. Who may not press them is told no name of the customer's record.
 */
export function otherHalves(
  catalog: unknown,
  operationId: string,
): readonly string[] {
  const operations = rows(catalog, 'operations');
  const receiveOf = (o: Row): unknown =>
    (
      ((o.lineStock as Row | undefined)?.host as Row | undefined)?.orderedOn as
        Row | undefined
    )?.direct
      ? ((((o.lineStock as Row).host as Row).orderedOn as Row).direct as Row)
          .receive
      : undefined;
  const posting = operations.find((o) => o.operationId === operationId)
    ?.documentPosting as Row | undefined;
  const taking = posting?.effect === 'sendBack';
  const receive = taking ? posting.receiveOperation : operationId;
  return operations.flatMap((o) => {
    if (o.lifecycle === 'retired' || receiveOf(o) !== receive) return [];
    const stock = o.lineStock as Row;
    return [
      String(o.operationId),
      String(
        taking
          ? (stock.return as Row).returnOperation
          : (stock.slip as Row).issueOperation,
      ),
    ];
  });
}
