/**
 * CONFIG-2 (proof, reachable from tests alone): what a cure really changes,
 * read from the two designs and never from the cure's own words. It decides by
 * rule whether a cure may go in by itself: does it drop something that was
 * asked, give somebody a right, or touch money or stock? And it says whether a
 * cure is closed altogether: it changes what is stored, or a guard.
 */
import {
  together,
  type Whole,
} from '../../canonical-model/src/config-check.js';
import type { Act, Need } from '../../canonical-model/src/config-contract.js';
import {
  byNameOnlyPermissions,
  selectionHolds,
} from '../../canonical-model/src/permission-by-name.js';
import {
  active,
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';

export type Design = Readonly<Record<string, unknown>>;

export interface CureChanges {
  /** What was asked and is asked no more, or can be gone round, by name. */
  readonly drops: readonly string[];
  /** Who holds a right that they did not hold. */
  readonly gives: readonly string[];
  /** Record types of money or stock that it touches. */
  readonly money: readonly string[];
  /** What somebody took off and what comes back, or takes its place. */
  readonly returns: readonly string[];
  /** Records that could be made and brought to an end, and no longer can. */
  readonly closes: readonly string[];
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const label = (design: Design, id: string): string =>
  String(
    rows(design, 'entities').find((one) => one.entityId === id)?.label ?? id,
  );

/** The rows of a section by their own ID. */
const KEYS = {
  entities: 'entityId',
  fields: 'fieldId',
  relations: 'relationId',
  stateMachines: 'machineId',
  operations: 'operationId',
  queries: 'queryId',
  permissions: 'permissionId',
} as const;
type Section = keyof typeof KEYS;
const byId = (design: Design, section: Section) =>
  new Map(
    rows(design, section).map((row) => [String(row[KEYS[section]]), row]),
  );

/** What of a row says how records are kept, or guards them. The rest (words,
 * order, what a page shows) may change. */
const KEPT: Readonly<Record<Section, (row: Json) => unknown>> = {
  entities: ({ companyOwnership, storage }) => [companyOwnership, storage],
  // A list of answers may grow; that is asked by itself below.
  fields: ({ entity, fieldType, presence, numbering, defaultValue }) => [
    target(entity),
    (fieldType as Json).kind === 'enumFieldType' ? 'choice' : fieldType,
    presence,
    numbering,
    defaultValue,
  ],
  relations: ({
    sourceEntity,
    targetEntity,
    required,
    ownership,
    cardinality,
    archiveBehavior,
  }) => [
    target(sourceEntity),
    target(targetEntity),
    required,
    ownership,
    cardinality,
    archiveBehavior,
  ],
  stateMachines: ({ entity, initialState }) => [
    target(entity),
    target(initialState),
  ],
  // Whose right it takes, what it does, and every engine that hangs on it.
  operations: (row) =>
    Object.fromEntries(
      Object.entries(row).filter(
        ([key]) => !['label', 'precondition', 'changeApproval'].includes(key),
      ),
    ),
  queries: ({ legalEntityScope, permission, sourceEntity }) => [
    legalEntityScope,
    target(permission),
    target(sourceEntity),
  ],
  permissions: ({ action, resource, byNameOnly }) => [
    action,
    target(resource),
    byNameOnly,
  ],
};
const answersOf = (field: Json) =>
  rows(field.fieldType, 'options')
    .filter(active)
    .map((one) => String(one.optionId));
const statesOf = (machine: Json) => [
  ...rows(machine, 'states').map((one) => String(one.stateId)),
  ...rows(machine, 'transitions').map(
    (one) =>
      `${String(one.transitionId)} ${target(one.fromState)} ${target(one.toState)} ${target(one.permission)}`,
  ),
];

/**
 * Why a cure is closed: something that is live is gone, or is kept or guarded
 * in another way than the change itself asked for. Null: nothing stored moves.
 */
export function storedProblem(
  live: Design,
  asked: Design,
  cured: Design,
): string | null {
  for (const section of Object.keys(KEYS) as Section[]) {
    const wanted = byId(asked, section);
    const now = byId(cured, section);
    for (const [id, row] of byId(live, section)) {
      if (!active(row)) continue;
      const next = now.get(id);
      const asks = wanted.get(id);
      if (!next || (!active(next) && (!asks || active(asks))))
        return `${id} is live and would be gone`;
      const kept = KEPT[section];
      if (
        !same(kept(next), kept(row)) &&
        (!asks || !same(kept(next), kept(asks)))
      )
        return `${id} is live and would be kept in another way`;
      const has = new Set(
        section === 'fields'
          ? answersOf(next)
          : section === 'stateMachines'
            ? statesOf(next)
            : [],
      );
      const had =
        section === 'fields'
          ? answersOf(row)
          : section === 'stateMachines'
            ? statesOf(row)
            : [];
      const lost = had.find((one) => !has.has(one));
      if (lost) return `${lost} is live and would be gone`;
    }
  }
  return null;
}

/** A need, whatever its words are, and whether a wider one stands for it. */
const covers = (old: Need, now: Need): boolean => {
  if (now.block !== old.block || !same(now.where, old.where)) return false;
  const [was, is] = [old.want, now.want];
  if (was.kind !== is.kind) return false;
  // One more way to settle it lets go of nothing.
  if (was.kind === 'settled' && is.kind === 'settled')
    return was.by.every((one) => is.by.includes(one));
  if (was.kind === 'filled' && is.kind === 'filled') return was.id === is.id;
  return same(was, is);
};
const asks = (act: Act) =>
  act.needs.filter(
    ({ otherwise, want }) =>
      otherwise === 'refuse' && !['open', 'never'].includes(want.kind),
  );

/** A need whose field or link was taken off could not be met by anybody. */
const gone = (design: Design, { want }: Need): boolean =>
  want.kind === 'filled' &&
  !['fields', 'relations'].some((section) =>
    rows(design, section).some(
      (row) => active(row) && [row.fieldId, row.relationId].includes(want.id),
    ),
  );

function dropped(
  before: Whole,
  after: Whole,
  design: Design,
): { readonly drops: string[]; readonly returns: string[] } {
  const drops: string[] = [];
  const returns: string[] = [];
  for (const [actId, act] of before.acts) {
    if (act.by.kind === 'step') continue;
    const now = after.acts.get(actId);
    const name = `“${act.label}” on ${label(design, act.entityId)}`;
    if (!now) {
      drops.push(`${name} is not there any more`);
      continue;
    }
    for (const need of asks(act)) {
      if (
        now.needs.some((one) => one.otherwise === 'refuse' && covers(need, one))
      )
        continue;
      const instead =
        gone(design, need) &&
        now.needs.some(
          (one) =>
            one.block === need.block &&
            one.want.kind === need.want.kind &&
            !act.needs.some((old) => covers(old, one)),
        );
      if (instead)
        returns.push(
          `${name} asks for something new in place of what was taken off: ${need.says}`,
        );
      else drops.push(`${name} no longer asks for this: ${need.says}`);
    }
    for (const step of act.also ?? []) {
      if (
        now.also?.some(
          (one) => one.actId === step.actId && same(one.where, step.where),
        )
      )
        continue;
      const other = before.acts.get(step.actId);
      if (!other && (now.also?.length ?? 0) >= act.also!.length)
        returns.push(
          `${name} does another step in place of one that was taken off`,
        );
      else
        drops.push(
          `${name} no longer does “${other?.label ?? 'what was taken off'}” as well`,
        );
    }
  }
  // What works by itself: a workflow, and a value that is filled in.
  for (const run of before.runs) {
    const now = after.runs.find(({ runId }) => runId === run.runId);
    const does = (one: typeof run) => [...one.does, ...one.proposes];
    if (!now) drops.push(`the workflow “${run.label}” is not there any more`);
    else if (does(run).some((id) => !does(now).includes(id)))
      drops.push(`the workflow “${run.label}” does less`);
  }
  for (const id of before.keeps.keys())
    if (!after.keeps.has(id))
      drops.push(
        `“${String(rows(design, 'fields').find(({ fieldId }) => fieldId === id)?.label ?? id)}” is no longer filled in by itself`,
      );
  return { drops, returns };
}

/** A new action where the press of an old one was taken off. */
function comesBack(asked: Design, cured: Design): string[] {
  const off = new Set(
    rows(asked, 'operations')
      .filter((op) => op.lifecycle === 'retired')
      .map((op) => target((op.effect as Json).transition)),
  );
  return rows(cured, 'stateMachines').flatMap((machine) => {
    const old = rows(
      byId(asked, 'stateMachines').get(String(machine.machineId)),
      'transitions',
    );
    const known = new Set(old.map(({ transitionId }) => transitionId));
    return rows(machine, 'transitions')
      .filter(({ transitionId }) => !known.has(transitionId))
      .flatMap((fresh) =>
        old
          .filter(
            (one) =>
              off.has(String(one.transitionId)) &&
              target(one.fromState) === target(fresh.fromState) &&
              target(one.toState) === target(fresh.toState),
          )
          .map(
            (one) =>
              `“${String(one.label)}” was taken off, and “${String(fresh.label)}” does the same`,
          ),
      );
  });
}

/** A new action into a stage that others reach only under conditions. */
function goesRound(asked: Design, cured: Design): string[] {
  const ruled = new Set(
    rows(cured, 'formulaRules')
      .filter(active)
      .flatMap(
        (rule) => (rule.boundOperationIds as string[] | undefined) ?? [],
      ),
  );
  const opsOf = (transitionId: string) =>
    rows(cured, 'operations')
      .filter((op) => target((op.effect as Json).transition) === transitionId)
      .map((op) => String(op.operationId));
  const before = byId(asked, 'stateMachines');
  return rows(cured, 'stateMachines').flatMap((machine) => {
    const known = new Set(
      rows(before.get(String(machine.machineId)), 'transitions').map((one) =>
        String(one.transitionId),
      ),
    );
    if (!known.size) return [];
    const moves = rows(machine, 'transitions');
    return moves
      .filter((one) => !known.has(String(one.transitionId)))
      .flatMap((fresh) =>
        moves
          .filter(
            (old) =>
              known.has(String(old.transitionId)) &&
              target(old.toState) === target(fresh.toState) &&
              (old.approval !== undefined ||
                rows(old, 'conditions').length > 0 ||
                rows(old, 'linkedSteps').length > 0 ||
                opsOf(String(old.transitionId)).some((id) => ruled.has(id))),
          )
          .map(
            (old) =>
              `“${String(fresh.label)}” gets there without what “${String(old.label)}” asks for or does`,
          ),
      );
  });
}

function given(asked: Design, cured: Design): string[] {
  const held = (design: Design) => {
    const byName = byNameOnlyPermissions(design);
    const all = rows(design, 'permissions')
      .filter(active)
      .map((one) => String(one.permissionId));
    return new Map(
      rows(design, 'staffRoles').map((role) => [
        String(role.roleKey),
        {
          label: String(role.label),
          holds: new Set(
            all.filter((id) =>
              selectionHolds(
                role.applicationPermissions as 'all' | string[],
                id,
                byName,
              ),
            ),
          ),
        },
      ]),
    );
  };
  const before = held(asked);
  const names = new Map(
    rows(cured, 'permissions').map((one) => [
      String(one.permissionId),
      String(one.label),
    ]),
  );
  const more = [...held(cured)].flatMap(([key, { label: role, holds }]) =>
    [...holds]
      .filter((id) => !before.get(key)?.holds.has(id))
      .map((id) => `the role “${role}” may “${names.get(id) ?? id}”`),
  );
  const narrowed = (design: Design) =>
    rows(design, 'operationRoleNarrowings').map(
      (one) => `${String(one.operationId)} ${String(one.roleKey)}`,
    );
  const still = new Set(narrowed(cured));
  const freed = narrowed(asked)
    .filter((one) => !still.has(one))
    .map((one) => {
      const [operationId, roleKey] = one.split(' ');
      const op = byId(cured, 'operations').get(operationId!);
      return `the role “${before.get(roleKey!)?.label ?? roleKey!}” may “${String(op?.label ?? operationId)}” again`;
    });
  return [...more, ...freed];
}

/** Where a design says that a record type is about money or stock. */
const MONEY_SECTIONS = [
  'openItems',
  'openItemApplications',
  'openItemPostings',
  'postingRules',
  'billingPlans',
  'documentTaxes',
  'costObjects',
] as const;
const MONEY_KEYS = [
  'documentPosting',
  'lineStock',
  'stockCost',
  'gatheredCost',
] as const;
export function moneyTypes(design: Design): ReadonlySet<string> {
  const text = JSON.stringify([
    ...MONEY_SECTIONS.flatMap((section) => rows(design, section)),
    ...rows(design, 'operations')
      .filter(active)
      .flatMap((op) => MONEY_KEYS.map((key) => op[key]).filter(Boolean)),
    ...rows(design, 'documentGenerations').flatMap((one) =>
      ['bill', 'credit', 'collect'].includes(
        String((one.target as Json | undefined)?.kind),
      )
        ? [one.sourceEntityId, one.target]
        : [],
    ),
  ]);
  const found = new Set(text.match(/[a-z.]+:entity\.[a-z0-9_.-]+/gu) ?? []);
  // The lines of such a record are of it, and it is of its lines.
  for (const one of rows(design, 'relations'))
    if (one.ownership === 'parentScopedChild')
      for (const [a, b] of [
        [target(one.sourceEntity), target(one.targetEntity)],
        [target(one.targetEntity), target(one.sourceEntity)],
      ] as const)
        if (found.has(a)) found.add(b);
  return found;
}

/** The record types whose own rows differ between two designs. */
function touched(asked: Design, cured: Design): ReadonlySet<string> {
  const found = new Set<string>();
  const ofRow = (design: Design, row: Json): string[] => {
    const effect = row.effect as Json | undefined;
    const moved = effect && target(effect.transition);
    return [
      target(row.entity),
      String(row.entityId ?? ''),
      target(row.sourceEntity),
      String(row.sourceEntityId ?? ''),
      target(effect?.entity),
      ...(moved
        ? rows(design, 'stateMachines')
            .filter((one) =>
              rows(one, 'transitions').some((t) => t.transitionId === moved),
            )
            .map((one) => target(one.entity))
        : []),
      ...rows(row, 'uses').map((one) => String(one.entityId)),
    ].filter(Boolean);
  };
  for (const section of new Set([
    ...Object.keys(asked),
    ...Object.keys(cured),
  ])) {
    if (['surfaces', 'queries', 'package'].includes(section)) continue;
    const [before, after] = [rows(asked, section), rows(cured, section)];
    const [had, has] = [before, after].map(
      (list) => new Set(list.map((one) => JSON.stringify(one))),
    );
    for (const [design, list, other] of [
      [asked, before, has!],
      [cured, after, had!],
    ] as const)
      for (const row of list)
        if (!other.has(JSON.stringify(row)))
          for (const one of ofRow(design, row)) found.add(one);
  }
  return found;
}

/** A box that becomes a must closes the way for a record without it. That is
 * nothing to ask about only where each way to an end needs the value anyway. */
function closed(before: Whole, after: Whole, design: Design): string[] {
  const needed = (act: Act) =>
    new Set(
      asks(act).flatMap(({ want }) =>
        want.kind === 'filled' && want.asked !== false ? [want.id] : [],
      ),
    );
  return [...after.acts.values()].flatMap((act) => {
    const old = act.makes ? before.acts.get(act.actId) : undefined;
    if (!old) return [];
    const had = needed(old);
    return [...needed(act)]
      .filter((id) => !had.has(id))
      .flatMap((id) => {
        const stages = before.stages.get(act.entityId);
        const others = before.of.get(act.entityId) ?? [];
        const moves = others.filter(
          (one) => one.to && !one.cancels && !needsValue(one, id),
        );
        const at = new Set([stages?.initial ?? '']);
        for (const from of at)
          for (const one of moves)
            if (one.from?.includes(from)) at.add(one.to!);
        const end = stages?.states.find(
          ({ stateId, end: is }) => is && at.has(stateId),
        );
        // It could be typed later too, once somebody knows it.
        const later = others.some(
          (one) => !one.makes && one.shows.some((box) => box.id === id),
        );
        if (stages && !end && !later) return [];
        const name = String(
          [...rows(design, 'fields'), ...rows(design, 'relations')]
            .filter((row) => (row.fieldId ?? row.relationId) === id)
            .map((row) => row.label ?? label(design, target(row.targetEntity)))
            .at(0) ?? id,
        );
        const one = `a ${label(design, act.entityId)} without “${name}” could be made`;
        return [
          end
            ? `${one} and get to ${end.label}, and no longer can`
            : later
              ? `${one} before anybody knows it, and no longer can`
              : `${one}, and no longer can`,
        ];
      });
  });
}
/** Whether an act needs this value, also where only its check says so. */
const needsValue = (act: Act, id: string): boolean =>
  asks(act).some(
    ({ want }) =>
      (want.kind === 'filled' && want.id === id) ||
      (want.kind === 'holds' &&
        JSON.stringify(want.predicate).includes(`"${id}"`)),
  );

/** Between the change as it was asked for and with its cure. */
export function readChanges(asked: Design, cured: Design): CureChanges {
  const [before, after] = [together(asked), together(cured)];
  const about = moneyTypes(cured);
  const { drops, returns } = dropped(before, after, asked);
  return {
    drops: [...new Set([...drops, ...goesRound(asked, cured)])],
    returns: [...new Set([...returns, ...comesBack(asked, cured)])],
    closes: closed(before, after, asked),
    gives: given(asked, cured),
    money: [...touched(asked, cured)]
      .filter((one) => about.has(one))
      .map((one) => label(cured, one)),
  };
}
