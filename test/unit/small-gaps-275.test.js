"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SMALL-GAPS-275 in Customize: what a second number at an action, two links
 * that agree, a linked record that is still active and the stages that are
 * ready to bill refuse, in which words, and what the approver and the assistant
 * read. What the list "Ready to bill" holds is on PostgreSQL (`ready-lines`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const linked_record_facts_js_1 = require("../../packages/canonical-model/src/linked-record-facts.js");
const surface_presentation_js_1 = require("../../packages/canonical-model/src/surface-presentation.js");
const record_fact_draft_js_1 = require("../../packages/customization/src/record-fact-draft.js");
const ready_to_bill_draft_js_1 = require("../../packages/customization/src/ready-to-bill-draft.js");
const links_agree_fixture_js_1 = require("../helpers/links-agree-fixture.js");
const move_number_fixture_js_1 = require("../helpers/move-number-fixture.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const ready_lines_fixture_js_1 = require("../helpers/ready-lines-fixture.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const ways = (steps) => {
    let made;
    const now = () => (made ??= (0, three_in_one_setup_js_1.composeSteps)(steps));
    /** What Customize says to one more change, or 'applied'. */
    const one = (patch) => {
        const parsed = (0, index_js_1.parseCustomizationPatch)(patch);
        if (parsed.status !== 'parsed')
            return JSON.stringify(parsed);
        const { base, changes } = now();
        const done = (0, index_js_1.applyCustomizationPatches)(base, [...changes.map((change) => change.patch), parsed.patch], undefined, true);
        return done.status === 'applied'
            ? 'applied'
            : done.message;
    };
    /** What the approver reads of the last steps. */
    const reads = (more) => (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_2.normalizeApplicationPackage)(now().authored),
        to: (0, index_js_2.normalizeApplicationPackage)((0, three_in_one_setup_js_1.composeSteps)([...steps, ...more]).authored),
        storage: [],
    }).text;
    return { now, one, reads };
};
(0, node_test_1.default)('a number at an action: what is refused, and in which words', () => {
    const w = ways([move_number_fixture_js_1.TYPES, move_number_fixture_js_1.QUOTE_NUMBER, move_number_fixture_js_1.CONTRACT_NUMBER]);
    const agree = (0, move_number_fixture_js_1.moveId)(w.now().authored, move_number_fixture_js_1.HIRE, 'Agree');
    const number = (more) => ({
        kind: 'declareNumbering',
        entity: (0, proof_names_js_1.entity)(move_number_fixture_js_1.HIRE),
        ...more,
    });
    const at = (more) => {
        const only = ways([move_number_fixture_js_1.TYPES, move_number_fixture_js_1.QUOTE_NUMBER]);
        return only.one(number({
            label: 'Contract number',
            prefix: 'C',
            start: '1',
            onMoves: [agree],
            ...more,
        }));
    };
    strict_1.default.equal(at({}), 'applied');
    // The assistant's list names the action by its operation: the same change.
    const onMovesOf = (onMoves) => JSON.stringify((0, three_in_one_setup_js_1.composeSteps)([
        move_number_fixture_js_1.TYPES,
        {
            name: 'by operation',
            draft: () => number({ label: 'Number', prefix: 'C', start: '1', onMoves }),
        },
    ]).authored.fields.flatMap((one) => one.numbering?.onMoves ?? []));
    strict_1.default.equal(onMovesOf([`${proof_names_js_1.N}operation.${move_number_fixture_js_1.HIRE}_action_agree`]), onMovesOf([agree]));
    strict_1.default.match(at({ prefix: 'Q' }), /starts with Q already.*other letters/u);
    strict_1.default.match(at({ earlier: 'inOrder' }), /given only by that action/u);
    strict_1.default.match(at({ name: 'yes' }), /cannot be called by it/u);
    strict_1.default.match(at({ onMoves: [(0, move_number_fixture_js_1.moveId)(w.now().authored, 'custom_jobs', 'Approve')] }), /Choose an action of Hires that only a person makes/u);
    strict_1.default.match(at({ label: undefined, numberField: (0, proof_names_js_1.field)(`${move_number_fixture_js_1.HIRE}_name`) }), /must be filled in on every Hires record/u);
    // Two numbers: which one stops is asked, and one can stop alone.
    strict_1.default.match(w.one(number({ remove: 'yes' })), /two numbers: “Quote number” and “Contract number”\. Choose which one stops/u);
    strict_1.default.equal(w.one(number({ remove: 'yes', numberField: (0, proof_names_js_1.field)(`${move_number_fixture_js_1.HIRE}_contract_number`) })), 'applied');
    const text = ways([move_number_fixture_js_1.TYPES, move_number_fixture_js_1.QUOTE_NUMBER]).reads([move_number_fixture_js_1.CONTRACT_NUMBER]);
    strict_1.default.match(text, /Contract number/u);
    strict_1.default.match(text, /Agree/u);
    strict_1.default.match(ways([move_number_fixture_js_1.TYPES]).reads([move_number_fixture_js_1.APPROVAL_NUMBER]), /Approve.*Approve by phone/u);
});
(0, node_test_1.default)('two links and a link that is still there: refused, read and drafted', () => {
    const w = ways([links_agree_fixture_js_1.WORKSHOP, links_agree_fixture_js_1.HIRE]);
    const { authored } = w.now();
    const says = (requires, more = {}) => w.one({ ...(0, links_agree_fixture_js_1.guard)(links_agree_fixture_js_1.JOB, 'Agree', requires), ...more });
    const agree = {
        kind: 'linksAgree',
        ...(0, links_agree_fixture_js_1.pair)(links_agree_fixture_js_1.JOB, links_agree_fixture_js_1.MACHINE, 'machine'),
    };
    strict_1.default.equal(says(agree), 'applied');
    strict_1.default.match(says({ ...agree, own: (0, proof_names_js_1.relation)(`${links_agree_fixture_js_1.JOB}_estimate`) }), /do not lead to records of one type/u);
    strict_1.default.match(says({ ...agree, saves: true }, { otherwise: 'warn' }), /A save is refused or it is not/u);
    const there = {
        kind: 'linkedActive',
        link: (0, proof_names_js_1.relation)(`${links_agree_fixture_js_1.JOB}_customer`),
    };
    strict_1.default.equal(says(there), 'applied');
    strict_1.default.match(says({ ...there, link: 'x:relation.none' }), /has no link/u);
    strict_1.default.match(says({
        ...there,
        line: {
            lines: (0, proof_names_js_1.relation)('party_role_party'),
            answers: [{ field: (0, proof_names_js_1.field)('party_role_kind'), answer: 'Neighbour' }],
        },
    }), /has no answer "Neighbour"\. Its answers are: .*Customer/u);
    const text = w.reads([links_agree_fixture_js_1.THEIRS, links_agree_fixture_js_1.CONTRACT_THEIRS, ...links_agree_fixture_js_1.STILL_THERE]);
    strict_1.default.match(text, /Machine/u);
    strict_1.default.match(text, /every save|at each save|whenever/iu);
    strict_1.default.match(text, /archived/u);
    // The assistant chooses from what is listed, and drafts what the form does.
    const offers = (0, record_fact_draft_js_1.recordFactOffers)(authored, (0, proof_names_js_1.entity)(links_agree_fixture_js_1.JOB));
    const compare = offers.agreeing.find((one) => one.through.relationId === agree.link && one.own.relationId === agree.own);
    const chosen = { linksAgree: { compare: (0, linked_record_facts_js_1.agreeKey)(compare), saves: true } };
    strict_1.default.ok(record_fact_draft_js_1.DRAFTER_RECORD_FACTS.linksAgree.safeParse(chosen.linksAgree).success);
    strict_1.default.deepEqual((0, record_fact_draft_js_1.draftedRecordFact)(chosen, offers), {
        ...agree,
        saves: true,
    });
    strict_1.default.deepEqual((0, record_fact_draft_js_1.draftedRecordFact)({ linkedActive: { link: there.link } }, offers), there);
    for (const wrong of [
        { linksAgree: { compare: 'none' } },
        { linkedActive: { link: 'none' } },
        { ...chosen, linkedActive: { link: there.link } },
        { ...chosen, textGiven: 'any' },
    ])
        strict_1.default.throws(() => (0, record_fact_draft_js_1.draftedRecordFact)(wrong, offers), /Choose one listed/u);
});
(0, node_test_1.default)('ready to bill: the stages an owner names, and nothing guessed', () => {
    const w = ways(ready_lines_fixture_js_1.TRADES);
    const buttons = (0, ready_to_bill_draft_js_1.readyButtons)(w.now().authored);
    strict_1.default.deepEqual(buttons.map(({ source, now }) => [source, now]), [ready_lines_fixture_js_1.ORDER, ready_lines_fixture_js_1.SECTION].map((type) => [(0, proof_names_js_1.entity)(type), []]));
    const [button] = buttons;
    strict_1.default.ok(button.stages.some(({ label }) => label === 'Done'));
    strict_1.default.throws(() => (0, ready_to_bill_draft_js_1.draftReadyStages)(buttons, { button: 'none', states: [] }), /Choose a listed button/u);
    const elsewhere = {
        ...(0, ready_to_bill_draft_js_1.draftReadyStages)(buttons, {
            button: button.button,
            states: [button.stages[0].id],
        }),
    };
    elsewhere.target.states = [`${proof_names_js_1.N}state.${ready_lines_fixture_js_1.SECTION}_done`];
    strict_1.default.match(w.one(elsewhere), /Choose stages|listed|not one of/iu);
    const done = (0, ready_lines_fixture_js_1.readyWhen)(ready_lines_fixture_js_1.ORDER, 'Done', 'Closed');
    const text = w.reads([done]);
    strict_1.default.match(text, /The list “Ready to bill”, which you make with one press .* holds every Orders record that is “Done” or “Closed” and of which “Bill the work” has not billed everything/u);
    const none = ways([...ready_lines_fixture_js_1.TRADES, done]).reads([(0, ready_lines_fixture_js_1.readyWhen)(ready_lines_fixture_js_1.ORDER)]);
    strict_1.default.match(none, /The list “Ready to bill” no longer holds Orders records/u);
});
(0, node_test_1.default)('a colour rule reads a total the list shows', () => {
    const steps = [...ready_lines_fixture_js_1.TRADES, ...ready_lines_fixture_js_1.HOURS];
    const list = `${proof_names_js_1.N}surface.${ready_lines_fixture_js_1.ORDER}_list`;
    const read = (authored) => {
        const def = (0, index_js_2.normalizeApplicationPackage)(authored);
        return (0, surface_presentation_js_1.presentationOperands)(def, def.surfaces.find(({ surfaceId }) => surfaceId === list)).map(({ fieldId }) => fieldId);
    };
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)(steps);
    strict_1.default.ok(read(authored).includes(ready_lines_fixture_js_1.AHEAD_FIELD));
    // A total that is no column of the list is not offered.
    strict_1.default.ok(!read(authored).includes((0, proof_names_js_1.field)(`${ready_lines_fixture_js_1.ORDER}_hours_used`)));
    const { surfaces } = (0, three_in_one_setup_js_1.composeSteps)([...steps, (0, ready_lines_fixture_js_1.aheadBy)('20')]).authored;
    strict_1.default.match(JSON.stringify(surfaces.find((one) => one.surfaceId === list)), /Hours run ahead of the work/u);
});
