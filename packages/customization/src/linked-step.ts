import { COMPANY_RULE_STEP_LIMIT } from '../../canonical-model/src/logic-block.js';
import {
  mergedSteps,
  stepsOfMove,
  type MergedDesign,
} from '../../canonical-model/src/merged-steps.js';
import { canonicalize } from '@north-star/canonical-model';
import { z } from 'zod';

import { plainWords } from './refused-words.js';

import {
  issuedFacts,
  billsMeasured,
  linkableAction,
  LINKED_STEP_LIMIT,
  madeTypes,
  dateFields,
  settableFields,
  belongsTo,
  reachesRecordAbove,
  stepTargetOf,
  actionWritesEntry,
  stepEntryPlanned,
  undoneOnItsRecords,
  stepWritesEntry,
  stepFieldProblem,
  StepFieldValue,
  StepLine,
  type SettableField,
  linkableBooking,
  linkableMove,
  type StepSource,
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
  madePlace,
  storedStepPlace,
  setFieldWords,
  stepLabel,
  stepListSentence,
  stepPlace,
  ownRuleEntryWarning,
  twoEntriesWarning,
  undatedIssueWarning,
} from './step-list-words.js';
import {
  stepPosts,
  type StepActionKind,
} from '../../canonical-model/src/step-catalog.js';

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
    /** STEPS-2 (a): the field it sets, before everything else. */
    readonly field?: string;
    /** STEPS-2 (b), (c): the operation that makes what it posts. */
    readonly madeBy?: string;
    /** STEPS-2: it writes a journal entry where the company keeps books. */
    readonly writesEntry?: true;
    /** LEDGER-ENTRIES-1: an entry that never stands beside another one;
     * BILL-FIRST-1: or only beside the goods it is for. */
    readonly entryAlone?: true | 'butItsGoods';
    /** The owner said that the action goes on without it. */
    readonly mayStayUndone?: true;
    readonly press?: StepPress;
    readonly facts: ListedStepFacts;
  }[];
  /** GREEN-TAG-1: it opens a record, so it takes no engine action. */
  readonly opens?: true;
  /** The stage it leads to, for the rules of a list. */
  readonly leadsTo?: string;
  /** LEDGER-ENTRIES-1: its own posting rule posts the record. */
  readonly writesEntry?: true;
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
  /** DELIVER-UNIT-1: what is handed over or taken back is stock: the engine
   * moves its item from place to place with it. */
  readonly movesStock?: true;
  /** STEPS-1 (d): a move, so the owner may let the action go on without it. */
  readonly mayStayUndone?: true;
  /** STEPS-1 (c): an engine action of the catalogue. */
  readonly acts?: StepActionKind;
  /** STEPS-2 (b), (c): the step whose record it posts or edits: `link` is then
   * that step's, and only an action that does that step already may add it. */
  readonly madeBy?: string;
  readonly makerLabel?: string;
  /** STEPS-2: it writes a journal entry where the company keeps books. */
  readonly writesEntry?: true;
  /** LEDGER-ENTRIES-1: an entry that never stands beside another one. */
  readonly entryAlone?: true | 'butItsGoods';
  /** STEPS-2 (a): the fields the step may set, one for each step. */
  readonly fields?: readonly SettableField[];
  /** BILL-FIRST-1: the dates of the new record that a day of the record the
   * action is on can be copied into, and the dates it can be copied from. */
  readonly days?: {
    readonly into: readonly SettableField[];
    readonly from: readonly SettableField[];
  };
  /** BILL-FIRST-1: it posts a record that is there: said in the change. */
  readonly posts?: true;
  /** STEPS-2, B2: the date the books need on what it issues, and the Edit that
   * sets it: offered with the step, and missed in words without it. */
  readonly dates?: {
    readonly fieldId: string;
    readonly label: string;
    readonly operation: string;
  };
  /** The only moves after which its button works, when it needs a stage. */
  readonly onlyAfter?: readonly string[];
  /** LOST-UNIT-1B: what the step acts on, says or fills in; the draft names it
   * as it stands here. */
  readonly press?: StepPress;
  /** Its whole name in the form, where the operation's alone says too little. */
  readonly words?: string;
  /** It may find nothing to do, and the owner says whether the action goes on. */
  readonly mayFindNothing?: true;
  /** STAGE-BILLS-1: ... and then the action always goes on. */
  readonly goesOn?: true;
  /** LOST-UNIT-2: a line does it on the record it belongs to. */
  readonly above?: true;
  /** What the rules of a list ask of it. */
  readonly facts: ListedStepFacts;
}

/** LOST-UNIT-1B: the parts of a step that no link names. */
export const StepPress = z.strictObject({
  booked: z.string().min(1).max(180).optional(),
  onDay: z.string().min(1).max(180).optional(),
  addLine: StepLine.optional(),
  undoes: z.string().min(1).max(180).optional(),
});
export type StepPress = z.infer<typeof StepPress>;
export const samePress = (a: StepPress | undefined, b: StepPress | undefined) =>
  canonicalize((a ?? {}) as never) === canonicalize((b ?? {}) as never);
export const pressOf = (step: object): StepPress | undefined => {
  const parts = Object.fromEntries(
    (['booked', 'onDay', 'addLine', 'undoes'] as const).flatMap((part) =>
      (step as Row)[part] === undefined ? [] : [[part, (step as Row)[part]]],
    ),
  ) as StepPress;
  return Object.keys(parts).length ? parts : undefined;
};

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
  /** STEPS-2 (a): the field it sets. */
  readonly fieldId?: string;
  /** STEPS-2 (b), (c): the operation that makes what it posts, and its name. */
  readonly madeBy?: string;
  readonly makerLabel?: string;
  /** STEPS-2, B2: it dates an invoice that another step still issues. */
  readonly leavesUndated?: true;
  readonly press?: StepPress;
}

export interface LinkedStepTarget {
  readonly entityId: string;
  readonly label: string;
  readonly moves: readonly LinkedStepMove[];
  readonly steps: readonly LinkedStepChoice[];
  /** STEPS-2 (a): the records of which a field may be set, with the fields. */
  readonly sets?: readonly LinkedStepChoice[];
  /** STEPS-2 (b), (c): what posts the slip or invoice a step makes already. */
  readonly posts?: readonly LinkedStepChoice[];
  /** PAIRS-FIX-1: what is not in the lists above, and why, in words. */
  readonly leftOut?: readonly LinkedStepLeftOut[];
}

export interface LinkedStepLeftOut {
  /** An action of the record itself that takes no step. */
  readonly action?: string;
  /** An operation that cannot be a step. */
  readonly operation?: string;
  /** The booking verb a planned unit does not have. */
  readonly booking?: true;
  readonly why: string;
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
  /** LOST-UNIT-1B: only for a step listed with press: exactly that. */
  press: StepPress.optional(),
  /** Only for a step listed with mayFindNothing: the action goes on then. */
  whenNothing: z.literal('goOn').optional(),
  /** STEPS-2 (a): only for a step listed with fields: one of them, and today
   * (a date) or a fixed value. */
  setField: StepFieldValue.optional(),
  /** STEPS-2 (b), (c): only for an entry of posts or sets that names one. */
  madeBy: z.string().min(1).max(180).meta({ description: 'ID' }).optional(),
  /** With remove: the field the step sets, where the listing names one. */
  fieldId: z.string().min(1).max(180).meta({ description: 'ID' }).optional(),
  /** Takes a step the move already does off; named when it does several. */
  remove: z.literal(true).optional(),
  /** GREEN-TAG-1: the step (`operation`) opens this listed record. */
  opens: OpenedRecordDraft.optional(),
});

/** Every step a move of a record type the owner built does today. */
/** What the forms read of a design, whoever hands it over. */
type Readable = Parameters<typeof stepLabel>[0] & StepSource;
/**
 * The steps an action stores itself, which this form adds and takes off. A
 * company rule's steps are taken off with their rule.
 */
const ownSteps = (source: MergedDesign, t: Row): Row[] =>
  stepsOfMove(source, t).filter((step) => !step.rule) as unknown as Row[];

export function linkedStepRemovals(design: unknown): LinkedStepRemoval[] {
  const source = mergedSteps(design as Readable);
  const labelOf = (key: string, id: string, value: unknown) =>
    String(rows(source, key).find((r) => r[id] === value)?.label ?? value);
  return rows(source, 'stateMachines')
    .filter(active)
    .flatMap((machine) => {
      const entityId = String(targetOf(machine.entity));
      if (!isTenantId(entityId)) return [];
      return rows(machine, 'transitions').flatMap((t) =>
        ownSteps(source, t).map((step, _at, all) => {
          const maker = all.find((one) => one.stepId === step.madeBy);
          const link = (maker ?? step).relationId;
          const on = String(
            stepTargetOf(source, entityId, step as never, all as never),
          );
          return {
            entityId,
            label: labelOf('entities', 'entityId', entityId),
            action: String(t.label),
            targetLabel: labelOf('entities', 'entityId', on),
            operationLabel: stepLabel(source, step, on),
            ...(step.relationId || maker ? {} : { own: true as const }),
            ...(maker
              ? {
                  makerLabel: labelOf(
                    'operations',
                    'operationId',
                    maker.operationId,
                  ),
                }
              : {}),
            ...(maker && all.length > 1
              ? { madeBy: String(maker.operationId) }
              : {}),
            ...(all.length > 1 && pressOf(step)
              ? { press: pressOf(step)! }
              : {}),
            ...(step.setField && all.length > 1
              ? { fieldId: (step.setField as StepFieldValue).fieldId }
              : {}),
            ...(all.some((one) => {
              const facts =
                one.madeBy === step.madeBy && !one.setField && step.madeBy
                  ? issuedFacts(source, String(one.operationId))
                  : null;
              return (
                facts?.needsDate &&
                facts.documentDateFieldId ===
                  (step.setField as StepFieldValue | undefined)?.fieldId
              );
            })
              ? { leavesUndated: true as const }
              : {}),
            ...(all.length > 1
              ? {
                  ...(link ? { link: String(link) } : {}),
                  operation: String(step.operationId),
                }
              : {}),
          };
        }),
      );
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** What `linkableAction` asks first of an operation, without looking for it
 * by its ID again: the page asks it of every operation for every record type. */
const mayBeAction = (op: Row, target: string): boolean => {
  const effect = op.effect as Row | undefined;
  return (
    effect?.kind === 'registeredCapabilityEffect' ||
    (effect?.kind === 'updateRecordEffect' &&
      targetOf(effect.entity) === target)
  );
};

export function linkedStepTargets(design: unknown): LinkedStepTarget[] {
  const source = mergedSteps(design as Readable);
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
      for (const step of stepsOfMove(source, t)) {
        const relation = relations.find(
          (r) => r.relationId === step.relationId,
        );
        if (relation)
          stepsInto.add(
            `${String(targetOf(machine.entity))}\u0000${String(targetOf(relation.targetEntity))}`,
          );
      }
  /** The operations that post what another makes, with what they post. */
  const posting = (made: string) =>
    operations.filter(
      (op) =>
        active(op) &&
        mayBeAction(op, made) &&
        stepPosts(linkableAction(source, String(op.operationId), made)?.kind),
    );
  /** STEPS-2: which step makes what this one posts, by its operation. */
  const makerOf = (
    step: Row,
    all: readonly Row[],
  ): { readonly madeBy?: string; readonly link?: string } => {
    const maker = all.find((one) => one.stepId === step.madeBy);
    return maker
      ? {
          madeBy: String(maker.operationId),
          ...(maker.relationId ? { link: String(maker.relationId) } : {}),
        }
      : {};
  };
  /** `Send out on the Visit`: a step the action does already. */
  const stepWords = (step: Row, ownId: string, all: readonly Row[]) => {
    const on = String(stepTargetOf(source, ownId, step as never, all as never));
    return step.madeBy
      ? storedStepPlace(source as never, ownId, step, all)
      : `${stepLabel(source, step, on)} on the ${label(on)}`;
  };
  const factsOf = (
    operation: string,
    on: string,
    link: string | undefined,
    field?: string,
    press?: StepPress,
    /** BILL-FIRST-1: on what an earlier step makes, and what is written there. */
    made?: {
      readonly madeBy?: string | undefined;
      readonly setField?: StepFieldValue | undefined;
    },
  ): ListedStepFacts => {
    const act = linkableAction(source, operation, on, { ...press, ...made });
    const move =
      act && act.kind !== 'moveMade'
        ? null
        : linkableMove(source, operation, on);
    return {
      ...(link ? { link } : {}),
      operation,
      family: act ? 'action' : move ? 'move' : 'booking',
      ...(act?.kind ? { acts: act.kind } : {}),
      ...(act?.stateIds ? { stateIds: act.stateIds } : {}),
      ...(move?.toStateId ? { leadsTo: move.toStateId } : {}),
      ...(move?.needsApproval ? { needsApproval: true } : {}),
      ...(field ? { field } : {}),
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
      const already = stepsOfMove(source, t) as unknown as Row[];
      const limit = already.some((step) => step.rule)
        ? COMPANY_RULE_STEP_LIMIT
        : LINKED_STEP_LIMIT;
      return already.length < limit &&
        // LOST-UNIT-1B: what the action asks is stored with it, before its
        // steps; an approval would not show it to the approver.
        !(rows(t, 'argumentFields').length && t.approval !== undefined) &&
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
              ...(actionWritesEntry(source, String(t.transitionId))
                ? { writesEntry: true as const }
                : {}),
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
                      words: stepWords(step, entityId, already),
                      facts: {
                        ...factsOf(
                          String(step.operationId),
                          String(
                            stepTargetOf(
                              source,
                              entityId,
                              step as never,
                              already as never,
                            ),
                          ),
                          step.relationId ? String(step.relationId) : undefined,
                          (step.setField as StepFieldValue | undefined)
                            ?.fieldId,
                          pressOf(step),
                          {
                            madeBy: step.madeBy as string | undefined,
                            setField: step.setField as
                              StepFieldValue | undefined,
                          },
                        ),
                        // Only of a step that makes what another may post.
                        ...(madeTypes(source).some(
                          ({ operationId }) => operationId === step.operationId,
                        )
                          ? { stepId: String(step.stepId) }
                          : {}),
                        ...(step.madeBy ? { madeBy: String(step.madeBy) } : {}),
                      },
                      ...makerOf(step, already),
                      ...(!step.setField &&
                      stepWritesEntry(source, String(step.operationId))
                        ? {
                            writesEntry: true as const,
                            ...entryAlone(source, String(step.operationId)),
                          }
                        : {}),
                      ...(step.setField
                        ? { field: (step.setField as StepFieldValue).fieldId }
                        : {}),
                      ...(step.whenRefused
                        ? { mayStayUndone: true as const }
                        : {}),
                      ...(pressOf(step) ? { press: pressOf(step)! } : {}),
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
    const leftOut: LinkedStepLeftOut[] = rows(machine, 'transitions')
      .filter((t) => !moves.some((m) => m.action === String(t.label)))
      .flatMap((t) => {
        const action = String(t.label);
        const op = operations.find(
          (o) =>
            active(o) &&
            targetOf((o.effect as Row | undefined)?.transition) ===
              t.transitionId,
        );
        const why = decided.has(String(op?.operationId))
          ? `a customer decides it by a link, and no steps are done then. Do the step from another action`
          : rows(t.approval, 'argumentFields').length
            ? `its approval covers values that are entered for it, and the approver would not see a step as well. Take the values off the approval, or do the step from another action`
            : rows(t, 'argumentFields').length && t.approval !== undefined
              ? `it asks for values and needs an approval. Do the step from another action`
              : stepsOfMove(source, t).length >= LINKED_STEP_LIMIT
                ? `it does ${String(LINKED_STEP_LIMIT)} steps already. Take one off first`
                : undefined;
        return why
          ? [{ action, why: `“${action}” takes no step: ${why}.` }]
          : [];
      });
    if (!moves.length) continue;
    const own = tree(entityId);
    /** STEPS-1 (c): the engine actions of one record type, as the catalogue has them. */
    const actions = (
      target: string,
      through?: { readonly link: string; readonly linkLabel: string },
      /** LOST-UNIT-2: the link leads to the record that a line belongs to. */
      above = false,
    ): LinkedStepChoice[] =>
      operations.flatMap((op) => {
        if (!mayBeAction(op, target)) return [];
        const act = linkableAction(source, String(op.operationId), target);
        if (
          !act?.kind ||
          act.kind === 'endLost' ||
          !active(op) ||
          // A slip is taken only by the list that makes it.
          act.kind === 'takeStock' ||
          (above
            ? !reachesRecordAbove(act.kind)
            : act.kind === 'billTime' && through)
        )
          return [];
        const measured = billsMeasured(source, String(op.operationId));
        if (measured && through && !above) return [];
        const fields =
          act.kind === 'setField' ? settableFields(source, target) : undefined;
        if (fields && !fields.length) return [];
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
            ...(above ? { above: true as const } : {}),
            targetEntityId: target,
            targetLabel: label(target),
            operation: String(op.operationId),
            operationLabel: fields
              ? 'Set a field'
              : String(op.label ?? op.operationId),
            ...(fields ? { fields } : {}),
            acts: act.kind,
            // BILL-FIRST-1: it posts a record that is there already.
            ...(stepPosts(act.kind)
              ? {
                  posts: true as const,
                  ...(stepWritesEntry(source, String(op.operationId))
                    ? {
                        writesEntry: true as const,
                        ...entryAlone(source, String(op.operationId)),
                      }
                    : {}),
                }
              : {}),
            ...((!through || above) &&
            ['makeSlip', 'billLines', 'billTime'].includes(act.kind)
              ? { mayFindNothing: true as const }
              : {}),
            ...(measured ? { goesOn: true as const } : {}),
            facts: factsOf(String(op.operationId), target, through?.link),
            ...(onlyAfter ? { onlyAfter } : {}),
          },
        ];
      });
    for (const op of operations.filter(active)) {
      if (!mayBeAction(op, entityId)) continue;
      const act = linkableAction(
        source as Parameters<typeof linkableAction>[0],
        String(op.operationId),
        entityId,
      );
      if (act?.problem)
        leftOut.push({
          operation: String(op.operationId),
          why: `“${String(op.label)}” cannot be a step. ${act.problem}`,
        });
    }
    for (const relation of relations) {
      const target = String(targetOf(relation.targetEntity));
      if (
        targetOf(relation.sourceEntity) !== entityId ||
        relation.ownership !== 'reference' ||
        !companyOwned(target)
      )
        continue;
      const verbs = operations.flatMap((op) => {
        const b = op.booking as Row | undefined;
        return active(op) && b?.ownerEntity === target
          ? [String(b.operation)]
          : [];
      });
      if (verbs.includes('hold') && !verbs.includes('start'))
        leftOut.push({
          booking: true,
          why: `Hand over and Return cannot be steps on ${label(target)}, which only plans what it books. Choose a booking role that records hand-over and return first.`,
        });
      for (const op of operations) {
        const move = linkableMove(
          source as Parameters<typeof linkableMove>[0],
          String(op.operationId),
          target,
        );
        if (!move || !active(op)) continue;
        const pressed = `“${String(op.label)}” on ${label(target)} cannot be a step`;
        const [is] = operations.flatMap((one) =>
          one === op ? [targetOf((op.effect as Row).transition)] : [],
        );
        const t = machines
          .flatMap((m) => rows(m, 'transitions'))
          .find((one) => one.transitionId === is);
        const why = decided.has(String(op.operationId))
          ? `${pressed}: the customer decides it by a link, and staff would answer in their place. Choose another step.`
          : customerLinked.has(target)
            ? `${pressed}: customers sign or decide on ${label(target)} by a link, and a step would end a link that is still open. Let a person press it there.`
            : t && stepsOfMove(source, t).length
              ? `${pressed}: it does steps of its own, and one press goes one record far. Let a person press it there, or take its steps off.`
              : move.problem
                ? `${pressed}: it asks for values. Let a person press it there.`
                : undefined;
        if (why) leftOut.push({ operation: String(op.operationId), why });
      }
    }
    // LOST-UNIT-2: what one of several cost and owes stands with the record its
    // line belongs to, so a line does these steps there.
    const recordAbove = relations.flatMap((relation) => {
      const link = String(relation.relationId);
      const target = belongsTo(source, entityId, link);
      return target && companyOwned(target)
        ? [{ link, linkLabel: `Belongs to ${label(target)}`, target }]
        : [];
    });
    const steps: LinkedStepChoice[] = [
      ...actions(entityId),
      ...pressChoices(source, entityId, machine, label, factsOf, recordAbove),
      ...recordAbove.flatMap(({ target, ...through }) =>
        actions(target, through, true),
      ),
    ];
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
            const move = linkableMove(source, String(op.operationId), target);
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
                ...(booking.stockOperationId
                  ? { movesStock: true as const }
                  : {}),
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
    // STEPS-2 (b), (c): offered where an action makes such a record already.
    const ofMade = moves
      .flatMap(({ does }) =>
        (does ?? []).flatMap((maker): LinkedStepChoice[] => {
          const { entityId: made, takes } =
            madeTypes(source).find(
              ({ operationId }) => operationId === maker.operation,
            ) ?? {};
          if (!made) return [];
          // A slip's fields are the stock engine's.
          const fields = takes ? [] : settableFields(source, made);
          const days = {
            into: takes ? [] : dateFields(source, made, true),
            from: dateFields(source, entityId),
          };
          const copies = days.into.length > 0 && days.from.length > 0;
          // BILL-FIRST-1: its link is the one of the record that is there.
          const through = maker.madeBy ? undefined : maker.link;
          const byStep = { madeBy: maker.operation };
          const edits = operations.filter(
            (op) =>
              active(op) &&
              (fields.length || copies) &&
              factsOf(String(op.operationId), made, undefined).acts ===
                'setField',
          );
          const datesOf = (operationId: string) => {
            const facts = issuedFacts(source, operationId);
            const field = fields.find(
              ({ fieldId }) => fieldId === facts?.documentDateFieldId,
            );
            return facts?.needsDate && field && edits[0]
              ? {
                  dates: {
                    fieldId: field.fieldId,
                    label: field.label,
                    operation: String(edits[0].operationId),
                  },
                }
              : {};
          };
          // BILL-FIRST-1: its own moves, and the buttons that make the next
          // record of it.
          const goesOn = takes
            ? []
            : operations.filter((op) => {
                if (!active(op)) return false;
                const id = String(op.operationId);
                const act = linkableAction(source, id, made, byStep);
                return act?.kind === 'moveMade'
                  ? linkableMove(source, id, made)?.problem === null
                  : act?.kind === 'makeRecord';
              });
          return [...posting(made), ...goesOn, ...edits].map((op) => ({
            ...(edits.includes(op) ? {} : datesOf(String(op.operationId))),
            ...(!edits.includes(op) &&
            stepWritesEntry(source, String(op.operationId))
              ? {
                  writesEntry: true as const,
                  ...entryAlone(source, String(op.operationId)),
                }
              : {}),
            ...(through ? { link: through } : {}),
            linkLabel: through ? linkLabel(through) : '',
            ...(belongsTo(source, entityId, through)
              ? { above: true as const }
              : {}),
            targetEntityId: made,
            targetLabel: label(made),
            operation: String(op.operationId),
            ...(edits.includes(op)
              ? {
                  operationLabel: 'Set a field',
                  fields,
                  ...(copies ? { days } : {}),
                }
              : { operationLabel: String(op.label ?? op.operationId) }),
            acts: factsOf(
              String(op.operationId),
              made,
              undefined,
              undefined,
              undefined,
              byStep,
            ).acts!,
            madeBy: maker.operation,
            makerLabel: String(
              operations.find((one) => one.operationId === maker.operation)
                ?.label ?? maker.operation,
            ),
            facts: factsOf(
              String(op.operationId),
              made,
              undefined,
              undefined,
              undefined,
              byStep,
            ),
          }));
        }),
      )
      .filter(
        (one, at, all) => all.findIndex((other) => isChoice(other, one)) === at,
      );
    const posts = ofMade.filter(({ fields }) => !fields);
    const sets = [...steps, ...ofMade].filter(({ fields }) => fields);
    if (steps.length)
      targets.push({
        entityId,
        label: label(entityId),
        moves,
        steps: steps.filter(({ fields }) => !fields),
        ...(sets.length ? { sets } : {}),
        ...(posts.length ? { posts } : {}),
        ...(leftOut.length ? { leftOut } : {}),
      });
  }
  return targets.sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * LOST-UNIT-1B: the steps that act on what the record has booked, on a line of
 * it, or on what an earlier action did, each worked out whole from the design:
 * the owner picks one and types nothing.
 */
function pressChoices(
  source: MergedDesign<Readable>,
  entityId: string,
  machine: Row,
  label: (id: string) => string,
  factsOf: (
    operation: string,
    on: string,
    link: string | undefined,
    field?: string,
    press?: StepPress,
  ) => ListedStepFacts,
  /** The record a line belongs to: a table of it may take the added line. */
  recordAbove: readonly {
    readonly link: string;
    readonly linkLabel: string;
    readonly target: string;
  }[] = [],
): LinkedStepChoice[] {
  const operations = rows(source, 'operations').filter(active);
  const transitions = rows(machine, 'transitions');
  const fields = rows(source, 'fields').filter(active);
  const fieldOf = (id: unknown) => fields.find((one) => one.fieldId === id);
  const relations = rows(source, 'relations').filter(active);
  const linksOf = (id: string, target: string) =>
    relations.filter(
      (one) =>
        targetOf(one.sourceEntity) === id &&
        targetOf(one.targetEntity) === target &&
        one.ownership === 'reference',
    );
  const choice = (
    operation: Row,
    on: string,
    press: StepPress,
    words: string,
    onlyAfter?: readonly string[],
    through?: Pick<LinkedStepChoice, 'link' | 'linkLabel' | 'above'>,
  ): LinkedStepChoice => {
    const facts = factsOf(
      String(operation.operationId),
      on,
      through?.link,
      undefined,
      press,
    );
    return {
      ...(through ?? { linkLabel: '' }),
      targetEntityId: on,
      targetLabel: label(on),
      operation: String(operation.operationId),
      operationLabel: words,
      words,
      press,
      ...(facts.acts ? { acts: facts.acts } : {}),
      facts,
      ...(onlyAfter ? { onlyAfter } : {}),
    };
  };
  const found: LinkedStepChoice[] = [];
  for (const lost of operations) {
    const role = lost.booking as Row | undefined;
    if (
      role?.records !== 'losses' ||
      role.operation !== 'return' ||
      role.ownerEntity !== entityId
    )
      continue;
    const slotId = String(role.slotId);
    const booked = String(role.resourceEntity);
    const asked = new Map<string, string[]>();
    for (const t of transitions)
      for (const one of rows(t, 'argumentFields')) {
        const id = String(targetOf(one));
        if (
          (fieldOf(id)?.fieldType as Row | undefined)?.kind === 'dateFieldType'
        )
          asked.set(id, [...(asked.get(id) ?? []), String(t.label)]);
      }
    for (const [onDay, moves] of asked)
      found.push(
        choice(
          lost,
          entityId,
          { onDay },
          `End the booking: the ${label(booked)} is lost, on ${String(fieldOf(onDay)!.label)}`,
          moves,
        ),
      );
    for (const op of operations) {
      const move = linkableMove(source, String(op.operationId), booked);
      if (move && !move.problem && !move.needsApproval)
        found.push(
          choice(
            op,
            booked,
            { booked: slotId },
            `${String(op.label)} on the booked ${label(booked)}`,
          ),
        );
    }
    // A table of the record whose lines are billed, filled from the booked one.
    for (const parent of relations.filter(
      (one) =>
        one.ownership === 'parentScopedChild' &&
        (targetOf(one.targetEntity) === entityId ||
          recordAbove.some(
            ({ target }) => target === targetOf(one.targetEntity),
          )),
    )) {
      const ofRecord = recordAbove.find(
        ({ target }) =>
          target === targetOf(parent.targetEntity) && target !== entityId,
      );
      const lines = String(targetOf(parent.sourceEntity));
      const add = operations.find((op) => {
        const effect = op.effect as Row;
        return (
          effect.kind === 'createRecordEffect' &&
          targetOf(effect.entity) === lines
        );
      });
      const bills = rows(source, 'documentGenerations').find((one) => {
        const target = one.target as Row;
        const of = target.lines as Row | undefined;
        return (
          target.kind === 'bill' &&
          of?.kind === 'relation' &&
          of.relationId === parent.relationId
        );
      });
      const amount = (
        (bills?.target as Row | undefined)?.lines as Row | undefined
      )?.amountFieldId;
      const host = operations
        .map((op) => (op.lineStock as Row | undefined)?.host as Row | undefined)
        .find((one) => one?.lines === parent.relationId);
      if (!add || (!host && !amount)) continue;
      const item = relations.find((one) => one.relationId === host?.item);
      const itemLinks = item
        ? linksOf(booked, String(targetOf(item.targetEntity)))
        : [];
      const place = host?.location as Row | undefined;
      const placeType =
        place?.on === 'line'
          ? String(
              targetOf(
                relations.find((one) => one.relationId === place.relation)
                  ?.targetEntity,
              ),
            )
          : undefined;
      // Its home place, as its role's stock names it.
      const stock = operations.find(
        (op) =>
          ((op.documentPosting as Row | undefined)?.custody as Row | undefined)
            ?.slotId === slotId,
      )?.documentPosting as Row | undefined;
      const homes = (stock?.roles as Row | undefined) ?? {};
      // Where the role moves no stock, each link to a place is offered.
      const homesOf = (type: string | undefined, named: unknown) => {
        const links = type ? linksOf(booked, type) : [];
        const home = links.find((one) => one.relationId === named);
        return home ? [home] : links;
      };
      const itemLink = host
        ? (itemLinks.find((one) => one.relationId === homes.item) ??
          (itemLinks.length === 1 ? itemLinks[0] : undefined))
        : undefined;
      const placeLinks: (Row | undefined)[] = homesOf(
        placeType,
        homes.location ?? homes.fromLocation,
      );
      if (host && (!itemLink || (placeType && !placeLinks.length))) continue;
      if (!placeLinks.length) placeLinks.push(undefined);
      const number = fields.find(
        (one) =>
          one.fieldId === `${lines.replace(':entity.', ':field.')}_line_number`,
      );
      // What the line is about, in words: the name of the booked one goes into
      // the first text of the line that says nothing else.
      const texts = (id: string) =>
        fields
          .filter(
            (one) =>
              targetOf(one.entity) === id &&
              (one.fieldType as Row | undefined)?.kind === 'textFieldType' &&
              !one.numbering,
          )
          .sort((a, b) => Number(a.orderKey) - Number(b.orderKey));
      const called = texts(booked).find(
        (one) =>
          one.fieldId === `${booked.replace(':entity.', ':field.')}_name`,
      );
      const says = called
        ? texts(lines).find((one) => one.fieldId !== host?.unit)
        : undefined;
      const amounts = (id: string) =>
        rows(
          rows(source, 'entities').find((one) => one.entityId === id)
            ?.reportSource,
          'amounts',
        );
      const own = amounts(lines).find((one) => one.fieldId === amount)
        ?.currency as Row | undefined;
      const prices = amounts(booked).flatMap((one) => {
        const price = fieldOf(one.fieldId);
        const is = one.currency as Row | undefined;
        const priceIn =
          is?.kind === 'fixed'
            ? { code: String(is.currencyCode) }
            : is?.kind === 'stored' && !rows(is, 'via').length
              ? { fieldId: String(is.fieldId) }
              : undefined;
        return price && priceIn && own?.kind === 'stored'
          ? [
              {
                price,
                currency: { recordFieldId: String(own.fieldId), priceIn },
              },
            ]
          : [];
      });
      for (const { price, currency, placeLink } of (amount
        ? prices
        : [{ price: undefined, currency: undefined }]
      ).flatMap((one) =>
        placeLinks.map((placeLink) => ({ ...one, placeLink })),
      )) {
        found.push(
          choice(
            add,
            lines,
            {
              addLine: {
                slotId,
                parentRelationId: String(parent.relationId),
                ...(currency ? { currency } : {}),
                ...(number ? { numberFieldId: String(number.fieldId) } : {}),
                values: {
                  ...(says && called
                    ? {
                        [String(says.fieldId)]: {
                          kind: 'bookedField',
                          fieldId: String(called.fieldId),
                        },
                      }
                    : {}),
                  ...(host
                    ? { [String(host.quantity)]: { kind: 'pieceInStock' } }
                    : {}),
                  ...(host?.unit
                    ? { [String(host.unit)]: { kind: 'itemUnit' } }
                    : {}),
                  ...(price
                    ? {
                        [String(amount)]: {
                          kind: 'bookedField',
                          fieldId: String(price.fieldId),
                        },
                      }
                    : {}),
                },
                relations: {
                  ...(host && itemLink
                    ? {
                        [String(host.item)]: {
                          kind: 'bookedLink',
                          relationId: String(itemLink.relationId),
                        },
                      }
                    : {}),
                  ...(placeLink && place
                    ? {
                        [String(place.relation)]: {
                          kind: 'placeItStands',
                          relationId: String(placeLink.relationId),
                        },
                      }
                    : {}),
                },
              },
            },
            `Add a line to ${label(lines)}${price ? `, charged at ${String(price.label)}` : ''}${placeLinks.length > 1 ? `, in stock at ${relationLabels(source)(String(placeLink!.relationId))}` : ''}`,
            undefined,
            ofRecord && {
              link: ofRecord.link,
              linkLabel: ofRecord.linkLabel,
              above: true as const,
            },
          ),
        );
      }
    }
  }
  for (const t of transitions)
    for (const back of transitions) {
      const op = operations.find(
        (one) =>
          targetOf((one.effect as Row).transition) === t.transitionId &&
          one.confirmation === 'humanRequired',
      );
      if (
        op &&
        stepsOfMove(source, t).length &&
        !stepsOfMove(source, t).some(({ undoes }) => undoes) &&
        !undoneOnItsRecords(
          source as never,
          entityId,
          stepsOfMove(source, t),
        ) &&
        targetOf(back.fromState) === targetOf(t.toState) &&
        targetOf(back.toState) === targetOf(t.fromState)
      )
        found.push(
          choice(
            op,
            entityId,
            { undoes: String(t.transitionId) },
            `Take back ${String(t.label)}`,
            [String(back.label)],
          ),
        );
    }
  return found;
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
function laterMoves(source: MergedDesign, machine: Row, after: Row) {
  const moves = rows(machine, 'transitions');
  const reached = new Set([targetOf(after.toState)]);
  const found: { link: string; from: string; stopped: boolean }[] = [];
  for (const state of reached)
    for (const move of moves) {
      if (targetOf(move.fromState) !== state) continue;
      reached.add(targetOf(move.toState));
      if (move === after) continue;
      for (const step of stepsOfMove(source, move)) {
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

export function liveMoveSteps(design: unknown): LiveMoveStep[] {
  const source = mergedSteps(design as Readable);
  const labelOf = (key: string, id: string, value: unknown) =>
    String(rows(source, key).find((r) => r[id] === value)?.label ?? value);
  return rows(source, 'stateMachines')
    .filter(active)
    .flatMap((machine) =>
      rows(machine, 'transitions').flatMap((t) =>
        stepsOfMove(source, t).flatMap((step) => {
          const edge =
            step.operationKind === 'move'
              ? stepEdge(source, String(step.operationId))
              : null;
          // COMPANY-RULES-1: whoever has the record after a rule's step is no
          // question for the owner: it takes nothing.
          if (!edge || step.rule) return [];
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

/** Why the chosen action or step is not in the lists, before the lists. */
const leftOutWords = (
  { leftOut }: LinkedStepTarget,
  is: (one: LinkedStepLeftOut) => boolean,
): string => {
  const found = leftOut?.find(is);
  return found ? `${found.why} ` : '';
};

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
  readonly above?: true;
  readonly operation: string;
  readonly keeps?: true;
  readonly whenRefused?: 'goOn';
  readonly setField?: StepFieldValue;
  readonly madeBy?: string;
  readonly posts?: true;
  readonly whenNothing?: 'goOn';
} & StepPress {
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
      `${leftOutWords(target, (one) => !!one.action && sameLabel(one.action, choice.action))}Choose one of the moves of ${target.label} a person confirms: ${target.moves.map((m) => m.action).join(', ')}.`,
    );
  const listed = listedSteps(target);
  const step = listed.find((s) => isChoice(s, choice));
  if (!step)
    throw new Error(
      `${leftOutWords(target, (one) => !!one.operation && one.operation === choice.operation)}Choose one of the listed steps of ${target.label}: ${listed.map((s) => (s.link ? `${s.linkLabel}: ${s.operationLabel}` : s.operationLabel)).join(', ')}.`,
    );
  if (step.acts && move.opens) throw new Error(LIST_AND_OPENED_RECORD);
  if (step.onlyAfter && !step.onlyAfter.includes(move.action))
    throw new Error(
      `${step.operationLabel} does not work in the stage ${move.action} leads to. It works after ${step.onlyAfter.join(', ')}.`,
    );
  if (choice.whenNothing && !step.mayFindNothing)
    throw new Error(
      `${step.operationLabel} always has something to do, or stops the action.`,
    );
  if (step.fields) {
    const { value } = choice.setField ?? {};
    const wrong = choice.setField
      ? value?.kind === 'field'
        ? step.days?.from.some(({ fieldId }) => fieldId === value.fieldId)
          ? stepFieldProblem(step.days.into, choice.setField)
          : 'Choose a listed date of the record the action is on, for a new record that the list makes.'
        : stepFieldProblem(step.fields, choice.setField)
      : `Say which field the step sets, and to what: ${step.fields.map((f) => f.label).join(', ')}.`;
    if (wrong) throw new Error(wrong);
    if (!step.link && !step.madeBy && move.needsApproval)
      throw new Error(
        `${move.action} needs an approval, which covers the ${step.targetLabel} as it is: this action cannot also set a field of it. Set the field on the action that comes before.`,
      );
  } else if (choice.setField)
    throw new Error(`${step.operationLabel} does not set a field.`);
  if (
    move.does?.some(
      (done) =>
        done.link === step.link &&
        done.operation === step.operation &&
        done.madeBy === choice.madeBy &&
        done.field === choice.setField?.fieldId &&
        samePress(done.press, step.press),
    )
  )
    throw new Error(
      `${move.action} already does ${step.operationLabel} on the ${step.targetLabel}. Choose another step, or take that one off first.`,
    );
  const maker = move.does?.find(
    (done) =>
      done.operation === step.madeBy &&
      (done.madeBy ? undefined : done.link) === step.link,
  );
  if (step.madeBy && !maker)
    throw new Error(
      `${move.action} does not do ${step.makerLabel ?? 'the step that makes it'}, so there is nothing to ${step.fields ? 'set a field of' : step.operationLabel}. Add that step first.`,
    );
  const list = (move.does ?? []).map(({ facts }) => facts);
  const at = placeOf(move.does ?? [], step);
  list.splice(at, 0, {
    ...step.facts,
    ...(choice.setField ? { field: choice.setField.fieldId } : {}),
    ...(choice.setField?.value.kind === 'field'
      ? { acts: 'copyDay' as const }
      : {}),
    ...(maker ? { madeBy: maker.facts.stepId } : {}),
  });
  const problem = stepListProblem(list, move.leadsTo);
  if (problem) throw new Error(plainWords(problem));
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
    ...(step.above ? { above: true as const } : {}),
    operation: step.operation,
    ...(choice.keeps ? { keeps: true as const } : {}),
    ...(choice.whenRefused ? { whenRefused: choice.whenRefused } : {}),
    ...(choice.setField ? { setField: choice.setField } : {}),
    ...(step.madeBy ? { madeBy: step.madeBy } : {}),
    ...(step.posts ? { posts: true as const } : {}),
    ...step.press,
    ...(choice.whenNothing || step.goesOn
      ? { whenNothing: 'goOn' as const }
      : {}),
  };
}

/** STEPS-2, B2: whether the action issues an invoice that no step dates. */
const undated = (
  move: Pick<LinkedStepMove, 'does'>,
  step: LinkedStepChoice,
): boolean =>
  step.dates !== undefined &&
  !move.does?.some(
    ({ madeBy, field, link }) =>
      madeBy === step.madeBy &&
      link === step.link &&
      field === step.dates!.fieldId,
  );

/**
 * STEPS-2, B2: the step that dates the invoice a drafted step issues, to be
 * drafted with it; null when it needs none or the action has one already.
 */
export function draftIssueDate(
  targets: readonly LinkedStepTarget[],
  drafted: ReturnType<typeof draftLinkedStep>,
): ReturnType<typeof draftLinkedStep> | null {
  const target = targets.find(({ entityId }) => entityId === drafted.entity);
  const move = target?.moves.find(({ action }) => action === drafted.action);
  const step = target && listedSteps(target).find((s) => isChoice(s, drafted));
  if (!move || !step?.dates || !undated(move, step)) return null;
  return {
    kind: 'addLinkedStep',
    entity: drafted.entity,
    action: drafted.action,
    ...(drafted.link ? { link: drafted.link } : {}),
    ...(drafted.above ? { above: true as const } : {}),
    operation: step.dates.operation,
    madeBy: drafted.madeBy!,
    setField: { fieldId: step.dates.fieldId, value: { kind: 'today' } },
  };
}

/** Every step a target lists, whichever part of the form offers it. */
export const listedSteps = (
  target: LinkedStepTarget,
): readonly LinkedStepChoice[] => [
  ...target.steps,
  ...(target.sets ?? []),
  ...(target.posts ?? []),
];

/** Whether a listed step is the one a draft names. */
export const isChoice = (
  step: LinkedStepChoice,
  named: {
    readonly link?: string | undefined;
    readonly operation?: string | undefined;
    readonly madeBy?: string | undefined;
    readonly press?: StepPress | undefined;
  } & StepPress,
): boolean =>
  step.link === named.link &&
  step.operation === named.operation &&
  step.madeBy === named.madeBy &&
  samePress(step.press, named.press ?? pressOf(named));

/** Where a new step goes: fields first, then moves, then drafts and the clock. */
function placeOf(
  does: NonNullable<LinkedStepMove['does']>,
  step: Pick<LinkedStepChoice, 'acts' | 'madeBy' | 'link'>,
): number {
  const at =
    step.acts === 'setField' && step.madeBy
      ? does.findIndex(
          (done) =>
            done.madeBy === step.madeBy &&
            done.link === step.link &&
            !done.field,
        )
      : step.acts === 'setField'
        ? does.findIndex((done) => !done.field)
        : step.acts === 'endLost'
          ? does.findIndex((done) => !done.field && !done.press?.onDay)
          : step.acts
            ? -1
            : does.findIndex(
                (done) => done.acts && !done.field && !done.press?.onDay,
              );
  return at < 0 ? does.length : at;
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
  readonly fieldId?: string;
  readonly madeBy?: string;
} & StepPress {
  const choice = LinkedStepDraft.parse(input);
  const does = removals.filter(
    (r) => r.entityId === choice.entity && sameLabel(r.action, choice.action),
  );
  const found = does.find(
    (r) =>
      r.link === choice.link &&
      r.operation === choice.operation &&
      r.madeBy === choice.madeBy &&
      r.fieldId === choice.fieldId &&
      samePress(r.press, choice.press),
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
          ...(found.fieldId ? { fieldId: found.fieldId } : {}),
          ...(found.madeBy ? { madeBy: found.madeBy } : {}),
          ...found.press,
        }
      : {}),
  };
}

/** Which record a step is on: the record itself, or one it links to. */
export const stepOnWords = (
  removal: Pick<LinkedStepRemoval, 'targetLabel' | 'own' | 'makerLabel'>,
): string =>
  removal.makerLabel
    ? `the ${removal.targetLabel} that “${removal.makerLabel}” makes`
    : removal.own
      ? `the ${removal.targetLabel} itself`
      : `the ${removal.targetLabel} it links to`;

/** What the assistant reads of a target: the choices, not their rules. */
export const listedForAssistant = (target: LinkedStepTarget): string =>
  JSON.stringify(target, (key, value: unknown) =>
    key === 'facts' || key === 'leadsTo' || key === 'leftOut'
      ? undefined
      : value,
  );

/** The sentence the form shows for taking a step off. */
export function linkedStepRemovalSentence(removal: LinkedStepRemoval): string {
  return `${removal.action} on a ${removal.label} no longer also does ${removal.operationLabel} on ${stepOnWords(removal)}. ${removal.operation ? 'Its other steps stay. ' : ''}Records already moved stay as they are.${removal.leavesUndated ? ` ${removal.action} still issues the ${removal.targetLabel}, and the books need its date: without this step it can issue only onto a draft that somebody dated by hand before.` : ''}`;
}

const entryAlone = (
  source: unknown,
  operationId: string,
): { readonly entryAlone?: true | 'butItsGoods' } =>
  stepEntryPlanned(source, operationId)
    ? {}
    : {
        entryAlone: stepEntryPlanned(source, operationId, true)
          ? 'butItsGoods'
          : true,
      };

/** BILL-FIRST-1: this entry has none beside it that it cannot stand beside: it
 * is a bill, and the list also moves the goods it was made from. */
const besideItsGoods = (
  one: {
    readonly entryAlone?: true | 'butItsGoods';
    readonly madeBy?: string | undefined;
  },
  does: NonNullable<LinkedStepMove['does']>,
): boolean => {
  const goods =
    one.entryAlone === 'butItsGoods'
      ? does.find(({ operation }) => operation === one.madeBy)?.madeBy
      : undefined;
  return (
    goods !== undefined &&
    does.some(
      ({ writesEntry, entryAlone: alone, madeBy }) =>
        writesEntry && !alone && madeBy === goods,
    )
  );
};

/** DELIVER-UNIT-1: what the owner and the approver read of its stock. */
export const stepStockSentence = (operationLabel: string): string =>
  `What ${operationLabel} covers is kept in stock, so its stock moves with it: one unit of its item, from the place it is at to the place it goes to, in the same confirmation. The person reads the item and both places first, and needs the same right as for ${operationLabel} itself. If its stock cannot move, nothing is done.`;

/** The sentence the form and the drafter show for a choice. */
export function linkedStepSentence(
  target: LinkedStepTarget,
  move: LinkedStepMove,
  step: LinkedStepChoice,
  keeps = false,
  whenRefused?: 'goOn',
  setField?: StepFieldValue,
  /** The step that dates what it issues is drafted with it. */
  dated = false,
): string {
  const does = move.does ?? [];
  const stepWords = setField
    ? setFieldWords(
        setField.value.kind === 'field'
          ? (step.days?.into ?? [])
          : (step.fields ?? []),
        setField,
        (id) =>
          step.days?.from.find(({ fieldId }) => fieldId === id)?.label ?? id,
      )
    : step.operationLabel;
  const added = {
    words: `${stepWords} on the ${step.targetLabel}`,
    mayStayUndone: whenRefused !== undefined,
  };
  const at = placeOf(does, step);
  const order = does.map(({ words, mayStayUndone }) => ({
    words,
    mayStayUndone: mayStayUndone ?? false,
  }));
  order.splice(at, 0, added);
  const list = does.length
    ? ` ${stepListSentence(target.label, move.action, order)}`
    : '';
  if (step.acts)
    return `${actionStepSentence(
      target.label,
      move.action,
      step.makerLabel
        ? madePlace(stepWords, step.targetLabel, step.makerLabel)
        : step.above
          ? `${stepWords} on the ${step.targetLabel} the ${target.label} belongs to`
          : stepPlace(
              stepWords,
              step.targetLabel,
              step.link ? step.linkLabel : null,
            ),
      setField?.value.kind === 'field' ? 'copyDay' : step.acts,
      step.madeBy !== undefined,
    )}${step.link && !step.above ? ' If the link is empty, the move stops.' : ''}${list}${!dated && undated(move, step) ? ` ${undatedIssueWarning(move.action, step.targetLabel, step.makerLabel!, step.dates!.label)}` : ''}${dated && step.dates ? ` This change also sets ${step.dates.label} of the ${step.targetLabel} to the day the person confirms, before it is issued.` : ''}${
      step.writesEntry &&
      does.some(({ writesEntry }) => writesEntry) &&
      [step, ...does].some(
        (one) => one.entryAlone && !besideItsGoods(one, does),
      )
        ? ` ${twoEntriesWarning(move.action)}`
        : ''
    }${step.writesEntry && move.writesEntry ? ` ${ownRuleEntryWarning(move.action)}` : ''}${move.needsApproval ? ` ${approvedStepSentence(target.label, move.action, step.targetLabel)}` : ''}`;
  return `When a person moves a ${target.label} by ${move.action} (${move.from} to ${move.to}), the same confirmation also does ${step.operationLabel} on the ${step.targetLabel} its ${step.linkLabel} link names, recorded when they confirm. If the link is empty, the move stops.${step.movesStock ? ` ${stepStockSentence(step.operationLabel)}` : ''}${list}${whenRefused ? ` ${goesOnSentence(target.label, step.targetLabel, step.operationLabel)}` : ''}${step.needsApproval && !whenRefused ? ` ${step.operationLabel} needs its own approval: without one that covers the ${step.targetLabel} as it is, neither record moves.` : ''}${move.needsApproval ? ` ${approvedStepSentence(target.label, move.action, step.targetLabel)}` : ''}${step.asksKeeps ? ` ${keepsSentence(target.label, step.targetLabel, keeps)}` : ''}`;
}
