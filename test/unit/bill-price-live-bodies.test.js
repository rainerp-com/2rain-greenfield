"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-PRICE-1 states functions of the bill, of goods sent back, of later costs
 * and of finished goods again. The lines that no longer stand are exactly these;
 * every other clause of the last live body is still there.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const live_bodies_js_1 = require("../helpers/live-bodies.js");
const GONE = {
    bill_issue_exact_review: [
        "saved jsonb; claims jsonb:='[]'; grp record; share record; BEGIN",
        '-- all of what is still open on it, at exactly its share of the cost.',
        'IF grp.billed<>grp.open_quantity THEN',
        'IF grp.cents<>grp.open_minor THEN',
        "IF share.clearing_minor IS DISTINCT FROM (SELECT (s->>'cents')::bigint FROM jsonb_array_elements(saved) s",
        "WHERE s->>'id'=share.bill_line_id::text) THEN",
        "'receiptLineId',hit->>'receipt','unit',hit->>'billUnit')); END LOOP; END LOOP;",
        "-- difference from the receipt's unit cost, so nothing can be held.",
        "IF (hit->>'billPrice')::numeric<>(posted->0->>'unit_cost')::numeric THEN",
        "RETURN jsonb_build_object('refused','billClaim.priceVariance'); END IF; END LOOP;",
    ],
    open_item_credited_roles: [],
    open_item_post_claim_plan: [
        'taxes jsonb; unclaimed text; BEGIN',
        'clearing:=clearing || taxes;',
        "plan:=(plan-'postingDigest') || jsonb_build_object('legs',clearing || jsonb_build_array(control));",
    ],
    open_item_post_claimed: [
        '(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,inputs_digest)',
        "(c->>'quantity')::numeric,(c->>'clearingMinor')::bigint,(c->>'clearingMinor')::bigint,0,0",
        "FROM jsonb_array_elements(facts->'billClaims') c ORDER BY c->>'lineId'; END IF; END",
    ],
    bill_void_exact: [
        "IF undone=0 THEN RAISE EXCEPTION 'billClaim.postingRequired'; END IF; END",
    ],
    bill_claim_complete: [
        'GROUP BY 1) settled USING (account_id)',
        'AND (used.units IS DISTINCT FROM r.quantity OR used.cents IS DISTINCT FROM r.amount_minor)) THEN',
    ],
    bill_void_complete: ['GROUP BY 1) settled USING (account_id)'],
    bill_goods_returned: [
        'ON (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id,d.bill_claim_id)=',
        '(s.tenant_id,s.environment_id,s.company_id,s.movement_id,s.claim_id)',
    ],
    stock_receipt_position: [
        '), live AS (SELECT h.reason_code,s.claim_id,s.quantity,s.clearing_minor FROM platform.bill_clearing_settlements s',
        "), bill AS (SELECT min(claim_id::text)::uuid AS claim,sum(quantity) AS units,sum(clearing_minor) AS minor FROM live WHERE reason_code='openItem.issue'",
        'CASE WHEN bill.units IS NOT NULL THEN bill.units ELSE src.units END,CASE WHEN bill.units IS NOT NULL THEN bill.minor ELSE src.minor END,',
        'FROM src,bill,sent,due,plain',
    ],
    inventory_back_position: [
        "'unitMinorN',trim_scale(p.unit_minor_n)::text,'unitMinorD',trim_scale(p.unit_minor_d)::text))",
    ],
    delivery_undo_hold: [
        "AND m.effect = 'receive' AND m.reversal_of_movement_id IS NULL AND p.billed)",
    ],
    stock_cost_taken_keep: [
        "CONTINUE WHEN a.split NOT IN ('value','quantity','typed');",
        'WHERE n.addition_id=a.addition_id AND n.share_minor>0 LOOP',
        "FROM jsonb_array_elements(north_star_internal.stock_cost_trace(a.company_id,share.movement_id,share.item_id,share.share_minor)->'gone') g; END LOOP;",
    ],
    stock_finish_lines: [
        '(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id)',
    ],
    stock_finish_plan: [],
    stock_cost_movement_guard: [
        'AND north_star_internal.stock_cost_standing(NEW.company_id,a.addition_id)',
        "IF FOUND THEN RAISE EXCEPTION 'stockCost.beforeCost: % %',cost.accounting_date,coalesce((SELECT north_star_internal.stock_cost_names(",
    ],
    stock_cost_source_guard: [
        "AND north_star_internal.stock_cost_standing(NEW.company_id,a.addition_id)) THEN RAISE EXCEPTION 'stockCost.sourceInUse'; END IF;",
    ],
    stock_cost_facts: [
        "'minorScale',a.minor_scale,'minorDelta',s.stocked_minor::text) ORDER BY s.effective_at,s.recorded_at,s.addition_id,s.movement_id)",
    ],
    stock_books_reconcile_movements: [
        'GROUP BY 1,r.minor,r.quantity_delta HAVING -sum(f.minor) NOT BETWEEN 0 AND r.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta',
        'OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-r.minor)),',
    ],
    stock_books_reconcile_additions: [
        'WITH added AS (SELECT a.addition_id,a.currency_code AS code,a.amount_minor,a.entry_id,sum(s.stocked_minor)::bigint AS stocked,',
        'FROM platform.stock_cost_additions a LEFT JOIN platform.stock_cost_shares s USING (tenant_id,environment_id,company_id,addition_id)',
        'GROUP BY a.tenant_id,a.environment_id,a.company_id,a.addition_id,a.currency_code,a.amount_minor,a.entry_id),',
    ],
    staff_member_closed_part: [],
    staff_form_set_member: [],
};
(0, node_test_1.default)('the functions stated again lose no clause but the ones named here', () => {
    strict_1.default.deepEqual((0, live_bodies_js_1.linesGone)('_bill_price.sql'), GONE);
});
