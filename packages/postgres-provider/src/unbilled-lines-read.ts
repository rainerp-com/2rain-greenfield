import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  collectSupplyKeyPrefix,
  DOCGEN_CAPABILITY,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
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
  stageFieldOf,
} from '../../runtime/src/bill-stages.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { billKeyPrefix } from './docgen-bill.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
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
          AND archived_at IS NULL`,
      [view.tenantId, view.environmentId, [...new Set(recordIds)]],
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
  invoiceId: string,
  supplied: readonly string[],
): Promise<boolean> {
  const entity = storage.entities.find((e) => e.entityId === lines.entityId);
  const parent = storage.relations.find(
    (x) =>
      x.relationId === lines.relationId && x.sourceEntityId === lines.entityId,
  );
  if (!entity || !parent) throw new Error('The release has no such lines');
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ typed: boolean }>(
      `SELECT EXISTS (SELECT FROM ${fulfillmentTable(entity)}
         WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL
           AND ${identifier(parent.relationColumn.physicalName)}=$3
           AND record_id<>ALL($4::uuid[])) AS typed`,
      [view.tenantId, view.environmentId, invoiceId, [...supplied]],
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
      WHERE f.line_id = o.line_id AND NOT o.released
        AND o.line_id IN (SELECT line_id FROM mine)
      ORDER BY 2, 1`,
    [
      DOCGEN_CAPABILITY,
      company,
      record.entityId,
      record.recordId,
      [keyPrefix(record.entityId), keyPrefix('$time', record.entityId)],
    ],
  );
  return asDrafted(client, view, storage, rows);
}

/** Of supplied lines, `on` which live draft each still is as drafted. */
async function asDrafted(
  client: PoolClient,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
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
    ))
      if (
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
      if (key !== undefined) of.keys.add(key);
    }
  const now = new Map<string, Awaited<ReturnType<typeof storedNow>>>();
  for (const [entityId, { ids, keys }] of asked)
    now.set(
      entityId,
      await storedNow(client, view, storage, entityId, ids, [...keys]),
    );
  return rows.map((row) => {
    const same =
      row.sources.every(({ entityId, recordId, revision }) => {
        const found = now.get(entityId)?.get(recordId);
        return (
          !!found && (revision === undefined || found.revision === revision)
        );
      }) &&
      (row.header_fence ?? []).every(
        ({ entityId, recordId, key, value }) =>
          now.get(entityId)?.get(recordId)?.cells.get(key) === value,
      );
    return { ...row, on: (same && on.get(row.line_id)) || null };
  });
}

/**
 * BILL-LINES-STAGE-1: what the confirmation of a move or of an issue says
 * about the billing of a record. It writes nothing. Whether a line stands on
 * a draft is asked as the press asks it, whoever reads; every number and
 * amount is read under the signed-in person's own rights.
 */
export function unbilledLinesRead(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>,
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
  return {
    /**
     * What a button that bills a record's lines has not billed. Anything the
     * person may not read, or that this cannot work out, answers `withheld`,
     * never a smaller amount and never 0. A line source other than whole
     * lines is `withheld` until its own reader joins here.
     */
    async lines(
      view: RequestRuntimeView,
      company: string,
      button: DocumentGenerationDeclaration,
      recordId: string,
    ): Promise<UnbilledLines> {
      try {
        const { target, sourceEntityId } = button;
        if (target.kind !== 'bill' || target.lines.kind !== 'relation')
          return { status: 'withheld' };
        const { relationId, amountFieldId } = target.lines;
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
        const record = await readRecord(queries, view, company, source);
        if (!record) return { status: 'withheld' };
        const currency =
          'code' in target.currency
            ? target.currency.code
            : cell(record, target.currency.fieldId);
        const lines = await readLines(
          queries,
          view,
          company,
          lineEntityId,
          relationId,
          recordId,
        );
        const prefix = billKeyPrefix(button, target, recordId);
        const billed = new Set(
          (
            await reading(view, (client, storage) =>
              billedNow(client, view, storage, company, source),
            )
          )
            .filter(
              (row) =>
                row.supply_key?.startsWith(prefix) && (row.issued || row.on),
            )
            .map((row) => row.sources[0]!.recordId),
        );
        // The press skips a blank or zero line and refuses a negative one.
        const open = lines
          .filter((line) => !billed.has(line.recordId))
          .map((line) => decimalUnits(cell(line, amountFieldId) ?? '0'))
          .filter((units) => units > 0n);
        if (!open.length) return { status: 'none' };
        if (currency === null) return { status: 'withheld' };
        return {
          status: 'open',
          amount: `${currency} ${money(
            open.reduce((sum, units) => sum + units, 0n),
            2,
          )}`,
        };
      } catch {
        return { status: 'withheld' };
      }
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
      for (const row of await reading(view, (client, storage) =>
        billedNow(client, view, storage, company, record),
      )) {
        if (!row.on) continue;
        const of = items.get(row.item_id) ?? {
          item: row.on.item,
          lines: [],
          holds: [],
        };
        items.set(row.item_id, of);
        of.lines.push(row.line_id);
        if (row.hold?.recordId === record.recordId)
          of.holds.push(new Set(row.hold.states));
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
            WHERE NOT o.released`,
          [invoice.recordId],
        );
        if (!rows.length)
          return { records: [], typed: false, readdressed: false };
        const item = invoiceTypes(view).find(
          (issue) => issue.item.entityId === invoice.entityId,
        )?.item;
        const changed = new Set(
          (refused ? await asDrafted(client, view, storage, rows) : [])
            .filter((row) => !row.on)
            .map((row) => row.line_id),
        );
        const records = new Map<
          string,
          RecordKey & { lines: Map<string, SuppliedHold | null> }
        >();
        for (const row of rows) {
          const { entityId, recordId } =
            row.header_fence?.[0] ?? row.sources[0]!;
          const of = records.get(recordId) ?? {
            entityId,
            recordId,
            lines: new Map<string, SuppliedHold | null>(),
          };
          records.set(recordId, of);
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
                target.lines.kind === 'relation'
                  ? billKeyPrefix(button, target, recordId)
                  : blockId && timeSupplyKeyPrefix(entityId, blockId, recordId);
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
          for (const [lineId, hold] of lines) {
            const part = {
              operationId: madeBy.get(lineId) ?? null,
              states: hold?.recordId === recordId ? hold.states : null,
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
