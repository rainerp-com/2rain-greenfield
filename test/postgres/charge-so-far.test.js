"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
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
const strict_1 = __importDefault(require("node:assert/strict"));
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const node_crypto_1 = require("node:crypto");
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const charge_source_js_1 = require("../../packages/canonical-model/src/charge-source.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const charge_so_far_reads_js_1 = require("../helpers/charge-so-far-reads.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const NS = 'northstar.app:';
(0, node_test_1.default)('RUNNING-CHARGE-2: the charge so far is what is billed plus what Generate would draft, for people who may see both', { timeout: 1_200_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('charge-so-far', { chargeColumn: true, fees: { rates: { cleaning: '25' } } }, { daily: '30' }, async (w) => {
        const { read, charge, drafted } = (0, charge_so_far_reads_js_1.chargeReads)(w);
        const pages = await (0, charge_so_far_reads_js_1.chargePages)(w);
        const table = w.physical(role_binding_fixture_js_1.AGREEMENT);
        /** Every row Generate could write, as one number per table. */
        const written = async () => (await w.pool.query(`SELECT (SELECT count(*) FROM platform.billing_service_coverage) AS coverage,
                      (SELECT count(*) FROM platform.billing_charge_sets) AS sets,
                      (SELECT count(*) FROM platform.billing_charge_lines) AS lines,
                      (SELECT count(*) FROM platform.open_item_supplied_lines) AS supplied,
                      (SELECT count(*) FROM platform.semantic_operation_receipts) AS receipts`)).rows[0];
        const grant = async (permission, revoked) => {
            const changed = await w.pool.query(`UPDATE platform.current_policy_permission_grants g
                SET revoked_at = ${revoked ? 'transaction_timestamp()' : 'NULL'}
               FROM platform.current_policy_roles r
              WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                AND r.role_key = 'local-demo-full-release'
                AND g.tenant_id = $1 AND g.environment_id = $2 AND g.permission_id = $3`, [w.tenant, w.environment, `${NS}permission.${permission}`]);
            strict_1.default.equal(changed.rowCount, 1, permission);
        };
        try {
            const aspen = await w.service('Aspen', undefined, {
                starts: -10,
                ends: null,
            });
            await t.test('before and after Generate: the unbilled part is the draft, and nothing is counted twice', async () => {
                const id = aspen.hire.recordId;
                // Two weeks opened: 14 days at 30 in advance, and the 25 fee.
                const before = await written();
                const first = await charge(id);
                strict_1.default.deepEqual([first.billed, first.unbilled, first.total, first.currency], ['0.00', '445.00', '445.00', 'CAD']);
                strict_1.default.ok(Math.abs(Date.parse(first.asOf) - Date.now()) < 60_000);
                const record = await pages.record(id);
                strict_1.default.match(record, /data-known="northstar\.billing:source\.charge_so_far"/u);
                strict_1.default.match(record, /Not yet billed<\/dt><dd>CAD 445\.00/u);
                strict_1.default.match(await pages.list(), /0\.00 billed, 445\.00 not yet/u);
                strict_1.default.deepEqual(await written(), before, 'looking wrote a row');
                strict_1.default.equal(await w.generate(id), 'succeeded');
                strict_1.default.equal(await drafted(aspen), (0, charge_so_far_reads_js_1.cents)(first.unbilled), 'Generate must draft exactly the part shown as not yet billed');
                const after = await charge(id);
                strict_1.default.deepEqual([after.billed, after.unbilled, after.total], ['445.00', '0.00', '445.00'], 'a billed period must not be counted again');
                const [line] = await aspen.lines();
                strict_1.default.equal(await w.issue(line.note, '445'), 'succeeded');
                const issued = await charge(id);
                strict_1.default.deepEqual([issued.billed, issued.unbilled], ['445.00', '0.00']);
                strict_1.default.equal(await w.voidNote(line.note), 'succeeded');
                const voided = await charge(id);
                strict_1.default.deepEqual([voided.billed, voided.unbilled], ['0.00', '445.00'], 'a voided invoice is owed again');
            });
            await t.test('a price change and a changed record show at the next look, and still equal the draft', async () => {
                const [elm, hazel] = [
                    await w.service('Elm', undefined, { starts: -10, ends: null }),
                    await w.service('Hazel', undefined, {
                        starts: -10,
                        ends: null,
                    }),
                ];
                const ids = [elm.hire.recordId, hazel.hire.recordId];
                const shown = async () => {
                    const cells = (0, charge_so_far_reads_js_1.cellsOf)(await read(ids));
                    return ids.map((id) => {
                        const cell = cells[id];
                        strict_1.default.ok(cell.status === 'charge', JSON.stringify(cell));
                        return cell.unbilled;
                    });
                };
                // Two weeks opened: 14 days at 30, and the fee.
                strict_1.default.deepEqual(await shown(), ['445.00', '445.00']);
                await w.overrideRates(elm.customer, { daily: '40' });
                strict_1.default.deepEqual(await shown(), ['585.00', '445.00'], 'a customer’s own price moves that customer’s row only');
                await w.updateAgreement(ids[1], {
                    [role_binding_fixture_js_1.STARTS]: (0, billing_drafts_world_js_1.civil)(-3),
                    [role_binding_fixture_js_1.ENDS]: (0, billing_drafts_world_js_1.civil)(2),
                });
                const changed = await shown();
                strict_1.default.notEqual(changed[1], '445.00', 'the new dates must show');
                for (const [k, service] of [elm, hazel].entries()) {
                    strict_1.default.equal(await w.generate(ids[k]), 'succeeded');
                    strict_1.default.equal(await drafted(service), (0, charge_so_far_reads_js_1.cents)(changed[k]));
                }
            });
            await t.test('a record that cannot be billed says why, and the others still show', async () => {
                const later = await w.service('Birch', undefined, {
                    starts: null,
                    ends: null,
                });
                const cells = (0, charge_so_far_reads_js_1.cellsOf)(await read([later.hire.recordId, aspen.hire.recordId]));
                const refused = cells[later.hire.recordId];
                strict_1.default.ok(refused.status === 'refused', JSON.stringify(refused));
                strict_1.default.match(refused.reason, /no agreed start yet/u);
                strict_1.default.equal(cells[aspen.hire.recordId].status, 'charge');
            });
            await t.test('a record of another company shows no figure', async () => {
                const other = (0, node_crypto_1.randomUUID)();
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
                strict_1.default.equal(created.outcome, 'succeeded');
                const moved = await w.service('Cedar');
                await w.pool.query(`UPDATE ${table.table} SET ${table.company} = $1 WHERE record_id = $2`, [other, moved.hire.recordId]);
                const cells = (0, charge_so_far_reads_js_1.cellsOf)(await read([aspen.hire.recordId, moved.hire.recordId]));
                strict_1.default.equal(cells[moved.hire.recordId].status, 'refused', 'a record of another company must show no figure');
                strict_1.default.equal(cells[aspen.hire.recordId].status, 'charge');
                // A page of several companies has no single figure to show.
                strict_1.default.deepEqual(await read([aspen.hire.recordId], null), {
                    status: 'withheld',
                });
            });
            await t.test('without the price permission, or without the invoice permission, nothing is shown', async () => {
                // RECORD-PARTS-1: on a part the company placed it is said that a
                // right is missing, the same where nothing was ever billed.
                const fresh = await w.service('Nothing billed');
                const placed = async (recordId) => {
                    const { rows: [row], } = await w.pool.query(`SELECT revision::int AS revision FROM ${table.table} WHERE record_id = $1`, [recordId]);
                    return w.world.runtime.entry.run(charge_so_far_reads_js_1.buyer, (view) => (0, record_part_pages_js_1.placedWords)({
                        view,
                        engines: w.world.runtime,
                        company: agent_world_js_1.COMPANY,
                        record: {
                            entityId: role_binding_fixture_js_1.AGREEMENT,
                            recordId,
                            revision: row.revision,
                        },
                    }, charge_source_js_1.CHARGE_SOURCE, charge_source_js_1.OVER_BILLED_SOURCE));
                };
                const both = [aspen.hire.recordId, fresh.hire.recordId];
                for (const id of both) {
                    const told = await placed(id);
                    strict_1.default.match(told[charge_source_js_1.CHARGE_SOURCE], /CAD/u);
                    strict_1.default.equal(told[charge_source_js_1.OVER_BILLED_SOURCE], null);
                }
                for (const permission of [
                    'custom_agreement_billing_quote',
                    'custom_agreement_fees_billing_quote',
                    'custom_fee_note_read',
                    'custom_fee_note_lines_read',
                ]) {
                    await grant(permission, true);
                    try {
                        strict_1.default.deepEqual(await read([aspen.hire.recordId]), { status: 'withheld' }, `a person without ${permission} must not see the figure`);
                        for (const id of both)
                            strict_1.default.deepEqual(await placed(id), {
                                [charge_source_js_1.CHARGE_SOURCE]: 'Not shown to you.',
                                [charge_source_js_1.OVER_BILLED_SOURCE]: 'Not shown to you.',
                            }, `a placed part says nothing without ${permission}`);
                        strict_1.default.doesNotMatch(await pages.record(aspen.hire.recordId), /Charge so far/u);
                        const list = await pages.list();
                        strict_1.default.doesNotMatch(list, /Charge so far/u);
                        strict_1.default.doesNotMatch(list, /not yet billed/u);
                    }
                    finally {
                        await grant(permission, false);
                    }
                }
            });
            await t.test('the page functions check the grants and the size themselves', async () => {
                const principal = await w.world.runtime.entry.run(charge_so_far_reads_js_1.buyer, async (view) => view.principalId);
                const db = await w.pool.connect();
                const page = (company, records) => db.query('SELECT * FROM platform.billing_charges_page($1,$2,$3,$4)', [company, role_binding_fixture_js_1.AGREEMENT, records, ['agreement-weekly']]);
                const refused = async (run, expected) => {
                    await db.query('SAVEPOINT refused');
                    await strict_1.default.rejects(run, expected);
                    await db.query('ROLLBACK TO SAVEPOINT refused');
                };
                try {
                    await db.query('BEGIN');
                    await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [w.tenant, w.environment, principal]);
                    await db.query('SET LOCAL ROLE north_star_runtime');
                    strict_1.default.equal((await page(agent_world_js_1.COMPANY, [aspen.hire.recordId])).rowCount, 1);
                    const many = Array.from({ length: 51 }, () => (0, node_crypto_1.randomUUID)());
                    await refused(() => page(agent_world_js_1.COMPANY, many), {
                        message: /BILLING_CHARGES_PAGE_INVALID/u,
                    });
                    await refused(() => db.query('SELECT * FROM platform.billing_quote_terms_page(gen_random_uuid(),$1,$2,$3)', [agent_world_js_1.COMPANY, '{}', many]), { code: '42501' });
                    await db.query("SELECT set_config('north_star.principal_id',$1,true)", [(0, node_crypto_1.randomUUID)()]);
                    await refused(() => page(agent_world_js_1.COMPANY, [aspen.hire.recordId]), {
                        code: '42501',
                    });
                }
                finally {
                    await db.query('ROLLBACK');
                    db.release();
                }
            });
            await t.test('without one list, each in turn, no other charge', async () => {
                const { asked } = await (0, one_list_away_js_1.oneListAway)({
                    admin: w.pool,
                    gateway: w.world.runtime.queryGateway,
                    run: (work) => w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => work(view)),
                    company: agent_world_js_1.COMPANY,
                });
                strict_1.default.deepEqual(asked, [
                    'northstar.charge:figure.so_far_custom_agreement',
                ]);
            });
            await t.test('a list of 1,000 records shows a page of 25 within 3 seconds; a 26th record is refused', async () => {
                const columns = (await w.pool.query(`SELECT quote_ident(a.attname) AS name FROM pg_attribute a
                    WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''`, [table.table])).rows.map((row) => row.name);
                const model = await w.service('Model');
                await w.pool.query(`INSERT INTO ${table.table} (${columns.join(',')})
                 SELECT ${columns.map((c) => (c === 'record_id' ? 'gen_random_uuid()' : `s.${c}`)).join(',')}
                   FROM ${table.table} s, generate_series(1,1000) WHERE s.record_id = $1`, [model.hire.recordId]);
                const ids = (await w.pool.query(`SELECT record_id::text AS id FROM ${table.table}
                    WHERE ${table.relation(`${NS}relation.custom_agreement_customer`)} = $1 LIMIT 25`, [model.customer])).rows.map((row) => row.id);
                const timings = [];
                for (let run = 0; run < 4; run += 1) {
                    const started = node_perf_hooks_1.performance.now();
                    const cells = (0, charge_so_far_reads_js_1.cellsOf)(await read(ids));
                    timings.push(node_perf_hooks_1.performance.now() - started);
                    strict_1.default.equal(Object.keys(cells).length, 25);
                    for (const cell of Object.values(cells))
                        strict_1.default.ok(cell.status === 'charge' && cell.total === '210.00', JSON.stringify(cell));
                }
                const started = node_perf_hooks_1.performance.now();
                const html = await pages.list('2');
                const whole = node_perf_hooks_1.performance.now() - started;
                // The records share one name, so which of them page 2 holds is
                // not fixed: one of the earlier cases' may be there too, and the
                // one without a start shows its reason instead of a figure.
                const shown = [
                    ...html.matchAll(/data-figure-note>[^<]* billed, /gu),
                ].length;
                const refused = [
                    ...html.matchAll(/data-figure-note>(?![^<]* billed, )/gu),
                ].length;
                strict_1.default.equal(shown + refused, 25, 'every row must be answered');
                strict_1.default.ok(shown >= 20, `${String(shown)} rows show a figure`);
                t.diagnostic(`25 charges: ${timings.map((ms) => ms.toFixed(0)).join(', ')} ms; whole list page over 1,000 records: ${whole.toFixed(0)} ms`);
                strict_1.default.ok(Math.max(...timings) < 3_000, timings.join(', '));
                await strict_1.default.rejects(read([...ids, (0, node_crypto_1.randomUUID)()]), /at most 25 distinct records/u);
            });
        }
        finally {
            await pages.close();
        }
    });
});
