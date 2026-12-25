import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  CREDITED,
  CREDITED_LINE,
  type MarksWorld,
  type Papers,
  withResultMarks,
} from '../helpers/result-marks-world.js';

/** One function as an earlier migration left it. */
function before(file: string, name: string, ending: string) {
  const sql = readFileSync(`db/migrations/${file}.sql`, 'utf8');
  const at = new RegExp(
    `CREATE (?:OR REPLACE )?FUNCTION ${name.replaceAll('.', '\\.')}\\(`,
    'u',
  ).exec(sql);
  assert.ok(at, `${name} is not in ${file}`);
  const end = sql.indexOf(ending, at.index);
  assert.ok(end > at.index);
  return sql
    .slice(at.index, end + ending.length)
    .replace(/^CREATE FUNCTION/u, 'CREATE OR REPLACE FUNCTION');
}
const inner = 'north_star_internal.';
/** Every function migration 0325 states again, each from the text it replaced,
 * and the schedule's column under the name and with the shape that text reads. */
const EARLIER = [
  `ALTER TABLE platform.ledger_recognition_schedule DROP CONSTRAINT ledger_recognition_schedule_marks_check`,
  `ALTER TABLE platform.ledger_recognition_schedule ALTER COLUMN marks TYPE jsonb USING marks->0`,
  `ALTER TABLE platform.ledger_recognition_schedule RENAME COLUMN marks TO cost_object`,
  ...['open_item_post_saved_facts', 'open_item_post_counter_plan'].map((name) =>
    before('0188_open_item_line_cost_object', inner + name, 'END $$;'),
  ),
  before('0317_supplier_tax', inner + 'ledger_manual_plan', 'RETURN; END $$;'),
  ...[
    'ledger_recognition_lines',
    'ledger_recognition_hold_records',
    'ledger_recognition_credit_record',
    'open_item_post_scheduled_plan',
    'ledger_recognition_plan',
  ].map((name) => before('0319_job_mark', inner + name, 'END $$;')),
  before('0319_job_mark', inner + 'ledger_mark_copied', 'ELSE false END $$;'),
  before(
    '0319_job_mark',
    inner + 'ledger_write_entry',
    'RETURN entry; END $$;',
  ),
];

/** The same question under the functions of today and, in the same database,
 * under those of before; nothing of either stays. */
async function same(
  w: MarksWorld,
  what: string,
  ask: (client: PoolClient) => Promise<unknown>,
) {
  const answer = async (statements: readonly string[]) => {
    const client = await w.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [...w.scope, w.principal],
      );
      for (const statement of statements) await client.query(statement);
      return await ask(client);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  const now = await answer([]);
  assert.match(JSON.stringify(now), /[0-9a-f]{64}/u, `${what}: no digest`);
  assert.deepEqual(now, await answer(EARLIER), `${what} has other bytes`);
}

const released = async (client: PoolClient) =>
  (
    await client.query<{ id: string }>(
      "SELECT release_id AS id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(current_setting('north_star.tenant_id')::uuid,current_setting('north_star.environment_id')::uuid)",
    )
  ).rows[0]!.id;

// SHOP-RESULT-1A: a company that names no kind reads and books the bytes it did.
// Each plan and the writer are asked twice, with today's text and the earlier one.
for (const papers of ['bill', 'lines'] as const satisfies readonly Papers[])
  test(
    `without a kind every plan and entry has the same bytes: ${papers}`,
    { timeout: 1_200_000 },
    async (t) => {
      await withResultMarks(
        `result-marks-same-${papers}`,
        papers,
        async (w) => {
          const owner = await w.company();
          const DAY = '2025-01-01';
          const plan =
            (operation: string, record: string) => async (client: PoolClient) =>
              (
                await client.query<{ plan: unknown }>(
                  'SELECT platform.open_item_post_preview($1,$2,$3,$4) AS plan',
                  [
                    await released(client),
                    `northstar.app:operation.custom_${operation}_action_issue`,
                    record,
                    owner,
                  ],
                )
              ).rows[0]!.plan;
          if (papers === 'lines') {
            const sold = await w.document('fee_note', owner, DAY, [
              { amount: '1000' },
            ]);
            await t.test('an invoice', () =>
              same(w, 'an invoice', plan('fee_note', sold.recordId)),
            );
            await sold.issue('1000');
            const back = await w.document(
              'credit_note',
              owner,
              DAY,
              [
                {
                  amount: '200',
                  links: { [CREDITED_LINE]: sold.lineIds[0]! },
                },
              ],
              undefined,
              undefined,
              { [CREDITED]: sold.recordId },
            );
            await t.test('a credit note of its line', () =>
              same(w, 'a credit note', plan('credit_note', back.recordId)),
            );
            return;
          }
          const J = await w.job(owner, 'Repair 17');
          const K = await w.job(owner, 'Repair 18');
          const bill = await w.document('fee_note', owner, DAY, [
            { amount: '70', job: J },
            { amount: '20', job: K },
            { amount: '30' },
            { amount: '1200', from: DAY, months: 12, job: K },
            { amount: '600', from: DAY, months: 12, job: J },
            { amount: '60', from: DAY, months: 12 },
          ]);
          await t.test('a bill with jobs and months', () =>
            same(w, 'a bill', plan('fee_note', bill.recordId)),
          );
          await bill.issue('1980');
          await t.test('the run of a month', () =>
            same(
              w,
              'a month',
              async (client) =>
                (
                  await client.query(
                    `SELECT ${inner}ledger_recognition_plan($1,'CAD','2025-01-31') AS plan`,
                    [owner],
                  )
                ).rows,
            ),
          );
          await w.pool.query(
            "INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),'1000','northstar.ledger:role.cash',true,'1000')",
            [...w.scope, owner],
          );
          const draft = await w.journal(owner, [
            [
              '6000',
              'debit',
              '40',
              { 'northstar.app:relation.custom_journal_unit': J },
            ],
            ['6000', 'debit', '10'],
            ['1000', 'credit', '50'],
          ]);
          await t.test('a journal by hand', () =>
            same(
              w,
              'a journal',
              async (client) =>
                (
                  await client.query(
                    'SELECT platform.ledger_manual_review($1,$2,$3,$4) AS plan',
                    [
                      await released(client),
                      'northstar.app:operation.bookkeeping_draft_post',
                      owner,
                      draft.recordId,
                    ],
                  )
                ).rows,
            ),
          );
          await t.test('the writer itself', () =>
            same(w, 'an entry', async (client) => {
              const { rows } = await client.query<{ id: string }>(
                `SELECT ${inner}ledger_write_entry($1,$2,'manual','{"civil":"2025-02-01"}','CAD',(
                   SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'side',v.side,'amount',v.amount)
                     || CASE WHEN v.job IS NULL THEN '{}' ELSE jsonb_build_object('costObject',jsonb_build_object(
                       'dimensionId','costObject','entityId','northstar.app:entity.custom_unit','recordId',v.job)) END ORDER BY v.n)
                   FROM (VALUES (1,'6000','D','4000',$3::text),(2,'6000','D','1000',NULL),(3,'1000','C','5000',NULL)) v(n,code,side,amount,job)
                   JOIN platform.ledger_accounts a ON a.company_id=$2 AND a.account_code=v.code),
                   '{"sourceTypeId":"northstar.app:entity.bookkeeping_draft","ruleId":"test"}',NULL) AS id`,
                [await released(client), owner, J],
              );
              return (
                await client.query(
                  `SELECT x.inputs_digest,x.entry_number,l.line_number,l.side,l.amount,l.role_id,s.members
                     FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
                     LEFT JOIN platform.ledger_dimension_sets s ON s.set_id=l.dimension_set_id
                    WHERE x.entry_id=$1 ORDER BY l.line_number`,
                  [rows[0]!.id],
                )
              ).rows;
            }),
          );
        },
        true,
      );
    },
  );
