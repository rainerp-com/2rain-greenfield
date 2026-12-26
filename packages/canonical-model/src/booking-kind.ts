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
