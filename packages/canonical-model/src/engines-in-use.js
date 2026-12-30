/**
 * SMART-LIST-1: what the engines of ONE release declare, as far as its lists use
 * it, the parts of its record pages (RECORD-PARTS-1) and its workflows
 * (CODE-FLOW-1), the words of the
 * conditions its views go by, and (TICK-ACT-1) the buttons
 * over ticked rows with what each does. It is worked out by the
 * code of today from the release's own design whenever a release is loaded, and
 * stands in neither: a design or a compiled release that held a label of ours
 * could not be compiled to the same bytes again after we changed it.
 */
import { conditionWords } from './condition.js';
import { withChargeAsFigure } from './charge-figure-source.js';
import { engineCatalogue, } from './engine-sources.js';
import { figuresInList } from './figure-columns.js';
import { hasCondition } from './list-conditions.js';
import { isPageEntry, PAGE_FIGURES } from './page-entries.js';
import { recordSourceList } from './record-sources.js';
import { conditionValuesOf } from './source-list.js';
import { OPEN_DOCUMENTS_SOURCE, openDocumentTypes, } from './open-document-source.js';
import { reminderDueTypes, REMINDERS_SOURCE, } from './reminder-source.js';
import { bindTickActions } from './tick-actions.js';
/** Null for a release none of whose lists or reports uses an engine, a condition
 * or a button over ticked rows, none of whose record pages shows a part, and none of whose
 * workflows reads an engine. */
export function enginesInUse(definition) {
    const { surfaces = [], queries = [], workflows = [], } = (definition ?? {});
    const lists = surfaces.flatMap(({ surfaceId, lifecycle, dataSource, list }) => {
        if (!list || lifecycle === 'retired')
            return [];
        const entityId = String(queries.find(({ queryId }) => queryId === dataSource?.targetId)
            ?.sourceEntity?.targetId);
        return [
            { surfaceId, entityId, list: withChargeAsFigure(list, () => entityId) },
        ];
    });
    const sources = new Set(lists.flatMap(({ list }) => list.source?.sourceId ?? []));
    const figures = new Set(lists.flatMap(({ list }) => [...figuresInList(list)]));
    // A part of a record page shows an engine's rows, or figures of its record.
    for (const { source, columns } of surfaces.flatMap(({ lifecycle, layouts }) => lifecycle === 'retired'
        ? []
        : (layouts ?? []).flatMap(({ body }) => (body.parts ?? []).flatMap(({ entries }) => entries))))
        if (source === PAGE_FIGURES)
            for (const { columnId } of columns)
                figures.add(columnId);
        else if (!isPageEntry(source))
            sources.add(source);
    // CODE-FLOW-1: a workflow reads an engine's rows, or a figure.
    for (const { grants } of workflows)
        for (const id of grants?.reads ?? []) {
            sources.add(id);
            figures.add(id);
        }
    // BOOKS-REPORT-1: so does a report; the lists of the company are no engine's.
    for (const { lifecycle, report } of surfaces) {
        const read = report?.body.engine?.sourceId;
        if (read && lifecycle !== 'retired' && recordSourceList(read) === null)
            sources.add(read);
    }
    const compared = lists.filter(({ list }) => list.views.some(hasCondition));
    const tickActions = bindTickActions(definition);
    if (!sources.size && !figures.size && !compared.length && !tickActions.length)
        return null;
    const catalogue = engineCatalogue(definition);
    return Object.freeze({
        tickActions,
        openDocuments: sources.has(OPEN_DOCUMENTS_SOURCE)
            ? openDocumentTypes(definition)
            : [],
        reminders: sources.has(REMINDERS_SOURCE)
            ? reminderDueTypes(definition)
            : [],
        sources: [...catalogue.sources.values()].flatMap((one) => {
            const { ready, ...source } = one;
            void ready;
            return sources.has(source.sourceId) ? [source] : [];
        }),
        figures: [...catalogue.figures.values()].filter(({ figureId }) => figures.has(figureId)),
        conditionWords: Object.fromEntries(compared.map(({ surfaceId, entityId, list }) => {
            const values = conditionValuesOf(definition, entityId, list, catalogue);
            return [
                surfaceId,
                Object.fromEntries(list.views.flatMap(({ viewId, conditions }) => conditions
                    ? [[viewId, conditionWords(conditions.where, values)]]
                    : [])),
            ];
        })),
    });
}
