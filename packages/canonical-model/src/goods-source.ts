/**
 * BILL-FIRST-1: where the item and the place of goods come from that a list
 * moves on a record it makes itself. The stock of those goods is locked before
 * the first record is written, so both have to be read from a record that is
 * there: from its lines, followed back through the copies of each button that
 * made the next record. A list whose goods come from anywhere else is refused
 * where it is designed; it could only ever say "try again".
 */
type Ref = { readonly targetId: string };
type Copies = readonly { readonly from: string; readonly to: string }[];
interface Create {
  readonly kind: string;
  readonly entityId?: string;
  readonly header?: Copies;
  readonly lines?: CopiedList;
  readonly moreLines?: readonly CopiedList[];
}
interface CopiedList {
  readonly kind?: string;
  readonly fromRelationId?: string;
  readonly toRelationId?: string;
  readonly backLinkRelationId?: string;
  readonly map?: Copies;
}
interface Posting {
  readonly effect?: string;
  readonly header: { readonly entity: string };
  readonly lines?: {
    readonly relation: string;
    readonly originalLine?: string;
    readonly quantity?: string;
  };
  readonly roles?: Readonly<Record<string, string>>;
  readonly receiveOperation?: string;
  readonly sendBackOperation?: string;
}
/** A compiled catalog with its pages, or a design. */
export interface GoodsDesign {
  readonly operations: readonly {
    readonly operationId: string;
    readonly documentPosting?: unknown;
  }[];
  readonly documentGenerations?:
    | readonly {
        readonly operationId: string;
        readonly target: unknown;
      }[]
    | undefined;
  /** Which record type a link starts from. */
  readonly sourceOf: (relationId: string) => string | undefined;
}
interface Step {
  readonly stepId: string;
  readonly operationId: string;
  readonly madeBy?: string | undefined;
}

export interface GoodsSource {
  /** The first maker: its step is on a record that is there. */
  readonly makerStepId: string;
  /** The link by which that record's lines belong to it. */
  readonly linesRelationId: string;
  /** Each a link of those lines, or (`header`) of the record itself. */
  readonly item: GoodsPart;
  readonly place: GoodsPart;
  /** How much, where it was copied; else it is not known before. */
  readonly quantityFieldId?: string;
}
export interface GoodsPart {
  readonly relationId: string;
  readonly on: 'line' | 'header';
}

const postingOf = (
  design: GoodsDesign,
  operationId: string | undefined,
): Posting | undefined =>
  design.operations.find((one) => one.operationId === operationId)
    ?.documentPosting as Posting | undefined;

/** Which record type a link of a design starts from. */
export const linkSource =
  (
    relations: readonly {
      readonly relationId: string;
      readonly sourceEntity: Ref;
    }[],
  ) =>
  (relationId: string): string | undefined =>
    relations.find((one) => one.relationId === relationId)?.sourceEntity
      .targetId;

export function goodsSourceOf(
  design: GoodsDesign,
  steps: readonly Step[],
  moving: Step,
): GoodsSource | null {
  const block = postingOf(design, moving.operationId);
  const lines = block?.lines;
  if (!block || !lines) return null;
  let linesRelationId = lines.relation;
  const partOf = (relationId: string | undefined): GoodsPart | null =>
    relationId === undefined
      ? null
      : {
          relationId,
          on:
            design.sourceOf(relationId) === design.sourceOf(linesRelationId)
              ? 'line'
              : 'header',
        };
  // Goods that go back name the line they came in on, and nothing else.
  let original = lines.originalLine;
  let item = original ? null : partOf(block.roles?.item);
  let place = original ? null : partOf(block.roles?.location);
  let quantity = lines.quantity ?? block.roles?.quantity;
  let at = steps.find(({ stepId }) => stepId === moving.madeBy);
  for (let hops = 0; at && hops <= steps.length; hops += 1) {
    const maker = at;
    const target = design.documentGenerations?.find(
      ({ operationId }) => operationId === maker.operationId,
    )?.target as Create | undefined;
    // Out of two lists (OUTSIDE-1-A5) nobody can say which goods these are.
    const [copied, other] = [
      ...(target?.lines ? [target.lines] : []),
      ...(target?.moreLines ?? []),
    ].filter(({ toRelationId }) => toRelationId === linesRelationId);
    if (target?.kind !== 'create' || !copied?.fromRelationId || other)
      return null;
    linesRelationId = copied.fromRelationId;
    const back = (part: GoodsPart | null): GoodsPart | null =>
      part &&
      partOf(
        (part.on === 'line' ? copied.map : target.header)?.find(
          ({ to }) => to === part.relationId,
        )?.from,
      );
    if (original !== undefined) {
      if (copied.backLinkRelationId === original) {
        // Its source is the very line the goods came in on.
        const sent = block.sendBackOperation
          ? postingOf(design, block.sendBackOperation)
          : block;
        const arrival = postingOf(design, sent?.receiveOperation);
        if (arrival?.lines?.relation !== linesRelationId) return null;
        item = partOf(arrival.roles?.item);
        place = partOf(arrival.roles?.location);
        original = undefined;
      } else original = copied.map?.find(({ to }) => to === original)?.from;
      if (original === undefined && !item) return null;
    } else {
      item = back(item);
      place = back(place);
    }
    quantity = copied.map?.find(({ to }) => to === quantity)?.from;
    if (maker.madeBy === undefined)
      return item && place
        ? {
            makerStepId: maker.stepId,
            linesRelationId,
            item,
            place,
            ...(quantity ? { quantityFieldId: quantity } : {}),
          }
        : null;
    at = steps.find(({ stepId }) => stepId === maker.madeBy);
  }
  return null;
}
