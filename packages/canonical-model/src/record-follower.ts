/**
 * RECORD-FOLLOWS-1: what holds together in "a record that follows", and the
 * resolved form the runtime reads. Customize and the compiler call the same
 * check; what a stage means comes from `billStagesOf`, never from its name.
 */
import { billStagesOf } from './bill-stages.js';
import type {
  DocumentGenerationCreateTarget,
  DocumentGenerationDeclaration,
} from './document-generation-schema.js';
import { sourceTitleFieldId } from './due-again-title.js';
import type { RecordFollower } from './record-follower-schema.js';

export * from './record-follower-schema.js';

/**
 * A runtime below this rung would save the first record and leave its follower
 * as it was, without a word, so a release that declares one asks for it.
 * Provisional; renumbered at integration.
 */
export const RECORD_FOLLOWER_OPERATION_READER = 234;
/** A follower may have a follower, and that one another. */
export const FOLLOWERS_DEEP = 3;

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const value = (def as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const ref = (value: unknown): string =>
  String((value as { targetId?: unknown } | null | undefined)?.targetId ?? '');
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';

export const recordFollowersOf = (def: unknown) =>
  rows(def, 'recordFollowers') as unknown as readonly RecordFollower[];
export const declaresRecordFollowers = (def: unknown): boolean =>
  recordFollowersOf(def).length > 0;

/** One entry with all it names resolved, as the surface manifest carries it. */
export interface BoundFollower extends RecordFollower {
  readonly buttonLabel: string;
  readonly sourceEntityId: string;
  readonly sourceLabel: string;
  /** The follower's type, and its link to the first record. */
  readonly entityId: string;
  readonly label: string;
  readonly backLinkRelationId: string;
  /** The follower's own Edit, which moves its date. */
  readonly updateOperationId: string;
  /** The record the first one is a line of: its Save may change the line. */
  readonly lineOf?: { readonly relationId: string; readonly entityId: string };
  readonly aboveEntityId?: string;
  /** The text the first record and the follower are known by. */
  readonly sourceTitleFieldId?: string;
  readonly titleFieldId?: string;
}

/** The followers of a release, from its surface manifest. */
export const boundFollowersOf = (payload: unknown): readonly BoundFollower[] =>
  rows(payload, 'recordFollowers') as unknown as readonly BoundFollower[];

class Unfit extends Error {}
const unfit = (sentence: string): never => {
  throw new Unfit(sentence);
};

/** The one lifecycle of a type: its first stage and its actions. */
export function followerActions(def: unknown, entityId: string) {
  const machine = rows(def, 'stateMachines').find(
    (one) => active(one) && ref(one.entity) === entityId,
  );
  const operations = rows(def, 'operations').filter(active);
  return {
    first: machine && ref(machine.initialState),
    stages: rows(machine, 'states').map((state) => ({
      id: String(state.stateId),
      label: String(state.label ?? state.stateId),
    })),
    actions: rows(machine, 'transitions').flatMap((move) => {
      const operation = operations.find(
        (op) =>
          ref((op.effect as Row | undefined)?.transition) ===
          String(move.transitionId),
      );
      return operation
        ? [
            {
              operationId: String(operation.operationId),
              label: String(operation.label ?? 'this action'),
              from: ref(move.fromState),
              to: ref(move.toState),
              /** Pressed with nothing but the record: no value, approval or
               * step of its own that a person would have to read first. */
              plain:
                move.approval === undefined &&
                rows(move, 'argumentFields').length === 0 &&
                rows(move, 'linkedSteps').length === 0,
            },
          ]
        : [];
    }),
  };
}

/** Whether a stage of this type is called off by its own design. */
export const calledOffStages = (
  def: unknown,
  entityId: string,
): ReadonlySet<string> =>
  new Set(
    billStagesOf(def, entityId)
      .filter(({ cancelled }) => cancelled)
      .map(({ id }) => id),
  );

/** A button that can make a follower: one record, once, linked back. */
export const followerButton = (
  generation: DocumentGenerationDeclaration | undefined,
): generation is DocumentGenerationDeclaration & {
  readonly target: DocumentGenerationCreateTarget & {
    readonly backLinkRelationId: string;
  };
} =>
  generation?.target.kind === 'create' &&
  generation.target.repeat === 'once' &&
  !generation.target.perLine &&
  !generation.target.perLinked &&
  generation.target.backLinkRelationId !== undefined &&
  /:entity\.custom_/u.test(generation.target.entityId);

/** Fields the application works out: nobody, and no follower, writes them. */
const workedOut = (def: unknown): ReadonlySet<string> =>
  new Set(
    ['derivedDecimals', 'derivedTotals', 'rollups']
      .flatMap((key) => rows(def, key))
      .map((one) => String(one.fieldId)),
  );

/** The plain dates of a type: `write`, only those a person may change. */
export function followerDates(
  def: unknown,
  entityId: string,
  write: boolean,
): readonly { readonly id: string; readonly label: string }[] {
  const kept = write ? workedOut(def) : new Set<string>();
  return rows(def, 'fields')
    .filter(
      (field) =>
        active(field) &&
        ref(field.entity) === entityId &&
        (field.fieldType as Row | undefined)?.kind === 'dateFieldType' &&
        !kept.has(String(field.fieldId)),
    )
    .map((field) => ({
      id: String(field.fieldId),
      label: String(field.label),
    }));
}

function bindOne(def: unknown, follower: RecordFollower): BoundFollower {
  const generation = (
    rows(
      def,
      'documentGenerations',
    ) as unknown as readonly DocumentGenerationDeclaration[]
  ).find(({ operationId }) => operationId === follower.operationId);
  if (!followerButton(generation))
    return unfit(
      'Choose a button that makes one record from the first one, once, with a link back to it.',
    );
  const { target, sourceEntityId, label: buttonLabel } = generation;
  const { entityId, backLinkRelationId } = target;
  const typeLabel = (id: string) =>
    String(rows(def, 'entities').find((e) => e.entityId === id)?.label ?? id);
  const [sourceLabel, label] = [typeLabel(sourceEntityId), typeLabel(entityId)];
  const { date, stateIds, above } = follower;
  if (!date && !stateIds)
    return unfit(
      `Say when a ${sourceLabel} needs a ${label}: when it has a date, when it is in a stage, or both.`,
    );
  if (date) {
    if (
      !followerDates(def, sourceEntityId, false).some((f) => f.id === date.from)
    )
      return unfit(`Choose a date of ${sourceLabel}.`);
    if (!followerDates(def, entityId, true).some((f) => f.id === date.to))
      return unfit(`Choose a date of ${label} that a person may change.`);
    if (!target.header.some((m) => m.from === date.from && m.to === date.to))
      return unfit(
        `“${buttonLabel}” does not copy that date into the ${label}. Let the button copy it, so the ${label} is made on the right day.`,
      );
  }
  const own = followerActions(def, sourceEntityId);
  const needsIn = (
    ids: readonly string[],
    stages: readonly { readonly id: string }[],
    of: string,
  ) => {
    if (ids.some((id) => !stages.some((stage) => stage.id === id)))
      unfit(`Choose stages of ${of}.`);
  };
  if (stateIds) needsIn(stateIds, own.stages, sourceLabel);
  const gate = generation.gateStateIds;
  if (gate && (!stateIds || stateIds.some((id) => !gate.includes(id))))
    return unfit(
      `“${buttonLabel}” works only in some stages of ${sourceLabel}. Choose the stages in which a ${label} is needed from those.`,
    );
  const relations = rows(def, 'relations').filter(active);
  const link =
    above &&
    relations.find(
      (r) =>
        r.relationId === above.relationId &&
        ref(r.sourceEntity) === sourceEntityId,
    );
  if (above) {
    if (!link) return unfit(`Choose a record that a ${sourceLabel} links to.`);
    const aboveId = ref(link.targetEntity);
    needsIn(
      above.stateIds,
      followerActions(def, aboveId).stages,
      typeLabel(aboveId),
    );
  }
  const theirs = followerActions(def, entityId);
  const over = calledOffStages(def, entityId);
  const action = (operationId: string) => {
    const found = theirs.actions.find((one) => one.operationId === operationId);
    if (!found) return unfit(`Choose an action of ${label}.`);
    if (!found.plain)
      return unfit(
        `“${found.label}” asks for a value, waits for an approval or does other steps too. Choose an action of ${label} that only changes its stage.`,
      );
    return found;
  };
  const off =
    follower.callOffOperationId === undefined
      ? undefined
      : action(follower.callOffOperationId);
  if (off && (off.from !== theirs.first || !over.has(off.to)))
    return unfit(
      `“${off.label}” cannot call a ${label} off: it must start in the first stage of a ${label} and lead to a stage that is marked as called off.`,
    );
  const up =
    follower.takeUpOperationId === undefined
      ? undefined
      : action(follower.takeUpOperationId);
  if (up && (!off || up.from !== off.to || up.to !== theirs.first))
    return unfit(
      `“${up.label}” cannot take a ${label} up again: it must lead from the stage it is called off in back to its first one.`,
    );
  const update = `${entityId.replace(':entity.', ':operation.')}_update`;
  if (
    !rows(def, 'operations').some(
      (op) => active(op) && op.operationId === update,
    )
  )
    return unfit(`A ${label} cannot be changed, so it cannot follow.`);
  const parent = relations.find(
    (r) =>
      r.ownership === 'parentScopedChild' &&
      ref(r.sourceEntity) === sourceEntityId,
  );
  const fields = rows(def, 'fields');
  const sourceTitle = sourceTitleFieldId(fields, sourceEntityId);
  const title = sourceTitleFieldId(fields, entityId);
  return {
    ...follower,
    buttonLabel,
    sourceEntityId,
    sourceLabel,
    entityId,
    label,
    backLinkRelationId,
    updateOperationId: update,
    ...(parent
      ? {
          lineOf: {
            relationId: String(parent.relationId),
            entityId: ref(parent.targetEntity),
          },
        }
      : {}),
    ...(link ? { aboveEntityId: ref(link.targetEntity) } : {}),
    ...(sourceTitle ? { sourceTitleFieldId: sourceTitle } : {}),
    ...(title ? { titleFieldId: title } : {}),
  };
}

/** No type follows itself, however many are between, and at most three deep. */
function refuseCircle(followers: readonly BoundFollower[]): void {
  const walk = (
    types: readonly { readonly id: string; readonly label: string }[],
  ): void => {
    const last = types.at(-1)!;
    for (const next of followers) {
      if (next.sourceEntityId !== last.id) continue;
      const path = [...types, { id: next.entityId, label: next.label }];
      const told = path.map(({ label }) => `“${label}”`).join(', then ');
      if (types.some(({ id }) => id === next.entityId))
        unfit(
          `These records would follow each other in a circle: ${told}. Take one of them out.`,
        );
      if (types.length > FOLLOWERS_DEEP)
        unfit(
          `At most ${String(FOLLOWERS_DEEP)} records follow one another: ${told} is one too many.`,
        );
      walk(path);
    }
  };
  for (const { sourceEntityId: id, sourceLabel: label } of followers)
    walk([{ id, label }]);
}

export function bindRecordFollowers(def: unknown): readonly BoundFollower[] {
  const bound = recordFollowersOf(def).map((one) => bindOne(def, one));
  const twice = bound.find(
    (one, at) =>
      bound.findIndex((other) => other.operationId === one.operationId) !== at,
  );
  if (twice)
    unfit(`A ${twice.label} already follows a ${twice.sourceLabel} this way.`);
  refuseCircle(bound);
  return bound;
}

/** Why the block does not hold together, in the owner's words; or null. */
export function recordFollowerProblem(def: unknown): string | null {
  try {
    bindRecordFollowers(def);
    return null;
  } catch (error) {
    if (error instanceof Unfit) return error.message;
    throw error;
  }
}
