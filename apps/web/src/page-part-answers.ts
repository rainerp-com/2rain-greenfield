/**
 * RECORD-PARTS-1: what the page itself answers for a part (`page-entries.ts`):
 * facts of the record, the figures engines declare of it, and rows of its lines
 * or of the records that link to it. Every value is written as the record's own
 * page and its lists write it, with the same words where it is kept from the
 * person; what the page has read already is not read again.
 */
import { pageHere } from './engine-list.js';
import {
  isAway,
  withoutThePart,
  withoutWords,
} from '../../../packages/runtime/src/part-reads.js';
import { workedOutWords } from '../../../packages/canonical-model/src/company-code.js';
import {
  narrowsTo,
  type EngineValue,
} from '../../../packages/canonical-model/src/engine-sources.js';
import {
  isPageEntry,
  PAGE_FACTS,
  PAGE_FIGURES,
  PAGE_ROWS,
  pageRowsOf,
  pageRowsShown,
  type PageRows,
} from '../../../packages/canonical-model/src/page-entries.js';
import {
  CELL_NOT_SHOWN,
  needsDay,
  partShows,
  type PartCell,
  type PartRecord,
  type RecordPart,
  type RecordPartAnswer,
  type RecordPartEntry,
} from '../../../packages/canonical-model/src/record-parts.js';
import { recordColumnPath } from '../../../packages/canonical-model/src/record-sources.js';
import { reachWords } from '../../../packages/canonical-model/src/source-list.js';
import type { SourceRowsOfRecord } from '../../../packages/postgres-provider/src/engine-source-list.js';
import { tellsOfOneRecord } from '../../../packages/postgres-provider/src/engine-source-reads.js';
import type { FiguresOfRecord } from '../../../packages/postgres-provider/src/engine-figure-read.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  SemanticQueryPolicyDeniedError,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { notTold } from './engine-answers/rows.js';
import { queryMessageCode } from './gateway-error-codes.js';
import { moneyText } from './list-declaration.js';
import { refusalWords } from './refusal-words.js';
import { NOT_ALL_SHOWN } from './withheld-names.js';

type OneRow = { readonly record: SemanticRecordDto };
/** What the page does itself, handed in by it (`pageReadsOf`): it names, reads
 * and writes values here as it does everywhere else. */
export interface PageReads {
  readonly label: (fieldId: string) => string;
  /** How a compiled field is declared: its kind, and an amount's currency. */
  readonly field: (fieldId: string) =>
    | {
        readonly kind: string;
        readonly logical?: {
          readonly currency?:
            | { readonly kind: 'fixed' }
            | {
                readonly kind: 'stored';
                readonly fieldId: string;
                readonly via?: unknown;
              }
            | undefined;
        };
      }
    | undefined;
  readonly cells: (
    record: SemanticRecordDto,
    fieldIds: readonly string[],
    header?: SemanticRecordDto,
  ) => Promise<Readonly<Record<string, string>>>;
  readonly rowsOf: (
    asked: Omit<PageRows, 'source'>,
  ) => Promise<
    | { readonly records: readonly SemanticRecordDto[]; readonly more: boolean }
    | 'company'
    | null
  >;
  /** TOTALS-LINE-1: the totals of these records, and where the named links of
   * each lead; `withheld`: the person may not read these records' own page. */
  readonly totalsOf: (
    entityId: string,
    recordIds: readonly string[],
    fieldIds: readonly string[],
    relationIds: readonly string[],
  ) => Promise<ReadonlyMap<string, SemanticRecordDto> | 'withheld'>;
  /** RECORD-TREE-5: the companies this person may open, for the page of a record
   * that is of none. */
  readonly companies?: () => Promise<
    readonly { readonly recordId: string; readonly label: string }[]
  >;
  readonly isTotal: (fieldId: string) => boolean;
  /** The record type whose total this is. */
  readonly typeOfTotal: (fieldId: string) => string | undefined;
  /** The way from a total to the records it counted. */
  readonly opens: (record: SemanticRecordDto, fieldId: string) => string | null;
}
export interface PagePartGateways {
  readonly figuresOfRecord?: FiguresOfRecord;
  readonly rowsOfRecord?: SourceRowsOfRecord;
  readonly companyCivilDays?: (
    view: RequestRuntimeView,
    company: string,
    instant: Date,
    offsets: readonly number[],
  ) => Promise<ReadonlyMap<number, { readonly day: string }>>;
  readonly clock?: () => Date;
}
export interface PagePartAt {
  readonly view: RequestRuntimeView;
  readonly record: SemanticRecordDto;
  readonly company: string | null;
  readonly page: PageReads;
  /** The rows this page shows under the record already. */
  readonly children: readonly {
    readonly definition: {
      readonly query: { readonly targetId: string };
      readonly parent?:
        | {
            readonly relationId: string;
            readonly value: { readonly source: string };
          }
        | undefined;
    };
    readonly status?: string | undefined;
    readonly rows: readonly OneRow[];
  }[];
}

/** A field as the pages call it. */
const columnsOf = ({ page }: PagePartAt, fieldIds: readonly string[]) =>
  fieldIds.map((columnId) => ({
    columnId,
    label: columnId.includes(':derived_state_field.')
      ? 'Status'
      : page.label(columnId),
  }));

async function cellsOf(
  { page }: PagePartAt,
  record: SemanticRecordDto,
  fieldIds: readonly string[],
  header?: SemanticRecordDto,
): Promise<Record<string, PartCell>> {
  const texts = await page.cells(record, fieldIds, header);
  return Object.fromEntries(
    fieldIds.map((fieldId) => {
      // An amount whose currency is kept from the person goes with it.
      const currency = page.field(fieldId)?.logical?.currency;
      if (
        currency?.kind === 'stored' &&
        (currency.via ? header : record)?.withheldFieldIds?.includes(
          currency.fieldId,
        )
      )
        return [fieldId, CELL_NOT_SHOWN];
      const value = record.values[fieldId];
      return [
        fieldId,
        {
          text: texts[fieldId] ?? '—',
          ...(typeof value === 'string' && { value }),
        },
      ];
    }),
  );
}

/** A declared value as a person reads it. */
function valueText(
  value: EngineValue,
  raw: string,
  beside: Readonly<Record<string, string | null>>,
): string {
  const of = (named: string | { readonly columnId: string }) =>
    typeof named === 'string' ? named : (beside[named.columnId] ?? '');
  switch (value.kind) {
    case 'money':
      return `${of(value.currency)} ${moneyText(raw)}`.trim();
    case 'quantity':
      return `${raw}${value.unit ? ` ${of(value.unit)}` : ''}`.trim();
    case 'count':
      return `${raw} ${raw === '1' ? value.unit.replace(/s$/u, '') : value.unit}`.trim();
    case 'choice':
      return (
        value.options.find(({ optionId }) => optionId === raw)?.label ?? raw
      );
    case 'yesNo':
      return raw === 'true' ? 'Yes' : 'No';
    default:
      return raw;
  }
}

const firstOf = (shown: number) =>
  `The first ${String(shown)} are shown. There are more in their own list.`;
const firstRows = firstOf(PAGE_ROWS);

/**
 * TOTALS-LINE-1: the totals among the columns of some rows: of the row itself,
 * or of the one record a link of the row names. Each type is read once for all
 * the rows, by the read its own page is opened with, so a figure here is the
 * one that page states, with the same words where it is kept from the person.
 */
async function totalCells(
  at: PagePartAt,
  records: readonly SemanticRecordDto[],
  columnIds: readonly string[],
): Promise<ReadonlyMap<string, Record<string, PartCell>>> {
  const cells = new Map<string, Record<string, PartCell>>(
    records.map(({ recordId }) => [recordId, {}]),
  );
  const [entityId] = records.map((one) => one.entityId);
  const asked = columnIds.map((columnId) => ({
    columnId,
    ...recordColumnPath(columnId),
  }));
  if (!asked.length || entityId === undefined) return cells;
  const links = [...new Set(asked.flatMap(({ via }) => via.slice(0, 1)))];
  const rows = await at.page.totalsOf(
    entityId,
    records.map(({ recordId }) => recordId),
    asked.flatMap(({ via, fieldId }) => (via.length ? [] : [fieldId])),
    links,
  );
  const write = async (
    rowId: string,
    found: ReadonlyMap<string, SemanticRecordDto> | 'withheld',
    recordId: string,
    columns: typeof asked,
  ) => {
    const record = found === 'withheld' ? undefined : found.get(recordId);
    const written = record
      ? await cellsOf(
          at,
          record,
          columns.map(({ fieldId }) => fieldId),
        )
      : {};
    for (const { columnId, fieldId } of columns) {
      const open = record && at.page.opens(record, fieldId);
      cells.get(rowId)![columnId] =
        found === 'withheld'
          ? CELL_NOT_SHOWN
          : record
            ? { ...written[fieldId]!, ...(open && { open }) }
            : { text: 'Could not be read just now' };
    }
  };
  const own = asked.filter(({ via }) => !via.length);
  if (own.length)
    for (const { recordId } of records)
      await write(recordId, rows, recordId, own);
  for (const link of links) {
    const columns = asked.filter(({ via }) => via[0] === link);
    const named = new Map<string, string[]>();
    let targetId: string | undefined;
    for (const { recordId } of records) {
      // Absent where the row, or this link of it, could not be read.
      const label =
        rows === 'withheld'
          ? undefined
          : rows.get(recordId)?.relationLabels?.[link];
      if (label?.recordId) {
        named.set(label.recordId, [
          ...(named.get(label.recordId) ?? []),
          recordId,
        ]);
        targetId ??= at.page.typeOfTotal(columns[0]!.fieldId);
      } else
        for (const { columnId } of columns)
          cells.get(recordId)![columnId] =
            rows === 'withheld' || label?.label
              ? CELL_NOT_SHOWN
              : { text: label ? '—' : 'Could not be read just now' };
    }
    if (!targetId) continue;
    const linked = await at.page.totalsOf(
      targetId,
      [...named.keys()],
      columns.map(({ fieldId }) => fieldId),
      [],
    );
    for (const [recordId, rowIds] of named)
      for (const rowId of rowIds) await write(rowId, linked, recordId, columns);
  }
  return cells;
}

/** BOOKS-GAPS-1: on the page of one of our companies it is that company, not the
 * one the person works in. */
const companyOf = (record: SemanticRecordDto, company: string | null) =>
  record.entityId.endsWith(':entity.legal_entity') ? record.recordId : company;

/** RECORD-TREE-5: the most companies one page tells figures of. */
export const PAGE_COMPANIES = 10;
/**
 * The figures engines declare of the record. One is worked out in one company: on
 * the page of a record that all companies share there is a row for each company
 * this person may open, and each says whose it is. They are never added up.
 */
async function figures(
  { view, record, company, page }: PagePartAt,
  gateways: PagePartGateways,
  figureIds: readonly string[],
): Promise<RecordPartAnswer | null> {
  const { figuresOfRecord } = gateways;
  if (!figuresOfRecord) return null;
  const one = companyOf(record, company);
  const all = one
    ? [{ recordId: one, label: null }]
    : ((await page.companies?.()) ?? []);
  if (!all.length)
    return {
      ...notTold(PAGE_FIGURES, 'unread'),
      say: [
        'These figures are worked out in a company, and there is none here that you may open.',
      ],
    };
  // PARTS-2: a company that has none of them has no row, and a line says so.
  const ids = all.map(({ recordId }) => recordId);
  const without = figureIds.flatMap(
    (id) => withoutThePart(view, 'reads', id, ids) ?? [],
  );
  const having = all.filter(({ recordId }) =>
    figureIds.some((id) => !isAway(view, 'reads', id, [recordId])),
  );
  const answers = await Promise.all(
    having.slice(0, PAGE_COMPANIES).map(async (of) => ({
      of,
      found: await figuresOfRecord(view, {
        company: of.recordId,
        recordId: record.recordId,
        revision: record.revision,
        figureIds,
      }),
    })),
  );
  // The most that is told anywhere: a company may have one of two parts.
  const found = answers.reduce<(typeof answers)[number]['found']>(
    (most, one) => (one.found.length > most.length ? one.found : most),
    [],
  );
  return found.length
    ? {
        source: PAGE_FIGURES,
        columns: found.map(({ figure: { figureId, label } }) => ({
          columnId: figureId,
          label,
        })),
        rows: answers.map((answer) => ({
          rowId: one ? record.recordId : answer.of.recordId,
          cells: {
            ...Object.fromEntries(
              found.map(({ figure }) => [figure.figureId, { text: '—' }]),
            ),
            ...figureCells(answer.found),
          },
          ...(answer.of.label !== null && { whose: `In ${answer.of.label}` }),
        })),
        say: [
          ...(having.length > PAGE_COMPANIES
            ? [
                `The first ${String(PAGE_COMPANIES)} companies are shown, of ${String(having.length)}.`,
              ]
            : []),
          ...new Set(
            without.map(({ part, companies }) =>
              withoutWords(
                all.flatMap(({ recordId, label }) =>
                  label !== null && companies.includes(recordId) ? [label] : [],
                ),
                part,
              ),
            ),
          ),
        ],
      }
    : null;
}
const figureCells = (
  found: Awaited<ReturnType<FiguresOfRecord>>,
): Record<string, PartCell> =>
  Object.fromEntries(
    found.map(({ figure, state, values }) => {
      const { figureId, value, note } = figure;
      const raw = values[figureId];
      // As in a list: the note stands under a value, or in its place.
      const said = note && values[note.columnId];
      return [
        figureId,
        state === 'withheld'
          ? CELL_NOT_SHOWN
          : state === 'unread'
            ? { text: 'Could not be read just now' }
            : raw
              ? {
                  text: [valueText(value, raw, values), said]
                    .filter(Boolean)
                    .join(' · '),
                  value: raw,
                }
              : { text: said || '—' },
      ];
    }),
  );

async function rows(
  at: PagePartAt,
  source: string,
  fieldIds: readonly string[],
): Promise<RecordPartAnswer | null> {
  const asked = pageRowsOf(source);
  if (!asked) return null;
  const base = { source, columns: columnsOf(at, fieldIds) };
  // The page may hold these very rows already.
  const child = at.children.find(
    ({ definition: { query, parent }, status }) =>
      status !== 'failed' &&
      query.targetId === asked.queryId &&
      parent?.relationId === asked.relationId &&
      parent.value.source === 'record',
  );
  const most = pageRowsShown(asked.kind);
  const read = child
    ? {
        records: child.rows.slice(0, most).map(({ record }) => record),
        more: child.rows.length > most,
      }
    : await at.page.rowsOf(asked);
  if (read === 'company')
    return { ...base, rows: [], say: ['Choose a company to see these.'] };
  if (!read) return null;
  if (!read.records.length) return null;
  const worked = fieldIds.filter(
    (columnId) =>
      recordColumnPath(columnId).via.length > 0 || at.page.isTotal(columnId),
  );
  const totals = await totalCells(at, read.records, worked);
  const stored = fieldIds.filter((columnId) => !worked.includes(columnId));
  return {
    ...base,
    rows: await Promise.all(
      read.records.map(async (record) => {
        const cells = {
          ...(await cellsOf(
            at,
            record,
            stored,
            asked.kind === 'lines' ? at.record : undefined,
          )),
          ...totals.get(record.recordId),
        };
        const first = fieldIds[0]!;
        const { entityId, recordId } = record;
        return {
          rowId: recordId,
          called: cells[first]!.text,
          cells: {
            ...cells,
            [first]: { ...cells[first]!, record: { entityId, recordId } },
          },
        };
      }),
    ),
    say: read.more ? [firstOf(most)] : [],
  };
}

/** The rows of an engine's list that are about this record. */
async function engineRows(
  { view, record, company }: PagePartAt,
  gateways: PagePartGateways,
  source: string,
): Promise<RecordPartAnswer | null> {
  const of = companyOf(record, company);
  if (!gateways.rowsOfRecord || !of) return null;
  // CODE-FLOW-1: no engine of this version gives it, or none of its rows can be
  // about a record of this type any more (the last workflow was taken off):
  // there is nothing, for everybody, and nobody is kept from it.
  const declared = view.engines?.sources.find(
    ({ sourceId }) => sourceId === source,
  );
  if (!declared || !narrowsTo(declared, record.entityId)) return null;
  const found = await gateways.rowsOfRecord(view, {
    sourceId: source,
    company: of,
    entityId: record.entityId,
    recordId: record.recordId,
    most: PAGE_ROWS,
  });
  if (!found) return notTold(source, 'withheld');
  // CODE-READ-1: none of the reader's own records is not none at all.
  if (!found.rows.length && !found.leftOut && !found.workedOut?.onlyOwn)
    return null;
  const cell = (
    { columnId, value }: (typeof found.columns)[number],
    values: Readonly<Record<string, string | null>>,
  ): PartCell => {
    const raw = values[columnId];
    if (!raw) return { text: '—' };
    if (value.kind === 'page')
      return value.here && pageHere(raw)
        ? { text: value.label, page: raw }
        : { text: '—' };
    if (value.kind !== 'record')
      return { text: valueText(value, raw, values), value: raw };
    const [entityId, recordId] = raw.split(' ');
    return {
      text: (value.title && values[value.title.columnId]) || 'Open',
      ...(entityId && recordId && { record: { entityId, recordId } }),
    };
  };
  const [first] = found.columns;
  return {
    source,
    columns: [...found.columns, ...found.withheld].map(
      ({ columnId, label }) => ({ columnId, label }),
    ),
    rows: found.rows.map(({ rowId, values }) => ({
      rowId,
      ...(first && { called: cell(first, values).text }),
      cells: Object.fromEntries([
        ...found.columns.map((one) => [one.columnId, cell(one, values)]),
        ...found.withheld.map(({ columnId }) => [columnId, CELL_NOT_SHOWN]),
      ]) as Record<string, PartCell>,
    })),
    say: [
      ...(found.more ? [firstRows] : []),
      ...(found.reaches ? [`${reachWords(found.reaches)}.`] : []),
      ...(found.workedOut ? [workedOutWords(found.workedOut)] : []),
      // The same words whether something of this record is behind it or not.
      ...(found.leftOut ? [`${NOT_ALL_SHOWN}.`] : []),
    ],
  };
}

/** The answers of the entries no engine answers itself, one for each. */
export async function pagePartAnswers(
  at: PagePartAt,
  gateways: PagePartGateways,
  parts: readonly { readonly entries: readonly RecordPartEntry[] }[],
): Promise<readonly RecordPartAnswer[]> {
  const asked = new Map<string, Set<string>>();
  for (const { source, columns } of parts.flatMap(({ entries }) => entries))
    if (!tellsOfOneRecord(source))
      asked.set(
        source,
        new Set([
          ...(asked.get(source) ?? []),
          ...columns.map(({ columnId }) => columnId),
        ]),
      );
  const answers = await Promise.all(
    [...asked].map(async ([source, columnIds]) => {
      const ids = [...columnIds];
      try {
        if (source === PAGE_FACTS)
          return {
            source,
            columns: columnsOf(at, ids),
            rows: [
              {
                rowId: at.record.recordId,
                cells: await cellsOf(at, at.record, ids),
              },
            ],
            say: [],
          };
        return await (source === PAGE_FIGURES
          ? figures(at, gateways, ids)
          : isPageEntry(source)
            ? rows(at, source, ids)
            : engineRows(at, gateways, source));
      } catch (error) {
        // The engine says itself why there is nothing, and it is no right.
        const why =
          queryMessageCode(error) === 'LIST_REFUSED' &&
          refusalWords(error)?.sentence;
        if (why) return { source, columns: [], rows: [], say: [why] };
        return notTold(
          source,
          error instanceof SemanticQueryPolicyDeniedError
            ? 'withheld'
            : 'unread',
        );
      }
    }),
  );
  return answers.filter((one) => one !== null);
}

const KINDS: Readonly<Record<string, ReturnType<PartRecord['kindOf']>>> = {
  dateFieldType: 'day',
  dateTimeFieldType: 'moment',
  integerFieldType: 'number',
  quantityFieldType: 'number',
  exactDecimalFieldType: 'number',
  booleanFieldType: 'yesNo',
  enumFieldType: 'choice',
  textFieldType: 'text',
};
/**
 * Which of these parts show for this record, by their ID. The company's day is
 * asked for only where a condition goes by it.
 */
export async function shownParts(
  { view, record, company, page }: PagePartAt,
  gateways: PagePartGateways,
  parts: readonly RecordPart[],
): Promise<ReadonlyMap<string, ReturnType<typeof partShows>>> {
  const kindOf = (fieldId: string) => KINDS[page.field(fieldId)?.kind ?? ''];
  const days = new Map<string, string | null>();
  const dayAt = async (instant: Date) =>
    company === null
      ? null
      : ((
          await gateways
            .companyCivilDays?.(view, company, instant, [0])
            .catch(() => undefined)
        )?.get(0)?.day ?? null);
  let today: string | null = null;
  if (parts.some(({ when }) => when && needsDay(when, kindOf))) {
    today = await dayAt(gateways.clock?.() ?? new Date());
    for (const value of Object.values(record.values))
      if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT.*Z$/u.test(value))
        days.set(value, null);
    // Only the moments a condition goes by, each asked once.
    const read = JSON.stringify(parts.map(({ when }) => when));
    for (const [fieldId, value] of Object.entries(record.values))
      if (
        typeof value === 'string' &&
        days.has(value) &&
        read.includes(`"${fieldId}"`)
      )
        days.set(value, await dayAt(new Date(value)));
  }
  const at: PartRecord = {
    values: record.values,
    // A figure too large to show is not an empty one: nothing goes by it.
    withheld: new Set([
      ...(record.withheldFieldIds ?? []),
      ...Object.entries(record.unreadTotals ?? {}).flatMap(([id, why]) =>
        why === 'tooLarge' ? [id] : [],
      ),
    ]),
    kindOf,
    today,
    dayOf: (moment) => days.get(moment) ?? null,
  };
  return new Map(
    parts.map((part) => [
      part.id,
      // PARTS-2: nothing of it is here (`pageHere`), so it is not here either.
      part.entries.length ? partShows(part, at) : 'no',
    ]),
  );
}
