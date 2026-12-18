// postgres-suite: postgres-115 (estimate 120 s)
/**
 * UNIVERSAL-CALCULATIONS-1 on PostgreSQL: three owner formulas, typed in the
 * Customize formula editor's syntax and placed through `addDerivedValue`,
 * stored by the server's evaluator on create and edit:
 *
 *   weekend rental (a line): weekend days, billable weekdays with a minimum
 *     duration, gross, the header's customer discount, net (half even)
 *   commission (a record): a percent of the margin, zero on a loss
 *   labour (a record): regular hours x rate plus overtime at 1.5 after 8
 *
 * and the amounts a released record holds never move. Each silent-harm
 * assertion names its control (test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import * as customization from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { NS, rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  calculationsAuthored,
  CONTRACT,
  h,
  HEADER_PICKER,
  l,
  LINE_PICKER,
  LINES,
  PARENT,
} from '../helpers/universal-calculations-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const canonical = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
const table = (entityId: string) =>
  `north_star_module.${physicalNameFor('table', entityId)}`;
const column = (fieldId: string) => physicalNameFor('column', fieldId);

test(
  'UNIVERSAL-CALCULATIONS-1: owner formulas store exact, half-even amounts; a lookup stays in its company; a released amount never moves',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'universal-calculations',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const authored = calculationsAuthored();
        const runtime = await startRuntime(
          databaseUrl,
          'universal-calculations',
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
          const header = async (
            values: Record<string, string>,
            legalEntityId: string = COMPANY,
          ) => {
            const result = await world.invoke('custom_rental_contract_create', {
              recordId: randomUUID(),
              legalEntityId,
              values: {
                [h('name')]: 'Contract',
                [h('currency')]: 'USD',
                ...values,
              },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          let number = 0;
          const RENTAL = {
            [l('start')]: '2026-12-18', // Friday
            [l('end')]: '2026-12-21', // Monday
            [l('minimum_days')]: '5',
            [l('weekday_rate')]: '40.35',
            [l('weekend_rate')]: '25',
          };
          const line = (headerId: string, legalEntityId: string = COMPANY) =>
            world.invoke('custom_rental_contract_lines_create', {
              recordId: randomUUID(),
              legalEntityId,
              values: {
                [l('line_number')]: String(++number),
                [l('item')]: 'Lift',
                ...RENTAL,
              },
              relations: { [PARENT]: headerId },
            });
          const stored = async (entityId: string, recordId: string) => {
            const record = await world.read(
              entityId === LINES
                ? 'custom_rental_contract_lines'
                : 'custom_rental_contract',
              recordId,
            );
            return Object.fromEntries(
              Object.entries(record.values).map(([key, value]) => [
                key,
                canonical(value),
              ]),
            ) as Record<string, unknown>;
          };
          const editHeader = async (
            recordId: string,
            patch: Record<string, string | null>,
          ) => {
            const current = await world.read(
              'custom_rental_contract',
              recordId,
            );
            return world.invoke('custom_rental_contract_update', {
              recordId,
              expectedRevision: current.revision,
              patch,
            });
          };

          const contract = await header({
            [h('customer_discount')]: '10',
            [h('revenue')]: '1000.5',
            [h('cost')]: '600.25',
            [h('commission_rate')]: '0.1',
            [h('hours')]: '10.5',
            [h('labour_rate')]: '30.33',
          });
          const created = await line(contract.recordId);
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          const lineId = created.readBack!.recordId;

          await t.test(
            'the weekend rental stores half even, and the editor preview shows the stored value',
            async () => {
              const values = await stored(LINES, lineId);
              assert.equal(values[l('weekend_days')], '2');
              assert.equal(values[l('billable_weekdays')], '3');
              assert.equal(values[l('rental_gross')], '171.05');
              // 171.05 x 0.9 = 153.945: half even 153.94, never 153.95.
              assert.equal(
                values[l('rental_net')],
                '153.94',
                'rounding drift: the stored rental net is not half even',
              );
              const parsed = customization.parseFormula(
                'round([Rental gross] - [Rental gross] * [Discount share], 2, half_even)',
                LINE_PICKER,
              );
              assert.equal(parsed.status, 'parsed');
              const preview = customization.previewFormula(
                (parsed as { term: customization.DerivedValueTerm }).term,
                { precision: 18, scale: 2 },
                {
                  [l('rental_gross')]: String(values[l('rental_gross')]),
                  [l('discount_share')]: String(values[l('discount_share')]),
                },
              );
              assert.deepEqual(
                preview,
                { status: 'value', value: values[l('rental_net')] },
                'rounding drift: the preview differs from the stored amount',
              );
            },
          );

          await t.test(
            'commission and labour store on the record from its own fields',
            async () => {
              const values = await stored(CONTRACT, contract.recordId);
              assert.equal(values[h('margin')], '400.25');
              assert.equal(values[h('commission')], '40.02');
              assert.equal(values[h('regular_hours')], '8');
              assert.equal(values[h('overtime_hours')], '2.5');
              assert.equal(values[h('labour')], '356.39');
              const loss = await header({
                [h('revenue')]: '100',
                [h('cost')]: '150',
                [h('commission_rate')]: '0.1',
              });
              const lossValues = await stored(CONTRACT, loss.recordId);
              assert.equal(lossValues[h('margin')], '-50');
              assert.equal(lossValues[h('commission')], '0');
            },
          );

          await t.test(
            'a quotient under round stores the owner mode, rounded once (1.00 / 8 half even 0.12; 2.00 / 3 down 0.66)',
            async () => {
              const eighth = await header({ [h('split_amount')]: '1' });
              const values = await stored(CONTRACT, eighth.recordId);
              assert.equal(
                values[h('eighth_share')],
                '0.12',
                'double rounding: the stored quotient is not half even',
              );
              const third = await header({ [h('split_amount')]: '2' });
              const thirds = await stored(CONTRACT, third.recordId);
              assert.equal(
                thirds[h('third_share')],
                '0.66',
                'double rounding: the stored quotient is not rounded down',
              );
              const parsed = customization.parseFormula(
                'round([Split amount] / 8, 2, half_even)',
                HEADER_PICKER,
              );
              assert.deepEqual(
                customization.previewFormula(
                  (parsed as { term: customization.DerivedValueTerm }).term,
                  { precision: 18, scale: 2 },
                  { [h('split_amount')]: '1.00' },
                ),
                { status: 'value', value: values[h('eighth_share')] },
                'rounding drift: the preview differs from the stored quotient',
              );
            },
          );

          await t.test(
            'a draft edit recalculates in dependency order, in the same commit',
            async () => {
              const edited = await editHeader(contract.recordId, {
                [h('customer_discount')]: '20',
                [h('hours')]: '6',
              });
              assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
              const values = await stored(LINES, lineId);
              assert.equal(values[l('discount_share')], '0.2');
              assert.equal(values[l('rental_net')], '136.84');
              const head = await stored(CONTRACT, contract.recordId);
              assert.equal(head[h('overtime_hours')], '0');
              assert.equal(head[h('labour')], '181.98');
            },
          );

          await t.test(
            "a formula's header lookup never reads another company's record",
            async () => {
              const second = randomUUID();
              const company = await world.invoke('legal_entity_create', {
                recordId: second,
                values: {
                  [`${NS}:field.legal_entity_code`]: 'CALC-B',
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
              const foreign = await header(
                { [h('customer_discount')]: '50' },
                second,
              );
              const crossed = await outcomeOf(() => line(foreign.recordId));
              assert.deepEqual(
                crossed,
                { code: 'MODULE_DERIVED_HEADER_NOT_FOUND' },
                "a formula read another company's customer discount",
              );
              const rows = await pool.query<{ n: number }>(
                `SELECT count(*)::int AS n FROM ${table(LINES)}
                  WHERE ${column(`${PARENT}/target-record-id`)} = $1`,
                [foreign.recordId],
              );
              assert.equal(rows.rows[0]?.n, 0);
            },
          );

          await t.test(
            'a released record keeps its amounts: no edit recalculates them',
            async () => {
              const before = await stored(CONTRACT, contract.recordId);
              const lineBefore = await stored(LINES, lineId);
              const current = await world.read(
                'custom_rental_contract',
                contract.recordId,
              );
              const released = await world.invoke(
                'custom_rental_contract_action_release',
                {
                  recordId: contract.recordId,
                  expectedRevision: current.revision,
                },
              );
              assert.equal(
                released.outcome,
                'succeeded',
                JSON.stringify(released),
              );
              const headerEdit = await outcomeOf(() =>
                editHeader(contract.recordId, {
                  [h('customer_discount')]: '30',
                  [h('labour_rate')]: '99',
                }),
              );
              assert.notEqual(
                (headerEdit as { outcome?: string }).outcome,
                'succeeded',
                `a released record was recalculated: ${JSON.stringify(headerEdit)}`,
              );
              const lineRecord = await world.read(
                'custom_rental_contract_lines',
                lineId,
              );
              const lineEdit = await outcomeOf(() =>
                world.invoke('custom_rental_contract_lines_update', {
                  recordId: lineId,
                  expectedRevision: lineRecord.revision,
                  patch: { [l('weekday_rate')]: '99' },
                }),
              );
              assert.notEqual(
                (lineEdit as { outcome?: string }).outcome,
                'succeeded',
                `a released record's line was recalculated: ${JSON.stringify(lineEdit)}`,
              );
              const after = await stored(CONTRACT, contract.recordId);
              const lineAfter = await stored(LINES, lineId);
              assert.equal(after[h('labour')], before[h('labour')]);
              assert.equal(after[h('commission')], before[h('commission')]);
              assert.equal(
                lineAfter[l('rental_net')],
                lineBefore[l('rental_net')],
                "a released record's amount changed on recalculation",
              );
            },
          );
        } finally {
          await runtime.close();
        }
      },
    );
  },
);
