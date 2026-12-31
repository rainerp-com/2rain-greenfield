/**
 * UPGRADE-REPAIR-1: what a company answered to a newer version of ours that one
 * of its changes does not fit. The recorded changes stay as they are; an answer
 * only says what is made of one of them on the NEW version: nothing, or another
 * change of the same kind in its place. It names no kind.
 */
import { createHash } from 'node:crypto';

import { z } from 'zod';

import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import { namedAnew, sayAnew } from './change-to-fit.js';
import {
  parseCustomizationPatch,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';
import type { EditLocation, UpgradeFinding } from './upgrade-diagnostics.js';

/** One change, one member of a set, or one edit of a page's arrangement. */
const place = {
  patchId: z.uuid(),
  member: z.number().int().min(0).max(255),
  edit: z.number().int().min(0).max(63).optional(),
};
export const UpgradePlaceSchema = z.strictObject(place);
export type UpgradePlace = z.infer<typeof UpgradePlaceSchema>;

const given = z.strictObject({
  ...place,
  /** What it answers: each code with what it is about. */
  findings: z
    .array(
      z.strictObject({
        code: z.string().min(1).max(64),
        subject: z.string().min(1).max(512),
      }),
    )
    .min(1)
    .max(32),
  /** The version of ours it holds from, by its root. */
  from: z.string().regex(/^[0-9a-f]{64}$/u),
  answer: z.discriminatedUnion('do', [
    z.strictObject({
      do: z.literal('leaveOut'),
      /** What depended on it, was listed, and is left out with it. */
      with: z.array(UpgradePlaceSchema).max(512),
    }),
    z.strictObject({
      do: z.literal('change'),
      to: z.record(z.string(), z.unknown()),
    }),
  ]),
});
const many = z.number().int().min(0).max(100_000);
/** An answer as it is sent. */
export const UpgradeAnswersSentSchema = z.array(given).min(1).max(512);
/** An answer as it is kept. */
const UpgradeAnswerSchema = given.extend({
  /** How many changes the company had when it was given. Every later one was
   * made on the answered design and speaks of it. Absent: of all of them. */
  changes: many.optional(),
  /** What stood in the place before, where it was answered more than once. */
  earlier: z
    .array(
      z.strictObject({
        changes: many.optional(),
        to: z.record(z.string(), z.unknown()),
      }),
    )
    .max(64)
    .optional(),
});
export type UpgradeAnswer = z.infer<typeof UpgradeAnswerSchema>;
export const UpgradeAnswersSchema = z.array(UpgradeAnswerSchema).max(512);

/** Those that the live design does not have, by their very content: one place
 * can be answered again in a later version. The only way this is asked. */
export function answersNew(
  answers: readonly UpgradeAnswer[],
  live: readonly UpgradeAnswer[],
): readonly UpgradeAnswer[] {
  const known = new Set(live.map((one) => canonicalize(one as never)));
  return answers.filter((one) => !known.has(canonicalize(one as never)));
}

/** The live answers with those given now, which hold where both speak of one
 * place. */
export function withAnswers(
  live: readonly UpgradeAnswer[],
  now: readonly UpgradeAnswer[],
): readonly UpgradeAnswer[] {
  const again = new Set(now.map(placeKey));
  return [
    ...live.filter((one) => !again.has(placeKey(one))),
    ...now.toSorted((left, right) =>
      placeKey(left) < placeKey(right) ? -1 : 1,
    ),
  ];
}

/** An answer that is given now, as it is kept: with the number of changes there
 * are, and with what stood in its place until now. */
export function answerKept(
  one: UpgradeAnswer,
  live: readonly UpgradeAnswer[],
  changes: number,
): UpgradeAnswer {
  const before = live.find((other) => placeKey(other) === placeKey(one));
  return {
    ...one,
    changes,
    ...(before?.answer.do === 'change' && {
      earlier: [
        ...(before.earlier ?? []),
        {
          ...(before.changes !== undefined && { changes: before.changes }),
          to: before.answer.to,
        },
      ],
    }),
  };
}

export const placeKey = ({ patchId, member, edit }: UpgradePlace): string =>
  [patchId, member, edit ?? ''].join('/');

/** The place a finding or a blocked part stands at. Only a change that is a list
 * of edits is answered edit by edit, and only where one of them is the matter. */
export function placeOf(
  at: Partial<EditLocation> & { readonly subject?: string },
  patch: unknown,
): UpgradePlace | null {
  if (at.patchId === undefined) return null;
  const { edits, surface } = (patch ?? {}) as {
    readonly edits?: readonly unknown[];
    readonly surface?: string;
  };
  return {
    patchId: at.patchId,
    member: at.memberIndex ?? 0,
    ...(Array.isArray(edits) &&
      (at.subject === undefined || at.subject !== surface) && {
        edit: at.editIndex ?? 0,
      }),
  };
}

/** What is made of each place, from the answers that hold. */
export interface Answered {
  /** This change or member is not made. */
  readonly leaves: (patchId: string | undefined, member: number) => boolean;
  /** These edits of it are not made. */
  readonly edits: (
    patchId: string | undefined,
    member: number,
  ) => ReadonlySet<number>;
  /** This stands in its place, and what stood there until then. */
  readonly instead: (
    patchId: string | undefined,
    member: number,
  ) => Instead | undefined;
  /** What stood in its place until it was left out, where that was answered. */
  readonly stood: (
    patchId: string | undefined,
    member: number,
  ) => SingleCustomizationPatch | undefined;
  readonly any: boolean;
}
interface Instead {
  readonly patch: SingleCustomizationPatch;
  /** One after the other: from which number of changes on, what stood there. */
  readonly stages: readonly {
    readonly from: number;
    readonly patch: SingleCustomizationPatch;
  }[];
}

export function answered(answers: readonly UpgradeAnswer[]): Answered {
  const left = new Set<string>();
  const edits = new Map<string, Set<number>>();
  const instead = new Map<string, Instead>();
  const stood = new Map<string, SingleCustomizationPatch>();
  const leave = ({ patchId, member, edit }: UpgradePlace) => {
    const whole = placeKey({ patchId, member });
    if (edit === undefined) left.add(whole);
    else edits.set(whole, (edits.get(whole) ?? new Set<number>()).add(edit));
  };
  const read = (to: unknown): SingleCustomizationPatch => {
    const parsed = parseCustomizationPatch(to);
    if (parsed.status !== 'parsed' || parsed.patch.kind === 'changeSet')
      throw new TypeError('an answer holds a change that cannot be read');
    return parsed.patch;
  };
  for (const one of answers)
    if (one.answer.do === 'leaveOut') {
      leave(one);
      for (const also of one.answer.with) leave(also);
      const last = one.earlier?.at(-1);
      if (last) stood.set(placeKey(one), read(last.to));
    } else {
      const stages = [
        ...(one.earlier ?? []),
        { changes: one.changes, to: one.answer.to },
      ].map(({ changes = Infinity, to }) => ({
        from: changes,
        patch: read(to),
      }));
      instead.set(placeKey(one), { patch: stages.at(-1)!.patch, stages });
    }
  const none: ReadonlySet<number> = new Set();
  const at = (patchId: string | undefined, member: number) =>
    patchId === undefined ? '' : placeKey({ patchId, member });
  return {
    leaves: (patchId, member) => left.has(at(patchId, member)),
    edits: (patchId, member) => edits.get(at(patchId, member)) ?? none,
    instead: (patchId, member) => instead.get(at(patchId, member)),
    stood: (patchId, member) =>
      stood.get(at(patchId, member)) ?? instead.get(at(patchId, member))?.patch,
    any: answers.length > 0,
  };
}

/** The answers that a change with this number was made after, each as it stood
 * then. */
export function answersKnownTo(
  index: number,
  live: readonly UpgradeAnswer[],
): readonly UpgradeAnswer[] {
  return live.flatMap((one): UpgradeAnswer[] => {
    if ((one.changes ?? Infinity) <= index) return [one];
    const stood = one.earlier?.findLast(
      ({ changes = Infinity }) => changes <= index,
    );
    return stood ? [{ ...one, answer: { do: 'change', to: stood.to } }] : [];
  });
}

export const membersOf = (
  change: CustomizationPatch,
): readonly SingleCustomizationPatch[] =>
  change.kind === 'changeSet' ? change.patches : [change];

/** The members of a chain as they are made on the new version; null: left out.
 * An edit that is left out stays in its change, which is made without it. */
export function answeredMembers(
  chain: readonly CustomizationPatch[],
  patchIds: readonly (string | undefined)[],
  answers: Answered,
): (SingleCustomizationPatch | null)[][] {
  // A later change of the same record type speaks of a stage or a step by its
  // name, as it was called when that change was made: where it is called
  // otherwise now, it means it by that.
  const anew: {
    /** The answer it comes of. */
    of: object;
    entity: unknown;
    until: number;
    names: ReturnType<typeof namedAnew>;
  }[] = [];
  const entityOf = (patch: unknown) =>
    (patch as { readonly entity?: unknown }).entity;
  return chain.map((change, index) =>
    membersOf(change).map((patch, member) => {
      if (answers.leaves(patchIds[index], member)) return null;
      const instead = answers.instead(patchIds[index], member);
      if (instead) {
        let was = patch;
        for (const stage of instead.stages) {
          anew.push({
            of: instead,
            entity: entityOf(patch),
            until: stage.from,
            names: namedAnew(was, instead.patch),
          });
          was = stage.patch;
        }
        return instead.patch;
      }
      // For each other change the first that it was made before.
      const speaks = anew.filter(
        (one, at) =>
          one.entity !== undefined &&
          one.entity === entityOf(patch) &&
          index < one.until &&
          !(anew[at - 1]?.of === one.of && index < anew[at - 1]!.until),
      );
      if (!speaks.length) return patch;
      const made = structuredClone(patch);
      for (const [was, now] of speaks.flatMap(({ names }) => names))
        sayAnew(made, was, now);
      return canonicalize(made as never) === canonicalize(patch as never)
        ? patch
        : made;
    }),
  );
}

/** The same as a chain again, for what is asked of a whole chain. */
export function asChain(
  members: readonly (readonly (SingleCustomizationPatch | null)[])[],
): CustomizationPatch[] {
  return members.flatMap((of): CustomizationPatch[] => {
    const made = of.filter((one) => one !== null);
    return made.length === 0
      ? []
      : [
          (made.length === 1
            ? made[0]!
            : { kind: 'changeSet', patches: made }) as CustomizationPatch,
        ];
  });
}

/** What a finding is about, where its ID may not be told: the same for the same
 * thing, and nothing can be read off it. */
export const hiddenSubject = (subject: string): string =>
  subject.startsWith(HIDDEN)
    ? subject
    : HIDDEN + createHash('sha256').update(subject).digest('hex');
const HIDDEN = 'restricted:';
export const isHidden = (subject: string) => subject.startsWith(HIDDEN);

/** Whether an answer was given for exactly these findings of this place. */
export const answersFindings = (
  answer: UpgradeAnswer,
  findings: readonly Pick<UpgradeFinding, 'code' | 'subject'>[],
): boolean => {
  const told = (all: readonly Pick<UpgradeFinding, 'code' | 'subject'>[]) =>
    [
      ...new Set(
        all.map(({ code, subject }) => `${code} ${hiddenSubject(subject)}`),
      ),
    ].sort();
  return (
    canonicalize(told(answer.findings as never)) ===
    canonicalize(told(findings))
  );
};
