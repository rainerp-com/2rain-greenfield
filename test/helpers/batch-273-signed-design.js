"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAPERS = void 0;
exports.signedDesign = signedDesign;
/**
 * BATCH-273: a job agreed in sections (PROOF-2's contract), each billed in
 * shares by its own button (SECTIONS-ONE-BILL-1), with two papers a customer
 * signs (PAPERS-LINKED-1). One leaves out the stages the owner named, the other
 * prints every stage; each has a move that waits for its signature. The names
 * are test data only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const linked_paper_design_js_1 = require("./linked-paper-design.js");
const proof2_make_contract_js_1 = require("./proof2-make-contract.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const id = (suffix) => 'northstar.app:' + suffix;
const from = (name) => {
    const step = proof2_make_contract_js_1.CONTRACT_STEPS.find((one) => one.name === name);
    strict_1.default.ok(step, `no step ${name}`);
    return step;
};
exports.PAPERS = {
    /** Leaves out what is New or Declined, so no stage is printed. */
    named: {
        label: 'Contract',
        slot: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.DEAL}_contract_signature`),
        move: 'Close',
        leaveOut: ['New', 'Declined'],
    },
    every: {
        label: 'Every section',
        slot: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.DEAL}_every_section_signature`),
        move: 'Settle',
        leaveOut: [],
    },
};
const paperOf = (authored, name) => {
    const { label, leaveOut } = exports.PAPERS[name];
    return (0, document_template_draft_js_1.draftDocumentTemplate)((0, linked_paper_design_js_1.paperTargets)(authored), {
        kind: 'addDocumentTemplateRevision',
        entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.DEAL),
        templateEdit: {
            label,
            documentKind: 'quote',
            identityField: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.DEAL}_name`),
            fields: [(0, proof_names_js_1.field)(`${proof2_make_contract_js_1.DEAL}_name`)],
            linked: {
                relation: (0, proof_names_js_1.relation)(`${proof2_make_contract_js_1.SECTION}_project`),
                label: 'Sections',
                columns: [(0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_name`), (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_price`)],
                order: { field: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_name`), direction: 'ascending' },
                sum: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_price`),
                leaveOutStages: leaveOut,
            },
            under: [(0, proof_names_js_1.field)(`${proof2_make_contract_js_1.DEAL}_agreed_price`)],
            format: { currency: 'CAD' },
        },
    });
};
/** The owner's changes as one, and the two papers in it. */
function signedDesign() {
    const papers = {};
    const steps = [
        from('Projects'),
        from('Sections with their price and their tasks'),
        {
            name: 'The contact who signs',
            draft: () => ({
                ...(0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_contract_js_1.DEAL), 'Signer', (0, proof_names_js_1.entity)('party'), false),
                recipientScope: 'tenantShared',
            }),
        },
        {
            name: 'A second end',
            draft: () => ({
                kind: 'extendLifecycle',
                entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.DEAL),
                states: [{ label: 'Settled', role: 'success' }],
                transitions: [{ label: 'Settle', from: 'Agreed', to: 'Settled' }],
            }),
        },
        from('What a project comes to'),
        from('Bills'),
        from('A section is billed up to a percent, less its deposit'),
        ...['named', 'every'].map((name) => ({
            name: `The paper ${name}`,
            draft: (authored) => (papers[name] = paperOf(authored, name)),
        })),
        {
            name: 'Two signatures, and the moves that wait for them',
            draft: () => (0, three_in_one_setup_js_1.set)(Object.entries(exports.PAPERS).flatMap(([name, { slot, move, label }]) => [
                {
                    kind: 'addDocumentField',
                    schemaVersion: 'northstar.document-field/v1',
                    type: 'signature',
                    entityId: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.DEAL),
                    fieldId: slot,
                    label: `${label} signature`,
                    source: {
                        kind: 'template',
                        templateId: papers[name].templateId,
                    },
                    consent: {
                        consentId: id(`consent.custom_${name}`),
                        revision: 1,
                        locale: 'en-CA',
                        title: `${label} consent`,
                        text: 'By typing my name and pressing Sign I agree to the attached document.',
                    },
                    order: 'sequential',
                    signers: [
                        {
                            position: 1,
                            roleId: id(`signer.custom_${name}`),
                            label: 'Customer',
                            party: {
                                kind: 'contact',
                                relationId: (0, proof_names_js_1.relation)(`${proof2_make_contract_js_1.DEAL}_signer`),
                            },
                            capacityLabel: 'Customer',
                        },
                    ],
                    completion: { kind: 'none' },
                },
                {
                    kind: 'guardMove',
                    entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.DEAL),
                    action: move,
                    requires: { kind: 'signed', field: slot },
                },
            ])),
        },
    ];
    // As a person's form drafts them: the service records its own choices itself.
    const patches = [];
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)(steps.map(({ name, draft }) => ({
        name,
        draft: (before) => {
            const drafted = draft(before);
            patches.push(drafted);
            return drafted;
        },
    })));
    return { authored, papers, patches };
}
