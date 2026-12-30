"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * COUNT-BOOKS-1: the migration of stock differences states whole functions
 * again. Each is compared, line by line, with the last body that was live
 * before it: the lines that are gone are exactly the ones named here, and each
 * stands again with the difference beside it. A clause lost in between, such as
 * what goods sent back to a supplier added, is found here.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const FILES = (0, node_fs_1.globSync)('db/migrations/*.sql').sort();
const MINE = FILES.findIndex((f) => f.endsWith('_stock_differences.sql'));
/** A function's name, whether the file replaces it, and its lines. */
function bodies(text) {
    return [
        ...text.matchAll(/CREATE (OR REPLACE )?FUNCTION\s+\w+\.(\w+)\s*\([\s\S]*?AS (\$\w*\$)([\s\S]*?)\3/gu),
    ].map((m) => ({
        replaces: !!m[1],
        name: m[2],
        lines: m[4]
            .split('\n')
            .map((line) => line.replace(/\s+/gu, ' ').trim())
            .filter(Boolean),
    }));
}
/** The last live body of every function before the migration, by the name it
 * has then: a function that was given a new name keeps its body. */
function liveBefore(end) {
    const live = new Map();
    for (const file of FILES.slice(0, end)) {
        const text = (0, node_fs_1.readFileSync)(file, 'utf8');
        const steps = [
            ...text.matchAll(/ALTER FUNCTION \w+\.(\w+)\([^)]*\) RENAME TO (\w+)/gu),
        ].map((m) => ({ at: m.index, was: m[1], now: m[2] }));
        let from = 0;
        for (const { at, was, now } of [
            ...steps,
            { at: text.length, was: '', now: '' },
        ]) {
            for (const { name, lines } of bodies(text.slice(from, at)))
                live.set(name, lines);
            if (now)
                live.set(now, live.get(was));
            from = at;
        }
    }
    return live;
}
const CHANGED = {
    stock_movement_complete: [
        [
            "OR (m.effect IN ('receipt','shipment') AND m.disposition='complete' AND o.disposition IN ('posted','held','zeroValue')",
            "OR (m.effect IN ('receipt','shipment','count','correction','adjustment') AND m.disposition='complete' AND o.disposition IN ('posted','held','zeroValue')",
        ],
    ],
    inventory_book_history_movements: [
        [
            "AND m.effect IN ('receipt','shipment') AND EXISTS (",
            "AND m.effect IN ('receipt','shipment','count','correction','adjustment') AND EXISTS (",
        ],
    ],
    inventory_value_costs_movements: [
        [
            "CASE WHEN m.effect IN ('mergeOut','mergeIn') THEN every_action",
            "CASE WHEN m.effect IN ('mergeOut','mergeIn','count','correction','adjustment') THEN every_action",
        ],
        [
            "AND m.effect IN ('receipt','shipment') AND EXISTS (",
            "AND m.effect IN ('receipt','shipment','count','correction','adjustment') AND EXISTS (",
        ],
    ],
    stock_ship_relief: [
        [
            "count(DISTINCT base_unit_id)=1 AND bool_and(effect=CASE WHEN document THEN 'issue' ELSE 'shipment' END AND disposition='complete'",
            "count(DISTINCT base_unit_id)=1 AND bool_and((effect=CASE WHEN document THEN 'issue' ELSE 'shipment' END OR (NOT document AND effect IN ('count','correction','adjustment'))) AND disposition='complete'",
        ],
        [
            "ELSE m.effect IN ('receipt','shipment','issue','return','receive','mergeOut','mergeIn') AND m.disposition='complete'",
            "ELSE m.effect IN ('receipt','shipment','issue','return','receive','mergeOut','mergeIn','count','correction','adjustment') AND m.disposition='complete'",
        ],
        [
            "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\" AS k3,",
            "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('count','correction') THEN 'stockCount' WHEN m.effect='adjustment' THEN 'inventoryTransaction' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\" AS k3,",
        ],
    ],
    stock_require_append: [
        [
            "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
            "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('count','correction') THEN 'stockCount' WHEN m.effect='adjustment' THEN 'inventoryTransaction' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
        ],
        [
            "(CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE x.effect END) COLLATE \"C\",",
            "(CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('count','correction') THEN 'stockCount' WHEN x.effect='adjustment' THEN 'inventoryTransaction' WHEN x.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE x.effect END) COLLATE \"C\",",
        ],
        [
            "AND (x.effect IN ('shipment','issue','mergeOut') OR x.reversal_of_movement_id IS NOT NULL)",
            "AND (x.effect IN ('shipment','issue','mergeOut','count','correction','adjustment') OR x.reversal_of_movement_id IS NOT NULL)",
        ],
    ],
    stock_require_receipt_returnable: [
        [
            'WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,src)',
            'WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,src) AND x.quantity_delta>0',
        ],
        [
            "OR (m.effect IN ('shipment','issue','mergeOut') AND m.reversal_of_movement_id IS NULL",
            "OR ((m.effect IN ('shipment','issue','mergeOut') OR (m.effect IN ('count','correction','adjustment') AND m.quantity_delta<0)) AND m.reversal_of_movement_id IS NULL",
        ],
        [
            "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
            "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('count','correction') THEN 'stockCount' WHEN m.effect='adjustment' THEN 'inventoryTransaction' WHEN m.effect IN ('issue','return','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
        ],
        [
            "(CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return','mergeOut','mergeIn') THEN 'documentStock' ELSE x.effect END) COLLATE \"C\",",
            "(CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('count','correction') THEN 'stockCount' WHEN x.effect='adjustment' THEN 'inventoryTransaction' WHEN x.effect IN ('issue','return','mergeOut','mergeIn') THEN 'documentStock' ELSE x.effect END) COLLATE \"C\",",
        ],
    ],
    stock_cost_movements: [
        [
            "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
            "(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('count','correction') THEN 'stockCount' WHEN m.effect='adjustment' THEN 'inventoryTransaction' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE \"C\",",
        ],
        [
            'm.movement_id,m.item_id,m.quantity_delta,m.reversal_of_movement_id,m.effect,',
            'm.movement_id,m.item_id,coalesce(d.quantity,m.quantity_delta),coalesce(o.one,m.reversal_of_movement_id),m.effect,',
        ],
        [
            "AND m.effect NOT IN ('transferIn','transferOut')",
            "AND m.effect NOT IN ('transferIn','transferOut') AND (d.movement_id IS NULL OR (d.one=m.movement_id AND d.quantity<>0))",
        ],
    ],
    stock_cost_undo_plan: [
        [
            "AND m.effect NOT IN ('transferIn','transferOut') AND m.reversal_of_movement_id IS NULL AND m.quantity_delta<0",
            "AND m.effect NOT IN ('transferIn','transferOut') AND m.reversal_of_movement_id IS NULL AND north_star_internal.stock_left_with(m)<0",
        ],
    ],
    stock_finish_undo_plan: [
        [
            "AND m.effect NOT IN ('transferIn','transferOut') AND m.reversal_of_movement_id IS NULL AND m.quantity_delta<0",
            "AND m.effect NOT IN ('transferIn','transferOut') AND m.reversal_of_movement_id IS NULL AND north_star_internal.stock_left_with(m)<0",
        ],
    ],
    stock_books_reconcile_movements: [
        [
            "FROM facts f WHERE f.effect IN ('shipment','mergeOut','mergeIn') OR EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)",
            "FROM facts f WHERE f.effect IN ('shipment','mergeOut','mergeIn','count','correction','adjustment') OR EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)",
        ],
    ],
    stock_check_fresh: [],
    stock_legacy_receipt: [
        [
            'AND (SELECT array_agg(m.movement_id ORDER BY m.movement_id) FROM platform.inventory_movement_facts m WHERE',
            'AND ((SELECT array_agg(m.movement_id ORDER BY m.movement_id) FROM platform.inventory_movement_facts m WHERE',
        ],
        [
            "=(SELECT array_agg((v->>'movementId')::uuid ORDER BY (v->>'movementId')::uuid) FROM jsonb_array_elements(s.mutation_result->'movements') v))",
            "=(SELECT array_agg((v->>'movementId')::uuid ORDER BY (v->>'movementId')::uuid) FROM jsonb_array_elements(s.mutation_result->'movements') v)",
        ],
    ],
    booking_resource_blocked: [
        [
            'SELECT north_star_internal.booking_eval_block(t,e,id,company,north_star_internal.booking_block_operand(t,e,r,entity))',
            'OR north_star_internal.booking_eval_block(t,e,id,company,north_star_internal.booking_block_operand(t,e,r,entity))',
        ],
    ],
    booking_blocked_members: [
        [
            'operands AS MATERIALIZED (SELECT entity_id,north_star_internal.booking_block_operand(t,e,r,entity_id) AS operand',
            'operands AS MATERIALIZED (SELECT entity_id,north_star_internal.booking_block_operand(t,e,r,entity_id) AS operand,',
        ],
        [
            'FROM (SELECT DISTINCT entity_id FROM members) types)',
            'FROM (SELECT entity_id,array_agg(record_id) AS ids FROM members GROUP BY 1) types)',
        ],
        [
            'WHERE operand IS NOT NULL AND north_star_internal.booking_eval_block(t,e,m.record_id,m.company_id,operand) IS DISTINCT FROM false)',
            'OR operand IS NOT NULL AND north_star_internal.booking_eval_block(t,e,m.record_id,m.company_id,operand) IS DISTINCT FROM false)',
        ],
    ],
};
(0, node_test_1.default)('what the stock differences state again keeps every clause of the last live body', () => {
    const live = liveBefore(MINE);
    const seen = Object.fromEntries(bodies((0, node_fs_1.readFileSync)(FILES[MINE], 'utf8'))
        .filter((one) => one.replaces)
        .map(({ name, lines }) => [
        name,
        live
            .get(name)
            .filter((line) => !lines.includes(line))
            .map((line) => [
            line,
            CHANGED[name]?.find(([was, stands]) => was === line && lines.includes(stands))?.[1] ?? null,
        ]),
    ]));
    strict_1.default.deepEqual(seen, CHANGED);
});
/** What 0309 changes of them: each line stands again beside opening stock. */
const OPENED = {
    stock_check_fresh: [],
    stock_books_reconcile_movements: [
        'AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL THEN o.entry END',
        "AND (x.role_id,x.side,x.amount)=('northstar.ledger:role.stock_differences',CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END,abs(f.minor)))))",
    ],
};
(0, node_test_1.default)('what opening stock states again of the check of stock against the books loses no clause', () => {
    const at = FILES.findIndex((f) => f.endsWith('_opening_stock.sql'));
    const live = liveBefore(at);
    const stated = new Map(bodies((0, node_fs_1.readFileSync)(FILES[at], 'utf8')).map((one) => [
        one.name,
        one.lines,
    ]));
    strict_1.default.deepEqual(Object.fromEntries(Object.keys(OPENED).map((name) => [
        name,
        live.get(name).filter((line) => !stated.get(name).includes(line)),
    ])), OPENED);
});
/** Lines a later migration states otherwise, each with what stands for it. */
const LATER = {
    // A bill at another price moves the value of goods that came in (0348).
    'bill_price.sql': [
        'GROUP BY 1,r.minor,r.quantity_delta HAVING -sum(f.minor) NOT BETWEEN 0 AND r.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta',
        'OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-r.minor)),',
    ],
    // Goods moved between own companies stand against the account of the pair (0384).
    'company_moves.sql': [
        'AND (x.role_id,x.side,x.amount)=(CASE WHEN north_star_internal.stock_opening_booked(c,f.transaction_id)',
        "THEN 'northstar.ledger:role.opening_balance' ELSE 'northstar.ledger:role.stock_differences' END,CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END,abs(f.minor)))))",
    ],
    // The last goods of an item take along what is rounding, to the cent (0405).
    'tax_in_cost.sql': [
        '-- once every unit is gone.',
        'GROUP BY 1,worth.minor,r.quantity_delta HAVING -sum(f.minor) NOT BETWEEN 0 AND worth.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta',
        'OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-worth.minor)),',
    ],
    // A piece that became own equipment, or came back, has an entry of its own that names it: both lines stand again beside that (MADE-COST-1).
    'made_cost.sql': [
        "WHERE f.effect IN ('count','correction','adjustment') AND (f.minor IS NULL OR (f.minor<>0 AND NOT EXISTS (",
        'WHERE (z.damaged OR (z.entry IS NOT NULL AND z.pairs*2<>(SELECT count(*) FROM platform.ledger_lines l',
    ],
};
(0, node_test_1.default)('every later statement of the check of stock against the books keeps each clause of the one before', () => {
    const name = 'stock_books_reconcile_movements';
    const opening = FILES.findIndex((f) => f.endsWith('_opening_stock.sql'));
    const gone = {};
    for (const [at, file] of FILES.entries()) {
        if (at <= opening)
            continue;
        const stated = bodies((0, node_fs_1.readFileSync)(file, 'utf8')).findLast((one) => one.name === name);
        if (!stated)
            continue;
        gone[file.slice(file.lastIndexOf('/') + 6)] = liveBefore(at)
            .get(name)
            .filter((line) => !stated.lines.includes(line));
    }
    strict_1.default.deepEqual(gone, LATER);
});
