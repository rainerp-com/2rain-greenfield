import { z } from 'zod';

import {
  linkableAction,
  LINKED_STEP_LIMIT,
  linkableBooking,
  linkableMove,
  stepListProblem,
  type ListedStepFacts,
} from '../../canonical-model/src/linked-step.js';
import { LIST_AND_OPENED_RECORD } from '../../canonical-model/src/opened-record.js';
import { blockedStatesOf } from '../../canonical-model/src/record-hold.js';
import { isTenantId } from './apply/shared.js';
import { approvedStepSentence } from './approved-step-words.js';
import { OpenedRecordDraft } from './opened-record.js';
import { relationLabels } from './relation-labels.js';
import {
  actionStepSentence,
  goesOnSentence,
  stepListSentence,
  stepPlace,
} from './step-list-words.js';
import type { StepActionKind } from '../../canonical-model/src/step-catalog.js';

/**
 * CUSTOMIZE-FORMS-1: the catalog the Customize screen form and the AI
 * drafter share for `addLinkedStep` (LINKED-STEP §2, "The block, as the
 * owner declares it"). Every choice is listed from the release: a record
 * type you built with a lifecycle, one of its moves a person confirms, one
 * single stored link of it, and a linkable operation of the linked type
 * (read through `linkableBooking`, so a later linkable operation is offered
 * without a change here), or a move of the linked type (`linkableMove`,
 * LINKED-MOVE-REDO-1). The compiler stays the authority; the catalog
 * applies its definition-level rules and the two storage rules it can read
 * from the definition (company-owned on both sides, no shared ownership
 * tree), so neither the form nor the drafter offers a step it refuses.
 */

type Row = Record<string, unknown>;
/** Admission M8: operation keys that write outside the state move. */
const MOVE_STEP_REFUSED_KEYS = [
  'booking',
  'changeApproval',
  'stagedChangeWriter',
  'custody',
  'stockBinding',
  'documentPosting',
] as const;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Row).targetId as string | undefined)
    : undefined;
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';

export interface LinkedStepMove {
  /** The move's label: what `addLinkedStep.action` names. */
  readonly action: string;
  readonly from: string;
  readonly to: string;
  /** ONE-DOOR-1: the move needs an approval, which then covers the step too. */
  readonly needsApproval?: true;
  /**
   * BOOKING-EDGES-1: the links over which a later action of this record still
   * moves the linked one on from a stage that stops bookings. Only then does
   * the form propose that the record keeps it: a closed hire keeps nothing.
   */
  readonly movesLater?: readonly string[];
  /** STEPS-1: the steps the action does already, in order; a new one is last. */
  readonly does?: readonly {
    readonly link?: string;
    readonly operation: string;
    readonly words: string;
    /** An engine action: a move added later still runs before it. */
    readonly acts?: true;
    /** The owner said that the action goes on without it. */
    readonly mayStayUndone?: true;
    readonly facts: ListedStepFacts;
  }[];
  /** GREEN-TAG-1: it opens a record, so it takes no engine action. */
  readonly opens?: true;
  /** The stage it leads to, for the rules of a list. */
  readonly leadsTo?: string;
}

export interface LinkedStepChoice {
  /** The single stored link the step follows; absent: the record itself. */
  readonly link?: string;
  readonly linkLabel: string;
  readonly targetEntityId: string;
  readonly targetLabel: string;
  /** A linkable operation of the linked record type. */
  readonly operation: string;
  readonly operationLabel: string;
  /** The linked move runs only with its own approval (LINKED-STEP-MOVE-2). */
  readonly needsApproval?: true;
  /**
   * BOOKING-EDGES-1: the step goes between two stages that stop bookings, so
   * the owner says whether the record still has the linked one after it.
   */
  readonly asksKeeps?: true;
  /** STEPS-1 (d): a move, so the owner may let the action go on without it. */
  readonly mayStayUndone?: true;
  /** STEPS-1 (c): an engine action of the catalogue. */
  readonly acts?: StepActionKind;
  /** The only moves after which its button works, when it needs a stage. */
  readonly onlyAfter?: readonly string[];
  /** What the rules of a list ask of it. */
  readonly facts: ListedStepFacts;
}

/** A step a move already does, which the owner may take off. */
export interface LinkedStepRemoval {
  readonly entityId: string;
  readonly label: string;
  readonly action: string;
  readonly targetLabel: string;
  readonly operationLabel: string;
  /** STEPS-1: named when the action does more than one step. */
  readonly link?: string;
  readonly operation?: string;
  /** On the record itself, not on one it links to. */
  readonly own?: true;
}

export interface LinkedStepTarget {
  readonly entityId: string;
  readonly label: string;
  readonly moves: readonly LinkedStepMove[];
  readonly steps: readonly LinkedStepChoice[];
}

/** The drafted choice: every ID is one the catalog listed. */
export const LinkedStepDraft = z.strictObject({
  kind: z.literal('addLinkedStep'),
  entity: z.string().min(1).max(180).meta({ description: 'ID' }),
  action: z.string().trim().min(1).max(80),
  link: z.string().min(1).max(180).meta({ description: 'ID' }).optional(),
  operation: z.string().min(1).max(180).meta({ description: 'ID' }).optional(),
  /** Only for a step listed with asksKeeps: does the record still have the
   * linked one afterwards (true), or does it pass it on (false)? */
  keeps: z.boolean().optional(),
  /** The action goes on when the linked record's own rules refuse this move. */
  whenRefused: z.literal('goOn').optional(),
  /** Takes a step the move already does off; named when it does several. */
  remove: z.literal(true).optional(),
  /** GREEN-TAG-1: the step (`operation`) opens this listed record. */
  opens: OpenedRecordDraft.optional(),
});

/** Every step a move of a record type the owner built does today. */
export function linkedStepRemovals(source: unknown): LinkedStepRemoval[] {
  const labelOf = (key: string, id: string, value: unknown) =>
    String(rows(source, key).find((r) => r[id] === value)?.label ?? value);
  return rows(source, 'stateMachines')
    .filter(active)
    .flatMap((machine) => {
      const entityId = String(targetOf(machine.entity));
      if (!isTenantId(entityId)) return [];
      return rows(machine, 'transitions').flatMap((t) =>
        rows(t, 'linkedSteps').map((step, _at, all) => {
          const relation = rows(source, 'relations').find(
            (r) => r.relationId === step.relationId,
          );
          return {
            entityId,
            label: labelOf('entities', 'entityId', entityId),
            action: String(t.label),
            targetLabel: labelOf(
              'entities',
              'entityId',
              targetOf(relation?.targetEntity ?? machine.entity),
            ),
            operationLabel: labelOf(
              'operations',
              'operationId',
              step.operationId,
            ),
            ...(step.relationId ? {} : { own: true as const }),
            ...(all.length > 1
              ? {
                  ...(step.relationId ? { link: String(step.relationId) } : {}),
                  operation: String(step.operationId),
                }
              : {}),
          };
        }),
      );
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function linkedStepTargets(source: unknown): LinkedStepTarget[] {
  const entities = new Map(
    rows(source, 'entities').map((e) => [String(e.entityId), e]),
  );
  const label = (id: string) => String(entities.get(id)?.label ?? id);
  const linkLabel = relationLabels(source);
  const companyOwned = (id: string) => {
    const entity = entities.get(id);
    return (
      active(entity) &&
      isTenantId(id) &&
      entity.companyOwnership === 'entityOwned'
    );
  };
  const relations = rows(source, 'relations').filter(active);
  const owners = new Map<string, string[]>();
  for (const r of relations)
    if (r.ownership === 'parentScopedChild') {
      const child = String(targetOf(r.sourceEntity));
      owners.set(child, [
        ...(owners.get(child) ?? []),
        String(targetOf(r.targetEntity)),
      ]);
    }
  const tree = (id: string) => {
    const seen = new Set<string>();
    const walk = (next: string) => {
      if (seen.has(next)) return;
      seen.add(next);
      for (const parent of owners.get(next) ?? []) walk(parent);
    };
    walk(id);
    return seen;
  };
  const operations = rows(source, 'operations');
  const machines = rows(source, 'stateMachines').filter(active);
  const customerLinks = rows(source, 'customerLinks');
  const decided = new Set(
    customerLinks.flatMap((link) => {
      const purpose = link.purpose as Row | undefined;
      return purpose?.kind === 'decide'
        ? [
            String(purpose.approveOperationId),
            String(purpose.declineOperationId),
          ]
        : [];
    }),
  );
  const customerLinked = new Set(
    customerLinks.flatMap((link) => {
      const kind = (link.purpose as Row | undefined)?.kind;
      return kind === 'sign' || kind === 'decide'
        ? [String(link.entityId)]
        : [];
    }),
  );
  // Rule 4: two record types never step into each other.
  const stepsInto = new Set<string>();
  for (const machine of machines)
    for (const t of rows(machine, 'transitions'))
      for (const step of rows(t, 'linkedSteps')) {
        const relation = relations.find(
          (r) => r.relationId === step.relationId,
        );
        if (relation)
          stepsInto.add(
            `${String(targetOf(machine.entity))}\u0000${String(targetOf(relation.targetEntity))}`,
          );
      }
  /** `Send out on the Visit`: a step the action does already. */
  const stepWords = (step: Row, ownId: string) => {
    const operation = operations.find(
      (op) => op.operationId === step.operationId,
    );
    const relation = relations.find((r) => r.relationId === step.relationId);
    return `${String(operation?.label ?? step.operationId)} on the ${label(String(targetOf(relation?.targetEntity) ?? ownId))}`;
  };
  const factsOf = (
    operation: string,
    on: string,
    link: string | undefined,
  ): ListedStepFacts => {
    const act = linkableAction(
      source as Parameters<typeof linkableAction>[0],
      operation,
      on,
    );
    const move = linkableMove(
      source as Parameters<typeof linkableMove>[0],
      operation,
      on,
    );
    return {
      ...(link ? { link } : {}),
      operation,
      family: act ? 'action' : move ? 'move' : 'booking',
      ...(act?.kind ? { acts: act.kind } : {}),
      ...(act?.stateIds ? { stateIds: act.stateIds } : {}),
      ...(move?.toStateId ? { leadsTo: move.toStateId } : {}),
    };
  };
  const targets: LinkedStepTarget[] = [];
  for (const machine of machines) {
    const entityId = String(targetOf(machine.entity));
    if (!companyOwned(entityId)) continue;
    const states = rows(machine, 'states');
    const stateLabel = (ref: unknown) =>
      String(
        states.find((s) => s.stateId === targetOf(ref))?.label ?? targetOf(ref),
      );
    const moves = rows(machine, 'transitions').flatMap((t) => {
      const ops = operations.filter(
        (op) =>
          active(op) &&
          (op.effect as Row | undefined)?.kind === 'transitionStateEffect' &&
          targetOf((op.effect as Row).transition) === t.transitionId,
      );
      const later = [
        ...new Set(
          laterMoves(source, machine, t).flatMap((one) =>
            one.stopped ? [one.link] : [],
          ),
        ),
      ].sort();
      // Rules 1 (no argument may rewrite the link), 6 and 7, and a move a
      // person confirms.
      const already = rows(t, 'linkedSteps');
      return already.length < LINKED_STEP_LIMIT &&
        !rows(t, 'argumentFields').length &&
        !rows(t.approval, 'argumentFields').length &&
        ops.length === 1 &&
        ops[0]!.confirmation === 'humanRequired' &&
        !decided.has(String(ops[0]!.operationId))
        ? [
            {
              action: String(t.label),
              from: stateLabel(t.fromState),
              to: stateLabel(t.toState),
              ...(targetOf(t.toState) ? { leadsTo: targetOf(t.toState)! } : {}),
              ...(t.approval === undefined
                ? {}
                : { needsApproval: true as const }),
              ...(ops[0]!.opens ? { opens: true as const } : {}),
              ...(later.length ? { movesLater: later } : {}),
              ...(already.length
                ? {
                    does: already.map((step) => ({
                      ...(step.relationId
                        ? { link: String(step.relationId) }
                        : {}),
                      operation: String(step.operationId),
                      words: stepWords(step, entityId),
                      facts: factsOf(
                        String(step.operationId),
                        String(
                          targetOf(
                            relations.find(
                              (r) => r.relationId === step.relationId,
                            )?.targetEntity,
                          ) ?? entityId,
                        ),
                        step.relationId ? String(step.relationId) : undefined,
                      ),
                      ...(step.whenRefused
                        ? { mayStayUndone: true as const }
                        : {}),
                      ...(step.operationKind === 'action'
                        ? { acts: true as const }
                        : {}),
                    })),
                  }
                : {}),
            },
          ]
        : [];
    });
    if (!moves.length) continue;
    const own = tree(entityId);
    /** STEPS-1 (c): the engine actions of one record type, as the catalogue has them. */
    const actions = (
      target: string,
      through?: { readonly link: string; readonly linkLabel: string },
    ): LinkedStepChoice[] =>
      operations.flatMap((op) => {
        const act = linkableAction(
          source as Parameters<typeof linkableAction>[0],
          String(op.operationId),
          target,
        );
        if (!act?.kind) return [];
        // Its button may need a stage; on the record itself that is the stage
        // the move leads to.
        const onlyAfter =
          through || !act.stateIds
            ? undefined
            : rows(machine, 'transitions')
                .filter((t) =>
                  act.stateIds!.includes(String(targetOf(t.toState))),
                )
                .map((t) => String(t.label));
        if (onlyAfter && !moves.some((m) => onlyAfter.includes(m.action)))
          return [];
        return [
          {
            ...(through ?? { linkLabel: '' }),
            targetEntityId: target,
            targetLabel: label(target),
            operation: String(op.operationId),
            operationLabel: String(op.label ?? op.operationId),
            acts: act.kind,
            facts: factsOf(String(op.operationId), target, through?.link),
            ...(onlyAfter ? { onlyAfter } : {}),
          },
        ];
      });
    const steps: LinkedStepChoice[] = actions(entityId);
    steps.push(
      ...relations.flatMap((relation) => {
        const target = String(targetOf(relation.targetEntity));
        if (
          targetOf(relation.sourceEntity) !== entityId ||
          relation.ownership !== 'reference' ||
          relation.cardinality !== 'manyToOne' ||
          target === entityId ||
          !companyOwned(target) ||
          stepsInto.has(`${target}\u0000${entityId}`)
        )
          return [];
        const engine = [...own].some((id) => tree(target).has(id))
          ? []
          : actions(target, {
              link: String(relation.relationId),
              linkLabel: linkLabel(String(relation.relationId)),
            });
        return engine.concat(
          operations.flatMap((op): LinkedStepChoice[] => {
            // LINKED-MOVE-REDO-1: a move of the linked type a person confirms,
            // with no values or step of its own (`linkableMove`), and
            // none of the bindings admission refuses (M8) nor a type customers
            // sign or decide on (M9, M11). Progress (M7) is the compiler's.
            const move = linkableMove(
              source as Parameters<typeof linkableMove>[0],
              String(op.operationId),
              target,
            );
            if (move) {
              if (
                move.problem !== null ||
                !active(op) ||
                MOVE_STEP_REFUSED_KEYS.some((key) => key in op) ||
                decided.has(String(op.operationId)) ||
                customerLinked.has(target) ||
                [...own].some((id) => tree(target).has(id))
              )
                return [];
              return [
                {
                  link: String(relation.relationId),
                  linkLabel: linkLabel(String(relation.relationId)),
                  targetEntityId: target,
                  targetLabel: label(target),
                  operation: String(op.operationId),
                  operationLabel: String(op.label ?? op.operationId),
                  ...(move.needsApproval
                    ? { needsApproval: true as const }
                    : {}),
                  ...(betweenStopped(source, String(op.operationId))
                    ? { asksKeeps: true as const }
                    : {}),
                  mayStayUndone: true as const,
                  facts: factsOf(
                    String(op.operationId),
                    target,
                    String(relation.relationId),
                  ),
                },
              ];
            }
            const booking = linkableBooking(op as never);
            if (!booking || booking.ownerEntity !== target) return [];
            const theirs = new Set([
              ...tree(target),
              ...tree(booking.resourceEntity),
            ]);
            if ([...own].some((id) => theirs.has(id))) return [];
            return [
              {
                link: String(relation.relationId),
                linkLabel: linkLabel(String(relation.relationId)),
                targetEntityId: target,
                targetLabel: label(target),
                operation: String(op.operationId),
                operationLabel: String(op.label ?? op.operationId),
                facts: factsOf(
                  String(op.operationId),
                  target,
                  String(relation.relationId),
                ),
              },
            ];
          }),
        );
      }),
    );
    if (steps.length)
      targets.push({ entityId, label: label(entityId), moves, steps });
  }
  return targets.sort((a, b) => a.label.localeCompare(b.label));
}

/** The stages a move goes between, with those of its type that stop bookings. */
export function stepEdge(
  source: unknown,
  operationId: string,
): {
  readonly from: string;
  readonly to: string;
  readonly stopped: ReadonlySet<string>;
} | null {
  const operation = rows(source, 'operations').find(
    (op) => op.operationId === operationId,
  );
  const id = targetOf((operation?.effect as Row | undefined)?.transition);
  for (const machine of rows(source, 'stateMachines')) {
    const move = rows(machine, 'transitions').find(
      (t) => t.transitionId === id,
    );
    if (!active(machine) || !move) continue;
    const stopped = blockedStatesOf(
      rows(source, 'operations'),
      String(targetOf(machine.entity)),
      String(
        (machine.stateField as Row | undefined)?.fieldId ??
          String(machine.machineId).replace(':', ':derived_state_field.'),
      ),
    );
    return {
      from: String(targetOf(move.fromState)),
      to: String(targetOf(move.toState)),
      stopped,
    };
  }
  return null;
}
/** The steps, by link, of the actions that can follow `after`: the stage each
 * moves the linked record on from, and whether it stops bookings today. */
function laterMoves(source: unknown, machine: Row, after: Row) {
  const moves = rows(machine, 'transitions');
  const reached = new Set([targetOf(after.toState)]);
  const found: { link: string; from: string; stopped: boolean }[] = [];
  for (const state of reached)
    for (const move of moves) {
      if (targetOf(move.fromState) !== state) continue;
      reached.add(targetOf(move.toState));
      if (move === after) continue;
      for (const step of rows(move, 'linkedSteps')) {
        const edge = stepEdge(source, String(step.operationId));
        if (edge)
          found.push({
            link: String(step.relationId),
            from: edge.from,
            stopped: edge.stopped.has(edge.from),
          });
      }
    }
  return found;
}

/** A step an action does today that moves the linked record. */
export interface LiveMoveStep {
  readonly stepId: string;
  /** The record type and action that do it, as `addLinkedStep` names them. */
  readonly entity: string;
  readonly action: string;
  /** The link the step follows, which tells it from another of the action. */
  readonly link: string;
  readonly record: string;
  readonly targetEntityId: string;
  readonly target: string;
  readonly operation: string;
  readonly operationLabel: string;
  /** The linked record's stages it goes between, and those that stop bookings. */
  readonly edge: NonNullable<ReturnType<typeof stepEdge>>;
  readonly keeps: boolean;
  /** Its own action cancels the record, so it lets go whatever it does. */
  readonly cancels: boolean;
  /** The stages from which a later action still moves the linked record on:
   * the form proposes yes when the list being chosen has one of them. */
  readonly laterFrom: readonly string[];
}

export function liveMoveSteps(source: unknown): LiveMoveStep[] {
  const labelOf = (key: string, id: string, value: unknown) =>
    String(rows(source, key).find((r) => r[id] === value)?.label ?? value);
  return rows(source, 'stateMachines')
    .filter(active)
    .flatMap((machine) =>
      rows(machine, 'transitions').flatMap((t) =>
        rows(t, 'linkedSteps').flatMap((step) => {
          const edge =
            step.operationKind === 'move'
              ? stepEdge(source, String(step.operationId))
              : null;
          if (!edge) return [];
          const entity = String(targetOf(machine.entity));
          const relation = rows(source, 'relations').find(
            (r) => r.relationId === step.relationId,
          );
          const targetEntityId = String(targetOf(relation?.targetEntity));
          return [
            {
              stepId: String(step.stepId),
              entity,
              action: String(t.label),
              link: String(step.relationId),
              record: labelOf('entities', 'entityId', entity),
              targetEntityId,
              target: labelOf('entities', 'entityId', targetEntityId),
              operation: String(step.operationId),
              operationLabel: labelOf(
                'operations',
                'operationId',
                step.operationId,
              ),
              edge,
              keeps: step.keeps === true,
              cancels: t.meaning === 'cancels',
              laterFrom: [
                ...new Set(
                  laterMoves(source, machine, t).flatMap((one) =>
                    one.link === step.relationId ? [one.from] : [],
                  ),
                ),
              ].sort(),
            },
          ];
        }),
      ),
    );
}

/** A step for which the stages do not say who has the linked record after it. */
export const asksWhoHas = (
  { edge, cancels }: Pick<LiveMoveStep, 'edge' | 'cancels'>,
  stopped: ReadonlySet<string> = edge.stopped,
): boolean => !cancels && stopped.has(edge.from) && stopped.has(edge.to);

/** Does this move go from one stage that stops bookings to another? */
export function betweenStopped(source: unknown, operationId: string): boolean {
  const edge = stepEdge(source, operationId);
  return !!edge && asksWhoHas({ edge, cancels: false });
}

/** The owner's word, in the form, for the approver and for the assistant. */
export const keepsQuestion = (target: string) =>
  `After this, does this record still have the ${target}?`;
/** One step whose answer a change of the booking rule carries or lacks. */
export const askedStep = ({
  record,
  action,
  operationLabel,
  target,
}: Pick<LiveMoveStep, 'record' | 'action' | 'operationLabel' | 'target'>) =>
  `“${action}” on ${record} (it also does “${operationLabel}” on the ${target})`;
export const keepsSentence = (
  record: string,
  target: string,
  keeps: boolean,
): string =>
  keeps
    ? `After this the ${record} still has the ${target}: the ${target} cannot be booked until the ${record} lets it go.`
    : `After this the ${record} no longer has the ${target}: it passes it on as it stands, for whoever may bring it back.`;

const sameLabel = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The `addLinkedStep` member for a listed choice: the record type, one of
 * its listed moves (by label) and one listed link and operation. Anything
 * not listed is refused here, before apply.
 */
export function draftLinkedStep(
  targets: readonly LinkedStepTarget[],
  input: unknown,
): {
  readonly kind: 'addLinkedStep';
  readonly entity: string;
  readonly action: string;
  readonly link?: string;
  readonly operation: string;
  readonly keeps?: true;
  readonly whenRefused?: 'goOn';
} {
  const choice = LinkedStepDraft.parse(input);
  if (choice.remove)
    throw new Error('Taking a linked step off names no new step.');
  const target = targets.find((t) => t.entityId === choice.entity);
  if (!target)
    throw new Error(
      'Choose a listed record type you built with a lifecycle and a link to a record it can do a step on.',
    );
  const move = target.moves.find((m) => sameLabel(m.action, choice.action));
  if (!move)
    throw new Error(
      `Choose one of the moves of ${target.label} a person confirms: ${target.moves.map((m) => m.action).join(', ')}.`,
    );
  const step = target.steps.find(
    (s) => s.link === choice.link && s.operation === choice.operation,
  );
  if (!step)
    throw new Error(
      `Choose one of the listed steps of ${target.label}: ${target.steps.map((s) => (s.link ? `${s.linkLabel}: ${s.operationLabel}` : s.operationLabel)).join(', ')}.`,
    );
  if (step.acts && move.opens) throw new Error(LIST_AND_OPENED_RECORD);
  if (step.onlyAfter && !step.onlyAfter.includes(move.action))
    throw new Error(
      `${step.operationLabel} does not work in the stage ${move.action} leads to. It works after ${step.onlyAfter.join(', ')}.`,
    );
  if (
    move.does?.some(
      (done) => done.link === step.link && done.operation === step.operation,
    )
  )
    throw new Error(
      `${move.action} already does ${step.operationLabel} on the ${step.targetLabel}. Choose another step, or take that one off first.`,
    );
  const list = (move.does ?? []).map(({ facts }) => facts);
  const at = step.acts ? -1 : list.findIndex((x) => x.family === 'action');
  list.splice(at < 0 ? list.length : at, 0, step.facts);
  const problem = stepListProblem(list, move.leadsTo);
  if (problem) throw new Error(problem);
  if (choice.whenRefused && !step.mayStayUndone)
    throw new Error(
      `${step.operationLabel} either happens or stops the action; only a move of a linked record may stay undone.`,
    );
  if ((choice.keeps !== undefined) !== (step.asksKeeps === true))
    throw new Error(
      step.asksKeeps
        ? `Say yes or no. ${keepsQuestion(step.targetLabel)}`
        : `${step.operationLabel} does not go between two stages that stop bookings, so there is nothing to say about who has the ${step.targetLabel} afterwards.`,
    );
  return {
    kind: 'addLinkedStep',
    entity: target.entityId,
    action: move.action,
    ...(step.link ? { link: step.link } : {}),
    operation: step.operation,
    ...(choice.keeps ? { keeps: true as const } : {}),
    ...(choice.whenRefused ? { whenRefused: choice.whenRefused } : {}),
  };
}

/**
 * LINKED-STEP-MOVE-2: the `addLinkedStep` member that takes a listed step
 * off, for the screen form and the drafter alike.
 */
export function draftLinkedStepRemoval(
  removals: readonly LinkedStepRemoval[],
  input: unknown,
): {
  readonly kind: 'addLinkedStep';
  readonly entity: string;
  readonly action: string;
  readonly remove: true;
  readonly link?: string;
  readonly operation?: string;
} {
  const choice = LinkedStepDraft.parse(input);
  const does = removals.filter(
    (r) => r.entityId === choice.entity && sameLabel(r.action, choice.action),
  );
  const found = does.find(
    (r) => r.link === choice.link && r.operation === choice.operation,
  );
  if (!found && does.length > 1)
    throw new Error(
      `${does[0]!.action} does ${String(does.length)} steps. Say which one to take off: ${does.map((r) => `${r.operationLabel} on the ${r.targetLabel}`).join(', ')}.`,
    );
  if (!found || choice.whenRefused !== undefined)
    throw new Error('Choose a listed move that does a linked step today.');
  return {
    kind: 'addLinkedStep',
    entity: found.entityId,
    action: found.action,
    remove: true,
    ...(found.operation
      ? {
          ...(found.link ? { link: found.link } : {}),
          operation: found.operation,
        }
      : {}),
  };
}

/** Which record a step is on: the record itself, or one it links to. */
export const stepOnWords = (
  removal: Pick<LinkedStepRemoval, 'targetLabel' | 'own'>,
): string =>
  removal.own
    ? `the ${removal.targetLabel} itself`
    : `the ${removal.targetLabel} it links to`;

/** What the assistant reads of a target: the choices, not their rules. */
export const listedForAssistant = (target: LinkedStepTarget): string =>
  JSON.stringify(target, (key, value: unknown) =>
    key === 'facts' || key === 'leadsTo' ? undefined : value,
  );

/** The sentence the form shows for taking a step off. */
export function linkedStepRemovalSentence(removal: LinkedStepRemoval): string {
  return `${removal.action} on a ${removal.label} no longer also does ${removal.operationLabel} on ${stepOnWords(removal)}. ${removal.operation ? 'Its other steps stay. ' : ''}Records already moved stay as they are.`;
}

/** The sentence the form and the drafter show for a choice. */
export function linkedStepSentence(
  target: LinkedStepTarget,
  move: LinkedStepMove,
  step: LinkedStepChoice,
  keeps = false,
  whenRefused?: 'goOn',
): string {
  const does = move.does ?? [];
  const added = {
    words: `${step.operationLabel} on the ${step.targetLabel}`,
    mayStayUndone: whenRefused !== undefined,
  };
  const at = step.acts ? -1 : does.findIndex(({ acts }) => acts);
  const order = does.map(({ words, mayStayUndone }) => ({
    words,
    mayStayUndone: mayStayUndone ?? false,
  }));
  order.splice(at < 0 ? order.length : at, 0, added);
  const list = does.length
    ? ` ${stepListSentence(target.label, move.action, order)}`
    : '';
  if (step.acts)
    return `${actionStepSentence(
      target.label,
      move.action,
      stepPlace(
        step.operationLabel,
        step.targetLabel,
        step.link ? step.linkLabel : null,
      ),
      step.acts,
    )}${step.link ? ' If the link is empty, the move stops.' : ''}${list}${move.needsApproval ? ` ${approvedStepSentence(target.label, move.action, step.targetLabel)}` : ''}`;
  return `When a person moves a ${target.label} by ${move.action} (${move.from} to ${move.to}), the same confirmation also does ${step.operationLabel} on the ${step.targetLabel} its ${step.linkLabel} link names, recorded when they confirm. If the link is empty, the move stops.${list}${whenRefused ? ` ${goesOnSentence(target.label, step.targetLabel, step.operationLabel)}` : ''}${step.needsApproval && !whenRefused ? ` ${step.operationLabel} needs its own approval: without one that covers the ${step.targetLabel} as it is, neither record moves.` : ''}${move.needsApproval ? ` ${approvedStepSentence(target.label, move.action, step.targetLabel)}` : ''}${step.asksKeeps ? ` ${keepsSentence(target.label, step.targetLabel, keeps)}` : ''}`;
}
