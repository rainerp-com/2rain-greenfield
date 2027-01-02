import { randomUUID } from 'node:crypto';

import { requireAmountAsApproved } from './approved-amount.js';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { chooseItemFirst, linesWithoutItem } from './line-item-later.js';
import {
  billDeclarationDigest,
  billFenceKeys,
  customerOnLine,
  DOCGEN_CAPABILITY,
  docgenLineNumberFieldId,
  type DocumentGenerationBillTarget,
  type DocumentGenerationDeclaration,
  type DocumentGenerationRelationLines,
  type DocumentGenerationTakenLines,
} from '../../canonical-model/src/document-generation.js';
import { engineTransitionMoves } from '../../canonical-model/src/engine-transition-moves.js';
import { nothingToCredit } from '../../canonical-model/src/let-go.js';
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
import {
  inTaxCatalog,
  taxOfLine,
} from '../../canonical-model/src/document-tax.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import {
  readablePressNotes,
  readableRecordTypes,
  sayFor,
  storedPressNotes,
  type PressSentence,
} from '../../runtime/src/press-notes.js';
import { supplyRefusalSentence } from '../../runtime/src/refusal-sentences.js';
import { billStop } from '../../runtime/src/bill-stages.js';
import { billPressClock, type BillPressClock } from './bill-day-at-press.js';
import { pressStop, pressStopReads } from './billed-stands.js';
import {
  billedBeforeTotal,
  followingDeposit,
  holdDraftsOf,
  lockCovers,
  standingOf,
  needsNoItem,
} from './bill-rules-read.js';
import {
  boughtCosts,
  boughtReads,
  boughtUnread,
  chargedOn,
  differenceOf,
  type BoughtRule,
  type ChargedOn,
} from './bought-cost-read.js';
import {
  BILL_RULE_WORDS,
  differenceText,
} from '../../canonical-model/src/bill-rules.js';
import { DueTermsRefusal } from './due-terms.js';
import { firstStageOf } from './first-stage.js';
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
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import {
  BILL_SHARES,
  billedShares,
  typedPercent,
  nextShare,
  shareMoney,
  percentText,
  percentUnits,
  sameShare,
  shareDescription,
  shareRefusal,
  type NextShare,
  type ShareAnswer,
  type StoredShare,
} from '../../canonical-model/src/bill-share.js';
import {
  amountsOf,
  creditNumbers,
  creditsByQuantity,
  creditTypesOf,
  draftedElsewhere,
  draftReads,
  heldByOtherTypes,
  lockRecordDraft,
  lockShareDraft,
  draftWords,
  invoiceTypesOf,
  openDraftsOf,
  openShareDraft,
  sharesOnDrafts,
  sharesTogether,
  openCredits,
  type ClaimCredit,
} from './docgen-open-drafts.js';
import {
  fulfillmentTable as tableOf,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { boundOwnCompanyBills } from '../../canonical-model/src/own-company-bills.js';
import { ownCompanyStop } from './own-company-stop.js';
import { recordsAbove } from './record-above.js';
import {
  actionLineOwner,
  inActionList,
  listCharges,
} from './record-writer-transaction.js';
import { letGoLines } from './let-go.js';
import { mergedInto } from './record-merge-state.js';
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
  droppedWordsNotes,
  numberFields,
  readableParty,
  readableWords,
  wordlessNote,
  wordsOfRows,
} from './supplied-line-words.js';
import {
  compareDecimal,
  requireSlipRead,
  sameDecimal,
  addDecimal,
  subtractDecimal,
  takenCents,
  takenDescription,
  takenSource,
  type TakenUnit,
} from './docgen-taken.js';
import { handTypedBills } from './docgen-hand-typed.js';
import {
  NOTHING_WORKED,
  workedMoved,
  workedReads,
  writeWorked,
} from './worked-lines.js';
import {
  centsText,
  changedLineSentence,
  comparedAmounts,
  type BillCredit,
  handTypedSentences,
  lineTotalSentences,
  notFromStockSentence,
  plainDecimal,
  billAdvice,
} from '../../canonical-model/src/taken-billing-words.js';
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
 *
 * BILL-TAKEN-1: with `lines.kind: 'taken'` the billed unit is a confirmed
 * slip's line, at the quantity it still has out, times the source line's
 * price (docgen-taken.ts). Review, withdrawal, write and receipt are the
 * same path; its rows also claim the slip line, the source line and the
 * quantity, and the database refuses a second claim (supplied_quantity_claims).
 */
type Entity = StorageTargetPayloadV1['entities'][number];
type Bill = DocumentGenerationBillTarget & {
  readonly lines:
    DocumentGenerationRelationLines | DocumentGenerationTakenLines;
};

function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

/** CUSTOMER-TERMS-1: days to pay that cannot be told refuse the press. */
const dueRefused = (error: unknown): never => {
  if (error instanceof DueTermsRefusal) return refused(error.message);
  throw error;
};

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
export const REFUSAL_CHARACTERS = 600;
const BRIEFEST_NAME = 24;
const cut = (text: string, length: number): string =>
  text.length > length
    ? `${[...text.slice(0, length - 1)].join('').trimEnd()}…`
    : text;

/** A record's name inside a sentence: a long one never crowds out the reason. */
export const briefName = (name: string): string =>
  [...name].length > 60 ? `${[...name].slice(0, 59).join('')}…` : name;

const STALE = 'Something changed while you were billing; try again.';
const SAY_UP_TO =
  'Say up to which percent each line is billed; nothing was billed.';

/** EVERY-LINKED-1: the percents a person typed, by line; undefined for none. */
function typedShares(input: unknown): ReadonlyMap<string, bigint> | undefined {
  if (!Object.hasOwn(input as object, BILL_SHARES)) return undefined;
  const list = (input as Record<string, unknown>)[BILL_SHARES];
  if (!Array.isArray(list) || !list.length) return refused(SAY_UP_TO);
  const typed = new Map<string, bigint>();
  for (const entry of list as readonly unknown[]) {
    const { lineId, upTo } = (entry ?? {}) as Record<string, unknown>;
    const percent =
      typeof lineId === 'string' && typeof upTo === 'string'
        ? typedPercent(upTo)
        : { problem: 'Each percent names its line.' };
    if ('problem' in percent) return refused(percent.problem);
    if (
      typed.has(lineId as string) ||
      Object.keys(entry as object).length !== 2
    )
      return refused('Each line is named once, with its percent.');
    typed.set(lineId as string, percent.upTo);
  }
  return typed;
}

/**
 * The source type's lifecycle state field, as its moves write it (a
 * Customize lifecycle stores its state in a plain column, not a derived
 * state field); undefined when the type has no lifecycle. Where only an engine
 * moves it (an open item is issued and settled, never moved by hand), it is the
 * field that the engine's own moves name (NEXT-STEP-1).
 */
export function sourceStateFieldId(
  operationPayload: unknown,
  entityId: string,
): string | undefined {
  const operations = parsePinnedOperationCatalog(operationPayload);
  for (const op of operations)
    if (
      op.effect.kind === 'transitionStateEffect' &&
      op.effect.entity.targetId === entityId
    )
      return op.effect.stateFieldId;
  return engineTransitionMoves({ operations }).find(
    ({ recordTypeId }) => recordTypeId === entityId,
  )?.fieldId;
}

/** The supply key prefix of one source record (W2c). */
export function billKeyPrefix(
  decl: DocumentGenerationDeclaration,
  bill: DocumentGenerationBillTarget,
  sourceId: string,
): string {
  // A taken claim's key names no invoice type: a live claim on another type
  // must be seen, never drafted over.
  if (bill.lines.kind === 'taken')
    return (
      JSON.stringify([
        '$taken',
        decl.sourceEntityId,
        bill.lines.relationId,
        sourceId,
      ]).slice(0, -1) + ','
    );
  if (bill.lines.kind === 'time')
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
  slipLineId?: string,
  /** The bill line of a share, or of a difference. */
  share?: string,
  kind: 'share' | 'difference' = 'share',
): string {
  if (slipLineId !== undefined)
    return `${billKeyPrefix(decl, bill, sourceId)}${JSON.stringify(lineId)},${JSON.stringify(slipLineId)}]`;
  return JSON.stringify([
    decl.sourceEntityId,
    bill.lines.relationId,
    bill.documentEntityId,
    sourceId,
    lineId,
    // A share is told apart by its own bill line, last: readers take the
    // record from the part before the line.
    ...(share !== undefined ? [`${kind}:${share}`] : []),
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

interface SuppliedRow extends StoredShare {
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
    /** STAGE-BILLS-1: it bills what a cost came in higher, not the line. `of`:
     * what the line owed over all its bills then, asked again at Issue where a
     * supplier's bill says it (LAST-RULES-1). */
    difference?: { cents: string; of?: string };
  }[];
  readonly header_fence: readonly SuppliedHeaderCell[];
  readonly hold: SuppliedHold | null;
  readonly declaration_digest: string | null;
  readonly issued: boolean;
  readonly released: boolean;
  /** BILL-TAKEN-1: the claim (supplied_quantity_claims); null on a whole-line row. */
  readonly quantity_line_id: string | null;
  readonly quantity: string | null;
  readonly amount_minor: string | null;
  /** What issued credit notes took back of it by quantity, and that amount. */
  readonly credited: string;
  readonly credited_minor: string;
  /** The live credits of it that name no quantity: they free nothing. */
  readonly credits: readonly ClaimCredit[];
}

/** What of a claim still counts as billed: less what was credited of it. */
const stillClaimed = (row: SuppliedRow) =>
  subtractDecimal(row.quantity ?? '0', row.credited);
/** Of a claim credited by quantity, what its slip still has out unbilled. */
const creditedStillOut = (row: SuppliedRow, out: string) => {
  const more = subtractDecimal(out, stillClaimed(row));
  return compareDecimal(row.credited, '0') > 0 && compareDecimal(more, '0') > 0
    ? more
    : '0';
};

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
  const compared =
    bill.lines.kind === 'taken'
      ? comparedAmounts(
          r.view.projections.surface.payload,
          generation.label,
          bill.lines,
        )
      : { amounts: [], unnamed: null };
  const taken =
    bill.lines.kind === 'taken'
      ? takenSource(
          r.view.projections.operation.payload,
          storage,
          bill.lines,
          compared.amounts,
          unbound,
        )
      : undefined;
  if (taken)
    await requireSlipRead(ctx, r, taken.slipEntityId, company, refused);
  // The button's own invoice type; for what was taken the others are asked
  // too, because its claims name no invoice type.
  const [issue, ...otherTypes] = invoiceTypesOf(
    r.view.projections.operation.payload,
    bill.documentEntityId,
  );
  if (issue?.item.entityId !== bill.documentEntityId || !issue.item.lines)
    throw unbound();
  const item = issue.item;
  const document = entityOf(item.entityId);
  const share = bill.lines.kind === 'relation' ? bill.lines.share : undefined;
  const typedAll = share && typedShares(r.input);
  const describeFieldId =
    bill.lines.kind === 'taken'
      ? bill.lines.describeFieldId
      : share?.describeFieldId;
  const describeLength =
    storage.entities
      .find((e) => e.entityId === item.lines!.entityId)
      ?.columns.find((c) => c.canonicalFieldId === describeFieldId)
      ?.fieldContract.bounds.maximumLength ?? 80;
  const wordsLength =
    (bill.lines.kind === 'relation' &&
      storage.entities
        .find((e) => e.entityId === item.lines!.entityId)
        ?.columns.find(
          (c) =>
            c.canonicalFieldId ===
            (bill.lines as DocumentGenerationRelationLines).words?.toFieldId,
        )?.fieldContract.bounds.maximumLength) ||
    80;
  // INVOICE-WORDS-1: a line of what was taken is described by its slip.
  const lineSays =
    bill.lines.kind === 'relation' ? bill.lines.words : undefined;
  // Required fields of the drafted line, by field ID, with a name for the
  // refusal sentence (the field ID's last part when no label is stored).
  const requiredLineFields = new Map(
    storage.entities.flatMap((entity) =>
      entity.columns
        .filter(
          (c) =>
            c.fieldContract.required &&
            (lineSays?.toFieldId === c.canonicalFieldId ||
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
  // TOGETHER-1: a customer of each line is fenced with the line itself, whose
  // revision issue compares.
  const perLine = customerOnLine(storage.relations, bill);
  const fenceKeys = billFenceKeys(
    bill,
    earnedOnHeader,
    taxFieldId !== undefined && !taxOnLine,
  ).filter((key) => !perLine || key !== bill.counterpartyRelationId);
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
  const billedFieldId =
    bill.lines.kind === 'relation'
      ? bill.lines.amountFieldId
      : bill.lines.priceFieldId;
  const sourceRules = pricingBehind(sourceLineRules, billedFieldId);
  const sourceRuleFields = [...new Set(sourceRules.flatMap(pricingFieldIds))];
  // STAGE-BILLS-1: what the owner says of these lines.
  const { rules } = generation;
  const lineCells: readonly (readonly [string, string])[] = [
    ...(perLine
      ? [['party', column(lineEntity, bill.counterpartyRelationId)] as const]
      : []),
    ...(rules?.marks
      ? [['mark', column(lineEntity, rules.marks.fieldId)] as const]
      : []),
    ...(rules?.difference
      ? [
          [
            'expected',
            column(lineEntity, rules.difference.expectedFieldId),
          ] as const,
          [
            'actual',
            column(lineEntity, rules.difference.actualFieldId),
          ] as const,
        ]
      : []),
    ...sourceRuleFields.map(
      (id, k) => [`rule${String(k)}`, column(lineEntity, id)] as const,
    ),
    ...(share
      ? [
          ...(share.depositFieldId
            ? [['deposit', column(lineEntity, share.depositFieldId)] as const]
            : []),
        ]
      : []),
    ...(bill.lines.kind === 'relation'
      ? [['amount', column(lineEntity, bill.lines.amountFieldId)] as const]
      : taken!.lineCells),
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
    ['party', perLine ? 'NULL' : column(source, bill.counterpartyRelationId)],
    // The currency of a compared amount, when a field of the record names it.
    ...compared.amounts.flatMap(({ currency }, k) =>
      currency && 'fieldId' in currency && currency.on === 'record'
        ? [[`own${String(k)}`, column(source, currency.fieldId)] as const]
        : [],
    ),
  ];
  const json = (cells: readonly (readonly [string, string])[]) =>
    `jsonb_build_object(${cells.map(([k, c]) => `'${k}', ${c}::text`).join(',')})`;

  // Who may read what the sentences below tell about, asked before the press
  // opens its transaction (a press never holds two connections).
  const invoiceLine = item.lines!.entityId;
  // BILL-TAKEN-1: what was taken is told from the slips and their lines too,
  // and a bill is named by its number only to a person who may read bills.
  const told = [
    source.entityId,
    lineEntity.entityId,
    ...(taken ? [taken.slipEntityId, taken.slipLineEntityId] : []),
  ];
  // LAST-RULES-1: what a supplier billed is hinted at only to who may read it.
  const boughtRule: BoughtRule | undefined =
    bill.lines.kind === 'relation' && generation.rules?.difference?.bought
      ? {
          sourceEntityId: source.entityId,
          linesRelationId: bill.lines.relationId,
          rules: generation.rules,
        }
      : undefined;
  const toldBought = boughtRule
    ? [...told, ...boughtReads({ storage, view: r.view }, boughtRule)]
    : told;
  const toldBill = [...told, document.entityId];
  // An amount of a bill adds up its lines, which have a right of their own.
  const toldBillLines = [...told, ...draftReads(issue)];
  // TIME-PRICE-1: a line worked out from the others says what they come to.
  const toldWorked = [
    ...toldBillLines,
    ...workedReads(r.view, source.entityId, item.entityId),
  ];
  const creditTypes = taken
    ? creditTypesOf(r.view.projections.operation.payload)
    : [];
  const mayRead = await readableRecordTypes(r.view, ctx.queryGateway, company, [
    ...toldWorked,
    ...toldBought,
    ...[...otherTypes, ...creditTypes].flatMap(draftReads),
    ...pressStopReads(r.view, storage, source.entityId),
  ]);
  const unread = boughtRule
    ? await boughtUnread(
        r.view,
        ctx.queryGateway,
        company,
        boughtReads({ storage, view: r.view }, boughtRule),
      )
    : [];
  const readable = new Set([...mayRead].filter((id) => !unread.includes(id)));
  const partyTypeOf = storage.entities.find(
    (e) =>
      e.entityId ===
      storage.relations.find(
        (x) => x.relationId === bill.counterpartyRelationId,
      )?.targetEntityId,
  );
  const partyReadable =
    lineSays !== undefined &&
    partyTypeOf !== undefined &&
    (await readableParty(r.view, ctx.queryGateway, company, partyTypeOf));
  const wordsReadable = await readableWords(
    r.view,
    ctx.queryGateway,
    company,
    storage,
    lineEntity,
    lineSays,
  );
  /** One press for the record, or for one of the customers its lines name. */
  const pressed = {
    one: async (
      client: PoolClient,
      clock: BillPressClock,
      only?: string,
      /** Every ID this customer had before it was merged, with its own. */
      same: ReadonlySet<string | null> = new Set([only ?? null]),
    ) => {
      if (
        !(await holdBusinessWriteFence(client, {
          ...r.view.pointer,
          releaseId: r.view.release.releaseId,
        }))
      )
        throw unbound();
      // STAGE-BILLS-1: before it, one at a time for a record whose agreed total
      // stands for all of it, whichever button or list bills it.
      await lockCovers(client, r.view, scope, source.entityId, sourceId);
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
      // MANY-MAKERS-1: and the key of the draft its buttons share.
      await lockRecordDraft(
        client,
        scope,
        company,
        generation.sourceEntityId,
        bill.documentEntityId,
        sourceId,
      );
      // 2. The source and its live lines as stored (no lock yet).
      const read = await withModuleRuntimeRole(client, async () => {
        const header = await client.query<{
          revision: string;
          cells: Record<string, string | null>;
        }>(
          `SELECT revision::text AS revision, ${json(headerCells)} AS cells
             FROM ${tableOf(source)}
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
             FROM ${tableOf(lineEntity)}
            WHERE tenant_id=$1 AND environment_id=$2
              AND ${identifier(lineRelation.relationColumn.physicalName)}=$3
              AND archived_at IS NULL
            ORDER BY ${lineNumber ? `${identifier(lineNumber)}, ` : ''}record_id`,
          [...scope, sourceId],
        );
        return {
          header: header.rows[0],
          lines: lines.rows,
          // LINES-FOLLOW-1: written in words, their item not chosen yet.
          unchosen: new Map(
            (
              await linesWithoutItem(
                client,
                storage,
                r.view.projections.operation.payload,
                lineEntity.entityId,
                company,
                sourceId,
              )
            ).map((line) => [line.id, line]),
          ),
        };
      });
      const head = read.header;
      if (!head || Number(head.revision) !== expectedRevision) refused(STALE);
      const everyLine = new Set(read.lines.map((line) => line.record_id));
      if (only !== undefined) {
        head.cells.party = only;
        read.lines = read.lines.filter((line) =>
          same.has(line.cells.party ?? null),
        );
        const its = new Set(read.lines.map((line) => line.record_id));
        for (const id of [...read.unchosen.keys()])
          if (!its.has(id)) read.unchosen.delete(id);
      }
      /** What was typed for the lines of this customer. */
      const typed =
        typedAll &&
        new Map(
          [...typedAll].filter(
            ([id]) =>
              !everyLine.has(id) ||
              read.lines.some((line) => line.record_id === id),
          ),
        );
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
      const ofTaken = (
        text: string,
        plain: string,
        about: readonly string[] = told,
      ): PressSentence => ({ ...ofLine(text, plain), about });
      const refuseWith = (...sentences: readonly PressSentence[]): never =>
        refused(
          oneSentenceEach(
            sayFor(sentences, readable).map(({ text }) => text),
            [recordName, ...read.lines.map(shownName)],
          ),
        );
      /** STAGE-BILLS-1: nothing went wrong, and there is nothing to bill. */
      const nothingToBill = (...sentences: readonly PressSentence[]): never => {
        const said = sayFor(sentences, readable).map(({ text }) => text);
        throw Object.assign(
          new Error(
            oneSentenceEach(said, [recordName, ...read.lines.map(shownName)]),
          ),
          { code: 'SEMANTIC_OPERATION_INPUT_INVALID', nothingLeft: said },
        );
      };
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
          words: lineSays,
          readable: wordsReadable,
        },
        read.lines.map((line) => line.record_id),
      );
      // The supplied rows of this source (A7, W2c): live and released.
      const standingRows = (
        await client.query<SuppliedRow>(
          `SELECT line_id::text, item_id::text, line_revision::text, supply_key, counterparty_id::text, currency,
                  sources, header_fence, hold, declaration_digest, issued, released,
                  quantity_line_id::text, quantity::text, amount_minor::text,
                  credited::text, credited_minor::text, credits,
                  share_percent::text, share_agreed_minor::text, share_minor::text,
                  share_deposit_agreed_minor::text, share_deposit_minor::text
             FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)`,
          [
            DOCGEN_CAPABILITY,
            company,
            billKeyPrefix(generation, bill, sourceId),
          ],
        )
      ).rows.filter((row) => !row.released);
      const everyRow =
        only === undefined
          ? standingRows
          : standingRows.filter((row) => same.has(row.counterparty_id));
      // STAGE-BILLS-1: a difference is billed beside its line, never as it.
      const differences = everyRow.filter((row) => row.sources[0]?.difference);
      const supplied = everyRow.filter((row) => !row.sources[0]?.difference);
      const states = await suppliedLineStates(
        client,
        storage,
        issue,
        tenantScope,
        everyRow.filter((row) => !row.issued).map((row) => row.line_id),
        suppliedClaims(r.view, everyRow),
      );
      const elsewhere = taken
        ? await draftedElsewhere(
            client,
            storage,
            otherTypes,
            tenantScope,
            supplied
              .filter((row) => !row.issued && !states.has(row.line_id))
              .map((row) => row.line_id),
            suppliedClaims(r.view, supplied),
          )
        : new Map<string, never>();
      // MANY-MAKERS-1: a line billed whole stands on one bill, of any type.
      const onOtherTypes = taken
        ? []
        : await heldByOtherTypes(
            client,
            storage,
            otherTypes,
            tenantScope,
            r.view,
            company,
            read.lines.map((line) => line.record_id),
            everyRow.map((row) => row.line_id),
          );
      const heldElsewhere = new Map(
        onOtherTypes.flatMap((one) =>
          one.live && !(share && one.share)
            ? [[one.recordId, one] as const]
            : [],
        ),
      );
      /** Claims of a removed line or draft of another type: free again. */
      const stranded: string[] = [];
      const liveLines = new Map(read.lines.map((l) => [l.record_id, l]));
      const takenUnits = taken
        ? await taken.read(client, company, sourceId)
        : [];
      const takenById = new Map(takenUnits.map((u) => [u.id, u]));
      const lineWords = (line: (typeof read.lines)[number]) =>
        blank(line.name) ?? `line ${line.number ?? ''}`.trim();
      /** A bill as a person knows it: its number, or that it is a draft. */
      const billName = async (documentId: string) => {
        const found = await withModuleRuntimeRole(client, () =>
          client.query<{ number: string | null }>(
            `SELECT ${column(document, item.numberFieldId)}::text AS number
               FROM ${tableOf(document)}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
            [...scope, documentId],
          ),
        );
        return (
          blank(found.rows[0]?.number) ??
          (found.rows[0] ? 'a draft bill' : 'another bill')
        );
      };
      const mine = new Set(everyRow.map((row) => row.line_id));
      const others = new Map<string, string | undefined>();
      /** Another live bill of this whole source line, if there is one. */
      const otherBill = async (lineId: string) => {
        if (!others.has(lineId))
          others.set(
            lineId,
            (
              await client.query<{ line_id: string; item_id: string }>(
                'SELECT line_id::text, item_id::text FROM platform.open_item_supplied_by_source($1,$2)',
                [lineEntity.entityId, lineId],
              )
            ).rows.find((row) => !mine.has(row.line_id))?.item_id,
          );
        return others.get(lineId);
      };
      const takenWords = (line: (typeof read.lines)[number]) => ({
        name: nameOf(line),
        ordered: line.cells.ordered ?? null,
        price: line.cells.price ?? null,
        currency:
          'code' in bill.currency
            ? bill.currency.code
            : blank(head.cells.currency),
        totals: compared.amounts.map(({ label, currency }, k) => ({
          label,
          amount: line.cells[`total${String(k)}`] ?? null,
          ...(currency && {
            currency:
              'code' in currency
                ? currency.code
                : blank(
                    (currency.on === 'record' ? head : line).cells[
                      `own${String(k)}`
                    ],
                  ),
          }),
        })),
      });
      const byQuantity = creditsByQuantity(
        r.view.projections.operation.payload,
        bill.documentEntityId,
      );
      // A credit note is told by number and amount only to who may read it.
      const toldCredits = creditTypes.filter((type) =>
        draftReads(type).every((id) => readable.has(id)),
      );
      const creditNumber = await creditNumbers(
        client,
        storage,
        creditTypes,
        { ...tenantScope, company },
        supplied.flatMap((row) => row.credits),
        toldCredits,
      );
      /** Source line -> a claim on it that is more than its slip has out. */
      const cameBack = new Map<
        string,
        {
          back: string;
          documentId: string;
          issued: boolean;
          credit: BillCredit;
        }
      >();
      const toldCredit = ({
        amounts,
        partly = [],
        elsewhere = [],
        voids = [],
      }: BillCredit) =>
        [...amounts, ...partly, ...elsewhere].some((c) => c.number !== null) ||
        voids.some((number) => number !== null)
          ? [...toldBill, ...toldCredits.flatMap(draftReads)]
          : toldBill;
      /** Every live claim on a source line: issued, or on a live draft. */
      const claims: {
        readonly row: SuppliedRow;
        readonly lineId: string;
        /** The type of the draft; undefined when it is no longer released. */
        readonly binding: typeof issue | undefined;
      }[] = [];
      /** Source lines edited after a bill of theirs was issued. */
      const edited = new Set<string>();
      /**
       * What stands of each edited line, once this press is over: what it
       * drafts counts, and so does what waits on any draft; what it withdraws
       * does not.
       */
      const editedLines = async (
        gone: readonly string[],
        fresh: readonly (SuppliedLine & {
          readonly sourceLine: string;
          readonly taken?: TakenUnit | undefined;
        })[],
        documentId?: string,
      ): Promise<readonly PressSentence[]> => {
        const said: PressSentence[] = [];
        for (const lineId of edited) {
          const line = liveLines.get(lineId);
          if (!line || cameBack.has(lineId)) continue;
          const live = claims.filter(
            (c) => c.lineId === lineId && !gone.includes(c.row.line_id),
          );
          const added = fresh.filter((d) => d.sourceLine === lineId);
          const sum = (rows: typeof live) =>
            rows.reduce(
              (n, { row }) =>
                n +
                BigInt(row.amount_minor ?? '0') -
                BigInt(row.credited_minor),
              0n,
            );
          const issued = live.filter(({ row }) => row.issued);
          const bills: string[] = [];
          for (const id of new Set(issued.map(({ row }) => row.item_id)))
            bills.push(await billName(id));
          const drafts: { cents: bigint; name: string }[] = [];
          const reads = new Set(toldBillLines);
          const onDrafts = live.filter(({ row }) => !row.issued);
          for (const id of new Set([
            ...onDrafts.map(({ row }) => row.item_id),
            ...(added.length && documentId ? [documentId] : []),
          ])) {
            const rows = onDrafts.filter(({ row }) => row.item_id === id);
            const binding = id === documentId ? issue : rows[0]?.binding;
            if (binding)
              for (const type of draftReads(binding)) reads.add(type);
            drafts.push({
              cents:
                sum(rows) +
                (id === documentId
                  ? added.reduce((n, d) => n + BigInt(d.cents), 0n)
                  : 0n),
              name: binding
                ? await draftWords(
                    client,
                    storage,
                    binding,
                    { ...tenantScope, company },
                    id,
                  )
                : 'a draft of a kind of bill this application no longer has',
            });
          }
          const units = takenUnits.filter((u) => u.lineId === lineId);
          // Credited goods that never came back are out, and no longer owed.
          const stillOut = live
            .map(({ row }) =>
              creditedStillOut(
                row,
                takenById.get(row.quantity_line_id ?? '')?.out ?? '0',
              ),
            )
            .reduce(addDecimal, '0');
          const counted = new Set([
            ...live.map(({ row }) => row.quantity_line_id),
            ...added.map((d) => d.taken?.id),
          ]);
          const quantity = [
            ...live.map(({ row }) => stillClaimed(row)),
            ...added.map((d) => d.taken?.out ?? '0'),
            stillOut,
          ].reduce(addDecimal, '0');
          said.push(
            ofTaken(
              changedLineSentence({
                name: nameOf(line),
                billed: { cents: sum(issued), bills },
                drafts,
                ordered: line.cells.ordered ?? '0',
                left: subtractDecimal(line.cells.ordered ?? '0', quantity),
                unit: units[0]?.unit ?? '',
                price: line.cells.price ?? '0',
                takenLeft: units
                  .filter((u) => !counted.has(u.id))
                  .map((u) => u.out)
                  .reduce(addDecimal, '0'),
              }),
              'A line of this record changed after part of it was billed.',
              [...reads],
            ),
          );
        }
        return said;
      };
      if (
        (holdStates?.length || generation.gateStateIds?.length) &&
        !stateColumn
      )
        throw unbound();
      const state = blank(head.cells.state);
      // BILL-LINES-STAGE-1: not billed in this stage, and why.
      const first = firstStageOf(source, stateFieldId);
      const stop = billStop(r.view, generation, state, first);
      const stopped = (): PressSentence =>
        ofRecord(
          stop!.sentence(recordName),
          'This record is not in a state in which it is billed.',
        );
      // BILLED-STANDS-1: nor without the work it was started for, or beside
      // an agreed price. What it put on a draft before goes off it.
      const shut = stop
        ? null
        : await withModuleRuntimeRole(client, () =>
            pressStop(
              { client, storage, view: r.view, company },
              { entityId: source.entityId, recordId: sourceId },
              { state, name: recordName },
              share ? 'agreed' : bill.lines.relationId,
              !!rules?.marks,
            ),
          );
      // A button that names no stages bills nothing on a cancelled record, and
      // Issue refuses what it drafted before: it goes, so it holds no other.
      const held =
        !shut &&
        (holdStates?.length ? holdStates.includes(state ?? '') : !stop);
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
      /**
       * EVERY-LINKED-1: what the next bill of a line takes, over every live
       * share of it but this button's own draft, which is drafted again. A
       * line with no percent typed keeps the one its draft was made with.
       */
      const shares = new Map<string, ShareAnswer>();
      const ownDrafts = new Set([
        ...supplied.flatMap((row) => (row.issued ? [] : [row.line_id])),
        // On a removed draft of another type: this press gives it back.
        ...onOtherTypes.flatMap((one) => (one.live ? [] : [one.line_id])),
      ]);
      const standing = share
        ? (
            await client.query<
              StoredShare & {
                line_id: string;
                share_line_id: string;
                item_id: string;
                issued: boolean;
                currency: string;
                party: string;
              }
            >(
              `SELECT line_id::text, share_line_id::text, share_percent::text, share_agreed_minor::text,
                      share_minor::text, share_deposit_agreed_minor::text, share_deposit_minor::text,
                      item_id::text, issued, currency, counterparty_now::text AS party
                 FROM platform.open_item_shares_of($1,$2::uuid[]) s
                WHERE EXISTS (SELECT FROM platform.open_item_supplied_state(ARRAY[s.line_id]) origin
                              WHERE origin.sources#>>'{0,entityId}'=$3)`,
              [
                company,
                read.lines.map((line) => line.record_id),
                lineEntity.entityId,
              ],
            )
          ).rows.filter((row) => !ownDrafts.has(row.line_id))
        : [];
      // MONEY-ASKS-1: billed, so never again, and nothing to give back.
      const letGo = await letGoLines(
        client,
        [...supplied, ...standing].flatMap((row) =>
          row.issued ? [row.line_id] : [],
        ),
      );
      const billedOf = (lineId: string) =>
        billedShares(standing.filter((row) => row.share_line_id === lineId));
      /** The bills that hold those shares, how they are taken back, and what
       * a person has to be able to read to be told. */
      const billsOf = async (rows: typeof standing) => {
        const names: string[] = [];
        const undo: string[] = [];
        const reads = new Set(toldBillLines);
        for (const row of rows) {
          const there = onOtherTypes.find((one) => one.line_id === row.line_id);
          for (const id of there?.reads ?? []) reads.add(id);
          const name = there?.name ?? (await billName(row.item_id));
          if (names.includes(name)) continue;
          names.push(name);
          undo.push(
            letGo.has(row.line_id)
              ? `choose “Bill it again” on ${name}`
              : row.issued
                ? `void ${name}`
                : `remove it from ${name}`,
          );
        }
        return {
          names: names.join(' and '),
          undo: undo.join(' and '),
          reads: [...reads],
        };
      };
      if (typed && [...typed.keys()].some((id) => !liveLines.has(id)))
        refused(STALE);
      const notes: PressSentence[] = [];
      const refusals: PressSentence[] = [];
      // STAGE-BILLS-1: a deposit of the record that follows its lines.
      const followed =
        share && rules?.deposit
          ? await withModuleRuntimeRole(client, () =>
              followingDeposit(
                { client, storage, view: r.view, company },
                { entityId: source.entityId, recordId: sourceId },
                generation,
                bill,
                ownDrafts,
                'code' in bill.currency
                  ? bill.currency.code
                  : blank(head.cells.currency),
              ),
            )
          : undefined;
      const stageUpTo =
        share && !typed
          ? percentUnits(
              rules?.upTo?.find(({ stateId }) => stateId === state)?.percent,
            )
          : null;
      if (share)
        for (const line of read.lines) {
          const agreedMinor = cents(line.cells.amount ?? null);
          const billed = billedOf(line.record_id);
          const drafted = billedShares(
            supplied.filter(
              (row) =>
                !row.issued && row.sources[0]?.recordId === line.record_id,
            ),
          );
          // Pressed with no percent, as an action does: up to what the owner
          // said, and never less than is billed already.
          const byStage =
            stageUpTo !== null
              ? stageUpTo > billed.percent
                ? stageUpTo
                : billed.percent
              : undefined;
          const upTo =
            typed?.get(line.record_id) ??
            byStage ??
            (drafted.percent || drafted.minor
              ? billed.percent + drafted.percent
              : undefined);
          if (upTo === undefined) {
            shares.set(line.record_id, { kind: 'none' });
            continue;
          }
          // A blank, zero, negative or broken amount is told as ever, below.
          if (agreedMinor == null || agreedMinor <= 0n) continue;
          const depositMinor = rules?.deposit
            ? (followed?.parts.get(line.record_id) ?? null)
            : cents(line.cells.deposit ?? null);
          shares.set(
            line.record_id,
            depositMinor === undefined
              ? { kind: 'refused', why: 'depositInvalid' }
              : nextShare({ agreedMinor, upTo, depositMinor }, billed),
          );
        }
      if (followed) {
        const said = followed.otherCurrency
          ? BILL_RULE_WORDS.depositCurrency(recordName, followed.otherCurrency)
          : followed.left > 0n
            ? BILL_RULE_WORDS.depositLeft(recordName, shareMoney(followed.left))
            : followed.left < 0n
              ? BILL_RULE_WORDS.depositOver(
                  recordName,
                  shareMoney(-followed.left),
                )
              : null;
        if (said)
          notes.push(ofLine(said, 'The deposit of this record needs a look.'));
      }
      const withdraw: string[] = [];
      // STAGE-BILLS-1: the lines the owner's rules leave out of this bill, why.
      const ruleScope = { client, storage, view: r.view, company };
      const thisRecord = { entityId: source.entityId, recordId: sourceId };
      const marksNow = rules?.marks
        ? await withModuleRuntimeRole(client, () =>
            standingOf(ruleScope, thisRecord),
          )
        : null;
      const total = marksNow?.totals[0];
      for (const id of [...read.unchosen.keys()])
        if (needsNoItem(marksNow?.line(lineEntity.entityId, id)))
          read.unchosen.delete(id);
      const leftOut = new Map<string, PressSentence>();
      for (const line of marksNow ? read.lines : []) {
        const is = marksNow!.line(lineEntity.entityId, line.record_id);
        if (!is) continue;
        const amount = cents(is.amount);
        const code =
          'code' in bill.currency
            ? bill.currency.code
            : blank(head.cells.currency);
        const why =
          is.mark === 'never'
            ? BILL_RULE_WORDS.never(nameOf(line))
            : is.covered
              ? BILL_RULE_WORDS.covered(nameOf(line), total!.name)
              : is.waits !== null
                ? BILL_RULE_WORDS.waits(
                    nameOf(line),
                    amount && code ? `${code} ${centsText(amount)}` : null,
                    is.waits,
                  )
                : null;
        if (why !== null)
          leftOut.set(
            line.record_id,
            ofLine(why, 'A line of this record is not billed now.'),
          );
        else if (is.neverBooked)
          notes.push(
            ofLine(
              BILL_RULE_WORDS.neverBooked(nameOf(line)),
              'A line of this record was to wait, and there is nothing to wait for.',
            ),
          );
      }
      const sayLeftOut = (lineId: string) => {
        const why = leftOut.get(lineId);
        if (why && !notes.includes(why)) notes.push(why);
      };
      /**
       * PRICED-SUPPLY-1: draft rows to replace, by source line. `kept`: issue
       * refuses the row as it stands, so it can wait on its draft while its
       * line cannot be drafted again. `shown`: it is on a live draft. `onDraft`:
       * its draft is live, whatever became of the line. `returned`: some of
       * its own goods came back, so it can never be issued as it stands.
       */
      const stale = new Map<
        string,
        {
          rowId: string;
          kept: boolean;
          shown: boolean;
          onDraft: boolean;
          returned: boolean;
          name: string;
          /** BILL-TAKEN-1: how much it bills of what was taken. */
          quantity: string | null;
        }
      >();
      // CREDIT-FREES-1: the deposit of a share that was credited and is billed
      // again is proposed a second time; whether it was used is said.
      const again = [...shares].flatMap(([lineId, next]) =>
        next.kind === 'share' && next.deposit?.minor ? [lineId] : [],
      );
      if (again.length) {
        const { rows: freed } = await client.query<{
          share_line_id: string;
          item_id: string;
          deposit: string;
        }>(
          `SELECT share_line_id::text, item_id::text, deposit_minor::text AS deposit
             FROM platform.open_item_freed_deposits($1,$2::uuid[])`,
          [company, again],
        );
        for (const one of freed)
          notes.push({
            text: `${shareMoney(BigInt(one.deposit))} of the deposit belonged to ${await billName(one.item_id)}, which was credited and is billed again here. If it was taken off that bill, it is the customer’s credit now: use that credit on this bill, and do not take it from the deposit a second time.`,
            plain:
              'A part of the deposit belonged to a bill that was credited and is billed again here. Look whether it was used there before you take it off.',
            about: [...toldBillLines],
          });
      }
      const covered = new Set<string>();
      const candidates = new Map<
        string,
        { counterpartyId: string; currency: string; company: string }
      >();
      for (const row of supplied) {
        const lineId = row.sources[0]?.recordId ?? '';
        const line = liveLines.get(lineId);
        // The billed unit: the source line, or the slip line it claims.
        const unitId = row.quantity_line_id ?? lineId;
        const unit = takenById.get(unitId);
        const out = unit?.out ?? '0';
        const cameBackOf =
          row.quantity !== null && compareDecimal(stillClaimed(row), out) > 0;
        const free = letGo.get(row.line_id);
        const returned = cameBackOf && !free;
        const now = states.get(row.line_id);
        const other = now ? undefined : elsewhere.get(row.line_id);
        if (!row.issued && other && !other.live) {
          stranded.push(row.line_id);
          continue;
        }
        // On a live draft of another type it keeps its claim, and so does one
        // found in no type: never released on a guess.
        // EVERY-LINKED-1: an issued share leaves the rest of its line to bill.
        if (row.issued && share && row.share_percent !== null) continue;
        if (row.issued || (taken && !now)) {
          covered.add(unitId);
          // Billed in shares before, whole now or the other way round.
          if (line && !taken && (row.share_percent !== null) !== !!share) {
            notes.push(
              ofLine(
                `${nameOf(line)} is already billed ${share ? 'in full' : 'in shares'}. It is not billed here: ${free ? 'choose “Bill it again” on its voided invoice' : 'void its bills'} first.`,
                'A line of this record is already billed another way.',
              ),
            );
            continue;
          }
          const claim = [plainDecimal(row.quantity ?? '0'), unit?.unit]
            .filter(Boolean)
            .join(' ');
          const what = `${line ? `${nameOf(line)}: ` : ''}${claim} taken on ${unit?.slipName ?? 'a slip'}`;
          if (free && cameBackOf)
            notes.push(
              ofTaken(
                `${plainDecimal(subtractDecimal(stillClaimed(row), out))} of ${what} came back. Its bill was voided and ${nothingToCredit([free])}.`,
                'Goods of this record came back, and nothing is to credit for a voided bill of them.',
              ),
            );
          if (returned) {
            const back = plainDecimal(subtractDecimal(stillClaimed(row), out));
            const bill = row.issued ? await billName(row.item_id) : '';
            const amounts = openCredits(
              row,
              supplied.filter((one) => one.sources[0]?.recordId === lineId),
              decimalUnits(back),
            );
            const credit: BillCredit = {
              credited: row.credits.length > 0,
              amounts: amountsOf(amounts.open, creditNumber),
              partly: amountsOf(amounts.partly, creditNumber),
              elsewhere: amountsOf(amounts.elsewhere, creditNumber),
              voids: amounts.voids.map(
                (one) => creditNumber.get(one.credit) ?? null,
              ),
              creditable:
                row.credits.reduce(
                  (n, c) => n - BigInt(c.amountMinor),
                  BigInt(row.amount_minor ?? '0'),
                ) > 0n,
              offered: byQuantity && bill !== 'another bill',
            };
            cameBack.set(lineId, {
              back,
              documentId: row.item_id,
              issued: row.issued,
              credit,
            });
            // Said on every press, whatever else this press does.
            if (row.issued)
              notes.push(
                ofTaken(
                  `${what} is billed on ${bill}, but ${back} of it came back${credit.credited && !credit.amounts.length ? ' and is not credited' : ''}. ${billAdvice(bill === 'another bill' ? 'that bill' : bill, back, credit)}`,
                  'Goods billed from this record came back, and their bill still charges for them.',
                  toldCredit(credit),
                ),
              );
          }
          if (!row.issued)
            notes.push(
              other
                ? ofTaken(
                    `${what} is already on ${await draftWords(client, storage, other.binding, { ...tenantScope, company }, row.item_id)} and is not billed here${
                      returned
                        ? '. Some of it came back, so that draft cannot be issued: remove the line there and press again.'
                        : '. Issue that draft, or remove the line there and press again.'
                    }`,
                    'Something taken for this record is already on another draft bill.',
                    [...told, ...draftReads(other.binding)],
                  )
                : ofTaken(
                    `${what} was drafted onto a kind of bill this application no longer has, so it is not billed here. Bring that kind of bill back in Customize to issue it or to remove the line.`,
                    'Something taken for this record was drafted onto a kind of bill this application no longer has.',
                  ),
            );
          if (taken) {
            claims.push({ row, lineId, binding: other?.binding });
            if (
              row.issued &&
              line &&
              row.quantity !== null &&
              String(row.sources[0]?.revision) !== line.revision
            )
              edited.add(lineId);
            continue;
          }
          // A3: an issued row is compared on the line revision only. What it
          // cost is written on it afterwards, and answered below.
          if (
            line &&
            String(row.sources[0]?.revision) !== line.revision &&
            blank(line.cells.actual) === null
          )
            notes.push(
              ofLine(
                free
                  ? `${nameOf(line)} is marked as not to be billed again, by the void of its invoice. Choose “Bill it again” on that invoice, or add a line by hand.`
                  : `${nameOf(line)} is already on an issued invoice. Void that invoice or add a line by hand.`,
                'A line of this record changed after its invoice was issued.',
              ),
            );
          continue;
        }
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
        if (leftOut.has(lineId)) {
          withdraw.push(row.line_id);
          covered.add(unitId);
          sayLeftOut(lineId);
          notes.push(
            ofLine(
              `Removed ${nameOf(line)} from its open invoice.`,
              'Removed a line of this record from its open invoice.',
            ),
          );
          continue;
        }
        if (!held) {
          // N5: outside the hold states the row is withdrawn.
          withdraw.push(row.line_id);
          covered.add(unitId);
          notes.push(
            ofLine(
              `Removed ${nameOf(line)} from its open invoice.`,
              'Removed a line of this record from its open invoice.',
            ),
          );
          continue;
        }
        if (returned && compareDecimal(out, '0') <= 0) {
          // The customer has none of it: nothing to wait for on the draft.
          withdraw.push(row.line_id);
          notes.push(
            ofTaken(
              `${lineWords(line)} taken on ${unit?.slipName ?? 'a slip'} came back and was taken off its draft bill.`,
              'Goods of this record came back and were taken off their draft bill.',
            ),
          );
          continue;
        }
        const onDraft = !!now && !now.documentArchived && now.documentDraft;
        const shown = onDraft && !now.archived;
        if (taken && shown) claims.push({ row, lineId, binding: issue });
        // What issue compares itself (openItem.lineSourceChanged).
        const moved =
          String(row.sources[0]?.revision) !== line.revision ||
          (!!taken &&
            (returned ||
              String(row.sources[1]?.revision) !== unit?.revision)) ||
          row.header_fence.some((cell) =>
            fenceNow.some((f) => f.key === cell.key && f.value !== cell.value),
          ) ||
          now?.revision !== Number(row.line_revision);
        // BILL-LINES-STAGE-1: a cancelled record's line can never be drafted
        // again. One still true waits on its draft for a person to issue it;
        // one that issue refuses goes, so it does not hold the others.
        const changed =
          moved ||
          (!!taken &&
            (row.quantity === null || !sameDecimal(row.quantity, out)));
        if (stop?.ended) {
          covered.add(unitId);
          if (changed || !shown) {
            withdraw.push(row.line_id);
            notes.push(
              (unit ? ofTaken : ofLine)(
                `Removed ${unit ? `${lineWords(line)} taken on ${unit.slipName}` : nameOf(line)} from its open invoice: it changed after it was drafted.`,
                'Removed a line of this record from its open invoice.',
              ),
            );
          }
          continue;
        }
        if (
          changed ||
          !shown ||
          !sameFence(row.header_fence) ||
          (share && !sameShare(row, shares.get(lineId) ?? { kind: 'none' })) ||
          row.declaration_digest !== digest
        ) {
          stale.set(unitId, {
            rowId: row.line_id,
            kept: moved || !shown,
            shown,
            onDraft,
            returned,
            quantity: row.quantity,
            name: unit
              ? `${lineWords(line)} taken on ${unit.slipName}`
              : nameOf(line),
          });
        } else covered.add(unitId);
      }
      /**
       * INVOICE-WORDS-1: the row a re-drafted line stands for: of the same
       * order line, or of the same slip line (two slips of one order line are
       * two lines, and never swap their words).
       */
      const replaced = (
        line: (typeof read.lines)[number],
        unit: TakenUnit | undefined,
      ): ReplacedLine | undefined => {
        const row = stale.get(unit?.id ?? line.record_id);
        return (
          row && {
            lineId: row.rowId,
            record: {
              entityId: lineEntity.entityId,
              recordId: line.record_id,
              revision: Number(line.revision),
            },
            bills: !unit
              ? billedNumbers
              : // The same quantity at the same amount has the same price.
                row.quantity !== null && sameDecimal(row.quantity, unit.out)
                ? 'same'
                : 'another',
            // What was taken is told by its quantity and its slip alone.
            names: !unit,
          }
        );
      };
      // 3. What to draft: every live line with no live row (new or stale).
      const party = blank(head.cells.party);
      const currency =
        'code' in bill.currency
          ? bill.currency.code
          : blank(head.cells.currency);
      const drafts: (SuppliedLine & {
        readonly sourceLine: string;
        readonly sourceRevision: number;
        readonly earned: string | undefined;
        readonly taken?: TakenUnit | undefined;
        readonly share?: NextShare | undefined;
        readonly more?: bigint | undefined;
        readonly moreOf?: bigint | undefined;
      })[] = [];
      let skipped = 0;
      let wordless = 0;
      const unbilled: { unitId: string; words: string }[] = [];
      const pending: {
        line: (typeof read.lines)[number];
        unit?: TakenUnit;
        /** STAGE-BILLS-1: the difference of this line, in cents, not the line. */
        more?: bigint;
        moreOf?: bigint;
      }[] = [];
      if (!taken)
        for (const line of read.lines) {
          const other = heldElsewhere.get(line.record_id);
          if (other)
            notes.push(
              ofTaken(
                covered.has(line.record_id)
                  ? `${nameOf(line)} is billed twice: here and on ${other.name}. Void or remove one of them.`
                  : `${nameOf(line)} is already billed on ${other.name}, so it is not billed here.`,
                'A line of this record is already billed on another bill.',
                [...told, ...other.reads],
              ),
            );
          else if (covered.has(line.record_id)) continue;
          else if (leftOut.has(line.record_id)) sayLeftOut(line.record_id);
          else if (!read.unchosen.has(line.record_id)) pending.push({ line });
        }
      else {
        for (const unit of takenUnits) {
          if (covered.has(unit.id) || compareDecimal(unit.out, '0') <= 0)
            continue;
          const line = liveLines.get(unit.lineId);
          if (!line || line.cells.item !== unit.itemId) {
            // The price on the line is not a price of what was taken.
            unbilled.push({
              unitId: unit.id,
              words: `${unit.slipName} took ${plainDecimal(unit.out)} ${unit.unit} for a line that was since removed or now names something else; it was not billed`,
            });
            continue;
          }
          if (leftOut.has(line.record_id)) {
            sayLeftOut(line.record_id);
            continue;
          }
          const other = await otherBill(line.record_id);
          const back = cameBack.get(line.record_id);
          const reason =
            other !== undefined
              ? ofTaken(
                  `${nameOf(line)} is already billed in full on ${await billName(other)}.`,
                  'A line of this record is already billed in full.',
                  toldBill,
                )
              : back
                ? ofTaken(
                    `${back.back} of ${lineWords(line)} on ${await billName(back.documentId)} came back, so no more of this line is billed yet. ${back.issued ? billAdvice('that bill', back.back, back.credit) : 'Remove its line there first.'}`,
                    'Goods billed from this record came back. Their bill must be corrected before more of the line is billed.',
                    toldCredit(back.credit),
                  )
                : line.cells.unit != null &&
                    line.cells.unit !== '' &&
                    line.cells.unit !== unit.unit
                  ? cannotBill(
                      line,
                      `is in ${line.cells.unit}, but ${unit.unit} were taken; its price may be for another unit.`,
                    )
                  : undefined;
          if (reason === undefined) pending.push({ line, unit });
          else if (!refusals.some((r) => r.text === reason.text))
            refusals.push(reason);
        }
      }
      // LINES-FOLLOW-1: on no bill until a person chose its item.
      for (const line of read.unchosen.values())
        notes.push(
          ofLine(
            chooseItemFirst(line),
            'A line of this record has no item yet, so it is not billed.',
          ),
        );
      /**
       * STAGE-BILLS-1: what a cost came in higher is billed as a line of its
       * own, once: what it comes to over all bills, less what issued ones
       * charge for it. The line itself never changes.
       */
      const { difference } = rules ?? {};
      if (difference) {
        const draftedNow = new Map<string, (typeof differences)[number]>();
        const done = new Map<string, bigint>();
        for (const row of differences) {
          const lineId = row.sources[0]!.recordId;
          if (row.issued)
            done.set(
              lineId,
              (done.get(lineId) ?? 0n) +
                BigInt(row.sources[0]!.difference!.cents),
            );
          else if (draftedNow.has(lineId)) withdraw.push(row.line_id);
          else draftedNow.set(lineId, row);
        }
        const costs = boughtRule
          ? await withModuleRuntimeRole(client, () =>
              boughtCosts(
                ruleScope,
                boughtRule,
                read.lines.map((line) => line.record_id),
              ),
            )
          : undefined;
        const charged = boughtRule
          ? await withModuleRuntimeRole(client, () =>
              chargedOn(
                ruleScope,
                differences.filter((row) => row.issued),
              ),
            )
          : new Map<string, ChargedOn>();
        // What was credited of it to the customer was not charged.
        for (const [id, { counts }] of charged) done.set(id, counts);
        for (const line of read.lines) {
          const row = draftedNow.get(line.record_id);
          const expected = cents(line.cells.expected ?? null);
          const isAgreed =
            marksNow?.line(lineEntity.entityId, line.record_id)?.mark ===
            'agreed';
          const came = differenceOf(difference, {
            price: cents(line.cells.amount ?? null),
            expected,
            typed: cents(line.cells.actual ?? null),
            bought: costs?.get(line.record_id),
            agreed: isAgreed,
            currency,
          });
          const { actual, priced } = came;
          const owed =
            !held ||
            leftOut.has(line.record_id) ||
            read.unchosen.has(line.record_id)
              ? null
              : came.owed;
          if (held && came.why && !leftOut.has(line.record_id))
            notes.push(
              ofTaken(
                {
                  typed: BILL_RULE_WORDS.typedWins,
                  shared: BILL_RULE_WORDS.shared,
                  currency: BILL_RULE_WORDS.otherCurrency,
                  unit: BILL_RULE_WORDS.otherUnit,
                }[came.why](nameOf(line)),
                'What a line of this record did cost needs a look.',
                toldBought,
              ),
            );
          if (held && !leftOut.has(line.record_id)) {
            if (priced && came.toCome)
              notes.push(
                ofTaken(
                  BILL_RULE_WORDS.toCome(
                    nameOf(line),
                    `${currency ?? ''} ${centsText(came.toCome)}`.trim(),
                  ),
                  'A part of what a line of this record costs is still to come.',
                  toldBought,
                ),
              );
            if (priced && came.mayCome)
              notes.push(
                ofTaken(
                  BILL_RULE_WORDS.mayCome(nameOf(line)),
                  'More of what a line of this record costs may still come.',
                  toldBought,
                ),
              );
            if (costs?.get(line.record_id)?.passedOver)
              notes.push(
                ofTaken(
                  BILL_RULE_WORDS.passedOver(nameOf(line)),
                  'A supplier’s bill is a cost of another record and is not counted here.',
                  toldBought,
                ),
              );
          }
          if (
            held &&
            !priced &&
            !leftOut.has(line.record_id) &&
            actual != null &&
            actual !== expected
          )
            notes.push(
              ofTaken(
                BILL_RULE_WORDS.byHand(nameOf(line)),
                'A line of this record came in at another cost. Look at it by hand.',
                toldBought,
              ),
            );
          const open =
            owed === null ? 0n : owed - (done.get(line.record_id) ?? 0n);
          const now = row && states.get(row.line_id);
          const stands =
            row !== undefined &&
            open > 0n &&
            row.sources[0]!.difference!.cents === String(open) &&
            row.sources[0]!.difference!.of ===
              (boughtRule ? String(owed) : undefined) &&
            String(row.sources[0]!.revision) === line.revision &&
            now !== undefined &&
            now.documentDraft &&
            !now.documentArchived &&
            !now.archived &&
            now.revision === Number(row.line_revision) &&
            sameFence(row.header_fence) &&
            row.declaration_digest === digest;
          if (now?.documentDraft && !now.documentArchived)
            candidates.set(row!.item_id, {
              counterpartyId: now.counterpartyId,
              currency: now.currency,
              company: now.company,
            });
          if (row && !stands) withdraw.push(row.line_id);
          const before = charged.get(line.record_id);
          const amountOf = (value: bigint) =>
            `${currency ?? ''} ${centsText(value)}`.trim();
          // Charged on, and by now nothing says that it did cost more.
          if (
            before &&
            before.stands > 0n &&
            held &&
            priced &&
            actual === null &&
            !came.why &&
            !leftOut.has(line.record_id)
          )
            notes.push(
              isAgreed
                ? ofLine(
                    BILL_RULE_WORDS.agreedSince(
                      nameOf(line),
                      amountOf(before.stands),
                    ),
                    'A line of this record is agreed as one total since more was billed for it.',
                  )
                : ofTaken(
                    BILL_RULE_WORDS.billTakenBack(
                      nameOf(line),
                      amountOf(before.stands),
                    ),
                    BILL_RULE_WORDS.billTakenBackPlain,
                    toldBought,
                  ),
            );
          if (before && before.credited > 0n && open > 0n)
            notes.push(
              ofTaken(
                BILL_RULE_WORDS.billedAgain(
                  nameOf(line),
                  amountOf(before.credited),
                ),
                'What was billed more for a line of this record was credited since, and is billed again.',
                toldBought,
              ),
            );
          if (open < 0n) {
            const why = ofTaken(
              BILL_RULE_WORDS.less(
                nameOf(line),
                `${currency ?? ''} ${centsText(-open)}`.trim(),
              ),
              'A line of this record came in lower than expected.',
              toldBought,
            );
            notes.push(why);
          }
          if (open > 0n && !stands)
            pending.push({
              line,
              more: open,
              ...(boughtRule && { moreOf: owed! }),
            });
          draftedNow.delete(line.record_id);
        }
        // Of a line that is gone.
        withdraw.push(...[...draftedNow.values()].map((row) => row.line_id));
      }
      // STAGE-BILLS-1: the total stands for all of it, so it is never owed
      // beside work that was billed before it was agreed. The drafts that hold
      // such work are held first: one that is being issued is waited for.
      /** Work for nobody, such as on a machine of our own. */
      let nobody: PressSentence | undefined;
      if (marksNow && marksNow.totals.length > 1)
        refusals.push(
          ofLine(
            BILL_RULE_WORDS.twoTotals(marksNow.totals.map(({ name }) => name)),
            'Two lines of this record are both marked as its agreed total.',
          ),
        );
      const totalPending =
        total &&
        total.entityId === lineEntity.entityId &&
        pending.some(({ line }) => line.record_id === total.id);
      if (totalPending) {
        await holdDraftsOf(client, ruleScope, thisRecord);
        const before = await withModuleRuntimeRole(client, () =>
          billedBeforeTotal(ruleScope, thisRecord),
        );
        if (before.length)
          refusals.push({
            text: BILL_RULE_WORDS.billedBefore(
              total.name,
              [...new Set(before.map(({ number }) => number))].join(' and '),
            ),
            plain: BILL_RULE_WORDS.billedBeforePlain,
            about: toldBill,
          });
      }
      if (
        total &&
        cents(marksNow!.line(total.entityId, total.id)?.amount ?? null) === null
      ) {
        // Nothing beside it is billed either: what is owed is not known yet.
        const line =
          total.entityId === lineEntity.entityId
            ? liveLines.get(total.id)
            : undefined;
        const why = BILL_RULE_WORDS.totalEmpty(
          line ? nameOf(line) : total.name,
        );
        notes.push(
          ofLine(why, 'The agreed total of this record has no amount.'),
        );
        pending.splice(0);
      }
      if (shut) refusals.push(shut);
      else if (stop && (pending.length || stop.ended)) refusals.push(stopped());
      else if (pending.length && (party === null || currency === null))
        refusals.push(
          (nobody = ofRecord(
            `${recordName} has no customer or currency to bill.`,
            'This record has no customer or currency to bill.',
          )),
        );
      else
        for (const { line, unit, more, moreOf } of pending) {
          // The amount the owner chose to bill: what the line stores or, for a
          // part taken (BILL-TAKEN-1), its price for exactly that quantity.
          // Never the whole line's amount for a part of it.
          const part = shares.get(line.record_id);
          const before = part
            ? standing.filter((row) => row.share_line_id === line.record_id)
            : [];
          if (part?.kind === 'refused') {
            const { undo, reads } = await billsOf(before);
            refusals.push(
              ofTaken(
                `${nameOf(line)} ${shareRefusal(part.why, billedOf(line.record_id), undo || undefined)}`,
                'A line of this record cannot be billed as it stands.',
                reads,
              ),
            );
            continue;
          }
          if (part?.kind === 'none') {
            const words =
              part.comesTo === undefined
                ? `is billed up to ${percentText(billedOf(line.record_id).percent)} % already`
                : `comes to 0.00 more up to ${percentText(part.comesTo)} %, so nothing of it is billed`;
            if (stale.get(line.record_id)?.shown)
              unbilled.push({
                unitId: line.record_id,
                words: `${nameOf(line)} ${words}`,
              });
            else if (part.comesTo !== undefined)
              notes.push(
                ofLine(
                  `${nameOf(line)} ${words}. Type a higher percent.`,
                  'What was typed for a line comes to 0.00 more, so nothing of it is billed.',
                ),
              );
            continue;
          }
          // The rest of a line follows what is billed of it already.
          const elsewhereBilled = before.filter(
            (row) => row.currency !== currency || row.party !== party,
          );
          if (elsewhereBilled.length) {
            const { names, undo, reads } = await billsOf(elsewhereBilled);
            const other = elsewhereBilled.find(
              (row) => row.currency !== currency,
            );
            // This record still names a customer who was merged away: the one
            // to set is the customer of now, whom those bills belong to.
            const now =
              !other && party && partyTypeOf
                ? (
                    await mergedInto(
                      client,
                      storage,
                      partyTypeOf.entityId,
                      [party],
                      (run) => withModuleRuntimeRole(client, run),
                    )
                  ).get(party)
                : undefined;
            const merged =
              now !== undefined &&
              elsewhereBilled.every((row) => row.party === now);
            refusals.push(
              ofTaken(
                other
                  ? `${nameOf(line)} is billed in ${other.currency} already, on ${names}. The rest of a line is billed in the same currency: set the currency back, or ${undo} first.`
                  : merged
                    ? `${nameOf(line)} is billed already, on ${names}, to the customer that the customer of this record was merged into. Set that customer on this record, then press again.`
                    : `${nameOf(line)} is billed to another customer already, on ${names}. The rest of a line goes to the same customer: set the customer back, or ${undo} first.`,
                'The rest of a line goes to the same customer, in the same currency, as what is billed of it already.',
                reads,
              ),
            );
            continue;
          }
          const all = unit
            ? takenCents(unit, line.cells.price ?? null)
            : cents(line.cells.amount ?? null);
          const whole = more ?? (part ? part.minor : all);
          if (more !== undefined && documentAmount?.pricing) {
            refusals.push(
              cannotBill(
                line,
                'came in higher, and its invoice works out its own amounts, so the difference cannot stand there. Bill it by hand.',
              ),
            );
            continue;
          }
          if (whole === 'noPrice') {
            refusals.push(cannotBill(line, 'has no price to bill.'));
            continue;
          }
          const chosen = whole === 'invalid' ? undefined : whole;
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
                    sourceLineRules.some((d) => d.fieldId === billedFieldId),
                  );
            if (differs !== null) {
              refusals.push(cannotBill(line, differs));
              continue;
            }
            for (const [fieldId, value] of Object.entries(priced.computed))
              copied.push({ fieldId, value });
          }
          if (lineSays)
            copied.push({
              fieldId: lineSays.toFieldId,
              value:
                more === undefined
                  ? (said.get(line.record_id) ?? null)
                  : differenceText(
                      said.get(line.record_id) ?? shownName(line),
                      wordsLength,
                      difference?.words,
                    ),
            });
          if (part && describeFieldId)
            copied.push({
              fieldId: describeFieldId,
              value: shareDescription(shownName(line), part, describeLength),
            });
          if (unit && describeFieldId)
            copied.push({
              fieldId: describeFieldId,
              value: takenDescription(unit, describeLength),
            });
          if (amount === undefined) {
            refusals.push(
              cannotBill(
                line,
                unit
                  ? 'has a price that is not a number; correct it and bill again.'
                  : 'has an amount that is not a number with at most 2 decimals; correct it and bill again.',
              ),
            );
            continue;
          }
          // LOST-UNIT-2: a line the action itself adds is one somebody chose to
          // bill, also at 0.00: it stands on the invoice beside the charges or
          // lines it goes with, and posts nothing. Alone it makes no invoice.
          const atNothing =
            amount === 0n && actionLineOwner(line.record_id) !== undefined;
          if (amount === null || (amount === 0n && !atNothing)) {
            skipped += 1;
            unbilled.push({
              unitId: unit?.id ?? line.record_id,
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
            code === undefined || 'kind' in code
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
          if (taxCode !== undefined && !inTaxCatalog(taxCode)) {
            refusals.push(
              cannotBill(
                line,
                `has tax code “${taxCode}”, which is not a code in the tax catalog.`,
              ),
            );
            continue;
          }
          const earned =
            bill.earned.kind !== 'field'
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
          const wordsField = lineSays?.toFieldId;
          if (
            wordsField !== undefined &&
            more === undefined &&
            !said.has(line.record_id)
          ) {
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
            ...taxOfLine(taxCode),
            ...(code && 'kind' in code && { taxKind: code.kind }),
            ...(copied.length && { cells: copied }),
            replaces: more === undefined ? replaced(line, unit) : undefined,
            sourceLine: line.record_id,
            sourceRevision: Number(line.revision),
            earned: earned ?? undefined,
            taken: unit,
            share: part,
            more,
            moreOf,
          });
          if (more !== undefined) {
            const why = ofTaken(
              BILL_RULE_WORDS.more(
                nameOf(line),
                `${currency!} ${centsText(more)}`,
              ),
              'A line of this record came in higher than expected; the difference is billed as a line of its own.',
              toldBought,
            );
            notes.push(why);
          }
          // Said, never blocked: the bill is still a draft.
          for (const note of unit ? lineTotalSentences(takenWords(line)) : [])
            if (!notes.some((n) => n.text === note))
              notes.push(
                ofLine(
                  note,
                  'Another amount of a line of this record is not its quantity times its price per unit, or is in another currency; the price per unit is what is billed.',
                ),
              );
        }
      if (
        drafts.every(({ cents }) => cents === '0') &&
        !listCharges(sourceId).length
      )
        for (const alone of drafts.splice(0)) {
          skipped += 1;
          const { line } = pending.find(
            (one) => one.line.record_id === alone.sourceLine,
          )!;
          unbilled.push({
            unitId: line.record_id,
            words: `${nameOf(line)} is 0.00 and was not billed`,
          });
        }
      // N2: a refused draft part drafts nothing; what must go still goes.
      const lines = refusals.length ? [] : drafts;
      if (lines.length && wordless)
        notes.push(
          ofRecord(
            wordlessNote(wordless, lineSays!, wordsReadable),
            wordlessNote(wordless, lineSays!, wordsReadable),
          ),
        );
      // The next press finds them the same way when this one is refused.
      if (stranded.length && !refusals.length) {
        withdraw.push(...stranded);
        // Not when the goods came back, or their order line is gone.
        const free = supplied.filter((row) => {
          const unit = takenById.get(row.quantity_line_id ?? '');
          return (
            stranded.includes(row.line_id) &&
            unit !== undefined &&
            compareDecimal(unit.out, '0') > 0 &&
            liveLines.get(unit.lineId)?.cells.item === unit.itemId
          );
        }).length;
        notes.push(
          ofTaken(
            `${stranded.length === 1 ? 'Something' : `${String(stranded.length)} lines`} taken for ${recordName} ${stranded.length === 1 ? 'was' : 'were'} on another draft bill that was removed${free === 0 ? '' : free < stranded.length ? `, so ${String(free)} of them ${free === 1 ? 'is' : 'are'} free to bill again` : `, so ${free === 1 ? 'it is' : 'they are'} free to bill again`}.`,
            'Something taken for this record was on another draft bill that was removed.',
          ),
        );
      }
      // A draft of another type that was removed holds its lines no longer.
      if (!refusals.length)
        withdraw.push(
          ...onOtherTypes.flatMap((one) => (one.live ? [] : [one.line_id])),
        );
      const waiting: string[] = [];
      const blocked = refusals.length > 0;
      for (const row of stale.values())
        if (blocked && row.kept && !row.returned) {
          if (row.shown) waiting.push(row.name);
          else if (row.onDraft)
            // The draft still counts this line, so issue refuses the invoice.
            refusals.push(
              ofLine(
                `${row.name} was taken off its open invoice by hand; that invoice cannot be issued until the button is pressed again without a refusal.`,
                'A line of this record was taken off its open invoice by hand; that invoice cannot be issued until the button is pressed again without a refusal.',
              ),
            );
        } else {
          withdraw.push(row.rowId);
          const why = row.returned
            ? 'some of it came back'
            : 'the rules of this button changed since it was drafted';
          if (refusals.length)
            notes.push(
              ofLine(
                `${row.name} was taken off its open invoice, because ${why}.`,
                `A line of this record was taken off its open invoice, because ${why}.`,
              ),
            );
        }
      for (const { unitId, words } of unbilled)
        notes.push(
          !refusals.length && stale.get(unitId)?.shown
            ? ofLine(
                `${words}; its earlier line was taken off the open invoice.`,
                'A line of this record was not billed, and its earlier line was taken off the open invoice.',
              )
            : ofLine(`${words}.`, 'A line of this record was not billed.'),
        );
      if (taken) {
        // Lines this button never bills, on every press: another button
        // cannot bill them either (the line table is billed one way).
        const stocked = await taken.stocked(
          client,
          company,
          read.lines.map((line) => line.record_id),
        );
        const out = new Set(
          takenUnits
            .filter((u) => compareDecimal(u.out, '0') > 0)
            .map((u) => u.lineId),
        );
        for (const line of read.lines)
          if (
            !read.unchosen.has(line.record_id) &&
            !stocked.has(line.record_id) &&
            !out.has(line.record_id) &&
            !leftOut.has(line.record_id) &&
            (await otherBill(line.record_id)) === undefined
          ) {
            const why = ofLine(
              notFromStockSentence(takenWords(line)),
              'A line of this record does not come from stock and is not billed by this button.',
            );
            notes.push(why);
          }
        if (lines.length && compared.unnamed)
          notes.push(ofRecord(compared.unnamed, compared.unnamed));
        // Said beside a new draft, never refused: a typed line names no slip.
        const typedAmounts = readable.has(item.lines!.entityId);
        if (lines.length)
          for (const text of handTypedSentences(
            recordName,
            await handTypedBills(
              client,
              storage,
              issue,
              bill,
              source.entityId,
              sourceId,
              company,
            ),
            typedAmounts,
          ))
            notes.push(
              ofTaken(
                text,
                'A bill typed by hand may already charge for some of this.',
                typedAmounts ? toldBillLines : toldBill,
              ),
            );
      }
      if (waiting.length)
        refusals.push(
          ofLine(
            `${waiting.length === 1 ? `${waiting[0]!} stays` : `${String(waiting.length)} lines of ${recordName} stay`} on ${waiting.length === 1 ? 'its' : 'their'} open invoice as ${waiting.length === 1 ? 'it was' : 'they were'}. That invoice cannot be issued until this is corrected and the button is pressed again.`,
            'What was billed before stays on its open invoice as it was. That invoice cannot be issued until this is corrected and the button is pressed again.',
          ),
        );
      // TOGETHER-1: all of the customers or none, also when something of this one
      // could still be taken back.
      if (only !== undefined && refusals.length) refuseWith(...refusals);
      const workScope = { client, storage, view: r.view, company };
      const workRecord = {
        entityId: source.entityId,
        recordId: sourceId,
        revision: expectedRevision,
      };
      if (
        !lines.length &&
        !withdraw.length &&
        // TIME-PRICE-1: or a line worked out from the others is out of date.
        (refusals.length || !(await workedMoved(workScope, issue, workRecord)))
      ) {
        notes.push(...(await editedLines([], [])));
        if (party === null && refusals.length === 1 && refusals[0] === nobody)
          nothingToBill(nobody!, ...notes);
        if (refusals.length)
          refuseWith(
            ...refusals.slice(0, -1),
            ...(taken ? notes : []),
            refusals.at(-1)!,
          );
        // EVERY-LINKED-1: nothing typed is never read as everything.
        if (share && !typed && stageUpTo === null && !refusals.length)
          throw Object.assign(new Error(SAY_UP_TO), {
            code: 'SEMANTIC_OPERATION_INPUT_INVALID',
            nothingLeft: [BILL_RULE_WORDS.noPercent(generation.label)],
          });
        // N6: every live line is zero or blank.
        // TOGETHER-1: of one of several customers that is nothing to bill, and
        // each line of it is named among the notes.
        if (
          only === undefined &&
          !taken &&
          skipped &&
          skipped === read.lines.length
        )
          refuseWith(
            ofLine(
              `Every line on ${recordName} is 0.00 or blank; nothing was billed.`,
              'Nothing on this record was billed.',
            ),
          );
        // What this press would have noted is lost with it: say it here.
        // STAGE-BILLS-1: "nothing to bill", whatever else there is to say, is an
        // answer: an action that has other steps goes on, and says it.
        try {
          nothingToBill(
            ...notes,
            ofRecord(
              `Nothing new to bill on ${recordName}.`,
              'Nothing new to bill on this record.',
            ),
          );
        } catch (error) {
          // LOST-SAYS-1: a list that goes on without it says why: they stand on
          // a draft already.
          const [onDraft] = [...candidates.keys()].sort();
          throw onDraft ? Object.assign(error as Error, { onDraft }) : error;
        }
      }
      // 4. Which draft: a live draft holding this source's rows, same
      // customer, currency and company (slice 2 has no gathering).
      const ownDraft = lines.length
        ? ([...candidates.entries()]
            .filter(
              ([, d]) =>
                d.counterpartyId === party &&
                d.currency === currency &&
                d.company === company,
            )
            .map(([id]) => id)
            .sort()[0] ??
          // The draft another button of this record already filled.
          (await openDraftsOf(client, {
            storage,
            issue,
            ...tenantScope,
            company,
            view: r.view,
            entityId: generation.sourceEntityId,
            recordId: sourceId,
            counterpartyId: party ?? '',
            currency: currency ?? '',
            besideCharges: rules !== undefined || inActionList(),
          })))
        : undefined;
      // SECTIONS-ONE-BILL-1: shares of records that belong to one and the same
      // record stand on one draft; two jobs of one customer keep two.
      let joined: string | undefined;
      let apart = false;
      const aboveNow = async () =>
        (
          await withModuleRuntimeRole(client, () =>
            recordsAbove(
              client,
              storage,
              r.view,
              tenantScope,
              source.entityId,
              [sourceId],
              bill.counterpartyRelationId,
            ),
          )
        ).get(sourceId);
      const above =
        share && !perLine && lines.length && ownDraft === undefined
          ? await aboveNow()
          : undefined;
      if (above !== undefined) {
        await lockShareDraft(
          client,
          scope,
          company,
          document.entityId,
          party!,
          currency!,
          above,
        );
        joined = await openShareDraft(client, {
          storage,
          issue,
          ...tenantScope,
          company,
          view: r.view,
          counterpartyId: party!,
          currency: currency!,
          above,
          pressed: { entityId: source.entityId, recordId: sourceId },
          onApart: () => (apart = true),
        }).catch(dueRefused);
        if (joined === undefined && apart)
          notes.push({
            text: `${recordName} has a draft of its own: what belongs together with it has other days to pay.`,
            plain:
              'This record has a draft of its own: what belongs together with it has other days to pay.',
            about: [],
          });
      }
      const documentId = ownDraft ?? joined;
      // A removed draft's own line goes with it, in its own type's table.
      for (const binding of otherTypes) {
        const gone = stranded.filter(
          (id) =>
            withdraw.includes(id) && elsewhere.get(id)?.binding === binding,
        );
        gone.push(
          ...onOtherTypes
            .filter(
              (one) =>
                one.binding === binding && withdraw.includes(one.line_id),
            )
            .map((one) => one.line_id),
        );
        if (gone.length) {
          const { wordsDropped } = await writeSuppliedDraft(client, {
            storage,
            catalog: r.view.projections.operation.payload,
            issue: binding,
            ...tenantScope,
            company,
            counterpartyId: party ?? '',
            currency: currency ?? '',
            lines: [],
            withdraw: gone,
            claims: suppliedClaims(r.view, [...everyRow, ...onOtherTypes]),
          });
          notes.push(
            ...droppedWordsNotes(wordsDropped, binding.item.lines!.entityId),
          );
        }
      }
      // The day of this chosen press is also the earning day of lines whose
      // declaration says "press day". It is a civil day, not an exclusive
      // period endpoint (which SQL resolves one microsecond earlier).
      const chosenPressDay =
        lines.length &&
        (documentId === undefined ||
          (clock.chosen && bill.earned.kind === 'pressDay'))
          ? await clock.day()
          : undefined;
      const written = await writeSuppliedDraft(client, {
        storage,
        catalog: r.view.projections.operation.payload,
        issue,
        ...tenantScope,
        company,
        counterpartyId: party ?? '',
        currency: currency ?? '',
        documentId,
        lines,
        withdraw,
        claims: suppliedClaims(r.view, everyRow),
        // PICK-1: and dates it, where its owner chose that.
        documentDate: documentId === undefined ? chosenPressDay : undefined,
        // A button whose owner chose words also names the draft it makes.
        ...(lineSays &&
          lines.length &&
          partyTypeOf &&
          documentId === undefined && {
            name: await draftName(client, {
              company,
              nameFieldId: bill.draftNameFieldId,
              ...tenantScope,
              document: entityOf(item.entityId),
              party: partyTypeOf,
              partyId: party!,
              partyReadable,
              currency: currency!,
              cents: lines.reduce((sum, l) => sum + BigInt(l.cents), 0n),
              taxed: issue.tax !== undefined,
              grows: above !== undefined,
              instant: clock.now(),
            }),
          }),
      });
      notes.push(...droppedWordsNotes(written.wordsDropped, invoiceLine));
      // What else stands on the draft is issued with it, also by a list.
      const onDraft = { storage, issue, ...tenantScope, company, view: r.view };
      const beside = share
        ? (
            await sharesOnDrafts(
              client,
              onDraft,
              written.documentId ? [written.documentId] : [],
            )
          ).filter((row) => row.record_id !== sourceId)
        : [];
      if (beside.length) {
        // One that was moved since keeps the draft it had: nothing untrue.
        const together = await sharesTogether(
          client,
          onDraft,
          beside,
          above ?? (await aboveNow()),
        );
        const others = beside.every((row) => together.has(row.record_id))
          ? ['that belong together with', 'which belong together with']
          : ['that do not all belong together with', 'beside'];
        notes.push({
          text: `It stands on ${await draftWords(client, storage, issue, { ...tenantScope, company }, written.documentId!)}. ${currency!} ${centsText(beside.reduce((sum, row) => sum + BigInt(row.minor), 0n))} of that bills other records ${others[0]!} ${recordName}: whoever issues it issues that too.`,
          plain: `It stands on a draft that also bills other records ${others[1]!} this one: whoever issues it issues that too.`,
          about: toldBillLines,
        });
      }
      notes.push(
        ...(await editedLines(
          withdraw,
          lines,
          written.documentId ?? undefined,
        )),
      );
      // W1: the source lines, then the header, FOR SHARE at what was read.
      await withModuleRuntimeRole(client, async () => {
        const ids = read.lines.map((l) => l.record_id);
        const lineRows = await client.query<{
          record_id: string;
          revision: string;
        }>(
          `SELECT record_id::text, revision::text FROM ${tableOf(lineEntity)}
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
          `SELECT 1 FROM ${tableOf(source)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
              AND ${identifier(source.legalEntity!.column)}=$4 AND revision=$5
              AND archived_at IS NULL FOR SHARE`,
          [...scope, sourceId, company, expectedRevision],
        );
        if (header.rowCount !== 1) refused(STALE);
        await requireAmountAsApproved(
          client,
          { view: r.view, storage },
          source,
          sourceId,
          company,
        );
      });
      const pressDay = clock.now();
      const hold: SuppliedHold | undefined =
        holdStates?.length && stateFieldId
          ? {
              entityId: source.entityId,
              recordId: sourceId,
              fieldId: stateFieldId,
              states: holdStates,
            }
          : undefined;
      const claimed = lines.map(
        (line): Parameters<typeof recordSuppliedLines>[1]['rows'][number] => ({
          legalEntityId: company,
          itemId: written.documentId!,
          lineId: line.lineId,
          lineRevision: 1,
          ...(line.earned === undefined
            ? clock.chosen &&
              bill.earned.kind === 'pressDay' &&
              chosenPressDay !== undefined
              ? { earnedThrough: chosenPressDay }
              : { earnedPeriodEnd: line.taken?.earnedPeriodEnd ?? pressDay }
            : { earnedThrough: line.earned }),
          counterpartyId: party!,
          currency: currency!,
          supplyKey: billKey(
            generation,
            bill,
            sourceId,
            line.sourceLine,
            line.taken?.id,
            line.share || line.more !== undefined ? line.lineId : undefined,
            line.more === undefined ? 'share' : 'difference',
          ),
          sources: [
            {
              entityId: lineEntity.entityId,
              recordId: line.sourceLine,
              revision: line.sourceRevision,
              ...(line.more !== undefined && {
                difference: {
                  cents: String(line.more),
                  ...(line.moreOf !== undefined && {
                    of: String(line.moreOf),
                  }),
                },
              }),
            },
            // Two records: it is no second bill of the line (0275).
            ...(line.more !== undefined
              ? [{ entityId: source.entityId, recordId: sourceId }]
              : []),
            ...(line.taken
              ? [
                  {
                    entityId: taken!.slipLineEntityId,
                    recordId: line.taken.id,
                    revision: Number(line.taken.revision),
                  },
                ]
              : []),
          ],
          ...(line.taken && {
            claim: {
              quantityLineId: line.taken.id,
              originLineId: line.sourceLine,
              quantity: line.taken.out,
              amountMinor: line.cents,
            },
          }),
          ...(line.share && {
            share: {
              shareLineId: line.sourceLine,
              shareFrom: percentText(line.share.from),
              sharePercent: percentText(line.share.percent),
              shareAgreedMinor: String(line.share.agreedMinor),
              shareMinor: String(line.share.minor),
              ...(line.share.deposit && {
                shareDepositAgreedMinor: String(line.share.deposit.agreedMinor),
                shareDepositMinor: String(line.share.deposit.minor),
              }),
            },
          }),
          useFences: [],
          consumeOnce: true,
          headerFence: fenceNow,
          ...(hold && { hold }),
          declarationDigest: digest,
        }),
      );
      // TIME-PRICE-1: then the lines that are worked out from these.
      const worked = refusals.length
        ? NOTHING_WORKED
        : await writeWorked(workScope, issue, workRecord, {
            rows: claimed,
            withdrawn: withdraw,
            headerFence: fenceNow,
            hold,
          });
      notes.push(
        ...worked.notes.map((text) => ({
          text,
          plain:
            'A line of this bill is worked out from its other lines. Ask someone who may read them.',
          about: toldWorked,
        })),
      );
      const afterReceipt = async (transaction: PoolClient) => {
        await recordSuppliedLines(transaction, {
          supplier: DOCGEN_CAPABILITY,
          operationId: r.definition.operationId,
          requestKey: r.idempotencyKey,
          said: new Map([...written.said, ...worked.said]),
          rows: [...claimed, ...worked.rows],
          withdrawn: [...withdraw, ...worked.withdrawn],
        }).catch((error: unknown) => {
          // Another press or a return got there first: the database says so.
          const sentence = supplyRefusalSentence(error);
          if (sentence) refused(sentence);
          throw error;
        });
      };
      return {
        documentId: written.documentId,
        drafted: lines.length,
        withdrawn: withdraw.length,
        said: [...notes, ...refusals],
        afterReceipt,
      };
    },
  };
  /**
   * TOGETHER-1: a draft for each customer the lines name, all in this one
   * transaction: a refusal of one takes back the others. A line without a
   * customer is billed to nobody and said.
   */
  const pressForEach = async (client: PoolClient, clock: BillPressClock) => {
    const { lines, rows } = await withModuleRuntimeRole(client, async () => ({
      lines: (
        await client.query<{ id: string; party: string | null; name: string }>(
          `SELECT record_id::text AS id,${column(lineEntity, bill.counterpartyRelationId)}::text AS party,
                  coalesce(${lineName ? `${identifier(lineName)}::text` : 'NULL::text'},'') AS name
             FROM ${tableOf(lineEntity)}
            WHERE tenant_id=$1 AND environment_id=$2 AND ${identifier(lineRelation.relationColumn.physicalName)}=$3
              AND ${identifier(lineEntity.legalEntity!.column)}=$4 AND archived_at IS NULL
            ORDER BY record_id`,
          [...scope, sourceId, company],
        )
      ).rows,
      rows: [] as SuppliedRow[],
    }));
    rows.push(
      ...(
        await client.query<SuppliedRow>(
          'SELECT * FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)',
          [
            DOCGEN_CAPABILITY,
            company,
            billKeyPrefix(generation, bill, sourceId),
          ],
        )
      ).rows.filter((row) => !row.released),
    );
    const named = ({ name }: (typeof lines)[number]) =>
      briefName(name.trim() === '' ? 'A line' : name);
    // A customer that was merged into another is that one since.
    const parties = [
      ...new Set([
        ...lines.flatMap((line) => line.party ?? []),
        ...rows.map((row) => row.counterparty_id),
      ]),
    ];
    const party = storage.relations.find(
      ({ relationId }) => relationId === bill.counterpartyRelationId,
    )!.targetEntityId;
    const merged = parties.length
      ? await mergedInto(client, storage, party, parties, (run) =>
          withModuleRuntimeRole(client, run),
        )
      : new Map<string, string>();
    const today = (id: string | null) => (id && merged.get(id)) ?? id;
    // What stands on a bill of one customer is never billed to another as well.
    const moved = lines.filter((line) =>
      rows.some(
        (row) =>
          row.sources[0]?.recordId === line.id &&
          today(row.counterparty_id) !== today(line.party),
      ),
    );
    if (moved.length)
      refused(
        readable.has(lineEntity.entityId) && readable.has(document.entityId)
          ? `${moved.map(named).join(' and ')} ${moved.length === 1 ? 'stands' : 'stand'} on a bill of another customer. Void that bill, or remove the line from its draft, before ${moved.length === 1 ? 'it goes' : 'they go'} to somebody else. Nothing was billed.`
          : 'A line of this record stands on a bill of another customer. Nothing was billed.',
      );
    const customers = [...new Set(parties.map((id) => today(id)!))].sort();
    const presses: Awaited<ReturnType<typeof pressed.one>>[] = [];
    const nothing: string[] = [];
    for (const customer of customers)
      try {
        presses.push(
          await pressed.one(
            client,
            clock,
            customer,
            new Set(parties.filter((id) => today(id) === customer)),
          ),
        );
      } catch (error) {
        const { nothingLeft } = error as { nothingLeft?: readonly string[] };
        if (!nothingLeft) throw error;
        nothing.push(...nothingLeft);
      }
    if (!presses.length)
      throw Object.assign(
        new Error(
          customers.length
            ? [...new Set(nothing)].join(' ')
            : 'No line of this record names a customer, so there is nothing to bill.',
        ),
        {
          code: 'SEMANTIC_OPERATION_INPUT_INVALID',
          nothingLeft: customers.length
            ? [...new Set(nothing)]
            : [
                'No line of this record names a customer, so there is nothing to bill.',
              ],
        },
      );
    for (const one of presses)
      if (one.drafted && one.documentId) {
        const stop = await ownCompanyStop(
          client,
          r.view,
          company,
          document.entityId,
          one.documentId,
        );
        if (stop) refused(`${stop} Nothing was billed.`);
      }
    const nobody = lines.filter((line) => line.party === null);
    const about = [source.entityId, lineEntity.entityId];
    const drafts = presses.filter((one) => one.drafted).length;
    presses[0]!.said.unshift(
      {
        text: `${String(drafts)} ${drafts === 1 ? 'draft was' : 'drafts were'} made, one for each customer. Nothing is posted before each is issued.`,
        plain: 'Drafts were made, one for each customer.',
        about: [source.entityId],
      },
      ...(nobody.length
        ? [
            {
              text: `Billed to nobody, because no customer stands on the line: ${nobody.map(named).join(', ')}.`,
              plain: 'A line of this record names no customer.',
              about,
            },
          ]
        : []),
      ...(boundOwnCompanyBills(r.view.projections.surface.payload).some(
        ({ invoiceEntityId }) => invoiceEntityId === document.entityId,
      )
        ? [
            {
              text: 'Where a customer is one of your own companies, its bill is made there after the invoice is issued, by somebody who may make bills there. Whether sales tax stands in the way was looked at only where you may make them.',
              plain:
                'A customer that is one of your own companies gets its bill there.',
              about: [source.entityId],
            },
          ]
        : []),
    );
    // What a customer with nothing to bill had to say is said beside the drafts.
    const nothingNew = `Nothing new to bill on `;
    presses[0]!.said.push(
      ...[...new Set(nothing)]
        .filter((text) => !text.startsWith(nothingNew))
        .map((text) => ({
          text,
          plain: 'Something of this record was not billed.',
          about,
        })),
    );
    return presses;
  };
  /** What a press comes to: one receipt and one event, however many drafts. */
  const finish = {
    all: (presses: readonly Awaited<ReturnType<typeof pressed.one>>[]) => {
      const sum = (of: 'drafted' | 'withdrawn') =>
        presses.reduce((all, one) => all + one[of], 0);
      const [drafted, withdrawn] = [sum('drafted'), sum('withdrawn')];
      const drafts = presses.filter((one) => one.drafted && one.documentId);
      const written = {
        // Several drafts have no one page to open.
        documentId:
          drafts.length > 1 ? undefined : (drafts[0] ?? presses[0])?.documentId,
      };
      const afterReceipt = async (transaction: PoolClient) => {
        for (const one of presses) await one.afterReceipt(transaction);
      };
      const outcome = {
        documentId: written.documentId,
        drafted,
        withdrawn,
        ...storedPressNotes(
          sayFor(
            presses.flatMap(({ said }) => said),
            readable,
          ),
        ),
      };
      const metadata = {
        companyId: { classification: 'INTERNAL' as const, value: company },
        drafted: {
          classification: 'INTERNAL' as const,
          value: String(drafted),
        },
        withdrawn: {
          classification: 'INTERNAL' as const,
          value: String(withdrawn),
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
                  value: `${String(drafted)} drafted, ${String(withdrawn)} withdrawn`,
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
  };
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
      const clock = billPressClock(client, bill, company, ctx.currentInstant);
      if (!perLine) return finish.all([await pressed.one(client, clock)]);
      return finish.all(await pressForEach(client, clock));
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
