/**
 * ATOMIC-TASK refusals (docs/design-notes/ATOMIC-TASK.md §4, §9). Kept in a
 * module of their own so the kernel, the trust service and the coordinator
 * share them without an import cycle.
 */
export class TaskStepAlreadyCommittedError extends Error {
  readonly code = 'TASK_STEP_ALREADY_COMMITTED' as const;
  override readonly name = 'TaskStepAlreadyCommittedError';
  constructor() {
    super('This step was already done outside this task.');
  }
}

/** The same Task key arrived with a different request. */
export class TaskKeyReusedError extends Error {
  readonly code = 'TASK_KEY_REUSED' as const;
  override readonly name = 'TaskKeyReusedError';
  constructor() {
    super('This task key was already used for a different request.');
  }
}

/** A step that is not an enlisted posting wrote a stock fact relation. */
export class TaskForeignStockWriteError extends Error {
  readonly code = 'TASK_FOREIGN_STOCK_WRITE' as const;
  override readonly name = 'TaskForeignStockWriteError';
  constructor(readonly relations: readonly string[]) {
    super(
      `A task step wrote stock facts outside the posting: ${relations.join(', ')}`,
    );
  }
}

/** COMMIT got no answer (the connection was lost): committed or not is
 * unknown, so the person is told to Retry, which replays or runs fresh. */
export class TaskCommitUncertainError extends Error {
  readonly code = 'TASK_COMMIT_UNCERTAIN' as const;
  override readonly name = 'TaskCommitUncertainError';
  constructor(override readonly cause: unknown) {
    super('We could not confirm it was saved.');
  }
}
