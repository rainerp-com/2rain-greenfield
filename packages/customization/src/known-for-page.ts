import {
  engineCatalogue,
  shownColumns,
  type EngineCatalogue,
  sourcesByRecordType,
} from '../../canonical-model/src/engine-sources.js';
import {
  active,
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import type { KnownForPage } from './layout-revision.js';

/**
 * RECORD-PARTS-1: what may stand on each record page of a design. The
 * catalogue is asked once for the whole design, never once for each page.
 */
export function knownForPages(
  definition: unknown,
  catalogue: EngineCatalogue = engineCatalogue(definition),
): (surface: Json) => KnownForPage {
  const byType = sourcesByRecordType(catalogue);
  const typeOf = new Map(
    rows(definition, 'queries').map((query) => [
      String(query.queryId),
      target(query.sourceEntity),
    ]),
  );
  const stagesOf = new Map(
    rows(definition, 'stateMachines')
      .filter(active)
      .map((machine) => [
        target(machine.entity),
        rows(machine, 'states').map((state) => ({
          id: String(state.stateId),
          label: String(state.label),
        })),
      ]),
  );
  return (surface) => {
    const typeId = typeOf.get(target(surface.dataSource)) ?? '';
    return {
      sources: (byType.get(typeId) ?? []).map((source) => ({
        sourceId: source.sourceId,
        label: source.label,
        row: source.row,
        columns: shownColumns(source).map(({ columnId, label }) => ({
          columnId,
          label,
        })),
      })),
      stages: stagesOf.get(typeId) ?? [],
    };
  };
}
