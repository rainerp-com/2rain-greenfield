// postgres-suite: postgres-302 (estimate 118 s)
/**
 * RUNNING-CHARGE-2 on PostgreSQL: a list and a record page show what a record
 * has been charged so far, split into billed and not yet billed. Two price
 * rules bill the agreement (time weekly in advance, and a one-off fee).
 *
 * - The part not yet billed is what Generate then drafts, to the cent, and
 *   the total never counts a billed period again.
 * - A price or a record change shows at the next look.
 * - Without the price permission, or without the invoice permission, there is
 *   no column and no panel: never a zero.
 * - Looking writes nothing.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { oneListAway } from '../helpers/one-list-away.js';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import {
  CHARGE_SOURCE,
  OVER_BILLED_SOURCE,
} from '../../packages/canonical-model/src/charge-source.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  civil,
  withBillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';
import {
  buyer,
  cellsOf,
  cents,
  chargePages,
  chargeReads,
} from '../helpers/charge-so-far-reads.js';
import { placedWords } from '../helpers/record-part-pages.js';
import { AGREEMENT, ENDS, STARTS } from '../helpers/role-binding-fixture.js';

const NS = 'northstar.app:';

test(
  'RUNNING-CHARGE-2: the charge so far is what is billed plus what Generate would draft, for people who may see both',
  { timeout: 1_200_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'charge-so-far',
      { chargeColumn: true, fees: { rates: { cleaning: '25' } } },
      { daily: '30' },
      async (w) => {
        const { read, charge, drafted } = chargeReads(w);
        const pages = await chargePages(w);
        const table = w.physical(AGREEMENT);
        /** Every row Generate could write, as one number per table. */
        const written = async () =>
          (
            await w.pool.query<Record<string, string>>(
              `SELECT (SELECT count(*) FROM platform.billing_service_coverage) AS coverage,
                      (SELECT count(*) FROM platform.billing_charge_sets) AS sets,
                      (SELECT count(*) FROM platform.billing_charge_lines) AS lines,
                      (SELECT count(*) FROM platform.open_item_supplied_lines) AS supplied,
                      (SELECT count(*) FROM platform.semantic_operation_receipts) AS receipts`,
            )
          ).rows[0]!;
        const grant = async (permission: string, revoked: boolean) => {
          const changed = await w.pool.query(
            `UPDATE platform.current_policy_permission_grants g
                SET revoked_at = ${revoked ? 'transaction_timestamp()' : 'NULL'}
               FROM platform.current_policy_roles r
              WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                AND r.role_key = 'local-demo-full-release'
                AND g.tenant_id = $1 AND g.environment_id = $2 AND g.permission_id = $3`,
            [w.tenant, w.environment, `${NS}permission.${permission}`],
          );
          assert.equal(changed.rowCount, 1, permission);
        };
        try {
          const aspen = await w.service('Aspen', undefined, {
            starts: -10,
            ends: null,
          });
          await t.test(
            'before and after Generate: the unbilled part is the draft, and nothing is counted twice',
            async () => {
              const id = aspen.hire.recordId;
              // Two weeks opened: 14 days at 30 in advance, and the 25 fee.
              const before = await written();
              const first = await charge(id);
              assert.deepEqual(
                [first.billed, first.unbilled, first.total, first.currency],
                ['0.00', '445.00', '445.00', 'CAD'],
              );
              assert.ok(Math.abs(Date.parse(first.asOf) - Date.now()) < 60_000);
              const record = await pages.record(id);
              assert.match(
                record,
                /data-known="northstar\.billing:source\.charge_so_far"/u,
              );
              assert.match(record, /Not yet billed<\/dt><dd>CAD 445\.00/u);
              assert.match(
                await pages.list(),
                /0\.00 billed, 445\.00 not yet/u,
              );
              assert.deepEqual(await written(), before, 'looking wrote a row');

              assert.equal(await w.generate(id), 'succeeded');
              assert.equal(
                await drafted(aspen),
                cents(first.unbilled),
                'Generate must draft exactly the part shown as not yet billed',
              );
              const after = await charge(id);
              assert.deepEqual(
                [after.billed, after.unbilled, after.total],
                ['445.00', '0.00', '445.00'],
                'a billed period must not be counted again',
              );
              const [line] = await aspen.lines();
              assert.equal(await w.issue(line!.note, '445'), 'succeeded');
              const issued = await charge(id);
              assert.deepEqual(
                [issued.billed, issued.unbilled],
                ['445.00', '0.00'],
              );
              assert.equal(await w.voidNote(line!.note), 'succeeded');
              const voided = await charge(id);
              assert.deepEqual(
                [voided.billed, voided.unbilled],
                ['0.00', '445.00'],
                'a voided invoice is owed again',
              );
            },
          );

          await t.test(
            'a price change and a changed record show at the next look, and still equal the draft',
            async () => {
              const [elm, hazel] = [
                await w.service('Elm', undefined, { starts: -10, ends: null }),
                await w.service('Hazel', undefined, {
                  starts: -10,
                  ends: null,
                }),
              ];
              const ids = [elm.hire.recordId, hazel.hire.recordId];
              const shown = async () => {
                const cells = cellsOf(await read(ids));
                return ids.map((id) => {
                  const cell = cells[id]!;
                  assert.ok(cell.status === 'charge', JSON.stringify(cell));
                  return cell.unbilled;
                });
              };
              // Two weeks opened: 14 days at 30, and the fee.
              assert.deepEqual(await shown(), ['445.00', '445.00']);
              await w.overrideRates(elm.customer, { daily: '40' });
              assert.deepEqual(
                await shown(),
                ['585.00', '445.00'],
                'a customer’s own price moves that customer’s row only',
              );
              await w.updateAgreement(ids[1]!, {
                [STARTS]: civil(-3),
                [ENDS]: civil(2),
              });
              const changed = await shown();
              assert.notEqual(changed[1], '445.00', 'the new dates must show');
              for (const [k, service] of [elm, hazel].entries()) {
                assert.equal(await w.generate(ids[k]!), 'succeeded');
                assert.equal(await drafted(service), cents(changed[k]!));
              }
            },
          );

          await t.test(
            'a record that cannot be billed says why, and the others still show',
            async () => {
              const later = await w.service('Birch', undefined, {
                starts: null,
                ends: null,
              });
              const cells = cellsOf(
                await read([later.hire.recordId, aspen.hire.recordId]),
              );
              const refused = cells[later.hire.recordId]!;
              assert.ok(refused.status === 'refused', JSON.stringify(refused));
              assert.match(refused.reason, /no agreed start yet/u);
              assert.equal(cells[aspen.hire.recordId]!.status, 'charge');
            },
          );

          await t.test(
            'a record of another company shows no figure',
            async () => {
              const other = randomUUID();
              const created = await w.world.invoke('legal_entity_create', {
                recordId: other,
                relations: {},
                values: {
                  [`${NS}field.legal_entity_name`]: 'Second company',
                  [`${NS}field.legal_entity_code`]: 'SECOND',
                  [`${NS}field.legal_entity_is_default`]: false,
                  [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
              });
              assert.equal(created.outcome, 'succeeded');
              const moved = await w.service('Cedar');
              await w.pool.query(
                `UPDATE ${table.table} SET ${table.company} = $1 WHERE record_id = $2`,
                [other, moved.hire.recordId],
              );
              const cells = cellsOf(
                await read([aspen.hire.recordId, moved.hire.recordId]),
              );
              assert.equal(
                cells[moved.hire.recordId]!.status,
                'refused',
                'a record of another company must show no figure',
              );
              assert.equal(cells[aspen.hire.recordId]!.status, 'charge');
              // A page of several companies has no single figure to show.
              assert.deepEqual(await read([aspen.hire.recordId], null), {
                status: 'withheld',
              });
            },
          );

          await t.test(
            'without the price permission, or without the invoice permission, nothing is shown',
            async () => {
              // RECORD-PARTS-1: on a part the company placed it is said that a
              // right is missing, the same where nothing was ever billed.
              const fresh = await w.service('Nothing billed');
              const placed = async (recordId: string) => {
                const {
                  rows: [row],
                } = await w.pool.query<{ revision: number }>(
                  `SELECT revision::int AS revision FROM ${table.table} WHERE record_id = $1`,
                  [recordId],
                );
                return w.world.runtime.entry.run(buyer, (view) =>
                  placedWords(
                    {
                      view,
                      engines: w.world.runtime,
                      company: COMPANY,
                      record: {
                        entityId: AGREEMENT,
                        recordId,
                        revision: row!.revision,
                      },
                    },
                    CHARGE_SOURCE,
                    OVER_BILLED_SOURCE,
                  ),
                );
              };
              const both = [aspen.hire.recordId, fresh.hire.recordId];
              for (const id of both) {
                const told = await placed(id);
                assert.match(told[CHARGE_SOURCE]!, /CAD/u);
                assert.equal(told[OVER_BILLED_SOURCE], null);
              }
              for (const permission of [
                'custom_agreement_billing_quote',
                'custom_agreement_fees_billing_quote',
                'custom_fee_note_read',
                'custom_fee_note_lines_read',
              ]) {
                await grant(permission, true);
                try {
                  assert.deepEqual(
                    await read([aspen.hire.recordId]),
                    { status: 'withheld' },
                    `a person without ${permission} must not see the figure`,
                  );
                  for (const id of both)
                    assert.deepEqual(
                      await placed(id),
                      {
                        [CHARGE_SOURCE]: 'Not shown to you.',
                        [OVER_BILLED_SOURCE]: 'Not shown to you.',
                      },
                      `a placed part says nothing without ${permission}`,
                    );
                  assert.doesNotMatch(
                    await pages.record(aspen.hire.recordId),
                    /Charge so far/u,
                  );
                  const list = await pages.list();
                  assert.doesNotMatch(list, /Charge so far/u);
                  assert.doesNotMatch(list, /not yet billed/u);
                } finally {
                  await grant(permission, false);
                }
              }
            },
          );

          await t.test(
            'the page functions check the grants and the size themselves',
            async () => {
              const principal = await w.world.runtime.entry.run(
                buyer,
                async (view) => view.principalId,
              );
              const db = await w.pool.connect();
              const page = (company: string, records: readonly string[]) =>
                db.query(
                  'SELECT * FROM platform.billing_charges_page($1,$2,$3,$4)',
                  [company, AGREEMENT, records, ['agreement-weekly']],
                );
              const refused = async (
                run: () => Promise<unknown>,
                expected: Record<string, unknown>,
              ) => {
                await db.query('SAVEPOINT refused');
                await assert.rejects(run, expected);
                await db.query('ROLLBACK TO SAVEPOINT refused');
              };
              try {
                await db.query('BEGIN');
                await db.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [w.tenant, w.environment, principal],
                );
                await db.query('SET LOCAL ROLE north_star_runtime');
                assert.equal(
                  (await page(COMPANY, [aspen.hire.recordId])).rowCount,
                  1,
                );
                const many = Array.from({ length: 51 }, () => randomUUID());
                await refused(() => page(COMPANY, many), {
                  message: /BILLING_CHARGES_PAGE_INVALID/u,
                });
                await refused(
                  () =>
                    db.query(
                      'SELECT * FROM platform.billing_quote_terms_page(gen_random_uuid(),$1,$2,$3)',
                      [COMPANY, '{}', many],
                    ),
                  { code: '42501' },
                );
                await db.query(
                  "SELECT set_config('north_star.principal_id',$1,true)",
                  [randomUUID()],
                );
                await refused(() => page(COMPANY, [aspen.hire.recordId]), {
                  code: '42501',
                });
              } finally {
                await db.query('ROLLBACK');
                db.release();
              }
            },
          );

          await t.test(
            'without one list, each in turn, no other charge',
            async () => {
              const { asked } = await oneListAway({
                admin: w.pool,
                gateway: w.world.runtime.queryGateway,
                run: (work) =>
                  w.world.runtime.entry.run(
                    { headers: { cookie: 'northstar-demo-actor=manager' } },
                    (view) => work(view as never),
                  ),
                company: COMPANY,
              });
              assert.deepEqual(asked, [
                'northstar.charge:figure.so_far_custom_agreement',
              ]);
            },
          );

          await t.test(
            'a list of 1,000 records shows a page of 25 within 3 seconds; a 26th record is refused',
            async () => {
              const columns = (
                await w.pool.query<{ name: string }>(
                  `SELECT quote_ident(a.attname) AS name FROM pg_attribute a
                    WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''`,
                  [table.table],
                )
              ).rows.map((row) => row.name);
              const model = await w.service('Model');
              await w.pool.query(
                `INSERT INTO ${table.table} (${columns.join(',')})
                 SELECT ${columns.map((c) => (c === 'record_id' ? 'gen_random_uuid()' : `s.${c}`)).join(',')}
                   FROM ${table.table} s, generate_series(1,1000) WHERE s.record_id = $1`,
                [model.hire.recordId],
              );
              const ids = (
                await w.pool.query<{ id: string }>(
                  `SELECT record_id::text AS id FROM ${table.table}
                    WHERE ${table.relation(`${NS}relation.custom_agreement_customer`)} = $1 LIMIT 25`,
                  [model.customer],
                )
              ).rows.map((row) => row.id);
              const timings: number[] = [];
              for (let run = 0; run < 4; run += 1) {
                const started = performance.now();
                const cells = cellsOf(await read(ids));
                timings.push(performance.now() - started);
                assert.equal(Object.keys(cells).length, 25);
                for (const cell of Object.values(cells))
                  assert.ok(
                    cell.status === 'charge' && cell.total === '210.00',
                    JSON.stringify(cell),
                  );
              }
              const started = performance.now();
              const html = await pages.list('2');
              const whole = performance.now() - started;
              // The records share one name, so which of them page 2 holds is
              // not fixed: one of the earlier cases' may be there too, and the
              // one without a start shows its reason instead of a figure.
              const shown = [
                ...html.matchAll(/data-figure-note>[^<]* billed, /gu),
              ].length;
              const refused = [
                ...html.matchAll(/data-figure-note>(?![^<]* billed, )/gu),
              ].length;
              assert.equal(shown + refused, 25, 'every row must be answered');
              assert.ok(shown >= 20, `${String(shown)} rows show a figure`);
              t.diagnostic(
                `25 charges: ${timings.map((ms) => ms.toFixed(0)).join(', ')} ms; whole list page over 1,000 records: ${whole.toFixed(0)} ms`,
              );
              assert.ok(Math.max(...timings) < 3_000, timings.join(', '));
              await assert.rejects(
                read([...ids, randomUUID()]),
                /at most 25 distinct records/u,
              );
            },
          );
        } finally {
          await pages.close();
        }
      },
    );
  },
);
