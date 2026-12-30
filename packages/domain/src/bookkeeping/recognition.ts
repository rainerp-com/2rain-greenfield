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
