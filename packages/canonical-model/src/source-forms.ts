/**
 * CHAT-BLOCK-1: the FORM the rows of a source have, part of the catalogue
 * `engine-sources.ts`. An engine says which of its own columns are the words of
 * a talk, where a running thing stands or whether a task is ticked off; a block
 * draws by the form alone and knows no engine. What a person may do there is in
 * `form-acts.ts`.
 *
 * | Form       | One row is                          | A block shows              |
 * |------------|-------------------------------------|----------------------------|
 * | `talk`     | something that was said or done     | the words in order, a box  |
 * | `standing` | a thing that runs, waits or is over | groups, Stop               |
 * | `ticks`    | something that has to be done       | a list to tick off         |
 * | `tree`     | a thing with others under it        | rows to open and close     |
 */
import type { FormAct } from './form-acts.js';

/** The forms whose rows the script of a page asks for, at a door. */
export const LIVE_FORMS = ['talk', 'standing', 'ticks'] as const;
/** RECORD-TREE-3: and one that is answered with the page, level by level. */
export const SOURCE_FORMS = [...LIVE_FORMS, 'tree'] as const;
export type SourceFormKind = (typeof SOURCE_FORMS)[number];
export const isLiveForm = (
  value: unknown,
): value is (typeof LIVE_FORMS)[number] =>
  LIVE_FORMS.some((one) => one === value);
export const isSourceForm = (value: unknown): value is SourceFormKind =>
  SOURCE_FORMS.some((one) => one === value);

/** Where a running thing stands, in the order a person meets it. */
export const STANDING_GROUPS = [
  ['needsYou', 'Needs you'],
  ['working', 'Working'],
  ['resting', 'Resting'],
  ['done', 'Done'],
] as const;
export type StandingGroup = (typeof STANDING_GROUPS)[number][0];

/** What an entry of a talk is. A reader that has another kind says `other`. */
export const TALK_ENTRIES = [
  /** By the person who looks. */
  'mine',
  /** By somebody else, with who. */
  'other',
  /** From another talk or to one, with its name; never the person's. */
  'between',
  /** What would be done, with yes and no. */
  'question',
  'done',
  'trouble',
] as const;
export type TalkEntryKind = (typeof TALK_ENTRIES)[number];

interface ColumnRef {
  readonly columnId: string;
}
/**
 * A talk is read from its end, and a page that has it open asks for what came
 * after the last row it saw. So its source needs an order in which a new row
 * comes last (a number, or a moment nobody sets back): one that sorts before is
 * seen only when the page is opened again.
 */
export interface TalkForm {
  readonly kind: 'talk';
  /** Which talk a row belongs to; the source can be narrowed by it. */
  readonly of: ColumnRef;
  readonly by: ColumnRef;
  readonly when: ColumnRef;
  readonly words: ColumnRef;
  /** A choice of `TALK_ENTRIES`; without it `mine` goes by the reader. */
  readonly entry?: ColumnRef;
  /** What its box is called, what stands in it, and what an empty talk says. */
  readonly box?: {
    readonly label: string;
    readonly hint: string;
    readonly empty?: string;
  };
  readonly takes: readonly FormAct<'talk'>[];
}
export interface StandingForm {
  readonly kind: 'standing';
  readonly name: ColumnRef;
  /** A choice of `STANDING_GROUPS`. */
  readonly group: ColumnRef;
  /** What it does now, in words. */
  readonly says: ColumnRef;
  readonly since: ColumnRef;
  /** The source of the talk that opens from a row, by the row's own ID. */
  readonly opens?: string;
  /** What one is called, and several, in small letters. */
  readonly called?: readonly [one: string, many: string];
  readonly takes: readonly FormAct<'standing'>[];
}
export interface TicksForm {
  readonly kind: 'ticks';
  readonly title: ColumnRef;
  /** A choice: `open`, `taken`, `done`, `dropped`. */
  readonly state: ColumnRef;
  readonly note?: ColumnRef;
  readonly takes: readonly FormAct<'ticks'>[];
}
/**
 * RECORD-TREE-3: rows that stand under one another. The answer says of each row
 * how deep it stands and what opens or closes it (`RecordPartAnswer`), so that
 * only the levels somebody opened are read.
 */
export interface TreeForm {
  readonly kind: 'tree';
  /** What a row is called; the others stand beside it. */
  readonly name: ColumnRef;
  readonly takes: readonly FormAct<'tree'>[];
}
export type SourceForm = TalkForm | StandingForm | TicksForm | TreeForm;

interface FormColumn {
  readonly columnId: string;
  readonly value: {
    readonly kind: string;
    readonly options?: readonly { readonly optionId: string }[];
  };
}
const TICK_STATES = ['open', 'taken', 'done', 'dropped'] as const;

/** Why a source does not have the form it says it has, or null. */
export function sourceFormProblem(
  form: SourceForm,
  columns: readonly FormColumn[],
  narrowedBy: readonly string[] = [],
): string | null {
  const of = ({ columnId }: ColumnRef) =>
    columns.find((column) => column.columnId === columnId)?.value;
  const wrong = (ref: ColumnRef | undefined, ...kinds: readonly string[]) =>
    ref !== undefined && !kinds.includes(of(ref)?.kind ?? '');
  const within = (ref: ColumnRef | undefined, known: readonly string[]) => {
    if (!ref) return true;
    const value = of(ref);
    return (
      value?.kind === 'choice' &&
      (value.options ?? []).every(({ optionId }) => known.includes(optionId))
    );
  };
  if (new Set(form.takes).size !== form.takes.length)
    return 'takes an act of its form twice';
  switch (form.kind) {
    case 'talk':
      return wrong(form.words, 'text') ||
        wrong(form.by, 'text') ||
        wrong(form.when, 'instant')
        ? 'is a talk without words, somebody who said them and a moment'
        : !narrowedBy.includes(form.of.columnId)
          ? 'is a talk that cannot be asked for by itself'
          : within(form.entry, TALK_ENTRIES)
            ? null
            : 'has a kind of entry that no talk has';
    case 'standing':
      return wrong(form.name, 'text') ||
        wrong(form.says, 'text') ||
        wrong(form.since, 'instant')
        ? 'stands somewhere without a name, words and a moment'
        : within(
              form.group,
              STANDING_GROUPS.map(([id]) => id),
            )
          ? null
          : 'stands in a group that is not known';
    case 'ticks':
      return wrong(form.title, 'text') || wrong(form.note, 'text')
        ? 'has something to tick off without a title'
        : within(form.state, TICK_STATES)
          ? null
          : 'is ticked off by a state that is not known';
    case 'tree':
      return wrong(form.name, 'text')
        ? 'has rows in a tree without a name'
        : null;
  }
}
