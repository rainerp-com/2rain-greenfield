// postgres-suite: postgres-785 (estimate 240 s)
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
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  billDayButtons,
  draftBillDay,
} from '../../packages/customization/src/bill-day.js';
import {
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { DOCGEN_FACTORY } from '../../packages/postgres-provider/src/docgen-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver, type AgentWorld } from '../agent/agent-world.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { withConfigWorld } from '../helpers/config-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { entity, field, N, relation } from '../helpers/proof-names.js';
import {
  BILL,
  ORDER,
  SECTION,
  TRADES,
  work,
} from '../helpers/ready-lines-fixture.js';
import { pageOf } from '../helpers/record-task-page.js';
import { BILL as TAKEN_BILL } from '../helpers/taken-billing-fixture.js';
import {
  recorded,
  takenOrderChange,
} from '../helpers/taken-billing-fixture.js';
import { withTakenBilling } from '../helpers/taken-billing-world.js';
import {
  composeSteps,
  initialOf,
  link,
  set,
  type Step,
} from '../helpers/three-in-one-setup.js';
import {
  BILL as TIME_BILL,
  JOB,
  releaseOf,
  timeBillingAuthored,
} from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DAY = field(`${BILL}_document_date`);
const BATCH = 'custom_batches';
/** A record whose lines each name the customer they are billed to. */
const EACH: readonly Step[] = [
  {
    name: 'Batches, each line for somebody',
    draft: () =>
      set([
        ...work('Batches', BATCH),
        link(entity(`${BATCH}_lines`), 'Meant for', entity('party')),
      ]),
  },
  {
    name: 'Bill each customer',
    draft: (authored) => {
      const offers = lineBillingTargets(authored).filter(
        (one) =>
          one.document === entity(BILL) &&
          one.customer === relation(`${BATCH}_lines_meant_for`),
      );
      assert.equal(offers.length, 1);
      return draftLineBilling(
        offers,
        lineBillingKey(offers[0]!),
        'Bill each customer',
      ).member;
    },
  },
];
/** What the clock of the company says today. */
const today = (
  timeZone: string = COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());

const amountOf = (line: Row): string =>
  String(line[field(`${BILL}_lines_amount`)]);

/** A later billing press must succeed, keep the same draft, and keep its date. */
async function joinsKeepingDay(
  press: () => Promise<string | null | undefined>,
  draft: string,
  dayOf: (id: string) => Promise<unknown>,
  day: string | null,
  words: string,
) {
  let joined: string | null | undefined;
  await assert.doesNotReject(async () => {
    joined = await press();
  }, words);
  assert.equal(joined, draft, words);
  assert.equal(await dayOf(draft), day, words);
}

/** What a person of one customer makes, presses and reads. */
function desk(
  world: AgentWorld,
  runtime: AgentWorld['runtime'],
  buttonOf: (type: string) => string,
) {
  let last = 0;
  const customer = async () => {
    const party = randomUUID();
    await world.invoke('party_create', {
      recordId: party,
      values: {
        [field('party_number')]: `C-${party.slice(0, 8)}`,
        [field('party_name')]: 'Birch Dairy',
      },
      relations: {},
    });
    return party;
  };
  const record = async (type: string, ...agreed: string[]) => {
    const party = await customer();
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
            {
              parent: recordId,
              ...(type === BATCH && { meant_for: await customer() }),
            },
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
  /** The bills that came while something was done. */
  const made = async (doing: () => Promise<unknown>) => {
    const ids = async () =>
      (await world.list(`${N}query.${BILL}_list`)).map((one) => one.recordId);
    const before = new Set(await ids());
    await doing();
    return (await ids()).filter((id) => !before.has(id));
  };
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
  return { record, bill, dayOf, made, type, issue, said };
}

test('a live app, and the customer beside it', { timeout: 900_000 }, (t) => {
  const made = composeSteps([...TRADES, ...EACH]);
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

      /** What another day of work would have left there. */
      const given = async (text: string, values: unknown[]) => {
        const client = await w.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(text, values);
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };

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
          assert.deepEqual(
            await d.made(() =>
              assert.rejects(d.bill(same), /Nothing new to bill/u),
            ),
            [],
          );
        },
      );

      await t.test('the page: one press, and nobody is asked', async () => {
        const asked = async (type: string) => {
          const { recordId } = await d.record(type, '30.1');
          const page = pageOf(w.world, type, recordId);
          // Opened, and reviewed with nothing filled in.
          const html =
            (await page.post('bill_generate')) +
            (await page.post('bill_generate', { taskStage: 'prepare' }));
          const preparedId = /name="preparedId" value="([^"]+)"/u.exec(html);
          assert.ok(preparedId, html.slice(0, 3000));
          // No box for a day: with the choice as without it.
          assert.doesNotMatch(
            html,
            /<(?:input|select)[^>]*(?:type="date"|document_date)/u,
          );
          let said = '';
          const [id, ...more] = await d.made(async () => {
            said = await page.post('bill_generate', {
              taskStage: 'confirm',
              preparedId: preparedId[1]!,
            });
          });
          assert.ok(id, said.slice(0, 3000));
          assert.deepEqual(more, []);
          return d.dayOf(id);
        };
        assert.equal(await asked(ORDER), today());
        assert.equal(await asked(BATCH), null);
      });

      await t.test('who may not press the button makes no bill', async () => {
        const { recordId } = await d.record(ORDER, '6');
        const input = {
          recordId,
          expectedRevision: (await w.world.read(ORDER, recordId)).revision,
        };
        const operationId = `${N}operation.${operation(ORDER)}`;
        const press = (who: string) =>
          w.people.get(who)!((view) =>
            w.runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant:
                  w.runtime.operationMediation.issueConfirmationGrant(
                    view,
                    operationId,
                    input,
                  ),
              },
              w.runtime.operationMediation.issueInvocation(view, 'UI', COMPANY),
            ),
          ).then(
            ({ outcome }) => outcome,
            ({ code }: { code?: string }) => code,
          );
        const without = await d.made(async () =>
          assert.equal(
            await press('somebody with the role “Mechanic/Driver”'),
            'SEMANTIC_OPERATION_POLICY_DENIED',
          ),
        );
        assert.deepEqual(without, []);
        // The same press of somebody who may: it was the right that stopped it.
        const [id] = await d.made(async () =>
          assert.equal(await press('the owner'), 'succeeded'),
        );
        assert.equal(await d.dayOf(id!), today());
      });

      await t.test(
        'a period that is closed: refused, and no other day is taken',
        async () => {
          const close = (through: string | null) =>
            given(
              'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
              [COMPANY, through],
            );
          const late = await d.record(ORDER, '44');
          const id = await d.bill(late);
          // Made in a month that was closed since.
          await d.type(id, '2026-01-05');
          await close('2026-01-31');
          try {
            await w.world.create(
              `${ORDER}_lines`,
              { line_number: '2', what: 'Later', agreed: '1' },
              { parent: late.recordId },
            );
            // One more line joins the draft, which keeps the day that it has.
            await joinsKeepingDay(
              () => d.bill(late),
              id,
              d.dayOf,
              '2026-01-05',
              'a later line joins the draft without changing its closed-period date',
            );
            assert.match(String(await d.issue(id)), /closed/iu);
            assert.deepEqual(await books(id), []);
            // And the day of the press is no way past a closed period either.
            await close(today());
            const now = await d.bill(await d.record(ORDER, '45'));
            assert.equal(await d.dayOf(now), today());
            assert.match(String(await d.issue(now)), /closed/iu);
            assert.deepEqual(await books(now), []);
          } finally {
            await close(null);
          }
        },
      );

      await t.test('a customer of each line: a draft for each', async () => {
        const each = async (ask: null | string) => {
          const of = await d.record(BATCH, '350', '250.05');
          const ids = await d.made(() => d.bill(of).catch(() => undefined));
          assert.equal(ids.length, 2);
          for (const id of ids) assert.equal(await d.dayOf(id), ask);
          const amounts = [];
          for (const id of ids)
            amounts.push(...(await d.said(id)).lines.map(amountOf));
          assert.deepEqual(amounts.sort(), ['250.05', '350.00']);
          return { of, ids };
        };
        await each(null);
        await w.publish(choose(BATCH, 'press'));
        const { of, ids } = await each(today());
        // Pressed again: nothing new, for neither of them.
        assert.deepEqual(
          await d.made(() =>
            assert.rejects(d.bill(of), /Nothing new to bill/u),
          ),
          [],
        );
        for (const id of ids) assert.equal(await d.issue(id), null);
      });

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
          await joinsKeepingDay(
            () => d.bill(part, shares('40')),
            first,
            d.dayOf,
            null,
            'a later share joins the draft without changing its date',
          );
          await d.type(first, '2026-01-05');
          await joinsKeepingDay(
            () => d.bill(part, shares('50')),
            first,
            d.dayOf,
            '2026-01-05',
            'a later share joins the draft without changing its date',
          );
          const next = await d.record(SECTION, '80');
          const id = await d.bill(next, {
            shares: [{ lineId: next.lines[0], upTo: '25' }],
          });
          assert.equal(await d.dayOf(id), today());
        },
      );

      await t.test('the day is the one of its own company', async () => {
        // One of the two is another day than that of these tests, and than that
        // of the other one, whatever the hour.
        for (const [at, zone] of [
          'Pacific/Kiritimati',
          'Pacific/Pago_Pago',
        ].entries()) {
          const company = randomUUID();
          await w.world.invoke('legal_entity_create', {
            recordId: company,
            values: {
              [field('legal_entity_name')]: `Southfield ${String(at)}`,
              [field('legal_entity_code')]: `SF${String(at)}`,
              [field('legal_entity_is_default')]: false,
              [field('legal_entity_status')]:
                `${N}option.legal_entity_status_active`,
            },
            relations: {},
          });
          await given(
            `WITH own AS (INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id)
               SELECT gen_random_uuid(),c.tenant_id,c.environment_id,$1 FROM platform.ledger_companies c WHERE c.company_id=$2
               RETURNING tenant_id,calendar_id)
             INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary)
             SELECT tenant_id,calendar_id,1,'-infinity',$3,'00:00' FROM own`,
            [company, COMPANY, zone],
          );
          const there = desk(
            worldOver(w.runtime, '', '', undefined, company),
            w.runtime,
            operation,
          );
          const id = await there.bill(await there.record(ORDER, '9'));
          assert.equal(await there.dayOf(id), today(zone), zone);
          // The company beside it still has its own.
          const ours = await d.bill(await d.record(ORDER, '9'));
          assert.equal(await d.dayOf(ours), today());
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

/** The clock is supplied at composition, never by a request. Only the first
 * reading of a chosen press is before the boundary; all subsequent readings
 * are after it. A 04:00 boundary distinguishes the business day from UTC day. */
test(
  'one press owns one company day across its boundary',
  { timeout: 900_000 },
  async () => {
    const steps = [
      ...TRADES,
      ...EACH,
      ...[ORDER, BATCH].map((type): Step => ({
        name: 'Choose the press day for ' + type,
        draft: (authored) => {
          const options = billDayButtons(authored).filter(
            ({ source }) => source === entity(type),
          );
          assert.equal(options.length, 1);
          return draftBillDay(options, {
            button: options[0]!.button,
            day: 'press',
          });
        },
      })),
    ];
    const made = composeSteps(steps);
    const { compiled } = initialOf(made);
    const operation = (type: string) =>
      (
        made.authored.documentGenerations as {
          sourceEntityId: string;
          operationId: string;
        }[]
      )
        .find((one) => one.sourceEntityId === entity(type))!
        .operationId.slice(`${N}operation.`.length);
    const before = '2026-03-04T03:59:59.999Z';
    const boundary = '2026-03-04T04:00:00.000Z';
    const after = '2026-03-04T04:00:00.001Z';
    let next = after;
    const sample = () => {
      const at = next;
      next = after;
      return at;
    };
    await withEphemeralPostgres(
      'bill-making-press-boundary',
      async ({ connection, pool }) => {
        const runtime = await createComposedApplicationRuntime({
          compiledApplication: compiled,
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'bill-making-press-boundary',
          migrationsDirectory,
          inventoryScopeProvisioning: {
            ...COMPOSED_APPLICATION_INVENTORY_SCOPE,
            timeZone: 'Etc/UTC',
            businessDayBoundary: '04:00:00',
          },
          localDemoIdentity: true,
          queryPolicyNarrowing: 'none',
          capabilityOperationExecutorFactories:
            CAPABILITY_EXECUTOR_FACTORIES.map((factory) =>
              factory.capabilityId === DOCGEN_FACTORY.capabilityId
                ? {
                    ...factory,
                    create: (context) =>
                      factory.create({ ...context, currentInstant: sample }),
                  }
                : factory,
            ),
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const d = desk(world, runtime, operation);
          const scope = await runtime.entry.run(MANAGER, async (view) => [
            view.tenantId,
            view.environmentId,
            COMPANY,
          ]);
          await pool.query(
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01') ON CONFLICT DO NOTHING",
            scope,
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
            scope,
          );
          for (const [code, role] of [
            ['1100', 'receivable'],
            ['4000', 'revenue'],
          ]) {
            await pool.query(
              `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
           SELECT $1,$2,$3,gen_random_uuid(),$4,$5,true,$4
            WHERE NOT EXISTS (SELECT FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id,kind_role_id)=($1,$2,$3,$5))`,
              [...scope, code, 'northstar.ledger:role.' + role],
            );
          }
          const claimedDays = async (ids: readonly string[]) =>
            (
              await pool.query<{ day: string }>(
                `SELECT earned_through::text AS day
             FROM platform.open_item_supplied_lines
            WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
              AND item_id=ANY($4::uuid[]) AND released_at IS NULL
            ORDER BY earned_through`,
                [...scope, ids],
              )
            ).rows.map(({ day }) => day);

          // The new clock is not an instruction to date a button that was not
          // chosen. Its date is still empty, exactly as before.
          const share = await d.record(SECTION, '100');
          next = before;
          const unchosen = await d.bill(share, {
            shares: [{ lineId: share.lines[0], upTo: '50' }],
          });
          assert.equal(
            await d.dayOf(unchosen),
            null,
            'unchosen press has no date',
          );

          // Each customer's draft is dated from the same instant. Both lines'
          // earned dates are that business day, even though later clock readings
          // already belong to the following business day.
          const batch = await d.record(BATCH, '25.01', '12.03');
          next = before;
          const ids = await d.made(() => d.bill(batch));
          assert.equal(ids.length, 2);
          for (const id of ids)
            assert.equal(
              await d.dayOf(id),
              '2026-03-03',
              'both customer drafts share the press day',
            );
          assert.deepEqual(
            await claimedDays(ids),
            ['2026-03-03', '2026-03-03'],
            'each customer claim shares the press day',
          );
          for (const id of ids) assert.equal(await d.issue(id), null);

          // At the exact instant of the boundary, the new date is the new
          // civil day. It is not one microsecond before, as an exclusive period
          // end is. A stock or time period still uses its existing basis.
          const order = await d.record(ORDER, '5', '6');
          next = boundary;
          const id = await d.bill(order);
          assert.equal(await d.dayOf(id), '2026-03-04');
          assert.deepEqual(
            await claimedDays([id]),
            ['2026-03-04', '2026-03-04'],
            'the earning day is the same civil day as the chosen press',
          );
          assert.equal(await d.issue(id), null);

          // A later press may add a line to a draft with an older date, but must
          // not silently re-date it or the line already on it.
          const open = await d.record(ORDER, '7');
          next = before;
          const draft = await d.bill(open);
          await world.create(
            `${ORDER}_lines`,
            { line_number: '2', what: 'Later', agreed: '8' },
            { parent: open.recordId },
          );
          next = after;
          await joinsKeepingDay(
            () => d.bill(open),
            draft,
            d.dayOf,
            '2026-03-03',
            'a later press joins the draft without changing the first press day',
          );
          assert.deepEqual(await claimedDays([draft]), [
            '2026-03-03',
            '2026-03-04',
          ]);
          assert.match(String(await d.issue(draft)), /unearnedSuppliedLine/u);
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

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
    await joinsKeepingDay(
      async () => (await press(then)).documentId,
      documentId,
      dayOf,
      '2025-02-20',
      `a later billing source joins the draft without changing its typed date: ${first}, ${then}`,
    );
  }
});
