/**
 * LINES-FOLLOW-1: a line lowered below what was taken for it. The save is not
 * made; the person reads which goods are out, chooses what goes back and where,
 * and one yes puts them back and writes the line. The put-backs run through
 * their own operations, with their own rights, checks and receipts.
 */
export interface LinePutBackRow {
  /** The slip's line the goods left on. */
  readonly slipLineId: string;
  readonly slipId: string;
  readonly slip: string;
  readonly item: string;
  readonly unit: string;
  readonly number: string | null;
  /** Where they came from. */
  readonly placeId: string;
  readonly place: string;
  readonly out: string;
  /** What the page fills in: the goods that left last go back first. */
  readonly suggested: string;
}
export interface LinePutBackAsk {
  readonly lineNumber: string;
  readonly item: string;
  readonly unit: string;
  readonly out: string;
  /** What the line asks for once it is saved; 0 where it is removed. */
  readonly asks: string;
  readonly removed: boolean;
  /** How many have to go back. */
  readonly back: string;
  readonly rows: readonly LinePutBackRow[];
  /** The list of places; those whose stock is not offered may be chosen. */
  readonly placesQueryId: string | null;
  /** The digest of all of it: the yes is to exactly this. */
  readonly told: string;
}
/** What the person chose: how much of each row, and another place or none. */
export interface LinePutBackChoice {
  readonly told: string;
  readonly rows: readonly {
    readonly slipLineId: string;
    readonly quantity: string;
    readonly place: string | null;
  }[];
}
/** One return: prepared by the one operation, confirmed by the other. */
export interface LinePutBackStep {
  readonly prepare: string;
  readonly input: Readonly<
    Record<
      string,
      string | boolean | readonly Readonly<Record<string, string>>[]
    >
  >;
  readonly post: string;
}
export interface LinePutBackPlan {
  readonly company: string;
  readonly ask: LinePutBackAsk;
  readonly steps: readonly LinePutBackStep[];
}

/** What was read is no longer so: the page reads it again and asks again. */
export const LINE_PUT_BACK_CHANGED = 'LINE_PUT_BACK_CHANGED';

/** The two operations that such a press runs beside the save, by the lines it
 * can be about; empty in a release where no company chose it. */
export function putBackOperations(
  catalog: unknown,
  definition: {
    readonly effect: {
      readonly kind: string;
      readonly entity?: { readonly targetId: string };
    };
  },
): { readonly prepare: string; readonly post: string } | null {
  if (
    definition.effect.kind !== 'updateRecordEffect' &&
    definition.effect.kind !== 'archiveRecordEffect'
  )
    return null;
  type Row = Record<string, unknown>;
  const operations = (
    (catalog as { readonly operations?: readonly Row[] }).operations ?? []
  ).filter((o) => o.lifecycle !== 'retired');
  for (const take of operations) {
    const stock = take.lineStock as
      | {
          readonly host: Row;
          readonly return: { readonly returnOperation: string };
        }
      | undefined;
    if (
      stock?.host.lineEntity !== definition.effect.entity?.targetId ||
      (stock?.host.linesFollow as Row | undefined)?.putBack !== true
    )
      continue;
    const post = operations.find(
      (o) => o.operationId === stock!.return.returnOperation,
    );
    const block = post?.documentPosting as
      { readonly header: { readonly entity: string } } | undefined;
    const prepare = operations.find((o) => {
      const effect = o.effect as Row | undefined;
      const moves = effect?.moves as readonly Row[] | undefined;
      return (
        o.permissionId === take.permissionId &&
        effect?.kind === 'registeredCapabilityEffect' &&
        moves?.length === 1 &&
        moves[0]!.entityId === block?.header.entity
      );
    });
    if (post && prepare)
      return {
        prepare: String(prepare.operationId),
        post: String(post.operationId),
      };
  }
  return null;
}
