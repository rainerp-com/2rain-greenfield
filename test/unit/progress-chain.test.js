"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// P2P-2 PROGRESS-CHAIN: binder, rung and the unchanged X31 catalog.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const progress_customize_js_1 = require("../fixtures/progress-customize.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const progress_js_1 = require("../../packages/canonical-model/src/progress.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const progress_quantity_js_1 = require("../fixtures/progress-quantity.js");
const progress_chain_js_1 = require("../fixtures/progress-chain.js");
const refusal = (authored) => {
    const bound = (0, index_js_2.bindProgress)((0, index_js_2.normalizeApplicationPackage)(authored));
    return bound.status === 'refused' ? bound.message : 'bound';
};
(0, node_test_1.default)('a chained cap and a reduce link bind on two unrelated declared chains', () => {
    for (const names of [progress_chain_js_1.SALES_CHAIN, progress_chain_js_1.FABRICATOR_CHAIN]) {
        const authored = (0, progress_chain_js_1.progressChainFixture)(names);
        strict_1.default.equal((0, progress_js_1.declaresProgressChain)(authored), true);
        const revision = (0, index_js_2.normalizeApplicationPackage)(authored);
        strict_1.default.equal((0, index_js_2.progressReaderProblem)(revision), undefined);
        const bound = (0, index_js_2.bindProgress)(revision);
        strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
        const applied = [...bound.operations.values()].flatMap((b) => b.action === 'apply' ? b.links : []);
        strict_1.default.deepEqual(applied
            .map(({ link, measure }) => [link.kind ?? 'consume', measure.cap.kind])
            .sort(), [
            ['consume', 'link'],
            ['consume', 'link'],
            ['consume', 'storedField'],
            ['reduce', 'link'],
            ['reduce', 'storedField'],
        ]);
        // Every source line writer is fenced by all three measures.
        for (const block of bound.operations.values())
            if (block.action === 'floor')
                strict_1.default.equal(block.measures.length, 3);
    }
});
// The chain fixture with customer patches applied (the progress blocks kept).
const patched = (patches) => {
    const result = (0, index_js_3.applyCustomizationPatches)((0, progress_chain_js_1.progressChainFixture)(), patches.map((p) => index_js_3.CustomizationPatchSchema.parse(p)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
};
const app = (kind, name) => 'northstar.app:' + kind + '.' + name;
// The same-line-and-unit refusal compares three properties of the fed
// measure; each variant below differs from `billed` in exactly one of them, on
// the normalized revision the binder reads (fix round 2: one control each).
(0, node_test_1.default)('a chained cap refuses a link of another source line, parent or unit by name', () => {
    const message = 'A chained cap requires consuming links of another measure on the same source line and unit.';
    // `returned` moves to a second source line, with its own stored cap; the
    // give-back link reads it. `billed` still names give-back in reduceLinkIds.
    const spare = (0, progress_chain_js_1.local)('Spare order');
    const giveBack = (0, progress_chain_js_1.local)(progress_chain_js_1.SALES_CHAIN.giveBack);
    const source = (0, progress_chain_js_1.local)(progress_chain_js_1.SALES_CHAIN.source);
    const otherLine = patched([
        {
            kind: 'addRecordType',
            label: 'Spare order',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addLineTable',
            entity: app('entity', spare),
            label: 'Lines',
            fields: [
                { label: 'Hours', type: 'decimal', scale: 2 },
                { label: 'Unit', type: 'text' },
            ],
        },
        {
            kind: 'addLink',
            entity: app('entity', giveBack + '_lines'),
            target: app('entity', spare + '_lines'),
            label: 'Spare authority',
            required: true,
        },
        // A second company-scoped parent relation of the source line.
        {
            kind: 'addLink',
            entity: app('entity', source + '_lines'),
            target: app('entity', spare),
            label: 'Spare parent',
            required: true,
        },
        {
            kind: 'addField',
            entity: app('entity', source + '_lines'),
            field: { label: 'Pack unit', type: 'text' },
        },
    ]);
    const returned = otherLine.progressMeasures[1];
    Object.assign(returned, {
        sourceLineType: app('entity', spare + '_lines'),
        sourceParentRelation: app('relation', spare + '_lines_parent'),
        unitField: app('field', spare + '_lines_unit'),
        cap: { kind: 'storedField', fieldId: app('field', spare + '_lines_hours') },
    });
    otherLine.progressLinks[1].sourceRelation = app('relation', giveBack + '_lines_spare_authority');
    // Without the cap that names it, the moved measure binds on its own line.
    const alone = structuredClone(otherLine);
    delete alone.progressMeasures[2].cap.reduceLinkIds;
    strict_1.default.equal(refusal(alone), 'bound');
    strict_1.default.equal(refusal(otherLine), message, 'another source line');
    const variant = (from, edit) => {
        const revision = structuredClone((0, index_js_2.normalizeApplicationPackage)(from));
        const { progressMeasures } = revision;
        const moved = progressMeasures.find((m) => String(m.id).endsWith('.returned'));
        edit(revision, moved);
        const bound = (0, index_js_2.bindProgress)(revision);
        return bound.status === 'refused' ? bound.message : 'bound';
    };
    const order = app('entity', source + '_lines');
    const asOrderLine = structuredClone(otherLine);
    Object.assign(asOrderLine.progressMeasures[1], {
        ...asOrderLine.progressMeasures[0],
        id: returned.id,
        cap: asOrderLine.progressMeasures[1].cap,
    });
    asOrderLine.progressLinks[1].sourceRelation = app('relation', giveBack + '_lines_authority');
    asOrderLine.progressMeasures[1].cap = {
        kind: 'storedField',
        fieldId: app('field', source + '_lines_hours'),
    };
    strict_1.default.equal(variant(asOrderLine, () => undefined), 'bound', 'the order-line baseline binds');
    strict_1.default.equal(variant(asOrderLine, (_, m) => {
        m.unitField = app('field', source + '_lines_pack_unit');
    }), message, 'another unit field');
    strict_1.default.equal(variant(asOrderLine, (revision, m) => {
        m.sourceParentRelation = app('relation', source + '_lines_spare_parent');
        revision.relations.find((r) => r.relationId === m.sourceParentRelation).ownership = 'parentScopedChild';
    }), message, 'another parent relation');
    // Another line type whose parent relation and unit field carry the order
    // line's IDs: only the line type differs.
    strict_1.default.equal(variant(otherLine, (revision, m) => {
        const spareLine = app('entity', spare + '_lines');
        const parent = revision.relations.find((r) => r.relationId === m.sourceParentRelation);
        const unit = revision.fields.find((f) => f.entity.targetId === spareLine && f.fieldId === m.unitField);
        parent.relationId = app('relation', source + '_lines_parent');
        unit.fieldId = app('field', source + '_lines_unit');
        m.sourceParentRelation = parent.relationId;
        m.unitField = unit.fieldId;
        strict_1.default.notEqual(m.sourceLineType, order);
    }), message, 'another source line type');
});
(0, node_test_1.default)('a chained cap names every consuming link of a measure it reads, on one side', () => {
    // Give-back becomes a second consuming link of `received`; `returned` names
    // both, so it reads all of received.
    const twoReceipts = () => {
        const authored = (0, progress_chain_js_1.progressChainFixture)();
        authored.progressLinks[1].measureId = authored.progressMeasures[0].id;
        authored.progressMeasures[1].cap.linkIds = [
            authored.progressLinks[0].id,
            authored.progressLinks[1].id,
        ];
        return authored;
    };
    const both = twoReceipts();
    both.progressMeasures[2].cap = {
        kind: 'link',
        linkIds: [both.progressLinks[0].id, both.progressLinks[1].id],
    };
    strict_1.default.equal(refusal(both), 'bound');
    // One consuming link of received in linkIds, the other in reduceLinkIds.
    strict_1.default.equal(refusal(twoReceipts()), 'A chained cap names the links of one measure on one side.', 'opposite sides');
    // One of received's two consuming links.
    const partial = twoReceipts();
    delete partial.progressMeasures[2].cap.reduceLinkIds;
    strict_1.default.equal(refusal(partial), 'A chained cap names every consuming link of a measure it reads.', 'one of two consuming links');
});
(0, node_test_1.default)('a chained cap refuses a reduce link, its own link, an unknown link, a repeat and a cycle by name', () => {
    const variants = [
        [
            'reduce link in a cap',
            (a) => {
                a.progressMeasures[2].cap.linkIds = [a.progressLinks[3].id];
            },
            'A chained cap requires consuming links of another measure on the same source line and unit.',
        ],
        [
            'own link',
            (a) => {
                a.progressMeasures[2].cap.linkIds = [a.progressLinks[2].id];
            },
            'A chained cap requires consuming links of another measure on the same source line and unit.',
        ],
        [
            'unknown link',
            (a) => {
                a.progressMeasures[2].cap.linkIds = ['northstar.app:link.nowhere'];
            },
            'A chained cap requires consuming links of another measure on the same source line and unit.',
        ],
        [
            'repeat',
            (a) => {
                a.progressMeasures[2].cap.reduceLinkIds = [
                    a.progressMeasures[2].cap.linkIds[0],
                ];
            },
            'A chained cap names each link once.',
        ],
        [
            'cycle',
            (a) => {
                a.progressMeasures[1].cap.linkIds = [a.progressLinks[2].id];
            },
            'A chained cap cannot depend on itself.',
        ],
    ];
    strict_1.default.equal(refusal((0, progress_chain_js_1.progressChainFixture)()), 'bound');
    for (const [name, mutate, message] of variants) {
        const authored = (0, progress_chain_js_1.progressChainFixture)();
        mutate(authored);
        strict_1.default.equal(refusal(authored), message, name);
    }
});
(0, node_test_1.default)('a chain release asks for the chain rung; an X31 release keeps its rung and catalog bytes', () => {
    strict_1.default.equal(reader_rungs_js_1.OPERATION_READER_RUNGS.PROGRESS_CHAIN_OPERATION_READER, progress_js_1.PROGRESS_CHAIN_OPERATION_READER);
    const compile = (authored) => {
        const trimmed = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutStatedTotal)(authored));
        const result = (0, line_totals_fixture_js_1.compileRental)(trimmed, (0, index_js_3.customPermissionBindings)(trimmed));
        strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'failed' && result));
        return result.bundle.releaseManifest.projections.find((p) => p.familyId.endsWith('.operation-catalog'));
    };
    // An older runtime reads at most the rung below; it refuses this catalog.
    strict_1.default.equal(compile((0, progress_chain_js_1.progressChainFixture)()).requiredRuntimeCapability.minimumVersion, progress_js_1.PROGRESS_CHAIN_OPERATION_READER);
    const x31 = (0, progress_quantity_js_1.progressFixture)();
    strict_1.default.equal((0, progress_js_1.declaresProgressChain)(x31), false);
    strict_1.default.equal(compile(x31).requiredRuntimeCapability.minimumVersion, index_js_2.PROGRESS_OPERATION_READER);
    // The X31 binding, byte for byte as on the base (origin/packet/TRAIN-3).
    const bound = (0, index_js_2.bindProgress)((0, index_js_2.normalizeApplicationPackage)(x31));
    strict_1.default.ok(bound.status === 'bound');
    strict_1.default.equal((0, node_crypto_1.createHash)('sha256')
        .update((0, index_js_2.canonicalize)([...bound.operations].sort()))
        .digest('hex'), X31_BINDING_DIGEST);
});
// Measured on the base, origin/packet/TRAIN-3 5ea65f0fd, before this packet
// (re-measured there in the P2P-2 fix round).
const X31_BINDING_DIGEST = '31046d0b318dadf8ab5793d1c47072b769a7e63d57eb2cb94e1fda4b5fd538c8';
(0, node_test_1.default)('owner line progress compiles quantity, returns and later corrections from two change sets', () => {
    for (const names of [progress_chain_js_1.SALES_CHAIN, progress_chain_js_1.FABRICATOR_CHAIN]) {
        const changes = (0, progress_customize_js_1.ownerChain)(names);
        const before = (0, progress_customize_js_1.configure)(changes.slice(0, 1));
        const result = (0, progress_customize_js_1.configure)(changes);
        strict_1.default.ok(before.status === 'applied', before.status === 'applied' ? '' : JSON.stringify(before));
        strict_1.default.ok(result.status === 'applied', result.status === 'applied' ? '' : JSON.stringify(result));
        const revision = (0, index_js_2.normalizeApplicationPackage)(result.authored);
        strict_1.default.equal(revision.languageVersion, 'v6');
        strict_1.default.equal(revision.progressLinks?.find((l) => l.id === app('link', (0, progress_chain_js_1.local)(names.reverse)))?.kind, 'reduce', 'a correction consumed more units');
        const headerOp = (suffix) => revision.operations.find((o) => o.operationId === app('operation', (0, progress_chain_js_1.local)(names.receive) + suffix));
        strict_1.default.deepEqual(headerOp('_archive')?.precondition, headerOp('_action_issue')?.precondition, 'an issued record could be archived');
        const bound = (0, index_js_2.bindProgress)(revision);
        strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound.status === 'refused' && bound));
        const bill = bound.operations.get(app('operation', (0, progress_chain_js_1.local)(names.bill) + '_action_issue'));
        strict_1.default.ok(bill?.action === 'apply');
        strict_1.default.deepEqual(bill.links[0]?.measure.cap, {
            kind: 'link',
            linkIds: [app('link', (0, progress_chain_js_1.local)(names.receive))],
            reduceLinkIds: [app('link', (0, progress_chain_js_1.local)(names.giveBack))],
        }, 'returned units would still be billable');
        for (const correction of [names.credit, names.reverse]) {
            const move = bound.operations.get(app('operation', (0, progress_chain_js_1.local)(correction) + '_action_issue'));
            strict_1.default.ok(move?.action === 'apply');
            strict_1.default.equal(move.links[0]?.link.kind, 'reduce', 'a correction consumed more units');
            strict_1.default.equal(bound.operations.get(app('operation', (0, progress_chain_js_1.local)(correction) + '_action_reopen'))?.action, 'undo');
        }
        const query = revision.queries.find((q) => q.queryId === app('query', (0, progress_chain_js_1.local)(names.bill) + '_remaining'));
        strict_1.default.ok(query && 'readModel' in query && query.readModel);
        strict_1.default.equal(Object.keys(query.readModel.queries).length, 12, 'a contributing type was missing from the remaining reader');
        strict_1.default.equal((0, index_js_2.progressReaderProblem)(revision), undefined);
        const preview = (from, to) => (0, index_js_3.renderReleaseDiff)({
            diff: { changes: [] },
            from: (0, index_js_2.normalizeApplicationPackage)(from),
            to: (0, index_js_2.normalizeApplicationPackage)(to),
            storage: [],
        }).text;
        const text = preview((0, progress_customize_js_1.baseApp)(), result.authored);
        strict_1.default.ok(text.includes('counts against the net quantity from “' +
            names.receive +
            '” minus “' +
            names.giveBack +
            '”'), 'missing return deduction from owner preview');
        strict_1.default.ok(preview(before.authored, result.authored).includes('reduces the quantity counted by “' + names.bill + '”'), 'missing credit from owner preview');
        if (names === progress_chain_js_1.SALES_CHAIN) {
            const built = (0, line_totals_fixture_js_1.compileRental)(result.authored, result.permissionBindings);
            strict_1.default.ok(built.status === 'compiled', JSON.stringify(built.status === 'failed' && built.diagnostics).slice(0, 1000));
        }
    }
});
(0, node_test_1.default)('owner line progress refuses cross-wired or forged choices', () => {
    for (const [change, reason] of [
        [
            { unit: app('field', 'custom_customer_order_lines_unit') },
            'decimal quantity',
        ],
        [
            { sourceLink: app('relation', 'custom_shipment_lines_parent') },
            'required link',
        ],
        [{ undo: 'Issue' }, 'initial state'],
        [
            { cap: { kind: 'net', from: app('entity', 'custom_shipment') } },
            'earlier record type',
        ],
    ]) {
        const changes = (0, progress_customize_js_1.ownerChain)();
        const action = changes[0].patches[5];
        strict_1.default.ok('progress' in action);
        Object.assign(action.progress, change);
        const result = (0, progress_customize_js_1.configure)(changes.slice(0, 1));
        strict_1.default.ok(result.status === 'unsupported' && result.message.includes(reason), reason);
    }
    const change = (0, progress_customize_js_1.ownerChain)()[0];
    const action = change.patches[5];
    strict_1.default.ok('progress' in action);
    Object.assign(action.progress, { measureId: app('measure', 'other') });
    strict_1.default.equal(index_js_3.CustomizationPatchSchema.safeParse(change).success, false);
});
(0, node_test_1.default)('owner line progress approval identifies the source link, both line tables and the source unit', () => {
    // The record definitions are identical. Only the selected link or unit
    // differs, so listing every field or link in the general diff is not enough.
    const preview = (link, unit) => {
        const members = (0, progress_customize_js_1.ownerChain)()[0].patches.slice(0, 6);
        const source = members[1], target = members[3], authority = members[4], action = members[5];
        strict_1.default.ok('fields' in source &&
            source.fields &&
            'label' in target &&
            'progress' in action &&
            'target' in authority &&
            authority.target !== undefined);
        source.label = 'Order details';
        target.label = 'Shipment contents';
        source.fields.push({ label: 'Pack unit', type: 'text', required: true });
        members.splice(5, 0, { ...authority, label: 'Backup' });
        action.progress.sourceLink = app('relation', 'custom_shipment_lines_' + link);
        Object.assign(action.progress.cap, {
            unit: app('field', 'custom_customer_order_lines_' + unit),
        });
        const result = (0, progress_customize_js_1.configure)([{ kind: 'changeSet', patches: members }]);
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status !== 'applied' && result));
        const revision = (0, index_js_2.normalizeApplicationPackage)(result.authored);
        strict_1.default.equal((0, index_js_2.bindProgress)(revision).status, 'bound');
        return (0, index_js_3.renderReleaseDiff)({
            diff: { changes: [] },
            from: (0, index_js_2.normalizeApplicationPackage)((0, progress_customize_js_1.baseApp)()),
            to: revision,
            storage: [],
        });
    };
    const ordinary = preview('authority', 'unit');
    const backup = preview('backup', 'unit');
    const pack = preview('authority', 'pack_unit');
    strict_1.default.notEqual(ordinary.renderedDigest, backup.renderedDigest, 'a different progress link had the same approval');
    strict_1.default.notEqual(ordinary.renderedDigest, pack.renderedDigest, 'a different source unit had the same approval');
    strict_1.default.ok(backup.text.includes('“Backup”'), backup.text);
    strict_1.default.ok(pack.text.includes('“Pack unit”'), pack.text);
    strict_1.default.ok(ordinary.text.includes('“Order details”') &&
        ordinary.text.includes('“Shipment contents”'), 'approval omitted a line table');
});
(0, node_test_1.default)('owner line progress names the actual actions even when two labels have the same slug', () => {
    for (const direction of ['apply', 'undo']) {
        const change = (0, progress_customize_js_1.ownerChain)()[0];
        change.patches = change.patches.slice(0, 6);
        const action = change.patches[5];
        strict_1.default.ok('progress' in action && action.transitions);
        action.transitions[direction === 'apply' ? 0 : 1].label = '発送';
        action.progress[direction] = '取消';
        strict_1.default.equal((0, progress_customize_js_1.configure)([change]).status, 'unsupported', 'an undeclared action changed line progress');
        action.progress[direction] = '発送';
        strict_1.default.equal((0, progress_customize_js_1.configure)([change]).status, 'applied');
    }
});
(0, node_test_1.default)('owner line progress distinguishes a stored field and a record type with the same name', () => {
    const preview = (stored) => {
        const members = (0, progress_customize_js_1.ownerChain)()[0].patches.slice(0, 10);
        const source = members[1], action = members[9];
        strict_1.default.ok('fields' in source &&
            source.fields &&
            'progress' in action &&
            action.progress);
        const extra = {
            label: 'Shipment',
            type: 'decimal',
            scale: 2,
            required: true,
        };
        source.fields.push(extra);
        if (stored)
            action.progress.cap = {
                kind: 'stored',
                quantity: app('field', 'custom_customer_order_lines_shipment'),
                unit: app('field', 'custom_customer_order_lines_unit'),
            };
        const result = (0, progress_customize_js_1.configure)([{ kind: 'changeSet', patches: members }]);
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status !== 'applied' && result));
        const revision = (0, index_js_2.normalizeApplicationPackage)(result.authored);
        strict_1.default.equal((0, index_js_2.bindProgress)(revision).status, 'bound');
        return (0, index_js_3.renderReleaseDiff)({
            diff: { changes: [] },
            from: (0, index_js_2.normalizeApplicationPackage)((0, progress_customize_js_1.baseApp)()),
            to: revision,
            storage: [],
        });
    };
    const field = preview(true), record = preview(false);
    strict_1.default.notEqual(field.renderedDigest, record.renderedDigest, 'a stored quantity and a counted type had the same approval');
    strict_1.default.ok(field.text.includes('the source field “Shipment”'), field.text);
    strict_1.default.ok(record.text.includes('the net quantity from “Shipment”'), record.text);
});
(0, node_test_1.default)('owner line progress keeps quoted contributor names distinct from subtraction', () => {
    const members = (0, progress_customize_js_1.ownerChain)()[0].patches;
    // A single legal record name can itself contain both delimiters and "minus".
    // Keep the three contributors identical on either side of the comparison.
    const extra = (0, progress_customize_js_1.ownerChain)({
        ...progress_chain_js_1.SALES_CHAIN,
        receive: 'Shipment minus Customer return',
    })[0].patches.slice(2, 6);
    const header = extra[0];
    strict_1.default.ok('label' in header);
    header.label = 'Shipment” minus “Customer return';
    const shared = {
        kind: 'changeSet',
        patches: [...members.slice(0, 10), ...extra],
    };
    const before = (0, progress_customize_js_1.configure)([shared]);
    strict_1.default.equal(before.status, 'applied');
    const parent = (0, line_totals_fixture_js_1.compileRental)(before.authored, before.permissionBindings);
    strict_1.default.equal(parent.status, 'compiled');
    const preview = (single) => {
        const invoice = structuredClone(members.slice(10));
        const action = invoice[3];
        strict_1.default.ok('progress' in action && action.progress);
        if (single) {
            action.progress.cap = {
                kind: 'net',
                from: app('entity', 'custom_shipment_minus_customer_return'),
            };
        }
        const result = (0, progress_customize_js_1.configure)([shared, { kind: 'changeSet', patches: invoice }]);
        strict_1.default.equal(result.status, 'applied');
        const compiled = (0, line_totals_fixture_js_1.compileRental)(result.authored, result.permissionBindings, parent);
        strict_1.default.equal(compiled.status, 'compiled');
        const diff = (0, index_js_1.diffCompiledReleases)(parent, compiled);
        return (0, index_js_3.renderReleaseDiff)({
            diff,
            from: (0, index_js_2.normalizeApplicationPackage)(before.authored),
            to: (0, index_js_2.normalizeApplicationPackage)(result.authored),
            storage: [],
        });
    };
    const single = preview(true);
    const subtraction = preview(false);
    strict_1.default.notEqual(single.renderedDigest, subtraction.renderedDigest, 'one contributor had the same approval as a subtraction');
    strict_1.default.ok(single.text.includes('the net quantity from “Shipment”” minus ““Customer return”'));
    strict_1.default.ok(subtraction.text.includes('the net quantity from “Shipment” minus “Customer return”'));
});
(0, node_test_1.default)('fractional plan quantities bind the original line as the progress cap for either direction', () => {
    for (const [names, direction] of [
        [progress_chain_js_1.SALES_CHAIN, 'demand'],
        [progress_chain_js_1.FABRICATOR_CHAIN, 'supply'],
    ]) {
        const app = (0, progress_customize_js_1.baseApp)();
        const change = (0, index_js_3.draftLinkedDocument)(app, 'northstar.app:entity.location', names.source, 'exactDecimal', {
            linesLabel: 'Entries',
            valueLabel: 'Hours',
            columns: [{ label: 'Unit', format: 'shortCode' }],
            reference: { target: 'northstar.app:entity.item', label: 'Product' },
            headerReference: {
                target: 'northstar.app:entity.party',
                label: 'Account',
            },
            stock: direction,
        });
        strict_1.default.ok(change, 'the Builder could not plan a fractional quantity');
        const saved = (0, index_js_3.preparePatchForRecording)(index_js_3.CustomizationPatchSchema.parse(change));
        strict_1.default.ok(saved.kind === 'changeSet');
        const lines = saved.patches[2];
        strict_1.default.ok(lines?.kind === 'addLineTable');
        strict_1.default.deepEqual(lines.fields[1], {
            label: 'Hours',
            type: 'exactDecimal',
            precision: 29,
            scale: 9,
            required: true,
        }, 'the fractional quantity lost its required precision');
        strict_1.default.ok((0, index_js_3.matchesLinkedDocument)(app, saved), 'the fractional plan did not replay');
        const altered = structuredClone(saved);
        const edited = altered.patches[2];
        strict_1.default.ok(edited?.kind === 'addLineTable');
        Object.assign(edited.fields[1], { scale: 8 });
        strict_1.default.equal((0, index_js_3.matchesLinkedDocument)(app, altered), false, 'a different scale replayed as the same choice');
        // Keep the downstream receipt or shipment and all reductions unchanged.
        const [first, ...rest] = (0, progress_customize_js_1.ownerChain)(names);
        const result = (0, progress_customize_js_1.configure)([
            saved,
            { ...first, patches: first.patches.slice(2) },
            ...rest,
        ]);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result).slice(0, 650));
        const revision = (0, index_js_2.normalizeApplicationPackage)(result.authored);
        const binding = (0, index_js_2.bindProgress)(revision);
        strict_1.default.equal(binding.status, 'bound', JSON.stringify(binding.status === 'bound' ? null : binding));
        const source = (0, progress_chain_js_1.local)(names.source);
        const firstAction = binding.operations.get('northstar.app:operation.' + (0, progress_chain_js_1.local)(names.receive) + '_action_issue');
        strict_1.default.ok(firstAction?.action === 'apply');
        const cap = firstAction.links.find((pair) => pair.measure.id === 'northstar.app:measure.' + (0, progress_chain_js_1.local)(names.receive))?.measure;
        strict_1.default.equal(cap?.sourceLineType, 'northstar.app:entity.' + source + '_lines');
        strict_1.default.equal(cap?.unitField, 'northstar.app:field.' + source + '_lines_unit');
        strict_1.default.deepEqual(cap?.cap, {
            kind: 'storedField',
            fieldId: 'northstar.app:field.' + source + '_lines_hours',
        });
    }
});
(0, node_test_1.default)('a signed-in plan replays the complete progress record and the original cap', () => {
    const base = (0, progress_customize_js_1.baseApp)();
    const document = {
        linesLabel: 'Items',
        valueLabel: 'Units',
        stock: 'supply',
        columns: [{ label: 'Alternate', format: 'exactDecimal' }],
        reference: { target: 'northstar.app:entity.item', label: 'Material' },
        progressLabel: 'Intake',
    };
    const build = (choice) => (0, index_js_3.draftLinkedDocument)(base, 'northstar.app:entity.location', 'Supplies', 'exactDecimal', choice);
    strict_1.default.equal(build({ ...document, stock: true }), null, 'an issue cannot also create a progress plan');
    strict_1.default.equal(build({ linesLabel: 'Lines', valueLabel: 'Units', progressLabel: 'Extra' }), null);
    const saved = (0, index_js_3.preparePatchForRecording)(index_js_3.CustomizationPatchSchema.parse(build(document)));
    strict_1.default.ok(saved.kind === 'changeSet');
    strict_1.default.ok((0, index_js_3.matchesLinkedDocument)(base, saved), 'the generated progress option did not replay');
    const progress = saved.patches.at(-1);
    strict_1.default.ok(progress?.kind === 'declareLifecycle' &&
        progress.progress?.cap.kind === 'stored');
    strict_1.default.equal(progress.progress.cap.quantity, 'northstar.app:field.custom_supplies_lines_units', 'the progress cap lost its planned quantity');
    strict_1.default.equal(progress.progress.cap.unit, 'northstar.app:field.custom_supplies_lines_unit');
    strict_1.default.equal(progress.progress.sourceLink, 'northstar.app:relation.custom_intake_lines_origin');
    const wrong = {
        ...progress,
        progress: {
            ...progress.progress,
            cap: {
                ...progress.progress.cap,
                quantity: 'northstar.app:field.custom_supplies_lines_alternate',
            },
        },
    };
    strict_1.default.equal((0, index_js_3.matchesLinkedDocument)(base, {
        ...saved,
        patches: [...saved.patches.slice(0, -1), wrong],
    }), false, 'a substituted progress cap replayed');
    const extra = (0, progress_customize_js_1.configure)([saved]);
    strict_1.default.equal(extra.status, 'applied');
});
