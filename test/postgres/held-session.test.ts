// postgres-suite: postgres-371 (estimate 158 s)
/**
 * HELD-SESSION-2: a signed-in person's write holds their session row until it
 * ends. Every question the write asks meanwhile -- may this person override
 * the price, read the linked record, the total, the unit -- is decided on the
 * connection that holds the row, so the page never waits for itself.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  heldSessionApplication,
  signedIn,
} from '../helpers/held-session-fixture.js';
import { COMPANY } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { LINK, o, v } from '../helpers/filtered-aggregates-fixture.js';
import { field, fill } from '../helpers/line-fill-fixture.js';
import { cut } from '../helpers/measured-entry-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const code = (expected: string) => (error: unknown) => {
  assert.equal((error as { code?: unknown }).code, expected, String(error));
  return true;
};
/** Wait for a fact the database reports, at most fifteen seconds. */
async function until(fact: () => Promise<boolean>): Promise<void> {
  const end = performance.now() + 15_000;
  while (!(await fact())) {
    assert.ok(performance.now() < end, 'the awaited fact never came');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

test(
  "a signed-in person's save never waits for the session row it holds",
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'held-session',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = heldSessionApplication();
        const client = await pool.connect();
        try {
          await runMigrations(client, await loadMigrations('db/migrations'));
        } finally {
          client.release();
        }
        await provisionLocalDemoAuthorization(
          pool,
          (await ensureScope(pool, 'held-session', 'production')).runtime,
          releasePolicyBindings(
            parseCompiledApplication(compiledApplication).application
              .normalizedDefinitionBytes,
            true,
          ),
        );
        const runtime = await startRuntime(databaseUrl, 'held-session', {
          compiledApplication,
        });
        const staff = await signedIn(
          pool,
          runtime,
          databaseUrl,
          String(connection.database),
        );
        const save = (
          what: string,
          operation: string,
          input: ImmutableJsonValue,
        ) => staff.settled(what, staff.world.invoke(operation, input));
        const custom = async (
          local: string,
          values: Record<string, string>,
          relations: Record<string, string> = {},
          scoped = true,
        ) => {
          const result = await save(local, `custom_${local}_create`, {
            recordId: randomUUID(),
            ...(scoped ? { legalEntityId: COMPANY } : {}),
            values,
            relations,
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          return result.readBack!;
        };
        const standard = async (
          local: string,
          values: Record<string, string>,
          relations: Record<string, string> = {},
          scoped = false,
        ) => {
          const named = (kind: string, given: Record<string, string>) =>
            Object.fromEntries(
              Object.entries(given).map(([name, value]) => [
                `${NS}:${kind}.${local}_${name}`,
                value,
              ]),
            );
          const result = await save(local, `${local}_create`, {
            recordId: randomUUID(),
            ...(scoped ? { legalEntityId: COMPANY } : {}),
            values: named('field', values),
            relations: named('relation', relations),
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          return result.readBack!;
        };
        const override = (allowed: boolean) =>
          pool.query(
            `UPDATE platform.current_policy_permission_grants
                SET revoked_at = CASE WHEN $2 THEN NULL ELSE transaction_timestamp() END
              WHERE permission_id = $1`,
            [`${NS}:permission.price_override`, allowed],
          );
        let typePrice!: (number: string, price: string) => Promise<unknown>;
        try {
          await t.test('typing a price over a looked-up price', async () => {
            const party = await standard('party', {
              number: 'C-1',
              name: 'Customer',
            });
            await standard(
              'party_role',
              {
                kind: `${NS}:option.customer`,
                status: `${NS}:option.active`,
              },
              { party: party.recordId },
            );
            const item = await standard('item', {
              sku: 'STEEL',
              name: 'Steel',
              base_unit: 'EA',
              price_cad: '12.5',
            });
            const order = await standard(
              'sales_order',
              {
                customer_party_id: party.recordId,
                order_date: new Date().toISOString(),
                currency: 'CAD',
                ship_to_name: 'Dock',
                ship_to_street: '1 Main St',
                ship_to_city: 'Calgary',
                ship_to_region: 'AB',
                ship_to_postal_code: 'T2P 0A1',
                ship_to_country: 'Canada',
              },
              {},
              true,
            );
            const line = (number: string, price: string) =>
              save('typing a price', 'sales_order_line_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [`${NS}:field.sales_order_line_item_id`]: item.recordId,
                  [`${NS}:field.sales_order_line_unit_id`]: 'EA',
                  [`${NS}:field.sales_order_line_line_number`]: number,
                  [`${NS}:field.sales_order_line_ordered_quantity`]: '4',
                  [`${NS}:field.sales_order_line_unit_price`]: price,
                },
                relations: {
                  [`${NS}:relation.sales_order_line_order`]: order.recordId,
                },
              });
            typePrice = line;
            const typed = await line('1', '13');
            assert.equal(
              typed.readBack!.values[
                `${NS}:field.sales_order_line_price_basis`
              ],
              'override',
            );
            assert.ok((await override(false)).rowCount);
            await assert.rejects(
              line('2', '13'),
              code('MODULE_RESOLVED_OVERRIDE_DENIED'),
              'a price was typed without the permission',
            );
            await override(true);
          });

          const pattern = await custom('pattern', {
            [field('pattern_name')]: 'Pattern',
            [field('pattern_batch')]: '4',
          });
          await custom(
            'pattern_lines',
            {
              [field('pattern_lines_note')]: 'Strip',
              [field('pattern_lines_amount')]: '2.5',
              [field('pattern_lines_line_number')]: '1',
            },
            { [fill.sourceLines]: pattern.recordId },
          );
          await t.test(
            'filling lines whose rule reads a linked record',
            async () => {
              const sheet = await custom(
                'sheet',
                {
                  [field('sheet_name')]: 'Sheet',
                  [field('sheet_ordered')]: '9',
                },
                { [fill.sourceLink]: pattern.recordId },
              );
              const preview = await staff.settled(
                'the fill preview',
                staff.world.runtime.entry.run({ headers: {} }, (view) =>
                  runtime.operationGateway.previewLineFill(
                    view,
                    fill.id,
                    sheet.recordId,
                  ),
                ),
              );
              const filled = await save(
                'filling lines',
                'custom_sheet_fill',
                preview.input,
              );
              assert.equal(filled.outcome, 'succeeded');
              assert.equal(
                (filled.capabilityResult as { lines: string[] }).lines.length,
                1,
              );
            },
          );
          await t.test('a rule that reads a total', async () => {
            const order = await custom('work_order', {
              [o('name')]: 'Frame',
              [o('start')]: '2026-03-10',
              [o('hour_limit')]: '100',
            });
            await custom(
              'visit',
              {
                [v('status')]: 'Open',
                [v('hours')]: '5',
                [v('visit_date')]: '2026-03-05',
              },
              { [LINK]: order.recordId },
            );
            const limit = (hours: string) =>
              save('a rule over a total', 'custom_work_order_update', {
                recordId: order.recordId,
                expectedRevision: 1,
                patch: { [o('hour_limit')]: hours },
              });
            await assert.rejects(limit('4'), code('MODULE_VALIDATION_REFUSED'));
            assert.equal((await limit('5')).outcome, 'succeeded');
          });
          await t.test('a quantity entered in a unit', async () => {
            const { unit, owner } = cut;
            await custom(
              'measure',
              {
                [unit.codeId]: 'EA',
                [unit.labelId]: 'Each',
                [unit.placesId]: '0',
              },
              {},
              false,
            );
            const spec = await custom('specification', {
              [`${NS}:field.custom_specification_name`]: 'Fitting',
              [owner!.baseCodeId]: 'EA',
            });
            const ticket = await custom(
              'cut_ticket',
              {
                [`${NS}:field.custom_cut_ticket_name`]: 'Trial',
                [cut.enteredCodeId]: 'EA',
                [cut.enteredFieldId]: '2',
              },
              { [owner!.relationId]: spec.recordId },
            );
            assert.match(String(ticket.values[cut.fieldId]), /^2(\.0+)?$/u);
          });
          await t.test(
            'a session that ends while the save waits decides nothing',
            async () => {
              const lines = async () =>
                (
                  await pool.query<{ n: number }>(
                    `SELECT count(*)::int AS n FROM platform.semantic_operation_receipts
                      WHERE action_id = $1`,
                    [`${NS}:operation.sales_order_line_create`],
                  )
                ).rows[0]!.n;
              const before = await lines();
              const clock = async (sql: string) =>
                (await pool.query<{ yes: boolean }>(sql)).rows[0]!.yes;
              await pool.query(
                `UPDATE platform.staff_sessions
                    SET absolute_deadline = clock_timestamp() + interval '4 seconds'`,
              );
              // The save checks the session, then waits here for the policy
              // epoch, before it asks whether the price may be typed.
              const blocker = await pool.connect();
              try {
                await blocker.query('BEGIN');
                await blocker.query(
                  'SELECT 1 FROM platform.current_policy_epochs FOR UPDATE',
                );
                const saving = typePrice('3', '13').then(
                  () => 'saved',
                  (error: unknown) => error,
                );
                await until(() =>
                  clock(
                    `SELECT EXISTS(SELECT 1 FROM pg_stat_activity
                      WHERE datname = current_database() AND wait_event_type = 'Lock'
                        AND query LIKE '%lock_current_policy_epoch%') AS yes`,
                  ),
                );
                // Its row is held: nobody can end the session under the save.
                const revoker = await pool.connect();
                try {
                  await revoker.query("SET lock_timeout = '300ms'");
                  await assert.rejects(
                    revoker.query(
                      'UPDATE platform.staff_sessions SET revoked_at = now()',
                    ),
                    { code: '55P03' },
                  );
                } finally {
                  await revoker.query('RESET lock_timeout');
                  revoker.release();
                }
                await until(() =>
                  clock(
                    `SELECT bool_and(clock_timestamp() > absolute_deadline) AS yes
                       FROM platform.staff_sessions`,
                  ),
                );
                await blocker.query('ROLLBACK');
                assert.match(
                  String(await saving),
                  /staff session expired/u,
                  'an expired session still decided inside its save',
                );
                assert.equal(await lines(), before);
              } finally {
                await blocker.query('ROLLBACK');
                blocker.release();
              }
              await pool.query(
                `UPDATE platform.staff_sessions SET revoked_at = now(),
                        absolute_deadline = now() + interval '11 hours'`,
              );
              await assert.rejects(
                typePrice('4', '13'),
                /staff session (?:required|expired)/u,
              );
            },
          );
        } finally {
          await staff.close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
