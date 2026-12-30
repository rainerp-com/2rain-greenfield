"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.journey = journey;
// postgres-suite: postgres-654 (estimate 300 s)
/**
 * PRICES-HOME-1 on PostgreSQL: a company without the sales module and one with
 * it price a trade order the same, bill it the same and read the same on the
 * customer's page. The prices: 9.00 from 100 pieces for a group of customers,
 * 12.50 below, 8.75 for one named customer from 1 July.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const credit_limit_world_js_1 = require("../helpers/credit-limit-world.js");
const holds_world_js_1 = require("../helpers/holds-world.js");
const prices_home_design_js_1 = require("../helpers/prices-home-design.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const TRADE = 'custom_trade_order';
const LINES = `${TRADE}_lines`;
const plain = (value) => String(value)
    .replace(/(\.\d*?)0+$/u, '$1')
    .replace(/\.$/u, '');
async function priceLists(company, named, group) {
    const { invoke, master, product, revision } = company;
    await invoke('item_update', {
        recordId: product,
        expectedRevision: await revision('item', product),
        patch: { [`${taken_billing_fixture_js_1.NS}field.item_price_cad`]: '12.5' },
    });
    const list = async (code, priority, minimum, price, customers, from) => {
        const id = await master('price_list', {
            code,
            name: code,
            currency: 'CAD',
            priority,
            status: `${taken_billing_fixture_js_1.NS}option.price_list_status_active`,
        }, false);
        const add = (kind, values) => invoke(`price_list_${kind}_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: Object.fromEntries(Object.entries({ ...values, ...(from && { valid_from: from }) }).map(([key, value]) => [`${taken_billing_fixture_js_1.NS}field.price_list_${kind}_${key}`, value])),
            relations: { [`${taken_billing_fixture_js_1.NS}relation.price_list_${kind}_price_list`]: id },
        });
        await add('entry', {
            item_id: product,
            minimum_quantity: minimum,
            unit_price: price,
        });
        for (const party_id of customers)
            await add('assignment', { party_id });
    };
    await list('WHOLESALE', '10', '100', '9', [named, ...group]);
    await list('NAMED', '20', '1', '8.75', [named], '2026-07-01');
}
async function journey(company) {
    const { world, invoke, revision, buyer, product, pool } = company;
    const [named, other] = [await buyer('5000'), await buyer('5000')];
    for (const recordId of [named, other])
        await invoke('party_role_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [`${taken_billing_fixture_js_1.NS}field.party_role_kind`]: `${taken_billing_fixture_js_1.NS}option.customer`,
                [`${taken_billing_fixture_js_1.NS}field.party_role_status`]: `${taken_billing_fixture_js_1.NS}option.active`,
            },
            relations: { [`${taken_billing_fixture_js_1.NS}relation.party_role_party`]: recordId },
        });
    await priceLists(company, named, [other]);
    /** A trade order; each line's price is found, its Amount then stated. */
    const trade = async (customer, day, pieces) => {
        const { recordId } = await world.create(TRADE, { name: `Order of ${day}`, customer, currency: 'CAD', pricing_date: day }, { account: customer });
        const lines = [];
        for (const [k, count] of pieces.entries()) {
            const line = await world.create(LINES, { line_number: String(k + 1), item: product, pieces: String(count) }, { parent: recordId });
            const read = (await world.read(LINES, line.recordId)).values;
            const at = (name) => plain(read[`${taken_billing_fixture_js_1.NS}field.${LINES}_${name}`]);
            const cents = Math.round(Number(at('unit_price')) * count * 100);
            const amount = `${String(Math.floor(cents / 100))}.${String(cents % 100).padStart(2, '0')}`;
            await invoke(`${LINES}_update`, {
                recordId: line.recordId,
                expectedRevision: await revision(LINES, line.recordId),
                patch: { [`${taken_billing_fixture_js_1.NS}field.${LINES}_amount`]: plain(amount) },
            });
            lines.push([at('unit_price'), at('price_basis'), amount]);
        }
        return { recordId, lines };
    };
    const bill = async (recordId, total) => {
        const made = (await invoke(`${TRADE}_${taken_billing_fixture_js_1.BILL.replace('custom_', '')}_generate`, {
            recordId,
            expectedRevision: await revision(TRADE, recordId),
        })).capabilityResult;
        const amounts = (await company.billLines(made.documentId))
            .map((one) => Number(one.amount).toFixed(2))
            .sort();
        await company.issue(made.documentId, total);
        return amounts;
    };
    const june = await trade(named, '2026-06-30', [10, 100]);
    const july = await trade(named, '2026-07-01', [10, 100]);
    const group = await trade(other, '2026-07-01', [99, 100]);
    const billed = await bill(july.recordId, '962.5');
    const before = await company.customerPage(named);
    // Agreed work on the company's own order counts beside the open bill.
    const agreed = await company.draft('Agreed', named, ['1000']);
    strict_1.default.equal(await company.move(agreed.id), 'accepted');
    const page = await company.customerPage(named);
    // The page and the rule add up the same: 0.01 more than is left is stopped.
    const more = await company.draft('One cent', named, ['3037.51']);
    const stopped = await company.move(more.id);
    // Who may not read one of the types that count reads no figure.
    const grant = async (revoked) => {
        const { rowCount } = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${revoked}
        WHERE permission_id=$1`, [`${taken_billing_fixture_js_1.NS}permission.${taken_billing_fixture_js_1.ORDER}_read`]);
        strict_1.default.ok(rowCount);
    };
    await grant('transaction_timestamp()');
    const unseen = await company.customerPage(named);
    await grant('NULL');
    // Nor anybody while a company that is not on their list counts.
    const { table, scope } = company;
    const elsewhere = (0, node_crypto_1.randomUUID)();
    const owner = await pool.connect();
    try {
        await owner.query('BEGIN');
        await owner.query("SET LOCAL session_replication_role='replica'");
        const { rows } = await owner.query(`SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum)
                FILTER (WHERE attname <> 'legal_entity_id') AS names,
              max(attname) FILTER (WHERE attname = 'legal_entity_id') AS company
         FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0
          AND NOT attisdropped AND attgenerated=''`, [table(taken_billing_fixture_js_1.ORDER)]);
        strict_1.default.equal(rows[0].company, 'legal_entity_id');
        const copied = await owner.query(`INSERT INTO ${table(taken_billing_fixture_js_1.ORDER)}(legal_entity_id, ${rows[0].names})
       SELECT $3::uuid, ${rows[0].names} FROM ${table(taken_billing_fixture_js_1.ORDER)}
        WHERE tenant_id=$1 AND record_id=$2`, [scope[0], agreed.id, elsewhere]);
        strict_1.default.equal(copied.rowCount, 1);
        await owner.query('COMMIT');
    }
    finally {
        await owner.query('ROLLBACK');
        owner.release();
    }
    const foreign = await company.customerPage(named);
    return {
        june: june.lines,
        july: july.lines,
        group: group.lines,
        billed,
        before,
        page,
        stopped,
        unseen,
        foreign,
    };
}
const LIMIT_ONLY = {
    limit: '5000.00',
    open: null,
    agreed: null,
    available: null,
    status: null,
};
const EXPECTED = {
    june: [
        ['12.5', 'item', '125.00'],
        ['9', 'list', '900.00'],
    ],
    july: [
        ['8.75', 'list', '87.50'],
        ['8.75', 'list', '875.00'],
    ],
    group: [
        ['12.5', 'item', '1237.50'],
        ['9', 'list', '900.00'],
    ],
    billed: ['87.50', '875.00'],
    before: {
        limit: '5000.00',
        open: '962.50',
        agreed: '0.00',
        available: '4037.50',
        status: 'Within limit',
    },
    page: {
        limit: '5000.00',
        open: '962.50',
        agreed: '1000.00',
        available: '3037.50',
        status: 'Within limit',
    },
    unseen: LIMIT_ONLY,
    foreign: LIMIT_ONLY,
};
for (const [name, authored] of [
    ['without', holds_world_js_1.withoutSales],
    ['with', prices_home_design_js_1.shippedAuthored],
])
    (0, node_test_1.default)(`PRICES-HOME-1: prices, the bill and the customer's page ${name} the sales module`, { timeout: 600_000 }, () => (0, credit_limit_world_js_1.withCreditLimit)(`prices-home-${name}`, async (company) => {
        const { stopped, ...found } = await journey(company);
        strict_1.default.deepEqual(found, EXPECTED);
        strict_1.default.match(stopped, /CAD 0\.01 is over/u);
    }, undefined, {
        authored: authored(),
        more: (0, prices_home_design_js_1.tradeOrderChanges)(`${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.BILL}`),
    }));
