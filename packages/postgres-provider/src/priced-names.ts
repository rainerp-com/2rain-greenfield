import type { BillingPlan } from '../../canonical-model/src/billing.js';
import type {
  PricedNames,
  PriceSelector,
} from '../../customization/src/price-source-words.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { rowRead } from './charge-page.js';

type Named = { readonly queryId: string; readonly nameFieldId: string };

/** The name of one record, read by its declared get under the person's own
 * rights; null when they may not read it. Asked first, so somebody who may not
 * never leaves a denied read behind. */
export async function nameOf(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  { queryId, nameFieldId }: Named,
  recordId: string,
  company: string,
): Promise<string | null> {
  const query = registeredSemanticQueryFromPinnedView(view, queryId);
  if (
    !query ||
    (await gateway.previewEligibility(view, queryId, company)) !== 'eligible'
  )
    return null;
  const read = await gateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId,
    arguments: {
      recordId,
      ...(query.legalEntityScope && {
        [query.legalEntityScope.operand.parameterId]: company,
      }),
    },
  });
  const name = read.records[0]?.values[nameFieldId];
  return typeof name === 'string' && name ? name : null;
}

/** PRICE-KIND-1: the names of what a set of prices is for. `customer` reads the
 * customer's, which only a customer's own price needs. */
export async function pricedNames(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  plan: Pick<BillingPlan, 'bindings'>,
  company: string,
  selector:
    | PriceSelector
    | {
        readonly itemId?: string | undefined;
        readonly groupId?: string | undefined;
      },
  customer: () => Promise<string | null>,
): Promise<PricedNames> {
  const by = plan.bindings?.pricedBy;
  const read = (of: Named | undefined, id: string | undefined) =>
    of && id !== undefined
      ? rowRead(`priced-name:${of.queryId}:${id}`, () =>
          nameOf(view, gateway, of, id, company),
        )
      : Promise.resolve(null);
  return {
    item: await read(
      by?.item,
      'itemId' in selector ? selector.itemId : undefined,
    ),
    group: await read(
      by?.group,
      'groupId' in selector ? selector.groupId : undefined,
    ),
    ...('customerId' in selector && { customer: await customer() }),
  };
}
