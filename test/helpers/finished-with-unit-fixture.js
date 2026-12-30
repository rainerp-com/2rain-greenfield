"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.finishedWithUnitRelease = finishedWithUnitRelease;
/**
 * DELIVER-UNIT-1 beside money: the work order of `step-posting-fixture.ts`,
 * with parts at their cost and an invoice in the books, also links to a Visit
 * whose booked unit is stock. Its Finish does six things in one press: hand
 * the unit over, make the slip, take it, bill, date the invoice, issue it.
 * Every piece, the unit's stock included, goes through the Customize members.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const booking_slot_stock_js_1 = require("../../packages/customization/src/booking-slot-stock.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
const builder_stock_books_js_1 = require("./builder-stock-books.js");
const docgen_fixture_js_1 = require("./docgen-fixture.js");
const linked_step_fixture_js_1 = require("./linked-step-fixture.js");
const step_posting_fixture_js_1 = require("./step-posting-fixture.js");
const NS = 'northstar.app';
const link = (local) => `${NS}:relation.${local}`;
function applied(base, patches) {
    const result = (0, index_js_1.applyCustomizationPatches)(base, patches);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    const authored = result.authored;
    authored.package = base.package;
    return authored;
}
function finishedWithUnitRelease() {
    const [posting, tax] = (0, docgen_fixture_js_1.docgenBillPosting)();
    const orders = (0, step_posting_fixture_js_1.postingBefore)([tax, posting], { costed: true });
    const chain = (0, booking_rule_fixture_js_1.bookingRuleChain)(orders);
    const booked = applied(orders, chain);
    const types = [
        ...chain,
        (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(booked), (0, index_js_1.bookingOwnerTargets)(booked), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: booking_rule_fixture_js_1.visitId,
                resourceEntityId: booking_rule_fixture_js_1.equipmentId,
                role: 'rental',
                roleLabel: 'Rental unit',
                fulfilment: 'tracked',
                maxBackdateDays: 1,
            },
        }, [chain.at(-2)]),
        ...[
            ['Stock item', 'item'],
            ['Available at', 'location'],
            ['Out at', 'location'],
        ].map(([label, target]) => ({
            kind: 'addLink',
            entity: booking_rule_fixture_js_1.equipmentId,
            label,
            target: `${NS}:entity.${target}`,
        })),
        { kind: 'addLink', entity: step_posting_fixture_js_1.ORDER, label: 'Visit', target: booking_rule_fixture_js_1.visitId },
    ];
    const authored = applied(orders, [
        ...types,
        ...(0, booking_slot_stock_js_1.draftSlotStock)((0, booking_slot_stock_js_1.slotStockTargets)(applied(orders, types)), {
            action: 'linkStock',
            slotId: `${NS}:slot.custom_visit_rental`,
            item: link('custom_equipment_stock_item'),
            location: link('custom_equipment_available_at'),
            outLocation: link('custom_equipment_out_at'),
        }),
        (0, step_posting_fixture_js_1.orderStep)('Finish', {
            operation: linked_step_fixture_js_1.handOverOp,
            link: link('custom_work_order_visit'),
        }),
        (0, step_posting_fixture_js_1.orderStep)('Finish', { operation: step_posting_fixture_js_1.MAKE_SLIP }),
        (0, step_posting_fixture_js_1.orderStep)('Finish', { operation: step_posting_fixture_js_1.TAKE_SLIP, madeBy: step_posting_fixture_js_1.MAKE_SLIP }),
        (0, step_posting_fixture_js_1.orderStep)('Finish', { operation: (0, step_posting_fixture_js_1.billOp)(orders) }),
        (0, step_posting_fixture_js_1.orderStep)('Finish', { operation: step_posting_fixture_js_1.ISSUE, madeBy: (0, step_posting_fixture_js_1.billOp)(orders) }),
        (0, step_posting_fixture_js_1.dateInvoice)(orders),
    ]);
    const supplied = (0, builder_stock_books_js_1.withReceiptBooks)(authored);
    supplied.package = orders.package;
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), supplied, (0, index_js_1.customPermissionBindings)(supplied));
}
