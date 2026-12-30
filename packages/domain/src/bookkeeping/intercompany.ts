/**
 * INTERCOMPANY-2: the intercompany step reached from the company page
 * (migration `ledger_intercompany_gateway`). Three confirmation-class
 * operations on the company record, each run by its own ledger capability:
 * designate the due-from/due-to accounts for a partner company, post one step
 * (a balanced entry in each company, both or neither) and reverse a step. The
 * ledger's SQL holds every check: permission in BOTH companies for post and
 * reverse, both companies live, the pinned release and policy epoch, the
 * consumed single-use grant whose invocation is the audit row. The person
 * types codes and a decimal amount, as on the other books Tasks.
 */
export const LEDGER_INTERCOMPANY_DESIGNATE_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_intercompany_designate' as const;
export const LEDGER_INTERCOMPANY_POST_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_intercompany_post' as const;
export const LEDGER_INTERCOMPANY_REVERSE_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_intercompany_reverse' as const;

export function bookkeepingIntercompanyIds(namespace: string) {
  return {
    operationIds: {
      designate: `${namespace}:operation.bookkeeping_intercompany_designate`,
      post: `${namespace}:operation.bookkeeping_intercompany_post`,
      reverse: `${namespace}:operation.bookkeeping_intercompany_reverse`,
    },
    permissionIds: {
      designate: `${namespace}:permission.bookkeeping_intercompany_designate`,
      post: `${namespace}:permission.bookkeeping_intercompany_post`,
      reverse: `${namespace}:permission.bookkeeping_intercompany_reverse`,
    },
  } as const;
}
