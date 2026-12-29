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

/**
 * MOVE-IN-BOOKS-1: the links that say where a booked record sits when it is
 * available: the `location` of an active stock transfer (UNIT-STOCK-1). Its
 * hand-over takes the stock from there, so a change of such a link asks first
 * whether a booking or its stock still rests on the old place.
 */
export function stockPlaceRelations(definition: unknown): ReadonlySet<string> {
  const operations = (definition as SetRelationSource | null)?.operations;
  return new Set(
    (Array.isArray(operations) ? operations : []).flatMap(
      (operation: {
        readonly lifecycle?: unknown;
        readonly documentPosting?: {
          readonly effect?: unknown;
          readonly roles?: { readonly location?: unknown };
        };
      }) => {
        const place = operation?.documentPosting?.roles?.location;
        return operation?.documentPosting?.effect === 'transfer' &&
          operation.lifecycle !== 'retired' &&
          typeof place === 'string'
          ? [place]
          : [];
      },
    ),
  );
}

/**
 * The links of saved records that may change: those the owner said so of
 * (`later`), and the one that says where a booked record that is stock sits.
 * One walk for a whole design, authored or compiled.
 */
export function changeableLinks(definition: unknown): readonly {
  readonly entityId: string;
  readonly relationId: string;
  readonly operationId: string;
  readonly place: boolean;
}[] {
  const { operations } = (definition ?? {}) as {
    readonly operations?: readonly {
      readonly operationId?: unknown;
      readonly lifecycle?: unknown;
      readonly effect?: {
        readonly kind?: unknown;
        readonly later?: unknown;
        readonly relationId?: unknown;
        readonly entity?: { readonly targetId?: unknown };
      };
    }[];
  };
  const sets = (Array.isArray(operations) ? operations : []).filter(
    ({ lifecycle, effect }) =>
      lifecycle !== 'retired' && effect?.kind === 'setRelationEffect',
  );
  if (!sets.length) return [];
  const places = stockPlaceRelations(definition);
  return sets.flatMap(({ operationId, effect }) => {
    const relationId = String(effect!.relationId);
    const later = effect!.later === true;
    return later || places.has(relationId)
      ? [
          {
            entityId: String(effect!.entity?.targetId),
            relationId,
            operationId: String(operationId),
            // A place the owner says may change later is a link like any other.
            place: !later,
          },
        ]
      : [];
  });
}

/** A runtime below it would change the place and not ask about the stock. */
export const SET_STOCK_PLACE_OPERATION_READER = 253;

export function declaresStockPlaceSet(definition: unknown): boolean {
  if (!declaresSetRelation(definition)) return false;
  const places = stockPlaceRelations(definition);
  return (
    definition as {
      readonly operations: readonly {
        readonly effect?: { readonly kind?: unknown; relationId?: unknown };
      }[];
    }
  ).operations.some(
    ({ effect }) =>
      effect?.kind === 'setRelationEffect' &&
      places.has(String(effect.relationId)),
  );
}
