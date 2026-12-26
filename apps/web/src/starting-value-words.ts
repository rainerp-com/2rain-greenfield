import {
  mayBeLeftEmpty,
  startingValues,
  type CompiledStartingValue,
} from '../../../packages/canonical-model/src/starting-value-schema.js';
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
/** Under a link that is already chosen for the person. */
export const suggestedFrom = (from: string): string =>
  `Suggested from “${from}”. Save to keep it, or choose another one.`;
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
/** "Leave this empty": blank is filled in, ticked is not. */
export function leaveEmptyBox(
  view: RequestRuntimeView,
  fieldId: string,
  label: string,
  {
    name = `${LEAVE_EMPTY}${fieldId}`,
    checked = false,
    locked = false,
    form,
  }: {
    readonly name?: string;
    readonly checked?: boolean;
    readonly locked?: boolean;
    readonly form?: string;
  } = {},
): string {
  if (!mayLeaveEmpty(view, fieldId)) return '';
  const of = form ? ` form="${escapeHtml(form)}"` : '';
  return ` <label class="leave-empty"><input type="checkbox" name="${escapeHtml(name)}" value="yes"${of}${checked ? ' checked' : ''}${locked ? ' disabled' : ''}> ${escapeHtml(`Leave “${label}” empty`)}</label>`;
}
/** The fields and links ticked on the form of a new record. */
export const leftEmptyOf = (
  submission: Readonly<Record<string, string | undefined>>,
): readonly string[] =>
  Object.entries(submission)
    .filter(([key, value]) => key.startsWith(LEAVE_EMPTY) && value === 'yes')
    .map(([key]) => key.slice(LEAVE_EMPTY.length));
