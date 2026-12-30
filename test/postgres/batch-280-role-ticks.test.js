"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-781 (estimate 20 s)
/**
 * BATCH-280: ROLE-PDF-1, ONE-SHOP-ROLE-1, READ-LINK-90-1 and SOLE-GIVER-1 on
 * one text. Each tick waits for the yes of its own name whatever the other one
 * has, the database and the worker say the same, and a role that holds a tick
 * beside "Correct time" is more than that right.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const postgres_js_1 = require("../helpers/postgres.js");
const sole_giver_fixture_js_1 = require("../helpers/sole-giver-fixture.js");
const time_corrections_fixture_js_1 = require("../helpers/time-corrections-fixture.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const role = (...choices) => ({
    kind: 'saveStaffRole',
    role: { choices },
});
const person = {
    kind: 'declareResultMark',
    person: 'northstar.app:relation.custom_shop_manager',
};
const set = (...patches) => ({ kind: 'changeSet', patches });
(0, node_test_1.default)('two ticks, each with a yes of its own', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('batch-280-role-ticks', async ({ pool }) => {
        const installer = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(installer, await (0, migrations_js_1.loadMigrations)((0, node_path_1.resolve)('db/migrations')));
        }
        finally {
            installer.release();
        }
        await t.test('the database and the worker wait for the same', async () => {
            const waits = async (change, opened) => {
                const scope = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    // As if each were open one day: only what is asked matters here.
                    await client.query("SET LOCAL session_replication_role='replica'");
                    await client.query(`INSERT INTO north_star_internal.staff_change_admissions(tenant_id,environment_id,change_kind,opened,opened_by,ruling)
               SELECT $1,$2,n,true,session_user,'test ruling: the owner on this one' FROM unnest($3::text[]) n`, [...scope, opened]);
                    const { rows } = await client.query('SELECT north_star_internal.staff_part_waits($1,$2,$3) AS waits', [...scope, JSON.stringify(change)]);
                    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(change, (0, staff_review_kinds_js_1.openedKinds)(opened)), rows[0].waits, `the worker and the database differ: ${JSON.stringify(change)} with ${opened.join()}`);
                    return rows[0].waits;
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            const papers = role('makePapers');
            const own = role('ownResult');
            const both = role('makePapers', 'ownResult');
            for (const [change, opened, expected] of [
                [papers, ['roleChoices'], true],
                [own, ['roleChoices'], true],
                [both, ['roleChoices'], true],
                [papers, ['roleChoices', 'rolePapers'], false],
                [own, ['roleChoices', 'rolePapers'], true],
                [both, ['roleChoices', 'rolePapers'], true],
                [papers, ['roleChoices', 'ownResult'], true],
                [own, ['roleChoices', 'ownResult'], false],
                [both, ['roleChoices', 'ownResult'], true],
                [both, ['roleChoices', 'ownResult', 'rolePapers'], false],
                [both, ['ownResult', 'rolePapers'], true],
                [role('items'), ['roleChoices'], false],
                // The link that says whose shop it is, alone and in a set.
                [person, ['rolePapers'], true],
                [set(person), ['roleChoices', 'rolePapers'], true],
                [set(person), ['ownResult'], false],
                // No name opens a link that is readable for days.
                [
                    set({
                        kind: 'declareCustomerLink',
                        maximumLifetimeHours: 8,
                        readableDays: 90,
                    }),
                    ['roleChoices', 'ownResult', 'rolePapers', 'declareCustomerLink'],
                    true,
                ],
                [
                    set({ kind: 'declareCustomerLink', maximumLifetimeHours: 8 }),
                    [],
                    false,
                ],
                // LINES-MOVE-1, STAGE-BILLS-1 and RENT-STOPS-1 keep their rows.
                [
                    set({
                        kind: 'declareDocumentGeneration',
                        steps: [{ kind: 'moveLines' }],
                    }),
                    ['roleChoices', 'ownResult', 'rolePapers'],
                    true,
                ],
                [
                    set({
                        kind: 'declareDocumentGeneration',
                        steps: [{ kind: 'rules' }],
                    }),
                    ['roleChoices', 'ownResult', 'rolePapers'],
                    true,
                ],
                [
                    set({ kind: 'addBookingSlotTasks', tasks: [{ moments: {} }] }),
                    ['roleChoices', 'ownResult', 'rolePapers'],
                    true,
                ],
            ])
                strict_1.default.equal(await waits(change, opened), expected, `${JSON.stringify(change)} with ${opened.join()}`);
        });
        await t.test('beside “Correct time” a tick or the shared names are a grant more, so nobody gives themself such a role', async () => {
            const definition = (0, index_js_1.normalizeApplicationPackage)((0, sole_giver_fixture_js_1.soleGiverApplication)().authored);
            const right = (0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(time_billing_fixture_js_1.VISIT);
            const reads = definition.permissions
                .filter(({ action }) => action === 'read')
                .map(({ permissionId }) => permissionId);
            const allowed = (await pool.query('SELECT north_star_internal.staff_selected_grants($1,north_star_internal.staff_time_rights($1),false) AS allowed', [JSON.stringify(definition)])).rows[0].allowed.map((pair) => pair.join(' '));
            strict_1.default.ok(allowed.some((pair) => pair.startsWith(right)));
            for (const choices of [
                ['makePapers'],
                ['ownResult'],
                ['makePapers', 'ownResult'],
            ]) {
                const chosen = {
                    applicationPermissions: [right, ...reads],
                    choices,
                };
                const { grants } = (await pool.query('SELECT north_star_internal.staff_choice_grants($1,$2) AS grants', [JSON.stringify(definition), JSON.stringify(chosen)])).rows[0];
                strict_1.default.deepEqual(grants, (0, index_js_1.roleChoiceGrants)(definition, chosen));
                const own = grants.filter(([id]) => id.endsWith('.own_result_read'));
                const papers = grants.filter(([id]) => id.includes(':permission.document_paper_'));
                strict_1.default.equal(own.length, choices.includes('ownResult') ? 1 : 0);
                strict_1.default.equal(papers.length > 0, choices.includes('makePapers'));
                for (const pair of grants)
                    strict_1.default.ok(!allowed.includes(pair.join(' ')), `${pair.join(' ')} counts as the right to correct time`);
            }
            strict_1.default.ok(!allowed.some((pair) => pair.startsWith(index_js_1.SHARED_NAMES_PERMISSION_ID)));
        });
    });
});
