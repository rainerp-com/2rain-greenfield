import { BILL_RULE_WORDS } from '../../canonical-model/src/bill-rules.js';
import { needsNoItem, standingOf } from './bill-rules-read.js';
import {
  boughtCosts,
  boughtReads,
  boughtUnread,
  chargedOn,
  type ChargedOn,
  differenceOf,
  worthALook,
} from './bought-cost-read.js';
import { linesOfMovedTime } from './corrected-time-plan.js';
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  collectSupplyKeyPrefix,
  docgenLineNumberFieldId,
  DOCGEN_CAPABILITY,
  type DocumentGenerationBillTarget,
  type DocumentGenerationDeclaration,
  type DocumentGenerationRelationLines,
  type DocumentGenerationTakenLines,
} from '../../canonical-model/src/document-generation.js';
import {
  decimalUnits,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import { centsText } from '../../canonical-model/src/taken-billing-words.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import type {
  DraftContent,
  DraftSource,
  LimitedDraft,
  UnbilledLines,
} from '../../canonical-model/src/bill-stages.js';
import { timeSupplyKeyPrefix } from '../../canonical-model/src/time-billing.js';
import {
  billButtonsOf,
  collectButtonsOf,
  billStop,
  stageFieldOf,
} from '../../runtime/src/bill-stages.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type {
  SemanticQueryGateway,
  SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { endCellsNow, isEndCell } from './service-end.js';
import { asRuntime } from './record-facts.js';
import {
  billedMinor,
  minorOf,
  sharesOf,
  type LineShares,
} from './billed-shares-read.js';
import type { RestAsked } from '../../canonical-model/src/billed-moves.js';
import { agreedPriceOf, opensEach, restAsked } from './billed-stands.js';
import {
  cancelledStagesIn,
  firstStageOf,
  liveStagesIn,
} from './first-stage.js';
import { suppliedBills } from './docgen-open-drafts.js';
import { billKeyPrefix } from './docgen-bill.js';
import { takenCents, takenSource, type TakenUnit } from './docgen-taken.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { recordTable } from './record-table.js';
import { readRecordLabels } from './record-labels.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  suppliedClaims,
  suppliedLineStates,
  type OpenItemIssueBinding,
  type SuppliedHeaderCell,
  type SuppliedHold,
} from './open-item-capability-executor.js';
import {
  cell,
  getOf,
  keyPrefix,
  listOf,
  money,
  readLines,
  readRecord,
} from './record-invoiced-read.js';
import { withTrustedRequestCheck } from './request-context.js';
import {
  itemLaterOf,
  linesWithoutItem,
  lineWithoutItemName,
} from './line-item-later.js';
import { auditFieldId } from './module-runtime-interpreter.js';

interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
interface StoredLine {
  readonly line_id: string;
  readonly item_id: string;
  readonly line_revision: string;
  readonly supply_key: string | null;
  readonly sources: readonly (RecordKey & { readonly revision?: number })[];
  readonly header_fence: readonly SuppliedHeaderCell[] | null;
  readonly hold: SuppliedHold | null;
  readonly issued: boolean;
}

/** One binding per invoice type with lines. */
function invoiceTypes(view: RequestRuntimeView): OpenItemIssueBinding[] {
  const types = new Map<string, OpenItemIssueBinding>();
  for (const operation of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const issue = 'openItem' in operation ? operation.openItem : undefined;
    if (isOpenItemIssue(issue) && issue.item.lines)
      types.set(issue.item.entityId, issue as OpenItemIssueBinding);
  }
  return [...types.values()];
}

/** The rows of one table as stored now: revision and the asked cells. */
async function storedNow(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  entityId: string,
  recordIds: readonly string[],
  keys: readonly string[],
) {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  if (!entity) throw new Error('The release has no such record type');
  const column = (key: string) => {
    const name =
      key === '$company'
        ? entity.legalEntity?.column
        : (entity.columns.find((c) => c.canonicalFieldId === key)
            ?.physicalName ??
          entity.derivedStateFields.find((d) => d.fieldId === key)
            ?.physicalName ??
          storage.relations.find(
            (x) => x.relationId === key && x.sourceEntityId === entityId,
          )?.relationColumn.physicalName);
    if (name === undefined) throw new Error('The release has no such field');
    return `${identifier(name)}::text`;
  };
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{
      record_id: string;
      revision: string;
      cells: (string | null)[];
    }>(
      `SELECT record_id::text, revision::text,
              ARRAY[${keys.map(column).join(',')}]::text[] AS cells
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=ANY($3::uuid[])
          ${entity.legalEntity ? `AND ${identifier(entity.legalEntity.column)}=$4` : ''}
          AND archived_at IS NULL`,
      [
        view.tenantId,
        view.environmentId,
        [...new Set(recordIds)],
        ...(entity.legalEntity ? [company] : []),
      ],
    ),
  );
  return new Map(
    rows.map((row) => [
      row.record_id,
      {
        revision: Number(row.revision),
        cells: new Map(keys.map((key, k) => [key, row.cells[k] || null])),
      },
    ]),
  );
}

/** Whether an invoice has a live line that none of these supplied lines is. */
async function hasTypedLine(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  lines: { readonly entityId: string; readonly relationId: string },
  company: string,
  invoiceId: string,
  supplied: readonly string[],
): Promise<boolean> {
  const entity = storage.entities.find((e) => e.entityId === lines.entityId);
  const parent = storage.relations.find(
    (x) =>
      x.relationId === lines.relationId && x.sourceEntityId === lines.entityId,
  );
  if (!entity?.legalEntity || !parent)
    throw new Error('The release has no such lines');
  const owner = identifier(entity.legalEntity.column);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ typed: boolean }>(
      `SELECT EXISTS (SELECT FROM ${fulfillmentTable(entity)}
         WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL
           AND ${identifier(parent.relationColumn.physicalName)}=$3
           AND record_id<>ALL($4::uuid[]) AND ${owner}=$5) AS typed`,
      [view.tenantId, view.environmentId, invoiceId, [...supplied], company],
    ),
  );
  return rows[0]!.typed;
}

/**
 * The live supplied lines of one record, and which of them are really billed:
 * issued, or `on` a live draft as they were drafted. A line somebody took off
 * its draft, one on a removed draft, and one whose source changed since are
 * none of these: their row stands until the next press, which drafts them
 * again. The invoice side is what the press itself asks (`suppliedLineStates`).
 */
async function billedNow(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  record: RecordKey,
): Promise<(StoredLine & { readonly on: OpenItemIssueBinding | null })[]> {
  // A short statement that "Ready to bill" asks for each record it looks at:
  // compiling it first (JIT) takes ten times as long as running it.
  await client.query("SELECT set_config('jit','off',true)");
  // Found as `recordInvoicedRead` finds them: by the record in the key of a
  // button, or as the source of a collected line.
  const { rows } = await client.query<StoredLine>(
    `WITH mine AS (
       SELECT s.line_id, s.item_id, NULL::text AS supply_key
         FROM platform.open_item_supplied_by_source($3, $4) s
       UNION
       SELECT s.line_id, s.item_id, s.supply_key
         FROM unnest($5::text[]) k(prefix)
        CROSS JOIN LATERAL platform.open_item_supplied_by_key_prefix($1, $2, k.prefix) s
        WHERE NOT s.released AND s.supply_key::jsonb->>3 = $4::uuid::text
     ), items AS (SELECT DISTINCT item_id FROM mine)
     SELECT o.line_id::text, i.item_id::text, o.line_revision::text, o.sources, o.issued,
            f.header_fence, f.hold,
            (SELECT max(m.supply_key) FROM mine m WHERE m.line_id = o.line_id) AS supply_key
       FROM items i
      CROSS JOIN LATERAL platform.open_item_supplied_of(i.item_id) o
      CROSS JOIN LATERAL platform.open_item_supplied_fences(i.item_id) f
      WHERE f.line_id = o.line_id AND NOT o.released AND o.legal_entity_id=$2
        AND o.line_id IN (SELECT line_id FROM mine)
      ORDER BY 2, 1`,
    [
      DOCGEN_CAPABILITY,
      company,
      record.entityId,
      record.recordId,
      [
        keyPrefix(record.entityId),
        keyPrefix('$time', record.entityId),
        keyPrefix('$taken', record.entityId),
      ],
    ],
  );
  return asDrafted(client, view, storage, company, rows);
}

/** The record a supplied line was billed from. */
const billedFrom = (row: StoredLine): RecordKey =>
  row.header_fence?.[0] ?? row.sources[0]!;

/**
 * BILL-TAKEN-1: the live claims of one record on what its slips took: which
 * slip line each bills, and whether it bills exactly what is out of it now.
 */
async function takenClaims(
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  record: RecordKey,
) {
  const claims = new Map<
    string,
    { readonly unitId: string; readonly same: boolean }
  >();
  const prefixes = billButtonsOf(view, record.entityId).flatMap((button) => {
    const target = button.target as DocumentGenerationBillTarget;
    return target.lines.kind === 'taken'
      ? [billKeyPrefix(button, target, record.recordId)]
      : [];
  });
  for (const prefix of new Set(prefixes)) {
    const { rows } = await client.query<{
      line_id: string;
      unit_id: string;
      same: boolean;
    }>(
      `SELECT s.line_id::text, s.quantity_line_id::text AS unit_id,
              s.quantity = coalesce(o.quantity_out, 0) AS same
         FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) s
         LEFT JOIN LATERAL north_star_internal.stock_line_out($2, ARRAY[s.quantity_line_id]) o ON true
        WHERE NOT s.released AND s.quantity_line_id IS NOT NULL`,
      [DOCGEN_CAPABILITY, company, prefix],
    );
    for (const { line_id, unit_id, same } of rows)
      claims.set(line_id, { unitId: unit_id, same });
  }
  return claims;
}

/** Of supplied lines, `on` which live draft each still is as drafted. */
async function asDrafted(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  rows: readonly StoredLine[],
): Promise<(StoredLine & { readonly on: OpenItemIssueBinding | null })[]> {
  const drafted = rows.filter((row) => !row.issued);
  const on = new Map<string, OpenItemIssueBinding>();
  for (const issue of drafted.length ? invoiceTypes(view) : [])
    for (const [lineId, now] of await suppliedLineStates(
      client,
      storage,
      issue,
      { tenantId: view.tenantId, environmentId: view.environmentId },
      drafted.map((row) => row.line_id),
      suppliedClaims(view, drafted),
    ))
      if (
        now.company === company &&
        now.documentDraft &&
        !now.documentArchived &&
        !now.archived &&
        now.revision ===
          Number(drafted.find((row) => row.line_id === lineId)!.line_revision)
      )
        on.set(lineId, issue);
  // What Issue compares itself (openItem.lineSourceChanged).
  const asked = new Map<string, { ids: string[]; keys: Set<string> }>();
  for (const row of drafted)
    for (const { entityId, recordId, key } of [
      ...row.sources.map((source) => ({ ...source, key: undefined })),
      ...(row.header_fence ?? []),
    ]) {
      const of = asked.get(entityId) ?? { ids: [], keys: new Set<string>() };
      asked.set(entityId, of);
      of.ids.push(recordId);
      if (key !== undefined && !isEndCell(key)) of.keys.add(key);
    }
  const now = new Map<string, Awaited<ReturnType<typeof storedNow>>>();
  for (const [entityId, { ids, keys }] of asked)
    now.set(
      entityId,
      await storedNow(client, view, storage, company, entityId, ids, [...keys]),
    );
  // TIME-PRICE-1: what ended an amount that repeats is no field of a record.
  const endedNow = await endCellsNow(
    client,
    storage,
    [view.tenantId, view.environmentId, company],
    drafted.flatMap((row) => row.header_fence ?? []),
  );
  // Goods that came back since: Issue refuses the line, and a press drafts it
  // again for what is still out.
  const moved = new Set<string>();
  for (const record of new Map(
    drafted.map((row) => {
      const record = billedFrom(row);
      return [`${record.entityId} ${record.recordId}`, record] as const;
    }),
  ).values())
    for (const [lineId, { same }] of await takenClaims(
      client,
      view,
      company,
      record,
    ))
      if (!same) moved.add(lineId);
  // CLOCK-FIX-1: and clocked time that was corrected since.
  for (const lineId of await linesOfMovedTime(client, view, company, drafted))
    moved.add(lineId);
  return rows.map((row) => {
    const same =
      !moved.has(row.line_id) &&
      row.sources.every(({ entityId, recordId, revision }) => {
        const found = now.get(entityId)?.get(recordId);
        return (
          !!found && (revision === undefined || found.revision === revision)
        );
      }) &&
      (row.header_fence ?? []).every(
        ({ entityId, recordId, key, value }) =>
          (isEndCell(key)
            ? endedNow({ entityId, recordId, key })
            : now.get(entityId)?.get(recordId)?.cells.get(key)) === value,
      );
    return { ...row, on: (same && on.get(row.line_id)) || null };
  });
}

/** The slip and its line of the Take that a button bills by. */
function slipsOf(
  view: RequestRuntimeView,
  lines: DocumentGenerationTakenLines,
): readonly string[] {
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ) as readonly {
    readonly operationId: string;
    readonly lineStock?: LineStockBinding;
    readonly documentPosting?: {
      readonly header: { readonly entity: string };
      readonly lines: { readonly relation: string };
    };
  }[];
  const of = (id: string | undefined) =>
    operations.find((o) => o.operationId === id);
  const issue = of(
    of(lines.takeOperationId)?.lineStock?.slip.issueOperation,
  )?.documentPosting;
  if (!issue) throw new Error('The release has no such slips');
  return [
    issue.header.entity,
    issue.lines.relation
      .replace(':relation.', ':entity.')
      .replace(/_parent$/u, ''),
  ];
}

/** A record that is done; `since` is null where its history does not say. */
interface DoneRecord {
  readonly recordId: string;
  readonly since: string | null;
  readonly customer: string | null;
}
/** Records worked out side by side, so that a full list is told in time. */
const READY_AT_ONCE = 4;
export interface ReadyLine {
  readonly recordId: string;
  /** Null: it could not be read now, so nothing of it is told but that. */
  readonly record: SemanticRecordDto | null;
  /** Whom it is billed to; null when this person may not read that record. */
  readonly customer: string | null;
  /** The instant it came into the stages that mean done, where it is known. */
  readonly since: string | null;
  /** Null: only lines whose item is not chosen are left, or `untold`. */
  readonly amount: string | null;
  /** What is left to bill cannot be told to this person here. */
  readonly untold?: true;
  /** LAST-RULES-1: beside `untold`: there is something to bill. */
  readonly open?: true;
  /** What there is to say of what suppliers billed for it. */
  readonly says?: readonly string[];
  /** LINES-FOLLOW-1: the lines no bill takes before their item is chosen. */
  readonly unchosen?: readonly string[];
  /** STAGE-BILLS-1: what of it waits, and for what. */
  readonly waits?: readonly string[];
}
export type ReadyLines =
  | { readonly status: 'withheld' }
  | { readonly status: 'tooMany' }
  | { readonly status: 'read'; readonly rows: readonly ReadyLine[] };

/** The live records of a company in some stages, longest there first. When a
 * record came there is read from its own history: its last move into them from
 * outside, or its first save. */
async function recordsInStages(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  entityId: string,
  states: readonly string[],
  customerRelationId: string,
): Promise<readonly DoneRecord[]> {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  const stateFieldId = stageFieldOf(view, entityId);
  const stage = entity?.columns.find(
    (c) => c.canonicalFieldId === stateFieldId,
  );
  const customer = storage.relations.find(
    (r) => r.relationId === customerRelationId && r.sourceEntityId === entityId,
  );
  if (!entity?.legalEntity || !stateFieldId || !stage || !customer)
    throw new Error('The release has no such stages');
  const { rows: there } = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string; customer: string | null }>(
      `SELECT record_id::text AS id,
              ${identifier(customer.relationColumn.physicalName)}::text AS customer
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL
          AND ${identifier(entity.legalEntity!.column)}=$3::uuid
          AND ${identifier(stage.physicalName)}::text=ANY($4::text[])`,
      [view.tenantId, view.environmentId, company, [...states]],
    ),
  );
  const { rows } = await client.query<{ id: string; since: string | null }>(
    `SELECT r.id, to_char(coalesce(came.at, made.at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS since
       FROM unnest($4::text[]) r(id)
      CROSS JOIN LATERAL (
        SELECT max(d.recorded_at) AS at
          FROM platform.trust_business_change_documents d, jsonb_array_elements(d.changes) c
         WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3 AND d.record_id=r.id
           AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=$5
           AND c#>>'{newState,value}'=ANY($6::text[])
           AND coalesce(c#>>'{oldState,value}'<>ALL($6::text[]), true)) came
      CROSS JOIN LATERAL (
        SELECT min(d.recorded_at) AS at FROM platform.trust_business_change_documents d
         WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3 AND d.record_id=r.id) made
      ORDER BY coalesce(came.at, made.at), r.id COLLATE "C"`,
    [
      view.tenantId,
      view.environmentId,
      entityId,
      there.map(({ id }) => id),
      auditFieldId(stateFieldId),
      [...states],
    ],
  );
  const billed = new Map(there.map((row) => [row.id, row.customer]));
  return rows.map(({ id, since }) => ({
    recordId: id,
    since,
    customer: billed.get(id) ?? null,
  }));
}

/**
 * Of these records, the ones on which something may be open: billed records stay
 * in their stage for good, so what is certainly billed is left out in one look,
 * before any amount is worked out. It leaves out nothing it is not sure of: a
 * line counts as billed only when an issued invoice took it whole.
 */
async function maybeOpen(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  button: DocumentGenerationDeclaration,
  records: readonly DoneRecord[],
): Promise<readonly DoneRecord[]> {
  const target = button.target as DocumentGenerationBillTarget;
  if (records.length === 0) return records;
  const { relationId } = target.lines as { readonly relationId: string };
  const lineEntityId = relationId
    .replace(':relation.', ':entity.')
    .replace(/_parent$/u, '');
  if (target.lines.kind === 'taken') {
    // A line without its item is named even where nothing was taken.
    if (itemLaterOf(view.projections.operation.payload, lineEntityId))
      return records;
    const open: DoneRecord[] = [];
    for (const one of records)
      if (
        (
          await unbilledTaken(
            client,
            view,
            storage,
            company,
            { entityId: button.sourceEntityId, recordId: one.recordId },
            target.lines,
          )
        ).length
      )
        open.push(one);
    return open;
  }
  const line = storage.entities.find((e) => e.entityId === lineEntityId);
  const parent = storage.relations.find(
    (r) => r.relationId === relationId && r.sourceEntityId === lineEntityId,
  );
  const column = (fieldId: string) =>
    line?.columns.find((c) => c.canonicalFieldId === fieldId)?.physicalName;
  if (!line || !parent) throw new Error('The release has no such lines');
  const issuedPrefix =
    JSON.stringify([
      button.sourceEntityId,
      relationId,
      target.documentEntityId,
    ]).slice(0, -1) + ',';
  const { rows: whole } = await client.query<{ id: string }>(
    `SELECT DISTINCT s.supply_key::jsonb->>4 AS id
       FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) s
      WHERE NOT s.released AND s.issued AND s.share_percent IS NULL
        AND jsonb_array_length(s.supply_key::jsonb)=5
        AND NOT coalesce(s.sources->0 ? 'difference', false)`,
    [DOCGEN_CAPABILITY, company, issuedPrefix],
  );
  // STAGE-BILLS-1: a line that is billed can owe the rest of its cost.
  const { difference } = button.rules ?? {};
  const costs = difference && [
    column(difference.expectedFieldId),
    column(difference.actualFieldId),
  ];
  const dearer = !costs
    ? 'false'
    : costs.every((name) => name !== undefined)
      ? `coalesce(${identifier(costs[1]!)} > ${identifier(costs[0]!)}, false)`
      : 'true';
  // LAST-RULES-1: also by what its supplier billed, where nobody typed it; asked
  // of the lines of these records alone.
  const billedDearer = difference?.bought
    ? await withModuleRuntimeRole(client, async () => {
        const { rows: theirs } = await client.query<{ id: string }>(
          `SELECT record_id::text AS id FROM ${recordTable(line)}
            WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL
              AND ${identifier(parent.relationColumn.physicalName)}=ANY($3::uuid[])
              AND record_id=ANY($4::uuid[])`,
          [
            view.tenantId,
            view.environmentId,
            records.map(({ recordId }) => recordId),
            whole.map(({ id }) => id),
          ],
        );
        const { rows: more } = await asRuntime(client, () =>
          client.query<{ id: string }>(
            `SELECT DISTINCT s.sources->0->>'recordId' AS id
               FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) s
              WHERE NOT s.released AND s.issued AND s.sources->0 ? 'difference'`,
            [DOCGEN_CAPABILITY, company, issuedPrefix],
          ),
        );
        return worthALook(
          { client, storage, view, company },
          {
            sourceEntityId: button.sourceEntityId,
            linesRelationId: relationId,
            rules: button.rules,
          },
          theirs.map(({ id }) => id),
          new Set(more.map(({ id }) => id)),
        );
      })
    : [];
  const billedWhole = new Set(whole.map(({ id }) => id));
  for (const id of billedDearer) billedWhole.delete(id);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string }>(
      `SELECT DISTINCT ${identifier(parent.relationColumn.physicalName)}::text AS id
         FROM ${fulfillmentTable(line)}
        WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL
          AND ${identifier(parent.relationColumn.physicalName)}=ANY($3::uuid[])
          AND (NOT record_id=ANY($4::uuid[]) OR ${dearer})`,
      [
        view.tenantId,
        view.environmentId,
        records.map(({ recordId }) => recordId),
        [...billedWhole],
      ],
    ),
  );
  const open = new Set(rows.map(({ id }) => id));
  return records.filter(({ recordId }) => open.has(recordId));
}

/** What slips of this record have out that no live bill or draft holds. */
async function unbilledTaken(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  record: RecordKey,
  lines: DocumentGenerationTakenLines,
): Promise<readonly TakenUnit[]> {
  const billed = new Set(
    (await billedNow(client, view, storage, company, record)).flatMap((row) =>
      row.issued || row.on ? [row.line_id] : [],
    ),
  );
  const held = new Set(
    [...(await takenClaims(client, view, company, record))].flatMap(
      ([lineId, { unitId }]) => (billed.has(lineId) ? [unitId] : []),
    ),
  );
  const units = await takenSource(
    view.projections.operation.payload,
    storage,
    lines,
    [],
    () => new Error('The release has no such slips'),
  ).read(client, company, record.recordId);
  return units.filter(
    (unit) => !held.has(unit.id) && decimalUnits(unit.out) > 0n,
  );
}

const withoutItem = (
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
  source: { readonly entityId: string; readonly recordId: string },
  lineEntityId: string,
) =>
  withModuleRuntimeRole(client, async () => {
    const found = await linesWithoutItem(
      client,
      storage,
      view.projections.operation.payload,
      lineEntityId,
      company,
      source.recordId,
    );
    if (!found.length) return found;
    const standing = await standingOf(
      { client, storage, view, company },
      source,
    );
    return found.filter(
      ({ id }) => !needsNoItem(standing.line(lineEntityId, id)),
    );
  });

/** Their amount at the prices this person may read. */
function openTaken(
  currency: string | null,
  lines: Awaited<ReturnType<typeof readLines>>,
  units: readonly TakenUnit[],
  priceFieldId: string,
  /** STAGE-BILLS-1: why lines wait, those left out that owe nothing now. */
  waitsOf: (ids: ReadonlySet<string>) => readonly string[],
): UnbilledLines {
  let cents = 0n;
  for (const unit of units) {
    const line = lines.find((one) => one.recordId === unit.lineId);
    const amount = line
      ? takenCents(unit, cell(line, priceFieldId))
      : 'noPrice';
    if (typeof amount !== 'bigint') return { status: 'withheld' };
    cents += amount;
  }
  if (cents === 0n) return { status: 'none' };
  if (currency === null) return { status: 'withheld' };
  const open = new Set(units.map(({ lineId }) => lineId));
  const waits = waitsOf(
    new Set(
      lines.flatMap(({ recordId }) => (open.has(recordId) ? [] : [recordId])),
    ),
  );
  return {
    status: 'open',
    amount: `${currency} ${centsText(cents)}`,
    ...(waits.length ? { waits } : {}),
  };
}

/**
 * BILL-LINES-STAGE-1: what the confirmation of a move or of an issue says
 * about the billing of a record. It writes nothing. Whether a line stands on
 * a draft is asked as the press asks it, whoever reads; every number and
 * amount is read under the signed-in person's own rights.
 */
export function unbilledLinesRead(
  pool: Pool,
  queries: Pick<
    SemanticQueryGateway,
    'invoke' | 'previewEligibility' | 'previewOwnRecordsOnly'
  >,
) {
  const reading = async <T>(
    view: RequestRuntimeView,
    read: (client: PoolClient, storage: StorageTargetPayloadV1) => Promise<T>,
  ) => {
    const storage = await storageOf(pool, view);
    return withTrustedRequestCheck(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) => read(client, storage),
    );
  };
  const mayRead = async (
    view: RequestRuntimeView,
    company: string,
    queryIds: readonly string[],
  ) => {
    for (const queryId of queryIds)
      if (
        (await queries.previewEligibility(view, queryId, company)) !==
        'eligible'
      )
        return false;
    return true;
  };
  const anyInShares = (
    view: RequestRuntimeView,
    company: string,
    lines: readonly { readonly recordId: string }[],
  ) =>
    reading(
      view,
      async (client) =>
        !!(
          await client.query(
            'SELECT 1 FROM platform.open_item_shares_of($1,$2::uuid[]) LIMIT 1',
            [company, lines.map((line) => line.recordId)],
          )
        ).rowCount,
    );
  /** Null when a bill or credit of these lines may not be read here. */
  const linesInShares = async (
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
    lines: readonly { readonly recordId: string }[],
  ) => {
    const found = await reading(view, async (client, storage) =>
      sharesOf(
        client,
        view,
        storage,
        company,
        lines.map((line) => line.recordId),
        new Set(
          (await billedNow(client, view, storage, company, record)).flatMap(
            (row) => (row.on ? [row.line_id] : []),
          ),
        ),
      ),
    );
    if (
      !found ||
      !(await mayRead(
        view,
        company,
        found.toldFrom.flatMap((id) => [getOf(id), listOf(id)]),
      ))
    )
      return null;
    const money = await mayRead(view, company, found.moneyFrom.map(listOf));
    return {
      whole: found.whole,
      bills: money
        ? found.bills
        : new Map(
            [...found.bills].map(([line, bills]) => [
              line,
              bills.map((bill) => ({
                ...bill,
                appliedMinor: undefined,
                creditsUsedMinor: 0n,
              })),
            ]),
          ),
    };
  };
  return {
    /**
     * EVERY-LINKED-1: how much of each line is billed so far, for the page of
     * a record whose lines are billed in shares. Under the person's own
     * rights; null when some of it is not theirs to read or cannot be read.
     */
    async shares(
      view: RequestRuntimeView,
      company: string,
      button: DocumentGenerationDeclaration,
      recordId: string,
    ): Promise<readonly LineShares[] | null> {
      try {
        const { target, sourceEntityId } = button;
        if (target.kind !== 'bill' || target.lines.kind !== 'relation')
          return null;
        const { relationId, amountFieldId, share } = target.lines;
        const billLines = invoiceTypes(view).find(
          (issue) => issue.item.entityId === target.documentEntityId,
        )?.item.lines;
        const lineEntityId = relationId
          .replace(':relation.', ':entity.')
          .replace(/_parent$/u, '');
        if (
          !share ||
          !billLines ||
          !(await mayRead(view, company, [
            getOf(sourceEntityId),
            listOf(lineEntityId),
            // What a bill charges is told by its lines.
            ...[getOf(target.documentEntityId), listOf(billLines.entityId)],
          ]))
        )
          return null;
        const record = await readRecord(queries, view, company, {
          entityId: sourceEntityId,
          recordId,
        });
        if (!record) return null;
        const lines = await readLines(
          queries,
          view,
          company,
          lineEntityId,
          relationId,
          recordId,
        );
        const billed = await linesInShares(
          view,
          company,
          { entityId: sourceEntityId, recordId },
          lines,
        );
        if (!billed) return null;
        const storage = await storageOf(pool, view);
        const stateFieldId = stageFieldOf(view, sourceEntityId);
        const stage = stateFieldId && record.values[stateFieldId];
        const cancelled =
          typeof stage === 'string' &&
          cancelledStagesIn(view, storage, sourceEntityId).includes(stage) &&
          // Every button that bills these lines, as each is asked by itself.
          billButtonsOf(view, sourceEntityId).every(
            (one) =>
              one.target.kind !== 'bill' ||
              one.target.lines.kind !== 'relation' ||
              one.target.lines.relationId !== relationId ||
              billStop(
                view,
                one,
                stage,
                firstStageOf(
                  storage.entities.find((e) => e.entityId === sourceEntityId),
                  stateFieldId,
                ),
              ) !== null,
          );
        const number = docgenLineNumberFieldId(lineEntityId);
        return lines.map((line, index) => {
          const deposit =
            share.depositFieldId === undefined
              ? null
              : cell(line, share.depositFieldId);
          const name = Object.entries(line.values).find(
            ([id, value]) =>
              id !== number &&
              typeof value === 'string' &&
              !value.startsWith('northstar.') &&
              /\p{L}/u.test(value),
          )?.[1];
          return {
            lineId: line.recordId,
            name: name ? String(name) : `Line ${String(index + 1)}`,
            currency:
              'code' in target.currency
                ? target.currency.code
                : cell(record, target.currency.fieldId),
            agreedMinor: minorOf(cell(line, amountFieldId)),
            depositMinor: deposit === null ? null : minorOf(deposit),
            bills: billed.bills.get(line.recordId) ?? [],
            whole: billed.whole.get(line.recordId) ?? [],
            ...(cancelled && { cancelled: true as const }),
          };
        });
      } catch {
        return null;
      }
    },

    /**
     * What a button that bills a record's lines has not billed. Anything the
     * person may not read, or that this cannot work out, answers `withheld`,
     * never a smaller amount and never 0. Whole lines, and what confirmed
     * slips took; clocked time is `withheld`, because it has no amount here.
     */
    async lines(
      view: RequestRuntimeView,
      company: string,
      button: DocumentGenerationDeclaration,
      recordId: string,
    ): Promise<UnbilledLines> {
      const left = await this.billable(view, company, button, recordId);
      const { target, sourceEntityId } = button;
      if (
        left.status === 'withheld' ||
        target.kind !== 'bill' ||
        target.lines.kind === 'time'
      )
        return left;
      // LINES-FOLLOW-1: a line without its item is in no amount, and is named.
      const lineEntityId = target.lines.relationId
        .replace(':relation.', ':entity.')
        .replace(/_parent$/u, '');
      try {
        if (!itemLaterOf(view.projections.operation.payload, lineEntityId))
          return left;
        if (
          !(await mayRead(view, company, [
            getOf(sourceEntityId),
            listOf(lineEntityId),
          ]))
        )
          return { status: 'withheld' };
        const unchosen = (
          await reading(view, (client, storage) =>
            withoutItem(
              client,
              view,
              storage,
              company,
              { entityId: sourceEntityId, recordId },
              lineEntityId,
            ),
          )
        ).map(lineWithoutItemName);
        if (!unchosen.length) return left;
        // STAGE-BILLS-1: what waits stays named beside it.
        return left.status === 'open'
          ? { ...left, unchosen }
          : { status: 'open', amount: null, unchosen };
      } catch {
        return { status: 'withheld' };
      }
    },

    /** The amount alone; `lines` says what it leaves out. */
    async billable(
      view: RequestRuntimeView,
      company: string,
      button: DocumentGenerationDeclaration,
      recordId: string,
    ): Promise<UnbilledLines> {
      try {
        const { target, sourceEntityId } = button;
        if (target.kind !== 'bill') return { status: 'withheld' };
        // BILLED-STANDS-1: an agreed price covers it, so nothing is left.
        if (
          !(target.lines.kind === 'relation' && target.lines.share) &&
          (await reading(view, (client, storage) =>
            withModuleRuntimeRole(client, () =>
              agreedPriceOf(
                { client, storage, view, company },
                { entityId: sourceEntityId, recordId },
                target.lines.kind === 'time' ? null : target.lines.relationId,
              ),
            ),
          ))
        )
          return { status: 'none' };
        if (target.lines.kind === 'time') return { status: 'withheld' };
        const { relationId } = target.lines;
        const taken = target.lines.kind === 'taken' ? target.lines : undefined;
        const lineEntityId = relationId
          .replace(':relation.', ':entity.')
          .replace(/_parent$/u, '');
        if (
          !(await mayRead(view, company, [
            getOf(sourceEntityId),
            listOf(lineEntityId),
            getOf(target.documentEntityId),
          ]))
        )
          return { status: 'withheld' };
        const source = { entityId: sourceEntityId, recordId };
        const slips = taken && slipsOf(view, taken);
        if (
          slips &&
          !(await mayRead(
            view,
            company,
            slips.flatMap((id) => [getOf(id), listOf(id)]),
          ))
        )
          return { status: 'withheld' };
        const record = await readRecord(queries, view, company, source);
        if (!record) return { status: 'withheld' };
        const currency =
          'code' in target.currency
            ? target.currency.code
            : cell(record, target.currency.fieldId);
        const every = await readLines(
          queries,
          view,
          company,
          lineEntityId,
          relationId,
          recordId,
        );
        // STAGE-BILLS-1: what the press leaves out, by the one answer it asks.
        const { rules } = button;
        const standing = rules?.marks
          ? await reading(view, (client, storage) =>
              withModuleRuntimeRole(client, () =>
                standingOf({ client, storage, view, company }, source),
              ),
            )
          : null;
        // Not filled in, or two of them: what is owed is not known.
        if (
          standing &&
          (standing.totals.length > 1 ||
            standing.totals.some(
              ({ id, entityId }) =>
                !standing.line(entityId, id)?.amount?.trim(),
            ))
        )
          return { status: 'withheld' };
        const lines = every.filter((line) => {
          const is = standing?.line(lineEntityId, line.recordId);
          return !is || (!is.covered && is.mark !== 'never');
        });
        const waitsOf = (ids: ReadonlySet<string>) =>
          lines.flatMap((line) => {
            const is = standing?.line(lineEntityId, line.recordId);
            return is?.waits && !ids.has(line.recordId)
              ? [BILL_RULE_WORDS.waits(is.name, null, is.waits)]
              : [];
          });
        if (taken)
          return openTaken(
            currency,
            lines,
            await reading(view, (client, storage) =>
              unbilledTaken(client, view, storage, company, source, taken),
            ).then((units) =>
              // Of a line the rules leave out nothing is owed; one that is
              // gone is still not known.
              units.filter(({ lineId }) => {
                const is = standing?.line(lineEntityId, lineId);
                return !is || (!is.covered && is.mark !== 'never');
              }),
            ),
            taken.priceFieldId,
            waitsOf,
          );
        const { amountFieldId, share } =
          target.lines as DocumentGenerationRelationLines;
        if (!lines.length) return { status: 'none' };
        // Also where the button bills whole lines now and shares are left.
        if (share || (await anyInShares(view, company, lines))) {
          const billed = await linesInShares(view, company, source, lines);
          if (!billed) return { status: 'withheld' };
          // The rest of a line is in the currency its bills are in.
          const left = new Map<string | null, bigint>();
          for (const line of lines) {
            const bills = billed.bills.get(line.recordId);
            const open =
              minorOf(cell(line, amountFieldId)) - billedMinor(bills);
            const of = bills?.[0]?.currency ?? currency;
            if (open > 0n && !billed.whole.has(line.recordId))
              left.set(of, (left.get(of) ?? 0n) + open);
          }
          if (!left.size) return { status: 'none' };
          return left.has(null)
            ? { status: 'withheld' }
            : {
                status: 'open',
                amount: [...left]
                  .map(([of, open]) => `${of!} ${centsText(open)}`)
                  .join(' and '),
              };
        }
        const prefix = billKeyPrefix(button, target, recordId);
        const standingRows = (
          await reading(view, (client, storage) =>
            billedNow(client, view, storage, company, source),
          )
        ).filter(
          (row) => row.supply_key?.startsWith(prefix) && (row.issued || row.on),
        );
        const differenceOn = (row: (typeof standingRows)[number]) =>
          (row.sources[0] as { difference?: { cents: string } } | undefined)
            ?.difference;
        const billed = new Set(
          standingRows
            .filter((row) => !differenceOn(row))
            .map((row) => row.sources[0]!.recordId),
        );
        // LINES-FOLLOW-1: a line without its item owes nothing yet, neither its
        // amount nor a difference.
        const unchosen = new Set(
          (itemLaterOf(view.projections.operation.payload, lineEntityId)
            ? await reading(view, (client, storage) =>
                withoutItem(
                  client,
                  view,
                  storage,
                  company,
                  source,
                  lineEntityId,
                ),
              )
            : []
          ).map(({ id }) => id),
        );
        // STAGE-BILLS-1: what costs came in higher and is on no bill yet.
        const [costs, nameFieldId] = rules?.difference?.bought
          ? await reading(
              view,
              async (client, storage) =>
                [
                  await withModuleRuntimeRole(client, () =>
                    boughtCosts(
                      { client, storage, view, company },
                      { sourceEntityId, linesRelationId: relationId, rules },
                      lines.map((line) => line.recordId),
                    ),
                  ),
                  // The text a line is known by, as this person may read it.
                  storage.entities
                    .find((e) => e.entityId === lineEntityId)
                    ?.columns.find(
                      (c) =>
                        c.fieldContract.fieldKind === 'textFieldType' &&
                        c.canonicalFieldId !==
                          docgenLineNumberFieldId(lineEntityId),
                    )?.canonicalFieldId,
                ] as const,
            )
          : [undefined, undefined];
        // What was credited of it to the customer was not charged.
        const charged = costs
          ? await reading(view, (client, storage) =>
              withModuleRuntimeRole(client, () =>
                chargedOn(
                  { client, storage, view, company },
                  standingRows.filter((row) => row.issued) as never,
                ),
              ),
            )
          : new Map<string, ChargedOn>();
        let byBill = false;
        const says: string[] = [];
        const goneFor: { recordId: string; name: string; agreed: boolean }[] =
          [];
        const more = lines.reduce((sum, line) => {
          const { difference } = rules ?? {};
          if (
            !difference ||
            unchosen.has(line.recordId) ||
            standing?.line(lineEntityId, line.recordId)?.waits
          )
            return sum;
          const of = (id: string) => {
            const value = cell(line, id);
            return value === null ? null : minorOf(value);
          };
          const typed = of(difference.actualFieldId);
          const cost = costs?.get(line.recordId);
          const agreed =
            standing?.line(lineEntityId, line.recordId)?.mark === 'agreed';
          const came = differenceOf(difference, {
            price: of(amountFieldId),
            expected: of(difference.expectedFieldId),
            typed,
            bought: cost,
            agreed,
            currency,
          });
          const { owed } = came;
          const name =
            (nameFieldId && cell(line, nameFieldId)) || 'A line of it';
          if (cost && came.priced) {
            if (came.toCome)
              says.push(
                BILL_RULE_WORDS.toCome(
                  name,
                  `${currency ?? ''} ${centsText(came.toCome)}`.trim(),
                ),
              );
            if (came.mayCome) says.push(BILL_RULE_WORDS.mayCome(name));
            if (cost.passedOver) says.push(BILL_RULE_WORDS.passedOver(name));
          }
          if (costs && came.priced && came.actual === null && !came.why)
            goneFor.push({ recordId: line.recordId, name, agreed });
          const before = charged.get(line.recordId);
          const done = standingRows.reduce(
            (cents, row) =>
              row.sources[0]!.recordId === line.recordId &&
              !(before && row.issued)
                ? cents + BigInt(differenceOn(row)?.cents ?? '0')
                : cents,
            before?.counts ?? 0n,
          );
          if (owed === null || owed <= done) return sum;
          byBill ||= typed === null;
          if (before?.credited)
            says.push(
              BILL_RULE_WORDS.billedAgain(
                name,
                `${currency ?? ''} ${centsText(before.credited)}`.trim(),
              ),
            );
          return sum + owed - done;
        }, 0n);
        const back = goneFor.flatMap(({ recordId: id, name, agreed }) => {
          const cents = charged.get(id)?.stands;
          return cents
            ? [
                BILL_RULE_WORDS[agreed ? 'agreedSince' : 'billTakenBack'](
                  name,
                  `${currency ?? ''} ${centsText(cents)}`.trim(),
                ),
              ]
            : [];
        });
        // As at the press: who may not read what suppliers billed is not told
        // what it makes, only that there is something.
        const kept =
          (byBill || says.length > 0 || back.length > 0) &&
          (
            await boughtUnread(
              view,
              queries,
              company,
              await reading(view, (_, storage) =>
                Promise.resolve(
                  boughtReads(
                    { storage, view },
                    { sourceEntityId, linesRelationId: relationId, rules },
                  ),
                ),
              ),
            )
          ).length > 0;
        const told = kept
          ? back.length
            ? [BILL_RULE_WORDS.billTakenBackPlain]
            : []
          : [...says, ...back];
        const waits = waitsOf(billed);
        const beside = {
          ...(waits.length ? { waits } : {}),
          ...(told.length ? { says: told } : {}),
        };
        if (kept && byBill)
          return { status: 'open', amount: null, kept: true, ...beside };
        // The press skips a blank or zero line and refuses a negative one.
        const open = lines
          .filter(
            (line) =>
              !billed.has(line.recordId) && !unchosen.has(line.recordId),
          )
          .map((line) => decimalUnits(cell(line, amountFieldId) ?? '0'))
          .concat(decimalUnits(centsText(more).replaceAll(',', '')))
          .filter((units) => units > 0n);
        if (!open.length)
          return back.length
            ? { status: 'open', amount: null, ...beside }
            : { status: 'none' };
        if (currency === null) return { status: 'withheld' };
        return {
          status: 'open',
          amount: `${currency} ${money(
            open.reduce((sum, units) => sum + units, 0n),
            2,
          )}`,
          ...beside,
        };
      } catch {
        return { status: 'withheld' };
      }
    },

    /**
     * SMALL-GAPS-275: the records in the stages the owner calls done that this
     * button has not billed in full, the one that got there first on top. Every
     * record and amount is read under the person's own rights; without them
     * nothing is told, not even how many there are. More of them than one read
     * works out, or no time left, is said and nothing is told of any.
     */
    async ready(
      view: RequestRuntimeView,
      company: string,
      button: DocumentGenerationDeclaration,
      {
        most = Infinity,
        remaining = () => Infinity,
      }: { readonly most?: number; readonly remaining?: () => number } = {},
    ): Promise<ReadyLines> {
      const { target, sourceEntityId, readyStateIds } = button;
      if (
        target.kind !== 'bill' ||
        target.lines.kind === 'time' ||
        !readyStateIds?.length ||
        !(await mayRead(view, company, [
          getOf(sourceEntityId),
          listOf(sourceEntityId),
          listOf(
            target.lines.relationId
              .replace(':relation.', ':entity.')
              .replace(/_parent$/u, ''),
          ),
          getOf(target.documentEntityId),
        ]))
      )
        return { status: 'withheld' };
      const { found, waiting, customerEntityId } = await reading(
        view,
        async (client, storage) => {
          const inStages = async (states: readonly string[]) =>
            maybeOpen(
              client,
              view,
              storage,
              company,
              button,
              await recordsInStages(
                client,
                view,
                storage,
                company,
                sourceEntityId,
                states,
                target.counterpartyRelationId,
              ),
            );
          const done = await inStages(readyStateIds);
          // STAGE-BILLS-1: a record with a line that waits is looked at in
          // every live stage, so nothing that waits is ever forgotten.
          const known = new Set(done.map(({ recordId }) => recordId));
          const others = button.rules?.marks?.waits
            ? (
                await inStages(
                  (liveStagesIn(view, storage, sourceEntityId) ?? []).filter(
                    (state) => !readyStateIds.includes(state),
                  ),
                )
              ).filter(({ recordId }) => !known.has(recordId))
            : [];
          return {
            waiting: new Set(others.map(({ recordId }) => recordId)),
            found: [...done, ...others],
            customerEntityId: storage.relations.find(
              (r) => r.relationId === target.counterpartyRelationId,
            )!.targetEntityId,
          };
        },
      );
      const workOut = async (one: DoneRecord) => {
        let record: SemanticRecordDto | null;
        try {
          record = await readRecord(queries, view, company, {
            entityId: sourceEntityId,
            recordId: one.recordId,
          });
        } catch {
          return { ...one, record: null, amount: null, untold: true as const };
        }
        // Not this person's to read: not even that it is there.
        if (!record) return null;
        const left = await this.lines(view, company, button, one.recordId);
        const early = waiting.has(one.recordId);
        if (left.status === 'withheld' && !early)
          return {
            ...one,
            record,
            amount: null,
            untold: true as const,
          };
        return left.status === 'open' && (!early || left.waits)
          ? {
              ...one,
              record,
              amount: left.amount,
              ...(left.unchosen && { unchosen: left.unchosen }),
              ...(left.waits && { waits: left.waits }),
              ...(left.says && { says: left.says }),
              ...(left.kept && {
                untold: true as const,
                open: true as const,
              }),
              // It is not done: it is here for what waits.
              ...(early && { since: null }),
            }
          : null;
      };
      const rows: ReadyLine[] = [];
      for (let at = 0; at < found.length; at += READY_AT_ONCE) {
        if (at >= most || remaining() <= 1) return { status: 'tooMany' };
        const some = await Promise.all(
          found.slice(at, at + READY_AT_ONCE).map(workOut),
        );
        rows.push(...some.filter((one) => one !== null));
      }
      const asked = [
        ...new Set(rows.flatMap(({ customer }) => customer ?? [])),
      ];
      const names = new Map(
        (
          await Promise.all(
            Array.from({ length: READY_AT_ONCE }, (_, part) =>
              readRecordLabels(
                queries,
                view,
                customerEntityId,
                asked.filter((_, at) => at % READY_AT_ONCE === part),
                company,
              ),
            ),
          )
        ).flatMap((part) => [...part]),
      );
      return {
        status: 'read',
        rows: rows.map(({ customer, ...row }) => ({
          ...row,
          customer: (customer && names.get(customer)) || null,
        })),
      };
    },

    /** BILLED-STANDS-1: what is not billed of the agreed prices of a record
     * that this move closes, or of what belongs to it. */
    async rest(
      view: RequestRuntimeView,
      company: string,
      record: RecordKey,
      move: {
        readonly from: string;
        readonly to: string;
        readonly cancels: boolean;
      },
    ): Promise<RestAsked> {
      try {
        const { asked, reads } = await reading(view, (client, storage) =>
          withModuleRuntimeRole(client, () =>
            restAsked({ client, storage, view, company }, record, move),
          ),
        );
        return (await opensEach(reads, (id) => mayRead(view, company, [id])))
          ? asked
          : { status: 'withheld' };
      } catch {
        return { status: 'withheld' };
      }
    },

    /** BILLED-STANDS-1: the buttons of a record that put lines on a draft which
     * is still there, also where the record changed since: Issue then says to
     * press the button. */
    async drafted(
      view: RequestRuntimeView,
      company: string,
      record: RecordKey,
    ): Promise<readonly string[]> {
      const blockId = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).flatMap((o) =>
        o.lifecycle === 'active' &&
        'timeClock' in o &&
        o.timeClock?.entityId === record.entityId
          ? [o.timeClock.blockId]
          : [],
      )[0];
      return reading(view, async (client, storage) => {
        const found: string[] = [];
        for (const button of billButtonsOf(view, record.entityId)) {
          const { target, operationId } = button;
          if (target.kind !== 'bill') continue;
          const issue = invoiceTypes(view).find(
            ({ item }) => item.entityId === target.documentEntityId,
          );
          const prefix =
            target.lines.kind === 'time'
              ? blockId &&
                timeSupplyKeyPrefix(record.entityId, blockId, record.recordId)
              : billKeyPrefix(button, target, record.recordId);
          if (!issue || !prefix) continue;
          const { rows } = await client.query<{
            line_id: string;
            line_revision: string;
          }>(
            `SELECT line_id::text, line_revision::text
               FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)
              WHERE NOT released AND NOT issued`,
            [DOCGEN_CAPABILITY, company, prefix],
          );
          const now = await suppliedLineStates(
            client,
            storage,
            issue,
            { tenantId: view.tenantId, environmentId: view.environmentId },
            rows.map((row) => row.line_id),
            suppliedClaims(view, rows),
          );
          if (
            [...now.values()].some(
              (line) =>
                line.company === company &&
                line.documentDraft &&
                !line.documentArchived &&
                !line.archived,
            )
          )
            found.push(operationId);
        }
        return found;
      });
    },

    /** The live drafts of a record that can be issued in some stages only. */
    async drafts(
      view: RequestRuntimeView,
      company: string,
      record: RecordKey,
    ): Promise<readonly LimitedDraft[]> {
      const items = new Map<
        string,
        {
          item: OpenItemIssueBinding['item'];
          lines: string[];
          holds: Set<string>[];
        }
      >();
      const { rows, live } = await reading(view, async (client, storage) => ({
        rows: await billedNow(client, view, storage, company, record),
        live: liveStagesIn(view, storage, record.entityId),
      }));
      for (const row of rows) {
        if (!row.on) continue;
        const of = items.get(row.item_id) ?? {
          item: row.on.item,
          lines: [],
          holds: [],
        };
        items.set(row.item_id, of);
        of.lines.push(row.line_id);
        // One of a button without stages is held to those not called off.
        const states =
          row.hold?.recordId === record.recordId
            ? row.hold.states
            : row.header_fence?.length
              ? live
              : null;
        if (states) of.holds.push(new Set(states));
      }
      const drafts: LimitedDraft[] = [];
      for (const [recordId, { item, lines, holds }] of items) {
        if (!holds.length) continue;
        const states = [...holds[0]!].filter((state) =>
          holds.every((hold) => hold.has(state)),
        );
        const shown = async (): Promise<LimitedDraft['shown']> => {
          const { entityId, relationId, amountFieldId } = item.lines!;
          if (
            !(await mayRead(view, company, [
              getOf(item.entityId),
              listOf(entityId),
            ]))
          )
            return 'withheld';
          const invoice = await readRecord(queries, view, company, {
            entityId: item.entityId,
            recordId,
          });
          const currency = invoice && cell(invoice, item.currencyFieldId);
          const mine = (
            await readLines(
              queries,
              view,
              company,
              entityId,
              relationId,
              recordId,
            )
          ).filter((line) => lines.includes(line.recordId));
          const amounts = mine.map((line) => cell(line, amountFieldId));
          if (
            !currency ||
            mine.length !== lines.length ||
            amounts.includes(null)
          )
            return 'withheld';
          return {
            number: cell(invoice, item.numberFieldId),
            amount: `${currency} ${money(
              amounts.reduce((sum, value) => sum + decimalUnits(value!), 0n),
              item.scale,
            )}`,
          };
        };
        drafts.push({
          states,
          shown: await shown().catch(() => 'withheld' as const),
        });
      }
      return drafts;
    },

    /**
     * The records an invoice bills, each with its stage now and, for every
     * button that put lines on it, the stages stored with those lines. Once
     * Issue was `refused`, also what is no longer as it was drafted.
     */
    async sources(
      view: RequestRuntimeView,
      company: string,
      invoice: RecordKey,
      refused = false,
    ): Promise<DraftContent> {
      return reading(view, async (client, storage) => {
        const { rows } = await client.query<
          StoredLine & { counterparty_id: string; currency: string }
        >(
          `SELECT o.line_id::text, o.line_revision::text, o.issued, f.header_fence, f.hold, o.sources,
                  o.counterparty_id::text, o.currency
             FROM platform.open_item_supplied_of($1) o
             JOIN platform.open_item_supplied_fences($1) f USING (line_id)
            WHERE NOT o.released AND o.legal_entity_id=$2`,
          [invoice.recordId, company],
        );
        const types = invoiceTypes(view);
        const item = types.find(
          (issue) => issue.item.entityId === invoice.entityId,
        )?.item;
        if (!rows.length || !item)
          return { records: [], typed: false, readdressed: false };
        // Earlier claims did not store their document type. A matching ID
        // on another kind of bill must not show that bill's sources here.
        const bills = await withModuleRuntimeRole(client, () =>
          suppliedBills(
            client,
            storage,
            types,
            company,
            rows.map(({ line_id }) => line_id),
          ),
        );
        if (
          rows.some(
            ({ line_id }) =>
              bills.get(line_id)?.binding.item.entityId !== invoice.entityId,
          )
        )
          return { records: [], typed: false, readdressed: false };
        const changed = new Set(
          (refused ? await asDrafted(client, view, storage, company, rows) : [])
            .filter((row) => !row.on)
            .map((row) => row.line_id),
        );
        const records = new Map<
          string,
          RecordKey & { lines: Map<string, SuppliedHold | null> }
        >();
        for (const row of rows) {
          const { entityId, recordId } = billedFrom(row);
          const key = `${entityId} ${recordId}`;
          const of = records.get(key) ?? {
            entityId,
            recordId,
            lines: new Map<string, SuppliedHold | null>(),
          };
          records.set(key, of);
          of.lines.set(row.line_id, row.hold);
        }
        const clocks = parsePinnedOperationCatalog(
          view.projections.operation.payload,
        ).flatMap((o) =>
          o.lifecycle === 'active' && 'timeClock' in o && o.timeClock
            ? [o.timeClock]
            : [],
        );
        const found: DraftSource[] = [];
        for (const { entityId, recordId, lines } of records.values()) {
          // The button whose key a line has is the one that drafted it, and
          // only one that bills onto this type of invoice takes it off again.
          const madeBy = new Map<string, string>();
          const blockId = clocks.find((c) => c.entityId === entityId)?.blockId;
          const keys = [
            ...billButtonsOf(view, entityId).flatMap((button) => {
              const { target, operationId } = button;
              if (
                target.kind !== 'bill' ||
                target.documentEntityId !== invoice.entityId
              )
                return [];
              const prefix =
                target.lines.kind === 'time'
                  ? blockId && timeSupplyKeyPrefix(entityId, blockId, recordId)
                  : billKeyPrefix(button, target, recordId);
              return prefix ? [{ operationId, prefix }] : [];
            }),
            ...collectButtonsOf(view, invoice.entityId, entityId).map(
              ({ operationId }) => ({
                operationId,
                prefix: collectSupplyKeyPrefix(entityId),
              }),
            ),
          ];
          for (const { operationId, prefix } of keys) {
            const made = await client.query<{ line_id: string }>(
              `SELECT line_id::text FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)
                WHERE item_id=$4 AND NOT released`,
              [DOCGEN_CAPABILITY, company, prefix, invoice.recordId],
            );
            for (const { line_id } of made.rows)
              if (lines.has(line_id)) madeBy.set(line_id, operationId);
          }
          const parts = new Map<string, DraftSource['parts'][number]>();
          const live = liveStagesIn(view, storage, entityId);
          for (const [lineId, hold] of lines) {
            const part = {
              operationId: madeBy.get(lineId) ?? null,
              states: hold?.recordId === recordId ? hold.states : live,
              changed: changed.has(lineId),
            };
            parts.set(JSON.stringify(part), part);
          }
          const stageField =
            [...lines.values()].find((hold) => hold)?.fieldId ??
            stageFieldOf(view, entityId);
          found.push({
            entityId,
            recordId,
            stage: stageField
              ? ((
                  await storedNow(
                    client,
                    view,
                    storage,
                    company,
                    entityId,
                    [recordId],
                    [stageField],
                  )
                )
                  .get(recordId)
                  ?.cells.get(stageField) ?? null)
              : null,
            parts: [...parts.values()],
          });
        }
        const now =
          refused && item
            ? (
                await storedNow(
                  client,
                  view,
                  storage,
                  company,
                  item.entityId,
                  [invoice.recordId],
                  [item.counterpartyRelationId, item.currencyFieldId],
                )
              ).get(invoice.recordId)?.cells
            : undefined;
        return {
          records: found,
          typed:
            !!item?.lines &&
            (await hasTypedLine(
              client,
              view,
              storage,
              item.lines,
              company,
              invoice.recordId,
              rows.map((row) => row.line_id),
            )),
          readdressed:
            !!now &&
            !!item &&
            rows.some(
              (row) =>
                row.counterparty_id !== now.get(item.counterpartyRelationId) ||
                row.currency !== now.get(item.currencyFieldId),
            ),
        };
      });
    },
  };
}
