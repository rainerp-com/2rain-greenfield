import { LIVE_CODES_COLUMNS, TAKEN_OFF_CODES_COLUMNS, TAKEN_OFF_CODES_SOURCE, } from '../../../../packages/canonical-model/src/record-code-source.js';
import { LIVE_CODES_SOURCE, pinnedRecordCodes, } from '../../../../packages/canonical-model/src/record-codes.js';
import { partLook, } from '../../../../packages/canonical-model/src/record-parts.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { displayInstant } from '../date-time-field.js';
import { composed } from './composed.js';
import { named, row } from './rows.js';
/** SCAN-1: the codes a record is found by, and those it had. */
export function codeAnswers({ codes, more, numbers, zone }, query = new URLSearchParams()) {
    const name = partLook(LIVE_CODES_SOURCE);
    const looked = query.get(name)?.trim() ?? '';
    const when = (at) => ({
        text: displayInstant(at, zone) + (zone === 'UTC' ? ' UTC' : ''),
        value: at,
    });
    const live = codes.filter(({ removedAt }) => removedAt === null);
    const off = codes.filter(({ removedAt }) => removedAt !== null);
    return [
        {
            source: LIVE_CODES_SOURCE,
            columns: named(LIVE_CODES_COLUMNS),
            rows: live.map((one) => ({
                ...row(LIVE_CODES_COLUMNS, one.codeId, [
                    one.code,
                    one.made ? 'Made here' : 'Came with it',
                    one.trackingNumber,
                    when(one.addedAt),
                ]),
                called: one.code,
            })),
            say: [
                ...(live.length
                    ? []
                    : [looked ? `No code here has “${looked}” on it.` : 'No code yet.']),
                ...(more ? ['There are more codes than the ones listed here.'] : []),
            ],
            ...((more || looked) && {
                look: {
                    name,
                    label: numbers
                        ? 'Look for a code, or the number of a batch or unit'
                        : 'Look for a code',
                    value: looked,
                    beside: [...query].filter(([one]) => one !== name),
                },
            }),
        },
        ...(off.length
            ? [
                {
                    source: TAKEN_OFF_CODES_SOURCE,
                    columns: named(TAKEN_OFF_CODES_COLUMNS),
                    rows: off.map((one) => row(TAKEN_OFF_CODES_COLUMNS, one.codeId, [
                        one.code,
                        when(one.addedAt),
                        when(one.removedAt),
                    ])),
                    say: [],
                },
            ]
            : []),
    ];
}
registerEngineSourceReader({
    provider: 'northstar.codes',
    recordSources: [LIVE_CODES_SOURCE, TAKEN_OFF_CODES_SOURCE],
    record: async (at) => {
        const { view, company, record, query } = at;
        const { recordCodes } = composed(at);
        if (!recordCodes ||
            !pinnedRecordCodes(view.projections.surface.payload).some(({ entityId }) => entityId === record.entityId))
            return [];
        const found = await recordCodes.codesOf(view, company, { entityId: record.entityId, recordId: record.recordId }, { looked: query.get(partLook(LIVE_CODES_SOURCE))?.slice(0, 120) ?? '' });
        return found ? codeAnswers(found, query) : [];
    },
});
