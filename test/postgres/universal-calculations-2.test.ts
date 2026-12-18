// postgres-suite: postgres-102 (estimate 90 s)
/**
 * UNIVERSAL-CALCULATIONS-2 (a) on PostgreSQL: a formula reads a number of
 * the record its record links to (the client's discount percent and rebate
 * rate through the contract's Client link), in the record's own company, and
 * the rental line's discount share reads that copy on its header. Each
 * silent-harm assertion names its control
 * (test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import * as customization from '../../packages/customization/src/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { NS, rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  c,
  CLIENT_LINK,
  CONTRACT,
  h,
  l,
  LINES,
  linkedAuthored,
  PARENT,
} from '../helpers/universal-calculations-2-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const canonical = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;

test(
  'UNIVERSAL-CALCULATIONS-2: a formula reads the linked record in its own company',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'universal-calculations-2',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const authored = linkedAuthored();
        const runtime = await startRuntime(
          databaseUrl,
          'universal-calculations-2',
          {
            compiledApplication: rentalApplication(
              authored,
              customization.customPermissionBindings(authored),
            ),
          },
        );
        try {
          const world = worldOver(runtime, String(connection.database));
          const outcomeOf = async (run: () => Promise<unknown>) => {
            try {
              return await run();
            } catch (error) {
              return { code: (error as { code?: string }).code };
            }
          };
          const client = async (
            values: Record<string, string>,
            legalEntityId: string = COMPANY,
          ) => {
            const result = await world.invoke('custom_client_create', {
              recordId: randomUUID(),
              legalEntityId,
              values: { [c('name')]: 'Client', ...values },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!.recordId;
          };
          const contract = (
            values: Record<string, string>,
            clientId: string | null,
            legalEntityId: string = COMPANY,
          ) =>
            world.invoke('custom_rental_contract_create', {
              recordId: randomUUID(),
              legalEntityId,
              values: {
                [h('name')]: 'Contract',
                [h('currency')]: 'USD',
                ...values,
              },
              relations: clientId ? { [CLIENT_LINK]: clientId } : {},
            });
          const stored = async (entity: string, recordId: string) => {
            const record = await world.read(entity, recordId);
            return Object.fromEntries(
              Object.entries(record.values).map(([key, value]) => [
                key,
                canonical(value),
              ]),
            ) as Record<string, unknown>;
          };

          const acme = await client({
            [c('discount_percent')]: '10',
            [c('rebate_rate')]: '0.0125',
          });
          const created = await contract({ [h('revenue')]: '1000.5' }, acme);
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          const contractId = created.readBack!.recordId;

          await t.test(
            "the contract stores the client's discount and rebate; the line reads it through its header",
            async () => {
              const head = await stored('custom_rental_contract', contractId);
              assert.equal(
                head[h('linked_discount')],
                '10',
                "a formula did not read the linked client's discount",
              );
              // 1000.5 x 0.0125 = 12.50625 -> 12.51 (half even, not a tie)
              assert.equal(head[h('client_rebate')], '12.51');
              const line = await world.invoke(
                'custom_rental_contract_lines_create',
                {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [l('line_number')]: '1',
                    [l('item')]: 'Lift',
                    [l('start')]: '2026-12-18',
                    [l('end')]: '2026-12-21',
                    [l('minimum_days')]: '5',
                    [l('weekday_rate')]: '40.35',
                    [l('weekend_rate')]: '25',
                  },
                  relations: { [PARENT]: contractId },
                },
              );
              assert.equal(line.outcome, 'succeeded', JSON.stringify(line));
              const values = await stored(
                'custom_rental_contract_lines',
                line.readBack!.recordId,
              );
              assert.equal(values[l('discount_share')], '0.1');
              assert.equal(values[l('rental_net')], '153.94');
            },
          );

          await t.test(
            '(b) a formula over the total of the lines is computed on read, exact and half even',
            async () => {
              const head = await contract(
                { [h('revenue')]: '10', [h('commission_rate')]: '0.1' },
                acme,
              );
              assert.equal(head.outcome, 'succeeded', JSON.stringify(head));
              const id = head.readBack!.recordId;
              for (const number of ['1', '2']) {
                const line = await world.invoke(
                  'custom_rental_contract_lines_create',
                  {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    values: {
                      [l('line_number')]: number,
                      [l('item')]: 'Lift',
                      [l('start')]: '2026-12-18',
                      [l('end')]: '2026-12-21',
                      [l('minimum_days')]: '5',
                      [l('weekday_rate')]: '40.35',
                      [l('weekend_rate')]: '25',
                    },
                    relations: { [PARENT]: id },
                  },
                );
                assert.equal(line.outcome, 'succeeded', JSON.stringify(line));
              }
              // A derived total is computed when read: the record's get.
              const values = await world.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                async (view) => {
                  const result = await world.runtime.queryGateway.invoke(view, {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${NS}:query.custom_rental_contract_get`,
                    arguments: {
                      recordId: id,
                      [`${NS}:parameter.custom_rental_contract_get_legal_entity_scope`]:
                        COMPANY,
                    },
                  });
                  assert.equal(
                    result.records.length,
                    1,
                    JSON.stringify(result),
                  );
                  return Object.fromEntries(
                    Object.entries(result.records[0]!.values).map(
                      ([key, value]) => [key, canonical(value)],
                    ),
                  );
                },
              );
              // 2 x 153.94 = 307.88; x 0.9 = 277.092 -> 277.09
              assert.equal(
                values[h('net_of_commission')],
                '277.09',
                'the formula over the lines total is not the exact amount',
              );
            },
          );

          await t.test(
            'without a client the linked values stay empty, never a silent 0',
            async () => {
              const bare = await contract({ [h('revenue')]: '100' }, null);
              assert.equal(bare.outcome, 'succeeded', JSON.stringify(bare));
              const head = await stored(
                'custom_rental_contract',
                bare.readBack!.recordId,
              );
              assert.equal(head[h('linked_discount')] ?? null, null);
              assert.equal(head[h('client_rebate')] ?? null, null);
            },
          );

          await t.test(
            "a formula's link read never reads another company's record",
            async () => {
              const second = randomUUID();
              const company = await world.invoke('legal_entity_create', {
                recordId: second,
                values: {
                  [`${NS}:field.legal_entity_code`]: 'CALC2-B',
                  [`${NS}:field.legal_entity_name`]: 'Second company',
                  [`${NS}:field.legal_entity_is_default`]: false,
                  [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                },
              });
              assert.equal(
                company.outcome,
                'succeeded',
                JSON.stringify(company),
              );
              const foreign = await client(
                { [c('discount_percent')]: '50', [c('rebate_rate')]: '0.5' },
                second,
              );
              const crossed = await outcomeOf(() =>
                contract({ [h('revenue')]: '100' }, foreign),
              );
              assert.deepEqual(
                crossed,
                { code: 'MODULE_DERIVED_LINK_NOT_FOUND' },
                "a formula read another company's client",
              );
            },
          );

          await t.test(
            "a later change of the client alone does not recalculate the contract; an edit of the contract's own operand reads the client then",
            async () => {
              const current = await world.read('custom_client', acme);
              const edited = await world.invoke('custom_client_update', {
                recordId: acme,
                expectedRevision: current.revision,
                patch: {
                  [c('discount_percent')]: '20',
                  [c('rebate_rate')]: '0.02',
                },
              });
              assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
              const head = await stored('custom_rental_contract', contractId);
              assert.equal(head[h('linked_discount')], '10');
              assert.equal(head[h('client_rebate')], '12.51');
              const before = await world.read(
                'custom_rental_contract',
                contractId,
              );
              const revenue = await world.invoke(
                'custom_rental_contract_update',
                {
                  recordId: contractId,
                  expectedRevision: before.revision,
                  patch: { [h('revenue')]: '500' },
                },
              );
              assert.equal(
                revenue.outcome,
                'succeeded',
                JSON.stringify(revenue),
              );
              const after = await stored('custom_rental_contract', contractId);
              assert.equal(after[h('client_rebate')], '10'); // 500 x 0.02
              assert.equal(after[h('linked_discount')], '10');
            },
          );
          void CONTRACT;
          void LINES;
        } finally {
          await runtime.close();
        }
      },
    );
  },
);
