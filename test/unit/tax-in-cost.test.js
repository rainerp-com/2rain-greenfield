"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * TAX-IN-COST-1: the functions the migration states again lose exactly the lines
 * named here, and what a person reads of tax that is part of what goods cost.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const document_tax_refusals_js_1 = require("../../apps/web/src/document-tax-refusals.js");
const stock_cost_js_1 = require("../../packages/canonical-model/src/stock-cost.js");
const bill_price_words_js_1 = require("../../packages/postgres-provider/src/bill-price-words.js");
const document_stock_back_cost_js_1 = require("../../packages/postgres-provider/src/document-stock-back-cost.js");
const supplier_credit_words_js_1 = require("../../packages/postgres-provider/src/supplier-credit-words.js");
const live_bodies_js_1 = require("../helpers/live-bodies.js");
const GONE = {
    bill_issue_exact_review: [
        "IF grp.billed<>grp.open_quantity AND (NOT follows OR binding ? 'tax' OR grp.billed>grp.open_quantity) THEN",
        '-- Tax given back later follows the one bill of an arrival; two could not be told apart.',
        "IF binding ? 'tax' AND north_star_internal.bill_price_billed(company,grp.movement_id) THEN",
    ],
    open_item_post_claim_plan: [
        "claims jsonb:=facts->'billClaims'; saved jsonb:=facts-'billClaims'; plan jsonb; control jsonb; clearing jsonb; roles jsonb;",
        'taxes jsonb; unclaimed text; difference jsonb; BEGIN',
        '-- The goods keep the cost they came in at only when every cent of the tax is',
        "-- claimed. What the rest does to that cost is the accountant's to say.",
        'SELECT k.label INTO unclaimed FROM jsonb_array_elements(components) c JOIN platform.tax_components k',
        "ON (k.tenant_id,k.environment_id,k.component_id)=(t,e,c->>'componentId')",
        "WHERE (c->>'tax')::numeric IS DISTINCT FROM (c->>'recoverable')::numeric ORDER BY k.label LIMIT 1;",
        "IF FOUND THEN RAISE EXCEPTION 'billClaim.taxNotClaimed: %',unclaimed; END IF;",
        "|| CASE WHEN difference IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('priceDifference',difference-'legs') END;",
    ],
    open_item_post_claimed: [
        'facts jsonb; plan jsonb; claim uuid; taxed jsonb; BEGIN',
        "FROM jsonb_array_elements(facts->'billClaims') c WHERE c ? 'lineCostMinor'));",
        "CASE WHEN plan ? 'priceDifference' THEN (SELECT jsonb_agg(DISTINCT l->'item') FROM jsonb_array_elements(plan#>'{priceDifference,lines}') l) END,",
        "coalesce(c->>'lineCostMinor',c->>'clearingMinor')::bigint-(c->>'clearingMinor')::bigint,0",
        "FROM jsonb_array_elements(facts->'billClaims') c ORDER BY c->>'lineId';",
    ],
    bill_price_plan: [
        "IF r.back<>0 THEN RAISE EXCEPTION 'billPrice.goodsBack'; END IF;",
        "IF day<r.came THEN RAISE EXCEPTION 'billPrice.beforeGoods: % %',day,r.came; END IF;",
        "CROSS JOIN LATERAL jsonb_array_elements(x->'gone') j WHERE j->>'record' IS NOT NULL AND j->>'amount'<>'0' LOOP",
    ],
    bill_price_agrees: [
        'SELECT NOT EXISTS (SELECT FROM (SELECT s.bill_line_id AS line,s.movement_id AS movement,s.price_variance_minor::numeric AS minor',
        '(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,claim) AND s.price_variance_minor<>0) settled',
    ],
    bill_void_exact: [
        'WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(t,e,company,issue.claim_id) AND s.price_variance_minor<>0));',
    ],
    stock_receipt_position: [
        '), live AS (SELECT h.reason_code,s.claim_id,s.quantity,s.clearing_minor,s.price_variance_minor FROM platform.bill_clearing_settlements s',
        "), standing AS (SELECT min(claim_id::text)::uuid AS claim,sum(quantity) AS units,sum(clearing_minor+price_variance_minor) AS minor,sum(clearing_minor) AS cleared FROM live WHERE reason_code='openItem.issue'",
    ],
    stock_books_send_back: [],
    stock_finish_plan: [
        '-- Tax on a bill that names the record: whether it belongs in the cost is not decided here (owner, accountant).',
        'IF EXISTS (SELECT FROM north_star_internal.stock_finish_lines(c,ord.entity,record,kinds) l JOIN platform.document_tax_assessments x',
        'ON (x.tenant_id,x.environment_id,x.company_id,x.document_entity_id,x.record_id)=(t,e,c,l.source_type,l.source_id) WHERE x.tax_total<>0',
        "AND NOT (l.role_id='northstar.ledger:role.cost_of_sales' AND EXISTS (SELECT FROM platform.stock_cost_additions b",
        "WHERE (b.tenant_id,b.environment_id,b.company_id,b.source_entity_id,b.source_record_id,b.split)=(t,e,c,l.source_type,l.source_id,'bill')))",
        "GROUP BY l.source_type,l.source_id HAVING sum(l.counted)<>0) THEN RAISE EXCEPTION 'stockFinish.taxed'; END IF;",
    ],
    stock_cost_plan: [
        '-- Tax on the bill: whether it belongs in the cost is not decided here (owner, accountant).',
        'IF EXISTS (SELECT FROM platform.document_tax_assessments a WHERE (a.tenant_id,a.environment_id,a.company_id,a.document_entity_id,a.record_id)=',
        "(t,e,c,entity,record) AND a.tax_total<>0) THEN RAISE EXCEPTION 'stockCost.taxed'; END IF;",
    ],
    ledger_mark_copied: [
        'SELECT FROM platform.bill_clearing_claims q CROSS JOIN LATERAL jsonb_array_elements_text(q.taken_from) i',
        'CROSS JOIN LATERAL north_star_internal.stock_cost_items(company,i::uuid) kept(item)',
    ],
    tax_compute_credit: [
        "'tax', given.tax::text, 'recoverable', (CASE own_direction WHEN 'input' THEN given.tax ELSE round(0::numeric, doc_scale) END)::text,",
        "'claimed', k.tax = k.recoverable, 'overBill', before.unrounded + g.unrounded > k.unrounded) END ORDER BY g.component_id), '[]') INTO totals",
        "sum((d->>'unrounded')::numeric) AS unrounded",
        'CROSS JOIN LATERAL (SELECT coalesce(sum(b.unrounded), 0) AS unrounded, coalesce(sum(b.tax), 0) AS tax',
        'ELSE greatest(round(before.unrounded + g.unrounded, doc_scale) - before.tax, round(0::numeric, doc_scale)) END AS tax) given;',
        "SELECT CASE WHEN (c->>'claimed')::boolean THEN 'taxOverBill: ' ELSE 'taxNotClaimed: ' END || n.label INTO over FROM jsonb_array_elements(totals) c",
        "WHERE NOT (c->>'claimed')::boolean OR (c->>'overBill')::boolean ORDER BY n.label LIMIT 1;",
    ],
    open_item_post_credit_plan: [
        "SELECT jsonb_agg(l||jsonb_build_object('creditedMinor',north_star_internal.ledger_minor_units((l->>'credited')::numeric,minor)::text,",
    ],
    open_item_post_preview: [
        'RETURN north_star_internal.tax_plan_with_proofs(',
        "north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'),item_id,company,facts)",
    ],
    open_item_issue_posting_review: [
        "SELECT jsonb_agg(leg || jsonb_build_object('code', a.account_code, 'label', a.label)",
        'JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id) =',
        "(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),leg->>'qualifier');",
    ],
    open_item_credited_roles: [],
    stock_books_reconcile_movements: [
        '-- once every unit is gone.',
        'GROUP BY 1,worth.minor,r.quantity_delta HAVING -sum(f.minor) NOT BETWEEN 0 AND worth.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta',
        'OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-worth.minor)),',
    ],
};
(0, node_test_1.default)('the functions stated again lose no clause but the ones named here', () => {
    const { open_item_post: post, ...gone } = (0, live_bodies_js_1.linesGone)('_tax_in_cost.sql');
    strict_1.default.deepEqual(gone, GONE);
    // `linesGone` knows a function by its name alone, and platform.open_item_post
    // shares it: only that one's lines may be missing, none of 0322's own body.
    const kept = (0, node_fs_1.readFileSync)('db/migrations/0405_tax_in_cost.sql', 'utf8');
    strict_1.default.ok(post);
    for (const own of [
        "RAISE EXCEPTION 'openItemPost.unboundNumber'",
        "RAISE EXCEPTION 'openItemPost.unearnedSuppliedLine'",
        "RAISE EXCEPTION 'tax.creditOverDocument'",
        'tax_require_proofs(',
    ])
        strict_1.default.ok(kept.includes(own), own);
});
(0, node_test_1.default)('the review names the tax, and where it goes to who may know', () => {
    strict_1.default.equal((0, bill_price_words_js_1.taxInCostSentence)('840', 'CAD', 2), 'CAD 8.40 of tax is not claimed back and is part of what the goods cost.');
    const line = {
        item: 'i',
        quantity: '10.000000000',
        unit: 'EA',
        amount: '840',
        tax: '840',
        stocked: '504',
        gone: [{ entity: 'e', record: 'r', amount: '336' }],
    };
    const said = (one) => (0, bill_price_words_js_1.priceDifferenceSentence)(one, 'KIT', 'CAD', 2, () => 'Job 7');
    strict_1.default.equal(said(line), 'KIT: CAD 5.04 goes to the goods still in stock, CAD 3.36 goes to cost of sales, for goods already gone (CAD 3.36 on Job 7).');
    strict_1.default.equal(said({
        ...line,
        gone: [{ entity: null, record: null, recordClosed: true, amount: '336' }],
    }), 'KIT: CAD 5.04 goes to the goods still in stock, CAD 3.36 goes to cost of sales, for goods already gone (CAD 3.36 on a record you cannot open).');
    strict_1.default.equal(said({
        ...line,
        receivedPrice: '12',
        billPrice: '13',
        tax: '910',
        amount: '1910',
        stocked: '1910',
        gone: [],
    }), 'KIT: 10 EA, received at CAD 12.00 each, billed at CAD 13.00. With CAD 9.10 of tax not claimed back the difference is CAD 19.10 more: CAD 19.10 goes to the goods still in stock.');
});
(0, node_test_1.default)('no sentence leaves tax to an accountant any more', () => {
    for (const code of [
        'notBooked',
        'noCostOfSales',
        'stockLeftSince',
        'mergedSince',
        'voidLeavesLess',
    ]) {
        const words = (0, stock_cost_js_1.billPriceSentence)(`billPrice.${code}`);
        strict_1.default.match(words ?? '', /tax that is not claimed back/u, code);
        strict_1.default.doesNotMatch(words, /accountant/u);
    }
    strict_1.default.equal((0, document_tax_refusals_js_1.documentTaxRefusal)(new Error('billClaim.taxNotClaimed: Tax B')), null);
    strict_1.default.match((0, supplier_credit_words_js_1.supplierCreditRefusal)(new Error('supplierCredit.returnTwoBills: 6')), /Send back at most 6 on this line, and the rest on another return after it\./u);
});
(0, node_test_1.default)('the last goods take along only the cents of rounding', () => {
    const day = (n) => `2026-01-0${String(n)}T10:00:00.000Z`;
    const at = (n, role = 'issue', sourceType = 'documentStock') => ({
        effectiveAt: day(n),
        recordedAt: day(n),
        role,
        sourceType,
    });
    const line = (id, n) => ({
        line: id,
        effectiveAt: day(n),
        recordedAt: day(n),
    });
    const own = [line('a', 2)];
    // The arrival itself, and one take after it: one cent, either way.
    const one = [at(2, 'receive'), at(3)];
    strict_1.default.equal((0, document_stock_back_cost_js_1.lastOfItem)(own, -1n, one), 'a');
    strict_1.default.equal((0, document_stock_back_cost_js_1.lastOfItem)(own, 1n, one), 'a');
    strict_1.default.equal((0, document_stock_back_cost_js_1.lastOfItem)(own, 0n, one), undefined);
    strict_1.default.equal((0, document_stock_back_cost_js_1.lastOfItem)(own, -2n, one), undefined);
    strict_1.default.equal((0, document_stock_back_cost_js_1.lastOfItem)(own, -2n, [...one, at(4)]), 'a');
    // A take before the arrival, a transfer and an added cost round nothing.
    for (const beside of [
        at(1),
        at(4, 'transfer'),
        at(4, 'billPrice', 'stockCost'),
    ])
        strict_1.default.equal((0, document_stock_back_cost_js_1.lastOfItem)(own, 2n, [...one, beside]), undefined);
    // Of several billed lines the one that arrived first, then by its name.
    strict_1.default.equal((0, document_stock_back_cost_js_1.lastOfItem)([line('c', 3), line('b', 2)], 1n, one), 'b');
    strict_1.default.equal((0, document_stock_back_cost_js_1.lastOfItem)([line('c', 2), line('b', 2)], 1n, one), 'b');
    strict_1.default.equal((0, document_stock_back_cost_js_1.lastOfItem)([], 1n, one), undefined);
});
