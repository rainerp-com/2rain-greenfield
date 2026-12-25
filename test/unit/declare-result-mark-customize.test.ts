/**
 * SHOP-RESULT-1A, declareResultMark (“Result by...”): the company names its own
 * kind, the list that holds it, and which links of which papers give it. The
 * form and the assistant propose one member; every refusal is a sentence; the
 * approver reads what changes. A design without the kind compiles to the bytes
 * it had (the pins of company B hold that for the shipped design).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { hasLedgerDimensions } from '../../packages/canonical-model/src/ledger-dimension.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { projectionPayload } from '../helpers/composed-application-suite.js';
import {
  declaresResultMarks,
  RESULT_MARK_OPERATION_READER,
} from '../../packages/canonical-model/src/open-item.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { renderChangeKindForm } from '../../apps/web/src/customize-screen.js';
import * as customization from '../../packages/customization/src/index.js';
import { resultMarkKind } from '../../packages/customization/src/change-kinds/index.js';
import { resultMarkSentences } from '../../packages/customization/src/result-mark-words.js';
import { UNIT, UNIT_LINK } from '../helpers/ledger-cost-object-fixture.js';
import {
  compileOpenItems,
  CREDIT,
  NOTE,
  NOTE_LINES,
} from '../helpers/open-item-fixture.js';
import {
  BILL_SHOP,
  CREDIT_SHOP,
  CREDITED,
  JOURNAL,
  JOURNAL_LINE_SHOP,
  JOURNAL_SHOP,
  LINE_SHOP,
  markedDesign,
  POST_JOURNAL,
  SHOP,
} from '../helpers/result-marks-world.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const CODE = 'CUSTOMIZE_RESULT_MARK_INVALID';
const plain = markedDesign('bill', true);
const design = () => structuredClone(plain.authored) as Json;
const member = (over: Json = {}) => ({
  kind: 'declareResultMark',
  entity: SHOP,
  name: 'Shop',
  sources: [BILL_SHOP, LINE_SHOP, CREDIT_SHOP, JOURNAL],
  ...over,
});
const applyTo = (authored: Json, ...chain: unknown[]) =>
  customization.applyCustomizationPatches(
    authored,
    chain.map((input) => {
      const parsed = customization.parseCustomizationPatch(input);
      assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
      return (parsed as { patch: customization.CustomizationPatch }).patch;
    }),
  );
const applied = (authored: Json, ...chain: unknown[]) => {
  const result = applyTo(authored, ...chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Json }).authored;
};
const refused = (authored: Json, ...chain: unknown[]) => {
  const result = applyTo(authored, ...chain) as unknown as Json;
  assert.equal(result.status, 'refused', 'the change was taken');
  assert.equal(result.code, CODE);
  return String(result.message);
};
const rule = (authored: Json, paper: string) =>
  (authored.openItemPostings as Json[]).find(
    (r) => r.openItemEntityId === paper,
  )!.counterRole as Json;
const journal = (authored: Json) =>
  (authored.operations as Json[]).find((o) => o.operationId === POST_JOURNAL)!
    .documentPosting as Json;
const targetsOf = (authored: Json) =>
  customization.customizationTargets(
    normalizeApplicationPackage(authored) as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );

test('the kind, its list and every link are written, and the design compiles', () => {
  const authored = applied(design(), member());
  assert.deepEqual(authored.ledgerDimensions, [
    { dimensionId: 'shop', entityId: SHOP, label: 'Shop' },
  ]);
  assert.deepEqual(rule(authored, NOTE).dimensionLinks, [
    {
      dimensionId: 'shop',
      headerRelationId: BILL_SHOP,
      lineRelationId: LINE_SHOP,
    },
  ]);
  assert.deepEqual(rule(authored, CREDIT).dimensionLinks, [
    { dimensionId: 'shop', headerRelationId: CREDIT_SHOP },
  ]);
  // The journal keeps the record that collects costs beside the new kind.
  const binding = journal(authored);
  assert.equal(binding.bindingVersion, 'documentPosting/v3');
  assert.equal('costObject' in binding, false);
  assert.deepEqual(
    (binding.dimensions as Json[]).map((d) => [
      d.dimensionId,
      d.scope,
      d.relationId,
      d.otherwise,
    ]),
    [
      [
        'costObject',
        'line',
        'northstar.app:relation.custom_journal_unit',
        undefined,
      ],
      ['shop', 'line', JOURNAL_LINE_SHOP, JOURNAL_SHOP],
    ],
  );
  const compiled = compileOpenItems(authored as never, plain.bindings);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 600),
  );
});

test('only a design that names a kind asks for the new reader', () => {
  const before = normalizeApplicationPackage(design());
  const after = normalizeApplicationPackage(applied(design(), member()));
  assert.equal(declaresResultMarks(before), false);
  assert.equal(hasLedgerDimensions(before), false);
  assert.equal(
    postingOperationReaderFloors(before).includes(RESULT_MARK_OPERATION_READER),
    false,
  );
  assert.ok(
    postingOperationReaderFloors(after).includes(RESULT_MARK_OPERATION_READER),
    'an older runtime would book the papers without their mark',
  );
});

test('a paper is added later without a name, and a job still finds the journal', () => {
  const first = applied(design(), member({ sources: [LINE_SHOP] }));
  const offer = targetsOf(first).resultMarkOffers!.find(
    (o) => o.entityId === SHOP,
  )!;
  assert.equal(offer.name, 'Shop');
  assert.deepEqual(
    offer.sources.map((s) => s.value).sort(),
    [BILL_SHOP, CREDIT_SHOP, JOURNAL].sort(),
    'what gives the shop already is offered again',
  );
  const later: Json = member({ sources: [BILL_SHOP, JOURNAL] });
  delete later.name;
  const both = applied(first, later);
  assert.deepEqual(rule(both, NOTE).dimensionLinks, [
    {
      dimensionId: 'shop',
      headerRelationId: BILL_SHOP,
      lineRelationId: LINE_SHOP,
    },
  ]);
});

test('a journal that names a shop first can name a record that collects costs after', () => {
  const type = (label: string) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  });
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const first = applied(
    shipped,
    type('Shop'),
    type('Unit'),
    member({ sources: [JOURNAL] }),
  );
  assert.ok(
    targetsOf(first).journalCostObjectTargets?.some(
      (t) => t.operationId === POST_JOURNAL,
    ),
    'the journal is no longer offered to a record that collects costs',
  );
  const chain = [
    type('Shop'),
    type('Unit'),
    member({ sources: [JOURNAL] }),
    {
      kind: 'declareJournalCostObject',
      entityId: UNIT,
      scope: 'line',
      relationId: UNIT_LINK,
      operationId: POST_JOURNAL,
    },
  ];
  const made = applyTo(shipped, ...chain) as unknown as {
    authored: Json;
    permissionBindings: readonly unknown[];
  };
  const both = made.authored;
  assert.deepEqual(
    (journal(both).dimensions as Json[]).map((d) => d.dimensionId),
    ['costObject', 'shop'],
  );
  assert.equal(
    compileOpenItems(both as never, made.permissionBindings).status,
    'compiled',
  );
});

test('every refusal is a sentence and changes nothing', () => {
  const unnamed: Json = member();
  delete unnamed.name;
  assert.match(refused(design(), unnamed), /Say what one of them is called/u);
  assert.match(
    refused(design(), member({ entity: NOTE })),
    /Choose a list of your own/u,
  );
  assert.match(
    refused(design(), member({ sources: [LINE_SHOP, LINE_SHOP] })),
    /Name each choice once/u,
  );
  // A link to something else is no way to say which shop.
  assert.match(
    refused(
      design(),
      member({
        sources: ['northstar.app:relation.custom_fee_note_lines_unit'],
      }),
    ),
    /Choose what gives the Shop/u,
  );
  const named = applied(design(), member({ sources: [LINE_SHOP] }));
  assert.match(
    refused(named, member({ name: 'Place', sources: [BILL_SHOP] })),
    /already gives the result by “Shop”/u,
  );
  assert.match(
    refused(named, member({ sources: [LINE_SHOP] })),
    /already gives a mark/u,
  );
  assert.match(
    refused(named, member({ entity: UNIT, name: 'shop', sources: [JOURNAL] })),
    /Another list already gives the result by “shop”/u,
  );
  const twice = applied(design(), {
    kind: 'addLink',
    entity: NOTE_LINES,
    label: 'Other shop',
    target: SHOP,
  });
  assert.match(
    refused(
      twice,
      member({
        sources: [
          LINE_SHOP,
          'northstar.app:relation.custom_fee_note_lines_other_shop',
        ],
      }),
    ),
    /another link there already gives the Shop/u,
  );
});

test('three kinds are the most, in all releases of the app together', () => {
  const list = (label: string) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  });
  const kind = (label: string) =>
    member({
      entity: `northstar.app:entity.custom_${label.toLowerCase()}`,
      name: label,
      sources: [JOURNAL],
    });
  const labels = ['Department', 'Place', 'Region'];
  const full = applied(
    design(),
    ...labels.map(list),
    member({ sources: [JOURNAL] }),
    kind('Department'),
    kind('Place'),
  );
  assert.deepEqual(
    (journal(full).dimensions as Json[]).map((d) => d.dimensionId),
    ['costObject', 'department', 'place', 'shop'],
  );
  assert.match(refused(full, kind('Region')), /There are three kinds already/u);
  assert.equal(
    targetsOf(full).resultMarkOffers!.some((o) => o.label === 'Region'),
    false,
    'a fourth kind is offered',
  );
});

test('a credit of invoice lines has no choice of its own and follows its invoice', () => {
  const lines = markedDesign('lines', true);
  const offer = targetsOf(lines.authored as Json).resultMarkOffers!.find(
    (o) => o.entityId === SHOP,
  )!;
  assert.deepEqual(
    offer.sources.map((s) => s.value).sort(),
    [JOURNAL, LINE_SHOP, BILL_SHOP].sort(),
  );
  assert.match(
    refused(
      structuredClone(lines.authored) as Json,
      member({ sources: [CREDIT_SHOP] }),
    ),
    /Choose what gives the Shop/u,
  );
  const compiled = compileOpenItems(
    applied(
      structuredClone(lines.authored) as Json,
      member({ sources: [BILL_SHOP] }),
    ) as never,
    lines.bindings,
  );
  assert.equal(compiled.status, 'compiled');
  if (compiled.status !== 'compiled') return;
  const { operations } = projectionPayload<{
    operations: { operationId: string; openItem?: { item: Json } }[];
  }>(compiled, PROJECTION_FAMILY_IDS.operationCatalog);
  const credit = operations.find(
    (o) =>
      o.operationId ===
      'northstar.app:operation.custom_credit_note_action_issue',
  )!.openItem!.item as {
    credits: { invoiceRelationId: string; invoice: Json };
    posting: { counterRole: Json };
  };
  assert.equal(credit.credits.invoiceRelationId, CREDITED);
  assert.deepEqual(credit.credits.invoice.dimensionLinks, [
    { dimensionId: 'shop', headerRelationId: BILL_SHOP },
  ]);
  assert.equal('dimensionLinks' in credit.posting.counterRole, false);
});

test('the compiler refuses a mark given by a foreign link, for each paper', () => {
  const compiles = (edit: (authored: Json) => void) => {
    const authored = applied(design(), member());
    edit(authored);
    try {
      return compileOpenItems(authored as never, plain.bindings).status;
    } catch (error) {
      return String((error as Error).message);
    }
  };
  const links = (authored: Json) =>
    (rule(authored, NOTE).dimensionLinks as Json[])[0]!;
  assert.equal(
    compiles(() => undefined),
    'compiled',
  );
  for (const edit of [
    // The link of another paper, of the lines as the paper's own, of a job.
    (a: Json) => (links(a).headerRelationId = CREDIT_SHOP),
    (a: Json) => (links(a).headerRelationId = LINE_SHOP),
    (a: Json) =>
      (links(a).lineRelationId =
        'northstar.app:relation.custom_fee_note_lines_unit'),
    (a: Json) => (links(a).dimensionId = 'place'),
    (a: Json) =>
      ((journal(a).dimensions as Json[])[1]!.otherwise = JOURNAL_LINE_SHOP),
  ])
    assert.notEqual(
      compiles((authored) => void edit(authored)),
      'compiled',
      `a foreign link gives the mark: ${String(edit)}`,
    );
});

test('the approver reads the kind and everything that gives it', () => {
  const from = design();
  const words = resultMarkSentences(from, applied(design(), member()));
  assert.equal(words.length, 2);
  assert.match(words[0]!, /kept apart by “Shop”, one of Shop/u);
  for (const part of [
    /Fee note: “/u,
    /Fee note, each line: “/u,
    /Credit note: “/u,
    /a choice on each line, else/u,
  ])
    assert.match(words[0]!, part);
  assert.match(
    words[1]!,
    /also one this person may not see or that is archived/u,
  );
  assert.deepEqual(resultMarkSentences(from, from), []);
  const first = applied(design(), member({ sources: [LINE_SHOP] }));
  assert.deepEqual(resultMarkSentences(first, first), []);
});

test('the builder form and the AI drafter propose the same member', async () => {
  const targets = targetsOf(design());
  const offers = customization.changeKindOffers(resultMarkKind, targets);
  const offer = offers.find(
    (o) => (o as { entityId: string }).entityId === SHOP,
  );
  assert.ok(offer, 'the builder offers the list');
  const page = renderChangeKindForm(
    resultMarkKind,
    targets as never,
    offers.indexOf(offer),
  );
  for (const id of [BILL_SHOP, LINE_SHOP, CREDIT_SHOP, JOURNAL])
    assert.ok(
      page.includes(`name="sources:${id}" value="yes"`),
      `the form has no box for ${id}`,
    );
  const input = customization.changeKindFormInput(resultMarkKind, offer, {
    name: 'Shop',
    [`sources:${LINE_SHOP}`]: 'yes',
    [`sources:${JOURNAL}`]: 'yes',
  });
  assert.deepEqual(input, member({ sources: [LINE_SHOP, JOURNAL] }));
  const [built] = customization.changeKindMembers(
    resultMarkKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareResultMark'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-result-mark',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Keep my income and costs apart by shop',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

test('a posting rule is not offered the kind yet', () => {
  const forms = JSON.stringify(
    targetsOf(applied(design(), member())).postingRuleForms ?? [],
  );
  assert.equal(forms.includes('_shop"'), false);
});
