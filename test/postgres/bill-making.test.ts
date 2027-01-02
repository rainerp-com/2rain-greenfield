// postgres-suite: postgres-785 (estimate 200 s)
/**
 * PICK-1 on PostgreSQL: a button that drafts a bill works as ever until its
 * company chooses that the bill has the day on which it is made. Then nobody is
 * asked for it, and every row is the one that a typed day gives. Chosen, changed
 * and taken off while the app is used, by one customer and for it alone. Made-up
 * trades only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  billDayButtons,
  draftBillDay,
} from '../../packages/customization/src/bill-day.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver, type AgentWorld } from '../agent/agent-world.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { withConfigWorld } from '../helpers/config-world.js';
import { entity, field, N, relation } from '../helpers/proof-names.js';
import {
  BILL,
  ORDER,
  SECTION,
  TRADES,
} from '../helpers/ready-lines-fixture.js';
import { BILL as TAKEN_BILL } from '../helpers/taken-billing-fixture.js';
import {
  recorded,
  takenOrderChange,
} from '../helpers/taken-billing-fixture.js';
import { withTakenBilling } from '../helpers/taken-billing-world.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';
import {
  BILL as TIME_BILL,
  JOB,
  releaseOf,
  timeBillingAuthored,
} from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DAY = field(`${BILL}_document_date`);
/** What the clock of the company says today. */
const today = (
  timeZone: string = COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());

/** What a person of one customer makes, presses and reads. */
function desk(
  world: AgentWorld,
  runtime: AgentWorld['runtime'],
  buttonOf: (type: string) => string,
) {
  let last = 0;
  const record = async (type: string, ...agreed: string[]) => {
    const party = randomUUID();
    await world.invoke('party_create', {
      recordId: party,
      values: {
        [field('party_number')]: `C-${party.slice(0, 8)}`,
        [field('party_name')]: 'Birch Dairy',
      },
      relations: {},
    });
    const { recordId } = await world.create(
      type,
      { name: `Job ${String((last += 1))}`, currency: 'CAD' },
      { customer: party },
    );
    const lines: string[] = [];
    for (const [at, amount] of agreed.entries())
      lines.push(
        (
          await world.create(
            `${type}_lines`,
            {
              line_number: String(at + 1),
              what: `Work ${String(at)}`,
              agreed: amount,
            },
            { parent: recordId },
          )
        ).recordId,
      );
    return { type, recordId, party, lines };
  };
  const bill = async (
    of: Awaited<ReturnType<typeof record>>,
    more: Row = {},
    key = randomUUID(),
  ) => {
    const done = await world.invoke(
      buttonOf(of.type),
      {
        recordId: of.recordId,
        expectedRevision: (await world.read(of.type, of.recordId)).revision,
        ...more,
      } as never,
      { idempotencyKey: key },
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return (done.capabilityResult as { documentId: string }).documentId;
  };
  const dayOf = async (id: string) =>
    (await world.read(BILL, id)).values[DAY] ?? null;
  const type = async (id: string, day: string) =>
    world.invoke(`${BILL}_update`, {
      recordId: id,
      expectedRevision: (await world.read(BILL, id)).revision,
      patch: { [DAY]: day },
    });
  /** Reviewed, then confirmed, as the page does it; the code of a refusal. */
  const issue = async (id: string): Promise<string | null> => {
    const operationId = `${N}operation.${BILL}_action_issue`;
    try {
      const reviewed = await runtime.entry.run(MANAGER, (view) =>
        runtime.operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          id,
          COMPANY,
        ),
      );
      const done = await runtime.entry.run(MANAGER, (view) =>
        runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: randomUUID(),
          },
          runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return null;
    } catch (error) {
      const { code, message } = error as { code?: string; message: string };
      return `${code ?? ''} ${message}`;
    }
  };
  /** All that the bill and its lines say, without what only tells two apart. */
  const said = async (id: string) => {
    const plain = (values: Readonly<Record<string, unknown>>) =>
      Object.fromEntries(
        Object.entries(values).filter(
          ([name]) => name !== field(`${BILL}_number`),
        ),
      );
    return {
      bill: plain((await world.read(BILL, id)).values),
      lines: (
        await world.list(`${N}query.${BILL}_lines_list`, {
          parentScope: {
            recordId: id,
            relationId: relation(`${BILL}_lines_parent`),
          },
        })
      )
        .map(({ values }) => plain(values))
        .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)),
    };
  };
  return { record, bill, dayOf, type, issue, said };
}

test('a live app, and the customer beside it', { timeout: 900_000 }, (t) => {
  const made = composeSteps(TRADES);
  const { compiled } = initialOf(made);
  const design = {
    ...made.authored,
    staffRoles: made.authored.staffRoles ?? [],
  };
  const operation = (type: string) =>
    (
      made.authored.documentGenerations as {
        sourceEntityId: string;
        operationId: string;
      }[]
    )
      .find((one) => one.sourceEntityId === entity(type))!
      .operationId.slice(`${N}operation.`.length);
  const buttons = billDayButtons(made.authored);
  const choose = (type: string, day: 'press' | null) => {
    const of = buttons
      .filter(({ source }) => source === entity(type))
      .map((one) => ({
        ...one,
        now: day ? ('asked' as const) : ('press' as const),
      }));
    return draftBillDay(of, { button: of[0]!.button, day });
  };
  return withConfigWorld('bill-making', design, compiled, async (w) => {
    const { host, port, database, user } = w.pool.options;
    const beside = await startComposedApplication({
      compiledApplication: compiled as never,
      databaseUrl: `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`,
      tenantSlug: 'bill-beside',
      port: 0,
    });
    try {
      // The books of every company here are open, with the two accounts of a bill.
      await w.pool.query(
        `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start)
         SELECT tenant_id,environment_id,$1,'2000-01-01'
           FROM platform.active_release_pointers ON CONFLICT DO NOTHING`,
        [COMPANY],
      );
      await w.pool.query(
        `INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id)
         SELECT tenant_id,environment_id,company_id
           FROM platform.ledger_companies ON CONFLICT DO NOTHING`,
      );
      await w.pool.query(
        `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
         SELECT c.tenant_id,c.environment_id,c.company_id,gen_random_uuid(),a.code,'northstar.ledger:role.'||a.kind,true,a.code
           FROM platform.ledger_companies c,(VALUES('1100','receivable'),('4000','revenue')) a(code,kind)
          WHERE NOT EXISTS (SELECT FROM platform.ledger_accounts l WHERE (l.tenant_id,l.company_id,l.kind_role_id)=(c.tenant_id,c.company_id,'northstar.ledger:role.'||a.kind))`,
      );
      const d = desk(w.world, w.runtime, operation);
      const other = desk(
        worldOver(beside.runtime, ''),
        beside.runtime,
        operation,
      );
      /** What the books say of a bill, to the cent. */
      const books = async (id: string) =>
        (
          await w.pool.query<Row>(
            `SELECT l.line_number,l.role_id,l.side,l.currency_code,l.amount::text,
                    e.accounting_date::text AS day
               FROM platform.ledger_lines l
               JOIN platform.ledger_entries e USING (tenant_id,environment_id,entry_id)
              WHERE e.record_id::text=$1 ORDER BY e.entry_number,l.line_number`,
            [id],
          )
        ).rows;

      const typed = await d.record(ORDER, '400', '250.55');
      const before = await d.bill(typed);
      const waits = await d.bill(await d.record(ORDER, '12'));
      await t.test(
        'as ever: the day is asked before it is issued',
        async () => {
          assert.equal(await d.dayOf(before), null);
          assert.match(
            String(await d.issue(before)),
            /openItemPost\.documentDateMissing/u,
          );
          await d.type(before, today());
        },
      );

      await t.test(
        'chosen on a live app: the same rows, no day typed',
        async () => {
          await w.publish(choose(ORDER, 'press'));
          const same = await d.record(ORDER, '400', '250.55');
          const key = randomUUID();
          const id = await d.bill(same, {}, key);
          assert.equal(await d.dayOf(id), today());
          const [one, two] = [await d.said(before), await d.said(id)];
          assert.deepEqual(two, one);
          assert.equal(await d.issue(before), null);
          assert.equal(await d.issue(id), null);
          const posted = await books(id);
          assert.ok(posted.length >= 2);
          assert.deepEqual(posted, await books(before));
          // Nothing is billed twice: the press again drafts no second bill.
          const again = await d.bill(same).catch((e: Error) => e.message);
          assert.notEqual(again, id);
          assert.ok(
            again === null || /SEMANTIC|nothing/iu.test(String(again)),
            String(again),
          );
        },
      );

      await t.test('what was drafted before keeps its empty day', async () => {
        assert.equal(await d.dayOf(waits), null);
        assert.match(String(await d.issue(waits)), /documentDateMissing/u);
      });

      await t.test('a day of its own can still be typed', async () => {
        const id = await d.bill(await d.record(ORDER, '5'));
        await d.type(id, '2026-01-05');
        assert.equal(await d.dayOf(id), '2026-01-05');
        // And emptied, it is asked for as ever.
        await d.type(id, null as never);
        assert.match(String(await d.issue(id)), /documentDateMissing/u);
      });

      await t.test(
        'the other button and the customer beside it ask',
        async () => {
          const part = await d.record(SECTION, '100.01');
          const shares = (upTo: string) => ({
            shares: [{ lineId: part.lines[0], upTo }],
          });
          const first = await d.bill(part, shares('33'));
          assert.equal(await d.dayOf(first), null);
          const theirs = await other.bill(await other.record(ORDER, '400'));
          assert.equal(await other.dayOf(theirs), null);
          // A share has its day too where that is chosen; a second press onto the
          // same draft leaves the day that it has.
          await w.publish(choose(SECTION, 'press'));
          assert.equal(await d.bill(part, shares('40')), first);
          assert.equal(await d.dayOf(first), null);
          await d.type(first, '2026-01-05');
          assert.equal(await d.bill(part, shares('50')), first);
          assert.equal(await d.dayOf(first), '2026-01-05');
          const next = await d.record(SECTION, '80');
          const id = await d.bill(next, {
            shares: [{ lineId: next.lines[0], upTo: '25' }],
          });
          assert.equal(await d.dayOf(id), today());
        },
      );

      await t.test('the day is the one of its own calendar', async () => {
        const second = randomUUID();
        await w.world.invoke('legal_entity_create', {
          recordId: second,
          values: {
            [field('legal_entity_name')]: 'Southfield',
            [field('legal_entity_code')]: 'SF',
            [field('legal_entity_is_default')]: false,
            [field('legal_entity_status')]:
              `${N}option.legal_entity_status_active`,
          },
          relations: {},
        });
        const there = desk(
          worldOver(w.runtime, '', '', undefined, second),
          w.runtime,
          operation,
        );
        const inZone = async (zone: string) => {
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            await client.query(
              'UPDATE platform.business_calendar_versions SET time_zone=$1',
              [zone],
            );
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        };
        try {
          // One of the two is another day than that of these tests, whatever the hour.
          for (const zone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
            await inZone(zone);
            const id = await there.bill(await there.record(ORDER, '9'));
            assert.equal(await there.dayOf(id), today(zone));
          }
        } finally {
          await inZone(COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone);
        }
      });

      await t.test(
        'taken off: asked again, and what has a day keeps it',
        async () => {
          const has = await d.bill(await d.record(ORDER, '7'));
          await w.publish(choose(ORDER, null));
          const id = await d.bill(await d.record(ORDER, '8'));
          assert.equal(await d.dayOf(id), null);
          assert.match(String(await d.issue(id)), /documentDateMissing/u);
          assert.equal(await d.dayOf(has), today());
          assert.equal(await d.issue(has), null);
        },
      );
    } finally {
      await beside.close();
    }
  });
});

/** Every button that drafts a bill of this record type has its day at once. */
const dated = <T extends Row>(authored: T): T => {
  const now = structuredClone(authored) as Row;
  for (const one of now.documentGenerations as { target: Row }[])
    if (one.target.kind === 'bill') one.target.dated = 'pressDay';
  return now as T;
};

test('what was taken from stock is billed on the day of the press', async () => {
  const { authored } = recorded([], takenOrderChange());
  await withTakenBilling('bill-making-taken', dated(authored), async (c) => {
    const sold = await c.order('Sold', [c.ten]);
    await c.ship(sold.id);
    const { documentId } = await c.press(sold.id);
    const world = worldOver(c.runtime, '');
    assert.equal(
      (await world.read(TAKEN_BILL, documentId!)).values[
        field(`${TAKEN_BILL}_document_date`)
      ],
      today(),
    );
  });
});

test('hours and lines on one draft keep the day of its first press', async () => {
  const { authored } = timeBillingAuthored();
  const s = await timeBillingWorld(
    'bill-making-time',
    releaseOf(dated(authored)),
  );
  const dayOf = async (id: string) =>
    (await s.w.world.read(TIME_BILL, id)).values[
      field(`${TIME_BILL}_document_date`)
    ] ?? null;
  const bills = {
    hours: undefined,
    lines: `${JOB}_customer_bill_generate`,
  } as const;
  // Whichever makes the draft dates it, and the other one leaves that alone.
  for (const [at, [first, then]] of (
    [
      ['hours', 'lines'],
      ['lines', 'hours'],
    ] as const
  ).entries()) {
    const job = await s.job(`First ${first}`);
    await s.clocked(
      s.w.ben,
      JOB,
      job,
      `2025-02-${String(10 + at)}T16:00:00Z`,
      60,
    );
    await s.move(JOB, job, 'approve_time');
    const press = (what: 'hours' | 'lines') =>
      s.press(JOB, job, s.w.ana, bills[what]);
    const { documentId } = await press(first);
    assert.ok(documentId);
    const day = await dayOf(documentId);
    assert.ok(day, `the ${first} were billed without a day`);
    await s.invoke(`${TIME_BILL}_update`, {
      recordId: documentId,
      expectedRevision: await s.revisionOf(TIME_BILL, documentId),
      patch: { [field(`${TIME_BILL}_document_date`)]: '2025-02-20' },
    });
    assert.equal((await press(then)).documentId, documentId);
    assert.equal(await dayOf(documentId), '2025-02-20', `${first}, ${then}`);
  }
});
