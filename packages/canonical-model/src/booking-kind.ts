const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * KIND-COUNT-1: whether the kinds of `memberEntity` leave every hand-over to a
 * booking by name. Only then may its members be stock: a kind that hands over
 * itself, or keeps the picked one inside its own booking (`assignUnit`), would
 * let a thing go out with no stock moved.
 */
export function kindsNameTheirMembers(
  operations: readonly unknown[],
  memberEntity: unknown,
): boolean {
  const live = operations.flatMap((op) =>
    record(op) && op.lifecycle !== 'retired' && record(op.booking)
      ? [op.booking]
      : [],
  );
  const kinds = new Set(
    live
      .filter(
        (b) =>
          b.bindingVersion === 'booking.class/v1' &&
          b.memberEntity === memberEntity,
      )
      .map((b) => b.resourceEntity),
  );
  return !live.some(
    (b) =>
      kinds.has(b.resourceEntity) &&
      b.kind === 'class' &&
      (b.operation === 'assignUnit' ||
        b.bindingVersion === 'booking.fulfilment/v1'),
  );
}

/**
 * COUNT-BUTTON-1: whether the records of this type are lines of another
 * record. Only a line may ask for more than one of a kind, because the others
 * are picked onto its sister lines. Asked by the refusal, of the stored links,
 * and by `neverAnswered`, of the design's.
 */
export const isLineType = (
  relations: readonly unknown[],
  entity: unknown,
): boolean =>
  relations.some(
    (r) =>
      record(r) &&
      r.ownership === 'parentScopedChild' &&
      (record(r.sourceEntity) ? r.sourceEntity.targetId : r.sourceEntityId) ===
        entity,
  );

/** KIND-COUNT-1: whether a booking by kind belongs to a role that books by
 * name, whose rules it takes over; its slot has the pick. */
export const followsRole = (
  source: unknown,
  booking: { readonly slotId?: unknown; readonly kind?: unknown },
): boolean =>
  booking.kind === 'class' &&
  record(source) &&
  Array.isArray(source.operations) &&
  source.operations.some(
    (op) =>
      record(op) &&
      op.lifecycle !== 'retired' &&
      record(op.booking) &&
      op.booking.operation === 'chooseUnit' &&
      op.booking.slotId === booking.slotId,
  );

/**
 * COUNT-BUTTON-2: the operations of a design that refuse every answer:
 * "change how many" of an asking by kind that follows a role, on a record that
 * is no line (`booking.kindNeedsLines`). They stay in the design, with their
 * Tasks and buttons, and are shown to nobody; every other door meets the
 * refusal.
 */
export const neverAnswered = (design: unknown): readonly string[] => {
  if (!record(design) || !Array.isArray(design.operations)) return [];
  const relations = Array.isArray(design.relations) ? design.relations : [];
  return design.operations.flatMap((op: unknown) =>
    record(op) &&
    op.lifecycle !== 'retired' &&
    record(op.booking) &&
    op.booking.operation === 'changeCount' &&
    followsRole(design, op.booking) &&
    !isLineType(relations, op.booking.ownerEntity)
      ? [String(op.operationId)]
      : [],
  );
};
