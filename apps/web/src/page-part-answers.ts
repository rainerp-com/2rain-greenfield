/**
 * RECORD-PARTS-1: what the page itself answers for a part (`page-entries.ts`):
 * facts of the record, the figures engines declare of it, and rows of its lines
 * or of the records that link to it. Every value is written as the record's own
 * page and its lists write it, with the same words where it is kept from the
 * person; what the page has read already is not read again.
 */
import { workedOutWords } from '../../../packages/canonical-model/src/company-code.js';
import type { EngineValue } from '../../../packages/canonical-model/src/engine-sources.js';
import {
  isPageEntry,
  PAGE_FACTS,
  PAGE_FIGURES,
  PAGE_ROWS,
  pageRowsOf,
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

const firstRows = `The first ${String(PAGE_ROWS)} are shown. There are more in their own list.`;

async function figures(
  { view, record, company }: PagePartAt,
  gateways: PagePartGateways,
  figureIds: readonly string[],
): Promise<RecordPartAnswer | null> {
  if (!gateways.figuresOfRecord) return null;
  if (!company)
    return {
      ...notTold(PAGE_FIGURES, 'unread'),
      say: ['Choose a company to see these figures.'],
    };
  const found = await gateways.figuresOfRecord(view, {
    company,
    recordId: record.recordId,
    figureIds,
  });
  return found.length
    ? {
        source: PAGE_FIGURES,
        columns: found.map(({ figure: { figureId, label } }) => ({
          columnId: figureId,
          label,
        })),
        rows: [
          {
            rowId: record.recordId,
            cells: Object.fromEntries(
              found.map(({ figure: { figureId, value }, state, values }) => {
                const raw = values[figureId];
                return [
                  figureId,
                  state === 'withheld'
                    ? CELL_NOT_SHOWN
                    : state === 'unread'
                      ? { text: 'Could not be read just now' }
                      : raw
                        ? { text: valueText(value, raw, values), value: raw }
                        : { text: '—' },
                ];
              }),
            ),
          },
        ],
        say: [],
      }
    : null;
}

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
  const read = child
    ? {
        records: child.rows.slice(0, PAGE_ROWS).map(({ record }) => record),
        more: child.rows.length > PAGE_ROWS,
      }
    : await at.page.rowsOf(asked);
  if (read === 'company')
    return { ...base, rows: [], say: ['Choose a company to see these.'] };
  if (!read) return null;
  if (!read.records.length) return null;
  return {
    ...base,
    rows: await Promise.all(
      read.records.map(async (record) => {
        const cells = await cellsOf(
          at,
          record,
          fieldIds,
          asked.kind === 'lines' ? at.record : undefined,
        );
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
    say: read.more ? [firstRows] : [],
  };
}

/** The rows of an engine's list that are about this record. */
async function engineRows(
  { view, record, company }: PagePartAt,
  gateways: PagePartGateways,
  source: string,
): Promise<RecordPartAnswer | null> {
  // BOOKS-GAPS-1: on the page of one of our companies it is that company, not
  // the one the person works in.
  const of = record.entityId.endsWith(':entity.legal_entity')
    ? record.recordId
    : company;
  if (!gateways.rowsOfRecord || !of) return null;
  // CODE-FLOW-1: no engine of this version gives it (the last workflow was
  // taken off): there is nothing, for everybody, and nobody is kept from it.
  if (!view.engines?.sources.some(({ sourceId }) => sourceId === source))
    return null;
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
    withheld: new Set(record.withheldFieldIds ?? []),
    kindOf,
    today,
    dayOf: (moment) => days.get(moment) ?? null,
  };
  return new Map(parts.map((part) => [part.id, partShows(part, at)]));
}
