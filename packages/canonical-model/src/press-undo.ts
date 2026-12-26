/**
 * START-UNDO-1: a button that takes back all that one press made. This file
 * says what holds together in one (`takeBackProblem`, asked by Customize and
 * the compiler) and resolves it for the runtime (`boundTakeBacks`): each type
 * the press makes, and that type's own actions that call a record off.
 * "Called off" is the design's own word (`isCalledOff`, by `billStagesOf`), or
 * the Discard of a slip that waits, which the platform itself makes.
 */
import type {
  DocumentGenerationDeclaration,
  DocumentGenerationTakeBackTarget,
  TakenBackType,
} from './document-generation-schema.js';
import { listOr } from './bill-stages.js';
import { lineStockBindings, lineStockMintedEntities } from './line-stock.js';
import { linkableAction, madeTypes } from './linked-step.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import {
  calledOffStages,
  followerActions,
  recordFollowersOf,
  withArticle,
} from './record-follower.js';

/** Surface manifest reader rung of a release with such a button: a runtime
 * that cannot parse it refuses it. Provisional; renumbered at integration. */
export const TAKE_BACK_SURFACE_READER = 247;
/** The one of its `arguments` that carries the person's reason; its length. */
export const TAKE_BACK_REASON = 'reason';
export const TAKE_BACK_REASON_LENGTH = 500;
/** The input beside them that binds the yes to what the person read. */
export const TAKE_BACK_READ = 'read';

/** How the history of the pressed record keeps it, and what it then says: the
 * reason. The records are kept by their IDs, which nobody is shown. */
export const PRESS_UNDONE = 'pressUndone';
export function pressUndoneWords(kept: unknown): string {
  let reason: unknown;
  try {
    ({ reason } = JSON.parse(String(kept)) as { reason?: unknown });
  } catch {
    reason = undefined;
  }
  return `Took back what a press made${typeof reason === 'string' ? `: ${reason}` : ''}`;
}

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const value = (def as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const ref = (value: unknown): string =>
  String((value as { targetId?: unknown } | null | undefined)?.targetId ?? '');
const live = (row: Row) => row.lifecycle !== 'retired';

export type TakeBackDeclaration = DocumentGenerationDeclaration & {
  readonly target: DocumentGenerationTakeBackTarget;
};
export const isTakeBack = (
  one: DocumentGenerationDeclaration,
): one is TakeBackDeclaration => one.target.kind === 'takeBack';

class Unfit extends Error {}
const unfit = (sentence: string): never => {
  throw new Unfit(sentence);
};

const generationsOf = (def: unknown) =>
  rows(
    def,
    'documentGenerations',
  ) as unknown as readonly DocumentGenerationDeclaration[];
const labelOf = (def: unknown, entityId: string) =>
  String(
    rows(def, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );

/** The actions of a type that call one off, from whichever stage, and that a
 * person presses with nothing but the record. */
function callOffs(def: unknown, entityId: string) {
  const over = calledOffStages(def, entityId);
  const slip = lineStockMintedEntities(def).has(entityId);
  const { first, stages, actions } = followerActions(def, entityId);
  // Nothing but Discard leaves the stage in which a slip waits by hand, which
  // the line-stock check holds (`lineStock.handMove`).
  return {
    first,
    stages,
    actions: actions.filter(
      (one) => one.plain && (slip || (!over.has(one.from) && over.has(one.to))),
    ),
    slip,
  };
}

/** What an action of the record makes by its own steps. */
function madeBySteps(def: unknown, entityId: string, operationId: string) {
  const design = mergedSteps(def);
  const machine = rows(design, 'stateMachines').find(
    (one) => live(one) && ref(one.entity) === entityId,
  );
  const operation = rows(def, 'operations').find(
    (op) => live(op) && op.operationId === operationId,
  );
  const move = rows(machine, 'transitions').find(
    (one) =>
      String(one.transitionId) ===
      ref((operation?.effect as Row | undefined)?.transition),
  );
  if (!move || !operation) return null;
  const label = String(operation.label ?? 'This action');
  // A hold is a record of its own that no action of a person calls off.
  if (
    lineStockBindings(def).some(
      ({ binding: { host } }) =>
        host.entity === entityId &&
        [
          ...(host.hold?.placeMoves ?? []),
          ...(host.hold?.approvedMoves ?? []),
        ].includes(operationId),
    )
  )
    return unfit(
      `“${label}” also holds stock for the ${labelOf(def, entityId)}, and an undo cannot let that go. Undo a press that only makes records.`,
    );
  const types: string[] = [];
  for (const step of stepsOfMove(design, move)) {
    const on = step.relationId
      ? ref(
          rows(def, 'relations').find((r) => r.relationId === step.relationId)
            ?.targetEntity,
        )
      : entityId;
    const kind =
      step.operationKind === 'action'
        ? linkableAction(def as never, step.operationId, on)?.kind
        : null;
    if (kind !== 'makeRecord' && kind !== 'makeSlip')
      return unfit(
        `“${label}” does more than make records: “${String(rows(def, 'operations').find((op) => op.operationId === step.operationId)?.label ?? 'one of its steps')}” cannot be taken back with them. Undo a press that only makes records.`,
      );
    const made = madeTypes(def).find(
      (one) => one.operationId === step.operationId,
    )?.entityId;
    if (made) types.push(made);
  }
  return {
    label,
    types,
    from: ref(move.fromState),
    to: ref(move.toState),
  };
}

/** The types that follow records of these, three deep and more: a circle ends
 * where nothing new is found. */
function withFollowers(
  def: unknown,
  types: readonly string[],
  sources: readonly string[],
): readonly string[] {
  const found = new Set(types);
  const from = new Set([...sources, ...types]);
  let size = -1;
  while (size !== from.size) {
    size = from.size;
    for (const { operationId, above } of recordFollowersOf(def)) {
      const button = generationsOf(def).find(
        (one) => one.operationId === operationId,
      );
      if (button?.target.kind !== 'create') continue;
      const upper = ref(
        rows(def, 'relations').find((r) => r.relationId === above?.relationId)
          ?.targetEntity,
      );
      const parents = rows(def, 'relations')
        .filter(
          (r) =>
            r.ownership === 'parentScopedChild' &&
            ref(r.sourceEntity) === button.sourceEntityId,
        )
        .map((r) => ref(r.targetEntity));
      if (
        [button.sourceEntityId, upper, ...parents].some((one) => from.has(one))
      ) {
        found.add(button.target.entityId);
        from.add(button.target.entityId);
      }
    }
  }
  return [...found];
}

function bindOne(
  def: unknown,
  { label, sourceEntityId, gateStateIds, target }: TakeBackDeclaration,
): readonly TakenBackType[] {
  const source = labelOf(def, sourceEntityId);
  const { pressOperationId, backOperationId } = target;
  if (
    generationsOf(def).filter(
      (one) =>
        isTakeBack(one) && one.target.pressOperationId === pressOperationId,
    ).length > 1
  )
    return unfit(`Another button of ${source} undoes that already.`);
  const button = generationsOf(def).find(
    (one) => one.operationId === pressOperationId,
  );
  let types: readonly string[];
  if (button) {
    if (
      button.sourceEntityId !== sourceEntityId ||
      button.target.kind !== 'create'
    )
      return unfit(
        `Choose a button of ${source} that makes records, or an action of it that does.`,
      );
    if (button.target.repeat !== 'once')
      return unfit(
        `“${button.label}” makes ${withArticle(labelOf(def, button.target.entityId))} at every press, and which press made which is not kept. Only a button that makes its records once can be undone.`,
      );
    if (backOperationId !== undefined)
      return unfit(
        `“${button.label}” does not change the stage of the ${source}, so no action leads back.`,
      );
    types = withFollowers(def, [button.target.entityId], []);
  } else {
    const press = madeBySteps(def, sourceEntityId, pressOperationId);
    if (!press)
      return unfit(
        `Choose a button of ${source} that makes records, or an action of it that does.`,
      );
    types = withFollowers(def, press.types, [sourceEntityId]);
    if (!types.length)
      return unfit(
        `“${press.label}” makes no records, so there is nothing to undo but its stage.`,
      );
    const back = followerActions(def, sourceEntityId).actions.find(
      (one) => one.operationId === backOperationId,
    );
    if (!back || back.from !== press.to || back.to !== press.from)
      return unfit(
        `“${press.label}” changes the stage of the ${source}. Choose the action that leads straight back; add one first if there is none.`,
      );
    if (!back.plain)
      return unfit(
        `“${back.label}” asks for a value, waits for an approval or does other steps too. Choose an action of ${source} that only leads back.`,
      );
    if (gateStateIds && !gateStateIds.includes(press.to))
      return unfit(
        `“${label}” has to work in the stage “${press.label}” leads to.`,
      );
  }
  return types.map((entityId) => {
    const type = labelOf(def, entityId);
    if (!/:entity\.custom_/u.test(entityId))
      return unfit(
        `${withArticle(type, true)} is a document of the program itself and is called off on its own page. Undo a press that makes records of a type you built.`,
      );
    const { first, stages, actions, slip } = callOffs(def, entityId);
    if (!actions.some((one) => slip || one.from === first))
      return unfit(
        `No action calls ${withArticle(type)} off from ${first ? `“${stages.find(({ id }) => id === first)?.label ?? ''}”` : 'where it starts'}. Add one to ${type} that leads to a stage marked as cancelled, and that asks for nothing.`,
      );
    return {
      entityId,
      callOffOperationIds: actions.map(({ operationId }) => operationId),
    };
  });
}

/** Why the button does not hold together, in the owner's words; or null. */
export function takeBackProblem(
  def: unknown,
  one: TakeBackDeclaration,
): string | null {
  if (one.target.made !== undefined)
    return 'What a press makes is worked out by the program and not declared.';
  try {
    bindOne(def, one);
    return null;
  } catch (error) {
    if (error instanceof Unfit) return error.message;
    throw error;
  }
}

/** The declarations as the release stores them. */
export const boundTakeBacks = (
  def: unknown,
  all: readonly DocumentGenerationDeclaration[],
): readonly DocumentGenerationDeclaration[] =>
  all.map((one) =>
    isTakeBack(one)
      ? { ...one, target: { ...one.target, made: bindOne(def, one) } }
      : one,
  );

/** The presses of a type that such a button can undo, for the form. */
export function undoablePresses(def: unknown, entityId: string) {
  const fits = (pressOperationId: string, backOperationId?: string) =>
    takeBackProblem(def, {
      schemaVersion: 'v6',
      operationId: '',
      label: 'Undo',
      sourceEntityId: entityId,
      target: {
        kind: 'takeBack',
        pressOperationId,
        ...(backOperationId && { backOperationId }),
      },
    }) === null;
  const { actions } = followerActions(def, entityId);
  return [
    ...generationsOf(def)
      .filter((one) => one.sourceEntityId === entityId && fits(one.operationId))
      .map(({ operationId, label }) => ({ operationId, label, backs: [] })),
    ...actions.flatMap(({ operationId, label, from, to }) => {
      const backs = actions.filter(
        (one) =>
          one.from === to &&
          one.to === from &&
          fits(operationId, one.operationId),
      );
      return backs.length ? [{ operationId, label, backs }] : [];
    }),
  ];
}

/** What it does, the same to the author and the approver. */
export function takeBackSentence(
  def: unknown,
  { label, sourceEntityId, target }: TakeBackDeclaration,
): string {
  const name = (operationId: string | undefined) =>
    `“${String(rows(def, 'operations').find((op) => op.operationId === operationId)?.label ?? operationId ?? '')}”`;
  const source = labelOf(def, sourceEntityId);
  const types = bindOne(def, {
    label,
    sourceEntityId,
    target,
  } as TakeBackDeclaration);
  return [
    `“${label}” on “${source}” takes back everything the last press of ${name(target.pressOperationId)} on that record made, while nothing has happened with it.`,
    ...types.map(
      ({ entityId, callOffOperationIds }) =>
        `Each “${labelOf(def, entityId)}” is called off by ${listOr([...new Set(callOffOperationIds.map(name))])}.`,
    ),
    ...(target.backOperationId
      ? [`The “${source}” goes back by ${name(target.backOperationId)}.`]
      : []),
    'All of them are taken back or none: when one was changed, moved or worked on, was clocked on, holds a part, a booking, a paper or a signature, or is named by another record, nothing is, and the page names it with what stands on it.',
    'A person reads the list first, gives a reason and says yes. The records stay in the history as called off, and their numbers are not given again.',
    `It takes the right of ${name(target.pressOperationId)} itself, and the right of each action that calls a record off. Nobody gets a new right.`,
  ].join(' ');
}
