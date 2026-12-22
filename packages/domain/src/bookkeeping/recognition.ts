/**
 * DEFERRED-REVENUE-1: run revenue recognition from the company page. Two
 * confirmation-class operations on the company record, run by the ledger's
 * recognition capabilities under ONE application permission ("Recognize
 * revenue", granted to no role by default but the owner's all-permissions
 * role): the run, which the ledger reviews first (the moves due through the
 * proposed day and their digest), and the reversal of the latest run, which
 * the ledger also reviews first. The ledger's SQL holds every check.
 */
export const LEDGER_RECOGNITION_RUN_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_recognition_run' as const;
export const LEDGER_RECOGNITION_REVERSE_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_recognition_reverse' as const;

export function bookkeepingRecognitionIds(namespace: string) {
  return {
    operationIds: {
      run: `${namespace}:operation.bookkeeping_recognition_run`,
      reverse: `${namespace}:operation.bookkeeping_recognition_reverse`,
    },
    permissionId: `${namespace}:permission.bookkeeping_recognition_run`,
  } as const;
}

type Id = (kind: string, name: string) => string;

/**
 * The company page's two reviewed Tasks. Neither takes an input: the ledger
 * proposes the run (the earliest open month with revenue due, else today)
 * and the reversal (the latest run not reversed), and the person confirms
 * exactly what the review showed.
 */
export function bookkeepingRecognitionActions(
  id: Id,
): Record<string, unknown>[] {
  const task = (
    name: 'run' | 'reverse',
    label: string,
    description: string,
    orderKey: number,
  ) => ({
    actionId: id('action', `bookkeeping_recognition_${name}`),
    label,
    description,
    orderKey,
    conditions: [],
    inputs: [],
    steps: [
      {
        stepId: id('step', `bookkeeping_recognition_${name}`),
        operation: {
          kind: 'operationReference',
          schemaVersion: 'v6',
          targetId: id('operation', `bookkeeping_recognition_${name}`),
        },
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'record', field: 'recordId' },
          },
          {
            path: ['expectedRevision'],
            value: { source: 'record', field: 'revision' },
          },
        ],
      },
    ],
  });
  return [
    task(
      'run',
      'Recognize revenue',
      'Moves the revenue earned so far on invoice lines recognized over time from Deferred revenue to their income accounts, month by month, and books credit notes against them.',
      70,
    ),
    task(
      'reverse',
      'Reverse last recognition',
      "Undoes the latest recognition run with its exact mirror on the run's own day, so the months can be run again. A run in closed books is refused until the books are reopened.",
      80,
    ),
  ];
}
