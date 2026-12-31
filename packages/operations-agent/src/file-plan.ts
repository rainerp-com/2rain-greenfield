/**
 * EXCEL-IN-1: a file that a person gave the AI, on its way to the same check,
 * the same review and the same yes as on the page of "Records from a file".
 *
 * The AI says which file, where it goes and what the person told it of a
 * column. It never reads the rows and never writes one: the engine reads,
 * checks and names them, so a file of thirty rows and one of thirty thousand
 * cost it the same. What it cannot know it is told to ask.
 */
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { ColumnReads } from '../../runtime/src/import-profile/sheet-table.js';
import type {
  FileImportFile,
  FileImportState,
  FileJobState,
  FileKept,
} from '../../runtime/src/record-file-import.js';
import { BulkWordsError } from './bulk-plan.js';
import type { ConfirmationClass } from './risk.js';

type Bag = Readonly<Record<string, ImmutableJsonValue>>;
const isBag = (value: unknown): value is Bag =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const n = (count: number) => count.toLocaleString('en-US');
const records = (count: number) =>
  `${n(count)} ${count === 1 ? 'record' : 'records'}`;
const same = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

/** What a plan keeps of a file, beside its job. */
export interface PlannedFile {
  readonly sentence: string;
  readonly review: {
    readonly columns: readonly string[];
    readonly rows: readonly (readonly string[])[];
  };
  /** Rows that are not saved or stay, each with why. */
  readonly more: readonly string[];
  readonly href?: string;
  /** What it does, as the limits of a company sort it, and to which types. */
  readonly kinds: readonly ConfirmationClass[];
  readonly types: readonly string[];
  /** The steps by which it does so, and the type of each, in one order: a limit
   * can be on one of them alone. */
  readonly steps: readonly string[];
  readonly stepTypes: readonly string[];
}

/** What stands in the file, for the AI to say where it goes. */
export const keptAnswer = (
  file: FileKept,
  into: readonly { readonly into: string; readonly name: string }[],
): ImmutableJsonValue => ({
  outcome: 'sayWhere',
  file: file.name,
  sheets: file.sheets.map((sheet) => ({
    ...(sheet.name && { sheet: sheet.name }),
    rows: sheet.rows,
    headerRow: sheet.headerRow,
    columns: sheet.columns.map(({ name, sample }) => ({ name, sample })),
    ...(sheet.problem && { problem: sheet.problem }),
  })),
  into: into.map((one) => ({ ...one })),
  next: into.length
    ? 'plan again with "into"; if two could be meant, ask the person'
    : 'no record type takes a file from this person here: say so. Somebody who may change the application can set up “Records from a file” in Customize.',
});

type Match = Extract<FileImportState, { stage: 'match' }>;

/** What the AI said of a file, on top of what the columns propose. */
export function fileOfWords(
  file: FileKept,
  reading: ImmutableJsonValue | undefined,
  match?: Match,
): FileImportFile {
  const said: Bag = isBag(reading) ? reading : {};
  const sheet =
    said.sheet === undefined || said.sheet === null
      ? undefined
      : file.sheets.find(
          (one) =>
            same(one.name, String(said.sheet)) ||
            String(one.sheet) === String(said.sheet),
        );
  if (said.sheet != null && !sheet)
    throw new BulkWordsError(
      `sheet: one of ${file.sheets.map(({ name }) => name).join(', ')}`,
    );
  const base = {
    bytes: new Uint8Array(),
    name: file.name,
    job: file.job,
    ...(sheet && { sheet: sheet.sheet }),
    ...(Number.isInteger(said.headerRow) && {
      headerRow: Number(said.headerRow),
    }),
  };
  if (!match) return base;
  const headings = match.columns.map(({ header }) => header);
  const by = (what: string): ReadonlyMap<number, ImmutableJsonValue> => {
    const given = said[what];
    if (given === undefined || given === null) return new Map();
    if (!isBag(given))
      throw new BulkWordsError(`${what}: {heading of the file: value}`);
    return new Map(
      Object.entries(given).map(([heading, value]) => {
        const at = headings.findIndex((one) => same(one, heading));
        if (at < 0)
          throw new BulkWordsError(
            `${what}: the file has no column ${heading}; it has ${headings.join(', ')}`,
          );
        return [at, value!] as const;
      }),
    );
  };
  const fieldOf = (value: ImmutableJsonValue): string | null => {
    if (value === null) return null;
    const found = match.fields.filter(
      ({ fieldId, label }) => fieldId === value || same(label, String(value)),
    );
    if (found.length !== 1)
      throw new BulkWordsError(
        `columns: ${String(value)} is ${found.length ? 'more than one field' : 'no field'}; it is one of ${match.fields.map(({ label }) => label).join(', ')}, or null to leave the column out`,
      );
    return found[0]!.fieldId;
  };
  const columns = by('columns');
  const currencies = by('currencies');
  const reads = by('reads');
  const totals = isBag(said.totals) ? Object.entries(said.totals) : [];
  return {
    ...base,
    choices: match.columns.map(({ proposal }, at) =>
      columns.has(at)
        ? fieldOf(columns.get(at)!)
        : proposal.kind === 'field'
          ? proposal.fieldId
          : null,
    ),
    currencies: match.columns.map((_, at) =>
      currencies.get(at) == null
        ? null
        : String(currencies.get(at)).toUpperCase(),
    ),
    reads: match.columns.map((_, at) => readsOf(reads.get(at))),
    ...(said.repeats === 'each' || said.repeats === 'one'
      ? { repeats: said.repeats }
      : {}),
    ...joinedOf(said.joined),
    ...wayOf(said.way, match.ways),
    ...meansOf(said.means, fieldOf),
    ...(Array.isArray(said.kinds) && {
      kinds: said.kinds.map((kind) => {
        const found = match.kinds?.find(
          ({ optionId, label }) =>
            optionId === kind || same(label, String(kind)),
        );
        if (!found)
          throw new BulkWordsError(
            `kinds: some of ${(match.kinds ?? []).map(({ label }) => label).join(', ')}`,
          );
        return found.optionId;
      }),
    }),
    typed: Object.fromEntries(
      totals.map(([name, value]) => [fieldOf(name)!, String(value)]),
    ),
  };
}
/** What the whole list is, of the ways its step names. */
function wayOf(
  value: ImmutableJsonValue | undefined,
  ways: Match['ways'],
): Pick<FileImportFile, 'way'> {
  if (value === undefined || value === null || !ways) return {};
  const found = ways.choices.find(({ id }) => id === value);
  if (!found)
    throw new BulkWordsError(
      `way: one of ${ways.choices.map(({ id, label }) => `${id} (${label})`).join(', ')}`,
    );
  return { way: found.id };
}
/** What the person said of records whose rows may be there twice: one answer for
 * all, or one for each by its first row. */
function joinedOf(
  value: ImmutableJsonValue | undefined,
): Pick<FileImportFile, 'joined'> {
  if (value === undefined || value === null) return {};
  const is = (one: ImmutableJsonValue): one is 'one' | 'twice' | 'out' =>
    one === 'one' || one === 'twice' || one === 'out';
  const given = isBag(value) ? value : { all: value };
  const rows: Record<string, 'one' | 'twice' | 'out'> = {};
  let all: 'one' | 'twice' | undefined;
  for (const [row, answer] of Object.entries(given)) {
    if (!is(answer!) || !(row === 'all' || /^\d{1,7}$/u.test(row)))
      throw new BulkWordsError(
        'joined: one, twice or out for all of them, or {first row: one, twice or out, "all": ...}',
      );
    if (row !== 'all') rows[row] = answer;
    else if (answer !== 'out') all = answer;
  }
  return { joined: { ...(all && { all }), rows } };
}
/** What the person said that words of the file stand for: {field: {word: what}}. */
function meansOf(
  value: ImmutableJsonValue | undefined,
  fieldOf: (value: ImmutableJsonValue) => string | null,
): Pick<FileImportFile, 'means'> {
  if (value === undefined || value === null) return {};
  if (!isBag(value))
    throw new BulkWordsError(
      'means: {field: {word of the file: what it is here}}',
    );
  return {
    means: Object.fromEntries(
      Object.entries(value).map(([field, words]) => {
        if (!isBag(words!))
          throw new BulkWordsError(
            'means: {field: {word of the file: what it is here}}',
          );
        return [
          fieldOf(field)!,
          Object.fromEntries(
            Object.entries(words).map(([word, is]) => [word, String(is ?? '')]),
          ),
        ];
      }),
    ),
  };
}
const READS: Readonly<Record<keyof ColumnReads, readonly string[]>> = {
  percent: ['whole', 'fraction'],
  numbers: ['dot', 'comma'],
  dates: ['dayFirst', 'monthFirst'],
};
function readsOf(value: ImmutableJsonValue | undefined): ColumnReads | null {
  if (!isBag(value)) return null;
  for (const [about, answer] of Object.entries(value))
    if (
      !Object.hasOwn(READS, about) ||
      !READS[about as keyof ColumnReads].includes(String(answer))
    )
      throw new BulkWordsError(
        `reads: {heading: {${Object.entries(READS)
          .map(([key, answers]) => `"${key}": ${answers.join('|')}`)
          .join(' or ')}}}`,
      );
  return value as ColumnReads;
}

/** Why the rows are not checked yet, and what the person has to say. */
export function notReadAnswer(
  name: string,
  into: string,
  state: FileImportState,
): ImmutableJsonValue {
  if (state.stage !== 'match')
    return {
      outcome: 'notRead',
      file: name,
      into,
      problem:
        ('problem' in state ? state.problem : undefined) ??
        'It cannot be read this way.',
      ...('chosen' in state && state.chosen
        ? {
            sheets: state.chosen.sheets.map((sheet) => sheet.name),
            headerRow: state.chosen.headerRow,
          }
        : {}),
    };
  const label = (fieldId: string | null | undefined) =>
    state.fields.find((field) => field.fieldId === fieldId)?.label ?? null;
  const goesTo = (at: number) =>
    state.choices
      ? (state.choices[at] ?? null)
      : state.columns[at]!.proposal.kind === 'field'
        ? state.columns[at]!.proposal.fieldId
        : null;
  return {
    outcome: 'notRead',
    file: name,
    into,
    ...(state.problem && { problem: state.problem }),
    columns: state.columns.map(({ header, sample }, at) => ({
      name: header,
      sample,
      goesTo: label(goesTo(at)),
      ...(state.money.includes(goesTo(at) ?? '') && {
        currency: state.currencies?.[at] ?? 'not said',
      }),
    })),
    fields: state.fields.map((field) => field.label),
    ...(state.missing.length > 0 && { missing: [...state.missing] }),
    ...(state.kinds && { kinds: state.kinds.map((kind) => kind.label) }),
    ...(state.asks?.length && {
      questions: state.asks.map(({ column, about, example, row, answers }) => ({
        column: state.columns[column]!.header,
        about,
        example,
        row,
        answers: answers.map((one) => ({ ...one })),
      })),
    }),
    ...(state.ways && {
      way: {
        about: state.ways.label,
        choices: state.ways.choices.map((one) => ({ ...one })),
      },
    }),
    ...(state.repeated && {
      sameRows: {
        groups: state.repeated.groups,
        some: state.repeated.some.map((rows) => [...rows]),
      },
    }),
    ...(state.words?.length && {
      words: state.words.slice(0, 40).map((one) => ({
        field: one.label,
        word: one.word,
        row: one.row,
        ...(one.says && { why: one.says }),
        choices: one.choices.slice(0, 60).map((each) => ({ ...each })),
      })),
    }),
    ...(state.apart && {
      maybeTwice: {
        ...(state.apart.within && {
          about: `one ${state.apart.within} on several rows: one = each row is a line of its own, twice = written twice`,
        }),
        records: state.apart.count,
        some: state.apart.some
          .slice(0, 20)
          .map(({ row, rows, name, same }) => ({
            firstRow: row,
            rows: rows.slice(0, 20),
            name,
            found: same ? 'some rows are the same' : 'its rows stand apart',
          })),
      },
    }),
    next: 'plan again with "reading": {"columns": {name: field or null}, "currencies": {name: code}, "reads": {name: {about: value}}, "repeats": each (separate records) or one (written twice), "joined": for "maybeTwice", one (one record with all these rows), twice (written twice, take it once) or out (leave it out), for all or as {firstRow: answer, "all": answer}, "kinds": [...], "means": for "words", {field: {word: id of a choice, or empty to leave it out}}, "way": where "way" is asked, the id of a choice}. Take the answers from what the person said; what they did not say, ask them. Never guess a currency, how a number or date is read, or what rows that are the same are.',
  };
}

const money = (value: string, currency: string | null) =>
  `${value}${currency ? ` ${currency}` : ''}`;

/** The card of a checked file, or of taking one back: all the yes is given to. */
export function fileCard(
  { job, review, undo, refused = [], givenBack, stay = [] }: FileJobState,
  noun: string,
): Pick<PlannedFile, 'sentence' | 'review' | 'more'> | null {
  if (undo) {
    const rest = job.skipped + job.failed - stay.length;
    const { how, later, moves = [] } = undo;
    const own = undo.records - (later?.records ?? 0);
    const plain = (text: string) => text.replace(/\.$/u, '');
    return {
      sentence: how
        ? [
            `takes “${job.name}” back: ${records(undo.records)}`,
            ...(own > 0
              ? [`${later ? `${n(own)} of them: ` : ''}${plain(how)}`]
              : []),
            ...(later
              ? [
                  `${n(later.records)} of them stayed because the month was closed: ${plain(later.how)}`,
                ]
              : []),
            ...moves.map(
              ({ currency, total }) =>
                `Together ${money(total, currency)} is undone`,
            ),
          ].join('. ')
        : `takes “${job.name}” back: ${records(undo.records)}. What the file made is archived: it no longer shows in lists, is kept, and can be brought back. What it changed gets its old values again. A record that something uses, or that somebody changed or worked on since, stays and is named`,
      review: { columns: [], rows: [] },
      more: [
        ...stay.map(
          ({ row, name, why }) => `Stays: row ${n(row)}, ${name}. ${why}`,
        ),
        ...(rest > 0 ? [`And ${n(rest)} more stay.`] : []),
      ],
    };
  }
  if (!review) return null;
  const not = (givenBack?.rows ?? refused.length) - refused.length;
  const parts = [
    `adds ${records(review.new)}${review.lines ? ` with ${n(review.lines)} ${review.lines === 1 ? 'line' : 'lines'}` : ''} from “${job.name}”: ${noun}`,
    ...(review.change
      ? [`Changes ${records(review.change)} that are there`]
      : []),
    ...(review.again
      ? [
          `${records(review.again)} of them came in before and went when that import was taken back; they are made anew, as the file says now`,
        ]
      : []),
    ...(review.same
      ? [
          `${records(review.same)} ${review.same === 1 ? 'is' : 'are'} in already and not added again`,
        ]
      : []),
    ...(review.wrong
      ? [
          `${records(review.wrong)} ${review.wrong === 1 ? 'is' : 'are'} wrong and not saved`,
        ]
      : []),
    ...review.makes.map(
      ({ label, count }) =>
        `Makes ${records(count)} of ${label} because a row names ${count === 1 ? 'it' : 'them'}`,
    ),
    ...review.totals.map(
      ({ label, currency, sum, filled }) =>
        `${label} together ${money(sum, currency)}${filled ? `, and ${money(filled.sum, currency)} from your own setup for ${records(filled.records)} without one` : ''}`,
    ),
    ...review.typed.map(
      ({ label, total, currency }) =>
        `All rows add up to ${money(total, currency)}, the total of ${label} you said`,
    ),
    ...(review.differs.records
      ? [
          `In ${records(review.differs.records)} your own setup says something else than the file: ${review.differs.some.join('; ')}`,
        ]
      : []),
    ...(review.does && review.new + review.change > 0
      ? [review.does.replace(/\.$/u, '')]
      : []),
    ...(review.follows ?? []).map(
      ({ label, currency, sum }) => `${label} together ${money(sum, currency)}`,
    ),
    // Where the step shows a table and no sums, this is what it books.
    ...(review.follows?.length
      ? []
      : (review.moves ?? []).map(
          ({ currency, total }) => `Books ${money(total, currency)} together`,
        )),
    ...(review.missing?.length
      ? [
          `Rows name these, and nobody has them here: ${review.missing.join(', ')}`,
        ]
      : []),
    ...(review.leftOutCount
      ? [
          `${n(review.leftOutCount)} rows left out as totals, repeated headings or rows that are there twice`,
        ]
      : []),
    ...(review.ignored.length
      ? [`Columns left out: ${review.ignored.join(', ')}`]
      : []),
    ...review.notes.map((note) => note.replace(/\.$/u, '')),
    ...(review.tells ?? []).flatMap(({ sentences, tables }) => [
      ...sentences.map((one) => one.replace(/\.$/u, '')),
      ...tables.map(
        ({ title, columns, rows }) =>
          `${title}: ${rows.map((cells) => cells.map((cell, at) => (at ? `${columns[at] ?? ''} ${cell}` : cell)).join(', ')).join('; ')}`,
      ),
    ]),
  ];
  return {
    sentence: parts.join('. '),
    review: review.examples.length
      ? {
          columns: ['Row', ...review.columns],
          rows: review.examples.map(({ row, cells, more }) => [
            `${String(row)}${more ? ` and ${n(more)} more` : ''}`,
            ...cells,
          ]),
        }
      : {
          columns: ['Row', 'Record', 'Now', 'Becomes'],
          rows: review.changes.map(({ row, name, changes }) => [
            String(row),
            name,
            changes
              .map(({ label, from }) => `${label} ${from || 'empty'}`)
              .join('; '),
            changes.map(({ label, to }) => `${label} ${to}`).join('; '),
          ]),
        },
    more: [
      ...(review.examples.length
        ? review.changes.map(
            ({ row, name, changes }) =>
              `Changes: row ${n(row)}, ${name}: ${changes.map(({ label, from, to }) => `${label} ${from || 'empty'} becomes ${to}`).join('; ')}`,
          )
        : []),
      ...refused.map(
        ({ row, reason }) => `Not saved: row ${n(row)}. ${reason}`,
      ),
      ...(not > 0 ? [`And ${n(not)} more rows are not saved.`] : []),
    ],
  };
}
