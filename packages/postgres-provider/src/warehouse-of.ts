/**
 * INV-BINS-1 (INV-VALUATION B7): the warehouse a location belongs to. A bin
 * is a location inside a warehouse (ADR-0069: a location attribute, never a
 * stock dimension), so stock at a bin is stock in its warehouse.
 *
 * The warehouse of a location is the nearest location of the warehouse type
 * on its chain of containing locations, itself first. A chain with no
 * warehouse on it -- a store, a yard, a location standing alone -- belongs to
 * its outermost location, so every location belongs to exactly one, and a
 * location with nothing inside it and nothing around it is its own: the
 * warehouses that have no bins read exactly as before.
 *
 * Pure and exact: it reads only the containment and types it is given and
 * never guesses. A containing location it cannot see (not readable, not
 * given) ends the chain where it is. Containment cannot loop (a location
 * names only one that already exists, and never changes it), but a loop in
 * what it is given is refused rather than followed. P12's reads (in this
 * provider, beside the stock-by-bin read model) reuse it.
 */
export interface LocationContainment {
  /** The location's own record id. */
  readonly recordId: string;
  /** The record id of the location that contains it, or null. */
  readonly parentId: string | null;
  /** Its stored location type option id. */
  readonly typeId: string;
}

export class LocationContainmentLoopError extends Error {
  constructor(readonly recordId: string) {
    super(`Location containment loops at ${recordId}`);
    this.name = 'LocationContainmentLoopError';
  }
}

/** The option id of the warehouse location type in a namespace. */
export function warehouseTypeId(namespace: string): string {
  return `${namespace}:option.warehouse`;
}

/**
 * Index locations by record id (case-insensitive, as record ids are compared
 * everywhere else), for repeated warehouse-of reads over one snapshot.
 */
export function containmentIndex(
  locations: Iterable<LocationContainment>,
): ReadonlyMap<string, LocationContainment> {
  const index = new Map<string, LocationContainment>();
  for (const location of locations)
    index.set(location.recordId.toLowerCase(), location);
  return index;
}

/**
 * The record id of the warehouse `locationId` belongs to, or null when the
 * location itself is not in `index` (unknown or unreadable: no answer, never
 * a guess).
 */
export function warehouseOf(
  locationId: string,
  index: ReadonlyMap<string, LocationContainment>,
  warehouseType: string,
): string | null {
  const start = index.get(locationId.toLowerCase());
  if (!start) return null;
  let current: LocationContainment = start;
  const seen = new Set<string>();
  for (;;) {
    const key = current.recordId.toLowerCase();
    if (seen.has(key)) throw new LocationContainmentLoopError(current.recordId);
    seen.add(key);
    if (current.typeId === warehouseType) return current.recordId;
    const parent: LocationContainment | undefined =
      current.parentId === null
        ? undefined
        : index.get(current.parentId.toLowerCase());
    if (!parent) break;
    current = parent;
  }
  // No warehouse on the chain: its outermost visible location.
  return current.recordId;
}
