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
import { mustBeGiven } from './older-may-lack.js';
import { compareCodeUnits } from './diagnostics.js';
import { engineParts, type EnginePart } from './engine-parts.js';
import {
  engineCatalogue,
  listsTold,
  type EngineCatalogue,
} from './engine-sources.js';
import { monthlyBooksOf } from './monthly-books.js';
import { askedSources, type PopupRevision } from './popup-actions.js';
import { active, rows, target } from './record-fact.js';
import { hasSource } from './source-list.js';
import { buttonOffers } from './step-catalog.js';

type Row = Readonly<Record<string, unknown>>;

/** A lower runtime does not know the key and would call the design broken. */
export const PLACED_THINGS_AGENT_READER = 6;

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

/** The company's own page, by its ID, as every change of Customize makes it. */
const OWN_PAGE = /:surface\.custom_/u;
type ListOf = Parameters<typeof hasSource>[0];
/** The pages of ours a part has. A page the company made itself is its own: it
 * comes and goes with the type it shows and is never placed by a part; nor is a
 * list over a source. */
export function partPages(
  design: unknown,
  { pages }: EnginePart,
): readonly string[] {
  const overSource = new Set(
    rows(design, 'surfaces').flatMap((one) =>
      hasSource(one.list as ListOf) ? [String(one.surfaceId)] : [],
    ),
  );
  return (pages?.(design) ?? []).filter(
    (id) => !OWN_PAGE.test(id) && !overSource.has(id),
  );
}

/** What works with the records of a type by itself, or shows them, wherever it
 * stands: a type one of these names can still be opened. */
const WORKS_WITH = ['reports', 'workflows'] as const;
/** The record types something of the monthly books stands beside: their list is
 * its way in, so that list stands as long as it does. */
const besideMonthly = (design: unknown): ReadonlySet<string> =>
  new Set(monthlyBooksOf(design).map(({ entityId }) => entityId));

interface PageTypes {
  readonly queriesOf: ReadonlyMap<string, string>;
  /** The type a list of ours is of, with the types whose records are its lines. */
  readonly of: (surfaceId: string) => readonly string[];
}
const pageTypes = (design: unknown): PageTypes => {
  const queriesOf = new Map(
    rows(design, 'queries').map((one) => [
      String(one.queryId),
      target(one.sourceEntity),
    ]),
  );
  const pages = new Map(
    rows(design, 'surfaces').map((one) => [
      String(one.surfaceId),
      queriesOf.get(String(target(one.dataSource))),
    ]),
  );
  return {
    queriesOf,
    of: (surfaceId) => {
      const typeId = pages.get(surfaceId);
      return !typeId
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
    },
  };
};
/** What else of a design rests on a page that is taken off: what keeps its
 * records there, by its name, and the company's own pages that go with it. */
export function restsOnPage(
  design: unknown,
  surfaceId: string,
): {
  readonly monthly: boolean;
  readonly works: readonly string[];
  readonly ownPages: readonly string[];
} {
  const types = pageTypes(design);
  const of = types.of(surfaceId);
  const ids = [
    ...of,
    ...rows(design, 'operations').flatMap((one) =>
      of.includes(String(types.queriesOf.get(target(one.readBack))))
        ? [String(one.operationId)]
        : [],
    ),
    ...[...types.queriesOf].flatMap(([queryId, typeId]) =>
      of.includes(typeId) ? [queryId] : [],
    ),
  ];
  return {
    monthly: besideMonthly(design).has(of[0] ?? ''),
    works: WORKS_WITH.flatMap((key) =>
      rows(design, key).flatMap((one) =>
        active(one) && ids.some(written(one)) ? [String(one.label)] : [],
      ),
    ),
    ownPages: rows(design, 'surfaces').flatMap((one) =>
      active(one) &&
      OWN_PAGE.test(String(one.surfaceId)) &&
      !hasSource(one.list as ListOf) &&
      of.includes(String(types.queriesOf.get(target(one.dataSource))))
        ? [String(one.label)]
        : [],
    ),
  };
}
const written = (all: unknown) => {
  const text = JSON.stringify(all);
  return (id: string) => text.includes(JSON.stringify(id));
};

/**
 * What is of a part, not placed, and that nothing which stands rests on.
 *
 * What stands comes first: a button, a Task, a list over a source, a page, a
 * statement, and what works with the records of a type by itself. All they need
 * is kept. Then a page that is not placed closes its type, and an act that is not
 * placed closes the operation that is the engine's own (a registered capability)
 * and that no page beside the parts uses: never the ordinary edit of a type.
 */
export function unplacedThings(
  design: unknown,
  /** What the engines declare for this design, by who has asked them already. */
  known?: Pick<EngineCatalogue, 'sources'>,
): ReadonlySet<string> {
  const placed = placedThingsOf(design);
  if (!placed) return new Set();
  const types = pageTypes(design);
  const beside = besideMonthly(design);
  const parts = engineParts();
  const pages = parts.flatMap((part) => partPages(design, part));
  const standing = new Set([
    ...placed,
    ...pages.filter((id) => beside.has(types.of(id)[0] ?? '')),
  ]);
  const acts = placedActs(design);
  const ofActs = new Set(parts.flatMap((part) => part.acts ?? []));
  const statements = parts.flatMap((part) => part.statements?.(design) ?? []);
  const operations = rows(design, 'operations');
  const typeOfAct = (operation: Row) =>
    String(types.queriesOf.get(String(target(operation.readBack))));
  /** Pages, reads and acts of these types. */
  const allOf = (of: ReadonlySet<string>) => ({
    acts: operations.flatMap((one) =>
      of.has(typeOfAct(one)) ? [String(one.operationId)] : [],
    ),
    reads: [...types.queriesOf].flatMap(([queryId, typeId]) =>
      of.has(String(typeId)) ? [queryId] : [],
    ),
    // A page over a source reads that source: its query only says in which
    // company it is, and is of whatever type the source rests on first.
    pages: rows(design, 'surfaces').flatMap((one) =>
      active(one) &&
      !hasSource(one.list as ListOf) &&
      of.has(String(types.queriesOf.get(String(target(one.dataSource)))))
        ? [String(one.surfaceId)]
        : [],
    ),
  });
  const closing = pages.filter((id) => !standing.has(id));
  const gone = new Set(
    allOf(new Set(closing.flatMap((id) => types.of(id)))).pages,
  );
  /** The pages beside those, each with the buttons that stand on it. */
  const others = rows(design, 'surfaces').flatMap((one) =>
    active(one) && !gone.has(String(one.surfaceId))
      ? [
          {
            ...one,
            popupActions: (
              (one.popupActions ?? []) as readonly PopupRevision[]
            ).filter(({ status }) => status === 'active'),
          } as Row & { readonly popupActions: readonly PopupRevision[] },
        ]
      : [],
  );

  const kept = new Set<string>(statements.filter((id) => standing.has(id)));
  const offers = [...buttonOffers(design).values()].flat();
  for (const { entry, offer } of offers)
    if (acts.has(entry.kind)) for (const id of offer.operationIds) kept.add(id);
  for (const { popupActions, composition, list, dataSource } of others) {
    for (const { target: of } of popupActions)
      if ('operationId' in of) kept.add(of.operationId);
    for (const { steps = [] } of ((composition as Row | undefined)?.actions ??
      []) as readonly { readonly steps?: readonly Row[] }[])
      for (const step of steps) kept.add(String(target(step.operation)));
    if (hasSource(list as ListOf)) kept.add(String(target(dataSource)));
  }
  // A list or a report names its source by the source's ID, wherever it stands.
  const named = written([others, rows(design, 'reports').filter(active)]);
  // BOOKS-EASE-1: a question of a button that stands is picked from a source.
  const asked = new Set(askedSources(others));
  for (const [sourceId, source] of (known ?? engineCatalogue(design)).sources)
    if (named(sourceId) || asked.has(sourceId))
      for (const { rests } of source.parts)
        for (const id of [...listsTold(rests), ...(rests.operationIds ?? [])])
          kept.add(id);
  for (const id of pages)
    if (standing.has(id)) {
      const its = allOf(new Set(types.of(id)));
      for (const one of [...its.acts, ...its.reads, ...its.pages])
        kept.add(one);
    }

  // A page that takes a file's rows does its step with each: what the step does
  // stays with it, unless the type it is of goes with its own page.
  const closingTypes = new Set(closing.flatMap((id) => types.of(id)));
  for (const { entityId, step } of rows(design, 'fileImports') as readonly {
    readonly entityId?: string;
    readonly step?: { readonly operationId: string };
  }[])
    if (step && !closingTypes.has(String(entityId))) kept.add(step.operationId);

  const closed = new Set(statements.filter((id) => !standing.has(id)));
  const working = written(
    WORKS_WITH.map((key) => rows(design, key).filter(active)),
  );
  for (const id of closing) {
    closed.add(id);
    const of = types.of(id);
    const its = allOf(new Set(of));
    // Something that stands works with this type: its records can be opened.
    if (
      its.acts.some((one) => kept.has(one)) ||
      [...of, ...its.acts, ...its.reads].some(working)
    )
      continue;
    for (const one of [...its.acts, ...its.reads, ...its.pages])
      closed.add(one);
  }
  const used = written(others);
  const own = new Set(
    operations.flatMap(({ operationId, effect }) =>
      (effect as Row | undefined)?.kind === 'registeredCapabilityEffect'
        ? [String(operationId)]
        : [],
    ),
  );
  for (const { entry, offer } of offers)
    if (ofActs.has(entry.kind) && !acts.has(entry.kind))
      for (const id of offer.operationIds)
        if (own.has(id) && !used(id)) closed.add(id);
  for (const id of kept) closed.delete(id);
  // What the design itself retired is no question here.
  for (const [key, idOf] of DECLARED)
    for (const one of rows(design, key))
      if (!active(one)) closed.delete(String(one[idOf]));
  return closed;
}
const DECLARED = [
  ['operations', 'operationId'],
  ['queries', 'queryId'],
  ['surfaces', 'surfaceId'],
] as const;

/**
 * The same for a release that is stored, told by the release itself: what its
 * design has active and it has retired. Never by the parts of today: a part that
 * was registered later takes nothing from a company, and stops none.
 */
export function unplacedIn(
  design: unknown,
  /** Its catalogues of operations, reads and pages, or some of them. */
  catalogues: readonly unknown[],
): ReadonlySet<string> {
  if (!placedThingsOf(design)) return new Set();
  return new Set(
    DECLARED.flatMap(([key, idOf]) => {
      const declared = new Set(
        rows(design, key)
          .filter(active)
          .map((one) => String(one[idOf])),
      );
      return catalogues.flatMap((catalogue) =>
        rows(catalogue, key).flatMap((one) =>
          one.lifecycle === 'retired' && declared.has(String(one[idOf]))
            ? [String(one[idOf])]
            : [],
        ),
      );
    }),
  );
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
  return new Set([...closed, ...ofTypes(design, types)]);
}

/** These types with their fields, links and stages. */
function ofTypes(design: unknown, types: ReadonlySet<string>): string[] {
  const of = (key: string, idOf: string, typeOf: string) =>
    rows(design, key).flatMap((one) =>
      types.has(String(target(one[typeOf]))) ? [String(one[idOf])] : [],
    );
  return [
    ...types,
    ...of('fields', 'fieldId', 'entity'),
    ...of('relations', 'relationId', 'sourceEntity'),
    ...of('stateMachines', 'machineId', 'entity'),
  ];
}

/** What a release does not try out on itself: the above, and what is of a type
 * that can still be read while nothing can make a record of it, with the types
 * whose records need one of those. A list over a source keeps such a read (the
 * list of what the assistant did names the books' drafts), and trying it out
 * would refuse the whole release. */
export function untriedOf(
  design: unknown,
  closed: ReadonlySet<string>,
): ReadonlySet<string> {
  const makes = new Map<string, boolean>();
  for (const { operationId, effect } of rows(design, 'operations').filter(
    active,
  )) {
    const made = effect as Row | undefined;
    if (made?.kind !== 'createRecordEffect') continue;
    const typeId = String(target(made.entity));
    makes.set(
      typeId,
      makes.get(typeId) === true || !closed.has(String(operationId)),
    );
  }
  const none = new Set(
    [...makes].flatMap(([typeId, can]) => (can ? [] : [typeId])),
  );
  const needs = rows(design, 'relations').filter(
    (one) => active(one) && mustBeGiven(one),
  );
  for (let size = -1; size !== none.size;) {
    size = none.size;
    for (const one of needs)
      if (none.has(String(target(one.targetEntity))))
        none.add(String(target(one.sourceEntity)));
  }
  return new Set([
    ...withTheirRecords(design, closed),
    ...ofTypes(design, none),
  ]);
}

/** The design as whoever explains it to people reads it: what is not there is
 * retired in it, with the records nobody can open. */
export function withoutClosed<T extends object>(
  design: T,
  closed: ReadonlySet<string>,
): T {
  if (!closed.size) return design;
  const gone = withTheirRecords(design, closed);
  return {
    ...design,
    ...Object.fromEntries(
      ([...DECLARED, ['entities', 'entityId']] as const).map(([key, idOf]) => [
        key,
        rows(design, key).map((one) =>
          gone.has(String(one[idOf])) ? { ...one, lifecycle: 'retired' } : one,
        ),
      ]),
    ),
  };
}

/** The design without the pages of parts that are not placed; the acts stay, for
 * what is said of one holds again once its button is back. */
export function withoutUnplacedPages<T extends object>(
  design: T,
  closed = unplacedThings(design),
): T {
  return closed.size
    ? {
        ...design,
        surfaces: rows(design, 'surfaces').map((one) =>
          closed.has(String(one.surfaceId))
            ? { ...one, lifecycle: 'retired' }
            : one,
        ),
      }
    : design;
}

/** The rights that open nothing now, because all they are for is not placed. */
export function idleRights(design: unknown): ReadonlySet<string> {
  const closed = unplacedThings(design);
  if (!closed.size) return closed;
  const [idle, used] = [new Set<string>(), new Set<string>()];
  for (const [key, idOf] of DECLARED)
    for (const one of rows(design, key))
      if (active(one) && one.permission)
        (closed.has(String(one[idOf])) ? idle : used).add(
          target(one.permission),
        );
  for (const id of used) idle.delete(id);
  return idle;
}

/** Whether a page or a statement of a part stands in the design. */
export const thingStands = (design: unknown, id: string): boolean =>
  placedThingsOf(design)?.includes(id) ?? true;
