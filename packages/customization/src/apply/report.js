/**
 * Customize patch application, report (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { applyReportRevision, reportProblemWords } from '../report-revision.js';
import { applyMeasureRevision } from '../measure-revision.js';
import { catalogDefinition } from '../catalog-definition.js';
import { refusal } from './shared.js';
/** The refusal as a sentence; `subject` keeps the ID an upgrade looks up. */
function inWords(authored, problem) {
    let catalog = authored;
    try {
        catalog = catalogDefinition(authored);
    }
    catch {
        // The names of the written design are enough.
    }
    const words = reportProblemWords(catalog, problem);
    return {
        ...refusal('CUSTOMIZE_REPORT_CONFLICT', words),
        ...(words !== problem && { subject: problem }),
    };
}
export function addReportRevision(authored, patch, previous, identityOnly) {
    if (previous.some((p) => p.kind === 'addReportRevision' && p.revisionId === patch.revisionId))
        return refusal('CUSTOMIZE_REPORT_CONFLICT', 'This report revision ID has already been used.');
    const problem = applyReportRevision(authored, patch, identityOnly, () => catalogDefinition(authored));
    return problem ? inWords(authored, problem) : null;
}
export function addMeasureRevision(authored, patch, previous, identityOnly) {
    if (previous.some((p) => p.kind === 'addMeasureRevision' && p.revisionId === patch.revisionId))
        return refusal('CUSTOMIZE_REPORT_CONFLICT', 'This measure revision ID has already been used.');
    const problem = applyMeasureRevision(authored, patch, identityOnly, () => catalogDefinition(authored));
    return problem ? inWords(authored, problem) : null;
}
