/**
 * DROP-SHIP-1: a press that is two confirmed postings, committed as one. The
 * supplier delivers to the customer: goods come in and leave again. Taken
 * back: they come in from the customer's slip and go back to the supplier. A
 * person presses the one operation there always was; its review shows both
 * halves and its yes covers both. Each half runs through its own operation,
 * with that operation's right, checks and receipt.
 */
import type { ImmutableJsonValue } from './request-runtime-view.js';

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

interface Review {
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
  return {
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

type Row = Record<string, unknown>;
const rows = (value: unknown, key: string): Row[] => {
  const found = (value as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};

/** The argument that says the person read both halves. */
export const PAIRED_ARGUMENT = 'bothHalves';

/** Whether this operation can be such a press in this release. Without it
 * nothing is asked, read or changed. */
export function mayBePaired(catalog: unknown, operationId: string): boolean {
  const operations = rows(catalog, 'operations');
  const receives = operations.flatMap((o) => {
    const direct = (
      ((o.lineStock as Row | undefined)?.host as Row | undefined)?.orderedOn as
        Row | undefined
    )?.direct as Row | undefined;
    return direct ? [direct.receive] : [];
  });
  if (!receives.length) return false;
  if (receives.includes(operationId)) return true;
  const posting = operations.find((o) => o.operationId === operationId)
    ?.documentPosting as Row | undefined;
  return (
    posting?.effect === 'sendBack' &&
    receives.includes(posting.receiveOperation)
  );
}
