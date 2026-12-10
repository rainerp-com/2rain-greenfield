import { randomUUID } from 'node:crypto';

import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  billDeclarationDigest,
  DOCGEN_CAPABILITY,
  DOCGEN_HEADER_FENCE_CAP,
  docgenLineNumberFieldId,
  type DocumentGenerationBillTarget,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation.js';
import { TAX_CODE_PATTERN } from '../../canonical-model/src/document-tax.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import {
  billFenceWithRules,
  billingRuleSetDigest,
  ruleOperands,
  type BillingRuleSetDeclaration,
} from '../../canonical-model/src/billing-rule-set.js';
import { applyBillingRules } from '../../canonical-model/src/billing-rule-stage.js';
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
 * X5-DOCGEN slice 2, Bill (docs/design-notes/X5-DOCGEN.md §2.1, §3). One
 * press bills a source record's lines as supplied lines of a declared
 * receivable invoice, through the open-item core's supply API, in one
 * transaction:
 *
 * 1. the generation key (tenant, environment, company, source type, line
 *    table, document, source) serializes presses on one source;
 * 2. review: the source's live lines against the generation's live supplied
 *    rows for this source (the core reader by supply key prefix, A7): a line
 *    with no row is new; a draft row whose line revision, fenced header cell,
 *    declaration digest (N3) or invoice line moved is stale (withdrawn and
 *    re-drafted); a draft row whose line is gone (A4) or whose source left the
 *    hold states (N5) is withdrawn; an issued row whose line moved is named
 *    (`alreadyInvoiced`), never re-drafted;
 * 3. a press always commits its withdrawals (N2): when the draft part
 *    refuses (a blank role or earned day, a negative amount, or the gate),
 *    the withdrawals still commit and the refusals are named in the result;
 *    a zero or blank amount is skipped and named (N6);
 * 4. write: the draft header (reused when a live draft holds this source's
 *    rows for the same customer, currency and company; else a new one),
 *    then the source lines and header FOR SHARE at the revisions read (W1:
 *    lines before header, as a line edit locks), then the supplied rows after
 *    the receipt, with consume_once (A6), the header fence (A3, N4), the hold
 *    (N5), the earned day (A1) and the declaration digest (N3).
 *
 * The supply key `[source type, line table, document, source, line]` names
 * no generation (A13, door D1), so a retired and re-declared button never
 * bills an issued line again. X5 never posts: issue does (M83).
 */
type Entity = StorageTargetPayloadV1['entities'][number];
type Bill = DocumentGenerationBillTarget;

function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

const STALE = 'Something changed while you were billing; try again.';

/**
 * The source type's lifecycle state field, as its moves write it (a
 * Customize lifecycle stores its state in a plain column, not a derived
 * state field); undefined when the type has no lifecycle.
 */
export function sourceStateFieldId(
  operationPayload: unknown,
  entityId: string,
): string | undefined {
  for (const op of parsePinnedOperationCatalog(operationPayload))
    if (
      op.effect.kind === 'transitionStateEffect' &&
      op.effect.entity.targetId === entityId
    )
      return op.effect.stateFieldId;
  return undefined;
}

/** The supply key prefix of one source record (W2c). */
export function billKeyPrefix(
  decl: DocumentGenerationDeclaration,
  bill: Bill,
  sourceId: string,
): string {
  return (
    JSON.stringify([
      decl.sourceEntityId,
      bill.lines.relationId,
      bill.documentEntityId,
      sourceId,
    ]).slice(0, -1) + ','
  );
}

function billKey(
  decl: DocumentGenerationDeclaration,
  bill: Bill,
  sourceId: string,
  lineId: string,
): string {
  return JSON.stringify([
    decl.sourceEntityId,
    bill.lines.relationId,
    bill.documentEntityId,
    sourceId,
    lineId,
  ]);
}

/** Cents as a plain two-decimal amount ("85.00"). */
function money(units: bigint): string {
  return `${String(units / 100n)}.${(units % 100n).toString().padStart(2, '0')}`;
}

/**
 * A stored decimal as cents (scale <= 2 by the binder); null when blank;
 * undefined when the stored text is not an amount in cents.
 */
function cents(value: string | null): bigint | null | undefined {
  if (value === null || value.trim() === '') return null;
  const match = /^(-?)(\d+)(?:\.(\d{1,2})0*)?$/u.exec(value.trim());
  if (!match) return undefined;
  const units =
    BigInt(match[2]!) * 100n + BigInt((match[3] ?? '').padEnd(2, '0') || '0');
  return match[1] ? -units : units;
}

interface SuppliedRow {
  readonly line_id: string;
  readonly item_id: string;
  readonly line_revision: string;
  readonly supply_key: string;
  readonly counterparty_id: string;
  readonly currency: string;
  readonly sources: readonly {
    entityId: string;
    recordId: string;
    revision: number;
  }[];
  readonly header_fence: readonly SuppliedHeaderCell[];
  readonly hold: SuppliedHold | null;
  readonly declaration_digest: string | null;
  readonly issued: boolean;
  readonly released: boolean;
}

export async function executeBill(
  ctx: PostgresCapabilityOperationExecutorContext,
  r: RegisteredCapabilityOperationExecutionRequest,
  generation: DocumentGenerationDeclaration,
  bill: Bill,
  storage: StorageTargetPayloadV1,
  company: string,
  sourceId: string,
  expectedRevision: number,
  unbound: () => Error,
  /** BILLING-RULES slice 1: the source type's rule set, if declared. */
  ruleSet?: BillingRuleSetDeclaration,
): Promise<SemanticOperationResultEnvelope> {
  const entityOf = (entityId: string): Entity => {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity?.legalEntity) throw unbound();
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
  const source = entityOf(generation.sourceEntityId);
  const lineRelation = storage.relations.find(
    (x) => x.relationId === bill.lines.relationId,
  );
  if (!lineRelation) throw unbound();
  const lineEntity = entityOf(lineRelation.sourceEntityId);
  const issue = parsePinnedOperationCatalog(
    r.view.projections.operation.payload,
  )
    .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
    .find(
      (binding) =>
        isOpenItemIssue(binding) &&
        binding.item.entityId === bill.documentEntityId,
    );
  if (!isOpenItemIssue(issue) || !issue.item.lines) throw unbound();
  const item = issue.item;
  entityOf(item.entityId);
  const stateFieldId = sourceStateFieldId(
    r.view.projections.operation.payload,
    source.entityId,
  );
  const stateColumn =
    stateFieldId === undefined ? undefined : columnOf(source, stateFieldId);
  const earnedOnHeader =
    bill.earned.kind === 'field' &&
    source.columns.some(
      (c) =>
        c.canonicalFieldId === (bill.earned as { fieldId: string }).fieldId,
    );
  const taxFieldId =
    bill.lines.taxCode && 'fieldId' in bill.lines.taxCode
      ? bill.lines.taxCode.fieldId
      : undefined;
  const taxOnLine =
    taxFieldId !== undefined &&
    lineEntity.columns.some((c) => c.canonicalFieldId === taxFieldId);
  // X5 fix round 1: a header tax code is fenced like a header earned day.
  // BILLING-RULES §4.1, A7: every field a rule reads joins the fence; the
  // cap is counted over both members and refused, never sliced.
  const fenced = billFenceWithRules(
    bill,
    earnedOnHeader,
    taxFieldId !== undefined && !taxOnLine,
    ruleSet,
  );
  const fenceKeys = fenced.header;
  const customerKeys = fenced.customer;
  if (fenceKeys.length + customerKeys.length > DOCGEN_HEADER_FENCE_CAP)
    throw Object.assign(
      new Error(
        `billingRules.fenceOverflow: ${generation.label} reads more than ${String(DOCGEN_HEADER_FENCE_CAP)} fields; nothing was drafted.`,
      ),
      { code: 'SEMANTIC_OPERATION_INPUT_INVALID' },
    );
  const holdStates = bill.holdStateIds ?? generation.gateStateIds;
  const digest = billDeclarationDigest(bill, billingRuleSetDigest(ruleSet));
  // The customer record type, read for customer operands (one hop).
  const customerEntity =
    customerKeys.length > 0
      ? storage.entities.find(
          (e) =>
            e.entityId ===
            storage.relations.find(
              (x) =>
                x.relationId === bill.counterpartyRelationId &&
                x.sourceEntityId === source.entityId,
            )?.targetEntityId,
        )
      : undefined;
  if (customerKeys.length > 0 && !customerEntity) throw unbound();
  const ruleLineFields = [
    ...new Set(
      (ruleSet?.rules ?? []).flatMap((rule) =>
        ruleOperands(rule)
          .filter((o) => o.on === 'line')
          .map((o) => o.fieldId),
      ),
    ),
  ];
  const showGross = ruleSet?.show?.grossFieldId;
  const showNote = ruleSet?.show?.noteFieldId;
  const scope = [r.context.tenantId, r.context.environmentId] as const;
  const tenantScope = {
    tenantId: r.context.tenantId,
    environmentId: r.context.environmentId,
  };
  // The record's and each line's name in a sentence: the first stored text.
  const nameColumn = (entity: Entity, skip?: string) =>
    entity.columns.find(
      (c) =>
        c.fieldContract.fieldKind === 'textFieldType' &&
        c.canonicalFieldId !== skip,
    )?.physicalName;
  const lineNumberField = docgenLineNumberFieldId(lineEntity.entityId);
  const lineNumber = lineEntity.columns.find(
    (c) => c.canonicalFieldId === lineNumberField,
  )?.physicalName;
  const roleFieldId =
    bill.lines.role && 'fieldId' in bill.lines.role
      ? bill.lines.role.fieldId
      : undefined;
  const earnedFieldId =
    bill.earned.kind === 'field' ? bill.earned.fieldId : undefined;
  const lineCells: readonly (readonly [string, string])[] = [
    ['amount', column(lineEntity, bill.lines.amountFieldId)],
    ...(roleFieldId
      ? [['role', column(lineEntity, roleFieldId)] as const]
      : []),
    ...(taxFieldId && taxOnLine
      ? [['tax', column(lineEntity, taxFieldId)] as const]
      : []),
    ...(earnedFieldId && !earnedOnHeader
      ? [['earned', column(lineEntity, earnedFieldId)] as const]
      : []),
    ...(bill.lines.copy ?? []).map(
      (m, k) => [`copy${String(k)}`, column(lineEntity, m.from)] as const,
    ),
    ...ruleLineFields.map(
      (fieldId) => [`rule:${fieldId}`, column(lineEntity, fieldId)] as const,
    ),
  ];
  const lineName = nameColumn(lineEntity, lineNumberField);
  const headerName = nameColumn(source);
  const headerCells: readonly (readonly [string, string])[] = [
    ...fenceKeys.map((key) => [`fence:${key}`, column(source, key)] as const),
    ...(stateColumn ? [['state', stateColumn] as const] : []),
    ...(headerName ? [['name', identifier(headerName)] as const] : []),
    ...(taxFieldId && !taxOnLine
      ? [['tax', column(source, taxFieldId)] as const]
      : []),
    ...(earnedFieldId && earnedOnHeader
      ? [['earned', column(source, earnedFieldId)] as const]
      : []),
    [
      'currency',
      'fieldId' in bill.currency
        ? column(source, bill.currency.fieldId)
        : 'NULL',
    ],
    ['party', column(source, bill.counterpartyRelationId)],
  ];
  const json = (cells: readonly (readonly [string, string])[]) =>
    `jsonb_build_object(${cells.map(([k, c]) => `'${k}', ${c}::text`).join(',')})`;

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
      // 1. The generation key: no row lock is taken before it (B4).
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('northstar.docgen.bill:' || $1, 0))",
        [
          JSON.stringify([
            ...scope,
            company,
            generation.sourceEntityId,
            bill.lines.relationId,
            bill.documentEntityId,
            sourceId,
          ]),
        ],
      );
      // 2. The source and its live lines as stored (no lock yet).
      const read = await withModuleRuntimeRole(client, async () => {
        const header = await client.query<{
          revision: string;
          cells: Record<string, string | null>;
        }>(
          `SELECT revision::text AS revision, ${json(headerCells)} AS cells
             FROM ${fulfillmentTable(source)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
              AND ${identifier(source.legalEntity!.column)}=$4 AND archived_at IS NULL`,
          [...scope, sourceId, company],
        );
        const lines = await client.query<{
          record_id: string;
          revision: string;
          name: string | null;
          number: string | null;
          cells: Record<string, string | null>;
        }>(
          `SELECT record_id::text, revision::text,
                  ${lineName ? `${identifier(lineName)}::text` : 'NULL::text'} AS name,
                  ${lineNumber ? `${identifier(lineNumber)}::text` : 'NULL::text'} AS number,
                  ${json(lineCells)} AS cells
             FROM ${fulfillmentTable(lineEntity)}
            WHERE tenant_id=$1 AND environment_id=$2
              AND ${identifier(lineRelation.relationColumn.physicalName)}=$3
              AND archived_at IS NULL
            ORDER BY ${lineNumber ? `${identifier(lineNumber)}, ` : ''}record_id`,
          [...scope, sourceId],
        );
        // BILLING-RULES §4.1: the customer's cells a rule reads (no lock
        // yet; held FOR SHARE last, after the source header, below).
        const partyId = header.rows[0]?.cells.party ?? null;
        const customer =
          customerEntity && partyId
            ? (
                await client.query<{
                  revision: string;
                  cells: Record<string, string | null>;
                }>(
                  `SELECT revision::text AS revision, ${json(
                    customerKeys.map(
                      (key) => [key, column(customerEntity, key)] as const,
                    ),
                  )} AS cells
                     FROM ${fulfillmentTable(customerEntity)}
                    WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                      AND archived_at IS NULL`,
                  [...scope, partyId],
                )
              ).rows[0]
            : undefined;
        return { header: header.rows[0], lines: lines.rows, customer };
      });
      const head = read.header;
      if (!head || Number(head.revision) !== expectedRevision) refused(STALE);
      const blank = (v: string | null | undefined) =>
        v === null || v === undefined || v === '' ? null : v;
      const recordName = blank(head.cells.name) ?? generation.label;
      // A state in words: a Customize state ID ends in its entity's local
      // name and the state's label (`…state.custom_work_order_in_progress`).
      const entityLocal = source.entityId.slice(
        source.entityId.indexOf(':entity.') + ':entity.'.length,
      );
      const stateWords = (stateId: string | null) => {
        if (stateId === null) return 'in no state';
        const local = stateId.slice(stateId.indexOf(':state.') + 7);
        const words = (
          local.startsWith(`${entityLocal}_`)
            ? local.slice(entityLocal.length + 1)
            : local
        ).replace(/_/gu, ' ');
        return words.charAt(0).toUpperCase() + words.slice(1);
      };
      const or = (names: readonly string[]) =>
        names.length < 2
          ? (names[0] ?? '')
          : `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}`;
      const nameOf = (line: (typeof read.lines)[number]) =>
        `${blank(line.name) ?? `Line ${line.number ?? ''}`.trim()} on ${recordName}`;
      // The supplied rows of this source (A7, W2c): live and released.
      const supplied = (
        await client.query<SuppliedRow>(
          `SELECT line_id::text, item_id::text, line_revision::text, supply_key, counterparty_id::text, currency,
                  sources, header_fence, hold, declaration_digest, issued, released
             FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)`,
          [
            DOCGEN_CAPABILITY,
            company,
            billKeyPrefix(generation, bill, sourceId),
          ],
        )
      ).rows.filter((row) => !row.released);
      const states = await suppliedLineStates(
        client,
        storage,
        issue,
        tenantScope,
        supplied.filter((row) => !row.issued).map((row) => row.line_id),
      );
      const liveLines = new Map(read.lines.map((l) => [l.record_id, l]));
      if (
        (holdStates?.length || generation.gateStateIds?.length) &&
        !stateColumn
      )
        throw unbound();
      const state = blank(head.cells.state);
      const held = !holdStates?.length || holdStates.includes(state ?? '');
      const partyNow = blank(head.cells.party);
      const fenceNow: SuppliedHeaderCell[] = [
        ...fenceKeys.map((key) => ({
          entityId: source.entityId,
          recordId: sourceId,
          key,
          value: blank(head.cells[`fence:${key}`]),
        })),
        // BILLING-RULES §4.1: a customer field is a cell on the customer.
        ...(customerEntity && partyNow
          ? customerKeys.map((key) => ({
              entityId: customerEntity.entityId,
              recordId: partyNow,
              key,
              value: blank(read.customer?.cells[key]),
            }))
          : []),
      ];
      const sameFence = (cells: readonly SuppliedHeaderCell[]) =>
        cells.length === fenceNow.length &&
        cells.every(
          (cell, k) =>
            cell.entityId === fenceNow[k]!.entityId &&
            cell.recordId === fenceNow[k]!.recordId &&
            cell.key === fenceNow[k]!.key &&
            cell.value === fenceNow[k]!.value,
        );
      const withdraw: string[] = [];
      const notes: string[] = [];
      const refusals: string[] = [];
      const covered = new Set<string>();
      const candidates = new Map<
        string,
        { counterpartyId: string; currency: string; company: string }
      >();
      for (const row of supplied) {
        const lineId = row.sources[0]?.recordId ?? '';
        const line = liveLines.get(lineId);
        if (row.issued) {
          covered.add(lineId);
          // A3: an issued row is compared on the line revision only.
          if (line && String(row.sources[0]?.revision) !== line.revision)
            notes.push(
              `${nameOf(line)} is already on an issued invoice. Void that invoice or add a line by hand.`,
            );
          continue;
        }
        const now = states.get(row.line_id);
        if (now?.documentDraft && !now.documentArchived)
          candidates.set(row.item_id, {
            counterpartyId: now.counterpartyId,
            currency: now.currency,
            company: now.company,
          });
        if (!line) {
          // A4: a removed source line is withdrawn without a re-draft.
          withdraw.push(row.line_id);
          notes.push(`Removed a line of ${recordName} from its open invoice.`);
          continue;
        }
        if (!held) {
          // N5: outside the hold states the row is withdrawn.
          withdraw.push(row.line_id);
          covered.add(lineId);
          notes.push(`Removed ${nameOf(line)} from its open invoice.`);
          continue;
        }
        const stale =
          String(row.sources[0]?.revision) !== line.revision ||
          !sameFence(row.header_fence) ||
          row.declaration_digest !== digest ||
          !now ||
          now.archived ||
          now.documentArchived ||
          !now.documentDraft ||
          now.revision !== Number(row.line_revision);
        if (stale) withdraw.push(row.line_id);
        else covered.add(lineId);
      }
      // 3. What to draft: every live line with no live row (new or stale).
      const ready =
        !generation.gateStateIds?.length ||
        generation.gateStateIds.includes(state ?? '');
      const party = blank(head.cells.party);
      const currency =
        'code' in bill.currency
          ? bill.currency.code
          : blank(head.cells.currency);
      type Draft = SuppliedLine & {
        readonly sourceLine: string;
        readonly sourceRevision: number;
        readonly earned: string | undefined;
        readonly adjustments?: {
          readonly grossCents: string;
          readonly steps: readonly unknown[];
          readonly netCents: string;
          readonly companionOf: null;
        };
      };
      const candidates2: (Draft & {
        readonly gross: bigint;
        readonly name: string;
        readonly lineCells: Record<string, string | null>;
      })[] = [];
      let skipped = 0;
      const pending = read.lines.filter((l) => !covered.has(l.record_id));
      if (pending.length && !ready)
        refusals.push(
          `${recordName} is ${stateWords(state)}; bill it once it is ${or(
            (generation.gateStateIds ?? []).map(stateWords),
          )}.`,
        );
      else if (pending.length && (party === null || currency === null))
        refusals.push(`${recordName} has no customer or currency to bill.`);
      else
        for (const line of pending) {
          const amount = cents(line.cells.amount ?? null);
          if (amount === undefined) {
            refusals.push(
              `${nameOf(line)} has an amount that is not a number with at most 2 decimals; correct it and bill again.`,
            );
            continue;
          }
          if (amount === null || amount === 0n) {
            skipped += 1;
            notes.push(
              `${nameOf(line)} is ${amount === null ? 'blank' : '0.00'} and was not billed.`,
            );
            continue;
          }
          if (amount < 0n) {
            refusals.push(
              `${nameOf(line)} has a negative amount; a credit is not billed here.`,
            );
            continue;
          }
          const role = bill.lines.role;
          let roleId: string | undefined;
          if (role && 'roleId' in role) roleId = role.roleId;
          else if (role) {
            const choice = blank(line.cells.role);
            roleId = role.map.find((m) => m.optionId === choice)?.roleId;
            if (roleId === undefined) {
              refusals.push(
                `${nameOf(line)} has no choice for its posting role.`,
              );
              continue;
            }
          }
          const code = bill.lines.taxCode;
          const taxCode =
            code === undefined
              ? undefined
              : 'code' in code
                ? code.code
                : blank(line.cells.tax ?? head.cells.tax);
          if (taxCode === null) {
            refusals.push(`${nameOf(line)} has no tax code.`);
            continue;
          }
          // N2, fix round 1: a stored code outside the catalog grammar is a
          // named per-line refusal, so the withdrawals still commit.
          if (taxCode !== undefined && !TAX_CODE_PATTERN.test(taxCode)) {
            refusals.push(
              `${nameOf(line)} has tax code “${taxCode}”, which is not a code in the tax catalog.`,
            );
            continue;
          }
          const earned =
            bill.earned.kind === 'pressDay'
              ? undefined
              : blank(earnedOnHeader ? head.cells.earned : line.cells.earned);
          if (bill.earned.kind === 'field' && earned === null) {
            refusals.push(`${nameOf(line)} has no date it was earned.`);
            continue;
          }
          candidates2.push({
            lineId: randomUUID(),
            cents: amount.toString(),
            gross: amount,
            name: nameOf(line),
            lineCells: line.cells,
            ...(roleId !== undefined && { roleId }),
            ...(taxCode !== undefined && { taxCode }),
            ...(bill.lines.copy?.length && {
              cells: bill.lines.copy.map((m, k) => ({
                fieldId: m.to,
                value: blank(line.cells[`copy${String(k)}`]),
              })),
            }),
            sourceLine: line.record_id,
            sourceRevision: Number(line.revision),
            earned: earned ?? undefined,
          });
        }
      // BILLING-RULES slice 1 (§3.1, §4.3): the rules stage turns each
      // gross into a net. A rule-zeroed line is drafted at 0.00 and consumed
      // (door R10; a line whose own amount is zero was skipped above, N6).
      const drafts: Draft[] = [];
      if (!ruleSet) drafts.push(...candidates2);
      else if (!refusals.length && candidates2.length) {
        const ruled = applyBillingRules(
          ruleSet,
          candidates2.map((c) => ({
            key: c.lineId,
            grossCents: c.gross,
            roleId: c.roleId,
            cell: (fieldId: string) => blank(c.lineCells[`rule:${fieldId}`]),
          })),
          {
            header: (fieldId) => blank(head.cells[`fence:${fieldId}`]),
            customer: (fieldId) => blank(read.customer?.cells[fieldId]),
          },
        );
        if (!ruled.ok) refusals.push(ruled.refusal);
        else {
          const off = new Map<string, { lines: number; cents: bigint }>();
          for (const [k, out] of ruled.lines.entries()) {
            const c = candidates2[k]!;
            if (out.omit) {
              notes.push(`${c.name}: ${out.labels[0]!}, not shown.`);
              continue;
            }
            if (out.netCents === 0n && out.steps.length)
              notes.push(
                `${c.name}: ${out.labels[0]!}: 0.00 (was ${money(out.grossCents)}).`,
              );
            else
              for (const step of out.steps) {
                const label =
                  ruleSet.rules.find((r) => r.ruleId === step.ruleId)?.label ??
                  step.ruleId;
                const sum = off.get(label) ?? { lines: 0, cents: 0n };
                off.set(label, {
                  lines: sum.lines + 1,
                  cents: sum.cents + BigInt(step.cents),
                });
              }
            const shown = [
              ...(showGross !== undefined
                ? [{ fieldId: showGross, value: money(out.grossCents) }]
                : []),
              ...(showNote !== undefined
                ? [
                    {
                      fieldId: showNote,
                      value: out.steps.length ? out.labels.join(', ') : null,
                    },
                  ]
                : []),
            ];
            drafts.push({
              lineId: c.lineId,
              cents: out.netCents.toString(),
              ...(c.roleId !== undefined && { roleId: c.roleId }),
              ...(c.taxCode !== undefined && { taxCode: c.taxCode }),
              ...((c.cells?.length || shown.length) && {
                cells: [...(c.cells ?? []), ...shown],
              }),
              sourceLine: c.sourceLine,
              sourceRevision: c.sourceRevision,
              earned: c.earned,
              adjustments: {
                grossCents: out.grossCents.toString(),
                steps: out.steps,
                netCents: out.netCents.toString(),
                companionOf: null,
              },
            });
          }
          for (const [label, sum] of off)
            notes.push(
              `${label} applied to ${String(sum.lines)} line${sum.lines === 1 ? '' : 's'} (−${money(sum.cents)}).`,
            );
        }
      }
      // N2: a refused draft part drafts nothing; the withdrawals commit.
      const lines = refusals.length ? [] : drafts;
      if (!lines.length && !withdraw.length) {
        if (refusals.length) refused(refusals.join(' '));
        // N6: every live line is zero or blank.
        if (skipped && skipped === read.lines.length)
          refused(
            `Every line on ${recordName} is 0.00 or blank; nothing was billed.`,
          );
        refused(`Nothing new to bill on ${recordName}.`);
      }
      // 4. Which draft: a live draft holding this source's rows, same
      // customer, currency and company (slice 2 has no gathering).
      const documentId = lines.length
        ? [...candidates.entries()]
            .filter(
              ([, d]) =>
                d.counterpartyId === party &&
                d.currency === currency &&
                d.company === company,
            )
            .map(([id]) => id)
            .sort()[0]
        : undefined;
      const written = await writeSuppliedDraft(client, {
        storage,
        issue,
        ...tenantScope,
        company,
        counterpartyId: party ?? '',
        currency: currency ?? '',
        documentId,
        lines,
        withdraw,
      });
      // W1: the source lines, then the header, FOR SHARE at what was read.
      await withModuleRuntimeRole(client, async () => {
        const ids = read.lines.map((l) => l.record_id);
        const lineRows = await client.query<{
          record_id: string;
          revision: string;
        }>(
          `SELECT record_id::text, revision::text FROM ${fulfillmentTable(lineEntity)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
              AND archived_at IS NULL ORDER BY record_id FOR SHARE`,
          [...scope, ids],
        );
        if (
          lineRows.rows.length !== ids.length ||
          lineRows.rows.some(
            (row) => liveLines.get(row.record_id)?.revision !== row.revision,
          )
        )
          refused(STALE);
        const header = await client.query(
          `SELECT 1 FROM ${fulfillmentTable(source)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
              AND ${identifier(source.legalEntity!.column)}=$4 AND revision=$5
              AND archived_at IS NULL FOR SHARE`,
          [...scope, sourceId, company, expectedRevision],
        );
        if (header.rowCount !== 1) refused(STALE);
        // BILLING-RULES §4.1: the customer last, after every row lock X5
        // takes, at the revision its cells were read at.
        if (customerEntity && read.customer && partyNow) {
          const held = await client.query(
            `SELECT 1 FROM ${fulfillmentTable(customerEntity)}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                AND revision=$4 AND archived_at IS NULL FOR SHARE`,
            [...scope, partyNow, read.customer.revision],
          );
          if (held.rowCount !== 1) refused(STALE);
        }
      });
      const pressDay = ctx.currentInstant();
      const hold: SuppliedHold | undefined =
        holdStates?.length && stateFieldId
          ? {
              entityId: source.entityId,
              recordId: sourceId,
              fieldId: stateFieldId,
              states: holdStates,
            }
          : undefined;
      const afterReceipt = async (transaction: PoolClient) => {
        await recordSuppliedLines(transaction, {
          supplier: DOCGEN_CAPABILITY,
          operationId: r.definition.operationId,
          requestKey: r.idempotencyKey,
          rows: lines.map((line) => ({
            legalEntityId: company,
            itemId: written.documentId!,
            lineId: line.lineId,
            lineRevision: 1,
            ...(line.earned === undefined
              ? { earnedPeriodEnd: pressDay }
              : { earnedThrough: line.earned }),
            counterpartyId: party!,
            currency: currency!,
            supplyKey: billKey(generation, bill, sourceId, line.sourceLine),
            sources: [
              {
                entityId: lineEntity.entityId,
                recordId: line.sourceLine,
                revision: line.sourceRevision,
              },
            ],
            useFences: [],
            consumeOnce: true,
            headerFence: fenceNow,
            ...(hold && { hold }),
            declarationDigest: digest,
            ...(line.adjustments && { adjustments: line.adjustments }),
          })),
          withdrawn: withdraw,
        });
      };
      const outcome = {
        documentId: written.documentId,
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
        ...(written.documentId && {
          documentId: {
            classification: 'INTERNAL' as const,
            value: written.documentId,
          },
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
                fieldId: auditFieldId('docgen_billed_lines'),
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
            eventType: 'northstar.docgen:event.lines_billed',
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
      readBack = current.records.find((x) => x.recordId === sourceId) ?? null;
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
