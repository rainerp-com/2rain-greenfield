"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ruleMessage = exports.creditLimit = exports.accountName = exports.siteDue = exports.siteAmount = exports.siteName = exports.setOwnerGuarded = exports.setCompany = exports.companyLink = exports.setOwner = exports.ownerLink = exports.setParent = exports.setBilling = exports.parentLink = exports.billingLink = exports.accountId = exports.siteId = void 0;
exports.setOperation = setOperation;
exports.linkSetTypes = linkSetTypes;
exports.linkSetAuthored = linkSetAuthored;
exports.linkSetRelease = linkSetRelease;
exports.linkSetStorage = linkSetStorage;
/**
 * LINK-SET-LATER S1: a hand-authored set operation (Customize emits none
 * until S3). Customize builds Account (Name, Credit limit) and Site (Name,
 * Amount), both company-owned, with two optional links on Site: "Billing
 * account" (to Account) and "Parent site" (to Site). The two set operations
 * are written into that package BY HAND; only then are a validation rule
 * (Amount at most the Billing account's credit limit), a lifecycle (Draft ->
 * Approved -> Posted), a change approval while Approved, and the update
 * operation's "only while Draft" precondition added. Everything the writer
 * reads at run time is therefore newer than the set operation (A6, B1).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const id = (local) => `northstar.app:${local}`;
exports.siteId = id('entity.custom_site');
exports.accountId = id('entity.custom_account');
exports.billingLink = id('relation.custom_site_billing_account');
exports.parentLink = id('relation.custom_site_parent_site');
exports.setBilling = id('operation.custom_site_set_billing_account');
exports.setParent = id('operation.custom_site_set_parent_site');
/** C11: a link no validation rule reads, so only the read grant decides. */
exports.ownerLink = id('relation.custom_site_owner_account');
exports.setOwner = id('operation.custom_site_set_owner_account');
/**
 * S2 review P1: Company carries, beside its record get, read-model gets
 * (trial balance, GL detail) under another permission. Only the record get
 * decides whether the actor may read the target.
 */
exports.companyLink = id('relation.custom_site_company');
exports.setCompany = id('operation.custom_site_set_company');
/**
 * S2 review G1: a set operation whose own precondition compares the Site's
 * due date with a date, which has no canonical equality at run time, so it
 * cannot be evaluated on a record that has a due date. It must keep its own name (not "can't be
 * changed in its current state").
 */
exports.setOwnerGuarded = id('operation.custom_site_set_owner_guarded');
exports.siteName = id('field.custom_site_name');
exports.siteAmount = id('field.custom_site_amount');
exports.siteDue = id('field.custom_site_due');
exports.accountName = id('field.custom_account_name');
exports.creditLimit = id('field.custom_account_credit_limit');
exports.ruleMessage = 'The site amount is over the billing credit limit.';
function base() {
    return JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
}
const types = [
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Account',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text' },
                    { label: 'Credit limit', type: 'number' },
                ],
            },
            {
                kind: 'addRecordType',
                label: 'Site',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text' },
                    { label: 'Amount', type: 'number' },
                    { label: 'Due', type: 'date' },
                ],
            },
            {
                kind: 'addLink',
                entity: exports.siteId,
                label: 'Billing account',
                target: exports.accountId,
                required: false,
            },
            {
                kind: 'addLink',
                entity: exports.siteId,
                label: 'Owner account',
                target: exports.accountId,
                required: false,
            },
            {
                kind: 'addLink',
                entity: exports.siteId,
                label: 'Parent site',
                target: exports.siteId,
                required: false,
            },
            {
                kind: 'addLink',
                entity: exports.siteId,
                label: 'Company',
                target: id('entity.legal_entity'),
                required: false,
            },
        ],
    },
];
/** One hand-authored set operation, a copy of the update's grant and read. */
function setOperation(authored, operationId, relationId, overrides = {}) {
    const update = authored.operations.find((operation) => operation.operationId === id('operation.custom_site_update'));
    strict_1.default.ok(update, 'the Site update operation');
    const rest = { ...update };
    delete rest.precondition;
    return {
        ...rest,
        operationId,
        label: 'Set link',
        confirmation: 'humanRequired',
        effect: {
            entity: update.effect.entity,
            kind: 'setRelationEffect',
            relationId,
            schemaVersion: update.effect.schemaVersion,
        },
        ...overrides,
    };
}
/** The package with the two types and links, and the set operations. */
function linkSetTypes(extra = () => []) {
    const root = base();
    const applied = (0, index_js_1.applyCustomizationPatches)(root, types);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const authored = applied.authored;
    authored.package = root.package;
    // B4: Customize writes every link `restrict`, where create already refuses
    // an archived target. "Parent site" keeps its reference instead, so only
    // the set writer's own check refuses an archived Site there.
    const parent = authored.relations.find((relation) => relation.relationId === exports.parentLink);
    parent.archiveBehavior = 'retainReference';
    authored.operations.push(setOperation(authored, exports.setBilling, exports.billingLink), setOperation(authored, exports.setParent, exports.parentLink), setOperation(authored, exports.setOwner, exports.ownerLink), setOperation(authored, exports.setCompany, exports.companyLink), setOperation(authored, exports.setOwnerGuarded, exports.ownerLink, {
        precondition: {
            field: {
                kind: 'fieldReference',
                schemaVersion: 'v6',
                targetId: exports.siteDue,
            },
            kind: 'fieldComparisonPredicate',
            operator: 'equals',
            schemaVersion: 'v6',
            value: { kind: 'dateValue', schemaVersion: 'v6', value: '2026-01-01' },
        },
    }), ...extra(authored));
    return authored;
}
/** Everything the writer reads at run time, added after the set operation. */
function linkSetAuthored() {
    const authored = linkSetTypes();
    const target = (0, targets_js_1.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(authored)).validationTargets?.find((candidate) => candidate.entityId === exports.siteId);
    strict_1.default.ok(target, 'Site is a validation target');
    const rule = (0, validation_draft_js_1.fieldComparisonValidationDraft)(target, {
        fieldId: exports.siteAmount,
        operator: 'lessThanOrEqual',
        otherFieldId: exports.creditLimit,
        relationId: exports.billingLink,
        message: exports.ruleMessage,
    });
    const later = (0, index_js_1.applyCustomizationPatches)(authored, [
        rule,
        {
            kind: 'declareLifecycle',
            entity: exports.siteId,
            initial: 'Draft',
            states: [
                { label: 'Draft' },
                { label: 'Approved' },
                { label: 'Posted', role: 'success' },
            ],
            transitions: [
                { from: 'Draft', to: 'Approved', label: 'Approve' },
                { from: 'Approved', to: 'Posted', label: 'Post' },
            ],
        },
        {
            kind: 'requireApproval',
            entity: exports.siteId,
            changes: true,
            whileIn: ['Approved'],
        },
    ]);
    strict_1.default.equal(later.status, 'applied', JSON.stringify(later).slice(0, 800));
    const result = later.authored;
    result.package = authored.package;
    // B1: the record type's edits become "only while Draft" AFTER the set
    // operation was written; the set operation's own precondition is empty.
    const operations = result.operations;
    const approve = operations.find((operation) => operation.operationId === id('operation.custom_site_action_approve'));
    const update = operations.find((operation) => operation.operationId === id('operation.custom_site_update'));
    update.precondition = approve.precondition;
    return result;
}
let fixture;
/** The compiled release with the set operations (cached per process). */
function linkSetRelease() {
    if (!fixture) {
        const authored = linkSetAuthored();
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
/** The Site table and its two link columns, from the compiled storage target. */
function linkSetStorage() {
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)(linkSetRelease());
    for (const artifact of application.compiled.bundle.artifacts) {
        const text = Buffer.from(artifact.canonicalBytes).toString('utf8');
        if (!text.includes('"relationColumn"') || !text.includes(exports.billingLink))
            continue;
        const storage = JSON.parse(text);
        const column = (relationId) => storage.relations.find((relation) => relation.relationId === relationId)
            .relationColumn.physicalName;
        return {
            table: storage.entities.find((entity) => entity.entityId === exports.siteId)
                .physicalTableName,
            billing: column(exports.billingLink),
            parent: column(exports.parentLink),
        };
    }
    throw new Error('no storage target');
}
