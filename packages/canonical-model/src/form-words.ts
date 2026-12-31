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
  readonly documentEditor?:
    | {
        readonly headerFields?: readonly FormField[] | undefined;
        readonly lineFields?: readonly FormField[] | undefined;
      }
    | undefined;
}

/** By field, by the value it is kept by, the whole words that stand beside it.
 * Staff read a value that its own words begin with ("CAD · Canadian dollar")
 * short, for it is no code (field-value-format.ts); people outside read the
 * words, on the site and in its preview. */
export function choiceWordsOf(
  surfaces: readonly FormSurface[],
): ReadonlyMap<string, ReadonlyMap<string, string>> {
  const words = new Map<string, Map<string, string>>();
  for (const { documentEditor: editor } of surfaces)
    for (const { fieldId, presentation } of [
      ...(editor?.headerFields ?? []),
      ...(editor?.lineFields ?? []),
    ]) {
      if (presentation?.kind !== 'choice') continue;
      const known = words.get(fieldId) ?? new Map<string, string>();
      for (const { value, label } of presentation.options ?? [])
        known.set(value, label);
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
