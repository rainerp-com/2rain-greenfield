/**
 * The reading half of `find-source.ts`. It searches nothing itself: each type's
 * own list is asked, through the gateway and as this person, so a type, a
 * record, a field or a company that is kept from them is not searched, not
 * counted and not told apart from one that is not there. Only where no list
 * finds the words is each asked once more, for words with one slip.
 */
import {
  FIND,
  FIND_OF_TYPE,
  FIND_PROVIDER,
  FITS,
  type FindType,
} from '../../canonical-model/src/find-source.js';
import type { SurfaceList } from '../../canonical-model/src/index.js';
import {
  normalizeSearchText,
  parseSearchText,
} from '../../canonical-model/src/search-key.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
  type SharedListMatchMode,
} from '../../runtime/src/list-behavior/index.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  registerEngineSourceReader,
  type EnginePrepareAsk,
  type EngineRelation,
} from './engine-source-reads.js';
import { searchKeyServesText } from './search-key-predicate.js';

/** Lists asked at a time, for one search. */
const AT_ONCE = 4;
/** The longest text a list searches. */
const LONGEST = 240;

interface ListPage {
  readonly dataSourceQueryId: string;
  readonly surfaceRole: string;
  readonly lifecycle?: string;
  readonly list?: SurfaceList;
}
interface Asked {
  readonly entityId: string;
  readonly queryId: string;
  readonly scope: {
    readonly parameterId: string;
    readonly one: boolean;
  } | null;
  readonly most: number;
  readonly type: FindType;
  /** What it also finds a record by, as its page does: the names it links to,
   * and its other names. One that is kept from the person is not among them. */
  readonly links: readonly {
    readonly fieldId: string;
    readonly queryId: string;
    readonly relationId: string;
  }[];
  readonly others: Asked['links'];
}

type Rows = Extract<EngineRelation, { kind: 'rows' }>['rows'];

/** The list each type is searched by, for the types this person may open. */
async function listsToAsk({
  view,
  partIds,
  company,
  queryGateway,
}: EnginePrepareAsk): Promise<readonly Asked[]> {
  const known = new Map<string, Promise<boolean>>();
  const may = (queryId: string, fieldId: string, read: 'label' | 'query') => {
    const question = `${read} ${queryId} ${fieldId}`;
    const asked =
      known.get(question) ??
      queryGateway
        .previewEligibility(
          view as never,
          queryId,
          registeredQueryFromPinnedView(view, queryId)?.legalEntityScope
            ? company
            : null,
          read,
          [fieldId],
        )
        .then((answer) => answer === 'eligible');
    known.set(question, asked);
    return asked;
  };
  const source = (view.engines?.sources ?? []).find(
    ({ provider }) => provider === FIND_PROVIDER,
  );
  const types = (source?.detail?.types ?? {}) as Record<string, FindType>;
  const pages = (
    view.projections.surface.payload as unknown as {
      readonly surfaces: readonly ListPage[];
    }
  ).surfaces;
  const lists = (source?.parts ?? []).flatMap(({ partId, rests }) => {
    const type = types[partId];
    const query = registeredQueryFromPinnedView(view, rests.queryIds[0]!);
    return partIds.includes(partId) &&
      type &&
      query?.sourceEntityId === type.entityId
      ? [
          {
            entityId: type.entityId,
            queryId: query.queryId,
            scope: query.legalEntityScope
              ? {
                  parameterId: query.legalEntityScope.operand.parameterId,
                  one: query.legalEntityScope.cardinality === 'exactlyOne',
                }
              : null,
            most: Math.min(FIND_OF_TYPE, query.maximumResultCount),
            type,
            /** How its own page is arranged, where it is. */
            list: pages.find(
              (page) =>
                page.dataSourceQueryId === query.queryId &&
                page.surfaceRole === 'list' &&
                page.lifecycle !== 'retired' &&
                page.list &&
                !page.list.source,
            )?.list,
          },
        ]
      : [];
  });
  return Promise.all(
    lists.map(async ({ list, ...one }): Promise<Asked> => {
      const allowed = async (
        links: Asked['links'],
        read: 'label' | 'query',
      ): Promise<Asked['links']> => {
        const answers = await Promise.all(
          links.map(({ queryId, fieldId }) => may(queryId, fieldId, read)),
        );
        return links.filter((_, index) => answers[index]);
      };
      return {
        ...one,
        links: await allowed(
          (list?.columns ?? []).flatMap(({ relation, reference, field }) =>
            relation && reference
              ? [
                  {
                    fieldId: reference.labelField.targetId,
                    queryId: reference.query.targetId,
                    relationId: field,
                  },
                ]
              : [],
          ),
          'label',
        ),
        others: await allowed(
          (list?.searchChildren ?? []).map((child) => ({
            fieldId: child.field,
            queryId: child.query.targetId,
            relationId: child.relation,
          })),
          'query',
        ),
      };
    }),
  );
}

/** What of a record the words are in, the best first. */
function fitOf(
  { type }: Asked,
  record: SemanticRecordDto,
  text: string,
): { readonly fit: 1 | 2 | 3; readonly where: string | null } {
  const { compact, tokens } = parseSearchText(text);
  let best: { fit: 1 | 2 | 3; where: string | null } = { fit: 3, where: null };
  const said: [string, unknown, boolean][] = [
    ...Object.entries({ ...record.values, ...record.displayValues }).map(
      ([id, value]): [string, unknown, boolean] => [id, value, true],
    ),
    // The name of a record it links to is not its own, however well it fits.
    ...Object.entries(record.relationLabels ?? {}).map(
      ([id, { label }]): [string, unknown, boolean] => [id, label, false],
    ),
  ];
  for (const [id, value, itself] of said) {
    const label = type.labels[id];
    if (typeof value !== 'string' || label === undefined) continue;
    // A line that says it is not the thing that is called so.
    const own = itself && !type.ofAnother;
    const here = normalizeSearchText(value);
    const fit =
      own && here === compact
        ? 1
        : own && here.startsWith(compact)
          ? 2
          : here.includes(compact) ||
              (tokens.length > 1 && tokens.every((one) => here.includes(one)))
            ? 3
            : 0;
    if (fit && (fit < best.fit || best.where === null))
      best = { fit, where: `${label}: ${value.slice(0, 200)}` };
  }
  return best;
}

async function ask(
  { view, company, queryGateway }: EnginePrepareAsk,
  asked: Asked,
  search: string,
  matchMode: SharedListMatchMode,
) {
  try {
    return requireSharedListResult(
      await queryGateway.invoke(view as never, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: asked.queryId,
        arguments: {
          includeArchived: false,
          ...(asked.scope && {
            [asked.scope.parameterId]: asked.scope.one ? company : [company],
          }),
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            pageSize: asked.most,
            search,
            matchMode,
            // An exact name stands before the longer ones that begin with it.
            sort: [{ fieldId: asked.type.title, direction: 'ascending' }],
            relationLabels: asked.links,
            ...(asked.others.length && { searchChildren: asked.others }),
          },
        },
      }),
    );
  } catch (error) {
    // The right ended since it was asked: the same as never having had it.
    if (error instanceof SemanticQueryPolicyDeniedError) return null;
    throw error;
  }
}

async function find(
  at: EnginePrepareAsk,
  lists: readonly Asked[],
  text: string,
  matchMode: 'substring' | 'begins' | 'nearly',
): Promise<EngineRelation> {
  const rows: Rows[number][] = [];
  const cut = new Set<string>();
  const one = async (asked: Asked) => {
    const found = await ask(at, asked, text, matchMode);
    if (!found) return;
    const records = new Map(
      found.records.map((record) => [record.recordId, record]),
    );
    if (found.listCoverage.hasMore) {
      cut.add(asked.entityId);
      // Too many for one look: what begins with the words is asked for by
      // itself, so that the best are among those that are told.
      for (const record of matchMode === 'substring'
        ? ((await ask(at, asked, text, 'begins'))?.records ?? [])
        : [])
        records.set(record.recordId, record);
    }
    const { title } = asked.type;
    for (const record of records.values()) {
      const { fit, where } = fitOf(asked, record, text);
      const name = record.displayValues?.[title] ?? record.values[title];
      rows.push({
        rowId: `${asked.entityId} ${record.recordId}`,
        values: {
          [FIND.record]: `${asked.entityId} ${record.recordId}`,
          [FIND.title]: typeof name === 'string' && name ? name : null,
          [FIND.type]: asked.entityId,
          [FIND.where]: where,
          [FIND.fit]:
            matchMode === 'nearly'
              ? FITS.nearly
              : [FITS.exact, FITS.begins, FITS.holds][fit - 1]!,
        },
      });
    }
  };
  for (let from = 0; from < lists.length; from += AT_ONCE) {
    if (at.remaining() <= 1) return { kind: 'tooMany' };
    await Promise.all(lists.slice(from, from + AT_ONCE).map(one));
  }
  return {
    kind: 'rows',
    rows,
    ...(cut.size && { more: true as const }),
    ...(!cut.size &&
      rows.length === 1 &&
      rows[0]!.values[FIND.fit] === FITS.exact && { sure: true as const }),
  };
}

registerEngineSourceReader({
  provider: FIND_PROVIDER,
  prepare: async (at) => {
    const text = (at.text ?? '').trim().slice(0, LONGEST);
    if (parseSearchText(text).compact === '') return { kind: 'rows', rows: [] };
    const lists = await listsToAsk(at);
    // One or two letters are in nearly every text: only what begins with them.
    const short = !searchKeyServesText(text);
    const found = await find(at, lists, text, short ? 'begins' : 'substring');
    return !short && found.kind === 'rows' && found.rows.length === 0
      ? find(at, lists, text, 'nearly')
      : found;
  },
});
