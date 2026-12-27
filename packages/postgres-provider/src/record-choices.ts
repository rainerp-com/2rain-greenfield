/**
 * BUTTON-ACTS-2: what an ask of the type "record" offers, for any act of any
 * engine: the live records of a type that match what was typed, by name, as this
 * person's own List reads them. A field that is kept from the person is left
 * out, and a type whose list they may not read offers nothing.
 */
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type RegisteredQueryDefinition,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { recordLabelFields } from './record-labels.js';
import type { StepChoice } from './step-engines.js';

/** More are found by typing more of the name. */
export const MOST_CHOICES = 20;
export const MORE_CHOICES = 'There are more. Search to find another one.';

/** The plain List of a type: every record of it, no report and no worklist. */
function plainList(view: RequestRuntimeView, entityId: string) {
  const { queries = [] } = view.projections.query.payload as {
    readonly queries?: readonly { readonly queryId: string }[];
  };
  const { surfaces = [] } = view.projections.surface.payload as {
    readonly surfaces?: readonly {
      readonly dataSourceQueryId?: string;
      readonly lifecycle?: string;
      readonly surfaceRole?: string;
    }[];
  };
  const own = new Set(
    surfaces.flatMap(({ surfaceRole, lifecycle, dataSourceQueryId }) =>
      surfaceRole === 'list' && lifecycle !== 'retired' && dataSourceQueryId
        ? [dataSourceQueryId]
        : [],
    ),
  );
  const { title, code } = recordLabelFields(view, entityId);
  const found = queries
    .flatMap(({ queryId }): RegisteredQueryDefinition[] => {
      const query = registeredSemanticQueryFromPinnedView(view, queryId);
      return query?.queryType === 'list' &&
        query.lifecycle === 'active' &&
        query.sourceEntityId === entityId &&
        !query.readModel
        ? [query]
        : [];
    })
    .sort(
      (a, b) =>
        Number(own.has(b.queryId)) - Number(own.has(a.queryId)) ||
        a.queryId.localeCompare(b.queryId),
    );
  for (const query of found) {
    const nameField = [title, code].find((field) =>
      query.selections.some(({ fieldId }) => fieldId === field),
    );
    if (nameField) return { query, nameField };
  }
  return null;
}

export async function recordChoices(
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  ask: {
    readonly entityId: string;
    readonly company: string | null;
    readonly search: string;
    /** Never offered: the record itself, or the one named now. */
    readonly without: readonly (string | null | undefined)[];
  },
): Promise<{
  readonly choices: readonly StepChoice[];
  readonly more: boolean;
}> {
  const none = { choices: [], more: false };
  const list = plainList(view, ask.entityId);
  if (!list) return none;
  const { query, nameField } = list;
  const scope = query.legalEntityScope;
  if (scope && !ask.company) return none;
  const read = await gateway
    .invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        includeArchived: false,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? ask.company : [ask.company],
        }),
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor: null,
          pageSize: Math.min(MOST_CHOICES, query.maximumResultCount),
          search: ask.search.trim().slice(0, 64),
          matchMode: 'substring',
          sort: [{ fieldId: nameField, direction: 'ascending' }],
          relationLabels: [],
        },
      },
    } as never)
    .catch((error: unknown) => {
      if (error instanceof SemanticQueryPolicyDeniedError) return null;
      throw error;
    });
  if (!read) return none;
  const { records } = requireSharedListResult(read);
  return {
    more: records.length >= MOST_CHOICES,
    choices: records
      .filter(
        ({ archived, recordId }) =>
          !archived && !ask.without.includes(recordId),
      )
      .map((record) => {
        const shown = (field: string) => {
          const value = record.displayValues?.[field] ?? record.values[field];
          return typeof value === 'string' &&
            value.trim() &&
            !record.withheldFieldIds?.includes(field)
            ? value.trim()
            : null;
        };
        const detail = query.selections
          .map(({ fieldId }) => fieldId)
          .filter(
            (field) =>
              field !== nameField && /_(?:number|code|sku|name)$/u.test(field),
          )
          .flatMap((field) => shown(field) ?? [])
          .join(' · ')
          .slice(0, 120);
        return {
          id: record.recordId,
          label: shown(nameField) ?? 'Name not shown',
          ...(detail && { detail }),
        };
      }),
  };
}
