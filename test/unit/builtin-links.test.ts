/**
 * BUILTIN-LINKS-1: built-in documents join owner-built records.
 *
 * - The built-in sales and purchase orders take an optional link to a record
 *   type the owner built (admitted by shape: a customizable, company-scoped
 *   header with its own form, record page and list). The shared catalog
 *   lists them; the screen form and the scripted AI drafter draft the same
 *   change; it applies and compiles. Required links, links to built-in
 *   targets and links on other built-ins stay refused.
 * - That link can be the way back of a button that raises the sales order.
 * - A record type can raise a record of its own type, through a link on it
 *   to itself, limited to states a new record does not start in (the loop
 *   guard); ungated or initial-state buttons are refused at apply and
 *   compile in one plain sentence.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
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
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  LINKS,
  bookReturnVisit,
  linkChoice,
  linkTypes,
  releaseOrder,
  salesOrderAgreementLink,
} from '../helpers/builtin-links-fixture.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';

type Row = Record<string, unknown>;
const bytes = (value: unknown) => JSON.stringify(value);
const appBase = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const prepared = (member: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(member));
const apply = (on: Row, ...members: unknown[]) =>
  applyCustomizationPatches(on as never, members.map(prepared));
function applied(on: Row, ...members: unknown[]) {
  const outcome = apply(on, ...members);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  return outcome as Extract<typeof outcome, { status: 'applied' }>;
}
const compiles = (outcome: ReturnType<typeof applied>) => {
  const compiled = compileOpenItems(
    outcome.authored as never,
    outcome.permissionBindings,
  ) as unknown as { status: string };
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled));
};
const types = applied(appBase, linkTypes()).authored as Row;
const linked = applied(types, salesOrderAgreementLink()).authored as Row;

function screen(targets: CustomizationTargets, drafted: unknown[]) {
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

function scripted(kind: string, input: unknown): DraftingModel {
  const answers = [
    { tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
    { tool: DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let index = 0;
  return {
    modelId: 'builtin-links-scripted',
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

test('the shared catalog lists the built-in sales and purchase orders, and the shared item and location, as link sources, and nothing else built in', () => {
  const targets = customizationTargets(types as never);
  assert.deepEqual(
    targets.builtInLinkSources?.map((s) => [
      s.entityId,
      s.sharedTargetsOnly ?? false,
    ]),
    [
      ['northstar.app:entity.item', true],
      ['northstar.app:entity.location', true],
      [LINKS.purchaseOrder, false],
      [LINKS.salesOrder, false],
    ],
    'only company-scoped documents are link sources',
  );
});

test('an optional link on the sales order to an owner record applies, compiles and keeps its ID apart from first-party IDs', () => {
  const outcome = applied(types, salesOrderAgreementLink());
  const relation = (outcome.authored.relations as Row[]).find(
    (r) => r.relationId === LINKS.salesOrderAgreement,
  )!;
  assert.equal(relation.required, false);
  assert.equal((relation.sourceEntity as Row).targetId, LINKS.salesOrder);
  assert.equal((relation.targetEntity as Row).targetId, LINKS.agreement);
  // The built-in definition is untouched: only a tenant relation is added.
  assert.deepEqual(
    (outcome.authored.entities as Row[]).find(
      (e) => e.entityId === LINKS.salesOrder,
    ),
    (types.entities as Row[]).find((e) => e.entityId === LINKS.salesOrder),
  );
  compiles(outcome);
  compiles(
    applied(types, {
      ...salesOrderAgreementLink(),
      entity: LINKS.purchaseOrder,
    }),
  );
});

test('a required link, a link to a built-in record, and a link on another built-in stay refused', () => {
  const cases: [Row, RegExp][] = [
    [
      { ...salesOrderAgreementLink(), required: true },
      /A link on Sales order is optional and points to a record type you built, or to another Sales order\./u,
    ],
    [
      { ...salesOrderAgreementLink(), target: 'northstar.app:entity.item' },
      /A link on Sales order is optional and points to a record type you built, or to another Sales order\./u,
    ],
    [
      {
        ...salesOrderAgreementLink(),
        entity: 'northstar.app:entity.customer_payment',
      },
      /Choose a tenant record type with its own list and record page\./u,
    ],
    [
      // A shared built-in (read in every company) never links to one
      // company's record.
      { ...salesOrderAgreementLink(), entity: 'northstar.app:entity.item' },
      /Item is shared by every company, so its link points to a shared record type you built\. Agreement belongs to one company\./u,
    ],
    [
      { ...salesOrderAgreementLink(), entity: 'northstar.app:entity.party' },
      /Choose a tenant record type with its own list and record page\./u,
    ],
  ];
  for (const [member, message] of cases) {
    const outcome = apply(types, member);
    assert.notEqual(
      outcome.status,
      'applied',
      `this link stays refused: ${bytes(member)}`,
    );
    assert.match((outcome as { message: string }).message, message);
  }
});

test('the screen form and the scripted AI drafter draft the same sales order link', async () => {
  const targets = customizationTargets(types as never);
  const drafted: unknown[] = [];
  const page = screen(targets, drafted);
  const html = (await page.overview()).html;
  assert.match(
    html,
    /data-customize-form="addLink".*<option value="northstar\.app:entity\.sales_order">Sales order<\/option>/su,
  );
  const response = await page.submit({
    kind: 'addLink',
    entity: LINKS.salesOrder,
    label: 'Agreement',
    target: LINKS.agreement,
  });
  assert.equal(response.statusCode, 200, response.html);
  const fromForm = parseCustomizationPatch(drafted[0]);
  const proposal = await draftPatchFromRequest(
    scripted('addLink', {
      kind: 'addLink',
      entity: LINKS.salesOrder,
      label: 'Agreement',
      target: LINKS.agreement,
    }),
    'Let a sales order say which agreement it releases against',
    targets,
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  assert.equal(fromForm.status, 'parsed');
  assert.equal(
    bytes((proposal as { patch: unknown }).patch),
    bytes((fromForm as { patch: unknown }).patch),
  );
  applied(types, drafted[0]);
});

test('the catalog offers the sales order link as an optional way back, and a visit raising a visit only from later states', () => {
  const targets = customizationTargets(linked as never);
  const so = targets.documentGenerations!.find(
    (t) => t.source === LINKS.agreement && t.entity === LINKS.salesOrder,
  )!;
  assert.equal(so.builtIn, true);
  assert.deepEqual(
    so.backLinks.map((b) => b.id),
    [LINKS.salesOrderAgreement],
  );
  const self = targets.documentGenerations!.find(
    (t) => t.source === LINKS.visit && t.entity === LINKS.visit,
  )!;
  assert.equal(self.raisesItself, true);
  assert.deepEqual(
    self.backLinks.map((b) => b.id),
    [LINKS.visitReturnOf],
  );
  assert.deepEqual(
    self.states.map((s) => s.id),
    [LINKS.visitDone],
    'the state a new visit starts in is never offered',
  );
  assert.throws(
    () =>
      draftDocumentGeneration(targets.documentGenerations!, {
        ...linkChoice(bookReturnVisit()),
        whenStates: undefined,
      }),
    /limited to states a new one does not start in: Done/u,
  );
});

test('the screen form and the scripted AI drafter draft both buttons with the same bytes; both apply and compile', async () => {
  const targets = customizationTargets(linked as never);
  for (const member of [bookReturnVisit(), releaseOrder()]) {
    const t = member.target as Row;
    const gate = member.gate as { states: string[] } | undefined;
    const drafted: unknown[] = [];
    const page = screen(targets, drafted);
    const form: Record<string, string> = {
      kind: 'declareDocumentGeneration',
      raiseFrom: String(member.source),
      creates: String(t.entity),
      label: String(member.label),
      backLink: String(t.backLink),
      repeat: 'once',
    };
    for (const pair of t.header as Row[])
      form[`copy ${String(pair.to)}`] = String(pair.from);
    gate?.states.forEach((s, i) => (form[`state ${String(i)}`] = s));
    const response = await page.submit(form);
    assert.equal(response.statusCode, 200, response.html);
    const proposal = await draftPatchFromRequest(
      scripted('declareDocumentGeneration', linkChoice(member)),
      'Add a button that raises the next record from this one',
      targets,
    );
    assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    assert.equal(
      bytes(parseCustomizationPatch(drafted[0])),
      bytes(parseCustomizationPatch((proposal as { patch: unknown }).patch)),
      String(member.label),
    );
  }
  const outcome = applied(linked, bookReturnVisit(), releaseOrder());
  compiles(outcome);
  const review = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(linked) as never,
    to: normalizeApplicationPackage(outcome.authored) as never,
    storage: [],
  }).text;
  assert.match(review, /Book return visit/u);
  assert.match(review, /Release order/u);
});

test('a visit raising a visit without a gate, or from the state a new one starts in, is refused in one sentence', () => {
  const sentence =
    'Book return visit makes another Visit from this one; limit the button to states a new Visit does not start in, so a record just raised cannot raise again by itself.';
  for (const gate of [undefined, { states: [LINKS.visitScheduled] }]) {
    const member = { ...bookReturnVisit(), gate };
    if (!gate) delete (member as Row).gate;
    const outcome = apply(linked, member);
    assert.equal(
      outcome.status,
      'refused',
      `a self-raise not limited to later states is refused: ${bytes(outcome)}`,
    );
    assert.equal(
      `${(outcome as { code: string }).code}: ${(outcome as { message: string }).message}`,
      `CUSTOMIZE_DOCUMENT_GENERATION_INVALID: ${sentence}`,
    );
  }
});
