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
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  BookingSlotPatch,
  slotRevision,
} from '../../packages/customization/src/booking-slot.js';
import { compiledLinkedSteps } from '../../packages/canonical-model/src/linked-step.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  CustomizationPatchSchema,
  DRAFT_CUSTOMIZATION_TOOL,
  DRAFTER_EXCEPTIONS,
  DRAFTER_KINDS,
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingSlotTasksTargets,
  customizationTargets,
  documentGenerationTargets,
  draftBookableResource,
  draftBookingSlot,
  draftBookingSlotTasks,
  draftBookingSlotTasksChoice,
  draftDocumentGeneration,
  preparePatchForRecording,
  type DocumentGenerationTarget,
  draftLineStock,
  draftLinkedStep,
  draftPatchFromRequest,
  draftRatePlanBinding,
  draftingSystemPrompt,
  lineStockTargets,
  linkedStepTargets,
  ratePlanBindingTargets,
  parseCustomizationPatch,
  renderReleaseDiff,
  type CustomizationPatch,
  type CustomizationTargets,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  billingDraftsAuthored,
  bindRatePlanMember,
  POSSESSION_SLOT,
  WEEKLY_PLAN,
  weeklyPlanMember,
  type BillingDraftsOptions,
} from '../helpers/billing-drafts-fixture.js';
import {
  applyChain,
  hostChange,
  lineStockMember,
  type HostOptions,
} from '../helpers/line-stock-fixture.js';
import {
  docgenJobTypes,
  docgenTypes,
  raiseJob,
  raiseRepairOrder,
} from '../helpers/docgen-fixture.js';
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

test('the five members are drafted kinds now; their dated exceptions are gone', () => {
  for (const kind of [
    'addLinkedStep',
    'declareLineStock',
    'bindRatePlan',
    'declareDocumentGeneration',
    'addBookingSlotTasks',
  ]) {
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
  const { base, before, step, targets } = linkedStepCase();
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
  const applied = applyCustomizationPatches(base, [
    ...before,
    drafted[0] as CustomizationPatch,
  ]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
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
  // The linkable operations are read from the catalog, not named here.
  assert.ok(
    offered.every((t) => t.steps.every((s) => s.operation.endsWith('_start'))),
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
    const { host, member, targets } = lineStockCase(options);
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
    const applied = applyChain([host, drafted[0]]);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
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

const REVENUE = 'northstar.ledger:role.revenue';
/** A taxed, posted fee note: every line names a role and a tax code. */
const TAXED_LINES = [
  { componentId: 'time', roleId: REVENUE, taxCode: { code: 'GST' } },
];
const BILLING_CASES: readonly BillingDraftsOptions[] = [
  {},
  { possession: {} },
  // The fee note posts each line to a role: the member names it.
  { posting: true, lines: [{ componentId: 'time', roleId: REVENUE }] },
  { tax: 'receivable', posting: true, lines: TAXED_LINES },
];

function billingCase(options: BillingDraftsOptions) {
  const { authored } = billingDraftsAuthored({ ...options, unbound: true });
  const member = bindRatePlanMember(options) as unknown as Row;
  return { authored, member, targets: customizationTargets(authored as never) };
}

const applyTo = (authored: unknown, ...members: unknown[]) => {
  const applied = applyCustomizationPatches(
    authored as never,
    members as CustomizationPatch[],
  );
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return applied;
};

/** The screen form a person fills to draft this fixture member. */
function ratePlanForm(member: Row): Record<string, string> {
  const roles = member.roles as Record<string, string>;
  const source = member.source as { kind: string; slotId?: string };
  const timing = member.timing as Record<string, { when: string }>;
  const drafts = member.drafts as {
    documentType: string;
    lines?: { roleId?: string; taxCode?: { code: string } }[];
  };
  const line = drafts.lines?.[0];
  return {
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
    documentType: line?.roleId
      ? `${drafts.documentType} ${line.roleId}`
      : drafts.documentType,
    taxCode: line?.taxCode?.code ?? '',
  };
}

test('rate plan: the screen form drafts the fixture bytes, and they apply (rate plan -> order)', async () => {
  for (const options of BILLING_CASES) {
    const { authored, member, targets } = billingCase(options);
    const drafted: unknown[] = [];
    const page = screen(targets, drafted);
    const html = (await page.overview()).html;
    assert.match(html, /Bill Agreement by a rate plan/u);
    const form = ratePlanForm(member);
    for (const value of [
      form.plan!,
      form.customer!,
      form.currency!,
      form.documentType!,
      ...(form.source ? [form.source] : []),
    ])
      assert.ok(optionValue(html, value), value);
    // Start and end are pre-selected by their labels' meaning.
    assert.ok(html.includes(`value="${form.start!}" selected`), 'start');
    assert.ok(html.includes(`value="${form.end!}" selected`), 'end');
    if (options.posting)
      assert.match(html, /Fee note, each charge posted as Revenue/u);
    else assert.doesNotMatch(html, /each charge posted as/u);
    const response = await page.submit(form);
    assert.equal(response.statusCode, 200, response.html);
    assert.equal(bytes(drafted[0]), bytes(member), JSON.stringify(options));
    applyTo(authored, drafted[0]);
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

test('rate plan: the drafter declares a plan version and binds it in one change set', async () => {
  const { authored } = billingCase({});
  const base = structuredClone(authored) as Row;
  base.billingPlans = [];
  assert.equal(customizationTargets(base as never).ratePlanBindings, undefined);
  const member = bindRatePlanMember({}) as unknown as Row;
  const choice: Row = { ...member };
  delete choice.schemaVersion;
  const change = {
    kind: 'changeSet',
    patches: [weeklyPlanMember(), choice],
  };
  const answers = [
    {
      tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['addRatePlanVersion', 'bindRatePlan'] },
    },
    { tool: DRAFT_CUSTOMIZATION_TOOL, input: change },
  ];
  let index = 0;
  const model: DraftingModel = {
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
  const proposal = await draftPatchFromRequest(
    model,
    'Add the weekly agreement plan and bill agreements by it onto a fee note',
    customizationTargets(base as never),
    { definition: base },
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  const patch = (proposal as { patch: { patches: unknown[] } }).patch;
  const expected = parseCustomizationPatch({
    kind: 'changeSet',
    patches: [weeklyPlanMember(), member],
  });
  assert.equal(expected.status, 'parsed');
  assert.equal(bytes(patch), bytes((expected as { patch: unknown }).patch));
  applyTo(base, ...patch.patches);
});

test('rate plan: every listed role, slot, quantity and invoice role applies; an unlisted one is refused before apply', () => {
  for (const options of BILLING_CASES) {
    const { authored, member, targets } = billingCase(options);
    const offered = targets.ratePlanBindings!;
    const type = offered.billedTypes.find(
      (t) => t.entityId === member.billedType,
    )!;
    const roles = member.roles as Record<string, string>;
    const choice: Row = { ...member };
    delete choice.schemaVersion;
    const quoteOnly: Row = { ...choice };
    delete quoteOnly.drafts;
    const draft = (input: Row) => draftRatePlanBinding(offered, input);
    // Quote only: every listed customer (link or required text) but the
    // field already read as the currency (one field, one role).
    for (const customer of type.customers) {
      const drafted = () =>
        draft({ ...quoteOnly, roles: { ...roles, customer: customer.id } });
      if (customer.id === roles.currency)
        assert.throws(drafted, /different field/u);
      else applyTo(authored, drafted());
    }
    // Every listed start and end pair.
    for (const start of type.dateTimes)
      for (const end of type.dateTimes)
        if (start.id !== end.id)
          applyTo(
            authored,
            draft({
              ...choice,
              roles: { ...roles, start: start.id, end: end.id },
            }),
          );
    // Every listed quantity, billing the agreed dates.
    for (const quantity of type.quantities)
      if (![roles.customer, roles.currency].includes(quantity.id))
        applyTo(
          authored,
          draft({
            ...quoteOnly,
            source: { kind: 'agreedInterval' },
            roles: { ...roles, quantity: quantity.id },
          }),
        );
    // Every listed tracked role, billing its possession.
    for (const slot of type.slots)
      applyTo(
        authored,
        draft({
          ...choice,
          source: { kind: 'bookingPossession', slotId: slot.id },
        }),
      );
    if (options.possession) assert.ok(type.slots.length > 0);
    // Every listed invoice and posting role it allows (with a tax code when
    // taxed).
    for (const invoice of offered.invoices)
      for (const roleId of invoice.roleIds.length
        ? invoice.roleIds
        : [undefined])
        applyTo(
          authored,
          draft({
            ...choice,
            drafts: {
              documentType: invoice.entityId,
              ...((roleId || invoice.taxed) && {
                lines: [
                  {
                    componentId: 'time',
                    ...(roleId && { roleId }),
                    ...(invoice.taxed && { taxCode: { code: 'GST' } }),
                  },
                ],
              }),
            },
          }),
        );
    const invoice = offered.invoices[0]!;
    // Generate charges needs a customer link to the record the invoice names.
    for (const customer of type.customers.filter(
      (c) => c.targetEntityId !== invoice.counterpartyEntityId,
    ))
      assert.throws(() =>
        draft({ ...choice, roles: { ...roles, customer: customer.id } }),
      );
    const drafts = choice.drafts as Row;
    const wrong: Row[] = [
      { ...choice, plan: { id: WEEKLY_PLAN, version: '2' } },
      { ...choice, billedType: 'northstar.app:entity.custom_other' },
      { ...choice, roles: { ...roles, currency: roles.start } },
      { ...choice, roles: { ...roles, end: roles.start } },
      { ...choice, roles: { ...roles, zone: 'Mountain' } },
      { ...choice, timing: { rent: { when: 'advance' } } },
      { ...choice, drafts: { documentType: String(member.billedType) } },
      { ...choice, ids: {} },
      // Two lines for one component.
      {
        ...choice,
        drafts: {
          ...drafts,
          lines: [{ componentId: 'time' }, { componentId: 'time' }],
        },
      },
    ];
    if (!options.possession)
      wrong.push({
        ...choice,
        source: { kind: 'bookingPossession', slotId: POSSESSION_SLOT },
      });
    for (const input of wrong) assert.throws(() => draft(input));
    // What the guidance promises is refused before apply, by a sentence.
    if (invoice.roleIds.length) {
      assert.throws(
        () => draft({ ...choice, drafts: { documentType: invoice.entityId } }),
        /posts each charge to a role: choose one for time \(Other income, Revenue\)/u,
      );
    } else
      assert.throws(
        () =>
          draft({
            ...choice,
            drafts: {
              documentType: invoice.entityId,
              lines: [{ componentId: 'time', roleId: REVENUE }],
            },
          }),
        /Choose a posting role Fee note allows \(it names none\)/u,
      );
    if (invoice.taxed)
      assert.throws(
        () =>
          draft({
            ...choice,
            drafts: {
              documentType: invoice.entityId,
              lines: [{ componentId: 'time', roleId: REVENUE }],
            },
          }),
        /Fee note is taxed: choose a tax code for time/u,
      );
    else
      assert.throws(
        () =>
          draft({
            ...choice,
            drafts: {
              documentType: invoice.entityId,
              lines: [
                {
                  componentId: 'time',
                  ...(invoice.roleIds.length && { roleId: REVENUE }),
                  taxCode: { code: 'GST' },
                },
              ],
            },
          }),
        /Fee note is not taxed: leave the tax code out/u,
      );
    // Once bound, neither the plan nor the record type is offered again.
    const bound = applyTo(authored, member);
    assert.equal(
      customizationTargets(bound.authored as never).ratePlanBindings,
      undefined,
    );
  }
});

test('rate plan: every listed quantity applies, billing the agreed dates', () => {
  const { authored, member } = billingCase({});
  const added = applyTo(authored, {
    kind: 'addField',
    entity: member.billedType,
    field: { label: 'Units', type: 'number', required: true },
  });
  const offered = customizationTargets(
    added.authored as never,
  ).ratePlanBindings!;
  const type = offered.billedTypes.find(
    (t) => t.entityId === member.billedType,
  )!;
  assert.ok(type.quantities.some((q) => q.label === 'Units'));
  const choice: Row = { ...member };
  delete choice.schemaVersion;
  for (const quantity of type.quantities) {
    const bound = applyTo(
      added.authored,
      draftRatePlanBinding(offered, {
        ...choice,
        roles: { ...(member.roles as Row), quantity: quantity.id },
      }),
    );
    // The review names the customer, currency and quantity fields read.
    const text = renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(added.authored) as never,
      to: normalizeApplicationPackage(bound.authored) as never,
      storage: [],
    }).text;
    assert.match(
      text,
      new RegExp(
        `Reads the customer from “Customer”, the currency from “Currency” and the quantity from “${quantity.label}”\\.`,
        'u',
      ),
    );
  }
});

test('rate plan: an empty or tampered submission is refused by a sentence, never raw JSON', async () => {
  const { member, targets } = billingCase({
    posting: true,
    lines: [{ componentId: 'time', roleId: REVENUE }],
  });
  const form = ratePlanForm(member);
  const refusals: [Record<string, string>, RegExp][] = [
    [
      { kind: 'bindRatePlan' },
      /Choose the rate plan, the customer, the currency, when it starts, when it ends, the time zone before reviewing\./u,
    ],
    [{ ...form, plan: 'not json' }, /Choose the rate plan before/u],
    [{ ...form, start: '' }, /Choose when it starts before/u],
    [{ ...form, customer: 'northstar.app:relation.x' }, /customer/u],
    [{ ...form, zone: '' }, /Choose the time zone before/u],
    [
      { ...form, source: 'northstar.app:slot.custom_other' },
      /tracked booking role/u,
    ],
    [{ ...form, timing: 'sometime' }, /missing or were not offered/u],
    // A role with no invoice is refused, never dropped.
    [{ ...form, documentType: '', roleId: REVENUE }, /choose an invoice/u],
    [{ ...form, documentType: '', taxCode: 'GST' }, /choose an invoice/u],
    // The invoice lists roles: none chosen is refused by name.
    [
      { ...form, documentType: String((member.drafts as Row).documentType) },
      /posts each charge to a role/u,
    ],
    [
      {
        ...form,
        documentType: `${String((member.drafts as Row).documentType)} northstar.ledger:role.other`,
      },
      /Choose a posting role Fee note allows: Other income, Revenue\./u,
    ],
    // An untaxed invoice refuses a tax code.
    [{ ...form, taxCode: 'GST' }, /not taxed: leave the tax code out/u],
  ];
  for (const [submitted, message] of refusals) {
    const drafted: unknown[] = [];
    const response = await screen(targets, drafted).submit(submitted);
    assert.notEqual(response.statusCode, 200, JSON.stringify(submitted));
    assert.match(response.html, message, JSON.stringify(submitted));
    assert.doesNotMatch(response.html, /"code":|\[\s*\{|ZodError/u);
    assert.equal(drafted.length, 0);
  }
});

test('rate plan: start and end without a meaningful label are not pre-selected', async () => {
  const { member, targets } = billingCase({});
  const offered = targets.ratePlanBindings!;
  const renamed: CustomizationTargets = {
    ...targets,
    ratePlanBindings: {
      ...offered,
      billedTypes: offered.billedTypes.map((t) => ({
        ...t,
        dateTimes: t.dateTimes.map((d, i) => ({
          ...d,
          label: `Date ${String(i)}`,
        })),
      })),
    },
  };
  const html = (await screen(renamed, []).overview()).html;
  assert.match(
    html,
    /<select name="start" required><option value="">Choose…<\/option>/u,
  );
  assert.match(
    html,
    /<select name="end" required><option value="">Choose…<\/option>/u,
  );
  assert.ok(
    !html.includes(`value="${String((member.roles as Row).start)}" selected`),
  );
});

test('rate plan: a record type whose only required text is its currency offers no customer', () => {
  const { authored } = billingCase({});
  const offered = ratePlanBindingTargets(authored);
  const type = offered.billedTypes[0]!;
  // Drop every customer but the currency field itself.
  const currency = type.currencies[0]!.id;
  const stripped = structuredClone(authored) as Row;
  stripped.relations = (stripped.relations as Row[]).filter(
    (r) => !type.customers.some((c) => c.id === r.relationId),
  );
  stripped.fields = (stripped.fields as Row[]).filter(
    (f) =>
      f.fieldId === currency || !type.customers.some((c) => c.id === f.fieldId),
  );
  assert.equal(
    ratePlanBindingTargets(stripped).billedTypes.some(
      (t) => t.entityId === type.entityId,
    ),
    false,
  );
});

test('the three catalogs read every fixture without throwing (formOffers never hides a bug)', () => {
  const { authored: linked } = linkedStepCase();
  assert.ok(linkedStepTargets(linked).length > 0);
  for (const options of STOCK_CASES)
    assert.ok(lineStockTargets(lineStockCase(options).authored).length > 0);
  for (const options of BILLING_CASES)
    assert.ok(
      ratePlanBindingTargets(billingCase(options).authored).billedTypes.length >
        0,
    );
});

// ---------------------------------------- button that creates a record

const appBase = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const prepared = (member: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(member));
function appliedOver(on: Row, ...members: unknown[]) {
  const applied = applyCustomizationPatches(on as never, members.map(prepared));
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return applied.authored as Row;
}
function docgenCases() {
  const types = appliedOver(appBase, docgenTypes());
  const jobs = appliedOver(types, docgenJobTypes());
  return [
    { on: types, member: raiseRepairOrder() },
    { on: jobs, member: raiseJob() },
  ];
}
/** The flat drafted choice of a fixture member. */
function docgenChoice(member: Row): Row {
  const target = member.target as Row;
  const lines = target.lines as Row | undefined;
  return {
    kind: 'declareDocumentGeneration',
    label: member.label,
    raiseFrom: member.source,
    creates: target.entity,
    backLink: target.backLink,
    ...(member.gate !== undefined && {
      whenStates: (member.gate as Row).states,
    }),
    copy: target.header,
    ...(lines && {
      copyLines: { from: lines.from, to: lines.to, copy: lines.map },
    }),
    repeat: target.repeat,
  };
}

test('docgen: the screen form drafts the fixture bytes, and they apply (inspection -> repair order, survey -> job)', async () => {
  for (const { on, member } of docgenCases()) {
    const targets = customizationTargets(on as never);
    const drafted: unknown[] = [];
    const page = screen(targets, drafted);
    const html = (await page.overview()).html;
    const target = member.target as Row;
    const offered = targets.documentGenerations!.find(
      (t) => t.source === member.source && t.entity === target.entity,
    )!;
    assert.ok(offered, 'the pair is offered');
    assert.ok(
      html.includes(
        `A button on ${offered.sourceLabel} creates a ${offered.entityLabel}`,
      ),
    );
    const lines = target.lines as Row;
    const form: Record<string, string> = {
      kind: 'declareDocumentGeneration',
      raiseFrom: String(member.source),
      creates: String(target.entity),
      label: String(member.label),
      backLink: String(target.backLink),
      repeat: String(target.repeat),
      lines: `${String(lines.from)} ${String(lines.to)}`,
    };
    for (const pair of target.header as Row[]) {
      form[`copy ${String(pair.to)}`] = String(pair.from);
      assert.ok(optionValue(html, String(pair.from)));
    }
    for (const pair of lines.map as Row[])
      form[`line ${String(lines.to)} ${String(pair.to)}`] = String(pair.from);
    const response = await page.submit(form);
    assert.equal(response.statusCode, 200, response.html);
    assert.match(response.html, /that links back, copying/u);
    // The form lists the copies in the new record's field order: the
    // fixture member, its copies in that order.
    const order = (pairs: Row[], copies: DocumentGenerationTarget['header']) =>
      [...pairs].sort(
        (a, b) =>
          copies.findIndex((c) => c.to === a.to) -
          copies.findIndex((c) => c.to === b.to),
      );
    const toLines = offered.lineTables.find((l) => l.to === lines.to)!;
    const expected = {
      ...member,
      target: {
        ...target,
        header: order(target.header as Row[], offered.header),
        lines: { ...lines, map: order(lines.map as Row[], toLines.copies) },
      },
    };
    assert.equal(bytes(drafted[0]), bytes(expected));
    appliedOver(on, drafted[0]);
  }
});

test('docgen: the AI drafter, offered the catalog, proposes the same bytes', async () => {
  for (const { on, member } of docgenCases()) {
    const targets = customizationTargets(on as never);
    assert.match(
      draftingSystemPrompt(targets),
      /Buttons that create one record from another/u,
    );
    const proposal = await draftPatchFromRequest(
      scripted('declareDocumentGeneration', docgenChoice(member)),
      'Add a button that raises the next record with its lines',
      targets,
    );
    assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    const parsed = parseCustomizationPatch(member);
    assert.equal(parsed.status, 'parsed');
    assert.equal(
      bytes((proposal as { patch: unknown }).patch),
      bytes((parsed as { patch: unknown }).patch),
    );
  }
});

test('docgen: every listed choice applies; an unlisted one is refused before apply', () => {
  for (const { on, member } of docgenCases()) {
    const offered = customizationTargets(on as never).documentGenerations!;
    assert.ok(offered.length > 0);
    for (const t of offered) {
      /** Required copies (first choice), plus `extra`, plus every currency
       * copy an amount needs. */
      const withRequired = (
        copies: DocumentGenerationTarget['header'],
        extra: { from: string; to: string }[],
      ) => {
        const chosen = [
          ...copies
            .filter((c) => c.required && !extra.some((e) => e.to === c.to))
            .map((c) => ({ from: c.from[0]!.id, to: c.to })),
          ...extra,
        ];
        for (const pair of [...chosen]) {
          const currency = copies
            .find((c) => c.to === pair.to)
            ?.from.find((f) => f.id === pair.from)?.withCurrency;
          if (currency && !chosen.some((p) => p.to === currency.to))
            chosen.push(currency);
        }
        return chosen;
      };
      const base: Row = {
        kind: 'declareDocumentGeneration',
        label: 'Make next',
        raiseFrom: t.source,
        creates: t.entity,
        backLink: t.backLinks[0]!.id,
        copy: withRequired(t.header, []),
      };
      const applies = (choice: Row) =>
        appliedOver(on, draftDocumentGeneration(offered, choice));
      for (const backLink of t.backLinks)
        applies({ ...base, backLink: backLink.id });
      for (const copy of t.header)
        for (const from of copy.from)
          applies({
            ...base,
            copy: withRequired(t.header, [{ from: from.id, to: copy.to }]),
          });
      for (const lines of t.lineTables)
        for (const copy of lines.copies)
          for (const from of copy.from)
            applies({
              ...base,
              copyLines: {
                from: lines.from,
                to: lines.to,
                copy: withRequired(lines.copies, [
                  { from: from.id, to: copy.to },
                ]),
              },
            });
      for (const state of t.states)
        applies({ ...base, whenStates: [state.id] });
      applies({ ...base, repeat: 'eachPress' });
      const required = t.header.find((c) => c.required);
      const wrong: Row[] = [
        { ...base, creates: t.source },
        { ...base, backLink: `${t.backLinks[0]!.id}_x` },
        { ...base, whenStates: ['northstar.app:state.x'] },
        { ...base, copy: [...(base.copy as Row[]), { from: 'x', to: 'y' }] },
        { ...base, copyLines: { from: 'x', to: 'y', copy: [] } },
        { ...base, ids: {} },
        { ...base, amount: 1 },
        ...(required
          ? [
              {
                ...base,
                copy: (base.copy as Row[]).filter((p) => p.to !== required.to),
              },
            ]
          : []),
      ];
      for (const input of wrong)
        assert.throws(
          () => draftDocumentGeneration(offered, input),
          JSON.stringify(input),
        );
    }
    // An amount in a stored currency needs its currency copied as well.
    const job = offered.find((t) =>
      t.header.some((c) => c.from.some((f) => f.withCurrency)),
    );
    if (job) {
      const copy = job.header.find((c) => c.from.some((f) => f.withCurrency))!;
      const from = copy.from.find((f) => f.withCurrency)!;
      assert.throws(
        () =>
          draftDocumentGeneration(offered, {
            kind: 'declareDocumentGeneration',
            label: 'Make next',
            raiseFrom: job.source,
            creates: job.entity,
            backLink: job.backLinks[0]!.id,
            copy: [
              ...job.header
                .filter((c) => c.required)
                .map((c) => ({ from: c.from[0]!.id, to: c.to })),
              { from: from.id, to: copy.to },
            ],
          }),
        /as well: .* is an amount in that currency/u,
      );
    }
    // Once the button exists, the pair is no longer offered.
    const declared = appliedOver(on, member);
    const target = member.target as Row;
    assert.equal(
      (customizationTargets(declared as never).documentGenerations ?? []).some(
        (t) => t.source === member.source && t.entity === target.entity,
      ),
      false,
    );
  }
});

// ---------------------------------------- booking role Tasks

const ent = (local: string) => `northstar.app:entity.custom_${local}`;
/** A Rental order with an Equipment role declared as booking.slot/v1 (no
 * Tasks), as a role was before roles came with their Tasks. */
function v1RoleCase() {
  const named = (label: string) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  });
  const chain = [named('Equipment'), named('Rental order')].map((p) =>
    CustomizationPatchSchema.parse(p),
  ) as CustomizationPatch[];
  const authoredOf = (c: readonly CustomizationPatch[]) => {
    const applied = applyCustomizationPatches(appBase as never, c);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
    return applied.authored as never;
  };
  const resource = draftBookableResource(
    bookableResourceTargets(authoredOf(chain)),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: ent('equipment') },
    },
  );
  chain.push(resource);
  const a = authoredOf(chain);
  const v2 = draftBookingSlot(
    bookableResourceTargets(a),
    bookingOwnerTargets(a),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: ent('rental_order'),
        resourceEntityId: ent('equipment'),
        role: 'equipment',
        roleLabel: 'Equipment',
      },
    },
    [resource],
  ) as Extract<CustomizationPatch, { kind: 'declareBookingSlot' }>;
  const choices: Record<string, unknown> = { ...v2.choices };
  delete choices.taskIds;
  delete choices.bookings;
  choices.operationIds = Object.fromEntries(
    Object.entries(choices.operationIds as Record<string, string>).filter(
      ([verb]) => verb !== 'changeInterval',
    ),
  );
  const v1 = BookingSlotPatch.parse({
    ...v2,
    choices,
    slotRevision: slotRevision(v2.slotId, choices as never),
  });
  chain.push(v1 as CustomizationPatch);
  const authored = authoredOf(chain);
  return {
    chain,
    v1,
    authored,
    member: draftBookingSlotTasks([v1], {
      kind: 'addBookingSlotTasks',
      bookingSlotTasks: { action: 'add', slotId: v1.slotId },
    }),
    targets: customizationTargets(authored),
  };
}

test('booking Tasks: the screen form and the drafter draft the recorded bytes, and they apply', async () => {
  const { chain, v1, member, targets } = v1RoleCase();
  const offered = targets.bookingSlotTasks ?? [];
  assert.deepEqual(
    offered.map((t) => [t.slotId, t.roleLabel, t.missing]),
    [[v1.slotId, 'Equipment', ['Hold', 'Confirm', 'Cancel']]],
  );
  const drafted: unknown[] = [];
  const page = screen(targets, drafted);
  const html = (await page.overview()).html;
  assert.match(html, /Book Equipment from the Rental order page/u);
  const response = await page.submit({
    kind: 'addBookingSlotTasks',
    slotId: v1.slotId,
  });
  assert.equal(response.statusCode, 200, response.html);
  assert.equal(bytes(drafted[0]), bytes(member));
  const applied = applyCustomizationPatches(appBase as never, [
    ...chain,
    drafted[0] as CustomizationPatch,
  ]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  // Once the Tasks are there, the role is no longer offered.
  assert.equal(
    customizationTargets(applied.authored as never).bookingSlotTasks,
    undefined,
  );
  assert.match(
    draftingSystemPrompt(targets),
    /Booking roles whose owner's page lacks their Tasks/u,
  );
  const proposal = await draftPatchFromRequest(
    scripted('addBookingSlotTasks', {
      kind: 'addBookingSlotTasks',
      bookingSlotTasks: { action: 'add', slotId: v1.slotId },
    }),
    'Let people book equipment from the rental order page',
    targets,
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  assert.equal(bytes((proposal as { patch: unknown }).patch), bytes(member));
  for (const slotId of [`${v1.slotId}_x`, 'northstar.app:slot.custom_other'])
    assert.throws(
      () =>
        draftBookingSlotTasksChoice(offered, {
          kind: 'addBookingSlotTasks',
          bookingSlotTasks: { action: 'add', slotId },
        }),
      /Choose a listed booking role whose Tasks are missing: Equipment on Rental order/u,
    );
  const refused = await screen(targets, []).submit({
    kind: 'addBookingSlotTasks',
    slotId: '',
  });
  assert.notEqual(refused.statusCode, 200);
  assert.doesNotMatch(refused.html, /ZodError|"code":/u);
});

test('booking Tasks: a role declared with its Tasks is not offered', () => {
  const { authored } = v1RoleCase();
  assert.equal(bookingSlotTasksTargets(authored).length, 1);
  const types = appliedOver(appBase, docgenTypes());
  assert.equal(bookingSlotTasksTargets(types).length, 0);
  assert.ok(documentGenerationTargets(types).length > 0);
});
