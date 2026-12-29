/**
 * BUILT-IN-OUT-1: a database set up with a version that still shipped record
 * types this one does not have. Its tables are never dropped, so the new version
 * is not taken over it, and whoever installs reads that in a sentence.
 */
interface Design {
  readonly entities: readonly {
    readonly entityId: string;
    readonly lifecycle?: string;
  }[];
}

const shippedTypes = ({ entities }: Design) =>
  entities.filter(
    ({ entityId, lifecycle }) =>
      lifecycle !== 'retired' && !entityId.includes(':entity.custom_'),
  );

/** Null: every record type the live version shipped is in the next one. */
export function releaseFromBeforeSentence(
  live: Design,
  next: Design,
): string | null {
  const there = new Set(shippedTypes(next).map(({ entityId }) => entityId));
  const gone = shippedTypes(live).filter(
    ({ entityId }) => !there.has(entityId),
  );
  return gone.length
    ? `This database was set up with an earlier version, and ${gone.length === 1 ? 'one of its record types is' : `${String(gone.length)} of its record types are`} not in this version any more. Nothing in it was changed, and it goes on with the earlier version. To use this version, set the company up again in an empty database; what somebody built in Customize has to be made there again.`
    : null;
}
