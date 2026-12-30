import { engineCatalogue, narrowsTo, shownColumns, sourcesByRecordType, } from '../../canonical-model/src/engine-sources.js';
import { listConditionValues } from '../../canonical-model/src/list-conditions.js';
import { pageEntries } from '../../canonical-model/src/page-entries.js';
import { rows, target, } from '../../canonical-model/src/record-fact.js';
/** What the condition of a part can be asked of: the record's own values. */
export const partValues = (definition, typeId) => listConditionValues(definition, typeId, [], { figuresOf: new Map() });
/**
 * RECORD-PARTS-1: what may stand on each record page of a design. The
 * catalogue is asked once for the whole design, never once for each page.
 */
export function knownForPages(definition, catalogue = engineCatalogue(definition)) {
    const byType = sourcesByRecordType(catalogue);
    const typeOf = new Map(rows(definition, 'queries').map((query) => [
        String(query.queryId),
        target(query.sourceEntity),
    ]));
    const own = pageEntries(definition, catalogue);
    return (surface) => {
        const typeId = typeOf.get(target(surface.dataSource)) ?? '';
        return {
            sources: [
                ...(byType.get(typeId) ?? []).map((source) => ({
                    sourceId: source.sourceId,
                    label: source.label,
                    row: source.row,
                    // Which record it is asked about is said by the page.
                    columns: shownColumns(source)
                        .filter(({ columnId }) => columnId !== narrowsTo(source, typeId))
                        .map(({ columnId, label }) => ({ columnId, label })),
                    ...(source.ways && { ways: source.ways }),
                    ...(source.stays && { stays: source.stays }),
                })),
                ...own(typeId),
            ],
            values: partValues(definition, typeId),
        };
    };
}
