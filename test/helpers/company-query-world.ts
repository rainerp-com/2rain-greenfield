/**
 * CODE-READ-1 on PostgreSQL: the two trades of `company-query-fixture.ts`, Ana
 * who sees everything and Ben, a technician. Both ask through the runtime's own
 * door, with the policy read live.
 */
import assert from 'node:assert/strict';

import type { CompanyAnswer } from '../../packages/canonical-model/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { tradesRelease } from './company-query-fixture.js';
import { roleReadsWorldOf } from './role-reads-world.js';
import type { Person } from './time-clock-world.js';

export type Done = Extract<CompanyAnswer, { outcome: 'done' }>;
export const NOT_SHOWN = {
  outcome: 'refused',
  reason: 'notShown',
  words: 'This rests on something that is not shown to you.',
};

export async function companyQueryWorld(
  name: string,
  ...changes: readonly unknown[]
) {
  const w = await roleReadsWorldOf(name, tradesRelease(...changes));
  /** Ben holds his role in company A from now on, and nothing in company B. */
  const benInOneCompany = () =>
    w.admin.query(
      `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
        WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
      [w.tenant, w.environment, w.ben.principal, COMPANY],
    );
  const queries = <T>(
    who: Person,
    work: (
      asked: Awaited<ReturnType<typeof w.world.runtime.companyQueries>>,
    ) => Promise<T>,
    options: Parameters<typeof w.world.runtime.companyQueries>[1] = {},
  ) =>
    w.run(who.actor, async (view) =>
      work(await w.world.runtime.companyQueries(view as never, options)),
    );
  const ask = (
    who: Person,
    id: string,
    company: string = COMPANY,
    answers = {},
  ): Promise<CompanyAnswer> =>
    queries(who, (asked) =>
      asked.ask({ plan: asked.of(id), company, answers }),
    );
  return { ...w, benInOneCompany, queries, ask };
}
export const rowsOf = (
  answer: CompanyAnswer,
  record: string,
  value: string,
) => {
  assert.equal(answer.outcome, 'done', JSON.stringify(answer));
  return (answer as Done).rows.map(({ titles, values }) => [
    titles[record],
    values[value],
  ]);
};
