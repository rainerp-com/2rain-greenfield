/**
 * SMART-LIST-1: what a page needs to draw values an engine declares, in the
 * ordinary list: whether the list is this person's to open, how each value is
 * written by its declared kind, and which record a row opens. It names no
 * engine; everything comes from the declaration pinned with the release.
 */
import type {
  EngineColumnDeclaration,
  ProvidedSource,
} from '../../../packages/canonical-model/src/engine-sources.js';
import {
  figureAsColumn,
  figuresInList,
} from '../../../packages/canonical-model/src/figure-columns.js';
import {
  dayCell,
  figureCell,
  momentCell,
  type FileCell,
} from '../../../packages/runtime/src/excel-file.js';
import {
  hasSource,
  idleColumns,
} from '../../../packages/canonical-model/src/source-list.js';
import type { SurfaceList } from '../../../packages/canonical-model/src/schemas.js';
import { figuresArgument } from '../../../packages/runtime/src/list-figures-argument.js';
import type { SharedListTotal } from '../../../packages/runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type {
  SemanticQueryGateway,
  SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { moneyText } from '../../../packages/canonical-model/src/money-text.js';

interface Page {
  readonly dataSourceQueryId: string;
  readonly list?: SurfaceList | undefined;
}

/** The source a list's rows come from; null when it is gone, undefined when
 * the list is one of records. */
export function sourceOfList(
  view: Pick<RequestRuntimeView, 'engines'>,
  list: SurfaceList | undefined,
): ProvidedSource | null | undefined {
  if (!list || !hasSource(list)) return undefined;
  return (
    (view.engines?.sources ?? []).find(
      ({ sourceId }) => sourceId === list.source.sourceId,
    ) ?? null
  );
}

/** Every value of an engine a list's rows carry, by its declaration: the columns
 * of its source, or the figures beside its records with what goes with them. */
export function engineColumnsOf(
  view: Pick<RequestRuntimeView, 'engines'>,
  list: SurfaceList | undefined,
): readonly EngineColumnDeclaration[] {
  const source = sourceOfList(view, list);
  if (source || !list) return source?.columns ?? [];
  const used = figuresInList(list);
  return used.size === 0
    ? []
    : (view.engines?.figures ?? []).flatMap((figure) =>
        used.has(figure.figureId)
          ? [figureAsColumn(figure), ...(figure.beside ?? [])]
          : [],
      );
}

/** The text beside each figure that is read under it, by the figure's ID. */
export const engineNotesOf = (
  view: Pick<RequestRuntimeView, 'engines'>,
  list: SurfaceList | undefined,
): ReadonlyMap<string, string> => {
  const used = list ? figuresInList(list) : new Set<string>();
  return new Map(
    (view.engines?.figures ?? []).flatMap(({ figureId, note }) =>
      note && used.has(figureId) ? [[figureId, note.columnId] as const] : [],
    ),
  );
};

/** Whether this person may open a page's list in a company. Rows an engine
 * gives are asked of the engine's own rights, never of the page's query. */
export async function mayOpenList(
  view: RequestRuntimeView,
  gateway: Pick<
    SemanticQueryGateway,
    'previewEligibility' | 'previewSourceOpens'
  > &
    Partial<Pick<SemanticQueryGateway, 'previewListFigures'>>,
  page: Page,
  company: string | null,
): Promise<boolean> {
  const source = sourceOfList(view, page.list);
  return source && company !== null
    ? await gateway.previewSourceOpens(view as never, source.sourceId, company)
    : (await gateway.previewEligibility(
        view as never,
        page.dataSourceQueryId,
        company,
      )) === 'eligible' && mayReadFigures(view, gateway, page, company);
}

/** SMALL-CURES-1: a list whose figures rest on records this person may not
 * read is refused whole, so it is not offered. */
export async function mayReadFigures(
  view: RequestRuntimeView,
  gateway: Partial<Pick<SemanticQueryGateway, 'previewListFigures'>>,
  page: Page,
  company: string | null,
): Promise<boolean> {
  const figures = page.list && figuresArgument(page.list, undefined);
  return (
    !figures ||
    !gateway.previewListFigures ||
    gateway.previewListFigures(
      view as never,
      page.dataSourceQueryId,
      figures,
      company,
    )
  );
}

/** What of a page's list is not this person's to see, or is not there any
 * more: fields of a record, or columns of a source. */
export async function hiddenInList(
  view: RequestRuntimeView,
  gateway: Partial<
    Pick<
      SemanticQueryGateway,
      'previewWithheldFields' | 'previewSourceColumns' | 'previewFigures'
    >
  >,
  page: Page,
  queryId: string,
  companies: readonly string[],
): Promise<ReadonlySet<string>> {
  const source = sourceOfList(view, page.list);
  if (source === undefined) {
    const withheld =
      (await gateway.previewWithheldFields?.(
        view as never,
        queryId,
        companies,
      )) ?? new Set<string>();
    const figures = page.list ? [...figuresInList(page.list)] : [];
    if (figures.length === 0) return withheld;
    // A figure is worked out in one company; elsewhere it is not there.
    const [company, ...others] = companies;
    const without =
      company !== undefined && others.length === 0
        ? await gateway.previewFigures?.(view as never, figures, company)
        : new Set(figures);
    // Nor is one that is declared as something else by now.
    const other = idleColumns(
      { columns: page.list!.columns.filter(({ figure }) => figure) },
      engineColumnsOf(view, page.list),
    );
    return new Set([...withheld, ...(without ?? []), ...other]);
  }
  const gone = source ? idleColumns(page.list!, source.columns) : [];
  const [company] = companies;
  const withheld =
    source && company !== undefined && companies.length === 1
      ? await gateway.previewSourceColumns?.(
          view as never,
          source.sourceId,
          company,
        )
      : null;
  return new Set([...gone, ...(withheld ?? [])]);
}

/** The value of a column that goes with this one: its currency or its unit. */
const beside = (
  of: string | { readonly columnId: string },
  values: SemanticRecordDto['values'],
): string => {
  const said = typeof of === 'string' ? of : values[of.columnId];
  return typeof said === 'string' ? said : '';
};

const decimal = (value: string) =>
  value.includes('.') ? value.replace(/\.?0+$/u, '') : value;

/** How the values of one answer are written. */
export interface EngineWriting {
  /** The company's own zone, for moments. */
  readonly zone?: string | undefined;
  /** For a file: plain figures and days, with the currency or unit only where
   * none of these columns holds it. */
  readonly file?: ReadonlySet<string>;
  /** Where the staff sign-in is served; without it no such page opens. */
  readonly staffOrigin?: string | undefined;
}

/** A path of the sign-in's own pages, and nothing else. */
const staffPage = (path: string) =>
  /^\/[a-z][a-z0-9-]*(?:#[\w%=&.+*~:-]*)?$/u.test(path);

/** An address of this application itself, its start page or another, and
 * nothing else. */
export const pageHere = (path: string) =>
  /^\/(?:[a-z][a-z0-9-]*)?\?[\w%=&.+*~:-]*$/u.test(path);

const pageOpened = (
  { here }: { readonly here?: true },
  path: string,
  staffOrigin: string | undefined,
): string | null => {
  if (here) return pageHere(path) ? path : null;
  return staffOrigin && staffPage(path) ? staffOrigin + path : null;
};

/** The page a cell opens, where its column is one of those. */
export const staffPageInCell = (
  columns: readonly EngineColumnDeclaration[],
  columnId: string,
  { values }: SemanticRecordDto,
  staffOrigin: string | undefined,
): string | null => {
  const column = columns.find((one) => one.columnId === columnId);
  const path = values[columnId];
  return column?.value.kind === 'page' && typeof path === 'string'
    ? pageOpened(column.value, path, staffOrigin)
    : null;
};

/** One value as it is read, by its declared kind; null when it is empty. */
export function engineValueText(
  { columnId, value }: EngineColumnDeclaration,
  values: SemanticRecordDto['values'],
  { zone, file, staffOrigin }: EngineWriting = {},
): string | null {
  const stored = values[columnId];
  if (typeof stored !== 'string') return null;
  if (value.kind === 'page')
    return !file && pageOpened(value, stored, staffOrigin) ? value.label : null;
  if (file) {
    if (value.kind === 'date' || value.kind === 'instant') return stored;
    const of =
      value.kind === 'money'
        ? value.currency
        : value.kind === 'quantity'
          ? value.unit
          : null;
    if (of !== null)
      return typeof of === 'object' && file.has(of.columnId)
        ? stored
        : `${stored} ${beside(of, values)}`.trim();
  }
  switch (value.kind) {
    case 'money':
      return `${moneyText(stored)} ${beside(value.currency, values)}`.trim();
    case 'quantity':
      return `${decimal(stored)} ${beside(value.unit, values)}`.trim();
    case 'choice':
      return (
        value.options.find(({ optionId }) => optionId === stored)?.label ??
        stored
      );
    case 'yesNo':
      return stored === 'true' ? 'Yes' : 'No';
    case 'date':
    case 'instant': {
      const instant = Date.parse(stored);
      return Number.isFinite(instant)
        ? new Intl.DateTimeFormat('en', {
            dateStyle: 'medium',
            ...(value.kind === 'instant' && { timeStyle: 'short' }),
            timeZone: (value.kind === 'instant' && zone) || 'UTC',
          }).format(new Date(instant))
        : stored;
    }
    case 'record':
      return value.title ? beside(value.title, values) || 'Open' : 'Open';
    default:
      return stored;
  }
}

/** EXCEL-OUT-1: the same value with its kind, for an Excel file. */
export function engineFileCell(
  column: EngineColumnDeclaration,
  values: SemanticRecordDto['values'],
  words: string,
  zone: string | null,
): FileCell {
  const stored = values[column.columnId];
  const { value } = column;
  if (typeof stored !== 'string') return words;
  switch (value.kind) {
    case 'money':
      return figureCell(stored, beside(value.currency, values));
    case 'quantity': {
      // A unit is said beside the figure in the CSV; Excel keeps the number.
      const cell = figureCell(stored);
      return cell?.kind === 'number'
        ? { ...cell, unit: beside(value.unit, values) }
        : cell;
    }
    case 'count':
      return figureCell(stored);
    case 'date':
      return dayCell(stored.slice(0, 10));
    case 'instant':
      return momentCell(stored, zone);
    case 'choice':
    case 'yesNo':
      return engineValueText(column, values) ?? words;
    default:
      return words;
  }
}

const NUMBERS = new Set(['money', 'quantity', 'count']);
/** The columns whose values are numbers. */
export const engineNumbers = (
  columns: readonly EngineColumnDeclaration[],
): ReadonlySet<string> =>
  new Set(
    columns.flatMap(({ columnId, value }) =>
      NUMBERS.has(value.kind) ? [columnId] : [],
    ),
  );

/** The rows with every value as it is read. */
export const engineRowsWritten = (
  columns: readonly EngineColumnDeclaration[],
  records: readonly SemanticRecordDto[],
  writing?: EngineWriting,
): readonly SemanticRecordDto[] =>
  columns.length === 0
    ? records
    : records.map((record) => ({
        ...record,
        displayValues: {
          ...record.displayValues,
          ...Object.fromEntries(
            columns.map((column) => [
              column.columnId,
              engineValueText(column, record.values, writing),
            ]),
          ),
        },
      }));

interface NamedRecord {
  readonly entityId: string;
  readonly recordId: string;
}
const recordOf = (named: unknown): NamedRecord | null => {
  const [entityId, recordId] =
    typeof named === 'string' ? named.split(' ') : [];
  return entityId && recordId ? { entityId, recordId } : null;
};

/** The record a row stands for, whose page opens from it. */
export const standsForRecord = (
  { standsFor }: ProvidedSource,
  { values }: SemanticRecordDto,
): NamedRecord | null => recordOf(standsFor && values[standsFor.columnId]);

/** TICK-ACT-1: with which rows of this page an act takes this one in turn, and
 * its place in the source's own order, however the page is sorted. */
export function turnInSource(
  { inTurn, order }: ProvidedSource,
  record: SemanticRecordDto,
  records: readonly SemanticRecordDto[],
): { readonly of: string; readonly at: number } | undefined {
  const of = inTurn && record.values[inTurn.columnId];
  if (typeof of !== 'string') return undefined;
  const before = (a: SemanticRecordDto, b: SemanticRecordDto): boolean => {
    for (const { columnId, direction } of order) {
      const [x, y] = [a, b].map((one) => String(one.values[columnId] ?? ''));
      if (x !== y) return direction === 'ascending' ? x! < y! : x! > y!;
    }
    return a.recordId < b.recordId;
  };
  return {
    of: of.split(' ').at(-1)!,
    at: records.filter((one) => before(one, record)).length,
  };
}

/** The record a cell names: a column of records, or the text that names one. */
export const recordInCell = (
  { columns }: Pick<ProvidedSource, 'columns'>,
  columnId: string,
  { values }: SemanticRecordDto,
): NamedRecord | null => {
  const column = columns.find(
    ({ columnId: id, value }) =>
      value.kind === 'record' &&
      (id === columnId || value.title?.columnId === columnId),
  );
  return column ? recordOf(values[column.columnId]) : null;
};

/** The totals under a list, one sum for each currency or unit. */
export const totalsWords = (
  columns: readonly EngineColumnDeclaration[],
  totals: readonly SharedListTotal[],
): readonly { readonly label: string; readonly said: string }[] =>
  totals.flatMap(({ fieldId, sums }) => {
    const column = columns.find(({ columnId }) => columnId === fieldId);
    if (!column) return [];
    const money = column.value.kind === 'money';
    return [
      {
        label: column.label,
        said:
          sums
            .map(({ in: unit, value }) =>
              `${money ? moneyText(value) : decimal(value)} ${unit ?? ''}`.trim(),
            )
            .join(', ') || (money ? '0.00' : '0'),
      },
    ];
  });
