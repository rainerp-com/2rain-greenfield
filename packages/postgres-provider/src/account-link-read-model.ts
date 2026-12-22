import type { Pool } from 'pg';
import { ACCOUNT_LINK_READ_OUTPUT } from '@north-star/canonical-model';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryReadModelExecutor } from '../../runtime/src/semantic-query-gateway.js';
import { withTrustedRequestRead } from './request-context.js';

/** What the "Linked to" fact says of each record; null when undeclared. */
export async function accountLinkStates(
  pool: Pool,
  view: RequestRuntimeView,
  entityId: string,
  recordIds: readonly string[],
): Promise<readonly (string | null)[]> {
  return withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) => {
      const states: (string | null)[] = [];
      for (const recordId of recordIds) {
        const { rows } = await client.query<{
          eligible: boolean;
          holder: string | null;
        }>('SELECT * FROM platform.staff_record_link_state($1,$2)', [
          entityId,
          recordId,
        ]);
        const state = rows[0];
        states.push(
          !state
            ? null
            : (state.holder ??
                (state.eligible ? 'Not linked' : 'Not eligible')),
        );
      }
      return states;
    },
  );
}

/**
 * States, for a record of the declared account-link target, who its link
 * names and whether it can be linked at all (X6 W2). A read model that
 * declares the `account_link_status` result field gets it; every other read
 * passes through unchanged, and a record of any other entity states nothing.
 * Only the display name leaves the database; the account id never does.
 */
export function withAccountLinkState(
  pool: Pool,
  next: SemanticQueryReadModelExecutor,
): SemanticQueryReadModelExecutor {
  return async (request) => {
    const result = await next(request);
    const { definition, view } = request;
    const field = definition.readModel?.resultFields[ACCOUNT_LINK_READ_OUTPUT];
    if (!field || result.outcome !== 'exact') return result;
    const states = await accountLinkStates(
      pool,
      view,
      definition.sourceEntityId,
      result.records.map((row) => row.recordId),
    );
    const records = result.records.map((row, index) => ({
      ...row,
      values: { ...row.values, [field]: states[index] ?? null },
    }));
    return { ...result, records };
  };
}
