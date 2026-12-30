"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINK-DAYS-1 without a database: which links may last for days, what the
 * approver reads, which reader a release asks for, and what the approver of
 * any change reads about open links.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const document_template_schema_js_1 = require("../../packages/canonical-model/src/document-template-schema.js");
const documents_js_1 = require("../../packages/canonical-model/src/documents.js");
const normalize_js_1 = require("../../packages/canonical-model/src/normalize.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const documents_js_2 = require("../../packages/compiler/src/documents.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const id = (suffix) => 'northstar.app:' + suffix;
const TYPE = 'custom_site_quote', entity = id('entity.' + TYPE);
const applied = (authored, change) => (0, apply_js_1.applyCustomizationPatches)(structuredClone(authored), [
    patch_js_1.CustomizationPatchSchema.parse(change),
]);
const add = (authored, change) => {
    const result = applied(authored, change);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.status === 'applied' ? result.authored : authored;
};
const base = [
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Site Quote',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity,
                target: id('entity.party'),
                recipientScope: 'tenantShared',
                label: 'Approver',
                required: false,
            },
            {
                kind: 'addLineTable',
                entity,
                label: 'Lines',
                fields: [{ label: 'Description', type: 'text', required: true }],
            },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity,
        initial: 'Waiting',
        states: ['Waiting', 'Approved', 'Declined'].map((label) => ({ label })),
        transitions: [
            { label: 'Approve', from: 'Waiting', to: 'Approved' },
            { label: 'Decline', from: 'Waiting', to: 'Declined' },
        ],
    },
    {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: id('template.' + TYPE),
        revisionId: id(`revision.${TYPE}_1`),
        previousRevisionId: null,
        entityId: entity,
        label: 'Quote for approval',
        documentKind: 'quote',
        headerQueryId: id(`query.${TYPE}_get`),
        identityFieldId: id(`field.${TYPE}_name`),
        currencyFieldId: null,
        format: {
            locale: 'en-CA',
            timeZone: 'America/Edmonton',
            currency: 'CAD',
            dateStyle: 'medium',
            numberGrouping: true,
            pageSize: 'LETTER',
        },
        layout: [
            { kind: 'heading', text: 'Quote' },
            { kind: 'field', label: 'Quote', fieldId: id(`field.${TYPE}_name`) },
        ],
        pageNumbers: true,
    },
].reduce(add, JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
const definition = (authored) => (0, normalize_js_1.normalizeApplicationPackage)(authored);
const targets = (0, targets_js_1.customizationTargets)(definition(base)).customerLinkTargets;
const target = targets.find((t) => t.entityId === entity);
const choice = {
    kind: 'declareCustomerLink',
    label: 'Quote',
    revisionId: target.revisionId,
    contactRelationId: id(`relation.${TYPE}_approver`),
    maximumLifetimeHours: 8,
};
const moves = {
    approveOperationId: target.moves[0].operationId,
    declineOperationId: target.moves[1].operationId,
};
const compiled = (authored) => (0, documents_js_2.compileDocuments)(definition(authored));
const words = (link) => (0, render_js_1.renderReleaseDiff)({
    diff: { changes: [] },
    from: definition(base),
    storage: [],
    to: definition(add(base, link)),
}).text;
(0, node_test_1.default)('days are for a link that asks to approve or decline, and the hours stay what a company gets without choosing', () => {
    const hours = (value) => (0, customer_link_js_1.draftCustomerLink)(targets, value).maximumLifetimeHours;
    strict_1.default.equal(hours({ ...choice, ...moves }), 8);
    strict_1.default.equal(hours({ ...choice, ...moves, maximumLifetimeDays: 14 }), 336);
    for (const days of [0, 15, 1.5])
        strict_1.default.throws(() => hours({ ...choice, ...moves, maximumLifetimeDays: days }));
    strict_1.default.throws(() => hours({ ...choice, ...moves, maximumLifetimeHours: 25 }));
    for (const days of [1, 2])
        strict_1.default.throws(() => hours({ ...choice, maximumLifetimeDays: days }), { message: documents_js_1.LINK_DAYS_REFUSAL }, 'a link only to read got days');
    // The assistant's choice goes through the same builder.
    strict_1.default.deepEqual((0, customer_link_js_1.draftCustomerLinkFromInput)({ customerLinkTargets: targets }, { ...choice, ...moves, maximumLifetimeDays: 14 }), (0, customer_link_js_1.draftCustomerLink)(targets, {
        ...choice,
        ...moves,
        maximumLifetimeDays: 14,
    }));
});
(0, node_test_1.default)('a written design meets the same limit when it is applied and when it is compiled', () => {
    const read = (0, customer_link_js_1.draftCustomerLink)(targets, choice);
    const longRead = { ...read, maximumLifetimeHours: 48 };
    const refused = applied(base, longRead);
    strict_1.default.notEqual(refused.status, 'applied');
    strict_1.default.match(JSON.stringify(refused), /approve or decline/u);
    const authored = add(base, read);
    strict_1.default.equal(compiled(authored).message, undefined);
    authored.customerLinks[0].maximumLifetimeHours = 48;
    strict_1.default.equal(compiled(authored).message, documents_js_1.LINK_DAYS_REFUSAL, 'the compiler took it');
    const link = {
        ...(0, customer_link_js_1.draftCustomerLink)(targets, { ...choice, ...moves }),
        schemaVersion: 'v6',
    };
    delete link.kind;
    for (const [hours, fits] of [
        [24, true],
        [25, false],
        [48, true],
        [336, true],
        [360, false],
    ])
        strict_1.default.equal(document_template_schema_js_1.CustomerLinkDefinitionSchema.safeParse({
            ...link,
            maximumLifetimeHours: hours,
        }).success, fits, String(hours));
});
(0, node_test_1.default)('the approver reads the days and what ends them; a link of hours reads as before', () => {
    const short = JSON.stringify(words((0, customer_link_js_1.draftCustomerLink)(targets, { ...choice, ...moves })));
    strict_1.default.match(short, /for up to 8 hours\./u);
    strict_1.default.doesNotMatch(short, /days|again with the same passkey/u);
    const long = JSON.stringify(words((0, customer_link_js_1.draftCustomerLink)(targets, {
        ...choice,
        ...moves,
        maximumLifetimeDays: 14,
    })));
    strict_1.default.match(long, /for up to 14 days\./u);
    strict_1.default.match(long, /every change published in Customize/u);
});
(0, node_test_1.default)('the approver of any change reads how many customer links end with it', () => {
    const said = (links, ofDays) => (0, documents_js_1.customerLinksEndSentence)({ links, ofDays });
    strict_1.default.equal(said(0, 0), '');
    strict_1.default.match((0, documents_js_1.customerLinksEndSentence)(null), /^Open links to customers, if there are any, end when this goes live\./u);
    strict_1.default.equal(said(1, 0), '1 open link to customers ends when this goes live. Nothing is sent by itself.', 'a company without links of days reads about a list it does not have');
    strict_1.default.match(said(3, 1), /^3 open links to customers end .* stand under “Links to send again”/u);
    strict_1.default.ok(documents_js_1.CUSTOMER_LINK_DAYS_SURFACE_READER <= reader_rungs_js_1.SURFACE_READER_MAXIMUM);
});
(0, node_test_1.default)('days wait in the real sign-in, whatever was opened', () => {
    const waits = (hours) => (0, staff_review_kinds_js_1.partWaits)({
        kind: 'changeSet',
        patches: [{ kind: 'declareCustomerLink', maximumLifetimeHours: hours }],
    }, (0, staff_review_kinds_js_1.openedKinds)(['declareCustomerLink', 'declareLifecycle']));
    strict_1.default.equal(waits(24), false);
    strict_1.default.equal(waits(48), true, 'days are taken from a signed-in owner');
});
(0, node_test_1.default)('days to read are for a link to look at or to answer, never shorter than its answer, and empty until a company chooses', () => {
    const made = (value) => (0, customer_link_js_1.draftCustomerLink)(targets, { ...choice, ...value });
    strict_1.default.equal('readableDays' in made({}), false);
    strict_1.default.equal(made({ readableDays: 90 }).readableDays, 90);
    for (const days of [0, 91, 1.5])
        strict_1.default.throws(() => made({ readableDays: days }));
    const both = made({ ...moves, maximumLifetimeDays: 14, readableDays: 90 });
    strict_1.default.deepEqual([both.maximumLifetimeHours, both.readableDays], [336, 90]);
    strict_1.default.throws(() => made({ ...moves, maximumLifetimeDays: 14, readableDays: 13 }), { message: documents_js_1.READ_DAYS_SHORT_REFUSAL });
    // The design that is stored, the assistant's builder and the reader it needs.
    strict_1.default.deepEqual((0, customer_link_js_1.draftCustomerLinkFromInput)({ customerLinkTargets: targets }, { ...choice, readableDays: 90 }), made({ readableDays: 90 }));
    const stored = (authored) => authored.customerLinks[0];
    strict_1.default.equal(stored(add(base, both)).readableDays, 90);
    strict_1.default.equal('readableDays' in stored(add(base, made({}))), false);
    strict_1.default.equal(compiled(add(base, both)).message, undefined);
    strict_1.default.ok(documents_js_1.CUSTOMER_LINK_READ_SURFACE_READER <= reader_rungs_js_1.SURFACE_READER_MAXIMUM);
});
(0, node_test_1.default)('a link that takes a signature or files gets no days to read', () => {
    for (const kind of ['sign', 'submitFiles'])
        strict_1.default.equal((0, documents_js_1.customerLinkLifeRefusal)({
            maximumLifetimeHours: 8,
            readableDays: 90,
            purpose: { kind },
        }), documents_js_1.READ_DAYS_REFUSAL, 'it got days to read');
});
(0, node_test_1.default)('the approver reads how long a link can be read, what is risked and what ends it early', () => {
    const said = (value) => JSON.stringify(words((0, customer_link_js_1.draftCustomerLink)(targets, { ...choice, ...value })));
    const look = said({ readableDays: 90 });
    strict_1.default.match(look, /for up to 90 days\./u);
    strict_1.default.match(look, /always the document as it was sent/u);
    strict_1.default.match(look, /It ends for good when the company withdraws it/u);
    strict_1.default.doesNotMatch(look, /What the company risks|can accept/u);
    const both = said({ ...moves, maximumLifetimeDays: 14, readableDays: 90 });
    strict_1.default.match(both, /as it was sent for 14 days from the sending\./u);
    strict_1.default.match(both, /until 90 days from the sending\./u);
});
(0, node_test_1.default)('days to read wait in the real sign-in', () => {
    for (const [patch, waits] of [
        [{}, false],
        [{ readableDays: 1 }, true],
    ])
        strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)({
            kind: 'changeSet',
            patches: [
                { kind: 'declareCustomerLink', maximumLifetimeHours: 8, ...patch },
            ],
        }, (0, staff_review_kinds_js_1.openedKinds)(['declareCustomerLink'])), waits, 'days to read are taken from a signed-in owner');
});
