/**
 * IMPORT-BOOKS-1: a page of rows as this release says it, with what the step
 * catalogue says today of the step it names. The release holds neither a word
 * nor an ask of the catalogue, so either may change under a published page: a
 * page that no longer says all its step needs is idle, and is not there.
 */
import { stepStands, } from '../../canonical-model/src/file-import.js';
import { pinnedRowStep, } from '../../canonical-model/src/row-step.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
/** The step of a type as this release and the catalogue have it now. */
export function rowStepNow(view, entityId, operationId, 
/** Which one, where the operation has several. */
kind) {
    const operations = parsePinnedOperationCatalog(view.projections.operation.payload);
    return pinnedRowStep(operations, entityId, operationId, (fieldId) => operations.some(({ effect, lifecycle, inputContract }) => effect.kind === 'createRecordEffect' &&
        lifecycle === 'active' &&
        effect.entity.targetId === entityId &&
        inputContract?.fields.some((field) => field.fieldId === fieldId && field.fieldKind === 'textFieldType')), kind);
}
export function servedFileImport(view, page) {
    if (!page)
        return null;
    const { columns, step: chosen, ...rest } = page;
    const step = chosen && rowStepNow(view, page.entityId, chosen.operationId, chosen.kind);
    if (chosen && (!step || !stepStands(page, step)))
        return null;
    return {
        ...rest,
        ...(columns && {
            columns: columns.map(({ column, label, month }) => ({
                column,
                label: label ??
                    step?.asks.find((ask) => ask.column === column)?.label ??
                    column,
                ...(month && { month }),
            })),
        }),
        ...(step && { step }),
    };
}
