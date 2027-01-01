// postgres-suite: postgres-490 (estimate 270 s)
/**
 * MONEY-ASKS-1 on PostgreSQL, in a company that says a deposit is a part of the
 * price: money is held for a record only up to what its work is worth (PROOF-2,
 * MAKE 32), with what is held or used already.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';

import {
  heldWorth,
  heldWorthPlan,
  type HeldWorthAsk,
  type HeldWorthPlan,
} from '../../packages/postgres-provider/src/held-worth.js';
import { COMPANY } from '../agent/agent-world.js';
import { billAgain, letGo } from '../helpers/let-go.js';
import {
  BILL,
  EXTRA,
  HELD,
  JOB,
  PAYMENT,
  PRICE_STEPS,
} from '../helpers/money-asks-design.js';
import {
  formsOf,
  MANAGER,
  said,
  withMoneyWorld,
  type MoneyWorld,
} from '../helpers/money-asks-world.js';
import { N, entity } from '../helpers/proof-names.js';

test('a deposit and what the work is worth', { timeout: 900_000 }, (t) =>
  withMoneyWorld(
    'money-asks-deposit',
    async (w) => {
      await t.test(
        'a deposit above what the job is worth is refused, with what is still possible',
        async () => {
          const job = await w.priced(JOB, 'Gate', [
            ['North', '8000.00'],
            ['South', '2000.00'],
          ]);
          const money = await w.receive('20000.02');
          assert.equal(
            await said(w.hold(money, job.id, '10000.01')),
            'What that record bills comes to CAD 10,000.00. So at most CAD 10,000.00 can be held for it, not CAD 10,000.01. If a line is still missing on that record, add it first. Nothing was held.',
            'a deposit above the worth was held',
          );
          const first = await w.hold(money, job.id, '1800');
          assert.match(
            first.summary,
            /What that record bills comes to CAD 10,000\.00\. After this at most CAD 8,200\.00 more can be held for it\./u,
          );
          assert.equal(
            await said(w.hold(money, job.id, '8200.01')),
            'What that record bills comes to CAD 10,000.00, and CAD 1,800.00 is held for it already. So at most CAD 8,200.00 more can be held for it, not CAD 8,200.01. If a line is still missing on that record, add it first. Nothing was held.',
            'the first deposit was forgotten',
          );
          assert.equal(await w.booked('other_current_liability'), -1800);
          await checkWorth(w, job.id, async ({ client, read, elsewhere }) => {
            // The same job and its priced line, and the same hold, also
            // exist elsewhere. There is no copy of the draft there.
            for (const [type, id] of [
              [JOB, job.id],
              [`${JOB}_lines`, job.lines[0]!],
              [HELD, first.id],
            ] as const) {
              const table = `north_star_module.${await tableOf(w, type)}`;
              const { rows } = await client.query<{ cols: string }>(
                `SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) AS cols FROM pg_attribute
                 WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
                [table],
              );
              const cols = rows[0]!.cols;
              const twin = await client.query(
                `INSERT INTO ${table} (${cols}) SELECT ${cols} FROM (
                    SELECT (jsonb_populate_record(h,jsonb_build_object('legal_entity_id',$1::uuid))).*
                    FROM ${table} h WHERE h.legal_entity_id=$2 AND h.record_id=$3) r`,
                [elsewhere, COMPANY, id],
              );
              assert.equal(twin.rowCount, 1);
            }
            assert.equal(
              await read({ company: elsewhere }),
              null,
              'a draft in another company was found',
            );
            const here = await read();
            assert.match(
              here!,
              /^What that record bills comes to CAD 10,000\.00,/u,
              'another company supplied the price',
            );
            assert.match(
              here!,
              /CAD 1,800\.00 is held for it already\. After this at most CAD 8,199\.00/u,
              'another company supplied the deposit',
            );
          });
          await w.hold(money, job.id, '8200');
          assert.match(
            await said(w.hold(money, job.id, '0.01')),
            /So nothing more can be held for it\./u,
          );
          assert.equal(await w.booked('other_current_liability'), -10000);
          // Undo: the first one is given back and voided, and so much is free.
          const { rows } = await w.pool.query<{ id: string }>(
            `SELECT a.record_id::text AS id FROM north_star_module.${await tableOf(w, 'custom_deposits_held_uses')} a
            WHERE a.archived_at IS NULL AND to_jsonb(a)::text LIKE '%' || $1 || '%'`,
            [first.id],
          );
          await w.press('custom_deposits_held_uses_archive', {
            recordId: money,
            expectedRevision: (await w.read(PAYMENT, money)).revision,
            arguments: { applicationIds: [rows[0]!.id] },
          });
          await w.press(
            `${HELD}_action_void`,
            await w.onRecord(HELD, first.id, { reason: 'Paid back' }),
          );
          assert.match(
            await said(w.hold(money, job.id, '1800.01')),
            /at most CAD 1,800\.00 more can be held/u,
          );
          await w.hold(money, job.id, '1800');
        },
      );

      await t.test(
        'a deposit that was used on a bill of the job still counts',
        async () => {
          const job = await w.priced(JOB, 'Used', [
            ['North', '8000'],
            ['South', '2000'],
          ]);
          const money = await w.receive('1800');
          await w.hold(money, job.id, '1800');
          const bill = await w.billAndIssue(JOB, job.id);
          await w.useHeld(money, bill, '1800');
          const more = await w.receive('9000');
          assert.equal(
            await said(w.hold(more, job.id, '8200.01')),
            'What that record bills comes to CAD 10,000.00, and CAD 1,800.00 that was held for it is used on its bills. So at most CAD 8,200.00 more can be held for it, not CAD 8,200.01. If a line is still missing on that record, add it first. Nothing was held.',
            'money used on a bill was forgotten',
          );
          await checkWorth(
            w,
            job.id,
            async ({ client, read, elsewhere, plan, storage }) => {
              const used =
                /CAD 1,800\.00 that was held for it is used on its bills/u;
              assert.match((await read())!, used);
              const use = plan.uses.find(
                (one) =>
                  one.billEntityId === entity(BILL) &&
                  one.paymentEntityId === entity(PAYMENT),
              )!;
              const table = storage.entities.find(
                (x) => x.entityId === use.funding.entityId,
              )!;
              const link = storage.relations.find(
                (x) => x.relationId === use.funding.sourceRelationId,
              )!.relationColumn.physicalName;
              const moved = await client.query(
                `UPDATE north_star_module."${table.physicalTableName}" SET legal_entity_id=$1
                WHERE legal_entity_id=$2 AND "${link}"=$3 AND archived_at IS NULL`,
                [elsewhere, COMPANY, money],
              );
              assert.equal(moved.rowCount, 1);
              assert.match(
                (await read())!,
                /After this at most CAD 9,999\.00/u,
                'a payment in another company was counted',
              );
            },
          );
          await w.hold(more, job.id, '8200');
          // The same payment used on another job's bill takes nothing off here.
          const other = await w.priced(JOB, 'Elsewhere', [['Work', '500']]);
          const third = await w.receive('500');
          await w.hold(third, other.id, '500');
          assert.match(
            await said(w.hold(more, other.id, '1')),
            /comes to CAD 500\.00, and CAD 500\.00 is held for it already\. So nothing more/u,
          );
        },
      );

      await t.test(
        'work that a void left as not to be billed is worth nothing for a deposit',
        async () => {
          const job = await w.priced(JOB, 'Waived', [['Repair', '182.00']]);
          const bill = await w.billAndIssue(JOB, job.id);
          await letGo(w.world, BILL, bill);
          await w.create(
            `${JOB}_lines`,
            { line_number: '2', work: 'Call-out', agreed: '40' },
            { parent: job.id },
          );
          const money = await w.receive('200');
          assert.match(
            await said(w.hold(money, job.id, '41')),
            /comes to CAD 40\.00, without CAD 182\.00 that is marked as not to be billed\. So at most CAD 40\.00 can be held/u,
            'waived work was worth a deposit',
          );
          await billAgain(w.world, BILL, bill);
          await w.hold(money, job.id, '200');
        },
      );

      await t.test(
        'a waived extra keeps its own price when two kinds of line have the same ID',
        async () => {
          const job = await w.priced(JOB, 'Round gate', [['Work', '800']]);
          const extra = await w.priced(
            EXTRA,
            'Round latch',
            [['Work', '200']],
            { job: job.id },
          );
          const bill = await w.billAndIssue(EXTRA, extra.id);
          await letGo(w.world, BILL, bill);
          await checkWorth(w, job.id, async ({ client, read, elsewhere }) => {
            const moved = await client.query(
              `UPDATE north_star_module.${await tableOf(w, `${JOB}_lines`)} SET record_id=$1
                 WHERE legal_entity_id=$2 AND record_id=$3`,
              [extra.lines[0], COMPANY, job.lines[0]],
            );
            assert.equal(moved.rowCount, 1);
            assert.match(
              (await read())!,
              /CAD 800\.00, without CAD 200\.00/u,
              'a different type supplied the amount waived',
            );
            const other = await client.query(
              'UPDATE platform.open_item_voids SET company_id=$1 WHERE record_id=$2 AND company_id=$3',
              [elsewhere, bill, COMPANY],
            );
            assert.equal(other.rowCount, 1);
            assert.match(
              (await read())!,
              /CAD 1,000\.00\. After this/u,
              'a waiver in another company reduced the price',
            );
            const unrelated = await client.query(
              'UPDATE platform.open_item_voids SET company_id=$1, entity_id=$2 WHERE record_id=$3 AND company_id=$4',
              [COMPANY, entity(PAYMENT), bill, elsewhere],
            );
            assert.equal(unrelated.rowCount, 1);
            assert.match(
              (await read())!,
              /CAD 1,000\.00\. After this/u,
              'a waiver on another type reduced the price',
            );
          });
        },
      );

      await t.test(
        'an extra linked to the job adds to what it is worth; one put away does not',
        async () => {
          const job = await w.priced(JOB, 'Fence', [['Fence', '1000']]);
          const extra = await w.priced(EXTRA, 'Lock', [['Lock', '200']], {
            job: job.id,
          });
          const money = await w.receive('5000');
          assert.match(
            await said(w.hold(money, job.id, '1200.01')),
            /comes to CAD 1,200\.00\./u,
          );
          await w.press(`${EXTRA}_lines_archive`, {
            ...(await w.onRecord(`${EXTRA}_lines`, extra.lines[0]!)),
          });
          assert.match(
            await said(w.hold(money, job.id, '1000.01')),
            /comes to CAD 1,000\.00\./u,
          );
          await w.hold(money, job.id, '1000');
        },
      );

      await t.test(
        'a record without an amount stays as it was, and the review says so',
        async () => {
          const money = await w.receive('9000');
          const job = await w.priced(JOB, 'Open', [['Later', null]]);
          assert.match(
            (await w.hold(money, job.id, '100')).summary,
            /not compared with what that record is worth: an amount on it is not filled in\./u,
          );
          const empty = await w.priced(JOB, 'Empty', []);
          assert.match(
            (await w.hold(money, empty.id, '100')).summary,
            /it has no amount that is billed as agreed\./u,
          );
          const dollars = await w.priced(
            JOB,
            'Dollars',
            [['Work', '10']],
            {},
            'USD',
          );
          assert.match(
            (await w.hold(money, dollars.id, '100')).summary,
            /its amounts are in another currency\./u,
          );
        },
      );

      await t.test(
        'two people hold for one job at once, for two customers: together never above it',
        async () => {
          const job = await w.priced(JOB, 'Shed', [['Shed', '1000']]);
          const op = `${HELD}_action_issue`;
          const ready = [];
          for (const [amount, customer] of [
            ['700', w.customer],
            ['600', await w.create('party', { number: 'C-2', name: 'B' })],
          ] as const) {
            const money = await w.receive(amount, customer);
            const id = await w.draftHold(HELD, job.id, amount, customer);
            ready.push(
              await w.review(op, id, {
                source: money,
                applicationId: randomUUID(),
              }),
            );
          }
          // Somebody else is in the middle of holding for this very job.
          const first = await w.pool.connect();
          const answers: string[] = [];
          let both: Promise<number>[] = [];
          try {
            await first.query('BEGIN');
            await first.query(
              `SELECT pg_advisory_xact_lock(hashtextextended(
               'northstar.openitem:heldFor:' || p.tenant_id || ':' || p.environment_id || ':' || $1::text, 0))
               FROM platform.active_release_pointers p`,
              [job.id],
            );
            both = ready.map((one) =>
              said(w.confirm(op, one)).then((answer) => answers.push(answer)),
            );
            const waiting = async () =>
              (
                await w.pool.query(
                  `SELECT FROM pg_locks WHERE locktype='advisory' AND NOT granted`,
                )
              ).rowCount!;
            for (let k = 0; k < 200 && !answers.length; k += 1) {
              if ((await waiting()) === 2) break;
              await new Promise((done) => setTimeout(done, 50));
            }
            assert.deepEqual(answers, [], 'a hold did not wait for the other');
          } finally {
            await first.query('COMMIT');
            await Promise.all(both);
            first.release();
          }
          assert.equal(
            answers.filter((one) => one === 'done').length,
            1,
            'both holds went through',
          );
          assert.match(
            answers.find((one) => one !== 'done')!,
            /So at most CAD (?:300|400)\.00 more can be held for it/u,
          );
        },
      );

      await t.test(
        'whoever may not read the prices is refused without a figure',
        async () => {
          const job = await w.priced(JOB, 'Secret', [['Work', '1234.56']]);
          const money = await w.receive('9999');
          await w.without(`${N}permission.${EXTRA}_read`, async () => {
            const refused = await said(w.hold(money, job.id, '1234.57'));
            assert.match(
              refused,
              /You may not read all of those amounts; ask someone who may\. Nothing was held\./u,
            );
            assert.doesNotMatch(refused, /1,234/u, 'a hidden price was told');
            assert.doesNotMatch(
              (await w.hold(money, job.id, '1')).summary,
              /1,234/u,
              'a hidden price was told',
            );
          });
        },
      );

      await t.test(
        'the page of a hold says the same words, and the draft stays a draft',
        async () => {
          const job = await w.priced(JOB, 'Page', [['Work', '50']]);
          const money = await w.receive('60');
          const id = await w.draftHold(HELD, job.id, '60');
          const page = await w.visit(w.urlOf(HELD, id));
          const form = formsOf(page.html).find((one) =>
            one.operationId?.endsWith(`${HELD}_action_issue`),
          );
          assert.ok(form);
          const refused = await w.visit(w.urlOf(HELD, id), {
            ...form,
            targetIssueSource: money,
          });
          assert.equal(
            refused.status,
            422,
            'a hold above the worth was offered',
          );
          assert.match(
            refused.text,
            /at most CAD 50\.00 can be held for it, not CAD 60\.00\. If a line is still missing on that record, add it first\. Nothing was held\./u,
          );
          assert.match(await w.page(HELD, id), /Draft/u);
        },
      );
    },
    PRICE_STEPS,
  ),
);

/** Make ID collisions only in this transaction. The invoice, funding and
 * original hold went through the ordinary operations of this company. */
async function checkWorth(
  w: MoneyWorld,
  record: string,
  check: (scope: {
    client: PoolClient;
    read: (different?: Partial<HeldWorthAsk>) => Promise<string | null>;
    storage: StorageTargetPayloadV1;
    plan: HeldWorthPlan;
    elsewhere: string;
  }) => Promise<void>,
) {
  const holdId = await w.draftHold(HELD, record, '1');
  await w.runtime.entry.run(MANAGER, async (view) => {
    const client = await w.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role='replica'");
      const scope = [view.tenantId, view.environmentId];
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        scope,
      );
      const { rows } = await client.query<{ storage: StorageTargetPayloadV1 }>(
        "SELECT north_star_internal.booking_projection($1,$2,$3,'storageTargetPayload') AS storage",
        [...scope, view.release.releaseId],
      );
      const storage = rows[0]!.storage;
      const plan = heldWorthPlan(view, storage, entity(HELD))!;
      const read = async (different?: Partial<HeldWorthAsk>) => {
        const answer = await heldWorth(client, storage, plan, {
          tenantId: view.tenantId,
          environmentId: view.environmentId,
          company: COMPANY,
          entityId: entity(HELD),
          holdId,
          currency: 'CAD',
          amount: '1',
          lock: true,
          ...different,
        });
        return answer?.refused?.text ?? answer?.said.text ?? null;
      };
      await check({ client, read, storage, plan, elsewhere: randomUUID() });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
}

async function tableOf(w: MoneyWorld, local: string): Promise<string> {
  const { rows } = await w.pool.query<{ name: string }>(
    `SELECT DISTINCT e->>'physicalTableName' AS name
       FROM platform.active_release_pointers p,
            jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') e
      WHERE e->>'entityId'=$1`,
    [entity(local)],
  );
  assert.equal(rows.length, 1, local);
  return `"${rows[0]!.name}"`;
}
