/**
 * LEDGER-ENTRIES-1 (ADR-0093 section 6, R4): the locks of ALL journal entries
 * one transaction is going to write, taken before its first one. After that the
 * entry writer accepts more than one entry, but only entries whose rows are in
 * this plan: it reads that from what the database stored, not from here
 * (`north_star_internal.ledger_entry_planned`).
 *
 * `planJournalEntries` is the one way in, for any operation that writes a slip
 * at its cost and an invoice in one transaction at READ COMMITTED. In this
 * order the caller
 *  1. takes the stock identity keys of what it takes;
 *  2. locks the open draft it adds to, before any other row, as Bill and Issue
 *     by hand do (`lockDrafts`), which names the source record of EVERY line
 *     already on that draft: Issue takes each of them again;
 *  3. locks its records, those sources, and what a new record of it names;
 *  4. reads its lines again;
 *  5. plans; and
 *  6. posts through the calls that post one of the two alone.
 * After the plan no stock item, period, number series or books row is left to
 * wait for, and no row of a record but one: a stale line that the list takes
 * off the open draft. Who edits that very line holds it and then wants the
 * draft (ADR-0094 point 9), so the database ends one of the two; nothing is
 * written and the person tries again, as beside Bill by hand. What is left
 * besides are keys: the one every stock movement of the environment takes
 * (0020), whose holder has its own rows already, and the one of each source
 * line billed whole (0262). Issue by hand takes that one for a line billed by
 * what was taken, and for one that stood on two bills before 0275; beside it
 * too the database ends one of the two. A list of steps does all this in `#lockStepList`, with
 * `listEntries` and `namedRecords`, which know lists.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  billsItsArrival,
  issuePlanned,
  postsItsRecord,
  type CompiledLinkedStep,
} from '../../canonical-model/src/linked-step.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { draftedRows } from './docgen-open-drafts.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { postingRuleWriteOf } from './posting-rule-step.js';
import {
  generationsOf,
  lockConflict,
  sharedDraftOf,
  type ListedStep,
  type Scope,
  type StepLockRecord,
} from './step-locks.js';
import { holdsStockIdentities } from './stock-serializer.js';

/** What one transaction may write into the journal. */
export interface PlannedEntries {
  /** Its slips at cost: an entry each, where the company keeps
   * its stock in the books. */
  readonly slips: number;
  /** The number series of each invoice it issues into the books. */
  readonly series: readonly string[];
}

/**
 * What a list may write into the journal, or null when it needs no plan: it
 * writes one entry at most, or one that never stands beside another. Such a
 * list does as it did: the first entry is written, a second one is refused.
 */
export function listEntries(
  view: RequestRuntimeView,
  action: {
    readonly entity: { readonly targetId: string };
    readonly transitionId?: string;
  },
  steps: readonly { readonly compiled: CompiledLinkedStep }[],
): PlannedEntries | null {
  // The action's own posting rule writes its entry before the steps.
  const own = postingRuleWriteOf(
    view.projections.query.payload,
    action.entity.targetId,
    action.transitionId ?? null,
  );
  if (own === 'post' || own === 'reverse') return null;
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  let slips = 0;
  const series: string[] = [];
  for (const { compiled } of steps) {
    if (!postsItsRecord(compiled)) continue;
    const operation = catalog.find(
      ({ operationId }) => operationId === compiled.operationId,
    );
    const binding =
      operation && 'openItem' in operation ? operation.openItem : undefined;
    if (isOpenItemIssue(binding)) {
      if (!binding.item.posting) continue;
      // BILL-FIRST-1: a supplier's bill beside the arrival it clears, which
      // this list makes; the database reads which one it is (0407).
      if (
        !issuePlanned(
          binding.item,
          billsItsArrival(
            steps.map((step) => step.compiled),
            compiled,
          ),
        )
      )
        return null;
      series.push(binding.item.number.sequenceId);
    } else if (
      operation &&
      'documentPosting' in operation &&
      operation.documentPosting &&
      'costing' in operation.documentPosting &&
      operation.documentPosting.costing !== 'quantityOnly'
    )
      slips += 1;
  }
  return slips + series.length > 1 ? { slips, series } : null;
}

/**
 * Takes the locks, waiting at most four seconds for each (55P03: somebody else
 * is posting, so the person tries again). Where fewer than two entries would be
 * written it takes the number series and nothing else. A second company is refused.
 */
export async function planJournalEntries(
  client: PoolClient,
  releaseId: string,
  entries: PlannedEntries & {
    readonly companyId: string;
    /** Every item those slips take, or a record made in it names. */
    readonly items: readonly string[];
  },
): Promise<void> {
  await client.query('SELECT platform.ledger_plan_entries($1,$2,$3,$4,$5,$6)', [
    releaseId,
    entries.companyId,
    entries.slips,
    [...new Set(entries.items)],
    entries.series.length,
    [...new Set(entries.series)],
  ]);
}

/**
 * LEDGER-ENTRIES-2: the one way in to undo several journal entries in one
 * transaction: a customer's issued invoice is voided AND a slip at cost is put
 * back whole, both posted on the day of the press, or neither. It gives no right
 * and undoes nothing. In this order, all inside one `commitConfirmedSteps`
 * (`mirror-undo-world.ts` does exactly this and can be copied), the caller
 *  1. takes the stock identity keys of what the slip took, and of the part a
 *     merged one leads to (`acquireStockIdentityLocks`);
 *  2. takes the customer's key (`counterpartyLockText`);
 *  3. locks its records in one order (`lockStepRecords`): the pressed record,
 *     the invoice, the slip, its put-back, the record the slip was for; and
 *     the place of the goods, which is only named;
 *  4. calls this, once, before the first entry; and
 *  5. calls the ordinary operations, each with its own review and yes: Void of
 *     the invoice, then the put-back, whose time is the moment of the press.
 * What it forgot of 1 to 3 is asked for here and never waited for: "try again"
 * when somebody has it. With fewer than two entries to undo (an invoice issued
 * at zero, a slip still held, one of the two undone already) there is no pair:
 * nothing is checked or held here, and each undo does what its own button does.
 * So where the account of the cost is not active the invoice is voided and the
 * put-back is held. A caller that forgot this door is refused by the old guard,
 * inside the put-back as INVENTORY_POSTING_STORAGE_REJECTED. `slips` are stock transactions, not records:
 * `transaction_id` of the slip's `platform.inventory_movement_facts`, by
 * `source_record_id`. After the call the transaction writes the undos it named
 * and no other entry. A list of steps does not get here: it has no step that
 * voids or puts back. Who needs that widens the steps, never the kernel.
 */
export async function planJournalMirrors(
  client: PoolClient,
  scope: Scope,
  releaseId: string,
  undo: {
    readonly companyId: string;
    readonly invoices: readonly string[];
    readonly slips: readonly string[];
  },
): Promise<void> {
  const { rows } = await client.query<{ item: string; place: string }>(
    'SELECT item_id::text AS item, location_id::text AS place FROM platform.ledger_plan_mirrors($1,$2,$3,$4)',
    [
      releaseId,
      undo.companyId,
      [...new Set(undo.invoices)],
      [...new Set(undo.slips)],
    ],
  );
  const held = await holdsStockIdentities(
    client,
    rows.map(({ item, place }) => ({
      tenantId: scope.tenantId,
      environmentId: scope.environmentId,
      legalEntityId: undo.companyId,
      itemId: item,
      locationId: place,
    })),
  );
  if (!held)
    throw Object.assign(new Error('ledger.planBusy'), { code: '55P03' });
}

/**
 * The sentence for what the plan of an undo refuses, at the door or at commit;
 * null for anything else, which the two operations say in their own words.
 */
export function mirrorRefusalSentence(error: unknown): string | null {
  const text = error instanceof Error ? error.message : '';
  const [, key, detail] = /^ledger\.([A-Za-z]+)(?:: (.+))?$/u.exec(text) ?? [];
  const nothing = 'Nothing was undone.';
  if (lockConflict(error))
    return `${nothing} Somebody else is working on the same records; try again.`;
  switch (key) {
    case 'closedBooks':
      return `${nothing} The books are closed through ${detail}, and both entries of an undo are dated today. Ask your bookkeeper to open the period, then try again.`;
    case 'mirrorAccountInactive':
      return `${nothing} The cost of the goods cannot be posted back: account ${detail} is not active. Ask your bookkeeper to make it active, then try again.`;
    case 'mirrorDay':
      return `${nothing} The invoice and the goods must be taken back on the same day, today. Set the date of the goods coming back to now, then try again.`;
    case 'planMirrorMissing':
      return `${nothing} The invoice and the goods are taken back together, and one of the two was not posted.`;
    case 'planOneCompany':
      return `${nothing} The invoice and the goods belong to different companies. Undo each in its own company.`;
    default:
      return null;
  }
}

/**
 * The records that what a list makes will name: a bill its customer, a raised
 * record each link of it and of its lines. The engines take them FOR SHARE
 * when they write, which is after the plan, so the list takes them before it.
 * It takes every link of the record a step works from, and of its lines: what
 * is copied is one of those. Under the module role.
 */
export async function namedRecords(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  scope: Scope,
  steps: readonly ListedStep[],
): Promise<readonly StepLockRecord[]> {
  const named = new Map<string, StepLockRecord>();
  const read = async (entityId: string, column: string, id: string) => {
    const entity = storage.entities.find((one) => one.entityId === entityId);
    const links = storage.relations.filter(
      ({ sourceEntityId }) => sourceEntityId === entityId,
    );
    if (!entity || !links.length) return;
    const { rows } = await client.query<{ names: (string | null)[] }>(
      `SELECT ARRAY[${links.map(({ relationColumn }) => `${identifier(relationColumn.physicalName)}::text`).join(',')}] AS names
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${identifier(column)}=$3 AND archived_at IS NULL`,
      [scope.tenantId, scope.environmentId, id],
    );
    for (const { names } of rows)
      for (const [at, recordId] of names.entries())
        if (recordId)
          named.set(`${links[at]!.targetEntityId} ${recordId}`, {
            entityId: links[at]!.targetEntityId,
            recordId,
          });
  };
  for (const { compiled, reviewed } of steps) {
    const source = generationsOf(view).find(
      ({ operationId }) => operationId === compiled.operationId,
    )?.sourceEntityId;
    if (!source) continue;
    await read(source, 'record_id', reviewed.targetRecordId);
    for (const line of storage.relations)
      if (
        line.ownership === 'parentScopedChild' &&
        line.targetEntityId === source
      )
        await read(
          line.sourceEntityId,
          line.relationColumn.physicalName,
          reviewed.targetRecordId,
        );
  }
  return [...named.values()];
}

/**
 * The open drafts that lines of these records stand on: where a list's Bill
 * puts its new lines, or takes stale ones off. Locked before every other row,
 * as Bill and Issue by hand lock them before the sources of their lines.
 * Returns what `draftSources` names, for the caller's own row locks.
 */
export async function lockOpenDrafts(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  scope: Scope,
  company: string,
  steps: readonly ListedStep[],
  /** LOST-SAYS-1: those that charges of the list stand on (`lockStepCharges`). */
  charged: readonly StepLockRecord[] = [],
): Promise<readonly StepLockRecord[]> {
  const drafts = new Map<string, string[]>();
  for (const { entityId, recordId } of charged)
    drafts.set(entityId, [...(drafts.get(entityId) ?? []), recordId]);
  for (const { compiled, reviewed } of steps) {
    const generation = generationsOf(view).find(
      ({ operationId }) => operationId === compiled.operationId,
    );
    if (generation?.target.kind !== 'bill') continue;
    const type = generation.target.documentEntityId;
    const rows = await draftedRows(client, {
      company,
      entityId: generation.sourceEntityId,
      recordId: reviewed.targetRecordId,
    });
    drafts.set(type, [
      ...(drafts.get(type) ?? []),
      ...rows.map(({ item_id }) => item_id),
      // SECTIONS-ONE-BILL-1: and the one its shares may join.
      ...(await sharedDraftOf(
        client,
        storage,
        view,
        scope,
        company,
        generation,
        reviewed.targetRecordId,
      )),
    ]);
  }
  const sources: StepLockRecord[] = [];
  for (const [type, ids] of [...drafts].sort(([a], [b]) => (a < b ? -1 : 1)))
    sources.push(
      ...(await lockDrafts(client, storage, scope, type, [...new Set(ids)])),
    );
  return sources;
}

/** Locks these drafts of one type, and names every record Issue will take FOR
 * SHARE again: the source of each line on them, and what a line is held by. */
export async function lockDrafts(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  scope: Scope,
  entityId: string,
  recordIds: readonly string[],
): Promise<readonly StepLockRecord[]> {
  const entity = storage.entities.find((one) => one.entityId === entityId);
  if (!entity || !recordIds.length) return [];
  await withModuleRuntimeRole(client, () =>
    client.query(
      `SELECT 1 FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=ANY($3::uuid[])
        ORDER BY record_id FOR NO KEY UPDATE`,
      [scope.tenantId, scope.environmentId, recordIds],
    ),
  );
  const { rows } = await client.query<StepLockRecord>(
    `SELECT DISTINCT named->>'entityId' AS "entityId", named->>'recordId' AS "recordId"
       FROM unnest($1::uuid[]) draft(id) CROSS JOIN LATERAL (
         SELECT jsonb_array_elements(sources) AS named FROM platform.open_item_supplied_of(draft.id)
         UNION ALL SELECT jsonb_array_elements(header_fence) FROM platform.open_item_supplied_fences(draft.id)
         UNION ALL SELECT hold FROM platform.open_item_supplied_fences(draft.id) WHERE hold IS NOT NULL) of
      ORDER BY 1,2`,
    [recordIds],
  );
  return rows.filter((row) =>
    storage.entities.some((one) => one.entityId === row.entityId),
  );
}
