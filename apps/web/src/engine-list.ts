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
import { hasSource } from '../../../packages/canonical-model/src/source-list.js';
import type { SurfaceList } from '../../../packages/canonical-model/src/schemas.js';
import { pinnedEngineEntries } from '../../../packages/runtime/src/engine-rests.js';
import type { SharedListTotal } from '../../../packages/runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type {
  SemanticQueryGateway,
  SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { moneyText } from './list-declaration.js';

interface Page {
  readonly dataSourceQueryId: string;
  readonly list?: SurfaceList | undefined;
}

/** The source a list's rows come from; null when it is gone, undefined when
 * the list is one of records. */
export function sourceOfList(
  view: Pick<RequestRuntimeView, 'projections'>,
  list: SurfaceList | undefined,
): ProvidedSource | null | undefined {
  if (!list || !hasSource(list)) return undefined;
  return (
    pinnedEngineEntries<ProvidedSource>(view, 'engineSources').find(
      ({ sourceId }) => sourceId === list.source.sourceId,
    ) ?? null
  );
}

/** Whether this person may open a page's list in a company. Rows an engine
 * gives are asked of the engine's own rights, never of the page's query. */
export async function mayOpenList(
  view: RequestRuntimeView,
  gateway: Pick<
    SemanticQueryGateway,
    'previewEligibility' | 'previewSourceColumns'
  >,
  page: Page,
  company: string | null,
): Promise<boolean> {
  const source = sourceOfList(view, page.list);
  return source && company !== null
    ? (await gateway.previewSourceColumns(
        view as never,
        source.sourceId,
        company,
      )) !== null
    : (await gateway.previewEligibility(
        view as never,
        page.dataSourceQueryId,
        company,
      )) === 'eligible';
}

/** What of a page's list is not this person's to see, or is not there any
 * more: fields of a record, or columns of a source. */
export async function hiddenInList(
  view: RequestRuntimeView,
  gateway: Partial<
    Pick<SemanticQueryGateway, 'previewWithheldFields' | 'previewSourceColumns'>
  >,
  page: Page,
  queryId: string,
  companies: readonly string[],
): Promise<ReadonlySet<string>> {
  const source = sourceOfList(view, page.list);
  if (source === undefined)
    return (
      (await gateway.previewWithheldFields?.(
        view as never,
        queryId,
        companies,
      )) ?? new Set()
    );
  const declared = new Set(source?.columns.map(({ columnId }) => columnId));
  const gone = page.list!.columns.flatMap(({ field }) =>
    declared.has(field) ? [] : [field],
  );
  const [company] = companies;
  const withheld =
    source && company !== undefined && companies.length === 1
      ? await gateway.previewSourceColumns?.(
          view as never,
          source.sourceId,
          company,
        )
      : null;
  return new Set([...(source ? gone : []), ...(withheld ?? [])]);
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
}

/** One value as it is read, by its declared kind; null when it is empty. */
export function engineValueText(
  { columnId, value }: EngineColumnDeclaration,
  values: SemanticRecordDto['values'],
  { zone, file }: EngineWriting = {},
): string | null {
  const stored = values[columnId];
  if (typeof stored !== 'string') return null;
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
  records.map((record) => ({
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

/** The record a cell names: a column of records, or the text that names one. */
export const recordInCell = (
  { columns }: ProvidedSource,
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
