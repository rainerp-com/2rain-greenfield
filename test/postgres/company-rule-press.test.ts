// postgres-suite: postgres-593 (estimate 166 s)
/**
 * COMPANY-RULES-1 slice 2 on PostgreSQL: the owner's example, pressed. A loader
 * that comes back with more than 250 hours goes to service, a stage in which it
 * cannot be booked, and its cleaning is charged, once, and billed. The person
 * reads what the rule asks for before the yes; what is done is that, or
 * nothing. Customer B, who has no rule, is in `company-rule-release.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { Pool, PoolConfig } from 'pg';

import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import { COMPANY_RULE_SLOTS } from '../../packages/postgres-provider/src/company-rule-press.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { BILLABLE } from '../helpers/billable-fixture.js';
import { cleaningRule, RETURNED_OP } from '../helpers/company-rule-fixture.js';
import {
  bringBackRule,
  callOffRule,
  COLLECT_OP,
  customerARelease,
  hirePresses,
  hoursFromTheMeter,
  type Prepared,
  RAISE_OP,
} from '../helpers/company-rule-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const f = (local: string) => `northstar.app:field.custom_${local}`;
const CHANGED = /This record was changed\. Look again/u;
/** The example, and one figure at which the program never ends. */
const rule = () =>
  cleaningRule({
    block: {
      body: 'if (input.hours > 90000) { while (true) { /* never ends */ } } const over = input.hours > 2500; return { service: over, charge: over };',
    },
  });

/** Customers of one database, each with a finished application. */
function customersOf(connection: PoolConfig, pool: Pool) {
  const closing: (() => Promise<unknown>)[] = [];
  const customer = async (tenantSlug: string, compiled: unknown) => {
    const { user, host, port, database } = connection;
    const databaseUrl = `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
    const runtime = await openComposedApplicationRuntime({
      compiledApplication: compiled as never,
      databaseUrl,
      tenantSlug,
    });
    closing.push(() => runtime.close());
    const world = worldOver(runtime, String(database), databaseUrl, tenantSlug);
    const { tenantId } = runtime.identity;
    return {
      world,
      tenantId,
      ...hirePresses(runtime as never, world, pool, tenantId),
    };
  };
  return {
    customer,
    close: async () => {
      for (const one of closing.reverse()) await one();
    },
  };
}

test(
  'a person presses an action with a company rule, reads what it asks for, and exactly that is done, or nothing',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'company-rule-press',
      async ({ connection, pool }) => {
        const { customer, close } = customersOf(connection, pool);
        try {
          const a = await customer(
            'rule-a',
            customerARelease([rule(), callOffRule(), bringBackRule()]).compiled,
          );
          const { world } = a;
          const acme = (
            await world.invoke('custom_client_create', {
              recordId: randomUUID(),
              relations: {},
              values: { [f('client_name')]: 'Acme' },
            })
          ).readBack!.recordId;
          const loaderOf = async (name: string) =>
            (await world.create('custom_loader', { name: `Loader ${name}` }))
              .recordId;
          const hire = async (
            name: string,
            hours: string | null,
            loader: string | null = null,
          ) =>
            (
              await world.create(
                'custom_hire',
                {
                  name,
                  ...(hours === null ? {} : { hours_used: hours }),
                  charge_quantity: '1',
                  cleaning_price: '150',
                  returned_on: '2026-12-23',
                  currency: 'CAD',
                },
                { client: acme, ...(loader ? { loader } : {}) },
              )
            ).recordId;
          const edit = async (
            recordId: string,
            values: Record<string, string>,
          ) =>
            world.invoke('custom_hire_update', {
              recordId,
              expectedRevision: (await world.read('custom_hire', recordId))
                .revision,
              patch: Object.fromEntries(
                Object.entries(values).map(([key, value]) => [
                  f(`hire_${key}`),
                  value,
                ]),
              ),
            });
          const act = async (local: string, recordId: string, action: string) =>
            world.invoke(`${local}_action_${action}`, {
              recordId,
              expectedRevision: (await world.read(local, recordId)).revision,
            });
          const press = (recordId: string) =>
            a.page('custom_hire', RETURNED_OP, recordId);
          const untouched = async (hireId: string, loader: string | null) => {
            assert.equal(await a.stage('custom_hire', hireId), 'out');
            if (loader)
              assert.equal(await a.stage('custom_loader', loader), 'ready');
            assert.deepEqual(await a.raised(hireId), []);
          };
          const granted = (permission: string, on: boolean) =>
            pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'now()'}
                WHERE tenant_id=$1 AND permission_id=$2`,
              [a.tenantId, permission],
            );
          const mayMove =
            'northstar.app:permission.custom_loader_action_needs_service';

          await t.test(
            '249 and 250 hours add nothing; 251 hours move the loader and raise one charge of 150.00, all read before the yes',
            async () => {
              for (const hours of ['249', '250']) {
                const loader = await loaderOf(hours);
                const id = await hire(`H${hours}`, hours, loader);
                const shown = await press(id);
                assert.equal(shown.statusCode, 200, shown.html);
                assert.match(
                  shown.text,
                  new RegExp(
                    `Cleaning rule \\(Hours used ${hours}\\): nothing to add\\.`,
                    'u',
                  ),
                );
                assert.ok((await shown.confirm()).statusCode < 400);
                assert.deepEqual(
                  await a.raised(id),
                  [],
                  `${hours} hours were charged`,
                );
                assert.equal(await a.stage('custom_hire', id), 'returned');
                assert.equal(await a.stage('custom_loader', loader), 'ready');
                assert.deepEqual(
                  (await a.history(id)).map(({ outcome }) => outcome),
                  ['notProposed', 'notProposed'],
                );
              }
              const loader = await loaderOf('7');
              const id = await hire('H251', '251', loader);
              const shown = await press(id);
              assert.equal(shown.statusCode, 200, shown.html);
              assert.match(
                shown.text,
                /Cleaning rule \(Hours used 251\): asks for “Needs service” and “Raise cleaning charge”\./u,
              );
              assert.match(
                shown.text,
                /1\. This will also move Loader Loader 7 from Ready to In service/u,
              );
              assert.match(
                shown.text,
                /2\. This will also make a Extra charge from this hire/u,
              );
              assert.match(shown.html, /data-step-draft="[^"]*extra_charge"/u);
              assert.match(
                shown.text,
                /Quantity Price Charged on Currency To bill H251 1 150 /u,
                'the amount is not shown',
              );
              await untouched(id, loader);
              const done = await shown.confirm();
              assert.ok(done.statusCode < 400, done.html);
              assert.equal(await a.stage('custom_hire', id), 'returned');
              assert.equal(
                await a.stage('custom_loader', loader),
                'in_service',
              );
              const [charge, ...others] = await a.raised(id);
              assert.ok(charge && !others.length, 'not one charge');
              const { values } = await world.read(
                'custom_extra_charge',
                charge,
              );
              assert.deepEqual(
                [
                  values[f('extra_charge_quantity')],
                  values[f('extra_charge_price')],
                ],
                ['1.00', '150.00'],
              );
              // The hire does not keep it: it is put back by hand, and it can
              // be booked again.
              assert.equal(
                (await act('custom_loader', loader, 'service_done')).outcome,
                'succeeded',
              );

              // Billed by A's own button: one line of 150.00.
              const invoice = (
                await world.invoke('custom_invoice_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [f('invoice_name')]: 'December',
                    [f('invoice_currency')]: 'CAD',
                    [f('invoice_period_from')]: '2026-12-01',
                    [f('invoice_period_to')]: '2026-12-31',
                  },
                  relations: { [BILLABLE.invoiceClient]: acme },
                })
              ).readBack!;
              const collected = await world.invoke(
                COLLECT_OP.split('operation.')[1]!,
                {
                  recordId: invoice.recordId,
                  expectedRevision: invoice.revision,
                },
              );
              assert.equal(collected.outcome, 'succeeded');
              const lines = await world.list(
                'northstar.app:query.custom_invoice_lines_list',
              );
              assert.deepEqual(
                lines.map((line) => line.values[f('invoice_lines_amount')]),
                ['150.00'],
              );
            },
          );

          await t.test(
            'a step answered no asks for nothing: no loader and no right to move one, and the hire is returned',
            async () => {
              await granted(mayMove, false);
              const id = await hire('H-none', '249');
              const prepared = await a.review(RETURNED_OP, id);
              assert.ok(prepared.grant, JSON.stringify(prepared.review));
              const done = await a.confirm(RETURNED_OP, prepared);
              await granted(mayMove, true);
              assert.equal(done.outcome, 'done', JSON.stringify(done));
              assert.equal(await a.stage('custom_hire', id), 'returned');
            },
          );

          await t.test(
            'a step the person may not do stops everything, at the review and at the yes',
            async () => {
              const loader = await loaderOf('R');
              const id = await hire('H-right', '251', loader);
              const prepared = await a.review(RETURNED_OP, id);
              assert.ok(prepared.grant);
              await granted(mayMove, false);
              const late = await a.confirm(RETURNED_OP, prepared);
              const again = await a.review(RETURNED_OP, id);
              await granted(mayMove, true);
              assert.equal(
                late.outcome,
                'MODULE_LINKED_STEP_REFUSED:permission',
              );
              assert.equal(again.grant, undefined);
              assert.equal(again.review.moveLines?.[0]?.outcome, 'permission');
              await untouched(id, loader);
            },
          );

          await t.test(
            'hours changed after the review: refused in words, nothing done; two people get one charge',
            async () => {
              const loader = await loaderOf('C');
              const id = await hire('H-changed', '249', loader);
              const prepared = await a.review(RETURNED_OP, id);
              assert.ok(prepared.grant);
              await edit(id, { hours_used: '251' });
              const late = await a.confirm(RETURNED_OP, prepared);
              assert.equal(late.outcome, 'MODULE_LINKED_STEP_REFUSED:stale');
              assert.match(String(late.why), CHANGED);
              await untouched(id, loader);
              const both = [
                await a.review(RETURNED_OP, id),
                await a.review(RETURNED_OP, id),
              ];
              const answers = await Promise.all(
                both.map((one) => a.confirm(RETURNED_OP, one)),
              );
              const lost = answers.filter(({ outcome }) => outcome !== 'done');
              assert.equal(lost.length, 1, JSON.stringify(answers));
              assert.equal((await a.raised(id)).length, 1);
            },
          );

          await t.test(
            'the same press sent twice gives the first answer again and does nothing twice',
            async () => {
              const loader = await loaderOf('T');
              const id = await hire('H-twice', '251', loader);
              const prepared = await a.review(RETURNED_OP, id);
              const key = randomUUID();
              const [first, second] = [
                await a.confirm(RETURNED_OP, prepared, key),
                await a.confirm(RETURNED_OP, prepared, key),
              ];
              assert.equal(first.outcome, 'done', JSON.stringify(first));
              assert.deepEqual(second.result?.trust, first.result?.trust);
              assert.deepEqual(
                second.result?.capabilityResult,
                first.result?.capabilityResult,
              );
              assert.equal((await a.raised(id)).length, 1);
            },
          );

          await t.test(
            'returned again after a reopening: the charge that stands is told, with both amounts, and none is added',
            async () => {
              const loader = await loaderOf('A');
              const id = await hire('H-again', '251', loader);
              assert.ok((await (await press(id)).confirm()).statusCode < 400);
              const [charge] = await a.raised(id);
              const reopen = async () => {
                await act('custom_hire', id, 'reopen');
                if ((await a.stage('custom_loader', loader)) !== 'ready')
                  await act('custom_loader', loader, 'service_done');
              };
              await reopen();
              await edit(id, { cleaning_price: '175' });
              const again = await press(id);
              assert.equal(again.statusCode, 200, again.html);
              assert.match(
                again.text,
                /Extra charge H-again \(Quantity 1, Price 150\) from an earlier press still stands\. Price is 150 there and would be 175 now\. No other one is made/u,
              );
              assert.ok((await again.confirm()).statusCode < 400);
              assert.deepEqual(await a.raised(id), [charge], 'a second charge');
              assert.equal(
                await a.stage('custom_loader', loader),
                'in_service',
              );

              // It is gone at the yes: nothing happens, and the person looks again.
              await reopen();
              const prepared = await a.review(RETURNED_OP, id);
              assert.ok(prepared.grant);
              await world.invoke('custom_extra_charge_archive', {
                recordId: charge!,
                expectedRevision: (
                  await world.read('custom_extra_charge', charge!)
                ).revision,
              });
              const gone = await a.confirm(RETURNED_OP, prepared);
              assert.equal(gone.outcome, 'MODULE_LINKED_STEP_REFUSED:stale');
              assert.equal(await a.stage('custom_hire', id), 'out');
              assert.equal(await a.stage('custom_loader', loader), 'ready');

              // Hours corrected: the rule asks for none, and the page names the
              // one that stands and links to it.
              const other = await hire('H-less', '251', loader);
              assert.ok(
                (await (await press(other)).confirm()).statusCode < 400,
              );
              const [stands] = await a.raised(other);
              await act('custom_hire', other, 'reopen');
              await edit(other, { hours_used: '215' });
              const less = await press(other);
              assert.match(
                less.text,
                /Cleaning rule \(Hours used 215\): nothing to add\. The rule does not ask for “Raise cleaning charge” now, but Extra charge H-less \(Quantity 1, Price 150\) from an earlier press still stands\. Open it to remove it\./u,
              );
              assert.match(
                less.html,
                new RegExp(`data-rule-raised><a[^>]*record=${stands!}`, 'u'),
              );
              assert.ok((await less.confirm()).statusCode < 400);
              assert.deepEqual(await a.raised(other), [stands]);
            },
          );

          await t.test(
            'empty hours stop the action and name the field; an ordinary save never meets the rule',
            async () => {
              const loader = await loaderOf('E');
              const id = await hire('H-empty', null, loader);
              assert.equal(
                (await edit(id, { name: 'H-empty, saved' })).outcome,
                'succeeded',
              );
              const shown = await press(id);
              assert.equal(shown.statusCode, 422);
              assert.match(
                shown.text,
                /“Cleaning rule” reads Hours used, which needs a value\. Nothing was done\./u,
              );
              assert.doesNotMatch(shown.html, /confirmationGrant/u);
              await untouched(id, loader);
            },
          );

          await t.test(
            'a program that never ends is stopped: the person is told, may go on without its steps, and the history says so',
            async () => {
              const loader = await loaderOf('L');
              const id = await hire('H-loop', '9001', loader);
              const shown = await press(id);
              assert.equal(shown.statusCode, 200, shown.html);
              assert.match(
                shown.text,
                /Cleaning rule \(Hours used 9001\): not worked out\. The rule could not be worked out\. Its steps will not happen\./u,
              );
              assert.ok((await shown.confirm()).statusCode < 400);
              assert.equal(await a.stage('custom_hire', id), 'returned');
              assert.equal(await a.stage('custom_loader', loader), 'ready');
              assert.deepEqual(await a.raised(id), []);
              assert.deepEqual(
                (await a.history(id)).map(({ outcome }) => outcome),
                ['ruleFailed', 'ruleFailed'],
              );
            },
          );

          await t.test(
            'while a rule waits no connection is held and other saves go on; a hire changed meanwhile gets no yes; past the places the press says to try again',
            async () => {
              const id = await hire('H-wait', '249');
              const release = await COMPANY_RULE_SLOTS.acquire(a.tenantId);
              assert.ok(release);
              let waiting: Promise<Prepared>[] = [];
              try {
                waiting = [
                  a.review(RETURNED_OP, id),
                  a.review(RETURNED_OP, id),
                ];
                // A press waits 5 s for its turn. One that holds a transaction
                // holds it all that time; one still on its way there, on a
                // busy machine, is done with it long before.
                let open = 1;
                for (let ms = 700; open && ms <= 2_500; ms += 200) {
                  await new Promise((resolve) =>
                    setTimeout(resolve, ms === 700 ? 700 : 200),
                  );
                  const { rows } = await pool.query<{ open: number }>(
                    `SELECT count(*)::int AS open FROM pg_stat_activity
                    WHERE datname=current_database() AND pid<>pg_backend_pid() AND xact_start IS NOT NULL
                      AND backend_type='client backend'`,
                  );
                  open = rows[0]!.open;
                }
                assert.equal(open, 0, 'a waiting rule holds a transaction');
                const third = await a.review(RETURNED_OP, id);
                assert.match(
                  String((third.review.stopped as Error).message),
                  /still waiting for its turn\. Nothing was done\. Press again in a moment\./u,
                );
                assert.equal(third.grant, undefined);
                assert.equal(
                  (await edit(id, { hours_used: '251' })).outcome,
                  'succeeded',
                );
              } finally {
                release();
              }
              for (const one of await Promise.all(waiting)) {
                assert.equal(
                  one.grant,
                  undefined,
                  'a yes for hours the rule never read',
                );
                assert.match(
                  String((one.review.stopped as Error).message),
                  CHANGED,
                );
              }
              await untouched(id, null);
            },
          );

          await t.test(
            'a hire that is called off lets its loader go, also when the rule there asks for no move',
            async () => {
              const loader = await loaderOf('S');
              const id = await hire('H-site', '249', loader);
              const yes = async (action: string) => {
                const shown = await a.page(
                  'custom_hire',
                  `northstar.app:operation.custom_hire_action_${action}`,
                  id,
                );
                assert.equal(shown.statusCode, 200, shown.html);
                assert.ok((await shown.confirm()).statusCode < 400);
                return shown.text;
              };
              await yes('take_to_site');
              assert.equal(
                await a.stage('custom_loader', loader),
                'in_service',
              );
              // While the hire has it, nobody moves it on.
              await assert.rejects(
                act('custom_loader', loader, 'service_done'),
                /H-site/u,
              );
              assert.match(
                await yes('call_off'),
                /Call off rule \(Hours used 249\): nothing to add\./u,
              );
              assert.equal(await a.stage('custom_hire', id), 'called_off');
              await assert.doesNotReject(
                act('custom_loader', loader, 'service_done'),
                'the called off hire still has the loader',
              );
            },
          );

          /** Everything a press could have changed of these records. */
          const all = async (...records: (readonly [string, string])[]) =>
            JSON.stringify([
              await Promise.all(
                records.map(async ([local, recordId]) => {
                  const { revision, values } = await world.read(
                    local,
                    recordId,
                  );
                  return [revision, values];
                }),
              ),
              (
                await pool.query(
                  `SELECT (SELECT count(*) FROM platform.docgen_raised_records) AS raised,
                          (SELECT count(*) FROM platform.record_holds WHERE let_go_at IS NULL) AS held,
                          (SELECT count(*) FROM platform.booking_history) AS bookings,
                          (SELECT count(*) FROM platform.inventory_movement_facts) AS stock`,
                )
              ).rows,
            ]);
          const refusedWhole = async (
            id: string,
            loader: string,
            action: string,
            words: RegExp,
            what: string,
          ) => {
            const before = await all(
              ['custom_hire', id],
              ['custom_loader', loader],
            );
            const shown = await a.page('custom_hire', action, id);
            assert.doesNotMatch(shown.html, /confirmationGrant/u, what);
            assert.equal(shown.statusCode, 422, what);
            assert.match(shown.text, words);
            assert.equal(
              await all(['custom_hire', id], ['custom_loader', loader]),
              before,
            );
          };

          await t.test(
            'what a rule asks for is that very move or already done: a loader that stands anywhere else refuses the whole press',
            async () => {
              // On hire, where it can be booked: never “finish all the same”.
              const away = await loaderOf('away');
              await act('custom_loader', away, 'send_out');
              await refusedWhole(
                await hire('H-away', '251', away),
                away,
                RETURNED_OP,
                /A rule asks to move Loader Loader away from Ready to In service \(Needs service\), but it is On hire\. Nothing is done: bring it to Ready first/u,
                'a yes is offered although the loader would not go to service',
              );
              // In repair, from where another action leads into service.
              const broken = await loaderOf('broken');
              await act('custom_loader', broken, 'break_down');
              await refusedWhole(
                await hire('H-broken', '251', broken),
                broken,
                RETURNED_OP,
                /\(Needs service\), but it is In repair\. Nothing is done: bring it to Ready first/u,
                'a yes is offered for an action nobody approved',
              );
              // In service already: said, and the press goes on.
              const there = await loaderOf('there');
              await act('custom_loader', there, 'needs_service');
              const id = await hire('H-there', '251', there);
              const shown = await press(id);
              assert.equal(shown.statusCode, 200, shown.html);
              assert.match(
                shown.text,
                /Loader Loader there was already In service\. Confirming records that; it is not moved again\./u,
              );
              assert.ok((await shown.confirm()).statusCode < 400);
              assert.equal(await a.stage('custom_hire', id), 'returned');
              assert.equal(await a.stage('custom_loader', there), 'in_service');
              assert.equal((await a.raised(id)).length, 1);
              // Moved away between the reading and the yes.
              const late = await loaderOf('late');
              const other = await hire('H-late', '251', late);
              const prepared = await a.review(RETURNED_OP, other);
              assert.ok(prepared.grant);
              await act('custom_loader', late, 'send_out');
              const answer = await a.confirm(RETURNED_OP, prepared);
              assert.equal(answer.outcome, 'MODULE_LINKED_STEP_REFUSED:stale');
              assert.equal(await a.stage('custom_hire', other), 'out');
              assert.equal(await a.stage('custom_loader', late), 'on_hire');
              assert.deepEqual(await a.raised(other), []);
            },
          );

          await t.test(
            'a rule’s move lets go of a loader the hire has, and never moves one that another hire still has',
            async () => {
              const site = 'northstar.app:operation.custom_hire_action_';
              const onSite = async (name: string, loader: string) => {
                const id = await hire(name, '251', loader);
                const shown = await a.page(
                  'custom_hire',
                  `${site}take_to_site`,
                  id,
                );
                assert.ok((await shown.confirm()).statusCode < 400);
                return id;
              };
              const loader = await loaderOf('shared');
              const first = await onSite('H-first', loader);
              const second = await onSite('H-second', loader);
              await refusedWhole(
                first,
                loader,
                `${site}bring_back`,
                /A rule asks to move Loader Loader shared from In service to Ready \(Service done\), but it is In service, and Hire H-second still holds it\. Nothing is done: finish that first/u,
                'a yes is offered for a loader another hire still has',
              );
              await (
                await a.page('custom_hire', `${site}call_off`, second)
              ).confirm();
              const shown = await a.page(
                'custom_hire',
                `${site}bring_back`,
                first,
              );
              assert.equal(shown.statusCode, 200, shown.html);
              assert.ok((await shown.confirm()).statusCode < 400);
              assert.equal(await a.stage('custom_hire', first), 'returned');
              assert.equal(await a.stage('custom_loader', loader), 'ready');
              const { rows } = await pool.query<{ held: string }>(
                `SELECT count(*)::text AS held FROM platform.record_holds
                  WHERE tenant_id=$1 AND held_id=$2 AND let_go_at IS NULL`,
                [a.tenantId, loader],
              );
              assert.equal(rows[0]!.held, '0', 'the hire still has the loader');
            },
          );

          await t.test(
            'another company’s hire is not found, and the button pressed by itself refuses a second charge as before',
            async () => {
              const id = await hire('H-mine', '251');
              await assert.rejects(
                a.review(RETURNED_OP, id, randomUUID()),
                (error: Error) => !/H-mine/u.test(error.message),
              );
              const button = async () =>
                world.invoke(RAISE_OP.split('operation.')[1]!, {
                  recordId: id,
                  expectedRevision: (await world.read('custom_hire', id))
                    .revision,
                });
              assert.equal((await button()).outcome, 'succeeded');
              await assert.rejects(button(), /already raised one/u);
            },
          );

          const { rows } = await pool.query<{ size: string }>(
            'SELECT pg_database_size(current_database())::text AS size',
          );
          t.diagnostic('database bytes at the end: ' + rows[0]!.size);
        } finally {
          await close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'a calculation that changes the hours inside the press undoes everything and names the field',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'company-rule-inside',
      async ({ connection, pool }) => {
        const { customer, close } = customersOf(connection, pool);
        try {
          const c = await customer(
            'rule-c',
            customerARelease([...hoursFromTheMeter(), rule()]).compiled,
          );
          const { recordId: loader } = await c.world.create('custom_loader', {
            name: 'Loader M',
          });
          const { recordId: id } = await c.world.create(
            'custom_hire',
            {
              name: 'H-meter',
              hours_entered: '249',
              charge_quantity: '1',
              cleaning_price: '150',
              returned_on: '2026-12-23',
            },
            { loader },
          );
          // The same hours entered: a yes. More of them: undone, and named.
          const enter = (hours: string) =>
            c.review(RETURNED_OP, id, COMPANY, {
              [f('hire_hours_at_the_end')]: hours,
            });
          const same = await enter('249');
          assert.ok(same.grant, String(same.review.stopped));
          const more = await enter('251');
          assert.equal(
            more.grant,
            undefined,
            'a yes for hours the action itself made',
          );
          assert.equal(
            (more.review.stopped as Error).message,
            'Hours used changed inside this action, and “Cleaning rule” had read the older value. Nothing was done. Ask whoever manages Customize to change the rule or the calculation of Hours used.',
          );
          assert.equal(await c.stage('custom_hire', id), 'out');
          assert.equal(await c.stage('custom_loader', loader), 'ready');
          assert.deepEqual(await c.raised(id), []);
        } finally {
          await close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
