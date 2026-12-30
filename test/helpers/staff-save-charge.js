"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveLinkedCharge = saveLinkedCharge;
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_charge_design_js_1 = require("./staff-charge-design.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const stored_charge_preview_js_1 = require("../../packages/postgres-provider/src/stored-charge-preview.js");
const staff_issued_invoice_js_1 = require("./staff-issued-invoice.js");
const staff_priced_receipt_js_1 = require("./staff-priced-receipt.js");
async function saveLinkedCharge(f, session, revoke, ids) {
    const { handle, pool } = session;
    const { ledger, table, link, scope, live } = await (0, staff_issued_invoice_js_1.staffBillingCommands)(f, handle);
    const before = await ledger();
    strict_1.default.ok(before.length, 'missing posted receipt journal');
    await (0, staff_charge_design_js_1.publishChargeDesign)(f, session);
    const { create, invoke } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
    const charge = 'custom_cost_check';
    const line = charge + '_lines';
    const { account } = ids;
    const parent = await create(charge, { name: 'First delivery', currency: 'CAD' }, { account });
    const row = await create(line, {
        line_number: '1',
        description: 'First batch',
        billed: '5',
        unit: 'EA',
        price: '5',
        amount: '25',
    }, {
        parent,
        product: ids.item,
        request: ids.orderLine,
        delivery: ids.deliveryLine,
    });
    const field = (name) => 'northstar.app:field.' + charge + '_' + name;
    const column = (name) => (0, storage_js_1.physicalNameFor)('column', field(name));
    const headers = await pool.query(`SELECT record_id AS id, ${link(charge + '_account')} AS account, ${column('currency')} AS currency
           FROM ${table(charge)} WHERE ${live}`, scope);
    strict_1.default.deepEqual(headers.rows, [{ id: parent, account, currency: 'CAD' }], 'wrong stored charge account or currency');
    const lines = await pool.query(`SELECT record_id AS id, ${link(line + '_parent')} AS parent,
           ${link(line + '_product')} AS product, ${link(line + '_request')} AS request, ${link(line + '_delivery')} AS delivery,
           trim_scale(${column('lines_billed')})::text AS billed, ${column('lines_unit')} AS unit,
           trim_scale(${column('lines_price')})::text AS price, trim_scale(${column('lines_amount')})::text AS amount
         FROM ${table(line)} WHERE ${live}`, scope);
    strict_1.default.deepEqual(lines.rows, [
        {
            id: row,
            parent,
            product: ids.item,
            request: ids.orderLine,
            delivery: ids.deliveryLine,
            billed: '5',
            unit: 'EA',
            price: '5',
            amount: '25',
        },
    ], 'stored charge lost its source lines or entered amounts');
    strict_1.default.deepEqual(await ledger(), before, 'publishing or saving a charge draft changed the journal');
    const dataset = 'northstar.app:dataset.' + line;
    const detail = (id, selected) => session.visit('/?' +
        new URLSearchParams({
            surface: 'northstar.app:surface.' + charge + '_detail',
            record: id,
            ...(selected && {
                dataset,
                selected,
                ['select:' + dataset]: selected,
            }),
            ['northstar.app:parameter.' + charge + '_get_legal_entity_scope']: f.company,
        }));
    const page = await detail(parent);
    strict_1.default.equal(page.status, 200, 'could not open the saved charge');
    strict_1.default.match(page.html, /Compare saved prices/u, 'the signed-in charge omitted the source comparison');
    strict_1.default.match(page.html, /Requested quantity for this line is 5(?:\.0+)? EA\./u, 'the requested quantity was missing');
    strict_1.default.match(page.html, /Receipt<\/th><td>5(?:\.0+)? EA<\/td><td>CAD 4(?:\.0+)?<\/td>/u, 'wrong receipt price on the saved charge');
    strict_1.default.match(page.html, /Charge<\/th><td>5(?:\.0+)? EA<\/td><td>CAD 5(?:\.0+)?<\/td>/u, 'wrong billed price on the saved charge');
    strict_1.default.match(page.html, /The charge is CAD 1 higher per unit than the receipt[.]/u, 'price difference missing on the saved charge');
    strict_1.default.doesNotMatch(page.html, /above its saved quantity/u, 'the charge counted the selected line twice');
    const stale = await detail(parent, ids.deliveryLine);
    strict_1.default.equal(stale.status, 200);
    strict_1.default.doesNotMatch(stale.html, /Compare saved prices/u, 'comparison replaced a stale selection with the only visible line');
    const permission = 'northstar.app:permission.custom_arrivals_read';
    await revoke(permission, true);
    try {
        const limited = await detail(parent);
        strict_1.default.equal(limited.status, 200);
        strict_1.default.doesNotMatch(limited.html, /Compare saved prices/u, 'receipt details survived loss of the header grant');
    }
    finally {
        await revoke(permission, false);
    }
    const { tenantId, environmentId, actor } = session;
    const generation = (await session.active()).generation;
    const entityId = 'northstar.app:entity.' + charge;
    const orderRate = 'northstar.app:field.custom_source_requests_lines_unit_rate';
    const evaluate = async (orderUnitPriceFieldId = orderRate, expectedRevision = 1, recordId = parent) => {
        const db = await pool.connect();
        try {
            await db.query('BEGIN');
            await db.query(`SELECT set_config('north_star.tenant_id',$1,true),
          set_config('north_star.environment_id',$2,true),
          set_config('north_star.principal_id',$3,true)`, [tenantId, environmentId, actor.principalId]);
            const result = await (0, stored_charge_preview_js_1.recordStoredChargePreview)(db, {
                ...generation,
                companyId: f.company,
                recordId,
                expectedRevision,
                editable: {
                    entityId,
                    orderUnitPriceFieldId,
                    orderAccountRelationId: 'northstar.app:relation.custom_source_requests_supplier',
                },
            });
            await db.query('COMMIT');
            return result;
        }
        catch (error) {
            await db.query('ROLLBACK');
            throw error;
        }
        finally {
            db.release();
        }
    };
    const history = async (id = parent) => (await pool.query(`SELECT record_revision, currency, outcome, charged_minor, expected_minor,
                total_variance_minor, variance_digest, lines
           FROM platform.document_match_evaluations
          WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3
            AND entity_id=$4 AND record_id=$5 ORDER BY charged_minor DESC`, [...scope, entityId, id])).rows;
    await strict_1.default.rejects(evaluate(field('lines_price')), /MATCH_RULE_INVALID/u, 'owner charge accepted its own price as the order rate');
    await strict_1.default.rejects(evaluate(orderRate, 2), /MATCH_DRAFT_STALE/u, 'owner charge preview ignored the saved revision');
    strict_1.default.deepEqual(await history(), [], 'refused preview recorded an evaluation');
    const conflict = await create(charge, { name: 'Conflicting header', currency: 'CAD' }, { account });
    await create(line, {
        line_number: '1',
        description: 'First batch',
        billed: '1',
        unit: 'EA',
        price: '4',
        amount: '4',
    }, {
        parent: conflict,
        product: ids.item,
        request: ids.orderLine,
        delivery: ids.differentHeader,
    });
    const conflictPage = await detail(conflict);
    strict_1.default.equal(conflictPage.status, 200);
    strict_1.default.doesNotMatch(conflictPage.html, /Compare saved prices/u, 'comparison used a receipt belonging to another request');
    const wrongProduct = await create(charge, { name: 'Another product', currency: 'CAD' }, { account });
    await create(line, {
        line_number: '1',
        description: 'First batch',
        billed: '5',
        unit: 'EA',
        price: '4',
        amount: '20',
    }, {
        parent: wrongProduct,
        product: ids.anotherItem,
        request: ids.orderLine,
        delivery: ids.deliveryLine,
    });
    const productPage = await detail(wrongProduct);
    strict_1.default.equal(productPage.status, 200);
    strict_1.default.doesNotMatch(productPage.html, /Compare saved prices/u, 'compared the right receipt with a different billed product');
    await strict_1.default.rejects(evaluate(orderRate, 1, wrongProduct), /MATCH_PRODUCT_MISMATCH/u, 'accepted the same amount against a different billed product');
    strict_1.default.deepEqual(await history(wrongProduct), [], 'the rejected product left a price decision');
    const other = await create('party', { number: 'S-03', name: 'Supplier C' });
    const wrong = await create(charge, { name: 'Different account', currency: 'CAD' }, { account: other });
    await create(line, {
        line_number: '1',
        description: 'First batch',
        billed: '5',
        unit: 'EA',
        price: '4',
        amount: '20',
    }, {
        parent: wrong,
        product: ids.item,
        request: ids.orderLine,
        delivery: ids.deliveryLine,
    });
    const otherPage = await detail(wrong);
    strict_1.default.equal(otherPage.status, 200);
    strict_1.default.doesNotMatch(otherPage.html, /Compare saved prices/u, 'compared a receipt for another account');
    await strict_1.default.rejects(evaluate(orderRate, 1, wrong), /MATCH_ACCOUNT_MISMATCH/u, 'owner charge matched the right amount for the wrong account');
    strict_1.default.deepEqual(await history(wrong), [], 'wrong account wrote an evaluation');
    // The order rate was CAD 7. Only the posted receipt cost of CAD 4
    // explains the CAD 20 expected amount for these five units.
    const held = await evaluate();
    strict_1.default.ok(held.ok && held.outcome === 'held', 'owner charge missed the CAD 25 price hold');
    strict_1.default.equal(held.chargedTotalMinor, 2500n);
    strict_1.default.equal(held.expectedTotalMinor, 2000n);
    strict_1.default.equal(held.totalVarianceMinor, 500n);
    strict_1.default.deepEqual(held.lines[0].held, ['pricePercent']);
    // Read the original credit independently from the posted journal.
    const posted = await pool.query(`SELECT l.account_id, l.entry_id, l.line_number, m.movement_id
       FROM platform.ledger_lines l
       JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,entry_id)
       JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.company_id=$3
        AND m.source_line_id=$4 AND l.side='C' AND l.amount=2000 AND l.currency_code='CAD'`, [...scope, ids.deliveryLine]);
    strict_1.default.equal(posted.rowCount, 1, 'missing original clearing credit');
    const credit = posted.rows[0];
    const base = {
        currency: 'CAD',
        minorScale: 2,
        clearingDebits: [{ accountId: credit.account_id, amountMinor: 2000n }],
    };
    const share = {
        lineId: row,
        movementId: credit.movement_id,
        entryId: credit.entry_id,
        lineNumber: credit.line_number,
        clearingAccountId: credit.account_id,
        clearingMinor: 2000n,
    };
    strict_1.default.deepEqual(held.baseDistribution, {
        ...base,
        shares: [{ ...share, priceVarianceMinor: 500n }],
        priceVariance: { side: 'D', amountMinor: 500n },
        baseMinor: 2500n,
    }, 'held base lost the original receipt credit or difference');
    const evidence = (result, price, charged, variance) => ({
        record_revision: '1',
        currency: 'CAD',
        outcome: result.outcome,
        charged_minor: charged,
        expected_minor: '2000',
        total_variance_minor: variance,
        variance_digest: result.varianceDigest,
        lines: [
            {
                ...result.lines[0],
                lineId: row,
                orderLineId: ids.orderLine,
                deliveryLineId: ids.deliveryLine,
                quantity: '5',
                unitPrice: price,
                expectedUnit: '4',
                expectedFrom: 'delivery',
                chargedMinor: charged,
                expectedMinor: '2000',
                varianceMinor: variance,
            },
        ],
    });
    const original = evidence(held, '5', '2500', '500');
    strict_1.default.deepEqual(await history(), [original], 'owner charge lost the saved source lines or hold');
    await invoke(line + '_update', {
        recordId: row,
        expectedRevision: 1,
        patch: { [field('lines_price')]: '4' },
    });
    const inconsistent = await detail(parent);
    strict_1.default.equal(inconsistent.status, 200);
    strict_1.default.match(inconsistent.html, /The saved amount is CAD 25[.] Quantity times unit price gives CAD 20[.]/u, 'the signed-in comparison hid a stale line amount');
    const mismatch = await evaluate();
    strict_1.default.ok(!mismatch.ok && mismatch.code === 'MATCH_AMOUNT_MISMATCH', 'the check accepted a stale line amount');
    strict_1.default.deepEqual(await history(), [original], 'a stale line amount left a price decision');
    await invoke(line + '_update', {
        recordId: row,
        expectedRevision: 2,
        patch: { [field('lines_amount')]: '20' },
    });
    const reloaded = await detail(parent);
    strict_1.default.equal(reloaded.status, 200);
    strict_1.default.match(reloaded.html, /Compare saved prices/u);
    strict_1.default.doesNotMatch(reloaded.html, /The saved amount is/u, 'the saved amount warning survived correction');
    strict_1.default.doesNotMatch(reloaded.html, /per unit than the receipt|above its saved quantity/u, 'a saved correction left a stale difference');
    const within = await evaluate();
    strict_1.default.ok(within.ok && within.outcome === 'within', 'owner charge did not reload the corrected line');
    strict_1.default.equal(within.chargedTotalMinor, 2000n);
    strict_1.default.equal(within.expectedTotalMinor, 2000n);
    strict_1.default.equal(within.totalVarianceMinor, 0n);
    strict_1.default.notEqual(within.varianceDigest, held.varianceDigest, 'owner charge reused the stale evaluation');
    strict_1.default.deepEqual(within.baseDistribution, {
        ...base,
        shares: [{ ...share, priceVarianceMinor: 0n }],
        priceVariance: null,
        baseMinor: 2000n,
    }, 'corrected base kept a variance or changed the clearing debit');
    const corrected = evidence(within, '4', '2000', '0');
    strict_1.default.deepEqual(await history(), [original, corrected], 'owner charge lost the correction history');
    const additional = await create(line, {
        line_number: '2',
        description: 'Additional',
        billed: '1',
        unit: 'EA',
        price: '4',
        amount: '4',
    }, {
        parent,
        product: ids.item,
        request: ids.orderLine,
        delivery: ids.deliveryLine,
    });
    const undecided = await detail(parent);
    strict_1.default.equal(undecided.status, 200);
    strict_1.default.doesNotMatch(undecided.html, /Compare saved prices/u, 'comparison guessed a line on a multi-line charge');
    const selectedPage = await detail(parent, additional);
    strict_1.default.equal(selectedPage.status, 200);
    strict_1.default.match(selectedPage.html, /Charge<\/th><td>1 EA<\/td><td>CAD 4<\/td>/u, 'comparison ignored the selected line');
    strict_1.default.match(selectedPage.html, /Visible charge lines total 6 EA for this receipt line, 1 EA above its saved quantity[.]/u, 'the comparison missed two lines charging the same receipt');
    const excess = await evaluate();
    strict_1.default.equal(!excess.ok && excess.code, 'MATCH_QUANTITY_OVER_CAP', 'owner charge ignored the sixth unit against the same receipt');
    strict_1.default.deepEqual(await history(), [original, corrected], 'over-cap owner charge wrote an evaluation');
    // Neither a different receipt nor another unit belongs in the selected sum.
    for (const [number, unit, delivery, product] of [
        ['3', 'EA', ids.differentHeader, ids.item],
        ['4', 'BOX', ids.deliveryLine, ids.item],
        ['5', 'EA', ids.deliveryLine, ids.anotherItem],
    ]) {
        await create(line, {
            line_number: number,
            description: 'Separate quantity',
            billed: '7',
            unit,
            price: '4',
            amount: '28',
        }, { parent, product, request: ids.orderLine, delivery });
    }
    const mixed = await detail(parent, row);
    strict_1.default.equal(mixed.status, 200);
    strict_1.default.match(mixed.html, /Visible charge lines total 6 EA for this receipt line, 1 EA above its saved quantity[.]/u, 'combined different receipt lines or units');
    strict_1.default.deepEqual(await history(), [original, corrected], 'opening the comparison recorded an evaluation');
    strict_1.default.deepEqual(await ledger(), before, 'checking or correcting the owner charge changed the journal');
}
