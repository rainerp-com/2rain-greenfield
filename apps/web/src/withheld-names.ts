import type { SurfaceList } from '../../../packages/canonical-model/src/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';

/**
 * SHARED-LISTS-2: what stands where a linked record's name may not be read.
 * Never the record's ID, and never a dash: a dash says there is no link.
 */
export const NAME_NOT_SHOWN = 'not shown to you';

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
): Promise<boolean> {
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (!definition) return false;
  try {
    for (const company of definition.legalEntityScope && companies.length
      ? companies
      : [null])
      if (
        (await gateway.previewEligibility(view, queryId, company, read)) !==
        'eligible'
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
  gateway: Pick<SemanticQueryGateway, 'previewEligibility'>,
  list: SurfaceList,
  companies: readonly string[],
): Promise<ReadonlySet<string>> {
  const withheld = new Set<string>();
  for (const queryId of new Set(
    list.columns.flatMap((column) =>
      column.reference ? [String(column.reference.query.targetId)] : [],
    ),
  ))
    if (await nameWithheld(view, gateway, queryId, companies))
      withheld.add(queryId);
  return withheld;
}
