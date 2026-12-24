// postgres-suite: postgres-311 (estimate 360 s)
/**
 * BATCH-264 on PostgreSQL, what no joined piece could show alone: one hire is
 * billed four ways onto one type of invoice. Its 28-day price is reached early
 * and billed with two percentages (FEE-28-1); the customer's charge is
 * collected onto that very draft (BILLED-CHARGE-1); its two tables of lines
 * are billed by two buttons (MANY-MAKERS-1). Issued, edited, pressed again,
 * voided and billed again: every cent once.
 *
 * Hires, hours and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  chargesTogether,
  TOGETHER,
} from '../helpers/charges-together-fixture.js';
import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import {
  controls,
  databaseSize,
  DAY,
  withHires,
  words,
} from '../helpers/rate-hires.js';

const NS = 'northstar.app:';
const START = '2026-05-04T10:00';
const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28Reached',
  rule: 'Time rates',
  units: ['day', 'week', 'fourWeek'],
  prices: ['100', '400', '1000'],
  percentages: ['Waiver', 'Eco fee'],
} as const;
const table = (local: string) =>
  `north_star_module.${physicalNameFor('table', `${NS}entity.${local}`)}`;
const col = (local: string) => physicalNameFor('column', `${NS}field.${local}`);
const link = (local: string) =>
  physicalNameFor('column', `${NS}relation.${local}/target-record-id`);
const LINES = `${HIRE_INVOICE}_lines`;

test(
  'time with its percentages, a collected charge and two tables of lines: each cent is billed once',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'charges-together',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review, customer }) => {
        const party = await customer('Together');
        const on = await hire(HIRES, START, 60, party);
        const publish = async (
          to: typeof on,
          percentages: readonly [eco: string, waiver: string],
          kind?: 'own',
        ) => {
          const priced = await review(
            to,
            [...HIRES.prices, ...percentages],
            kind,
          );
          const published = await to.post(
            controls(priced.html, 'confirmationGrant'),
          );
          assert.equal(published.status, 303, words(published.html));
          await publishedEarlier({ pool });
        };
        await publish(on, ['2', '12']);
        const books = await hireInvoices({ app, pool, world });
        const create = async (
          local: string,
          values: Record<string, string>,
          relations: Record<string, string>,
        ) => (await world.create(local, values, relations)).recordId;
        /** Any press or change; a refusal is what the person is told. */
        const act = async (
          operation: string,
          local: string,
          recordId: string,
          more: Record<string, unknown> = {},
        ): Promise<string> => {
          try {
            const { outcome } = await world.invoke(
              operation,
              {
                recordId,
                expectedRevision: await books.revision(local, recordId),
                ...more,
              } as never,
              { idempotencyKey: randomUUID() },
            );
            return outcome;
          } catch (error) {
            const said = error as Error & { lineRefusal?: { text: string } };
            return said.lineRefusal?.text ?? said.message;
          }
        };
        const patch = (local: string, id: string, field: string, to: string) =>
          act(`${local}_update`, local, id, {
            patch: { [`${NS}field.${local}_${field}`]: to },
          });
        /** A customer's live invoices: stage, then [words, amount]. */
        const invoicesOf = async (party: string) =>
          (
            await pool.query<{
              id: string;
              state: string;
              number: string | null;
              total: string;
              lines: [string, string][];
            }>(
              `SELECT i.record_id::text AS id, i.${col(`${HIRE_INVOICE}_number`)} AS number,
                      split_part(i.${physicalNameFor('column', `${NS}derived_state_field.machine.${HIRE_INVOICE}`)},'${HIRE_INVOICE}_',2) AS state,
                      sum(l.${col(`${LINES}_amount`)})::numeric(20,2)::text AS total,
                      jsonb_agg(jsonb_build_array(split_part(l.${col(`${LINES}_item`)},':',1), l.${col(`${LINES}_amount`)}::numeric(20,2)::text)
                        ORDER BY l.${col(`${LINES}_amount`)}) AS lines
                 FROM ${table(HIRE_INVOICE)} i JOIN ${table(LINES)} l ON l.${link(`${LINES}_parent`)}=i.record_id
                WHERE i.archived_at IS NULL AND l.archived_at IS NULL AND i.${link(`${HIRE_INVOICE}_customer`)}=$1
                GROUP BY 1,2,3 ORDER BY sum(l.${col(`${LINES}_amount`)}) DESC`,
              [party],
            )
          ).rows;
        const today = (
          await pool.query<{ day: string }>(
            'SELECT north_star_internal.business_day($1,$2,$3,now())::text AS day',
            [...books.scope],
          )
        ).rows[0]!.day;
        const issue = async (id: string, total: string) => {
          await books.date(id, today);
          const { rows } = await pool.query<{ id: string; revision: number }>(
            `SELECT record_id::text AS id, revision::int FROM ${table(LINES)}
              WHERE ${link(`${LINES}_parent`)}=$1 AND archived_at IS NULL ORDER BY 1`,
            [id],
          );
          const operation = `${HIRE_INVOICE}_action_issue`;
          await books.invoke(operation, {
            recordId: id,
            expectedRevision: await books.revision(HIRE_INVOICE, id),
            arguments: {
              total: total.replace(/\.?0+$/u, ''),
              postingDigest: (await previewPosting(pool, world, operation, id))
                .postingDigest,
              lineSetDigest: openItemLineSetDigest(
                rows.map((l) => ({ recordId: l.id, revision: l.revision })),
              ),
            },
          });
        };
        const collect = async (id: string) => {
          await books.invoke(`${HIRE_INVOICE}_update`, {
            recordId: id,
            expectedRevision: await books.revision(HIRE_INVOICE, id),
            patch: {
              [`${NS}field.${HIRE_INVOICE}_period_from`]: '2026-05-01',
              [`${NS}field.${HIRE_INVOICE}_period_to`]: '2026-05-31',
            },
          });
          return act(TOGETHER.collect, HIRE_INVOICE, id);
        };
        /** What the books hold as revenue and as owed by customers, in cents. */
        const held = async () =>
          (
            await pool.query<{ revenue: string; owed: string }>(
              `SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.account_code='4000'),0)::text AS revenue,
                      coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.account_code='1100'),0)::text AS owed
                 FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)`,
            )
          ).rows[0]!;
        const twice = async () => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              books.scope.slice(0, 2),
            );
            return (
              await client.query(
                'SELECT * FROM platform.open_item_billed_twice($1)',
                [COMPANY],
              )
            ).rows;
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        /** One hire of one customer, with every way to bill it. */
        const ways = (on: Awaited<ReturnType<typeof hire>>, party: string) => {
          const invoices = () => invoicesOf(party);
          const standing = async () =>
            (await invoices())
              .filter(({ state }) => state !== 'void')
              .map(({ state, total, lines }) => [
                state,
                total,
                lines.map(([, amount]) => amount),
              ]);
          const draft = async (total: string) => {
            const found = (await invoices()).filter(
              (one) => one.state === 'draft' && one.total === total,
            );
            assert.equal(found.length, 1, JSON.stringify(await invoices()));
            return found[0]!.id;
          };
          const line = (what: string, amount: string, at: string, n: string) =>
            create(
              `custom_hires_${at}`,
              { line_number: n, what, amount },
              { parent: on.recordId },
            );
          /** An approved charge of 1.5 at 100.00 for this customer. */
          const approved = async () => {
            const charge = await create(
              'custom_charge',
              {
                name: 'Call-out',
                currency: 'CAD',
                qty: '1.5',
                rate: '100',
                charged_on: '2026-05-10',
              },
              { customer: party },
            );
            assert.equal(
              await act(
                'custom_charge_action_approve',
                'custom_charge',
                charge,
              ),
              'succeeded',
            );
            return charge;
          };
          const press = (button: 'hours' | 'costs') =>
            act(TOGETHER[button], HIRES.local, on.recordId);
          /** All four, twice more: nothing is drafted a second time. */
          const nothingNew = async (then: unknown) => {
            for (let k = 0; k < 2; k += 1) {
              assert.match(await on.generate(), /Nothing new to charge\./u);
              for (const button of ['hours', 'costs'] as const)
                assert.match(await press(button), /Nothing new to bill/u);
            }
            assert.deepEqual(
              await standing(),
              then,
              'a press billed something a second time',
            );
            assert.deepEqual(await twice(), []);
          };

          return {
            invoices,
            standing,
            draft,
            line,
            approved,
            press,
            nothingNew,
          };
        };
        const { invoices, standing, draft, line, approved, press, nothingNew } =
          ways(on, party);
        await line('Fitting', '270', 'lines', '1');
        const cost = await line('Fuel', '40', 'costs', '1');
        await line('Permit', '15.5', 'costs', '2');
        const charge = await approved();
        const back = await on.out(null);
        await on.elapsed(18 * DAY);
        const RENT = ['20.00', '120.00', '150.00', '1000.00'];
        const WORK = ['15.50', '40.00', '270.00'];
        await t.test(
          'day 18: 1,000.00 with 120.00 and 20.00, the charge of 150.00 on the same draft; 325.50 of lines on one other draft',
          async () => {
            assert.match(await on.generate(), /Total CAD 1140\.00/u);
            assert.equal(await collect(await draft('1140.00')), 'succeeded');
            assert.equal(await press('costs'), 'succeeded');
            assert.equal(await press('hours'), 'succeeded');
            await nothingNew([
              ['draft', '1290.00', RENT],
              ['draft', '325.50', WORK],
            ]);
          },
        );

        await t.test(
          'both issued: the books hold 1,615.50, and no press bills again',
          async () => {
            await issue(await draft('1290.00'), '1290.00');
            await issue(await draft('325.50'), '325.50');
            assert.deepEqual(await held(), {
              revenue: '161550',
              owed: '161550',
            });
            await nothingNew([
              ['open', '1290.00', RENT],
              ['open', '325.50', WORK],
            ]);
          },
        );

        await t.test(
          'edited or archived after Issue: the line and the charge are refused, the charge by the number of its invoice; a note is not',
          async () => {
            const [rent] = await invoices();
            const ofLine =
              'This line is on an issued invoice; void that invoice before changing it.';
            const ofCharge = `it is on issued hire invoice ${rent!.number!}.`;
            for (const [said, told] of [
              [await patch('custom_hires_costs', cost, 'amount', '41'), ofLine],
              [
                await act(
                  'custom_hires_costs_archive',
                  'custom_hires_costs',
                  cost,
                ),
                ofLine,
              ],
              [await patch('custom_charge', charge, 'rate', '110'), ofCharge],
              [
                await act('custom_charge_archive', 'custom_charge', charge),
                ofCharge,
              ],
            ] as const)
              assert.ok(
                said.includes(told),
                `billed at another amount than the record has: ${said}`,
              );
            assert.equal(
              await patch('custom_charge', charge, 'note', 'Seen'),
              'succeeded',
            );
            await nothingNew([
              ['open', '1290.00', RENT],
              ['open', '325.50', WORK],
            ]);
          },
        );

        await t.test(
          'both voided and corrected: 1,140.00 with 165.00, and 326.50, once more and once',
          async () => {
            for (const { id } of await invoices()) await books.voidInvoice(id);
            assert.deepEqual(await held(), { revenue: '0', owed: '0' });
            assert.deepEqual(await standing(), []);
            assert.equal(
              await patch('custom_hires_costs', cost, 'amount', '41'),
              'succeeded',
            );
            assert.equal(
              await patch('custom_charge', charge, 'rate', '110'),
              'succeeded',
            );
            // The other order this time.
            assert.equal(await press('hours'), 'succeeded');
            assert.equal(await press('costs'), 'succeeded');
            assert.match(await on.generate(), /Total CAD 1140\.00/u);
            assert.equal(await collect(await draft('1140.00')), 'succeeded');
            const after = (state: string) => [
              [state, '1305.00', ['20.00', '120.00', '165.00', '1000.00']],
              [state, '326.50', ['15.50', '41.00', '270.00']],
            ];
            await nothingNew(after('draft'));
            await issue(await draft('1305.00'), '1305.00');
            await issue(await draft('326.50'), '326.50');
            await nothingNew(after('open'));
            assert.deepEqual(await held(), {
              revenue: '163150',
              owed: '163150',
            });
          },
        );

        await t.test(
          'back on day 30: the second period alone, 200.00 with 24.00 and 4.00',
          async () => {
            await back(30 * DAY);
            await on.elapsed(40 * DAY);
            assert.match(await on.generate(), /Total CAD 228\.00/u);
            const id = await draft('228.00');
            // The charge is on an issued invoice: this one finds none.
            await collect(id);
            await nothingNew([
              ['open', '1305.00', ['20.00', '120.00', '165.00', '1000.00']],
              ['open', '326.50', ['15.50', '41.00', '270.00']],
              ['draft', '228.00', ['4.00', '24.00', '200.00']],
            ]);
            await issue(id, '228.00');
            assert.deepEqual(await held(), {
              revenue: '185950',
              owed: '185950',
            });
          },
        );
        await t.test(
          'another customer, no eco fee, the charge on an invoice of its own: 1,120.00, 325.50 and 150.00 are 1,595.50; voided, corrected and billed again 1,267.50',
          async () => {
            const before = await held();
            const more = async () => {
              const now = await held();
              return [
                Number(now.revenue) - Number(before.revenue),
                Number(now.owed) - Number(before.owed),
              ];
            };
            const other = await customer('Of its own');
            const second = await hire(HIRES, START, 60, other);
            await publish(second, ['0', '12'], 'own');
            const w = ways(second, other);
            const hours = await w.line('Fitting', '270', 'lines', '1');
            await w.line('Fuel', '40', 'costs', '1');
            await w.line('Permit', '15.5', 'costs', '2');
            const charged = await w.approved();
            /** All of it on three invoices, in this order. */
            const billAll = async (rent: string) => {
              assert.ok(
                (await second.generate()).includes(`Total CAD ${rent}`),
              );
              assert.equal(await w.press('hours'), 'succeeded');
              assert.equal(await w.press('costs'), 'succeeded');
              const own = await create(
                HIRE_INVOICE,
                { name: 'Charges', currency: 'CAD' },
                { customer: other },
              );
              assert.equal(await collect(own), 'succeeded');
            };
            const issueAll = async () => {
              for (const { id, total } of await w.invoices())
                if ((await draftOf(id)) === 'draft') await issue(id, total);
            };
            const draftOf = async (id: string) =>
              (await w.invoices()).find((one) => one.id === id)!.state;
            const back = await second.out(null);
            await second.elapsed(18 * DAY);
            await billAll('1120.00');
            const first = (state: string) => [
              [state, '1120.00', ['120.00', '1000.00']],
              [state, '325.50', ['15.50', '40.00', '270.00']],
              [state, '150.00', ['150.00']],
            ];
            await w.nothingNew(first('draft'));
            await issueAll();
            assert.deepEqual(await more(), [159550, 159550]);
            await w.nothingNew(first('open'));
            for (const said of [
              await patch('custom_charge', charged, 'rate', '120'),
              await act('custom_charge_archive', 'custom_charge', charged),
              await patch('custom_hires_lines', hours, 'amount', '360'),
              await act(
                'custom_hires_lines_archive',
                'custom_hires_lines',
                hours,
              ),
            ])
              assert.match(
                said,
                /is on (?:an )?issued/u,
                'what an issued invoice says was changed',
              );
            // Back on day 20, and after 9 days in truth: 600.00 and 72.00.
            await back(20 * DAY);
            await second.correct({ end: -11 * DAY });
            await second.elapsed(40 * DAY);
            assert.match(
              words(await second.get()),
              /Billed 448\.00 \(with its percentages\) more than the time costs/u,
            );
            await w.nothingNew(first('open'));

            for (const { id } of await w.invoices())
              await books.voidInvoice(id);
            assert.deepEqual(await more(), [0, 0]);
            assert.equal(
              await patch('custom_charge', charged, 'rate', '120'),
              'succeeded',
            );
            assert.equal(
              await patch('custom_hires_lines', hours, 'amount', '360'),
              'succeeded',
            );
            await billAll('672.00');
            const again = (state: string) => [
              [state, '672.00', ['72.00', '600.00']],
              [state, '415.50', ['15.50', '40.00', '360.00']],
              [state, '180.00', ['180.00']],
            ];
            await w.nothingNew(again('draft'));
            await issueAll();
            await w.nothingNew(again('open'));
            assert.deepEqual(await more(), [126750, 126750]);
          },
        );
        t.diagnostic(await databaseSize(pool));
      },
      { onTestClock: true, more: chargesTogether() },
    );
  },
);
