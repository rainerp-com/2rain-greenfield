import {
  boxesAway,
  companiesWith,
  engineRowsAway,
  hasParts,
  isAway,
  missingFromSelection,
  reportAway,
  sourcesHere,
} from './part-reads.js';
import {
  pinnedOtherNames,
  type BoundOtherNames,
} from '../../canonical-model/src/other-names.js';
import type { Condition } from '../../canonical-model/src/condition.js';
import { ownListOrder } from '../../canonical-model/src/resource-timeline.js';
import type {
  EngineRests,
  EngineSourceIndex,
  ProvidedFigure,
} from '../../canonical-model/src/engine-sources.js';
import {
  openedSourceReport,
  sourceChoicesOf,
  askedLine,
  type SourceReport,
} from './declared-report.js';
import { restsAsker, type RestsAsker } from './engine-rests.js';
import { openTreeLists } from './tree-asked.js';
import { linkedReadsOf } from '../../canonical-model/src/list-conditions.js';
import { pinnedRecordTrees } from '../../canonical-model/src/record-tree.js';
import { OPEN_ITEM_AGING_PROFILE } from '../../canonical-model/src/open-item-detail.js';
import type {
  RegisteredOpenItemDetail,
  OpenItemAccountsResult,
} from '../../canonical-model/src/open-item-detail.js';
import {
  timelineBinding,
  readDispatchPage,
  TimelinePageInput,
  type TimelinePage,
} from './timeline-read.js';
import {
  WHOLE_PLAN_WINDOW_SEGMENTS,
  WINDOW_DAYS,
  WINDOW_SEGMENTS,
  WindowRequestSchema,
  type ResourceWindowPage,
} from '../../canonical-model/src/resource-window.js';
import {
  BOOKING_WINDOW_BINDING,
  BOOKING_WINDOW_CAPABILITY,
} from '../../canonical-model/src/booking.js';
import {
  stockSettlementRead,
  type StockSettlementRead,
} from '../../canonical-model/src/item-flow.js';
import type { OpenItemLedgerBinding } from '../../canonical-model/src/open-item-history.js';
import type { RecordProfitabilityPosting } from '../../canonical-model/src/record-profitability.js';
import type { FinishStanding } from '../../canonical-model/src/stock-finish.js';
import type { CostPlanStanding } from '../../canonical-model/src/cost-plan.js';
import type { UnreadTotal } from '../../canonical-model/src/made-totals.js';
import type { CalendarCoverage } from './calendar-window.js';
import {
  derivedOperandIds,
  isBookedTimeRollup,
  isMadeRollup,
  isTimeEntryRollup,
  parseCompiledDerivedTotals,
  parseCompiledRollups,
  rollupChildFieldIds,
  type CompiledDerivedTotal,
  type CompiledRollup,
} from '../../canonical-model/src/line-totals.js';
import {
  reportColumnPermission,
  type RegisteredReport,
} from '../../canonical-model/src/declared-report.js';
import {
  REPORT_READER_POLICY,
  registeredReportFromPinnedView,
  registeredReportReadModelFromPinnedView,
  validReportParameters,
  groupedReportPage,
  type ReportOpenRequest,
  type ReportRecordsResult,
  type ReportRequest,
  type ReportResult,
} from './declared-report.js';
import { requestDeadline } from './request-deadline.js';
import {
  answerSource,
  askable,
  mayAsk,
  seesWhole,
  sourceContract,
  type SourceAnswer,
  type SourceAnswerHost,
  type SourceAskAnswer,
  type SourceQuestion,
  type SourceTaking,
  typedRowsAsked,
} from './sources-answer.js';
import {
  reportBodyFields,
  reportCollection,
  reportDependencies,
  reportOpensEntity,
} from './report-authorization.js';
import { recordCatalogParse } from './catalog-parse-count.js';
import {
  BOOKING_USAGE_CAPABILITY,
  PROGRESS_REMAINING_CAPABILITY,
  TIME_ENTRIES_READ_CAPABILITY,
  derivedStateFieldId,
  planPlaces,
  workPlanFields,
  WORK_LOG_READ_CAPABILITY,
  QueryReadModelSchema,
  type QueryReadModel,
  sharedNameFieldIds,
  sharedRecordFieldIds,
  sharedRecordRelationIds,
  namesField,
} from '../../canonical-model/src/index.js';
import {
  FieldTypeSchema,
  SurfaceMapSchema,
  PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION,
  PREDICATE_LOWERING_PLAN_VERSION,
  PREDICATE_POSITION_PROFILE_VERSION,
  QUERY_AGGREGATE_LOWERING_PLAN_VERSION,
  LEGAL_ENTITY_SCOPE_CONTRACT_V1,
  LEGAL_ENTITY_SCOPE_PROFILE_VERSION,
  SUPPORTED_LANGUAGE_VERSIONS,
  languageHasLegalEntityQueryScope,
  STRUCTURAL_LIMITS_V0,
  VersionedPredicateExpressionSchema,
  canonicalizeAndHash,
  evaluateLegalEntityScopeSelection,
  inspectPredicateForExecution,
  languageHasV3Features,
  type CanonicalLanguageVersion,
  type ReportDimension,
  type LegalEntityScopeCardinality,
  type PredicateCostClass,
  type PredicateKernelReceipt,
  type QueryAggregateLoweringPlan,
  type QueryFilterLoweringPlan,
} from '@north-star/canonical-model';

import type { TrustedRequestContext } from './request-context.js';
import { calculatedDisplaysForQuery } from './calculated-display.js';
import { fieldsWithheldFrom } from './agreed-prices.js';
import {
  ITEM_COST_RESULT,
  ownCostReads,
} from '../../canonical-model/src/item-costs.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import {
  ownRecordsFor,
  readsOthersRecords,
  type OwnRecords,
} from './role-reads.js';
import {
  opensRecords,
  type OpenedTotal,
  type OpenTotalAsk,
} from './total-records.js';
import {
  dependentQueryWithoutFields,
  queryWithoutFields,
  resultWithoutFields,
} from './item-costs.js';
import {
  type CurrentPolicyDecision,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  LegalEntityReadScopePolicyDeniedError,
  assertRequestRuntimeView,
  authorizeCurrentPolicy,
  trustedContextForRequestRuntimeView,
  issueLegalEntityReadScope,
  verifyLegalEntityReadScope,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type LegalEntityReadScope,
} from './request-runtime-view.js';
import type { RequestRuntimeView as IssuedRequestRuntimeView } from './request-runtime-view.js';
import {
  authorizeSharedListFields,
  type AuthorizedEngineFigures,
  asksAnEngine,
  parseSharedListArguments,
  requireSharedListEcho,
  requireSharedListResult,
  SharedListContractError,
  sharedListSupplyReads,
  type SharedListQueryRequest,
  type AuthorizedSharedListFigures,
  type AuthorizedSharedListProgress,
  type AuthorizedSharedListRelatedFilter,
  type AuthorizedSharedListSearchChild,
  type AuthorizedSharedListReferenceLabel,
  type AuthorizedSharedListRequest,
  type SharedListCoverage,
} from './list-behavior/index.js';

export const COMPANY_LIST_QUERY = Object.freeze({
  queryId: 'northstar.app:query.legal_entity_list',
  permissionId: 'northstar.app:permission.legal_entity_read',
  sourceEntityId: 'northstar.app:entity.legal_entity',
  policyInputKind: 'registeredCompanyListPolicyInput',
} as const);

export function isCompanyListQuery(
  definition: RegisteredSemanticQueryDefinition,
): boolean {
  return (
    definition.queryId === COMPANY_LIST_QUERY.queryId &&
    definition.permissionId === COMPANY_LIST_QUERY.permissionId &&
    definition.sourceEntityId === COMPANY_LIST_QUERY.sourceEntityId &&
    definition.queryType === 'list' &&
    definition.legalEntityScope === undefined &&
    definition.readModel === undefined
  );
}

export const SEMANTIC_QUERY_REQUEST_VERSION =
  'northstar.semantic-query-request/v1' as const;
export const SEMANTIC_QUERY_RESULT_VERSION =
  'northstar.semantic-query-result/v1' as const;
export const SEMANTIC_AGGREGATE_RESULT_VERSION =
  'northstar.semantic-aggregate-result/v1' as const;

const QUERY_CATALOG_PAYLOAD_VERSION =
  'northstar.query-catalog-payload/v0-provisional' as const;
export const QUERY_POLICY_INPUT_VERSION =
  'northstar.semantic-query-policy-input/v1' as const;
export const QUERY_BOUNDARY_PERMISSION_ID =
  'northstar.runtime:permission.semantic-query-boundary' as const;
const canonicalIdPattern =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/;

export interface SemanticQueryRequestEnvelope {
  readonly arguments: ImmutableJsonValue;
  readonly queryId: string;
  readonly schemaVersion: typeof SEMANTIC_QUERY_REQUEST_VERSION;
}

export type PartsFor =
  | { readonly status: 'withheld' }
  | {
      readonly status: 'available';
      /** Other records' lines name this one: `totals`, `months`, `moves` and
       * `waiting` are of those parts, its own, and of nothing else. */
      readonly own: boolean;
      /** What a line of `parts` names, as the company calls it. */
      readonly kind: string;
      /** Movements that are not in the books yet: of `totals`, and of `parts`. */
      readonly waiting: number;
      readonly partsWaiting: number;
      /** What lines took on this record or below it, by what they name. */
      readonly parts: readonly {
        /** Null: the lines that name none. */
        readonly record: string | null;
        /** Null: this person may not read it. */
        readonly name: string | null;
        readonly currency: string;
        readonly amount: string;
      }[];
      /** Of `parts`, what lines of this very record took: in its own books. */
      readonly taken: readonly {
        readonly record: string | null;
        readonly currency: string;
        readonly amount: string;
      }[];
      readonly totals: readonly {
        readonly currency: string;
        readonly amount: string;
      }[];
      /** On the record its parts were taken on: what no line caused, and what
       * finished goods took into stock. With them the rows are its cost in the
       * books. */
      readonly beside: readonly {
        readonly what: 'other' | 'finished';
        readonly currency: string;
        readonly amount: string;
      }[];
      /** Only of a record that lines name: when a line came to it or left. */
      readonly moves: readonly {
        readonly day: string;
        readonly currency: string;
        readonly amount: string;
      }[];
      readonly months: readonly {
        readonly month: string;
        readonly currency: string;
        readonly amount: string;
      }[];
    };

export interface SemanticRecordDto {
  /** SOURCES-MORE-1: a row that an engine gives, as it was shown: an act on it
   * sends this back (`EngineRowRef`), and another one is asked again. */
  readonly rowVersion?: string;
  /**
   * SHARED-NAMES-1: only the name and what identifies the record are here.
   * Every other field the query names is absent, not empty.
   */
  readonly namesOnly?: true;
  /**
   * LABOUR-COST-2: labour (not posted) from clocked time valued at the pay
   * rates in force. Present only on a cost-object record whose type has pay
   * rates; "withheld" carries no figure at all.
   */
  readonly labourCost?:
    | { readonly status: 'withheld' }
    | {
        readonly status: 'shown';
        /** Ended entries counted. */
        readonly entries: number;
        /** Of them, entries with no rate in force on their work day. */
        readonly missing: number;
        /** Clocks still running on the record, not in any figure. */
        readonly running: number;
        /** COST-RATE-1: entries counted at a person's own rate, which the cost
         * of what is made never takes; only where rates are for work too. */
        readonly own?: number;
        /** MADE-COST-1: in seconds, hours that are in the books already: they
         * wait on an account, or finished goods took them. In no total here. */
        readonly booked?: {
          readonly waiting: number;
          readonly goods: number;
        };
        readonly totals: readonly {
          readonly currency: string;
          readonly amount: string;
          readonly entries: number;
        }[];
      };
  /** MAKE-STOCK-1: only on a record whose goods go into stock at its cost. */
  readonly finishedGoods?: FinishStanding;
  /** MADE-PLAN-1: what its parts were planned to cost, beside what they did. */
  readonly costPlan?: CostPlanStanding;
  /** PARTS-BY-SECTION-1: parts by the record each line names. `own`: this is
   * such a record, and its cost is not posted to it but to where they were
   * taken; so it is told here and in its own margin, and nowhere summed twice. */
  readonly partsFor?: PartsFor;
  readonly costObjectProfitAndLoss?:
    | { readonly status: 'withheld' }
    | {
        readonly status: 'available';
        readonly cutover: string;
        readonly months: readonly {
          readonly month: string;
          readonly currency: string;
          readonly income: string;
          readonly expense: string;
        }[];
        /** JOB-PROFITABILITY-1: absent before migration 0184. */
        readonly accounts?: readonly {
          readonly currency: string;
          readonly class: 'income' | 'expense';
          readonly group: string;
          readonly accountCode: string;
          readonly accountLabel: string;
          readonly amount: string;
        }[];
        readonly totals?: readonly {
          readonly currency: string;
          readonly revenue: string;
          /** COST-OBJECT-SOURCES-1: cost lines of stock postings, and the
           * rest; parts + otherCost = cost. Absent before 0202. */
          readonly parts?: string;
          readonly otherCost?: string;
          readonly cost: string;
          readonly margin: string;
        }[];
        readonly postings?: readonly RecordProfitabilityPosting[];
        readonly postingsTruncated?: boolean;
        /**
         * JOB-PROFITABILITY-2: what the figures are made of; 'document' is an
         * invoice or bill posting, 'journal' anything else. Absent before 0186.
         */
        readonly sources?: readonly ('journal' | 'document' | 'stock')[];
        /**
         * COST-OBJECT-SOURCES-1: stock lines taken for this record whose cost
         * is not in these figures (stock accounting off, the take does not
         * record its record, or a held journal). Absent before 0202.
         */
        readonly partsNotIncluded?: number;
        /**
         * COST-OBJECT-SOURCES-2: put backs of a take whose cost is in these
         * figures, themselves waiting to post (held). Absent before 0201.
         */
        readonly putBacksWaiting?: number;
      };
  readonly postingFacts?: readonly ImmutableJsonValue[];
  readonly archived: boolean;
  readonly displayValues?: Readonly<Record<string, string | null>>;
  readonly entityId: string;
  readonly recordId: string;
  readonly relationLabels?: Readonly<
    Record<
      string,
      Readonly<{
        label: string | null;
        recordId: string | null;
      }>
    >
  >;
  readonly revision: number;
  readonly values: Readonly<Record<string, ImmutableJsonValue>>;
  /**
   * ADR-0094: on-read totals the reader may not read. A total has three
   * states: a value, absent (`null` in `values`), and withheld (named here,
   * absent from `values`). Emitted only when something is withheld.
   * COST-HIDDEN-1: an item's standard costs are named here as well, for a
   * person who may not read what items cost, set or not.
   */
  readonly withheldFieldIds?: readonly string[];
  /**
   * TOTALS-LINE-1: the withheld totals of which this person may open the part
   * over their own records. Emitted only when there is one.
   */
  readonly ownTotalFieldIds?: readonly string[];
  /**
   * SMALL-GAPS-271, CLOCKS-1: a figure of clocked time while a clock runs, by
   * its field. `values` holds what has ended, and that is all that anything
   * bills, pays, books, prints or decides; a page shows `with`
   * (`withRunningClocks`). Emitted only where a clock is running and the total
   * itself is shown.
   */
  readonly runningTime?: Readonly<Record<string, RunningTime>>;
  /** MADE-PLAN-1: totals the reader may read that have no value, and why. */
  readonly unreadTotals?: Readonly<Record<string, UnreadTotal>>;
}

/** Clocks that are still running beside one figure. */
export interface RunningTime {
  /** Clocks that count: not those run longer than the business allows. */
  readonly clocks: number;
  /** Their hours until now; null in a figure worked out from such a total. */
  readonly hours: string | null;
  /** The figure with them; null when it cannot be worked out. */
  readonly with: string | null;
  /** Clocks run longer than the owner's length: asked about, never added. */
  readonly forgotten?: number;
  /** That length, in hours. */
  readonly afterHours?: number;
}

export interface SemanticQueryResultEnvelope {
  readonly kind: 'semanticQueryResult';
  readonly outcome: 'ambiguous' | 'exact' | 'not-found' | 'unsupported';
  readonly queryId: string;
  readonly records: readonly SemanticRecordDto[];
  readonly schemaVersion: typeof SEMANTIC_QUERY_RESULT_VERSION;
  readonly mapCoverage?: {
    readonly revisionId: string;
    readonly pageSize: number;
    readonly partial: boolean;
    readonly restarted?: boolean;
    readonly installationId?: string;
    readonly display?: 'browser' | 'raster';
    readonly attribution?: string;
    /** Located stops in this filter across every page. */
    readonly total?: number;
    readonly hasNext?: string;
    readonly linkGroups?: readonly { id: string; title: string | null }[];
    readonly stops: readonly {
      recordId: string;
      group: string | null;
      ordinal: number | null;
      point: { latitude: number; longitude: number } | null;
      provenance: string;
    }[];
  };
  readonly calendarCoverage?: CalendarCoverage;
  readonly resourceWindow?: ResourceWindowPage;
  readonly timelinePage?: TimelinePage;
  readonly boardCoverage?: {
    readonly revisionId: string;
    readonly scanLimitReached: boolean;
  };
  readonly listCoverage?: SharedListCoverage;
  /** TOTALS-LINE-1: the records behind the total the get was asked to open. */
  readonly openedTotal?: OpenedTotal;
  /** The company list was limited by the principal’s company grants. */
  readonly companyScopeRestricted?: true;
  readonly unsupportedReason: string | null;
}

export interface SemanticAggregateResultEnvelope {
  readonly kind: 'semanticAggregateResult';
  readonly outcome: 'exact';
  readonly queryId: string;
  readonly schemaVersion: typeof SEMANTIC_AGGREGATE_RESULT_VERSION;
  readonly value:
    | Readonly<{
        kind: 'exactDecimalResult';
        precision: 38;
        scale: number;
        selectionId: string;
        value: string;
      }>
    | Readonly<{
        baseUnitId: string;
        kind: 'quantityResult';
        precision: 38;
        scale: number;
        selectionId: string;
        value: string;
      }>;
}

export interface RegisteredQueryParameterDefinition {
  readonly orderKey: number;
  readonly parameterId: string;
  readonly parameterType: Readonly<Record<string, ImmutableJsonValue>>;
}

interface RegisteredQueryAggregateSelection {
  readonly fieldId: string;
  readonly measureFieldType: Readonly<Record<string, ImmutableJsonValue>>;
  readonly operator: 'sum';
  readonly resultType: Readonly<Record<string, ImmutableJsonValue>>;
  readonly selectionId: string;
}

export interface RegisteredLegalEntityScope {
  readonly cardinality: LegalEntityScopeCardinality;
  readonly kind: 'queryLegalEntityScope';
  readonly operand: {
    readonly kind: 'queryParameterReference';
    readonly parameterId: string;
    readonly schemaVersion: CanonicalLanguageVersion;
  };
  readonly schemaVersion: CanonicalLanguageVersion;
}

interface RegisteredQueryDefinitionBase {
  readonly filter: Readonly<Record<string, ImmutableJsonValue>>;
  readonly legalEntityScope?: RegisteredLegalEntityScope;
  readonly filterPlan?: QueryFilterLoweringPlan;
  readonly lifecycle: 'active' | 'retired';
  readonly maximumResultCount: number;
  readonly permissionId: string;
  readonly queryId: string;
  readonly sourceEntityId: string;
  readonly tier: 'q0' | 'q1' | 'q2';
}

export interface RegisteredQueryDefinition extends RegisteredQueryDefinitionBase {
  /** The most rows one declared export statement returns; absent = no export. */
  readonly exportMaximumResultCount?: number;
  readonly listSumFields?: readonly string[];
  /** ADR-0094: the get's on-read totals (query catalog reader 7). */
  readonly rollups?: readonly CompiledRollup[];
  /** X12: the get's derived totals, in evaluation order (reader 9). */
  readonly derivedTotals?: readonly CompiledDerivedTotal[];
  readonly readModel?: QueryReadModel;
  readonly parameters?: readonly RegisteredQueryParameterDefinition[];
  readonly infrastructure?: {
    readonly archive: 'nullableArchivedAt';
    readonly optimisticRevision: 'requiredOnMutation';
    readonly recordIdentity: 'canonicalUuid';
  };
  readonly queryType: 'get' | 'list' | 'resolve' | 'search';
  readonly resolveMatchKeys?: readonly {
    readonly authority: 'advisory' | 'identifier';
    readonly fieldId: string;
    readonly matchKeyId: string;
    readonly orderKey: number;
  }[];
  readonly selections: readonly {
    readonly fieldId: string;
    readonly orderKey: number;
    readonly selectionId: string;
  }[];
}

export interface RegisteredAggregateQueryDefinition extends RegisteredQueryDefinitionBase {
  readonly aggregate: RegisteredQueryAggregateSelection;
  readonly aggregatePlan: QueryAggregateLoweringPlan;
  readonly filterPlan: QueryFilterLoweringPlan;
  readonly maximumResultCount: 1;
  readonly parameters: readonly RegisteredQueryParameterDefinition[];
  readonly queryType: 'aggregate';
  readonly resultContract: Readonly<Record<string, ImmutableJsonValue>>;
  readonly tier: 'q1';
}

export type RegisteredSemanticQueryDefinition =
  RegisteredAggregateQueryDefinition | RegisteredQueryDefinition;

export interface SemanticQueryExecutionContext {
  /** The company of a server-side reader of a shared record. The provider
   * still checks its membership. This can only narrow what the reader sees. */
  readonly sharedCompany?: string;
  readonly legalEntityReadScope?: LegalEntityReadScope;
  /**
   * SHARED-NAMES-1: the caller shows records and can show one whose name is
   * all the person may see. Absent, a names-only reader is refused as anyone
   * without the read is: a caller that takes an answer as proof that the
   * record may be read (files, history, totals, a document) never gets one.
   */
  readonly acceptNamesOnly?: true;
  /**
   * COST-HIDDEN-1: the item is read to start the price of a line that this
   * operation writes. A person who may run it is given the standard cost for
   * that, although they may not see costs elsewhere. Server code only: it is
   * no part of a request.
   */
  readonly itemCostStartsPriceOf?: string;
  /**
   * TOTALS-SHOWN-1: the only totals of this get the caller shows (see
   * `totalsRead`). Any other is neither authorized nor worked out: it is
   * named as withheld, and so is a formula that reads it. Absent, all are.
   */
  readonly onlyTotals?: ReadonlySet<string>;
  /**
   * TOTALS-LINE-1: a get answers for these records too, under the same
   * authority and in one statement: the totals of many rows on one page.
   * Server code only, as everything here.
   */
  readonly besides?: readonly string[];
  /** TOTALS-LINE-1: the get also states the records behind this total. */
  readonly openTotal?: OpenTotalAsk;
  /** SHOP-PLAN-1: the diary of a whole plan, asked by `readDiary` alone. */
  readonly wholePlanDiary?: true;
  /**
   * LIST-SPEED-1: the server's own reader takes a whole list in portions of up
   * to `LIST_PORTION` rows, or that many named records, where a page has as
   * many as its query declares. Whatever a page asks of rights, filters and
   * figures is asked of a portion too. Server code only: it is no part of a
   * request, whose pages stay as they are.
   */
  readonly listPortions?: true;
  /**
   * ENTRY-SPEED-1: the asker wants to know which rows a list tells that an
   * engine gives, and shows no list: how many the list leaves out is not
   * counted, and the answer does not say it.
   */
  readonly rowsAlone?: true;
}

export interface DiaryAsk {
  readonly windowQueryId: string;
  readonly company: string;
  readonly resourceIds: readonly string[];
  readonly slotIds: readonly string[];
  readonly date: string;
  readonly days: number;
  readonly cursor: string | null;
}
export interface DiaryAnswer {
  readonly page: ResourceWindowPage;
  /** This person is told whose bookings they are; else they are only taken. */
  readonly named: boolean;
}
/**
 * A condition every record of the answer meets: one a query or the policy
 * states, or READ-SCOPE-1, that it is the signed-in person's own.
 */
export type AppliedFilterPlan = QueryFilterLoweringPlan | OwnRecordsPlan;

export interface SemanticQueryExecutionRequest {
  readonly sharedCompany?: string;
  /** SHOP-PLAN-1: reads one page of a released booking diary as this very
   * request, with every check that read has. Only for a `plannedWork` view. */
  readonly readDiary?: (ask: DiaryAsk) => Promise<DiaryAnswer | null>;
  readonly windowAuthority?: { owner: boolean; detail: boolean };
  /** SCREENS-JOIN-1: the order the rows of a timeline stand in: their own
   * list's, without a field that is kept back from this person. */
  readonly resourceOrder?: ReturnType<typeof ownListOrder>;
  /** SCREENS-JOIN-1: what a bar waits for is not for this person to know. */
  readonly awaitedWithheld?: true;
  readonly arguments: ImmutableJsonValue;
  readonly companyListScope?: Readonly<{
    legalEntityIds: readonly string[];
    policyVersion: string;
  }>;
  readonly context: TrustedRequestContext;
  readonly definition: RegisteredQueryDefinition;
  readonly filterPlans: readonly AppliedFilterPlan[];
  readonly legalEntityReadScope: LegalEntityReadScope | null;
  readonly list: AuthorizedSharedListRequest | null;
  readonly mapGroupRead?: {
    readonly queryId: string;
    readonly targetEntityId: string;
    readonly filterPlans: readonly QueryFilterLoweringPlan[];
    readonly parameterValues: Readonly<Record<string, ImmutableJsonValue>>;
    readonly companyListIds?: readonly string[];
  };
  readonly parameterValues: Readonly<Record<string, ImmutableJsonValue>>;
  /** ADR-0094: a get's on-read totals, authorized or withheld per request. */
  readonly rollups?: AuthorizedRollups;
  readonly besides?: readonly string[];
  readonly openTotal?: OpenTotalAsk;
  /** TOTALS-LINE-1: totals worked out over the reader's own records alone. */
  readonly ownTotals?: OwnRecords;
  /**
   * READ-SCOPE-1: the types of which the person sees only their own records:
   * a link the get is asked to state tells nothing of another one.
   */
  readonly ownRecords?: OwnRecords;
  readonly view: IssuedRequestRuntimeView;
}

export interface SemanticAggregateQueryExecutionRequest {
  readonly arguments: ImmutableJsonValue;
  readonly context: TrustedRequestContext;
  readonly definition: RegisteredAggregateQueryDefinition;
  readonly filterPlans: readonly AppliedFilterPlan[];
  readonly legalEntityReadScope: LegalEntityReadScope | null;
  readonly list: AuthorizedSharedListRequest | null;
  readonly parameterValues: Readonly<Record<string, ImmutableJsonValue>>;
  readonly view: IssuedRequestRuntimeView;
}

export interface QueryPolicyNarrowingRequest {
  readonly arguments: ImmutableJsonValue;
  readonly definition: RegisteredSemanticQueryDefinition;
  readonly view: IssuedRequestRuntimeView;
}

/** A future policy authority may contribute only another validated narrowing. */
export interface QueryPolicyNarrowingGateway {
  narrow(request: QueryPolicyNarrowingRequest): Promise<unknown>;
}

export interface GroupedExecution {
  view: IssuedRequestRuntimeView;
  report: RegisteredReport;
  input: ReportRequest;
  maximumFacts: number;
  filterPlans: readonly QueryFilterLoweringPlan[];
  /** v2: the issued live narrowing of each declared link target, by index. */
  linkFilterPlans?: readonly (readonly QueryFilterLoweringPlan[] | null)[];
  scope: LegalEntityReadScope;
  remaining: () => number;
  /** BOOKS-REPORT-1: the reads of this person, for an engine's own rows. */
  queries: SemanticQueryGateway;
  /** BOOKS-REPORT-1: what it reads; null: that is not there any more. Absent
   * for every other report. */
  reads?: SourceReport | null;
}
export interface OpenItemDetailExecution {
  view: IssuedRequestRuntimeView;
  scope: LegalEntityReadScope;
  binding: RegisteredOpenItemDetail;
  company: string;
  partyId: string | null;
  partyCompanyIds: readonly string[] | null;
  maximumFacts: number;
  remaining: () => number;
}
export interface SemanticQueryExecutor {
  /** READ-SCOPE-1: the record the signed-in person's account is linked to. */
  linkedRecord?(context: TrustedRequestContext): Promise<string | null>;
  executeOpenItemDetail?(
    request: OpenItemDetailExecution,
  ): Promise<OpenItemAccountsResult>;
  withReadSnapshot?<T>(work: () => Promise<T>): Promise<T>;
  executeGrouped?(request: GroupedExecution): Promise<ReportResult>;
  /** REPORT-OPENS-1: the records behind one figure of that run. */
  /** Whether an engine shows this person anything of what a report reads. */
  sourceReportReadable?(
    request: Pick<GroupedExecution, 'view' | 'queries'> & {
      readonly reads: SourceReport;
      readonly company: string;
    },
  ): Promise<boolean>;
  executeReportRecords?(
    request: GroupedExecution & Pick<ReportOpenRequest, 'figure' | 'offset'>,
  ): Promise<ReportRecordsResult>;
  /** BOOKS-ASK-1: what an engine lists, as somebody asks it in words. */
  executeSourceAsk?(
    request: Pick<GroupedExecution, 'view' | 'queries' | 'remaining'> & {
      readonly company: string;
      readonly reads: SourceReport;
      readonly parameters: Readonly<Record<string, unknown>>;
      readonly taking: SourceTaking;
    },
  ): Promise<SourceAskAnswer>;
  execute(
    request: SemanticQueryExecutionRequest,
  ): Promise<SemanticQueryResultEnvelope>;
  executeAggregate?(
    request: SemanticAggregateQueryExecutionRequest,
  ): Promise<SemanticAggregateResultEnvelope>;
  /**
   * G13 fix round 2 (B3): the gateway hands its query policy narrowing to its
   * executor when it is built, so a write's rule read of a total consults the
   * SAME narrowing the get withholds its totals under; no separate
   * setting can stay unset. Fix round 3: `null` states that the read ingress
   * configures none; an executor never told reads as narrowed (fail closed).
   */
  observeQueryPolicyNarrowing?(
    narrowing: QueryPolicyNarrowingGateway | null,
  ): void;
}

export interface SemanticQueryDenialRecorder {
  recordDenied(request: {
    readonly context: TrustedRequestContext;
    readonly policyVersion: string;
    readonly queryId: string;
    readonly view: IssuedRequestRuntimeView;
  }): Promise<void>;
}

/**
 * One read-ingress call, timed. `queryId` is null when the request was refused
 * before it named a query — a malformed envelope still cost the caller time,
 * and dropping those samples would quietly exclude the slowest refusals from
 * the ladder.
 */
export interface RegisteredQueryLatencyObservation {
  readonly durationMilliseconds: number;
  /** `refused` means the ingress threw; every returned envelope is answered. */
  readonly outcome: 'answered' | 'refused';
  readonly queryId: string | null;
}

/**
 * Injected rather than imported, for the same reason the predicate receipt
 * observer is: this package may not depend on the observability package, and a
 * read ingress that reached for a metrics singleton would be reaching across
 * that boundary. `monotonicMilliseconds` is a required part of the dependency
 * because AGENTS.md §6 forbids elapsed time from a wall clock, and because it
 * is what lets a timing test inject a controlled clock instead of sleeping.
 */
export interface RegisteredQueryLatencyInstrumentation {
  readonly monotonicMilliseconds: () => number;
  readonly observe: (observation: RegisteredQueryLatencyObservation) => void;
}

export class MalformedSemanticQueryRequestError extends Error {
  readonly code = 'MALFORMED_SEMANTIC_QUERY_REQUEST' as const;
  override readonly name = 'MalformedSemanticQueryRequestError';
}

export class MalformedPinnedQueryCatalogError extends Error {
  readonly code = 'MALFORMED_PINNED_QUERY_CATALOG' as const;
  override readonly name = 'MalformedPinnedQueryCatalogError';
}

export class MalformedQueryPolicyNarrowingError extends Error {
  readonly code = 'MALFORMED_QUERY_POLICY_NARROWING' as const;
  override readonly name = 'MalformedQueryPolicyNarrowingError';
}

export class SemanticQueryPolicyDeniedError extends Error {
  readonly code = 'SEMANTIC_QUERY_POLICY_DENIED' as const;
  override readonly name = 'SemanticQueryPolicyDeniedError';
  readonly pinnedReleaseContentHash: string;
  readonly pinnedReleaseId: string;
  readonly queryId: string;

  constructor(queryId: string, view: IssuedRequestRuntimeView) {
    super(
      `current policy denied query ${queryId} for pinned release ${view.release.releaseId}`,
    );
    this.queryId = queryId;
    this.pinnedReleaseContentHash = view.release.contentHash;
    this.pinnedReleaseId = view.release.releaseId;
  }
}

export class NoSuchRegisteredQueryError extends Error {
  readonly code = 'NO_SUCH_REGISTERED_QUERY' as const;
  override readonly name = 'NoSuchRegisteredQueryError';
  readonly pinnedReleaseContentHash: string;
  readonly pinnedReleaseId: string;
  readonly queryId: string;

  constructor(queryId: string, view: IssuedRequestRuntimeView) {
    super(
      `query ${queryId} is not registered in pinned release ${view.release.releaseId}`,
    );
    this.queryId = queryId;
    this.pinnedReleaseContentHash = view.release.contentHash;
    this.pinnedReleaseId = view.release.releaseId;
  }
}

export class UnsupportedSemanticAggregateQueryError extends Error {
  readonly code = 'SEMANTIC_AGGREGATE_UNSUPPORTED' as const;
  override readonly name = 'UnsupportedSemanticAggregateQueryError';
}

/** The most rows of an engine on one page, and in one file. */
export const SOURCE_LIST_PAGE = 100;
/** The most rows of an engine one file holds. */
export const SOURCE_LIST_EXPORT = 10_000;
/** SMART-LIST-1: reads a list over the rows of an engine. */
/** How many rows call for the person; not whole: there are at least so many. */
export interface SourceCount {
  readonly count: number;
  readonly whole: boolean;
}
export interface SourceListReader {
  /** Whether the person may do each of these acts, for what rests on an act. */
  readonly mayDo?: RestsAsker['mayDo'];
  /** Null: the person may be told nothing of it. */
  read(
    view: IssuedRequestRuntimeView,
    request: {
      readonly queryId: string;
      readonly company: string;
      readonly query: SharedListQueryRequest;
      /** What the list leaves out is not counted, nor said. */
      readonly rowsAlone?: true;
    },
  ): Promise<SemanticQueryResultEnvelope | null>;
  /** The columns that are kept from the person, null when all of it is. */
  /** The figures that are known for shown records only, for those of a page, by
   * record; asked once the page's own read is over. */
  shownFigures(
    view: IssuedRequestRuntimeView,
    engine: AuthorizedEngineFigures,
    records: readonly {
      readonly recordId: string;
      readonly revision: number;
    }[],
  ): Promise<ReadonlyMap<string, Readonly<Record<string, string | null>>>>;
  /** Asked of the engine of a figure that says it judges by itself. */
  mayFigure(
    view: IssuedRequestRuntimeView,
    figure: ProvidedFigure,
    company: string,
  ): Promise<boolean>;
  withheldColumns(
    view: IssuedRequestRuntimeView,
    sourceId: string,
    company: string,
  ): Promise<ReadonlySet<string> | null>;
  /** Whether any of it is theirs: it stops at the first part that is. */
  opens(
    view: IssuedRequestRuntimeView,
    sourceId: string,
    company: string,
  ): Promise<boolean>;
  /** Null: not known within the time. */
  count(
    view: IssuedRequestRuntimeView,
    sourceId: string,
    company: string,
    withinMs: number,
  ): Promise<SourceCount | null>;
}

/** Sole application read ingress for the request-pinned semantic contract. */
export type SemanticQueryReadModelExecutor = (request: {
  readonly view: IssuedRequestRuntimeView;
  readonly definition: RegisteredQueryDefinition;
  readonly arguments: ImmutableJsonValue;
  readonly result: SemanticQueryResultEnvelope;
  readonly gateway: SemanticQueryGateway;
}) => Promise<SemanticQueryResultEnvelope>;

export class SemanticQueryGateway {
  constructor(
    private readonly currentPolicy: CurrentPolicyGateway,
    private readonly executor: SemanticQueryExecutor | undefined = undefined,
    private readonly observePredicateReceipt:
      ((receipt: PredicateKernelReceipt) => void) | undefined = undefined,
    private readonly policyNarrowing:
      QueryPolicyNarrowingGateway | undefined = undefined,
    private readonly registeredQueryLatency:
      RegisteredQueryLatencyInstrumentation | undefined = undefined,
    private readonly denialRecorder:
      SemanticQueryDenialRecorder | undefined = undefined,
    private readonly readModels: Readonly<
      Record<string, SemanticQueryReadModelExecutor>
    > = {},
    /** BOOKS-REPORT-1: the sources of the release this gateway serves. */
    private readonly reportSources: () => EngineSourceIndex | null = () => null,
  ) {
    // G13 fix round 2 (B3): the get withholds its totals under this
    // narrowing; the executor's write-side rule read sees the same one.
    if (policyNarrowing)
      executor?.observeQueryPolicyNarrowing?.(policyNarrowing);
  }

  /**
   * Whether current policy would let this principal run the named query, asked
   * without running it: nothing is read, no denial is recorded and no scope is
   * issued. The boundary and per-query permissions `invoke` checks are
   * evaluated against an eligibility-only decision input that carries the
   * company scope, if any. `eligible` is not authority -- `invoke` decides
   * again against the submitted arguments. An unregistered query is
   * `ineligible`; a policy failure throws and the caller withholds the claim.
   */
  async previewEligibility(
    view: IssuedRequestRuntimeView,
    queryId: string,
    legalEntityId: string | null,
    /** `label`: the name a list joins to its rows, decided as that join is. */
    read: 'label' | 'query' = 'query',
    /**
     * SHARED-NAMES-1: the only fields the caller will show. When they are all
     * part of a shared name, a person who may see names is eligible.
     */
    fieldIds?: readonly string[],
  ): Promise<'eligible' | 'ineligible'> {
    assertRequestRuntimeView(view);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (!definition || definition.lifecycle !== 'active') return 'ineligible';
    for (const [permissionId, kind] of [
      [QUERY_BOUNDARY_PERMISSION_ID, 'semanticQueryPolicyInput'],
      [
        definition.permissionId,
        read === 'label'
          ? 'registeredSemanticListRelationPolicyInput'
          : isCompanyListQuery(definition)
            ? COMPANY_LIST_QUERY.policyInputKind
            : 'registeredSemanticQueryPolicyInput',
      ],
    ] as const) {
      const decision = await authorizeCurrentPolicy(
        this.currentPolicy,
        view,
        permissionId,
        Object.freeze({
          arguments: Object.freeze(
            legalEntityId === null ? {} : { legalEntityId },
          ),
          kind,
          queryId,
          requestId: view.requestId,
          schemaVersion: QUERY_POLICY_INPUT_VERSION,
        }),
      );
      if (
        decision.decision !== 'ALLOW' &&
        !(
          permissionId === definition.permissionId &&
          (showsSharedRecord(decision, definition, fieldIds ?? []) ||
            (fieldIds && showsNamesOnly(decision, definition, fieldIds)))
        )
      )
        return 'ineligible';
    }
    return 'eligible';
  }

  /**
   * SHARED-NAMES-1: whether the person sees only the names of this list or
   * record, and which of its fields those are; null when they may read it
   * whole or not at all. Advisory, like `previewEligibility`: nothing is read
   * and no denial is recorded. A page asks it to know what to leave out.
   */
  async previewNamesOnly(
    view: IssuedRequestRuntimeView,
    queryId: string,
  ): Promise<ReadonlySet<string> | null> {
    assertRequestRuntimeView(view);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (!definition || definition.lifecycle !== 'active') return null;
    const names = sharedNamesOf(definition);
    if (names.size === 0) return null;
    const decision = await authorizeCurrentPolicy(
      this.currentPolicy,
      view,
      definition.permissionId,
      Object.freeze({
        arguments: Object.freeze({}),
        kind: 'registeredSemanticQueryPolicyInput',
        queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
      }),
    );
    // ROLE-CHOICES-1: who sees the record whole does not see only its name.
    return !showsSharedRecord(decision, definition, []) &&
      showsNamesOnly(decision, definition, [])
      ? names
      : null;
  }

  /**
   * ROLE-CHOICES-1: the fields of this list or record that a tick shows to a
   * person who may read it by the tick alone; null: not by a tick. Advisory.
   */
  async previewSharedRecord(
    view: IssuedRequestRuntimeView,
    queryId: string,
  ): Promise<ReadonlySet<string> | null> {
    assertRequestRuntimeView(view);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      !definition ||
      definition.lifecycle !== 'active' ||
      !(await this.#seesSharedRecord(view, definition))
    )
      return null;
    return sharedRecordFieldIds(definition.sourceEntityId);
  }

  async invoke(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    executionContext: SemanticQueryExecutionContext = Object.freeze({}),
  ): Promise<SemanticQueryResultEnvelope> {
    const read = () =>
      this.#invoke(view, requestInput, 'records', executionContext);
    const timeline =
      isRecord(requestInput) &&
      isRecord(requestInput.arguments) &&
      'timelinePage' in requestInput.arguments;
    if (timeline && !this.executor?.withReadSnapshot)
      throw new Error('Timeline read snapshot unavailable.');
    const result = timeline
      ? await this.executor!.withReadSnapshot!(read)
      : await read();
    assertRecordResultEnvelope(result);
    return result;
  }

  /**
   * SHOP-PLAN-1: one page of a released booking diary, as an ordinary read of
   * that query by the same person: nothing is allowed here that the booking
   * calendar would refuse. Null: this person may not read it.
   */
  async #readDiary(
    view: IssuedRequestRuntimeView,
    ask: DiaryAsk,
  ): Promise<DiaryAnswer | null> {
    const q = registeredQueryFromPinnedView(view, ask.windowQueryId);
    const owner = q?.readModel?.queries.owner;
    const job = owner && registeredQueryFromPinnedView(view, owner.targetId);
    const field = job?.selections[0]?.fieldId;
    const label = q?.selections[0]?.fieldId;
    if (!q || !field || !label) return null;
    const detail = q.readModel!.queries.detail?.targetId;
    const scope = q.legalEntityScope;
    try {
      const result = await this.#invoke(
        view,
        {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: q.queryId,
          arguments: {
            ...(scope
              ? {
                  [scope.operand.parameterId]:
                    scope.cardinality === 'exactlyOne'
                      ? ask.company
                      : [ask.company],
                }
              : {}),
            resourceWindow: {
              company: ask.company,
              date: ask.date,
              days: ask.days,
              slots: [...ask.slotIds],
              resourceLabel: label,
              ownerFields: [field],
              filters: {},
              ids: [...ask.resourceIds],
              rows: 20,
              segments: WHOLE_PLAN_WINDOW_SEGMENTS,
              ...(ask.cursor ? { cursor: ask.cursor } : {}),
            },
          },
        },
        'records',
        Object.freeze({ wholePlanDiary: true as const }),
      );
      assertRecordResultEnvelope(result);
      if (result.outcome !== 'exact' || !result.resourceWindow) return null;
      return {
        page: result.resourceWindow,
        named:
          detail !== undefined &&
          (await this.previewEligibility(view, detail, ask.company)) ===
            'eligible',
      };
    } catch (error) {
      if (
        error instanceof SemanticQueryPolicyDeniedError ||
        (error instanceof Error &&
          (error.message.includes('booking.endpointUnavailable') ||
            String((error.cause as Error | undefined)?.message).includes(
              'booking.endpointUnavailable',
            )))
      )
        return null;
      throw error;
    }
  }

  async #authorizeMapGroup(
    view: IssuedRequestRuntimeView,
    queryId: string,
    window: unknown,
    company: string,
  ): Promise<SemanticQueryExecutionRequest['mapGroupRead']> {
    if (!isRecord(window) || window.companyId !== company) return;
    const payload = view.projections.surface.payload;
    if (!isRecord(payload) || !Array.isArray(payload.surfaces)) return;
    const surface = payload.surfaces.find(
      (s: unknown) =>
        isRecord(s) &&
        s.surfaceId === window.surfaceId &&
        s.archetype === 'map' &&
        s.lifecycle === 'active',
    );
    if (!isRecord(surface)) return;
    const map = SurfaceMapSchema.safeParse(surface.map);
    if (
      !map.success ||
      map.data.revisionId !== window.revisionId ||
      map.data.body.listQueryId !== queryId
    )
      return;
    const group = map.data.body.group;
    if (group?.fieldType !== 'relation') return;
    const target = await this.#dependentAsRead(
      view,
      group.queryId,
      [group.titleFieldId],
      company,
    );
    if (
      !target ||
      target.queryType !== 'list' ||
      target.lifecycle !== 'active' ||
      target.tier !== 'q0' ||
      target.readModel ||
      !target.selections.some(
        (selection) => selection.fieldId === group.titleFieldId,
      ) ||
      inspectPredicateForExecution(target.filter).outcome !== 'accepted'
    )
      return;
    if (
      (await ownRecordsFor(this.currentPolicy, view, [company])).has(
        target.sourceEntityId,
      )
    )
      return;
    const scope = target.legalEntityScope;
    if (
      target.parameters?.some(
        (p) => p.parameterId !== scope?.operand.parameterId,
      )
    )
      return;
    const args = Object.freeze(
      scope
        ? {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }
        : {},
    );
    const companyList = isCompanyListQuery(target);
    const decision = await authorizeCurrentPolicy(
      this.currentPolicy,
      view,
      target.permissionId,
      {
        arguments: args,
        kind: companyList
          ? COMPANY_LIST_QUERY.policyInputKind
          : 'registeredSemanticQueryPolicyInput',
        queryId: target.queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
      },
    );
    if (decision.decision !== 'ALLOW') {
      await this.#recordDenied(view, target.queryId, decision.policyVersion);
      return;
    }
    if (decision.policyVersion !== view.entryPolicyVersion) return;
    const filterPlans = this.policyNarrowing
      ? [
          parsePolicyNarrowing(
            await this.policyNarrowing.narrow({
              definition: target,
              view,
              arguments: args,
            }),
            target,
          ),
        ]
      : [];
    return Object.freeze({
      queryId: target.queryId,
      targetEntityId: target.sourceEntityId,
      filterPlans: Object.freeze(filterPlans),
      parameterValues: bindQueryParameters(target, args),
      ...(companyList && {
        companyListIds: (
          decision.companyListLegalEntityIds ?? [company]
        ).filter((id) => id === company),
      }),
    });
  }

  /** BOOKS-REPORT-1: a report over an engine's rows, with what it reads as that is today;
   * null: it is not there any more, or the report is of another kind. */
  sourceReport(
    _view: IssuedRequestRuntimeView,
    report: RegisteredReport,
    /** TAX-BOXES-1: the rows behind this line of it, in its place. */
    lineId?: string,
    within?: Condition,
  ): Promise<SourceReport | null> {
    const choices = sourceChoicesOf(report);
    const sources = choices && this.reportSources();
    return Promise.resolve(
      sources ? openedSourceReport(sources, choices, lineId, within) : null,
    );
  }

  /** The released caller: the report is the release's own registration, and
   * its own query grant is one more dependency. */
  async #authorizeReport(
    view: IssuedRequestRuntimeView,
    queryId: string,
    company: string,
    exporting: boolean,
  ) {
    assertRequestRuntimeView(view);
    const registration = registeredReportFromPinnedView(view, queryId);
    if (!registration) return null;
    return this.authorizeReportBody(
      view,
      registration.report,
      company,
      exporting,
      registration.report.queryId,
    );
  }

  /**
   * RB-3a: the one authorization of a report body, for every caller (released
   * today; saved, ad hoc, card and scheduled runs later). The viewer must hold,
   * live and per request: the read of the list it reports on, `queryPermission`
   * (the report's own grant; required of every caller, a missing one throws
   * `ReportGrantMissingError`), every link's read (a group-only link may instead become a
   * Restricted group), every approved measure, the report permission of EVERY
   * field the body reads -- dimension, filter, measure, stored operand -- and
   * the export grant when exporting. A missing one withholds the whole report.
   */
  async authorizeReportBody(
    view: IssuedRequestRuntimeView,
    report: RegisteredReport,
    company: string,
    exporting: boolean,
    queryPermission: string,
  ) {
    assertRequestRuntimeView(view);
    if (!this.executor?.executeGrouped) return null;
    // PARTS-2: a report asks its permissions by themselves, so what it is over
    // is asked here: itself, its list and every list it links.
    if (
      [
        report.queryId,
        reportCollection(report).queryId,
        ...(report.links ?? []).map(({ queryId }) => queryId),
      ].some((id) => isAway(view, 'reads', id, [company])) ||
      reportAway(view, this.reportSources, sourceChoicesOf(report), company)
    )
      return null;
    // COST-HIDDEN-1: a report that reads an item's standard cost or an agreed
    // price, in a column, a sum, a group or a filter, is withheld whole.
    // BOOKS-REPORT-1: a report over an engine's rows asks each column by itself.
    if (
      !sourceChoicesOf(report) &&
      (
        await fieldsWithheldFrom(this.currentPolicy, view, report, undefined, [
          company,
        ])
      ).size
    )
      return null;
    const collection = reportCollection(report);
    const list = registeredQueryFromPinnedView(view, collection.queryId);
    if (
      !list ||
      list.queryType !== 'list' ||
      list.lifecycle !== 'active' ||
      list.sourceEntityId !== collection.entityId
    )
      return null;
    // READ-SCOPE-1: a report over records of which the person sees only their
    // own is withheld whole, never worked out from a part.
    const own = await ownRecordsFor(this.currentPolicy, view, [company]);
    if (
      [
        collection.entityId,
        ...(report.links ?? []).map(({ entityId }) => entityId),
      ].some((entityId) => own.has(entityId))
    )
      return null;
    const args = {
      legalEntityId: company,
      ...(list.legalEntityScope && {
        [list.legalEntityScope.operand.parameterId]: company,
      }),
    };
    const scope = await issueLegalEntityReadScope(this.currentPolicy, view, [
      company,
    ]);
    const dependencies = reportDependencies(report, {
      boundaryPermission: QUERY_BOUNDARY_PERMISSION_ID,
      listPermission: list.permissionId,
      queryPermission,
      exporting,
    });
    const linkLists: {
      target: RegisteredQueryDefinition;
      dimension: Extract<ReportDimension, { kind: 'link' }> | undefined;
      hidden: boolean;
      via: string;
    }[] = [];
    for (const [i, link] of (report.links ?? []).entries()) {
      const target = registeredQueryFromPinnedView(view, link.queryId);
      if (
        !target ||
        target.queryType !== 'list' ||
        target.lifecycle !== 'active' ||
        target.sourceEntityId !== link.entityId ||
        target.permissionId !== link.readPermissionId ||
        inspectPredicateForExecution(target.filter).outcome !== 'accepted'
      )
        return null;
      linkLists.push({
        target,
        dimension: dependencies.groupOnly[i],
        hidden: false,
        via: link.via.join('>'),
      });
    }
    if (
      exporting &&
      !report.revision.body.outputs.some((o) => o.kind === 'csv')
    )
      return null;
    // ROLE-CHOICES-1: a linked customer, item or location that a tick shows, for
    // the fields it shows; every such link of the report.
    const linkShown = (
      decision: CurrentPolicyDecision,
      permissionId: string,
    ): boolean => {
      if (permissionId === list.permissionId) return false;
      const through = linkLists.filter(
        ({ target }) => target.permissionId === permissionId,
      );
      return (
        through.length > 0 &&
        through.every(
          ({ target, via }) =>
            showsSharedRecord(
              decision,
              target,
              reportBodyFields(report)
                .filter((field) => (field.via ?? []).join('>') === via)
                .map((field) => field.fieldId),
            ) &&
            // Nor on from it through a link the company added to it.
            linkLists.every(
              (further) =>
                !further.via.startsWith(`${via}>`) ||
                sharedRecordRelationIds(target.sourceEntityId).has(
                  further.via.slice(via.length + 1).split('>')[0]!,
                ),
            ),
        )
      );
    };
    for (const permissionId of dependencies.required) {
      const decision = await authorizeCurrentPolicy(
        this.currentPolicy,
        view,
        permissionId,
        {
          arguments: args,
          queryId: report.queryId,
          kind:
            permissionId === QUERY_BOUNDARY_PERMISSION_ID
              ? 'semanticQueryPolicyInput'
              : 'registeredSemanticQueryPolicyInput',
          requestId: view.requestId,
          schemaVersion: QUERY_POLICY_INPUT_VERSION,
        },
      );
      if (
        (decision.decision !== 'ALLOW' && !linkShown(decision, permissionId)) ||
        decision.policyVersion !== view.entryPolicyVersion
      )
        return null;
    }
    for (const link of linkLists) {
      if (!link.dimension) continue;
      for (const permissionId of [
        link.target.permissionId,
        reportColumnPermission(link.dimension.fieldId),
      ]) {
        const decision = await authorizeCurrentPolicy(
          this.currentPolicy,
          view,
          permissionId,
          {
            arguments: {
              ...(link.target.legalEntityScope && {
                [link.target.legalEntityScope.operand.parameterId]: company,
              }),
            },
            kind:
              isCompanyListQuery(link.target) &&
              permissionId === link.target.permissionId
                ? COMPANY_LIST_QUERY.policyInputKind
                : 'registeredSemanticQueryPolicyInput',
            queryId: link.target.queryId,
            requestId: view.requestId,
            schemaVersion: QUERY_POLICY_INPUT_VERSION,
          },
        );
        if (
          (decision.decision !== 'ALLOW' &&
            !(
              permissionId === link.target.permissionId &&
              showsSharedRecord(decision, link.target, [link.dimension.fieldId])
            )) ||
          (decision.companyListLegalEntityIds &&
            !decision.companyListLegalEntityIds.includes(company))
        ) {
          link.hidden = true;
          break;
        }
        if (decision.policyVersion !== view.entryPolicyVersion) return null;
      }
    }
    return { report, list, args, scope, linkLists };
  }

  async authorizeOpenItemDetail(
    view: IssuedRequestRuntimeView,
    queryId: string,
    company: string,
  ) {
    assertRequestRuntimeView(view);
    const catalog = view.projections.query.payload;
    if (
      !isRecord(catalog) ||
      !Array.isArray(catalog.openItemDetails) ||
      !this.executor?.executeOpenItemDetail
    )
      return null;
    const binding = (
      catalog.openItemDetails as unknown as RegisteredOpenItemDetail[]
    ).find((r) => r.queryId === queryId);
    if (!binding) return null;
    const scope = await issueLegalEntityReadScope(this.currentPolicy, view, [
      company,
    ]);
    const inputs = [
      {
        queryId: binding.population.partyQueryId,
        entityId: binding.population.counterpartyEntityId,
        fields: [binding.population.titleFieldId],
        party: true,
      },
      ...binding.sources.map((s) => ({
        queryId: s.queryId,
        entityId: s.item.entityId,
        fields: s.fieldIds,
        party: false,
      })),
    ];
    const read = await this.#authorizeWholeLists(view, inputs, company, [
      queryId,
    ]);
    if (!read) return null;
    const { maximumFacts, partyCompanyIds } = read;
    return { binding, scope, maximumFacts, partyCompanyIds };
  }

  /**
   * AGEING-STATEMENTS-1: the whole receivable or payable ledger of one
   * company. It asks for nothing new: a person sees it when they may already
   * open the ordinary, unfiltered list of every record type it adds up (the
   * items, the applications between them, and their counterparties). One
   * list withheld, filtered or narrowed withholds the whole answer, because a
   * total without it would be wrong and would hint at what is hidden.
   *
   * Where the release also declares the X38 account list of the same
   * counterparties, that list's own check, one report permission per amount
   * included, decides here too: the page never shows a total it refuses.
   */
  async authorizeOpenItemLedger(
    view: IssuedRequestRuntimeView,
    ledger: OpenItemLedgerBinding,
    company: string,
  ) {
    assertRequestRuntimeView(view);
    const scope = await issueLegalEntityReadScope(this.currentPolicy, view, [
      company,
    ]);
    const catalog = view.projections.query.payload;
    const details = (isRecord(catalog) && Array.isArray(catalog.openItemDetails)
      ? catalog.openItemDetails
      : []) as unknown as RegisteredOpenItemDetail[];
    const visible: (readonly string[] | null)[] = [];
    for (const { population, sources } of ledger.populations) {
      const same = details.filter(
        (d) =>
          d.population.direction === population.direction &&
          d.population.counterpartyEntityId === population.counterpartyEntityId,
      );
      let shown = !same.length;
      for (const { queryId } of same)
        shown ||= !!(await this.authorizeOpenItemDetail(
          view,
          queryId,
          company,
        ));
      if (!shown) return null;
      const read = await this.#authorizeWholeLists(
        view,
        [
          {
            queryId: population.partyQueryId,
            entityId: population.counterpartyEntityId,
            fields: [],
            party: true,
          },
          ...sources.map((s) => ({
            queryId: s.queryId,
            entityId: s.item.entityId,
            fields: [],
            party: false,
          })),
          ...ledger.applications.map((a) => ({
            queryId: a.queryId,
            entityId: a.entityId,
            fields: [],
            party: false,
          })),
        ],
        company,
        [],
      );
      if (!read) return null;
      visible.push(read.partyCompanyIds);
    }
    return { scope, visible };
  }

  /**
   * SERVICE-DUE-1: whether a person may already open the ordinary, whole list
   * of every named type in one company. Asks for nothing new and reads no
   * record; an answer worked out over all of them is shown only then.
   */
  async authorizeWholeTypes(
    view: IssuedRequestRuntimeView,
    lists: readonly { readonly queryId: string; readonly entityId: string }[],
    company: string,
  ) {
    assertRequestRuntimeView(view);
    const scope = await issueLegalEntityReadScope(this.currentPolicy, view, [
      company,
    ]);
    const read = await this.#authorizeWholeLists(
      view,
      lists.map((list) => ({ ...list, fields: [], party: false })),
      company,
      [],
    );
    return read && { scope };
  }

  /**
   * FIRST-PAGE-1: as `authorizeWholeTypes`, for one type, but a person kept to
   * their own records is answered with the conditions that keep them to those.
   * Whoever asks puts every condition into the statement.
   */
  async authorizeOwnOrWholeType(
    view: IssuedRequestRuntimeView,
    list: { readonly queryId: string; readonly entityId: string },
    company: string,
  ) {
    assertRequestRuntimeView(view);
    const scope = await issueLegalEntityReadScope(this.currentPolicy, view, [
      company,
    ]);
    const own =
      (await ownRecordsFor(this.currentPolicy, view, [company])).get(
        list.entityId,
      ) ?? [];
    const read = await this.#authorizeWholeLists(
      view,
      [{ ...list, fields: [], party: false }],
      company,
      [],
      own.length > 0,
    );
    return read && { scope, own };
  }

  /** Every list, whole, by its own grants plus `own`; null withholds all. */
  async #authorizeWholeLists(
    view: IssuedRequestRuntimeView,
    inputs: readonly {
      readonly queryId: string;
      readonly entityId: string;
      readonly fields: readonly string[];
      readonly party: boolean;
    }[],
    company: string,
    own: readonly string[],
    /** The caller itself keeps the person to their own records. */
    keptToOwn = false,
  ) {
    let partyCompanyIds: readonly string[] | null = null;
    let maximumFacts: number = REPORT_READER_POLICY.facts;
    const restricted = await ownRecordsFor(this.currentPolicy, view, [company]);
    if (!keptToOwn && inputs.some(({ entityId }) => restricted.has(entityId)))
      return null;
    for (const input of inputs) {
      const list = registeredQueryFromPinnedView(view, input.queryId);
      if (
        !list ||
        list.queryType !== 'list' ||
        list.tier !== 'q0' ||
        list.readModel ||
        list.lifecycle !== 'active' ||
        list.sourceEntityId !== input.entityId ||
        inspectPredicateForExecution(list.filter).outcome !== 'accepted' ||
        (!input.party && list.legalEntityScope?.cardinality !== 'exactlyOne')
      )
        return null;
      const args = {
        legalEntityId: company,
        ...(list.legalEntityScope && {
          [list.legalEntityScope.operand.parameterId]: company,
        }),
      };
      const permissions = [
        list.permissionId,
        ...input.fields.map(reportColumnPermission),
        ...(input.party ? [QUERY_BOUNDARY_PERMISSION_ID, ...own] : []),
      ];
      for (const permissionId of permissions) {
        const decision = await authorizeCurrentPolicy(
          this.currentPolicy,
          view,
          permissionId,
          {
            arguments: args,
            queryId: list.queryId,
            requestId: view.requestId,
            schemaVersion: QUERY_POLICY_INPUT_VERSION,
            kind:
              permissionId === QUERY_BOUNDARY_PERMISSION_ID
                ? 'semanticQueryPolicyInput'
                : input.party &&
                    permissionId === list.permissionId &&
                    isCompanyListQuery(list)
                  ? COMPANY_LIST_QUERY.policyInputKind
                  : 'registeredSemanticQueryPolicyInput',
          },
        );
        if (
          decision.decision !== 'ALLOW' ||
          decision.policyVersion !== view.entryPolicyVersion
        )
          return null;
        if (input.party && permissionId === list.permissionId)
          partyCompanyIds = decision.companyListLegalEntityIds ?? null;
      }
      if (this.policyNarrowing) {
        const { root } = parsePolicyNarrowing(
          await this.policyNarrowing.narrow({
            view,
            definition: list,
            arguments: args,
          }),
          list,
        );
        if (
          inspectPredicateForExecution({
            ...root,
            schemaVersion: list.filter.schemaVersion,
          }).outcome !== 'accepted'
        )
          return null;
      }
      if (!input.party)
        maximumFacts = Math.min(maximumFacts, list.maximumResultCount);
    }
    return { maximumFacts, partyCompanyIds };
  }

  /** A whole-population read refuses a filtered or narrowed collection. Even
   * the existence or amount of a withheld credit cannot enter the answer. */
  async invokeOpenItemDetail(
    view: IssuedRequestRuntimeView,
    queryId: string,
    company: string,
    partyId: string | null = null,
  ): Promise<OpenItemAccountsResult> {
    assertRequestRuntimeView(view);
    const deadline = performance.now() + REPORT_READER_POLICY.deadlineMs;
    const remaining = () => {
      const ms = Math.floor(deadline - performance.now());
      if (ms <= 0) throw new Error('REPORT_DEADLINE');
      return ms;
    };
    return requestDeadline.run(remaining, async () => {
      try {
        const authorized = await this.authorizeOpenItemDetail(
          view,
          queryId,
          company,
        );
        if (!authorized || !this.executor?.executeOpenItemDetail)
          return { kind: 'unavailable' };
        return await this.executor.executeOpenItemDetail({
          ...authorized,
          partyId,
          view,
          company,
          remaining,
        });
      } catch (error) {
        return {
          kind:
            error instanceof Error &&
            (error.message === 'REPORT_DEADLINE' ||
              ('code' in error && error.code === '57014'))
              ? 'narrow'
              : 'unavailable',
        };
      }
    });
  }

  async previewReport(
    view: IssuedRequestRuntimeView,
    queryId: string,
    company: string,
    exporting = false,
  ): Promise<boolean> {
    try {
      const registration = registeredReportReadModelFromPinnedView(
        view,
        queryId,
      );
      if (registration)
        return (
          !exporting &&
          registration.profile === OPEN_ITEM_AGING_PROFILE &&
          !!(await this.authorizeOpenItemDetail(
            view,
            registration.sourceQueryId,
            company,
          ))
        );
      const authorized = await this.#authorizeReport(
        view,
        queryId,
        company,
        exporting,
      );
      if (!authorized || !sourceChoicesOf(authorized.report))
        return !!authorized;
      const reads = await this.sourceReport(view, authorized.report);
      // One that reads nothing any more is still found, to be taken off.
      return (
        reads === null ||
        (await this.executor?.sourceReportReadable?.({
          view,
          reads,
          company,
          queries: this,
        })) === true
      );
    } catch {
      return false;
    }
  }

  /** One authorized run of a released report, with every live narrowing. */
  async #reportRun(
    view: IssuedRequestRuntimeView,
    req: ReportRequest,
    remaining: () => number,
  ): Promise<GroupedExecution | { kind: 'unavailable' | 'narrow' }> {
    const authorized = await this.#authorizeReport(
      view,
      req.queryId,
      req.company,
      !!req.export,
    );
    if (!authorized || !this.executor?.executeGrouped)
      return { kind: 'unavailable' };
    const { list, report, scope, args, linkLists } = authorized;
    remaining();
    if (
      !Number.isSafeInteger(req.pageSize) ||
      req.pageSize < 1 ||
      req.pageSize > REPORT_READER_POLICY.page ||
      // An engine's rows have days of their own; the run checks those.
      (!sourceChoicesOf(report) && !validReportParameters(report, req))
    )
      return { kind: 'narrow' };
    const filterPlans: QueryFilterLoweringPlan[] = [];
    // Slice 1 accepts a generated Q0 collection only. Its literal row filter
    // and the provider's live narrowing both apply to the authorized facts.
    if (inspectPredicateForExecution(list.filter).outcome !== 'accepted')
      return { kind: 'unavailable' };
    if (this.policyNarrowing)
      filterPlans.push(
        parsePolicyNarrowing(
          await this.policyNarrowing.narrow({
            definition: list,
            view,
            arguments: args,
          }),
          list,
        ),
      );
    const linkFilterPlans: (QueryFilterLoweringPlan[] | null)[] = [];
    for (const { target, hidden } of linkLists) {
      if (hidden) {
        linkFilterPlans.push(null);
        continue;
      }
      const plans: QueryFilterLoweringPlan[] = [];
      if (this.policyNarrowing)
        plans.push(
          parsePolicyNarrowing(
            await this.policyNarrowing.narrow({
              definition: target,
              view,
              arguments: {
                legalEntityId: req.company,
                ...(target.legalEntityScope && {
                  [target.legalEntityScope.operand.parameterId]: req.company,
                }),
              },
            }),
            target,
          ),
        );
      linkFilterPlans.push(plans);
    }
    return {
      view,
      report,
      input: req,
      ...(linkLists.length > 0 && { linkFilterPlans }),
      maximumFacts: Math.min(
        list.maximumResultCount,
        req.export
          ? (list.exportMaximumResultCount ?? list.maximumResultCount)
          : Infinity,
      ),
      filterPlans,
      scope,
      remaining,
      queries: this,
      ...(sourceChoicesOf(report) && {
        reads: await this.sourceReport(
          view,
          report,
          askedLine(req.parameters),
          req.within,
        ),
      }),
    };
  }

  /**
   * REPORT-OPENS-1: the records a figure of a report adds up. The report's own
   * authorization stands before it, whole: who may not read the figure learns
   * nothing here. Then the reading of one record is asked of live policy. A
   * line opens the paper it stands on, so that paper's read is asked.
   */
  async invokeReportRecords(
    view: IssuedRequestRuntimeView,
    req: ReportOpenRequest,
  ): Promise<ReportRecordsResult> {
    assertRequestRuntimeView(view);
    const now =
      this.registeredQueryLatency?.monotonicMilliseconds ??
      (() => performance.now());
    const deadline = now() + REPORT_READER_POLICY.deadlineMs;
    const parentDeadline = requestDeadline.getStore();
    const remaining = () => {
      const ms = Math.min(parentDeadline?.() ?? Infinity, deadline - now());
      if (ms <= 0) throw new Error('REPORT_DEADLINE');
      return Math.max(1, Math.floor(ms));
    };
    return requestDeadline.run(
      () => Math.min(REPORT_READER_POLICY.statementMs, remaining()),
      async () => {
        try {
          const { figure, offset, ...input } = req;
          const run = await this.#reportRun(view, input, remaining);
          if ('kind' in run) return run;
          if (!this.executor?.executeReportRecords)
            return { kind: 'unavailable' };
          const opens = reportOpensEntity(run.report);
          const get = `${opens.replace(':entity.', ':query.')}_get`;
          if (
            registeredQueryFromPinnedView(view, get)?.sourceEntityId !==
              opens ||
            (await this.previewEligibility(view, get, req.company)) !==
              'eligible'
          )
            return { kind: 'recordsHidden' };
          return await this.executor.executeReportRecords({
            ...run,
            figure,
            offset,
          });
        } catch (error) {
          return error instanceof Error &&
            (error.message === 'REPORT_DEADLINE' ||
              ('code' in error && error.code === '57014'))
            ? { kind: 'narrow' }
            : { kind: 'unavailable' };
        }
      },
    );
  }

  async invokeGrouped(
    view: IssuedRequestRuntimeView,
    req: ReportRequest,
  ): Promise<ReportResult> {
    assertRequestRuntimeView(view);
    const now =
      this.registeredQueryLatency?.monotonicMilliseconds ??
      (() => performance.now());
    const deadline = now() + REPORT_READER_POLICY.deadlineMs;
    const parentDeadline = requestDeadline.getStore();
    const remaining = () => {
      const ms = Math.min(parentDeadline?.() ?? Infinity, deadline - now());
      if (ms <= 0) throw new Error('REPORT_DEADLINE');
      return Math.max(1, Math.floor(ms));
    };
    return requestDeadline.run(
      () => Math.min(REPORT_READER_POLICY.statementMs, remaining()),
      async () => {
        try {
          const registration = registeredReportReadModelFromPinnedView(
            view,
            req.queryId,
          );
          if (registration) {
            if (registration.profile !== OPEN_ITEM_AGING_PROFILE)
              return { kind: 'unavailable' };
            if (
              req.export ||
              !req.parameters ||
              Object.keys(req.parameters).length
            )
              return { kind: 'unavailable' };
            if (
              !Number.isSafeInteger(req.pageSize) ||
              req.pageSize < 1 ||
              req.pageSize > REPORT_READER_POLICY.page
            )
              return { kind: 'narrow' };
            const detail = await this.invokeOpenItemDetail(
              view,
              registration.sourceQueryId,
              req.company,
            );
            if (detail.kind !== 'accounts') return detail;
            const snapshot = detail.aging;
            return groupedReportPage(
              view,
              req,
              snapshot,
              REPORT_READER_POLICY,
              {
                coverage: detail.coverage,
                dimensionLabels: ['Customer'],
                dimensionTypes: ['text'],
                measureLabels: snapshot.measureLabels,
                revisionId: view.release.releaseId,
                optionLabels: null,
              },
            );
          }
          const run = await this.#reportRun(view, req, remaining);
          return 'kind' in run
            ? run
            : await this.executor!.executeGrouped!(run);
        } catch (error) {
          if (
            error instanceof Error &&
            (error.message === 'REPORT_DEADLINE' ||
              ('code' in error && error.code === '57014'))
          )
            return { kind: 'narrow' };
          return { kind: 'unavailable' };
        }
      },
    );
  }

  /** BOOKS-ASK-1: what a report or a list of an engine is asked with. All goes
   * through the run of a person's report, which asks the rights. */
  #sourceHost(
    view: IssuedRequestRuntimeView,
    company: string,
  ): SourceAnswerHost {
    const now =
      this.registeredQueryLatency?.monotonicMilliseconds ??
      (() => performance.now());
    const readable = async (reads: SourceReport) =>
      (await this.executor?.sourceReportReadable?.({
        view,
        reads,
        company,
        queries: this,
      })) === true;
    return {
      view,
      // PARTS-2: what this company does not have is not named, nor said to be kept.
      sources: sourcesHere(view, this.reportSources(), company),
      mayReport: (queryId) => this.previewReport(view, queryId, company),
      mayWhole: async (queryId) => {
        const report = await this.#authorizeReport(
          view,
          queryId,
          company,
          false,
        ).catch(() => null);
        return !!report && report.linkLists.every(({ hidden }) => !hidden);
      },
      treeLists: () => openTreeLists(this.askRests(view, company), view),
      readable,
      typed: async (one, text) => {
        const query = parseSharedListArguments(
          typedRowsAsked(one, text, SOURCE_LIST_PAGE),
          {
            declaredParameterIds: [],
            exportMaximumResultCount: SOURCE_LIST_EXPORT,
            maximumResultCount: SOURCE_LIST_PAGE,
            queryId: one.sourceId,
          },
        );
        const read =
          query &&
          (await this.#sources?.read(view, {
            queryId: one.sourceId,
            company,
            query,
          }));
        if (!read) return null;
        const { listCoverage: told } = requireSharedListResult(read);
        const kept = await this.previewSourceColumns(
          view,
          one.sourceId,
          company,
        );
        return {
          rows: read.records.map(({ recordId, values }) => ({
            rowId: recordId,
            values: values as Readonly<Record<string, string | null>>,
          })),
          count: told.totalCount,
          kept: [...(kept ?? [])],
          today: told.on?.day ?? '',
          more: told.more === true,
          unread: told.unread ?? [],
          said: told.untold ?? null,
        };
      },
      grouped: (queryId, parameters, cursor) =>
        this.invokeGrouped(view, {
          queryId,
          company,
          parameters,
          pageSize: REPORT_READER_POLICY.page,
          ...(cursor !== undefined && { cursor }),
        }),
      run: (reads, parameters, taking) => {
        const deadline = now() + REPORT_READER_POLICY.deadlineMs;
        const outer = requestDeadline.getStore();
        const remaining = () => {
          const ms = Math.min(outer?.() ?? Infinity, deadline - now());
          if (ms <= 0) throw new Error('REPORT_DEADLINE');
          return Math.max(1, Math.floor(ms));
        };
        return requestDeadline.run(
          () => Math.min(REPORT_READER_POLICY.statementMs, remaining()),
          async (): Promise<SourceAskAnswer> => {
            if (!this.executor?.executeSourceAsk)
              return { kind: 'unavailable' };
            try {
              return await this.executor.executeSourceAsk({
                view,
                company,
                reads,
                parameters,
                taking,
                queries: this,
                remaining,
              });
            } catch (error) {
              if (
                error instanceof Error &&
                (error.message === 'REPORT_DEADLINE' ||
                  ('code' in error && error.code === '57014'))
              )
                return { kind: 'narrow' };
              throw error;
            }
          },
        );
      },
    };
  }
  /** Null: the company's design has nothing by this name. */
  async invokeSource(
    view: IssuedRequestRuntimeView,
    request: SourceQuestion & { readonly company: string },
  ): Promise<SourceAnswer | null> {
    assertRequestRuntimeView(view);
    return answerSource(this.#sourceHost(view, request.company), request);
  }
  /** The reports and sources this person may ask here, for a map. */
  async askableSources(
    view: IssuedRequestRuntimeView,
    company: string,
  ): ReturnType<typeof askable> {
    assertRequestRuntimeView(view);
    return askable(this.#sourceHost(view, company));
  }
  /** What can be asked of one, by its columns; null: nothing by this name, or
   * it is not this person's to read. */
  async describeSource(
    view: IssuedRequestRuntimeView,
    queryId: string,
    company: string,
  ): Promise<ReturnType<typeof sourceContract>> {
    assertRequestRuntimeView(view);
    const host = this.#sourceHost(view, company);
    return (await mayAsk(host, queryId)) ? sourceContract(host, queryId) : null;
  }

  /** Whether this person may read ALL that a report, an engine's or the records of
   * a list are worked out from: a figure of it may then be told them. */
  async seesSource(
    view: IssuedRequestRuntimeView,
    queryId: string,
    company: string,
  ): ReturnType<typeof seesWhole> {
    assertRequestRuntimeView(view);
    return seesWhole(
      this.#sourceHost(view, company),
      this.askRests(view, company),
      queryId,
    );
  }

  async invokeAggregate(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    executionContext: SemanticQueryExecutionContext = Object.freeze({}),
  ): Promise<SemanticAggregateResultEnvelope> {
    const result = await this.#invoke(
      view,
      requestInput,
      'aggregate',
      executionContext,
    );
    assertAggregateResultEnvelope(result);
    return result;
  }

  /**
   * The timing seam. It wraps the whole ingress rather than the executor call,
   * because policy authorization, catalog resolution and scope issuance are all
   * latency the user waited through, and a band measured from the executor
   * inward would grade a faster operation than the one that happened.
   */
  async #invoke(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    expectedResult: 'aggregate' | 'records',
    executionContext: SemanticQueryExecutionContext,
  ): Promise<SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope> {
    const instrumentation = this.registeredQueryLatency;
    if (!instrumentation) {
      return this.#answer(view, requestInput, expectedResult, executionContext);
    }
    const named: MutableQueryName = { queryId: null };
    const startedAt = readMonotonicSafely(instrumentation);
    const record = (outcome: 'answered' | 'refused'): void => {
      const endedAt = readMonotonicSafely(instrumentation);
      observeRegisteredQueryLatencySafely(instrumentation, {
        durationMilliseconds:
          startedAt === null || endedAt === null
            ? Number.NaN
            : endedAt - startedAt,
        outcome,
        queryId: named.queryId,
      });
    };
    try {
      const result = await this.#answer(
        view,
        requestInput,
        expectedResult,
        executionContext,
        named,
      );
      record('answered');
      return result;
    } catch (error) {
      record('refused');
      throw error;
    }
  }

  #sources: SourceListReader | undefined;
  /** SMART-LIST-1: who reads lists over the rows of an engine. */
  listSourcesWith(reader: SourceListReader): void {
    this.#sources = reader;
  }

  /** The columns of an engine that are kept from the person, null when all of
   * it is. A page leaves out what would show or go by one of them. */
  async previewSourceColumns(
    view: IssuedRequestRuntimeView,
    sourceId: string,
    company: string,
  ): Promise<ReadonlySet<string> | null> {
    assertRequestRuntimeView(view);
    return (
      (await this.#sources?.withheldColumns(view, sourceId, company)) ?? null
    );
  }

  /** Whether any row of an engine can be theirs, for a menu. */
  async previewSourceOpens(
    view: IssuedRequestRuntimeView,
    sourceId: string,
    company: string,
  ): Promise<boolean> {
    assertRequestRuntimeView(view);
    return (await this.#sources?.opens(view, sourceId, company)) ?? false;
  }

  /** How many rows of an engine there are for this person, without them. Each
   * part is counted by a read of its own, under current policy. */
  async countSource(
    view: IssuedRequestRuntimeView,
    sourceId: string,
    company: string,
    withinMs: number,
  ): Promise<SourceCount | null> {
    assertRequestRuntimeView(view);
    return (
      (await this.#sources?.count(view, sourceId, company, withinMs)) ?? null
    );
  }

  /** Of the figures these IDs name, those that are kept from the person or are
   * not there. A page leaves out what would show or go by one of them. */
  async previewFigures(
    view: IssuedRequestRuntimeView,
    figureIds: readonly string[],
    company: string,
  ): Promise<ReadonlySet<string>> {
    assertRequestRuntimeView(view);
    const allowed = new Set(
      (await this.#allowedFigures(view, figureIds, company)).map(
        ({ figure }) => figure.figureId,
      ),
    );
    return new Set(figureIds.filter((id) => !allowed.has(id)));
  }

  async #allowedFigures(
    view: IssuedRequestRuntimeView,
    figureIds: readonly string[],
    company: string,
    ofTypeId?: string,
  ): Promise<AuthorizedEngineFigures['figures']> {
    const asked = new Set(figureIds);
    const declared = (view.engines?.figures ?? []).filter(
      (figure) =>
        asked.has(figure.figureId) &&
        (ofTypeId === undefined || figure.ofTypeId === ofTypeId),
    );
    const ask = restsAsker(this.#asksRests(), view, company);
    const allowed = [];
    for (const figure of declared) {
      if (isAway(view, 'reads', figure.figureId, [company])) continue;
      const may = await ask(figure.rests);
      if (
        may &&
        figure.judged &&
        !(await this.#sources?.mayFigure(view, figure, company))
      )
        continue;
      if (may) allowed.push({ figure, own: may.own, hidden: may.hidden });
    }
    return allowed;
  }

  /** What the person may have of the figures a list names, in its company. */
  async #engineFigures(
    view: IssuedRequestRuntimeView,
    definition: RegisteredQueryDefinition,
    query: SharedListQueryRequest,
    companies: readonly string[] | null,
  ): Promise<AuthorizedEngineFigures | null> {
    if (!query.engine) return null;
    const [company, ...others] = companies ?? [];
    const figures =
      company === undefined || others.length
        ? []
        : await this.#allowedFigures(
            view,
            query.engine,
            company,
            definition.sourceEntityId,
          );
    const missing = query.engine.find(
      (id) => !figures.some(({ figure }) => figure.figureId === id),
    );
    if (missing !== undefined || company === undefined)
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'a list goes by a figure its engine declares',
        missing ?? definition.queryId,
      );
    return { company, figures };
  }

  /** SMART-LIST-1: a page with the figures that are known for its rows only. */
  async #withShownFigures(
    view: IssuedRequestRuntimeView,
    { engine, query }: AuthorizedSharedListRequest,
    result: SemanticQueryResultEnvelope,
  ): Promise<SemanticQueryResultEnvelope> {
    const figures = (engine?.figures ?? []).filter(
      ({ figure }) => figure.known === 'shown',
    );
    if (!engine || !figures.length || !result.records.length) return result;
    if (query.outputMode || !this.#sources) return result;
    const found = await this.#sources.shownFigures(
      view,
      { ...engine, figures },
      result.records.map(({ recordId, revision }) => ({ recordId, revision })),
    );
    return Object.freeze({
      ...result,
      records: Object.freeze(
        result.records.map((record) =>
          Object.freeze({
            ...record,
            values: Object.freeze({
              ...record.values,
              ...found.get(record.recordId),
            }),
          }),
        ),
      ),
    });
  }

  async #listSource(
    view: IssuedRequestRuntimeView,
    definition: RegisteredQueryDefinition,
    argumentsValue: ImmutableJsonValue,
    rowsAlone?: true,
  ): Promise<SemanticQueryResultEnvelope> {
    const query = parseSharedListArguments(argumentsValue, {
      declaredParameterIds:
        definition.parameters?.map((parameter) => parameter.parameterId) ?? [],
      exportMaximumResultCount: SOURCE_LIST_EXPORT,
      maximumResultCount: SOURCE_LIST_PAGE,
      queryId: definition.queryId,
    });
    const companies = definition.legalEntityScope
      ? acceptedLegalEntityScopeSelection(
          definition,
          definition.legalEntityScope,
          argumentsValue,
        )
      : null;
    if (
      !this.#sources ||
      !query ||
      !asksAnEngine(query) ||
      companies?.length !== 1 ||
      engineRowsAway(view, query, companies)
    )
      throw new NoSuchRegisteredQueryError(definition.queryId, view);
    const result = await this.#sources.read(view, {
      queryId: definition.queryId,
      company: companies[0]!,
      query,
      ...(rowsAlone && { rowsAlone }),
    });
    if (!result) {
      await this.#recordDenied(
        view,
        definition.queryId,
        view.entryPolicyVersion,
      );
      throw new SemanticQueryPolicyDeniedError(definition.queryId, view);
    }
    requireSharedListEcho(query, requireSharedListResult(result).listCoverage);
    return result;
  }

  async #answer(
    view: IssuedRequestRuntimeView,
    requestInput: unknown,
    expectedResult: 'aggregate' | 'records',
    executionContext: SemanticQueryExecutionContext,
    named: MutableQueryName = { queryId: null },
  ): Promise<SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope> {
    assertRequestRuntimeView(view);
    const request = parseSemanticQueryRequest(requestInput);
    named.queryId = request.queryId;
    const boundaryDecision = await authorizeCurrentPolicy(
      this.currentPolicy,
      view,
      QUERY_BOUNDARY_PERMISSION_ID,
      Object.freeze({
        arguments: request.arguments,
        kind: 'semanticQueryPolicyInput',
        queryId: request.queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
      }),
    );
    if (boundaryDecision.decision === 'DENY') {
      await this.#recordDenied(
        view,
        request.queryId,
        boundaryDecision.policyVersion,
      );
      throw new SemanticQueryPolicyDeniedError(request.queryId, view);
    }

    const registered = registeredSemanticQueryFromPinnedView(
      view,
      request.queryId,
    );
    // SMART-LIST-1: rows of an engine. The query says in which company
    // and how the request is spelled; what may be told is asked of everything
    // the rows rest on, by whoever reads it, and never of this query.
    if (
      registered?.queryType === 'list' &&
      isRecord(request.arguments) &&
      asksAnEngine(request.arguments.list)
    )
      return this.#listSource(
        view,
        registered,
        request.arguments,
        executionContext.rowsAlone,
      );
    if (!registered || !this.executor) {
      throw new NoSuchRegisteredQueryError(request.queryId, view);
    }
    let definition: RegisteredSemanticQueryDefinition = registered;
    const askedOf = companiesAsked(
      definition,
      request.arguments,
      executionContext,
    );
    // PARTS-2: the companies that do not have the part of this read are cut off
    // before a right is asked or a scope is given out. Where none is left there
    // is no such list or record here; that is no missing right, and no denial.
    const having = companiesWith(view, 'reads', definition.queryId, askedOf);
    if (having?.length === 0)
      throw new NoSuchRegisteredQueryError(request.queryId, view);
    if (
      (expectedResult === 'aggregate') !==
      (definition.queryType === 'aggregate')
    ) {
      throw new MalformedSemanticQueryRequestError(
        'query result shape does not match the selected gateway method',
      );
    }
    const progress =
      definition.queryType !== 'aggregate' &&
      definition.readModel?.capability.targetId ===
        PROGRESS_REMAINING_CAPABILITY
        ? definition.readModel
        : undefined;
    const queryDecision = await authorizeCurrentPolicy(
      this.currentPolicy,
      view,
      definition.permissionId,
      Object.freeze({
        arguments: request.arguments,
        kind: isCompanyListQuery(definition)
          ? COMPANY_LIST_QUERY.policyInputKind
          : 'registeredSemanticQueryPolicyInput',
        queryId: request.queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
      }),
    );
    // SHARED-NAMES-1: a person who may see only the shared name is answered
    // from a definition that holds nothing else, so a hidden field cannot be
    // read, searched, sorted or narrowed by anywhere below. `namesOnly` hides
    // it once more on the way out.
    // ROLE-CHOICES-1: a shared record shown whole by a tick. The fields it does
    // not show leave the query below, where an item's costs do.
    const sharedRecord =
      executionContext.legalEntityReadScope === undefined &&
      showsSharedRecord(queryDecision, definition, []) &&
      asksForSharedRecord(definition, request.arguments);
    const namesOnly =
      !sharedRecord &&
      executionContext.acceptNamesOnly === true &&
      executionContext.legalEntityReadScope === undefined &&
      showsNamesOnly(queryDecision, definition, []) &&
      asksForNamesOnly(definition, request.arguments);
    if (queryDecision.decision === 'DENY' && !namesOnly && !sharedRecord) {
      await this.#recordDenied(
        view,
        request.queryId,
        queryDecision.policyVersion,
      );
      if (progress) return unavailableProgressResult(request.queryId);
      throw new SemanticQueryPolicyDeniedError(request.queryId, view);
    }
    if (namesOnly) definition = namesOnlyDefinition(definition);
    // COST-HIDDEN-1: the one place where a query's fields are decided. For a
    // person who may not read what items cost, the standard costs leave the
    // query itself, so nothing below can read, search, sort, filter, match or
    // add them up; the answer names them as withheld.
    const inThem = <T extends readonly string[] | null>(ids: T): T =>
      having && ids ? (ids.filter((id) => having.includes(id)) as never) : ids;
    const companies = inThem(
      companiesAsked(definition, request.arguments, executionContext),
    );
    const withheld = await this.#withheldFields(
      view,
      definition,
      request.arguments,
      executionContext.itemCostStartsPriceOf,
      companies,
    );
    const hidden = sharedRecord
      ? new Set([...withheld, ...notShownFields(view, definition)])
      : withheld;
    const withheldFields = answeredFields(view, definition, hidden);
    const notThere = boxesAway(view, companies);
    refuseByLinks(definition.queryId, request.arguments, notThere);
    if (hidden.size) {
      const shown = queryWithoutFields(definition, hidden);
      if (!shown) {
        await this.#recordDenied(
          view,
          request.queryId,
          queryDecision.policyVersion,
        );
        throw new SemanticQueryPolicyDeniedError(request.queryId, view);
      }
      definition = shown;
    }
    // The operand is part of the REQUEST contract, so it is validated before
    // any branch that can return an `unsupported` envelope. Issuance stays
    // below, next to execution. Validating late let a retired or
    // unsupported-filter query answer `unsupported` to a malformed operand,
    // which breaks ADR-0031's typed-omission probe: verification would read
    // that envelope as "the query is fine".
    const own = await ownRecordsFor(this.currentPolicy, view, companies);
    const ownPlans = own.get(definition.sourceEntityId) ?? [];
    /** This read, or one it is made of, is of a type cut to own records. */
    const readsOwnOnly =
      ownPlans.length > 0 ||
      (own.size > 0 &&
        definition.queryType !== 'aggregate' &&
        Object.values(definition.readModel?.queries ?? {}).some(
          ({ targetId }) => {
            const read = registeredQueryFromPinnedView(view, targetId);
            return !read || own.has(read.sourceEntityId);
          },
        ));
    const declaredScope = definition.legalEntityScope;
    if (declaredScope && executionContext.legalEntityReadScope !== undefined) {
      throw new MalformedSemanticQueryRequestError(
        'query declares a legal-entity operand and cannot also take an issued scope',
      );
    }
    const mapWindow = (request.arguments as Record<string, unknown> | null)
      ?.mapPage;
    const mapCompany = (mapWindow as { companyId?: unknown } | undefined)
      ?.companyId;
    if (
      mapWindow !== undefined &&
      (typeof mapCompany !== 'string' || executionContext.legalEntityReadScope)
    )
      throw new MalformedSemanticQueryRequestError(
        'Map requires one acting company.',
      );
    const timelineAsk =
      isRecord(request.arguments) && 'timelinePage' in request.arguments
        ? TimelinePageInput.parse(request.arguments.timelinePage)
        : null;
    if (
      timelineAsk &&
      (this.policyNarrowing ||
        // READ-SCOPE-1: a plan or a diary shows whose work stands beside
        // whose; it cannot be cut to one person's own records.
        readsOwnOnly ||
        executionContext.legalEntityReadScope ||
        definition.queryType !== 'list')
    )
      return unsupportedQueryResult(
        request.queryId,
        'timeline-policy-unsupported',
      );
    const timeline =
      timelineAsk && definition.queryType === 'list'
        ? timelineBinding(view, definition, timelineAsk)
        : null;
    const windowRead =
      definition.queryType === 'list' &&
      definition.readModel?.binding === BOOKING_WINDOW_BINDING;
    const declaredSelection = declaredScope
      ? acceptedLegalEntityScopeSelection(
          definition,
          declaredScope,
          request.arguments,
        )
      : null;
    const windowAsk = windowRead
      ? WindowRequestSchema.parse(
          isRecord(request.arguments) && request.arguments.resourceWindow,
        )
      : undefined;
    if (
      windowAsk &&
      ((windowAsk.days ?? 1) > WINDOW_DAYS ||
        (windowAsk.segments ?? 1) > WINDOW_SEGMENTS) &&
      !executionContext.wholePlanDiary
    )
      throw new MalformedSemanticQueryRequestError(
        `A diary is read for at most ${String(WINDOW_DAYS)} days and ${String(WINDOW_SEGMENTS)} bookings at once.`,
      );
    if (
      windowAsk &&
      (this.policyNarrowing ||
        readsOwnOnly ||
        executionContext.legalEntityReadScope)
    )
      return unsupportedQueryResult(
        request.queryId,
        'resource-window-policy-unsupported',
      );
    const scopeSelection = inThem(
      declaredSelection ??
        (timelineAsk
          ? [timelineAsk.company]
          : windowAsk
            ? [windowAsk.company]
            : typeof mapCompany === 'string'
              ? [mapCompany]
              : null),
    );
    assertRelationTargetsArgument(definition, request.arguments);
    if (definition.lifecycle !== 'active') {
      if (definition.queryType === 'aggregate') {
        throw new UnsupportedSemanticAggregateQueryError(
          'aggregate query is not active',
        );
      }
      return unsupportedQueryResult(request.queryId, 'query-tier-unsupported');
    }
    const filterPlans: AppliedFilterPlan[] = [];
    if (definition.tier !== 'q1') {
      const predicateReceipt = inspectPredicateForExecution(definition.filter);
      observePredicateReceiptSafely(
        this.observePredicateReceipt,
        predicateReceipt,
      );
      if (predicateReceipt.outcome !== 'accepted') {
        return unsupportedQueryResult(
          request.queryId,
          'query-filter-unsupported',
        );
      }
    } else {
      if (!definition.filterPlan) {
        return unsupportedQueryResult(
          request.queryId,
          'query-filter-unsupported',
        );
      }
      filterPlans.push(definition.filterPlan);
    }
    if (this.policyNarrowing) {
      const contributed = await this.policyNarrowing.narrow(
        Object.freeze({
          arguments: request.arguments,
          definition,
          view,
        }),
      );
      filterPlans.push(parsePolicyNarrowing(contributed, definition));
    }
    filterPlans.push(...ownPlans);
    const parsedList = parseSharedListArguments(request.arguments, {
      declaredParameterIds:
        definition.parameters?.map((parameter) => parameter.parameterId) ?? [],
      ...('exportMaximumResultCount' in definition &&
      definition.exportMaximumResultCount !== undefined
        ? { exportMaximumResultCount: definition.exportMaximumResultCount }
        : {}),
      maximumResultCount: definition.maximumResultCount,
      ...(executionContext.listPortions && { portions: true }),
      queryId: definition.queryId,
    });
    const listQuery = listOfCompanies(view, parsedList, companies, notThere);
    if (listQuery && definition.queryType !== 'list') {
      throw new SharedListContractError(
        'LIST_INPUT_MALFORMED',
        'shared list arguments belong only to a registered list query',
        definition.queryId,
      );
    }
    // A stock remainder requires the complete issue and return populations.
    // The executor applies live narrowing only to the outer list. Do not
    // reveal a hidden issue or return through a change in a visible total.
    if (
      this.policyNarrowing &&
      listQuery?.figures?.sums.some(
        (sum) => sum.settledStockOperationId !== undefined,
      )
    )
      return unsupportedQueryResult(
        request.queryId,
        'stock-remainder-policy-unsupported',
      );
    const list =
      listQuery && definition.queryType === 'list'
        ? await authorizeSharedListProjection(
            this.currentPolicy,
            view,
            definition,
            listQuery,
            this.observePredicateReceipt,
            (queryId, policyVersion) =>
              this.#recordDenied(view, queryId, policyVersion),
            declaredScope && scopeSelection
              ? {
                  members: scopeSelection,
                  parameterId: declaredScope.operand.parameterId,
                }
              : null,
            hidden,
            own,
            await this.#engineFigures(
              view,
              definition,
              listQuery,
              scopeSelection,
            ),
          )
        : null;
    if (listQuery && !list) {
      return unsupportedQueryResult(
        request.queryId,
        'query-filter-unsupported',
      );
    }
    const parameterValues = bindQueryParameters(definition, request.arguments);
    // One authority per query: the declared operand or a supplied capability,
    // never both. The conflict is refused above, with the validation.
    let legalEntityReadScope: LegalEntityReadScope | null;
    try {
      legalEntityReadScope = scopeSelection
        ? await issueLegalEntityReadScope(
            this.currentPolicy,
            view,
            scopeSelection,
          )
        : executionContext.legalEntityReadScope === undefined
          ? null
          : await verifyLegalEntityReadScope(
              this.currentPolicy,
              executionContext.legalEntityReadScope,
              view,
              definition.sourceEntityId,
            );
      // A scope that somebody else gave out, without those companies.
      if (
        legalEntityReadScope &&
        having &&
        having.length < askedOf.length &&
        !scopeSelection
      )
        legalEntityReadScope = await issueLegalEntityReadScope(
          this.currentPolicy,
          view,
          having,
        );
    } catch (error) {
      if (!(error instanceof LegalEntityReadScopePolicyDeniedError))
        throw error;
      await this.#recordDenied(view, request.queryId, error.policyVersion);
      if (progress) return unavailableProgressResult(request.queryId);
      throw new SemanticQueryPolicyDeniedError(request.queryId, view);
    }
    if (progress) {
      if (
        this.policyNarrowing ||
        readsOwnOnly ||
        !legalEntityReadScope ||
        legalEntityReadScope.legalEntityIds.length !== 1
      )
        return unavailableProgressResult(request.queryId);
      const [company] = legalEntityReadScope.legalEntityIds;
      for (const ref of Object.values(progress.queries)) {
        const dep = registeredQueryFromPinnedView(view, ref.targetId);
        if (!dep?.legalEntityScope || !company)
          return unavailableProgressResult(request.queryId);
        const decision = await authorizeCurrentPolicy(
          this.currentPolicy,
          view,
          dep.permissionId,
          {
            kind: 'registeredSemanticDependentReadPolicyInput',
            queryId: dep.queryId,
            requestId: view.requestId,
            schemaVersion: QUERY_POLICY_INPUT_VERSION,
            arguments: {
              legalEntityId: company,
              [dep.legalEntityScope.operand.parameterId]: company,
            },
          },
        );
        if (decision.decision === 'DENY') {
          await this.#recordDenied(view, dep.queryId, decision.policyVersion);
          return unavailableProgressResult(request.queryId);
        }
      }
    }
    // TIME-CLOCK-1: the Time list copies the record's selections, so seeing
    // time alone must not read the record. Every dependent query the read
    // model names (the record's own get) must also be allowed, in each company
    // the read is scoped to. WORK-LOG-1: the work log read is the same shape.
    const authorizeDependentReads = async (
      queries: Readonly<Record<string, { readonly targetId: string }>>,
    ): Promise<void> => {
      const companies = legalEntityReadScope?.legalEntityIds ?? [null];
      for (const ref of Object.values(queries)) {
        const dep = registeredQueryFromPinnedView(view, ref.targetId);
        let denied = !dep;
        if (dep)
          for (const company of companies) {
            if (dep.legalEntityScope && !company) {
              denied = true;
              break;
            }
            const decision = await authorizeCurrentPolicy(
              this.currentPolicy,
              view,
              dep.permissionId,
              {
                kind: 'registeredSemanticDependentReadPolicyInput',
                queryId: dep.queryId,
                requestId: view.requestId,
                schemaVersion: QUERY_POLICY_INPUT_VERSION,
                arguments:
                  dep.legalEntityScope && company
                    ? {
                        legalEntityId: company,
                        [dep.legalEntityScope.operand.parameterId]: company,
                      }
                    : {},
              },
            );
            if (decision.decision === 'DENY') {
              await this.#recordDenied(
                view,
                dep.queryId,
                decision.policyVersion,
              );
              denied = true;
              break;
            }
          }
        if (denied)
          throw new SemanticQueryPolicyDeniedError(request.queryId, view);
      }
    };
    if (
      definition.queryType === 'get' &&
      definition.readModel?.capability.targetId === TIME_ENTRIES_READ_CAPABILITY
    )
      await authorizeDependentReads(definition.readModel.queries);
    if (
      definition.queryType === 'get' &&
      definition.readModel?.capability.targetId === WORK_LOG_READ_CAPABILITY
    )
      await authorizeDependentReads(definition.readModel.queries);
    // COST-HOME-1: what items cost is told to who may read every document that
    // says so. The reader never lists an owner's own ones, so they are asked here.
    if (
      definition.queryType !== 'aggregate' &&
      definition.readModel &&
      Object.hasOwn(definition.readModel.resultFields, ITEM_COST_RESULT)
    )
      await authorizeDependentReads(ownCostReads(definition.readModel.queries));
    const { openTotal } = executionContext;
    const authorizedTotals = (
      get: RegisteredQueryDefinition,
      kept: OwnRecords,
      only: ReadonlySet<string> | undefined,
    ) =>
      authorizeRollups(
        this.currentPolicy,
        view,
        get,
        declaredScope && scopeSelection
          ? {
              members: scopeSelection,
              parameterId: declaredScope.operand.parameterId,
            }
          : null,
        this.policyNarrowing !== undefined && this.policyNarrowing !== null,
        legalEntityReadScope?.legalEntityIds,
        this.observePredicateReceipt,
        hidden,
        only,
        kept,
      );
    const only =
      openTotal && definition.queryType === 'get'
        ? totalsRead(definition, [openTotal.fieldId])
        : executionContext.onlyTotals;
    let rollups =
      definition.queryType === 'get'
        ? await authorizedTotals(definition, own, only)
        : undefined;
    let ownTotals: OwnRecords | undefined;
    if (rollups && own.size && definition.queryType === 'get') {
      // Whoever sees only their own of the counted records may open the figure
      // and the list of those, said to be theirs: they may read each of them
      // already. Every other right is asked as for the whole total, and a total
      // that adds up totals of such records stays withheld.
      const kept = new Map<string, readonly OwnRecordsPlan[]>();
      const outer = definition.sourceEntityId;
      for (const total of definition.rollups ?? [])
        if (
          (!only || only.has(total.fieldId)) &&
          opensRecords(total) &&
          readsOthersRecords(own, outer, total.lineEntityId) &&
          !(
            total.aggregandTotal &&
            readsOthersRecords(own, outer, total.aggregandTotal.lineEntityId)
          )
        )
          kept.set(total.fieldId, own.get(total.lineEntityId)!);
      const whole = kept.size
        ? await authorizedTotals(definition, new Map(), new Set(kept.keys()))
        : undefined;
      for (const fieldId of [...kept.keys()])
        if (!whole?.authorized.includes(fieldId)) kept.delete(fieldId);
      // Read without being opened, the total stays withheld: it only says that
      // there is a part this person may open.
      if (kept.size && !openTotal)
        rollups = Object.freeze({
          ...rollups,
          own: Object.freeze([...kept.keys()]),
        });
      else if (kept.size) {
        ownTotals = kept;
        rollups = Object.freeze({
          authorized: Object.freeze([...rollups.authorized, ...kept.keys()]),
          withheld: Object.freeze(
            rollups.withheld.filter((fieldId) => !kept.has(fieldId)),
          ),
        });
      }
    }
    const mapGroupRead =
      definition.queryType === 'list' &&
      legalEntityReadScope?.legalEntityIds.length === 1
        ? await this.#authorizeMapGroup(
            view,
            definition.queryId,
            mapWindow,
            legalEntityReadScope.legalEntityIds[0]!,
          )
        : undefined;
    if (timeline && timelineAsk) {
      if (
        list ||
        legalEntityReadScope?.legalEntityIds.length !== 1 ||
        legalEntityReadScope.legalEntityIds[0] !== timelineAsk.company
      )
        throw new MalformedSemanticQueryRequestError(
          'Timeline requires the working company.',
        );
      if (timeline.body.sources[0]?.kind === 'bookingSlot') {
        if (
          filterPlans.length ||
          inspectPredicateForExecution(definition.filter).outcome !== 'accepted'
        )
          return unsupportedQueryResult(
            request.queryId,
            'timeline-filter-unsupported',
          );
        return readDispatchPage(this, view, timeline, timelineAsk);
      }
      const intervalSource = timeline.body.sources[0];
      if (
        !intervalSource ||
        (intervalSource.kind !== 'relatedInterval' &&
          intervalSource.kind !== 'plannedWork')
      )
        throw new Error('Timeline interval binding unavailable.');
      if (
        intervalSource.kind === 'plannedWork'
          ? Object.keys(timelineAsk.filters).length ||
            timelineAsk.cursor !== undefined ||
            timelineAsk.resource !== undefined
          : timelineAsk.withoutQuoted !== undefined
      )
        throw new MalformedSemanticQueryRequestError(
          'Timeline selection unavailable.',
        );
      // SHOP-PLAN-1: every date, number and stage a plan reads of the work.
      const planFields =
        intervalSource.kind === 'plannedWork'
          ? [
              ...workPlanFields(intervalSource).map((f) => f.fieldId),
              derivedStateFieldId(intervalSource.stages.machineId),
            ]
          : [];
      // SHOP-PLAN-2: every kind of machine or person this page shows, with what
      // says who can do the work.
      const places =
        intervalSource.kind === 'plannedWork'
          ? planPlaces(intervalSource)
          : [{ ...intervalSource, anyOf: undefined }];
      for (const [queryId, fieldIds, relationIds] of [
        ...places.flatMap(
          (place) =>
            [
              [place.resourceListQueryId, [place.resourceTitle.fieldId], []],
              [
                place.resourceGetQueryId,
                [
                  place.resourceTitle.fieldId,
                  ...(place.anyOf ? [place.anyOf.fieldId] : []),
                ],
                [],
              ],
            ] as const,
        ),
        [
          timeline.body.getQueryId,
          [
            timeline.body.title.fieldId,
            ...timeline.body.facts.map((f) => f.fieldId),
            ...planFields,
          ],
          [],
        ],
        [
          timeline.body.listQuery.queryId,
          intervalSource.kind === 'plannedWork'
            ? [timeline.body.title.fieldId]
            : [
                intervalSource.interval.start.fieldId,
                intervalSource.interval.end.fieldId,
                ...Object.keys(timelineAsk.filters),
              ],
          intervalSource.kind === 'plannedWork'
            ? [
                ...places.map((place) => place.relationId),
                intervalSource.afterRelationId,
                intervalSource.withRelationId,
                intervalSource.intoRelationId,
              ].filter((relationId) => relationId !== undefined)
            : [intervalSource.relationId],
        ],
      ] as const) {
        const dep = await this.#dependentAsRead(
          view,
          queryId,
          fieldIds,
          timelineAsk.company,
        );
        if (
          !dep ||
          own.has(dep.sourceEntityId) ||
          !fieldIds.every((id) => dep.selections.some((s) => s.fieldId === id))
        )
          throw new MalformedSemanticQueryRequestError(
            'Timeline selection unavailable.',
          );
        const permission = await authorizeCurrentPolicy(
          this.currentPolicy,
          view,
          dep.permissionId,
          {
            kind: 'registeredSemanticDependentReadPolicyInput',
            queryId,
            requestId: view.requestId,
            schemaVersion: QUERY_POLICY_INPUT_VERSION,
            arguments: {
              fieldIds: [...fieldIds],
              relationIds: [...relationIds],
              legalEntityId: timelineAsk.company,
            },
          },
        );
        if (permission.decision !== 'ALLOW')
          throw new SemanticQueryPolicyDeniedError(queryId, view);
      }
    }
    let awaitedWithheld = false;
    let resourceOrder: SemanticQueryExecutionRequest['resourceOrder'];
    const rowsOf = timeline?.body.sources[0];
    if (timelineAsk && rowsOf?.kind === 'relatedInterval') {
      const { payload } = view.projections.surface;
      const own = ownListOrder(
        isRecord(payload) ? payload.surfaces : [],
        rowsOf.resourceListQueryId,
      );
      // A list without an order of its own: by the name the rows show.
      const order = own.length
        ? own
        : [{ fieldId: rowsOf.resourceTitle.fieldId, descending: false }];
      const readable = await this.#dependentAsRead(
        view,
        rowsOf.resourceListQueryId,
        order.map(({ fieldId }) => fieldId),
        timelineAsk.company,
      );
      if (rowsOf.afterRelationId) {
        // Asked by itself: without it the bars stand, and say no more.
        const waits = await authorizeCurrentPolicy(
          this.currentPolicy,
          view,
          definition.permissionId,
          {
            kind: 'registeredSemanticDependentReadPolicyInput',
            queryId: definition.queryId,
            requestId: view.requestId,
            schemaVersion: QUERY_POLICY_INPUT_VERSION,
            arguments: {
              fieldIds: [],
              relationIds: [rowsOf.afterRelationId],
              legalEntityId: timelineAsk.company,
            },
          },
        );
        if (waits.decision !== 'ALLOW') awaitedWithheld = true;
      }
      resourceOrder = order.filter(({ fieldId }) =>
        readable?.selections.some((one) => one.fieldId === fieldId),
      );
    }
    let windowAuthority: SemanticQueryExecutionRequest['windowAuthority'];
    if (timelineAsk && rowsOf?.kind === 'plannedWork' && rowsOf.afterRows) {
      // SHOP-PLAN-3: asked by itself. Without the right to the list the dates
      // are the same, and what it names is only “other work”.
      const { getQueryId, rowRelationId, afterRelationId } = rowsOf.afterRows;
      const list = await this.#dependentAsRead(
        view,
        getQueryId,
        [],
        timelineAsk.company,
      );
      const waits =
        list &&
        !own.has(list.sourceEntityId) &&
        (await authorizeCurrentPolicy(
          this.currentPolicy,
          view,
          list.permissionId,
          {
            kind: 'registeredSemanticDependentReadPolicyInput',
            queryId: getQueryId,
            requestId: view.requestId,
            schemaVersion: QUERY_POLICY_INPUT_VERSION,
            arguments: {
              fieldIds: [],
              relationIds: [rowRelationId, afterRelationId],
              legalEntityId: timelineAsk.company,
            },
          },
        ));
      if (!waits || waits.decision !== 'ALLOW') awaitedWithheld = true;
    }
    if (windowAsk && definition.queryType === 'list' && definition.readModel) {
      const allowed = async (key: string, fields: string[]) => {
        const dep = await this.#dependentAsRead(
          view,
          definition.readModel!.queries[key]!.targetId,
          fields,
          windowAsk.company,
        );
        if (
          !dep ||
          !fields.every((id) => dep.selections.some((s) => s.fieldId === id))
        )
          return false;
        const decision = await authorizeCurrentPolicy(
          this.currentPolicy,
          view,
          dep.permissionId,
          {
            kind: 'registeredSemanticDependentReadPolicyInput',
            queryId: dep.queryId,
            requestId: view.requestId,
            schemaVersion: QUERY_POLICY_INPUT_VERSION,
            arguments: {
              legalEntityId: windowAsk.company,
              fieldIds: fields,
              ...(dep.legalEntityScope
                ? {
                    [dep.legalEntityScope.operand.parameterId]:
                      dep.legalEntityScope.cardinality === 'exactlyOne'
                        ? windowAsk.company
                        : [windowAsk.company],
                  }
                : {}),
            },
          },
        );
        return decision.decision === 'ALLOW';
      };
      if (
        !(await allowed('resource', [windowAsk.resourceLabel])) ||
        !(await allowed('resourceGet', [windowAsk.resourceLabel]))
      )
        throw new SemanticQueryPolicyDeniedError(request.queryId, view);
      windowAuthority = {
        detail: await allowed('detail', []),
        owner: await allowed('owner', [
          ...windowAsk.ownerFields,
          ...Object.keys(windowAsk.filters),
        ]),
      };
    }
    let result: SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope;
    if (definition.queryType === 'aggregate') {
      if (!this.executor.executeAggregate) {
        throw new UnsupportedSemanticAggregateQueryError(
          'query executor does not implement aggregate execution',
        );
      }
      result = await this.executor.executeAggregate(
        Object.freeze({
          arguments: request.arguments,
          context: trustedContextForRequestRuntimeView(view),
          definition,
          filterPlans: Object.freeze(filterPlans),
          legalEntityReadScope,
          list: null,
          parameterValues,
          view,
        }),
      );
    } else {
      result = await this.executor.execute(
        Object.freeze({
          ...(executionContext.sharedCompany !== undefined && {
            sharedCompany: executionContext.sharedCompany,
          }),
          arguments: request.arguments,
          ...(queryDecision.companyListLegalEntityIds === undefined
            ? {}
            : {
                companyListScope: Object.freeze({
                  legalEntityIds: queryDecision.companyListLegalEntityIds,
                  policyVersion: queryDecision.policyVersion,
                }),
              }),
          context: trustedContextForRequestRuntimeView(view),
          definition,
          filterPlans: Object.freeze(filterPlans),
          legalEntityReadScope,
          list,
          parameterValues,
          ...(mapGroupRead ? { mapGroupRead } : {}),
          ...(windowAuthority ? { windowAuthority } : {}),
          ...(resourceOrder ? { resourceOrder } : {}),
          ...(awaitedWithheld ? { awaitedWithheld: true as const } : {}),
          ...(timeline?.body.sources[0]?.kind === 'plannedWork'
            ? { readDiary: (ask: DiaryAsk) => this.#readDiary(view, ask) }
            : {}),
          ...(rollups ? { rollups } : {}),
          ...(ownTotals ? { ownTotals } : {}),
          ...(openTotal ? { openTotal } : {}),
          ...(executionContext.besides
            ? { besides: executionContext.besides }
            : {}),
          ...(own.size ? { ownRecords: own } : {}),
          view,
        }),
      );
    }
    if (
      definition.queryType !== 'aggregate' &&
      definition.readModel &&
      !windowRead &&
      result.kind === 'semanticQueryResult'
    ) {
      const execute = this.readModels[definition.readModel.capability.targetId];
      if (!execute) throw new NoSuchRegisteredQueryError(request.queryId, view);
      result = await execute({
        view,
        definition,
        arguments: request.arguments,
        result,
        gateway: this,
      });
    }
    if (list) {
      if (result.kind !== 'semanticQueryResult') {
        throw new SharedListContractError(
          'LIST_RESULT_MALFORMED',
          'shared list query returned an aggregate result',
          definition.queryId,
        );
      }
      requireSharedListEcho(
        list.query,
        requireSharedListResult(result).listCoverage,
      );
      result = await this.#withShownFigures(view, list, result);
    }
    if (
      result.kind === 'semanticAggregateResult' &&
      definition.queryType === 'aggregate'
    ) {
      requireSemanticAggregateResult(definition, result);
    }
    // The envelope shape the caller selected is refused HERE, inside the timed
    // region, and not in the public method. An executor that answers with the
    // wrong envelope kind is a refusal, and a refusal recorded as `answered`
    // would make the outcome axis mean something other than what this packet's
    // row claims it means.
    if (expectedResult === 'records') {
      assertRecordResultEnvelope(result);
    } else {
      assertAggregateResultEnvelope(result);
    }
    if (namesOnly && result.kind === 'semanticQueryResult')
      return namesOnlyResult(result, sharedNamesOf(definition));
    if (
      withheldFields.size + notThere.size &&
      result.kind === 'semanticQueryResult'
    )
      result = resultWithoutFields(result, withheldFields, notThere);
    if (sharedRecord && result.kind === 'semanticQueryResult')
      result = sharedRecordResult(result, definition.sourceEntityId);
    if (
      result.kind === 'semanticQueryResult' &&
      queryDecision.companyListLegalEntityIds !== undefined
    ) {
      return Object.freeze({ ...result, companyScopeRestricted: true });
    }
    return result;
  }

  /**
   * COST-HIDDEN-1, EXT-FIELDS-1: which fields that this request reads are
   * withheld from the person because they tell what an item costs or a price
   * agreed with a customer. A right is asked only when the query or the
   * request names such a field.
   */
  #withheldFields(
    view: IssuedRequestRuntimeView,
    definition: RegisteredSemanticQueryDefinition,
    argumentsValue: ImmutableJsonValue,
    startsPriceOf?: string,
    companies: readonly string[] = [],
  ): Promise<ReadonlySet<string>> {
    return fieldsWithheldFrom(
      this.currentPolicy,
      view,
      [definition, argumentsValue],
      startsPriceOf,
      companies,
    );
  }

  /**
   * COST-HIDDEN-1: a query that another one reads titles, labels or facts
   * from (a map's groups, a timeline, a booking window), without what tells an
   * item's cost to a person who may not read it: a field that is gone is one
   * the query does not state. The right is asked only when `fieldIds` or the
   * query's own filter name a cost.
   */
  async #dependentAsRead(
    view: IssuedRequestRuntimeView,
    queryId: string,
    fieldIds: readonly string[],
    company: string,
  ): Promise<RegisteredQueryDefinition | undefined> {
    const dependent = registeredQueryFromPinnedView(view, queryId);
    if (!dependent) return dependent;
    const hidden = await fieldsWithheldFrom(
      this.currentPolicy,
      view,
      [fieldIds, dependent.filter, dependent.filterPlan ?? null],
      undefined,
      [company],
    );
    return hidden.size
      ? dependentQueryWithoutFields(view, queryId, hidden)
      : dependent;
  }

  /**
   * COST-HIDDEN-1: the fields of this list or record that are withheld from
   * the person. Advisory, like `previewNamesOnly`: a page asks it to know
   * which columns, filters and form fields to leave out.
   */
  async previewWithheldFields(
    view: IssuedRequestRuntimeView,
    queryId: string,
    /** READ-SCOPE-1: the companies the page is about. */
    companies: readonly string[] = [],
  ): Promise<ReadonlySet<string>> {
    assertRequestRuntimeView(view);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (!definition) return new Set();
    const shared = await this.#seesSharedRecord(view, definition);
    const fields = answeredFields(
      view,
      definition,
      new Set([
        ...(await this.#withheldFields(
          view,
          definition,
          null,
          undefined,
          companies,
        )),
        ...(shared ? notShownFields(view, definition) : []),
      ]),
    );
    const notThere = boxesAway(view, companies);
    // A page leaves a link out by its name, as it does a field.
    return shared || notThere.size
      ? new Set([
          ...fields,
          ...(shared ? linksNotShown(view, definition) : []),
          ...notThere,
        ])
      : fields;
  }

  /**
   * SMALL-CURES-1: whether this person may read everything the figures of a
   * list rest on, in a company: a list is refused whole where one is not
   * theirs. Advisory, like `previewEligibility`: nothing is read and no denial
   * is recorded.
   */
  async previewListFigures(
    view: IssuedRequestRuntimeView,
    queryId: string,
    figures: NonNullable<SharedListQueryRequest['figures']>,
    company: string | null,
  ): Promise<boolean> {
    assertRequestRuntimeView(view);
    const operand = registeredSemanticQueryFromPinnedView(view, queryId)
      ?.legalEntityScope?.operand;
    const scope =
      operand && company !== null
        ? { members: [company], parameterId: operand.parameterId }
        : null;
    const hidden = await this.previewWithheldFields(
      view,
      queryId,
      company === null ? [] : [company],
    );
    const { reads } = figureReads(view, figures, scope, (from, id) =>
      dependentQueryWithoutFields(from, id, hidden),
    );
    for (const [id, read] of reads)
      if (
        (
          await authorizeDependentRead(
            this.currentPolicy,
            view,
            id,
            read,
            scope,
            'registeredSemanticListFiguresPolicyInput',
            undefined,
            hidden,
          )
        ).decision === 'DENY'
      )
        return false;
    return true;
  }

  /**
   * CODE-FLOW-1: the totals of this record's read that the person is not told
   * in these companies, asked of the code that decides it for the read itself:
   * one over records or lines they may not see, or see only their own of. A
   * query that is itself a sum of a withheld field names that sum. Advisory.
   */
  async previewWithheldTotals(
    view: IssuedRequestRuntimeView,
    queryId: string,
    companies: readonly string[],
  ): Promise<ReadonlySet<string>> {
    assertRequestRuntimeView(view);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (!definition || definition.queryType === 'list') return new Set();
    const hidden = await this.#withheldFields(
      view,
      definition,
      null,
      undefined,
      companies,
    );
    if (definition.queryType === 'aggregate')
      return new Set(
        hidden.size && !queryWithoutFields(definition, hidden) ? [queryId] : [],
      );
    if (definition.queryType !== 'get') return new Set();
    const scope = definition.legalEntityScope;
    const decided = await authorizeRollups(
      this.currentPolicy,
      view,
      definition,
      scope
        ? { members: companies, parameterId: scope.operand.parameterId }
        : null,
      this.policyNarrowing !== undefined && this.policyNarrowing !== null,
      scope ? companies : undefined,
      this.observePredicateReceipt,
      hidden,
      undefined,
      await ownRecordsFor(this.currentPolicy, view, companies),
    );
    return new Set(decided?.withheld);
  }

  /** ROLE-CHOICES-1: whether only a tick lets the person read this query. */
  async #seesSharedRecord(
    view: IssuedRequestRuntimeView,
    definition: RegisteredSemanticQueryDefinition,
  ): Promise<boolean> {
    if (sharedRecordFieldIds(definition.sourceEntityId).size === 0)
      return false;
    return showsSharedRecord(
      await authorizeCurrentPolicy(
        this.currentPolicy,
        view,
        definition.permissionId,
        Object.freeze({
          arguments: Object.freeze({}),
          kind: 'registeredSemanticQueryPolicyInput',
          queryId: definition.queryId,
          requestId: view.requestId,
          schemaVersion: QUERY_POLICY_INPUT_VERSION,
        }),
      ),
      definition,
      [],
    );
  }

  /**
   * READ-SCOPE-1: whether the person sees only their own records of this list
   * or record. Advisory: a page asks it to say that a linked record is not
   * visible, where it would else say that it is gone.
   */
  async previewOwnRecordsOnly(
    view: IssuedRequestRuntimeView,
    queryId: string,
    companies: readonly string[] = [],
  ): Promise<boolean> {
    assertRequestRuntimeView(view);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    return (
      definition !== undefined &&
      (await ownRecordsFor(this.currentPolicy, view, companies)).has(
        definition.sourceEntityId,
      )
    );
  }

  /** Who answers what an engine's rows rest on: lists, fields and acts, alike
   * for a list, a figure and a report. */
  #asksRests(): Parameters<typeof restsAsker>[0] {
    const mayDo = this.#sources?.mayDo;
    return {
      gateway: this,
      policy: this.currentPolicy,
      ...(mayDo && { mayDo }),
    };
  }

  /** BOOKS-REPORT-1: asks what a person may have of what an engine's rows or
   * one of its columns rests on, in this company; the same list once. */
  askRests(
    view: IssuedRequestRuntimeView,
    company: string,
  ): ReturnType<typeof restsAsker> {
    assertRequestRuntimeView(view);
    return restsAsker(this.#asksRests(), view as never, company);
  }

  /** YEAR-SLIPS-1: whether everything these rights name stands in the design
   * this view is of. What is gone from it cannot be asked. */
  restsStand(
    view: IssuedRequestRuntimeView,
    rests: EngineRests,
  ): Promise<boolean> {
    assertRequestRuntimeView(view);
    return Promise.resolve(this.reportSources()?.stands(rests) ?? false);
  }
  /** YEAR-SLIPS-1: the right to a report itself and to the list it stands
   * beside, as its page asks both; null: the design has no such report. */
  async mayOpenReport(
    view: IssuedRequestRuntimeView,
    queryId: string,
    company: string,
  ): Promise<boolean | null> {
    assertRequestRuntimeView(view);
    if (!registeredReportFromPinnedView(view, queryId)) return null;
    try {
      return !!(await this.#authorizeReport(view, queryId, company, false));
    } catch {
      return false;
    }
  }

  /**
   * READ-SCOPE-1: for a person who sees only their own records of this type:
   * the link that must name them, and the record they are (null: their
   * sign-in is linked to nobody). A new record's page starts with it.
   * `rules`: all that makes a record theirs; each must hold.
   */
  async previewOwnStart(
    view: IssuedRequestRuntimeView,
    queryId: string,
    companies: readonly string[] = [],
  ): Promise<{
    readonly relationIds: readonly string[];
    readonly rules: readonly OwnRecordsPlan[];
    readonly recordId: string | null;
  } | null> {
    assertRequestRuntimeView(view);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    const plans =
      definition &&
      (await ownRecordsFor(this.currentPolicy, view, companies)).get(
        definition.sourceEntityId,
      );
    if (!plans || plans.some((plan) => plan.parentRelationId !== undefined))
      return null;
    return {
      relationIds: plans.flatMap((plan) => plan.relationId ?? []),
      rules: plans,
      recordId:
        (await this.executor?.linkedRecord?.(
          trustedContextForRequestRuntimeView(view),
        )) ?? null,
    };
  }

  async #recordDenied(
    view: IssuedRequestRuntimeView,
    queryId: string,
    policyVersion: string,
  ): Promise<void> {
    if (!this.denialRecorder) return;
    await this.denialRecorder.recordDenied(
      Object.freeze({
        context: trustedContextForRequestRuntimeView(view),
        policyVersion,
        queryId,
        view,
      }),
    );
  }
}

/**
 * READ-SCOPE-1: the companies a read is about: the scope it runs under and
 * nothing else a request may say. Empty for a record of every company, and
 * for a selection that is refused further down.
 */
function companiesAsked(
  definition: RegisteredSemanticQueryDefinition,
  argumentsValue: ImmutableJsonValue,
  { legalEntityReadScope }: SemanticQueryExecutionContext,
): readonly string[] {
  if (legalEntityReadScope) return legalEntityReadScope.legalEntityIds;
  const args = isRecord(argumentsValue) ? argumentsValue : {};
  const pageCompany = (page: unknown, key: string) =>
    isRecord(page) ? page[key] : undefined;
  const scope = definition.legalEntityScope;
  const asked: unknown = scope
    ? args[scope.operand.parameterId]
    : (pageCompany(args.timelinePage, 'company') ??
      pageCompany(args.resourceWindow, 'company') ??
      pageCompany(args.mapPage, 'companyId'));
  const ids: readonly unknown[] = Array.isArray(asked) ? asked : [asked];
  return ids.every((id) => typeof id === 'string') ? (ids as string[]) : [];
}

/**
 * A page asks for the names beside every column. An absent name cannot join
 * the list, even to tell whether a search matched or how many rows it found.
 * A filter chosen by the reader, in contrast, must never be dropped silently.
 */
function listOfCompanies(
  view: object,
  query: SharedListQueryRequest | null,
  companies: readonly string[],
  notThere: ReadonlySet<string>,
): SharedListQueryRequest | null {
  if (!query || !hasParts(view)) return query;
  for (const { fieldId } of query.fieldFilters ?? [])
    if (notThere.has(fieldId))
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'a filter reads a field the list query selects',
        fieldId,
      );
  const here = (label: {
    readonly queryId: string;
    readonly fieldId: string;
  }) =>
    !notThere.has(label.fieldId) &&
    !missingFromSelection(view, 'reads', label.queryId, companies);
  const relationLabels = query.relationLabels.filter(
    (relation) => !notThere.has(relation.relationId) && here(relation),
  );
  const referenceLabels = query.referenceLabels?.filter(
    (reference) =>
      !notThere.has(reference.sourceFieldId) &&
      !notThere.has(reference.referenceId) &&
      here(reference),
  );
  if (
    relationLabels.length === query.relationLabels.length &&
    referenceLabels?.length === query.referenceLabels?.length
  )
    return query;
  return Object.freeze({
    ...query,
    relationLabels: Object.freeze(relationLabels),
    ...(referenceLabels && { referenceLabels: Object.freeze(referenceLabels) }),
  });
}

/** PARTS-2: a list goes by no link that the company does not have; a field is
 * unknown to the query by then. The name behind such a link, which every page asks
 * for with its columns, is left out of the answer. */
function refuseByLinks(
  queryId: string,
  argumentsValue: ImmutableJsonValue,
  notThere: ReadonlySet<string>,
): void {
  const links = [...notThere].filter((id) => id.includes(':relation.'));
  if (!links.length || !isRecord(argumentsValue)) return;
  const { list, relationTargets: _named, ...rest } = argumentsValue;
  void _named;
  const goesBy = JSON.stringify([
    rest,
    isRecord(list) ? { ...list, relationLabels: null } : null,
  ]);
  if (links.some((id) => goesBy.includes(`"${id}"`)))
    throw new SharedListContractError(
      'LIST_FIELD_NOT_AUTHORIZED',
      'a list goes by a column its design declares',
      queryId,
    );
}

/** At most this many relations a single get may be asked to state. */
export const MAXIMUM_RELATION_TARGETS = 4;

/**
 * `relationTargets` asks a get to state, for each named relation of the read
 * record, the stored target record id -- an invoice's sales order -- as
 * `relationLabels[relationId] = { recordId, label: null }`. It is a column of
 * a record the caller may already read, so it needs no permission of its own:
 * the label and any link re-enter the target's own query under current
 * policy. The executor resolves each id against the pinned compiled relations
 * and refuses one the queried entity does not own; here only its shape is
 * ruled, on the one query type that takes it.
 */
function assertRelationTargetsArgument(
  definition: RegisteredSemanticQueryDefinition,
  argumentsValue: ImmutableJsonValue,
): void {
  if (!isRecord(argumentsValue) || !('relationTargets' in argumentsValue))
    return;
  const targets = argumentsValue.relationTargets;
  if (definition.queryType !== 'get')
    throw new MalformedSemanticQueryRequestError(
      'relation targets belong only to a registered get query',
    );
  if (
    !Array.isArray(targets) ||
    targets.length === 0 ||
    targets.length > MAXIMUM_RELATION_TARGETS ||
    targets.some(
      (target) =>
        typeof target !== 'string' || !canonicalIdPattern.test(target),
    ) ||
    new Set(targets).size !== targets.length
  )
    throw new MalformedSemanticQueryRequestError(
      `relation targets are one to ${String(MAXIMUM_RELATION_TARGETS)} distinct relation ids`,
    );
}

/**
 * Narrows the ingress union for the caller. The ingress already refused a
 * mismatched envelope while the clock was still running, so this cannot fire in
 * practice; it throws the same named refusal so that removing the timed check
 * cannot silently widen the public return type instead of failing.
 */
function assertRecordResultEnvelope(
  result: SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope,
): asserts result is SemanticQueryResultEnvelope {
  if (result.kind !== 'semanticQueryResult') {
    throw new MalformedPinnedQueryCatalogError(
      'record query returned an aggregate result',
    );
  }
}

function assertAggregateResultEnvelope(
  result: SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope,
): asserts result is SemanticAggregateResultEnvelope {
  if (result.kind !== 'semanticAggregateResult') {
    throw new MalformedPinnedQueryCatalogError(
      'aggregate query returned a record result',
    );
  }
}

/**
 * Rules the caller's ordinary query argument against the query's declared
 * cardinality, returning the members an issued capability may carry.
 *
 * The caller supplies an untrusted UUID or nonempty UUID array under the
 * declared parameter id and never touches the capability, which is why the
 * two-argument API adapter carries this without a new transport. The canonical
 * kernel is the single authority on what the selection means; issuance
 * authorizes it per member against live policy. Every failure is a refusal:
 * an unreadable operand must never become a narrower scope, a wider scope, or
 * tenant-wide execution.
 */
export function acceptedLegalEntityScopeSelection(
  definition: RegisteredSemanticQueryDefinition,
  declaredScope: RegisteredLegalEntityScope,
  argumentsValue: ImmutableJsonValue,
): readonly string[] {
  const receipt = evaluateLegalEntityScopeSelection({
    cardinality: declaredScope.cardinality,
    profileVersion: LEGAL_ENTITY_SCOPE_PROFILE_VERSION,
    selection: isRecord(argumentsValue)
      ? argumentsValue[declaredScope.operand.parameterId]
      : undefined,
  });
  if (receipt.outcome !== 'accepted') {
    throw new MalformedLegalEntityScopeArgumentError(
      definition.queryId,
      receipt.reason,
    );
  }
  return receipt.members;
}

/** Refused before any executor runs, so an unreadable operand never executes. */
export class MalformedLegalEntityScopeArgumentError extends Error {
  readonly code = 'SEMANTIC_QUERY_LEGAL_ENTITY_SCOPE_INVALID' as const;
  override readonly name = 'MalformedLegalEntityScopeArgumentError';
  readonly reason: string;

  constructor(queryId: string, reason: string) {
    super(`legal-entity scope argument for query ${queryId} is ${reason}`);
    this.reason = reason;
  }
}

/**
 * ADR-0094 obligation 4 (amendment 9): the ONE dependent-read authorization.
 * A read of rows that another query depends on -- a List figure, a get's
 * on-read total -- is decided once per query and request under the dependent
 * query's own permission, for the fields and relations it reads and the
 * companies the reader asked for. It RETURNS its decision: a List figure
 * throws on a denial, while a total is withheld and its record still answered.
 * A dependent query that is not an active direct list selecting the fields
 * is a contract error, never a silent read.
 */
export async function authorizeDependentRead(
  currentPolicy: CurrentPolicyGateway,
  view: IssuedRequestRuntimeView,
  queryId: string,
  read: {
    readonly fieldIds: ReadonlySet<string>;
    readonly relationIds: ReadonlySet<string>;
    readonly label: boolean;
  },
  scope: {
    readonly members: readonly string[];
    readonly parameterId: string;
  } | null,
  kind:
    | 'registeredSemanticListFiguresPolicyInput'
    | 'registeredSemanticDependentReadPolicyInput',
  observePredicateReceipt:
    ((receipt: PredicateKernelReceipt) => void) | undefined,
  /** COST-HIDDEN-1: fields the reader may not see; a figure of one refuses. */
  hidden: ReadonlySet<string> = new Set(),
): Promise<{
  readonly decision: 'ALLOW' | 'DENY';
  readonly policyVersion: string;
  readonly predicateAccepted: boolean;
  readonly sourceEntityId: string;
}> {
  const dependent = dependentQueryWithoutFields(view, queryId, hidden);
  if (
    !dependent ||
    dependent.lifecycle !== 'active' ||
    dependent.tier !== 'q0' ||
    dependent.queryType !== 'list' ||
    dependent.readModel !== undefined ||
    (read.label && dependent.legalEntityScope !== undefined) ||
    ![...read.fieldIds].every((fieldId) =>
      dependent.selections.some((selection) => selection.fieldId === fieldId),
    )
  ) {
    throw new SharedListContractError(
      'LIST_FIELD_NOT_AUTHORIZED',
      kind === 'registeredSemanticListFiguresPolicyInput'
        ? 'list figures must read selected fields of active pinned list queries'
        : 'a dependent read must read selected fields of an active pinned list query',
      queryId,
    );
  }
  const decision = await authorizeCurrentPolicy(
    currentPolicy,
    view,
    dependent.permissionId,
    Object.freeze({
      arguments: Object.freeze({
        fieldIds: Object.freeze([...read.fieldIds].sort()),
        relationIds: Object.freeze([...read.relationIds].sort()),
        ...(scope && dependent.legalEntityScope !== undefined
          ? { [scope.parameterId]: Object.freeze([...scope.members]) }
          : {}),
      }),
      kind,
      queryId: dependent.queryId,
      requestId: view.requestId,
      schemaVersion: QUERY_POLICY_INPUT_VERSION,
    }),
  );
  if (decision.decision === 'DENY')
    return {
      decision: 'DENY',
      policyVersion: decision.policyVersion,
      predicateAccepted: false,
      sourceEntityId: dependent.sourceEntityId,
    };
  const predicateReceipt = inspectPredicateForExecution(dependent.filter);
  observePredicateReceiptSafely(observePredicateReceipt, predicateReceipt);
  return {
    decision: 'ALLOW',
    policyVersion: decision.policyVersion,
    predicateAccepted: predicateReceipt.outcome === 'accepted',
    sourceEntityId: dependent.sourceEntityId,
  };
}

/** TOTALS-SHOWN-1: the shown totals and every total their formulas read. */
export function totalsRead(
  { derivedTotals = [] }: Pick<RegisteredQueryDefinition, 'derivedTotals'>,
  shown: readonly string[],
): ReadonlySet<string> {
  const read = new Set(shown);
  // In evaluation order each reads only earlier ones, so from the last back.
  for (const total of derivedTotals.toReversed())
    if (read.has(total.fieldId))
      for (const id of derivedOperandIds(total.expression)) read.add(id);
  return read;
}

/**
 * A get's on-read totals (ADR-0094), each authorized through the shared
 * dependent read under its lines' list query. A total is withheld -- and its
 * record still answered -- when that read is denied, when the lines' query
 * filter is not one the provider executes, or when any policy narrowing
 * applies to the reader (owner Q4).
 */
async function authorizeRollups(
  currentPolicy: CurrentPolicyGateway,
  view: IssuedRequestRuntimeView,
  definition: RegisteredQueryDefinition,
  scope: {
    readonly members: readonly string[];
    readonly parameterId: string;
  } | null,
  narrowed: boolean,
  companies: readonly string[] | undefined,
  observePredicateReceipt:
    ((receipt: PredicateKernelReceipt) => void) | undefined,
  hidden: ReadonlySet<string>,
  only?: ReadonlySet<string>,
  own: OwnRecords = new Map(),
): Promise<AuthorizedRollups | undefined> {
  if (!definition.rollups?.length) return undefined;
  const authorized: string[] = [];
  const withheld: string[] = [];
  // Clocked time, and the time of a booking, use a registered get. Check each company against the
  // principal's grants and the workflow approver's original and live grants.
  const mayReadTime = async (total: CompiledRollup) => {
    const time = registeredQueryFromPinnedView(view, total.lineQueryId);
    if (
      !companies?.length ||
      !time?.legalEntityScope ||
      time.lifecycle !== 'active' ||
      time.queryType !== 'get' ||
      time.readModel?.capability.targetId !==
        (isBookedTimeRollup(total)
          ? BOOKING_USAGE_CAPABILITY
          : TIME_ENTRIES_READ_CAPABILITY) ||
      time.sourceEntityId !== total.lineEntityId ||
      time.permissionId !== total.timePermissionId
    )
      return false;
    for (const company of companies) {
      const decision = await authorizeCurrentPolicy(
        currentPolicy,
        view,
        time.permissionId,
        {
          kind: 'registeredSemanticDependentReadPolicyInput',
          queryId: time.queryId,
          requestId: view.requestId,
          schemaVersion: QUERY_POLICY_INPUT_VERSION,
          arguments: {
            legalEntityId: company,
            [time.legalEntityScope.operand.parameterId]: company,
          },
        },
      );
      if (
        decision.decision !== 'ALLOW' ||
        decision.policyVersion !== view.entryPolicyVersion
      )
        return false;
    }
    return true;
  };
  for (const rollup of definition.rollups) {
    // READ-SCOPE-1: a total over records that are not all the person's own is
    // withheld whole; a part of it would look like the whole.
    const others = [rollup, rollup.aggregandTotal].some(
      (total) =>
        total &&
        // The hours clocked on this very record are the record's own, and so
        // is the time of its booking.
        !(
          (isTimeEntryRollup(total) || isBookedTimeRollup(total)) &&
          total.lineEntityId === definition.sourceEntityId
        ) &&
        readsOthersRecords(own, definition.sourceEntityId, total.lineEntityId),
    );
    if (narrowed || others || (only && !only.has(rollup.fieldId))) {
      withheld.push(rollup.fieldId);
      continue;
    }
    // COST-HIDDEN-1: a total of the costs of the items that name this record.
    if (namesField(rollup, hidden)) {
      withheld.push(rollup.fieldId);
      continue;
    }
    if (isTimeEntryRollup(rollup) || isBookedTimeRollup(rollup)) {
      ((await mayReadTime(rollup)) ? authorized : withheld).push(
        rollup.fieldId,
      );
      continue;
    }
    const read = await authorizeDependentRead(
      currentPolicy,
      view,
      rollup.lineQueryId,
      {
        // G13: the aggregand, filter and window fields of the children.
        fieldIds: rollupChildFieldIds(rollup),
        // MADE-PLAN-1: found by the button's own stored link, not a relation.
        relationIds: new Set(isMadeRollup(rollup) ? [] : [rollup.relationId]),
        label: false,
      },
      scope,
      'registeredSemanticDependentReadPolicyInput',
      observePredicateReceipt,
    );
    if (read.sourceEntityId !== rollup.lineEntityId)
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'a total is read under a list query of its own lines',
        rollup.lineQueryId,
      );
    let allowed = read.decision === 'ALLOW' && read.predicateAccepted;
    // MADE-PLAN-1: an invoice's stage and currency are its own, so who may
    // not list the invoices is told nothing of their lines either.
    if (isMadeRollup(rollup) && rollup.made.kind === 'billed')
      for (const queryId of [
        rollup.made.documentQueryId,
        // A count of invoices is not lowered by a credit.
        ...(rollup.operator === 'count' ? [] : rollup.made.creditQueryIds),
      ]) {
        if (!allowed) break;
        const read = await authorizeDependentRead(
          currentPolicy,
          view,
          queryId,
          { fieldIds: new Set(), relationIds: new Set(), label: false },
          scope,
          'registeredSemanticDependentReadPolicyInput',
          observePredicateReceipt,
        );
        allowed = read.decision === 'ALLOW' && read.predicateAccepted;
      }
    // ROLLUPS-S1: a total of totals also reads the inner total's own
    // children; withheld unless that list is readable too, never partial.
    const inner = rollup.aggregandTotal;
    if (allowed && inner && isTimeEntryRollup(inner)) {
      allowed = await mayReadTime(inner);
    } else if (allowed && inner) {
      const innerRead = await authorizeDependentRead(
        currentPolicy,
        view,
        inner.lineQueryId,
        {
          fieldIds: rollupChildFieldIds(inner),
          relationIds: new Set([inner.relationId]),
          label: false,
        },
        scope,
        'registeredSemanticDependentReadPolicyInput',
        observePredicateReceipt,
      );
      if (innerRead.sourceEntityId !== inner.lineEntityId)
        throw new SharedListContractError(
          'LIST_FIELD_NOT_AUTHORIZED',
          'a total is read under a list query of its own lines',
          inner.lineQueryId,
        );
      allowed = innerRead.decision === 'ALLOW' && innerRead.predicateAccepted;
    }
    (allowed ? authorized : withheld).push(rollup.fieldId);
  }
  return Object.freeze({
    authorized: Object.freeze(authorized),
    withheld: Object.freeze(withheld),
  });
}

/** The fields of a query that are the shared name of its type; often none. */
function sharedNamesOf(
  definition: RegisteredSemanticQueryDefinition,
): ReadonlySet<string> {
  if (
    definition.queryType === 'aggregate' ||
    definition.legalEntityScope !== undefined ||
    definition.readModel !== undefined ||
    definition.tier !== 'q0' ||
    definition.lifecycle !== 'active' ||
    // A list its author narrowed by a field would tell that field's value by
    // which records it holds.
    inspectPredicateForExecution(definition.filter).outcome !== 'accepted'
  )
    return new Set();
  const names = sharedNameFieldIds(definition.sourceEntityId);
  return new Set(
    definition.selections
      .map((selection) => selection.fieldId)
      .filter((fieldId) => names.has(fieldId)),
  );
}

/**
 * SHARED-NAMES-1: whether a refusal still lets `fieldIds` be shown, because
 * each is part of the shared name. The policy says that the person may see
 * names; this says what a name is.
 */
function showsNamesOnly(
  decision: CurrentPolicyDecision,
  definition: RegisteredSemanticQueryDefinition,
  fieldIds: readonly string[],
): boolean {
  if (decision.decision !== 'DENY' || decision.namesOnly !== true) return false;
  const names = sharedNamesOf(definition);
  return names.size > 0 && fieldIds.every((fieldId) => names.has(fieldId));
}

/**
 * ROLE-CHOICES-1: whether a refusal still lets `fieldIds` be shown, because a
 * tick of the person's role shows this shared type and each is a field it
 * shows. Only for a plain query of the whole type.
 */
function showsSharedRecord(
  decision: CurrentPolicyDecision,
  definition: RegisteredSemanticQueryDefinition,
  fieldIds: readonly string[],
  /** The link of this type the other list goes through, when it is one. */
  throughLink?: string,
): boolean {
  if (
    decision.decision !== 'DENY' ||
    decision.sharedRecord !== true ||
    definition.queryType === 'aggregate' ||
    definition.legalEntityScope !== undefined ||
    // The page of one record may be read with figures beside it (what a customer
    // owes in every company). They are no field a tick shows, so they are cut
    // like any other; a list made of figures stays closed.
    (definition.readModel !== undefined && definition.queryType !== 'get') ||
    definition.tier !== 'q0' ||
    definition.lifecycle !== 'active' ||
    inspectPredicateForExecution(definition.filter).outcome !== 'accepted'
  )
    return false;
  const shown = sharedRecordFieldIds(definition.sourceEntityId);
  return (
    shown.size > 0 &&
    fieldIds.every((fieldId) => shown.has(fieldId)) &&
    (throughLink === undefined ||
      sharedRecordRelationIds(definition.sourceEntityId).has(throughLink))
  );
}

/** A field that the name or the tick of the person's role shows. */
const showsFields: typeof showsNamesOnly = (decision, definition, fieldIds) =>
  showsNamesOnly(decision, definition, fieldIds) ||
  showsSharedRecord(decision, definition, fieldIds);

/** Whether a request asks for records only: no map, timeline or diary. */
function asksForSharedRecord(
  definition: RegisteredSemanticQueryDefinition,
  argumentsValue: ImmutableJsonValue,
): boolean {
  if (!isRecord(argumentsValue)) return false;
  const allowed =
    definition.queryType === 'get'
      ? ['recordId', 'includeArchived', 'legalEntityId', 'relationTargets']
      : definition.queryType === 'list'
        ? ['list', 'includeArchived', 'limit', 'afterRecordId']
        : ['text', 'matchMode', 'limit', 'includeArchived'];
  if (!Object.keys(argumentsValue).every((key) => allowed.includes(key)))
    return false;
  // A link the company added is shown, sorted and narrowed by no more than a
  // field it added. What reads other records (figures, a searched child) asks
  // for those reads itself; a get's stated links are cut from its answer.
  if (!isRecord(argumentsValue.list)) return true;
  // RECORD-TREE-1: a tree is made of links, and names none of them here.
  if (argumentsValue.list.treeScope !== undefined) return false;
  const { figures, progress, relatedFilter, searchChildren, ...own } =
    argumentsValue.list;
  void [figures, progress, relatedFilter, searchChildren];
  return linksIn(own).every((id) =>
    sharedRecordRelationIds(definition.sourceEntityId).has(id),
  );
}

/** Every link a value names. */
const linksIn = (value: unknown): readonly string[] =>
  typeof value === 'string'
    ? value.includes(':relation.')
      ? [value]
      : []
    : typeof value === 'object' && value !== null
      ? Object.values(value).flatMap(linksIn)
      : [];

/** The links the pages of this type show that no tick does. */
function linksNotShown(
  view: IssuedRequestRuntimeView,
  { sourceEntityId }: RegisteredSemanticQueryDefinition,
): readonly string[] {
  const { payload } = view.projections.surface;
  const surfaces =
    isRecord(payload) && Array.isArray(payload.surfaces)
      ? payload.surfaces
      : [];
  const shown = sharedRecordRelationIds(sourceEntityId);
  return surfaces.flatMap((surface: unknown) => {
    if (!isRecord(surface) || typeof surface.dataSourceQueryId !== 'string')
      return [];
    const columns = [surface.list, surface.composition].flatMap((part) =>
      isRecord(part)
        ? [part.columns, part.fields].flatMap((list) =>
            Array.isArray(list) ? (list as unknown[]) : [],
          )
        : [],
    );
    const links = columns.flatMap((column) =>
      isRecord(column) ? linksIn(column.field) : [],
    );
    return links.length > 0 &&
      registeredSemanticQueryFromPinnedView(view, surface.dataSourceQueryId)
        ?.sourceEntityId === sourceEntityId
      ? links.filter((id) => !shown.has(id))
      : [];
  });
}

/** Everything this query could answer that the tick does not show. */
function notShownFields(
  view: IssuedRequestRuntimeView,
  definition: RegisteredSemanticQueryDefinition,
): readonly string[] {
  if (definition.queryType === 'aggregate') return [];
  const shown = sharedRecordFieldIds(definition.sourceEntityId);
  return [
    ...definition.selections.map((selection) => selection.fieldId),
    ...(definition.rollups ?? []).map((total) => total.fieldId),
    ...(definition.derivedTotals ?? []).map((total) => total.fieldId),
    ...calculatedDisplaysForQuery(view, definition.queryId).map(
      ({ declaration }) => declaration.fieldId,
    ),
  ].filter((fieldId) => !shown.has(fieldId));
}

/** The answer once more without whatever the tick does not show. */
function sharedRecordResult(
  result: SemanticQueryResultEnvelope,
  entityId: string,
): SemanticQueryResultEnvelope {
  const shown = sharedRecordFieldIds(entityId);
  const links = sharedRecordRelationIds(entityId);
  const extra = new Set(
    result.records.flatMap((record) =>
      [
        ...Object.keys(record.values),
        ...Object.keys(record.displayValues ?? {}),
      ].filter((fieldId) => !shown.has(fieldId)),
    ),
  );
  const cut = extra.size ? resultWithoutFields(result, extra) : result;
  return cut.records.some(({ relationLabels }) =>
    Object.keys(relationLabels ?? {}).some((id) => !links.has(id)),
  )
    ? Object.freeze({
        ...cut,
        records: Object.freeze(
          cut.records.map((record) =>
            Object.freeze({
              ...record,
              relationLabels: Object.freeze(
                Object.fromEntries(
                  Object.entries(record.relationLabels ?? {}).filter(([id]) =>
                    links.has(id),
                  ),
                ),
              ),
            }),
          ),
        ),
      })
    : cut;
}

/**
 * The list settings that read nothing but the listed record's own shown
 * fields. Any other one (a linked record, a parent, a figure, a sum, a count,
 * a viewer's own rows) would tell something that is hidden.
 */
const NAMES_ONLY_LIST_KEYS: ReadonlySet<string> = new Set([
  'afterRecordId',
  'cursor',
  'fieldFilters',
  'matchMode',
  'outputMode',
  'pageOffset',
  'pageSize',
  'recordIds',
  'relationLabels',
  'schemaVersion',
  'search',
  'searchChildren',
  'sort',
]);

/** Whether a request asks for nothing but the records' shown fields. */
function asksForNamesOnly(
  definition: RegisteredSemanticQueryDefinition,
  argumentsValue: ImmutableJsonValue,
): boolean {
  if (!isRecord(argumentsValue)) return false;
  const allowed =
    definition.queryType === 'get'
      ? ['recordId', 'includeArchived']
      : definition.queryType === 'list'
        ? ['list', 'includeArchived', 'limit', 'afterRecordId']
        : ['text', 'matchMode', 'limit', 'includeArchived'];
  if (Object.keys(argumentsValue).some((key) => !allowed.includes(key)))
    return false;
  const list = argumentsValue.list;
  return (
    list === undefined ||
    (isRecord(list) &&
      Object.keys(list).every((key) => NAMES_ONLY_LIST_KEYS.has(key)) &&
      Array.isArray(list.relationLabels) &&
      list.relationLabels.length === 0)
  );
}

/** The definition with the shared name as the only thing it can answer. */
function namesOnlyDefinition(
  definition: RegisteredSemanticQueryDefinition,
): RegisteredQueryDefinition {
  if (definition.queryType === 'aggregate')
    throw new MalformedPinnedQueryCatalogError('a total has no name');
  const names = sharedNamesOf(definition);
  // Named one by one: a total, a sum or anything added later is not carried.
  return Object.freeze({
    filter: definition.filter,
    ...(definition.infrastructure && {
      infrastructure: definition.infrastructure,
    }),
    lifecycle: definition.lifecycle,
    maximumResultCount: definition.maximumResultCount,
    permissionId: definition.permissionId,
    queryId: definition.queryId,
    queryType: definition.queryType,
    ...(definition.resolveMatchKeys && {
      resolveMatchKeys: Object.freeze(
        definition.resolveMatchKeys.filter((key) => names.has(key.fieldId)),
      ),
    }),
    selections: Object.freeze(
      definition.selections.filter((selection) => names.has(selection.fieldId)),
    ),
    sourceEntityId: definition.sourceEntityId,
    tier: definition.tier,
  });
}

/** Which of `fieldIds` this query would answer, calculated ones included. */
function answeredFields(
  view: IssuedRequestRuntimeView,
  definition: RegisteredSemanticQueryDefinition,
  fieldIds: ReadonlySet<string>,
): ReadonlySet<string> {
  if (fieldIds.size === 0 || definition.queryType === 'aggregate')
    return new Set();
  return new Set(
    [
      ...definition.selections.map((selection) => selection.fieldId),
      ...calculatedDisplaysForQuery(view, definition.queryId).map(
        ({ declaration }) => declaration.fieldId,
      ),
      // LOOKUP-KEEP-1: a total of withheld values is named as withheld too.
      ...('rollups' in definition ? (definition.rollups ?? []) : []).map(
        ({ fieldId }) => fieldId,
      ),
      ...('derivedTotals' in definition
        ? (definition.derivedTotals ?? [])
        : []
      ).map(({ fieldId }) => fieldId),
    ].filter((fieldId) => fieldIds.has(fieldId)),
  );
}

/** The answer, rebuilt from the shown fields alone, whatever was returned. */
function namesOnlyResult(
  result: SemanticQueryResultEnvelope,
  names: ReadonlySet<string>,
): SemanticQueryResultEnvelope {
  const shown = <T>(values: Readonly<Record<string, T>>) =>
    Object.freeze(
      Object.fromEntries(
        Object.entries(values).filter(([fieldId]) => names.has(fieldId)),
      ),
    );
  return Object.freeze({
    ...result,
    records: Object.freeze(
      result.records.map((record) =>
        Object.freeze({
          archived: record.archived,
          entityId: record.entityId,
          namesOnly: true as const,
          recordId: record.recordId,
          revision: record.revision,
          values: shown(record.values),
          ...(record.displayValues
            ? { displayValues: shown(record.displayValues) }
            : {}),
        }),
      ),
    ),
  });
}

/** Which of a get's on-read totals the reader may read (ADR-0094). */
export interface AuthorizedRollups {
  readonly authorized: readonly string[];
  readonly withheld: readonly string[];
  /** TOTALS-LINE-1: of the withheld, those over records this person may list
   * but sees only their own of. */
  readonly own?: readonly string[];
}

/**
 * Every query the figures of a list read, with the fields and links they name.
 * The read of the list and the question whether a person may open it go by
 * this one list (SMALL-CURES-1).
 */
function figureReads(
  view: IssuedRequestRuntimeView,
  figures: NonNullable<SharedListQueryRequest['figures']>,
  scope: { readonly members: readonly string[] } | null,
  listed: (
    from: IssuedRequestRuntimeView,
    queryId: string,
  ) => ReturnType<typeof dependentQueryWithoutFields>,
) {
  const reads = new Map<
    string,
    {
      fieldIds: Set<string>;
      relationIds: Set<string>;
      label: boolean;
    }
  >();
  const use = (
    queryId: string,
    fieldIds: readonly string[],
    relationId?: string,
    label = false,
  ) => {
    const entry = reads.get(queryId) ?? {
      fieldIds: new Set<string>(),
      relationIds: new Set<string>(),
      label: false,
    };
    for (const fieldId of fieldIds) entry.fieldIds.add(fieldId);
    if (relationId) entry.relationIds.add(relationId);
    entry.label ||= label;
    reads.set(queryId, entry);
  };
  // A parent reached through a reference field is joined on the record id
  // the rows hold: the rows' query must select the field that holds it.
  const referenced = (within: { readonly referenceFieldId?: string }) =>
    within.referenceFieldId === undefined ? [] : [within.referenceFieldId];
  const stockByFigure: Record<string, StockSettlementRead> = {};
  for (const sum of figures.sums) {
    if (sum.settledStockOperationId !== undefined) {
      const stock = stockSettlementRead(
        view.projections.operation.payload,
        sum.settledStockOperationId,
      );
      if (
        !stock ||
        !scope ||
        stock.hostItemRelationId !== sum.rows.matchFieldId ||
        stock.hostQuantityFieldId !== sum.rows.quantityFieldId ||
        stock.hostParentRelationId !== sum.within?.relationId
      )
        throw new SharedListContractError(
          'LIST_FIELD_NOT_AUTHORIZED',
          'a stock remainder requires its own confirmed stock actions',
          sum.figureId,
        );
      // Authorization includes every operand of the correlated slip
      // and return reads, even when no matching slip exists yet.
      for (const [queryId, entity, field, links] of [
        [
          stock.lineQueryId,
          stock.lineEntityId,
          stock.lineQuantityFieldId,
          [
            stock.lineOriginRelationId,
            stock.lineParentRelationId,
            stock.lineItemRelationId,
          ],
        ],
        [
          stock.slipQueryId,
          stock.slipEntityId,
          stock.slipStateFieldId,
          [stock.slipHostRelationId],
        ],
        ...(stock.direction === 'demand'
          ? [
              [
                stock.returnQueryId,
                stock.returnEntityId,
                stock.returnStateFieldId,
                [stock.returnSlipRelationId, stock.returnHostRelationId],
              ] as const,
              ...(stock.returnLine
                ? [
                    [
                      stock.returnLine.queryId,
                      stock.returnLine.entityId,
                      stock.returnLine.quantityFieldId,
                      [
                        stock.returnLine.parentRelationId,
                        stock.returnLine.originalLineRelationId,
                      ],
                    ] as const,
                  ]
                : []),
              ...(stock.returnLine?.closedFieldId !== undefined
                ? [
                    [
                      stock.returnLine.queryId,
                      stock.returnLine.entityId,
                      stock.returnLine.closedFieldId,
                      [stock.returnLine.parentRelationId],
                    ] as const,
                  ]
                : []),
            ]
          : [stock.sentBack, stock.takenBack].flatMap((back) =>
              back
                ? [
                    [
                      back.queryId,
                      back.entityId,
                      back.stateFieldId,
                      [undefined],
                    ] as const,
                    [
                      back.lineQueryId,
                      back.lineEntityId,
                      back.quantityFieldId,
                      [back.parentRelationId, back.originalLineRelationId],
                    ] as const,
                  ]
                : [],
            )),
      ] as const) {
        const dep = listed(view, queryId);
        if (!dep?.legalEntityScope || dep.sourceEntityId !== entity)
          throw new SharedListContractError(
            'LIST_FIELD_NOT_AUTHORIZED',
            'stock settlement requires the declared company-scoped query',
            queryId,
          );
        for (const link of links) use(queryId, [field], link);
      }
      stockByFigure[sum.figureId] = stock;
    }
    // BOM-5: rows matched through their link to the listed record read
    // that relation, and a settled number is a field the rows' query
    // must select, as the quantity is.
    const throughLink = sum.rows.matchThrough === 'relation';
    use(
      sum.rows.queryId,
      [
        ...(throughLink ? [] : [sum.rows.matchFieldId]),
        ...(sum.rows.quantityFieldId ? [sum.rows.quantityFieldId] : []),
        ...(sum.settledFieldId ? [sum.settledFieldId] : []),
        ...(sum.within ? referenced(sum.within) : []),
      ],
      throughLink ? sum.rows.matchFieldId : undefined,
    );
    if (sum.within)
      use(sum.within.queryId, [sum.within.fieldId], sum.within.relationId);
    if (sum.related)
      use(sum.related.queryId, [sum.related.fieldId], sum.related.relationId);
  }
  // A choice's company percentage reads the List's own company through a
  // list of the companies, joined without a company as a label is.
  for (const choice of figures.choices ?? [])
    for (const value of [
      ...choice.cases.map((entry) => entry.value),
      choice.otherwise,
    ])
      if (value && 'percent' in value)
        use(
          value.percent.company.queryId,
          [value.percent.company.fieldId],
          undefined,
          true,
        );
  for (const latest of figures.latest ?? []) {
    use(latest.rows.queryId, [
      latest.rows.matchFieldId,
      ...referenced(latest.within),
    ]);
    use(
      latest.within.queryId,
      [latest.within.fieldId, latest.byFieldId, latest.valueFieldId],
      latest.within.relationId,
    );
    use(latest.label.queryId, [latest.label.fieldId], undefined, true);
  }
  return { reads, stockByFigure };
}

async function authorizeSharedListProjection(
  currentPolicy: CurrentPolicyGateway,
  view: IssuedRequestRuntimeView,
  sourceDefinition: RegisteredQueryDefinition,
  query: NonNullable<ReturnType<typeof parseSharedListArguments>>,
  observePredicateReceipt:
    ((receipt: PredicateKernelReceipt) => void) | undefined,
  recordDenied: (queryId: string, policyVersion: string) => Promise<void>,
  /** The companies the listed query reads, as its own declared operand. */
  scope: {
    readonly members: readonly string[];
    readonly parameterId: string;
  } | null = null,
  /** COST-HIDDEN-1: fields that no query read here offers this reader. */
  hidden: ReadonlySet<string> = new Set(),
  /** READ-SCOPE-1: the types of which the reader sees only their own. */
  own: OwnRecords = new Map(),
  /** SMART-LIST-1: the figures the reader may have, asked by their own rights. */
  engine: AuthorizedEngineFigures | null = null,
): Promise<AuthorizedSharedListRequest | null> {
  const shownToReader = (from: IssuedRequestRuntimeView, queryId: string) =>
    dependentQueryWithoutFields(from, queryId, hidden);
  const listed = (from: IssuedRequestRuntimeView, queryId: string) =>
    missingFromSelection(from, 'reads', queryId, scope?.members ?? [])
      ? undefined
      : shownToReader(from, queryId);
  /** A link's name is joined under the same condition as the list's rows. */
  const ownOf = (entityId: string) => {
    const plans = own.get(entityId);
    return plans ? { own: plans } : {};
  };
  /** A sum, a check or a search over records of others is refused whole. */
  const refuseOthers = async (queryId: string, entityId: string) => {
    if (!readsOthersRecords(own, sourceDefinition.sourceEntityId, entityId))
      return;
    await recordDenied(queryId, view.entryPolicyVersion);
    throw new SemanticQueryPolicyDeniedError(queryId, view);
  };
  if (
    query.sumField &&
    !sourceDefinition.listSumFields?.includes(query.sumField)
  ) {
    throw new SharedListContractError(
      'LIST_FIELD_NOT_AUTHORIZED',
      'a list sum uses a field declared as a measure by its query',
      query.sumField,
    );
  }
  authorizeSharedListFields(query, {
    selectedFieldIds: new Set(
      sourceDefinition.selections.map((selection) => selection.fieldId),
    ),
    engine,
  });
  let progress: AuthorizedSharedListProgress | undefined;
  if (query.progress) {
    const entityIds: Record<'done' | 'lines', string> = {
      done: '',
      lines: '',
    };
    for (const role of ['lines', 'done'] as const) {
      const summedRows = query.progress[role];
      const summed = listed(view, summedRows.queryId);
      // Progress sums company rows inside the listed row's own company, so
      // unlike a label it may read a company-scoped list; what it may not read
      // is anything narrower than the whole entity, as its filter would drop.
      if (
        !summed ||
        summed.lifecycle !== 'active' ||
        summed.tier !== 'q0' ||
        summed.queryType !== 'list' ||
        !summed.selections.some(
          (selection) => selection.fieldId === summedRows.fieldId,
        )
      ) {
        throw new SharedListContractError(
          'LIST_FIELD_NOT_AUTHORIZED',
          'list progress must sum a selected field of an active pinned list query',
          summedRows.queryId,
        );
      }
      // Decided for the companies the list reads, so a company-scoped grant
      // answers for exactly the rows the statement will add up.
      const decision = await authorizeCurrentPolicy(
        currentPolicy,
        view,
        summed.permissionId,
        Object.freeze({
          arguments: Object.freeze({
            fieldId: summedRows.fieldId,
            relationId: summedRows.relationId,
            ...(scope
              ? { [scope.parameterId]: Object.freeze([...scope.members]) }
              : {}),
          }),
          kind: 'registeredSemanticListProgressPolicyInput',
          queryId: summed.queryId,
          requestId: view.requestId,
          schemaVersion: QUERY_POLICY_INPUT_VERSION,
        }),
      );
      if (decision.decision === 'DENY') {
        await recordDenied(summed.queryId, decision.policyVersion);
        throw new SemanticQueryPolicyDeniedError(summed.queryId, view);
      }
      const predicateReceipt = inspectPredicateForExecution(summed.filter);
      observePredicateReceiptSafely(observePredicateReceipt, predicateReceipt);
      if (predicateReceipt.outcome !== 'accepted') return null;
      await refuseOthers(summed.queryId, summed.sourceEntityId);
      entityIds[role] = summed.sourceEntityId;
    }
    // The supply (SUPPLY-WARNINGS): every query it reads, with the fields and
    // relations it names there -- one current-policy decision per query and
    // request, for the companies the List reads, as the figures are. A denial
    // refuses by that query's name; the web runtime may read the List again
    // without the supply where it is declared supplementary.
    const supply = query.progress.supply;
    let supplyEntityIds: Record<string, string> | undefined;
    if (supply) {
      const lines = listed(view, query.progress.lines.queryId);
      if (
        !lines?.selections.some(
          (selection) => selection.fieldId === supply.itemFieldId,
        )
      )
        throw new SharedListContractError(
          'LIST_FIELD_NOT_AUTHORIZED',
          "list supply names a line's item by a field its lines' query selects",
          supply.itemFieldId,
        );
      supplyEntityIds = {};
      for (const [queryId, read] of sharedListSupplyReads(supply)) {
        const supplied = listed(view, queryId);
        if (
          !supplied ||
          supplied.lifecycle !== 'active' ||
          supplied.tier !== 'q0' ||
          supplied.queryType !== 'list' ||
          supplied.readModel !== undefined ||
          ![...read.fieldIds].every((fieldId) =>
            supplied.selections.some(
              (selection) => selection.fieldId === fieldId,
            ),
          )
        )
          throw new SharedListContractError(
            'LIST_FIELD_NOT_AUTHORIZED',
            'list supply must read selected fields of active pinned list queries',
            queryId,
          );
        const decision = await authorizeCurrentPolicy(
          currentPolicy,
          view,
          supplied.permissionId,
          Object.freeze({
            arguments: Object.freeze({
              fieldIds: Object.freeze([...read.fieldIds].sort()),
              relationIds: Object.freeze([...read.relationIds].sort()),
              ...(scope && supplied.legalEntityScope !== undefined
                ? { [scope.parameterId]: Object.freeze([...scope.members]) }
                : {}),
            }),
            kind: 'registeredSemanticListSupplyPolicyInput',
            queryId: supplied.queryId,
            requestId: view.requestId,
            schemaVersion: QUERY_POLICY_INPUT_VERSION,
          }),
        );
        if (decision.decision === 'DENY') {
          await recordDenied(supplied.queryId, decision.policyVersion);
          throw new SemanticQueryPolicyDeniedError(supplied.queryId, view);
        }
        const predicateReceipt = inspectPredicateForExecution(supplied.filter);
        observePredicateReceiptSafely(
          observePredicateReceipt,
          predicateReceipt,
        );
        if (predicateReceipt.outcome !== 'accepted') return null;
        await refuseOthers(supplied.queryId, supplied.sourceEntityId);
        supplyEntityIds[supplied.queryId] = supplied.sourceEntityId;
      }
    }
    progress = Object.freeze({
      ...query.progress,
      doneEntityId: entityIds.done,
      linesEntityId: entityIds.lines,
      ...(supplyEntityIds
        ? { supplyEntityIds: Object.freeze(supplyEntityIds) }
        : {}),
    });
  }
  let figures: AuthorizedSharedListFigures | undefined;
  if (query.figures) {
    // Every query the figures read, with the fields and relations they name:
    // one current-policy decision per query and request, decided for the
    // companies the List reads, as progress is. A label query is read without
    // a company, so it must be one that shows the whole entity.
    const { reads, stockByFigure } = figureReads(
      view,
      query.figures,
      scope,
      listed,
    );
    const entityIds: Record<string, string> = {};
    for (const [queryId, read] of reads) {
      const authorized = await authorizeDependentRead(
        currentPolicy,
        view,
        queryId,
        read,
        scope,
        'registeredSemanticListFiguresPolicyInput',
        observePredicateReceipt,
        hidden,
      );
      if (authorized.decision === 'DENY') {
        await recordDenied(queryId, authorized.policyVersion);
        throw new SemanticQueryPolicyDeniedError(queryId, view);
      }
      if (!authorized.predicateAccepted) return null;
      await refuseOthers(queryId, authorized.sourceEntityId);
      entityIds[queryId] = authorized.sourceEntityId;
    }
    figures = Object.freeze({
      entityIds: Object.freeze(entityIds),
      figures: query.figures,
      ...(Object.keys(stockByFigure).length
        ? { stockByFigure: Object.freeze(stockByFigure) }
        : {}),
    });
  }
  const relationLabels = [];
  for (const relation of query.relationLabels) {
    const targetDefinition = listed(view, relation.queryId);
    if (
      !targetDefinition ||
      targetDefinition.lifecycle !== 'active' ||
      targetDefinition.tier !== 'q0' ||
      targetDefinition.queryType !== 'list' ||
      !targetDefinition.selections.some(
        (selection) => selection.fieldId === relation.fieldId,
      )
    ) {
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'relation label must use a selected field from an active pinned list query',
        relation.fieldId,
      );
    }
    const decision = await authorizeCurrentPolicy(
      currentPolicy,
      view,
      targetDefinition.permissionId,
      Object.freeze({
        arguments: Object.freeze({
          fieldId: relation.fieldId,
          relationId: relation.relationId,
          // SHARED-LISTS-2: a link to a record one company owns is decided for
          // the companies the list reads, which the join is held to as well.
          // A link to a record every company shares names no company.
          ...(scope && targetDefinition.legalEntityScope !== undefined
            ? { [scope.parameterId]: Object.freeze([...scope.members]) }
            : {}),
        }),
        kind: 'registeredSemanticListRelationPolicyInput',
        queryId: targetDefinition.queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
      }),
    );
    if (
      decision.decision === 'DENY' &&
      !showsFields(decision, targetDefinition, [relation.fieldId])
    ) {
      await recordDenied(targetDefinition.queryId, decision.policyVersion);
      throw new SemanticQueryPolicyDeniedError(targetDefinition.queryId, view);
    }
    const predicateReceipt = inspectPredicateForExecution(
      targetDefinition.filter,
    );
    observePredicateReceiptSafely(observePredicateReceipt, predicateReceipt);
    if (predicateReceipt.outcome !== 'accepted') return null;
    relationLabels.push(
      Object.freeze({
        ...relation,
        targetEntityId: targetDefinition.sourceEntityId,
        ...ownOf(targetDefinition.sourceEntityId),
      }),
    );
  }
  const referenceLabels: AuthorizedSharedListReferenceLabel[] = [];
  for (const reference of query.referenceLabels ?? []) {
    const targetDefinition = listed(view, reference.queryId);
    // A label is joined on the target's record id without the target's own
    // company scope, so only a list that shows the whole entity may supply it.
    if (
      !targetDefinition ||
      targetDefinition.lifecycle !== 'active' ||
      targetDefinition.tier !== 'q0' ||
      targetDefinition.queryType !== 'list' ||
      targetDefinition.legalEntityScope !== undefined ||
      !targetDefinition.selections.some(
        (selection) => selection.fieldId === reference.fieldId,
      )
    ) {
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'reference label must use a selected field of an active, unscoped pinned list query',
        reference.fieldId,
      );
    }
    const decision = await authorizeCurrentPolicy(
      currentPolicy,
      view,
      targetDefinition.permissionId,
      Object.freeze({
        arguments: Object.freeze({
          fieldId: reference.fieldId,
          referenceId: reference.referenceId,
          sourceFieldId: reference.sourceFieldId,
        }),
        kind: 'registeredSemanticListReferencePolicyInput',
        queryId: targetDefinition.queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
      }),
    );
    if (
      decision.decision === 'DENY' &&
      !showsFields(decision, targetDefinition, [reference.fieldId])
    ) {
      await recordDenied(targetDefinition.queryId, decision.policyVersion);
      throw new SemanticQueryPolicyDeniedError(targetDefinition.queryId, view);
    }
    const predicateReceipt = inspectPredicateForExecution(
      targetDefinition.filter,
    );
    observePredicateReceiptSafely(observePredicateReceipt, predicateReceipt);
    if (predicateReceipt.outcome !== 'accepted') return null;
    referenceLabels.push(
      Object.freeze({
        ...reference,
        targetEntityId: targetDefinition.sourceEntityId,
        ...ownOf(targetDefinition.sourceEntityId),
      }),
    );
  }
  let relatedFilter: AuthorizedSharedListRelatedFilter | undefined;
  if (query.relatedFilter) {
    const related = query.relatedFilter;
    const relatedDefinition = listed(view, related.queryId);
    // The existence check reads the related entity as a whole, so its list
    // must be one that shows the whole entity: an admitted Q0 predicate and no
    // company scope. Anything narrower is refused rather than approximated.
    if (
      !relatedDefinition ||
      relatedDefinition.lifecycle !== 'active' ||
      relatedDefinition.tier !== 'q0' ||
      relatedDefinition.queryType !== 'list' ||
      relatedDefinition.legalEntityScope !== undefined ||
      !related.fieldFilters.every((filter) =>
        relatedDefinition.selections.some(
          (selection) => selection.fieldId === filter.fieldId,
        ),
      )
    ) {
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'related filter must use selected fields of an active, unfiltered, unscoped pinned list query',
        related.queryId,
      );
    }
    const decision = await authorizeCurrentPolicy(
      currentPolicy,
      view,
      relatedDefinition.permissionId,
      Object.freeze({
        arguments: Object.freeze({
          fieldIds: Object.freeze(
            related.fieldFilters.map((filter) => filter.fieldId),
          ),
          relationId: related.relationId,
        }),
        kind: 'registeredSemanticListRelatedFilterPolicyInput',
        queryId: relatedDefinition.queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
      }),
    );
    if (
      decision.decision === 'DENY' &&
      !showsSharedRecord(
        decision,
        relatedDefinition,
        related.fieldFilters.map((filter) => filter.fieldId),
        related.relationId,
      )
    ) {
      await recordDenied(relatedDefinition.queryId, decision.policyVersion);
      throw new SemanticQueryPolicyDeniedError(relatedDefinition.queryId, view);
    }
    const predicateReceipt = inspectPredicateForExecution(
      relatedDefinition.filter,
    );
    observePredicateReceiptSafely(observePredicateReceipt, predicateReceipt);
    if (predicateReceipt.outcome !== 'accepted') return null;
    await refuseOthers(
      relatedDefinition.queryId,
      relatedDefinition.sourceEntityId,
    );
    relatedFilter = Object.freeze({
      ...related,
      relatedEntityId: relatedDefinition.sourceEntityId,
    });
  }
  // CATALOG-EXTRAS: children whose text also answers the search. The match
  // reads the child entity whole, so its list must show the whole entity:
  // an admitted Q0 predicate, no company scope and no read model. Read only
  // when there is text to search: an unsearched List reads no child, so a
  // withheld child read refuses the search, never the List.
  const searchChildren: AuthorizedSharedListSearchChild[] = [];
  for (const child of query.search.trim() === ''
    ? []
    : (query.searchChildren ?? [])) {
    const childDefinition = listed(view, child.queryId);
    if (
      !childDefinition ||
      childDefinition.lifecycle !== 'active' ||
      childDefinition.tier !== 'q0' ||
      childDefinition.queryType !== 'list' ||
      childDefinition.legalEntityScope !== undefined ||
      childDefinition.readModel !== undefined ||
      !childDefinition.selections.some(
        (selection) => selection.fieldId === child.fieldId,
      )
    ) {
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'a searched child must use a selected field of an active, unscoped pinned list query',
        child.queryId,
      );
    }
    const decision = await authorizeCurrentPolicy(
      currentPolicy,
      view,
      childDefinition.permissionId,
      Object.freeze({
        arguments: Object.freeze({
          fieldId: child.fieldId,
          relationId: child.relationId,
        }),
        kind: 'registeredSemanticListSearchChildPolicyInput',
        queryId: childDefinition.queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
      }),
    );
    if (
      decision.decision === 'DENY' &&
      !showsNamesOnly(decision, childDefinition, [child.fieldId]) &&
      !showsSharedRecord(
        decision,
        childDefinition,
        [child.fieldId],
        child.relationId,
      )
    ) {
      await recordDenied(childDefinition.queryId, decision.policyVersion);
      throw new SemanticQueryPolicyDeniedError(childDefinition.queryId, view);
    }
    const predicateReceipt = inspectPredicateForExecution(
      childDefinition.filter,
    );
    observePredicateReceiptSafely(observePredicateReceipt, predicateReceipt);
    if (predicateReceipt.outcome !== 'accepted') return null;
    await refuseOthers(childDefinition.queryId, childDefinition.sourceEntityId);
    searchChildren.push(
      Object.freeze({
        ...child,
        childEntityId: childDefinition.sourceEntityId,
      }),
    );
  }
  const { otherNames, sameWords } = await namesToSearch(
    currentPolicy,
    view,
    sourceDefinition,
    query,
    scope,
    listed,
    own,
  );
  // SMALL-GAPS-271: which rows answer tells the stage or choice of the record
  // they link to, so it takes the full right to that record type's own list,
  // for a field this person is shown there. A link to a record that is not
  // their own is told nothing about (`ownOf`), as its name is not.
  const linkedTargets: Record<
    string,
    { readonly targetEntityId: string } & ReturnType<typeof ownOf>
  > = {};
  for (const linked of [
    ...(query.linkedFilters ?? []),
    ...(query.viewCounts ?? []).flatMap((count) => count.linkedFilters ?? []),
    // SMART-LIST-1: and by any other value of it that a condition compares.
    ...[query, ...(query.viewCounts ?? [])].flatMap(({ conditions }) =>
      conditions ? linkedReadsOf(conditions) : [],
    ),
  ]) {
    const target = listed(view, linked.queryId);
    if (
      !target ||
      target.lifecycle !== 'active' ||
      target.tier !== 'q0' ||
      target.queryType !== 'list' ||
      !target.selections.some(({ fieldId }) => fieldId === linked.fieldId)
    )
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'a condition on a linked record reads a field its own list shows',
        linked.fieldId,
      );
    if (Object.hasOwn(linkedTargets, linked.queryId)) continue;
    const decision = await authorizeCurrentPolicy(
      currentPolicy,
      view,
      target.permissionId,
      Object.freeze({
        arguments: Object.freeze({
          fieldId: linked.fieldId,
          relationId: linked.relationId,
          ...(scope && target.legalEntityScope !== undefined
            ? { [scope.parameterId]: Object.freeze([...scope.members]) }
            : {}),
        }),
        kind: 'registeredSemanticListRelationPolicyInput',
        queryId: target.queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
      }),
    );
    if (decision.decision === 'DENY') {
      await recordDenied(target.queryId, decision.policyVersion);
      throw new SemanticQueryPolicyDeniedError(target.queryId, view);
    }
    const predicateReceipt = inspectPredicateForExecution(target.filter);
    observePredicateReceiptSafely(observePredicateReceipt, predicateReceipt);
    if (predicateReceipt.outcome !== 'accepted') return null;
    linkedTargets[linked.queryId] = Object.freeze({
      targetEntityId: target.sourceEntityId,
      ...ownOf(target.sourceEntityId),
    });
  }
  // RECORD-TREE-1: what stands under a record tells of that record, so it takes
  // the full right to the list of its type. By a link of the rows it also tells
  // where the linked record stands, so it takes the full right to that type's
  // list too: a name or a tick of it, enough for the label, shows no such link. A record kept from this person is
  // answered in the statement as one that is not there.
  let treeTop: AuthorizedSharedListRequest['treeTop'];
  if (query.treeScope) {
    const { treeId, queryId, relationId } = query.treeScope;
    const tree = pinnedRecordTrees(view.projections.surface.payload).find(
      (one) => one.treeId === treeId,
    );
    const top = listed(view, queryId);
    const stands = (entityId: string) =>
      tree?.links.some(({ from, to }) => from === entityId || to === entityId);
    if (
      !top ||
      top.lifecycle !== 'active' ||
      top.tier !== 'q0' ||
      top.queryType !== 'list' ||
      !stands(top.sourceEntityId) ||
      // The rows stand in the tree themselves, or by a link whose name this
      // list shows, which was authorized above.
      !(relationId === undefined
        ? stands(sourceDefinition.sourceEntityId)
        : relationLabels.some(
            (one) =>
              one.relationId === relationId && stands(one.targetEntityId),
          ))
    )
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'a list is kept to a tree its records stand in, or link into',
        treeId,
      );
    const linked = relationLabels.find((one) => one.relationId === relationId);
    const linkedList = linked && listed(view, linked.queryId);
    for (const asked of [top, ...(linkedList ? [linkedList] : [])]) {
      const decision = await authorizeCurrentPolicy(
        currentPolicy,
        view,
        asked.permissionId,
        Object.freeze({
          arguments: Object.freeze({
            treeId,
            ...(scope && asked.legalEntityScope !== undefined
              ? { [scope.parameterId]: Object.freeze([...scope.members]) }
              : {}),
          }),
          kind: 'registeredSemanticListRelationPolicyInput',
          queryId: asked.queryId,
          requestId: view.requestId,
          schemaVersion: QUERY_POLICY_INPUT_VERSION,
        }),
      );
      if (decision.decision === 'DENY') {
        await recordDenied(asked.queryId, decision.policyVersion);
        throw new SemanticQueryPolicyDeniedError(asked.queryId, view);
      }
      const predicateReceipt = inspectPredicateForExecution(asked.filter);
      observePredicateReceiptSafely(observePredicateReceipt, predicateReceipt);
      if (predicateReceipt.outcome !== 'accepted') return null;
    }
    const linkedOwn = linked && own.get(linked.targetEntityId);
    treeTop = Object.freeze({
      targetEntityId: top.sourceEntityId,
      ...ownOf(top.sourceEntityId),
      ...(linkedOwn ? { linkedOwn } : {}),
    });
  }
  return Object.freeze({
    query,
    ...(engine ? { engine } : {}),
    ...(treeTop ? { treeTop } : {}),
    ...(Object.keys(linkedTargets).length
      ? { linkedTargets: Object.freeze(linkedTargets) }
      : {}),
    relationLabels: Object.freeze(relationLabels),
    ...(query.referenceLabels
      ? { referenceLabels: Object.freeze(referenceLabels) }
      : {}),
    ...(relatedFilter ? { relatedFilter } : {}),
    ...(progress ? { progress } : {}),
    ...(figures ? { figures } : {}),
    ...(query.searchChildren
      ? { searchChildren: Object.freeze(searchChildren) }
      : {}),
    ...(otherNames.length ? { otherNames: Object.freeze(otherNames) } : {}),
    ...(sameWords.length ? { sameWords: Object.freeze(sameWords) } : {}),
  });
}

/**
 * OTHER-NAMES-1: what a search of this list also reads: the types whose rows are
 * other names of its records, and the words that mean the same. Each is asked
 * for by the right of its own list, in the companies the list reads. One that
 * is kept from the person, or of which they see only their own, is left out: the
 * search finds what it finds without it.
 */
async function namesToSearch(
  currentPolicy: CurrentPolicyGateway,
  view: IssuedRequestRuntimeView,
  sourceDefinition: RegisteredQueryDefinition,
  query: NonNullable<ReturnType<typeof parseSharedListArguments>>,
  scope: {
    readonly members: readonly string[];
    readonly parameterId: string;
  } | null,
  listed: (
    from: IssuedRequestRuntimeView,
    queryId: string,
  ) => RegisteredQueryDefinition | undefined,
  own: OwnRecords,
): Promise<{
  readonly otherNames: AuthorizedSharedListSearchChild[];
  readonly sameWords: { entityId: string; fieldId: string }[];
}> {
  const otherNames: AuthorizedSharedListSearchChild[] = [];
  const sameWords: { entityId: string; fieldId: string }[] = [];
  if (query.search.trim() === '') return { otherNames, sameWords };
  for (const one of otherNamesOfView(view)) {
    if (one.thing) {
      if (one.thing.entityId !== sourceDefinition.sourceEntityId) continue;
      // The list says so itself, and has asked for it.
      if (
        query.searchChildren?.some(
          ({ relationId }) => relationId === one.thing!.relationId,
        )
      )
        continue;
    }
    const names = listed(view, one.listQueryId);
    if (
      names?.lifecycle !== 'active' ||
      names.tier !== 'q0' ||
      names.queryType !== 'list' ||
      names.readModel !== undefined ||
      names.sourceEntityId !== one.entityId ||
      (names.legalEntityScope !== undefined && scope === null) ||
      !names.selections.some(({ fieldId }) => fieldId === one.nameFieldId) ||
      own.has(one.entityId)
    )
      continue;
    const decision = await authorizeCurrentPolicy(
      currentPolicy,
      view,
      names.permissionId,
      Object.freeze({
        arguments: Object.freeze({
          fieldId: one.nameFieldId,
          ...(one.thing && { relationId: one.thing.relationId }),
          ...(names.legalEntityScope && scope
            ? {
                [names.legalEntityScope.operand.parameterId]: Object.freeze([
                  ...scope.members,
                ]),
              }
            : {}),
        }),
        kind: 'registeredSemanticListSearchChildPolicyInput',
        queryId: names.queryId,
        requestId: view.requestId,
        schemaVersion: QUERY_POLICY_INPUT_VERSION,
      }),
    );
    if (
      decision.decision === 'DENY' ||
      inspectPredicateForExecution(names.filter).outcome !== 'accepted'
    )
      continue;
    if (one.thing)
      otherNames.push(
        Object.freeze({
          queryId: names.queryId,
          relationId: one.thing.relationId,
          fieldId: one.nameFieldId,
          childEntityId: one.entityId,
        }),
      );
    else sameWords.push({ entityId: one.entityId, fieldId: one.nameFieldId });
  }
  return { otherNames, sameWords };
}

/** The types whose rows are other names or words, of the pinned design. */
export const otherNamesOfView = (
  view: IssuedRequestRuntimeView,
): readonly BoundOtherNames[] =>
  pinnedOtherNames(
    view.projections.surface.payload,
    (queryId) => registeredQueryFromPinnedView(view, queryId)?.sourceEntityId,
  );

export function observePredicateReceiptSafely(
  observer: ((receipt: PredicateKernelReceipt) => void) | undefined,
  receipt: PredicateKernelReceipt,
): void {
  try {
    observer?.(receipt);
  } catch {
    // Observation is evidence only; it must never become execution authority.
  }
}

/** Carries the query id out of the ingress once the request has named one. */
interface MutableQueryName {
  queryId: string | null;
}

/**
 * A clock that throws yields `null`, which the caller turns into a `NaN`
 * duration. That reaches the recorder as a named rejection rather than as a
 * fast band, so an unusable clock is visible in the evidence instead of
 * flattering it — and the read itself still returns.
 */
function readMonotonicSafely(
  instrumentation: RegisteredQueryLatencyInstrumentation,
): number | null {
  try {
    return instrumentation.monotonicMilliseconds();
  } catch {
    return null;
  }
}

/**
 * A broken observer degrades the evidence, never the read. The consequence is
 * that a gate for this instrumentation must read the recorded counter and not
 * the absence of a thrown error, because silence here is indistinguishable from
 * an observer that never ran.
 */
function observeRegisteredQueryLatencySafely(
  instrumentation: RegisteredQueryLatencyInstrumentation,
  observation: RegisteredQueryLatencyObservation,
): void {
  try {
    instrumentation.observe(Object.freeze(observation));
  } catch {
    // Observation is evidence only; it must never become execution authority.
  }
}

function parseSemanticQueryRequest(
  value: unknown,
): SemanticQueryRequestEnvelope {
  if (!isRecord(value)) {
    throw new MalformedSemanticQueryRequestError(
      'semantic query request must be an object',
    );
  }
  assertExactKeys(
    value,
    ['arguments', 'queryId', 'schemaVersion'],
    (message) => new MalformedSemanticQueryRequestError(message),
  );
  if (value.schemaVersion !== SEMANTIC_QUERY_REQUEST_VERSION) {
    throw new MalformedSemanticQueryRequestError(
      'semantic query request version is not supported',
    );
  }
  assertCanonicalId(
    value.queryId,
    'queryId',
    (message) => new MalformedSemanticQueryRequestError(message),
  );
  return Object.freeze({
    arguments: cloneImmutableJson(
      value.arguments,
      '$.arguments',
      (message) => new MalformedSemanticQueryRequestError(message),
    ),
    queryId: value.queryId,
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
  });
}

export function registeredQueryFromPinnedView(
  view: IssuedRequestRuntimeView,
  queryId: string,
): RegisteredQueryDefinition | undefined {
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  return definition?.queryType === 'aggregate' ? undefined : definition;
}

// A request view is issued with deeply immutable projections. Cache only the
// validated catalog, never policy decisions, legal scopes, query results or DTOs.
const pinnedQueryCatalogs = new WeakMap<
  IssuedRequestRuntimeView,
  ReadonlyMap<string, RegisteredSemanticQueryDefinition>
>();

export function registeredSemanticQueryFromPinnedView(
  view: IssuedRequestRuntimeView,
  queryId: string,
): RegisteredSemanticQueryDefinition | undefined {
  // Projection consumers also use this pure catalog reader with projection-only
  // fixtures. Preserve that uncached validation path; only issued views promise
  // deep immutability. Execution still requires an issued view at the gateway.
  let cacheable = false;
  try {
    assertRequestRuntimeView(view);
    cacheable = true;
  } catch {
    cacheable = false;
  }
  const cached = cacheable ? pinnedQueryCatalogs.get(view) : undefined;
  if (cached) return cached.get(queryId);
  const projection = view.projections.query;
  if (
    projection.familyId !== REQUEST_RUNTIME_PROJECTION_FAMILIES.query ||
    projection.payloadSchemaVersion !== QUERY_CATALOG_PAYLOAD_VERSION
  ) {
    throw new MalformedPinnedQueryCatalogError(
      'pinned query projection has an invalid family or version',
    );
  }
  const payload = projection.payload;
  if (!isRecord(payload)) {
    throw new MalformedPinnedQueryCatalogError(
      'pinned query catalog must be an object',
    );
  }
  // COPY-RECORD-1: each row of a press has a view of its own over the very same
  // payload; one admitted already is not written out again to be compared.
  const admitted = cacheable
    ? parsedQueryCatalogsByPayload.get(payload)
    : undefined;
  if (admitted) {
    pinnedQueryCatalogs.set(view, admitted);
    return admitted.get(queryId);
  }
  assertExactKeys(
    payload,
    [
      'kind',
      'queries',
      'schemaVersion',
      ...(Object.hasOwn(payload, 'openItemDetails') ? ['openItemDetails'] : []),
      ...(Object.hasOwn(payload, 'reportReadModels')
        ? ['reportReadModels']
        : []),
      ...(Object.hasOwn(payload, 'groupedReports') ? ['groupedReports'] : []),
      ...(Object.hasOwn(payload, 'recordImportCapabilities')
        ? ['recordImportCapabilities']
        : []),
      ...(Object.hasOwn(payload, 'ledgerCostObjects')
        ? ['ledgerCostObjects']
        : []),
      ...(Object.hasOwn(payload, 'ledgerDimensions')
        ? ['ledgerDimensions']
        : []),
      // POSTING-RULES-1: read by the posting kernel only (migration 0210).
      ...(Object.hasOwn(payload, 'postingRules') ? ['postingRules'] : []),
      // BANK-MATCH-1: read by the ledger alone, at each match.
      ...(Object.hasOwn(payload, 'amountMatching') ? ['amountMatching'] : []),
      // BANK-RULES-1: read by row-make.ts of the provider.
      ...(Object.hasOwn(payload, 'rowRules') ? ['rowRules'] : []),
      // READ-SCOPE-1: read by role-reads.ts of this package.
      ...(Object.hasOwn(payload, 'roleReads') ? ['roleReads'] : []),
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
    ],
    (message) => new MalformedPinnedQueryCatalogError(message),
  );
  if (
    payload.kind !== 'queryCatalogPayload' ||
    payload.schemaVersion !== QUERY_CATALOG_PAYLOAD_VERSION ||
    !Array.isArray(payload.queries)
  ) {
    throw new MalformedPinnedQueryCatalogError(
      'pinned query catalog has an invalid kind, version, or shape',
    );
  }
  // SPEED-1: a release's catalog is parsed once across requests. Each request
  // view carries its own deeply frozen copy, so the parse is found by the
  // payload's exact content, and published only after the whole catalog was
  // admitted below; a refused catalog is never cached and refuses again.
  const content = cacheable ? serializedQueryCatalog(payload) : undefined;
  const shared =
    content === undefined ? undefined : parsedQueryCatalogs.get(content);
  if (shared) {
    pinnedQueryCatalogs.set(view, shared);
    parsedQueryCatalogsByPayload.set(payload, shared);
    return shared.get(queryId);
  }
  recordCatalogParse('queryCatalog');
  const queryIds = new Set<string>();
  const catalog = new Map<string, RegisteredSemanticQueryDefinition>();
  for (const query of payload.queries) {
    const definition = parseQueryDefinition(query);
    if (queryIds.has(definition.queryId)) {
      throw new MalformedPinnedQueryCatalogError(
        'pinned query catalog contains a duplicate queryId',
      );
    }
    queryIds.add(definition.queryId);
    catalog.set(definition.queryId, definition);
  }
  // Publish only after every entry and duplicate check passed. A failed first
  // lookup must not make a later lookup see a partially validated catalog.
  if (cacheable) {
    pinnedQueryCatalogs.set(view, catalog);
    parsedQueryCatalogsByPayload.set(payload, catalog);
  }
  if (content !== undefined) {
    if (parsedQueryCatalogs.size >= PARSED_QUERY_CATALOG_LIMIT)
      parsedQueryCatalogs.delete(parsedQueryCatalogs.keys().next().value!);
    parsedQueryCatalogs.set(content, catalog);
  }
  return catalog.get(queryId);
}

/** How many releases' parsed query catalogs are kept; the oldest goes first. */
const PARSED_QUERY_CATALOG_LIMIT = 8;
const parsedQueryCatalogs = new Map<
  string,
  ReadonlyMap<string, RegisteredSemanticQueryDefinition>
>();
/** The same by the payload itself, only of issued views: those never change. */
const parsedQueryCatalogsByPayload = new WeakMap<
  object,
  ReadonlyMap<string, RegisteredSemanticQueryDefinition>
>();

/** BULK-1: the rows of one piece have a view each over one frozen payload, so
 * its text is made once for that very object. */
const serializedCatalogs = new WeakMap<object, string>();

function serializedQueryCatalog(payload: object): string | undefined {
  const known = serializedCatalogs.get(payload);
  if (known !== undefined) return known;
  try {
    const text = JSON.stringify(payload);
    if (Object.isFrozen(payload)) serializedCatalogs.set(payload, text);
    return text;
  } catch {
    return undefined;
  }
}

function parseQueryDefinition(
  value: unknown,
): RegisteredSemanticQueryDefinition {
  const invalid = (message: string): MalformedPinnedQueryCatalogError =>
    new MalformedPinnedQueryCatalogError(message);
  if (!isRecord(value)) {
    throw invalid('pinned query definition must be an object');
  }
  const aggregate = value.queryType === 'aggregate';
  if (Object.hasOwn(value, 'readModel')) {
    if (aggregate) throw invalid('aggregate read models are unsupported');
    QueryReadModelSchema.parse(value.readModel);
  }
  const expectedKeys = [
    ...(aggregate
      ? ['aggregate', 'aggregatePlan', 'parameters', 'resultContract']
      : ['selections']),
    'filter',
    'lifecycle',
    'maximumResultCount',
    'permissionId',
    'queryId',
    'queryType',
    'sourceEntityId',
    'tier',
  ];
  const hasLegalEntityScope = Object.hasOwn(value, 'legalEntityScope');
  const hasParameters = !aggregate && Object.hasOwn(value, 'parameters');
  const hasFilterPlan = Object.hasOwn(value, 'filterPlan');
  const hasInfrastructure = Object.hasOwn(value, 'infrastructure');
  const hasResolveMatchKeys = Object.hasOwn(value, 'resolveMatchKeys');
  const hasExportMaximum =
    !aggregate && Object.hasOwn(value, 'exportMaximumResultCount');
  const hasSumFields = !aggregate && Object.hasOwn(value, 'listSumFields');
  const hasRollups = !aggregate && Object.hasOwn(value, 'rollups');
  const hasDerivedTotals = !aggregate && Object.hasOwn(value, 'derivedTotals');
  assertExactKeys(
    value,
    [
      ...expectedKeys,
      ...(hasRollups ? ['rollups'] : []),
      ...(hasDerivedTotals ? ['derivedTotals'] : []),
      ...(hasExportMaximum ? ['exportMaximumResultCount'] : []),
      ...(hasSumFields ? ['listSumFields'] : []),
      ...(Object.hasOwn(value, 'readModel') ? ['readModel'] : []),
      ...(hasLegalEntityScope ? ['legalEntityScope'] : []),
      ...(hasParameters ? ['parameters'] : []),
      ...(hasFilterPlan ? ['filterPlan'] : []),
      ...(hasInfrastructure ? ['infrastructure'] : []),
      ...(hasResolveMatchKeys ? ['resolveMatchKeys'] : []),
    ],
    invalid,
  );
  assertCanonicalId(value.queryId, 'queryId', invalid);
  assertCanonicalId(value.permissionId, 'permissionId', invalid);
  assertCanonicalId(value.sourceEntityId, 'sourceEntityId', invalid);
  if (
    (value.lifecycle !== 'active' && value.lifecycle !== 'retired') ||
    (value.queryType !== 'aggregate' &&
      value.queryType !== 'get' &&
      value.queryType !== 'list' &&
      value.queryType !== 'resolve' &&
      value.queryType !== 'search') ||
    (value.tier !== 'q0' && value.tier !== 'q1' && value.tier !== 'q2') ||
    (value.tier === 'q2' &&
      (value.readModel === undefined ||
        (value.queryType !== 'get' &&
          !(
            value.queryType === 'list' &&
            isRecord(value.readModel) &&
            value.readModel.binding === BOOKING_WINDOW_BINDING &&
            isRecord(value.readModel.capability) &&
            value.readModel.capability.targetId === BOOKING_WINDOW_CAPABILITY
          )))) ||
    !Number.isSafeInteger(value.maximumResultCount) ||
    Number(value.maximumResultCount) < 1 ||
    !isRecord(value.filter) ||
    (!aggregate && !Array.isArray(value.selections)) ||
    (hasResolveMatchKeys && !Array.isArray(value.resolveMatchKeys)) ||
    (hasExportMaximum &&
      (value.queryType !== 'list' ||
        !Number.isSafeInteger(value.exportMaximumResultCount) ||
        Number(value.exportMaximumResultCount) < 1 ||
        Number(value.exportMaximumResultCount) > 10_000))
  ) {
    throw invalid('pinned query definition has an invalid shape');
  }
  if (value.tier === 'q1') {
    if (!hasFilterPlan) {
      throw invalid('q1 query requires a predicate lowering plan');
    }
    assertPredicateLoweringPlan(
      value.filterPlan,
      value.filter,
      invalid,
      aggregate,
    );
  } else if (hasFilterPlan) {
    throw invalid('q0 query cannot carry a predicate lowering plan');
  }
  if (hasParameters) {
    assertRowQueryParameters(value.parameters, invalid);
  }
  if (hasSumFields) {
    if (
      value.queryType !== 'list' ||
      value.tier !== 'q0' ||
      value.readModel !== undefined ||
      !Array.isArray(value.listSumFields) ||
      value.listSumFields.length === 0 ||
      value.listSumFields.length > 8 ||
      new Set(value.listSumFields).size !== value.listSumFields.length
    )
      throw invalid('pinned list measures require a direct list query');
    for (const field of value.listSumFields)
      assertCanonicalId(field, 'list sum field id', invalid);
  }
  // ADR-0094: a get's on-read totals, each over one totalled relation.
  if (
    hasRollups &&
    (value.queryType !== 'get' ||
      value.tier !== 'q0' ||
      value.readModel !== undefined ||
      parseCompiledRollups(value.rollups) === null)
  )
    throw invalid('pinned rollups require a direct get query');
  // X12: derived totals ride beside the get's totals, in evaluation order.
  if (
    hasDerivedTotals &&
    // FORMULAS-1: alone where none reads a total (the binder says when).
    ((!hasRollups &&
      (value.queryType !== 'get' ||
        value.tier !== 'q0' ||
        value.readModel !== undefined)) ||
      parseCompiledDerivedTotals(
        value.derivedTotals,
        new Set(
          (
            (value.rollups ?? []) as readonly { readonly fieldId: string }[]
          ).map((rollup) => rollup.fieldId),
        ),
      ) === null)
  )
    throw invalid('pinned derived totals require totals, in evaluation order');
  if (hasLegalEntityScope) {
    assertLegalEntityScopeContract(value.legalEntityScope, value, invalid);
  }
  if (value.queryType === 'search' && !hasInfrastructure) {
    throw invalid('search requires the v1 infrastructure contract');
  }
  // PARTS-1: one that found a record by a box that was put away is retired and
  // has no key left; nobody can ask it, and the release that says so is sound.
  if (
    value.queryType === 'resolve' &&
    (!Array.isArray(value.resolveMatchKeys) ||
      (value.resolveMatchKeys.length === 0 && value.lifecycle !== 'retired'))
  ) {
    throw invalid('resolve requires explicit match authority');
  }
  if (
    value.queryType !== 'resolve' &&
    Array.isArray(value.resolveMatchKeys) &&
    value.resolveMatchKeys.length > 0
  ) {
    throw invalid('resolve match authority belongs only to resolve queries');
  }
  if (hasInfrastructure) {
    if (!isRecord(value.infrastructure)) {
      throw invalid('pinned query infrastructure must be an object');
    }
    assertExactKeys(
      value.infrastructure,
      ['archive', 'optimisticRevision', 'recordIdentity'],
      invalid,
    );
    if (
      value.infrastructure.archive !== 'nullableArchivedAt' ||
      value.infrastructure.optimisticRevision !== 'requiredOnMutation' ||
      value.infrastructure.recordIdentity !== 'canonicalUuid'
    ) {
      throw invalid('pinned query infrastructure is unsupported');
    }
  }
  if (aggregate) {
    assertAggregateQueryDefinition(value, invalid);
    return Object.freeze(
      value as unknown as RegisteredAggregateQueryDefinition,
    );
  }
  for (const selection of value.selections as unknown[]) {
    if (!isRecord(selection)) {
      throw invalid('pinned query selection must be an object');
    }
    assertExactKeys(selection, ['fieldId', 'orderKey', 'selectionId'], invalid);
    assertCanonicalId(selection.fieldId, 'fieldId', invalid);
    assertCanonicalId(selection.selectionId, 'selectionId', invalid);
    if (
      !Number.isSafeInteger(selection.orderKey) ||
      Number(selection.orderKey) < 0 ||
      Number(selection.orderKey) > 1_000_000
    ) {
      throw invalid('pinned query selection has an invalid orderKey');
    }
  }
  const matchKeyIds = new Set<string>();
  const matchFieldIds = new Set<string>();
  for (const matchKey of Array.isArray(value.resolveMatchKeys)
    ? value.resolveMatchKeys
    : []) {
    if (!isRecord(matchKey)) {
      throw invalid('pinned resolve match key must be an object');
    }
    assertExactKeys(
      matchKey,
      ['authority', 'fieldId', 'matchKeyId', 'orderKey'],
      invalid,
    );
    assertCanonicalId(matchKey.fieldId, 'fieldId', invalid);
    assertCanonicalId(matchKey.matchKeyId, 'matchKeyId', invalid);
    if (
      (matchKey.authority !== 'identifier' &&
        matchKey.authority !== 'advisory') ||
      !Number.isSafeInteger(matchKey.orderKey) ||
      Number(matchKey.orderKey) < 0 ||
      Number(matchKey.orderKey) > 1_000_000
    ) {
      throw invalid('pinned resolve match key has an invalid shape');
    }
    if (
      matchKeyIds.has(matchKey.matchKeyId) ||
      matchFieldIds.has(matchKey.fieldId)
    ) {
      throw invalid('pinned resolve match authority contains duplicates');
    }
    matchKeyIds.add(matchKey.matchKeyId);
    matchFieldIds.add(matchKey.fieldId);
  }
  return value as unknown as RegisteredQueryDefinition;
}

function assertAggregateQueryDefinition(
  value: Record<string, unknown>,
  invalid: (message: string) => Error,
): void {
  if (
    value.tier !== 'q1' ||
    value.maximumResultCount !== 1 ||
    !isRecord(value.aggregate) ||
    !isRecord(value.aggregatePlan) ||
    !Array.isArray(value.parameters) ||
    !isRecord(value.resultContract) ||
    Object.hasOwn(value, 'infrastructure') ||
    Object.hasOwn(value, 'resolveMatchKeys')
  ) {
    throw invalid('aggregate query definition has an invalid shape');
  }
  assertExactKeys(
    value.aggregate,
    ['fieldId', 'measureFieldType', 'operator', 'resultType', 'selectionId'],
    invalid,
  );
  assertCanonicalId(value.aggregate.fieldId, 'aggregate.fieldId', invalid);
  assertCanonicalId(
    value.aggregate.selectionId,
    'aggregate.selectionId',
    invalid,
  );
  if (
    value.aggregate.operator !== 'sum' ||
    !isRecord(value.aggregate.measureFieldType) ||
    FieldTypeSchema.safeParse(value.aggregate.measureFieldType).success ===
      false ||
    !isRecord(value.aggregate.resultType)
  ) {
    throw invalid('aggregate query selection is invalid');
  }
  const aggregateNodeVersion = requiredAggregateNodeVersion(
    value.aggregate.measureFieldType.schemaVersion,
    invalid,
  );
  assertAggregateResultType(
    value.aggregate.resultType,
    aggregateNodeVersion,
    invalid,
  );
  assertExactKeys(
    value.aggregatePlan,
    [
      'costClass',
      'kind',
      'loweringRowId',
      'providerProbeId',
      'schemaVersion',
      'sourceFieldType',
    ],
    invalid,
  );
  if (
    value.aggregatePlan.costClass !== 'tenantBoundedScan' ||
    value.aggregatePlan.kind !== 'queryAggregateLoweringPlan' ||
    value.aggregatePlan.loweringRowId !==
      'northstar.query-aggregate-lowering/required-sum-v1' ||
    value.aggregatePlan.providerProbeId !==
      'Q1-P3b/required-sum-tenant-bounded-scan' ||
    value.aggregatePlan.schemaVersion !==
      QUERY_AGGREGATE_LOWERING_PLAN_VERSION ||
    FieldTypeSchema.safeParse(value.aggregatePlan.sourceFieldType).success ===
      false ||
    !isRecord(value.aggregatePlan.sourceFieldType)
  ) {
    throw invalid('aggregate query lowering plan is invalid');
  }
  if (
    canonicalizeAndHash(value.aggregatePlan.sourceFieldType).contentHash !==
    canonicalizeAndHash(value.aggregate.measureFieldType).contentHash
  ) {
    throw invalid(
      'aggregate lowering plan does not match its catalog measure field',
    );
  }
  assertAggregateSourceMatchesResult(
    value.aggregate.measureFieldType,
    value.aggregate.resultType,
    aggregateNodeVersion,
    invalid,
  );
  assertExactKeys(
    value.resultContract,
    ['kind', 'outcome', 'schemaVersion'],
    invalid,
  );
  if (
    value.resultContract.kind !== 'semanticAggregateResult' ||
    value.resultContract.outcome !== 'exact' ||
    value.resultContract.schemaVersion !== SEMANTIC_AGGREGATE_RESULT_VERSION
  ) {
    throw invalid('aggregate result contract is invalid');
  }
  const fieldParameterTypes = new Map<string, Record<string, unknown>>();
  const parameterIds = new Set<string>();
  for (const parameter of value.parameters) {
    if (!isRecord(parameter)) {
      throw invalid('aggregate query parameter must be an object');
    }
    assertExactKeys(
      parameter,
      ['orderKey', 'parameterId', 'parameterType'],
      invalid,
    );
    assertCanonicalId(parameter.parameterId, 'parameterId', invalid);
    if (
      !Number.isSafeInteger(parameter.orderKey) ||
      Number(parameter.orderKey) < 0 ||
      Number(parameter.orderKey) > 1_000_000 ||
      parameterIds.has(parameter.parameterId as string) ||
      !isRecord(parameter.parameterType)
    ) {
      throw invalid('aggregate query parameter contract is invalid');
    }
    parameterIds.add(parameter.parameterId as string);
    const parameterType = parameter.parameterType;
    // This branch ENABLES the v4 legal-entity scope operand, so it belongs to
    // this packet rather than to adoption. LANG-ADOPT deliberately removed it
    // to keep adoption semantically inert, on its review's finding; G3-P5
    // restores it as the feature it is.
    if (parameterType.kind === 'legalEntityReferenceParameterType') {
      assertExactKeys(parameterType, ['kind', 'schemaVersion'], invalid);
      if (parameterType.schemaVersion !== aggregateNodeVersion) {
        throw invalid('aggregate legal-entity parameter version is invalid');
      }
      continue;
    }
    if (
      FieldTypeSchema.safeParse(parameterType).success === false ||
      parameterType.schemaVersion !== aggregateNodeVersion
    ) {
      throw invalid('aggregate query parameter field type is invalid');
    }
    fieldParameterTypes.set(parameter.parameterId as string, parameterType);
  }
  assertParameterizedPlanReferences(
    value.filterPlan,
    fieldParameterTypes,
    aggregateNodeVersion,
    invalid,
  );
}

function assertAggregateSourceMatchesResult(
  sourceFieldType: Record<string, unknown>,
  resultType: Record<string, unknown>,
  aggregateNodeVersion: CanonicalLanguageVersion,
  invalid: (message: string) => Error,
): void {
  const quantity = sourceFieldType.kind === 'quantityFieldType';
  if (
    (sourceFieldType.kind !== 'exactDecimalFieldType' && !quantity) ||
    sourceFieldType.schemaVersion !== aggregateNodeVersion ||
    sourceFieldType.scale !== resultType.scale ||
    (quantity
      ? resultType.kind !== 'quantityAggregateResultType' ||
        !isRecord(sourceFieldType.baseUnit) ||
        !isRecord(resultType.baseUnit) ||
        canonicalizeAndHash(sourceFieldType.baseUnit).contentHash !==
          canonicalizeAndHash(resultType.baseUnit).contentHash
      : resultType.kind !== 'exactDecimalAggregateResultType')
  ) {
    throw invalid('aggregate result type does not match its measure field');
  }
}

function assertAggregateResultType(
  value: Record<string, unknown>,
  aggregateNodeVersion: CanonicalLanguageVersion,
  invalid: (message: string) => Error,
): void {
  const quantity = value.kind === 'quantityAggregateResultType';
  assertExactKeys(
    value,
    quantity
      ? ['baseUnit', 'kind', 'precision', 'scale', 'schemaVersion']
      : ['kind', 'precision', 'scale', 'schemaVersion'],
    invalid,
  );
  if (
    (value.kind !== 'exactDecimalAggregateResultType' && !quantity) ||
    value.precision !== 38 ||
    !Number.isInteger(value.scale) ||
    Number(value.scale) < 0 ||
    Number(value.scale) > 18 ||
    value.schemaVersion !== aggregateNodeVersion
  ) {
    throw invalid('aggregate result type is invalid');
  }
  if (quantity) {
    if (!isRecord(value.baseUnit)) {
      throw invalid('quantity aggregate base unit is invalid');
    }
    assertExactKeys(
      value.baseUnit,
      ['kind', 'schemaVersion', 'targetId'],
      invalid,
    );
    assertCanonicalId(value.baseUnit.targetId, 'baseUnit.targetId', invalid);
    if (
      value.baseUnit.kind !== 'unitReference' ||
      value.baseUnit.schemaVersion !== aggregateNodeVersion
    ) {
      throw invalid('quantity aggregate base unit is invalid');
    }
  }
}

/**
 * Aggregate nodes are cumulative language features. The catalog node declares
 * which supported language authored it; consumers ask that authority instead
 * of pinning one compile-time version literal.
 */
function requiredAggregateNodeVersion(
  value: unknown,
  invalid: (message: string) => Error,
): CanonicalLanguageVersion {
  const supported = SUPPORTED_LANGUAGE_VERSIONS.find(
    (candidate) => candidate === value,
  );
  if (!supported || !languageHasV3Features(supported)) {
    throw invalid('aggregate node language version is unsupported');
  }
  return supported;
}

/**
 * Row queries carry declared parameters from v4. They are validated with the
 * same closed contract the aggregate branch already applies, because an
 * unvalidated declaration is a hole in a closed pinned catalog.
 */
function assertRowQueryParameters(
  value: unknown,
  invalid: (message: string) => Error,
): void {
  if (!Array.isArray(value)) {
    throw invalid('query parameters must be an array');
  }
  const parameterIds = new Set<string>();
  for (const parameter of value) {
    if (!isRecord(parameter)) {
      throw invalid('query parameter must be an object');
    }
    assertExactKeys(
      parameter,
      ['orderKey', 'parameterId', 'parameterType'],
      invalid,
    );
    assertCanonicalId(parameter.parameterId, 'parameterId', invalid);
    if (
      !Number.isSafeInteger(parameter.orderKey) ||
      Number(parameter.orderKey) < 0 ||
      Number(parameter.orderKey) > 1_000_000 ||
      parameterIds.has(parameter.parameterId) ||
      !isRecord(parameter.parameterType)
    ) {
      throw invalid('query parameter contract is invalid');
    }
    const parameterType = parameter.parameterType;
    // The node carries the version of the package that minted it, so this
    // admits every version whose language DECLARES the operand -- not the one
    // that happened to introduce it, and not merely every version that exists.
    // A literal here refuses a later package's operand outright, falling
    // through to the field-type parse and naming the wrong cause; "any
    // supported version" was tried and admitted v3, which never declared the
    // operand at all.
    const legalEntityReference =
      parameterType.kind === 'legalEntityReferenceParameterType' &&
      isLegalEntityScopeNodeVersion(parameterType.schemaVersion);
    if (
      !legalEntityReference &&
      FieldTypeSchema.safeParse(parameterType).success === false
    ) {
      throw invalid('query parameter type is not admitted');
    }
    if (legalEntityReference) {
      assertExactKeys(parameterType, ['kind', 'schemaVersion'], invalid);
    }
    parameterIds.add(parameter.parameterId);
  }
}

function assertLegalEntityScopeContract(
  value: unknown,
  query: Record<string, unknown>,
  invalid: (message: string) => Error,
): void {
  if (!isRecord(value)) {
    throw invalid('legal-entity scope must be an object');
  }
  assertExactKeys(
    value,
    ['cardinality', 'kind', 'operand', 'schemaVersion'],
    invalid,
  );
  // Every version check in this function admits the versions whose language
  // declares the legal-entity operand. These nodes are minted by a package
  // whose version this reader does not choose, so a literal refuses a legal
  // later package -- refused HERE, as a malformed pinned catalog, three layers
  // from the literal that caused it. Widening to every supported version is
  // the opposite error and admits a forgery; the bound is two-sided.
  if (
    value.kind !== 'queryLegalEntityScope' ||
    !isLegalEntityScopeNodeVersion(value.schemaVersion) ||
    !LEGAL_ENTITY_SCOPE_CONTRACT_V1.admittedCardinalities.includes(
      value.cardinality as 'exactlyOne',
    ) ||
    !isRecord(value.operand)
  ) {
    throw invalid('legal-entity scope contract is invalid');
  }
  const operand = value.operand;
  assertExactKeys(operand, ['kind', 'parameterId', 'schemaVersion'], invalid);
  assertCanonicalId(operand.parameterId, 'parameterId', invalid);
  if (
    operand.kind !== 'queryParameterReference' ||
    !isLegalEntityScopeNodeVersion(operand.schemaVersion)
  ) {
    throw invalid('legal-entity scope operand is invalid');
  }
  // The operand must name a declared parameter carrying the derived
  // legal-entity type. Checking only that the id exists would admit a catalog
  // the canonical model could not have produced -- normalization derives this
  // type for exactly the parameter a scope names, so a scope pointing at an
  // ordinary field-typed parameter is a forged contract.
  const parameters = Array.isArray(query.parameters) ? query.parameters : [];
  const operandParameter = parameters.find(
    (parameter) =>
      isRecord(parameter) && parameter.parameterId === operand.parameterId,
  );
  if (!isRecord(operandParameter)) {
    throw invalid('legal-entity scope operand names no declared parameter');
  }
  if (
    !isRecord(operandParameter.parameterType) ||
    operandParameter.parameterType.kind !==
      'legalEntityReferenceParameterType' ||
    !isLegalEntityScopeNodeVersion(operandParameter.parameterType.schemaVersion)
  ) {
    throw invalid('legal-entity scope operand has the wrong parameter type');
  }
}

/**
 * One definition of "a legal-entity scope node version this runtime admits".
 *
 * Derived, but from the RIGHT property, and the difference is the whole
 * lesson. Four checks here used the literal `'v4'`, which refuses a legal v5
 * package. Replacing them with "any supported version" then admitted `v3` --
 * and v3 never declared the legal-entity operand, so a `v3`-stamped
 * `legalEntityReferenceParameterType` is a node the canonical model could not
 * have produced. An existing forgery control caught it.
 *
 * The admitted set is therefore "versions whose language declares this node",
 * not "versions that exist". Derivation is not automatically correct; it is
 * correct when it names the property the check actually depends on.
 */
function isLegalEntityScopeNodeVersion(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    (SUPPORTED_LANGUAGE_VERSIONS as readonly string[]).includes(value) &&
    languageHasLegalEntityQueryScope(value as CanonicalLanguageVersion)
  );
}

function parsePolicyNarrowing(
  value: unknown,
  definition: RegisteredSemanticQueryDefinition,
): QueryFilterLoweringPlan {
  const invalid = (message: string): MalformedQueryPolicyNarrowingError =>
    new MalformedQueryPolicyNarrowingError(message);
  const cloned = cloneImmutableJson(value, '$.policyNarrowing', invalid);
  if (!isRecord(cloned)) {
    throw invalid('policy narrowing must be an object');
  }
  assertExactKeys(cloned, ['filter', 'filterPlan'], invalid);
  if (!isRecord(cloned.filter)) {
    throw invalid('policy narrowing filter must be an object');
  }
  const parameterized =
    isRecord(cloned.filterPlan) &&
    cloned.filterPlan.schemaVersion ===
      PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION;
  assertPredicateLoweringPlan(
    cloned.filterPlan,
    cloned.filter,
    invalid,
    parameterized,
  );
  if (parameterized) {
    assertPolicyNarrowingParameterBindings(
      cloned.filterPlan,
      definition,
      cloned.filter.schemaVersion,
      invalid,
    );
  }
  return cloned.filterPlan as unknown as QueryFilterLoweringPlan;
}

function assertPolicyNarrowingParameterBindings(
  plan: unknown,
  definition: RegisteredSemanticQueryDefinition,
  predicateSchemaVersion: unknown,
  error: (message: string) => Error,
): void {
  if (!isRecord(plan) || !isRecord(plan.root)) {
    throw error('policy narrowing parameterized plan is invalid');
  }
  const observed = new Map<string, Record<string, unknown>>();
  const version = requiredAggregateNodeVersion(predicateSchemaVersion, error);
  inspectLoweringNode(plan.root, 1, error, true, version, observed);
  const declared = new Map(
    (definition.parameters ?? []).map((parameter) => [
      parameter.parameterId,
      parameter.parameterType as Record<string, unknown>,
    ]),
  );
  for (const [parameterId, parameterType] of observed) {
    const declaredType = declared.get(parameterId);
    if (
      !declaredType ||
      canonicalizeAndHash(declaredType).contentHash !==
        canonicalizeAndHash(parameterType).contentHash
    ) {
      throw error(
        'policy narrowing uses an undeclared parameter or changes its declared type',
      );
    }
  }
}

function assertPredicateLoweringPlan(
  value: unknown,
  predicate: Readonly<Record<string, unknown>>,
  error: (message: string) => Error,
  parameterizedExpected = false,
): asserts value is QueryFilterLoweringPlan {
  if (!isRecord(value)) {
    throw error('predicate lowering plan must be an object');
  }
  assertExactKeys(
    value,
    [
      'costClass',
      'kind',
      'positionProfileVersion',
      'predicateDigest',
      'root',
      'schemaVersion',
    ],
    error,
  );
  if (
    value.kind !== 'predicateLoweringPlan' ||
    value.schemaVersion !==
      (parameterizedExpected
        ? PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION
        : PREDICATE_LOWERING_PLAN_VERSION) ||
    value.positionProfileVersion !== PREDICATE_POSITION_PROFILE_VERSION ||
    typeof value.predicateDigest !== 'string' ||
    !/^[0-9a-f]{64}$/.test(value.predicateDigest) ||
    value.predicateDigest !== canonicalizeAndHash(predicate).contentHash
  ) {
    throw error('predicate lowering plan identity is invalid');
  }
  if (parameterizedExpected) {
    if (
      VersionedPredicateExpressionSchema.safeParse(predicate).success === false
    ) {
      throw error('parameterized predicate lowering input is invalid');
    }
  } else {
    const predicateReceipt = inspectPredicateForExecution(predicate, {
      bindingPosition: 'queryFilter',
      resolveComparison: () => ({ presence: 'absent' }),
    });
    if (predicateReceipt.outcome !== 'evaluated') {
      throw error('predicate lowering input is invalid');
    }
  }
  const aggregateNodeVersion = parameterizedExpected
    ? requiredAggregateNodeVersion(predicate.schemaVersion, error)
    : undefined;
  const observed = inspectLoweringNode(
    value.root,
    1,
    error,
    parameterizedExpected,
    aggregateNodeVersion,
  );
  assertLoweringMatchesPredicate(value.root, predicate, error);
  const expectedCost =
    isRecord(value.root) &&
    value.root.kind === 'fieldComparisonPredicate' &&
    observed.comparisonCosts.length > 0 &&
    observed.comparisonCosts.every(
      (costClass) => costClass === 'indexedFoldedEquality',
    )
      ? 'indexedFoldedEquality'
      : 'tenantBoundedScan';
  if (value.costClass !== expectedCost) {
    throw error('predicate lowering plan cost class is invalid');
  }
}

function assertLoweringMatchesPredicate(
  value: unknown,
  predicate: unknown,
  error: (message: string) => Error,
): void {
  if (
    !isRecord(value) ||
    !isRecord(predicate) ||
    value.kind !== predicate.kind
  ) {
    throw error('predicate lowering plan does not match its predicate');
  }
  switch (predicate.kind) {
    case 'booleanPredicate':
      if (value.value !== predicate.value) {
        throw error('predicate Boolean lowering does not match its predicate');
      }
      return;
    case 'fieldComparisonPredicate':
      if (
        !isRecord(predicate.field) ||
        !isRecord(predicate.value) ||
        value.fieldId !== predicate.field.targetId ||
        value.operator !== predicate.operator ||
        !isRecord(value.value) ||
        canonicalizeAndHash(value.value).contentHash !==
          canonicalizeAndHash(predicate.value).contentHash
      ) {
        throw error(
          'predicate comparison lowering does not match its predicate',
        );
      }
      return;
    case 'notPredicate':
      assertLoweringMatchesPredicate(value.term, predicate.term, error);
      return;
    case 'allPredicate':
    case 'anyPredicate':
      if (
        !Array.isArray(value.terms) ||
        !Array.isArray(predicate.terms) ||
        value.terms.length !== predicate.terms.length
      ) {
        throw error('predicate Boolean lowering does not match its predicate');
      }
      for (let index = 0; index < predicate.terms.length; index += 1) {
        assertLoweringMatchesPredicate(
          value.terms[index],
          predicate.terms[index]!,
          error,
        );
      }
  }
}

function inspectLoweringNode(
  value: unknown,
  depth: number,
  error: (message: string) => Error,
  parameterized: boolean,
  aggregateNodeVersion?: CanonicalLanguageVersion,
  parameterTypes?: Map<string, Record<string, unknown>>,
): Readonly<{
  comparisonCosts: PredicateCostClass[];
}> {
  if (depth > STRUCTURAL_LIMITS_V0.maximumExpressionDepth) {
    throw error('predicate lowering plan exceeds the expression depth limit');
  }
  if (!isRecord(value)) {
    throw error('predicate lowering node must be an object');
  }
  switch (value.kind) {
    case 'booleanPredicate':
      assertExactKeys(value, ['kind', 'value'], error);
      if (typeof value.value !== 'boolean') {
        throw error('predicate Boolean lowering is invalid');
      }
      return { comparisonCosts: [] };
    case 'fieldComparisonPredicate': {
      assertExactKeys(
        value,
        [
          'comparisonMode',
          'costClass',
          'fieldId',
          'kind',
          'loweringRowId',
          'operator',
          ...(parameterized ? ['sourceFieldType'] : []),
          'value',
        ],
        error,
      );
      assertCanonicalId(value.fieldId, 'fieldId', error);
      if (
        !isRecord(value.value) ||
        (parameterized &&
          (!isRecord(value.sourceFieldType) ||
            FieldTypeSchema.safeParse(value.sourceFieldType).success ===
              false ||
            value.sourceFieldType.schemaVersion !== aggregateNodeVersion)) ||
        !(
          parameterized
            ? [
                'equals',
                'notEquals',
                'lessThan',
                'greaterThan',
                'greaterThanOrEqual',
                'lessThanOrEqual',
              ]
            : ['equals', 'notEquals', 'lessThan', 'greaterThan']
        ).includes(String(value.operator))
      ) {
        throw error('predicate comparison lowering is invalid');
      }
      if (parameterized && value.value.kind === 'queryParameterReference') {
        assertExactKeys(
          value.value,
          ['kind', 'parameterId', 'schemaVersion'],
          error,
        );
        assertCanonicalId(value.value.parameterId, 'parameterId', error);
        if (value.value.schemaVersion !== aggregateNodeVersion) {
          throw error('aggregate lowering parameter reference is invalid');
        }
        const parameterId = value.value.parameterId as string;
        const sourceFieldType = value.sourceFieldType as Record<
          string,
          unknown
        >;
        const prior = parameterTypes?.get(parameterId);
        if (
          prior &&
          canonicalizeAndHash(prior).contentHash !==
            canonicalizeAndHash(sourceFieldType).contentHash
        ) {
          throw error(
            'aggregate lowering uses one parameter with incompatible field types',
          );
        }
        parameterTypes?.set(parameterId, sourceFieldType);
      }
      const folded =
        value.loweringRowId ===
          'northstar.predicate-lowering/folded-equality-v1' &&
        value.comparisonMode === 'unicodeCaseFold' &&
        value.operator === 'equals' &&
        value.costClass === 'indexedFoldedEquality';
      const bounded =
        value.loweringRowId ===
          'northstar.predicate-lowering/tenant-scan-comparison-v1' &&
        (value.comparisonMode === 'binary' ||
          value.comparisonMode === 'unicodeCaseFold') &&
        (!parameterized ||
          (value.value.kind !== 'queryParameterReference' &&
            ['equals', 'notEquals', 'lessThan', 'greaterThan'].includes(
              String(value.operator),
            ))) &&
        value.costClass === 'tenantBoundedScan';
      const parameterizedComparison =
        parameterized &&
        value.loweringRowId ===
          'northstar.predicate-lowering/parameterized-comparison-v1' &&
        (value.comparisonMode === 'binary' ||
          value.comparisonMode === 'unicodeCaseFold') &&
        (value.value.kind === 'queryParameterReference' ||
          value.operator === 'greaterThanOrEqual' ||
          value.operator === 'lessThanOrEqual') &&
        value.costClass === 'tenantBoundedScan';
      if (!folded && !bounded && !parameterizedComparison) {
        throw error('predicate comparison lowering row is not admitted');
      }
      return {
        comparisonCosts: [value.costClass as PredicateCostClass],
      };
    }
    case 'notPredicate': {
      assertExactKeys(value, ['kind', 'term'], error);
      return inspectLoweringNode(
        value.term,
        depth + 1,
        error,
        parameterized,
        aggregateNodeVersion,
        parameterTypes,
      );
    }
    case 'allPredicate':
    case 'anyPredicate': {
      assertExactKeys(value, ['kind', 'terms'], error);
      if (!Array.isArray(value.terms)) {
        throw error('predicate Boolean terms must be an array');
      }
      const terms = value.terms.map((term) =>
        inspectLoweringNode(
          term,
          depth + 1,
          error,
          parameterized,
          aggregateNodeVersion,
          parameterTypes,
        ),
      );
      return {
        comparisonCosts: terms.flatMap((term) => term.comparisonCosts),
      };
    }
    default:
      throw error('predicate lowering node kind is not admitted');
  }
}

function assertParameterizedPlanReferences(
  plan: unknown,
  declaredParameterTypes: ReadonlyMap<string, Record<string, unknown>>,
  aggregateNodeVersion: CanonicalLanguageVersion,
  error: (message: string) => Error,
): void {
  if (!isRecord(plan) || !isRecord(plan.root)) {
    throw error('aggregate parameterized lowering plan is invalid');
  }
  const observed = new Map<string, Record<string, unknown>>();
  inspectLoweringNode(
    plan.root,
    1,
    error,
    true,
    aggregateNodeVersion,
    observed,
  );
  if (
    observed.size !== declaredParameterTypes.size ||
    [...declaredParameterTypes].some(
      ([parameterId, parameterType]) =>
        !observed.has(parameterId) ||
        canonicalizeAndHash(observed.get(parameterId)!).contentHash !==
          canonicalizeAndHash(parameterType).contentHash,
    ) ||
    [...observed].some(
      ([parameterId]) => !declaredParameterTypes.has(parameterId),
    )
  ) {
    throw error(
      'aggregate lowering does not use exactly the declared parameter types',
    );
  }
}

export function bindQueryParameters(
  definition: RegisteredSemanticQueryDefinition,
  argumentsValue: ImmutableJsonValue,
): Readonly<Record<string, ImmutableJsonValue>> {
  const aggregate = definition.queryType === 'aggregate';
  const parameters = definition.parameters;
  if (!aggregate && (!parameters || parameters.length === 0)) {
    return Object.freeze({});
  }
  if (!isRecord(argumentsValue) || !Array.isArray(parameters)) {
    throw new MalformedSemanticQueryRequestError(
      `${aggregate ? 'aggregate' : 'row'} query arguments must be an object`,
    );
  }
  if (aggregate) {
    const expected = parameters.map((parameter) => parameter.parameterId);
    const actual = Object.keys(argumentsValue).sort();
    if (actual.join('\0') !== [...expected].sort().join('\0')) {
      throw new MalformedSemanticQueryRequestError(
        'aggregate query arguments do not match the declared parameters',
      );
    }
  }
  const bound: Record<string, ImmutableJsonValue> = {};
  const scopeParameterId = definition.legalEntityScope?.operand.parameterId;
  for (const parameter of parameters) {
    const value = argumentsValue[parameter.parameterId];
    // ADR-0031's selection kernel already accepted this operand before the
    // binder runs. Bind its exact caller value, but never reinterpret it as a
    // field-typed parameter and create a second validation authority.
    if (
      parameter.parameterId !== scopeParameterId &&
      !queryParameterValueMatches(parameter.parameterType, value)
    ) {
      throw new MalformedSemanticQueryRequestError(
        `${aggregate ? 'aggregate' : 'row'} query argument ${parameter.parameterId} violates its declared type`,
      );
    }
    bound[parameter.parameterId] = value!;
  }
  return Object.freeze(bound);
}

function queryParameterValueMatches(
  type: Readonly<Record<string, ImmutableJsonValue>>,
  value: ImmutableJsonValue | undefined,
): boolean {
  switch (type.kind) {
    case 'legalEntityReferenceParameterType':
      // Ruled by the canonical selection kernel against the query's declared
      // cardinality, not by field-type matching. Accepting here and refusing
      // there keeps one authority over what a scope argument means.
      return value !== undefined;
    case 'booleanFieldType':
      return typeof value === 'boolean';
    case 'textFieldType':
      return (
        typeof value === 'string' &&
        Number.isSafeInteger(type.maximumLength) &&
        [...value].length <= Number(type.maximumLength)
      );
    case 'enumFieldType':
      return (
        typeof value === 'string' &&
        Array.isArray(type.options) &&
        type.options.some(
          (option) => isRecord(option) && option.optionId === value,
        )
      );
    case 'integerFieldType':
      return (
        typeof value === 'string' && /^(?:0|-[1-9]\d*|[1-9]\d*)$/u.test(value)
      );
    case 'exactDecimalFieldType':
    case 'moneyFieldType':
    case 'quantityFieldType':
      return (
        typeof value === 'string' &&
        decimalArgumentFits(value, type.precision, type.scale)
      );
    case 'dateFieldType':
      return typeof value === 'string' && isoDateArgumentFits(value);
    case 'timeFieldType':
      return (
        typeof value === 'string' && isoTimeArgumentFits(value, type.precision)
      );
    case 'dateTimeFieldType':
      return (
        typeof value === 'string' &&
        isoDateTimeArgumentFits(value, type.precision, type.timezoneSemantics)
      );
    default:
      return false;
  }
}

function isoDateArgumentFits(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1]!;
}

function isoTimeArgumentFits(
  value: string,
  precision: ImmutableJsonValue | undefined,
): boolean {
  if (precision !== 'second' && precision !== 'millisecond') return false;
  const fraction = precision === 'millisecond' ? '\\.\\d{3}' : '';
  const match = new RegExp(`^(\\d{2}):(\\d{2}):(\\d{2})${fraction}$`, 'u').exec(
    value,
  );
  return (
    match !== null &&
    Number(match[1]) < 24 &&
    Number(match[2]) < 60 &&
    Number(match[3]) < 60
  );
}

function isoDateTimeArgumentFits(
  value: string,
  precision: ImmutableJsonValue | undefined,
  timezoneSemantics: ImmutableJsonValue | undefined,
): boolean {
  if (
    (precision !== 'second' && precision !== 'millisecond') ||
    (timezoneSemantics !== 'utcInstant' &&
      timezoneSemantics !== 'offsetDateTime')
  ) {
    return false;
  }
  const fraction = precision === 'millisecond' ? '(\\.\\d{3})' : '';
  const zone =
    timezoneSemantics === 'utcInstant' ? '(Z)' : '([+-](\\d{2}):(\\d{2}))';
  const match = new RegExp(
    `^(\\d{4}-\\d{2}-\\d{2})T(\\d{2}:\\d{2}:\\d{2})${fraction}${zone}$`,
    'u',
  ).exec(value);
  if (!match || !isoDateArgumentFits(match[1]!)) return false;
  const time = `${match[2]}${precision === 'millisecond' ? match[3] : ''}`;
  if (!isoTimeArgumentFits(time, precision)) return false;
  if (timezoneSemantics === 'utcInstant') return true;
  const zoneValue = match.at(-3);
  const offsetHour = Number(match.at(-2));
  const offsetMinute = Number(match.at(-1));
  if (zoneValue === '-00:00') return false;
  return (
    offsetMinute < 60 &&
    (offsetHour < 14 || (offsetHour === 14 && offsetMinute === 0))
  );
}

function decimalArgumentFits(
  value: string,
  precision: ImmutableJsonValue | undefined,
  scale: ImmutableJsonValue | undefined,
): boolean {
  if (
    !Number.isSafeInteger(precision) ||
    !Number.isSafeInteger(scale) ||
    !/^-?(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/u.test(value) ||
    value === '-0'
  ) {
    return false;
  }
  const unsigned = value.startsWith('-') ? value.slice(1) : value;
  const [integer = '', fraction = ''] = unsigned.split('.');
  const integerDigits = integer === '0' ? 0 : integer.length;
  return (
    fraction.length <= Number(scale) &&
    integerDigits <= Number(precision) - Number(scale)
  );
}

function requireSemanticAggregateResult(
  definition: RegisteredAggregateQueryDefinition,
  result: SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope,
): asserts result is SemanticAggregateResultEnvelope {
  const malformed = (message: string): MalformedPinnedQueryCatalogError =>
    new MalformedPinnedQueryCatalogError(message);
  if (!isRecord(result)) {
    throw malformed('aggregate executor returned a malformed result');
  }
  assertExactKeys(
    result,
    ['kind', 'outcome', 'queryId', 'schemaVersion', 'value'],
    malformed,
  );
  if (
    result.kind !== 'semanticAggregateResult' ||
    result.schemaVersion !== SEMANTIC_AGGREGATE_RESULT_VERSION ||
    result.outcome !== 'exact' ||
    result.queryId !== definition.queryId ||
    !isRecord(result.value) ||
    !definition.aggregate
  ) {
    throw new MalformedPinnedQueryCatalogError(
      'aggregate executor returned a malformed result',
    );
  }
  const expected = definition.aggregate.resultType;
  const quantity = expected.kind === 'quantityAggregateResultType';
  assertExactKeys(
    result.value,
    quantity
      ? ['baseUnitId', 'kind', 'precision', 'scale', 'selectionId', 'value']
      : ['kind', 'precision', 'scale', 'selectionId', 'value'],
    malformed,
  );
  const valueShapeMatches =
    quantity && result.value.kind === 'quantityResult'
      ? isRecord(expected.baseUnit) &&
        result.value.baseUnitId === expected.baseUnit.targetId
      : !quantity && result.value.kind === 'exactDecimalResult';
  if (
    !valueShapeMatches ||
    result.value.precision !== 38 ||
    result.value.scale !== expected.scale ||
    result.value.selectionId !== definition.aggregate.selectionId ||
    typeof result.value.value !== 'string' ||
    !decimalArgumentFits(result.value.value, 38, expected.scale)
  ) {
    throw new MalformedPinnedQueryCatalogError(
      'aggregate executor result does not match the compiled contract',
    );
  }
}

export function unavailableProgressResult(
  queryId: string,
): SemanticQueryResultEnvelope {
  return Object.freeze({
    kind: 'semanticQueryResult',
    outcome: 'not-found',
    queryId,
    records: Object.freeze([]),
    schemaVersion: SEMANTIC_QUERY_RESULT_VERSION,
    unsupportedReason: null,
  });
}

function unsupportedQueryResult(
  queryId: string,
  reason: string,
): SemanticQueryResultEnvelope {
  return Object.freeze({
    kind: 'semanticQueryResult',
    outcome: 'unsupported',
    queryId,
    records: Object.freeze([]),
    schemaVersion: SEMANTIC_QUERY_RESULT_VERSION,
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

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}
