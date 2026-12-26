import {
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
  if (rule?.prices)
    return rule.prices.source.kind === 'lists'
      ? 'Leave it empty and it is filled in when you save, with the closest price for this customer, day and quantity. For another quantity it is asked again. What you type stays until you empty it, unless it is the same amount.'
      : `Leave it empty and it is filled in when you save, with what this supplier asks for so many${rule.prices.source.lastPaid ? ', or else the last price paid' : ''}. For another quantity it is asked again. What you type stays until you empty it, unless it is the same amount.`;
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
): string {
  return fields
    .flatMap(({ fieldId, label }) => {
      const note = startsAsNote(view, fieldId);
      return note
        ? [
            `<p class="form-hint" data-starts-as>${escapeHtml(`${label}: ${note}`)}</p>`,
          ]
        : [];
    })
    .join('');
}
