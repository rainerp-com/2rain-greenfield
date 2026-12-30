"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-626 (estimate 200 s)
/**
 * PARTS-BY-SECTION-1 on PostgreSQL: one work order for two sections, and the
 * cost of each part under the section its line names. Set up by the changes of
 * Customize; every record and press goes through the operation its page sends.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const parts_by_section_js_1 = require("../helpers/parts-by-section.js");
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
(0, node_test_1.default)('the parts of one work order under the section each line names', (t) => (0, proof2_make_open_js_1.withMakeWorld)('parts-by-section', parts_by_section_js_1.SECTION_STEPS, async (company) => {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    const { section, project, on, line, parts, addCost, sectionOf } = (0, parts_by_section_js_1.sectionWorld)(w);
    const bracket = await w.item('BRACKET');
    const bought = await (await w.buy([[bracket, '10', '7.25']])).receive();
    const p = await project('Stairs');
    const frame = await section('Frame', p);
    const gate = await section('Gate', p);
    const job = await w.job('W-1', [], {}, { project: p }, false);
    let slip = '';
    await t.test('29.00 of parts: 21.75 for the frame and 7.25 for the gate, on every page', async () => {
        await line(job.id, 1, bracket, '3', frame);
        await line(job.id, 2, bracket, '1', gate);
        await w.move(proof2_make_build_js_1.JOB, job.id, 'open');
        slip = await w.take(job.id);
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.SECTION, frame), ['21.75']);
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.SECTION, gate), ['7.25']);
        const both = ['Sections Frame 21.75', 'Sections Gate 7.25'];
        strict_1.default.deepEqual(await on(proof2_make_build_js_1.JOB, job.id), both);
        strict_1.default.deepEqual(await on(parts_by_section_js_1.PROJECT, p), both);
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.JOB, job.id), ['29.00']);
        strict_1.default.match(await w.page(proof2_make_build_js_1.JOB, job.id), /Sections Frame CAD 21\.75 Sections Gate CAD 7\.25 Together CAD 29\.00/u);
        // The section's margin is its own, and says where the cost is posted.
        const page = await w.page(proof2_make_build_js_1.SECTION, frame);
        strict_1.default.match(page, /0\.00 0\.00 21\.75 21\.75 -21\.75/u);
        strict_1.default.match(page, /posted where they were taken/u);
    });
    await t.test('what comes back comes off its own section', async () => {
        await w.putBack(slip, ['1', '0']);
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.SECTION, frame), ['14.50']);
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.SECTION, gate), ['7.25']);
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.JOB, job.id), ['21.75']);
    });
    await t.test('a cost that comes later follows the lines, to the cent', async () => {
        const freight = await w.outside(null, '1');
        await addCost(freight, '1', bought);
        // 3 of 10 are out: 0.30, two for the frame and one for the gate.
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.SECTION, frame), ['14.70']);
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.SECTION, gate), ['7.35']);
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.JOB, job.id), ['22.05']);
    });
    await t.test('a section of another job is refused, and nothing is saved', async () => {
        const other = await section('Rail', await project('Fence'));
        const next = await w.job('W-2', [], {}, { project: p }, false);
        strict_1.default.match(await (0, proof2_make_world_js_1.refused)(line(next.id, 1, bracket, '1', other)), /LINE_COST_OTHER_RECORD .*Line 1 is for a record of Sections that does not belong to the same record of Projects\./u);
        strict_1.default.deepEqual(await w.world.list('northstar.app:query.custom_jobs_lines_list', {
            parentScope: {
                recordId: next.id,
                relationId: 'northstar.app:relation.custom_jobs_lines_parent',
            },
        }), []);
    });
    await t.test('the only section is filled in; with two, or none, the line stays empty', async () => {
        const alone = await project('Gutter');
        const only = await section('All of it', alone);
        const single = await w.job('W-3', [], {}, { project: alone }, false);
        strict_1.default.equal(await sectionOf(await line(single.id, 1, bracket, '1')), only);
        const two = await w.job('W-4', [], {}, { project: p }, false);
        const open = await line(two.id, 1, bracket, '1');
        strict_1.default.equal(await sectionOf(open), null);
        await w.move(proof2_make_build_js_1.JOB, two.id, 'open');
        await w.take(two.id);
        strict_1.default.deepEqual(await on(proof2_make_build_js_1.JOB, two.id), ['null 7.35']);
        const none = await w.job('W-5', [], {}, {}, false);
        strict_1.default.equal(await sectionOf(await line(none.id, 1, bracket, '1')), null);
    });
    await t.test('made into stock: the sections keep their cost, and the rows are the books', async () => {
        const stand = await w.item('STAND');
        const made = await w.job('W-6', [], { how_many: '1' }, { project: p, makes: stand }, false);
        await line(made.id, 1, bracket, '1', frame);
        await line(made.id, 2, bracket, '1', gate);
        await w.move(proof2_make_build_js_1.JOB, made.id, 'open');
        await w.take(made.id);
        await w.finish(made.id, stand, [['1']]);
        strict_1.default.deepEqual(await on(proof2_make_build_js_1.JOB, made.id), [
            'Sections Frame 7.35',
            'Sections Gate 7.35',
        ]);
        strict_1.default.match(await w.page(proof2_make_build_js_1.JOB, made.id), /Sections Frame CAD 7\.35 Sections Gate CAD 7\.35 Gone into finished goods CAD -14\.70 Together CAD 0\.00/u);
    });
    await t.test('a section with a work order of its own counts each part once', async () => {
        const roof = await section('Roof', p);
        const mine = await w.job('W-7', [], {}, { project: p, main_section: roof }, false);
        const first = await line(mine.id, 1, bracket, '2');
        strict_1.default.equal(await sectionOf(first), roof, 'its record names it');
        await line(mine.id, 2, bracket, '1', gate);
        await w.move(proof2_make_build_js_1.JOB, mine.id, 'open');
        await w.take(mine.id);
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.SECTION, roof), ['14.70']);
        const page = await w.page(proof2_make_build_js_1.SECTION, roof);
        // 14.70 are its own; the work order beside it adds the gate's 7.35.
        strict_1.default.match(page, /0\.00 0\.00 14\.70 14\.70 -14\.70/u);
        strict_1.default.match(page, /Jobs \(1\) CAD 0\.00 7\.35 -7\.35/u);
        strict_1.default.doesNotMatch(page, /22\.05/u);
    });
}));
