"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_fill_js_1 = require("../../packages/canonical-model/src/line-fill.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const measured_entry_fixture_js_1 = require("../helpers/measured-entry-fixture.js");
(0, node_test_1.default)('line fill rounds exactly once and preserves large and signed operands', () => {
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('2.50', '9', '4', 2), '5.63');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('-2.50', '9', '4', 2), '-5.63');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('9007199254740993', '9', '3', 0), '27021597764222979');
    strict_1.default.equal((0, line_fill_js_1.scaledLineValue)('0', '9', '4', 2), '0');
    for (const absent of [null, undefined, ''])
        strict_1.default.throws(() => (0, line_fill_js_1.scaledLineValue)(absent, '9', '4', 2), /missingOperand/u);
    for (const batch of ['0', '-1'])
        strict_1.default.throws(() => (0, line_fill_js_1.scaledLineValue)('1', '9', batch, 2), /nonpositiveBatch/u);
});
(0, node_test_1.default)('line fill refuses a nonzero result rounded to zero', () => {
    strict_1.default.throws(() => (0, line_fill_js_1.scaledLineValue)('0.01', '1', '4', 2), /lineFill.roundsToZero/u, 'a nonzero component disappeared');
});
(0, node_test_1.default)('line fill requires compatible units on the two scale operands', () => {
    for (const units of [
        { target: 'each', batch: 'dozen' },
        { target: 'each' },
        { batch: 'dozen' },
    ]) {
        const { authored, bindings } = (0, line_fill_fixture_js_1.fillFixture)(false, units);
        const result = (0, line_totals_fixture_js_1.compileRental)(authored, bindings);
        strict_1.default.ok(result.status !== 'compiled', 'incompatible scale operands compiled');
        strict_1.default.ok(result.diagnostics.some((d) => d.rule === 'lineFill.incompatibleUnit'));
    }
    const { authored, bindings } = (0, line_fill_fixture_js_1.fillFixture)(false, {
        target: 'each',
        batch: 'each',
    });
    strict_1.default.equal((0, line_totals_fixture_js_1.compileRental)(authored, bindings).status, 'compiled');
    delete authored.lineFills[0].scale.sourceBatchField;
    strict_1.default.equal((0, line_totals_fixture_js_1.compileRental)(authored, bindings).status, 'compiled');
});
(0, node_test_1.default)('line fill compiles on company and tenant shared sources and preserves absent bytes', () => {
    for (const shared of [false, true]) {
        const { authored, bindings } = (0, line_fill_fixture_js_1.fillFixture)(shared);
        const release = (0, line_totals_fixture_js_1.compileRental)((0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)(authored)), bindings);
        strict_1.default.ok(release.status === 'compiled', JSON.stringify(release.status === 'compiled' ? [] : release.diagnostics));
        const op = release.bundle.releaseManifest.projections.find((p) => p.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
        strict_1.default.equal(op.requiredRuntimeCapability.minimumVersion, line_fill_js_1.LINE_FILL_OPERATION_READER);
    }
});
(0, node_test_1.default)('line fill refuses a target line whose price is resolved', () => {
    const { authored, bindings } = (0, line_fill_fixture_js_1.fillFixture)();
    const sheetLine = (0, line_fill_fixture_js_1.id)('entity', 'sheet_lines');
    const price = structuredClone(authored.resolvedValues[0]);
    let orderKey = 10 +
        Math.max(...authored.fields
            .filter((candidate) => candidate.entity.targetId === sheetLine)
            .map((candidate) => candidate.orderKey));
    const copyField = (sourceId, local) => {
        const source = authored.fields.find((candidate) => candidate.fieldId === sourceId);
        const target = (0, line_fill_fixture_js_1.field)('sheet_lines_' + local);
        authored.fields.push({
            ...source,
            entity: { ...source.entity, targetId: sheetLine },
            fieldId: target,
            orderKey: orderKey++,
        });
        return target;
    };
    // Use the shipped resolver's price sources and declare its outputs on the
    // existing fill fixture. With the refusal removed, the fill lowers a direct
    // copy into the price field instead of running that resolver.
    price.entityId = sheetLine;
    price.parentRelationId = line_fill_fixture_js_1.fill.targetLines;
    price.fieldId = copyField(price.fieldId, 'price');
    price.basisFieldId = copyField(price.basisFieldId, 'basis');
    price.actorFieldId = copyField(price.actorFieldId, 'actor');
    price.sourceRowFieldId = copyField(price.sourceRowFieldId, 'source_row');
    price.referenceValueFieldId = copyField(price.referenceValueFieldId, 'reference_price');
    price.tableFieldId = copyField(price.tableFieldId, 'price_list');
    price.referenceFieldId = copyField(price.referenceFieldId, 'item');
    price.sourceByHeader.headerFieldId = (0, line_fill_fixture_js_1.field)('sheet_name');
    price.tiers.tables.assignment.headerFieldId = (0, line_fill_fixture_js_1.field)('sheet_name');
    for (const match of price.tiers.tables.match) {
        if (match.headerFieldId)
            match.headerFieldId = (0, line_fill_fixture_js_1.field)('sheet_name');
        delete match.allowedValues;
    }
    price.tiers.rows.quantityFieldId = (0, line_fill_fixture_js_1.field)('sheet_lines_amount');
    delete price.selectionPolicy;
    authored.resolvedValues.push(price);
    authored.lineFills[0].map.push({
        from: (0, line_fill_fixture_js_1.field)('pattern_lines_amount'),
        to: price.fieldId,
        scaled: false,
    });
    const result = (0, line_totals_fixture_js_1.compileRental)(authored, bindings);
    strict_1.default.ok(result.status !== 'compiled', 'line fill admitted a hand-copied resolved price');
    strict_1.default.ok(result.diagnostics.some((d) => d.rule === 'lineFill.resolvedPriceTarget'), JSON.stringify(result.diagnostics));
});
(0, node_test_1.default)('omitting lineFills reproduces every committed application lineage byte', () => {
    (0, node_child_process_1.execFileSync)(process.execPath, ['--import', 'tsx', 'apps/web/scripts/compile-app-release.ts', '--check'], { stdio: 'pipe' });
});
(0, node_test_1.default)('line fill refuses wrong owners, scaled text, incompatible links, monetary, tax, total, derived and frozen targets', () => {
    const { authored } = (0, line_fill_fixture_js_1.fillFixture)();
    const definition = index_js_1.VersionedAuthoredApplicationPackageSchema.parse(authored);
    strict_1.default.ok(definition.languageVersion === 'v6');
    const normalized = (0, index_js_1.normalizeApplicationPackage)(definition);
    const rejected = (change, why) => {
        const pkg = structuredClone(normalized);
        change(pkg, pkg.lineFills[0]);
        strict_1.default.throws(() => (0, line_fill_js_1.lineFillOperations)(pkg), why);
    };
    rejected((_, f) => {
        f.targetLines = f.sourceLines;
    }, /invalidLineRelation/u);
    rejected((_, f) => {
        f.map[1].scaled = true;
    }, /incompatibleField/u);
    rejected((_, f) => {
        f.map[0].from = f.sourceLink;
    }, /incompatibleLink/u);
    rejected((pkg, f) => {
        const link = pkg.relations.find((r) => r.relationId === f.sourceLink);
        const sourceLine = pkg.relations.find((r) => r.relationId === f.sourceLines);
        const targetLine = pkg.relations.find((r) => r.relationId === f.targetLines);
        const [a, b] = [structuredClone(link), structuredClone(link)];
        a.relationId = schemas_js_1.CanonicalIdSchema.parse((0, line_fill_fixture_js_1.id)('relation', 'source_reference'));
        b.relationId = schemas_js_1.CanonicalIdSchema.parse((0, line_fill_fixture_js_1.id)('relation', 'target_reference'));
        a.sourceEntity = sourceLine.sourceEntity;
        b.sourceEntity = targetLine.sourceEntity;
        b.targetEntity = targetLine.targetEntity;
        pkg.relations.push(a, b);
        f.map[0] = { from: a.relationId, to: b.relationId, scaled: false };
    }, /incompatibleLink/u);
    rejected((pkg, f) => {
        pkg.fields.find((x) => x.fieldId === f.map[2].to).fieldType = {
            kind: 'moneyFieldType',
        };
    }, /unwritableTarget/u);
    rejected((pkg, f) => {
        pkg.documentTaxes = [{ lineTaxCodeFieldId: f.map[1].to }];
    }, /unwritableTarget/u);
    // SALES-TAX-T4A: a reason is a person's own, and a place decides the tax.
    for (const key of ['lineReasonFieldId', 'placeFieldId'])
        rejected((pkg, f) => {
            pkg.documentTaxes = [{ rules: { [key]: f.map[1].to } }];
        }, /unwritableTarget/u);
    rejected((pkg, f) => {
        pkg.rollups = [{ fieldId: f.map[2].to }];
    }, /unwritableTarget/u);
    rejected((pkg, f) => {
        pkg.derivedDecimals = [{ fieldId: f.map[2].to }];
    }, /unwritableTarget/u);
    rejected((pkg, f) => {
        pkg.operations[0].documentPosting = {
            header: { entity: line_fill_fixture_js_1.fill.targetEntity },
            lines: { relation: line_fill_fixture_js_1.fill.targetLines },
        };
        f.allowedStates = [(0, line_fill_fixture_js_1.id)('state', 'sheet_closed')];
    }, /frozenState/u);
    rejected((_, f) => {
        f.scale.targetQuantityField = (0, line_fill_fixture_js_1.field)('sheet_name');
    }, /invalidScale/u);
});
(0, node_test_1.default)('line fill refuses to copy a kg quantity into an each line', () => {
    const { authored, bindings } = (0, measured_entry_fixture_js_1.measuredLineFillFixture)([
        { entity: 'pattern_lines', quantity: 'Amount', unit: 'kg' },
        { entity: 'sheet_lines', quantity: 'Amount', unit: 'each' },
    ]);
    authored.lineFills[0].map[2].scaled = false;
    const entries = authored.quantityEntries;
    for (const quantityEntries of [
        entries,
        entries.slice(0, 1),
        entries.slice(1),
    ]) {
        const result = (0, line_totals_fixture_js_1.compileRental)({ ...authored, quantityEntries }, bindings);
        strict_1.default.notEqual(result.status, 'compiled', 'a kg quantity could copy into an each line');
        strict_1.default.ok(result.status !== 'compiled' &&
            result.diagnostics.some((d) => d.rule === 'lineFill.measuredMapping'), JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics));
    }
    delete authored.lineFills;
    strict_1.default.equal((0, line_totals_fixture_js_1.compileRental)(authored, bindings).status, 'compiled');
});
(0, node_test_1.default)('line fill refuses both measured scale operands', () => {
    for (const operand of [
        { entity: 'sheet', quantity: 'Ordered', unit: 'each' },
        { entity: 'pattern', quantity: 'Batch', unit: 'kg' },
    ]) {
        const { authored, bindings } = (0, measured_entry_fixture_js_1.measuredLineFillFixture)([operand]);
        const result = (0, line_totals_fixture_js_1.compileRental)(authored, bindings);
        strict_1.default.ok(result.status !== 'compiled' &&
            result.diagnostics.some((d) => d.rule === 'lineFill.measuredScaleOperand'), JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics));
    }
});
