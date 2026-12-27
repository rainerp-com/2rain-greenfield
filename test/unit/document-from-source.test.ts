/**
 * DOCUMENT-FROM-SOURCE-1: an owner-built record creates a draft of a
 * standard document through the shared Raise path (X5-DOCGEN), drafted in
 * Customize by the screen form or by the AI drafter with the same bytes.
 *
 * - The shared catalog lists the built-in purchase and sales orders their
 *   modules admit, with no link back, and the "only lines short of what they
 *   need" choice on a line table with two numbers.
 * - The screen form and the scripted AI drafter both propose the fixture
 *   bytes for a job-like record raising a purchase order for its short lines
 *   and a contract-like record raising a sales order; both apply and compile,
 *   the shortfall under its own reader rung.
 * - The binder refuses an incoherent shortfall in a plain sentence.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { DOCGEN_SHORTFALL_SURFACE_READER } from '../../packages/canonical-model/src/document-generation.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  CustomizationPatchSchema,
  DRAFT_CUSTOMIZATION_TOOL,
  applyCustomizationPatches,
  customizationTargets,
  draftDocumentGeneration,
  draftPatchFromRequest,
  parseCustomizationPatch,
  preparePatchForRecording,
  renderReleaseDiff,
  type CustomizationTargets,
  type DocumentGenerationTarget,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  FROM_SOURCE,
  fromSourceChoice,
  fromSourceTypes,
  raiseContractOrder,
  raiseShortParts,
} from '../helpers/document-from-source-fixture.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';

type Row = Record<string, unknown>;
const bytes = (value: unknown) => JSON.stringify(value);
const appBase = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const prepared = (member: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(member));
function applied(on: Row, ...members: unknown[]) {
  const outcome = applyCustomizationPatches(on as never, members.map(prepared));
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  return outcome as Extract<typeof outcome, { status: 'applied' }>;
}
const types = applied(appBase, fromSourceTypes()).authored as Row;
const targets = customizationTargets(types as never);
const offered = (member: Row) =>
  targets.documentGenerations!.find(
    (t) =>
      t.source === member.source && t.entity === (member.target as Row).entity,
  );
const CASES = [
  { name: 'job -> purchase order (short lines)', member: raiseShortParts() },
  { name: 'contract -> sales order', member: raiseContractOrder() },
];

/** The member in the order the catalog lists the new record's fields. */
function inCatalogOrder(member: Row, target: DocumentGenerationTarget): Row {
  const t = member.target as Row;
  const lines = t.lines as Row;
  const order = (pairs: Row[], copies: DocumentGenerationTarget['header']) =>
    [...pairs].sort(
      (a, b) =>
        copies.findIndex((c) => c.to === a.to) -
        copies.findIndex((c) => c.to === b.to),
    );
  const table = target.lineTables.find((l) => l.to === lines.to)!;
  return {
    ...member,
    target: {
      ...t,
      header: order(t.header as Row[], target.header),
      lines: { ...lines, map: order(lines.map as Row[], table.copies) },
    },
  };
}

function screen(drafted: unknown[]) {
  const service = {
    draft: (input: unknown) => {
      drafted.push(input);
      return Promise.resolve({
        canonicalDiffDigest: 'c'.repeat(64),
        patchId: '11111111-1111-4111-8111-111111111111',
        releaseId: 'r',
        releaseRoot: 'b'.repeat(64),
        renderedDigest: 'd'.repeat(64),
        renderedDiff: 'drafted',
        revisionId: 'v',
        reused: false,
        status: 'drafted',
      });
    },
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 1,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        patches: [],
      }),
    targets: () => Promise.resolve(targets as CustomizationTargets),
  } as unknown as CustomizeScreenService;
  return {
    overview: () =>
      renderCustomizeScreen(service, 'http://local/?customize', null),
    submit: (form: Record<string, string>) =>
      renderCustomizeScreen(service, 'http://local/?customize', {
        action: 'draft',
        ...form,
      }),
  };
}

function scripted(input: unknown): DraftingModel {
  const answers = [
    {
      tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareDocumentGeneration'] },
    },
    { tool: DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let index = 0;
  return {
    modelId: 'document-from-source-scripted',
    next() {
      const answer = answers[index++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer
          ? [
              {
                id: `c${String(index)}`,
                input: answer.input,
                name: answer.tool,
              },
            ]
          : [],
      });
    },
  };
}

test('the catalog lists the built-in purchase and sales orders, with no link back, and the short-lines choice', () => {
  const po = offered(raiseShortParts());
  const so = offered(raiseContractOrder());
  assert.ok(po && so, 'both pairs are offered');
  for (const t of [po, so]) {
    assert.equal(t.builtIn, true);
    assert.deepEqual(t.backLinks, []);
  }
  const parts = po.lineTables.find(
    (l) => l.to === FROM_SOURCE.purchaseOrderLinesParent,
  )!;
  assert.deepEqual(
    parts.short?.map((i) => [i.label, i.numbers.map((n) => n.label)]),
    [['Ordered quantity', ['Needed', 'On hand']]],
  );
  // The order's number, state, order date and cost are never offered.
  const offeredFields = [
    ...po.header.map((c) => c.to),
    ...parts.copies.map((c) => c.to),
  ];
  for (const local of [
    'purchase_order_number',
    'purchase_order_order_date',
    'purchase_order_line_unit_price',
  ])
    assert.ok(!offeredFields.includes(FROM_SOURCE.app(local)), local);
  assert.ok(
    !so.header.some((c) => c.to === FROM_SOURCE.app('sales_order_order_date')),
    'the order date is stamped by the press',
  );
});

test('the screen form drafts the fixture bytes for both, and they apply', async () => {
  for (const { name, member } of CASES) {
    const target = offered(member)!;
    const drafted: unknown[] = [];
    const page = screen(drafted);
    const html = (await page.overview()).html;
    assert.ok(
      html.includes(
        `A button on ${target.sourceLabel} creates a ${target.entityLabel}`,
      ),
      name,
    );
    const t = member.target as Row;
    const lines = t.lines as Row;
    const form: Record<string, string> = {
      kind: 'declareDocumentGeneration',
      raiseFrom: String(member.source),
      creates: String(t.entity),
      label: String(member.label),
      backLink: '',
      repeat: 'once',
      lines: `${String(lines.from)} ${String(lines.to)}`,
    };
    for (const pair of t.header as Row[])
      form[`copy ${String(pair.to)}`] = String(pair.from);
    for (const pair of lines.map as Row[])
      form[
        `line ${String(lines.from)} ${String(lines.to)} ${String(pair.to)}`
      ] = String(pair.from);
    const short = lines.short as Row | undefined;
    if (short)
      for (const key of ['needed', 'have', 'into'])
        form[`short ${String(lines.from)} ${String(lines.to)} ${key}`] = String(
          short[key],
        );
    const response = await page.submit(form);
    assert.equal(response.statusCode, 200, response.html);
    assert.match(response.html, /creates a draft .*own review and approval/u);
    if (short)
      assert.match(
        response.html,
        /whose Needed is more than its On hand .* with the difference in Ordered quantity/u,
      );
    assert.equal(bytes(drafted[0]), bytes(inCatalogOrder(member, target)));
    applied(types, drafted[0]);
  }
});

test('the AI drafter, scripted with the same choice, proposes the same bytes', async () => {
  for (const { name, member } of CASES) {
    const proposal = await draftPatchFromRequest(
      scripted(fromSourceChoice(member)),
      'Add a button that creates the order from this record',
      targets,
    );
    assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    const parsed = parseCustomizationPatch(member);
    assert.equal(parsed.status, 'parsed');
    assert.equal(
      bytes((proposal as { patch: unknown }).patch),
      bytes((parsed as { patch: unknown }).patch),
      name,
    );
  }
});

test('both buttons apply as a person-confirmed action and compile; the shortfall under its own rung', () => {
  const outcome = applied(types, raiseShortParts(), raiseContractOrder());
  const generations = outcome.authored.documentGenerations as Row[];
  const po = generations.find(
    (g) => g.operationId === FROM_SOURCE.poOperation,
  )!;
  assert.deepEqual(((po.target as Row).lines as Row).shortfall, {
    neededFieldId: FROM_SOURCE.custom('service_job_lines_needed'),
    haveFieldId: FROM_SOURCE.custom('service_job_lines_on_hand'),
    toFieldId: FROM_SOURCE.app('purchase_order_line_ordered_quantity'),
  });
  const so = generations.find(
    (g) => g.operationId === FROM_SOURCE.soOperation,
  )!;
  assert.deepEqual((so.target as Row).stampFieldIds, [
    FROM_SOURCE.app('sales_order_order_date'),
  ]);
  for (const id of [FROM_SOURCE.poOperation, FROM_SOURCE.soOperation])
    assert.equal(
      (outcome.authored.operations as Row[]).find((o) => o.operationId === id)
        ?.confirmation,
      'humanRequired',
    );
  const compiled = compileOpenItems(
    outcome.authored as never,
    outcome.permissionBindings,
  ) as unknown as {
    status: string;
    bundle: {
      releaseManifest: {
        projections: {
          familyId: string;
          requiredRuntimeCapability: { minimumVersion: number };
        }[];
      };
    };
  };
  assert.equal(compiled.status, 'compiled');
  assert.ok(
    compiled.bundle.releaseManifest.projections.some(
      (p) =>
        p.familyId ===
          'northstar.compiler:projection-family.surface-manifest' &&
        p.requiredRuntimeCapability.minimumVersion >=
          DOCGEN_SHORTFALL_SURFACE_READER,
    ),
  );
  const review = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(types) as never,
    to: normalizeApplicationPackage(outcome.authored) as never,
    storage: [],
  }).text;
  assert.match(
    review,
    /“Order missing parts” on “Service job”: creates one draft “Purchase order”, which then goes through its own review and approval, .*“Parts” lines whose “Needed” is more than their “On hand” into “Purchase order line” \(copying “Item”\), with the difference copied into “Ordered quantity”/u,
  );
});

test('an incoherent shortfall is refused in a plain sentence, before apply or at apply', () => {
  const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
  const withShort = (short: Row, map?: Row[]) => {
    const member = raiseShortParts();
    const t = member.target as Row;
    const lines = t.lines as Row;
    return {
      ...member,
      target: { ...t, lines: { ...lines, short, ...(map && { map }) } },
    };
  };
  const refusal = (member: Row) => {
    const outcome = applyCustomizationPatches(types as never, [
      prepared(member),
    ]);
    return outcome.status === 'refused'
      ? `${outcome.code}: ${outcome.message}`
      : outcome.status;
  };
  const c = FROM_SOURCE.custom;
  const a = FROM_SOURCE.app;
  const good = (raiseShortParts().target as Row).lines as Row;
  assert.equal(
    refusal(
      withShort({
        ...(good.short as Row),
        have: c('service_job_lines_needed'),
      }),
    ),
    `${code}: Choose two different stored numbers of Parts, counted alike, for what a line needs and what it has.`,
  );
  assert.equal(
    refusal(
      withShort({ ...(good.short as Row), have: c('service_job_lines_item') }),
    ),
    `${code}: Choose two different stored numbers of Parts, counted alike, for what a line needs and what it has.`,
  );
  assert.equal(
    refusal(
      withShort({
        ...(good.short as Row),
        into: a('purchase_order_line_unit_price'),
      }),
    ),
    `${code}: Unit price cannot be filled by a button on Purchase order.`,
  );
  assert.equal(
    refusal(
      withShort(good.short as Row, [
        ...(good.map as Row[]),
        {
          from: c('service_job_lines_needed'),
          to: a('purchase_order_line_ordered_quantity'),
        },
      ]),
    ),
    `${code}: Purchase order line has two values copied into one field.`,
  );
  // The drafter refuses what the catalog does not list, before apply.
  const choice = fromSourceChoice(raiseShortParts());
  const lines = choice.copyLines as Row;
  for (const [onlyShort, message] of [
    [
      { ...(lines.onlyShort as Row), into: a('purchase_order_line_item_id') },
      /Choose where the difference goes on each Purchase order line: Ordered quantity\./u,
    ],
    [
      { ...(lines.onlyShort as Row), have: c('service_job_lines_needed') },
      /Choose two different numbers of each Parts line/u,
    ],
  ] as const)
    assert.throws(
      () =>
        draftDocumentGeneration(targets.documentGenerations!, {
          ...choice,
          copyLines: { ...lines, onlyShort },
        }),
      message,
    );
  assert.throws(
    () =>
      draftDocumentGeneration(targets.documentGenerations!, {
        ...choice,
        backLink: FROM_SOURCE.jobLinesParent,
      }),
    /has no link back/u,
  );
});
