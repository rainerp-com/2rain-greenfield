/**
 * Which records a change to many is for, as the assistant writes it. Each word
 * narrows; one that is dropped leaves MORE records than were meant, up to all of
 * the company. So a word that is not taken here, and one that is not written as
 * it is read, refuses the whole plan (RECORD-TREE-1: "all jobs under this
 * machine" must never become all jobs).
 */
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';

const isObject = (value: unknown) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => typeof value === 'string';
const TAKEN: Readonly<
  Record<string, readonly [(value: unknown) => boolean, string]>
> = {
  queryId: [text, 'a text'],
  search: [text, 'a text'],
  view: [text, 'a text'],
  filters: [Array.isArray, 'a list'],
  conditions: [Array.isArray, 'a list'],
  parent: [isObject, '{"relationId", "recordId"}'],
  recordIds: [Array.isArray, 'a list'],
  archived: [(value) => typeof value === 'boolean', 'true or false'],
};

/** Why these records cannot be chosen so, or null. A word that is null is none. */
export function selectionProblem(
  selection: Readonly<Record<string, ImmutableJsonValue>>,
): string | null {
  for (const [word, value] of Object.entries(selection)) {
    const taken = Object.hasOwn(TAKEN, word) ? TAKEN[word]! : undefined;
    if (!taken)
      return `selection does not take "${word}", so more records than were meant would change: nothing is planned. ${
        word === 'under'
          ? 'List them with erp_query first and give their ids as recordIds, or say that it cannot be done at once.'
          : `It takes ${Object.keys(TAKEN).join(', ')}.`
      }`;
    if (value !== null && !taken[0](value))
      return `selection.${word} is ${taken[1]}; as it stands it would choose nothing out, and more records than were meant would change: nothing is planned.`;
  }
  return null;
}
