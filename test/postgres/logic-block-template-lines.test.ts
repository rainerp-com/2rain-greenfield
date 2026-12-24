// postgres-suite: postgres-291 (estimate 137 s)
/**
 * SANDBOXED-LOGIC-2 on PostgreSQL, the template path: an approved
 * calculation is used on the LINE record type of a tenant-built rental
 * contract (it reads a line's item and sets the line's item code on every
 * save, and its guard refuses a forbidden item). One header create, through
 * the real create operation, inserts a published template member line and an
 * entered template line; each is stored with its calculated value. A
 * template line whose guard is false refuses the whole create, and neither
 * the header nor any line is stored.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier, type Pool } from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import { draftTemplateBinding } from '../../packages/customization/src/record-template-binding.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  h,
  l,
  LINES,
  rentalApplication,
  rentalContractAuthored,
  TEMPLATE_FORM,
  variantAuthored,
} from '../helpers/line-totals-fixture.js';
import { arrange, tableHolding } from '../helpers/line-totals-suite.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ITEM_CODE = l('item_code');
const GUARD_MESSAGE = 'A forbidden item cannot be rented.';

const ITEM_RULES = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'rental-item-rules',
  label: 'Rental item rules',
  description:
    'The item code is the item in capitals; a forbidden item is refused.',
  inputs: [{ key: 'item', label: 'Item', type: 'text' }],
  outputs: [
    { key: 'code', label: 'Item code', type: 'text' },
    { key: 'allowed', label: 'Allowed', type: 'boolean' },
  ],
  body: "return { code: input.item.toUpperCase(), allowed: input.item !== 'Forbidden' };",
  examples: [
    {
      label: 'An excavator',
      input: { item: 'Excavator' },
      output: { code: 'EXCAVATOR', allowed: true },
    },
    {
      label: 'A forbidden item',
      input: { item: 'Forbidden' },
      output: { code: 'FORBIDDEN', allowed: false },
    },
  ],
  uses: [
    {
      entityId: LINES,
      inputs: [{ port: 'item', fieldId: l('item') }],
      sets: [{ port: 'code', fieldId: ITEM_CODE, when: 'always' }],
      guards: [{ port: 'allowed', message: GUARD_MESSAGE }],
    },
  ],
});

/** The template rental contract, its lines with an item code, and the block. */
function authoredWithBlock() {
  const authored = variantAuthored([{ label: 'Item code', type: 'text' }]);
  const injected = rentalContractAuthored({
    template: true,
    maximumLines: 200,
  });
  for (const key of [
    'createOnlyFields',
    'derivedDecimals',
    'rollups',
    'formulaRules',
  ])
    authored[key] = injected[key];
  authored.logicBlocks = [
    { ...ITEM_RULES, compiled: compileLogicBlock(ITEM_RULES) },
  ];
  return authored;
}

const rows = async (pool: Pool, table: string) =>
  Number(
    (
      await pool.query<{ n: string }>(
        `SELECT count(*) AS n FROM north_star_module.${escapeIdentifier(table)}`,
      )
    ).rows[0]?.n,
  );

test(
  'template lines run the calculation and its guard on every line a create inserts',
  { timeout: 900_000 },
  async () => {
    const tenantSlug = 'logic-block-template-lines';
    await withEphemeralPostgres(
      tenantSlug,
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = rentalApplication(authoredWithBlock());
        const runtime = await startRuntime(databaseUrl, tenantSlug, {
          compiledApplication,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const { read } = arrange(world);
          // The template binding is activated through Customize, whose
          // admission has the verifier connection template verification needs.
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug,
            compiledApplication: compiledApplication as never,
          });
          try {
            const offers = (await opened.service.targets()).templateBindings!;
            const offer = offers.find(
              (entry) => entry.frame.formId === TEMPLATE_FORM,
            );
            assert.ok(offer, 'the rental form offers no template binding');
            const drafted = await opened.service.draft(
              draftTemplateBinding(offers, {
                formId: TEMPLATE_FORM,
                contextId: null,
                required: false,
                lifecycle: 'active',
                fields: offer.columns.map((column) => ({
                  fieldId: column.fieldId,
                  copyEligible: true,
                })),
              }),
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const activated = await opened.service.activate(drafted.patchId);
            assert.equal(
              activated.status,
              'activated',
              JSON.stringify(activated),
            );
          } finally {
            await opened.close();
          }
          const library = runtime.recordTemplates;
          const run = <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
            runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              work,
            );
          const target = { company: COMPANY, form: TEMPLATE_FORM };
          const review = await run((view) =>
            library.review(view, target, null, 0, {
              version: 1,
              label: 'Standard hire',
              columns: [{ fieldId: l('item'), caption: 'Item' }],
              members: [
                {
                  key: 'delivery',
                  kind: 'row',
                  caption: 'Delivery',
                  cells: { [l('item')]: 'Delivery' },
                },
              ],
            }),
          );
          const published = await run((view) =>
            library.publish(view, review.reviewId, review.digest),
          );
          await run((view) =>
            library.assign(view, target, 'wholeType', 0, published.revisionId),
          );

          // One create inserts the template's member line and an entered
          // template line under the new header.
          const create = async (item: string) => {
            const entered = randomUUID();
            const input = {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              relations: {},
              values: { [h('name')]: 'Templated hire', [h('currency')]: 'USD' },
              templateLines: [
                {
                  recordId: entered,
                  values: {
                    [l('item')]: item,
                    [l('days')]: '2',
                    [l('daily_rate')]: '15',
                    // Typed into the calculated field: it does not count.
                    [ITEM_CODE]: 'typed',
                  },
                },
              ],
            };
            const key = randomUUID();
            await run((view) =>
              library.prepareCreate(view, TEMPLATE_FORM, key, input),
            );
            const created = await world.invoke(
              'custom_rental_contract_create',
              input,
              { idempotencyKey: key },
            );
            return { created, input, entered };
          };

          const { created, input, entered } = await create('Excavator');
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          const pin = await run((view) =>
            library.application(view, target, input.recordId),
          );
          const member = pin?.memberRows.delivery;
          assert.ok(member, JSON.stringify(pin));
          assert.equal(
            (await read(member)).values[ITEM_CODE],
            'DELIVERY',
            'a template line was stored without its calculated value',
          );
          assert.equal(
            (await read(entered)).values[ITEM_CODE],
            'EXCAVATOR',
            'a template line was stored without its calculated value',
          );

          // A template line whose guard is false refuses the whole create:
          // neither the header nor any line is stored.
          const headerTable = await tableHolding(pool, input.recordId);
          const lineTable = await tableHolding(pool, entered);
          const headersBefore = await rows(pool, headerTable);
          const linesBefore = await rows(pool, lineTable);
          await assert.rejects(
            create('Forbidden'),
            { code: 'MODULE_LOGIC_GUARD_REFUSED', message: GUARD_MESSAGE },
            'a template line skipped the guard',
          );
          assert.equal(
            await rows(pool, headerTable),
            headersBefore,
            'a template line skipped the guard',
          );
          assert.equal(
            await rows(pool, lineTable),
            linesBefore,
            'a template line skipped the guard',
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
