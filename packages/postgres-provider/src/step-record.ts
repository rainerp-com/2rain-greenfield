/**
 * BUTTON-ACTS-2: the record an act stands on, as this person may read it now;
 * null where it is not theirs to open. A lost connection is no answer.
 */
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { typeReadQuery } from './record-labels.js';
import type { StepThing } from './step-engines.js';

export async function stepRecord(
  queryGateway: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  thing: StepThing,
  relationTargets: readonly string[] = [],
) {
  const query = typeReadQuery(view, thing.entityId!);
  const scope = query?.legalEntityScope;
  if (!query || (scope && !thing.company)) return null;
  const read = await queryGateway
    .invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId: thing.recordId,
        ...(relationTargets.length && { relationTargets }),
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne'
              ? thing.company
              : [thing.company],
        }),
      },
    } as never)
    .catch((error: unknown) => {
      if (uncertainFailure(error)) throw error;
      return null;
    });
  const record = read?.records.find(
    ({ recordId }) => recordId === thing.recordId,
  );
  return record && !record.archived ? record : null;
}
