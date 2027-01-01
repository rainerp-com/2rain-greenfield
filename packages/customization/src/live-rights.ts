/**
 * CHANGE-1: whether somebody gets a right by what ends, or loses the yes that
 * was asked for. It compares two designs and knows no kind of change: what is
 * named by a change that ends is what goes, and never what comes back. Until
 * slice 5 says who may do it, such an ending is refused.
 */
import type { VersionedNormalizedApplicationPackage } from '@north-star/canonical-model';

import type { Json } from './apply/shared.js';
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
  const [then, now] = [live, next] as unknown as readonly [Json, Json];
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
    const more =
      !was ||
      (had !== 'all' &&
        (has === 'all' ||
          (has as string[]).some((id) => !(had as string[]).includes(id)))) ||
      (role.manageStaff === true && was.manageStaff !== true) ||
      (role.sharedNames === true && was.sharedNames !== true) ||
      !same(was.choices, role.choices);
    if (more) said.push(`the role ${roleName(role.roleKey)} may do more`);
  }
  const narrowed = (design: Json) =>
    list(design, 'operationRoleNarrowings').map(
      (one) => [JSON.stringify(one), one] as const,
    );
  const still = new Set(narrowed(now).map(([key]) => key));
  for (const [key, one] of narrowed(then))
    if (!still.has(key) && standsStill(now, one.operationId))
      said.push(`the role ${roleName(one.roleKey)} may use an action again`);
  for (const one of list(then, 'roleReads')) {
    const is = list(now, 'roleReads').find(
      (other) =>
        other.roleKey === one.roleKey && other.entityId === one.entityId,
    );
    const hidden = new Set((is?.hiddenFieldIds ?? []) as string[]);
    if (
      ((one.hiddenFieldIds ?? []) as string[]).some((id) => !hidden.has(id)) ||
      (one.ownRelationId !== undefined &&
        is?.ownRelationId !== one.ownRelationId)
    )
      said.push(`the role ${roleName(one.roleKey)} sees more`);
  }
  for (const one of list(now, 'roleReads')) {
    const was = list(then, 'roleReads').find(
      (other) =>
        other.roleKey === one.roleKey && other.entityId === one.entityId,
    );
    const shown = new Set((was?.shownFieldIds ?? []) as string[]);
    if (((one.shownFieldIds ?? []) as string[]).some((id) => !shown.has(id)))
      said.push(`the role ${roleName(one.roleKey)} sees more`);
  }

  // What is there again while its record type was there all along. A move between
  // stages is how a record goes on: it comes and goes with its stages.
  const types = new Set(
    list(then, 'entities')
      .filter(active)
      .map(({ entityId }) => entityId),
  );
  const moves = new Set(
    list(now, 'operations').flatMap(({ effect, permission }) =>
      (effect as Json | undefined)?.kind === 'transitionStateEffect'
        ? [target(permission)]
        : [],
    ),
  );
  const permissions = new Map(
    list(then, 'permissions').map((one) => [one.permissionId, one]),
  );
  for (const one of list(now, 'permissions').filter(active)) {
    const was = permissions.get(one.permissionId);
    if (was?.byNameOnly === true && one.byNameOnly !== true)
      said.push(`everybody has “${String(one.label ?? one.permissionId)}”`);
    // A role that names it had nothing of it while it was away.
    else if (
      (!was || !active(was)) &&
      ((types.has(target(one.resource)) &&
        !moves.has(String(one.permissionId))) ||
        list(now, 'staffRoles').some(
          ({ applicationPermissions: of }) =>
            Array.isArray(of) && of.includes(one.permissionId),
        ))
    )
      said.push(
        `somebody has “${String(one.label ?? one.permissionId)}” again`,
      );
  }
  // The same action, behind another right; or one that was away.
  const acts = new Map(
    list(then, 'operations').map((one) => [one.operationId, one]),
  );
  for (const one of list(now, 'operations').filter(active)) {
    const was = acts.get(one.operationId);
    if (was && active(was) && target(was.permission) !== target(one.permission))
      said.push(`others may use “${String(one.label ?? one.operationId)}”`);
    const { kind, entity } = (one.effect ?? {}) as Json;
    if (
      !(was && active(was)) &&
      kind !== 'transitionStateEffect' &&
      types.has(target(entity))
    )
      said.push(
        `people may do “${String(one.label ?? one.operationId)}” again`,
      );
  }

  for (const [table, key] of OUTSIDE)
    for (const one of list(now, table).filter(active)) {
      // A sort of files that stays inside is nobody's outside.
      if (table === 'documentCategories' && one.visibility !== 'customer')
        continue;
      const was = list(then, table).find((row) => row[key] === one[key]);
      if (!was || !same(was, one))
        said.push(
          `people outside see or send “${String(one.label ?? 'something')}”`,
        );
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
  if (approvalsChanged(before, after, { before, after: before }))
    said.push('a yes that is asked for today is not asked for, or of others');
  return said.length
    ? `By this ${[...new Set(said)].slice(0, 5).join(', and ')}. To give a right back by ending or changing something is not open yet.`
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
