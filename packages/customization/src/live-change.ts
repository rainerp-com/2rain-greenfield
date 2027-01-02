/**
 * CHANGE-1: an earlier change ends from today, or stands in another form from
 * today. What that does to the live design is worked out here, once, when it is
 * drafted: the changes that stand are played with it and without it, by the
 * replay of the upgrade, and the difference is stored in the change. It names
 * no kind: what a kind has to leave behind stands in `taken-off.ts`.
 */
import {
  canonicalizeNormalized,
  normalizeApplicationPackage,
  postingRuleCatalog,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';

import { canonicalize } from '../../canonical-model/src/index.js';
import { olderLinksProblem } from '../../canonical-model/src/older-links.js';
import {
  answerOlder,
  carryOlder,
  everyHas,
} from '../../canonical-model/src/older-may-lack.js';
import type { Json } from './apply/shared.js';
import { takenOffOf } from './change-kinds/index.js';
import { changeMemberTitle } from './change-member.js';
import { edits, namesOfGone, ofStore, onLive, toStore } from './live-edits.js';
import {
  parseCustomizationPatch,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';
import { putAway } from './put-away.js';
import { relationLabels } from './relation-labels.js';
import { plainWords, refusedWords } from './refused-words.js';
import { authoredOfStored } from './stored-design.js';
import { lessOf } from './live-less.js';
import { heldBy, type KeptAtEnd } from './taken-off.js';
import { documentsReadIt, keptAsPromised, remainsHidden } from './live-kept.js';
import { membersOf, type UpgradeAnswer } from './upgrade-answers.js';
import type { ReplayOrigin, UpgradeFinding } from './upgrade-diagnostics.js';
import { replayCustomizationPatches } from './upgrade-replay.js';
import { standingMembers, whatStands, type LiveChange } from './what-stands.js';

const list = (design: Json, table: string) => (design[table] ?? []) as Json[];
const same = (left: unknown, right: unknown) =>
  canonicalize(left as never) === canonicalize(right as never);
const NOT_THERE = 'That change is not in your live design any more.';

/** What it holds that something can have happened with, on the live design. */
export const holdsOnLive = (form: SingleCustomizationPatch): boolean => {
  const stated = takenOffOf(form.kind);
  return (
    'cannot' in stated ||
    (stated as { signed?: (patch: never) => boolean }).signed?.(
      form as never,
    ) === true ||
    heldBy(stated, form).some((held) => held === 'money' || held === 'stock')
  );
};

export interface LiveChangeInput {
  /** Every recorded change behind the live design, oldest first. */
  readonly chain: readonly CustomizationPatch[];
  readonly origins: readonly ReplayOrigin[];
  /** What the company answered to versions of ours. */
  readonly answers: readonly UpgradeAnswer[];
  /** The design before the first of them that is played, as stored; and how
   * many come before it. */
  readonly base: Json;
  readonly held: number;
  /** The design that is live now, as it is stored. */
  readonly tip: Uint8Array;
}

/** From which change on the changes have to be played: the first one that an
 * ending is about. All before it stand as they are stored. */
export function playedFrom(
  patch: LiveChange,
  chain: readonly CustomizationPatch[],
  patchIds: readonly (string | undefined)[],
): number {
  return Math.min(
    ...[...chain, patch].flatMap((change) => {
      const at =
        change.kind === 'declareLiveChange' ? patchIds.indexOf(change.of) : -1;
      return at < 0 ? [] : [at];
    }),
    chain.length,
  );
}

type Form = SingleCustomizationPatch;
type Leaves = NonNullable<LiveChange['leaves']>;

/** What a kind says ends this very change, where it has to leave something. */
const endsOf = (form: Form, design: Json): Form | null => {
  const { ends } = takenOffOf(form.kind) as {
    readonly ends?: (patch: never, design: Json) => Form | null;
  };
  return ends?.(form as never, design) ?? null;
};

/** Whether it can be asked at all, before anything is played, and what it
 * leaves behind; else the words. */
function askable(
  patch: LiveChange,
  { chain, origins, answers }: LiveChangeInput,
  live: Json,
): { readonly leaves: Leaves; readonly kept?: KeptAtEnd } | string {
  const patchIds = origins.map(({ patchId }) => patchId);
  const at = patchIds.indexOf(patch.of);
  if (at < 0) return NOT_THERE;
  const standing = standingMembers(chain, patchIds, answers);
  const all = standing[at]!;
  if (patch.member !== undefined && patch.member >= all.length)
    return 'There is no such part in that change.';
  if (patch.instead && patch.member === undefined && all.length > 1)
    return 'Say which part of that change stands in another form.';
  const parts = all.flatMap((form, member) =>
    form && (patch.member === undefined || patch.member === member)
      ? [{ form, member }]
      : [],
  );
  if (!parts.length) return NOT_THERE;
  const [first] = parts;
  if (first!.form.kind === 'declareLiveChange') {
    if (patch.instead)
      return 'An ending has no other form. Change the change that it is about.';
    const { leaves } = whatStands(chain, patchIds, answers).endings.get(at)!;
    // What stands again by this is as good as added.
    const again = membersOf(chain[patchIds.indexOf(first!.form.of)]!).filter(
      (_, member) =>
        [undefined, member].includes((first!.form as LiveChange).member),
    );
    return silent([...leaves, ...again].filter(holdsOnLive)) ?? { leaves: [] };
  }
  if (patch.instead) {
    const other = parseCustomizationPatch(patch.instead);
    if (other.status !== 'parsed' || other.patch.kind !== first!.form.kind)
      return 'Another form of a change is a change of the same kind.';
    return (
      silent([first!.form, other.patch as Form].filter(holdsOnLive)) ?? {
        leaves: [],
      }
    );
  }
  const leaves: Leaves = [];
  for (const { form, member } of parts) {
    const ends = endsOf(form, live);
    if (!ends) {
      const statement = takenOffOf(form.kind);
      if (parts.length === 1 && 'keepsAtEnd' in statement) {
        const kept = statement.keepsAtEnd?.(form);
        if (kept) return { leaves: [], kept };
      }
      const problem = silent([form].filter(holdsOnLive));
      if (problem) return problem;
      continue;
    }
    // It can name no more than a record type. Is it this one that it ends?
    const alike = (other: Form | null | undefined) => {
      const also = other && endsOf(other, live);
      return also ? same(also, ends) : false;
    };
    const later = standing
      .slice(at + 1)
      .flat()
      .findLast(alike);
    if (later)
      return `“${changeMemberTitle(later)}” came later and stands in the place of “${changeMemberTitle(form)}”. End that one.`;
    // One that stood before it stands again, where nothing has to stay.
    if (!holdsOnLive(form) && standing.slice(0, at).flat().some(alike))
      continue;
    leaves.push({ member, change: ends as unknown as Json });
  }
  if (parts.length > 1 && parts.some(({ form }) => holdsOnLive(form)))
    return 'End the parts of this change that hold money or stock one by one.';
  return { leaves };
}
const silent = ([one]: readonly Form[]): string | null =>
  one
    ? `“${changeMemberTitle(one)}” holds money, stock or a signature. What stays of it, for what happened with it, is not said yet, so it is not changed or ended here.`
    : null;

export type LiveChangeWorked =
  | { readonly patch: LiveChange }
  | {
      readonly refused: string;
      /** The replay stopped at a change that needs the design it was drafted on
       * (`replayOnStoredParents`). */
      readonly waits?: readonly UpgradeFinding[];
    };
type Refused = Extract<LiveChangeWorked, { refused: string }> & {
  /** The later part that stands on what this takes off. */
  readonly stands?: {
    readonly at: number;
    readonly member: number;
  };
};

/** The buttons that a change brought are written into it by the server, and
 * nobody sends them: another form of it goes on having them. */
function withItsButtons(
  patch: LiveChange,
  { chain, origins, answers }: LiveChangeInput,
): LiveChange {
  if (!patch.instead || 'buttons' in patch.instead) return patch;
  const patchIds = origins.map(({ patchId }) => patchId);
  const form = standingMembers(chain, patchIds, answers)[
    patchIds.indexOf(patch.of)
  ]?.[patch.member ?? 0];
  return form && 'buttons' in form
    ? { ...patch, instead: { ...patch.instead, buttons: form.buttons } }
    : patch;
}

/** The change with its difference, or in words why it is not made. */
export function workOutLiveChange(
  sent: LiveChange,
  input: LiveChangeInput,
): LiveChangeWorked {
  const patch = withItsButtons(sent, input);
  const live = authoredOfStored(input.tip);
  const may = askable(patch, input, live);
  if (typeof may === 'string') return { refused: may };
  const { chain, origins, answers, base, held, tip } = input;
  const plain = JSON.parse(new TextDecoder().decode(tip)) as StoredDesign;
  const title = (index: number, member = 0) =>
    changeMemberTitle(
      standingMembers(
        chain,
        origins.map(({ patchId }) => patchId),
        answers,
      )[index]?.[member] ??
        membersOf(chain[index]!)[member] ??
        chain[index]!,
    );
  const stood = standingWith(null, input);
  const from = (origin: ReplayOrigin, index: number) =>
    index === held ? { ...origin, parent: base } : origin;
  const play = (
    changes: readonly CustomizationPatch[],
    ending: boolean,
  ): { readonly design: Json } | Refused => {
    const made = replayCustomizationPatches(
      base,
      changes,
      [
        ...origins,
        ...(ending
          ? [{ patchId: ITSELF, differentBase: false, parent: live }]
          : []),
      ].map(from),
      undefined,
      { live: answers, all: answers, ending },
      held,
    );
    if (made.status === 'applied') {
      try {
        // What holds values is put away, as when it goes live.
        carryOlder(made.authored, live);
        putAway(made.authored, live, plain, true);
        return { design: stored(made.authored) };
      } catch (error) {
        const found = (error as { diagnostics?: readonly unknown[] })
          .diagnostics;
        return {
          refused:
            refusedWords(found ?? [], made.authored) ??
            plainWords(String((error as Error).message), {
              definition: made.authored,
            }),
        };
      }
    }
    if (
      made.findings.some(
        ({ code }) => code === 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
      )
    )
      return {
        refused:
          'What was made since cannot be made again as it was, so this cannot be worked out.',
        waits: made.findings,
      };
    const resting = [...made.findings, ...made.blocked]
      .toSorted(
        (left, right) => (right.patchIndex ?? 0) - (left.patchIndex ?? 0),
      )
      .find(({ patchIndex }) => patchIndex !== undefined);
    const it =
      resting && resting.patchIndex! < chain.length
        ? `“${title(resting.patchIndex!, resting.memberIndex)}”`
        : null;
    const stands = resting && {
      at: resting.patchIndex!,
      member: resting.memberIndex ?? 0,
    };
    if (it && ending && stands && !stood[stands.at]?.[stands.member])
      return {
        refused: `${it} cannot be there again: what it is about is not in your live design. Bring that back first.`,
      };
    return {
      ...(it && ending && { stands: stands! }),
      refused: !it
        ? 'It cannot be made in this form on your live design.'
        : ending
          ? resting!.patchIndex === origins.findIndex(isIt)
            ? `This form does not fit: ${plainWords(observedIn(made.findings), { definition: live })}`
            : `${it} came later and stands on what this takes off. End that first.`
          : `${it} cannot be made again as it was, so what stands on it cannot be worked out.`,
    };
  };
  const isIt = ({ patchId }: ReplayOrigin) => patchId === patch.of;
  let asked: LiveChange = {
    ...patch,
    ...(may.leaves.length && { leaves: may.leaves }),
    difference: [],
  };
  const now = play(chain, false);
  if ('refused' in now) return now;
  let next = play([...chain, asked], true);
  // What stands on it goes with it, the last one first: as a whole, or only as
  // far as it speaks of what goes. Another form takes nothing along.
  for (
    let more = withIt(asked, next, input);
    more;
    more = withIt(asked, next, input)
  ) {
    if ('refused' in more) return more;
    asked = more;
    next = play([...chain, asked], true);
  }
  if ('refused' in next) return { refused: next.refused };
  const again = same(now.design, live)
    ? next.design
    : onLive(live, edits(now.design, next.design), true)!;

  // Recheck the actual result after replay and all the later changes.
  if (may.kept && !keptAsPromised(may.kept, live, again))
    return {
      refused:
        'A different rule would take its place or the records would lose a field. Check what changed before ending this.',
    };
  if (may.kept && documentsReadIt(may.kept, again))
    return {
      refused:
        'Papers that are issued or posted take an amount from this calculation. Keep it, so that what their amounts were worked out from cannot change.',
    };
  if (may.kept && !remainsHidden(may.kept, live, again))
    return {
      refused:
        'A saved value could reveal a hidden field. Keep the saved value hidden from the same people before ending this rule.',
    };
  const proposed = plainOf(again);
  if (postingPathChanged(plain, proposed))
    return {
      refused:
        'Keep the same stages for the step that posts and for any step that reverses it. Keep the line table that supplied the original amounts. Records already posted must stay at their stage until they are reversed.',
    };
  const naming = namesOfGone(plain, proposed);
  if (naming.length)
    return {
      refused: `Something else still names what this takes off: ${[...new Set(naming.map(({ row, table }) => String(row.label ?? row.message ?? table)))].slice(0, 5).join(', ')}. Take that off first.`,
    };
  const old = patch.old ?? oldAnswer(asked, input);
  const come = newMusts(live, again);
  // Said again of a must that stands: another answer for it.
  const musts =
    come.length || !patch.old || !patch.instead
      ? come
      : answeredMusts(asked, input, live);
  if (musts.length && !old)
    return {
      refused: `Records are there already that may have nothing in ${musts.map(({ label }) => `“${label}”`).join(', ')}. Say what is asked of them: nothing, or that it is filled in when one is edited next; or that every one has it, which is counted.`,
    };
  if (old) answerOlder(again, old, new Set(musts.map(({ id }) => id)));

  const stuck = olderLinksProblem(again, relationLabels(again));
  if (stuck) return { refused: stuck.message };

  // A later change wrote over all of it: it ends, and that one stands. But what
  // made no difference where it was made is not said to have ended.
  const nothing = same(again, live) ? madeNothing(asked, input) : null;
  if (nothing) return { refused: nothing };

  const difference = toStore(edits(live, again));
  const put = onLive(live, ofStore(difference) ?? []);
  if (!put || !same(put, again))
    throw new TypeError('the difference does not give the design back');
  const { old: _old, ...rest } = asked;
  void _old;
  return {
    patch: {
      ...rest,
      names: namesOf(asked, input),
      ...(musts.length && old && { old }),
      difference: difference as NonNullable<LiveChange['difference']>,
    },
  };
}
/** As many as can go with one change. */
const MOST_WITH = 64;
/** The change with one more part that goes with it, or stays without it; null:
 * nothing more has to. */
function withIt(
  asked: LiveChange,
  next: { readonly design: Json } | Refused,
  input: LiveChangeInput,
): LiveChange | { readonly refused: string } | null {
  if (!('refused' in next) || !next.stands || asked.instead) return null;
  const { at, member } = next.stands;
  const patchIds = input.origins.map(({ patchId }) => patchId);
  const of = patchIds[at]!;
  const there = asked.with ?? [];
  const known = there.find((one) => one.of === of && one.member === member);
  const form = standingWith(null, input)[at]![member]!;
  const title = `“${changeMemberTitle(form)}”`;
  // It is the part itself that cannot be left out, or it went already.
  if (of === asked.of || (known && !known.instead)) return null;
  if (holdsOnLive(form))
    return {
      refused: `${title} came later, stands on what this takes off, and holds money, stock or a signature. So it does not go along. End that first.`,
    };
  if (there.length >= MOST_WITH)
    return {
      refused:
        'So many later changes stand on this that they do not go in one. End the later ones first.',
    };
  const less = known ? null : lessOf(form, () => goneWith(asked, input));
  return {
    ...asked,
    with: [
      ...there.filter((one) => one !== known),
      { of, member, ...(less && { instead: less as unknown as Json }) },
    ],
  };
}

/** The IDs that are in the design where the change was made, and not any more
 * without it. */
function goneWith(
  asked: LiveChange,
  input: LiveChangeInput,
): ReadonlySet<string> {
  const at = input.origins.findIndex(({ patchId }) => patchId === asked.of);
  const made = madeUpTo(input);
  const [now, next] = [
    standingWith(null, input),
    standingWith(asked, input),
  ].map(
    (stands) =>
      new Set(
        JSON.stringify(made(stands, at + 1) ?? {}).match(
          /[a-z][\w.-]*:[\w-]+\.[\w./:-]+/gu,
        ),
      ),
  ) as [Set<string>, Set<string>];
  return new Set([...now].filter((id) => !next.has(id)));
}

/** What the ending of a change like that does. */
const TURNED = {
  ends: 'back',
  back: 'ends',
  other: 'before',
  before: 'other',
} as const;
/** What people call it, and what goes with it. */
function namesOf(
  asked: LiveChange,
  input: LiveChangeInput,
): NonNullable<LiveChange['names']> {
  const stood = standingWith(null, input);
  const patchIds = input.origins.map(({ patchId }) => patchId);
  const short = (words: string) => words.slice(0, 400);
  const called = (of: string, member?: number): string => {
    const at = patchIds.indexOf(of);
    const recorded = input.chain[at]!;
    const parts = stood[at]!.filter(
      (one, number) => one && (member === undefined || member === number),
    );
    const one = (parts.length === 1 && parts[0]) || null;
    return recorded.kind === 'declareLiveChange'
      ? (recorded.names?.of ?? changeMemberTitle(recorded))
      : one
        ? changeMemberTitle(one)
        : parts.map((part) => changeMemberTitle(part!)).join(', ');
  };
  const about = input.chain[patchIds.indexOf(asked.of)]!;
  return {
    of: short(called(asked.of, asked.member)),
    does: asked.instead
      ? 'other'
      : about.kind === 'declareLiveChange'
        ? TURNED[about.names?.does ?? (about.instead ? 'other' : 'ends')]
        : 'ends',
    ...(asked.with && {
      with: asked.with.map(({ of, member }) => short(called(of, member))),
    }),
  };
}

/** What the design said to it, where it said it in words. */
const observedIn = (findings: readonly UpgradeFinding[]): string =>
  (findings
    .map(({ observed }) => observed)
    .find((one) => typeof one === 'string' && one.includes(' ')) as
    string | undefined) ??
  'it makes other parts than the ones that hold what is saved, or one that is there already.';
const ITSELF = '00000000-0000-4000-8000-000000000000';

/** A design as it is stored, and as the next change is made on it. */
const bytesOf = (design: Json) =>
  canonicalizeNormalized(normalizeApplicationPackage(design));
const stored = (design: Json): Json =>
  authoredOfStored(new TextEncoder().encode(bytesOf(design)));
type StoredDesign = Json & VersionedNormalizedApplicationPackage;
const plainOf = (design: Json) => JSON.parse(bytesOf(design)) as StoredDesign;

// Action IDs follow their names. Retaining both names can still leave
// the reverse action starting from the wrong stage. Keep the endpoints
// the posting kernel reads, including those of an ended rule.
function postingPathChanged(
  before: StoredDesign,
  after: StoredDesign,
): boolean {
  const prior = postingRuleCatalog(before)?.rules;
  if (!prior?.length) return false;
  const next = postingRuleCatalog(after)?.rules ?? [];
  return prior.some((rule) => {
    const kept = next.find(
      (one) =>
        one.ruleId === rule.ruleId && one.sourceTypeId === rule.sourceTypeId,
    );
    return (
      !kept ||
      (rule.switchedOn !== undefined &&
        rule.lines !== null &&
        !same(kept.lines, rule.lines)) ||
      kept.stateFieldId !== rule.stateFieldId ||
      !same(kept.post, rule.post) ||
      !same(kept.reverse, rule.reverse)
    );
  });
}

type Standing = ReturnType<typeof standingMembers>;
/** What stands with the change that is asked for. */
const standingWith = (
  asked: LiveChange | null,
  { chain, origins, answers }: LiveChangeInput,
): Standing =>
  standingMembers(
    asked ? [...chain, asked] : chain,
    [...origins.map(({ patchId }) => patchId), ITSELF],
    answers,
  );

/** The design made of the changes up to one of them, as they stand; null: they
 * cannot be made so. */
const madeUpTo =
  ({ chain, origins, base, held }: LiveChangeInput) =>
  (stands: Standing, last: number): Json | null => {
    if (last <= held) return base;
    const made = replayCustomizationPatches(
      base,
      chain.slice(0, last),
      origins.map((origin, index) =>
        index === held ? { ...origin, parent: base } : origin,
      ),
      undefined,
      {
        live: [],
        over: true,
        all: stands.slice(0, last).flatMap((of, index) =>
          of.flatMap((one, member): UpgradeAnswer[] =>
            same(one, membersOf(chain[index]!)[member])
              ? []
              : [
                  {
                    patchId: String(origins[index]!.patchId),
                    member,
                    findings: [
                      {
                        code: 'ENDED',
                        subject: String(origins[index]!.patchId),
                      },
                    ],
                    from: '0'.repeat(64),
                    answer: one
                      ? { do: 'change', to: one as Json }
                      : { do: 'leaveOut', with: [] },
                  },
                ],
          ),
        ),
      },
      held,
    );
    return made.status === 'applied' ? stored(made.authored) : null;
  };

/** In words, where what it is about is no other thing at its own place. */
function madeNothing(asked: LiveChange, input: LiveChangeInput): string | null {
  const now = standingWith(null, input);
  const next = standingWith(asked, input);
  const at = now.findIndex(
    (of, index) =>
      input.chain[index]!.kind !== 'declareLiveChange' &&
      !same(of, next[index]),
  );
  if (at < 0)
    return asked.instead
      ? 'In this form it does what it does today.'
      : 'What this is about ended by another change since, so nothing changes by this.';
  // Both are made up to there, and not one change further.
  const made = madeUpTo(input);
  const [today, then] = [made(now, at + 1), made(next, at + 1)];
  // What an ending left behind can stop both: that says nothing of this one.
  if (!today || !then || !same(today, then)) return null;
  // It made something, and all of it stays: a choice that a record can have.
  const never = next.with(
    at,
    next[at]!.map(() => null),
  );
  if (!asked.instead && !same(made(never, at), made(next, at + 1)))
    return 'A record can have what this added, so it stays. Give it another name instead.';
  return asked.instead
    ? 'In this form it does what it does today.'
    : 'It wrote nothing into your design, so there is nothing of it to end here. Take it off where it was made.';
}

/** What was said about old records when the form that stands again was made: of
 * the part that this very ending is about, and of no other. */
function oldAnswer(
  asked: LiveChange,
  { chain, origins, answers }: LiveChangeInput,
): LiveChange['old'] {
  const patchIds = [...origins.map(({ patchId }) => patchId), ITSELF];
  const { endings, forms } = whatStands([...chain, asked], patchIds, answers);
  const before = whatStands(chain, patchIds, answers).forms;
  for (const [place, { at }] of forms) {
    if (before.get(place)?.at === at) continue;
    const said = chain[at];
    if (said?.kind === 'declareLiveChange' && endings.get(at)?.stands)
      return said.old;
  }
  return undefined;
}

interface Must {
  readonly id: string;
  readonly label: string;
}
const MUSTS = [
  ['fields', 'fieldId', 'entity'],
  ['relations', 'relationId', 'sourceEntity'],
] as const;
/** The boxes and links that every record has to have from now on, and that a
 * record of today may not have. */
function newMusts(live: Json, next: Json): readonly Must[] {
  const standing = new Set(
    list(live, 'entities')
      .filter(({ lifecycle }) => lifecycle !== 'retired')
      .map(({ entityId }) => entityId),
  );
  const links = relationLabels(next);
  return MUSTS.flatMap(([table, key, owner]) =>
    list(next, table).flatMap((row) => {
      const was = list(live, table).find((one) => one[key] === row[key]);
      const id = String(row[key]);
      return was &&
        row.lifecycle !== 'retired' &&
        everyHas(row) &&
        (was.lifecycle === 'retired' || !everyHas(was)) &&
        // Of a type that was put away no record was made without it.
        standing.has((row[owner] as { targetId?: unknown }).targetId)
        ? [{ id, label: String(row.label ?? links(id)) }]
        : [];
    }),
  );
}

/** Those that older records may lack until now, and that the change itself says
 * again: what it says of the older ones is another answer. */
function answeredMusts(asked: LiveChange, input: LiveChangeInput, live: Json) {
  const at = input.origins.findIndex(({ patchId }) => patchId === asked.of);
  const made = madeUpTo(input);
  const next = standingWith(asked, input);
  const without = next.with(
    at,
    next[at]!.map((form, member) =>
      member === (asked.member ?? 0) ? null : form,
    ),
  );
  const [plain, others] = [next, without].map((stands) => made(stands, at + 1));
  const links = relationLabels(live);
  return MUSTS.flatMap(([table, key]): readonly Must[] => {
    const rest = new Set(list(others ?? {}, table).map((row) => row[key]));
    const says = new Set(
      list(plain ?? {}, table)
        .filter((row) => everyHas(row) && !rest.has(row[key]))
        .map((row) => row[key]),
    );
    return list(live, table)
      .filter(
        (row) =>
          row.olderMayLack !== undefined &&
          row.lifecycle !== 'retired' &&
          says.has(row[key]),
      )
      .map((row) => {
        const id = String(row[key]);
        return { id, label: String(row.label ?? links(id)) };
      });
  });
}
