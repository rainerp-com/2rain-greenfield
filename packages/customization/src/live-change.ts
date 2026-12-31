/**
 * CHANGE-1 (TRIAL, not for release): what is written into a change that ends an
 * earlier one, or gives it another form, while it is drafted. The design before
 * the earlier change and the one after it are stored: their difference is what
 * it did, and no list of kinds is asked.
 */
import {
  applyCustomizationPatches,
  type AppliedCustomization,
} from './apply.js';
import type { Json } from './apply/shared.js';
import { takenOffOf } from './change-kinds/index.js';
import { changeMemberTitle } from './change-member.js';
import { edits, onLive, type LiveEdit } from './live-edits.js';
import {
  parseCustomizationPatch,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';
import { heldBy } from './taken-off.js';
import { membersOf, type UpgradeAnswer } from './upgrade-answers.js';

type LiveChange = Extract<
  SingleCustomizationPatch,
  { kind: 'declareLiveChange' }
>;
const unasked = () => ({ status: 'bound' }) as never;

/** For every later change an earlier one that ended is what one is that was
 * left out of a new version of ours: `answeredMembers` knows the rest. */
export const endedAsAnswers = (
  changes: readonly CustomizationPatch[],
): readonly UpgradeAnswer[] =>
  changes.flatMap((change, index) =>
    membersOf(change).flatMap((one): UpgradeAnswer[] =>
      one.kind === 'declareLiveChange'
        ? [
            {
              patchId: one.of,
              member: one.member ?? 0,
              findings: [{ code: 'ENDED', subject: one.of }],
              from: '0'.repeat(64),
              changes: index,
              answer: one.instead
                ? { do: 'change', to: one.instead }
                : { do: 'leaveOut', with: [] },
            },
          ]
        : [],
    ),
  );

const written = (was: unknown, now: unknown) =>
  edits(was, now) as NonNullable<LiveChange['difference']>;

const list = (design: Json, table: string) => (design[table] ?? []) as Json[];

export function withLiveEdits(
  patch: LiveChange,
  recorded: {
    /** The design before the earlier change, and after it, as stored. */
    readonly before: Json;
    readonly after: Json;
    /** The design that is live now. */
    readonly live: Json;
    readonly change: CustomizationPatch;
    /** The changes before it, for what one asks about another. */
    readonly history: readonly CustomizationPatch[];
    /** What was written since to give it another form, one after the other. */
    readonly since?: readonly LiveChange[];
  },
): LiveChange | string {
  const members = membersOf(recorded.change);
  // Without a place in it, the whole change ends.
  const whole = !patch.instead && patch.member === undefined;
  const at = patch.member ?? 0;
  const own = members[at];
  if (!own) return 'There is no such part in that change.';
  const parts = whole ? members : [own];
  const needs = parts.filter(
    (one) =>
      'cannot' in takenOffOf(one.kind) ||
      heldBy(takenOffOf(one.kind), one).some(
        (held) => held === 'money' || held === 'stock',
      ),
  );
  const endOf = (one: SingleCustomizationPatch) =>
    (
      takenOffOf(one.kind) as {
        readonly ends?: (patch: never) => SingleCustomizationPatch;
      }
    ).ends?.(one as never);
  const silent = needs.find((one) => patch.instead || !endOf(one));
  if (silent)
    return `“${changeMemberTitle(silent)}” holds money, stock or a signature. What stays of it, for what happened with it, is not said yet, so it is not changed or ended here.`;
  if (needs.length && parts.length > 1)
    return 'End the parts of this change that hold money or stock one by one.';
  const made = (
    design: Json,
    of: readonly SingleCustomizationPatch[],
  ): AppliedCustomization | string => {
    if (!of.length)
      return { status: 'applied', authored: design, permissionBindings: [] };
    const result = applyCustomizationPatches(
      design,
      [
        ...recorded.history,
        of.length === 1
          ? of[0]!
          : ({ kind: 'changeSet', patches: of } as CustomizationPatch),
      ],
      undefined,
      false,
      unasked,
      undefined,
      undefined,
      true,
      recorded.history.length,
    );
    return result.status === 'applied' ? result : result.message;
  };
  const ending = needs.length ? endOf(own) : undefined;
  if (ending) {
    const ended = made(recorded.live, [ending]);
    return typeof ended === 'string'
      ? ended
      : { ...patch, difference: written(recorded.live, ended.authored) };
  }
  // Of a set, only this member: the ones before it stand on both sides.
  const before = made(recorded.before, whole ? [] : members.slice(0, at));
  if (typeof before === 'string') return before;
  let after: Json = recorded.after;
  if (members.length > 1 && !whole) {
    const one = made(recorded.before, members.slice(0, at + 1));
    if (typeof one === 'string') return one;
    after = one.authored as Json;
  }
  // Changed since: it stands in the form of the last of these.
  for (const { difference: other = [] } of recorded.since ?? [])
    after = onLive(after, other as LiveEdit[]).design;
  const ends = edits(after, before.authored);
  if (!patch.instead)
    return { ...patch, difference: written(after, before.authored) };
  const other = parseCustomizationPatch(patch.instead);
  if (other.status !== 'parsed' || other.patch.kind !== own.kind)
    return 'Another form of a change is a change of the same kind.';
  // Both forms are made on the live design without the earlier change: the
  // other one may name what came later. Only their difference is written, so
  // what a later change wrote on it stands, and so do our words of then.
  const without = onLive(recorded.live, ends).design;
  const again = made(without, [own]);
  if (typeof again === 'string') return again;
  const instead = made(without, [other.patch as SingleCustomizationPatch]);
  if (typeof instead === 'string') return instead;
  const design = instead.authored as Json;
  const asked = list(design, 'fields').filter(
    ({ fieldId, presence }) =>
      presence === 'required' &&
      list(again.authored as Json, 'fields').some(
        (one) => one.fieldId === fieldId && one.presence !== 'required',
      ),
  );
  if (asked.length && !patch.old)
    return 'Records are there already that may have nothing in it. Say what is asked of them: nothing, or that it is filled in when one is edited next.';
  // Asked of a new record by the must itself; of an old one by this word.
  if (patch.old === 'whenEdited')
    for (const field of asked) field.askedOfOld = true;
  return { ...patch, difference: written(again.authored, design) };
}
