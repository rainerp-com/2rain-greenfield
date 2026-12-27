/**
 * CREDIT-LIMIT-2 (design read, D1): a record that counts as agreed work is
 * asked again when it is written so that it counts for more, or for another
 * customer: an edit, a line that is added, raised or brought back, a price that
 * is worked out, a step of another action, a button that adds lines. All of
 * them are prepared in one place (`prepareMutationOnClient`), and this is asked
 * there, of the row as it will be written, under the customer's one lock. A
 * write that lowers what counts is never asked. An action that leads into an
 * agreed stage and does not carry the rule (it was added later) is asked too.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { CompiledCreditLimit } from '../../canonical-model/src/credit-limit.js';
import {
  creditLimitRules,
  ownAmount,
  type OwnAmount,
  type RecordAfter,
} from './credit-exposure.js';

export interface CreditWrite {
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
  /** The values that will be written, by field. */
  readonly patch: Readonly<Record<string, unknown>>;
  /** What a new record links to. */
  readonly relations: Readonly<Record<string, string | null>>;
  /** The company it is written in. */
  readonly company: () => Promise<string | null>;
  readonly linkSet?:
    { readonly relationId: string; readonly target: string | null } | undefined;
  /** LINES-MOVE-1: a line that leaves one record for another. */
  readonly moved?: { readonly from: string; readonly to: string } | undefined;
  readonly move?:
    | {
        readonly from: string;
        readonly to: string;
        /** The action asks by its own condition. */
        readonly asks: boolean;
      }
    | undefined;
}
type Work = CompiledCreditLimit['works'][number];
type Asks = (
  rule: CompiledCreditLimit,
  entityId: string,
  recordId: string,
  after: RecordAfter,
) => Promise<void>;

const text = (value: unknown): string | null =>
  value === null || value === undefined || value === '' ? null : String(value);

export async function requireAgreedWithinLimit(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  catalog: unknown,
  write: CreditWrite,
  asks: Asks,
): Promise<void> {
  for (const rule of creditLimitRules(catalog))
    for (const work of rule.works) {
      const change =
        write.entityId === work.entityId
          ? recordChange(work, write)
          : write.entityId === work.amount.lineEntityId
            ? await lineChange(client, storage, work, write)
            : null;
      if (!change) continue;
      const { recordId, after, entering } = change;
      const company = await write.company();
      const read = (as: RecordAfter, id = recordId) =>
        ownAmount(client, storage, rule, work.entityId, { id, company }, as);
      // A line between two records that both count for one customer raises
      // nothing: the old one lets go of what the new one takes.
      if (write.moved) {
        const [left, there] = [
          await read({}, write.moved.from),
          await read({}),
        ];
        if (
          left.agreed &&
          left.customer === there.customer &&
          left.currency === there.currency
        )
          continue;
      }
      const now = await read({});
      // One that is brought back begins to count only where its stage does.
      const begins = entering === 'move' || (entering === 'back' && now.counts);
      if (!begins && !now.agreed) continue;
      if (begins || raises(now, await read(after)))
        await asks(rule, work.entityId, recordId, after);
    }
}

/** What one record counts for against a limit, by its own rule. */
export interface CountedWork {
  readonly rule: CompiledCreditLimit;
  readonly entityId: string;
  readonly amount: OwnAmount;
}
/** LINK-SET-LATER S3: what this record counts for as it is stored now. */
export async function countedWork(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  catalog: unknown,
  record: {
    readonly entityId: string;
    readonly recordId: string;
    readonly company: string | null;
  },
): Promise<readonly CountedWork[]> {
  const { entityId, recordId: id, company } = record;
  const found: CountedWork[] = [];
  for (const rule of creditLimitRules(catalog))
    for (const work of rule.works)
      if (work.entityId === entityId)
        found.push({
          rule,
          entityId,
          amount: await ownAmount(
            client,
            storage,
            rule,
            entityId,
            { id, company },
            {},
          ),
        });
  return found;
}
/**
 * LINK-SET-LATER S3: whatever link was changed, and all that followed it, is
 * written: the limit is asked once, of what stands, where the customer is
 * another one or the record counts for more than before. Never line by line on
 * the way there, and never of the old prices.
 */
export async function requireCountedWithinLimit(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  catalog: unknown,
  record: Parameters<typeof countedWork>[3],
  before: readonly CountedWork[],
  asks: Asks,
): Promise<void> {
  const now = await countedWork(client, storage, catalog, record);
  for (const [at, { rule, entityId, amount }] of now.entries())
    if (amount.agreed && raises(before[at]!.amount, amount))
      await asks(rule, entityId, record.recordId, {});
}

/** Whether what will stand counts for more than what stands. */
function raises(now: OwnAmount, next: OwnAmount): boolean {
  if (next.customer !== now.customer || next.currency !== now.currency)
    return true;
  if (now.amount !== null && next.amount !== null)
    return next.amount > now.amount;
  // Something is not filled in: each part is compared by itself.
  return [...next.rests].some(([id, rest]) => {
    const before = now.rests.get(id);
    if (before === undefined) return rest === null || rest > 0n;
    return rest === null ? before !== null : before === null || rest > before;
  });
}

interface Change {
  readonly recordId: string;
  readonly after: RecordAfter;
  /** It may begin to count with this write: moved in, or brought back. */
  readonly entering: 'move' | 'back' | null;
}

/** A write of the record itself. */
function recordChange(work: Work, write: CreditWrite): Change | null {
  const { effectKind, patch, linkSet, move, recordId } = write;
  // A new record stands in the first stage, which never counts.
  if (
    effectKind === 'createRecordEffect' ||
    effectKind === 'archiveRecordEffect'
  )
    return null;
  const counts = (state: string) => work.stateIds.includes(state);
  if (move && (!counts(move.to) || (!counts(move.from) && move.asks)))
    return null;
  const { fieldId, relationId } = work.amount;
  const customer =
    linkSet?.relationId === work.customerRelationId
      ? { customer: linkSet.target }
      : {};
  const currency =
    'fieldId' in work.currency && Object.hasOwn(patch, work.currency.fieldId)
      ? { currency: text(patch[work.currency.fieldId]) }
      : {};
  const parts =
    relationId === undefined && Object.hasOwn(patch, fieldId)
      ? { parts: new Map([[recordId, text(patch[fieldId])]]) }
      : {};
  return {
    recordId,
    after: { ...customer, ...currency, ...parts },
    entering:
      effectKind === 'restoreRecordEffect'
        ? 'back'
        : move && !counts(move.from)
          ? 'move'
          : null,
  };
}

/** A write of one of the lines its amount is added up over. */
async function lineChange(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  work: Work,
  write: CreditWrite,
): Promise<Change | null> {
  const { fieldId, relationId } = work.amount;
  const { effectKind, patch, recordId: lineId } = write;
  const company = await write.company();
  const creating = effectKind === 'createRecordEffect';
  const written = Object.hasOwn(patch, fieldId);
  // STAGE-BILLS-1: what a line says it is decides what is owed as well.
  const markField = work.marks?.fieldId;
  const marked = markField !== undefined && Object.hasOwn(patch, markField);
  const back = effectKind === 'restoreRecordEffect';
  const gone = effectKind === 'archiveRecordEffect';
  if (!creating && !written && !marked && !back && !gone && !write.moved)
    return null;
  const stored = creating
    ? {
        parent: write.relations[relationId!] ?? null,
        amount: null,
        mark: null,
      }
    : await storedLine(client, storage, work, lineId, company);
  const line =
    (stored && write.moved && { ...stored, parent: write.moved.to }) || stored;
  if (!line?.parent) return null;
  // The record is held still before its stage is read, as a kept record is: an
  // action that is agreeing it at this moment is waited for, and then the line
  // is asked by the stage that action left. The line's own row is held already
  // and the record comes next, as in every write of a line.
  await holdRecord(client, storage, work, line.parent, company);
  return {
    recordId: line.parent,
    after: {
      parts: new Map([
        [
          lineId,
          gone ? undefined : written ? text(patch[fieldId]) : line.amount,
        ],
      ]),
      ...(markField !== undefined && {
        marks: new Map([[lineId, marked ? text(patch[markField]) : line.mark]]),
      }),
    },
    entering: null,
  };
}

async function storedLine(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  work: Work,
  lineId: string,
  company: string | null,
): Promise<
  | {
      parent: string | null;
      amount: string | null;
      mark: string | null;
    }
  | undefined
> {
  const { lineEntityId, relationId, fieldId } = work.amount;
  const entity = storage.entities.find((e) => e.entityId === lineEntityId)!;
  const link = storage.relations.find(
    (r) => r.relationId === relationId && r.sourceEntityId === lineEntityId,
  )!.relationColumn.physicalName;
  const columnOf = (id: string) =>
    entity.columns.find((c) => c.canonicalFieldId === id)!.physicalName;
  return (
    await client.query<{
      parent: string | null;
      amount: string | null;
      mark: string | null;
    }>(
      `SELECT "${link}"::text AS parent, "${columnOf(fieldId)}"::text AS amount,
              ${work.marks ? `"${columnOf(work.marks.fieldId)}"::text` : 'NULL::text'} AS mark
         FROM north_star_module."${entity.physicalTableName}"
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND "${entity.recordIdentity.column}" = $1::uuid
          AND "${entity.legalEntity!.column}" = $2::uuid`,
      [lineId, company],
    )
  ).rows[0];
}

async function holdRecord(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  work: Work,
  recordId: string,
  company: string | null,
): Promise<void> {
  const entity = storage.entities.find((e) => e.entityId === work.entityId)!;
  await client.query(
    `SELECT 1 FROM north_star_module."${entity.physicalTableName}"
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND "${entity.recordIdentity.column}" = $1::uuid
        AND "${entity.legalEntity!.column}" = $2::uuid
      FOR SHARE`,
    [recordId, company],
  );
}
