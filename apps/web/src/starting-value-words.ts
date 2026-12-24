import {
  startingValues,
  type CompiledStartingValue,
} from '../../../packages/canonical-model/src/starting-value-schema.js';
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
  return (
    rule &&
    `Leave it empty and it is filled in when you save, from “${rule.names.source}”. What you type stays, unless it is the same amount: then another link replaces it.`
  );
}
