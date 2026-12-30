import {
  engineCatalogue,
  narrowsTo,
  shownColumns,
  type EngineCatalogue,
  type ProvidedSource,
  sourcesByRecordType,
  standsAnywhere,
} from '../../canonical-model/src/engine-sources.js';
import type { ConditionValue } from '../../canonical-model/src/condition.js';
import { listConditionValues } from '../../canonical-model/src/list-conditions.js';
import { pageEntries } from '../../canonical-model/src/page-entries.js';
import {
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import { relationLabels } from './relation-labels.js';
import type { KnownForPage } from './layout-revision.js';

/** What the condition of a part can be asked of: the record's own values. */
export const partValues = (
  definition: unknown,
  typeId: string,
): readonly ConditionValue[] =>
  listConditionValues(
    definition as Parameters<typeof listConditionValues>[0],
    typeId,
    [],
    { figuresOf: new Map() },
  );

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
  const own = pageEntries(definition, catalogue, relationLabels(definition));
  // What is only about the person who looks stands on any page.
  const anywhere = [...catalogue.sources.values()].filter(standsAnywhere);
  return (surface) => {
    const typeId = typeOf.get(target(surface.dataSource)) ?? '';
    const known = (
      source: ProvidedSource,
    ): KnownForPage['sources'][number] => ({
      sourceId: source.sourceId,
      label: source.label,
      row: source.row,
      // Which record it is asked about is said by the page.
      columns: shownColumns(source)
        .filter(({ columnId }) => columnId !== narrowsTo(source, typeId))
        .map(({ columnId, label }) => ({ columnId, label })),
      ...(source.ways && { ways: source.ways }),
      ...(source.stays && { stays: source.stays }),
      ...(source.form && { form: source.form.kind }),
      ...(standsAnywhere(source) && { formOnly: true as const }),
    });
    return {
      sources: [
        ...(byType.get(typeId) ?? []).map(known),
        ...own(typeId),
        ...anywhere.map(known),
      ],
      values: partValues(definition, typeId),
    };
  };
}
