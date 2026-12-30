"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-378 (estimate 163 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const line_totals_suite_js_1 = require("../helpers/line-totals-suite.js");
(0, node_test_1.default)('LINE-TOTALS-s1 derive: a line stores its rounded amount on create and update, refuses a sent amount, and the header currency is create-only', { timeout: 900_000 }, async () => {
    await (0, line_totals_suite_js_1.withRental)('line-totals-derive', {}, async (world) => {
        const { contract, line, read } = (0, line_totals_suite_js_1.arrange)(world);
        const header = await contract();
        // Derived on create, read back by a plain GET: 1.5 x 0.33 = 0.495,
        // rounded half away from zero to 0.50.
        const first = await line(header.recordId, {
            days: '1.5',
            daily_rate: '0.33',
        });
        strict_1.default.equal(first.outcome, 'succeeded', JSON.stringify(first));
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)((await read(first.readBack.recordId)).values[line_totals_fixture_js_1.AMOUNT]), '0.5', 'a line create did not derive its amount');
        // A blank discount is priced as 0 (absentAs); 12.5% is applied exactly.
        const discounted = await line(header.recordId, {
            days: '1',
            daily_rate: '10',
            discount: '12.5',
        });
        strict_1.default.equal(discounted.outcome, 'succeeded');
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)(discounted.readBack.values[line_totals_fixture_js_1.AMOUNT]), '8.75', 'the read-back lost the stored derived value');
        // A rate-only update recomputes from the stored days (the merge).
        const updated = await world.invoke('custom_rental_contract_lines_update', {
            recordId: first.readBack.recordId,
            expectedRevision: first.readBack.revision,
            patch: { [(0, line_totals_fixture_js_1.l)('daily_rate')]: '0.5' },
        });
        strict_1.default.equal(updated.outcome, 'succeeded', JSON.stringify(updated));
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)((await read(first.readBack.recordId)).values[line_totals_fixture_js_1.AMOUNT]), '0.75', 'a rate-only update did not recompute the amount from the stored days');
        // A caller-sent amount is refused as a field outside the writable set.
        const sent = await (0, line_totals_suite_js_1.outcome)(line(header.recordId, { days: '1', daily_rate: '1', amount: '999' }));
        strict_1.default.match(sent, /^MODULE_FIELD_UNSUPPORTED operation input contains a field outside its writable set/u, 'a caller-sent derived amount was accepted');
        // An amount that does not fit its field refuses by name, never 22003.
        const overflow = await (0, line_totals_suite_js_1.outcome)(line(header.recordId, {
            days: '999999999',
            daily_rate: '999999999',
        }));
        strict_1.default.match(overflow, /^MODULE_DERIVED_VALUE_OVERFLOW /u, 'an overflowing derived amount was not refused by name');
        // Q2, declared as validations on the operands: a discount above 100
        // and a negative rate (stored-currency money against zero) refuse.
        const discount = await (0, line_totals_suite_js_1.outcome)(line(header.recordId, {
            days: '1',
            daily_rate: '1',
            discount: '150',
        }));
        strict_1.default.match(discount, /Use a discount from 0 to 100\./u, 'a 150% discount was accepted');
        const negative = await (0, line_totals_suite_js_1.outcome)(line(header.recordId, { days: '1', daily_rate: '-1' }));
        strict_1.default.match(negative, /The daily rate cannot be negative\./u, 'a negative stored-currency rate was accepted');
        // The header currency is create-only: an update naming it is refused.
        const currency = await (0, line_totals_suite_js_1.outcome)(world.invoke('custom_rental_contract_update', {
            recordId: header.recordId,
            expectedRevision: header.revision,
            patch: { [(0, line_totals_fixture_js_1.h)('currency')]: 'CAD' },
        }));
        strict_1.default.match(currency, /^MODULE_FIELD_UNSUPPORTED operation input contains a field outside its writable set/u, 'a create-only currency was changed on update');
        const renamed = await world.invoke('custom_rental_contract_update', {
            recordId: header.recordId,
            expectedRevision: header.revision,
            patch: { [(0, line_totals_fixture_js_1.h)('name')]: 'Summer hire' },
        });
        strict_1.default.equal(renamed.outcome, 'succeeded', JSON.stringify(renamed));
    });
});
(0, node_test_1.default)('LINE-TOTALS-s1 total: the header get reads the sum of its live lines, absent with an unpriced line, per company, and withheld without the line read', { timeout: 900_000 }, async () => {
    await (0, line_totals_suite_js_1.withRental)('line-totals-total', {}, async (world, pool) => {
        const { contract, line, lifecycle, header, get } = (0, line_totals_suite_js_1.arrange)(world);
        const north = await contract();
        const other = await contract(agent_world_js_1.COMPANY, 'USD', 'Autumn hire');
        for (const values of [
            { days: '1.5', daily_rate: '0.33' },
            { days: '1', daily_rate: '10', discount: '12.5' },
        ]) {
            const created = await line(north.recordId, values);
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
        }
        // Another contract's line of the same company.
        strict_1.default.equal((await line(other.recordId, { days: '7', daily_rate: '100' })).outcome, 'succeeded');
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)((await header(north.recordId)).values[line_totals_fixture_js_1.TOTAL]), '9.25', "the total counted another record's lines or missed its own");
        // An empty contract totals a typed zero.
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)((await header((await contract()).recordId)).values[line_totals_fixture_js_1.TOTAL]), '0');
        // One unpriced live line makes the total ABSENT, never a partial sum.
        const unpriced = await line(north.recordId, { days: '2' });
        strict_1.default.equal(unpriced.outcome, 'succeeded', JSON.stringify(unpriced));
        const absent = await header(north.recordId);
        strict_1.default.ok(Object.hasOwn(absent.values, line_totals_fixture_js_1.TOTAL));
        strict_1.default.equal(absent.values[line_totals_fixture_js_1.TOTAL], null, 'an unpriced line did not make the total absent');
        // Archived, it is left out again.
        const archived = await lifecycle('archive', unpriced.readBack);
        strict_1.default.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)((await header(north.recordId)).values[line_totals_fixture_js_1.TOTAL]), '9.25', 'an archived line was counted in the total');
        // Two companies in the SAME tenant and environment.
        const south = (0, node_crypto_1.randomUUID)();
        const southCreated = await world.invoke('legal_entity_create', {
            recordId: south,
            values: {
                [`${line_totals_fixture_js_1.NS}:field.legal_entity_code`]: 'SOUTH',
                [`${line_totals_fixture_js_1.NS}:field.legal_entity_name`]: 'South',
                [`${line_totals_fixture_js_1.NS}:field.legal_entity_status`]: `${line_totals_fixture_js_1.NS}:option.legal_entity_status_active`,
                [`${line_totals_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
            },
        });
        strict_1.default.equal(southCreated.outcome, 'succeeded');
        const southern = await contract(south);
        strict_1.default.equal((await line(southern.recordId, { days: '9', daily_rate: '999' }, south))
            .outcome, 'succeeded');
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)((await header(southern.recordId, south)).values[line_totals_fixture_js_1.TOTAL]), '8991');
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)((await header(north.recordId)).values[line_totals_fixture_js_1.TOTAL]), '9.25', "another company's line counted in the total");
        // A North-scoped principal is refused South's contract and its total.
        const { tenantId, environmentId } = world.runtime.identity;
        const narrowed = await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$3 WHERE (tenant_id,environment_id)=($1,$2) AND legal_entity_id IS NULL AND revoked_at IS NULL', [tenantId, environmentId, agent_world_js_1.COMPANY]);
        strict_1.default.ok(narrowed.rowCount);
        const crossed = await (0, line_totals_suite_js_1.outcome)(get('custom_rental_contract', southern.recordId, south));
        strict_1.default.doesNotMatch(crossed, /8991/u, "South's total reached North");
        strict_1.default.match(crossed, /SEMANTIC_QUERY_POLICY_DENIED|"records":\[\]/u);
        // Without the lines' read the total is WITHHELD and the header answered.
        const { permissionId } = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve((0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_lines_list`)));
        const removed = await pool.query(`DELETE FROM platform.current_policy_permission_grants
          WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3`, [tenantId, environmentId, permissionId]);
        strict_1.default.ok(removed.rowCount);
        const withheld = await header(north.recordId);
        strict_1.default.equal(withheld.values[(0, line_totals_fixture_js_1.h)('name')], 'Spring hire');
        strict_1.default.ok(!Object.hasOwn(withheld.values, line_totals_fixture_js_1.TOTAL) &&
            JSON.stringify(withheld.withheldFieldIds) === JSON.stringify([line_totals_fixture_js_1.TOTAL]), `a total over lines the reader cannot see was not withheld: ${JSON.stringify(withheld)}`);
    });
});
