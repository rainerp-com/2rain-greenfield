/**
 * CHANGE-1: a company, its stored designs, and Customize without its database:
 * a change is drafted, worked out, applied and put away as the service does it.
 * Beside it, what a person would say stands, worked out in another and simpler
 * way: an ending and what it ended are struck off the list, the last one
 * first, and the changes that are left are made one after the other.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  canonicalizeNormalized,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  authoredOfStored,
  CustomizationPatchSchema,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  playedFrom,
  workOutLiveChange,
} from '../../packages/customization/src/live-change.js';
import { opensRights } from '../../packages/customization/src/live-rights.js';
import { putAway } from '../../packages/customization/src/put-away.js';
import { membersOf } from '../../packages/customization/src/upgrade-answers.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import type { LiveChange } from '../../packages/customization/src/what-stands.js';
import { firstPartyAuthored } from './customization-fixture.js';
import type { Json } from './record-follows-fixture.js';

export const store = (design: Json) =>
  new TextEncoder().encode(
    canonicalizeNormalized(normalizeApplicationPackage(design)),
  );
const read = (stored: Uint8Array) =>
  JSON.parse(new TextDecoder().decode(stored)) as Json;
const rowsOf = (design: Json, table: string) => (design[table] ?? []) as Json[];

interface Step {
  readonly id: string;
  readonly change: CustomizationPatch;
  readonly before: Uint8Array;
  readonly after: Uint8Array;
}

export function company(base: Json = firstPartyAuthored as Json) {
  const chain: Step[] = [];
  let live: Uint8Array = store(base);
  const changes = () => chain.map(({ change }) => change);
  const origins = () =>
    chain.map(({ id, before }, index) => ({
      patchId: id,
      differentBase: false,
      ...((index === 0 ||
        chain[index - 1]!.change.kind === 'declareLiveChange') && {
        parent: authoredOfStored(before),
      }),
    }));
  /** The change with what the server writes into it, or its words. */
  const drafted = (sent: unknown): CustomizationPatch | string => {
    const change = CustomizationPatchSchema.parse(sent);
    if (change.kind !== 'declareLiveChange') return change;
    const patchIds = chain.map(({ id }) => id);
    const held = playedFrom(change, changes(), patchIds);
    if (held === chain.length)
      return 'That change is not in your live design any more.';
    const made = workOutLiveChange(change, {
      chain: changes(),
      origins: origins(),
      answers: [],
      base: authoredOfStored(chain[held]!.before),
      held,
      tip: live,
    });
    return 'patch' in made
      ? CustomizationPatchSchema.parse(made.patch)
      : made.refused;
  };
  const save = (sent: unknown): string => {
    const change = drafted(sent);
    if (typeof change === 'string') return change;
    const made = applyCustomizationPatches(
      chain.length ? authoredOfStored(live) : base,
      [...changes(), change],
      undefined,
      true,
      undefined,
      undefined,
      undefined,
      false,
      chain.length,
    );
    if (made.status !== 'applied') return made.message;
    if (change.kind === 'declareLiveChange')
      putAway(
        made.authored,
        authoredOfStored(live),
        read(live),
        change.old !== undefined,
      );
    let after: Uint8Array;
    try {
      after = store(made.authored);
    } catch (error) {
      return `stops: ${String((error as Error).message)}`;
    }
    const opens =
      change.kind === 'declareLiveChange' &&
      opensRights(read(live) as never, read(after) as never);
    if (opens) return opens;
    chain.push({
      id: randomUUID(),
      change: made.settled ?? change,
      before: live,
      after,
    });
    live = after;
    return 'live';
  };
  return {
    chain,
    save,
    drafted,
    /** A version of ours from before wrote it all in other words. */
    inOldWords: (now: string, then: string) => {
      const said = (stored: Uint8Array) =>
        new TextEncoder().encode(
          new TextDecoder().decode(stored).replaceAll(now, then),
        );
      chain.forEach((step, index) => {
        chain[index] = {
          ...step,
          before: said(step.before),
          after: said(step.after),
        };
      });
      live = said(live);
    },
    /** The last step was only tried. */
    undo: () => {
      live = chain.pop()!.before;
    },
    ship: (sent: unknown) => {
      assert.equal(save(sent), 'live', JSON.stringify(sent).slice(0, 300));
      return chain.at(-1)!.id;
    },
    ends: (of: string, more: Json = {}) =>
      save({ kind: 'declareLiveChange', of, ...more }),
    design: () => authoredOfStored(live),
    stored: () => live,
    rows: (table: string) => rowsOf(authoredOfStored(live), table),
    /** The next version of ours, with no other word in it. */
    upgraded: (): Uint8Array => {
      const made = replayCustomizationPatches(
        base,
        changes(),
        origins().map((one, index) => ({
          ...one,
          differentBase: true,
          ...(index === 0 && { parent: base }),
        })),
      );
      assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 900));
      putAway(made.authored, authoredOfStored(live), read(live));
      return store(made.authored);
    },
    /** What stands, as a person strikes it off their own list. */
    standing: () => struck(chain),
    /** Those changes made one after the other, and nothing else. What stands in
     * another form keeps the IDs that its parts had. */
    simply: (): Json => {
      const made: CustomizationPatch[] = [];
      let design = base;
      const make = (said: CustomizationPatch): Json => {
        // A link that is a must comes by itself here, and no more in the set that
        // made its type: it is said as one of a type in use (`asSeen`).
        const change =
          said.kind === 'addLink' && said.required && !said.olderRecords
            ? { ...said, olderRecords: 'newOnly' as const }
            : said;
        const next = applyCustomizationPatches(
          made.length ? authoredOfStored(store(design)) : base,
          [...made, change],
          undefined,
          true,
          undefined,
          undefined,
          undefined,
          true,
          made.length,
        );
        // It says what is there already, or a way on leads nowhere any more. If
        // it did more than that, the live design is another one than this.
        return next.status === 'applied' ? next.authored : design;
      };
      const put = ({ change, was }: Struck): boolean => {
        const next = make(change);
        if (next === design) return false;
        design = withIdsOf(next, idsMade(was), design);
        made.push(change);
        return true;
      };
      // A form that names what came later is made when it was said.
      const waits: Struck[] = [];
      for (const one of struck(chain)) {
        for (const other of waits.splice(0))
          if (one.at < other.said! || !put(other)) waits.push(other);
        if (!put(one) && one.said !== undefined) waits.push(one);
      }
      waits.forEach(put);
      return design;
    },
  };
}
const idsIn = (design: Json) => [
  ...new Set(
    JSON.stringify(design).match(/[a-z][\w.-]*:[\w-]+\.[\w./:-]+/gu) ?? [],
  ),
];
/** The IDs that a part of a recorded change made where it was made first. */
function idsMade({ step, member, less }: Recorded): string[] {
  let design = authoredOfStored(step.before);
  let before = design;
  const parts = membersOf(step.change).slice(0, member + 1);
  for (const [index, one] of parts.entries()) {
    const change = index === member && less ? less(one) : one;
    before = design;
    const next = applyCustomizationPatches(design, [change]);
    assert.ok(next.status === 'applied', JSON.stringify(next).slice(0, 300));
    design = next.authored;
  }
  const stood = new Set(idsIn(before));
  return idsIn(design).filter((id) => !stood.has(id));
}
/** How much two names begin and end with the same. */
function alike(one: string, other: string): number {
  const most = Math.min(one.length, other.length);
  let [front, back] = [0, 0];
  while (front < most && one[front] === other[front]) front += 1;
  while (back < most - front && one.at(-1 - back) === other.at(-1 - back))
    back += 1;
  return front + back;
}
/** The parts that a design got by one form, under the IDs of another form. */
function withIdsOf(next: Json, then: readonly string[], before: Json): Json {
  const stood = new Set(idsIn(before));
  const now = idsIn(next).filter((id) => !stood.has(id));
  const sort = (id: string) => /:([\w-]+)\./u.exec(id)![1]!;
  // Only those that are called otherwise, one by one.
  const news = now.filter((id) => !then.includes(id));
  const olds = then.filter((id) => !now.includes(id) && !stood.has(id));
  const names = new Map<string, string>();
  for (const [id, was] of news
    .flatMap((id) =>
      olds
        // A page and a form are two things, however alike their names are.
        .filter(
          (one) =>
            sort(one) === sort(id) &&
            one.includes('_form_') === id.includes('_form_'),
        )
        .map((one) => [id, one, alike(one, id)] as const),
    )
    .toSorted((left, right) => right[2] - left[2]))
    if (!names.has(id) && ![...names.values()].includes(was))
      names.set(id, was);

  return JSON.parse(
    JSON.stringify(next).replaceAll(
      /[a-z][\w.-]*:[\w-]+\.[\w./:-]+/gu,
      (id) => names.get(id) ?? id,
    ),
  ) as Json;
}
export type LiveCompany = ReturnType<typeof company>;

/** Slice four ends the dependent parts together. Check their exact identity
 * and the reverse press before trying the older separate-press route too. */
export function endsTogether(
  one: LiveCompany,
  of: string,
  expected: readonly string[],
): void {
  const before = one.stored();
  assert.equal(one.ends(of), 'live');
  const last = one.chain.at(-1)!;
  assert.ok(last.change.kind === 'declareLiveChange');
  assert.deepEqual(
    (last.change.with ?? []).map((part) => part.of).toSorted(),
    expected.toSorted(),
  );
  assert.deepEqual(one.upgraded(), one.stored());
  assert.equal(one.ends(last.id), 'live');
  assert.deepEqual(one.stored(), before);
  assert.deepEqual(one.upgraded(), before);
  one.undo();
  one.undo();
}

/** A record that stands at a stage has its way on from there, whatever ended. */
function wayOn(one: Struck | null | undefined): Struck | null {
  const change = one?.change;
  if (change?.kind !== 'extendLifecycle' || !change.states.length) return null;
  const own = change.states.map(({ label }) => label);
  const kept = (of: typeof change) => ({
    ...of,
    transitions: of.transitions.filter(({ from }) => own.includes(from)),
  });
  return {
    at: one!.at,
    ...(one!.said !== undefined && { said: one!.said }),
    change: kept(change) as CustomizationPatch,
    was: {
      ...one!.was,
      less: (of) => (of.kind === 'extendLifecycle' ? kept(of) : of),
    },
  };
}
/** It makes nothing of its own. */
const LEFT = {
  kind: 'changeSet',
  patches: [],
} as unknown as CustomizationPatch;
interface Recorded {
  readonly step: Step;
  readonly member: number;
  /** What is left of it. */
  readonly less?: (change: CustomizationPatch) => CustomizationPatch;
}
interface Struck {
  /** The number of the change; and of what says that it has another form. */
  readonly at: number;
  readonly said?: number;
  readonly change: CustomizationPatch;
  /** What was recorded in its place: its parts keep the IDs of then. */
  readonly was: Recorded;
}
function struck(chain: readonly Step[]): Struck[] {
  // Crossing out an ending does not cross out the later change that
  // ended it. That later change can have companions of its own.
  const endings = new Set(
    chain
      .filter(({ change }) => change.kind === 'declareLiveChange')
      .map(({ id }) => id),
  );
  const left = [...chain];
  for (const step of chain.toReversed()) {
    const { change } = step;
    if (
      !left.includes(step) ||
      change.kind !== 'declareLiveChange' ||
      !endings.has(change.of)
    )
      continue;
    const target = left.findIndex(({ id }) => id === change.of);
    if (target >= 0) left.splice(target, 1);
  }
  const parts = new Map<string, (Struck | null)[]>();
  for (const step of left) {
    const { id, change } = step;
    if (change.kind !== 'declareLiveChange') {
      parts.set(
        id,
        membersOf(change).map((one, index) => ({
          at: chain.indexOf(step),
          change: one,
          was: { step, member: index },
        })),
      );
      continue;
    }
    const { of, member, instead, leaves, with: more } = change as LiveChange;
    // What it leaves behind stands there: it is taken off by its own way.
    if (leaves) {
      parts.set(
        id,
        leaves.map((one) => ({
          at: chain.indexOf(step),
          change: CustomizationPatchSchema.parse(one.change),
          was: { step: { ...step, change: LEFT }, member: 0 },
        })),
      );
    }
    // And what goes with it: written by the server, and struck off the same.
    const own = { of, member, instead };
    for (const one of [own, ...(more ?? [])]) {
      if (endings.has(one.of)) continue;
      const all = parts.get(one.of)!;
      const about = chain.find(({ id: named }) => named === one.of)!;
      all.forEach((_, index) => {
        if (one === own && leaves?.some((leaf) => leaf.member === index))
          return;
        if (one.member === undefined || one.member === index)
          all[index] = one.instead
            ? {
                at: chain.indexOf(about),
                said: chain.indexOf(step),
                change: CustomizationPatchSchema.parse(one.instead),
                was: { step: about, member: index },
              }
            : wayOn(all[index]);
      });
    }
  }
  return [...parts.values()].flat().filter((one) => one !== null);
}

/**
 * A design as a person sees it, beside another one: without what was put away,
 * without the choices and stages that only stay because a record can stand
 * there, and with the order as an order, not as numbers.
 */
export function asSeen(design: Json, beside: Json): string {
  const seen = structuredClone(read(store(design)));
  const choices = new Set<unknown>();
  const other = read(store(beside));
  const target = (one: unknown) => String((one as Json | undefined)?.targetId);
  const kept = new Map<string, Set<unknown>>();
  for (const [table, key] of [
    ['entities', 'entityId'],
    ['fields', 'fieldId'],
    ['relations', 'relationId'],
    ['modules', 'moduleId'],
    ['storageMappings', 'storageMappingId'],
  ] as const) {
    const there = new Set(rowsOf(other, table).map((row) => row[key]));
    seen[table] = rowsOf(seen, table).filter(
      (row) =>
        there.has(row[key]) ||
        (row.lifecycle !== 'retired' && table !== 'storageMappings'),
    );
    kept.set(table, there);
  }
  for (const table of ['logicalFields', 'dateTimeFields', 'connectorBindings'])
    if (seen[table]) {
      seen[table] = rowsOf(seen, table).filter(({ fieldId }) =>
        kept.get('fields')!.has(fieldId),
      );
      if (!rowsOf(seen, table).length && !other[table]) delete seen[table];
    }
  const only = (
    here: Json | undefined,
    there: Json | undefined,
    list: string,
    key: string,
  ) => {
    if (!here || !there || !Array.isArray(here[list])) return new Set();
    const has = new Set(rowsOf(there, list).map((one) => one[key]));
    const extra = rowsOf(here, list).filter((one) => !has.has(one[key]));
    here[list] = rowsOf(here, list).filter((one) => has.has(one[key]));
    return new Set(extra.map((one) => one[key]));
  };
  for (const field of rowsOf(seen, 'fields'))
    for (const id of only(
      field.fieldType as Json,
      rowsOf(other, 'fields').find(({ fieldId }) => fieldId === field.fieldId)
        ?.fieldType as Json | undefined,
      'options',
      'optionId',
    ))
      choices.add(id);
  const steps = new Set<unknown>();
  for (const machine of rowsOf(seen, 'stateMachines')) {
    const there = rowsOf(other, 'stateMachines').find(
      ({ machineId }) => machineId === machine.machineId,
    );
    const stages = only(machine, there, 'states', 'stateId');
    machine.transitions = rowsOf(machine, 'transitions').filter((one) => {
      const stays = stages.has(target(one.fromState));
      if (stays) steps.add(one.transitionId);
      return !stays;
    });
  }
  // The answer about records of before is on the box or the link, and in no change.
  for (const table of ['fields', 'relations'])
    for (const row of rowsOf(seen, table))
      if (row.olderMayLack !== undefined) {
        delete row.olderMayLack;
        if (table === 'relations') row.required = true;
        else
          Object.assign(row, {
            presence: 'required',
            defaultSemantics: 'none',
          });
      }
  const text = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      const rows = value.filter(
        (one) =>
          !names(one, steps) && !choices.has((one as Json | null)?.value),
      ) as unknown[];
      if (rows.some((one) => (one as Json | null)?.orderKey !== undefined)) {
        const keys = rows
          .map((one) => Number((one as Json).orderKey))
          .toSorted((left, right) => left - right);
        return rows.map((one) =>
          text({
            ...(one as Json),
            orderKey: rankAmong(one as Json, rows as Json[], keys),
          }),
        );
      }
      return rows.map(text);
    }
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value).map(([key, one]) => [key, text(one)]),
      );
    return value;
  };
  return JSON.stringify({ ...(text(seen) as Json), package: null }, null, 1);
}
const names = (value: unknown, ids: ReadonlySet<unknown>): boolean => {
  if (!value || typeof value !== 'object') return false;
  const { effect, transition } = value as {
    effect?: { transition?: { targetId?: unknown } };
    transition?: { targetId?: unknown };
  };
  return [effect?.transition?.targetId, transition?.targetId].some((id) =>
    ids.has(id),
  );
};
/** Its place among those of the same owner. */
function rankAmong(one: Json, rows: readonly Json[], keys: number[]): number {
  const owner = (row: Json) =>
    JSON.stringify([row.entity, row.sourceEntity, row.module]);
  void keys;
  return rows.filter(
    (row) =>
      owner(row) === owner(one) && Number(row.orderKey) < Number(one.orderKey),
  ).length;
}
