/**
 * BOOKS-PARTS-1: which things of the parts of engines (`engine-parts.ts`) a
 * design has placed, and what a release is without the others.
 *
 * An act is placed where a button of it stands, a list where a list over its
 * source stands; both are ordinary design. A page of ours and a statement stand
 * in `placedThings`, by the ID of their surface or query. Each is asked for by
 * itself. A design without that key is of before the parts and has everything.
 *
 * What is of a part and not placed is RETIRED in the compiled release, and only
 * there: operations, queries and surfaces. So the one wall is the one that is
 * there already for whatever a release does not have, on every road: the page,
 * its address, the press, the assistant, the menu and the search. The design
 * keeps them, so that Customize can offer them. No right changes.
 */
import { compareCodeUnits } from './diagnostics.js';
import { engineParts } from './engine-parts.js';
import { engineCatalogue, listsTold } from './engine-sources.js';
import type { PopupRevision } from './popup-actions.js';
import { active, rows, target } from './record-fact.js';
import { buttonOffers } from './step-catalog.js';

type Row = Readonly<Record<string, unknown>>;

/** Undefined: a design of before the parts, which has everything. */
export const placedThingsOf = (
  design: unknown,
): readonly string[] | undefined =>
  (design as { readonly placedThings?: readonly string[] } | null)
    ?.placedThings;
export const placedInOrder = (all: Iterable<string>): string[] =>
  [...new Set(all)].sort(compareCodeUnits);

/** The acts that have a button on a page that is there. */
export const placedActs = (design: unknown): ReadonlySet<string> =>
  new Set(
    rows(design, 'surfaces')
      .filter(active)
      .flatMap((surface) =>
        ((surface.popupActions ?? []) as readonly PopupRevision[]).flatMap(
          ({ status, target: of }) =>
            status === 'active' && of.kind === 'engineAction'
              ? [of.action]
              : [],
        ),
      ),
  );

/** The type a list of ours is of, with the types whose records are its lines. */
const typesOfPage = (design: unknown, surfaceId: string): string[] => {
  const surface = rows(design, 'surfaces').find(
    (one) => one.surfaceId === surfaceId,
  );
  const typeId = target(
    rows(design, 'queries').find(
      ({ queryId }) => queryId === target(surface?.dataSource),
    )?.sourceEntity,
  );
  return typeId === undefined
    ? []
    : [
        typeId,
        ...rows(design, 'relations').flatMap((relation) =>
          active(relation) &&
          relation.ownership === 'parentScopedChild' &&
          target(relation.targetEntity) === typeId
            ? [String(target(relation.sourceEntity))]
            : [],
        ),
      ];
};

/** What is of a part, not placed, and that nothing placed rests on. */
export function unplacedThings(design: unknown): ReadonlySet<string> {
  const placed = placedThingsOf(design);
  if (!placed) return new Set();
  const standing = new Set(placed);
  const acts = placedActs(design);
  const parts = engineParts();
  const ofActs = new Set(parts.flatMap((part) => part.acts ?? []));
  const queries = rows(design, 'queries');
  const typeOfQuery = new Map(
    queries.map((one) => [String(one.queryId), target(one.sourceEntity)]),
  );

  const closed = new Set<string>();
  /** What a button, a Task or a list that stands rests on: never closed. */
  const kept = new Set<string>();
  for (const offered of buttonOffers(design).values())
    for (const { entry, offer } of offered)
      for (const id of offer.operationIds)
        if (acts.has(entry.kind)) kept.add(id);
        else if (ofActs.has(entry.kind)) closed.add(id);
  const surfaces = rows(design, 'surfaces').filter(active);
  for (const { composition } of surfaces)
    for (const { steps = [] } of ((composition as Row | undefined)?.actions ??
      []) as readonly { readonly steps?: readonly Row[] }[])
      for (const step of steps) kept.add(String(target(step.operation)));
  // A list or a report names its source by the source's ID, wherever it stands.
  const written = JSON.stringify([surfaces, rows(design, 'reports')]);
  for (const [sourceId, source] of engineCatalogue(design).sources)
    if (written.includes(JSON.stringify(sourceId)))
      for (const { rests } of source.parts)
        for (const id of listsTold(rests)) kept.add(id);

  for (const { statements } of parts)
    for (const id of statements?.(design) ?? [])
      if (!standing.has(id)) closed.add(id);
  for (const { pages } of parts)
    for (const id of pages?.(design) ?? []) {
      if (standing.has(id)) continue;
      closed.add(id);
      const types = new Set(typesOfPage(design, id));
      const acting = rows(design, 'operations').flatMap((operation) =>
        types.has(String(typeOfQuery.get(String(target(operation.readBack)))))
          ? [String(operation.operationId)]
          : [],
      );
      // An act that stands writes this type: its records can still be opened.
      if (acting.some((one) => kept.has(one))) continue;
      for (const one of acting) closed.add(one);
      for (const [queryId, typeId] of typeOfQuery)
        if (types.has(String(typeId))) closed.add(queryId);
      for (const surface of surfaces)
        if (
          types.has(String(typeOfQuery.get(String(target(surface.dataSource)))))
        )
          closed.add(String(surface.surfaceId));
    }
  for (const id of kept) closed.delete(id);
  // What the design itself retired is no question here.
  for (const [key, idOf] of [
    ['operations', 'operationId'],
    ['queries', 'queryId'],
    ['surfaces', 'surfaceId'],
  ] as const)
    for (const one of rows(design, key))
      if (!active(one)) closed.delete(String(one[idOf]));
  return closed;
}

/** With them the record types none of whose queries is left, and what those are
 * made of: nobody tries out a record that nobody can open. */
export function withTheirRecords(
  design: unknown,
  closed: ReadonlySet<string>,
): ReadonlySet<string> {
  const open = new Set<string>();
  const types = new Set<string>();
  for (const query of rows(design, 'queries').filter(active)) {
    const typeId = String(target(query.sourceEntity));
    (closed.has(String(query.queryId)) ? types : open).add(typeId);
  }
  for (const typeId of open) types.delete(typeId);
  const of = (key: string, idOf: string, typeOf: string) =>
    rows(design, key).flatMap((one) =>
      types.has(String(target(one[typeOf]))) ? [String(one[idOf])] : [],
    );
  return new Set([
    ...closed,
    ...types,
    ...of('fields', 'fieldId', 'entity'),
    ...of('relations', 'relationId', 'sourceEntity'),
    ...of('stateMachines', 'machineId', 'entity'),
  ]);
}

/** Whether a page or a statement of a part stands in the design. */
export const thingStands = (design: unknown, id: string): boolean =>
  placedThingsOf(design)?.includes(id) ?? true;
