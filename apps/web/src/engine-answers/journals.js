import { REVERSALS_COLUMNS, REVERSALS_SOURCE, } from '../../../../packages/canonical-model/src/pressed-facts-source.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { reversalsWaitingWords } from '../journal-reversal.js';
import { composed } from './composed.js';
import { named, row } from './rows.js';
/** SIGNIN-CARE-1: the reversals of a company that wait for a person, until each
 * is in the books. */
registerEngineSourceReader({
    provider: 'northstar.journals',
    recordSources: [REVERSALS_SOURCE],
    record: async (at) => {
        if (!at.record.entityId.endsWith(':entity.legal_entity'))
            return [];
        const waiting = await composed(at).journalReversals?.waiting(at.view, at.record.recordId);
        const words = waiting && reversalsWaitingWords(waiting);
        return words
            ? [
                {
                    source: REVERSALS_SOURCE,
                    title: words.title,
                    columns: named(REVERSALS_COLUMNS),
                    caption: words.total,
                    rows: words.journals.map(({ entityId, recordId, name, when }) => row(REVERSALS_COLUMNS, recordId, [
                        { text: name, record: { entityId, recordId } },
                        when.replace(/^, /u, ''),
                    ])),
                    say: [...(words.more ? [words.more] : []), words.wayOut],
                },
            ]
            : [];
    },
});
