/**
 * BOOKS-ASK-1: a source or a report over one, asked in words: which figures, by
 * what, for which days, beside which other days, and of which rows. The words
 * become the same choices a person makes on the form of a report, so there is
 * one reader (`source-report-run.ts`) and one set of rights. What cannot be
 * used is refused by its name; nothing is left out without a word. It knows no
 * engine, no list and no type.
 */
import { createHash } from 'node:crypto';

import {
  bindCondition,
  type BoundCondition,
  type Condition,
  type ConditionOperator,
} from './condition.js';
import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from './engine-sources.js';
import {
  answersThereAre,
  isOneOf,
  sourceConditionProblem,
  sourceValues,
} from './source-condition.js';
import {
  hasPeriod,
  isFigureColumn,
  perOf,
  reportColumns,
  ROWS_COLUMN,
  type SourceLine,
  type SourceReportChoices,
} from './source-report.js';
import type { SourcePeriod } from './source-report-read.js';

/** What a run does beside the choices of a report. */
export interface SourceTaking {
  /** Other days to set beside the asked ones, given by their dates. */
  readonly against?: SourcePeriod;
  /** Only the rows that stand in these lines of a report; null: in none. */
  readonly line?: {
    readonly lines: readonly SourceLine[];
    readonly ids: readonly string[] | null;
  };
  /** A day of the rows taken as its month or its year. */
  readonly spans?: ReadonlyMap<string, SourceSpan>;
  /** What the text of a column holds, or which record it names. */
  readonly holds?: readonly SourceHolds[];
  /** RECORD-TREE-1: only the rows that name what stands under one record. */
  readonly under?: SourceUnder;
  /** The single rows in place of sums. */
  readonly rows?: { readonly offset: number; readonly most: number };
}
/** The record at the top, the tree, and the column that names what is in it. */
export interface SourceUnder {
  readonly columnId: string;
  readonly treeId: string;
  /** The whole list of the type of the record at the top. */
  readonly queryId: string;
  readonly recordId: string;
}
export type SourceSpan = 'month' | 'year';
export interface SourceHolds {
  readonly columnId: string;
  /** `same`: exactly the text whose mark this is (`textMark`). */
  readonly how: 'holds' | 'record' | 'same';
  readonly value: string;
}
/** A name as a mark of its own: how a row is asked for again without its name,
 * which somebody typed, standing among what the assistant is told to send. */
export const textMark = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 24);
/** The columns that decide which rows are taken: one kept from the person would
 * be told by the rows that stand. */
export const takingColumns = (
  { line, holds, under }: SourceTaking,
  columnsOf: (condition: BoundCondition) => readonly string[],
): readonly string[] => [
  ...(line?.lines ?? []).flatMap((one) =>
    one.kind === 'sorted' ? columnsOf(one.when) : [],
  ),
  ...(holds ?? []).map(({ columnId }) => columnId),
  ...(under ? [under.columnId] : []),
];

/** What was asked cannot be answered; the words say what there is. */
export class SourceAskProblem extends Error {
  override readonly name = 'SourceAskProblem';
}

/** One question, as the reader takes it. */
export interface SourceAsked {
  readonly choices: SourceReportChoices;
  readonly taking: SourceTaking;
  readonly parameters: Readonly<Record<string, string | readonly string[]>>;
  /** Rows of a report as they stand; else the largest first. */
  readonly asItStands: boolean;
  /** Its figures are turned, as the line they are taken out of. */
  readonly turned: boolean;
}

/** The line of what fits no line. No line can have this ID. */
export const NOT_SORTED = 'not sorted';
/** The words a source is asked with; a list of records with one of them is
 * added up instead of listed. */
export const SOURCE_WORDS = [
  'from',
  'through',
  'compare',
  'by',
  'figures',
  'conditions',
  'rows',
  'line',
  'day',
  'days',
  'also',
  'chosen',
] as const;

type Words = Readonly<Record<string, unknown>>;
const isBag = (value: unknown): value is Words =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const local = (id: string) =>
  id.slice(id.indexOf(':') + 1).replace(/^[a-z_]+\./u, '');
const plain = (text: string) =>
  text.trim().toLocaleLowerCase('en').replace(/\s+/gu, ' ');
const listed = (names: readonly string[]) =>
  names.length ? names.join(', ') : 'none';

/** The short name of a column: what the map and the answers call it. */
export const shortColumn = local;

/** Exactly one thing by its ID, its short name or what it is called. */
function named<T>(
  asked: string,
  all: readonly T[],
  idOf: (one: T) => string,
  labelOf: (one: T) => string,
): T | undefined {
  for (const test of [
    (one: T) => idOf(one) === asked,
    (one: T) => local(idOf(one)) === asked,
    (one: T) => plain(labelOf(one)) === plain(asked),
  ]) {
    const found = all.filter(test);
    if (found.length === 1) return found[0];
    if (found.length > 1) return undefined;
  }
  return undefined;
}

const DAY = /^\d{4}-\d\d-\d\d$/u;
const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  DAY.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
const lastOf = (month: string): string =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0))
    .toISOString()
    .slice(0, 10);
/** `2026-05` is the whole month and `2026` the whole year, at either end. */
function dayAt(value: unknown, end: 'from' | 'through', word: string): string {
  const text = typeof value === 'number' ? String(value) : value;
  if (isDay(text)) return text;
  if (typeof text === 'string' && /^\d{4}-(?:0[1-9]|1[0-2])$/u.test(text))
    return end === 'from' ? `${text}-01` : lastOf(text);
  if (typeof text === 'string' && /^\d{4}$/u.test(text) && text !== '0000')
    return end === 'from' ? `${text}-01-01` : `${text}-12-31`;
  throw new SourceAskProblem(
    `"${word}" is a day such as 2026-05-31, or a whole month such as 2026-05`,
  );
}

const schemaVersion = 'v6' as const;
const COMPARES: Readonly<Record<string, ConditionOperator>> = {
  equal: 'equal',
  notEqual: 'notEqual',
  lessThan: 'lessThan',
  atMost: 'lessThanOrEqual',
  moreThan: 'greaterThan',
  atLeast: 'greaterThanOrEqual',
};
const together = (terms: readonly Condition[]): Condition =>
  terms.length === 1 ? terms[0]! : { kind: 'all', schemaVersion, terms };

/** One condition in words, for a column of the source. */
function conditionOf(
  one: unknown,
  source: EngineSourceDeclaration,
  column: (name: unknown, word: string) => EngineColumnDeclaration,
): { readonly where: Condition } | { readonly holds: SourceHolds } {
  if (!isBag(one))
    throw new SourceAskProblem(
      'conditions is a list of {"fieldId", "is", "value"}',
    );
  const { columnId, label, value } = column(
    one.fieldId ?? one.column,
    'a condition',
  );
  const operand = { kind: 'engine', schemaVersion, valueId: columnId } as const;
  const filled: Condition = { kind: 'required', schemaVersion, operand };
  if (one.is === 'filled') return { where: filled };
  if (one.is === 'empty')
    return { where: { kind: 'not', schemaVersion, term: filled } };
  const given = Array.isArray(one.value) ? one.value : [one.value];
  if (one.is === 'holds') {
    if (
      !['text', 'record'].includes(value.kind) ||
      typeof one.value !== 'string' ||
      !one.value.trim()
    )
      throw new SourceAskProblem(
        `"holds" asks a text for some of its letters; “${label}” is none, or no "value" was given`,
      );
    return { holds: { columnId, how: 'holds', value: one.value.trim() } };
  }
  if (one.is === 'sameAs') {
    if (
      value.kind !== 'text' ||
      typeof one.value !== 'string' ||
      !/^[0-9a-f]{24}$/u.test(one.value)
    )
      throw new SourceAskProblem(
        '"sameAs" is copied from the "is" of a row; for a name use "equal" or "holds"',
      );
    return { holds: { columnId, how: 'same', value: one.value } };
  }
  const operator =
    typeof one.is === 'string' && Object.hasOwn(COMPARES, one.is)
      ? COMPARES[one.is]!
      : undefined;
  if (!operator)
    throw new SourceAskProblem(
      `"is" is one of ${[...Object.keys(COMPARES), 'filled', 'empty', 'holds'].join(', ')}`,
    );
  if (value.kind === 'record') {
    if (
      operator !== 'equal' ||
      typeof one.value !== 'string' ||
      !/^[0-9a-f-]{36}$/iu.test(one.value)
    )
      throw new SourceAskProblem(
        `“${label}” names a record: ask "equal" with its recordId, or "holds" with some letters of its name`,
      );
    return {
      holds: { columnId, how: 'record', value: one.value.toLowerCase() },
    };
  }
  const answers = answersThereAre({ columnId, label, value });
  const optionOf = (asked: unknown): string => {
    const text =
      typeof asked === 'boolean' ? (asked ? 'yes' : 'no') : String(asked);
    if (!answers) return text;
    const found = named(
      text,
      answers,
      (a) => a.optionId,
      (a) => a.label,
    );
    if (!found)
      throw new SourceAskProblem(
        `“${label}” has no answer ${JSON.stringify(text)}. There are: ${listed(answers.map((a) => a.label))}`,
      );
    return found.optionId;
  };
  const compared = (asked: unknown): Condition => {
    if (asked === undefined || asked === null || Array.isArray(asked))
      throw new SourceAskProblem(
        `a condition on “${label}” needs a "value"; for none use "is": "empty"`,
      );
    const right = (
      scalar: Extract<
        Extract<Condition, { kind: 'comparison' }>['right'],
        { kind: 'literal' }
      >['scalar'],
    ): Condition => ({
      kind: 'comparison',
      schemaVersion,
      operator,
      left: operand,
      right: { kind: 'literal', schemaVersion, scalar },
    });
    switch (value.kind) {
      case 'date':
      case 'instant': {
        if (isBag(asked) && Number.isInteger(asked.today))
          return {
            kind: 'comparison',
            schemaVersion,
            operator,
            left: operand,
            right: {
              kind: 'today',
              schemaVersion,
              of: 'day',
              add: Number(asked.today),
            },
          };
        const [first, last] = [
          dayAt(asked, 'from', 'value'),
          dayAt(asked, 'through', 'value'),
        ];
        const at = (by: ConditionOperator, day: string): Condition => ({
          kind: 'comparison',
          schemaVersion,
          operator: by,
          left: operand,
          right: {
            kind: 'literal',
            schemaVersion,
            scalar: { kind: 'date', value: day },
          },
        });
        if (first === last) return at(operator, first);
        // A whole month or year.
        switch (operator) {
          case 'equal':
          case 'notEqual': {
            const inside = together([
              at('greaterThanOrEqual', first),
              at('lessThanOrEqual', last),
            ]);
            return operator === 'equal'
              ? inside
              : { kind: 'not', schemaVersion, term: inside };
          }
          case 'lessThan':
          case 'greaterThanOrEqual':
            return at(operator, first);
          default:
            return at(operator, last);
        }
      }
      case 'yesNo':
        return right({ kind: 'boolean', value: optionOf(asked) === 'yes' });
      case 'count':
      case 'quantity':
      case 'money': {
        const amount = isBag(asked) ? asked.value : asked;
        const text = String(amount).trim();
        if (!/^-?\d{1,38}(?:\.\d{1,18})?$/u.test(text))
          throw new SourceAskProblem(
            `“${label}” is a number: compare it with one, such as "1250.00"`,
          );
        const fixed = value.kind === 'money' ? value.currency : null;
        const currency =
          value.kind !== 'money'
            ? null
            : isBag(asked) && typeof asked.currency === 'string'
              ? asked.currency.toUpperCase()
              : typeof fixed === 'string'
                ? fixed
                : null;
        if (value.kind === 'money' && currency === null)
          throw new SourceAskProblem(
            `“${label}” is an amount: compare it with {"value": "1250.00", "currency": "…"}`,
          );
        return right({
          kind: 'decimal',
          value: text.includes('.') ? text.replace(/\.?0+$/u, '') : text,
          precision: 38,
          scale: 18,
          currency,
          unit: null,
        });
      }
      default:
        return right({ kind: 'text', value: optionOf(asked) });
    }
  };
  if (Array.isArray(one.value)) {
    if (!given.length || given.length > 60)
      throw new SourceAskProblem('a "value" of several names 1 to 60 of them');
    if (operator !== 'equal' && operator !== 'notEqual')
      throw new SourceAskProblem(
        'several values go with "equal" or "notEqual" only',
      );
    if (value.kind === 'text' || value.kind === 'choice') {
      const any = isOneOf(columnId, [...new Set(given.map(optionOf))]);
      return {
        where:
          operator === 'equal'
            ? any
            : { kind: 'not', schemaVersion, term: any },
      };
    }
    const terms = given.map(compared);
    return {
      where:
        operator === 'equal'
          ? { kind: 'any', schemaVersion, terms }
          : together(terms),
    };
  }
  return { where: compared(one.value) };
}

/** What is asked of a source, or of a report over it (`base`). */
export function askSource(
  source: EngineSourceDeclaration,
  words: Words,
  base: SourceReportChoices | null,
  page: { readonly offset: number; readonly most: number },
  under?: SourceUnder,
): SourceAsked {
  const columns = reportColumns(source);
  const known = columns.map(({ columnId }) => local(columnId));
  const column = (name: unknown, word: string): EngineColumnDeclaration => {
    const found =
      typeof name === 'string'
        ? named(
            name,
            columns,
            (c) => c.columnId,
            (c) => c.label,
          )
        : undefined;
    if (!found)
      throw new SourceAskProblem(
        `${word} names ${JSON.stringify(name ?? null)}, which “${source.label}” does not have. Its columns: ${listed(known)}`,
      );
    return found;
  };
  const list = (value: unknown, word: string): readonly unknown[] => {
    if (value === undefined || value === null) return [];
    if (typeof value === 'string') return [value];
    if (!Array.isArray(value))
      throw new SourceAskProblem(`"${word}" is a list`);
    return value;
  };
  // BOOKS-READ-1: a word that would choose rows or a time and is not known here
  // refuses: the answer would be to another question.
  const strange = Object.keys(words).filter(
    (word) => !(SOURCE_WORDS as readonly string[]).includes(word),
  );
  if (strange.length)
    throw new SourceAskProblem(
      `A report or a source is not asked with ${strange.map((word) => `"${word}"`).join(', ')}. Its words: ${SOURCE_WORDS.join(', ')}`,
    );
  const single = words.rows === true;
  if (words.rows !== undefined && typeof words.rows !== 'boolean')
    throw new SourceAskProblem('"rows" is true for the single rows');

  // ---- What stands in one line of a report
  let line: SourceTaking['line'];
  let turned = false;
  if (words.line !== undefined && words.line !== null) {
    const rows = base?.rows;
    if (rows?.kind !== 'lines')
      throw new SourceAskProblem(
        '"line" names a line of a report that is made of lines; this one has none',
      );
    if (rows.against)
      throw new SourceAskProblem(
        `This report sorts its rows by what stands against them, so one of its lines cannot be taken apart. Ask ${JSON.stringify(source.sourceId)} itself, with conditions.`,
      );
    if (words.line === NOT_SORTED) line = { lines: rows.lines, ids: null };
    else {
      const one =
        typeof words.line === 'string'
          ? named(
              words.line,
              rows.lines,
              (l) => l.lineId,
              (l) => l.label,
            )
          : undefined;
      if (!one)
        throw new SourceAskProblem(
          `This report has no line ${JSON.stringify(words.line)}. Its lines: ${listed(rows.lines.map((l) => `${l.lineId} (${l.label})`))}`,
        );
      line = {
        lines: rows.lines,
        ids: one.kind === 'sum' ? one.of : [one.lineId],
      };
      turned = one.turned === true;
    }
  }

  // ---- By what, and which figures
  const spans = new Map<string, SourceSpan>();
  const by = list(words.by, 'by').map((one) => {
    const { columnId, label, value } = column(
      isBag(one) ? (one.column ?? one.fieldId) : one,
      '"by"',
    );
    if (value.kind === 'money' || isFigureColumn({ columnId, label, value }))
      throw new SourceAskProblem(
        `“${label}” is a figure; rows are made of words and days`,
      );
    const per = isBag(one) ? one.per : undefined;
    if (per !== undefined && per !== null) {
      if ((per !== 'month' && per !== 'year') || value.kind !== 'date')
        throw new SourceAskProblem(
          '"per" is month or year, and goes with a day',
        );
      spans.set(columnId, per);
    }
    return { columnId };
  });
  if (by.length > 8 || new Set(by.map((b) => b.columnId)).size !== by.length)
    throw new SourceAskProblem('"by" names 1 to 8 columns, each once');
  const wanted = list(words.figures, 'figures').map((one) => {
    const asked = isBag(one) ? (one.column ?? one.fieldId) : one;
    const found = column(asked, '"figures"');
    const show = isBag(one) ? (one.show ?? 'net') : 'net';
    if (!isFigureColumn(found) || !found.adds)
      throw new SourceAskProblem(
        `“${found.label}” cannot be added up. Figures: ${listed(columns.filter((c) => isFigureColumn(c) && c.adds).map((c) => local(c.columnId)))}`,
      );
    if (show !== 'net' && show !== 'in' && show !== 'out')
      throw new SourceAskProblem(
        '"show" is net (all of it), in (what came in) or out (what went out)',
      );
    return {
      columnId: found.columnId,
      label:
        show === 'net'
          ? found.label
          : `${found.label}, ${show === 'in' ? 'in' : 'out'}`,
      show,
    } as const;
  });
  if (
    wanted.length > 6 ||
    new Set(wanted.map((f) => `${f.columnId} ${f.show}`)).size !== wanted.length
  )
    throw new SourceAskProblem('"figures" names 1 to 6 figures, each once');
  const every = columns.filter(
    (c) => isFigureColumn(c) && c.adds && c.columnId !== ROWS_COLUMN,
  );
  const figures: SourceReportChoices['figures'] = wanted.length
    ? wanted
    : (base?.figures ??
      (every.length ? every.slice(0, 6) : columns.slice(-1)).map((c) => ({
        columnId: c.columnId,
        label: c.label,
        show: 'net' as const,
      })));

  // ---- Which rows
  const asked = list(
    isBag(words.conditions) ? [words.conditions] : words.conditions,
    'conditions',
  ).map((one) => conditionOf(one, source, column));
  const wheres = asked.flatMap((one) => ('where' in one ? [one.where] : []));
  const holds = asked.flatMap((one) => ('holds' in one ? [one.holds] : []));
  const more = wheres.length
    ? bindCondition(together(wheres), sourceValues(source))
    : undefined;
  if (more) {
    // Several values may stand beside another condition that says the same.
    const problem = sourceConditionProblem(source, more);
    if (problem) throw new SourceAskProblem(problem);
  }
  const keep: BoundCondition | undefined =
    more && base?.keep
      ? {
          ...base.keep,
          where: together([base.keep.where, more.where]),
          currencies: [
            ...(base.keep.currencies ?? []),
            ...(more.currencies ?? []),
          ],
        }
      : (more ?? base?.keep);

  // ---- Which days
  let day = base?.day;
  if (words.day !== undefined && words.day !== null) {
    const found = column(words.day, '"day"');
    if (source.speaksOf !== 'now' || found.value.kind !== 'date')
      throw new SourceAskProblem(
        source.speaksOf === 'now'
          ? `“${found.label}” is no day`
          : `“${source.label}” has days of its own: leave "day" out`,
      );
    day = found.columnId;
  }
  const dated = hasPeriod(source, day === undefined ? {} : { day });
  const parameters: Record<string, string | readonly string[]> = {};
  const from = words.from ?? undefined;
  const through = words.through ?? undefined;
  if (!dated && (from !== undefined || through !== undefined))
    throw new SourceAskProblem(
      `“${source.label}” says what is there now. For a time, name with "day" the day its rows count on: ${listed(columns.filter((c) => c.value.kind === 'date').map((c) => local(c.columnId)))}`,
    );
  if (from !== undefined) parameters.from = dayAt(from, 'from', 'from');
  if (through !== undefined)
    parameters.through = dayAt(through, 'through', 'through');
  if (
    typeof parameters.from === 'string' &&
    typeof parameters.through === 'string' &&
    parameters.from > parameters.through
  )
    throw new SourceAskProblem(
      `"from" (${parameters.from}) is after "through" (${parameters.through})`,
    );
  if (words.days !== undefined && words.days !== null) {
    if (
      !/^\d{1,4}$/u.test(String(words.days)) ||
      base?.keep === undefined ||
      !JSON.stringify(base.keep).includes('"today"')
    )
      throw new SourceAskProblem(
        '"days" is a number, for a report that asks within how many days',
      );
    parameters.days = String(words.days);
  }
  const also = list(words.also, 'also').map((one) => {
    const found = named(
      String(one),
      source.asks ?? [],
      (a) => a.askId,
      (a) => a.label,
    );
    if (!found)
      throw new SourceAskProblem(
        `"also" can ask for: ${listed((source.asks ?? []).map((a) => `${a.askId} (${a.label})`))}`,
      );
    return found.askId;
  });
  if (also.length) parameters.also = also;
  let compare: SourceReportChoices['compare'];
  let against: SourcePeriod | undefined;
  if (words.compare === undefined || words.compare === null)
    compare = base?.compare;
  else if (!dated)
    throw new SourceAskProblem(
      `“${source.label}” says what is there now: there is no other time to set beside it, unless "day" names one`,
    );
  else if (words.compare === 'before' || words.compare === 'yearBefore')
    compare = words.compare;
  else if (isBag(words.compare)) {
    const other = words.compare;
    against = {
      from: dayAt(other.from ?? other.through, 'from', 'compare.from'),
      through: dayAt(other.through ?? other.from, 'through', 'compare.through'),
    };
    if (against.from > against.through)
      throw new SourceAskProblem('"compare" ends before it begins');
  } else
    throw new SourceAskProblem(
      '"compare" is before (the time just before), yearBefore, or {"from", "through"}',
    );
  if (single && (compare || against)) {
    if (words.compare !== undefined && words.compare !== null)
      throw new SourceAskProblem(
        'Single rows are of one time: leave "compare" out, or "rows"',
      );
    compare = undefined;
    against = undefined;
  }
  if (single && by.length)
    throw new SourceAskProblem(
      'Single rows are not grouped: leave "by" out, or "rows"',
    );

  // ---- What the source asks of every report
  const chosen = new Map(
    (base?.chosen ?? []).map((one) => [one.choiceId, one.optionId]),
  );
  if (words.chosen !== undefined && words.chosen !== null) {
    if (!isBag(words.chosen))
      throw new SourceAskProblem('"chosen" is {"choice": "answer"}');
    for (const [name, answer] of Object.entries(words.chosen)) {
      const choice = named(
        name,
        source.chooses ?? [],
        (c) => c.choiceId,
        (c) => c.label,
      );
      const option =
        choice &&
        named(
          String(answer),
          choice.options,
          (o) => o.optionId,
          (o) => o.label,
        );
      if (!choice || !option)
        throw new SourceAskProblem(
          `"chosen" can say: ${listed((source.chooses ?? []).map((c) => `${local(c.choiceId)} (${c.label}: ${c.options.map((o) => o.optionId).join(' or ')})`))}`,
        );
      chosen.set(choice.choiceId, option.optionId);
    }
  }

  const asItStands =
    base !== null && !by.length && !single && line === undefined;
  const rest = asked.length > 0 || wanted.length > 0 || under !== undefined;
  const choices: SourceReportChoices = {
    sourceId: source.sourceId,
    ...(chosen.size && {
      chosen: [...chosen].map(([choiceId, optionId]) => ({
        choiceId,
        optionId,
      })),
    }),
    ...(keep && { keep }),
    rows: asItStands ? base.rows : { kind: 'by', columns: by },
    ...(day !== undefined && { day }),
    figures,
    total: base?.total ?? 'Total',
    // Where it stood is known of the whole report alone.
    ...(asItStands && !rest && base.balance && { balance: base.balance }),
    ...(compare && { compare }),
    ...(base?.opens && { opens: base.opens }),
    // EXPLAIN-1: what changed is said of the report's own lines and figures.
    ...(asItStands &&
      !wanted.length &&
      (compare !== undefined || against !== undefined) &&
      base.explain && { explain: base.explain }),
    csv: false,
  };
  // One statement has one currency or unit; other figures need rows of words.
  if (
    asItStands &&
    base.rows.kind === 'lines' &&
    new Set(
      figures.map((f) =>
        JSON.stringify(perOf(columns.find((c) => c.columnId === f.columnId)!)),
      ),
    ).size > 1
  )
    throw new SourceAskProblem(
      'The figures of one statement share one currency or unit: ask for them one after the other, or with "by"',
    );
  return {
    choices,
    taking: {
      ...(against && { against }),
      ...(line && { line }),
      ...(spans.size && { spans }),
      ...(holds.length && { holds }),
      ...(under && { under }),
      ...(single && { rows: page }),
    },
    parameters,
    asItStands,
    turned,
  };
}
