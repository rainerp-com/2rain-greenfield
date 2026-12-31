// postgres-suite: postgres-974 (estimate 150 s)
/**
 * RECORD-TREE-5 on PostgreSQL: what the books hold as cost, with everything under
 * a record. A job stands on a section of a machine or in a job, and jobs collect
 * cost; the others do not. Ben is kept to the sections he keeps. Every sum is compared with what each record says of itself
 * (`ledger_record_pl`), and with the figures worked out by hand.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  UNDER_PROVIDER,
  underBeside,
  underFigureId,
} from '../../packages/canonical-model/src/record-under-source.js';
import { engineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import {
  NOT_ONE_CURRENCY,
  WAITING,
} from '../../packages/postgres-provider/src/record-under-read.js';
import { NS } from '../agent/agent-world.js';
import { setUpOtherCurrencies } from '../helpers/other-currency.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  entity,
  field,
  hide,
  relation,
} from '../helpers/role-reads-fixture.js';
import {
  COMPANY,
  JOB,
  MACHINE,
  roleReadsWorld,
} from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';

const TREE = `${NS}:record_tree.custom_belongs_to`;
const under = (type: string) => underFigureId(TREE, entity(type), 'cost');
const ALL = under(MACHINE);
const OF_JOB = under(JOB);
const SECTION = 'custom_section';
const OF_SECTION = under(SECTION);
const JOURNALS = 'northstar.ledger:permission.journal_read';
const VALUE = underFigureId(TREE, entity(MACHINE), field(`${JOB}_value`));
const view = (type: string, ...more: readonly string[]) => ({
  kind: 'saveListView',
  surface: `${NS}:surface.${type}_list`,
  label: 'With all under it',
  columns: [`${NS}:list_column.${type}_list_name`, under(type), ...more],
  sort: [],
  filters: [],
});

test('the cost of a record with everything under it', async (t) => {
  const w = await roleReadsWorld(
    'record-under-costs',
    {
      kind: 'addRecordType',
      label: 'Section',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    ...(
      [
        [SECTION, MACHINE, 'Of machine'],
        [SECTION, 'party', 'Keeper'],
        [JOB, SECTION, 'On section'],
        [JOB, JOB, 'Part of'],
      ] as const
    ).map(([of, target, label]) => ({
      kind: 'addLink',
      entity: entity(of),
      target: entity(target),
      label,
    })),
    {
      kind: 'declareRecordTree',
      stands: 'yes',
      name: 'Belongs to',
      links: [
        relation(`${SECTION}_of_machine`),
        relation(`${JOB}_on_section`),
        relation(`${JOB}_part_of`),
      ],
    },
    { kind: 'declareJournalCostObject', entityId: entity(JOB) },
    { ...hide(SECTION), ownBy: relation(`${SECTION}_keeper`) },
    view(MACHINE, VALUE),
    view(SECTION),
    view(JOB),
  );
  const books = await w.admin.connect();
  const at = [w.tenant, w.environment];
  try {
    await books.query(
      "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
      [...at, w.ana.principal],
    );
    const released = (
      await books.query<{ release_id: string }>(
        'SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
        at,
      )
    ).rows[0]!.release_id;
    /** Both may read the journals; what else they may read is what it was. */
    const role = randomUUID();
    await books.query(
      "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'journal_reader')",
      [...at, role],
    );
    await books.query(
      "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,'northstar.ledger:capability.journal')",
      [...at, role, JOURNALS],
    );
    for (const { principal } of [w.ana, w.ben])
      await books.query(
        'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
        [...at, principal, role, COMPANY],
      );
    await books.query(
      'SELECT north_star_internal.ledger_provision_company($1)',
      [COMPANY],
    );
    await books.query(
      "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
      [COMPANY],
    );
    const account: Record<string, string> = {};
    for (const [code, kind] of [
      ['1000', 'cash'],
      ['4000', 'revenue'],
      ['5000', 'cost_of_sales'],
      ['6000', 'expense'],
    ] as const) {
      account[code] = randomUUID();
      await books.query(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
        [COMPANY, account[code], code, `northstar.ledger:role.${kind}`, kind],
      );
    }

    const loader = await w.made(MACHINE, { name: 'Loader' });
    const pump = await w.made(MACHINE, { name: 'Pump' });
    const section = (name: string, machine: string, who: Person) =>
      w.made(SECTION, { name }, { of_machine: machine, keeper: who.worker });
    const fore = await section('Fore', loader, w.ana);
    await section('Aft', loader, w.ben);
    const tail = await section('Tail', pump, w.ben);
    const job = (name: string, links: Record<string, string>) =>
      w.made(JOB, { name, value: '1' }, links);
    const top = await job('Top', { on_section: fore });
    const mid = await job('Mid', { part_of: top });
    const low = await job('Low', { part_of: mid });
    const apart = await job('Apart', { on_section: tail });
    const all = { top, mid, low, apart };

    /** One entry of so many cents: a cost, or revenue, against cash. */
    const post = async (
      code: '4000' | '5000' | '6000',
      cents: number,
      on: string,
      back = false,
      currency = 'CAD',
    ) => {
      const side = (code === '4000') === back ? 'D' : 'C';
      const { rows } = await books.query<{ entry: string }>(
        `SELECT north_star_internal.ledger_write_entry($1,$2,'manual','{"civil":"2026-03-01"}',$5,$3,$4,NULL) AS entry`,
        [
          released,
          COMPANY,
          JSON.stringify([
            {
              accountId: account[code],
              side,
              amount: cents,
              costObject: {
                dimensionId: 'costObject',
                entityId: entity(JOB),
                recordId: on,
              },
            },
            {
              // Cash is kept in one currency.
              accountId: account[currency === 'CAD' ? '1000' : '4000'],
              side: side === 'D' ? 'C' : 'D',
              amount: cents,
            },
          ]),
          { operationReceiptId: randomUUID(), entryOrdinal: 1 },
          currency,
        ],
      );
      return rows[0]!.entry;
    };
    await post('4000', 100_000, top);
    await post('5000', 40_010, top);
    await post('6000', 2_005, mid);
    // Taken back in part: a cost can go down.
    await post('6000', 505, mid, true);
    const taken = await post('5000', 333, low);
    await post('6000', 7, apart);

    const told = async (who: Person, type: string) =>
      Object.fromEntries(
        (await w.list(who, type, { engine: [under(type)] })).records.map(
          ({ values }) => [
            values[field(`${type}_name`)],
            [
              values[under(type)],
              values[underBeside(under(type)).currency],
              values[underBeside(under(type)).note],
            ]
              .filter(Boolean)
              .join(' ') || null,
          ],
        ),
      );
    /** What a record says of itself. */
    const itself = async (recordId: string) => {
      const { rows } = await books.query<{
        pl: {
          status: string;
          totals: { currency: string; cost: string }[];
          partsNotIncluded: number;
          putBacksWaiting: number;
        };
      }>(
        `SELECT north_star_internal.ledger_record_pl($1,$2,$3,$4,(
           SELECT d#>>'{read,queryId}' FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
             'northstar.compiler:projection-family.query-catalog')#>'{ledgerCostObjects,types}') d WHERE d->>'entityId'=$3)) AS pl`,
        [released, COMPANY, entity(JOB), recordId],
      );
      return rows[0]!.pl;
    };

    await t.test('adds up what each record says of itself', async () => {
      assert.deepEqual(await told(w.ana, MACHINE), {
        Loader: '418.43 CAD',
        Pump: '0.07 CAD',
      });
      assert.deepEqual(await told(w.ana, JOB), {
        Top: '418.43 CAD',
        Mid: '18.33 CAD',
        Low: '3.33 CAD',
        Apart: '0.07 CAD',
      });
      const own = await Promise.all(
        Object.values(all).map(
          async (id) => (await itself(id)).totals[0]!.cost,
        ),
      );
      assert.deepEqual(own, ['400.10', '15.00', '3.33', '0.07']);
    });

    await t.test('on the page of a record, and for whom it is', async () => {
      const page = (who: Person, recordId: string, figureId: string) =>
        w.run(who.actor, async (seen) =>
          (
            await w.world.runtime.figuresOfRecord(seen as never, {
              company: COMPANY,
              recordId,
              figureIds: [figureId],
            })
          ).map(({ state, values }) => state ?? values[figureId]),
        );
      assert.deepEqual(await page(w.ana, mid, OF_JOB), ['18.33']);
      assert.deepEqual(await page(w.ana, loader, ALL), ['418.43']);
      // Ben may read the journals and every job, but not every section: of his
      // own he is told all, of a machine nothing.
      assert.deepEqual(await page(w.ben, tail, OF_SECTION), ['0.07']);
      assert.deepEqual(await told(w.ben, SECTION), {
        Aft: null,
        Tail: '0.07 CAD',
      });
      assert.deepEqual(await page(w.ben, loader, ALL), ['withheld']);
      assert.match(
        await w.said(told(w.ben, MACHINE)),
        /a list goes by a figure its engine declares/u,
        'the cost under a section that is not his was told',
      );
    });

    await t.test(
      'without one right, each in turn, no other value',
      async () => {
        const { asked } = await oneListAway({
          admin: w.admin,
          gateway: w.world.runtime.queryGateway,
          run: (work) => w.run(w.ana.actor, (seen) => work(seen as never)),
          company: COMPANY,
        });
        assert.deepEqual(asked, [OF_JOB, ALL, OF_SECTION, VALUE].sort());
        // Nobody may read the journals now.
        const { rows: grants } = await w.admin.query(
          'DELETE FROM platform.current_policy_permission_grants WHERE permission_id=$1 RETURNING *',
          [JOURNALS],
        );
        try {
          const { rows } = await books.query<{
            whole: boolean;
            amount: unknown;
          }>(
            'SELECT whole, amount FROM north_star_internal.ledger_costs_of($1,$2,$3,NULL)',
            [released, COMPANY, [entity(JOB)]],
          );
          assert.deepEqual(
            rows,
            [{ whole: false, amount: null }],
            'the function itself told the costs',
          );
          assert.match(
            await w.said(told(w.ana, MACHINE)),
            /a list goes by a figure its engine declares/u,
          );
        } finally {
          await w.admin.query(
            'INSERT INTO platform.current_policy_permission_grants SELECT * FROM jsonb_populate_recordset(NULL::platform.current_policy_permission_grants,$1)',
            [JSON.stringify(grants)],
          );
        }
        assert.equal((await told(w.ana, MACHINE)).Loader, '418.43 CAD');
      },
    );

    await t.test('books that cannot answer leave the others', async () => {
      const reader = engineSourceReader(UNDER_PROVIDER) as {
        mayFigure?: unknown;
      };
      const { mayFigure } = reader;
      const page = () =>
        w.run(w.ana.actor, async (seen) =>
          Object.fromEntries(
            (
              await w.world.runtime.figuresOfRecord(seen as never, {
                company: COMPANY,
                recordId: loader,
                figureIds: [ALL, VALUE],
              })
            ).map(({ figure: { figureId }, state, values }) => [
              figureId,
              state ?? values[figureId],
            ]),
          ),
        );
      assert.deepEqual(await page(), { [ALL]: '418.43', [VALUE]: '3' });
      reader.mayFigure = () => Promise.reject(new Error('too slow'));
      try {
        // Not read, and never told as a right that is missing.
        assert.deepEqual(await page(), { [ALL]: 'unread', [VALUE]: '3' });
      } finally {
        reader.mayFigure = mayFigure;
      }
    });

    /** What no writer of a test can make at once; keys and triggers are off. */
    const forged = async (sql: string, values: unknown[]) => {
      await books.query("SET session_replication_role = 'replica'");
      try {
        await books.query(sql, values);
      } finally {
        await books.query('RESET session_replication_role');
      }
    };

    await t.test('books that do not add up tell nothing', async () => {
      const off = (by: number) =>
        forged(
          'UPDATE platform.ledger_balances SET debit_total=debit_total+$2::int WHERE account_id=$1',
          [account['5000'], by],
        );
      await off(1);
      try {
        assert.equal((await itself(top)).status, 'withheld');
        assert.match(
          await w.said(told(w.ana, MACHINE)),
          /SOURCE_LIST_REFUSED/u,
        );
      } finally {
        await off(-1);
      }
      assert.equal((await told(w.ana, MACHINE)).Loader, '418.43 CAD');
    });

    await t.test('stock whose cost is not in the books is said', async () => {
      const columns = (
        await books.query<{ column_name: string }>(
          `SELECT column_name FROM information_schema.columns
            WHERE table_schema='platform' AND table_name='inventory_movement_facts' AND is_generated='NEVER'`,
        )
      ).rows.map(({ column_name }) => column_name);
      const moved = async (more: Record<string, unknown>) => {
        const row = {
          tenant_id: w.tenant,
          environment_id: w.environment,
          company_id: COMPANY,
          movement_id: randomUUID(),
          transaction_id: randomUUID(),
          item_id: randomUUID(),
          cost_object_entity_id: entity(JOB),
          ...more,
        };
        assert.ok(Object.keys(row).every((name) => columns.includes(name)));
        const needed = (
          await books.query<{ column_name: string }>(
            `SELECT column_name FROM information_schema.columns
              WHERE table_schema='platform' AND table_name='inventory_movement_facts' AND is_nullable='NO'`,
          )
        ).rows.map(({ column_name }) => column_name);
        for (const name of needed)
          await books
            .query(
              `ALTER TABLE platform.inventory_movement_facts ALTER COLUMN ${name} DROP NOT NULL`,
            )
            .catch(() => undefined);
        await forged(
          `INSERT INTO platform.inventory_movement_facts (${Object.keys(row).join(', ')})
           SELECT ${Object.keys(row).join(', ')} FROM jsonb_populate_record(NULL::platform.inventory_movement_facts,$1)`,
          [JSON.stringify(row)],
        );
        return row;
      };
      // Low took a part that the books know, and one they do not; the first was
      // put back since, and the books wait for that too.
      const known = await moved({
        cost_object_record_id: low,
        effect: 'issue',
        quantity_delta: -2,
      });
      await forged(
        "UPDATE platform.ledger_entries SET reason_code='stock.shipment', record_id=$2 WHERE entry_id=$1",
        [taken, known.transaction_id],
      );
      await moved({
        cost_object_record_id: low,
        effect: 'issue',
        quantity_delta: -1,
      });
      await moved({
        cost_object_record_id: low,
        effect: 'return',
        quantity_delta: 1,
        reversal_of_movement_id: known.movement_id,
      });
      // One that was put back whole waits for nothing.
      const whole = await moved({
        cost_object_record_id: mid,
        effect: 'issue',
        quantity_delta: -1,
      });
      await moved({
        cost_object_record_id: mid,
        effect: 'return',
        quantity_delta: 1,
        reversal_of_movement_id: whole.movement_id,
      });
      const [{ partsNotIncluded, putBacksWaiting }, other] = await Promise.all([
        itself(low),
        itself(mid),
      ]);
      assert.deepEqual([partsNotIncluded, putBacksWaiting], [1, 1]);
      assert.deepEqual([other.partsNotIncluded, other.putBacksWaiting], [0, 0]);
      const costs = await told(w.ana, JOB);
      assert.equal(costs.Low, `3.33 CAD ${WAITING}2`);
      assert.equal(costs.Top, `418.43 CAD ${WAITING}2`);
      assert.equal(costs.Apart, '0.07 CAD');
      assert.equal(
        (await told(w.ana, MACHINE)).Loader,
        `418.43 CAD ${WAITING}2`,
      );
    });

    await t.test(
      'another currency counts at home, as on the page',
      async () => {
        const before = (await itself(apart)).totals[0]!;
        await setUpOtherCurrencies(books, COMPANY, {
          USD: [['2026-03-01', '1.5']],
        });
        await post('6000', 900, apart, false, 'USD');
        const { totals } = await itself(apart);
        assert.equal(totals.length, 1);
        const [{ currency, cost }] = totals as [(typeof totals)[number]];
        assert.equal(Number(cost) - Number(before.cost), 13.5);
        for (const [type, name] of [
          [MACHINE, 'Pump'],
          [JOB, 'Apart'],
        ] as const)
          assert.equal(
            (await told(w.ana, type))[name],
            `${cost} ${currency}`,
            'a sum told another amount than the page of the record',
          );
      },
    );

    await t.test('two currencies are not added up', async () => {
      // Books from before a home currency was known.
      const home = (code: string | null) =>
        forged(
          'UPDATE platform.ledger_companies SET home_currency=$2 WHERE company_id=$1',
          [COMPANY, code],
        );
      await home(null);
      try {
        assert.equal((await told(w.ana, MACHINE)).Pump, NOT_ONE_CURRENCY);
        assert.equal((await told(w.ana, JOB)).Apart, NOT_ONE_CURRENCY);
      } finally {
        await home('CAD');
      }
    });
  } finally {
    books.release();
    await w.close();
  }
});
