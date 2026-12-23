import { z } from 'zod';

import {
  linkableBooking,
  linkableMove,
} from '../../canonical-model/src/linked-step.js';
import { blockedStatesOf } from '../../canonical-model/src/record-hold.js';
import { isTenantId } from './apply/shared.js';
import { approvedStepSentence } from './approved-step-words.js';
import { OpenedRecordDraft } from './opened-record.js';
import { relationLabels } from './relation-labels.js';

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
}

export interface LinkedStepChoice {
  /** The single stored link the step follows. */
  readonly link: string;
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
}

/** A step a move already does, which the owner may take off. */
export interface LinkedStepRemoval {
  readonly entityId: string;
  readonly label: string;
  readonly action: string;
  readonly targetLabel: string;
  readonly operationLabel: string;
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
  /** Takes the step the move already does off; link and operation left out. */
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
        rows(t, 'linkedSteps').map((step) => {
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
              targetOf(relation?.targetEntity),
            ),
            operationLabel: labelOf(
              'operations',
              'operationId',
              step.operationId,
            ),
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
      return t.linkedSteps === undefined &&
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
              ...(t.approval === undefined
                ? {}
                : { needsApproval: true as const }),
              ...(later.length ? { movesLater: later } : {}),
            },
          ]
        : [];
    });
    if (!moves.length) continue;
    const own = tree(entityId);
    const steps = relations.flatMap((relation) => {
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
      return operations.flatMap((op) => {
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
              ...(move.needsApproval ? { needsApproval: true as const } : {}),
              ...(betweenStopped(source, String(op.operationId))
                ? { asksKeeps: true as const }
                : {}),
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
          },
        ];
      });
    });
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
  readonly link: string;
  readonly operation: string;
  readonly keeps?: true;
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
      `Choose one of the listed steps of ${target.label}: ${target.steps.map((s) => `${s.linkLabel}: ${s.operationLabel}`).join(', ')}.`,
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
    link: step.link,
    operation: step.operation,
    ...(choice.keeps ? { keeps: true as const } : {}),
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
} {
  const choice = LinkedStepDraft.parse(input);
  const found = removals.find(
    (r) => r.entityId === choice.entity && sameLabel(r.action, choice.action),
  );
  if (!found || choice.link !== undefined || choice.operation !== undefined)
    throw new Error('Choose a listed move that does a linked step today.');
  return {
    kind: 'addLinkedStep',
    entity: found.entityId,
    action: found.action,
    remove: true,
  };
}

/** The sentence the form shows for taking a step off. */
export function linkedStepRemovalSentence(removal: LinkedStepRemoval): string {
  return `${removal.action} on a ${removal.label} no longer also does ${removal.operationLabel} on the ${removal.targetLabel} it links to. Records already moved stay as they are.`;
}

/** The sentence the form and the drafter show for a choice. */
export function linkedStepSentence(
  target: LinkedStepTarget,
  move: LinkedStepMove,
  step: LinkedStepChoice,
  keeps = false,
): string {
  return `When a person moves a ${target.label} by ${move.action} (${move.from} to ${move.to}), the same confirmation also does ${step.operationLabel} on the ${step.targetLabel} its ${step.linkLabel} link names, recorded when they confirm. If the link is empty, the move stops.${step.needsApproval ? ` ${step.operationLabel} needs its own approval: without one that covers the ${step.targetLabel} as it is, neither record moves.` : ''}${move.needsApproval ? ` ${approvedStepSentence(target.label, move.action, step.targetLabel)}` : ''}${step.asksKeeps ? ` ${keepsSentence(target.label, step.targetLabel, keeps)}` : ''}`;
}
