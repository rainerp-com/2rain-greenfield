// postgres-suite: postgres-302 (estimate 260 s)
/**
 * COMPANY-RULES-1 slice 2 on PostgreSQL: the owner's example, pressed. A loader
 * that comes back with more than 250 hours goes to service, a stage in which it
 * cannot be booked, and its cleaning is charged, once, and billed. The person
 * reads what the rule asks for before the yes; what is done is that, or
 * nothing. Customer B beside it has no rule, and none of its answers changed.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY_RULE_SLOTS } from '../../packages/postgres-provider/src/company-rule-press.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { BILLABLE } from '../helpers/billable-fixture.js';
import {
  cleaningRule,
  HIRE,
  hireAuthored,
  hireDesign,
  HOURS,
  raiseOf,
  RETURNED_OP,
} from '../helpers/company-rule-fixture.js';
import {
  callOffRule,
  COLLECT_OP,
  customerAChanges,
  hirePresses,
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

test(
  'a person presses an action with a company rule, reads what it asks for, and exactly that is done, or nothing',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'company-rule-press',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const closing: (() => Promise<unknown>)[] = [];
        const customer = async (tenantSlug: string) => {
          const options = { databaseUrl, tenantSlug };
          const app = await startComposedApplication({ ...options, port: 0 });
          closing.push(() => app.close());
          const opened = await openCustomizeService(options);
          closing.push(() => opened.close());
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            await opened.service.activate(drafted.patchId);
          };
          const world = worldOver(
            app.runtime,
            String(connection.database),
            databaseUrl,
            tenantSlug,
          );
          const { tenantId } = app.runtime.identity;
          return {
            ship,
            world,
            tenantId,
            ...hirePresses(app.runtime as never, world, pool, tenantId),
          };
        };
        try {
          const a = await customer('rule-a');
          for (const change of customerAChanges()) await a.ship(change);
          await a.ship(rule());
          await a.ship(callOffRule());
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
              assert.match(shown.text, /150\.00/u, 'the amount is not shown');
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
                /Extra charge H-again \(Quantity 1\.00, Price 150\.00\) from an earlier press still stands\. Price is 150\.00 there and would be 175\.00 now\. No other one is made/u,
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
                /Cleaning rule \(Hours used 215\): nothing to add\. The rule does not ask for “Raise cleaning charge” now, but Extra charge H-less \(Quantity 1\.00, Price 150\.00\) from an earlier press still stands\. Open it to remove it\./u,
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
              const waiting = a.review(RETURNED_OP, id);
              const second = a.review(RETURNED_OP, id);
              await new Promise((resolve) => setTimeout(resolve, 700));
              const { rows } = await pool.query<{ open: number }>(
                `SELECT count(*)::int AS open FROM pg_stat_activity
                  WHERE datname=current_database() AND pid<>pg_backend_pid() AND xact_start IS NOT NULL`,
              );
              assert.equal(
                rows[0]!.open,
                0,
                'a waiting rule holds a transaction',
              );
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
              release();
              for (const one of [await waiting, await second]) {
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

          await t.test(
            'another company’s and another customer’s hire is not found; customer B’s own button still makes one and then refuses',
            async () => {
              const id = await hire('H-mine', '251');
              await assert.rejects(
                a.review(RETURNED_OP, id, randomUUID()),
                (error: Error) => !/H-mine/u.test(error.message),
              );
              const b = await customer('rule-b');
              await b.ship({
                kind: 'changeSet',
                patches: [
                  ...hireDesign(),
                  {
                    kind: 'addLinkedStep',
                    entity: HIRE,
                    action: 'Returned',
                    operation: raiseOf(hireAuthored()),
                  },
                ],
              });
              const own = await b.world.create('custom_hire', {
                name: 'B1',
                hours_used: '300',
                charge_quantity: '1',
                cleaning_price: '150',
                returned_on: '2026-12-23',
              });
              await assert.rejects(a.review(RETURNED_OP, own.recordId));
              const shown = await b.page(
                'custom_hire',
                RETURNED_OP,
                own.recordId,
              );
              assert.equal(shown.statusCode, 200, shown.html);
              assert.doesNotMatch(shown.text, /rule/iu);
              assert.ok((await shown.confirm()).statusCode < 400);
              assert.equal((await b.raised(own.recordId)).length, 1);
              const back = await b.world.read('custom_hire', own.recordId);
              await b.world.invoke('custom_hire_action_reopen', {
                recordId: own.recordId,
                expectedRevision: back.revision,
              });
              const refused = await b.page(
                'custom_hire',
                RETURNED_OP,
                own.recordId,
              );
              assert.equal(refused.statusCode, 422, refused.html);
              assert.match(refused.text, /already raised one/u);
              assert.equal(await b.stage('custom_hire', own.recordId), 'out');
              // And A's own button, pressed by itself, refuses as every other.
              const mine = await hire('H-button', '100');
              const button = async () =>
                world.invoke(RAISE_OP.split('operation.')[1]!, {
                  recordId: mine,
                  expectedRevision: (await world.read('custom_hire', mine))
                    .revision,
                });
              assert.equal((await button()).outcome, 'succeeded');
              await assert.rejects(button(), /already raised one/u);
            },
          );

          await t.test(
            'a calculation that changes the hours inside the press undoes everything and names the field',
            async () => {
              // Hours used is worked out from the stage: a meter read at the
              // end counts only once the hire is returned.
              await a.ship({
                kind: 'changeSet',
                patches: ['Hours entered', 'Hours at the end'].map((label) => ({
                  kind: 'addField',
                  entity: HIRE,
                  label,
                  type: 'decimal',
                  scale: 1,
                })),
              });
              const port = (key: string, type = 'integer') => ({
                key,
                label: key,
                type,
              });
              await a.ship({
                kind: 'saveLogicBlock',
                block: {
                  logicBlockId: 'hours-used',
                  label: 'Hours used',
                  description: 'The hours at the end, once the hire is back.',
                  inputs: [
                    port('stage', 'text'),
                    { ...port('entered'), optional: true },
                    { ...port('end'), optional: true },
                  ],
                  outputs: [port('hours')],
                  body: "return { hours: (input.stage.endsWith('_returned') ? input.end : input.entered) ?? 0 };",
                  examples: [
                    {
                      label: 'out',
                      input: { stage: 'x_out', entered: 2490, end: 2510 },
                      output: { hours: 2490 },
                    },
                    {
                      label: 'nothing yet',
                      input: { stage: 'x_out', entered: null, end: null },
                      output: { hours: 0 },
                    },
                  ],
                  uses: [
                    {
                      entityId: HIRE,
                      inputs: [
                        {
                          port: 'stage',
                          fieldId:
                            'northstar.app:derived_state_field.machine.custom_hire',
                        },
                        {
                          port: 'entered',
                          fieldId: f('hire_hours_entered'),
                          decimals: 1,
                        },
                        {
                          port: 'end',
                          fieldId: f('hire_hours_at_the_end'),
                          decimals: 1,
                        },
                      ],
                      sets: [
                        {
                          port: 'hours',
                          fieldId: HOURS,
                          when: 'always',
                          decimals: 1,
                        },
                      ],
                      guards: [],
                    },
                  ],
                },
              });
              const loader = await loaderOf('M');
              const id = await hire('H-meter', null, loader);
              await edit(id, { hours_entered: '249', hours_at_the_end: '251' });
              const shown = await press(id);
              assert.equal(shown.statusCode, 422, shown.html);
              assert.match(
                shown.text,
                /Hours used changed inside this action, and “Cleaning rule” had read the older value\. Nothing was done\./u,
              );
              await untouched(id, loader);
            },
          );
          const { rows } = await pool.query<{ size: string }>(
            'SELECT pg_database_size(current_database())::text AS size',
          );
          t.diagnostic('database bytes at the end: ' + rows[0]!.size);
        } finally {
          for (const close of closing.reverse()) await close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
