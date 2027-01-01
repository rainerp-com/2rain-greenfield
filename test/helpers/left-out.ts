/**
 * UPGRADE-REPAIR-1: every kind of change left out of a newer version of ours,
 * by the worked cases of the upgrade tests, so that a new kind is here by
 * itself. What rests on it goes with it, is listed, and the rest of the design
 * is to the byte what it is without the change. What holds saved values is put
 * away, so the compiler takes the new version on top of the live one.
 */
import assert from 'node:assert/strict';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { canonicalize } from '../../packages/canonical-model/src/index.js';
import { takenOffOf } from '../../packages/customization/src/change-kinds/index.js';
import {
  compileCustomizationCandidate,
  type CustomizationPatch,
  type SingleCustomizationPatch,
  type UpgradeAnswer,
} from '../../packages/customization/src/index.js';
import {
  upgradeAsks,
  type UpgradeAsk,
} from '../../packages/customization/src/upgrade-asks.js';
import {
  membersOf,
  placeKey,
  type UpgradePlace,
} from '../../packages/customization/src/upgrade-answers.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  changeKindBase,
  changeKindCases,
  type ReplayCase,
} from './change-kind-cases.js';
import { answeredChain, leaves } from './answered-chain.js';

type Json = Record<string, unknown>;

export const acknowledgement = readUnboundPermissionAcknowledgementFor(
  'apps/web/release/app.authored.json',
  'northstar.app:package.application',
);
export const tip = parseCompiledApplication(
  readCompiledRelease('apps/web/release/app.compiled') as unknown,
).application;
export const sandbox = {
  kind: 'processIsolatedCompile',
  heapLimitBytes: 1024 * 1024 * 1024,
  wallClockLimitMilliseconds: 90_000,
} as const;
export const chainOf = ({ source, prefix, change }: ReplayCase) =>
  answeredChain((source ?? changeKindBase) as Json, [
    ...(prefix ?? []),
    change,
  ]);
const asAnswer = (ask: UpgradeAsk): UpgradeAnswer => {
  assert.ok(!('cannot' in ask.leaveOut));
  return {
    ...ask.place,
    findings: ask.findings.map(({ code, subject }) => ({ code, subject })),
    from: '0'.repeat(64),
    answer: {
      do: 'leaveOut',
      with: ask.leaveOut.with.map(({ place }) => place),
    },
  };
};

/** The chain without some of its members, each change by itself; or with what
 * their kinds say of them stays, in their place. */
function without(
  chain: readonly CustomizationPatch[],
  patchIds: readonly string[],
  gone: ReadonlySet<string>,
  stays: boolean,
) {
  const kept: { change: CustomizationPatch; index: number }[] = [];
  for (const [index, change] of chain.entries()) {
    const members = membersOf(change).flatMap((one, member) => {
      if (!gone.has(placeKey({ patchId: patchIds[index]!, member })))
        return [one];
      const kind = takenOffOf(one.kind) as {
        stays?: (patch: never) => SingleCustomizationPatch | null;
      };
      const less = stays ? kind.stays?.(one as never) : null;
      return less ? [less] : [];
    });
    if (members.length)
      kept.push({
        change: (members.length === 1
          ? members[0]!
          : { kind: 'changeSet', patches: members }) as CustomizationPatch,
        index,
      });
  }
  return kept;
}

const listed = (one: unknown, key: string) =>
  ((one as Json | undefined)?.[key] ?? []) as Json[];
/**
 * The design without the choices and the stages that stay because a record can
 * stand at them, and without the steps out of those stages. Only what the
 * company made may stay, and only in a list that stands without the change too.
 */
function asWithout(made: Json, never: Json, ours: Json): Json {
  const design = structuredClone(made);
  const known = canonicalize(ours as never);
  const only = (
    here: Json | undefined,
    there: unknown,
    list: string,
    key: string,
  ) => {
    if (!here || !Array.isArray(here[list])) return new Set<unknown>();
    const has = new Set(listed(there, list).map((one) => one[key]));
    const stays = listed(here, list).filter((one) => !has.has(one[key]));
    for (const one of stays)
      assert.ok(!known.includes(String(one[key])), 'one of ours stays');
    here[list] = listed(here, list).filter((one) => has.has(one[key]));
    return new Set(stays.map((one) => one[key]));
  };
  for (const field of listed(design, 'fields'))
    only(
      field.fieldType as Json | undefined,
      listed(never, 'fields').find(({ fieldId }) => fieldId === field.fieldId)
        ?.fieldType,
      'options',
      'optionId',
    );
  for (const machine of listed(design, 'stateMachines')) {
    const there = listed(never, 'stateMachines').find(
      ({ machineId }) => machineId === machine.machineId,
    );
    if (!there) continue;
    const stages = only(machine, there, 'states', 'stateId');
    if (stages.size)
      machine.transitions = listed(machine, 'transitions').filter(
        ({ fromState }) =>
          !stages.has((fromState as { targetId?: unknown }).targetId),
      );
  }
  return design;
}

export function assertLeftOut(kind: string, example: ReplayCase): void {
  const { base, chain, patchIds, origins } = chainOf(example);
  const stands = (design: Json, answers: readonly UpgradeAnswer[]) =>
    replayCustomizationPatches(design, chain, origins, undefined, {
      live: [],
      all: answers,
    });

  // On a version that breaks it: what is asked is enough, and nothing more
  // than it goes.
  const asks = upgradeAsks({
    base: example.conflict as Json,
    retained: base,
    chain,
    origins,
    live: [],
  });
  // What a kind names may be gone there, and it is made without that: such a
  // change never stops a version, so there is nobody to ask.
  if (example.goesOn)
    assert.equal(asks?.length ?? 0, 0, `${kind}: somebody is asked`);
  else assert.ok(asks?.length, `${kind}: nobody is asked`);
  const answered = asks ?? [];
  const about = answered.flatMap(({ place, change, leaveOut }) => [
    change.kind,
    ...('cannot' in leaveOut
      ? []
      : leaveOut.with.map(
          ({ place: also }) =>
            membersOf(chain[patchIds.indexOf(also.patchId)]!)[also.member]!
              .kind,
        )),
    ...(place.member ? [] : []),
  ]);
  assert.ok(
    kind === 'changeSet' ||
      example.goesOn ||
      about.includes(kind as SingleCustomizationPatch['kind']),
    `${kind}: it is not asked about, but ${about.join(', ')}`,
  );
  const cannot = answered.some(({ leaveOut }) => 'cannot' in leaveOut);
  if (!cannot) {
    const answers = answered.map(asAnswer);
    const made = stands(example.conflict as Json, answers);
    assert.equal(
      made.status,
      'applied',
      `${kind}: ${JSON.stringify(made).slice(0, 800)}`,
    );
    const gone = new Set(
      answers.flatMap((one) =>
        one.answer.do === 'leaveOut'
          ? [one, ...one.answer.with]
              .filter(({ edit }) => edit === undefined)
              .map(({ patchId, member }) => placeKey({ patchId, member }))
          : [],
      ),
    );
    // A single edit of a page is compared where its page is tested.
    if (answers.every(({ edit }) => edit === undefined)) {
      const replayed = (stays: boolean) => {
        const rest = without(chain, patchIds, gone, stays);
        const never = replayCustomizationPatches(
          example.conflict as Json,
          rest.map(({ change }) => change),
          rest.map(({ index }, at) => ({
            ...origins[index]!,
            ...(at === 0 && { parent: base }),
          })),
        );
        return { rest, never };
      };
      const withStays = replayed(true);
      const { rest, never } =
        withStays.never.status === 'applied' ? withStays : replayed(false);
      assert.ok(
        never.status === 'applied',
        `${kind}: ${JSON.stringify(never).slice(0, 400)}`,
      );
      assert.ok(made.status === 'applied');
      const plain = (design: Json) =>
        rest.length ? design : { ...design, package: null };
      assert.equal(
        canonicalize(
          plain(asWithout(made.authored, never.authored, base)) as never,
        ),
        canonicalize(plain(never.authored) as never),
        `${kind}: the rest of the design is not what it is without it`,
      );
    }
  }

  // On its own version, where nothing else stands in the way: the compiler
  // takes the design without it on top of the live one, saved values and all.
  const last = chain.length - 1;
  const gone = new Map<string, UpgradePlace>();
  for (const [member, one] of membersOf(chain[last]!).entries())
    if (one.kind === kind || kind === 'changeSet') {
      const place = { patchId: patchIds[last]!, member };
      gone.set(placeKey(place), place);
      if ('cannot' in takenOffOf(one.kind)) return;
    }
  let round = 0;
  for (; round < 16; round += 1) {
    const made = stands(
      base,
      [...gone.values()].map((place) => leaves(place)),
    );
    if (made.status === 'applied') break;
    for (const { patchId, memberIndex } of [
      ...made.findings,
      ...made.blocked,
    ]) {
      const place = { patchId: patchId!, member: memberIndex! };
      gone.set(placeKey(place), place);
    }
  }
  assert.ok(round < 16, `${kind}: what rests on it does not end`);
  const compile = (
    parent: Parameters<typeof compileCustomizationCandidate>[0]['parent'],
    answers: readonly UpgradeAnswer[],
  ) => {
    const result = compileCustomizationCandidate({
      acknowledgement,
      base,
      chain,
      origins,
      parent,
      sandbox,
      upgradeReplay: true,
      ...(answers.length && {
        answers: { live: [], all: answers },
      }),
    });
    assert.ok(
      result.status === 'compiled',
      `${kind}: ${JSON.stringify(result).slice(0, 1_200)}`,
    );
    return result;
  };
  const live = compile(tip, []);
  const after = compile(
    live,
    [...gone.values()].map((place) => leaves(place)),
  );
  // Whatever holds saved values is still there: a record type of the change too,
  // with its links and fields. What nobody has any more is put away.
  const [then, now] = [live, after].map(
    ({ normalizedDefinitionBytes }) =>
      JSON.parse(new TextDecoder().decode(normalizedDefinitionBytes)) as Json,
  ) as [Json, Json];
  const made = stands(
    base,
    [...gone.values()].map((place) => leaves(place)),
  );
  assert.ok(made.status === 'applied');
  for (const [table, key] of [
    ['entities', 'entityId'],
    ['relations', 'relationId'],
    ['fields', 'fieldId'],
  ] as const) {
    const standing: ReadonlySet<unknown> = new Set(
      listed(made.authored, table).map((one) => one[key]),
    );
    for (const one of listed(then, table)) {
      const id = String(one[key]);
      if (standing.has(id) || id.includes('derived_state_field')) continue;
      assert.equal(
        listed(now, table).find((kept) => kept[key] === id)?.lifecycle,
        'retired',
        `${kind}: ${id} is not put away`,
      );
    }
  }
}

export function assertLeftOutKinds(part: 1 | 2 | 3 | 4): void {
  // CHANGE-1: an ending is no change of its own on a newer version, so nobody is
  // asked about it (`live-change.test.ts`).
  const kinds = Object.entries<ReplayCase>(changeKindCases).filter(
    ([, { noneOfItsOwn }]) => !noneOfItsOwn,
  );
  const mine = kinds.filter((_, index) => index % 4 === part - 1);
  assert.ok(mine.length > 0);
  for (const [kind, example] of mine) assertLeftOut(kind, example);
}
