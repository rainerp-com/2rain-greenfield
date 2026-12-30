"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ROLE-PDF-1: which papers may stand beside a role that does not see a field,
 * or sees only its own records. Everything a paper prints of its own record is
 * asked when it is made and opened; what it reads elsewhere is refused still.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const catalog_definition_js_1 = require("../../packages/customization/src/catalog-definition.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const role_read_words_js_1 = require("../../packages/customization/src/role-read-words.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const role_papers_design_js_1 = require("../helpers/role-papers-design.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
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
const typed = change(base, { kind: 'changeSet', patches: role_papers_design_js_1.PAPER_TYPES });
const paper = (of, edit) => (0, role_papers_design_js_1.paperOf)((0, targets_js_1.documentOffers)((0, catalog_definition_js_1.catalogDefinition)(typed))
    .documentTemplateTargets ?? [], of, edit);
const quote = paper('hire', role_papers_design_js_1.QUOTE);
const sheet = paper('job', role_papers_design_js_1.SHEET);
const clerk = {
    kind: 'saveStaffRole',
    role: {
        roleKey: 'clerk',
        label: 'Clerk',
        applicationPermissions: role_papers_design_js_1.HIRE.map((one) => `${role_papers_design_js_1.NS}permission.${one}_read`),
    },
};
const hides = (hidden, of = 'hire') => ({
    kind: 'declareRoleReads',
    roleKey: 'clerk',
    entity: (0, role_papers_design_js_1.entity)(of),
    hiddenFields: [hidden],
});
const reader = (authored) => (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(authored))[0] ?? 0;
(0, node_test_1.default)('a printed field may be hidden from a role, in both orders, and an older runtime does not open it', () => {
    const price = hides((0, role_papers_design_js_1.field)('hire_price'));
    const before = change(typed, quote, clerk);
    strict_1.default.ok(reader(before) < index_js_1.ROLE_PAPERS_OPERATION_READER);
    const after = change(before, price);
    strict_1.default.equal(reader(after), index_js_1.ROLE_PAPERS_OPERATION_READER);
    strict_1.default.equal(reader(change(typed, clerk, price, quote)), index_js_1.ROLE_PAPERS_OPERATION_READER);
    // A line's amount as well as the record's own.
    change(before, hides((0, role_papers_design_js_1.field)('hire_lines_rate'), 'hire_lines'));
    const said = (0, role_read_words_js_1.roleReadLines)(before, after).join(' ');
    strict_1.default.match(said, /A paper that prints “Price” is neither made nor opened by this role, the earlier ones included\./u);
    // Where no paper prints it, nothing is said of one.
    strict_1.default.doesNotMatch((0, role_read_words_js_1.roleReadLines)(change(typed, clerk), change(typed, clerk, price)).join(' '), /A paper that prints/u);
});
(0, node_test_1.default)('the number a paper is filed under stays seen: it stands in the name of the file', () => {
    const noted = paper('hire', { ...role_papers_design_js_1.QUOTE, identityField: (0, role_papers_design_js_1.field)('hire_note') });
    strict_1.default.throws(() => change(typed, noted, clerk, hides((0, role_papers_design_js_1.field)('hire_note'))), /a printed paper \(“Quote”\) would still show it/u);
});
(0, node_test_1.default)('a paper of own records stands beside them; one that reaches others is refused', () => {
    const own = change(typed, sheet, ...role_papers_design_js_1.TECHNICIAN);
    strict_1.default.equal(reader(own), index_js_1.ROLE_PAPERS_OPERATION_READER);
    change(typed, ...role_papers_design_js_1.TECHNICIAN, sheet);
    const reaches = paper('job', {
        ...role_papers_design_js_1.SHEET,
        fields: [...role_papers_design_js_1.SHEET.fields, `${(0, role_papers_design_js_1.relation)('job_hire')}>${(0, role_papers_design_js_1.field)('hire_name')}`],
    });
    for (const both of [
        [reaches, ...role_papers_design_js_1.TECHNICIAN],
        [...role_papers_design_js_1.TECHNICIAN, reaches],
    ])
        strict_1.default.throws(() => change(typed, ...both), /cannot be kept to its own records of Job: a printed paper/u);
});
