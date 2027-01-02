/**
 * ENGINE-SOURCES: what an engine lets every block LIST. The fourth and last
 * shared catalogue between engines and blocks. `rows-taken.ts` is no fifth: it
 * is the part of the step catalogue for a type on whose new rows no step
 * follows (what an engine says of the rows it reads).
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
 * An engine declares, in its own module, three things:
 *
 * - a FIGURE: one value beside each record of a type (what is left to pay);
 * - a SOURCE: rows of its own (one posted line, one stage that is due), each
 *   of which may stand for a record;
 * - a QUESTION (OUTSIDE-1-B1): one yes or no for each thing it is GIVEN and
 *   nobody saved. It is no source: no list, report, file, workflow or record
 *   page is ever offered one. A block that asks (“Try it”) takes any of them.
 *
 * The declaration is computed from the package revision's own bindings, as
 * `engine-facts.ts` does. It stands in no design and in no release: what a
 * change takes over of it is written into that change when it is drafted
 * (`engine-written.ts`), and a page reads what is declared today beside its
 * release (`engines-in-use.ts`). So labels, order, options, limits and entries
 * may change here at any time; a list keeps what it was made with, and what is
 * gone is not shown. An ID never comes to mean another kind of value: that is a
 * new ID. The reading half, keyed by the same `provider`, is
 * `packages/postgres-provider/src/engine-source-reads.ts`.
 *
 * What a reader may rely on, and an engine has to keep:
 *
 * 1. No reader names an engine. It takes an ID out of a stored design, looks it
 *    up here and works by the declared type, unit, rights and limits alone.
 * 2. One read answers in one snapshot of the database, for the companies it is
 *    asked for: one, or several where the source says it takes several. Each
 *    company has its own day, and with several every row says whose it is.
 * 3. A person who may not read all that `rests` names is given neither the
 *    values nor their name, their count, or a view that goes by them.
 * 4. More rows than `limits.rows` is a refusal in words. A part is never given
 *    as the whole.
 * 5. An amount is never added up over two currencies, nor a quantity over two
 *    units.
 * 6. It can be asked for LESS than a company: the figure of some records, some
 *    rows, or the rows of one record, party or account (`narrowedBy`). That
 *    answers the same as the whole read does for them, and only that much is
 *    worked out and counted against the limit.
 * 7. An ACT on a row stands on the row itself, `EngineRowRef`: the source by its
 *    ID, the row, and the version that was shown. `standsFor` only says which
 *    page opens from it: a time entry is corrected, not the job it is on.
 */
import type { StepAsk, StepAskLines } from './asked-shape.js';
import type { Condition } from './condition.js';
import { compareCodeUnits } from './diagnostics.js';
import { sourceFormProblem, type SourceForm } from './source-forms.js';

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
  /** A record: its type and its ID; `title` is the column that holds what it is
   * called. */
  | {
      readonly kind: 'record';
      readonly typeIds: readonly string[];
      readonly title?: EngineColumnRef;
      /** REPORT-TWO-1: where the title says both, the columns that hold its
       * name alone and its code: another list may know it by either. */
      readonly name?: EngineColumnRef;
      readonly code?: EngineColumnRef;
    }
  /** The page of the staff sign-in where a person confirms an act on this row:
   * its path, `/page#values`. A reader draws it as a link that says `label`;
   * opening it does nothing yet, and nothing goes by it. With `here` it is an
   * address of this application itself, `/?name=value` or `/page?values`. */
  | { readonly kind: 'page'; readonly label: string; readonly here?: true };

export interface EngineOption {
  readonly optionId: string;
  readonly label: string;
  /** It is said of the person looking alone ("Waits for you"): a view that asks
   * for it says whom it is about, as a link that names them does. */
  readonly ofViewer?: true;
  /** AI-SEND-1: a row with this value is only opened: what a button beside it
   * says, where its company left it the word that the step has by itself. */
  readonly opens?: string;
}
/** Another column of the same row. For a figure, its companion value. */
export interface EngineColumnRef {
  readonly columnId: string;
}

/**
 * What a person must be allowed before any of it is told, asked in the company
 * a row belongs to. An engine lists everything its answer gives away: days late
 * that are told only while something is left to pay tell who has paid.
 */
export interface EngineRests {
  /** Lists, each asked as whoever opens that list is. A person kept to their
   * own records is given the rows of those alone. */
  readonly queryIds: readonly string[];
  /** Of these lists, the ones whose every record counts (the days a company is
   * closed): whoever is kept to their own is told nothing. */
  readonly wholeQueryIds?: readonly string[];
  /** Queries that only have to be this person's to ask, because the engine reads
   * through them itself: the lines of one record, one document. */
  readonly readQueryIds?: readonly string[];
  /** RECORD-TREE-1: lists that every company shares, each asked as a whole and
   * for no company: a tick, a name or a right in one company is not enough. */
  readonly sharedQueryIds?: readonly string[];
  /** Fields; one kept from the person withholds what rests on it. */
  readonly fieldIds: readonly string[];
  /** Links it is reached by, each with the list of the type it starts at. A
   * role that opens a customer by a tick alone is not told where a link leads
   * that the company added to it (`role-choices.ts`). */
  readonly links?: readonly {
    readonly queryId: string;
    readonly relationId: string;
  }[];
  /** Fields that only name a row: one kept from the person is left out of the
   * name, and the rest is told. */
  readonly nameFieldIds?: readonly string[];
  /** Lists of which only what a record is called is told: the customer beside a
   * job. Whoever may see names there is told, as beside a link. */
  readonly names?: readonly {
    readonly queryId: string;
    readonly fieldIds: readonly string[];
  }[];
  /** Acts: only who may do them is told ("may send", "may decide"). */
  readonly operationIds?: readonly string[];
  /** LOOK-ONLY-1: rights to read alone. Whoever holds one is told without being
   * allowed the acts of `operationIds`; it is asked in their place, never
   * beside another member. */
  readonly readBy?: readonly string[];
  /** Permissions of the platform that are no act of the design (sending a
   * customer a link). */
  readonly permissionIds?: readonly string[];
}

/** The lists of which every record counts: who is kept to their own is told
 * nothing of it. */
export const wholeLists = (queryIds: readonly string[]): EngineRests => ({
  queryIds,
  wholeQueryIds: queryIds,
  fieldIds: [],
});

/** BATCH-284: every member of what several things rest on, as one. A member that
 * is added to `EngineRests` and not here does not compile: one left out would
 * tell somebody what they may not read. */
export function restsTogether(all: readonly EngineRests[]): EngineRests {
  const every = <T>(of: (rests: EngineRests) => readonly T[] | undefined) =>
    [
      ...new Map(
        all
          .flatMap((rests) => of(rests) ?? [])
          .map((one) => [JSON.stringify(one), one] as const),
      ),
    ]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, one]) => one);
  const { queryIds, fieldIds, ...rest } = {
    queryIds: every((one) => one.queryIds),
    fieldIds: every((one) => one.fieldIds),
    wholeQueryIds: every((one) => one.wholeQueryIds),
    readQueryIds: every((one) => one.readQueryIds),
    sharedQueryIds: every((one) => one.sharedQueryIds),
    links: every((one) => one.links),
    nameFieldIds: every((one) => one.nameFieldIds),
    names: every((one) => one.names),
    operationIds: every((one) => one.operationIds),
    // It stands for the acts of its own part alone: together with another
    // part that asks an act, it would open that one's acts too.
    readBy: every((one) =>
      all.every(
        (other) =>
          !other.operationIds?.length ||
          JSON.stringify(other.readBy ?? []) ===
            JSON.stringify(one.readBy ?? []),
      )
        ? one.readBy
        : [],
    ),
    permissionIds: every((one) => one.permissionIds),
  } satisfies { readonly [K in keyof Required<EngineRests>]: EngineRests[K] };
  return {
    queryIds,
    fieldIds,
    ...Object.fromEntries(
      Object.entries(rest).filter(([, ids]) => ids.length > 0),
    ),
  };
}
/** By every member, the lists it names; held to all of them as above. */
const LISTS_OF = {
  queryIds: (rests) => rests.queryIds,
  wholeQueryIds: (rests) => rests.wholeQueryIds ?? [],
  readQueryIds: (rests) => rests.readQueryIds ?? [],
  sharedQueryIds: (rests) => rests.sharedQueryIds ?? [],
  names: (rests) => (rests.names ?? []).map(({ queryId }) => queryId),
  links: (rests) => (rests.links ?? []).map(({ queryId }) => queryId),
  fieldIds: () => [],
  nameFieldIds: () => [],
  operationIds: () => [],
  readBy: () => [],
  permissionIds: () => [],
} satisfies {
  readonly [K in keyof Required<EngineRests>]: (
    rests: EngineRests,
  ) => readonly string[];
};
/** Every list of which something is told: opened, read through or named. */
export const listsTold = (rests: EngineRests): readonly string[] => [
  ...new Set(Object.values(LISTS_OF).flatMap((of) => of(rests))),
];

const standingIds = new WeakMap<
  object,
  Readonly<Record<string, ReadonlySet<string>>>
>();
/** What stands in a design and is in use, by what it is. */
function idsStanding(
  revision: object,
): Readonly<Record<string, ReadonlySet<string>>> {
  const known = standingIds.get(revision);
  if (known) return known;
  type Row = Readonly<Record<string, unknown>>;
  const rows = (key: string): readonly Row[] => {
    const found = (revision as Row)[key];
    return Array.isArray(found) ? (found as Row[]) : [];
  };
  const active = (key: string, id: string) =>
    rows(key).flatMap((one) =>
      one.lifecycle === 'retired' ? [] : [String(one[id])],
    );
  const fields = new Set(rows('fields').map((one) => String(one.fieldId)));
  const found = {
    queries: new Set(active('queries', 'queryId')),
    relations: new Set(active('relations', 'relationId')),
    operations: new Set(active('operations', 'operationId')),
    permissions: new Set(active('permissions', 'permissionId')),
    fields: new Set([
      ...active('fields', 'fieldId'),
      // A stage, or a figure that is worked out, stands where a list reads it.
      ...active('calculatedDisplayFields', 'fieldId'),
      ...rows('queries').flatMap((query) =>
        query.lifecycle === 'retired' || !Array.isArray(query.selections)
          ? []
          : (query.selections as readonly Row[]).flatMap(({ field }) => {
              const id = String((field as Row | undefined)?.targetId);
              return fields.has(id) ? [] : [id];
            }),
      ),
    ]),
  };
  standingIds.set(revision, found);
  return found;
}
/**
 * YEAR-SLIPS-1: whether everything these rights name still stands in a design.
 * To ask a right to a field or a link that is gone is no question at all: what
 * nobody hides counts as allowed. So whoever kept rights asks this first. What
 * is no part of any design, a permission of the platform, always stands.
 */
export function restsStand(revision: unknown, rests: EngineRests): boolean {
  if (typeof revision !== 'object' || revision === null) return false;
  const ids = idsStanding(revision);
  const spaces = new Set(
    [...ids.queries!, ...ids.permissions!].map((id) => id.split(':')[0]),
  );
  const own = (id: string) => spaces.has(id.split(':')[0]);
  return (
    listsTold(rests).every((id) => ids.queries!.has(id)) &&
    [
      ...rests.fieldIds,
      ...(rests.nameFieldIds ?? []),
      ...(rests.names ?? []).flatMap(({ fieldIds }) => fieldIds),
    ].every((id) => ids.fields!.has(id)) &&
    (rests.links ?? []).every(({ relationId }) =>
      ids.relations!.has(relationId),
    ) &&
    (rests.operationIds ?? []).every(
      (id) => !own(id) || ids.operations!.has(id),
    ) &&
    (rests.permissionIds ?? []).every(
      (id) => !own(id) || ids.permissions!.has(id),
    )
  );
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
  /** The text of `beside` that is read under the value, or in its place where
   * there is none: why, or what of it is what. */
  readonly note?: EngineColumnRef;
  /** What it says, as the end of “… is”, for whoever approves showing it. */
  readonly about?: string;
  readonly rests: EngineRests;
  /** The engine itself is asked whether this person may have it, for rights that
   * `rests` cannot say (`EngineSourceReader.mayFigure`). */
  readonly judged?: true;
  /**
   * `every`: known for every record of the company at once, so a view may
   * compare, sort and add it up. `shown`: worked out for the records of one
   * page only; it can be shown and nothing else, and a reader refuses the rest.
   */
  readonly known: 'every' | 'shown';
  /** RECORD-TREE-5: the same thing counts in the figures of several records (what
   * is in an engine is in its machine too), or one of them is not told and says
   * why. So nobody adds this figure up over records; it is compared and sorted. */
  readonly overlaps?: true;
  /** What only the provider's own reader needs again. No block looks into it. */
  readonly detail?: unknown;
  /** `now`, or as it stood at the end of a day that is asked for. */
  readonly speaksOf: 'now' | 'day';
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
  /** Beyond the source's own `rests`. Without it the column is "not shown to
   * you", never empty or 0.00, and nothing may go by it. */
  readonly rests?: EngineRests;
  /** Worked out for the rows of one page only (`EngineSourceReader.shown`):
   * nothing compares it, sorts by it or adds it up. */
  readonly known?: 'shown';
}

/**
 * A list its engine suggests, as a company would save it: ordinary design, with
 * no wire back to the engine. The company takes it over and changes it.
 */
export interface ReadySourceList {
  readonly label: string;
  readonly views: readonly {
    readonly label: string;
    readonly columns: readonly string[];
    readonly sort?: readonly {
      readonly column: string;
      readonly direction: 'ascending' | 'descending';
    }[];
    readonly conditions?: Condition;
    readonly totals?: readonly string[];
    /** The words it tells whom its condition is about (`notice-source.ts`). */
    readonly tells?: string;
  }[];
  /** TICK-ACT-1: its buttons, by the kind of act in `step-catalog.ts`: over its
   * ticked rows, or above the list where the act is on the whole of it and
   * beside each row where it is on a row. One whose
   * act the design does not have is left out. */
  readonly buttons?: readonly {
    readonly label: string;
    readonly does: string;
    /** Of ticked rows; without it the button stands where its act is. */
    readonly together?: 'all' | 'each';
    /** Fields the person fills in once for all rows, or in each. */
    readonly asksOnce?: readonly string[];
    readonly asksInRow?: readonly string[];
  }[];
}

/** The sentence of `untold` or `elsewhere`; none where there is nothing to say. */
export const untoldWords = (
  { one, many }: NonNullable<EngineSourceDeclaration['untold']>,
  count: number,
): string | null =>
  count === 0 ? null : `${String(count)} ${count === 1 ? one : many}.`;

/** Said of a list whose engine gives the newest rows of more than it holds. */
export const onlyNewestWords = (rows: number): string =>
  `There are more than ${rows.toLocaleString('en-US')} in these days. Only the newest ${rows.toLocaleString('en-US')} are here, and only these are counted and searched; the older ones are not shown.`;

export interface EngineSourceChoice {
  readonly choiceId: string;
  /** What is chosen, as the start of a sentence its answers end: "Goods count". */
  readonly label: string;
  /** What stands beside it for whoever chooses. */
  readonly words: string;
  readonly options: readonly EngineOption[];
}

/** Rows of an engine's own. */
export interface EngineSourceDeclaration {
  readonly sourceId: string;
  readonly label: string;
  /** What ONE row is, as a sentence ("One line of a posted entry."). */
  readonly row: string;
  /** SOURCES-MORE-1: rows this person may act on, but not see, because they may
   * not open what the row stands for. The list says how many, in these words,
   * and nothing else of them; whoever reads the source counts them. */
  readonly untold?: { readonly one: string; readonly many: string };
  /** What is this person's and no row of the list in its company: on a record
   * every company shares, or in another company. The list says how many, in
   * these words, which also say where they are named. */
  readonly elsewhere?: { readonly one: string; readonly many: string };
  /** TICK-ACT-1: how its figures come about and what they leave out, for whoever
   * reads a list over it. */
  readonly explains?: string;
  readonly columns: readonly EngineColumnDeclaration[];
  /**
   * The column, of kind `record`, that names the record a row stands for: its
   * page opens from the row, and an action on a row acts on it. Without one a
   * row is only read.
   */
  readonly standsFor?: EngineColumnRef;
  /** BANK-MATCH-1: many of its rows stand for one record (the lines of the bank,
   * for their company), and an act is on the row: each has a box of its own and
   * is done by itself. Without it two rows of one record are one box. Its rows
   * are known by a UUID. */
  readonly eachRow?: true;
  /** EXPLAIN-1: the column, of kind `record`, that names what a row came from,
   * where it stands for no record itself: it says what the row is called. */
  readonly cameFrom?: EngineColumnRef;
  /** BOOKS-ASK-1: each row IS a record of this type, and the row's own ID is the
   * record's: no column names it. */
  readonly rowOf?: string;
  /** TICK-ACT-1: a yes-or-no column. No act over ticked rows takes a row that
   * says no here: it has no box, and another column says why. */
  readonly actsWhen?: EngineColumnRef;
  /** TICK-ACT-1: acts take the rows with one value here in the source's own
   * order, and once one of them is not done, those after it wait. */
  readonly inTurn?: EngineColumnRef;
  /**
   * The parts its rows come from, each with rights of its own. A part the
   * person may not read is left out whole, and only that something is left out
   * is said, never what. With one part that is withheld the source is refused.
   */
  readonly parts: readonly {
    readonly partId: string;
    readonly label: string;
    readonly rests: EngineRests;
    /** ASK-PERSON-1: its rows are put to the person looking, by name, and its
     * engine tells nobody else of them. So they rest on no list, and nobody is
     * kept from what is asked of themselves. */
    readonly toViewer?: true;
  }[];
  /** ASK-PERSON-1: lists by which a page over it may say in which company it is,
   * where its parts rest on none. Nobody's right to them is asked for it. */
  readonly companyBy?: readonly string[];
  /** The time it speaks of: now, as at the end of a day, or over a period (an
   * opening figure is then a column of its own). */
  readonly speaksOf: 'now' | 'day' | 'period';
  /**
   * Rows that grow for good: those of the last `days` days by the day (or the
   * moment) in `column`, today with them, are its rows. A list says another
   * number, up to `most`, and every list, file and card says how far back it
   * goes. The engine is given it as `period`; without this it has no end.
   */
  readonly reaches?: {
    readonly column: EngineColumnRef;
    readonly days: number;
    readonly most: number;
  };
  /** Whether one read may be of several companies. What is taken out between
   * them cannot come from one-company reads added up. */
  readonly companies: 'one' | 'several';
  /** `mine`: only what is the person's own. The reader takes the person from the
   * signed-in session, never from a request. */
  readonly rows?: 'mine';
  /** CHAT-BLOCK-1: its rows have the form of a talk, of things that run, or of
   * things to tick off (`source-forms.ts`): a part of a page may show them so. */
  readonly form?: SourceForm;
  /** Lists it suggests; Customize offers them, nothing appears by itself. */
  readonly ready?: readonly ReadySourceList[];
  /** The engine itself leaves out, in its statement, each row this person may
   * not have, so that a count and a page agree. */
  readonly judged?: true;
  /** CLOSE-LIST-1: beside `judged`: it gives a person all its rows or refuses, and
   * never leaves one out in silence. Only then does "it is empty" say anything. */
  readonly tellsAll?: true;
  /** RECORD-PARTS-1: it answers for one record and lists none, so it stands in a
   * part of that record's page and is offered for no list and no report. */
  readonly ofOneRecord?: true;
  /**
   * FIND-AND-NOTICE-1: its rows are what the words typed into the list's own
   * search box find: the engine is given the words, the list does not compare
   * them again, and without any there is no row. The search on every page leads
   * to the first list over such a source that this person may open. What it says
   * of its answer (`said`) stands above the rows.
   */
  readonly answersText?: true;
  /** LOT-TRACE-1: of such a source: it answers one kind of word only (a number),
   * so the search on every page is not led to it. */
  readonly ownWords?: true;
  /** FIND-AND-NOTICE-1: its rows call for the person looking, so every page says
   * how many there are and leads to the first list over it. */
  readonly calls?: true;
  /** BATCH-284: its engine works the rows out in a step of its own (`prepare`),
   * apart from the snapshot of the block that shows them. A company's query, all
   * of whose reads stand in one snapshot, is not offered it. */
  readonly ownStep?: true;
  /** The columns one read can be narrowed by: its record, party or account. */
  readonly narrowedBy?: readonly string[];
  /**
   * BOOKS-REPORT-1: the source of kind `day` that says where these movements
   * stood at the end of a day, with columns of the same IDs. It is read apart
   * from the movements, so that a start, a movement and an end check each
   * other. Only for a source that speaks of a period.
   */
  readonly stoodAt?: string;
  /** BOOKS-REPORT-1: what a reader may ask for beside the time ("Also records
   * without a day"); the engine finds `yes` under its ID in `answers`. */
  readonly asks?: readonly { readonly askId: string; readonly label: string }[];
  /**
   * CASH-BASIS-1: what a report over it has to say once, when it is made: which
   * of these answers its figures go by. It is saved with that report, there is
   * no default, and a report that does not say is refused in words. The engine
   * finds the answer under the choice's ID in `chosen`.
   */
  readonly chooses?: readonly EngineSourceChoice[];
  /** BOOKS-REPORT-1: what only the provider's own reader needs again, kept with
   * the design that chose the source. No block looks into it. */
  readonly detail?: Readonly<Record<string, unknown>>;
  /**
   * BANK-RULES-1: what its rows ARE, so that a company may say what is made of
   * one (`row-rule.ts`). The row's own ID is then a lasting key of that thing: a
   * thing that two sources list is one under both, and is booked once. A source
   * that says nothing here carries no rule.
   */
  readonly carries?: {
    /** One name for the thing, whichever source shows it. */
    readonly thing: string;
    /** What one is called in a sentence: "line". */
    readonly called: string;
    readonly day?: EngineColumnRef;
    /** Its amount; below nothing it goes out, above nothing it comes in. */
    readonly amount?: EngineColumnRef;
    /** The words a person knows it by. */
    readonly words?: EngineColumnRef;
    /** The number of the account of the books it stands on. */
    readonly account?: EngineColumnRef;
    /** What it is done with when this column has this value. */
    readonly done?: EngineColumnRef & { readonly value: string };
  };
  /** BOOKS-EASE-1: the fields of record types that hold a value of a column of
   * it as plain text (the account number of a line that is posted), found by what
   * the design declares. A form lets a person pick it, by what `says` tells. */
  readonly fills?: readonly {
    readonly fieldIds: readonly string[];
    readonly pick: EngineSourcePick;
  }[];
  /** Rows with the same value here belong together (one entry of the books). */
  readonly together?: EngineColumnRef & {
    /** What a reader calls such a bundle, where the column's own name does not say it. */
    readonly named?: string;
    /** Where such a bundle can be several of something (two entries of one act):
     * the column that tells them apart. What only passes between them, and comes
     * to nothing, is then no place the money went to. */
    readonly several?: string;
  };
  /** The column that names, by its `together`, what a row takes back. */
  readonly takesBack?: EngineColumnRef & {
    /** EXPLAIN-1: columns in which such a row is like the one it takes back; its
     * figure is the opposite. The books say that it does, not which one. */
    readonly alike?: readonly string[];
  };
  /** The columns the rows stand in order by; the row's own ID ends every
   * order, so two reads of the same rows never differ. */
  readonly order: readonly {
    readonly columnId: string;
    readonly direction: 'ascending' | 'descending';
  }[];
  /**
   * RECORD-PARTS-1: the ways on from its rows, each to a page that exists; going
   * there does nothing by itself (an act is an entry of `step-catalog.ts`). A
   * company gives them its own words, orders them and takes them off.
   */
  readonly ways?: readonly {
    readonly wayId: string;
    readonly label: string;
  }[];
  /**
   * RECORD-PARTS-1: it warns of something no press says yet, so a company may
   * name and move it but not take it off a page, nor hide it by a condition.
   * The sentence tells why. The day a press says it, this goes.
   */
  readonly stays?: string;
  readonly limits: EngineLimits;
}

/** BOOKS-EASE-1: how one row of a source is picked for an answer: which column
 * the answer is, what a person reads, and which rows are offered. */
export interface EngineSourcePick {
  /** The column that is the answer; without it the row's own ID. */
  readonly answer?: string;
  /** The columns a person knows it by, in this order: "1010", "Bank". */
  readonly says: readonly string[];
  /** What stands beside it, where the person may see it. */
  readonly beside?: readonly string[];
  /** The money that ticked rows are added up by. */
  readonly amount?: string;
  /** Only rows with one of these values in a column. */
  readonly only?: Readonly<Record<string, readonly string[]>>;
}

/** BOOKS-EASE-1: the rows a question or a field is picked from. */
export type AskList = EngineSourcePick & {
  readonly sourceId: string;
  /** The question whose answer is the company it is read in, where that is not
   * the company of the form. */
  readonly company?: string;
};

export interface EngineLimits {
  /** The most rows (of a figure: records) one read works out, after it was
   * narrowed and after its day or period. */
  readonly rows: number;
  /** The most rows a page may have that shows it, where each costs a read. */
  readonly page?: number;
}

/** Ten years: the furthest any source goes back. */
export const MOST_DAYS_BACK = 3_660;

/** A row an act stands on. The version changes whenever the row does: a yes
 * compares it with what was shown. */
export interface EngineRowRef {
  readonly row: string;
  readonly rowId: string;
  readonly version?: string;
}
/** Less than a whole company. */
export interface EngineOnly {
  readonly rowIds?: readonly string[];
  readonly by?: {
    readonly columnId: string;
    readonly values: readonly string[];
  };
}

/** What a question asks: as a button does, and of a record also which type. */
export type EngineGivenAsk = StepAsk & {
  /** Of an ask for a record, and of no other: the type it is one of. */
  readonly ofType?: string;
  /** Of an ask that is said once: the sentence at its box when the engine
   * cannot take what stands in it. An engine names the box, never the words. */
  readonly refused?: string;
};
/**
 * OUTSIDE-1-B1: a question an engine answers about what it is given. Every one
 * there is stands in the one list of `engineQuestions`, a row for each; nothing
 * else can be asked. It answers yes or no for each line and can say neither. No
 * number, name or reason belongs to an answer: what an engine counted stays with it.
 * OUTSIDE-1-B2: one with `amount` answers an amount of money for each line instead,
 * and why there is none. That too an engine names by a key; the words stand here.
 */
export interface EngineQuestionDeclaration {
  readonly questionId: string;
  /** What is asked, for whoever chooses it and as the heading above it. */
  readonly label: string;
  /** What a yes means and what it does not, as one sentence. */
  readonly about: string;
  readonly given: {
    /** Said once, for all lines. */
    readonly once: readonly EngineGivenAsk[];
    /** Said of each line. */
    readonly each: Omit<StepAskLines, 'asks'> & {
      readonly asks: readonly EngineGivenAsk[];
    };
  };
  /** The ask of a line, a quantity, that says how many: empty is one. Lines that
   * differ in nothing else are one question about them all together. */
  readonly howMany?: string;
  /** It answers amounts. Each line is asked for itself then: two of one kind are
   * two amounts, which are added. */
  readonly amount?: {
    /** What every amount is, said beside it: “before tax”. */
    readonly beside: string;
    /** Why there is none, by key: a sentence that tells no name and no figure. */
    readonly whys: Readonly<Record<string, string>>;
    /** What is so of an amount, by key. */
    readonly also: Readonly<Record<string, string>>;
  };
  /** What a person must be allowed before it is on their page at all. Every
   * record that is named is asked about beside it. */
  readonly rests: EngineRests;
}
export type EngineAnswer = 'yes' | 'no';
export type EngineAmountAnswer =
  | {
      /** Exact, with two decimals; a real nothing is 0.00. */
      readonly amount: string;
      readonly currency: string;
      readonly also?: readonly string[];
    }
  | { readonly why: string };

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
  /** Whether the source is of the company's own making, such as its lists:
   * what it needs is then the company's to keep, as for any other report. */
  ofCompany?(sourceId: string): boolean;
  figures?(revision: unknown): readonly EngineFigureDeclaration[];
  sources?(revision: unknown): readonly EngineSourceDeclaration[];
  questions?(revision: unknown): readonly EngineQuestionDeclaration[];
  /** CHAT-BLOCK-1: one of its sources has a form. Who only wants those asks no
   * other provider, so a design is not walked by all of them for it. */
  readonly formed?: true;
}

/**
 * What is kept from a person, with the figures that go by it: an amount without
 * its currency, or a quantity without its unit, would tell half of what is kept,
 * and two currencies would be added together. A currency all of whose amounts
 * are kept goes with them. For a list and for a report.
 */
export function keptWithTheirUnits(
  columns: readonly EngineColumnDeclaration[],
  kept: ReadonlySet<string>,
): ReadonlySet<string> {
  const all = new Set(kept);
  const besideOf = ({ value }: EngineColumnDeclaration) => {
    const beside =
      value.kind === 'money'
        ? value.currency
        : value.kind === 'quantity'
          ? value.unit
          : null;
    return typeof beside === 'object' ? beside?.columnId : undefined;
  };
  for (const column of columns) {
    const beside = besideOf(column);
    if (beside !== undefined && all.has(beside)) all.add(column.columnId);
  }
  for (const { columnId } of columns) {
    const amounts = columns.filter((column) => besideOf(column) === columnId);
    if (amounts.length && amounts.every((one) => all.has(one.columnId)))
      all.add(columnId);
  }
  return all;
}

/** The one sentence for every list, report, card, file and page that tells a
 * person only a part of the whole, because the rest is not theirs to see. It
 * never says what is left out. */
export const NOT_ALL_SHOWN = 'Not everything is shown to you';
/** The same where figures are added up. */
export const NOT_ALL_COUNTED = `${NOT_ALL_SHOWN}. Something else can count here too: you may not see all it is worked out from.`;

/** EXPLAIN-1: of parts whose engine keeps nothing here yet, such as books that
 * have not started: nothing is missing, and trying again would not help. */
export const nothingYetWords = (parts: readonly string[]): string =>
  `There is nothing to ask here yet: ${parts.join(', ')}. What this goes by has not begun in this company.`;

/** A declaration, and the provider whose reading half answers it. */
export type ProvidedFigure = EngineFigureDeclaration & {
  readonly provider: string;
};
export type ProvidedSource = EngineSourceDeclaration & {
  readonly provider: string;
};

export type ProvidedQuestion = EngineQuestionDeclaration & {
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

/**
 * BANK-LINK-1: sources of which the engine tells a person some rows, beside the
 * records that a view tells of (`notice-source.ts`): one row, one notice, for as long
 * as it is so. The reading half says of whom and when (`EngineSourceReader.tells`); a
 * company turns it on by keeping a list of that source, and nobody else is told.
 */
const telling = new Set<string>();
export const registerTellingSource = (sourceId: string): void => {
  telling.add(sourceId);
};
export const sourceTells = (sourceId: string): boolean => telling.has(sourceId);

/** Every provider there is, for a test that none is left out of what holds for
 * all of them. */
export const engineProviderKeys = (): readonly string[] =>
  [...providers.keys()].sort(compareCodeUnits);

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
      [value.name, value.code].some(
        (one) => one && byId.get(one.columnId)?.value.kind !== 'text',
      )
    )
      return `${columnId} is called by a text column that is not there`;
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
  if (
    figure.note &&
    figure.beside?.find(({ columnId }) => columnId === figure.note!.columnId)
      ?.value.kind !== 'text'
  )
    return 'has a note that is no text beside it';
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
  const { parts, columns, standsFor, order } = source;
  if (
    parts.length === 0 ||
    !distinct(parts.map(({ partId }) => partId)) ||
    // START-1: a source whose engine asks who may be told of each row may rest on
    // no list: what it tells is of no record type. So may one that asks other
    // lists, each by its own rights, for what is the person's own, and a part
    // that is told to the person looking alone.
    (!source.judged &&
      source.rows !== 'mine' &&
      parts.some(({ rests, toViewer }) => !rests.queryIds.length && !toViewer))
  )
    return 'rests on no right';
  const kindOf = (columnId: string) =>
    columns.find((column) => column.columnId === columnId)?.value.kind;
  if (
    [standsFor, source.cameFrom].some(
      (one) => one && kindOf(one.columnId) !== 'record',
    )
  )
    return 'stands for a record that no column names';
  if (source.actsWhen && kindOf(source.actsWhen.columnId) !== 'yesNo')
    return 'keeps acts from rows by a column that says neither yes nor no';
  if (source.inTurn && kindOf(source.inTurn.columnId) === undefined)
    return 'has turns by a column it does not have';
  if (order.some(({ columnId }) => kindOf(columnId) === undefined))
    return 'is ordered by a column it does not have';
  const { reaches } = source;
  if (
    reaches &&
    (!['date', 'instant'].includes(String(kindOf(reaches.column.columnId))) ||
      !Number.isSafeInteger(reaches.days) ||
      !Number.isSafeInteger(reaches.most) ||
      reaches.days < 1 ||
      reaches.days > reaches.most ||
      reaches.most > MOST_DAYS_BACK)
  )
    return 'reaches back by no day, or by no number of days';
  if (
    [
      ...(source.narrowedBy ?? []),
      ...[source.together, source.takesBack].flatMap((one) =>
        one ? [one.columnId] : [],
      ),
      ...(source.together?.several ? [source.together.several] : []),
    ].some((columnId) => kindOf(columnId) === undefined)
  )
    return 'is narrowed or held together by a column it does not have';
  if (source.stoodAt !== undefined && source.speaksOf !== 'period')
    return 'speaks of no period, so it did not stand anywhere';
  if (source.asks && !distinct(source.asks.map(({ askId }) => askId)))
    return 'can be asked for the same thing twice';
  if (
    source.chooses &&
    (!distinct(source.chooses.map(({ choiceId }) => choiceId)) ||
      source.chooses.some(
        ({ choiceId, options }) =>
          !sound(choiceId) ||
          // One answer is still said by whoever makes the report.
          options.length < 1 ||
          !distinct(options.map(({ optionId }) => optionId)),
      ))
  )
    return 'offers a choice that is none, or one twice';
  const { carries } = source;
  if (
    carries &&
    ((carries.day && kindOf(carries.day.columnId) !== 'date') ||
      (carries.amount && kindOf(carries.amount.columnId) !== 'money') ||
      [carries.words, carries.account, carries.done].some(
        (one) => one && kindOf(one.columnId) === undefined,
      ))
  )
    return 'says what its rows are by a column it does not have';
  if (
    order.some(
      ({ columnId }) =>
        columns.find((column) => column.columnId === columnId)?.known ===
        'shown',
    )
  )
    return 'is ordered by a column that is known for one page only';
  const form =
    source.form && sourceFormProblem(source.form, columns, source.narrowedBy);
  if (form) return form;
  return limitProblem(source.limits) ?? columnsProblem(columns);
}

/** What a page can ask in its address: nothing that has choices to offer, and
 * neither a key nor a file. A new kind of ask is none of these until it is
 * written here. */
const ON_A_PAGE: ReadonlySet<StepAsk['type']> = new Set([
  'amount',
  'day',
  'minute',
  'quantity',
  'record',
  'text',
  'yesNo',
]);
/** Why a question is not well formed, or null. */
export function questionProblem({
  questionId,
  given: { once, each },
  howMany,
  rests,
}: EngineQuestionDeclaration): string | null {
  if (!sound(questionId)) return 'has no canonical ID';
  if (listsTold(rests).length === 0) return 'rests on no right';
  const asks = [...once, ...each.asks];
  // The names stand in an address, a line's behind its number.
  if (
    !distinct([...once.map(({ id }) => id), each.id]) ||
    !distinct(each.asks.map(({ id }) => id)) ||
    [each, ...asks].some(({ id }) => !/^[a-z][a-zA-Z0-9]{0,39}$/u.test(id))
  )
    return 'asks for the same thing twice, or by no name';
  if (each.asks.length === 0 || !Number.isSafeInteger(each.most))
    return 'asks about no line';
  if (each.most < 1 || each.most > MOST_ASKED_LINES)
    return 'asks about too many lines at once';
  for (const { type, ofType, private: hidden, from, written } of asks) {
    if ((type === 'record') !== (ofType !== undefined))
      return 'asks for a record of no type';
    // What a page asks stands in its address, and it has no choices to offer.
    if (hidden || from || written || !ON_A_PAGE.has(type))
      return 'asks for what a page cannot ask';
  }
  if (
    howMany !== undefined &&
    each.asks.find(({ id }) => id === howMany)?.type !== 'quantity'
  )
    return 'counts by what is no quantity';
  return null;
}
/** The most lines one question is asked about: each costs a read. */
export const MOST_ASKED_LINES = 25;

/**
 * OUTSIDE-1-B1: every question that can be asked of ONE design, by its ID. The
 * one list there is: the form, the approver, the page and the reading half all
 * take a question from here. One that is not well formed is not there.
 */
export function engineQuestions(
  revision: unknown,
): ReadonlyMap<string, ProvidedQuestion> {
  const all = [...providers.values()]
    .flatMap(({ provider, questions }) =>
      (questions?.(revision) ?? []).map((one) => ({ ...one, provider })),
    )
    .sort((a, b) => compareCodeUnits(a.questionId, b.questionId));
  const found = new Map<string, ProvidedQuestion>();
  for (const one of all)
    if (!found.has(one.questionId) && questionProblem(one) === null)
      found.set(one.questionId, one);
  return found;
}

/**
 * Everything the engines of ONE design declare. Whoever looks at a design asks
 * for it once and hands it on: a provider walks the whole design, so asking for
 * each view, column or condition is what once made a change take minutes. It is
 * never kept beyond the change or the request that asked.
 */
const formedWell = (
  provider: EngineSourceProvider,
  source: EngineSourceDeclaration,
) => source.form === undefined || provider.formed === true;

/** CHAT-BLOCK-1: the sources of a design whose rows have a form, by their IDs:
 * what a page can show as a talk, by where it stands, or to tick off. */
export const formedSources = (
  revision: unknown,
): ReadonlyMap<string, ProvidedSource & { readonly form: SourceForm }> =>
  new Map(
    [...providers.values()]
      .filter(({ formed }) => formed)
      .flatMap((provider) =>
        (provider.sources?.(revision) ?? []).flatMap((source) =>
          source.form && sourceProblem(source) === null
            ? [{ ...source, form: source.form, provider: provider.provider }]
            : [],
        ),
      )
      .sort((a, b) => compareCodeUnits(a.sourceId, b.sourceId))
      .map((source) => [source.sourceId, source]),
  );
/** Whether a source stands on a page that is about no record: it is asked for
 * nothing but the person who looks and the company of the page. */
export const standsAnywhere = ({
  rows: whose,
  form,
}: Pick<EngineSourceDeclaration, 'rows' | 'form'>): boolean =>
  whose === 'mine' && form !== undefined;

export interface EngineCatalogue {
  readonly figures: ReadonlyMap<string, ProvidedFigure>;
  /** By record type, in the order of their IDs. */
  readonly figuresOf: ReadonlyMap<string, readonly ProvidedFigure[]>;
  readonly sources: ReadonlyMap<string, ProvidedSource>;
  /** Entries that are not well formed: they alone are missing. A test asserts
   * that no engine has any. */
  readonly problems: readonly string[];
}

export function engineCatalogue(
  revision: unknown,
  /** BANK-RULES-1: all but this provider, for itself: its rows say something of
   * the rows of the others, whichever those are. */
  without?: string,
): EngineCatalogue {
  const problems: string[] = [];
  const collected = <T extends { readonly label: string }>(
    what: string,
    read: (provider: EngineSourceProvider) => readonly T[] | undefined,
    idOf: (one: T) => string,
    problemOf: (one: T) => string | null,
  ) => {
    const found = new Map<string, T & { readonly provider: string }>();
    const all = [...providers.values()]
      .filter(({ provider }) => provider !== without)
      .flatMap((provider) =>
        (read(provider) ?? []).map((one) => ({
          ...one,
          provider: provider.provider,
        })),
      )
      // Code-point order: no locale is an input to a canonical contract.
      .sort((a, b) => compareCodeUnits(idOf(a), idOf(b)));
    for (const one of all) {
      const id = idOf(one);
      const problem = found.has(id) ? 'is declared twice' : problemOf(one);
      if (problem === null) found.set(id, one);
      else problems.push(`Engine ${what} ${id} ${problem}`);
    }
    return found;
  };
  const figures = collected(
    'figure',
    (provider) => provider.figures?.(revision),
    ({ figureId }) => figureId,
    figureProblem,
  );
  const sources = collected(
    'source',
    (provider) =>
      provider
        .sources?.(revision)
        .map((source) =>
          formedWell(provider, source) ? source : { ...source, parts: [] },
        ),
    ({ sourceId }) => sourceId,
    sourceProblem,
  );
  const figuresOf = new Map<string, ProvidedFigure[]>();
  for (const figure of figures.values())
    figuresOf.set(figure.ofTypeId, [
      ...(figuresOf.get(figure.ofTypeId) ?? []),
      figure,
    ]);
  return { figures, figuresOf, sources, problems };
}

/** The column, last part of its ID, that names the one record a source is asked
 * about (`sourceOfOneRecord`): it says nothing on that record's own page. */
export const ASKED_RECORD = ':column.of_record';
/** The columns that only say which record was asked for: never shown. */
const asked = ({ narrowedBy }: EngineSourceDeclaration) =>
  new Set(
    (narrowedBy ?? []).filter((columnId) => columnId.endsWith(ASKED_RECORD)),
  );

/** The columns of a source that a reader may show. */
export const shownColumns = (
  source: EngineSourceDeclaration,
): readonly EngineColumnDeclaration[] =>
  source.columns.filter(({ columnId }) => !asked(source).has(columnId));

/** The column a source that lists many records is narrowed by to one record of
 * a type; undefined where it cannot be. */
export const narrowsTo = (
  { columns, narrowedBy = [], speaksOf }: EngineSourceDeclaration,
  typeId: string,
): string | undefined =>
  speaksOf === 'now'
    ? columns.find(
        ({ columnId, value }) =>
          narrowedBy.includes(columnId) &&
          value.kind === 'record' &&
          value.typeIds.includes(typeId),
      )?.columnId
    : undefined;

/**
 * The sources that can tell of one record, by the record's type. It is given
 * the catalogue of a design and never asks for it again for a page.
 */
export function sourcesByRecordType({
  sources,
}: EngineCatalogue): ReadonlyMap<string, readonly ProvidedSource[]> {
  const byType = new Map<string, ProvidedSource[]>();
  for (const source of sources.values()) {
    const ids = new Set(source.speaksOf === 'now' ? source.narrowedBy : []);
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
/** Whether a company's own code can be handed ALL rows of a source: known now,
 * the same for whoever may read them all, as far back as they go, and read on
 * the snapshot of the other reads. A program would take a part for the whole. */
export const readsWhole = (source: EngineSourceDeclaration): boolean =>
  source.speaksOf === 'now' &&
  source.rows !== 'mine' &&
  !source.judged &&
  !source.reaches &&
  !source.ofOneRecord &&
  !source.ownStep;
/** The same of a figure: worked out for every record, not for one page. One that
 * `overlaps` may say beside a record why it has no value, or what is in it; a
 * program is not handed that, and would take the empty place for "none". */
export const figureReadsWhole = (figure: EngineFigureDeclaration): boolean =>
  figure.speaksOf === 'now' &&
  figure.known === 'every' &&
  !figure.judged &&
  !figure.overlaps;
/** What a report adds up is there without anybody typing. */
const reports = ({ ofOneRecord, answersText }: ProvidedSource) =>
  !ofOneRecord && !answersText;
/** The sources a report can be over: every one that lists rows by itself. */
export const reportable = (
  sources: EngineCatalogue['sources'],
): readonly ProvidedSource[] => [...sources.values()].filter(reports);
/** The sources a list can be over: what is known now. A day or a period is
 * asked by a report; a list asks for none, so its reader would have no answer. */
export const listable = (
  sources: EngineCatalogue['sources'],
): readonly ProvidedSource[] =>
  [...sources.values()].filter(
    ({ ofOneRecord, speaksOf }) => !ofOneRecord && speaksOf === 'now',
  );

/**
 * BOOKS-REPORT-1: the sources of ONE design for a form that names them all: the
 * engines' own out of its catalogue, and those a provider only names, each
 * worked out when it is chosen. It is handed on like the catalogue.
 */
export class EngineSourceIndex {
  readonly #revision: unknown;
  readonly #catalogue: () => EngineCatalogue;
  readonly #worked = new Map<string, ProvidedSource | undefined>();
  #read: EngineCatalogue | undefined;
  #names: readonly EngineSourceName[] | undefined;
  /** PARTS-2: how one company has a source; `undefined`: it has not got it. */
  #here: (source: ProvidedSource) => ProvidedSource | undefined = (one) => one;

  constructor(revision: unknown, catalogue: () => EngineCatalogue) {
    this.#revision = revision;
    this.#catalogue = catalogue;
  }
  /** PARTS-2: the same sources, each as `here` gives it back. */
  asIn(
    here: (source: ProvidedSource) => ProvidedSource | undefined,
  ): EngineSourceIndex {
    const one = new EngineSourceIndex(
      this.#revision,
      () => (this.#read ??= this.#catalogue()),
    );
    one.#here = here;
    one.#names = this.names.filter(({ sourceId }) => one.of(sourceId));
    return one;
  }
  #all() {
    return (this.#read ??= this.#catalogue()).sources;
  }
  /** Every source by name: the engines' own first, then the named ones. */
  get names(): readonly EngineSourceName[] {
    return (this.#names ??= [
      ...reportable(this.#all()).map(({ sourceId, label, row }) => ({
        sourceId,
        label,
        row,
      })),
      ...[...providers.values()].flatMap(
        (provider) => provider.names?.(this.#revision) ?? [],
      ),
    ]);
  }
  of(sourceId: string): ProvidedSource | undefined {
    if (!this.ofCompany(sourceId)) {
      const own = this.#all().get(sourceId);
      if (own && reports(own)) return this.#here(own);
    }
    if (!this.#worked.has(sourceId))
      this.#worked.set(sourceId, this.#named(sourceId));
    return this.#worked.get(sourceId);
  }
  /** FILE-SEARCH-1: one that is asked with typed words. No report is over it. */
  answering(sourceId: string): ProvidedSource | undefined {
    const own = this.#all().get(sourceId);
    return own?.answersText && !own.ofOneRecord ? this.#here(own) : undefined;
  }
  ofCompany(sourceId: string): boolean {
    return [...providers.values()].some((one) => one.ofCompany?.(sourceId));
  }
  #named(sourceId: string): ProvidedSource | undefined {
    for (const provider of providers.values()) {
      const one = provider.named?.(this.#revision, sourceId);
      // One that is not well formed is not there, as in the catalogue.
      if (one && sourceProblem(one) === null)
        return this.#here({ ...one, provider: provider.provider });
    }
    return undefined;
  }
  /** YEAR-SLIPS-1: whether everything this names still stands in the design. */
  stands(rests: EngineRests): boolean {
    return restsStand(this.#revision, rests);
  }
  /** What it offers, by name. */
  toJSON() {
    return { names: this.names };
  }
}
/** ACCRUE-1: what the OTHER engines let a design list, for an engine that adds up
 * a list a company chose. It names none of them, and asks itself for nothing. */
export const sourcesBeside = (
  revision: unknown,
  asking: string,
): readonly ProvidedSource[] =>
  [...providers.values()]
    .filter(({ provider }) => provider !== asking)
    .flatMap(({ provider, sources }) =>
      (sources?.(revision) ?? []).flatMap((source) =>
        source.speaksOf === 'now' &&
        source.rows !== 'mine' &&
        source.companies !== 'several' &&
        !source.ofOneRecord &&
        !source.ownStep &&
        !source.judged &&
        sourceProblem(source) === null
          ? [{ ...source, provider }]
          : [],
      ),
    );
export const engineSourceIndex = (
  revision: unknown,
  catalogue: () => EngineCatalogue = () => engineCatalogue(revision),
): EngineSourceIndex => new EngineSourceIndex(revision, catalogue);
