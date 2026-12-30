"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-256 (estimate 88 s)
/**
 * X7-DATE-MATHS on PostgreSQL: a document line whose stored derived values
 * read and write dates and date-times. The declaring release is installed, so
 * release verification runs on the date maths and on the date-time rule. One
 * write derives every value, each stored at its own scale; one update
 * recomputes them; an absent operand withholds them; the rule compares two
 * instants. The zone is America/Toronto and the rental spans the fall-back
 * change (2026-11-01), so elapsed hours and civil days differ.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const date_maths_fixture_js_1 = require("../helpers/date-maths-fixture.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const civil = (text) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    civil: text,
});
(0, node_test_1.default)('X7 date maths: one write derives hours, civil days, a charge, a warranty end and a due-back time, each stored at its scale; an update recomputes them; an absent operand withholds them', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('date-maths', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Installing runs release verification on the declaring release.
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'date-maths', {
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)((0, date_maths_fixture_js_1.dateMathsAuthored)()),
        }).catch((error) => strict_1.default.fail(`the date-maths release failed to install: ${String(error.code)} ${error.message} ${JSON.stringify(error)} ${String(error.stack).slice(0, 3000)}`));
        try {
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(pool, {
                tenantId: null,
                timeZone: 'America/Toronto',
            });
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const created = await world.invoke('custom_rental_contract_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [(0, line_totals_fixture_js_1.h)('name')]: 'Autumn hire', [(0, line_totals_fixture_js_1.h)('currency')]: 'USD' },
            });
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            const header = created.readBack;
            let number = 0;
            const line = (values) => world.invoke('custom_rental_contract_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_totals_fixture_js_1.l)('line_number')]: String(++number),
                    [(0, line_totals_fixture_js_1.l)('item')]: 'Excavator',
                    ...values,
                },
                relations: { [line_totals_fixture_js_1.PARENT]: header.recordId },
            });
            const read = async (recordId) => {
                const result = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_lines_get`,
                    arguments: {
                        recordId,
                        [`${line_totals_fixture_js_1.NS}:parameter.custom_rental_contract_lines_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                    },
                }));
                strict_1.default.equal(result.records.length, 1, JSON.stringify(result));
                return result.records[0].values;
            };
            // 09:00 EDT Oct 31 to 10:20 EST Nov 1: 26 h 20 min elapsed
            // (26.33 h), one civil day and 1 h 20 min on the clock (2 days
            // charged, a part day counting whole); 26.33 x 12.50 = 329.125.
            const first = await line({
                [date_maths_fixture_js_1.OUT]: civil('2026-10-31T09:00'),
                [date_maths_fixture_js_1.BACK]: civil('2026-11-01T10:20'),
                [date_maths_fixture_js_1.HOURLY_RATE]: '12.5',
                [date_maths_fixture_js_1.SOLD]: '2026-03-01',
                [date_maths_fixture_js_1.WARRANTY_DAYS]: '365',
            });
            strict_1.default.equal(first.outcome, 'succeeded', JSON.stringify(first));
            const values = await read(first.readBack.recordId);
            strict_1.default.deepEqual([values[date_maths_fixture_js_1.HOURS], values[date_maths_fixture_js_1.DAYS_CHARGED], values[date_maths_fixture_js_1.CHARGE]], ['26.33', '2', '329.13'], `a duration or the charge reading it was not derived and stored at its scale: ${JSON.stringify(values)}`);
            strict_1.default.equal(values[date_maths_fixture_js_1.WARRANTY_END], '2027-03-01');
            const due = values[date_maths_fixture_js_1.DUE_BACK];
            // Two civil days after 09:00 EDT is 09:00 EST, 14:00 UTC.
            strict_1.default.equal(due.instant, '2026-11-02T14:00:00.000Z');
            strict_1.default.equal(due.civil, '2026-11-02T09:00:00.000');
            strict_1.default.equal(due.zone, 'America/Toronto');
            // One update recomputes every value from the new return, in one
            // UPDATE: 24 h elapsed, 23 h on the clock (1 day), 24 x 12.50.
            const updated = await world.invoke('custom_rental_contract_lines_update', {
                recordId: first.readBack.recordId,
                expectedRevision: first.readBack.revision,
                patch: { [date_maths_fixture_js_1.BACK]: civil('2026-11-01T08:00') },
            });
            strict_1.default.equal(updated.outcome, 'succeeded', JSON.stringify(updated));
            strict_1.default.equal(updated.readBack.revision, first.readBack.revision + 1);
            const after = await read(first.readBack.recordId);
            strict_1.default.deepEqual([after[date_maths_fixture_js_1.HOURS], after[date_maths_fixture_js_1.DAYS_CHARGED], after[date_maths_fixture_js_1.CHARGE]], ['24.00', '1', '300.00'], `an update did not recompute the durations from the new return: ${JSON.stringify(after)}`);
            strict_1.default.equal(after[date_maths_fixture_js_1.DUE_BACK].instant, '2026-11-02T14:00:00.000Z');
            // F2 (X7 fix round): a stored derived value is recomputed only
            // when one of its operands changes in the write. The stored warranty
            // end and days charged are set as if derived under other rules (a
            // tz database upgrade); an edit of only the item keeps them, and
            // an edit of an operand recomputes them.
            const table = (0, storage_js_1.physicalNameFor)('table', line_totals_fixture_js_1.LINES);
            await pool.query(`UPDATE north_star_module.${table}
                SET ${(0, storage_js_1.physicalNameFor)('column', date_maths_fixture_js_1.WARRANTY_END)} = DATE '2030-01-01',
                    ${(0, storage_js_1.physicalNameFor)('column', date_maths_fixture_js_1.DAYS_CHARGED)} = 7
              WHERE ${(0, storage_js_1.physicalNameFor)('column', (0, line_totals_fixture_js_1.l)('item'))} = $1
                AND ${(0, storage_js_1.physicalNameFor)('column', date_maths_fixture_js_1.SOLD)} = DATE '2026-03-01'`, ['Excavator']);
            const renamed = await world.invoke('custom_rental_contract_lines_update', {
                recordId: first.readBack.recordId,
                expectedRevision: updated.readBack.revision,
                patch: { [(0, line_totals_fixture_js_1.l)('item')]: 'Excavator (blue)' },
            });
            strict_1.default.equal(renamed.outcome, 'succeeded', JSON.stringify(renamed));
            const kept = await read(first.readBack.recordId);
            strict_1.default.deepEqual([kept[date_maths_fixture_js_1.WARRANTY_END], kept[date_maths_fixture_js_1.DAYS_CHARGED]], ['2030-01-01', '7'], `an edit of an unrelated field recomputed a stored derived value: ${JSON.stringify(kept)}`);
            const resold = await world.invoke('custom_rental_contract_lines_update', {
                recordId: first.readBack.recordId,
                expectedRevision: renamed.readBack.revision,
                patch: { [date_maths_fixture_js_1.SOLD]: '2026-03-02' },
            });
            strict_1.default.equal(resold.outcome, 'succeeded', JSON.stringify(resold));
            // The sale date's own value recomputes; days charged reads no
            // changed operand and keeps its stored value.
            const moved = await read(first.readBack.recordId);
            strict_1.default.deepEqual([moved[date_maths_fixture_js_1.WARRANTY_END], moved[date_maths_fixture_js_1.DAYS_CHARGED]], ['2027-03-02', '7'], `an edit recomputed a value none of whose operands changed: ${JSON.stringify(moved)}`);
            const reback = await world.invoke('custom_rental_contract_lines_update', {
                recordId: first.readBack.recordId,
                expectedRevision: resold.readBack.revision,
                patch: {
                    [date_maths_fixture_js_1.SOLD]: '2026-04-01',
                    [date_maths_fixture_js_1.BACK]: civil('2026-11-01T08:30'),
                },
            });
            strict_1.default.equal(reback.outcome, 'succeeded', JSON.stringify(reback));
            const recomputed = await read(first.readBack.recordId);
            strict_1.default.deepEqual([recomputed[date_maths_fixture_js_1.WARRANTY_END], recomputed[date_maths_fixture_js_1.DAYS_CHARGED]], ['2027-04-01', '1'], `an edit of an operand did not recompute: ${JSON.stringify(recomputed)}`);
            // N1 (X7 fix round): an absent derived value on a create is an
            // explicit NULL, never the column's SQL default.
            await pool.query(`ALTER TABLE north_star_module.${table}
               ALTER COLUMN ${(0, storage_js_1.physicalNameFor)('column', date_maths_fixture_js_1.WARRANTY_END)}
               SET DEFAULT DATE '1970-01-01'`);
            const unsold = await line({ [date_maths_fixture_js_1.OUT]: civil('2026-10-31T09:00') });
            strict_1.default.equal(unsold.outcome, 'succeeded', JSON.stringify(unsold));
            strict_1.default.equal((await read(unsold.readBack.recordId))[date_maths_fixture_js_1.WARRANTY_END], null, 'an absent derived date took the column default');
            await pool.query(`ALTER TABLE north_star_module.${table}
               ALTER COLUMN ${(0, storage_js_1.physicalNameFor)('column', date_maths_fixture_js_1.WARRANTY_END)}
               DROP DEFAULT`);
            // No return yet: every value reading it is withheld, never zero.
            const open = await line({
                [date_maths_fixture_js_1.OUT]: civil('2026-10-31T09:00'),
                [date_maths_fixture_js_1.HOURLY_RATE]: '12.5',
            });
            strict_1.default.equal(open.outcome, 'succeeded', JSON.stringify(open));
            const pending = await read(open.readBack.recordId);
            strict_1.default.deepEqual([pending[date_maths_fixture_js_1.HOURS], pending[date_maths_fixture_js_1.DAYS_CHARGED], pending[date_maths_fixture_js_1.CHARGE]], [null, null, null], `an absent return was priced: ${JSON.stringify(pending)}`);
            strict_1.default.equal(pending[date_maths_fixture_js_1.WARRANTY_END], null);
            // The rule compares instants: a return before the hand-out refuses.
            await strict_1.default.rejects(line({
                [date_maths_fixture_js_1.OUT]: civil('2026-10-31T09:00'),
                [date_maths_fixture_js_1.BACK]: civil('2026-10-31T08:59'),
            }), { code: 'MODULE_VALIDATION_REFUSED' }, 'a return before the hand-out was admitted');
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
