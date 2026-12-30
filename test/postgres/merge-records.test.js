"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-333 (estimate 136 s)
/**
 * MERGE-RECORDS-1, slice 1a on real PostgreSQL, through the served page and
 * the real gateway: one duplicate becomes another, what is unfinished refuses
 * by name, history keeps its names, searches lead on, two people cannot merge
 * in circles, and restoring takes the merge back. No stock is moved here
 * (merge-stock.test.ts).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const as_saved_js_1 = require("../helpers/as-saved.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const ns = 'northstar.app';
const ITEM = `${ns}:entity.item`;
const PARTY = `${ns}:entity.party`;
const DOCUMENT = `${ns}:entity.inventory_transaction`;
const SHIP_TO = {
    ship_to_name: 'Dock',
    ship_to_street: '1 Way',
    ship_to_city: 'Calgary',
    ship_to_region: 'AB',
    ship_to_postal_code: 'T2P 0A1',
    ship_to_country: 'Canada',
};
let f;
let release = () => { };
let closed = Promise.resolve();
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        closed = (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
            f = fixture;
            ready();
            await new Promise((done) => {
                release = done;
            });
        }, undefined, undefined, undefined, (0, combined_business_js_1.installableRelease)([], (0, as_saved_js_1.placeButtons)(['item', 'mergeDuplicate'], ['party', 'mergeDuplicate'])));
        closed.catch(failed);
    });
}, { timeout: 300_000 });
(0, node_test_1.after)(async () => {
    release();
    await closed;
});
const as = (run, actor = 'buyer') => f.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, run);
const merges = () => f.app.runtime.recordMerges;
const preview = (pair) => as((view) => merges().preview(view, pair));
const ready = async (pair) => {
    const answer = await preview(pair);
    strict_1.default.equal(answer.kind, 'preview', JSON.stringify(answer));
    strict_1.default.ok(answer.kind === 'preview' && answer.confirmation);
    return answer;
};
const confirm = (pair, seen, requestKey = (0, node_crypto_1.randomUUID)()) => as((view) => merges().confirm(view, { ...pair, ...seen.confirmation, requestKey }));
const merge = async (pair) => confirm(pair, await ready(pair));
const newItem = async (sku, name = sku) => (await f.create('item', {
    sku,
    name,
    base_unit: `${ns}:option.each`,
}, {}, false)).recordId;
const newParty = async (number, name = number) => (await f.create('party', { number, name }, {}, false)).recordId;
const row = async (local, recordId) => {
    const entity = (await (0, governed_storage_target_js_1.governedStorageTarget)()).entities.find((e) => e.entityId === `${ns}:entity.${local}`);
    return (await f.pool.query(`SELECT * FROM ${(0, fulfillment_js_1.fulfillmentTable)(entity)} WHERE record_id=$1`, [recordId])).rows[0];
};
const revision = async (local, recordId) => Number((await row(local, recordId)).revision);
const archived = async (local, recordId) => (await row(local, recordId)).archived_at !== null;
const page = async (search, form) => {
    const response = await fetch(new URL(search, f.app.baseUrl), {
        headers: {
            cookie: 'northstar-demo-actor=buyer',
            'sec-fetch-site': 'same-origin',
            ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
        },
        ...(form
            ? { method: 'POST', body: new URLSearchParams(form).toString() }
            : {}),
    });
    const html = await response.text();
    return {
        status: response.status,
        html,
        text: (0, visible_text_js_1.visibleText)(html).replace(/\s+/gu, ' '),
    };
};
const typeOf = (entityId) => entityId.split(':entity.')[1];
const recordUrl = (entityId, recordId) => `/?surface=${encodeURIComponent(`${ns}:surface.${typeOf(entityId)}_detail`)}&record=${recordId}`;
/** The button of the duplicate's own page: opened, or filled in. */
const press = (entityId, recordId, form = {}) => page(recordUrl(entityId, recordId), {
    stepButton: (0, engine_press_js_1.placedButton)('mergeDuplicate', typeOf(entityId), 'detail'),
    ...form,
});
const review = (pair) => press(pair.entityId, pair.duplicateId, {
    stepStage: 'review',
    'ask:other': pair.keepId,
    'ask:stays': 'other',
});
const found = async (surface, q) => [
    ...(await page(`/?surface=${encodeURIComponent(`${ns}:surface.${surface}`)}&q=${encodeURIComponent(q)}`)).html.matchAll(/<tr data-compact-card="true" data-record-id="([^"]+)"/gu),
].map((match) => match[1]);
(0, node_test_1.default)('a person merges a duplicate on the page and the old code leads to the one that stays', async () => {
    const duplicateId = await newItem('MR-10 dup', 'Seal kit old');
    const keepId = await newItem('MR-10', 'Seal kit');
    const pair = { entityId: ITEM, duplicateId, keepId };
    const record = await page(recordUrl(ITEM, duplicateId));
    strict_1.default.match(record.html, />Merge duplicate<\/button>/u);
    const choose = await press(ITEM, duplicateId, {
        stepStage: 'edit',
        'find:other': 'MR-10',
    });
    strict_1.default.equal(choose.status, 200, choose.text);
    strict_1.default.match(choose.html, new RegExp(`<option value="${keepId}"`, 'u'));
    strict_1.default.doesNotMatch(choose.html, new RegExp(`<option value="${duplicateId}"`, 'u'));
    const seen = await review(pair);
    strict_1.default.equal(seen.status, 200, seen.text);
    strict_1.default.match(seen.text, /Searching for its old name or code finds/u);
    // Both, field by field.
    strict_1.default.match(seen.text, /Goes away ?Stays.*Item name ?Seal kit old ?Seal kit/u);
    const form = (0, engine_press_js_1.engineForm)(seen.html, 'review');
    strict_1.default.equal(await archived('item', duplicateId), false);
    const done = await page(recordUrl(ITEM, duplicateId), form);
    strict_1.default.equal(done.status, 200, done.text);
    strict_1.default.match(done.text, /was merged into/u);
    strict_1.default.equal(await archived('item', duplicateId), true);
    // The same press again, and a fresh one, say the same and write nothing.
    const after = await revision('item', duplicateId);
    strict_1.default.match((await page(recordUrl(ITEM, duplicateId), form)).text, /done already by this very form.*was merged into/u);
    strict_1.default.match((await review(pair)).text, /already merged into another/u);
    strict_1.default.equal(await revision('item', duplicateId), after);
    // A search for either old word finds the record that stayed, once.
    strict_1.default.deepEqual(await found('item_list', 'MR-10 dup'), [keepId]);
    strict_1.default.deepEqual(await found('item_list', 'Seal kit old'), [keepId]);
    strict_1.default.deepEqual(await found('item_list', 'MR-10'), [keepId]);
    const scanned = await as((view) => f.app.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${ns}:query.item_resolve`,
        arguments: { text: 'mr-10 DUP' },
    }));
    strict_1.default.deepEqual([scanned.outcome, scanned.records.map((r) => r.recordId)], ['exact', [keepId]]);
    // Its own page says where it went; the page of the other one lists it.
    const old = await page(`/?surface=${encodeURIComponent(`${ns}:surface.item_detail`)}&record=${duplicateId}&archived=yes`);
    strict_1.default.match(old.html, new RegExp(`data-merged-into="${keepId}"`, 'u'));
    strict_1.default.match(old.text, /Merged into Seal kit/u);
    strict_1.default.match((await press(ITEM, keepId)).text, /Merged into this record\s*Seal kit old/u);
});
(0, node_test_1.default)('an open order that names the duplicate refuses the merge by name', async () => {
    const duplicateId = await newParty('MR-C1', 'Alder Works dup');
    const keepId = await newParty('MR-C2', 'Alder Works');
    await f.create('party_role', { kind: `${ns}:option.customer`, status: `${ns}:option.active` }, { party: duplicateId }, false);
    const now = new Date().toISOString();
    const order = await f.create('sales_order', {
        customer_party_id: duplicateId,
        order_date: now,
        requested_date: now,
        currency: 'CAD',
        notes: null,
        ...SHIP_TO,
    });
    const pair = { entityId: PARTY, duplicateId, keepId };
    const blocked = await preview(pair);
    strict_1.default.ok(blocked.kind === 'preview');
    strict_1.default.equal(blocked.confirmation, null);
    strict_1.default.deepEqual(blocked.blockers.map((g) => [
        g.entityId,
        g.count,
        g.shown.map((s) => s.recordId),
    ]), [[`${ns}:entity.sales_order`, 1, [order.recordId]]]);
    const shown = await review(pair);
    strict_1.default.match(shown.text, /cannot be merged yet/u);
    strict_1.default.match(shown.text, /What stands in the way ?Sales orders?: /u);
    strict_1.default.doesNotMatch(shown.html, /data-step-review/u);
    // Finished, it is history: the merge goes through and the order keeps the
    // customer it named, unchanged to the byte.
    await f.invoke('sales_order_draft_cancel', {
        recordId: order.recordId,
        expectedRevision: order.revision,
    });
    const before = await row('sales_order', order.recordId);
    strict_1.default.equal((await merge(pair)).kind, 'merged');
    strict_1.default.deepEqual(await row('sales_order', order.recordId), before);
});
(0, node_test_1.default)('an order opened after the preview refuses the confirmation', async () => {
    const duplicateId = await newParty('MR-L1', 'Late order dup');
    const keepId = await newParty('MR-L2', 'Late order');
    const pair = { entityId: PARTY, duplicateId, keepId };
    const seen = await ready(pair);
    const now = new Date().toISOString();
    await f.create('sales_order', {
        customer_party_id: duplicateId,
        order_date: now,
        requested_date: now,
        currency: 'CAD',
        notes: null,
        ...SHIP_TO,
    });
    const answer = await confirm(pair, seen);
    strict_1.default.ok(answer.kind === 'preview' && answer.confirmation === null, 'an open order was left pointing at the merged record');
    strict_1.default.equal(await archived('party', duplicateId), false);
});
(0, node_test_1.default)('a record that changed since the preview must be looked at again', async () => {
    const duplicateId = await newItem('MR-20 dup');
    const keepId = await newItem('MR-20');
    const pair = { entityId: ITEM, duplicateId, keepId };
    const seen = await ready(pair);
    await f.invoke('item_update', {
        recordId: keepId,
        expectedRevision: 1,
        patch: { [`${ns}:field.item_name`]: 'Something else' },
    });
    strict_1.default.deepEqual(await confirm(pair, seen), {
        kind: 'refused',
        reason: 'changed',
    });
    strict_1.default.equal(await archived('item', duplicateId), false);
});
(0, node_test_1.default)('two opposite merges at the same moment leave one record live', async () => {
    const a = await newItem('MR-30 a');
    const b = await newItem('MR-30 b');
    const ab = { entityId: ITEM, duplicateId: a, keepId: b };
    const ba = { entityId: ITEM, duplicateId: b, keepId: a };
    const [seenAb, seenBa] = [await ready(ab), await ready(ba)];
    const answers = await Promise.all([confirm(ab, seenAb), confirm(ba, seenBa)]);
    strict_1.default.equal(answers.filter((x) => x.kind === 'merged').length, 1, JSON.stringify(answers));
    strict_1.default.deepEqual([await archived('item', a), await archived('item', b)].sort(), [false, true]);
});
(0, node_test_1.default)('a chain leads to the last record, and restoring takes a merge back', async () => {
    const a = await newItem('MR-40 first');
    const b = await newItem('MR-40 second');
    const c = await newItem('MR-40 third');
    await merge({ entityId: ITEM, duplicateId: a, keepId: b });
    await merge({ entityId: ITEM, duplicateId: b, keepId: c });
    strict_1.default.deepEqual(await found('item_list', 'MR-40 first'), [c]);
    const restored = await f.invoke('item_restore', {
        recordId: b,
        expectedRevision: await revision('item', b),
    });
    strict_1.default.equal(restored.outcome, 'succeeded');
    strict_1.default.deepEqual(await found('item_list', 'MR-40 first'), [b]);
    strict_1.default.deepEqual(await found('item_list', 'MR-40 second'), [b]);
});
(0, node_test_1.default)('an asset that is still in the books is not merged away, and a disposed one is history', async () => {
    const [old, kept] = [await newItem('MR-FA dup'), await newItem('MR-FA')];
    const pair = { entityId: ITEM, duplicateId: old, keepId: kept };
    const { tenantId, environmentId } = f.app.runtime.identity;
    const client = await f.pool.connect();
    /** Registering an asset is FIXED-ASSETS' own test; this is its stored row. */
    const store = async (sql, values) => {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role='replica'");
        await client.query(sql, values);
        await client.query('COMMIT');
    };
    try {
        await store(`INSERT INTO platform.fixed_assets(tenant_id,environment_id,company_id,asset_id,entity_id,record_id,currency_code,
         cost,residual,in_service,life_months,method,asset_account_id,accumulated_account_id,expense_account_id,disposal_account_id,
         source_entry_id,source_line_number,registered_by,registered_at)
       SELECT $1,$2,$3,gen_random_uuid(),$4,$5,'CAD',1000,0,'2026-01-01',12,'straightLine',gen_random_uuid(),gen_random_uuid(),
         gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),1,gen_random_uuid(),clock_timestamp()`, [tenantId, environmentId, f.scope, ITEM, old]);
        const seen = await preview(pair);
        strict_1.default.ok(seen.kind === 'preview');
        strict_1.default.deepEqual(seen.guards, ['fixedAsset'], 'its cost would be stranded');
        strict_1.default.equal(seen.confirmation, null);
        await store(`UPDATE platform.fixed_assets SET disposed_on='2026-06-01',disposal_entry_id=gen_random_uuid(),disposal_proceeds=0,
         disposal_gain=0,disposed_by=gen_random_uuid() WHERE record_id=$1`, [old]);
        const after = await preview(pair);
        strict_1.default.ok(after.kind === 'preview');
        strict_1.default.deepEqual(after.guards, []);
    }
    finally {
        client.release();
    }
});
(0, node_test_1.default)('records of two companies are never merged', async () => {
    const second = (0, node_crypto_1.randomUUID)();
    const { runtime } = f.app;
    await f.pool.query(`SELECT platform.provision_inventory_scope($1,$2,$3,'MRG-B','MRG B',$5,$6,$4,1::smallint,'reject',0,'codeAndNarrative','codeOnly','codeAndNarrative','codeAndNarrative','codeAndNarrative',NULL,NULL,NULL,NULL,NULL)`, [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        second,
        runtime.releaseRoot,
        composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
        composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.businessDayBoundary,
    ]);
    await f.invoke('legal_entity_create', {
        recordId: second,
        values: {
            [`${ns}:field.legal_entity_code`]: 'MRG-B',
            [`${ns}:field.legal_entity_name`]: 'Merge B company',
            [`${ns}:field.legal_entity_is_default`]: false,
            [`${ns}:field.legal_entity_status`]: `${ns}:option.legal_entity_status_active`,
        },
    });
    const draft = async (company) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const at = new Date().toISOString();
        await f.create('inventory_transaction', {
            actor_id: 'merge',
            effective_at: at,
            reason_code: 'SETUP',
            reason_narrative: 'x',
            recorded_at: at,
            source_id: recordId,
            source_type: 'inventoryTransaction',
            state: `${ns}:option.inventory_transaction_state_draft`,
            type: `${ns}:option.inventory_transaction_type_adjustment`,
        }, {}, true, recordId, company);
        return recordId;
    };
    const [here, there, near] = [
        await draft(f.scope),
        await draft(second),
        await draft(f.scope),
    ];
    strict_1.default.deepEqual(await preview({ entityId: DOCUMENT, duplicateId: here, keepId: there }), { kind: 'refused', reason: 'otherCompany' });
    strict_1.default.equal((await preview({ entityId: DOCUMENT, duplicateId: here, keepId: near }))
        .kind, 'preview');
});
(0, node_test_1.default)('a person who may not archive or edit the type cannot merge', async () => {
    const duplicateId = await newItem('MR-50 dup');
    const keepId = await newItem('MR-50');
    const pair = { entityId: ITEM, duplicateId, keepId };
    for (const permission of ['item_archive', 'item_update']) {
        await f.measure('deny', undefined, undefined, permission);
        try {
            strict_1.default.deepEqual(await preview(pair), {
                kind: 'refused',
                reason: 'notAllowed',
            });
        }
        finally {
            await f.measure('allow', undefined, undefined, permission);
        }
    }
    strict_1.default.equal((await preview(pair)).kind, 'preview');
});
(0, node_test_1.default)('codes that differ only by capitals, spaces or punctuation are listed as probable duplicates', async () => {
    const one = await newItem('ZQ-70 A', 'Alike one');
    const two = await newItem('zq70.a', 'Alike two');
    const third = await newItem('ZR/80', 'Pair one');
    const fourth = await newItem('ZR 80', 'Pair two');
    const other = await newItem('ZQ-70 B', 'Not alike');
    const gone = await newItem('ZQ 70A', 'Alike but archived');
    await f.invoke('item_archive', { recordId: gone, expectedRevision: 1 });
    const standing = await as((view) => merges().standing(view, ITEM, one));
    const groups = standing.alike.map((group) => group.map((x) => x.recordId));
    strict_1.default.deepEqual(groups[0], [one, two]);
    strict_1.default.deepEqual(groups.find((group) => group.includes(third)), [third, fourth].sort());
    strict_1.default.ok(!groups.flat().includes(other), 'another code was listed');
    strict_1.default.ok(!groups.flat().includes(gone), 'an archived record was listed');
    const choose = await press(ITEM, one);
    strict_1.default.match(choose.text, /Other probable duplicates/u);
    // The one that is almost the same is offered first, and says why.
    strict_1.default.match(choose.html, new RegExp(`<option value="">Choose</option><option value="${two}">[^<]*almost the same name or code</option>`, 'u'));
    // Nothing is merged or written by looking; the pair opens the same preview.
    const pair = { entityId: ITEM, duplicateId: one, keepId: two };
    strict_1.default.equal((await merge(pair)).kind, 'merged');
    const after = await as((view) => merges().standing(view, ITEM, two));
    strict_1.default.ok(!after.alike.some((group) => group.some((x) => x.recordId === two)));
    await f.measure('deny', undefined, undefined, 'item_archive');
    try {
        const denied = await as((view) => merges().standing(view, ITEM, third));
        strict_1.default.deepEqual([denied.mayMerge, denied.alike], [false, []]);
    }
    finally {
        await f.measure('allow', undefined, undefined, 'item_archive');
    }
});
(0, node_test_1.default)('names count as well as codes, and a point between two digits is a difference', async () => {
    const acme = await newParty('AL-1', 'Acme');
    const inc = await newParty('AL-2', 'ACME Inc.');
    await newParty('AL-3', 'Acme Foods');
    const small = await newItem('PIPE-1.5', 'Pipe small');
    const large = await newItem('PIPE-15', 'Pipe large');
    const same = await newItem('pipe 1.5', 'Pipe again');
    const half = await newItem('ROD-1/2', 'Rod half');
    await newItem('ROD 12', 'Rod twelve');
    const own = async (entityId, id) => (await as((view) => merges().standing(view, entityId, id))).alike
        .filter((group) => group.some((x) => x.recordId === id))
        .flatMap((group) => group.map((x) => x.recordId));
    strict_1.default.deepEqual(await own(PARTY, acme), [acme, inc]);
    strict_1.default.deepEqual(await own(ITEM, small), [small, same]);
    strict_1.default.deepEqual(await own(ITEM, large), []);
    strict_1.default.deepEqual(await own(ITEM, half), []);
});
const waitsFor = async (pid, ended) => {
    let done = false;
    void ended.then(() => {
        done = true;
    });
    for (let tries = 0; tries < 400 && !done; tries++) {
        const { rowCount } = await f.pool.query('SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [pid]);
        if (rowCount)
            return;
        await new Promise((next) => setTimeout(next, 25));
    }
};
/**
 * The document is written and not committed yet: its own evidence waits for
 * a table held by this test. The merge is confirmed meanwhile. Whatever the
 * order in which they end, no live document names an archived record.
 */
for (const [what, entityId, write] of [
    [
        'a purchase order',
        PARTY,
        async (duplicateId) => f.create('purchase_order', {
            supplier_party_id: duplicateId,
            order_date: new Date().toISOString(),
            expected_date: null,
            currency: 'CAD',
            notes: null,
        }),
    ],
    [
        'an order without a customer price rule',
        PARTY,
        async (duplicateId) => f.create('sales_order', {
            customer_party_id: duplicateId,
            order_date: new Date().toISOString(),
            requested_date: null,
            currency: 'CAD',
            notes: null,
            ...SHIP_TO,
        }),
    ],
    [
        'a line of a purchase order',
        ITEM,
        async (duplicateId, order) => f.create('purchase_order_line', {
            line_number: '1',
            item_id: duplicateId,
            ordered_quantity: '1',
            unit_price: '1',
        }, { order }),
    ],
])
    (0, node_test_1.default)(`${what} written at the same moment as the merge is seen by it`, async () => {
        const make = entityId === PARTY ? newParty : newItem;
        const code = 'RC-' + (0, node_crypto_1.randomUUID)().slice(0, 8);
        const duplicateId = await make(code + '-A', code + ' old');
        const keepId = await make(code + '-B', code + ' kept');
        const order = (await f.create('purchase_order', {
            supplier_party_id: f.customer,
            order_date: new Date().toISOString(),
            expected_date: null,
            currency: 'CAD',
            notes: null,
        })).recordId;
        const pair = { entityId, duplicateId, keepId };
        const seen = await ready(pair);
        const gate = await f.pool.connect();
        try {
            await gate.query('BEGIN');
            await gate.query('LOCK TABLE platform.trust_business_change_documents IN SHARE MODE');
            const pid = (await gate.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
            const written = write(duplicateId, order).then((record) => record.recordId, (error) => error);
            await waitsFor(pid, written);
            const merged = confirm(pair, seen).then((answer) => answer.kind, (error) => error.message);
            // Time for the merge to read, and to wait where it must.
            await new Promise((next) => setTimeout(next, 1_500));
            await gate.query('COMMIT');
            const [record, answer] = await Promise.all([written, merged]);
            strict_1.default.equal(typeof record, 'string', String(record));
            strict_1.default.equal(answer, 'preview', 'the merge went through beside a document that names the record');
            strict_1.default.equal(await archived(entityId === PARTY ? 'party' : 'item', duplicateId), false);
        }
        finally {
            await gate.query('ROLLBACK').catch(() => undefined);
            gate.release();
        }
        // The other way round: a document that comes after the merge is refused.
        const [late, stays] = [
            await make(code + '-C', code + ' late'),
            await make(code + '-D', code + ' stays'),
        ];
        strict_1.default.equal((await merge({ entityId, duplicateId: late, keepId: stays })).kind, 'merged');
        await strict_1.default.rejects(write(late, order), /names a record that was merged into another one/u);
    });
(0, node_test_1.default)('an ordinary archive keeps its own rule', async () => {
    // The fixture's item has posted stock movements: only a merge may leave
    // history behind on an archived record.
    await strict_1.default.rejects(f.invoke('item_archive', {
        recordId: f.item,
        expectedRevision: await revision('item', f.item),
    }), /record has active dependent records/u);
});
