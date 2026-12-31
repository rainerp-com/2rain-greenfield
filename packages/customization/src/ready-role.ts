/**
 * LOOK-ONLY-1: a role that is ready to be given, as data: a name, which engines'
 * lists it reads, and the boxes it ticks. This module turns it into the ticks of
 * the form “Staff role” for the design at hand, and nothing else: a person reads
 * the form, changes it, saves it and has it approved as any role. It names no
 * record type: what posts to the books in this company, one made this morning
 * too, is read from the design.
 */
import {
  ROLE_CHOICES,
  hasSharedName,
  type RoleChoice,
} from '@north-star/canonical-model';
import { postingTypes } from '../../canonical-model/src/books-sources.js';
import { explicitOnlyPermissions } from '../../canonical-model/src/capability-engine-grants.js';
import { compareCodeUnits } from '../../canonical-model/src/diagnostics.js';
import {
  engineCatalogue,
  listsTold,
  type EngineRests,
} from '../../canonical-model/src/engine-sources.js';
import { idleRoleRights } from './idle-role-rights.js';

export interface ReadyRole {
  readonly id: string;
  readonly label: string;
  /** One plain sentence for whoever chooses it. */
  readonly about: string;
  /** The engines whose lists it reads, by their name in the catalogue. */
  readonly readsListsOf: readonly string[];
  /** Lists of those engines that it does not read, by their own ID. */
  readonly butNot?: readonly string[];
  /** The engines whose own papers it makes, changes and posts, by the name of
   * what posts them; none: it presses nothing. */
  readonly writesFor?: readonly string[];
  readonly choices: readonly RoleChoice[];
}
/** The same, as the form is filled in for one design. */
export interface FilledReadyRole {
  readonly id: string;
  readonly label: string;
  readonly about: string;
  readonly permissionIds: readonly string[];
  /** Of these, what is no part of the books itself: reached by a link of a
   * paper, or because a list rests on it. Said apart, so that nobody gives a
   * list of people away without having read its name. */
  readonly reached: readonly string[];
  readonly sharedNames: boolean;
  readonly ticks: readonly RoleChoice[];
  /** Boxes that are not open here. */
  readonly leftOut: readonly RoleChoice[];
}

type Row = Readonly<Record<string, unknown>>;
const rows = (definition: unknown, key: string): readonly Row[] => {
  const list = (definition as Row | null | undefined)?.[key];
  return Array.isArray(list)
    ? (list as Row[]).filter((row) => row.lifecycle !== 'retired')
    : [];
};
const target = (value: unknown) =>
  String((value as { targetId?: unknown } | null | undefined)?.targetId ?? '');
/** The engine whose act this is; '' for a plain one on a record. */
const engineOf = (operation: Row) =>
  target((operation.effect as Row | undefined)?.capability);

export function fillReadyRole(
  definition: Parameters<typeof explicitOnlyPermissions>[0],
  ready: ReadyRole,
  /** What the author may give, and which boxes are open. */
  may: {
    readonly held: ReadonlySet<string>;
    readonly ticks: ReadonlySet<RoleChoice>;
  },
): FilledReadyRole | null {
  const queries = rows(definition, 'queries');
  const relations = rows(definition, 'relations');
  const typeOfList = new Map(
    queries.map((query) => [String(query.queryId), target(query.sourceEntity)]),
  );
  // What posts, and what puts a payment or a credit on a paper.
  const books = new Set([
    ...postingTypes(definition).map(({ id }) => id),
    ...rows(definition, 'openItemApplications').map((one) =>
      String(one.entityId),
    ),
  ]);
  // The lines of a paper are the paper.
  for (let before = -1; before !== books.size;) {
    before = books.size;
    for (const link of relations)
      if (
        link.ownership === 'parentScopedChild' &&
        books.has(target(link.targetEntity))
      )
        books.add(target(link.sourceEntity));
  }
  const sources = [...engineCatalogue(definition).sources.values()].filter(
    ({ provider, sourceId }) =>
      ready.readsListsOf.includes(provider) &&
      !ready.butNot?.includes(sourceId),
  );
  if (!sources.length) return null;
  const rests: readonly EngineRests[] = sources.flatMap((source) => [
    ...source.parts.map((part) => part.rests),
    ...source.columns.flatMap((column) => (column.rests ? [column.rests] : [])),
  ]);
  const reached = new Set([
    ...rests.flatMap((one) =>
      listsTold(one).map((id) => typeOfList.get(id) ?? ''),
    ),
    // Where a row leads, and what a paper names.
    ...sources.flatMap(({ columns }) =>
      columns.flatMap(({ value }) =>
        value.kind === 'record' ? value.typeIds : [],
      ),
    ),
    ...relations.flatMap((link) =>
      books.has(target(link.sourceEntity)) ? [target(link.targetEntity)] : [],
    ),
  ]);
  // What it may press: the acts on the papers of the engines it writes for, and
  // on their lines. Not an act of another engine that stands on such a paper,
  // and no right that something else asks as well.
  const own = new Set(
    rows(definition, 'operations').flatMap((one) =>
      ready.writesFor?.includes(engineOf(one))
        ? [typeOfList.get(target(one.readBack)) ?? '']
        : [],
    ),
  );
  for (const link of relations)
    if (
      link.ownership === 'parentScopedChild' &&
      own.has(target(link.targetEntity))
    )
      own.add(target(link.sourceEntity));
  const writes = new Set<string>();
  const others = new Set<string>();
  for (const one of rows(definition, 'operations'))
    (own.has(typeOfList.get(target(one.readBack)) ?? '') &&
    (engineOf(one) === '' || ready.writesFor?.includes(engineOf(one)))
      ? writes
      : others
    ).add(target(one.permission));
  // Never a right to read that an act asks, whatever it is called, nor one that
  // is given by its name only.
  const acts = new Set(
    rows(definition, 'operations').map((one) => target(one.permission)),
  );
  const byName = explicitOnlyPermissions(definition);
  const readings = rows(definition, 'permissions').flatMap((permission) => {
    const id = String(permission.permissionId);
    const type = target(permission.resource);
    return permission.action === 'read' &&
      may.held.has(id) &&
      !acts.has(id) &&
      !byName.has(id) &&
      (books.has(type) || reached.has(type))
      ? [{ id, type }]
      : [];
  });
  const pressed = rows(definition, 'permissions').flatMap((permission) => {
    const id = String(permission.permissionId);
    return permission.action !== 'read' &&
      may.held.has(id) &&
      writes.has(id) &&
      !others.has(id) &&
      !byName.has(id)
      ? [{ id, type: target(permission.resource) }]
      : [];
  });
  const ticks = ROLE_CHOICES.filter(
    (choice) => ready.choices.includes(choice) && may.ticks.has(choice),
  );
  const sharedNames = readings.some(({ type }) => hasSharedName(type));
  // What a box opens whole needs no right beside it: it would do nothing.
  const idle = new Set(
    idleRoleRights(definition, {
      permissionIds: readings.map(({ id }) => id),
      sharedNames,
      choices: ticks,
    }),
  );
  const chosen = [...readings.filter(({ id }) => !idle.has(id)), ...pressed];
  if (!chosen.length) return null;
  const company = new Set(
    sources.flatMap(({ narrowedBy = [], columns }) =>
      columns.flatMap(({ columnId, value }) =>
        narrowedBy.includes(columnId) && value.kind === 'record'
          ? value.typeIds
          : [],
      ),
    ),
  );
  const sorted = (ids: readonly string[]) =>
    [...new Set(ids)].sort(compareCodeUnits);
  return {
    id: ready.id,
    label: ready.label,
    about: ready.about,
    permissionIds: sorted(chosen.map(({ id }) => id)),
    reached: sorted(
      chosen
        .filter(({ type }) => !books.has(type) && !company.has(type))
        .map(({ id }) => id),
    ),
    sharedNames,
    ticks,
    leftOut: ready.choices.filter((choice) => !ticks.includes(choice)),
  };
}
