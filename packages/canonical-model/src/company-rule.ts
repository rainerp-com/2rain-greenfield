import { STEP_CATALOG, stepFamily } from './step-catalog.js';
import {
  linkableAction,
  linkableMove,
  postsWhatItMakes,
  type LinkedStepProblem,
} from './linked-step.js';
import {
  COMPANY_RULE_STEP_LIMIT,
  type LogicBlockDefinition,
} from './logic-block.js';
import {
  stepsOfMove,
  type MergedDesign,
  type MergedStep,
} from './merged-steps.js';
import { customerDecisionBypassesRule } from './posting-rule.js';

/**
 * COMPANY-RULES-1 (`docs/execution/packets/COMPANY-RULES-1-design.md`): a
 * customer's own rule on one action of one of their record types. It answers
 * yes or no to steps the approved design binds to it; a person reads the exact
 * steps and says yes; it never posts, issues or approves.
 *
 * Reader rung 208 (operation family; provisional, renumbered at merge), written
 * only when a rule is present: a lower runtime cannot ask the rule at the
 * press, nor read a yes that says which steps the rule left out, so it must
 * refuse the release. Slice 1 wrote 194, and refuses this one.
 */
export const COMPANY_RULE_OPERATION_READER = 208;

type Json = Readonly<Record<string, unknown>>;
const rows = (source: unknown, key: string): readonly Json[] => {
  const value = (source as Json | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};
const target = (value: unknown) =>
  (value as { readonly targetId?: string } | undefined)?.targetId;
const active = (row: Json) => row.lifecycle !== 'retired';

/** Presence is decided from the declaration, never from a floor. */
export const declaresCompanyRule = (design: unknown): boolean =>
  rows(design, 'logicBlocks').some((block) =>
    rows(block, 'uses').some((use) => use.proposes !== undefined),
  );

/** Operation keys that write the books, the stock or a booking (0127's list). */
const POSTS = [
  'booking',
  'custody',
  'stockBinding',
  'documentPosting',
  'stagedChangeWriter',
  'changeApproval',
] as const;

/**
 * Why a step may not be proposed by a rule, though an action may do it itself:
 * the closed list is the catalogue's `proposable` mark.
 */
function proposedStepProblem(
  design: MergedDesign<Parameters<typeof linkableMove>[0]>,
  ownEntityId: string,
  step: MergedStep,
): string | null {
  const notListed =
    'A company rule can ask for two kinds of step: moving a linked record to another stage, and making a record from this one with a button that makes it once.';
  const family = stepFamily(step);
  if (step.setField || step.madeBy) return notListed;
  if (step.whenRefused)
    return 'A step of a company rule happens or stops the action; it cannot be left undone.';
  if (family === 'booking') return notListed;
  if (family === 'action') {
    const act = step.relationId
      ? null
      : linkableAction(design, step.operationId, ownEntityId);
    if (!act?.kind || !STEP_CATALOG[act.kind].proposable) return notListed;
    const button = rows(design, 'documentGenerations').find(
      (one) => one.operationId === step.operationId,
    );
    return (button?.target as Json | undefined)?.repeat === 'once'
      ? null
      : 'A company rule can press only a button that makes its record once for each record; this one makes another at every press.';
  }
  if (!STEP_CATALOG.move.proposable) return notListed;
  const linked = target(
    rows(design, 'relations').find(
      (relation) => relation.relationId === step.relationId,
    )?.targetEntity,
  );
  const move = linked && linkableMove(design, step.operationId, linked);
  // What is not a move of the linked record is refused by the step's own rules.
  if (!move) return null;
  if (move.needsApproval)
    return 'A company rule cannot ask for a move that needs an approval of its own.';
  // The booking engine reads who has a record from the actions' own steps
  // (0264, 0266), so a rule's move never takes hold (`stepDoes`'s `cancels`).
  return step.keeps
    ? 'A step of a company rule never keeps the other record for this one.'
    : null;
}

/**
 * COMPANY-RULES-1: why a rule cannot stand on its action, or null. Asked of the
 * whole design by the compiler, so it refuses in either order of adding: the
 * rule first or what it does not go with first. What an action may do at all,
 * its own steps and a rule's alike, stays `compiledLinkedSteps`' to refuse.
 */
export function companyRuleProblem(design: MergedDesign): LinkedStepProblem {
  if (!declaresCompanyRule(design)) return null;
  const machines = rows(design, 'stateMachines').filter(active);
  const operations = rows(design, 'operations').filter(active);
  const placed = new Set<string>();
  for (const block of rows(
    design,
    'logicBlocks',
  ) as unknown as readonly LogicBlockDefinition[])
    for (const use of block.uses ?? []) {
      if (!use.proposes) continue;
      const { transitionId, position } = use.proposes;
      const refuse = (rule: string) => ({
        subject: transitionId,
        rule: `“${block.label}”: ${rule}`,
      });
      const machine = machines.find(
        (one) =>
          target(one.entity) === use.entityId &&
          rows(one, 'transitions').some((t) => t.transitionId === transitionId),
      );
      const transition =
        machine &&
        rows(machine, 'transitions').find(
          (t) => t.transitionId === transitionId,
        );
      const presses = operations.filter(
        (op) => target((op.effect as Json).transition) === transitionId,
      );
      if (!machine || !transition || !presses.length)
        return refuse('The action this rule is on is not there.');
      if (!/:entity\.custom_/u.test(use.entityId))
        return refuse(
          'A company rule stands on an action of a record type you built.',
        );
      const place = `${transitionId} ${String(position)}`;
      if (placed.has(place))
        return refuse(
          'Two rules of one action have the same place in the order.',
        );
      placed.add(place);
      if (transition.approval !== undefined)
        return refuse(
          'A company rule cannot stand on an action that needs an approval.',
        );
      const list = stepsOfMove(design, transition);
      if (
        postsWhatItMakes(list) ||
        presses.some((op) => POSTS.some((key) => key in op)) ||
        // DELIVER-UNIT-1: a Hand over or Return that moves the unit's stock.
        list.some(
          (step) =>
            stepFamily(step) === 'booking' &&
            (
              operations.find((op) => op.operationId === step.operationId)
                ?.booking as Json | undefined
            )?.stock !== undefined,
        ) ||
        customerDecisionBypassesRule(
          design as unknown as Parameters<
            typeof customerDecisionBypassesRule
          >[0],
          use.entityId,
          presses.map((op) => String(op.operationId)),
        ) !== undefined
      )
        return refuse(
          'A company rule cannot stand on an action that posts to the books or the stock.',
        );
      const booked = operations.filter((op) =>
        list.some(
          (step) =>
            stepFamily(step) === 'booking' &&
            step.operationId === op.operationId,
        ),
      );
      if ([...presses, ...booked].some((op) => op.opens !== undefined))
        return refuse(
          'A company rule cannot stand on an action that opens another record.',
        );
      if (
        operations.some((op) =>
          (
            (op.opens as { readonly moves?: readonly string[] } | undefined)
              ?.moves ?? []
          ).some((move) => presses.some((one) => one.operationId === move)),
        )
      )
        return refuse(
          'A company rule cannot stand on the first move of a record that another action opens: nobody would read what the rule asks for.',
        );
      // Of the merged list, so also when the other action's step is a rule's.
      if (
        machines.some((other) =>
          rows(other, 'transitions').some((t) =>
            stepsOfMove(design, t).some((step) =>
              presses.some((one) => one.operationId === step.operationId),
            ),
          ),
        )
      )
        return refuse(
          'A company rule cannot stand on an action that another action does as a step.',
        );
      if (list.length > COMPANY_RULE_STEP_LIMIT)
        return refuse(
          `An action with a company rule does up to ${String(COMPANY_RULE_STEP_LIMIT)} steps, its own and the rules’ together.`,
        );
      // What the action writes itself is not what the rule read.
      const written = new Set([
        ...rows(transition, 'argumentFields').map(target),
        ...list.flatMap((step) =>
          step.setField && !step.relationId && !step.madeBy
            ? [step.setField.fieldId]
            : [],
        ),
        String(
          (machine.stateField as Json | undefined)?.fieldId ??
            String(machine.machineId).replace(':', ':derived_state_field.'),
        ),
      ]);
      const read = use.inputs.find(({ fieldId }) => written.has(fieldId));
      if (read)
        return refuse(
          `The action itself writes ${String(rows(design, 'fields').find((f) => f.fieldId === read.fieldId)?.label ?? 'the stage')}, which the rule reads; the rule would answer about an older value.`,
        );
      for (const step of list) {
        if (step.rule?.logicBlockId !== block.logicBlockId) continue;
        const problem = proposedStepProblem(
          design as MergedDesign<Parameters<typeof linkableMove>[0]>,
          use.entityId,
          step,
        );
        if (problem) return refuse(problem);
      }
    }
  return null;
}
