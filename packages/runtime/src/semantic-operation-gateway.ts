import type { GonePast } from '../../canonical-model/src/ready-before.js';
import { partsHaveWidth } from '../../canonical-model/src/engine-parts.js';
import { duringPress, inputWithPast } from './ready-before-press.js';
import {
  becauseOf,
  duringAct,
  outsideAnyAct,
  pressIsOf,
  type PartCompanies,
} from './part-press.js';
import {
  AloneActSchema,
  type AloneAct,
} from '../../canonical-model/src/app-alone.js';
import type { StepNeeds } from '../../canonical-model/src/step-needs.js';
import { JOURNAL_ENGINE } from '../../canonical-model/src/journal-engine.js';
import {
  LEFT_EMPTY_INPUT,
  mayBeLeftEmpty,
  mayBeProposed,
  PROPOSED_INPUT,
  proposedStarts,
  type CompiledMemory,
} from '../../canonical-model/src/starting-value-schema.js';
import type { ChosenTold } from '../../canonical-model/src/starting-value.js';
import type { VoidAgain } from '../../canonical-model/src/open-item-void.js';
import {
  creditsMonths,
  type LineAccountOffer,
} from '../../canonical-model/src/said-account.js';
import { namesField } from '../../canonical-model/src/item-costs.js';
import { datedOwner, followedStop, ownerDatesInput } from './booking-dates.js';
import { sendsWhereLaterIsBooked } from '../../canonical-model/src/record-hold.js';
import { stockBesideMove } from '../../canonical-model/src/stock-beside-move.js';
import { CompiledKeptRecords } from '../../canonical-model/src/kept-records.js';
import {
  BILLED_REST,
  type BilledRestYes,
} from '../../canonical-model/src/billed-moves.js';
import {
  FIGURES_SEEN,
  letsThroughCredit,
} from '../../canonical-model/src/credit-limit.js';
import {
  WORDS_READ,
  wordsElsewhere,
  wordsOf,
  type WordsAsked,
} from '../../canonical-model/src/words-agreed.js';
import {
  emptiedUnseen,
  fieldsWithheldFrom,
  readBackWithoutGuardedFields,
} from './agreed-prices.js';
import {
  fieldsHiddenFromRoles,
  hasOwnRecords,
  ownRecordsFor,
  ownedLinkTarget,
  roleHiddenFieldIds,
  roleReadsOfView,
} from './role-reads.js';
import { recordWithoutFields } from './item-costs.js';
import { RULE_WORTH_SEEN } from '../../canonical-model/src/currency-words.js';
import { readsOfPostingStep } from '../../canonical-model/src/posted-amounts.js';
import {
  ownPlace,
  type OwnRecordsPlan,
} from '../../canonical-model/src/role-reads.js';
import {
  pressOfOperation,
  pressTickAllows,
  pressTickOf,
  tickedFieldsOf,
  type SharedPressList,
  type TickedFields,
  sharedRecordFieldIds,
  type PressTick,
  isCompanyEntity,
} from '../../canonical-model/src/role-choices.js';
import { CompiledGuardAsked } from '../../canonical-model/src/asked-when-schema.js';
import {
  CompiledIssueConditions,
  CompiledMoveConditions,
  type CompiledMoveCondition,
  type IssueConditions,
} from '../../canonical-model/src/move-condition.js';
import { dayStartOf } from '../../canonical-model/src/clock-starts.js';
import { OpenedRecordDefinition } from '../../canonical-model/src/opened-record-schema.js';
import {
  CustodyInput,
  custodyUnavailable,
} from '../../canonical-model/src/custody-schema.js';
import { scalarCreateProvisional } from '../../canonical-model/src/record-import.js';
import {
  CustodyBinding,
  CUSTODY_CAPABILITY,
} from '../../canonical-model/src/custody.js';
import {
  quantityEntryPins,
  type QuantityEntry,
} from '../../canonical-model/src/quantity-entry.js';
import {
  reviewsStockTransfer,
  stockAccountingProblem,
  type StockAccountingBinding,
} from '../../canonical-model/src/stock-accounting.js';
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import { reviewsRecognition } from '../../canonical-model/src/recognition.js';
import { declaresDocumentStock } from '../../canonical-model/src/inventory-document-posting.js';
import { DOCUMENT_POSTING_ENGINES } from '../../canonical-model/src/document-posting-engines.js';
import {
  LINE_FILL_CAPABILITY,
  amountFieldIds,
  LineFillBinding,
  LineFillRefusal,
} from '../../canonical-model/src/line-fill.js';
import {
  compiledResolvedValuesSchema,
  type CompiledResolvedValue,
  parseCompiledDerivedFields,
  parseCompiledTotalledRelations,
  parseCompiledHeaderDependents,
  parseCreateOnlyFieldIds,
  type CompiledDerivedField,
  type CompiledTotalledRelation,
  type CompiledHeaderDependent,
} from '../../canonical-model/src/line-totals.js';
import { BILL_SHARES } from '../../canonical-model/src/bill-share.js';
import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import { DocumentPostingBinding } from '../../canonical-model/src/document-posting.js';
import {
  LINE_STOCK_DRAFT_CAPABILITY,
  LINE_STOCK_PUT_BACK_KEYS,
  LINE_STOCK_DELIVERED_WITH,
  LINE_STOCK_QUANTITIES,
  LineStockBinding,
  endsOrderedFor,
} from '../../canonical-model/src/line-stock.js';
import {
  LINES_TAKEN_OUT,
  mayTakeLinesOut,
  postsStockDifference,
  STOCK_DIFFERENCE_INPUT,
} from '../../canonical-model/src/stock-difference.js';
import {
  type OrderActionBinding,
  orderActionCatalog,
} from '../../canonical-model/src/order-action.js';
import { StructureBinding } from '../../canonical-model/src/structure.js';
import {
  TIME_CAPABILITY,
  TimeClockOperationBinding,
  type TimeClockClockBinding,
} from '../../canonical-model/src/time-clock.js';
import {
  WORK_LOG_CAPABILITY,
  WorkLogOperationBinding,
} from '../../canonical-model/src/work-log.js';
import {
  STOCK_COST_CAPABILITIES,
  StockCostBinding,
} from '../../canonical-model/src/stock-cost.js';
import {
  GATHERED_COST_CAPABILITIES,
  GatheredCostBinding,
} from '../../canonical-model/src/gathered-cost.js';
import {
  BOOKING_CAPABILITY,
  BookingOperationBinding,
} from '@north-star/canonical-model';
import {
  isOpenItemIssue,
  type OpenItemTypeBinding,
  isOpenItemIssueApply,
  isOpenItemTargetIssue,
  type TargetIssueApplication,
  targetIssueCreditEntityId,
  targetIssueCreditTerms,
  OPEN_ITEM_BINDING_CAPABILITY,
  OPEN_ITEM_CAPABILITIES,
  OpenItemOperationBinding,
} from '../../canonical-model/src/open-item.js';
import {
  BILLING_GENERATE_CAPABILITY,
  preparedGenerates,
} from '../../canonical-model/src/billing.js';
import { ProgressOperation } from '../../canonical-model/src/progress.js';
import { authorizedDateTimeWorkingCompany } from './date-time-working-company.js';
import { recordCatalogParse } from './catalog-parse-count.js';
import {
  approvalStepsProblem,
  type CompiledApprovalAmount,
  type CompiledApprovalStep,
} from '../../canonical-model/src/approval-amount.js';
import { CompiledApprovalLines } from '../../canonical-model/src/approval-lines.js';
import {
  CompiledInOrderSchema,
  type CompiledInOrder,
  CompiledStepOrderSchema,
  MAX_STEPS_IN_ORDER,
} from '../../canonical-model/src/approval-steps.js';
import {
  conditionReads,
  operandKey,
} from '../../canonical-model/src/condition.js';
import type {
  CompiledApprovedMove,
  CompiledMoveApproval,
} from '../../canonical-model/src/move-approval.js';
import type { CompiledApprover } from '../../canonical-model/src/move-approval.js';
import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

import {
  SUPPORTED_LANGUAGE_VERSIONS,
  admitPredicateForExecution,
  inspectPredicateForExecution,
  type PredicateKernelReceipt,
} from '@north-star/canonical-model';

import {
  leasedAsk,
  whoActs,
  type StandingAuthorityClaim,
  type TrustedRequestContext,
} from './request-context.js';
import {
  firstMoveRefusal,
  finishesPiece,
  openedRecordKey,
  pieceComes,
  type PieceLine,
  pieceGoes,
  pieceNotAllowed,
  undoesFinish,
  openedRecordRefusal,
  exchangeRecordKey,
  type ExchangeAsksPreview,
  type ExchangeWritten,
  partRefusal,
  openingOf,
  sameOpening,
  type ConfirmedOpening,
  withOpened,
  type OpenedRecordHost,
  type OpeningBefore,
  type TriedFirstMove,
} from './opened-record-run.js';
import {
  LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  RequestRuntimeViewIntegrityError,
  assertRequestRuntimeView,
  authorizeCurrentPolicy,
  type InvocationDecisionRead,
  withInvocationDecisionRead,
  trustedContextForRequestRuntimeView,
  reviewedRecordEditOf,
  type CurrentPolicyDecision,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
} from './request-runtime-view.js';
import {
  parseAbsentInputs,
  type AbsentInput,
} from '../../canonical-model/src/parts-away.js';
import type { DocumentEmailBinding } from '../../canonical-model/src/document-email.js';
import type { DocumentSendOperationBinding } from '../../canonical-model/src/document-send.js';
import type { BillAgainBinding } from '../../canonical-model/src/open-item-void.js';
import { documentEmailOperations } from './document-email-operations.js';
import { billAgainOperations } from './bill-again-operations.js';
import { documentSendOperations } from './document-send-operations.js';
import { carryFault } from './operation-fault.js';
import { stepName } from './step-names.js';
import type { PassingCause } from './operation-fault.js';
import type { RequestRuntimeView as IssuedRequestRuntimeView } from './request-runtime-view.js';
import type { SemanticRecordDto } from './semantic-query-gateway.js';
import { DOCUMENT_ATTACH_CAPABILITY } from '../../canonical-model/src/documents.js';
import {
  CompiledLinkedSteps,
  staysWhereItIs,
  type CompiledLinkedStep,
  type IssuedFacts,
  type LinkedStepRefusal,
  isReviewedLinkedAction,
  linkableBooking,
  postsItsRecord,
  postsWhatItMakes,
  ReviewedLinkedSteps,
  runsStep,
  type ReviewedEntry,
  type ReviewedLinkedAction,
  type ReviewedStep,
} from '../../canonical-model/src/linked-step.js';
import {
  actsAskingFor,
  STEP_CATALOG,
  stepPosts,
  type StepPostingKind,
} from '../../canonical-model/src/step-catalog.js';
import { COVERED_SENTENCE } from '../../canonical-model/src/bill-rules.js';
import {
  actionInput,
  actionKind,
  actionSteps,
  attemptIdOf,
  figuresDigest,
  isPassingFault,
  notesAbout,
  notesFor,
  refusedPassing,
  withTakenBack,
  type IssuedInvoice,
  issuedParts,
  issuedPartsMoved,
  joinedStepNotes,
  nothingToPost,
  StepNothingToPost,
  reviewedValueStands,
  StepActionRefusal,
  stepRequestId,
  stepRequestKey,
  type StepDraftLines,
  type StepFigures,
  StepOutcomeChanged,
  withDueDate,
} from './step-actions.js';
import { TAKE_BACK_READ } from '../../canonical-model/src/press-undo.js';
import { MOVED_READ } from '../../canonical-model/src/line-move.js';
import {
  exchangeAsksOf,
  exchangeOpens,
  type ExchangeRecord,
} from '../../canonical-model/src/exchange-asks.js';
import {
  boundFollowersOf,
  type BoundFollower,
} from '../../canonical-model/src/record-follower.js';
import {
  followDigest,
  RecordFollowsRefusal,
  RecordFollowsReview,
  type FollowLine,
} from './record-follows.js';
import {
  entriesReached,
  pressAllWithFollowers,
  pressWithFollowers,
  tellAfterPosting,
  type FollowChange,
  type FollowDoors,
  type FollowHost,
  type FollowReach,
  type FollowRecord,
  type FollowRequest,
} from './record-follows-press.js';
import { operationFaultOf } from './operation-fault.js';
import {
  otherHalves,
  PAIRED_ARGUMENT,
  pairedReview,
  pressedAsRead,
  type PairedPress,
} from './paired-press.js';
import {
  putBackOperations,
  type LinePutBackAsk,
  type LinePutBackChoice,
  type LinePutBackPlan,
} from './line-put-back.js';
import {
  CompanyRuleStop,
  entriesOfList,
  ruledSteps,
  withSteps,
  type AskedRules,
} from './company-rules.js';
import { SET_RELATION_ARGUMENT_KEYS } from '../../canonical-model/src/link-set.js';
import {
  LINK_RESTS,
  type LinkRest,
} from '../../canonical-model/src/link-later.js';
import {
  QUERY_BOUNDARY_PERMISSION_ID,
  observePredicateReceiptSafely,
  registeredQueryFromPinnedView,
  type RegisteredQueryDefinition,
} from './semantic-query-gateway.js';

export const SEMANTIC_OPERATION_REQUEST_VERSION =
  'northstar.semantic-operation-request/v1' as const;
export const SEMANTIC_OPERATION_RESULT_VERSION =
  'northstar.semantic-operation-result/v1' as const;
export const SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION =
  'northstar.semantic-gateway-policy-evaluator/v1' as const;

export type TrustedInvocationChannel =
  'AGENT' | 'API' | 'IMPORT' | 'SYSTEM' | 'UI' | 'WORKFLOW';

export const OPERATION_CATALOG_PAYLOAD_VERSION =
  'northstar.operation-catalog-payload/v0-provisional' as const;
export const OPERATION_POLICY_INPUT_VERSION =
  'northstar.semantic-operation-policy-input/v1' as const;
export const OPERATION_BOUNDARY_PERMISSION_ID =
  'northstar.runtime:permission.semantic-operation-boundary' as const;
const MALFORMED_OPERATION_ACTION_ID =
  'northstar.runtime:operation.malformed_request' as const;
const canonicalIdPattern =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/;

export interface SemanticOperationRequestEnvelope {
  readonly confirmationGrant: string | null;
  readonly idempotencyKey: string;
  readonly input: ImmutableJsonValue;
  readonly operationId: string;
  readonly schemaVersion: typeof SEMANTIC_OPERATION_REQUEST_VERSION;
}

interface RegisteredOperationDefinitionBase {
  readonly progress?: ProgressOperation;
  readonly importProvisional?: readonly (readonly string[])[];
  readonly confirmation: 'humanRequired' | 'none';
  readonly excludedRoleKeys?: readonly string[];
  /** LINES-FOLLOW-1: the roles that act only on a line they made. */
  readonly ownRoleKeys?: readonly string[];
  readonly infrastructure?: {
    readonly archiveRepresentation: 'nullableArchivedAt';
    readonly optimisticRevision: 'compareAndIncrement';
    readonly recordIdentity: 'canonicalUuid';
  };
  readonly inputContract?: RegisteredOperationInputContract;
  /** Declared command words; presentation only. */
  readonly label?: string;
  readonly lifecycle: 'active' | 'retired';
  readonly operationId: string;
  readonly permissionId: string;
  readonly precondition: Readonly<Record<string, ImmutableJsonValue>>;
  readonly readBackQueryId: string;
  /** GREEN-TAG-1: the record this confirmed step also opens. */
  readonly opens?: OpenedRecordDefinition;
  /** DOOR-2: what an app of the company may do of it by itself. */
  readonly alone?: AloneAct;
  readonly tier: 'o0' | 'o1';
}

export interface RegisteredRecordOperationDefinition extends RegisteredOperationDefinitionBase {
  /** X30-APPROVAL-BLOCK (X6): a change applied only by a decision. */
  readonly changeApproval?: {
    /** OWNER-APPROVER-1: who the owner named; absent, every holder decides. */
    readonly approver?: CompiledApprover;
    readonly writer?: {
      readonly operationId: string;
      readonly fieldIds: readonly string[];
    };
    readonly deciderPermissionId: string;
    readonly deciderResourceId: string;
    readonly requesterMayDecide: boolean;
    readonly header: {
      readonly entityId: string;
      readonly relationId: string | null;
      readonly stateFieldId: string;
    };
    readonly stateIds: readonly string[];
  };
  readonly effect: {
    readonly entity: {
      readonly kind: string;
      readonly schemaVersion: string;
      readonly targetId: string;
    };
    readonly kind:
      | 'archiveRecordEffect'
      | 'createRecordEffect'
      | 'restoreRecordEffect'
      | 'setRelationEffect'
      | 'updateRecordEffect';
    /** LINK-SET-LATER S1: the one optional link a set operation changes. */
    readonly relationId?: string;
    /** S3: changed on the record's page, by a person who saw what follows. */
    readonly later?: true;
    /** S3: the kinds of thing asked of the record first. */
    readonly asks?: readonly LinkRest[];
    readonly schemaVersion: string;
  };
  readonly tier: 'o0';
}

export interface RegisteredCapabilityOperationDefinition extends RegisteredOperationDefinitionBase {
  readonly lineFill?: LineFillBinding;
  readonly booking?: BookingOperationBinding;
  /** OPEN-ITEM-1: the compiled binding an issue or apply executes by. */
  readonly openItem?: OpenItemOperationBinding;
  /** PAY-FILE-1: what is looked at before it issues its document. */
  readonly issueConditions?: IssueConditions;
  readonly stockBinding?: StockAccountingBinding;
  /** DOCUMENT-POSTING: the released document-posting binding. */
  readonly custody?: CustodyBinding;
  readonly documentPosting?: DocumentPostingBinding;
  /** PARTS-FROM-STOCK: the "Lines take stock" binding on a Take draft. */
  readonly lineStock?: LineStockBinding;
  /** BOM-3a: "Lines can contain another list" on the lines' create. */
  readonly orderAction?: OrderActionBinding;
  readonly structure?: StructureBinding;
  /** TIME-CLOCK: the Clock in or Clock out of one time block. */
  readonly timeClock?: TimeClockOperationBinding;
  /** WORK-LOG: the Add log entry of one work-log block. */
  readonly workLog?: WorkLogOperationBinding;
  /** FREIGHT-COST-1: add a bill's cost to stock, or undo it. */
  readonly stockCost?: StockCostBinding;
  readonly gatheredCost?: GatheredCostBinding;
  /**
   * MARK-SENT-1: "Mark as sent" and its undo. Never in a release: derived
   * from the type's own Issue when the catalog is read.
   */
  readonly documentSend?: DocumentSendOperationBinding;
  /** MONEY-ASKS-1: "Bill it again", derived from the type's own Void. */
  readonly billAgain?: BillAgainBinding;
  /** SEND-MAIL-1: "Send by email". Worked out in the same way. */
  readonly documentEmail?: DocumentEmailBinding;
  /** ROLE-SEND-1: the same email, by the tick of a role. */
  readonly emailByRole?: true;
  readonly effect: {
    readonly capability: {
      readonly kind: string;
      readonly schemaVersion: string;
      readonly targetId: string;
    };
    readonly kind: 'registeredCapabilityEffect';
    readonly schemaVersion: string;
    /**
     * X30 (X15): the transitions this capability operation performs, resolved
     * to their record type, state field and edge. The single state writer
     * refuses any other move by this operation.
     */
    readonly moves?: readonly {
      readonly transitionId: string;
      readonly entityId: string;
      readonly stateFieldId: string;
      readonly fromStateId: string;
      readonly toStateId: string;
    }[];
    /** BILL-CONTROL-1: this act waits for an approval, and the move it is. */
    readonly approval?: CompiledMoveApproval;
    readonly approvedMove?: CompiledApprovedMove;
    /** X30 (X18): the gated fields it writes, with their bound. */
    readonly gatedWrites?: readonly {
      readonly entityId: string;
      readonly fieldId: string;
      readonly bound: 'lowerToFact' | 'approvedValue';
    }[];
  };
  readonly tier: 'o1';
}

/**
 * A record transition: an O0 record effect whose next state is DECLARED by the
 * release rather than supplied by the caller. `toStateId` is the whole
 * difference from an update, and it is what makes the target server-selected --
 * the closed input contract carries no argument through which a caller could
 * name one.
 */
export interface RegisteredTransitionOperationDefinition extends RegisteredOperationDefinitionBase {
  readonly effect: {
    readonly entity: {
      readonly kind: string;
      readonly schemaVersion: string;
      readonly targetId: string;
    };
    readonly argumentFieldIds?: readonly string[];
    /** X30-APPROVAL-BLOCK: the move needs a decision on the stored revision. */
    readonly approval?: {
      /** OWNER-APPROVER-1: who the owner named; absent, every holder decides. */
      readonly approver?: CompiledApprover;
      readonly argumentFieldIds?: readonly string[];
      readonly deciderPermissionId: string;
      readonly deciderResourceId: string;
      readonly requesterMayDecide: boolean;
      /** APPROVE-BY-AMOUNT-1: who approves from which amount, in order. */
      readonly amount?: CompiledApprovalAmount;
      /** BILL-CONTROL-1: what its lines are compared with; the first step. */
      readonly lines?: CompiledApprovalLines;
      readonly steps?: readonly CompiledApprovalStep[];
      /** APPROVAL-STEPS-1: what the conditions of the steps read. */
      readonly inOrder?: CompiledInOrder;
    };
    /** LINKED-STEP S1: the confirmed move also does this step on B. */
    readonly linkedSteps?: readonly CompiledLinkedStep[];
    /** CANCEL-EFFECTS-1: the owner marked this move as cancelling the record. */
    readonly cancels?: true;
    /** BOOKING-EDGES-1: looked at under the record's lock before the move. */
    readonly conditions?: readonly CompiledMoveCondition[];
    /** OUTSIDE-1-A1: guard rules that are asked only of some records. */
    readonly guardsAsked?: CompiledGuardAsked;
    readonly fromStateId: string;
    readonly kind: 'transitionStateEffect';
    readonly schemaVersion: string;
    readonly stateFieldId: string;
    readonly toStateId: string;
    readonly transition: {
      readonly kind: string;
      readonly schemaVersion: string;
      readonly targetId: string;
    };
  };
  /**
   * LINE-ROWS-1 (G6): a line row's transition moves while its header is in
   * one of these compiled states, instead of the header's editable state.
   */
  readonly parentStates?: {
    readonly relationId: string;
    readonly stateFieldId: string;
    readonly stateIds: readonly string[];
  };
  readonly tier: 'o0';
}

export type RegisteredOperationDefinition =
  | RegisteredCapabilityOperationDefinition
  | RegisteredRecordOperationDefinition
  | RegisteredTransitionOperationDefinition;

export interface RegisteredOperationInputContract {
  readonly closedArgumentKeys: readonly string[];
  readonly fields: readonly {
    readonly bounds: {
      readonly maximumLength: number | null;
      readonly precision: number | null;
      readonly scale: number | null;
    };
    readonly classification: 'INTERNAL' | 'PUBLIC';
    readonly enumOptionIds: readonly string[];
    /** CUSTOMIZE-6: a text field's declared allowed values, when it has them. */
    /** RING-1: the program of the company that has to have it; the design
     * itself lets it be empty. */
    readonly neededBy?: string;
    readonly allowedTexts?: readonly string[];
    readonly fieldId: string;
    readonly fieldKind:
      | 'addressFieldType'
      | 'booleanFieldType'
      | 'dateFieldType'
      | 'dateTimeFieldType'
      | 'enumFieldType'
      | 'exactDecimalFieldType'
      | 'integerFieldType'
      | 'moneyFieldType'
      | 'quantityFieldType'
      | 'textFieldType'
      | 'timeFieldType';
    readonly normalization:
      'none' | 'unicodeCaseFoldNoCompatibilityNormalization';
    readonly required: boolean;
    readonly temporal: {
      readonly precision: 'millisecond' | 'second' | null;
      readonly timezoneSemantics:
        | 'calendarDate'
        | 'localWallTime'
        | 'offsetDateTime'
        | 'utcInstant'
        | null;
    };
    readonly writable: true;
  }[];
  readonly relationInputs: readonly {
    readonly archiveBehavior: 'restrict' | 'retainReference';
    readonly relationId: string;
    readonly required: boolean;
    // Present exactly at the generation-2 versions (v3/v4). A generation-1
    // artifact is still readable, and is refused if it carries the key it never
    // declared.
    readonly targetEntityId?: string;
  }[];
  readonly schemaVersion:
    | 'northstar.module-input-contract/v1'
    | 'northstar.module-input-contract/v2'
    | 'northstar.module-input-contract/v3'
    | 'northstar.module-input-contract/v4';
  readonly systemInput?: RegisteredOperationSystemInput;
  /** Fields a create assigns on the server; none of them is an input. */
  readonly assignedFields?: readonly RegisteredOperationAssignedField[];
  /** ADR-0094: derived targets the server computes on create and update. */
  readonly resolvedValues?: readonly CompiledResolvedValue[];
  readonly quantityEntries?: readonly QuantityEntry[];
  readonly derivedFields?: readonly CompiledDerivedField[];
  /** ADR-0094: fields an update refuses, named for the editor (update only). */
  readonly createOnlyFieldIds?: readonly string[];
  /** ADR-0094: a line write's totalled parent: header lock and maximum. */
  readonly totalledRelations?: readonly CompiledTotalledRelation[];
  /** G16-LINKED-READS-S2: the lines a header write re-derives. */
  readonly headerDependents?: readonly CompiledHeaderDependent[];
  /** PARTS-1: boxes and answers of a part that this company put away. */
  readonly absentInputs?: readonly AbsentInput[];
  readonly writableFieldIds: readonly string[];
}

/** One server-assigned document number: `PREFIX-` plus the sequence's next value. */
export interface RegisteredOperationAssignedField {
  readonly classification: 'INTERNAL' | 'PUBLIC';
  readonly fieldId: string;
  readonly kind: 'documentSequence';
  readonly minimumDigits: number;
  readonly prefix: string;
  readonly sequenceId: string;
  readonly start: number;
  /** NUMBER-OWN-1: the series of an owner's own number; absent, the tenant. */
  readonly scope?: 'tenant' | 'legalEntity';
  /** NUMBER-OWN-1: records without a number get one before this one does. */
  readonly earlier?: 'inOrder';
}

export interface RegisteredOperationSystemInput {
  readonly argumentKey: 'legalEntityId';
  readonly classification: 'INTERNAL';
  readonly immutableAfterCreate: true;
  readonly physicalColumn: 'legal_entity_id';
  readonly required: true;
  readonly valueKind: 'uuid';
}

export interface SemanticOperationResultEnvelope {
  /** The registered operation's committed receipt, visible with its owner. */
  readonly capabilityResult?: ImmutableJsonValue;
  readonly kind: 'semanticOperationResult';
  readonly operationId: string;
  readonly outcome: 'succeeded' | 'unsupported';
  readonly readBack: SemanticRecordDto | null;
  readonly schemaVersion: typeof SEMANTIC_OPERATION_RESULT_VERSION;
  readonly trust: {
    readonly changeDocumentId: string;
    readonly domainEventId: string;
    readonly invocationId: string;
    readonly outboxId: string;
  } | null;
  readonly unsupportedReason: string | null;
  /** GREEN-TAG-1: the record this step opened, in the same commit. */
  readonly opened?: { readonly entityId: string; readonly recordId: string };
}

/** Evaluates the registered permission for the company read under the record lock. */
export type AuthorizeRecordCompany = (
  company: string | null,
) => Promise<string>;

export interface SemanticOperationExecutionRequest {
  /** Recheck the right to see the figures for the company locked by the write. */
  readonly mayReadRuleAmount?: (company: string) => Promise<boolean>;
  readonly authorizeResolvedOverride?: (
    permissionId: string,
    company: string | null,
    epoch: string | null,
  ) => Promise<boolean>;
  /**
   * LOOKUP-KEEP-1: the fields this input empties whose values are withheld
   * from the person. They are left as they are.
   */
  readonly emptiedUnseen?: ReadonlySet<string>;
  readonly channel: TrustedInvocationChannel;
  readonly context: TrustedRequestContext;
  // The generic executor receives transition definitions as well as record
  // definitions: a transition is executed by the same press, not by a
  // registered capability.
  readonly definition:
    | RegisteredRecordOperationDefinition
    | RegisteredTransitionOperationDefinition;
  readonly idempotencyKey: string;
  readonly input: ImmutableJsonValue;
  readonly inputDigest: string;
  readonly parentGuards: readonly SemanticOperationParentGuard[];
  readonly policyVersion: string;
  readonly readBackDefinition: RegisteredQueryDefinition;
  readonly view: IssuedRequestRuntimeView;
  /**
   * ADR-0087: the writer's working company for a company-sourced dateTime
   * field on a shared record type, authorized by this operation's policy.
   */
  readonly dateTimeWorkingCompany?: string;
  /** Record address supplied by a serving entry; the locked owner is still authorized. */
  readonly recordCompanyId?: string;
  /** ROLE-SHARED-1: this press on a shared record is allowed by a tick alone,
   * for this company. The writer asks once the press is decided, has the
   * provider ask it again and keeps the company with the press. */
  readonly rolePress?: () =>
    Readonly<{ tick: PressTick; companyId: string }> | undefined;
  /**
   * LINKED-STEP S1 (A2): the verified reviewed token of a move that declares
   * a step. The serving interpreter verifies it again itself and reads the
   * reviewed steps from it, never from the request body.
   */
  readonly confirmationGrant?: string;
  /** GREEN-TAG-1: the first move of an opened record that the person's yes to
   * the opening step named, so a trusted entry other than the page makes it. */
  readonly namedFirstMove?: true;
  /**
   * DELIVER-UNIT-1: the person's own right to the stock operation of a step
   * whose unit is stock, in the record's company, at this press's epoch.
   */
  readonly authorizeLinkedStock?: (
    stockOperationId: string,
    company: string,
    epoch: string,
  ) => Promise<'allow' | 'deny' | 'epoch'>;
  /**
   * LINKED-STEP-MOVE (note §3.3): the decision a by-hand press of B's move
   * makes -- boundary and B's move permission in B's company -- accepted only
   * when both ALLOW at `epoch` (A's decision epoch). Gateway-supplied.
   */
  readonly authorizeLinkedMove?: (
    operationId: string,
    input: ImmutableJsonValue,
    company: string,
    epoch: string,
  ) => Promise<'allow' | 'deny' | 'epoch'>;
  /**
   * LINKED-STEP-MOVE (note §3.4, amendment 1c): each move step's target, as
   * the gateway admits a by-hand press of it (lifecycle active, precondition
   * admitted, read-back admitted). A step whose target is missing refuses.
   */
  readonly linkedMoveTargets?: readonly LinkedMoveTarget[];
}

/** LINKED-STEP-MOVE: B's move as the gateway admitted it for a step. */
export interface LinkedMoveTarget {
  readonly stepId: string;
  readonly definition: RegisteredTransitionOperationDefinition;
  readonly readBackDefinition: RegisteredQueryDefinition;
  /**
   * BOOKING-EDGES-1: B's other moves into the same state, from the states the
   * step's move does not start from. When the last record that holds B lets
   * go and somebody moved B meanwhile, B comes back by one of these.
   */
  readonly elsewhere?: readonly LinkedMoveElsewhere[];
}
export interface LinkedMoveElsewhere {
  readonly definition: RegisteredTransitionOperationDefinition;
  readonly readBackDefinition: RegisteredQueryDefinition;
  /** False when only a press by hand can do it: it asks for an approval or
   * values, does a step of its own, or this person may not. */
  readonly usable: boolean;
}

export interface RegisteredCapabilityOperationExecutionRequest {
  readonly targetIssuePolicyVersion?: string;
  /**
   * UNIT-STOCK-1 (ruling K1, amendment C): a Hand over or Return whose unit is
   * stock also runs its declared stock operation. Handing over never comes to
   * mean "may move stock": this is the decision a press of that operation makes
   * in the booking's company, at this request's own policy epoch.
   */
  readonly authorizeUnitStock?: (
    company: string,
  ) => Promise<'allow' | 'deny' | 'epoch'>;
  /**
   * BOOKING-EDGES-1: an exchange brings the unit that goes out to the stage of
   * the one that comes back, by that type's own ordinary action, which its
   * review names. This presses it as the person's own press: every permission,
   * rule and receipt of that action, in the one commit the caller holds open.
   */
  readonly pressUnitMove?: (
    operationId: string,
    unitId: string,
    expectedRevision: number,
    company: string,
    idempotencyKey: string,
  ) => Promise<void>;
  /** The first of these actions this person may press, as the review chose. */
  readonly mayPressUnitMove?: (
    operationIds: readonly string[],
    company: string,
  ) => Promise<string | null>;
  /**
   * HIRE-CORRECT-1: the dates of the record that books follow its booking, by
   * that record's own ordinary edit, as the person's own press: every
   * permission, rule and receipt of it, in the one commit the caller holds
   * open. Nothing but these values can be written this way.
   */
  readonly editOwnerDates?: (
    values: Readonly<Record<string, ImmutableJsonValue>>,
    recordId: string,
    expectedRevision: number,
    company: string,
    idempotencyKey: string,
  ) => Promise<void>;
  readonly confirmationGrant?: string;
  readonly authorization: RegisteredCapabilityOperationAuthorization;
  readonly channel: TrustedInvocationChannel;
  readonly context: TrustedRequestContext;
  readonly definition: RegisteredCapabilityOperationDefinition;
  readonly idempotencyKey: string;
  readonly input: ImmutableJsonValue;
  readonly inputDigest: string;
  readonly policyVersion: string;
  readonly policyEvaluatorVersion: typeof SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION;
  readonly readBackDefinition: RegisteredQueryDefinition;
  readonly view: IssuedRequestRuntimeView;
}

export interface RegisteredCapabilityOperationAuthorizationRequest {
  readonly targetIssueSourceRead?: RegisteredQueryDefinition;
  readonly recordCompanyId?: string;
  readonly mayPrepareInCompany: (company: string) => Promise<boolean>;
  readonly idempotencyKey: string;
  readonly context: TrustedRequestContext;
  readonly definition: RegisteredCapabilityOperationDefinition;
  readonly input: ImmutableJsonValue;
  readonly inputDigest: string;
  readonly readBackDefinition: RegisteredQueryDefinition;
  readonly view: IssuedRequestRuntimeView;
}

/** Trusted capability adapters resolve persisted scope before policy decides. */
export interface RegisteredCapabilityOperationAuthorization {
  readonly decisionInput: ImmutableJsonValue;
  readonly legalEntityReadScopeIds: readonly string[];
  readonly readBackArguments: ImmutableJsonValue;
  /** COUNT-ORDER-2: operations whose work this input does as well. The person
   * needs the right to each of them, in the same company. */
  readonly alsoNeeds?: readonly string[];
}

export interface SemanticOperationParentGuard {
  readonly operationId: string;
  readonly parentEntityId: string;
  readonly precondition: Readonly<Record<string, ImmutableJsonValue>>;
}

export interface LineFillRequest {
  readonly binding: LineFillBinding;
  readonly view: IssuedRequestRuntimeView;
  readonly context: TrustedRequestContext;
  readonly recordId: string;
  readonly update: RegisteredRecordOperationDefinition;
  readonly create: RegisteredRecordOperationDefinition;
  readonly readBack: RegisteredQueryDefinition;
  readonly parentGuards: readonly SemanticOperationParentGuard[];
  /** Throws unless the person may fill; else the amounts they may not see. */
  readonly authorize: (company: string) => Promise<readonly string[]>;
}
export interface LineFillPreview {
  readonly rows: readonly {
    values: Readonly<Record<string, ImmutableJsonValue>>;
    relations: Readonly<Record<string, string>>;
  }[];
  readonly input: {
    recordId: string;
    expectedRevision: number;
    arguments: { previewDigest: string };
  };
  /** JOB-GAPS-276: the amounts that stay empty, and why, in words. */
  readonly notes?: readonly string[];
}
/** LINK-START-1: a record the form offers, already chosen, and from where. */
export interface SuggestedLink {
  readonly relationId: string;
  readonly recordId: string;
  readonly from: string;
}
/** CHOICE-MEMORY-1: the same of any field, a link among them. Either `from`, the
 * place it came from, or `told`, what this person may know of the choices. */
export interface SuggestedStart {
  readonly fieldId: string;
  readonly value: ImmutableJsonValue;
  readonly link: boolean;
  readonly from?: string;
  readonly told?: ChosenTold;
  /** FIRST-GUESS-1: nothing was chosen before; why this could be it. */
  readonly guess?: string;
}
/** FIRST-GUESS-1: more than so many values are no list to guess from. */
export const GUESSED_FROM_AT_MOST = 300;
/** FIRST-GUESS-1: a new record of which the form shows blank fields. */
export interface GuessCase {
  readonly operationId: string;
  readonly relations: Readonly<Record<string, string>>;
  readonly values?: Readonly<Record<string, unknown>>;
  /** Of a line: the fields and links of its record, as they are typed. */
  readonly above?: Readonly<Record<string, unknown>>;
  /** Fields that have a proposal already, or that a person left empty. */
  readonly not?: readonly string[];
  /** The fields its form has: a guess for another one nobody would see. */
  readonly shows?: readonly string[];
}
/** FIRST-GUESS-1: never a choice: it has no count, no day and nobody's name. */
export interface GuessedChoice {
  readonly value: ImmutableJsonValue;
  /** Why, in one line. */
  readonly guess: string;
}
export interface GuessQuestion extends Omit<ChoiceQuestion, 'same'> {
  readonly cases: readonly {
    readonly same: ChoiceQuestion['same'][number];
    /** What is known of it, by its label: only what the person of `view` may
     * read. It is told to the model as data. */
    readonly words: Readonly<Record<string, string>>;
  }[];
}
/** What this person may choose: each value with what it is called. */
export type GuessList = readonly {
  readonly value: string;
  readonly label: string;
}[];
export interface GuessAsked {
  readonly list: GuessList;
  /** What of the record may be told, and what it is called. */
  readonly tells: NonNullable<CompiledMemory['guess']>;
}
export interface GuessAsks {
  /** The case, by its place, and the field a guess may be made for. */
  readonly open: readonly {
    readonly at: number;
    readonly fieldId: string;
    readonly entityId: string;
    /** What was forgotten for this case, as a print (`choicePrint`): it is
     * not guessed again. */
    readonly not: readonly string[];
  }[];
  readonly lists: ReadonlyMap<string, GuessAsked>;
}
/** CHOICE-MEMORY-1: what was chosen before for the same values. */
export interface ProposedChoice extends ChosenTold {
  readonly value: ImmutableJsonValue;
  /** The company lets it only be suggested: a person decides. */
  readonly onlySuggested: boolean;
}
export interface ChoiceQuestion {
  readonly entityId: string;
  readonly fieldId: string;
  readonly company: string | null;
  /** One question each: by the ID of every field it goes by, its value. */
  readonly same: readonly Readonly<Record<string, ImmutableJsonValue>>[];
}
/** GOING-OUT-1: a bill that stands between a record and its going out. */
export interface UnpaidBill {
  readonly entityId: string;
  readonly recordId: string;
  /** Its number, or its name while it has none. */
  readonly name: string | null;
  readonly draft: boolean;
}
/**
 * ROLE-SHARED-2: a press that this person's tick opens, as a page draws it: the
 * companies it can be made for, and what it may write. No company: the record
 * is not one company's alone, or not one of theirs.
 */
export interface TickPressOffer extends TickedFields {
  readonly companyIds: readonly string[];
}
/** CURRENCY-1: what a step fills in before it is taken, by field. */
export type StepAnswersGiven = Readonly<Record<string, ImmutableJsonValue>>;
export interface SemanticOperationExecutor {
  /** PARTS-2: of these acts, those that no part keeps from being done in this
   * company; `null`: what they change belongs to none. Reads only. */
  partsStand?(
    request: Pick<SemanticOperationExecutionRequest, 'view' | 'context'>,
    acts: readonly string[],
    company: string | null,
  ): Promise<ReadonlySet<string>>;
  /** ROLE-SHARED-2: in which of these companies the tick opens this press, of
   * this record; and the fields the design keeps from it. Reads only. */
  offerTickPress?(
    request: Pick<SemanticOperationExecutionRequest, 'view' | 'context'> & {
      readonly operationId: string;
      readonly recordId: string | null;
      readonly companyIds: readonly string[];
    },
  ): Promise<{
    readonly companyIds: readonly string[];
    readonly neverFieldIds: readonly string[];
  }>;
  /** RECORD-FOLLOWS-1: the reads and the one commit of a press whose record
   * is followed by others. */
  readonly follows?: FollowHost<IssuedRequestRuntimeView> | undefined;
  /** GREEN-TAG-1: runs a step and the record it opens in one commit. */
  readonly openedRecords?: OpenedRecordHost | undefined;
  previewLineFill?(request: LineFillRequest): Promise<LineFillPreview>;
  /** LINK-START-1: what the form of a new record suggests for the links a
   * person chooses, read by this person's own right. Writes nothing. */
  suggestStarts?(
    request: Pick<SemanticOperationExecutionRequest, 'view' | 'context'> & {
      readonly definition: RegisteredRecordOperationDefinition;
      readonly relations: Readonly<Record<string, string>>;
      readonly values?: Readonly<Record<string, unknown>>;
      /** Of a line: the fields and links of its record, as they are typed. */
      readonly above?: Readonly<Record<string, unknown>>;
      readonly company: string | null;
    },
  ): Promise<readonly SuggestedStart[]>;
  /** CHOICE-MEMORY-1: by the rights of the request; writes nothing. */
  proposeChoices?(
    request: Pick<SemanticOperationExecutionRequest, 'view' | 'context'> &
      ChoiceQuestion,
  ): Promise<readonly (ProposedChoice | null)[]>;
  /** FIRST-GUESS-1: what may be guessed, and from which lists. */
  guessAsks?(
    request: Pick<SemanticOperationExecutionRequest, 'view' | 'context'> & {
      readonly cases: readonly {
        readonly entityId: string;
        /** Absent: every field of the type that lets the form guess. */
        readonly fieldId?: string;
        readonly record: {
          readonly values: Readonly<Record<string, unknown>>;
          readonly links: Readonly<Record<string, string | null>>;
          readonly given?: Readonly<Record<string, unknown>>;
          readonly above?: Readonly<Record<string, unknown>>;
        };
        readonly not?: readonly string[];
        readonly shows?: readonly string[];
      }[];
      readonly company: string | null;
    },
  ): Promise<GuessAsks>;
  askChoicesTogether?(
    request: Pick<SemanticOperationExecutionRequest, 'view' | 'context'> & {
      readonly definition: RegisteredRecordOperationDefinition;
      readonly records: readonly {
        readonly values: Readonly<Record<string, unknown>>;
        readonly links: Readonly<Record<string, string | null>>;
      }[];
      readonly company: string | null;
    },
  ): Promise<void>;
  /**
   * COMPANY-RULES-1: reads what the rules of this action read, in one short
   * read that is over before a rule runs, and asks them. Null where nothing is
   * asked: release verification reads every step as proposed.
   */
  askCompanyRules?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredTransitionOperationDefinition;
    readonly recordId: string;
    readonly company: string;
  }): Promise<AskedRules | null>;
  /** LINKED-STEP S1: read-only; reads A, its link and B's live booking. */
  previewLinkedSteps?(
    request: LinkedStepPreviewRequest,
  ): Promise<LinkedStepPreview>;
  /** CURRENCY-1, RULE-ACCOUNT-1: what a posting rule books on this step, in the sentence
   * that `previewMoveWarnings` says; null where there is none. */
  previewRuleWorth?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: SemanticOperationExecutionRequest['definition'];
    readonly recordId: string;
    readonly company: string;
    /** False for who may not see one of the figures it adds up. */
    readonly amount: boolean;
    /** What the step itself fills in, by field. */
    readonly answers?: StepAnswersGiven;
    /** Only what nobody may book unread: an amount in another currency. */
    readonly abroad?: boolean;
  }): Promise<string | null>;
  /** CREDIT-LIMIT-2: the figures of a move that lets a record through. */
  previewCreditFigures?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredTransitionOperationDefinition;
    readonly recordId: string;
    readonly company: string | null;
  }): Promise<{ readonly sentence: string | null; readonly seen: string }>;
  /** OUTSIDE-1-A4: read-only; the words this move asks a person to agree to
   * for this record and that nobody has agreed to yet. */
  previewWords?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredTransitionOperationDefinition;
    readonly recordId: string;
    readonly company: string | null;
  }): Promise<readonly WordsAsked[]>;
  /** BOOKING-EDGES-1: read-only; what the owner wants the person warned of
   * before this move, as sentences the person may read. */
  previewMoveWarnings?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: SemanticOperationExecutionRequest['definition'];
    readonly recordId: string;
    readonly company: string | null;
    /** The moves its linked steps make on the linked record. */
    readonly linkedMoveTargets: readonly LinkedMoveTarget[];
    /** CURRENCY-1: a posting rule books on this step; `amount` is false for who
     * may not see one of the figures it adds up. */
    readonly booksByRule?: {
      readonly amount: boolean;
      readonly answers?: StepAnswersGiven;
    };
    /** STANDING-YES-1: nobody reads it, so what stops no act is left out: what is
     * billed so far, and that an app made the record. */
    readonly nobodyReads?: true;
  }): Promise<readonly string[]>;
  /** BOOKING-EDGES-1: read-only; what the owner's own rules refuse this move
   * for as the record stands now, in the words of the refusal; or null. */
  previewMoveRefusal?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredTransitionOperationDefinition;
    readonly recordId: string;
    readonly company: string;
  }): Promise<string | null>;
  /** OUTSIDE-1-A2: read-only; what these actions ask of this record and how
   * each thing stands, as this person may be told; null: they may not read it. */
  whatIsNeeded?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definitions: readonly RegisteredTransitionOperationDefinition[];
    readonly entityId: string;
    readonly recordId: string;
    readonly company: string | null;
  }): Promise<readonly StepNeeds[] | null>;
  /** GOING-OUT-1: read-only; the bills of this record that are in draft or
   * still owe, by what this person may read; none where they may not. */
  previewUnpaid?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly entityId: string;
    readonly recordId: string;
    readonly company: string;
  }): Promise<readonly UnpaidBill[]>;
  /** STEPS-2: whether an approval covers the action and its figures now. */
  ownApprovalStands?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredTransitionOperationDefinition;
    readonly input: Readonly<Record<string, ImmutableJsonValue>>;
    readonly company: string;
  }): Promise<boolean>;
  /** STEPS-2, S1: what this record's own presses posted and still stands. */
  readStepPostings?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly entityId: string;
    readonly recordId: string;
  }): Promise<readonly StepPosting[]>;
  /** LINKED-STEP S1: the runs a linked record shows, under its own read. */
  readLinkedStepRuns?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly operationId: string;
    readonly recordId: string;
    /** HIRE-CORRECT-1: `recordId` is the record that pressed them, and this
     * its link to the one they were done on: only its own are answered. */
    readonly through?: string;
  }): Promise<readonly LinkedStepRunLine[]>;
  executeLineFill?(
    request: LineFillRequest,
    confirmation: SemanticOperationRequestEnvelope,
    channel: TrustedInvocationChannel,
  ): Promise<SemanticOperationResultEnvelope>;
  executeWithRecordCompany?(
    request: SemanticOperationExecutionRequest,
    authorize: AuthorizeRecordCompany,
  ): Promise<SemanticOperationResultEnvelope>;
  /**
   * CHANGE-ACT: `run` sets one link of a saved record because an action asked
   * for it, and says what that found. It only fills in an empty link: what the
   * link named before, and what was made for that one, is changed on the page of
   * the record alone, which shows all of it first.
   */
  fillAskedLink?<T>(
    link: {
      readonly operationId: string;
      readonly recordId: string;
      readonly target: string;
    },
    run: () => Promise<T>,
  ): Promise<T | 'there' | 'other'>;
  /** STEPS-1 (c): runs the work as `runTogether` would, and undoes it whole. */
  rehearseTogether?<T>(
    context: TrustedRequestContext,
    attemptId: string,
    work: () => Promise<T>,
    /** LOST-SAYS-1: as long as a confirmation may take. */
    patient?: boolean,
  ): Promise<T>;
  /**
   * STEPS-2 (a): locks everything the list touches, in the order the action
   * itself takes it, and compares it with what was reviewed, before a step
   * writes ahead of the action. `done`: this very press was carried out before.
   */
  openStepList?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredTransitionOperationDefinition;
    readonly recordId: string;
    readonly expectedRevision: number;
    readonly idempotencyKey: string;
    readonly steps: readonly {
      readonly compiled: CompiledLinkedStep;
      readonly reviewed: ReviewedStep;
    }[];
  }): Promise<'new' | 'done'>;
  /** DROP-SHIP-1: the two halves of this press, or null for an ordinary one.
   * `open`: inside the press's own unit of work, everything both halves touch
   * is locked first; `done` says that this very press was carried out before. */
  readPairedPress?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly operationId: string;
    readonly recordId: string;
    readonly company: string;
    /** Whether a refusal may name the customer's record and item. */
    readonly named: boolean;
    readonly open?: { readonly idempotencyKey: string };
  }): Promise<PairedPress | 'done' | null>;
  /** LINES-FOLLOW-1: what goes back when this write lowers a line below what
   * is out, or null. `open`: inside the press's own unit of work, everything
   * the returns and the line touch is locked first. */
  readLinePutBack?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredOperationDefinition;
    readonly input: Readonly<Record<string, unknown>>;
    /** The company the page is about, or null; the line's own one decides. */
    readonly company: string | null;
    /** Whether the person may prepare and confirm a return there, too. */
    readonly mayPutBack: (company: string) => Promise<boolean>;
    readonly chosen?: LinePutBackChoice;
    readonly open?: { readonly idempotencyKey: string };
  }): Promise<LinePutBackPlan | 'done' | null>;
  /** STEPS-1 (c): what the engine action pressed under this key just drafted. */
  readStepDraft?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly step: CompiledLinkedStep;
    readonly requestKey: string;
    /** The press that carries the list: its key and its action. */
    readonly press: { readonly key: string; readonly operationId: string };
    readonly result: SemanticOperationResultEnvelope;
    /** STEPS-2: the record a posting step posted. */
    readonly posted?: string;
  }): Promise<StepDraft>;
  /**
   * STEPS-1: the revision of the record an engine action drafts from, as the
   * steps before it left it; for a repeated press, the one it was asked with.
   */
  stepRevision?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly step: CompiledLinkedStep;
    readonly recordId: string;
    readonly reviewedRevision: number;
    readonly requestKey: string;
  }): Promise<number | null>;
  /**
   * LOST-UNIT-1B: what a step without a button of its own sends, worked out
   * when its turn comes, in the list's own commit; null when this very press
   * was carried out before.
   */
  pressStep?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly step: CompiledLinkedStep;
    readonly recordId: string;
    readonly requestKey: string;
    readonly press: { readonly key: string; readonly operationId: string };
    readonly given: Readonly<Record<string, ImmutableJsonValue>>;
    /** The moment the person read (`PressStepAnswer.moment`). */
    readonly moment?: string;
    /** BILL-FIRST-1: the record the action is on, when a step made `recordId`. */
    readonly pressedRecordId?: string;
  }): Promise<PressStepAnswer | null>;
  /** BILL-FIRST-1: a record that a step posts and that no step made. */
  standingRecord?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly step: CompiledLinkedStep;
    readonly recordId: string;
  }): Promise<StepDraft>;
  /** LOST-SAYS-1: what this very press did when it was carried out before;
   * null when it was not. */
  carriedOut?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly steps: readonly CompiledLinkedStep[];
    readonly recordId: string;
    readonly press: { readonly key: string; readonly operationId: string };
  }): Promise<(PressCarriedOut & { readonly company: string | null }) | null>;
  /** LOST-UNIT-1B: all that the last press of an action did and that stands. */
  takeBackPlan?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly step: CompiledLinkedStep;
    readonly recordId: string;
    readonly press: { readonly key: string; readonly operationId: string };
    /** LOST-UNIT-2: whether this person may read records of a type here: a
     * refusal names an invoice, a credit or a payment to nobody else. */
    readonly mayRead: (entityId: string, company: string) => Promise<boolean>;
  }): Promise<TakeBackPlan | null>;
  /** LOST-UNIT-1B: the locks of both opposite entries, before the first. */
  planTakeBack?(
    view: IssuedRequestRuntimeView,
    context: TrustedRequestContext,
    plan: TakeBackPlan,
  ): Promise<void>;
  /** The words of a refusal of the plan of an undo, or null. */
  takeBackRefusal?(error: unknown): string | null;
  /**
   * STEPS-1 (c): runs one step of `runTogether`'s work under a request of its
   * own, in the same commit and without a savepoint.
   */
  withStepRequest?<T>(
    view: IssuedRequestRuntimeView,
    requestId: string,
    run: (step: IssuedRequestRuntimeView) => Promise<T>,
  ): Promise<T>;
  /** CREDIT-PART-1: runs the work as one commit, all or nothing. */
  runTogether?<T>(
    context: TrustedRequestContext,
    attemptId: string,
    work: () => Promise<T>,
  ): Promise<T>;
  /**
   * READ-SCOPE-1: whether every one of these records meets its conditions for
   * the signed-in person. One that does not exist does not.
   */
  ownsRecords?(request: OwnedRecordsRequest): Promise<boolean>;
  /** Whether what is done here is one of several steps that go together. */
  insideSteps?(): boolean;
  /** The companies in which a record with this ID stands; none: nowhere. */
  recordCompanies?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly entityId: string;
    readonly recordId: string;
  }): Promise<readonly string[]>;
  execute(
    request: SemanticOperationExecutionRequest,
  ): Promise<SemanticOperationResultEnvelope>;
  recordNonAccepted(
    request: SemanticOperationNonAcceptedRequest,
  ): Promise<void>;
}

export interface OwnedRecordsRequest {
  readonly view: IssuedRequestRuntimeView;
  readonly context: TrustedRequestContext;
  readonly records: readonly {
    readonly recordId: string;
    readonly plans: readonly OwnRecordsPlan[];
  }[];
}

const RECORD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
/** CLOCKS-1: what goes with a Clock in: work that was named, or the day. */
interface ClockStarts {
  readonly named?: {
    readonly rule: NonNullable<TimeClockClockBinding['named']>;
    /** The record the work belongs to, and what the person called it. */
    readonly on: string;
    readonly text: string;
  };
}
/** Null for every clock without such a choice: it is pressed as before. */
function clockStarts(
  view: IssuedRequestRuntimeView,
  clock: TimeClockOperationBinding,
  requestInput: unknown,
): ClockStarts | null {
  if (clock.operation !== 'clockIn' || clock.day) return null;
  const input = isRecord(requestInput) ? requestInput.input : undefined;
  const asked = isRecord(input) ? input.named : undefined;
  if (clock.named && isRecord(asked) && Object.keys(input!).length === 1) {
    const { on, text } = asked;
    if (typeof on === 'string' && typeof text === 'string')
      return { named: { rule: clock.named, on, text: text.trim() } };
  }
  return dayStartOf({ operations: readPinnedOperationCatalog(view) })
    ? {}
    : null;
}
/** A step that opens a record; `stepId`: it is a step of the pressed action. */
interface OpeningStep {
  readonly step: RegisteredOperationDefinition;
  readonly opens: OpenedRecordDefinition;
  readonly stepId?: string;
  /** EXCHANGE-ASKS-1: the record the exchange itself is written down as. */
  readonly written?: ExchangeRecord;
}

/** The records a step opens by itself: its own, and the one an exchange is
 * written down as. */
const ownOpenings = (
  step: RegisteredOperationDefinition,
): readonly OpeningStep[] => {
  const written = exchangeAsksOf(step)?.record;
  return step.lifecycle !== 'active'
    ? []
    : [
        ...(step.opens ? [{ step, opens: step.opens }] : []),
        ...(written ? [{ step, opens: exchangeOpens(written), written }] : []),
      ];
};
/** What the record of an exchange takes from the press. */
const writtenBy = (
  record: ExchangeRecord,
  input: Readonly<Record<string, unknown>>,
): ExchangeWritten => {
  const args = isRecord(input.arguments) ? input.arguments : {};
  const text = (value: unknown) => (typeof value === 'string' ? value : null);
  return {
    record,
    replacementId: String(args.replacementResourceId),
    effectiveAt: text(args.effectiveAt),
    reason: text(args.reason),
  };
};

/** DROP-SHIP-1: a confirmed press of two halves, apart from what it told. */
interface PairedAsked {
  readonly request: SemanticOperationRequestEnvelope;
  readonly own: Record<string, ImmutableJsonValue>;
  readonly told: string;
  readonly recordId: string;
  readonly company: string;
}

/** Presentation values and grant arguments are produced by one governed read. */
const reviewedGrant = Symbol('server-prepared review');

/** CHANGE-ACT: a link that an action asks for, by the operation that sets it. */
export type AskedLink = Extract<
  CompiledMoveCondition,
  { readonly kind: 'textGiven' }
> & {
  readonly link: {
    readonly operationId: string;
    readonly targetEntityId: string;
  };
};
export const askedLinksOf = (effect: unknown): readonly AskedLink[] =>
  (
    (
      effect as
        { readonly conditions?: readonly CompiledMoveCondition[] } | undefined
    )?.conditions ?? []
  ).filter(
    (one): one is AskedLink =>
      one.kind === 'textGiven' && one.link !== undefined,
  );
interface AskedLinkGiven {
  readonly asked: AskedLink;
  readonly target: string;
}
/** Of these, the ones this press brings. One left empty stays as it is. */
function askedLinksGiven(
  definition: RegisteredOperationDefinition,
  requestInput: unknown,
): readonly AskedLinkGiven[] {
  if (definition.effect.kind !== 'transitionStateEffect') return [];
  const asked = askedLinksOf(definition.effect);
  const input = isRecord(requestInput) ? requestInput.input : undefined;
  const given = isRecord(input) ? input.arguments : undefined;
  if (!asked.length || !isRecord(given)) return [];
  return asked.flatMap((one) => {
    const target = given[one.fieldId];
    if (target === undefined) return [];
    if (typeof target !== 'string' || !isUuid(target))
      throw new MalformedSemanticOperationRequestError(
        'a link that an action asks for names one record',
      );
    return [{ asked: one, target }];
  });
}
const askedLinkRefusal = (message: string) =>
  Object.assign(new Error(message), {
    code: 'MODULE_TRANSITION_GUARD_REFUSED',
  });
export interface OperationReview {
  readonly input: Record<string, ImmutableJsonValue>;
  readonly summary: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
  /** AI-WARNS-1: what the company wants a person to read before this. Its text
   * says it too; only `withWarnings` writes them, `readByAPerson` decides. */
  readonly warnings?: readonly string[];
  /** REPEAT-BILL-1: the total an issue books, for a review of several. */
  readonly money?: { readonly currency: string; readonly total: string };
  /** CREDIT-PART-1: the summary names credit of the customer on no invoice, so
   * no words after it suggest a refund as if none had been given. */
  readonly otherCreditNamed?: true;
  /** CURRENCY-1: a figure that is most likely a slip of the pen: a page asks
   * whether it is right before it offers the yes. */
  readonly lookAgain?: string;
  /** CURRENCY-1: what the paper is worth in the currency of the books, in a
   * sentence, for a press that shows no summary of its papers. */
  readonly worth?: string;
  /** CUSTOMER-TERMS-1: when it is due and who said it, for the person who
   * issues it. A list tells the date among its own facts instead: the approver
   * may not be allowed to read who said it, and the total did not change. */
  readonly dueWords?: string;
  /** LOST-SAYS-1: a cell that this very action writes on each line of the
   * record, by the line's ID: the tax code that the company's rules give it. */
  readonly lineCells?: LineCells;
}
/** One field of the lines of a record, with its value on each. */
export interface LineCells {
  readonly fieldId: string;
  readonly values: Readonly<Record<string, string>>;
}

export function requiresIssueReview(
  view: IssuedRequestRuntimeView,
  operationId: string,
): boolean {
  const definition = readPinnedOperationCatalog(view).find(
    (op) => op.operationId === operationId,
  );
  if (definition && declaresLinkedStep(definition)) return true;
  return (
    !!definition &&
    isRegisteredCapabilityOperation(definition) &&
    (declaresJournalCostObject(definition) ||
      declaresDocumentStock(definition) ||
      reviewsStockTransfer(definition) ||
      reviewsRecognition(definition) ||
      (!!definition.openItem &&
        (isOpenItemIssue(definition.openItem) ||
          isOpenItemIssueApply(definition.openItem) ||
          isOpenItemTargetIssue(definition.openItem))))
  );
}

/**
 * LINKED-STEP S1: a move whose compiled effect carries a linked step. Its
 * grant is only ever a reviewed one (`prepareMoveReview`), never ordinary.
 */
export function declaresLinkedStep(
  definition: RegisteredOperationDefinition,
): definition is RegisteredTransitionOperationDefinition & {
  readonly effect: { readonly linkedSteps: readonly CompiledLinkedStep[] };
} {
  return (
    definition.effect.kind === 'transitionStateEffect' &&
    'linkedSteps' in definition.effect &&
    Array.isArray(definition.effect.linkedSteps) &&
    definition.effect.linkedSteps.length > 0
  );
}

/** LINKED-STEP S1: whether the pinned move declares a linked step (doors). */
export function moveDeclaresLinkedStep(
  view: IssuedRequestRuntimeView,
  operationId: string,
): boolean {
  const definition = readPinnedOperationCatalog(view).find(
    (op) => op.operationId === operationId,
  );
  return !!definition && declaresLinkedStep(definition);
}

/** STEPS-1: which record the steps of a move are on, for the pages that lead to
 * its review: never “it links to” of a step on the record itself. */
export function linkedStepWhere(
  steps: readonly Pick<CompiledLinkedStep, 'relationId'>[],
): string {
  const own = steps.filter(({ relationId }) => relationId === undefined);
  return own.length === 0
    ? 'a step on the record it links to'
    : own.length < steps.length
      ? 'steps on the record itself and on one it links to'
      : 'a step on the record itself';
}
export function moveLinkedStepWhere(
  view: IssuedRequestRuntimeView,
  operationId: string,
): string {
  const definition = readPinnedOperationCatalog(view).find(
    (op) => op.operationId === operationId,
  );
  return linkedStepWhere(
    definition && declaresLinkedStep(definition)
      ? definition.effect.linkedSteps
      : [],
  );
}

/** DELIVER-UNIT-1: what a hand-over or return step moves in stock, and the
 * released read a person's own grant opens each named record with. */
export interface LinkedStepStock extends UnitStockMove {
  /** The stock operation, whose own right the person needs. */
  readonly operationId: string;
  /** The unit's own number, when its item is followed by one. */
  readonly number?: string;
}

/** One step's read-only review: what the person sees above the button. */
export interface LinkedStepReviewLine {
  readonly stepId: string;
  readonly operationId: string;
  readonly targetEntityId: string;
  readonly targetRecordId: string | null;
  /**
   * handOver / alreadyOut (S1), return / alreadyReturned (S2): the step can
   * run; otherwise why not (no token).
   */
  readonly outcome:
    | 'handOver'
    | 'alreadyOut'
    | 'return'
    | 'alreadyReturned'
    | LinkedStepRefusal;
  /** The step's booking operation: Hand over (`start`) or Return (S2). */
  readonly operation?: 'start' | 'return';
  readonly resourceRecordId?: string | null;
  readonly agreed?: { readonly start: string; readonly end: string } | null;
  readonly handedOverBy?: string | null;
  /** The hand-over person's name (staff account), when they have one. */
  readonly handedOverByName?: string | null;
  readonly handedOverAt?: string | null;
  /** The reviewing person's name: who the step will record. */
  readonly viewerName?: string | null;
  /** For a stopped step: the latest booking's state in that role, if any. */
  readonly latestState?: string | null;
  /** S2 already returned: who returned it and when (its return row). */
  readonly returnedBy?: string | null;
  readonly returnedByName?: string | null;
  readonly returnedAt?: string | null;
  /** DELIVER-UNIT-1: only for a unit that is stock; null when it left before
   * its role moved stock, so its return moves none. */
  readonly stock?: LinkedStepStock | null;
  /** The stage or state in which the unit may not leave, and who has it there;
   * a record this person may not read has no ID. */
  readonly kept?: {
    readonly fieldId: string;
    readonly value: string;
    readonly heldBy: readonly {
      readonly entityId: string;
      readonly recordId: string | null;
    }[];
  };
  /** When the unit's use starts or ends: the moment it is now, in the
   * company's calendar zone, or the time the person stated. */
  readonly moment?: {
    readonly now: string;
    readonly zone: string | null;
    readonly stated: string | null;
    /** How many days back its role takes a time; null: none may be stated. */
    readonly lateDays: number | null;
  };
  /** Other booked units of the linked record that this step leaves as they
   * are: still to be handed over, or still out. */
  readonly leaves?: readonly {
    readonly entityId: string;
    readonly recordId: string;
  }[];
  /** The record a Return also opens, and the operations that add it and its
   * lines, each of which needs the person's own right. */
  readonly opening?: {
    readonly entityId: string;
    readonly operationIds: readonly string[];
    readonly moves: readonly string[];
    /** Set when this person may not: the step then cannot be confirmed. */
    readonly denied?: true;
  };
  /** The booking's own code for why it is refused, which has its sentence. */
  readonly engineCode?: string;
  /** The stock engine's own sentence, when the review ran the step. */
  readonly message?: string;
  /** LOST-SAYS-1: of `tryAgain`: what ended it, where nothing changed. */
  readonly passing?: PassingCause;
}

/**
 * LINKED-STEP-MOVE: one move step's review line. `move` / `alreadyMoved`
 * can run; otherwise why not (no token). B's state is shown only under the
 * viewer's read of B (amendment 5); otherwise the line is `unavailable`.
 */
export interface LinkedMoveReviewLine {
  readonly kind: 'move';
  readonly stepId: string;
  readonly operationId: string;
  readonly targetEntityId: string;
  readonly targetRecordId: string | null;
  readonly outcome:
    | 'move'
    | 'alreadyMoved'
    | 'stillHeld'
    | 'letGo'
    | 'goesOn'
    | LinkedStepRefusal;
  /** BOOKING-EDGES-1 (`letGo`): why B stays where it is. `free` = it can be
   * booked there; `byHand` = `operationId` is the move a person presses on
   * it; `noMove` = its design has no move from there to `toStateId`. */
  readonly stays?: 'free' | 'byHand' | 'noMove';
  /** BOOKING-EDGES-1: the other records that hold B: why it stays
   * (`stillHeld`), why this one cannot take it again (`wrongState`), or with
   * whom it has B from then on. Each with its ID only where the viewer may
   * read it. */
  readonly heldBy?: readonly {
    readonly entityId: string;
    readonly recordId: string | null;
  }[];
  /** STEPS-1 (d): the action goes on when the linked record refuses it. */
  readonly whenRefused?: 'goOn';
  /** COMPANY-RULES-1: a company rule asks for this step. */
  readonly asked?: true;
  readonly fromStateId?: string;
  readonly toStateId?: string;
  /** B's current state, when the viewer may read B. */
  readonly currentStateId?: string | null;
  /** STEPS-1: the rule's own sentence, when the review ran the move. */
  readonly message?: string;
  readonly passing?: PassingCause;
}

/** STEPS-1 (c): called inside the rehearsal, while the draft is there to read. */
/** Its lines, when it drew any: an approver of what is posted reads them too. */
export type DescribeStepDraft = ((
  draft: StepDraft,
) => Promise<StepDraftLines | undefined>) & {
  /** LOST-SAYS-1: the list is run once more: what was drawn so far is gone. */
  readonly restart?: () => void;
  /** LOST-SAYS-1: what a later step writes on lines that were drawn empty. */
  readonly fill?: (cells: LineCells) => void;
};

/**
 * STEPS-1 (c): one engine action's review line. `run`: its own checks let it,
 * found by running the whole list and undoing it; `drafted` then names the
 * record it would make or add to. Otherwise why not (no token).
 */
export interface LinkedActionReviewLine {
  readonly kind: 'action';
  readonly stepId: string;
  readonly operationId: string;
  readonly targetEntityId: string;
  readonly targetRecordId: string | null;
  readonly outcome: 'run' | LinkedStepRefusal;
  /** Clocking out: since when the person is clocked in here. */
  readonly clockedInAt?: string;
  /** STEPS-2 (a): the field it sets, and the value the person reads and gives. */
  readonly sets?: {
    readonly fieldId: string;
    readonly value: string | boolean;
    readonly today?: true;
  };
  /** STEPS-2 (b), (c): the step whose slip or invoice it posts. */
  readonly madeBy?: string;
  /** What its button's own review says: read before the yes, and bound. */
  readonly figures?: StepFigures;
  /** What the action says beside its draft (lines it leaves out). */
  readonly notes?: readonly string[];
  /** The action's own refusal, for the page to put in words. */
  readonly refusal?: unknown;
  /** LOST-UNIT-2: every action that was to be done here, of an undo that a
   * part refused. */
  readonly needs?: readonly string[];
  readonly passing?: PassingCause;
  /** LOST-SAYS-1: it finds nothing to do, and the action goes on without it. */
  readonly nothing?: true;
  /** Its lines stand already on a draft: one this list posts (`here`), or one
   * that it leaves as it is (`apart`). */
  readonly onDraft?: 'here' | 'apart';
  /** What it adds goes onto a draft that stood before this action. */
  readonly joins?: true;
}

/** STEPS-1 (c): a draft an action step made, read while the list runs. */
export interface StepDraft {
  readonly stepId: string;
  /** The record type it made, or added lines to; null: it drafts nothing. */
  readonly entityId: string | null;
  readonly recordIds: readonly string[];
  /** Of what is stored in it, without numbers and times given at the press. */
  readonly digest: string;
  /** The same request did this before: what stands there now is not compared. */
  readonly before?: true;
  /** LOST-UNIT-1B: there was nothing for it to do, and the action goes on. */
  readonly nothing?: true;
  /** LOST-SAYS-1: the draft its lines stand on already, when that is why. */
  readonly onDraft?: string;
  /** LOST-SAYS-1: the record it added to was there before this action. */
  readonly joins?: true;
  /** STEPS-2: the company of the one record made, and its day there. */
  readonly company?: string;
  readonly day?: string | null;
}

/** LOST-UNIT-1B: the input of a step, and what the person reads of it. */
/** LOST-SAYS-1: what a press did that was carried out before. */
export interface PressCarriedOut {
  /** The steps that did something, in their order, with what each said. */
  readonly done: readonly {
    readonly stepId: string;
    readonly result: ImmutableJsonValue;
  }[];
  /** When and by which action it was taken back since, in words. */
  readonly takenBack?: string;
}
export interface PressStepAnswer {
  /** Null: it is done already, so its button is not pressed (RENT-STOPS-1). */
  readonly input: Record<string, ImmutableJsonValue> | null;
  /** Of what the person read; the yes binds it. */
  readonly digest: string;
  /** In the review. A record stands as `‹type ID›`; the page names it to who
   * may open it. */
  readonly notes: readonly string[];
  /** After the press, without any record's name. */
  readonly done?: readonly string[];
  /** The moment it counts to. The yes uses the one the person read, so a clock
   * that goes on meanwhile changes nothing. */
  readonly moment?: string;
  /** LOST-UNIT-2: the lot or serial number of the one the line is about. */
  readonly takes?: string;
}
interface TakenBack {
  readonly operationId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly expectedRevision: number;
}
/** LOST-UNIT-1B: what one press did, with the buttons that undo it. */
export interface TakeBackPlan {
  readonly digest: string;
  readonly company: string;
  readonly invoices: readonly (TakenBack & { readonly number: string })[];
  readonly slips: readonly {
    readonly entityId: string;
    readonly recordId: string;
    readonly draftOperationId: string;
    readonly confirmOperationId: string;
    readonly transactionId: string;
    /** "serial number S-1", of each piece that has one. */
    readonly numbers?: readonly string[];
  }[];
  readonly moves: readonly (TakenBack & { readonly label: string })[];
  readonly removes: readonly TakenBack[];
  /** STAGE-BILLS-1: what is said of the drafts among them. */
  readonly says?: readonly string[];
  readonly loss?: {
    readonly operationId: string;
    readonly expectedRevision: number;
    readonly unit: { readonly entityId: string; readonly recordId: string };
    readonly arguments: Readonly<Record<string, ImmutableJsonValue>>;
  };
  /** LOST-SAYS-1: which records stay as that press left them, in words. */
  readonly stays?: readonly string[];
}

/** COMPANY-RULES-1: a record that a rule's step made once, and that stands. */
export interface RaisedBefore {
  readonly stepId: string;
  readonly operationId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly asked: boolean;
  /** What its button copied, from the pressed record's field to its own. */
  readonly copies: readonly { readonly from: string; readonly to: string }[];
}

export interface LinkedStepPreview {
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly lines: readonly LinkedStepReviewLine[];
  /** LINKED-STEP-MOVE: one line per move step (beside the hand-over lines). */
  readonly moveLines?: readonly LinkedMoveReviewLine[];
  /** STEPS-1 (c): one line per engine action. */
  readonly actionLines?: readonly LinkedActionReviewLine[];
  /** STEPS-1: the step IDs in the order they run, when there is a list. */
  readonly order?: readonly string[];
  /** Present only when every step can run: the reviewed `linkedSteps`. */
  readonly linkedSteps?: readonly ReviewedEntry[];
  /** COMPANY-RULES-1: what the rules of the action read and answered. */
  readonly asked?: AskedRules;
  /** COMPANY-RULES-1: records an earlier press made for a rule's step and that
   * still stand, whether the rule asks for one now (`asked`) or not. */
  readonly raised?: readonly RaisedBefore[];
  /**
   * ONE-DOOR-1: the move itself needs an approval and none covers the record
   * and its step as they are now. No `linkedSteps`, so no token.
   */
  readonly needsApproval?: true;
  /** STEPS-1 (c): the action's own move refused in the rehearsal: its error. */
  readonly stopped?: unknown;
}

/** STEPS-2, S1: what one press of an action posted and still stands, in the
 * order it was posted. */
export interface StepPosting {
  readonly operationId: string;
  readonly posted: readonly {
    /** DELIVER-UNIT-1: a unit handed over with its stock, or taken back; the
     * record is the one whose booking it is. */
    readonly kind: 'taken' | 'issued' | 'moved' | 'handedOver' | 'returned';
    readonly entityId: string;
    readonly recordId: string;
  }[];
}

/**
 * One linked-step run as the linked record (B) shows it: which record A's
 * move did it, who handed over and when. Read under B's own read permission.
 */
export interface LinkedStepRunLine {
  readonly stepId: string;
  readonly aRecord: string;
  readonly aOperation: string;
  readonly bRecord: string;
  readonly outcome:
    'handedOver' | 'alreadyOut' | 'returned' | 'alreadyReturned';
  /** Who and when the booking event was recorded (hand-over or return row). */
  readonly handedOverBy: string;
  readonly handedOverByName: string | null;
  readonly handedOverAt: string;
  readonly humanId: string;
  readonly humanName: string | null;
  readonly createdAt: string;
  /** HIRE-CORRECT-1: when that hand-over or return was taken back. */
  readonly takenBackAt?: string;
}

/** The channels a person reviews a linked step through (note Q10). */
export const LINKED_STEP_REVIEW_CHANNELS: ReadonlySet<string> = new Set(['UI']);

export interface LinkedStepPreviewRequest {
  readonly view: IssuedRequestRuntimeView;
  readonly context: TrustedRequestContext;
  readonly definition: RegisteredTransitionOperationDefinition;
  readonly recordId: string;
  readonly company: string;
  /** LINKED-STEP-MOVE: each move step's admitted target (note §3.4). */
  readonly linkedMoveTargets?: readonly LinkedMoveTarget[];
  /** COMPANY-RULES-1: what the rules of the action answered. */
  readonly asked?: AskedRules;
  /** DELIVER-UNIT-1: when its units left or came back, if the person says so. */
  readonly stated?: StatedMoment;
}

/** DELIVER-UNIT-1: a time a person states for the units an action hands over
 * or takes back, as the booking's own button takes it, with its note. */
export interface StatedMoment {
  /** UTC, to the millisecond that stock keeps. */
  readonly at: string;
  readonly reason: string | null;
}

export interface UseReviewRequest {
  readonly view: IssuedRequestRuntimeView;
  readonly context: TrustedRequestContext;
  readonly definition: RegisteredCapabilityOperationDefinition;
  readonly input: ImmutableJsonValue;
  readonly company: string;
}

export interface IssueReviewRequest {
  readonly targetIssueSourceRead?: RegisteredQueryDefinition;
  readonly application?: TargetIssueApplication;
  /** MONEY-TO-BANK-1: the cash account the person picked, by its ID. */
  readonly cashAccount?: string;
  /** CURRENCY-1: what the bank shows there, where that account is in another
   * currency than the paper. */
  readonly cashMoved?: string;
  /** PREPAID-SPREAD-1: the bill whose remaining months are booked now. */
  readonly endsRecord?: string;
  /** CREDIT-FREES-1: whether what a credit takes back whole is billed again;
   * "ask" is a page that can put the question. */
  readonly creditAgain?: CreditAgainAnswer;
  readonly view: IssuedRequestRuntimeView;
  readonly context: TrustedRequestContext;
  readonly definition: RegisteredCapabilityOperationDefinition;
  readonly readBackDefinition: RegisteredQueryDefinition;
  readonly recordId: string;
  readonly company: string;
}

/** UNIT-STOCK-2: a stock-linked Hand over, Return or Exchange, reviewed before
 * it runs. */
export interface UnitStockPreviewRequest {
  readonly view: IssuedRequestRuntimeView;
  readonly context: TrustedRequestContext;
  readonly definition: RegisteredCapabilityOperationDefinition;
  readonly recordId: string;
  readonly bookingId: string;
  readonly company: string;
  /** UNIT-EXCHANGE-1: the other unit, chosen for an exchange. */
  readonly replacementResourceId?: string;
  /** HIRE-CORRECT-1: what a correction would put right. */
  readonly correction?: UseCorrection;
}
/** HIRE-CORRECT-1: what is put right of a unit's last use: that its last
 * hand-over or return did not take place, or another time for one of them. */
export interface UseCorrection {
  readonly takeBack?: true;
  /** Another moment of the hand-over, or of the return. */
  readonly start?: string;
  readonly end?: string;
}
/** A record the review names, and the released read a person's own grant opens. */
export interface UnitStockRecord {
  readonly entityId: string;
  readonly queryId: string;
  readonly recordId: string;
}
export interface UnitStockMove {
  readonly quantity: string;
  readonly unit: string;
  readonly item: UnitStockRecord;
  readonly from: UnitStockRecord;
  readonly to: UnitStockRecord;
}
export interface UnitStockPreview extends UnitStockMove {
  /** UNIT-EXCHANGE-1: the other unit's movement, beside the one coming back. */
  readonly goesOut?: UnitStockMove;
  /** HIRE-CORRECT-1: the stretches of time in which stock counts it somewhere
   * else after a correction; an open one lasts. The places above are those of
   * the first. */
  readonly stretches?: readonly {
    readonly counted: 'out' | 'back';
    readonly from: string;
    readonly until: string | null;
  }[];
  /** What the confirmed input carries: another item or place is refused. */
  readonly arguments: Readonly<Record<string, string>>;
}

/**
 * RENTAL-FORMS-1: what one confirmed step of a Task would do, worked out by
 * its own executor and shown on the Task's review. It mints no grant and
 * writes nothing; the step's own confirmation decides again.
 */
export interface TaskStepPreviewRequest {
  readonly view: IssuedRequestRuntimeView;
  readonly context: TrustedRequestContext;
  readonly definition: RegisteredCapabilityOperationDefinition;
  readonly readBackDefinition: RegisteredQueryDefinition;
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly company: string;
  /**
   * PRICE-FORMS-2: the request key of an earlier try of this step whose
   * outcome is not known. When that try did commit, the answer is null.
   */
  readonly retryOf?: string;
  /** COUNT-BOOKS-1: what was typed for `asks`, by its id. */
  readonly answers?: Readonly<Record<string, string>>;
}
/**
 * START-UNDO-1: what taking a press back would do now: a refusal in words, or
 * the actions to press, in their order. `digest` is what the person read; the
 * same plan, read again under the locks, has to give it.
 */
export interface PressUndoPlan {
  readonly refusal: string | null;
  /** The pressed record's own, as it is stored. */
  readonly company: string;
  readonly revision: number;
  readonly records: readonly {
    readonly entityId: string;
    readonly recordId: string;
    readonly revision: number;
    readonly operationId: string;
  }[];
  /** The pressed record's own way back, for an action that moved it. */
  readonly back: { readonly operationId: string } | null;
  readonly digest: string;
}
/** The executor's part: it reads, and writes the receipt of what was done. */
export interface TakeBackHost {
  plan(
    request: Pick<
      TaskStepPreviewRequest,
      'view' | 'context' | 'definition' | 'recordId'
    >,
  ): Promise<PressUndoPlan | null>;
  /** Runs the undo's own operation, whose receipt names `plan` as done. */
  record<T>(plan: PressUndoPlan, run: () => Promise<T>): Promise<T>;
}
/** LINES-MOVE-1: the holds a line had before it was moved, each with its reason
 * then, and those that the move itself added. */
export interface LineHoldsBefore {
  readonly before: readonly {
    readonly id: string;
    readonly reason: string | null;
  }[];
  readonly added: readonly string[];
}
/**
 * LINES-MOVE-1: what moving chosen lines would do now: a refusal in words, or
 * the new record to make, and the edit of each line that takes it there.
 * `digest` is what the person read; the same plan, read again under the locks,
 * has to give it.
 */
export interface LineMovePlan {
  readonly refusal: string | null;
  /** The pressed record's own, as it is stored. */
  readonly company: string;
  readonly revision: number;
  /** The other record; null for one that is made. */
  readonly other: {
    readonly recordId: string;
    readonly revision: number;
  } | null;
  readonly create: {
    readonly operationId: string;
    readonly values: Readonly<Record<string, ImmutableJsonValue>>;
    readonly relations: Readonly<Record<string, string>>;
  } | null;
  readonly deeds: readonly {
    readonly operationId: string;
    readonly entityId: string;
    readonly recordId: string;
    readonly revision: number;
    readonly relationId: string;
    readonly from: string;
    /** Null: the record that is made. */
    readonly to: string | null;
    /** On the way back: what is held for the line, as it was before. */
    readonly holds?: LineHoldsBefore | undefined;
    /** What the edit is given, whole. */
    readonly input: Readonly<Record<string, ImmutableJsonValue>>;
  }[];
  /** The record that a move made, archived by the way back. */
  readonly retire: {
    readonly operationId: string;
    readonly recordId: string;
  } | null;
  /** Every action the yes presses, each with a right of its own. */
  readonly needs: readonly string[];
  readonly digest: string;
}
/** What the page offers before anything is chosen. */
export interface LineMoveOffer {
  readonly revision: number;
  readonly lines: readonly {
    readonly id: string;
    readonly label: string;
    /** Why it cannot be moved now. */
    readonly stop: string | null;
  }[];
  readonly records: readonly { readonly id: string; readonly label: string }[];
  /** What a new one is called at first; null: it is not asked for. */
  readonly name: string | null;
  readonly back: { readonly label: string } | null;
}
/** The executor's part: it reads, and writes the receipt of what was done. */
export interface LineMoveHost {
  plan(
    request: Pick<
      TaskStepPreviewRequest,
      'view' | 'context' | 'definition' | 'recordId'
    > & { readonly input: unknown },
  ): Promise<LineMovePlan | null>;
  /** Around the ordinary edit of one line: only here its record changes.
   * `all`: with the last one, every line of the move. */
  moving<T>(
    deed: LineMovePlan['deeds'][number] & { readonly to: string },
    all: LineMovePlan['deeds'] | null,
    run: () => Promise<T>,
  ): Promise<T>;
  /** The record of the plan as it now stands. */
  revisionOf(
    request: Pick<TaskStepPreviewRequest, 'view' | 'context' | 'definition'>,
    recordId: string,
  ): Promise<number>;
  record<T>(plan: LineMovePlan, to: string, run: () => Promise<T>): Promise<T>;
}
export type TaskStepPreview =
  | ({
      readonly kind: 'preview';
      /** START-UNDO-1: the actions its yes presses as well, each with a right
       * of its own: without one of them the person reads so instead. */
      readonly needs?: readonly string[];
      /** COUNT-BOOKS-1: keys the confirmed input carries beside the record,
       * so the yes is bound to what this says. */
      readonly carries?: Readonly<Record<string, ImmutableJsonValue>>;
    } & Omit<OperationReview, 'input'>)
  | {
      readonly kind: 'refused';
      readonly message: string;
      /** COUNT-BOOKS-1: what a person has to say before it can be worked out. */
      readonly asks?: readonly {
        readonly id: string;
        readonly label: string;
      }[];
      /** LINES-MOVE-1: the lines and records to choose from. */
      readonly lineMove?: LineMoveOffer;
      /** COUNT-ORDER-2: what this person may press instead, right there. */
      readonly ways?: readonly StepWayOut[];
    };
/** A way out of a refused step: a press of its own that the page draws as a
 * button. It asks its rights again and is judged as any other press. */
export interface StepWayOut {
  readonly label: string;
  readonly operationId: string;
  readonly input: Readonly<Record<string, ImmutableJsonValue>>;
  /** Other actions whose right it needs; offered only to who has them all. */
  readonly needs?: readonly string[];
  /** What the page says when it is done. */
  readonly done: string;
}

/** BOOKING-EDGES-1: the stage the unit that goes out in an exchange takes over,
 * the one into which the record's own action put the first, and the action
 * that brings it there. */
export interface ExchangeStage {
  readonly entityId: string;
  readonly fromStateId: string;
  readonly toStateId: string;
  /** Where the first one is by now, whoever moved it since. */
  readonly firstStateId: string | null;
  /** Null: no ordinary action goes that way, so the exchange is refused. */
  readonly operationId: string | null;
  /** Every ordinary action that goes that way. */
  readonly operationIds?: readonly string[];
  /** The action that goes that way but cannot be pressed inside an exchange:
   * it needs an approval, asks for values or does a step of its own. */
  readonly notHere?: string;
  /** This person may not press it. */
  readonly denied?: true;
  /** What the owner's rules on that action warn of for this unit. */
  readonly warnings?: readonly string[];
  /** What they refuse it for, in their own words. */
  readonly refusal?: string;
}

/** Exact-ID registration for capability-backed O1 execution. */
export interface RegisteredCapabilityOperationExecutor {
  readonly capabilityId: string;
  /** The installed executor opts in only when all of its effects and reads
   * join the importing host's writer context. */
  readonly joinsRecordWriterContext?: true;
  /** CREDIT-PART-1: it can be one of several steps a person confirmed at
   * once (`invokeTogether`), its approval bound to their one commit. */
  readonly joinsConfirmedSteps?: true;
  prepareIssueReview?(request: IssueReviewRequest): Promise<OperationReview>;
  /** CURRENCY-1: what a use of a payment, or taking it off, gains or loses in
   * the currency of the books, in a sentence; nothing in home money. */
  reviewUse?(request: UseReviewRequest): Promise<string>;
  /** CURRENCY-1: for an operation without a review of its own: the one a record
   * in another currency gets, or null. Its yes is given to that input. */
  reviewWorth?(
    request: Omit<IssueReviewRequest, 'readBackDefinition'>,
  ): Promise<OperationReview | null>;
  /** BILL-ACCOUNT-1: read-only; null for who may not issue there. */
  lineAccounts?(
    request: Pick<
      IssueReviewRequest,
      'view' | 'context' | 'definition' | 'company'
    >,
  ): Promise<readonly LineAccountOffer[] | null>;
  /** The lines of a draft that must say one first, in words. */
  lineAccountsToChoose?(
    request: Pick<
      IssueReviewRequest,
      'view' | 'context' | 'definition' | 'company' | 'recordId'
    >,
  ): Promise<string | null>;
  /** STEPS-2 (c): for whom and dated when, through the person's own reads.
   * Told and bound by a list that issues; it decides nothing. */
  describeIssued?(
    request: Pick<
      IssueReviewRequest,
      'view' | 'readBackDefinition' | 'recordId' | 'company'
    > & { readonly tells: IssuedFacts },
  ): Promise<IssuedInvoice>;
  /** UNIT-STOCK-2: read-only; null when this press moves no stock. */
  /** GOING-OUT-1: read-only; why nothing may go out of this record now. */
  previewGoingOut?(request: {
    readonly view: IssuedRequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredCapabilityOperationDefinition;
    readonly recordId: string;
    readonly company: string;
  }): Promise<string | null>;
  previewUnitStock?(
    request: UnitStockPreviewRequest,
  ): Promise<UnitStockPreview | null>;
  /** BOOKING-EDGES-1: read-only; null when an exchange moves no stage. */
  previewExchangeStage?(
    request: UnitStockPreviewRequest,
  ): Promise<ExchangeStage | null>;
  previewTaskStep?(
    request: TaskStepPreviewRequest,
  ): Promise<TaskStepPreview | null>;
  readonly takeBack?: TakeBackHost;
  readonly lineMove?: LineMoveHost;
  /** COUNT-BOOKS-1: see the gateway's own `showsFiguresFirst`. */
  showsFiguresFirst?(
    request: Omit<TaskStepPreviewRequest, 'recordId' | 'expectedRevision'> & {
      readonly recordId: string | null;
    },
  ): Promise<boolean>;
  /** A binary publication is available only inside its issued staging call. */
  resolveStagedOperation?(
    view: IssuedRequestRuntimeView,
    operationId: string,
  ): RegisteredCapabilityOperationDefinition | undefined;
  prepareAuthorization(
    request: RegisteredCapabilityOperationAuthorizationRequest,
  ): Promise<RegisteredCapabilityOperationAuthorization>;
  execute(
    request: RegisteredCapabilityOperationExecutionRequest,
  ): Promise<SemanticOperationResultEnvelope>;
}

export interface SemanticOperationNonAcceptedRequest {
  readonly channel: TrustedInvocationChannel;
  readonly context: TrustedRequestContext;
  readonly failureCode: string;
  readonly operationId: string;
  readonly outcome: 'DENIED' | 'FAILED';
  readonly policyDecision: 'ALLOW' | 'DENY';
  readonly policyVersion: string;
  readonly view: IssuedRequestRuntimeView;
  /**
   * LINKED-STEP-MOVE (amendment 14, fix round 1 item 4): a refused linked
   * step's trace on A -- its step, reason and the linked operation.
   */
  readonly failureDetails?: Readonly<Record<string, string>>;
}

export interface TrustedSemanticOperationInvocation {
  readonly channel: TrustedInvocationChannel;
  readonly recordCompanyId?: string;
  /** GREEN-TAG-1: the opened record the person's yes named. */
  readonly opening?: ConfirmedOpening;
  /** RECORD-FOLLOWS-1: a digest of what the person read this press does to
   * the records that follow. It opens nothing: the press compares it. */
  readonly follows?: string;
  /** LINES-FOLLOW-1: what the person chose to put back with this change of a
   * line. It opens nothing: each return runs with its own right. */
  readonly putBack?: LinePutBackChoice;
  /**
   * ROLE-SHARED-1: this is a person's own press on a page that names the company
   * it is for, so a tick of their role may open it (`issueTickPress`). Every
   * press made inside another one, by an import, the assistant or an automation
   * has an invocation of its own without this.
   */
  readonly tickCompanyId?: string;
  /** CLOSE-LIST-1: the lists a person goes past with this press, and why. Only a
   * page says it; what is pressed inside another press has none. */
  readonly readyPast?: readonly GonePast[];
}

export interface RegisteredOperationPreconditionEvaluation {
  readonly outcome: 'holds' | 'refused' | 'unsupported';
}

/**
 * One evaluator for compiled operation preconditions over a canonical record
 * image. Surfaces use it only to decide whether to offer a command; executors
 * still evaluate the same contract against authoritative stored state.
 */
export function evaluateRegisteredOperationPrecondition(
  precondition: Readonly<Record<string, ImmutableJsonValue>>,
  image: Readonly<Record<string, ImmutableJsonValue>>,
  /**
   * BOOKING-SLOT-UI-3 (T5): an offer reads a page image that may not carry
   * every field the precondition compares. With `absentUnknown`, a failing
   * evaluation that read an absent value is `unsupported` (not provable on
   * this image), never `refused`. Executors leave it off: their image is the
   * stored row, where an absent value is a fact.
   */
  options: { readonly absentUnknown?: boolean } = {},
): RegisteredOperationPreconditionEvaluation {
  try {
    let readAbsent = false;
    const receipt = inspectPredicateForExecution(precondition, {
      bindingPosition: 'operationPrecondition',
      resolveComparison: (comparison) => {
        const resolved = resolveOperationComparisonAgainstImage(
          comparison,
          image,
        );
        if (resolved.presence === 'absent') readAbsent = true;
        return resolved;
      },
    });
    return Object.freeze({
      outcome:
        receipt.outcome !== 'evaluated'
          ? 'unsupported'
          : receipt.result
            ? 'holds'
            : readAbsent && options.absentUnknown
              ? 'unsupported'
              : 'refused',
    });
  } catch {
    return Object.freeze({ outcome: 'unsupported' });
  }
}

interface ConfirmationGrantClaims {
  readonly reviewedInput?: Record<string, ImmutableJsonValue>;
  readonly grantId: string | null;
  readonly releaseFence: number;
  readonly environmentId: string;
  readonly expectedRevision: number | null;
  readonly inputDigest: string;
  readonly operationId: string;
  readonly principalId: string;
  readonly releaseContentHash: string;
  readonly releaseId: string;
  readonly schemaVersion: 'northstar.semantic-operation-confirmation-grant/v1';
  readonly targetRecordId: string;
  readonly tenantId: string;
}

/**
 * TASKS-SURVIVE-2: what a stored confirmation grant row binds beyond the
 * tenant, environment and person the store matched it on. A row is keyed by
 * sha256 of the page token; the store never sees the token itself.
 */
export interface StoredConfirmationGrantClaims {
  readonly releaseId: string;
  readonly releaseContentHash: string;
  readonly releaseFence: number;
  readonly operationId: string;
  readonly targetRecordId: string;
  readonly expectedRevision: number | null;
  readonly inputDigest: string;
  readonly reviewedInput?: Record<string, ImmutableJsonValue>;
  readonly grantId: string | null;
}

/**
 * TASKS-SURVIVE-2 (S2a, rulings 1 and 9): rendered grants are stored rows.
 * `issue` runs on the approval issuer login only; `read` on the runtime login,
 * returning a row only for this view's tenant, environment, person and (staff)
 * session while it is unexpired by the store's own clock.
 */
export interface ConfirmationGrantStore {
  issue(
    view: IssuedRequestRuntimeView,
    tokenDigest: Buffer,
    claims: StoredConfirmationGrantClaims,
  ): Promise<void>;
  read(
    view: IssuedRequestRuntimeView,
    tokenDigest: Buffer,
  ): Promise<StoredConfirmationGrantClaims | undefined>;
}

/** LOST-UNIT-1B: room for a list of ten steps, each with its digest and IDs. */
const CONFIRMATION_TOKEN_LIMIT = 8192;
/** What a proof is bound to beside its claims: the yes, the proposal and the lease. */
const standingProofOf = ({
  authorityId,
  leaseToken,
  work,
}: StandingAuthorityClaim): string =>
  `${STANDING_PROOF_PREFIX}${authorityId}/${work}/${leaseToken}/`;
const STORED_GRANT_PREFIX = 'g2.';
/** STANDING-YES-1: no yes of a person: the proof of one use of a standing yes. */
const STANDING_PROOF_PREFIX = 'sy~';
const STORED_GRANT_PATTERN = /^g2\.[A-Za-z0-9_-]{43}$/u;

/** A rendered page token is a stored grant (`g2.`), never an in-memory HMAC. */
export function isStoredConfirmationGrant(token: string): boolean {
  return STORED_GRANT_PATTERN.test(token);
}

/** Server-owned authority for trusted channel attribution and signed grants. */
export class SemanticOperationMediationAuthority {
  constructor(
    private readonly singleUseCapabilities: ReadonlySet<string> = new Set(),
    private readonly storedGrants?: {
      readonly store: ConfirmationGrantStore;
      /** S2b: rendered grants become rows. Off: accept rows, issue HMAC. */
      readonly issue: boolean;
    },
  ) {}
  readonly #confirmationKey = randomBytes(32);
  /**
   * Ruling 4: a stored grant is read once per request, at the gateway (or the
   * page that reads a reviewed input), and every later verify of the same
   * view reads these claims without a second store read.
   */
  readonly #resolvedGrants = new WeakMap<
    IssuedRequestRuntimeView,
    Map<string, ConfirmationGrantClaims>
  >();

  /**
   * Read a `g2.` page token's row once for this view. Any other token, or no
   * store, is left to the synchronous verify. A missing row records nothing:
   * the verify then refuses it as an invalid grant.
   */
  async resolveConfirmationGrant(
    view: IssuedRequestRuntimeView,
    token: string | null | undefined,
  ): Promise<void> {
    assertRequestRuntimeView(view);
    if (
      !token ||
      !this.storedGrants ||
      !isStoredConfirmationGrant(token) ||
      this.#resolvedGrants.get(view)?.has(token)
    )
      return;
    const row = await this.storedGrants.store.read(
      view,
      storedGrantDigest(token),
    );
    if (!row) return;
    const claims: ConfirmationGrantClaims = Object.freeze({
      ...(row.reviewedInput ? { reviewedInput: row.reviewedInput } : {}),
      grantId: row.grantId,
      releaseFence: row.releaseFence,
      environmentId: view.environmentId,
      expectedRevision: row.expectedRevision,
      inputDigest: row.inputDigest,
      operationId: row.operationId,
      principalId: view.principalId,
      releaseContentHash: row.releaseContentHash,
      releaseId: row.releaseId,
      schemaVersion: 'northstar.semantic-operation-confirmation-grant/v1',
      targetRecordId: row.targetRecordId,
      tenantId: view.tenantId,
    });
    if (!isConfirmationGrantClaims(claims)) return;
    let resolved = this.#resolvedGrants.get(view);
    if (!resolved) {
      resolved = new Map();
      this.#resolvedGrants.set(view, resolved);
    }
    resolved.set(token, claims);
  }

  /**
   * S2b (ruling 2): the one call a page makes before it renders a grant it
   * issued in this request. With issuing on, the grant's claims are written
   * as a row by the approval issuer and the page gets `g2.<token>`; a write
   * that fails throws (the review is refused), never falls back to the HMAC.
   * With issuing off the HMAC token is returned unchanged.
   */
  async renderConfirmationGrant(
    view: IssuedRequestRuntimeView,
    token: string,
  ): Promise<string> {
    assertRequestRuntimeView(view);
    if (token.startsWith(STANDING_PROOF_PREFIX))
      throw new SemanticOperationConfirmationGrantError(
        'the proof of a standing yes is for no page',
      );
    if (!this.storedGrants?.issue) return token;
    const claims = this.#verifiedClaims(token, view);
    if (
      claims.tenantId !== view.tenantId ||
      claims.environmentId !== view.environmentId ||
      claims.principalId !== view.principalId
    )
      throw new SemanticOperationConfirmationGrantError(
        'confirmation grant belongs to another request identity',
      );
    const secret = randomBytes(32).toString('base64url');
    const rendered = `${STORED_GRANT_PREFIX}${secret}`;
    await this.storedGrants.store.issue(view, storedGrantDigest(rendered), {
      releaseId: claims.releaseId,
      releaseContentHash: claims.releaseContentHash,
      releaseFence: claims.releaseFence,
      operationId: claims.operationId,
      targetRecordId: claims.targetRecordId,
      expectedRevision: claims.expectedRevision,
      inputDigest: claims.inputDigest,
      ...(claims.reviewedInput ? { reviewedInput: claims.reviewedInput } : {}),
      grantId: claims.grantId,
    });
    return rendered;
  }
  readonly #issuedInvocations = new WeakMap<object, IssuedRequestRuntimeView>();

  issueInvocation(
    view: IssuedRequestRuntimeView,
    channel: TrustedInvocationChannel,
    recordCompanyId?: string | null,
    opening?: ConfirmedOpening,
    follows?: string,
    putBack?: LinePutBackChoice,
  ): TrustedSemanticOperationInvocation {
    assertRequestRuntimeView(view);
    if (!isInvocationChannel(channel)) {
      throw new SemanticOperationInvocationContextError(
        'semantic operation channel is not supported',
      );
    }
    const invocation = Object.freeze({
      // STANDING-YES-1: whatever the caller says, no person did it on a page.
      channel: leasedAsk(trustedContextForRequestRuntimeView(view))
        ? ('SYSTEM' as const)
        : channel,
      ...(recordCompanyId ? { recordCompanyId } : {}),
      ...(opening ? { opening } : {}),
      ...(follows ? { follows } : {}),
      ...(putBack ? { putBack } : {}),
    });
    this.#issuedInvocations.set(invocation, view);
    return invocation;
  }

  /** ROLE-SHARED-1: a page's own press by a tick, for the company it names. */
  issueTickPress(
    view: IssuedRequestRuntimeView,
    tickCompanyId: string,
  ): TrustedSemanticOperationInvocation {
    assertRequestRuntimeView(view);
    const invocation = Object.freeze({ channel: 'UI' as const, tickCompanyId });
    this.#issuedInvocations.set(invocation, view);
    return invocation;
  }

  /** CLOSE-LIST-1: the same invocation of a page, going past these lists. */
  goingPast(
    view: IssuedRequestRuntimeView,
    invocation: TrustedSemanticOperationInvocation,
    readyPast: readonly GonePast[],
  ): TrustedSemanticOperationInvocation {
    if (
      this.#issuedInvocations.get(invocation) !== view ||
      invocation.channel !== 'UI'
    )
      throw new SemanticOperationInvocationContextError(
        'only a page goes past what a press waits for',
      );
    const past = Object.freeze({ ...invocation, readyPast });
    this.#issuedInvocations.set(past, view);
    return past;
  }

  /** Doors without a review renderer cannot mint a grant for an Issue. */
  issueOrdinaryGrant(
    view: IssuedRequestRuntimeView,
    operationId: string,
    input: ImmutableJsonValue,
  ): string {
    if (requiresIssueReview(view, operationId))
      throw new SemanticOperationConfirmationRequiredError(operationId);
    return this.issueConfirmationGrant(view, operationId, input);
  }

  reviewedInput(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    token: string,
  ) {
    const claims = this.#verifiedClaims(token, view);
    const input = claims.reviewedInput;
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (!definition || !input || input.recordId !== recordId)
      throw new SemanticOperationConfirmationStaleError(operationId);
    this.assertConfirmationGrant(view, definition, input, token);
    return input;
  }

  /** BOOKS-IN-1: the yes to turning one posted journal back, also where its lines
   * carry marks, whose Post wants a review of its own. The review of this act is
   * `ledger_turn_back_review`: its digest over every line and the day is part of
   * the input, and the ledger compares it before it posts the opposite. For
   * another engine's paper, or without that digest, no grant is given. */
  issueTurnBackGrant(
    view: IssuedRequestRuntimeView,
    operationId: string,
    input: {
      readonly recordId: string;
      readonly expectedRevision: number;
      readonly arguments: {
        readonly reversalDigest: string;
        readonly reverseOn: string;
      };
    },
  ): string {
    const { reversalDigest, reverseOn, ...more } = input.arguments;
    if (
      !this.#postsJournal(view, operationId) ||
      Object.keys(more).length > 0 ||
      !/^[0-9a-f]{64}$/u.test(reversalDigest) ||
      !/^\d{4}-\d{2}-\d{2}$/u.test(reverseOn)
    )
      throw new SemanticOperationConfirmationRequiredError(operationId);
    return this.issueConfirmationGrant(view, operationId, input, reviewedGrant);
  }

  /** BOOKS-IN-1: the yes to one journal whose lines carry marks, or to balances
   * that are brought in or taken back, inside a press whose own yes covers it. Its
   * review is the ledger's (`ledger_manual_review`, `ledger_opening_review`): the
   * digest over its lines and all they were held against is the whole of the
   * input, and the ledger compares it before it posts. Reading a review gives no
   * grant and stores none. */
  issueJournalGrant(
    view: IssuedRequestRuntimeView,
    operationId: string,
    input: ImmutableJsonValue,
  ): string {
    const given = isRecord(input) ? input.arguments : undefined;
    const digests = isRecord(given) ? given : {};
    if (
      !this.#postsJournal(view, operationId) ||
      ![
        'postingDigest',
        'openingDigest',
        // A month of old books: also where every account stands at its end, and
        // the balances its list was held against. Never one without the other.
        'held openingDigest stood',
        'openingBackDigest',
      ].includes(Object.keys(digests).sort().join(' ')) ||
      Object.values(digests).some(
        (digest) =>
          typeof digest !== 'string' || !/^[0-9a-f]{64}$/u.test(digest),
      )
    )
      throw new SemanticOperationConfirmationRequiredError(operationId);
    return this.issueConfirmationGrant(view, operationId, input, reviewedGrant);
  }

  /** The ledger's own Post of a journal, and nothing that another engine posts. */
  #postsJournal(view: IssuedRequestRuntimeView, operationId: string): boolean {
    const definition = readPinnedOperationCatalog(view).find(
      (operation) => operation.operationId === operationId,
    );
    return (
      definition !== undefined &&
      isRegisteredCapabilityOperation(definition) &&
      'documentPosting' in definition &&
      definition.documentPosting?.engine === JOURNAL_ENGINE &&
      !declaresLinkedStep(definition)
    );
  }

  issueConfirmationGrant(
    view: IssuedRequestRuntimeView,
    operationId: string,
    input: ImmutableJsonValue,
    reviewed?: typeof reviewedGrant,
  ): string {
    assertRequestRuntimeView(view);
    // SCHED-3A (BILL-RUN read, change 13): this token is a person's yes, signed
    // with the server's own key. With nobody present there is none to sign.
    // DOOR-1: nor does a program ever say yes for a person.
    // STANDING-YES-1: one use of a standing yes gets a proof of its own kind, and
    // only for an operation of the act that was signed.
    const context = trustedContextForRequestRuntimeView(view);
    const { kind } = whoActs(context);
    const standing = leasedAsk(context);
    if (
      kind === 'program' ||
      (kind === 'scheduledRun' && !standing?.operations?.includes(operationId))
    )
      throw new SemanticOperationConfirmationRequiredError(operationId);
    const definition = readPinnedOperationCatalog(view).find(
      (operation) => operation.operationId === operationId,
    );
    if (
      !definition ||
      definition.lifecycle !== 'active' ||
      definition.confirmation !== 'humanRequired'
    ) {
      throw new SemanticOperationConfirmationGrantError(
        'confirmation grant requires an active human-confirmed operation',
      );
    }
    if (
      isRegisteredCapabilityOperation(definition) &&
      (declaresJournalCostObject(definition) ||
        reviewsStockTransfer(definition) ||
        declaresDocumentStock(definition) ||
        isOpenItemTargetIssue(definition.openItem)) &&
      reviewed !== reviewedGrant
    )
      throw new SemanticOperationConfirmationRequiredError(operationId);
    // LINKED-STEP S1 (note §3.7): the one chokepoint. A move with a linked
    // step is not a registered capability operation, so this sits outside
    // that guard; every door meets it.
    if (declaresLinkedStep(definition) && reviewed !== reviewedGrant)
      throw new SemanticOperationConfirmationRequiredError(operationId);
    const binding = operationTargetBinding(input);
    const claims: ConfirmationGrantClaims = Object.freeze({
      ...(reviewed === reviewedGrant && isRecord(input)
        ? { reviewedInput: input as Record<string, ImmutableJsonValue> }
        : {}),
      grantId:
        (declaresLinkedStep(definition) && reviewed === reviewedGrant) ||
        (isRegisteredCapabilityOperation(definition) &&
          (definition.stockBinding !== undefined ||
            declaresDocumentStock(definition) ||
            // COUNT-BOOKS-1: the stored yes names the confirmation it was.
            postsStockDifference(definition) ||
            this.singleUseCapabilities.has(
              definition.effect.capability.targetId,
            )))
          ? randomUUID()
          : null,
      releaseFence: view.pointer.fence,
      environmentId: view.environmentId,
      expectedRevision: binding.expectedRevision,
      inputDigest: digestOperationInput(inputWithPast(operationId, input)),
      operationId,
      principalId: view.principalId,
      releaseContentHash: view.release.contentHash,
      releaseId: view.release.releaseId,
      schemaVersion: 'northstar.semantic-operation-confirmation-grant/v1',
      targetRecordId: binding.targetRecordId,
      tenantId: view.tenantId,
    });
    const payload = Buffer.from(canonicalJson(claims)).toString('base64url');
    const signature = createHmac('sha256', this.#confirmationKey)
      .update(standing ? `${standingProofOf(standing)}${payload}` : payload)
      .digest('base64url');
    return `${standing ? STANDING_PROOF_PREFIX : ''}${payload}.${signature}`;
  }

  assertInvocation(
    view: IssuedRequestRuntimeView,
    invocation: TrustedSemanticOperationInvocation,
  ): void {
    if (this.#issuedInvocations.get(invocation) !== view) {
      throw new SemanticOperationInvocationContextError(
        'semantic operation invocation must be issued at a trusted entry',
      );
    }
  }

  assertConfirmationGrant(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
    input: ImmutableJsonValue,
    token: string | null,
  ): string | undefined {
    if (definition.confirmation === 'none') {
      if (token !== null) {
        throw new SemanticOperationConfirmationGrantError(
          'confirmation grant is not accepted for this operation',
        );
      }
      return;
    }
    if (token === null) {
      throw new SemanticOperationConfirmationRequiredError(
        definition.operationId,
      );
    }
    const claims = this.#verifiedClaims(token, view);
    const binding = operationTargetBinding(input);
    if (
      claims.schemaVersion !==
        'northstar.semantic-operation-confirmation-grant/v1' ||
      claims.tenantId !== view.tenantId ||
      claims.environmentId !== view.environmentId ||
      claims.principalId !== view.principalId ||
      claims.releaseFence !== view.pointer.fence ||
      claims.releaseId !== view.release.releaseId ||
      claims.releaseContentHash !== view.release.contentHash ||
      claims.operationId !== definition.operationId ||
      claims.targetRecordId !== binding.targetRecordId ||
      claims.expectedRevision !== binding.expectedRevision ||
      claims.inputDigest !==
        digestOperationInput(inputWithPast(definition.operationId, input))
    ) {
      throw new SemanticOperationConfirmationStaleError(definition.operationId);
    }
    return claims.grantId ?? undefined;
  }

  #verifiedClaims(
    token: string,
    view: IssuedRequestRuntimeView,
  ): ConfirmationGrantClaims {
    if (token.startsWith(STORED_GRANT_PREFIX)) {
      const stored = this.#resolvedGrants.get(view)?.get(token);
      if (!stored)
        throw new SemanticOperationConfirmationGrantError(
          'confirmation grant is expired or unknown',
        );
      return stored;
    }
    // STANDING-YES-1: a proof counts only where this request is that very use.
    const proof = token.startsWith(STANDING_PROOF_PREFIX);
    const standing = leasedAsk(trustedContextForRequestRuntimeView(view));
    if (proof !== (standing !== null))
      throw new SemanticOperationConfirmationGrantError(
        'confirmation grant belongs to another kind of request',
      );
    const [payload, signature, extra] = (
      proof ? token.slice(STANDING_PROOF_PREFIX.length) : token
    ).split('.');
    if (
      !payload ||
      !signature ||
      extra !== undefined ||
      token.length > CONFIRMATION_TOKEN_LIMIT
    ) {
      throw new SemanticOperationConfirmationGrantError(
        'confirmation grant has an invalid envelope',
      );
    }
    const expected = createHmac('sha256', this.#confirmationKey)
      .update(standing ? `${standingProofOf(standing)}${payload}` : payload)
      .digest();
    let received: Buffer;
    try {
      received = Buffer.from(signature, 'base64url');
    } catch {
      throw new SemanticOperationConfirmationGrantError(
        'confirmation grant signature is invalid',
      );
    }
    if (
      received.byteLength !== expected.byteLength ||
      !timingSafeEqual(received, expected)
    ) {
      throw new SemanticOperationConfirmationGrantError(
        'confirmation grant signature is invalid',
      );
    }
    let claims: unknown;
    try {
      claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      throw new SemanticOperationConfirmationGrantError(
        'confirmation grant payload is invalid',
      );
    }
    if (!isConfirmationGrantClaims(claims)) {
      throw new SemanticOperationConfirmationGrantError(
        'confirmation grant claims are invalid',
      );
    }
    return claims;
  }
}

/**
 * REPEAT-BILL-1 (ADR-0073, "One step that needs a person"): a run under a live
 * standing authority may carry out ONE operation nobody confirms, the Generate
 * charges of a record type whose release says that its drafts are prepared. It
 * drafts and never posts. Every other operation a person confirms stays refused
 * for a run, and the authority, its list and its company are asked as always.
 */
function preparedByRun(
  view: IssuedRequestRuntimeView,
  definition: RegisteredOperationDefinition,
  token: string | null,
): boolean {
  const who = whoActs(trustedContextForRequestRuntimeView(view));
  if (token !== null || who.kind !== 'scheduledRun') return false;
  // STANDING-YES-1: one use of a standing yes brings a proof of its own kind.
  if (who.claim.work.startsWith('ask:')) return false;
  return (
    isRegisteredCapabilityOperation(definition) &&
    definition.effect.capability.targetId === BILLING_GENERATE_CAPABILITY &&
    preparedGenerates(view.projections.surface.payload).includes(
      definition.operationId,
    )
  );
}

export class MalformedSemanticOperationRequestError extends Error {
  readonly code = 'MALFORMED_SEMANTIC_OPERATION_REQUEST' as const;
  override readonly name = 'MalformedSemanticOperationRequestError';
}

export class MalformedPinnedOperationCatalogError extends Error {
  readonly code = 'MALFORMED_PINNED_OPERATION_CATALOG' as const;
  override readonly name = 'MalformedPinnedOperationCatalogError';
}

export class SemanticOperationInvocationContextError extends Error {
  readonly code = 'SEMANTIC_OPERATION_INVOCATION_CONTEXT_INVALID' as const;
  override readonly name = 'SemanticOperationInvocationContextError';
}

// The posting engine refused an expense against received stock. This is
// display data only, with no operation input or confirmation grant.
export class ReceiptCostRefusal extends Error {
  override readonly name = 'ReceiptCostRefusal';
  constructor(
    reason: string,
    readonly cost?: {
      readonly currency: string;
      readonly amount: string;
      readonly lines: number;
    },
  ) {
    super(reason);
  }
}

/** One cash account a person may pick for a posting. */
export interface CashAccountChoice {
  readonly accountId: string;
  readonly code: string;
  readonly label: string;
  /** CURRENCY-1: the one it is in, for a company with other currencies. */
  readonly currency?: string;
  /** CURRENCY-1: that is not the currency of the books. */
  readonly abroad?: boolean;
}

/**
 * MONEY-TO-BANK-1: the posting moves cash and this company has several cash
 * accounts, so a person must pick one; none is ever picked for them. It keeps
 * the ledger's own refusal, so a caller that cannot ask still refuses.
 */
export class CashAccountChoiceNeeded extends Error {
  override readonly name = 'CashAccountChoiceNeeded';
  readonly code = 'P0001' as const;
  constructor(
    reason: string,
    readonly choices: readonly CashAccountChoice[],
    /** The currency of the paper. */
    readonly currency?: string,
  ) {
    super(reason);
  }
}

export type CreditAgainAnswer = VoidAgain | 'ask';
/**
 * CREDIT-FREES-1: the credit takes back all of these billed lines, so a person
 * says whether they are billed again. Only thrown to a page that asks.
 */
export class CreditAgainChoiceNeeded extends Error {
  override readonly name = 'CreditAgainChoiceNeeded';
  readonly code = 'P0001' as const;
  constructor(
    readonly invoiceEntityId: string,
    readonly invoiceId: string,
    readonly lineIds: readonly string[],
    /** What earlier credits took of them, in words; empty for nothing. */
    readonly earlier: string,
  ) {
    super('openItem.creditAgainOpen');
  }
}

/** PREPAID-SPREAD-1: a bill whose cost still has months to book. */
export interface SpreadCost {
  readonly recordId: string;
  /** The bill, what is left and until when, in words. */
  readonly words: string;
}
/**
 * PREPAID-SPREAD-1: no month is due, but bills still have months left, so a
 * person may end one early. It keeps the ledger's own refusal, so a caller that
 * cannot ask still refuses.
 */
export class SpreadEndChoiceNeeded extends Error {
  override readonly name = 'SpreadEndChoiceNeeded';
  readonly code = 'P0001' as const;
  constructor(
    reason: string,
    readonly choices: readonly SpreadCost[],
  ) {
    super(reason);
  }
}

export class SemanticOperationConfirmationRequiredError extends Error {
  readonly code = 'SEMANTIC_OPERATION_CONFIRMATION_REQUIRED' as const;
  override readonly name = 'SemanticOperationConfirmationRequiredError';

  constructor(readonly operationId: string) {
    super(
      `operation ${operationId} requires a server-issued confirmation grant`,
    );
  }
}

export class SemanticOperationConfirmationGrantError extends Error {
  readonly code = 'SEMANTIC_OPERATION_CONFIRMATION_INVALID' as const;
  override readonly name = 'SemanticOperationConfirmationGrantError';
}

export class SemanticOperationConfirmationStaleError extends Error {
  readonly code = 'SEMANTIC_OPERATION_CONFIRMATION_STALE' as const;
  override readonly name = 'SemanticOperationConfirmationStaleError';

  constructor(readonly operationId: string) {
    super(`confirmation grant no longer matches operation ${operationId}`);
  }
}

export class SemanticOperationExecutionFailedError extends Error {
  readonly code = 'SEMANTIC_OPERATION_EXECUTION_FAILED' as const;
  override readonly name = 'SemanticOperationExecutionFailedError';

  /** SQLSTATE of a resource/availability fault (class 53 or 57), else null. */
  readonly sqlState: string | null;
  /** The underlying fault's message, carried only for resource faults. */
  readonly detail: string | null;

  constructor(cause?: unknown) {
    const fault = resourceFaultOf(cause);
    super(
      fault
        ? `semantic operation execution failed: SQLSTATE ${fault.sqlState}: ${fault.message}`
        : 'semantic operation execution failed',
      fault ? { cause } : undefined,
    );
    this.sqlState = fault?.sqlState ?? null;
    this.detail = fault?.message ?? null;
    if (cause !== undefined) carryFault(cause, this);
  }
}

/**
 * PostgreSQL resource (class 53, e.g. 53100 disk_full) and operator/availability
 * (class 57, e.g. 57P01-57P03) SQLSTATEs. These are infrastructure faults, not
 * business refusals; the first one must stay visible to the caller and logs.
 */
export function resourceFaultOf(
  error: unknown,
): { sqlState: string; message: string } | null {
  if (typeof error !== 'object' || error === null) return null;
  const candidates: unknown[] = [error];
  if (error instanceof AggregateError) candidates.push(...error.errors);
  if ('cause' in error) candidates.push(error.cause);
  for (const candidate of candidates) {
    if (
      typeof candidate === 'object' &&
      candidate !== null &&
      'code' in candidate &&
      typeof candidate.code === 'string' &&
      /^(?:53|57)[0-9A-Z]{3}$/.test(candidate.code)
    ) {
      const message =
        'message' in candidate && typeof candidate.message === 'string'
          ? candidate.message
          : '';
      return { sqlState: candidate.code, message };
    }
  }
  return null;
}

export class SemanticOperationPolicyDeniedError extends Error {
  readonly code = 'SEMANTIC_OPERATION_POLICY_DENIED' as const;
  override readonly name = 'SemanticOperationPolicyDeniedError';
  readonly operationId: string;
  readonly pinnedReleaseContentHash: string;
  readonly pinnedReleaseId: string;

  constructor(operationId: string, view: IssuedRequestRuntimeView) {
    super(
      `current policy denied operation ${operationId} for pinned release ${view.release.releaseId}`,
    );
    this.operationId = operationId;
    this.pinnedReleaseContentHash = view.release.contentHash;
    this.pinnedReleaseId = view.release.releaseId;
  }
}

export class NoSuchRegisteredOperationError extends Error {
  readonly code = 'NO_SUCH_REGISTERED_OPERATION' as const;
  override readonly name = 'NoSuchRegisteredOperationError';
  readonly operationId: string;
  readonly pinnedReleaseContentHash: string;
  readonly pinnedReleaseId: string;

  constructor(operationId: string, view: IssuedRequestRuntimeView) {
    super(
      `operation ${operationId} is not registered in pinned release ${view.release.releaseId}`,
    );
    this.operationId = operationId;
    this.pinnedReleaseContentHash = view.release.contentHash;
    this.pinnedReleaseId = view.release.releaseId;
  }
}

export class ImportTargetUnavailableError extends Error {
  readonly code = 'import.targetUnavailable';
  override readonly name = 'ImportTargetUnavailableError';

  constructor() {
    super('The target operation is unavailable for import.');
  }
}

export class NoSuchRegisteredCapabilityError extends Error {
  readonly code = 'NO_SUCH_REGISTERED_CAPABILITY' as const;
  override readonly name = 'NoSuchRegisteredCapabilityError';

  constructor(
    readonly capabilityId: string,
    readonly operationId: string,
  ) {
    super(
      `operation ${operationId} names unregistered capability ${capabilityId}`,
    );
  }
}

/** STEPS-2: whether an action of these records posts by its list, or moves a
 * unit's stock with a linked booking (DELIVER-UNIT-1). Told from the design
 * alone, so a page of any other record asks nothing. */
export function recordsPostByStep(
  view: IssuedRequestRuntimeView,
  entityId: string,
): boolean {
  assertRequestRuntimeView(view);
  const catalog = readPinnedOperationCatalog(view);
  const stockOf = (id: string) =>
    linkableBooking(catalog.find((op) => op.operationId === id) as never)
      ?.stockOperationId;
  return catalog.some(
    ({ effect }) =>
      effect.kind === 'transitionStateEffect' &&
      effect.entity.targetId === entityId &&
      (postsWhatItMakes(effect.linkedSteps) ||
        effect.linkedSteps?.some(
          ({ operationId }) => stockOf(operationId) !== undefined,
        )),
  );
}

/** The type of the record an operation acts on. */
const actedOn = (
  view: IssuedRequestRuntimeView,
  definition: RegisteredOperationDefinition,
): string | undefined =>
  definition.effect.kind === 'registeredCapabilityEffect'
    ? registeredQueryFromPinnedView(view, definition.readBackQueryId)
        ?.sourceEntityId
    : definition.effect.entity.targetId;

/** Sole application mutation ingress for the request-pinned semantic contract. */
export class SemanticOperationGateway {
  readonly #capabilityExecutors: ReadonlyMap<
    string,
    RegisteredCapabilityOperationExecutor
  >;

  constructor(
    private readonly currentPolicy: CurrentPolicyGateway,
    private readonly executor:
      SemanticOperationExecutor | undefined = undefined,
    private readonly mediation: SemanticOperationMediationAuthority = new SemanticOperationMediationAuthority(),
    private readonly observePredicateReceipt:
      ((receipt: PredicateKernelReceipt) => void) | undefined = undefined,
    capabilityExecutors: readonly RegisteredCapabilityOperationExecutor[] = [],
    /** ROLE-SHARED-2: what a tick may write; without it the contacts' list. */
    private readonly pressList?: SharedPressList,
  ) {
    const registrations = new Map<
      string,
      RegisteredCapabilityOperationExecutor
    >();
    for (const executor of capabilityExecutors) {
      assertCanonicalId(
        executor.capabilityId,
        'capabilityId',
        (message) => new TypeError(message),
      );
      if (registrations.has(executor.capabilityId)) {
        throw new TypeError(
          `registered capability executor is duplicated: ${executor.capabilityId}`,
        );
      }
      registrations.set(executor.capabilityId, executor);
    }
    this.#capabilityExecutors = registrations;
  }

  /** A file, proposed document or old editor checks these inputs before
   * comparing with a fixed value or saying which part a field belongs to. */
  async hiddenRecordInputs(
    view: IssuedRequestRuntimeView,
    fields: readonly string[],
    company: string | null,
  ): Promise<ReadonlySet<string>> {
    assertRequestRuntimeView(view);
    if (!fields.length) return new Set<string>();
    const companies = company ? [company] : [];
    const hidden = await fieldsHiddenFromRoles(
      this.currentPolicy,
      view,
      fields,
      companies,
    );
    const withheld = await fieldsWithheldFrom(
      this.currentPolicy,
      view,
      fields,
      undefined,
      companies,
    );
    return new Set([...hidden, ...withheld]);
  }

  /**
   * LINKED-STEP S1 (note §3.1): the review of a move that also does a linked
   * step, new machinery beside `prepareIssueConfirmation` (which serves
   * registered capability operations only). It reads A, its stored link and
   * the live booking in the step's role on B, read-only, and returns the
   * display lines; only when every step can run does it also return the
   * reviewed grant, whose `reviewedInput.linkedSteps` carry ids, revisions
   * and the expected outcome -- never a label or a sentence (CONFIRMATION_TOKEN_LIMIT).
   * Only a person on the page reviews such a move: any channel but UI is
   * refused here (and again on the confirm side).
   */
  async prepareMoveReview(
    view: IssuedRequestRuntimeView,
    invocation: TrustedSemanticOperationInvocation,
    operationId: string,
    recordId: string,
    company: string,
    moveArguments?: Readonly<Record<string, ImmutableJsonValue>>,
    /** STEPS-1 (c): reads each draft of the rehearsal while it exists. */
    describe?: DescribeStepDraft,
    /** DELIVER-UNIT-1: when its units really left or came back. */
    stated?: StatedMoment,
    /** BILLED-STANDS-1: the yes to never billing the rest, as it was given. */
    rest?: BilledRestYes,
    /** OUTSIDE-1-A4: the words the person ticked, by their digests. */
    words: readonly string[] = [],
  ): Promise<{
    readonly review: LinkedStepPreview;
    readonly input?: Record<string, ImmutableJsonValue>;
    readonly grant?: string;
    /** STEPS-2: with `needsApproval`: the figures an approval would cover. */
    readonly asks?: readonly (StepFigures & {
      readonly stepId: string;
      readonly shown: string;
    })[];
  }> {
    await this.#requireOwn(view, operationId, recordId);
    const reviewed = await this.#reviewMove(
      view,
      invocation,
      operationId,
      recordId,
      company,
      moveArguments,
      false,
      describe,
      stated,
      rest,
      words,
    );
    return reviewed.grant
      ? {
          ...reviewed,
          grant: await this.mediation.renderConfirmationGrant(
            view,
            reviewed.grant,
          ),
        }
      : reviewed;
  }

  /** The review and its grant as issued: a page renders the grant first. */
  async #reviewMove(
    view: IssuedRequestRuntimeView,
    invocation: TrustedSemanticOperationInvocation,
    operationId: string,
    recordId: string,
    company: string,
    moveArguments?: Readonly<Record<string, ImmutableJsonValue>>,
    /** GREEN-TAG-1: the first move of an opened record, which the person's
     * yes to the step named together with what it does. */
    named = false,
    describe?: DescribeStepDraft,
    stated?: StatedMoment,
    rest?: BilledRestYes,
    words: readonly string[] = [],
  ): Promise<{
    readonly review: LinkedStepPreview;
    readonly input?: Record<string, ImmutableJsonValue>;
    readonly grant?: string;
    /** Only when `named`: the person may not make the move itself. What
     * stands in its way besides is still read; no grant is issued. */
    readonly denied?: true;
    /** STEPS-2: with `needsApproval`: the figures an approval would cover. */
    readonly asks?: readonly (StepFigures & {
      readonly stepId: string;
      readonly shown: string;
    })[];
  }> {
    assertRequestRuntimeView(view);
    this.mediation.assertInvocation(view, invocation);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    // An allow-list: a person on the page (Q10). The assistant, a workflow,
    // an import and the system cannot review (and so cannot confirm) it.
    if (
      (!named && !LINKED_STEP_REVIEW_CHANNELS.has(invocation.channel)) ||
      !definition ||
      !declaresLinkedStep(definition) ||
      !this.executor?.previewLinkedSteps
    )
      throw new SemanticOperationPolicyDeniedError(operationId, view);
    const denied =
      (await this.mayByRight(view, [operationId], company)) !== 'eligible';
    if (denied && !named)
      throw new SemanticOperationPolicyDeniedError(operationId, view);
    const linkedMoveTargets = [];
    for (const target of this.#linkedMoveTargets(
      view,
      definition.effect.linkedSteps,
    )) {
      const elsewhere: LinkedMoveElsewhere[] = [];
      for (const other of target.elsewhere ?? [])
        elsewhere.push({
          ...other,
          usable:
            other.usable &&
            (await this.mayByRight(
              view,
              [other.definition.operationId],
              company,
            )) === 'eligible',
        });
      linkedMoveTargets.push({ ...target, elsewhere });
    }
    const ruled = ruledSteps(definition.effect.linkedSteps).length > 0;
    let asked: AskedRules | null = null;
    if (ruled) {
      // The rules read the record for this person: under their own read of it.
      if (
        named ||
        !this.executor.askCompanyRules ||
        !(await this.#mayReadLinkedMoveTarget(view, operationId, company))
      )
        throw new SemanticOperationPolicyDeniedError(operationId, view);
      try {
        asked = await this.executor.askCompanyRules({
          view,
          context: trustedContextForRequestRuntimeView(view),
          definition,
          recordId,
          company,
        });
      } catch (error) {
        if (!(error instanceof CompanyRuleStop)) throw error;
        return {
          review: { recordId, expectedRevision: 0, lines: [], stopped: error },
        };
      }
    }
    const previewed = await this.executor.previewLinkedSteps({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      recordId,
      company,
      linkedMoveTargets,
      ...(asked ? { asked } : {}),
      ...(stated ? { stated } : {}),
    });
    let review = await this.#reviewLinkedStock(
      view,
      await this.#reviewLinkedMoves(view, previewed, company),
      company,
    );
    if (denied) return { review, denied };
    // OUTSIDE-1-A4: where the page says why it is refused, it shows no figures,
    // so no yes to them goes along.
    const figures = await this.previewCreditFigures(
      view,
      operationId,
      recordId,
      company,
    );
    const credit =
      figures &&
      !(await this.previewMoveStop(view, operationId, recordId, company))
        ? figures
        : null;
    // CURRENCY-1: bound as it is read here; the page says this very sentence.
    const worth = await this.previewRuleWorth(
      view,
      operationId,
      recordId,
      company,
      moveArguments,
    );
    const inputOf = (
      told: LinkedStepPreview,
    ): Record<string, ImmutableJsonValue> => ({
      recordId: told.recordId,
      expectedRevision: told.expectedRevision,
      ...(moveArguments ? { arguments: moveArguments } : {}),
      ...(asked ? { ruleInputs: asked.inputs } : {}),
      ...(credit ? { [FIGURES_SEEN]: credit.seen } : {}),
      ...(worth === null ? {} : { [RULE_WORTH_SEEN]: worth }),
      ...(rest ? { [BILLED_REST]: { ...rest } } : {}),
      ...(words.length ? { [WORDS_READ]: [...words] } : {}),
      linkedSteps: told.linkedSteps!.map(
        (step) => ({ ...step }) as Record<string, ImmutableJsonValue>,
      ),
    });
    // STEP-REQUIRED-1: only release verification asks no rule. A list whose
    // rules said nothing comes to no yes, whatever its steps would do.
    if (ruled && !asked) {
      const { linkedSteps: unasked, ...told } = review;
      void unasked;
      return { review: told };
    }
    // COMPANY-RULES-1: with a rule always, also when it asks for nothing: what
    // the action itself changes is compared with what the rule read.
    if (
      review.linkedSteps &&
      (ruled || actionSteps(definition.effect.linkedSteps).length)
    )
      review = await this.#rehearseActionList(
        view,
        definition,
        inputOf(review),
        invocation,
        review,
        describe,
      );
    if (!review.linkedSteps) return { review };
    const input = inputOf(review);
    // STEPS-2: an approval covers the figures too, so it is asked for once they
    // are known; without one they are told, and no yes is offered.
    if (
      definition.effect.approval &&
      postsWhatItMakes(definition.effect.linkedSteps) &&
      !(await this.executor.ownApprovalStands?.({
        view,
        context: trustedContextForRequestRuntimeView(view),
        definition,
        input,
        company,
      }))
    ) {
      const { linkedSteps, ...told } = review;
      return {
        review: { ...told, needsApproval: true },
        asks: linkedSteps.flatMap((step) => {
          const line = told.actionLines?.find(
            ({ stepId }) => stepId === step.stepId,
          );
          return line?.figures && 'shown' in step && step.shown
            ? [{ stepId: step.stepId, shown: step.shown, ...line.figures }]
            : [];
        }),
      };
    }
    return {
      review,
      input,
      grant: this.mediation.issueConfirmationGrant(
        view,
        operationId,
        input,
        reviewedGrant,
      ),
    };
  }

  /**
   * BOOKING-EDGES-1 (N8): the warnings a person reads before confirming a
   * move: its own, and those of the move its linked step makes. Only for a
   * person who may make the move; a refusal is the state writer's, not this
   * read's.
   */
  async previewMoveWarnings(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    company: string | null,
    /** COMPANY-RULES-1: the steps this press does not do. */
    without: readonly string[] = [],
    /** CURRENCY-1: what the step fills in, for what a posting rule books. */
    answers?: StepAnswersGiven,
    /** STANDING-YES-1: whether nobody reads it: only what somebody has to read. */
    nobodyReads = false,
  ): Promise<readonly string[]> {
    await this.#requireOwn(view, operationId, recordId);
    assertRequestRuntimeView(view);
    const catalog = readPinnedOperationCatalog(view);
    const listed = catalog.find((op) => op.operationId === operationId);
    const definition =
      without.length && listed && declaresLinkedStep(listed)
        ? withSteps<RegisteredTransitionOperationDefinition>(
            listed,
            ({ stepId }) => !without.includes(stepId),
          )
        : listed;
    const ends =
      !!definition &&
      (letsGoOfOthers(catalog, definition) ||
        // TAKEN-LINE-1: what is still on order for it is said before the yes.
        [definition.operationId, ...movedBesides(definition)].some((id) =>
          endsOrderedFor(view.projections.operation.payload, id),
        ));
    if (
      definition?.lifecycle !== 'active' ||
      (definition.effect.kind !== 'transitionStateEffect' && !ends) ||
      !this.executor?.previewMoveWarnings
    )
      return [];
    const linkedMoveTargets = this.#linkedMoveTargets(
      view,
      definition.effect.kind === 'transitionStateEffect'
        ? (definition.effect.linkedSteps ?? [])
        : [],
    );
    const reads =
      definition.effect.kind === 'transitionStateEffect' && company
        ? readsOfPostingStep(
            view.projections.query.payload,
            definition.effect.entity.targetId,
            definition.effect.transition.targetId,
          )
        : null;
    const nothing =
      !ends &&
      // DOOR-2: an app may make one of these by itself.
      !catalog.some(
        (op) =>
          !isRegisteredCapabilityOperation(op) &&
          op.alone?.entityId ===
            (isRegisteredCapabilityOperation(definition)
              ? undefined
              : definition.effect.entity.targetId),
      ) &&
      !reads &&
      !billsWork(view) &&
      !takesUpCharged(view, catalog, definition) &&
      ![definition, ...linkedMoveTargets.map((t) => t.definition)].some(
        (d) =>
          (d.effect as { conditions?: unknown }).conditions ||
          sendsWhereLaterIsBooked(catalog, d.effect) ||
          // SELL-HOME-1: which slip its stock still needs.
          stockBesideMove(catalog, d.effect) !== null,
      );
    if (nothing) return [];
    if (
      (await this.mayByRight(view, [operationId], company)) !== 'eligible' &&
      !(await this.#mayDecideMove(view, definition, company))
    )
      // Whoever may not read it is told nothing. With nobody at the review that is a
      // reason to wait, and never silence.
      return nobodyReads
        ? ['It cannot be read whether something speaks against it.']
        : [];
    return this.executor.previewMoveWarnings({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition: definition as SemanticOperationExecutionRequest['definition'],
      recordId,
      company,
      linkedMoveTargets,
      ...(nobodyReads && { nobodyReads: true as const }),
      ...(reads && {
        booksByRule: {
          amount: !(
            await fieldsHiddenFromRoles(this.currentPolicy, view, reads, [
              company!,
            ])
          ).length,
          ...(answers && { answers }),
        },
      }),
    });
  }

  /**
   * JOB-RIGHT-1: a move its owner lets wait for parts to be back or billed says
   * on its review that it will be refused, naming the parts and their value;
   * CREDIT-LIMIT-2: and one that the credit limit stops, with its figures.
   * Null for every other move: those say it when they are pressed.
   */
  async previewMoveStop(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    company: string,
    /** SELL-HOME-1: only an action that waits until nothing has its record, for
     * the doors that say nothing of the older rules; also for whoever is asked
     * to approve it. */
    only?: 'nobodyHas',
  ): Promise<string | null> {
    await this.#requireOwn(view, operationId, recordId);
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (
      definition?.lifecycle !== 'active' ||
      definition.effect.kind !== 'transitionStateEffect' ||
      !definition.effect.conditions?.some(
        (one) =>
          one.otherwise === 'refuse' &&
          ((!only &&
            (one.kind === 'partsBack' ||
              one.kind === 'partsBilled' ||
              one.kind === 'creditLimit' ||
              one.kind === 'billsPaid')) ||
            // SELL-HOME-1: who has it, before the press that would be refused.
            (one.kind === 'notBooked' && one.nobodyHas === true)),
      ) ||
      !this.executor?.previewMoveRefusal ||
      ((await this.mayByRight(view, [operationId], company)) !== 'eligible' &&
        !(only && (await this.#mayDecideMove(view, definition, company))))
    )
      return null;
    return this.executor.previewMoveRefusal({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition: definition as RegisteredTransitionOperationDefinition,
      recordId,
      company,
    });
  }

  /**
   * CREDIT-LIMIT-2: the figures a person reads before letting a record through
   * although the credit limit is reached, and their one name. Null for every
   * other action. The confirmed input carries the name back, and the writer
   * compares it with the figures as they are then.
   */
  async previewCreditFigures(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    company: string | null,
  ): Promise<{
    readonly sentence: string | null;
    readonly seen: string;
  } | null> {
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (
      definition?.lifecycle !== 'active' ||
      definition.effect.kind !== 'transitionStateEffect' ||
      !letsThroughCredit(definition.effect) ||
      !this.executor?.previewCreditFigures ||
      ((await this.mayByRight(view, [operationId], company)) !== 'eligible' &&
        !(await this.#mayDecideMove(view, definition, company)))
    )
      return null;
    return this.executor.previewCreditFigures({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition: definition as RegisteredTransitionOperationDefinition,
      recordId,
      company,
    });
  }

  /**
   * OUTSIDE-1-A4: the words a page shows with an empty box before this action.
   * The confirmed input carries the digests of those that were ticked, and the
   * writer compares them with the words as they are then. Only for a person who
   * may make the move, of the record's own company.
   */
  async previewWords(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    company: string | null,
  ): Promise<readonly WordsAsked[]> {
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (
      definition?.lifecycle !== 'active' ||
      definition.effect.kind !== 'transitionStateEffect' ||
      !wordsOf(definition.effect).length ||
      !this.executor?.previewWords
    )
      return [];
    await this.#requireOwn(view, operationId, recordId);
    if ((await this.mayByRight(view, [operationId], company)) !== 'eligible')
      return [];
    return this.executor.previewWords({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition: definition as RegisteredTransitionOperationDefinition,
      recordId,
      company,
    });
  }

  /**
   * CURRENCY-1, RULE-ACCOUNT-1: what a posting rule books on this step, by day, account and
   * amount, and its worth at home, or why the books would refuse it: the sentence of
   * `previewMoveWarnings`, by itself. A door that asks for a yes shows it and sends it back as
   * `RULE_WORTH_SEEN`; the writer books nothing else. Null where no rule posts on it, or it
   * has nothing to book. With `abroad` also null in the money of the books: for a door with
   * nobody at it, where only a rate that somebody has to read keeps the step back. `answers`: what the step fills in; it is in the
   * record when the entry is written, so the worth is that of the record with it.
   */
  async previewRuleWorth(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    company: string | null,
    answers?: StepAnswersGiven,
    abroad = false,
  ): Promise<string | null> {
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    const reads =
      company &&
      definition?.lifecycle === 'active' &&
      definition.effect.kind === 'transitionStateEffect'
        ? readsOfPostingStep(
            view.projections.query.payload,
            definition.effect.entity.targetId,
            definition.effect.transition.targetId,
          )
        : null;
    if (
      !company ||
      !reads ||
      !this.executor?.previewRuleWorth ||
      (await this.mayByRight(view, [operationId], company)) !== 'eligible'
    )
      return null;
    return this.executor.previewRuleWorth({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition: definition as SemanticOperationExecutionRequest['definition'],
      recordId,
      company,
      amount: !(
        await fieldsHiddenFromRoles(this.currentPolicy, view, reads, [company])
      ).length,
      ...(answers && { answers }),
      ...(abroad && { abroad }),
    });
  }

  /** BOOKING-EDGES-1: whoever is asked to approve a move reads its warnings. */
  async #mayDecideMove(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
    company: string | null,
  ): Promise<boolean> {
    const approval =
      definition.effect.kind === 'transitionStateEffect'
        ? definition.effect.approval
        : undefined;
    if (!approval) return false;
    const { decision } = await authorizeCurrentPolicy(
      this.currentPolicy,
      view,
      approval.deciderPermissionId,
      Object.freeze({
        input: Object.freeze(company ? { legalEntityId: company } : {}),
        kind: 'registeredSemanticOperationPolicyInput',
        operationId: definition.operationId,
        requestId: view.requestId,
        schemaVersion: OPERATION_POLICY_INPUT_VERSION,
      }),
    );
    return decision === 'ALLOW';
  }

  /**
   * LINKED-STEP-MOVE (note §3.1, amendments 3 and 5): a move step's line is
   * shown, and the token issued, only when the person may press B's move by
   * hand in B's company (a second eligibility call, beside A's) and may read
   * B there through the move's read-back query. Otherwise the line says why
   * (`permission`, or `unavailable` with B's state withheld) and no token.
   */
  async #reviewLinkedMoves(
    view: IssuedRequestRuntimeView,
    review: LinkedStepPreview,
    company: string,
  ): Promise<LinkedStepPreview> {
    let blocked = false;
    let withheld = false;
    const lines: LinkedMoveReviewLine[] = [];
    for (const line of review.moveLines ?? []) {
      const base = {
        kind: 'move' as const,
        stepId: line.stepId,
        operationId: line.operationId,
        targetEntityId: line.targetEntityId,
        targetRecordId: line.targetRecordId,
      };
      if (!line.targetRecordId) {
        lines.push(line);
        continue;
      }
      if (
        !(await this.#mayReadLinkedMoveTarget(view, line.operationId, company))
      ) {
        blocked = true;
        lines.push({ ...base, targetRecordId: null, outcome: 'unavailable' });
        continue;
      }
      // In another stage no right would help: the stage is the reason. A line
      // that names who has B goes on, so that they are withheld below.
      // STEPS-1 (d): where the action goes on without the step, the right is
      // asked all the same.
      const stage =
        line.outcome === 'wrongState' && line.whenRefused !== 'goOn';
      if (stage && !line.heldBy) {
        lines.push(line);
        continue;
      }
      // Where B does not move, no right on B is needed.
      if (
        !stage &&
        !staysWhereItIs(line.outcome) &&
        (await this.mayByRight(view, [line.operationId], company)) !==
          'eligible'
      ) {
        blocked = true;
        // Who has it is not looked up here, so it is not told either.
        const own: { -readonly [K in keyof typeof line]: (typeof line)[K] } = {
          ...line,
          outcome: 'permission',
        };
        delete own.heldBy;
        lines.push(own);
        continue;
      }
      if (line.heldBy) {
        const heldBy = await this.#readableHolders(view, line.heldBy, company);
        withheld = true;
        lines.push({ ...line, heldBy });
        continue;
      }
      lines.push(line);
    }
    if (!blocked) return withheld ? { ...review, moveLines: lines } : review;
    return {
      recordId: review.recordId,
      expectedRevision: review.expectedRevision,
      lines: review.lines,
      moveLines: lines,
      ...(review.actionLines ? { actionLines: review.actionLines } : {}),
      ...(review.order ? { order: review.order } : {}),
      ...(review.asked ? { asked: review.asked } : {}),
      ...(review.raised ? { raised: review.raised } : {}),
      ...(review.needsApproval ? { needsApproval: true as const } : {}),
    };
  }

  /** BOOKING-EDGES-1: who has a record, without the ID where this person may
   * not read it. */
  async #readableHolders(
    view: IssuedRequestRuntimeView,
    holders: NonNullable<LinkedMoveReviewLine['heldBy']>,
    company: string,
  ): Promise<NonNullable<LinkedMoveReviewLine['heldBy']>> {
    const readable = [];
    for (const holder of holders) {
      const own = readPinnedOperationCatalog(view).find(
        (op) =>
          op.lifecycle !== 'retired' &&
          op.effect.kind === 'transitionStateEffect' &&
          op.effect.entity.targetId === holder.entityId,
      );
      readable.push(
        own &&
          (await this.#mayReadLinkedMoveTarget(view, own.operationId, company))
          ? holder
          : { ...holder, recordId: null },
      );
    }
    return readable;
  }

  /**
   * DELIVER-UNIT-1: handing over never comes to mean "may move stock" (ruling
   * K1, amendment C): the person needs the stock operation's own right too, or
   * reads that they do not have it, and gets no token.
   */
  async #reviewLinkedStock(
    view: IssuedRequestRuntimeView,
    review: LinkedStepPreview,
    company: string,
  ): Promise<LinkedStepPreview> {
    let blocked = false;
    const lines: LinkedStepReviewLine[] = [];
    for (const read of review.lines) {
      const line = read.kept
        ? {
            ...read,
            kept: {
              ...read.kept,
              heldBy: await this.#readableHolders(
                view,
                read.kept.heldBy,
                company,
              ),
            },
          }
        : read;
      const may =
        !line.stock ||
        (await this.mayByRight(view, [line.stock.operationId], company)) ===
          'eligible';
      // The record the Return opens is added by this person too.
      const { opening } = line;
      const mayOpen =
        !opening ||
        ((await this.mayByRight(view, opening.operationIds, company)) ===
          'eligible' &&
          (!opening.moves.length ||
            (await this.#mayPressUnitMove(view, opening.moves, company)) !==
              null));
      if (!mayOpen) {
        blocked = true;
        lines.push({
          ...line,
          stock: null,
          outcome: 'permission',
          opening: { ...opening, denied: true },
        });
        continue;
      }
      blocked ||= !may;
      lines.push(
        may
          ? line
          : {
              ...line,
              stock: null,
              outcome: 'permission',
              engineCode: 'booking.stockNotPermitted',
            },
      );
    }
    const { linkedSteps, ...told } = review;
    return {
      ...told,
      lines,
      ...(linkedSteps && !blocked ? { linkedSteps } : {}),
    };
  }

  /** The same of a record type, by any action that reads one back. */
  async #mayReadType(
    view: IssuedRequestRuntimeView,
    entityId: string,
    company: string,
  ): Promise<boolean> {
    const reads = readPinnedOperationCatalog(view).find(
      ({ lifecycle, readBackQueryId }) =>
        lifecycle === 'active' &&
        registeredQueryFromPinnedView(view, readBackQueryId)?.sourceEntityId ===
          entityId,
    );
    return (
      !!reads &&
      (await this.#mayReadLinkedMoveTarget(view, reads.operationId, company))
    );
  }

  /** Amendment 5: the viewer's read of B, as the by-hand read-back's. */
  async #mayReadLinkedMoveTarget(
    view: IssuedRequestRuntimeView,
    operationId: string,
    company: string,
  ): Promise<boolean> {
    const target = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    const query = target
      ? registeredQueryFromPinnedView(view, target.readBackQueryId)
      : null;
    if (!query || query.lifecycle !== 'active') return false;
    const allows = async (permissionId: string, input: ImmutableJsonValue) =>
      (
        await authorizeCurrentPolicy(
          this.currentPolicy,
          view,
          permissionId,
          input,
        )
      ).decision === 'ALLOW';
    const input = {
      queryId: query.queryId,
      requestId: view.requestId,
      schemaVersion: 'northstar.semantic-query-policy-input/v1',
      arguments: {
        legalEntityId: company,
        ...(query.legalEntityScope && {
          [query.legalEntityScope.operand.parameterId]: company,
        }),
      },
    };
    return (
      (await allows(LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID, {
        legalEntityId: company,
      })) &&
      (await allows(QUERY_BOUNDARY_PERMISSION_ID, {
        ...input,
        kind: 'semanticQueryPolicyInput',
      })) &&
      (await allows(query.permissionId, {
        ...input,
        kind: 'registeredSemanticQueryPolicyInput',
      }))
    );
  }

  /**
   * STEPS-2, S1: what the presses of this record's own actions posted and still
   * stands. For the page of a record the person has read; it names IDs only.
   */
  async readStepPostings(
    view: IssuedRequestRuntimeView,
    entityId: string,
    recordId: string,
  ): Promise<readonly StepPosting[]> {
    if (!recordsPostByStep(view, entityId) || !this.executor?.readStepPostings)
      return [];
    if (!(await this.#mayTouch(view, [{ entityId, recordId }]))) return [];
    return this.executor.readStepPostings({
      view,
      context: trustedContextForRequestRuntimeView(view),
      entityId,
      recordId,
    });
  }

  /**
   * OUTSIDE-1-A2: what these actions of one record's type still need, for the
   * page of that record. It tells how things stand and offers no action: who
   * may press is asked at the press. Null: this person may not be told.
   */
  async whatIsNeeded(
    view: IssuedRequestRuntimeView,
    record: { readonly entityId: string; readonly recordId: string },
    operationIds: readonly string[],
    company: string | null,
  ): Promise<readonly StepNeeds[] | null> {
    assertRequestRuntimeView(view);
    const { entityId, recordId } = record;
    const definitions = readPinnedOperationCatalog(view).filter(
      (one): one is RegisteredTransitionOperationDefinition =>
        one.lifecycle === 'active' &&
        one.effect.kind === 'transitionStateEffect' &&
        one.effect.entity.targetId === entityId &&
        operationIds.includes(one.operationId),
    );
    if (!definitions.length) return [];
    if (!this.executor?.whatIsNeeded || !(await this.#mayTouch(view, [record])))
      return null;
    return this.executor.whatIsNeeded({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definitions,
      entityId,
      recordId,
      company,
    });
  }

  /**
   * LINKED-STEP S1 (note §7): the linked-step runs a record shows as the
   * linked record B, for the linkable operation `operationId` on B's type.
   * Authorised by B's own read permission (the role's owner read, checked in
   * the definer); returns nothing for a type with no linkable operation.
   */
  async readLinkedStepRuns(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    through?: string,
  ): Promise<readonly LinkedStepRunLine[]> {
    await this.#requireOwn(view, operationId, recordId);
    assertRequestRuntimeView(view);
    if (!this.executor?.readLinkedStepRuns) return [];
    return this.executor.readLinkedStepRuns({
      view,
      context: trustedContextForRequestRuntimeView(view),
      operationId,
      recordId,
      ...(through !== undefined && { through }),
    });
  }

  // Resolve both additional authorities from this request's release. Never
  // take a permission, operation id or query id from an application input.
  #targetIssueAccess(
    view: IssuedRequestRuntimeView,
    definition: RegisteredCapabilityOperationDefinition,
  ) {
    const binding = definition.openItem;
    if (!isOpenItemTargetIssue(binding)) return undefined;
    const catalog = readPinnedOperationCatalog(view);
    const apply = catalog.find(
      (op) => op.operationId === binding.applyOperationId,
    );
    const creditEntityId = targetIssueCreditEntityId(binding);
    const sources = catalog.filter(
      (op) =>
        op.lifecycle === 'active' &&
        isRegisteredCapabilityOperation(op) &&
        op.openItem &&
        isOpenItemIssue(op.openItem) &&
        op.openItem.item.entityId === creditEntityId,
    );
    const creditIssue = sources[0];
    const read =
      creditIssue &&
      registeredQueryFromPinnedView(view, creditIssue.readBackQueryId);
    if (
      !apply ||
      !isRegisteredCapabilityOperation(apply) ||
      apply.lifecycle !== 'active' ||
      apply.confirmation !== 'humanRequired' ||
      definition.confirmation !== 'humanRequired' ||
      !apply.openItem ||
      canonicalJson(apply.openItem) !== canonicalJson(binding.apply) ||
      sources.length !== 1 ||
      !read ||
      read.lifecycle !== 'active' ||
      read.queryType !== 'get' ||
      read.tier !== 'q0' ||
      read.sourceEntityId !== creditEntityId ||
      read.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      throw new SemanticOperationPolicyDeniedError(
        definition.operationId,
        view,
      );
    return { apply, read };
  }

  /**
   * FIRST-GUESS-1: the values a text of this type takes from somewhere else
   * than its own records, by field, as its form offers them.
   */
  async fieldChoices(
    view: IssuedRequestRuntimeView,
    entityId: string,
    company: string,
  ): Promise<ReadonlyMap<string, GuessList>> {
    const said = await this.lineAccountOffers(view, entityId, company);
    return new Map(
      said
        ? [
            [
              said.fieldId,
              said.offers.map(({ code, label }) => ({
                value: code,
                label: `${code} ${label}`,
              })),
            ],
          ]
        : [],
    );
  }

  /**
   * BILL-ACCOUNT-1: the lines of this type say their account: in which field,
   * and the accounts of this company they may say. Null, with nothing read, for
   * lines that do not; no accounts for a person who may not issue them here.
   */
  async lineAccountOffers(
    view: IssuedRequestRuntimeView,
    lineEntityId: string,
    company: string,
  ): Promise<{
    readonly fieldId: string;
    readonly roleFieldId: string | undefined;
    readonly roleId: string;
    /** False where a line may take the account of what it credits. */
    readonly asks: boolean;
    readonly offers: readonly LineAccountOffer[];
  } | null> {
    const found = await this.#saysAccount(
      view,
      company,
      ({ lines }) => lines?.entityId === lineEntityId,
    );
    if (!found) return null;
    const { role, fieldId, definition, executor } = found;
    return {
      fieldId,
      roleFieldId: role.lineRoleFieldId,
      roleId: role.defaultRoleId,
      asks: !creditsMonths(role.recognition),
      offers:
        (await executor?.lineAccounts?.({
          view,
          context: trustedContextForRequestRuntimeView(view),
          definition,
          company,
        })) ?? [],
    };
  }

  /** The issue of a document whose lines say their account, and its engine for
   * a person who may issue it in this company. */
  async #saysAccount(
    view: IssuedRequestRuntimeView,
    company: string,
    wanted: (item: OpenItemTypeBinding) => boolean,
  ) {
    assertRequestRuntimeView(view);
    for (const definition of readPinnedOperationCatalog(view)) {
      if (
        definition.lifecycle !== 'active' ||
        !isRegisteredCapabilityOperation(definition)
      )
        continue;
      const bound = definition.openItem;
      const issue = bound && 'issue' in bound ? bound.issue : bound;
      if (!isOpenItemIssue(issue) || !wanted(issue.item)) continue;
      const role = issue.item.posting?.counterRole;
      if (!role?.lineAccountFieldId) continue;
      const eligible = await this.mayByRight(
        view,
        [definition.operationId],
        company,
      );
      return {
        role,
        fieldId: role.lineAccountFieldId,
        definition,
        executor:
          eligible === 'eligible'
            ? this.#capabilityExecutors.get(
                definition.effect.capability.targetId,
              )
            : undefined,
      };
    }
    return null;
  }

  /** BILL-ACCOUNT-1: on the page of a draft, before anybody presses Issue:
   * which lines must say their account first. Null where none must. */
  async lineAccountsToChoose(
    view: IssuedRequestRuntimeView,
    record: { readonly entityId: string; readonly recordId: string },
    company: string,
  ): Promise<string | null> {
    const found = await this.#saysAccount(
      view,
      company,
      ({ entityId }) => entityId === record.entityId,
    );
    return (
      (await found?.executor?.lineAccountsToChoose?.({
        view,
        context: trustedContextForRequestRuntimeView(view),
        definition: found.definition,
        company,
        recordId: record.recordId,
      })) ?? null
    );
  }

  /** CURRENCY-1: read before the yes to a use of a payment, or to taking it
   * off. Whoever may not press it is told nothing. */
  async reviewUse(
    view: IssuedRequestRuntimeView,
    operationId: string,
    input: ImmutableJsonValue,
    company: string,
  ): Promise<string> {
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (
      !definition ||
      !isRegisteredCapabilityOperation(definition) ||
      (await this.mayByRight(view, [operationId], company)) !== 'eligible'
    )
      return '';
    return (
      (await this.#capabilityExecutors
        .get(definition.effect.capability.targetId)
        ?.reviewUse?.({
          view,
          context: trustedContextForRequestRuntimeView(view),
          definition,
          input,
          company,
        })) ?? ''
    );
  }

  /** CURRENCY-1: what a post without a review of its own shows before the yes
   * of a record in another currency; null where there is nothing to show. */
  async reviewWorth(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    company: string,
  ): Promise<OperationReview | null> {
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    const review =
      definition && isRegisteredCapabilityOperation(definition)
        ? this.#capabilityExecutors.get(definition.effect.capability.targetId)
        : undefined;
    if (
      !definition ||
      !isRegisteredCapabilityOperation(definition) ||
      !review?.reviewWorth ||
      requiresIssueReview(view, operationId) ||
      (await this.mayByRight(view, [operationId], company)) !== 'eligible'
    )
      return null;
    return review.reviewWorth({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      recordId,
      company,
    });
  }

  async prepareIssueConfirmation(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    company: string,
    application?: IssueReviewRequest['application'],
    cashAccount?: string,
    /** STEPS-2: false inside a confirmed list, whose own yes covers it.
     * STANDING-YES-1: `within` for a yes to the whole act that is given in this
     * very moment: read as the page reads it, and its grant leaves for no
     * page, so it is not kept. */
    rendered: boolean | 'within' = true,
    endsRecord?: string,
    creditAgain?: CreditAgainAnswer,
    cashMoved?: string,
  ) {
    await this.#requireOwn(view, operationId, recordId);
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (
      !definition ||
      !isRegisteredCapabilityOperation(definition) ||
      !requiresIssueReview(view, operationId)
    )
      throw new SemanticOperationPolicyDeniedError(operationId, view);
    const access = this.#targetIssueAccess(view, definition);
    if (
      !!access !== (application !== undefined) ||
      (await this.mayByRight(
        view,
        access ? [operationId, access.apply.operationId] : [operationId],
        company,
      )) !== 'eligible'
    ) {
      // ROLE-SHARED-1: the company's own page, by a tick for that company.
      if (
        access ||
        recordId !== company ||
        (await this.previewTickEligibility(view, operationId, company)) !==
          'eligible'
      )
        throw new SemanticOperationPolicyDeniedError(operationId, view);
    }
    const readBackDefinition = registeredQueryFromPinnedView(
      view,
      definition.readBackQueryId,
    );
    const executor = this.#capabilityExecutors.get(
      definition.effect.capability.targetId,
    );
    if (!readBackDefinition || !executor?.prepareIssueReview)
      throw new SemanticOperationConfirmationRequiredError(operationId);
    const granted = (input: ImmutableJsonValue) => {
      const grant = this.mediation.issueConfirmationGrant(
        view,
        operationId,
        input,
        reviewedGrant,
      );
      return rendered === 'within'
        ? grant
        : this.mediation.renderConfirmationGrant(view, grant);
    };
    // DROP-SHIP-1: `rendered` is false for a half of such a press itself.
    if (
      rendered &&
      (await this.#pairedPress(view, operationId, recordId, company))
    ) {
      const both = await this.#reviewPaired(
        view,
        definition,
        recordId,
        company,
      );
      return {
        review: both,
        grant: await granted(both.input),
      };
    }
    const { dueWords, ...read } = await executor.prepareIssueReview({
      ...(access && application
        ? {
            targetIssueSourceRead: access.read,
            application: Object.freeze({ ...application }),
          }
        : {}),
      ...(cashAccount !== undefined && { cashAccount }),
      ...(cashMoved !== undefined && { cashMoved }),
      ...(endsRecord !== undefined && { endsRecord }),
      ...(creditAgain !== undefined && { creditAgain }),
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      readBackDefinition,
      recordId,
      company,
    });
    if (!rendered) return { review: read, grant: '' };
    const more = [
      ...(dueWords ? [dueWords] : []),
      ...(await this.#piecesAhead(view, definition, recordId, company)),
    ];
    const review = more.length
      ? { ...read, summary: [read.summary, ...more].join(' ') }
      : read;
    return {
      review,
      grant: await granted(review.input),
    };
  }

  /** MADE-UNIT-1: the records that go with goods taken out of stock again. */
  async #piecesAhead(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
    recordId: string,
    company: string,
  ): Promise<readonly string[]> {
    const host = this.executor?.openedRecords;
    const step = definition.label ?? 'This step';
    if (host && definition.opens && finishesPiece(definition)) {
      const { label, made, create, lines } = await host.pieceAhead({
        view,
        context: trustedContextForRequestRuntimeView(view),
        definition,
        opens: definition.opens,
        recordId,
      });
      if (
        made &&
        (await this.mayByRight(view, [create], company)) !== 'eligible'
      )
        throw partRefusal(
          step,
          label,
          'add',
          new SemanticOperationPolicyDeniedError(create, view),
        )!;
      return [pieceComes(label, made, lines.length)];
    }
    if (!host || !undoesFinish(readPinnedOperationCatalog(view), definition))
      return [];
    const pieces = await host.pieces({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      recordId,
      company,
    });
    for (const piece of pieces)
      if (
        (await this.mayByRight(view, [piece.archive], company)) !== 'eligible'
      )
        throw pieceNotAllowed(step, piece);
    return pieces.map(pieceGoes);
  }

  /**
   * Whether current policy would let this principal START each named
   * operation, asked without executing anything: no input is parsed, no record
   * is read or written, no evidence is recorded and no grant is minted. The
   * boundary and per-operation permissions `invoke` checks are evaluated
   * against an eligibility-only decision input that carries the company scope,
   * if any. `eligible` is not authority -- `invoke` decides again against the
   * submitted input, so a later revocation is still refused there. A missing,
   * retired or confirmation-gated operation is `ineligible`; a policy failure
   * throws, and a caller must then withhold the claim rather than assume.
   */
  async previewEligibility(
    view: IssuedRequestRuntimeView,
    operationIds: readonly string[],
    legalEntityId: string | null,
  ): Promise<'eligible' | 'ineligible'> {
    const may = await this.#previewEligibility(
      view,
      operationIds,
      legalEntityId,
      false,
    );
    return may === 'eligible'
      ? this.#withTheirParts(view, operationIds, legalEntityId)
      : may;
  }

  /**
   * Advisory permission preview for a declared Task, whose own review/confirm
   * flow may require human confirmation. This grants no invocation authority:
   * invoke still requires its exact server-issued grant and current policy.
   * Missing/retired operations and an empty Task remain ineligible.
   */
  async previewTaskEligibility(
    view: IssuedRequestRuntimeView,
    operationIds: readonly string[],
    legalEntityId: string | null,
  ): Promise<'eligible' | 'ineligible'> {
    const may = await this.mayByRight(view, operationIds, legalEntityId);
    return may === 'eligible'
      ? this.#withTheirParts(view, operationIds, legalEntityId)
      : may;
  }

  /** PARTS-2: the rights alone, for what is refused or hidden for want of one: a
   * page on which something is also taken back, and a yes that is owed. A part that
   * is not there or is ending refuses by its own sentence, in the write. */
  async mayByRight(
    view: IssuedRequestRuntimeView,
    operationIds: readonly string[],
    legalEntityId: string | null,
  ): Promise<'eligible' | 'ineligible'> {
    assertRequestRuntimeView(view);
    if (operationIds.length === 0) return 'ineligible';
    return this.#previewEligibility(view, operationIds, legalEntityId, true);
  }

  /** PARTS-2: whoever draws a button asks for the parts of what it does, too. */
  async #withTheirParts(
    view: IssuedRequestRuntimeView,
    operationIds: readonly string[],
    company: string | null,
  ): Promise<'eligible' | 'ineligible'> {
    if (!partsHaveWidth()) return 'eligible';
    for (const operation of readPinnedOperationCatalog(view))
      if (
        operationIds.includes(operation.operationId) &&
        !(await this.actStands(view, operation, company))
      )
        return 'ineligible';
    return 'eligible';
  }

  /**
   * ROLE-SHARED-1: whether this person's role may press this for the company a
   * page names, by a tick. Advisory, as the above. Only a page that would make
   * the press its own (`issueTickPress`) asks it; to everybody else such a
   * press is not eligible.
   */
  async previewTickEligibility(
    view: IssuedRequestRuntimeView,
    operationId: string,
    companyId: string,
  ): Promise<'eligible' | 'ineligible'> {
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    return !definition ||
      pressTickOf(pressOfOperation(definition), this.pressList) === null
      ? 'ineligible'
      : this.#previewEligibility(view, [operationId], null, true, companyId);
  }

  /**
   * ROLE-SHARED-2: how a page offers a press of a record every company shares
   * to a person whom only a tick opens it. Null: no tick has a say, or their
   * own right is enough, and the page stays as it is. One decision answers
   * both, from the rights the page has read; what is stored is read only for
   * somebody who holds the tick. Advisory: the press asks everything again.
   */
  async previewTickPress(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string | null,
  ): Promise<TickPressOffer | null> {
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId && op.lifecycle === 'active',
    );
    const listed =
      definition &&
      tickedFieldsOf(pressOfOperation(definition), this.pressList);
    if (!listed || !this.executor?.offerTickPress) return null;
    const { pressCompanyIds = [] } = await authorizeCurrentPolicy(
      this.currentPolicy,
      view,
      definition.permissionId,
      Object.freeze({
        input: Object.freeze({}),
        kind: 'semanticOperationEligibilityPolicyInput',
        operationId,
        pressCompanies: true,
        requestId: view.requestId,
        schemaVersion: OPERATION_POLICY_INPUT_VERSION,
      }),
    );
    if (!pressCompanyIds.length) return null;
    const { companyIds, neverFieldIds } = await this.executor.offerTickPress({
      view,
      context: trustedContextForRequestRuntimeView(view),
      operationId,
      recordId,
      companyIds: pressCompanyIds,
    });
    return Object.freeze({
      companyIds,
      relationId: listed.relationId,
      part: listed.part,
      fields: new Map(
        [...listed.fields].filter(([id]) => !neverFieldIds.includes(id)),
      ),
    });
  }

  /**
   * LINK-START-1: the links the owner lets the form suggest, for a new record
   * that names these others. Only who may make the record is told, and only
   * what they may read. It confers nothing: what they save is their choice.
   */
  async suggestLinks(
    view: IssuedRequestRuntimeView,
    operationId: string,
    relations: Readonly<Record<string, string>>,
    company: string | null,
  ): Promise<readonly SuggestedLink[]> {
    return (
      await this.suggestStarts(view, operationId, { relations }, company)
    ).flatMap(({ fieldId, value, link, from }) =>
      link && typeof value === 'string' && from !== undefined
        ? [{ relationId: fieldId, recordId: value, from }]
        : [],
    );
  }

  /** CHOICE-MEMORY-1: the same of every field, with what the person has typed
   * so far. */
  async suggestStarts(
    view: IssuedRequestRuntimeView,
    operationId: string,
    typed: {
      readonly relations: Readonly<Record<string, string>>;
      readonly values?: Readonly<Record<string, unknown>>;
      readonly above?: Readonly<Record<string, unknown>>;
    },
    company: string | null,
  ): Promise<readonly SuggestedStart[]> {
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    ) as RegisteredRecordOperationDefinition | undefined;
    if (
      definition?.effect.kind !== 'createRecordEffect' ||
      !proposedStarts(definition.inputContract).length ||
      !this.executor?.suggestStarts ||
      (await this.mayByRight(view, [operationId], company)) !== 'eligible'
    )
      return [];
    return this.executor.suggestStarts({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      ...typed,
      company,
    });
  }

  /**
   * CHOICE-MEMORY-1: what was chosen before in a field when these others were
   * the same: value, how often, when last and by whom, or null. For every
   * engine that has values and no record yet. It answers by the rights of
   * `view`, whoever that is, writes nothing and confers nothing.
   */
  async proposeChoices(
    view: IssuedRequestRuntimeView,
    question: ChoiceQuestion,
  ): Promise<readonly (ProposedChoice | null)[]> {
    assertRequestRuntimeView(view);
    return (
      (await this.executor?.proposeChoices?.({
        view,
        context: trustedContextForRequestRuntimeView(view),
        ...question,
      })) ?? question.same.map(() => null)
    );
  }

  /**
   * FIRST-GUESS-1: what may be guessed for new records of these actions, by
   * the rights of `view`; or, with a question, for one field without a record.
   */
  async guessAsks(
    view: IssuedRequestRuntimeView,
    asked: readonly GuessCase[] | GuessQuestion,
    company: string | null,
  ): Promise<GuessAsks | null> {
    assertRequestRuntimeView(view);
    const cases: Parameters<
      NonNullable<SemanticOperationExecutor['guessAsks']>
    >[0]['cases'][number][] = [];
    if ('cases' in asked)
      for (const { same } of asked.cases)
        cases.push({
          entityId: asked.entityId,
          fieldId: asked.fieldId,
          record: { values: {}, links: {}, given: same },
        });
    else {
      const may = new Map<string, string | null>();
      for (const one of asked) {
        if (!may.has(one.operationId)) {
          const definition = readPinnedOperationCatalog(view).find(
            (op) => op.operationId === one.operationId,
          ) as RegisteredRecordOperationDefinition | undefined;
          may.set(
            one.operationId,
            definition?.effect.kind === 'createRecordEffect' &&
              (await this.mayByRight(view, [one.operationId], company)) ===
                'eligible'
              ? definition.effect.entity.targetId
              : null,
          );
        }
        const entityId = may.get(one.operationId);
        // Its place among the cases stays, also where nothing is asked.
        cases.push({
          entityId: entityId ?? '',
          record: {
            values: one.values ?? {},
            links: one.relations,
            ...(one.above && { above: one.above }),
          },
          ...(one.not && { not: one.not }),
          ...(one.shows && { shows: one.shows }),
        });
      }
    }
    return (
      (await this.executor?.guessAsks?.({
        view,
        context: trustedContextForRequestRuntimeView(view),
        cases,
        company,
      })) ?? null
    );
  }

  /**
   * FIRST-GUESS-1: a guess for the blank fields of new records, one list for
   * each, where nothing was chosen before. One question for all of them.
   * Without a model there are none. It writes nothing.
   */
  guessStarts(
    _view: IssuedRequestRuntimeView,
    cases: readonly GuessCase[],
    company: string | null,
  ): Promise<readonly (readonly SuggestedStart[])[]> {
    void company;
    return Promise.resolve(cases.map(() => []));
  }

  /**
   * FIRST-GUESS-1: the same for an engine that has words and no record yet.
   * `proposeChoices` never answers with a guess: whoever asks here knows that
   * it is none of a person's choices and no proof of anything.
   *
   * THE RULE OF THE CALLER: an answer is only shown to a person. No program
   * writes it into a record, a draft, a rule or a proof; only a person's save
   * does. `test/architecture/first-guess.test.ts` holds who calls this, and
   * where each of them shows it.
   */
  guessChoices(
    _view: IssuedRequestRuntimeView,
    question: GuessQuestion,
  ): Promise<readonly (GuessedChoice | null)[]> {
    return Promise.resolve(question.cases.map(() => null));
  }

  /** CHOICE-MEMORY-1: before a press that makes many records by this action. */
  async askChoicesTogether(
    view: IssuedRequestRuntimeView,
    operationId: string,
    records: Parameters<
      NonNullable<SemanticOperationExecutor['askChoicesTogether']>
    >[0]['records'],
    company: string | null,
  ): Promise<void> {
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    ) as RegisteredRecordOperationDefinition | undefined;
    if (definition?.effect.kind === 'createRecordEffect')
      await this.executor?.askChoicesTogether?.({
        view,
        context: trustedContextForRequestRuntimeView(view),
        definition,
        records,
        company,
      });
  }

  /**
   * RENTAL-FORMS-1: the review of a Task step whose executor can say what it
   * would do; null when it cannot. Only a person who may start the operation
   * in that company sees it, and it confers nothing.
   */
  async previewTaskStep(
    view: IssuedRequestRuntimeView,
    operationId: string,
    at: Pick<
      TaskStepPreviewRequest,
      'recordId' | 'expectedRevision' | 'company' | 'retryOf' | 'answers'
    >,
  ): Promise<TaskStepPreview | null> {
    await this.#requireOwn(view, operationId, at.recordId);
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (!definition || !isRegisteredCapabilityOperation(definition))
      return null;
    const executor = this.#capabilityExecutors.get(
      definition.effect.capability.targetId,
    );
    const readBackDefinition = registeredQueryFromPinnedView(
      view,
      definition.readBackQueryId,
    );
    if (!executor?.previewTaskStep || !readBackDefinition) return null;
    if ((await this.mayByRight(view, [operationId], at.company)) !== 'eligible')
      throw new SemanticOperationPolicyDeniedError(operationId, view);
    const preview = await executor.previewTaskStep({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      readBackDefinition,
      ...at,
    });
    if (preview?.kind === 'refused' && preview.ways) {
      const { ways, ...refused } = preview;
      const open: StepWayOut[] = [];
      for (const { needs = [], ...way } of ways)
        if (
          (
            await Promise.all(
              [way.operationId, ...needs].map((id) =>
                this.mayByRight(view, [id], at.company),
              ),
            )
          ).every((answer) => answer === 'eligible')
        )
          open.push(way);
      return open.length ? { ...refused, ways: open } : refused;
    }
    if (preview?.kind !== 'preview' || !preview.needs) return preview;
    const { needs, ...shown } = preview;
    const refusal = await this.#withoutRight(
      view,
      needs,
      at.company,
      movesLines(view, operationId)
        ? 'moving these lines needs it. Nothing was moved.'
        : undefined,
    );
    return refusal ? { kind: 'refused', message: refusal } : shown;
  }

  /** START-UNDO-1: which of these actions the person may not press here. */
  async #withoutRight(
    view: IssuedRequestRuntimeView,
    operationIds: readonly string[],
    company: string,
    why = 'undoing this needs it. Nothing was undone.',
  ): Promise<string | null> {
    const catalog = readPinnedOperationCatalog(view);
    for (const id of operationIds)
      if ((await this.mayByRight(view, [id], company)) !== 'eligible')
        return `You may not press “${catalog.find((op) => op.operationId === id)?.label ?? 'one of the actions this needs'}”, and ${why} Ask somebody who may.`;
    return null;
  }

  /**
   * COUNT-BOOKS-1: whether the operation books money whose figures a person
   * has to read on the document's own page before they say yes. A caller that
   * cannot show them (the assistant) sends the person there. `recordId` is
   * null for a document that does not exist yet.
   */
  async showsFiguresFirst(
    view: IssuedRequestRuntimeView,
    operationId: string,
    at: { readonly recordId: string | null; readonly company: string },
  ): Promise<boolean> {
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (!definition || !isRegisteredCapabilityOperation(definition))
      return false;
    const executor = this.#capabilityExecutors.get(
      definition.effect.capability.targetId,
    );
    const readBackDefinition = registeredQueryFromPinnedView(
      view,
      definition.readBackQueryId,
    );
    if (!executor?.showsFiguresFirst || !readBackDefinition) return false;
    return executor.showsFiguresFirst({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      readBackDefinition,
      ...at,
    });
  }

  /**
   * LINKED-STEP-MOVE (amendment 1c): each move step's target admitted as the
   * by-hand press admits it -- lifecycle active, a state move, precondition
   * admitted for execution, a q0 get read-back on B's type. A target that
   * fails is left out; the runner refuses the step (`refused`).
   */
  #linkedMoveTargets(
    view: IssuedRequestRuntimeView,
    steps: readonly CompiledLinkedStep[],
  ): readonly LinkedMoveTarget[] {
    const catalog = readPinnedOperationCatalog(view);
    const targets: LinkedMoveTarget[] = [];
    for (const step of steps) {
      if (step.operationKind !== 'move') continue;
      const target = catalog.find((op) => op.operationId === step.operationId);
      if (
        !target ||
        target.lifecycle !== 'active' ||
        target.effect.kind !== 'transitionStateEffect' ||
        target.effect.entity.targetId !== step.targetEntityId ||
        admitPredicateForExecution(target.precondition, 'operationPrecondition')
          .outcome !== 'admitted'
      )
        continue;
      const readBack = registeredQueryFromPinnedView(
        view,
        target.readBackQueryId,
      );
      if (
        !readBack ||
        readBack.lifecycle !== 'active' ||
        readBack.tier !== 'q0' ||
        readBack.queryType !== 'get' ||
        readBack.sourceEntityId !== step.targetEntityId ||
        inspectPredicateForExecution(readBack.filter).outcome !== 'accepted'
      )
        continue;
      const definition = target as RegisteredTransitionOperationDefinition;
      targets.push(
        Object.freeze({
          stepId: step.stepId,
          definition,
          readBackDefinition: readBack,
          elsewhere: catalog.flatMap((other): LinkedMoveElsewhere[] =>
            other.lifecycle === 'active' &&
            other.effect.kind === 'transitionStateEffect' &&
            other.effect.entity.targetId === step.targetEntityId &&
            other.effect.stateFieldId === definition.effect.stateFieldId &&
            other.effect.toStateId === definition.effect.toStateId &&
            other.effect.fromStateId !== definition.effect.fromStateId
              ? [
                  {
                    definition:
                      other as RegisteredTransitionOperationDefinition,
                    readBackDefinition: readBack,
                    usable:
                      other.readBackQueryId === readBack.queryId &&
                      ordinaryMove(other),
                  },
                ]
              : [],
          ),
        }),
      );
    }
    return Object.freeze(targets);
  }

  /**
   * LINKED-STEP-MOVE (note §3.3, amendment 3): the decisions a by-hand press
   * of B's move makes, with the same inputs -- boundary over B's input,
   * B's move permission over `{legalEntityId}` -- accepted only when both
   * ALLOW at A's decision epoch. Only an operation a step of this move names.
   */
  async #authorizeLinkedMove(
    view: IssuedRequestRuntimeView,
    steps: readonly CompiledLinkedStep[],
    operationId: string,
    input: ImmutableJsonValue,
    company: string,
    epoch: string,
  ): Promise<'allow' | 'deny' | 'epoch'> {
    const target = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (
      !target ||
      !this.#linkedMoveTargets(view, steps).some(
        ({ definition, elsewhere }) =>
          definition.operationId === operationId ||
          elsewhere?.some(
            (one) => one.usable && one.definition.operationId === operationId,
          ),
      )
    )
      return 'deny';
    return this.#authorizeBoth(view, target, input, company, epoch);
  }

  /** DELIVER-UNIT-1: only the stock operation a step's own booking names. */
  async #authorizeLinkedStock(
    view: IssuedRequestRuntimeView,
    steps: readonly CompiledLinkedStep[],
    stockOperationId: string,
    company: string,
    epoch: string,
  ): Promise<'allow' | 'deny' | 'epoch'> {
    const catalog = readPinnedOperationCatalog(view);
    return steps.some(
      ({ operationId }) =>
        linkableBooking(
          catalog.find((op) => op.operationId === operationId) as never,
        )?.stockOperationId === stockOperationId,
    )
      ? this.#authorizeUnitStock(
          view,
          stockOperationId,
          { legalEntityId: company },
          company,
          epoch,
        )
      : 'deny';
  }

  /** The boundary and the operation's own permission in one company, accepted
   * only when both ALLOW at `epoch`. */
  async #authorizeBoth(
    view: IssuedRequestRuntimeView,
    target: { readonly operationId: string; readonly permissionId: string },
    input: ImmutableJsonValue,
    company: string,
    epoch: string,
  ): Promise<'allow' | 'deny' | 'epoch'> {
    const operationId = target.operationId;
    const boundary = await authorizeCurrentPolicy(
      this.currentPolicy,
      view,
      OPERATION_BOUNDARY_PERMISSION_ID,
      Object.freeze({
        input,
        kind: 'semanticOperationPolicyInput',
        operationId,
        requestId: view.requestId,
        schemaVersion: OPERATION_POLICY_INPUT_VERSION,
      }),
    );
    if (boundary.decision !== 'ALLOW') return 'deny';
    const permission = await authorizeCurrentPolicy(
      this.currentPolicy,
      view,
      target.permissionId,
      Object.freeze({
        input: Object.freeze({ legalEntityId: company }),
        kind: 'registeredSemanticOperationPolicyInput',
        operationId,
        requestId: view.requestId,
        schemaVersion: OPERATION_POLICY_INPUT_VERSION,
      }),
    );
    if (permission.decision !== 'ALLOW') return 'deny';
    return boundary.policyVersion === epoch &&
      permission.policyVersion === epoch
      ? 'allow'
      : 'epoch';
  }

  /** GOING-OUT-1: the bills to issue or to pay first, where an action or a
   * hand-over that waits for them was stopped: a page links to each. */
  async previewUnpaid(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    company: string,
  ): Promise<readonly UnpaidBill[]> {
    await this.#requireOwn(view, operationId, recordId);
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    const entityId =
      definition?.effect.kind === 'transitionStateEffect'
        ? definition.effect.conditions?.some(({ kind }) => kind === 'billsPaid')
          ? definition.effect.entity.targetId
          : undefined
        : definition &&
            isRegisteredCapabilityOperation(definition) &&
            (definition.booking?.operation === 'start' ||
              definition.booking?.operation === 'swap')
          ? definition.booking.ownerEntity
          : undefined;
    if (
      entityId === undefined ||
      !this.executor?.previewUnpaid ||
      (await this.mayByRight(view, [operationId], company)) !== 'eligible'
    )
      return [];
    return this.executor.previewUnpaid({
      view,
      context: trustedContextForRequestRuntimeView(view),
      entityId,
      recordId,
      company,
    });
  }

  /** GOING-OUT-1: why this booking may not be handed over now, by what the
   * company asked of its record; null when it may, or when nothing is asked. */
  async previewGoingOut(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    company: string,
  ): Promise<string | null> {
    await this.#requireOwn(view, operationId, recordId);
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (
      !definition ||
      !isRegisteredCapabilityOperation(definition) ||
      (await this.mayByRight(view, [operationId], company)) !== 'eligible'
    )
      return null;
    const executor = this.#capabilityExecutors.get(
      definition.effect.capability.targetId,
    );
    return (
      (await executor?.previewGoingOut?.({
        view,
        context: trustedContextForRequestRuntimeView(view),
        definition,
        recordId,
        company,
      })) ?? null
    );
  }

  /**
   * UNIT-STOCK-2: what a Hand over, Return or Exchange would move, for the person's
   * review. Null when the operation moves no stock for this booking; refused
   * when the booking is not one that could. Asked
   * only of someone who may press both halves; `invoke` decides again.
   */
  async previewUnitStock(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    bookingId: string,
    company: string,
    replacementResourceId?: string,
    correction?: UseCorrection,
  ): Promise<UnitStockPreview | null> {
    await this.#requireOwn(view, operationId, recordId);
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (!definition || !isRegisteredCapabilityOperation(definition))
      throw new NoSuchRegisteredOperationError(operationId, view);
    const stock =
      definition.booking?.bindingVersion === 'booking.fulfilment/v1'
        ? definition.booking.stock?.operationId
        : undefined;
    if (!stock) return null;
    for (const needed of [operationId, stock])
      if ((await this.mayByRight(view, [needed], company)) !== 'eligible')
        throw needed === stock
          ? new Error('booking.stockNotPermitted')
          : new SemanticOperationPolicyDeniedError(operationId, view);
    const executor = this.#capabilityExecutors.get(
      definition.effect.capability.targetId,
    );
    if (!executor?.previewUnitStock)
      throw new NoSuchRegisteredCapabilityError(
        definition.effect.capability.targetId,
        operationId,
      );
    return executor.previewUnitStock({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      recordId,
      bookingId,
      company,
      ...(replacementResourceId !== undefined && { replacementResourceId }),
      ...(correction && { correction }),
    });
  }

  /**
   * BOOKING-EDGES-1: which stage the other unit of an exchange takes over, for
   * the review, with what the owner's own rules on its action say of it. Null
   * when none changes. Asked of who may press the exchange.
   */
  async previewExchangeStage(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    bookingId: string,
    company: string,
    replacementResourceId: string,
  ): Promise<ExchangeStage | null> {
    await this.#requireOwn(view, operationId, recordId);
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (
      !definition ||
      !isRegisteredCapabilityOperation(definition) ||
      definition.booking?.operation !== 'swap'
    )
      return null;
    if ((await this.mayByRight(view, [operationId], company)) !== 'eligible')
      throw new SemanticOperationPolicyDeniedError(operationId, view);
    const stage = await this.#capabilityExecutors
      .get(definition.effect.capability.targetId)
      ?.previewExchangeStage?.({
        view,
        context: trustedContextForRequestRuntimeView(view),
        definition,
        recordId,
        bookingId,
        company,
        replacementResourceId,
      });
    if (!stage?.operationId) return stage ?? null;
    const mine = await this.#mayPressUnitMove(
      view,
      stage.operationIds ?? [stage.operationId],
      company,
    );
    if (!mine) return { ...stage, denied: true };
    const move = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === mine,
    ) as RegisteredTransitionOperationDefinition;
    const refusal = await this.executor?.previewMoveRefusal?.({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition: move,
      recordId: replacementResourceId,
      company,
    });
    // OUTSIDE-1-A4: nobody agrees to words inside an exchange.
    const words = wordsElsewhere(
      move.label ?? 'This action',
      await this.previewWords(view, mine, replacementResourceId, company),
    );
    const stop = refusal ?? (words?.sure ? words.sentence : undefined);
    const warnings = [
      ...(await this.previewMoveWarnings(
        view,
        mine,
        replacementResourceId,
        company,
      )),
      ...(words && !words.sure ? [words.sentence] : []),
    ];
    return {
      ...stage,
      operationId: mine,
      ...(warnings.length ? { warnings } : {}),
      ...(stop ? { refusal: stop } : {}),
    };
  }

  async #mayPressUnitMove(
    view: IssuedRequestRuntimeView,
    operationIds: readonly string[],
    company: string,
  ): Promise<string | null> {
    for (const operationId of operationIds)
      if ((await this.mayByRight(view, [operationId], company)) === 'eligible')
        return operationId;
    return null;
  }

  /**
   * EXCHANGE-ASKS-1: what the company wants to know of this exchange, before the
   * yes: whether the two are of one kind, and whether it makes a record, calls
   * off the last one's, or writes none down before the hand-over. Null where it
   * asks neither. Asked of who may press it; a kind is told by its ID alone.
   */
  async previewExchangeAsks(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    booking: {
      readonly id: string;
      readonly revision: number;
      readonly resourceId: string;
    },
    company: string,
    replacementId: string,
  ): Promise<ExchangeAsksPreview | null> {
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId && op.lifecycle === 'active',
    );
    const asks = exchangeAsksOf(definition);
    const host = this.executor?.openedRecords;
    if (!definition || !asks || !host) return null;
    if ((await this.mayByRight(view, [operationId], company)) !== 'eligible')
      throw new SemanticOperationPolicyDeniedError(operationId, view);
    const context = trustedContextForRequestRuntimeView(view);
    const { sameRelationId, record } = asks;
    if (sameRelationId) {
      const kinds = await host.linked({
        view,
        context,
        relationId: sameRelationId,
        recordIds: [booking.resourceId, replacementId],
      });
      const [first, other] = [booking.resourceId, replacementId].map(
        (id) => kinds.linked[id] ?? null,
      );
      if (!first || first !== other)
        return {
          otherKind: {
            entityId: kinds.entityId,
            first: first ?? null,
            other: other ?? null,
          },
        };
    }
    if (!record) return {};
    const { returned, undo } = await host.before({
      view,
      context,
      definition,
      recordId,
      bookingId: booking.id,
      bookingRevision: booking.revision,
      exchange: { record, replacementId, effectiveAt: null, reason: null },
    });
    const { entityId, undoOperationId } = record;
    if (undo && undoOperationId)
      return {
        undoes: { entityId, undoOperationId, recordId: undo.recordId },
      };
    return returned ? { makes: entityId } : {};
  }

  /** The person's own press of the action an exchange's review named: one
   * ordinary move of the booked type, nothing wider. */
  async #pressUnitMove(
    view: IssuedRequestRuntimeView,
    exchange: RegisteredCapabilityOperationDefinition,
    channel: TrustedInvocationChannel,
    operationId: string,
    unitId: string,
    expectedRevision: number,
    company: string,
    idempotencyKey: string,
  ): Promise<void> {
    const move = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId,
    );
    if (
      !move ||
      move.effect.kind !== 'transitionStateEffect' ||
      move.effect.entity.targetId !== exchange.booking?.resourceEntity ||
      !ordinaryMove(move)
    )
      throw new NoSuchRegisteredOperationError(operationId, view);
    const input = { recordId: unitId, expectedRevision };
    const pressed = await this.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey,
        confirmationGrant: this.mediation.issueOrdinaryGrant(
          view,
          operationId,
          input,
        ),
      },
      this.mediation.issueInvocation(view, channel, company),
    );
    // Not thrown, but not done either: the exchange goes back with it.
    if (pressed.outcome !== 'succeeded')
      throw new SemanticOperationExecutionFailedError();
  }

  /** HIRE-CORRECT-1: the owner's own update that takes these dates. Another
   * record, type or field cannot be reached from here. */
  async #editOwnerDates(
    view: IssuedRequestRuntimeView,
    change: RegisteredCapabilityOperationDefinition,
    channel: TrustedInvocationChannel,
    values: Readonly<Record<string, ImmutableJsonValue>>,
    recordId: string,
    expectedRevision: number,
    company: string,
    idempotencyKey: string,
  ): Promise<void> {
    const update = ownerDatesUpdate(
      readPinnedOperationCatalog(view),
      String(change.booking?.ownerEntity),
      Object.keys(values),
    );
    if (!update) throw new NoSuchRegisteredOperationError('update', view);
    const input = ownerDatesInput(values, recordId, expectedRevision);
    const request = {
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId: update.operationId,
      input,
      idempotencyKey,
      confirmationGrant:
        update.confirmation === 'humanRequired'
          ? this.mediation.issueOrdinaryGrant(view, update.operationId, input)
          : null,
    };
    const invocation = this.mediation.issueInvocation(view, channel, company);
    // RECORD-FOLLOWS-2: what follows the record is done by the change of dates
    // itself, which is the press; this edit is only a part of it.
    const edited = this.#followedBy(view, change).length
      ? await this.#invokeAlone(view, request, invocation, update)
      : await this.invoke(view, request, invocation);
    if (edited.outcome !== 'succeeded')
      throw new SemanticOperationExecutionFailedError();
  }

  /** UNIT-STOCK-1: only the stock operation this booking operation names. */
  async #authorizeUnitStock(
    view: IssuedRequestRuntimeView,
    operationId: string,
    input: ImmutableJsonValue,
    company: string,
    epoch: string,
  ): Promise<'allow' | 'deny' | 'epoch'> {
    const target = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId && op.lifecycle === 'active',
    );
    if (!target) return 'deny';
    return this.#authorizeBoth(view, target, input, company, epoch);
  }

  async #previewEligibility(
    view: IssuedRequestRuntimeView,
    operationIds: readonly string[],
    legalEntityId: string | null,
    taskWillConfirm: boolean,
    /** ROLE-SHARED-1: asked by a page whose own press this would be. */
    tickCompanyId?: string,
  ): Promise<'eligible' | 'ineligible'> {
    assertRequestRuntimeView(view);
    const catalog = readPinnedOperationCatalog(view);
    const allows = async (permissionId: string, operationId: string) => {
      const decision = await authorizeCurrentPolicy(
        this.currentPolicy,
        view,
        permissionId,
        Object.freeze({
          input: Object.freeze(legalEntityId === null ? {} : { legalEntityId }),
          kind: 'semanticOperationEligibilityPolicyInput',
          operationId,
          ...(tickCompanyId ? { pressCompanyId: tickCompanyId } : {}),
          requestId: view.requestId,
          schemaVersion: OPERATION_POLICY_INPUT_VERSION,
        }),
      );
      return (
        decision.decision === 'ALLOW' ||
        (tickCompanyId !== undefined && decision.rolePress !== undefined)
      );
    };
    for (const operationId of operationIds) {
      const definition = catalog.find(
        (candidate) => candidate.operationId === operationId,
      );
      if (
        !definition ||
        definition.lifecycle !== 'active' ||
        (!taskWillConfirm && definition.confirmation === 'humanRequired') ||
        !(await allows(OPERATION_BOUNDARY_PERMISSION_ID, operationId)) ||
        !(await allows(definition.permissionId, operationId))
      )
        return 'ineligible';
    }
    return 'eligible';
  }

  /**
   * PARTS-2: whether no part keeps this act from being done here now. All acts
   * of the release are asked at once, once for a request and company; an answer
   * that does not come refuses the page and never draws a button too many.
   */
  async actStands(
    view: IssuedRequestRuntimeView,
    act: RegisteredOperationDefinition | string,
    company: string | null,
  ): Promise<boolean> {
    if (!partsHaveWidth()) return true;
    const { executor } = this;
    if (!executor?.partsStand) return false;
    const known =
      standing.get(view) ?? new Map<string, Promise<ReadonlySet<string>>>();
    standing.set(view, known);
    const at = company ?? '';
    const all =
      known.get(at) ??
      executor.partsStand(
        { view, context: trustedContextForRequestRuntimeView(view) },
        [
          ...new Set([
            ...readPinnedOperationCatalog(view).flatMap(actsOfOperation),
            ...Object.keys(STEP_CATALOG),
          ]),
        ].sort(),
        company,
      );
    known.set(at, all);
    const stands = await all;
    const operation =
      typeof act === 'string'
        ? readPinnedOperationCatalog(view).find(
            ({ operationId }) => operationId === act,
          )
        : act;
    return (operation ? actsOfOperation(operation) : [String(act)]).every(
      (one) => stands.has(one),
    );
  }

  async previewLineFill(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
  ): Promise<LineFillPreview> {
    await this.#requireOwn(view, operationId, recordId);
    assertRequestRuntimeView(view);
    const op = readPinnedOperationCatalog(view).find(
      (o) => o.operationId === operationId,
    );
    if (
      !op ||
      !isRegisteredCapabilityOperation(op) ||
      !op.lineFill ||
      !this.executor?.previewLineFill
    )
      throw new NoSuchRegisteredOperationError(operationId, view);
    return this.executor.previewLineFill(
      this.#lineFillRequest(view, op.lineFill, recordId),
    );
  }

  #lineFillRequest(
    view: IssuedRequestRuntimeView,
    binding: LineFillBinding,
    recordId: string | null,
  ): LineFillRequest {
    if (
      !recordId ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu.test(recordId)
    )
      throw new LineFillRefusal('lineFill.sourceUnavailable');
    const ops = readPinnedOperationCatalog(view);
    const writer = (id: string, entity: string, kind: string) => {
      const op = ops.find((o) => o.operationId === id);
      if (
        !op ||
        !('entity' in op.effect) ||
        op.effect.kind !== kind ||
        op.effect.entity.targetId !== entity ||
        op.lifecycle !== 'active'
      )
        throw new LineFillRefusal('lineFill.sourceUnavailable');
      return op as RegisteredRecordOperationDefinition;
    };
    const update = writer(
      binding.updateOperation,
      binding.targetEntity,
      'updateRecordEffect',
    );
    const create = writer(
      binding.createOperation,
      binding.targetLineEntity,
      'createRecordEffect',
    );
    const reads = binding.reads.map((r) => {
      const query = registeredQueryFromPinnedView(view, r.query);
      if (
        !query ||
        query.lifecycle !== 'active' ||
        query.sourceEntityId !== r.entity ||
        query.tier !== 'q0' ||
        query.queryType !== 'get' ||
        inspectPredicateForExecution(query.filter).outcome !== 'accepted'
      )
        throw new LineFillRefusal('lineFill.sourceUnavailable');
      return query;
    });
    return {
      binding,
      view,
      context: trustedContextForRequestRuntimeView(view),
      recordId,
      update,
      create,
      parentGuards: parentGuardsFromCatalog(ops),
      readBack: reads.find((q) => q.queryId === update.readBackQueryId)!,
      authorize: async (company) => {
        const allow = async (id: string, input: ImmutableJsonValue) => {
          const d = await authorizeCurrentPolicy(
            this.currentPolicy,
            view,
            id,
            input,
          );
          if (
            d.decision !== 'ALLOW' ||
            d.policyVersion !== view.entryPolicyVersion
          )
            throw new LineFillRefusal('lineFill.sourceUnavailable');
        };
        for (const op of [
          { operationId: binding.id, permissionId: update.permissionId },
          update,
          create,
        ]) {
          const input = {
            input: { legalEntityId: company },
            operationId: op.operationId,
            requestId: view.requestId,
            schemaVersion: OPERATION_POLICY_INPUT_VERSION,
          };
          await allow(OPERATION_BOUNDARY_PERMISSION_ID, {
            ...input,
            kind: 'semanticOperationPolicyInput',
          });
          await allow(op.permissionId, {
            ...input,
            kind: 'registeredSemanticOperationPolicyInput',
          });
        }
        await allow(LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID, {
          legalEntityId: company,
        });
        for (const q of reads) {
          const input = {
            queryId: q.queryId,
            requestId: view.requestId,
            schemaVersion: 'northstar.semantic-query-policy-input/v1',
            arguments: {
              legalEntityId: company,
              ...(q.legalEntityScope && {
                [q.legalEntityScope.operand.parameterId]: company,
              }),
            },
          };
          await allow(QUERY_BOUNDARY_PERMISSION_ID, {
            ...input,
            kind: 'semanticQueryPolicyInput',
          });
          await allow(q.permissionId, {
            ...input,
            kind: 'registeredSemanticQueryPolicyInput',
          });
        }
        // JOB-GAPS-276: every reason for which a read would keep an amount, or
        // the currency it is in, from this person: a role, a cost, a price.
        const amounts = binding.amounts?.flatMap(amountFieldIds) ?? [];
        return amounts.length
          ? [
              ...(await fieldsWithheldFrom(
                this.currentPolicy,
                view,
                amounts,
                undefined,
                [company],
              )),
            ]
          : [];
      },
    };
  }

  async invoke(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
  ): Promise<SemanticOperationResultEnvelope> {
    assertRequestRuntimeView(view);
    const definition = this.#pressed(view, requestInput);
    // RECORD-FOLLOWS-1: what follows the record this changes is done with it.
    const entries = definition ? this.#followedBy(view, definition) : [];
    const posted =
      definition && !entries.length
        ? this.#followedPosting(view, definition)
        : [];
    if (definition && posted.length) {
      const told = await tellAfterPosting(
        this.#followDoors(view, requestInput, invocation, definition, posted),
        view,
        parseSemanticOperationRequest(requestInput),
      );
      return told.lines.length
        ? withFollowNotes(told.result, told.lines)
        : told.result;
    }
    if (!definition || !entries.length)
      return this.#invokeAlone(view, requestInput, invocation, definition);
    try {
      const { result, lines } = await this.#pressFollowed(
        view,
        requestInput,
        invocation,
        definition,
        entries,
      );
      return lines.length ? withFollowNotes(result, lines) : result;
    } catch (error) {
      // A question to the person is no refused attempt; and what the press
      // itself refused inside a larger commit is recorded there already.
      if (
        error instanceof RecordFollowsReview ||
        (this.executor?.follows?.inside(view) &&
          !(error instanceof RecordFollowsRefusal))
      )
        throw error;
      const denied = error instanceof SemanticOperationPolicyDeniedError;
      await this.#recordNonAccepted(
        view,
        invocation,
        definition.operationId,
        denied ? 'DENIED' : 'FAILED',
        stableFailureCode(error),
        denied ? 'DENY' : 'ALLOW',
        view.entryPolicyVersion,
        linkedStepFailureDetails(error),
      );
      throw typedOperationFailure(error);
    }
  }

  /**
   * RECORD-FOLLOWS-1: what this press would do to the records that follow,
   * found by doing it and undoing it. Null: nothing, or it cannot be done; the
   * press itself then says why.
   */
  async previewFollows(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
  ): Promise<{
    readonly sentences: readonly string[];
    readonly digest: string;
  } | null> {
    assertRequestRuntimeView(view);
    const definition = this.#pressed(view, requestInput);
    const entries = definition ? this.#followedBy(view, definition) : [];
    if (!definition || !entries.length) return null;
    const { lines } = await this.#pressFollowed(
      view,
      requestInput,
      invocation,
      definition,
      entries,
      true,
    );
    return lines.length
      ? {
          sentences: lines.map(({ text }) => text),
          digest: followDigest(lines),
        }
      : null;
  }

  /**
   * SHOP-PLAN-2: edits of several records that one person confirmed together,
   * with what follows each: all of them, or none. Every edit is the ordinary
   * one, with its own right, checks and history. `ask` does it and undoes it.
   */
  async invokeAll(
    view: IssuedRequestRuntimeView,
    asked: {
      readonly company: string;
      readonly requests: readonly {
        readonly operationId: string;
        readonly idempotencyKey: string;
        readonly input: ImmutableJsonValue;
      }[];
      readonly ask?: true;
      /** The digest of what the person read that follows. */
      readonly read?: string | undefined;
      /** Told before each edit: a refusal is about the last one named. */
      readonly begins?: (at: number) => void;
    },
    invocation: TrustedSemanticOperationInvocation,
  ): Promise<{
    readonly sentences: readonly string[];
    readonly digest: string;
  }> {
    assertRequestRuntimeView(view);
    this.mediation.assertInvocation(view, invocation);
    const { requests, company } = asked;
    const catalog = readPinnedOperationCatalog(view);
    const definitions = requests.map(
      ({ operationId }) =>
        catalog.find(
          (op) =>
            op.operationId === operationId &&
            op.lifecycle === 'active' &&
            op.effect.kind === 'updateRecordEffect',
        ) ?? null,
    );
    const host = this.executor?.follows;
    const missing = definitions.indexOf(null);
    // Only a person on a page reads what each of them does and says yes.
    if (
      !requests.length ||
      missing >= 0 ||
      !host ||
      host.inside(view) ||
      invocation.channel !== 'UI'
    )
      throw new NoSuchRegisteredOperationError(
        requests[Math.max(0, missing)]?.operationId ?? '',
        view,
      );
    const [definition] = definitions;
    const entries = [
      ...new Set(definitions.flatMap((one) => this.#followedBy(view, one!))),
    ];
    let current = requests[0]!;
    try {
      const { lines } = await pressAllWithFollowers(
        this.#followDoors(view, current, invocation, definition!, entries),
        view,
        requests,
        company,
        attemptIdOf(requests.map(({ idempotencyKey }) => idempotencyKey)),
        {
          ...(asked.ask ? { ask: true as const } : {}),
          read: asked.read,
          channel: invocation.channel,
        },
        (request) => {
          current = requests.find((one) => one === request)!;
          asked.begins?.(requests.indexOf(current));
        },
      );
      return {
        sentences: lines.map(({ text }) => text),
        digest: lines.length ? followDigest(lines) : '',
      };
    } catch (error) {
      if (asked.ask || error instanceof RecordFollowsReview) throw error;
      // What the edit itself recorded went back with the rest: say it again.
      const denied = error instanceof SemanticOperationPolicyDeniedError;
      await this.#recordNonAccepted(
        view,
        invocation,
        current.operationId,
        denied ? 'DENIED' : 'FAILED',
        stableFailureCode(error),
        denied ? 'DENY' : 'ALLOW',
        view.entryPolicyVersion,
      );
      throw typedOperationFailure(error);
    }
  }

  /** The entries a press of this operation may set off, its steps included. */
  #followedBy(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
  ): readonly BoundFollower[] {
    const entries = boundFollowersOf(view.projections.surface.payload);
    if (
      !entries.length ||
      definition.lifecycle !== 'active' ||
      this.executor?.follows?.verifying()
    )
      return [];
    const made = (operationId: string) => {
      const target = generationTarget(view, operationId);
      return target ? [target] : [];
    };
    const dated =
      datedOwner(view, definition) ?? followedStop(view, definition, false);
    // RENT-STOPS-1: the button of a rule that goes by a stop gives its day too.
    const stops = entries.filter(
      (entry) =>
        entry.operationId === definition.operationId &&
        entry.date?.stopOf !== undefined,
    );
    const reached = entriesReached(entries, [
      ...('entity' in definition.effect
        ? [definition.effect.entity.targetId]
        : 'lineFill' in definition && definition.lineFill
          ? [definition.lineFill.targetEntity]
          : [...made(definition.operationId), ...(dated ? [dated] : [])]),
      ...ownOpenings(definition).map(({ opens }) => opens.entityId),
      ...this.#linkedOpenings(view, definition).map(
        ({ opens }) => opens.entityId,
      ),
      ...(declaresLinkedStep(definition)
        ? definition.effect.linkedSteps.flatMap((step) => [
            step.targetEntityId,
            ...made(step.operationId),
          ])
        : []),
    ]);
    return stops.length ? [...new Set([...stops, ...reached])] : reached;
  }

  /** The entries whose answer a posting of this very record may change: it is
   * received, finished, issued or void by an engine's own commit. */
  #followedPosting(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
  ): readonly BoundFollower[] {
    const entries = boundFollowersOf(view.projections.surface.payload);
    const own = postedType(definition) ?? followedStop(view, definition, true);
    if (
      !entries.length ||
      !own ||
      definition.lifecycle !== 'active' ||
      !this.executor?.follows ||
      this.executor.follows.verifying()
    )
      return [];
    // DROP-SHIP-1: goods that leave with the arrival are a second document.
    const others = otherHalves(
      view.projections.operation.payload,
      definition.operationId,
    );
    const types = [
      own,
      ...readPinnedOperationCatalog(view).flatMap((op) =>
        others.includes(op.operationId) ? [postedType(op)] : [],
      ),
    ];
    return entries.filter(
      (entry) =>
        types.includes(entry.sourceEntityId) ||
        (entry.aboveEntityId !== undefined &&
          types.includes(entry.aboveEntityId)),
    );
  }

  /** Which records this request changes, and under which keys it makes any. */
  #followReach(
    view: IssuedRequestRuntimeView,
    request: FollowRequest,
  ): FollowReach {
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === request.operationId,
    );
    const input = isRecord(request.input) ? request.input : {};
    if (!definition) return { records: [], named: [], makes: [], steps: [] };
    const records: FollowRecord[] = [];
    if (typeof input.recordId === 'string') {
      const { recordId } = input;
      const fills = 'lineFill' in definition ? definition.lineFill : undefined;
      const stopOwner =
        followedStop(view, definition, false) ??
        followedStop(view, definition, true);
      const entityId =
        'entity' in definition.effect
          ? definition.effect.entity.targetId
          : (fills?.targetEntity ??
            postedType(definition) ??
            datedOwner(view, definition) ??
            stopOwner ??
            exchangeOwner(definition));
      const change: FollowChange | undefined = fills
        ? { kind: 'lines' }
        : (datedOwner(view, definition) ??
            stopOwner ??
            exchangeOwner(definition))
          ? { kind: 'values' }
          : followChange(definition);
      if (entityId)
        records.push({ entityId, recordId, ...(change ? { change } : {}) });
    }
    const steps = declaresLinkedStep(definition)
      ? definition.effect.linkedSteps
      : [];
    const reviewed = ReviewedLinkedSteps.safeParse(input.linkedSteps).data;
    const does = (reviewed ?? []).flatMap((told) => {
      const compiled = steps.find(({ stepId }) => stepId === told.stepId);
      return compiled && runsStep(told) ? [{ compiled, reviewed: told }] : [];
    });
    const catalog = readPinnedOperationCatalog(view);
    for (const { compiled, reviewed: told } of does) {
      const step = catalog.find(
        (op) => op.operationId === compiled.operationId,
      );
      const change = step && followChange(step);
      records.push({
        entityId: compiled.targetEntityId,
        recordId: told.targetRecordId,
        ...(change ? { change } : {}),
      });
    }
    // The company's own record is no link of the design.
    const above = new Map(
      boundFollowersOf(view.projections.surface.payload).flatMap((entry) => [
        ...(entry.above && entry.aboveEntityId
          ? [[entry.above.relationId, entry.aboveEntityId] as const]
          : []),
        ...(entry.lineOf
          ? [[entry.lineOf.relationId, entry.lineOf.entityId] as const]
          : []),
      ]),
    );
    const links = [
      ...Object.entries(isRecord(input.relations) ? input.relations : {}),
      ...(definition.effect.kind === 'setRelationEffect'
        ? [[definition.effect.relationId ?? '', input.target] as const]
        : []),
    ];
    const exchanged = exchangeOwner(definition)
      ? exchangeReach(definition, input)
      : null;
    return {
      records,
      ...(exchanged ? { units: exchanged.units } : {}),
      named: [
        ...(exchanged?.named ?? []),
        ...links.flatMap(([relationId, recordId]) => {
          const entityId = above.get(relationId);
          return entityId && typeof recordId === 'string'
            ? [{ entityId, recordId }]
            : [];
        }),
      ],
      makes: [
        ...(generationTarget(view, definition.operationId)
          ? [request.idempotencyKey]
          : []),
        ...steps
          .filter(({ operationId }) => generationTarget(view, operationId))
          .map(({ stepId }) => stepRequestKey(request.idempotencyKey, stepId)),
      ],
      steps: does,
    };
  }

  async #pressFollowed(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    definition: RegisteredOperationDefinition,
    entries: readonly BoundFollower[],
    ask = false,
  ) {
    this.mediation.assertInvocation(view, invocation);
    const host = this.executor?.follows;
    // Never the press alone: without a host nothing is recorded.
    if (!host)
      throw new NoSuchRegisteredOperationError(definition.operationId, view);
    const request = parseSemanticOperationRequest(requestInput);
    const input = isRecord(request.input) ? request.input : {};
    const { channel, recordCompanyId } = invocation;
    const doors = this.#followDoors(
      view,
      requestInput,
      invocation,
      definition,
      entries,
    );
    // EXCHANGE-ASKS-1: the record this exchange calls off is one it changes, so
    // it is locked, and read before, with the others. Looked at again inside.
    const [undone] = await this.#exchangeUndoes(view, definition, input);
    return pressWithFollowers(
      undone
        ? {
            ...doors,
            reach: (own, asked) => {
              const reach = doors.reach(own, asked);
              return asked.idempotencyKey === request.idempotencyKey
                ? { ...reach, records: [...reach.records, undone] }
                : reach;
            },
          }
        : doors,
      view,
      request,
      recordCompanyId ??
        (typeof input.legalEntityId === 'string' ? input.legalEntityId : null),
      entries,
      attemptIdOf([request.idempotencyKey]),
      {
        ...(ask ? { ask: true as const } : {}),
        read: invocation.follows,
        channel,
      },
    );
  }

  /** EXCHANGE-ASKS-1: the record that this exchange would call off, if any. */
  async #exchangeUndoes(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
    input: Readonly<Record<string, unknown>>,
  ): Promise<readonly FollowRecord[]> {
    const record = exchangeAsksOf(definition)?.record;
    const host = this.executor?.openedRecords;
    if (!record?.undoOperationId || !host) return [];
    const args = isRecord(input.arguments) ? input.arguments : {};
    const { undo } = await host.before({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      recordId: String(input.recordId),
      bookingId: typeof args.bookingId === 'string' ? args.bookingId : null,
      bookingRevision: args.bookingRevision,
      exchange: writtenBy(record, input),
    });
    return undo ? [{ entityId: record.entityId, recordId: undo.recordId }] : [];
  }

  #followDoors(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    definition: RegisteredOperationDefinition,
    entries: readonly BoundFollower[],
  ): FollowDoors<IssuedRequestRuntimeView, SemanticOperationResultEnvelope> {
    const host = this.executor?.follows;
    if (!host)
      throw new NoSuchRegisteredOperationError(definition.operationId, view);
    return {
      host,
      entries,
      reach: (own, asked) => this.#followReach(own, asked),
      opened: (result) => OPENED.get(result) ?? [],
      press: (own) =>
        this.#invokeAlone(own, requestInput, invocation, definition),
      deed: (own, deed, company) => {
        const operation = readPinnedOperationCatalog(own).find(
          (op) => op.operationId === deed.operationId,
        );
        // PARTS-2: what it follows from: this yes, and of its steps on other
        // records those that move a record of the type this follows. Any other
        // step that ends something lets nothing new begin.
        const from = new Set(
          entries.flatMap((one) =>
            [
              one.operationId,
              one.updateOperationId,
              one.takeUpOperationId,
              ...(one.callOffOperationIds ?? []),
            ].includes(deed.operationId)
              ? [one.sourceEntityId]
              : [],
          ),
        );
        const steps =
          'linkedSteps' in definition.effect
            ? (definition.effect.linkedSteps ?? [])
            : [];
        const did = [
          ...actsOfOperation(definition),
          ...steps.flatMap(({ operationId }) => {
            const step = readPinnedOperationCatalog(own).find(
              (op) => op.operationId === operationId,
            );
            const moved =
              step && 'entity' in step.effect
                ? step.effect.entity.targetId
                : undefined;
            return moved !== undefined && from.has(moved) ? [operationId] : [];
          }),
        ];
        return becauseOf(did, () =>
          this.#invokeOne(
            own,
            Object.freeze({
              ...deed,
              confirmationGrant:
                operation?.confirmation === 'humanRequired'
                  ? this.mediation.issueOrdinaryGrant(
                      own,
                      deed.operationId,
                      deed.input,
                    )
                  : null,
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            }),
            this.mediation.issueInvocation(own, invocation.channel, company),
            true,
          ),
        );
      },
      may: async (own, operationId, company) =>
        (await this.mayByRight(own, [operationId], company)) === 'eligible',
      mayRead: async (own, operationId, record, company) =>
        (await this.#mayReadLinkedMoveTarget(own, operationId, company)) &&
        (await this.#mayTouch(own, [record])),
      mayReadType: (own, operationId, company) =>
        this.#mayReadLinkedMoveTarget(own, operationId, company),
      key: stepRequestKey,
    };
  }

  /** One press as it is without followers. */
  async #invokeAlone(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    definition: RegisteredOperationDefinition | undefined,
  ): Promise<SemanticOperationResultEnvelope> {
    // CHANGE-ACT: a link that the action asks for is filled in with it.
    const links = definition ? askedLinksGiven(definition, requestInput) : [];
    if (links.length)
      return this.#invokeWithLinks(
        view,
        requestInput,
        invocation,
        definition as RegisteredTransitionOperationDefinition,
        links,
      );
    // CLOCKS-1: a clock that also starts the day, or work somebody only named.
    if (
      definition?.lifecycle === 'active' &&
      isRegisteredCapabilityOperation(definition) &&
      definition.timeClock
    ) {
      const starts = clockStarts(view, definition.timeClock, requestInput);
      if (starts)
        return this.#invokeClockIn(
          view,
          requestInput,
          invocation,
          definition,
          starts,
        );
    }
    const own = definition ? ownOpenings(definition) : [];
    if (own.length)
      return this.#invokeOpening(
        view,
        requestInput,
        invocation,
        definition!,
        own,
      );
    if (
      definition?.lifecycle === 'active' &&
      undoesFinish(readPinnedOperationCatalog(view), definition)
    )
      return this.#invokeWithPieces(view, requestInput, invocation, definition);
    // DELIVER-UNIT-1: a linked Return opens its record with this very press.
    const openings = definition ? this.#linkedOpenings(view, definition) : [];
    if (openings.length)
      return this.#invokeOpening(
        view,
        requestInput,
        invocation,
        definition!,
        openings,
      );
    // DROP-SHIP-1: goods that leave with the arrival that brings them, or the
    // undo of that. The person's yes names both halves; without it the press
    // is refused, never carried out by half.
    if (definition && definition.lifecycle === 'active') {
      const paired = await this.#pairedAsked(view, definition, requestInput);
      if (paired)
        return this.#invokePaired(view, definition, paired, invocation);
    }
    // LINES-FOLLOW-1: a line that is lowered with what goes back for it.
    if (definition?.lifecycle === 'active' && invocation.putBack)
      return this.#invokeWithPutBack(
        view,
        requestInput,
        invocation,
        definition,
        invocation.putBack,
      );
    // START-UNDO-1: all that a press made, called off in one commit.
    if (
      definition?.lifecycle === 'active' &&
      isRegisteredCapabilityOperation(definition) &&
      takeBackPress(view, definition.operationId)
    )
      return this.#invokeTakeBack(view, requestInput, invocation, definition);
    // LINES-MOVE-1: chosen lines to another record, in one commit.
    if (
      definition?.lifecycle === 'active' &&
      isRegisteredCapabilityOperation(definition) &&
      movesLines(view, definition.operationId)
    )
      return this.#invokeLineMove(view, requestInput, invocation, definition);
    // STEPS-1 (c): a list with an engine action is one commit around the
    // ordinary door of each. No release has one that also opens a record.
    return definition &&
      declaresLinkedStep(definition) &&
      actionSteps(definition.effect.linkedSteps).length
      ? this.#invokeActionList(view, definition, requestInput, invocation)
      : this.#invokeOne(view, requestInput, invocation);
  }

  /**
   * CHANGE-ACT: an action that asks for a link of its record. The link is set by
   * its own operation, with its own right, checks and line of history, and then
   * the action is made, on the record as it is then: both in one commit, or
   * neither. The person's yes covers the whole press and is checked first.
   */
  async #invokeWithLinks(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    definition: RegisteredTransitionOperationDefinition,
    links: readonly AskedLinkGiven[],
  ): Promise<SemanticOperationResultEnvelope> {
    const { executor } = this;
    const together = executor?.runTogether?.bind(executor);
    const step = executor?.withStepRequest?.bind(executor);
    const fill = executor?.fillAskedLink?.bind(executor);
    if (!together || !step || !fill)
      throw new NoSuchRegisteredOperationError(definition.operationId, view);
    this.mediation.assertInvocation(view, invocation);
    const request = parseSemanticOperationRequest(requestInput);
    const input = request.input as Record<string, ImmutableJsonValue>;
    const recordId = String(input.recordId);
    const { idempotencyKey } = request;
    return this.#asOnePress(
      view,
      invocation,
      definition.operationId,
      async () => {
        await this.mediation.resolveConfirmationGrant(
          view,
          request.confirmationGrant,
        );
        this.mediation.assertConfirmationGrant(
          view,
          definition,
          request.input,
          request.confirmationGrant,
        );
        const company =
          invocation.recordCompanyId ??
          (
            await this.executor!.recordCompanies?.({
              view,
              context: trustedContextForRequestRuntimeView(view),
              entityId: definition.effect.entity.targetId,
              recordId,
            })
          )?.[0];
        return together(
          trustedContextForRequestRuntimeView(view),
          attemptIdOf([idempotencyKey]),
          async () => {
            let revision = input.expectedRevision as number;
            for (const { asked, target } of links) {
              const operationId = asked.link.operationId;
              const set = Object.freeze({
                recordId,
                expectedRevision: revision,
                target,
              });
              // The step ends by itself where the link stands there already: it
              // wrote nothing, and the action goes on as it would have.
              const done = await fill({ operationId, recordId, target }, () =>
                step(
                  view,
                  stepRequestId(idempotencyKey, asked.fieldId),
                  (own) =>
                    this.#invokeOne(
                      own,
                      {
                        confirmationGrant:
                          this.mediation.issueConfirmationGrant(
                            own,
                            operationId,
                            set,
                          ),
                        idempotencyKey: stepRequestKey(
                          idempotencyKey,
                          asked.fieldId,
                        ),
                        input: set,
                        operationId,
                        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      },
                      this.mediation.issueInvocation(
                        own,
                        invocation.channel,
                        company,
                      ),
                      true,
                    ),
                ),
              );
              if (done === 'there') continue;
              if (done === 'other')
                throw askedLinkRefusal(
                  `“${asked.fieldLabel}” of this record names another one already, and “${definition.label ?? 'this action'}” only fills it in where it is empty. Leave it as it is, or change it on the page of the record first. Nothing was changed.`,
                );
              if (done.outcome !== 'succeeded')
                throw new SemanticOperationExecutionFailedError();
              // Sent again, it was set before, and the answer has no record.
              revision = done.readBack?.revision ?? revision + 1;
            }
            const given = isRecord(input.arguments) ? input.arguments : {};
            const left = Object.fromEntries(
              Object.entries(given).filter(
                ([id]) => !links.some(({ asked }) => asked.fieldId === id),
              ),
            );
            const { arguments: _all, ...rest } = input;
            void _all;
            const press = Object.freeze({
              ...rest,
              expectedRevision: revision,
              ...(Object.keys(left).length && { arguments: left }),
            }) as ImmutableJsonValue;
            return this.#invokeOne(
              view,
              {
                ...request,
                input: press,
                confirmationGrant: this.mediation.issueConfirmationGrant(
                  view,
                  definition.operationId,
                  press,
                ),
              },
              invocation,
              true,
            );
          },
        );
      },
    );
  }

  /**
   * START-UNDO-1: takes back all that one press made: each record by its own
   * action, through its ordinary door and with the person's own right, then
   * the pressed record by its own, then the receipt with the reason. The plan
   * is read again under the locks of all of them and has to be the one the
   * person read; anything else undoes the whole. A refused attempt is written
   * after that, so it is kept.
   */
  async #invokeTakeBack(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    definition: RegisteredCapabilityOperationDefinition,
  ): Promise<SemanticOperationResultEnvelope> {
    this.mediation.assertInvocation(view, invocation);
    const host = this.executor?.follows;
    const own = this.#capabilityExecutors.get(
      definition.effect.capability.targetId,
    )?.takeBack;
    const { operationId } = definition;
    // Release verification runs the operation by itself, which then refuses:
    // it has nothing to take back.
    if (!host || !own || host.verifying())
      return this.#invokeOne(view, requestInput, invocation);
    const request = parseSemanticOperationRequest(requestInput);
    const input = isRecord(request.input) ? request.input : {};
    const { recordId } = input;
    const entityId = actedOn(view, definition);
    try {
      if (host.inside(view))
        throw takeBackRefusal(
          'Undoing a press is done by itself, on the page of the record.',
        );
      if (typeof recordId !== 'string' || !entityId)
        throw new MalformedSemanticOperationRequestError(
          'an undo names its record',
        );
      await this.#requireOwn(view, operationId, recordId);
      const asked = {
        view,
        context: trustedContextForRequestRuntimeView(view),
        definition,
        recordId,
      };
      const once = () =>
        host.together(
          view,
          attemptIdOf([request.idempotencyKey]),
          false,
          async () => {
            const before = await own.plan(asked);
            // The ordinary door says it as of any record that is not there.
            if (!before) return this.#invokeOne(view, requestInput, invocation);
            const { company } = before;
            // Before a word of it is said: the undo's own right, there.
            if (
              (await this.mayByRight(view, [operationId], company)) !==
              'eligible'
            )
              throw new SemanticOperationPolicyDeniedError(operationId, view);
            const opened = await host.open(view, {
              operationId,
              idempotencyKey: request.idempotencyKey,
              company,
              records: [{ entityId, recordId }, ...before.records],
              made: before.records,
              named: [],
              steps: takenBackSteps(before),
              entries: [],
            });
            const receipt = () =>
              this.#invokeOne(view, requestInput, invocation, true);
            // Sent again: the first try's receipt answers.
            if (opened === 'done') return receipt();
            if (typeof input[TAKE_BACK_READ] !== 'string')
              throw takeBackRefusal(
                `Nothing was undone. Read first what “${definition.label ?? 'this'}” takes back: a person does that on the page of the record itself.`,
              );
            const plan = await own.plan(asked);
            if (plan?.refusal) throw takeBackRefusal(plan.refusal);
            const locked = new Set(before.records.map((one) => one.recordId));
            if (
              !plan ||
              plan.records.some((one) => !locked.has(one.recordId)) ||
              plan.revision !== input.expectedRevision ||
              plan.digest !== input[TAKE_BACK_READ]
            )
              throw takeBackRefusal(
                'Something changed since you read this. Look at it again; nothing was undone.',
              );
            const refusal = await this.#withoutRight(
              view,
              [
                ...new Set([
                  ...plan.records.map((one) => one.operationId),
                  ...(plan.back ? [plan.back.operationId] : []),
                ]),
              ],
              company,
            );
            if (refusal) throw takeBackRefusal(refusal);
            const press = async (
              deed: string,
              at: { readonly recordId: string; readonly revision: number },
              name: string,
            ) => {
              const key = stepRequestKey(request.idempotencyKey, name);
              const given = {
                recordId: at.recordId,
                expectedRevision: at.revision,
              };
              const action = readPinnedOperationCatalog(view).find(
                (op) => op.operationId === deed,
              );
              const result = await host.asPart(view, key, (child) =>
                this.invoke(
                  child,
                  Object.freeze({
                    operationId: deed,
                    idempotencyKey: key,
                    input: given,
                    confirmationGrant:
                      action?.confirmation === 'humanRequired'
                        ? this.mediation.issueOrdinaryGrant(child, deed, given)
                        : null,
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  }),
                  this.mediation.issueInvocation(
                    child,
                    invocation.channel,
                    company,
                  ),
                ),
              );
              if (result.outcome !== 'succeeded')
                throw takeBackRefusal(
                  `“${action?.label ?? 'An action'}” could not be done, so nothing was undone.`,
                );
            };
            for (const one of plan.records)
              await press(
                one.operationId,
                one,
                `${operationId}:${one.recordId}`,
              );
            if (plan.back) {
              // What it adds up of the records may have changed with them.
              const now = await own.plan(asked);
              await press(
                plan.back.operationId,
                { recordId, revision: now?.revision ?? plan.revision },
                `${operationId}:back`,
              );
            }
            return own.record(plan, receipt);
          },
        );
      // Another person's lock won, and all of it was undone: once more.
      try {
        return await once();
      } catch (error) {
        if (!lostLock(error)) throw error;
      }
      try {
        return await once();
      } catch (error) {
        throw lostLock(error)
          ? takeBackRefusal(
              'Somebody else is changing one of these records at this moment. Nothing was undone. Try again.',
            )
          : error;
      }
    } catch (error) {
      const denied = error instanceof SemanticOperationPolicyDeniedError;
      await this.#recordNonAccepted(
        view,
        invocation,
        operationId,
        denied ? 'DENIED' : 'FAILED',
        stableFailureCode(error),
        denied ? 'DENY' : 'ALLOW',
        view.entryPolicyVersion,
        linkedStepFailureDetails(error),
      );
      throw typedOperationFailure(error);
    }
  }

  /**
   * LINES-MOVE-1: moves the lines a person ticked. The plan is read, the lines
   * and both records are locked, and the plan is read again and has to be the
   * one the person said yes to. Then a new record is made by its own action,
   * where one was asked for, and each line goes by its own edit, with the
   * person's own right; last the receipt. Anything refused undoes the whole.
   */
  async #invokeLineMove(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    definition: RegisteredCapabilityOperationDefinition,
  ): Promise<SemanticOperationResultEnvelope> {
    this.mediation.assertInvocation(view, invocation);
    const host = this.executor?.follows;
    const own = this.#capabilityExecutors.get(
      definition.effect.capability.targetId,
    )?.lineMove;
    const { operationId } = definition;
    // Release verification runs the operation by itself, which then refuses.
    if (!host || !own || host.verifying())
      return this.#invokeOne(view, requestInput, invocation);
    const request = parseSemanticOperationRequest(requestInput);
    const input = isRecord(request.input) ? request.input : {};
    const { recordId } = input;
    const entityId = actedOn(view, definition);
    const name = definition.label ?? 'this';
    try {
      if (host.inside(view))
        throw takeBackRefusal(
          'Lines are moved by themselves, on the page of their record.',
        );
      if (typeof recordId !== 'string' || !entityId)
        throw new MalformedSemanticOperationRequestError(
          'a move of lines names their record',
        );
      await this.#requireOwn(view, operationId, recordId);
      const asked = {
        view,
        context: trustedContextForRequestRuntimeView(view),
        definition,
        recordId,
        input: input.arguments,
      };
      const once = () =>
        host.together(
          view,
          attemptIdOf([request.idempotencyKey]),
          false,
          async () => {
            const before = await own.plan(asked);
            // The ordinary door says it as of any record that is not there.
            if (!before) return this.#invokeOne(view, requestInput, invocation);
            const { company } = before;
            // Before a word of it is said: the button's own right, there.
            if (
              (await this.mayByRight(view, [operationId], company)) !==
              'eligible'
            )
              throw new SemanticOperationPolicyDeniedError(operationId, view);
            // Of somebody else's record, who sees only own ones hears nothing.
            if (before.other)
              await this.#requireOwn(view, operationId, before.other.recordId);
            const lines = before.deeds.map((deed) => ({
              entityId: deed.entityId,
              recordId: deed.recordId,
            }));
            const opened = await host.open(view, {
              operationId,
              idempotencyKey: request.idempotencyKey,
              company,
              records: [
                { entityId, recordId },
                ...(before.other
                  ? [{ entityId, recordId: before.other.recordId }]
                  : []),
                ...lines,
              ],
              moves: lines,
              ...(before.create && { opens: entityId }),
              named: [],
              steps: [],
              entries: [],
            });
            const receipt = () =>
              this.#invokeOne(view, requestInput, invocation, true);
            // Sent again: the first try's receipt answers.
            if (opened === 'done') return receipt();
            if (
              invocation.channel !== 'UI' ||
              typeof input[MOVED_READ] !== 'string'
            )
              throw takeBackRefusal(
                `Nothing was moved. Read first what “${name}” does: a person ticks the lines on the page of the record itself.`,
              );
            const plan = await own.plan(asked);
            if (plan?.refusal) throw takeBackRefusal(plan.refusal);
            const locked = new Set(lines.map((one) => one.recordId));
            if (
              !plan ||
              plan.deeds.some((one) => !locked.has(one.recordId)) ||
              (plan.other?.recordId ?? null) !==
                (before.other?.recordId ?? null) ||
              plan.revision !== input.expectedRevision ||
              plan.digest !== input[MOVED_READ]
            )
              throw takeBackRefusal(
                'Something changed since you read this. Look at it again; nothing was moved.',
              );
            const refusal = await this.#withoutRight(
              view,
              plan.needs,
              company,
              'moving these lines needs it. Nothing was moved.',
            );
            if (refusal) throw takeBackRefusal(refusal);
            const press = async (
              deed: string,
              given: Readonly<Record<string, ImmutableJsonValue>>,
              part: string,
            ) => {
              const key = stepRequestKey(
                request.idempotencyKey,
                `${operationId}:${part}`,
              );
              const action = readPinnedOperationCatalog(view).find(
                (op) => op.operationId === deed,
              );
              const result = await host.asPart(view, key, (child) =>
                this.invoke(
                  child,
                  Object.freeze({
                    operationId: deed,
                    idempotencyKey: key,
                    input: given,
                    confirmationGrant:
                      action?.confirmation === 'humanRequired'
                        ? this.mediation.issueOrdinaryGrant(child, deed, given)
                        : null,
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  }),
                  this.mediation.issueInvocation(
                    child,
                    invocation.channel,
                    company,
                  ),
                ),
              );
              if (result.outcome !== 'succeeded')
                throw takeBackRefusal(
                  `“${action?.label ?? 'An action'}” could not be done, so nothing was moved.`,
                );
            };
            const made = plan.create
              ? stepRequestKey(request.idempotencyKey, `${operationId}:made`)
              : null;
            if (plan.create && made)
              await press(
                plan.create.operationId,
                {
                  recordId: made,
                  legalEntityId: company,
                  values: plan.create.values,
                  relations: plan.create.relations,
                },
                'new',
              );
            const to = made ?? plan.other!.recordId;
            const deeds = plan.deeds.map((deed) => ({
              ...deed,
              to: deed.to ?? to,
            }));
            for (const [index, deed] of deeds.entries())
              await own.moving(
                deed,
                index === deeds.length - 1 ? deeds : null,
                () => press(deed.operationId, deed.input, deed.recordId),
              );
            if (plan.retire)
              await press(
                plan.retire.operationId,
                {
                  recordId: plan.retire.recordId,
                  expectedRevision: await own.revisionOf(
                    asked,
                    plan.retire.recordId,
                  ),
                },
                'retire',
              );
            return own.record(plan, to, receipt);
          },
        );
      // Another person's lock won, and all of it was undone: once more.
      try {
        return await once();
      } catch (error) {
        if (!lostLock(error)) throw error;
      }
      try {
        return await once();
      } catch (error) {
        throw lostLock(error)
          ? takeBackRefusal(
              'Somebody else is changing one of these records at this moment. Nothing was moved. Try again.',
            )
          : error;
      }
    } catch (error) {
      const denied = error instanceof SemanticOperationPolicyDeniedError;
      await this.#recordNonAccepted(
        view,
        invocation,
        operationId,
        denied ? 'DENIED' : 'FAILED',
        stableFailureCode(error),
        denied ? 'DENY' : 'ALLOW',
        view.entryPolicyVersion,
        linkedStepFailureDetails(error),
      );
      throw typedOperationFailure(error);
    }
  }

  /** DELIVER-UNIT-1: the steps of this action that open a record each. */
  #linkedOpenings(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
  ): readonly OpeningStep[] {
    if (definition.lifecycle !== 'active' || !declaresLinkedStep(definition))
      return [];
    const catalog = readPinnedOperationCatalog(view);
    return definition.effect.linkedSteps.flatMap(
      ({ operationId, operationKind, stepId }) => {
        const step = catalog.find((op) => op.operationId === operationId);
        return operationKind === undefined && step?.opens
          ? [{ step, opens: step.opens, stepId }]
          : [];
      },
    );
  }

  /**
   * GREEN-TAG-1: the step and the record it opens, all or nothing. A refused
   * attempt is written after the whole rolled back, so it is kept.
   */
  async #invokeOpening(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    /** What the person pressed: the step itself, or an action that does it. */
    pressed: RegisteredOperationDefinition,
    openings: readonly OpeningStep[],
  ): Promise<SemanticOperationResultEnvelope> {
    this.mediation.assertInvocation(view, invocation);
    const host = this.executor?.openedRecords;
    // Never the step alone: without a host nothing is recorded.
    if (!host)
      throw new NoSuchRegisteredOperationError(pressed.operationId, view);
    const request = parseSemanticOperationRequest(requestInput);
    const context = trustedContextForRequestRuntimeView(view);
    const step = pressed.label ?? 'This step';
    const input = request.input as Readonly<Record<string, unknown>>;
    // DELIVER-UNIT-1: a linked step's record and booking, as reviewed; the
    // action's own door verifies the token before anything is written.
    const reviewed = ReviewedLinkedSteps.safeParse(input.linkedSteps).data;
    // NUMBERS-MANY-1: a finish of several lines opens a record of each piece.
    const pieces = new Map<OpeningStep, readonly PieceLine[]>();
    for (const opening of openings)
      if (opening.stepId === undefined && finishesPiece(opening.step))
        pieces.set(
          opening,
          (
            await host.pieceAhead({
              view,
              context,
              definition: opening.step,
              opens: opening.opens,
              recordId: String(input.recordId),
            })
          ).lines,
        );
    interface AskedOpening {
      readonly opens: OpenedRecordDefinition;
      readonly key: string;
      readonly bookingRevision: unknown;
      readonly of: Omit<
        Parameters<OpenedRecordHost['plan']>[0],
        'opens' | 'openedId' | 'createKey' | 'before'
      >;
    }
    const asked = openings.flatMap((opening): readonly AskedOpening[] => {
      const { step: definition, opens, stepId, written } = opening;
      const base = { view, context, definition };
      const lines = pieces.get(opening);
      if (lines)
        return lines.map(({ key, lineId }) => ({
          opens,
          // MADE-UNIT-1: one finish, one piece, whoever presses it.
          key,
          bookingRevision: undefined,
          of: {
            ...base,
            recordId: String(input.recordId),
            bookingId: null,
            ...(lineId === undefined ? {} : { lineId }),
          },
        }));
      if (stepId === undefined) {
        const args = isRecord(input.arguments) ? input.arguments : {};
        return [
          {
            opens,
            key: written
              ? exchangeRecordKey(request.idempotencyKey)
              : request.idempotencyKey,
            bookingRevision: args.bookingRevision,
            of: {
              ...base,
              recordId: String(input.recordId),
              bookingId:
                typeof args.bookingId === 'string' ? args.bookingId : null,
              ...(written ? { exchange: writtenBy(written, input) } : {}),
            },
          },
        ];
      }
      const told = reviewed?.find((one) => one.stepId === stepId);
      // One already back opened its record then, or never will.
      return told?.expect === 'return'
        ? [
            {
              opens,
              // Its own request's key: two such steps open two records.
              key: stepRequestKey(request.idempotencyKey, stepId),
              bookingRevision: told.bookingRevision,
              of: {
                ...base,
                recordId: told.targetRecordId,
                bookingId: told.bookingId,
              },
            },
          ]
        : [];
    });
    if (!asked.length) return this.#invokeOne(view, requestInput, invocation);
    // The page names what is opened before the person confirms; the assistant
    // says which record and first move the person's yes covered.
    const named =
      LINKED_STEP_REVIEW_CHANNELS.has(invocation.channel) ||
      ((asked.length === 1 || pieces.size === openings.length) &&
        asked.every(({ opens }) => sameOpening(opens, invocation.opening)));
    return this.#asOnePress(view, invocation, pressed.operationId, async () => {
      if (invocation.channel === 'AGENT' && !named)
        throw openedRecordRefusal(
          `${step} was not recorded: it also opens another record, which nobody has said yes to. A person confirms it on the record's page. Nothing was changed.`,
        );
      return host.together(context, async () => {
        // DELIVER-UNIT-1: the keys of all of them at once, in one order; each
        // is asked for again below and waits for nobody then.
        if (asked.length > 1 && !pieces.size)
          await host.lockKeys(asked.map(({ of }) => of));
        const before: OpeningBefore[] = [];
        // A finished piece holds and passes on nothing: its stock comes first.
        for (const { of, bookingRevision } of asked)
          before.push(
            finishesPiece(of.definition)
              ? { had: [], stands: {} }
              : await host.before({ ...of, bookingRevision }),
          );
        const result = await this.#invokeOne(
          view,
          requestInput,
          invocation,
          true,
        );
        if (result.outcome !== 'succeeded') return result;
        const opened = [];
        for (const [index, one] of asked.entries())
          opened.push(
            await this.#openRecord(view, invocation, host, {
              ...one,
              before: before[index]!,
              named,
              step,
            }),
          );
        const [first, ...others] = opened.filter((one) => one !== null);
        if (!first) return result;
        const answer = withOpened(result, first);
        // The page names the first; what follows is asked of each.
        if (others.length) OPENED.set(answer, others);
        return answer;
      });
    });
  }

  /**
   * MADE-UNIT-1: goods of a finish go out of stock again and the record made of
   * that piece is archived by its own type's action, as the person who
   * confirmed: both, or neither.
   */
  async #invokeWithPieces(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    definition: RegisteredOperationDefinition,
  ): Promise<SemanticOperationResultEnvelope> {
    this.mediation.assertInvocation(view, invocation);
    const host = this.executor?.openedRecords;
    const request = parseSemanticOperationRequest(requestInput);
    const input = isRecord(request.input) ? request.input : {};
    const args = isRecord(input.arguments) ? input.arguments : {};
    if (
      !host ||
      typeof input.recordId !== 'string' ||
      typeof args.company !== 'string' ||
      // Who may not take them out is refused as anywhere, and told no more.
      (await this.mayByRight(view, [definition.operationId], args.company)) !==
        'eligible'
    )
      return this.#invokeOne(view, requestInput, invocation);
    const asked = {
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      recordId: input.recordId,
      company: args.company,
    };
    const step = definition.label ?? 'This step';
    return this.#asOnePress(
      view,
      invocation,
      definition.operationId,
      async () => {
        if (!(await host.pieces(asked)).length)
          return this.#invokeOne(view, requestInput, invocation, true);
        return host.together(asked.context, async () => {
          const result = await this.#invokeOne(
            view,
            requestInput,
            invocation,
            true,
          );
          if (result.outcome !== 'succeeded') return result;
          // Read again behind the stock: what stands on it by now refuses.
          for (const piece of await host.pieces(asked))
            await host.child(view, async (child) => {
              const values = {
                recordId: piece.recordId,
                expectedRevision: piece.revision,
              };
              const archive = readPinnedOperationCatalog(child).find(
                (op) => op.operationId === piece.archive,
              );
              const gone = await this.#invokeOne(
                child,
                {
                  confirmationGrant:
                    archive?.confirmation === 'humanRequired'
                      ? this.mediation.issueOrdinaryGrant(
                          child,
                          piece.archive,
                          values,
                        )
                      : null,
                  idempotencyKey: openedRecordKey(
                    request.idempotencyKey,
                    `archive-${piece.recordId}`,
                  ),
                  input: values,
                  operationId: piece.archive,
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                },
                this.mediation.issueInvocation(
                  child,
                  invocation.channel,
                  asked.company,
                ),
                true,
              ).catch((error: unknown) => {
                throw error instanceof SemanticOperationPolicyDeniedError
                  ? pieceNotAllowed(step, piece)
                  : error;
              });
              if (gone.outcome !== 'succeeded')
                throw openedRecordRefusal(
                  `${step} was not recorded: ${piece.words} could not be archived. Nothing was changed.`,
                );
            });
          return result;
        });
      },
    );
  }

  /**
   * CLOCKS-1: Clock in with what the company chose to go with it, in one
   * commit: first the work the person named, as a record without a price; then
   * the clock; then their day, where none has begun, at that same moment. Each
   * part goes through its own door with this person's rights, and a refusal of
   * one leaves nothing behind.
   */
  async #invokeClockIn(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    definition: RegisteredCapabilityOperationDefinition,
    { named }: ClockStarts,
  ): Promise<SemanticOperationResultEnvelope> {
    this.mediation.assertInvocation(view, invocation);
    const host = this.executor?.openedRecords;
    if (!host)
      throw new NoSuchRegisteredOperationError(definition.operationId, view);
    const request = parseSemanticOperationRequest(requestInput);
    const context = trustedContextForRequestRuntimeView(view);
    const step = definition.label ?? 'Clock in';
    const { idempotencyKey: key } = request;
    return this.#asOnePress(view, invocation, definition.operationId, () =>
      host.together(context, async () => {
        let own: unknown = requestInput;
        let opened: { entityId: string; recordId: string } | null = null;
        if (named) {
          if (!named.text) throw openedRecordRefusal('timeClock.workUnnamed');
          if (!RECORD_ID.test(named.on))
            throw openedRecordRefusal('timeClock.endpointUnavailable');
          const { entityId } = definition.timeClock!;
          const { relationId, textFieldId, createOperationId } = named.rule;
          const work = await host.namedWork({
            view,
            context,
            entityId,
            relationId,
            parentId: named.on,
            createOperationId,
            createKey: openedRecordKey(key, 'create'),
          });
          if (!work) throw openedRecordRefusal('timeClock.endpointUnavailable');
          const recordId = openedRecordKey(key, 'record');
          opened = { entityId, recordId };
          if (!work.done)
            await this.#clockPart(view, invocation, host, {
              operationId: createOperationId,
              key: openedRecordKey(key, 'create'),
              input: {
                recordId,
                legalEntityId: work.company,
                values: { ...work.number, [textFieldId]: named.text },
                relations: { [relationId]: named.on },
              },
              refusal: (error) => partRefusal(step, work.label, 'add', error),
            });
          own = { ...request, input: { recordId } };
        }
        const result = await this.#invokeOne(view, own, invocation, true);
        if (result.outcome !== 'succeeded') return result;
        await this.#startDay(view, invocation, host, key, step);
        return opened ? withOpened(result, opened) : result;
      }),
    );
  }

  /** The person's day beside the clock on a job that this very press started,
   * where the company starts it so and none has begun. */
  async #startDay(
    view: IssuedRequestRuntimeView,
    invocation: TrustedSemanticOperationInvocation,
    host: OpenedRecordHost,
    key: string,
    step: string,
  ): Promise<void> {
    const start = dayStartOf({
      operations: readPinnedOperationCatalog(view),
    });
    if (!start) return;
    const { entityId, startsWithJob } = start.clock;
    const { nameFieldId, createOperationId } = startsWithJob!;
    const wanted = await host.dayWanted({
      view,
      context: trustedContextForRequestRuntimeView(view),
      nameFieldId,
      entityId,
    });
    if (!wanted) return;
    const recordId = openedRecordKey(key, 'day-record');
    const refusal = (error: unknown) =>
      partRefusal(step, wanted.label, 'day', error);
    await this.#clockPart(view, invocation, host, {
      operationId: createOperationId,
      key: openedRecordKey(key, 'day-create'),
      input: {
        recordId,
        legalEntityId: wanted.company,
        values: { [nameFieldId]: wanted.name },
        relations: {},
      },
      refusal,
    });
    await this.#clockPart(view, invocation, host, {
      operationId: start.operationId,
      key: openedRecordKey(key, 'day-clock'),
      input: { recordId, arguments: { withJob: wanted.withJob } },
      refusal,
    });
  }

  /** One further part of a clock, through the ordinary door of its operation. */
  async #clockPart(
    view: IssuedRequestRuntimeView,
    invocation: TrustedSemanticOperationInvocation,
    host: OpenedRecordHost,
    part: {
      readonly operationId: string;
      readonly key: string;
      readonly input: ImmutableJsonValue;
      readonly refusal: (error: unknown) => Error | null;
    },
  ): Promise<void> {
    try {
      await host.child(view, async (child) => {
        const made = await this.#invokeOne(
          child,
          {
            confirmationGrant: null,
            idempotencyKey: part.key,
            input: part.input,
            operationId: part.operationId,
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          },
          this.mediation.issueInvocation(child, invocation.channel),
          true,
        );
        if (made.outcome !== 'succeeded')
          throw new SemanticOperationExecutionFailedError();
      });
    } catch (error) {
      throw part.refusal(error) ?? error;
    }
  }

  /** One press of several parts; a refused one is written after the whole
   * rolled back, so it is kept. */
  async #asOnePress(
    view: IssuedRequestRuntimeView,
    invocation: TrustedSemanticOperationInvocation,
    pressedId: string,
    work: () => Promise<SemanticOperationResultEnvelope>,
  ): Promise<SemanticOperationResultEnvelope> {
    try {
      return await work();
    } catch (error) {
      if (this.executor)
        await this.#recordNonAccepted(
          view,
          invocation,
          pressedId,
          error instanceof SemanticOperationPolicyDeniedError
            ? 'DENIED'
            : 'FAILED',
          stableFailureCode(error),
          error instanceof SemanticOperationPolicyDeniedError
            ? 'DENY'
            : 'ALLOW',
          view.entryPolicyVersion,
          linkedStepFailureDetails(error),
        );
      throw typedOperationFailure(error);
    }
  }

  /** The record one step opens, once the step is made, in the host's
   * press; null when it brought nothing back. */
  async #openRecord(
    view: IssuedRequestRuntimeView,
    invocation: TrustedSemanticOperationInvocation,
    host: OpenedRecordHost,
    asked: {
      readonly opens: OpenedRecordDefinition;
      readonly key: string;
      readonly of: Omit<
        Parameters<OpenedRecordHost['before']>[0],
        'bookingRevision'
      >;
      readonly before: OpeningBefore;
      readonly named: boolean;
      readonly step: string;
    },
  ): Promise<{ readonly entityId: string; readonly recordId: string } | null> {
    const { opens, key, of, before, named, step } = asked;
    const openedId = openedRecordKey(key, 'record');
    const createKey = openedRecordKey(key, 'create');
    const plan = await host.plan({ ...of, opens, openedId, createKey, before });
    const opened = { entityId: opens.entityId, recordId: openedId };
    if (plan.nothing) return null;
    if (plan.done) return opened;
    const { undo } = plan;
    if (undo) {
      const move = readPinnedOperationCatalog(view).find(
        (op) => op.operationId === undo.operationId,
      );
      const values = {
        recordId: undo.recordId,
        expectedRevision: undo.revision,
      };
      try {
        await host.child(view, async (child) => {
          const made = await this.#invokeOne(
            child,
            {
              confirmationGrant:
                move?.confirmation === 'humanRequired'
                  ? this.mediation.issueConfirmationGrant(
                      child,
                      undo.operationId,
                      values,
                    )
                  : null,
              idempotencyKey: openedRecordKey(key, 'move'),
              input: values,
              operationId: undo.operationId,
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            },
            this.mediation.issueInvocation(child, invocation.channel),
            true,
          );
          if (made.outcome !== 'succeeded')
            throw new SemanticOperationExecutionFailedError();
        });
      } catch (error) {
        throw (
          partRefusal(step, plan.label, 'undo', error, move?.label) ?? error
        );
      }
      return { ...opened, recordId: undo.recordId };
    }
    if (plan.already) {
      await host.takeOver({
        ...of,
        opens,
        openedId: plan.already,
        already: true,
        before,
      });
      return { ...opened, recordId: plan.already };
    }
    const part = async (
      kind: 'add' | 'line' | 'move',
      run: (child: IssuedRequestRuntimeView) => Promise<unknown>,
    ) => {
      try {
        await host.child(view, run);
      } catch (error) {
        const move =
          error instanceof SemanticOperationPolicyDeniedError
            ? readPinnedOperationCatalog(view).find(
                (op) => op.operationId === error.operationId,
              )?.label
            : undefined;
        throw partRefusal(step, plan.label, kind, error, move) ?? error;
      }
    };
    const record = async (
      child: IssuedRequestRuntimeView,
      operationId: string,
      values: ImmutableJsonValue,
      idempotencyKey: string,
      grant: string | null,
      opening?: ConfirmedOpening,
    ) => {
      const made = await this.#invokeOne(
        child,
        {
          confirmationGrant: grant,
          idempotencyKey,
          input: values,
          operationId,
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        },
        this.mediation.issueInvocation(
          child,
          invocation.channel,
          undefined,
          opening,
        ),
        true,
      );
      if (made.outcome !== 'succeeded')
        throw openedRecordRefusal(
          `${step} was not recorded: the ${plan.label} record it opens could not be made. Nothing was changed.`,
        );
    };
    await part('add', (child) =>
      record(
        child,
        plan.create.operationId,
        plan.create.input,
        createKey,
        null,
      ),
    );
    if (!finishesPiece(of.definition))
      await host.takeOver({ ...of, opens, openedId, before });
    for (const [index, line] of (plan.lines?.inputs ?? []).entries())
      await part('line', (child) =>
        record(
          child,
          plan.lines!.operationId,
          line,
          openedRecordKey(key, `line-${String(index)}`),
          null,
        ),
      );
    if (opens.moves)
      await part('move', (child) =>
        this.#firstMove(
          child,
          invocation.channel,
          named,
          opens.moves!,
          { ...opened, company: plan.company, label: plan.label, step },
          (operationId, values, grant) =>
            record(
              child,
              operationId,
              values,
              openedRecordKey(key, 'move'),
              grant,
              named ? openingOf(opens) : undefined,
            ),
        ),
      );
    return opened;
  }

  /** The first listed move that can be made now; the person's confirmation of
   * the step is the confirmation of this move, which its review named. */
  async #firstMove(
    view: IssuedRequestRuntimeView,
    channel: TrustedInvocationChannel,
    /** The person's yes named this move and what it does on a linked record. */
    named: boolean,
    moves: readonly string[],
    opened: {
      readonly entityId: string;
      readonly recordId: string;
      readonly company: string;
      readonly label: string;
      readonly step: string;
    },
    make: (
      operationId: string,
      input: ImmutableJsonValue,
      grant: string,
    ) => Promise<void>,
  ): Promise<void> {
    const tried: TriedFirstMove[] = [];
    const labelOf = (operationId: string) =>
      readPinnedOperationCatalog(view).find(
        (op) => op.operationId === operationId,
      )?.label;
    for (const operationId of moves) {
      const definition = readPinnedOperationCatalog(view).find(
        (op) => op.operationId === operationId,
      );
      if (!definition) continue;
      if (declaresLinkedStep(definition)) {
        if (!named) {
          tried.push({ operationId, outcome: 'notNamed' });
          continue;
        }
        const reviewed = await this.#reviewMove(
          view,
          this.mediation.issueInvocation(view, channel),
          operationId,
          opened.recordId,
          opened.company,
          undefined,
          true,
        );
        if (!reviewed.grant || !reviewed.input) {
          for (const line of [
            ...(reviewed.review.moveLines ?? []),
            ...reviewed.review.lines,
          ])
            tried.push({
              operationId,
              outcome: line.outcome,
              linked: labelOf(line.operationId),
              ...(reviewed.denied && { denied: true as const }),
            });
          continue;
        }
        return make(operationId, reviewed.input, reviewed.grant);
      }
      if (
        (await this.mayByRight(view, [operationId], opened.company)) !==
        'eligible'
      ) {
        tried.push({ operationId, outcome: 'move', denied: true });
        continue;
      }
      const input = {
        recordId: opened.recordId,
        expectedRevision: await this.executor!.openedRecords!.revision({
          view,
          context: trustedContextForRequestRuntimeView(view),
          entityId: opened.entityId,
          recordId: opened.recordId,
        }),
      };
      return make(
        operationId,
        input,
        this.mediation.issueConfirmationGrant(view, operationId, input),
      );
    }
    // A right to a move whose linked record stands in another stage would not
    // help, so it is not what is missing.
    const denied = tried.find(
      (one) => one.denied && one.outcome !== 'wrongState',
    );
    if (denied)
      throw new SemanticOperationPolicyDeniedError(denied.operationId, view);
    throw openedRecordRefusal(firstMoveRefusal(opened.label, tried));
  }

  async #invokeOne(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    /** A part of a host's one commit: its refusal rolls back with the rest, so
     * the host writes it afterwards. */
    part = false,
  ): Promise<SemanticOperationResultEnvelope> {
    // BATCH-249G: the decisions before this invocation's door share one live
    // read taken after it began, passed to them explicitly; the door ends it
    // (`decisionRead.door()`). A nested invocation never receives it.
    const press = () =>
      withInvocationDecisionRead(view, (decisionRead) =>
        this.#invoke(view, requestInput, invocation, decisionRead, part),
      );
    const { operationId, input } = (requestInput ??
      {}) as SemanticOperationRequestEnvelope;
    const result = await (typeof operationId === 'string'
      ? // CLOSE-LIST-1: every press by its name, for what it waits for.
        duringPress(
          {
            view,
            operationId,
            input,
            past: invocation.readyPast ?? [],
            byPerson: invocation.channel === 'UI',
          },
          press,
        )
      : press());
    // COST-HIDDEN-1: a stored answer of a retry passes here as well.
    return this.#readBackOfOwn(
      view,
      await readBackWithoutGuardedFields(this.currentPolicy, view, result, () =>
        this.#companiesOf(
          view,
          result.readBack?.entityId,
          result.readBack?.recordId,
        ),
      ),
    );
  }

  /**
   * READ-SCOPE-1: a record the person gave to somebody else with this very
   * save, or made for somebody else, is not shown to them any more. The write
   * stands, so a question that fails shows nothing instead of refusing.
   */
  async #readBackOfOwn(
    view: IssuedRequestRuntimeView,
    result: SemanticOperationResultEnvelope,
  ): Promise<SemanticOperationResultEnvelope> {
    const { readBack } = result;
    if (!readBack || !hasOwnRecords(view)) return result;
    const shown = await this.#mayTouch(view, [
      { entityId: readBack.entityId, recordId: readBack.recordId },
    ]).catch(() => false);
    return shown
      ? result
      : Object.freeze({
          ...result,
          readBack: recordWithoutFields(
            readBack,
            new Set(Object.keys(readBack.values)),
          ),
        });
  }

  /**
   * READ-SCOPE-1: whether every record named is one the person may see where
   * their role sees only its own. `lines` of such a record are asked by the
   * record they belong to, as in every read.
   */
  async #mayTouch(
    view: IssuedRequestRuntimeView,
    records: readonly {
      readonly entityId: string | null | undefined;
      readonly recordId: unknown;
    }[],
  ): Promise<boolean> {
    if (!hasOwnRecords(view)) return true;
    const asked = [];
    for (const { entityId, recordId } of records) {
      if (!entityId || typeof recordId !== 'string') continue;
      const own = await ownRecordsFor(
        this.currentPolicy,
        view,
        await this.#companiesOf(view, entityId, recordId),
      );
      const plans = own.get(entityId);
      if (plans) asked.push({ recordId, plans });
    }
    if (asked.length === 0) return true;
    // Without a way to ask, nothing of a restricted type is touched.
    if (!this.executor?.ownsRecords) return false;
    return this.executor.ownsRecords({
      view,
      context: trustedContextForRequestRuntimeView(view),
      records: asked,
    });
  }

  /**
   * READ-SCOPE-1: whether the person may do anything about this record, where
   * something is asked about it outside an action (an approval). An ID that
   * no record has is answered as somebody else's is.
   */
  async mayTouchRecord(
    view: IssuedRequestRuntimeView,
    entityId: string,
    recordId: string,
  ): Promise<boolean> {
    assertRequestRuntimeView(view);
    return this.#mayTouch(view, [{ entityId, recordId }]);
  }

  /**
   * LOOK-ONLY-1: whoever may not press this in the company of the record is told
   * only that, whatever else was wrong with the press, and a record that is not
   * there is answered the same: else the words of a refusal would say which IDs
   * another company has. Asked only once a press has failed, of a refusal by the
   * right too, so that both are looked up alike; who may press it in every
   * company, or by a tick, hears what went wrong as before. So does everybody
   * about a record that all companies share: it has no company in which the
   * right could be missing.
   */
  async #pressedNowhere(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    raised: unknown,
  ): Promise<boolean> {
    const request = isRecord(requestInput) ? requestInput : {};
    const input = isRecord(request.input) ? request.input : {};
    const { recordId } = input;
    const definition = readPinnedOperationCatalog(view).find(
      ({ operationId }) => operationId === request.operationId,
    );
    if (
      !definition ||
      definition.lifecycle !== 'active' ||
      definition.effect.kind === 'createRecordEffect' ||
      typeof recordId !== 'string' ||
      invocation.tickCompanyId !== undefined ||
      // BATCH-301: what several steps do together is over with the refusal of
      // one, and nothing can be asked in it. Whoever put the steps together asked
      // the rights of each before, and words the refusal.
      this.executor?.insideSteps?.() ||
      // Nor is what a run hears of a yes: with nobody present there is none, for
      // any record, and that is said before a record is looked at.
      (whoActs(trustedContextForRequestRuntimeView(view)).kind ===
        'scheduledRun' &&
        (raised instanceof SemanticOperationConfirmationRequiredError ||
          raised instanceof SemanticOperationConfirmationStaleError)) ||
      // A fault of the server is no answer about a record.
      stableFailureCode(raised) === 'SEMANTIC_OPERATION_EXECUTION_FAILED' ||
      !this.executor?.recordCompanies
    )
      return false;
    const entityId = actedOn(view, definition);
    if (!entityId) return false;
    const read = registeredQueryFromPinnedView(
      view,
      definition.readBackQueryId,
    );
    if (read && !read.legalEntityScope && !isCompanyEntity(entityId))
      return false;
    const may = async (company: string | null) =>
      (await this.mayByRight(view, [definition.operationId], company)) ===
      'eligible';
    if (await may(null)) return false;
    const companies = isCompanyEntity(entityId)
      ? [recordId]
      : await this.executor.recordCompanies({
          view,
          context: trustedContextForRequestRuntimeView(view),
          entityId,
          recordId,
        });
    for (const company of companies) if (await may(company)) return false;
    return true;
  }

  /**
   * RECORD-TREE-6: whether a record put into the one that `relationId` names
   * would be the person's by this rule: the place is own to them, by the
   * role's own link on its type, or stands under one that is.
   */
  async placeIsOwn(
    view: IssuedRequestRuntimeView,
    rule: OwnRecordsPlan,
    relationId: string,
    placeId: string,
  ): Promise<boolean> {
    assertRequestRuntimeView(view);
    const place = ownPlace(rule, relationId);
    return (
      place !== null &&
      (await this.executor?.ownsRecords?.({
        view,
        context: trustedContextForRequestRuntimeView(view),
        records: [{ recordId: placeId, plans: [place] }],
      })) === true
    );
  }

  /** READ-SCOPE-1: a restriction is judged in the record's own company; one
   * that cannot be told gets the stricter answer of all of them. */
  async #companiesOf(
    view: IssuedRequestRuntimeView,
    entityId: string | null | undefined,
    recordId: unknown,
  ): Promise<readonly string[]> {
    return entityId &&
      typeof recordId === 'string' &&
      roleReadsOfView(view).length &&
      this.executor?.recordCompanies
      ? this.executor.recordCompanies({
          view,
          context: trustedContextForRequestRuntimeView(view),
          entityId,
          recordId,
        })
      : [];
  }

  /** The same for one action on one record: refused as if it were not there. */
  async #requireOwn(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: unknown,
    links: unknown = undefined,
  ): Promise<void> {
    if (!hasOwnRecords(view)) return;
    const definition = readPinnedOperationCatalog(view).find(
      (one) => one.operationId === operationId,
    );
    if (!definition) return;
    const entityId = actedOn(view, definition);
    const linked = isRecord(links)
      ? Object.entries(links).map(([relationId, id]) => ({
          entityId: ownedLinkTarget(view, relationId),
          recordId: id,
        }))
      : [];
    const creating = definition.effect.kind === 'createRecordEffect';
    if (
      !(await this.#mayTouch(view, [
        ...(creating ? [] : [{ entityId, recordId }]),
        ...linked,
      ]))
    )
      throw new SemanticOperationPolicyDeniedError(operationId, view);
  }

  /** The pinned operation this request presses, read once for its opened
   * record and its list. */
  #pressed(view: IssuedRequestRuntimeView, requestInput: unknown) {
    let catalog: readonly RegisteredOperationDefinition[];
    try {
      catalog = readPinnedOperationCatalog(view);
    } catch {
      // A malformed catalog is refused by the ordinary door, after its policy.
      return undefined;
    }
    const pressed = attemptedOperationId(requestInput);
    return catalog.find((op) => op.operationId === pressed);
  }

  /**
   * STEPS-1 (c): the action, then each engine action of its list in the
   * stored order, as ONE commit. Each is the ordinary operation under a key
   * of its own (so the same request sent twice drafts once), with its own
   * permission decision in the acted record's company, read under the policy
   * epoch the action's write holds to the end. What it drafted is compared
   * with what the person was shown; another draft than that undoes all.
   * With `rehearse` the same run is undone whole, for the review.
   */
  async #invokeActionList(
    view: IssuedRequestRuntimeView,
    definition: RegisteredTransitionOperationDefinition & {
      readonly effect: { readonly linkedSteps: readonly CompiledLinkedStep[] };
    },
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    rehearse?: (
      step: CompiledLinkedStep,
      result: SemanticOperationResultEnvelope,
      draft: StepDraft,
      figures?: StepFigures,
      moment?: string,
    ) => Promise<void>,
    /** LOST-SAYS-1: a review that ran out of time once. */
    patient = false,
  ): Promise<SemanticOperationResultEnvelope> {
    const executor = this.executor;
    const together = rehearse
      ? executor?.rehearseTogether?.bind(executor)
      : executor?.runTogether?.bind(executor);
    const readStepDraft = executor?.readStepDraft?.bind(executor);
    const withStepRequest = executor?.withStepRequest?.bind(executor);
    const stepRevision = executor?.stepRevision?.bind(executor);
    if (!together || !readStepDraft || !withStepRequest || !stepRevision)
      throw new NoSuchRegisteredOperationError(definition.operationId, view);
    this.mediation.assertInvocation(view, invocation);
    const request = parseSemanticOperationRequest(requestInput);
    const context = trustedContextForRequestRuntimeView(view);
    const catalog = readPinnedOperationCatalog(view);
    const steps = actionSteps(definition.effect.linkedSteps);
    const nameOf = (step: CompiledLinkedStep) => stepName(view, step);
    // Bound by the reviewed token, which the action's own door verifies first.
    const reviewed = ReviewedLinkedSteps.safeParse(
      isRecord(request.input) ? request.input.linkedSteps : undefined,
    );
    try {
      return await together(
        context,
        attemptIdOf([request.idempotencyKey]),
        async () => {
          const done: Parameters<typeof joinedStepNotes>[1][number][] = [];
          const drafts = new Map<string, StepDraft>();
          const run = async (step: CompiledLinkedStep): Promise<void> => {
            const told = reviewed.data?.find(
              ({ stepId }) => stepId === step.stepId,
            );
            const operation = catalog.find(
              (op) => op.operationId === step.operationId,
            );
            const kind = actionKind(
              step,
              catalog,
              (
                view.projections.surface.payload as {
                  readonly documentGenerations?: unknown;
                }
              ).documentGenerations,
            );
            // COMPANY-RULES-1: not asked for by its rule, or made before.
            if (told && !runsStep(told) && step.rule) return;
            if (!told || !runsStep(told) || !isReviewedLinkedAction(told))
              throw new StepActionRefusal('stale', step);
            if (!operation || !kind)
              throw new StepActionRefusal('refused', step);
            const maker = step.madeBy ? drafts.get(step.madeBy) : undefined;
            // LOST-UNIT-1B: nothing was made, so there is nothing to post.
            if (maker?.nothing) {
              if (maker.before) return;
              if (rehearse) await rehearse(step, NOTHING_DONE, maker);
              else if (maker.digest !== told.shown)
                throw new StepActionRefusal('stale', step);
              return;
            }
            if (kind === 'takeBack') {
              const needs: string[] = [];
              const taken = await this.#takeBack(view, invocation, {
                definition,
                request,
                step,
                recordId: told.targetRecordId,
                needs,
              }).catch((error: unknown) => {
                if (error instanceof StepActionRefusal) error.needs = needs;
                throw error;
              });
              if (!taken) return;
              if (rehearse)
                await rehearse(
                  step,
                  { ...NOTHING_DONE, capabilityResult: { notes: taken.notes } },
                  taken.draft,
                  taken.figures,
                );
              else if (taken.draft.digest !== told.shown)
                throw new StepActionRefusal(
                  'stale',
                  step,
                  new StepOutcomeChanged('What is taken back'),
                );
              return;
            }
            if (stepPosts(kind)) {
              refuseTwoInvoices(steps, drafts, step);
              const { made, draft, figures } = await this.#postMade(
                view,
                invocation,
                { definition, request, step, operation, kind },
                step.madeBy
                  ? maker
                  : await executor!.standingRecord?.({
                      view,
                      context,
                      step,
                      recordId: told.targetRecordId,
                    }),
              );
              if (figures && steps.some(({ addLine }) => addLine))
                refuseUnknownCost(step, figures);
              done.push({
                label: nameOf(step),
                result: made?.capabilityResult,
              });
              if (!made || !draft) return;
              if (rehearse) await rehearse(step, made, draft, figures);
              else if (draft.digest !== told.shown)
                throw new StepActionRefusal(
                  'stale',
                  step,
                  new StepOutcomeChanged(
                    nameOf(step),
                    figures,
                    issuedPartsMoved(told.parts, figures),
                  ),
                );
              return;
            }
            const requestKey = stepRequestKey(
              request.idempotencyKey,
              step.stepId,
            );
            // The review itself is what reads the moment.
            if (
              !(rehearse && step.acts === 'endLost') &&
              !reviewedValueStands(step, told.value)
            )
              throw new StepActionRefusal('stale', step);
            // STEPS-2: a field of the record an earlier step made. The very
            // press done before made and set it already.
            if (maker?.before) return;
            const [madeId, ...others] = maker?.recordIds ?? [];
            if (step.madeBy && (!madeId || others.length))
              throw new StepActionRefusal(
                'rule',
                step,
                nothingToPost(kind, maker?.recordIds.length ?? 0),
              );
            const recordId = madeId ?? told.targetRecordId;
            const press = {
              key: request.idempotencyKey,
              operationId: definition.operationId,
            };
            let own: PressStepAnswer | null | undefined;
            if (step.acts && WORKED_OUT.has(step.acts)) {
              const given =
                isRecord(request.input) && isRecord(request.input.arguments)
                  ? (request.input.arguments as Record<
                      string,
                      ImmutableJsonValue
                    >)
                  : {};
              own = await inWords(step, () =>
                executor!.pressStep!({
                  view,
                  context,
                  step,
                  recordId,
                  requestKey,
                  press,
                  given,
                  pressedRecordId: told.targetRecordId,
                  ...(typeof told.value === 'string'
                    ? { moment: told.value }
                    : {}),
                }),
              );
              if (!own) return;
              if (own.input === null) {
                const stands: StepDraft = {
                  ...nothingToDo(step.stepId),
                  digest: own.digest,
                };
                const said = (notes: readonly string[]) => ({
                  ...NOTHING_DONE,
                  capabilityResult: { notes: [...notes] },
                });
                drafts.set(step.stepId, stands);
                if (rehearse) await rehearse(step, said(own.notes), stands);
                else if (stands.digest !== told.shown)
                  throw new StepActionRefusal(
                    'stale',
                    step,
                    new StepOutcomeChanged(nameOf(step)),
                  );
                done.push({
                  label: nameOf(step),
                  result: said(own.done ?? []).capabilityResult,
                });
                return;
              }
            }
            const input =
              own?.input ??
              actionInput(
                kind,
                { ...told, targetRecordId: recordId },
                STEP_CATALOG[kind].takesRevision
                  ? await stepRevision({
                      view,
                      context,
                      step,
                      recordId,
                      reviewedRevision: told.targetRevision,
                      requestKey,
                    })
                  : null,
                step,
              );
            if (!input)
              throw new StepActionRefusal(
                kind === 'clockOut' ? 'notOut' : 'unavailable',
                step,
              );
            let made: SemanticOperationResultEnvelope;
            let parts = 0;
            try {
              made = await withStepRequest(
                view,
                stepRequestId(request.idempotencyKey, step.stepId),
                (own) =>
                  this.#invokeOne(
                    own,
                    Object.freeze({
                      confirmationGrant:
                        operation.confirmation === 'humanRequired'
                          ? this.mediation.issueConfirmationGrant(
                              own,
                              operation.operationId,
                              input,
                            )
                          : null,
                      idempotencyKey: requestKey,
                      input,
                      operationId: operation.operationId,
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    }),
                    this.mediation.issueInvocation(
                      own,
                      invocation.channel,
                      invocation.recordCompanyId,
                    ),
                  ),
              );
              if (made.outcome !== 'succeeded')
                throw new SemanticOperationExecutionFailedError();
              // CLOCKS-1: an action that clocks the person in starts their day.
              if (kind === 'clockIn' && executor?.openedRecords)
                await this.#startDay(
                  view,
                  invocation,
                  {
                    ...executor.openedRecords,
                    child: (parent, work) => {
                      parts += 1;
                      return withStepRequest(
                        parent,
                        stepRequestId(
                          requestKey,
                          `${step.stepId}-day-${String(parts)}`,
                        ),
                        work,
                      );
                    },
                  },
                  requestKey,
                  operation.label ?? 'Clock in',
                );
            } catch (error) {
              if (step.whenNothing && nothingLeft(error)) {
                // No line to bill beside the time: that invoice is posted.
                const nothing: StepDraft = {
                  ...(chargedBefore(steps, drafts, step) ??
                    nothingToDo(step.stepId)),
                  // One commit: where one step was done before, all were.
                  ...([...drafts.values()].some(({ before }) => before)
                    ? { before: true }
                    : {}),
                  ...(typeof (error as { onDraft?: unknown }).onDraft ===
                  'string'
                    ? { onDraft: (error as { onDraft: string }).onDraft }
                    : {}),
                };
                drafts.set(step.stepId, nothing);
                const why = COVERED_SENTENCE.test((error as Error).message)
                  ? [(error as Error).message]
                  : leftOutOf(error);
                const said = why.length
                  ? ({
                      capabilityResult: { drafted: 0, notes: [...why] },
                    } as unknown as SemanticOperationResultEnvelope)
                  : NOTHING_DONE;
                // Read before the yes, and not told after it: a step that did
                // nothing leaves no receipt, and a press sent again has to
                // answer as it did the first time (LOST-SAYS-1).
                if (rehearse) await rehearse(step, said, nothing);
                // Asked again, it is answered as it was: nothing is compared.
                else if (!nothing.before && nothing.digest !== told.shown)
                  throw new StepActionRefusal('stale', step);
                return;
              }
              throw new StepActionRefusal(
                error instanceof SemanticOperationPolicyDeniedError
                  ? 'permission'
                  : isPassingFault(error)
                    ? 'tryAgain'
                    : 'rule',
                step,
                error,
              );
            }
            const read = await readStepDraft({
              view,
              context,
              step,
              requestKey,
              press,
              result: made,
            });
            const draft: StepDraft = own
              ? { ...read, digest: own.digest }
              : {
                  ...read,
                  ...(step.whenNothing && !read.before && !read.recordIds.length
                    ? { nothing: true as const }
                    : {}),
                  // What is told beside the lines, such as time billed too
                  // far, is part of what the person says yes to.
                  ...(step.acts === 'billTime'
                    ? { digest: toldDigest(read.digest, made) }
                    : {}),
                };
            if (own)
              made = {
                ...made,
                capabilityResult: {
                  notes: [...(rehearse ? own.notes : (own.done ?? []))],
                },
              };
            drafts.set(step.stepId, draft);
            if (rehearse)
              await rehearse(step, made, draft, undefined, own?.moment);
            else if (!draft.before && draft.digest !== told.shown)
              throw new StepActionRefusal(
                'stale',
                step,
                new StepOutcomeChanged(nameOf(step)),
              );
            done.push({
              label: nameOf(step),
              result: made.capabilityResult,
            });
          };
          // STEPS-2 (a): fields first, before the action leaves the stage its
          // record can be edited in; everything is locked and compared by then.
          const first = steps.filter(
            (step) =>
              (step.setField && !step.madeBy) || step.acts === 'endLost',
          );
          if (first.length) {
            const opened = await this.#openStepList(
              view,
              definition,
              request,
              reviewed.data,
            );
            for (const step of first) if (opened === 'new') await run(step);
          }
          const result = await this.#invokeOne(view, request, invocation);
          if (result.outcome !== 'succeeded')
            throw new SemanticOperationExecutionFailedError();
          // LOST-SAYS-1: sent again, it does nothing: what it did is told as it
          // was told then, from its own receipts.
          const before = rehearse
            ? null
            : await this.#saidBefore(view, context, {
                operationId: definition.operationId,
                key: request.idempotencyKey,
                recordId: isRecord(request.input)
                  ? String(request.input.recordId)
                  : '',
                steps,
              });
          if (before)
            return Object.freeze({
              ...result,
              capabilityResult: withTakenBack(
                joinedStepNotes(
                  result.capabilityResult,
                  before.done.map(({ stepId, result: said }) => ({
                    label: nameOf(
                      steps.find((step) => step.stepId === stepId)!,
                    ),
                    result: said,
                  })),
                ),
                before.takenBack,
              ),
            });
          for (const step of steps) if (!first.includes(step)) await run(step);
          return Object.freeze({
            ...result,
            capabilityResult: joinedStepNotes(result.capabilityResult, done),
          });
        },
        ...(rehearse && patient ? [true] : []),
      );
    } catch (error) {
      const failure =
        isPassingFault(error) && !(error instanceof StepActionRefusal)
          ? new StepActionRefusal(
              'tryAgain',
              // A rule's list may hold moves only, and is rehearsed all the same.
              steps[0] ?? definition.effect.linkedSteps[0]!,
              error,
            )
          : error;
      if (rehearse) throw failure;
      // What was recorded inside went back with the rest: say it again.
      const denied = failure instanceof SemanticOperationPolicyDeniedError;
      await this.#recordNonAccepted(
        view,
        invocation,
        definition.operationId,
        denied ? 'DENIED' : 'FAILED',
        stableFailureCode(failure),
        denied ? 'DENY' : 'ALLOW',
        view.entryPolicyVersion,
        linkedStepFailureDetails(failure),
      );
      throw typedOperationFailure(failure);
    }
  }

  /** LOST-SAYS-1: the steps of a press that was carried out before, each with
   * what it said, as this person may read it now. */
  async #saidBefore(
    view: IssuedRequestRuntimeView,
    context: TrustedRequestContext,
    press: {
      readonly operationId: string;
      readonly key: string;
      readonly recordId: string;
      readonly steps: readonly CompiledLinkedStep[];
    },
  ): Promise<PressCarriedOut | null> {
    const found = await this.executor?.carriedOut?.({
      view,
      context,
      steps: press.steps,
      recordId: press.recordId,
      press: { key: press.key, operationId: press.operationId },
    });
    if (!found) return null;
    const { company } = found;
    const readable = new Set<string>();
    const about = found.done.flatMap(({ result }) => notesAbout(result));
    for (const type of new Set(about))
      if (company && (await this.#mayReadType(view, type, company)))
        readable.add(type);
    return {
      ...found,
      done: found.done.map(({ stepId, result }) => ({
        stepId,
        result: notesFor(result, readable),
      })),
    };
  }

  /**
   * STEPS-2 (b), (c): posts what an earlier step of the list made, through the
   * call its own button makes: the button's right, asked before a figure is
   * worked out; the button's own review, read here on what the list has done so
   * far; and that very review confirmed. Nothing is worked out a second time.
   * The digest of what it showed and wrote is what the person's yes binds.
   */
  async #postMade(
    view: IssuedRequestRuntimeView,
    invocation: TrustedSemanticOperationInvocation,
    list: {
      readonly definition: RegisteredTransitionOperationDefinition;
      readonly request: SemanticOperationRequestEnvelope;
      readonly step: CompiledLinkedStep;
      readonly operation: RegisteredOperationDefinition;
      readonly kind: StepPostingKind;
    },
    maker: StepDraft | undefined,
  ): Promise<{
    readonly made?: SemanticOperationResultEnvelope;
    readonly draft?: StepDraft;
    readonly figures?: StepFigures;
  }> {
    const { definition, request, step, operation, kind } = list;
    if (!maker) throw new StepActionRefusal('refused', step);
    // The very press was carried out before, whole: what it posted stands, and
    // is said again. Asked anew, the engine would call it a posted record.
    if (maker.before) return {};
    const [recordId, ...more] = maker.recordIds;
    if (!recordId || more.length)
      throw new StepActionRefusal(
        'rule',
        step,
        nothingToPost(kind, maker.recordIds.length),
      );
    const { company } = maker;
    if (maker.entityId !== step.targetEntityId || !company)
      throw new StepActionRefusal('refused', step);
    const requestKey = stepRequestKey(request.idempotencyKey, step.stepId);
    let figures: StepFigures | undefined;
    try {
      const made = await this.executor!.withStepRequest!(
        view,
        stepRequestId(request.idempotencyKey, step.stepId),
        async (own) => {
          const { review } = await this.prepareIssueConfirmation(
            own,
            operation.operationId,
            recordId,
            company,
            undefined,
            undefined,
            // The list's own yes covers it: no token of its own leaves here.
            false,
          );
          figures = {
            summary: review.summary,
            columns: review.columns,
            rows: review.rows,
            day: maker.day ?? null,
            ...(review.lineCells ? { lineCells: review.lineCells } : {}),
            ...(step.tells
              ? {
                  issued: withDueDate(
                    await this.#describeIssued(
                      own,
                      operation,
                      step.tells,
                      recordId,
                      company,
                    ),
                    review.input,
                  ),
                }
              : {}),
          };
          return this.#invokeOne(
            own,
            Object.freeze({
              confirmationGrant: this.mediation.issueConfirmationGrant(
                own,
                operation.operationId,
                review.input,
                reviewedGrant,
              ),
              idempotencyKey: requestKey,
              input: review.input,
              operationId: operation.operationId,
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            }),
            this.mediation.issueInvocation(
              own,
              invocation.channel,
              invocation.recordCompanyId,
            ),
          );
        },
      );
      if (made.outcome !== 'succeeded' || !figures)
        throw new SemanticOperationExecutionFailedError();
      const draft = await this.executor!.readStepDraft!({
        view,
        context: trustedContextForRequestRuntimeView(view),
        step,
        requestKey,
        press: {
          key: request.idempotencyKey,
          operationId: definition.operationId,
        },
        result: made,
        posted: recordId,
      });
      return {
        made,
        figures,
        draft: {
          ...draft,
          digest: figuresDigest(figures, maker.day ?? null, draft.digest),
        },
      };
    } catch (error) {
      throw new StepActionRefusal(
        error instanceof SemanticOperationPolicyDeniedError
          ? 'permission'
          : isPassingFault(error)
            ? 'tryAgain'
            : 'rule',
        step,
        error,
      );
    }
  }

  /**
   * LOST-UNIT-1B: takes back what an earlier press did, each part through the
   * button that undoes it: its right, its checks and its receipt. Both
   * opposite entries are planned before the first of them; a refusal of any
   * part undoes all of it. Null: this very press was carried out before.
   */
  async #takeBack(
    view: IssuedRequestRuntimeView,
    invocation: TrustedSemanticOperationInvocation,
    list: {
      readonly definition: RegisteredTransitionOperationDefinition;
      readonly request: SemanticOperationRequestEnvelope;
      readonly step: CompiledLinkedStep;
      readonly recordId: string;
      /** Filled with every action the plan does. */
      readonly needs: string[];
    },
  ): Promise<{
    readonly draft: StepDraft;
    readonly notes: string[];
    readonly figures?: StepFigures;
  } | null> {
    const { definition, request, step, recordId } = list;
    const executor = this.executor!;
    const context = trustedContextForRequestRuntimeView(view);
    if (!executor.takeBackPlan || !executor.planTakeBack)
      throw new StepActionRefusal('refused', step);
    const plan = await inWords(
      step,
      () =>
        executor.takeBackPlan!({
          view,
          context,
          step,
          recordId,
          press: {
            key: request.idempotencyKey,
            operationId: definition.operationId,
          },
          mayRead: (entityId, company) =>
            this.#mayReadType(view, entityId, company),
        }),
      executor.takeBackRefusal?.bind(executor),
    );
    if (!plan) return null;
    list.needs.push(
      ...[
        ...plan.invoices,
        ...plan.moves,
        ...plan.removes,
        ...(plan.loss ? [plan.loss] : []),
      ].map(({ operationId }) => operationId),
      ...plan.slips.flatMap((slip) => [
        slip.draftOperationId,
        slip.confirmOperationId,
      ]),
    );
    const catalog = readPinnedOperationCatalog(view);
    const asksPerson = (operationId: string) =>
      catalog.find((op) => op.operationId === operationId)?.confirmation ===
      'humanRequired';
    let part = 0;
    const press = (
      operationId: string,
      work: Record<string, ImmutableJsonValue> | { readonly reviewed: string },
    ) => {
      const id = `${step.stepId}:${String((part += 1))}`;
      return inWords(
        step,
        () =>
          executor.withStepRequest!(
            view,
            stepRequestId(request.idempotencyKey, id),
            async (own) => {
              const review =
                'reviewed' in work
                  ? (
                      await this.prepareIssueConfirmation(
                        own,
                        operationId,
                        String(work.reviewed),
                        plan.company,
                        undefined,
                        undefined,
                        false,
                      )
                    ).review
                  : undefined;
              const input = (review?.input ?? work) as ImmutableJsonValue;
              const made = await this.#invokeOne(
                own,
                Object.freeze({
                  confirmationGrant: asksPerson(operationId)
                    ? this.mediation.issueConfirmationGrant(
                        own,
                        operationId,
                        input,
                        review ? reviewedGrant : undefined,
                      )
                    : null,
                  idempotencyKey: stepRequestKey(request.idempotencyKey, id),
                  input,
                  operationId,
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                }),
                this.mediation.issueInvocation(
                  own,
                  invocation.channel,
                  invocation.recordCompanyId,
                ),
              );
              if (made.outcome !== 'succeeded')
                throw new SemanticOperationExecutionFailedError();
              return { made, review };
            },
          ),
        executor.takeBackRefusal?.bind(executor),
      );
    };
    const backs: {
      readonly operationId: string;
      readonly recordId: string;
      readonly numbers: readonly string[];
    }[] = [];
    for (const slip of plan.slips) {
      const { made } = await press(slip.draftOperationId, {
        recordId: slip.recordId,
      });
      const drafted = made.readBack?.recordId;
      if (!drafted)
        throw new StepActionRefusal(
          'rule',
          step,
          new StepNothingToPost(
            'You may not open what puts stock back, so you cannot confirm it. Nothing was changed. Ask somebody who may.',
          ),
        );
      backs.push({
        operationId: slip.confirmOperationId,
        recordId: drafted,
        numbers: slip.numbers ?? [],
      });
    }
    await inWords(
      step,
      () => executor.planTakeBack!(view, context, plan),
      executor.takeBackRefusal?.bind(executor),
    );
    const notes: string[] = [];
    for (const invoice of plan.invoices) {
      await press(invoice.operationId, {
        recordId: invoice.recordId,
        expectedRevision: invoice.expectedRevision,
        arguments: {},
      });
      const shown = await this.#mayReadType(
        view,
        invoice.entityId,
        plan.company,
      );
      notes.push(
        `${shown ? `Invoice ${invoice.number}` : 'The invoice of it'} is made void, dated today; it keeps its number, and nothing is owed on it.`,
      );
    }
    let figures: StepFigures | undefined;
    for (const back of backs) {
      const { review } = await press(back.operationId, {
        reviewed: back.recordId,
      });
      figures = review && {
        summary: review.summary,
        columns: review.columns,
        rows: review.rows,
      };
      if (review)
        notes.push(
          `What was taken out of stock comes back at the cost it left at: ${review.summary}`,
        );
      for (const number of back.numbers)
        notes.push(`Its ${number} comes back.`);
    }
    if (plan.loss) {
      await press(plan.loss.operationId, {
        recordId,
        expectedRevision: plan.loss.expectedRevision,
        arguments: plan.loss.arguments as Record<string, ImmutableJsonValue>,
      });
      notes.push(
        `The booking goes on: ‹${plan.loss.unit.entityId} ${plan.loss.unit.recordId}› is out again, as before.`,
      );
    }
    for (const move of plan.moves) {
      await press(move.operationId, {
        recordId: move.recordId,
        expectedRevision: move.expectedRevision,
      });
      notes.push(
        `‹${move.entityId} ${move.recordId}› becomes ${move.label} again.`,
      );
    }
    for (const line of plan.removes)
      await press(line.operationId, {
        recordId: line.recordId,
        expectedRevision: line.expectedRevision,
      });
    notes.push(...(plan.stays ?? []), ...(plan.says ?? []));
    return {
      draft: {
        stepId: step.stepId,
        entityId: null,
        recordIds: [],
        digest: plan.digest,
      },
      notes,
      ...(figures ? { figures } : {}),
    };
  }

  /** STEPS-2 (c): the invoice as the person may read it, just before Issue. */
  #describeIssued(
    view: IssuedRequestRuntimeView,
    operation: RegisteredOperationDefinition,
    tells: IssuedFacts,
    recordId: string,
    company: string,
  ): Promise<IssuedInvoice> {
    const read = registeredQueryFromPinnedView(view, operation.readBackQueryId);
    const executor = isRegisteredCapabilityOperation(operation)
      ? this.#capabilityExecutors.get(operation.effect.capability.targetId)
      : undefined;
    if (!read || !executor?.describeIssued)
      throw new SemanticOperationConfirmationRequiredError(
        operation.operationId,
      );
    return executor.describeIssued({
      view,
      readBackDefinition: read,
      recordId,
      company,
      tells,
    });
  }

  /**
   * STEPS-2 (a): the token is verified here as well as at the action's own
   * door, because a field is written before that door is reached.
   */
  async #openStepList(
    view: IssuedRequestRuntimeView,
    definition: RegisteredTransitionOperationDefinition & {
      readonly effect: { readonly linkedSteps: readonly CompiledLinkedStep[] };
    },
    request: SemanticOperationRequestEnvelope,
    reviewed: readonly ReviewedEntry[] | undefined,
  ): Promise<'new' | 'done'> {
    // A long token stands in the store; the page sends its short name.
    await this.mediation.resolveConfirmationGrant(
      view,
      request.confirmationGrant,
    );
    const input = isRecord(request.input) ? request.input : {};
    const first = definition.effect.linkedSteps[0]!;
    const entries = entriesOfList(definition.effect.linkedSteps, reviewed);
    const steps = (entries ?? []).flatMap((told, at) =>
      runsStep(told)
        ? [{ compiled: definition.effect.linkedSteps[at]!, reviewed: told }]
        : [],
    );
    if (
      !entries ||
      typeof input.recordId !== 'string' ||
      typeof input.expectedRevision !== 'number'
    )
      throw new StepActionRefusal('stale', first);
    this.mediation.assertConfirmationGrant(
      view,
      definition,
      request.input,
      request.confirmationGrant,
    );
    if (!this.executor?.openStepList)
      throw new StepActionRefusal('refused', first);
    return this.executor.openStepList({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      recordId: input.recordId,
      expectedRevision: input.expectedRevision,
      idempotencyKey: request.idempotencyKey,
      steps,
    });
  }

  /** DROP-SHIP-1: the halves of this press; null in every release without. */
  async #pairedPress(
    view: IssuedRequestRuntimeView,
    operationId: string,
    recordId: string,
    company: string,
  ): Promise<PairedPress | null> {
    const others = otherHalves(view.projections.operation.payload, operationId);
    if (!others.length) return null;
    const named = (await this.mayByRight(view, others, company)) === 'eligible';
    if (!this.executor?.readPairedPress)
      throw new NoSuchRegisteredOperationError(operationId, view);
    const found = await this.executor.readPairedPress({
      view,
      context: trustedContextForRequestRuntimeView(view),
      operationId,
      recordId,
      company,
      named,
    });
    // Whoever may do one half only is refused; they were told no figure.
    if (found && !named)
      throw new SemanticOperationPolicyDeniedError(others[0]!, view);
    return found === 'done' ? null : found;
  }

  /** The request of such a press, with what the person read of both halves. */
  async #pairedAsked(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
    requestInput: unknown,
  ): Promise<PairedAsked | null> {
    if (
      !otherHalves(view.projections.operation.payload, definition.operationId)
        .length
    )
      return null;
    const request = parseSemanticOperationRequest(requestInput);
    const input = isRecord(request.input) ? request.input : {};
    const given = isRecord(input.arguments) ? input.arguments : {};
    const { [PAIRED_ARGUMENT]: told, ...own } = given;
    const { recordId } = input;
    const { company } = own;
    if (typeof recordId !== 'string' || typeof company !== 'string')
      return null;
    if (told === undefined) {
      // Read as an ordinary one, and it is none any more.
      if (
        await this.#pairedPress(view, definition.operationId, recordId, company)
      )
        throw new SemanticOperationConfirmationStaleError(
          definition.operationId,
        );
      return null;
    }
    if (typeof told !== 'string')
      throw new SemanticOperationConfirmationStaleError(definition.operationId);
    return {
      request,
      own: { ...input, arguments: own } as Record<string, ImmutableJsonValue>,
      told,
      recordId,
      company,
    };
  }

  /**
   * DROP-SHIP-1: both halves in one unit of work, each through the call its own
   * button makes: the right, the review and the receipt of that operation. What
   * they show together is what the person's yes binds; anything else undoes
   * all of it. With `shown` the same run is undone whole, for the review.
   */
  async #runPaired(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
    invocation: TrustedSemanticOperationInvocation,
    asked: {
      readonly recordId: string;
      readonly company: string;
      readonly idempotencyKey: string;
      /** Null in a review: the pressed half is read there. */
      readonly own: Record<string, ImmutableJsonValue> | null;
      readonly told: string | null;
    },
  ): Promise<{
    readonly result: SemanticOperationResultEnvelope;
    readonly halves: readonly {
      readonly operationId: string;
      readonly review: OperationReview;
    }[];
    readonly press: PairedPress | null;
    readonly told: string;
  }> {
    const { recordId, company, idempotencyKey, own, told } = asked;
    const { executor } = this;
    const { operationId } = definition;
    if (!executor?.readPairedPress || !executor.withStepRequest)
      throw new NoSuchRegisteredOperationError(operationId, view);
    const press = await executor.readPairedPress({
      view,
      context: trustedContextForRequestRuntimeView(view),
      operationId,
      recordId,
      company,
      named: true,
      open: { idempotencyKey },
    });
    const invoke = (
      asker: IssuedRequestRuntimeView,
      id: string,
      input: ImmutableJsonValue,
      key: string,
      confirm: boolean,
    ) =>
      this.#invokeOne(
        asker,
        Object.freeze({
          confirmationGrant: confirm
            ? this.mediation.issueConfirmationGrant(
                asker,
                id,
                input,
                reviewedGrant,
              )
            : null,
          idempotencyKey: key,
          input,
          operationId: id,
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        }),
        this.mediation.issueInvocation(
          asker,
          invocation.channel,
          invocation.recordCompanyId,
        ),
        true,
      );
    // This very press was carried out before: what it did is said again.
    if (press === 'done' && own)
      return {
        result: await invoke(view, operationId, own, idempotencyKey, true),
        halves: [],
        press: null,
        told: told!,
      };
    if (press === null || press === 'done')
      throw new SemanticOperationConfirmationStaleError(operationId);
    const halves: { operationId: string; review: OperationReview }[] = [];
    const others: FollowRecord[] = [];
    let result: SemanticOperationResultEnvelope | undefined;
    let made: string | undefined;
    const succeeded = (one: SemanticOperationResultEnvelope) => {
      if (one.outcome !== 'succeeded')
        throw new SemanticOperationExecutionFailedError();
      return one;
    };
    for (const [at, step] of press.steps.entries()) {
      const name = `paired-${String(at)}`;
      const key =
        step.do === 'pressed'
          ? idempotencyKey
          : stepRequestKey(idempotencyKey, name);
      await executor.withStepRequest(
        view,
        stepRequestId(idempotencyKey, name),
        async (asker) => {
          if (step.do === 'make') {
            made = succeeded(
              await invoke(asker, step.operationId, step.input, key, false),
            ).readBack?.recordId;
            return;
          }
          const id = step.do === 'pressed' ? operationId : step.operationId;
          const from = step.do === 'pressed' ? recordId : made;
          if (!from) throw new SemanticOperationExecutionFailedError();
          const { review } = await this.prepareIssueConfirmation(
            asker,
            id,
            from,
            company,
            undefined,
            undefined,
            // The press's own yes covers it: no token of its own leaves here.
            false,
          );
          halves.push({ operationId: id, review });
          // The pressed half is the very one the person read; its figures are
          // in `told`, as those of the other half are.
          if (
            step.do === 'pressed' &&
            own &&
            pressedAsRead(review.input, at) !== pressedAsRead(own, at)
          )
            throw new SemanticOperationConfirmationStaleError(operationId);
          const done = succeeded(
            await invoke(asker, id, review.input, key, true),
          );
          if (step.do === 'pressed') result = done;
          // RECORD-FOLLOWS-1: what follows the other half is told as well.
          const type = postedType(
            readPinnedOperationCatalog(asker).find(
              (op) => op.operationId === id,
            )!,
          );
          if (step.do !== 'pressed' && type)
            others.push({ entityId: type, recordId: from });
        },
      );
    }
    const now = halves
      .map(({ operationId: id, review }) =>
        figuresDigest(review, id, press.told),
      )
      .join('.');
    if (!result) throw new SemanticOperationExecutionFailedError();
    if (others.length) OPENED.set(result, others);
    if (told !== null && now !== told)
      throw new SemanticOperationConfirmationStaleError(operationId);
    return { result, halves, press, told: now };
  }

  /**
   * LINES-FOLLOW-1: what a person chooses from when this change of a line leaves
   * it below what is out: read, then carried out as the page fills it in and
   * undone, so that what refuses it is said before the yes. Null where it is no
   * such change, or the person may not put anything back: the refusal that is
   * there today answers.
   */
  async previewLinePutBack(
    view: IssuedRequestRuntimeView,
    operationId: string,
    input: Readonly<Record<string, ImmutableJsonValue>>,
    company: string | null,
  ): Promise<LinePutBackAsk | null> {
    assertRequestRuntimeView(view);
    const definition = readPinnedOperationCatalog(view).find(
      (op) => op.operationId === operationId && op.lifecycle === 'active',
    );
    const { executor } = this;
    if (
      !definition ||
      !executor?.readLinePutBack ||
      !executor.rehearseTogether ||
      !this.#putsBack(view, definition)
    )
      return null;
    await this.#requireOwn(view, operationId, input.recordId);
    const plan = await executor.readLinePutBack({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      input,
      company,
      mayPutBack: this.#mayPutBack(view, definition),
    });
    if (!plan || plan === 'done') return null;
    const idempotencyKey = randomUUID();
    const { ask } = plan;
    await executor.rehearseTogether(
      trustedContextForRequestRuntimeView(view),
      attemptIdOf([idempotencyKey]),
      () =>
        this.#runLinePutBack(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey,
            confirmationGrant: null,
          },
          this.mediation.issueInvocation(view, 'UI', company),
          definition,
          {
            told: ask.told,
            rows: ask.rows.map((row) => ({
              slipLineId: row.slipLineId,
              quantity: row.suggested,
              place: null,
            })),
          },
        ),
    );
    return ask;
  }

  #putsBack(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
  ) {
    return 'entity' in definition.effect
      ? putBackOperations(view.projections.operation.payload, {
          effect: definition.effect,
        })
      : null;
  }
  #mayPutBack(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
  ) {
    const others = this.#putsBack(view, definition);
    return async (company: string) =>
      others !== null &&
      (await this.mayByRight(
        view,
        [others.prepare, others.post, definition.operationId],
        company,
      )) === 'eligible';
  }

  /** LINES-FOLLOW-1: the returns, each through its own two operations, and then
   * the line's own save, in one unit of work. */
  async #runLinePutBack(
    view: IssuedRequestRuntimeView,
    request: SemanticOperationRequestEnvelope,
    invocation: TrustedSemanticOperationInvocation,
    definition: RegisteredOperationDefinition,
    chosen: LinePutBackChoice,
  ): Promise<SemanticOperationResultEnvelope> {
    const { executor } = this;
    const { operationId, idempotencyKey } = request;
    if (!executor?.readLinePutBack || !executor.withStepRequest)
      throw new NoSuchRegisteredOperationError(operationId, view);
    const input = isRecord(request.input) ? request.input : {};
    const plan = await executor.readLinePutBack({
      view,
      context: trustedContextForRequestRuntimeView(view),
      definition,
      input,
      company: invocation.recordCompanyId ?? null,
      mayPutBack: this.#mayPutBack(view, definition),
      chosen,
      open: { idempotencyKey },
    });
    const invoke = (
      asker: IssuedRequestRuntimeView,
      id: string,
      given: ImmutableJsonValue,
      key: string,
      grant: string | null,
    ) =>
      this.#invokeOne(
        asker,
        Object.freeze({
          confirmationGrant: grant,
          idempotencyKey: key,
          input: given,
          operationId: id,
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        }),
        this.mediation.issueInvocation(
          asker,
          invocation.channel,
          invocation.recordCompanyId,
        ),
        true,
      );
    const succeeded = (one: SemanticOperationResultEnvelope) => {
      if (one.outcome !== 'succeeded')
        throw new SemanticOperationExecutionFailedError();
      return one;
    };
    if (plan === null)
      throw new SemanticOperationConfirmationStaleError(operationId);
    const { company = null, steps = [] } = plan === 'done' ? {} : plan;
    for (const [at, step] of steps.entries()) {
      let made: string | undefined;
      const under = (name: string) => `put-back-${String(at)}-${name}`;
      await executor.withStepRequest(
        view,
        stepRequestId(idempotencyKey, under('prepare')),
        async (asker) => {
          made = succeeded(
            await invoke(
              asker,
              step.prepare,
              step.input as ImmutableJsonValue,
              stepRequestKey(idempotencyKey, under('prepare')),
              null,
            ),
          ).readBack?.recordId;
        },
      );
      await executor.withStepRequest(
        view,
        stepRequestId(idempotencyKey, under('post')),
        async (asker) => {
          if (!made || !company)
            throw new SemanticOperationExecutionFailedError();
          const { review } = await this.prepareIssueConfirmation(
            asker,
            step.post,
            made,
            company,
            undefined,
            undefined,
            // The press's own yes covers it: no token of its own leaves here.
            false,
          );
          succeeded(
            await invoke(
              asker,
              step.post,
              review.input,
              stepRequestKey(idempotencyKey, under('post')),
              this.mediation.issueConfirmationGrant(
                asker,
                step.post,
                review.input,
                reviewedGrant,
              ),
            ),
          );
        },
      );
    }
    let result: SemanticOperationResultEnvelope | undefined;
    await executor.withStepRequest(
      view,
      stepRequestId(idempotencyKey, 'put-back-line'),
      async (asker) => {
        result = succeeded(
          await invoke(
            asker,
            operationId,
            request.input,
            idempotencyKey,
            definition.confirmation === 'humanRequired'
              ? this.mediation.issueOrdinaryGrant(
                  asker,
                  operationId,
                  request.input,
                )
              : null,
          ),
        );
      },
    );
    return result!;
  }

  /** LINES-FOLLOW-1: the confirmed press: all of it is committed, or nothing. */
  async #invokeWithPutBack(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    definition: RegisteredOperationDefinition,
    chosen: LinePutBackChoice,
  ): Promise<SemanticOperationResultEnvelope> {
    this.mediation.assertInvocation(view, invocation);
    const together = this.executor?.runTogether?.bind(this.executor);
    if (!together)
      throw new NoSuchRegisteredOperationError(definition.operationId, view);
    try {
      const request = parseSemanticOperationRequest(requestInput);
      await this.#requireOwn(
        view,
        definition.operationId,
        isRecord(request.input) ? request.input.recordId : undefined,
      );
      if (definition.confirmation === 'humanRequired') {
        await this.mediation.resolveConfirmationGrant(
          view,
          request.confirmationGrant,
        );
        this.mediation.assertConfirmationGrant(
          view,
          definition,
          request.input,
          request.confirmationGrant,
        );
      }
      return await together(
        trustedContextForRequestRuntimeView(view),
        attemptIdOf([request.idempotencyKey]),
        () =>
          this.#runLinePutBack(view, request, invocation, definition, chosen),
      );
    } catch (error) {
      // What a step recorded went back with the rest: say it again.
      const denied = error instanceof SemanticOperationPolicyDeniedError;
      await this.#recordNonAccepted(
        view,
        invocation,
        definition.operationId,
        denied ? 'DENIED' : 'FAILED',
        stableFailureCode(error),
        denied ? 'DENY' : 'ALLOW',
        view.entryPolicyVersion,
      );
      throw typedOperationFailure(error);
    }
  }

  /** DROP-SHIP-1: both halves carried out and undone, to be read. */
  async #reviewPaired(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
    recordId: string,
    company: string,
  ): Promise<OperationReview> {
    const together = this.executor?.rehearseTogether?.bind(this.executor);
    if (!together)
      throw new NoSuchRegisteredOperationError(definition.operationId, view);
    const idempotencyKey = randomUUID();
    const { halves, press, told } = await together(
      trustedContextForRequestRuntimeView(view),
      attemptIdOf([idempotencyKey]),
      () =>
        this.#runPaired(
          view,
          definition,
          this.mediation.issueInvocation(view, 'UI', company),
          { recordId, company, idempotencyKey, own: null, told: null },
        ),
    );
    return pairedReview(press!, definition.operationId, halves, told);
  }

  /** DROP-SHIP-1: the confirmed press: both halves are committed, or none. */
  async #invokePaired(
    view: IssuedRequestRuntimeView,
    definition: RegisteredOperationDefinition,
    asked: PairedAsked,
    invocation: TrustedSemanticOperationInvocation,
  ): Promise<SemanticOperationResultEnvelope> {
    const together = this.executor?.runTogether?.bind(this.executor);
    if (!together)
      throw new NoSuchRegisteredOperationError(definition.operationId, view);
    this.mediation.assertInvocation(view, invocation);
    const { request, own, told, recordId, company } = asked;
    try {
      await this.mediation.resolveConfirmationGrant(
        view,
        request.confirmationGrant,
      );
      this.mediation.assertConfirmationGrant(
        view,
        definition,
        request.input,
        request.confirmationGrant,
      );
      const { idempotencyKey } = request;
      const { result } = await together(
        trustedContextForRequestRuntimeView(view),
        attemptIdOf([idempotencyKey]),
        () =>
          this.#runPaired(view, definition, invocation, {
            recordId,
            company,
            idempotencyKey,
            own,
            told,
          }),
      );
      return result;
    } catch (error) {
      // What a half recorded went back with the rest: say it again.
      const denied = error instanceof SemanticOperationPolicyDeniedError;
      await this.#recordNonAccepted(
        view,
        invocation,
        definition.operationId,
        denied ? 'DENIED' : 'FAILED',
        stableFailureCode(error),
        denied ? 'DENY' : 'ALLOW',
        view.entryPolicyVersion,
      );
      throw typedOperationFailure(error);
    }
  }

  /**
   * STEPS-1 (c): the review of a list with an engine action. The whole list
   * runs as the confirmation will run it and is undone, so what the person
   * reads -- the slip's lines, the bill's amounts, the words of an action that
   * refuses -- is the engine's own answer after the moves before it. Nothing
   * is approved and nothing stays.
   */
  async #rehearseActionList(
    view: IssuedRequestRuntimeView,
    definition: RegisteredTransitionOperationDefinition & {
      readonly effect: { readonly linkedSteps: readonly CompiledLinkedStep[] };
    },
    input: Record<string, ImmutableJsonValue>,
    invocation: TrustedSemanticOperationInvocation,
    review: LinkedStepPreview,
    describe: DescribeStepDraft | undefined,
  ): Promise<LinkedStepPreview> {
    const shown = new Map<string, string>();
    const notes = new Map<string, readonly string[]>();
    const posts = new Map<string, StepFigures>();
    const lines = new Map<string, StepDraftLines>();
    const moments = new Map<string, string>();
    const standing = new Map<
      string,
      Pick<LinkedActionReviewLine, 'nothing' | 'onDraft' | 'joins'>
    >();
    const { linkedSteps, ...told } = review;
    const rehearse = (patient: boolean) =>
      this.#invokeActionList(
        view,
        definition,
        {
          confirmationGrant: this.mediation.issueConfirmationGrant(
            view,
            definition.operationId,
            input,
            reviewedGrant,
          ),
          idempotencyKey: randomUUID(),
          input,
          operationId: definition.operationId,
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        },
        invocation,
        async (step, result, draft, figures, moment) => {
          shown.set(step.stepId, draft.digest);
          standing.set(step.stepId, {
            ...(result === NOTHING_DONE || draft.nothing
              ? { nothing: true as const }
              : {}),
            ...(draft.onDraft
              ? {
                  onDraft: draft.recordIds.includes(draft.onDraft)
                    ? ('here' as const)
                    : ('apart' as const),
                }
              : {}),
            ...(draft.joins ? { joins: true as const } : {}),
          });
          if (moment) moments.set(step.stepId, moment);
          if (figures?.lineCells) describe?.fill?.(figures.lineCells);
          // STEPS-2 (c): the lines its draft was made with go with its figures.
          const drafted = step.madeBy ? lines.get(step.madeBy) : undefined;
          if (figures)
            posts.set(step.stepId, {
              ...figures,
              ...(figures.issued && drafted ? { lines: drafted } : {}),
            });
          const said = isRecord(result.capabilityResult)
            ? result.capabilityResult.notes
            : undefined;
          if (Array.isArray(said))
            notes.set(
              step.stepId,
              said.filter((note): note is string => typeof note === 'string'),
            );
          const told = await describe?.(draft);
          if (told) lines.set(step.stepId, told);
        },
        patient,
      );
    try {
      // LOST-SAYS-1: a review writes nothing, so one that a time limit or a
      // lock ended is run once more by itself, with a confirmation's patience.
      await rehearse(false).catch((error: unknown) => {
        if (refusedPassing(error) === null) throw error;
        for (const read of [shown, notes, posts, lines, moments, standing])
          read.clear();
        describe?.restart?.();
        return rehearse(true);
      });
    } catch (error) {
      const passing = refusedPassing(error);
      const refused = linkedStepFailureDetails(error);
      const at = refused?.linkedStepId;
      const outcome = (refused?.linkedStepReason ??
        'rule') as LinkedStepRefusal;
      const known =
        at !== undefined &&
        [
          ...review.lines,
          ...(review.moveLines ?? []),
          ...(review.actionLines ?? []),
        ].some(({ stepId }) => stepId === at);
      if (!known) return { ...told, stopped: error };
      return {
        ...told,
        lines: review.lines.map((line) => {
          const message = (error as { details?: { message?: unknown } }).details
            ?.message;
          return line.stepId === at
            ? {
                ...line,
                outcome,
                // DELIVER-UNIT-1: why, for a unit whose stock moves.
                ...(line.stock && refused?.linkedStepCode
                  ? { engineCode: refused.linkedStepCode }
                  : {}),
                ...(line.stock && typeof message === 'string'
                  ? { message }
                  : {}),
                ...(passing ? { passing } : {}),
              }
            : line;
        }),
        moveLines: (review.moveLines ?? []).map((line) => {
          const message = (error as { details?: { message?: unknown } }).details
            ?.message;
          return line.stepId === at
            ? {
                ...line,
                outcome,
                ...(typeof message === 'string' ? { message } : {}),
                ...(passing ? { passing } : {}),
              }
            : line;
        }),
        actionLines: (review.actionLines ?? []).map((line) =>
          line.stepId === at
            ? {
                ...line,
                outcome,
                refusal: (error as { cause?: unknown }).cause,
                ...(error instanceof StepActionRefusal && error.needs
                  ? { needs: error.needs }
                  : {}),
                ...(passing ? { passing } : {}),
              }
            : line,
        ),
      };
    }
    return {
      ...told,
      actionLines: (review.actionLines ?? []).map((line) => ({
        ...line,
        ...standing.get(line.stepId),
        ...(notes.has(line.stepId) ? { notes: notes.get(line.stepId)! } : {}),
        ...(posts.has(line.stepId) ? { figures: posts.get(line.stepId)! } : {}),
      })),
      linkedSteps: linkedSteps!.map((step) =>
        shown.has(step.stepId)
          ? ({
              ...step,
              shown: shown.get(step.stepId)!,
              ...(moments.has(step.stepId)
                ? { value: moments.get(step.stepId)! }
                : {}),
              ...(posts.get(step.stepId)?.issued
                ? { parts: issuedParts(posts.get(step.stepId)!) }
                : {}),
            } as ReviewedLinkedAction)
          : step,
      ),
    };
  }

  /**
   * CREDIT-PART-1: several operations one person confirmed together, run in
   * order as ONE commit: every step is the ordinary operation with its
   * own confirmation, permission decision, approval and trust receipt, and a
   * refusal of any step undoes them all. A retry of the same confirmations
   * returns the stored results. Only capabilities that join (their approval
   * is then usable in this commit alone) are admitted.
   */
  async invokeTogether(
    view: IssuedRequestRuntimeView,
    steps: readonly {
      readonly operationId: string;
      readonly input: ImmutableJsonValue;
      readonly confirmationGrant: string;
    }[],
    invocation: TrustedSemanticOperationInvocation,
  ): Promise<readonly SemanticOperationResultEnvelope[]> {
    assertRequestRuntimeView(view);
    this.mediation.assertInvocation(view, invocation);
    const [first] = steps;
    const together = this.executor?.runTogether?.bind(this.executor);
    if (!first || steps.length < 2 || steps.length > 4 || !together)
      throw new NoSuchRegisteredOperationError(first?.operationId ?? '', view);
    const catalog = readPinnedOperationCatalog(view);
    const requests: SemanticOperationRequestEnvelope[] = [];
    for (const step of steps) {
      const definition = catalog.find(
        (operation) => operation.operationId === step.operationId,
      );
      if (
        !definition ||
        !isRegisteredCapabilityOperation(definition) ||
        this.#capabilityExecutors.get(definition.effect.capability.targetId)
          ?.joinsConfirmedSteps !== true
      )
        throw new NoSuchRegisteredOperationError(step.operationId, view);
      await this.mediation.resolveConfirmationGrant(
        view,
        step.confirmationGrant,
      );
      // The single-use confirmation is also each step's retry key.
      const idempotencyKey = this.mediation.assertConfirmationGrant(
        view,
        definition,
        step.input,
        step.confirmationGrant,
      );
      if (!idempotencyKey)
        throw new SemanticOperationConfirmationStaleError(step.operationId);
      requests.push(
        Object.freeze({
          confirmationGrant: step.confirmationGrant,
          idempotencyKey,
          input: step.input,
          operationId: step.operationId,
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        }),
      );
    }
    let current = first.operationId;
    try {
      return await together(
        trustedContextForRequestRuntimeView(view),
        // The same confirmations are the same attempt, so a retry after a
        // rolled-back try finds its approvals usable.
        attemptIdOf(requests.map((request) => request.idempotencyKey)),
        async () => {
          const results: SemanticOperationResultEnvelope[] = [];
          for (const request of requests) {
            current = request.operationId;
            const result = await this.invoke(view, request, invocation);
            if (result.outcome !== 'succeeded')
              throw new SemanticOperationExecutionFailedError();
            results.push(result);
          }
          return Object.freeze(results);
        },
      );
    } catch (error) {
      // What the step recorded went back with the rest: say it again.
      const denied = error instanceof SemanticOperationPolicyDeniedError;
      await this.#recordNonAccepted(
        view,
        invocation,
        current,
        denied ? 'DENIED' : 'FAILED',
        stableFailureCode(error),
        denied ? 'DENY' : 'ALLOW',
        view.entryPolicyVersion,
      );
      throw typedOperationFailure(error);
    }
  }

  async #invoke(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    invocation: TrustedSemanticOperationInvocation,
    decisionRead: InvocationDecisionRead,
    part: boolean,
  ): Promise<SemanticOperationResultEnvelope> {
    this.mediation.assertInvocation(view, invocation);
    let operationId = attemptedOperationId(requestInput);
    let policyDecision: 'ALLOW' | 'DENY' = 'DENY';
    let policyVersion = view.entryPolicyVersion;
    let recorded = false;
    try {
      const request = parseSemanticOperationRequest(requestInput);
      operationId = request.operationId;
      const boundaryDecision = await authorizeCurrentPolicy(
        this.currentPolicy,
        view,
        OPERATION_BOUNDARY_PERMISSION_ID,
        Object.freeze({
          input: request.input,
          kind: 'semanticOperationPolicyInput',
          operationId: request.operationId,
          requestId: view.requestId,
          schemaVersion: OPERATION_POLICY_INPUT_VERSION,
        }),
        decisionRead,
      );
      policyDecision = boundaryDecision.decision;
      policyVersion = boundaryDecision.policyVersion;
      if (boundaryDecision.decision === 'DENY') {
        throw new SemanticOperationPolicyDeniedError(request.operationId, view);
      }

      const operationCatalog = readPinnedOperationCatalog(view);
      const definition =
        operationCatalog.find(
          (operation) => operation.operationId === request.operationId,
        ) ??
        this.#capabilityExecutors
          .get(DOCUMENT_ATTACH_CAPABILITY)
          ?.resolveStagedOperation?.(view, request.operationId);
      if (!definition) {
        throw new NoSuchRegisteredOperationError(request.operationId, view);
      }
      // DOOR-2: an app does by itself what the design says beside the act. The
      // same line is asked again, below this one, before anything is written.
      if (
        whoActs(trustedContextForRequestRuntimeView(view)).kind === 'program' &&
        (isRegisteredCapabilityOperation(definition) || !definition.alone)
      ) {
        policyDecision = 'DENY';
        throw new SemanticOperationPolicyDeniedError(request.operationId, view);
      }
      // READ-SCOPE-1: a person writes no field that is hidden from them. It is
      // refused before anything is compared with what is stored, so a value
      // tried by saving is answered the same whether it was right or wrong.
      if (namesField(request.input, roleHiddenFieldIds(view))) {
        const named = isRecord(request.input) ? request.input : {};
        const unseen = await fieldsHiddenFromRoles(
          this.currentPolicy,
          view,
          request.input,
          typeof named.legalEntityId === 'string' &&
            definition.effect.kind === 'createRecordEffect'
            ? [named.legalEntityId]
            : await this.#companiesOf(
                view,
                actedOn(view, definition),
                named.recordId,
              ),
        );
        if (namesField(request.input, new Set(unseen))) {
          policyDecision = 'DENY';
          throw new SemanticOperationPolicyDeniedError(
            request.operationId,
            view,
          );
        }
      }
      if (hasOwnRecords(view)) {
        policyDecision = 'DENY';
        const named = isRecord(request.input) ? request.input : {};
        await this.#requireOwn(
          view,
          request.operationId,
          named.recordId,
          isRecord(named.relations) ? named.relations : undefined,
        );
        policyDecision = boundaryDecision.decision;
      }
      const targetAccess = isRegisteredCapabilityOperation(definition)
        ? this.#targetIssueAccess(view, definition)
        : undefined;
      // The gateway owns the closed-argument fence for every operation whose
      // declared contract admits no caller-supplied values -- a capability
      // command and a record transition alike. Both were already refused, but
      // a transition's refusal came one layer down, which meant an argument the
      // declared contract forbids travelled further than it should before
      // anything rejected it. The inner check stays; two fences on a closed
      // contract is defence in depth, and the outer one belongs where the
      // contract is read.
      if (
        isRegisteredCapabilityOperation(definition) ||
        isRegisteredTransitionOperation(definition) ||
        definition.effect.kind === 'setRelationEffect'
      ) {
        assertClosedOperationArguments(
          definition,
          request.input,
          operationCatalog,
        );
      }
      // TASKS-SURVIVE-2 (ruling 4): a stored grant is read here, once.
      await this.mediation.resolveConfirmationGrant(
        view,
        request.confirmationGrant,
      );
      if (!preparedByRun(view, definition, request.confirmationGrant))
        this.mediation.assertConfirmationGrant(
          view,
          definition,
          request.input,
          request.confirmationGrant,
        );
      if (definition.lifecycle !== 'active') {
        await this.#recordNonAccepted(
          view,
          invocation,
          operationId,
          'FAILED',
          'SEMANTIC_OPERATION_TIER_UNSUPPORTED',
          policyDecision,
          policyVersion,
        );
        recorded = true;
        return unsupportedOperationResult(
          request.operationId,
          'operation-tier-unsupported',
        );
      }
      // Structural admission only. The gateway answers "is this a predicate
      // this platform can execute at all"; whether it HOLDS is evaluated by
      // the generic interpreter against the record image, which the gateway
      // does not hold. Until that evaluation exists this fence is the only
      // thing standing between an authored precondition and an unguarded
      // mutation, so it refuses anything it cannot parse.
      const preconditionReceipt = admitPredicateForExecution(
        definition.precondition,
        'operationPrecondition',
      );
      observePredicateReceiptSafely(
        this.observePredicateReceipt,
        preconditionReceipt,
      );
      // Deliberately `!== 'admitted'` rather than `=== 'rejected'`: only an
      // explicit admission proceeds, so any receipt shape this gateway does
      // not recognise refuses instead of falling through.
      if (preconditionReceipt.outcome !== 'admitted') {
        await this.#recordNonAccepted(
          view,
          invocation,
          operationId,
          'FAILED',
          'SEMANTIC_OPERATION_PRECONDITION_UNSUPPORTED',
          policyDecision,
          policyVersion,
        );
        recorded = true;
        return unsupportedOperationResult(
          request.operationId,
          'operation-precondition-unsupported',
        );
      }
      const readBackDefinition = registeredQueryFromPinnedView(
        view,
        definition.readBackQueryId,
      );
      const recordEffectEntityId =
        definition.effect.kind === 'registeredCapabilityEffect'
          ? null
          : definition.effect.entity.targetId;
      const readBackPredicateReceipt =
        readBackDefinition?.lifecycle === 'active' &&
        readBackDefinition.tier === 'q0' &&
        readBackDefinition.queryType === 'get' &&
        (recordEffectEntityId === null ||
          readBackDefinition.sourceEntityId === recordEffectEntityId)
          ? inspectPredicateForExecution(readBackDefinition.filter)
          : null;
      if (readBackPredicateReceipt) {
        observePredicateReceiptSafely(
          this.observePredicateReceipt,
          readBackPredicateReceipt,
        );
      }
      if (
        !readBackDefinition ||
        readBackDefinition.lifecycle !== 'active' ||
        readBackDefinition.tier !== 'q0' ||
        readBackDefinition.queryType !== 'get' ||
        (recordEffectEntityId !== null &&
          readBackDefinition.sourceEntityId !== recordEffectEntityId) ||
        readBackPredicateReceipt?.outcome !== 'accepted'
      ) {
        await this.#recordNonAccepted(
          view,
          invocation,
          request.operationId,
          'FAILED',
          'SEMANTIC_OPERATION_READ_BACK_UNSUPPORTED',
          policyDecision,
          policyVersion,
        );
        recorded = true;
        return unsupportedOperationResult(
          request.operationId,
          'operation-read-back-unsupported',
        );
      }
      if (isRegisteredCapabilityOperation(definition) && definition.lineFill) {
        if (!this.executor?.executeLineFill)
          throw new NoSuchRegisteredCapabilityError(
            LINE_FILL_CAPABILITY,
            operationId,
          );
        const context = this.#lineFillRequest(
          view,
          definition.lineFill,
          operationTargetBinding(request.input).targetRecordId,
        );
        decisionRead.door();
        const fill = this.executor.executeLineFill.bind(this.executor);
        // Whose record it fills, it reads itself (`authorize`).
        return await duringAct(
          { acts: actsOfOperation(definition), view },
          () =>
            fill(
              {
                ...context,
                authorize: async (company) => {
                  pressIsOf(company);
                  return context.authorize(company);
                },
              },
              request,
              invocation.channel,
            ),
        );
      }
      // LINK-SET-LATER S1 (A3): a set addresses its record in the company
      // the entry names (pinned, digested). On a company-owned type the
      // writer refuses a set whose entry names none (S2, review N3).
      // CHANGE-FILL-2. Select the approved company's row and bind its owner
      // into the ordinary receipt. A company in a free request is no such pin.
      const edit = reviewedRecordEditOf(view);
      if (
        edit &&
        (invocation.channel !== 'UI' ||
          definition.effect.kind !== 'updateRecordEffect' ||
          request.operationId !== edit.operationId ||
          invocation.recordCompanyId !== edit.company ||
          !isRecord(request.input) ||
          request.input.recordId !== edit.recordId)
      )
        throw new SemanticOperationInvocationContextError(
          'the reviewed edit does not match its record',
        );
      const recordCompanyId =
        edit ||
        (definition.effect.kind === 'transitionStateEffect' &&
          definition.effect.approval) ||
        definition.effect.kind === 'setRelationEffect'
          ? invocation.recordCompanyId
          : undefined;
      // ROLE-SHARED-1: only the press itself, and the company's own page behind
      // it, may go by a tick, for the company the invocation names. What is
      // pressed inside another press has an invocation of its own without one.
      const pressed = pressOfOperation(definition);
      const tick = pressTickOf(pressed, this.pressList);
      const tickCompanyId =
        tick && invocation.channel === 'UI'
          ? invocation.tickCompanyId
          : undefined;
      const inputDigest = digestOperationInput(
        inputWithPast(
          request.operationId,
          recordCompanyId
            ? { input: request.input, recordCompanyId }
            : tickCompanyId
              ? { input: request.input, tickCompanyId }
              : request.input,
        ),
      );
      /** PARTS-2: all that is written from here on is written by this act. */
      const doneBy = <T>(companies: PartCompanies, write: () => Promise<T>) =>
        duringAct(
          { acts: actsOfOperation(definition), view, companies },
          write,
        );
      let capabilityExecutor: RegisteredCapabilityOperationExecutor | null =
        null;
      let capabilityAuthorization: RegisteredCapabilityOperationAuthorization | null =
        null;
      if (isRegisteredCapabilityOperation(definition)) {
        capabilityExecutor =
          this.#capabilityExecutors.get(
            definition.effect.capability.targetId,
          ) ?? null;
        if (
          invocation.channel === 'IMPORT' &&
          capabilityExecutor?.joinsRecordWriterContext !== true
        ) {
          // Preserve custody's malformed-input refusal before preparing an
          // executor that cannot join the import.
          if (
            definition.custody &&
            !CustodyInput.safeParse(request.input).success
          )
            custodyUnavailable();
          throw new ImportTargetUnavailableError();
        }
        if (!capabilityExecutor) {
          throw new NoSuchRegisteredCapabilityError(
            definition.effect.capability.targetId,
            definition.operationId,
          );
        }
        capabilityAuthorization = await capabilityExecutor.prepareAuthorization(
          Object.freeze({
            context: trustedContextForRequestRuntimeView(view),
            definition,
            input: request.input,
            ...(invocation.recordCompanyId
              ? { recordCompanyId: invocation.recordCompanyId }
              : {}),
            ...(targetAccess
              ? { targetIssueSourceRead: targetAccess.read }
              : {}),
            mayPrepareInCompany: async (company: string) =>
              (await this.mayByRight(
                view,
                targetAccess
                  ? [definition.operationId, targetAccess.apply.operationId]
                  : [definition.operationId],
                company,
              )) === 'eligible',
            idempotencyKey: request.idempotencyKey,
            inputDigest,
            readBackDefinition,
            view,
          }),
        );
      }
      let rolePress: CurrentPolicyDecision['rolePress'];
      const byTick = (decision: CurrentPolicyDecision, own: boolean) =>
        tickCompanyId !== undefined &&
        (own
          ? capabilityAuthorization !== null &&
            isRecord(request.input) &&
            request.input.recordId === tickCompanyId &&
            decision.sharedRecord === true
          : decision.rolePress?.tick === tick &&
            (capabilityAuthorization
              ? capabilityAuthorization.legalEntityReadScopeIds.every(
                  (id) => id === tickCompanyId,
                )
              : pressTickAllows(pressed, request.input, this.pressList)));
      const authorizeRequired = async (
        permissionId: string,
        decisionInput: ImmutableJsonValue,
        door?: 'press' | 'ownPage',
      ) => {
        // Before the door only: `door()` ends the read, and a decision after
        // it (inside a record write) is read live as before.
        const decision = await authorizeCurrentPolicy(
          this.currentPolicy,
          view,
          permissionId,
          decisionInput,
          decisionRead,
        );
        const ticked =
          decision.decision === 'DENY' &&
          door !== undefined &&
          byTick(decision, door === 'ownPage');
        if (ticked && door === 'press') rolePress = decision.rolePress;
        policyDecision = ticked ? 'ALLOW' : decision.decision;
        policyVersion = decision.policyVersion;
        if (
          (decision.decision === 'DENY' && !ticked) ||
          (targetAccess &&
            (decision.policyVersion !== boundaryDecision.policyVersion ||
              decision.policyVersion !== view.entryPolicyVersion))
        ) {
          throw new SemanticOperationPolicyDeniedError(
            request.operationId,
            view,
          );
        }
        return decision;
      };
      const authorizeOperation = (input: ImmutableJsonValue) =>
        authorizeRequired(
          definition.permissionId,
          Object.freeze({
            input,
            kind: 'registeredSemanticOperationPolicyInput',
            operationId: request.operationId,
            ...(tickCompanyId ? { pressCompanyId: tickCompanyId } : {}),
            requestId: view.requestId,
            schemaVersion: OPERATION_POLICY_INPUT_VERSION,
          }),
          'press',
        );
      const dateTimeWorkingCompany = await authorizedDateTimeWorkingCompany(
        view.projections.operation.payload,
        definition,
        request.input,
        authorizeOperation,
      );
      // A create has nothing to lose: what is left empty there is filled in.
      const unseen = await emptiedUnseen(
        this.currentPolicy,
        view,
        request.input,
        () =>
          this.#companiesOf(
            view,
            actedOn(view, definition),
            isRecord(request.input) ? request.input.recordId : null,
          ),
      );
      const commonExecution = {
        ...(unseen.size ? { emptiedUnseen: unseen } : {}),
        mayReadRuleAmount: async (company: string) => {
          if (definition.effect.kind !== 'transitionStateEffect') return false;
          const reads = readsOfPostingStep(
            view.projections.query.payload,
            definition.effect.entity.targetId,
            definition.effect.transition.targetId,
          );
          return (
            !!reads &&
            !(
              await fieldsHiddenFromRoles(this.currentPolicy, view, reads, [
                company,
              ])
            ).length
          );
        },
        authorizeResolvedOverride: async (
          permissionId: string,
          company: string | null,
          epoch: string | null,
        ) => {
          const decision = await authorizeCurrentPolicy(
            this.currentPolicy,
            view,
            permissionId,
            {
              kind: 'resolvedValueOverridePolicyInput',
              operationId: definition.operationId,
              input: company ? { legalEntityId: company } : {},
            },
          );
          return (
            decision.decision === 'ALLOW' && decision.policyVersion === epoch
          );
        },
        ...(dateTimeWorkingCompany ? { dateTimeWorkingCompany } : {}),
        ...(recordCompanyId ? { recordCompanyId } : {}),
        ...(tick && pressed.verb ? { rolePress: () => rolePress } : {}),
        channel: invocation.channel,
        ...(invocation.opening?.moves.includes(definition.operationId)
          ? { namedFirstMove: true as const }
          : {}),
        context: trustedContextForRequestRuntimeView(view),
        idempotencyKey: request.idempotencyKey,
        input: request.input,
        inputDigest,
        readBackDefinition,
        view,
      } as const;
      // LABOUR-COST-1 (owner ruling 4): an operation on an owner-built record
      // type returns the record through its read-back, so it needs the read
      // too, in the record's company. Without it a person who may change or
      // add a record they may not read (a role naming a write permission of
      // a record type given by name only, and not its view) would receive
      // the record back.
      const authorizeReadBack = async (company: unknown) => {
        if (
          !isOwnerBuiltId(recordEffectEntityId) ||
          readBackDefinition.permissionId === definition.permissionId
        )
          return;
        const { permissionId: readPermission } = readBackDefinition;
        await authorizeRequired(
          readPermission,
          Object.freeze({
            arguments: {
              ...(isRecord(request.input) &&
              typeof request.input.recordId === 'string'
                ? { recordId: request.input.recordId }
                : {}),
              ...(typeof company === 'string'
                ? { legalEntityId: company }
                : {}),
            },
            kind: 'registeredSemanticQueryPolicyInput',
            queryId: readBackDefinition.queryId,
            requestId: view.requestId,
            schemaVersion: 'northstar.semantic-query-policy-input/v1',
          }),
        );
      };
      if (
        !isRegisteredCapabilityOperation(definition) &&
        definition.effect.kind !== 'createRecordEffect' &&
        this.executor?.executeWithRecordCompany
      ) {
        decisionRead.door();
        const executor = this.executor;
        const written = await doneBy(undefined, () =>
          executor.executeWithRecordCompany!(
            Object.freeze({
              ...commonExecution,
              definition,
              policyVersion,
              parentGuards: parentGuardsFromCatalog(operationCatalog),
              ...(declaresLinkedStep(definition) && request.confirmationGrant
                ? { confirmationGrant: request.confirmationGrant }
                : {}),
              ...(declaresLinkedStep(definition)
                ? {
                    authorizeLinkedStock: (
                      stockOperationId: string,
                      company: string,
                      epoch: string,
                    ) =>
                      this.#authorizeLinkedStock(
                        view,
                        definition.effect.linkedSteps,
                        stockOperationId,
                        company,
                        epoch,
                      ),
                  }
                : {}),
              ...(declaresLinkedStep(definition) &&
              definition.effect.linkedSteps.some(
                (step) => step.operationKind === 'move',
              )
                ? {
                    linkedMoveTargets: this.#linkedMoveTargets(
                      view,
                      definition.effect.linkedSteps,
                    ),
                    authorizeLinkedMove: (
                      targetOperationId: string,
                      input: ImmutableJsonValue,
                      company: string,
                      epoch: string,
                    ) =>
                      this.#authorizeLinkedMove(
                        view,
                        definition.effect.linkedSteps,
                        targetOperationId,
                        input,
                        company,
                        epoch,
                      ),
                  }
                : {}),
            }),
            async (company) => {
              const decision = await authorizeOperation(
                company === null ? {} : { legalEntityId: company },
              );
              await authorizeReadBack(company);
              return decision.policyVersion;
            },
          ),
        );
        return rolePress ? answerOfTickPress(written) : written;
      }
      const createCompany =
        definition.effect.kind === 'createRecordEffect' &&
        definition.inputContract?.systemInput &&
        isRecord(request.input)
          ? request.input.legalEntityId
          : undefined;
      const operationDecision = await authorizeOperation(
        capabilityAuthorization?.decisionInput ??
          (createCompany === undefined ? {} : { legalEntityId: createCompany }),
      );
      for (const id of capabilityAuthorization?.alsoNeeds ?? []) {
        const also = operationCatalog.find((op) => op.operationId === id);
        if (also?.lifecycle !== 'active')
          throw new SemanticOperationPolicyDeniedError(
            request.operationId,
            view,
          );
        await authorizeRequired(
          also.permissionId,
          Object.freeze({
            input: capabilityAuthorization!.decisionInput,
            kind: 'registeredSemanticOperationPolicyInput',
            operationId: id,
            requestId: view.requestId,
            schemaVersion: OPERATION_POLICY_INPUT_VERSION,
          }),
        );
      }
      if (capabilityAuthorization) {
        if (targetAccess) {
          const { apply, read } = targetAccess;
          const args = isRecord(request.input)
            ? request.input.arguments
            : undefined;
          const app =
            isRecord(args) && isRecord(args.application)
              ? targetIssueCreditTerms(args.application)
              : undefined;
          const [company] = capabilityAuthorization.legalEntityReadScopeIds;
          if (
            !company ||
            capabilityAuthorization.legalEntityReadScopeIds.length !== 1 ||
            !read.legalEntityScope ||
            !app ||
            !isRecord(request.input) ||
            typeof request.input.recordId !== 'string' ||
            !isRecord(args) ||
            typeof args.total !== 'string'
          )
            throw new SemanticOperationPolicyDeniedError(
              request.operationId,
              view,
            );
          const applyPolicy = {
            operationId: apply.operationId,
            requestId: view.requestId,
            schemaVersion: OPERATION_POLICY_INPUT_VERSION,
          };
          await authorizeRequired(OPERATION_BOUNDARY_PERMISSION_ID, {
            ...applyPolicy,
            kind: 'semanticOperationPolicyInput',
            input: {
              recordId: app.creditId,
              expectedRevision: app.sourceRevision,
              arguments: {
                lines: [
                  {
                    applicationId: app.applicationId,
                    target: request.input.recordId,
                    amount: args.total,
                  },
                ],
              },
            },
          });
          await authorizeRequired(apply.permissionId, {
            ...applyPolicy,
            kind: 'registeredSemanticOperationPolicyInput',
            input: capabilityAuthorization.decisionInput,
          });
          const sourcePolicy = {
            queryId: read.queryId,
            requestId: view.requestId,
            schemaVersion: 'northstar.semantic-query-policy-input/v1',
            arguments: {
              [read.legalEntityScope.operand.parameterId]: company,
              recordId: app.creditId,
            },
          };
          await authorizeRequired(QUERY_BOUNDARY_PERMISSION_ID, {
            ...sourcePolicy,
            kind: 'semanticQueryPolicyInput',
          });
          await authorizeRequired(read.permissionId, {
            ...sourcePolicy,
            kind: 'registeredSemanticQueryPolicyInput',
          });
        }
        await authorizeRequired(
          QUERY_BOUNDARY_PERMISSION_ID,
          Object.freeze({
            arguments: capabilityAuthorization.readBackArguments,
            kind: 'semanticQueryPolicyInput',
            queryId: readBackDefinition.queryId,
            requestId: view.requestId,
            schemaVersion: 'northstar.semantic-query-policy-input/v1',
          }),
        );
        await authorizeRequired(
          readBackDefinition.permissionId,
          Object.freeze({
            arguments: capabilityAuthorization.readBackArguments,
            kind: 'registeredSemanticQueryPolicyInput',
            // LOOK-ONLY-1: a tick that only opens the page, or that is there for
            // another press, never carries this one, whatever rights stand
            // beside it.
            ...(tickCompanyId && tick ? { pressTick: tick } : {}),
            queryId: readBackDefinition.queryId,
            requestId: view.requestId,
            schemaVersion: 'northstar.semantic-query-policy-input/v1',
          }),
          'ownPage',
        );
        for (const legalEntityId of capabilityAuthorization.legalEntityReadScopeIds) {
          await authorizeRequired(
            LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
            Object.freeze({ legalEntityId }),
          );
        }
      }
      if (isRegisteredCapabilityOperation(definition)) {
        if (!capabilityExecutor || !capabilityAuthorization) {
          throw new NoSuchRegisteredCapabilityError(
            definition.effect.capability.targetId,
            definition.operationId,
          );
        }
        const unitStock =
          definition.booking?.bindingVersion === 'booking.fulfilment/v1'
            ? definition.booking.stock?.operationId
            : undefined;
        decisionRead.door();
        const executor = capabilityExecutor;
        const { decisionInput, legalEntityReadScopeIds } =
          capabilityAuthorization;
        return await doneBy(
          [
            ...new Set([
              ...legalEntityReadScopeIds,
              ...(isRecord(decisionInput) &&
              typeof decisionInput.legalEntityId === 'string'
                ? [decisionInput.legalEntityId]
                : []),
            ]),
          ],
          () =>
            executor.execute(
              Object.freeze({
                ...commonExecution,
                definition,
                policyVersion: operationDecision.policyVersion,
                authorization: capabilityAuthorization,
                ...(targetAccess
                  ? {
                      targetIssuePolicyVersion: operationDecision.policyVersion,
                    }
                  : {}),
                ...(unitStock
                  ? {
                      authorizeUnitStock: (company: string) =>
                        this.#authorizeUnitStock(
                          view,
                          unitStock,
                          request.input,
                          company,
                          operationDecision.policyVersion,
                        ),
                    }
                  : {}),
                ...(definition.booking?.operation === 'swap'
                  ? {
                      pressUnitMove: (
                        ...move: Parameters<
                          NonNullable<
                            RegisteredCapabilityOperationExecutionRequest['pressUnitMove']
                          >
                        >
                      ) =>
                        this.#pressUnitMove(
                          view,
                          definition,
                          commonExecution.channel,
                          ...move,
                        ),
                      mayPressUnitMove: (
                        operationIds: readonly string[],
                        company: string,
                      ) => this.#mayPressUnitMove(view, operationIds, company),
                    }
                  : {}),
                ...(definition.booking?.operation === 'changeInterval' ||
                (definition.booking && 'lateEnd' in definition.booking)
                  ? {
                      editOwnerDates: (
                        ...edit: Parameters<
                          NonNullable<
                            RegisteredCapabilityOperationExecutionRequest['editOwnerDates']
                          >
                        >
                      ) =>
                        this.#editOwnerDates(
                          view,
                          definition,
                          commonExecution.channel,
                          ...edit,
                        ),
                    }
                  : {}),
                ...(request.confirmationGrant
                  ? { confirmationGrant: request.confirmationGrant }
                  : {}),
                policyEvaluatorVersion:
                  SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
              }) as RegisteredCapabilityOperationExecutionRequest,
            ),
        );
      }
      if (!isRegisteredCapabilityOperation(definition))
        await authorizeReadBack(createCompany ?? null);
      if (!this.executor) {
        throw new NoSuchRegisteredOperationError(request.operationId, view);
      }
      decisionRead.door();
      const executor = this.executor;
      const written = await doneBy(
        typeof createCompany === 'string' ? [createCompany] : undefined,
        () =>
          executor.execute(
            Object.freeze({
              ...commonExecution,
              definition,
              policyVersion: operationDecision.policyVersion,
              parentGuards: parentGuardsFromCatalog(operationCatalog),
              ...(declaresLinkedStep(definition) && request.confirmationGrant
                ? { confirmationGrant: request.confirmationGrant }
                : {}),
            }),
          ),
      );
      return rolePress ? answerOfTickPress(written) : written;
    } catch (raised) {
      const error =
        !part &&
        (await this.#pressedNowhere(view, requestInput, invocation, raised))
          ? new SemanticOperationPolicyDeniedError(operationId, view)
          : raised;
      if (!recorded && !part && this.executor) {
        const outcome =
          error instanceof SemanticOperationPolicyDeniedError
            ? 'DENIED'
            : 'FAILED';
        await this.#recordNonAccepted(
          view,
          invocation,
          operationId,
          outcome,
          stableFailureCode(error),
          outcome === 'DENIED' ? 'DENY' : policyDecision,
          policyVersion,
          linkedStepFailureDetails(error),
        );
      }
      // The host tries the whole again after a deadlock, so it needs the fault
      // as it was raised.
      throw part ? error : typedOperationFailure(error);
    }
  }

  async #recordNonAccepted(
    view: IssuedRequestRuntimeView,
    invocation: TrustedSemanticOperationInvocation,
    operationId: string,
    outcome: 'DENIED' | 'FAILED',
    failureCode: string,
    policyDecision: 'ALLOW' | 'DENY',
    policyVersion: string,
    failureDetails?: Readonly<Record<string, string>>,
  ): Promise<void> {
    const { executor } = this;
    if (!executor) return;
    await outsideAnyAct(() =>
      executor.recordNonAccepted(
        Object.freeze({
          channel: invocation.channel,
          context: trustedContextForRequestRuntimeView(view),
          ...(failureDetails ? { failureDetails } : {}),
          failureCode,
          operationId,
          outcome,
          policyDecision,
          policyVersion,
          view,
        }),
      ),
    );
  }
}

const standing = new WeakMap<
  object,
  Map<string, Promise<ReadonlySet<string>>>
>();

/** What an operation is to a part: itself, and the acts of the catalogue whose
 * button asks what it takes: who sends it without the button does the same. */
const actsOfOperation = (
  definition: RegisteredOperationDefinition,
): readonly string[] => {
  const { operationId, effect } = definition;
  return effect.kind === 'registeredCapabilityEffect'
    ? [operationId, ...actsAskingFor(effect.capability.targetId)]
    : [operationId];
};

/** ROLE-SHARED-1: the saved record, with what the person's tick shows alone. */
function answerOfTickPress(
  result: SemanticOperationResultEnvelope,
): SemanticOperationResultEnvelope {
  const { readBack } = result;
  if (!readBack) return result;
  const shown = sharedRecordFieldIds(readBack.entityId);
  const hidden = [
    ...Object.keys(readBack.values),
    ...Object.keys(readBack.displayValues ?? {}),
  ].filter((id) => !shown.has(id));
  const { relationLabels, ...cut } = recordWithoutFields(
    readBack,
    new Set(hidden),
  );
  // What it is linked to is no field the tick shows.
  void relationLabels;
  return { ...result, readBack: cut };
}

function parseSemanticOperationRequest(
  value: unknown,
): SemanticOperationRequestEnvelope {
  if (!isRecord(value)) {
    throw new MalformedSemanticOperationRequestError(
      'semantic operation request must be an object',
    );
  }
  assertExactKeys(
    value,
    [
      'confirmationGrant',
      'idempotencyKey',
      'input',
      'operationId',
      'schemaVersion',
    ],
    (message) => new MalformedSemanticOperationRequestError(message),
  );
  if (value.schemaVersion !== SEMANTIC_OPERATION_REQUEST_VERSION) {
    throw new MalformedSemanticOperationRequestError(
      'semantic operation request version is not supported',
    );
  }
  assertCanonicalId(
    value.operationId,
    'operationId',
    (message) => new MalformedSemanticOperationRequestError(message),
  );
  if (
    (value.confirmationGrant !== null &&
      typeof value.confirmationGrant !== 'string') ||
    !isUuid(value.idempotencyKey)
  ) {
    throw new MalformedSemanticOperationRequestError(
      'semantic operation mediation fields are invalid',
    );
  }
  return Object.freeze({
    confirmationGrant: value.confirmationGrant,
    idempotencyKey: value.idempotencyKey,
    input: cloneImmutableJson(
      value.input,
      '$.input',
      (message) => new MalformedSemanticOperationRequestError(message),
    ),
    operationId: value.operationId,
    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
  });
}

function assertClosedOperationArguments(
  definition: RegisteredOperationDefinition,
  value: ImmutableJsonValue,
  catalog: readonly RegisteredOperationDefinition[],
): void {
  const contract = definition.inputContract;
  if (!contract) return;
  if (!isRecord(value)) {
    throw new MalformedSemanticOperationRequestError(
      'semantic operation input must be an object',
    );
  }
  const admitted = new Set(contract.closedArgumentKeys);
  // LINK-START-1: a new record names what a person left empty on purpose. The
  // writer checks every entry.
  if (
    definition.effect.kind === 'createRecordEffect' &&
    mayBeLeftEmpty(contract).length
  )
    admitted.add(LEFT_EMPTY_INPUT);
  // CHOICE-MEMORY-1: and what its form had proposed.
  if (
    definition.effect.kind === 'createRecordEffect' &&
    mayBeProposed(contract).length
  )
    admitted.add(PROPOSED_INPUT);
  // TAKE-QUANTITY-1: a Take draft (the only operation with this binding) may
  // name what to take per line. Its executor checks every entry.
  if ('lineStock' in definition && definition.lineStock)
    admitted.add(LINE_STOCK_QUANTITIES);
  // COUNT-BOOKS-1: the figures read before a count or adjustment is posted,
  // and the costs stated for goods found. Its executor checks every entry.
  if (postsStockDifference(definition)) admitted.add(STOCK_DIFFERENCE_INPUT);
  // COUNT-ORDER-2: lines taken out of a reviewed count. Its executor refuses
  // the key for every other command.
  if (mayTakeLinesOut(definition)) admitted.add(LINES_TAKEN_OUT);
  // BOOKS-GAPS-1: the Post of a journal also turns a posted one back, on a day
  // the person read. Its executor knows those two keys and refuses any other.
  if (
    'documentPosting' in definition &&
    definition.documentPosting?.engine === JOURNAL_ENGINE
  )
    admitted.add('arguments');
  // EVERY-LINKED-1: a Bill button may be told up to which percent each line is
  // billed. Its executor refuses the key where lines are not billed in shares.
  if (
    definition.effect.kind === 'registeredCapabilityEffect' &&
    definition.effect.capability.targetId === DOCGEN_CAPABILITY
  )
    for (const key of [BILL_SHARES, 'arguments', TAKE_BACK_READ])
      admitted.add(key);
  // RETURN-PART-2: the Put back draft of a design whose return has lines of
  // its own, found by the permission it shares with that design's Take.
  if (
    definition.effect.kind === 'registeredCapabilityEffect' &&
    definition.effect.capability.targetId === LINE_STOCK_DRAFT_CAPABILITY &&
    !('lineStock' in definition && definition.lineStock) &&
    catalog.some(
      (take) =>
        'lineStock' in take &&
        take.lineStock?.return.sendAgain !== undefined &&
        take.permissionId === definition.permissionId,
    )
  )
    for (const key of LINE_STOCK_PUT_BACK_KEYS) admitted.add(key);
  // DROP-SHIP-1: the slip, or the Put back, that is one half of a delivery. The
  // executor asks where they are kept whether the other half belongs to this press.
  if (
    definition.effect.kind === 'registeredCapabilityEffect' &&
    definition.effect.capability.targetId === LINE_STOCK_DRAFT_CAPABILITY &&
    catalog.some(
      (take) =>
        'lineStock' in take &&
        take.lineStock?.host.orderedOn?.direct !== undefined &&
        take.permissionId === definition.permissionId,
    )
  )
    admitted.add(LINE_STOCK_DELIVERED_WITH);
  // COMPANY-RULES-1: what the rules read, bound by the yes to such an action.
  if (
    declaresLinkedStep(definition) &&
    ruledSteps(definition.effect.linkedSteps).length
  )
    admitted.add('ruleInputs');
  // BILLED-STANDS-1: a yes to closing work billed in part. The state writer
  // reads it only where something is not billed.
  if (definition.effect.kind === 'transitionStateEffect')
    admitted.add(BILLED_REST);
  // CREDIT-LIMIT-2: the figures the yes to let a record through was given to.
  if (letsThroughCredit(definition.effect)) admitted.add(FIGURES_SEEN);
  // OUTSIDE-1-A4: the words a person ticked on the page of the record.
  if (wordsOf(definition.effect).length) admitted.add(WORDS_READ);
  // CURRENCY-1: the rate and the worth the yes to a posting step was given to.
  if (definition.effect.kind === 'transitionStateEffect')
    admitted.add(RULE_WORTH_SEEN);
  if (Object.keys(value).some((key) => !admitted.has(key))) {
    throw new MalformedSemanticOperationRequestError(
      'semantic operation input contains a key outside its compiled contract',
    );
  }
  // LINK-SET-LATER S1 (confirm2 B3): every key of a set is required. A
  // missing `target` is refused, never read as null: only an explicit null
  // clears the link, so a door that cannot name a target cannot clear one.
  if (
    definition.effect.kind === 'setRelationEffect' &&
    (SET_RELATION_ARGUMENT_KEYS.some((key) => !Object.hasOwn(value, key)) ||
      (value.target !== null && typeof value.target !== 'string'))
  ) {
    throw new MalformedSemanticOperationRequestError(
      'a link change names its target, or null to clear it',
    );
  }
  if (
    definition.effect.kind === 'transitionStateEffect' &&
    Object.hasOwn(value, 'arguments')
  ) {
    const fields = new Set(
      definition.effect.approval?.argumentFieldIds ??
        definition.effect.argumentFieldIds,
    );
    if (
      !isRecord(value.arguments) ||
      Object.keys(value.arguments).some((key) => !fields.has(key))
    ) {
      throw new MalformedSemanticOperationRequestError(
        'semantic move arguments contain input outside the pinned transition declaration',
      );
    }
  }
}

function readPinnedOperationCatalog(
  view: IssuedRequestRuntimeView,
): readonly RegisteredOperationDefinition[] {
  const projection = view.projections.operation;
  if (
    projection.familyId !== REQUEST_RUNTIME_PROJECTION_FAMILIES.operation ||
    projection.payloadSchemaVersion !== OPERATION_CATALOG_PAYLOAD_VERSION
  ) {
    throw new MalformedPinnedOperationCatalogError(
      'pinned operation projection has an invalid family or version',
    );
  }
  return parsePinnedOperationCatalog(projection.payload);
}

/**
 * The complete operation-catalog authority shared by every consumer.
 *
 * A definition parser is not a catalog parser: the catalog root is closed and
 * operation identity is unique across the WHOLE payload, including entities a
 * particular surface will never bind. Keeping those two rules at each call
 * site let the browser accept an extra root key and a cross-entity identity
 * collision that the gateway refused. Callers may select only after this
 * function has admitted the complete payload.
 */
/** An id of something the owner built in Customize (`…:entity.custom_…`). */
function isOwnerBuiltId(id: string | null): boolean {
  return (
    (id?.split(':')[1] ?? '').split('.')[1]?.startsWith('custom_') === true
  );
}

export function parsePinnedOperationCatalog(
  payload: unknown,
): readonly RegisteredOperationDefinition[] {
  // A request view clones the release's payload deeply frozen, so the object
  // is new on every request while its content is the release's. A frozen
  // payload's parse is reused by content: one already seen maps straight to
  // its parse, any other is serialized and looked up by that exact JSON. A
  // parse is published only after the complete payload was admitted; a
  // refused one is never cached and refuses again. An unfrozen payload (a
  // hand-built fixture) is parsed every time, as before.
  if (!isRecord(payload) || !Object.isFrozen(payload))
    return parseOperationCatalogPayload(payload);
  const known = parsedCatalogsByPayload.get(payload);
  if (known) return known;
  const content = serializedPayload(payload);
  const cached =
    content === undefined ? undefined : parsedCatalogsByContent.get(content);
  if (cached) {
    parsedCatalogsByPayload.set(payload, cached);
    return cached;
  }
  const parsed = parseOperationCatalogPayload(payload);
  if (content !== undefined) {
    if (parsedCatalogsByContent.size >= PARSED_CATALOG_LIMIT)
      parsedCatalogsByContent.delete(
        parsedCatalogsByContent.keys().next().value!,
      );
    parsedCatalogsByContent.set(content, parsed);
  }
  parsedCatalogsByPayload.set(payload, parsed);
  return parsed;
}

/** How many releases' parsed catalogs are kept; the oldest goes first. */
const PARSED_CATALOG_LIMIT = 8;
const parsedCatalogsByContent = new Map<
  string,
  readonly RegisteredOperationDefinition[]
>();
const parsedCatalogsByPayload = new WeakMap<
  object,
  readonly RegisteredOperationDefinition[]
>();
function serializedPayload(payload: unknown): string | undefined {
  try {
    return JSON.stringify(payload);
  } catch {
    return undefined;
  }
}

function parseOperationCatalogPayload(
  payload: unknown,
): readonly RegisteredOperationDefinition[] {
  recordCatalogParse('operationCatalog');
  if (!isRecord(payload)) {
    throw new MalformedPinnedOperationCatalogError(
      'pinned operation catalog must be an object',
    );
  }
  assertExactKeys(
    payload,
    [
      'kind',
      'operations',
      'schemaVersion',
      ...(Object.hasOwn(payload, 'recordImportCapabilities')
        ? ['recordImportCapabilities']
        : []),
      ...(Object.hasOwn(payload, 'addressBindings') ? ['addressBindings'] : []),
      ...(Object.hasOwn(payload, 'dateTimeBindings')
        ? ['dateTimeBindings']
        : []),
      ...(Object.hasOwn(payload, 'customerLinks')
        ? ['customerLinks', 'contactTasks']
        : []),
      ...(Object.hasOwn(payload, 'documentBindings')
        ? ['documentBindings']
        : []),
      ...(Object.hasOwn(payload, 'documentTemplatePointers')
        ? ['documentTemplatePointers']
        : []),
      ...(Object.hasOwn(payload, 'documentEmails') ? ['documentEmails'] : []),
    ],
    (message) => new MalformedPinnedOperationCatalogError(message),
  );
  if (
    payload.kind !== 'operationCatalogPayload' ||
    payload.schemaVersion !== OPERATION_CATALOG_PAYLOAD_VERSION ||
    !Array.isArray(payload.operations)
  ) {
    throw new MalformedPinnedOperationCatalogError(
      'pinned operation catalog has an invalid kind, version, or shape',
    );
  }
  if (!orderActionCatalog(payload))
    throw new MalformedPinnedOperationCatalogError(
      'pinned order actions require a complete authorized set',
    );
  const operationIds = new Set<string>();
  const operations: RegisteredOperationDefinition[] = [];
  for (const operation of payload.operations) {
    assertPinnedOperationDefinition(operation);
    if (operationIds.has(operation.operationId)) {
      throw new MalformedPinnedOperationCatalogError(
        'pinned operation catalog contains a duplicate operationId',
      );
    }
    operationIds.add(operation.operationId);
    operations.push(operation);
  }
  for (const operation of [
    ...documentSendOperations(operations),
    ...billAgainOperations(operations),
    ...(payload.documentEmails === undefined
      ? []
      : documentEmailOperations(payload.documentEmails, operations)),
  ]) {
    if (operationIds.has(operation.operationId))
      throw new MalformedPinnedOperationCatalogError(
        'a released operation uses the identity of a derived one',
      );
    operationIds.add(operation.operationId);
    operations.push(operation);
  }
  return Object.freeze(operations);
}

function isRegisteredCapabilityOperation(
  definition: RegisteredOperationDefinition,
): definition is RegisteredCapabilityOperationDefinition {
  return definition.effect.kind === 'registeredCapabilityEffect';
}

function isRegisteredTransitionOperation(
  definition: RegisteredOperationDefinition,
): definition is RegisteredTransitionOperationDefinition {
  return definition.effect.kind === 'transitionStateEffect';
}

// PUBLISH-SPEED-1: a frozen catalog has one answer; every invocation used to
// rescan the whole catalog, which grows with the record types.
const parentGuardsByCatalog = new WeakMap<
  readonly RegisteredOperationDefinition[],
  readonly SemanticOperationParentGuard[]
>();

/** BILLED-STANDS-1: a design with a button that bills records: a move of one
 * may have something billed, or not billed yet, to say before the yes. */
const billsWork = (view: IssuedRequestRuntimeView): boolean =>
  (
    (
      view.projections.surface.payload as {
        readonly documentGenerations?: readonly {
          readonly target?: { readonly kind?: string };
        }[];
      } | null
    )?.documentGenerations ?? []
  ).some(({ target }) => target?.kind === 'bill');
/** CANCELLED-CHARGES-1: a move of a record type that can be cancelled, in a
 * design with price rules: it may take a cancelled one up again, and then says
 * from when that is charged. */
export const takesUpCharged = (
  view: IssuedRequestRuntimeView,
  catalog: readonly RegisteredOperationDefinition[],
  { effect }: RegisteredOperationDefinition,
): boolean =>
  effect.kind === 'transitionStateEffect' &&
  !effect.cancels &&
  ((
    view.projections.surface.payload as {
      readonly billingPlans?: readonly unknown[];
    } | null
  )?.billingPlans?.length ?? 0) > 0 &&
  catalog.some(
    ({ effect: other }) =>
      other.kind === 'transitionStateEffect' &&
      other.cancels === true &&
      other.entity.targetId === effect.entity.targetId,
  );
/** The moves a press makes on records it links to. */
const movedBesides = ({ effect }: RegisteredOperationDefinition) =>
  effect.kind === 'transitionStateEffect'
    ? (effect.linkedSteps ?? []).map(({ operationId }) => operationId)
    : [];

/** BOOKING-EDGES-1: a cancelling move or an archive of a record whose linked
 * steps may have taken another one: whatever it has, it lets go. */
export function letsGoOfOthers(
  catalog: readonly RegisteredOperationDefinition[],
  { effect, opens }: RegisteredOperationDefinition,
): boolean {
  type Move = RegisteredTransitionOperationDefinition['effect'];
  // GREEN-TAG-1: who has what the new record is about is said before the yes.
  if (opens) return true;
  if (
    effect.kind !== 'archiveRecordEffect' &&
    effect.kind !== 'transitionStateEffect'
  )
    return false;
  const type = effect.entity.targetId;
  const moves = catalog.filter(
    ({ lifecycle, effect: own }) =>
      lifecycle !== 'retired' &&
      own.kind === 'transitionStateEffect' &&
      own.entity.targetId === type,
  );
  const opened = catalog.some(
    (one) => one.lifecycle !== 'retired' && one.opens?.entityId === type,
  );
  const ends =
    effect.kind === 'archiveRecordEffect' ||
    (effect as Move).cancels === true ||
    // GREEN-TAG-1: a record a step opened also lets go when it is finished.
    (opened &&
      !moves.some(
        (one) =>
          (one.effect as Move).fromStateId === (effect as Move).toStateId,
      ));
  return (
    ends &&
    (opened ||
      moves.some((one) =>
        (one.effect as Move).linkedSteps?.some(
          (step) => step.operationKind === 'move',
        ),
      ))
  );
}

/**
 * BOOKING-EDGES-1: a move a linked step may do in place of its own, by the
 * rules by which a declared one is admitted (`linked-step-admission.ts`): a
 * person confirms it, it asks for nothing, and it does nothing else.
 * `booking-edges-order.test.ts` compares the two.
 */
export function ordinaryMove(
  operation: RegisteredOperationDefinition,
): boolean {
  const effect =
    operation.effect as RegisteredTransitionOperationDefinition['effect'];
  return (
    operation.confirmation === 'humanRequired' &&
    !effect.approval &&
    !effect.argumentFieldIds?.length &&
    !effect.linkedSteps?.length &&
    ![
      'booking',
      'changeApproval',
      'custody',
      'documentPosting',
      'opens',
      'parentStates',
      'progress',
      'stagedChangeWriter',
      'stockBinding',
    ].some((key) => key in operation) &&
    admitPredicateForExecution(operation.precondition, 'operationPrecondition')
      .outcome === 'admitted'
  );
}

/** HIRE-CORRECT-1: the ordinary edit of a record type that takes all of these
 * fields. The booking executor and the page's review ask the same. */
export function ownerDatesUpdate(
  catalog: readonly RegisteredOperationDefinition[],
  entityId: string,
  fieldIds: readonly string[],
): RegisteredOperationDefinition | undefined {
  return catalog.find(
    (operation) =>
      operation.lifecycle === 'active' &&
      operation.effect.kind === 'updateRecordEffect' &&
      operation.effect.entity.targetId === entityId &&
      fieldIds.every((fieldId) =>
        operation.inputContract?.fields.some(
          (field) => field.fieldId === fieldId,
        ),
      ),
  );
}

export function parentGuardsFromCatalog(
  operations: readonly RegisteredOperationDefinition[],
): readonly SemanticOperationParentGuard[] {
  const known = parentGuardsByCatalog.get(operations);
  if (known) return known;
  const guards = parentGuardsFromOperations(operations);
  if (Object.isFrozen(operations))
    parentGuardsByCatalog.set(operations, guards);
  return guards;
}

function parentGuardsFromOperations(
  operations: readonly RegisteredOperationDefinition[],
): readonly SemanticOperationParentGuard[] {
  return Object.freeze(
    operations.flatMap((operation) =>
      operation.lifecycle === 'active' &&
      operation.effect.kind === 'updateRecordEffect'
        ? [
            Object.freeze({
              operationId: operation.operationId,
              parentEntityId: operation.effect.entity.targetId,
              precondition: operation.precondition,
            }),
          ]
        : [],
    ),
  );
}

/**
 * A malformed catalog entry refuses the WHOLE catalog, deliberately: this is an
 * artifact-integrity fence, and an artifact with one entry the runtime cannot
 * parse is not an artifact one entry of which can be trusted. Narrowing it to
 * "skip the bad entry" would let a tampered projection serve.
 *
 * What was a defect is that it refused ANONYMOUSLY. An unrelated create
 * operation died with `object keys do not match the closed contract`, naming
 * neither the operation at fault nor its effect, which is the misnamed-cause
 * failure [ADR-0046](../../../docs/decisions/ADR-0046-rollback-activates-history-and-defects-refuse-by-name.md)
 * forbids and ADR-0050 §1 measured. Every refusal below now names its subject.
 *
 * The reachable cause is closed separately and earlier:
 * `COMPILER_TRANSITION_EFFECT_UNSUPPORTED` refuses the only known way to build
 * such a release, at compile time, before any of it is persisted.
 */
/**
 * ONE parser for every canonical reference the pinned catalog carries.
 *
 * Three arms of `assertOperationDefinition` each grew their own shallow copy of
 * this -- `assertExactKeys` plus a `targetId` check -- and all three admitted a
 * reference whose `kind` was for something else entirely: an `effect.entity`
 * declaring `fieldReference`, an `effect.transition` declaring `queryReference`,
 * either at an invented `schemaVersion`. Nothing downstream noticed, because the
 * interpreter resolves from `targetId` and never consults the other two fields.
 * A fence that reads only the field it later uses is not checking the artifact,
 * it is trusting it.
 *
 * `expectedKind` is required rather than inferred, and the node version must be
 * an admitted one AND equal to the effect that encloses it -- node-version
 * purity is a property of the artifact, so a reference disagreeing with its own
 * effect is a reference no released artifact could have carried.
 */
function assertCanonicalReference(
  value: unknown,
  expectedKind: string,
  effectSchemaVersion: string,
  path: string,
  invalid: (message: string) => Error,
): asserts value is {
  readonly kind: string;
  readonly schemaVersion: string;
  readonly targetId: string;
} {
  if (!isRecord(value)) {
    throw invalid(`${path} must be an object`);
  }
  assertExactKeys(value, ['kind', 'schemaVersion', 'targetId'], invalid);
  assertCanonicalId(value.targetId, `${path}.targetId`, invalid);
  if (value.kind !== expectedKind) {
    throw invalid(`${path}.kind must be ${expectedKind}`);
  }
  if (
    typeof value.schemaVersion !== 'string' ||
    !(SUPPORTED_LANGUAGE_VERSIONS as readonly string[]).includes(
      value.schemaVersion,
    ) ||
    value.schemaVersion !== effectSchemaVersion
  ) {
    throw invalid(`${path}.schemaVersion must match its effect`);
  }
}

/**
 * The COMPLETE pinned-operation authority, exported so every consumer validates
 * the same artifact by the same rules.
 *
 * Three shapes preceded this and each stopped one layer too low: a relation
 * ENTRY parser beside a gateway loop; then an effect-aware RELATION parser
 * beside this private definition validator. In both, the browser called the
 * narrow function and admitted catalogs this gateway refuses -- a contract with
 * `fields: null`, a missing `writableFieldIds`, an unknown top-level key, or a
 * non-string in `closedArgumentKeys`. The authority has to be the whole
 * definition, because that is the unit the artifact is malformed at.
 */
export function assertPinnedOperationDefinition(
  value: unknown,
): asserts value is RegisteredOperationDefinition {
  const subject =
    isRecord(value) && typeof value.operationId === 'string'
      ? value.operationId
      : '<unidentified operation>';
  const effectKind =
    isRecord(value) &&
    isRecord(value.effect) &&
    typeof value.effect.kind === 'string'
      ? value.effect.kind
      : '<unidentified effect>';
  const invalid = (message: string): MalformedPinnedOperationCatalogError =>
    new MalformedPinnedOperationCatalogError(
      `${message} (operation ${subject}, effect ${effectKind})`,
    );
  if (!isRecord(value)) {
    throw invalid('pinned operation definition must be an object');
  }
  const expectedKeys = [
    'confirmation',
    'effect',
    'lifecycle',
    'operationId',
    'permissionId',
    'precondition',
    'readBackQueryId',
    'tier',
  ];
  const hasInfrastructure = Object.hasOwn(value, 'infrastructure');
  const hasInputContract = Object.hasOwn(value, 'inputContract');
  const hasLabel = Object.hasOwn(value, 'label');
  const hasExcludedRoles = Object.hasOwn(value, 'excludedRoleKeys');
  assertExactKeys(
    value,
    [
      ...expectedKeys,
      ...(Object.hasOwn(value, 'importProvisional')
        ? ['importProvisional']
        : []),
      ...(hasInfrastructure ? ['infrastructure'] : []),
      ...(hasInputContract ? ['inputContract'] : []),
      ...(hasLabel ? ['label'] : []),
      ...(Object.hasOwn(value, 'progress') ? ['progress'] : []),
      ...(Object.hasOwn(value, 'booking') ? ['booking'] : []),
      ...(Object.hasOwn(value, 'openItem') ? ['openItem'] : []),
      ...(Object.hasOwn(value, 'issueConditions') ? ['issueConditions'] : []),
      ...(Object.hasOwn(value, 'lineFill') ? ['lineFill'] : []),
      ...(Object.hasOwn(value, 'parentStates') ? ['parentStates'] : []),
      ...(Object.hasOwn(value, 'custody') ? ['custody'] : []),
      ...(Object.hasOwn(value, 'stockBinding') ? ['stockBinding'] : []),
      ...(Object.hasOwn(value, 'documentPosting') ? ['documentPosting'] : []),
      ...(Object.hasOwn(value, 'lineStock') ? ['lineStock'] : []),
      ...(Object.hasOwn(value, 'orderAction') ? ['orderAction'] : []),
      ...(Object.hasOwn(value, 'structure') ? ['structure'] : []),
      ...(Object.hasOwn(value, 'timeClock') ? ['timeClock'] : []),
      ...(Object.hasOwn(value, 'workLog') ? ['workLog'] : []),
      ...(Object.hasOwn(value, 'stockCost') ? ['stockCost'] : []),
      ...(Object.hasOwn(value, 'gatheredCost') ? ['gatheredCost'] : []),
      ...(Object.hasOwn(value, 'opens') ? ['opens'] : []),
      ...(Object.hasOwn(value, 'alone') ? ['alone'] : []),
      ...(Object.hasOwn(value, 'changeApproval') ? ['changeApproval'] : []),
      ...(hasExcludedRoles ? ['excludedRoleKeys'] : []),
      ...(Object.hasOwn(value, 'ownRoleKeys') ? ['ownRoleKeys'] : []),
    ],
    invalid,
  );
  // PAY-FILE-1: what is looked at before a document is issued rides on the act
  // that issues it; a malformed one refuses the catalog.
  if (Object.hasOwn(value, 'issueConditions')) {
    const issued = OpenItemOperationBinding.safeParse(value.openItem).data;
    const asked = CompiledIssueConditions.safeParse(value.issueConditions).data;
    if (
      !issued ||
      !isOpenItemIssue(issued) ||
      asked?.entityId !== issued.item.entityId
    )
      throw invalid('what an Issue looks at first is malformed');
  }
  // X30-APPROVAL-BLOCK (X6): a change approval is closed and fully typed and
  // rides only an update; a malformed one refuses the catalog rather than
  // letting the change through unguarded.
  if (Object.hasOwn(value, 'changeApproval')) {
    const approval = value.changeApproval;
    if (
      !isRecord(approval) ||
      !isRecord(value.effect) ||
      value.effect.kind !== 'updateRecordEffect'
    )
      throw invalid('a change approval rides an update operation');
    assertExactKeys(
      approval,
      [
        ...(Object.hasOwn(approval, 'approver') ? ['approver'] : []),
        'deciderPermissionId',
        'deciderResourceId',
        'header',
        'requesterMayDecide',
        'stateIds',
        ...(Object.hasOwn(approval, 'writer') ? ['writer'] : []),
      ],
      invalid,
    );
    if (Object.hasOwn(approval, 'approver'))
      assertCompiledApprover(approval.approver, invalid);
    if (Object.hasOwn(approval, 'writer')) {
      const writer = approval.writer;
      if (!isRecord(writer)) throw invalid('a staged change names its writer');
      assertExactKeys(writer, ['operationId', 'fieldIds'], invalid);
      assertCanonicalId(
        writer.operationId,
        'changeApproval.writer.operationId',
        invalid,
      );
      if (
        !Array.isArray(writer.fieldIds) ||
        !writer.fieldIds.length ||
        new Set(writer.fieldIds).size !== writer.fieldIds.length
      )
        throw invalid('a staged change writer declares its exact fields');
      for (const field of writer.fieldIds)
        assertCanonicalId(field, 'changeApproval.writer.fieldIds', invalid);
    }
    assertCanonicalId(
      approval.deciderPermissionId,
      'changeApproval.deciderPermissionId',
      invalid,
    );
    assertCanonicalId(
      approval.deciderResourceId,
      'changeApproval.deciderResourceId',
      invalid,
    );
    if (typeof approval.requesterMayDecide !== 'boolean')
      throw invalid('a change approval states whether the requester decides');
    const header = approval.header;
    if (!isRecord(header)) throw invalid('a change approval names its header');
    assertExactKeys(
      header,
      ['entityId', 'relationId', 'stateFieldId'],
      invalid,
    );
    assertCanonicalId(
      header.entityId,
      'changeApproval.header.entityId',
      invalid,
    );
    assertCanonicalId(
      header.stateFieldId,
      'changeApproval.header.stateFieldId',
      invalid,
    );
    if (header.relationId !== null)
      assertCanonicalId(
        header.relationId,
        'changeApproval.header.relationId',
        invalid,
      );
    if (
      !Array.isArray(approval.stateIds) ||
      approval.stateIds.length === 0 ||
      approval.stateIds.length > 32
    )
      throw invalid('a change approval names the header states it applies in');
    for (const stateId of approval.stateIds)
      assertCanonicalId(stateId, 'changeApproval.stateIds', invalid);
  }
  if (
    hasLabel &&
    (typeof value.label !== 'string' ||
      value.label.trim().length === 0 ||
      value.label.length > 240)
  )
    throw invalid('pinned operation label must be a bounded non-blank string');
  const badRoles = (keys: unknown) =>
    !Array.isArray(keys) ||
    keys.length === 0 ||
    keys.length > 128 ||
    new Set(keys).size !== keys.length ||
    keys.some(
      (key) =>
        typeof key !== 'string' ||
        key.length === 0 ||
        key.length > 128 ||
        key.trim().length === 0,
    );
  if (
    (hasExcludedRoles && badRoles(value.excludedRoleKeys)) ||
    (Object.hasOwn(value, 'ownRoleKeys') && badRoles(value.ownRoleKeys))
  )
    throw invalid(
      'pinned operation role restrictions must be distinct role keys',
    );
  const stockProblem = stockAccountingProblem({
    ...value,
    operationId: subject,
    effect: value.effect,
  });
  if (stockProblem) throw invalid(stockProblem);
  assertCanonicalId(value.operationId, 'operationId', invalid);
  assertCanonicalId(value.permissionId, 'permissionId', invalid);
  assertCanonicalId(value.readBackQueryId, 'readBackQueryId', invalid);
  if (
    (value.confirmation !== 'none' && value.confirmation !== 'humanRequired') ||
    (value.lifecycle !== 'active' && value.lifecycle !== 'retired') ||
    (value.tier !== 'o0' && value.tier !== 'o1') ||
    !isRecord(value.effect) ||
    !isRecord(value.precondition)
  ) {
    throw invalid('pinned operation definition has an invalid shape');
  }
  if (
    Object.hasOwn(value, 'booking') ||
    (isRecord(value.effect.capability) &&
      value.effect.capability.targetId === BOOKING_CAPABILITY)
  ) {
    const binding = BookingOperationBinding.safeParse(value.booking);
    if (
      !binding.success ||
      value.effect.kind !== 'registeredCapabilityEffect' ||
      !isRecord(value.effect.capability) ||
      value.effect.capability.targetId !== BOOKING_CAPABILITY ||
      ((binding.data.operation !== 'hold' ||
        binding.data.bindingVersion === 'booking.exactSet/v1') &&
        value.confirmation !== 'humanRequired')
    )
      throw invalid(
        'booking operation requires a released binding and the declared approval',
      );
  }
  if (Object.hasOwn(value, 'progress')) {
    const parsed = ProgressOperation.safeParse(value.progress);
    if (
      !parsed.success ||
      (parsed.data.action === 'floor'
        ? !['updateRecordEffect', 'archiveRecordEffect'].includes(
            String(value.effect.kind),
          )
        : value.effect.kind !== 'transitionStateEffect')
    )
      throw invalid('Progress requires its declared write operation.');
  }
  // OPEN-ITEM-1: an open-item operation carries exactly its binding, and a
  // binding rides only the person-confirmed core operation it was compiled for.
  const openItemCapability =
    isRecord(value.effect.capability) &&
    typeof value.effect.capability.targetId === 'string' &&
    OPEN_ITEM_CAPABILITIES.includes(value.effect.capability.targetId);
  if (Object.hasOwn(value, 'openItem') || openItemCapability) {
    const binding = OpenItemOperationBinding.safeParse(value.openItem);
    if (
      !binding.success ||
      value.effect.kind !== 'registeredCapabilityEffect' ||
      !isRecord(value.effect.capability) ||
      value.effect.capability.targetId !==
        OPEN_ITEM_BINDING_CAPABILITY[binding.data.bindingVersion] ||
      value.confirmation !== 'humanRequired'
    )
      throw invalid(
        'open-item operation requires its released binding and the declared approval',
      );
  }
  const custodyCapability =
    value.effect.kind === 'registeredCapabilityEffect' &&
    isRecord(value.effect.capability) &&
    value.effect.capability.targetId === CUSTODY_CAPABILITY;
  if (Object.hasOwn(value, 'custody') || custodyCapability) {
    if (
      !custodyCapability ||
      value.tier !== 'o1' ||
      value.confirmation !== 'humanRequired' ||
      !CustodyBinding.safeParse(value.custody).success
    )
      throw invalid(
        'A custody operation requires its released binding and human confirmation.',
      );
  }
  // GREEN-TAG-1: a malformed declaration refuses the catalog rather than
  // making the step and opening nothing.
  if (
    Object.hasOwn(value, 'opens') &&
    (value.confirmation !== 'humanRequired' ||
      !OpenedRecordDefinition.safeParse(value.opens).success)
  )
    throw invalid('an opened record is malformed');
  // DOOR-2: it rides only a plain act, or an app would do more than it says.
  if (Object.hasOwn(value, 'alone')) {
    const alone = AloneActSchema.safeParse(value.alone);
    if (
      !alone.success ||
      alone.data.operationId !== value.operationId ||
      value.tier !== 'o0' ||
      value.confirmation !== 'none' ||
      value.effect.kind !==
        (alone.data.makes ? 'createRecordEffect' : 'updateRecordEffect')
    )
      throw invalid('what an app may do alone is malformed');
  }
  if (Object.hasOwn(value, 'documentPosting')) {
    // DOCUMENT-POSTING: a block rides only its engine's confirmation-class
    // capability operation.
    const binding = DocumentPostingBinding.safeParse(value.documentPosting);
    if (
      !binding.success ||
      value.effect.kind !== 'registeredCapabilityEffect' ||
      !isRecord(value.effect.capability) ||
      value.effect.capability.targetId !== binding.data.engine ||
      !DOCUMENT_POSTING_ENGINES.some(
        (e) =>
          e.capabilityId === binding.data.engine &&
          e.bindingVersion === binding.data.bindingVersion,
      ) ||
      value.confirmation !== 'humanRequired' ||
      value.tier !== 'o1'
    )
      throw invalid(
        'document-posting operation requires its engine capability and the declared approval',
      );
  }
  if (Object.hasOwn(value, 'lineStock')) {
    // PARTS-FROM-STOCK: the binding rides only a Take draft operation; a
    // malformed one refuses the catalog rather than skipping its checks.
    if (
      !LineStockBinding.safeParse(value.lineStock).success ||
      value.effect.kind !== 'registeredCapabilityEffect' ||
      !isRecord(value.effect.capability) ||
      value.effect.capability.targetId !== LINE_STOCK_DRAFT_CAPABILITY ||
      value.tier !== 'o1'
    )
      throw invalid('a line-stock binding rides a Take draft operation');
  }
  if (Object.hasOwn(value, 'structure')) {
    // BOM-3a: the binding rides only the create of its lines; a malformed
    // one refuses the catalog rather than skipping the acyclic check.
    const parsed = StructureBinding.safeParse(value.structure);
    if (
      !parsed.success ||
      value.effect.kind !== 'createRecordEffect' ||
      !isRecord(value.effect.entity) ||
      value.effect.entity.targetId !== parsed.data.lineEntity
    )
      throw invalid('a structure binding rides its lines create operation');
  }
  if (
    Object.hasOwn(value, 'timeClock') ||
    (isRecord(value.effect.capability) &&
      value.effect.capability.targetId === TIME_CAPABILITY)
  ) {
    // TIME-CLOCK: the binding rides only a one-tap time capability operation,
    // and every time operation carries one; a malformed one refuses the
    // catalog rather than skipping its rules.
    if (
      !TimeClockOperationBinding.safeParse(value.timeClock).success ||
      value.effect.kind !== 'registeredCapabilityEffect' ||
      !isRecord(value.effect.capability) ||
      value.effect.capability.targetId !== TIME_CAPABILITY ||
      value.tier !== 'o1' ||
      value.confirmation !== 'none'
    )
      throw invalid('a time-clock binding rides a time capability operation');
  }
  if (Object.hasOwn(value, 'stockCost')) {
    // FREIGHT-COST-1: only on its own act's capability, confirmed by a person.
    const parsed = StockCostBinding.safeParse(value.stockCost);
    if (
      !parsed.success ||
      value.effect.kind !== 'registeredCapabilityEffect' ||
      !isRecord(value.effect.capability) ||
      value.effect.capability.targetId !==
        STOCK_COST_CAPABILITIES[parsed.data.act] ||
      value.tier !== 'o1' ||
      value.confirmation !== 'humanRequired'
    )
      throw invalid('a stock-cost binding rides its confirmed operation');
  }
  if (Object.hasOwn(value, 'gatheredCost')) {
    // MADE-COST-1: only on its own act's capability, confirmed by a person.
    const parsed = GatheredCostBinding.safeParse(value.gatheredCost);
    if (
      !parsed.success ||
      value.effect.kind !== 'registeredCapabilityEffect' ||
      !isRecord(value.effect.capability) ||
      value.effect.capability.targetId !==
        GATHERED_COST_CAPABILITIES[parsed.data.act] ||
      value.tier !== 'o1' ||
      value.confirmation !== 'humanRequired'
    )
      throw invalid('a gathered-cost binding rides its confirmed operation');
  }
  if (
    Object.hasOwn(value, 'workLog') ||
    (isRecord(value.effect.capability) &&
      value.effect.capability.targetId === WORK_LOG_CAPABILITY)
  ) {
    // WORK-LOG: the binding (with its rules) rides only a one-tap work-log
    // capability operation, and every such operation carries one; a malformed
    // one refuses the catalog rather than skipping its rules.
    if (
      !WorkLogOperationBinding.safeParse(value.workLog).success ||
      value.effect.kind !== 'registeredCapabilityEffect' ||
      !isRecord(value.effect.capability) ||
      value.effect.capability.targetId !== WORK_LOG_CAPABILITY ||
      value.tier !== 'o1' ||
      value.confirmation !== 'none'
    )
      throw invalid('a work-log binding rides a work-log capability operation');
  }
  if (
    Object.hasOwn(value, 'lineFill') ||
    (isRecord(value.effect.capability) &&
      value.effect.capability.targetId === LINE_FILL_CAPABILITY)
  ) {
    const parsed = LineFillBinding.safeParse(value.lineFill);
    if (
      !parsed.success ||
      parsed.data.id !== value.operationId ||
      value.tier !== 'o1' ||
      value.confirmation !== 'humanRequired' ||
      value.effect.kind !== 'registeredCapabilityEffect' ||
      !isRecord(value.effect.capability) ||
      value.effect.capability.targetId !== LINE_FILL_CAPABILITY
    )
      throw invalid(
        'line fill requires its released human-confirmed operation',
      );
  }
  if (value.effect.kind === 'registeredCapabilityEffect') {
    assertExactKeys(
      value.effect,
      [
        ...(Object.hasOwn(value.effect, 'approval') ||
        Object.hasOwn(value.effect, 'approvedMove')
          ? ['approval', 'approvedMove']
          : []),
        'capability',
        ...(Object.hasOwn(value.effect, 'gatedWrites') ? ['gatedWrites'] : []),
        'kind',
        ...(Object.hasOwn(value.effect, 'moves') ? ['moves'] : []),
        'schemaVersion',
      ],
      invalid,
    );
    // BILL-CONTROL-1: only Issue of the books' own document waits, and the
    // move it waits for is that document's, from its draft.
    if (Object.hasOwn(value.effect, 'approval')) {
      assertCompiledApproval(value.effect.approval, invalid);
      const move = value.effect.approvedMove;
      const issued = OpenItemOperationBinding.safeParse(value.openItem).data;
      const item =
        issued && isOpenItemTargetIssue(issued)
          ? issued.issue.item
          : issued && isOpenItemIssue(issued)
            ? issued.item
            : undefined;
      if (!isRecord(move)) throw invalid('an approved act names its move');
      assertExactKeys(
        move,
        ['entityId', 'fromStateId', 'stateFieldId', 'transitionId'],
        invalid,
      );
      assertCanonicalId(
        move.transitionId,
        'approvedMove.transitionId',
        invalid,
      );
      if (
        !item ||
        move.entityId !== item.entityId ||
        move.stateFieldId !== item.stateFieldId ||
        move.fromStateId !== item.states.draft
      )
        throw invalid('an approved act is Issue of its own document');
    }
    // X30 (X15, X18): declared moves and gated writes are closed and fully
    // typed; a malformed one refuses the catalog rather than letting the
    // capability move or write undeclared.
    if (Object.hasOwn(value.effect, 'moves')) {
      const moves = value.effect.moves;
      if (!Array.isArray(moves) || moves.length === 0 || moves.length > 32)
        throw invalid('a capability declares the moves it performs');
      for (const move of moves) {
        if (!isRecord(move)) throw invalid('a capability move is an edge');
        assertExactKeys(
          move,
          [
            'entityId',
            'fromStateId',
            'stateFieldId',
            'toStateId',
            'transitionId',
          ],
          invalid,
        );
        for (const key of [
          'entityId',
          'fromStateId',
          'stateFieldId',
          'toStateId',
          'transitionId',
        ] as const)
          assertCanonicalId(move[key], `effect.moves.${key}`, invalid);
      }
    }
    if (Object.hasOwn(value.effect, 'gatedWrites')) {
      const writes = value.effect.gatedWrites;
      if (!Array.isArray(writes) || writes.length === 0 || writes.length > 32)
        throw invalid('a capability declares the gated fields it writes');
      for (const write of writes) {
        if (!isRecord(write)) throw invalid('a gated write names its field');
        assertExactKeys(write, ['bound', 'entityId', 'fieldId'], invalid);
        assertCanonicalId(
          write.entityId,
          'effect.gatedWrites.entityId',
          invalid,
        );
        assertCanonicalId(write.fieldId, 'effect.gatedWrites.fieldId', invalid);
        if (write.bound !== 'lowerToFact' && write.bound !== 'approvedValue')
          throw invalid('a gated write declares a known bound');
      }
    }
    if (
      value.tier !== 'o1' ||
      !isRecord(value.effect.capability) ||
      typeof value.effect.schemaVersion !== 'string'
    ) {
      throw invalid('pinned capability operation effect is unsupported');
    }
    assertCanonicalReference(
      value.effect.capability,
      'capabilityReference',
      value.effect.schemaVersion,
      'effect.capability',
      invalid,
    );
  } else if (value.effect.kind === 'transitionStateEffect') {
    // The transition arm keeps the O0 fence the record arm below states: an
    // entity-less effect is still refused, and the entity reference is still
    // required in full. What it additionally admits is a SERVER-SELECTED
    // target -- `toStateId` is declared, never an argument -- over the same
    // closed ['expectedRevision','recordId'] contract the release already
    // carried for this effect kind before anything executed it.
    assertExactKeys(
      value.effect,
      [
        ...(Object.hasOwn(value.effect, 'approval') ? ['approval'] : []),
        ...(Object.hasOwn(value.effect, 'argumentFieldIds')
          ? ['argumentFieldIds']
          : []),
        ...(Object.hasOwn(value.effect, 'cancels') ? ['cancels'] : []),
        ...(Object.hasOwn(value.effect, 'conditions') ? ['conditions'] : []),
        ...(Object.hasOwn(value.effect, 'guardsAsked') ? ['guardsAsked'] : []),
        'entity',
        'fromStateId',
        'kind',
        ...(Object.hasOwn(value.effect, 'linkedSteps') ? ['linkedSteps'] : []),
        'schemaVersion',
        'stateFieldId',
        'toStateId',
        'transition',
      ],
      invalid,
    );
    // CANCEL-EFFECTS-1: present only as the literal true.
    if (
      Object.hasOwn(value.effect, 'cancels') &&
      (value.effect as { cancels?: unknown }).cancels !== true
    )
      throw invalid('a cancelling move is malformed');
    // BOOKING-EDGES-1: a malformed condition refuses the catalog rather than
    // running the move without looking.
    if (
      Object.hasOwn(value.effect, 'conditions') &&
      !CompiledMoveConditions.safeParse(value.effect.conditions).success
    )
      throw invalid('a move condition is malformed');
    // OUTSIDE-1-A1: a malformed one refuses the catalogue as well.
    if (
      Object.hasOwn(value.effect, 'guardsAsked') &&
      !CompiledGuardAsked.safeParse(value.effect.guardsAsked).success
    )
      throw invalid('of which records an action asks something is malformed');
    // LINKED-STEP S1: a declared step is closed and fully typed. ONE-DOOR-1:
    // on a move that needs an approval it is part of what is approved; with
    // values to enter as well it is still refused, as at compile.
    if (
      Object.hasOwn(value.effect, 'linkedSteps') &&
      (!CompiledLinkedSteps.safeParse(value.effect.linkedSteps).success ||
        (isRecord(value.effect.approval) &&
          Object.hasOwn(value.effect.approval, 'argumentFieldIds')))
    )
      throw invalid('a linked step is malformed');
    // X30-APPROVAL-BLOCK: a declared approval is closed and fully typed; a
    // malformed one refuses the catalog rather than running the move unguarded.
    const moveApproval = value.effect.approval;
    if (Object.hasOwn(value.effect, 'argumentFieldIds') && moveApproval)
      throw invalid(
        'an approved move binds its argument fields in the approval',
      );
    const argumentOwner = isRecord(moveApproval) ? moveApproval : value.effect;
    if (Object.hasOwn(argumentOwner, 'argumentFieldIds')) {
      const ids = argumentOwner.argumentFieldIds;
      if (
        !Array.isArray(ids) ||
        !ids.length ||
        ids.length > 32 ||
        new Set(ids).size !== ids.length ||
        ids.includes(value.effect.stateFieldId)
      )
        throw invalid('move argument fields must be distinct header fields');
      for (const id of ids)
        assertCanonicalId(id, 'move argument fieldId', invalid);
    }
    if (Object.hasOwn(value.effect, 'approval'))
      assertCompiledApproval(value.effect.approval, invalid);
    // Every nested reference is checked to the same depth the record arm
    // below checks its entity. Leaving `schemaVersion` untyped and the two
    // references unshaped admitted `{ ...valid, schemaVersion: 7,
    // transition: null }`: the flattened ids still parsed, so it EXECUTED --
    // a malformed artifact reaching the writer because the fence read only
    // the fields it happened to use.
    if (
      value.tier !== 'o0' ||
      typeof value.effect.schemaVersion !== 'string' ||
      !isRecord(value.effect.entity) ||
      !isRecord(value.effect.transition)
    ) {
      throw invalid('pinned transition operation effect is unsupported');
    }
    assertCanonicalReference(
      value.effect.entity,
      'entityReference',
      value.effect.schemaVersion,
      'effect.entity',
      invalid,
    );
    assertCanonicalReference(
      value.effect.transition,
      'transitionReference',
      value.effect.schemaVersion,
      'effect.transition',
      invalid,
    );
    assertCanonicalId(
      value.effect.stateFieldId,
      'effect.stateFieldId',
      invalid,
    );
    assertCanonicalId(value.effect.fromStateId, 'effect.fromStateId', invalid);
    assertCanonicalId(value.effect.toStateId, 'effect.toStateId', invalid);
    if (Object.hasOwn(value, 'parentStates')) {
      const guard = value.parentStates;
      if (!isRecord(guard))
        throw invalid('a line transition names its header states');
      assertExactKeys(
        guard,
        ['relationId', 'stateFieldId', 'stateIds'],
        invalid,
      );
      assertCanonicalId(guard.relationId, 'parentStates.relationId', invalid);
      assertCanonicalId(
        guard.stateFieldId,
        'parentStates.stateFieldId',
        invalid,
      );
      if (
        !Array.isArray(guard.stateIds) ||
        guard.stateIds.length > 12 ||
        new Set(guard.stateIds).size !== guard.stateIds.length
      )
        throw invalid('a line transition names at most twelve header states');
      for (const stateId of guard.stateIds)
        assertCanonicalId(stateId, 'parentStates.stateIds', invalid);
    }
  } else if (Object.hasOwn(value, 'parentStates')) {
    throw invalid('only a transition names header states');
  } else if (value.effect.kind === 'setRelationEffect') {
    // LINK-SET-LATER S1 (ADR-0052 §4, amended 2026-12-06): one optional link,
    // three inputs, and a person always confirms. A catalog that lowers the
    // confirmation, or widens the input, is refused whole.
    const { later, asks } = value.effect;
    assertExactKeys(
      value.effect,
      [
        ...(later === undefined ? [] : ['asks', 'later']),
        'entity',
        'kind',
        'relationId',
        'schemaVersion',
      ],
      invalid,
    );
    if (
      later !== undefined &&
      (later !== true ||
        !Array.isArray(asks) ||
        asks.some((one) => !(LINK_RESTS as readonly unknown[]).includes(one)))
    )
      throw invalid('a link that changes later names what is asked first');
    if (
      value.tier !== 'o0' ||
      !isRecord(value.effect.entity) ||
      typeof value.effect.schemaVersion !== 'string'
    )
      throw invalid('pinned set-relation operation effect is unsupported');
    if (value.confirmation !== 'humanRequired')
      throw invalid('a set-relation operation is always confirmed by a person');
    assertCanonicalReference(
      value.effect.entity,
      'entityReference',
      value.effect.schemaVersion,
      'effect.entity',
      invalid,
    );
    assertCanonicalId(value.effect.relationId, 'effect.relationId', invalid);
    const contract = value.inputContract;
    if (
      !isRecord(contract) ||
      JSON.stringify(contract.closedArgumentKeys) !==
        JSON.stringify(SET_RELATION_ARGUMENT_KEYS) ||
      !Array.isArray(contract.fields) ||
      contract.fields.length !== 0 ||
      !Array.isArray(contract.writableFieldIds) ||
      contract.writableFieldIds.length !== 0
    )
      throw invalid('a set-relation operation takes exactly its three inputs');
  } else {
    // Load-bearing O0 fence: capability admission must never make an entity-
    // less record effect valid. The complete entity reference remains required
    // inside this record-only arm.
    // JOB-RIGHT-1: an Archive may carry what its record type keeps.
    const keeps =
      value.effect.kind === 'archiveRecordEffect' &&
      Object.hasOwn(value.effect, 'keeps');
    assertExactKeys(
      value.effect,
      ['entity', 'kind', ...(keeps ? ['keeps'] : []), 'schemaVersion'],
      invalid,
    );
    if (keeps && !CompiledKeptRecords.safeParse(value.effect.keeps).success)
      throw invalid('what a record type keeps is unsupported');
    if (
      value.tier !== 'o0' ||
      !isRecord(value.effect.entity) ||
      ![
        'archiveRecordEffect',
        'createRecordEffect',
        'restoreRecordEffect',
        'updateRecordEffect',
      ].includes(String(value.effect.kind)) ||
      typeof value.effect.schemaVersion !== 'string'
    ) {
      throw invalid('pinned record operation effect is unsupported');
    }
    assertCanonicalReference(
      value.effect.entity,
      'entityReference',
      value.effect.schemaVersion,
      'effect.entity',
      invalid,
    );
  }
  if (hasInfrastructure) {
    if (!isRecord(value.infrastructure)) {
      throw invalid('pinned operation infrastructure must be an object');
    }
    assertExactKeys(
      value.infrastructure,
      ['archiveRepresentation', 'optimisticRevision', 'recordIdentity'],
      invalid,
    );
    if (
      value.infrastructure.archiveRepresentation !== 'nullableArchivedAt' ||
      value.infrastructure.optimisticRevision !== 'compareAndIncrement' ||
      value.infrastructure.recordIdentity !== 'canonicalUuid'
    ) {
      throw invalid('pinned operation infrastructure is unsupported');
    }
  }
  if (hasInputContract) {
    assertOperationInputContract(value.inputContract, value.effect.kind);
    if (value.effect.kind === 'transitionStateEffect') {
      const approval = value.effect.approval;
      const ids = (
        isRecord(approval)
          ? approval.argumentFieldIds
          : value.effect.argumentFieldIds
      ) as string[] | undefined;
      const input = value.inputContract as RegisteredOperationInputContract;
      const same = (a: readonly string[], b: readonly string[]) =>
        JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
      if (
        !same(
          input.fields.map((field) => field.fieldId),
          ids ?? [],
        ) ||
        !same(input.writableFieldIds, ids ?? []) ||
        !same(input.closedArgumentKeys, [
          ...(ids ? ['arguments'] : []),
          'expectedRevision',
          ...(Object.hasOwn(value.effect, 'linkedSteps')
            ? ['linkedSteps']
            : []),
          'recordId',
        ])
      )
        throw invalid('move input differs from its declared argument fields');
    }
    // One effect-aware authority. Every relation and closed-key rule lives in
    // it, so this gateway and the browser cannot admit different artifacts.
    parsePinnedOperationInputContract(
      value.inputContract,
      value.effect.kind as PinnedOperationEffectKind,
      invalid,
    );
  }
  if (Object.hasOwn(value, 'importProvisional')) {
    const input = value.inputContract;
    if (!input || effectKind !== 'createRecordEffect')
      throw invalid(
        'Only a released scalar Create may declare provisional import results',
      );
    assertOperationInputContract(input, effectKind);
    if (
      JSON.stringify(value.importProvisional) !==
      JSON.stringify(scalarCreateProvisional(input.assignedFields))
    )
      throw invalid(
        'Provisional import fields disagree with the writer contract',
      );
  }
}

export interface PinnedRelationInput {
  readonly archiveBehavior: 'restrict' | 'retainReference';
  readonly relationId: string;
  readonly required: boolean;
  readonly targetEntityId: string | null;
}

/**
 * The ONE authority on what a pinned relation input may say, and the ONLY place
 * relation inputs are validated anywhere in the platform.
 *
 * This gateway and the browser's surface contract both consume relation inputs.
 * A prior attempt exported a parser that validated a strict SUBSET of what this
 * gateway checked and left the gateway's own loop in place; the browser then
 * accepted five single-property forgeries the gateway refused, and deleting the
 * shared call removed no gateway check at all. So this function is deliberately
 * COMPLETE and the gateway keeps no second loop: delete the call below and the
 * gateway stops validating relation inputs entirely, which is what makes the
 * shared authority load-bearing rather than decorative.
 *
 * `targetEntityId` is carried on EVERY relation input iff the contract is v3 or
 * v4. A non-empty relation list does NOT imply v3/v4 — a generation-1 artifact
 * may legitimately declare relations without targets, and refusing those would
 * break every historical contract.
 */
/** The effect kinds a pinned operation may declare. */
export type PinnedOperationEffectKind =
  | 'archiveRecordEffect'
  | 'createRecordEffect'
  | 'registeredCapabilityEffect'
  | 'restoreRecordEffect'
  | 'setRelationEffect'
  | 'transitionStateEffect'
  | 'updateRecordEffect';

/**
 * The ONE authority on a pinned operation's relation contract, and the only
 * function any consumer should call.
 *
 * It is EFFECT-AWARE on purpose. An earlier shape exported only the relation
 * ENTRY parser and left the effect rules -- relations are create-only, v3/v4 are
 * create-only, the `relations` closed key agrees with the effect -- inside the
 * gateway's own definition assertion. The browser called the entry parser alone,
 * so an update contract declaring relations, or a create contract omitting the
 * `relations` key, was accepted at the surface boundary and refused at the
 * execution boundary. One artifact, two interpretations: exactly the split a
 * shared authority exists to prevent.
 *
 * Callers pass the effect kind because the contract's legality is not a property
 * of the contract alone.
 */
export function parsePinnedOperationInputContract(
  inputContract: unknown,
  effectKind: PinnedOperationEffectKind,
  fail: (message: string) => Error,
): readonly PinnedRelationInput[] {
  const relationInputs = parseRelationInputEntries(inputContract, fail);
  const contract = inputContract as Record<string, unknown>;
  const version = contract.schemaVersion;
  const createEffect = effectKind === 'createRecordEffect';

  // ADR-0052 s4: relations are create-only, and the provider ENFORCES that by
  // hardcoding `relations: {}` on every non-create branch. Without this, a
  // contract declaring a REQUIRED relation on an update effect is admitted --
  // and the provider then validates its hardcoded empty relations against that
  // declaration, leaving no representable input able to satisfy any update of
  // the entity. An optional one is admitted and silently ignored. Both are
  // ADR-0041's accepted-and-ignored state.
  if (relationInputs.length > 0 && !createEffect) {
    throw fail('pinned relation inputs are admitted only on create effects');
  }
  if (
    (version === 'northstar.module-input-contract/v3' ||
      version === 'northstar.module-input-contract/v4') &&
    !createEffect
  ) {
    throw fail('pinned relation targets are admitted only on create effects');
  }
  if (
    (version === 'northstar.module-input-contract/v2' ||
      version === 'northstar.module-input-contract/v4') &&
    !createEffect
  ) {
    throw fail(
      'pinned operation system input is admitted only on create effects',
    );
  }
  // The `relations` member is bound to the effect in both directions: a
  // contract cannot accept a `relations` argument it never declares, nor
  // declare relations it gives the caller no key to supply.
  //
  // The COMPLETE argument set is NOT bound here, and that is a deliberate stop
  // rather than an oversight. Review asked for it, and it is a real defect: a
  // create whose keys additionally name a mutation argument it never reads is
  // admitted, and the writer then accepts that argument and ignores it, which
  // is ADR-0041's accepted-and-ignored state. But the vocabulary naming those
  // keys cannot live in this file. `owned gateway sources expose one authority
  // each` fences this gateway from exactly that vocabulary, and
  // `workspaceDependencyAllowed` forbids a runtime package importing the layer
  // that emits the sets. Enforcing it needs a home this layer is
  // architecturally denied, so it is ROUTED rather than smuggled in --
  // see `relation-argument-set-unbound` in current-plan.md.
  const closedArgumentKeys = contract.closedArgumentKeys;
  if (
    !Array.isArray(closedArgumentKeys) ||
    !closedArgumentKeys.every((key) => typeof key === 'string')
  ) {
    throw fail('pinned operation input contract has an invalid shape');
  }
  if (closedArgumentKeys.includes('relations') !== createEffect) {
    throw fail('pinned relation argument key and operation effect disagree');
  }
  return relationInputs;
}

function parseRelationInputEntries(
  inputContract: unknown,
  fail: (message: string) => Error,
): readonly PinnedRelationInput[] {
  if (!isRecord(inputContract)) {
    throw fail('pinned operation input contract must be an object');
  }
  const schemaVersion = inputContract.schemaVersion;
  const carriesTargets =
    schemaVersion === 'northstar.module-input-contract/v3' ||
    schemaVersion === 'northstar.module-input-contract/v4';
  if (
    schemaVersion !== 'northstar.module-input-contract/v1' &&
    schemaVersion !== 'northstar.module-input-contract/v2' &&
    !carriesTargets
  ) {
    throw fail('pinned operation input contract declares an unknown version');
  }
  const relationInputs = inputContract.relationInputs;
  if (!Array.isArray(relationInputs)) {
    throw fail('pinned operation input contract has an invalid shape');
  }
  // A version claiming to carry relation targets must have a relation to carry
  // them on, so v3/v4 cannot be minted vacuously.
  if (carriesTargets && relationInputs.length === 0) {
    throw fail(
      'pinned operation input contract declares relation targets without a relation',
    );
  }
  const seenRelationIds = new Set<string>();
  return Object.freeze(
    relationInputs.map((relation) => {
      if (!isRecord(relation)) {
        throw fail('pinned relation input contract must be an object');
      }
      assertExactKeys(
        relation,
        carriesTargets
          ? ['archiveBehavior', 'relationId', 'required', 'targetEntityId']
          : ['archiveBehavior', 'relationId', 'required'],
        fail,
      );
      assertCanonicalId(
        relation.relationId,
        'inputContract.relationInputs.relationId',
        fail,
      );
      if (carriesTargets) {
        assertCanonicalId(
          relation.targetEntityId,
          'inputContract.relationInputs.targetEntityId',
          fail,
        );
      }
      if (
        (relation.archiveBehavior !== 'restrict' &&
          relation.archiveBehavior !== 'retainReference') ||
        typeof relation.required !== 'boolean'
      ) {
        throw fail('pinned relation input contract has an invalid shape');
      }
      // A relation identity is a KEY everywhere downstream: the web wire builds
      // `relations` as a record keyed by relation id, and the provider builds a
      // Map keyed by the same id. Two entries sharing an identity are therefore
      // unrepresentable -- one submitted value cannot independently satisfy two
      // declarations, and a picker cannot tell which target the identity names.
      // A well-formed release will not produce this, but these readers exist to
      // validate forged artifacts, so upstream correctness is not the guarantee.
      if (seenRelationIds.has(relation.relationId)) {
        throw fail('pinned relation inputs repeat a relation identity');
      }
      seenRelationIds.add(relation.relationId);
      return Object.freeze({
        archiveBehavior: relation.archiveBehavior,
        relationId: relation.relationId,
        required: relation.required,
        targetEntityId: carriesTargets
          ? (relation.targetEntityId as string)
          : null,
      });
    }),
  );
}

function assertOperationInputContract(
  value: unknown,
  effectKind: unknown,
): asserts value is RegisteredOperationInputContract {
  const invalid = (message: string): MalformedPinnedOperationCatalogError =>
    new MalformedPinnedOperationCatalogError(message);
  if (!isRecord(value)) {
    throw invalid('pinned operation input contract must be an object');
  }
  const hasSystemInput = Object.hasOwn(value, 'systemInput');
  const hasAssignedFields = Object.hasOwn(value, 'assignedFields');
  const lineTotalKeys = (
    [
      'createOnlyFieldIds',
      'derivedFields',
      'resolvedValues',
      'totalledRelations',
      'quantityEntries',
      'headerDependents',
      // PARTS-1.
      'absentInputs',
    ] as const
  ).filter((key) => Object.hasOwn(value, key));
  assertExactKeys(
    value,
    [
      ...(hasAssignedFields ? ['assignedFields'] : []),
      ...lineTotalKeys,
      'closedArgumentKeys',
      'fields',
      'relationInputs',
      'schemaVersion',
      ...(hasSystemInput ? ['systemInput'] : []),
      'writableFieldIds',
    ],
    invalid,
  );
  if (hasAssignedFields) {
    const assigned = value.assignedFields;
    if (!Array.isArray(assigned) || assigned.length === 0)
      throw invalid('pinned assigned fields must be a non-empty array');
    for (const entry of assigned) {
      if (!isRecord(entry))
        throw invalid('pinned assigned field must be an object');
      assertExactKeys(
        entry,
        [
          'classification',
          ...(Object.hasOwn(entry, 'earlier') ? ['earlier'] : []),
          'fieldId',
          'kind',
          'minimumDigits',
          'prefix',
          ...(Object.hasOwn(entry, 'scope') ? ['scope'] : []),
          'sequenceId',
          'start',
        ],
        invalid,
      );
      if (
        (Object.hasOwn(entry, 'scope') &&
          entry.scope !== 'tenant' &&
          entry.scope !== 'legalEntity') ||
        // Without a system input the runtime would not know the company; a move
        // reads the one of its record (SMALL-GAPS-275).
        (entry.scope === 'legalEntity' &&
          !hasSystemInput &&
          effectKind !== 'transitionStateEffect') ||
        (effectKind === 'transitionStateEffect' &&
          (!Object.hasOwn(entry, 'scope') ||
            Object.hasOwn(entry, 'earlier'))) ||
        (Object.hasOwn(entry, 'earlier') &&
          (entry.earlier !== 'inOrder' || !Object.hasOwn(entry, 'scope'))) ||
        typeof entry.fieldId !== 'string' ||
        (entry.classification !== 'INTERNAL' &&
          entry.classification !== 'PUBLIC') ||
        entry.kind !== 'documentSequence' ||
        typeof entry.sequenceId !== 'string' ||
        typeof entry.prefix !== 'string' ||
        !/^[A-Z][A-Z0-9]{0,7}$/u.test(entry.prefix) ||
        !Number.isSafeInteger(entry.minimumDigits) ||
        Number(entry.minimumDigits) < 1 ||
        Number(entry.minimumDigits) > 12 ||
        !Number.isSafeInteger(entry.start) ||
        Number(entry.start) < 1
      )
        throw invalid('pinned assigned field has an invalid shape');
    }
  }
  // ADR-0094 keys, each read exactly by the one shared reader.
  if (
    (Object.hasOwn(value, 'resolvedValues') &&
      !compiledResolvedValuesSchema.safeParse(value.resolvedValues).success) ||
    (Object.hasOwn(value, 'quantityEntries') &&
      !quantityEntryPins.safeParse(value.quantityEntries).success) ||
    (Object.hasOwn(value, 'derivedFields') &&
      parseCompiledDerivedFields(value.derivedFields) === null) ||
    (Object.hasOwn(value, 'createOnlyFieldIds') &&
      parseCreateOnlyFieldIds(value.createOnlyFieldIds) === null) ||
    (Object.hasOwn(value, 'totalledRelations') &&
      parseCompiledTotalledRelations(value.totalledRelations) === null) ||
    (Object.hasOwn(value, 'headerDependents') &&
      parseCompiledHeaderDependents(value.headerDependents) === null) ||
    (Object.hasOwn(value, 'absentInputs') &&
      parseAbsentInputs(value.absentInputs) === null)
  )
    throw invalid('pinned line-total contract has an invalid shape');
  if (
    (value.schemaVersion !== 'northstar.module-input-contract/v1' &&
      value.schemaVersion !== 'northstar.module-input-contract/v2' &&
      value.schemaVersion !== 'northstar.module-input-contract/v3' &&
      value.schemaVersion !== 'northstar.module-input-contract/v4') ||
    hasSystemInput !==
      (value.schemaVersion === 'northstar.module-input-contract/v2' ||
        value.schemaVersion === 'northstar.module-input-contract/v4') ||
    !Array.isArray(value.closedArgumentKeys) ||
    !Array.isArray(value.fields) ||
    !Array.isArray(value.relationInputs) ||
    !Array.isArray(value.writableFieldIds) ||
    !value.writableFieldIds.every((entry) => typeof entry === 'string')
  ) {
    throw invalid('pinned operation input contract has an invalid shape');
  }
  // Element types inside `closedArgumentKeys` belong to the effect-aware
  // authority below. Rechecking them here made that authority deletion-dead
  // when the complete catalog parser called both functions in sequence.
  // Field identities are keys too: the provider builds a Map from them, so a
  // repeated fieldId silently discards every declaration but the last -- which
  // may disagree on kind, bounds, requiredness or normalization.
  const seenFieldIds = new Set<string>();
  for (const field of value.fields) {
    if (!isRecord(field)) {
      throw invalid('pinned field input contract must be an object');
    }
    if (typeof field.fieldId === 'string') {
      if (seenFieldIds.has(field.fieldId)) {
        throw invalid('pinned field inputs repeat a field identity');
      }
      seenFieldIds.add(field.fieldId);
    }
    assertExactKeys(
      field,
      [
        ...(Object.hasOwn(field, 'allowedTexts') ? ['allowedTexts'] : []),
        ...(Object.hasOwn(field, 'neededBy') ? ['neededBy'] : []),
        'bounds',
        'classification',
        'enumOptionIds',
        'fieldId',
        'fieldKind',
        'normalization',
        'required',
        'temporal',
        'writable',
      ],
      invalid,
    );
    if (
      Object.hasOwn(field, 'allowedTexts') &&
      (field.fieldKind !== 'textFieldType' ||
        !Array.isArray(field.allowedTexts) ||
        field.allowedTexts.length === 0 ||
        !field.allowedTexts.every(
          (entry) => typeof entry === 'string' && entry !== '',
        ))
    )
      throw invalid('pinned field allowed values have an invalid shape');
    if (
      Object.hasOwn(field, 'neededBy') &&
      (typeof field.neededBy !== 'string' ||
        field.neededBy === '' ||
        field.required !== true)
    )
      throw invalid('pinned field needed by a program has an invalid shape');
    assertCanonicalId(field.fieldId, 'inputContract.fields.fieldId', invalid);
    if (
      !isRecord(field.bounds) ||
      (field.classification !== 'INTERNAL' &&
        field.classification !== 'PUBLIC') ||
      !Array.isArray(field.enumOptionIds) ||
      !field.enumOptionIds.every((entry) => typeof entry === 'string') ||
      !isRecord(field.temporal) ||
      typeof field.required !== 'boolean' ||
      field.writable !== true ||
      ![
        'addressFieldType',
        'booleanFieldType',
        'dateFieldType',
        'dateTimeFieldType',
        'enumFieldType',
        'exactDecimalFieldType',
        'integerFieldType',
        'moneyFieldType',
        'quantityFieldType',
        'textFieldType',
        'timeFieldType',
      ].includes(String(field.fieldKind)) ||
      !['none', 'unicodeCaseFoldNoCompatibilityNormalization'].includes(
        String(field.normalization),
      )
    ) {
      throw invalid('pinned field input contract has an invalid shape');
    }
    assertExactKeys(
      field.bounds,
      ['maximumLength', 'precision', 'scale'],
      invalid,
    );
    if (
      !isPositiveIntegerOrNull(field.bounds.maximumLength) ||
      !isPositiveIntegerOrNull(field.bounds.precision) ||
      !isNonNegativeIntegerOrNull(field.bounds.scale)
    ) {
      throw invalid('pinned field input bounds have an invalid shape');
    }
    assertExactKeys(
      field.temporal,
      ['precision', 'timezoneSemantics'],
      invalid,
    );
    if (!isTemporalContract(field.fieldKind, field.temporal)) {
      throw invalid('pinned field temporal contract has an invalid shape');
    }
  }
  if (hasSystemInput) {
    if (!isRecord(value.systemInput)) {
      throw invalid('pinned operation system input must be an object');
    }
    assertExactKeys(
      value.systemInput,
      [
        'argumentKey',
        'classification',
        'immutableAfterCreate',
        'physicalColumn',
        'required',
        'valueKind',
      ],
      invalid,
    );
    if (
      value.systemInput.argumentKey !== 'legalEntityId' ||
      value.systemInput.classification !== 'INTERNAL' ||
      value.systemInput.immutableAfterCreate !== true ||
      value.systemInput.physicalColumn !== 'legal_entity_id' ||
      value.systemInput.required !== true ||
      value.systemInput.valueKind !== 'uuid' ||
      !value.closedArgumentKeys.includes(value.systemInput.argumentKey)
    ) {
      throw invalid('pinned operation system input has an invalid shape');
    }
  }
}

function isTemporalContract(
  fieldKind: unknown,
  temporal: Record<string, unknown>,
): boolean {
  switch (fieldKind) {
    case 'dateFieldType':
      return (
        temporal.precision === null &&
        temporal.timezoneSemantics === 'calendarDate'
      );
    case 'timeFieldType':
      return (
        (temporal.precision === 'second' ||
          temporal.precision === 'millisecond') &&
        temporal.timezoneSemantics === 'localWallTime'
      );
    case 'dateTimeFieldType':
      return (
        (temporal.precision === 'second' ||
          temporal.precision === 'millisecond') &&
        (temporal.timezoneSemantics === 'utcInstant' ||
          temporal.timezoneSemantics === 'offsetDateTime')
      );
    default:
      return temporal.precision === null && temporal.timezoneSemantics === null;
  }
}

function isPositiveIntegerOrNull(value: unknown): value is number | null {
  return value === null || (Number.isSafeInteger(value) && Number(value) > 0);
}

function isNonNegativeIntegerOrNull(value: unknown): value is number | null {
  return value === null || (Number.isSafeInteger(value) && Number(value) >= 0);
}

function unsupportedOperationResult(
  operationId: string,
  reason: string,
): SemanticOperationResultEnvelope {
  return Object.freeze({
    kind: 'semanticOperationResult',
    operationId,
    outcome: 'unsupported',
    readBack: null,
    schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
    trust: null,
    unsupportedReason: reason,
  });
}

function assertCanonicalId(
  value: unknown,
  name: string,
  error: (message: string) => Error,
): asserts value is string {
  if (
    typeof value !== 'string' ||
    value.length < 5 ||
    value.length > 180 ||
    !canonicalIdPattern.test(value)
  ) {
    throw error(`${name} must be a canonical ID`);
  }
}

/** OWNER-APPROVER-1: a named approver is closed and fully typed. */
function assertCompiledApprover(
  approver: unknown,
  invalid: (message: string) => Error,
): void {
  if (!isRecord(approver) || approver.kind !== 'role')
    throw invalid('an approval names its approver as a staff role');
  assertExactKeys(approver, ['kind', 'roleKey'], invalid);
  if (
    typeof approver.roleKey !== 'string' ||
    !/^[a-z][a-z0-9-]{0,63}$/u.test(approver.roleKey)
  )
    throw invalid('an approver role names a staff role key');
}

/** X30-APPROVAL-BLOCK: a declared approval, closed and fully typed. */
function assertCompiledApproval(
  approval: unknown,
  invalid: (message: string) => Error,
): void {
  if (!isRecord(approval)) throw invalid('a move approval names its decider');
  assertExactKeys(
    approval,
    [
      ...(Object.hasOwn(approval, 'approver') ? ['approver'] : []),
      ...(Object.hasOwn(approval, 'argumentFieldIds')
        ? ['argumentFieldIds']
        : []),
      ...['amount', 'inOrder', 'lines', 'steps'].filter((key) =>
        Object.hasOwn(approval, key),
      ),
      'deciderPermissionId',
      'deciderResourceId',
      'requesterMayDecide',
    ],
    invalid,
  );
  if (Object.hasOwn(approval, 'approver'))
    assertCompiledApprover(approval.approver, invalid);
  assertCanonicalId(
    approval.deciderPermissionId,
    'effect.approval.deciderPermissionId',
    invalid,
  );
  assertCanonicalId(
    approval.deciderResourceId,
    'effect.approval.deciderResourceId',
    invalid,
  );
  if (typeof approval.requesterMayDecide !== 'boolean')
    throw invalid('a move approval states whether the requester decides');
  if (Object.hasOwn(approval, 'inOrder')) assertStepsInOrder(approval, invalid);
  else if (
    ['amount', 'lines', 'steps'].some((key) => Object.hasOwn(approval, key))
  )
    assertCompiledSteps(approval, invalid);
}

/** APPROVAL-STEPS-1: steps by conditions, closed and fully typed: every value a
 * condition reads is declared, or the catalog is refused. */
function assertStepsInOrder(
  approval: Record<string, unknown>,
  invalid: (message: string) => Error,
): void {
  const { inOrder, steps } = approval;
  const known = CompiledInOrderSchema.safeParse(inOrder);
  if (
    !known.success ||
    approval.approver !== undefined ||
    approval.amount !== undefined ||
    approval.lines !== undefined ||
    approval.requesterMayDecide !== false ||
    !Array.isArray(steps) ||
    steps.length < 1 ||
    steps.length > MAX_STEPS_IN_ORDER
  )
    throw invalid('an approval in steps names its steps and what they read');
  const keys = new Set(known.data.known.map(({ key }) => key));
  let round = 0;
  for (const step of steps) {
    if (!isRecord(step)) throw invalid('an approval step is malformed');
    assertExactKeys(step, ['approver', 'order'], invalid);
    if (isRecord(step.approver) && step.approver.kind === 'owner')
      assertExactKeys(step.approver, ['kind'], invalid);
    else assertCompiledApprover(step.approver, invalid);
    const order = CompiledStepOrderSchema.safeParse(step.order);
    if (!order.success) throw invalid('an approval step is malformed');
    const { when, words, reads, only } = order.data;
    const read = when
      ? [...new Set(conditionReads(when).map(operandKey))].sort()
      : [];
    if (
      (order.data.round !== round && order.data.round !== round + 1) ||
      order.data.round < 1 ||
      (when !== undefined) !== (words !== undefined) ||
      (when !== undefined) !== (reads !== undefined) ||
      (when === undefined && only !== undefined) ||
      JSON.stringify(reads ?? []) !== JSON.stringify(read) ||
      read.some((key) => !keys.has(key))
    )
      throw invalid('an approval step names its round and what it reads');
    round = order.data.round;
  }
}

/** APPROVE-BY-AMOUNT-1: closed and fully typed, or the catalog is refused. */
function assertCompiledSteps(
  approval: Record<string, unknown>,
  invalid: (message: string) => Error,
): void {
  const { amount, lines, steps } = approval;
  const byAmount = Array.isArray(steps)
    ? steps.filter((step) => !(isRecord(step) && step.lines === true)).length
    : 0;
  if (
    approval.approver !== undefined ||
    approval.requesterMayDecide !== false ||
    !Array.isArray(steps) ||
    (amount !== undefined) !== byAmount > 0 ||
    (lines !== undefined) !== steps.length > byAmount ||
    steps.length - byAmount > 1 ||
    steps.length < 1 ||
    byAmount > 3
  )
    throw invalid('an approval by amount names its amount and its steps');
  if (lines !== undefined && !CompiledApprovalLines.safeParse(lines).success)
    throw invalid('what an approval compares its lines with is malformed');
  if (amount !== undefined) assertCompiledAmount(amount, invalid);
  for (const step of steps) {
    if (!isRecord(step)) throw invalid('an approval step is malformed');
    const ofLines = step.lines === true;
    assertExactKeys(step, [ofLines ? 'lines' : 'above', 'approver'], invalid);
    if (!ofLines && !/^(?:0|[1-9]\d{0,14})\.\d{2}$/u.test(String(step.above)))
      throw invalid('an approval step states the amount it starts above');
    if (isRecord(step.approver) && step.approver.kind === 'owner')
      assertExactKeys(step.approver, ['kind'], invalid);
    else assertCompiledApprover(step.approver, invalid);
  }
  if (approvalStepsProblem(steps as CompiledApprovalStep[]))
    throw invalid('the steps of an approval are out of order');
}

/** APPROVE-BY-AMOUNT-1: the amount an approval goes by. */
function assertCompiledAmount(
  amount: unknown,
  invalid: (message: string) => Error,
): void {
  if (!isRecord(amount))
    throw invalid('the amount of an approval is malformed');
  assertExactKeys(
    amount,
    [
      'kind',
      'fieldId',
      'queryId',
      ...['currencyCode', 'currencyFieldId', 'of', 'totalIds'].filter((key) =>
        Object.hasOwn(amount, key),
      ),
    ],
    invalid,
  );
  if (amount.of !== undefined) {
    if (!isRecord(amount.of)) throw invalid('the lines of an amount are named');
    assertExactKeys(
      amount.of,
      ['entityId', 'fieldId', 'queryId', 'relationId'],
      invalid,
    );
    for (const id of Object.values(amount.of))
      assertCanonicalId(id, 'approval amount lines', invalid);
  }
  assertCanonicalId(amount.fieldId, 'approval amount fieldId', invalid);
  assertCanonicalId(amount.queryId, 'approval amount queryId', invalid);
  if (
    !['field', 'total', 'orderTotal', 'lines'].includes(String(amount.kind)) ||
    (amount.kind === 'lines') !== (amount.of !== undefined) ||
    (amount.kind === 'total') !== Array.isArray(amount.totalIds) ||
    (amount.currencyCode !== undefined &&
      !/^[A-Z]{3}$/u.test(String(amount.currencyCode))) ||
    (amount.currencyFieldId !== undefined && amount.currencyCode === undefined)
  )
    throw invalid('the amount of an approval is malformed');
}

function assertExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
  error: (message: string) => Error,
): void {
  const actualKeys = Object.keys(value).sort();
  const expectedKeys = [...expected].sort();
  if (actualKeys.join('\0') !== expectedKeys.join('\0')) {
    throw error('object keys do not match the closed contract');
  }
}

function cloneImmutableJson(
  value: unknown,
  path: string,
  error: (message: string) => Error,
): ImmutableJsonValue {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    return Object.freeze(
      value.map((entry, index) =>
        cloneImmutableJson(entry, `${path}[${index}]`, error),
      ),
    );
  }
  if (isRecord(value)) {
    return Object.freeze(
      Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [
          key,
          cloneImmutableJson(entry, `${path}.${key}`, error),
        ]),
      ),
    );
  }
  throw error(`${path} must contain only immutable JSON values`);
}

export function digestOperationInput(input: ImmutableJsonValue): string {
  return createHash('sha256').update(canonicalJson(input)).digest('hex');
}

function attemptedOperationId(value: unknown): string {
  return isRecord(value) &&
    typeof value.operationId === 'string' &&
    value.operationId.length >= 5 &&
    value.operationId.length <= 180 &&
    canonicalIdPattern.test(value.operationId)
    ? value.operationId
    : MALFORMED_OPERATION_ACTION_ID;
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalJsonValue(value));
}

function canonicalJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalJsonValue);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort(compareCodeUnits)
      .map((key) => [key, canonicalJsonValue(value[key])]),
  );
}

function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function operationTargetBinding(input: ImmutableJsonValue): {
  readonly expectedRevision: number | null;
  readonly targetRecordId: string;
} {
  if (!isRecord(input) || typeof input.recordId !== 'string') {
    throw new MalformedSemanticOperationRequestError(
      'semantic operation input requires a target recordId',
    );
  }
  const expectedRevision = Object.hasOwn(input, 'expectedRevision')
    ? input.expectedRevision
    : null;
  if (
    expectedRevision !== null &&
    (!Number.isSafeInteger(expectedRevision) || Number(expectedRevision) < 1)
  ) {
    throw new MalformedSemanticOperationRequestError(
      'semantic operation expectedRevision is invalid',
    );
  }
  return Object.freeze({
    expectedRevision: expectedRevision as number | null,
    targetRecordId: input.recordId,
  });
}

function storedGrantDigest(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

function isConfirmationGrantClaims(
  value: unknown,
): value is ConfirmationGrantClaims {
  if (!isRecord(value)) return false;
  const keys = [
    'environmentId',
    'expectedRevision',
    'grantId',
    ...(isRecord(value.reviewedInput) ? ['reviewedInput'] : []),
    'releaseFence',
    'inputDigest',
    'operationId',
    'principalId',
    'releaseContentHash',
    'releaseId',
    'schemaVersion',
    'targetRecordId',
    'tenantId',
  ].sort();
  if (Object.keys(value).sort().join('\0') !== keys.join('\0')) return false;
  return (
    (value.grantId === null || isUuid(value.grantId)) &&
    Number.isSafeInteger(value.releaseFence) &&
    isUuid(value.environmentId) &&
    (value.expectedRevision === null ||
      (Number.isSafeInteger(value.expectedRevision) &&
        Number(value.expectedRevision) > 0)) &&
    typeof value.inputDigest === 'string' &&
    /^[0-9a-f]{64}$/.test(value.inputDigest) &&
    typeof value.operationId === 'string' &&
    canonicalIdPattern.test(value.operationId) &&
    isUuid(value.principalId) &&
    typeof value.releaseContentHash === 'string' &&
    /^[0-9a-f]{64}$/.test(value.releaseContentHash) &&
    isUuid(value.releaseId) &&
    value.schemaVersion ===
      'northstar.semantic-operation-confirmation-grant/v1' &&
    typeof value.targetRecordId === 'string' &&
    value.targetRecordId.length > 0 &&
    isUuid(value.tenantId)
  );
}

function isInvocationChannel(
  value: unknown,
): value is TrustedInvocationChannel {
  return (
    value === 'AGENT' ||
    value === 'API' ||
    value === 'IMPORT' ||
    value === 'SYSTEM' ||
    value === 'UI' ||
    value === 'WORKFLOW'
  );
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

/**
 * LINKED-STEP-MOVE (amendment 14, fix round 1 item 4): a refused linked
 * step names its step, its reason and the linked operation on A's
 * non-accepted attempt, so a refused Send out is findable from A.
 */
export function linkedStepFailureDetails(
  error: unknown,
): Readonly<Record<string, string>> | undefined {
  if (
    typeof error !== 'object' ||
    error === null ||
    (error as { code?: unknown }).code !== 'MODULE_LINKED_STEP_REFUSED'
  )
    return undefined;
  const details = (error as { details?: unknown }).details;
  if (typeof details !== 'object' || details === null) return undefined;
  const { stepId, reason, operationId, engineCode } = details as Record<
    string,
    unknown
  >;
  const text = (value: unknown, pattern: RegExp) =>
    typeof value === 'string' && pattern.test(value) ? value : undefined;
  const id = /^[a-z][a-z0-9_.:-]{0,190}$/u;
  const step = text(stepId, id);
  const why = text(reason, /^[a-zA-Z]{1,40}$/u);
  if (!step || !why) return undefined;
  const operation = text(operationId, id);
  const code = text(engineCode, /^[A-Za-z][A-Za-z0-9_.]{0,79}$/u);
  return Object.freeze({
    linkedStepId: step,
    linkedStepReason: why,
    ...(operation ? { linkedOperationId: operation } : {}),
    ...(code ? { linkedStepCode: code } : {}),
  });
}

export function stableFailureCode(error: unknown): string {
  if (error instanceof ImportTargetUnavailableError)
    return 'IMPORT_TARGET_UNAVAILABLE';
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    /^[A-Z][A-Z0-9_]{1,79}$/.test(error.code)
  ) {
    return error.code;
  }
  return 'SEMANTIC_OPERATION_EXECUTION_FAILED';
}

/** RECORD-FOLLOWS-1: the other records one press opened, beside `opened`. */
/** START-UNDO-1: the button or action whose last press this one undoes. */
const takeBackPress = (
  view: IssuedRequestRuntimeView,
  operationId: string,
): string | undefined => {
  const { documentGenerations } = view.projections.surface.payload as {
    readonly documentGenerations?: readonly {
      readonly operationId: string;
      readonly target: {
        readonly kind: string;
        readonly pressOperationId?: string;
      };
    }[];
  };
  const target = documentGenerations?.find(
    (one) => one.operationId === operationId,
  )?.target;
  return target?.kind === 'takeBack' ? target.pressOperationId : undefined;
};
/** LINES-MOVE-1: whether this button moves chosen lines. */
const movesLines = (
  view: IssuedRequestRuntimeView,
  operationId: string,
): boolean =>
  !!(
    view.projections.surface.payload as {
      readonly documentGenerations?: readonly {
        readonly operationId: string;
        readonly target: { readonly kind: string };
      }[];
    }
  ).documentGenerations?.some(
    (one) => one.operationId === operationId && one.target.kind === 'moveLines',
  );
const takeBackRefusal = (sentence: string) =>
  Object.assign(new Error(sentence), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
const lostLock = (error: unknown): boolean =>
  operationFaultOf(error) === 'passing' &&
  !(error as { readonly sqlState?: unknown }).sqlState;
/** Its call-offs as a list of steps names its moves, for the locks. */
const takenBackSteps = (plan: PressUndoPlan): FollowReach['steps'] =>
  plan.records.map(({ entityId, recordId, revision, operationId }, at) => {
    const stepId = `northstar.docgen:step.take_back_${String(at)}`;
    return {
      compiled: {
        operationId,
        stepId,
        targetEntityId: entityId,
        time: 'confirmation' as const,
        whenLinkEmpty: 'stop' as const,
        operationKind: 'move' as const,
      },
      reviewed: {
        stepId,
        targetRecordId: recordId,
        targetRevision: revision,
        expect: 'move' as const,
      },
    };
  });

const OPENED = new WeakMap<object, readonly FollowRecord[]>();

/** RECORD-FOLLOWS-1: the type whose record a posting is pressed on and moves,
 * from its own binding: a stock or ledger document, or an open item. */
const postedType = (
  definition: RegisteredOperationDefinition,
): string | undefined => {
  if (!isRegisteredCapabilityOperation(definition)) return undefined;
  const { documentPosting, openItem } = definition;
  if (documentPosting)
    return 'state' in documentPosting
      ? documentPosting.header.entity
      : undefined;
  if (!openItem) return undefined;
  if ('item' in openItem) return openItem.item.entityId;
  return 'issue' in openItem ? openItem.issue.item.entityId : undefined;
};

/** EXCHANGE-ASKS-1: the type of the record whose booking an exchange that is
 * written down changes; undefined for every other operation. */
const exchangeOwner = (
  definition: RegisteredOperationDefinition,
): string | undefined =>
  exchangeAsksOf(definition)?.record
    ? (definition as { readonly booking?: { readonly ownerEntity: string } })
        .booking?.ownerEntity
    : undefined;
/** What it touches beside that record: the one that goes out, and the stock
 * the person reviewed. */
const exchangeReach = (
  definition: RegisteredOperationDefinition,
  input: Readonly<Record<string, unknown>>,
): {
  readonly named: readonly FollowRecord[];
  readonly units: NonNullable<FollowReach['units']>;
} => {
  const { booking } = definition as {
    readonly booking?: { readonly resourceEntity: string };
  };
  const args = isRecord(input.arguments) ? input.arguments : {};
  const { replacementResourceId: other } = args;
  return {
    named:
      booking && typeof other === 'string'
        ? [{ entityId: booking.resourceEntity, recordId: other }]
        : [],
    units: (
      [
        ['stockItem', 'stockFrom', 'stockTo'],
        ['stockOutItem', 'stockOutFrom', 'stockOutTo'],
      ] as const
    ).flatMap((keys) => {
      const [itemId, fromLocationId, toLocationId] = keys.map(
        (key) => args[key],
      );
      return typeof itemId === 'string' &&
        typeof fromLocationId === 'string' &&
        typeof toLocationId === 'string'
        ? [{ itemId, fromLocationId, toLocationId }]
        : [];
    }),
  };
};

/** What an operation does to its record for those below it (`FollowChange`);
 * undefined where that may be anything: made, archived, restored. */
const followChange = (
  definition: RegisteredOperationDefinition,
): FollowChange | undefined => {
  const { effect } = definition;
  if (effect.kind === 'transitionStateEffect')
    return { kind: 'stage', from: effect.fromStateId, to: effect.toStateId };
  return effect.kind === 'updateRecordEffect' ||
    effect.kind === 'setRelationEffect'
    ? { kind: 'values' }
    : undefined;
};

/** RECORD-FOLLOWS-1: the type a button makes, when it makes one of a type. */
const generationTarget = (
  view: IssuedRequestRuntimeView,
  operationId: string,
): string | undefined => {
  const generation = (
    (
      view.projections.surface.payload as {
        readonly documentGenerations?: readonly {
          readonly operationId: string;
          readonly target: {
            readonly kind: string;
            readonly entityId?: string;
          };
        }[];
      }
    ).documentGenerations ?? []
  ).find((one) => one.operationId === operationId);
  return generation?.target.kind === 'create'
    ? generation.target.entityId
    : undefined;
};

/** RECORD-FOLLOWS-1: what was done to them, after what the press itself said. */
const withFollowNotes = (
  result: SemanticOperationResultEnvelope,
  lines: readonly FollowLine[],
): SemanticOperationResultEnvelope => {
  const own = isRecord(result.capabilityResult) ? result.capabilityResult : {};
  const list = (key: string): readonly ImmutableJsonValue[] =>
    Array.isArray(own[key]) ? own[key] : [];
  return Object.freeze({
    ...result,
    capabilityResult: {
      ...own,
      notes: [...list('notes'), ...lines.map(({ text }) => text)],
      noteReads: [
        ...list('noteReads'),
        ...lines.map(({ text }) => ({ plain: text, about: [] })),
      ],
    },
  });
};

export function typedOperationFailure(error: unknown): Error {
  return error instanceof Error &&
    (error instanceof LineFillRefusal ||
      stableFailureCode(error) !== 'SEMANTIC_OPERATION_EXECUTION_FAILED' ||
      error instanceof RequestRuntimeViewIntegrityError)
    ? error
    : new SemanticOperationExecutionFailedError(error);
}

function resolveOperationComparisonAgainstImage(
  comparison: { field: { targetId: string }; operator: string; value: unknown },
  image: Readonly<Record<string, ImmutableJsonValue>>,
): { presence: 'absent' } | { presence: 'present'; result: boolean } {
  const actual = Object.hasOwn(image, comparison.field.targetId)
    ? image[comparison.field.targetId]
    : undefined;
  if (actual === undefined || actual === null) return { presence: 'absent' };
  if (
    typeof comparison.value !== 'object' ||
    comparison.value === null ||
    !('value' in comparison.value)
  ) {
    throw new TypeError('precondition comparison operand is not a scalar');
  }
  const expected = (comparison.value as { value: unknown }).value;
  const scalarKind = (comparison.value as { kind?: unknown }).kind;
  // Raw `===` is sound only when persistence returns the canonical operand
  // byte-for-byte. A false equality makes `not(equals)` admit, so widening this
  // set requires a codec round-trip proof. Numeric(p,s) preserves scale while
  // temporal codecs may add milliseconds; both therefore remain refused until
  // field-contract-aware canonicalization exists.
  if (
    typeof scalarKind !== 'string' ||
    !new Set(['booleanValue', 'integerValue', 'textValue']).has(scalarKind)
  ) {
    throw new TypeError(
      `precondition comparison operand kind ${String(scalarKind)} has no canonical equality`,
    );
  }
  switch (comparison.operator) {
    case 'equals':
      return { presence: 'present', result: actual === expected };
    case 'notEquals':
      return { presence: 'present', result: actual !== expected };
    case 'lessThan':
    case 'greaterThan':
    case 'lessThanOrEqual':
    case 'greaterThanOrEqual': {
      if (
        (typeof actual !== 'string' && typeof actual !== 'number') ||
        typeof expected !== typeof actual
      ) {
        throw new TypeError('precondition ordering operands are not ordered');
      }
      const ordered = expected as string | number;
      return {
        presence: 'present',
        result:
          comparison.operator === 'lessThan'
            ? actual < ordered
            : comparison.operator === 'greaterThan'
              ? actual > ordered
              : comparison.operator === 'lessThanOrEqual'
                ? actual <= ordered
                : actual >= ordered,
      };
    }
    default:
      throw new TypeError('precondition comparison operator is not admitted');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

/** LOST-UNIT-1B: the result of a step that found nothing to do. */
const NOTHING_DONE = Object.freeze({
  capabilityResult: { drafted: 0 },
}) as unknown as SemanticOperationResultEnvelope;
const nothingToDo = (stepId: string): StepDraft => ({
  stepId,
  entityId: null,
  recordIds: [],
  digest: createHash('sha256').update('nothing to do').digest('hex'),
  nothing: true,
});
/** STAGE-BILLS-1: why a bill button found nothing, where only its owner's own
 * rules left something out; it is said, and the action goes on. */
const leftOutOf = (error: unknown): readonly string[] => {
  const why = (error as { nothingLeft?: unknown } | null)?.nothingLeft;
  return Array.isArray(why) ? (why as readonly string[]) : [];
};
const nothingLeft = (error: unknown): boolean =>
  error instanceof Error &&
  (error.name === 'LineStockDraftRefusal'
    ? /is left to take from stock\.$/u.test(error.message)
    : // The one sentence alone: with another beside it something is refused.
      /^(?:Every line on [^\n]+ is 0\.00 or blank; nothing was billed|Nothing on this record was billed|Nothing new to bill on [^\n]+)\.$/u.test(
        error.message,
      ) ||
      COVERED_SENTENCE.test(error.message) ||
      leftOutOf(error).length > 0);
/** The steps whose input is worked out when their turn comes (`pressStep`). */
const WORKED_OUT: ReadonlySet<string> = new Set([
  'endLost',
  'collect',
  'moveBooked',
  'addLine',
  'copyDay',
]);

/** The invoice of the kind a step would have made that the charges of this
 * list stand on already. */
function chargedBefore(
  steps: readonly CompiledLinkedStep[],
  drafts: ReadonlyMap<string, StepDraft>,
  step: CompiledLinkedStep,
): StepDraft | undefined {
  const type = steps.find(
    (one) => one.madeBy === step.stepId && postsItsRecord(one),
  )?.targetEntityId;
  const charged = steps.find(
    ({ stepId, acts }) =>
      acts === 'billTime' &&
      !!type &&
      drafts.get(stepId)?.entityId === type &&
      drafts.get(stepId)?.recordIds.length === 1,
  );
  const draft = charged && drafts.get(charged.stepId);
  return draft && { ...draft, stepId: step.stepId };
}

/** LOST-UNIT-1B: a digest of what a step drafted and of what it told. A record
 * made in the review has another ID at the yes. */
const toldDigest = (
  drafted: string,
  { capabilityResult }: SemanticOperationResultEnvelope,
): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        drafted,
        isRecord(capabilityResult) ? (capabilityResult.notes ?? []) : [],
      ]).replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gu, 'made'),
    )
    .digest('hex');

/** A refusal in words stops the list as the step's own rule. */
async function inWords<T>(
  step: CompiledLinkedStep,
  work: () => Promise<T>,
  words?: (error: unknown) => string | null,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof StepActionRefusal) throw error;
    const said = words?.(error);
    throw new StepActionRefusal(
      error instanceof SemanticOperationPolicyDeniedError
        ? 'permission'
        : !said && isPassingFault(error)
          ? 'tryAgain'
          : 'rule',
      step,
      said ? new StepNothingToPost(said) : error,
    );
  }
}

/** LOST-UNIT-1B: charges a step of the list drafted that would stand on an
 * invoice the list does not issue: nobody would know. */
function refuseTwoInvoices(
  steps: readonly CompiledLinkedStep[],
  drafts: ReadonlyMap<string, StepDraft>,
  issuing: CompiledLinkedStep,
): void {
  const document = drafts.get(issuing.madeBy ?? '');
  for (const step of steps) {
    const charged = drafts.get(step.stepId);
    if (
      step.acts === 'billTime' &&
      document?.entityId === step.makes &&
      charged?.recordIds[0] &&
      charged.recordIds[0] !== document?.recordIds[0] &&
      !steps.some(({ madeBy }) => madeBy === step.stepId)
    )
      throw new StepActionRefusal(
        'rule',
        issuing,
        new StepNothingToPost(
          'The charges and the lines of this record would stand on two invoices, and only one is issued here. Issue or remove the draft invoice this record has, then try again.',
        ),
      );
  }
}

/** LOST-UNIT-1B, rule 9: what a list itself puts on a line and takes out
 * leaves at a cost that is known: nobody chose it from the shelf. */
function refuseUnknownCost(
  step: CompiledLinkedStep,
  { columns, rows }: StepFigures,
): void {
  const at = columns.indexOf('Coverage');
  const open = at < 0 ? undefined : rows.find((row) => row[at] !== 'complete');
  if (open)
    throw new StepActionRefusal(
      'rule',
      step,
      new StepNothingToPost(
        `The cost of ${open[0] ?? 'what is taken'} in stock is not fully known (${open[at]!}), so it cannot leave stock at its cost. Enter the missing cost on the receipt it came with, then try again.`,
      ),
    );
}
