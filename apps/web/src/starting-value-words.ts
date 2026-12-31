import { createHash } from 'node:crypto';

import {
  mayBeLeftEmpty,
  startingValues,
  type CompiledStartingValue,
} from '../../../packages/canonical-model/src/starting-value-schema.js';
import {
  chosenWords,
  guessWords,
} from '../../../packages/canonical-model/src/starting-value.js';
import type { SuggestedStart } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { escapeHtml } from './html.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

type Rules = ReadonlyMap<string, CompiledStartingValue>;
const known = new WeakMap<object, Rules>();

/** LOOKUP-KEEP-1: the fields of this release that start from another record. */
function rulesOf(view: RequestRuntimeView): Rules {
  const payload = view.projections.operation.payload as {
    readonly operations?: readonly {
      readonly inputContract?: {
        readonly resolvedValues?: readonly CompiledStartingValue[];
      };
    }[];
  } | null;
  if (typeof payload !== 'object' || payload === null) return new Map();
  let rules = known.get(payload);
  if (!rules) {
    rules = new Map(
      (payload.operations ?? [])
        .flatMap((one) => startingValues(one.inputContract?.resolvedValues))
        .map((rule) => [rule.fieldId, rule] as const),
    );
    known.set(payload, rules);
  }
  return rules;
}

/** What a form says under such a field: no value, only where it comes from. */
export function startsAsNote(
  view: RequestRuntimeView,
  fieldId: string,
): string | undefined {
  const rule = rulesOf(view).get(fieldId);
  if (rule?.prices)
    return rule.prices.source.kind === 'lists'
      ? 'Leave it empty and it is filled in when you save, with the closest price for this customer, day and quantity. For another quantity it is asked again. What you type stays until you empty it, unless it is the same amount.'
      : `Leave it empty and it is filled in when you save, with what this supplier asks for so many${rule.prices.source.lastPaid ? ', or else the last price paid' : ''}. For another quantity it is asked again. What you type stays until you empty it, unless it is the same amount.`;
  // CHOICE-MEMORY-1.
  if (rule?.remembers) {
    const same = rule.remembers.same.map(({ name }) => `“${name}”`);
    return `Leave it blank and what was chosen before is proposed when you save, if ${same.join(', ').replace(/, (?=[^,]*$)/u, ' and ')} ${same.length > 1 ? 'are' : 'is'} the same.`;
  }
  // LINK-START-1: a link, a choice, a text, or a value from several places.
  if (rule?.places) {
    const from = rule.places
      .map(({ name }) => `“${name}”`)
      .join(', otherwise ');
    if (rule.suggest)
      return `Leave it blank and one is suggested when you save, from ${from}. Nothing is saved before you have seen it.`;
    const last =
      rule.otherwise?.kind === 'fixed'
        ? `, otherwise ${rule.otherwise.value}`
        : '';
    if (rule.referenceValueFieldId !== undefined)
      return `Leave it empty and it is filled in when you save, from ${from}${last}. What you type stays.`;
    return `Leave it blank and it is filled in when you save, from ${from}. What you choose stays.`;
  }
  if (rule && rule.relationId === undefined)
    return `Leave it empty and it is filled in when you save, from “${rule.names.source}”. It then stays, also when “${rule.names.source}” is changed later or follows another link: empty it and save to have it worked out again.`;
  return (
    rule &&
    `Leave it empty and it is filled in when you save, from “${rule.names.source}”. What you type stays, unless it is the same amount: then another link replaces it.`
  );
}

/** The same under the fields of an editor, which has no line for each. */
export function startsAsNotes(
  view: RequestRuntimeView,
  fields: readonly { readonly fieldId: string; readonly label: string }[],
  /** A new record: its boxes stand beside the notes. */
  box: (field: {
    readonly fieldId: string;
    readonly label: string;
  }) => string = () => '',
): string {
  return fields
    .flatMap((field) => {
      const note = startsAsNote(view, field.fieldId);
      return note
        ? [
            `<p class="form-hint" data-starts-as>${escapeHtml(`${field.label}: ${note}`)}${box(field)}</p>`,
          ]
        : [];
    })
    .join('');
}

/** Before the ID of a link whose suggestion the person has seen. */
export const SUGGESTION_SEEN = 'suggested:';
/** CHOICE-MEMORY-1, before the ID of a field that held a proposal; its value is
 * what was proposed. A person who empties the field has seen it, and it stays
 * empty; one who keeps it checked it. */
export const PROPOSAL_SEEN = 'proposed:';
/** FIRST-GUESS-1, before the ID of a field a guess was asked for already; its
 * value stands for the words it was asked with. */
export const GUESS_ASKED = 'guessed:';
/** Stands for the words a guess is asked with: all that is typed but what was
 * proposed, so that a proposal that is kept or changed asks nothing again. */
export const guessWordsPrint = (
  typed: readonly (Readonly<Record<string, unknown>> | undefined)[],
  proposed: ReadonlySet<string>,
): string =>
  createHash('sha256')
    .update(
      JSON.stringify(
        typed.map((one) =>
          Object.entries(one ?? {})
            .filter(
              ([id, value]) =>
                !proposed.has(id) &&
                value !== undefined &&
                value !== null &&
                value !== '',
            )
            .sort(([a], [b]) => (a < b ? -1 : 1)),
        ),
      ),
    )
    .digest('hex');
/** FIRST-GUESS-1: the fields and links a guess may be made for. */
export const guessedFieldIds = (view: RequestRuntimeView): readonly string[] =>
  [...rulesOf(view).values()].flatMap(({ fieldId, remembers }) =>
    remembers?.guess ? [fieldId] : [],
  );
/** The IDs behind such a mark, with what it holds. */
export const marked = (
  submission: Readonly<Record<string, string | undefined>>,
  mark: string,
): ReadonlyMap<string, string> =>
  new Map(
    Object.entries(submission).flatMap(([key, value]) =>
      key.startsWith(mark) && value
        ? [[key.slice(mark.length), value] as const]
        : [],
    ),
  );
/** Under a link that is already chosen for the person. */
export const suggestedFrom = (from: string): string =>
  `Suggested from “${from}”. Save to keep it, or choose another one.`;
/** CHOICE-MEMORY-1: the same of any field; `told` is what this person may know
 * of the earlier choices. */
export const proposalNote = ({
  from,
  told,
  guess,
}: Pick<SuggestedStart, 'from' | 'told' | 'guess'>): string =>
  guess !== undefined
    ? `${guessWords(guess)}${/[.!?…]$/u.test(guess) ? '' : '.'} Save to keep it, or choose another one.`
    : told
      ? `Proposed: ${chosenWords(told)}. Save to keep it, or choose another one.`
      : suggestedFrom(from ?? '');
/** Above the form: why nothing was saved yet. */
export const SUGGESTED_FIRST =
  'Nothing was saved yet. What you left blank has a suggestion: look at it, change it if it is not right, and save again.';

/** Before the ID of a field or link a person leaves empty on purpose. */
export const LEAVE_EMPTY = 'leaveEmpty:';
/** Whether blank means "fill it in", so that "none" needs a box of its own. */
export function mayLeaveEmpty(
  view: RequestRuntimeView,
  fieldId: string,
): boolean {
  const rule = rulesOf(view).get(fieldId);
  return (
    rule !== undefined && mayBeLeftEmpty({ resolvedValues: [rule] }).length > 0
  );
}
/** The fields and links ticked on the form of a new record. */
export const leftEmptyOf = (
  submission: Readonly<Record<string, string | undefined>>,
): readonly string[] =>
  Object.entries(submission)
    .flatMap(([key, value]) => {
      if (key.startsWith(LEAVE_EMPTY))
        return value === 'yes' ? [key.slice(LEAVE_EMPTY.length)] : [];
      if (!key.startsWith(PROPOSAL_SEEN) || !value) return [];
      const id = key.slice(PROPOSAL_SEEN.length);
      return submission[`value:${id}`] || submission[`relation:${id}`]
        ? []
        : [id];
    })
    .filter((id, at, all) => all.indexOf(id) === at);

/** CHOICE-MEMORY-1: what the form had proposed, by field. */
export const proposedOf = (
  submission: Readonly<Record<string, string | undefined>>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(submission).flatMap(([key, value]) =>
      key.startsWith(PROPOSAL_SEEN) && value
        ? [[key.slice(PROPOSAL_SEEN.length), value]]
        : [],
    ),
  );
