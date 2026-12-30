import { AI_LIMITS_COLUMNS } from '../../../../packages/canonical-model/src/ai-limits-source.js';
import { AI_LIMITS_SOURCE } from '../../../../packages/canonical-model/src/step-catalog.js';
import { limitSentence, limitWords, } from '../../../../packages/operations-agent/src/limit-words.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { typeLabel } from '../../../../packages/postgres-provider/src/pick-list-read.js';
import { isCompanyEntity } from '../../../../packages/canonical-model/src/role-choices.js';
import { composed } from './composed.js';
import { named, notTold, row } from './rows.js';
/** AI-BASE-1: what the AI of this company asks first, or never does. */
registerEngineSourceReader({
    provider: 'northstar.ailimits',
    recordSources: [AI_LIMITS_SOURCE],
    record: async (at) => {
        const { aiLimits } = composed(at);
        const { entityId, recordId } = at.record;
        if (!aiLimits || !isCompanyEntity(entityId))
            return [];
        const limits = await aiLimits(at.view, recordId).catch((error) => error.code === '42501' ? 'withheld' : 'unread');
        if (typeof limits === 'string')
            return [notTold(AI_LIMITS_SOURCE, limits)];
        return [
            {
                source: AI_LIMITS_SOURCE,
                columns: named(AI_LIMITS_COLUMNS),
                rows: limits.map((limit) => {
                    const words = limitWords(limit, (id) => typeLabel(at.view, id));
                    return {
                        ...row(AI_LIMITS_COLUMNS, limit.limitId, [
                            words.how,
                            words.deeds,
                            words.records,
                            words.when,
                            words.above,
                        ]),
                        called: limitSentence(words),
                    };
                }),
                say: limits.length
                    ? []
                    : [
                        'No limit is set. The AI may do everything that the person it works for may do.',
                    ],
            },
        ];
    },
});
