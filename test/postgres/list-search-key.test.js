"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-47 (estimate 691 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const search_key_js_1 = require("../../packages/canonical-model/src/search-key.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const search_key_predicate_js_1 = require("../../packages/postgres-provider/src/search-key-predicate.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
const ORDERS = 24;
function listUrl(fixture, parameters) {
    const url = new URL(fixture.app.baseUrl);
    url.searchParams.set('surface', `${ns}:surface.sales_order_list`);
    url.searchParams.set(`${ns}:parameter.sales_order_list_legal_entity_scope`, fixture.scope);
    for (const [name, value] of Object.entries(parameters))
        url.searchParams.set(name, value);
    return url.href;
}
async function total(fixture, q) {
    const response = await fetch(listUrl(fixture, { q }), { redirect: 'manual' });
    const html = await response.text();
    strict_1.default.equal(response.status, 200, q);
    strict_1.default.doesNotMatch(html, /data-diagnostic-code=/u, q);
    if (process.env.LS_DEBUG)
        console.log('DEBUG', q, [...html.matchAll(/data-list-[a-z-]+="[^"]*"/gu)]
            .map((m) => m[0])
            .join(' '), html.length);
    return Number(/data-list-total="(\d+)"/u.exec(html)?.[1] ?? NaN);
}
async function storedRows(fixture) {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const entity = (local) => target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
    const order = entity('sales_order');
    const party = entity('party');
    const { rows } = await fixture.pool.query(`SELECT o.${(0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_number')} AS number,
            p.${(0, fulfillment_js_1.fulfillmentColumn)(party, 'party_name')} AS customer
       FROM ${(0, fulfillment_js_1.fulfillmentTable)(order)} AS o
       LEFT JOIN ${(0, fulfillment_js_1.fulfillmentTable)(party)} AS p
         ON p.tenant_id = o.tenant_id AND p.environment_id = o.environment_id
        AND p.record_id::text = o.${(0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_customer_party_id')}
      WHERE o.tenant_id = $1 AND o.environment_id = $2 AND o.archived_at IS NULL`, [
        fixture.app.runtime.identity.tenantId,
        fixture.app.runtime.identity.environmentId,
    ]);
    return { order, rows };
}
/** The oracle: the matching rule of the design note, evaluated in JavaScript over the stored text. */
function oracle(rows, text) {
    const { compact, tokens } = (0, search_key_js_1.parseSearchText)(text);
    return rows.filter((row) => {
        const segments = [row.number, row.customer].map((value) => (0, search_key_js_1.normalizeSearchText)(value ?? ''));
        return (segments.some((segment) => segment.includes(compact)) ||
            (tokens.length > 1 &&
                tokens.every((token) => segments.some((segment) => segment.includes(token)))));
    }).length;
}
(0, node_test_1.default)('a list search forgives case, spaces and dashes, and finds an order by its number or its customer, with every other field unread', { timeout: 400_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { order, rows } = await storedRows(fixture);
        strict_1.default.equal(rows.length, ORDERS);
        strict_1.default.ok(order.searchKey, 'the sales order table carries a search key');
        // Drift probe: the stored key equals its expression on every row (the
        // fixture role is the owner, so the row count is read, not assumed).
        const keyed = await fixture.pool.query(`SELECT count(*) FILTER (WHERE ${order.searchKey.physicalName} IS DISTINCT FROM
                    (${(0, search_key_js_1.searchKeyExpressionSql)(order.searchKey.segments, (id) => id)}))::text AS drift,
                  count(*)::text AS rows
             FROM ${(0, fulfillment_js_1.fulfillmentTable)(order)}`);
        strict_1.default.ok(Number(keyed.rows[0].rows) >= ORDERS);
        strict_1.default.equal(keyed.rows[0].drift, '0');
        const number = rows.find((row) => row.number).number;
        const customer = rows.find((row) => row.customer).customer;
        const variants = [
            number,
            number.toLowerCase(),
            number.replaceAll('-', ' '),
            number.replaceAll(/[^A-Za-z0-9]/gu, ''),
            ` ${number.toUpperCase()}  `,
            customer,
            customer.toUpperCase(),
            customer.replaceAll(/\s+/gu, '   '),
            customer.replaceAll(/\s+/gu, '-'),
            customer.split(/\s+/u)[0],
        ];
        for (const q of variants) {
            const expected = oracle(rows, q);
            strict_1.default.ok(expected > 0, `the oracle finds something for ${q}`);
            strict_1.default.equal(await total(fixture, q), expected, q);
        }
        // Text that normalises to nothing matches nothing.
        strict_1.default.equal(await total(fixture, '---'), 0);
        strict_1.default.equal(await total(fixture, 'zzqqxxnomatch'), 0);
    }, 'demo', 0, ORDERS);
});
(0, node_test_1.default)('the readable set bounds the match: a value in a segment the query may not read changes nothing (C7)', { timeout: 400_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
        const party = target.entities.find((value) => value.entityId === `${ns}:entity.party`);
        const order = party;
        const key = order.searchKey;
        strict_1.default.ok(key.segments.length >= 3, 'the party table has three or more segments');
        // Segments whose column is unbounded text and not the display name or a unique key.
        const columns = await fixture.pool.query(`SELECT column_name FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND table_name = $1
              AND (data_type = 'text' OR character_maximum_length >= 40)`, [order.physicalTableName]);
        const open = new Set(columns.rows.map((row) => row.column_name));
        const hidden = key.segments.find((segment) => segment.role === 'text' && open.has(segment.sourceColumn));
        const readable = key.segments.find((segment) => segment.role === 'display');
        strict_1.default.ok(hidden && readable, 'a plain text segment and a display segment exist');
        const table = (0, fulfillment_js_1.fulfillmentTable)(order);
        // Plant a value only in the hidden segment's source column of one row.
        await fixture.pool.query(`UPDATE ${table} SET ${hidden.sourceColumn} = 'Zzhiddenmarker 4471'
            WHERE record_id = (SELECT record_id FROM ${table} WHERE tenant_id = $1 ORDER BY record_id LIMIT 1)`, [fixture.app.runtime.identity.tenantId]);
        strict_1.default.equal((await fixture.pool.query(`SELECT 1 FROM ${table} WHERE ${hidden.sourceColumn} = 'Zzhiddenmarker 4471'`)).rowCount, 1);
        const count = async (columns, text) => {
            const values = [];
            const predicate = (0, search_key_predicate_js_1.buildSearchKeyPredicate)(`t.${key.physicalName}`, key, columns, text, values);
            if (!predicate)
                return 0;
            const result = await fixture.pool.query(`SELECT count(*)::text AS n FROM ${table} AS t WHERE ${predicate.sql}`, values);
            return Number(result.rows[0].n);
        };
        strict_1.default.equal(await count(new Set([hidden.sourceColumn]), 'zzhiddenmarker'), 1);
        strict_1.default.equal(await count(new Set([readable.sourceColumn]), 'zzhiddenmarker'), 0);
        strict_1.default.equal(await count(new Set([readable.sourceColumn]), 'Zzhidden marker 4471'), 0);
        // A marker typed with separators spans no segment boundary: two segments never join.
        strict_1.default.equal(await count(new Set(key.segments.map((segment) => segment.sourceColumn)), 'zzhiddenmarker4471'), 1);
        // The segment tag cannot be typed: a private-use character in the query is dropped.
        strict_1.default.equal(await count(new Set(key.segments.map((segment) => segment.sourceColumn)), `${hidden.tag}zzhiddenmarker`), 1);
    }, 'demo', 0, 0);
});
/** Copies one row of `table` with a new identity, suffixing the given columns. */
async function copyRow(fixture, table, physicalTable, where, parameters, overrides, suffixed) {
    const columns = await fixture.pool.query(`SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND table_name = $1
        AND is_generated = 'NEVER' ORDER BY ordinal_position`, [physicalTable]);
    const id = (await fixture.pool.query('SELECT gen_random_uuid()::text AS id')).rows[0].id;
    const select = columns.rows.map(({ column_name: name }) => name === 'record_id'
        ? `'${id}'::uuid`
        : name in overrides
            ? overrides[name]
            : suffixed.includes(name)
                ? `left(${name}, 40) || ' B'`
                : name);
    await fixture.pool.query(`INSERT INTO ${table} (${columns.rows.map((c) => c.column_name).join(', ')})
     SELECT ${select.join(', ')} FROM ${table} WHERE ${where} LIMIT 1`, parameters);
    return id;
}
(0, node_test_1.default)("a company-B order never appears in company A's search, by its number or by its key (C2)", { timeout: 400_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
        const entity = (local) => target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
        const order = entity('sales_order');
        const master = target.entities.find((value) => value.legalEntityMaster);
        const { rows } = await storedRows(fixture);
        const number = rows.find((row) => row.number).number;
        const tenant = fixture.app.runtime.identity.tenantId;
        // A second company in the same tenant, and a copy of one order owned by it.
        const second = await copyRow(fixture, (0, fulfillment_js_1.fulfillmentTable)(master), master.physicalTableName, 'tenant_id = $1', [tenant], { [master.legalEntityMaster.fieldColumns.isDefault]: 'false' }, [
            master.legalEntityMaster.fieldColumns.code,
            master.legalEntityMaster.fieldColumns.name,
        ]).catch((error) => {
            throw new Error(`second company could not be seeded: ${String(error)}`);
        });
        await copyRow(fixture, (0, fulfillment_js_1.fulfillmentTable)(order), order.physicalTableName, 'tenant_id = $1 AND archived_at IS NULL', [tenant], { [order.legalEntity.column]: `'${second}'::uuid` }, [(0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_number')]);
        const copies = await fixture.pool.query(`SELECT ${(0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_number')} AS copied
             FROM ${(0, fulfillment_js_1.fulfillmentTable)(order)}
            WHERE ${(0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_number')} LIKE '% B'`);
        strict_1.default.equal(copies.rowCount, 1);
        const copied = copies.rows[0].copied;
        const base = copied.slice(0, -2);
        // Vacuity guard: without the company scope the base number matches both orders.
        const unscoped = await fixture.pool.query(`SELECT count(*)::text AS n FROM ${(0, fulfillment_js_1.fulfillmentTable)(order)}
            WHERE ${order.searchKey.physicalName} LIKE $1`, [`%${(0, search_key_js_1.normalizeSearchText)(base)}%`]);
        strict_1.default.equal(unscoped.rows[0].n, '2');
        // Company A sees its own order only, and never the copy's own text.
        const listed = await total(fixture, base);
        strict_1.default.equal(listed, oracle(rows, base), `${base} listed ${String(listed)} oracle ${String(oracle(rows, base))} rows ${String(rows.length)}`);
        strict_1.default.equal(oracle(rows, base), 1);
        strict_1.default.equal(await total(fixture, copied), 0);
        void number;
    }, 'demo', 0, 6);
});
(0, node_test_1.default)("no regression against today's search: decimal, date, yes/no, reference, long text and one- or two-character searches still match", { timeout: 400_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
        const order = target.entities.find((value) => value.entityId === `${ns}:entity.sales_order`);
        const column = (local) => (0, fulfillment_js_1.fulfillmentColumn)(order, local);
        const key = order.searchKey;
        const segmented = (local) => key.segments.some((segment) => segment.sourceColumn === column(local));
        // Vacuity: none of these columns is read through the key.
        for (const local of [
            'sales_order_freight_amount',
            'sales_order_counter_sale',
            'sales_order_customer_party_id',
            'sales_order_order_date',
        ])
            strict_1.default.equal(segmented(local), false, local);
        strict_1.default.equal(segmented('sales_order_notes'), true);
        const table = (0, fulfillment_js_1.fulfillmentTable)(order);
        const tenant = fixture.app.runtime.identity.tenantId;
        const { rows: picked } = await fixture.pool.query(`SELECT record_id::text AS id, ${column('sales_order_number')} AS number,
                  ${column('sales_order_customer_party_id')} AS customer
             FROM ${table}
            WHERE tenant_id = $1 AND archived_at IS NULL
              AND ${column('sales_order_customer_party_id')} IS NOT NULL
            ORDER BY record_id LIMIT 1`, [tenant]);
        const row = picked[0];
        const dateType = (await fixture.pool.query(`SELECT data_type FROM information_schema.columns
              WHERE table_schema = 'north_star_module' AND table_name = $1 AND column_name = $2`, [order.physicalTableName, column('sales_order_order_date')])).rows[0].data_type;
        await fixture.pool.query(`UPDATE ${table}
              SET ${column('sales_order_notes')} = repeat('a', 600) || ' Zzlongtail 9183',
                  ${column('sales_order_freight_amount')} = 98765.43,
                  ${column('sales_order_counter_sale')} = true
                  ${dateType === 'date' ? `, ${column('sales_order_order_date')} = DATE '2031-07-19'` : ''}
            WHERE record_id = $1::uuid`, [row.id]);
        // Text past the 500-character cut: only today's fold can see it.
        strict_1.default.equal(await total(fixture, 'Zzlongtail 9183'), 1);
        // A selected decimal column.
        strict_1.default.equal(await total(fixture, '98765.43'), 1);
        // A selected date column (a UTC instant is a search gap today too).
        if (dateType === 'date')
            strict_1.default.equal(await total(fixture, '2031-07-19'), 1);
        // A selected yes/no column.
        strict_1.default.ok((await total(fixture, 'yes')) >= 1);
        // A selected reference column: its stored id still matches as text.
        const fragment = row.customer.slice(0, 8);
        const sharing = (await fixture.pool.query(`SELECT count(*)::text AS n FROM ${table}
              WHERE tenant_id = $1 AND archived_at IS NULL
                AND ${column('sales_order_customer_party_id')} LIKE $2`, [tenant, `${fragment}%`])).rows[0].n;
        strict_1.default.ok((await total(fixture, fragment)) >= Number(sharing));
        // One- and two-character searches: the last two digits of a number
        // still find it, as today's substring fold does (not a prefix).
        const { rows } = await storedRows(fixture);
        const tail = row.number.slice(-2);
        const containing = rows.filter((value) => (value.number ?? '').toLowerCase().includes(tail.toLowerCase())).length;
        strict_1.default.ok(containing >= 1);
        strict_1.default.ok((await total(fixture, tail)) >= containing, tail);
        strict_1.default.ok((await total(fixture, row.number.slice(-1))) >= 1);
    }, 'demo', 0, ORDERS);
});
async function totalOn(fixture, surface, q) {
    const url = new URL(fixture.app.baseUrl);
    url.searchParams.set('surface', `${ns}:surface.${surface}`);
    url.searchParams.set('q', q);
    const response = await fetch(url.href, { redirect: 'manual' });
    const html = await response.text();
    strict_1.default.equal(response.status, 200, q);
    strict_1.default.doesNotMatch(html, /data-diagnostic-code=/u, q);
    return Number(/data-list-total="(\d+)"/u.exec(html)?.[1] ?? NaN);
}
/** Copies one row into another tenant, constraint triggers off (the pooled table is shared). */
async function plantForeign(fixture, table, physicalTable, recordId, overrides) {
    const columns = await fixture.pool.query(`SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND table_name = $1
        AND is_generated = 'NEVER' ORDER BY ordinal_position`, [physicalTable]);
    const client = await fixture.pool.connect();
    try {
        await client.query("SET session_replication_role = 'replica'");
        await client.query(`INSERT INTO ${table} (${columns.rows.map((c) => c.column_name).join(', ')})
       SELECT ${columns.rows
            .map(({ column_name: name }) => name === 'tenant_id'
            ? 'gen_random_uuid()'
            : name in overrides
                ? overrides[name]
                : name)
            .join(', ')}
         FROM ${table} WHERE record_id = $1::uuid LIMIT 1`, [recordId]);
    }
    finally {
        await client.query("SET session_replication_role = 'origin'");
        client.release();
    }
}
(0, node_test_1.default)("a second tenant's linked record and child row never reach this tenant's search (C2 at the linked-name and child sites)", { timeout: 400_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
        const entity = (local) => target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
        const party = entity('party');
        const alias = entity('item_alias');
        const tenant = fixture.app.runtime.identity.tenantId;
        // Linked name: a foreign tenant's party carrying this tenant's
        // customer's record id and a name nobody here holds.
        const { rows } = await storedRows(fixture);
        const order = entity('sales_order');
        const customer = (await fixture.pool.query(`SELECT ${(0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_customer_party_id')} AS id
               FROM ${(0, fulfillment_js_1.fulfillmentTable)(order)}
              WHERE tenant_id = $1
                AND ${(0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_customer_party_id')} ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              LIMIT 1`, [tenant])).rows[0].id;
        strict_1.default.ok(rows.length > 0);
        await plantForeign(fixture, (0, fulfillment_js_1.fulfillmentTable)(party), party.physicalTableName, customer, {
            [(0, fulfillment_js_1.fulfillmentColumn)(party, 'party_name')]: "'Zzforeignparty 5521'",
        });
        strict_1.default.equal(await total(fixture, 'Zzforeignparty 5521'), 0, 'a foreign party never names this tenant order');
        // Child: a foreign tenant's alias row pointing at this tenant's item.
        const own = (await fixture.create('item_alias', {
            value: 'ZZOWN-ALIAS-31',
            kind: `${ns}:option.item_alias_kind_barcode`,
        }, { item: fixture.item }, false)).recordId;
        await plantForeign(fixture, (0, fulfillment_js_1.fulfillmentTable)(alias), alias.physicalTableName, own, {
            [(0, fulfillment_js_1.fulfillmentColumn)(alias, 'item_alias_value')]: "'Zzforeignalias 7731'",
        });
        strict_1.default.equal((await fixture.pool.query(`SELECT 1 FROM ${(0, fulfillment_js_1.fulfillmentTable)(alias)}
                WHERE ${(0, fulfillment_js_1.fulfillmentColumn)(alias, 'item_alias_value')} = 'Zzforeignalias 7731'`)).rowCount, 1, 'the foreign alias is planted');
        strict_1.default.equal(await totalOn(fixture, 'item_list', 'Zzforeignalias 7731'), 0, 'a foreign alias never finds this tenant item');
        // Vacuity: this tenant's own alias still finds its item.
        strict_1.default.ok((await totalOn(fixture, 'item_list', 'zzown alias 31')) >= 1, 'an own alias finds its item');
    }, 'demo', 0, ORDERS);
});
