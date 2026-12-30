"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-710 (estimate 120 s)
/**
 * PICK-LIST-1 on PostgreSQL: booked units on the list of the day. None is ever
 * left out without a word: one whose place is not filled in, one of a kind
 * with two links to a place and one the reader may not see stand on every
 * shop's list, under "No place known". A hire firm's trailers and cranes.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const to_take_source_js_1 = require("../../packages/postgres-provider/src/to-take-source.js");
const seed_js_1 = require("../../packages/domain/src/app/seed.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const pick_sheet_read_js_1 = require("../../packages/postgres-provider/src/pick-sheet-read.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const MONDAY = '2031-03-03';
const LOCATION = `${line_stock_world_js_1.NS}entity.location`;
function hireRelease() {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const type = (label, fields = []) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
    });
    const link = (entity, label) => ({
        kind: 'addLink',
        entity: (0, line_stock_fixture_js_1.ent)(entity),
        label,
        target: LOCATION,
    });
    const patches = [
        type('Trailer'),
        link('trailer', 'Kept at'),
        type('Crane'),
        link('crane', 'Home'),
        link('crane', 'Now at'),
        type('Hire', [{ label: 'Goes out on', type: 'date' }]),
    ];
    const applied = () => {
        const result = (0, index_js_1.applyCustomizationPatches)(base, patches, undefined, true);
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        return result.authored;
    };
    for (const [unit, label] of [
        ['trailer', 'Trailer'],
        ['crane', 'Crane'],
    ]) {
        const now = applied();
        const resource = (0, index_js_1.draftBookableResource)((0, index_js_1.bookableResourceTargets)(now), {
            kind: 'declareBookableResource',
            bookableResource: { action: 'declare', entityId: (0, line_stock_fixture_js_1.ent)(unit) },
        });
        patches.push(resource, (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(now), (0, index_js_1.bookingOwnerTargets)(now), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: (0, line_stock_fixture_js_1.ent)('hire'),
                resourceEntityId: (0, line_stock_fixture_js_1.ent)(unit),
                role: unit,
                roleLabel: label,
            },
        }, [resource]));
    }
    const authored = applied();
    authored.package = base.package;
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
}
(0, node_test_1.default)('PICK-LIST-1 booked units', { timeout: 600_000 }, async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('pick-sheet-booked', async (worlds) => {
        const world = await worlds.fresh('hires', hireRelease());
        const pool = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        const login = new URL(world.databaseUrl);
        login.username = 'north_star_runtime';
        const runtimePool = new pg_1.default.Pool({ connectionString: login.toString() });
        try {
            const { runtime } = world;
            const scope = {
                tenantId: runtime.identity.tenantId,
                environmentId: runtime.identity.environmentId,
            };
            const done = (result) => strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            const create = async (type, values, relations = {}) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                done(await world.invoke(`custom_${type}_create`, {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                        (0, line_stock_fixture_js_1.fld)(`${type}_${name}`),
                        value,
                    ])),
                    relations: Object.fromEntries(Object.entries(relations).map(([name, id]) => [
                        (0, line_stock_fixture_js_1.rel)(`${type}_${name}`),
                        id,
                    ])),
                }));
                return recordId;
            };
            const seeded = (0, seed_js_1.composedApplicationSeed)('distributor').find((r) => r.operationId === `${line_stock_world_js_1.NS}operation.location_create`);
            const shop = async (name) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                done(await world.invoke('location_create', {
                    recordId,
                    values: {
                        ...seeded.values,
                        [`${line_stock_world_js_1.NS}field.location_code`]: name,
                        [`${line_stock_world_js_1.NS}field.location_name`]: name,
                    },
                    relations: {},
                }));
                return recordId;
            };
            const [north, south] = [await shop('North'), await shop('South')];
            let days = 0;
            const hire = async (name, unit, resourceId, goes = MONDAY) => {
                const recordId = await create('hire', {
                    name,
                    ...(goes && { goes_out_on: goes }),
                });
                const start = new Date(Date.UTC(2031, 2, 3 + days++))
                    .toISOString()
                    .slice(0, 10);
                done(await world.invoke(`custom_hire_${unit}_hold`, {
                    recordId,
                    expectedRevision: 1,
                    arguments: {
                        resourceId,
                        quantity: '1',
                        interval: {
                            kind: 'time',
                            start: `${start}T08:00`,
                            end: `${start}T17:00`,
                        },
                    },
                }));
            };
            await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['pickList']);
            await (0, daily_stock_world_js_1.managerIsOwner)({ app: { runtime } }, pool, scope);
            const as = (work) => runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => work(view));
            const { dailyStock } = runtime;
            strict_1.default.equal(await as((view) => dailyStock.setPart(view, {
                company: agent_world_js_1.COMPANY,
                part: 'pickList',
                itemId: null,
                on: true,
            })), null);
            const choose = (unitPlaces) => as((view) => dailyStock.sheet.setSource(view, agent_world_js_1.COMPANY, {
                entityId: (0, line_stock_fixture_js_1.ent)('hire'),
                stages: [],
                dayField: (0, line_stock_fixture_js_1.fld)('hire_goes_out_on'),
                unitPlaces,
            }, true));
            strict_1.default.equal(await choose({}), null);
            const read = async (place, sheets = dailyStock.sheet) => {
                const sheet = await as((view) => sheets.sheet(view, agent_world_js_1.COMPANY, {
                    from: MONDAY,
                    to: MONDAY,
                    undated: false,
                }));
                strict_1.default.ok(!('withheld' in sheet), JSON.stringify(sheet));
                return (0, daily_stock_world_js_1.ofPlace)(sheet, place);
            };
            /** [place, what, for, why its place is not known] */
            const units = (sheet) => sheet.groups.flatMap((group) => group.units.map((unit) => [
                group.place,
                unit.what,
                unit.record.name,
                unit.noPlace ?? null,
            ]));
            const empty = await create('trailer', { name: 'Trailer 1' });
            const kept = await create('trailer', { name: 'Trailer 2' }, { kept_at: north });
            await hire('Hire 9', 'trailer', empty);
            await hire('Hire 10', 'trailer', kept);
            await t.test('one without a place stands on every shop’s list, with its name and its hire', async () => {
                const lost = [null, 'Trailer 1', 'Hire 9', 'empty'];
                strict_1.default.deepEqual(units(await read(south)), [lost]);
                strict_1.default.doesNotMatch((0, to_take_source_js_1.toTakeSaid)(await read(south)).join(' '), /Nothing is to be taken/u);
                strict_1.default.deepEqual(units(await read(north)), [
                    ['North', 'Trailer 2', 'Hire 10', null],
                    lost,
                ]);
                strict_1.default.deepEqual(units(await read(null)), units(await read(north)));
            });
            await t.test('a kind with two links to a place waits for the owner’s choice, and says so', async () => {
                const crane = await create('crane', { name: 'Crane 1' }, { home: north, now_at: south });
                await hire('Hire 11', 'crane', crane);
                const waits = [null, 'Crane 1', 'Hire 11', 'links'];
                for (const place of [north, south, null])
                    strict_1.default.ok(units(await read(place)).some((unit) => JSON.stringify(unit) === JSON.stringify(waits)));
                const offer = (await as((view) => dailyStock.sheet.offers(view, agent_world_js_1.COMPANY))).find(({ entityId }) => entityId === (0, line_stock_fixture_js_1.ent)('hire'));
                strict_1.default.deepEqual(offer.units
                    .map(({ links }) => links.map(({ label }) => label))
                    .sort((a, b) => a.length - b.length), [['Kept at'], ['Home', 'Now at']]);
                strict_1.default.match((await choose({ [(0, line_stock_fixture_js_1.ent)('crane')]: (0, line_stock_fixture_js_1.rel)('trailer_kept_at') })) ?? '', /do not have that link/u);
                strict_1.default.equal(await choose({ [(0, line_stock_fixture_js_1.ent)('crane')]: (0, line_stock_fixture_js_1.rel)('crane_now_at') }), null);
                strict_1.default.deepEqual(units(await read(south))[0], [
                    'South',
                    'Crane 1',
                    'Hire 11',
                    null,
                ]);
                strict_1.default.equal(units(await read(north)).some(([, what]) => what === 'Crane 1'), false);
                strict_1.default.equal(await choose({ [(0, line_stock_fixture_js_1.ent)('crane')]: 'off' }), null);
                strict_1.default.equal(units(await read(null)).some(([, what]) => what === 'Crane 1'), false);
            });
            await t.test('more hires of one day than one question reads: all are on it', async () => {
                for (let n = 0; n < 70; n++)
                    await hire(`Day hire ${String(n)}`, 'trailer', kept);
                const sheet = await read(north);
                strict_1.default.equal(units(sheet).filter(([, what]) => what === 'Trailer 2').length, 71);
                strict_1.default.deepEqual(sheet.unitsUnread, []);
            });
            const HIDDEN = 'Chosen, you may not see which';
            await t.test('one the reader may not open: chosen, and no name, number or place of it', async () => {
                const { queryGateway } = runtime;
                const denies = (queryId) => queryId.startsWith(`${line_stock_world_js_1.NS}query.custom_trailer_`);
                const sheets = (0, pick_sheet_read_js_1.pickSheetRead)(runtimePool, {
                    invoke: (...asked) => denies(asked[1].queryId)
                        ? Promise.reject(new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError(asked[1].queryId, asked[0]))
                        : queryGateway.invoke(...asked),
                    previewEligibility: queryGateway.previewEligibility.bind(queryGateway),
                    previewOwnRecordsOnly: queryGateway.previewOwnRecordsOnly.bind(queryGateway),
                    previewWithheldFields: queryGateway.previewWithheldFields.bind(queryGateway),
                });
                const seen = units(await read(south, sheets)).filter(([, , record]) => record === 'Hire 9' || record === 'Hire 10');
                strict_1.default.deepEqual(seen.sort(), [
                    [null, HIDDEN, 'Hire 10', 'hidden'],
                    [null, HIDDEN, 'Hire 9', 'hidden'],
                ]);
            });
            await t.test('without the right to the kind at all, the same, never “not chosen yet”', async () => {
                await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
              WHERE resource_id=$1 AND revoked_at IS NULL`, [(0, line_stock_fixture_js_1.ent)('trailer')]);
                const sheet = await read(south);
                strict_1.default.deepEqual(units(sheet).filter(([, , record]) => record === 'Hire 10'), [[null, HIDDEN, 'Hire 10', 'hidden']]);
                strict_1.default.doesNotMatch(JSON.stringify(sheet), /Trailer|not chosen/u);
            });
        }
        finally {
            await runtimePool.end();
            await pool.end();
            await world.close();
        }
    });
});
