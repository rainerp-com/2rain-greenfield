import { hours, wallDay, wallTime, } from '../../../../packages/runtime/src/time-words.js';
import { TIME_VERSION_WORDS, timeSpanWords, } from '../../../../packages/runtime/src/time-words.js';
import { CORRECTED_COLUMNS, CORRECTED_SOURCE, TIME_COLUMNS, TIME_RULE_COLUMNS, TIME_SOURCE, } from '../../../../packages/canonical-model/src/time-entries-source.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { named, row, withheldOf } from './rows.js';
const at = (instant, zone) => `${wallDay(instant, zone)} ${wallTime(instant, zone)}`;
/** TIME-CLOCK §6.3: the time recorded on this record; `null`: it could not be
 * read. The hours are told to who may read time, with or without its cost. */
export function timeAnswers(entries, 
/** CLOCK-FIX-1: what was put right. */
put = {}) {
    const base = { source: TIME_SOURCE, columns: named(TIME_COLUMNS) };
    if (entries === null)
        return [{ ...base, rows: [], say: ['Time could not be read. Try again.'] }];
    const corrected = put.corrected ?? [];
    const told = put.words !== undefined ||
        entries.some((one) => one.breakSeconds || one.owed || one.said || one.approved);
    const columns = [...TIME_COLUMNS, ...(told ? TIME_RULE_COLUMNS : [])];
    const asked = (about) => put.words?.asked(about) ?? about;
    const rules = (one) => [
        [
            one.breakSeconds ? hours(one.breakSeconds) : '',
            one.onBreakSince
                ? `on a break since ${wallTime(one.onBreakSince, one.zone)}`
                : '',
            one.breakBack ? 'counted as worked' : '',
        ]
            .filter(Boolean)
            .join(', '),
        Object.entries(one.said ?? {})
            .map(([about, value]) => `${asked(about)}: ${put.words?.answer(about, value) ?? value}`)
            .join(' · '),
        (one.owed ?? []).map(asked).join(' · '),
        one.approved ? `${one.approved.by}, ${at(one.approved.at, one.zone)}` : '',
    ];
    return [
        {
            ...base,
            columns: named(columns),
            rows: entries.map((one) => {
                const from = wallTime(one.startedAt, one.zone);
                const nextDay = one.endedAt &&
                    wallDay(one.endedAt, one.zone) !== wallDay(one.startedAt, one.zone);
                return {
                    ...row(columns, one.entryId, [
                        one.personName,
                        one.workDay,
                        { text: from, value: one.startedAt },
                        one.endedAt
                            ? {
                                text: `${wallTime(one.endedAt, one.zone)}${nextDay ? ' +1 day' : ''}`,
                                value: one.endedAt,
                            }
                            : '',
                        one.seconds === null ? '' : hours(one.seconds),
                        one.state === 'open' ? `Open since ${from}` : 'Closed',
                        one.marks.join(' · '),
                        one.note ?? '',
                        ...(told ? rules(one) : []),
                    ]),
                    called: `${one.personName}, ${one.workDay}`,
                };
            }),
            say: entries.length ? [] : ['No time recorded yet.'],
        },
        ...(corrected.length
            ? [
                {
                    source: CORRECTED_SOURCE,
                    columns: named(CORRECTED_COLUMNS),
                    caption: corrected.length === 1
                        ? '1 entry was corrected, added or removed'
                        : `${String(corrected.length)} entries were corrected, added or removed`,
                    rows: corrected.flatMap((entry) => entry.revisions.map((one, k) => row(CORRECTED_COLUMNS, `${entry.entryId}:${String(one.revision)}`, [
                        k ? '' : entry.personName,
                        TIME_VERSION_WORDS[one.cause],
                        one.cause === 'void'
                            ? 'Removed; it counts nowhere any more'
                            : `${timeSpanWords(one.startedAt, one.endedAt, one.zone, one.seconds)}${one.breakSeconds ? `, without a break of ${hours(one.breakSeconds)}` : one.breakBack ? ', its break counted' : ''}`,
                        one.by,
                        { text: at(one.at, one.zone), value: one.at },
                        one.reason ?? '',
                    ]))),
                    say: [],
                },
            ]
            : []),
    ];
}
registerEngineSourceReader({
    provider: 'northstar.time',
    recordSources: [TIME_SOURCE, CORRECTED_SOURCE],
    // The page reads the entries with the record: its Tasks need them too.
    record: ({ beside, company }, wants) => {
        if (beside.timeWithheld)
            return Promise.resolve(company === null
                ? []
                : withheldOf([TIME_SOURCE, CORRECTED_SOURCE], wants));
        const entries = beside.timeEntries;
        return Promise.resolve(entries ? timeAnswers(entries.rows, entries) : []);
    },
});
