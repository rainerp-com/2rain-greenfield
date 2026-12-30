import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows } from './record-fact.js';
import { isCompanyEntity } from './role-choices.js';
import { AI_LIMITS_SOURCE } from './step-catalog.js';
/** AI-BASE-1 as others may list it: the limits one company set on its AI. */
export const AI_LIMITS_COLUMNS = toldColumns('northstar.ailimits', [
    ['what', 'The AI'],
    ['deeds', 'What'],
    ['records', 'On'],
    ['when', 'When'],
    ['above', 'Only above'],
]);
registerEngineSourceProvider({
    provider: 'northstar.ailimits',
    sources: (revision) => sourceOfOneRecord(revision, {
        sourceId: AI_LIMITS_SOURCE,
        label: 'AI limits',
        row: 'One limit that holds now for the AI in this company.',
        columns: AI_LIMITS_COLUMNS,
        typeIds: rows(revision, 'entities')
            .filter(active)
            .map(({ entityId }) => String(entityId))
            .filter(isCompanyEntity),
    }),
});
