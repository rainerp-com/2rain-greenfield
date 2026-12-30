"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOM-3a: "Lines can contain another list" (`declareStructure`,
 * `docs/design-notes/BOM-PLANNING.md` §4; design read amendments 8-10).
 *
 * - The member puts the `structure/v1` binding on the lines' create and
 *   compiles; the release check and the gateway refuse a malformed or moved
 *   binding; a release that declares one asks for operation rung 117.
 * - Apply refusals in plain words; the roll-up waits for BOM-3b.
 * - Pure TypeScript O1 on 200 random graphs: the runtime's exact carry and
 *   single rounding equal the oracle's reduced fractions.
 *
 * A parts list is a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const structure_js_1 = require("../../packages/customization/src/apply/structure.js");
const structure_js_2 = require("../../packages/customization/src/structure.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const structure_js_3 = require("../../packages/canonical-model/src/structure.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const structure_fixture_js_1 = require("../helpers/structure-fixture.js");
const bom_oracle_js_1 = require("../helpers/bom-oracle.js");
const applied = (chain) => {
    const result = (0, line_stock_fixture_js_1.applyChain)(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
};
const refusal = (chain) => {
    const result = (0, line_stock_fixture_js_1.applyChain)(chain);
    return `${String(result.code ?? result.status)}: ${String(result.message ?? '')}`;
};
const operations = (a) => (a.operations ?? []);
const code = 'CUSTOMIZE_STRUCTURE_INVALID: ';
(0, node_test_1.default)('the member puts the binding on the lines create, and nowhere else', () => {
    const a = applied([(0, structure_fixture_js_1.listChange)(), (0, structure_fixture_js_1.structureMember)()]);
    const carrying = operations(a).filter((o) => o.structure !== undefined);
    strict_1.default.deepEqual(carrying.map((o) => o.operationId), [structure_fixture_js_1.LINE_CREATE]);
    strict_1.default.deepEqual(carrying[0].structure, {
        bindingVersion: 'structure/v1',
        entity: structure_fixture_js_1.LIST,
        lineEntity: structure_fixture_js_1.LINES,
        lines: structure_fixture_js_1.PARENT,
        child: structure_fixture_js_1.CHILD,
        title: (0, structure_fixture_js_1.fld)('parts_list_name'),
        quantity: structure_fixture_js_1.QTY,
        batch: (0, structure_fixture_js_1.fld)('parts_list_makes'),
        item: (0, structure_fixture_js_1.rel)('parts_list_lines_item'),
        makes: (0, structure_fixture_js_1.rel)('parts_list_makes_item'),
    });
    strict_1.default.equal((0, structure_js_3.structureDeclarationProblem)(a), null);
    // The drafter's shape names no lines table: the child link's is used.
    const { lines: _lines, ...drafted } = (0, structure_fixture_js_1.structureMember)();
    void _lines;
    strict_1.default.deepEqual(operations(applied([(0, structure_fixture_js_1.listChange)(), drafted])).find((o) => o.operationId === structure_fixture_js_1.LINE_CREATE).structure, carrying[0].structure);
    strict_1.default.deepEqual((0, document_posting_engines_js_1.postingOperationReaderFloors)(a).at(-1), structure_js_3.STRUCTURE_OPERATION_READER, 'a release declaring a structure does not ask for its reader rung');
    const sentences = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: applied([(0, structure_fixture_js_1.listChange)()]),
        to: a,
        storage: [],
    }).lines.join('\n');
    strict_1.default.match(sentences, /A line of "Parts list" may name another Parts list; "Qty" says how many\. A Parts list can never contain itself/u);
});
(0, node_test_1.default)('the parts list with nested lines compiles in the isolated worker', async () => {
    const chain = [(0, structure_fixture_js_1.listChange)(), (0, structure_fixture_js_1.structureMember)()].map(line_stock_fixture_js_1.parse);
    const result = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.base)(),
        chain: chain.map((patch) => (0, index_js_1.preparePatchForRecording)(patch)),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 2000));
});
(0, node_test_1.default)('apply refuses in plain words', () => {
    const cases = [
        [
            { recordType: 'northstar.app:entity.item' },
            structure_js_1.STRUCTURE_APPLY_SENTENCES.notCompanyOwned,
        ],
        [{ recordType: structure_fixture_js_1.LINES }, structure_js_1.STRUCTURE_APPLY_SENTENCES.isLineTable],
        [{ lines: (0, structure_fixture_js_1.rel)('parts_list_lines_item') }, structure_js_1.STRUCTURE_APPLY_SENTENCES.lines],
        [
            { child: (0, structure_fixture_js_1.rel)('parts_list_lines_item') },
            structure_js_1.STRUCTURE_APPLY_SENTENCES.child('Parts list'),
        ],
        [
            { quantity: (0, structure_fixture_js_1.fld)('parts_list_lines_description') },
            structure_js_1.STRUCTURE_APPLY_SENTENCES.quantity,
        ],
        [{ batch: (0, structure_fixture_js_1.fld)('parts_list_name') }, structure_js_1.STRUCTURE_APPLY_SENTENCES.batch],
        [{ item: structure_fixture_js_1.CHILD }, structure_js_1.STRUCTURE_APPLY_SENTENCES.item],
        [{ makes: (0, structure_fixture_js_1.rel)('parts_list_lines_item') }, structure_js_1.STRUCTURE_APPLY_SENTENCES.makes],
        [
            { isDefault: (0, structure_fixture_js_1.fld)('parts_list_makes') },
            structure_js_1.STRUCTURE_APPLY_SENTENCES.isDefault,
        ],
        [{ explode: structure_fixture_js_1.QTY }, structure_js_1.STRUCTURE_APPLY_SENTENCES.explode],
        [
            { rollUp: [{ label: 'Cost', leaf: { lineField: structure_fixture_js_1.QTY } }] },
            structure_js_1.STRUCTURE_APPLY_SENTENCES.rollUpLater,
        ],
    ];
    for (const [overrides, sentence] of cases)
        strict_1.default.equal(refusal([(0, structure_fixture_js_1.listChange)(), (0, structure_fixture_js_1.structureMember)(overrides)]), code + sentence, JSON.stringify(overrides));
});
(0, node_test_1.default)('declared again, the member replaces the structure on the same create (fix round, finding 2)', () => {
    const first = applied([
        (0, structure_fixture_js_1.listChange)(),
        (0, structure_fixture_js_1.structureMember)({ item: undefined, makes: undefined }),
    ]);
    const before = operations(first).find((o) => o.structure !== undefined);
    strict_1.default.equal(before.structure.makes, undefined, 'first: no "makes" link');
    const twice = (0, line_stock_fixture_js_1.applyChain)([
        (0, structure_fixture_js_1.listChange)(),
        (0, structure_fixture_js_1.structureMember)({ item: undefined, makes: undefined }),
        (0, structure_fixture_js_1.structureMember)(),
    ]);
    strict_1.default.equal(twice.status, 'applied', 'declared again, the member was refused');
    const after = twice.authored;
    const bound = operations(after).filter((o) => o.structure !== undefined);
    strict_1.default.equal(bound.length, 1, 'one structure on the lines create');
    strict_1.default.equal(bound[0].operationId, structure_fixture_js_1.LINE_CREATE);
    strict_1.default.equal(bound[0].structure.makes, (0, structure_fixture_js_1.rel)('parts_list_makes_item'), 'redeclare did not replace the binding');
    strict_1.default.equal((0, structure_js_3.structureDeclarationProblem)(after), null);
});
(0, node_test_1.default)('the release check refuses a binding that is malformed, moved or names the wrong owners', () => {
    const a = applied([(0, structure_fixture_js_1.listChange)(), (0, structure_fixture_js_1.structureMember)()]);
    const op = operations(a).find((o) => o.operationId === structure_fixture_js_1.LINE_CREATE);
    const binding = op.structure;
    const variant = (change) => {
        const copy = structuredClone(a);
        change(copy);
        return (0, structure_js_3.structureDeclarationProblem)(copy)?.reason;
    };
    const onCreate = (copy) => operations(copy).find((o) => o.operationId === structure_fixture_js_1.LINE_CREATE);
    strict_1.default.equal(variant((c) => (onCreate(c).structure.child = structure_fixture_js_1.PARENT)), 'structure.child');
    strict_1.default.equal(variant((c) => (onCreate(c).structure.quantity = (0, structure_fixture_js_1.fld)('parts_list_lines_description'))), 'structure.quantity');
    strict_1.default.equal(variant((c) => (onCreate(c).structure.extra = 1)), 'structure.shape');
    strict_1.default.equal(variant((c) => {
        delete onCreate(c).structure;
        operations(c).find((o) => o.operationId === structure_fixture_js_1.LINE_CREATE.replace('_create', '_update')).structure = binding;
    }), 'structure.operation');
    // The executing catalog must carry exactly the declared bindings.
    const catalog = {
        operations: [{ ...op, structure: { ...binding, title: structure_fixture_js_1.QTY } }],
    };
    strict_1.default.notDeepEqual((0, structure_js_3.structureCatalogTerms)(a), (0, structure_js_3.structureCatalogTerms)(catalog));
});
(0, node_test_1.default)('O1 (pure TypeScript, 200 random graphs): the exact carry, rounded once, equals the oracle', () => {
    const random = (0, bom_oracle_js_1.seeded)(7);
    for (let g = 0; g < 200; g += 1) {
        const { graph, root } = (0, bom_oracle_js_1.randomDag)(random, {
            nodes: 30,
            depth: 8,
            id: (i) => `n${String(i)}`,
        });
        const quantity = String(1 + Math.floor(random() * 50));
        const rows = (0, bom_oracle_js_1.oracleExplode)(graph, root, quantity);
        strict_1.default.ok(Math.max(...rows.map((r) => r.level)) <= 8, `graph ${g}`);
        // The runtime's carry: numerator = Π quantities, denominator = Π
        // batches (as numeric text from SQL), times the asked quantity, then
        // one rounding to the quantity's places + 4.
        const carry = (path, lineId) => {
            let num = (0, structure_js_3.decimalFraction)('1');
            let den = (0, structure_js_3.decimalFraction)('1');
            for (let i = 0; i < path.length; i += 1) {
                const list = graph.get(path[i]);
                const line = i + 1 < path.length
                    ? list.lines.find((l) => l.child === path[i + 1])
                    : list.lines.find((l) => l.id === lineId);
                const q = (0, structure_js_3.decimalFraction)(line.qty);
                const b = (0, structure_js_3.decimalFraction)(list.batch ?? '1');
                num = { n: num.n * q.n, d: num.d * q.d };
                den = { n: den.n * b.n, d: den.d * b.d };
            }
            const asked = (0, structure_js_3.decimalFraction)(quantity);
            return (0, structure_js_3.roundedDecimal)(num.n * den.d * asked.n, num.d * den.n * asked.d, 7);
        };
        for (const row of rows) {
            // Paths with repeated sub-lists choose the first matching line; skip
            // rows whose path is ambiguous (two lines naming the same child).
            const ambiguous = row.path.some((id, i) => i + 1 < row.path.length &&
                graph.get(id).lines.filter((l) => l.child === row.path[i + 1])
                    .length > 1);
            if (ambiguous)
                continue;
            strict_1.default.equal(carry(row.path, row.lineId), row.extended.round(7), `graph ${g} line ${row.lineId}`);
        }
    }
});
(0, node_test_1.default)('rounding is once and half away from zero: 3 × 1/3 is 1, not 0.99…', () => {
    const third = (0, structure_js_3.decimalFraction)('1');
    strict_1.default.equal((0, structure_js_3.roundedDecimal)(third.n * 3n, third.d * 3n, 7), '1');
    strict_1.default.equal((0, structure_js_3.roundedDecimal)(2n, 3n, 2), '0.67');
    strict_1.default.equal((0, structure_js_3.roundedDecimal)(-2n, 3n, 2), '-0.67');
    strict_1.default.equal((0, structure_js_3.roundedDecimal)(1n, 8n, 2), '0.13');
    strict_1.default.equal(new bom_oracle_js_1.Fraction(1n, 8n).round(2), '0.13');
});
(0, node_test_1.default)('the Customize screen offers the form, and the form drafts a member that applies', async () => {
    const authored = applied([(0, structure_fixture_js_1.listChange)()]);
    const offered = (0, structure_js_2.structureTargets)(authored);
    strict_1.default.deepEqual(offered.map((t) => [t.entityId, t.children, t.quantities.map((q) => q.id)]), [[structure_fixture_js_1.LIST, [{ id: structure_fixture_js_1.CHILD, label: 'Sub list' }], [structure_fixture_js_1.QTY]]]);
    strict_1.default.deepEqual(offered[0].makes, [{ id: (0, structure_fixture_js_1.rel)('parts_list_makes_item'), label: 'Makes item' }], 'the form offers what the list makes');
    const service = {
        targets: () => Promise.resolve({
            choiceFields: [],
            lists: [],
            recordTypes: [],
            structures: offered,
        }),
    };
    const page = await (0, customize_screen_js_1.renderCustomizeScreen)(service, `http://local/?customize&structure=${encodeURIComponent(structure_fixture_js_1.LIST)}`, null);
    strict_1.default.match(page.html, /data-customize-form="structure"/u);
    strict_1.default.match(page.html, /The line names another Parts list in/u);
    strict_1.default.match(page.html, /<select name="makes">/u);
    strict_1.default.match(page.html, /<select name="explode">/u);
    const member = (0, customize_screen_js_1.patchFromForm)({
        action: 'draft',
        kind: 'declareStructure',
        entity: structure_fixture_js_1.LIST,
        lines: structure_fixture_js_1.PARENT,
        child: structure_fixture_js_1.CHILD,
        quantity: structure_fixture_js_1.QTY,
        batch: (0, structure_fixture_js_1.fld)('parts_list_makes'),
        item: (0, structure_fixture_js_1.rel)('parts_list_lines_item'),
        makes: (0, structure_fixture_js_1.rel)('parts_list_makes_item'),
        explode: '',
    });
    const after = applied([(0, structure_fixture_js_1.listChange)(), member]);
    const bound = operations(after).filter((o) => o.structure !== undefined);
    strict_1.default.equal(bound.length, 1);
    strict_1.default.equal(bound[0].structure.makes, (0, structure_fixture_js_1.rel)('parts_list_makes_item'), 'the form-built structure has no "makes" link');
    strict_1.default.equal(bound[0].structure.item, (0, structure_fixture_js_1.rel)('parts_list_lines_item'));
    // Declared: still offered, starting from what is in force, so it can change.
    const again = (0, structure_js_2.structureTargets)(after);
    strict_1.default.equal(again[0].current?.makes, (0, structure_fixture_js_1.rel)('parts_list_makes_item'));
    const page2 = await (0, customize_screen_js_1.renderCustomizeScreen)({
        targets: () => Promise.resolve({
            choiceFields: [],
            lists: [],
            recordTypes: [],
            structures: again,
        }),
    }, `http://local/?customize&structure=${encodeURIComponent(structure_fixture_js_1.LIST)}`, null);
    strict_1.default.match(page2.html, /Drafting here replaces what they say/u);
    strict_1.default.match(page2.html, /<option value="[^"]*parts_list_makes_item" selected>/u);
});
