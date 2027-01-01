import { createHash, randomUUID } from 'node:crypto';

import { requireAmountAsApproved } from './approved-amount.js';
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
  type DocumentGenerationLookup,
  lookupReadKey,
  selectBand,
  selectRow,
  type BandChoice,
  type BandRow,
} from '../../canonical-model/src/document-generation.js';
import {
  derivedOperandIds,
  evaluateDerivedField,
  pathOperandKey,
  termHeaderReads,
} from '../../canonical-model/src/line-totals.js';
import {
  DATE_TIME_COMPONENTS,
  dateTimeComponentId,
} from '../../canonical-model/src/date-time-field.js';
import {
  dueAnswerKey,
  dueWhenWords,
} from '../../canonical-model/src/due-terms.js';
import type { DerivedTerm } from '../../canonical-model/src/line-totals-schema.js';
import {
  inTaxCatalog,
  taxOfLine,
} from '../../canonical-model/src/document-tax.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import {
  readablePressNotes,
  readableRecordTypes,
  sayFor,
  storedPressNotes,
  type PressSentence,
} from '../../runtime/src/press-notes.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationExecutionRequest,
  type RegisteredOperationInputContract,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import {
  briefName,
  oneSentenceEach,
  REFUSAL_CHARACTERS,
  sourceStateFieldId,
} from './docgen-bill.js';
import {
  draftAnswer,
  dueAnswers,
  dueReaders,
  DueTermsRefusal,
  type DueSaid,
  typedDue,
} from './due-terms.js';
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
  suppliedClaims,
  suppliedLineStates,
  writeSuppliedDraft,
  type SuppliedHeaderCell,
  type SuppliedHold,
  type SuppliedLine,
} from './open-item-capability-executor.js';
import {
  alsoDropped,
  droppedWordsNotes,
  NOTHING_DROPPED,
  numberFields,
  readableWords,
  wordlessNote,
  wordsOfRows,
} from './supplied-line-words.js';
import {
  type BlankSaid,
  blankBillables,
  IN_FULL,
  NOTHING_BLANK,
} from './docgen-collect-blank.js';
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
 *    refuses, nothing is drafted and the refusals are named. A record that
 *    can be billed but has no day, customer or currency is found by no press:
 *    it is not billed, and said (`docgen-collect-blank.ts`);
 * 5. write: the lines onto this invoice (the core refuses a non-draft, or a
 *    changed customer, currency or company), then each collected record FOR
 *    SHARE at the revision read and the invoice at the reviewed revision,
 *    then the supplied rows after the receipt (consume_once, the record's
 *    customer/currency/company fence, its billable states as the hold, its
 *    earned day).
 *
 * The amount is quantity x price, rounded half-even to the cent
 * (`billableCents`); the open-item core posts exactly the line amounts.
 * Every press prices every candidate again: a draft line whose amount moved
 * (a changed rate row, linked price or linked value a formula reads) is
 * withdrawn and drafted at the new amount. Issue never re-reads a price: an
 * issued invoice keeps the amounts of the last press before it.
 */
type Entity = StorageTargetPayloadV1['entities'][number];

function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

const STALE = 'Something changed while you were collecting; try again.';
/**
 * RATED-SOURCES-1: the decimal places a calculated price is carried to
 * before the amount's one half-even rounding to the cent (exact for every
 * price without a division).
 */
const COLLECT_PRICE_SCALE = 12;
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

/** What a collected record bills beside its amount: its numbers and times. */
const billedNumbers = ({ src, entity }: Candidate): readonly string[] => [
  ...numberFields(entity),
  src.earnedFieldId,
  ...(src.quantity.kind === 'duration'
    ? [src.quantity.startFieldId, src.quantity.endFieldId]
    : []),
];

type LineState = NonNullable<
  ReturnType<Awaited<ReturnType<typeof suppliedLineStates>>['get']>
>;

/** CUSTOMER-TERMS-1: days to pay that cannot be told refuse the press. */
const dueRefused = (error: unknown): never => {
  if (error instanceof DueTermsRefusal) return refused(error.message);
  throw error;
};

/**
 * CUSTOMER-TERMS-1: what one more draft of the same press takes over from the
 * one it was pressed on: every value and link a person may fill in there (a
 * tax point, a site), as they stand, except `except`. What must be different
 * on each document stays empty.
 */
async function headerLike(
  client: PoolClient,
  asked: {
    readonly tenantId: string;
    readonly environmentId: string;
    readonly storage: StorageTargetPayloadV1;
    readonly entity: Entity;
    readonly create: RegisteredOperationInputContract | undefined;
    readonly documentId: string;
    readonly except: readonly string[];
  },
): Promise<{ readonly key: string; readonly value: string | null }[]> {
  const { entity, storage, except, create } = asked;
  const typed = new Set(
    [
      ...(create?.writableFieldIds ?? []),
      // Worked out from what is copied, so it is the same there.
      ...(create?.derivedFields ?? []).map(({ fieldId }) => fieldId),
    ].flatMap((id) => [
      id,
      // A date with a time is kept in several columns.
      ...DATE_TIME_COMPONENTS.map((part) => dateTimeComponentId(id, part)),
    ]),
  );
  const once = new Set(entity.uniqueKeys.flatMap((key) => key.columns));
  const cells = [
    ...entity.columns.flatMap((c) =>
      typed.has(c.canonicalFieldId) && !except.includes(c.canonicalFieldId)
        ? [[c.canonicalFieldId, c.physicalName, c.nullable] as const]
        : [],
    ),
    ...storage.relations.flatMap((r) =>
      r.sourceEntityId === entity.entityId && !except.includes(r.relationId)
        ? [
            [
              r.relationId,
              r.relationColumn.physicalName,
              r.relationColumn.nullable,
            ] as const,
          ]
        : [],
    ),
  ];
  if (cells.some(([, column, nullable]) => once.has(column) && !nullable))
    refused(
      'The days to pay differ, and one more draft cannot be made here: something on it must be filled in and be different on each. Make the other draft yourself, or type the one due date on this draft.',
    );
  const kept = cells.filter(([, column]) => !once.has(column));
  const row = (
    await withModuleRuntimeRole(client, () =>
      client.query<Record<string, string | null>>(
        `SELECT ${kept.map(([, column], at) => `${identifier(column)}::text AS "c${String(at)}"`).join(', ')}
           FROM ${fulfillmentTable(entity)}
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
        [asked.tenantId, asked.environmentId, asked.documentId],
      ),
    )
  ).rows[0]!;
  return kept.map(([key], at) => ({ key, value: row[`c${String(at)}`]! }));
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
  // RATED-SOURCES-2: every invoice type with lines in the release. A supply
  // key names no invoice type (a record is billed once across all of them),
  // so a live row on another type's draft is looked up in THAT type's line
  // table, never judged by this type's alone.
  const issues = [
    issue,
    ...catalog
      .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
      .filter(isOpenItemIssue)
      .filter(
        (binding, i, all) =>
          binding.item.lines !== undefined &&
          binding.item.entityId !== issue.item.entityId &&
          all.findIndex((b) => b.item.entityId === binding.item.entityId) === i,
      ),
  ];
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
    // RATED-SOURCES-1: a calculated price is evaluated after the read
    // (below); the record contributes the numbers its formula reads, the
    // number each band is chosen by, and the keys each lookup matches on.
    const calc = src.price.kind === 'calculated' ? src.price : undefined;
    const lookups = (calc?.lookups ?? []).map((decl) => {
      const table = entityOf(decl.tableEntityId);
      return {
        decl,
        table,
        readKey: lookupReadKey(decl),
        numericKeys: (decl.match ?? []).map((m) => {
          const kind = table.columns.find(
            (c) => c.canonicalFieldId === m.tableKey,
          )?.fieldContract.fieldKind;
          return (
            kind === 'integerFieldType' || kind === 'exactDecimalFieldType'
          );
        }),
      };
    });
    const looked = new Set(lookups.map((l) => l.decl.valueFieldId));
    // RATED-SOURCES-2: each number the formula reads through a link: the
    // linked record's live value at this press (of this company only when
    // its type is company-owned), never a copy stored on the billed record.
    const hops = (
      calc ? termHeaderReads(calc.expression as DerivedTerm) : []
    ).map((hop, i) => {
      const relation = storage.relations.find(
        (x) =>
          x.relationId === hop.relationId &&
          x.sourceEntityId === entity.entityId,
      );
      if (!relation) throw unbound();
      const target = entityOf(relation.targetEntityId);
      const alias = `l${String(i)}`;
      return {
        fieldId: hop.fieldId,
        // UNIVERSAL-CALCULATIONS-2 (S1): the evaluator reads a linked value
        // by its link and its field, so the cell is kept under that key.
        key: pathOperandKey(hop.relationId, hop.fieldId),
        cell: `(${alias}.${column(target, hop.fieldId)})`,
        join: `LEFT JOIN ${fulfillmentTable(target)} ${alias}
                 ON ${alias}.tenant_id = s.tenant_id AND ${alias}.environment_id = s.environment_id
                AND ${alias}.record_id = s.${column(entity, relation.relationId)} AND ${alias}.archived_at IS NULL${
                  target.legalEntity
                    ? ` AND ${alias}.${identifier(target.legalEntity.column)} = $4`
                    : ''
                }`,
      };
    });
    const linked = new Set(hops.map((hop) => hop.fieldId));
    const operands = calc
      ? [...derivedOperandIds(calc.expression as DerivedTerm)].filter(
          (id) => !looked.has(id) && !linked.has(id),
        )
      : [];
    const price = calc
      ? undefined
      : priced
        ? `p.${column(priced.entity, (src.price as { fieldId: string }).fieldId)}`
        : `s.${column(entity, (src.price as { fieldId: string }).fieldId)}`;
    const taxFieldId =
      src.taxCode && 'fieldId' in src.taxCode ? src.taxCode.fieldId : undefined;
    const cells: (readonly [string, string])[] = [
      ['quantity', `(${quantity})`],
      ...(price === undefined ? [] : [['price', `(${price})`] as const]),
      ...operands.map(
        (id) => [`op:${id}`, `(s.${column(entity, id)})`] as const,
      ),
      ...hops.map((hop) => [`op:${hop.key}`, hop.cell] as const),
      ...lookups.flatMap(({ decl }, i) => [
        ...(decl.band?.measureFieldId
          ? [
              [
                `measure${String(i)}`,
                `(s.${column(entity, decl.band.measureFieldId)})`,
              ] as const,
            ]
          : []),
        ...(decl.match ?? []).map(
          (m, k) =>
            [
              `key${String(i)}.${String(k)}`,
              `(s.${column(entity, m.recordKey)})`,
            ] as const,
        ),
      ]),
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
      calc: calc && {
        decl: calc,
        lookups,
        operands: [...operands, ...hops.map((hop) => hop.key)],
      },
      joins: hops.map((hop) => hop.join).join('\n'),
    };
  });
  const scope = [r.context.tenantId, r.context.environmentId] as const;
  const tenantScope = {
    tenantId: r.context.tenantId,
    environmentId: r.context.environmentId,
  };
  const blank = (v: string | null | undefined) =>
    v === null || v === undefined || v === '' ? null : v;

  // Who may read what the sentences below tell about (as Bill asks): each
  // billed type, and every invoice type whose draft may hold a record.
  const sourceTypes = plans.map((plan) => plan.entity.entityId);
  const told = [
    ...sourceTypes,
    ...issues.map((binding) => binding.item.entityId),
  ];
  const readable = await readableRecordTypes(
    r.view,
    ctx.queryGateway,
    company,
    [...told, item.lines!.entityId],
  );
  const lineType = entityOf(item.lines!.entityId);
  const requiredOnLine = (fieldId: string) =>
    lineType.columns.some(
      (c) => c.canonicalFieldId === fieldId && c.fieldContract.required,
    );
  const wordsReadable: Awaited<ReturnType<typeof readableWords>>[] = [];
  for (const { src, entity } of plans)
    wordsReadable.push(
      await readableWords(
        r.view,
        ctx.queryGateway,
        company,
        storage,
        entity,
        src.words,
      ),
    );
  const dueTold = await dueReaders(
    r.view,
    ctx.queryGateway,
    storage,
    company,
    issue.dueTerms,
  );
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

      const taxPoint =
        issue.tax?.taxPointFieldId &&
        column(invoice, issue.tax.taxPointFieldId);
      /** The other drafts of this customer and currency for these days, taxed
       * by the same day. */
      const sameHeader = async (first: string, last: string) =>
        (
          await withModuleRuntimeRole(client, () =>
            client.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${fulfillmentTable(invoice)}
                WHERE tenant_id=$1 AND environment_id=$2 AND record_id<>$3 AND archived_at IS NULL
                  AND ${identifier(invoice.legalEntity!.column)}=$4
                  AND ${column(invoice, item.counterpartyRelationId)}=$5::uuid
                  AND ${column(invoice, item.currencyFieldId)}=$6
                  AND ${column(invoice, item.stateFieldId)}=$7
                  AND ${column(invoice, collect.periodFromFieldId)}=$8::date
                  AND ${column(invoice, collect.periodToFieldId)}=$9::date
                  ${taxPoint ? `AND ${taxPoint} IS NOT DISTINCT FROM (SELECT ${taxPoint} FROM ${fulfillmentTable(invoice)} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3)` : ''}
                ORDER BY record_id LIMIT 50`,
              [
                ...scope,
                invoiceId,
                company,
                party,
                currency,
                item.states.draft,
                first,
                last,
              ],
            ),
          )
        ).rows.map(({ id }) => id);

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
               FROM ${fulfillmentTable(entity)} s ${pricedJoin} ${plan.joins}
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
      // RATED-SOURCES-1: each lookup's live rows (of this company only when
      // the table is company-owned), read once per press per read shape:
      // the cache key is the table AND what is read from each row, so two
      // sources on one table never read each other's columns.
      const lookupRows = new Map<string, readonly BandRow[]>();
      await withModuleRuntimeRole(client, async () => {
        for (const plan of plans)
          for (const { decl, table, readKey } of plan.calc?.lookups ?? []) {
            if (lookupRows.has(readKey)) continue;
            const keys = (decl.match ?? []).map(
              (m, k) =>
                [`key${String(k)}`, `t.${column(table, m.tableKey)}`] as const,
            );
            const read = await client.query<{
              cells: Record<string, string | null>;
            }>(
              `SELECT ${json([
                [
                  'from',
                  decl.band
                    ? `t.${column(table, decl.band.fromFieldId)}`
                    : 'NULL',
                ],
                ['price', `t.${column(table, decl.valueFieldId)}`],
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
            lookupRows.set(
              readKey,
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
        `${briefName(blank(c.name) ?? 'A record')} (${String(
          c.entity.entityId.split('.').pop(),
        )
          .replace(/^custom_/u, '')
          .replace(/_/gu, ' ')})`;
      /** A sentence about one collected record, and its words without it. */
      const ofRecord = (
        c: Candidate,
        text: string,
        plain: string,
        also: readonly string[] = [],
      ): PressSentence => ({
        text,
        plain: `${plain} Ask someone who may read the records billed here.`,
        about: [c.entity.entityId, ...also],
      });
      const cannotCollect = (c: Candidate, text: string) =>
        ofRecord(
          c,
          text,
          'A record of this customer cannot be billed as it stands.',
        );
      /** COLLECT-SAYS-1: what can be billed and no press finds. */
      let unfound: BlankSaid = NOTHING_BLANK;
      /** The reasons, then what no press finds, then what stays elsewhere. A
       * refusal is short: fewer are told in full before the sentences that
       * count them would be cut, and if nothing helps those come first. */
      const refuseWith = (
        reasons: readonly PressSentence[],
        elsewhere: readonly PressSentence[] = [],
      ): never => {
        const said = (inFull: number, counted = false) => {
          const blanks = unfound.sentences(inFull);
          return sayFor(
            counted
              ? [...blanks, ...reasons, ...elsewhere]
              : [...reasons, ...blanks, ...elsewhere],
            readable,
          ).map(({ text }) => text);
        };
        const fits = Array.from({ length: IN_FULL + 1 }, (_, n) =>
          said(IN_FULL - n),
        ).find((all) => all.join(' ').length <= REFUSAL_CHARACTERS);
        return refused(
          oneSentenceEach(fits ?? said(0, true), [
            ...candidates.map((c) => briefName(blank(c.name) ?? 'A record')),
            ...unfound.names,
          ]),
        );
      };

      /**
       * RATED-SOURCES-1: the price of one candidate: as read, or its formula
       * evaluated now over its numbers and the rows its lookups pick (named
       * when a lookup finds no row, two rows or no value). The amount is
       * quantity x price, rounded once, half-even to the cent. Every
       * candidate is priced before the review: a line still on this draft
       * whose amount moved (a changed rate row, a changed linked price) is
       * withdrawn and drafted again, so a draft follows the current tables
       * until it is issued.
       */
      const lookedUp = (
        c: Candidate,
        lookup: {
          readonly decl: DocumentGenerationLookup;
          readonly readKey: string;
          readonly numericKeys: readonly boolean[];
        },
        i: number,
        quantity: string,
      ): { value: string } | { refusal: string } => {
        const { decl, numericKeys, readKey } = lookup;
        const recordKeys = (decl.match ?? []).map((_, k) =>
          blank(c.cells[`key${String(i)}.${String(k)}`]),
        );
        if (recordKeys.some((key) => key === null))
          return {
            refusal: `${nameOf(c)} has an empty value its rate is matched on; fill it and collect again.`,
          };
        const rows = lookupRows.get(readKey) ?? [];
        let choice: BandChoice;
        if (decl.band) {
          const measured =
            decl.band.measureFieldId !== undefined
              ? blank(c.cells[`measure${String(i)}`])
              : quantity;
          if (measured === null)
            return {
              refusal: `${nameOf(c)} has no value to choose its rate by; fill it and collect again.`,
            };
          // A measured duration is in microseconds: the table's starts are
          // in hours, so each start is scaled to microseconds (exact), never
          // the measure divided (which may not terminate).
          const duration =
            c.src.quantity.kind === 'duration' &&
            decl.band.measureFieldId === undefined;
          choice = selectBand(
            duration
              ? rows.map((row) =>
                  row.from === null
                    ? row
                    : {
                        ...row,
                        from:
                          scaleDecimal(row.from, MICROS_PER_HOUR) ?? row.from,
                      },
                )
              : rows,
            recordKeys,
            numericKeys,
            measured,
          );
        } else choice = selectRow(rows, recordKeys, numericKeys);
        const matched = recordKeys.length
          ? ` It is matched on ${recordKeys.map((k) => `“${String(k)}”`).join(', ')}.`
          : '';
        switch (choice.kind) {
          case 'price':
            return { value: choice.price };
          case 'none':
            return {
              refusal: `${nameOf(c)} has no rate in the rate table for its value; add a band that covers it.${matched}`,
            };
          case 'twice':
            return {
              refusal: decl.band
                ? `Two rates of ${nameOf(c)}'s rate table start at the same value; keep one.`
                : `Two rows of ${nameOf(c)}'s rate table match it; keep one.${matched}`,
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
      type Priced = { readonly cents: bigint } | { readonly refusal: string };
      const priceOf = (c: Candidate): Priced => {
        const plan = plans.find((p) => p.src === c.src)!;
        const quantity = blank(c.cells.quantity);
        if (quantity === null)
          return {
            refusal: `${nameOf(c)} has no quantity; fill it and collect again.`,
          };
        let price: string | null;
        if (!plan.calc) price = blank(c.cells.price);
        else {
          const values: Record<string, string | null> = {};
          for (const id of plan.calc.operands)
            values[id] = blank(c.cells[`op:${id}`]);
          for (const [i, lookup] of plan.calc.lookups.entries()) {
            const got = lookedUp(c, lookup, i, quantity);
            if ('refusal' in got) return got;
            values[lookup.decl.valueFieldId] = got.value;
          }
          let outcome: ReturnType<typeof evaluateDerivedField>;
          try {
            outcome = evaluateDerivedField(
              {
                expression: plan.calc.decl.expression as DerivedTerm,
                precision: 38,
                scale: COLLECT_PRICE_SCALE,
              },
              values,
            );
          } catch {
            return {
              refusal: `${nameOf(c)} has a quantity or price that is not a number.`,
            };
          }
          if (outcome.kind === 'absent') price = null;
          else if (
            outcome.kind === 'value' &&
            typeof outcome.value === 'string'
          )
            price = outcome.value;
          else
            return {
              refusal: `The price of ${nameOf(c)} is too large to bill.`,
            };
        }
        if (price === null)
          return {
            refusal: `${nameOf(c)} has no price; fill it and collect again.`,
          };
        const amount = billableCents(
          quantity,
          price,
          c.src.quantity.kind === 'duration' ? MICROS_PER_HOUR : 1n,
        );
        if (amount === undefined)
          return {
            refusal: `${nameOf(c)} has a quantity or price that is not a number.`,
          };
        return { cents: amount };
      };
      const keyOf = (c: Candidate) => `${c.entity.entityId}\u0000${c.recordId}`;
      const priced = new Map(candidates.map((c) => [keyOf(c), priceOf(c)]));
      /** The digest a line is drafted under: its declaration and amount. */
      const lineDigest = (c: Candidate): string => {
        const plan = plans.find((p) => p.src === c.src)!;
        const p = priced.get(keyOf(c))!;
        return 'cents' in p
          ? createHash('sha256')
              .update(`${plan.digest}\n${p.cents.toString()}`)
              .digest('hex')
          : 'refused';
      };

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
      // Every live, not issued row: on this invoice, or on another draft
      // (whose document or line may have been archived since).
      const open = supplied.filter((row) => !row.issued);
      const states = new Map<string, LineState>();
      /** The invoice type whose line table holds each looked-up line. */
      const holder = new Map<string, Entity>();
      for (const binding of issues) {
        const lineIds = open
          .map((row) => row.line_id)
          .filter((id) => !states.has(id));
        if (!lineIds.length) break;
        for (const [id, state] of await suppliedLineStates(
          client,
          storage,
          binding,
          tenantScope,
          lineIds,
          suppliedClaims(r.view, open),
        )) {
          states.set(id, state);
          holder.set(id, entityOf(binding.item.entityId));
        }
      }
      /** "draft invoice “Name”": the document another draft row is on. */
      const draftNamed = async (row: SuppliedRow): Promise<string> => {
        const entity = holder.get(row.line_id);
        const text = entity?.columns.find(
          (c) => c.fieldContract.fieldKind === 'textFieldType',
        )?.physicalName;
        const kind = String(entity?.entityId.split('.').pop() ?? 'invoice')
          .replace(/^custom_/u, '')
          .replace(/_/gu, ' ');
        const named =
          entity && text
            ? blank(
                (
                  await withModuleRuntimeRole(client, () =>
                    client.query<{ name: string | null }>(
                      `SELECT ${identifier(text)}::text AS name FROM ${fulfillmentTable(entity)}
                        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
                      [...scope, row.item_id],
                    ),
                  )
                ).rows[0]?.name,
              )
            : null;
        return `draft ${kind} “${named ?? row.item_id}”`;
      };
      /** Candidates another live draft already holds, named once each. */
      const held: PressSentence[] = [];
      const covered = new Set<string>();
      const withdraw: string[] = [];
      /** Records whose line here is withdrawn to be drafted again. */
      const replaced: Candidate[] = [];
      /** INVOICE-WORDS-1: the row on this invoice each of them had. */
      const replacedRow = new Map<Candidate, SuppliedRow>();
      const notes: PressSentence[] = [];
      /** Records released from an archived draft, by key. */
      const freed: Candidate[] = [];
      /** The lines of this invoice that stand as they were drafted. */
      const standing: { candidate: Candidate; row: SuppliedRow }[] = [];
      for (const row of supplied) {
        const source = row.sources[0];
        const key = `${source?.entityId ?? ''}\u0000${source?.recordId ?? ''}`;
        if (row.issued) {
          // On an issued invoice: never billed again until it is voided.
          covered.add(key);
          continue;
        }
        if (row.item_id !== invoiceId) {
          // On another invoice, of this type or another: a record belongs to
          // the first open draft that collected it, so it is covered while
          // that draft and its line are live. A draft archived since (or a
          // line archived by hand) would strand the record as billed
          // forever: its row is withdrawn and released, and the record is
          // collected here (as Bill and Generate do with a stale row). A
          // line found in no invoice type's table is never released on a
          // guess: it stays covered.
          const other = states.get(row.line_id);
          if (!other) {
            covered.add(key);
            if (byKey.has(key))
              held.push(
                ofRecord(
                  byKey.get(key)!,
                  `${nameOf(byKey.get(key)!)} is already on another invoice.`,
                  'A record of this customer is already on another invoice.',
                ),
              );
            continue;
          }
          const strand =
            other.archived || other.documentArchived || !other.documentDraft;
          if (strand) {
            withdraw.push(row.line_id);
            const released = byKey.get(key);
            if (released) freed.push(released);
            else {
              const text =
                'Released a record from an invoice that was archived.';
              notes.push({ text, plain: text, about: [] });
            }
          } else {
            covered.add(key);
            if (byKey.has(key))
              held.push(
                ofRecord(
                  byKey.get(key)!,
                  `${nameOf(byKey.get(key)!)} is already on ${await draftNamed(row)}; it stays there.`,
                  'A record of this customer is already on another draft; it stays there.',
                  [holder.get(row.line_id)!.entityId],
                ),
              );
          }
          continue;
        }
        const now = states.get(row.line_id);
        const candidate = byKey.get(key);
        const stale =
          !candidate ||
          candidate.revision !== String(source?.revision) ||
          row.declaration_digest !== lineDigest(candidate) ||
          !now ||
          now.archived ||
          now.revision !== Number(row.line_revision);
        if (stale) {
          withdraw.push(row.line_id);
          if (candidate) {
            replaced.push(candidate);
            replacedRow.set(candidate, row);
          } else {
            covered.add(key);
            const text =
              'Removed a line whose record is no longer billable on this invoice.';
            notes.push({ text, plain: text, about: [] });
          }
        } else {
          covered.add(key);
          standing.push({ candidate, row });
        }
      }

      // CUSTOMER-TERMS-1: one draft for each number of days. This one keeps
      // what is due with its first record; a date typed on it holds for all.
      const due = issue.dueTerms && {
        ...tenantScope,
        storage,
        item,
        due: issue.dueTerms,
        company,
      };
      const dueSaid = new Map<string, DueSaid>();
      let dueHere: string | undefined;
      const dueKeyOf = (c: Candidate) => {
        const said = dueSaid.get(c.recordId);
        return said && dueAnswerKey(said.answer);
      };
      const header = due && (await typedDue(client, due, invoiceId));
      if (due && header && !header.typed) {
        const asked = candidates.filter(
          (c) =>
            !covered.has(keyOf(c)) ||
            standing.some(({ candidate }) => candidate === c),
        );
        if (asked.length)
          for (const [id, said] of await dueAnswers(client, due, {
            counterpartyId: party,
            lines: asked.map((c) => ({
              key: c.recordId,
              records: [{ entityId: c.entity.entityId, recordId: c.recordId }],
            })),
            linked: header.linked,
          }).catch(dueRefused))
            dueSaid.set(id, said);
        const first = standing[0]?.candidate;
        if (first) dueHere = dueKeyOf(first);
        // What a line's record, the order above it or the customer says may
        // have changed since the line was put here.
        for (const { candidate, row } of [...standing])
          if (dueKeyOf(candidate) !== dueHere) {
            standing.splice(
              standing.findIndex((one) => one.candidate === candidate),
              1,
            );
            withdraw.push(row.line_id);
            replaced.push(candidate);
            replacedRow.set(candidate, row);
            covered.delete(keyOf(candidate));
          }
      }

      // 4. What to draft: every candidate with no live row.
      const pending = candidates.filter(
        (c) => !covered.has(`${c.entity.entityId}\u0000${c.recordId}`),
      );
      if (pending.length > DOCGEN_COLLECT_CAP)
        refused(
          `${String(pending.length)} records are open for this customer and period; collect at most ${String(DOCGEN_COLLECT_CAP)} at a time by shortening the period.`,
        );
      const refusals: PressSentence[] = [];
      const drafts: (SuppliedLine & {
        readonly candidate: Candidate;
        readonly earned: string;
        readonly digest: string;
      })[] = [];
      let skipped = 0;
      // INVOICE-WORDS-1: what each record's line says, as it is called now.
      const said = new Map<string, string>();
      const wordless = new Map<Candidate['src'], number>();
      for (const [k, plan] of plans.entries())
        for (const [id, text] of await wordsOfRows(
          client,
          {
            storage,
            ...tenantScope,
            company,
            billed: plan.entity,
            document: lineType,
            words: plan.src.words,
            readable: wordsReadable[k]!,
          },
          pending.filter((c) => c.src === plan.src).map((c) => c.recordId),
        ))
          said.set(`${plan.entity.entityId}\u0000${id}`, text);
      for (const c of pending) {
        const p = priced.get(keyOf(c))!;
        if ('refusal' in p) {
          refusals.push(cannotCollect(c, p.refusal));
          continue;
        }
        const amount = p.cents;
        if (amount === 0n) {
          skipped += 1;
          notes.push(
            ofRecord(
              c,
              `${nameOf(c)} comes to 0.00 and was not billed.`,
              'A record of this customer was not billed.',
            ),
          );
          continue;
        }
        if (amount < 0n) {
          refusals.push(
            cannotCollect(
              c,
              `${nameOf(c)} comes to a negative amount; a credit is not billed here.`,
            ),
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
          refusals.push(cannotCollect(c, `${nameOf(c)} has no tax code.`));
          continue;
        }
        if (taxCode !== undefined && !inTaxCatalog(taxCode)) {
          refusals.push(
            cannotCollect(
              c,
              `${nameOf(c)} has tax code “${taxCode}”, which is not a code in the tax catalog.`,
            ),
          );
          continue;
        }
        const row = replacedRow.get(c);
        const words = said.get(keyOf(c));
        const into = c.src.words?.toFieldId;
        if (into !== undefined && words === undefined) {
          // A required field of the invoice line is never left blank.
          if (requiredOnLine(into)) {
            refusals.push(
              cannotCollect(
                c,
                `${nameOf(c)} has no words for the invoice line, which requires them.`,
              ),
            );
            continue;
          }
          wordless.set(c.src, (wordless.get(c.src) ?? 0) + 1);
        }
        drafts.push({
          lineId: randomUUID(),
          cents: amount.toString(),
          ...(c.src.role && { roleId: c.src.role.roleId }),
          ...taxOfLine(taxCode),
          ...((c.src.copy?.length || c.src.words) && {
            cells: [
              ...(c.src.copy ?? []).map((m, k) => ({
                fieldId: m.to,
                value: blank(c.cells[`copy${String(k)}`]),
              })),
              ...(c.src.words
                ? [{ fieldId: c.src.words.toFieldId, value: words ?? null }]
                : []),
            ],
          }),
          replaces: row && {
            lineId: row.line_id,
            record: {
              entityId: c.entity.entityId,
              recordId: c.recordId,
              revision: Number(c.revision),
            },
            bills: billedNumbers(c),
            names: true,
          },
          candidate: c,
          earned: c.cells.earned!,
          digest: lineDigest(c),
        });
      }
      // A refused draft part drafts nothing; the withdrawals commit.
      const lines = refusals.length ? [] : drafts;
      if (lines.length)
        for (const [src, count] of wordless) {
          const text = wordlessNote(
            count,
            src.words!,
            wordsReadable[plans.findIndex((p) => p.src === src)]!,
          );
          notes.push({ text, plain: text, about: [] });
        }
      // PRICED-SUPPLY-1: a line taken off and not drafted again is named.
      for (const c of replaced)
        if (!lines.some((line) => line.candidate === c))
          notes.push(
            ofRecord(
              c,
              `${nameOf(c)} was taken off this invoice.`,
              'A record of this customer was taken off this invoice.',
            ),
          );
      for (const c of freed)
        notes.push(
          ofRecord(
            c,
            `Released ${nameOf(c)} from an invoice that was archived${lines.some((line) => line.candidate === c) ? '; it is collected here' : ''}.`,
            'Released a record of this customer from an invoice that was archived.',
          ),
        );
      // COLLECT-SAYS-1: once it is known which lines stand on a bill.
      const billed = supplied
        .filter((row) => !withdraw.includes(row.line_id))
        .flatMap((row) => row.sources[0] ?? []);
      unfound = await blankBillables(client, {
        view: r.view,
        ...tenantScope,
        company,
        party,
        currency,
        sources: plans.map((plan) => ({
          ...plan,
          company: identifier(plan.entity.legalEntity!.column),
          billed: billed
            .filter(({ entityId }) => entityId === plan.entity.entityId)
            .map(({ recordId }) => recordId),
        })),
        readable,
      });
      if (!lines.length && !withdraw.length) {
        if (refusals.length) refuseWith(refusals);
        if (skipped && skipped === pending.length)
          refuseWith([
            {
              text: 'Every open record comes to 0.00; nothing was billed.',
              plain:
                'Nothing was billed. Ask someone who may read the records billed here.',
              about: pending.map((c) => c.entity.entityId),
            },
          ]);
        const none = 'Nothing new to collect for this customer and period.';
        refuseWith(
          unfound.sentences(IN_FULL).length
            ? []
            : [{ text: none, plain: none, about: [] }],
          held,
        );
      }
      // The core writes one line set per call: copied cells must agree, so
      // lines of types that copy different fields go in separate calls.
      const groups = new Map<string, typeof lines>();
      for (const line of lines) {
        const key = JSON.stringify([
          dueKeyOf(line.candidate) ?? null,
          line.cells?.map((c) => c.fieldId) ?? [],
        ]);
        groups.set(key, [...(groups.get(key) ?? []), line]);
      }
      if (lines.length) dueHere ??= dueKeyOf(lines[0]!.candidate);
      /** The draft of each other number of days: one that is there already for
       * the same period, else one more like this. */
      const others = new Map<string, string>();
      const joined = new Set<string>();
      let like: Awaited<ReturnType<typeof headerLike>> = [];
      if (due && lines.some((l) => dueKeyOf(l.candidate) !== dueHere)) {
        for (const id of await sameHeader(from, to)) {
          const its = await draftAnswer(client, due, id);
          if (!its || !('key' in its)) continue;
          if (its.key === dueHere || others.has(its.key)) continue;
          others.set(its.key, id);
          joined.add(its.key);
        }
        like = await headerLike(client, {
          ...tenantScope,
          storage,
          entity: invoice,
          create: catalog.find(
            (o) =>
              o.operationId ===
              `${invoice.entityId.replace(':entity.', ':operation.')}_create`,
          )?.inputContract,
          documentId: invoiceId,
          except: [
            item.counterpartyRelationId,
            item.currencyFieldId,
            due.due.dueDateFieldId,
          ],
        });
      }
      const batches = [...groups.values()];
      if (!batches.length) batches.push([]);
      let dropped = NOTHING_DROPPED;
      const claims = suppliedClaims(r.view, open);
      // Each call takes off the lines its own ones stand for; the first, the
      // rest too.
      const replacing = batches.map((batch) =>
        batch.flatMap((line) => line.replaces?.lineId ?? []),
      );
      const saidByButton = new Map<string, Readonly<Record<string, string>>>();
      const documentOf = new Map<string, string>();
      /** The other numbers of days this press drafted lines for. */
      const made = new Set<string>();
      for (const [k, batch] of batches.entries()) {
        const days = batch[0] && dueKeyOf(batch[0].candidate);
        const apart = days !== undefined && days !== dueHere;
        const documentId = apart ? others.get(days) : invoiceId;
        const written = await writeSuppliedDraft(client, {
          storage,
          catalog: r.view.projections.operation.payload,
          issue,
          ...tenantScope,
          company,
          counterpartyId: party,
          currency,
          documentId: batch.length ? documentId : undefined,
          ...(apart && documentId === undefined && { header: like }),
          lines: batch,
          withdraw: withdraw.filter((id) =>
            k === 0
              ? !replacing.slice(1).some((ids) => ids.includes(id))
              : replacing[k]!.includes(id),
          ),
          claims,
        });
        dropped = alsoDropped(dropped, written.wordsDropped);
        for (const [lineId, words] of written.said)
          saidByButton.set(lineId, words);
        if (apart) {
          others.set(days, written.documentId!);
          made.add(days);
        }
        for (const { lineId } of batch)
          documentOf.set(lineId, written.documentId!);
      }
      if (made.size) {
        const on = (days: string | undefined) =>
          [
            ...standing.map(({ candidate }) => candidate),
            ...lines.map((l) => l.candidate),
          ].filter((c) => dueKeyOf(c) === days);
        const listed = (all: readonly Candidate[]) =>
          `${all.slice(0, 5).map(nameOf).join(', ')}${all.length > 5 ? ` and ${String(all.length - 5)} more` : ''}`;
        const when = (all: readonly Candidate[]) => {
          const said = dueSaid.get(all[0]!.recordId)!;
          return dueTold(said)
            ? `is due ${dueWhenWords(said.answer)}`
            : 'is due on a day of its own';
        };
        const mine = on(dueHere);
        notes.push(
          {
            text: `The days to pay differ, so there is a draft for each. ${mine.length ? `This one ${when(mine)}: ${listed(mine)}.` : ''}`.trim(),
            plain: 'The days to pay differ, so there is a draft for each.',
            about: sourceTypes,
          },
          ...[...made].map((days): PressSentence => {
            const its = on(days);
            const which = joined.has(days)
              ? 'Onto the other draft for the same period, which'
              : 'Another draft with the same period';
            return {
              text: `${which} ${when(its)}${joined.has(days) ? ', went' : ''}: ${listed(its)}.`,
              plain: joined.has(days)
                ? 'Something went onto the other draft for the same period.'
                : 'Another draft with the same period was made.',
              about: sourceTypes,
            };
          }),
        );
      }
      notes.push(...droppedWordsNotes(dropped, lineType.entityId));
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
          for (const row of held.rows)
            await requireAmountAsApproved(
              client,
              { view: r.view, storage },
              plan.entity,
              row.record_id,
              company,
            );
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
          said: saidByButton,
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
              itemId: documentOf.get(line.lineId)!,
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
              declarationDigest: line.digest,
            };
          }),
          withdrawn: withdraw,
        });
      };
      const outcome = {
        documentId: invoiceId,
        drafted: lines.length,
        withdrawn: withdraw.length,
        ...storedPressNotes(
          sayFor(
            [...notes, ...held, ...refusals, ...unfound.sentences(IN_FULL)],
            readable,
          ),
        ),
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
    capabilityResult: (await readablePressNotes(
      r.view,
      ctx.queryGateway,
      company,
      trust.mutationResult as unknown as ImmutableJsonValue,
      told,
    ))!,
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
