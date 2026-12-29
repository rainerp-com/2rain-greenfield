/**
 * CLOSED-WORDS-1: which records name one record, as far as this person may
 * read them: for an archive that is refused, and for a hand-over that is taken
 * back. Of a type the person may not read nothing is said but that something
 * is there; whether a list is theirs to open is asked here too.
 */
import {
  calledByNumber,
  labelOrName,
} from '../../../packages/canonical-model/src/called-by-number.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../../packages/runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { mayOpenList, mayReadFigures } from './engine-list.js';
import { plainQuery } from './shared-names-page.js';
import {
  workspaceList,
  type resolveWorkspaceEntry,
} from './workspace-entry.js';

/** A compiled page, as the workspace entry takes it. */
type Page = Parameters<typeof resolveWorkspaceEntry>[1];

type Reads = Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>;
const MOST_NAMED = 3;
/** More companies than this are not asked one by one for a sentence. */
const MOST_COMPANIES = 10;

/** The active companies this person works in; null when they cannot be read. */
export async function openCompanies(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  surfaces: readonly Page[],
): Promise<readonly string[] | null> {
  const policy = surfaces.find(
    (surface) => surface.lifecycle === 'active' && surface.workspace?.entry,
  )?.workspace?.entry;
  // Asked first: for whoever may not read the companies nothing is read, and
  // nothing is written down as denied.
  if (
    !policy ||
    (await gateway
      .previewEligibility(view as never, policy.companyQueryId, null)
      .catch(() => 'ineligible')) !== 'eligible'
  )
    return null;
  return workspaceList(view, gateway, policy.companyQueryId, null).then(
    (rows) =>
      rows
        .filter(
          (row) =>
            row.values[policy.companyStateFieldId] === policy.activeStateId,
        )
        .map(({ recordId }) => recordId),
    () => null,
  );
}

/** What a list calls a row: its number where its owner says so, else what its
 * own page is called by, its name or its number. */
function nameOf(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  /** The field its own page is called by, where it declares one. */
  displayField: string | null,
): string | null {
  const catalog = view.projections.query.payload;
  const fields = Object.keys(record.values);
  for (const field of [
    calledByNumber(catalog, record.entityId)?.numberFieldId,
    displayField,
    fields.find((id) => id.endsWith('_name')),
    fields.find((id) => id.endsWith('_number')),
  ]) {
    const value =
      field &&
      (record.displayValues?.[field] ??
        labelOrName(catalog, record, field, record.values[field] ?? null));
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

export interface LinkedRecords {
  readonly names: readonly string[];
  readonly more: boolean;
  /** Some of the first ones have no number and no name yet. */
  readonly unnamed: boolean;
}

/** The first records of a type that name `recordId` by one link, or null when
 * this person may not read them. */
export async function linkedRecords(
  view: RequestRuntimeView,
  reads: Reads,
  link: {
    readonly entityId: string;
    readonly relationId: string;
    /** A line that belongs to the record, not a record of its own. */
    readonly line: boolean;
    readonly recordId: string;
    readonly in?: { readonly fieldId: string; readonly value: string };
  },
  companies: readonly string[],
  displayFieldOf: (entityId: string) => string | null,
): Promise<LinkedRecords | null> {
  const queryId = `${link.entityId.replace(':entity.', ':query.')}_list`;
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (!definition || definition.queryType !== 'list') return null;
  const scope = definition.legalEntityScope;
  const names: string[] = [];
  let read = false;
  let more = false;
  let unnamed = false;
  for (const company of scope ? companies.slice(0, MOST_COMPANIES) : [null]) {
    if (names.length >= MOST_NAMED) break;
    try {
      // Asked first: a read that is refused is written down as an attempt, and
      // this person tried nothing.
      if (
        (await reads.previewEligibility(view as never, queryId, company)) !==
        'eligible'
      )
        continue;
      const { records, listCoverage } = requireSharedListResult(
        await reads.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            includeArchived: false,
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor: null,
              matchMode: 'substring',
              pageSize: MOST_NAMED,
              search: '',
              sort: [],
              relationLabels: [],
              [link.line ? 'parentScope' : 'referenceScope']: {
                recordId: link.recordId,
                relationId: link.relationId,
              },
              ...(link.in && { fieldFilters: [{ ...link.in }] }),
            },
          },
        }),
      );
      read = true;
      for (const record of records) {
        const name = nameOf(view, record, displayFieldOf(link.entityId));
        if (!name) unnamed = true;
        else if (names.length < MOST_NAMED) names.push(name);
        else more = true;
      }
      more ||= listCoverage.hasMore;
    } catch {
      // Not this person's to read in that company, or not now: nothing is said.
    }
  }
  return read ? { names, more, unnamed } : null;
}

/** The menu's lists that this person may not open in any of their companies.
 * One that cannot be told stays in the menu. */
export async function closedLists(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  surfaces: readonly Page[],
  named: ReadonlySet<string>,
): Promise<ReadonlySet<string>> {
  const closed = new Set<string>();
  let companies: readonly string[] | null | undefined;
  for (const surface of surfaces) {
    if (
      !named.has(surface.surfaceId) ||
      surface.lifecycle !== 'active' ||
      surface.surfaceRole !== 'list' ||
      // These pages have doors of their own.
      surface.launcher !== undefined ||
      surface.report ||
      surface.openItemAccount ||
      surface.recordImport
    )
      continue;
    const queryId = surface.dataSourceQueryId;
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (!definition) continue;
    try {
      const opens = async (company: string | null) =>
        mayOpenList(view, gateway, surface, company);
      if (definition.legalEntityScope) {
        // Once for all lists, also when the answer is that nobody can say.
        if (companies === undefined)
          companies = await openCompanies(view, gateway, surfaces);
        if (!companies?.length || companies.length > MOST_COMPANIES) continue;
        let open = false;
        for (const company of companies) open ||= await opens(company);
        if (!open) closed.add(surface.surfaceId);
      } else if (!(await opens(null))) {
        // Whoever sees the names, or the record by a tick, has a page there:
        // it asks by the type's plain list, and so does the menu.
        const plain = plainQuery(view, definition)?.queryId ?? queryId;
        if (
          (await gateway.previewNamesOnly(view, plain)) === null &&
          // The record by a tick has no page where it is figures that are shut.
          ((await gateway.previewSharedRecord(view, plain)) === null ||
            !(await mayReadFigures(view, gateway, surface, null)))
        )
          closed.add(surface.surfaceId);
      }
    } catch {
      // It cannot be told now: the menu keeps it, and its page answers.
    }
  }
  return closed;
}
