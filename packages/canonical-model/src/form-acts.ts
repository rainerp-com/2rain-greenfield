/**
 * CHAT-BLOCK-1: the second file of the one catalogue of what can be DONE
 * (`step-catalog.ts` is the first; `ACT_CATALOGUE` in `act-catalogue.ts` names
 * both). An act here is done at the press, without a page to review, because it
 * changes the talk or the list it stands in and NEVER A RECORD. Whatever
 * changes a record is an entry of `step-catalog.ts` or an operation, and goes
 * through the gateway with its own review and yes.
 *
 * A source says which of these it takes (`source-forms.ts`), and the half its
 * engine registers does them. `test/architecture/live-parts.test.ts` holds that
 * none can reach a record.
 */
import type { SourceFormKind } from './source-forms.js';

export interface FormActEntry {
  readonly form: SourceFormKind;
  /** What it does, for whoever puts the part on a page. */
  readonly does: string;
  /** What it changes: the talk or the list, and nothing else there is. */
  readonly changes: 'talk' | 'list';
  /** What a second press does. */
  readonly again: string;
  /** It is done to one row: the door asks for it, and that the person was
   * given it, before the engine hears of it. */
  readonly row: boolean;
  readonly refusals: Readonly<Record<string, string>>;
}

const GONE = 'This is not here any more.';
const entry = <F extends SourceFormKind>(
  form: F,
  does: string,
  again: string,
  refusals: Readonly<Record<string, string>> = {},
  row = false,
): FormActEntry & { readonly form: F } => ({
  form,
  does,
  changes: form === 'talk' ? 'talk' : 'list',
  again,
  row,
  refusals: { gone: GONE, ...refusals },
});

export const FORM_ACTS = {
  say: entry(
    'talk',
    'The person writes into the talk, or begins a new one.',
    'A new talk has its number from the page, so it is begun once.',
    {
      nothing: 'Write something, at most 4,000 letters.',
      over: 'Nothing more can be written here.',
    },
  ),
  /** The answer alone. What a yes sets going is a plan of the gateway's, bound
   * to the fingerprint that was shown and checked there once more. */
  answer: entry(
    'talk',
    'The person says yes or no to the question on the screen.',
    'A question is answered once; a second answer changes nothing.',
    {
      changed: 'This was answered already, or it changed. Look at it again.',
    },
    true,
  ),
  /** The one act here after which a record can stand as it did before. The act
   * only asks: the gateway puts it back, with its own rights and refusals. */
  undoLast: entry(
    'talk',
    'The person asks that the last thing done here is undone. The gateway puts the record back, as its own Undo does.',
    'It is undone once.',
    { nothing: 'Nothing to undo now.' },
  ),
  name: entry(
    'talk',
    'The person gives the talk another name.',
    'The newest name counts.',
    { nothing: 'A name has 1 to 120 letters.' },
  ),
  stop: entry(
    'standing',
    'It takes no further step. What was done stays.',
    'A second press finds it stopped.',
    {},
    true,
  ),
  stopAll: entry(
    'standing',
    'Everything here that works or waits takes no further step. What rests is left alone.',
    'A second press finds nothing at work.',
  ),
  add: entry(
    'ticks',
    'The person adds something that has to be done.',
    'A second press adds a second one.',
    { nothing: 'Say in a few words what has to be done.' },
  ),
  tick: entry(
    'ticks',
    'It is done, or open again.',
    'It is done once.',
    { over: 'This was already over, or was opened again. Look at the list.' },
    true,
  ),
  drop: entry(
    'ticks',
    'It is not to be done any more.',
    'It is dropped once.',
    {},
    true,
  ),
  /** The other one is a row the person was given too. */
  reorder: entry(
    'ticks',
    'It stands before another one.',
    'It stands where it was put last.',
    {},
    true,
  ),
} as const satisfies Readonly<Record<string, FormActEntry>>;
export type FormActKind = keyof typeof FORM_ACTS;
export type FormAct<F extends SourceFormKind = SourceFormKind> = {
  [K in FormActKind]: (typeof FORM_ACTS)[K]['form'] extends F ? K : never;
}[FormActKind];

/** Whether a form has an act at all; a source takes some of them. */
export const formHasAct = (form: SourceFormKind, act: string): boolean =>
  Object.hasOwn(FORM_ACTS, act) && FORM_ACTS[act as FormActKind].form === form;
