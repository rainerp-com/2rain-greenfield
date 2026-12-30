"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-649 (estimate 230 s)
/**
 * RECORD-PARTS-1 on PostgreSQL: on a part its company placed, a missing right is
 * said, never told as nothing. A repair with 120.00 of parts and 150.00 of
 * income in the books and two hours at 40.00 (80.00) comes to -50.00; another
 * repair has nothing at all. Whoever may not read the ledger, or not the time,
 * reads the same words on both, and a page nobody arranged says nothing new.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const cost_object_source_js_1 = require("../../packages/canonical-model/src/cost-object-source.js");
const time_entries_source_js_1 = require("../../packages/canonical-model/src/time-entries-source.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const known_for_page_js_1 = require("../../packages/customization/src/known-for-page.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const fill_form_fixture_js_1 = require("../helpers/fill-form-fixture.js");
const labour_cost_fixture_js_1 = require("../helpers/labour-cost-fixture.js");
const time_clock_fixture_js_1 = require("../helpers/time-clock-fixture.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const PAGE = `${agent_world_js_1.NS}:surface.${time_clock_world_js_1.REPAIR}_detail`;
const LEDGER = 'northstar.ledger:permission.journal_read';
const entry = (source, columns) => ({
    source,
    show: 'table',
    columns: columns.map(({ columnId }) => ({ columnId })),
});
const cost = (of) => entry(cost_object_source_js_1.COST_SOURCES[of].sourceId, cost_object_source_js_1.COST_SOURCES[of].columns);
/** Each kind of cost in a part of its own: none hides behind another. */
const COSTS = Object.keys(cost_object_source_js_1.COST_SOURCES);
const PARTS = [
    {
        label: 'How did it go',
        entries: [entry(time_entries_source_js_1.TIME_SOURCE, time_entries_source_js_1.TIME_COLUMNS), cost('margin')],
    },
    { label: 'Put right', entries: [entry(time_entries_source_js_1.CORRECTED_SOURCE, time_entries_source_js_1.CORRECTED_COLUMNS)] },
    ...COSTS.map((of) => ({ label: `Cost ${of}`, entries: [cost(of)] })),
];
function release(arranged) {
    const base = (0, labour_cost_fixture_js_1.readApp)();
    const chain = [...(0, labour_cost_fixture_js_1.labourCostChain)(base)];
    if (arranged)
        for (const part of PARTS) {
            const authored = (0, labour_cost_fixture_js_1.labourCostAuthored)(base, chain);
            const known = (0, known_for_page_js_1.knownForPages)(authored)(authored.surfaces.find(({ surfaceId }) => surfaceId === PAGE));
            chain.push((0, index_js_1.layoutCommand)({ ...(0, fill_form_fixture_js_1.layoutOf)(authored, PAGE, 'detail'), known }, { action: 'addPart', part }));
        }
    const authored = (0, labour_cost_fixture_js_1.labourCostAuthored)(base, chain);
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
}
/** Ana holds the right by a role of her own; nobody else has it any more. */
async function hersAlone(w, permission, resource) {
    const at = [w.tenant, w.environment];
    await w.admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp()
      WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND revoked_at IS NULL`, [...at, permission]);
    const role = (0, node_crypto_1.randomUUID)();
    await w.admin.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [...at, role, `hers-${role}`]);
    await w.admin.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)', [...at, role, permission, resource]);
    await w.admin.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)', [...at, w.ana.principal, role, agent_world_js_1.COMPANY]);
}
/** 120.00 of parts and 150.00 of income on the repair, as the books hold them. */
async function post(w, recordId) {
    const db = await w.admin.connect();
    try {
        await db.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)", [w.tenant, w.environment, w.ana.principal]);
        await db.query('SELECT north_star_internal.ledger_provision_company($1)', [
            agent_world_js_1.COMPANY,
        ]);
        await db.query("SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')", [agent_world_js_1.COMPANY]);
        const account = {};
        for (const kind of ['cash', 'revenue', 'cost_of_sales']) {
            account[kind] = (0, node_crypto_1.randomUUID)();
            await db.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
                agent_world_js_1.COMPANY,
                account[kind],
                String(1000 * (1 + Object.keys(account).length)),
                `northstar.ledger:role.${kind}`,
                kind,
            ]);
        }
        const costObject = {
            dimensionId: 'costObject',
            entityId: time_clock_fixture_js_1.repairOrderId,
            recordId,
        };
        for (const [debit, credit, amount] of [
            ['cost_of_sales', 'cash', 12_000],
            ['cash', 'revenue', 15_000],
        ])
            await db.query(`SELECT north_star_internal.ledger_write_entry((SELECT release_id FROM platform.active_release_pointers
           WHERE (tenant_id,environment_id)=($1,$2)),$3,'manual','{"civil":"2026-03-01"}','CAD',$4,$5,NULL)`, [
                w.tenant,
                w.environment,
                agent_world_js_1.COMPANY,
                JSON.stringify([
                    { of: debit, side: 'D' },
                    { of: credit, side: 'C' },
                ].map(({ of, side }) => ({
                    accountId: account[of],
                    side,
                    amount,
                    ...(of !== 'cash' && { costObject }),
                }))),
                { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
            ]);
    }
    finally {
        db.release(true);
    }
}
/** Every part of the page with its words, by its heading. */
async function partsOf(w, actor, recordId) {
    const page = await w.run(actor, (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?${new URLSearchParams({
        surface: PAGE,
        record: recordId,
        [(0, time_clock_world_js_1.SCOPE)(time_clock_world_js_1.REPAIR)]: agent_world_js_1.COMPANY,
    }).toString()}`, w.world.runtime));
    strict_1.default.equal(page.statusCode, 200, page.html.slice(0, 500));
    return Object.fromEntries(page.html
        .split(/(?=<section )/u)
        .filter((one) => one.includes('data-record-part='))
        .map((one) => {
        const [, title = '', rest = ''] = /<h2>(.*?)<\/h2>([\s\S]*?)<\/section>/u.exec(one) ?? [];
        return [
            title,
            rest
                .replaceAll(/<[^>]*>/gu, ' ')
                .replaceAll(/\s+/gu, ' ')
                .trim(),
        ];
    }));
}
/** Two repairs: one with two hours at 40.00 and postings, one with nothing. */
async function repairs(w) {
    await w.link(w.ana);
    await w.link(w.ben);
    const full = await w.record(time_clock_world_js_1.REPAIR, 'Boiler');
    const none = await w.record(time_clock_world_js_1.REPAIR, 'Empty');
    await w.clock('2031-05-06T07:00:00Z');
    const rated = await w.invoke(w.ana.actor, `${time_clock_world_js_1.REPAIR}_set_rate`, {
        recordId: full,
        arguments: {
            workerRecordId: w.ben.worker,
            effectiveFrom: '2031-05-01',
            rate: '40.00',
            currency: 'CAD',
        },
    });
    strict_1.default.equal(rated.outcome, 'succeeded', JSON.stringify(rated));
    await w.clock('2031-05-06T08:00:00Z');
    const { entryId } = await w.clockIn(w.ben, time_clock_world_js_1.REPAIR, full);
    await w.clock('2031-05-06T10:00:00Z');
    await w.clockOut(w.ben, time_clock_world_js_1.REPAIR, full, String(entryId), 1);
    await w.clock('2031-05-06T12:00:00Z');
    await post(w, full);
    return { full, none };
}
const NO = 'Not shown to you.';
const FIGURES = /120|150|80\.00|50\.00|0\.00 |CAD/u;
(0, node_test_1.default)('placed parts: who may not read the ledger, or not the time, is told so in the same words, with and without anything posted', async (t) => {
    const w = await (0, time_clock_world_js_1.timeWorld)('record-parts-rights', release(true));
    const { full, none } = await repairs(w);
    await hersAlone(w, LEDGER, 'northstar.ledger:capability.journal');
    await t.test('Ana reads 2.00 h and -50.00', async () => {
        const seen = await partsOf(w, 'manager', full);
        strict_1.default.match(seen['How did it go'], /2\.00 h/u);
        strict_1.default.match(seen['How did it go'], /-50\.00/u);
        for (const words of Object.values(seen))
            strict_1.default.notEqual(words, NO);
        // Nothing is held back from her where there is nothing either.
        for (const words of Object.values(await partsOf(w, 'manager', none)))
            strict_1.default.doesNotMatch(words, /Not shown to you\./u);
    });
    await t.test('Ben, without the ledger: his hours, and “Not shown to you.” for every cost', async () => {
        const [seen, empty] = [
            await partsOf(w, 'buyer', full),
            await partsOf(w, 'buyer', none),
        ];
        strict_1.default.match(seen['How did it go'], /2\.00 h .*Not shown to you\.$/u);
        strict_1.default.match(empty['How did it go'], /No time recorded yet\. Not shown to you\.$/u);
        for (const of of COSTS) {
            strict_1.default.equal(seen[`Cost ${of}`], NO, of);
            strict_1.default.equal(empty[`Cost ${of}`], NO, of);
        }
        for (const words of [...Object.values(seen), ...Object.values(empty)])
            strict_1.default.doesNotMatch(words, FIGURES);
        // He may read the time: that nothing was put right is not held back.
        strict_1.default.equal(seen['Put right'], undefined);
    });
    await t.test('Ben, without the Time read as well: not one word tells the two repairs apart', async () => {
        await hersAlone(w, (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR), time_clock_fixture_js_1.repairOrderId);
        const seen = await partsOf(w, 'buyer', full);
        strict_1.default.equal(seen['How did it go'], `${NO} ${NO}`);
        strict_1.default.equal(seen['Put right'], NO);
        strict_1.default.deepEqual(seen, await partsOf(w, 'buyer', none));
        strict_1.default.match((await partsOf(w, 'manager', full))['How did it go'], /2\.00 h/u);
    });
});
(0, node_test_1.default)('a page nobody arranged says nothing new to who holds neither right', async () => {
    const w = await (0, time_clock_world_js_1.timeWorld)('record-parts-rights-default', release(false));
    const { full } = await repairs(w);
    await hersAlone(w, LEDGER, 'northstar.ledger:capability.journal');
    await hersAlone(w, (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR), time_clock_fixture_js_1.repairOrderId);
    const hers = Object.values(await partsOf(w, 'manager', full)).join(' ');
    strict_1.default.match(hers, /2\.00 h/u);
    strict_1.default.match(hers, /-50\.00/u);
    for (const words of Object.values(await partsOf(w, 'buyer', full))) {
        strict_1.default.doesNotMatch(words, /Not shown to you\./u);
        strict_1.default.doesNotMatch(words, /2\.00 h|-50\.00/u);
    }
});
