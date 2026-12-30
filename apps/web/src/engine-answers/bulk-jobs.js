import { BULK_JOBS_COLUMNS } from '../../../../packages/canonical-model/src/bulk-jobs-source.js';
import { isCompanyEntity } from '../../../../packages/canonical-model/src/role-choices.js';
import { BULK_JOBS_SOURCE } from '../../../../packages/canonical-model/src/step-catalog.js';
import { companyJobWords } from '../../../../packages/postgres-provider/src/bulk-jobs-action.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, notTold, row } from './rows.js';
/** BULK-1: which changes to many records run in this company. Only an owner of
 * the business is told, and to anybody else it is not even said that there is
 * something. */
registerEngineSourceReader({
    provider: 'northstar.bulkjobs',
    recordSources: [BULK_JOBS_SOURCE],
    record: async (at) => {
        const { companyJobs } = composed(at);
        const { entityId, recordId } = at.record;
        if (!companyJobs || !isCompanyEntity(entityId))
            return [];
        const jobs = await companyJobs(at.view, recordId).catch((error) => error.code === '42501' ? 'theirs' : 'unread');
        if (jobs === 'theirs')
            return [];
        if (typeof jobs === 'string')
            return [notTold(BULK_JOBS_SOURCE, 'unread')];
        return [
            {
                source: BULK_JOBS_SOURCE,
                columns: named(BULK_JOBS_COLUMNS),
                rows: jobs.map((job) => {
                    const words = companyJobWords(at.view, job);
                    return {
                        ...row(BULK_JOBS_COLUMNS, job.jobId, words),
                        called: `${words[1]}, ${words[0]}`,
                    };
                }),
                say: jobs.length ? [] : ['No change to many records runs now.'],
            },
        ];
    },
});
