import {
  absentId,
  boxAway,
  judgeAbsent,
} from '../../../packages/canonical-model/src/absent-values.js';
import { loadFieldPicks, withFieldPicks } from './field-picks.js';
import { NAME_NOT_SHOWN } from './withheld-names.js';
import {
  choiceNames,
  lineNameJoins,
  withLineName,
  withRecordsApart,
} from './choice-names.js';
import {
  accountsAsked,
  lineAccountAsked,
} from '../../../packages/canonical-model/src/said-account.js';
import { postingRoleLabel } from '../../../packages/customization/src/open-item-posting.js';
import {
  guessedFieldIds,
  guessWordsPrint,
  LEAVE_EMPTY,
  mayLeaveEmpty,
  SUGGESTED_FIRST,
  proposalNote,
  startsAsNotes,
} from './starting-value-words.js';
import {
  LEFT_EMPTY_INPUT,
  PROPOSED_INPUT,
} from '../../../packages/canonical-model/src/starting-value-schema.js';
import { ruleNote, ruleNotes } from './rule-notes.js';
import { draftMarks, loadFormAsks } from './form-musts.js';
import {
  lineCountField,
  oneMore,
} from '../../../packages/canonical-model/src/line-count.js';
import { lineItemSetters } from '../../../packages/canonical-model/src/line-stock.js';
import { pricedValues } from '../../../packages/canonical-model/src/starting-value-schema.js';
import { namesField } from '../../../packages/canonical-model/src/item-costs.js';
import { itemCostFieldIds } from '../../../packages/runtime/src/item-costs.js';
import {
  pricingCivilDay,
  readCivilDate,
  type CompanyCivilDays,
} from '../../../packages/runtime/src/civil-date.js';
import { absentValueFromForm, addressFromForm } from './address-field.js';
import {
  lineRemovalWords,
  renderLayoutSection,
  surfaceHref,
  leaveEmptyBox,
  linePutBackForm,
} from './component-registry.js';
import {
  FOLLOWS_AGAIN,
  followsRefusalSentence,
  RecordFollowsRefusal,
  RecordFollowsReview,
} from '../../../packages/runtime/src/record-follows.js';
import { plainRefusalSentence } from './plain-refusals.js';
import {
  extraSentences,
  offerNotice,
  ORDER_EXTRA_LABEL,
  partlySavedWords,
  ORDER_FOR,
  ORDER_FOR_UNREAD,
  readOrderFor,
} from './ordered-for.js';
import { COUNT } from './scan-starts.js';
import { scannedThing } from '../../../packages/runtime/src/record-codes.js';
import { foundByName } from '../../../packages/runtime/src/other-names.js';
import { pinnedPartnerCodes } from '../../../packages/canonical-model/src/partner-codes.js';
import {
  partnerCodesNamed,
  thingsOf,
  type LinkedRecord,
} from '../../../packages/runtime/src/partner-codes.js';
import {
  LEARN_CODE,
  learnCode,
  learnOffer,
  type LearnOffer,
} from './partner-code-learn.js';
import type { OrderLinesAsked } from '../../../packages/canonical-model/src/ordered-for.js';
import {
  linesFillOffered,
  type OpenPaperForm,
  type PaperFormOpener,
} from './form-fill.js';
import type {
  PaperMark,
  PaperReading,
  PaperRow,
  PaperTarget,
} from '../../../packages/runtime/src/file-lines.js';
import type { FieldProposal } from '../../../packages/runtime/src/file-read.js';
import {
  differenceWords,
  type GivenRecord,
} from '../../../packages/runtime/src/record-with-lines.js';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
  type ImmutableJsonValue,
} from '../../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  registeredSemanticQueryFromPinnedView,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  moveDeclaresLinkedStep,
  moveLinkedStepWhere,
  requiresIssueReview,
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationResultEnvelope,
  type GuessCase,
  type SuggestedStart,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type {
  SurfaceDocumentEditor,
  SurfaceEditorCreate as CreateFlow,
} from '../../../packages/canonical-model/src/schemas.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
  surfaceSourceEntityId,
  type CompiledLogicalField,
  type CompiledSurfaceDefinition,
  type CompiledSurfaceField,
  type CompiledSurfaceInputField,
  type CompiledSurfaceOperationBinding,
} from './surface-contract.js';
import type {
  SurfaceRuntimeGateways,
  SurfaceRuntimeSubmission,
} from './surface-runtime.js';
import {
  resolveWorkspaceEntry,
  workspaceGet,
  workspaceEligible,
  workspaceList,
  workspacePrincipalKey,
  workspaceRestricted,
  workspaceSearch,
  workspaceWithin,
} from './workspace-entry.js';
import {
  DECIMAL_KINDS,
  admitsChoice,
  canonicalDecimal,
  choiceAdmits,
  controlId,
  decimalProblem,
  declaredDefault,
  proposalId,
  referenceKey,
  referenceText,
  renderCreatePanel,
  renderReferenceControl,
  renderReferenceLookup,
  renderValueControl,
  sameValue,
  type CreateTask,
  type LookupState,
  type PossibleDuplicates,
  type ReferenceLookup,
  renderFillButton,
} from './editor-controls.js';
import { escapeHtml as h } from './html.js';
import { besideOffer } from './new-beside.js';
import {
  lineTableLook,
  loadRowButtons,
  pageLook,
  rowButtonsHtml,
  tonePill,
} from './page-look.js';
import { linePutBackChoice, type SetAsidePlace } from './line-put-back-form.js';
import {
  LINE_PUT_BACK_CHANGED,
  type LinePutBackAsk,
} from '../../../packages/runtime/src/line-put-back.js';
import { renderSeries } from './control-semantics.js';
import {
  createValuesFor,
  utcControlValue,
} from '../../../packages/runtime/src/typed-values.js';
export { createValuesFor };
import {
  amountBesideNumbers,
  listedNumbersWords,
  namedNumbers,
  numbersText,
  readNumbers,
  typedNumbers,
  type StockNumberEntry,
  type StockNumberMode,
} from './stock-numbers.js';
import { inStockAlready } from '../../../packages/canonical-model/src/stock-numbers.js';
import { canonicalStockTrackingNumber } from '../../../packages/canonical-model/src/stock-tracking.js';
import { pressNotes, pressNotesHtml } from './press-notes.js';
import { dateTimeBindings } from './date-time-field.js';
import {
  DATE_TIME_VALUE_VERSION,
  SavedDateTimeSchema,
} from '@north-star/canonical-model';
import type { CompiledPricedValue } from '../../../packages/canonical-model/src/line-totals.js';
import { datesAmong, farDatesRead, farDatesSaid } from './far-dates.js';
import { figuresArgument } from './list-declaration.js';
import { leftEmpty, readLinkedStart } from './linked-start.js';
import { recordReadState } from '../../../packages/runtime/src/record-read-state.js';
import { validationRefusalForOperation } from './validation-refusal.js';
import { operationMessageRef } from './gateway-error-codes.js';
import {
  messageBody,
  messageAttributes,
  type SurfaceMessageRef,
} from './message-render.js';

type Values = Record<string, ImmutableJsonValue>;
type DraftRow = {
  id: string;
  record: SemanticRecordDto | null;
  values: Values;
  removed: boolean;
  enteredValues?: Set<string>;
  /** LINK-START-1: ticked "leave empty" on a new row. */
  leftEmpty?: Set<string>;
  /** LINK-START-1: links the form suggested, each with where it is from. */
  suggested?: Map<string, string>;
  /** CHOICE-MEMORY-1: what was proposed as chosen before, or guessed, by field. */
  remembered?: Map<string, ImmutableJsonValue>;
  /** FIRST-GUESS-1: the words a guess was asked with already, by field. */
  guessedFrom?: Map<string, string>;
  /** LINES-FOLLOW-1: the item the saved line names, where it may be chosen
   * later; null while it names none. */
  item?: string | null;
  /** NUMBERS-MANY-1: the numbers this one row stands for, one to a line; it
   * becomes a line for each when the document is saved. */
  numbers?: string;
  /** SCAN-1: the units counted here by a scan, where the line has no box that
   * keeps a number: each is counted once. `count` is what the line said after
   * the last of them. */
  scannedUnits?: { numbers: readonly string[]; count: string | null };
  /** BILL-IN-1: what a paper said of a value here, as long as it stands as the
   * paper left it: whoever changes it has looked at it. */
  marks?: Map<string, PaperNote>;
  /** What the form itself put on a new row. */
  started?: Values;
};
interface PaperNote {
  readonly value: ImmutableJsonValue;
  /** `read`: a number read by eye, nothing else said against it. `other`: the
   * person's own value stands, and the paper says this. */
  readonly kind: 'sure' | 'read' | 'check' | 'empty' | 'other';
  readonly says: string;
  readonly words?: string;
}
type SaveStep = {
  label: string;
  templateReview?: string;
  /** RECORD-FOLLOWS-1: a digest of what the person read this step also does. */
  follows?: string | undefined;
  /** LINES-FOLLOW-1: what goes back with this step, as the person read it. */
  putBack?: { ask: LinePutBackAsk; places: readonly SetAsidePlace[] };
  /** LINES-FOLLOW-1: this step chooses the item of a saved line. */
  item?: string;
  operation: Pick<
    CompiledSurfaceOperationBinding,
    'operationId' | 'confirmation' | 'intent'
  >;
  input: Values;
  key: string;
  grant: string | null;
  row: DraftRow;
  done: boolean;
};
type AcknowledgedStep = {
  key: string;
  receipt: SemanticOperationResultEnvelope['trust'];
};
type Buffer = {
  id: string;
  owner: string;
  release: string;
  scope: string | null;
  definition: SurfaceDocumentEditor;
  recordId: string | null;
  openedRecordId: string | null;
  completedLocation: string | null;
  header: DraftRow;
  lines: DraftRow[];
  pending: SaveStep[] | null;
  saveThen: { key: string; requested: boolean; step: SaveStep | null } | null;
  acknowledged: AcknowledgedStep[];
  busy: boolean;
  version: number;
  touched: number;
  notice: string;
  /** GOING-OUT-1: what was said of dates far away, and read. */
  farDatesRead?: string;
  withheld: 'none' | 'operation' | 'partial';
  /** What presses said that nobody read before their yes (RECORD-FOLLOWS-1). */
  said: string[];
  /** Search results per row and field, bound to this buffer's principal and scope. */
  lookups: Map<string, LookupState>;
  /** Highest lookup request number seen per row|field; a lower one is stale. */
  seqs: Map<string, number>;
  /** Selection generation per row|field; every change of selection bumps it. */
  generations: Map<string, number>;
  /** At most one in-context create; the draft pauses while it is open. */
  create: CreateTask | null;
  /** The control to focus after the next render, such as a field a create returned to. */
  focus: string | null;
  /** Save-time problems by control id, shown beside each control until the next action. */
  errors: Map<string, string>;
  /** PARTNER-CODES-1: what was typed in a box and is nobody's here, and the
   * code that can be remembered now. */
  unknownCodes?: Map<string, string>;
  learns?: LearnOffer;
  /** SCAN-1: what the last scan did to one line, until something else happens. */
  scanned?: {
    rowId: string;
    added: boolean;
    before: Values;
    after: Values;
    unit?: string;
  };
  /** BILL-IN-1: a paper that was read into this form: it waits, or it is in. */
  paper?: {
    readonly reading: PaperReading;
    readonly files: readonly string[];
    readonly compare: Parameters<OpenPaperForm['lay']>[2];
    /** What undoing it brings back; absent while it waits. */
    undo?: {
      readonly header: ReadonlyMap<
        string,
        { readonly had: ImmutableJsonValue; readonly laid: ImmutableJsonValue }
      >;
      readonly lines: ReadonlySet<string>;
    };
    said?: string;
  };
  /** PART-FOR-JOB-1: the lines that order more than is needed, as last asked. */
  extras: { keys: string; then: 'save' | 'saveThen' } | null;
};
const buffers = new Map<string, Buffer>();
/** SCAN-1: the units a scan counted on a saved line that has no box for their
 * numbers, by the line: opened again, by whomever, the same unit is still on it.
 * As long as this server runs, and of the last lines alone: no table holds it. */
const scannedOnLines = new Map<string, NonNullable<DraftRow['scannedUnits']>>();
const MOST_SCANNED_LINES = 10_000;
const scannedLine = (view: RequestRuntimeView, lineId: string) =>
  `${view.tenantId} ${view.environmentId} ${lineId}`;
function rememberScanned(view: RequestRuntimeView, line: DraftRow): void {
  if (!line.scannedUnits) return;
  const key = scannedLine(view, line.id);
  scannedOnLines.delete(key);
  if (line.scannedUnits.numbers.length)
    scannedOnLines.set(key, line.scannedUnits);
  if (scannedOnLines.size > MOST_SCANNED_LINES)
    scannedOnLines.delete(scannedOnLines.keys().next().value!);
}
/** NUMBERS-MANY-1: most lines one document gets from lists of numbers. */
const MAXIMUM_NUMBERED_LINES = 200;
const LIST_NUMBERS = 'numbers:';
const TAKE_NUMBERS_OFF = 'numbersOff:';
/** SCAN-1: a scanned record goes in the lines: `scan:<box>:<record>`, and
 * `:<number>` where the code was one of a batch or unit of it. */
const SCANNED = 'scan:';
const UNDO_SCAN = 'undoScan';
const MOST_LINES = 40;
const numbersName = (line: { readonly id: string }) => `numbers:${line.id}`;
/** Where a line keeps the number, the quantity and the item of goods that come
 * in: as the document's own action reads them, or as a stock count does. */
function incomingNumbers(
  view: RequestRuntimeView,
  fields: ReadonlySet<string>,
): {
  number: string;
  quantity: string;
  item: string;
  /** The price of one, when the document states one. */
  each?: string | undefined;
  /** A stock count's own number: what it names may be in stock already. */
  counts: boolean;
} | null {
  const found = [
    ...parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
      (operation) => {
        const block =
          operation.lifecycle === 'active' && 'documentPosting' in operation
            ? operation.documentPosting
            : undefined;
        if (!block || !('effect' in block) || block.effect !== 'receive')
          return [];
        const { trackingNumber, quantity, item } = block.roles;
        const each =
          'unitCost' in block.roles ? block.roles.unitCost : undefined;
        return trackingNumber && quantity && item
          ? [{ number: trackingNumber, quantity, item, each, counts: false }]
          : [];
      },
    ),
    ...[...fields].flatMap((id) =>
      id.endsWith(COUNTED_NUMBER)
        ? [
            {
              number: id,
              quantity: id.replace(COUNTED_NUMBER, 'physical_quantity'),
              item: id.replace(COUNTED_NUMBER, 'item_id'),
              counts: true,
            },
          ]
        : [],
    ),
  ];
  return (
    found.find(({ number, quantity, item }) =>
      [number, quantity, item].every((id) => fields.has(id)),
    ) ?? null
  );
}
const COUNTED_NUMBER = 'tracking_number';
/** BILL-IN-1: the page takes in the paper that was read; and gives it back. */
const TAKE_PAPER = 'takePaper';
const UNDO_PAPER = 'undoPaper';
const expiry = 60 * 60 * 1000;
/** Pages a field's search may accumulate; each is re-read on every response. */
const maximumLookupPages = 10;
/** A catalog message; the eyebrow names the action it answers, Save by default. */
const warning = (ref: SurfaceMessageRef, action = 'Save') =>
  `<div role="alert" ${messageAttributes(ref)}>${messageBody(ref, action, 'h2')}</div>`;
// Reference actions read through the query gateway. A denied read is
// an access refusal even when it arrives through the editor's form.
const referenceWarning = (error: unknown, label: string) =>
  warning(
    error instanceof SemanticQueryPolicyDeniedError
      ? { code: 'OPERATION_PERMISSION_DENIED' }
      : operationMessageRef(error),
    label,
  );
const editable = (
  definition: SurfaceDocumentEditor,
  record: SemanticRecordDto,
) =>
  definition.stateFieldId === undefined ||
  definition.editableStateIds?.some(
    (state) => state === record.values[definition.stateFieldId!],
  ) === true;
const inputName = (row: DraftRow, field: string) => `draft:${row.id}:${field}`;
/**
 * LOOKUP-KEEP-1 (review R1): a value of a saved row the person may not see. No
 * box stands for it: an empty one would say there is no value, and what is
 * typed in one is never thrown away. A new row takes what they type.
 */
const unseenIn = (row: DraftRow, fieldId: string) =>
  row.record?.withheldFieldIds?.includes(fieldId) === true;
const notShown = (id: string, name: string | null) =>
  `<span id="${h(id)}" class="draft-line__fixed" data-field-withheld${name === null ? '' : ` aria-label="${h(`${name}: ${NAME_NOT_SHOWN}`)}"`}>${NAME_NOT_SHOWN}</span>`;
const NUMBERS: ReadonlySet<string> = new Set([
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
/** An exact decimal as units at its own scale, or `null`. */
function exactDecimal(value: string): { units: bigint; scale: number } | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value.trim());
  if (!match) return null;
  const fraction = match[3] ?? '';
  const units = BigInt(`${match[2]!}${fraction}`);
  return { units: match[1] ? -units : units, scale: fraction.length };
}
/** Exact decimal order: negative, zero or positive, never through a float. */
function compareExact(left: string, right: string): number {
  const a = exactDecimal(left);
  const b = exactDecimal(right);
  if (!a || !b) throw new Error('An exact decimal is required');
  const scale = Math.max(a.scale, b.scale);
  const x = a.units * 10n ** BigInt(scale - a.scale);
  const y = b.units * 10n ** BigInt(scale - b.scale);
  return x < y ? -1 : x > y ? 1 : 0;
}

async function getRecord(
  view: RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surface: CompiledSurfaceDefinition,
  id: string,
  scope: string | null,
) {
  const definition = registeredSemanticQueryFromPinnedView(
    view,
    surface.dataSourceQueryId,
  );
  if (!definition || (definition.legalEntityScope && scope === null))
    throw new Error('Explicit document scope unavailable');
  const result = await gateways.queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: surface.dataSourceQueryId,
    arguments: {
      recordId: id,
      includeArchived: false,
      ...(definition.legalEntityScope
        ? { [definition.legalEntityScope.operand.parameterId]: scope }
        : {}),
    },
  });
  if (result.outcome !== 'exact' || result.records.length !== 1)
    throw new Error('Document unavailable');
  return result.records[0]!;
}
/**
 * CUSTOMIZE-6 slice 2: the header currency fields line amounts read (a
 * stored currency reached through the line's parent link).
 */
export function headerCurrencyFieldIds(
  lineFields: readonly { readonly logical?: CompiledLogicalField }[],
): string[] {
  return lineFields.flatMap(({ logical }) =>
    logical?.currency?.kind === 'stored' && logical.currency.via
      ? [logical.currency.fieldId]
      : [],
  );
}
function surfaceFor(
  surfaces: readonly CompiledSurfaceDefinition[],
  id: string,
) {
  const surface = surfaces.find((value) => value.surfaceId === id);
  if (!surface) throw new Error('Declared editor surface unavailable');
  return surface;
}
function operationFor(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  intent: 'create' | 'update' | 'archive',
) {
  const operations = readCompiledSurfaceDataBinding(
    view,
    surface,
  ).operations.filter((value) => value.intent === intent);
  if (operations.length !== 1)
    throw new Error('Declared editor operation unavailable');
  return operations[0]!;
}
/** Refusals of a line that say themselves what stands in the way. */
const LINE_REFUSALS: ReadonlySet<string> = new Set([
  'LINE_STOCK_PARTS_OUT',
  'LINE_STOCK_SET_PARTS',
  'LINE_COST_OTHER_RECORD',
  'MODULE_LINK_SET_LINE',
  'MODULE_LINK_SET_STATE',
  'MODULE_LINK_SET_TARGET_UNAVAILABLE',
  'MODULE_NOT_OWN_LINE',
]);

/** LINES-FOLLOW-1: the link of these lines to their item, and the action that
 * chooses it on a saved line; null where every line names one from the start. */
interface LineItem {
  readonly relationId: string;
  readonly label: string;
  readonly operation: SaveStep['operation'];
}
function lineItemOf(
  view: RequestRuntimeView,
  definition: SurfaceDocumentEditor,
): LineItem | null {
  const catalog = view.projections.operation.payload;
  for (const [operationId, relationId] of lineItemSetters(catalog)) {
    const field = definition.lineRelations?.find(
      ({ fieldId }) => fieldId === relationId,
    );
    if (field)
      return {
        relationId,
        label: field.label,
        operation: {
          operationId: operationId as SaveStep['operation']['operationId'],
          confirmation: 'humanRequired',
          intent: 'update',
        },
      };
  }
  return null;
}

const row = (record: SemanticRecordDto | null = null): DraftRow => ({
  id: record?.recordId ?? randomUUID(),
  record,
  values: { ...record?.values },
  removed: false,
});

type EditorResponse = {
  html: string;
  statusCode: number;
  location?: string;
  slots?: Record<string, string>;
  record?: SemanticRecordDto;
  /** An in-place answer for the owned script; absent on every page answer. */
  fragment?: true;
  /** The script must repeat the action as the ordinary full-page submit. */
  fallback?: true;
};

/**
 * One typed draft editor in existing Record slots, using only semantic
 * gateways. `fragment` answers one reference field in place for the owned
 * script (ADR-0036 behaviour 7): a lookup region, a field and its declared
 * dependents, or the create flow -- never the document. It shares every
 * binding, authority and continuation check with the page.
 */
export async function documentEditor(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  url: URL,
  scope: string | null,
  gateways: SurfaceRuntimeGateways,
  submission: SurfaceRuntimeSubmission | null = null,
  mode: 'page' | 'fragment' = 'page',
): Promise<EditorResponse | null> {
  const response = await editorResponse(
    view,
    surface,
    surfaces,
    url,
    scope,
    gateways,
    submission && orderExtraYes(submission),
    mode,
  );
  // A fragment request is answered only by a fragment. Any other outcome -- an
  // expired or foreign session, a withheld or completed save, a locked or
  // unreadable document -- is repeated as the ordinary full-page submit,
  // which reports it under the page's own rules.
  if (mode === 'fragment' && (!response || !response.fragment))
    return { html: '', statusCode: 409, fallback: true };
  return response;
}

/**
 * BILL-IN-1: the open form a paper is read into. Its name is known to the page
 * alone; it is answered only to the person who opened it, in the release and
 * the company it was opened in, while nothing of it is saved.
 */
export const openPaperForm: PaperFormOpener = (view, session) => {
  const buffer = buffers.get(session);
  if (
    !buffer ||
    buffer.owner !== workspacePrincipalKey(view) ||
    buffer.release !== view.release.contentHash ||
    buffer.scope === null ||
    buffer.recordId !== null ||
    buffer.header.record ||
    buffer.pending ||
    buffer.busy ||
    buffer.create ||
    buffer.withheld !== 'none' ||
    performance.now() - buffer.touched > expiry
  )
    return null;
  const { definition, scope } = buffer;
  const entityId = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )
    .flatMap((one) => one.inputContract?.relationInputs ?? [])
    .find(
      ({ relationId }) => relationId === definition.parentRelationId,
    )?.targetEntityId;
  if (!entityId) return null;
  const named = (fields: SurfaceDocumentEditor['headerFields']) =>
    new Map(fields.map(({ fieldId, label }) => [fieldId as string, label]));
  const header = named([
    ...definition.headerFields,
    ...(definition.headerRelations ?? []),
  ]);
  const line = named([
    ...definition.lineFields,
    ...(definition.lineRelations ?? []),
  ]);
  const drawnOf = <T extends Pick<PaperTarget, 'fields' | 'links' | 'others'>>(
    part: T,
    labels: ReadonlyMap<string, string>,
    /** A figure over the lines is asked too: it is compared, never written. */
    totals: boolean,
  ): T => ({
    ...part,
    fields: part.fields.flatMap((field) => {
      const label = labels.get(field.fieldId);
      return label !== undefined
        ? [{ ...field, label }]
        : totals && field.compared
          ? [field]
          : [];
    }),
    links: part.links.flatMap((link) => {
      const label = labels.get(link.relationId);
      return label === undefined ? [] : [{ ...link, label }];
    }),
  });
  return {
    entityId,
    company: scope,
    room: MOST_LINES - buffer.lines.filter((one) => !untouched(one)).length,
    drawn: (target) => ({
      ...drawnOf(target, header, true),
      lines: target.lines
        .filter(
          ({ parentRelationId }) =>
            parentRelationId === definition.parentRelationId,
        )
        .map((kind) => drawnOf(kind, line, true)),
    }),
    lay: (reading, files, compare) => {
      buffer.paper = { reading, files, compare };
      buffer.touched = performance.now();
    },
  };
};
/** A new line that nobody wrote on: a paper's lines take its place. */
const untouched = (line: DraftRow) =>
  !line.record &&
  !line.removed &&
  !line.marks &&
  line.numbers === undefined &&
  line.scannedUnits === undefined &&
  [
    ...new Set([
      ...Object.keys(line.values),
      ...Object.keys(line.started ?? {}),
    ]),
  ].every(
    (id) => plainValue(line.values[id]) === plainValue(line.started?.[id]),
  );
/** Two spellings of one value: an empty box is no value, 5 is 5.00. */
const plainValue = (value: ImmutableJsonValue | undefined) =>
  typeof value === 'string'
    ? (canonicalDecimal(value) ?? value.trim())
    : (value ?? '');

/** PART-FOR-JOB-1: "Order them anyway" is the save it stopped, with a yes. */
const ORDER_EXTRA_SAVE = /^extra:(save|saveThen)$/u;
function orderExtraYes(
  submission: SurfaceRuntimeSubmission,
): SurfaceRuntimeSubmission {
  const action = ORDER_EXTRA_SAVE.exec(submission.draftAction ?? '')?.[1];
  return action
    ? { ...submission, draftAction: action, orderExtra: 'yes' }
    : submission;
}

/** The field of the account as a choice: its number is kept, its name shown. */
function withLineAccounts(
  editor: SurfaceDocumentEditor,
  { fieldId, offers }: LineAccounts,
): SurfaceDocumentEditor {
  const kinds = new Set(offers.map(({ roleId }) => roleId));
  return {
    ...editor,
    lineFields: editor.lineFields.map((field) =>
      field.fieldId === fieldId
        ? {
            ...field,
            presentation: {
              kind: 'choice' as const,
              options: offers.map(({ code, label, roleId }) => ({
                value: code,
                label: `${code} ${label}${kinds.size > 1 ? ` (${postingRoleLabel(roleId)})` : ''}`,
              })),
            },
          }
        : field,
    ),
  };
}
type LineAccounts = NonNullable<
  Awaited<
    ReturnType<SurfaceRuntimeGateways['operationGateway']['lineAccountOffers']>
  >
>;

async function editorResponse(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  url: URL,
  scope: string | null,
  gateways: SurfaceRuntimeGateways,
  submission: SurfaceRuntimeSubmission | null,
  mode: 'page' | 'fragment',
): Promise<EditorResponse | null> {
  // BILL-ACCOUNT-1: lines that say their account choose it from a list.
  const lineEntityId = registeredSemanticQueryFromPinnedView(
    view,
    surface.documentEditor!.lineQueryId,
  )?.sourceEntityId;
  const accounts =
    scope !== null && lineEntityId !== undefined
      ? await gateways.operationGateway.lineAccountOffers(
          view,
          lineEntityId,
          scope,
        )
      : null;
  const own = accounts?.offers.length
    ? withLineAccounts(surface.documentEditor!, accounts)
    : surface.documentEditor!;
  // BOOKS-EASE-1: and so does any other field whose value stands on a list.
  const definition = withFieldPicks(
    own,
    await loadFieldPicks(
      view,
      gateways.rowsOfRecord,
      scope,
      [...own.headerFields, ...own.lineFields].map(({ fieldId }) => fieldId),
    ),
  );
  // The request clock, read once: every declared default this request fills
  // -- today's date, or now -- is of the same instant.
  const now = gateways.clock?.() ?? new Date();
  const recordSurface = surfaceFor(surfaces, definition.recordSurfaceId);
  // The editor reads its record through the header form's get: a record
  // workspace may read a read model's figures, which the editor never edits.
  const recordRead = surfaceFor(surfaces, definition.headerFormSurfaceId);
  const recordId = url.searchParams.get('record');
  for (const [key, value] of buffers)
    if (!value.busy && performance.now() - value.touched > expiry)
      buffers.delete(key);
  const continuation = submission?.draftSession
    ? buffers.get(submission.draftSession)
    : null;
  if (
    submission?.draftSession &&
    (!continuation ||
      continuation.owner !== workspacePrincipalKey(view) ||
      continuation.release !== view.release.contentHash ||
      continuation.scope !== scope ||
      (continuation.recordId !== recordId &&
        continuation.openedRecordId !== recordId) ||
      continuation.definition.recordSurfaceId !== definition.recordSurfaceId)
  )
    return {
      html: warning({ code: 'OPERATION_INPUT_INVALID' }),
      statusCode: 422,
    };
  const saidHtml = (notes: readonly string[]) =>
    pressNotesHtml({ notes, nothingDrafted: false });
  const committed = (said: readonly string[] = []) => ({
    html:
      warning({ code: 'OPERATION_COMMITTED_READBACK_WITHHELD' }) +
      saidHtml(said),
    statusCode: 200,
  });
  const partialCommitted = () => ({
    html: warning({ code: 'DRAFT_EDITOR_PARTIAL_COMMIT_WITHHELD' }),
    statusCode: 200,
  });
  const redactAcknowledgedReadFailure = (buffer: Buffer | null | undefined) => {
    if (!buffer || buffer.acknowledged.length === 0) return null;
    buffer.withheld = 'partial';
    return partialCommitted();
  };
  const requiredRead = async <T>(
    buffer: Buffer | null | undefined,
    read: () => Promise<T>,
  ): Promise<
    | { outcome: 'available'; value: T }
    | {
        outcome: 'redacted';
        response: ReturnType<typeof partialCommitted>;
      }
  > => {
    try {
      return { outcome: 'available', value: await read() };
    } catch (error) {
      const response = redactAcknowledgedReadFailure(buffer);
      if (response) return { outcome: 'redacted', response };
      throw error;
    }
  };
  if (continuation?.withheld === 'operation')
    return committed(continuation.said);
  if (continuation?.withheld === 'partial') return partialCommitted();
  if (continuation?.completedLocation) {
    try {
      const entry = await resolveWorkspaceEntry(
        view,
        surface,
        url,
        gateways.queryGateway,
      );
      if (entry?.invalid) return committed();
      await getRecord(
        view,
        gateways,
        recordRead,
        continuation.header.id,
        scope,
      );
      await workspaceList(
        view,
        gateways.queryGateway,
        definition.lineQueryId,
        scope,
        {
          relationId: definition.parentRelationId,
          recordId: continuation.header.id,
        },
      );
      return {
        html: '',
        statusCode: 303,
        location: continuation.completedLocation,
      };
    } catch {
      return committed();
    }
  }
  const initialRead = await requiredRead(continuation, async () =>
    recordId
      ? await getRecord(view, gateways, recordRead, recordId, scope)
      : null,
  );
  if (initialRead.outcome === 'redacted') return initialRead.response;
  let current = initialRead.value;
  if (current && !editable(definition, current)) {
    return {
      html: warning({ code: 'DRAFT_EDITOR_LOCKED' }),
      statusCode: 422,
    };
  }
  const lineCreateId = operationFor(
    view,
    surfaceFor(surfaces, definition.lineFormSurfaceId),
    'create',
  ).operationId;
  const lineCreate = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((operation) => operation.operationId === lineCreateId);
  const resolved =
    lineCreate && 'inputContract' in lineCreate
      ? pricedValues(lineCreate.inputContract?.resolvedValues)
      : [];
  const dated = resolved.filter((rule) => rule.selectionPolicy);
  const pricingDates = new Set(
    dated.map((r) => r.selectionPolicy!.headerDateFieldId),
  );
  // One calendar read per instant per request. Header and initial lines share
  // their creation instant; an Add line request has its own clock and cache.
  const offsets = [
    ...new Set([
      0,
      ...[...definition.headerFields, ...definition.lineFields].flatMap(
        (field) => field.defaultDaysFromToday ?? [],
      ),
    ]),
  ];
  const calendars = new Map<number, Promise<CompanyCivilDays | undefined>>();
  const calendarAt = (at: Date) => {
    let read = calendars.get(at.getTime());
    if (!read) {
      read = Promise.resolve(
        scope
          ? gateways.companyCivilDays?.(view, scope, at, offsets)
          : undefined,
      );
      calendars.set(at.getTime(), read);
    }
    return read;
  };
  const newRow = async (fields: SurfaceDocumentEditor['headerFields']) => {
    const draft = row();
    const dates = fields.some((f) => f.defaultDaysFromToday !== undefined)
      ? await calendarAt(now)
      : undefined;
    for (const field of fields) {
      const value = declaredDefault(
        field,
        now,
        dates,
        pricingDates.has(field.fieldId),
      );
      if (value !== undefined) draft.values[field.fieldId] = value;
    }
    draft.started = { ...draft.values };
    return draft;
  };
  /**
   * PART-FOR-JOB-1: the form was opened from a record that is short of
   * something. Its lines start in the form, unsaved, each naming the record's
   * line; the person changes or removes them and saves with their own right.
   * Only fields this form has are filled.
   */
  const fillForRecord = async (draft: Buffer) => {
    const asked = readOrderFor(url.searchParams.get(ORDER_FOR));
    const type = surfaceSourceEntityId(view, recordRead);
    if (!asked || !scope || !type || !gateways.orderedFor) return;
    const offer = await gateways.orderedFor
      .offer(view, scope, type, asked)
      .catch(() => null);
    if (!offer) {
      draft.notice = `<div role="status" class="draft-note" data-order-for><p>${h(ORDER_FOR_UNREAD)}</p></div>`;
      return;
    }
    const known = new Set<string>(
      [...definition.lineFields, ...(definition.lineRelations ?? [])].map(
        (field) => field.fieldId,
      ),
    );
    const links = new Set<string>(
      (definition.headerRelations ?? []).map((field) => field.fieldId),
    );
    const headed = new Set<string>(
      definition.headerFields.map((field) => field.fieldId),
    );
    if (!draft.header.record)
      for (const [id, value] of Object.entries(offer.header))
        if (links.has(id) || headed.has(id)) draft.header.values[id] = value;
    const filled = [];
    for (const line of offer.lines) {
      const start = await newRow(definition.lineFields);
      for (const [id, value] of Object.entries(line.values))
        if (known.has(id)) start.values[id] = value;
      filled.push(start);
    }
    // A new order starts with one empty line; these take its place.
    if (filled.length)
      draft.lines = draft.header.record ? [...draft.lines, ...filled] : filled;
    draft.notice = `<div role="status" class="draft-note" data-order-for><p>${h(offerNotice(offer))}</p></div>`;
  };
  let buffer: Buffer;
  const lineItem = lineItemOf(view, definition);
  if (submission?.draftSession) {
    buffer = continuation!;
  } else {
    buffer = {
      id: randomUUID(),
      owner: workspacePrincipalKey(view),
      release: view.release.contentHash,
      scope,
      definition,
      recordId,
      openedRecordId: recordId,
      completedLocation: null,
      header: current ? row(current) : await newRow(definition.headerFields),
      lines: [],
      pending: null,
      saveThen:
        definition.saveThen && !recordId
          ? { key: randomUUID(), requested: false, step: null }
          : null,
      acknowledged: [],
      busy: false,
      version: 0,
      touched: performance.now(),
      notice: '',
      withheld: 'none',
      said: [],
      lookups: new Map(),
      seqs: new Map(),
      generations: new Map(),
      create: null,
      focus: null,
      errors: new Map(),
      extras: null,
    };
    if (current)
      buffer.lines = (
        await workspaceList(
          view,
          gateways.queryGateway,
          definition.lineQueryId,
          scope,
          {
            relationId: definition.parentRelationId,
            recordId: current.recordId,
          },
          [{ fieldId: definition.lineNumberFieldId, direction: 'ascending' }],
          (definition.lineRelations ?? []).map((field) => ({
            relationId: field.fieldId,
            fieldId: field.reference.labelFieldIds[0]!,
            queryId: field.reference.queryId,
          })),
        )
      ).map((value) => {
        const line = row(value);
        const scanned = scannedOnLines.get(scannedLine(view, value.recordId));
        if (scanned) line.scannedUnits = scanned;
        if (!lineItem) return line;
        const item =
          value.relationLabels?.[lineItem.relationId]?.recordId ?? null;
        line.values[lineItem.relationId] = item;
        return { ...line, item };
      });
    else buffer.lines.push(await newRow(definition.lineFields));
    await fillForRecord(buffer);
    // READ-SCOPE-1: a person who sees only their own records starts a new one
    // with themselves; they may choose somebody else, and the page says what
    // that means.
    if (!current && surface.ownStart?.recordId)
      for (const { fieldId } of definition.headerRelations ?? [])
        if (surface.ownStart.relationIds.includes(fieldId))
          buffer.header.values[fieldId] ??= surface.ownStart.recordId;
    // RECORD-TREE-3: a link the address fills in, of a record they may open.
    if (!current)
      for (const { fieldId, label, reference } of definition.headerRelations ??
        []) {
        const linked = readLinkedStart(url, fieldId);
        const type = registeredSemanticQueryFromPinnedView(
          view,
          reference.queryId,
        )?.sourceEntityId;
        if (linked === undefined || !type) continue;
        if (
          (await recordReadState(gateways.queryGateway, view, {
            recordType: type,
            recordId: linked,
            companyId: scope,
          })) === 'read'
        )
          buffer.header.values[fieldId] = linked;
        else
          buffer.notice += `<div role="status" class="draft-note"><p>${h(leftEmpty(label))}</p></div>`;
      }
    buffers.set(buffer.id, buffer);
  }
  /** PART-FOR-JOB-1: what this order, as it will be saved, orders beyond what
   * is still to order. */
  const orderedBeyondNeed = async (): Promise<OrderLinesAsked> => {
    const type = surfaceSourceEntityId(view, recordRead);
    // What cannot be read here is asked by the write itself.
    const none = () => ({ extras: [], keys: [] });
    if (!scope || !type || !gateways.orderedFor) return none();
    const valuesOf = (row: DraftRow) => ({
      ...Object.fromEntries(
        Object.entries(row.record?.relationLabels ?? {}).map(([id, label]) => [
          id,
          label.recordId,
        ]),
      ),
      ...row.values,
    });
    return gateways.orderedFor
      .beyond(
        view,
        scope,
        type,
        valuesOf(buffer.header),
        // In the order `plan` writes them; a removed line is written too.
        buffer.lines
          .filter((line) => !line.removed || line.record)
          .map((line) => ({
            lineId: line.record?.recordId ?? null,
            ...(line.removed && { removed: true }),
            values: valuesOf(line),
          })),
      )
      .catch(none);
  };
  // NUMBERS-MANY-1: where this document's lines keep a number for goods that
  // come in, as the action that brings them in reads it.
  const numbered = incomingNumbers(
    view,
    new Set(
      [...definition.lineFields, ...(definition.lineRelations ?? [])].map(
        ({ fieldId }) => fieldId as string,
      ),
    ),
  );
  /** What a line's link names: chosen here, or kept on the saved line. */
  const linkedTo = (line: DraftRow, id: string): string | null => {
    const value =
      line.values[id] ?? line.record?.relationLabels?.[id]?.recordId;
    return typeof value === 'string' && value ? value : null;
  };
  /** The numbers a row stands for, against its quantity and its item now. */
  const numbersOf = async (
    line: DraftRow,
    text: string,
  ): Promise<
    { entries: readonly StockNumberEntry[] } | { problem: string }
  > => {
    const item = linkedTo(line, numbered!.item);
    if (!item) return { problem: 'Choose the item of this line first.' };
    const mode: StockNumberMode =
      (await gateways.stockNumbers?.modes(view as never, scope, [item]))?.get(
        item.toLowerCase(),
      ) ?? 'none';
    const quantity = line.values[numbered!.quantity];
    const read = readNumbers(
      text,
      mode,
      typeof quantity === 'string' && quantity
        ? (canonicalDecimal(quantity) ?? quantity)
        : '0',
    );
    if ('problem' in read) return read;
    // Only the price of one piece is known to be the same on every line.
    const inputs = inputsOf(definition.lineFormSurfaceId);
    for (const field of read.entries.length > 1 ? definition.lineFields : []) {
      const value = line.values[field.fieldId];
      if (
        [numbered!.quantity, numbered!.each].includes(field.fieldId) ||
        field.presentation?.kind === 'derived' ||
        !DECIMAL_KINDS.includes(inputs.get(field.fieldId)?.kind ?? '') ||
        typeof value !== 'string' ||
        !value ||
        canonicalDecimal(value) === '0'
      )
        continue;
      return {
        problem: amountBesideNumbers(field.label, value, read.entries.length),
      };
    }
    // A piece's number is on this document once, whichever line it is on.
    if (mode === 'unit') {
      const key = canonicalStockTrackingNumber;
      const elsewhere = new Set(
        buffer.lines
          .filter(
            (other) =>
              other !== line &&
              !other.removed &&
              linkedTo(other, numbered!.item) === item,
          )
          .flatMap((other) => {
            const own = other.values[numbered!.number];
            return other.numbers !== undefined
              ? namedNumbers(other.numbers).map(key)
              : typeof own === 'string' && own
                ? [key(own)]
                : [];
          }),
      );
      const twice = read.entries.find(({ number }) =>
        elsewhere.has(key(number)),
      );
      if (twice)
        return {
          problem: `Number ${twice.number} is on another line already.`,
        };
      // A count names what is there: a known number is counted, not brought in.
      const there =
        scope && !numbered!.counts
          ? ((await gateways.stockNumbers?.inStock?.(view as never, {
              company: scope,
              itemId: item,
              numbers: read.entries.map(({ number }) => number),
            })) ?? [])
          : [];
      if (there.length) return { problem: inStockAlready(there) };
    }
    return read;
  };
  const countedLines = () =>
    buffer.lines.reduce(
      (sum, line) =>
        line.removed
          ? sum
          : sum + (line.numbers ? line.numbers.split('\n').length : 1),
      0,
    );
  /** NUMBERS-MANY-1: "List the numbers" on one line. */
  const listNumbers = async (
    line: DraftRow,
    sent: SurfaceRuntimeSubmission,
  ) => {
    const control = `${line.id}:numbers`;
    const refuse = (message: string) => {
      buffer.errors.set(control, message);
      buffer.focus = control;
      statusCode = 422;
    };
    const typed = typedNumbers(numbersName(line), sent);
    if ('problem' in typed) return refuse(typed.problem);
    const read = await numbersOf(line, typed.text);
    if ('problem' in read) return refuse(read.problem);
    const text = numbersText(read.entries);
    const before = line.numbers;
    line.numbers = text;
    if (countedLines() > MAXIMUM_NUMBERED_LINES) {
      if (before === undefined) delete line.numbers;
      else line.numbers = before;
      return refuse(
        `One document takes at most ${String(MAXIMUM_NUMBERED_LINES)} lines. Put the others on another one.`,
      );
    }
    line.values[numbered!.number] = null;
    // Asked of the whole form: what is kept from their role is not on theirs.
    const hidden =
      operationFor(
        view,
        surfaceFor(surfaces, definition.lineFormSurfaceId),
        'create',
      ).inputFields?.some(({ fieldId }) => unseenIn(line, fieldId)) === true;
    buffer.notice = `<div role="status" class="draft-note" data-numbers-listed><p>${h(listedNumbersWords(read.entries, hidden))}</p></div>`;
  };
  /** What is wrong with the numbers of a row, read again against its quantity
   * and its item as they are now; and what each row becomes. */
  const listed = new Map<DraftRow, readonly StockNumberEntry[]>();
  const wrongNumbers = async () => {
    const found: ReturnType<typeof problems> = [];
    for (const [index, line] of buffer.lines.entries()) {
      if (line.removed || line.numbers === undefined) continue;
      const read = await numbersOf(line, line.numbers);
      if ('entries' in read) listed.set(line, read.entries);
      else
        found.push({
          label: `Line ${String(index + 1)} numbers`,
          control: `${line.id}:numbers`,
          message: read.problem,
        });
    }
    return found;
  };
  /** Each row that stands for several numbers becomes a line for each. */
  const spreadNumbers = () => {
    const { number: numberField, quantity: quantityField } = numbered!;
    buffer.lines = buffer.lines.flatMap((line) => {
      const entries = listed.get(line);
      if (!entries) return [line];
      delete line.numbers;
      const links = lineRelationFields.flatMap(({ fieldId }) => {
        const to = linkedTo(line, fieldId);
        return to ? [[fieldId, to] as const] : [];
      });
      const others = entries.slice(1).map(({ number, quantity }): DraftRow => ({
        ...row(),
        values: {
          ...Object.fromEntries(
            definition.lineFields.map(({ fieldId }) => [
              fieldId,
              line.values[fieldId] ?? null,
            ]),
          ),
          ...Object.fromEntries(links),
          [numberField]: number,
          [quantityField]: quantity,
        },
        ...(line.enteredValues && {
          enteredValues: new Set(line.enteredValues),
        }),
        ...(line.leftEmpty && { leftEmpty: new Set(line.leftEmpty) }),
        ...(line.remembered && { remembered: new Map(line.remembered) }),
      }));
      line.values[numberField] = entries[0]!.number;
      line.values[quantityField] = entries[0]!.quantity;
      return [line, ...others];
    });
  };
  const manualValue = (draft: DraftRow, id: string) => {
    if (draft.enteredValues?.has(id)) return true;
    const rule = dated.find((r) => r.fieldId === id);
    return (
      !!rule &&
      draft.record?.values[rule.basisFieldId] === rule.basis.override &&
      draft.values[rule.referenceFieldId] ===
        draft.record.values[rule.referenceFieldId]
    );
  };
  const headerFields: SurfaceDocumentEditor['headerFields'] = [
    ...definition.headerFields,
    ...(buffer.header.record ? [] : (definition.headerRelations ?? [])),
  ];
  const headerRelations = definition.headerRelations
    ? headerRelationInputs(view, recordRead)
    : new Map();
  // LINE-ROWS-1: a line's links are chosen when the line is added and are
  // read-only once it is saved, as a header's are (create-only relations).
  const lineRelationFields = definition.lineRelations ?? [];
  const logicalDateTimes = dateTimeBindings(view.projections.surface.payload);
  const lineRelationIds = new Set<string>(
    lineRelationFields.map((field) => field.fieldId),
  );
  const lineRelations = definition.lineRelations
    ? headerRelationInputs(
        view,
        surfaceFor(surfaces, definition.lineFormSurfaceId),
      )
    : new Map();
  const lineInputFields: SurfaceDocumentEditor['lineFields'] = [
    ...definition.lineFields,
    ...lineRelationFields,
  ];
  // LINES-FOLLOW-1: but for the item, where the company lets it be chosen later.
  const fixedOnSaved = (fieldId: string) =>
    lineRelationIds.has(fieldId) && fieldId !== lineItem?.relationId;
  const lineFieldsOf = (line: DraftRow) =>
    line.record
      ? lineInputFields.filter(({ fieldId }) => !fixedOnSaved(fieldId))
      : lineInputFields;
  const rowsOf = (fieldId: string) =>
    headerFields.some((value) => value.fieldId === fieldId)
      ? { rows: [buffer.header], fields: headerFields }
      : { rows: buffer.lines, fields: lineInputFields };
  const findRow = (rowId: string) =>
    buffer.header.id === rowId
      ? buffer.header
      : buffer.lines.find((value) => value.id === rowId && !value.removed);
  /** The parent a scoped picker lists within: its sibling's selection. */
  const withinParent = (
    field: SurfaceDocumentEditor['headerFields'][number],
    draft: DraftRow,
  ) => {
    const within = field.reference?.within;
    const selected = within ? draft.values[within.referenceFieldId] : null;
    return within && typeof selected === 'string' && selected
      ? { relationId: within.relationId, recordId: selected }
      : null;
  };
  /**
   * The fields that follow a reference in the same row: those derived from
   * it, those defaulted from it, and pickers scoped to it. A change of the
   * reference's selection updates each of them, and through them their own
   * followers, so a customer's default address then fills the ship-to lines.
   */
  const directFollowersOf = (referenceFieldId: string) =>
    rowsOf(referenceFieldId).fields.filter(
      (value) =>
        (value.presentation?.kind === 'derived' &&
          value.presentation.referenceFieldId === referenceFieldId) ||
        value.defaultFrom?.referenceFieldId === referenceFieldId ||
        value.reference?.within?.referenceFieldId === referenceFieldId,
    );
  const dependentsOf = (referenceFieldId: string) => {
    const found: SurfaceDocumentEditor['headerFields'] = [];
    const visit = (fieldId: string) => {
      for (const follower of directFollowersOf(fieldId))
        if (!found.includes(follower)) {
          found.push(follower);
          if (follower.reference) visit(follower.fieldId);
        }
    };
    visit(referenceFieldId);
    return found;
  };
  /**
   * An enumeration default names the target's option with the source option's
   * label; the validator proved each source label is offered exactly once.
   */
  const enumerationOptions = (fieldId: string) => {
    for (const candidate of surfaces)
      for (const value of candidate.fields ?? [])
        if (value.fieldId === fieldId && value.kind === 'enumFieldType')
          return value.options;
    return null;
  };
  /**
   * The record field a declaration reads: the one a header value chooses
   * (the item price in the order's currency), else its own source.
   */
  const chosenSource = (
    declared: {
      sourceFieldId?: string | undefined;
      sourceByHeader?:
        | {
            headerFieldId: string;
            cases: readonly { value: string; sourceFieldId: string }[];
          }
        | undefined;
    },
    header: Values,
  ) => {
    const chooser = declared.sourceByHeader;
    if (!chooser) return declared.sourceFieldId ?? null;
    const choice = header[chooser.headerFieldId];
    return (
      chooser.cases.find((value) => value.value === choice)?.sourceFieldId ??
      null
    );
  };
  /**
   * COST-HIDDEN-1: a line whose price starts from the chosen item's standard
   * cost still does for a person who may write that line, although the cost
   * is not shown to them anywhere else.
   */
  const purposeOf = (field: SurfaceDocumentEditor['headerFields'][number]) =>
    definition.lineFields.some(
      ({ defaultFrom }) =>
        defaultFrom?.referenceFieldId === field.fieldId &&
        namesField(
          [defaultFrom.sourceFieldId, defaultFrom.sourceByHeader?.cases],
          itemCostFieldIds(view),
        ),
    )
      ? { itemCostStartsPriceOf: lineCreateId }
      : undefined;
  /** The header values a row's declarations read while it is planned. */
  const headerOf = (draft: DraftRow, scratch: Values) =>
    draft.id === buffer.header.id ? scratch : buffer.header.values;
  const derivedValue = (
    presentation: Extract<
      NonNullable<
        SurfaceDocumentEditor['headerFields'][number]['presentation']
      >,
      { kind: 'derived' }
    >,
    record: SemanticRecordDto | null,
    header: Values,
  ): ImmutableJsonValue => {
    const source = chosenSource(presentation, header);
    const value = source ? record?.values[source] : undefined;
    return typeof value === 'string' && value ? value : null;
  };
  const defaultedValue = (
    field: SurfaceDocumentEditor['headerFields'][number],
    record: SemanticRecordDto | null,
    header: Values,
  ): ImmutableJsonValue => {
    const declared = field.defaultFrom!;
    // The header's own value of a field, or the chosen record's.
    const source = declared.headerFieldId ?? chosenSource(declared, header);
    const value = declared.headerFieldId
      ? header[declared.headerFieldId]
      : source
        ? record?.values[source]
        : undefined;
    const fallback = declaredDefault(field, now) ?? null;
    if (!source || typeof value !== 'string' || !value) return fallback;
    const sourceOptions = enumerationOptions(source);
    const label = sourceOptions?.find(
      (option) => option.optionId === value,
    )?.label;
    const targetOptions = enumerationOptions(field.fieldId);
    // Into text an enumeration copies its label (a currency code); text copies
    // as it is.
    if (!targetOptions) return sourceOptions ? (label ?? fallback) : value;
    return (
      targetOptions.find((option) => option.label === label)?.optionId ??
      fallback
    );
  };
  /** A declaration's ranked tables, such as a customer's price lists. */
  const tiersOf = (field: SurfaceDocumentEditor['headerFields'][number]) =>
    field.defaultFrom?.tiers ??
    (field.presentation?.kind === 'derived'
      ? field.presentation.tiers
      : undefined);
  /** The reference whose selection a declaration follows. */
  const triggerFieldOf = (
    field: SurfaceDocumentEditor['headerFields'][number],
  ) =>
    field.presentation?.kind === 'derived'
      ? field.presentation.referenceFieldId
      : field.defaultFrom?.referenceFieldId;
  /**
   * The best of the ranked tables for one row (SALES-EXTRAS): the first of
   * the tables the header's party is assigned to -- matching the header's
   * values, highest rank first -- with a row for the reference's selection at
   * or below the row's quantity (1 while none is typed); its largest minimum,
   * the lowest value among equal ones. `undefined` when no table has such a
   * row (the declaration's own source applies); `null` when a read is
   * withheld or fails, which states no value rather than a guessed one. One
   * read per request for the same inputs, under this request's authority.
   */
  type TierAnswer = {
    readonly table: string;
    readonly value: ImmutableJsonValue;
  };
  const tierReads = new Map<string, Promise<TierAnswer | null | undefined>>();
  /** The label of each table a tier read named, as this request read it. */
  const tableLabels = new Map<string, string>();
  const tieredValue = async (
    field: SurfaceDocumentEditor['headerFields'][number],
    header: Values,
    rowValues: Values,
  ): Promise<TierAnswer | null | undefined> => {
    const tiers = tiersOf(field)!;
    const policy = dated.find(
      (rule) =>
        rule.referenceFieldId === triggerFieldOf(field) &&
        rule.rows.quantityFieldId === tiers.rows.quantityFieldId,
    )?.selectionPolicy;
    const party = header[tiers.tables.assignment.headerFieldId];
    const selection = rowValues[triggerFieldOf(field) ?? ''];
    if (
      typeof party !== 'string' ||
      !party ||
      typeof selection !== 'string' ||
      !selection
    )
      return Promise.resolve(policy ? null : undefined);
    let day: number | null = null;
    if (policy) {
      const id = policy.headerDateFieldId;
      const entered = header[id];
      const stored = buffer.header.record?.values;
      const field = headerFields.find((f) => f.fieldId === id);
      let value = entered;
      if (stored && entered === stored[id])
        value = stored[policy.frozenDateFieldId];
      else if (typeof entered === 'string') {
        if (logicalDateTimes.has(id)) {
          // A fresh company-time entry is displayed in civil minutes.
          value = entered.slice(0, 10);
        } else if (field?.dateOnly) value = entered.slice(0, 10);
        else {
          const input = inputsOf(definition.headerFormSurfaceId).get(id);
          if (input?.temporal?.timezoneSemantics === 'utcInstant')
            value = utcControlValue(entered, input.temporal.precision);
        }
      }
      const civil = await pricingCivilDay(value, calendarAt);
      if (civil) day = Date.parse(civil);
    }
    const rangeStart = (
      row: SemanticRecordDto,
      range: NonNullable<typeof policy>['rowRange'],
    ) => {
      const bound = (id: string, open: number) => {
        const value = row.values[id];
        if (value === null) return open;
        const date =
          typeof value === 'string' && readCivilDate('dateFieldType', value);
        if (!date) throw new Error('Invalid source dates');
        return date.getTime();
      };
      const first = bound(range.fromFieldId, -Infinity);
      const last = bound(range.toFieldId, Infinity);
      return day !== null && first <= day && day <= last ? first : null;
    };
    const fieldFilters: { fieldId: string; value: string }[] = [];
    for (const match of tiers.tables.match) {
      if ('value' in match) {
        fieldFilters.push({ fieldId: match.fieldId, value: match.value });
        continue;
      }
      const value = header[match.headerFieldId];
      if (typeof value !== 'string' || !value)
        return Promise.resolve(undefined);
      // An enumeration matches the header's text by its label.
      const options = policy ? null : enumerationOptions(match.fieldId);
      const matched = options
        ? options.find((option) => option.label === value)?.optionId
        : value;
      if (!matched) return Promise.resolve(undefined);
      fieldFilters.push({ fieldId: match.fieldId, value: matched });
    }
    const typed = rowValues[tiers.rows.quantityFieldId];
    // Goods that come back, a quantity below zero, have the price of as many
    // sold: the server finds it by the size alone.
    const size =
      typeof typed === 'string' && exactDecimal(typed) !== null
        ? typed.replace('-', '')
        : null;
    if (policy && (size === null || day === null)) return Promise.resolve(null);
    const quantity =
      size !== null && (policy || compareExact(size, '0') > 0) ? size : '1';
    const key = JSON.stringify([
      tiers.tables.queryId,
      tiers.rows.queryId,
      party,
      fieldFilters,
      selection,
      canonicalDecimal(quantity) ?? quantity,
      day,
    ]);
    let read = tierReads.get(key);
    if (!read) {
      read = (async (): Promise<TierAnswer | null | undefined> => {
        try {
          const tables = await workspaceRestricted(
            view,
            gateways.queryGateway,
            tiers.tables.queryId,
            scope,
            {
              relatedFilter: {
                queryId: tiers.tables.assignment.queryId,
                relationId: tiers.tables.assignment.relationId,
                fieldFilters: [
                  { fieldId: tiers.tables.assignment.fieldId, value: party },
                ],
              },
              fieldFilters,
            },
          );
          const rank = (table: SemanticRecordDto) => {
            const value = table.values[tiers.tables.rankFieldId];
            return typeof value === 'string' && exactDecimal(value) !== null
              ? value
              : '0';
          };
          let winner:
            | {
                table: string;
                value: string;
                rank: string;
                minimum: string;
                start: number;
              }
            | undefined;
          let tied = false;
          tables.sort(
            (left, right) =>
              compareExact(rank(right), rank(left)) ||
              (left.recordId < right.recordId
                ? -1
                : left.recordId > right.recordId
                  ? 1
                  : 0),
          );
          for (const table of tables) {
            if (policy) {
              const assignment = tiers.tables.assignment;
              const assignments = await workspaceRestricted(
                view,
                gateways.queryGateway,
                assignment.queryId,
                scope,
                {
                  parentScope: {
                    relationId: assignment.relationId,
                    recordId: table.recordId,
                  },
                  fieldFilters: [{ fieldId: assignment.fieldId, value: party }],
                },
              );
              if (
                !assignments.some(
                  (a) => rangeStart(a, policy.assignmentRange) !== null,
                )
              )
                continue;
            }
            const rows = await workspaceRestricted(
              view,
              gateways.queryGateway,
              tiers.rows.queryId,
              scope,
              {
                parentScope: {
                  relationId: tiers.rows.relationId,
                  recordId: table.recordId,
                },
                fieldFilters: [
                  { fieldId: tiers.rows.referenceFieldId, value: selection },
                ],
              },
            );
            let best: { minimum: string; value: string } | null = null;
            for (const row of rows) {
              const minimum = row.values[tiers.rows.minimumFieldId];
              const value = row.values[tiers.rows.valueFieldId];
              if (
                typeof minimum !== 'string' ||
                typeof value !== 'string' ||
                exactDecimal(minimum) === null ||
                exactDecimal(value) === null
              ) {
                if (policy) return null;
                continue;
              }
              if (compareExact(minimum, quantity) > 0) continue;
              if (policy) {
                const start = rangeStart(row, policy.rowRange);
                if (start === null) continue;
                const priority = table.values[tiers.tables.rankFieldId];
                if (typeof priority !== 'string' || !exactDecimal(priority))
                  return null;
                const precedence = !winner
                  ? 1
                  : compareExact(priority, winner.rank) ||
                    compareExact(minimum, winner.minimum) ||
                    (start === winner.start
                      ? 0
                      : start > winner.start
                        ? 1
                        : -1);
                if (precedence === 0) tied = true;
                if (precedence > 0) {
                  winner = {
                    table: table.recordId,
                    value,
                    rank: priority,
                    minimum,
                    start,
                  };
                  tied = false;
                  const label =
                    tiers.tables.labelFieldId &&
                    table.values[tiers.tables.labelFieldId];
                  if (typeof label === 'string')
                    tableLabels.set(table.recordId, label);
                }
                continue;
              }
              if (
                !best ||
                compareExact(minimum, best.minimum) > 0 ||
                (compareExact(minimum, best.minimum) === 0 &&
                  compareExact(value, best.value) < 0)
              )
                best = { minimum, value };
            }
            if (best) {
              const label = tiers.tables.labelFieldId
                ? table.values[tiers.tables.labelFieldId]
                : undefined;
              if (typeof label === 'string' && label)
                tableLabels.set(table.recordId, label);
              return { table: table.recordId, value: best.value };
            }
          }
          if (winner)
            return tied ? null : { table: winner.table, value: winner.value };
          if (policy) {
            const companyQuery = surface.workspace?.entry?.companyQueryId;
            if (!companyQuery || !scope) return null;
            const companies = await workspaceList(
              view,
              gateways.queryGateway,
              companyQuery,
              null,
            );
            const company = companies.find((c) => c.recordId === scope);
            if (
              !company ||
              !Object.hasOwn(company.values, policy.restrictFallbackFieldId) ||
              company.values[policy.restrictFallbackFieldId] === true
            )
              return null;
          }
          return undefined;
        } catch {
          return null;
        }
      })();
      tierReads.set(key, read);
    }
    return read;
  };
  /** A derived follower's value: its ranked table's, else its own source's. */
  const derivedFollowerValue = async (
    field: SurfaceDocumentEditor['headerFields'][number],
    rowValues: Values,
    record: SemanticRecordDto | null,
    header: Values,
  ): Promise<ImmutableJsonValue> => {
    const presentation = field.presentation as Extract<
      NonNullable<
        SurfaceDocumentEditor['headerFields'][number]['presentation']
      >,
      { kind: 'derived' }
    >;
    const tiers = presentation.tiers;
    if (tiers) {
      const tier = await tieredValue(field, header, rowValues);
      if (tier === null) return null;
      if (tier !== undefined)
        return tiers.pick === 'table' ? tier.table : tier.value;
      if (tiers.pick === 'table') return null;
    }
    return derivedValue(presentation, record, header);
  };
  /** A default follower's value: its ranked table's, else its own source's. */
  const defaultFollowerValue = async (
    field: SurfaceDocumentEditor['headerFields'][number],
    rowValues: Values,
    record: SemanticRecordDto | null,
    header: Values,
  ): Promise<ImmutableJsonValue> => {
    if (field.defaultFrom?.tiers) {
      const tier = await tieredValue(field, header, rowValues);
      if (tier === null) return null;
      if (tier !== undefined) return tier.value;
    }
    return defaultedValue(field, record, header);
  };
  /** How a derived value that names a table reads: that table's label. */
  const tableDisplay = async (
    field: SurfaceDocumentEditor['headerFields'][number],
    draft: DraftRow,
  ): Promise<string | undefined> => {
    const tiers =
      field.presentation?.kind === 'derived'
        ? field.presentation.tiers
        : undefined;
    const value = draft.values[field.fieldId];
    if (
      tiers?.pick !== 'table' ||
      !tiers.tables.getQueryId ||
      !tiers.tables.labelFieldId ||
      typeof value !== 'string' ||
      !value
    )
      return undefined;
    const known = tableLabels.get(value);
    if (known) return known;
    try {
      const table = await workspaceGet(
        view,
        gateways.queryGateway,
        tiers.tables.getQueryId,
        scope,
        value,
      );
      const label = table?.values[tiers.tables.labelFieldId];
      if (typeof label !== 'string' || !label) return '—';
      tableLabels.set(value, label);
      return label;
    } catch {
      return '—';
    }
  };
  /**
   * Updates every follower of a reference from the record it now selects:
   * derived values are copied (cleared when there is none), defaults reset to
   * the record's value or the field's own default, and a scoped picker is
   * cleared unless its default re-selects a record it may still select.
   *
   * Every read happens first, against a scratch copy of the row; the result is
   * applied in one synchronous step and only while the reference still holds
   * the selection it was planned for, so a newer selection is never
   * overwritten by the followers of an older one.
   */
  type FollowerValue = {
    fieldId: string;
    value: ImmutableJsonValue;
    reference: boolean;
  };
  const planFollowers = async (
    draft: DraftRow,
    referenceFieldId: string,
    record: SemanticRecordDto | null,
    scratch: Values,
    planned: FollowerValue[],
    keep: ReadonlySet<string>,
  ): Promise<void> => {
    for (const follower of directFollowersOf(referenceFieldId)) {
      // A value the same submission changed is the operator's, and stays;
      // a derived value is read-only and always follows.
      if (
        keep.has(follower.fieldId) &&
        follower.presentation?.kind !== 'derived'
      )
        continue;
      if (follower.presentation?.kind === 'derived') {
        const derived = await derivedFollowerValue(
          follower,
          scratch,
          record,
          headerOf(draft, scratch),
        );
        scratch[follower.fieldId] = derived;
        planned.push({
          fieldId: follower.fieldId,
          value: derived,
          reference: false,
        });
        continue;
      }
      const next =
        follower.defaultFrom?.referenceFieldId === referenceFieldId
          ? await defaultFollowerValue(
              follower,
              scratch,
              record,
              headerOf(draft, scratch),
            )
          : null;
      if (!follower.reference) {
        scratch[follower.fieldId] = next;
        planned.push({
          fieldId: follower.fieldId,
          value: next,
          reference: false,
        });
        continue;
      }
      // A defaulted or scoped picker: its selection must be one this field
      // could select itself, or it stays empty.
      let selected: SemanticRecordDto | null = null;
      if (typeof next === 'string' && next)
        try {
          selected = await readSelectable(follower, next, {
            ...draft,
            values: scratch,
          });
        } catch {
          selected = null;
        }
      scratch[follower.fieldId] = selected?.recordId ?? null;
      planned.push({
        fieldId: follower.fieldId,
        value: selected?.recordId ?? null,
        reference: true,
      });
      await planFollowers(
        draft,
        follower.fieldId,
        selected,
        scratch,
        planned,
        keep,
      );
    }
  };
  const applyDerived = async (
    draft: DraftRow,
    referenceFieldId: string,
    record: SemanticRecordDto | null,
    keep: ReadonlySet<string> = new Set(),
    /**
     * What the reference held before this selection, when the caller knows:
     * a header reference lines read themselves (a customer's price lists)
     * moves them, as its followers do.
     */
    previous?: ImmutableJsonValue,
  ): Promise<void> => {
    const selection = draft.values[referenceFieldId];
    const planned: FollowerValue[] = [];
    await planFollowers(
      draft,
      referenceFieldId,
      record,
      { ...draft.values },
      planned,
      keep,
    );
    if (draft.values[referenceFieldId] !== selection) return;
    const before =
      draft.id === buffer.header.id
        ? {
            ...draft.values,
            ...(previous !== undefined ? { [referenceFieldId]: previous } : {}),
          }
        : null;
    for (const value of planned) {
      draft.enteredValues?.delete(value.fieldId);
      draft.values[value.fieldId] = value.value;
      if (!value.reference) continue;
      const key = referenceKey(draft.id, value.fieldId);
      buffer.lookups.delete(key);
      nextGeneration(key);
    }
    // A header default can move a value the lines read (the currency).
    if (before)
      await followHeader(
        new Set([
          ...planned
            .filter((value) => (before[value.fieldId] ?? null) !== value.value)
            .map((value) => value.fieldId),
          ...((before[referenceFieldId] ?? null) !== (selection ?? null)
            ? [referenceFieldId]
            : []),
        ]),
        before,
      );
  };
  /** The header fields a line field's value is chosen by or copied from. */
  const lineDependsOn = (
    field: SurfaceDocumentEditor['lineFields'][number],
  ): string[] => [
    ...(field.presentation?.kind === 'derived' &&
    field.presentation.sourceByHeader
      ? [field.presentation.sourceByHeader.headerFieldId]
      : []),
    ...(field.defaultFrom?.sourceByHeader
      ? [field.defaultFrom.sourceByHeader.headerFieldId]
      : []),
    ...(field.defaultFrom?.headerFieldId
      ? [field.defaultFrom.headerFieldId]
      : []),
    // A ranked table follows the header party and the values it matches.
    ...(tiersOf(field)
      ? [
          ...dated.flatMap((r) =>
            r.rows.quantityFieldId === tiersOf(field)!.rows.quantityFieldId
              ? [r.selectionPolicy!.headerDateFieldId]
              : [],
          ),
          tiersOf(field)!.tables.assignment.headerFieldId,
          ...tiersOf(field)!.tables.match.flatMap((match) =>
            'headerFieldId' in match ? [match.headerFieldId] : [],
          ),
        ]
      : []),
  ];
  /** Header values, not pickers, that priced lines read (the currency). */
  const lineSourceIds = new Set([
    ...definition.lineFields
      .flatMap((field) => lineDependsOn(field))
      .filter(
        (fieldId) =>
          !definition.headerFields.find((value) => value.fieldId === fieldId)
            ?.reference,
      ),
    // CUSTOMIZE-6 slice 2: the header currency line amounts are in, so a
    // code changed before saving re-renders the lines' suffix.
    ...headerCurrencyFieldIds(
      surfaceFor(surfaces, definition.lineFormSurfaceId).fields ?? [],
    ),
  ]);
  /**
   * Whether the page shows a line-source value this draft has not seen yet,
   * such as a currency changed but not saved: an in-place answer would price
   * a line in the old one, so the page answers instead.
   */
  const quantitySourceIds = new Set(
    dated.map((rule) => rule.rows.quantityFieldId),
  );
  const lockedHeaderFields = new Set(
    buffer.lines.some((line) => line.record)
      ? dated.flatMap((rule) => [
          rule.selectionPolicy!.headerDateFieldId,
          rule.tables.assignment.headerFieldId,
          rule.sourceByHeader.headerFieldId,
          ...rule.tables.match.flatMap((match) =>
            'headerFieldId' in match ? [match.headerFieldId] : [],
          ),
        ])
      : [],
  );
  const lineSourceMoved = (
    submitted: SurfaceRuntimeSubmission,
    opening?: { row: DraftRow; quantities: ReadonlyMap<string, string> },
  ) => {
    const moved = (draft: DraftRow, ids: ReadonlySet<string>) =>
      [...ids].some((id) => {
        if (opening?.row === draft && opening.quantities.has(id)) return false;
        const value = submitted[inputName(draft, id)];
        if (value === undefined) return false;
        const current = draft.values[id] ?? null;
        if (
          draft === buffer.header &&
          definition.headerFields.some((f) => f.fieldId === id && f.dateOnly) &&
          typeof current === 'string'
        ) {
          const frozen = dated.find(
            (r) => r.selectionPolicy!.headerDateFieldId === id,
          )?.selectionPolicy?.frozenDateFieldId;
          const day =
            frozen && draft.record && current === draft.record.values[id]
              ? draft.record.values[frozen]
              : current;
          return typeof day !== 'string' || value !== day.slice(0, 10);
        }
        return (value || null) !== current;
      });
    return (
      moved(buffer.header, lineSourceIds) ||
      buffer.lines.some((line) => moved(line, quantitySourceIds))
    );
  };
  const triggerOf = (field: SurfaceDocumentEditor['lineFields'][number]) =>
    field.presentation?.kind === 'derived'
      ? field.presentation.referenceFieldId
      : field.defaultFrom?.referenceFieldId;
  /**
   * Whether choosing `record` in this header field would move a header value
   * that a chosen line reads: its followers are planned, not applied.
   */
  const reachesLines = async (
    draft: DraftRow,
    fieldId: string,
    record: SemanticRecordDto | null,
  ): Promise<boolean> => {
    if (draft.id !== buffer.header.id) return false;
    const selection = record?.recordId ?? null;
    const scratch: Values = { ...draft.values, [fieldId]: selection };
    const planned: FollowerValue[] = [];
    await planFollowers(draft, fieldId, record, scratch, planned, new Set());
    // An absent value and a null one are the same emptiness.
    const changed = new Set(
      planned
        .filter(
          (value) => (draft.values[value.fieldId] ?? null) !== value.value,
        )
        .map((value) => value.fieldId),
    );
    if ((draft.values[fieldId] ?? null) !== selection) changed.add(fieldId);
    const dependent = definition.lineFields.filter((field) =>
      lineDependsOn(field).some((id) => changed.has(id)),
    );
    const kinds = inputsOf(definition.lineFormSurfaceId);
    for (const line of buffer.lines) {
      if (line.removed) continue;
      for (const field of dependent) {
        const trigger = triggerOf(field);
        const value = trigger ? line.values[trigger] : null;
        if (typeof value !== 'string' || value === '') continue;
        if (!tiersOf(field)) return true;
        // A ranked table's value (a customer's price list) is read under
        // the header as it is and as it would be: only a value that would
        // move needs the page.
        const source = definition.lineFields.find(
          (candidate) => candidate.fieldId === trigger,
        );
        const chosen = source ? await selectedFor(source, line) : null;
        const automatic = (header: Values) =>
          field.presentation?.kind === 'derived'
            ? derivedFollowerValue(field, line.values, chosen, header)
            : defaultFollowerValue(field, line.values, chosen, header);
        if (
          !sameValue(
            kinds.get(field.fieldId)?.kind ?? 'textFieldType',
            await automatic(draft.values),
            await automatic(scratch),
          )
        )
          return true;
      }
    }
    return false;
  };
  /**
   * Line values a header value chooses or copies -- a price in the order's
   * currency, a tax code from the order's -- follow a change of that header
   * value on every line whose product is chosen. A default the operator
   * changed stays; a derived value always follows.
   */
  const followHeader = async (
    changed: ReadonlySet<string>,
    before: Values,
  ): Promise<void> => {
    const affected = definition.lineFields.filter((field) =>
      lineDependsOn(field).some((id) => changed.has(id)),
    );
    if (!affected.length) return;
    const kinds = inputsOf(definition.lineFormSurfaceId);
    for (const line of buffer.lines) {
      if (line.removed) continue;
      for (const field of affected) {
        const triggerId = triggerOf(field);
        const trigger = definition.lineFields.find(
          (value) => value.fieldId === triggerId,
        );
        const chosen = triggerId ? line.values[triggerId] : null;
        if (!trigger?.reference?.getQueryId || typeof chosen !== 'string')
          continue;
        if (!chosen) continue;
        const record = await selectedFor(trigger, line);
        if (field.presentation?.kind === 'derived') {
          line.values[field.fieldId] = await derivedFollowerValue(
            field,
            line.values,
            record,
            buffer.header.values,
          );
          continue;
        }
        if (manualValue(line, field.fieldId)) continue;
        const previous = await defaultFollowerValue(
          field,
          line.values,
          record,
          before,
        );
        if (
          !sameValue(
            kinds.get(field.fieldId)?.kind ?? 'textFieldType',
            line.values[field.fieldId] ?? null,
            previous,
          )
        )
          continue;
        const next = await defaultFollowerValue(
          field,
          line.values,
          record,
          buffer.header.values,
        );
        if (!field.reference) {
          line.values[field.fieldId] = next;
          continue;
        }
        // A picker that follows the header takes its own followers with it,
        // such as the tax rate frozen from a line's tax code.
        const key = referenceKey(line.id, field.fieldId);
        let selected: SemanticRecordDto | null = null;
        if (typeof next === 'string' && next)
          try {
            selected = await readSelectable(field, next, line);
          } catch {
            selected = null;
          }
        line.values[field.fieldId] = selected?.recordId ?? null;
        buffer.lookups.delete(key);
        nextGeneration(key);
        await applyDerived(line, field.fieldId, selected);
      }
    }
  };
  /**
   * A line value read from a ranked table at the line's quantity -- a price
   * list's quantity break (SALES-EXTRAS) -- follows a change of that
   * quantity while it is not a value the operator changed; a derived value
   * always follows.
   */
  const followQuantities = async (
    prior: ReadonlyMap<string, Values>,
  ): Promise<void> => {
    const affected = definition.lineFields.filter((field) => tiersOf(field));
    if (!affected.length) return;
    const kinds = inputsOf(definition.lineFormSurfaceId);
    for (const line of buffer.lines) {
      const before = prior.get(line.id);
      if (line.removed || !before) continue;
      for (const field of affected) {
        const quantityFieldId = tiersOf(field)!.rows.quantityFieldId;
        if (
          sameValue(
            kinds.get(quantityFieldId)?.kind ?? 'exactDecimalFieldType',
            before[quantityFieldId] ?? null,
            line.values[quantityFieldId] ?? null,
          )
        )
          continue;
        const triggerId = triggerOf(field);
        const trigger = definition.lineFields.find(
          (value) => value.fieldId === triggerId,
        );
        const chosen = triggerId ? line.values[triggerId] : null;
        if (!trigger?.reference?.getQueryId || typeof chosen !== 'string')
          continue;
        if (!chosen) continue;
        const record = await selectedFor(trigger, line);
        if (field.presentation?.kind === 'derived') {
          line.values[field.fieldId] = await derivedFollowerValue(
            field,
            line.values,
            record,
            buffer.header.values,
          );
          continue;
        }
        if (manualValue(line, field.fieldId)) continue;
        const previous = await defaultFollowerValue(
          field,
          {
            ...line.values,
            [quantityFieldId]: before[quantityFieldId] ?? null,
          },
          record,
          buffer.header.values,
        );
        if (
          !sameValue(
            kinds.get(field.fieldId)?.kind ?? 'textFieldType',
            line.values[field.fieldId] ?? null,
            previous,
          )
        )
          continue;
        line.values[field.fieldId] = await defaultFollowerValue(
          field,
          line.values,
          record,
          buffer.header.values,
        );
      }
    }
  };
  const derive = async (
    rowId: string,
    referenceFieldId: string,
    keep: ReadonlySet<string>,
  ) => {
    const { fields } = rowsOf(referenceFieldId);
    const draft = findRow(rowId);
    const source = fields.find((value) => value.fieldId === referenceFieldId);
    if (
      !draft ||
      !directFollowersOf(referenceFieldId).length ||
      !source?.reference?.getQueryId
    )
      return;
    const selected = draft.values[referenceFieldId];
    let record: SemanticRecordDto | null = null;
    if (typeof selected === 'string' && selected)
      try {
        record = await workspaceGet(
          view,
          gateways.queryGateway,
          source.reference.getQueryId,
          scope,
          selected,
          purposeOf(source),
        );
      } catch {
        record = null;
      }
    await applyDerived(draft, referenceFieldId, record, keep);
  };
  /** Every change of a field's selection moves its generation on. */
  const nextGeneration = (key: string) =>
    buffer.generations.set(key, (buffer.generations.get(key) ?? 0) + 1);
  /**
   * A create flow is offered when every step is a bound create in the pinned
   * release, none needs a human confirmation grant, and current policy would
   * let this principal start every step -- asked through the gateway's
   * side-effect-free eligibility preview, never by trying a write. Eligibility
   * is not authority: the operation gateway still decides each step at invoke
   * time against the submitted values, and a refusal is reported without a
   * write. A preview that cannot be answered withholds the offer. Answers are
   * reused only within this request.
   */
  const eligibility = new Map<CreateFlow, Promise<boolean>>();
  const createOffered = (create: CreateFlow): Promise<boolean> => {
    let known = eligibility.get(create);
    if (!known) {
      const operations = create.steps.map((step) =>
        operationById(view, surfaces, step.operationId),
      );
      known = operations.every(
        (operation) =>
          operation?.intent === 'create' &&
          operation.confirmation !== 'humanRequired',
      )
        ? gateways.operationGateway
            .previewEligibility(
              view,
              operations.map((operation) => operation!.operationId),
              operations.some((operation) => operation!.systemInputArgumentKey)
                ? scope
                : null,
            )
            .then(
              (answer) => answer === 'eligible',
              () => false,
            )
        : Promise.resolve(false);
      eligibility.set(create, known);
    }
    return known;
  };
  const referenceFields = [...headerFields, ...lineInputFields].filter(
    (field) => field.reference,
  );
  /**
   * Lookup results read in THIS request. An action's read is reused by the
   * render that follows it; a later request reads again under its own current
   * authority, so a withdrawn read discloses nothing from earlier responses.
   */
  const lookupReads = new Map<string, ReferenceLookup>();
  const apart = (records: readonly SemanticRecordDto[]) =>
    withRecordsApart(view, surfaces, records, (queryId, recordId) =>
      workspaceGet(view, gateways.queryGateway, queryId, scope, recordId),
    );
  const namesOf = (
    field: SurfaceDocumentEditor['headerFields'][number],
    records: readonly SemanticRecordDto[],
  ) =>
    choiceNames(view, surfaces, records, (record) =>
      field
        .reference!.labelFieldIds.map((id) => record.values[id])
        .filter((part) => typeof part === 'string' && part.trim())
        .join(' · '),
    );
  const readLookup = async (
    field: SurfaceDocumentEditor['headerFields'][number],
    key: string,
    draft: DraftRow,
  ): Promise<ReferenceLookup | null> => {
    const known = lookupReads.get(key);
    if (known) return known;
    const state = buffer.lookups.get(key);
    if (!state || !field.reference) return null;
    const records: SemanticRecordDto[] = [];
    let cursor: string | null = null;
    let detailsCursor: string | null = null;
    let detailsContinue = true;
    const details = field.reference.details;
    const detailSurface = details
      ? readCompiledSurfaceManifest(view).surfaces.find(
          (surface) => surface.surfaceId === details.listSurfaceId,
        )
      : undefined;
    // Query continuation and the display limit are separate facts: only this
    // request's authorized read says whether the query continues.
    let queryContinues = false;
    // A scoped picker searches within its sibling's selection, and offers
    // nothing until that sibling selects a record.
    const parent = withinParent(field, draft);
    const joins = await lineNameJoins(
      view,
      surfaces,
      gateways.queryGateway,
      field.reference.queryId,
      scope,
    );
    // PARTNER-CODES-1: what the partner on this row or its record calls one,
    // exactly first; without a partner, what any calls it, each with whose.
    const type = registeredSemanticQueryFromPinnedView(
      view,
      field.reference.queryId,
    )?.sourceEntityId;
    const named = (from: string | null) =>
      workspaceSearch(
        view,
        gateways.queryGateway,
        field.reference!.queryId,
        scope,
        state.term,
        from,
        field.reference!.eligibility,
        parent ?? undefined,
        field.reference!.searchChildren,
        undefined,
        joins,
      );
    // What is called so is looked for meanwhile: a person waits for both.
    const first = field.reference.within && !parent ? null : named(null);
    first?.catch(() => undefined);
    const byCode =
      type && state.term && !(field.reference.within && !parent)
        ? thingsOf(
            (
              await partnerCodesNamed(
                {
                  view,
                  company: scope,
                  queries: gateways.queryGateway,
                  thingType: type,
                  named: namedBy(draft),
                },
                state.term,
                true,
              )
            ).codes,
          )
        : [];
    const said = new Map<string, string>();
    // As the list itself shows them, in one read, with its own restrictions.
    const coded = new Map<string, SemanticRecordDto>();
    for (let at = 0; at < byCode.length; at += 50)
      for (const record of (
        await workspaceSearch(
          view,
          gateways.queryGateway,
          field.reference.queryId,
          scope,
          '',
          null,
          field.reference.eligibility,
          parent ?? undefined,
          undefined,
          undefined,
          joins,
          byCode.slice(at, at + 50).map(({ thing }) => thing.recordId),
        )
      ).records)
        coded.set(record.recordId, record);
    for (const { thing, said: by } of byCode) {
      const record = coded.get(thing.recordId);
      if (!record) continue;
      said.set(record.recordId, by);
      records.push(record);
    }
    for (let page = 0; page < state.pages; page++) {
      if (field.reference.within && !parent) break;
      const result: Awaited<ReturnType<typeof workspaceSearch>> =
        await (page === 0 && first ? first : named(cursor));
      let shown = result.records;
      if (details && detailSurface?.list && detailsContinue) {
        try {
          const extra = await workspaceSearch(
            view,
            gateways.queryGateway,
            detailSurface.dataSourceQueryId,
            scope,
            state.term,
            detailsCursor,
            field.reference.eligibility,
            parent ?? undefined,
            field.reference.searchChildren,
            figuresArgument(detailSurface.list, undefined),
          );
          const byId = new Map(
            extra.records.map((record) => [record.recordId, record]),
          );
          shown = result.records.map((record) => ({
            ...record,
            values: {
              ...record.values,
              ...Object.fromEntries(
                details.values.flatMap(({ fieldId }) => {
                  const value = byId.get(record.recordId)?.values[fieldId];
                  return value === undefined ? [] : [[fieldId, value]];
                }),
              ),
            },
          }));
          detailsCursor = extra.nextCursor;
          detailsContinue = extra.hasMore && detailsCursor !== null;
        } catch {
          // Supplementary availability may be withheld. The original List
          // still decides which records can be selected; missing is never zero.
          detailsContinue = false;
        }
      }
      records.push(...shown.filter(({ recordId }) => !said.has(recordId)));
      cursor = result.nextCursor;
      queryContinues = result.hasMore && cursor !== null;
      if (!queryContinues) {
        state.pages = page + 1;
        break;
      }
    }
    // OTHER-NAMES-1: a record found by another name says by which.
    if (type && state.term)
      for (const [recordId, name] of await foundByName(
        { view, company: scope, queries: gateways.queryGateway },
        type,
        state.term,
        records.map((record) => ({
          recordId: record.recordId,
          texts: Object.values(record.values),
        })),
      ).catch(() => new Map<string, string>()))
        if (!said.has(recordId)) said.set(recordId, `also called ${name}`);
    const lookup = {
      term: state.term,
      records,
      queryContinues,
      displayLimitReached: state.pages >= maximumLookupPages,
      nextCursor: cursor,
      names: namesOf(field, await apart(records)),
      ...(said.size && { said }),
    };
    if (!records.length && state.term)
      (buffer.unknownCodes ??= new Map()).set(key, state.term);
    state.offered = new Set(records.map((record) => record.recordId));
    lookupReads.set(key, lookup);
    return lookup;
  };
  /**
   * The exact read of a record this field may select now: readable through
   * the declared get AND, where the picker declares eligibility, still
   * eligible (for example still an active customer). `null` for either
   * failure; a denied or failed read throws.
   */
  const readSelectable = async (
    field: SurfaceDocumentEditor['headerFields'][number],
    recordId: string,
    draft: DraftRow,
  ): Promise<SemanticRecordDto | null> => {
    const reference = field.reference!;
    if (!reference.getQueryId) return null;
    const record = await workspaceGet(
      view,
      gateways.queryGateway,
      reference.getQueryId,
      scope,
      recordId,
      purposeOf(field),
    );
    if (!record) return null;
    if (
      reference.eligibility &&
      !(await workspaceEligible(
        view,
        gateways.queryGateway,
        reference.eligibility,
        record.recordId,
      ))
    )
      return null;
    // A scoped picker selects only a record tied to its sibling's selection,
    // read now through the same parent-scoped List its search uses.
    const parent = withinParent(field, draft);
    if (
      reference.within &&
      (!parent ||
        !(await workspaceWithin(
          view,
          gateways.queryGateway,
          reference.queryId,
          parent,
          record.recordId,
        )))
    )
      return null;
    return record;
  };
  /** PARTNER-CODES-1: what this row names; the header where the row names no
   * partner of its own. */
  const namedBy = (draft: DraftRow): readonly LinkedRecord[] => {
    const partners = new Set(
      pinnedPartnerCodes(view.projections.surface.payload).map(
        ({ partner }) => partner.entityId,
      ),
    );
    if (!partners.size) return [];
    const of = (row: DraftRow): readonly LinkedRecord[] =>
      (row === buffer.header
        ? // A link is chosen once, and named by the saved record from then on.
          [...definition.headerFields, ...(definition.headerRelations ?? [])]
        : lineInputFields
      ).flatMap(({ fieldId, reference }) => {
        const entityId =
          reference &&
          registeredSemanticQueryFromPinnedView(view, reference.queryId)
            ?.sourceEntityId;
        const recordId =
          row.values[fieldId] ??
          row.record?.relationLabels?.[fieldId]?.recordId;
        return entityId &&
          partners.has(entityId) &&
          typeof recordId === 'string' &&
          recordId
          ? [{ entityId, recordId }]
          : [];
      });
    const own = of(draft);
    return own.length || draft === buffer.header ? own : of(buffer.header);
  };
  /** What was typed before and found nothing may be this partner's code for
   * the one that was chosen now: one yes keeps it. */
  const offerLearning = async (
    draft: DraftRow,
    field: SurfaceDocumentEditor['headerFields'][number],
    record: SemanticRecordDto,
  ): Promise<string> => {
    const key = referenceKey(draft.id, field.fieldId);
    const code = buffer.unknownCodes?.get(key);
    buffer.unknownCodes?.delete(key);
    delete buffer.learns;
    if (!code) return '';
    const offer = await learnOffer(
      { view, company: scope, queries: gateways.queryGateway },
      gateways.operationGateway,
      {
        entityId: record.entityId,
        recordId: record.recordId,
        label: referenceText(field, record).label,
      },
      namedBy(draft),
      code,
    ).catch(() => null);
    if (!offer) return '';
    buffer.learns = offer;
    return `<div role="status" class="draft-note" data-learn-code><p>${h(offer.says)}</p><button form="draft-editor-form" class="secondary-action" name="draftAction" value="${LEARN_CODE}${offer.recordId}" formnovalidate>${h(offer.label)}</button></div>`;
  };
  const learnNow = async (recordId: string) => {
    const offer = buffer.learns;
    if (offer?.recordId !== recordId) {
      buffer.notice = scanNote(
        'That code was not kept: something else was chosen since.',
      );
      return;
    }
    try {
      await learnCode(view, scope, gateways, offer);
      delete buffer.learns;
      buffer.notice = `<div role="status" class="draft-note draft-note--done" data-learned-code><p>${h(offer.done)}</p></div>`;
    } catch (error) {
      buffer.notice = warning(operationMessageRef(error), offer.label);
      statusCode = 422;
    }
  };
  /** A lookup that cannot be read now is dropped, never shown from before. */
  const dropLookup = (key: string) => {
    buffer.lookups.delete(key);
    lookupReads.delete(key);
  };
  const parseReferenceAction = (value: string | undefined) => {
    const match =
      /^(search|more|select|take|clear|create):([0-9a-f-]{36}):(.+)$/u.exec(
        value ?? '',
      );
    if (!match) return null;
    const [, verb, rowId, rest] = match as unknown as [
      string,
      string,
      string,
      string,
    ];
    for (const field of referenceFields) {
      if (rest === field.fieldId)
        return { verb, rowId, field, recordId: null as string | null };
      if (
        (verb === 'select' || verb === 'take') &&
        rest.startsWith(`${field.fieldId}:`)
      )
        return {
          verb,
          rowId,
          field,
          recordId: rest.slice(field.fieldId.length + 1),
        };
    }
    return null;
  };
  /** The create operation's declared inputs for one of the editor's surfaces. */
  /** PARTS-1: what is not there any more on the records of this form. */
  const absentOf = (surfaceId: string) =>
    (
      operationFor(view, surfaceFor(surfaces, surfaceId), 'create')
        .absentInputs ?? []
    ).filter(boxAway);
  const inputsOf = (
    surfaceId: string,
  ): Map<string, CompiledSurfaceInputField> =>
    new Map([
      ...(
        operationFor(view, surfaceFor(surfaces, surfaceId), 'create')
          .inputFields ?? []
      ).map((value) => [value.fieldId, value] as const),
      ...[
        ...(surfaceId === definition.headerFormSurfaceId
          ? headerRelations
          : surfaceId === definition.lineFormSurfaceId
            ? lineRelations
            : new Map()),
      ].map(
        ([fieldId, relation]) =>
          [
            fieldId,
            {
              fieldId,
              kind: 'textFieldType' as const,
              required: relation.required,
            },
          ] as const,
      ),
    ]);
  /**
   * Required values still empty and decimals the contract cannot hold, named
   * the way the editor labels them. Save reports these together, beside each
   * control, before any step commits -- rather than committing the header and
   * then having the provider refuse a line.
   */
  /** LINE-HOST-1: hours the removed lines take out of their record's total,
   * read from each line's own page under this person's rights. */
  const removedLineHours = async (lines: readonly DraftRow[]) => {
    const said: string[] = [];
    for (const [index, line] of lines.entries()) {
      if (!line.removed || !line.record) continue;
      const { entityId } = line.record;
      const page = surfaces.find(
        (one) =>
          one.surfaceRole === 'record' &&
          surfaceSourceEntityId(view, one) === entityId,
      );
      if (!page) continue;
      const read = await getRecord(view, gateways, page, line.id, scope).catch(
        () => null,
      );
      const words = read && lineRemovalWords(view, read);
      if (words)
        said.push(
          `<p data-line-hours-leaving>${h(`Line ${String(index + 1)}: ${words}`)}</p>`,
        );
    }
    return said.join('');
  };
  const problems = () => {
    const found: { label: string; control: string; message: string }[] = [];
    const check = (
      draft: DraftRow,
      fields: SurfaceDocumentEditor['headerFields'],
      surfaceId: string,
      prefix: string,
    ) => {
      const inputs = inputsOf(surfaceId);
      for (const field of fields) {
        if (unseenIn(draft, field.fieldId)) continue;
        const input = inputs.get(field.fieldId);
        const value = draft.values[field.fieldId];
        const label = prefix
          ? `${prefix} ${field.label.toLowerCase()}`
          : field.label;
        const control = controlId(draft.id, field.fieldId);
        if ((value ?? '') === '') {
          if (!input?.required) continue;
          // A derived value follows its reference; the empty reference is named.
          if (
            field.presentation?.kind === 'derived' &&
            (draft.values[field.presentation.referenceFieldId] ?? '') === ''
          )
            continue;
          found.push({
            label,
            control,
            message: field.reference
              ? `Select a ${field.label.toLowerCase()}.`
              : 'Required.',
          });
        } else if (
          input &&
          DECIMAL_KINDS.includes(input.kind) &&
          typeof value === 'string'
        ) {
          const message = decimalProblem(value, input);
          if (message) found.push({ label, control, message });
        }
      }
    };
    check(buffer.header, headerFields, definition.headerFormSurfaceId, '');
    for (const [index, line] of buffer.lines.entries())
      if (!line.removed)
        check(
          line,
          lineFieldsOf(line),
          definition.lineFormSurfaceId,
          `Line ${index + 1}`,
        );
    // LINES-FOLLOW-1: an item can be changed, not taken away.
    if (lineItem)
      for (const [index, line] of buffer.lines.entries())
        if (line.item && !line.removed && !line.values[lineItem.relationId])
          found.push({
            label: `Line ${index + 1} ${lineItem.label.toLowerCase()}`,
            control: controlId(line.id, lineItem.relationId),
            message: 'Choose one. A line that has one keeps one.',
          });
    return found;
  };
  // ------------------------------------------- BILL-IN-1: a paper with lines
  const plain = plainValue;
  /** What is said beside a value, while it stands as the paper left it. */
  const noteOf = (draft: DraftRow, fieldId: string) => {
    const note = draft.marks?.get(fieldId);
    return note && plain(draft.values[fieldId]) === plain(note.value)
      ? note
      : undefined;
  };
  /** One row of the paper into one row of the form. A value that a person put
   * there stays, and the paper's is said beside it. */
  const layRow = async (
    draft: DraftRow,
    fields: SurfaceDocumentEditor['headerFields'],
    read: PaperRow,
    given: GivenRecord,
    marks: readonly PaperMark[],
    workedOut: ReadonlySet<string>,
  ) => {
    const laid = new Map<
      string,
      { had: ImmutableJsonValue; laid: ImmutableJsonValue }
    >();
    const notes = (draft.marks ??= new Map<string, PaperNote>());
    const free = (id: string) => {
      const value = draft.values[id];
      return (
        value === undefined ||
        value === null ||
        value === '' ||
        plain(value) === plain(draft.started?.[id])
      );
    };
    const byId = new Map(
      fields
        .filter(
          ({ fieldId, presentation }) =>
            presentation?.kind !== 'derived' && !unseenIn(draft, fieldId),
        )
        .map((field) => [field.fieldId as string, field]),
    );
    const doubts = (id: string) =>
      marks.filter((one) => one.id === id).map(({ reason }) => reason);
    const from = (one: {
      readonly snippet: string;
      readonly source: FieldProposal['source'];
    }) =>
      `“${one.snippet}” — ${one.source.fileName}${one.source.page ? `, page ${String(one.source.page)}` : ''}${one.source.cell ? `, sheet ${one.source.sheet ?? ''}, cell ${one.source.cell}` : ''}`;
    // What is chosen first moves what follows it; what the paper itself gives
    // is then laid over that.
    const keep = new Set([
      ...Object.keys(given.links ?? {}),
      ...Object.keys(given.values ?? {}),
    ]);
    for (const { relationId, words, ...said } of read.links) {
      const field = byId.get(relationId);
      const found =
        given.links?.[relationId] ??
        (field?.reference ? given.values?.[relationId] : undefined);
      if (!field || typeof found !== 'string') continue;
      if (!free(relationId)) {
        if (draft.values[relationId] !== found)
          notes.set(relationId, {
            value: draft.values[relationId] ?? null,
            kind: 'other',
            says: `File says: ${words}`,
            words: from(said),
          });
        continue;
      }
      const record = field.reference
        ? await readSelectable(field, found, draft).catch(() => null)
        : null;
      if (!record) {
        notes.set(relationId, {
          value: null,
          kind: 'empty',
          says: `File says: ${words}. This form does not offer it here.`,
          words: from(said),
        });
        continue;
      }
      const had = draft.values[relationId] ?? null;
      draft.values[relationId] = found;
      nextGeneration(referenceKey(draft.id, relationId));
      await applyDerived(draft, relationId, record, keep, had);
      laid.set(relationId, { had, laid: found });
      const check = doubts(relationId);
      notes.set(relationId, {
        value: found,
        kind: check.length ? 'check' : 'sure',
        says: check.join(' ') || 'From file',
        words: from(said),
      });
    }
    for (const one of read.fields) {
      const { fieldId, value, shown } = one;
      const field = byId.get(fieldId);
      if (!field || field.reference || workedOut.has(fieldId)) continue;
      if (!free(fieldId) && plain(draft.values[fieldId]) !== plain(value)) {
        notes.set(fieldId, {
          value: draft.values[fieldId] ?? null,
          kind: 'other',
          says: `File says: ${shown}`,
          words: from(one),
        });
        continue;
      }
      if (!choiceAdmits(field, draft, value)) {
        notes.set(fieldId, {
          value: null,
          kind: 'empty',
          says: `File says: ${shown}. This form does not offer it here.`,
          words: from(one),
        });
        continue;
      }
      const had = draft.values[fieldId] ?? null;
      draft.values[fieldId] = value;
      if (dated.some((rule) => rule.fieldId === fieldId))
        (draft.enteredValues ??= new Set()).add(fieldId);
      laid.set(fieldId, { had, laid: value });
      const check = doubts(fieldId);
      notes.set(fieldId, {
        value,
        kind: check.length ? 'check' : one.check ? 'read' : 'sure',
        says: check.join(' ') || (one.check ? 'Check' : 'From file'),
        words: from(one),
      });
    }
    // What stayed empty says why, at its own box.
    for (const { id, reason } of marks)
      if (id !== null && byId.has(id) && !notes.has(id) && free(id))
        notes.set(id, {
          value: draft.values[id] ?? null,
          kind: 'empty',
          says: reason,
        });
    return laid;
  };
  const takePaper = async () => {
    const paper = buffer.paper;
    if (!paper || paper.undo) return;
    const { answer, given, marks, compared } = paper.reading;
    const workedOut = new Set(compared);
    const before = new Map(Object.entries(buffer.header.values));
    const header = await layRow(
      buffer.header,
      headerFields,
      answer,
      given,
      marks.filter(({ line }) => line === null),
      workedOut,
    );
    // Whatever the header moved is taken back with it.
    for (const [id, value] of Object.entries(buffer.header.values))
      if (!header.has(id) && plain(before.get(id)) !== plain(value))
        header.set(id, { had: before.get(id) ?? null, laid: value });
    const rows = answer.lines[0]?.rows ?? [];
    const kept = buffer.lines.filter(
      (line) => !rows.length || !untouched(line),
    );
    const first = kept.length + 1;
    buffer.lines = kept;
    const doubted: number[] = [];
    const lines = new Set<string>();
    for (const [index, read] of rows.entries()) {
      const line = await newRow(definition.lineFields);
      buffer.lines.push(line);
      lines.add(line.id);
      const own = marks.filter((one) => one.line === index + 1);
      await layRow(
        line,
        lineInputFields,
        read,
        given.lines[0]?.rows[index] ?? {},
        own,
        workedOut,
      );
      if (
        own.some(({ id }) => id === null) ||
        [...(line.marks?.values() ?? [])].some(
          ({ kind }) => kind !== 'sure' && kind !== 'read',
        )
      )
        doubted.push(first + index);
    }
    paper.undo = { header, lines };
    // The paper's figures against its lines on the form as it stands: with what
    // a person typed, and what the form filled in.
    const own = (
      fields: SurfaceDocumentEditor['headerFields'],
    ): Record<string, ImmutableJsonValue> =>
      Object.fromEntries(
        fields.flatMap(({ fieldId, presentation }) => {
          const value = buffer.header.values[fieldId];
          return presentation?.kind === 'derived' || plain(value) === ''
            ? []
            : [[fieldId, value!]];
        }),
      );
    const drawn = new Set(headerFields.map(({ fieldId }) => fieldId as string));
    const differs = await paper
      .compare(view, {
        ...given,
        values: {
          ...Object.fromEntries(
            Object.entries(given.values ?? {}).filter(([id]) => !drawn.has(id)),
          ),
          ...own(definition.headerFields),
        },
        links: own(definition.headerRelations ?? []),
      })
      .catch(() => null);
    const count = [...(buffer.header.marks?.values() ?? [])].filter(
      ({ kind }) => ['sure', 'read', 'check'].includes(kind),
    ).length;
    const everything = [buffer.header, ...buffer.lines].flatMap(({ marks }) => [
      ...(marks?.values() ?? []),
    ]);
    // Said only where the paper gave a figure and all of them agree.
    const figures = new Set(compared);
    const compares = [answer, ...rows].some(({ fields }) =>
      fields.some(({ fieldId }) => figures.has(fieldId)),
    );
    const told = [
      `Filled ${String(count)} ${count === 1 ? 'field' : 'fields'} and ${String(rows.length)} ${rows.length === 1 ? 'line' : 'lines'} from ${paper.files.join(', ')}.`,
      ...(doubted.length
        ? [
            `${doubted.length === 1 ? 'Line' : 'Lines'} ${doubted.slice(0, 10).join(', ')}${doubted.length > 10 ? ` and ${String(doubted.length - 10)} more` : ''} ${doubted.length === 1 ? 'needs' : 'need'} a look: what is missing or in doubt stands there.`,
          ]
        : []),
      ...(everything.some(({ kind }) => kind === 'read')
        ? [
            'Numbers with “Check” were read by the assistant: compare them with the file.',
          ]
        : []),
      ...(answer.unread.length
        ? [
            `Not found in the file: ${answer.unread.map(({ label }) => label).join(', ')}.`,
          ]
        : []),
      ...marks.flatMap(({ id, line, reason }) =>
        id === null && line === null ? [reason] : [],
      ),
      ...(compares && differs?.length === 0
        ? ['Its sums are those of these lines.']
        : []),
      'Nothing is saved until you save it yourself.',
    ];
    const at = (line: number | null) =>
      line === null ? null : first + line - 1;
    const sums =
      differs === null
        ? [
            'The figures of the file were not compared with this form yet, because something is missing or cannot stand as it is. Compare its total with the file yourself.',
          ]
        : differs.map((one) => differenceWords({ ...one, line: at(one.line) }));
    paper.said = `<div role="status" class="draft-note${sums.length ? ' draft-note--problem' : ''}" data-paper-in><p>${h(told.join(' '))}</p>${sums.length ? `<ul data-paper-differs>${sums.map((one) => `<li>${h(one)}</li>`).join('')}</ul>` : ''}<button form="draft-editor-form" class="link-action" name="draftAction" value="${UNDO_PAPER}" formnovalidate>Undo fill</button></div>`;
  };
  /** The form as it was before the paper; what somebody typed since stays. */
  const undoPaper = async () => {
    const undo = buffer.paper?.undo;
    if (!undo) return;
    for (const [id, { had, laid }] of undo.header)
      if (plain(buffer.header.values[id]) === plain(laid)) {
        buffer.header.values[id] = had;
        nextGeneration(referenceKey(buffer.header.id, id));
      }
    delete buffer.header.marks;
    buffer.lines = buffer.lines.filter(({ id }) => !undo.lines.has(id));
    if (!buffer.lines.length)
      buffer.lines.push(await newRow(definition.lineFields));
    delete buffer.paper;
    buffer.notice =
      '<div role="status" class="draft-note" data-paper-undone><p>Fill undone. Nothing was saved.</p></div>';
  };
  /** LINK-START-1: puts a suggestion in each link left blank on a new row, once.
   * A line that reads its record waits until that record is there. */
  const suggestLinks = async (): Promise<boolean> => {
    let any = false;
    /** The links of a saved record, which its draft does not hold. */
    const aboveLinks = Object.fromEntries(
      Object.entries(buffer.header.record?.relationLabels ?? {}).flatMap(
        ([id, label]) => (label?.recordId ? [[id, label.recordId]] : []),
      ),
    );
    /** What a line goes by of its record, as it is typed: nothing of it that
     * this person is not shown. */
    const above = Object.fromEntries(
      Object.entries({ ...aboveLinks, ...buffer.header.values }).filter(
        ([id]) => !unseenIn(buffer.header, id),
      ),
    );
    const put = async (
      draft: DraftRow,
      fields: typeof headerFields,
      one: SuggestedStart,
    ) => {
      const { fieldId } = one;
      const field = fields.find((each) => each.fieldId === fieldId);
      if (
        !field ||
        field.presentation?.kind === 'derived' ||
        unseenIn(draft, fieldId) ||
        draft.leftEmpty?.has(fieldId) ||
        draft.suggested?.has(fieldId) ||
        (one.link &&
          !(await readSelectable(field, String(one.value), draft).catch(
            () => null,
          )))
      )
        return;
      draft.values[fieldId] = one.value;
      (draft.suggested ??= new Map()).set(fieldId, proposalNote(one));
      // Emptied after it was seen, it stays empty.
      if (one.told || one.guess !== undefined)
        (draft.remembered ??= new Map()).set(fieldId, one.value);
      any = true;
    };
    /** FIRST-GUESS-1: what is still blank, of every new row in one question. */
    const blank: [DraftRow, typeof headerFields, GuessCase][] = [];
    const guessable = guessedFieldIds(view);
    for (const [draft, fields, surfaceId] of [
      [buffer.header, headerFields, definition.headerFormSurfaceId] as const,
      ...buffer.lines
        .filter((line) => !line.removed)
        .map(
          (line) =>
            [line, lineInputFields, definition.lineFormSurfaceId] as const,
        ),
    ]) {
      if (draft.record || !fields.length) continue;
      const links = new Set(
        (draft === buffer.header
          ? (definition.headerRelations ?? [])
          : lineRelationFields
        ).map(({ fieldId }) => fieldId),
      );
      const typed = (): Omit<GuessCase, 'operationId'> => ({
        relations: Object.fromEntries(
          fields.flatMap(({ fieldId }) => {
            const value = draft.values[fieldId];
            return links.has(fieldId) && typeof value === 'string' && value
              ? [[fieldId, value]]
              : [];
          }),
        ),
        values: { ...draft.values },
        // CHOICE-MEMORY-1: a line goes by the record above as it is typed.
        ...(draft === buffer.header ? {} : { above }),
      });
      const { operationId } = operationFor(
        view,
        surfaceFor(surfaces, surfaceId),
        'create',
      );
      for (const one of await gateways.operationGateway.suggestStarts(
        view,
        operationId,
        typed(),
        scope,
      ))
        await put(draft, fields, one);
      const words = typed();
      const not = [
        ...(draft.leftEmpty ?? []),
        ...(draft.suggested?.keys() ?? []),
      ];
      // Asked again only when something else is typed.
      const from = guessWordsPrint(
        [words.relations, words.values, words.above],
        new Set([
          ...(draft.suggested?.keys() ?? []),
          ...(buffer.header.suggested?.keys() ?? []),
        ]),
      );
      const shows = guessable.filter(
        (id) =>
          fields.some(
            ({ fieldId, presentation }) =>
              fieldId === id && presentation?.kind !== 'derived',
          ) &&
          !draft.values[id] &&
          !not.includes(id) &&
          draft.guessedFrom?.get(id) !== from,
      );
      if (!shows.length) continue;
      draft.guessedFrom ??= new Map();
      for (const id of shows) draft.guessedFrom.set(id, from);
      blank.push([draft, fields, { operationId, ...words, not, shows }]);
    }
    const guesses = blank.length
      ? await gateways.operationGateway.guessStarts(
          view,
          blank.map(([, , asks]) => asks),
          scope,
        )
      : [];
    for (const [at, [draft, fields]] of blank.entries())
      for (const one of guesses[at]!) await put(draft, fields, one);
    return any;
  };
  /** GOING-OUT-1: a date that is far away is said once before it is saved; the
   * same button then goes on. A date that stood there already says nothing. */
  const farDatesToRead = async (): Promise<boolean> => {
    const zone = (await gateways.pressTold?.zoneOf(view, scope)) ?? null;
    const said = [
      [buffer.header, definition.headerFields, definition.headerFormSurfaceId],
      ...buffer.lines.map(
        (line) =>
          [line, definition.lineFields, definition.lineFormSurfaceId] as const,
      ),
    ].flatMap((one) => {
      const [draft, fields, surfaceId] = one as readonly [
        DraftRow,
        SurfaceDocumentEditor['headerFields'],
        string,
      ];
      if (draft.removed) return [];
      const surface = surfaceFor(surfaces, surfaceId);
      const { inputFields } = operationFor(
        view,
        surface,
        draft.record ? 'update' : 'create',
      );
      const far = (values: Readonly<Record<string, unknown>>) =>
        farDatesSaid(
          view,
          readCompiledSurfaceDataBinding(view, surface).query.sourceEntityId,
          datesAmong(
            inputFields,
            values,
            (id) => fields.find((field) => field.fieldId === id)?.label,
          ),
          zone,
        );
      const before = new Set(draft.record ? far(draft.record.values) : []);
      return far(draft.values).filter((sentence) => !before.has(sentence));
    });
    const seen = farDatesRead(said);
    if (!said.length || buffer.farDatesRead === seen) return false;
    buffer.farDatesRead = seen;
    buffer.notice = `<div role="alert" class="draft-note" data-far-date>${said.map((one) => `<p>${h(one)}</p>`).join('')}<p>Nothing was saved yet. Correct the date, or save again to keep it.</p></div>`;
    return true;
  };
  const invalidTarget = () => {
    buffer.notice = warning({ code: 'OPERATION_INPUT_INVALID' });
    statusCode = 422;
  };
  /** Numbers are compared as numbers: a copied price is 12.500000 before the
   * page sends it back as 12.5. */
  const same = (left: Values, right: Values) => {
    const kinds = inputsOf(definition.lineFormSurfaceId);
    return [...new Set([...Object.keys(left), ...Object.keys(right)])].every(
      (id) => {
        const [a, b] = [String(left[id] ?? ''), String(right[id] ?? '')];
        return (
          a === b ||
          (NUMBERS.has(kinds.get(id)?.kind ?? '') &&
            exactDecimal(a) !== null &&
            exactDecimal(b) !== null &&
            compareExact(a, b) === 0)
        );
      },
    );
  };
  /** SCAN-1: says what a scan did, with the way back. */
  const scanNote = (words: string, undo?: string) =>
    `<div role="status" class="draft-note" data-scan-did><p>${h(words)}</p>${undo ? `<button form="draft-editor-form" class="link-action" name="draftAction" value="${h(undo)}" formnovalidate>Undo</button>` : ''}</div>`;
  const takenNote = async (
    draft: DraftRow,
    field: SurfaceDocumentEditor['headerFields'][number],
    record: SemanticRecordDto,
    previous: ImmutableJsonValue,
  ) => {
    const back = typeof previous === 'string' && previous ? previous : null;
    if (back === record.recordId)
      return scanNote(
        `${field.label} is ${referenceText(field, record).label} already.`,
      );
    const was =
      back && (await readSelectable(field, back, draft).catch(() => null));
    return scanNote(
      `${field.label}: ${referenceText(field, record).label}, by a scan.${was ? ` It was ${referenceText(field, was).label}.` : ''}`,
      back
        ? `take:${draft.id}:${field.fieldId}:${back}`
        : `clear:${draft.id}:${field.fieldId}`,
    );
  };
  /** The boxes of a line as the design has them: the page of somebody whose role
   * is not shown one lacks it, and then another number would look like the only
   * one there is. */
  const designedLines = (): SurfaceDocumentEditor['lineFields'] =>
    (
      view.projections.surface.payload as {
        readonly surfaces?: readonly {
          readonly documentEditor?: SurfaceDocumentEditor;
        }[];
      }
    ).surfaces?.find(
      ({ documentEditor: own }) =>
        own?.lineFormSurfaceId === definition.lineFormSurfaceId &&
        own.headerFormSurfaceId === definition.headerFormSurfaceId,
    )?.documentEditor?.lineFields ?? definition.lineFields;
  /** The box of a line that says how many, where the design leaves no doubt. */
  const countedBox = () => {
    const { inputs, compiled } = shape(definition.lineFormSurfaceId);
    return lineCountField(
      (view.projections.operation.payload as { operations?: unknown })
        .operations,
      designedLines()
        .filter(({ presentation }) => presentation?.kind !== 'derived')
        .map(({ fieldId }) => ({
          fieldId,
          number:
            ['exactDecimalFieldType', 'integerFieldType'].includes(
              inputs.get(fieldId)?.kind ?? '',
            ) &&
            [undefined, 'decimal', 'quantity'].includes(
              compiled.get(fieldId)?.logical?.logicalType as undefined,
            ),
          priced: designedLines().some(
            (one) => tiersOf(one)?.rows.quantityFieldId === fieldId,
          ),
        })),
    );
  };
  const countOn = (line: DraftRow) => {
    const box = countedBox();
    const count = box === null ? '' : String(line.values[box] ?? '');
    return exactDecimal(count) ? count : null;
  };
  /** SCAN-1: who lowers how many a line has took one of its units off, and
   * nobody knows which: each may be scanned on it again. */
  const unitsScanned = (line: DraftRow): readonly string[] => {
    const { numbers = [], count = null } = line.scannedUnits ?? {};
    if (!numbers.length || count === null) return numbers;
    const now = countOn(line);
    if (now !== null && compareExact(now, count) >= 0) return numbers;
    line.scannedUnits = { numbers: [], count: now };
    return [];
  };
  /** The box of a line that keeps the number of a batch or unit of what this
   * box names, as an act of the design reads the two; null: it has none. */
  const numberBox = (fieldId: string): string | null => {
    const own = new Set(designedLines().map((one) => one.fieldId as string));
    if (numbered?.item === fieldId) return numbered.number;
    for (const operation of parsePinnedOperationCatalog(
      view.projections.operation.payload,
    )) {
      const roles =
        operation.lifecycle === 'active' && 'documentPosting' in operation
          ? (
              operation.documentPosting as
                | { readonly roles?: Readonly<Record<string, string>> }
                | undefined
            )?.roles
          : undefined;
      if (
        roles?.item === fieldId &&
        roles.trackingNumber &&
        own.has(roles.trackingNumber)
      )
        return roles.trackingNumber;
    }
    return null;
  };
  /**
   * SCAN-1: one more of a record on the open line that has it, else a new line
   * with 1. A line that stands for one unit by its number is never counted to
   * 2, and a unit scanned by its own code is on the document once; a batch is
   * counted on. Nothing is saved: it is the draft, as if the person had typed it.
   */
  const countScanned = async (asked: string) => {
    const at = /^(.+?):([0-9a-f]{8}-[0-9a-f-]{27}(?::.*)?)$/u.exec(asked);
    const fieldId = at?.[1];
    const { recordId, trackingNumber: scannedNumber = null } =
      scannedThing(at?.[2] ?? '') ?? {};
    const field = lineInputFields.find(
      (one) => one.fieldId === fieldId && one.reference?.getQueryId,
    );
    if (!field || !recordId) return invalidTarget();
    const box = countedBox();
    const label = (id: string) =>
      designedLines().find((one) => one.fieldId === id)?.label ?? '';
    if (box && !definition.lineFields.some(({ fieldId }) => fieldId === box)) {
      buffer.notice = scanNote(
        'The box that says how many is not shown to you, so what was scanned was not counted. No line was changed. Add the line by hand, or ask somebody who may see it.',
      );
      return;
    }
    // SCAN-1: the page locks a box that was fixed when its line was saved, and
    // shows none for a value kept from this person; a save leaves both out. So
    // neither is counted on, for each line by itself.
    const { readOnly } = shape(definition.lineFormSurfaceId);
    const closed = (line: DraftRow, fieldId: string) =>
      unseenIn(line, fieldId)
        ? 'hidden'
        : readOnly(fieldId, line.record !== null)
          ? 'fixed'
          : null;
    const open = buffer.lines.filter((line) => !line.removed);
    const place = scannedNumber === null ? null : numberBox(field.fieldId);
    // Only a batch is more than one thing.
    const one =
      scannedNumber !== null &&
      (
        await gateways.stockNumbers?.modes(view as never, scope, [recordId])
      )?.get(recordId) !== 'batch';
    // A line that keeps back what it is of could be the very one.
    if (open.some((line) => unseenIn(line, field.fieldId))) {
      buffer.notice = scanNote(
        `“${field.label}” of a line here is not shown to you, so it cannot be said which line this belongs to. Nothing was counted. Ask somebody who may see it, or add a line by hand.`,
      );
      return;
    }
    const mine = open.filter(
      (line) => linkedTo(line, field.fieldId) === recordId,
    );
    if (
      place &&
      (!definition.lineFields.some(({ fieldId: id }) => id === place) ||
        readOnly(place, false) !== undefined ||
        mine.some((line) => unseenIn(line, place)))
    ) {
      buffer.notice = scanNote(
        'A box of the line that this needs is not open to you, so what was scanned was not counted. No line was changed. Add the line by hand, or ask somebody who may fill it.',
      );
      return;
    }
    const sameNumber = (value: unknown) =>
      typeof value === 'string' &&
      canonicalStockTrackingNumber(value) ===
        canonicalStockTrackingNumber(scannedNumber ?? '');
    /** The numbers a line has: in its box, in its list, or from scans. */
    const numbersOn = (line: DraftRow) => [
      ...(place ? [line.values[place]] : []),
      ...(line.numbers === undefined ? [] : namedNumbers(line.numbers)),
      ...unitsScanned(line),
    ];
    const its = scannedNumber
      ? mine.find((line) => numbersOn(line).some(sameNumber))
      : undefined;
    if (its && (one || its.numbers !== undefined)) {
      buffer.notice = scanNote(
        `${scannedNumber!} is on this list already, on line ${String(buffer.lines.indexOf(its) + 1)}. It was not counted again.`,
      );
      return;
    }
    // Where a line keeps the number, another one is another line. The code of
    // the item itself goes on a line that names no number, if there is one.
    const theirs = place
      ? its
        ? [its]
        : []
      : numbered
        ? mine.filter(
            (line) =>
              line.numbers === undefined && !line.values[numbered.number],
          )
        : [];
    const among = place || theirs.length ? theirs : mine;
    const has =
      among.findLast((line) => box === null || !closed(line, box)) ??
      among.at(-1);
    const fresh = has ? null : await newRow(definition.lineFields);
    // An empty line that waits for its first choice is used before a new one.
    const waiting =
      fresh &&
      buffer.lines.find(
        (line) =>
          !line.removed &&
          !line.record &&
          line.numbers === undefined &&
          !line.enteredValues?.size &&
          same(line.values, fresh.values),
      );
    const line = has ?? waiting ?? fresh!;
    const record = await readSelectable(field, recordId, line).catch(
      () => null,
    );
    if (!record) {
      buffer.notice = scanNote(
        `What was scanned cannot be chosen as “${field.label}” here. No line was changed.`,
      );
      statusCode = 422;
      return;
    }
    const name = [referenceText(field, record).label, scannedNumber]
      .filter(Boolean)
      .join(', ');
    const before = { ...line.values };
    const units = unitsScanned(line);
    const number = () => String(buffer.lines.indexOf(line) + 1);
    if (has) {
      const unit =
        !place &&
        numbered &&
        (line.numbers !== undefined || line.values[numbered.number]);
      const shut = box && !unit ? closed(line, box) : null;
      if (box && shut) {
        buffer.notice = scanNote(
          shut === 'hidden'
            ? `${name} is on line ${number()} already, and “${label(box)}” of that line is not shown to you. It was not counted.`
            : `${name} is on line ${number()} already, and “${label(box)}” cannot be changed there any more. It was not counted. Add a line by hand for one more.`,
        );
        return;
      }
      const more = box && !unit ? oneMore(line.values[box]) : null;
      if (!box || more === null) {
        buffer.notice = scanNote(
          unit
            ? `${name} is on line ${number()} already, by its own number. It was not counted again.`
            : `${name} is on line ${number()} already. ${box ? `“${label(box)}” is no number that can be counted on` : 'This page does not know which box says how many'}: change the line by hand.`,
        );
        return;
      }
      line.values[box] = more;
      await followQuantities(new Map([[line.id, before]]));
    } else {
      if (!waiting && buffer.lines.length >= MOST_LINES) {
        buffer.notice = scanNote(
          `This document has ${String(MOST_LINES)} lines, and takes no more. ${name} was not added.`,
        );
        statusCode = 422;
        return;
      }
      line.values[field.fieldId] = record.recordId;
      const key = referenceKey(line.id, field.fieldId);
      buffer.lookups.delete(key);
      nextGeneration(key);
      if (!waiting) buffer.lines.push(line);
      await applyDerived(line, field.fieldId, record);
      if (place) line.values[place] = scannedNumber;
      if (box && !closed(line, box) && String(line.values[box] ?? '') === '') {
        const priced = { ...line.values };
        line.values[box] = '1';
        await followQuantities(new Map([[line.id, priced]]));
      }
    }
    if (!place && (one || line.scannedUnits))
      line.scannedUnits = {
        numbers: [...units, ...(one ? [scannedNumber!] : [])],
        count: countOn(line),
      };
    buffer.scanned = {
      rowId: line.id,
      added: !has && !waiting,
      before,
      after: { ...line.values },
      ...(one && !place && { unit: scannedNumber! }),
    };
    buffer.notice = scanNote(
      `${name}: line ${number()}${box ? `, ${label(box)} ${String(line.values[box] ?? '')}` : ''}${has ? '' : ', added'}.${scannedNumber && !place ? ` The lines have no box for the number ${scannedNumber}, so it is not saved with them.` : ''}`,
      UNDO_SCAN,
    );
  };
  /** SCAN-1: a box that is locked, or whose value is kept from this person: a
   * scan does not fill it. */
  const takesNothing = (draft: DraftRow, fieldId: string) =>
    unseenIn(draft, fieldId) ||
    shape(
      draft === buffer.header
        ? definition.headerFormSurfaceId
        : definition.lineFormSurfaceId,
    ).readOnly(fieldId, draft.record !== null) !== undefined;
  /** Takes back what the last scan did, unless the line was changed since. */
  const undoScan = () => {
    const did = buffer.scanned;
    delete buffer.scanned;
    const line = did && findRow(did.rowId);
    if (!did || !line || !same(line.values, did.after)) {
      buffer.notice = scanNote(
        'That line was changed after the scan, so it was left as it is. Change it by hand.',
      );
      return;
    }
    if (did.added) buffer.lines = buffer.lines.filter((one) => one !== line);
    else {
      line.values = { ...did.before };
      if (line.scannedUnits)
        line.scannedUnits = {
          numbers: line.scannedUnits.numbers.filter(
            (number) => number !== did.unit,
          ),
          count: countOn(line),
        };
      for (const { fieldId } of lineInputFields)
        if (did.before[fieldId] !== did.after[fieldId])
          nextGeneration(referenceKey(line.id, fieldId));
    }
    buffer.notice = scanNote('The last scan was taken back.');
  };
  /** Search, page, select, clear or open create for one row's reference field. */
  const referenceAction = async (value: string | undefined) => {
    const parsed = parseReferenceAction(value);
    if (!parsed) return false;
    const { verb, rowId, field, recordId } = parsed;
    const draft = findRow(rowId);
    const { rows, fields } = rowsOf(field.fieldId);
    // The row and field must belong together; a header field cannot be aimed at
    // a line, and a removed or foreign row is refused rather than re-targeted.
    if (
      !draft ||
      !rows.includes(draft) ||
      !fields.includes(field) ||
      (draft.record !== null && fixedOnSaved(field.fieldId)) ||
      (verb === 'take' && takesNothing(draft, field.fieldId))
    ) {
      invalidTarget();
      return true;
    }
    const reference = field.reference!;
    const key = referenceKey(rowId, field.fieldId);
    if (verb === 'search' || verb === 'more') {
      if (!claimLookup(key, verb, rowId, field, nextSeq(key))) {
        invalidTarget();
        return true;
      }
      let lookup: ReferenceLookup | null = null;
      try {
        lookup = await readLookup(field, key, draft);
      } catch (error) {
        // A failed search shows no earlier results beside its notice.
        dropLookup(key);
        buffer.notice = referenceWarning(error, field.label);
        statusCode = 422;
      }
      // At the display limit the next useful step is a narrower search, so the
      // search box takes focus; otherwise focus lands on the results.
      buffer.focus =
        lookup?.queryContinues && lookup.displayLimitReached
          ? controlId(rowId, field.fieldId)
          : `${controlId(rowId, field.fieldId)}-results`;
      return true;
    }
    if (verb === 'select' || verb === 'take') {
      // Only a record this field's own search offered, or that a scan named
      // (`take`), re-read through the exact get so the selection is one the
      // principal can currently read and this field may hold.
      if (
        !recordId ||
        (verb === 'select' && !buffer.lookups.get(key)?.offered.has(recordId))
      ) {
        invalidTarget();
        return true;
      }
      try {
        const record = await readSelectable(field, recordId, draft);
        if (!record) {
          buffer.notice = warning(
            { code: 'OPERATION_INPUT_INVALID' },
            field.label,
          );
          statusCode = 422;
          return true;
        }
        const previous = draft.values[field.fieldId] ?? null;
        draft.values[field.fieldId] = record.recordId;
        buffer.lookups.delete(key);
        nextGeneration(key);
        await applyDerived(draft, field.fieldId, record, new Set(), previous);
        buffer.focus = controlId(rowId, field.fieldId);
        const learns = await offerLearning(draft, field, record);
        if (learns) buffer.notice = learns;
      } catch (error) {
        buffer.notice = referenceWarning(error, field.label);
        statusCode = 422;
      }
      return true;
    }
    if (verb === 'clear') {
      const previous = draft.values[field.fieldId] ?? null;
      draft.values[field.fieldId] = null;
      buffer.lookups.delete(key);
      nextGeneration(key);
      await applyDerived(draft, field.fieldId, null, new Set(), previous);
      buffer.focus = controlId(rowId, field.fieldId);
      return true;
    }
    const create = reference.create;
    if (!create || !(await createOffered(create))) {
      invalidTarget();
      return true;
    }
    openCreateTask(draft, field, create);
    return true;
  };
  /**
   * Opens the field's governed create flow. A name typed into the search box
   * carries into the create form's label field, so an operator does not retype
   * what they were looking for; each collected field takes its declared
   * default once. Keys and record ids are minted here and never again.
   */
  const openCreateTask = (
    draft: DraftRow,
    field: SurfaceDocumentEditor['headerFields'][number],
    create: CreateFlow,
  ) => {
    const reference = field.reference!;
    const typed = (
      submission?.[`draftSearch:${draft.id}:${field.fieldId}`] ??
      buffer.lookups.get(referenceKey(draft.id, field.fieldId))?.term ??
      ''
    ).trim();
    const values: Values = {};
    for (const collected of create.fields) {
      const fallback = declaredDefault(collected, now);
      if (fallback !== undefined) values[collected.fieldId] = fallback;
    }
    const labelField = create.fields.find((collected) =>
      reference.labelFieldIds.includes(collected.fieldId),
    );
    // The typed term fills the label field only where that field admits it.
    if (labelField && typed && admitsChoice(labelField, typed))
      values[labelField.fieldId] = typed;
    buffer.create = {
      id: randomUUID(),
      rowId: draft.id,
      fieldId: field.fieldId,
      openedValue: draft.values[field.fieldId] ?? null,
      values,
      steps: create.steps.map((step) => ({
        operationId: step.operationId,
        key: randomUUID(),
        recordId: randomUUID(),
        done: false,
      })),
      attempted: false,
      notice: '',
      errors: new Map(),
      denied: false,
      busy: false,
    };
  };
  /** The next lookup request number for a field whose request carries none. */
  const nextSeq = (key: string) => (buffer.seqs.get(key) ?? 0) + 1;
  /**
   * Records a search or More as the field's newest request and resets what
   * this request will read. The previous offered set stays until this read
   * completes, so an answer to an older request can never be selected from
   * after a newer one was asked. `false` for a More with nothing to continue.
   */
  const claimLookup = (
    key: string,
    verb: string,
    rowId: string,
    field: SurfaceDocumentEditor['headerFields'][number],
    seq: number,
  ) => {
    const previous = buffer.lookups.get(key);
    if (verb === 'more' && !previous) return false;
    buffer.seqs.set(key, seq);
    buffer.lookups.set(
      key,
      verb === 'search'
        ? {
            term: (submission?.[`draftSearch:${rowId}:${field.fieldId}`] ?? '')
              .trim()
              .slice(0, 240),
            pages: 1,
            offered: new Set(),
            seq,
          }
        : {
            term: previous!.term,
            pages: Math.min(previous!.pages + 1, maximumLookupPages),
            offered: previous!.offered,
            seq,
          },
    );
    lookupReads.delete(key);
    return true;
  };
  /**
   * Completes, retries or cancels the open create. Each step reuses the key and
   * record id minted when the flow opened, so a lost response replays instead of
   * creating a second master. Outcomes are reported as they are: a refusal
   * writes nothing further, a partial create is named as partial and not
   * selected, and a record that cannot be read back is not selected either.
   */
  /**
   * Runs the open create. Answering in place, it stops before selecting a
   * created record whose defaults would move a value priced lines read, and
   * says so: the page then answers, finishing this same task (its done steps
   * are not run again), so those lines are re-rendered with it.
   */
  const runCreate = async (inPlace = false): Promise<'page' | void> => {
    const task = buffer.create;
    if (!task || task.id !== submission?.draftCreateTask) {
      invalidTarget();
      return;
    }
    const field = referenceFields.find(
      (value) => value.fieldId === task.fieldId,
    );
    const create = field?.reference?.create;
    const draft = findRow(task.rowId);
    if (!field?.reference || !create || !draft) {
      buffer.create = null;
      invalidTarget();
      return;
    }
    if (submission.draftCreate === 'cancel') {
      const committed = task.steps.some((step) => step.done);
      buffer.notice = committed
        ? `<div role="status" class="draft-note" data-editor-create-kept><p>${h(create.label)}: what was already created is kept and was not selected. Cancelling does not undo it.</p></div>`
        : '';
      buffer.create = null;
      buffer.focus = controlId(task.rowId, task.fieldId);
      return;
    }
    if (submission.draftCreate !== 'submit') {
      invalidTarget();
      return;
    }
    if (!task.attempted) {
      // Every collected value is admitted before the first step runs, so a
      // refused or missing value commits nothing, not even an earlier step.
      // Values freeze only once they are admitted and a step is attempted.
      const inputs = new Map(
        create.steps.flatMap((step) =>
          (
            operationById(view, surfaces, step.operationId)?.inputFields ?? []
          ).map((value) => [value.fieldId, value] as const),
        ),
      );
      task.errors = new Map();
      for (const collected of create.fields) {
        const submitted = submission[`create:${collected.fieldId}`];
        if (submitted !== undefined)
          task.values[collected.fieldId] =
            submitted.trim() === '' ? null : submitted;
        const value = task.values[collected.fieldId] ?? null;
        if (!admitsChoice(collected, typeof value === 'string' ? value : '')) {
          task.errors.set(
            collected.fieldId,
            'Choose one of the offered values.',
          );
          // The refused value is dropped, and the default is not reapplied:
          // the operator chooses again from the offered set.
          task.values[collected.fieldId] = null;
        } else if (value === null && inputs.get(collected.fieldId)?.required)
          task.errors.set(collected.fieldId, 'Required.');
      }
      if (task.errors.size) {
        const problems = create.fields.flatMap((collected) => {
          const message = task.errors.get(collected.fieldId);
          return message
            ? [
                `${collected.label}: ${message.charAt(0).toLowerCase()}${message.slice(1)}`,
              ]
            : [];
        });
        task.notice = `<div role="alert" class="draft-note draft-note--problem" data-editor-create-problems><p>${h(`Nothing was created. ${problems.join(' ')}`)}</p></div>`;
        statusCode = 422;
        return;
      }
    }
    task.attempted = true;
    task.notice = '';
    for (const [index, step] of task.steps.entries()) {
      if (step.done) continue;
      const declared = create.steps[index]!;
      const operation = operationById(view, surfaces, step.operationId);
      if (!operation) {
        task.notice = warning(
          { code: 'OPERATION_INPUT_INVALID' },
          create.label,
        );
        statusCode = 422;
        return;
      }
      const accepted = new Set(
        (operation.inputFields ?? []).map((value) => value.fieldId),
      );
      const values: Values = {};
      for (const collected of create.fields) {
        const value = task.values[collected.fieldId];
        if (
          accepted.has(collected.fieldId) &&
          value !== null &&
          value !== undefined
        )
          values[collected.fieldId] = value;
      }
      for (const fixed of declared.fixed ?? [])
        values[fixed.fieldId] = fixed.value;
      const relations: Values = {};
      for (const bound of declared.relations ?? [])
        relations[bound.relationId] = task.steps[bound.step]!.recordId;
      try {
        const result = await gateways.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: step.operationId,
            input: {
              recordId: step.recordId,
              values,
              ...(operation.systemInputArgumentKey
                ? { [operation.systemInputArgumentKey]: buffer.scope }
                : {}),
              ...(Object.keys(relations).length ? { relations } : {}),
            },
            idempotencyKey: step.key,
            confirmationGrant: null,
          },
          gateways.operationMediation.issueInvocation(view, 'UI'),
        );
        if (result.outcome !== 'succeeded')
          throw new Error('Create step returned non-success');
        step.done = true;
      } catch (error) {
        const done = task.steps.filter((value) => value.done).length;
        const ref = operationMessageRef(error);
        // Current policy refused this step: a retry of the same request cannot
        // succeed, so the flow stops offering one.
        task.denied = ref.code === 'OPERATION_PERMISSION_DENIED';
        task.notice = `${warning(ref, create.label)}${
          done
            ? `<p data-editor-create-partial>${done} of ${task.steps.length} create steps committed. The record is not ready and was not selected.${task.denied ? '' : ' Retry finishes it with the same request.'}</p>`
            : ''
        }`;
        statusCode = 422;
        return;
      }
    }
    const created = task.steps[create.selectStep]!.recordId;
    let record: SemanticRecordDto | null = null;
    try {
      record = await readSelectable(field, created, draft);
    } catch {
      record = null;
    }
    if (
      inPlace &&
      record &&
      (draft.values[task.fieldId] ?? null) === task.openedValue &&
      (await reachesLines(draft, task.fieldId, record))
    )
      return 'page';
    buffer.create = null;
    buffer.focus = controlId(task.rowId, task.fieldId);
    if (!record) {
      buffer.notice = `<div role="status" class="draft-note" data-editor-create-withheld><p>${h(create.label)} was created but cannot be selected with your current access, so it was not selected.</p></div>`;
      return;
    }
    if ((draft.values[task.fieldId] ?? null) !== task.openedValue) {
      buffer.notice = `<div role="status" class="draft-note" data-editor-create-stale><p>${h(create.label)} was created, but this field changed meanwhile, so it was not selected.</p></div>`;
      return;
    }
    draft.values[task.fieldId] = record.recordId;
    buffer.lookups.delete(referenceKey(task.rowId, task.fieldId));
    nextGeneration(referenceKey(task.rowId, task.fieldId));
    await applyDerived(
      draft,
      task.fieldId,
      record,
      new Set(),
      task.openedValue ?? null,
    );
    buffer.notice = `<div role="status" class="draft-note draft-note--done" data-editor-create-selected><p>${h(create.label)} created and selected. It is its own record; saving or discarding this order does not undo it.</p></div>`;
  };
  const workspaceEntry = await requiredRead(buffer, () =>
    resolveWorkspaceEntry(view, surface, url, gateways.queryGateway),
  );
  if (workspaceEntry.outcome === 'redacted') return workspaceEntry.response;
  const entry = workspaceEntry.value;
  if (entry?.invalid) {
    const redacted = redactAcknowledgedReadFailure(buffer);
    if (redacted) return redacted;
    return {
      html: warning({ code: 'WORKSPACE_COMPANY_UNAVAILABLE' }),
      statusCode: 422,
    };
  }
  const authorizePersisted = async () => {
    const authorization = await requiredRead(buffer, async () => {
      if (!buffer.recordId) return;
      current = await getRecord(
        view,
        gateways,
        recordRead,
        buffer.recordId,
        scope,
      );
      await workspaceList(
        view,
        gateways.queryGateway,
        definition.lineQueryId,
        scope,
        {
          relationId: definition.parentRelationId,
          recordId: buffer.recordId,
        },
      );
    });
    return authorization.outcome === 'redacted' ? authorization.response : null;
  };
  const authorization = await authorizePersisted();
  if (authorization) return authorization;
  /**
   * After partial creation the URL owns the committed parent, so retries
   * cannot silently retarget or recreate it. Every form and fragment of this
   * buffer posts to that exact context.
   */
  const formAction = () => {
    const action = new URL(url);
    if (buffer.recordId) action.searchParams.set('record', buffer.recordId);
    const scopeQuery = readCompiledSurfaceDataBinding(view, surface).query
      .legalEntityScope;
    if (scopeQuery && scope !== null)
      action.searchParams.set(scopeQuery.operand.parameterId, scope);
    return action.pathname + action.search;
  };
  const shapes = new Map<
    string,
    {
      compiled: Map<string, CompiledSurfaceField>;
      inputs: Map<string, CompiledSurfaceInputField>;
      readOnly: (
        fieldId: string,
        saved: boolean,
      ) => CompiledSurfaceInputField | undefined;
    }
  >();
  const shape = (surfaceId: string) => {
    let known = shapes.get(surfaceId);
    if (!known) {
      const target = surfaceFor(surfaces, surfaceId);
      const inputs = inputsOf(surfaceId);
      // Read from the bindings directly: a surface without an update (or a
      // create) still renders exactly as before.
      const bound = readCompiledSurfaceDataBinding(view, target).operations;
      const derived = new Map(
        bound
          .filter((value) => value.intent === 'create')
          .flatMap((value) => value.derivedFields ?? [])
          .map((value) => [value.fieldId, value]),
      );
      let createOnly: ReadonlySet<string> | undefined;
      known = {
        compiled: new Map(
          (target.fields ?? []).map((value) => [value.fieldId, value]),
        ),
        inputs,
        readOnly: (fieldId, saved) => {
          if (derived.has(fieldId)) return derived.get(fieldId);
          if (!saved) return undefined;
          createOnly ??= new Set(
            bound
              .filter((value) => value.intent === 'update')
              .flatMap((value) => value.createOnlyFieldIds ?? []),
          );
          return createOnly.has(fieldId) ? inputs.get(fieldId) : undefined;
        },
      };
      shapes.set(surfaceId, known);
    }
    return known;
  };
  // One exact read per selected record per response, however many lines share it.
  const reads = new Map<string, Promise<SemanticRecordDto | null>>();
  const selectedFor = (
    field: SurfaceDocumentEditor['headerFields'][number],
    draft: DraftRow,
  ) => {
    const value = draft.values[field.fieldId];
    const getQueryId = field.reference?.getQueryId;
    if (typeof value !== 'string' || !value || !getQueryId)
      return Promise.resolve(null);
    const key = `${getQueryId}|${value}`;
    let read = reads.get(key);
    if (!read) {
      read = (async () => {
        const joins = await lineNameJoins(
          view,
          surfaces,
          gateways.queryGateway,
          getQueryId,
          scope,
          true,
        );
        const record = await workspaceGet(
          view,
          gateways.queryGateway,
          getQueryId,
          scope,
          value,
          purposeOf(field),
          joins.map(({ relationId }) => relationId),
        );
        return record && joins.length
          ? withLineName(view, record, joins, (queryId, recordId) =>
              workspaceGet(
                view,
                gateways.queryGateway,
                queryId,
                scope,
                recordId,
              ),
            )
          : record;
      })().catch(() => null);
      reads.set(key, read);
    }
    return read;
  };
  /** The declared control context of one field in one row. */
  const valueContext = (
    surfaceId: string,
    draft: DraftRow,
    field: SurfaceDocumentEditor['headerFields'][number],
    index: number,
    locked: boolean,
    accessibleName: string | null,
    focus: string | null,
  ) => {
    const { compiled, inputs, readOnly } = shape(surfaceId);
    // ADR-0094: a derived value is shown read-only; a create-only field is
    // read-only on a saved row. Any other field the create does not offer
    // still refuses.
    const fixed = readOnly(field.fieldId, draft.record !== null);
    const input = inputs.get(field.fieldId) ?? fixed;
    if (!input) throw new Error('Editor field unavailable');
    return {
      row: draft,
      civilDate:
        field.dateOnly &&
        draft.record &&
        draft.values[field.fieldId] === draft.record.values[field.fieldId]
          ? draft.record.values[
              dated.find(
                (rule) =>
                  rule.selectionPolicy!.headerDateFieldId === field.fieldId,
              )?.selectionPolicy?.frozenDateFieldId ?? ''
            ]
          : undefined,
      field,
      compiled: compiled.get(field.fieldId),
      input,
      frozen: locked || fixed !== undefined,
      index,
      accessibleName,
      focus,
      error: buffer.errors.get(controlId(draft.id, field.fieldId)) ?? null,
      proposed:
        !draft.record &&
        Boolean(draft.values[field.fieldId]) &&
        draft.suggested?.has(field.fieldId) === true,
      resolvedInput: dated.some((rule) => rule.fieldId === field.fieldId),
      lineSource:
        draft.id === buffer.header.id
          ? lineSourceIds.has(field.fieldId)
          : quantitySourceIds.has(field.fieldId),
      // A line amount reads the currency its header stores.
      header: draft.id === buffer.header.id ? undefined : buffer.header,
      logicalDateTime: logicalDateTimes.has(field.fieldId),
    };
  };
  const dependentTarget = (
    draft: DraftRow,
    field: SurfaceDocumentEditor['lineFields'][number],
  ) => {
    const id = controlId(draft.id, field.fieldId);
    if (field.reference) return id + '-field';
    // Derived prices render as a bare output. Only editable dated prices
    // wrap their input and override intent in a -value element.
    if (field.presentation?.kind === 'derived') return id;
    return dated.some((rule) => rule.fieldId === field.fieldId)
      ? id + '-value'
      : id;
  };
  /** SCAN-1: the record type a box takes, for a scan. */
  const takesOf = ({
    reference,
  }: SurfaceDocumentEditor['headerFields'][number]) =>
    reference?.getQueryId
      ? registeredSemanticQueryFromPinnedView(view, reference.getQueryId)
          ?.sourceEntityId
      : undefined;
  const referenceContext = async (
    base: ReturnType<typeof valueContext>,
    draft: DraftRow,
    field: SurfaceDocumentEditor['headerFields'][number],
    lookup: ReferenceLookup | null,
  ) => {
    const key = referenceKey(draft.id, field.fieldId);
    const selected = await selectedFor(field, draft);
    return {
      ...base,
      selected,
      ...(selected && { selectedNames: namesOf(field, [selected]) }),
      lookup,
      createOffered:
        !!field.reference!.create &&
        (await createOffered(field.reference!.create)),
      noun: field.label,
      beside: besideOffer(view, takesOf(field), field.fieldId),
      takes: takesOf(field),
      generation: buffer.generations.get(key) ?? 0,
      seq: buffer.seqs.get(key) ?? 0,
      // A follower that is itself a picker is replaced whole, like its field.
      dependents: dependentsOf(field.fieldId).map((dependent) =>
        dependentTarget(draft, dependent),
      ),
    };
  };
  /** One field of one row as the page renders it, for an in-place answer. */
  const fieldContext = (
    draft: DraftRow,
    field: SurfaceDocumentEditor['headerFields'][number],
  ) =>
    valueContext(
      draft === buffer.header
        ? definition.headerFormSurfaceId
        : definition.lineFormSurfaceId,
      draft,
      field,
      0,
      false,
      draft === buffer.header
        ? null
        : `Line ${buffer.lines.indexOf(draft) + 1} ${field.label.toLowerCase()}`,
      null,
    );
  /**
   * Existing records that match the name a quick create would use, read by this
   * request: the field's declared list without its eligibility (every match,
   * offered here or not) and with it (which of those this field offers). Only
   * before an attempt, never the flow's own minted records, and any failure
   * omits the warning -- nothing read by an earlier request is shown again.
   */
  const possibleDuplicates = async (
    task: CreateTask,
  ): Promise<PossibleDuplicates | null> => {
    if (task.attempted) return null;
    const field = referenceFields.find(
      (value) => value.fieldId === task.fieldId,
    );
    const reference = field?.reference;
    const labelField = reference?.create?.fields.find((collected) =>
      reference.labelFieldIds.includes(collected.fieldId),
    );
    const named = labelField ? task.values[labelField.fieldId] : null;
    const term = typeof named === 'string' ? named.trim() : '';
    if (!field || !reference || term.length < 2) return null;
    try {
      const type = registeredSemanticQueryFromPinnedView(
        view,
        reference.queryId,
      )?.sourceEntityId;
      const [all, offered, same] = await Promise.all([
        workspaceSearch(
          view,
          gateways.queryGateway,
          reference.queryId,
          scope,
          term,
          null,
          undefined,
          undefined,
          reference.searchChildren,
        ),
        reference.eligibility
          ? workspaceSearch(
              view,
              gateways.queryGateway,
              reference.queryId,
              scope,
              term,
              null,
              reference.eligibility,
              undefined,
              reference.searchChildren,
            )
          : null,
        // ROLE-SHARED-2: the check of Merge and of a form beside the search:
        // "ACME Inc" is found for "Acme" too.
        type && gateways.recordMerges?.sameName
          ? gateways.recordMerges.sameName(view as never, {
              entityId: type,
              recordId: task.steps[0]?.recordId ?? '',
              company: scope,
              values: task.values,
            })
          : null,
      ]);
      const minted = new Set(task.steps.map((step) => step.recordId));
      const offeredIds = new Set(
        (offered ?? all).records.map((record) => record.recordId),
      );
      const matches = all.records.filter(
        (record) => !minted.has(record.recordId),
      );
      const known = new Set(matches.map((record) => record.recordId));
      const alike =
        same?.status === 'found'
          ? same.records.filter(
              ({ recordId }) => !known.has(recordId) && !minted.has(recordId),
            )
          : [];
      const unchecked = same?.status === 'notMade';
      if (!matches.length && !alike.length && !unchecked) return null;
      const records = [
        ...alike.map(({ label }) => ({
          label,
          detail: '',
          offered: !reference.eligibility,
        })),
        ...matches.map((record) => ({
          ...referenceText(field, record),
          offered: offeredIds.has(record.recordId),
        })),
      ];
      return {
        term,
        records: records.slice(0, 5),
        more: records.length > 5 || all.hasMore,
        ...(unchecked && { unchecked }),
      };
    } catch {
      return null;
    }
  };
  const createDialog = async (fragment: boolean) => {
    const task = buffer.create!;
    const create = referenceFields.find(
      (value) => value.fieldId === task.fieldId,
    )!.reference!.create!;
    return renderCreatePanel({
      task,
      create,
      session: buffer.id,
      version: buffer.version,
      action: formAction(),
      fieldInputs: new Map(
        create.steps.flatMap((step) =>
          (
            operationById(view, surfaces, step.operationId)?.inputFields ?? []
          ).map((value) => [value.fieldId, value] as const),
        ),
      ),
      compiledFields: new Map(),
      mode: fragment ? 'fragment' : 'page',
      duplicates: await possibleDuplicates(task),
    });
  };
  /**
   * The in-place answer (ADR-0036 behaviour 7). Each part names the one element
   * it replaces: this field's lookup region, this field, a declared dependent
   * in the same row, or the create slot. Nothing else in the document -- in
   * particular no neighbouring input the user is typing -- is touched. It never
   * captures the whole form and never advances the page's draft version; a
   * select is bound instead to the field's own generation and lookup request.
   */
  const fragmentResponse = async (): Promise<EditorResponse | null> => {
    const answer = (
      parts: readonly (readonly [string, string])[],
      notice = '',
      status = 200,
    ): EditorResponse => ({
      html: `${parts
        .map(
          ([target, html]) =>
            `<template data-fragment-target="${h(target)}">${html}</template>`,
        )
        .join(
          '',
        )}${notice ? `<template data-fragment-live>${notice}</template>` : ''}`,
      statusCode: status,
      fragment: true,
    });
    const note = (text: string) =>
      `<p class="draft-note draft-note--problem">${h(text)}</p>`;
    if (!submission) return null;
    if (buffer.busy || buffer.pending || buffer.withheld !== 'none')
      return answer(
        [],
        note('The order is being saved. Try again in a moment.'),
        409,
      );
    const field = (draft: DraftRow, fieldId: string) =>
      rowsOf(fieldId).fields.find((value) => value.fieldId === fieldId)!;
    const fieldParts = async (draft: DraftRow, fieldId: string) => {
      const declared = field(draft, fieldId);
      const base = fieldContext(draft, declared);
      const parts: [string, string][] = [
        [
          `${controlId(draft.id, fieldId)}-field`,
          renderReferenceControl(
            await referenceContext(base, draft, declared, null),
          ),
        ],
      ];
      for (const dependent of dependentsOf(fieldId))
        parts.push(
          dependent.reference
            ? [
                `${controlId(draft.id, dependent.fieldId)}-field`,
                renderReferenceControl(
                  await referenceContext(
                    fieldContext(draft, dependent),
                    draft,
                    dependent,
                    null,
                  ),
                ),
              ]
            : [
                dependentTarget(draft, dependent),
                unseenIn(draft, dependent.fieldId)
                  ? notShown(dependentTarget(draft, dependent), null)
                  : renderValueControl({
                      ...fieldContext(draft, dependent),
                      display: await tableDisplay(dependent, draft),
                    }),
              ],
        );
      return parts;
    };
    const slot = (html: string) =>
      `<div id="editor-create-slot" data-editor-create-slot>${html}</div>`;
    if (submission.draftCreateTask !== undefined) {
      const task = buffer.create;
      if (!task || task.id !== submission.draftCreateTask)
        return answer(
          [['editor-create-slot', slot('')]],
          warning({ code: 'OPERATION_INPUT_INVALID' }, 'Create'),
          422,
        );
      if (task.busy)
        return answer([], note('Still creating. Wait for the result.'), 409);
      // The page shows a line source not yet seen: the page answers instead.
      // A created record whose defaults would re-price chosen lines is found
      // after the create, and the page finishes it; a cancel, a refusal or a
      // create that moves no priced value answers in place.
      if (lineSourceMoved(submission))
        return { html: '', statusCode: 409, fallback: true };
      task.busy = true;
      let outcome: 'page' | void;
      try {
        outcome = await runCreate(true);
      } finally {
        task.busy = false;
      }
      if (outcome === 'page')
        return { html: '', statusCode: 409, fallback: true };
      buffer.touched = performance.now();
      if (buffer.create)
        return answer(
          [['editor-create-slot', slot(await createDialog(true))]],
          '',
          statusCode,
        );
      const notice = buffer.notice;
      buffer.notice = '';
      buffer.focus = null;
      const draft = findRow(task.rowId);
      return answer(
        [
          ['editor-create-slot', slot('')],
          ...(draft ? await fieldParts(draft, task.fieldId) : []),
        ],
        notice,
        statusCode,
      );
    }
    if (buffer.create)
      return answer(
        [],
        note(
          'Finish or cancel the new record first. The order is kept as it was.',
        ),
        409,
      );
    const parsed = parseReferenceAction(submission.draftAction);
    if (!parsed) return null;
    const { verb, rowId, recordId } = parsed;
    const draft = findRow(rowId);
    const { rows, fields } = rowsOf(parsed.field.fieldId);
    if (
      !draft ||
      !rows.includes(draft) ||
      !fields.includes(parsed.field) ||
      // A link of a saved line is shown, never offered, to a scan neither.
      (parsed.verb === 'take' &&
        ((draft.record !== null && fixedOnSaved(parsed.field.fieldId)) ||
          takesNothing(draft, parsed.field.fieldId)))
    )
      return answer([], warning({ code: 'OPERATION_INPUT_INVALID' }), 422);
    const declared = parsed.field;
    const key = referenceKey(rowId, declared.fieldId);
    const id = controlId(rowId, declared.fieldId);
    buffer.touched = performance.now();
    if (verb === 'search' || verb === 'more') {
      const seq = Number(submission.draftLookupSeq ?? '');
      if (!Number.isSafeInteger(seq) || seq < 1)
        return answer([], warning({ code: 'OPERATION_INPUT_INVALID' }), 422);
      // An older request is answered with nothing: the newer one owns the field.
      if (seq <= (buffer.seqs.get(key) ?? 0)) return answer([], '', 409);
      if (!claimLookup(key, verb, rowId, declared, seq))
        return answer([], warning({ code: 'OPERATION_INPUT_INVALID' }), 422);
      let lookup: ReferenceLookup | null = null;
      let failure = '';
      try {
        lookup = await readLookup(declared, key, draft);
      } catch (error) {
        // A failed read drops the lookup; nothing read before is shown again.
        if (buffer.seqs.get(key) === seq) dropLookup(key);
        failure = referenceWarning(error, declared.label);
      }
      if (buffer.seqs.get(key) !== seq) return answer([], '', 409);
      const context = await referenceContext(
        fieldContext(draft, declared),
        draft,
        declared,
        lookup,
      );
      return answer(
        [
          [
            `${id}-lookup`,
            renderReferenceLookup({ ...context, notice: failure }),
          ],
        ],
        '',
        failure ? 422 : 200,
      );
    }
    if (verb === 'select' || verb === 'take' || verb === 'clear') {
      if (lineSourceMoved(submission))
        return { html: '', statusCode: 409, fallback: true };
      const generation = buffer.generations.get(key) ?? 0;
      const resync = async (status: number, message: string) =>
        answer(await fieldParts(draft, declared.fieldId), message, status);
      if (submission.draftFieldGeneration !== String(generation))
        return resync(
          409,
          note('This field changed meanwhile. It shows its current value.'),
        );
      let record: SemanticRecordDto | null = null;
      if (verb !== 'clear') {
        // SCAN-1: a scan names its record itself; no search offered it.
        const scanned = verb === 'take';
        const state = buffer.lookups.get(key);
        // Only a record this field's newest search offered.
        if (
          !recordId ||
          (!scanned &&
            (!state ||
              String(state.seq) !== submission.draftLookupSeq ||
              !state.offered.has(recordId)))
        )
          return resync(409, note('Those results changed. Search again.'));
        const version = buffer.version;
        try {
          record = await readSelectable(declared, recordId, draft);
        } catch (error) {
          if (buffer.lookups.get(key) === state) dropLookup(key);
          return resync(422, referenceWarning(error, declared.label));
        }
        if (!record) {
          // Refused like a failed read: the offered set is not reused.
          if (buffer.lookups.get(key) === state) dropLookup(key);
          return resync(
            422,
            warning({ code: 'OPERATION_INPUT_INVALID' }, declared.label),
          );
        }
        // Nothing may have moved while the record was read: not the field, not
        // its row, not the draft, no create may have opened, and the result
        // chosen must still belong to this field's newest offered set -- a
        // newer search replaces the set, so a selection from the older one is
        // refused rather than accepted after the fact.
        const newest = buffer.lookups.get(key);
        if (
          buffer.busy ||
          buffer.pending !== null ||
          buffer.withheld !== 'none' ||
          buffer.version !== version ||
          buffer.create ||
          findRow(rowId) !== draft ||
          (buffer.generations.get(key) ?? 0) !== generation ||
          (!scanned &&
            (!newest ||
              newest !== state ||
              buffer.seqs.get(key) !== newest.seq ||
              !newest.offered.has(recordId)))
        )
          return resync(
            409,
            note('This field changed meanwhile. It shows its current value.'),
          );
        // A line is read again with the name of its item.
        if (
          !(
            await lineNameJoins(
              view,
              surfaces,
              gateways.queryGateway,
              declared.reference!.queryId,
              scope,
              true,
            )
          ).length
        )
          reads.set(
            `${declared.reference!.getQueryId}|${record.recordId}`,
            Promise.resolve(record),
          );
      }
      // A header choice whose defaults would move a value priced lines
      // read (the currency, the tax code) is answered by the page, which
      // re-renders those lines too; otherwise it lands in place.
      if (await reachesLines(draft, declared.fieldId, record))
        return { html: '', statusCode: 409, fallback: true };
      const previous = draft.values[declared.fieldId] ?? null;
      draft.values[declared.fieldId] = record?.recordId ?? null;
      buffer.lookups.delete(key);
      nextGeneration(key);
      await applyDerived(draft, declared.fieldId, record, new Set(), previous);
      if (verb === 'take')
        return answer(
          await fieldParts(draft, declared.fieldId),
          await takenNote(draft, declared, record!, previous),
        );
      return answer(
        await fieldParts(draft, declared.fieldId),
        record ? await offerLearning(draft, declared, record) : '',
      );
    }
    // verb === 'create'
    const create = declared.reference?.create;
    const generation = buffer.generations.get(key) ?? 0;
    if (submission.draftFieldGeneration !== String(generation))
      return answer(
        await fieldParts(draft, declared.fieldId),
        note('This field changed meanwhile. It shows its current value.'),
        409,
      );
    const version = buffer.version;
    if (!create || !(await createOffered(create)))
      return answer(
        [],
        note('You cannot create this record with your current access.'),
        422,
      );
    // The availability read awaited; another request may have opened a create,
    // started a save, changed the field or removed the row meanwhile. Only an
    // unchanged draft opens this one, so a task (and the keys it owns) is never
    // replaced by a later-finishing request.
    if (buffer.create)
      return answer(
        [],
        note(
          'Finish or cancel the new record first. The order is kept as it was.',
        ),
        409,
      );
    if (
      buffer.busy ||
      buffer.pending !== null ||
      buffer.withheld !== 'none' ||
      buffer.version !== version ||
      findRow(rowId) !== draft ||
      (buffer.generations.get(key) ?? 0) !== generation
    )
      return answer(
        await fieldParts(draft, declared.fieldId),
        note('This field changed meanwhile. It shows its current value.'),
        409,
      );
    // The modal submits its own form. Capture the quantity of the reference
    // being created while the order form still carries the clerk's edits.
    const quantities = new Map<string, string>();
    if (draft !== buffer.header) {
      for (const rule of dated) {
        if (rule.referenceFieldId !== declared.fieldId) continue;
        const id = rule.rows.quantityFieldId;
        const entered = submission[inputName(draft, id)];
        if (entered !== undefined) quantities.set(id, entered);
      }
    }
    if (lineSourceMoved(submission, { row: draft, quantities }))
      return { html: '', statusCode: 409, fallback: true };
    const before = { ...draft.values };
    openCreateTask(draft, declared, create);
    for (const [id, value] of quantities) draft.values[id] = value || null;
    if (quantities.size) await followQuantities(new Map([[draft.id, before]]));
    return answer([['editor-create-slot', slot(await createDialog(true))]]);
  };
  /** LINES-FOLLOW-1: the question for a line left below what is out, or why it
   * cannot go back this way; null for every other refusal. */
  const askPutBack = async (
    step: SaveStep,
    error: unknown,
    typed: Readonly<Record<string, string | undefined>>,
  ): Promise<{ notice: string } | { refused: unknown } | null> => {
    const code = String((error as { code?: unknown } | null)?.code);
    const changed = [
      LINE_PUT_BACK_CHANGED,
      'SEMANTIC_OPERATION_CONFIRMATION_STALE',
    ].includes(code);
    const before = step.putBack;
    if (code !== 'LINE_STOCK_PARTS_OUT' && !(before && changed)) return null;
    if (before && !changed)
      return {
        notice: linePutBackForm(before.ask, before.places, {
          choice: linePutBackChoice(before.ask, typed),
          why: plainRefusalSentence(error),
        }),
      };
    delete step.putBack;
    let ask: LinePutBackAsk | null;
    try {
      ask = await gateways.operationGateway.previewLinePutBack(
        view,
        step.operation.operationId,
        step.input,
        scope,
      );
    } catch (refused) {
      return { refused };
    }
    if (!ask) return null;
    const namespace = ask.placesQueryId?.split(':')[0];
    const places = ask.placesQueryId
      ? await workspaceList(
          view,
          gateways.queryGateway,
          ask.placesQueryId,
          scope,
        ).catch(() => [])
      : [];
    step.putBack = {
      ask,
      places: places
        .flatMap(({ recordId: id, values }): SetAsidePlace[] => {
          const status = values[`${namespace!}:field.location_status`];
          const name = values[`${namespace!}:field.location_name`];
          return typeof status === 'string' &&
            status !== `${namespace!}:option.location_status_usable` &&
            typeof name === 'string'
            ? [{ id, name }]
            : [];
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
    return {
      notice: linePutBackForm(
        ask,
        step.putBack.places,
        changed
          ? {
              choice: {
                told: ask.told,
                rows: ask.rows.map((row) => ({
                  slipLineId: row.slipLineId,
                  quantity: row.suggested,
                  place: null,
                })),
              },
              why: 'What is out changed since you read it. Nothing was saved. Read it again:',
            }
          : undefined,
      ),
    };
  };
  /** LINES-FOLLOW-1: what a yes to the items chosen here does, by name. */
  const chosenItems = async (steps: readonly SaveStep[]) => {
    const said: string[] = [];
    const field = lineRelationFields.find(
      ({ fieldId }) => fieldId === lineItem?.relationId,
    );
    for (const step of steps) {
      if (!field || step.item === undefined || step.done) continue;
      const found = await readSelectable(field, step.item, step.row).catch(
        () => null,
      );
      const name =
        found &&
        field
          .reference!.labelFieldIds.map((id) => found.values[id])
          .filter((part) => typeof part === 'string' && part.trim())
          .join(' · ');
      said.push(
        `<p data-item-chosen>${h(`${step.label}: ${name || 'the one you chose'}. Where this record holds stock, what is free of it is held for the line at once, and from now on the line can be taken and billed.`)}</p>`,
      );
    }
    return said;
  };
  let statusCode = 200;
  if (mode === 'fragment') return fragmentResponse();
  if (submission) {
    if (buffer.busy)
      return {
        html: warning({ code: 'OPERATION_INPUT_INVALID' }),
        statusCode: 409,
      };
    if (submission.draftVersion !== String(buffer.version)) {
      buffer.notice = warning({ code: 'DRAFT_EDITOR_CONFLICT' });
      statusCode = 409;
    } else {
      buffer.busy = true;
      // A notice describes the action that produced it and is shown once; state
      // that must persist (save progress, withheld outcomes, the open create) is
      // rendered from the buffer itself on every request.
      buffer.notice = '';
      buffer.errors.clear();
      // A refused choice keeps the draft's previous value, so this action may
      // not go on to save a value other than the one the operator submitted.
      let refused = false;
      try {
        if (!buffer.pending && buffer.withheld === 'none' && !buffer.create) {
          const sources = referenceSources(headerFields, definition.lineFields);
          const before = snapshot(buffer, sources);
          const prior = new Map(
            [buffer.header, ...buffer.lines].map((row) => [
              row.id,
              { ...row.values },
            ]),
          );
          const headerInputs = inputsOf(definition.headerFormSurfaceId);
          const lineInputs = inputsOf(definition.lineFormSurfaceId);
          const refusedLabels = [
            ...captureDraftFields(
              buffer.header,
              headerFields,
              headerInputs,
              submission,
            ),
          ];
          for (const line of buffer.lines)
            if (!line.removed)
              refusedLabels.push(
                ...captureDraftFields(
                  line,
                  lineFieldsOf(line),
                  lineInputs,
                  submission,
                ),
              );
          for (const line of buffer.lines)
            for (const rule of dated) {
              const name = inputName(line, rule.fieldId);
              const value = submission[name];
              if (value === undefined) continue;
              if (!value) line.enteredValues?.delete(rule.fieldId);
              else if (
                submission['entered:' + name] === '1' ||
                !sameValue(
                  'exactDecimalFieldType',
                  prior.get(line.id)?.[rule.fieldId],
                  line.values[rule.fieldId],
                )
              )
                (line.enteredValues ??= new Set()).add(rule.fieldId);
            }
          // Such a field was never offered: refused in words, not left out.
          const unseen = [
            [buffer.header, headerFields] as const,
            ...buffer.lines
              .filter((line) => !line.removed)
              .map((line) => [line, lineFieldsOf(line)] as const),
          ].flatMap(([row, fields]) =>
            fields
              .filter(
                ({ fieldId }) =>
                  unseenIn(row, fieldId) &&
                  (submission[inputName(row, fieldId)] ?? '') !== '',
              )
              .map(({ label }) => label),
          );
          if (unseen.length) {
            refused = true;
            buffer.notice = `<div role="alert" class="draft-note draft-note--problem" data-editor-refused><p>${h(
              [...new Set(unseen)].join(', '),
            )}: ${NAME_NOT_SHOWN}, so it cannot be changed here. Nothing was saved.</p></div>`;
            statusCode = 422;
          }
          if (refusedLabels.length) {
            refused = true;
            buffer.notice = `<div role="alert" class="draft-note draft-note--problem" data-editor-refused><p>${h(
              [...new Set(refusedLabels)].join(', '),
            )}: choose one of the offered values.</p></div>`;
            statusCode = 422;
          }
          // A new row has no saved list of hidden fields. Ask again for
          // both kinds of row before comparing any value from an old page.
          const hidden = await gateways.operationGateway.hiddenRecordInputs(
            view,
            [
              definition.headerFormSurfaceId,
              definition.lineFormSurfaceId,
            ].flatMap((id) => absentOf(id).map(absentId)),
            scope,
          );
          const gone = [
            [buffer.header, definition.headerFormSurfaceId] as const,
            ...buffer.lines
              .filter((line) => !line.removed)
              .map((line) => [line, definition.lineFormSurfaceId] as const),
          ].flatMap(([row, formId]) =>
            absentOf(formId).flatMap((one) => {
              const typed = absentValueFromForm(
                one,
                inputName(row, absentId(one)),
                submission,
              );
              if (typed === undefined) return [];
              if (hidden.has(absentId(one)) || unseenIn(row, absentId(one)))
                return ['You cannot change one of these fields here.'];
              const judged = judgeAbsent(
                one,
                typed,
                row.record ? 'edit' : 'new',
              );
              return typeof judged === 'object' && 'refused' in judged
                ? [judged.refused]
                : [];
            }),
          );
          if (gone.length) {
            refused = true;
            buffer.notice = `<div role="alert" class="draft-note draft-note--problem" data-editor-refused><p>${h(
              [...new Set(gone)].join(' '),
            )} Nothing was saved. Load this page again.</p></div>`;
            statusCode = 422;
          }
          // A reference changed by the form itself -- not by select or create
          // -- is accepted only if the principal can read that exact record
          // now. The hidden input is a carrier, never an authority.
          for (const [key, value] of snapshot(buffer, sources)) {
            if (before.get(key) === value) continue;
            const [rowId, fieldId] = key.split('|') as [string, string];
            const draft = findRow(rowId)!;
            const field = rowsOf(fieldId).fields.find(
              (candidate) => candidate.fieldId === fieldId,
            )!;
            const getQueryId = field.reference?.getQueryId;
            if (getQueryId && typeof value === 'string' && value) {
              let readable = false;
              try {
                readable = (await readSelectable(field, value, draft)) !== null;
              } catch {
                readable = false;
              }
              if (!readable) {
                draft.values[fieldId] = before.get(key) ?? null;
                refused = true;
                buffer.notice += `<div role="alert" class="draft-note draft-note--problem" data-editor-reference-refused><p>${h(field.label)}: choose a record from the search results.</p></div>`;
                statusCode = 422;
                continue;
              }
            }
            nextGeneration(key);
            // Fields this submission set itself keep the submitted values;
            // the rest follow the newly chosen record.
            const submitted = new Set(
              Object.keys(draft.values).filter(
                (name) => prior.get(rowId)?.[name] !== draft.values[name],
              ),
            );
            for (const id of draft.enteredValues ?? [])
              if (submission['entered:' + inputName(draft, id)] === '1')
                submitted.add(id);
            await derive(rowId, fieldId, submitted);
          }
          // A header value the operator changed (the currency) moves the
          // line values it chooses.
          const headerBefore = prior.get(buffer.header.id) ?? {};
          await followHeader(
            new Set(
              definition.headerFields
                .map((field) => field.fieldId)
                .filter(
                  (fieldId) =>
                    (headerBefore[fieldId] ?? null) !==
                    (buffer.header.values[fieldId] ?? null),
                ),
            ),
            headerBefore,
          );
          // A line quantity the operator changed moves a price read at it.
          await followQuantities(prior);
        }
        if (
          !buffer.pending &&
          current &&
          buffer.header.record?.revision !== current.revision
        ) {
          buffer.notice = warning({ code: 'DRAFT_EDITOR_CONFLICT' });
          statusCode = 409;
        } else if (buffer.withheld === 'none') {
          if (submission.draftCreateTask !== undefined) {
            await runCreate();
          } else if (buffer.create) {
            // The order is paused while a create is open, so nothing reaching
            // it by another route -- another tab, a replayed form -- may change it.
            buffer.notice =
              '<div role="alert" class="draft-note draft-note--problem" data-editor-paused><p>Finish or cancel the new record first. The order is kept as it was.</p></div>';
            statusCode = 409;
          } else if (!buffer.pending) {
            if (await referenceAction(submission.draftAction)) {
              // A reference action has already captured the whole draft and
              // changed only its own field.
            } else if (
              submission.draftAction === 'add' &&
              buffer.lines.length < MOST_LINES
            ) {
              const added = await newRow(definition.lineFields);
              buffer.lines.push(added);
              const first = definition.lineFields[0];
              if (first) buffer.focus = controlId(added.id, first.fieldId);
            } else if (submission.draftAction?.startsWith(SCANNED)) {
              if (!refused)
                await countScanned(
                  submission.draftAction.slice(SCANNED.length),
                );
            } else if (submission.draftAction === TAKE_PAPER) {
              if (!refused) await takePaper();
            } else if (submission.draftAction === UNDO_PAPER) {
              await undoPaper();
            } else if (submission.draftAction === UNDO_SCAN) {
              undoScan();
            } else if (submission.draftAction?.startsWith(LEARN_CODE)) {
              await learnNow(submission.draftAction.slice(LEARN_CODE.length));
            } else if (submission.draftAction?.startsWith(LIST_NUMBERS)) {
              const line = findRow(
                submission.draftAction.slice(LIST_NUMBERS.length),
              );
              if (numbered && line && line !== buffer.header)
                await listNumbers(line, submission);
              else invalidTarget();
            } else if (submission.draftAction?.startsWith(TAKE_NUMBERS_OFF)) {
              const line = findRow(
                submission.draftAction.slice(TAKE_NUMBERS_OFF.length),
              );
              if (line) delete line.numbers;
            } else if (submission.draftAction?.startsWith('remove:')) {
              const line = buffer.lines.find(
                (value) => value.id === submission.draftAction!.slice(7),
              );
              if (line?.record) line.removed = true;
              else if (line)
                buffer.lines = buffer.lines.filter((value) => value !== line);
            } else if (
              ['save', 'saveThen'].includes(submission.draftAction ?? '') &&
              !refused
            ) {
              if (submission.draftAction === 'saveThen' && !buffer.saveThen)
                throw new Error(
                  'This document offers no save-and-place action',
                );
              const found = [
                ...problems(),
                ...(numbered ? await wrongNumbers() : []),
              ];
              const beyond = found.length ? null : await orderedBeyondNeed();
              const extras = beyond?.extras ?? [];
              // The figures of each write and the ones that are shown.
              const keys = JSON.stringify(beyond);
              const asked = buffer.extras;
              buffer.extras = null;
              if (
                extras.length &&
                !(submission.orderExtra === 'yes' && asked?.keys === keys)
              ) {
                // Asked before anything is written; the yes is to exactly
                // these figures, and another figure is asked again.
                buffer.extras = {
                  keys,
                  then:
                    submission.draftAction === 'saveThen' ? 'saveThen' : 'save',
                };
                buffer.notice = `<div role="alert" class="draft-note draft-note--problem" data-order-extra><p>Nothing was saved yet. This orders more than is needed:</p><ul>${extraSentences(
                  extras,
                )
                  .map((sentence) => `<li>${h(sentence)}</li>`)
                  .join(
                    '',
                  )}</ul><p>Lower or remove the line, or press “${ORDER_EXTRA_LABEL}”.</p></div>`;
                statusCode = 422;
              } else if (found.length) {
                for (const problem of found)
                  buffer.errors.set(problem.control, problem.message);
                // An error summary that links to each field (LOOP-1); every
                // entry stays as typed.
                buffer.notice = `<div role="alert" class="draft-note draft-note--problem" data-editor-problems><p>Nothing was saved. Correct ${found.length === 1 ? 'this field' : `these ${found.length} fields`} first: ${h(
                  found.map((value) => value.label).join(', '),
                )}.</p><ul class="draft-problem-links">${found
                  .map(
                    (value) =>
                      `<li><a href="#${h(value.control)}">${h(`${value.label}: ${value.message}`)}</a></li>`,
                  )
                  .join('')}</ul></div>`;
                buffer.focus = found[0]!.control;
                statusCode = 422;
              } else if (await suggestLinks()) {
                // Shown before it is saved: the person saves it, or another.
                buffer.notice = `<div role="alert" class="draft-note" data-suggested-first><p>${h(SUGGESTED_FIRST)}</p></div>`;
                statusCode = 422;
              } else if (await farDatesToRead()) {
                // A question, not a refusal: the page stands as it was typed.
              } else {
                if (listed.size) spreadNumbers();
                if (beyond) gateways.orderedFor?.agree(beyond);
                const pending = plan(view, surfaces, buffer, dated, lineItem);
                const form = surfaces.find(
                  (s) => s.surfaceId === definition.headerFormSurfaceId,
                );
                const header = pending.find(
                  (step) => step.row === buffer.header,
                );
                if (
                  !buffer.header.record &&
                  form?.recordTemplateBinding?.status === 'active' &&
                  header
                ) {
                  if (!gateways.recordTemplates)
                    throw new Error('Template review is unavailable.');
                  const lines = pending.filter((step) => step !== header);
                  if (lines.length)
                    header.input.templateLines = lines.map((step) => ({
                      recordId: step.input.recordId!,
                      values: step.input.values!,
                    }));
                  const selection =
                    await gateways.recordTemplates.prepareCreate(
                      view,
                      form.surfaceId,
                      header.key,
                      header.input,
                    );
                  const assignment = selection.assignment;
                  header.templateReview = assignment
                    ? assignment.content.label +
                      ' · revision ' +
                      assignment.version +
                      ' · ' +
                      assignment.content.members
                        .map((m) => m.caption)
                        .join(', ')
                    : 'No assigned template';
                  buffer.pending = [header];
                } else buffer.pending = pending;
                if (buffer.saveThen)
                  buffer.saveThen.requested =
                    submission.draftAction === 'saveThen';
              }
            }
          }
          // LINES-FOLLOW-1: the person leaves the line as it stands; what is
          // typed stays, and nothing of this step was saved.
          if (buffer.pending && submission.draftAction === 'keepLines') {
            const completed = buffer.pending.filter((step) => step.done);
            reconcileCompletedRemovals(buffer, completed);
            buffer.pending = null;
            buffer.notice = `<p data-put-back-kept>${h(
              completed.length
                ? `Saved already: ${completed.map((step) => step.label).join(', ')}. The rest is as you typed it and not saved.`
                : 'Nothing was put back and nothing was saved. The lines are as you typed them.',
            )}</p>`;
          }
          if (buffer.pending) {
            const removal = buffer.pending.some(
              (step) =>
                step.operation.confirmation === 'humanRequired' && !step.done,
            );
            const review = buffer.pending.find(
              (step) => step.templateReview && !step.done,
            );
            if (review && submission.draftAction !== 'confirm') {
              buffer.notice = '<p>' + h(review.templateReview!) + '</p>';
            } else if (removal && submission.draftAction !== 'confirm') {
              for (const step of buffer.pending)
                if (
                  step.operation.confirmation === 'humanRequired' &&
                  !step.grant
                )
                  step.grant = gateways.operationMediation.issueOrdinaryGrant(
                    view,
                    step.operation.operationId,
                    step.input,
                  );
              const archives = buffer.pending.some(
                (step) => step.operation.intent === 'archive' && !step.done,
              );
              buffer.notice = [
                ...(archives
                  ? [
                      '<p>Review the removed persisted lines below. Confirm removal and save to archive them through their governed lifecycle.</p>',
                      await removedLineHours(buffer.lines),
                    ]
                  : []),
                ...(await chosenItems(buffer.pending)),
              ].join('');
            } else if (
              ['save', 'saveThen', 'confirm', 'retry'].includes(
                submission.draftAction ?? '',
              )
            ) {
              for (const step of buffer.pending) {
                if (step.done) continue;
                try {
                  const result = await gateways.operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId: step.operation.operationId,
                      input: step.input,
                      idempotencyKey: step.key,
                      confirmationGrant: step.grant,
                    },
                    gateways.operationMediation.issueInvocation(
                      view,
                      'UI',
                      // A link is set only in the company of its record.
                      step.item === undefined
                        ? undefined
                        : (scope ?? undefined),
                      undefined,
                      submission.draftAction === 'confirm'
                        ? step.follows
                        : undefined,
                      submission.draftAction === 'confirm' && step.putBack
                        ? linePutBackChoice(step.putBack.ask, submission)
                        : undefined,
                    ),
                  );
                  if (result.outcome !== 'succeeded')
                    throw new Error('Save step returned non-success');
                  step.done = true;
                  acknowledge(buffer, step, result.trust);
                  if (!step.follows)
                    buffer.said.push(
                      ...pressNotes(result.capabilityResult).notes,
                    );
                  if (
                    !result.readBack ||
                    result.readBack.recordId !== step.row.id
                  ) {
                    buffer.withheld = 'operation';
                    buffer.notice = warning({
                      code: 'OPERATION_COMMITTED_READBACK_WITHHELD',
                    });
                    break;
                  }
                  step.row.record = result.readBack;
                  if (step.row !== buffer.header) unitsScanned(step.row);
                  rememberScanned(view, step.row);
                  if (step.item !== undefined) step.row.item = step.item;
                  delete step.row.enteredValues;
                  if (step.row === buffer.header) {
                    buffer.recordId = result.readBack.recordId;
                  }
                } catch (caught) {
                  // LINES-FOLLOW-1: parts of this line are out. Where the
                  // company chose it, the page asks what goes back.
                  const asked = await askPutBack(step, caught, submission);
                  if (asked && 'notice' in asked) {
                    buffer.notice = asked.notice;
                    statusCode = 422;
                    break;
                  }
                  const error: unknown = asked ? asked.refused : caught;
                  // RECORD-FOLLOWS-1: each line that changes a record that
                  // follows it is read and confirmed; what stands before it
                  // in this save is saved, and the page says so.
                  if (error instanceof RecordFollowsReview) {
                    step.follows = error.sentences.length
                      ? error.digest
                      : undefined;
                    const saved = buffer.pending.filter((one) => one.done);
                    buffer.notice = `<div role="alert" class="draft-note" data-follows><p>${h(`${error.changed ? `${FOLLOWS_AGAIN} ` : ''}Not saved yet: ${step.label}. With it:`)}</p><ul>${error.sentences.map((one) => `<li>${h(one)}</li>`).join('')}</ul><p>${h(saved.length ? `Saved already: ${saved.map((one) => one.label).join(', ')}.` : 'Nothing is saved yet.')} Confirm to save this and go on with the rest.</p></div>`;
                    break;
                  }
                  const rule = validationRefusalForOperation(
                    view,
                    step.operation.operationId,
                    error,
                  );
                  // Somebody ordered for the same line since it was asked.
                  const extra =
                    error instanceof Error &&
                    (error as { code?: unknown }).code === 'ORDERED_FOR_EXTRA';
                  // TAKEN-LINE-1: the line's parts are out; said in words.
                  const partsOut =
                    error instanceof Error &&
                    LINE_REFUSALS.has(
                      String((error as { code?: unknown }).code),
                    ) &&
                    plainRefusalSentence(error) !== null;
                  buffer.notice =
                    error instanceof RecordFollowsRefusal
                      ? `<div role="alert" class="draft-note draft-note--problem" data-follows-refused><p>${h(plainRefusalSentence(error)!)}</p></div>`
                      : rule
                        ? `<p role="alert" data-form-validation-refusal>${h(rule.message)}</p>`
                        : extra
                          ? `<div role="alert" class="draft-note draft-note--problem" data-order-extra><p>${h(plainRefusalSentence(error)!)}</p></div>`
                          : partsOut
                            ? `<div role="alert" class="draft-note draft-note--problem" data-parts-out><p>${h(plainRefusalSentence(error)!)}</p></div>`
                            : warning(operationMessageRef(error));
                  if (rule?.fieldAnchors[0])
                    buffer.focus = controlId(step.row.id, rule.fieldAnchors[0]);
                  statusCode = 422;
                  if (
                    rule ||
                    (error instanceof Error &&
                      error.name === 'ModuleRuntimeInterpreterError' &&
                      'code' in error &&
                      [
                        'MODULE_FIELD_VALUE_INVALID',
                        'MODULE_FIELD_VALUE_NOT_ALLOWED',
                        'MODULE_ENUM_VALUE_INVALID',
                        'MODULE_REQUIRED_FIELD_MISSING',
                        'MODULE_RESOLVED_VALUE_UNAVAILABLE',
                        'MODULE_RESOLVED_OVERRIDE_DENIED',
                        'MODULE_RESOLUTION_HEADER_LOCKED',
                        'ORDERED_FOR_EXTRA',
                        ...LINE_REFUSALS,
                        ...dated.flatMap((r) =>
                          Object.values(r.selectionPolicy!.refusals),
                        ),
                      ].includes(String(error.code)))
                  ) {
                    const completed = buffer.pending.filter(
                      (value) => value.done,
                    );
                    buffer.notice += extra
                      ? `<p data-order-extra-saved>${h(
                          partlySavedWords(
                            completed.map((value) => value.label),
                            buffer.pending
                              .filter((value) => !value.done)
                              .map((value) => value.label),
                            buffer.saveThen?.requested
                              ? definition.saveThen!.label
                              : 'Save draft',
                          ),
                        )}</p>`
                      : `<p>${completed.length} save operations committed. Correct the invalid values and save the remaining changes.</p>`;
                    reconcileCompletedRemovals(buffer, completed);
                    buffer.pending = null;
                  }
                  break;
                }
              }
              if (
                buffer.withheld === 'none' &&
                buffer.pending?.every((step) => step.done)
              ) {
                buffer.pending = null;
                buffer.lines = buffer.lines.filter((line) => !line.removed);
                const params = new URLSearchParams({
                  surface: definition.recordSurfaceId,
                  record: buffer.header.id,
                });
                const binding = readCompiledSurfaceDataBinding(
                  view,
                  recordSurface,
                );
                if (binding.query.legalEntityScope && scope !== null)
                  params.set(
                    binding.query.legalEntityScope.operand.parameterId,
                    scope,
                  );
                const location = `/?${params}`;
                if (buffer.saveThen?.requested) {
                  try {
                    const afterSave = buffer.saveThen;
                    if (!afterSave.step) {
                      const saved = await getRecord(
                        view,
                        gateways,
                        recordRead,
                        buffer.header.id,
                        scope,
                      );
                      const declared = definition.saveThen!;
                      const operation = binding.operations.find(
                        (candidate) =>
                          candidate.operationId === declared.operationId &&
                          candidate.intent === 'command',
                      );
                      if (!operation)
                        throw new Error(
                          'The declared follow-up operation is unavailable',
                        );
                      const input: Values = {
                        recordId: saved.recordId,
                        expectedRevision: saved.revision,
                        ...(operation.systemInputArgumentKey
                          ? { [operation.systemInputArgumentKey]: scope }
                          : {}),
                      };
                      if (declared.arguments?.length) {
                        const followUp = parsePinnedOperationCatalog(
                          view.projections.operation.payload,
                        ).find(
                          (candidate) =>
                            candidate.operationId === operation.operationId,
                        );
                        input.arguments = Object.fromEntries(
                          declared.arguments.map((argument) => [
                            followUp?.effect.kind === 'transitionStateEffect'
                              ? argument.fieldId
                              : argument.name,
                            saved.values[argument.fieldId] ?? null,
                          ]),
                        );
                      }
                      afterSave.step = {
                        label: declared.label,
                        operation,
                        input,
                        key: afterSave.key,
                        grant:
                          operation.confirmation === 'humanRequired'
                            ? gateways.operationMediation.issueOrdinaryGrant(
                                view,
                                operation.operationId,
                                input,
                              )
                            : null,
                        row: buffer.header,
                        done: false,
                      };
                    }
                    const step = afterSave.step;
                    const result = await gateways.operationGateway.invoke(
                      view,
                      {
                        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: step.operation.operationId,
                        input: step.input,
                        idempotencyKey: step.key,
                        confirmationGrant: step.grant,
                      },
                      gateways.operationMediation.issueInvocation(view, 'UI'),
                    );
                    if (result.outcome !== 'succeeded')
                      throw new Error(
                        'The follow-up operation did not succeed',
                      );
                    step.done = true;
                    acknowledge(buffer, step, result.trust);
                    buffer.said.push(
                      ...pressNotes(result.capabilityResult).notes,
                    );
                    if (
                      !result.readBack ||
                      result.readBack.recordId !== buffer.header.id ||
                      result.readBack.entityId !==
                        buffer.header.record?.entityId
                    ) {
                      buffer.withheld = 'operation';
                      return committed(buffer.said);
                    }
                    buffer.header.record = result.readBack;
                  } catch (error) {
                    // RECORD-FOLLOWS-1: this press has no place for that yes;
                    // the record's own page has one.
                    const follows = followsRefusalSentence(error);
                    // The draft already committed. Read its current state before
                    // naming the outcome, and retain the saved document for recovery.
                    const latest = await requiredRead(buffer, () =>
                      getRecord(
                        view,
                        gateways,
                        recordRead,
                        buffer.header.id,
                        scope,
                      ),
                    );
                    if (latest.outcome === 'redacted') return latest.response;
                    const draft = editable(definition, latest.value);
                    buffer.completedLocation = location;
                    return {
                      html: '',
                      statusCode: 200,
                      record: latest.value,
                      slots: {
                        titleStatus: '<h1>Document saved</h1>',
                        keyFacts: `<section class="panel" role="status" data-save-then-recovery>${follows ? `<p data-follows-refused>${h(follows)}</p>` : ''}<p>${draft ? 'Draft saved. Placement could not be completed. Open the saved draft to try again.' : 'Your document was saved. Open it to check its current status.'}</p><a class="button" href="${h(location)}">${draft ? 'Open saved draft' : 'Open document'}</a></section>`,
                        sections: '',
                        commandBar: '',
                      },
                    };
                  }
                }
                buffer.completedLocation = location;
                // RECORD-FOLLOWS-1: what is left to do is read before the
                // record is opened, which does not say it again.
                if (buffer.said.length)
                  return {
                    html: '',
                    statusCode: 200,
                    ...(buffer.header.record
                      ? { record: buffer.header.record }
                      : {}),
                    slots: {
                      titleStatus: '<h1>Document saved</h1>',
                      keyFacts: `<section class="panel" role="status" data-save-said>${saidHtml(buffer.said)}<a class="button" href="${h(location)}">Open document</a></section>`,
                      sections: '',
                      commandBar: '',
                    },
                  };
                return {
                  html: '',
                  statusCode: 303,
                  location: buffer.completedLocation,
                };
              }
            }
          }
        }
      } catch (error) {
        buffer.notice = warning(operationMessageRef(error));
        statusCode = 422;
      } finally {
        buffer.busy = false;
        buffer.version++;
        buffer.touched = performance.now();
      }
    }
  }
  // SCAN-1: opened with one more of something on its lines (`countLine`). It is
  // the draft that is counted on, each time from what is saved.
  const counted = submission ? null : url.searchParams.get(COUNT);
  if (counted && buffer.withheld === 'none' && !buffer.pending)
    await countScanned(counted);
  if (buffer.withheld === 'operation') return committed(buffer.said);
  if (buffer.withheld === 'partial') return partialCommitted();
  try {
    const authorization = await authorizePersisted();
    if (authorization) return authorization;
    const action = formAction();
    // While a create is open the order is paused: shown, but not editable, so
    // nothing entered before leaving it can change until the create returns.
    const paused = buffer.create !== null;
    const frozen =
      buffer.pending !== null || buffer.withheld !== 'none' || paused;
    // Paused behind an open create, nothing in the order claims focus: the
    // create's own first field (or first problem) has it.
    const focus = paused ? null : buffer.focus;
    buffer.focus = null;
    /** LINK-START-1: "leave this empty", on a new row, where blank is filled. */
    const noneBox = (
      draft: DraftRow,
      field: { readonly fieldId: string; readonly label: string },
      locked: boolean,
    ) => {
      if (draft.record || !mayLeaveEmpty(view, field.fieldId)) return '';
      const name = `${LEAVE_EMPTY}${draft.id}:${field.fieldId}`;
      const from = draft.values[field.fieldId]
        ? draft.suggested?.get(field.fieldId)
        : undefined;
      return `${from ? ` <strong id="${h(proposalId(controlId(draft.id, field.fieldId)))}" data-suggested>${h(from)}</strong>` : ''}<input type="hidden" form="draft-editor-form" name="${h(name)}:asked" value="yes">${leaveEmptyBox(
        view,
        field.fieldId,
        field.label,
        {
          name,
          checked: draft.leftEmpty?.has(field.fieldId) === true,
          locked,
          form: 'draft-editor-form',
        },
      )}`;
    };
    const paperNote = (draft: DraftRow, fieldId: string) => {
      const note = noteOf(draft, fieldId);
      return note
        ? `<small class="form-fill__mark form-fill__mark--${note.kind === 'sure' || note.kind === 'read' ? note.kind : 'check'}" data-paper-mark="${note.kind}"${note.words ? ` title="${h(note.words)}"` : ''}>${h(note.says)}</small>${note.words ? `<span class="sr-only">${h(note.words)}</span>` : ''}`
        : '';
    };
    const control = async (
      ...asked: Parameters<typeof plainControl>
    ): Promise<string> =>
      (await plainControl(...asked)) + paperNote(asked[1], asked[2].fieldId);
    const plainControl = async (
      surfaceId: string,
      draft: DraftRow,
      field: SurfaceDocumentEditor['headerFields'][number],
      index: number,
      locked: boolean,
      accessibleName: string | null,
    ) => {
      if (unseenIn(draft, field.fieldId))
        return notShown(controlId(draft.id, field.fieldId), accessibleName);
      const base = valueContext(
        surfaceId,
        draft,
        field,
        index,
        locked,
        accessibleName,
        focus,
      );
      if (field.reference?.getQueryId) {
        // Results are shown only as read in this request, under its authority.
        const key = referenceKey(draft.id, field.fieldId);
        let lookup: ReferenceLookup | null = null;
        if (!locked && buffer.lookups.has(key))
          try {
            lookup = await readLookup(field, key, draft);
          } catch (error) {
            dropLookup(key);
            buffer.notice += referenceWarning(error, field.label);
          }
        return renderReferenceControl(
          await referenceContext(base, draft, field, lookup),
        );
      }
      if (field.reference) return legacyReference(draft, field, locked);
      const control = renderValueControl({
        ...base,
        display: await tableDisplay(field, draft),
      });
      // BILL-ACCOUNT-1: asked here, before anybody presses Issue.
      const role = accounts?.roleFieldId && draft.values[accounts.roleFieldId];
      const asked =
        accounts?.fieldId === field.fieldId &&
        accounts.asks &&
        !locked &&
        !String(draft.values[field.fieldId] ?? '').trim()
          ? accountsAsked(
              accounts.offers,
              typeof role === 'string' && role ? role : accounts.roleId,
            )
          : [];
      return asked.length
        ? `${control}<small class="field-error" data-line-account-asked>${h(lineAccountAsked(asked))}</small>`
        : control;
    };
    /**
     * An older release in the lineage may declare a reference without an exact
     * get. It keeps the behaviour it was released with rather than failing, so
     * a rollback still renders; every current declaration uses the picker.
     */
    const legacyReference = async (
      draft: DraftRow,
      field: SurfaceDocumentEditor['headerFields'][number],
      locked: boolean,
    ) => {
      const value = draft.values[field.fieldId];
      const records = await workspaceList(
        view,
        gateways.queryGateway,
        field.reference!.queryId,
        scope,
        undefined,
        [],
        await lineNameJoins(
          view,
          surfaces,
          gateways.queryGateway,
          field.reference!.queryId,
          scope,
        ),
      );
      const names = namesOf(field, await apart(records));
      return `<select form="draft-editor-form" name="${h(inputName(draft, field.fieldId))}"${locked ? ' disabled' : ''}><option value="">Select ${h(field.label.toLowerCase())}</option>${records
        .map((record) => {
          const label = names.get(record.recordId);
          return label
            ? `<option value="${h(record.recordId)}"${value === record.recordId ? ' selected' : ''}>${h(label)}</option>`
            : '';
        })
        .join('')}</select>`;
    };
    const required = (surfaceId: string, fieldId: string) =>
      shape(surfaceId).inputs.get(fieldId)?.required ? ' *' : '';
    // STAR-1: what the save of this header and of these lines asks besides.
    const asking = (surfaceId: string) =>
      readCompiledSurfaceDataBinding(view, surfaceFor(surfaces, surfaceId))
        .operations;
    const [headerAsking, lineAsking] = [
      asking(definition.headerFormSurfaceId),
      asking(definition.lineFormSurfaceId),
    ];
    await loadFormAsks(view, gateways, [...headerAsking, ...lineAsking], scope);
    const marksIn = (
      draft: DraftRow,
      field: SurfaceDocumentEditor['headerFields'][number],
    ) => {
      const header = draft === buffer.header;
      return draftMarks(
        view,
        header ? headerAsking : lineAsking,
        draft,
        header ? headerFields : lineInputFields,
        field,
        (id) => inputName(draft, id),
        !header,
      );
    };
    const layout = recordRead.layouts?.find(
      (l) => l.body.mode === (buffer.header.record ? 'edit' : 'create'),
    )?.body;
    const labels = new Map(
      layout?.sections.flatMap((s) =>
        s.fields.map((f) => [f.id, f.label.text] as const),
      ),
    );
    // SCREENS-UPGRADE-1: the record page's own look, on its entry form too.
    const look = pageLook(recordSurface, buffer.header.record);
    const headerParts = await Promise.all(
      headerFields.map(async (boundField, index) => {
        const labelOverride = labels.get(boundField.fieldId);
        const field = labelOverride
          ? { ...boundField, label: labelOverride }
          : boundField;
        const plain = await control(
          definition.headerFormSurfaceId,
          buffer.header,
          field,
          index,
          frozen || lockedHeaderFields.has(field.fieldId),
          null,
        );
        const off = look?.greyedOut(field.fieldId);
        const tone = look?.tone('field', field.fieldId);
        const html =
          off === undefined
            ? plain
            : `<span class="field-off" inert>${plain}</span><p class="form-field__hint" data-field-off>Greyed out: ${h(off)}</p>`;
        const asks = marksIn(buffer.header, field);
        const why = asks.why(ruleNote(view, field.fieldId));
        const marks = (look?.fieldMarks(field.fieldId) ?? '') + asks.holder;
        const label = `${h(field.label)}${
          field.presentation?.kind !== 'derived' &&
          !field.dateOnly &&
          !logicalDateTimes.has(field.fieldId) &&
          shape(definition.headerFormSurfaceId).inputs.get(field.fieldId)
            ?.temporal?.timezoneSemantics === 'utcInstant'
            ? ' (UTC)'
            : ''
        }${required(definition.headerFormSurfaceId, field.fieldId) || asks.mark}${tone ? tonePill(tone) : ''}`;
        const wide =
          field.presentation?.kind === 'multiline' ? ' form-field--wide' : '';
        return field.reference || unseenIn(buffer.header, field.fieldId)
          ? `<div class="form-field form-field--reference${wide}"${marks} role="group" aria-labelledby="${h(controlId(buffer.header.id, field.fieldId))}-label"><span class="form-field__label" id="${h(controlId(buffer.header.id, field.fieldId))}-label">${label}</span>${html}${why}</div>`
          : // The label names only its control; a problem shown after the
            // control describes it (aria-describedby) without renaming it.
            `<div class="form-field${wide}"${marks}><label class="form-field__label" for="${h(controlId(buffer.header.id, field.fieldId))}">${label}</label>${html}${why}</div>`;
      }),
    );
    // The fields the job needs first, then the rest behind "More details",
    // whose summary names them (LOOK-1 round 2; never a required field). It
    // opens itself when one of its fields has a problem to show.
    const first = headerParts
      .filter((_, index) => headerFields[index]!.disclosure !== 'more')
      .join('');
    const moreFields = headerFields.filter(
      (field) => field.disclosure === 'more',
    );
    const more = headerParts
      .filter((_, index) => headerFields[index]!.disclosure === 'more')
      .join('');
    const bound = new Map(
      headerFields.map((f, i) => [String(f.fieldId), headerParts[i]!]),
    );
    const header = layout
      ? layout.sections
          .map((s) => renderLayoutSection(s, (f) => bound.get(f.id), h, 'form'))
          .join('')
      : more
        ? `${first}<details class="draft-more form-field--wide"${more.includes('aria-invalid="true"') ? ' open' : ''}><summary>More details <span class="draft-more__names">${h(moreFields.map((field) => field.label).join(', '))}</span></summary><div class="form-fields draft-header">${more}</div></details>`
        : first;
    /** SCAN-1: which boxes of a line a scan can fill, by what they take. */
    const scanLines = () => {
      const boxes = lineInputFields.flatMap((field) => {
        const takes = takesOf(field);
        return takes
          ? [
              {
                field: field.fieldId,
                takes,
                label: `${definition.linesLabel ?? 'Lines'}: ${field.label}`,
              },
            ]
          : [];
      });
      return boxes.length
        ? ` data-scan-lines="${h(JSON.stringify(boxes))}"`
        : '';
    };
    // One aligned row per line under shared column headings. Each control keeps
    // an accessible name of its own ("Line 2 quantity"), so the headings are a
    // visual aid, never the only label.
    // A line's fields declared `disclosure: 'more'` wait in its own More
    // cell (LOOK-1 round 3); each control keeps its own accessible name.
    // SCREENS-UPGRADE-1: a column the company hid waits there too, so what a
    // person may or must fill is never out of reach.
    const linesOf = recordSurface.composition?.children.find((child) =>
      sameLines(child, definition),
    );
    const lineLook = linesOf
      ? lineTableLook(recordSurface, linesOf.datasetId)
      : null;
    const lineOrder = lineLook
      ? [
          ...lineLook.arrange(lineInputFields, (field) => field.fieldId),
          ...lineInputFields.filter((field) => lineLook.hidden(field.fieldId)),
        ].filter((field, at, all) => all.indexOf(field) === at)
      : lineInputFields;
    const waits = (field: (typeof lineInputFields)[number]) =>
      field.disclosure === 'more' || lineLook?.hidden(field.fieldId) === true;
    const lineMore = lineOrder.some(waits);
    const shownLineFields = lineOrder.filter((field) => !waits(field));
    const lineWidth = (fieldId: string) => lineLook?.marks(fieldId) ?? '';
    const figure = (fieldId: string) =>
      DECIMAL_KINDS.includes(
        shape(definition.lineFormSurfaceId).inputs.get(fieldId)?.kind ?? '',
      )
        ? ' data-cell-kind="number"'
        : '';
    const savedBasis = (line: DraftRow, fieldId: string) => {
      const rule = resolved.find((entry) => entry.fieldId === fieldId);
      const basis = rule && line.record?.values[rule.basisFieldId];
      return typeof basis === 'string'
        ? `<small class="draft-line__fixed" data-saved-basis>Saved basis: ${h(basis)}</small>`
        : '';
    };
    // NUMBERS-MANY-1: offered where the item is followed, or not chosen yet.
    const itemsShown = numbered
      ? [
          ...new Set(
            buffer.lines.flatMap((line) => linkedTo(line, numbered.item) ?? []),
          ),
        ]
      : [];
    const shownModes =
      numbered && !frozen && gateways.stockNumbers && itemsShown.length
        ? await gateways.stockNumbers.modes(view as never, scope, itemsShown)
        : null;
    const severalNumbers = (line: DraftRow, number: number): string => {
      if (!numbered || !gateways.stockNumbers || frozen) return '';
      const control = `${line.id}:numbers`;
      const problem = buffer.errors.get(control);
      const said = problem
        ? `<small class="field-error" id="${h(control)}">${h(problem)}</small>`
        : '';
      if (line.numbers !== undefined)
        return `<div data-numbers-of-line><ul>${line.numbers
          .split('\n')
          .map((one) => `<li>${h(one.replace(/ = 1$/u, ''))}</li>`)
          .join(
            '',
          )}</ul>${said}<button form="draft-editor-form" class="link-action" name="draftAction" value="${h(TAKE_NUMBERS_OFF + line.id)}" formnovalidate aria-label="Take the numbers of line ${number} off">Take the numbers off</button></div>`;
      const item = linkedTo(line, numbered.item);
      const mode = item ? (shownModes?.get(item.toLowerCase()) ?? 'none') : '';
      if (mode === 'none') return said;
      const own = line.values[numbered.number];
      const name = numbersName(line);
      const label = `Line ${String(number)} numbers`;
      const sent = problem ? (submission ?? {}) : {};
      return `<details class="draft-line-more" data-several-numbers${problem ? ' open' : ''}><summary aria-label="${h(`Several numbers for line ${String(number)}`)}">Several numbers</summary><textarea form="draft-editor-form" name="${h(name)}" rows="3" aria-label="${h(label)}" placeholder="${mode === 'batch' ? 'L-17 = 12' : 'One number to a line'}">${h(problem ? (sent[name] ?? '') : typeof own === 'string' ? own : '')}</textarea>${mode === 'batch' ? '' : renderSeries(name, label, ' form="draft-editor-form"', sent)}${said}<button form="draft-editor-form" class="secondary-action" name="draftAction" value="${h(LIST_NUMBERS + line.id)}" formnovalidate aria-label="List the numbers of line ${number}">List the numbers</button></details>`;
    };
    const lineRows = await Promise.all(
      buffer.lines.map(async (line, index) => {
        const number = index + 1;
        if (line.removed)
          return `<tr data-draft-line="${h(line.id)}" class="draft-line draft-line--removed"><td colspan="${shownLineFields.length + (lineMore ? 2 : 1)}">Line ${number} · removed · pending governed archive</td></tr>`;
        const rendered = await Promise.all(
          lineOrder.map(async (field) => ({
            field,
            // A saved line's link is shown, never offered: the update
            // contract carries no relations, so a picker would change nothing.
            html:
              line.record && fixedOnSaved(field.fieldId)
                ? `<span class="draft-line__fixed" aria-label="${h(`Line ${number} ${field.label.toLowerCase()}`)}">${h(line.record.relationLabels?.[field.fieldId]?.label ?? '—')}</span>`
                : field.fieldId === numbered?.number &&
                    line.numbers !== undefined &&
                    !frozen
                  ? severalNumbers(line, number)
                  : (await control(
                      definition.lineFormSurfaceId,
                      line,
                      field,
                      // A control's number stays when its column moves.
                      index * 100 + lineInputFields.indexOf(field),
                      frozen,
                      `Line ${number} ${field.label.toLowerCase()}`,
                    )) +
                    (field.fieldId === numbered?.number
                      ? severalNumbers(line, number)
                      : '') +
                    savedBasis(line, field.fieldId) +
                    noneBox(line, field, frozen),
          })),
        );
        const cells = rendered
          .filter(({ field }) => !waits(field))
          .map(({ field, html }) => {
            const asks = marksIn(line, field);
            return `<td data-label="${h(field.label)}"${figure(field.fieldId)} class="draft-line__cell draft-line__cell--${field.reference ? 'reference' : field.presentation?.kind === 'derived' ? 'derived' : 'value'}"${asks.holder}>${asks.mark}${html}${asks.why(ruleNote(view, field.fieldId))}</td>`;
          });
        const moreFields = rendered.filter(({ field }) => waits(field));
        const moreHtml = moreFields.map(({ html }) => html).join('');
        const more = lineMore
          ? `<td class="draft-line__cell draft-line__cell--more"><details class="draft-line-more"${moreHtml.includes('aria-invalid="true"') ? ' open' : ''}><summary aria-label="${h(`More for line ${String(number)}`)}">More</summary><div class="draft-line-more__fields">${moreFields
              .map(({ field, html }) => {
                const asks = marksIn(line, field);
                return `<div class="draft-line-more__field"${asks.holder}><span aria-hidden="true">${h(field.label)}${asks.mark}</span>${html}${asks.why(ruleNote(view, field.fieldId))}</div>`;
              })
              .join('')}</div></details></td>`
          : '';
        const remove = frozen
          ? ''
          : `<button form="draft-editor-form" class="link-action draft-line__remove" name="draftAction" value="remove:${h(line.id)}" formnovalidate aria-label="Remove line ${number}">×</button>`;
        return `<tr data-draft-line="${h(line.id)}" class="draft-line">${cells.join('')}${more}<td class="draft-line__cell draft-line__cell--remove">${remove}</td></tr>`;
      }),
    );
    const lines = [
      `<table class="draft-lines form-fields"><thead><tr>${shownLineFields
        .map(
          (field) =>
            `<th scope="col"${figure(field.fieldId)}${lineWidth(field.fieldId)} class="draft-lines__heading draft-lines__heading--${field.reference ? 'reference' : field.presentation?.kind === 'derived' ? 'derived' : 'value'}">${h(field.label)}${field.presentation?.kind === 'derived' ? '' : required(definition.lineFormSurfaceId, field.fieldId)}</th>`,
        )
        .join(
          '',
        )}${lineMore ? '<th scope="col" class="draft-lines__heading--more"><span class="sr-only">More</span></th>' : ''}<th scope="col" class="draft-lines__heading--remove"><span class="sr-only">Remove</span></th></tr></thead><tbody>${lineRows.join('')}</tbody></table>`,
    ];
    // A flow opened by a full-page submit renders in the page; one opened in
    // place by the script arrives as a fragment into the empty slot below.
    const createPanel = buffer.create ? await createDialog(false) : '';
    const steps = buffer.pending
      ? `<ol data-save-progress>${buffer.pending.map((step) => `<li>${h(step.label)} · ${step.done ? 'committed' : 'pending'}</li>`).join('')}</ol>`
      : '';
    let saveThenOffered = buffer.saveThen !== null;
    // LINKED-STEP S1 (A6): an after-save move that also does a linked step is
    // not chained onto Save; the page says where it is confirmed instead.
    let linkedFollowUp = '';
    if (saveThenOffered && !buffer.pending) {
      const followUp = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find(
        (operation) =>
          operation.operationId === definition.saveThen!.operationId,
      );
      saveThenOffered =
        followUp?.lifecycle === 'active' &&
        !(
          followUp.effect.kind === 'transitionStateEffect' &&
          followUp.effect.approval
        ) &&
        !requiresIssueReview(view, followUp.operationId);
      if (
        followUp?.lifecycle === 'active' &&
        moveDeclaresLinkedStep(view, followUp.operationId)
      )
        linkedFollowUp = linkedFollowUpDoor(
          definition.saveThen!.label,
          current
            ? surfaceHref(recordSurface, current.recordId, false, {
                view,
                legalEntitySelection: scope ? [scope] : [],
              })
            : null,
          moveLinkedStepWhere(view, followUp.operationId),
        );
      if (saveThenOffered && followUp?.excludedRoleKeys?.length) {
        try {
          saveThenOffered =
            (await gateways.operationGateway.previewTaskEligibility(
              view,
              [followUp.operationId],
              scope,
            )) === 'eligible';
        } catch {
          saveThenOffered = false;
        }
      }
    }
    const commands = buffer.pending
      ? `<button form="draft-editor-form" name="draftAction" value="${buffer.pending.some((step) => (step.grant || step.templateReview || step.follows || step.putBack) && !step.done) ? 'confirm' : 'retry'}">${buffer.pending.some((step) => step.putBack && !step.done) ? 'Put back and save' : buffer.pending.some((step) => step.follows && !step.done) ? 'Confirm and save' : buffer.pending.some((step) => (step.grant || step.templateReview) && !step.done) ? (buffer.pending.some((step) => step.templateReview) ? 'Create from reviewed template' : buffer.pending.some((step) => step.item !== undefined) && !buffer.pending.some((step) => step.operation.intent === 'archive') ? 'Confirm and save' : 'Confirm removal and save') : 'Retry save'}</button>${buffer.pending.some((step) => step.putBack && !step.done) ? '<button form="draft-editor-form" class="secondary-action" name="draftAction" value="keepLines">Do not put anything back</button>' : ''}`
      : saveThenOffered
        ? `<button form="draft-editor-form" class="secondary-action" name="draftAction" value="save">Save draft</button><button form="draft-editor-form" name="draftAction" value="saveThen">${h(definition.saveThen!.label)}</button>`
        : '<button form="draft-editor-form" name="draftAction" value="save">Save draft</button>' +
          linkedFollowUp;
    const orderAnyway =
      buffer.extras && !buffer.pending
        ? `<button form="draft-editor-form" class="secondary-action" name="draftAction" value="extra:${buffer.extras.then}">${ORDER_EXTRA_LABEL}</button>`
        : '';
    // SCREENS-UPGRADE-1: the company's buttons for this form, in its "…" menu.
    const formButtons =
      current && !buffer.pending
        ? await loadRowButtons(
            view,
            recordSurface,
            scope,
            gateways.operationGateway,
            false,
            'form',
          )
        : [];
    const formMenu =
      current && formButtons.length
        ? rowButtonsHtml(
            recordSurface,
            current,
            formButtons.map((button) => ({ ...button, as: 'menu' as const })),
            surfaceHref(recordSurface, current.recordId, false, {
              view,
              legalEntitySelection: scope ? [scope] : [],
            }),
            null,
            'this record',
          )
        : '';
    // BILL-IN-1: offered on a new form alone, where such forms are filled, and
    // not where its owner hid "Fill from file".
    const paperFill =
      linesFillOffered() &&
      !frozen &&
      layout?.fillFromFile !== false &&
      openPaperForm(view, buffer.id)
        ? `${renderFillButton({
            surfaceId: surface.surfaceId,
            operationId: buffer.id,
            mode: 'document',
            recordId: null,
            fieldIds: definition.headerFields.map(({ fieldId }) => fieldId),
          })}<button class="sr-only" name="draftAction" value="${TAKE_PAPER}" tabindex="-1" formnovalidate data-fill-take>Take in the file</button>`
        : '';
    const documentKind = recordSurface.label.replace(/ detail$/i, '');
    return {
      statusCode,
      html: '',
      ...(current ? { record: current } : {}),
      slots: {
        // The Ledger form header (LOOK-1 round 4): the record type as the
        // eyebrow, "New purchase order" in the document face, and the
        // neutral Draft badge beside it.
        titleStatus: `<header class="surface-heading surface-heading--slot"><div><p class="eyebrow">${h(documentKind)}</p><h1>${current ? 'Edit' : 'New'} ${h(documentKind.charAt(0).toLowerCase() + documentKind.slice(1))}</h1></div><span class="status-pill">Draft</span></header>`,
        keyFacts: `${createPanel}<div id="editor-create-slot" data-editor-create-slot></div><section class="panel"><div class="draft-live" id="draft-editor-live" role="status" aria-live="polite" data-editor-live>${buffer.notice}</div>${buffer.pending ? '' : (buffer.paper?.said ?? '')}${
          paused
            ? '<p class="draft-paused" role="status">This order is paused while you create a record. Nothing you entered has changed.</p>'
            : ''
        }${steps}<form id="draft-editor-form" method="post" action="${h(action)}" data-document-editor novalidate>
      <button class="sr-only" name="draftAction" value="refresh" tabindex="-1" data-draft-default>Update draft</button>
      <input type="hidden" name="draftSession" value="${h(buffer.id)}"><input type="hidden" name="draftVersion" value="${buffer.version}">
      ${paperFill}${layout ? `<div class="form-fields draft-header">${header}</div>` : `<fieldset><legend>${h(definition.headerLabel ?? 'Document details')}</legend><div class="form-fields draft-header">${header}</div></fieldset>`}${startsAsNotes(view, headerFields, (field) => noneBox(buffer.header, field, frozen))}${ruleNotes(
        view,
        headerFields.map((field) => field.fieldId),
      )}</form></section>`,
        sections: `<section class="panel draft-lines-panel"${frozen ? '' : scanLines()} aria-label="${h(definition.linesLabel ?? 'Lines')}"><div class="panel__heading"><h2>${h(definition.linesLabel ?? 'Lines')}</h2>${!frozen ? '<button form="draft-editor-form" class="secondary-action" name="draftAction" value="add" formnovalidate>Add line</button>' : ''}</div>${lines.join('')}${startsAsNotes(view, lineInputFields)}${ruleNotes(
          view,
          definition.lineFields.map((field) => field.fieldId),
        )}</section>`,
        commandBar: `<section class="panel"><div class="command-bar"><p data-save-boundary>${h(definition.saveDescription ?? 'Saving keeps this document as a draft.')}</p>${orderAnyway}${commands}${formMenu}</div></section>`,
      },
    };
  } catch (error) {
    const redacted = redactAcknowledgedReadFailure(buffer);
    if (redacted) return redacted;
    throw error;
  }
}

/** The table of a record page that lists the lines this editor types. */
const sameLines = (
  child: NonNullable<
    CompiledSurfaceDefinition['composition']
  >['children'][number],
  editor: SurfaceDocumentEditor,
) =>
  child.parent?.relationId === editor.parentRelationId &&
  child.parent.value.source === 'record' &&
  child.parent.value.field === 'recordId';

function acknowledge(
  buffer: Buffer,
  step: SaveStep,
  receipt: SemanticOperationResultEnvelope['trust'],
) {
  if (buffer.acknowledged.some((value) => value.key === step.key)) return;
  buffer.acknowledged.push({
    key: step.key,
    receipt,
  });
}

function reconcileCompletedRemovals(
  buffer: Buffer,
  completed: readonly SaveStep[],
) {
  const archived = new Set(
    completed
      .filter((step) => step.operation.intent === 'archive')
      .map((step) => step.row.id),
  );
  if (archived.size > 0)
    buffer.lines = buffer.lines.filter((line) => !archived.has(line.id));
}
/**
 * Copies submitted values into the draft. A derived field is never read from the
 * form -- the server sets it from the selected record -- and a choice outside
 * the offered set (and not already stored) is refused rather than accepted, so
 * a stale or altered form cannot introduce a value the editor never offered.
 * Returns the labels of refused fields.
 */
/** Reads submitted draft values into a row (exported for tests). */
/**
 * LINKED-STEP S1 (A6): the after-save door. A move that also does a linked
 * step is not chained onto Save; the page says where it is confirmed.
 */
export function linkedFollowUpDoor(
  label: string,
  href: string | null,
  where = 'a step on the record it links to',
): string {
  return `<p data-linked-step-door>${h(label)} also does ${h(where)}: save the draft, then review ${h(label)} on ${
    href ? `<a href="${h(href)}">the record's page</a>` : "the record's page"
  }.</p>`;
}

/** What stays empty on a new row: ticked, or a proposal that was emptied. */
const leftEmptyIn = (row: DraftRow): readonly string[] =>
  [
    ...new Set([
      ...(row.leftEmpty ?? []),
      ...[...(row.remembered?.keys() ?? [])].filter(
        (id) => row.values[id] === undefined || !String(row.values[id] ?? ''),
      ),
    ]),
  ].sort();

export function captureDraftFields(
  row: DraftRow,
  fields: SurfaceDocumentEditor['headerFields'],
  inputs: ReadonlyMap<string, CompiledSurfaceInputField>,
  submission: SurfaceRuntimeSubmission,
): string[] {
  const refused: string[] = [];
  for (const field of fields) {
    // A box that was on the page says so; an unticked one sends nothing else.
    const box = `${LEAVE_EMPTY}${row.id}:${field.fieldId}`;
    if (submission[`${box}:asked`] !== undefined) {
      row.leftEmpty ??= new Set();
      if (submission[box] === 'yes') row.leftEmpty.add(field.fieldId);
      else row.leftEmpty.delete(field.fieldId);
    }
    if (field.presentation?.kind === 'derived') continue;
    if (unseenIn(row, field.fieldId)) continue;
    const value = submission[inputName(row, field.fieldId)];
    if (value === undefined) continue;
    if (!choiceAdmits(field, row, value)) {
      refused.push(field.label);
      continue;
    }
    // A decimal is kept in canonical spelling when it is one; anything else is
    // kept exactly as typed so the operator sees it, and save refuses it.
    const kind = inputs.get(field.fieldId)?.kind ?? '';
    if (kind === 'addressFieldType' && value !== '') {
      try {
        row.values[field.fieldId] = addressFromForm(
          inputName(row, field.fieldId),
          submission,
        );
      } catch {
        refused.push(field.label);
      }
      continue;
    }
    if (kind === 'booleanFieldType' && value !== '') {
      if (value === 'true' || value === 'false')
        row.values[field.fieldId] = value === 'true';
      else refused.push(field.label);
      continue;
    }
    const decimal = DECIMAL_KINDS.includes(kind)
      ? canonicalDecimal(value)
      : null;
    // A text area posts CRLF; one line break is one character (CUSTOMIZE-6).
    const typed =
      kind === 'textFieldType' ? value.replace(/\r\n?/gu, '\n') : value;
    row.values[field.fieldId] = typed === '' ? null : (decimal ?? typed);
  }
  return refused;
}
/**
 * The pinned binding of an operation, wherever a surface binds it. A create flow
 * names governed operations by id; this is how the editor finds each one's
 * declared input fields, system scope argument and confirmation policy.
 */
function operationById(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  operationId: string,
): CompiledSurfaceOperationBinding | null {
  for (const candidate of surfaces) {
    let binding;
    try {
      binding = readCompiledSurfaceDataBinding(view, candidate);
    } catch {
      continue;
    }
    const operation = binding.operations.find(
      (value) => value.operationId === operationId,
    );
    if (operation) return operation;
  }
  return null;
}
/** Every reference field, per row list: each is verified and derived from. */
function referenceSources(
  header: SurfaceDocumentEditor['headerFields'],
  lines: SurfaceDocumentEditor['lineFields'],
) {
  const sources = (fields: SurfaceDocumentEditor['headerFields']) =>
    new Set(
      fields.flatMap((field) => (field.reference ? [field.fieldId] : [])),
    );
  return {
    header: sources(header),
    lines: sources(lines),
  };
}
function snapshot(
  buffer: Buffer,
  sources: ReturnType<typeof referenceSources>,
): Map<string, ImmutableJsonValue | undefined> {
  const values = new Map<string, ImmutableJsonValue | undefined>();
  for (const fieldId of sources.header)
    values.set(
      referenceKey(buffer.header.id, fieldId),
      buffer.header.values[fieldId],
    );
  for (const line of buffer.lines)
    if (!line.removed)
      for (const fieldId of sources.lines)
        values.set(referenceKey(line.id, fieldId), line.values[fieldId]);
  return values;
}
function headerRelationInputs(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
) {
  const authority = readCompiledSurfaceDataBinding(
    view,
    surface,
  ).relationInputs;
  if (authority.status !== 'known')
    throw new Error('Editor relation inputs unavailable');
  return new Map(
    authority.relationInputs.map((relation) => [relation.relationId, relation]),
  );
}

/**
 * ADR-0094: the editor fields one row's save writes. A field the server
 * derives is never sent; on a saved row a field the update contract names
 * create-only is never sent. Any other field the operation does not offer
 * still refuses ("Editor field unavailable"): absence alone is never read as
 * permission, so the fail-closed guard stays.
 */
export function editorFieldsToSave<F extends { readonly fieldId: string }>(
  fields: readonly F[],
  operation: {
    readonly inputFields: readonly { readonly fieldId: string }[] | null;
    readonly derivedFields?: readonly { readonly fieldId: string }[];
    readonly createOnlyFieldIds?: readonly string[];
  },
  saved: boolean,
): readonly F[] {
  const allowed = new Set(operation.inputFields?.map((f) => f.fieldId));
  const derived = new Set(operation.derivedFields?.map((f) => f.fieldId));
  const createOnly = new Set(saved ? (operation.createOnlyFieldIds ?? []) : []);
  return fields.filter((field) => {
    if (derived.has(field.fieldId) || createOnly.has(field.fieldId))
      return false;
    if (!allowed.has(field.fieldId))
      throw new Error('Editor field unavailable');
    return true;
  });
}

function plan(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  buffer: Buffer,
  dated: readonly CompiledPricedValue[],
  lineItem: LineItem | null,
): SaveStep[] {
  const definition = buffer.definition;
  const steps: SaveStep[] = [];
  const logicalDateTimes = dateTimeBindings(view.projections.surface.payload);
  const save = {
    instant: new Date().toISOString(),
    principalId: trustedContextForRequestRuntimeView(view).principalId,
  };
  const append = (
    row: DraftRow,
    surfaceId: string,
    fields: SurfaceDocumentEditor['headerFields'],
    label: string,
  ) => {
    const surface = surfaceFor(surfaces, surfaceId);
    const operation = operationFor(
      view,
      surface,
      row.removed ? 'archive' : row.record ? 'update' : 'create',
    );
    const allowed = new Map(
      operation.inputFields?.map((field) => [field.fieldId, field]),
    );
    const values: Values = {};
    // LOOKUP-KEEP-1 (review B1): a value the person may not see is not in the
    // row, so sending it would send "empty".
    const written = row.removed
      ? []
      : editorFieldsToSave(fields, operation, row.record !== null).filter(
          (field) => !unseenIn(row, field.fieldId),
        );
    // ADR-0087 logical date-times (LINE-ROWS-1): written whole as a civil
    // entry the server resolves; a saved value whose civil time is unchanged
    // is not sent, so it keeps its capture.
    const untouchedDateTimes = new Set<string>();
    const computed = new Set(
      dated.flatMap((r) => [
        r.sourceRowFieldId,
        ...(r.selectionPolicy?.sourceRevisionFieldId
          ? [r.selectionPolicy.sourceRevisionFieldId]
          : []),
        r.basisFieldId,
        r.referenceValueFieldId,
        r.tableFieldId,
        r.actorFieldId,
        ...(row.enteredValues?.has(r.fieldId) ? [] : [r.fieldId]),
      ]),
    );
    for (const field of written) {
      if (computed.has(field.fieldId)) continue;
      let value = row.values[field.fieldId] ?? null;
      if (allowed.get(field.fieldId)!.required && value === null)
        throw new Error('Required editor field absent');
      if (
        field.dateOnly &&
        !logicalDateTimes.has(field.fieldId) &&
        dated.some(
          (r) => r.selectionPolicy?.headerDateFieldId === field.fieldId,
        ) &&
        typeof value === 'string'
      ) {
        const policy = dated.find(
          (r) => r.selectionPolicy?.headerDateFieldId === field.fieldId,
        )!.selectionPolicy!;
        const day = value.slice(0, 10);
        if (
          row.record &&
          (day === row.record.values[policy.frozenDateFieldId] ||
            value === row.record.values[field.fieldId])
        ) {
          untouchedDateTimes.add(field.fieldId);
          continue;
        }
        values[field.fieldId] = day;
        continue;
      }
      if (logicalDateTimes.has(field.fieldId)) {
        const saved = SavedDateTimeSchema.safeParse(
          row.record?.values[field.fieldId],
        );
        const civil = SavedDateTimeSchema.safeParse(value).success
          ? (value as { civil: string }).civil.slice(0, 16)
          : typeof value === 'string' && value
            ? value.slice(0, 16)
            : null;
        if (saved.success && saved.data.civil.slice(0, 16) === civil) {
          untouchedDateTimes.add(field.fieldId);
          continue;
        }
        values[field.fieldId] =
          civil === null
            ? null
            : { schemaVersion: DATE_TIME_VALUE_VERSION, civil };
        continue;
      }
      if (
        typeof value === 'string' &&
        DECIMAL_KINDS.includes(allowed.get(field.fieldId)!.kind)
      )
        value = canonicalDecimal(value) ?? value;
      const temporal = allowed.get(field.fieldId)!.temporal;
      if (
        typeof value === 'string' &&
        temporal?.timezoneSemantics === 'utcInstant'
      ) {
        value = utcControlValue(value, temporal.precision);
      }
      values[field.fieldId] =
        row.record &&
        row.enteredValues?.has(field.fieldId) &&
        typeof value === 'string'
          ? { enteredValue: value }
          : value;
    }
    for (const [fieldId, value] of Object.entries(
      createValuesFor(definition, row, row === buffer.header, save),
    )) {
      if (!allowed.has(fieldId)) throw new Error('Editor field unavailable');
      values[fieldId] = value;
    }
    const relations: Values = {};
    if (!row.record && row !== buffer.header) {
      relations[definition.parentRelationId] = buffer.header.id;
      // LINE-ROWS-1: the line's create-time links, each one the line create
      // operation admits as a relation input.
      if (definition.lineRelations) {
        const admitted = headerRelationInputs(view, surface);
        for (const field of definition.lineRelations) {
          if (!admitted.has(field.fieldId))
            throw new Error('Editor relation input unavailable');
          const value = row.values[field.fieldId];
          if (typeof value === 'string' && value)
            relations[field.fieldId] = value;
        }
      }
    } else if (!row.record && definition.headerRelations) {
      const admitted = headerRelationInputs(view, surface);
      for (const field of definition.headerRelations) {
        if (!admitted.has(field.fieldId))
          throw new Error('Editor relation input unavailable');
        const value = row.values[field.fieldId];
        if (typeof value === 'string' && value)
          relations[field.fieldId] = value;
      }
    }
    if (
      !row.record &&
      operation.systemInputArgumentKey &&
      buffer.scope === null
    )
      throw new Error('Explicit document scope unavailable');
    const input: Values = row.record
      ? {
          recordId: row.id,
          expectedRevision: row.record.revision,
          ...(row.removed ? {} : { patch: values }),
        }
      : {
          recordId: row.id,
          values,
          ...(operation.systemInputArgumentKey
            ? { [operation.systemInputArgumentKey]: buffer.scope }
            : {}),
          ...(Object.keys(relations).length ? { relations } : {}),
          ...(leftEmptyIn(row).length
            ? { [LEFT_EMPTY_INPUT]: leftEmptyIn(row) }
            : {}),
          ...(row.remembered?.size
            ? { [PROPOSED_INPUT]: Object.fromEntries(row.remembered) }
            : {}),
        };
    if (
      row.record &&
      !row.removed &&
      !row.enteredValues?.size &&
      written.every(
        (field) =>
          computed.has(field.fieldId) ||
          untouchedDateTimes.has(field.fieldId) ||
          sameValue(
            allowed.get(field.fieldId)!.kind,
            row.record!.values[field.fieldId],
            values[field.fieldId],
          ),
      )
    )
      return;
    steps.push({
      label,
      operation,
      input,
      key: randomUUID(),
      grant: null,
      row,
      done: false,
    });
  };
  append(
    buffer.header,
    definition.headerFormSurfaceId,
    definition.headerFields,
    definition.headerLabel ?? 'Order details',
  );
  let number = Math.max(
    0,
    ...buffer.lines.map((value) =>
      Number(value.record?.values[definition.lineNumberFieldId] ?? 0),
    ),
  );
  for (const [index, line] of buffer.lines.entries()) {
    if (line.removed && !line.record) continue;
    if (!line.record)
      line.values[definition.lineNumberFieldId] = String(++number);
    append(
      line,
      definition.lineFormSurfaceId,
      [
        ...definition.lineFields,
        { fieldId: definition.lineNumberFieldId, label: 'Line number' },
      ],
      `Line ${index + 1}${line.removed ? ' removal' : ''}`,
    );
    const item = lineItem && line.values[lineItem.relationId];
    if (
      lineItem &&
      line.record &&
      !line.removed &&
      typeof item === 'string' &&
      item !== line.item
    )
      steps.push({
        label: `Line ${index + 1} ${lineItem.label.toLowerCase()}`,
        item,
        operation: lineItem.operation,
        input: {
          recordId: line.id,
          // Written after the line's other values, which count one.
          expectedRevision:
            line.record.revision +
            (steps.some((step) => step.row === line) ? 1 : 0),
          target: item,
        },
        key: randomUUID(),
        grant: null,
        row: line,
        done: false,
      });
  }
  return steps;
}
