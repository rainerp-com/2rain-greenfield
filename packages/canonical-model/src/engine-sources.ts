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
      /** BOOKS-REPORT-1: with several types, the column that says which. */
      readonly type?: EngineColumnRef;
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
  /**
   * BOOKS-REPORT-1: beyond the source's own `rests`, what only this column
   * rests on: a cost that comes with the item values, a name out of a list. For
   * who may not read that, the column says "not shown to you": a figure is
   * never 0 and in no sum, and a row whose name is kept still counts.
   */
  readonly rests?: EngineRests;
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
  /**
   * BOOKS-REPORT-1: the source of kind `day` that says where these movements
   * stood at the end of a day, with columns of the same IDs. It is read apart
   * from the movements, so that a start, a movement and an end check each
   * other. Only for a source that speaks of a period.
   */
  readonly stoodAt?: string;
  /** The column that names what a row belongs together with: the entry, the
   * document. Its other rows say what this one was for. */
  readonly bundle?: EngineColumnRef;
  /** The `yesNo` column that says a row takes an earlier one back. */
  readonly takesBack?: EngineColumnRef;
  /** What a reader may ask for beside the time; the engine finds what was
   * asked in `asked`: "Also records without a day". */
  readonly asks?: readonly { readonly askId: string; readonly label: string }[];
  /** The columns the rows stand in order by; the row's own ID ends every
   * order, so two reads of the same rows never differ. */
  readonly order: readonly {
    readonly columnId: string;
    readonly direction: 'ascending' | 'descending';
  }[];
  readonly limits: EngineLimits;
  /**
   * BOOKS-REPORT-1: what only the provider's own reader needs again, kept with
   * the design that chose the source. No block looks into it.
   */
  readonly detail?: Readonly<Record<string, unknown>>;
}

export interface EngineLimits {
  /** The most rows (of a figure: records) one read works out. */
  readonly rows: number;
}

/** A source by its name alone, before its columns are worked out. */
export interface EngineSourceName {
  readonly sourceId: string;
  readonly label: string;
  readonly row: string;
}

export interface EngineSourceProvider {
  /** A stable provider key; one provider per key. */
  readonly provider: string;
  /**
   * BOOKS-REPORT-1: a provider whose sources are as many as the lists of a
   * company names them only, and works one out when it is chosen.
   */
  names?(revision: unknown): readonly EngineSourceName[];
  named?(revision: unknown, sourceId: string): EngineSourceDeclaration | null;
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
      value.kind === 'record' &&
      (value.typeIds.length === 0 ||
        (value.typeIds.length > 1 && !value.type) ||
        (value.type && byId.get(value.type.columnId)?.value.kind !== 'text'))
    )
      return `${columnId} names a record of a type nobody knows`;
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
  const { parts, columns, standsFor, order, bundle, takesBack } = source;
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
  if (bundle && kindOf(bundle.columnId) !== 'text')
    return 'belongs together by a column it does not have';
  if (takesBack && kindOf(takesBack.columnId) !== 'yesNo')
    return 'takes back by a column it does not have';
  if (source.stoodAt !== undefined && source.speaksOf !== 'period')
    return 'speaks of no period, so it did not stand anywhere';
  if (
    columns.some(
      ({ rests }) =>
        rests && rests.queryIds.length + rests.fieldIds.length === 0,
    )
  )
    return 'has a column that rests on nothing';
  if (source.asks && !distinct(source.asks.map(({ askId }) => askId)))
    return 'can be asked for the same thing twice';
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

/**
 * BOOKS-REPORT-1: the sources of ONE design, read once: the engines walk it a
 * single time, however many reports, forms and columns ask. A change makes one
 * for the design it looks at and hands it on; nothing keeps it longer.
 */
export interface EngineSourceIndex {
  /** Every source by name: the engines' own first, then the named ones. */
  readonly names: readonly EngineSourceName[];
  readonly of: (sourceId: string) => ProvidedSource | undefined;
}
export function engineSourceIndex(revision: unknown): EngineSourceIndex {
  let declared: ReadonlyMap<string, ProvidedSource> | undefined;
  let names: readonly EngineSourceName[] | undefined;
  const all = () =>
    (declared ??= new Map(
      engineSources(revision).map((source) => [source.sourceId, source]),
    ));
  const worked = new Map<string, ProvidedSource | undefined>();
  const named = (sourceId: string): ProvidedSource | undefined => {
    for (const provider of providers.values()) {
      const one = provider.named?.(revision, sourceId);
      if (!one) continue;
      const problem = sourceProblem(one);
      if (problem !== null)
        throw new Error(`Engine source ${sourceId} ${problem}`);
      return { ...one, provider: provider.provider };
    }
    return undefined;
  };
  return {
    get names() {
      return (names ??= [
        ...[...all().values()].map(({ sourceId, label, row }) => ({
          sourceId,
          label,
          row,
        })),
        ...[...providers.values()].flatMap(
          (provider) => provider.names?.(revision) ?? [],
        ),
      ]);
    },
    of(sourceId) {
      const own = all().get(sourceId);
      if (own) return own;
      if (!worked.has(sourceId)) worked.set(sourceId, named(sourceId));
      return worked.get(sourceId);
    },
  };
}
