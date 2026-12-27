/**
 * ENGINE-SOURCES: what an engine lets every block LIST. The fourth and last
 * shared catalogue between engines and blocks; there is no fifth.
 *
 * | Catalogue            | The question it answers         | Who reads it                    |
 * |----------------------|---------------------------------|---------------------------------|
 * | `record-fact.ts`     | What is KNOWN: does this one    | rules, moves, warnings          |
 * |                      | record meet a condition, now?   |                                 |
 * | `step-catalog.ts`    | What can be DONE to a record?   | buttons, steps, ticked rows     |
 * | `engine-facts.ts`    | What HAPPENED?                  | automations                     |
 * | `engine-sources.ts`  | What can be LISTED: a figure of | lists, views, cards, reports,   |
 * |                      | many records, or rows of an own | CSV                             |
 * |                      | kind?                           |                                 |
 *
 * An engine declares, in its own module, two things:
 *
 * - a FIGURE: one value beside each record of a type (what is left to pay);
 * - a SOURCE: rows of its own (one posted line, one stage that is due), each
 *   of which may stand for a record.
 *
 * The declaration is computed from the package revision's own bindings, as
 * `engine-facts.ts` does, so a release that adds no part declares nothing and
 * keeps its bytes. The reading half, keyed by the same `provider`, is
 * `packages/postgres-provider/src/engine-source-reads.ts`.
 *
 * What a reader may rely on, and an engine has to keep:
 *
 * 1. No reader names an engine. It takes an ID out of a stored design, looks it
 *    up here and works by the declared type, unit, rights and limits alone.
 * 2. One read answers for ONE company, and in one snapshot of the database.
 * 3. A person who may not read all that `rests` names is given neither the
 *    values nor their name, their count, or a view that goes by them.
 * 4. More rows than `limits.rows` is a refusal in words. A part is never given
 *    as the whole.
 * 5. An amount is never added up over two currencies, nor a quantity over two
 *    units.
 */
import { compareCodeUnits } from './diagnostics.js';

/** The canonical ID shape, kept local as in `engine-facts.ts`: an engine module
 * imports this file without a cycle through `schemas.ts`. */
const CANONICAL_ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;

/** What a value is. A reader draws, sorts, compares and exports by this alone. */
export type EngineValue =
  | { readonly kind: 'text' }
  /** A day of the company's own calendar, `YYYY-MM-DD`. */
  | { readonly kind: 'date' }
  /** A moment, ISO with its offset; shown in the company's zone. */
  | { readonly kind: 'instant' }
  | { readonly kind: 'yesNo' }
  /** Values are the option IDs; a reader shows their labels. */
  | { readonly kind: 'choice'; readonly options: readonly EngineOption[] }
  /** A whole number of something: days, records. */
  | { readonly kind: 'count'; readonly unit: string }
  /** An exact decimal, as text; its unit is one word or stands in a column. */
  | { readonly kind: 'quantity'; readonly unit: string | EngineColumnRef }
  /** An exact decimal, as text; the currency always stands beside it. */
  | { readonly kind: 'money'; readonly currency: string | EngineColumnRef }
  /** A record's ID; `title` is the column that holds what it is called. */
  | {
      readonly kind: 'record';
      readonly typeIds: readonly string[];
      readonly title?: EngineColumnRef;
    };

export interface EngineOption {
  readonly optionId: string;
  readonly label: string;
}
/** Another column of the same row. For a figure, its companion value. */
export interface EngineColumnRef {
  readonly columnId: string;
}

/**
 * What a person must be able to read before any of it is told: every query, as
 * the reader of that type's own list or page is asked, and every field. A field
 * kept from the person withholds what rests on it.
 */
export interface EngineRests {
  readonly queryIds: readonly string[];
  readonly fieldIds: readonly string[];
}

/** One value beside each record of a type. */
export interface EngineFigureDeclaration {
  readonly figureId: string;
  /** The record type it is a value of. */
  readonly ofTypeId: string;
  readonly label: string;
  readonly value: EngineValue;
  /** Values that belong to it and are shown with it: its currency or unit. */
  readonly beside?: readonly EngineColumnDeclaration[];
  readonly rests: EngineRests;
  /**
   * `every`: known for every record of the company at once, so a view may
   * compare, sort and add it up. `shown`: worked out for the records of one
   * page only; it can be shown and nothing else, and a reader refuses the rest.
   */
  readonly known: 'every' | 'shown';
  readonly limits: EngineLimits;
}

export interface EngineColumnDeclaration {
  readonly columnId: string;
  readonly label: string;
  readonly value: EngineValue;
  /** May be empty; a reader then offers "empty" and "filled in". */
  readonly empty?: true;
  /** May be added up over rows (a balance at a day over days may not). */
  readonly adds?: true;
  /** Beyond the source's own `rests`: the fields only this column shows. */
  readonly fieldIds?: readonly string[];
}

/** Rows of an engine's own. */
export interface EngineSourceDeclaration {
  readonly sourceId: string;
  readonly label: string;
  /** What ONE row is, as a sentence ("One line of a posted entry."). */
  readonly row: string;
  readonly columns: readonly EngineColumnDeclaration[];
  /**
   * The column, of kind `record`, that names the record a row stands for: its
   * page opens from the row, and an action on a row acts on it. Without one a
   * row is only read.
   */
  readonly standsFor?: EngineColumnRef;
  /**
   * The columns, of kind `record`, by which it can be asked for less than the
   * whole company: the one record a page is about, named by any of them. A
   * type of `typeIds` there may have the source on its record page.
   */
  readonly narrowedBy?: readonly EngineColumnRef[];
  /**
   * The engine itself decides, with rights `rests` cannot say (a cost read, a
   * bill's own permission), what of its rows this person is told, and says that
   * something is not shown. A reader that cannot ask the engine as this person
   * offers no such source.
   */
  readonly judged?: true;
  /**
   * The parts its rows come from, each with rights of its own. A part the
   * person may not read is left out whole, and only that something is left out
   * is said, never what. With one part that is withheld the source is refused.
   */
  readonly parts: readonly {
    readonly partId: string;
    readonly label: string;
    readonly rests: EngineRests;
  }[];
  /** The time it speaks of: now, as at the end of a day, or over a period. */
  readonly speaksOf: 'now' | 'day' | 'period';
  /** The columns the rows stand in order by; the row's own ID ends every
   * order, so two reads of the same rows never differ. */
  readonly order: readonly {
    readonly columnId: string;
    readonly direction: 'ascending' | 'descending';
  }[];
  readonly limits: EngineLimits;
}

export interface EngineLimits {
  /** The most rows (of a figure: records) one read works out. */
  readonly rows: number;
}

export interface EngineSourceProvider {
  /** A stable provider key; one provider per key. */
  readonly provider: string;
  figures?(revision: unknown): readonly EngineFigureDeclaration[];
  sources?(revision: unknown): readonly EngineSourceDeclaration[];
}

/** A declaration, and the provider whose reading half answers it. */
export type ProvidedFigure = EngineFigureDeclaration & {
  readonly provider: string;
};
export type ProvidedSource = EngineSourceDeclaration & {
  readonly provider: string;
};

const providers = new Map<string, EngineSourceProvider>();

export function registerEngineSourceProvider(
  provider: EngineSourceProvider,
): void {
  const prior = providers.get(provider.provider);
  if (prior && prior !== provider)
    throw new Error(
      `Engine source provider ${provider.provider} is registered twice`,
    );
  providers.set(provider.provider, provider);
}

const sound = (id: string) => CANONICAL_ID.test(id) && id.length <= 180;
const distinct = (ids: readonly string[]) => new Set(ids).size === ids.length;

/** Why a set of columns is not well formed, or null. */
function columnsProblem(
  columns: readonly EngineColumnDeclaration[],
): string | null {
  const byId = new Map(columns.map((column) => [column.columnId, column]));
  if (byId.size !== columns.length) return 'names a column twice';
  for (const { columnId, value, adds } of columns) {
    if (!sound(columnId)) return `has no canonical ID for ${columnId}`;
    const beside =
      value.kind === 'money'
        ? value.currency
        : value.kind === 'quantity'
          ? value.unit
          : value.kind === 'record'
            ? value.title
            : undefined;
    if (
      typeof beside === 'object' &&
      byId.get(beside.columnId)?.value.kind !== 'text'
    )
      return `${columnId} goes with a text column that is not there`;
    if (
      value.kind === 'choice' &&
      !distinct(value.options.map(({ optionId }) => optionId))
    )
      return `${columnId} names a choice twice`;
    if (adds && !['money', 'quantity', 'count'].includes(value.kind))
      return `${columnId} cannot be added up`;
  }
  return null;
}

const limitProblem = ({ rows }: EngineLimits) =>
  Number.isSafeInteger(rows) && rows > 0 ? null : 'has no limit';

function figureProblem(figure: EngineFigureDeclaration): string | null {
  if (!sound(figure.figureId) || !sound(figure.ofTypeId))
    return 'has no canonical ID';
  if (figure.rests.queryIds.length === 0) return 'rests on no right';
  return (
    limitProblem(figure.limits) ??
    columnsProblem([
      {
        columnId: figure.figureId,
        label: figure.label,
        value: figure.value,
      },
      ...(figure.beside ?? []),
    ])
  );
}

function sourceProblem(source: EngineSourceDeclaration): string | null {
  if (!sound(source.sourceId)) return 'has no canonical ID';
  const { parts, columns, standsFor, narrowedBy, order } = source;
  if (
    parts.length === 0 ||
    !distinct(parts.map(({ partId }) => partId)) ||
    parts.some(({ rests }) => rests.queryIds.length === 0)
  )
    return 'rests on no right';
  const kindOf = (columnId: string) =>
    columns.find((column) => column.columnId === columnId)?.value.kind;
  if (standsFor && kindOf(standsFor.columnId) !== 'record')
    return 'stands for a record that no column names';
  if (narrowedBy?.some(({ columnId }) => kindOf(columnId) !== 'record'))
    return 'is asked for by a record that no column names';
  if (order.some(({ columnId }) => kindOf(columnId) === undefined))
    return 'is ordered by a column it does not have';
  return limitProblem(source.limits) ?? columnsProblem(columns);
}

function collected<T extends { readonly label: string }>(
  what: string,
  read: (provider: EngineSourceProvider) => readonly T[] | undefined,
  idOf: (one: T) => string,
  problemOf: (one: T) => string | null,
): readonly (T & { readonly provider: string })[] {
  const found = [...providers.values()].flatMap((provider) =>
    (read(provider) ?? []).map((one) => ({
      ...one,
      provider: provider.provider,
    })),
  );
  const ids = found.map(idOf);
  for (const one of found) {
    const problem = problemOf(one);
    if (problem !== null)
      throw new Error(`Engine ${what} ${idOf(one)} ${problem}`);
  }
  if (!distinct(ids)) throw new Error(`An engine ${what} is declared twice`);
  // Code-point order: no locale is an input to a canonical contract.
  return found.sort((a, b) => compareCodeUnits(idOf(a), idOf(b)));
}

/** Every figure the revision's engines declare, in a stable order. */
export const engineFigures = (revision: unknown): readonly ProvidedFigure[] =>
  collected(
    'figure',
    (provider) => provider.figures?.(revision),
    ({ figureId }) => figureId,
    figureProblem,
  );

/** The figures of one record type. */
export const engineFiguresOf = (
  revision: unknown,
  typeId: string,
): readonly ProvidedFigure[] =>
  engineFigures(revision).filter(({ ofTypeId }) => ofTypeId === typeId);

/** Every source the revision's engines declare, in a stable order. */
export const engineSources = (revision: unknown): readonly ProvidedSource[] =>
  collected(
    'source',
    (provider) => provider.sources?.(revision),
    ({ sourceId }) => sourceId,
    sourceProblem,
  );

/** The columns that only say which record was asked for: never shown. */
const asked = ({ narrowedBy }: EngineSourceDeclaration) =>
  new Set((narrowedBy ?? []).map(({ columnId }) => columnId));

/** The columns of a source that a reader may show. */
export const shownColumns = (
  source: EngineSourceDeclaration,
): readonly EngineColumnDeclaration[] =>
  source.columns.filter(({ columnId }) => !asked(source).has(columnId));

/**
 * The sources that can tell of one record, by the record's type. The whole
 * catalogue is asked once and handed on: a change of a big design must not walk
 * it again for each page.
 */
export function sourcesByRecordType(
  revision: unknown,
): ReadonlyMap<string, readonly ProvidedSource[]> {
  const byType = new Map<string, ProvidedSource[]>();
  for (const source of engineSources(revision)) {
    const ids = asked(source);
    const types = new Set(
      source.columns.flatMap(({ columnId, value }) =>
        ids.has(columnId) && value.kind === 'record' ? value.typeIds : [],
      ),
    );
    for (const typeId of types)
      byType.set(typeId, [...(byType.get(typeId) ?? []), source]);
  }
  return byType;
}
