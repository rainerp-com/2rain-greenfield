// P2P-2 PROGRESS-CHAIN: binder, rung and the unchanged X31 catalog.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { diffCompiledReleases } from '../../packages/compiler/src/index.js';
import {
  ownerChain,
  configure,
  baseApp,
} from '../fixtures/progress-customize.js';
import {
  type V6AuthoredApplicationPackage,
  bindProgress,
  canonicalize,
  normalizeApplicationPackage,
  progressReaderProblem,
  PROGRESS_OPERATION_READER,
} from '../../packages/canonical-model/src/index.js';
import {
  declaresProgressChain,
  PROGRESS_CHAIN_OPERATION_READER,
} from '../../packages/canonical-model/src/progress.js';
import { OPERATION_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  applyCustomizationPatches,
  draftLinkedDocument,
  preparePatchForRecording,
  matchesLinkedDocument,
  CustomizationPatchSchema,
  customPermissionBindings,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import { withoutStatedTotal } from '../helpers/without-stated-total.js';
import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import {
  compileRental,
  type Authored,
} from '../helpers/line-totals-fixture.js';
import { progressFixture } from '../fixtures/progress-quantity.js';
import {
  FABRICATOR_CHAIN,
  local,
  progressChainFixture,
  SALES_CHAIN,
} from '../fixtures/progress-chain.js';

const refusal = (authored: Authored) => {
  const bound = bindProgress(normalizeApplicationPackage(authored));
  return bound.status === 'refused' ? bound.message : 'bound';
};

test('a chained cap and a reduce link bind on two unrelated declared chains', () => {
  for (const names of [SALES_CHAIN, FABRICATOR_CHAIN]) {
    const authored = progressChainFixture(names);
    assert.equal(declaresProgressChain(authored), true);
    const revision = normalizeApplicationPackage(authored);
    assert.equal(progressReaderProblem(revision), undefined);
    const bound = bindProgress(revision);
    assert.ok(bound.status === 'bound', JSON.stringify(bound));
    const applied = [...bound.operations.values()].flatMap((b) =>
      b.action === 'apply' ? b.links : [],
    );
    assert.deepEqual(
      applied
        .map(({ link, measure }) => [link.kind ?? 'consume', measure.cap.kind])
        .sort(),
      [
        ['consume', 'link'],
        ['consume', 'link'],
        ['consume', 'storedField'],
        ['reduce', 'link'],
        ['reduce', 'storedField'],
      ],
    );
    // Every source line writer is fenced by all three measures.
    for (const block of bound.operations.values())
      if (block.action === 'floor') assert.equal(block.measures.length, 3);
  }
});

// The chain fixture with customer patches applied (the progress blocks kept).
const patched = (patches: unknown[]) => {
  const result = applyCustomizationPatches(
    progressChainFixture(),
    patches.map((p) => CustomizationPatchSchema.parse(p)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
};
const app = (kind: string, name: string) =>
  'northstar.app:' + kind + '.' + name;

// The same-line-and-unit refusal compares three properties of the fed
// measure; each variant below differs from `billed` in exactly one of them, on
// the normalized revision the binder reads (fix round 2: one control each).
test('a chained cap refuses a link of another source line, parent or unit by name', () => {
  const message =
    'A chained cap requires consuming links of another measure on the same source line and unit.';
  // `returned` moves to a second source line, with its own stored cap; the
  // give-back link reads it. `billed` still names give-back in reduceLinkIds.
  const spare = local('Spare order');
  const giveBack = local(SALES_CHAIN.giveBack);
  const source = local(SALES_CHAIN.source);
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
  otherLine.progressLinks[1].sourceRelation = app(
    'relation',
    giveBack + '_lines_spare_authority',
  );
  // Without the cap that names it, the moved measure binds on its own line.
  const alone = structuredClone(otherLine);
  delete alone.progressMeasures[2].cap.reduceLinkIds;
  assert.equal(refusal(alone), 'bound');
  assert.equal(refusal(otherLine), message, 'another source line');
  // Each property alone, on the normalized revision of the source fixture:
  // `returned` stays on the order line and differs from `billed` once.
  type Revision = Parameters<typeof bindProgress>[0];
  const variant = (
    from: Authored,
    edit: (revision: Revision, measure: Record<string, unknown>) => void,
  ) => {
    const revision: Revision = structuredClone(
      normalizeApplicationPackage(from),
    );
    const { progressMeasures } = revision as unknown as {
      progressMeasures: Record<string, unknown>[];
    };
    const moved = progressMeasures.find((m) =>
      String(m.id).endsWith('.returned'),
    )!;
    edit(revision, moved);
    const bound = bindProgress(revision);
    return bound.status === 'refused' ? bound.message : 'bound';
  };
  const order = app('entity', source + '_lines');
  const asOrderLine = structuredClone(otherLine);
  Object.assign(asOrderLine.progressMeasures[1], {
    ...asOrderLine.progressMeasures[0],
    id: returned.id,
    cap: asOrderLine.progressMeasures[1].cap,
  });
  asOrderLine.progressLinks[1].sourceRelation = app(
    'relation',
    giveBack + '_lines_authority',
  );
  asOrderLine.progressMeasures[1].cap = {
    kind: 'storedField',
    fieldId: app('field', source + '_lines_hours'),
  };
  assert.equal(
    variant(asOrderLine, () => undefined),
    'bound',
    'the order-line baseline binds',
  );
  assert.equal(
    variant(asOrderLine, (_, m) => {
      m.unitField = app('field', source + '_lines_pack_unit');
    }),
    message,
    'another unit field',
  );
  assert.equal(
    variant(asOrderLine, (revision, m) => {
      m.sourceParentRelation = app('relation', source + '_lines_spare_parent');
      revision.relations.find(
        (r) => r.relationId === m.sourceParentRelation,
      )!.ownership = 'parentScopedChild';
    }),
    message,
    'another parent relation',
  );
  // Another line type whose parent relation and unit field carry the order
  // line's IDs: only the line type differs.
  assert.equal(
    variant(otherLine, (revision, m) => {
      const spareLine = app('entity', spare + '_lines');
      const parent = revision.relations.find(
        (r) => r.relationId === m.sourceParentRelation,
      )!;
      const unit = revision.fields.find(
        (f) => f.entity.targetId === spareLine && f.fieldId === m.unitField,
      )!;
      parent.relationId = app(
        'relation',
        source + '_lines_parent',
      ) as typeof parent.relationId;
      unit.fieldId = app(
        'field',
        source + '_lines_unit',
      ) as typeof unit.fieldId;
      m.sourceParentRelation = parent.relationId;
      m.unitField = unit.fieldId;
      assert.notEqual(m.sourceLineType, order);
    }),
    message,
    'another source line type',
  );
});

test('a chained cap names every consuming link of a measure it reads, on one side', () => {
  // Give-back becomes a second consuming link of `received`; `returned` names
  // both, so it reads all of received.
  const twoReceipts = () => {
    const authored = progressChainFixture();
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
  assert.equal(refusal(both), 'bound');
  // One consuming link of received in linkIds, the other in reduceLinkIds.
  assert.equal(
    refusal(twoReceipts()),
    'A chained cap names the links of one measure on one side.',
    'opposite sides',
  );
  // One of received's two consuming links.
  const partial = twoReceipts();
  delete partial.progressMeasures[2].cap.reduceLinkIds;
  assert.equal(
    refusal(partial),
    'A chained cap names every consuming link of a measure it reads.',
    'one of two consuming links',
  );
});

test('a chained cap refuses a reduce link, its own link, an unknown link, a repeat and a cycle by name', () => {
  const variants: [string, (a: Authored) => void, string][] = [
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
  assert.equal(refusal(progressChainFixture()), 'bound');
  for (const [name, mutate, message] of variants) {
    const authored = progressChainFixture();
    mutate(authored);
    assert.equal(refusal(authored), message, name);
  }
});

test('a chain release asks for the chain rung; an X31 release keeps its rung and catalog bytes', () => {
  assert.equal(
    OPERATION_READER_RUNGS.PROGRESS_CHAIN_OPERATION_READER,
    PROGRESS_CHAIN_OPERATION_READER,
  );
  const compile = (authored: Authored) => {
    const trimmed = withoutCapabilityMoves(withoutStatedTotal(authored));
    const result = compileRental(trimmed, customPermissionBindings(trimmed));
    assert.ok(
      result.status === 'compiled',
      JSON.stringify(result.status === 'failed' && result),
    );
    return result.bundle.releaseManifest.projections.find((p) =>
      p.familyId.endsWith('.operation-catalog'),
    )!;
  };
  // An older runtime reads at most the rung below; it refuses this catalog.
  assert.equal(
    compile(progressChainFixture()).requiredRuntimeCapability.minimumVersion,
    PROGRESS_CHAIN_OPERATION_READER,
  );
  const x31 = progressFixture();
  assert.equal(declaresProgressChain(x31), false);
  assert.equal(
    compile(x31).requiredRuntimeCapability.minimumVersion,
    PROGRESS_OPERATION_READER,
  );
  // The X31 binding, byte for byte as on the base (origin/packet/TRAIN-3).
  const bound = bindProgress(normalizeApplicationPackage(x31));
  assert.ok(bound.status === 'bound');
  assert.equal(
    createHash('sha256')
      .update(canonicalize([...bound.operations].sort()))
      .digest('hex'),
    X31_BINDING_DIGEST,
  );
});

// Measured on the base, origin/packet/TRAIN-3 5ea65f0fd, before this packet
// (re-measured there in the P2P-2 fix round).
const X31_BINDING_DIGEST =
  '31046d0b318dadf8ab5793d1c47072b769a7e63d57eb2cb94e1fda4b5fd538c8';
test('owner line progress compiles quantity, returns and later corrections from two change sets', () => {
  for (const names of [SALES_CHAIN, FABRICATOR_CHAIN]) {
    const changes = ownerChain(names);
    const before = configure(changes.slice(0, 1));
    const result = configure(changes);
    assert.ok(
      before.status === 'applied',
      before.status === 'applied' ? '' : JSON.stringify(before),
    );
    assert.ok(
      result.status === 'applied',
      result.status === 'applied' ? '' : JSON.stringify(result),
    );
    const revision = normalizeApplicationPackage(
      result.authored as V6AuthoredApplicationPackage,
    );
    assert.equal(revision.languageVersion, 'v6');
    assert.equal(
      revision.progressLinks?.find(
        (l) => l.id === app('link', local(names.reverse)),
      )?.kind,
      'reduce',
      'a correction consumed more units',
    );
    const headerOp = (suffix: string) =>
      revision.operations.find(
        (o) =>
          o.operationId === app('operation', local(names.receive) + suffix),
      );
    assert.deepEqual(
      headerOp('_archive')?.precondition,
      headerOp('_action_issue')?.precondition,
      'an issued record could be archived',
    );

    const bound = bindProgress(revision);
    assert.ok(
      bound.status === 'bound',
      JSON.stringify(bound.status === 'refused' && bound),
    );
    const bill = bound.operations.get(
      app('operation', local(names.bill) + '_action_issue'),
    );
    assert.ok(bill?.action === 'apply');
    assert.deepEqual(
      bill.links[0]?.measure.cap,
      {
        kind: 'link',
        linkIds: [app('link', local(names.receive))],
        reduceLinkIds: [app('link', local(names.giveBack))],
      },
      'returned units would still be billable',
    );
    for (const correction of [names.credit, names.reverse]) {
      const move = bound.operations.get(
        app('operation', local(correction) + '_action_issue'),
      );
      assert.ok(move?.action === 'apply');
      assert.equal(
        move.links[0]?.link.kind,
        'reduce',
        'a correction consumed more units',
      );
      assert.equal(
        bound.operations.get(
          app('operation', local(correction) + '_action_reopen'),
        )?.action,
        'undo',
      );
    }
    const query = revision.queries.find(
      (q) => q.queryId === app('query', local(names.bill) + '_remaining'),
    );
    assert.ok(query && 'readModel' in query && query.readModel);
    assert.equal(
      Object.keys(query.readModel.queries).length,
      12,
      'a contributing type was missing from the remaining reader',
    );
    assert.equal(progressReaderProblem(revision), undefined);
    const preview = (from: Authored, to: Authored) =>
      renderReleaseDiff({
        diff: { changes: [] } as never,
        from: normalizeApplicationPackage(from) as never,
        to: normalizeApplicationPackage(to) as never,
        storage: [],
      }).text;
    const text = preview(baseApp(), result.authored);
    assert.ok(
      text.includes(
        'counts against the net quantity from “' +
          names.receive +
          '” minus “' +
          names.giveBack +
          '”',
      ),
      'missing return deduction from owner preview',
    );
    assert.ok(
      preview(before.authored, result.authored).includes(
        'reduces the quantity counted by “' + names.bill + '”',
      ),
      'missing credit from owner preview',
    );
    if (names === SALES_CHAIN) {
      const built = compileRental(result.authored, result.permissionBindings);
      assert.ok(
        built.status === 'compiled',
        JSON.stringify(built.status === 'failed' && built.diagnostics).slice(
          0,
          1000,
        ),
      );
    }
  }
});

test('owner line progress refuses cross-wired or forged choices', () => {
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
  ] as const) {
    const changes = ownerChain();
    const action = changes[0]!.patches[5]!;
    assert.ok('progress' in action);
    Object.assign(action.progress, change);
    const result = configure(changes.slice(0, 1));
    assert.ok(
      result.status === 'unsupported' && result.message.includes(reason),
      reason,
    );
  }
  const change = ownerChain()[0]!;
  const action = change.patches[5]!;
  assert.ok('progress' in action);
  Object.assign(action.progress, { measureId: app('measure', 'other') });
  assert.equal(CustomizationPatchSchema.safeParse(change).success, false);
});

test('owner line progress approval identifies the source link, both line tables and the source unit', () => {
  // The record definitions are identical. Only the selected link or unit
  // differs, so listing every field or link in the general diff is not enough.
  const preview = (link: string, unit: string) => {
    const members = ownerChain()[0]!.patches.slice(0, 6);
    const source = members[1]!,
      target = members[3]!,
      authority = members[4]!,
      action = members[5]!;
    assert.ok(
      'fields' in source &&
        source.fields &&
        'label' in target &&
        'progress' in action &&
        'target' in authority &&
        authority.target !== undefined,
    );
    source.label = 'Order details';
    target.label = 'Shipment contents';
    source.fields.push({ label: 'Pack unit', type: 'text', required: true });
    members.splice(5, 0, { ...authority, label: 'Backup' });
    action.progress.sourceLink = app(
      'relation',
      'custom_shipment_lines_' + link,
    );
    Object.assign(action.progress.cap, {
      unit: app('field', 'custom_customer_order_lines_' + unit),
    });
    const result = configure([{ kind: 'changeSet', patches: members }]);
    assert.ok(
      result.status === 'applied',
      JSON.stringify(result.status !== 'applied' && result),
    );
    const revision = normalizeApplicationPackage(result.authored);
    assert.equal(bindProgress(revision).status, 'bound');
    return renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(baseApp()) as never,
      to: revision as never,
      storage: [],
    });
  };
  const ordinary = preview('authority', 'unit');
  const backup = preview('backup', 'unit');
  const pack = preview('authority', 'pack_unit');
  assert.notEqual(
    ordinary.renderedDigest,
    backup.renderedDigest,
    'a different progress link had the same approval',
  );
  assert.notEqual(
    ordinary.renderedDigest,
    pack.renderedDigest,
    'a different source unit had the same approval',
  );
  assert.ok(backup.text.includes('“Backup”'), backup.text);
  assert.ok(pack.text.includes('“Pack unit”'), pack.text);
  assert.ok(
    ordinary.text.includes('“Order details”') &&
      ordinary.text.includes('“Shipment contents”'),
    'approval omitted a line table',
  );
});

test('owner line progress names the actual actions even when two labels have the same slug', () => {
  for (const direction of ['apply', 'undo'] as const) {
    const change = ownerChain()[0]!;
    change.patches = change.patches.slice(0, 6);
    const action = change.patches[5]!;
    assert.ok('progress' in action && action.transitions);
    action.transitions[direction === 'apply' ? 0 : 1]!.label = '発送';
    action.progress[direction] = '取消';
    assert.equal(
      configure([change]).status,
      'unsupported',
      'an undeclared action changed line progress',
    );
    action.progress[direction] = '発送';
    assert.equal(configure([change]).status, 'applied');
  }
});

test('owner line progress distinguishes a stored field and a record type with the same name', () => {
  const preview = (stored: boolean) => {
    const members = ownerChain()[0]!.patches.slice(0, 10);
    const source = members[1]!,
      action = members[9]!;
    assert.ok(
      'fields' in source &&
        source.fields &&
        'progress' in action &&
        action.progress,
    );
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
    const result = configure([{ kind: 'changeSet', patches: members }]);
    assert.ok(
      result.status === 'applied',
      JSON.stringify(result.status !== 'applied' && result),
    );
    const revision = normalizeApplicationPackage(result.authored);
    assert.equal(bindProgress(revision).status, 'bound');
    return renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(baseApp()) as never,
      to: revision as never,
      storage: [],
    });
  };
  const field = preview(true),
    record = preview(false);
  assert.notEqual(
    field.renderedDigest,
    record.renderedDigest,
    'a stored quantity and a counted type had the same approval',
  );
  assert.ok(field.text.includes('the source field “Shipment”'), field.text);
  assert.ok(
    record.text.includes('the net quantity from “Shipment”'),
    record.text,
  );
});

test('owner line progress keeps quoted contributor names distinct from subtraction', () => {
  const members = ownerChain()[0]!.patches;
  // A single legal record name can itself contain both delimiters and "minus".
  // Keep the three contributors identical on either side of the comparison.
  const extra = ownerChain({
    ...SALES_CHAIN,
    receive: 'Shipment minus Customer return',
  })[0]!.patches.slice(2, 6);
  const header = extra[0]!;
  assert.ok('label' in header);
  header.label = 'Shipment” minus “Customer return';
  const shared = {
    kind: 'changeSet',
    patches: [...members.slice(0, 10), ...extra],
  };
  const before = configure([shared]);
  assert.equal(before.status, 'applied');
  const parent = compileRental(before.authored, before.permissionBindings);
  assert.equal(parent.status, 'compiled');
  const preview = (single: boolean) => {
    const invoice = structuredClone(members.slice(10));
    const action = invoice[3]!;
    assert.ok('progress' in action && action.progress);
    if (single) {
      action.progress.cap = {
        kind: 'net',
        from: app('entity', 'custom_shipment_minus_customer_return'),
      };
    }
    const result = configure([shared, { kind: 'changeSet', patches: invoice }]);
    assert.equal(result.status, 'applied');
    const compiled = compileRental(
      result.authored,
      result.permissionBindings,
      parent,
    );
    assert.equal(compiled.status, 'compiled');
    const diff = diffCompiledReleases(parent, compiled);
    return renderReleaseDiff({
      diff,
      from: normalizeApplicationPackage(before.authored) as never,
      to: normalizeApplicationPackage(result.authored) as never,
      storage: [],
    });
  };
  const single = preview(true);
  const subtraction = preview(false);
  assert.notEqual(
    single.renderedDigest,
    subtraction.renderedDigest,
    'one contributor had the same approval as a subtraction',
  );
  assert.ok(
    single.text.includes(
      'the net quantity from “Shipment”” minus ““Customer return”',
    ),
  );
  assert.ok(
    subtraction.text.includes(
      'the net quantity from “Shipment” minus “Customer return”',
    ),
  );
});

test('fractional plan quantities bind the original line as the progress cap for either direction', () => {
  for (const [names, direction] of [
    [SALES_CHAIN, 'demand'],
    [FABRICATOR_CHAIN, 'supply'],
  ] as const) {
    const app = baseApp();
    const change = draftLinkedDocument(
      app,
      'northstar.app:entity.location',
      names.source,
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Hours',
        columns: [{ label: 'Unit', format: 'shortCode' }],
        reference: { target: 'northstar.app:entity.item', label: 'Product' },
        headerReference: {
          target: 'northstar.app:entity.party',
          label: 'Account',
        },
        stock: direction,
      },
    );
    assert.ok(change, 'the Builder could not plan a fractional quantity');
    const saved = preparePatchForRecording(
      CustomizationPatchSchema.parse(change),
    );
    assert.ok(saved.kind === 'changeSet');
    const lines = saved.patches[2];
    assert.ok(lines?.kind === 'addLineTable');
    assert.deepEqual(
      lines.fields[1],
      {
        label: 'Hours',
        type: 'exactDecimal',
        precision: 29,
        scale: 9,
        required: true,
      },
      'the fractional quantity lost its required precision',
    );
    assert.ok(
      matchesLinkedDocument(app, saved),
      'the fractional plan did not replay',
    );
    const altered = structuredClone(saved);
    const edited = altered.patches[2];
    assert.ok(edited?.kind === 'addLineTable');
    Object.assign(edited.fields[1]!, { scale: 8 });
    assert.equal(
      matchesLinkedDocument(app, altered),
      false,
      'a different scale replayed as the same choice',
    );
    // Keep the downstream receipt or shipment and all reductions unchanged.
    const [first, ...rest] = ownerChain(names);
    const result = configure([
      saved,
      { ...first, patches: first!.patches.slice(2) },
      ...rest,
    ]);
    assert.equal(
      result.status,
      'applied',
      JSON.stringify(result.status === 'applied' ? null : result).slice(0, 650),
    );
    const revision = normalizeApplicationPackage(result.authored);
    const binding = bindProgress(revision);
    assert.equal(
      binding.status,
      'bound',
      JSON.stringify(binding.status === 'bound' ? null : binding),
    );
    const source = local(names.source);
    const firstAction = binding.operations.get(
      'northstar.app:operation.' + local(names.receive) + '_action_issue',
    );
    assert.ok(firstAction?.action === 'apply');
    const cap = firstAction.links.find(
      (pair) =>
        pair.measure.id === 'northstar.app:measure.' + local(names.receive),
    )?.measure;
    assert.equal(
      cap?.sourceLineType,
      'northstar.app:entity.' + source + '_lines',
    );
    assert.equal(
      cap?.unitField,
      'northstar.app:field.' + source + '_lines_unit',
    );
    assert.deepEqual(cap?.cap, {
      kind: 'storedField',
      fieldId: 'northstar.app:field.' + source + '_lines_hours',
    });
  }
});

test('a signed-in plan replays the complete progress record and the original cap', () => {
  const base = baseApp();
  const document = {
    linesLabel: 'Items',
    valueLabel: 'Units',
    stock: 'supply',
    columns: [{ label: 'Alternate', format: 'exactDecimal' }],
    reference: { target: 'northstar.app:entity.item', label: 'Material' },
    progressLabel: 'Intake',
  } as const;
  const build = (choice: Parameters<typeof draftLinkedDocument>[4]) =>
    draftLinkedDocument(
      base,
      'northstar.app:entity.location',
      'Supplies',
      'exactDecimal',
      choice,
    );
  assert.equal(
    build({ ...document, stock: true }),
    null,
    'an issue cannot also create a progress plan',
  );
  assert.equal(
    build({ linesLabel: 'Lines', valueLabel: 'Units', progressLabel: 'Extra' }),
    null,
  );
  const saved = preparePatchForRecording(
    CustomizationPatchSchema.parse(build(document)),
  );
  assert.ok(saved.kind === 'changeSet');
  assert.ok(
    matchesLinkedDocument(base, saved),
    'the generated progress option did not replay',
  );
  const progress = saved.patches.at(-1);
  assert.ok(
    progress?.kind === 'declareLifecycle' &&
      progress.progress?.cap.kind === 'stored',
  );
  assert.equal(
    progress.progress.cap.quantity,
    'northstar.app:field.custom_supplies_lines_units',
    'the progress cap lost its planned quantity',
  );
  assert.equal(
    progress.progress.cap.unit,
    'northstar.app:field.custom_supplies_lines_unit',
  );
  assert.equal(
    progress.progress.sourceLink,
    'northstar.app:relation.custom_intake_lines_origin',
  );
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
  assert.equal(
    matchesLinkedDocument(base, {
      ...saved,
      patches: [...saved.patches.slice(0, -1), wrong],
    }),
    false,
    'a substituted progress cap replayed',
  );
  const extra = configure([saved]);
  assert.equal(extra.status, 'applied');
});
