/**
 * LINK-SET-LATER slice 1 (`docs/design-notes/LINK-SET-LATER.md`, ADR-0052 §4
 * amended 2026-12-06): an operation whose effect is `setRelationEffect` sets,
 * changes or clears ONE optional link on a record that already exists. Its
 * input is exactly `recordId`, `expectedRevision` and `target` (a record id,
 * or null to clear); it is always compiled `humanRequired`.
 *
 * Reader rung 106 (operation family; next above the base's top, renumbered at
 * merge). A runtime that cannot read the effect would refuse the whole
 * catalog as malformed; a release declaring one is refused below the rung
 * with "this release needs a newer version" instead.
 */
export const SET_RELATION_OPERATION_READER = 106;

/** The closed argument keys of a set operation, in catalog order. */
export const SET_RELATION_ARGUMENT_KEYS = Object.freeze([
  'expectedRevision',
  'recordId',
  'target',
] as const);

interface SetRelationSource {
  readonly operations?: readonly {
    readonly effect?: { readonly kind?: unknown };
  }[];
}

/** Presence is decided from the declaration, never from a floor. */
export function declaresSetRelation(definition: unknown): boolean {
  const operations = (definition as SetRelationSource | null)?.operations;
  return (
    Array.isArray(operations) &&
    operations.some(
      (operation: { readonly effect?: { readonly kind?: unknown } }) =>
        operation?.effect?.kind === 'setRelationEffect',
    )
  );
}
