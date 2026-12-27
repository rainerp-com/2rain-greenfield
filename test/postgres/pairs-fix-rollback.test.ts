// postgres-suite: postgres-369 (estimate 321 s)
/**
 * PAIRS-FIX-1, drafted and made live through Customize, one change after the
 * other on a company at work: lines take stock, stages come later, the latest
 * change is rolled back and made again. A slip that was prepared before the
 * stages existed is neither lost nor taken twice, whichever design is live.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { seedInventoryValuation } from '../helpers/inventory-valuation-fixture.js';
import { companyChain, ORDER } from '../helpers/part-pairs-company.js';
import { orderOf, partOf, tryParts } from '../helpers/part-pairs-run.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const LINES = `${ORDER}_lines`;
const SLIP = `${LINES}_stock_slip`;

test(
  'stages added after lines take stock, rolled back and added again',
  { timeout: 1_200_000 },
  async () => {
    const order = orderOf(partOf('stock.lines'), partOf('stage.plain'));
    assert.ok(typeof order !== 'string');
    const tried = tryParts(order);
    assert.equal(tried.stage, 'worked', tried.said);
    const stages = tried.chain.at(-1)!;
    // As the form sends it: what Save assigns is assigned when it is saved.
    const before = tried.chain
      .slice(0, -1)
      .map((one) =>
        Object.fromEntries(
          Object.entries(one).filter(([key]) => key !== 'ids'),
        ),
      );
    await withEphemeralPostgres(
      'pairs-fix-rollback',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'pairs-fix-rollback',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const live = await opened.service.activate(drafted.patchId);
            assert.equal(live.status, 'activated');
          };
          await ship({
            kind: 'changeSet',
            patches: [...companyChain(), ...before].flatMap((one) =>
              'patches' in one ? (one.patches as unknown[]) : [one],
            ),
          });
          const world = worldOver(
            app.runtime,
            String(connection.database),
            options.databaseUrl,
            options.tenantSlug,
          );
          const master = async (
            kind: string,
            values: Record<string, ImmutableJsonValue>,
          ) => {
            const recordId = randomUUID();
            await world.invoke(`${kind}_create`, {
              recordId,
              values: Object.fromEntries(
                Object.entries(values).map(([key, value]) => [
                  `${NS}:field.${kind}_${key}`,
                  value,
                ]),
              ),
              relations: {},
            });
            return recordId;
          };
          const customer = await master('party', {
            name: 'Customer',
            number: 'C-FIX',
          });
          const shelf = await master('location', {
            code: 'FIX',
            name: 'Shelf',
            type: `${NS}:option.warehouse`,
          });
          const item = await master('item', {
            sku: 'FIX',
            name: 'Part',
            description: null,
            base_unit: 'EA',
            price_cad: '25',
          });
          await seedInventoryValuation(
            {
              item,
              location: shelf,
              customer,
              scope: COMPANY,
              invoke: world.invoke,
              create: (local, values, relations) =>
                world.create(local, values, relations),
            },
            { costs: ['5'] },
          );
          const at = (day: string) => ({
            schemaVersion: 'northstar.date-time-value/v1',
            civil: `${day}T09:00`,
            zone: 'America/Edmonton',
          });
          const make = async () => {
            const { recordId } = await world.create(
              ORDER,
              {
                name: 'Order',
                currency: 'CAD',
                day: '2026-03-02',
                fee: '7',
                priority: `${NS}:option.${ORDER}_priority_normal`,
                starts_at: at('2026-03-02'),
                ends_at: at('2026-03-03'),
              },
              { customer },
            );
            await world.create(
              LINES,
              {
                line_number: '1',
                description: 'Part',
                quantity: '2',
                unit: 'EA',
                price: '9.1',
              },
              { parent: recordId, product: item, take_from: shelf },
            );
            return recordId;
          };
          const outcome = (work: Promise<unknown>) =>
            work.then(
              () => 'done',
              (error: unknown) => String((error as Error).message),
            );
          const take = (recordId: string) =>
            world.invoke(`${LINES}_stock_draft_take`, { recordId });
          const move = async (verb: string, recordId: string) =>
            world.invoke(`${ORDER}_action_${verb}`, {
              recordId,
              expectedRevision: (await world.read(ORDER, recordId)).revision,
            });
          const slips = async () =>
            world.list(`${NS}:query.${SLIP}_list`).then((all) => all.length);
          const waiting = async () => {
            const all = await world.list(`${NS}:query.${SLIP}_list`);
            return all.filter((one) =>
              Object.values(one.values).includes(`${NS}:state.${SLIP}_ready`),
            );
          };
          const confirm = async () => {
            const [slip, ...more] = await waiting();
            assert.ok(slip && !more.length, 'one slip waits');
            const { entry, operationGateway, operationMediation } = app.runtime;
            const person = {
              headers: { cookie: 'northstar-demo-actor=manager' },
            };
            const operationId = `${NS}:operation.${SLIP}_take`;
            const { review, grant } = await entry.run(person, (view) =>
              operationGateway.prepareIssueConfirmation(
                view,
                operationId,
                slip.recordId,
                COMPANY,
              ),
            );
            await entry.run(person, (view) =>
              operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input: review.input,
                  confirmationGrant: grant,
                  idempotencyKey: randomUUID(),
                },
                operationMediation.issueInvocation(view, 'UI'),
              ),
            );
          };
          const onHand = async () => {
            const all = await world.list(
              `${NS}:query.posted_stock_balance_list`,
            );
            return all.reduce(
              (sum, { values }) =>
                sum +
                Number(
                  values[`${NS}:field.posted_stock_balance_posted_quantity`],
                ),
              0,
            );
          };
          const start = await onHand();

          // Day one, no stages: a slip is prepared and waits.
          const early = await make();
          await take(early);
          assert.equal((await waiting()).length, 1);

          // Stages go live. The same order starts in the first of them.
          await ship(stages);
          await move('agree', early);
          assert.match(
            await outcome(move('reopen', early)),
            /slip|wait/iu,
            'an order went back while its slip waits',
          );
          await confirm();
          assert.equal(start - (await onHand()), 2, 'two pieces, once');
          assert.notEqual(await outcome(take(early)), 'done');
          assert.equal(await outcome(move('reopen', early)), 'done');

          // Rolled back: no stages, and nothing is owed or taken again.
          const second = await make();
          await take(second);
          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          assert.notEqual(await outcome(take(early)), 'done');
          await confirm();
          assert.equal(start - (await onHand()), 4);

          // And made again: both orders stand where they stood.
          await ship(stages);
          assert.notEqual(await outcome(take(early)), 'done');
          assert.notEqual(await outcome(take(second)), 'done');
          assert.equal(await outcome(move('agree', second)), 'done');
          assert.equal(await outcome(move('reopen', second)), 'done');
          assert.equal(await slips(), 2);
          assert.equal(start - (await onHand()), 4);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
