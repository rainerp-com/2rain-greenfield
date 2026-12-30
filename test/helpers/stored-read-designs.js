"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.shippedDigest = exports.shippedReleases = exports.compiledChain = exports.COMPOSED_CHAINS = exports.BOOKED_VISITS = void 0;
exports.bookedEverywhereAuthored = bookedEverywhereAuthored;
exports.settled = settled;
exports.openRelease = openRelease;
exports.storedReads = storedReads;
exports.withStoredReads = withStoredReads;
exports.refusedAtLoad = refusedAtLoad;
/**
 * READ-RIGHT-1, review round 1: the designs whose record types have more than
 * one single-record query, and what the engines of their compiled releases ask
 * to read. A live release is compared with these answers each time it is
 * loaded (`request-runtime-view-service.ts`) and when it is registered
 * (`release-repository.ts`), so a design compiled by an earlier compiler has
 * to get the same answers from this one. Every piece goes through the
 * Customize members, but for the dimensions, which no member declares.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const formula_validation_projection_js_1 = require("../../packages/canonical-model/src/formula-validation-projection.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_stock_dependencies_js_1 = require("../../packages/compiler/src/document-stock-dependencies.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const combined_business_js_1 = require("./combined-business.js");
const linked_move_fixture_js_1 = require("./linked-move-fixture.js");
const read_right_fixture_js_1 = require("./read-right-fixture.js");
const stored_release_opens_js_1 = require("./stored-release-opens.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const id = (kind, local) => `northstar.app:${kind}.custom_${local}`;
const JOURNAL_POST = 'northstar.app:operation.bookkeeping_draft_post';
const v = 'v6';
const record = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }, ...fields],
});
/** A Sheet's reference may not repeat a text of the record it links to. */
const repeats = (local, relationId, fieldId) => ({
    kind: 'addValidation',
    rule: {
        kind: 'validationRule',
        schemaVersion: v,
        ruleId: id('rule', `sheet_${local}_text`),
        targetId: id('entity', 'sheet'),
        boundOperationIds: [
            id('operation', 'sheet_create'),
            id('operation', 'sheet_update'),
        ],
        trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: v },
        absence: { kind: 'validationThreeValued', schemaVersion: v },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: `The reference repeats a text of the ${local}.`,
        fieldAnchors: [id('field', 'sheet_reference')],
        predicate: {
            schemaVersion: v,
            kind: 'comparison',
            operator: 'notEqual',
            left: {
                schemaVersion: v,
                kind: 'field',
                fieldId: id('field', 'sheet_reference'),
                select: 'value',
            },
            right: {
                schemaVersion: v,
                kind: 'path',
                relationIds: [relationId],
                fieldId,
            },
        },
    },
});
/**
 * The booked Visit in every place an engine asks the read of a record: a cost
 * object of the journal, or a dimension of it; the source lines are copied
 * from; the linked record a rule reads.
 */
function bookedEverywhereAuthored(as) {
    const parse = (patch) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(patch));
    const sheet = id('entity', 'sheet');
    const crew = id('entity', 'crew');
    const filled = (0, read_right_fixture_js_1.change)((0, read_right_fixture_js_1.bookedLinesAuthored)(), [
        ...[
            record('Sheet', [
                { label: 'Ordered', type: 'decimal', scale: 2 },
                { label: 'Reference', type: 'text' },
            ]),
            record('Crew', []),
            { kind: 'addLink', entity: sheet, label: 'Visit', target: linked_move_fixture_js_1.visitId },
            {
                kind: 'addLink',
                entity: sheet,
                label: 'Customer',
                target: 'northstar.app:entity.party',
            },
            {
                kind: 'declareLifecycle',
                entity: sheet,
                initial: 'Draft',
                states: [{ label: 'Draft' }, { label: 'Closed' }],
                transitions: [{ label: 'Close', from: 'Draft', to: 'Closed' }],
            },
            {
                kind: 'addLineTable',
                entity: sheet,
                label: 'Lines',
                fields: [{ label: 'Item', type: 'text' }],
            },
            {
                kind: 'declareLineFill',
                schemaVersion: v,
                recordType: sheet,
                lines: id('relation', 'sheet_lines_parent'),
                sourceLink: id('relation', 'sheet_visit'),
                sourceLines: id('relation', 'visit_lines_parent'),
                quantity: id('field', 'sheet_ordered'),
                map: [
                    {
                        from: id('field', 'visit_lines_line_number'),
                        to: id('field', 'sheet_lines_line_number'),
                        scaled: false,
                    },
                    {
                        from: id('field', 'visit_lines_item'),
                        to: id('field', 'sheet_lines_item'),
                        scaled: false,
                    },
                ],
                states: [id('state', 'sheet_draft')],
            },
            repeats('visit', id('relation', 'sheet_visit'), id('field', 'visit_name')),
            // A customer has a second single-record query without any calendar.
            repeats('customer', id('relation', 'sheet_customer'), 'northstar.app:field.party_name'),
            {
                kind: 'declareJournalCostObject',
                entityId: as === 'costObject' ? linked_move_fixture_js_1.visitId : crew,
                scope: 'line',
                relationId: id('relation', 'journal_cost_object'),
                operationId: JOURNAL_POST,
            },
        ].map(parse),
        (0, read_right_fixture_js_1.approveLineChanges)(),
    ]);
    if (as === 'costObject')
        return filled;
    const authored = structuredClone(filled);
    const relations = authored.relations;
    const costObject = relations.find(({ relationId }) => relationId === id('relation', 'journal_cost_object'));
    const link = id('relation', 'journal_visit');
    relations.push({
        ...costObject,
        relationId: link,
        targetEntity: { ...costObject.targetEntity, targetId: linked_move_fixture_js_1.visitId },
        orderKey: Number(costObject.orderKey) + 1,
    });
    authored.ledgerDimensions = [{ dimensionId: 'visit', entityId: linked_move_fixture_js_1.visitId }];
    const post = authored.operations.find(({ operationId }) => operationId === JOURNAL_POST).documentPosting;
    delete post.costObject;
    post.bindingVersion = 'documentPosting/v3';
    post.dimensions = [
        {
            dimensionId: 'costObject',
            scope: 'line',
            relationId: id('relation', 'journal_cost_object'),
        },
        { dimensionId: 'visit', scope: 'line', relationId: link },
    ];
    return authored;
}
const over = (authored) => (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)).applications.at(-1);
/**
 * The random parts of a drafted view's IDs, numbered instead, so that a design
 * drafted twice is the same design. The shipped application's own stay.
 */
function settled(design) {
    const shipped = (0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8');
    const known = new Map();
    return JSON.parse(JSON.stringify(design).replace(/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gu, (random) => {
        if (shipped.includes(random))
            return random;
        const next = String(known.size + 1).padStart(12, '0');
        if (!known.has(random))
            known.set(random, `00000000-0000-4000-8000-${next}`);
        return known.get(random);
    }));
}
/** The two booked visits, built anew each time. */
exports.BOOKED_VISITS = {
    'booked visit, a cost object': () => over(settled(bookedEverywhereAuthored('costObject'))),
    'booked visit, a dimension': () => over(settled(bookedEverywhereAuthored('dimension'))),
};
/** The two whole businesses, as the changes an owner made one by one. */
exports.COMPOSED_CHAINS = {
    'three in one': () => settled((0, three_in_one_setup_js_1.composeThreeInOne)().changes.map(({ patch }) => patch)),
    'combined rental, repair and distribution': () => settled((0, combined_business_js_1.composeBusinesses)((0, index_js_2.createChainApplier)()).chain),
};
/** A business compiled from its recorded changes. */
const compiledChain = (chain) => (0, combined_business_js_1.installableRelease)(chain.map((one) => index_js_2.CustomizationPatchSchema.parse(one)))
    .application;
exports.compiledChain = compiledChain;
/** Every release the shipped application was ever published as, as stored. */
const shippedReleases = () => {
    // A re-baselined release (ADR-0066) holds one entry, not a list.
    const file = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
    return file.applications ?? [file.application];
};
exports.shippedReleases = shippedReleases;
const LINE_FILL = 'line_fill';
function openRelease(file) {
    const decode = (hash) => JSON.parse(Buffer.from(file.artifacts.find(({ contentHash }) => contentHash === hash)
        .canonicalBytesBase64, 'base64').toString('utf8'));
    const projection = (family) => {
        const { projections } = file.releaseManifest;
        const reference = projections.find(({ familyId }) => familyId.endsWith(`.${family}`));
        if (!reference)
            return undefined;
        const { chunks } = decode(reference.artifactRoot);
        strict_1.default.equal(chunks.length, 1, `${family} has more than one chunk`);
        return decode(chunks[0].contentHash);
    };
    return {
        releaseRoot: file.releaseRoot,
        definition: JSON.parse(Buffer.from(file.normalizedDefinitionBytesBase64, 'base64').toString('utf8')),
        operations: projection('operation-catalog'),
        queries: projection('query-catalog'),
        rules: projection('formula-rule'),
    };
}
const isFill = (operation) => operation.lineFill !== undefined ||
    JSON.stringify(operation.effect ?? null).includes(LINE_FILL);
function storedReads(release) {
    return JSON.parse((0, index_js_1.canonicalize)({
        ledgerCostObjects: release.queries.ledgerCostObjects ?? null,
        ledgerDimensions: release.queries.ledgerDimensions ?? null,
        lineFills: release.operations.operations.filter(isFill),
        rules: release.rules ? (0, formula_validation_projection_js_1.parseFormulaValidationBindings)(release.rules) : [],
        stock: ((0, document_stock_dependencies_js_1.documentStockDependencies)(release.definition)?.operations ?? []).map(({ operationId, reads }) => ({ operationId, reads })),
    }));
}
/** The same release with the engine reads an earlier compiler stored. */
function withStoredReads(release, stored) {
    const fills = new Map(stored.lineFills.map((row) => [row.operationId, row]));
    return {
        ...release,
        operations: {
            ...release.operations,
            operations: release.operations.operations.map((row) => fills.get(row.operationId) ?? row),
        },
        queries: {
            ...release.queries,
            ...(stored.ledgerCostObjects
                ? { ledgerCostObjects: stored.ledgerCostObjects }
                : {}),
            ...(stored.ledgerDimensions
                ? { ledgerDimensions: stored.ledgerDimensions }
                : {}),
        },
        ...(release.rules && stored.rules.length > 0
            ? {
                rules: {
                    ...release.rules,
                    // What the reader leaves out of a rule stays the release's own.
                    bindings: stored.rules.map((rule, index) => ({
                        ...release.rules.bindings[index],
                        ...rule,
                    })),
                },
            }
            : {}),
    };
}
/**
 * Why the registration or the loader refuses this release with the engine
 * reads an earlier compiler stored; null: it opens. They are asked themselves.
 */
async function refusedAtLoad(file, stored) {
    if (!stored)
        return (0, stored_release_opens_js_1.refusedToOpen)(file);
    const open = openRelease(file);
    const { operations, queries, rules } = withStoredReads(open, stored);
    return (0, stored_release_opens_js_1.refusedToOpen)((0, stored_release_opens_js_1.withCatalogs)(file, {
        'operation-catalog': operations,
        'query-catalog': queries,
        ...(rules && { 'formula-rule': rules }),
    }));
}
/** The shipped application a compiled design rests on. */
const shippedDigest = () => (0, node_crypto_1.createHash)('sha256')
    .update((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json'))
    .digest('hex');
exports.shippedDigest = shippedDigest;
