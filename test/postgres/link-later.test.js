"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-674 (estimate 260 s)
/**
 * LINK-SET-LATER S3 on PostgreSQL: the customer of a saved order is changed on
 * its own page. A person reads before it what changes, old and new, and it is
 * done exactly so or not at all. 12 pieces at the customer's own 8.50 are
 * 102.00; for another customer 9.00 and 108.00; a line typed at 9.75 stays.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
const link_later_shop_js_1 = require("../helpers/link-later-shop.js");
(0, node_test_1.default)('a link of a saved record goes to another one', async (t) => {
    const s = await (0, link_later_shop_js_1.openLinkLaterShop)('link-later-shop');
    const { prices: p, pages } = s;
    const [ann, bob] = [
        await s.create(link_later_shop_js_1.PEOPLE, { name: 'Ann' }),
        await s.create(link_later_shop_js_1.PEOPLE, { name: 'Bob' }),
    ];
    const maple = await s.party('Maple Farm', {
        custom_party_delivery_charge: '85',
        custom_party_access_note: 'North gate',
    }, { custom_party_salesperson: ann });
    const oak = await s.party('Oak Hill', {
        custom_party_delivery_charge: '60',
        custom_party_access_note: 'Ring twice',
    }, { custom_party_salesperson: bob });
    const bolt = await p.item('Bolt', { price_cad: '11' });
    await p.priceList('A', {
        of: bolt,
        prices: [['1', '9']],
        customers: [maple, oak],
    });
    await p.priceList('B', {
        of: bolt,
        priority: '20',
        prices: [['1', '8.5']],
        customers: [maple],
    });
    const order = async () => {
        const id = await p.order(maple, '2026-07-02');
        const line = await p.line(id, bolt, '12');
        const typed = await p.line(id, bolt, '2', { price: '9.75' });
        return { id, line, typed };
    };
    const figures = async (id, line) => ({
        line: (await p.shown(line)).slice(0, 2),
        delivery: Number((await s.read(link_later_shop_js_1.ORDERS, id)).values[(0, link_later_shop_js_1.field)(`${link_later_shop_js_1.ORDERS}_delivery`)]),
        note: (await s.read(link_later_shop_js_1.LINES, line)).values[(0, link_later_shop_js_1.field)(`${link_later_shop_js_1.LINES}_gate_note`)],
        customer: await s.names(link_later_shop_js_1.ORDERS, id, 'customer'),
        salesperson: await s.names(link_later_shop_js_1.ORDERS, id, 'salesperson'),
    });
    const forMaple = {
        line: ['8.50', '102.00'],
        delivery: 85,
        note: 'North gate',
        customer: maple,
        salesperson: ann,
    };
    const forOak = {
        line: ['9.00', '108.00'],
        delivery: 60,
        note: 'Ring twice',
        customer: oak,
        salesperson: bob,
    };
    await t.test('what was read is what is done, and back again', async () => {
        const { id, line, typed } = await order();
        strict_1.default.deepEqual(await figures(id, line), forMaple);
        const before = await s.documents(id);
        const at = pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, oak);
        const seen = await pages.look(at);
        const told = (0, link_later_world_js_1.effects)(seen);
        strict_1.default.deepEqual(told.Customer, ['Maple Farm (K-1)', 'Oak Hill (K-2)']);
        strict_1.default.deepEqual(told.Salesperson, ['Ann', 'Bob']);
        strict_1.default.deepEqual(told.Delivery.map(Number), [85, 60]);
        strict_1.default.deepEqual(Object.entries(told)
            .filter(([name]) => /no\. 1\): (?:Price|Amount)$|^no\. 1: (?:Price|Amount)$/u.test(name))
            .map(([, both]) => both.map(Number)), [
            [102, 108],
            [8.5, 9],
        ].sort(), JSON.stringify(told));
        strict_1.default.equal(seen.more, false);
        // Looking wrote nothing at all.
        strict_1.default.deepEqual(await figures(id, line), forMaple);
        strict_1.default.deepEqual(await s.documents(id), before);
        strict_1.default.equal((await pages.yes(at, seen)).kind, 'changed');
        strict_1.default.deepEqual(await figures(id, line), forOak);
        strict_1.default.deepEqual((await p.shown(typed)).slice(0, 2), ['9.75', '19.50']);
        strict_1.default.deepEqual(await s.documents(id), [
            ...before,
            `${link_later_shop_js_1.ORDERS}_set_customer`,
        ]);
        const home = pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, maple);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(home)), 'changed');
        strict_1.default.deepEqual(await figures(id, line), forMaple);
        strict_1.default.deepEqual((await p.shown(typed)).slice(0, 2), ['9.75', '19.50']);
    });
    await t.test('something moved since: nothing is changed', async () => {
        const { id, line } = await order();
        const at = pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, oak);
        for (const meanwhile of [
            () => p.edit(line, { quantity: '10' }),
            () => s.edit(link_later_shop_js_1.ORDERS, id, { name: 'Renamed' }),
        ]) {
            const seen = (await pages.look(at));
            strict_1.default.equal(seen.kind, 'preview', JSON.stringify(seen));
            await meanwhile();
            const now = await figures(id, line);
            strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(at, seen)), 'moved');
            strict_1.default.deepEqual(await figures(id, line), now);
        }
    });
    await t.test('pressed twice, at once and again: changed once', async () => {
        const { id, line } = await order();
        const at = pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, oak);
        const seen = (await pages.look(at));
        const key = (0, node_crypto_1.randomUUID)();
        const both = await Promise.all([
            pages.yes(at, seen, 'manager', key),
            pages.yes(at, seen, 'manager', (0, node_crypto_1.randomUUID)()),
        ]);
        strict_1.default.deepEqual(both.map(link_later_world_js_1.reasonOf).filter((one) => one === 'changed').length, 1, JSON.stringify(both));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(at, seen, 'manager', key)), 'already');
        strict_1.default.deepEqual(await figures(id, line), forOak);
        strict_1.default.equal((await s.documents(id)).filter((one) => one.endsWith('_set_customer'))
            .length, 1);
    });
    await t.test('no other door sets it', async () => {
        const { id } = await order();
        const input = {
            recordId: id,
            expectedRevision: (await s.read(link_later_shop_js_1.ORDERS, id)).revision,
            target: oak,
        };
        const { operationGateway, operationMediation } = s.w.world.runtime;
        const operationId = `${agent_world_js_1.NS}:operation.${link_later_shop_js_1.ORDERS}_set_customer`;
        for (const channel of ['UI', 'AGENT', 'IMPORT', 'WORKFLOW'])
            await strict_1.default.rejects(s.w.run('manager', (view) => operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
            }, operationMediation.issueInvocation(view, channel, agent_world_js_1.COMPANY))), channel);
        strict_1.default.equal(await s.names(link_later_shop_js_1.ORDERS, id, 'customer'), maple);
    });
    await t.test('a required link moves and is never emptied', async () => {
        const work = await s.create(link_later_shop_js_1.WORK, { name: 'Pump' }, { customer: maple });
        const empty = pages.ask(link_later_shop_js_1.WORK, 'customer', work, null);
        const said = await pages.look(empty);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(said), 'said', JSON.stringify(said));
        strict_1.default.match(said.sentence, /required/u);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(pages.ask(link_later_shop_js_1.WORK, 'customer', work, oak))), 'changed');
        strict_1.default.equal(await s.names(link_later_shop_js_1.WORK, work, 'customer'), oak);
        // An optional one may be left empty, and what started from it goes too.
        const { id } = await order();
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, null))), 'changed');
        strict_1.default.equal(await s.names(link_later_shop_js_1.ORDERS, id, 'salesperson'), null);
    });
    await t.test('C3: a paper with typed prices that somebody signed stays his', async () => {
        // Nothing in the design bills, prices or sends by this customer; orders
        // of the same company do deal with customers.
        const work = await s.create(link_later_shop_js_1.WORK, { name: 'Quote' }, { customer: maple });
        const at = pages.ask(link_later_shop_js_1.WORK, 'customer', work, oak);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(at)), 'preview');
        const client = await s.w.admin.connect();
        try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            await client.query(`INSERT INTO platform.signature_obligations(tenant_id,environment_id,company_id,definition_id,entity_id,record_id,
             field_id,version_id,digest,consent_digest,pointer_revision,status,release_id,fence)
           VALUES ($1,$2,$3,$4,$5,$6,$7,gen_random_uuid(),$8,$8,1,'complete',gen_random_uuid(),1)`, [
                s.w.tenant,
                s.w.environment,
                agent_world_js_1.COMPANY,
                `${agent_world_js_1.NS}:customer_link.x`,
                `${agent_world_js_1.NS}:entity.${link_later_shop_js_1.WORK}`,
                work,
                `${agent_world_js_1.NS}:field.x`,
                'a'.repeat(64),
            ]);
            await client.query('COMMIT');
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(at)), 'signed', 'a signature went along to somebody else');
    });
    await t.test('a unit without a home shop gets one, of its company', async () => {
        const unit = await s.create(link_later_shop_js_1.UNITS, { name: 'P-1' });
        const [ours, theirs] = [
            await s.create(link_later_shop_js_1.SHOPS, { name: 'North' }),
            await s.create(link_later_shop_js_1.SHOPS, { name: 'Elsewhere' }, {}, s.w.companyB),
        ];
        const other = await pages.look(pages.ask(link_later_shop_js_1.UNITS, 'home_shop', unit, theirs));
        const none = await pages.look(pages.ask(link_later_shop_js_1.UNITS, 'home_shop', unit, (0, node_crypto_1.randomUUID)()));
        // Its button names no shop of another company, chosen by a forged form
        // or searched for by its name.
        const offered = async (search) => {
            const form = await s.w.run('manager', (view) => s.w.world.runtime.stepButtons.read(view, {
                surfaceId: `${agent_world_js_1.NS}:surface.${link_later_shop_js_1.UNITS}_detail`,
                actionId: (0, engine_press_js_1.placedButton)('changeLink', link_later_shop_js_1.UNITS, 'detail'),
                company: agent_world_js_1.COMPANY,
                recordId: unit,
                rowId: null,
            }, {
                answers: {
                    link: `${agent_world_js_1.NS}:relation.${link_later_shop_js_1.UNITS}_home_shop`,
                    to: theirs,
                },
                search: { to: search },
            }, true));
            strict_1.default.ok(form?.kind === 'ask', JSON.stringify(form));
            const to = form.asks.find(({ id }) => id === 'to');
            return to?.type === 'record'
                ? to.choices?.map(({ label }) => label)
                : [];
        };
        strict_1.default.deepEqual([await offered(''), await offered('Elsewhere')], [['North'], []], 'a record of another company was offered');
        // The same words for one of another company and one that is not there.
        strict_1.default.equal(other.sentence, none.sentence);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(pages.ask(link_later_shop_js_1.UNITS, 'home_shop', unit, ours))), 'changed');
        strict_1.default.equal(await s.names(link_later_shop_js_1.UNITS, unit, 'home_shop'), ours);
        // Opened as a record of the other company it is not found.
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(pages.ask(link_later_shop_js_1.UNITS, 'home_shop', unit, theirs, s.w.companyB))), 'notFound');
    });
    await t.test('an archived customer is refused like an unknown one', async () => {
        const { id } = await order();
        const gone = await s.party('Gone');
        await s.archive('party', gone);
        const said = await pages.look(pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, gone));
        strict_1.default.equal(said.sentence, "That record isn't available for this link.");
    });
    await t.test('the history names who, when, old and new', async () => {
        const { id } = await order();
        await pages.change(pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, oak));
        const list = await s.w.run('manager', (view) => s.w.world.runtime.recordChanges(view, agent_world_js_1.COMPANY, {
            entityId: `${agent_world_js_1.NS}:entity.${link_later_shop_js_1.ORDERS}`,
            recordId: id,
        }));
        strict_1.default.ok(list && list !== 'withheld');
        const row = list.changes.find(({ what }) => what.kind === 'value' && what.label === 'Customer');
        strict_1.default.deepEqual(row.who, { kind: 'person', name: 'Ana Ruiz' });
        strict_1.default.ok(Date.parse(row.at) > Date.now() - 600_000);
        strict_1.default.deepEqual(row.what.kind === 'value' && [row.what.from, row.what.to], [{ text: 'Maple Farm (K-1)' }, { text: 'Oak Hill (K-2)' }]);
    });
    await t.test('BATCH-278: a server without files changes the customer as well', async () => {
        const { id, line } = await order();
        const { world } = s.w;
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication: world.compiledApplication,
            databaseUrl: world.databaseUrl,
            tenantSlug: 'agent-world',
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            queryPolicyNarrowing: 'none',
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            strict_1.default.equal(runtime.documents, null, 'this server has no files');
            const there = (0, link_later_world_js_1.linkLaterPages)({
                run: (actor, body) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body),
                gateway: runtime.linkChanges,
            });
            const at = there.ask(link_later_shop_js_1.ORDERS, 'customer', id, oak);
            const seen = await there.look(at);
            strict_1.default.equal(seen.kind, 'preview', JSON.stringify(seen));
            strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await there.yes(at, seen)), 'changed');
        }
        finally {
            await runtime.close();
        }
        strict_1.default.deepEqual(await figures(id, line), forOak);
    });
    await t.test('rights: who may not, and what is not told', async () => {
        const { id, line } = await order();
        const at = pages.ask(link_later_shop_js_1.ORDERS, 'customer', id, oak);
        const give = await (0, item_cost_people_js_1.rolesOf)(s.w.admin, { tenantId: s.w.tenant, environmentId: s.w.environment }, s.w.ben.principal);
        await give({ company: null, without: [`${link_later_shop_js_1.ORDERS}_update`] });
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(at, 'buyer')), 'notAllowed');
        await give({ company: null, without: [`${link_later_shop_js_1.ORDERS}_read`] });
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(at, 'buyer')), 'notFound');
        // Who may not read customers cannot name one, nor learn whether it is there.
        await give({ company: null, without: ['party_read'] });
        const unseen = await pages.look(at, 'buyer');
        strict_1.default.equal(unseen.sentence, "That record isn't available for this link.", JSON.stringify(unseen));
        // Who may not read lines is told that more changes, and not what.
        await give({ company: null, without: [`${link_later_shop_js_1.LINES}_read`] });
        const partly = await pages.look(at, 'buyer');
        strict_1.default.equal(partly.kind, 'preview', JSON.stringify(partly));
        strict_1.default.equal(partly.more, true);
        strict_1.default.doesNotMatch((0, link_later_world_js_1.readIn)(partly), /108|8\.5|102/u);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(at, partly, 'buyer')), 'changed');
        strict_1.default.deepEqual((await figures(id, line)).line, forOak.line);
    });
});
