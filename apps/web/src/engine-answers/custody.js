import { STILL_HAS_COLUMNS, STILL_HAS_SOURCE, WHERE_COLUMNS, WHERE_SOURCE, WHO_HAS_COLUMNS, WHO_HAS_SOURCE, } from '../../../../packages/canonical-model/src/has-now-source.js';
import { hasWords, waitingWords, whoHasWords, } from '../../../../packages/canonical-model/src/has-now-words.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, row } from './rows.js';
import { CELL_NOT_SHOWN } from '../../../../packages/canonical-model/src/record-parts.js';
/** HAS-NOW-1: who has this record, what it still has, and where it is. */
export function custodyAnswers(now) {
    const name = (line, text) => ({
        text,
        ...(line.other && {
            record: { entityId: line.other.entityId, recordId: line.other.recordId },
        }),
    });
    const key = (line, at) => `${line.other?.recordId ?? 'unnamed'}/${String(at)}`;
    const waiting = waitingWords(now.waiting);
    return [
        ...(now.place
            ? [
                {
                    source: WHERE_SOURCE,
                    columns: named(WHERE_COLUMNS),
                    rows: [row(WHERE_COLUMNS, 'place', [now.place])],
                    say: [],
                },
            ]
            : []),
        ...(now.who.length
            ? [
                {
                    source: WHO_HAS_SOURCE,
                    columns: named(WHO_HAS_COLUMNS),
                    rows: now.who.map((line, at) => {
                        const words = whoHasWords(line);
                        return row(WHO_HAS_COLUMNS, key(line, at), [
                            name(line, words.name),
                            words.rest,
                            line.other ? line.since : CELL_NOT_SHOWN,
                            line.other ? line.until : CELL_NOT_SHOWN,
                        ]);
                    }),
                    say: waiting ? [waiting] : [],
                },
            ]
            : []),
        ...(now.has.length
            ? [
                {
                    source: STILL_HAS_SOURCE,
                    columns: named(STILL_HAS_COLUMNS),
                    rows: now.has.map((line, at) => {
                        const words = hasWords(line);
                        return row(STILL_HAS_COLUMNS, key(line, at), [
                            name(line, words.name),
                            words.rest,
                            line.line,
                            line.other ? line.since : CELL_NOT_SHOWN,
                            line.other ? line.until : CELL_NOT_SHOWN,
                        ]);
                    }),
                    say: [],
                },
            ]
            : []),
    ];
}
registerEngineSourceReader({
    provider: 'northstar.custody',
    recordSources: [WHERE_SOURCE, WHO_HAS_SOURCE, STILL_HAS_SOURCE],
    record: async (at) => {
        const { entityId, recordId } = at.record;
        const now = at.company &&
            (await composed(at).whoHas?.(at.view, at.company, {
                entityId,
                recordId,
            }));
        return now ? custodyAnswers(now) : [];
    },
});
