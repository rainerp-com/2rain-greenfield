/**
 * CHANGE-1: whether somebody gets a right by what ends, or loses the yes that
 * was asked for. It compares two designs and knows no kind of change: what is
 * named by a change that ends is what goes, and never what comes back.
 * Without an author check the compiler still refuses such an ending.
 */
import type { VersionedNormalizedApplicationPackage } from '@north-star/canonical-model';

import { explicitOnlyPermissions } from '../../canonical-model/src/capability-engine-grants.js';
import {
  roleChoiceGrants,
  type RoleChoice,
} from '../../canonical-model/src/role-choices.js';
import type { Json } from './apply/shared.js';
import { missingReadBack } from './apply/staff-role.js';
import { approvalsChanged } from './design-loss.js';

type Design = VersionedNormalizedApplicationPackage;

const list = (design: Json, table: string) => (design[table] ?? []) as Json[];
const same = (left: unknown, right: unknown) =>
  JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
const target = (reference: unknown) =>
  String((reference as Json | undefined)?.targetId);
const active = (row: Json) => row.lifecycle !== 'retired';

/** What somebody outside the company sees, opens or sends. */
const OUTSIDE = [
  ['customerLinks', 'definitionId'],
  ['outsideViews', 'viewId'],
  ['outsidePages', 'pageId'],
  ['outsideForms', 'formId'],
  ['documentEmails', 'entityId'],
  ['documentCategories', 'categoryId'],
] as const;

/** In words what somebody may do again, or null. */
export function opensRights(live: Design, next: Design): string | null {
  const rights = restoredRights(live, next);
  return rights
    ? `${rights.sentence} To give a right back by ending or changing something is not open yet.`
    : null;
}

export interface LiveGrant {
  readonly permission: string;
  readonly resource: string;
  readonly shared?: true;
  /** Editing a field for every company needs a workspace-wide grant. */
  readonly global?: true;
}

export interface RestoredRights {
  readonly sentence: string;
  readonly grants: readonly LiveGrant[];
  readonly owner: boolean;
  /** A right that cannot be checked, including a role without its read-back. */
  readonly problem: string | null;
}

type Role = {
  readonly applicationPermissions: 'all' | readonly string[];
  readonly choices?: readonly RoleChoice[];
};

/** Each right that comes back is checked against the actual resulting design.
 * The permission of a former action or a role that ends is never a substitute. */
export function restoredRights(
  live: Design,
  next: Design,
): RestoredRights | null {
  const [then, now] = [live, next] as unknown as readonly [Json, Json];
  const grants = new Map<string, LiveGrant>();
  let owner = false;
  let problem: string | null = null;
  const resources = new Map(
    list(now, 'permissions')
      .filter(active)
      .map(
        (one) =>
          [
            one.permissionId,
            (one.resource as Json | undefined)?.targetId,
          ] as const,
      ),
  );
  const requireGrant = (
    id: unknown,
    resource: unknown = resources.get(id),
    shared = false,
    global = false,
  ) => {
    if (
      typeof id !== 'string' ||
      !id ||
      id === 'undefined' ||
      typeof resource !== 'string' ||
      !resource
    ) {
      problem = 'A permission or its record type could not be identified.';
      return;
    }
    const grant: LiveGrant = {
      permission: id,
      resource,
      ...(shared && { shared: true as const }),
      ...(global && { global: true as const }),
    };
    grants.set(JSON.stringify(grant), grant);
  };
  // Staff roles marked "all" exclude both the engine's named rights and
  // the permission to overbook. Naming one explicitly can thus widen "all".
  const allExcept = (design: Design) => {
    const named = new Set(explicitOnlyPermissions(design));
    for (const op of list(design as unknown as Json, 'operations'))
      if ((op.booking as Json | undefined)?.overbook === true)
        named.add(target(op.permission));
    return named;
  };
  const priorExceptions = allExcept(live);
  const priorOrdinary = new Set(
    list(then, 'permissions')
      .filter(active)
      .filter(
        (one) =>
          resources.get(one.permissionId) ===
          (one.resource as Json | undefined)?.targetId,
      )
      .map((one) => one.permissionId)
      .filter((id) => !priorExceptions.has(String(id))),
  );
  const nextExceptions = allExcept(next);
  const read = (entity: unknown) => {
    owner = true;
    const reads = list(now, 'permissions').filter(
      (one) =>
        active(one) && one.action === 'read' && target(one.resource) === entity,
    );
    if (!reads.length)
      problem =
        'The permission to read the records that would become visible could not be identified.';
    for (const one of reads) requireGrant(one.permissionId);
  };
  const action = (operationId: unknown) => {
    const act = list(now, 'operations').find(
      (one) => one.operationId === operationId && active(one),
    );
    requireGrant(target(act?.permission));
  };
  const roleName = (key: unknown) => {
    const role = [now, then]
      .flatMap((design) => list(design, 'staffRoles'))
      .find(({ roleKey }) => roleKey === key);
    return `“${String(role?.label ?? key)}”`;
  };
  const said: string[] = [];

  for (const role of list(now, 'staffRoles')) {
    const was = list(then, 'staffRoles').find(
      ({ roleKey }) => roleKey === role.roleKey,
    );
    const [had, has] = [
      was?.applicationPermissions,
      role.applicationPermissions,
    ];
    const ticks = roleChoiceGrants(now, role as unknown as Role);
    const previous = new Set(
      was
        ? roleChoiceGrants(then, was as unknown as Role).map((pair) =>
            JSON.stringify(pair),
          )
        : [],
    );
    const more =
      !was ||
      (has === 'all'
        ? had !== 'all'
        : (has as string[]).some((id) =>
            had === 'all'
              ? !priorOrdinary.has(id)
              : !(had as string[]).includes(id),
          )) ||
      (role.manageStaff === true && was.manageStaff !== true) ||
      (role.sharedNames === true && was.sharedNames !== true) ||
      !same(was.choices, role.choices) ||
      ticks.some((pair) => !previous.has(JSON.stringify(pair)));
    if (more) {
      if (
        has === 'all' ||
        role.manageStaff === true ||
        (role.sharedNames === true && was?.sharedNames !== true) ||
        (role.choices as string[] | undefined)?.includes('app')
      )
        owner = true;
      if (has === 'all') {
        for (const grant of list(now, 'permissions').filter(active))
          if (!nextExceptions.has(String(grant.permissionId)))
            requireGrant(
              grant.permissionId,
              undefined,
              role.sharedNames === true,
            );
      } else {
        const selected = has as string[];
        if (missingReadBack(now, selected))
          problem =
            'A role that comes back can change a record without reading it. Give the role the read permission first.';
        for (const id of selected)
          requireGrant(id, undefined, role.sharedNames === true);
      }
      for (const [id, resource] of ticks) requireGrant(id, resource ?? null);
      said.push(`the role ${roleName(role.roleKey)} may do more`);
    }
  }
  const narrowed = (design: Json) =>
    list(design, 'operationRoleNarrowings').map(
      (one) => [JSON.stringify(one), one] as const,
    );
  const still = new Set(narrowed(now).map(([key]) => key));
  for (const [key, one] of narrowed(then))
    if (!still.has(key) && standsStill(now, one.operationId)) {
      action(one.operationId);
      said.push(`the role ${roleName(one.roleKey)} may use an action again`);
    }
  for (const one of list(then, 'roleReads')) {
    const is = list(now, 'roleReads').find(
      (other) =>
        other.roleKey === one.roleKey && other.entityId === one.entityId,
    );
    const hidden = new Set((is?.hiddenFieldIds ?? []) as string[]);
    if (
      ((one.hiddenFieldIds ?? []) as string[]).some((id) => !hidden.has(id)) ||
      (one.ownRelationId !== undefined &&
        is?.ownRelationId !== one.ownRelationId) ||
      (one.ownTreeId !== undefined && is?.ownTreeId !== one.ownTreeId)
    ) {
      read(one.entityId);
      said.push(`the role ${roleName(one.roleKey)} sees more`);
    }
  }
  for (const one of list(now, 'roleReads')) {
    const was = list(then, 'roleReads').find(
      (other) =>
        other.roleKey === one.roleKey && other.entityId === one.entityId,
    );
    const shown = new Set((was?.shownFieldIds ?? []) as string[]);
    if (((one.shownFieldIds ?? []) as string[]).some((id) => !shown.has(id))) {
      read(one.entityId);
      said.push(`the role ${roleName(one.roleKey)} sees more`);
    }
  }

  // What is there again while its record type was there all along. A move between
  // stages is how a record goes on: it comes and goes with its stages.
  const types = new Set(
    list(then, 'entities')
      .filter(active)
      .map(({ entityId }) => entityId),
  );
  // The rights of a move: to make it, and to say yes to it.
  const moves = JSON.stringify(list(now, 'stateMachines').filter(active));
  const permissions = new Map(
    list(then, 'permissions').map((one) => [one.permissionId, one]),
  );
  for (const one of list(now, 'permissions').filter(active)) {
    const was = permissions.get(one.permissionId);
    if (was && active(was) && target(was.resource) !== target(one.resource)) {
      requireGrant(one.permissionId);
      said.push('a permission applies to a different record type');
    } else if (
      was &&
      active(was) &&
      priorExceptions.has(String(one.permissionId)) &&
      !nextExceptions.has(String(one.permissionId)) &&
      was.byNameOnly !== true
    ) {
      requireGrant(one.permissionId);
      said.push('a permission can be given as part of all permissions again');
    } else if (was?.byNameOnly === true && one.byNameOnly !== true) {
      requireGrant(one.permissionId);
      said.push(`everybody has “${String(one.label ?? one.permissionId)}”`);
    }
    // A role that names it had nothing of it while it was away.
    else if (
      (!was || !active(was)) &&
      ((types.has(target(one.resource)) &&
        !moves.includes(JSON.stringify(one.permissionId))) ||
        list(now, 'staffRoles').some(
          ({ applicationPermissions: of }) =>
            Array.isArray(of) && of.includes(one.permissionId),
        ))
    ) {
      requireGrant(one.permissionId);
      said.push(
        `somebody has “${String(one.label ?? one.permissionId)}” again`,
      );
    }
  }
  // Losing a calculation can let someone type a number even though the
  // operation IDs and their permission IDs do not change. The author must
  // hold all the writers across the workspace. A shared list of names is
  // never permission to edit records in another company.
  const calculated = new Set(
    list(now, 'derivedDecimals').map((row) => row.fieldId),
  );
  const typed = new Set<string>();
  for (const old of list(then, 'derivedDecimals')) {
    if (calculated.has(old.fieldId)) continue;
    const field = list(now, 'fields').find(
      (one) => one.fieldId === old.fieldId && active(one),
    );
    if (!field) continue;
    const entity = target(field.entity);
    if (
      !list(now, 'entities').some(
        (one) => one.entityId === entity && active(one),
      )
    )
      continue;
    owner = true;
    said.push(`people may enter “${String(field.label)}” by hand again`);
    if (entity !== old.entityId)
      problem = 'The record type of the calculated field changed.';
    typed.add(entity);
  }
  for (const entity of typed) {
    for (const kind of ['createRecordEffect', 'updateRecordEffect']) {
      const writers = list(now, 'operations').filter((one) => {
        const effect = one.effect as Json | undefined;
        return (
          active(one) &&
          effect?.kind === kind &&
          target(effect.entity) === entity
        );
      });
      if (!writers.length)
        problem =
          'The rights to create or change these records could not be checked.';
      for (const writer of writers) {
        const permission = target(writer.permission);
        if (resources.get(permission) !== entity)
          problem =
            'The permission to edit the calculated field belongs to a different record type.';
        requireGrant(permission, entity, false, true);
      }
    }
  }

  // The same action, behind another right; or one that was away.
  const acts = new Map(
    list(then, 'operations').map((one) => [one.operationId, one]),
  );
  for (const one of list(now, 'operations').filter(active)) {
    const was = acts.get(one.operationId);
    if (
      was &&
      active(was) &&
      target(was.permission) !== target(one.permission)
    ) {
      requireGrant(target(one.permission));
      said.push(`others may use “${String(one.label ?? one.operationId)}”`);
    }
    const { kind, entity } = (one.effect ?? {}) as Json;
    if (
      !(was && active(was)) &&
      kind !== 'transitionStateEffect' &&
      types.has(target(entity))
    ) {
      requireGrant(target(one.permission));
      said.push(
        `people may do “${String(one.label ?? one.operationId)}” again`,
      );
    }
  }

  for (const [table, key] of OUTSIDE)
    for (const one of list(now, table).filter(active)) {
      // A sort of files that stays inside is nobody's outside.
      if (table === 'documentCategories' && one.visibility !== 'customer')
        continue;
      const was = list(then, table).find((row) => row[key] === one[key]);
      if (!was || !same(was, one)) {
        owner = true;
        said.push(
          `people outside see or send “${String(one.label ?? 'something')}”`,
        );
      }
    }

  // An action that ends as a whole takes its yes with it: nobody does it any
  // more, and a request that waits for it is taken back and told.
  const ends = {
    ...live,
    operations: live.operations.filter(({ operationId }) =>
      standsStill(now, operationId),
    ),
  } as Design;
  const [before, after] = [whoSaysYes(ends), whoSaysYes(next)];
  if (approvalsChanged(before, after, { before, after: before })) {
    owner = true;
    said.push('a yes that is asked for today is not asked for, or of others');
  }
  return said.length
    ? {
        sentence: `By this ${[...new Set(said)].slice(0, 5).join(', and ')}.`,
        owner,
        grants: [...grants.values()],
        problem,
      }
    : null;
}

/** What an action asks for can stand beside its approval. It is no part of who
 * has to say yes: an action that asks otherwise is asked for again. */
const whoSaysYes = (design: Design): Design =>
  ({
    ...design,
    stateMachines: list(design as unknown as Json, 'stateMachines').map(
      (machine) => ({
        ...machine,
        transitions: list(machine, 'transitions').map(
          ({ approval, ...move }) => {
            if (!approval) return move;
            const { argumentFields: _asks, ...yes } = approval as Json;
            void _asks;
            return { ...move, approval: yes };
          },
        ),
      }),
    ),
  }) as unknown as Design;

const standsStill = (design: Json, operationId: unknown) =>
  list(design, 'operations').some(
    (one) => one.operationId === operationId && active(one),
  );
