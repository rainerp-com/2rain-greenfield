import type { LinkedStepDefinition } from './linked-step.js';
import type { LogicBlockDefinition } from './logic-block.js';

/**
 * COMPANY-RULES-1: the one list of what an action may do. An action stores its
 * own steps; a company rule stores the steps it may propose with itself, once,
 * in `logicBlocks`. `mergedSteps` joins the two, and everything that asks what
 * an action does (a check, a projection, the approver's words, the reader
 * number) works on its result.
 *
 * The merged design is a type of its own, so code that hands such a check the
 * design as stored does not compile. Only `stepsOfMove` reads the list, and it
 * takes that type; test/architecture/merged-steps.test.ts refuses any other
 * read of the stored steps, except by the editors that write them.
 */
declare const merged: unique symbol;
export type MergedDesign<D = unknown> = D & { readonly [merged]: true };

/** Which answer of which rule decides a step; absent on an action's own. */
export interface RuleOfStep {
  readonly logicBlockId: string;
  readonly port: string;
}
export type MergedStep = LinkedStepDefinition & {
  readonly rule?: RuleOfStep;
};

type Json = Readonly<Record<string, unknown>>;
const rows = (source: unknown, key: string): readonly Json[] => {
  const value = (source as Json | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};

/** The rules that propose steps on one action, in the order they run. */
function proposedOn(design: unknown): ReadonlyMap<string, MergedStep[]> {
  const found = new Map<
    string,
    { position: number; logicBlockId: string; steps: MergedStep[] }[]
  >();
  for (const block of rows(design, 'logicBlocks'))
    for (const use of rows(block, 'uses') as unknown as readonly NonNullable<
      LogicBlockDefinition['uses']
    >[number][]) {
      if (!use.proposes) continue;
      const { transitionId, position, steps } = use.proposes;
      const logicBlockId = String(block.logicBlockId);
      found.set(transitionId, [
        ...(found.get(transitionId) ?? []),
        {
          position,
          logicBlockId,
          steps: steps.map(({ port, step }) => ({
            ...step,
            rule: { logicBlockId, port },
          })),
        },
      ]);
    }
  return new Map(
    [...found].map(([transitionId, rules]) => [
      transitionId,
      rules
        .sort(
          (a, b) =>
            a.position - b.position ||
            (a.logicBlockId < b.logicBlockId ? -1 : 1),
        )
        .flatMap(({ steps }) => steps),
    ]),
  );
}

/**
 * The action's own hand-overs, returns and moves in the owner's order, then
 * the rules' moves by position; then its own drafts, then the rules' drafts.
 * A field step of its own stays first.
 */
function joined(
  own: readonly MergedStep[],
  proposed: readonly MergedStep[],
): MergedStep[] {
  const draft = own.findIndex(
    (step) => step.operationKind === 'action' && !step.setField,
  );
  const at = draft < 0 ? own.length : draft;
  const drafts = (step: MergedStep) => step.operationKind === 'action';
  return [
    ...own.slice(0, at),
    ...proposed.filter((step) => !drafts(step)),
    ...own.slice(at),
    ...proposed.filter(drafts),
  ];
}

/**
 * The design with each action's whole list. A design without a rule is
 * returned as it is, the same object; one that is merged already as well.
 */
export function mergedSteps<D>(design: D): MergedDesign<D> {
  const proposed = proposedOn(design);
  const machines = rows(design, 'stateMachines');
  if (
    !proposed.size ||
    machines.some((machine) =>
      rows(machine, 'transitions').some((transition) =>
        rows(transition, 'linkedSteps').some((step) => step.rule !== undefined),
      ),
    )
  )
    return design as MergedDesign<D>;
  return {
    ...design,
    stateMachines: machines.map((machine) => ({
      ...machine,
      transitions: rows(machine, 'transitions').map((transition) => {
        const steps = proposed.get(String(transition.transitionId));
        return steps
          ? {
              ...transition,
              linkedSteps: joined(
                rows(
                  transition,
                  'linkedSteps',
                ) as unknown as readonly MergedStep[],
                steps,
              ),
            }
          : transition;
      }),
    })),
  } as unknown as MergedDesign<D>;
}

/** Every step an action of the merged design may do, in the order they run. */
export function stepsOfMove(
  _design: MergedDesign,
  transition: unknown,
): readonly MergedStep[] {
  return rows(transition, 'linkedSteps') as unknown as readonly MergedStep[];
}
