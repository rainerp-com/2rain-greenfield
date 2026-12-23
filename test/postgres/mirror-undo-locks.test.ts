/**
 * LEDGER-ENTRIES-2: the undo of two journal entries beside whoever holds one of
 * its rows. Each lock class on its own; what the tripwire accepts and refuses;
 * and real presses beside it: a payment, a credit, Issue, a slip, a transfer.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';

import {
  counterpartyLockText,
  numberLockText,
} from '../../packages/postgres-provider/src/issue-locks.js';
import { acquireStockIdentityLocks } from '../../packages/postgres-provider/src/stock-serializer.js';
import { NS } from '../agent/agent-world.js';
import { mirrorUndoWorld, type Undo } from '../helpers/mirror-undo-world.js';

test('the undo of two entries beside others', async (t) => {
  const s = await mirrorUndoWorld('mirror-undo-locks');
  const { admin, company } = s;
  const { tenantId, environmentId } = (
    await admin.query<{ tenantId: string; environmentId: string }>(
      'SELECT tenant_id::text AS "tenantId", environment_id::text AS "environmentId" FROM platform.active_release_pointers WHERE tenant_id=$1',
      [s.tenant],
    )
  ).rows[0]!;
  const scope = { tenantId, environmentId };
  const ready = async (label: string) => s.prepare(label, await s.sell(label));
  /** Somebody else at the database, in the company's own environment. */
  const other = async () => {
    const client = await admin.connect();
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)",
      [tenantId, environmentId],
    );
    return client;
  };
  /** Whether somebody comes to wait for a lock this one holds. */
  const waitedFor = async (holder: PoolClient, tries = 400) => {
    const { rows } = await holder.query<{ pid: number }>(
      'SELECT pg_backend_pid() AS pid',
    );
    for (let at = 0; at < tries; at += 1) {
      if (
        await s.count(
          'SELECT count(*) AS n FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))',
          [rows[0]!.pid],
        )
      )
        return true;
      await new Promise((next) => setTimeout(next, 25));
    }
    return false;
  };
  const key = (client: PoolClient, text: string) =>
    client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      text,
    ]);
  const books = (client: PoolClient, mode = 'SHARE') =>
    client.query(
      `SELECT 1 FROM platform.ledger_companies WHERE company_id=$1 FOR ${mode}`,
      [company],
    );
  const row = async (
    client: PoolClient,
    from: string,
    args: readonly unknown[],
    mode = 'UPDATE',
  ) => {
    const { rowCount } = await client.query(`SELECT 1 FROM ${from} FOR ${mode}`, [
      ...args,
    ]);
    assert.ok(rowCount, `nothing to hold: ${from}`);
  };
  const entry = async (undo: Undo) =>
    (
      await admin.query<{ id: string }>(
        "SELECT entry_id::text AS id FROM platform.ledger_entries WHERE record_id=$1 AND reason_code='openItem.issue'",
        [undo.invoice],
      )
    ).rows[0]!.id;
  const ended = () =>
    s.count(
      'SELECT deadlocks AS n FROM pg_stat_database WHERE datname=current_database()',
    );

  // ---- asked for, never waited for
  const asked: readonly {
    readonly what: string;
    readonly holds: (client: PoolClient, undo: Undo) => Promise<unknown>;
  }[] = [
    {
      what: 'the customer’s key',
      holds: (client) =>
        key(client, counterpartyLockText(scope, company, s.client)),
    },
    {
      what: 'the invoice',
      holds: (client, undo) =>
        row(client, `${s.table(`${NS}:entity.custom_invoice`)} WHERE record_id=$1`, [
          undo.invoice,
        ]),
    },
    {
      what: 'the lines the invoice was supplied with, as Void by hand holds them before the customer’s key',
      holds: (client, undo) =>
        row(client, 'platform.open_item_supplied_lines WHERE item_id=$1', [
          undo.invoice,
        ]),
    },
    {
      what: 'the months over which the invoice is recognized',
      holds: async (client, undo) => {
        const seed = await admin.connect();
        try {
          await seed.query('SET session_replication_role = replica');
          await seed.query(
            `INSERT INTO platform.ledger_recognition_schedule
             SELECT (jsonb_populate_record(NULL::platform.ledger_recognition_schedule, jsonb_build_object(
               'tenant_id',tenant_id,'environment_id',environment_id,'company_id',company_id,'schedule_id',gen_random_uuid(),
               'entity_id',source_type_id,'record_id',record_id,'line_id',gen_random_uuid(),'role_id','northstar.ledger:role.revenue',
               'currency_code','CAD','issue_entry_id',entry_id,'deferred_account_id',gen_random_uuid(),'period_index',1,'period_count',1,
               'period_month',date_trunc('month',accounting_date)::date,'accounting_date',accounting_date,'amount_minor',1,
               'line_total_minor',1,'invoice_net_minor',1,'counterparty_id',gen_random_uuid(),'recorded_at',now(),'created_at',now()))).*
              FROM platform.ledger_entries WHERE entry_id=$1`,
            [await entry(undo)],
          );
        } finally {
          await seed.query('RESET session_replication_role');
          seed.release();
        }
        await row(client, 'platform.ledger_recognition_schedule WHERE record_id=$1', [
          undo.invoice,
        ]);
      },
    },
    {
      what: 'the stock of the unit in its place',
      holds: (client) =>
        acquireStockIdentityLocks(client, [
          { ...scope, legalEntityId: company, itemId: s.unit, locationId: s.van },
        ]),
    },
  ];
  for (const [at, { what, holds }] of asked.entries())
    await t.test(
      `K1.${String(at + 1)}: the caller did not lock ${what}, and somebody has it: “try again” at once, nothing is undone`,
      async () => {
        const undo = await ready(`K1-${String(at)}`);
        const held = await s.journal();
        const holder = await other();
        try {
          await holds(holder, undo);
          const said = await Promise.race([
            s.undoBoth(undo, { locks: () => Promise.resolve() }),
            waitedFor(holder).then((waited) => (waited ? 'it waits' : 'never')),
          ]);
          assert.match(said, /^55P03 /u, what);
        } finally {
          await holder.query('ROLLBACK');
          holder.release();
        }
        assert.deepEqual(await s.journal(), held);
      },
    );

  // ---- waited for, before the books
  const waited: readonly {
    readonly what: string;
    readonly holds: (client: PoolClient, undo: Undo) => Promise<unknown>;
    readonly mode?: string;
  }[] = [
    {
      what: 'Issue by hand, which has the number series',
      holds: async (client) => {
        const { rows } = await admin.query<{ id: string }>(
          "SELECT DISTINCT sequence_id AS id FROM platform.open_item_issued_numbers WHERE number LIKE 'FN-%'",
        );
        assert.equal(rows.length, 1);
        await key(client, numberLockText(scope, company, rows[0]!.id));
      },
    },
    {
      what: 'another undo, which has the original entry',
      holds: async (client, undo) =>
        row(client, 'platform.ledger_entries WHERE entry_id=$1', [
          await entry(undo),
        ]),
    },
    {
      what: 'freight or a slip, which has the unit’s own row',
      holds: (client) =>
        row(client, `${s.table(`${NS}:entity.item`)} WHERE record_id=$1`, [s.unit], 'NO KEY UPDATE'),
    },
    {
      what: 'a slip of another part, which has the stock period',
      holds: (client) =>
        row(
          client,
          `${s.table(`${NS}:entity.inventory_period_lock`)} WHERE legal_entity_id=$1`,
          [company],
          'NO KEY UPDATE',
        ),
    },
    {
      what: 'Close, which has the books',
      holds: (client) => books(client, 'UPDATE'),
      mode: 'UPDATE',
    },
  ];
  for (const [at, { what, holds, mode }] of waited.entries())
    await t.test(
      `K2.${String(at + 1)}: beside ${what}: he goes on to the books, then both entries are mirrored`,
      async () => {
        const undo = await ready(`K2-${String(at)}`);
        const [held, stopped] = [(await s.journal()).length, await ended()];
        const single = await other();
        let press: Promise<string> | undefined;
        try {
          await holds(single, undo);
          press = s.undoBoth(undo);
          assert.ok(await waitedFor(single, 120), `the undo never waited for ${what}`);
          await books(single, mode);
          await single.query('COMMIT');
          assert.equal(await press, 'done');
        } finally {
          await single.query('ROLLBACK');
          single.release();
          await press;
        }
        assert.equal((await s.journal()).length, held + 2);
        assert.equal(await ended(), stopped);
      },
    );

  await t.test(
    'K3: once it has its plan the undo waits for nobody, whatever row another person can still take',
    async () => {
      const undo = await ready('K3');
      const [last, rest] = [await other(), await other()];
      try {
        await books(last);
        const press = s.undoBoth(undo);
        assert.ok(await waitedFor(last));
        const { rows } = await rest.query<{ name: string }>(
          `SELECT format('%I.%I',n.nspname,c.relname) AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE c.relkind='r' AND (n.nspname='north_star_module' OR (n.nspname='platform' AND c.relname IN
              ('ledger_entries','ledger_lines','ledger_recognition_schedule','open_item_supplied_lines','open_item_post_dispositions',
               'open_item_issued_numbers','inventory_movement_facts','stock_accounting_outcomes'))) ORDER BY 1`,
        );
        // Whoever writes these has the stock key of the item and place first.
        const behindTheKey = ['posted_stock_balance', 'reservation_balance'].map(
          (local) => s.table(`${NS}:entity.${local}`).replaceAll('"', ''),
        );
        let taken = 0;
        for (const { name } of rows)
          if (!behindTheKey.includes(name))
            taken +=
              (await rest.query(`SELECT 1 FROM ${name} FOR NO KEY UPDATE SKIP LOCKED`))
                .rowCount ?? 0;
        assert.ok(taken > 50, `only ${String(taken)} rows to take`);
        await last.query('COMMIT');
        assert.equal(
          await Promise.race([
            press,
            waitedFor(rest).then(async (waits) =>
              waits
                ? `it waits: ${(
                    await admin.query<{ query: string }>(
                      'SELECT query FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0',
                    )
                  ).rows
                    .map(({ query }) => query)
                    .join(' | ')}`
                : 'never',
            ),
          ]),
          'done',
        );
      } finally {
        await last.query('ROLLBACK');
        await rest.query('ROLLBACK');
        last.release();
        rest.release();
      }
    },
  );

  await t.test(
    'K4: the books are not free for four seconds: “try again”, nothing is undone, and later it can be pressed again',
    async () => {
      const undo = await ready('K4');
      const held = await s.journal();
      const closing = await other();
      try {
        await books(closing, 'UPDATE');
        assert.match(await s.undoBoth(undo), /^55P03 /u);
      } finally {
        await closing.query('ROLLBACK');
        closing.release();
      }
      assert.deepEqual(await s.journal(), held);
      assert.equal(await s.undoBoth(undo), 'done');
    },
  );

  await t.test(
    'K5: the plan accepts the undos it names and nothing else: another invoice, a new invoice, another kind, one undone already, a second or a late plan',
    async () => {
      const [mine, his, gone] = [
        await ready('K5a'),
        await ready('K5b'),
        await ready('K5c'),
      ];
      assert.equal(await s.undoBoth(gone), 'done');
      const credited = await s.credit(his.invoice, '10');
      assert.equal(await credited.issue(), 'done');
      const back = (
        await admin.query<{ id: string }>(
          "SELECT record_id::text AS id FROM platform.ledger_entries WHERE reason_code='stock.shipmentMirror' LIMIT 1",
        )
      ).rows[0]!.id;
      const releaseId = (
        await admin.query<{ id: string }>(
          'SELECT release_id::text AS id FROM platform.active_release_pointers WHERE tenant_id=$1',
          [s.tenant],
        )
      ).rows[0]!.id;
      const client = await other();
      const plan = (
        invoices: readonly string[],
        slips: readonly string[],
        at = company,
      ) =>
        client.query('SELECT * FROM platform.ledger_plan_mirrors($1,$2,$3,$4)', [
          releaseId,
          at,
          invoices,
          slips,
        ]);
      const planned = async (
        reasonCode: string,
        recordId: string,
        original: string | null,
        kind = 'posting',
      ) =>
        (
          await client.query<{ planned: boolean | null }>(
            "SELECT north_star_internal.ledger_entry_planned($1,$2,'[]',$3,$4) AS planned",
            [
              company,
              kind,
              JSON.stringify({
                reasonCode,
                recordId,
                sourceTypeId: reasonCode.startsWith('stock')
                  ? 'northstar.stock:transaction'
                  : `${NS}:entity.custom_invoice`,
              }),
              original,
            ],
          )
        ).rows[0]!.planned;
      const refused = async (words: RegExp, what: string, work: () => Promise<unknown>) => {
        await assert.rejects(work(), words, what);
        await client.query('ROLLBACK TO SAVEPOINT plan');
      };
      const one = /^error: ledger\.oneEntryPerTransaction$/u;
      try {
        await client.query('SAVEPOINT plan');
        assert.equal(
          await planned('openItem.void', mine.invoice, await entry(mine)),
          null,
          'no plan is no answer: the guard of one entry',
        );
        await plan([mine.invoice], []);
        assert.equal(
          await planned('openItem.void', mine.invoice, await entry(mine)),
          null,
          'one entry has no plan',
        );
        await plan([mine.invoice], [mine.transaction]);
        assert.equal(await planned('openItem.void', mine.invoice, await entry(mine)), true);
        for (const [what, ...asks] of [
          ['another invoice', 'openItem.void', his.invoice, await entry(his)],
          ['another record under this entry', 'openItem.void', his.invoice, await entry(mine)],
          ['this record, another entry', 'openItem.void', mine.invoice, await entry(his)],
          ['a new invoice', 'openItem.issue', his.invoice, null],
          ['a new slip', 'stock.shipment', his.transaction, null],
          ['a put-back of the invoice’s entry', 'stock.shipmentMirror', back, await entry(mine)],
          ['a carry-in', 'openItem.carryInVoid', mine.invoice, await entry(mine)],
          ['a scheduled reversal', 'openItem.void', mine.invoice, await entry(mine), 'reversal'],
        ] as const)
          assert.equal(await planned(...(asks as Parameters<typeof planned>)), false, what);
        // The slip's own entry, but goods of another slip came back.
        const slipEntry = (
          await admin.query<{ id: string }>(
            "SELECT entry_id::text AS id FROM platform.ledger_entries WHERE record_id=$1 AND reason_code='stock.shipment'",
            [mine.transaction],
          )
        ).rows[0]!.id;
        assert.equal(
          await planned('stock.shipmentMirror', back, slipEntry),
          false,
          'the goods of another slip',
        );
        await plan([mine.invoice], [mine.transaction]);
        await refused(one, 'a wider plan', () =>
          plan([mine.invoice, his.invoice], [mine.transaction]),
        );
        await refused(one, 'undos after a plan of new entries', async () => {
          await client.query(
            "SELECT platform.ledger_plan_entries($1,$2,0,'{}',2,'{x}')",
            [releaseId, company],
          );
          await plan([mine.invoice], [mine.transaction]);
        });
        await refused(one, 'after an entry', async () => {
          await client.query(
            "SELECT set_config('north_star.ledger_entry_written','yes',true)",
          );
          await plan([mine.invoice], [mine.transaction]);
        });
        await refused(one, 'after an entry whose marker was cleared', async () => {
          await client.query('ROLLBACK');
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)",
            [tenantId, environmentId],
          );
          await client.query('UPDATE platform.ledger_entry_counters SET last_number=last_number WHERE company_id=$1', [company]);
          await client.query('SAVEPOINT plan');
          await plan([mine.invoice], [mine.transaction]);
        });
        await client.query('ROLLBACK');
        await client.query('BEGIN');
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)",
          [tenantId, environmentId],
        );
        await client.query('SAVEPOINT plan');
        await refused(one, 'a credit note', () =>
          plan([credited.id, mine.invoice], []),
        );
        await refused(one, 'a put-back of a put-back', () =>
          plan([mine.invoice], [back]),
        );
        await refused(one, 'an invoice nobody issued', () =>
          plan([mine.invoice, randomUUID()], []),
        );
        await refused(/ledger\.planOneCompany/u, 'another company', () =>
          plan([mine.invoice], [mine.transaction], randomUUID()),
        );
        // One that was undone already: held, and refused at the entry.
        await plan([gone.invoice], [gone.transaction]);
        assert.equal(
          await planned('openItem.void', gone.invoice, await entry(gone)),
          false,
          'an entry is mirrored twice',
        );
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    },
  );

  // ---- real presses at the same moment
  const beside: readonly {
    readonly who: string;
    readonly writes: number;
    /** It touches the same invoice: one of the two loses. */
    readonly same?: true;
    readonly ready: (undo: Undo) => Promise<() => Promise<unknown>>;
  }[] = [
    {
      who: 'a payment used on this invoice',
      writes: 0,
      same: true,
      ready: async (undo) => (await s.payment(undo.invoice, '11300')).use,
    },
    {
      who: 'a credit note of this invoice',
      writes: 1,
      same: true,
      ready: async (undo) => (await s.credit(undo.invoice, '11300')).issue,
    },
    {
      who: 'Void of this invoice by hand',
      writes: 1,
      same: true,
      ready: (undo) => Promise.resolve(() => s.byHand.void(undo.invoice)),
    },
    {
      who: 'Issue of another invoice',
      writes: 1,
      ready: async () => s.draftByHand('R-issue', await s.open('R-issue')),
    },
    {
      who: 'a slip by hand of the same unit type',
      writes: 1,
      ready: async () => {
        const id = await s.open('R-slip');
        return () => s.takeByHand(id).then(() => 'done');
      },
    },
    { who: 'a transfer of the same unit type', writes: 0, ready: () => s.transfer() },
  ];
  for (const [at, { who, writes, same, ready: arrange }] of beside.entries())
    for (const first of ['he', 'the undo'] as const)
      await t.test(
        `R${String(at + 1)}: beside ${who}, ${first} first: ${same ? 'one is done, the other refused' : 'both are done'}, nothing half done, and the database ended nobody`,
        async () => {
          const label = `R${String(at)}${first === 'he' ? 'a' : 'b'}`;
          const undo = await ready(label);
          const go = await arrange(undo);
          const [held, stopped] = [(await s.journal()).length, await ended()];
          const gate = await other();
          let both: Promise<unknown>[] = [];
          const pressed = {
            he: () => go().catch((error: unknown) => String(error)),
            'the undo': () => s.undoBoth(undo),
          };
          const second = first === 'he' ? 'the undo' : 'he';
          try {
            await books(gate, 'UPDATE');
            both = [pressed[first]()];
            await waitedFor(gate, 60);
            both.push(pressed[second]());
            await new Promise((next) => setTimeout(next, 700));
          } finally {
            await gate.query('ROLLBACK');
            gate.release();
          }
          const said = await Promise.all(both);
          const [his, undone] = first === 'he' ? said : said.reverse();
          t.diagnostic(`${who}, ${first} first: ${String(his)} | ${String(undone)}`);
          const done = [his, undone].map((one) => one === 'done');
          if (same) assert.deepEqual([...done].sort(), [false, true]);
          else assert.deepEqual(done, [true, true]);
          assert.equal(
            (await s.journal()).length,
            held + (done[0] ? writes : 0) + (done[1] ? 2 : 0),
          );
          assert.equal(await ended(), stopped);
        },
      );
});
