/**
 * BULK-1: an owner of the business stops a change to many records that somebody
 * began in the company, behind an entry of the catalogue. No operation carries
 * that right, so THIS HALF ASKS IT of the database, when the button is offered,
 * when it is read and at the yes; the function that stops asks it once more
 * (0410). It is told whose the change is, on what kind of record and how far,
 * and no value: those stay with the person who began it.
 *
 * The page is that of a company: its record is the company the job runs in.
 */
import { pinnedCatalog, } from '../../operations-agent/src/catalog.js';
import { typeLabel } from './pick-list-read.js';
const count = (n) => n.toLocaleString('en-US');
/** A job in the words of the company, the same in the list and in the review. */
export function companyJobWords(view, job) {
    const catalog = pinnedCatalog(view);
    const operation = catalog.operations.find(({ operationId }) => operationId === job.operationId);
    const who = job.ownerId === view.principalId
        ? 'You'
        : (job.name ?? 'Somebody without a name here');
    return [
        job.byAi ? `${who}, by the AI` : who,
        operation
            ? typeLabel(view, catalog.operationEntity(operation))
            : 'A kind of record that is not used any more',
        count(job.total),
        `${count(job.done + job.skipped + job.failed)} of ${count(job.total)}`,
        job.state === 'running'
            ? 'Runs'
            : job.why === 'left'
                ? 'Waits: whoever began it no longer works in this company'
                : 'Waits',
    ];
}
const NOT_HERE = { kind: 'refused', reason: 'notFound' };
const NOT_THEIRS = { kind: 'refused', reason: 'notAllowed' };
export function bulkJobEngines(jobsOf) {
    const may = async (view, thing) => thing.recordId !== null && (await jobsOf(view, thing.recordId).mayChange());
    return [
        {
            kind: 'stopBulkJob',
            may,
            read: async (view, thing) => {
                if (!(await may(view, thing)))
                    return NOT_THEIRS;
                const jobs = jobsOf(view, thing.recordId);
                const job = (await jobs.list()).find(({ jobId }) => jobId === thing.rowId);
                if (!job)
                    return NOT_HERE;
                const [who, records, many, far, state] = companyJobWords(view, job);
                return {
                    kind: 'review',
                    parts: [
                        {
                            kind: 'facts',
                            rows: [
                                { label: 'Who', value: who },
                                { label: 'Records', value: records },
                                { label: 'How many', value: many },
                                { label: 'How far', value: far },
                                { label: 'Now', value: state },
                            ],
                        },
                        {
                            kind: 'follows',
                            sentences: [
                                'It stops now. What was done stays done, and whoever began it can put it back.',
                                'They can also go on with the rest, after reading it again.',
                            ],
                        },
                    ],
                    agreed: { job: job.jobId, company: thing.recordId },
                    locks: null,
                    run: () => jobs.stop(job.jobId).then((stopped) => stopped
                        ? {
                            kind: 'done',
                            says: ['Stopped. Nothing more of it is done.'],
                        }
                        : NOT_HERE, 
                    // The right went away between the review and the yes.
                    (error) => {
                        if (error?.code === '42501')
                            return NOT_THEIRS;
                        throw error;
                    }),
                };
            },
        },
    ];
}
