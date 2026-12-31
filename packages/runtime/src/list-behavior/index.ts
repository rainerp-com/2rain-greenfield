import { figureAdds } from '../../../canonical-model/src/figure-columns.js';
import type { ProvidedFigure } from '../../../canonical-model/src/engine-sources.js';
import {
  canonicalize,
  CONTEXT_OPERAND_IDS,
  MAXIMUM_LINKED_FILTERS,
  MAXIMUM_LINKED_VALUES,
  comparedFieldIds,
  engineReadsOf,
  MAXIMUM_VIEW_TOTALS,
  parseBoundCondition,
  VIEWER_OPERAND_IDS,
  type BoundCondition,
  type ViewerOperandId,
} from '@north-star/canonical-model';

import type { WorkedOutMark } from '../../../canonical-model/src/company-code.js';
import type { OwnRecordsPlan } from '../../../canonical-model/src/role-reads.js';
import type { ImmutableJsonValue } from '../request-runtime-view.js';
import {
  assertExactKeys,
  isRecord,
  malformed,
  SharedListContractError,
} from './contract.js';
import {
  decodeSharedListCursor,
  parseNullableCursor,
  sharedListBindingDigest,
} from './cursor.js';
import {
  parseSharedListFigures,
  sharedListFigureKinds,
  sharedListFigureRowFields,
  type AuthorizedSharedListFigures,
  type SharedListFigures,
} from './figures.js';
import { parseSharedListSupply, type SharedListSupply } from './supply.js';

// The closed-contract primitives and cursor identity moved to siblings; both
// stay part of this module's public surface so no caller import changes.
export { SharedListContractError } from './contract.js';
export { encodeSharedListCursor } from './cursor.js';
export {
  sharedListFigureKinds,
  type AuthorizedSharedListFigures,
  type SharedListFigureBand,
  type SharedListFigureChoice,
  type SharedListFigureChoiceValue,
  type SharedListFigureLatest,
  type SharedListFigureOperand,
  type SharedListFigureRelated,
  type SharedListFigures,
  type SharedListFigureSum,
  type SharedListFigureThreshold,
  type SharedListFigureTotal,
  type SharedListFigureWithin,
} from './figures.js';
export {
  sharedListSupplyReads,
  type SharedListSupply,
  type SharedListSupplySum,
} from './supply.js';

export const SHARED_LIST_QUERY_VERSION =
  'northstar.shared-list-query/v1' as const;
export const SHARED_LIST_RESULT_VERSION =
  'northstar.shared-list-result/v1' as const;

const canonicalIdPattern =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/;
const canonicalRecordIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface SharedListSort {
  readonly direction: 'ascending' | 'descending';
  readonly fieldId: string;
}

export interface SharedListRelationLabelRequest {
  readonly fieldId: string;
  readonly queryId: string;
  readonly relationId: string;
}

/**
 * A label read through a declared list query for a field that STORES another
 * record's id, where no compiled relation exists (for example an order's
 * customer party id). The executor joins the target entity on its record id,
 * so search and sort by the label are complete server facts, never a lookup
 * over the shown page. `referenceId` names the label in the result and in sort.
 */
export interface SharedListReferenceLabelRequest {
  readonly fieldId: string;
  readonly queryId: string;
  readonly referenceId: string;
  readonly sourceFieldId: string;
}

/**
 * An exact parent restriction for a `parentScopedChild` relation. It narrows a
 * child list to one parent record BEFORE the count and the page window, so a
 * caller that wants one parent's children never pages a broader set. Naming the
 * relation rather than a column keeps the operand a compiled identity: the
 * gateway resolves it against the pinned relation and the executor resolves the
 * physical column, so a caller-supplied string never becomes table authority.
 */
export interface SharedListParentScope {
  readonly recordId: string;
  readonly relationId: string;
}

/**
 * RECORD-TREE-1: only what stands under one record in a tree of the design, at
 * any depth: the records of the list themselves or, by a link of theirs, the
 * ones that name such a record or the one at the top. `queryId` is the list of
 * the type at the top: who may not open that record is answered as if there
 * were none.
 */
export interface SharedListTreeScope {
  readonly treeId: string;
  readonly queryId: string;
  readonly recordId: string;
  readonly relationId?: string;
}

/**
 * Keeps only records that at least one active record of another entity points
 * at through a declared relation, where that record matches exact field
 * values -- for example parties with an active customer role. Applied BEFORE
 * the count and the page window, so a page is never a broader set filtered
 * afterwards. The related list query names the entity and carries the read
 * permission that must allow the check.
 */
export interface SharedListRelatedFilter {
  readonly queryId: string;
  readonly relationId: string;
  readonly fieldFilters: readonly {
    readonly fieldId: string;
    readonly value: string;
  }[];
}

/**
 * A child entity whose records also answer the search (CATALOG-EXTRAS): a row
 * matches when one of its active children, through the child's
 * parentScopedChild relation to it, holds the search text in a text field of
 * the child's unscoped list query -- an item found by an alias. The list
 * query carries the read permission that must allow the match.
 */
export interface SharedListSearchChild {
  readonly fieldId: string;
  readonly queryId: string;
  readonly relationId: string;
}

/** A declared list query whose rows are added up, through one relation. */
export interface SharedListProgressSource {
  readonly fieldId: string;
  readonly queryId: string;
  readonly relationId: string;
}

/**
 * Per row, what its active lines order and what their active done rows record
 * -- for example a purchase order's ordered and received units -- summed by
 * the list statement itself, with the open remainder between them. `lines`
 * are the row's children; `done` rows point at those lines. `openIn` names the
 * row states in which anything is open; in any other state open is 0.
 * `openOnly` keeps only rows with something open, BEFORE the count and the
 * page window, so a tab count, a page and an export are all exact. The three
 * figures come back in each record's values under `outputs`.
 */
export interface SharedListProgress {
  readonly done: SharedListProgressSource;
  readonly lines: SharedListProgressSource;
  readonly openIn?: {
    readonly fieldId: string;
    readonly values: readonly string[];
  };
  readonly openOnly?: true;
  readonly outputs: {
    readonly done: string;
    readonly open: string;
    readonly ordered: string;
  };
  /**
   * What reservations still hold for the lines and what they are short of
   * now, in the same statement (SUPPLY-WARNINGS); its `keep` narrows the set
   * before the count and the page window, as `openOnly` does.
   */
  readonly supply?: SharedListSupply;
}

/**
 * Keeps only rows whose date is before an instant -- a view's "before today"
 * turned into the request's own midnight UTC by the caller -- ahead of the
 * count and the page window. The instant is part of the request, so the
 * release stays clock-free and a cursor minted on one day cannot page another.
 */
export interface SharedListBeforeFilter {
  readonly before: string;
  readonly fieldId: string;
}

/**
 * A filter the server binds to the viewer (X6 W5): the request names a field
 * and a reserved operand, never the person. The provider resolves the operand
 * inside the read transaction; a value from the caller is refused.
 */
export type SharedListViewerFilter = {
  readonly fieldId: string;
  readonly operand: ViewerOperandId;
};

/**
 * SMALL-GAPS-271: rows by the stage or a choice of the record a link names.
 * `queryId` is that record type's own list: its right and its fields decide
 * whether this person may be told by it.
 */
export type SharedListLinkedFilter = {
  readonly relationId: string;
  readonly queryId: string;
  readonly fieldId: string;
  readonly values: readonly string[];
  readonly except?: true;
};

export type SharedListViewCount = {
  readonly viewId: string;
  readonly conditions?: BoundCondition;
  readonly linkedFilters?: readonly SharedListLinkedFilter[];
  readonly filters: readonly {
    readonly fieldId: string;
    readonly value: string;
  }[];
  readonly viewerFilters?: readonly SharedListViewerFilter[];
};

/** One column added up over every row of the view, in one currency or unit. */
export interface SharedListTotal {
  readonly fieldId: string;
  readonly sums: readonly {
    readonly in: string | null;
    readonly value: string;
  }[];
}

/** Whether what a list was asked is rows of an engine (`source-list.ts`) and
 * not records of a type. */
export const asksAnEngine = (list: unknown): boolean =>
  typeof list === 'object' &&
  list !== null &&
  (list as { readonly source?: unknown }).source !== undefined;

/** FIND-AND-NOTICE-1, by the texts of a record alone, as its search key has them:
 * `exactly`: one of them is what was typed, whole. `begins`: one begins with it.
 * `nearly`: each word is there, or differs in one letter: one too many, one
 * missing, another one, or two that changed places. */
export type SharedListMatchMode =
  'prefix' | 'substring' | 'exactly' | 'begins' | 'nearly';

export interface SharedListQueryRequest {
  readonly sumField?: string;
  readonly cursor: string | null;
  readonly effectivePageSize: number;
  readonly includeArchived: boolean;
  readonly matchMode: SharedListMatchMode;
  readonly pageOffset: number;
  readonly parentScope: SharedListParentScope | null;
  readonly referenceScope?: SharedListParentScope;
  readonly treeScope?: SharedListTreeScope;
  /**
   * PAPER-NAMES-1: only these records of the list, at most a hundred: what
   * many rows link to, in one read. It narrows what the person may read.
   */
  readonly recordIds?: readonly string[];
  /**
   * BULK-1: the records behind this one, in the order of their ids: for whoever
   * goes through a whole list. A cursor counts all rows before its page again,
   * so the thousandth page costs a thousand; this one costs the same as the
   * first. `totalCount` then only says whether there is more.
   */
  readonly afterRecordId?: string;
  readonly fieldFilters?: readonly {
    readonly fieldId: string;
    readonly value: string;
  }[];
  readonly beforeFilters?: readonly SharedListBeforeFilter[];
  /** Fields the server narrows to the viewer; resolved in the read. */
  readonly viewerFilters?: readonly SharedListViewerFilter[];
  readonly linkedFilters?: readonly SharedListLinkedFilter[];
  /** SMART-LIST-1: days, numbers and amounts a view compares. The company's
   * day is read by the server; the request only says "before today". */
  readonly conditions?: BoundCondition;
  /** SMART-LIST-1: the engine's source the rows come from (`source-list.ts`);
   * the query then only says in which company. */
  readonly source?: string;
  /** How many days back its rows go, where the list says so. */
  readonly sourceDays?: number;
  /** SMART-LIST-1: the figures of the catalogue this request shows or goes by.
   * Each is asked by its own rights; one that is not named here goes by none. */
  readonly engine?: readonly string[];
  /** The columns added up under the list, each currency or unit by itself. */
  readonly totals?: readonly string[];
  /** Taken from the cursor alone: the instant whose day the first page used. */
  readonly asOf?: string;
  /** Exact-filter counts over this query's common scope, search and predicates. */
  readonly viewCounts?: readonly SharedListViewCount[];
  readonly progress?: SharedListProgress;
  /** Per-row figures the statement computes before the count and the page. */
  readonly figures?: SharedListFigures;
  readonly relatedFilter?: SharedListRelatedFilter;
  readonly relationLabels: readonly SharedListRelationLabelRequest[];
  readonly referenceLabels?: readonly SharedListReferenceLabelRequest[];
  /**
   * `export` asks for the whole filtered set in ONE statement, bounded by the
   * query's declared export limit. It never pages: a set larger than the limit
   * comes back with `hasMore`, and the caller must refuse rather than truncate.
   */
  readonly outputMode?: 'export';
  readonly requestedPageSize: number;
  readonly schemaVersion: typeof SHARED_LIST_QUERY_VERSION;
  readonly search: string;
  /** Children whose text also answers the search; echoed when applied. */
  readonly searchChildren?: readonly SharedListSearchChild[];
  readonly sort: readonly SharedListSort[];
  readonly truncatedByMaximum: boolean;
}

export interface AuthorizedSharedListRelationLabel extends SharedListRelationLabelRequest {
  readonly targetEntityId: string;
  /** READ-SCOPE-1: only a record that is the person's own gives its name. */
  readonly own?: readonly OwnRecordsPlan[];
}

export interface AuthorizedSharedListRelatedFilter extends SharedListRelatedFilter {
  readonly relatedEntityId: string;
}

export interface AuthorizedSharedListReferenceLabel extends SharedListReferenceLabelRequest {
  readonly targetEntityId: string;
  /** READ-SCOPE-1: only a record that is the person's own gives its name. */
  readonly own?: readonly OwnRecordsPlan[];
}

/** A searched child whose query passed current policy, with its entity. */
export interface AuthorizedSharedListSearchChild extends SharedListSearchChild {
  readonly childEntityId: string;
}

/** Progress whose two queries passed current policy, with their entities. */
export interface AuthorizedSharedListProgress extends SharedListProgress {
  readonly doneEntityId: string;
  readonly linesEntityId: string;
  /** The source entity of every query the supply reads, by query id. */
  readonly supplyEntityIds?: Readonly<Record<string, string>>;
}

/** SMART-LIST-1: the figures a person may have beside the records of a list, in
 * the one company it is of, with what keeps them to their own records. */
export interface AuthorizedEngineFigures {
  readonly company: string;
  readonly figures: readonly {
    readonly figure: ProvidedFigure;
    readonly own: ReadonlyMap<string, readonly OwnRecordsPlan[]>;
    readonly hidden: ReadonlySet<string>;
  }[];
}

export interface AuthorizedSharedListRequest {
  readonly query: SharedListQueryRequest;
  readonly engine?: AuthorizedEngineFigures;
  readonly relationLabels: readonly AuthorizedSharedListRelationLabel[];
  readonly referenceLabels?: readonly AuthorizedSharedListReferenceLabel[];
  readonly relatedFilter?: AuthorizedSharedListRelatedFilter;
  readonly progress?: AuthorizedSharedListProgress;
  readonly figures?: AuthorizedSharedListFigures;
  readonly searchChildren?: readonly AuthorizedSharedListSearchChild[];
  /** OTHER-NAMES-1: the types whose rows are other names of the listed records,
   * and those that hold words that mean the same, each allowed by its own right.
   * One this person may not read is left out without a word: a search never says
   * that there are names it did not look at. */
  readonly otherNames?: readonly AuthorizedSharedListSearchChild[];
  readonly sameWords?: readonly {
    readonly entityId: string;
    readonly fieldId: string;
  }[];
  /** SMALL-GAPS-271: every linked record type a condition reads, by its list. */
  /** RECORD-TREE-1: the type at the top, and whose of its records may be read. */
  readonly treeTop?: {
    readonly targetEntityId: string;
    readonly own?: readonly OwnRecordsPlan[];
    /** And of those a link leads to: where a record stands that is kept from
     * this person is not told by one that names it. */
    readonly linkedOwn?: readonly OwnRecordsPlan[];
  };
  readonly linkedTargets?: Readonly<
    Record<
      string,
      {
        readonly targetEntityId: string;
        readonly own?: readonly OwnRecordsPlan[];
      }
    >
  >;
}

export interface SharedListCoverage {
  readonly sum?: { readonly fieldId: string; readonly value: string };
  readonly effectivePageSize: number;
  readonly hasMore: boolean;
  readonly includeArchived: boolean;
  readonly matchMode: SharedListMatchMode;
  readonly nextCursor: string | null;
  readonly pageOffset: number;
  /**
   * The parent restriction the executor actually applied. It is echoed so a
   * caller can require its filter to have been honoured: an executor that did
   * not understand `parentScope` cannot report having applied one, which turns
   * a silently ignored filter into an observable mismatch.
   */
  readonly parentScope: SharedListParentScope | null;
  readonly referenceScope?: SharedListParentScope;
  /** OTHER-NAMES-1: what the search looked for besides, by the word list. */
  readonly searchedAlso?: readonly string[];
  readonly treeScope?: SharedListTreeScope;
  readonly fieldFilters?: readonly {
    readonly fieldId: string;
    readonly value: string;
  }[];
  /** Echoed like `parentScope`, so an executor that ignored it is observable. */
  readonly relatedFilter?: SharedListRelatedFilter;
  /**
   * Echoed, and REQUIRED to match by the gateway: an executor that ignored an
   * open view or a before-today view would count the wrong rows silently.
   */
  readonly beforeFilters?: readonly SharedListBeforeFilter[];
  /** Echoed and REQUIRED to match: an ignored viewer filter lists everyone's rows. */
  readonly viewerFilters?: readonly SharedListViewerFilter[];
  /** Echoed and REQUIRED to match: ignored, it lists what the view leaves out. */
  readonly linkedFilters?: readonly SharedListLinkedFilter[];
  readonly conditions?: BoundCondition;
  readonly source?: string;
  readonly engine?: readonly string[];
  readonly totals?: readonly SharedListTotal[];
  /** Something this list can show is left out: the person may not have all of
   * what it comes from. What it is, is not said. */
  readonly partly?: true;
  /** FIND-AND-NOTICE-1: typed words found more than the best that are here. */
  readonly more?: true;
  /** The only row, and exactly what was typed. */
  readonly sure?: true;
  /** Parts of the source, by name, that this person may read and that could not
   * be read just now: never one that is kept from them. */
  readonly unread?: readonly string[];
  /** EXPLAIN-1: and those whose engine keeps nothing in this company yet. */
  readonly notYet?: readonly string[];
  /** What is no row here, as a sentence, and part of no count and no sum: how many
   * wait for this person on records they may not open, in the words of the source
   * and nothing else; that only the newest of too many are here; or (LOT-TRACE-1)
   * what a source that answers typed words says of its answer. */
  readonly untold?: string;
  /** The rows go back only so far: always said beside them. */
  readonly reaches?: { readonly days: number; readonly since: string };
  /** The company's own day the rows of a source were worked out for. */
  readonly on?: { readonly day: string; readonly zone: string };
  /** CODE-READ-1: a company's program gave the rows, perhaps from the reader's
   * own records alone. Whoever shows a row, a count or a sum says it. */
  readonly workedOut?: WorkedOutMark;
  /** Rows a condition leaves out only because their amount is in another
   * currency than the one it names: said, never silently passed over. */
  readonly notCompared?: number;
  /**
   * Present with viewer filters: whether the viewer resolved. False states
   * "not linked" and lists no rows. It never carries an identifier.
   */
  readonly viewer?: { readonly linked: boolean };
  readonly viewCounts?: readonly (SharedListViewCount & {
    readonly totalCount: number;
  })[];
  readonly progress?: SharedListProgress;
  /** Echoed and REQUIRED to match, as progress is: a band kept is a count. */
  readonly figures?: SharedListFigures;
  /**
   * Echoed and REQUIRED to match: an executor that searched without the
   * children would miss every row found only through one of them.
   */
  readonly searchChildren?: readonly SharedListSearchChild[];
  /** Echoed so an executor that paged an export instead is observable. */
  readonly outputMode?: 'export';
  readonly projectedSearchValueCount: number;
  readonly requestedPageSize: number;
  readonly returnedCount: number;
  readonly schemaVersion: typeof SHARED_LIST_RESULT_VERSION;
  readonly search: string;
  readonly sort: readonly SharedListSort[];
  readonly totalCount: number;
  readonly truncatedByMaximum: boolean;
}

export interface SharedListResultLike<RecordValue = unknown> {
  readonly records: readonly RecordValue[];
  readonly listCoverage?: SharedListCoverage;
}

/** Rows of one portion of a list the server reads whole for itself. A size, no
 * bound: the next portion has the rows after these. */
export const LIST_PORTION = 2_000;

export function parseSharedListArguments(
  argumentsValue: ImmutableJsonValue,
  input: {
    readonly declaredParameterIds: readonly string[];
    readonly exportMaximumResultCount?: number;
    readonly maximumResultCount: number;
    /** The server's own reader takes a list in portions, not in pages: said by
     * whoever calls this, never by the arguments. */
    readonly portions?: true;
    readonly queryId: string;
  },
): SharedListQueryRequest | null {
  if (!isRecord(argumentsValue) || !Object.hasOwn(argumentsValue, 'list')) {
    return null;
  }
  assertExactKeys(
    argumentsValue,
    ['includeArchived', 'list', ...input.declaredParameterIds],
    true,
  );
  const includeArchived = optionalBoolean(
    argumentsValue.includeArchived,
    'includeArchived',
  );
  const list = argumentsValue.list;
  if (!isRecord(list)) {
    throw malformed('list must be an object');
  }
  // `parentScope` is the one optional member. It is lifted out so the rest of
  // the request keeps its exact closed-key contract: every required key must
  // still be present and any unknown key is still refused. Widening
  // `assertExactKeys` to tolerate absence would have relaxed the whole object.
  const {
    parentScope: parentScopeValue,
    fieldFilters: fieldFiltersValue,
    referenceScope: referenceScopeValue,
    treeScope: treeScopeValue,
    recordIds: recordIdsValue,
    afterRecordId: afterRecordIdValue,
    relatedFilter: relatedFilterValue,
    referenceLabels: referenceLabelsValue,
    outputMode: outputModeValue,
    progress: progressValue,
    beforeFilters: beforeFiltersValue,
    viewerFilters: viewerFiltersValue,
    linkedFilters: linkedFiltersValue,
    conditions: conditionsValue,
    source: sourceValue,
    sourceDays: sourceDaysValue,
    engine: engineValue,
    totals: totalsValue,
    viewCounts: viewCountsValue,
    sumField,
    figures: figuresValue,
    searchChildren: searchChildrenValue,
    ...closedList
  } = list;
  assertExactKeys(closedList, [
    'cursor',
    'matchMode',
    'pageSize',
    'relationLabels',
    'schemaVersion',
    'search',
    'sort',
  ]);
  const parentScope = parseParentScope(parentScopeValue);
  const referenceScope = parseParentScope(referenceScopeValue);
  const treeScope =
    treeScopeValue === undefined ? undefined : parseTreeScope(treeScopeValue);
  const recordIds =
    recordIdsValue === undefined
      ? undefined
      : parseRecordIds(recordIdsValue, input.portions ? LIST_PORTION : 100);
  const afterRecordId =
    afterRecordIdValue === undefined
      ? undefined
      : parseRecordIds([afterRecordIdValue], 1)[0]!;
  const fieldFilters =
    fieldFiltersValue === undefined
      ? undefined
      : parseExactFieldFilters(fieldFiltersValue);
  const relatedFilter =
    relatedFilterValue === undefined
      ? undefined
      : (() => {
          if (!isRecord(relatedFilterValue))
            throw malformed('related filter must be an object');
          assertExactKeys(relatedFilterValue, [
            'fieldFilters',
            'queryId',
            'relationId',
          ]);
          assertCanonicalId(
            relatedFilterValue.queryId,
            'related filter queryId',
          );
          assertCanonicalId(
            relatedFilterValue.relationId,
            'related filter relationId',
          );
          return Object.freeze({
            fieldFilters: parseExactFieldFilters(
              relatedFilterValue.fieldFilters,
            ),
            queryId: relatedFilterValue.queryId,
            relationId: relatedFilterValue.relationId,
          });
        })();
  if (parentScope && referenceScope)
    throw malformed('one exact relation scope is allowed');
  const progress =
    progressValue === undefined ? undefined : parseProgress(progressValue);
  const figures =
    figuresValue === undefined
      ? undefined
      : parseSharedListFigures(figuresValue);
  if (progress && figures)
    throw malformed('a list reads progress or figures, not both');
  const beforeFilters =
    beforeFiltersValue === undefined
      ? undefined
      : parseBeforeFilters(beforeFiltersValue);
  const viewerFilters =
    viewerFiltersValue === undefined
      ? undefined
      : parseViewerFilters(viewerFiltersValue);
  const linkedFilters =
    linkedFiltersValue === undefined
      ? undefined
      : parseLinkedFilters(linkedFiltersValue);
  const conditions =
    conditionsValue === undefined
      ? undefined
      : parseConditions(conditionsValue);
  if (sourceValue !== undefined) assertCanonicalId(sourceValue, 'list source');
  const source = sourceValue as string | undefined;
  if (
    sourceDaysValue !== undefined &&
    (source === undefined ||
      !Number.isSafeInteger(sourceDaysValue) ||
      Number(sourceDaysValue) < 1)
  )
    throw malformed('a list over a source goes back a number of days');
  const sourceDays = sourceDaysValue as number | undefined;
  const engine =
    engineValue === undefined ? undefined : parseEngine(engineValue);
  if (engine && source !== undefined)
    throw malformed('a list over a source has no figures of records');
  const totals =
    totalsValue === undefined ? undefined : parseTotals(totalsValue);
  const searchChildren =
    searchChildrenValue === undefined
      ? undefined
      : parseSearchChildren(searchChildrenValue);
  if (list.schemaVersion !== SHARED_LIST_QUERY_VERSION) {
    throw malformed('list schemaVersion is not supported');
  }
  if (
    !Number.isSafeInteger(list.pageSize) ||
    Number(list.pageSize) < 1 ||
    Number(list.pageSize) > 10_000
  ) {
    throw malformed('list pageSize must be an integer from 1 through 10000');
  }
  if (
    typeof list.search !== 'string' ||
    list.search.length > 240 ||
    list.search.includes('\u0000')
  ) {
    throw malformed('list search must be at most 240 characters');
  }
  if (
    list.matchMode !== 'substring' &&
    list.matchMode !== 'prefix' &&
    list.matchMode !== 'exactly' &&
    list.matchMode !== 'begins' &&
    list.matchMode !== 'nearly'
  ) {
    throw malformed(
      'list matchMode must be prefix, substring, exactly, begins or nearly',
    );
  }
  const sort = parseSort(list.sort);
  const relationLabels = parseRelationLabels(list.relationLabels);
  const referenceLabels =
    referenceLabelsValue === undefined
      ? undefined
      : parseReferenceLabels(referenceLabelsValue, relationLabels);
  if (outputModeValue !== undefined && outputModeValue !== 'export')
    throw malformed('list outputMode must be export');
  const exporting = outputModeValue === 'export';
  if (exporting && input.exportMaximumResultCount === undefined)
    throw new SharedListContractError(
      'LIST_EXPORT_UNSUPPORTED',
      'this list query declares no export limit',
      input.queryId,
    );
  const cursor = parseNullableCursor(list.cursor);
  const viewCounts =
    viewCountsValue === undefined
      ? undefined
      : parseViewCounts(viewCountsValue);
  // A viewer-bound field takes no literal anywhere in the one request: the
  // union of the main filters and every tab count is checked, not each alone.
  {
    const literal = new Set<string>([
      ...(fieldFilters ?? []).map((filter) => filter.fieldId),
      ...(viewCounts ?? []).flatMap((view) =>
        view.filters.map((filter) => filter.fieldId),
      ),
    ]);
    const bound = [
      ...(viewerFilters ?? []),
      ...(viewCounts ?? []).flatMap((view) => view.viewerFilters ?? []),
    ];
    for (const filter of bound)
      if (literal.has(filter.fieldId))
        throw malformed('a viewer-bound field takes no supplied value');
  }
  // An engine works its rows out once for a page and its tabs, on every page; a
  // list of records counts its tabs apart from a later page.
  if (viewCounts && (exporting || (cursor !== null && source === undefined)))
    throw malformed('view counts are requested without export or a cursor');
  if (sumField !== undefined) {
    assertCanonicalId(sumField, 'list sum field');
    if (
      exporting ||
      cursor !== null ||
      progress ||
      figures ||
      parentScope ||
      referenceScope ||
      treeScope ||
      includeArchived
    )
      throw malformed(
        'a list sum reads active top-level rows without an export or cursor',
      );
  }
  if (exporting && cursor !== null)
    throw malformed('an export reads the whole set and takes no cursor');
  if (
    afterRecordId !== undefined &&
    (exporting ||
      cursor !== null ||
      recordIds ||
      viewCounts ||
      totals ||
      sumField !== undefined ||
      source !== undefined ||
      sort.length > 0)
  )
    throw malformed(
      'a list is read behind a record in the order of ids, without a cursor or a count',
    );
  const requestedPageSize = Number(list.pageSize);
  const effectivePageSize = Math.min(
    requestedPageSize,
    exporting
      ? (input.exportMaximumResultCount ?? 0)
      : input.portions
        ? Math.max(LIST_PORTION, input.maximumResultCount)
        : input.maximumResultCount,
  );
  const bindingDigest = sharedListBindingDigest(input.queryId, {
    includeArchived,
    matchMode: list.matchMode,
    parentScope,
    ...(referenceScope ? { referenceScope } : {}),
    ...(treeScope ? { treeScope } : {}),
    ...(recordIds ? { recordIds } : {}),
    ...(afterRecordId ? { afterRecordId } : {}),
    ...(fieldFilters ? { fieldFilters } : {}),
    ...(relatedFilter ? { relatedFilter } : {}),
    ...(progress ? { progress } : {}),
    ...(figures ? { figures } : {}),
    ...(beforeFilters ? { beforeFilters } : {}),
    ...(viewerFilters ? { viewerFilters } : {}),
    ...(linkedFilters ? { linkedFilters } : {}),
    ...(conditions ? { conditions } : {}),
    ...(source === undefined ? {} : { source }),
    ...(sourceDays === undefined ? {} : { sourceDays }),
    ...(engine ? { engine } : {}),
    relationLabels,
    ...(referenceLabels ? { referenceLabels } : {}),
    search: list.search,
    ...(searchChildren ? { searchChildren } : {}),
    sort,
  });
  const { offset: pageOffset, asOf } = cursor
    ? decodeSharedListCursor(cursor, bindingDigest)
    : { offset: 0 };
  return Object.freeze({
    cursor,
    effectivePageSize,
    includeArchived,
    matchMode: list.matchMode,
    pageOffset,
    ...(asOf === undefined ? {} : { asOf }),
    parentScope,
    ...(referenceScope ? { referenceScope } : {}),
    ...(treeScope ? { treeScope } : {}),
    ...(recordIds ? { recordIds } : {}),
    ...(afterRecordId ? { afterRecordId } : {}),
    ...(fieldFilters ? { fieldFilters } : {}),
    ...(relatedFilter ? { relatedFilter } : {}),
    ...(progress ? { progress } : {}),
    ...(figures ? { figures } : {}),
    ...(beforeFilters ? { beforeFilters } : {}),
    ...(viewerFilters ? { viewerFilters } : {}),
    ...(linkedFilters ? { linkedFilters } : {}),
    ...(conditions ? { conditions } : {}),
    ...(source === undefined ? {} : { source }),
    ...(sourceDays === undefined ? {} : { sourceDays }),
    ...(engine ? { engine } : {}),
    ...(totals ? { totals } : {}),
    ...(viewCounts ? { viewCounts } : {}),
    ...(typeof sumField === 'string' ? { sumField } : {}),
    relationLabels,
    ...(referenceLabels ? { referenceLabels } : {}),
    ...(exporting ? { outputMode: 'export' as const } : {}),
    requestedPageSize,
    schemaVersion: SHARED_LIST_QUERY_VERSION,
    search: list.search,
    ...(searchChildren ? { searchChildren } : {}),
    sort,
    truncatedByMaximum: requestedPageSize > effectivePageSize,
  });
}

export function authorizeSharedListFields(
  query: SharedListQueryRequest,
  input: {
    readonly selectedFieldIds: ReadonlySet<string>;
    /** What the person may have of the figures the request names. */
    readonly engine?: AuthorizedEngineFigures | null;
  },
): void {
  // SMART-LIST-1: a figure that is kept from the person, one that is not there
  // and one that is known for shown rows only are refused in the same words,
  // whether rows, an order, a sum or the count of a tab would go by it.
  const everyFigure = new Set<string>();
  const added = new Set<string>();
  for (const { figure } of input.engine?.figures ?? []) {
    if (figure.known !== 'every') continue;
    everyFigure.add(figure.figureId);
    for (const { columnId } of figure.beside ?? []) everyFigure.add(columnId);
    if (figureAdds(figure)) added.add(figure.figureId);
  }
  const goesBy = (valueId: string, of: ReadonlySet<string> = everyFigure) => {
    if (!of.has(valueId))
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'a list goes by a figure its engine declares',
        valueId,
      );
  };
  if (query.source === undefined) {
    for (const { conditions } of [query, ...(query.viewCounts ?? [])])
      if (conditions) engineReadsOf(conditions).forEach((id) => goesBy(id));
    (query.totals ?? []).forEach((id) => goesBy(id, added));
  }
  // LIST-FILTERS: "mine" through a LINK names a relation of the listed record
  // type, which no selection carries. Only the linked-record operand may name a
  // field the query does not select; the executor resolves it against the
  // pinned compiled relations (to-one, from this entity, to the account-link
  // entity) and refuses anything else, so the filter needs no read of the
  // linked list. A current-user filter still reads a selected field.
  const readsSelectedField = (filter: SharedListViewerFilter) =>
    filter.operand !== CONTEXT_OPERAND_IDS.currentRecord;
  const fieldOf = (filter: SharedListViewerFilter) => filter.fieldId;
  const relationIds = new Set([
    ...query.relationLabels.map((relation) => relation.relationId),
    ...(query.referenceLabels ?? []).map((reference) => reference.referenceId),
  ]);
  for (const reference of query.referenceLabels ?? []) {
    if (!input.selectedFieldIds.has(reference.sourceFieldId)) {
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'a reference label reads a field the list query selects',
        reference.sourceFieldId,
      );
    }
  }
  for (const sort of query.sort) {
    if (
      !input.selectedFieldIds.has(sort.fieldId) &&
      !relationIds.has(sort.fieldId) &&
      !everyFigure.has(sort.fieldId)
    ) {
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'list sort field is not an authorized server projection',
        sort.fieldId,
      );
    }
  }
  // A progress state and a before-today date compare stored values the query
  // selects; the figures come back under ids that shadow nothing it projects.
  const compared = [
    ...(query.progress?.openIn ? [query.progress.openIn.fieldId] : []),
    ...(query.progress?.supply?.shortIn
      ? [query.progress.supply.shortIn.fieldId]
      : []),
    ...(query.beforeFilters ?? []).map((filter) => filter.fieldId),
    ...(query.viewerFilters ?? []).filter(readsSelectedField).map(fieldOf),
    ...(query.viewCounts ?? []).flatMap((view) => [
      ...view.filters.map((filter) => filter.fieldId),
      ...(view.viewerFilters ?? []).filter(readsSelectedField).map(fieldOf),
    ]),
    // SMART-LIST-1: a field kept from the person is not selected, so nothing
    // is told by it, nor by the currency beside it.
    ...[query, ...(query.viewCounts ?? [])].flatMap(({ conditions }) =>
      conditions ? comparedFieldIds(conditions) : [],
    ),
  ];
  for (const fieldId of compared) {
    if (!input.selectedFieldIds.has(fieldId)) {
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'a progress state, before filter or view count reads a field the list query selects',
        fieldId,
      );
    }
  }
  for (const output of [
    ...Object.values(query.progress?.outputs ?? {}),
    ...Object.values(query.progress?.supply?.outputs ?? {}),
  ]) {
    if (input.selectedFieldIds.has(output) || relationIds.has(output)) {
      throw new SharedListContractError(
        'LIST_FIELD_NOT_AUTHORIZED',
        'a progress output would shadow a projected field or label',
        output,
      );
    }
  }
  // A figure adds or compares the listed row's own exact decimals, which the
  // query selects; its id shadows nothing the query projects.
  if (query.figures) {
    for (const fieldId of sharedListFigureRowFields(query.figures))
      if (!input.selectedFieldIds.has(fieldId))
        throw new SharedListContractError(
          'LIST_FIELD_NOT_AUTHORIZED',
          'a figure adds or compares a field the list query selects',
          fieldId,
        );
    for (const figureId of sharedListFigureKinds(query.figures).keys())
      if (input.selectedFieldIds.has(figureId) || relationIds.has(figureId))
        throw new SharedListContractError(
          'LIST_FIELD_NOT_AUTHORIZED',
          'a figure would shadow a projected field or label',
          figureId,
        );
  }
}

/**
 * The executor must report the progress and before filters it applied, and
 * they must be the ones asked for: a figure missing from a row reads as an
 * unstated value, but a count taken without the open or before filter would be
 * a wrong number presented as exact. Checked by the gateway on every answer.
 */
export function requireSharedListEcho(
  query: SharedListQueryRequest,
  listCoverage: SharedListCoverage,
): void {
  const same = (
    left: ImmutableJsonValue | undefined,
    right: ImmutableJsonValue | undefined,
  ) =>
    left === undefined || right === undefined
      ? left === right
      : canonicalize(left) === canonicalize(right);
  if (
    query.source !== listCoverage.source ||
    !same(
      query.engine as ImmutableJsonValue | undefined,
      listCoverage.engine as ImmutableJsonValue | undefined,
    ) ||
    query.sumField !== listCoverage.sum?.fieldId ||
    !same(
      query.totals as ImmutableJsonValue | undefined,
      listCoverage.totals?.map(({ fieldId }) => fieldId),
    ) ||
    (listCoverage.sum &&
      !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(listCoverage.sum.value))
  )
    throw new SharedListContractError(
      'LIST_RESULT_MALFORMED',
      'the list result did not read the requested rows or exact sums',
    );
  if (
    !same(
      query.viewCounts as ImmutableJsonValue | undefined,
      listCoverage.viewCounts?.map(
        ({ viewId, filters, viewerFilters, linkedFilters, conditions }) => ({
          viewId,
          filters,
          ...(viewerFilters ? { viewerFilters } : {}),
          ...(linkedFilters ? { linkedFilters } : {}),
          ...(conditions ? { conditions } : {}),
          ...(conditions ? { conditions } : {}),
        }),
      ) as ImmutableJsonValue | undefined,
    )
  ) {
    throw new SharedListContractError(
      'LIST_RESULT_MALFORMED',
      'the list result did not apply the requested view counts',
    );
  }
  if (
    !same(
      query.progress as ImmutableJsonValue | undefined,
      listCoverage.progress as ImmutableJsonValue | undefined,
    ) ||
    !same(
      query.beforeFilters as ImmutableJsonValue | undefined,
      listCoverage.beforeFilters as ImmutableJsonValue | undefined,
    ) ||
    !same(
      query.viewerFilters as ImmutableJsonValue | undefined,
      listCoverage.viewerFilters as ImmutableJsonValue | undefined,
    ) ||
    !same(
      query.linkedFilters as ImmutableJsonValue | undefined,
      listCoverage.linkedFilters as ImmutableJsonValue | undefined,
    ) ||
    !same(
      query.conditions as ImmutableJsonValue | undefined,
      listCoverage.conditions as ImmutableJsonValue | undefined,
    ) ||
    !same(
      query.treeScope as ImmutableJsonValue | undefined,
      listCoverage.treeScope as ImmutableJsonValue | undefined,
    ) ||
    !same(
      query.figures as ImmutableJsonValue | undefined,
      listCoverage.figures as ImmutableJsonValue | undefined,
    ) ||
    !same(
      query.searchChildren as ImmutableJsonValue | undefined,
      listCoverage.searchChildren as ImmutableJsonValue | undefined,
    )
  ) {
    throw new SharedListContractError(
      'LIST_RESULT_MALFORMED',
      'the list result did not apply the requested progress, figures, before filters, viewer filters or searched children',
    );
  }
}

export function requireSharedListResult<RecordValue>(
  result: SharedListResultLike<RecordValue>,
): Readonly<{
  listCoverage: SharedListCoverage;
  records: readonly RecordValue[];
}> {
  if (!result.listCoverage) {
    throw new SharedListContractError(
      'LIST_RESULT_MALFORMED',
      'semantic query did not return shared list coverage',
    );
  }
  assertSharedListResult(result.listCoverage, result.records.length);
  return Object.freeze({
    listCoverage: result.listCoverage,
    records: result.records,
  });
}

export function assertSharedListResult(
  listCoverage: SharedListCoverage,
  recordCount: number,
): void {
  if (
    listCoverage.schemaVersion !== SHARED_LIST_RESULT_VERSION ||
    !Number.isSafeInteger(listCoverage.returnedCount) ||
    listCoverage.returnedCount !== recordCount ||
    !Number.isSafeInteger(listCoverage.totalCount) ||
    listCoverage.totalCount < listCoverage.returnedCount ||
    listCoverage.viewCounts?.some(
      (view) => !Number.isSafeInteger(view.totalCount) || view.totalCount < 0,
    ) === true ||
    !Number.isSafeInteger(listCoverage.pageOffset) ||
    listCoverage.pageOffset < 0 ||
    !Number.isSafeInteger(listCoverage.projectedSearchValueCount) ||
    listCoverage.projectedSearchValueCount < 0 ||
    listCoverage.hasMore !==
      listCoverage.pageOffset + listCoverage.returnedCount <
        listCoverage.totalCount ||
    (listCoverage.hasMore && listCoverage.nextCursor === null) ||
    (!listCoverage.hasMore && listCoverage.nextCursor !== null)
  ) {
    throw new SharedListContractError(
      'LIST_RESULT_MALFORMED',
      'shared list result coverage is internally inconsistent',
    );
  }
}

function parseSort(
  value: ImmutableJsonValue | undefined,
): readonly SharedListSort[] {
  if (!Array.isArray(value) || value.length > 3) {
    throw malformed('list sort must contain at most three entries');
  }
  const fieldIds = new Set<string>();
  const result = value.map((entry): SharedListSort => {
    if (!isRecord(entry)) throw malformed('list sort entry must be an object');
    assertExactKeys(entry, ['direction', 'fieldId']);
    assertCanonicalId(entry.fieldId, 'list sort fieldId');
    if (entry.direction !== 'ascending' && entry.direction !== 'descending') {
      throw malformed('list sort direction is not supported');
    }
    if (fieldIds.has(entry.fieldId)) {
      throw malformed('list sort fieldIds must be unique');
    }
    fieldIds.add(entry.fieldId);
    return Object.freeze({
      direction: entry.direction,
      fieldId: entry.fieldId,
    });
  });
  return Object.freeze(result);
}

function parseExactFieldFilters(
  value: ImmutableJsonValue | undefined,
): readonly { readonly fieldId: string; readonly value: string }[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 4)
    throw malformed('one to four exact field filters required');
  return Object.freeze(
    value.map((entry) => {
      if (!isRecord(entry)) throw malformed('field filter must be an object');
      assertExactKeys(entry, ['fieldId', 'value']);
      if (
        typeof entry.fieldId !== 'string' ||
        !canonicalIdPattern.test(entry.fieldId) ||
        typeof entry.value !== 'string' ||
        entry.value.length > 240
      )
        throw malformed('invalid exact field filter');
      // The reserved operands are bound by the server; one is never a value.
      if ((VIEWER_OPERAND_IDS as readonly string[]).includes(entry.value))
        throw malformed('a viewer operand is requested as a viewer filter');
      return Object.freeze({ fieldId: entry.fieldId, value: entry.value });
    }),
  );
}

function parseViewCounts(
  value: ImmutableJsonValue,
): readonly SharedListViewCount[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8)
    throw malformed('list view counts contain one to eight views');
  const ids = new Set<string>();
  return Object.freeze(
    value.map((entry) => {
      if (!isRecord(entry)) throw malformed('a view count is an object');
      const {
        viewerFilters: viewerValue,
        linkedFilters: linkedValue,
        conditions: comparedValue,
        ...closed
      } = entry;
      assertExactKeys(closed, ['viewId', 'filters']);
      assertCanonicalId(entry.viewId, 'view count id');
      if (ids.has(entry.viewId))
        throw malformed('view count ids must be distinct');
      ids.add(entry.viewId);
      const filters =
        Array.isArray(entry.filters) && entry.filters.length === 0
          ? Object.freeze([])
          : parseExactFieldFilters(entry.filters);
      return Object.freeze({
        viewId: entry.viewId,
        filters,
        ...(viewerValue === undefined
          ? {}
          : { viewerFilters: parseViewerFilters(viewerValue) }),
        ...(linkedValue === undefined
          ? {}
          : { linkedFilters: parseLinkedFilters(linkedValue) }),
        ...(comparedValue === undefined
          ? {}
          : { conditions: parseConditions(comparedValue) }),
      });
    }),
  );
}

/** At most this many figures stand beside the records of one request. */
export const MAXIMUM_ENGINE_FIGURES = 8;
function parseEngine(value: ImmutableJsonValue): readonly string[] {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > MAXIMUM_ENGINE_FIGURES ||
    new Set(value).size !== value.length
  )
    throw malformed('one to eight distinct figures stand beside records');
  return Object.freeze(
    value.map((figureId: ImmutableJsonValue) => {
      assertCanonicalId(figureId, 'list figure');
      return figureId;
    }),
  );
}

function parseTotals(value: ImmutableJsonValue): readonly string[] {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > MAXIMUM_VIEW_TOTALS ||
    new Set(value).size !== value.length
  )
    throw malformed('one to four distinct columns are added up');
  return Object.freeze(
    value.map((fieldId: ImmutableJsonValue) => {
      assertCanonicalId(fieldId, 'list total');
      return fieldId;
    }),
  );
}

function parseConditions(value: ImmutableJsonValue): BoundCondition {
  const parsed = parseBoundCondition(value);
  if (parsed === null)
    throw malformed('a condition in the one language of conditions required');
  return Object.freeze(parsed);
}

function parseLinkedFilters(
  value: ImmutableJsonValue,
): readonly SharedListLinkedFilter[] {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > MAXIMUM_LINKED_FILTERS
  )
    throw malformed('one or two conditions on a linked record required');
  return Object.freeze(
    value.map((entry) => {
      if (!isRecord(entry))
        throw malformed('a condition on a linked record is an object');
      const { except, ...closed } = entry;
      assertExactKeys(closed, ['fieldId', 'queryId', 'relationId', 'values']);
      assertCanonicalId(entry.fieldId, 'linked filter fieldId');
      assertCanonicalId(entry.queryId, 'linked filter queryId');
      assertCanonicalId(entry.relationId, 'linked filter relationId');
      const { values } = entry;
      if (
        !Array.isArray(values) ||
        values.length < 1 ||
        values.length > MAXIMUM_LINKED_VALUES ||
        new Set(values).size !== values.length ||
        values.some((v) => typeof v !== 'string' || !canonicalIdPattern.test(v))
      )
        throw malformed('a condition on a linked record names its values');
      if (except !== undefined && except !== true)
        throw malformed('linked filter except is true when present');
      return Object.freeze({
        fieldId: entry.fieldId,
        queryId: entry.queryId,
        relationId: entry.relationId,
        values: Object.freeze([...(values as string[])]),
        ...(except === true ? { except: true as const } : {}),
      });
    }),
  );
}

function parseProgressSource(
  value: ImmutableJsonValue | undefined,
  name: string,
): SharedListProgressSource {
  if (!isRecord(value))
    throw malformed(`list progress ${name} must be an object`);
  assertExactKeys(value, ['fieldId', 'queryId', 'relationId']);
  assertCanonicalId(value.fieldId, `list progress ${name} fieldId`);
  assertCanonicalId(value.queryId, `list progress ${name} queryId`);
  assertCanonicalId(value.relationId, `list progress ${name} relationId`);
  return Object.freeze({
    fieldId: value.fieldId,
    queryId: value.queryId,
    relationId: value.relationId,
  });
}

function parseProgress(value: ImmutableJsonValue): SharedListProgress {
  if (!isRecord(value)) throw malformed('list progress must be an object');
  const { openIn, openOnly, supply: supplyValue, ...closed } = value;
  assertExactKeys(closed, ['done', 'lines', 'outputs']);
  const outputs = closed.outputs;
  if (!isRecord(outputs))
    throw malformed('list progress outputs must be an object');
  assertExactKeys(outputs, ['done', 'open', 'ordered']);
  assertCanonicalId(outputs.done, 'list progress done output');
  assertCanonicalId(outputs.open, 'list progress open output');
  assertCanonicalId(outputs.ordered, 'list progress ordered output');
  if (new Set([outputs.done, outputs.open, outputs.ordered]).size !== 3)
    throw malformed('list progress outputs must be three distinct ids');
  const supply =
    supplyValue === undefined ? undefined : parseSharedListSupply(supplyValue);
  if (
    supply &&
    [supply.outputs.covered, supply.outputs.short].some((output) =>
      [outputs.done, outputs.open, outputs.ordered].includes(output),
    )
  )
    throw malformed('list supply outputs are not progress outputs');
  if (openOnly !== undefined && openOnly !== true)
    throw malformed('list progress openOnly is true when present');
  const states =
    openIn === undefined
      ? undefined
      : (() => {
          if (!isRecord(openIn))
            throw malformed('list progress openIn must be an object');
          assertExactKeys(openIn, ['fieldId', 'values']);
          assertCanonicalId(openIn.fieldId, 'list progress openIn fieldId');
          const values = openIn.values;
          if (
            !Array.isArray(values) ||
            values.length === 0 ||
            values.length > 8 ||
            values.some(
              (entry) =>
                typeof entry !== 'string' ||
                entry.length === 0 ||
                entry.length > 240,
            ) ||
            new Set(values).size !== values.length
          )
            throw malformed('list progress openIn holds one to eight values');
          return Object.freeze({
            fieldId: openIn.fieldId,
            values: Object.freeze([...(values as string[])]),
          });
        })();
  return Object.freeze({
    done: parseProgressSource(closed.done, 'done'),
    lines: parseProgressSource(closed.lines, 'lines'),
    ...(states ? { openIn: states } : {}),
    ...(openOnly === true ? { openOnly: true as const } : {}),
    outputs: Object.freeze({
      done: outputs.done,
      open: outputs.open,
      ordered: outputs.ordered,
    }),
    ...(supply ? { supply } : {}),
  });
}

/** One or two children, each through its own relation. */
function parseSearchChildren(
  value: ImmutableJsonValue,
): readonly SharedListSearchChild[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 2)
    throw malformed('one or two searched children required');
  const relationIds = new Set<string>();
  return Object.freeze(
    value.map((entry) => {
      if (!isRecord(entry)) throw malformed('searched child must be an object');
      assertExactKeys(entry, ['fieldId', 'queryId', 'relationId']);
      assertCanonicalId(entry.fieldId, 'searched child fieldId');
      assertCanonicalId(entry.queryId, 'searched child queryId');
      assertCanonicalId(entry.relationId, 'searched child relationId');
      if (relationIds.has(entry.relationId))
        throw malformed('searched child relationIds must be unique');
      relationIds.add(entry.relationId);
      return Object.freeze({
        fieldId: entry.fieldId,
        queryId: entry.queryId,
        relationId: entry.relationId,
      });
    }),
  );
}

/**
 * A viewer filter names its field and a reserved operand and nothing else: a
 * `value` key is refused as an unknown member, so a caller cannot name the
 * person. One field is bound once, and never also compared with a literal.
 */
function parseViewerFilters(
  value: ImmutableJsonValue,
): readonly SharedListViewerFilter[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 2)
    throw malformed('one or two viewer filters required');
  const fieldIds = new Set<string>();
  return Object.freeze(
    value.map((entry) => {
      if (!isRecord(entry)) throw malformed('viewer filter must be an object');
      assertExactKeys(entry, ['fieldId', 'operand']);
      assertCanonicalId(entry.fieldId, 'viewer filter fieldId');
      if (
        typeof entry.operand !== 'string' ||
        !(VIEWER_OPERAND_IDS as readonly string[]).includes(entry.operand)
      )
        throw malformed('viewer filter operand is not a viewer operand');
      if (fieldIds.has(entry.fieldId))
        throw malformed('a viewer filter names a field once');
      fieldIds.add(entry.fieldId);
      return Object.freeze({
        fieldId: entry.fieldId,
        operand: entry.operand as ViewerOperandId,
      });
    }),
  );
}

/** Only a canonical UTC instant, so the digest and the SQL see one spelling. */
function parseBeforeFilters(
  value: ImmutableJsonValue,
): readonly SharedListBeforeFilter[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 4)
    throw malformed('one to four before filters required');
  const fieldIds = new Set<string>();
  return Object.freeze(
    value.map((entry) => {
      if (!isRecord(entry)) throw malformed('before filter must be an object');
      assertExactKeys(entry, ['before', 'fieldId']);
      assertCanonicalId(entry.fieldId, 'before filter fieldId');
      const before = entry.before;
      if (
        typeof before !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(before) ||
        !Number.isFinite(Date.parse(before)) ||
        new Date(before).toISOString() !== before
      )
        throw malformed('before filter must be a canonical UTC instant');
      if (fieldIds.has(entry.fieldId))
        throw malformed('before filter fieldIds must be unique');
      fieldIds.add(entry.fieldId);
      return Object.freeze({ before, fieldId: entry.fieldId });
    }),
  );
}

function parseRelationLabels(
  value: ImmutableJsonValue | undefined,
): readonly SharedListRelationLabelRequest[] {
  if (!Array.isArray(value) || value.length > 8) {
    throw malformed('list relationLabels must contain at most eight entries');
  }
  const relationIds = new Set<string>();
  return Object.freeze(
    value.map((entry): SharedListRelationLabelRequest => {
      if (!isRecord(entry)) {
        throw malformed('list relation label entry must be an object');
      }
      assertExactKeys(entry, ['fieldId', 'queryId', 'relationId']);
      assertCanonicalId(entry.fieldId, 'list relation label fieldId');
      assertCanonicalId(entry.queryId, 'list relation label queryId');
      assertCanonicalId(entry.relationId, 'list relation label relationId');
      if (relationIds.has(entry.relationId)) {
        throw malformed('list relation label relationIds must be unique');
      }
      relationIds.add(entry.relationId);
      return Object.freeze({
        fieldId: entry.fieldId,
        queryId: entry.queryId,
        relationId: entry.relationId,
      });
    }),
  );
}

function parseReferenceLabels(
  value: ImmutableJsonValue,
  relationLabels: readonly SharedListRelationLabelRequest[],
): readonly SharedListReferenceLabelRequest[] {
  if (!Array.isArray(value) || value.length > 8) {
    throw malformed('list referenceLabels must contain at most eight entries');
  }
  const ids = new Set(relationLabels.map((relation) => relation.relationId));
  return Object.freeze(
    value.map((entry): SharedListReferenceLabelRequest => {
      if (!isRecord(entry)) {
        throw malformed('list reference label entry must be an object');
      }
      assertExactKeys(entry, [
        'fieldId',
        'queryId',
        'referenceId',
        'sourceFieldId',
      ]);
      assertCanonicalId(entry.fieldId, 'list reference label fieldId');
      assertCanonicalId(entry.queryId, 'list reference label queryId');
      assertCanonicalId(entry.referenceId, 'list reference label referenceId');
      assertCanonicalId(
        entry.sourceFieldId,
        'list reference label sourceFieldId',
      );
      if (ids.has(entry.referenceId)) {
        throw malformed('list label ids must be unique');
      }
      ids.add(entry.referenceId);
      return Object.freeze({
        fieldId: entry.fieldId,
        queryId: entry.queryId,
        referenceId: entry.referenceId,
        sourceFieldId: entry.sourceFieldId,
      });
    }),
  );
}

function optionalBoolean(
  value: ImmutableJsonValue | undefined,
  name: string,
): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw malformed(`${name} must be boolean`);
  return value;
}

function assertCanonicalId(
  value: unknown,
  name: string,
): asserts value is string {
  if (
    typeof value !== 'string' ||
    value.length < 5 ||
    value.length > 180 ||
    !canonicalIdPattern.test(value)
  ) {
    throw malformed(`${name} must be a canonical ID`);
  }
}

function parseRecordIds(
  value: ImmutableJsonValue,
  most: number,
): readonly string[] {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > most ||
    value.some(
      (id) => typeof id !== 'string' || !canonicalRecordIdPattern.test(id),
    ) ||
    new Set(value).size !== value.length
  )
    throw malformed(
      `list recordIds are one to ${most === 100 ? 'a hundred' : String(most)} distinct record ids`,
    );
  return Object.freeze([...(value as readonly string[])]);
}

function parseTreeScope(value: ImmutableJsonValue): SharedListTreeScope {
  if (!isRecord(value)) throw malformed('list treeScope must be an object');
  const { relationId, ...closed } = value;
  assertExactKeys(closed, ['queryId', 'recordId', 'treeId']);
  const { queryId, recordId, treeId } = closed;
  assertCanonicalId(treeId, 'list treeScope treeId');
  assertCanonicalId(queryId, 'list treeScope queryId');
  if (relationId !== undefined)
    assertCanonicalId(relationId, 'list treeScope relationId');
  if (typeof recordId !== 'string' || !canonicalRecordIdPattern.test(recordId))
    throw malformed('list treeScope recordId must be a canonical uuid');
  return Object.freeze({
    treeId,
    queryId,
    recordId,
    ...(relationId === undefined ? {} : { relationId }),
  });
}

function parseParentScope(
  value: ImmutableJsonValue | undefined,
): SharedListParentScope | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) {
    throw malformed('list parentScope must be an object');
  }
  assertExactKeys(value, ['recordId', 'relationId']);
  const { recordId, relationId } = value;
  if (typeof relationId !== 'string' || !canonicalIdPattern.test(relationId)) {
    throw malformed('list parentScope relationId must be a canonical id');
  }
  if (
    typeof recordId !== 'string' ||
    !canonicalRecordIdPattern.test(recordId)
  ) {
    throw malformed('list parentScope recordId must be a canonical uuid');
  }
  return Object.freeze({ recordId, relationId });
}
