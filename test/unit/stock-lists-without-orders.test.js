"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * HOLDS-HOME-1: Stock by item and the Buying worklist where the application
 * has no built-in orders. What they would count is left out, never shown as 0;
 * the orders an owner builds then count beside nothing else.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const list_declarations_js_1 = require("../../packages/domain/src/app/list-declarations.js");
const NS = 'northstar.app';
const authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const listOf = (app, local) => app.surfaces.find((s) => s.surfaceId === `${NS}:surface.${local}`)
    .list;
const labels = (app, local) => listOf(app, local).columns.map((c) => c.label);
const total = (app, local, name) => {
    const found = listOf(app, local).figures.totals.find((t) => t.figureId.endsWith(`.${local}_${name}`));
    const names = (operands) => operands.map((o) => String(o.figure).split(`.${local}_`)[1]);
    return found && { plus: names(found.plus), minus: names(found.minus) };
};
/** Orders that count, drafted as the Builder's form drafts them. */
const withDocument = (app, label, stock) => {
    const parsed = (0, index_js_1.parseCustomizationPatch)((0, index_js_1.draftLinkedDocument)(app, `${NS}:entity.location`, label, 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Count',
        headerReference: { label: 'Contact', target: `${NS}:entity.party` },
        reference: { label: 'Product', target: `${NS}:entity.item` },
        stock,
    }));
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    const applied = (0, index_js_1.applyCustomizationPatches)(app, [(0, index_js_1.preparePatchForRecording)(parsed.patch)], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored;
};
(0, node_test_1.default)('HOLDS-HOME-1: a figure whose orders are not there is left out with its column', () => {
    strict_1.default.deepEqual(labels(authored, list_declarations_js_1.ITEM_STOCK_LIST), [
        'SKU',
        'Item',
        'Unit',
        'On hand',
        'Usable',
        'Reserved',
        'Available',
        'Projected',
        'Reorder point',
        'Status',
    ]);
    strict_1.default.deepEqual(labels(authored, list_declarations_js_1.ITEM_BUYING_LIST), [
        'SKU',
        'Item',
        'Unit',
        'Usable',
        'Available',
        'Projected',
        'Reorder point',
        'Reorder up to',
        'Suggested (reorder up to less projected)',
    ]);
    for (const local of [list_declarations_js_1.ITEM_STOCK_LIST, list_declarations_js_1.ITEM_BUYING_LIST]) {
        strict_1.default.deepEqual(total(authored, local, 'projected'), {
            plus: ['usable'],
            minus: [],
        });
        strict_1.default.equal(listOf(authored, local).figures.latest, undefined);
    }
});
(0, node_test_1.default)('HOLDS-HOME-1: the orders an owner builds count alone, whichever comes first', () => {
    const bought = withDocument(authored, 'Purchases', 'supply');
    const sold = withDocument(authored, 'Sales', 'demandAndTake');
    const both = [
        withDocument(bought, 'Sales', 'demandAndTake'),
        withDocument(sold, 'Purchases', 'supply'),
    ];
    for (const local of [list_declarations_js_1.ITEM_STOCK_LIST, list_declarations_js_1.ITEM_BUYING_LIST]) {
        strict_1.default.deepEqual(total(bought, local, 'projected'), {
            plus: ['usable', 'on_order'],
            minus: [],
        });
        strict_1.default.ok(!labels(bought, local).includes('Committed'));
        strict_1.default.deepEqual(total(sold, local, 'projected'), {
            plus: ['usable'],
            minus: ['committed'],
        });
        strict_1.default.ok(!labels(sold, local).includes('On order'));
        for (const app of both) {
            strict_1.default.deepEqual(total(app, local, 'projected'), {
                plus: ['usable', 'on_order'],
                minus: ['committed'],
            });
            strict_1.default.equal(total(app, local, 'on_order').plus.length, 1);
            strict_1.default.equal(total(app, local, 'committed').plus.length, 1);
            const shown = labels(app, local);
            strict_1.default.deepEqual(shown.slice(shown.indexOf('Available'), shown.indexOf('Projected') + 1), ['Available', 'On order', 'Committed', 'Projected']);
        }
    }
});
