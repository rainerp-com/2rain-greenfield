"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-615 (estimate 400 s)
/**
 * PARTS-BY-SECTION-1, C2, on PostgreSQL: one record in two rules. What its page
 * shows is what somebody booked, whichever of the two is read last.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const parts_by_section_js_1 = require("../helpers/parts-by-section.js");
const parts_by_section_steps_js_1 = require("../helpers/parts-by-section-steps.js");
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const local = (operationId) => operationId.split(':operation.')[1];
/** Work orders and `type`, each with parts on lines of its own. */
async function twoHosts(company, type) {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    const stock = (0, index_js_1.deriveLineStockIds)((0, proof_names_js_1.entity)(`${type}_lines`));
    await w.enable(local(stock.issueOperationId), '5000');
    const bracket = await w.item('BRACKET');
    await (await w.buy([[bracket, '20', '7.25']])).receive();
    const line = (of, parent, needed, links) => w.create(`${of}_lines`, {
        line_number: '1',
        description: 'Part',
        needed,
        ...(`${of}_lines` === proof2_make_build_js_1.PART && { charge: '0' }),
    }, { parent, product: bracket, ...links });
    return {
        w,
        line,
        record: (name, links = {}) => w.create(type, { name }, { customer: w.customer, location: w.main, ...links }),
        take: async (id) => {
            await w.move(type, id, 'open');
            const made = await w.press(local(stock.takeOperationId), {
                recordId: id,
            });
            await w.posted(local(stock.issueOperationId), made.readBack.recordId);
        },
    };
}
(0, node_test_1.default)('its own line and a work order below it: 7.25 and 21.75 are 29.00, and nothing else', () => (0, proof2_make_open_js_1.withMakeWorld)('parts-by-section-own', parts_by_section_steps_js_1.OWN_AND_BELOW_STEPS, async (company) => {
    const { w, line, record, take } = await twoHosts(company, parts_by_section_steps_js_1.SITE);
    const { on } = (0, parts_by_section_js_1.sectionWorld)(w);
    const site = await record('Stairs');
    const frame = await w.create(parts_by_section_steps_js_1.ZONE, { name: 'Frame' }, { site });
    const gate = await w.create(parts_by_section_steps_js_1.ZONE, { name: 'Gate' }, { site });
    await line(parts_by_section_steps_js_1.SITE, site, '1', { for_zone: gate });
    await take(site);
    const job = await w.job('W-1', [], {}, { site }, false);
    await line(proof2_make_build_js_1.JOB, job.id, '3', { for_zone: frame });
    await w.move(proof2_make_build_js_1.JOB, job.id, 'open');
    await w.take(job.id);
    const page = await w.page(parts_by_section_steps_js_1.SITE, site);
    strict_1.default.match(page, /Zones Frame CAD 21\.75 Zones Gate CAD 7\.25 Together CAD 29\.00/u);
    strict_1.default.doesNotMatch(page, /Not from a line/u, 'nobody booked a third row');
    strict_1.default.deepEqual(await on(parts_by_section_steps_js_1.SITE, site), [
        'Zones Frame 21.75',
        'Zones Gate 7.25',
    ]);
}));
(0, node_test_1.default)('named by a work order and taking parts itself: each cost stands once in its margin', () => (0, proof2_make_open_js_1.withMakeWorld)('parts-by-section-named', parts_by_section_steps_js_1.NAMED_AND_NAMING_STEPS, async (company) => {
    const { w, line, record, take } = await twoHosts(company, parts_by_section_steps_js_1.ZONE);
    const { parts } = (0, parts_by_section_js_1.sectionWorld)(w);
    const site = await w.create(parts_by_section_steps_js_1.SITE, { name: 'Stairs' });
    const frame = await record('Frame', { site });
    const hinge = await w.create(parts_by_section_steps_js_1.PLACE, { name: 'Hinge' }, { zone: frame });
    await line(parts_by_section_steps_js_1.ZONE, frame, '2', { for_place: hinge });
    await take(frame);
    const job = await w.job('W-1', [], {}, { site }, false);
    await line(proof2_make_build_js_1.JOB, job.id, '3', { for_zone: frame });
    await w.move(proof2_make_build_js_1.JOB, job.id, 'open');
    await w.take(job.id);
    const page = await w.page(parts_by_section_steps_js_1.ZONE, frame);
    // Billed nothing; 14.50 in its own books, 21.75 on the work order.
    strict_1.default.match(page, /0\.00 14\.50 21\.75 36\.25 -36\.25/u);
    strict_1.default.match(page, /Places Hinge CAD 14\.50 Together CAD 14\.50/u);
    strict_1.default.doesNotMatch(page, /Not from a line/u);
    strict_1.default.deepEqual(await parts(parts_by_section_steps_js_1.ZONE, frame), ['21.75']);
    strict_1.default.deepEqual(await parts(parts_by_section_steps_js_1.PLACE, hinge), ['14.50']);
}));
