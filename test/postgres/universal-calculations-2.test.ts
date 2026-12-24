// postgres-suite: postgres-308 (estimate 67 s)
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
  j,
  jl,
  JOB_PARENT,
  storedTotalAuthored,
  ORIGINAL,
  PARENT_CLIENT,
  SHIP_TO,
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
        // S1 (review): the package also holds the link-collision cases.
        // Ruling 3: and the stored formula over the lines total.
        const authored = storedTotalAuthored();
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
            'ruling 3: a stored formula over the lines total is current after every line write, exact and half even',
            async () => {
              const head = await contract({ [h('revenue')]: '10' }, acme);
              assert.equal(head.outcome, 'succeeded', JSON.stringify(head));
              const id = head.readBack!.recordId;
              assert.equal(
                (await stored('custom_rental_contract', id))[h('lines_eighth')],
                '0',
              );
              const addLine = async (number: string, weekday: string) => {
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
                      [l('weekday_rate')]: weekday,
                      [l('weekend_rate')]: '25',
                    },
                    relations: { [PARENT]: id },
                  },
                );
                assert.equal(line.outcome, 'succeeded', JSON.stringify(line));
                return line.readBack!.recordId;
              };
              const eighth = async () =>
                (await stored('custom_rental_contract', id))[h('lines_eighth')];
              await addLine('1', '40.35');
              // 153.94 / 8 = 19.2425 -> 19.24
              assert.equal(
                await eighth(),
                '19.24',
                "a line write left its header's stored total formula stale",
              );
              const second = await addLine('2', '40.35');
              // 307.88 / 8 = 38.485 -> half even 38.48 (never 38.49)
              assert.equal(
                await eighth(),
                '38.48',
                "a line write left its header's stored total formula stale",
              );
              // An edit of a line, then its archive and restore, each refresh it.
              const before = await world.read(
                'custom_rental_contract_lines',
                second,
              );
              const edited = await world.invoke(
                'custom_rental_contract_lines_update',
                {
                  recordId: second,
                  expectedRevision: before.revision,
                  patch: { [l('weekday_rate')]: '50' },
                },
              );
              assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
              // 153.94 + 180.00 = 333.94 / 8 = 41.7425 -> 41.74
              assert.equal(
                await eighth(),
                '41.74',
                "a line edit left its header's stored total formula stale",
              );
              const archived = await world.invoke(
                'custom_rental_contract_lines_archive',
                {
                  recordId: second,
                  expectedRevision: (
                    await world.read('custom_rental_contract_lines', second)
                  ).revision,
                },
              );
              assert.equal(
                archived.outcome,
                'succeeded',
                JSON.stringify(archived),
              );
              assert.equal(
                await eighth(),
                '19.24',
                "a line archive left its header's stored total formula stale",
              );
              const restored = await world.invoke(
                'custom_rental_contract_lines_restore',
                {
                  recordId: second,
                  expectedRevision: archived.readBack!.revision,
                },
              );
              assert.equal(
                restored.outcome,
                'succeeded',
                JSON.stringify(restored),
              );
              assert.equal(
                await eighth(),
                '41.74',
                "a line restore left its header's stored total formula stale",
              );
              const rearchived = await world.invoke(
                'custom_rental_contract_lines_archive',
                {
                  recordId: second,
                  expectedRevision: (
                    await world.read('custom_rental_contract_lines', second)
                  ).revision,
                },
              );
              assert.equal(
                rearchived.outcome,
                'succeeded',
                JSON.stringify(rearchived),
              );
              // A save of the contract itself re-reads the total too.
              const headBefore = await world.read('custom_rental_contract', id);
              const saved = await world.invoke(
                'custom_rental_contract_update',
                {
                  recordId: id,
                  expectedRevision: headBefore.revision,
                  patch: { [h('revenue')]: '11' },
                },
              );
              assert.equal(saved.outcome, 'succeeded', JSON.stringify(saved));
              assert.equal(await eighth(), '19.24');
              // BATCH-260: two equal lines under the stored total are not two
              // records to merge: refused, and nothing leaves the total.
              const third = await addLine('3', '40.35');
              const fourth = await addLine('4', '40.35');
              // 3 x 153.94 = 461.82 / 8 = 57.7275 -> 57.73
              assert.equal(await eighth(), '57.73');
              assert.deepEqual(
                await world.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) =>
                    world.runtime.recordMerges.preview(view, {
                      entityId: `${NS}:entity.custom_rental_contract_lines`,
                      duplicateId: fourth,
                      keepId: third,
                    }),
                ),
                { kind: 'refused', reason: 'unavailable' },
                'a line was offered for a merge under its stored total',
              );
              assert.equal(await eighth(), '57.73');
            },
          );

          await t.test(
            'fix round 3 (1a): a header save that re-derives its lines refreshes its stored total over them in the same write',
            async () => {
              const beta = await client({
                [c('discount_percent')]: '10',
                [c('rebate_rate')]: '0.01',
              });
              const head = await contract({ [h('revenue')]: '10' }, beta);
              assert.equal(head.outcome, 'succeeded', JSON.stringify(head));
              const id = head.readBack!.recordId;
              for (const [number, weekday] of [
                ['1', '40.35'],
                ['2', '50'],
              ] as const) {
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
                      [l('weekday_rate')]: weekday,
                      [l('weekend_rate')]: '25',
                    },
                    relations: { [PARENT]: id },
                  },
                );
                assert.equal(line.outcome, 'succeeded', JSON.stringify(line));
              }
              // 153.94 + 180.00 = 333.94 / 8 = 41.7425 -> 41.74
              assert.equal(
                (await stored('custom_rental_contract', id))[h('lines_eighth')],
                '41.74',
                'the stored total over the lines is not their amount as written',
              );
              const current = await world.read('custom_client', beta);
              const raised = await world.invoke('custom_client_update', {
                recordId: beta,
                expectedRevision: current.revision,
                patch: { [c('discount_percent')]: '20' },
              });
              assert.equal(raised.outcome, 'succeeded', JSON.stringify(raised));
              // The contract's save re-reads the client (20 %), which
              // re-derives both lines: 136.84 + 160.00 = 296.84 / 8 =
              // 37.105 -> half even 37.10, in this same write.
              const before = await world.read('custom_rental_contract', id);
              const saved = await world.invoke(
                'custom_rental_contract_update',
                {
                  recordId: id,
                  expectedRevision: before.revision,
                  patch: { [h('revenue')]: '11' },
                },
              );
              assert.equal(saved.outcome, 'succeeded', JSON.stringify(saved));
              const after = await world.read('custom_rental_contract', id);
              assert.equal(
                canonical(after.values[h('linked_discount')]),
                '20',
                'the header save did not re-read the linked client',
              );
              assert.equal(
                canonical(after.values[h('lines_eighth')]),
                '37.1',
                'a header save that re-derived its lines left its stored total over them stale',
              );
              // The write's read-back is the row as committed.
              assert.equal(saved.readBack!.revision, after.revision);
              assert.equal(
                canonical(saved.readBack!.values[h('lines_eighth')]),
                '37.1',
              );
            },
          );

          await t.test(
            'fix round 4 (A): a line write refreshes only the totals; the linked snapshot moves with a header save, all lines together',
            async () => {
              const gamma = await client({
                [c('discount_percent')]: '10',
                [c('rebate_rate')]: '0.01',
              });
              const head = await contract({ [h('revenue')]: '10' }, gamma);
              assert.equal(head.outcome, 'succeeded', JSON.stringify(head));
              const id = head.readBack!.recordId;
              const addLine = async (number: string, weekday: string) => {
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
                      [l('weekday_rate')]: weekday,
                      [l('weekend_rate')]: '25',
                    },
                    relations: { [PARENT]: id },
                  },
                );
                assert.equal(line.outcome, 'succeeded', JSON.stringify(line));
                return line.readBack!.recordId;
              };
              const first = await addLine('1', '40.35');
              const second = await addLine('2', '50');
              const header = async () => stored('custom_rental_contract', id);
              const nets = async (ids: readonly string[]) =>
                Promise.all(
                  ids.map(
                    async (lineId) =>
                      (await stored('custom_rental_contract_lines', lineId))[
                        l('rental_net')
                      ],
                  ),
                );
              // 153.94 + 180.00 = 333.94 / 8 = 41.7425 -> 41.74
              assert.equal(
                (await header())[h('lines_eighth')],
                '41.74',
                'the stored total over the lines is not their amount as written',
              );
              const current = await world.read('custom_client', gamma);
              const raised = await world.invoke('custom_client_update', {
                recordId: gamma,
                expectedRevision: current.revision,
                patch: { [c('discount_percent')]: '20' },
              });
              assert.equal(raised.outcome, 'succeeded', JSON.stringify(raised));
              // A line edit (not a contract save): the line reads the stored
              // 10 %, and the refresh re-reads the totals only.
              const before = await world.read(
                'custom_rental_contract_lines',
                first,
              );
              const edited = await world.invoke(
                'custom_rental_contract_lines_update',
                {
                  recordId: first,
                  expectedRevision: before.revision,
                  patch: { [l('weekday_rate')]: '50' },
                },
              );
              assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
              const third = await addLine('3', '40.35');
              const afterLines = await header();
              assert.equal(
                afterLines[h('linked_discount')],
                '10',
                "a line write re-read the header's linked value; its lines were priced at the stored one",
              );
              assert.deepEqual(await nets([first, second, third]), [
                '180',
                '180',
                '153.94',
              ]);
              // 180.00 + 180.00 + 153.94 = 513.94 / 8 = 64.2425 -> 64.24
              assert.equal(
                afterLines[h('lines_eighth')],
                '64.24',
                "a line write left its header's stored total formula stale",
              );
              // The contract's save re-reads the client and re-derives every
              // line at 20 % together: 160.00 + 160.00 + 136.84 = 456.84 / 8
              // = 57.105 -> half even 57.10.
              const headBefore = await world.read('custom_rental_contract', id);
              const saved = await world.invoke(
                'custom_rental_contract_update',
                {
                  recordId: id,
                  expectedRevision: headBefore.revision,
                  patch: { [h('revenue')]: '11' },
                },
              );
              assert.equal(saved.outcome, 'succeeded', JSON.stringify(saved));
              const afterSave = await header();
              assert.equal(
                afterSave[h('linked_discount')],
                '20',
                'the header save did not re-read the linked client',
              );
              assert.deepEqual(
                await nets([first, second, third]),
                ['160', '160', '136.84'],
                'a contract save left lines priced at the earlier linked value',
              );
              assert.equal(
                afterSave[h('lines_eighth')],
                '57.1',
                'a header save that re-derived its lines left its stored total over them stale',
              );
            },
          );

          await t.test(
            'fix round 3 (2a): a line whose record id also names a line of another company refreshes and reads only its own company',
            async () => {
              const otherCompany = '00000000-0000-4000-8000-0000000000c3';
              const made = await world.invoke('legal_entity_create', {
                recordId: otherCompany,
                values: {
                  [`${NS}:field.legal_entity_code`]: 'CALC2-C',
                  [`${NS}:field.legal_entity_name`]: 'Third company',
                  [`${NS}:field.legal_entity_is_default`]: false,
                  [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                },
              });
              assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
              const shared = randomUUID();
              const lineIn = async (
                headerId: string,
                legalEntityId: string,
              ) => {
                const line = await world.invoke(
                  'custom_rental_contract_lines_create',
                  {
                    recordId: shared,
                    legalEntityId,
                    values: {
                      [l('line_number')]: '1',
                      [l('item')]: 'Lift',
                      [l('start')]: '2026-12-18',
                      [l('end')]: '2026-12-21',
                      [l('minimum_days')]: '5',
                      [l('weekday_rate')]: '40.35',
                      [l('weekend_rate')]: '25',
                    },
                    relations: { [PARENT]: headerId },
                  },
                );
                assert.equal(line.outcome, 'succeeded', JSON.stringify(line));
                return line;
              };
              // The other company's contract (client discount 50 %) holds a
              // line with the same record id, archived, stored first.
              const foreignClient = await client(
                { [c('discount_percent')]: '50', [c('rebate_rate')]: '0.5' },
                otherCompany,
              );
              const foreign = await contract(
                { [h('revenue')]: '10' },
                foreignClient,
                otherCompany,
              );
              assert.equal(
                foreign.outcome,
                'succeeded',
                JSON.stringify(foreign),
              );
              const foreignLine = await lineIn(
                foreign.readBack!.recordId,
                otherCompany,
              );
              const archived = await world.invoke(
                'custom_rental_contract_lines_archive',
                {
                  recordId: shared,
                  expectedRevision: foreignLine.readBack!.revision,
                },
              );
              assert.equal(
                archived.outcome,
                'succeeded',
                JSON.stringify(archived),
              );
              const ownClient = await client({
                [c('discount_percent')]: '10',
                [c('rebate_rate')]: '0.01',
              });
              const own = await contract({ [h('revenue')]: '10' }, ownClient);
              assert.equal(own.outcome, 'succeeded', JSON.stringify(own));
              const ownId = own.readBack!.recordId;
              await lineIn(ownId, COMPANY);
              assert.equal(
                (await stored('custom_rental_contract', ownId))[
                  h('lines_eighth')
                ],
                '19.24',
                "the stored total over the lines is not its own company's lines as written",
              );
              const edited = await world.invoke(
                'custom_rental_contract_lines_update',
                {
                  recordId: shared,
                  expectedRevision: (
                    await world.read('custom_rental_contract_lines', shared)
                  ).revision,
                  patch: { [l('weekday_rate')]: '50' },
                },
              );
              assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
              // 200.00 less 10 % = 180.00 (never the other company's 50 %).
              assert.equal(
                (await stored('custom_rental_contract_lines', shared))[
                  l('rental_net')
                ],
                '180',
                "a line edit read another company's header through a colliding record id",
              );
              // 180.00 / 8 = 22.50.
              assert.equal(
                (await stored('custom_rental_contract', ownId))[
                  h('lines_eighth')
                ],
                '22.5',
                "a line edit refreshed another company's header through a colliding record id",
              );
              // Fix round 4 (C3): the header save's re-derive of that line
              // reads its header in the line's own company: the own client
              // at 20 % (200.00 less 20 % = 160.00), never the other
              // company's 50 % header through the colliding line id.
              const clientNow = await world.read('custom_client', ownClient);
              const raised = await world.invoke('custom_client_update', {
                recordId: ownClient,
                expectedRevision: clientNow.revision,
                patch: { [c('discount_percent')]: '20' },
              });
              assert.equal(raised.outcome, 'succeeded', JSON.stringify(raised));
              const saved = await world.invoke(
                'custom_rental_contract_update',
                {
                  recordId: ownId,
                  expectedRevision: (
                    await world.read('custom_rental_contract', ownId)
                  ).revision,
                  patch: { [h('revenue')]: '11' },
                },
              );
              assert.equal(saved.outcome, 'succeeded', JSON.stringify(saved));
              assert.equal(
                (await stored('custom_rental_contract', ownId))[
                  h('linked_discount')
                ],
                '20',
                'the header save did not re-read the linked client',
              );
              assert.equal(
                (await stored('custom_rental_contract_lines', shared))[
                  l('rental_net')
                ],
                '160',
                "a header save re-derived its line from another company's header through a colliding record id",
              );
              // 160.00 / 8 = 20.00.
              assert.equal(
                (await stored('custom_rental_contract', ownId))[
                  h('lines_eighth')
                ],
                '20',
                'a header save that re-derived its lines left its stored total over them stale',
              );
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
              // L1 / orchestrator ruling 2: one snapshot per save. The copy
              // of the discount is re-read in the same save as the rebate,
              // so the record never holds two values of the client's numbers.
              assert.equal(
                after[h('linked_discount')],
                '20',
                'two formulas of one save read two different snapshots',
              );
            },
          );

          await t.test(
            'S1: two links to one record type each store their own record (Client and Ship to)',
            async () => {
              const billTo = await client({ [c('discount_percent')]: '7' });
              const shipTo = await client({ [c('discount_percent')]: '31' });
              const created = await world.invoke(
                'custom_rental_contract_create',
                {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [h('name')]: 'Two clients',
                    [h('currency')]: 'USD',
                    [h('revenue')]: '100',
                  },
                  relations: { [CLIENT_LINK]: billTo, [SHIP_TO]: shipTo },
                },
              );
              assert.equal(
                created.outcome,
                'succeeded',
                JSON.stringify(created),
              );
              const head = await stored(
                'custom_rental_contract',
                created.readBack!.recordId,
              );
              assert.equal(
                head[h('linked_discount')],
                '7',
                "a formula stored another link's record",
              );
              assert.equal(
                head[h('ship_discount')],
                '31',
                "a formula stored another link's record",
              );
            },
          );

          await t.test(
            "S1: a record's link to its own type stores the linked record, never its own field",
            async () => {
              const parent = await client({ [c('discount_percent')]: '30' });
              const created = await world.invoke('custom_client_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [c('name')]: 'Child',
                  [c('discount_percent')]: '10',
                },
                relations: { [PARENT_CLIENT]: parent },
              });
              assert.equal(
                created.outcome,
                'succeeded',
                JSON.stringify(created),
              );
              const child = await stored(
                'custom_client',
                created.readBack!.recordId,
              );
              assert.equal(
                child[c('parent_discount')],
                '30',
                "a formula stored another link's record",
              );
              assert.equal(child[c('own_share')], '0.1');
            },
          );

          await t.test(
            "S1: a line's link to its header's type stores that record, not its header",
            async () => {
              const job = async (rate: string) => {
                const result = await world.invoke('custom_job_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: { [j('name')]: 'Job', [j('rate')]: rate },
                });
                assert.equal(
                  result.outcome,
                  'succeeded',
                  JSON.stringify(result),
                );
                return result.readBack!.recordId;
              };
              const header = await job('40');
              const original = await job('55');
              const line = await world.invoke('custom_job_lines_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [jl('line_number')]: '1',
                  [jl('task')]: 'Fit',
                  [jl('hours')]: '2',
                },
                relations: { [JOB_PARENT]: header, [ORIGINAL]: original },
              });
              assert.equal(line.outcome, 'succeeded', JSON.stringify(line));
              const values = await stored(
                'custom_job_lines',
                line.readBack!.recordId,
              );
              assert.equal(
                values[jl('header_rate')],
                '40',
                "a formula stored another link's record",
              );
              assert.equal(
                values[jl('original_rate')],
                '55',
                "a formula stored another link's record",
              );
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
