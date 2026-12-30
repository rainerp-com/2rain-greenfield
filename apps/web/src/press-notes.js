import { escapeHtml } from './html.js';
const NONE = Object.freeze({ notes: [], nothingDrafted: false });
export function pressNotes(result) {
    if (!result || typeof result !== 'object' || Array.isArray(result))
        return NONE;
    const { notes, drafted, takenBack } = result;
    return {
        notes: Array.isArray(notes)
            ? notes.filter((note) => typeof note === 'string')
            : [],
        nothingDrafted: drafted === 0,
        ...(takenBack === true ? { takenBack: true } : {}),
    };
}
/** The presses of one Task together: nothing drafted only when none did. */
export const joinedPressNotes = (presses) => presses.length
    ? {
        notes: presses.flatMap(({ notes }) => notes),
        nothingDrafted: presses.every(({ nothingDrafted }) => nothingDrafted),
    }
    : NONE;
/** What stands after the Task's name: never "done" when nothing was drafted. */
export const pressOutcomeWords = (press) => press.takenBack
    ? 'done before, and taken back since'
    : press.nothingDrafted
        ? 'nothing new was drafted'
        : press.notes.length
            ? 'done, with notes'
            : 'done';
/** The notes as a list; empty when the press said nothing. */
export const pressNotesHtml = (press) => press.notes.length
    ? `<ul data-task-notes>${press.notes
        .map((note) => `<li>${escapeHtml(note)}</li>`)
        .join('')}</ul>`
    : '';
