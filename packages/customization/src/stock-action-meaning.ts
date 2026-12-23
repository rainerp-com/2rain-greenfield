/**
 * STOCK-BOOKS-CARRY-2: what a stock action does, as a reviewer is told.
 *
 * The go-live switch keeps an enabled stock action enabled when the next
 * release leaves it as it was, and leaves it off when it does not
 * (`north_star_internal.stock_action_meaning`, compared on the release's
 * storage plan). This is the same comparison on the definition, so the
 * preview can say before approval that an action will stop. It decides
 * nothing. `test/helpers/stock-action-cases.ts` runs one list of changes
 * through both.
 */
type Row = Record<string, unknown>;

export interface StockActionDefinition {
  readonly entities: readonly Row[];
  readonly fields: readonly Row[];
  readonly relations?: readonly Row[] | undefined;
  readonly operations?: readonly Row[] | undefined;
}

const target = (value: unknown) => (value as Row | undefined)?.targetId ?? null;

/** The block of a live operation that moves stock, or undefined. */
function stockBlock(operation: Row | undefined): Row | undefined {
  const block = operation?.documentPosting as Row | undefined;
  return operation?.lifecycle !== 'retired' && block && 'effect' in block
    ? block
    : undefined;
}

function strings(value: unknown, into = new Set<string>()): Set<string> {
  if (typeof value === 'string') into.add(value);
  else if (value && typeof value === 'object')
    for (const inner of Object.values(value)) strings(inner, into);
  return into;
}

/** One spelling per value, whatever order its keys were written in. */
const stable = (value: unknown): string =>
  JSON.stringify(value, (_, inner: unknown) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : inner,
  );

/** What the action does, comparable as text; null when there is none. */
export function stockActionMeaning(
  definition: StockActionDefinition,
  operationId: string,
): string | null {
  const blockOf = (id: unknown) =>
    stockBlock(definition.operations?.find((o) => o.operationId === id));
  const block = blockOf(operationId);
  if (!block) return null;
  const issue =
    'issueOperation' in block
      ? blockOf(block.issueOperation)
      : 'receiveOperation' in block
        ? blockOf(block.receiveOperation)
        : 'sendBackOperation' in block
          ? blockOf(block.sendBackOperation)
          : null;
  if (issue === undefined) return null;
  const named = strings([block, issue]);
  return stable({
    block,
    issue,
    fields: definition.fields
      .filter((f) => named.has(String(f.fieldId)))
      .map((f) => {
        const type = (f.fieldType ?? {}) as Row;
        return [
          f.fieldId,
          target(f.entity),
          type.kind,
          type.precision ?? null,
          type.scale ?? null,
          type.maximumLength ?? null,
          type.timezoneSemantics ?? null,
        ];
      })
      .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)),
    links: (definition.relations ?? [])
      .filter((r) => named.has(String(r.relationId)))
      .map((r) => [
        r.relationId,
        target(r.sourceEntity),
        target(r.targetEntity),
      ])
      .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)),
  });
}

/** One sentence per stock action with a value that this design switches off. */
export function stockActionStopSentences(
  from: StockActionDefinition,
  to: StockActionDefinition,
): string[] {
  return (to.operations ?? []).flatMap((operation) => {
    const id = String(operation.operationId);
    const block = stockBlock(operation);
    const old = stockBlock(from.operations?.find((o) => o.operationId === id));
    if (
      !block ||
      !old ||
      (old.costing !== 'movingAverage' && old.costing !== 'actual') ||
      stockActionMeaning(from, id) === stockActionMeaning(to, id)
    )
      return [];
    const document = to.entities.find(
      (e) => e.entityId === (block.header as Row).entity,
    )?.label;
    return [
      `Where a company has stock accounting switched on for “${String(operation.label)}”${document ? ` on “${String(document)}”` : ''}, it stops when this goes live, until the accounts are confirmed again.`,
    ];
  });
}
