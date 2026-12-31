import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { CompositionData } from './surface-composition.js';

/** The lines of a record as its page shows them, and the one that is chosen:
 * by the address, or the only one there is. The read that compares prices
 * decides itself whether these are the lines a price is compared of. */
export function chargeLineOf(
  children: unknown,
  selections: unknown,
  record: SemanticRecordDto,
  query: URLSearchParams,
): {
  readonly chosen: SemanticRecordDto;
  readonly all: readonly SemanticRecordDto[];
} | null {
  const listed = (
    (children as CompositionData['children'] | undefined) ?? []
  ).filter(
    (child) =>
      child.status === 'ready' &&
      !child.namesWithheld &&
      child.definition.parent?.ownership === 'parentScopedChild' &&
      child.definition.parent.value.source === 'record' &&
      child.definition.columns.filter((column) => column.reference).length >=
        2 &&
      child.rows.length > 0,
  );
  const lines =
    listed.find(
      (child) => child.rows[0]!.record.entityId === record.entityId + '_lines',
    ) ?? listed[0];
  if (!lines) return null;
  const all = lines.rows.map((one) => one.record);
  const choices = query.getAll('select:' + lines.definition.datasetId);
  const chosen =
    choices.length === 1
      ? (selections as CompositionData['selections'] | undefined)?.[
          lines.definition.datasetId
        ]
      : choices.length === 0 && all.length === 1
        ? all[0]
        : undefined;
  return chosen ? { chosen, all } : null;
}
