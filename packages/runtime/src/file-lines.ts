/**
 * BILL-IN-1: a paper with lines and links, for whoever fills a record from a
 * file: a person's press and a workflow go through `admitPaper` alike.
 *
 * It adds two things to `file-read.ts` and changes none of its rules. A LINE is
 * a small form of its own: each of its values is admitted as a field's is. A
 * LINK is the words by which the paper names a record; which record that is,
 * the server finds later, as the person. So the reader never hears of a record,
 * and a paper cannot name one by its ID.
 *
 * Nothing the reader gives as a line goes away in silence. This file names no
 * record type, reads no database and writes nothing.
 */
import type { CellPlace } from './file-cell.js';
import { rowName } from './file-proof.js';
import {
  admitObjects,
  fileNotices,
  fileReadParts,
  FileReadRefusal,
  FORM_FILL_LIMITS,
  fillKey,
  fillOutputSchema,
  fillSystemPrompt,
  replyParts,
  type DrawnField,
  type FieldProposal,
  type FileReaderModel,
  type FileReadInput,
  type FillField,
  type FormFillAnswer,
} from './file-read.js';
import type { FileTable } from './file-table.mjs';
import {
  RECORD_WITH_LINES_LIMITS,
  type GivenDifference,
  type GivenPlace,
  type RecordWithLinesRequest,
} from './record-with-lines.js';
import type { RequestRuntimeView } from './request-runtime-view.js';

/** As many as the one writer makes at once. */
export const PAPER_LINES_MAX = RECORD_WITH_LINES_LIMITS.lines;
/** The longest name or code a record is looked up by. */
const LINK_WORDS_MAX = 200;
const RECORD_ID = /^\s*[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\s*$/iu;

/** A link of a record, or a text field that picks one: found by its words. */
export interface PaperLink {
  readonly relationId: string;
  readonly label: string;
  /** A text field that keeps the record's ID, not a link of its own. */
  readonly field?: true;
}
interface PaperPart {
  readonly fields: readonly FillField[];
  readonly links: readonly PaperLink[];
  /** What else is drawn there: names to judge a heading by, never filled. */
  readonly others: readonly DrawnField[];
}
export interface PaperLines extends PaperPart {
  readonly entityId: string;
  /** Its link to the record, where the type has more than one. */
  readonly parentRelationId: string | null;
  readonly label: string;
}
export interface PaperTarget extends PaperPart {
  readonly formName: string;
  readonly lines: readonly PaperLines[];
}

export interface LinkWords extends Omit<
  FieldProposal,
  'fieldId' | 'value' | 'shown'
> {
  readonly relationId: string;
  readonly words: string;
}
export type PaperRow = Pick<FormFillAnswer, 'fields' | 'unsure' | 'unread'> & {
  readonly links: readonly LinkWords[];
};
export interface PaperAnswer extends FormFillAnswer {
  readonly links: readonly LinkWords[];
  /** By kind, in the order of the target; each row in the paper's order. */
  readonly lines: readonly {
    readonly entityId: string;
    readonly parentRelationId: string | null;
    readonly label: string;
    readonly rows: readonly PaperRow[];
  }[];
}

/** To the reader a link is a text like any other: the words that are printed. */
const asked = ({ fields, links }: PaperPart): FillField[] => [
  ...fields,
  ...links.map(({ relationId, label }): FillField => ({
    fieldId: relationId,
    label,
    help: 'its number, code or name exactly as printed',
    kind: 'textFieldType',
    maximumLength: LINK_WORDS_MAX,
    precision: null,
    scale: null,
    currency: null,
    unit: null,
    options: [],
    allowedTexts: null,
  })),
];
const kindKey = (index: number) => `k${String(index + 1)}`;

export function paperOutputSchema(
  target: PaperTarget,
  options: { readonly cells?: boolean } = {},
) {
  const form = fillOutputSchema(asked(target), options);
  if (target.lines.length === 0) return form;
  const kinds = target.lines.map((kind, index) => ({
    type: 'object',
    properties: {
      kind: { type: 'string', enum: [kindKey(index)] },
      values: fillOutputSchema(asked(kind), options).properties.fields,
    },
    required: ['kind', 'values'],
    additionalProperties: false,
  }));
  return {
    ...form,
    properties: {
      ...form.properties,
      lines: { type: 'array', items: { anyOf: kinds } },
    },
    required: ['fields', 'lines'],
  } as const;
}

export function paperSystemPrompt(
  target: PaperTarget,
  options: { readonly cells?: boolean } = {},
): string {
  const form = fillSystemPrompt(target.formName, asked(target), options);
  if (target.lines.length === 0) return form;
  return [
    form,
    'The form has lines. Give every line of the files once, in their order, as one entry of "lines": its kind, and its values with the keys of that kind.',
    'Never add lines together, leave one out or make one up. Subtotals, totals and tax are not lines unless they are printed among them.',
    ...target.lines.flatMap((kind, index) => [
      `${kindKey(index)}: ${kind.label}, with the values:`,
      // The fields in the very words a form of their own would have.
      ...fillSystemPrompt('', asked(kind), options)
        .split('\n')
        .filter((line) => /^- f\d+: /u.test(line)),
    ]),
  ].join('\n');
}

/** Values and links of one record, told apart again. */
function parted(
  part: PaperPart,
  { fields, unsure, unread }: Pick<PaperRow, 'fields' | 'unsure' | 'unread'>,
): PaperRow {
  const isLink = new Set(part.links.map(({ relationId }) => relationId));
  const links: LinkWords[] = [];
  const values: FieldProposal[] = [];
  const doubted = [...unsure];
  for (const proposal of fields) {
    const { fieldId, value, shown, ...rest } = proposal;
    void shown;
    if (!isLink.has(fieldId)) values.push(proposal);
    else if (RECORD_ID.test(value))
      doubted.push({ fieldId, label: rest.label, reason: 'notAccepted' });
    else links.push({ relationId: fieldId, words: value, ...rest });
  }
  return { fields: values, links, unsure: doubted, unread };
}

const twice = (proposal: FieldProposal, place: CellPlace): FieldProposal => ({
  ...proposal,
  check: proposal.check ?? 'cell',
  notes: [`${rowName(place)} is taken twice`, ...(proposal.notes ?? [])],
});

/** The rows between the first and the last one taken that no line came from. */
function rowsLeft(
  taken: ReadonlyMap<FileTable, ReadonlySet<number>>,
): string[] {
  return [...taken].flatMap(([table, rows]) => {
    const first = Math.min(...rows);
    const last = Math.max(...rows);
    const left = table.rows.filter(
      ({ row, cells }) =>
        row > first &&
        row < last &&
        !rows.has(row) &&
        cells.some(({ kind }) => kind !== 'empty'),
    );
    if (left.length === 0) return [];
    const named = left.slice(0, 5).map(({ row }) => rowName({ table, row }));
    return [
      `Not taken as a line: ${named.join(', ')}${left.length > 5 ? ` and ${String(left.length - 5)} more` : ''}.`,
    ];
  });
}

/** The reader's whole reply for this paper, admitted value by value. */
export function admitPaper(
  target: PaperTarget,
  files: readonly FileReadInput[],
  reply: string,
): PaperAnswer {
  const { fields, lines } = replyParts(reply);
  const form = admitObjects(asked(target), files, fields, target.others);
  if (target.lines.length > 0 && !Array.isArray(lines))
    throw new FileReadRefusal(502, 'The file could not be read. Try again.');
  const given = target.lines.length > 0 ? (lines as readonly unknown[]) : [];
  if (given.length > PAPER_LINES_MAX)
    throw new FileReadRefusal(
      413,
      `This has ${String(given.length)} lines; one record takes at most ${String(PAPER_LINES_MAX)} lines. Nothing was filled in.`,
    );
  const rows = target.lines.map((): PaperRow[] => []);
  const taken = new Map<FileTable, Set<number>>();
  let placeless = 0;
  for (const line of given) {
    const { kind, values } = (line ?? {}) as Record<string, unknown>;
    const at = target.lines.findIndex((_, index) => kindKey(index) === kind);
    if (at < 0 || !Array.isArray(values)) {
      placeless += 1;
      continue;
    }
    const own = target.lines[at]!;
    const read = admitObjects(asked(own), files, values, own.others, true);
    const again = new Set<string>();
    for (const [fieldId, { table, row }] of read.places)
      if (taken.get(table)?.has(row)) again.add(fieldId);
    for (const { table, row } of read.places.values())
      taken.set(table, (taken.get(table) ?? new Set()).add(row));
    rows[at]!.push(
      parted(own, {
        ...read,
        fields: read.fields.map((one) =>
          again.has(one.fieldId)
            ? twice(one, read.places.get(one.fieldId)!)
            : one,
        ),
      }),
    );
  }
  return {
    ...parted(target, form),
    lines: target.lines.map(({ entityId, parentRelationId, label }, at) => ({
      entityId,
      parentRelationId,
      label,
      rows: rows[at]!,
    })),
    notices: [
      ...fileNotices(files),
      ...(placeless
        ? [
            `${String(placeless)} ${placeless === 1 ? 'line' : 'lines'} of the file could not be placed.`,
          ]
        : []),
      ...rowsLeft(taken),
    ],
  };
}

/** The key of a field or link as the reader is told it, for a scripted one. */
export const paperKey = (part: PaperPart, id: string): string =>
  fillKey(asked(part).findIndex(({ fieldId }) => fieldId === id));

/**
 * The one road from checked files to an answer, for a person's press and for a
 * workflow. The reader is asked once; it has no tools and is told no ID.
 */
export async function readPaper(
  target: PaperTarget,
  files: readonly FileReadInput[],
  model: FileReaderModel,
  signal: AbortSignal,
): Promise<{ readonly reply: string; readonly answer: PaperAnswer }> {
  const pages = files.reduce((sum, file) => sum + file.pages, 0);
  if (pages > FORM_FILL_LIMITS.pdfPages)
    throw new FileReadRefusal(
      413,
      `Add at most ${String(FORM_FILL_LIMITS.pdfPages)} PDF pages at a time.`,
    );
  const cells = files.some((file) => file.tables);
  const turn = await model.read({
    system: paperSystemPrompt(target, { cells }),
    parts: fileReadParts(files),
    schema: paperOutputSchema(target, { cells }),
    signal,
  });
  if (turn.stop !== 'end')
    throw new FileReadRefusal(
      422,
      turn.stop === 'refusal'
        ? 'The assistant declined to read this file.'
        : 'The assistant could not finish reading. Try fewer files.',
    );
  return { reply: turn.text, answer: admitPaper(target, files, turn.text) };
}

/** Something a person has to look at, and where it stands. */
export interface PaperMark extends GivenPlace {
  /** It repeats something of the paper: told only to who may read that. */
  readonly quotes?: true;
  /** The field or link it is about; null: the line, or the paper itself. */
  readonly id: string | null;
  readonly reason: string;
}
export interface PaperGiven {
  readonly given: Pick<RecordWithLinesRequest, 'values' | 'links' | 'lines'>;
  /** Everything that stands empty or needs a look, in the paper's order. */
  readonly marks: readonly PaperMark[];
}
export interface PaperReading extends PaperGiven {
  readonly answer: PaperAnswer;
  /** Figures the design works out: a paper's own are compared, never put in. */
  readonly compared: readonly string[];
}
/** What the server knows of a paper for one record type, for any page. */
export interface PaperService {
  /** Null: no record of this type can be made from given values. */
  targetOf(
    view: RequestRuntimeView,
    entityId: string,
  ): Promise<PaperTarget | null>;
  /** Finds what the paper names, as this person. */
  given(
    view: RequestRuntimeView,
    paper: {
      readonly company: string;
      readonly target: PaperTarget;
      readonly answer: PaperAnswer;
    },
  ): Promise<PaperReading>;
  /** Figures that are not what the design works out of these lines; null: they
   * cannot be compared, because something is missing or cannot stand. It is a
   * rehearsal of the one writer, always undone. */
  compare(
    view: RequestRuntimeView,
    record: {
      readonly entityId: string;
      readonly company: string;
      readonly given: PaperGiven['given'];
    },
  ): Promise<readonly GivenDifference[] | null>;
}
