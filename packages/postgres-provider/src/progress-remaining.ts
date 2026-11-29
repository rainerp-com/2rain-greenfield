import type { Pool } from 'pg';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
} from '../../runtime/src/request-runtime-view.js';
import {
  acceptedLegalEntityScopeSelection,
  unavailableProgressResult,
  type SemanticQueryReadModelExecutor,
} from '../../runtime/src/semantic-query-gateway.js';
import { withTrustedRequestRead } from './request-context.js';

export function progressRemainingReadModel(
  pool: Pool,
): SemanticQueryReadModelExecutor {
  return async ({ view, definition, arguments: args, result }) => {
    if (result.outcome === 'not-found')
      return unavailableProgressResult(definition.queryId);
    if (result.outcome !== 'exact') return result;
    const row = result.records[0];
    const field = definition.readModel?.resultFields.progress;
    if (!row || !field || !definition.legalEntityScope)
      throw new Error('Invalid progress reader binding.');
    const [company] = acceptedLegalEntityScopeSelection(
      definition,
      definition.legalEntityScope,
      args,
    );
    const answer = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const { rows } = await client.query<{ answer: ImmutableJsonValue }>(
          'SELECT platform.progress_remaining($1,$2,$3,$4,$5,$6) AS answer',
          [
            view.release.releaseId,
            view.pointer.fence,
            definition.queryId,
            company,
            row.recordId,
            row.revision,
          ],
        );
        return rows[0]!.answer;
      },
    );
    return answer === null
      ? unavailableProgressResult(definition.queryId)
      : {
          ...result,
          records: [{ ...row, values: { ...row.values, [field]: answer } }],
        };
  };
}
