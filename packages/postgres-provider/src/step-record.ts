/**
 * BUTTON-ACTS-2: the record an act stands on, as this person may read it now;
 * null where it is not theirs to open. A lost connection is no answer.
 */
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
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
  const { recordId } = thing;
  return (
    (
      await stepRecords(queryGateway, view, thing, [recordId!], relationTargets)
    ).get(recordId!) ?? null
  );
}

/** Several records of one type, each as above, with one question; one that is
 * not theirs to open is left out. */
export async function stepRecords(
  queryGateway: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  thing: Pick<StepThing, 'company' | 'entityId'>,
  [first, ...besides]: readonly string[],
  relationTargets: readonly string[] = [],
): Promise<ReadonlyMap<string, SemanticRecordDto>> {
  const query = typeReadQuery(view, thing.entityId!);
  const scope = query?.legalEntityScope;
  if (!query || (scope && !thing.company)) return new Map();
  const read = await queryGateway
    .invoke(
      view,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId: first,
          ...(relationTargets.length && { relationTargets }),
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne'
                ? thing.company
                : [thing.company],
          }),
        },
      } as never,
      ...(besides.length ? [{ besides }] : []),
    )
    .catch((error: unknown) => {
      if (uncertainFailure(error)) throw error;
      return null;
    });
  return new Map(
    (read?.records ?? []).flatMap((record) =>
      record.archived ? [] : [[record.recordId, record] as const],
    ),
  );
}
