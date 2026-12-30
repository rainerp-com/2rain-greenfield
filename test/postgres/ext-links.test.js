"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-476 (estimate 202 s)
/**
 * EXT-FIELDS-1 slice 3: the shared built-in item and location link to a
 * shared record type the owner built. The create form offers the choice, the
 * list and the record page show it by name, records saved before the link keep
 * it empty, and a linked target cannot be archived.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const entity = (local) => `${NS}:entity.${local}`;
const f = (local) => `${NS}:field.${local}`;
const relation = (local) => `${NS}:relation.custom_${local}_group`;
const headers = { cookie: 'northstar-demo-actor=manager' };
(0, node_test_1.default)('an item and a location link to a shared owner record: chosen on the form, shown by name, and the target stays', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('ext-links', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            port: 0,
            seedProfile: 'distributor',
            tenantSlug: 'ext-links',
        });
        try {
            const opened = await (0, composition_root_js_1.openCustomizeService)({
                databaseUrl,
                tenantSlug: 'ext-links',
            });
            try {
                const draft = await opened.service.draft({
                    kind: 'changeSet',
                    patches: [
                        {
                            kind: 'addRecordType',
                            label: 'Category',
                            fields: [{ label: 'Name', type: 'text', required: true }],
                        },
                        ...['item', 'location'].map((local) => ({
                            kind: 'addLink',
                            entity: entity(local),
                            label: 'Group',
                            target: entity('custom_category'),
                        })),
                    ],
                }, 'visualBuilder');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await opened.service.approve(draft.patchId);
                await opened.service.activate(draft.patchId);
            }
            finally {
                await opened.close();
            }
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), databaseUrl, 'ext-links');
            const page = async (surface, record) => {
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', `${NS}:surface.${surface}`);
                if (record)
                    url.searchParams.set('record', record);
                const response = await fetch(url, { headers });
                const html = await response.text();
                strict_1.default.equal(response.status, 200, html.slice(-1200));
                return html;
            };
            const category = (0, node_crypto_1.randomUUID)();
            strict_1.default.equal((await world.invoke('custom_category_create', {
                recordId: category,
                values: { [f('custom_category_name')]: 'Sheet goods 904' },
            })).outcome, 'succeeded');
            const values = {
                item: {
                    [f('item_sku')]: 'EXT-904',
                    [f('item_name')]: 'Plywood 904',
                    [f('item_base_unit')]: 'EA',
                },
                location: {
                    [f('location_code')]: 'EXT904',
                    [f('location_name')]: 'Rack 904',
                    [f('location_type')]: `${NS}:option.warehouse`,
                    [f('location_status')]: `${NS}:option.location_status_usable`,
                },
            };
            for (const local of ['item', 'location']) {
                const form = await page(`${local}_form`);
                strict_1.default.match(form, new RegExp(`name="relation:${relation(local).replaceAll('.', '\\.')}"[^>]*>(?:(?!</select>).)*Sheet goods 904`, 'su'), `${local} form offers the owner's record`);
                const recordId = (0, node_crypto_1.randomUUID)();
                const created = await world.invoke(`${local}_create`, {
                    recordId,
                    values: values[local],
                    relations: { [relation(local)]: category },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                const detail = await page(`${local}_detail`, recordId);
                strict_1.default.match(detail, /Sheet goods 904/u, `${local} page`);
                strict_1.default.match(await page(`${local}_list`), /Sheet goods 904/u);
                // Optional: a record is still created without it.
                const plain = await world.invoke(`${local}_create`, {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: Object.fromEntries(Object.entries(values[local]).map(([key, value]) => [
                        key,
                        /_(?:sku|code|name)$/u.test(key) ? `${value}B` : value,
                    ])),
                    relations: {},
                });
                strict_1.default.equal(plain.outcome, 'succeeded', JSON.stringify(plain));
                await strict_1.default.rejects(world.invoke(`${local}_create`, {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: Object.fromEntries(Object.entries(values[local]).map(([key, value]) => [
                        key,
                        /_(?:sku|code|name)$/u.test(key) ? `${value}C` : value,
                    ])),
                    relations: { [relation(local)]: (0, node_crypto_1.randomUUID)() },
                }), { code: 'MODULE_RELATION_TARGET_NOT_FOUND' });
            }
            const current = await world.read('custom_category', category);
            await strict_1.default.rejects(world.invoke('custom_category_archive', {
                recordId: category,
                expectedRevision: current.revision,
            }), { code: 'MODULE_ARCHIVE_RESTRICTED' });
            const { rows } = await pool.query('SELECT (pg_database_size(current_database())/1048576)::int mb');
            console.log(`# database size ${String(rows[0].mb)} MB`);
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
