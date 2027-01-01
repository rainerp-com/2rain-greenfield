import type { ImmutableJsonValue } from '../../../packages/runtime/src/request-runtime-view.js';
import { onlyNamesRecord } from '../../../packages/runtime/src/press-notes.js';
import { escapeHtml } from './html.js';

/**
 * PRICED-SUPPLY-1: what a press said when it succeeded. An engine that drafts
 * lines (bill, collect) commits with sentences about lines it left out, took
 * off or could not bill; they are stored with the press's receipt
 * (`capabilityResult.notes`), so a repeated request says them again. A page
 * that only said "done" would hide them. The engine returns them as the person
 * may read them; a page that kept a result longer than its own request asks
 * again first (`readablePressNotes`).
 */
export interface PressNotes {
  readonly notes: readonly string[];
  /** All the notes together only name this newly made record. */
  readonly onlyNamesRecord?: string;
  /** The engine counts what it drafts, and this press drafted nothing. */
  readonly nothingDrafted: boolean;
  /** LOST-SAYS-1: an old press sent again, which was taken back since. */
  readonly takenBack?: true;
}

const NONE: PressNotes = Object.freeze({ notes: [], nothingDrafted: false });

export function pressNotes(
  result: ImmutableJsonValue | undefined | null,
): PressNotes {
  if (!result || typeof result !== 'object' || Array.isArray(result))
    return NONE;
  const stored = result as Readonly<Record<string, ImmutableJsonValue>>;
  const { notes, drafted, takenBack } = stored;
  const named = onlyNamesRecord(stored);
  return {
    ...(named && { onlyNamesRecord: named }),
    notes: Array.isArray(notes)
      ? notes.filter((note): note is string => typeof note === 'string')
      : [],
    nothingDrafted: drafted === 0,
    ...(takenBack === true ? { takenBack: true as const } : {}),
  };
}

/** The presses of one Task together: nothing drafted only when none did. */
export function joinedPressNotes(presses: readonly PressNotes[]): PressNotes {
  if (!presses.length) return NONE;
  const notes = presses.flatMap((press) => press.notes);
  const named =
    notes.length === 1 && presses.find((p) => p.notes.length)?.onlyNamesRecord;
  return {
    notes,
    ...(named && { onlyNamesRecord: named }),
    nothingDrafted: presses.every(({ nothingDrafted }) => nothingDrafted),
    ...(presses.some(({ takenBack }) => takenBack) && { takenBack: true }),
  };
}

export const needsReadingBeforeOpen = (press: PressNotes, recordId: string) =>
  press.takenBack === true ||
  press.nothingDrafted ||
  (press.notes.length > 0 && press.onlyNamesRecord !== recordId);

/** What stands after the Task's name: never "done" when nothing was drafted. */
export const pressOutcomeWords = (press: PressNotes): string =>
  press.takenBack
    ? 'done before, and taken back since'
    : press.nothingDrafted
      ? 'nothing new was drafted'
      : press.notes.length
        ? 'done, with notes'
        : 'done';

/** The notes as a list; empty when the press said nothing. */
export const pressNotesHtml = (press: PressNotes): string =>
  press.notes.length
    ? `<ul data-task-notes>${press.notes
        .map((note) => `<li>${escapeHtml(note)}</li>`)
        .join('')}</ul>`
    : '';
