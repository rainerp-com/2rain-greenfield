/**
 * The reading half of `find-source.ts`. It searches nothing itself: each type's
 * own list is asked, through the gateway and as this person, so a type, a
 * record, a field or a company that is kept from them is not searched, not
 * counted and not told apart from one that is not there. Only where no list
 * finds the words is each asked once more, for words with one slip.
 */
import {
  FIND,
  FIND_LIMIT,
  FIND_OF_TYPE,
  FIND_PROVIDER,
  FITS,
  type FindType,
} from '../../canonical-model/src/find-source.js';
import type { SurfaceList } from '../../canonical-model/src/index.js';
import { pinnedPartnerCodes } from '../../canonical-model/src/partner-codes.js';
import { pinnedRecordCodes } from '../../canonical-model/src/record-codes.js';
import {
  normalizeSearchText,
  parseSearchText,
} from '../../canonical-model/src/search-key.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
  type SharedListMatchMode,
} from '../../runtime/src/list-behavior/index.js';
import { recordsNamed } from '../../runtime/src/named-records.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import {
  otherNamesOfView,
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { NAME_KEPT } from './engine-read-common.js';
import {
  registerEngineSourceReader,
  type EnginePrepareAsk,
  type EngineRelation,
} from './engine-source-reads.js';
import { recordCodesOn } from './record-codes.js';
import { searchKeyServesText } from './search-key-predicate.js';
import { findPlaces, type FoundAt, type RecordsSeen } from './search-places.js';

/** What stays of a read's time for its page, after the search: what was found is
 * shown also when a type takes all the search may take. */
const SHOWN_MS = 1_000;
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
  readonly partId: string;
  readonly entityId: string;
  readonly queryId: string;
  readonly scope: {
    readonly parameterId: string;
    readonly one: boolean;
  } | null;
  readonly most: number;
  readonly type: FindType;
  /** What its records are called by is kept from the person: it is searched by
   * the rest, in no order of that value, and the name is said to be kept. */
  readonly unnamed: boolean;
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
  // OTHER-NAMES-1: a name, or a word that means the same, is no answer itself:
  // what is called so is.
  const names = new Set(otherNamesOfView(view).map((one) => one.entityId));
  const lists = (source?.parts ?? []).flatMap(({ partId, rests }) => {
    const type = types[partId];
    const query = registeredQueryFromPinnedView(view, rests.queryIds[0]!);
    return partIds.includes(partId) &&
      type &&
      !names.has(type.entityId) &&
      query?.sourceEntityId === type.entityId
      ? [
          {
            partId,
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
      const withheld = await queryGateway.previewWithheldFields(
        view as never,
        one.queryId,
        one.scope ? [company] : [],
      );
      return {
        ...one,
        unnamed: withheld.has(one.type.title),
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

/** The record itself, one value of it, the beginning of one, or within one. */
type Fit = 1 | 2 | 3 | 4;
const SAID = [FITS.exact, FITS.field, FITS.begins, FITS.holds] as const;

/** What of a record the words are in, the best first. */
function fitOf(
  asked: Asked,
  record: SemanticRecordDto,
  text: string,
  /** OTHER-NAMES-1: other words for it that the list looked for as well. */
  also: readonly string[] = [],
): { readonly fit: Fit; readonly where: string | null } {
  const { type } = asked;
  const { compact, tokens } = parseSearchText(text);
  let best: { fit: Fit; where: string | null } = { fit: 4, where: null };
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
        ? type.keys.includes(id)
          ? 1
          : 2
        : own && here.startsWith(compact)
          ? 3
          : here.includes(compact) ||
              (tokens.length > 1 && tokens.every((one) => here.includes(one)))
            ? 4
            : 0;
    if (fit && (fit < best.fit || best.where === null))
      best = { fit, where: `${label}: ${value.slice(0, 200)}` };
  }
  if (best.where === null)
    for (const other of also) {
      const { where } = fitOf(asked, record, other);
      // It is not what was typed, so it never fits better than having it in it.
      if (where)
        return { fit: 4, where: `${where} (“${other}” means the same)` };
    }
  return best;
}

async function ask(
  { view, company, queryGateway }: EnginePrepareAsk,
  asked: Asked,
  search: string,
  matchMode: SharedListMatchMode,
  /** These records alone, whatever they are called. */
  recordIds?: readonly string[],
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
            sort: asked.unnamed
              ? []
              : [{ fieldId: asked.type.title, direction: 'ascending' }],
            relationLabels: asked.links,
            ...(asked.others.length && { searchChildren: asked.others }),
            ...(recordIds && { recordIds }),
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

/** What is asked besides, where one look does not hold all. */
const BETTER = {
  substring: ['exactly', 'begins'],
  begins: ['exactly'],
  nearly: [],
} as const;

async function find(
  at: EnginePrepareAsk,
  lists: readonly Asked[],
  text: string,
  matchMode: 'substring' | 'begins' | 'nearly',
): Promise<EngineRelation> {
  const rows: Rows[number][] = [];
  const cut = new Set<string>();
  const unread: string[] = [];
  const one = async (asked: Asked) => {
    const found = await ask(at, asked, text, matchMode);
    if (!found) return;
    const records = new Map(
      found.records.map((record) => [record.recordId, record]),
    );
    if (found.listCoverage.hasMore) {
      cut.add(asked.entityId);
      // Too many for one look: what is exactly the words, and what begins with
      // them, are asked for by themselves, so that the best are always among
      // those that are told.
      try {
        for (const better of BETTER[matchMode])
          for (const record of (await ask(at, asked, text, better))?.records ??
            [])
            records.set(record.recordId, record);
      } catch {
        // What the first look found is told all the same.
        unread.push(asked.partId);
      }
    }
    const { title } = asked.type;
    for (const record of records.values()) {
      const { fit, where } = fitOf(
        asked,
        record,
        text,
        found.listCoverage.searchedAlso,
      );
      const name = record.displayValues?.[title] ?? record.values[title];
      rows.push({
        rowId: `${asked.entityId} ${record.recordId}`,
        values: {
          [FIND.record]: `${asked.entityId} ${record.recordId}`,
          [FIND.title]: asked.unnamed
            ? NAME_KEPT
            : typeof name === 'string' && name
              ? name
              : null,
          [FIND.type]: asked.entityId,
          [FIND.where]: where,
          [FIND.fit]: matchMode === 'nearly' ? FITS.nearly : SAID[fit - 1]!,
        },
      });
    }
  };
  // A type that is slow, or that cannot be read, takes nothing from the others:
  // what they find is told, and that this one is missing is said.
  const waiting = [...lists];
  const left = () => Math.max(1, at.remaining() - SHOWN_MS);
  const next = async () => {
    for (let asked = waiting.shift(); asked; asked = waiting.shift())
      if (left() <= 1) unread.push(asked.partId);
      else
        try {
          await one(asked);
        } catch {
          unread.push(asked.partId);
        }
  };
  await requestDeadline.run(left, () =>
    Promise.all(Array.from({ length: AT_ONCE }, next)),
  );
  if (rows.length > FIND_LIMIT) {
    rows.sort((a, b) => (a.values[FIND.fit]! < b.values[FIND.fit]! ? -1 : 1));
    rows.length = FIND_LIMIT;
    cut.add('all');
  }
  return {
    kind: 'rows',
    rows,
    ...(cut.size && { more: true as const }),
    ...(unread.length && { unread }),
    ...(!cut.size &&
      !unread.length &&
      rows.length === 1 &&
      rows[0]!.values[FIND.fit] === FITS.exact && { sure: true as const }),
  };
}

/**
 * SCAN-1: the records whose code this text is, by the one lookup every scan has
 * (`recordsNamed`), which reads each as this person. The code is the record's
 * own, so it stands first, as exactly it. Their own numbers the lists find.
 */
async function coded(
  { view, company, queryGateway, pool }: EnginePrepareAsk,
  lists: readonly Asked[],
  text: string,
): Promise<{ readonly rows: Rows; readonly unread: readonly string[] }> {
  const { payload } = view.projections.surface;
  const types = new Set([
    ...pinnedRecordCodes(payload).map(({ entityId }) => entityId),
    // PARTNER-CODES-1: and what a partner has codes for.
    ...pinnedPartnerCodes(payload).map(({ thing }) => thing.entityId),
  ]);
  const those = lists.filter(({ entityId }) => types.has(entityId));
  const codes = recordCodesOn(pool) ?? undefined;
  if (!those.length) return { rows: [], unread: [] };
  try {
    const { records } = await recordsNamed(
      { view, company, queries: queryGateway, codes, only: 'codes' },
      text,
    );
    return {
      rows: records.flatMap((one) => {
        const asked = those.find(({ entityId }) => entityId === one.entityId);
        const record = `${one.entityId} ${one.recordId}`;
        return asked && !one.archived
          ? [
              {
                rowId: record,
                values: {
                  [FIND.record]: record,
                  [FIND.title]: asked.unnamed ? NAME_KEPT : one.label,
                  [FIND.type]: one.entityId,
                  [FIND.where]: one.said
                    ? `Code: ${one.said}`
                    : one.trackingNumber
                      ? `Code of ${one.trackingNumber}: ${text}`
                      : `Code: ${text}`,
                  [FIND.fit]: FITS.exact,
                },
              },
            ]
          : [];
      }),
      unread: [],
    };
  } catch {
    // What the lists find is told all the same, and that this is missing.
    return { rows: [], unread: those.map(({ partId }) => partId) };
  }
}

/** Both answers as one: a record that both have stands once, with its code. */
function together(
  codes: Awaited<ReturnType<typeof coded>>,
  found: EngineRelation,
): EngineRelation {
  if (found.kind !== 'rows' || !(codes.rows.length + codes.unread.length))
    return found;
  const { sure: _sure, ...rest } = found;
  void _sure;
  const own = new Set(codes.rows.map(({ rowId }) => rowId));
  const rows = [
    // One record, also where two of its units have codes that read alike.
    ...codes.rows.filter(
      ({ rowId }, at) =>
        codes.rows.findIndex((one) => one.rowId === rowId) === at,
    ),
    ...found.rows.filter(({ rowId }) => !own.has(rowId)),
  ].slice(0, FIND_LIMIT);
  const unread = [...new Set([...codes.unread, ...(found.unread ?? [])])];
  return {
    ...rest,
    rows,
    ...(unread.length && { unread }),
    ...(!found.more &&
      !unread.length &&
      rows.length === 1 &&
      rows[0]!.values[FIND.fit] === FITS.exact && { sure: true as const }),
  };
}

/**
 * OTHER-NAMES-1: what the places of a search found (`search-places.ts`), each
 * record read through the list of its type as this person: one that the list
 * does not give is not told, not counted and not hinted at.
 */
async function placed(
  at: EnginePrepareAsk,
  lists: readonly Asked[],
  text: string,
): Promise<{
  readonly rows: Rows;
  readonly unread: readonly string[];
  readonly more: boolean;
  /** FILE-SEARCH-3: what a place did not look into. */
  readonly said: readonly string[];
}> {
  const rows: Rows[number][] = [];
  const said: string[] = [];
  const unread = new Set<string>();
  let more = false;
  const entityIds = lists.map(({ entityId }) => entityId);
  const every = findPlaces();
  if (!every.length || !lists.length) return { rows, unread: [], more, said };
  const seen: RecordsSeen = async (entityId, recordIds) => {
    const asked = lists.find((one) => one.entityId === entityId);
    const given = new Set<string>();
    if (asked)
      for (let from = 0; from < recordIds.length; from += asked.most)
        for (const { recordId } of (
          await ask(
            at,
            asked,
            '',
            'substring',
            recordIds.slice(from, from + asked.most),
          )
        )?.records ?? [])
          given.add(recordId);
    return given;
  };
  const shown = async (asked: Asked, found: readonly FoundAt[]) => {
    // The best of what a place says of one record, once.
    const best = new Map<string, FoundAt>();
    for (const one of found) {
      const known = best.get(one.recordId);
      if (!known || one.fit < known.fit) best.set(one.recordId, one);
    }
    const ids = [...best.keys()];
    for (let from = 0; from < ids.length; from += asked.most) {
      const read = await ask(
        at,
        asked,
        '',
        'substring',
        ids.slice(from, from + asked.most),
      );
      for (const { recordId, values, displayValues } of read?.records ?? []) {
        const one = best.get(recordId);
        if (!one) continue;
        const { title } = asked.type;
        const name = displayValues?.[title] ?? values[title];
        const record = `${asked.entityId} ${recordId}`;
        rows.push({
          rowId: record,
          values: {
            [FIND.record]: record,
            [FIND.title]: asked.unnamed
              ? NAME_KEPT
              : typeof name === 'string' && name
                ? name
                : null,
            [FIND.type]: asked.entityId,
            [FIND.where]: one.where.slice(0, 300),
            [FIND.fit]: one.fit,
          },
        });
      }
    }
  };
  await requestDeadline.run(
    () => Math.max(1, at.remaining() - SHOWN_MS),
    async () => {
      for (const place of every)
        try {
          const answer = await place.find(at, entityIds, text, seen);
          said.push(...(answer.said ?? []));
          if (answer.more?.some((type) => entityIds.includes(type)))
            more = true;
          for (const asked of lists) {
            const found = answer.found.filter(
              ({ entityId }) => entityId === asked.entityId,
            );
            if (!found.length) continue;
            try {
              await shown(asked, found);
            } catch {
              unread.add(asked.partId);
            }
          }
        } catch {
          for (const { partId } of lists) unread.add(partId);
        }
    },
  );
  return { rows, unread: [...unread], more, said };
}

/** What the places found beside what the lists did: a record stands once, by
 * what of it fits best. */
function beside(
  places: Awaited<ReturnType<typeof placed>>,
  found: EngineRelation,
): EngineRelation {
  if (
    found.kind !== 'rows' ||
    !(places.rows.length || places.unread.length || places.more)
  )
    return found;
  const { sure: _sure, more: _more, ...rest } = found;
  void _sure;
  void _more;
  const best = new Map<string, Rows[number]>();
  for (const row of [...found.rows, ...places.rows]) {
    const known = best.get(row.rowId);
    if (
      !known ||
      row.values[FIND.fit]! < known.values[FIND.fit]! ||
      // As good, and it says in what.
      (known.values[FIND.where] === null &&
        row.values[FIND.fit] === known.values[FIND.fit])
    )
      best.set(row.rowId, row);
  }
  const all = [...best.values()].sort((a, b) =>
    a.values[FIND.fit]! < b.values[FIND.fit]!
      ? -1
      : a.values[FIND.fit]! > b.values[FIND.fit]!
        ? 1
        : 0,
  );
  const more = found.more || places.more || all.length > FIND_LIMIT;
  const rows = all.slice(0, FIND_LIMIT);
  const unread = [...new Set([...(found.unread ?? []), ...places.unread])];
  return {
    ...rest,
    rows,
    ...(more && { more: true as const }),
    ...(unread.length && { unread }),
    ...(!more &&
      !unread.length &&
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
    const codes = await coded(at, lists, text);
    // One or two letters are in nearly every text: only what begins with them.
    const short = !searchKeyServesText(text);
    const places = await placed(at, lists, text);
    const found = beside(
      places,
      await find(at, lists, text, short ? 'begins' : 'substring'),
    );
    // Not where a type could not be read: the right word may stand there.
    const all = together(
      codes,
      !short &&
        !codes.rows.length &&
        found.kind === 'rows' &&
        found.rows.length === 0 &&
        !found.unread
        ? await find(at, lists, text, 'nearly')
        : found,
    );
    return all.kind === 'rows' && places.said.length
      ? { ...all, said: places.said }
      : all;
  },
});
