/**
 * PRICES-HOME-1: what a customer owes and what is agreed, on the customer's
 * page, where the company's own types keep to its credit limit ("Credit
 * limit", CREDIT-LIMIT-2). The figures are the ones that rule decides by: its
 * own functions add them up, the built-in invoices and orders are added where
 * the application has them, and all is read in one snapshot.
 *
 * They say something of every type and company that counts. Only a person who
 * may read all of them is told; anybody else sees the limit and no figure.
 */
import type { Pool, PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  builtInCreditReads,
  type CompiledCreditLimit,
} from '../../canonical-model/src/credit-limit.js';
import { fieldsWithheldFrom } from '../../runtime/src/agreed-prices.js';
import {
  authorizeCurrentPolicy,
  LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
  legalEntityReadScopePolicyInput,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  QUERY_BOUNDARY_PERMISSION_ID,
  QUERY_POLICY_INPUT_VERSION,
  registeredSemanticQueryFromPinnedView,
  type SemanticQueryReadModelExecutor,
} from '../../runtime/src/semantic-query-gateway.js';
import { creditPosition } from './commercial-amounts.js';
import {
  centsUp,
  companyCreditLimit,
  countsOthersRecords,
  CREDIT_BUSY,
  CREDIT_CENT,
  ownCredit,
  settled,
} from './credit-exposure.js';
import {
  creditOutputs,
  everyCompany,
  storedCredit,
} from './credit-read-model.js';
import {
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { RECEIVABLES_SETTLEMENT_SPEC } from './receivables-capability-executor.js';
import { factCatalogs } from './record-facts.js';
import {
  joinOrOpenReadSnapshot,
  withTrustedRequestRead,
} from './request-context.js';
import {
  settlementBinding,
  settlementExposure,
} from './settlement-capability-executor.js';

/** Whether this person may read every type that counts, whole, in every one
 * of `companies`. */
async function readsAllThatCounts(
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  rule: CompiledCreditLimit,
  companies: readonly string[],
): Promise<boolean> {
  const queries: string[] = [
    rule.customerReadQueryId,
    ...rule.works.flatMap((work) => work.readQueryIds),
    ...builtInCreditReads(rule, factCatalogs(view).queries),
  ];
  for (const { readQueryId } of rule.charges) {
    if (readQueryId === undefined) return false;
    queries.push(readQueryId);
  }
  const allowed = async (permissionId: string, input: unknown) =>
    (await authorizeCurrentPolicy(policy, view, permissionId, input as never))
      .decision === 'ALLOW';
  for (const company of companies) {
    if (
      !(await allowed(
        LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
        legalEntityReadScopePolicyInput(view, company),
      ))
    )
      return false;
    for (const queryId of new Set(queries)) {
      const query = registeredSemanticQueryFromPinnedView(view, queryId);
      if (!query) return false;
      const scope = query.legalEntityScope?.operand.parameterId;
      for (const [permissionId, kind] of [
        [QUERY_BOUNDARY_PERMISSION_ID, 'semanticQueryPolicyInput'],
        [query.permissionId, 'registeredSemanticQueryPolicyInput'],
      ] as const)
        if (
          !(await allowed(permissionId, {
            kind,
            queryId,
            schemaVersion: QUERY_POLICY_INPUT_VERSION,
            requestId: view.requestId,
            arguments: scope ? { [scope]: company } : {},
          }))
        )
          return false;
    }
    if (await countsOthersRecords(policy, view, [rule], company)) return false;
  }
  // An amount worked out from an agreed rate is not told in a sum either.
  return !(
    await fieldsWithheldFrom(
      policy,
      view,
      [rule.limitFieldId, ...rule.works.map((work) => work.amount.fieldId)],
      undefined,
      companies,
    )
  ).size;
}

/** Open and agreed in whole cents; null when an amount is not known. */
async function figures(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  rule: CompiledCreditLimit,
  customer: string,
  currency: string,
  companies: readonly string[],
): Promise<{ readonly open: bigint; readonly agreed: bigint } | null> {
  const own = await ownCredit(client, storage, rule, {
    customer,
    currency,
    company: null,
    record: null,
  });
  if (own.unknown || own.tooMany) return null;
  const sold = rule.builtIn
    ? await settlementExposure(
        client,
        RECEIVABLES_SETTLEMENT_SPEC,
        settlementBinding(RECEIVABLES_SETTLEMENT_SPEC, storage),
        [view.tenantId, view.environmentId],
        customer,
        currency,
        null,
      )
    : { open: 0n, onOrder: 0n, companies: [] };
  if (!sold) return null;
  // A company that is not on this person's list was not asked about.
  if ([...own.companies, ...sold.companies].some((c) => !companies.includes(c)))
    return null;
  const open = own.open + sold.open * CREDIT_CENT;
  const together = open + own.agreed + sold.onOrder * CREDIT_CENT;
  // The sum is rounded once, so the two add up to what the rule compares.
  return { open: centsUp(open), agreed: centsUp(together) - centsUp(open) };
}

/** Said in the place of a status that looks complete and is not. */
export const OWN_NOT_COUNTED =
  'Not worked out: your own invoices are not counted here';

/**
 * Whether the company bills this customer type with invoices of its own. The
 * design says it plainly: a type with an open amount that a customer owes
 * (`openItems`). Nothing is guessed from a type that merely has an amount.
 */
export function billsWithOwn(
  definition: unknown,
  customerEntityId: string,
): boolean {
  const { openItems = [], relations = [] } = definition as {
    readonly openItems?: readonly {
      readonly direction: string;
      readonly counterpartyRelationId: string;
    }[];
    readonly relations?: readonly {
      readonly relationId: string;
      readonly targetEntity: { readonly targetId: string };
    }[];
  };
  return openItems.some(
    (item) =>
      item.direction === 'receivable' &&
      relations.find((r) => r.relationId === item.counterpartyRelationId)
        ?.targetEntity.targetId === customerEntityId,
  );
}

/** `next`, and on the customer's page the figures the company's rule counts. */
export function withOwnCredit(
  pool: Pool,
  policy: CurrentPolicyGateway,
  release: () => {
    readonly definition: unknown;
    readonly storage: StorageTargetPayloadV1;
  },
  next: SemanticQueryReadModelExecutor,
): SemanticQueryReadModelExecutor {
  return async (request) => {
    const result = await next(request);
    const { definition, gateway, view } = request;
    const model = definition.readModel;
    const status = model?.resultFields.customer_credit_status;
    if (!model || !status || result.outcome !== 'exact') return result;
    const rule = companyCreditLimit(view, definition.sourceEntityId);
    const ns = definition.sourceEntityId.split(':')[0]!;
    const customerType = `${ns}:entity.party`;
    // No rule names the company's own invoices, so only the built-in ones were
    // added up: a figure would look complete and is not. The limit stays, a hold
    // is a hold, and no limit is no limit (a supplier's page too).
    if (
      companyCreditLimit(view, customerType) === null &&
      billsWithOwn(release().definition, customerType)
    )
      return {
        ...result,
        records: result.records.map((row) => ({
          ...row,
          values: {
            ...row.values,
            ...Object.fromEntries(
              (['open_balance', 'on_order', 'available_credit'] as const).map(
                (name) => [model.resultFields[`customer_${name}`]!, null],
              ),
            ),
            ...(['On hold', 'No limit'].includes(String(row.values[status]))
              ? {}
              : { [status]: OWN_NOT_COUNTED }),
          },
        })),
      };
    // The page of the customer type the company's rule is about.
    if (!rule) return result;
    const records = [];
    for (const row of result.records) {
      const { own, hold, limitCents, limitCurrency } = storedCredit(
        view,
        ns,
        row.values,
      );
      const companies =
        own && limitCurrency
          ? await everyCompany({ view, gateway, queries: model.queries })
          : null;
      const told =
        own &&
        limitCurrency &&
        companies?.length &&
        (await readsAllThatCounts(policy, view, own, companies))
          ? await joinOrOpenReadSnapshot(pool, () =>
              withTrustedRequestRead(
                pool,
                trustedContextForRequestRuntimeView(view),
                (client, snapshot) => {
                  const read = () =>
                    figures(
                      client,
                      release().storage,
                      view,
                      own,
                      row.recordId,
                      limitCurrency,
                      companies,
                    );
                  return snapshot
                    ? read()
                    : withModuleRuntimeRole(client, () =>
                        // Outside a snapshot an invoice issued between two
                        // reads would count in neither.
                        settled(
                          read,
                          (one) =>
                            one ? `${one.open}/${one.agreed}` : 'unknown',
                          () => new Error(CREDIT_BUSY),
                        ),
                      );
                },
                MODULE_RUNTIME_READ_ROLE,
              ),
            )
          : null;
      if (!told) {
        records.push(row);
        continue;
      }
      const outputs = creditOutputs(
        creditPosition({
          hold,
          limitCents,
          sameCurrency: true,
          openBalanceCents: told.open,
          onOrderCents: told.agreed,
        }),
      );
      records.push({
        ...row,
        values: {
          ...row.values,
          ...Object.fromEntries(
            Object.entries(outputs).map(([key, value]) => {
              const target = model.resultFields[key];
              if (!target) throw new Error('Read-model output is undeclared');
              return [target, value];
            }),
          ),
        },
      });
    }
    return { ...result, records };
  };
}
