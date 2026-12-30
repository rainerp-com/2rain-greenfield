import { SHORT_OF_KIND_COLUMNS, SHORT_OF_KIND_SOURCE, } from '../../../../packages/canonical-model/src/booking-facts-source.js';
import { kindShortRest, kindShortTitle, kindShortWords, } from '../../../../packages/canonical-model/src/kind-short-words.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, row } from './rows.js';
registerEngineSourceReader({
    provider: 'northstar.booking',
    recordSources: [SHORT_OF_KIND_SOURCE],
    record: async (at) => {
        const { entityId, recordId } = at.record;
        const short = at.company &&
            (await composed(at).kindShort?.(at.view, at.company, {
                entityId,
                recordId,
            }));
        return short
            ? [
                {
                    source: SHORT_OF_KIND_SOURCE,
                    title: kindShortTitle(short),
                    columns: named(SHORT_OF_KIND_COLUMNS),
                    rows: short.lines.map((line, k) => row(SHORT_OF_KIND_COLUMNS, `${line.by.recordId}/${String(k)}`, [
                        {
                            text: line.by.name,
                            record: {
                                entityId: line.by.entityId,
                                recordId: line.by.recordId,
                            },
                        },
                        kindShortWords(line),
                        line.kind,
                        line.from,
                        line.until,
                        String(line.asked),
                        String(line.missing),
                    ])),
                    say: kindShortRest(short, (type) => at.names.type(type) ?? 'Records'),
                },
            ]
            : [];
    },
});
