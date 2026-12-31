/**
 * GOING-OUT-1: what the company asked before its record goes, asked again at
 * the moment something of it goes out: its booking is handed over, or its lines
 * are taken from stock. In the transaction that writes that, so a payment that
 * was taken back between the action and this press stops it.
 *
 * The rule is the condition of the record's own action (`atOut`). It is not
 * asked while the record stands where the action that lets one go brought it.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { CompiledMoveCondition } from '../../canonical-model/src/move-condition.js';
import {
  registeredSemanticQueryFromPinnedView,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  amountReads,
  amountToldOf,
} from '../../canonical-model/src/paid-amount.js';
import { billsPaidAnswer, type CompiledBillsPaid } from './bills-paid-fact.js';
import { columnOf, entityOf, HERE, nameColumnOf } from './billed-stands.js';
import { recordTable } from './record-table.js';
import {
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
} from './line-stock-guard.js';
import {
  totalsOf,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { rulesAsked } from './asked-when-read.js';

interface OutRule {
  readonly stateFieldId: string;
  readonly condition: CompiledBillsPaid;
}
const known = new WeakMap<object, ReadonlyMap<string, readonly OutRule[]>>();
/** What is asked when something of a record of this type goes out. */
function outRules(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
): readonly OutRule[] {
  const catalog = view.projections.operation.payload as object;
  let rules = known.get(catalog);
  if (!rules) {
    const found = new Map<string, Map<string, OutRule>>();
    for (const { lifecycle, effect } of parsePinnedOperationCatalog(catalog)) {
      if (lifecycle !== 'active' || effect.kind !== 'transitionStateEffect')
        continue;
      for (const condition of (effect.conditions ??
        []) as readonly CompiledMoveCondition[])
        if (condition.kind === 'billsPaid' && condition.atOut) {
          const of = found.get(effect.entity.targetId) ?? new Map();
          // Every action into the stage carries the same rule: asked once.
          of.set(JSON.stringify(condition), {
            stateFieldId: effect.stateFieldId,
            condition,
          });
          found.set(effect.entity.targetId, of);
        }
    }
    rules = new Map([...found].map(([id, of]) => [id, [...of.values()]]));
    known.set(catalog, rules);
  }
  return rules.get(entityId) ?? [];
}

export interface GoesOut {
  readonly entityId: string;
  readonly recordId: string;
}
/** Why nothing of this record may go out now, in the words this person may
 * read; or null. `hold`: until the end of the caller's transaction. */
export type AskGoingOut = (
  client: PoolClient,
  record: GoesOut,
  hold: boolean,
) => Promise<string | null>;

/**
 * The question for one press, or undefined where the company asks nothing.
 * What the person may read is decided here, before any transaction is open.
 */
export async function goingOut(
  /** Which of these gets show the person every record, in that company. */
  mayRead: (queryIds: readonly string[]) => Promise<ReadonlySet<string>>,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string | null,
  entityId: string,
): Promise<AskGoingOut | undefined> {
  const rules = outRules(view, entityId);
  if (!rules.length || company === null) return undefined;
  const readable = await mayRead([
    ...new Set(
      rules.flatMap(({ condition }) => [
        ...condition.billReadQueryIds,
        ...condition.heldReadQueryIds,
        ...amountReads(condition),
      ]),
    ),
  ]);
  return (client, record, hold) =>
    withModuleRuntimeRole(client, () =>
      askRules(client, view, storage, company, rules, readable, record, hold),
    );
}

/** The same by the query gateway, for a press that has one. */
export const readableHere =
  (
    queries: Pick<
      SemanticQueryGateway,
      'previewEligibility' | 'previewOwnRecordsOnly' | 'previewWithheldFields'
    >,
    view: RequestRuntimeView,
    company: string | null,
  ) =>
  async (queryIds: readonly string[]): Promise<ReadonlySet<string>> => {
    const readable = new Set<string>();
    for (const queryId of queryIds) {
      const amount = amountToldOf(queryId);
      if (amount) {
        const kept = await queries
          .previewWithheldFields(
            view,
            amount.readQueryId,
            company ? [company] : [],
          )
          .catch(() => null);
        if (kept && !amount.fieldIds.some((one) => kept.has(one)))
          readable.add(queryId);
      } else if (
        registeredSemanticQueryFromPinnedView(view, queryId) &&
        (await queries
          .previewEligibility(view, queryId, company)
          .catch(() => 'ineligible' as const)) === 'eligible' &&
        // OWN-NAMES-1: figures of all bills are told to who may see them all.
        !(await queries
          .previewOwnRecordsOnly(view, queryId, company ? [company] : [])
          .catch(() => true))
      )
        readable.add(queryId);
    }
    return readable;
  };

async function askRules(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  rules: readonly OutRule[],
  readable: ReadonlySet<string>,
  { entityId, recordId }: GoesOut,
  hold: boolean,
): Promise<string | null> {
  const entity = entityOf(storage, entityId);
  const name = nameColumnOf(entity);
  for (const { stateFieldId, condition } of rules) {
    // The stage it stands in decides, so it stays there until this is written.
    const { rows } = await client.query<{
      state: string | null;
      name: string | null;
    }>(
      `SELECT ${columnOf(storage, entity, stateFieldId)}::text AS state,
              ${name ? `${name}::text` : 'NULL::text'} AS name
         FROM ${recordTable(entity)}
        WHERE ${HERE} AND record_id = $1 AND legal_entity_id = $2
        ${hold ? 'FOR SHARE' : ''}`,
      [recordId, company],
    );
    const [row] = rows;
    if (!row) return null;
    if (row.state && condition.atOut!.letThroughStateIds.includes(row.state))
      continue;
    // OUTSIDE-1-A1: what the action asks only of some records, this does too.
    const { asked } = await rulesAsked(
      client,
      storage,
      {
        entityId,
        company,
        releaseId: view.release.releaseId,
        ...(hold && { holds: true as const }),
      },
      recordId,
      [condition],
      totalsOf(client, storage, view, entityId, company),
    );
    if (!asked.length) continue;
    const answer = await billsPaidAnswer(
      {
        client,
        storage: storage as never,
        condition,
        given: {
          view,
          releaseId: view.release.releaseId,
          principalId: view.principalId,
          entityId,
          recordId,
          company,
          subject: row.name?.trim() || 'This record',
        },
        names: {
          type: () => 'record',
          title: () => Promise.resolve(null),
          state: () => '',
          mayRead: (queryId) => readable.has(queryId),
          // `readable` holds only reads that show the person every record.
          told: () => Promise.resolve(() => ({ title: null })),
          isTheirs: () => Promise.resolve(true),
          onlyTheirs: () => false,
        },
      },
      false,
      hold,
    );
    if (answer?.over) return answer.fact.sentence;
  }
  return null;
}

/** The type of record whose lines this operation takes from stock. */
export const slipHostType = (
  view: Pick<RequestRuntimeView, 'projections'>,
  issueOperationId: string,
): string | undefined =>
  frozenLineStockBindings(view.projections.operation.payload).find(
    ({ binding }) => binding.slip.issueOperation === issueOperationId,
  )?.binding.host.entity;

/** The record whose lines a slip takes. */
export async function slipHost(
  client: PoolClient,
  view: Pick<RequestRuntimeView, 'projections'>,
  storage: StorageTargetPayloadV1,
  issueOperationId: string,
  slipId: string,
  company: string,
): Promise<GoesOut | null> {
  const catalog = view.projections.operation.payload;
  const found = frozenLineStockBindings(catalog).find(
    ({ binding }) => binding.slip.issueOperation === issueOperationId,
  );
  if (!found) return null;
  const { operationId, binding } = found;
  const at = new LineStockStorage(storage);
  const slip = at.entity(
    lineStockMachines(catalog, operationId, binding).slip.entityId,
  );
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ host: string | null }>(
      `SELECT ${at.relation(slip, binding.slip.host)}::text AS host FROM ${at.table(slip)}
        WHERE ${at.id(slip)} = $1 AND ${at.company(slip)} = $2::uuid`,
      [slipId, company],
    ),
  );
  const host = rows[0]?.host;
  return host ? { entityId: binding.host.entity, recordId: host } : null;
}
