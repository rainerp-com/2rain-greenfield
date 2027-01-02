/**
 * PICK-2: “take back what a press made”, taken apart, as the button
 * (`documentGenerations`, `target.kind: 'takeBack'`) works today. It is the
 * opposite of `record-make-behavior.ts`. Nothing runs from here yet: tests alone
 * reach it, and it ends at the same press as ever, whose guards stay whole: what
 * was read first is what is undone, all of it or none, under the locks of every
 * record; whoever presses may call off each of them; the stage in which the button
 * is there; a reason of 500 letters at most.
 *
 * It calls each record off by an action of its own type, and where an action made
 * them it leads the pressed record back by its own. It changes nothing else: what
 * was called off stays, and what somebody made by hand is not touched.
 *
 * What a button asks of a design stands in `press-undo.ts` and
 * `config-blocks-flow.ts` and is not said again. What may have happened with a
 * record is told by whoever reads it, under names of their own (`since`): the
 * engines that keep time, stock, bills or papers are not known here.
 */
import {
  completeAct,
  type ActContract,
  type ChosenBehaviors,
} from './act-behavior.js';
import { boundTakeBacks, type TakeBackDeclaration } from './press-undo.js';
import type { DocumentGenerationDeclaration } from './document-generation-schema.js';
import { calledOffStages, followerActions } from './record-follower.js';
import { active, rows, target } from './record-fact.js';

/** What the button says in a sentence of its own, all under one code. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const BOUND = 'DOCGEN_TARGET_INVALID';
const read = { from: [], mayFail: true } as const;

/** The press: what it undoes, and what has to be so, in the order of asking. */
export const TAKE_BACK: ActContract = {
  act: 'record.takeBack',
  label: 'Take back what a press made',
  values: {
    record: 'the record it is pressed on',
    read: 'the record and what was made of it, as they were read',
    opened: 'the page of each of them, for whoever presses it',
    standing: 'a record of its last press that still stands',
    alone: 'a press that was no part of another action',
    stage: 'the stage that the action led to',
    untouched: 'records with which nothing has happened',
    callOff: 'an action that calls each of them off where it stands',
    reason: 'why it is undone',
  },
  always: [
    {
      id: 'core',
      label: 'Taking it back',
      needs: [
        { value: 'record', refusal: BOUND },
        { value: 'read', refusal: BOUND },
        { value: 'opened', refusal: SAID },
        { value: 'standing', refusal: SAID },
        {
          value: 'alone',
          refusal: SAID,
          when: { undoes: ['button', 'buttonForLinked'] },
        },
        { value: 'stage', refusal: SAID, when: { undoes: ['action'] } },
        { value: 'untouched', refusal: SAID },
        { value: 'callOff', refusal: SAID },
        { value: 'reason', refusal: SAID },
      ],
      shows: [{ value: 'reason', must: true }],
      fills: [
        { value: 'record', with: 'thePage', from: [], mayFail: false },
        { value: 'read', with: 'thePage', from: [], mayFail: false },
        { value: 'opened', with: 'theirPages', ...read },
        { value: 'standing', with: 'theLastPress', ...read },
        {
          ...{ value: 'alone', with: 'howItWasPressed', ...read },
          when: { undoes: ['button', 'buttonForLinked'] },
        },
        {
          ...{ value: 'stage', with: 'whereItStands', ...read },
          when: { undoes: ['action'] },
        },
        { value: 'untouched', with: 'whatHappenedSince', ...read },
        { value: 'callOff', with: 'theirActions', ...read },
      ],
      runs: ['callOff'],
    },
  ],
  choices: [
    {
      id: 'undoes',
      label: 'What was pressed',
      width: 'recordType',
      answers: [
        { id: 'button', label: 'a button that makes records of this one' },
        {
          id: 'buttonForLinked',
          label: 'a button that makes one for each record that links here',
        },
        {
          id: 'action',
          label: 'an action that makes records by its steps',
          runs: ['leadBack'],
        },
      ],
    },
  ],
  programs: ['callOff', 'leadBack'],
};

/** An action that leads from one stage to another, with nothing but the record. */
export interface PlainMove {
  readonly operationId: string;
  readonly from: string;
  readonly to: string;
}
export interface TakingBack {
  readonly label: string;
  /** The button or the action whose last press it undoes. */
  readonly press: string;
  readonly chosen: ChosenBehaviors;
  /** What the press makes, each type after those whose links lead to it. */
  readonly types: readonly {
    readonly entityId: string;
    /** In one of these it is called off already. */
    readonly over: readonly string[];
    readonly callOffs: readonly PlainMove[];
  }[];
  /** Of an action: the one that leads straight back. */
  readonly back?: PlainMove;
}

/** What a button that takes back chooses, and the actions it does it by. */
export function takingBackOf(design: unknown, button: unknown): TakingBack {
  const one = button as DocumentGenerationDeclaration;
  if (one.target.kind !== 'takeBack')
    throw new TypeError(
      `“${one.label}” takes nothing back: ${one.target.kind}`,
    );
  // What the compiler wrote beside it is worked out again from the design.
  const [bound] = boundTakeBacks(design, [one]) as readonly [
    TakeBackDeclaration,
  ];
  const { pressOperationId, backOperationId } = one.target;
  const pressed = (
    rows(
      design,
      'documentGenerations',
    ) as unknown as readonly DocumentGenerationDeclaration[]
  ).find(({ operationId }) => operationId === pressOperationId)?.target;
  const moves = (entityId: string): readonly PlainMove[] =>
    followerActions(design, entityId).actions.map(
      ({ operationId, from, to }) => ({ operationId, from, to }),
    );
  const names = (from: string, to: string) =>
    from !== to &&
    rows(design, 'relations').some(
      (link) =>
        active(link) &&
        target(link.sourceEntity) === from &&
        target(link.targetEntity) === to,
    );
  // `inOrder`: one that names another is called off before it. A circle has no
  // order, and then the first of them by its ID begins.
  const left = [...bound.target.made!].sort((a, b) =>
    a.entityId < b.entityId ? -1 : 1,
  );
  const types: TakingBack['types'][number][] = [];
  while (left.length) {
    const next =
      left.find(
        (type) => !left.some((other) => names(other.entityId, type.entityId)),
      ) ?? left[0]!;
    left.splice(left.indexOf(next), 1);
    const callOffs = moves(next.entityId).filter(({ operationId }) =>
      next.callOffOperationIds.includes(operationId),
    );
    types.push({
      entityId: next.entityId,
      over: [
        ...new Set([
          ...calledOffStages(design, next.entityId),
          ...callOffs.map(({ to }) => to),
        ]),
      ],
      callOffs,
    });
  }
  const back = moves(one.sourceEntityId).find(
    ({ operationId }) => operationId === backOperationId,
  );
  return {
    label: one.label,
    press: pressOperationId,
    chosen: {
      undoes:
        pressed?.kind !== 'create'
          ? 'action'
          : pressed.perLinked
            ? 'buttonForLinked'
            : 'button',
    },
    types,
    ...(back ? { back } : {}),
  };
}

// ------------------------------------------------------------- at the press

/** A record that a press made, as it stands now. */
export interface MadeByPress {
  readonly entityId: string;
  readonly recordId: string;
  readonly stage: string | null;
  /** Whoever presses can open its page. An archived one has none for anybody, and
   * so holds back the rest of its press. */
  readonly opens: boolean;
  readonly archived: boolean;
  /** All that has happened with it or with a line of it since that press. */
  readonly since: readonly string[];
}
export interface ReadPress {
  readonly made: readonly MadeByPress[];
  /** It was a step of another action, or followed another change. */
  readonly partOfAnother: boolean;
  /** Of an action: where it led the pressed record from, and to. */
  readonly move?: { readonly from: string; readonly to: string };
}
export interface ReadForTakingBack {
  readonly record: { readonly recordId: string; readonly stage: string | null };
  /** Every press of that button or action on this record, the last one first. */
  readonly presses: () => Promise<readonly ReadPress[]>;
  readonly reason: unknown;
}
export interface CalledOff {
  readonly entityId: string;
  readonly recordId: string;
  readonly by: string;
  /** Where it will stand. */
  readonly stage: string;
}
export interface TakenBack {
  /** In the order in which they are called off. */
  readonly records: readonly CalledOff[];
  /** Of the same press: called off by hand already, and left as it is. */
  readonly already: readonly string[];
  /** The pressed record, where it is led back. */
  readonly back?: { readonly by: string; readonly stage: string };
}

/** Everything that the press does, worked out from what was read. Something
 * that is not so is refused by its name, before anything is called off. */
export async function takeBack(
  { chosen, types, back }: TakingBack,
  { record, presses, reason }: ReadForTakingBack,
): Promise<TakenBack> {
  const typeOf = (id: string) => types.find((one) => one.entityId === id);
  const isOver = ({ entityId, archived, stage }: MadeByPress) =>
    archived || (typeOf(entityId)?.over.includes(stage ?? '') ?? false);
  // One of which nothing stands is undone already: then the one before it.
  const all = await presses();
  const found = all.findIndex(({ made }) => made.some((one) => !isOver(one)));
  const last = all[found];
  // Asked of all that was looked at on the way there, whatever became of it.
  const looked = last ? all.slice(0, found + 1) : all;
  // What was called off by hand meanwhile is left as it is.
  const standing = last?.made.filter((one) => !isOver(one)) ?? [];
  const records = types.flatMap(({ entityId, callOffs }) =>
    standing.flatMap((one): CalledOff[] => {
      const off =
        one.entityId === entityId &&
        callOffs.find(({ from }) => from === one.stage);
      return off
        ? [
            {
              ...{ entityId, recordId: one.recordId },
              ...{ by: off.operationId, stage: off.to },
            },
          ]
        : [];
    }),
  );
  const isThere =
    back &&
    record.stage === back.from &&
    last?.move?.to === back.from &&
    last.move.from === back.to;
  await completeAct(
    TAKE_BACK,
    chosen,
    { reason },
    {
      thePage: () => record.recordId,
      theirPages: () =>
        looked.some(({ made }) => made.some(({ opens }) => !opens))
          ? undefined
          : 'each',
      theLastPress: () => standing[0]?.recordId,
      howItWasPressed: () => (last?.partOfAnother ? undefined : 'by itself'),
      whereItStands: () => (isThere ? record.stage : undefined),
      whatHappenedSince: () =>
        standing.some(({ since }) => since.length) ? undefined : 'nothing',
      theirActions: () =>
        records.length === standing.length ? 'each' : undefined,
    },
  );
  return {
    records,
    already: (last?.made ?? []).filter(isOver).map(({ recordId }) => recordId),
    ...(back ? { back: { by: back.operationId, stage: back.to } } : {}),
  };
}
