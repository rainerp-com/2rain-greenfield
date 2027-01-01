/**
 * CHANGE-1: what stands of a company's changes after some of them were ended,
 * or given another form, by later ones. It is worked out from the last change
 * back, once and here: the list of changes, a new ending, the upgrade and the
 * check of a set-up all ask this. It names no kind of change but the general
 * one, and takes the changes and nothing else.
 */
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';
import {
  answered,
  answeredMembers,
  answersKnownTo,
  membersOf,
  placeKey,
  type UpgradeAnswer,
  type UpgradePlace,
} from './upgrade-answers.js';

export type LiveChange = Extract<
  SingleCustomizationPatch,
  { kind: 'declareLiveChange' }
>;
type Form = SingleCustomizationPatch;

export interface Stands {
  /** The same said as answers, for the replay: without what ended, and with the
   * other form in its place. Those of the company to a version of ours are
   * among them; where both speak of one part the later one counts. */
  readonly answers: readonly UpgradeAnswer[];
  /** By the number of an ending in the chain: whether it still stands, and the
   * change that stands in its place where what happened needs one. */
  readonly endings: ReadonlyMap<
    number,
    { readonly stands: boolean; readonly leaves: readonly Form[] }
  >;
  /** The parts that an ending took off, by `placeKey`. */
  readonly ended: ReadonlySet<string>;
  /** Those that ended and leave something behind: they are still made, and
   * the change that ends them after them. */
  readonly left: ReadonlySet<string>;
  /** Of a part that stands in another form: which ending says so, by its number,
   * and what stood there until then; null: nothing did. */
  readonly forms: ReadonlyMap<
    string,
    { readonly at: number; readonly stood: Form | null }
  >;
}

/** What an ending leaves behind of one part. */
interface Leaf {
  readonly key: string;
  readonly form: Form;
}
type Ending = { readonly index: number; readonly change: LiveChange };

export function whatStands(
  chain: readonly CustomizationPatch[],
  patchIds: readonly (string | undefined)[],
  given: readonly UpgradeAnswer[] = [],
): Stands {
  const endings = chain.flatMap((change, index): Ending[] =>
    change.kind === 'declareLiveChange' ? [{ index, change }] : [],
  );
  if (!endings.length)
    return {
      answers: given,
      endings: new Map(),
      ended: new Set(),
      left: new Set(),
      forms: new Map(),
    };
  const numbers = new Map(patchIds.map((patchId, index) => [patchId, index]));
  const recorded = (place: UpgradePlace) =>
    membersOf(chain[numbers.get(place.patchId)!]!)[place.member]!;
  const whole = given.filter(({ edit }) => edit === undefined);
  const upgrades = [
    ...new Set(
      whole.flatMap((one) => [
        one.changes ?? chain.length,
        ...(one.earlier ?? []).map(({ changes }) => changes ?? 0),
      ]),
    ),
  ];

  /** The parts that a change says something of: those it is about, and those
   * that go with them. */
  const partsSaid = ({ of, member, instead, with: more = [] }: LiveChange) =>
    [
      { of, member, instead, own: true },
      ...more.map((one) => ({ ...one, own: false })),
    ].flatMap((said) => {
      const at = numbers.get(said.of);
      return (at === undefined ? [] : membersOf(chain[at]!)).flatMap(
        (one, number) =>
          said.member === undefined || said.member === number
            ? [{ ...said, member: number, one }]
            : [],
      );
    });

  /** Each part that is not as it was recorded, when there were `count`
   * changes; and what each ending leaves behind. */
  const at = (count: number) => {
    // From the last one back: one that a later one ended says nothing.
    const off = new Set<number>();
    const made = endings.filter(({ index }) => index < count);
    for (const { index, change } of made.toReversed())
      if (!off.has(index)) off.add(numbers.get(change.of) ?? -1);
    const parts = new Map<string, Form | null>();
    const leaves = new Map<number, readonly Leaf[]>();
    const behind = new Set<string>();
    const forms = new Map<string, { at: number; stood: Form | null }>();
    const answersOf = (from: number) => {
      for (const one of whole) {
        if ((one.changes ?? chain.length) === from)
          parts.set(
            placeKey(one),
            one.answer.do === 'change' ? (one.answer.to as Form) : null,
          );
        for (const { changes = 0, to } of one.earlier ?? [])
          if (changes === from) parts.set(placeKey(one), to as Form);
      }
    };
    // An answer to a version of ours comes behind the last change before it.
    let next = 0;
    const until = (index: number) => {
      for (; next <= index; next += 1)
        if (upgrades.includes(next)) answersOf(next);
    };
    for (const { index, change } of made) {
      until(index);
      if (off.has(index)) {
        leaves.set(index, []);
        continue;
      }
      const left: Leaf[] = [];
      for (const { of: patchId, member, one, instead, own } of partsSaid(
        change,
      )) {
        const key = placeKey({ patchId, member });
        const stood = parts.has(key) ? parts.get(key)! : one;
        // An ending that ends is dealt with above.
        if (one.kind === 'declareLiveChange') continue;
        if (instead) {
          // The last thing that is said about a part counts, also where an
          // ending before it stands again.
          parts.set(key, instead as Form);
          forms.set(key, { at: index, stood });
          behind.delete(key);
          for (const [earlier, of] of leaves)
            leaves.set(
              earlier,
              of.filter((leaf) => leaf.key !== key),
            );
          continue;
        }
        if (stood === null || behind.has(key)) continue;
        const ends = own && change.leaves?.find((of) => of.member === member);
        if (ends) {
          left.push({ key, form: ends.change as Form });
          behind.add(key);
        } else {
          parts.set(key, null);
          forms.delete(key);
        }
      }
      leaves.set(index, left);
    }
    until(count);
    return { off, parts, leaves, behind, forms };
  };

  const now = at(chain.length);
  // What was called what, and when: a later change speaks of a part as it was
  // then (`answeredMembers`).
  const stages = new Map<
    string,
    { readonly at: number; readonly to: Form | null }[]
  >();
  const about = new Set<string>();
  let before: ReadonlyMap<string, Form | null> = new Map();
  for (const count of [
    ...new Set([...upgrades, ...endings.map(({ index }) => index + 1)]),
  ].sort((left, right) => left - right)) {
    const { parts } = count === chain.length ? now : at(count);
    const ending = chain[count - 1]?.kind === 'declareLiveChange';
    for (const key of new Set([...before.keys(), ...parts.keys()])) {
      const [was, is] = [before, parts].map((of) =>
        of.has(key) ? of.get(key)! : undefined,
      );
      if (was === is) continue;
      if (ending) about.add(key);
      const [patchId, member] = key.split('/') as [string, string];
      stages.set(key, [
        ...(stages.get(key) ?? []),
        {
          at: count,
          to:
            is === undefined
              ? recorded({ patchId, member: Number(member) })
              : is,
        },
      ]);
    }
    before = parts;
  }

  const ended = new Set<string>();
  const answers: UpgradeAnswer[] = given.filter(
    (one) => one.edit !== undefined || !about.has(placeKey(one)),
  );
  for (const key of about) {
    const [patchId, number] = key.split('/') as [string, string];
    const member = Number(number);
    const all = stages.get(key)!;
    const last = all.at(-1)!;
    const forms = all
      .slice(0, -1)
      .flatMap(({ at: changes, to }) =>
        to ? [{ changes, to: to as unknown as Record<string, unknown> }] : [],
      );
    // As it was recorded, and never called otherwise: nothing is said of it.
    if (!now.parts.has(key) && !forms.length) continue;
    const answer = whole.find(
      (one) =>
        placeKey(one) === key && (one.changes ?? chain.length) === last.at,
    );
    if (!answer && last.to === null) ended.add(key);
    answers.push({
      ...(answer ?? {
        patchId,
        member,
        findings: [{ code: 'ENDED', subject: patchId }],
        from: '0'.repeat(64),
        answer: last.to
          ? { do: 'change', to: last.to as unknown as Record<string, unknown> }
          : { do: 'leaveOut', with: [] },
      }),
      changes: last.at,
      ...(forms.length && { earlier: forms }),
    });
  }
  return {
    answers,
    endings: new Map(
      endings.map(({ index }) => [
        index,
        {
          stands: !now.off.has(index),
          leaves: now.leaves.get(index)!.map(({ form }) => form),
        },
      ]),
    ),
    ended,
    left: now.behind,
    forms: now.forms,
  };
}

/**
 * The parts of each change as they stand; null: not any more. An ending that
 * still stands is among them as it was sent, so that it can be ended itself.
 */
export function standingMembers(
  chain: readonly CustomizationPatch[],
  patchIds: readonly (string | undefined)[],
  given: readonly UpgradeAnswer[] = [],
): (Form | null)[][] {
  const { answers, endings, left } = whatStands(chain, patchIds, given);
  return answeredMembers(chain, patchIds, answered(answers)).map((of, index) =>
    of.map((one, member) =>
      endings.get(index)?.stands === false ||
      left.has(placeKey({ patchId: String(patchIds[index]), member }))
        ? null
        : one,
    ),
  );
}

/** The same as a chain that is played: what an ending leaves stands in its
 * place, and one that leaves nothing is an empty set. Every number stays. */
export const played = (
  chain: readonly CustomizationPatch[],
  { endings }: Stands,
): readonly CustomizationPatch[] =>
  endings.size
    ? chain.map((change, index) => {
        const ending = endings.get(index);
        if (!ending) return change;
        return ending.leaves.length === 1
          ? ending.leaves[0]!
          : ({
              kind: 'changeSet',
              patches: ending.leaves,
            } as unknown as CustomizationPatch);
      })
    : chain;

/** The changes before one of them, as they stood when it was made. */
export const stoodBefore = (
  index: number,
  chain: readonly CustomizationPatch[],
  patchIds: readonly (string | undefined)[],
  given: readonly UpgradeAnswer[],
): SingleCustomizationPatch[] => {
  const before = chain.slice(0, index);
  const stands = whatStands(before, patchIds, answersKnownTo(index, given));
  return answeredMembers(
    played(before, stands),
    patchIds,
    answered(stands.answers),
  ).flatMap((of) => of.filter((one) => one !== null));
};
