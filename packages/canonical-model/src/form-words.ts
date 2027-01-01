/**
 * What the forms of a design say about how a field is read, wherever its value
 * stands: a text that a form offers as a choice is kept by a code and read by
 * the words beside it, and a date with a time that a form keeps as a day alone
 * is a day. The application for staff, the preview of a page for people outside
 * and the note that the reader of those people goes by all ask here.
 *
 * It takes the pages of a design as they stand there or in a release, and it
 * knows no field and no record type.
 */
import { compareCodeUnits } from './diagnostics.js';

interface FormField {
  readonly fieldId: string;
  readonly dateOnly?: boolean | undefined;
  readonly presentation?:
    | {
        readonly kind: string;
        readonly options?:
          | readonly { readonly value: string; readonly label: string }[]
          | undefined;
      }
    | undefined;
}
export interface FormSurface {
  readonly lifecycle?: string | undefined;
  readonly documentEditor?:
    | {
        readonly headerFields?: readonly FormField[] | undefined;
        readonly lineFields?: readonly FormField[] | undefined;
      }
    | undefined;
}

/** Every declaration of a text choice, on the record or one of its lines. */
function* choiceLists(surfaces: readonly FormSurface[]) {
  for (const { documentEditor: editor, lifecycle } of surfaces)
    for (const { fieldId, presentation } of [
      ...(editor?.headerFields ?? []),
      ...(editor?.lineFields ?? []),
    ])
      if (presentation?.kind === 'choice')
        yield { fieldId, lifecycle, options: presentation.options ?? [] };
}

/** What another block may offer for this field. All live forms that list
 * choices must agree on both the values and their words. A missing list or
 * a disagreement offers nothing, whichever form comes first. */
export function offeredChoicesOf(
  surfaces: readonly FormSurface[],
  fieldId: string,
): readonly { readonly id: string; readonly label: string }[] {
  let agreed: Map<string, string> | undefined;
  for (const list of choiceLists(surfaces)) {
    if (list.fieldId !== fieldId || list.lifecycle === 'retired') continue;
    const choices = new Map<string, string>();
    const labels = new Set<string>();
    for (const { value, label } of list.options) {
      if (
        !value.trim() ||
        !label.trim() ||
        choices.has(value) ||
        labels.has(label.trim())
      )
        return [];
      labels.add(label.trim());
      choices.set(value, label);
    }
    if (agreed) {
      if (agreed.size !== choices.size) return [];
      for (const [id, label] of choices)
        if (agreed.get(id) !== label) return [];
    }
    agreed = choices;
  }
  return [...(agreed ?? [])]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => compareCodeUnits(a.id, b.id));
}

/** By field, by the value it is kept by, the whole words that stand beside it.
 * Staff read a value that its own words begin with ("CAD · Canadian dollar")
 * short, for it is no code (field-value-format.ts); people outside read the
 * words, on the site and in its preview. */
export function choiceWordsOf(
  surfaces: readonly FormSurface[],
): ReadonlyMap<string, ReadonlyMap<string, string>> {
  const words = new Map<string, Map<string, string>>();
  for (const { fieldId, options } of choiceLists(surfaces)) {
    const known = words.get(fieldId) ?? new Map<string, string>();
    for (const { value, label } of options) known.set(value, label);
    words.set(fieldId, known);
  }
  return words;
}

/** The dates with a time that some form keeps as a day alone. */
export const dayOnlyFieldsOf = (
  surfaces: readonly FormSurface[],
): ReadonlySet<string> =>
  new Set(
    surfaces.flatMap(({ documentEditor }) =>
      (documentEditor?.headerFields ?? []).flatMap(({ fieldId, dateOnly }) =>
        dateOnly ? [fieldId] : [],
      ),
    ),
  );
