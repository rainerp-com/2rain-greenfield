/**
 * STAGE-BILLS-1: the facts behind a bill button's rules (`bill-rules.ts`): what
 * the agreed total of a record covers, whether what a line waits for has
 * happened, and which part of a deposit belongs to a line. Asked by every bill
 * button, by Issue and by "Ready to bill", so all of them say the same. Reads
 * only, in the transaction of whoever asks, under the module role.
 */
import {
  agreedOptions,
  BILL_RULE_WORDS,
  depositParts,
  type BillWait,
  type DepositLine,
} from '../../canonical-model/src/bill-rules.js';
import { listOr } from '../../canonical-model/src/bill-stages.js';
import type {
  DocumentGenerationBillTarget,
  DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation-schema.js';
import {
  billButtonsOf,
  stageFieldOf,
} from '../../runtime/src/bill-stages.js';
import {
  agreedPriceOf,
  billedLines,
  columnOf,
  entityOf,
  HERE,
  type StandsScope,
} from './billed-stands.js';
import { invoiceTypesOf } from './docgen-open-drafts.js';
import { liveStagesIn } from './first-stage.js';
import { fulfillmentTable } from './fulfillment.js';
import { typeLabel } from './pick-list-read.js';
import { stateLabel } from './press-steps.js';
import { asRuntime } from './record-facts.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
/** The agreed total of a record that is marked as one, not billed in shares. */
export type AgreedTotal = NonNullable<Awaited<ReturnType<typeof agreedPriceOf>>>;

/** Null for a record of a type without such a mark, without a read. */
export async function agreedTotalOf(
  scope: StandsScope,
  record: RecordKey,
): Promise<AgreedTotal | null> {
  if (
    !billButtonsOf(scope.view, record.entityId).some(
      ({ rules }) => agreedOptions(rules).length,
    )
  )
    return null;
  const found = await agreedPriceOf(scope, record, null, true);
  return found?.total ? found : null;
}

/** The lines of a record that stand beside its agreed total: the total itself
 * and the extras, of every button that marks them. */
async function besideTotal(
  { client, storage, view }: StandsScope,
  record: RecordKey,
): Promise<ReadonlySet<string>> {
  const beside = new Set<string>();
  for (const { rules, target } of billButtonsOf(view, record.entityId)) {
    const options = [
      ...(rules?.marks?.agreed ?? []),
      ...(rules?.marks?.extra ?? []),
    ];
    if (!options.length || target.kind !== 'bill' || target.lines.kind === 'time')
      continue;
    const { relationId } = target.lines;
    const lines = entityOf(
      storage,
      storage.relations.find((r) => r.relationId === relationId)!.sourceEntityId,
    );
    const { rows } = await client.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${fulfillmentTable(lines)}
        WHERE ${HERE} AND ${columnOf(storage, lines, relationId)} = $1
          AND ${columnOf(storage, lines, rules!.marks!.fieldId)}::text = ANY($2::text[])`,
      [record.recordId, options],
    );
    for (const { id } of rows) beside.add(id);
  }
  return beside;
}

/** Whether these billed records (a line, or the record itself) are work that
 * the agreed total covers. */
export async function coveredSources(
  scope: StandsScope,
  record: RecordKey,
  sources: readonly string[],
): Promise<ReadonlySet<string>> {
  const beside = await besideTotal(scope, record);
  return new Set(sources.filter((id) => !beside.has(id)));
}

/** The numbers of the issued bills that charge for work the total covers;
 * empty when none stands. */
export async function billedBeforeTotal(
  scope: StandsScope,
  record: RecordKey,
): Promise<readonly { readonly itemId: string; readonly number: string }[]> {
  const { client, storage, view } = scope;
  const standing = (
    await billedLines(scope, [
      { entityId: record.entityId, ids: [record.recordId] },
    ])
  ).filter((line) => line.stands);
  if (!standing.length) return [];
  const { rows } = await asRuntime(client, () =>
    client.query<{ line_id: string; source: string | null }>(
      `SELECT line_id::text, sources#>>'{0,recordId}' AS source
         FROM platform.open_item_supplied_state($1::uuid[])`,
      [standing.map(({ lineId }) => lineId)],
    ),
  );
  const covered = await coveredSources(
    scope,
    record,
    rows.flatMap(({ source }) => (source ? [source] : [])),
  );
  const source = new Map(rows.map((row) => [row.line_id, row.source]));
  const bills = new Map<string, string | null>();
  for (const { lineId, itemId, typeId } of standing)
    if (covered.has(source.get(lineId) ?? '')) bills.set(itemId, typeId);
  const found: { itemId: string; number: string }[] = [];
  for (const [itemId, typeId] of bills) {
    const item = invoiceTypesOf(view.projections.operation.payload, '').find(
      (one) => one.item.entityId === typeId,
    )?.item;
    const type = item && entityOf(storage, item.entityId);
    const number = item
      ? (
          await client.query<{ number: string | null }>(
            `SELECT ${columnOf(storage, type!, item.numberFieldId)}::text AS number
               FROM ${fulfillmentTable(type!)} WHERE ${HERE} AND record_id = $1`,
            [itemId],
          )
        ).rows[0]?.number
      : null;
    found.push({ itemId, number: number ?? 'another bill' });
  }
  return found;
}

/** Why a line still waits, in the words that follow "it is billed once", or
 * null when it does not. */
export async function stillWaits(
  { client, storage, view }: StandsScope,
  record: RecordKey,
  line: RecordKey,
  until: BillWait,
  /** The whole surface, for its labels. */
  labels: RequestRuntimeView,
): Promise<string | null> {
  if (until.kind === 'back') {
    const owners = [record.recordId];
    for (const link of storage.relations)
      if (
        link.targetEntityId === record.entityId &&
        link.relationId.endsWith('_parent')
      ) {
        const { rows } = await client.query<{ id: string }>(
          `SELECT record_id::text AS id FROM ${fulfillmentTable(entityOf(storage, link.sourceEntityId))}
            WHERE ${HERE} AND ${columnOf(storage, entityOf(storage, link.sourceEntityId), link.relationId)} = $1`,
          [record.recordId],
        );
        owners.push(...rows.map(({ id }) => id));
      }
    const { rows } = await asRuntime(client, () =>
      client.query<{ back: boolean }>(
        'SELECT platform.bookings_all_back($1::uuid[]) AS back',
        [owners],
      ),
    );
    return rows[0]?.back ? null : BILL_RULE_WORDS.back;
  }
  const link = storage.relations.find((r) => r.relationId === until.relationId)!;
  const from = [record, line].find((one) => one.entityId === link.sourceEntityId);
  // A link of the record or of the line leads to one; otherwise all that name
  // this record count, and there has to be one.
  const otherId = from ? link.targetEntityId : link.sourceEntityId;
  const other = entityOf(storage, otherId);
  const stage = stageFieldOf(view, otherId);
  const { rows } = stage
    ? await client.query<{ state: string | null }>(
        from
          ? `SELECT o.${columnOf(storage, other, stage)}::text AS state
               FROM ${fulfillmentTable(other)} o
              WHERE o.tenant_id = north_star_internal.trusted_tenant_id()
                AND o.environment_id = north_star_internal.trusted_environment_id()
                AND o.record_id = (SELECT ${columnOf(storage, entityOf(storage, from.entityId), link.relationId)}
                       FROM ${fulfillmentTable(entityOf(storage, from.entityId))} WHERE ${HERE} AND record_id = $1)`
          : `SELECT ${columnOf(storage, other, stage)}::text AS state FROM ${fulfillmentTable(other)}
              WHERE ${HERE} AND ${columnOf(storage, other, link.relationId)} = $1 AND archived_at IS NULL`,
        [from?.recordId ?? record.recordId],
      )
    : { rows: [] };
  return rows.length &&
    rows.every(({ state }) => state !== null && until.stateIds.includes(state))
    ? null
    : BILL_RULE_WORDS.linked(
        typeLabel(labels, otherId),
        listOr(until.stateIds.map((id) => stateLabel(labels, id))),
      );
}

/**
 * By line: which part of the deposit belongs to it, over all lines that share
 * it: those of this record, or of every live record of the type that belongs to
 * the same one. A part that a bill of the line was made with stays. `ownDrafts`
 * are drafted again by the press that asks. Null when the deposit does not fit.
 */
export async function followingDeposit(
  scope: StandsScope,
  record: RecordKey,
  button: Pick<DocumentGenerationDeclaration, 'rules'>,
  bill: DocumentGenerationBillTarget,
  ownDrafts: ReadonlySet<string>,
): Promise<ReadonlyMap<string, bigint> | null> {
  const { client, storage, view, company } = scope;
  const deposit = button.rules?.deposit;
  if (!deposit || bill.lines.kind !== 'relation') return new Map();
  const { relationId, amountFieldId } = bill.lines;
  const source = entityOf(storage, record.entityId);
  const parent = deposit.relationId;
  const holder = parent
    ? entityOf(
        storage,
        storage.relations.find((r) => r.relationId === parent)!.targetEntityId,
      )
    : source;
  const above = parent
    ? (
        await client.query<{ id: string | null }>(
          `SELECT ${columnOf(storage, source, parent)}::text AS id FROM ${fulfillmentTable(source)}
            WHERE ${HERE} AND record_id = $1`,
          [record.recordId],
        )
      ).rows[0]?.id
    : record.recordId;
  if (!above) return new Map();
  const agreed = minor(
    (
      await client.query<{ amount: string | null }>(
        `SELECT ${columnOf(storage, holder, deposit.fieldId)}::text AS amount FROM ${fulfillmentTable(holder)}
          WHERE ${HERE} AND record_id = $1`,
        [above],
      )
    ).rows[0]?.amount,
  );
  const stage = stageFieldOf(view, record.entityId);
  // One that was called off takes no part of it.
  const live = stage ? liveStagesIn(view, storage, record.entityId) : null;
  const lines = entityOf(
    storage,
    storage.relations.find((r) => r.relationId === relationId)!.sourceEntityId,
  );
  const { rows } = await client.query<{ id: string; amount: string | null }>(
    `SELECT l.record_id::text AS id, l.${columnOf(storage, lines, amountFieldId)}::text AS amount
       FROM ${fulfillmentTable(lines)} l
       JOIN ${fulfillmentTable(source)} r
         ON (r.tenant_id, r.environment_id, r.record_id)
          = (l.tenant_id, l.environment_id, l.${columnOf(storage, lines, relationId)})
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND l.archived_at IS NULL AND r.archived_at IS NULL
        AND ${parent ? `r.${columnOf(storage, source, parent)}` : 'r.record_id'} = $1
        ${live ? `AND (r.record_id = $2 OR r.${columnOf(storage, source, stage!)}::text = ANY($3::text[]))` : ''}
      ORDER BY l.record_id`,
    live ? [above, record.recordId, live] : [above],
  );
  const shares = await asRuntime(client, () =>
    client.query<{ line: string; of: string; agreed: string | null }>(
      `SELECT line_id::text AS line, share_line_id::text AS of, share_deposit_agreed_minor::text AS agreed
         FROM platform.open_item_shares_of($1,$2::uuid[])`,
      [company, rows.map(({ id }) => id)],
    ),
  );
  const fixed = new Map<string, bigint>();
  for (const share of shares.rows)
    if (!ownDrafts.has(share.line))
      fixed.set(share.of, BigInt(share.agreed ?? '0'));
  return depositParts(
    agreed,
    rows.map(
      ({ id, amount }): DepositLine => ({
        id,
        agreedMinor: minor(amount),
        fixedMinor: fixed.get(id) ?? null,
      }),
    ),
  );
}

const minor = (value: string | null | undefined): bigint => {
  const match = /^(-?)(\d+)(?:\.(\d{1,2})0*)?$/u.exec(value?.trim() ?? '');
  if (!match) return 0n;
  const units = BigInt(match[2]!) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'));
  return match[1] ? -units : units;
};
