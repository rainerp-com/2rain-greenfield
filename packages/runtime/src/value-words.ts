/**
 * The words of a stored value that is a choice, a stage or a yes/no: the one
 * place they come from, for the pages and for the papers alike.
 */
import type { RequestRuntimeView } from './request-runtime-view.js';

type View = Pick<RequestRuntimeView, 'projections'>;

export interface NamedOption {
  readonly optionId: string;
  readonly label: string;
}
interface ShownField {
  readonly fieldId: string;
  readonly kind: string;
  readonly options?: readonly NamedOption[];
}
interface EditorField {
  readonly fieldId: string;
  readonly presentation?: {
    readonly kind: string;
    readonly options?: readonly {
      readonly value: string;
      readonly label: string;
    }[];
  };
}
interface Shown {
  readonly fields: ReadonlyMap<string, ShownField>;
  readonly chosen: ReadonlyMap<string, ReadonlyMap<string, string>>;
}

const shownByPayload = new WeakMap<object, Shown>();
function shownIn(view: View): Shown {
  const payload = view.projections.surface.payload as unknown as {
    readonly surfaces?: readonly {
      readonly fields?: readonly ShownField[];
      readonly documentEditor?: {
        readonly headerFields?: readonly EditorField[];
        readonly lineFields?: readonly EditorField[];
      };
    }[];
  };
  let shown = shownByPayload.get(payload);
  if (!shown) {
    const surfaces = payload.surfaces ?? [];
    shown = {
      fields: new Map(
        surfaces.flatMap(({ fields }) =>
          (fields ?? []).map((field) => [field.fieldId, field] as const),
        ),
      ),
      chosen: new Map(
        surfaces.flatMap(({ documentEditor: editor }) =>
          [
            ...(editor?.headerFields ?? []),
            ...(editor?.lineFields ?? []),
          ].flatMap(({ fieldId, presentation }) =>
            presentation?.kind === 'choice'
              ? [
                  [
                    fieldId,
                    new Map(
                      (presentation.options ?? []).map(
                        ({ value, label }) => [value, label] as const,
                      ),
                    ),
                  ] as const,
                ]
              : [],
          ),
        ),
      ),
    };
    shownByPayload.set(payload, shown);
  }
  return shown;
}

/**
 * SMALL-CURES-1 (G): a text field that some form offers as a choice reads
 * everywhere as the words of that choice, never as the value it is kept by. A
 * value its own words begin with ("CAD · Canadian dollar") is no code: it
 * stays short.
 */
export function choiceWords(
  view: View,
  fieldId: string,
  value: unknown,
): string | undefined {
  const said =
    typeof value === 'string'
      ? shownIn(view).chosen.get(fieldId)?.get(value)
      : undefined;
  return said?.startsWith(`${String(value)} `) ? undefined : said;
}

/**
 * What a page shows for this value, or undefined where the value is no choice,
 * stage or yes/no and is written by its own kind.
 */
export function valueWords(
  view: View,
  fieldId: string,
  value: unknown,
  /** The design's own field, asked for one that no page of the release shows. */
  design?: () =>
    | { readonly kind: string; readonly options?: readonly NamedOption[] }
    | undefined,
): string | undefined {
  if (value === null || value === undefined) return undefined;
  const chosen = choiceWords(view, fieldId, value);
  if (chosen !== undefined) return chosen;
  const field = shownIn(view).fields.get(fieldId) ?? design?.();
  if (field?.kind === 'enumFieldType') {
    const own = field.options?.find(({ optionId }) => optionId === value);
    if (own) return own.label;
    // LINE-ROWS-1: a state this release does not declare (a row moved under a
    // later release, read after a rollback) says so. PAPERS-GAPS-1: and
    // neither a stage nor a choice ever shows the ID it is kept by.
    if (fieldId.includes(':derived_state_field.')) return 'Unknown status';
    const kept = String(value);
    return kept.includes(':') ? 'Unknown choice' : `Unknown choice (${kept})`;
  }
  // A flag reads as a word, such as a counter sale's.
  if (field?.kind === 'booleanFieldType' && typeof value === 'boolean')
    return value ? 'Yes' : 'No';
  return undefined;
}
