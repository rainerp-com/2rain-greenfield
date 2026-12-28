/**
 * CODE-READ-1: the answer of a company's own query as rows of the shared
 * catalogue, the way every engine's rows are read (`engine-source-reads.ts`).
 *
 * A query runs BEFORE the block that shows it opens its snapshot (security read,
 * point 5): it answers in the step `prepare`, and the block joins its rows.
 */
import {
  COMPANY_CODE_WORDS,
  workedOutMark,
  type CompanyCodeRefusal,
} from '../../canonical-model/src/company-code.js';
import type { CompanyAnswer } from '../../canonical-model/src/company-code.js';
import type { CompanyQueryPlan } from '../../canonical-model/src/company-query.js';
import {
  companyQueryColumnId,
  companyQueryTitleId,
} from '../../canonical-model/src/company-query.js';
import { COMPANY_QUERY_SOURCE } from '../../canonical-model/src/company-code.js';
import {
  COMPANY_QUERY_PROVIDER,
  type CompanyQueries,
} from '../../canonical-model/src/company-query.js';
import type { CompanyAnswers } from './company-query-run.js';
import {
  registerEngineSourceReader,
  type EnginePrepareAsk,
  type EngineRelation,
  type EngineRow,
} from './engine-source-reads.js';

type Done = Extract<CompanyAnswer, { outcome: 'done' }>;

/** The rows of an answer, each value as its declared kind is written. */
export function companyQueryRelation(
  { block }: CompanyQueryPlan,
  answer: Done,
): Extract<EngineRelation, { kind: 'rows' }> {
  const id = block.logicBlockId;
  return {
    kind: 'rows',
    workedOut: workedOutMark(answer.about),
    rows: answer.rows.map(({ rowId, values, titles }) => {
      const row: Record<string, string | null> = {};
      for (const { key, value } of answer.columns) {
        const one = values[key] ?? null;
        const columnId = companyQueryColumnId(id, key);
        if (value.kind === 'record') {
          row[columnId] =
            one === null ? null : `${value.typeId} ${String(one)}`;
          row[companyQueryTitleId(id, key)] = titles[key] ?? null;
        } else row[columnId] = one === null ? null : String(one);
      }
      return { rowId, values: row satisfies EngineRow };
    }),
  };
}

/** Why a list over a query has no rows, in the platform's own words. */
export class CompanyQueryRefusal extends Error {
  override readonly name = 'CompanyQueryRefusal';
  constructor(readonly reason: CompanyCodeRefusal) {
    super(COMPANY_CODE_WORDS[reason]);
  }
}

/** One page's queries: the same question is read and run once in it. */
export interface CompanyQueryPage {
  readonly of: CompanyQueries['of'];
  ask(question: {
    readonly plan: CompanyQueryPlan | string | undefined;
    readonly company: string;
    readonly answers?: CompanyAnswers;
  }): Promise<CompanyAnswer>;
}
type PageOf = (view: EnginePrepareAsk['view']) => Promise<CompanyQueryPage>;

/** Who answers queries for the requests of one gateway: its own serving
 * composition, which knows the release a view is of. */
const pages = new WeakMap<object, PageOf>();
export const answerCompanyQueriesOf = (gateway: object, page: PageOf): void => {
  pages.set(gateway, page);
};

/** What the reader typed, as the kind of each question; anything else is left
 * to be refused by the run itself. */
function typedAnswers(
  { block }: CompanyQueryPlan,
  answers: Readonly<Record<string, string>> = {},
): CompanyAnswers {
  return Object.fromEntries(
    Object.entries(answers).map(([key, text]) => {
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
    }),
  );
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
    if (answer.outcome === 'done') return companyQueryRelation(plan, answer);
    if (answer.reason === 'tooManyRows') return { kind: 'tooMany' };
    throw new CompanyQueryRefusal(answer.reason);
  },
});
