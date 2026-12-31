/**
 * YEAR-SLIPS-1: who may be told of papers that a report made. Everything their
 * figures and words rest on was kept with each set, and all of it is asked
 * again, whole or nothing: the database asks its half inside its functions, and
 * this asks the rest, before a word is told.
 */
import type { PoolClient } from 'pg';

import type { EngineRests } from '../../canonical-model/src/engine-sources.js';
import { reportQueryId } from '../../canonical-model/src/declared-report.js';
import type { AllowedRests } from '../../runtime/src/engine-rests.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';

export type PaperGateway = Pick<
  SemanticQueryGateway,
  'askRests' | 'restsStand' | 'mayOpenReport'
>;

/** A yes for a paper: nothing of it is kept, no name, and no record of others. */
export const wholeAnswer = (may: AllowedRests | null): boolean =>
  may !== null &&
  may.hidden.size === 0 &&
  [...may.own.values()].every((plans) => plans.length === 0);

/** Rights kept with some sets of one report. */
export interface KeptRights {
  readonly report: string;
  readonly rests: EngineRests;
  /** Whether the person holds the read right of every list, as the database
   * says; without it no set is named. */
  readonly may: boolean;
  readonly sets: readonly string[];
}
export type PaperAnswer = 'yes' | 'no' | 'gone';

/** What is gone from the design is looked for first: to ask a right to it would
 * be answered with a yes. */
export async function paperRight(
  gateway: PaperGateway,
  view: RequestRuntimeView,
  company: string,
  { report, rests, may }: Pick<KeptRights, 'report' | 'rests' | 'may'>,
  ask = gateway.askRests(view as never, company),
): Promise<PaperAnswer> {
  if (!(await gateway.restsStand(view as never, rests))) return 'gone';
  if (!may) return 'no';
  // The report's own right, while there is such a report.
  if (
    (await gateway.mayOpenReport(
      view as never,
      reportQueryId(report),
      company,
    )) === false
  )
    return 'no';
  return wholeAnswer(await ask(rests)) ? 'yes' : 'no';
}

/** The release and the state of rights a view asks under, as the functions of
 * the database compare them. */
export function askedUnder({
  release,
  pointer,
  entryPolicyVersion,
}: RequestRuntimeView): readonly [string, number, string] {
  const epoch = /^northstar\.current-policy\/(\d+)$/u.exec(
    entryPolicyVersion,
  )?.[1];
  if (epoch === undefined) throw new Error('The state of rights has no number');
  return [release.releaseId, pointer.fence as number, epoch];
}

/** What the reading half says that is no row of a list. */
export async function paperSaid<T>(
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  asks: Readonly<Record<string, unknown>>,
): Promise<readonly T[]> {
  const { rows } = await client.query<{ said: T }>(
    'SELECT said FROM north_star_internal.report_papers_list($1,$2,$3,$4,$5::jsonb)',
    [company, ...askedUnder(view), JSON.stringify(asks)],
  );
  return rows.map(({ said }) => said);
}
