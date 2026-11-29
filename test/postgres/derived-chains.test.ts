/**
 * X12-DERIVED-CHAINS on PostgreSQL: a tenant document whose line amount,
 * line allowance and line net each read the one before (stored, in
 * dependency order), whose header subtotal sums the nets, and whose header
 * total adds freight to the subtotal on read. The declaring release is
 * installed, so release verification runs on the chain. Each assertion names
 * the check whose removal reds it (test/evidence/X12-DERIVED-CHAINS.expected-red.json).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { registeredSemanticQueryFromPinnedView } from '../../packages/runtime/src/semantic-query-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  chainAuthored,
  chainPatchedAuthored,
  DRAFTED_CHAIN,
  FREIGHT,
  GRAND_TOTAL,
  LINE_AMOUNT,
  LINE_DISCOUNT,
  LINE_NET,
  SUBTOTAL,
} from '../helpers/derived-chains-fixture.js';
import {
  h,
  l,
  NS,
  PARENT,
  rentalApplication,
} from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const canonical = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;

test(
  'X12 chain: line amount -> allowance -> net -> subtotal -> total, each recomputed once from the new input, and the total withheld with its subtotal',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'derived-chains',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Installing runs release verification on the chained release.
        const runtime = await startRuntime(databaseUrl, 'derived-chains', {
          compiledApplication: rentalApplication(chainAuthored()),
        }).catch((error: unknown) =>
          assert.fail(
            `the chained release failed to install: ${String(
              (error as { code?: string }).code,
            )} ${(error as Error).message}`,
          ),
        );
        try {
          const world = worldOver(runtime, String(connection.database));
          const created = await world.invoke('custom_rental_contract_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [h('name')]: 'Spring hire',
              [h('currency')]: 'USD',
              [FREIGHT]: '5',
            },
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          const header = created.readBack!;
          let number = 0;
          const line = async (values: Record<string, string>) => {
            const result = await world.invoke(
              'custom_rental_contract_lines_create',
              {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [l('line_number')]: String(++number),
                  [l('item')]: 'Excavator',
                  ...Object.fromEntries(
                    Object.entries(values).map(([k, v]) => [l(k), v]),
                  ),
                },
                relations: { [PARENT]: header.recordId },
              },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const get = (local: string, recordId: string) =>
            world.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                world.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: `${NS}:query.${local}_get`,
                  arguments: {
                    recordId,
                    [`${NS}:parameter.${local}_get_legal_entity_scope`]:
                      COMPANY,
                  },
                }),
            );
          const read = async (local: string, recordId: string) => {
            const result = await get(local, recordId);
            assert.equal(result.records.length, 1, JSON.stringify(result));
            return result.records[0]!;
          };
          const chainOf = async (recordId: string) => {
            const values = (
              await read('custom_rental_contract_lines', recordId)
            ).values;
            return [LINE_AMOUNT, LINE_DISCOUNT, LINE_NET].map((id) =>
              canonical(values[id]),
            );
          };
          const totals = async () => {
            const values = (
              await read('custom_rental_contract', header.recordId)
            ).values;
            return [
              canonical(values[SUBTOTAL]),
              canonical(values[GRAND_TOTAL]),
            ];
          };

          // Create: 1.5 x 0.33 = 0.495 stores 0.50; 12.5% of the STORED 0.50
          // is 0.0625, stored 0.06; net 0.44 (exact through the chain: 0.43).
          const first = await line({
            days: '1.5',
            daily_rate: '0.33',
            discount: '12.5',
          });
          assert.deepEqual(
            await chainOf(first.recordId),
            ['0.5', '0.06', '0.44'],
            'a line create did not derive its chain in dependency order',
          );
          const second = await line({
            days: '2',
            daily_rate: '10',
            discount: '10',
          });
          assert.deepEqual(await chainOf(second.recordId), ['20', '2', '18']);
          assert.deepEqual(
            await totals(),
            ['18.44', '23.44'],
            'the header total did not read the subtotal and freight',
          );

          // A days-only update: every dependent recomputes from the NEW
          // amount, in one UPDATE (one revision bump).
          const updated = await world.invoke(
            'custom_rental_contract_lines_update',
            {
              recordId: second.recordId,
              expectedRevision: second.revision,
              patch: { [l('days')]: '3' },
            },
          );
          assert.equal(updated.outcome, 'succeeded', JSON.stringify(updated));
          assert.equal(updated.readBack!.revision, second.revision + 1);
          assert.deepEqual(
            await chainOf(second.recordId),
            ['30', '3', '27'],
            'an update did not recompute every dependent from the new input',
          );
          // A discount-only update: the amount is unchanged, its dependents move.
          const discounted = await world.invoke(
            'custom_rental_contract_lines_update',
            {
              recordId: second.recordId,
              expectedRevision: updated.readBack!.revision,
              patch: { [l('discount')]: '20' },
            },
          );
          assert.equal(discounted.outcome, 'succeeded');
          assert.deepEqual(await chainOf(second.recordId), ['30', '6', '24']);
          assert.deepEqual(await totals(), ['24.44', '29.44']);

          // Freight is a stored input of the header total, read on the get.
          const freight = await world.invoke('custom_rental_contract_update', {
            recordId: header.recordId,
            expectedRevision: header.revision,
            patch: { [FREIGHT]: '7.5' },
          });
          assert.equal(freight.outcome, 'succeeded', JSON.stringify(freight));
          assert.deepEqual(
            await totals(),
            ['24.44', '31.94'],
            'the header total did not read the stored freight',
          );

          // Archiving a line moves the subtotal and so the total.
          const archived = await world.invoke(
            'custom_rental_contract_lines_archive',
            { recordId: first.recordId, expectedRevision: first.revision },
          );
          assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
          assert.deepEqual(await totals(), ['24', '31.5']);

          // Without the lines' read the subtotal is withheld, and so is the
          // total that reads it; the header is still answered.
          const { tenantId, environmentId } = world.runtime.identity;
          const { permissionId } = await world.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              Promise.resolve(
                registeredSemanticQueryFromPinnedView(
                  view,
                  `${NS}:query.custom_rental_contract_lines_list`,
                )!,
              ),
          );
          const removed = await pool.query(
            `DELETE FROM platform.current_policy_permission_grants
              WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3`,
            [tenantId, environmentId, permissionId],
          );
          assert.ok(removed.rowCount);
          const withheld = await read(
            'custom_rental_contract',
            header.recordId,
          );
          assert.equal(withheld.values[h('name')], 'Spring hire');
          assert.ok(
            !Object.hasOwn(withheld.values, SUBTOTAL) &&
              !Object.hasOwn(withheld.values, GRAND_TOTAL) &&
              JSON.stringify(withheld.withheldFieldIds) ===
                JSON.stringify([SUBTOTAL, GRAND_TOTAL]),
            `a total over a withheld subtotal was not withheld: ${JSON.stringify(withheld)}`,
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'X12 member: a tenant drafts and approves the chain through Customize on empty tables; once records exist a stored computation is refused by name at approval, at activation and at rollback, and a derived total is not',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'derived-member',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = rentalApplication(chainPatchedAuthored());
        const runtime = await startRuntime(databaseUrl, 'derived-member', {
          compiledApplication,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug: 'derived-member',
            compiledApplication: compiledApplication as never,
          });
          try {
            const service = opened.service;
            // On empty tables the whole chain is admitted, verified and live.
            const drafted = await service.draft(DRAFTED_CHAIN, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            await service.activate(drafted.patchId);
            // X12 fix round: a stored computation approved while the tables
            // are still empty ...
            const stored = await service.draft(
              {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: `${NS}:entity.custom_rental_contract_lines`,
                value: { kind: 'createOnly', fieldId: l('item') },
              },
              'visualBuilder',
            );
            assert.ok(stored.status === 'drafted', JSON.stringify(stored));
            await service.approve(stored.patchId);

            const header = await world.invoke('custom_rental_contract_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: { [h('name')]: 'Spring hire', [h('currency')]: 'USD' },
            });
            assert.equal(header.outcome, 'succeeded', JSON.stringify(header));
            const line = await world.invoke(
              'custom_rental_contract_lines_create',
              {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [l('line_number')]: '1',
                  [l('item')]: 'Excavator',
                  [l('days')]: '2',
                  [l('daily_rate')]: '10',
                  [l('discount')]: '10',
                },
                relations: { [PARENT]: header.readBack!.recordId },
              },
            );
            assert.equal(line.outcome, 'succeeded', JSON.stringify(line));
            assert.equal(
              canonical(line.readBack!.values[LINE_NET]),
              '18',
              'the chain a tenant drafted does not derive on the live release',
            );

            // With a line stored, a stored computation on the lines refuses.
            await assert.rejects(
              service.approve(stored.patchId),
              (error: Error & { code?: string }) =>
                error.code === 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS',
              'a stored computation was admitted over existing records',
            );
            // ... and approved before the line was saved under the live rule is
            // refused at activation too (checked again under the swap).
            await assert.rejects(
              service.activate(stored.patchId),
              (error: Error & { code?: string }) =>
                error.code === 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS',
              'a stored computation approved on empty tables went live over records saved after its approval',
            );
            // A derived total is computed on read, so records do not block it.
            const onRead = await service.draft(
              {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: `${NS}:entity.custom_rental_contract`,
                value: {
                  kind: 'derivedTotal',
                  label: 'Doubled',
                  expression: {
                    kind: 'arithmetic',
                    operator: 'multiply',
                    left: { kind: 'value', label: 'Subtotal' },
                    right: { kind: 'decimalLiteral', value: '2' },
                  },
                  scale: 2,
                },
              },
              'visualBuilder',
            );
            assert.ok(onRead.status === 'drafted', JSON.stringify(onRead));
            await service.approve(onRead.patchId);
            // X12 fix round: rolling the chain back would leave the line
            // computed under it beside the base's rule, so it refuses the same
            // way, and the chain stays live.
            await assert.rejects(
              service.rollback(),
              (error: Error & { code?: string }) =>
                error.code === 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS',
              'a rollback past a stored computation was admitted over live records',
            );
            const after = await world.invoke(
              'custom_rental_contract_lines_create',
              {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [l('line_number')]: '2',
                  [l('item')]: 'Loader',
                  [l('days')]: '1',
                  [l('daily_rate')]: '10',
                },
                relations: { [PARENT]: header.readBack!.recordId },
              },
            );
            assert.equal(after.outcome, 'succeeded', JSON.stringify(after));
            assert.equal(
              canonical(after.readBack!.values[LINE_NET]),
              '10',
              'the refused rollback did not leave the chain live',
            );
          } finally {
            await opened.close();
          }
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
