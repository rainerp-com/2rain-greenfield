import { createHash, randomUUID } from 'node:crypto';

import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  BAND_TABLE_ROW_CAP,
  billableCents,
  compareDecimal,
  DOCGEN_CAPABILITY,
  DOCGEN_COLLECT_CAP,
  selectRow,
  type BandRow,
  type DocumentGenerationBillTarget,
  type DocumentGenerationDeclaration,
  type DocumentGenerationTimeLines,
} from '../../canonical-model/src/document-generation.js';
import { TAX_CODE_PATTERN } from '../../canonical-model/src/document-tax.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import {
  billedSeconds,
  dayWords,
  durationWords,
  timeDeclarationDigest,
  TIME_ENTRIES_PER_LINE,
  timeLineText,
  timeSupplyKey,
  timeSupplyKeyPrefix,
} from '../../canonical-model/src/time-billing.js';
import { TIME_ENTRIES_READ_BINDING } from '../../canonical-model/src/time-clock.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationExecutionRequest,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import { sourceStateFieldId } from './docgen-bill.js';
import { openDraftsOf } from './docgen-open-drafts.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  recordSuppliedLines,
  suppliedLineStates,
  writeSuppliedDraft,
  type SuppliedHeaderCell,
  type SuppliedHold,
  type SuppliedLine,
} from './open-item-capability-executor.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import { holdBusinessWriteFence } from './write-fence.js';

/**
 * HOURS-TO-BILL-1: one press on a record drafts the time people clocked on it
 * onto an invoice, at a selling rate, through the open-item core's supply API
 * (as Bill and Collect do), in one transaction:
 *
 * 1. the record's own lock serializes presses on its time, whichever button;
 * 2. the entries come from the Time list's own read, under the presser's own
 *    permission to see that record's time; nothing here reads a pay rate;
 * 3. every ended entry that is not on an issued invoice (and, when the owner
 *    asked for approved time, that ended before the record was approved) is
 *    rounded once, priced and grouped; the draft lines that already say
 *    exactly that stay, the others are withdrawn and drafted again;
 * 4. an entry on an issued invoice is never drafted again until that invoice
 *    is voided. One that changed or disappeared since is named.
 *
 * Notes are stored with the receipt, so they name days, never a person. A
 * refusal goes to the presser alone, who may see the time, and may.
 */
type Entity = StorageTargetPayloadV1['entities'][number];
type TimeBill = DocumentGenerationBillTarget & {
  readonly lines: DocumentGenerationTimeLines;
};

function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}
const STALE = 'Something changed while you were billing; try again.';
const SENTENCES = 4;
const some = (sentences: readonly string[]) => [
  ...sentences.slice(0, SENTENCES),
  ...(sentences.length > SENTENCES
    ? [`And ${String(sentences.length - SENTENCES)} more.`]
    : []),
];
const blank = (v: string | null | undefined) =>
  v === null || v === undefined || v === '' ? null : v;

interface TimeEntry {
  readonly entryId: string;
  readonly revision: number;
  readonly state: string;
  readonly personName: string;
  readonly workerRecordId: string;
  readonly workDay: string;
  readonly endedAt: string | null;
  readonly seconds: number | null;
}
/** What a drafted line keeps of each entry it billed. */
interface BilledEntry {
  readonly revision: number;
  readonly seconds: number;
  readonly day: string;
}
interface SuppliedRow {
  readonly line_id: string;
  readonly item_id: string;
  readonly line_revision: string;
  readonly supply_key: string;
  readonly sources: readonly {
    readonly entries?: Readonly<Record<string, BilledEntry>>;
  }[];
  readonly declaration_digest: string | null;
  readonly header_fence: readonly SuppliedHeaderCell[];
  readonly issued: boolean;
  readonly released: boolean;
}

/**
 * The second the record entered its current run of `states`, from its own
 * change documents; undefined when they do not say (then nothing is approved).
 */
async function enteredAt(
  client: PoolClient,
  scope: readonly [string, string],
  entityId: string,
  recordId: string,
  stateFieldId: string,
  states: readonly string[],
  current: string | null,
): Promise<number | undefined> {
  const { rows } = await client.query<{ state: string; second: string }>(
    `SELECT c#>>'{newState,value}' AS state,
            floor(extract(epoch FROM d.recorded_at))::text AS second
       FROM platform.trust_business_change_documents d
      CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
      WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3 AND d.record_id=$4
        AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=$5
        AND c#>>'{newState,value}' IS NOT NULL
      ORDER BY d.revision DESC`,
    [...scope, entityId, recordId, auditFieldId(stateFieldId)],
  );
  if (rows[0]?.state !== current) return undefined;
  let entered: number | undefined;
  for (const row of rows) {
    if (!states.includes(row.state)) break;
    entered = Number(row.second);
  }
  return entered;
}

export async function executeBillTime(
  ctx: PostgresCapabilityOperationExecutorContext,
  r: RegisteredCapabilityOperationExecutionRequest,
  generation: DocumentGenerationDeclaration,
  bill: TimeBill,
  storage: StorageTargetPayloadV1,
  company: string,
  sourceId: string,
  expectedRevision: number,
  unbound: () => Error,
): Promise<SemanticOperationResultEnvelope> {
  const time = bill.lines;
  const entityOf = (entityId: string): Entity => {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity) throw unbound();
    return entity;
  };
  const column = (entity: Entity, key: string): string => {
    if (key === '$company') return identifier(entity.legalEntity!.column);
    const name =
      entity.columns.find((c) => c.canonicalFieldId === key)?.physicalName ??
      entity.derivedStateFields.find((d) => d.fieldId === key)?.physicalName ??
      storage.relations.find(
        (x) => x.relationId === key && x.sourceEntityId === entity.entityId,
      )?.relationColumn.physicalName;
    if (name === undefined) throw unbound();
    return identifier(name);
  };
  const operations = r.view.projections.operation.payload;
  const catalog = parsePinnedOperationCatalog(operations);
  const source = entityOf(generation.sourceEntityId);
  const issue = catalog
    .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
    .find(
      (binding) =>
        isOpenItemIssue(binding) &&
        binding.item.entityId === bill.documentEntityId,
    );
  const blockId = catalog
    .flatMap((o) =>
      o.lifecycle === 'active' && 'timeClock' in o && o.timeClock
        ? [o.timeClock]
        : [],
    )
    .find((clock) => clock.entityId === source.entityId)?.blockId;
  const timeRead = (
    r.view.projections.query.payload as {
      readonly queries?: readonly {
        readonly permissionId?: string;
        readonly sourceEntityId?: string;
        readonly readModel?: { readonly binding?: string };
      }[];
    }
  ).queries?.find(
    (q) =>
      q.sourceEntityId === source.entityId &&
      q.readModel?.binding === TIME_ENTRIES_READ_BINDING,
  )?.permissionId;
  if (
    !source.legalEntity ||
    !isOpenItemIssue(issue) ||
    !issue.item.lines ||
    !blockId ||
    !timeRead
  )
    throw unbound();
  const describe = entityOf(issue.item.lines.entityId).columns.find(
    (c) => c.canonicalFieldId === time.describeFieldId,
  )?.fieldContract as { readonly maximumLength?: number } | undefined;
  const textLength = describe?.maximumLength ?? 240;
  const stateFieldId = sourceStateFieldId(operations, source.entityId);
  const gate = generation.gateStateIds;
  const holdStates = bill.holdStateIds;
  if (
    (gate?.length || holdStates?.length || time.approvedStateIds?.length) &&
    !stateFieldId
  )
    throw unbound();
  const taxFieldId =
    time.taxCode && 'fieldId' in time.taxCode
      ? time.taxCode.fieldId
      : undefined;
  const fenceKeys = [
    ...new Set([
      bill.counterpartyRelationId,
      ...('fieldId' in bill.currency ? [bill.currency.fieldId] : []),
      '$company',
      ...(taxFieldId ? [taxFieldId] : []),
      ...(bill.fenceFieldIds ?? []),
    ]),
  ];
  const { rate } = time;
  const matches = rate.kind === 'lookup' ? (rate.match ?? []) : [];
  const nameColumn = source.columns.find(
    (c) => c.fieldContract.fieldKind === 'textFieldType',
  )?.physicalName;
  const cells: readonly (readonly [string, string])[] = [
    ...fenceKeys.map((key) => [`fence:${key}`, column(source, key)] as const),
    ...(stateFieldId ? [['state', column(source, stateFieldId)] as const] : []),
    ...(nameColumn ? [['name', identifier(nameColumn)] as const] : []),
    ...(rate.kind === 'field'
      ? [['rate', column(source, rate.fieldId)] as const]
      : rate.kind === 'linked'
        ? [['rateLink', column(source, rate.relationId)] as const]
        : []),
    ...matches.map(
      (m, k) => [`key${String(k)}`, column(source, m.recordKey)] as const,
    ),
  ];
  const scope = [r.context.tenantId, r.context.environmentId] as const;
  const tenantScope = {
    tenantId: r.context.tenantId,
    environmentId: r.context.environmentId,
  };
  const declared = timeDeclarationDigest(bill);
  /** A company-owned table is read in the invoice's company only. */
  const inCompany = (entity: Entity, parameter: string) =>
    entity.legalEntity
      ? ` AND ${identifier(entity.legalEntity.column)} = ${parameter}::uuid`
      : ` AND ${parameter}::text IS NOT NULL`;

  const mutation = new PostgresTrustService(
    ctx.pool,
  ).executeIdempotentAcceptedMutation(
    r.context,
    await ctx.actorIssuer.issue(r.context),
    {
      actionId: r.definition.operationId,
      idempotencyKey: r.idempotencyKey,
      inputDigest: r.inputDigest,
      releaseContentHash: r.view.release.contentHash,
      releaseId: r.view.release.releaseId,
      pointerId: r.view.pointer.pointerId,
      fence: r.view.pointer.fence,
    },
    async (client: PoolClient) => {
      if (
        !(await holdBusinessWriteFence(client, {
          ...r.view.pointer,
          releaseId: r.view.release.releaseId,
        }))
      )
        throw unbound();
      // 1. One press at a time on this record's time, whichever button.
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('northstar.docgen.time:' || $1, 0))",
        [JSON.stringify([...scope, source.entityId, sourceId])],
      );
      const head = (
        await withModuleRuntimeRole(client, () =>
          client.query<{
            revision: string;
            cells: Record<string, string | null>;
          }>(
            `SELECT revision::text AS revision,
                    jsonb_build_object(${cells.map(([k, c]) => `'${k}', ${c}::text`).join(',')}) AS cells
               FROM ${fulfillmentTable(source)}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                AND ${identifier(source.legalEntity!.column)}=$4 AND archived_at IS NULL`,
            [...scope, sourceId, company],
          ),
        )
      ).rows[0];
      if (!head || Number(head.revision) !== expectedRevision) refused(STALE);
      const recordName = blank(head.cells.name) ?? generation.label;
      const state = blank(head.cells.state);
      const party = blank(head.cells[`fence:${bill.counterpartyRelationId}`]);
      const currency =
        'code' in bill.currency
          ? bill.currency.code
          : blank(head.cells[`fence:${bill.currency.fieldId}`]);
      if (party === null || currency === null)
        refused(`${recordName} has no customer or currency to bill.`);

      // 2. The time, under the presser's own permission to see it.
      await client.query('SAVEPOINT time_read');
      const entries = await client
        .query<{ entries: readonly TimeEntry[] }>(
          'SELECT platform.time_entries_for_record($1,$2,$3,$4,$5) AS entries',
          [
            r.view.release.releaseId,
            timeRead,
            source.entityId,
            sourceId,
            company,
          ],
        )
        .then(
          (read) => read.rows[0]!.entries,
          async (error: unknown) => {
            await client.query('ROLLBACK TO SAVEPOINT time_read');
            if (
              error instanceof Error &&
              error.message === 'timeClock.readRefused'
            )
              return refused(
                'You may not see the time on this record, so you cannot bill it.',
              );
            throw error;
          },
        );
      const current = new Map(entries.map((entry) => [entry.entryId, entry]));

      // The live lines that billed this record's time.
      const supplied = (
        await client.query<SuppliedRow>(
          `SELECT line_id::text, item_id::text, line_revision::text, supply_key, sources, declaration_digest,
                  header_fence, issued, released
             FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)`,
          [
            DOCGEN_CAPABILITY,
            company,
            timeSupplyKeyPrefix(source.entityId, blockId, sourceId),
          ],
        )
      ).rows.filter((row) => !row.released);
      const billedBy = (row: SuppliedRow) =>
        Object.entries(row.sources[0]?.entries ?? {});
      const states = await suppliedLineStates(
        client,
        storage,
        issue,
        tenantScope,
        supplied.filter((row) => !row.issued).map((row) => row.line_id),
      );

      const notes: string[] = [];
      const covered = new Set<string>();
      for (const row of supplied) {
        // A draft line of another invoice type (its button was retired) is
        // not judged here: its hours stay billed there.
        if (!row.issued && states.has(row.line_id)) continue;
        for (const [entryId, billed] of billedBy(row)) {
          covered.add(entryId);
          const now = current.get(entryId);
          if (!now || now.seconds === null)
            notes.push(
              `Time of ${dayWords(billed.day)} (${durationWords(billed.seconds)}) was invoiced and is no longer on ${recordName}. Void that invoice, or correct it by hand.`,
            );
          else if (now.revision !== billed.revision)
            notes.push(
              `Time of ${dayWords(billed.day)} changed after it was invoiced: ${durationWords(billed.seconds)} was billed, it is now ${durationWords(now.seconds)}. Void that invoice, or correct it by hand.`,
            );
        }
      }

      // 3. What may be billed now.
      const approved = time.approvedStateIds;
      const ready =
        (!gate?.length || gate.includes(state ?? '')) &&
        (!approved || approved.includes(state ?? ''));
      const approvedAt =
        approved && ready
          ? await enteredAt(
              client,
              scope,
              source.entityId,
              sourceId,
              stateFieldId!,
              approved,
              state,
            )
          : undefined;
      const isApproved = (entry: TimeEntry) =>
        !approved ||
        (approvedAt !== undefined &&
          Math.floor(Date.parse(entry.endedAt!) / 1000) < approvedAt);
      const ended = entries.filter(
        (entry) => entry.seconds !== null && !covered.has(entry.entryId),
      );
      const running = entries.filter((entry) => entry.seconds === null).length;
      if (running)
        notes.push(
          running === 1
            ? 'One clock is still running; its time is not billed yet.'
            : `${String(running)} clocks are still running; their time is not billed yet.`,
        );
      const open = ready ? ended.filter(isApproved) : [];
      const waiting = ready ? ended.length - open.length : 0;
      if (waiting)
        notes.push(
          `${String(waiting)} time ${waiting === 1 ? 'entry is' : 'entries are'} not approved: ${waiting === 1 ? 'it was' : 'they were'} clocked after ${recordName} was approved.`,
        );

      // The selling rate of each entry.
      const refusals: { readonly said: string; readonly kept: string }[] = [];
      const both = (sentence: string) => ({ said: sentence, kept: sentence });
      let rows: readonly BandRow[] = [];
      let single: string | null = null;
      if (rate.kind === 'field') single = blank(head.cells.rate);
      else if (rate.kind === 'linked') {
        const holder = entityOf(
          storage.relations.find((x) => x.relationId === rate.relationId)
            ?.targetEntityId ?? '',
        );
        single = blank(
          (
            await withModuleRuntimeRole(client, () =>
              client.query<{ rate: string | null }>(
                `SELECT ${column(holder, rate.fieldId)}::text AS rate FROM ${fulfillmentTable(holder)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3::uuid AND archived_at IS NULL${inCompany(holder, '$4')}`,
                [...scope, blank(head.cells.rateLink), company],
              ),
            )
          ).rows[0]?.rate,
        );
      } else if (open.length) {
        const table = entityOf(rate.tableEntityId);
        const keys = [
          ...(rate.personRelationId ? [rate.personRelationId] : []),
          ...matches.map((m) => m.tableKey),
        ];
        const read = await withModuleRuntimeRole(client, () =>
          client.query<{ rate: string | null; keys: (string | null)[] }>(
            `SELECT ${column(table, rate.valueFieldId)}::text AS rate,
                    ARRAY[${keys.map((key) => `${column(table, key)}::text`).join(',')}]::text[] AS keys
               FROM ${fulfillmentTable(table)}
              WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL${inCompany(table, '$3')}
              LIMIT ${String(BAND_TABLE_ROW_CAP + 1)}`,
            [...scope, company],
          ),
        );
        if (read.rows.length > BAND_TABLE_ROW_CAP)
          refused(
            `The rate table holds more than ${String(BAND_TABLE_ROW_CAP)} rows; split it before billing.`,
          );
        rows = read.rows.map((row) => ({
          from: null,
          price: blank(row.rate),
          keys: row.keys.map(blank),
        }));
      }
      const unpriced = new Set<string>();
      const rateOf = (entry: TimeEntry): string | undefined => {
        let price = single;
        let twice = false;
        if (rate.kind === 'lookup') {
          const keys = [
            ...(rate.personRelationId ? [entry.workerRecordId] : []),
            ...matches.map((_, k) => blank(head.cells[`key${String(k)}`])),
          ];
          const found = selectRow(
            rows,
            keys,
            keys.map(() => false),
          );
          twice = found.kind === 'twice';
          price = found.kind === 'price' ? found.price : null;
        }
        const wrong = price === null || (compareDecimal(price, '0') ?? -1) < 0;
        if (!wrong) return price!;
        const who =
          rate.kind === 'lookup' && rate.personRelationId
            ? entry.workerRecordId
            : '';
        if (!unpriced.has(who)) {
          unpriced.add(who);
          const problem = twice
            ? 'more than one selling rate fits'
            : price === null
              ? 'no selling rate is set'
              : 'the selling rate is not an amount of 0 or more';
          refusals.push({
            said: `For the time ${who ? `of ${entry.personName} ` : ''}on ${recordName}, ${problem}; nothing was billed. Correct the rate and press again.`,
            kept: `For some time on ${recordName}, ${problem}; nothing was billed. Correct the rate and press again.`,
          });
        }
        return undefined;
      };

      const code = time.taxCode;
      const taxCode =
        code === undefined
          ? undefined
          : 'code' in code
            ? code.code
            : blank(head.cells[`fence:${code.fieldId}`]);
      if (
        open.length &&
        (taxCode === null ||
          (taxCode !== undefined && !TAX_CODE_PATTERN.test(taxCode)))
      )
        refusals.push(
          both(`${recordName} has no tax code from the tax catalog.`),
        );

      // Entries that are billed on one line, in the order they were clocked.
      const groups = new Map<string, { rate: string; of: TimeEntry[] }>();
      for (const entry of open) {
        const price = rateOf(entry);
        if (price === undefined) continue;
        const key = JSON.stringify(
          time.detail === 'entry'
            ? [entry.entryId]
            : [
                price,
                ...(time.detail === 'person' ? [entry.workerRecordId] : []),
              ],
        );
        const group = groups.get(key) ?? { rate: price, of: [] };
        group.of.push(entry);
        groups.set(key, group);
      }
      let nothing = 0;
      const wanted: {
        readonly supplyKey: string;
        readonly digest: string;
        readonly cents: bigint;
        readonly text: string;
        readonly earned: string;
        readonly entries: Readonly<Record<string, BilledEntry>>;
      }[] = [];
      for (const { rate: price, of } of groups.values())
        for (let at = 0; at < of.length; at += TIME_ENTRIES_PER_LINE) {
          const part = of.slice(at, at + TIME_ENTRIES_PER_LINE);
          const seconds = part.reduce(
            (sum, entry) => sum + billedSeconds(entry.seconds!, time.rounding),
            0,
          );
          const cents = billableCents(String(seconds), price, 3600n);
          if (cents === undefined) throw unbound();
          if (cents === 0n) {
            nothing += part.length;
            continue;
          }
          const days = part.map((entry) => entry.workDay).sort();
          const text = timeLineText(
            {
              ...(time.detail !== 'total' && {
                person: part.at(-1)!.personName,
              }),
              seconds,
              rate: price,
              currency,
              from: days[0]!,
              to: days.at(-1)!,
            },
            textLength,
          );
          const billed = Object.fromEntries(
            part.map((entry) => [
              entry.entryId,
              {
                revision: entry.revision,
                seconds: entry.seconds!,
                day: entry.workDay,
              },
            ]),
          );
          wanted.push({
            supplyKey: timeSupplyKey(
              source.entityId,
              blockId,
              sourceId,
              part.map((entry) => entry.entryId).sort(),
            ),
            digest: createHash('sha256')
              .update(
                JSON.stringify([
                  declared,
                  cents.toString(),
                  text,
                  taxCode ?? null,
                  part.map((entry) => [entry.entryId, entry.revision]),
                ]),
              )
              .digest('hex'),
            cents,
            text,
            earned: days.at(-1)!,
            entries: billed,
          });
        }
      if (nothing)
        notes.push(
          `${String(nothing)} time ${nothing === 1 ? 'entry comes' : 'entries come'} to 0.00 and ${nothing === 1 ? 'was' : 'were'} not billed.`,
        );
      if (!ready && ended.length) {
        const words = (stateId: string) => {
          const local = stateId.slice(stateId.indexOf(':state.') + 7);
          const own = source.entityId.slice(
            source.entityId.indexOf(':entity.') + 8,
          );
          const said = (
            local.startsWith(`${own}_`) ? local.slice(own.length + 1) : local
          ).replace(/_/gu, ' ');
          return said.charAt(0).toUpperCase() + said.slice(1);
        };
        const asked = approved ?? gate ?? [];
        refusals.push(
          both(
            `${recordName} is ${state === null ? 'in no state' : words(state)}; bill its time once it is ${asked.map(words).join(' or ')}.`,
          ),
        );
      }
      if (wanted.length > DOCGEN_COLLECT_CAP)
        refusals.push(
          both(
            `${String(wanted.length)} lines are more than one press drafts (${String(DOCGEN_COLLECT_CAP)}); bill one line per person or one for all time instead.`,
          ),
        );

      // The draft lines that stay, and the ones withdrawn.
      const fenceNow: SuppliedHeaderCell[] = fenceKeys.map((key) => ({
        entityId: source.entityId,
        recordId: sourceId,
        key,
        value: blank(head.cells[`fence:${key}`]),
      }));
      const held = !holdStates?.length || holdStates.includes(state ?? '');
      const kept = new Set<string>();
      const withdraw: string[] = [];
      const candidates = new Set<string>();
      let removed = 0;
      for (const row of supplied) {
        const now = row.issued ? undefined : states.get(row.line_id);
        if (!now) continue;
        const live = now.documentDraft && !now.documentArchived;
        const fits =
          now.counterpartyId === party &&
          now.currency === currency &&
          now.company === company;
        if (live && fits) candidates.add(row.item_id);
        const sound =
          held &&
          live &&
          fits &&
          !now.archived &&
          now.revision === Number(row.line_revision) &&
          row.header_fence.length === fenceNow.length &&
          row.header_fence.every(
            (cell, k) =>
              cell.key === fenceNow[k]!.key &&
              cell.value === fenceNow[k]!.value,
          ) &&
          billedBy(row).every(
            ([entryId, billed]) =>
              current.get(entryId)?.revision === billed.revision,
          );
        const same = wanted.find((line) => line.supplyKey === row.supply_key);
        if (sound && same?.digest === row.declaration_digest)
          kept.add(row.supply_key);
        // When nothing can be drafted now, a line that is still true stays.
        else if (sound && refusals.length) continue;
        else {
          withdraw.push(row.line_id);
          // A replaced line is not said to be removed: its time stays billed.
          if (
            refusals.length ||
            !wanted.some((line) =>
              billedBy(row).some(([entryId]) => entryId in line.entries),
            )
          )
            removed += 1;
        }
      }
      if (removed)
        notes.push(
          `Removed ${String(removed)} ${removed === 1 ? 'line' : 'lines'} of time from an open invoice of ${recordName}.`,
        );
      const lines = refusals.length
        ? []
        : wanted
            .filter((line) => !kept.has(line.supplyKey))
            .map((line) => ({ ...line, lineId: randomUUID() }));
      if (!lines.length && !withdraw.length)
        refused(
          (refusals.length
            ? [...some(refusals.map(({ said }) => said)), ...some(notes)]
            : [`No new time to bill on ${recordName}.`, ...some(notes)]
          ).join(' '),
        );

      // 4. Onto the record's open draft: its time's, or its lines'.
      const draft =
        [...candidates].sort()[0] ??
        (lines.length
          ? await openDraftsOf(client, {
              storage,
              issue,
              ...tenantScope,
              company,
              prefix: [source.entityId],
              recordId: sourceId,
              counterpartyId: party,
              currency,
            })
          : undefined);
      const written = await writeSuppliedDraft(client, {
        storage,
        issue,
        ...tenantScope,
        company,
        counterpartyId: party,
        currency,
        documentId: lines.length ? draft : undefined,
        lines: lines.map((line): SuppliedLine => ({
          lineId: line.lineId,
          cents: line.cents.toString(),
          ...(time.role && { roleId: time.role.roleId }),
          ...(taxCode != null && { taxCode }),
          cells: [{ fieldId: time.describeFieldId, value: line.text }],
        })),
        withdraw,
      });
      const still = await withModuleRuntimeRole(client, () =>
        client.query(
          `SELECT 1 FROM ${fulfillmentTable(source)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
              AND ${identifier(source.legalEntity!.column)}=$4 AND revision=$5
              AND archived_at IS NULL FOR SHARE`,
          [...scope, sourceId, company, expectedRevision],
        ),
      );
      if (still.rowCount !== 1) refused(STALE);
      const hold: SuppliedHold | undefined =
        holdStates?.length && stateFieldId
          ? {
              entityId: source.entityId,
              recordId: sourceId,
              fieldId: stateFieldId,
              states: holdStates,
            }
          : undefined;
      const afterReceipt = (transaction: PoolClient) =>
        recordSuppliedLines(transaction, {
          supplier: DOCGEN_CAPABILITY,
          operationId: r.definition.operationId,
          requestKey: r.idempotencyKey,
          rows: lines.map((line) => ({
            legalEntityId: company,
            itemId: written.documentId!,
            lineId: line.lineId,
            lineRevision: 1,
            earnedThrough: line.earned,
            counterpartyId: party,
            currency,
            supplyKey: line.supplyKey,
            // No revision: clocking or moving the record does not change the
            // hours billed. Its customer, currency and company are fenced.
            sources: [
              {
                entityId: source.entityId,
                recordId: sourceId,
                entries: line.entries,
              },
            ],
            useFences: [],
            consumeOnce: true,
            headerFence: fenceNow,
            ...(hold && { hold }),
            declarationDigest: line.digest,
          })),
          withdrawn: withdraw,
        });
      const outcome = {
        documentId: written.documentId,
        drafted: lines.length,
        withdrawn: withdraw.length,
        notes: [...some(notes), ...some(refusals.map((one) => one.kept))],
      };
      const internal = (value: string) => ({
        classification: 'INTERNAL' as const,
        value,
      });
      const metadata = {
        companyId: internal(company),
        drafted: internal(String(lines.length)),
        withdrawn: internal(String(withdraw.length)),
        ...(written.documentId && {
          documentId: internal(written.documentId),
        }),
      };
      return {
        mutationResult: outcome,
        afterReceipt,
        command: {
          actionId: r.definition.operationId,
          causationId: null,
          channel: r.channel,
          correlationId: randomUUID(),
          invocationId: randomUUID(),
          metadata,
          releaseContentHash: r.view.release.contentHash,
          releaseId: r.view.release.releaseId,
          policy: {
            decision: 'ALLOW' as const,
            evaluatorVersion: r.policyEvaluatorVersion,
            policyVersion: r.policyVersion,
            relevantInputs: metadata,
            schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
          },
          change: {
            changeDocumentId: randomUUID(),
            recordId: sourceId,
            recordType: source.entityId,
            revision: expectedRevision,
            changes: [
              {
                classification: 'INTERNAL' as const,
                fieldId: auditFieldId('docgen_billed_time'),
                oldState: { state: 'ABSENT' as const },
                newState: {
                  state: 'VALUE' as const,
                  value: `${String(lines.length)} drafted, ${String(withdraw.length)} withdrawn`,
                },
              },
            ],
          },
          event: {
            eventId: randomUUID(),
            eventSchemaVersion: 'northstar.docgen-bill-event/v1',
            eventType: 'northstar.docgen:event.time_billed',
            payload: metadata,
          },
          outbox: {
            outboxId: randomUUID(),
            deduplicationKey:
              r.definition.operationId +
              ':' +
              r.context.principalId +
              ':' +
              r.idempotencyKey,
          },
        },
      };
    },
  );
  const trust = await mutation;
  let readBack = null;
  try {
    const shown = await ctx.queryGateway.invoke(r.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: r.readBackDefinition.queryId,
      arguments: r.authorization.readBackArguments,
    });
    if (shown.outcome === 'exact')
      readBack = shown.records.find((x) => x.recordId === sourceId) ?? null;
  } catch (error) {
    if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
  }
  return {
    kind: 'semanticOperationResult',
    schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
    operationId: r.definition.operationId,
    outcome: 'succeeded',
    readBack,
    capabilityResult: trust.mutationResult as unknown as ImmutableJsonValue,
    trust: {
      changeDocumentId: trust.changeDocumentId,
      domainEventId: trust.domainEventId,
      invocationId: trust.invocationId,
      outboxId: trust.outboxId,
    },
    unsupportedReason: null,
  };
}
