/**
 * PICK-2: making a record of a type that the program brings along, as choices,
 * held against the button, pressed by a person through the gateway. By hand, and
 * no test of a suite: such types stand in the frozen design alone, and the tests
 * on it may only become fewer (`built-in-orders-exit.test.ts`).
 * 1. Three buttons: what lines are short of, a copy of each line, and lines that
 *    are counted in the unit of their item. Every box that the blocks say stands
 *    there as they say, with the moment as it is; what stands there beside them is
 *    put in by the create of that type, and is listed here box by box.
 * 2. A no for each: nothing is short, a must is missing in a line, a line is in
 *    another unit. Both say it by the same code, and no row is made.
 */
import { ordersDesign } from '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { BehaviorRefusal } from '../../packages/canonical-model/src/act-behavior.js';
import {
  makeRecord,
  recordMakingOf,
  type MadeRecord,
  type ReadRecord,
} from '../../packages/canonical-model/src/record-make-behavior.js';
import {
  CustomizationPatchSchema,
  customizationTargets,
  draftDocumentGeneration,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { NAMES } from '../agent/arrange.js';
import { COMPANY, seededId, worldOver } from '../agent/agent-world.js';
import {
  DROP,
  dropShipChoice,
  dropShipField,
} from '../helpers/builtin-links-fixture.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { designOf } from '../helpers/config-made-up.js';
import {
  FROM_SOURCE as S,
  fromSourceTypes,
  raiseContractOrder,
  raiseShortParts,
} from '../helpers/document-from-source-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { priceDemoNotebook } from '../helpers/price-demo-notebook.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const MUST = 'MODULE_REQUIRED_FIELD_MISSING';
type Values = Readonly<Record<string, unknown>>;
const short = (id: string) => id.replace('northstar.app:', '');

const fits = (patch: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(patch));
const types = [...fromSourceTypes().patches, dropShipField()];
const before = designOf(types.map(fits), ordersDesign());
const buttons = [
  raiseShortParts(),
  raiseContractOrder(),
  draftDocumentGeneration(
    customizationTargets(before as never).documentGenerations!,
    dropShipChoice(),
  ),
];
const design = designOf(buttons.map(fits), before);
const rowsOf = (section: string) => design[section] as readonly Row[];
const target = (value: unknown) => (value as { targetId: string }).targetId;

/** What the create of the type puts in beside the boxes of the button. */
const ORDERED = {
  record: [
    'derived_state_field.machine.purchase_order_lifecycle: state.purchase_order_draft',
    'field.purchase_order_number',
  ],
  line: ['field.purchase_order_line_line_number'],
};
const SOLD = {
  record: [
    'derived_state_field.machine.sales_order_lifecycle: state.sales_order_draft',
    'field.sales_order_number',
    'field.sales_order_pricing_date',
  ],
  // Its number, and where the list price of its ware comes from.
  line: [
    'field.sales_order_line_line_number',
    'field.sales_order_line_list_price: 10',
    'field.sales_order_line_price_basis: item',
    'field.sales_order_line_price_source_revision',
    'field.sales_order_line_price_source_row_id',
  ],
};
/** How many boxes the blocks say, of the record and of each line, and exactly
 * what stands beside them. */
const besideOf = (
  seen: {
    readonly all: MadeRecord;
    readonly record: readonly string[];
    readonly lines: readonly (readonly string[])[];
  },
  [boxes, each]: readonly [number, number],
  { record, line: [number, ...line] }: typeof ORDERED,
) => {
  assert.equal(Object.keys(seen.all.values).length, boxes);
  assert.deepEqual(
    seen.all.lines.map(({ values }) => Object.keys(values).length),
    seen.all.lines.map(() => each),
  );
  assert.equal(seen.all.lines.length, 2);
  assert.deepEqual(seen.record, record);
  assert.deepEqual(
    seen.lines,
    seen.lines.map((_one, k) => [`${number!}: ${String(k + 1)}`, ...line]),
  );
};

test(
  'a record of the program itself, made by the blocks, is the record that the button makes',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'record-make-built-in',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'record-make-built-in',
        };
        const app = await startComposedApplication({
          ...options,
          port: 0,
          seedProfile: 'distributor',
        });
        await priceDemoNotebook(app.runtime);
        const opened = await openCustomizeService(options);
        try {
          for (const patches of [types, buttons]) {
            const drafted = await opened.service.draft(
              { kind: 'changeSet', patches } as never,
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const { status } = await opened.service.activate(drafted.patchId);
            assert.equal(status, 'activated');
          }
          const world = worldOver(app.runtime, String(connection.database));
          const ware = seededId(NAMES.notebook);
          const buyer = seededId(NAMES.lethbridge);

          const create = async (local: string, values: Values, up?: Row) => {
            const recordId = randomUUID();
            const { outcome } = await world.invoke(`${local}_create`, {
              ...{ recordId, legalEntityId: COMPANY },
              values: Object.fromEntries(
                Object.entries(values)
                  .filter(([, value]) => value !== undefined)
                  .map(([key, value]) => [
                    `northstar.app:field.${key}`,
                    value as string,
                  ]),
              ),
              relations: (up ?? {}) as Record<string, string>,
            });
            assert.equal(outcome, 'succeeded', local);
            return recordId;
          };
          /** Its page: what every box of it holds. */
          const read = async (
            entityId: string,
            recordId: string,
          ): Promise<ReadRecord> => ({
            recordId,
            values: (await world.read(entityId.split(':entity.')[1]!, recordId))
              .values,
          });
          const ids = async (sql: string, ...values: unknown[]) =>
            (await pool.query<{ id: string }>(sql, values)).rows.map(
              ({ id }) => id,
            );
          const table = (entityId: string) =>
            `north_star_module.${physicalNameFor('table', entityId)}`;
          const sourceOf = (relationId: string) =>
            target(
              rowsOf('relations').find((one) => one.relationId === relationId)!
                .sourceEntity,
            );
          const linesOf = async (relationId: string, recordId: string) => {
            const entityId = sourceOf(relationId);
            const over = physicalNameFor(
              'column',
              `${relationId}/target-record-id`,
            );
            const number = physicalNameFor(
              'column',
              `${entityId.replace(':entity.', ':field.')}_line_number`,
            );
            return Promise.all(
              (
                await ids(
                  `SELECT record_id::text AS id FROM ${table(entityId)}
                    WHERE ${over} = $1 AND archived_at IS NULL ORDER BY ${number}`,
                  recordId,
                )
              ).map((one) => read(entityId, one)),
            );
          };
          const numbers = new Set(
            rowsOf('fields')
              .filter(
                ({ fieldType }) =>
                  (fieldType as Row).kind === 'exactDecimalFieldType',
              )
              .map(({ fieldId }) => String(fieldId)),
          );
          const plain = (key: string, value: unknown) =>
            numbers.has(key) && /^-?\d+\.\d+$/u.test(String(value))
              ? String(value).replace(/\.?0+$/u, '')
              : value;
          /** Every box of the plan as the page shows it, and what is beside. */
          const held = (plan: Values, made: Values): readonly string[] => {
            for (const [key, value] of Object.entries(plan)) {
              if (key.endsWith('_order_date')) {
                const [said, stands] = [value, made[key]].map((one) =>
                  Date.parse(String(one)),
                ) as [number, number];
                assert.equal(value, new Date(said).toISOString());
                assert.ok(stands >= said && stands - said < 60_000, key);
              } else
                assert.equal(plain(key, made[key]), plain(key, value), key);
            }
            return Object.entries(made)
              .filter(
                ([key, value]) =>
                  !(key in plan) &&
                  value !== null &&
                  value !== undefined &&
                  value !== '',
              )
              .map(([key, value]) =>
                // What is new in every record is named, and not its value.
                /_number$|revision$|row_id$|pricing_date$/u.test(key) &&
                !/_line_number$/u.test(key)
                  ? short(key)
                  : `${short(key)}: ${short(String(plain(key, value)))}`,
              )
              .sort();
          };
          const plan = async (operationId: string, recordId: string) => {
            const button = rowsOf('documentGenerations').find(
              (one) => one.operationId === operationId,
            )!;
            const making = recordMakingOf(design, button);
            assert.equal(making.chosen.moment, 'asItIs');
            const all = await makeRecord(making, {
              record: await read(String(button.sourceEntityId), recordId),
              linesOf,
              each: async () => [],
              ofLinked: async (_link, item, fieldId) =>
                (await read('northstar.app:entity.item', item)).values[fieldId],
              zone: async () => undefined,
              now: () => new Date().toISOString(),
            });
            return { making, all };
          };
          const press = async (operationId: string, recordId: string) => {
            const button = rowsOf('documentGenerations').find(
              (one) => one.operationId === operationId,
            )!;
            const local = String(button.sourceEntityId).split(':entity.')[1]!;
            const { revision } = await world.read(local, recordId);
            return world.invoke(operationId.split(':operation.')[1]!, {
              ...{ recordId, expectedRevision: revision },
            });
          };
          const counts = () =>
            Promise.all(
              [
                S.purchaseOrder,
                S.purchaseOrderLines,
                S.salesOrder,
                S.salesOrderLines,
              ].map(
                async (one) =>
                  (
                    await ids(`SELECT count(*)::text AS id FROM ${table(one)}`)
                  )[0],
              ),
            );
          /** Planned, pressed and held side by side; the boxes that are beside. */
          const same = async (operationId: string, recordId: string) => {
            const { making, all } = await plan(operationId, recordId);
            assert.equal(all.length, 1);
            const known = new Set(
              await ids(
                `SELECT record_id::text AS id FROM ${table(making.record.entityId)}`,
              ),
            );
            const pressed = await press(operationId, recordId);
            assert.equal(pressed.outcome, 'succeeded');
            const made = (
              await ids(
                `SELECT record_id::text AS id FROM ${table(making.record.entityId)}`,
              )
            ).filter((one) => !known.has(one));
            assert.equal(made.length, 1);
            const record = await read(making.record.entityId, made[0]!);
            const lines = await linesOf(making.lines[0]!.parentId!, made[0]!);
            assert.equal(lines.length, all[0]!.lines.length);
            return {
              all: all[0]!,
              record: held(all[0]!.values, record.values),
              lines: lines.map(({ values }, k) =>
                held(all[0]!.lines[k]!.values, values),
              ),
            };
          };
          const refused = async (
            operationId: string,
            recordId: string,
            code: string,
            value: string,
            says: RegExp,
          ) => {
            const stood = await counts();
            await assert.rejects(plan(operationId, recordId), (error) => {
              assert.ok(error instanceof BehaviorRefusal, String(error));
              assert.deepEqual([error.code, error.value], [code, value]);
              return true;
            });
            await assert.rejects(press(operationId, recordId), (error) => {
              assert.equal((error as { code?: string }).code, code);
              assert.match((error as Error).message, says);
              return true;
            });
            assert.deepEqual(await counts(), stood);
          };

          const job = async (
            rows: readonly (readonly [string | undefined, string, string?])[],
          ) => {
            const made = await create('custom_service_job', {
              custom_service_job_name: 'A job',
              custom_service_job_supplier_id: 'SUP-7',
              custom_service_job_currency_code: 'CAD',
            });
            for (const [k, [item, needed, has]] of rows.entries())
              await create(
                'custom_service_job_lines',
                {
                  custom_service_job_lines_line_number: String(k + 1),
                  custom_service_job_lines_item: item,
                  custom_service_job_lines_needed: needed,
                  custom_service_job_lines_on_hand: has,
                },
                { [S.jobLinesParent]: made },
              );
            return made;
          };
          const order = async (rows: readonly (readonly string[])[]) => {
            const made = await create('sales_order', {
              sales_order_customer_party_id: buyer,
              sales_order_currency: 'CAD',
              sales_order_order_date: new Date().toISOString(),
              sales_order_notes: 'To the site',
              custom_sales_order_drop_ship_supplier: seededId(NAMES.cascade),
            });
            for (const [k, [quantity, unit]] of rows.entries())
              await create(
                'sales_order_line',
                {
                  sales_order_line_line_number: String(k + 1),
                  sales_order_line_item_id: ware,
                  sales_order_line_ordered_quantity: quantity,
                  sales_order_line_unit_id: unit,
                  sales_order_line_unit_price: '12.50',
                },
                { [DROP.salesLines]: made },
              );
            return made;
          };

          await t.test('what its lines are short of', async () => {
            const seen = await same(
              S.poOperation,
              await job([
                ['SEAL-4', '5', '2.75'],
                ['BOLT-10', '3', '3'],
                ['GASKET-2', '4'],
              ]),
            );
            assert.deepEqual(
              seen.all.lines.map(({ values }) => Object.values(values)),
              [
                ['SEAL-4', '2.25'],
                ['GASKET-2', '4'],
              ],
            );
            besideOf(seen, [4, 2], ORDERED);
            await refused(
              S.poOperation,
              await job([['SEAL-4', '2', '2']]),
              ...([SAID, 'short', /no line of this record is short/u] as const),
            );
            await refused(
              S.poOperation,
              await job([[undefined, '2', '1']]),
              ...([MUST, S.custom('service_job_lines_item'), /./u] as const),
            );
          });
          await t.test('a copy of each line', async () => {
            const made = await create('custom_service_contract', {
              custom_service_contract_name: 'A contract',
              custom_service_contract_customer_id: buyer,
              custom_service_contract_currency_code: 'CAD',
            });
            for (const [k, quantity] of ['2', '3.5'].entries())
              await create(
                'custom_service_contract_lines',
                {
                  custom_service_contract_lines_line_number: String(k + 1),
                  custom_service_contract_lines_item: ware,
                  custom_service_contract_lines_unit: 'EA',
                  custom_service_contract_lines_quantity: quantity,
                  custom_service_contract_lines_rate: '10',
                },
                { [S.contractLinesParent]: made },
              );
            const seen = await same(S.soOperation, made);
            besideOf(seen, [4, 4], SOLD);
          });
          await t.test('lines in the unit of their item', async () => {
            const seen = await same(
              DROP.operation,
              await order([
                ['5', 'EA'],
                ['2.5', 'EA'],
              ]),
            );
            besideOf(seen, [4, 2], ORDERED);
            await refused(
              DROP.operation,
              await order([
                ['4', 'EA'],
                ['2', 'CS'],
              ]),
              ...([
                SAID,
                S.app('sales_order_line_unit_id'),
                /Line 2 is in CS; .* no exact conversion to EA/u,
              ] as const),
            );
          });
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
