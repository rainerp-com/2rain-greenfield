/**
 * CUSTOMIZE-FORMS-1: the owner builds a linked step, lines that take stock
 * and a rate plan binding in Customize, by the screen form and by asking the
 * AI drafter, never by typing JSON. For each member: the form compiles to the
 * very bytes of the hand-written fixture member; the drafter, scripted with
 * the same choice, proposes those bytes; every combination the shared
 * catalog lists is accepted by apply; and an unlisted ID is refused before
 * apply. The fixtures are the oracles (linked-step, line-stock and
 * billing-drafts fixtures).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { compiledLinkedSteps } from '../../packages/canonical-model/src/linked-step.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  DRAFTER_EXCEPTIONS,
  DRAFTER_KINDS,
  applyCustomizationPatches,
  customizationTargets,
  draftLineStock,
  draftLinkedStep,
  draftPatchFromRequest,
  draftRatePlanBinding,
  draftingSystemPrompt,
  parseCustomizationPatch,
  type CustomizationPatch,
  type CustomizationTargets,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  billingDraftsAuthored,
  bindRatePlanMember,
  POSSESSION_SLOT,
  WEEKLY_PLAN,
  type BillingDraftsOptions,
} from '../helpers/billing-drafts-fixture.js';
import {
  applyChain,
  hostChange,
  lineStockMember,
  type HostOptions,
} from '../helpers/line-stock-fixture.js';
import {
  deliveryId,
  linkedStepBase,
  linkedStepChain,
} from '../helpers/linked-step-fixture.js';

type Row = Record<string, unknown>;
const bytes = (value: unknown) => JSON.stringify(value);

/** A screen service that records what the form drafts. */
function screen(targets: CustomizationTargets, drafted: unknown[]) {
  const service = {
    draft: (input: unknown) => {
      drafted.push(input);
      const parsed = parseCustomizationPatch(input);
      assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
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
    targets: () => Promise.resolve(targets),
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

/** The model answers the kind choice, then the draft, as scripted. */
function scripted(kind: string, input: unknown): DraftingModel {
  const answers = [
    { tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
    { tool: DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let index = 0;
  return {
    modelId: 'customize-forms-scripted',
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

const optionValue = (html: string, value: string) =>
  html.includes(
    `value="${value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`,
  );

test('the three members are drafted kinds now; their dated exceptions are gone', () => {
  for (const kind of ['addLinkedStep', 'declareLineStock', 'bindRatePlan']) {
    assert.ok(kind in DRAFTER_KINDS, kind);
    assert.ok(!(kind in DRAFTER_EXCEPTIONS), kind);
  }
});

// ------------------------------------------------------------ linked step

function linkedStepCase() {
  const base = linkedStepBase();
  const { before, step } = linkedStepChain(base);
  const applied = applyCustomizationPatches(base, before);
  assert.equal(applied.status, 'applied');
  const authored = applied.authored as Row;
  return {
    base,
    before,
    step,
    authored,
    targets: customizationTargets(authored as never),
  };
}

test('linked step: the screen form drafts the fixture bytes (delivery -> Hand over)', async () => {
  const { step, targets } = linkedStepCase();
  const drafted: unknown[] = [];
  const page = screen(targets, drafted);
  const html = (await page.overview()).html;
  assert.match(html, /A move on Delivery also does a step on a linked record/u);
  const fixture = step as unknown as Row;
  const choice = `${String(fixture.link)} ${String(fixture.operation)}`;
  assert.ok(optionValue(html, choice), 'the step is offered');
  assert.ok(optionValue(html, 'Complete'), 'the move is offered');
  const response = await page.submit({
    kind: 'addLinkedStep',
    entity: deliveryId,
    move: 'Complete',
    step: choice,
  });
  assert.equal(response.statusCode, 200, response.html);
  assert.match(response.html, /also does Hand over Rental unit on the Visit/u);
  assert.equal(bytes(drafted[0]), bytes(step));
});

test('linked step: the AI drafter, offered the catalog, proposes the same bytes', async () => {
  const { step, targets } = linkedStepCase();
  assert.match(draftingSystemPrompt(targets), /Linked step targets/u);
  const proposal = await draftPatchFromRequest(
    scripted('addLinkedStep', step),
    'When a delivery is completed, hand over the unit on its visit',
    targets,
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  assert.equal(bytes((proposal as { patch: unknown }).patch), bytes(step));
});

test('linked step: every listed combination applies and passes admission; an unlisted one is refused before apply', () => {
  const { base, before, step, targets } = linkedStepCase();
  const offered = targets.linkedSteps ?? [];
  assert.ok(offered.length > 0);
  // The linkable operations are read from the catalog, not named here:
  // Hand over (S1) and, with LINKED-STEP-S2 on the base, Return.
  assert.ok(
    offered.every((t) =>
      t.steps.every((s) => /_(?:start|return)$/u.test(s.operation)),
    ),
  );
  for (const target of offered)
    for (const move of target.moves)
      for (const choice of target.steps) {
        const member = draftLinkedStep(offered, {
          kind: 'addLinkedStep',
          entity: target.entityId,
          action: move.action,
          link: choice.link,
          operation: choice.operation,
        });
        const applied = applyCustomizationPatches(base, [
          ...before,
          member as CustomizationPatch,
        ]);
        assert.equal(applied.status, 'applied', JSON.stringify(applied));
        assert.equal(
          compiledLinkedSteps(applied.authored as never).problem,
          null,
        );
      }
  const fixture = step as unknown as Row;
  for (const wrong of [
    { ...fixture, operation: fixture.operation + '_x' },
    { ...fixture, link: String(fixture.link) + '_x' },
    { ...fixture, action: 'Reopen' },
    { ...fixture, entity: String(fixture.entity) + '_x' },
  ])
    assert.throws(() => draftLinkedStep(offered, wrong));
  // With the step declared, the move is no longer offered (one step per move).
  const after = applyCustomizationPatches(base, [...before, step]);
  assert.equal(after.status, 'applied');
  assert.equal(
    customizationTargets(after.authored as never).linkedSteps,
    undefined,
  );
});

// ------------------------------------------------------------ line stock

const STOCK_CASES: readonly (HostOptions & { noun?: string })[] = [
  {},
  { label: 'Job', locationOn: 'line', unit: true, noun: 'material' },
];

function lineStockCase(options: HostOptions & { noun?: string }) {
  const host = hostChange(options);
  const applied = applyChain([host]);
  assert.equal(applied.status, 'applied');
  const authored = applied.authored as Row;
  return {
    host,
    authored,
    member: lineStockMember(options) as Row,
    targets: customizationTargets(authored as never),
  };
}

test('line stock: the screen form drafts the fixture bytes (parts -> off stock)', async () => {
  for (const options of STOCK_CASES) {
    const { member, targets } = lineStockCase(options);
    const drafted: unknown[] = [];
    const page = screen(targets, drafted);
    const html = (await page.overview()).html;
    assert.match(html, /take stock<\/legend>/u);
    const location = member.location as { on: string; link: string };
    const form = {
      kind: 'declareLineStock',
      lines: String(member.lines),
      noun: String(member.noun ?? ''),
      item: String(member.item),
      quantity: String(member.quantity),
      unit: String(member.unit ?? ''),
      location: `${location.on} ${location.link}`,
    };
    for (const value of [form.item, form.quantity, form.location])
      assert.ok(optionValue(html, value), value);
    const response = await page.submit(form);
    assert.equal(response.statusCode, 200, response.html);
    assert.equal(bytes(drafted[0]), bytes(member));
  }
});

test('line stock: the AI drafter, offered the catalog, proposes the same bytes', async () => {
  for (const options of STOCK_CASES) {
    const { member, targets } = lineStockCase(options);
    assert.match(draftingSystemPrompt(targets), /Lines that can take stock/u);
    const choice = {
      kind: 'declareLineStock',
      lineTable: member.lines,
      ...(member.noun !== undefined && { noun: member.noun }),
      item: member.item,
      quantity: member.quantity,
      ...(member.unit !== undefined && { unit: member.unit }),
      location: member.location,
    };
    const proposal = await draftPatchFromRequest(
      scripted('declareLineStock', choice),
      'Take the parts on the lines from stock',
      targets,
    );
    assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    // The proposal is the parsed member, as the fixture member parses.
    const parsed = parseCustomizationPatch(member);
    assert.equal(parsed.status, 'parsed');
    assert.equal(
      bytes((proposal as { patch: unknown }).patch),
      bytes((parsed as { patch: unknown }).patch),
    );
    // The drafter never supplies the recorded IDs.
    await assert.rejects(async () => {
      const refused = await draftPatchFromRequest(
        scripted('declareLineStock', { ...choice, ids: {} }),
        'Take the parts on the lines from stock',
        targets,
      );
      if (refused.status === 'parsed') throw new Error('kept');
      throw new Error('refused');
    }, /refused/u);
  }
});

test('line stock: every listed combination applies; an unlisted one is refused before apply', () => {
  for (const options of STOCK_CASES) {
    const { host, authored, member, targets } = lineStockCase(options);
    const offered = targets.lineStock ?? [];
    assert.equal(offered.length, 1);
    for (const t of offered)
      for (const item of t.items)
        for (const quantity of t.quantities)
          for (const unit of [undefined, ...t.units.map((u) => u.id)])
            for (const location of t.locations) {
              const drafted = draftLineStock(offered, {
                kind: 'declareLineStock',
                lineTable: t.lines,
                item: item.id,
                quantity: quantity.id,
                ...(unit && { unit }),
                location: { on: location.on, link: location.id },
              });
              const applied = applyChain([host, drafted]);
              assert.equal(applied.status, 'applied', JSON.stringify(applied));
            }
    for (const wrong of [
      { ...member, item: String(member.item) + '_x' },
      { ...member, quantity: String(member.quantity) + '_x' },
      { ...member, unit: String(member.lines) },
      { ...member, location: { on: 'line', link: 'northstar.app:relation.x' } },
    ] as Row[]) {
      const { kind, lines, item, quantity, unit, location } = wrong;
      assert.throws(() =>
        draftLineStock(offered, {
          kind,
          lineTable: lines,
          item,
          quantity,
          unit,
          location,
        }),
      );
    }
    // Once the lines take stock they are no longer offered.
    const declared = applyChain([host, member]);
    assert.equal(declared.status, 'applied');
    assert.equal(
      customizationTargets(declared.authored as never).lineStock,
      undefined,
    );
    assert.ok(authored);
  }
});

// ------------------------------------------------------------ rate plan

const BILLING_CASES: readonly BillingDraftsOptions[] = [
  {},
  { possession: {} },
  { posting: true },
];

function billingCase(options: BillingDraftsOptions) {
  const { authored } = billingDraftsAuthored({ ...options, unbound: true });
  const member = bindRatePlanMember(options) as unknown as Row;
  return { authored, member, targets: customizationTargets(authored as never) };
}

test('rate plan: the screen form drafts the fixture bytes (rate plan -> order)', async () => {
  for (const options of BILLING_CASES) {
    const { member, targets } = billingCase(options);
    const drafted: unknown[] = [];
    const page = screen(targets, drafted);
    const html = (await page.overview()).html;
    assert.match(html, /Bill Agreement by a rate plan/u);
    const roles = member.roles as Record<string, string>;
    const source = member.source as { kind: string; slotId?: string };
    const timing = member.timing as Record<string, { when: string }>;
    const drafts = member.drafts as { documentType: string };
    const form = {
      kind: 'bindRatePlan',
      billedType: String(member.billedType),
      plan: JSON.stringify([WEEKLY_PLAN, '1']),
      customer: roles.customer!,
      currency: roles.currency!,
      start: roles.start!,
      end: roles.end!,
      zone: roles.zone!,
      source: source.slotId ?? '',
      timing: timing.time!.when,
      documentType: drafts.documentType,
    };
    for (const value of [
      form.plan,
      form.customer,
      form.currency,
      form.start,
      form.end,
      form.documentType,
      ...(source.slotId ? [source.slotId] : []),
    ])
      assert.ok(optionValue(html, value), value);
    const response = await page.submit(form);
    assert.equal(response.statusCode, 200, response.html);
    assert.equal(bytes(drafted[0]), bytes(member), JSON.stringify(options));
  }
});

test('rate plan: the AI drafter, offered the catalog, proposes the same bytes', async () => {
  for (const options of BILLING_CASES) {
    const { member, targets } = billingCase(options);
    assert.match(draftingSystemPrompt(targets), /Rate plan binding targets/u);
    const choice: Row = { ...member };
    delete choice.schemaVersion;
    const proposal = await draftPatchFromRequest(
      scripted('bindRatePlan', choice),
      'Bill agreements weekly and generate charges onto a fee note',
      targets,
    );
    assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    assert.equal(bytes((proposal as { patch: unknown }).patch), bytes(member));
  }
});

test('rate plan: every listed role choice applies; an unlisted one is refused before apply', () => {
  const { authored, member, targets } = billingCase({});
  const offered = targets.ratePlanBindings!;
  const type = offered.billedTypes.find(
    (t) => t.entityId === member.billedType,
  )!;
  const roles = member.roles as Record<string, string>;
  const choice: Row = { ...member };
  delete choice.schemaVersion;
  const quoteOnly: Row = { ...choice };
  delete quoteOnly.drafts;
  const applies = (drafted: unknown) => {
    const applied = applyCustomizationPatches(authored, [
      drafted as CustomizationPatch,
    ]);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
  };
  // Quote only: every listed customer (link or required text) but the field
  // already read as the currency, which the draft refuses (one field, one role).
  for (const customer of type.customers) {
    const drafted = () =>
      draftRatePlanBinding(offered, {
        ...quoteOnly,
        roles: { ...roles, customer: customer.id },
      });
    if (customer.id === roles.currency)
      assert.throws(drafted, /different field/u);
    else applies(drafted());
  }
  // Every listed start and end pair.
  for (const start of type.dateTimes)
    for (const end of type.dateTimes)
      if (start.id !== end.id)
        applies(
          draftRatePlanBinding(offered, {
            ...choice,
            roles: { ...roles, start: start.id, end: end.id },
          }),
        );
  // Generate charges needs a customer link to the record the invoice names.
  for (const customer of type.customers.filter(
    (c) => c.targetEntityId !== offered.invoices[0]!.counterpartyEntityId,
  ))
    assert.throws(() =>
      draftRatePlanBinding(offered, {
        ...choice,
        roles: { ...roles, customer: customer.id },
      }),
    );
  for (const wrong of [
    { ...choice, plan: { id: WEEKLY_PLAN, version: '2' } },
    { ...choice, billedType: 'northstar.app:entity.custom_other' },
    { ...choice, roles: { ...roles, currency: roles.start } },
    { ...choice, roles: { ...roles, end: roles.start } },
    { ...choice, roles: { ...roles, zone: 'Mountain' } },
    {
      ...choice,
      source: { kind: 'bookingPossession', slotId: POSSESSION_SLOT },
    },
    { ...choice, timing: { rent: { when: 'advance' } } },
    { ...choice, drafts: { documentType: String(member.billedType) } },
    {
      ...choice,
      drafts: {
        ...(choice.drafts as Row),
        lines: [
          { componentId: 'time', roleId: 'northstar.ledger:role.revenue' },
        ],
      },
    },
    { ...choice, ids: {} },
  ])
    assert.throws(() => draftRatePlanBinding(offered, wrong));
  // Once bound, neither the plan nor the record type is offered again.
  const bound = applyCustomizationPatches(authored, [
    member as unknown as CustomizationPatch,
  ]);
  assert.equal(bound.status, 'applied');
  assert.equal(
    customizationTargets(bound.authored as never).ratePlanBindings,
    undefined,
  );
});
