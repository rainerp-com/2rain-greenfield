"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PEOPLE = void 0;
exports.withHistoryWorld = withHistoryWorld;
/** HISTORY-1: the served application over change-history-fixture's types. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const field_value_format_js_1 = require("../../apps/web/src/field-value-format.js");
const record_changes_js_1 = require("../../apps/web/src/record-changes.js");
const change_history_fixture_js_1 = require("./change-history-fixture.js");
const item_cost_people_js_1 = require("./item-cost-people.js");
const order_entry_fixture_js_1 = require("./order-entry-fixture.js");
exports.PEOPLE = { buyer: 'Anna Example', manager: 'Ben Example' };
async function withHistoryWorld(run, release = (0, change_history_fixture_js_1.historyRelease)(), models) {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => run({ f, ...(await worldOf(f)) }), 'demo', 0, 0, release, false, undefined, models);
}
async function worldOf(f) {
    const { app, pool } = f;
    const { tenantId, environmentId } = app.runtime.identity;
    const as = (actor, read) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, read);
    const principals = {
        buyer: await as('buyer', (view) => view.principalId),
        manager: await as('manager', (view) => view.principalId),
    };
    // The demo's people have no sign-in, so no name; these two get one.
    for (const actor of ['buyer', 'manager'])
        await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,$5,'attended','active')`, [
            tenantId,
            environmentId,
            principals[actor],
            (0, node_crypto_1.randomBytes)(32),
            exports.PEOPLE[actor],
        ]);
    const named = (type, kind, values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [
        `${change_history_fixture_js_1.NS}:${kind}.${type}_${name}`,
        value,
    ]));
    const done = (result) => {
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack;
    };
    const read = (entityId, recordId, actor = 'manager', company = f.scope, all = false) => as(actor, async (view) => {
        const found = await app.runtime.recordChanges(view, company, { entityId, recordId }, all);
        return {
            found,
            words: found === null || found === 'withheld'
                ? null
                : (0, record_changes_js_1.changeWords)(view, found, field_value_format_js_1.displayFieldValue),
        };
    });
    return {
        as,
        principals,
        read,
        /** The five cells of every row, without the time. */
        rows: async (...ask) => {
            const { found, words } = await read(...ask);
            strict_1.default.ok(words, JSON.stringify(found));
            return {
                found: found,
                notes: words.notes,
                cells: words.rows.map(({ cells }) => cells.slice(1)),
                when: words.rows.map(({ cells }) => cells[0]),
            };
        },
        add: async (type, values, links = {}, actor = 'buyer') => done(await f.invoke(`${type}_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: f.scope,
            values: named(type, 'field', values),
            relations: named(type, 'relation', links),
        }, (0, node_crypto_1.randomUUID)(), actor)),
        edit: async (type, at, values, actor) => done(await f.invoke(`${type}_update`, {
            recordId: at.recordId,
            expectedRevision: at.revision,
            patch: named(type, 'field', values),
        }, (0, node_crypto_1.randomUUID)(), actor)),
        archive: async (type, at, actor) => done(await f.invoke(`${type}_archive`, { recordId: at.recordId, expectedRevision: at.revision }, (0, node_crypto_1.randomUUID)(), actor)),
        restore: async (type, at, actor) => done(await f.invoke(`${type}_restore`, { recordId: at.recordId, expectedRevision: at.revision }, (0, node_crypto_1.randomUUID)(), actor)),
        /** What a stored change says of its day; documents themselves never change. */
        onDays: async (recordId, days) => {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('ALTER TABLE platform.trust_business_change_documents DISABLE RULE trust_business_change_documents_reject_update');
                for (const [index, day] of days.entries())
                    await client.query(`UPDATE platform.trust_business_change_documents SET recorded_at=$3
              WHERE record_id=$1 AND revision=$2`, [recordId, index + 1, day]);
                await client.query('ALTER TABLE platform.trust_business_change_documents ENABLE RULE trust_business_change_documents_reject_update');
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
        },
        /** Gives one person exactly these rights; see rolesOf. */
        rolesFor: (actor) => (0, item_cost_people_js_1.rolesOf)(pool, app.runtime.identity, principals[actor]),
    };
}
