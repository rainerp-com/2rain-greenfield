"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ROLE-SEND-1: which parts that send may stand beside a role of its own
 * records, what the tick needs, and what an email by the tick names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const document_email_js_1 = require("../../packages/canonical-model/src/document-email.js");
const role_reads_js_1 = require("../../packages/canonical-model/src/role-reads.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const document_email_changes_js_1 = require("../helpers/document-email-changes.js");
const N = 'northstar.app:';
const VISIT = `${N}entity.custom_visit`;
const relation = (local) => `${N}relation.custom_visit_${local}`;
const change = (from, ...patches) => {
    let at = from;
    for (const patch of patches) {
        const parsed = (0, index_js_2.parseCustomizationPatch)(patch);
        strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
        const applied = (0, index_js_2.applyCustomizationPatches)(at, [parsed.patch], undefined, true);
        if (applied.status !== 'applied')
            throw new Error(JSON.stringify(applied));
        at = applied.authored;
    }
    return at;
};
const typed = change(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), {
    kind: 'addRecordType',
    label: 'Visit',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
}, ...['Customer', 'Technician'].map((label) => ({
    kind: 'addLink',
    entity: VISIT,
    label,
    target: `${N}entity.party`,
    required: false,
})), {
    kind: 'declareLifecycle',
    entity: VISIT,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done' }],
    transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
}, (0, document_email_changes_js_1.pdfLayout)('custom_visit', 'custom_visit_pdf', 'Visit sheet', 'quote', [{ fieldId: `${N}field.custom_visit_name`, label: 'Visit' }], 'custom_visit_name'), {
    kind: 'saveStaffRole',
    role: {
        roleKey: 'technician',
        label: 'Technician',
        applicationPermissions: [`${N}permission.custom_visit_read`],
    },
});
const own = {
    kind: 'declareRoleReads',
    roleKey: 'technician',
    entity: VISIT,
    hiddenFields: [],
    ownBy: relation('technician'),
};
const email = {
    kind: 'declareDocumentEmail',
    entity: VISIT,
    template: `${N}template.custom_visit_pdf`,
    customer: relation('customer'),
    finalAction: `${N}operation.custom_visit_action_finish`,
    stages: [`${N}state.custom_visit_done`],
    subject: 'Visit {number}',
    words: 'Hello {customer}.',
};
const reader = (authored) => (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(authored))[0] ?? 0;
(0, node_test_1.default)('an email of its paper stands beside a role of its own records, in both orders, and an older runtime does not send it', () => {
    for (const both of [
        [own, email],
        [email, own],
    ]) {
        const made = change(typed, ...both);
        strict_1.default.equal((0, role_reads_js_1.sendsBesideOwnRecords)(made), true);
        strict_1.default.equal(reader(made), index_js_1.ROLE_SENDS_OPERATION_READER);
    }
    strict_1.default.ok(reader(change(typed, own)) < index_js_1.ROLE_SENDS_OPERATION_READER);
    strict_1.default.ok(reader(change(typed, email)) < index_js_1.ROLE_SENDS_OPERATION_READER);
});
(0, node_test_1.default)('who may send papers may make and open them', () => {
    strict_1.default.equal(index_js_1.RoleChoicesSchema.safeParse(['sendPapers']).success, false);
    strict_1.default.equal(index_js_1.RoleChoicesSchema.safeParse(['makePapers', 'sendPapers']).success, true);
});
(0, node_test_1.default)('an address that is not shown is named by nobody', () => {
    const said = {
        to: null,
        toFieldId: `${N}field.custom_party_email`,
        subject: 'Visit 7',
        words: 'Attached.',
        versionId: '6a0f4f0e-3f1c-4c1e-9d5e-0a4b7c1d2e3f',
        digest: 'a'.repeat(64),
        earlier: 0,
        earlierGone: 0,
        standingSend: 0,
        reminder: null,
        owed: null,
        sender: 'none',
        customerRevision: 3,
    };
    strict_1.default.ok(document_email_js_1.DocumentPaperEmailArguments.safeParse(said).success);
    // Nor is an address typed: its field on the customer's record is named.
    strict_1.default.ok(!document_email_js_1.DocumentPaperEmailArguments.safeParse({ ...said, toFieldId: null })
        .success);
    strict_1.default.ok(!document_email_js_1.DocumentEmailArguments.safeParse(said).success);
    strict_1.default.equal((0, document_email_js_1.emailSaidDigest)(said), (0, document_email_js_1.emailSaidDigest)({ ...said, to: null }));
});
