import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import type { RequestRuntimeView as IssuedRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { POSTING_RULE_ROLES } from '../../canonical-model/src/posting-rule.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';

/** SHOP-RESULT-1A: one mark of a line as the ledger's plan holds it. */
export interface ResultMark {
  readonly dimensionId: string;
  readonly entityId: string;
  readonly recordId: string;
}
interface Marked {
  readonly dimensions?: readonly ResultMark[];
}

/** SHOP-RESULT-1B: the kinds the company gave a name, and the list of each. */
export function namedResultKinds(view: IssuedRequestRuntimeView): readonly {
  readonly id: string;
  readonly label: string;
  readonly entityId: string;
}[] {
  const { ledgerDimensions } = view.projections.query.payload as {
    readonly ledgerDimensions?: {
      readonly kinds: readonly {
        dimensionId: string;
        entityId: string;
        label?: string;
      }[];
    };
  };
  return (ledgerDimensions?.kinds ?? []).flatMap(
    ({ dimensionId, entityId, label }) =>
      label === undefined ? [] : [{ id: dimensionId, label, entityId }],
  );
}

/** Each declared kind by its ID, as the company calls it. */
export function resultKinds(
  view: IssuedRequestRuntimeView,
): ReadonlyMap<string, string> {
  const { ledgerDimensions } = view.projections.query.payload as {
    readonly ledgerDimensions?: {
      readonly kinds: readonly { dimensionId: string; label?: string }[];
    };
  };
  return new Map(
    (ledgerDimensions?.kinds ?? []).map(({ dimensionId, label }) => [
      dimensionId,
      label ?? dimensionId,
    ]),
  );
}

/**
 * The name of each mark, read as this person; an archived one keeps its name.
 * Who may not read it learns that there is one, and nothing else.
 */
export async function resultMarkNames(
  gateway: SemanticQueryGateway,
  view: IssuedRequestRuntimeView,
  company: string,
  marked: readonly Marked[],
): Promise<(mark: ResultMark) => string> {
  const kinds = resultKinds(view);
  const names = new Map<string, string>();
  const lists = Map.groupBy(
    marked.flatMap(({ dimensions }) => dimensions ?? []),
    (mark) => mark.entityId,
  );
  for (const [entityId, marks] of lists)
    for (const [id, name] of await readRecordLabels(
      gateway,
      view,
      entityId,
      marks.map((mark) => mark.recordId),
      company,
      true,
    ))
      names.set(`${entityId} ${id}`, name);
  return ({ dimensionId, entityId, recordId }) => {
    const name = names.get(`${entityId} ${recordId}`);
    if (name !== undefined && name !== UNOPENABLE_RECORD) return name;
    const kind = kinds.get(dimensionId) ?? dimensionId;
    return `${/^[aeiou]/iu.test(kind) ? 'an' : 'a'} ${kind.charAt(0).toLowerCase()}${kind.slice(1)} you may not see`;
  };
}

/** One column for each kind this paper can give, beside the entry's own. */
export async function resultMarkColumns(
  gateway: SemanticQueryGateway,
  view: IssuedRequestRuntimeView,
  company: string,
  given: readonly string[],
  legs: readonly (Marked & { readonly roleId: string })[],
): Promise<{ readonly columns: string[]; readonly cells: string[][] }> {
  const kinds = resultKinds(view);
  const nameOf = await resultMarkNames(gateway, view, company, legs);
  return {
    columns: given.map((id) => kinds.get(id) ?? id),
    cells: legs.map(({ roleId, dimensions }) =>
      given.map((id) => {
        const mark = dimensions?.find((one) => one.dimensionId === id);
        if (mark) return nameOf(mark);
        const at = POSTING_RULE_ROLES[roleId]?.roleClass;
        return at === 'income' || at === 'expense' ? 'Not marked' : '';
      }),
    ),
  };
}
