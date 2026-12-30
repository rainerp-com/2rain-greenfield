import type { OutsideAudience } from '../../../packages/canonical-model/src/outside-view.js';
import type {
  OutsideDoorCounts,
  OutsideDoorLeftOut,
  OutsideDoorRefusal,
  OutsideDoorShown,
} from '../../../packages/postgres-provider/src/outside-door.js';
export type { OutsideDoorsGateway } from '../../../packages/postgres-provider/src/outside-door.js';
import { refusalWords } from './refusal-words.js';

/** What the preview says of the door of one company, and what can be pressed. */
export interface OutsideDoorWords {
  readonly said: readonly string[];
  /** Signed on Decisions: the words of the link there. */
  readonly sign?: string;
  readonly buttons: readonly {
    readonly press: OutsideDoorPress;
    readonly label: string;
  }[];
}
export type OutsideDoorPress = 'close' | 'open';

const refused = (refusal: OutsideDoorRefusal): string =>
  refusalWords(new Error(`outside.${refusal}`))!.sentence;

const day = (instant: string | null) => (instant ?? '').slice(0, 10);

function standing({
  door,
}: OutsideDoorShown): readonly [sentence: string, open: boolean] {
  if (!door)
    return ['Closed. Nobody outside was ever shown these pages.', false];
  const by = door.openedBy ?? 'somebody';
  const opened = `opened by ${by} on ${day(door.openedAt)}`;
  const lost = {
    account: `the account of ${by}, who opened them, has ended`,
    seat: `${by}, who opened them, is no longer an owner`,
    company: `${by}, who opened them, may no longer see this company`,
    right: `${by}, who opened them, may no longer read something they show`,
    archived: 'this company was archived',
  };
  const why = door.stopReason ?? door.dark;
  if (
    why === 'account' ||
    why === 'seat' ||
    why === 'company' ||
    why === 'right' ||
    why === 'archived'
  )
    return [
      `Closed${door.stoppedAt ? ` on ${day(door.stoppedAt)}` : ''}: ${lost[why]}. They stay closed until an owner opens them.`,
      false,
    ];
  switch (door.dark) {
    case null:
      return [`These pages are open: ${opened}.`, true];
    case 'checking':
      return [
        `These pages were ${opened}. They are dark until the design that is live now is checked, which takes a minute.`,
        true,
      ];
    case 'word':
      return [
        `These pages were ${opened}, and whoever set this system up has closed them.`,
        true,
      ];
    case 'restored':
      return [
        `These pages were ${opened}. A backup was put back since, so they are closed until an owner opens them.`,
        true,
      ];
    default:
      return [
        `Closed by ${door.stoppedBy ?? 'an owner'} on ${day(door.stoppedAt)}.`,
        false,
      ];
  }
}

const LEFT_OUT: Readonly<
  Record<
    OutsideDoorLeftOut['why'],
    (names: string, many: number, audience: OutsideAudience) => string
  >
> = {
  otherDoor: (names, _many, audience) =>
    `Left out, for these buttons lead to pages for ${audience === 'everyone' ? 'customers' : 'everyone'} that are not open: ${names}.`,
  waits: (names, many) =>
    many === 1
      ? `1 change waits for an owner’s yes: ${names}.`
      : `${String(many)} changes wait for an owner’s yes: ${names}.`,
  cost: (names) =>
    `Left out, for it once held what an item costs, or a price somebody proposed: ${names}.`,
  workedOut: (names) =>
    `Left out, for it is worked out only when somebody reads it: ${names}.`,
  right: (names) =>
    `Left out, for whoever opened these pages may not read it now: ${names}. It is shown again when they may.`,
  later: (names) => `Left out, for it cannot go out yet: ${names}.`,
};

/** “What we rent” 3, “For sale” 12 */
export const outsideCountsSaid = (views: OutsideDoorCounts['views']) =>
  views.map(({ label, records }) => `“${label}” ${String(records)}`).join(', ');

export function outsideDoorWords(
  shown: OutsideDoorShown,
  audience: OutsideAudience,
  /** What a press came to. */
  pressed?: {
    readonly press: OutsideDoorPress;
    readonly refusal: OutsideDoorRefusal | null;
  },
  counts?: OutsideDoorCounts | 'unknown' | null,
): OutsideDoorWords {
  const [sentence, open] = standing(shown);
  const left = shown.door?.leftOut ?? [];
  const waits = left.some(({ why }) => why === 'waits');
  const written = pressed?.press === 'open' && pressed.refusal === null;
  return {
    said: [
      ...(pressed?.refusal ? [refused(pressed.refusal)] : []),
      sentence,
      ...(counts === 'unknown'
        ? ['How many records go out is not known now. Look again in a moment.']
        : counts?.views.length
          ? [
              `${counts.open ? 'Records that go out now' : 'Records that would go out now'}: ${outsideCountsSaid(counts.views)}.`,
            ]
          : []),
      ...(
        ['waits', 'otherDoor', 'right', 'cost', 'workedOut', 'later'] as const
      ).flatMap((why) => {
        const of = left.filter((one) => one.why === why);
        // Two words of a page can be long: the first of each name is enough.
        const names = of.map(({ label }) =>
          label.length > 60 ? `${label.slice(0, 57)}…` : label,
        );
        return of.length
          ? [LEFT_OUT[why](names.join(', '), of.length, audience)]
          : [];
      }),
    ],
    ...(written && {
      sign: 'Written down. Read it on Decisions and confirm with your passkey',
    }),
    buttons: [
      ...(shown.mayOpen &&
      !written &&
      (!open || waits || shown.door?.dark === 'restored')
        ? [
            {
              press: 'open' as const,
              label:
                open && waits
                  ? 'Sign as it stands now'
                  : audience === 'everyone'
                    ? 'Open for everyone'
                    : 'Open for customers',
            },
          ]
        : []),
      ...(shown.mayClose && shown.door?.state === 'live'
        ? [{ press: 'close' as const, label: 'Close now' }]
        : []),
    ],
  };
}
