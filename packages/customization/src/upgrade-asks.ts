/**
 * UPGRADE-REPAIR-1: what a company is asked when a newer version of ours does
 * not fit its changes. It runs in the isolated worker, beside the replay, and
 * is worked out the same way twice: to ask, and to see that what was answered
 * is what was asked. So a row that says more, less or something else than the
 * page did makes no design.
 */
import { createHash } from 'node:crypto';

import {
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';

import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import { changeMemberTitle } from './change-member.js';
import { takenOffOf } from './change-kinds/index.js';
import { heldBy, type Held } from './taken-off.js';
import {
  choicesThatStay,
  designLoss,
  OUTCOME_WORDS,
  partsThatGoOn,
  partsThatStop,
  storedThatGoes,
  type DesignLoss,
  type PartThatRuns,
} from './design-loss.js';
import { editInWords } from './layout-revision.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';
import {
  answered,
  answeredMembers,
  answersFindings,
  membersOf,
  placeKey,
  placeOf,
  type UpgradeAnswer,
  type UpgradePlace,
  withAnswers,
} from './upgrade-answers.js';
import type {
  BlockedEdit,
  ReplayOrigin,
  UpgradeFinding,
} from './upgrade-diagnostics.js';
import {
  replayCustomizationPatches,
  type ReplayAnswers,
} from './upgrade-replay.js';
import { isAnswerable } from './upgrade-stands.js';

type Design = Readonly<Record<string, unknown>>;

export interface AskedPart {
  readonly place: UpgradePlace;
  /** The change in the company's own words. */
  readonly title: string;
}
export interface UpgradeAsk extends AskedPart {
  readonly findings: readonly UpgradeFinding[];
  /** The change as it stands today; another of its kind can stand in its
   * place. */
  readonly change: SingleCustomizationPatch;
  readonly leaveOut:
    | { readonly cannot: string }
    | {
        /** What rests on it and goes with it. */
        readonly with: readonly AskedPart[];
        /** What becomes of it, and what is lost, in words. */
        readonly words: readonly string[];
        /** It lets somebody do more, or something is checked less. */
        readonly decides: boolean;
        /** Musts that stay while what filled them in goes, by their names. */
        readonly asksMore: readonly string[];
        /** The digest of the words, where they have to have been read. It is
         * asked of whoever answers and stands in no row: we may word it anew. */
        readonly said?: string;
        /** What can be under way in it, to be counted. */
        readonly stops: readonly PartThatRuns[];
        /** What can be under way in it and be ended as before. */
        readonly goesOn: readonly PartThatRuns[];
        /** The fields that are put away with what is saved in them. */
        readonly stored: ReturnType<typeof storedThatGoes>;
      };
}

export interface AskInput {
  readonly base: Design;
  /** The shipped version the live design stands on. */
  readonly retained: Design;
  readonly chain: readonly CustomizationPatch[];
  readonly origins: readonly ReplayOrigin[];
  readonly activeRoleKeys?: readonly string[] | undefined;
  readonly live: readonly UpgradeAnswer[];
}

/** A record type that has no stages any more: what comes of those it has. */
function stagesThatGo(
  live: VersionedNormalizedApplicationPackage,
  without: VersionedNormalizedApplicationPackage,
): string[] {
  const still = new Set(
    without.stateMachines.map(({ machineId }) => machineId),
  );
  return live.stateMachines.flatMap((machine) => {
    const type = without.entities.find(
      ({ entityId, lifecycle }) =>
        entityId === machine.entity.targetId && lifecycle !== 'retired',
    );
    const first = machine.states.find(
      ({ stateId }) => stateId === machine.initialState.targetId,
    );
    return type && first && !still.has(machine.machineId)
      ? [
          `If “${type.label}” gets stages again later, the ones it has now come back with them, and a new record starts at “${first.label}”.`,
        ]
      : [];
  });
}

const HELD_WORDS: Readonly<Record<Held, string>> = Object.freeze({
  right: 'Without it, somebody may be able to do more than today.',
  check: 'Without it, something is not checked any more.',
  money: 'Without it, amounts or entries in the books may come out otherwise.',
  stock: 'Without it, stock may be moved or counted otherwise.',
});

/** What a change is about that only rests on another one: no part by itself. */
const RESTS = 'rests-on-another-change';

const leaving = (
  place: UpgradePlace,
  also: readonly UpgradePlace[] = [],
): UpgradeAnswer => ({
  ...place,
  findings: [{ code: 'ASKED', subject: 'ASKED' }],
  from: '0'.repeat(64),
  answer: { do: 'leaveOut', with: [...also] },
});

const wordsDigest = (place: UpgradePlace, words: readonly string[]): string =>
  createHash('sha256').update(canonicalize({ place, words })).digest('hex');

/** Null: something in it is a fault of ours, and nobody is asked anything. */
export function upgradeAsks(input: AskInput): readonly UpgradeAsk[] | null {
  const answers = (now: readonly UpgradeAnswer[]): ReplayAnswers => ({
    live: input.live,
    all: withAnswers(input.live, now),
  });
  const replay = (now: readonly UpgradeAnswer[]) =>
    replayCustomizationPatches(
      input.base,
      input.chain,
      input.origins,
      input.activeRoleKeys,
      answers(now),
    );
  // As it stands today: with what was put in its place in a version before.
  const members = answeredMembers(
    input.chain,
    input.origins.map(({ patchId }) => patchId),
    answered(input.live),
  );
  const standing = (place: UpgradePlace) => {
    const index = input.origins.findIndex(
      ({ patchId }) => patchId === place.patchId,
    );
    return (
      members[index]![place.member] ??
      membersOf(input.chain[index]!)[place.member]!
    );
  };
  /** What goes of a place: of a page only the one edit, judged by itself. */
  const leaves = (place: UpgradePlace) => {
    const change = standing(place);
    return place.edit === undefined || !('edits' in change)
      ? change
      : ({
          ...change,
          edits: change.edits.slice(place.edit, place.edit + 1),
        } as SingleCustomizationPatch);
  };
  const at = (found: UpgradeFinding | BlockedEdit) =>
    placeOf(
      found,
      found.patchId === undefined
        ? undefined
        : standing({ patchId: found.patchId, member: found.memberIndex ?? 0 }),
    );

  const groups = new Map<string, Group>();
  // One after the other, until nothing is left that does not fit. A change that
  // only waited for another is asked about as soon as that one is out of the way.
  for (let rounds = input.chain.length * 64; ; rounds -= 1) {
    const made = replay(
      [...groups.values()].map((group) => leaving(group.place, group.with)),
    );
    if (made.status === 'applied') break;
    if (!made.findings.every(isAnswerable)) return null;
    const known = groups.size;
    // Without a finding only what rests on something is left, and was not found
    // where the design stands: it is asked about by itself.
    for (const found of made.findings.length ? made.findings : made.blocked) {
      const place = at(found)!;
      const finding: UpgradeFinding =
        'code' in found
          ? found
          : {
              ...found,
              code: 'RETIRED_TARGET',
              subject: RESTS,
              expected: null,
              observed: null,
            };
      const group = groups.get(placeKey(place));
      if (group && !group.settled) group.findings.push(finding);
      else if (!group)
        groups.set(placeKey(place), {
          place,
          findings: [finding],
          with: [],
          without: null,
          settled: false,
        });
    }
    // Nothing new, and still it does not fit: no answer of theirs makes it.
    if (groups.size === known || rounds === 0) return null;
    for (const group of groups.values())
      if (!group.settled) settle(input, group, at);
  }

  const live = liveDesign(input);
  const title = (place: UpgradePlace): string => {
    const change = standing(place);
    const words = changeMemberTitle(change);
    const type = [live, input.base]
      .flatMap((design) => typeNamedIn(change, design) ?? [])
      .find((label) => !words.includes(`“${label}”`));
    const named = type ? `${words} (${type})` : words;
    if (place.edit === undefined) return named;
    const { edits } = change as { readonly edits?: readonly unknown[] };
    return `${named}: ${editInWords(edits?.[place.edit], [live, input.base])}`;
  };
  // In the order the company made them.
  const order = new Map(
    input.origins.map(({ patchId }, index) => [patchId, index]),
  );
  const inOrder = [...groups.values()].sort(
    ({ place: left }, { place: right }) =>
      order.get(left.patchId)! - order.get(right.patchId)! ||
      left.member - right.member ||
      (left.edit ?? 0) - (right.edit ?? 0),
  );
  return inOrder.map((group) => {
    const { place, findings, with: also } = group;
    const change = standing(place);
    // An edit of a page is no change of its own: only what is arranged goes.
    const parts = [place, ...also];
    const stated = parts.map((part) =>
      takenOffOf(
        standing(part).kind as Exclude<CustomizationPatch['kind'], 'changeSet'>,
      ),
    );
    const cannot =
      stated.find((one) => 'cannot' in one) ??
      (group.without && neverFilled(live, group.without));
    return {
      place,
      title: title(place),
      findings,
      change,
      leaveOut:
        cannot && 'cannot' in cannot
          ? { cannot: cannot.cannot }
          : told(live, group, stated, parts.map(leaves), title),
    };
  });
}

/** A must that no two records may share: its column takes no empty value, so
 * put away it would stop every new record of its type. */
function neverFilled(
  live: VersionedNormalizedApplicationPackage,
  without: VersionedNormalizedApplicationPackage,
): { readonly cannot: string } | null {
  const types = new Set(
    without.entities
      .filter(({ lifecycle }) => lifecycle !== 'retired')
      .map(({ entityId }) => String(entityId)),
  );
  const still = new Set(without.fields.map(({ fieldId }) => String(fieldId)));
  const field = live.fields.find(
    (one) =>
      !still.has(String(one.fieldId)) &&
      types.has(String(one.entity.targetId)) &&
      one.presence === 'required' &&
      one.businessKey &&
      one.businessKey !== 'none',
  );
  return field
    ? {
        cannot: `Every record has its own “${field.label}”, and without it no new one could be saved. Change it to fit instead.`,
      }
    : null;
}

/** The record type a change speaks of first, by its name: two changes of one
 * sort are told apart by it. */
function typeNamedIn(change: unknown, design: unknown): string | undefined {
  const {
    entities = [],
    surfaces = [],
    queries = [],
  } = design as Record<
    string,
    readonly Readonly<Record<string, unknown>>[] | undefined
  >;
  const label = (id: unknown) =>
    entities.find(({ entityId }) => entityId === id)?.label as
      string | undefined;
  const said = Object.values(change as object).flatMap((value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.values(value as object)
      : [value],
  );
  for (const value of said) {
    if (typeof value !== 'string') continue;
    const page = surfaces.find(({ surfaceId }) => surfaceId === value);
    const read = queries.find(
      ({ queryId }) =>
        queryId ===
        (page?.dataSource as { readonly targetId?: string } | undefined)
          ?.targetId,
    );
    const found =
      label(value) ??
      label(
        (read?.sourceEntity as { readonly targetId?: string } | undefined)
          ?.targetId,
      );
    if (found) return found;
  }
  return undefined;
}

interface Group {
  readonly place: UpgradePlace;
  readonly findings: UpgradeFinding[];
  readonly with: UpgradePlace[];
  /** The live design without it and without what rests on it. */
  without: VersionedNormalizedApplicationPackage | null;
  settled: boolean;
}

/** What rests on a change is found where the design stands today, on its own
 * version: there nothing else can be the reason that it does not fit. */
function settle(
  input: AskInput,
  group: Group,
  at: (found: UpgradeFinding | BlockedEdit) => UpgradePlace | null,
): void {
  group.settled = true;
  const known = new Set([placeKey(group.place)]);
  for (;;) {
    const made = onRetained(input, [leaving(group.place, group.with)]);
    if (made.status === 'applied') {
      group.without = normalized(made.authored);
      return;
    }
    const more = [...made.findings, ...made.blocked].flatMap((found) => {
      const place = at(found);
      return place && !known.has(placeKey(place)) ? [place] : [];
    });
    if (!more.length) return;
    for (const place of more)
      if (!known.has(placeKey(place))) {
        known.add(placeKey(place));
        group.with.push(place);
      }
  }
}

/** The design as it stands today, made on its own version. */
function liveDesign(input: AskInput): VersionedNormalizedApplicationPackage {
  const made = onRetained(input, []);
  const design = made.status === 'applied' ? normalized(made.authored) : null;
  if (!design)
    throw new TypeError('the live design does not stand on its own version');
  return design;
}
function normalized(authored: Design) {
  try {
    return normalizeApplicationPackage(authored);
  } catch {
    return null;
  }
}
const onRetained = (input: AskInput, now: readonly UpgradeAnswer[]) =>
  replayCustomizationPatches(
    input.retained,
    input.chain,
    input.origins,
    undefined,
    {
      live: input.live,
      all: withAnswers(input.live, now),
    },
  );

function told(
  live: VersionedNormalizedApplicationPackage,
  { place, without, with: also }: Group,
  stated: readonly ReturnType<typeof takenOffOf>[],
  changes: readonly SingleCustomizationPatch[],
  title: (place: UpgradePlace) => string,
): Exclude<UpgradeAsk['leaveOut'], { cannot: string }> {
  const loss: DesignLoss | null = without && designLoss(live, without);
  const held = new Set(
    stated.flatMap((one, index) => heldBy(one, changes[index]!)),
  );
  const decides = !loss || loss.decides || held.size > 0;
  const must = new Map(
    (without?.fields ?? []).flatMap(
      ({ fieldId, label, presence, lifecycle }) =>
        presence === 'required' && lifecycle !== 'retired'
          ? [[String(fieldId), String(label)] as const]
          : [],
    ),
  );
  const asksMore = stated.flatMap((one, index) =>
    'cannot' in one || !one.fills
      ? []
      : one.fills(changes[index]!).flatMap((id) => must.get(id) ?? []),
  );
  const words = [
    loss
      ? OUTCOME_WORDS[loss.outcome]
      : 'What is lost without it could not be worked out. Look at the change before you leave it out.',
    ...(loss?.lines ?? []),
    ...(without
      ? changes
          .flatMap((change) => choicesThatStay(change, without))
          .map(
            (label) =>
              `“${label}” stays, for records can stand at it, and it can still be picked.`,
          )
      : []),
    ...(decides ? [...held].map((one) => HELD_WORDS[one]) : []),
    ...(without ? stagesThatGo(live, without) : []),
    ...asksMore.map(
      (label) =>
        `“${label}” still has to be filled in, and nothing fills it in by itself any more: whoever saves a record types it.`,
    ),
  ];
  return {
    with: also.map((one) => ({ place: one, title: title(one) })),
    words,
    decides,
    asksMore,
    ...(decides && { said: wordsDigest(place, words) }),
    stops: without ? partsThatStop(live, without) : [],
    goesOn: without ? partsThatGoOn(live, without) : [],
    stored: without ? storedThatGoes(live, without) : [],
  };
}

/** Why an answer is not one of what was asked; null: it is. */
export function answerProblem(
  answer: UpgradeAnswer,
  asks: readonly UpgradeAsk[],
): { readonly code: string; readonly message: string } | null {
  const ask = asks.find(({ place }) => placeKey(place) === placeKey(answer));
  if (!ask || !answersFindings(answer, ask.findings))
    return {
      code: 'CUSTOMIZE_ANSWER_NOT_ASKED',
      message:
        'This was not asked, or it is asked otherwise by now. Open the page again and answer what stands there.',
    };
  const { leaveOut, title } = ask;
  if (answer.answer.do === 'change')
    return answer.answer.to.kind === ask.change.kind
      ? null
      : {
          code: 'CUSTOMIZE_ANSWER_OTHER_KIND',
          message: `“${title}” can only be changed into another change of the same kind.`,
        };
  if ('cannot' in leaveOut)
    return {
      code: 'CUSTOMIZE_ANSWER_CANNOT_LEAVE_OUT',
      message: `${title}: ${leaveOut.cannot}`,
    };
  const keys = (parts: readonly UpgradePlace[]) => parts.map(placeKey).sort();
  if (
    canonicalize(keys(answer.answer.with)) !==
    canonicalize(keys(leaveOut.with.map(({ place }) => place)))
  )
    return {
      code: 'CUSTOMIZE_ANSWER_DEPENDENTS',
      message: `${title}: what goes with it is not what was listed. Open the page again and read what rests on it.`,
    };
  return null;
}
