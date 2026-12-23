import { randomUUID } from 'node:crypto';

import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  billDeclarationDigest,
  billFenceKeys,
  DOCGEN_CAPABILITY,
  docgenLineNumberFieldId,
  type DocumentGenerationBillTarget,
  type DocumentGenerationDeclaration,
  type DocumentGenerationRelationLines,
} from '../../canonical-model/src/document-generation.js';
import { pricingFieldIds } from '../../canonical-model/src/line-pricing.js';
import type { CompiledDerivedField } from '../../canonical-model/src/line-totals.js';
import {
  billedAmountDiffers,
  DISCOUNT_ON_TAXED_BILL,
  priceSuppliedLine,
  pricingBehind,
  takesDiscount,
  type NamedDiscount,
} from '../../canonical-model/src/priced-supply.js';
import { TAX_CODE_PATTERN } from '../../canonical-model/src/document-tax.js';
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
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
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
  suppliedClaims,
  suppliedLineStates,
  writeSuppliedDraft,
  type ReplacedLine,
  type SuppliedHeaderCell,
  type SuppliedHold,
  type SuppliedLine,
} from './open-item-capability-executor.js';
import {
  draftName,
  droppedWordsNote,
  numberFields,
  readableParty,
  readableWords,
  wordlessNote,
  wordsOfRows,
} from './supplied-line-words.js';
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
 *    re-drafted; an invoice line on which only words were corrected has not
 *    moved, INVOICE-WORDS-1); a draft row whose line is gone (A4) or whose source left the
 *    hold states (N5) is withdrawn; an issued row whose line moved is named
 *    (`alreadyInvoiced`), never re-drafted;
 * 3. a line that must go is withdrawn whatever else the press says (N2), and
 *    named. When the draft part refuses (a blank role or earned day, a
 *    result that is not the amount billed, the gate) nothing is drafted, and a stale
 *    row that issue refuses anyway stays on its draft (PRICED-SUPPLY-1): the
 *    invoice waits instead of losing the line. A zero or blank amount is
 *    skipped and named (N6);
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
type Bill = DocumentGenerationBillTarget & {
  readonly lines: DocumentGenerationRelationLines;
};

function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

/**
 * The refusals of one press as the page can show them (plain-refusals.ts
 * takes at most 600 characters): the last one says what happens to the lines
 * already drafted, so it is always kept, and what is left out is counted. The
 * first reason is always kept too: when long names leave it no room, `names`
 * (as they stand in the sentences) are shortened before it is (BATCH-255).
 */
export function oneSentenceEach(
  refusals: readonly string[],
  names: readonly string[] = [],
): string {
  const whole = refusals.join(' ');
  if (whole.length <= REFUSAL_CHARACTERS) return whole;
  const last = refusals.at(-1)!;
  const briefly = (text: string) =>
    [...new Set(names)]
      .filter((name) => [...name].length > BRIEFEST_NAME)
      .sort((a, b) => b.length - a.length)
      .reduce(
        (said, name) => said.replaceAll(name, cut(name, BRIEFEST_NAME)),
        text,
      );
  // One reason alone is said once.
  if (refusals.length === 1) return cut(briefly(last), REFUSAL_CHARACTERS);
  const said: string[] = [];
  let room = REFUSAL_CHARACTERS - last.length - 40;
  for (const refusal of refusals.slice(0, -1)) {
    room -= refusal.length + 1;
    if (room < 0) break;
    said.push(refusal);
  }
  const left = refusals.length - 1 - said.length;
  if (!said.length) {
    const end = [
      ...(left > 1 ? [`${String(left - 1)} more like this.`] : []),
      briefly(last),
    ].join(' ');
    const first = REFUSAL_CHARACTERS - end.length - 1;
    if (first > 2 * BRIEFEST_NAME)
      return `${cut(briefly(refusals[0]!), first)} ${end}`;
  }
  return [...said, `${String(left)} more like this.`, last].join(' ');
}
const REFUSAL_CHARACTERS = 600;
const BRIEFEST_NAME = 24;
const cut = (text: string, length: number): string =>
  text.length > length
    ? `${[...text.slice(0, length - 1)].join('').trimEnd()}…`
    : text;

/** A record's name inside a sentence: a long one never crowds out the reason. */
export const briefName = (name: string): string =>
  [...name].length > 60 ? `${[...name].slice(0, 59).join('')}…` : name;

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
  bill: DocumentGenerationBillTarget,
  sourceId: string,
): string {
  if (bill.lines.kind !== 'relation')
    throw new Error('Clocked time has its own supply key.');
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

/**
 * PRICED-SUPPLY-1: the pinned derivations of one line type, as its own create
 * operation computes them (empty when nothing on the line is computed;
 * undefined when the release has no such operation to read them from).
 */
function lineDerivations(
  operationPayload: unknown,
  entityId: string,
): readonly CompiledDerivedField[] | undefined {
  for (const op of parsePinnedOperationCatalog(operationPayload))
    if (
      op.effect.kind === 'createRecordEffect' &&
      op.effect.entity.targetId === entityId
    )
      return (
        (
          op as {
            inputContract?: {
              derivedFields?: readonly CompiledDerivedField[];
            };
          }
        ).inputContract?.derivedFields ?? []
      );
  return undefined;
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
  // Required fields of the drafted line, by field ID, with a name for the
  // refusal sentence (the field ID's last part when no label is stored).
  const requiredLineFields = new Map(
    storage.entities.flatMap((entity) =>
      entity.columns
        .filter(
          (c) =>
            c.fieldContract.required &&
            (bill.lines.words?.toFieldId === c.canonicalFieldId ||
              (bill.lines.copy ?? []).some((m) => m.to === c.canonicalFieldId)),
        )
        .map(
          (c) =>
            [
              c.canonicalFieldId,
              c.canonicalFieldId.split(':field.').pop()!.replaceAll('_', ' '),
            ] as const,
        ),
    ),
  );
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
  // INVOICE-WORDS-1: what a line bills beside its amount: its numbers (a
  // quantity, a price) and the day it was earned.
  const billedNumbers = [
    ...numberFields(lineEntity, docgenLineNumberFieldId(lineEntity.entityId)),
    ...(bill.earned.kind === 'field' && !earnedOnHeader
      ? [bill.earned.fieldId]
      : []),
  ];
  const holdStates = bill.holdStateIds ?? generation.gateStateIds;
  const digest = billDeclarationDigest(bill);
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
  const taxFieldId =
    bill.lines.taxCode && 'fieldId' in bill.lines.taxCode
      ? bill.lines.taxCode.fieldId
      : undefined;
  const taxOnLine =
    taxFieldId !== undefined &&
    lineEntity.columns.some((c) => c.canonicalFieldId === taxFieldId);
  // Fix round 1: a header tax code is fenced like a header earned day.
  const fenceKeys = billFenceKeys(
    bill,
    earnedOnHeader,
    taxFieldId !== undefined && !taxOnLine,
  );
  const earnedFieldId =
    bill.earned.kind === 'field' ? bill.earned.fieldId : undefined;
  // PRICED-SUPPLY-1: the document's own pricing (run once by this press), and
  // the rules already behind the source amount (is it after its discount?).
  const operations = r.view.projections.operation.payload;
  const documentLines = lineDerivations(operations, item.lines!.entityId);
  // Never bill onto a line whose own rules cannot be read.
  if (!documentLines) throw unbound();
  const documentAmount = documentLines.find(
    (d) => d.fieldId === item.lines!.amountFieldId,
  );
  const sourceLineRules = lineDerivations(operations, lineEntity.entityId);
  if (!sourceLineRules) throw unbound();
  const sourceRules = pricingBehind(sourceLineRules, bill.lines.amountFieldId);
  const sourceRuleFields = [...new Set(sourceRules.flatMap(pricingFieldIds))];
  const lineCells: readonly (readonly [string, string])[] = [
    ...sourceRuleFields.map(
      (id, k) => [`rule${String(k)}`, column(lineEntity, id)] as const,
    ),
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

  // Who may read what the sentences below tell about, asked before the press
  // opens its transaction (a press never holds two connections).
  const told = [source.entityId, lineEntity.entityId];
  const invoiceLine = item.lines!.entityId;
  const readable = await readableRecordTypes(
    r.view,
    ctx.queryGateway,
    company,
    [...told, invoiceLine],
  );
  const partyTypeOf = storage.entities.find(
    (e) =>
      e.entityId ===
      storage.relations.find(
        (x) => x.relationId === bill.counterpartyRelationId,
      )?.targetEntityId,
  );
  const partyReadable =
    bill.lines.words !== undefined &&
    partyTypeOf !== undefined &&
    (await readableParty(r.view, ctx.queryGateway, company, partyTypeOf));
  const wordsReadable = await readableWords(
    r.view,
    ctx.queryGateway,
    company,
    storage,
    lineEntity,
    bill.lines.words,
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
        return { header: header.rows[0], lines: lines.rows };
      });
      const head = read.header;
      if (!head || Number(head.revision) !== expectedRevision) refused(STALE);
      const blank = (v: string | null | undefined) =>
        v === null || v === undefined || v === '' ? null : v;
      const recordName = briefName(blank(head.cells.name) ?? generation.label);
      const shownName = (line: {
        readonly name: string | null;
        readonly number: string | null;
      }): string =>
        briefName(blank(line.name) ?? `Line ${line.number ?? ''}`.trim());
      /** A sentence about the record alone, and one about its lines. */
      const ofRecord = (text: string, plain: string): PressSentence => ({
        text,
        plain,
        about: [source.entityId],
      });
      const ofLine = (text: string, plain: string): PressSentence => ({
        text,
        plain: `${plain} Ask someone who may read the lines of this record.`,
        about: told,
      });
      const refuseWith = (...sentences: readonly PressSentence[]): never =>
        refused(
          oneSentenceEach(
            sayFor(sentences, readable).map(({ text }) => text),
            [recordName, ...read.lines.map(shownName)],
          ),
        );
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
        `${shownName(line)} on ${recordName}`;
      const cannotBill = (line: (typeof read.lines)[number], why: string) =>
        ofLine(
          `${nameOf(line)} ${why}`,
          'A line of this record cannot be billed as it stands.',
        );
      // INVOICE-WORDS-1: what each line says, as it is called now.
      const said = await wordsOfRows(
        client,
        {
          storage,
          ...tenantScope,
          company,
          billed: lineEntity,
          document: entityOf(item.lines!.entityId),
          words: bill.lines.words,
          readable: wordsReadable,
        },
        read.lines.map((line) => line.record_id),
      );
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
        suppliedClaims(r.view, supplied),
      );
      const liveLines = new Map(read.lines.map((l) => [l.record_id, l]));
      if (
        (holdStates?.length || generation.gateStateIds?.length) &&
        !stateColumn
      )
        throw unbound();
      const state = blank(head.cells.state);
      const held = !holdStates?.length || holdStates.includes(state ?? '');
      const fenceNow: SuppliedHeaderCell[] = fenceKeys.map((key) => ({
        entityId: source.entityId,
        recordId: sourceId,
        key,
        value: blank(head.cells[`fence:${key}`]),
      }));
      const sameFence = (cells: readonly SuppliedHeaderCell[]) =>
        cells.length === fenceNow.length &&
        cells.every(
          (cell, k) =>
            cell.key === fenceNow[k]!.key && cell.value === fenceNow[k]!.value,
        );
      /** The discounts of one line, as a refusal names them: copied, not copied. */
      const lineDiscounts = (
        cells: Record<string, string | null>,
      ): [NamedDiscount[], NamedDiscount[]] => {
        const into = pricingFieldIds(documentAmount?.pricing ?? {});
        const copies = (bill.lines.copy ?? []).flatMap((m, k) =>
          into.includes(m.to)
            ? [{ id: m.from as string, value: cells[`copy${String(k)}`] }]
            : [],
        );
        const lineLocal = `${lineEntity.entityId.split(':entity.').pop()!}_`;
        const named = (
          all: readonly { id: string; value: string | null | undefined }[],
        ) =>
          all.flatMap(({ id, value }) => {
            const text = blank(value);
            if (text === null || text === 'false' || /^0*\.?0*$/u.test(text))
              return [];
            const local = id.split(':field.').pop()!;
            const name = (
              local.startsWith(lineLocal)
                ? local.slice(lineLocal.length)
                : local
            ).replace(/_/gu, ' ');
            return [
              {
                name: `“${name.charAt(0).toUpperCase()}${name.slice(1)}”`,
                value:
                  text === 'true'
                    ? 'ticked'
                    : text.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, ''),
              },
            ];
          });
        return [
          named(copies),
          named(
            sourceRuleFields
              .map((id, k) => ({ id, value: cells[`rule${String(k)}`] }))
              .filter(({ id }) => !copies.some((c) => c.id === id)),
          ),
        ];
      };
      const withdraw: string[] = [];
      /**
       * PRICED-SUPPLY-1: draft rows to replace, by source line. `kept`: issue
       * refuses the row as it stands, so it can wait on its draft while its
       * line cannot be drafted again. `shown`: it is on a live draft. `onDraft`:
       * its draft is live, whatever became of the line.
       */
      const stale = new Map<
        string,
        { rowId: string; kept: boolean; shown: boolean; onDraft: boolean }
      >();
      const notes: PressSentence[] = [];
      const refusals: PressSentence[] = [];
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
              ofLine(
                `${nameOf(line)} is already on an issued invoice. Void that invoice or add a line by hand.`,
                'A line of this record changed after its invoice was issued.',
              ),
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
          notes.push(
            ofRecord(
              `Removed a line of ${recordName} from its open invoice.`,
              'Removed a line of this record from its open invoice.',
            ),
          );
          continue;
        }
        if (!held) {
          // N5: outside the hold states the row is withdrawn.
          withdraw.push(row.line_id);
          covered.add(lineId);
          notes.push(
            ofLine(
              `Removed ${nameOf(line)} from its open invoice.`,
              'Removed a line of this record from its open invoice.',
            ),
          );
          continue;
        }
        const onDraft = !!now && !now.documentArchived && now.documentDraft;
        const shown = onDraft && !now.archived;
        // What issue compares itself (openItem.lineSourceChanged).
        const moved =
          String(row.sources[0]?.revision) !== line.revision ||
          row.header_fence.some((cell) =>
            fenceNow.some((f) => f.key === cell.key && f.value !== cell.value),
          ) ||
          now?.revision !== Number(row.line_revision);
        if (
          moved ||
          !shown ||
          !sameFence(row.header_fence) ||
          row.declaration_digest !== digest
        )
          stale.set(lineId, {
            rowId: row.line_id,
            kept: moved || !shown,
            shown,
            onDraft,
          });
        else covered.add(lineId);
      }
      /** INVOICE-WORDS-1: the row a re-drafted line stands for. */
      const replaced = (
        line: (typeof read.lines)[number],
      ): ReplacedLine | undefined => {
        const row = stale.get(line.record_id);
        return (
          row && {
            lineId: row.rowId,
            bills: {
              entityId: lineEntity.entityId,
              recordId: line.record_id,
              revision: Number(line.revision),
              fieldIds: billedNumbers,
            },
          }
        );
      };
      // 3. What to draft: every live line with no live row (new or stale).
      const ready =
        !generation.gateStateIds?.length ||
        generation.gateStateIds.includes(state ?? '');
      const party = blank(head.cells.party);
      const currency =
        'code' in bill.currency
          ? bill.currency.code
          : blank(head.cells.currency);
      const drafts: (SuppliedLine & {
        readonly sourceLine: string;
        readonly sourceRevision: number;
        readonly earned: string | undefined;
      })[] = [];
      let skipped = 0;
      const unbilled: { lineId: string; words: string }[] = [];
      const pending = read.lines.filter((l) => !covered.has(l.record_id));
      let wordless = 0;
      if (pending.length && !ready)
        refusals.push(
          ofRecord(
            `${recordName} is ${stateWords(state)}; bill it once it is ${or(
              (generation.gateStateIds ?? []).map(stateWords),
            )}.`,
            'This record is not in a state in which it is billed.',
          ),
        );
      else if (pending.length && (party === null || currency === null))
        refusals.push(
          ofRecord(
            `${recordName} has no customer or currency to bill.`,
            'This record has no customer or currency to bill.',
          ),
        );
      else
        for (const line of pending) {
          // The amount the owner chose to bill, and what the line stores.
          const chosen = cents(line.cells.amount ?? null);
          let amount = chosen;
          const copied = (bill.lines.copy ?? []).map((m, k) => ({
            fieldId: m.to as string,
            value: blank(line.cells[`copy${String(k)}`]),
          }));
          // PRICED-SUPPLY-1: the document's rules price the line, once.
          if (documentAmount?.pricing && chosen != null) {
            const priced = priceSuppliedLine(
              documentLines,
              documentAmount.fieldId,
              Object.fromEntries(copied.map((c) => [c.fieldId, c.value])),
            );
            if (priced.kind === 'refused') {
              refusals.push(cannotBill(line, priced.reason));
              continue;
            }
            amount = cents(priced.amount);
            // The result decides: both figures agree, or nothing is billed.
            const differs =
              amount == null
                ? null
                : billedAmountDiffers(
                    chosen,
                    amount,
                    ...lineDiscounts(line.cells),
                    sourceLineRules.some(
                      (d) => d.fieldId === bill.lines.amountFieldId,
                    ),
                  );
            if (differs !== null) {
              refusals.push(cannotBill(line, differs));
              continue;
            }
            for (const [fieldId, value] of Object.entries(priced.computed))
              copied.push({ fieldId, value });
          }
          if (bill.lines.words)
            copied.push({
              fieldId: bill.lines.words.toFieldId,
              value: said.get(line.record_id) ?? null,
            });
          if (amount === undefined) {
            refusals.push(
              cannotBill(
                line,
                'has an amount that is not a number with at most 2 decimals; correct it and bill again.',
              ),
            );
            continue;
          }
          if (amount === null || amount === 0n) {
            skipped += 1;
            unbilled.push({
              lineId: line.record_id,
              words: `${nameOf(line)} is ${amount === null ? 'blank' : '0.00'} and was not billed`,
            });
            continue;
          }
          if (amount < 0n) {
            refusals.push(
              cannotBill(
                line,
                'has a negative amount; a credit is not billed here.',
              ),
            );
            continue;
          }
          // Tax on a discount is the owner's decision: refused until made.
          if (
            issue.tax &&
            (takesDiscount(sourceRules, (id) =>
              blank(line.cells[`rule${String(sourceRuleFields.indexOf(id))}`]),
            ) ||
              (documentAmount?.pricing &&
                takesDiscount(
                  [documentAmount.pricing],
                  (id) => copied.find((c) => c.fieldId === id)?.value ?? null,
                )))
          ) {
            refusals.push(cannotBill(line, DISCOUNT_ON_TAXED_BILL));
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
                cannotBill(line, 'has no choice for its posting role.'),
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
            refusals.push(cannotBill(line, 'has no tax code.'));
            continue;
          }
          // N2, fix round 1: a stored code outside the catalog grammar is a
          // named per-line refusal, so the withdrawals still commit.
          if (taxCode !== undefined && !TAX_CODE_PATTERN.test(taxCode)) {
            refusals.push(
              cannotBill(
                line,
                `has tax code “${taxCode}”, which is not a code in the tax catalog.`,
              ),
            );
            continue;
          }
          const earned =
            bill.earned.kind === 'pressDay'
              ? undefined
              : blank(earnedOnHeader ? head.cells.earned : line.cells.earned);
          if (bill.earned.kind === 'field' && earned === null) {
            refusals.push(cannotBill(line, 'has no date it was earned.'));
            continue;
          }
          // STORAGE-RETIRE-2 (review M3): the application refuses a blank
          // copied into a required invoice-line field itself; the column's
          // NOT NULL may be deferred or relaxed and is only a second guard.
          const blankRequired = (bill.lines.copy ?? []).find(
            (m, k) =>
              requiredLineFields.has(m.to) &&
              blank(line.cells[`copy${String(k)}`]) === null,
          );
          if (blankRequired) {
            refusals.push(
              cannotBill(
                line,
                `has no value for ${requiredLineFields.get(blankRequired.to)!}, which the invoice line requires.`,
              ),
            );
            continue;
          }
          const wordsField = bill.lines.words?.toFieldId;
          if (wordsField !== undefined && !said.has(line.record_id)) {
            // A required field of the invoice line is never left blank.
            if (requiredLineFields.has(wordsField)) {
              refusals.push(
                cannotBill(
                  line,
                  `has no words for ${requiredLineFields.get(wordsField)!}, which the invoice line requires.`,
                ),
              );
              continue;
            }
            wordless += 1;
          }
          drafts.push({
            lineId: randomUUID(),
            cents: amount.toString(),
            ...(roleId !== undefined && { roleId }),
            ...(taxCode !== undefined && { taxCode }),
            ...(copied.length && { cells: copied }),
            replaces: replaced(line),
            sourceLine: line.record_id,
            sourceRevision: Number(line.revision),
            earned: earned ?? undefined,
          });
        }
      // N2: a refused draft part drafts nothing; what must go still goes.
      const lines = refusals.length ? [] : drafts;
      if (lines.length && wordless)
        notes.push(
          ofRecord(
            wordlessNote(wordless, bill.lines.words!, wordsReadable),
            wordlessNote(wordless, bill.lines.words!, wordsReadable),
          ),
        );
      const waiting: string[] = [];
      const blocked = refusals.length > 0;
      for (const [lineId, row] of stale)
        if (blocked && row.kept) {
          if (row.shown) waiting.push(nameOf(liveLines.get(lineId)!));
          else if (row.onDraft)
            // The draft still counts this line, so issue refuses the invoice.
            refusals.push(
              ofLine(
                `${nameOf(liveLines.get(lineId)!)} was taken off its open invoice by hand; that invoice cannot be issued until the button is pressed again without a refusal.`,
                'A line of this record was taken off its open invoice by hand; that invoice cannot be issued until the button is pressed again without a refusal.',
              ),
            );
        } else {
          withdraw.push(row.rowId);
          if (refusals.length)
            notes.push(
              ofLine(
                `${nameOf(liveLines.get(lineId)!)} was taken off its open invoice, because the rules of this button changed since it was drafted.`,
                'A line of this record was taken off its open invoice, because the rules of this button changed since it was drafted.',
              ),
            );
        }
      for (const { lineId, words } of unbilled)
        notes.push(
          !refusals.length && stale.get(lineId)?.shown
            ? ofLine(
                `${words}; its earlier line was taken off the open invoice.`,
                'A line of this record was not billed, and its earlier line was taken off the open invoice.',
              )
            : ofLine(`${words}.`, 'A line of this record was not billed.'),
        );
      if (waiting.length)
        refusals.push(
          ofLine(
            `${waiting.length === 1 ? `${waiting[0]!} stays` : `${String(waiting.length)} lines of ${recordName} stay`} on ${waiting.length === 1 ? 'its' : 'their'} open invoice as ${waiting.length === 1 ? 'it was' : 'they were'}. That invoice cannot be issued until this is corrected and the button is pressed again.`,
            'What was billed before stays on its open invoice as it was. That invoice cannot be issued until this is corrected and the button is pressed again.',
          ),
        );
      if (!lines.length && !withdraw.length) {
        if (refusals.length) refuseWith(...refusals);
        // N6: every live line is zero or blank.
        if (skipped && skipped === read.lines.length)
          refuseWith(
            ofLine(
              `Every line on ${recordName} is 0.00 or blank; nothing was billed.`,
              'Nothing on this record was billed.',
            ),
          );
        refuseWith(
          ofRecord(
            `Nothing new to bill on ${recordName}.`,
            'Nothing new to bill on this record.',
          ),
        );
      }
      // 4. Which draft: a live draft holding this source's rows, same
      // customer, currency and company (slice 2 has no gathering).
      const documentId = lines.length
        ? ([...candidates.entries()]
            .filter(
              ([, d]) =>
                d.counterpartyId === party &&
                d.currency === currency &&
                d.company === company,
            )
            .map(([id]) => id)
            .sort()[0] ??
          // HOURS-TO-BILL-1: the draft this record's clocked time is on.
          (await openDraftsOf(client, {
            storage,
            issue,
            ...tenantScope,
            company,
            view: r.view,
            prefix: ['$time', generation.sourceEntityId],
            recordId: sourceId,
            counterpartyId: party ?? '',
            currency: currency ?? '',
          })))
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
        claims: suppliedClaims(r.view, supplied),
        // A button whose owner chose words also names the draft it makes.
        ...(bill.lines.words &&
          lines.length &&
          partyTypeOf &&
          documentId === undefined && {
            name: await draftName(client, {
              nameFieldId: bill.draftNameFieldId,
              ...tenantScope,
              document: entityOf(item.entityId),
              party: partyTypeOf,
              partyId: party!,
              partyReadable,
              currency: currency!,
              cents: lines.reduce((sum, l) => sum + BigInt(l.cents), 0n),
              taxed: issue.tax !== undefined,
              instant: ctx.currentInstant(),
            }),
          }),
      });
      notes.push(...droppedWordsNote(written.wordsDropped, invoiceLine));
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
          })),
          withdrawn: withdraw,
        });
      };
      const outcome = {
        documentId: written.documentId,
        drafted: lines.length,
        withdrawn: withdraw.length,
        ...storedPressNotes(sayFor([...notes, ...refusals], readable)),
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
