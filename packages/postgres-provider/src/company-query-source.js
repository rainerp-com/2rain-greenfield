/**
 * CODE-READ-1: the answer of a company's own query as rows of the shared
 * catalogue, the way every engine's rows are read (`engine-source-reads.ts`).
 *
 * A query runs BEFORE the block that shows it opens its snapshot (security read,
 * point 5): it answers in the step `prepare`, and the block joins its rows.
 */
import { COMPANY_CODE_WORDS, workedOutMark, } from '../../canonical-model/src/company-code.js';
import { companyQueryColumnId, companyQueryTitleId, } from '../../canonical-model/src/company-query.js';
import { COMPANY_QUERY_SOURCE } from '../../canonical-model/src/company-code.js';
import { COMPANY_QUERY_PROVIDER, } from '../../canonical-model/src/company-query.js';
import { registerEngineSourceReader, } from './engine-source-reads.js';
/** The rows of an answer, each value as its declared kind is written. */
export function companyQueryRelation({ block }, answer) {
    const id = block.logicBlockId;
    return {
        kind: 'rows',
        workedOut: workedOutMark(answer.about),
        rows: answer.rows.map(({ rowId, values, titles }) => {
            const row = {};
            for (const { key, value } of answer.columns) {
                const one = values[key] ?? null;
                const columnId = companyQueryColumnId(id, key);
                if (value.kind === 'record') {
                    row[columnId] =
                        one === null ? null : `${value.typeId} ${String(one)}`;
                    row[companyQueryTitleId(id, key)] = titles[key] ?? null;
                }
                else
                    row[columnId] = one === null ? null : String(one);
            }
            return { rowId, values: row };
        }),
    };
}
/** Why a list over a query has no rows, in the platform's own words. */
export class CompanyQueryRefusal extends Error {
    reason;
    name = 'CompanyQueryRefusal';
    constructor(reason) {
        super(COMPANY_CODE_WORDS[reason]);
        this.reason = reason;
    }
}
/** Who answers queries for the requests of one gateway: its own serving
 * composition, which knows the release a view is of. */
const pages = new WeakMap();
export const answerCompanyQueriesOf = (gateway, page) => {
    pages.set(gateway, page);
};
/** What the reader typed, as the kind of each question; anything else is left
 * to be refused by the run itself. */
function typedAnswers({ block }, answers = {}) {
    return Object.fromEntries(Object.entries(answers).map(([key, text]) => {
        const type = block.inputs.find((input) => input.key === key)?.type;
        return [
            key,
            text === ''
                ? null
                : type === 'integer' && /^-?\d{1,15}$/u.test(text)
                    ? Number(text)
                    : type === 'boolean' && /^(?:true|false)$/u.test(text)
                        ? text === 'true'
                        : text,
        ];
    }));
}
registerEngineSourceReader({
    provider: COMPANY_QUERY_PROVIDER,
    async prepare({ view, company, queryGateway, sourceId, answers }) {
        const page = await pages.get(queryGateway)?.(view);
        const plan = page?.of(sourceId.slice(COMPANY_QUERY_SOURCE.length));
        if (!page || !plan || typeof plan === 'string')
            throw new CompanyQueryRefusal('idle');
        const answer = await page.ask({
            plan,
            company,
            answers: typedAnswers(plan, answers),
        });
        if (answer.outcome === 'done')
            return companyQueryRelation(plan, answer);
        if (answer.reason === 'tooManyRows')
            return { kind: 'tooMany' };
        throw new CompanyQueryRefusal(answer.reason);
    },
});
