/** The one link that names the record money is held for: the hold type's own
 * "Held for". Any other link the owner adds to the type says nothing here. */
export const heldForRelationId = (holdEntityId: string) =>
  holdEntityId.replace(':entity.', ':relation.') + '_held_for';
