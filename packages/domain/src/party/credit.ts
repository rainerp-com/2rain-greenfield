import { ACCOUNT_LINK_READ_OUTPUT } from './workspace.js';

/** The read model of a customer's credit on its own page (SALES-EXTRAS). Its
 * name is older than its home and is stored in releases, so it stays. */
export const CUSTOMER_CREDIT_BINDING =
  'northstar.sales:read_model.party_credit';
/**
 * A customer's credit (SALES-EXTRAS): its limit, what its open invoices owe,
 * what its confirmed orders will still invoice, what the limit leaves, and
 * how that stands -- on the customer's page and on each of its orders.
 */
export const CREDIT_READ_MODEL_OUTPUTS = Object.freeze([
  'customer_credit_limit',
  'customer_open_balance',
  'customer_on_order',
  'customer_available_credit',
  'customer_credit_status',
] as const);

/**
 * PRICES-HOME-1: the read of the customer's page. It belongs to the customer,
 * and names the built-in invoices and orders only where the application has
 * them: without them the page still states the limit, and what the company's
 * own types count against it (`own-credit-read.ts`).
 */
export function customerCreditQueries(
  namespace: string,
  queries: readonly Record<string, unknown>[],
): Record<string, unknown>[] {
  const find = (name: string) =>
    queries.find((query) => query.queryId === `${namespace}:query.${name}`);
  const get = find('party_get');
  if (!get || !find('legal_entity_list')) return [];
  const ref = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: 'v6',
    targetId,
  });
  // Three reads of one built-in document chain: all of them, or none.
  const sold = [
    'customer_invoice_list',
    'sales_order_list',
    'sales_order_line_list',
  ].every(find);
  const reads = {
    companies: 'legal_entity_list',
    ...(sold
      ? {
          invoices: 'customer_invoice_list',
          orders: 'sales_order_list',
          lines: 'commercial_lines',
        }
      : {}),
  };
  const name = 'party_credit_get';
  return [
    {
      ...(JSON.parse(
        JSON.stringify(get)
          .replaceAll(
            `${namespace}:query.party_get`,
            `${namespace}:query.${name}`,
          )
          .replaceAll('selection.party_get_', `selection.${name}_`)
          .replaceAll('parameter.party_get_', `parameter.${name}_`),
      ) as Record<string, unknown>),
      readModel: {
        capability: ref(
          'capabilityReference',
          'northstar.sales:capability.commercial',
        ),
        binding: CUSTOMER_CREDIT_BINDING,
        queries: Object.fromEntries(
          Object.entries(reads).map(([key, value]) => [
            key,
            ref('queryReference', `${namespace}:query.${value}`),
          ]),
        ),
        resultFields: Object.fromEntries(
          [...CREDIT_READ_MODEL_OUTPUTS, ACCOUNT_LINK_READ_OUTPUT].map(
            (key) => [key, `${namespace}:metric.${key}`],
          ),
        ),
      },
    },
  ];
}
