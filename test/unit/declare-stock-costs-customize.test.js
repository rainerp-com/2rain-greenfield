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
/**
 * FREIGHT-COST-1: "Costs on these bills can be added to stock" in Customize.
 * The member writes, on a supplier bill the owner built, two permissions given
 * by name only, two person-confirmed ledger operations and their Tasks; it is
 * refused anywhere else; the compiler refuses the operations off such a bill
 * or under a permission every "all" role would hold; the Builder's box, its
 * saved form and the scripted AI drafter give the same member.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const stock_cost_review_js_1 = require("../../packages/postgres-provider/src/stock-cost-review.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const PARTY = 'northstar.app:entity.party';
const BILL = 'northstar.app:entity.custom_other_bill';
const terms = {
    target: PARTY,
    prefix: 'OB',
    paymentLabel: 'Money out',
    paymentPrefix: 'MO',
    applicationLabel: 'Pay a bill',
};
const settlement = (choice = {}) => customization.draftSupplierSettlement(base, 'Other bill', {
    ...terms,
    ...choice,
});
const parse = (input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed).slice(0, 400));
    return parsed.patch;
};
const apply = (chain) => customization.applyCustomizationPatches(base, chain.map(parse));
const authoredBy = (chain) => {
    const applied = apply(chain);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 300));
    return applied.authored;
};
const member = { kind: 'declareStockCosts', entity: BILL };
const rows = (a, key) => (a[key] ?? []);
(0, node_test_1.default)('declareStockCosts writes two by-name rights, two confirmed operations and their Tasks', () => {
    const authored = authoredBy([settlement(), member]);
    for (const act of ['add', 'undo']) {
        const own = `custom_other_bill_stock_cost_${act}`;
        const right = rows(authored, 'permissions').find((p) => p.permissionId === `northstar.app:permission.${own}`);
        strict_1.default.equal(right?.byNameOnly, true, `${act} is given by name only`);
        const op = rows(authored, 'operations').find((o) => o.operationId === `northstar.app:operation.${own}`);
        strict_1.default.equal(op?.confirmation, 'humanRequired');
        strict_1.default.deepEqual(op?.stockCost, {
            bindingVersion: 'stockCost/v1',
            act,
            entityId: BILL,
        });
        const page = rows(authored, 'surfaces').find((s) => s.surfaceId === 'northstar.app:surface.custom_other_bill_detail');
        const task = (page?.composition).actions.find((a) => a.actionId === `northstar.app:action.${own}`);
        const bound = (task?.steps)[0].bindings
            .map((b) => b.path)
            .filter((path) => path[0] === 'arguments')
            .map((path) => path[1]);
        strict_1.default.deepEqual(bound, index_js_1.STOCK_COST_ARGUMENTS[act]);
    }
    const compiled = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.equal((0, index_js_1.stockCostDeclarationProblem)(compiled), null);
});
(0, node_test_1.default)('the approver reads what the new act does to the books, once', () => {
    const say = (from, to) => customization.renderReleaseDiff({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(authoredBy(from)),
        to: (0, index_js_1.normalizeApplicationPackage)(authoredBy(to)),
        storage: [],
    }).text;
    const sentence = /“Add Other bill costs to stock” can move an amount an issued Other bill charged to an expense account into the cost of received goods\. .* goes to cost of sales\. .* never in a closed month\./u;
    strict_1.default.match(say([settlement()], [settlement(), member]), sentence);
    for (const chain of [[settlement()], [settlement(), member]])
        strict_1.default.doesNotMatch(say(chain, chain), sentence);
});
(0, node_test_1.default)('declareStockCosts is refused off a supplier bill the owner built, and twice', () => {
    const refusedWith = (chain) => {
        const result = apply(chain);
        strict_1.default.equal(result.status, 'refused');
        return result;
    };
    for (const entity of [
        'northstar.app:entity.vendor_bill',
        'northstar.app:entity.custom_money_out',
        'northstar.app:entity.custom_other_bill_lines',
    ])
        strict_1.default.equal(refusedWith([settlement(), { ...member, entity }]).code, 'CUSTOMIZE_STOCK_COSTS_INVALID', entity);
    strict_1.default.match(refusedWith([settlement(), member, member]).message, /Other bill already adds its costs to stock/u);
});
(0, node_test_1.default)('the compiler refuses the act on another record type, and a right every "all" role would hold', () => {
    const problem = (change) => {
        const pkg = structuredClone((0, index_js_1.normalizeApplicationPackage)(authoredBy([settlement(), member])));
        change(pkg);
        return (0, index_js_1.stockCostDeclarationProblem)(pkg)?.subject;
    };
    const op = (pkg, act) => rows(pkg, 'operations').find((o) => o.stockCost?.act === act);
    const add = 'northstar.app:operation.custom_other_bill_stock_cost_add';
    strict_1.default.equal(problem((pkg) => {
        op(pkg, 'add').stockCost.entityId =
            'northstar.app:entity.custom_money_out';
    }), add);
    strict_1.default.equal(problem((pkg) => {
        delete rows(pkg, 'permissions').find((p) => p.permissionId ===
            'northstar.app:permission.custom_other_bill_stock_cost_add').byNameOnly;
    }), add, 'a role with all permissions would hold the right');
    strict_1.default.equal(problem((pkg) => {
        op(pkg, 'undo').confirmation = 'none';
    }), 'northstar.app:operation.custom_other_bill_stock_cost_undo');
    strict_1.default.equal(problem((pkg) => {
        pkg.operations = rows(pkg, 'operations').filter((o) => o !== op(pkg, 'undo'));
    }), BILL, 'an act without its undo');
    strict_1.default.equal(new Set(Object.values(index_js_1.STOCK_COST_CAPABILITIES)).size, 2);
});
(0, node_test_1.default)('the Builder’s box, its saved form and the approval’s rebuild agree', () => {
    const plain = settlement();
    strict_1.default.deepEqual(settlement({ stockCosts: true }).patches.slice(0, -1), plain.patches, 'without the box nothing changes');
    const recorded = customization.preparePatchForRecording(parse(settlement({ stockCosts: true })));
    const model = (0, index_js_1.normalizeApplicationPackage)(authoredBy([settlement({ stockCosts: true })]));
    const saved = customization.pinCompiledPostings(recorded, model);
    strict_1.default.deepEqual(customization.savedSupplierSettlement(base, saved), {
        label: 'Other bill',
        ...terms,
        stockCosts: true,
    });
    strict_1.default.equal(settlement({ stockCosts: 'yes' }), null);
});
(0, node_test_1.default)('declareStockCosts: the builder form and the AI drafter propose the same member', async () => {
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(authoredBy([settlement()])));
    const offers = customization.changeKindOffers(index_js_2.stockCostsKind, targets);
    strict_1.default.deepEqual(offers, [{ entityId: BILL, label: 'Other bill' }]);
    const input = customization.changeKindFormInput(index_js_2.stockCostsKind, offers[0], {});
    strict_1.default.deepEqual(input, member);
    const [built] = customization.changeKindMembers(index_js_2.stockCostsKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareStockCosts'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await customization.draftPatchFromRequest({
        modelId: 'declare-stock-costs',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [{ id: `c${String(seen.length)}`, ...answer }]
                    : [],
            });
        },
    }, 'Let the freight on our other bills count in what the goods cost', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
(0, node_test_1.default)('the review shows every line to the cent and the cost of one unit before and after', () => {
    const plan = {
        digest: '',
        currency: 'CAD',
        scale: 2,
        amount: '1000',
        date: '2026-12-22',
        stocked: '833',
        line: 2,
        account: '5200',
        accountLabel: 'Freight',
        split: 'value',
        lines: [
            {
                movement: 'a',
                quantity: '3',
                unit: 'EA',
                cost: '1000',
                share: '667',
                stocked: '500',
            },
            {
                movement: 'b',
                quantity: '2.5',
                unit: 'KG',
                cost: '500',
                share: '333',
                stocked: '333',
            },
        ],
        gone: [{ record: 'job', amount: '167' }],
    };
    const answer = {
        act: 'add',
        words: { a: { item: 'Bolt', document: 'Arrivals GR-1' } },
    };
    strict_1.default.deepEqual((0, stock_cost_review_js_1.additionTable)(answer, plan).rows, [
        [
            'Bolt, Arrivals GR-1',
            '3 EA',
            '10.00',
            '6.67',
            '16.67',
            '3.333333',
            '5.556667',
            '5.00',
            '1.67',
        ],
        [
            'Product not shown to you, Arrival not shown to you',
            '2.5 KG',
            '5.00',
            '3.33',
            '8.33',
            '2.00',
            '3.332',
            '3.33',
            '0.00',
        ],
    ]);
    strict_1.default.match((0, stock_cost_review_js_1.additionSummary)(plan, { code: '5200', label: 'Freight', on: 'Job J-2' }), /CAD 10\.00 moves out of 5200 Freight for Job J-2 on 2026-12-22: CAD 8\.33 into stock and CAD 1\.67 into cost of sales/u);
    // A charge booked on a record this person may not read says so; one on none says nothing.
    for (const [charge, words] of [
        [{ on: null }, 'Freight for a record not shown to you on'],
        [{}, 'Freight on'],
    ])
        strict_1.default.ok((0, stock_cost_review_js_1.additionSummary)(plan, {
            code: '5200',
            label: 'Freight',
            ...charge,
        }).includes(words));
    strict_1.default.equal((0, stock_cost_review_js_1.unitCost)(1n, '3', 0), '0.333333');
    strict_1.default.equal((0, stock_cost_review_js_1.unitCost)(1200n, '4', 0), '300');
    strict_1.default.deepEqual((0, stock_cost_review_js_1.typedShares)(['a', 'b'], '1.5; 2'), ['a=1.5', 'b=2']);
    for (const typed of ['1.5', '1;2;3', '1,5; 2', '-1; 2', ''])
        strict_1.default.equal((0, stock_cost_review_js_1.typedShares)(['a', 'b'], typed), null, typed);
});
(0, node_test_1.default)('every refusal of the ledger is a sentence', () => {
    const sql = (0, node_fs_1.readFileSync)('db/migrations/0261_stock_cost_additions.sql', 'utf8');
    const codes = new Set([...sql.matchAll(/'(stockCost\.[A-Za-z]+)(: %( %)?)?'/gu)].map((m) => m[1]));
    codes.delete('stockCost.reviewChanged');
    // TAX-IN-COST-1 (0405) took this refusal out: no live function raises it.
    codes.delete('stockCost.taxed');
    strict_1.default.ok(codes.size > 20);
    for (const code of codes)
        strict_1.default.match((0, index_js_1.stockCostSentence)(`${code}: 1 2`) ?? '', /\.$/u, code);
    strict_1.default.equal((0, index_js_1.stockCostSentence)('ledger.unavailable'), null);
    strict_1.default.equal((0, index_js_1.stockCostSentence)('stockCost.beforeCost: 2026-06-05 Carrier bill SB-7'), 'The cost of Carrier bill SB-7 counts from 2026-06-05. Date this 2026-06-05 or later, or undo that cost, post this, and add it again.');
    strict_1.default.match((0, index_js_1.stockCostSentence)('stockCost.beforeCost: 2026-06-05 '), /^The cost added to these goods counts from 2026-06-05\./u);
});
/** The lines of the last live body that are gone, each read: the same rule stands there again, with the added cents. */
const GONE = {
    ledger_claimed_origins: [],
    stock_book_merge: [
        "OR (SELECT (coalesce(sum(k.minor_delta),0),coalesce(sum(m.quantity_delta) FILTER (WHERE m.disposition='complete'),0))=(0,0)",
    ],
    // Its last look at what stays, and the declarations: `carries` is new.
    stock_books_receive_whole: [
        'original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[]',
        'IF NOT shipping AND EXISTS (',
        'SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k',
        'GROUP BY m.item_id HAVING sum(m.quantity_delta)<0 OR sum(k.minor_delta)<0',
        'OR (sum(m.quantity_delta)=0 AND sum(k.minor_delta)<>0))',
        "THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF",
    ],
    stock_books_send_back: [
        'plan jsonb; legs jsonb; prov jsonb; total bigint; ids uuid[]; entry uuid; digest text; claim uuid; BEGIN',
        'IF NOT taking AND EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k',
        'GROUP BY m.item_id HAVING sum(m.quantity_delta)<0 OR sum(k.minor_delta)<0',
        'OR (sum(m.quantity_delta)=0 AND sum(k.minor_delta)<>0))',
        "THEN RAISE EXCEPTION 'stockAccounting.returnValue'; END IF",
    ],
    stock_ship_relief: [
        "sum(m.quantity_delta) FILTER (WHERE m.disposition<>'quantityOnly') OVER book_order AS running_q,",
        'sum(k.minor_delta) OVER book_order AS running_minor',
        'WINDOW book_order AS (PARTITION BY m.item_id ORDER BY m.effective_at,m.recorded_at,',
        `(CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE "C",`,
        `(CASE WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE "C",m.movement_id)`,
        'count(*)=count(DISTINCT movement_id) AND count(DISTINCT currency)=1',
    ],
};
(0, node_test_1.default)('a function stated again for the added cents keeps every clause of its last live body', () => {
    const files = (0, node_fs_1.globSync)('db/migrations/*.sql').sort();
    const mine = files.find((f) => f.endsWith('_stock_cost_additions.sql'));
    const bodies = (file) => [
        ...(0, node_fs_1.readFileSync)(file, 'utf8').matchAll(/CREATE (OR REPLACE )?(?:FUNCTION|VIEW)\s+north_star_internal\.(\w+)[\s\S]*?(?:AS (\$\w*\$)[\s\S]*?\3|\bAS\b[\s\S]*?;)/gu),
    ].map((m) => ({ again: !!m[1], name: m[2], body: m[0] }));
    const lines = (body) => body
        .split('\n')
        .slice(1)
        .map((line) => line.replace(/\s+/gu, ' ').replace(/;$/u, '').trim())
        .filter(Boolean);
    const earlier = files.slice(0, files.indexOf(mine)).flatMap(bodies);
    const gone = Object.fromEntries(bodies(mine)
        .filter(({ again }) => again)
        .map(({ name, body }) => {
        // 0248 only renamed this one; its body is 0164's.
        const born = name.replace(/_receive_whole$/u, '_receive');
        const live = earlier
            .filter((one) => one.name === born && !one.body.includes('receive_whole'))
            .at(-1);
        strict_1.default.ok(live, `${name} replaces nothing`);
        const now = new Set(lines(body));
        return [name, lines(live.body).filter((line) => !now.has(line))];
    }));
    strict_1.default.deepEqual(gone, GONE);
});
