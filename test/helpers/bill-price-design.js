"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SECTION = exports.SHOP = exports.billPriceApplication = exports.billPriceDesign = exports.ADD_COST = exports.JOBS = exports.BILLS = void 0;
exports.withJobs = withJobs;
exports.makingDesign = makingDesign;
exports.placesDesign = placesDesign;
/**
 * BILL-PRICE-1: the finished purchase design (`supplier-credit-design`), whose
 * sales orders also count what they take on themselves, as a job does, and whose
 * supplier bill may say another price than its goods came in at.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const parts_by_section_choice_js_1 = require("./parts-by-section-choice.js");
const supplier_credit_design_js_1 = require("./supplier-credit-design.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.BILLS = 'northstar.app:entity.custom_supplier_bills';
exports.JOBS = 'northstar.app:entity.custom_sales_orders';
exports.ADD_COST = 'northstar.app:permission.custom_supplier_bills_stock_cost_add';
let jobs;
/** The design before the choice, its sales orders holding their own costs. */
function withJobs() {
    jobs ??= (() => {
        const { authored } = (0, supplier_credit_design_js_1.supplierCreditDesign)();
        return (0, part_for_record_designs_js_1.changed)(authored, (0, index_js_1.draftRecordAdditions)(authored, exports.JOBS, { recordCost: true }));
    })();
    return structuredClone(jobs);
}
/** `chosen`: another price follows the goods; else a bill's costs only. */
const billPriceDesign = (chosen = true) => (0, part_for_record_designs_js_1.changed)(withJobs(), {
    kind: 'declareStockCosts',
    entity: exports.BILLS,
    ...(chosen && { billPrice: true }),
});
exports.billPriceDesign = billPriceDesign;
const billPriceApplication = (authored = (0, exports.billPriceDesign)()) => ({
    compiled: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored)),
});
exports.billPriceApplication = billPriceApplication;
/** BILL-PRICE-1 beside MAKE-STOCK-1: such a job says what it makes and how many. */
function makingDesign(from = (0, exports.billPriceDesign)()) {
    const local = exports.JOBS.split('.').at(-1);
    const says = [
        {
            kind: 'addLink',
            entity: exports.JOBS,
            label: 'Makes',
            target: 'northstar.app:entity.item',
        },
        {
            kind: 'addField',
            entity: exports.JOBS,
            field: { label: 'How many', type: 'decimal', scale: 2 },
        },
    ].reduce((release, patch) => (0, part_for_record_designs_js_1.changed)(release, patch), from);
    return (0, part_for_record_designs_js_1.changed)(says, (0, index_js_1.draftRecordAdditions)(says, exports.JOBS, {
        finishedGoods: {
            label: 'Finished goods',
            undoLabel: 'Finish undone',
            makes: {
                item: `northstar.app:relation.${local}_makes`,
                quantity: `northstar.app:field.${local}_how_many`,
            },
        },
    }));
}
const LOCAL = exports.JOBS.split('.').at(-1);
exports.SHOP = 'custom_shop';
exports.SECTION = 'custom_sections';
/**
 * BILL-PRICE-1 beside SHOP-RESULT-2 and PARTS-BY-SECTION-1: such a job belongs to
 * a shop whose result the owner reads, and each of its lines says which section
 * of the job its goods are for.
 */
function placesDesign() {
    const own = (name) => `northstar.app:entity.${name}`;
    const linked = [
        {
            ...(0, three_in_one_setup_js_1.recordType)('Shop', [{ type: 'text', label: 'Name' }]),
            companyOwnership: 'tenantShared',
            companyAccessIndex: undefined,
        },
        (0, three_in_one_setup_js_1.recordType)('Sections', [{ type: 'text', label: 'Name' }]),
        (0, three_in_one_setup_js_1.link)(exports.JOBS, 'Shop', own(exports.SHOP), false),
        (0, three_in_one_setup_js_1.link)(`${exports.JOBS}_lines_stock_slip_lines`, 'Shop', own(exports.SHOP), false),
        (0, three_in_one_setup_js_1.link)(own(exports.SECTION), 'Job', exports.JOBS, false),
        (0, three_in_one_setup_js_1.link)(`${exports.JOBS}_lines`, 'For section', own(exports.SECTION), false),
    ].reduce((release, patch) => (0, part_for_record_designs_js_1.changed)(release, patch), makingDesign());
    const marked = (0, part_for_record_designs_js_1.changed)(linked, {
        kind: 'declareResultMark',
        entity: own(exports.SHOP),
        name: 'Shop',
        sources: [LOCAL, `${LOCAL}_lines_stock_slip_lines`].map((from) => `northstar.app:relation.${from}_shop`),
    });
    return (0, part_for_record_designs_js_1.changed)(marked, (0, parts_by_section_choice_js_1.declareCostPlanChoice)(marked, exports.JOBS));
}
