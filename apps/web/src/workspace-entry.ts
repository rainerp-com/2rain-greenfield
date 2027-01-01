import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
  type ImmutableJsonValue,
} from '../../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryExecutionContext,
  type SemanticQueryGateway,
  SemanticQueryPolicyDeniedError,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../../packages/runtime/src/list-behavior/index.js';
import type { LabelJoin } from './choice-names.js';
import { mayOpenList, sourceOfList } from './engine-list.js';
import type { CompiledSurfaceDefinition } from './surface-contract.js';

const preferences = new Map<string, string>();
/** The company that the page being drawn is of. Another page of the same person
 * that loads at that moment, in another company, does not change it. */
const companyOfPage = new WeakMap<RequestRuntimeView, string>();
export function workspacePrincipalKey(view: RequestRuntimeView) {
  const identity = trustedContextForRequestRuntimeView(view);
  return JSON.stringify([
    identity.tenantId,
    identity.environmentId,
    identity.principalId,
  ]);
}
/** FIRST-PAGE-1: the company this person chose last, for a page that belongs to
 * no list, and that choice kept from there. */
export const rememberedCompany = (view: RequestRuntimeView) =>
  companyOfPage.get(view) ?? preferences.get(workspacePrincipalKey(view));
export const rememberCompany = (view: RequestRuntimeView, company: string) => {
  companyOfPage.set(view, company);
  preferences.set(workspacePrincipalKey(view), company);
};
/** Whether the company list calls this company the main one. */
export const isMainCompany = (
  record: Pick<SemanticRecordDto, 'values'>,
  companyEntityId: string,
): boolean =>
  record.values[
    `${companyEntityId.replace(':entity.', ':field.')}_is_default`
  ] === true;
export async function workspaceList(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  queryId: string,
  scope: string | null,
  restriction?: { relationId: string; recordId: string },
  sort: readonly {
    fieldId: string;
    direction: 'ascending' | 'descending';
  }[] = [],
  /** Labels each row's to-one links through the target's List (LINE-ROWS-1). */
  relationLabels: readonly {
    relationId: string;
    fieldId: string;
    queryId: string;
  }[] = [],
) {
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (!definition || definition.queryType !== 'list')
    throw new Error('Declared list unavailable');
  const records: SemanticRecordDto[] = [];
  let cursor: string | null = null;
  do {
    const result: ReturnType<
      typeof requireSharedListResult<SemanticRecordDto>
    > = requireSharedListResult(
      await gateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          includeArchived: false,
          ...(definition.legalEntityScope
            ? { [definition.legalEntityScope.operand.parameterId]: scope }
            : {}),
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor,
            pageSize: definition.maximumResultCount,
            search: '',
            matchMode: 'substring',
            sort: [...sort],
            relationLabels: relationLabels.map((label) => ({ ...label })),
            ...(restriction ? { parentScope: restriction } : {}),
          },
        },
      }),
    );
    if (
      restriction &&
      (result.listCoverage.parentScope?.recordId !== restriction.recordId ||
        result.listCoverage.parentScope.relationId !== restriction.relationId)
    )
      throw new Error('Exact parent scope unavailable');
    records.push(...result.records);
    const next = result.listCoverage.hasMore
      ? result.listCoverage.nextCursor
      : null;
    if (
      result.listCoverage.hasMore &&
      (!next || next === cursor || !result.records.length)
    )
      throw new Error('Incomplete list');
    cursor = next;
  } while (cursor);
  return records;
}
/**
 * The company an entry settles on (`authorizedSingleOrPreference`) once the
 * offered companies are known. An explicit company must be exactly one of
 * them. Without one, a surface that may default takes the only offered
 * company, else the one this person chose last while it is still offered, else
 * the one to fall back on, where the caller names one.
 */
export function entryCompanyChoice(input: {
  readonly offered: readonly string[];
  readonly explicit: readonly string[];
  readonly preference: string | undefined;
  readonly mayDefault: boolean;
  /** COMPANY-2: for a page that is opened to be read, never for a press. */
  readonly fallback?: string | undefined;
}): { readonly selected: string | null; readonly invalid: boolean } {
  const { offered, explicit, preference } = input;
  if (explicit.length)
    return {
      selected: explicit.length === 1 ? explicit[0]! : null,
      invalid: explicit.length !== 1 || !offered.includes(explicit[0]!),
    };
  if (!input.mayDefault) return { selected: null, invalid: false };
  return {
    selected:
      offered.length === 1
        ? offered[0]!
        : (offered.find((recordId) => recordId === preference) ??
          offered.find((recordId) => recordId === input.fallback) ??
          null),
    invalid: false,
  };
}

/**
 * ENTRY-SPEED-1: whether this person's read of a list succeeds in one company.
 * The list is asked for as an ordinary read, by the same gateway: every right,
 * the company, own records and hidden fields are decided there before a row is
 * read, and a refusal is thrown and written down as for the whole list. What
 * the rows are decides nothing, nor whether there are any, so one is asked for
 * and none of it leaves this function. A list whose rows a read model completes
 * is asked for as a page of one row, which is what such a model answers.
 */
async function companyListOpens(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  queryId: string,
  company: string,
): Promise<boolean> {
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (definition?.queryType !== 'list' || !definition.legalEntityScope)
    throw new Error('Declared list unavailable');
  const read = await gateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId,
    arguments: {
      includeArchived: false,
      [definition.legalEntityScope.operand.parameterId]: company,
      ...(definition.readModel
        ? {
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor: null,
              pageSize: 1,
              search: '',
              matchMode: 'substring',
              sort: [],
              relationLabels: [],
            },
          }
        : { limit: 1 }),
    },
  });
  return read.outcome === 'exact';
}

export type WorkspaceEntry = NonNullable<
  Awaited<ReturnType<typeof resolveWorkspaceEntry>>
>;

/** Preference never supplies an operation operand: entry materializes a URL. */
export async function resolveWorkspaceEntry(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  url: URL,
  gateway: SemanticQueryGateway,
  /**
   * COMPANY-2: a page that is opened to be read. With several companies and
   * none chosen yet it opens in the main one, else in the first this person may
   * open, as a page that belongs to no list does. A press never asks for this:
   * it is sent from a page that names its company, and is refused without one.
   */
  opening: { readonly toRead?: boolean } = {},
) {
  const policy = surface.workspace?.entry;
  const definition = registeredSemanticQueryFromPinnedView(
    view,
    surface.dataSourceQueryId,
  );
  if (!policy || !definition) return null;
  // A record every company shares (an item) has no company of its own: its
  // company-owned sections read the company its entry names, carried under
  // the authorization List's own operand, as that List carries it.
  const shared =
    surface.surfaceRole === 'record' && !definition.legalEntityScope;
  const scope = shared
    ? registeredSemanticQueryFromPinnedView(view, policy.authorizationQueryId)
        ?.legalEntityScope
    : definition.legalEntityScope;
  if (!scope) return null;
  const parameter = scope.operand.parameterId;
  const candidates = await workspaceList(
    view,
    gateway,
    policy.companyQueryId,
    null,
  ).catch(() => []);
  const options: { recordId: string; label: string }[] = [];
  const companies = registeredSemanticQueryFromPinnedView(
    view,
    policy.companyQueryId,
  )?.sourceEntityId;
  const main = candidates.find(
    (record) => companies !== undefined && isMainCompany(record, companies),
  )?.recordId;
  // CLOSED-WORDS-1: companies the person works in, where this page is not
  // theirs to open.
  const refused: string[] = [];
  for (const record of candidates) {
    if (record.values[policy.companyStateFieldId] !== policy.activeStateId)
      continue;
    const label = record.values[policy.companyNameFieldId];
    const offer = () => {
      if (typeof label === 'string' && label.trim())
        options.push({ recordId: record.recordId, label });
    };
    // SHARED-LISTS-2: a launcher reads no record of its own, and each of its
    // tiles checks itself. The company list names only the companies the
    // person has access to, so that list is what a launcher offers.
    if (surface.launcher !== undefined) {
      offer();
      continue;
    }
    // SMART-LIST-1: rows an engine gives go by the engine's own rights.
    if (sourceOfList(view, surface.list)) {
      if (await mayOpenList(view, gateway, surface, record.recordId)) offer();
      else refused.push(record.recordId);
      continue;
    }
    try {
      if (
        !(await companyListOpens(
          view,
          gateway,
          policy.authorizationQueryId,
          record.recordId,
        ))
      )
        continue;
      offer();
    } catch (error) {
      /* Unavailable or unauthorized companies are never defaults. */
      if (error instanceof SemanticQueryPolicyDeniedError)
        refused.push(record.recordId);
    }
  }
  const explicit = url.searchParams.getAll(parameter);
  const key = workspacePrincipalKey(view);
  const choice = entryCompanyChoice({
    offered: options.map((option) => option.recordId),
    explicit,
    preference: preferences.get(key),
    // A record every company shares opens without one, and asks for it itself.
    fallback:
      opening.toRead && !shared
        ? (options.find(({ recordId }) => recordId === main) ?? options[0])
            ?.recordId
        : undefined,
    // Only workspace entry can default; existing documents and tasks require
    // pinned URLs. A record every company shares may: it is the same record
    // in each company, so the choice decides only whose sections it shows.
    // So may a launcher: it is a destination of its own, opened from
    // navigation like a List, and it acts on no record.
    mayDefault:
      shared ||
      surface.launcher !== undefined ||
      ((surface.surfaceRole === 'list' ||
        surface.archetype === 'calendar' ||
        surface.archetype === 'board' ||
        surface.archetype === 'map') &&
        !url.searchParams.has('record')),
  });
  if (explicit.length) {
    // Explicit context is validated against current active authorized membership.
    if (!choice.invalid) rememberCompany(view, explicit[0]!);
    return {
      options,
      parameter,
      shared,
      selected: choice.selected,
      redirect: null,
      invalid: choice.invalid,
      closed:
        !shared && explicit.length === 1 && refused.includes(explicit[0]!),
    };
  }
  if (choice.selected) url.searchParams.set(parameter, choice.selected);
  return {
    options,
    parameter,
    shared,
    selected: choice.selected,
    redirect: choice.selected ? url.pathname + url.search : null,
    closed: !shared && options.length === 0 && refused.length > 0,
  };
}

/**
 * One authorized page of a declared list, searched on the server. A picker uses
 * this instead of `workspaceList`, so it never pulls a whole master table into
 * every line, and it reports `hasMore` so "not on this page" is never read as
 * "does not exist".
 */
export async function workspaceSearch(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  queryId: string,
  scope: string | null,
  search: string,
  cursor: string | null,
  eligibility?: ReferenceEligibility,
  parentScope?: { readonly relationId: string; readonly recordId: string },
  /** Children whose text also answers the search -- an item's aliases. */
  searchChildren?: readonly ReferenceSearchChild[],
  /** Supplementary figures from a compiled List declaration. */
  figures?: ImmutableJsonValue,
  /** SMALL-CURES-1: what a line names, where the records are lines. */
  relationLabels: readonly LabelJoin[] = [],
  /** PARTNER-CODES-1: of these records alone, a hundred at most. */
  recordIds?: readonly string[],
): Promise<{
  records: readonly SemanticRecordDto[];
  hasMore: boolean;
  nextCursor: string | null;
}> {
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (!definition || definition.queryType !== 'list')
    throw new Error('Declared list unavailable');
  const relatedFilter = eligibility
    ? {
        queryId: eligibility.queryId,
        relationId: eligibility.relationId,
        fieldFilters: eligibility.filters.map((filter) => ({
          fieldId: filter.fieldId,
          value: filter.value,
        })),
      }
    : undefined;
  const result = requireSharedListResult<SemanticRecordDto>(
    await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        includeArchived: false,
        ...(definition.legalEntityScope
          ? { [definition.legalEntityScope.operand.parameterId]: scope }
          : {}),
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor,
          pageSize: Math.min(
            definition.maximumResultCount,
            recordIds?.length ?? 20,
          ),
          search,
          matchMode: 'substring',
          sort: [],
          ...(recordIds ? { recordIds: [...recordIds] } : {}),
          relationLabels: relationLabels.map((label) => ({ ...label })),
          ...(figures ? { figures } : {}),
          ...(relatedFilter ? { relatedFilter } : {}),
          ...(parentScope ? { parentScope } : {}),
          // Echoed or refused by the gateway: a picker never searches
          // without the children it declares (CATALOG-EXTRAS).
          ...(searchChildren?.length
            ? {
                searchChildren: searchChildren.map((child) => ({
                  fieldId: child.fieldId,
                  queryId: child.queryId,
                  relationId: child.relationId,
                })),
              }
            : {}),
        },
      },
    }),
  );
  // An executor that ignored the eligibility filter cannot echo it, so a
  // broader list is refused rather than offered as eligible choices.
  const applied = result.listCoverage.relatedFilter;
  if (
    relatedFilter &&
    (applied?.queryId !== relatedFilter.queryId ||
      applied.relationId !== relatedFilter.relationId ||
      !sameFilters(applied.fieldFilters, relatedFilter.fieldFilters))
  )
    throw new Error('Eligibility filter not applied');
  // Likewise a parent scope the executor did not echo was not applied.
  if (
    parentScope &&
    (result.listCoverage.parentScope?.relationId !== parentScope.relationId ||
      result.listCoverage.parentScope.recordId !== parentScope.recordId)
  )
    throw new Error('Parent scope not applied');
  return {
    records: result.records,
    hasMore: result.listCoverage.hasMore,
    nextCursor: result.listCoverage.nextCursor,
  };
}

/** A child entity whose text field also answers a picker's search. */
export interface ReferenceSearchChild {
  readonly fieldId: string;
  readonly queryId: string;
  readonly relationId: string;
}

/** A picker's declared eligibility: records another entity points at. */
export interface ReferenceEligibility {
  readonly queryId: string;
  readonly relationId: string;
  readonly filters: readonly {
    readonly fieldId: string;
    readonly value: string;
  }[];
}

/**
 * Whether one record is eligible now: at least one active related record of
 * the declared kind points at it. Read through the related entity's own List,
 * restricted to that record as parent, under current authority. A denied or
 * failed read throws, so withheld authority is never read as "eligible".
 */
export async function workspaceEligible(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  eligibility: ReferenceEligibility,
  recordId: string,
): Promise<boolean> {
  const definition = registeredSemanticQueryFromPinnedView(
    view,
    eligibility.queryId,
  );
  if (!definition || definition.queryType !== 'list')
    throw new Error('Declared eligibility list unavailable');
  const parentScope = { relationId: eligibility.relationId, recordId };
  const fieldFilters = eligibility.filters.map((filter) => ({
    fieldId: filter.fieldId,
    value: filter.value,
  }));
  const result = requireSharedListResult<SemanticRecordDto>(
    await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: eligibility.queryId,
      arguments: {
        includeArchived: false,
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor: null,
          pageSize: 1,
          search: '',
          matchMode: 'substring',
          sort: [],
          relationLabels: [],
          parentScope,
          fieldFilters,
        },
      },
    }),
  );
  if (
    result.listCoverage.parentScope?.recordId !== recordId ||
    result.listCoverage.parentScope.relationId !== eligibility.relationId ||
    !sameFilters(result.listCoverage.fieldFilters, fieldFilters)
  )
    throw new Error('Eligibility check not applied');
  return result.records.length > 0;
}

/**
 * Whether one record is tied to a parent through a declared owned relation,
 * read now through the record entity's own List restricted to that parent.
 * The owned children of one parent are few; a set too large to read whole
 * within the bounded pages is refused rather than guessed.
 */
export async function workspaceWithin(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  queryId: string,
  parentScope: { readonly relationId: string; readonly recordId: string },
  recordId: string,
): Promise<boolean> {
  let cursor: string | null = null;
  for (let page = 0; page < 5; page++) {
    const result = await workspaceSearch(
      view,
      gateway,
      queryId,
      null,
      '',
      cursor,
      undefined,
      parentScope,
    );
    if (result.records.some((record) => record.recordId === recordId))
      return true;
    if (!result.hasMore || result.nextCursor === null) return false;
    cursor = result.nextCursor;
  }
  throw new Error('Parent scope too large to verify');
}

const sameFilters = (
  applied:
    readonly { readonly fieldId: string; readonly value: string }[] | undefined,
  requested: readonly { readonly fieldId: string; readonly value: string }[],
) =>
  applied?.length === requested.length &&
  requested.every(
    (filter, index) =>
      applied[index]?.fieldId === filter.fieldId &&
      applied[index]?.value === filter.value,
  );

/**
 * The exact authorized read of one selected record. `null` means the record is
 * genuinely absent; a denied or failed read throws, so a caller can never
 * mistake withheld authority for a missing record.
 */
export async function workspaceGet(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  getQueryId: string,
  scope: string | null,
  recordId: string,
  /** COST-HIDDEN-1: what the read is for, where it starts a line's price. */
  purpose?: Pick<SemanticQueryExecutionContext, 'itemCostStartsPriceOf'>,
  /** The links whose records are stated beside it. */
  relationTargets: readonly string[] = [],
): Promise<SemanticRecordDto | null> {
  const definition = registeredSemanticQueryFromPinnedView(view, getQueryId);
  if (!definition || definition.queryType !== 'get')
    throw new Error('Declared get unavailable');
  const result = await gateway.invoke(
    view,
    {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: getQueryId,
      arguments: {
        recordId,
        includeArchived: false,
        ...(definition.legalEntityScope
          ? { [definition.legalEntityScope.operand.parameterId]: scope }
          : {}),
        ...(relationTargets.length
          ? { relationTargets: [...relationTargets] }
          : {}),
      },
    },
    purpose,
  );
  if (result.outcome === 'not-found') return null;
  if (result.outcome !== 'exact' || result.records.length !== 1)
    throw new Error('Selected record unavailable');
  return result.records[0]!;
}

/**
 * Every record of a declared List under exact restrictions -- an owned
 * parent, a related filter, exact field values -- read now under current
 * authority (SALES-EXTRAS: a customer's price lists and their prices). A
 * restriction the executor did not echo was not applied, so the read is
 * refused rather than a broader set returned; a set too large to read whole
 * within the bounded pages is refused rather than guessed.
 */
export async function workspaceRestricted(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  queryId: string,
  scope: string | null,
  restriction: {
    readonly parentScope?: {
      readonly relationId: string;
      readonly recordId: string;
    };
    readonly relatedFilter?: {
      readonly queryId: string;
      readonly relationId: string;
      readonly fieldFilters: readonly {
        readonly fieldId: string;
        readonly value: string;
      }[];
    };
    readonly fieldFilters?: readonly {
      readonly fieldId: string;
      readonly value: string;
    }[];
  },
): Promise<SemanticRecordDto[]> {
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (!definition || definition.queryType !== 'list')
    throw new Error('Declared list unavailable');
  const records: SemanticRecordDto[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 5; page++) {
    const result: ReturnType<
      typeof requireSharedListResult<SemanticRecordDto>
    > = requireSharedListResult(
      await gateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          includeArchived: false,
          ...(definition.legalEntityScope
            ? { [definition.legalEntityScope.operand.parameterId]: scope }
            : {}),
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor,
            pageSize: definition.maximumResultCount,
            search: '',
            matchMode: 'substring',
            sort: [],
            relationLabels: [],
            ...(restriction.parentScope
              ? { parentScope: restriction.parentScope }
              : {}),
            ...(restriction.relatedFilter
              ? {
                  relatedFilter: {
                    ...restriction.relatedFilter,
                    fieldFilters: [...restriction.relatedFilter.fieldFilters],
                  },
                }
              : {}),
            ...(restriction.fieldFilters?.length
              ? { fieldFilters: [...restriction.fieldFilters] }
              : {}),
          },
        },
      }),
    );
    const coverage = result.listCoverage;
    const related = coverage.relatedFilter;
    if (
      (restriction.parentScope &&
        (coverage.parentScope?.relationId !==
          restriction.parentScope.relationId ||
          coverage.parentScope.recordId !==
            restriction.parentScope.recordId)) ||
      (restriction.relatedFilter &&
        (related?.queryId !== restriction.relatedFilter.queryId ||
          related.relationId !== restriction.relatedFilter.relationId ||
          !sameFilters(
            related.fieldFilters,
            restriction.relatedFilter.fieldFilters,
          ))) ||
      (restriction.fieldFilters?.length &&
        !sameFilters(coverage.fieldFilters, restriction.fieldFilters))
    )
      throw new Error('List restriction not applied');
    records.push(...result.records);
    if (!coverage.hasMore) return records;
    if (!coverage.nextCursor || coverage.nextCursor === cursor)
      throw new Error('Incomplete list');
    cursor = coverage.nextCursor;
  }
  throw new Error('List too large to read whole');
}
