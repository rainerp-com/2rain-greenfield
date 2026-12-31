import {
  linkedListQueryId,
  linkedReadsOf,
  type SurfaceList,
} from '../../../packages/canonical-model/src/index.js';
import { nothingYetWords } from '../../../packages/canonical-model/src/engine-sources.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';

/** FIND-AND-NOTICE-1: the page and the file say the same of what is missing. */
export const BEST_FOUND =
  'These are the best of what was found, not all of it.';
export const unreadWords = (
  parts: readonly string[],
  searched = false,
): string =>
  `${searched ? 'Not everything was searched' : 'Not everything is shown'}: ${parts.join(', ')} could not be read just now. Try again.`;
export { NAME_NOT_SHOWN } from '../../../packages/canonical-model/src/role-reads.js';
/** Both, of the rows a source gave: the file and a drawing say them alike. */
export const missingWords = (
  {
    more,
    unread,
    notYet,
  }: {
    readonly more?: boolean;
    readonly unread?: readonly string[];
    readonly notYet?: readonly string[];
  },
  searched?: boolean,
): readonly string[] => [
  ...(more ? [BEST_FOUND] : []),
  ...(unread?.length ? [unreadWords(unread, searched)] : []),
  ...(notYet?.length ? [nothingYetWords(notYet)] : []),
];
export { NOT_ALL_SHOWN } from '../../../packages/canonical-model/src/engine-sources.js';

/** SMALL-GAPS-271: how a linked record type that may not be read whole stands
 * among the withheld names: its names may be shown, what it holds may not. */
export const linkedRead = (queryId: string) => `linked:${queryId}`;
/** FIRST-PAGE-1: the same for one field of it that is hidden from the role. */
export const linkedField = (queryId: string, fieldId: string) =>
  `linked:${queryId} ${fieldId}`;

/**
 * Whether current policy refuses the person a linked record's name, asked
 * before the read and without recording a denial: a refused read writes one,
 * and this is asked on every page view. A name of one company's records is
 * asked in the companies the page reads. The question is advisory. The read
 * decides again, so one that cannot be answered withholds nothing here.
 */
export async function nameWithheld(
  view: RequestRuntimeView,
  gateway: Pick<SemanticQueryGateway, 'previewEligibility'>,
  queryId: string,
  companies: readonly string[],
  /** `label`: joined to a list's rows. `query`: read on its own. */
  read: 'label' | 'query' = 'label',
  /**
   * SHARED-NAMES-1: the only fields that will be shown, so a person who may
   * see names is not told that a name is withheld.
   */
  fieldIds: readonly string[] = [],
): Promise<boolean> {
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (!definition) return false;
  try {
    for (const company of definition.legalEntityScope && companies.length
      ? companies
      : [null])
      if (
        (await gateway.previewEligibility(
          view,
          queryId,
          company,
          read,
          ...(fieldIds.length ? [fieldIds] : []),
        )) !== 'eligible'
      )
        return true;
    return false;
  } catch {
    return false;
  }
}

/** The label queries of a declared List whose names the person may not read. */
export async function withheldListNames(
  view: RequestRuntimeView,
  gateway: Pick<SemanticQueryGateway, 'previewEligibility'> &
    Partial<Pick<SemanticQueryGateway, 'previewWithheldFields'>>,
  list: SurfaceList,
  companies: readonly string[],
): Promise<ReadonlySet<string>> {
  const withheld = new Set<string>();
  const labels = new Map<string, Set<string>>();
  for (const { reference } of list.columns)
    if (reference) {
      const queryId = String(reference.query.targetId);
      const fields = labels.get(queryId) ?? new Set<string>();
      fields.add(String(reference.labelField.targetId));
      labels.set(queryId, fields);
    }
  for (const [queryId, fields] of labels)
    if (
      await nameWithheld(view, gateway, queryId, companies, 'label', [
        ...fields,
      ])
    )
      withheld.add(queryId);
  // SMALL-GAPS-271: a view cut by a linked record needs the whole right to
  // that record type; somebody shown only its names does not have it.
  // The gateway refuses such a view, also over one field hidden from the role,
  // so its tab, its card and its part of a first page are left out by name.
  const linked = new Map<string, Set<string>>();
  // SMART-LIST-1: and one whose condition reads any other value of it.
  for (const { queryId, fieldId } of list.views.flatMap((saved) => [
    ...(saved.linked ?? []).map(({ relation, field }) => ({
      queryId: linkedListQueryId(list.columns, relation),
      fieldId: field as string,
    })),
    ...(saved.conditions ? linkedReadsOf(saved.conditions) : []),
  ]))
    if (queryId !== null)
      linked.set(queryId, (linked.get(queryId) ?? new Set()).add(fieldId));
  for (const [queryId, fields] of linked) {
    if (withheld.has(queryId)) continue;
    if (await nameWithheld(view, gateway, queryId, companies, 'label')) {
      withheld.add(linkedRead(queryId));
      continue;
    }
    const hidden = await gateway.previewWithheldFields?.(
      view,
      queryId,
      companies,
    );
    for (const field of fields)
      if (hidden?.has(field)) withheld.add(linkedField(queryId, field));
  }
  return withheld;
}
