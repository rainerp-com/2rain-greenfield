import { randomUUID } from 'node:crypto';

import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  BAND_TABLE_ROW_CAP,
  billableCents,
  collectSourceDigest,
  collectSupplyKey,
  collectSupplyKeyPrefix,
  DOCGEN_CAPABILITY,
  DOCGEN_COLLECT_CAP,
  type DocumentGenerationBillableSource,
  type DocumentGenerationCollectTarget,
  type DocumentGenerationDeclaration,
  selectBand,
  type BandRow,
} from '../../canonical-model/src/document-generation.js';
import { TAX_CODE_PATTERN } from '../../canonical-model/src/document-tax.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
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
 * BILLABLE-SOURCES-1: one press on a DRAFT invoice collects every open
 * billable record of the declared record types for the invoice's stored
 * customer, currency and company, earned inside the invoice's stored period,
 * one invoice line per record, through the open-item core's supply API, in
 * one transaction:
 *
 * 1. the invoice key, then the customer key (tenant, environment, company,
 *    customer), serialize presses: two invoices of one customer never race
 *    for the same record (the consume-once index refuses it regardless);
 * 2. the candidates: per type, the live records of the invoice's company
 *    linked to its customer, in a billable state, in its currency, earned in
 *    the period; their price read from the record or from the record it
 *    links to (a company-owned price record only in the same company);
 * 3. review: a record with a live (not released) consume-once row on any
 *    invoice is already billed; a draft row on THIS invoice whose record
 *    moved, left the candidates, or whose line or digest moved is withdrawn
 *    (and re-drafted while still a candidate);
 * 4. a press always commits its withdrawals (as Bill): when the draft part
 *    refuses, nothing is drafted and the refusals are named;
 * 5. write: the lines onto this invoice (the core refuses a non-draft, or a
 *    changed customer, currency or company), then each collected record FOR
 *    SHARE at the revision read and the invoice at the reviewed revision,
 *    then the supplied rows after the receipt (consume_once, the record's
 *    customer/currency/company fence, its billable states as the hold, its
 *    earned day).
 *
 * The amount is quantity x price, rounded half-even to the cent
 * (`billableCents`); the open-item core posts exactly the line amounts. A
 * price read through a link is the price at the press: changing it later does
 * not hold the invoice (press again to re-read it after withdrawing).
 */
type Entity = StorageTargetPayloadV1['entities'][number];

function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

const STALE = 'Something changed while you were collecting; try again.';
/** Microseconds in an hour: a measured duration is billed in hours. */
const MICROS_PER_HOUR = 3_600_000_000n;

interface Candidate {
  readonly src: DocumentGenerationBillableSource;
  readonly entity: Entity;
  readonly recordId: string;
  readonly revision: string;
  readonly name: string | null;
  readonly cells: Record<string, string | null>;
}

interface SuppliedRow {
  readonly line_id: string;
  readonly item_id: string;
  readonly line_revision: string;
  readonly sources: readonly {
    entityId: string;
    recordId: string;
    revision: number;
  }[];
  readonly declaration_digest: string | null;
  readonly issued: boolean;
  readonly released: boolean;
}

export async function executeCollect(
  ctx: PostgresCapabilityOperationExecutorContext,
  r: RegisteredCapabilityOperationExecutionRequest,
  generation: DocumentGenerationDeclaration,
  collect: DocumentGenerationCollectTarget,
  storage: StorageTargetPayloadV1,
  company: string,
  invoiceId: string,
  expectedRevision: number,
  unbound: () => Error,
): Promise<SemanticOperationResultEnvelope> {
  const entityOf = (entityId: string): Entity => {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity) throw unbound();
    return entity;
  };
  const columnOf = (entity: Entity, key: string): string | undefined => {
    const name =
      entity.columns.find((c) => c.canonicalFieldId === key)?.physicalName ??
      entity.derivedStateFields.find((d) => d.fieldId === key)?.physicalName ??
      storage.relations.find(
        (x) => x.relationId === key && x.sourceEntityId === entity.entityId,
      )?.relationColumn.physicalName;
    return name === undefined ? undefined : identifier(name);
  };
  const column = (entity: Entity, key: string) => {
    if (key === '$company') return identifier(entity.legalEntity!.column);
    const found = columnOf(entity, key);
    if (!found) throw unbound();
    return found;
  };
  const catalog = parsePinnedOperationCatalog(
    r.view.projections.operation.payload,
  );
  const issue = catalog
    .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
    .find(
      (binding) =>
        isOpenItemIssue(binding) &&
        binding.item.entityId === generation.sourceEntityId,
    );
  if (!isOpenItemIssue(issue) || !issue.item.lines) throw unbound();
  const item = issue.item;
  const invoice = entityOf(item.entityId);
  if (!invoice.legalEntity) throw unbound();
  const invoiceCells: readonly (readonly [string, string])[] = [
    ['state', column(invoice, item.stateFieldId)],
    ['party', column(invoice, item.counterpartyRelationId)],
    ['currency', column(invoice, item.currencyFieldId)],
    ['from', column(invoice, collect.periodFromFieldId)],
    ['to', column(invoice, collect.periodToFieldId)],
  ];
  const json = (cells: readonly (readonly [string, string])[]) =>
    `jsonb_build_object(${cells.map(([k, c]) => `'${k}', ${c}::text`).join(',')})`;
  // Each billable type: its table, the columns a press reads and fences.
  const plans = collect.sources.map((src) => {
    const entity = entityOf(src.entityId);
    if (!entity.legalEntity) throw unbound();
    const stateFieldId = sourceStateFieldId(
      r.view.projections.operation.payload,
      entity.entityId,
    );
    if (stateFieldId === undefined) throw unbound();
    const priced =
      src.price.kind === 'linked'
        ? (() => {
            const relation = storage.relations.find(
              (x) =>
                x.relationId ===
                (src.price as { relationId: string }).relationId,
            );
            if (!relation) throw unbound();
            return {
              entity: entityOf(relation.targetEntityId),
              link: column(entity, relation.relationId),
            };
          })()
        : undefined;
    const quantity =
      src.quantity.kind === 'field'
        ? `s.${column(entity, src.quantity.fieldId)}`
        : `((extract(epoch FROM s.${column(entity, src.quantity.endFieldId)}) - extract(epoch FROM s.${column(entity, src.quantity.startFieldId)})) * 1000000)::numeric(38,0)`;
    // RATED-SOURCES-1: a band price is looked up after the read (below);
    // the record contributes the number that picks the band and its keys.
    const band = src.price.kind === 'band' ? src.price : undefined;
    const price = band
      ? undefined
      : priced
        ? `p.${column(priced.entity, (src.price as { fieldId: string }).fieldId)}`
        : `s.${column(entity, (src.price as { fieldId: string }).fieldId)}`;
    const taxFieldId =
      src.taxCode && 'fieldId' in src.taxCode ? src.taxCode.fieldId : undefined;
    const cells: (readonly [string, string])[] = [
      ['quantity', `(${quantity})`],
      ...(price === undefined ? [] : [['price', `(${price})`] as const]),
      ...(band?.measureFieldId
        ? [['measure', `(s.${column(entity, band.measureFieldId)})`] as const]
        : []),
      ...(band?.match ?? []).map(
        (m, k) =>
          [`key${String(k)}`, `(s.${column(entity, m.recordKey)})`] as const,
      ),
      ['earned', `(s.${column(entity, src.earnedFieldId)})`],
      ...(taxFieldId
        ? [['tax', `(s.${column(entity, taxFieldId)})`] as const]
        : []),
      ...(src.copy ?? []).map(
        (m, k) =>
          [`copy${String(k)}`, `(s.${column(entity, m.from)})`] as const,
      ),
      ...fenceKeys(src).map(
        (key) => [`fence:${key}`, `(s.${column(entity, key)})`] as const,
      ),
    ];
    const name = entity.columns.find(
      (c) => c.fieldContract.fieldKind === 'textFieldType',
    )?.physicalName;
    return {
      src,
      entity,
      stateFieldId,
      state: column(entity, stateFieldId),
      party: column(entity, src.counterpartyRelationId),
      currency:
        'fieldId' in src.currency
          ? column(entity, src.currency.fieldId)
          : undefined,
      earned: column(entity, src.earnedFieldId),
      priced,
      cells,
      name: name === undefined ? undefined : identifier(name),
      digest: collectSourceDigest(src),
      band: band && {
        decl: band,
        table: entityOf(band.tableEntityId),
        numericKeys: (band.match ?? []).map((m) => {
          const tableEntity = entityOf(band.tableEntityId);
          const kind = tableEntity.columns.find(
            (c) => c.canonicalFieldId === m.tableKey,
          )?.fieldContract.fieldKind;
          return (
            kind === 'integerFieldType' || kind === 'exactDecimalFieldType'
          );
        }),
      },
    };
  });
  const scope = [r.context.tenantId, r.context.environmentId] as const;
  const tenantScope = {
    tenantId: r.context.tenantId,
    environmentId: r.context.environmentId,
  };
  const blank = (v: string | null | undefined) =>
    v === null || v === undefined || v === '' ? null : v;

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
      const lock = (key: readonly string[]) =>
        client.query(
          "SELECT pg_advisory_xact_lock(hashtextextended('northstar.docgen.collect:' || $1, 0))",
          [JSON.stringify([...scope, company, ...key])],
        );
      // 1. The invoice key, then (once its customer is read) the customer key.
      await lock([item.entityId, invoiceId]);
      const head = (
        await withModuleRuntimeRole(client, () =>
          client.query<{
            revision: string;
            cells: Record<string, string | null>;
          }>(
            `SELECT revision::text AS revision, ${json(invoiceCells)} AS cells
               FROM ${fulfillmentTable(invoice)}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                AND ${identifier(invoice.legalEntity!.column)}=$4 AND archived_at IS NULL`,
            [...scope, invoiceId, company],
          ),
        )
      ).rows[0];
      if (!head || Number(head.revision) !== expectedRevision) refused(STALE);
      if (head.cells.state !== item.states.draft)
        refused(
          `${generation.label} only fills a draft invoice; this one is issued or void.`,
        );
      const party = blank(head.cells.party);
      const currency = blank(head.cells.currency);
      const from = blank(head.cells.from);
      const to = blank(head.cells.to);
      if (party === null || currency === null)
        refused('Choose the customer and currency of this invoice first.');
      if (from === null || to === null || from > to)
        refused(
          'Set the period of this invoice first: a first day on or before its last day.',
        );
      await lock(['$customer', party]);

      // 2. The candidates of every billable type (no lock yet).
      const candidates: Candidate[] = [];
      await withModuleRuntimeRole(client, async () => {
        for (const plan of plans) {
          const { src, entity } = plan;
          if ('code' in src.currency && src.currency.code !== currency)
            continue;
          const pricedJoin = plan.priced
            ? `LEFT JOIN ${fulfillmentTable(plan.priced.entity)} p
                 ON p.tenant_id = s.tenant_id AND p.environment_id = s.environment_id
                AND p.record_id = s.${plan.priced.link} AND p.archived_at IS NULL${
                  plan.priced.entity.legalEntity
                    ? ` AND p.${identifier(plan.priced.entity.legalEntity.column)} = $4`
                    : ''
                }`
            : '';
          const found = await client.query<{
            record_id: string;
            revision: string;
            name: string | null;
            cells: Record<string, string | null>;
          }>(
            `SELECT s.record_id::text, s.revision::text,
                    ${plan.name ? `s.${plan.name}::text` : 'NULL::text'} AS name,
                    ${json(plan.cells)} AS cells
               FROM ${fulfillmentTable(entity)} s ${pricedJoin}
              WHERE s.tenant_id=$1 AND s.environment_id=$2 AND s.archived_at IS NULL
                AND s.${identifier(entity.legalEntity!.column)} = $4
                AND s.${plan.party} = $3::uuid
                AND s.${plan.state} = ANY($5::text[])
                AND s.${plan.earned} BETWEEN $6::date AND $7::date
                ${plan.currency ? `AND s.${plan.currency}::text = $8` : 'AND $8::text IS NOT NULL'}
              ORDER BY s.${plan.earned}, s.record_id`,
            [
              ...scope,
              party,
              company,
              [...src.billableStateIds],
              from,
              to,
              currency,
            ],
          );
          for (const row of found.rows)
            candidates.push({
              src,
              entity,
              recordId: row.record_id,
              revision: row.revision,
              name: row.name,
              cells: row.cells,
            });
        }
      });
      // RATED-SOURCES-1: each rate table's live rows, of this company only
      // when the table is company-owned, read once per press.
      const bandRows = new Map<string, readonly BandRow[]>();
      await withModuleRuntimeRole(client, async () => {
        for (const plan of plans) {
          if (!plan.band || bandRows.has(plan.band.decl.tableEntityId))
            continue;
          const { decl, table } = plan.band;
          const keys = (decl.match ?? []).map(
            (m, k) =>
              [`key${String(k)}`, `t.${column(table, m.tableKey)}`] as const,
          );
          const read = await client.query<{
            cells: Record<string, string | null>;
          }>(
            `SELECT ${json([
              ['from', `t.${column(table, decl.fromFieldId)}`],
              ['price', `t.${column(table, decl.priceFieldId)}`],
              ...keys,
            ])} AS cells
               FROM ${fulfillmentTable(table)} t
              WHERE t.tenant_id=$1 AND t.environment_id=$2 AND t.archived_at IS NULL${
                table.legalEntity
                  ? ` AND t.${identifier(table.legalEntity.column)} = $3`
                  : ' AND $3::text IS NOT NULL'
              }
              LIMIT ${String(BAND_TABLE_ROW_CAP + 1)}`,
            [...scope, company],
          );
          if (read.rows.length > BAND_TABLE_ROW_CAP)
            refused(
              `A rate table holds more than ${String(BAND_TABLE_ROW_CAP)} rows; split it before collecting.`,
            );
          bandRows.set(
            decl.tableEntityId,
            read.rows.map(({ cells }) => ({
              from: blank(cells.from),
              price: blank(cells.price),
              keys: keys.map(([k]) => blank(cells[k])),
            })),
          );
        }
      });
      const byKey = new Map(
        candidates.map((c) => [`${c.entity.entityId}\u0000${c.recordId}`, c]),
      );
      const nameOf = (c: Candidate) =>
        `${blank(c.name) ?? 'A record'} (${String(
          c.entity.entityId.split('.').pop(),
        )
          .replace(/^custom_/u, '')
          .replace(/_/gu, ' ')})`;

      // 3. Review: every live consume-once row of each billable type.
      const supplied: (SuppliedRow & { readonly digest: string })[] = [];
      for (const plan of plans)
        for (const row of (
          await client.query<SuppliedRow>(
            `SELECT line_id::text, item_id::text, line_revision::text, sources, declaration_digest, issued, released
               FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)`,
            [
              DOCGEN_CAPABILITY,
              company,
              collectSupplyKeyPrefix(plan.entity.entityId),
            ],
          )
        ).rows.filter((row) => !row.released))
          supplied.push({ ...row, digest: plan.digest });
      const mine = supplied.filter(
        (row) => row.item_id === invoiceId && !row.issued,
      );
      const states = await suppliedLineStates(
        client,
        storage,
        issue,
        tenantScope,
        mine.map((row) => row.line_id),
      );
      const covered = new Set<string>();
      const withdraw: string[] = [];
      const notes: string[] = [];
      for (const row of supplied) {
        const source = row.sources[0];
        const key = `${source?.entityId ?? ''}\u0000${source?.recordId ?? ''}`;
        if (row.item_id !== invoiceId || row.issued) {
          // Billed on another invoice (draft or issued): never again here.
          covered.add(key);
          continue;
        }
        const now = states.get(row.line_id);
        const candidate = byKey.get(key);
        const stale =
          !candidate ||
          candidate.revision !== String(source?.revision) ||
          row.declaration_digest !== row.digest ||
          !now ||
          now.archived ||
          now.revision !== Number(row.line_revision);
        if (stale) {
          withdraw.push(row.line_id);
          if (!candidate) {
            covered.add(key);
            notes.push(
              'Removed a line whose record is no longer billable on this invoice.',
            );
          }
        } else covered.add(key);
      }

      // 4. What to draft: every candidate with no live row.
      const pending = candidates.filter(
        (c) => !covered.has(`${c.entity.entityId}\u0000${c.recordId}`),
      );
      if (pending.length > DOCGEN_COLLECT_CAP)
        refused(
          `${String(pending.length)} records are open for this customer and period; collect at most ${String(DOCGEN_COLLECT_CAP)} at a time by shortening the period.`,
        );
      /**
       * RATED-SOURCES-1: the price of one candidate: as read, or the band of
       * its rate table chosen by its measure (or its quantity), named when
       * no band, two bands or no price is found.
       */
      const ratedPrice = (
        c: Candidate,
        quantity: string | null,
      ):
        { price: string | null; refusal?: undefined } | { refusal: string } => {
        const plan = plans.find((p) => p.src === c.src)!;
        if (!plan.band) return { price: blank(c.cells.price) };
        const { decl, numericKeys } = plan.band;
        const duration = c.src.quantity.kind === 'duration';
        const measured =
          decl.measureFieldId !== undefined ? blank(c.cells.measure) : quantity;
        if (measured === null)
          return {
            refusal: `${nameOf(c)} has no ${decl.measureFieldId !== undefined ? 'value to choose its rate by' : 'quantity'}; fill it and collect again.`,
          };
        const recordKeys = (decl.match ?? []).map((_, k) =>
          blank(c.cells[`key${String(k)}`]),
        );
        if (recordKeys.some((key) => key === null))
          return {
            refusal: `${nameOf(c)} has an empty value its rate is matched on; fill it and collect again.`,
          };
        // A measured duration is in microseconds: the table's starts are in
        // hours, so each start is scaled to microseconds (exact), never the
        // measure divided (which may not terminate).
        const rows = (bandRows.get(decl.tableEntityId) ?? []).map((row) =>
          duration && decl.measureFieldId === undefined && row.from !== null
            ? {
                ...row,
                from: scaleDecimal(row.from, MICROS_PER_HOUR) ?? row.from,
              }
            : row,
        );
        const choice = selectBand(rows, recordKeys, numericKeys, measured);
        switch (choice.kind) {
          case 'price':
            return { price: choice.price };
          case 'none':
            return {
              refusal: `${nameOf(c)} has no rate in the rate table for its value; add a band that covers it.`,
            };
          case 'twice':
            return {
              refusal: `Two rates of ${nameOf(c)}'s rate table start at the same value; keep one.`,
            };
          case 'noPrice':
            return {
              refusal: `The rate band of ${nameOf(c)} has no price; fill it and collect again.`,
            };
          case 'noStart':
            return {
              refusal: `A rate of ${nameOf(c)}'s rate table has no starting value; fill it and collect again.`,
            };
        }
      };
      const refusals: string[] = [];
      const drafts: (SuppliedLine & {
        readonly candidate: Candidate;
        readonly earned: string;
      })[] = [];
      let skipped = 0;
      for (const c of pending) {
        const quantity = blank(c.cells.quantity);
        const rated = ratedPrice(c, quantity);
        if (rated.refusal !== undefined) {
          refusals.push(rated.refusal);
          continue;
        }
        const price = rated.price;
        if (quantity === null || price === null) {
          refusals.push(
            `${nameOf(c)} has no ${quantity === null ? 'quantity' : 'price'}; fill it and collect again.`,
          );
          continue;
        }
        const amount = billableCents(
          quantity,
          price,
          c.src.quantity.kind === 'duration' ? MICROS_PER_HOUR : 1n,
        );
        if (amount === undefined) {
          refusals.push(
            `${nameOf(c)} has a quantity or price that is not a number.`,
          );
          continue;
        }
        if (amount === 0n) {
          skipped += 1;
          notes.push(`${nameOf(c)} comes to 0.00 and was not billed.`);
          continue;
        }
        if (amount < 0n) {
          refusals.push(
            `${nameOf(c)} comes to a negative amount; a credit is not billed here.`,
          );
          continue;
        }
        const code = c.src.taxCode;
        const taxCode =
          code === undefined
            ? undefined
            : 'code' in code
              ? code.code
              : blank(c.cells.tax);
        if (taxCode === null) {
          refusals.push(`${nameOf(c)} has no tax code.`);
          continue;
        }
        if (taxCode !== undefined && !TAX_CODE_PATTERN.test(taxCode)) {
          refusals.push(
            `${nameOf(c)} has tax code “${taxCode}”, which is not a code in the tax catalog.`,
          );
          continue;
        }
        drafts.push({
          lineId: randomUUID(),
          cents: amount.toString(),
          ...(c.src.role && { roleId: c.src.role.roleId }),
          ...(taxCode !== undefined && { taxCode }),
          ...(c.src.copy?.length && {
            cells: c.src.copy.map((m, k) => ({
              fieldId: m.to,
              value: blank(c.cells[`copy${String(k)}`]),
            })),
          }),
          candidate: c,
          earned: c.cells.earned!,
        });
      }
      // A refused draft part drafts nothing; the withdrawals commit.
      const lines = refusals.length ? [] : drafts;
      if (!lines.length && !withdraw.length) {
        if (refusals.length) refused(refusals.join(' '));
        if (skipped && skipped === pending.length)
          refused('Every open record comes to 0.00; nothing was billed.');
        refused('Nothing new to collect for this customer and period.');
      }
      // The core writes one line set per call: copied cells must agree, so
      // lines of types that copy different fields go in separate calls.
      const groups = new Map<string, typeof lines>();
      for (const line of lines) {
        const key = JSON.stringify(line.cells?.map((c) => c.fieldId) ?? []);
        groups.set(key, [...(groups.get(key) ?? []), line]);
      }
      const batches = [...groups.values()];
      if (!batches.length) batches.push([]);
      for (const [k, batch] of batches.entries())
        await writeSuppliedDraft(client, {
          storage,
          issue,
          ...tenantScope,
          company,
          counterpartyId: party,
          currency,
          documentId: batch.length ? invoiceId : undefined,
          lines: batch,
          withdraw: k === 0 ? withdraw : [],
        });
      // 5. Each collected record, then the invoice, FOR SHARE at what was read.
      await withModuleRuntimeRole(client, async () => {
        for (const plan of plans) {
          const mineHere = lines.filter(
            (l) => l.candidate.entity.entityId === plan.entity.entityId,
          );
          if (!mineHere.length) continue;
          const held = await client.query<{
            record_id: string;
            revision: string;
          }>(
            `SELECT record_id::text, revision::text FROM ${fulfillmentTable(plan.entity)}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
                AND archived_at IS NULL ORDER BY record_id FOR SHARE`,
            [...scope, mineHere.map((l) => l.candidate.recordId)],
          );
          const read = new Map(
            mineHere.map((l) => [l.candidate.recordId, l.candidate.revision]),
          );
          if (
            held.rows.length !== mineHere.length ||
            held.rows.some((row) => read.get(row.record_id) !== row.revision)
          )
            refused(STALE);
        }
        const header = await client.query(
          `SELECT 1 FROM ${fulfillmentTable(invoice)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
              AND ${identifier(invoice.legalEntity!.column)}=$4 AND revision=$5
              AND archived_at IS NULL FOR SHARE`,
          [...scope, invoiceId, company, expectedRevision],
        );
        if (header.rowCount !== 1) refused(STALE);
      });
      const afterReceipt = async (transaction: PoolClient) => {
        await recordSuppliedLines(transaction, {
          supplier: DOCGEN_CAPABILITY,
          operationId: r.definition.operationId,
          requestKey: r.idempotencyKey,
          rows: lines.map((line) => {
            const c = line.candidate;
            const plan = plans.find((p) => p.src === c.src)!;
            const headerFence: SuppliedHeaderCell[] = fenceKeys(c.src).map(
              (key) => ({
                entityId: c.entity.entityId,
                recordId: c.recordId,
                key,
                value: blank(c.cells[`fence:${key}`]),
              }),
            );
            const hold: SuppliedHold = {
              entityId: c.entity.entityId,
              recordId: c.recordId,
              fieldId: plan.stateFieldId,
              states: c.src.billableStateIds,
            };
            return {
              legalEntityId: company,
              itemId: invoiceId,
              lineId: line.lineId,
              lineRevision: 1,
              earnedThrough: line.earned,
              counterpartyId: party,
              currency,
              supplyKey: collectSupplyKey(c.entity.entityId, c.recordId),
              sources: [
                {
                  entityId: c.entity.entityId,
                  recordId: c.recordId,
                  revision: Number(c.revision),
                },
              ],
              useFences: [],
              consumeOnce: true,
              headerFence,
              hold,
              declarationDigest: plan.digest,
            };
          }),
          withdrawn: withdraw,
        });
      };
      const outcome = {
        documentId: invoiceId,
        drafted: lines.length,
        withdrawn: withdraw.length,
        notes: [...notes, ...refusals],
      };
      const metadata = {
        companyId: { classification: 'INTERNAL' as const, value: company },
        drafted: {
          classification: 'INTERNAL' as const,
          value: String(lines.length),
        },
        withdrawn: {
          classification: 'INTERNAL' as const,
          value: String(withdraw.length),
        },
        documentId: { classification: 'INTERNAL' as const, value: invoiceId },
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
            recordId: invoiceId,
            recordType: invoice.entityId,
            revision: expectedRevision,
            changes: [
              {
                classification: 'INTERNAL' as const,
                fieldId: auditFieldId('docgen_collected_lines'),
                oldState: { state: 'ABSENT' as const },
                newState: {
                  state: 'VALUE' as const,
                  value: `${String(lines.length)} collected, ${String(withdraw.length)} withdrawn`,
                },
              },
            ],
          },
          event: {
            eventId: randomUUID(),
            eventSchemaVersion: 'northstar.docgen-collect-event/v1',
            eventType: 'northstar.docgen:event.records_collected',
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
    const current = await ctx.queryGateway.invoke(r.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: r.readBackDefinition.queryId,
      arguments: r.authorization.readBackArguments,
    });
    if (current.outcome === 'exact')
      readBack = current.records.find((x) => x.recordId === invoiceId) ?? null;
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

/**
 * The record cells a collected line is fenced on at issue: its customer link,
 * its currency field (when stored), its company and its earned day.
 */
function fenceKeys(src: DocumentGenerationBillableSource): readonly string[] {
  return [
    src.counterpartyRelationId,
    ...('fieldId' in src.currency ? [src.currency.fieldId] : []),
    '$company',
    src.earnedFieldId,
  ];
}

/** An exact decimal times a whole factor, as exact decimal text. */
function scaleDecimal(value: string, factor: bigint): string | undefined {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value.trim());
  if (!match) return undefined;
  const fraction = match[3] ?? '';
  const units = BigInt(match[2]! + fraction) * factor;
  const digits = units.toString().padStart(fraction.length + 1, '0');
  const whole = fraction.length ? digits.slice(0, -fraction.length) : digits;
  const part = fraction.length ? `.${digits.slice(-fraction.length)}` : '';
  return `${match[1]}${whole}${part}`;
}
