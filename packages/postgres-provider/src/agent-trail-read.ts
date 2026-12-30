/**
 * BOOKS-PROOF-1: the reading half of `ai-trail-source.ts`. A row stands only
 * where whoever looks may open its record today; a value is told only to who may
 * read all it was worked out from today, judged by the gate every figure passes
 * (`seesSource`) and field by field for a record. What cannot be judged any more
 * is not told. What is now is the same question asked again, for the rows of a
 * page or of one record.
 */
import {
  TRAIL as T,
  TRAIL_ACTS_SOURCE,
  TRAIL_MINE_PART,
  trailPartOf,
  AI_TRAIL_PROVIDER,
} from '../../canonical-model/src/ai-trail-source.js';
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import {
  sourceExact,
  sourceExactText,
} from '../../canonical-model/src/source-report-read.js';
import { pinnedCatalog } from '../../operations-agent/src/catalog.js';
import { reportAgain } from '../../operations-agent/src/report-read.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { AgentTrail, type TrailPart, type TrailRow } from './agent-trail.js';
import { actOf, backWords, typeOfAct } from './agent-trail-words.js';
import {
  registerEngineSourceReader,
  type EnginePrepareAsk,
  type EngineRelation,
  type EngineRow,
  type EngineShownAt,
} from './engine-source-reads.js';
import { fieldLabel, optionLabel } from './page-labels.js';
import { typeLabel } from './pick-list-read.js';
import { readRecordLabels } from './record-labels.js';
import { seenFields, seesList, seesRead } from './seen-by-person.js';

type Bag = Readonly<Record<string, ImmutableJsonValue>>;
const isBag = (value: unknown): value is Bag =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const listOf = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value : [];
const local = (id: string) =>
  id.slice(id.indexOf(':') + 1).replace(/^[a-z_]+\./u, '');
const NOT_SHOWN = 'Not shown to you';
const ERASED = 'Emptied: the words of that chat were erased';
const GONE = 'Cannot be asked again';
const ASKS_OTHERWISE = 'The report was changed since';
const ONE_ROW = 'One row';
const MOST = 2_000;
const TEN_YEARS = 3_660 * 86_400_000;

const nameOf = ({ mine, name }: TrailRow) =>
  mine ? 'You' : (name ?? 'Somebody without a name here');
const underWords = ({ kind, under, mine }: TrailRow): string | null => {
  if (kind === 'answer') return null;
  switch (under.how) {
    case 'yes':
      return mine ? 'Your yes' : 'The yes of that person';
    case 'undo':
      return mine ? 'Your Undo' : 'The Undo of that person';
    case 'alone':
      return 'By itself: no limit asked first';
    case 'job':
      return 'Part of a change to many records';
    default:
      return 'Its proof was not written down';
  }
};
const limitWords = ({ under }: TrailRow): string | null =>
  under.limits?.length
    ? under.limits
        .map((one) =>
          isBag(one)
            ? `${String(one.how)}, ${String(one.when).toLowerCase()}${one.above === undefined ? '' : `, above ${String(one.above)}`}`
            : '',
        )
        .join('; ')
    : null;

/** The rows this person may have, each on a record they may open today. */
async function rowsFor(
  ask: EnginePrepareAsk,
): Promise<readonly TrailRow[] | null> {
  const { view, company, only, partIds, period } = ask;
  const open = new Set(partIds);
  const types = [...new Set(ask.view.projections ? typesOf(view) : [])].filter(
    (typeId) => open.has(trailPartOf(typeId)),
  );
  const [asked] = only?.by?.values ?? [];
  const [typeId, recordId] = asked?.split(' ') ?? [];
  if (typeId !== undefined && !types.includes(typeId)) return [];
  const found = await new AgentTrail(ask.pool).rows(view, company, {
    types: typeId === undefined ? types : [typeId],
    since: period
      ? `${period.from}T00:00:00Z`
      : new Date(Date.now() - TEN_YEARS).toISOString(),
    ...(recordId !== undefined && { recordId }),
    most: MOST + 1,
  });
  if (found.length > MOST) return null;
  const told = found.flatMap((row): readonly TrailRow[] => {
    if (row.kind === 'answer') return open.has(TRAIL_MINE_PART) ? [row] : [];
    // One that the guard made names no type: its step does.
    const of = row.recordTypeId ?? typeOfAct(view, row.operationId!);
    // About no record at all: its own person's, as their answers are.
    if (of === null && row.recordId === null)
      return row.mine && open.has(TRAIL_MINE_PART) ? [row] : [];
    return of !== null && types.includes(of)
      ? [{ ...row, recordTypeId: of }]
      : [];
  });
  const openable = await opened(ask, [
    ...told.flatMap((row) => (row.kind === 'act' ? (recordOf(row) ?? []) : [])),
  ]);
  return told.filter((row) => {
    const record = row.kind === 'act' ? recordOf(row) : null;
    return record === null || openable.has(record);
  });
}
/** Which of these records whoever looks may open today, in this company, and the
 * fields each of them shows to that person. */
async function opened(
  {
    view,
    company,
    queryGateway,
  }: Pick<EngineShownAt, 'view' | 'company' | 'queryGateway'>,
  records: readonly string[],
): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
  const may = new Map<string, ReadonlySet<string>>();
  const shows = ({ values, withheldFieldIds = [] }: SemanticRecordDto) =>
    new Set(Object.keys(values).filter((id) => !withheldFieldIds.includes(id)));
  const byType = Map.groupBy(
    new Set(records),
    (record) => record.split(' ')[0]!,
  );
  for (const [typeId, asked] of byType) {
    const left = new Set(asked);
    const list = pinnedCatalog(view).queries.find(
      (one) => one.queryType === 'list' && one.sourceEntityId === typeId,
    );
    const scope = list?.legalEntityScope?.operand.parameterId;
    const found = await (list &&
      queryGateway
        .invoke(
          view as never,
          {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: list.queryId,
            arguments: {
              includeArchived: true,
              ...(scope && { [scope]: company }),
              list: {
                matchMode: 'substring',
                relationLabels: [],
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
                cursor: null,
                pageSize: 100,
                recordIds: asked.map((record) => record.split(' ')[1]!),
              },
            },
          } as never,
          { listPortions: true, rowsAlone: true },
        )
        .catch(() => null));
    for (const row of found?.records ?? []) {
      may.set(`${typeId} ${row.recordId}`, shows(row));
      left.delete(`${typeId} ${row.recordId}`);
    }
    // A list may stand for some records only; the record itself has the say.
    for (const record of left) {
      const row = await recordNow(
        { view, company, queryGateway },
        typeId,
        record.split(' ')[1]!,
      );
      if (row) may.set(record, shows(row));
    }
  }
  return may;
}
const typesOf = (view: RequestRuntimeView): readonly string[] =>
  (
    (
      view.projections.query.payload as {
        readonly queries?: readonly { readonly sourceEntityId?: string }[];
      }
    ).queries ?? []
  ).flatMap(({ sourceEntityId }) => sourceEntityId ?? []);

const recordOf = ({ recordTypeId, recordId }: TrailRow) =>
  recordTypeId !== null && recordId !== null
    ? `${recordTypeId} ${recordId}`
    : null;
const didWhat = (view: RequestRuntimeView, row: TrailRow) =>
  row.kind === 'answer'
    ? 'Answered a question'
    : `${actOf(view, row.operationId!)}${row.many ? ', on many records' : ''}`;

async function acts(ask: EnginePrepareAsk): Promise<EngineRelation> {
  const rows = await rowsFor(ask);
  if (!rows) return { kind: 'tooMany' };
  // Of one record there is one page: what is known of shown rows comes at once.
  const late = ask.only
    ? await actsShown(
        ask,
        rows.map((row) => ({
          rowId: row.proofId,
          values: valuesOf(ask.view, row),
        })),
      )
    : new Map<string, EngineRow>();
  return {
    kind: 'rows',
    rows: rows.map((row) => ({
      rowId: row.proofId,
      values: { ...valuesOf(ask.view, row), ...late.get(row.proofId) },
    })),
  };
}
const valuesOf = (view: RequestRuntimeView, row: TrailRow): EngineRow => ({
  [T.when]: row.at,
  [T.who]: nameOf(row),
  [T.kind]: row.kind,
  [T.what]: didWhat(view, row),
  [T.record]: recordOf(row),
  [T.under]: underWords(row),
  [T.limits]: limitWords(row),
  [T.reads]: String(row.reads),
});

type Given = readonly { readonly rowId: string; readonly values: EngineRow }[];
/** What the records are called, once each. */
async function titles(
  { view, company, queryGateway }: EngineShownAt,
  rows: Given,
): Promise<ReadonlyMap<string, string>> {
  const names = new Map<string, string>();
  const byType = Map.groupBy(
    [...new Set(rows.flatMap(({ values }) => values[T.record] ?? []))],
    (record) => record.split(' ')[0]!,
  );
  for (const [typeId, records] of byType)
    for (const [recordId, name] of await readRecordLabels(
      queryGateway,
      view as never,
      typeId,
      records.map((record) => record.split(' ')[1]!),
      company,
      true,
    ))
      names.set(`${typeId} ${recordId}`, name);
  return names;
}
async function actsShown(
  at: EngineShownAt,
  rows: Given,
): Promise<ReadonlyMap<string, EngineRow>> {
  const names = await titles(at, rows);
  const trail = new AgentTrail(at.pool);
  const known = new Map(
    (
      await trail.rows(at.view, at.company, {
        types: typesOf(at.view),
        proofIds: rows.map(({ rowId }) => rowId),
        most: Math.max(rows.length, 1),
      })
    ).map((row) => [row.proofId, row]),
  );
  return new Map(
    rows.map(({ rowId, values }) => {
      const record = values[T.record];
      const row = known.get(rowId);
      return [
        rowId,
        {
          [T.title]: record ? (names.get(record) ?? null) : null,
          [T.back]:
            row?.kind === 'act'
              ? backWords(at.view, row)
              : // Only an answer changes nothing; what is not found is not one.
                row || values[T.kind] === 'answer'
                ? 'Nothing was changed'
                : 'This act is not found any more',
        },
      ];
    }),
  );
}

// ---- What was read, then and now --------------------------------------------
interface ReadFigure {
  readonly row: string;
  /** What the row stands for, by IDs; null: only its name is known. */
  readonly is: string | null;
  readonly figure: string;
  readonly then: string;
}
/** A kept answer has its words in the order of the database, by length and then
 * by letter; one that is asked again gets the same, else no row is found. */
const nameOfRow = (row: unknown): string =>
  isBag(row)
    ? Object.entries(row)
        .toSorted(
          ([a], [b]) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0),
        )
        .map(([, one]) => String(one))
        .join(', ')
    : typeof row === 'string'
      ? row
      : 'All of it';
const said = (figure: unknown): string =>
  Array.isArray(figure)
    ? figure.map(said).join(' and ')
    : isBag(figure)
      ? String(figure.value)
      : String(figure);
/** Every figure of an answer of a report or a source, by its row and name.
 * `rowIds`: what its rows stand for, where the answer itself does not say. */
export function figuresOfAnswer(
  answer: unknown,
  rowIds?: unknown,
): readonly ReadFigure[] {
  if (!isBag(answer)) return [];
  const of = (
    row: string,
    is: string | null,
    figures: unknown,
  ): ReadFigure[] =>
    isBag(figures)
      ? Object.entries(figures).map(([figure, value]) => ({
          row,
          is,
          figure,
          then: said(value),
        }))
      : [];
  const ids = listOf(rowIds);
  const isOf = (row: Bag, n: number): string | null => {
    const id = ids[n];
    if (typeof id === 'string') return id;
    // BOOKS-READ-1: a row of a report with tables, by its table and its words.
    if (typeof row.table === 'string')
      return canonicalize([row.table, row.row]);
    return row.is ? canonicalize(row.is) : null;
  };
  const found = listOf(answer.rows).flatMap((row, n) =>
    isBag(row) && isBag(row.figures)
      ? of(nameOfRow(row.row), isOf(row, n), row.figures)
      : isBag(row)
        ? [
            {
              row: Object.entries(row)
                .filter(([key]) => key !== 'opens')
                .slice(0, 6)
                .map(([key, value]) => `${key}: ${String(value)}`)
                .join('; '),
              is: isOf(row, n),
              figure: ONE_ROW,
              then: 'There',
            },
          ]
        : [],
  );
  return [
    ...found,
    ...(isBag(answer.others)
      ? of('All others', 'others', answer.others.figures)
      : []),
    ...(isBag(answer.whole)
      ? of('Together', 'whole', answer.whole.figures)
      : []),
  ];
}
/** The same row of the same figure now, by what it stands for and never by a
 * name that several have; null: it cannot be told which one it is. */
export function sameFigure(
  was: ReadFigure,
  then: readonly ReadFigure[],
  now: readonly ReadFigure[],
): ReadFigure | null | undefined {
  const like = (one: ReadFigure) =>
    one.figure === was.figure &&
    (was.is === null ? one.row === was.row : one.is === was.is);
  const found = now.filter(like);
  return found.length > 1 || then.filter(like).length > 1 ? null : found[0];
}
/** Whether what it was worked out from is still all of what is asked today: only
 * then does a right of today say who may read it. */
const sameSource = (from: unknown, today: readonly string[]): boolean => {
  const then = listOf(from);
  return then.length > 0 && then.every((one) => today.includes(String(one)));
};
/** The days an answer was for, so that it is asked for the same again. */
const daysOf = (
  answer: Bag,
): { readonly from?: string; readonly through?: string } => {
  const { time } = answer;
  if (!isBag(time)) return {};
  return typeof time.atTheEndOf === 'string'
    ? { through: time.atTheEndOf }
    : {
        ...(typeof time.from === 'string' && { from: time.from }),
        ...(typeof time.through === 'string' && { through: time.through }),
      };
};
const changeOf = (then: string, now: string): string | null => {
  const [a, b] = [then, now].map((one) =>
    /^(-?\d+(?:\.\d+)?)(?: (\S+))?$/u.exec(one),
  );
  if (!a || !b || a[2] !== b[2]) return then === now ? 'Nothing' : null;
  const [x, y] = [sourceExact(a[1]!), sourceExact(b[1]!)];
  const units = y.units - x.units;
  return units === 0n
    ? 'Nothing'
    : `${sourceExactText({ units, places: Math.max(x.places, y.places) })}${a[2] ? ` ${a[2]}` : ''}`;
};
/** A row of the list by the read and the figure it is of. */
const rowIdOf = (part: Pick<TrailPart, 'proofId' | 'part'>, n: number) =>
  `${part.proofId}.${String(part.part)}.${String(n)}`;

interface ReadLine {
  readonly rowId: string;
  readonly values: EngineRow;
}
const recordWords = (
  view: RequestRuntimeView,
  values: Bag,
  told: (fieldId: string) => boolean,
): string =>
  Object.entries(values)
    .filter(([fieldId]) => fieldId.includes(':field.') && told(fieldId))
    .slice(0, 12)
    .map(([fieldId, value]) => {
      const text =
        typeof value === 'string'
          ? value.includes(':option.')
            ? (optionLabel(view, value) ?? local(value).replaceAll('_', ' '))
            : value
          : JSON.stringify(value);
      return `${fieldLabel(view, fieldId) ?? local(fieldId)}: ${text.slice(0, 120)}`;
    })
    .join('; ') || NOT_SHOWN;

async function reads(ask: EnginePrepareAsk): Promise<EngineRelation> {
  const rows = await rowsFor(ask);
  if (!rows) return { kind: 'tooMany' };
  const { view, company, queryGateway } = ask;
  const readBy = new Map<string, TrailRow[]>();
  for (const row of rows) {
    // An answer an act rests on is told once, with the act.
    const of = row.kind === 'answer' ? row.proofId : row.readsOf;
    if (of) readBy.set(of, [...(readBy.get(of) ?? []), row]);
  }
  const parts = await new AgentTrail(ask.pool).contents(view, company, [
    ...readBy.keys(),
  ]);
  const sees = seesOnce(ask);
  const fields = new Set(
    parts.flatMap(({ body }) =>
      isBag(body) && isBag(body.said)
        ? recordsIn(view, body.said).flatMap(({ values }) =>
            Object.keys(values),
          )
        : [],
    ),
  );
  const seen = await seenFields(
    { queryGateway, operationGateway: undefined as never },
    view,
    company,
    [...fields].filter((id) => id.includes(':field.')),
  );
  const told = (fieldId: string) => seen.get(fieldId)?.see === 'yes';
  const openable = await opened(
    ask,
    parts.flatMap(({ body }) =>
      isBag(body)
        ? [
            ...listOf(body.records).flatMap((one) =>
              isBag(one) ? `${String(one.typeId)} ${String(one.recordId)}` : [],
            ),
            ...(isBag(body.said) ? recordsIn(view, body.said) : []).flatMap(
              ({ links }) =>
                links.map(({ typeId, recordId }) => `${typeId} ${recordId}`),
            ),
          ]
        : [],
    ),
  );
  const lines: ReadLine[] = [];
  for (const part of parts) {
    const about = (readBy.get(part.proofId) ?? []).filter(
      ({ kind, readsThrough }) =>
        kind === 'answer' || part.part <= (readsThrough ?? 0),
    );
    // The act first: whoever may read its record may see what it rests on.
    const row = about.find(({ kind }) => kind === 'act') ?? about[0];
    if (!row) continue;
    const head: EngineRow = {
      [T.when]: part.at,
      [T.who]: nameOf(row),
      // An act that is not told leaves its place empty: never another word.
      [T.what]: row.kind === 'act' ? didWhat(view, row) : null,
      [T.record]: recordOf(row),
    };
    if (part.erased || !isBag(part.body) || !isBag(part.body.said)) {
      lines.push({
        rowId: rowIdOf(part, 0),
        values: { ...head, [T.then]: part.erased ? ERASED : NOT_SHOWN },
      });
      continue;
    }
    const answer = part.body.said;
    if (typeof answer.reads === 'string') {
      const today = await sees(answer, part.body.from);
      // It reads something else now, or is gone: no right of today says who may
      // read the old figure. It was told to whoever asked, and to nobody else.
      const may = sameSource(part.body.from, today.from)
        ? today.whole
        : row.mine;
      const days = daysOf(answer);
      const from: EngineRow = {
        ...head,
        [T.from]: may ? answer.reads : null,
        [T.time]:
          may && isBag(answer.inquiry)
            ? Object.entries(answer.inquiry)
                .filter(([, value]) =>
                  /^\d{4}-\d{2}-\d{2}$/u.test(String(value)),
                )
                .map(([word, value]) => `${word} ${String(value)}`)
                .join(', ') || null
            : may && days.through
              ? days.from
                ? `${days.from} to ${days.through}`
                : `at the end of ${days.through}`
              : null,
      };
      const figures = may ? figuresOfAnswer(answer, part.body.rowIds) : [];
      if (!figures.length)
        lines.push({
          rowId: rowIdOf(part, 0),
          values: {
            ...from,
            [T.then]: may
              ? String(answer.reason ?? 'Nothing was there')
              : NOT_SHOWN,
          },
        });
      figures.forEach(({ row: name, figure, then }, n) => {
        lines.push({
          rowId: rowIdOf(part, n),
          values: {
            ...from,
            [T.row]: name,
            [T.figure]: figure,
            [T.then]: then,
          },
        });
      });
      continue;
    }
    const states = new Map(
      listOf(part.body.records).flatMap((one) =>
        isBag(one)
          ? [
              [
                String(one.recordId),
                { typeId: String(one.typeId), revision: String(one.revision) },
              ] as const,
            ]
          : [],
      ),
    );
    recordsIn(view, answer).forEach(({ recordId, values, links }, n) => {
      const state = states.get(recordId);
      const fields = state && openable.get(`${state.typeId} ${recordId}`);
      lines.push({
        rowId: rowIdOf(part, n),
        values: {
          ...head,
          [T.from]: state && fields ? typeLabel(view, state.typeId) : null,
          [T.figure]: state && fields ? `Version ${state.revision}` : null,
          [T.then]: fields
            ? [
                recordWords(view, values, (id) => told(id) || fields.has(id)),
                // A linked name only to who may read that record today.
                ...links.flatMap((one) =>
                  openable
                    .get(`${one.typeId} ${one.recordId}`)
                    ?.has(one.fieldId)
                    ? [`${typeLabel(view, one.typeId)}: ${one.name}`]
                    : [],
                ),
              ].join('; ')
            : NOT_SHOWN,
        },
      });
    });
  }
  const late = ask.only
    ? await readsShown(ask, lines)
    : new Map<string, EngineRow>();
  return {
    kind: 'rows',
    // What is kept back is said of the whole list too, beside its own row.
    ...(lines.some(({ values }) => values[T.then] === NOT_SHOWN) && {
      partly: true as const,
    }),
    rows: lines.map(({ rowId, values }) => ({
      rowId,
      values: { ...values, ...late.get(rowId) },
    })),
  };
}
/** What a report or a source rests on today, and whether whoever looks may read
 * all of it; each asked once. */
function seesOnce({
  view,
  company,
  queryGateway,
}: Pick<EngineShownAt, 'view' | 'company' | 'queryGateway'>) {
  type Seen = ReturnType<EngineShownAt['queryGateway']['seesSource']>;
  const known = new Map<string, Seen>();
  const gateways = { queryGateway, operationGateway: undefined as never };
  const once = (key: string, ask: () => Seen) => {
    const one = known.get(key) ?? ask();
    known.set(key, one);
    return one;
  };
  return async (answer: Bag, then: unknown) => {
    const queryId = String(answer.queryId);
    if (!isBag(answer.inquiry))
      return once(queryId, () =>
        queryGateway.seesSource(view as never, queryId, company),
      );
    // BOOKS-READ-1: a report of a record has a right of its own, and may call
    // the records of a list by name.
    const rests = listOf(then).map(String);
    const lists = rests.flatMap((one) =>
      one.startsWith('list ') ? [one.slice(5)] : [],
    );
    const report = await once(queryId, () =>
      seesRead(gateways, view, company, queryId),
    );
    const all = await Promise.all(
      lists.map((id) =>
        once(`list ${id}`, async () => ({
          label: id,
          whole: await seesList(gateways, view, company, id),
          from: [],
        })),
      ),
    );
    return {
      ...report,
      whole: report.whole && all.every(({ whole }) => whole),
      from: pinnedCatalog(view).query(queryId) ? rests : [],
    };
  };
}
/** The records of an answer, whichever way it was asked. */
const recordsIn = (
  view: RequestRuntimeView,
  answer: Bag,
): readonly {
  readonly recordId: string;
  readonly values: Bag;
  /** BOOKS-READ-1: the linked records it named, each by the field of its name. */
  readonly links: readonly {
    readonly typeId: string;
    readonly recordId: string;
    readonly fieldId: string;
    readonly name: string;
  }[];
}[] => {
  const { queries } = pinnedCatalog(view);
  const typeOf = (fieldId: string) =>
    queries.find(
      ({ queryType, selections }) =>
        queryType === 'list' &&
        selections.some((one) => one.fieldId === fieldId),
    )?.sourceEntityId;
  return [...listOf(answer.records), ...listOf(answer.candidates)].flatMap(
    (one) =>
      isBag(one) && isBag(one.values) && typeof one.recordId === 'string'
        ? [
            {
              recordId: one.recordId,
              values: one.values,
              links: Object.values(isBag(one.links) ? one.links : {}).flatMap(
                (link) => {
                  if (!isBag(link) || typeof link.recordId !== 'string')
                    return [];
                  const { recordId, ...names } = link;
                  return Object.entries(names).flatMap(([fieldId, name]) => {
                    const typeId = typeOf(fieldId);
                    return typeId && typeof name === 'string'
                      ? [{ typeId, recordId: String(recordId), fieldId, name }]
                      : [];
                  });
                },
              ),
            },
          ]
        : [],
  );
};

/** The same questions asked again, each once, for the rows of one page. */
async function readsShown(
  at: EngineShownAt,
  rows: Given,
): Promise<ReadonlyMap<string, EngineRow>> {
  const { view, company, queryGateway } = at;
  const names = await titles(at, rows);
  const wanted = new Set(rows.map(({ rowId }) => rowId.split('.')[0]!));
  const parts = new Map(
    (await new AgentTrail(at.pool).contents(view, company, [...wanted])).map(
      (part) => [`${part.proofId}.${String(part.part)}`, part],
    ),
  );
  const again = new Map<string, Promise<readonly ReadFigure[] | null>>();
  const askAgain = (key: string, body: Bag, answer: Bag) => {
    const known = again.get(key);
    if (known) return known;
    const asked = isBag(body.asked) ? body.asked : {};
    if (isBag(answer.inquiry)) {
      // The whole report once more, for the same days: its rows by their words.
      const query = pinnedCatalog(view).query(String(answer.queryId));
      const scope = query?.legalEntityScope?.operand.parameterId;
      const now = (
        query
          ? reportAgain(
              (more) =>
                queryGateway.invoke(view as never, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: query.queryId,
                  arguments: {
                    recordId: String(answer.recordId),
                    ...(scope && { [scope]: company }),
                    ...more,
                  },
                }),
              answer.inquiry as Record<string, ImmutableJsonValue>,
            )
          : Promise.resolve(null)
      )
        .then((rows) => rows && figuresOfAnswer({ rows }))
        .catch(() => null);
      again.set(key, now);
      return now;
    }
    const words = {
      ...(isBag(asked.arguments) ? asked.arguments : {}),
      ...daysOf(answer),
    };
    const now = queryGateway
      .invokeSource(view as never, {
        queryId: String(answer.queryId),
        company,
        words,
        offset: Number.parseInt(String(asked.cursor ?? '0'), 10) || 0,
        most: typeof asked.limit === 'number' ? Math.min(asked.limit, 100) : 25,
        letters: 15_500,
      })
      .then((found) =>
        !found ||
        ['refused', 'kept-back', 'too-much'].includes(
          String(found.content.outcome),
        )
          ? null
          : figuresOfAnswer(found.content, found.rowIds),
      )
      .catch(() => null);
    again.set(key, now);
    return now;
  };
  const sees = seesOnce(at);
  const shown = new Map<string, EngineRow>();
  for (const { rowId, values } of rows) {
    const record = values[T.record];
    const title = { [T.title]: record ? (names.get(record) ?? null) : null };
    const [proofId, partNo, n] = rowId.split('.');
    const key = `${proofId!}.${partNo!}`;
    const part = parts.get(key);
    const then = values[T.then] ?? '';
    if (
      !part ||
      !isBag(part.body) ||
      !isBag(part.body.said) ||
      then === NOT_SHOWN
    ) {
      shown.set(rowId, title);
      continue;
    }
    const answer = part.body.said;
    if (typeof answer.reads === 'string') {
      const today = await sees(answer, part.body.from);
      // What reads something else now has no "now" for the old figure.
      const now = sameSource(part.body.from, today.from)
        ? await askAgain(key, part.body, answer)
        : null;
      const before = figuresOfAnswer(answer, part.body.rowIds);
      const was = before[Number(n)];
      const same = now && was ? sameFigure(was, before, now) : undefined;
      // A single row has no figure of its own: what it says now stands there.
      const other = same && same.figure === ONE_ROW && same.row !== was!.row;
      const what = !now
        ? GONE
        : same === null
          ? 'Cannot be told apart: several have this name'
          : other
            ? same.row
            : (same?.then ?? 'Not there any more');
      shown.set(rowId, {
        ...title,
        [T.now]: what,
        // Two different questions have no difference: the books did not move it.
        [T.change]:
          now && today.asks !== part.body.asks
            ? ASKS_OTHERWISE
            : same && !other
              ? changeOf(then, what)
              : null,
      });
      continue;
    }
    const given = recordsIn(view, answer)[Number(n)];
    const state = listOf(part.body.records).find(
      (one) => isBag(one) && one.recordId === given?.recordId,
    );
    const now =
      given && isBag(state)
        ? await recordNow(at, String(state.typeId), given.recordId)
        : null;
    if (!given || !now) {
      shown.set(rowId, { ...title, [T.now]: 'Not here any more' });
      continue;
    }
    const seen = (fieldId: string) => now.values[fieldId] !== undefined;
    const changed = Object.keys(given.values).filter(
      (fieldId) =>
        seen(fieldId) && !sameValue(given.values[fieldId], now.values[fieldId]),
    );
    const only = (values: Bag) =>
      Object.fromEntries(changed.map((id) => [id, values[id] ?? null]));
    shown.set(rowId, {
      ...title,
      [T.now]: `Version ${String(now.revision)}`,
      [T.change]: changed.length
        ? recordWords(view, only(now.values as Bag), seen)
        : 'Nothing',
    });
  }
  return shown;
}
const plain = (value: unknown) =>
  typeof value === 'string' && /^-?\d+\.\d+$/u.test(value)
    ? value.replace(/\.?0+$/u, '')
    : JSON.stringify(value ?? null);
const sameValue = (a: unknown, b: unknown) =>
  plain(a).replaceAll('"', '') === plain(b).replaceAll('"', '');
async function recordNow(
  {
    view,
    company,
    queryGateway,
  }: Pick<EngineShownAt, 'view' | 'company' | 'queryGateway'>,
  typeId: string,
  recordId: string,
): Promise<SemanticRecordDto | null> {
  const query = pinnedRecordReadQuery(view, typeId);
  if (!query) return null;
  const scope = query.legalEntityScope?.operand.parameterId;
  return queryGateway
    .invoke(view as never, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId,
        includeArchived: true,
        ...(scope && { [scope]: company }),
      },
    })
    .then(({ records }) => records[0] ?? null)
    .catch(() => null);
}

registerEngineSourceReader({
  provider: AI_TRAIL_PROVIDER,
  prepare: (ask) =>
    ask.sourceId === TRAIL_ACTS_SOURCE ? acts(ask) : reads(ask),
  shown: (at, sourceId, rows) =>
    sourceId === TRAIL_ACTS_SOURCE ? actsShown(at, rows) : readsShown(at, rows),
});
