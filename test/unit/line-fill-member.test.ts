/**
 * BOM-1: "Fill lines from a linked record" (`declareLineFill`), the Customize
 * member over the X29 line fill (design note BOM-PLANNING §3; design read
 * amendment 4).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { lineFillOperations } from '../../packages/canonical-model/src/line-fill.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  applyWith,
  fillMember,
  handWrittenFill,
  memberFillId,
  memberFixture,
  recorded,
} from '../helpers/bom-fill-fixture.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import { fill, field, fillFixture, id } from '../helpers/line-fill-fixture.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import {
  lineFillEditor,
  lineFillSubmission,
} from '../../apps/web/src/customize-screen.js';

const normalized = (authored: Record<string, unknown>) =>
  normalizeApplicationPackage(authored as never);

test('a member-built fill is byte-identical to the same fill written by hand', () => {
  const member = memberFixture();
  const hand = fillFixture();
  hand.authored.lineFills = [structuredClone(handWrittenFill)];
  const a = normalized(member.authored),
    b = normalized(hand.authored);
  assert.equal(
    canonicalize((a as { lineFills?: unknown }).lineFills),
    canonicalize((b as { lineFills?: unknown }).lineFills),
    'a member-built fill differs from the same fill written by hand',
  );
  assert.equal(canonicalize(a), canonicalize(b));
  assert.equal(
    canonicalize(lineFillOperations(a)),
    canonicalize(lineFillOperations(b)),
  );
  const release = compileRental(member.authored, member.bindings);
  assert.ok(
    release.status === 'compiled',
    JSON.stringify(release.status === 'compiled' ? [] : release.diagnostics),
  );
});

test('the fill ID is recorded once from the link and never authored', () => {
  const patch = recorded(fillMember());
  assert.ok(patch.kind === 'declareLineFill');
  assert.deepEqual(patch.ids, { fillId: memberFillId });
  assert.deepEqual(recorded(patch), patch, 'recording is idempotent');
  assert.equal(
    customization.authoredLineFillIdsProblem(patch),
    customization.LINE_FILL_IDS_ASSIGNED,
  );
  assert.equal(
    customization.authoredLineFillIdsProblem(
      customization.CustomizationPatchSchema.parse(fillMember()),
    ),
    null,
  );
  const wrong = applyWith([
    fillMember({ ids: { fillId: id('operation', 'sheet_fill_other') } }),
  ]);
  assert.ok(wrong.status === 'refused');
  assert.equal(wrong.message, customization.LINE_FILL_SENTENCES.catalog);
});

test('a chain without the member keeps no lineFills key', () => {
  const result = applyWith([]);
  assert.ok(result.status === 'applied');
  assert.equal('lineFills' in result.authored, false);
  assert.equal('lineFills' in normalized(result.authored), false);
});

test('apply refuses each wrong choice in a sentence', () => {
  const S = customization.LINE_FILL_SENTENCES;
  const cases: [string, Record<string, unknown>, string, unknown[]?][] = [
    [
      'first-party target',
      { recordType: 'northstar.app:entity.item' },
      S.recordType,
    ],
    [
      'lines as the target',
      { recordType: id('entity', 'sheet_lines') },
      S.isLineTable,
    ],
    ['lines of another type', { lines: fill.sourceLines }, S.lines],
    [
      'a line table as the link',
      { sourceLink: fill.targetLines },
      S.sourceLink,
    ],
    [
      'source lines of the target',
      { sourceLines: fill.targetLines },
      S.sourceLines,
    ],
    ['a text quantity', { quantity: field('sheet_name') }, S.quantity],
    ['a text batch', { batch: field('pattern_name') }, S.batch],
    [
      'a text field multiplied',
      {
        map: [
          {
            from: field('pattern_lines_note'),
            to: field('sheet_lines_note'),
            scaled: true,
          },
        ],
      },
      S.map,
    ],
    [
      'a number copied into text',
      {
        map: [
          {
            from: field('pattern_lines_amount'),
            to: field('sheet_lines_note'),
            scaled: false,
          },
        ],
      },
      S.map,
    ],
    [
      'one target field twice',
      {
        map: [
          {
            from: field('pattern_lines_note'),
            to: field('sheet_lines_note'),
            scaled: false,
          },
          {
            from: field('pattern_lines_note'),
            to: field('sheet_lines_note'),
            scaled: false,
          },
        ],
      },
      S.mapTwice,
    ],
    [
      'a state of another type',
      { states: [id('state', 'pattern_draft')] },
      S.states,
    ],
  ];
  for (const [name, over, sentence] of cases) {
    const result = applyWith([fillMember(over)]);
    assert.ok(result.status === 'refused', name);
    assert.equal(result.code, 'CUSTOMIZE_LINE_FILL_INVALID', name);
    assert.equal(result.message, sentence, name);
  }
  const twice = applyWith([fillMember(), fillMember()]);
  assert.ok(twice.status === 'refused');
  assert.equal(twice.message, S.duplicate);
});

test('apply refuses a batch in another unit than the quantity', () => {
  const result = customization.applyCustomizationPatches(
    fillFixtureBase({ target: 'each', batch: 'dozen' }),
    [recorded(fillMember())],
  );
  assert.ok(result.status === 'refused');
  assert.equal(result.message, customization.LINE_FILL_SENTENCES.unit);
});

function fillFixtureBase(units: { target?: string; batch?: string }) {
  const { authored } = fillFixture(false, units);
  delete authored.lineFills;
  return authored;
}

test('the preview says what the fill does in plain words', () => {
  const host = applyWith([]);
  assert.ok(host.status === 'applied');
  const from = normalized(host.authored);
  const to = normalized(memberFixture().authored);
  const text = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: from as unknown as customization.DiffDefinition,
    to: to as unknown as customization.DiffDefinition,
    storage: [],
  }).text;
  assert.match(
    text,
    /A Sheet in “Draft” with no filled lines can fill its lines from the lines of its Pattern\./u,
  );
  assert.match(
    text,
    /“Amount” is multiplied by “Ordered” ÷ the Pattern’s “Batch”, exactly, rounded once\./u,
  );
  assert.match(text, /changing the Pattern later does not change them\./u);
});

test('Customize offers the fill and the drafter turns a listed choice into the member', async () => {
  const host = applyWith([]);
  assert.ok(host.status === 'applied');
  const targets = customization.customizationTargets(host.authored as never);
  const offer = targets.lineFills?.find(
    (o) => o.sourceLink === fill.sourceLink,
  );
  assert.ok(offer, JSON.stringify(targets.lineFills));
  assert.deepEqual(
    offer.pairs.map((p) => [p.from, p.id, p.number]),
    [
      [
        field('pattern_lines_line_number'),
        field('sheet_lines_line_number'),
        true,
      ],
      [field('pattern_lines_note'), field('sheet_lines_note'), false],
      [field('pattern_lines_amount'), field('sheet_lines_amount'), true],
    ].filter(([from]) => offer.pairs.some((p) => p.from === from)),
  );
  assert.match(
    customization.draftingSystemPrompt(targets),
    /Line fill offers/u,
  );
  const choice = {
    kind: 'declareLineFill',
    sourceLink: offer.sourceLink,
    targetLines: offer.lines,
    sourceLines: offer.sourceLines,
    quantity: fill.scale.targetQuantityField,
    batch: fill.scale.sourceBatchField,
    copy: fill.map.map((p) => ({ to: p.to, multiply: p.scaled })),
    states: fill.allowedStates,
  };
  const draft = (input: unknown) =>
    customization.draftPatchFromRequest(
      {
        modelId: 'scripted',
        next: async (request) => {
          if (choosesKinds(request))
            return kindChoice([{ kind: 'declareLineFill' }]);
          return {
            text: '',
            toolCalls: [
              {
                id: 'fill',
                name: customization.DRAFT_CUSTOMIZATION_TOOL,
                input,
              },
            ],
          };
        },
      },
      'Fill the sheet lines from its pattern, multiplied by Ordered',
      targets,
      { definition: host.authored as never, maximumRepairs: 0 },
    );
  const drafted = await draft(choice);
  assert.ok(drafted.status === 'parsed', JSON.stringify(drafted));
  assert.deepEqual(
    drafted.patch,
    customization.CustomizationPatchSchema.parse(fillMember()),
  );
  const scaledText = await draft({
    ...choice,
    copy: [{ to: field('sheet_lines_note'), multiply: true }],
  });
  assert.notEqual(scaledText.status, 'parsed', 'a text field was multiplied');
});

test('the Customize screen asks for the fill and drafts the member with its preview', () => {
  const host = applyWith([]);
  assert.ok(host.status === 'applied');
  const offer = customization
    .customizationTargets(host.authored as never)
    .lineFills!.find((o) => o.sourceLink === fill.sourceLink)!;
  const html = lineFillEditor(offer);
  assert.match(html, /name="kind" value="declareLineFill"/u);
  assert.match(html, /How many to make/u);
  const form: Record<string, string> = {
    offer: offer.key,
    quantity: fill.scale.targetQuantityField,
    batch: fill.scale.sourceBatchField,
  };
  offer.pairs.forEach((p, i) => {
    const mapped = fill.map.find((m) => m.to === p.id);
    form['pair' + String(i)] = !mapped
      ? 'skip'
      : mapped.scaled
        ? 'multiply'
        : 'copy';
  });
  offer.states.forEach((s, i) => {
    if (fill.allowedStates.includes(s.id)) form['state' + String(i)] = s.id;
  });
  const drafted = lineFillSubmission(offer, form);
  assert.ok(typeof drafted !== 'string', String(drafted));
  assert.equal(
    canonicalize(drafted.member),
    canonicalize(customization.CustomizationPatchSchema.parse(fillMember())),
  );
  assert.match(
    drafted.sentences.join(' '),
    /fill its lines from the lines of its Pattern/u,
  );
  assert.equal(
    lineFillSubmission(offer, { ...form, quantity: field('sheet_name') }),
    'Choose a listed quantity and batch.',
  );
});
