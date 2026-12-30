"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-357 (estimate 329 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const record_template_binding_js_1 = require("../../packages/customization/src/record-template-binding.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const line_totals_suite_js_1 = require("../helpers/line-totals-suite.js");
(0, node_test_1.default)('LINE-TOTALS-s1 maximum: a shared contract with unconstrained operands verifies, refuses line N+1 on create and restore, and its concurrent line writes serialize without deadlock', { timeout: 900_000 }, async () => {
    await (0, line_totals_suite_js_1.withRental)('line-totals-maximum', {
        shared: true,
        validations: false,
        pathValidation: true,
        maximumLines: 3,
    }, async (world, pool) => {
        const { contract, line, lifecycle, read } = (0, line_totals_suite_js_1.arrange)(world, true);
        const full = await contract();
        const lines = [];
        for (let index = 0; index < 3; index += 1) {
            const created = await line(full.recordId, {
                days: '1',
                daily_rate: '1',
            });
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            lines.push(created.readBack);
        }
        strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(line(full.recordId, { days: '1', daily_rate: '1' })), /^MODULE_LINE_MAXIMUM_EXCEEDED /u, 'line N+1 was accepted on create');
        // Archive one, fill its place, and restoring it would be line N+1.
        const archived = await lifecycle('archive', lines[0]);
        strict_1.default.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
        strict_1.default.equal((await line(full.recordId, { days: '1', daily_rate: '1' })).outcome, 'succeeded');
        strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(lifecycle('restore', archived.readBack)), /^MODULE_LINE_MAXIMUM_EXCEEDED /u, 'a restore past the maximum was accepted');
        // The header lock is taken before the path read (prepareMutation's
        // FOR SHARE on the parent). Made deterministic: a third session holds
        // the header FOR UPDATE, both creates queue on it, then it is
        // released. Locked first, the two creates serialize on the header;
        // had the lock come after the path read, both would hold FOR SHARE
        // and each ask for NO KEY UPDATE, which deadlocks.
        const placed = await contract();
        for (let index = 0; index < 2; index += 1)
            strict_1.default.equal((await line(placed.recordId, { days: '1', daily_rate: '1' }))
                .outcome, 'succeeded');
        const headerTable = await (0, line_totals_suite_js_1.tableHolding)(pool, placed.recordId);
        const unplaced = await (0, line_totals_suite_js_1.deadlocks)(pool);
        const blocker = await pool.connect();
        let queued;
        try {
            await blocker.query('BEGIN');
            await blocker.query(`SELECT 1 FROM north_star_module.${(0, pg_1.escapeIdentifier)(headerTable)} WHERE record_id = $1 FOR UPDATE`, [placed.recordId]);
            const racing = [0, 1].map(() => (0, line_totals_suite_js_1.outcome)(line(placed.recordId, { days: '1', daily_rate: '1' })));
            await (0, line_totals_suite_js_1.lockWaiters)(pool, 2);
            await blocker.query('COMMIT');
            queued = await Promise.all(racing);
        }
        finally {
            await blocker.query('ROLLBACK').catch(() => undefined);
            blocker.release();
        }
        strict_1.default.equal(await (0, line_totals_suite_js_1.deadlocks)(pool, unplaced), unplaced, `line creates took the header lock after the path read and deadlocked: ${queued.join(' | ')}`);
        strict_1.default.equal(queued.filter((entry) => /"outcome":"succeeded"/u.test(entry)).length, 1, `two concurrent creates at max-1 did not serialize: ${queued.join(' | ')}`);
        // Two concurrent creates at maximum - 1 under a parent-path
        // validation: exactly one is refused by name, and none deadlocks. A
        // deadlock is retried once by the write path, so it is observed in
        // the database's own deadlock counter, not in the outcome.
        const before = await (0, line_totals_suite_js_1.deadlocks)(pool);
        for (let round = 0; round < 6; round += 1) {
            const header = await contract();
            for (let index = 0; index < 2; index += 1)
                strict_1.default.equal((await line(header.recordId, { days: '1', daily_rate: '1' }))
                    .outcome, 'succeeded');
            const raced = await Promise.all([0, 1].map(() => (0, line_totals_suite_js_1.outcome)(line(header.recordId, { days: '1', daily_rate: '1' }))));
            strict_1.default.equal(raced.filter((entry) => /"outcome":"succeeded"/u.test(entry))
                .length, 1, `two concurrent creates at max-1 did not serialize: ${raced.join(' | ')}`);
            strict_1.default.ok(raced.some((entry) => /^MODULE_LINE_MAXIMUM_EXCEEDED /u.test(entry)), `two concurrent creates at max-1 did not serialize: ${raced.join(' | ')}`);
        }
        strict_1.default.equal(await (0, line_totals_suite_js_1.deadlocks)(pool, before), before, 'concurrent line creates under a parent-path validation deadlocked');
        // A shared line's update and its archive never deadlock: both lock
        // the line before the header. Made deterministic: a third session
        // holds the line FOR SHARE, the update queues for the line first, the
        // archive second (and has waited past deadlock_timeout), and then the
        // line is released. Had the archive taken the header first, the
        // update would hold the line and wait on the header while the archive
        // held the header and waited on the line; the update, detecting it,
        // would lose and find the line archived on its retry.
        const header = await contract();
        const created = await line(header.recordId, {
            days: '2',
            daily_rate: '5',
        });
        strict_1.default.equal(created.outcome, 'succeeded');
        const record = created.readBack;
        const table = await (0, line_totals_suite_js_1.tableHolding)(pool, record.recordId);
        const ordered = await (0, line_totals_suite_js_1.deadlocks)(pool);
        const holder = await pool.connect();
        let settled;
        try {
            await holder.query('BEGIN');
            await holder.query(`SELECT 1 FROM north_star_module.${(0, pg_1.escapeIdentifier)(table)} WHERE record_id = $1 FOR SHARE`, [record.recordId]);
            const updating = (0, line_totals_suite_js_1.outcome)(lifecycle('update', record, { daily_rate: '6' }));
            await (0, line_totals_suite_js_1.lockWaiters)(pool, 1);
            const archiving = (0, line_totals_suite_js_1.outcome)(lifecycle('archive', record));
            await (0, line_totals_suite_js_1.lockWaiters)(pool, 2);
            await new Promise((resolve) => setTimeout(resolve, 1_500));
            await holder.query('COMMIT');
            settled = await Promise.all([updating, archiving]);
        }
        finally {
            await holder.query('ROLLBACK').catch(() => undefined);
            holder.release();
        }
        strict_1.default.equal(await (0, line_totals_suite_js_1.deadlocks)(pool, ordered), ordered, `a shared update and an archive of one line deadlocked: ${settled.join(' | ')}`);
        strict_1.default.match(settled[0], /"outcome":"succeeded"/u, `a shared update and an archive of one line deadlocked: ${settled.join(' | ')}`);
        strict_1.default.match(settled[1], /^MODULE_REVISION_CONFLICT /u, settled[1]);
        // The amount is derived from what a caller sends.
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)((await read(lines[1].recordId)).values[line_totals_fixture_js_1.AMOUNT]), '1');
    });
});
(0, node_test_1.default)('LINE-TOTALS-s1 template: a template member line and an entered line each store their derived amount, and the header total is their sum', { timeout: 900_000 }, async () => {
    // A record-template binding on the contract form (maximum 200, the
    // compile minimum for a templated relation). Template columns carry no
    // decimal, so the amount's operands default when blank: one day at 40.00.
    await (0, line_totals_suite_js_1.withRental)('line-totals-template', { template: true, maximumLines: 200 }, async (world, _pool, install) => {
        const { read, header } = (0, line_totals_suite_js_1.arrange)(world);
        // Template verification needs the verifier connection, which only
        // the Customize service's admission has: the binding is activated
        // there, over the installed declaring release.
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: install.databaseUrl,
            tenantSlug: 'line-totals-template',
            compiledApplication: install.compiledApplication,
        });
        try {
            const offers = (await opened.service.targets()).templateBindings;
            const offer = offers.find((entry) => entry.frame.formId === line_totals_fixture_js_1.TEMPLATE_FORM);
            strict_1.default.ok(offer, 'the rental form offers no template binding');
            const drafted = await opened.service.draft((0, record_template_binding_js_1.draftTemplateBinding)(offers, {
                formId: line_totals_fixture_js_1.TEMPLATE_FORM,
                contextId: null,
                required: false,
                lifecycle: 'active',
                fields: offer.columns.map((column) => ({
                    fieldId: column.fieldId,
                    copyEligible: true,
                })),
            }), 'visualBuilder');
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            await opened.service.activate(drafted.patchId);
        }
        finally {
            await opened.close();
        }
        const library = world.runtime.recordTemplates;
        const run = (work) => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, work);
        const target = { company: agent_world_js_1.COMPANY, form: line_totals_fixture_js_1.TEMPLATE_FORM };
        const review = await run((view) => library.review(view, target, null, 0, {
            version: 1,
            label: 'Standard hire',
            columns: [{ fieldId: (0, line_totals_fixture_js_1.l)('item'), caption: 'Item' }],
            members: [
                {
                    key: 'delivery',
                    kind: 'row',
                    caption: 'Delivery',
                    cells: { [(0, line_totals_fixture_js_1.l)('item')]: 'Delivery' },
                },
            ],
        }));
        const published = await run((view) => library.publish(view, review.reviewId, review.digest));
        await run((view) => library.assign(view, target, 'wholeType', 0, published.revisionId));
        // One create inserts the template's member line (insert site one)
        // and one entered line (insert site two) under the new header.
        const entered = (0, node_crypto_1.randomUUID)();
        const input = {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            relations: {},
            values: { [(0, line_totals_fixture_js_1.h)('name')]: 'Templated hire', [(0, line_totals_fixture_js_1.h)('currency')]: 'USD' },
            templateLines: [
                {
                    recordId: entered,
                    values: {
                        [(0, line_totals_fixture_js_1.l)('item')]: 'Excavator',
                        [(0, line_totals_fixture_js_1.l)('days')]: '2',
                        [(0, line_totals_fixture_js_1.l)('daily_rate')]: '15',
                    },
                },
            ],
        };
        const key = (0, node_crypto_1.randomUUID)();
        await run((view) => library.prepareCreate(view, line_totals_fixture_js_1.TEMPLATE_FORM, key, input));
        const created = await world.invoke('custom_rental_contract_create', input, { idempotencyKey: key });
        strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
        const pin = await run((view) => library.application(view, target, input.recordId));
        const member = pin?.memberRows.delivery;
        strict_1.default.ok(member, JSON.stringify(pin));
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)((await read(member)).values[line_totals_fixture_js_1.AMOUNT]), '40', 'a template member line did not derive its amount');
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)((await read(entered)).values[line_totals_fixture_js_1.AMOUNT]), '30', 'an entered template line did not derive its amount');
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)((await header(input.recordId)).values[line_totals_fixture_js_1.TOTAL]), '70', 'the header total is not the sum of its template lines');
    });
});
(0, node_test_1.default)('LINE-TOTALS-s1 maximum: another company header id refuses as an unknown id and is never locked (G16 N1)', { timeout: 900_000 }, async () => {
    await (0, line_totals_suite_js_1.withRental)('line-totals-parent-oracle', { validations: false, maximumLines: 1 }, async (world, pool) => {
        const { contract, line } = (0, line_totals_suite_js_1.arrange)(world);
        const south = (0, node_crypto_1.randomUUID)();
        const created = await world.invoke('legal_entity_create', {
            recordId: south,
            values: {
                [`${line_totals_fixture_js_1.NS}:field.legal_entity_code`]: 'SOUTH',
                [`${line_totals_fixture_js_1.NS}:field.legal_entity_name`]: 'South',
                [`${line_totals_fixture_js_1.NS}:field.legal_entity_status`]: `${line_totals_fixture_js_1.NS}:option.legal_entity_status_active`,
                [`${line_totals_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
            },
        });
        strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
        // South's contract is at its line maximum.
        const southern = await contract(south);
        const filled = await line(southern.recordId, { days: '1', daily_rate: '1' }, south);
        strict_1.default.equal(filled.outcome, 'succeeded', JSON.stringify(filled));
        const unknown = await (0, line_totals_suite_js_1.outcome)(line((0, node_crypto_1.randomUUID)(), { days: '1', daily_rate: '1' }));
        strict_1.default.match(unknown, /^MODULE_RELATION_TARGET_NOT_FOUND /u);
        // South's header held by South's own writer: a line in the default
        // company naming it neither waits on that lock nor counts its lines.
        const table = await (0, line_totals_suite_js_1.tableHolding)(pool, southern.recordId);
        const holder = await pool.connect();
        try {
            await holder.query('BEGIN');
            await holder.query(`SELECT 1 FROM north_star_module.${(0, pg_1.escapeIdentifier)(table)}
              WHERE record_id = $1 FOR NO KEY UPDATE`, [southern.recordId]);
            let timer;
            const crossed = await Promise.race([
                (0, line_totals_suite_js_1.outcome)(line(southern.recordId, { days: '1', daily_rate: '1' })),
                new Promise((resolve) => {
                    timer = setTimeout(() => resolve('waited on the lock'), 15_000);
                }),
            ]);
            clearTimeout(timer);
            await holder.query('ROLLBACK');
            strict_1.default.equal(crossed, unknown, 'G16 line parent oracle: another company header id was told apart from an unknown id');
        }
        finally {
            await holder.query('ROLLBACK').catch(() => undefined);
            holder.release();
        }
    });
});
