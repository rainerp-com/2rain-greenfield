/**
 * MADE-COST-1: the business of finish-world.ts whose jobs gather hours and
 * other costs. The acts are pressed through the gateway a page uses. Clocked
 * time and rates are written as the clock and "Add a pay rate" leave them:
 * their own writers are tested in rate-asks.test.ts and time-rules.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConfig } from 'pg';

import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { COMPANY } from '../agent/agent-world.js';
import { engineGateway, placedButton } from './engine-press.js';
import { nameStockSetupForDemoManager } from './stock-setup-fixture.js';
import { finishWorld } from './finish-world.js';
import { LINES, madeCostDesign, WORK } from './made-cost-designs.js';
import {
  companyDay,
  entity,
  field,
  JOB,
  ns,
} from './part-for-record-designs.js';

export const WORK_OF = (name: string) =>
  `${ns}option.${JOB}_work_${name}` as const;
export { companyDay, LINES };

export async function madeCostWorld(
  slug: string,
  connection: PoolConfig,
  pool: Pool,
  authored = madeCostDesign(),
) {
  const w = await finishWorld(slug, connection, pool, authored);
  const [tenant, environment, company] = w.scope as [string, string, string];
  const accounts = new Map<string, string>();
  const account = async (code: string, role: string, label: string) => {
    const id = randomUUID();
    await pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$7)',
      [
        tenant,
        environment,
        company,
        id,
        code,
        `northstar.ledger:role.${role}`,
        label,
      ],
    );
    accounts.set(code, id);
  };
  // Bills that name no account keep going to the one they went to.
  await pool.query(
    `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
       SELECT tenant_id,environment_id,company_id,kind_role_id,account_id FROM platform.ledger_accounts
        WHERE tenant_id=$1 AND account_code='6000'`,
    [tenant],
  );
  await account('1410', 'other_current_asset', 'Being built');
  await account('6100', 'expense', 'Wages');
  await account('6190', 'expense', 'Overhead charged');
  await account('6195', 'other_expense', 'Setup charged');
  await nameStockSetupForDemoManager(
    pool,
    { tenantId: tenant, environmentId: environment },
    await w.runtime.entry.run(w.manager, (view) =>
      Promise.resolve(view.principalId),
    ),
  );
  const quietly = async (sql: string, values: readonly unknown[]) => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL session_replication_role='replica'");
      const { rows } = await db.query<Record<string, string>>(sql, [...values]);
      await db.query('COMMIT');
      return rows;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
  const block = `${ns}time.${JOB}`;
  const worker = randomUUID();
  /** So many minutes on a job, on a day, answered with the work it was. */
  const clocked = async (
    job: string,
    minutes: number,
    more: { work?: string; day?: string; company?: string } = {},
  ) => {
    const entry = randomUUID();
    const day = more.day ?? companyDay();
    await quietly(
      `WITH v AS (INSERT INTO platform.time_entry_revisions(tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
           started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,release_id,request_key,invocation_id)
         SELECT $1,$2,$3,1,$4,$5,$6,$7,gen_random_uuid(),$8,$9,at,at+make_interval(mins=>$10::int),$10::int*60,$11::date,gen_random_uuid(),1,'closed','clockOut','clock','clock',gen_random_uuid(),
             clock_timestamp(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid() FROM (SELECT ($11::date+time '15:00') AT TIME ZONE 'UTC' AS at) x RETURNING *)
       INSERT INTO platform.time_entry_heads(tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at,ended_at)
         SELECT tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at,ended_at FROM v`,
      [
        tenant,
        environment,
        entry,
        block,
        more.company ?? company,
        entity(JOB),
        job,
        entity('party'),
        worker,
        minutes,
        day,
      ],
    );
    if (more.work)
      await quietly(
        `INSERT INTO platform.time_entry_words(tenant_id,environment_id,entry_id,about,seq,value,said_by,said_at,request_key,invocation_id)
           VALUES($1,$2,$3,$4,1,$5,gen_random_uuid(),clock_timestamp(),gen_random_uuid(),gen_random_uuid())`,
        [tenant, environment, entry, WORK, WORK_OF(more.work)],
      );
    return entry;
  };
  /** The same entry put right to so many minutes. */
  const corrected = (entry: string, minutes: number) =>
    quietly(
      `WITH v AS (INSERT INTO platform.time_entry_revisions(tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
           started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,release_id,request_key,invocation_id)
         SELECT tenant_id,environment_id,entry_id,revision+1,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,started_at,started_at+make_interval(mins=>$2::int),
             $2::int*60,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,clock_timestamp(),release_id,gen_random_uuid(),gen_random_uuid()
           FROM platform.time_entry_revisions WHERE entry_id=$1 ORDER BY revision DESC LIMIT 1 RETURNING *)
       UPDATE platform.time_entry_heads h SET revision=v.revision,ended_at=v.ended_at FROM v WHERE h.entry_id=v.entry_id`,
      [entry, minutes],
    );
  const rate = (
    amount: string,
    more: {
      work?: string;
      person?: true;
      currency?: string;
      company?: string;
    } = {},
  ) =>
    quietly(
      `INSERT INTO platform.labour_rate_lines(tenant_id,environment_id,line_id,block_id,entity_id,company_id,worker_entity_id,worker_record_id,effective_from,rate,currency,recorded_at,recorded_by,
           release_id,request_key,invocation_id,matches,names_person)
         VALUES($1,$2,gen_random_uuid(),$3,$4,$5,$6,$7,'2020-01-01',$8,$9,clock_timestamp(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),$10,$11)`,
      [
        tenant,
        environment,
        block,
        entity(JOB),
        more.company ?? company,
        entity('party'),
        more.person ? worker : null,
        amount,
        more.currency ?? 'CAD',
        JSON.stringify(more.work ? { [WORK]: WORK_OF(more.work) } : {}),
        more.person === true,
      ],
    );

  const gateway = engineGateway(w.runtime as never);
  const pressOf = (action: StepEngineKind, job: string) => ({
    surfaceId: `${ns}surface.${JOB}_detail`,
    actionId: placedButton(action, JOB, 'detail'),
    company: COMPANY as string,
    recordId: job,
    rowId: null,
  });
  /** What a person reads of an act; the yes is `done`. */
  const read = async (
    action: StepEngineKind,
    job: string,
    values: Readonly<Record<string, string>> | null,
  ) => {
    const press = pressOf(action, job);
    const seen = await w.runtime.entry.run(w.manager, (view) =>
      gateway.read(view as never, press, values),
    );
    return {
      seen,
      text: JSON.stringify(seen),
      done: () => {
        assert.ok(seen?.kind === 'review', JSON.stringify(seen).slice(0, 900));
        return w.runtime.entry.run(w.manager, (view) =>
          gateway.agree(view as never, press, values ?? {}, seen as never),
        );
      },
    };
  };
  const agreed = async (...given: Parameters<typeof read>) => {
    const answer = await (await read(...given)).done();
    assert.equal(answer?.kind, 'done', JSON.stringify(answer).slice(0, 900));
  };
  /** What the company uses, from a day on; `waits`: on Being built. */
  const choose = (
    job: string,
    lines: readonly {
      line: string;
      account?: string;
      value?: string;
      currency?: string;
      waits?: boolean;
    }[],
    from = companyDay(-300),
  ) =>
    agreed('chooseCosts', job, {
      from,
      ...Object.fromEntries(
        lines.flatMap((one, at) =>
          Object.entries({
            line: one.line,
            account: one.account && accounts.get(one.account)!,
            value: one.value,
            currency: one.currency,
            waits: one.waits ? accounts.get('1410')! : undefined,
          }).flatMap(([key, value]) =>
            value ? [[`lines.${String(at)}.${key}`, value]] : [],
          ),
        ),
      ),
    });
  /** Only the accounts these tests are about. */
  const books = async (...codes: readonly string[]) => {
    const all = await w.ledger();
    return codes.map((code) => all[code] ?? '0.00');
  };
  const labour = (job: string) =>
    w.scoped(
      async (db, release) =>
        (
          await db.query<{ told: { totals: unknown; booked?: unknown } }>(
            'SELECT north_star_internal.labour_cost_for_record($1,$2,$3,$4) AS told',
            [release, entity(JOB), job, company],
          )
        ).rows[0]!.told,
    );
  /** The job says another number of pieces to make. */
  const planned = async (job: string, count: string) => {
    const t = w.table(entity(JOB));
    const changed = await pool.query(
      `UPDATE ${t.name} SET ${t.column(field(`${JOB}_how_many`))}=$2 WHERE record_id=$1`,
      [job, count],
    );
    assert.equal(changed.rowCount, 1);
  };
  const nothingApart = async () =>
    assert.deepEqual(await w.reconciled(), [{ difference: '0', first: null }]);
  return {
    ...w,
    /** What the company's stock books are switched on for. */
    stockBooks: w.books,
    account,
    accounts,
    clocked,
    corrected,
    rate,
    read,
    agreed,
    choose,
    books,
    labour,
    nothingApart,
    planned,
    put: (job: string, day = companyDay()) => agreed('costsWait', job, { day }),
    back: (job: string, much = '', day = companyDay()) =>
      agreed('costsBack', job, { day, ...(much && { much }) }),
    /** Finishes so many: reads the sentence and says yes. */
    finish: async (
      job: string,
      item: string,
      quantity: string,
      more: Parameters<typeof w.finished>[3] = {},
    ) => {
      const id = await w.finished(job, item, quantity, more);
      const { summary } = await w.review(
        'northstar.app:operation.custom_finished_goods_action_receive_stock',
        id,
      );
      await w.putIn(id);
      return { id, summary };
    },
  };
}
export type MadeCostWorld = Awaited<ReturnType<typeof madeCostWorld>>;
