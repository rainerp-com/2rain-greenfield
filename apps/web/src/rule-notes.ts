import { parseFormulaValidationBindings } from '../../../packages/canonical-model/src/formula-validation-projection.js';
import { WHEN_THEN_RULE } from '../../../packages/customization/src/when-then.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { escapeHtml } from './html.js';

const known = new WeakMap<object, ReadonlyMap<string, string>>();

/** FACTS-OF-DATES-1: the owner's "When …, then …" beside each field and link
 * it asks about, read before anything is saved. It names no record. */
function notesOf(view: RequestRuntimeView): ReadonlyMap<string, string> {
  const payload = view.projections.formulaRule?.payload;
  if (typeof payload !== 'object' || payload === null) return new Map();
  let notes = known.get(payload);
  if (!notes) {
    const said = new Map<string, string[]>();
    for (const { rule } of parseFormulaValidationBindings(payload))
      if (WHEN_THEN_RULE.test(rule.ruleId))
        for (const id of rule.fieldAnchors)
          said.set(id, [...(said.get(id) ?? []), rule.message]);
    notes = new Map([...said].map(([id, all]) => [id, all.join(' ')]));
    known.set(payload, notes);
  }
  return notes;
}

export const ruleNote = (
  view: RequestRuntimeView,
  id: string,
): string | undefined => notesOf(view).get(id);

/** The same under the fields of an editor, which has no line for each. */
export const ruleNotes = (
  view: RequestRuntimeView,
  ids: readonly string[],
): string =>
  ids
    .flatMap((id) => {
      const note = ruleNote(view, id);
      return note
        ? [`<p class="form-hint" data-rule-note>${escapeHtml(note)}</p>`]
        : [];
    })
    .join('');
