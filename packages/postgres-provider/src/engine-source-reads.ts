/**
 * ENGINE-SOURCES, the reading half: how the values an engine declares in
 * `packages/canonical-model/src/engine-sources.ts` come out of the database.
 *
 * An engine registers one reader under its declaration's `provider`. The block
 * that asks has already checked, for this person and in each company, everything
 * the declaration rests on, and holds the one read-only snapshot that is passed
 * in. So a reader asks for no right, opens no transaction and writes nothing.
 * Only a source that says `judged` leaves out rows itself, and one that says
 * `rows: 'mine'` keeps to `person`.
 *
 * It answers with a RELATION: a statement with its values, or rows it worked
 * out itself. Either way the block puts it into its own statement, so that
 * comparing, sorting, counting and adding up are done by the database, before a
 * page is cut. Values are bound, never written into the text.
 */
import type { Pool, PoolClient } from 'pg';

import type { WorkedOutMark } from '../../canonical-model/src/company-code.js';
import type {
  EngineAmountAnswer,
  EngineAnswer,
  EngineOnly,
  EngineSourceDeclaration,
  ProvidedFigure,
} from '../../canonical-model/src/engine-sources.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import type { RecordPartAnswer } from '../../canonical-model/src/record-parts.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  SemanticQueryGateway,
  SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { companiesWith, isAway } from '../../runtime/src/part-reads.js';
import type { CompanyDay } from './condition-sql.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import type { StepEngine } from './step-engines.js';

export interface EngineReadAt {
  readonly client: PoolClient;
  readonly view: RequestRuntimeView;
  readonly storage: StorageTargetPayloadV1;
  /** One, or several where the source takes several, each with its own day; all
   * the days are of one instant. */
  readonly companies: readonly CompanyDay[];
  /** What `speaksOf` asks for: the day, or the first and last day. */
  readonly day?: string;
  readonly period?: { readonly from: string; readonly to: string };
  /** Who asks, from the signed-in session: the sign-in, and the record it is
   * linked to, if any. */
  readonly person: {
    readonly principalId: string;
    readonly recordId: string | null;
  };
  /** The conditions that keep the person to their own records, by the query of
   * `rests` they come from; an empty list is every record. */
  readonly own: ReadonlyMap<string, readonly OwnRecordsPlan[]>;
  /** The name fields of `rests` that are kept from the person. */
  readonly hidden: ReadonlySet<string>;
  /** BOOKS-REPORT-1: what the person answered to the source's `asks`. */
  readonly answers?: Readonly<Record<string, string>>;
  /** CASH-BASIS-1: what the report chose of the source's `chooses`, by ID. */
  readonly chosen?: Readonly<Record<string, string>>;
  /** BOOKS-REPORT-1: the source as the running release holds it, with the
   * columns that are asked for: a figure that is kept is not worked out. */
  readonly declared?: EngineSourceDeclaration;
  /** Milliseconds this read may still take. */
  readonly remaining: () => number;
}

/** What an engine may use when no snapshot is open. */
export interface EngineShownAt {
  readonly view: RequestRuntimeView;
  readonly company: string;
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  /** BANK-RULES-1: the rows of any other source, as this person reads them: for a
   * source that says something of the rows of others. */
  readonly rowsOf?: SourceRowsOfRecord;
  /** BANK-MATCH-1: the acts this process serves, by their kind in the catalogue:
   * a column that says what an act would find on a row is told by that act. */
  readonly acts?: (kind: string) => Pick<StepEngine, 'tells'> | null;
}
export interface EnginePrepareAsk
  extends
    EngineShownAt,
    Pick<
      EngineReadAt,
      'own' | 'hidden' | 'remaining' | 'day' | 'period' | 'declared'
    > {
  readonly sourceId: string;
  readonly partIds: readonly string[];
  readonly only?: EngineOnly;
  /** FIND-AND-NOTICE-1: what was typed, for a source that answers it. */
  readonly text?: string;
  /** What the person answered to the questions a source asks, if it has any. */
  readonly answers?: Readonly<Record<string, string>>;
  readonly chosen?: Readonly<Record<string, string>>;
  /** TOGETHER-1: for a source of several companies: each one in which this person
   * was asked for everything the source rests on, and has it. The block says
   * itself that there is another one; an engine never looks for it. */
  readonly companies?: readonly string[];
}

/** Values by column ID, as the declared kind writes them; null is empty. A
 * record is its type's ID, a space and its own ID: a source may stand for
 * records of several types. */
export type EngineRow = Readonly<Record<string, string | null>>;

/** BOOKS-REPORT-1: what a reader of the rows should know of them, as sentences:
 * since when they are kept, up to when they are closed, what is not on it. */
interface Said {
  readonly said?: readonly string[];
  /** It could not tell all: a part of it goes by what is not this person's to
   * see. That is said, never what. */
  readonly partly?: true;
  /** It looked at all there is, also under the parts this person has not, and
   * nothing of it is left out here. */
  readonly whole?: true;
}

export type EngineRelation =
  /** `$1` and on are `values`. It yields `row_id` as text, `company` as text
   * where several were asked for, `version` as text where rows have one, and one
   * column for each name of `columns`, which says which declared column it is. */
  | (Said & {
      readonly kind: 'statement';
      readonly text: string;
      /** Steps (CTEs, without the word WITH) that `text` reads. An engine that
       * gives them apart works them out once, however often a block reads its
       * rows. No name of a step begins with `list_`. */
      readonly steps?: string;
      readonly values: readonly unknown[];
      readonly columns: Readonly<Record<string, string>>;
      /** CASH-BASIS-1: what the database says when the engine's own function
       * refuses, each in words for whoever reads: nothing is told then. */
      readonly refusals?: Readonly<Record<string, string>>;
      readonly versioned?: true;
      /** EXPLAIN-1: the words that stand in a row in place of a name this person
       * may not read. Two of them are not the same thing. */
      readonly keptAs?: readonly string[];
      /** It has the column `company`: always, where several were asked for. */
      readonly byCompany?: true;
    })
  | (Said & {
      readonly kind: 'rows';
      /** FIND-AND-NOTICE-1: the best of more, for a source that answers typed
       * words; any other gives all there is or `tooMany`. */
      readonly more?: true;
      /** As many as the source's limit, and there are more: the engine left out the
       * oldest. The block says it beside the rows, their count and their sums. */
      readonly onlyNewest?: true;
      /** It was read in portions before the block opened its snapshot, for as
       * long as so many took: the block's own time starts after it, so a large
       * company gets its whole list and no refusal. */
      readonly ownTime?: true;
      /** The only row there is, and exactly what was typed: it may open at once. */
      readonly sure?: true;
      /** Of `partIds`, those that could not be read just now. The rows of the
       * others are told, and the block says by name what is missing. */
      readonly unread?: readonly string[];
      /** EXPLAIN-1: of `partIds`, those whose engine keeps nothing here yet. */
      readonly notYet?: readonly string[];
      readonly rows: readonly {
        /** The same for the same row in every read. */
        readonly rowId: string;
        readonly company?: string;
        readonly version?: string;
        readonly values: EngineRow;
      }[];
      /** CODE-READ-1: a company's program gave them. It stays beside them. */
      readonly workedOut?: WorkedOutMark;
    })
  /** More than the declared limit. Nothing of it is told. */
  | { readonly kind: 'tooMany' }
  /** BOOKS-REPORT-1: nothing of it is told: the engine keeps nothing here yet,
   * or its own gate says no; with `why`, in the engine's own words. Every block
   * shows them as they are, and it is then no missing right: they name nothing
   * that this person may not read. `notYet`: this person may read it, and it
   * keeps nothing in this company yet. */
  | {
      readonly kind: 'refused';
      readonly why?: string;
      readonly notYet?: true;
    };

/**
 * RECORD-PARTS-1: one record, as the page of a signed-in person asks for it.
 * Here the ENGINE decides what this person is told (`judged`), with its own
 * reads, and says it when something is not theirs to see.
 */
export interface EngineRecordAt {
  readonly view: RequestRuntimeView;
  readonly record: SemanticRecordDto;
  /** The one company the record belongs to; null when no company is named. */
  readonly company: string | null;
  /** The companies the page is open for, and the one the person works in. */
  readonly companies: readonly string[];
  readonly working: string | null;
  /** What the address of the page asks for beside the record. */
  readonly query: URLSearchParams;
  /** The reads the serving process composed. An engine takes its own out of
   * them, and answers nothing where this process has none. */
  readonly engines: unknown;
  /** The sources the company placed on this page. Of one that stands there
   * only because nobody arranged the page, a missing right is not told, so an
   * engine need not ask for it. */
  readonly placed: ReadonlySet<string>;
  /** What the page read together with the record, by name. */
  readonly beside: Readonly<Record<string, unknown>>;
  readonly names: {
    readonly own: string;
    readonly type: (entityId: string) => string | undefined;
    readonly link: (relationId: string) => string | undefined;
    /** What a record this person may open is called. */
    readonly title: (record: SemanticRecordDto) => string;
  };
  /** What only the page knows, handed to the engines: none imports a page. Each
   * reads as this person, and answers null for what they may not open. */
  readonly page: {
    /** The companies this person sees, by name. */
    readonly companies: () => Promise<
      readonly { readonly companyId: string; readonly label: string }[]
    >;
    /** A type as the sentences of the page call it. */
    readonly typeLabel: (entityId: string) => string;
    /** A value as its own page writes it. */
    readonly value: (
      view: RequestRuntimeView,
      record: SemanticRecordDto,
      fieldId: string,
      value: ImmutableJsonValue,
      header?: SemanticRecordDto,
    ) => string;
    readonly nameOf: (
      entityId: string,
      recordId: string,
      company: string,
    ) => Promise<string | null>;
    readonly issuedNumber: (
      entityId: string,
      recordId: string,
      company: string,
    ) => Promise<string | null>;
    /** The drafted credits among these that this person may open. */
    readonly openDrafts: (
      drafts:
        | readonly { readonly entityId: string; readonly recordId: string }[]
        | undefined,
      company: string,
    ) => Promise<
      readonly { readonly entityId: string; readonly recordId: string }[]
    >;
  };
}

export interface EngineTold {
  /** The same for the same row in every read. */
  readonly rowId: string;
  readonly title: string;
  readonly words: string;
  /** Since when, ISO. */
  readonly since: string;
}
/** OUTSIDE-1-B1: what a question is asked about, by the names of its asks. A
 * minute is its instant, in the company's zone; a record is one this person may
 * open in this company, and no two lines differ in how many alone. How many of
 * several lines together is written with the places of the finest of them:
 * two halves are 1.0, so that nobody takes them for one whole. */
export interface EngineAsked {
  readonly once: Readonly<Record<string, string>>;
  readonly lines: readonly Readonly<Record<string, string>>[];
  /** The company's, by which every minute was read. */
  readonly zone: string;
}
export type EngineAnswered =
  /** Yes or no for each line, in their order; null: it cannot be said. Why not
   * is told to nobody, so an engine keeps it to itself. A question of amounts
   * is answered with amounts, or with the key of a reason. */
  | { readonly lines: readonly (EngineAnswer | EngineAmountAnswer | null)[] }
  /** What was typed cannot be asked: at which box of those said once, and no
   * more. The sentence is that ask's own, `refused` in the catalogue. */
  | { readonly problem: { readonly ask: string } };

export interface EngineSourceReader {
  readonly provider: string;
  /** The sources `record` answers for; OUTSIDE-1-A2: or by what one is known,
   * where there are as many as the design has something to tell of. */
  readonly recordSources?: readonly string[] | ((sourceId: string) => boolean);
  /**
   * What the engine knows of ONE record, one answer for each source that has
   * something to say. `wants` says which of its sources anybody looks at, so
   * that a read nobody needs is not made. A rejection is told as "could not be
   * read", never as nothing.
   */
  record?(
    at: EngineRecordAt,
    wants: (...sources: readonly string[]) => boolean,
  ): Promise<readonly RecordPartAnswer[]>;
  /** Each `rowId` is a record of the type; one without a row has no value.
   * `recordIds`: these alone, the same answer the whole read gives for them. */
  figure?(
    at: EngineReadAt,
    figureId: string,
    recordIds?: readonly string[],
  ): Promise<EngineRelation>;
  /** A figure that is known for shown records only: its values and those beside
   * it, for these records. It is asked after the page's snapshot is closed, and
   * reads as this person; a record it says nothing of has no value. */
  shownFigure?(
    at: EngineShownAt,
    figureId: string,
    records: readonly {
      readonly recordId: string;
      readonly revision: number;
    }[],
  ): Promise<ReadonlyMap<string, EngineRow>>;
  /** Whether this person may have a figure that says `judged`. It is asked
   * without recording a denial, and tells nothing of any record. */
  mayFigure?(at: EngineShownAt, figureId: string): Promise<boolean>;
  /** `partIds`: the parts this person may read; the others are left out.
   * `only`: these rows, or the rows with these values of a column the source
   * can be narrowed by. */
  source?(
    at: EngineReadAt,
    sourceId: string,
    partIds: readonly string[],
    only?: EngineOnly,
  ): Promise<EngineRelation>;
  /**
   * Instead of `source`, for an engine that needs a step of its own first: its
   * rows, worked out BEFORE the block opens its snapshot and while nobody holds
   * a connection; the block then joins them. It is asked once for the same
   * question within one page. Null: this source has no such step, or the step
   * only asked something, and `source` reads the rows.
   */
  prepare?(ask: EnginePrepareAsk): Promise<EngineRelation | null> | null;
  /** How many rows one part has for this person, for a source whose number stands
   * on every page: a count, never the records. Null: the part goes by what is not
   * theirs to see. The block holds it to a short time of its own. */
  count?(
    ask: EngineShownAt & { readonly sourceId: string },
    partId: string,
  ): Promise<number | null>;
  /** Whether a source has any row in this company, also one this person may not see,
   * for whoever goes by its being empty: it costs less than the rows. Null: that
   * cannot be told. Without it the rows are read. */
  any?(
    at: Pick<EngineReadAt, 'client' | 'view'> & { readonly company: string },
    sourceId: string,
  ): Promise<boolean | null>;
  /** BANK-LINK-1: the rows of a source that this person is told of now, for one that
   * says so (`registerTellingSource`), asked as this person. Null: not theirs. */
  tells?(
    at: EngineShownAt,
    sourceId: string,
  ): Promise<readonly EngineTold[] | null>;
  /** OUTSIDE-1-B1: the answer to one of its questions. It reads as this person
   * and writes nothing; only `engine-questions.ts` asks it. */
  answer?(
    at: EngineShownAt,
    questionId: string,
    asked: EngineAsked,
  ): Promise<EngineAnswered>;
  /** The columns that are known for one page only, for the rows of a page. It
   * is asked after the snapshot is closed, and reads as this person. */
  shown?(
    at: EngineShownAt,
    sourceId: string,
    rows: readonly { readonly rowId: string; readonly values: EngineRow }[],
  ): Promise<ReadonlyMap<string, EngineRow>>;
}

const readers = new Map<string, EngineSourceReader>();
/** The same, each behind the door: nobody is given one without it. */
const doors = new Map<string, EngineSourceReader>();
const HALVES = [
  'figure',
  'shownFigure',
  'mayFigure',
  'source',
  'prepare',
  'count',
  'tells',
  'shown',
  'record',
  'answer',
] as const;

/** One registration for each provider and half; the halves may be registered
 * apart, and none can take the place of another. */
export function registerEngineSourceReader(reader: EngineSourceReader): void {
  const prior = readers.get(reader.provider);
  if (prior === reader) return;
  const halves = (one: EngineSourceReader) =>
    HALVES.filter((half) => one[half]);
  if (
    prior &&
    (halves(reader).length === 0 ||
      halves(prior).length === 0 ||
      halves(reader).some((half) => prior[half]))
  )
    throw new Error(
      `Engine source reader ${reader.provider} is registered twice`,
    );
  const whole = prior ? { ...prior, ...reader } : reader;
  readers.set(reader.provider, whole);
  doors.set(reader.provider, behindTheDoor(whole));
}

/**
 * PARTS-2: the one door in front of every reader, whoever asks it. What a company
 * does not have is not told there: the engine is not asked at all, and of several
 * companies only for those that have it. It is not said to be a missing right, nor
 * that there is nothing. Whoever asks first whether it may be told leaves it out
 * before; this is for whoever does not, or forgets to.
 */
function behindTheDoor(reader: EngineSourceReader): EngineSourceReader {
  const away = (
    { view, company }: { readonly view: object; readonly company: string },
    id: string,
  ) => isAway(view, 'reads', id, [company]);
  /** The same question for those that have it; null: none of them has. */
  const cut = <T extends EngineReadAt>(at: T, id: string): T | null => {
    const having = companiesWith(
      at.view,
      'reads',
      id,
      at.companies.map(({ company }) => company),
    );
    if (!having) return at;
    const companies = at.companies.filter(({ company }) =>
      having.includes(company),
    );
    return companies.length ? { ...at, companies } : null;
  };
  const refused = async () => ({ kind: 'refused' as const });
  const { figure, shownFigure, mayFigure, source, prepare } = reader;
  const { count, tells, shown, record, answer } = reader;
  return {
    provider: reader.provider,
    ...(reader.recordSources && { recordSources: reader.recordSources }),
    ...(figure && {
      figure: (at, id, ...more) => {
        const theirs = cut(at, id);
        return theirs ? figure.call(reader, theirs, id, ...more) : refused();
      },
    }),
    ...(source && {
      source: (at, id, ...more) => {
        const theirs = cut(at, id);
        return theirs ? source.call(reader, theirs, id, ...more) : refused();
      },
    }),
    ...(prepare && {
      prepare: (ask) => {
        const several = ask.companies
          ? companiesWith(ask.view, 'reads', ask.sourceId, ask.companies)
          : null;
        if (several ? !several.length : away(ask, ask.sourceId))
          return refused();
        return prepare.call(
          reader,
          several ? { ...ask, companies: several } : ask,
        );
      },
    }),
    ...(shownFigure && {
      shownFigure: async (at, id, records) =>
        away(at, id) ? new Map() : shownFigure.call(reader, at, id, records),
    }),
    ...(mayFigure && {
      mayFigure: async (at, id) =>
        !away(at, id) && mayFigure.call(reader, at, id),
    }),
    ...(count && {
      count: async (ask, partId) =>
        away(ask, ask.sourceId) ? null : count.call(reader, ask, partId),
    }),
    ...(tells && {
      tells: async (at, id) =>
        away(at, id) ? null : tells.call(reader, at, id),
    }),
    ...(shown && {
      shown: async (at, id, rows) =>
        away(at, id) ? new Map() : shown.call(reader, at, id, rows),
    }),
    ...(answer && {
      answer: async (at, id, asked) =>
        away(at, id)
          ? { lines: asked.lines.map(() => null) }
          : answer.call(reader, at, id, asked),
    }),
    ...(record && {
      record: async (at, wants) => {
        const there = (id: string) =>
          !isAway(at.view, 'reads', id, at.company ? [at.company] : []);
        const told = await record.call(reader, at, (...sources) =>
          wants(...sources.filter(there)),
        );
        return told.filter(({ source: id }) => there(id));
      },
    }),
  };
}

/** The reader of a declared provider: without one nothing can be told. */
export function engineSourceReader(provider: string): EngineSourceReader {
  const reader = doors.get(provider);
  if (!reader)
    throw new Error(`Engine source provider ${provider} has no reader`);
  return reader;
}

/** A figure that is known for shown records only, and what stands beside it. No
 * other value the reader gives is told. */
export async function shownFigureValues(
  at: EngineShownAt,
  figure: ProvidedFigure,
  records: Parameters<NonNullable<EngineSourceReader['shownFigure']>>[2],
): Promise<ReadonlyMap<string, EngineRow>> {
  const reader = engineSourceReader(figure.provider);
  const named = new Set([
    figure.figureId,
    ...(figure.beside ?? []).map(({ columnId }) => columnId),
  ]);
  const found = new Map<string, EngineRow>();
  // More may be asked than this figure is read for at once.
  const most = figure.limits.page ?? records.length;
  for (let from = 0; from < records.length; from += most)
    for (const [recordId, row] of await reader.shownFigure!(
      at,
      figure.figureId,
      records.slice(from, from + most),
    ))
      found.set(
        recordId,
        Object.fromEntries(Object.entries(row).filter(([id]) => named.has(id))),
      );
  return found;
}

/** CHAT-BLOCK-1: whether rows can be asked of this engine at all. One whose
 * rows are live at a door of its own has no reader, and then only that door. */
export const givesRows = (provider: string): boolean => {
  const reader = readers.get(provider);
  return Boolean(reader?.source ?? reader?.prepare);
};

/** Whether an engine registered an answer of its own about one record; any other
 * source is read like a list, narrowed to the record. */
export const tellsOfOneRecord = (sourceId: string): boolean =>
  [...readers.values()].some(
    ({ record, recordSources }) =>
      record &&
      (typeof recordSources === 'function'
        ? recordSources(sourceId)
        : recordSources?.includes(sourceId)),
  );

/**
 * What every engine that is wanted knows of one record. Nothing here knows an
 * engine: a source ID leads to whoever registered it. One that cannot be read
 * says so for each of its sources that somebody looks at.
 */
export async function answersOfRecord(
  at: EngineRecordAt,
  wanted: ReadonlySet<string>,
): Promise<readonly RecordPartAnswer[]> {
  const wants = (...sources: readonly string[]) =>
    sources.some((source) => wanted.has(source));
  const answers = await Promise.all(
    [...doors.values()].map(async ({ record, recordSources: of = [] }) => {
      const recordSources =
        typeof of === 'function' ? [...wanted].filter(of) : of;
      if (!record || !wants(...recordSources)) return [];
      const found = await record(at, wants).catch(() =>
        recordSources.map((source) => ({
          source,
          state: 'unread' as const,
          columns: [],
          rows: [],
          say: [],
        })),
      );
      return found.filter(({ source }) => wanted.has(source));
    }),
  );
  return answers.flat();
}
