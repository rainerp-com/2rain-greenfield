/**
 * MOVE-IN-1: what the page "Open bills at the start day" reads, and its press.
 *
 * The press takes one bill after the other, each in ONE transaction: its draft
 * through the record type's own create, then the type's own carry-in under the
 * yes the page was given for that number and amount. So a bill is an open
 * record with its entry, or nothing. The ledger writes one opening entry in a
 * transaction (0272), which is why the bills do not share one. The form's key
 * names every record: the same form sent again finds what it made.
 */
import type { Pool } from 'pg';
import {
  isOpenItemCarryIn,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { storageOf } from './charge-so-far.js';
import { fieldOf, getOf } from './line-stock-position-read.js';
import {
  commitConfirmedSteps,
  withConfirmedStepRequest,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';

interface Bill {
  readonly partyId: string;
  readonly number: string;
  readonly date: string;
  readonly due: string;
  readonly currency: string;
  readonly amount: string;
}
interface Bound {
  readonly item: OpenItemTypeBinding;
  readonly operationId: string;
  readonly documentDateFieldId: string;
  readonly dueDateFieldId?: string | undefined;
}
type Result =
  | { readonly status: 'entered'; readonly recordId: string }
  | { readonly status: 'refused'; readonly error: unknown };

const boundOf = (view: RequestRuntimeView, entityId: string): Bound | null => {
  for (const op of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const binding = 'openItem' in op ? op.openItem : undefined;
    if (
      op.lifecycle === 'active' &&
      isOpenItemCarryIn(binding) &&
      binding.item.entityId === entityId &&
      binding.item.side === 'debit'
    )
      return { ...binding, operationId: op.operationId };
  }
  return null;
};
const createOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':operation.')}_create`;
const recordOf = (key: string, at: number) =>
  openedRecordKey(key, `opening-bill-${String(at)}`);
const carryInput = (key: string, at: number, bill: Bill) => ({
  recordId: recordOf(key, at),
  expectedRevision: 1,
  arguments: {
    mode: 'create',
    number: bill.number,
    outstanding: bill.amount,
  },
});

export function openingBills(
  pool: Pool,
  operations: Pick<SemanticOperationGateway, 'invoke'>,
  mediation: Pick<
    SemanticOperationMediationAuthority,
    'issueInvocation' | 'issueOrdinaryGrant' | 'renderConfirmationGrant'
  >,
) {
  return {
    async into(view: RequestRuntimeView, entityId: string) {
      const bound = boundOf(view, entityId);
      if (!bound) return null;
      const target = await storageOf(pool, view);
      const party = target.relations.find(
        (r) => r.relationId === bound.item.counterpartyRelationId,
      );
      return party
        ? {
            entityId,
            direction: bound.item.direction,
            partyEntityId: party.targetEntityId,
            hasDue: bound.dueDateFieldId !== undefined,
            operationIds: [createOf(entityId), bound.operationId],
          }
        : null;
    },

    async read(view: RequestRuntimeView, company: string, entityId: string) {
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{
            read: null | {
              start: string | null;
              day: string | null;
              open: boolean;
              bills: {
                recordId: string;
                number: string;
                date: string;
                currency: string;
                amount: string;
              }[];
            };
          }>('SELECT platform.opening_bills_read($1,$2,$3,$4,$5) AS read', [
            view.release.releaseId,
            view.pointer.fence,
            getOf(entityId),
            company,
            entityId,
          ]),
      );
      const found = rows[0]!.read;
      if (!found) return 'withheld' as const;
      // Whose bill it is stands on the record; its name is the page's own read.
      const target = await storageOf(pool, view);
      const table = target.entities.find((e) => e.entityId === entityId);
      const party = target.relations.find(
        (r) =>
          r.relationId === boundOf(view, entityId)?.item.counterpartyRelationId,
      );
      if (!found.bills.length || !table || !party)
        return {
          ...found,
          bills: found.bills.map((b) => ({ ...b, partyId: null })),
        };
      const parties = await moduleRead(pool, view, (client) =>
        client.query<{ id: string; party: string | null }>(
          `SELECT record_id::text AS id, "${party.relationColumn.physicalName}"::text AS party
             FROM north_star_module."${table.physicalTableName}"
            WHERE tenant_id = north_star_internal.trusted_tenant_id()
              AND environment_id = north_star_internal.trusted_environment_id()
              AND record_id = ANY($1::uuid[])`,
          [found.bills.map((b) => b.recordId)],
        ),
      );
      const of = new Map(parties.rows.map((r) => [r.id, r.party]));
      return {
        ...found,
        bills: found.bills.map((b) => ({
          ...b,
          partyId: of.get(b.recordId) ?? null,
        })),
      };
    },

    made(_view: RequestRuntimeView, key: string, bills: number) {
      return Promise.resolve(
        Array.from({ length: bills }, (_, at) => recordOf(key, at)),
      );
    },

    async confirmations(
      view: RequestRuntimeView,
      entityId: string,
      key: string,
      bills: readonly Bill[],
    ) {
      const { operationId } = boundOf(view, entityId)!;
      const grants: string[] = [];
      for (const [at, bill] of bills.entries())
        grants.push(
          await mediation.renderConfirmationGrant(
            view as never,
            mediation.issueOrdinaryGrant(
              view as never,
              operationId,
              carryInput(key, at, bill),
            ),
          ),
        );
      return grants;
    },

    async enter(
      view: RequestRuntimeView,
      company: string,
      entityId: string,
      key: string,
      bills: readonly (Bill & { readonly grant: string })[],
    ): Promise<readonly Result[]> {
      const bound = boundOf(view, entityId)!;
      const { item } = bound;
      const target = await storageOf(pool, view);
      const name = fieldOf(entityId, 'name');
      const named = target.entities
        .find((e) => e.entityId === entityId)
        ?.columns.some((c) => c.canonicalFieldId === name);
      const context = trustedContextForRequestRuntimeView(view);
      const results: Result[] = [];
      for (const [at, bill] of bills.entries()) {
        const recordId = recordOf(key, at);
        const step = (
          part: string,
          operationId: string,
          input: Parameters<typeof mediation.issueOrdinaryGrant>[2],
          confirmationGrant: string | null,
        ) =>
          withConfirmedStepRequest(
            view,
            openedRecordKey(key, `opening-bill-${String(at)}-${part}-request`),
            async (child) => {
              const done = await operations.invoke(
                child as never,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input,
                  idempotencyKey: openedRecordKey(
                    key,
                    `opening-bill-${String(at)}-${part}`,
                  ),
                  confirmationGrant,
                },
                mediation.issueInvocation(child as never, 'UI', company),
              );
              if (done.outcome !== 'succeeded')
                throw Object.assign(new Error('openItemCarryIn.notEntered'), {
                  code: 'SEMANTIC_OPERATION_INPUT_INVALID',
                });
            },
          );
        try {
          await commitConfirmedSteps(
            pool,
            context,
            openedRecordKey(key, `opening-bill-${String(at)}-attempt`),
            async () => {
              await step(
                'create',
                createOf(entityId),
                {
                  recordId,
                  legalEntityId: company,
                  values: {
                    ...(named && { [name]: bill.number }),
                    [item.currencyFieldId]: bill.currency,
                    [bound.documentDateFieldId]: bill.date,
                    ...(bound.dueDateFieldId &&
                      bill.due && { [bound.dueDateFieldId]: bill.due }),
                    ...(item.amountFieldId && {
                      [item.amountFieldId]: bill.amount,
                    }),
                  },
                  relations: { [item.counterpartyRelationId]: bill.partyId },
                },
                null,
              );
              await step(
                'carry',
                bound.operationId,
                carryInput(key, at, bill),
                bill.grant,
              );
            },
          );
          results.push({ status: 'entered', recordId });
        } catch (error) {
          // One that failed says nothing of the next: each stands alone.
          results.push({ status: 'refused', error });
        }
      }
      return results;
    },
  };
}
