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
import { followsAuthored } from '../helpers/record-follows-fixture.js';
import { orderButtons, pairTypes } from '../helpers/record-pairs-fixture.js';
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
  NS,
  applyChain,
  fld,
  hostChange,
  lineStockMember,
  rel,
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
  // STEPS-1: with the step declared, the move is still offered, for a further
  // step; it says what it does already, and the same step is refused again.
  const after = applyCustomizationPatches(base, [...before, step]);
  assert.equal(after.status, 'applied');
  const again = customizationTargets(after.authored as never).linkedSteps!;
  assert.deepEqual(
    again[0]!.moves[0]!.does?.map(({ link, operation }) => ({
      link,
      operation,
    })),
    [{ link: fixture.link, operation: fixture.operation }],
  );
  assert.throws(() => draftLinkedStep(again, fixture), /already does/u);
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

test('line stock: the form says why a second lines table of one record type cannot hold, offers no hold boxes, and refuses a forced one', async () => {
  const move = (label: string) =>
    `${NS}:operation.custom_repair_order_action_${label}`;
  const applied = applyChain([
    hostChange(),
    {
      kind: 'addLineTable',
      entity: ent('repair_order'),
      label: 'Consumables',
      fields: [
        { label: 'Description', type: 'text' },
        { label: 'Qty', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      entity: ent('repair_order_consumables'),
      label: 'Item',
      target: `${NS}:entity.item`,
    },
    lineStockMember(
      { noun: 'parts' },
      {
        hold: {
          on: [move('parts_used')],
          releaseOn: [move('cancel'), move('invoice')],
        },
      },
    ),
  ]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const drafted: unknown[] = [];
  const page = screen(customizationTargets(applied.authored as never), drafted);
  const html = (await page.overview()).html;
  const sentence =
    'Repair order already holds stock for its Lines. For now a record type holds stock for one lines table only, so Consumables cannot hold stock too; leave the hold out for Consumables.';
  assert.ok(html.includes('Repair order Consumables take stock</legend>'));
  assert.ok(html.includes(sentence));
  assert.doesNotMatch(html, /name="hold_(?:on|release):/u);
  const response = await page.submit({
    kind: 'declareLineStock',
    lines: rel('repair_order_consumables_parent'),
    item: rel('repair_order_consumables_item'),
    quantity: fld('repair_order_consumables_qty'),
    location: `header ${rel('repair_order_take_from')}`,
    [`hold_on:${move('parts_used')}`]: '1',
  });
  assert.ok(response.html.includes(sentence), response.html);
  assert.deepEqual(drafted, []);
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
    // Once the lines take stock they are no longer offered: all that is left
    // to add is part returns (RETURN-PART-2).
    const declared = applyChain([host, member]);
    assert.equal(declared.status, 'applied');
    assert.deepEqual(
      customizationTargets(declared.authored as never).lineStock?.map((t) => [
        t.lines,
        t.adds,
      ]),
      [[member.lines, 'partReturns']],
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
      // SALES-TAX-T3A: a charge may leave it out; Issue asks for it.
      assert.doesNotThrow(() =>
        draft({
          ...choice,
          drafts: {
            documentType: invoice.entityId,
            lines: [{ componentId: 'time', roleId: REVENUE }],
          },
        }),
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
      form[
        `line ${String(lines.from)} ${String(lines.to)} ${String(pair.to)}`
      ] = String(pair.from);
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
        // DOCUMENT-FROM-SOURCE-1: a built-in document has no link back.
        backLink: t.builtIn ? '' : t.backLinks[0]!.id,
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
      // DOCUMENT-FROM-SOURCE-1: every listed shortfall applies (any two of
      // an entry's numbers, the difference into that entry's field), beside
      // the required copies and at least one copy of its own.
      for (const lines of t.lineTables)
        for (const into of lines.short ?? []) {
          const others = lines.copies.filter((c) => c.to !== into.id);
          const required = withRequired(others, []);
          const copy = required.length
            ? required
            : others
                .slice(0, 1)
                .map((c) => ({ from: c.from[0]!.id, to: c.to }));
          if (!copy.length) continue;
          for (const needed of into.numbers)
            for (const have of into.numbers)
              if (needed.id !== have.id)
                applies({
                  ...base,
                  copyLines: {
                    from: lines.from,
                    to: lines.to,
                    copy,
                    onlyShort: {
                      needed: needed.id,
                      have: have.id,
                      into: into.id,
                    },
                  },
                });
        }
      for (const state of t.states)
        applies({ ...base, whenStates: [state.id] });
      if (t.builtIn)
        assert.throws(
          () =>
            draftDocumentGeneration(offered, { ...base, repeat: 'eachPress' }),
          /once per/u,
        );
      else applies({ ...base, repeat: 'eachPress' });
      const required = t.header.find((c) => c.required);
      const wrong: [Row, RegExp][] = [
        [
          { ...base, creates: t.source },
          /Choose a listed pair of company-owned/u,
        ],
        t.builtIn
          ? [{ ...base, backLink: 'x' }, /has no link back/u]
          : [
              { ...base, backLink: `${t.backLinks[0]!.id}_x` },
              /Choose the link on .* that points back/u,
            ],
        [
          { ...base, whenStates: ['northstar.app:state.x'] },
          /Choose states of .*|has no lifecycle/u,
        ],
        [
          { ...base, copy: [...(base.copy as Row[]), { from: 'x', to: 'y' }] },
          /Choose a listed field or link of .* to copy into/u,
        ],
        [
          { ...base, copyLines: { from: 'x', to: 'y', copy: [] } },
          /Choose listed line tables to copy|has no lines that can be copied/u,
        ],
        [{ ...base, ids: {} }, /unrecognized|Unrecognized/u],
        [{ ...base, amount: 1 }, /unrecognized|Unrecognized/u],
        ...(required
          ? [
              [
                {
                  ...base,
                  copy: (base.copy as Row[]).filter(
                    (p) => p.to !== required.to,
                  ),
                },
                /Copy a value into .*: required on /u,
              ] as [Row, RegExp],
            ]
          : []),
      ];
      for (const [input, message] of wrong)
        assert.throws(
          () => draftDocumentGeneration(offered, input),
          message,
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

// ---------------------------------------- fix round 1 (CUSTOMIZE-FORMS-2)

/**
 * Plan -> Order: two line tables (Tasks, Materials) copy into one (Lines);
 * the Order has two links back to the Plan (Origin plan, Parent plan) and a
 * required Customer link the Plan fills from two links (Billing customer,
 * Site customer). The Plan has a lifecycle for a state gate.
 */
function fixRoundCase(backLinkLabels = ['Origin plan', 'Parent plan']) {
  const text = (label: string, required = false) => ({
    label,
    type: 'text',
    required,
  });
  const patches = [
    {
      kind: 'addRecordType',
      label: 'Customer',
      companyOwnership: 'entityOwned',
      fields: [text('Name', true)],
    },
    {
      kind: 'addRecordType',
      label: 'Plan',
      companyOwnership: 'entityOwned',
      fields: [text('Name', true)],
    },
    {
      kind: 'addRecordType',
      label: 'Order',
      companyOwnership: 'entityOwned',
      fields: [text('Name', true)],
    },
    {
      kind: 'declareLifecycle',
      entity: ent('plan'),
      initial: 'Draft',
      states: [
        { label: 'Draft', role: 'inProgress' },
        { label: 'Agreed', role: 'success' },
      ],
      transitions: [{ from: 'Draft', to: 'Agreed', label: 'Agree' }],
    },
    ...backLinkLabels.map((label) => ({
      kind: 'addLink',
      entity: ent('order'),
      label,
      target: ent('plan'),
      required: false,
    })),
    ...['Billing customer', 'Site customer'].map((label) => ({
      kind: 'addLink',
      entity: ent('plan'),
      label,
      target: ent('customer'),
      required: false,
    })),
    {
      kind: 'addLink',
      entity: ent('order'),
      label: 'Customer',
      target: ent('customer'),
      required: true,
    },
    ...[
      [ent('plan'), 'Tasks'],
      [ent('plan'), 'Materials'],
      [ent('order'), 'Lines'],
    ].map(([entity, label]) => ({
      kind: 'addLineTable',
      entity,
      label,
      fields: [{ label: 'Part', type: 'text' }],
    })),
  ];
  const on = appliedOver(appBase, ...patches);
  const targets = customizationTargets(on as never);
  const offered = (targets.documentGenerations ?? []).find(
    (t) => t.source === ent('plan') && t.entity === ent('order'),
  )!;
  assert.ok(offered, JSON.stringify(targets.documentGenerations));
  return { on, targets, offered };
}
/** The form for one pair, so another pair's selects are not read. */
const formOf = (html: string, t: DocumentGenerationTarget) =>
  html
    .split('<form ')
    .find((f) =>
      f.includes(
        `name="raiseFrom" value="${t.source}"><input type="hidden" name="creates" value="${t.entity}"`,
      ),
    ) ?? '';
/** The required Name copy every form of the pair must also carry. */
const nameCopy = (t: DocumentGenerationTarget) => {
  const name = t.header.find((h) => h.toLabel === 'Name')!;
  return { from: name.from[0]!.id, to: name.to };
};
const selectOf = (form: string, name: string) =>
  new RegExp(`<select name="${name}">.*?</select>`, 'u').exec(form)?.[0] ?? '';

test('docgen: two source line tables into one target keep their own copies, by name and through the screen', async () => {
  const { targets, offered } = fixRoundCase();
  assert.equal(offered.lineTables.length, 2);
  const html = (await screen(targets, []).overview()).html;
  for (const l of offered.lineTables)
    assert.ok(
      html.includes(`name="line ${l.from} ${l.to} ${l.copies[0]!.to}"`),
      `${l.fromLabel} has its own select`,
    );
  for (const chosen of offered.lineTables) {
    const drafted: unknown[] = [];
    const form: Record<string, string> = {
      kind: 'declareDocumentGeneration',
      raiseFrom: offered.source,
      creates: offered.entity,
      label: 'Create order',
      backLink: offered.backLinks[0]!.id,
      repeat: 'once',
      lines: `${chosen.from} ${chosen.to}`,
    };
    for (const c of offered.header.filter((h) => h.required))
      form[`copy ${c.to}`] = c.from[0]!.id;
    // Every source table's select is submitted, as a browser would.
    for (const l of offered.lineTables)
      for (const c of l.copies)
        form[`line ${l.from} ${l.to} ${c.to}`] = c.from[0]!.id;
    const response = await screen(targets, drafted).submit(form);
    assert.equal(response.statusCode, 200, response.html);
    const lines = ((drafted[0] as Row).target as Row).lines as Row;
    assert.equal(lines.from, chosen.from);
    assert.deepEqual(
      (lines.map as Row[]).map((m) => m.from),
      chosen.copies.map((c) => c.from[0]!.id),
    );
    // The two tables' fields are different: the copy is the chosen table's.
    for (const other of offered.lineTables.filter((l) => l !== chosen))
      assert.notDeepEqual(
        (lines.map as Row[]).map((m) => m.from),
        other.copies.map((c) => c.from[0]!.id),
      );
  }
});

test('docgen: no link or required copy is pre-selected by field order; the draft refuses the empty choice with a sentence', async () => {
  const { targets, offered } = fixRoundCase();
  const html = (await screen(targets, []).overview()).html;
  const back = selectOf(formOf(html, offered), 'backLink');
  assert.match(back, /<option value="">Choose\.\.\.<\/option>/u);
  assert.ok(!back.includes('selected'), back);
  const customer = offered.header.find((h) => h.toLabel === 'Customer')!;
  assert.ok(customer.required);
  assert.equal(customer.from.length, 2);
  const copy = selectOf(formOf(html, offered), `copy ${customer.to}`);
  assert.match(copy, /<option value="">Choose\.\.\.<\/option>/u);
  assert.ok(!copy.includes('selected'), copy);
  const form: Record<string, string> = {
    kind: 'declareDocumentGeneration',
    raiseFrom: offered.source,
    creates: offered.entity,
    label: 'Create order',
    backLink: offered.backLinks[0]!.id,
    repeat: 'once',
    lines: '',
    [`copy ${nameCopy(offered).to}`]: nameCopy(offered).from,
    [`copy ${customer.to}`]: customer.from[0]!.id,
  };
  for (const [submitted, message] of [
    [{ ...form, backLink: '' }, /Choose the link on Order that points back/u],
    [
      { ...form, [`copy ${customer.to}`]: '' },
      /Copy a value into Customer: required on Order\./u,
    ],
  ] as const) {
    const drafted: unknown[] = [];
    const response = await screen(targets, drafted).submit(submitted);
    assert.notEqual(response.statusCode, 200);
    assert.match(response.html, message);
    assert.doesNotMatch(response.html, /ZodError|"code":|missing or were not/u);
    assert.equal(drafted.length, 0);
  }
});

test('docgen: a link is pre-selected only when one choice or its label matches', async () => {
  // The one link labelled like the source record type is chosen for the owner.
  const same = fixRoundCase(['Plan', 'Parent plan']);
  const back = selectOf(
    formOf((await screen(same.targets, []).overview()).html, same.offered),
    'backLink',
  );
  assert.match(back, /<option value="[^"]*" selected>Plan<\/option>/u);
  // One back link: nothing to choose, nothing to skip.
  const one = fixRoundCase(['Origin plan']);
  const only = selectOf(
    formOf((await screen(one.targets, []).overview()).html, one.offered),
    'backLink',
  );
  assert.doesNotMatch(only, /Choose\.\.\./u);
  assert.equal(one.offered.backLinks.length, 1);
});

test('docgen: the form preview names the back link and the state and press rules, through the screen', async () => {
  const { targets, offered } = fixRoundCase();
  const customer = offered.header.find((h) => h.toLabel === 'Customer')!;
  const agreed = offered.states.find((s) => s.label === 'Agreed')!;
  const drafted: unknown[] = [];
  const response = await screen(targets, drafted).submit({
    kind: 'declareDocumentGeneration',
    raiseFrom: offered.source,
    creates: offered.entity,
    label: 'Create order',
    backLink: offered.backLinks.find((b) => b.label === 'Parent plan')!.id,
    [`copy ${nameCopy(offered).to}`]: nameCopy(offered).from,
    [`copy ${customer.to}`]: customer.from[0]!.id,
    'state 0': agreed.id,
    lines: '',
    repeat: 'eachPress',
  });
  assert.equal(response.statusCode, 200, response.html);
  assert.match(response.html, /that links back through Parent plan/u);
  assert.match(response.html, /every press creates another/u);
  assert.match(response.html, /only while Agreed/u);
  assert.doesNotMatch(response.html, /each .* line as a/u);
  const member = drafted[0] as Row;
  assert.deepEqual((member.gate as Row).states, [agreed.id]);
  assert.equal((member.target as Row).repeat, 'eachPress');
  assert.equal((member.target as Row).lines, undefined);
  // The preview lists exactly the fields copied.
  assert.deepEqual(
    ((member.target as Row).header as Row[]).map((p) => p.to),
    offered.header.filter((h) => h.required).map((h) => h.to),
  );
});

test('docgen: Approve names the back link when two point back, and copied links by their own label', () => {
  const { on } = fixRoundCase();
  const targets = customizationTargets(on as never);
  const offered = targets.documentGenerations!.find(
    (t) => t.source === ent('plan') && t.entity === ent('order'),
  )!;
  const customer = offered.header.find((h) => h.toLabel === 'Customer')!;
  const site = customer.from.find((f) => f.label === 'Site customer')!;
  const parent = offered.backLinks.find((b) => b.label === 'Parent plan')!;
  const member = draftDocumentGeneration(targets.documentGenerations!, {
    kind: 'declareDocumentGeneration',
    label: 'Create order',
    raiseFrom: offered.source,
    creates: offered.entity,
    backLink: parent.id,
    copy: [nameCopy(offered), { from: site.id, to: customer.to }],
  });
  const applied = appliedOver(on, member);
  const text = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(on) as never,
    to: normalizeApplicationPackage(applied) as never,
    storage: [],
  }).text;
  assert.match(
    text,
    /creates one “Order” linked back to it through “Parent plan”/u,
  );
  assert.match(text, /“Name” and “Site customer”/u);
  assert.doesNotMatch(text, /copying “Customer”/u);
  // The same pair with one back link says nothing extra.
  const single = fixRoundCase(['Origin plan']);
  const one = single.targets.documentGenerations!.find(
    (t) => t.source === ent('plan') && t.entity === ent('order'),
  )!;
  const c1 = one.header.find((h) => h.toLabel === 'Customer')!;
  const plain = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(single.on) as never,
    to: normalizeApplicationPackage(
      appliedOver(
        single.on,
        draftDocumentGeneration(single.targets.documentGenerations!, {
          kind: 'declareDocumentGeneration',
          label: 'Create order',
          raiseFrom: one.source,
          creates: one.entity,
          backLink: one.backLinks[0]!.id,
          copy: [nameCopy(one), { from: c1.from[0]!.id, to: c1.to }],
        }),
      ),
    ) as never,
    storage: [],
  }).text;
  assert.doesNotMatch(plain, /linked back to it through/u);
});

test('docgen: an amount-less pair offers "No lines" and refuses a tampered line table with a sentence', async () => {
  const { targets, offered } = fixRoundCase();
  const html = (await screen(targets, []).overview()).html;
  assert.match(html, /<option value="">No lines<\/option>/u);
  assert.match(html, /Every press creates another/u);
  const customer = offered.header.find((h) => h.toLabel === 'Customer')!;
  const response = await screen(targets, []).submit({
    kind: 'declareDocumentGeneration',
    raiseFrom: offered.source,
    creates: offered.entity,
    label: 'Create order',
    backLink: offered.backLinks[0]!.id,
    [`copy ${nameCopy(offered).to}`]: nameCopy(offered).from,
    [`copy ${customer.to}`]: customer.from[0]!.id,
    lines: 'x y',
  });
  assert.notEqual(response.statusCode, 200);
  assert.match(response.html, /Choose listed line tables to copy: /u);
  assert.doesNotMatch(response.html, /missing or were not offered/u);
});

test('booking Tasks: the sentence says what each Task does, the read, and the state rule', async () => {
  const { v1, targets } = v1RoleCase();
  const html = (await screen(targets, []).overview()).html;
  assert.match(html, /Hold takes effect when pressed/u);
  assert.match(html, /a person confirms each Confirm and Cancel/u);
  assert.doesNotMatch(html, /A person confirms each\./u);
  assert.match(html, /See Rental order bookings/u);
  assert.match(html, /every state of the Rental order/u);
  assert.match(html, /limitBookingStates, built in BOOKING-SLOT-UI-3/u);
  assert.match(
    DRAFTER_KINDS.addBookingSlotTasks.guidance,
    /every state of the record until a state limit is set; limitBookingStates \(BOOKING-SLOT-UI-3\)/u,
  );
  assert.match(
    DRAFTER_KINDS.addBookingSlotTasks.guidance,
    /'See <Owner> bookings'/u,
  );
  assert.ok(v1.slotId);
});

test('booking Tasks: a role missing one Task is offered for that one only', async () => {
  const { chain, v1, authored } = v1RoleCase();
  // Give the role all three Tasks, then take one off the page.
  const applied = applyCustomizationPatches(appBase as never, [
    ...chain,
    draftBookingSlotTasksChoice(bookingSlotTasksTargets(authored), {
      kind: 'addBookingSlotTasks',
      bookingSlotTasks: { action: 'add', slotId: v1.slotId },
    }),
  ]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const whole = JSON.parse(JSON.stringify(applied.authored)) as Row;
  const page = (whole.surfaces as Row[]).find(
    (s) =>
      s.surfaceId === 'northstar.app:surface.custom_rental_order_detail' &&
      s.surfaceRole === 'record',
  )!;
  const composition = page.composition as Row;
  const before = (composition.actions as Row[]).length;
  composition.actions = (composition.actions as Row[]).filter(
    (a) => !/cancel/u.test(String(a.actionId)),
  );
  assert.equal((composition.actions as Row[]).length, before - 1);
  const one = bookingSlotTasksTargets(whole);
  assert.deepEqual(
    one.map((t) => t.missing),
    [['Cancel']],
  );
  const html = (
    await screen(customizationTargets(whole as never), []).overview()
  ).html;
  assert.match(html, /Adds Cancel for Equipment to the Rental order page/u);
});

test('booking Tasks: an empty slot is refused with its sentence', async () => {
  const { targets } = v1RoleCase();
  const refused = await screen(targets, []).submit({
    kind: 'addBookingSlotTasks',
    slotId: '',
  });
  assert.notEqual(refused.statusCode, 200);
  assert.match(
    refused.html,
    /Choose a listed booking role whose Tasks are missing: Equipment on Rental order/u,
  );
  assert.doesNotMatch(refused.html, /missing or were not offered/u);
});

test('rate plan: two ambiguous "end" labels are not pre-selected', async () => {
  const { targets } = billingCase({});
  const offered = targets.ratePlanBindings!;
  const renamed: CustomizationTargets = {
    ...targets,
    ratePlanBindings: {
      ...offered,
      billedTypes: offered.billedTypes.map((t) => ({
        ...t,
        dateTimes: t.dateTimes.map((d, i) => ({
          ...d,
          label:
            i === 0 ? 'Start' : i === 1 ? 'End date' : `Ends at ${String(i)}`,
        })),
      })),
    },
  };
  const html = (await screen(renamed, []).overview()).html;
  assert.ok(
    offered.billedTypes.every((t) => t.dateTimes.length >= 3) ||
      /name="end" required><option value="">Choose…/u.test(html),
  );
  assert.match(html, /<select name="end" required><option value="">Choose…/u);
});

test('a ZodError sentence is only for form actions', async () => {
  const { targets } = v1RoleCase();
  const service = {
    status: () =>
      Promise.reject(Object.assign(new Error('x'), { name: 'ZodError' })),
    targets: () => Promise.resolve(targets),
  } as unknown as CustomizeScreenService;
  const response = await renderCustomizeScreen(
    service,
    'http://local/?customize',
    { action: 'approve', patchId: 'p' } as never,
  );
  assert.doesNotMatch(response.html, /missing or were not offered/u);
});

test('RECORD-FOLLOWS-2: the second button of a pair says on its form what each of the two writes', async () => {
  const [first, second] = orderButtons();
  const targets = customizationTargets(
    normalizeApplicationPackage(
      followsAuthored([...pairTypes(), first!]),
    ) as never,
  );
  const offered = targets.documentGenerations!.find(
    (t) => t.source.endsWith('custom_order') && t.entity.endsWith('custom_job'),
  )!;
  const form = formOf((await screen(targets, []).overview()).html, offered);
  const { mark, header, backLink } = second!.target as {
    mark: { field: string; option: string; first: string };
    header: { from: string; to: string }[];
    backLink: string;
  };
  assert.match(form, /Every Job it makes gets/u);
  assert.match(form, /and every one “Plan delivery” makes from now on gets/u);
  assert.ok(
    selectOf(form, 'mark').includes(
      `value="${mark.field} ${mark.option}">Direction: Back`,
    ),
    form,
  );
  const drafted: unknown[] = [];
  const answers = {
    kind: 'declareDocumentGeneration',
    raiseFrom: offered.source,
    creates: offered.entity,
    label: 'Plan collection',
    backLink,
    repeat: 'once',
    ...Object.fromEntries(header.map(({ from, to }) => [`copy ${to}`, from])),
    mark: `${mark.field} ${mark.option}`,
  };
  const half = await screen(targets, drafted).submit(answers);
  assert.match(half.html, /Say what “Plan delivery” writes into Direction/u);
  assert.equal(drafted.length, 0);
  const whole = await screen(targets, drafted).submit({
    ...answers,
    markFirst: `${mark.field} ${mark.first}`,
  });
  assert.equal(whole.statusCode, 200, whole.html);
  assert.deepEqual((drafted[0] as Row).target, second!.target);
});
