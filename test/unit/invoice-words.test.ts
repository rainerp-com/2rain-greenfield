/**
 * INVOICE-WORDS-1 without PostgreSQL: which fields of an invoice line are only
 * words, how the words are made and cut, what the Customize forms and the AI
 * drafter offer and draft, what the approver reads, and how words are added
 * to a button that is already live. Orders and products are test words only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billDeclarationDigest,
  copiedLineFieldIds,
  cutAtWord,
  DOCGEN_WORDS_SURFACE_READER,
  documentGenerationsOf,
  draftNameField,
  draftNameSentence,
  lineWords,
  normalizeApplicationPackage,
  wordFieldIds,
  type DocumentGenerationBillTarget,
} from '../../packages/canonical-model/src/index.js';
import {
  customPermissionBindings,
  CustomizationPatchSchema,
  customizationTargets,
  draftDocumentGenerationFromInput,
  lineBillingKey,
  lineBillingTargets,
  renderReleaseDiff,
  wordedButtonKey,
} from '../../packages/customization/src/index.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { droppedWordsNote } from '../../packages/postgres-provider/src/supplied-line-words.js';
import { customizeChangeTitle } from '../../packages/postgres-provider/src/change-title.js';
import { changeMemberTitle } from '../../packages/customization/src/change-member.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import {
  billButton,
  entity,
  field,
  id,
  invoiceWordsApplication,
  relation,
  reminderButton,
  wordsAuthored,
} from '../helpers/invoice-words-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { applyTo } from '../helpers/priced-supply-fixture.js';
import { composeThreeInOne } from '../helpers/three-in-one-setup.js';

type Json = Record<string, unknown>;
const ITEM = field('invoice_lines_item');
const suggested = {
  into: ITEM,
  own: field('order_lines_description'),
  link: {
    relation: relation('order_lines_product'),
    name: field('product_name'),
    code: field('product_code'),
  },
};

/** The payloads of one compiled release, by kind. */
function payloads(application: unknown) {
  const { artifacts } = (application as { application: { artifacts: Json[] } })
    .application;
  const found: Record<string, unknown> = {};
  for (const artifact of artifacts)
    for (const [key, value] of Object.entries(artifact))
      if (/base64/iu.test(key) && typeof value === 'string')
        try {
          const payload = JSON.parse(
            Buffer.from(value, 'base64').toString('utf8'),
          ) as { kind?: string };
          if (payload.kind) found[payload.kind] = payload;
        } catch {
          // Not a JSON payload.
        }
  return {
    operation: found.operationCatalogPayload,
    query: found.queryCatalogPayload,
    surface: found.surfaceManifestPayload,
    formulaRule: found.formulaRulePayload,
  };
}

test('only a text nothing reads is words; the release decides, never a name', () => {
  const release = payloads(invoiceWordsApplication());
  assert.ok(release.operation && release.query && release.surface);
  const texts = [ITEM, field('invoice_number'), field('invoice_currency')];
  assert.deepEqual(
    [...wordFieldIds(release, texts)],
    [ITEM],
    'the number and the currency of an invoice are not words',
  );
  // The same field, read by a rule, a tax code, a formula or a later engine.
  const reads: [string, Json][] = [
    ['formulaRule', { rules: [{ watchedFields: { [ITEM]: 'text' } }] }],
    ['operation', { operations: [{ openItem: { tax: { code: ITEM } } }] }],
    ['operation', { operations: [{ text: `lower(${ITEM}) = 'a'` }] }],
    ['query', { queries: [{ rollups: [{ predicate: { fieldId: ITEM } }] }] }],
    ['surface', { somethingNew: [{ fieldId: ITEM }] }],
    [
      'surface',
      {
        documentGenerations: [{ target: { lines: { copy: { from: ITEM } } } }],
      },
    ],
  ];
  for (const [family, payload] of reads)
    assert.deepEqual(
      [...wordFieldIds({ ...release, [family]: payload }, [ITEM])],
      [],
      `${family} ${JSON.stringify(payload)}`,
    );
  // A longer ID that starts alike is another field.
  assert.deepEqual(
    [
      ...wordFieldIds(
        { ...release, formulaRule: { rules: [{ fieldId: `${ITEM}_code` }] } },
        [ITEM],
      ),
    ],
    [ITEM],
  );
});

test('in a whole business the text of an invoice line stays words; a unit does not', () => {
  // Orders, repairs, rentals billed by a rate plan, clocked time, stock slips
  // and credit notes, all made by the Customize forms.
  const { authored } = composeThreeInOne();
  const release = payloads(
    rentalApplication(authored, customPermissionBindings(authored)),
  );
  const words = [
    'customer_invoices_lines_item',
    'credit_notes_lines_item',
    'supplier_bills_lines_description',
  ].map(field);
  const claims = [
    'purchase_orders_lines_unit',
    'goods_receipts_lines_unit',
    'sales_orders_lines_stock_slip_lines_unit',
  ].map(field);
  assert.deepEqual(
    [...wordFieldIds(release, [...words, ...claims])].sort(),
    [...words].sort(),
  );
  // What a customer's link shows is still only words.
  const shown = { customerLinks: [{ purpose: { disclosedFieldIds: words } }] };
  assert.equal(
    wordFieldIds({ operation: shown, query: shown, surface: shown }, words)
      .size,
    3,
  );
});

test('the words are the line’s own, else the name with its code, cut at a word', () => {
  assert.equal(
    lineWords({ own: ' Fit  the hose ', name: 'Hose' }, 80),
    'Fit the hose',
  );
  assert.equal(
    lineWords({ own: ' ', name: 'Hose', code: 'H-1' }, 80),
    'Hose (H-1)',
  );
  assert.equal(lineWords({ name: 'H-1', code: 'H-1' }, 80), 'H-1');
  assert.equal(lineWords({ code: 'H-1' }, 80), 'H-1');
  assert.equal(lineWords({}, 80), null);
  assert.equal(cutAtWord('one two three', 13), 'one two three');
  assert.equal(cutAtWord('one two three four', 13), 'one two...');
  assert.equal(cutAtWord('x'.repeat(30), 10), 'xxxxxxx...');
  assert.equal([...cutAtWord('😀'.repeat(30), 10)].length, 10);
  assert.equal(
    lineWords({ own: 'word '.repeat(300) }, 4000)!.length <= 400,
    true,
  );
});

test('a text a button copies is what it bills; a text nothing copies stays free', () => {
  const release = payloads(invoiceWordsApplication());
  const [serial, remark] = ['serial', 'remark'].map((name) =>
    field(`invoice_lines_${name}`),
  );
  assert.deepEqual(
    [...wordFieldIds(release, [ITEM, serial!, remark!])],
    [ITEM, remark],
  );
  assert.deepEqual([...copiedLineFieldIds(release.surface)], [serial]);
});

test('a new draft is named only in the field that names an invoice, and the approver reads which', () => {
  const PO = field('invoice_customer_po');
  const NAME = field('invoice_name');
  const def = (authored: unknown) =>
    normalizeApplicationPackage(authored) as never;
  const stored = (application: unknown) =>
    (
      payloads(application).surface as {
        documentGenerations: {
          sourceEntityId: string;
          target: { draftNameFieldId?: string };
        }[];
      }
    ).documentGenerations.find((g) => g.sourceEntityId === entity('order'))!
      .target.draftNameFieldId;
  const read = (authored: unknown, from = wordsAuthored()) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: def(from),
      to: def(authored),
      storage: [],
    }).text;
  const compiled = (authored: ReturnType<typeof wordsAuthored>) =>
    rentalApplication(authored, customPermissionBindings(authored));

  // A reminder reads the name: it stays the name, and the order number that
  // the customer gave is never filled in its place.
  const plain = wordsAuthored([billButton('order').member, reminderButton()]);
  assert.equal(stored(compiled(plain)), NAME);
  assert.match(
    read(plain),
    /A new draft is named in “Name” by its customer, its amount and the day; a person may type another name\./u,
  );

  // A button that fills the name itself: no name, and never the next text.
  const raise = {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Raise invoice',
    source: entity('old_order'),
    target: {
      kind: 'create',
      entity: entity('invoice'),
      header: [
        { from: field('old_order_name'), to: NAME },
        { from: field('old_order_currency'), to: field('invoice_currency') },
        { from: relation('old_order_client'), to: relation('invoice_client') },
      ],
      repeat: 'eachPress',
      backLink: relation('invoice_old_order'),
    },
  };
  const link = {
    kind: 'addLink',
    entity: entity('invoice'),
    label: 'Old order',
    target: entity('old_order'),
  };
  const before = wordsAuthored([billButton('order').member, link]);
  const filled = applyTo(before, [raise]);
  assert.ok(filled.status === 'applied', JSON.stringify(filled).slice(0, 300));
  assert.equal(stored(compiled(filled.authored as never)), undefined);
  // The change that ends the name says so, on the button it is not about.
  assert.match(
    read(filled.authored, before),
    /“Bill lines”: A new draft gets no name, because the button “Raise invoice” already fills “Name”\./u,
  );

  // A type that is called by its number, or by nothing a person types.
  const numbered = structuredClone(plain) as unknown as {
    queries: { queryId: string; resolveMatchKeys?: Json[] }[];
  };
  const keys = numbered.queries.find(
    (q) => q.queryId === id('query', 'custom_invoice_resolve'),
  )!.resolveMatchKeys!;
  (keys[0]!.field as Json).targetId = field('invoice_number');
  assert.deepEqual(draftNameField(def(numbered), entity('invoice')), {
    why: 'unnamed',
  });
  assert.equal(
    draftNameSentence({ why: 'unnamed' }, 'Invoice'),
    'A new draft gets no name, because “Invoice” is not called by a text a person types.',
  );
  assert.notEqual(stored(compiled(plain)), PO);

  // A name that no two invoices may share: two drafts can read alike, so the
  // button would be refused for the second. It names neither, and says so.
  const single = structuredClone(plain) as unknown as { fields: Json[] };
  single.fields.find((f) => f.fieldId === NAME)!.businessKey =
    'tenantEnvironmentCaseInsensitiveUnique';
  const why = draftNameField(def(single), entity('invoice'));
  assert.deepEqual(why, { why: 'unique', label: 'Name' });
  assert.equal(
    draftNameSentence(why, 'Invoice'),
    'A new draft gets no name, because no two “Invoice” may have the same “Name”.',
  );

  // Nobody chooses the field.
  const chosen = structuredClone(plain) as unknown as {
    documentGenerations: { target: Json }[];
  };
  chosen.documentGenerations.find(
    (g) => g.target.kind === 'bill',
  )!.target.draftNameFieldId = PO;
  assert.throws(() => compiled(chosen as never), /worked out from the design/u);
});

test('the form suggests the words, the owner may change them or choose none', () => {
  const lines = (words?: Parameters<typeof billButton>[1]) =>
    (billButton('order', words).member.target as { lines: Json }).lines.words;
  assert.deepEqual(lines(), suggested);
  assert.equal(lines(null), undefined);
  const own = { into: ITEM, own: field('order_lines_description') };
  assert.deepEqual(lines(own), own);
  assert.throws(
    () => lines({ into: ITEM, own: field('order_lines_amount') }),
    /Choose the words on the invoice line from the listed fields, or none\./u,
  );
  assert.equal(
    billButton('order').words,
    'Each line says what is billed in Item: its own Description, or, when that is blank, the name and code of its Product. A new draft is named in “Name” by its customer, its amount and the day; a person may type another name.',
  );
});

test('the assistant drafts the same words, others, or none', () => {
  const targets = customizationTargets(
    normalizeApplicationPackage(wordsAuthored()) as never,
  );
  const target = targets.lineBilling!.find(
    (t) => t.source === entity('order'),
  )!;
  const draft = (more: Json) =>
    (
      draftDocumentGenerationFromInput(targets, {
        kind: 'declareDocumentGeneration',
        label: 'Bill lines',
        billMapping: lineBillingKey(target),
        ...more,
      }).target as { lines: Json }
    ).lines.words;
  assert.deepEqual(draft({}), suggested);
  assert.equal(draft({ billWords: null }), undefined);
  assert.throws(() =>
    draft({ billWords: { into: field('invoice_lines_amount'), own: ITEM } }),
  );
});

test('a cost, an amount or a field filled another way is never words', () => {
  const member = billButton('order').member as unknown as {
    target: { lines: Json };
  };
  const refusal = (words: Json, copy?: unknown) => {
    const result = applyTo(wordsAuthored(), [
      {
        ...member,
        target: {
          ...member.target,
          lines: { ...member.target.lines, words, ...(copy ? { copy } : {}) },
        },
      },
    ]);
    return 'message' in result ? String(result.message) : result.status;
  };
  assert.equal(
    refusal({ into: field('invoice_lines_amount'), own: suggested.own }),
    'Choose a text field of Lines for the words.',
  );
  assert.equal(
    refusal({ into: ITEM, own: field('order_lines_amount') }),
    'Choose a text field of Lines for the words.',
  );
  assert.equal(
    refusal({ into: ITEM }),
    'Choose what the words on Lines are taken from.',
  );
  assert.equal(
    refusal({
      into: ITEM,
      link: { ...suggested.link, name: field('client_name') },
    }),
    'Choose the name of what Lines links to for the words.',
  );
  assert.equal(
    refusal({ into: ITEM, own: suggested.own }, [
      { from: suggested.own, to: ITEM },
    ]),
    'Item is filled another way on the invoice; choose another text field for the words.',
  );
});

test('a release with words takes its own reader rung; one without keeps its bytes', () => {
  const rung = `"minimumVersion":${String(DOCGEN_WORDS_SURFACE_READER)}`;
  const surface = (application: unknown) =>
    JSON.stringify(application).includes(rung);
  assert.ok(surface(invoiceWordsApplication()));
  const old = documentGenerationsOf(
    normalizeApplicationPackage(
      wordsAuthored([
        billButton('order').member,
        billButton('old_order', null).member,
      ]) as never,
    ) as never,
  ).find((g) => g.sourceEntityId === entity('old_order'));
  const target = old!.target as DocumentGenerationBillTarget;
  assert.ok(!('words' in target.lines));
  // The digest a drafted line was billed under does not move for it.
  assert.equal(
    billDeclarationDigest(target),
    billDeclarationDigest({
      ...target,
      lines: { ...target.lines, words: undefined } as never,
    }),
  );
});

test('words are added to a live button by one change, and the approver reads it', () => {
  const live = wordsAuthored([billButton('old_order', null).member]);
  const targets = customizationTargets(
    normalizeApplicationPackage(live) as never,
  );
  const [button] = targets.wordedButtons!;
  assert.equal(button!.now, null);
  const member = draftDocumentGenerationFromInput(targets, {
    kind: 'declareDocumentGeneration',
    label: 'Bill lines',
    buttonWords: { button: button!.button, billed: button!.billed },
  });
  assert.equal(
    changeMemberTitle(member),
    'Changes the words on the invoice lines of “Bill lines”',
  );
  assert.equal(
    customizeChangeTitle(member),
    'Bill lines: words on the invoice line',
  );
  const result = applyTo(live, [member]);
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 300));
  const text = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(live) as never,
    to: normalizeApplicationPackage(result.authored) as never,
    storage: [],
  }).text;
  assert.match(
    text,
    /“Bill lines” on “Old order”: each line it drafts now carries words, saying in “Item” what is billed: its own “Description”, or, when that is blank, the “Name” and “Code” of its “Product”\. Amounts, accounts and who may use it do not change\./u,
  );
  // Nothing else of the release moved: no right, no action, no page.
  const without = (authored: unknown) => {
    const copy = structuredClone(authored) as {
      documentGenerations: { target: { lines: Json } }[];
    };
    for (const g of copy.documentGenerations) delete g.target.lines.words;
    return copy;
  };
  assert.deepEqual(without(result.authored), without(live));
  // And taken off again, by the same change.
  const [now] = customizationTargets(
    normalizeApplicationPackage(result.authored) as never,
  ).wordedButtons!;
  assert.deepEqual(now!.now!.into, ITEM);
  const off = applyTo(result.authored, [
    { ...member, target: { ...member.target, words: null } },
  ]);
  assert.ok(off.status === 'applied');
  assert.deepEqual(off.authored, live);
  // A button that is not there, or another type's, is refused.
  const wrong = applyTo(live, [
    { ...member, target: { ...member.target, button: id('operation', 'x') } },
  ]);
  assert.equal(
    'message' in wrong && wrong.message,
    'Choose a button that bills lines or collects records.',
  );
});

test('the Customize pages offer, fill in, change and take off the words', async () => {
  const live = wordsAuthored([billButton('old_order', null).member]);
  const targets = customizationTargets(
    normalizeApplicationPackage(live) as never,
  );
  const drafted: Json[] = [];
  const service = {
    targets: () => Promise.resolve(targets),
    status: () =>
      Promise.resolve({
        activeChain: [],
        activeFence: 1,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        patches: [],
        rollbackAvailable: false,
      }),
    draft: (input: unknown) => {
      drafted.push(CustomizationPatchSchema.parse(input) as unknown as Json);
      return Promise.resolve({
        status: 'drafted',
        canonicalDiffDigest: 'c'.repeat(64),
        patchId: '11111111-1111-4111-8111-111111111111',
        releaseId: 'r',
        releaseRoot: 'b'.repeat(64),
        renderedDigest: 'd'.repeat(64),
        renderedDiff: 'drafted',
        revisionId: 'v',
        reused: false,
      });
    },
  } as unknown as CustomizeScreenService;
  const url = 'http://local/?customize';
  const post = (more: Record<string, string>) =>
    renderCustomizeScreen(service, url, {
      action: 'draft',
      kind: 'declareDocumentGeneration',
      ...more,
    });
  const words = () =>
    (drafted.at(-1)!.target as { lines?: Json; words?: unknown }).lines
      ?.words ?? (drafted.at(-1)!.target as Json).words;
  const overview = await renderCustomizeScreen(service, url, null);
  assert.match(overview.html, /Words on the invoice line/u);
  assert.match(overview.html, /a button you already have/u);
  const mapping = lineBillingTargets(live).find(
    (t) => t.source === entity('order'),
  )!;
  const bill = { billMapping: lineBillingKey(mapping), label: 'Bill lines' };
  const page = await post({ ...bill, billWords: 'suggested' });
  assert.deepEqual(words(), suggested);
  assert.match(page.html, /Each line says what is billed in Item/u);
  await post({ ...bill, billWords: 'none' });
  assert.equal(words(), undefined);
  // The fields, on a page of their own, filled in.
  const count = drafted.length;
  const choose = await post({ ...bill, billWords: 'choose' });
  assert.equal(drafted.length, count, 'nothing is drafted before the answer');
  assert.match(choose.html, new RegExp(`value="${ITEM}" selected`, 'u'));
  await post({
    ...bill,
    billWordsInto: ITEM,
    billWordsOwn: field('order_lines_description'),
    billWordsLink: '',
  });
  assert.deepEqual(words(), {
    into: ITEM,
    own: field('order_lines_description'),
  });
  // The live button.
  const wordsButton = wordedButtonKey(targets.wordedButtons![0]!);
  const fields = await post({ wordsButton });
  assert.match(fields.html, /Preview change/u);
  await post({
    wordsButton,
    billWordsInto: ITEM,
    billWordsOwn: '',
    billWordsLink: JSON.stringify([
      relation('old_order_lines_product'),
      field('product_name'),
      field('product_code'),
    ]),
  });
  assert.deepEqual(words(), {
    into: ITEM,
    link: {
      relation: relation('old_order_lines_product'),
      name: field('product_name'),
      code: field('product_code'),
    },
  });
});

test('the page says the refusal of a changed line in words, by its key alone', () => {
  const refusal = (more: Json) =>
    plainRefusalSentence(
      Object.assign(new Error('openItem.lineSourceChanged'), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        ...more,
      }),
    );
  assert.equal(refusal({ sentence: 'Say this.' }), 'Say this.');
  assert.equal(refusal({}), null);
  assert.equal(
    plainRefusalSentence(
      Object.assign(new Error('openItem.other'), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        sentence: 'Not this.',
      }),
    ),
    null,
  );
});

test('a press says apart what was drafted anew and what was only taken off', () => {
  const LINE = entity('invoice_lines');
  assert.deepEqual(droppedWordsNote({ anew: [], gone: [] }, LINE), []);
  assert.deepEqual(droppedWordsNote({ anew: ['Door'], gone: ['Lamp'] }, LINE), [
    {
      text: 'Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “Door”. Read the new words, and type yours again if they still fit.',
      plain:
        'Words typed on the draft were not kept, because their lines were drafted anew from what is billed now. Read the new words, and type yours again if they still fit.',
      about: [LINE],
    },
    {
      text: 'Words typed on the draft went with a line that was taken off it: “Lamp”.',
      plain: 'Words typed on the draft went with a line that was taken off it.',
      about: [LINE],
    },
  ]);
});
