/**
 * ASK-PERSON-1: what one person may see of what another one's assistant has
 * read, asked of the gateways as that person, now. It knows no record type and
 * no asker: fields, lists and acts come in by their IDs.
 */
import type { SeenField } from '../../operations-agent/src/ask-figures.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { ComposedApplicationRuntime } from './composed-application-runtime.js';
import { fieldLabel } from './page-labels.js';
import { typeLabel } from './pick-list-read.js';
import { readWhole } from './workflow-answers.js';

type Gateways = Pick<
  ComposedApplicationRuntime,
  'queryGateway' | 'operationGateway'
>;
interface Listed {
  readonly queryId: string;
  readonly sourceEntityId: string;
  readonly lifecycle: string;
  readonly selections?: readonly { readonly fieldId: string }[];
  readonly readModel?: {
    readonly queries?: { readonly inquiryOwner?: unknown };
  };
}
const queriesOf = (view: RequestRuntimeView): readonly Listed[] =>
  (
    view.projections.query.payload as unknown as {
      readonly queries: readonly Listed[];
    }
  ).queries.filter(({ lifecycle }) => lifecycle === 'active');

/** Each list once: whether it opens for them whole, and the fields it keeps. */
function asked(
  { queryGateway }: Gateways,
  view: RequestRuntimeView,
  company: string,
) {
  const { eligible, ownOnly } = readWhole(queryGateway);
  const known = new Map<
    string,
    Promise<{ readonly open: boolean; readonly kept: ReadonlySet<string> }>
  >();
  return (queryId: string) => {
    let answer = known.get(queryId);
    if (!answer)
      known.set(
        queryId,
        (answer = (async () => {
          if (!(await eligible(view, queryId, company)))
            return { open: false, kept: new Set<string>() };
          const kept = await queryGateway.previewWithheldFields(
            view as never,
            queryId,
            [company],
          );
          return { open: !(await ownOnly(view, queryId, company)), kept };
        })()),
      );
    return answer;
  };
}

/** BOOKS-READ-1: whether all that an answer was read from is theirs to see today,
 * by its ID: a report of a record is a read of its own, with its own right. */
export async function seesRead(
  gateways: Gateways,
  view: RequestRuntimeView,
  company: string,
  id: string,
  ask = asked(gateways, view, company),
): Promise<{
  readonly label: string;
  readonly whole: boolean;
  readonly from: readonly string[];
}> {
  const report = queriesOf(view).find(
    (one) => one.queryId === id && one.readModel?.queries?.inquiryOwner,
  );
  if (!report)
    return gateways.queryGateway.seesSource(view as never, id, company);
  const { open, kept } = await ask(id);
  return {
    label: wordsOf(id),
    whole: open && kept.size === 0,
    from: [`report ${id}`],
  };
}
/** Whether they may read a list whole: its records may then be named to them. */
export async function seesList(
  gateways: Gateways,
  view: RequestRuntimeView,
  company: string,
  id: string,
): Promise<boolean> {
  const { open, kept } = await asked(gateways, view, company)(id);
  return open && kept.size === 0;
}

/** Of each field whether they may see it, in any list that has it. */
export async function seenFields(
  gateways: Gateways,
  view: RequestRuntimeView,
  company: string,
  fieldIds: readonly string[],
): Promise<ReadonlyMap<string, SeenField>> {
  const ask = asked(gateways, view, company);
  const lists = new Map<string, string[]>();
  const wanted = new Set(fieldIds.filter((id) => id.includes(':field.')));
  for (const { queryId, selections = [] } of queriesOf(view))
    for (const { fieldId } of selections)
      if (wanted.has(fieldId))
        lists.set(fieldId, [...(lists.get(fieldId) ?? []), queryId]);
  const seen = new Map<string, SeenField>();
  for (const fieldId of wanted) {
    let see: SeenField['see'] = 'closed';
    for (const queryId of lists.get(fieldId) ?? []) {
      const { open, kept } = await ask(queryId);
      if (kept.has(fieldId)) see = 'hidden';
      else if (open) {
        see = 'yes';
        break;
      }
    }
    seen.set(fieldId, {
      see,
      label: fieldLabel(view, fieldId) ?? wordsOf(fieldId),
    });
  }
  // BOOKS-ASK-1: a figure of a report or a source is theirs only when all it
  // was worked out from is.
  for (const id of fieldIds) {
    if (wanted.has(id)) continue;
    const { label, whole } = await seesRead(gateways, view, company, id, ask);
    seen.set(id, { see: whole ? 'yes' : 'hidden', label });
  }
  return seen;
}
const wordsOf = (id: string) =>
  (id.split(/:[a-z_]+\./u)[1] ?? id)
    .replace(/^custom_/u, '')
    .replaceAll('_', ' ');

/** Which kinds of thing among these reads and acts are kept from them: record
 * types and fields by name, never a value. */
export async function keptFrom(
  gateways: Gateways,
  view: RequestRuntimeView,
  company: string,
  used: readonly string[],
): Promise<readonly string[]> {
  const ask = asked(gateways, view, company);
  const byId = new Map(queriesOf(view).map((one) => [one.queryId, one]));
  const kept = new Set<string>();
  for (const id of used) {
    const query = byId.get(id);
    if (!query) {
      if (!/:source\.|:query\.custom_report_/u.test(id)) continue;
      const { label, whole } = await gateways.queryGateway.seesSource(
        view as never,
        id,
        company,
      );
      if (!whole) kept.add(label);
      continue;
    }
    const type = typeLabel(view, query.sourceEntityId);
    const { open, kept: fields } = await ask(id);
    if (!open) kept.add(type);
    else
      for (const fieldId of fields)
        kept.add(`${type}: ${fieldLabel(view, fieldId) ?? wordsOf(fieldId)}`);
  }
  return [...kept].sort();
}
