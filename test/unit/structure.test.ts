/**
 * BOM-3a: "Lines can contain another list" (`declareStructure`,
 * `docs/design-notes/BOM-PLANNING.md` §4; design read amendments 8-10).
 *
 * - The member puts the `structure/v1` binding on the lines' create and
 *   compiles; the release check and the gateway refuse a malformed or moved
 *   binding; a release that declares one asks for operation rung 109.
 * - Apply refusals in plain words; the roll-up waits for BOM-3b.
 * - Pure TypeScript O1 on 200 random graphs: the runtime's exact carry and
 *   single rounding equal the oracle's reduced fractions.
 *
 * A parts list is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compileInSandbox,
  preparePatchForRecording,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import { STRUCTURE_APPLY_SENTENCES } from '../../packages/customization/src/apply/structure.js';
import { structureTargets } from '../../packages/customization/src/structure.js';
import {
  patchFromForm,
  renderCustomizeScreen,
} from '../../apps/web/src/customize-screen.js';
import {
  STRUCTURE_OPERATION_READER,
  decimalFraction,
  roundedDecimal,
  structureCatalogTerms,
  structureDeclarationProblem,
} from '../../packages/canonical-model/src/structure.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  acknowledgement,
  applyChain,
  base,
  parse,
  serializeRelease,
  tip,
  type Authored,
} from '../helpers/line-stock-fixture.js';
import {
  CHILD,
  LINE_CREATE,
  LINES,
  LIST,
  PARENT,
  QTY,
  fld,
  listChange,
  rel,
  structureMember,
} from '../helpers/structure-fixture.js';
import {
  Fraction,
  oracleExplode,
  randomDag,
  seeded,
} from '../helpers/bom-oracle.js';

type Row = Record<string, unknown>;
const applied = (chain: readonly unknown[]): Authored => {
  const result = applyChain(chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Authored }).authored;
};
const refusal = (chain: readonly unknown[]) => {
  const result = applyChain(chain) as {
    status: string;
    code?: string;
    message?: string;
  };
  return `${String(result.code ?? result.status)}: ${String(result.message ?? '')}`;
};
const operations = (a: Authored) => (a.operations ?? []) as Row[];
const code = 'CUSTOMIZE_STRUCTURE_INVALID: ';

test('the member puts the binding on the lines create, and nowhere else', () => {
  const a = applied([listChange(), structureMember()]);
  const carrying = operations(a).filter((o) => o.structure !== undefined);
  assert.deepEqual(
    carrying.map((o) => o.operationId),
    [LINE_CREATE],
  );
  assert.deepEqual(carrying[0]!.structure, {
    bindingVersion: 'structure/v1',
    entity: LIST,
    lineEntity: LINES,
    lines: PARENT,
    child: CHILD,
    title: fld('parts_list_name'),
    quantity: QTY,
    batch: fld('parts_list_makes'),
    item: rel('parts_list_lines_item'),
    makes: rel('parts_list_makes_item'),
  });
  assert.equal(structureDeclarationProblem(a), null);
  // The drafter's shape names no lines table: the child link's is used.
  const { lines: _lines, ...drafted } = structureMember();
  void _lines;
  assert.deepEqual(
    operations(applied([listChange(), drafted])).find(
      (o) => o.operationId === LINE_CREATE,
    )!.structure,
    carrying[0]!.structure,
  );
  assert.deepEqual(
    postingOperationReaderFloors(a).at(-1),
    STRUCTURE_OPERATION_READER,
    'a release declaring a structure does not ask for its reader rung',
  );
  const sentences = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: applied([listChange()]) as never,
    to: a as never,
    storage: [],
  }).lines.join('\n');
  assert.match(
    sentences,
    /A line of "Parts list" may name another Parts list; "Qty" says how many\. A Parts list can never contain itself/u,
  );
});

test('the parts list with nested lines compiles in the isolated worker', async () => {
  const chain = [listChange(), structureMember()].map(parse);
  const result = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: chain.map((patch) => preparePatchForRecording(patch)),
    tip: serializeRelease(tip()),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 2000),
  );
});

test('apply refuses in plain words', () => {
  const cases: [Record<string, unknown>, string][] = [
    [
      { recordType: 'northstar.app:entity.item' },
      STRUCTURE_APPLY_SENTENCES.notCompanyOwned,
    ],
    [{ recordType: LINES }, STRUCTURE_APPLY_SENTENCES.isLineTable],
    [{ lines: rel('parts_list_lines_item') }, STRUCTURE_APPLY_SENTENCES.lines],
    [
      { child: rel('parts_list_lines_item') },
      STRUCTURE_APPLY_SENTENCES.child('Parts list'),
    ],
    [
      { quantity: fld('parts_list_lines_description') },
      STRUCTURE_APPLY_SENTENCES.quantity,
    ],
    [{ batch: fld('parts_list_name') }, STRUCTURE_APPLY_SENTENCES.batch],
    [{ item: CHILD }, STRUCTURE_APPLY_SENTENCES.item],
    [{ makes: rel('parts_list_lines_item') }, STRUCTURE_APPLY_SENTENCES.makes],
    [
      { isDefault: fld('parts_list_makes') },
      STRUCTURE_APPLY_SENTENCES.isDefault,
    ],
    [{ explode: QTY }, STRUCTURE_APPLY_SENTENCES.explode],
    [
      { rollUp: [{ label: 'Cost', leaf: { lineField: QTY } }] },
      STRUCTURE_APPLY_SENTENCES.rollUpLater,
    ],
  ];
  for (const [overrides, sentence] of cases)
    assert.equal(
      refusal([listChange(), structureMember(overrides)]),
      code + sentence,
      JSON.stringify(overrides),
    );
});

test('declared again, the member replaces the structure on the same create (fix round, finding 2)', () => {
  const first = applied([
    listChange(),
    structureMember({ item: undefined, makes: undefined }),
  ]);
  const before = operations(first).find((o) => o.structure !== undefined)!;
  assert.equal(
    (before.structure as Row).makes,
    undefined,
    'first: no "makes" link',
  );
  const twice = applyChain([
    listChange(),
    structureMember({ item: undefined, makes: undefined }),
    structureMember(),
  ]) as { status: string; authored?: Authored };
  assert.equal(
    twice.status,
    'applied',
    'declared again, the member was refused',
  );
  const after = twice.authored!;
  const bound = operations(after).filter((o) => o.structure !== undefined);
  assert.equal(bound.length, 1, 'one structure on the lines create');
  assert.equal(bound[0]!.operationId, LINE_CREATE);
  assert.equal(
    (bound[0]!.structure as Row).makes,
    rel('parts_list_makes_item'),
    'redeclare did not replace the binding',
  );
  assert.equal(structureDeclarationProblem(after), null);
});

test('the release check refuses a binding that is malformed, moved or names the wrong owners', () => {
  const a = applied([listChange(), structureMember()]);
  const op = operations(a).find((o) => o.operationId === LINE_CREATE)!;
  const binding = op.structure as Row;
  const variant = (change: (copy: Authored) => void) => {
    const copy = structuredClone(a);
    change(copy);
    return structureDeclarationProblem(copy)?.reason;
  };
  const onCreate = (copy: Authored) =>
    operations(copy).find((o) => o.operationId === LINE_CREATE)!;
  assert.equal(
    variant((c) => ((onCreate(c).structure as Row).child = PARENT)),
    'structure.child',
  );
  assert.equal(
    variant(
      (c) =>
        ((onCreate(c).structure as Row).quantity = fld(
          'parts_list_lines_description',
        )),
    ),
    'structure.quantity',
  );
  assert.equal(
    variant((c) => ((onCreate(c).structure as Row).extra = 1)),
    'structure.shape',
  );
  assert.equal(
    variant((c) => {
      delete onCreate(c).structure;
      operations(c).find(
        (o) => o.operationId === LINE_CREATE.replace('_create', '_update'),
      )!.structure = binding;
    }),
    'structure.operation',
  );
  // The executing catalog must carry exactly the declared bindings.
  const catalog = {
    operations: [{ ...op, structure: { ...binding, title: QTY } }],
  };
  assert.notDeepEqual(structureCatalogTerms(a), structureCatalogTerms(catalog));
});

test('O1 (pure TypeScript, 200 random graphs): the exact carry, rounded once, equals the oracle', () => {
  const random = seeded(7);
  for (let g = 0; g < 200; g += 1) {
    const { graph, root } = randomDag(random, {
      nodes: 30,
      depth: 8,
      id: (i) => `n${String(i)}`,
    });
    const quantity = String(1 + Math.floor(random() * 50));
    const rows = oracleExplode(graph, root, quantity);
    assert.ok(Math.max(...rows.map((r) => r.level)) <= 8, `graph ${g}`);
    // The runtime's carry: numerator = Π quantities, denominator = Π
    // batches (as numeric text from SQL), times the asked quantity, then
    // one rounding to the quantity's places + 4.
    const carry = (path: readonly string[], lineId: string) => {
      let num = decimalFraction('1');
      let den = decimalFraction('1');
      for (let i = 0; i < path.length; i += 1) {
        const list = graph.get(path[i]!)!;
        const line =
          i + 1 < path.length
            ? list.lines.find((l) => l.child === path[i + 1])!
            : list.lines.find((l) => l.id === lineId)!;
        const q = decimalFraction(line.qty);
        const b = decimalFraction(list.batch ?? '1');
        num = { n: num.n * q.n, d: num.d * q.d };
        den = { n: den.n * b.n, d: den.d * b.d };
      }
      const asked = decimalFraction(quantity);
      return roundedDecimal(
        num.n * den.d * asked.n,
        num.d * den.n * asked.d,
        7,
      );
    };
    for (const row of rows) {
      // Paths with repeated sub-lists choose the first matching line; skip
      // rows whose path is ambiguous (two lines naming the same child).
      const ambiguous = row.path.some(
        (id, i) =>
          i + 1 < row.path.length &&
          graph.get(id)!.lines.filter((l) => l.child === row.path[i + 1])
            .length > 1,
      );
      if (ambiguous) continue;
      assert.equal(
        carry(row.path, row.lineId),
        row.extended.round(7),
        `graph ${g} line ${row.lineId}`,
      );
    }
  }
});

test('rounding is once and half away from zero: 3 × 1/3 is 1, not 0.99…', () => {
  const third = decimalFraction('1');
  assert.equal(roundedDecimal(third.n * 3n, third.d * 3n, 7), '1');
  assert.equal(roundedDecimal(2n, 3n, 2), '0.67');
  assert.equal(roundedDecimal(-2n, 3n, 2), '-0.67');
  assert.equal(roundedDecimal(1n, 8n, 2), '0.13');
  assert.equal(new Fraction(1n, 8n).round(2), '0.13');
});

test('the Customize screen offers the form, and the form drafts a member that applies', async () => {
  const authored = applied([listChange()]);
  const offered = structureTargets(authored);
  assert.deepEqual(
    offered.map((t) => [t.entityId, t.children, t.quantities.map((q) => q.id)]),
    [[LIST, [{ id: CHILD, label: 'Sub list' }], [QTY]]],
  );
  assert.deepEqual(
    offered[0]!.makes,
    [{ id: rel('parts_list_makes_item'), label: 'Makes item' }],
    'the form offers what the list makes',
  );
  const service = {
    targets: () =>
      Promise.resolve({
        choiceFields: [],
        lists: [],
        recordTypes: [],
        structures: offered,
      }),
  } as never;
  const page = await renderCustomizeScreen(
    service,
    `http://local/?customize&structure=${encodeURIComponent(LIST)}`,
    null,
  );
  assert.match(page.html, /data-customize-form="structure"/u);
  assert.match(page.html, /The line names another Parts list in/u);
  assert.match(page.html, /<select name="makes">/u);
  assert.match(page.html, /<select name="explode">/u);
  const member = patchFromForm({
    action: 'draft',
    kind: 'declareStructure',
    entity: LIST,
    lines: PARENT,
    child: CHILD,
    quantity: QTY,
    batch: fld('parts_list_makes'),
    item: rel('parts_list_lines_item'),
    makes: rel('parts_list_makes_item'),
    explode: '',
  } as never);
  const after = applied([listChange(), member]);
  const bound = operations(after).filter((o) => o.structure !== undefined);
  assert.equal(bound.length, 1);
  assert.equal(
    (bound[0]!.structure as Row).makes,
    rel('parts_list_makes_item'),
    'the form-built structure has no "makes" link',
  );
  assert.equal((bound[0]!.structure as Row).item, rel('parts_list_lines_item'));
  // Declared: still offered, starting from what is in force, so it can change.
  const again = structureTargets(after);
  assert.equal(again[0]!.current?.makes, rel('parts_list_makes_item'));
  const page2 = await renderCustomizeScreen(
    {
      targets: () =>
        Promise.resolve({
          choiceFields: [],
          lists: [],
          recordTypes: [],
          structures: again,
        }),
    } as never,
    `http://local/?customize&structure=${encodeURIComponent(LIST)}`,
    null,
  );
  assert.match(page2.html, /Drafting here replaces what they say/u);
  assert.match(
    page2.html,
    /<option value="[^"]*parts_list_makes_item" selected>/u,
  );
});
