/**
 * ATOMIC-TASK S1 (docs/design-notes/ATOMIC-TASK.md §5): a Task declared
 * `commit: 'together'` runs every step in one transaction; either every step
 * happens or none does.
 */

/**
 * Reader rung (surface family): an older reader would run the steps of a
 * `together` Task one by one -- the exact harm -- so the key raises the floor.
 * Provisional number: the next free rung on the base, renumbered at merge.
 */
export const ATOMIC_TASK_SURFACE_READER = 107;

/** Steps a `together` Task may declare: bounds the stock lock hold (§8). */
export const TOGETHER_TASK_MAX_STEPS = 8;

interface TaskStepShape {
  readonly stepId: string;
  readonly operation: { readonly targetId: string };
  readonly bindings: readonly {
    readonly path: readonly string[];
    readonly value: {
      readonly source: string;
      readonly stepId?: string | undefined;
    };
  }[];
  readonly each?: true | undefined;
}
interface TaskShape {
  readonly commit?: 'together' | undefined;
  readonly rows?: unknown;
  readonly steps: readonly TaskStepShape[];
}
interface OperationShape {
  readonly effect: { readonly kind: string };
  readonly documentPosting?: unknown;
  readonly kind?: string | undefined;
}

/**
 * The compiler checks of a `together` Task (§5.2), as a refusal reason, or
 * null. Whether a capability step's executor joins a Task is known only where
 * the capability table is (the gateway refuses it at run time, §5.2 item 1).
 */
export function togetherTaskProblem(
  action: TaskShape,
  operations: ReadonlyMap<string, OperationShape>,
): string | null {
  if (action.commit !== 'together') return null;
  if (
    action.steps.length === 0 ||
    action.steps.length > TOGETHER_TASK_MAX_STEPS ||
    action.rows !== undefined ||
    action.steps.some((step) => step.each)
  )
    return 'task.bound: a together Task declares 1 to 8 steps and no per-row steps';
  const seen = new Set<string>();
  for (const step of action.steps) {
    const operation = operations.get(step.operation.targetId);
    if (!operation) return 'task.stepNotEnlistable: a step names no operation';
    // S1 enlists moves and joining capability executors only (§4.2).
    if (
      operation.effect.kind !== 'transitionStateEffect' &&
      operation.effect.kind !== 'registeredCapabilityEffect'
    )
      return `task.stepNotEnlistable: ${step.stepId} cannot run together with other steps`;
    for (const binding of step.bindings)
      if (
        binding.value.source === 'step' &&
        !seen.has(binding.value.stepId ?? '')
      )
        return 'task.order: a step reads only an earlier step';
    // A document issue's lines and stock identities are derived inside the
    // Task from the record its earlier step made and compared with the
    // reviewed plan; the page binds the record and nothing else (§4.4).
    if (
      operation.documentPosting !== undefined &&
      (step.bindings.length !== 1 ||
        step.bindings[0]!.path.join('.') !== 'recordId' ||
        step.bindings[0]!.value.source !== 'step')
    )
      return 'task.stockIdentityUnplanned: a stock issue in a together Task binds only the record an earlier step made';
    seen.add(step.stepId);
  }
  return null;
}

export function declaresTogetherTask(
  compositions: Iterable<
    { readonly actions: readonly TaskShape[] } | undefined
  >,
): boolean {
  for (const composition of compositions)
    if (composition?.actions.some((action) => action.commit === 'together'))
      return true;
  return false;
}
