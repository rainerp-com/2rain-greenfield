/**
 * CHANGE-JOIN-1: a later change that only shows something stays when a part that
 * it shows ends: the same change, without that part in its lists of what is
 * shown. What checks, counts, sorts out or gives a right is never made smaller
 * in silence: it goes as a whole, and is named. It knows no kind.
 */
import type { Json } from './apply/shared.js';
import { takenOffOf } from './change-kinds/index.js';
import {
  parseCustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';
import { heldBy } from './taken-off.js';

/** The lists of a change that say what is shown, and in which order. Any other
 * list can mean more: a condition, a step, who. */
const SHOWN: ReadonlySet<string> = new Set([
  'columns',
  'fields',
  'upFront',
  'order',
  'hide',
  'relabel',
]);

export function lessOf(
  form: SingleCustomizationPatch,
  /** The IDs of what goes; worked out only for a change that only shows. */
  goes: () => ReadonlySet<string>,
): SingleCustomizationPatch | null {
  const stated = takenOffOf(form.kind);
  if ('cannot' in stated || heldBy(stated, form).length) return null;
  const gone = goes();
  const said = (value: unknown) =>
    [...gone].some((id) => JSON.stringify(value).includes(JSON.stringify(id)));
  // A later change can depend on a record type through its generated
  // design alone. A copy of the unchanged form is not a smaller view.
  if (!said(form)) return null;
  const without = (value: unknown, key: string): unknown => {
    if (Array.isArray(value))
      return (SHOWN.has(key) ? value.filter((one) => !said(one)) : value).map(
        (one: unknown) => without(one, ''),
      );
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value as Json).map(([step, one]) => [
        step,
        without(one, step),
      ]),
    );
  };
  const made = without(form, '');
  // Something else of it speaks of that part still.
  if (said(made)) return null;
  const parsed = parseCustomizationPatch(made);
  return parsed.status === 'parsed'
    ? (parsed.patch as SingleCustomizationPatch)
    : null;
}
