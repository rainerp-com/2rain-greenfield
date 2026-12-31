/**
 * The reading half of `row-paper-source.ts`. Each set of papers rests on rights
 * of its own: a step of its own takes the different ones of the company, asks
 * each once, and hands the statement only the sets that passed. Nothing says
 * that there are others.
 */
import {
  ROW_PAPERS,
  ROW_PAPERS_PROVIDER,
  ROW_PAPER_STATES,
} from '../../canonical-model/src/row-paper-source.js';
import type { EngineOnly } from '../../canonical-model/src/engine-sources.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { registerEngineSourceReader } from './engine-source-reads.js';
import { sqlText } from './engine-typed-rows.js';
import { withTrustedRequestRead } from './request-context.js';
import {
  askedUnder,
  paperRight,
  paperSaid,
  type KeptRights,
} from './row-paper-rights.js';

/** The sets this person may open, for as long as the request's view lives; the
 * list compares the state of rights again in the snapshot it reads them in. */
const passed = new WeakMap<
  RequestRuntimeView,
  Map<string, readonly string[]>
>();

registerEngineSourceReader({
  provider: ROW_PAPERS_PROVIDER,
  prepare: async ({ view, company, pool, queryGateway, remaining }) => {
    const kept = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        paperSaid<KeptRights>(client, view, company, { what: 'rights' }),
    );
    const ask = queryGateway.askRests(view as never, company);
    const sets: string[] = [];
    for (const one of kept) {
      if (!one.may) continue;
      if (remaining() <= 1) return { kind: 'tooMany' };
      if ((await paperRight(queryGateway, view, company, one, ask)) === 'yes')
        sets.push(...one.sets);
    }
    const all = passed.get(view) ?? new Map<string, readonly string[]>();
    passed.set(view, all.set(company, sets));
    return null;
  },
  source: ({ view, companies, period }, sourceId, _partIds, only) => {
    const { company, zone, boundary } = companies[0]!;
    const sets = passed.get(view)?.get(company);
    if (!sets) throw new Error(`${sourceId} was read before its rights`);
    const records = recordsNamed(only);
    const asks = {
      what: 'rows',
      sets,
      ...(period && { since: period.from, zone, boundary }),
      ...(records && { records }),
    };
    return Promise.resolve({
      kind: 'statement',
      text: `SELECT p.row_id,p.of_record,p.title,p.report,p.first_day,p.last_day,p.within,p.version,
          CASE WHEN p.newest THEN ${sqlText(ROW_PAPER_STATES.newest)} ELSE ${sqlText(ROW_PAPER_STATES.replaced)} END AS state,
          p.figure,p.money,p.currency,p.quantity,p.unit,p.made_at,p.made_by,
          '/documents?mode=report-papers&company='||$1::text||'&paper='||p.paper_id::text AS open
        FROM north_star_internal.report_papers_list($1::uuid,$2::uuid,$3::bigint,$4::text,$5::jsonb) p`,
      values: [company, ...askedUnder(view), JSON.stringify(asks)],
      columns: {
        of_record: ROW_PAPERS.record,
        title: ROW_PAPERS.title,
        report: ROW_PAPERS.report,
        first_day: ROW_PAPERS.from,
        last_day: ROW_PAPERS.through,
        within: ROW_PAPERS.within,
        version: ROW_PAPERS.version,
        state: ROW_PAPERS.state,
        figure: ROW_PAPERS.figure,
        money: ROW_PAPERS.money,
        currency: ROW_PAPERS.currency,
        quantity: ROW_PAPERS.quantity,
        unit: ROW_PAPERS.unit,
        made_at: ROW_PAPERS.made,
        made_by: ROW_PAPERS.by,
        open: ROW_PAPERS.open,
      },
    });
  },
});

/** The records a read is narrowed to, each with its type. */
const recordsNamed = (
  only: EngineOnly | undefined,
): readonly string[] | null =>
  only?.by?.columnId === ROW_PAPERS.record ? only.by.values : null;
