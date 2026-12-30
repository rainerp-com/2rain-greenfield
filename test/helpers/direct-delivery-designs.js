"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CUSTOMER_BILL = exports.withoutDirect = exports.withSite = exports.DIRECT = exports.SITE = void 0;
exports.directChange = directChange;
exports.withDirect = withDirect;
exports.withBilledLines = withBilledLines;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
/**
 * DROP-SHIP-1: the business of PART-FOR-JOB-1 whose supplier can also deliver
 * straight to the customer. The names are test cases only: "Jobs" stands for a
 * wholesaler's order as well as for a repair whose part goes to the site.
 */
exports.SITE = (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_site`);
exports.DIRECT = (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_lines_supplier_delivers_it`);
/** A text on the record that says where the customer wants it. */
const withSite = (authored) => (0, part_for_record_designs_js_1.changed)(authored, {
    kind: 'addField',
    entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
    field: { label: 'Site', type: 'longText' },
});
exports.withSite = withSite;
/** Everything the box needs, and not the box. */
const withoutDirect = (holding = false, application = customization_fixture_js_1.firstPartyAuthored) => (0, exports.withSite)((0, part_for_record_designs_js_1.withGoodsBack)((0, part_for_record_designs_js_1.withOrderingFor)(holding, application)));
exports.withoutDirect = withoutDirect;
function directChange(base) {
    const change = (0, index_js_1.draftRecordAdditions)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), {
        direct: { address: exports.SITE },
    });
    strict_1.default.ok(change, 'delivery to the customer is not offered');
    return change;
}
function withDirect(holding = false, application = customization_fixture_js_1.firstPartyAuthored) {
    const base = (0, exports.withoutDirect)(holding, application);
    return (0, part_for_record_designs_js_1.changed)(base, directChange(base));
}
exports.CUSTOMER_BILL = 'custom_customer_bill';
/**
 * The same with a price for each unit, billed for what was taken: what an
 * owner ticks for a wholesaler's orders. No choice of DROP-SHIP-1 is in it.
 */
function withBilledLines() {
    const base = (0, part_for_record_designs_js_1.withoutOrderingFor)(false, customization_fixture_js_1.firstPartyAuthored, {
        columns: [
            { label: 'Price', format: 'money' },
            { label: 'Charge', format: 'money' },
        ],
        invoice: {
            label: 'Customer bill',
            amountLabel: 'Charge',
            priceLabel: 'Price',
            prefix: 'CB',
        },
    });
    return (0, exports.withSite)((0, part_for_record_designs_js_1.withGoodsBack)((0, part_for_record_designs_js_1.changed)(base, (0, part_for_record_designs_js_1.orderingChange)(base))));
}
