"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.paper = void 0;
/**
 * PROOF-3: a paper of one record type, as a change of Customize. Apart from the
 * company, so that a unit test takes it without a database.
 */
const proof_names_js_1 = require("./proof-names.js");
const paper = (type, label, fields, table) => ({
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId: `${proof_names_js_1.N}template.${type}_paper`,
    revisionId: `${proof_names_js_1.N}revision.${type}_paper_1`,
    previousRevisionId: null,
    entityId: (0, proof_names_js_1.entity)(type),
    label,
    documentKind: 'quote',
    headerQueryId: `${proof_names_js_1.N}query.${type}_get`,
    identityFieldId: (0, proof_names_js_1.field)(`${type}_name`),
    currencyFieldId: null,
    format: {
        locale: 'en-CA',
        timeZone: proof_names_js_1.ZONE,
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
    },
    layout: [
        { kind: 'heading', text: label },
        ...fields.map(([one, fieldId]) => ({
            kind: 'field',
            label: one,
            fieldId,
        })),
        ...(table ? [table] : []),
    ],
    pageNumbers: true,
});
exports.paper = paper;
